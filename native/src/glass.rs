//! The window is click-through and stays behind the Electron host. Desktop
//! pixels never cross into the renderer. Only the bounds and blur are supplied.
use serde::Deserialize;
use windows::{
    core::{implement, w, Interface, Result, GUID, HSTRING, PCWSTR},
    Foundation::{IPropertyValue, PropertyValue},
    Graphics::Effects::{IGraphicsEffect, IGraphicsEffectSource, IGraphicsEffectSource_Impl, IGraphicsEffect_Impl},
    System::DispatcherQueueController,
    UI::Composition::{Desktop::DesktopWindowTarget, CompositionEffectSourceParameter,
        CompositionRoundedRectangleGeometry, Compositor, SpriteVisual},
    Win32::{
        Foundation::{E_INVALIDARG, E_NOTIMPL, HWND, LPARAM, LRESULT, RECT, WPARAM},
        Graphics::Dwm::{DwmSetWindowAttribute, DWMWA_USE_HOSTBACKDROPBRUSH},
        System::{LibraryLoader::GetModuleHandleW, WinRT::{
            Composition::ICompositorDesktopInterop, CreateDispatcherQueueController,
            DispatcherQueueOptions, DQTYPE_THREAD_CURRENT, DQTAT_COM_STA,
            Graphics::Direct2D::{IGraphicsEffectD2D1Interop, IGraphicsEffectD2D1Interop_Impl,
                GRAPHICS_EFFECT_PROPERTY_MAPPING},
        }},
        UI::WindowsAndMessaging::*,
    },
};
use windows_numerics::Vector2;

#[derive(Debug, Clone, Copy, Deserialize)]
pub struct Frame {
    pub x: i32, pub y: i32, pub w: i32, pub h: i32, pub radius: i32, pub sigma: u8,
}

impl Frame {
    pub fn fits(&self, width: i32, height: i32) -> bool {
        (0..=4096).contains(&self.x) && (0..=4096).contains(&self.y)
            && (4..=4096).contains(&self.w) && (4..=4096).contains(&self.h)
            && self.x + self.w <= width + 2 && self.y + self.h <= height + 2
            && (0..=self.w.min(self.h) / 2 + 1).contains(&self.radius)
            && self.sigma <= 48
    }
}

// Direct2D's Gaussian blur effect. The only effect input is a HostBackdropBrush.
#[implement(IGraphicsEffect, IGraphicsEffectSource, IGraphicsEffectD2D1Interop)]
struct Blur {
    input: IGraphicsEffectSource,
    amount: u8,
}
impl IGraphicsEffectSource_Impl for Blur_Impl {}
impl IGraphicsEffect_Impl for Blur_Impl {
    fn Name(&self) -> Result<HSTRING> { Ok("TideBlur".into()) }
    fn SetName(&self, _: &HSTRING) -> Result<()> { Err(E_NOTIMPL.into()) }
}
impl IGraphicsEffectD2D1Interop_Impl for Blur_Impl {
    fn GetEffectId(&self) -> Result<GUID> {
        Ok(GUID::from_u128(0x1feb6d69_2fe6_4ac9_8c58_1d7f93e7a6a5))
    }
    fn GetNamedPropertyMapping(&self, _: &PCWSTR, _: *mut u32, _: *mut GRAPHICS_EFFECT_PROPERTY_MAPPING) -> Result<()> {
        Err(E_NOTIMPL.into())
    }
    fn GetPropertyCount(&self) -> Result<u32> { Ok(3) }
    fn GetProperty(&self, index: u32) -> Result<IPropertyValue> {
        match index {
            0 => PropertyValue::CreateSingle(f32::from(self.amount))?.cast(),
            1 | 2 => PropertyValue::CreateUInt32(1)?.cast(),
            _ => Err(E_INVALIDARG.into()),
        }
    }
    fn GetSourceCount(&self) -> Result<u32> { Ok(1) }
    fn GetSource(&self, index: u32) -> Result<IGraphicsEffectSource> {
        (index == 0).then(|| self.input.clone()).ok_or_else(|| E_INVALIDARG.into())
    }
}

unsafe extern "system" fn procedure(hwnd: HWND, msg: u32, wp: WPARAM, lp: LPARAM) -> LRESULT {
    match msg {
        WM_NCHITTEST => LRESULT(HTTRANSPARENT as isize),
        WM_MOUSEACTIVATE => LRESULT(MA_NOACTIVATE as isize),
        _ => DefWindowProcW(hwnd, msg, wp, lp),
    }
}

struct BackWindow(HWND);
impl Drop for BackWindow {
    fn drop(&mut self) { unsafe { let _ = DestroyWindow(self.0); } }
}

pub struct Surface {
    visual: SpriteVisual,
    mask: CompositionRoundedRectangleGeometry,
    target: DesktopWindowTarget,
    background: BackWindow,
    compositor: Compositor,
    _queue: DispatcherQueueController,
    previous: u8,
}

impl Surface {
    pub fn new() -> Result<Self> {
        let options = DispatcherQueueOptions {
            dwSize: size_of::<DispatcherQueueOptions>() as u32,
            threadType: DQTYPE_THREAD_CURRENT, apartmentType: DQTAT_COM_STA,
        };
        let queue = unsafe { CreateDispatcherQueueController(options)? };
        let compositor = Compositor::new()?;
        let module = unsafe { GetModuleHandleW(None)? };
        let class = WNDCLASSW {
            hInstance: module.into(), lpszClassName: w!("TikoIsland.TideGlass"),
            lpfnWndProc: Some(procedure), ..Default::default()
        };
        let background = unsafe {
            RegisterClassW(&class);
            let style = WS_EX_TOOLWINDOW | WS_EX_TOPMOST | WS_EX_NOREDIRECTIONBITMAP |
                        WS_EX_NOACTIVATE | WS_EX_TRANSPARENT;
            BackWindow(CreateWindowExW(style, class.lpszClassName, w!(""), WS_POPUP,
                0, 0, 1, 1, None, None, Some(module.into()), None)?)
        };
        let enable: i32 = 1;
        unsafe { DwmSetWindowAttribute(background.0, DWMWA_USE_HOSTBACKDROPBRUSH,
            (&enable as *const i32).cast(), size_of::<i32>() as u32)?; }
        let api: ICompositorDesktopInterop = compositor.cast()?;
        let target = unsafe { api.CreateDesktopWindowTarget(background.0, false)? };
        let visual = compositor.CreateSpriteVisual()?;
        let mask = compositor.CreateRoundedRectangleGeometry()?;
        visual.SetClip(&compositor.CreateGeometricClipWithGeometry(&mask)?)?;
        target.SetRoot(&visual)?;
        Ok(Self { visual, mask, target, background, compositor, _queue: queue, previous: 0 })
    }

    pub fn hide(&self) {
        unsafe { let _ = ShowWindow(self.background.0, SW_HIDE); }
    }

    pub fn apply(&mut self, host: HWND, f: Frame) -> Result<bool> {
        let mut bounds = RECT::default();
        unsafe { GetWindowRect(host, &mut bounds)?; }
        if f.sigma == 0 || !f.fits(bounds.right - bounds.left, bounds.bottom - bounds.top)
            || !unsafe { IsWindowVisible(host) }.as_bool() {
            self.hide();
            return Ok(false);
        }
        if self.previous != f.sigma {
            let name = HSTRING::from("Scene");
            let effect: IGraphicsEffect = Blur {
                input: CompositionEffectSourceParameter::Create(&name)?.cast()?, amount: f.sigma
            }.into();
            let brush = self.compositor.CreateEffectFactory(&effect)?.CreateBrush()?;
            brush.SetSourceParameter(&name, &self.compositor.CreateHostBackdropBrush()?)?;
            self.visual.SetBrush(&brush)?;
            self.previous = f.sigma;
        }
        let size = Vector2 { X: (f.w - 2) as f32, Y: (f.h - 2) as f32 };
        let r = (f.radius - 1).max(0) as f32;
        self.mask.SetSize(size)?;
        self.mask.SetCornerRadius(Vector2 { X: r, Y: r })?;
        self.visual.SetSize(size)?;
        unsafe {
            SetWindowPos(self.background.0, Some(host),
                bounds.left + f.x + 1, bounds.top + f.y + 1, f.w - 2, f.h - 2,
                SWP_NOACTIVATE | SWP_NOOWNERZORDER | SWP_SHOWWINDOW)?;
        }
        Ok(true)
    }
}
impl Drop for Surface {
    fn drop(&mut self) { self.hide(); let _ = self.target.Close(); }
}

#[test]
fn limits_to_host() {
    let f = Frame {x: 5, y: 2, w: 224, h: 48, radius: 24, sigma: 13};
    assert!(f.fits(248, 95));
    assert!(!f.fits(183, 95));
    assert!(!Frame {radius: 31, ..f}.fits(248, 95));
    assert!(!Frame {x: i32::MAX, ..f}.fits(248, 95));
    assert!(!Frame {sigma: 80, ..f}.fits(248, 95));
}
