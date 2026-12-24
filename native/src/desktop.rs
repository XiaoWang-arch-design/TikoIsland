use windows::{
    core::w,
    Win32::{
        Foundation::{HWND, RECT, HGLOBAL},
        Graphics::Gdi::{GetMonitorInfoW, MonitorFromWindow, MONITOR_DEFAULTTONULL, MONITOR_DEFAULTTONEAREST, MONITORINFO},
        System::{DataExchange::*, Memory::{GlobalLock, GlobalSize, GlobalUnlock}},
        UI::WindowsAndMessaging::*,
    }
};

pub fn owns(window: HWND, expected: u32) -> bool {
    let mut pid = 0;
    unsafe { GetWindowThreadProcessId(window, Some(&mut pid)); }
    expected != 0 && pid == expected
}

// No process inspection, window titles or screenshots. Compare the foreground
// rectangle with the monitor that actually contains our island.
pub fn fullscreen(host: HWND) -> bool {
    unsafe {
        let current = GetForegroundWindow();
        if current.0.is_null() || current == host || IsIconic(current).as_bool() { return false; }
        let monitor = MonitorFromWindow(current, MONITOR_DEFAULTTONULL);
        if monitor.0.is_null() || MonitorFromWindow(host, MONITOR_DEFAULTTONEAREST) != monitor { return false; }
        let mut class = [0u16; 96];
        let n = GetClassNameW(current, &mut class);
        if matches!(String::from_utf16_lossy(&class[..n.max(0) as usize]).as_str(),
            "Progman" | "WorkerW" | "Shell_TrayWnd" | "Shell_SecondaryTrayWnd" | "Windows.UI.Core.CoreWindow") {
            return false;
        }
        let mut info = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
        let mut window = RECT::default();
        if !GetMonitorInfoW(monitor, &mut info).as_bool() || GetWindowRect(current, &mut window).is_err() {return false;}
        covers(window, info.rcMonitor)
    }
}
fn covers(w: RECT, s: RECT) -> bool {
    (w.left - s.left).abs() <= 2 && (w.top - s.top).abs() <= 2
        && (w.right - s.right).abs() <= 2 && (w.bottom - s.bottom).abs() <= 2
}

pub struct TextChanges {
    last: u32,
    exclude: [u32; 4],
}
struct ClipboardGuard;
impl Drop for ClipboardGuard {
    fn drop(&mut self) { unsafe { let _ = CloseClipboard(); } }
}

impl TextChanges {
    pub fn new() -> Self {
        unsafe {
            Self {
                last: GetClipboardSequenceNumber(),
                exclude: [
                    RegisterClipboardFormatW(w!("ExcludeClipboardContentFromMonitorProcessing")),
                    RegisterClipboardFormatW(w!("CanIncludeInClipboardHistory")),
                    RegisterClipboardFormatW(w!("Clipboard Viewer Ignore")),
                    RegisterClipboardFormatW(w!("ClipboardHistoryDisabled")),
                ]
            }
        }
    }
    // Access the plain Unicode text format only, after explicit opt-in. Treat
    // any history-control hint as private, even if its data is malformed.
    pub fn changed(&mut self) -> Option<String> {
        unsafe {
            let serial = GetClipboardSequenceNumber();
            if serial == self.last || serial == 0 { return None; }
            OpenClipboard(None).ok()?;
            let _guard = ClipboardGuard;
            self.last = GetClipboardSequenceNumber();
            const TEXT: u32 = 13;
            if self.exclude.iter().any(|&f| f == 0 || IsClipboardFormatAvailable(f).is_ok()) ||
                IsClipboardFormatAvailable(TEXT).is_err() { return None; }
            let handle = HGLOBAL(GetClipboardData(TEXT).ok()?.0);
            let length = GlobalSize(handle) / 2;
            if !(2..=32_800).contains(&length) { return None; }
            let ptr = GlobalLock(handle) as *const u16;
            if ptr.is_null() { return None; }
            let data = std::slice::from_raw_parts(ptr, length);
            let result = data.iter().position(|&unit| unit == 0)
                .filter(|&n| (1..=32_768).contains(&n))
                .and_then(|n| String::from_utf16(&data[..n]).ok());
            let _ = GlobalUnlock(handle);
            result
        }
    }
}

#[test]
fn fullscreen_on_negative_coordinates() {
    let s = RECT {left: -1920, top: -100, right: 0, bottom: 980};
    assert!(covers(s, s));
    assert!(!covers(RECT {bottom: 930, ..s}, s));
    assert!(!covers(RECT {left: 0, right: 1920, ..s}, s));
}
