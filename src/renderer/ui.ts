import {agentViews,asTime,capsule,clockText,contours,dayKey,finishes,idleLooks,indicators,labels,materials,pad,pages,periods,
  clipLifetime,lyricModes,lyricProviders,players,position,tints,weekOf,type Clip,type Lyrics,type Page,type PlayerId,type Prefs,type State} from "../shared/model"
import {left} from "../shared/timer"
import {lineAt} from "../shared/lyrics"
import {button as b,icon,escapeText as e,jelly,mark,symbol as i,type Icon} from "./icons"
import {sea} from "./sea"
import {agentWidth,idleContent,idleSize,panelHeight,previewBody,summaryPill,taskPanel,taskPill,type TaskFilter} from "./assistants"
import {petEditor} from "./pet"
import type {PetState} from "../shared/model"
import {currentTasks,live} from "../shared/tasks"

export type Ui={
  state:State
  page:Page|null
  pinned:boolean
  week:number
  settings:0|1|2|3
  agentSources:boolean
  petTab?:PetState
  taskFilter?:TaskFilter
  tucked?:boolean
  reduced:boolean
  expandedLyrics:boolean
  lyrics:Lyrics
  art:string
  search:string
  confirm:boolean
  clips:Clip[]
  now:number
}
const days="日一二三四五六"
const tabs:Record<Page,Icon>={today:"Sun",music:"Music2",focus:"Timer",agents:"Bot",clips:"ClipboardList",settings:"SlidersHorizontal"}
const muted=(text:string)=>`<span class="muted">${e(text)}</span>`
const textButton=(cmd:string,s:string,cls="",disabled=false)=>b(cmd,s,e(s),"text-btn "+cls,disabled)
export function bars(on:boolean){
  return `<span aria-hidden="true" class="bars ${on?"playing":""}">${[8,17,23,13,19,8].map((h,j)=>`<span style="height:${h}px;--delay:${-j*117}ms"></span>`).join("")}</span>`
}
function dial(frac:number,large=false) {
  const size=large?154:28
  const t=large?4:7
  const angle=Math.PI*2*frac
  const ticks=large?Array.from({length:60},(_,k)=>`<path d="M50 10v${k%5===0?4:2}" transform="rotate(${k*6} 50 50)" opacity="${k%5===0?.65:.24}"/>`).join(""):""
  return `<svg class="dial" viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true">
    <g stroke="currentColor" stroke-width="1.1" stroke-linecap="round">${ticks}</g>
    <g fill="none" stroke-width="${t}"><circle stroke="currentColor" opacity=".13" cx="50" cy="50" r="45"/>
    <circle class="arc" stroke="currentColor" stroke-linecap="round" cx="50" cy="50" r="45" pathLength="1" stroke-dasharray="${frac} 1" transform="rotate(-90 50 50)"/></g>
    ${large?`<circle class="bead" cx="${50+Math.sin(angle)*45}" cy="${50-Math.cos(angle)*45}" fill="#fff" stroke="currentColor" stroke-width="1.4" r="3"/>`:""}
  </svg>`
}
export const phaseText={ready:"准备开始",running:"专注中",paused:"已暂停",done:"已完成"}
export function cover(u:Ui,mini=false) {
  const art=u.art&&u.art.startsWith("data:image/")?`<img draggable="false" src="${e(u.art)}" alt="">`:sea(18,2)
  return `<span class="cover ${mini?"mini":""}">${art}</span>`
}
export function idlePrefs(u:Ui):Prefs{
  const p=u.state.prefs
  return p.autoHide&&u.tucked&&!p.privacy?{...p,idle:"line"}:p
}
export function pill(u:Ui,mode:Page){
  const {state:s,now}=u
  const f=s.focus,song=s.song
  let body=""
  if(mode==="music"&&song) {
    const line=u.lyrics.lines[lineAt(u.lyrics.lines,position(song,now),u.lyrics.shift)]?.value
    body=`${cover(u,true)}<span id="pill-title" class="ellipsis">${e(s.prefs.lyricPill&&line?line:song.title||"系统媒体")}</span>
     <span class="pill-bars">${bars(song.playing)}</span>`
  }else if(mode==="focus") {
    const done=f.phase==="done"
    body=`<span class="pill-dial">${dial(done?1:left(f,now)/f.total)}${icon(done?"Check":f.phase==="paused"?"Pause":"Timer",13)}</span>
      <strong id="timer-text">${done?"休息一下":asTime(left(f,now),true)}</strong> <span class="pill-tag">${phaseText[f.phase]}</span>`
  }else if(mode==="agents"){
    return taskPill(u)
  }else body=idleContent(idlePrefs(u),now)
  return summaryPill(u,b("expand","展开"+labels[mode],body,`pill pill-${mode}`))
}
function nav(u:Ui){
  const {state:s,page}=u
  const symbols=pages.map((tab,k)=>{
    const active=page===tab
    const glyph:Icon=tab==="today" && (new Date(u.now).getHours()>=19||new Date(u.now).getHours()<6)?"Moon":tabs[tab]
    const waiting=tab==="agents"&&s.agents.some(a=>a.phase==="waiting")
    const light=tab==="agents"&&s.agents.some(a=>a.count>0)||tab==="focus"&&s.focus.phase==="running"||tab==="music"&&s.song?.playing
    const text=b("tab-"+tab,labels[tab]+"  "+(k+1),icon(glyph,18)+(active?`<span>${labels[tab]}</span>`:"")+
      (!active&&(waiting||light)?`<span class="dot ${waiting?"waiting":""}"></span>`:""),"tab "+(active?"selected":""))
    return text.replace("<button",`<button aria-pressed="${active}"`)
  }).join("")
  return `<nav>
    ${i("pin",u.pinned?"取消固定  P":"固定展开  P",u.pinned?"PinOff":"Pin",17,"utility "+(u.pinned?"on":""))}
    <div class="nav-rail">${symbols}</div>
    ${i("close","收起  Esc","ChevronUp",19,"utility")}
  </nav>`
}
function today(u:Ui) {
  const d=new Date(u.now),hr=d.getHours()
  const today=weekOf(d,u.week)
  const month=(d:Date)=>`${d.getMonth()+1}月${d.getDate()}日`
  const greeting=hr<5?"夜深了，记得休息":hr<11?"早上好":hr<14?"中午好":hr<18?"下午好":"晚上好"
  const m=u.state.metrics
  const stats=`<div class="metrics">
    <span>${icon("Cpu",13)}CPU <b id="cpu">${m.cpu}%</b></span>
    <span>${icon("MemoryStick",14)}内存 <b id="ram">${m.ram}%</b></span>
    <span>${icon("Clock3",13)}已运行 <b id="uptime">${Math.floor(m.uptime/3600)} 时 ${Math.floor(m.uptime/60)%60} 分</b></span>
  </div>`
  return `<div class="today-hero">
    <div class="horizon">${sea(hr)}</div>
    <div class="greeting">${month(d)}<em></em>星期${days[d.getDay()]}</div>
    <div class="big-time"><strong id="clock">${clockText(d)}</strong><span id="seconds">${pad(d.getSeconds())}</span></div>
    <div class="salute">${u.week?`${today[0].getFullYear()} · ${month(today[0])} — ${month(today[6])}`:greeting+"，"+(hr<5||hr>21?"好梦。":"今天也顺利。")}</div>
  </div>
  <div class="week">
    ${i("week-prev","上一周","ChevronLeft",16,"quiet",u.week<=-52)}
    ${b("week-reset","回到本周",today.map(t=>`<span class="day-cell ${dayKey(d)===dayKey(t)?"current":""}"><span>${days[t.getDay()]}</span><b>${t.getDate()}</b></span>`).join(""),"week-days")}
    ${i("week-next","下一周","ChevronRight",16,"quiet",u.week>=52)}
  </div>
  ${stats}`
}
function music(u:Ui){
  const s=u.state,t=s.song,p=s.prefs
  const name=t&&Object.hasOwn(players,t.source)?players[t.source as PlayerId]:"系统媒体"
  const source=`<span class="music-name">${icon("Music2",15)}${t?name:"音乐"}</span>`
  if(!t){
    const blocked=p.privacy||!p.music
    const title=p.privacy?"隐私模式已开启":!p.music?"音乐显示已关闭":!s.native?"媒体服务未连接":s.mediaError?"媒体暂不可用":"等待播放"
    return `<header>${source}${i("reload","重新检测","RefreshCw",15,"quiet",blocked)}</header>
      <div class="empty player-empty"><div class="disc">${cover(u)}</div>
        <div><h2>${title}</h2><p>${p.privacy?"音乐、助手和剪贴板已暂停。":!p.music?"开启后可查看封面、控制播放和同步歌词。":s.native?"请播放一首歌，并在播放器设置中开启系统媒体控制。":"可先使用时钟和专注计时。"}</p>
        ${blocked?textButton(p.privacy?"toggle-privacy":"toggle-music",p.privacy?"关闭隐私模式":"开启音乐","accent"):
          !s.native?textButton("retry-native","重新连接","subtle"):""}</div>
      </div>`
  }
  const time=position(t,u.now)
  const btn=b("lyric",u.expandedLyrics?"收起歌词":"展开歌词",icon("ListMusic",15)+"歌词","source lyric-btn "+(u.expandedLyrics?"on":""))
  const active=t.playing
  return `<header>${source}${btn}</header>
  <div class="track">
    ${b("lyric","查看同步歌词",cover(u),"art-toggle")}
    <div class="track-copy">
      <h2>${e(t.title||"系统媒体")}</h2>
      <p>${e(t.artist||"未知艺术家")}</p>
      <div class="track-status">${bars(active)}${active?"正在播放":"已暂停"}${t.estimated?" · 估算进度":""}</div>
    </div>
  </div>
  <div class="scrub">
    <input type="range" min="0" max="${t.duration||1}" step="100" value="${Math.round(time)}" style="--at:${t.duration?100*time/t.duration:0}%" id="seek" aria-label="播放进度" ${!t.canSeek?"disabled":""}>
    <div class="timings"><span id="elapsed">${asTime(time)}</span><span>${t.duration?asTime(t.duration):"—:—"}</span></div>
  </div>
  <div class="transport">
    ${i("play-prev","上一首","SkipBack",21,"skip",!t.canPrev)}
    ${i("play-toggle",active?"暂停":"播放",active?"Pause":"Play",23,"primary",!t.canToggle)}
    ${i("play-next","下一首","SkipForward",21,"skip",!t.canNext)}
  </div>
  ${u.expandedLyrics?lyrics(u):""}`
}
function lyrics(u:Ui){
  const {state:s,lyrics:l}=u
  const manual=s.song?.estimated
  const mode=s.prefs.lyricMode
  const offer=mode!=="auto"&&(l.source==="missing"||l.source==="error"||l.source==="none")
  const none={incomplete:"曲目信息不完整，已跳过联网匹配",library:"未加载歌词",file:"未加载歌词",online:"未加载歌词",loading:"正在匹配歌词…",missing:"未找到匹配的同步歌词",error:"联网匹配失败，可导入本地歌词",none:mode==="auto"?"可重新匹配或导入本曲 LRC":"可以导入本曲 LRC，或开启自动多源匹配"}
  const source=l.source==="library"?"歌词目录":l.source==="file"?"本地歌词":
    l.provider?lyricProviders[l.provider]+(l.cached?" · 缓存":""):""
  const active=lineAt(l.lines,position(s.song!,u.now),l.shift)
  const canJump=!!(s.song?.canSeek||manual)
  return `<div class="lyric-box">
    ${l.lines.length?`<div id="lines" aria-label="同步歌词">
      <div class="line-stack">${l.lines.map((line,n)=>b("jump-"+n,
        (manual?"对齐到":canJump?"跳至":"")+asTime(line.ms),e(line.value),"line "+(n===active?"now":""),!canJump)).join("")}</div>
    </div>`:`<div class="no-lines"><span>${none[l.source]}</span>
      ${offer?`<small>用歌名和歌手查询网易云、QQ、酷狗和 LRCLIB，酷狗还需时长</small>`:""}
      ${l.source!=="loading"?`<div class="right-actions">
        ${offer?textButton("enable-sources","开启自动多源","accent-btn"):""}
        ${mode!=="off"&&l.source!=="incomplete"?textButton("retry-lrc","重新匹配","flat"):textButton("lrc-settings","歌词设置","flat")}
      </div>`:""}</div>`}
    <div class="lrc-controls">
      ${l.lines.length?`<div class="calibrate">
        ${i("later","歌词延后 0.5 秒","Minus",14,"quiet")}
        ${b("sync-reset","恢复同步",`${l.shift>0?"+":""}${(l.shift/1000).toFixed(1)} s`,"delta")}
        ${i("earlier","歌词提前 0.5 秒","Plus",14,"quiet")}
      </div>`:""}
      <span>${manual&&l.lines.length?"点歌词对齐 · ":""}${e(source)}</span>
      ${l.source==="online"?i("retry-lrc","跳过缓存重新匹配","RefreshCw",14,"quiet"):""}
      ${i("import","导入 LRC","FolderOpen",16,"quiet",!s.song?.title)}
      ${l.source==="file"?i("forget","移除本曲歌词","Trash2",15,"quiet"):""}
    </div>
  </div>`
}
function focus(u:Ui){
  const s=u.state,f=s.focus,done=f.phase==="done",running=f.phase==="running",paused=f.phase==="paused"
  const time=left(f,u.now),canEdit=!running&&!paused
  return `<div class="focus-grid">
    <div class="timer-face ${running?"live":""}">
      ${dial(done?1:time/f.total,true)}
      <div class="timer-inside">${icon(done?"CheckCheck":paused?"CirclePause":"Timer",17)}
        <strong id="timer-text">${done?"完成":asTime(time,true)}</strong><small>${done?"休息一下":phaseText[f.phase]}</small></div>
    </div>
    <div class="timer-actions">
      <h2>专注计时</h2>
      ${canEdit?`<div class="duration">
        ${i("minute-minus","减少 1 分钟","Minus",16,"small",s.prefs.minutes<=1)}
        <b>${s.prefs.minutes} 分钟</b>
        ${i("minute-plus","增加 1 分钟","Plus",16,"small",s.prefs.minutes>=120)}</div>
        <div class="presets">${[5,15,25,45].map(n=>b("set-"+n,n+" 分钟",String(n),n===s.prefs.minutes?"active":"")).join("")}</div>`:
        `<div class="finish-time">${running?"预计 "+clockText(new Date(f.end))+" 结束":"继续后从暂停处计时"}</div>
        ${textButton("timer-add",f.total<=115*60_000?"+ 5 分钟":"已达 120 分钟","subtle add-time",f.total>115*60_000)}`}
      <div class="timer-bottom">
        ${textButton("timer-toggle",running?"暂停":paused?"继续":done?"再来一次":"开始专注","accent")}
        ${i("timer-reset","重置本轮","RotateCcw",16,"small",f.phase==="ready")}
      </div>
    </div>
  </div>`
}
export function remaining(at:number,now:number){
  return asTime(Math.max(0,at+clipLifetime-now),true)
}
function offBlock(u:Ui,which:"agents"|"clipboard"){
  const safe=u.state.prefs.privacy
  return `<div class="empty consent">
    <div class="intro-icon">${safe?icon("Lock",32):which==="agents"?jelly(54):icon("ClipboardList",35)}</div>
    <h2>${safe?"隐私模式已开启":which==="agents"?"关注助手进度":"保留复制过的文本"}</h2>
    <p>${safe?"音乐、助手和剪贴板均已暂停。":which==="agents"?"只读本机六类助手的日志和数据库，显示工作状态。不会展示提示词，也不会上传会话。":"最多保留 48 条文字，每条 5 分钟后自动删除，置顶也会到期。敏感内容仍可能被记录。"}</p>
    <div class="right-actions">
    ${textButton("toggle-"+(safe?"privacy":which),safe?"关闭隐私模式":which==="agents"?"开启助手状态":"开启剪贴板历史","accent")}</div>
  </div>`
}
function agents(u:Ui) {
  if(u.state.prefs.privacy||!u.state.prefs.agents)return offBlock(u,"agents")
  return taskPanel(u)
}
export function clipRows(u:Ui){
  const rows=u.clips.filter(c=>c.text.toLowerCase().includes(u.search.toLowerCase().trim()))
  if(!rows.length)return `<div class="no-results">${icon(u.search?"Search":"Clipboard",25)}${u.search?"没有匹配的内容":"复制一段文字后，它会出现在这里"}</div>`
  return rows.map(c=>`<div class="clip-row">
    ${i("clip-pin-"+c.id,c.pinned?"取消置顶":"置顶，仍在 5 分钟后删除",c.pinned?"PinOff":"Pin",14,"quiet "+(c.pinned?"lit":""))}
    ${b("clip-copy-"+c.id,"复制此条",`<b>${e(c.text.slice(0,320))}</b><small><time data-clip-at="${c.time}">${remaining(c.time,u.now)}</time> 后删除 · ${c.text.length} 字符</small>`,"clip-text")}
    ${i("clip-copy-"+c.id,"复制","Copy",16,"quiet")}
    ${i("clip-remove-"+c.id,"删除","X",15,"quiet danger-hover")}
  </div>`).join("")
}
function clips(u:Ui) {
  if(u.state.prefs.privacy||!u.state.prefs.clipboard)return offBlock(u,"clipboard")
  return `<header><h2>剪贴板 <small>${u.clips.length} / 48</small></h2>
    <div class="right-actions">${u.confirm?textButton("cancel","取消","flat"):""}
    ${textButton("clear",u.confirm?"确认全部清空":"清空","flat "+(u.confirm?"warn":""),!u.clips.length)}</div>
  </header>
  <label class="search">${icon("Search",16)}<input id="search" aria-label="搜索剪贴板" type="text" placeholder="搜索复制过的文字" maxlength="150" value="${e(u.search)}" autocomplete="off" spellcheck="false"></label>
  <div class="clip-list" id="clip-list">${clipRows(u)}</div>
  <div class="note">${icon("LockKeyhole",13)}${u.state.prefs.keepClips?"本机加密":"仅存内存"} · 5 分钟后自动删除，置顶也会到期</div>`
}
function toggle(key:keyof Prefs,title:string,current:boolean,help="",disabled=false) {
  return `<button class="preference" data-act="toggle-${key}" role="switch" aria-checked="${current}" ${disabled?"disabled":""}>
    <span>${title}${help?`<small>${help}</small>`:""}</span><span class="switch ${current?"on":""}"></span></button>`
}
function choices(key:string,title:string,choices:string[],current:number){
  return `<div class="setting-row"><span>${title}</span><div class="choices">${choices.map((item,index)=>
    b("pref-"+key+"-"+index,item,item,current===index?"active":"")).join("")}</div></div>`
}
function settings(u:Ui){
  const {state:s}=u,p=s.prefs
  if(u.petTab)return petEditor(p,u.petTab,u.reduced)
  const effect=s.solid?"系统实色":p.mode==="black"?"墨黑":s.glass?"系统模糊":s.native?"半透明":"兼容模式"
  let controls=""
  if(u.settings===0) {
    controls=`<div class="material-list" aria-label="材质">${finishes.map((name,index)=>
      b("pref-mode-"+index,materials[name].name,`<span class="material-dot ${name}"></span>${materials[name].name}`,p.mode===name?"chosen":"")).join("")}</div>`+
      `<div class="setting-row tint-row"><span>色调<small>${tints[p.accent][0]}</small></span>
        <div class="palette">${tints.map(([title,col],n)=>
        b("pref-accent-"+n,title,`<span style="background:linear-gradient(135deg,white -50%,${col} 56%,#192941 155%)">${p.accent===n?icon("Check",13):""}</span>`,p.accent===n?"chosen":"")).join("")}</div></div>`+
      choices("density","浓度",["清透","均衡","深邃"],p.density)+
      choices("contour","轮廓",["圆润","柔方","利落"],contours.indexOf(p.contour))+
      choices("align","位置",["左上","居中","右上"],["left","middle","right"].indexOf(p.align))+
      `<div class="setting-row"><span>顶部间距</span><div class="margin-slider"><input type="range" id="offset" aria-label="顶部间距" min="0" step="1" max="100" value="${p.margin}" style="--at:${p.margin}%"><span id="offset-label">${p.margin} px</span></div></div>`+
      `<label class="setting-row"><span>显示器</span><select id="screen" aria-label="显示器">${[{id:"primary",label:"跟随主显示器"},...s.screens].map(x=>`<option value="${e(x.id)}" ${p.monitor===x.id?"selected":""}>${e(x.label)}</option>`).join("")}</select></label>`
  }else if(u.settings===3){
    const display=p.idle==="text"?`<label class="setting-row signature"><span>短句</span><input id="signature" type="text" value="${e(p.signature)}" maxlength="32" aria-label="空闲短句" autocomplete="off" spellcheck="false"></label>`:""
    controls=`<div class="capsule-preview">${b("pet-edit","设置像素表情的分状态动作","表情动作"+icon("ChevronRight",13),"preview-caption")}<div class="preview-pill" aria-label="胶囊样式预览">${previewBody(p,u.now)}</div></div>`+
      `<label class="setting-row"><span>空闲时</span><select id="idle-look" aria-label="空闲时的胶囊">${idleLooks.map((kind,n)=>
        `<option value="${kind}" ${kind===p.idle?"selected":""}>${["时钟与星期","Clawd · 时钟","水母 · 时钟","颜文字 · 时钟","呼吸圆点","自定义短句","一条细线"][n]}</option>`).join("")}</select></label>`+
      display+
      toggle("autoHide","空闲自动收起",p.autoHide,p.idle==="line"?"已选择常驻细线":"3 秒后变细线，移入恢复",p.idle==="line")+
      choices("indicator","工作时",["Clawd","水母","音浪","颜文字","圆点"],indicators.indexOf(p.indicator))+
      choices("agentView","同时运行",["并排","助手优先","低调"],agentViews.indexOf(p.agentView))+
      choices("rotation","任务轮播",["5 秒","3 秒","8 秒","关闭"],periods.indexOf(p.rotation))+
      toggle("agents","AI 助手状态",p.agents,"读取本机助手日志",p.privacy)+
      toggle("agentTitles","Codex 会话名",p.agentTitles,"可能包含私人信息",!p.agents||p.privacy)
  }else if(u.settings===1){
    const pending=p.lowMemory!==(s.renderMode==="light")
    const rendering=s.renderMode==="basic"?"兼容启动参数已生效":pending?
      (p.lowMemory?"重启汐岛后启用":"重启汐岛后恢复 WebGL"):"保留系统模糊，切换后需重启汐岛"
    controls=toggle("lowMemory","低内存模式",p.lowMemory,rendering,s.renderMode==="basic")+
    toggle("reduce","减少动态",p.reduce)+toggle("hover","悬停展开",p.hover)+toggle("compact","紧凑胶囊",p.compact)+
    toggle("fullscreen","全屏自动避让",p.fullscreen)+toggle("notify","专注完成提醒",p.notify)+
    toggle("lyricPill","胶囊显示歌词",p.lyricPill)+toggle("startup","开机启动",p.startup,"仅对本机当前用户生效")+
    `<div class="setting-row"><span>原生服务</span>${textButton("retry-native",s.native?"重新连接":"重试","flat")}</div>`
  }else{
    controls=toggle("privacy","隐私模式",p.privacy,"暂停媒体、助手和剪贴板，保留计时")+
      toggle("music","音乐控制",p.music,"读取系统媒体和封面",p.privacy)+
      `<div class="setting-row lyric-policy"><span>联网歌词</span><div class="choices">${Object.entries(lyricModes).map(([key,label])=>
        b("source-"+key,label,label,p.lyricMode===key?"active":"",p.privacy||!p.music)).join("")}</div></div>
      <div class="preference lyric-folder"><span>自动多源 · 网易云、酷狗、QQ 和 LRCLIB<small>发送歌名和歌手，酷狗还需时长 · 缓存 7 天</small></span>
        ${textButton("clear-lyrics","清空缓存","flat")}</div>`+
      `<div class="preference lyric-folder"><span>本地歌词目录<small>${s.library?"已连接 · 优先匹配本地 LRC":"按「歌手 - 歌名.lrc」自动匹配"}</small></span>
         <div class="right-actions">${s.library?textButton("detach","断开","flat",p.privacy):""}
           ${textButton("folder",s.library?"更换":"选择目录","flat",!p.music||p.privacy)}</div></div>`+
      toggle("agents","AI 助手状态",p.agents,"只读本机日志和数据库",p.privacy)+
      toggle("clipboard","剪贴板历史",p.clipboard,"5 分钟后自动删除，关闭即清空",p.privacy)+
      toggle("keepClips","加密保存剪贴板",p.keepClips,"重启时清理已过期的记录",!p.clipboard||p.privacy)
  }
  return `<header class="brand">
    <div>${mark(29)}<h2>汐岛</h2><small>v${e(s.version)}</small></div>
    <div>${muted(effect)}${i("hide","临时隐藏到托盘","EyeOff",16,"quiet") }${i("quit","退出汐岛","Power",16,"quiet danger-hover")}</div>
  </header><div class="setting-tabs">${[[0,"外观"],[3,"胶囊"],[1,"交互"],[2,"数据"]].map(([k,title])=>b("section-"+k,String(title),String(title),k===u.settings?"chosen":"")).join("")}</div>
  <div class="setting-body ${["appearance","interaction","data-settings","capsule-settings"][u.settings]}">${controls}</div>`
}
export function view(u:Ui){
  if(!u.page)return pill(u,capsule(u.state,u.now))
  const make={music,today,focus,agents,clips,settings}[u.page]
  return `<section class="card ${u.page}" aria-label="${labels[u.page]}">${make(u)}</section>${nav(u)}`
}
export function dims(u:Ui) {
  if(!u.page) {
    const mode=capsule(u.state,u.now)
    const p=u.state.prefs
    const empty=idleSize(idlePrefs(u))
    const other=p.agentView==="subtle"&&mode!=="agents"&&currentTasks(u.state,u.now).some(live)?40:0
    const w={today:empty.w,music:p.lyricPill?270:244,focus:185,agents:agentWidth(u),clips:174,settings:174}[mode]+other
    const h=mode==="today"?empty.h:mode==="agents"&&!p.compact?52:46
    return {w:w-(p.compact?12:0),h:p.compact?Math.min(38,h):h}
  }
  const p=u.state.prefs
  const h={today:294,music:!u.state.song?260:u.expandedLyrics?434:286,
    focus:265,agents:u.page==="agents"?panelHeight(u):299,clips:p.clipboard&&!p.privacy?375:299,settings:u.petTab?427:458}
  return {w:438,h:h[u.page]}
}
