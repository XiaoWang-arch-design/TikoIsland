import {agentViews,asTime,capsule,clamp,clockText,contours,dayKey,finishes,indicators,materials,noLyrics,pad,pages,periods,position,tints,trackKey,
  type Command,type Geometry,type Notice,type Page,type Prefs,type State} from "../shared/model"
import {lineAt} from "../shared/lyrics"
import {left} from "../shared/timer"
import {Glass} from "./glass"
import {companions,currentTasks,elapsed,spotlight} from "../shared/tasks"
import {clipRows,dims,idlePrefs,remaining,view,type Ui} from "./ui"
import {defaultPet,isPetMove,petStates} from "../shared/model"
import {filters} from "./assistants"

const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T
const shell=$("shell"),content=$("content"),surface=$("surface"),bubble=$("message"),tip=$("tooltip")
let glass:Glass
const send=(command:Command)=>window.tiko.send(command)
const action=(cmd:Extract<Command,{kind:"window"}>["action"])=>send({kind:"window",action:cmd})
const preference=(key:keyof Prefs,value:unknown)=>send({kind:"pref",key,value})
let u:Ui
let key="",artId=0,previousTint="",lastGeometry:Geometry|undefined
let animation=0,manualScrollUntil=0,lineIndex=-10000,shapeKey="",timerId=0
let hideBubble:number,hideTip:number,hoverOpen:number,confirmTimer:number
let dragging=false,scrubbing=false,showingTip=false,lockScroll=0
let pendingFocus=false
let hoverPanel=false,overShell=false,idleTimer=0
function syncIdle(){
  const p=u.state.prefs
  if(u.page||p.privacy||!p.autoHide||p.idle==="line"||capsule(u.state,u.now)!=="today"){
    clearTimeout(idleTimer)
    idleTimer=0
    u.tucked=false
  }else if(!u.tucked&&!overShell&&!idleTimer){
    idleTimer=window.setTimeout(()=>{
      idleTimer=0
      if(!overShell&&!u.page){u.tucked=true;redraw(true)}
    },3000)
  }
}
let seekTrack=""
const seekKey=()=>u?.state.song?[u.state.song.source,u.state.song.id,trackKey(u.state.song)].join("\u001e"):""
const systemReduced=matchMedia("(prefers-reduced-motion: reduce)")
const reduced=()=>u.state.prefs.reduce||u.state.reduce||systemReduced.matches
function toast(text:string){
  clearTimeout(hideBubble)
  hideHint()
  bubble.textContent=text
  bubble.classList.add("visible")
  hideBubble=window.setTimeout(()=>bubble.classList.remove("visible"),2350)
}
function showHint(el:HTMLElement){
  if(!u.page || !el.dataset.hint || bubble.classList.contains("visible") || el.classList.contains("line") ||
    el.closest(".pet-states,.pet-styles,.pet-grid") || el.classList.contains("text-btn") || el.classList.contains("clip-text"))return
  tip.textContent=el.dataset.hint||""
  const r=shell.getBoundingClientRect(),q=el.getBoundingClientRect()
  const half=tip.offsetWidth/2+12
  const middle=q.left+q.width/2-r.left
  tip.style.left=clamp(middle,half,r.width-half)+"px"
  const top=q.top-r.top
  tip.style.top=(top<43?top+q.height+6:top-33)+"px"
  tip.classList.add("visible")
  showingTip=true
}
function hideHint(){
  clearTimeout(hideTip)
  if(showingTip)tip.classList.remove("visible")
  showingTip=false
}
function announce(){
  send({kind:"panel",page:u.page,pinned:u.pinned})
}
function open(page:Page|null,keyboard=false){
  if(!u)return
  hoverPanel=false
  hideHint()
  clearTimeout(hoverOpen)
  if(u.page===page&&page==="today")u.week=0
  if(u.page==="clips"&&page!=="clips"){u.search="";u.clips=[]}
  if(!page) {
    u.pinned=false
    u.week=0
    u.settings=0
    bubble.classList.remove("visible")
  }
  if(u.page!==page){u.expandedLyrics=false;manualScrollUntil=0}
  u.confirm=false
  u.page=page
  if(page==="settings"&&u.settings!==2&&u.settings!==3)u.settings=0
  if(page!=="agents"){u.agentSources=false;u.taskFilter=undefined}
  u.petTab=undefined
  pendingFocus=keyboard
  announce()
  redraw(true)
  if(page==="clips")send({kind:"clips",action:"fetch"})
}
function pin() {
  if(!u?.page)return
  u.pinned=!u.pinned
  announce()
  redraw()
}
function background(){
  const {state:s}=u,p=idlePrefs(u)
  const accent=tints[p.accent][1]
  const swatch=[p.mode,p.density,p.accent,p.contour,p.idle,p.privacy,s.glass,s.solid,reduced(),u.page].join("/")
  if(previousTint===swatch)return
  previousTint=swatch
  const dark=s.solid||p.mode==="black"
  const style=document.body.style
  style.setProperty("--accent",accent)
  const opacity=[.60,.74,.87][p.density]+(s.glass?0:.075)
  style.setProperty("--alpha",String(Math.min(.97,opacity)))
  document.body.dataset.mode=p.mode
  document.body.dataset.contour=p.contour
  document.body.dataset.idle=p.privacy?"clock":p.idle
  document.body.dataset.opaque=String(s.solid)
  document.body.classList.toggle("reduced",reduced())
  glass.material(accent,dark?0:materials[p.mode].rim,!reduced())
}
function apply(g:Geometry,moving=false) {
  lastGeometry=g
  const transform=`translate(${g.x.toFixed(2)}px,${g.y.toFixed(2)}px)`
  for(const el of [surface,shell]){
    el.style.transform=transform
    el.style.width=g.w.toFixed(2)+"px"
    el.style.height=g.h.toFixed(2)+"px"
    el.style.borderRadius=g.r.toFixed(2)+"px"
  }
  glass.box(g,moving)
  const a=[g.x,g.y,g.w,g.h,g.r].map(Math.round).join()
  if(shapeKey!==a){shapeKey=a;window.tiko.bounds(g)}
}
function resize(animate:boolean,swap=false){
  const {w,h}=dims(u),p=u.state.prefs,open=!!u.page
  const x=p.align==="left"?12:p.align==="right"?innerWidth-12-w:(innerWidth-w)*.5
  const rounding=contours.indexOf(p.contour)
  const target={x,y:Math.min(8,p.margin),w,h,r:open?[32,23,15][rounding]:Math.min(h/2,[h/2,15,9][rounding])}
  const from=lastGeometry
  const same=from&&Object.entries(target).every(([field,n])=>from[field as keyof Geometry]===n)
  cancelAnimationFrame(animation)
  animation=0
  content.style.width=w+"px"
  content.style.height=h+"px"
  if(!animate||reduced()||!from||same&&!swap) {
    apply(target)
    content.style.opacity="1"
    content.style.pointerEvents=""
    content.style.top="0"
    return
  }
  const duration=swap?225:open?340:255
  const start=performance.now()
  const frameMs=1000/60
  let nextFrame=start
  content.style.pointerEvents="none"
  content.style.opacity="0"
  function frame(now:number) {
    // On high-refresh displays, avoid asking the software compositor to
    // repaint the entire window more than 60 times a second.
    if(u.state.renderMode==="light"&&now<start+duration){
      if(now+.5<nextFrame){animation=requestAnimationFrame(frame);return}
      nextFrame=start+(Math.floor((now+.5-start)/frameMs)+1)*frameMs
    }
    const t=clamp((now-start)/duration,0,1)
    const ease=1-Math.pow(1-t,3)*Math.cos(t*2.75)
    const blend=(a:number,b:number)=>a+(b-a)*ease
    const height=blend(from!.h,h)
    if(!same&&t<1){
      apply({x:blend(from!.x,x),y:target.y,w:blend(from!.w,w),h:height,r:Math.min(height/2,blend(from!.r,target.r))},true)
    }
    const reveal=clamp((t-(swap?.04:.22))*2.3,0,1)
    content.style.top=(open?8*(1-reveal):(height-h)/2)+"px"
    content.style.opacity=String(1-(1-reveal)**2)
    if(t<1)animation=requestAnimationFrame(frame)
    else{
      apply(target)
      content.style.top="0"
      content.style.opacity="1"
      content.style.pointerEvents=""
      animation=0
    }
  }
  animation=requestAnimationFrame(frame)
}
function modeKey(){
  const {state:s,now,page}=u
  const mode=page??capsule(s,now)
  const f=s.focus,track=s.song
  const dt=new Date(now)
  const id:unknown[]=[page,mode,JSON.stringify(s.prefs),s.reduce,s.solid,u.pinned]
  switch(mode){
    case "today":id.push(dayKey(dt),dt.getHours(),u.week,u.tucked);break
    case "focus":id.push(f.phase,f.total,f.end);break
    case "music":id.push(track?.id,track?.source,track?.title,track?.artist,track?.playing,track?.duration,
      track?.estimated,track?.canNext,track?.canPrev,track?.canToggle,track?.canSeek,u.expandedLyrics,
      u.lyrics.source,u.lyrics.provider,u.lyrics.cached,u.lyrics.lines.length,u.lyrics.shift,artId,s.mediaError,s.native);break
    case "agents":{
      const tasks=currentTasks(s,now)
      const top=!page&&spotlight(tasks,s.prefs,now,reduced())
      id.push(JSON.stringify(s.agents),u.agentSources,u.taskFilter,top&&top.id,top&&top.slot,top&&top.phase,top&&top.at)
      if(!page)id.push(JSON.stringify(companions(s,now)),f.phase,f.end)
      break
    }
    case "clips":id.push(u.confirm);break
    case "settings":id.push(u.settings,u.petTab,s.native,s.glass,s.library,JSON.stringify(s.screens));break
  }
  if(page)id.push(s.song?.playing,f.phase==="running",s.agents.some(a=>a.phase==="waiting"),s.agents.some(a=>a.count>0))
  else if(s.prefs.agentView==="subtle")id.push(s.agents.map(a=>a.phase+"-"+a.count).join("/"))
  return id.join("|")
}
function redraw(animate=false,force=true) {
  if(!u)return
  u.now=Date.now()
  u.reduced=reduced()
  syncIdle()
  const nextKey=modeKey()
  if(nextKey===key&&!force){tick();return}
  if(dragging&&!force)return
  hideHint()
  const oldFocus=document.activeElement as HTMLElement
  const previous=oldFocus?.dataset?.act
  const lastActive=oldFocus?.id
  const draft=lastActive==="signature"&&oldFocus instanceof HTMLInputElement?
    {value:oldFocus.value,start:oldFocus.selectionStart,end:oldFocus.selectionEnd}:null
  const oldTasks=content.querySelector(".task-scroll")?.scrollTop||0
  const oldList=$("clip-list")?.scrollTop||0
  const scroll=$("lines")?.scrollTop
  const wasOpen=!document.body.classList.contains("collapsed")
  const samePage=shell.dataset.page===(u.page||"pill")
  const oldMode=shell.dataset.mode
  shell.dataset.page=u.page||"pill"
  shell.dataset.mode=u.page??capsule(u.state,u.now)
  const pulse=oldMode!==shell.dataset.mode
  document.body.classList.toggle("compact",u.state.prefs.compact)
  document.body.classList.toggle("collapsed",!u.page)
  key=nextKey
  background()
  content.innerHTML=view(u)
  lineIndex=-1000
  const signature=$<HTMLInputElement>("signature")
  if(signature&&draft&&samePage){
    signature.value=draft.value
    signature.focus({preventScroll:true})
    signature.setSelectionRange(draft.start,draft.end)
  }
  const input=$<HTMLInputElement>("search")
  if(input&&samePage&&lastActive==="search"){input.focus();input.setSelectionRange(input.value.length,input.value.length)}
  if($("clip-list")&&samePage)$("clip-list").scrollTop=oldList
  const tasks=content.querySelector(".task-scroll")
  if(tasks&&samePage)tasks.scrollTop=oldTasks
  if($("lines")&&scroll!==undefined&&manualScrollUntil>u.now)$("lines").scrollTop=scroll
  if(pendingFocus){
    content.querySelector<HTMLElement>(".tab.selected, .pill")?.focus({preventScroll:true})
    pendingFocus=false
  }else if(previous&&samePage&&oldFocus.matches(":focus-visible")){
    content.querySelector<HTMLElement>('[data-act="'+CSS.escape(previous)+'"]')?.focus({preventScroll:true})
  }
  resize(animate||!!oldMode&&pulse,wasOpen&&!!u.page)
  tick()
  schedule()
}
function schedule(){
  clearTimeout(timerId)
  const mode=u.page??capsule(u.state,u.now)
  const fast=mode==="music"&&u.state.song?.playing&&(u.expandedLyrics||!u.page&&u.state.prefs.lyricPill)
  // Align the next tick with the visible task's start (not the wall clock).
  const start=mode==="agents"?Number(content.querySelector<HTMLElement>("time[data-since]")?.dataset.since)||0:0
  const interval=fast?115:Math.max(75,1008-(Date.now()-start)%1000)
  timerId=window.setTimeout(()=>{
    u.now=Date.now()
    if(modeKey()!==key&&!dragging)redraw(false,false)
    else tick()
    schedule()
  },interval)
}
const set=(id:string,value:string)=>{
  const el=$(id)
  if(el&&el.textContent!==value)el.textContent=value
}
function tick(){
  const {state:s,now}=u
  const d=new Date(now)
  set("clock",clockText(d));set("seconds",pad(d.getSeconds()))
  set("cpu",s.metrics.cpu+"%");set("ram",s.metrics.ram+"%")
  set("uptime",Math.floor(s.metrics.uptime/3600)+" 时 "+Math.floor(s.metrics.uptime/60)%60+" 分")
  const f=s.focus
  if(f.phase==="running"){
    set("timer-text",asTime(left(f,now),true))
    const frac=left(f,now)/f.total
    content.querySelector(".arc")?.setAttribute("stroke-dasharray",frac+" 1")
    const bead=content.querySelector(".bead")
    if(bead){
      bead.setAttribute("cx",String(50+45*Math.sin(frac*Math.PI*2)))
      bead.setAttribute("cy",String(50-45*Math.cos(frac*Math.PI*2)))
    }
  }
  if(u.page==="agents"||!u.page){
    for(const el of content.querySelectorAll<HTMLElement>("time[data-since]")){
      const time=elapsed(Number(el.dataset.since),now)
      if(el.textContent!==time)el.textContent=time
    }
  }
  if(u.page==="agents")for(const el of content.querySelectorAll<HTMLElement>(".stamp")){
    const at=Number(el.dataset.at)
    const sec=Math.round(Math.max(0,now-at)/1000)
    if(at)el.textContent=sec<10?"刚刚":sec<60?sec+" 秒前":Math.floor(sec/60)+" 分钟前"
  }
  if(u.page==="clips")for(const time of content.querySelectorAll<HTMLElement>("time[data-clip-at]")){
    time.textContent=remaining(Number(time.dataset.clipAt),now)
  }
  const t=s.song
  if(!t||scrubbing)return
  const time=position(t,now)
  const seek=$<HTMLInputElement>("seek")
  if(seek){
    seek.value=String(Math.round(time))
    seek.style.setProperty("--at",(t.duration?time/t.duration*100:0)+"%")
    set("elapsed",asTime(time))
  }
  const l=u.lyrics,n=lineAt(l.lines,time,l.shift)
  if(s.prefs.lyricPill)set("pill-title",l.lines[n]?.value||t.title||"系统媒体")
  const list=$("lines")
  if(!list)return
  if(n!==lineIndex){
    list.querySelector(".now")?.classList.remove("now")
    list.querySelector('[data-act="jump-'+n+'"]')?.classList.add("now")
    lineIndex=n
    if(manualScrollUntil<now)goToLine(list,n)
  }else if(manualScrollUntil>0&&manualScrollUntil<now){
    manualScrollUntil=0
    goToLine(list,n)
  }
}
function goToLine(list:HTMLElement,n:number){
  list.scrollTo({top:Math.max(0,n)*34,behavior:reduced()?"instant":"smooth"})
}
function updateClips(){
  const area=$("clip-list")
  if(!area)return
  const old=area.scrollTop
  area.innerHTML=clipRows(u)
  area.scrollTop=old
  const small=content.querySelector(".clips h2 small")
  if(small)small.textContent=u.clips.length+" / 48"
  const clear=content.querySelector<HTMLButtonElement>('[data-act="clear"]')
  if(clear)clear.disabled=!u.clips.length
}
function setArt(url:string){
  if(u.art===url)return
  u.art=url
  artId++
  if(!url){document.body.style.removeProperty("--art-tone");return}
  const img=new Image()
  img.onload=()=>{
    if(u.art!==url||!u.state.song)return
    const canvas=document.createElement("canvas")
    canvas.width=canvas.height=12
    const ctx=canvas.getContext("2d")
    if(!ctx)return
    ctx.drawImage(img,0,0,12,12)
    const data=ctx.getImageData(0,0,12,12).data
    let count=0,r=0,g=0,b=0
    for(let j=0;j<data.length;j+=4){
      const hi=Math.max(data[j],data[j+1],data[j+2]),lo=Math.min(data[j],data[j+1],data[j+2])
      if(hi-lo<24||hi<58||data[j+3]<150)continue
      r+=data[j];g+=data[j+1];b+=data[j+2];count++
    }
    if(count>0)document.body.style.setProperty("--art-tone",`rgb(${r/count} ${g/count} ${b/count})`)
  }
  img.src=url
}
function receive(n:Notice){
  if(n.type==="state"){
    if(!u) {
      document.body.classList.toggle("light-rendering",n.value.renderMode==="light")
      glass=new Glass($<HTMLCanvasElement>("liquid"),n.value.renderMode)
      u={state:n.value,page:null,week:0,pinned:false,settings:0,agentSources:false,reduced:false,expandedLyrics:false,
        lyrics:noLyrics(),art:"",search:"",clips:[],confirm:false,now:Date.now()}
      redraw()
      return
    }
    const old=u.state.song,t=n.value.song
    if(!t||!old||old.id!==t.id||trackKey(old)!==trackKey(t)||old.source!==t.source) {
      setArt("")
      u.lyrics=noLyrics()
      manualScrollUntil=0
    }
    if(n.value.prefs.privacy||!n.value.prefs.clipboard){u.clips=[];u.search=""}
    if(n.value.prefs.privacy){u.taskFilter=undefined;u.agentSources=false}
    u.state=n.value
    redraw(false,false)
  }else if(n.type==="toast")toast(n.message)
  else if(u){
    switch(n.type){
      case "open":{
        if(n.page==="close" || n.page==="toggle"&&u.page)open(null)
        else open(n.page==="auto"||n.page==="toggle"?capsule(u.state,Date.now()):n.page)
        break
      }
      case "pin":pin();break
      case "clips":u.clips=n.list;updateClips();break
      case "cover":if(n.id===u.state.song?.id){setArt(n.image);if(!dragging)redraw(false,false)}break
      case "lyric":
        u.lyrics=n.value
        if(u.expandedLyrics&&!dragging)redraw()
        else tick()
        break
    }
  }
}
function player(name:"prev"|"next"|"toggle"|"seek",ms?:number){
  if(!u.state.song)return
  send({kind:"player",action:name,ms,id:u.state.song.id})
}
function minutes(value:number){send({kind:"focus",action:"preset",value})}
function run(cmd:string,keyboard=false) {
  if(!u)return
  hideHint()
  const [a,b,c]=cmd.split("-")
  const p=u.state.prefs
  if(a==="filter"){
    u.taskFilter=filters.find(key=>key===b)
    content.querySelector(".task-scroll")?.scrollTo(0,0)
    redraw(true)
    return
  }
  if(a==="pose"&&u.petTab){
    u.petTab=petStates.find(key=>key===b)
    redraw()
    return
  }
  if((a==="move"||cmd==="pet-reset")&&u.petTab){
    const move=a==="move"?b:defaultPet[u.petTab]
    if(isPetMove(u.petTab,move)&&move!==p.pet[u.petTab])preference("pet",{...p.pet,[u.petTab]:move})
    return
  }
  if(a==="tab")return open(b as Page,keyboard)
  if(a==="play")return player(b as "prev"|"next"|"toggle")
  if(a==="toggle"){
    const key=b as keyof Prefs
    preference(key,!p[key])
    return
  }
  if(a==="pref"){
    const index=Number(c)
    const value=b==="mode"?finishes[index]:b==="indicator"?indicators[index]:
      b==="contour"?contours[index]:b==="agentView"?agentViews[index]:b==="rotation"?periods[index]:
      b==="align"?["left","middle","right"][index]:index
    preference(b as keyof Prefs,value)
    return
  }
  if(a==="source")return preference("lyricMode",b)
  if(a==="section"){u.settings=Number(b) as 0|1|2|3;redraw();return}
  if(a==="clip"){send({kind:"clips",action:b as "pin"|"remove"|"copy",id:c});return}
  if(a==="set")return minutes(Number(b))
  if(a==="minute")return minutes(p.minutes+(b==="plus"?1:-1))
  if(a==="timer"){send({kind:"focus",action:b as "toggle"|"reset"|"add"});return}
  if(a==="jump"){
    const line=u.lyrics.lines[Number(b)]
    if(!line)return
    const ms=Math.max(0,line.ms-u.lyrics.shift)
    manualScrollUntil=0
    lineIndex=-200
    if(u.state.song?.estimated)send({kind:"lyrics",action:"align",ms})
    else player("seek",ms)
    return
  }
  switch(cmd){
    case "expand":open(capsule(u.state,Date.now()),keyboard);break
    case "close":open(null,keyboard);break
    case "pin":pin();break
    case "hide":case "quit":action(cmd);break
    case "reload":action("refresh");toast("已刷新媒体会话");break
    case "retry-native":action("retryNative");toast("正在重新连接");break
    case "week-prev":case "week-next":case "week-reset":
      u.week=cmd==="week-reset"?0:clamp(u.week+(cmd==="week-next"?1:-1),-52,52);redraw();break
    case "pet-edit":u.petTab="working";redraw();break
    case "pet-back":u.petTab=undefined;redraw();break
    case "pet-use":preference(u.petTab==="idle"?"idle":"indicator","pixel");break
    case "sources-view":u.agentSources=!u.agentSources;redraw(true);break
    case "agent-options":u.settings=3;open("settings");break
    case "guide":action("agentsGuide");break
    case "clear":
      if(!u.confirm) {
        u.confirm=true
        clearTimeout(confirmTimer)
        confirmTimer=window.setTimeout(()=>{if(u.confirm){u.confirm=false;redraw()}},4500)
      }else{send({kind:"clips",action:"clear"});u.confirm=false}
      redraw()
      break
    case "cancel":u.confirm=false;redraw();break
    case "lyric":u.expandedLyrics=!u.expandedLyrics;manualScrollUntil=0;redraw(true);break
    case "lrc-settings":u.settings=2;open("settings");break
    case "folder":case "detach":case "import":case "forget":send({kind:"lyrics",action:cmd});break
    case "enable-sources":preference("lyricMode","auto");break
    case "clear-lyrics":send({kind:"lyrics",action:"clearCache"});break
    case "retry-lrc":send({kind:"lyrics",action:"retry"});break
    case "earlier":case "later":case "sync-reset":
      send({kind:"lyrics",action:"shift",ms:cmd==="earlier"?500:cmd==="later"?-500:0});break
  }
}
function cycle(dir:number,keyboard=false) {
  if(!u.page)return
  open(pages[(pages.indexOf(u.page)+dir+pages.length)%pages.length],keyboard)
}

content.addEventListener("click",ev=>{
  const el=(ev.target as HTMLElement).closest<HTMLButtonElement>("[data-act]")
  if(el&&!el.disabled)run(el.dataset.act!,ev.detail===0)
})
content.addEventListener("input",ev=>{
  const el=ev.target as HTMLInputElement
  if(el.id==="search"){
    u.search=el.value
    updateClips()
  }
  if(el.id==="seek"){
    scrubbing=true
    el.style.setProperty("--at",Number(el.value)/Number(el.max)*100+"%")
    set("elapsed",asTime(Number(el.value)))
  }
  if(el.id==="offset"){
    el.style.setProperty("--at",el.value+"%")
    set("offset-label",el.value+" px")
  }
})
content.addEventListener("change",ev=>{
  const el=ev.target as HTMLInputElement
  if(el.id==="seek"){
    if(!seekTrack||seekTrack===seekKey())player("seek",Number(el.value))
    scrubbing=false
    seekTrack=""
  }
  if(el.id==="offset")preference("margin",Number(el.value))
  if(el.id==="screen")preference("monitor",el.value)
  if(el.id==="idle-look")preference("idle",el.value)
  if(el.id==="signature"){
    preference("signature",el.value)
    if(!el.value.trim())el.value=u.state.prefs.signature
  }
})
window.addEventListener("pointerdown",e=>{
  hoverPanel=false
  dragging=e.target instanceof Element&&e.target.matches('input[type="range"]')
  seekTrack=dragging&&(e.target as Element).id==="seek"?seekKey():""
  hideHint()
})
function release(){
  dragging=false
  scrubbing=false
  // A source change during a drag must not retarget the release to another song.
  window.setTimeout(()=>{if(!dragging){seekTrack="";redraw(false,false)}},0)
}
window.addEventListener("pointerup",release)
window.addEventListener("pointercancel",release)
window.addEventListener("blur",()=>{release();hideHint();clearTimeout(hoverOpen)})
content.addEventListener("pointerover",ev=>{
  const el=(ev.target as HTMLElement).closest<HTMLElement>("[data-hint]")
  if(el && !el.contains(ev.relatedTarget as Node|null)){
    hideHint()
    hideTip=window.setTimeout(()=>{if(el.isConnected)showHint(el)},680)
  }
})
content.addEventListener("pointerout",ev=>{
  const el=(ev.target as HTMLElement).closest<HTMLElement>("[data-hint]")
  if(el&&!el.contains(ev.relatedTarget as Node|null))hideHint()
})
shell.addEventListener("pointerenter",()=>{
  overShell=true
  clearTimeout(hoverOpen)
  clearTimeout(idleTimer)
  idleTimer=0
  if(!u||u.page)return
  const p=u.state.prefs
  const line=!p.privacy&&p.idle==="line"&&capsule(u.state,Date.now())==="today"
  if(!p.hover&&!u.tucked&&!line)return
  hoverOpen=window.setTimeout(()=>{
    if(u.page||!overShell)return
    if(u.tucked){u.tucked=false;redraw(true)}
    const mode=capsule(u.state,Date.now())
    if(u.state.prefs.hover||line&&mode==="today"&&!u.state.prefs.privacy){
      open(mode)
      hoverPanel=true
    }
  },u.tucked&&!p.hover?140:420)
})
shell.addEventListener("pointermove",e=>glass.follow(e.clientX,e.clientY,true))
shell.addEventListener("pointerleave",e=>{
  overShell=false
  if(u)syncIdle()
  glass.follow(e.clientX,e.clientY,false)
  hideHint()
  clearTimeout(hoverOpen)
  if(u?.page&&!u.pinned&&(hoverPanel||u.state.prefs.hover&&!document.hasFocus()))
    hoverOpen=window.setTimeout(()=>{if(!overShell&&!u.pinned&&(hoverPanel||!document.hasFocus()))open(null)},500)
})
shell.addEventListener("contextmenu",ev=>{ev.preventDefault();if(u)open("settings")})
shell.addEventListener("wheel",ev=>{
  if(!u?.page||!ev.deltaY||ev.ctrlKey)return
  const target=ev.target as HTMLElement
  if(target.closest("#lines")){manualScrollUntil=Date.now()+3500;return}
  if(target.closest(".clip-list,.task-scroll,select,input"))return
  ev.preventDefault()
  if(target.closest(".duration")){minutes(u.state.prefs.minutes+(ev.deltaY<0?1:-1));return}
  if(Date.now()<lockScroll)return
  lockScroll=Date.now()+300
  cycle(ev.deltaY>0?1:-1)
},{passive:false})
window.addEventListener("keydown",ev=>{
  if(!u || ev.ctrlKey||ev.altKey||ev.metaKey||ev.isComposing)return
  const target=ev.target instanceof Element?ev.target:document.body
  if(ev.key==="Escape"){
    if(u.petTab)run("pet-back")
    else if(u.expandedLyrics){u.expandedLyrics=false;redraw(true)}
    else open(null,true)
    ev.preventDefault()
    return
  }
  if(target.id==="seek"&&["ArrowLeft","ArrowRight"].includes(ev.key)&&u.state.song?.canSeek){
    ev.preventDefault()
    player("seek",position(u.state.song,Date.now())+(ev.key==="ArrowRight"?5000:-5000))
    return
  }
  if(target.id==="signature"&&ev.key==="Enter"){(target as HTMLInputElement).blur();return}
  if(target.matches("input,select,textarea"))return
  if(/^[1-6]$/.test(ev.key))open(pages[Number(ev.key)-1],true)
  else if(ev.key.toLowerCase()==="p"&&!ev.repeat)pin()
  else if(ev.key==="ArrowRight"||ev.key==="ArrowLeft")cycle(ev.key==="ArrowRight"?1:-1,true)
  else if(ev.key===" "&&!target.matches("button")){
    if(u.page==="focus")run("timer-toggle")
    else if(u.page==="music"&&u.state.song?.canToggle)player("toggle")
    else if(!u.page)run("expand")
  }else return
  ev.preventDefault()
})
for(const name of ["dragover","drop"])window.addEventListener(name,e=>e.preventDefault())
window.addEventListener("resize",()=>{if(u){shapeKey="";resize(false)}})
systemReduced.addEventListener("change",()=>{if(u)redraw()})
window.tiko.subscribe(receive)
