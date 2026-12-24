mod desktop;
mod glass;
mod media;
mod players;

use std::{io::{self, BufRead, Write}, sync::{mpsc, Arc, Mutex}, thread};
use serde::Deserialize;
use serde_json::{Value, json};
use windows::Win32::{
    Foundation::{HWND, LPARAM, WPARAM},
    System::Threading::GetCurrentThreadId,
    UI::{HiDpi::{SetThreadDpiAwarenessContext, DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2},
        WindowsAndMessaging::*},
};

const DISPATCH: u32 = WM_APP + 30;
const FRAME: u32 = WM_APP + 31;

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "camelCase", deny_unknown_fields)]
enum Input {
    Draw { frame: glass::Frame },
    Screen,
    Ping,
    Clipboard { enabled: bool, generation: u32 },
    CheckText,
    Media { enabled: bool, generation: u32 },
    Command { generation: u32, action: String, ms: u64, id: u32 },
    Refresh,
    Quit,
}

fn emit(payload: Value) {
    let mut pipe = io::stdout().lock();
    if writeln!(pipe, "{payload}").and_then(|_| pipe.flush()).is_err() {std::process::exit(0);}
}
fn host_arg() -> Option<(HWND,u32)> {
    let mut params = std::env::args().skip(1);
    let id = params.next()?.parse::<usize>().ok()?;
    let pid = params.next()?.parse::<u32>().ok()?;
    let host = HWND(id as *mut _);
    (params.next().is_none() && id > 0 && desktop::owns(host,pid)).then_some((host,pid))
}

fn main() {
    if std::env::args().nth(1).as_deref() == Some("--probe") {
        let media = thread::spawn(media::probe);
        let glass = glass::Surface::new().is_ok();
        emit(json!({"type":"probe","glass":glass,"manager":media.join().unwrap_or_default()}));
        return;
    }
    let Some((host,pid)) = host_arg() else {std::process::exit(2)};
    let mut msg = MSG::default();
    let tid = unsafe {
        SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        let _ = PeekMessageW(&mut msg,None,0,0,PM_NOREMOVE);
        GetCurrentThreadId()
    };
    let mut surface = glass::Surface::new().ok();
    let mut drawing = false;
    let mut text: Option<(u32,desktop::TextChanges)> = None;
    let (tx,rx) = mpsc::sync_channel(48);
    let (player,rx_music) = mpsc::sync_channel(12);
    thread::spawn(move || media::run(rx_music));
    // Coalesce only geometry. A slow frame must never reorder a seek or a
    // privacy toggle, even when Chromium is emitting 144Hz bounds.
    let pending = Arc::new(Mutex::new(None));
    let incoming = Arc::clone(&pending);
    thread::spawn(move || {
        let post = |code| unsafe {PostThreadMessageW(tid,code,WPARAM(0),LPARAM(0)).is_ok()};
        let mut reader = io::stdin().lock();
        loop {
            let mut bytes = Vec::new();
            let mut limited = std::io::Read::take(&mut reader, 4097);
            if !matches!(limited.read_until(b'\n', &mut bytes), Ok(1..=4096)) {break;}
            match serde_json::from_slice(&bytes) {
                Ok(Input::Draw {frame}) => {
                    let first = incoming.lock().unwrap().replace(frame).is_none();
                    if first && !post(FRAME) {break;}
                }
                Ok(Input::Quit) => break,
                Ok(other) => if tx.send(other).is_err() || !post(DISPATCH) {break;},
                Err(_) => {}
            }
        }
        if !post(WM_QUIT) {std::process::exit(0);}
    });
    emit(json!({"type":"ready","available":surface.is_some()}));
    while unsafe { GetMessageW(&mut msg,None,0,0).0 } > 0 {
        if msg.message == FRAME || msg.message == DISPATCH {
            if !desktop::owns(host,pid) {break;}
        }
        match msg.message {
            FRAME => {
                let f = pending.lock().unwrap().take();
                if let (Some(f),Some(s)) = (f,surface.as_mut()) {
                    let ok = match s.apply(host,f) {Ok(v)=>v, Err(_)=>{s.hide();false}};
                    if drawing != ok {
                        drawing = ok;
                        emit(json!({"type":"glass","active":ok}));
                    }
                }
            }
            DISPATCH => {
                let Ok(input) = rx.try_recv() else {continue};
                match input {
                    Input::Screen => emit(json!({"type":"screen","full":desktop::fullscreen(host)})),
                    Input::Ping => emit(json!({"type":"pong"})),
                    Input::Clipboard {enabled,generation} => {
                        text = enabled.then(|| (generation,desktop::TextChanges::new()));
                    }
                    Input::CheckText => {
                        if let Some((generation,listener)) = &mut text {
                            if let Some(value) = listener.changed() {
                                emit(json!({"type":"text","generation":*generation,"value":value}));
                            }
                        }
                    }
                    Input::Media {enabled,generation} => {
                        let _ = player.send(media::Request::Listen(generation,enabled));
                    }
                    Input::Command {generation,action,ms,id} => {
                        if player.try_send(media::Request::Control(generation,action,ms,id)).is_err() {
                            emit(json!({"type":"result","generation":generation,"ok":false}));
                        }
                    }
                    Input::Refresh => {let _ = player.try_send(media::Request::Refresh);}
                    Input::Draw{..} | Input::Quit => {}
                }
            }
            _ => unsafe { let _ = TranslateMessage(&msg);DispatchMessageW(&msg); }
        }
    }
}

#[test]
fn protocol_is_strict() {
    assert!(serde_json::from_str::<Input>(r#"{"type":"media","enabled":true,"generation":3}"#).is_ok());
    assert!(serde_json::from_str::<Input>(r#"{"type":"clipboard","enabled":true,"generation":2}"#).is_ok());
    assert!(serde_json::from_str::<Input>(r#"{"type":"command","action":"seek","ms":-1}"#).is_err());
    assert!(serde_json::from_str::<Input>(r#"{"type":"run","file":"a.exe"}"#).is_err());
}
