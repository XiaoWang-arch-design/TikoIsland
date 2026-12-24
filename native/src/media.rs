//! System Media Transport Controls on an independent MTA thread. All results
//! are tagged with the opt-in generation to discard work after hide/disable.
use crate::emit;
use serde_json::{json, Value};
use std::{sync::mpsc::{Receiver, RecvTimeoutError}, time::{Duration, Instant, SystemTime, UNIX_EPOCH}};
use windows::{
    core::{Result, RuntimeType},
    Media::Control::{
        GlobalSystemMediaTransportControlsSession as Session,
        GlobalSystemMediaTransportControlsSessionManager as Manager,
        GlobalSystemMediaTransportControlsSessionMediaProperties as Metadata,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
    },
    Storage::Streams::DataReader,
    Win32::{Foundation::E_ABORT, System::WinRT::{RoInitialize, RO_INIT_MULTITHREADED}},
};
use windows_future::{AsyncStatus, IAsyncOperation};

pub enum Request {
    Listen(u32, bool),
    Control(u32, String, u64, u32),
    Refresh,
}

fn resolve<T: RuntimeType>(job: IAsyncOperation<T>) -> Result<T> {
    let until = Instant::now() + Duration::from_millis(2200);
    while job.Status()? == AsyncStatus::Started {
        if Instant::now() > until {
            let _ = job.Cancel();
            return Err(E_ABORT.into());
        }
        std::thread::sleep(Duration::from_millis(12));
    }
    job.GetResults()
}

pub fn probe() -> bool {
    unsafe { RoInitialize(RO_INIT_MULTITHREADED) }.is_ok()
        && Manager::RequestAsync().and_then(resolve).is_ok()
}

fn clean(s: &str) -> String {
    s.chars().filter(|c| !c.is_control() && !matches!(c, '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}'))
        .take(180).collect::<String>().trim().to_owned()
}

fn base64(bytes: &[u8]) -> String {
    const TABLE: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut result = String::with_capacity(bytes.len().div_ceil(3)*4);
    for p in bytes.chunks(3) {
        let n = (u32::from(p[0]) << 16) | (u32::from(*p.get(1).unwrap_or(&0)) << 8)
            | u32::from(*p.get(2).unwrap_or(&0));
        for i in 0..4 {
            result.push(if i > p.len() { '=' } else { TABLE[((n >> (18-i*6)) & 63) as usize] as char });
        }
    }
    result
}

fn cover(meta: &Metadata) -> Result<String> {
    let stream = resolve(meta.Thumbnail()?.OpenReadAsync()?)?;
    let n = stream.Size()?;
    if !(24..=1_572_864).contains(&n) { return Ok(String::new()); }
    let reader = DataReader::CreateDataReader(&stream.GetInputStreamAt(0)?)?;
    if resolve(reader.LoadAsync(n as u32)?)? != n as u32 { return Ok(String::new()); }
    let mut bytes = vec![0u8; n as usize];
    reader.ReadBytes(&mut bytes)?;
    let mime = if bytes.starts_with(b"\x89PNG\r\n\x1a\n") { "png" }
        else if bytes.starts_with(&[255,216,255]) { "jpeg" } else { return Ok(String::new()); };
    Ok(format!("data:image/{mime};base64,{}", base64(&bytes)))
}

fn millis() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as i64
}

fn times(start: i64, end: i64, current: i64, rate: f64, age_ms: i64) -> (i64, i64) {
    let length = end.saturating_sub(start) / 10_000;
    let elapsed = if (0..86_400_000).contains(&age_ms) { (age_ms as f64 * rate) as i64 } else { 0 };
    let pos = (current.saturating_sub(start) / 10_000).saturating_add(elapsed);
    if !(1..=359_999_999).contains(&length) { (0,0) } else { (pos.clamp(0,length),length) }
}

#[derive(Default)]
struct Player {
    manager: Option<Manager>,
    #[cfg(test)]
    fixture_only: bool,
    identity: Option<Session>,
    serial: u32,
    key: String,
    last_playing: bool,
    last_sent_empty: bool,
}
impl Player {
    fn selected(&self) -> Option<Session> {
        let manager = self.manager.as_ref()?;
        #[cfg(test)]
        if self.fixture_only {return crate::players::fixture(manager);}
        crate::players::select(manager)
    }
    fn clear(&mut self) {
        self.identity = None;
        self.key.clear();
        self.last_playing = false;
    }
    fn sample(&mut self, generation: u32) -> Result<()> {
        if self.manager.is_none() {
            self.manager = Some(resolve(Manager::RequestAsync()?)?);
        }
        let session = match self.selected() {
            Some(s) => s,
            None => {
                if !self.last_sent_empty { emit(json!({"type":"media", "generation":generation, "song":null})); }
                self.last_sent_empty = true;
                self.clear();
                return Ok(());
            }
        };
        let info = session.GetPlaybackInfo()?;
        let playing = info.PlaybackStatus()? == Status::Playing;
        let buttons = info.Controls()?;
        let meta = resolve(session.TryGetMediaPropertiesAsync()?)?;
        let title = clean(&meta.Title().unwrap_or_default().to_string_lossy());
        let mut artist = clean(&meta.Artist().unwrap_or_default().to_string_lossy());
        if artist.is_empty() {artist = clean(&meta.AlbumArtist().unwrap_or_default().to_string_lossy());}
        let album = clean(&meta.AlbumTitle().unwrap_or_default().to_string_lossy());
        let source = clean(&session.SourceAppUserModelId().unwrap_or_default().to_string_lossy());
        let new_key = format!("{source}\0{title}\0{artist}\0{album}");
        let changed = self.key != new_key || self.identity.as_ref() != Some(&session);
        if changed {
            self.serial = self.serial.wrapping_add(1).max(1);
            self.identity = Some(session.clone());
            self.key = new_key;
        }
        self.last_playing = playing;
        self.last_sent_empty = false;
        let now = millis();
        let rate = info.PlaybackRate().and_then(|r| r.Value()).ok()
            .filter(|r| r.is_finite() && (0.01..=8.).contains(r)).unwrap_or(1.);
        let (position,duration) = session.GetTimelineProperties().map(|line| {
            let epoch = line.LastUpdatedTime().map(|t| t.UniversalTime/10_000 - 11_644_473_600_000).unwrap_or(0);
            times(line.StartTime().unwrap_or_default().Duration, line.EndTime().unwrap_or_default().Duration,
                line.Position().unwrap_or_default().Duration, if playing {rate} else {0.}, now.saturating_sub(epoch))
        }).unwrap_or_default();
        let toggle = buttons.IsPlayPauseToggleEnabled().unwrap_or(false)
            || (if playing {buttons.IsPauseEnabled()} else {buttons.IsPlayEnabled()}).unwrap_or(false);
        let song = json!({
            "id":self.serial, "title":title, "artist":artist, "album":album, "source":crate::players::family(&source),
            "playing":playing, "rate":rate, "at":now, "position":position, "duration":duration,
            "canToggle":toggle, "canPrev":buttons.IsPreviousEnabled().unwrap_or(false),
            "canNext":buttons.IsNextEnabled().unwrap_or(false),
            "canSeek":duration>0 && buttons.IsPlaybackPositionEnabled().unwrap_or(false)
        });
        emit(json!({"type":"media","generation":generation,"song":song}));
        if changed {
            if let Ok(image) = cover(&meta) {
                if !image.is_empty() {
                    emit(json!({"type":"cover","generation":generation,"id":self.serial,"image":image}));
                }
            }
        }
        Ok(())
    }

    fn command(&self, name: &str, ms: u64, serial: u32) -> Result<bool> {
        if self.serial != serial {return Ok(false);}
        let Some(s) = self.selected() else {return Ok(false)};
        if self.identity.as_ref() != Some(&s) {return Ok(false);}
        let info = s.GetPlaybackInfo()?;
        let c = info.Controls()?;
        match name {
            "prev" if c.IsPreviousEnabled()? => resolve(s.TrySkipPreviousAsync()?),
            "next" if c.IsNextEnabled()? => resolve(s.TrySkipNextAsync()?),
            "toggle" if c.IsPlayPauseToggleEnabled()? => resolve(s.TryTogglePlayPauseAsync()?),
            "toggle" if info.PlaybackStatus()? == Status::Playing && c.IsPauseEnabled()? => resolve(s.TryPauseAsync()?),
            "toggle" if c.IsPlayEnabled()? => resolve(s.TryPlayAsync()?),
            "seek" if c.IsPlaybackPositionEnabled()? && ms <= 359_999_999 => {
                let line = s.GetTimelineProperties()?;
                let p = line.StartTime()?.Duration.saturating_add(ms as i64 * 10_000);
                if p > line.EndTime()?.Duration {return Ok(false);}
                resolve(s.TryChangePlaybackPositionAsync(p)?)
            }
            _ => Ok(false),
        }
    }
}

pub fn run(rx: Receiver<Request>) {
    let initialized = unsafe { RoInitialize(RO_INIT_MULTITHREADED) }.is_ok();
    let mut p = Player::default();
    let mut generation = 0;
    let mut enabled = false;
    let mut failures = 0u8;
    loop {
        let delay = if !enabled { 60_000 } else if failures > 0 { 5_000 }
            else if p.last_playing { 950 } else { 1800 };
        match rx.recv_timeout(Duration::from_millis(delay)) {
            Ok(Request::Listen(epoch, on)) => {
                enabled = on;
                generation = epoch;
                p = Player::default();
                failures = 0;
            }
            Ok(Request::Control(epoch, action, pos, id)) => {
                if !enabled || epoch != generation {continue;}
                let ok = p.command(&action, pos, id).unwrap_or(false);
                emit(json!({"type":"result", "generation":generation, "ok":ok}));
                std::thread::sleep(Duration::from_millis(140));
            }
            Ok(Request::Refresh) | Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => break,
        }
        if !enabled {continue;}
        if initialized && p.sample(generation).is_ok() {
            failures = 0;
        } else {
            failures = failures.saturating_add(1);
            if failures == 1 {
                emit(json!({"type":"media","generation":generation,"song":Value::Null,"error":true}));
            }
            p.manager = None;
            p.clear();
            p.last_sent_empty=false;
        }
    }
}

#[test]
fn handles_timeline_lag_and_limits() {
    assert_eq!(times(10_000, 50_010_000, 5_010_000, 1.5, 1000), (2000,5000));
    assert_eq!(times(0, 10_000, 0, 0., 45), (0,1));
    assert_eq!(times(0, -1, -1, 1., 300), (0,0));
    assert_eq!(times(0, i64::MAX, i64::MAX, 1., 99999), (0,0));
}
#[test]
fn metadata_and_art_transport() {
    assert_eq!(clean(" \u{202e}海\n风"), "海风");
    assert_eq!(base64(b"f"), "Zg==");
    assert_eq!(base64(b"fo"), "Zm8=");
    assert_eq!(base64(b"foo"), "Zm9v");
}

#[cfg(test)]
#[path = "media_test.rs"]
mod fixture;
