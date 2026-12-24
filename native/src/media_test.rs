//! An opt-in Windows integration fixture, not part of the production binary.
//! It publishes its own silent SMTC session and only sends controls to that
//! same session after verifying the unique metadata. No audio output.
use super::*;
use windows::{
    core::{factory,w,PCWSTR,HRESULT},
    Foundation::{TimeSpan,TypedEventHandler},
    Media::{SystemMediaTransportControls as Controls, MediaPlaybackStatus as PlayStatus,
        MediaPlaybackType, SystemMediaTransportControlsTimelineProperties as Timeline,
        SystemMediaTransportControlsButton as Button, PlaybackPositionChangeRequestedEventArgs as Seek,
        SystemMediaTransportControlsButtonPressedEventArgs as Press},
    Win32::{System::WinRT::ISystemMediaTransportControlsInterop, UI::WindowsAndMessaging::*}
};
use std::sync::mpsc::channel;

#[link(name="shell32")]
extern "system" {fn SetCurrentProcessExplicitAppUserModelID(id: PCWSTR) -> HRESULT;}

#[test]
#[ignore = "uses a short-lived dedicated Windows SMTC test session"]
fn owned_session() -> Result<()> {
    unsafe { RoInitialize(RO_INIT_MULTITHREADED)?; SetCurrentProcessExplicitAppUserModelID(w!("TikoIsland.SilentFixture")).ok()?; }
    let hwnd=unsafe {CreateWindowExW(WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE,w!("STATIC"),w!("Tiko Island fixture"),
        WS_POPUP,0,0,32,32,None,None,None,None)?};
    let interop:ISystemMediaTransportControlsInterop=factory::<Controls,_>()?;
    let controls:Controls=unsafe{interop.GetForWindow(hwnd)?};
    controls.SetIsEnabled(true)?;
    controls.SetIsPauseEnabled(true)?;
    controls.SetIsPlayEnabled(true)?;
    controls.SetIsPreviousEnabled(true)?;
    controls.SetIsNextEnabled(true)?;
    let updater=controls.DisplayUpdater()?;
    updater.SetType(MediaPlaybackType::Music)?;
    let marker=format!("Tiko Silent Fixture {}",std::process::id());
    updater.MusicProperties()?.SetTitle(&marker.clone().into())?;
    updater.MusicProperties()?.SetArtist(&"Tiko QA".into())?;
    updater.Update()?;
    let line=Timeline::new()?;
    let time=|ms| TimeSpan{Duration:ms*10_000_i64};
    line.SetStartTime(time(0))?;
    line.SetEndTime(time(156000))?;
    line.SetMinSeekTime(time(0))?;
    line.SetMaxSeekTime(time(156000))?;
    line.SetPosition(time(37000))?;
    controls.UpdateTimelineProperties(&line)?;
    let (tx,rx)=channel();
    let (pos_tx,pos_rx)=channel();
    let id=controls.ButtonPressed(&TypedEventHandler::<Controls,Press>::new(move |_,evt|{
        if let Some(event)=evt.as_ref(){let _=tx.send(event.Button()?.0);}
        Ok(())
    }))?;
    let seek_id=controls.PlaybackPositionChangeRequested(&TypedEventHandler::<Controls,Seek>::new(move|_,evt|{
        if let Some(event)=evt.as_ref(){let _=pos_tx.send(event.RequestedPlaybackPosition()?.Duration/10_000);}
        Ok(())
    }))?;
    controls.SetPlaybackStatus(PlayStatus::Playing)?;
    let mut player=Player {fixture_only:true, ..Default::default()};
    for _ in 0..16{
        std::thread::sleep(Duration::from_millis(125));
        player.sample(99)?;
        if player.identity.is_some() && player.key.contains(&marker){break;}
    }
    assert!(player.key.contains(&marker),"Refusing to issue controls without the exact test track");
    assert!(player.last_playing);
    let item=player.identity.as_ref().unwrap();
    let selected=crate::players::fixture(player.manager.as_ref().unwrap()).unwrap();
    assert!(selected==*item,"Repeated GetSessions must select the original fixture");
    assert_eq!(item.GetTimelineProperties()?.EndTime()?.Duration,1560000000);
    assert!(!player.command("next",0,player.serial+1)?);
    let timeout=Duration::from_secs(2);
    for (command,event) in [("prev",Button::Previous),("next",Button::Next),("toggle",Button::Pause)] {
        assert!(player.command(command,0,player.serial)?,"rejected {command}");
        assert_eq!(rx.recv_timeout(timeout).unwrap(),event.0,"wrong event for {command}");
    }
    controls.SetPlaybackStatus(PlayStatus::Paused)?;
    std::thread::sleep(Duration::from_millis(320));
    player.sample(99)?;
    assert!(!player.last_playing);
    assert!(player.command("toggle",0,player.serial)?);
    assert_eq!(rx.recv_timeout(timeout).unwrap(),Button::Play.0);
    if selected.GetPlaybackInfo()?.Controls()?.IsPlaybackPositionEnabled()? {
        assert!(player.command("seek",74000,player.serial)?);
        assert_eq!(pos_rx.recv_timeout(timeout).unwrap(),74000);
        println!("PASS seek");
    } else { println!("SKIP seek not offered by test SMTC session"); }
    controls.RemoveButtonPressed(id)?;
    controls.RemovePlaybackPositionChangeRequested(seek_id)?;
    controls.SetPlaybackStatus(PlayStatus::Stopped)?;
    controls.SetIsEnabled(false)?;
    unsafe {DestroyWindow(hwnd)?;}
    Ok(())
}
