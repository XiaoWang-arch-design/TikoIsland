//! Verify a test host's real HWND region without reading screen content.
use windows::Win32::{
    Foundation::{HWND, RECT},
    Graphics::Gdi::{GetWindowRgn,GetRgnBox,CreateRectRgn,DeleteObject,PtInRegion},
    UI::{HiDpi::{SetThreadDpiAwarenessContext,DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2},
        WindowsAndMessaging::{GetWindowThreadProcessId,GetWindowRect}},
};
fn main(){
    let args:Vec<_>=std::env::args().skip(1).map(|s|s.parse::<usize>().unwrap()).collect();
    assert_eq!(args.len(),2);
    let hwnd=HWND(args[0] as *mut _);
    let mut pid=0;
    unsafe{
        SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        GetWindowThreadProcessId(hwnd,Some(&mut pid));
        assert!(pid>0&&pid==args[1] as u32);
        let region=CreateRectRgn(0,0,0,0);
        let mut win=RECT::default();
        GetWindowRect(hwnd,&mut win).unwrap();
        let mut r=RECT::default();
        let kind=GetWindowRgn(hwnd,region);
        let _=GetRgnBox(region,&mut r);
        let center=PtInRegion(region,(r.left+r.right)/2,(r.top+r.bottom)/2).as_bool();
        let corner=PtInRegion(region,r.left,r.top).as_bool();
        let below=PtInRegion(region,(r.left+r.right)/2,r.bottom+3).as_bool();
        let _=DeleteObject(region.into());
        println!("{}",serde_json::json!({
            "kind":kind.0,"x":r.left,"y":r.top,"w":r.right-r.left,"h":r.bottom-r.top,
            "area":win.right-win.left,"center":center,"corner":corner,"below":below
        }));
    }
}
