import {app,BrowserWindow,clipboard,dialog,ipcMain,Menu,nativeImage,nativeTheme,Notification,
  powerMonitor,screen,shell,systemPreferences,Tray,type MenuItemConstructorOptions,type IpcMainEvent} from "electron"
import {join} from "node:path"
import {Worker} from "node:worker_threads"
import {pathToFileURL} from "node:url"
import {clamp,clockText,defaults,labels,materials,pages,parsePrefs,trackKey,
  type Command,type Geometry,type Notice,type Page,type Prefs,type Song,type State} from "../shared/model"
import {dock,shape,rounded} from "../shared/geometry"
import {advance,preset,timerAction} from "../shared/timer"
import {Progress} from "../shared/progress"
import {Native} from "./native"
import {metrics} from "./metrics"
import {History} from "./history"
import {Storage} from "./storage"
import {LyricStore} from "./lyrics"

const software=process.argv.includes("--software-rendering")
const product="Tiko Island"
const softwareGlass=software||process.argv.includes("--no-native-glass")
app.setName(product)
app.setAppUserModelId("com.tiko.island")
app.setPath("userData",join(app.getPath("appData"),"Tiko Island"))
// Electron chooses the compositor before ready. Keep the live mode separate
// from the preference for the next launch. The backdrop lives in Windows.
const store=new Storage(app.getPath("userData"))
const prefsAtLaunch=store.readPrefs()
const renderMode=software?"basic":prefsAtLaunch.lowMemory?"light":"webgl"
if(renderMode!=="webgl"){
  app.disableHardwareAcceleration()
  app.commandLine.appendSwitch("disable-webgl")
}
app.commandLine.appendSwitch("disable-http-cache")
const root=app.getAppPath()
const iconPath=join(root,"assets","island.ico")
const documentFile=join(__dirname,"index.html")
let w:BrowserWindow
let tray:Tray|null=null
let surface:Native
let lyrics:LyricStore
let s:State
let worker:Worker|undefined
let userHidden=false,full=false,locked=false,prepared=false,quitting=false,modal=false
let fullOverride=false
let restoreAt=0
let pinned=false
let panel:Page|null=null
let frame:Geometry={x:151,y:8,w:192,h:46,r:23}
let art=""
let originalKey=""
let timer:NodeJS.Timeout|undefined
let agentsTimer:NodeJS.Timeout|undefined
let metricsTimer:NodeJS.Timeout|undefined
let historyWrite:NodeJS.Timeout|undefined
let persistedError=false
const progress=new Progress()
const history=new History()
const monitor=()=>screen.getAllDisplays().find(d=>String(d.id)===s.prefs.monitor)??screen.getPrimaryDisplay()
const off=()=>userHidden||locked||(full&&!fullOverride&&s.prefs.fullscreen)
const privateView=()=>off()||s.prefs.privacy
const allowedMusic=()=>!privateView()&&s.prefs.music
const allowedClips=()=>!privateView()&&s.prefs.clipboard
const allowedAgents=()=>!privateView()&&s.prefs.agents

function post(n:Notice) {
  if(prepared&&!quitting&&w&&!w.isDestroyed()&&!w.webContents.isDestroyed())w.webContents.send("tide:update",n)
}
function broadcast(){
  s.clips=allowedClips()?history.items.length:0
  post({type:"state",value:s})
}
function sendClips(){
  post({type:"clips",list:allowedClips() && panel==="clips"?history.items:[]})
}
function clips(){
  if(history.expire())historyChanged(true)
  else sendClips()
}
function showCover(){post({type:"cover",image:allowedMusic()?art:"",id:s.song?.id||0})}
function toast(message:string){post({type:"toast",message})}
function openPage(page:Page|"auto"|"close"|"toggle") {post({type:"open",page})}
function persist(){
  if(!store.savePrefs(s.prefs)) toast("设置保存失败，本次仍会生效")
}
function historySave(now=false) {
  clearTimeout(historyWrite)
  if(!s.prefs.keepClips||persistedError)return
  const save=()=>{
    if(history.expire()&&!quitting){sendClips();broadcast()}
    if(history.items.length? !store.saveClips(history.items) : !store.purgeClips())toast("剪贴板历史保存失败")
  }
  if(now)save()
  else historyWrite=setTimeout(save,300)
}
function historyChanged(immediate=false){
  if(history.expire())immediate=true
  sendClips()
  broadcast()
  historySave(immediate)
}
function systemState(){
  s.solid=nativeTheme.shouldUseHighContrastColors || nativeTheme.prefersReducedTransparency
  s.reduce=s.solid||systemPreferences.getAnimationSettings().prefersReducedMotion
  if(w&&!w.isDestroyed())w.webContents.setImageAnimationPolicy(s.reduce||s.prefs.reduce?"noAnimation":"animate")
}
function move(){
  if(quitting||w.isDestroyed())return
  const d=monitor()
  s.screens=screen.getAllDisplays().map((t,i)=>({id:String(t.id),label:
    (t.label||"显示器 "+(i+1))+" · "+t.size.width+"×"+t.size.height}))
  const bounds=dock(d.workArea,s.prefs)
  w.setBounds(bounds)
  w.webContents.setZoomFactor(Math.min(1,bounds.width/494,bounds.height/478))
  draw(true)
  broadcast()
}
function draw(force=false) {
  if(!surface||w.isDestroyed())return
  const enabled=!off()&&w.isVisible()&&!s.solid&&s.prefs.mode!=="black"&&!softwareGlass
  surface.draw(frame,monitor().scaleFactor,enabled?materials[s.prefs.mode].blur:0,force)
}
function applyShape(g:Geometry){
  const factor=w.webContents.getZoomFactor()
  const [width,height]=w.getContentSize()
  const a=shape({x:g?.x*factor,y:g?.y*factor,w:g?.w*factor,h:g?.h*factor,r:g?.r*factor},width,height)
  if(!a)return
  frame=a
  // one-pixel allowance for the antialiased optical edge
  const margin=shape({x:a.x-1,y:a.y-1,w:a.w+2,h:a.h+2,r:a.r+1},width,height)!
  w.setShape(rounded(margin))
  draw()
}
function setPanel(page:Page|null,pin=false){
  panel=page
  pinned=!!page&&pin
  clips()
}
function collapse(){
  setPanel(null)
  openPage("close")
}
function deactivate(){
  if(!pinned&&!modal&&panel)collapse()
}
function menuItems():MenuItemConstructorOptions[]{
  return [
    {label:userHidden?"显示汐岛":"临时隐藏",click:()=>visibility(!userHidden)},
    {label:restoreAt?"定时恢复 · "+clockText(new Date(restoreAt)):"定时隐藏",submenu:
      [5,15,30,60].map(minutes=>({label:"隐藏 "+minutes+" 分钟",click:()=>visibility(true,minutes)}))},
    {type:"separator"},
    ...pages.map(page=>({label:labels[page],click:()=>show(page)})),
    {type:"separator"},
    {label:"隐私模式",type:"checkbox",checked:s.prefs.privacy,click:()=>change("privacy",!s.prefs.privacy)},
    {label:"固定展开",type:"checkbox",enabled:!!panel,checked:pinned,click:()=>postPin()},
    {label:"退出汐岛",click:()=>app.quit()}
  ]
}
function postPin(){
  if(panel)post({type:"pin"})
}
function popup(){if(tray)tray.popUpContextMenu(Menu.buildFromTemplate(menuItems()))}
function initTray(){
  tray=new Tray(nativeImage.createFromPath(iconPath))
  tray.setToolTip("汐岛 · Tiko Island")
  tray.on("right-click",popup)
  tray.on("click",()=>{if(off())visibility(false);else show("toggle")})
}
function show(page:Page|"auto"|"toggle"){
  visibility(false)
  if(locked)return
  w.show()
  w.focus()
  openPage(page)
}
function visibility(hidden:boolean,minutes=0) {
  restoreAt=hidden&&minutes>0?Date.now()+minutes*60_000:0
  userHidden=hidden
  if(hidden)fullOverride=false
  else if(full)fullOverride=true
  applyVisibility()
}
function updateScreen(isFull:boolean){
  if(full===isFull)return
  full=isFull
  if(!full)fullOverride=false
  applyVisibility()
}
function applyVisibility(){
  if(!prepared||quitting)return
  if(off()){
    collapse()
    draw(true)
    w.hide()
  }else if(!w.isVisible()){
    w.showInactive()
    draw(true)
  }
  const hiddenTip=restoreAt?"汐岛 · "+clockText(new Date(restoreAt))+" 恢复":"汐岛 · 已隐藏"
  tray?.setToolTip(userHidden?hiddenTip:s.prefs.privacy?"汐岛 · 隐私模式":"汐岛 · Tiko Island")
  configure()
}
function updateAgents(){
  if(!allowedAgents()){
    clearInterval(agentsTimer)
    void worker?.terminate()
    worker=undefined
    s.agents=[]
    return
  }
  if(worker)return
  const watcher=new Worker(join(__dirname,"agents.cjs"),{workerData:{titles:s.prefs.agentTitles}})
  worker=watcher
  const scan=()=>watcher.postMessage("scan")
  watcher.on("message",items=>{
    if(watcher!==worker||!allowedAgents()||!Array.isArray(items))return
    if(JSON.stringify(s.agents)!==JSON.stringify(items)){s.agents=items;broadcast()}
  })
  watcher.on("error",()=>{
    if(watcher!==worker)return
    clearInterval(agentsTimer)
    worker=undefined
    s.agents=[]
    broadcast()
    toast("助手状态暂时不可用，请重新开启")
  })
  scan()
  agentsTimer=setInterval(scan,2400)
}
function configure(){
  surface.configure(allowedMusic(),allowedClips(),s.prefs.fullscreen&&!locked&&(!userHidden||restoreAt>0))
  if(!allowedMusic()) clearMusic()
  updateAgents()
  clips()
  broadcast()
}
function clearMusic(){
  s.song=null
  progress.update(null,Date.now())
  originalKey=art=""
  s.mediaError=false
  lyrics.stop()
  showCover()
}
function onSong(song:Song|null,err:boolean) {
  if(!allowedMusic()) return
  const old=s.song
  const now=Date.now()
  s.mediaError=err
  if(!song){
    if(old)clearMusic()
    s.mediaError=err
    broadcast()
    return
  }
  const next=progress.update(song,now)!
  const key=trackKey(song)
  if(old?.id!==song.id||key!==originalKey||old?.source!==song.source){
    if(old&&key===originalKey)lyrics.stop()
    art=""
    originalKey=key
    s.pausedAt=song.playing?0:now
  }
  if(old?.playing&&!song.playing)s.pausedAt=now
  s.song=next
  broadcast()
  if(old?.id!==song.id||old?.source!==song.source)showCover()
  void lyrics.sync(next,s.prefs.lyricMode)
}
function finish(){
  if(off()||!s.prefs.notify||s.prefs.privacy)return
  try{
    if(Notification.isSupported()){
      const note=new Notification({title:"专注完成",body:Math.round(s.focus.total/60_000)+" 分钟到了，休息一下。",icon:iconPath})
      note.on("click",()=>show("focus"))
      note.show()
    }
  }catch{toast("专注完成，休息一下")}
}
function tick(){
  // Also runs on resume and unlock, while hidden and in privacy mode.
  if(history.expire())historyChanged(true)
  if(restoreAt&&Date.now()>=restoreAt){
    // A scheduled restore respects a full-screen application and never takes focus.
    restoreAt=0
    userHidden=false
    applyVisibility()
  }
  const f=advance(s.focus,Date.now())
  if(f!==s.focus){s.focus=f;broadcast();finish()}
}
function agentGuide(){
  const file=app.isPackaged?join(process.resourcesPath,"guides","助手接入.txt"):join(root,"docs","助手接入.txt")
  void shell.openPath(file).then(error=>{if(error)toast("请查看使用指南中的助手接入说明")})
}
function change(key:keyof Prefs,value:unknown){
  if(!Object.hasOwn(defaults,key)||typeof defaults[key]!==typeof value||key==="minutes")return
  const previous=s.prefs
  const p=parsePrefs({...previous,[key]:value})
  if(previous[key]===p[key])return
  if(key==="lowMemory"){
    if(!store.savePrefs(p)){toast("无法保存渲染设置");return}
    s.prefs=p
    broadcast()
    return
  }
  if(key==="startup") {
    if(!app.isPackaged){toast("正式便携版可设置开机启动");return}
    try{
      const exe=process.env.PORTABLE_EXECUTABLE_FILE||process.execPath
      app.setLoginItemSettings({openAtLogin:p.startup,path:exe,args:[],name:"TikoIsland"})
    }catch{toast("无法调整开机启动");return}
  }
  if(key==="keepClips"&&p.keepClips){
    history.expire()
    if(persistedError||!store.saveClips(history.items)){toast("无法启用本地加密保存");return}
  }
  if(!p.keepClips&&previous.keepClips){
    clearTimeout(historyWrite)
    if(!store.purgeClips()){toast("无法清除磁盘历史，请检查文件权限");return}
    persistedError=false
  }
  if(!p.clipboard)history.clear()
  if(previous.agentTitles!==p.agentTitles){
    clearInterval(agentsTimer)
    const oldWorker=worker
    worker=undefined
    void oldWorker?.terminate()
    // Redact immediately without blinking back to the clock during a rescan.
    for(const item of s.agents){
      delete item.title
      for(const task of item.tasks??[])delete task.title
    }
  }
  s.prefs=p
  if(key==="reduce")systemState()
  if (key==="lyricMode"&&s.song&&allowedMusic())void lyrics.sync(s.song,p.lyricMode)
  if(key==="fullscreen"){full=fullOverride=false}
  if(key==="privacy"||key==="fullscreen"||key==="monitor"){
    if(key==="monitor")full=fullOverride=false
    applyVisibility()
  }
  if(["align","monitor","margin"].includes(key))move()
  if (key==="mode"||key==="density")draw(true)
  if(!["privacy","fullscreen","monitor"].includes(key))configure()
  persist()
}
async function handle(command:Command) {
  if(!command||typeof command!=="object")return
  switch(command.kind) {
    case "panel":{
      if(command.page!==null&&!pages.includes(command.page))return
      if(!off()||command.page===null)setPanel(command.page,command.pinned===true)
      break
    }
    case "pref": change(command.key,command.value);break
    case "focus":{
      if(command.action==="preset"){
        if(!Number.isFinite(command.value)||["running","paused"].includes(s.focus.phase))return
        s.prefs.minutes=Math.round(clamp(command.value!,1,120))
        persist()
      }
      const prev=s.focus
      s.focus=timerAction(prev,s.prefs.minutes,command.action,Date.now())
      if(s.focus.phase==="done"&&prev.phase==="running")finish()
      broadcast()
      break
    }
    case "player":{
      if(!s.song||!allowedMusic()||s.song.id!==command.id||!["prev","toggle","next","seek"].includes(command.action))return
      if(command.action==="seek"&&(!s.song.canSeek||!Number.isFinite(command.ms)))return
      const ms=Math.round(clamp(command.ms||0,0,s.song.duration))
      surface.play(command.action,command.id,ms)
      break
    }
    case "lyrics":{
      if(command.action==="clearCache"){lyrics.clearCache();return}
      if(command.action==="folder"||command.action==="detach"){
        if(modal||privateView())return
        const detach=command.action==="detach"
        if(!detach&&!allowedMusic())return
        modal=true
        try{
          const folder=detach?"":(await dialog.showOpenDialog(w,{title:"选择存有「歌手 - 歌名.lrc」的本地文件夹",properties:["openDirectory"]})).filePaths[0]
          if(folder===undefined||privateView())return
          if(await lyrics.setFolder(folder)){
            s.library=lyrics.hasFolder
            broadcast()
            if(s.song&&allowedMusic())void lyrics.sync(s.song,s.prefs.lyricMode,true)
          }
        }finally{modal=false}
        return
      }
      const track=s.song
      if(!track||!allowedMusic())return
      switch(command.action){
        case "import":{
          if(modal||!track.title)return
          modal=true
          try{
            const file=await dialog.showOpenDialog(w,{title:"为当前歌曲导入同步歌词",properties:["openFile"],filters:[{name:"LRC 歌词",extensions:["lrc"]}]})
            if(!file.canceled && file.filePaths[0] && allowedMusic())await lyrics.loadFile(file.filePaths[0],track)
          }finally{modal=false}
          break
        }
        case "align":{
          if(track.estimated&&Number.isFinite(command.ms)){
            const updated=progress.align(command.ms!,Date.now())
            if(updated){s.song=updated;broadcast();toast("已对齐当前歌词")}
          }
          break
        }
        case "shift":if([0,-500,500].includes(command.ms!))lyrics.shift(command.ms!);break
        case "forget": lyrics.forget(track);break
        case "retry": await lyrics.sync(track,s.prefs.lyricMode,true);break
      }
      break
    }
    case "clips":{
      if(!allowedClips()||panel!=="clips")return
      if(history.expire())historyChanged(true)
      const id=command.id||""
      if(command.action==="fetch"){clips();return}
      if(command.action==="clear"){
        history.clear()
        persistedError=false
        historyChanged(true)
        return
      }else if(command.action==="remove")history.remove(id)
      else if(command.action==="pin") {if(!history.pin(id))toast("最多可固定 12 条")}
      else if(command.action==="copy"){
        const item=history.get(id)
        if(!item)return
        clipboard.writeText(item.text)
        toast("已复制")
        return
      }
      historyChanged()
      break
    }
    case "window":{
      switch(command.action){
        case "hide":visibility(true);break
        case "quit":app.quit();break
        case "tray":popup();break
        case "retryNative":surface.reconnect();break
        case "refresh":surface.refresh();broadcast();showCover();post({type:"lyric",value:lyrics.value});break
        case "agentsGuide":agentGuide();break
      }
    }
  }
}
function authorized(event:IpcMainEvent) {
  return !quitting && !!w && !w.isDestroyed() && event.sender===w.webContents &&
    event.senderFrame===w.webContents.mainFrame && event.senderFrame?.url===pathToFileURL(documentFile).href
}
function attach(){
  ipcMain.on("tide:ready",e=>{
    if(!authorized(e))return
    prepared=true
    setPanel(null)
    if(persistedError)toast("已保留原历史文件，请检查本机加密状态")
    applyVisibility()
    broadcast()
    showCover()
    post({type:"lyric",value:lyrics.value})
  })
  ipcMain.on("tide:bounds",(e,g)=>{if(authorized(e))applyShape(g)})
  ipcMain.on("tide:command",(e,cmd)=>{if(authorized(e))void handle(cmd).catch(()=>toast("操作未完成，请稍后重试"))})
}
function begin(){
  const prefs=prefsAtLaunch
  s={version:app.getVersion(),renderMode,prefs,song:null,focus:preset(prefs.minutes),pausedAt:0,agents:[],
     native:false,glass:false,solid:false,reduce:false,mediaError:false,library:false,clips:0,screens:[],metrics:metrics()}
  if(prefs.keepClips){
    const raw=store.readClips()
    if(raw===null)persistedError=true
    else {
      history.restore(raw)
      if(history.items.length!==raw.length)historySave(true)
    }
  }
  systemState()
  const area=dock(monitor().workArea,s.prefs)
  w=new BrowserWindow({...area,title:product,icon:iconPath,frame:false,transparent:true,
    show:false,skipTaskbar:true,focusable:true,alwaysOnTop:true,hasShadow:false,
    resizable:false,minimizable:false,maximizable:false,fullscreenable:false,
    backgroundColor:"#00000000",autoHideMenuBar:true,
    webPreferences:{preload:join(__dirname,"preload.cjs"),contextIsolation:true,nodeIntegration:false,
      imageAnimationPolicy:s.reduce||prefs.reduce?"noAnimation":"animate",
      sandbox:true,webgl:renderMode==="webgl",webSecurity:true,spellcheck:false,devTools:!app.isPackaged,
      navigateOnDragDrop:false,backgroundThrottling:true,webviewTag:false,partition:"tiko-session"}})
  Menu.setApplicationMenu(null)
  w.setAlwaysOnTop(true,"floating")
  w.webContents.setWindowOpenHandler(()=>({action:"deny"}))
  w.webContents.on("will-navigate",e=>e.preventDefault())
  w.webContents.on("will-attach-webview",e=>e.preventDefault())
  const ses=w.webContents.session
  ses.setPermissionCheckHandler(()=>false)
  ses.setPermissionRequestHandler((_contents,_permission,done)=>done(false))
  ses.webRequest.onBeforeRequest({urls:["http://*/*","https://*/*","ws://*/*","wss://*/*"]},(_details,done)=>done({cancel:true}))
  w.on("blur",deactivate)
  w.on("closed",()=>{if(!quitting)app.quit()})
  w.webContents.on("render-process-gone",()=>{if(!quitting){prepared=false;w.hide();draw(true);w.reload()}})
  w.webContents.on("did-fail-load",()=>app.exit(3))
  lyrics=new LyricStore(store,value=>post({type:"lyric",value}),toast)
  s.library=lyrics.hasFolder
  surface=new Native(w,{
    ready:ok=>{
      s.native=ok
      if(!ok){s.glass=false;clearMusic();if(full){full=false;applyVisibility()}}
      draw(true)
      broadcast()
    },
    glass:active=>{s.glass=active;broadcast()},
    screen:updateScreen,
    text:value=>{if(allowedClips()&&history.add(value))historyChanged()},
    media:onSong,
    cover:(id,image)=>{if(s.song?.id===id&&allowedMusic()){art=image;showCover()}},
    error:()=>toast("播放器未接受指令，请检查系统媒体控制")
  })
  attach()
  applyShape(frame)
  move()
  screen.on("display-added",move)
  screen.on("display-removed",move)
  screen.on("display-metrics-changed",move)
  nativeTheme.on("updated",()=>{systemState();draw(true);broadcast()})
  powerMonitor.on("lock-screen",()=>{locked=true; applyVisibility()})
  powerMonitor.on("unlock-screen",()=>{tick();locked=false;applyVisibility()})
  powerMonitor.on("resume",()=>{tick();move();draw(true);surface.refresh()})
  initTray()
  timer=setInterval(tick,500)
  metricsTimer=setInterval(()=>{if(!off()&&panel==="today"){s.metrics=metrics();broadcast()}},2500)
  surface.start()
  void w.loadFile(documentFile)
}

if(!app.requestSingleInstanceLock()){app.quit()}
else{
  app.on("second-instance",()=>{if(prepared)show("auto")})
  app.on("before-quit",()=>{
    quitting=true
    clearInterval(timer)
    clearInterval(metricsTimer)
    clearInterval(agentsTimer)
    if(s)historySave(true)
    surface?.stop()
    void worker?.terminate()
    tray?.destroy()
  })
  app.on("window-all-closed",()=>app.quit())
  app.whenReady().then(begin).catch(e=>{console.error(e);app.exit(2)})
}
