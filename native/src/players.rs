use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSession as Session,
    GlobalSystemMediaTransportControlsSessionManager as Manager,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
};

// Resolve packaged AUMIDs as well as desktop executable identifiers. Session
// selection never sends simulated keystrokes to an unrelated foreground app.
pub fn family(source: &str) -> &'static str {
    let s = source.to_lowercase().replace([' ','.','-','_'], "");
    #[cfg(test)]
    if s.contains("tikoislandsilentfixture")||s.contains("tikosurface") {
        return "fixture";
    }
    const CLIENTS: &[(&str,&[&str])] = &[
        ("netease",&["cloudmusic","neteasemusic","neteasecloud","yesplaymusic","lyricease","hyplayer","网易云"]),
        ("soda",&["sodamusic","sodaexe","qishuimusic","qishui","bytedancemusic","汽水"]),
        ("qq",&["qqmusic","qq音乐","tencentmusic"]),
        ("kugou",&["kugou","kgmusic","moekoemusic","酷狗"]),
        ("kuwo",&["kuwo","kwmusic","酷我"]),
        ("spotify",&["spotify"]),
        ("apple",&["applemusic","itunes","cider"]),
        ("local",&["foobar","vlc","aimp","musicbee","potplayer","zunemusic","dopamine","mediamonkey","windowsmediaplayer"]),
        ("browser",&["msedge","chrome","firefox","brave","vivaldi","opera","chromium","browser"]),
    ];
    for &(label, patterns) in CLIENTS {
        if patterns.iter().any(|p| s.contains(p)) {return label;}
    }
    "other"
}

fn playing(s: &Session) -> bool {
    s.GetPlaybackInfo().and_then(|v|v.PlaybackStatus()).ok() == Some(Status::Playing)
}
// Keep a playing system primary. Otherwise prefer an active session to any
// paused one, and retain the primary for resume if everything is paused.
fn choose<T>(primary: Option<T>, sessions: impl FnOnce() -> Vec<T>, active: impl Fn(&T) -> bool) -> Option<T> {
    if primary.as_ref().is_some_and(&active) {return primary;}
    let mut fallback = primary;
    for item in sessions() {
        if active(&item) {return Some(item);}
        if fallback.is_none() {fallback = Some(item);}
    }
    fallback
}
fn sessions(manager: &Manager) -> Vec<Session> {
    let Ok(all) = manager.GetSessions() else {return Vec::new()};
    (0..all.Size().unwrap_or(0).min(48)).filter_map(|i| all.GetAt(i).ok()).collect()
}
pub fn select(manager: &Manager) -> Option<Session> {
    choose(manager.GetCurrentSession().ok(), || sessions(manager), playing)
}
#[cfg(test)]
pub fn fixture(manager: &Manager) -> Option<Session> {
    sessions(manager).into_iter().find(|s|
        family(&s.SourceAppUserModelId().unwrap_or_default().to_string_lossy())=="fixture")
}
#[test]
fn follows_playback_automatically() {
    let active = |id: &i32| *id > 0;
    assert_eq!(choose(Some(2), || panic!("unnecessary enumeration"), active), Some(2));
    assert_eq!(choose(Some(-1), || vec![-1, 3, 4], active), Some(3));
    assert_eq!(choose(Some(-1), || vec![-2, -1], active), Some(-1));
    assert_eq!(choose(None, || vec![-4, 7], active), Some(7));
    assert_eq!(choose(None, Vec::new, active), None);
}
#[test]
fn recognizes_packaged_and_desktop_audio_sources() {
    for (name, kind) in [
        ("Netease.CloudMusic_0!CloudMusic", "netease"), ("cloudmusic.exe", "netease"),
        ("SodaMusic.exe","soda"),("汽水音乐","soda"),("com.bytedance.qishui","soda"),
        ("QQMusic.exe","qq"),("Tencent.QQMusic_x64!App","qq"),("KuGou.exe","kugou"),
        ("酷狗音乐", "kugou"),("MoeKoe Music","kugou"),("KuwoMusic.exe","kuwo"),
        ("SpotifyAB.SpotifyMusic!Spotify","spotify"),("AppleInc.AppleMusic!App","apple"),
        ("foobar2000.exe","local"),("msedge.exe","browser"),("player","other")
    ] { assert_eq!(family(name),kind); }
}
