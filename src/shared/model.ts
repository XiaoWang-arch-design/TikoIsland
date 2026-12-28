export const pages = ["today", "music", "focus", "agents", "clips", "settings"] as const
export type Page = typeof pages[number]
export const labels: Record<Page,string> = {today:"今天",music:"音乐",focus:"专注",agents:"助手",clips:"剪贴板",settings:"设置"}
export const tints = [
  ["潮汐", "#78ebd3"], ["极光", "#87c3ff"], ["鸢尾", "#bea6ff"],
  ["日落", "#ffad93"], ["月白", "#e5edff"], ["樱花", "#ffbede"], ["玫瑰", "#ff87b4"], ["珊瑚", "#ff897f"],
  ["琥珀", "#ffbf69"], ["柠檬", "#f9e677"], ["青柠", "#c9ef77"], ["竹青", "#79e89c"],
  ["冰川", "#7ce4ff"], ["矢车菊", "#96a4ff"], ["紫藤", "#de98ff"], ["兰花", "#f19ae5"]
] as const
export const finishes=["glass","mist","black","nebula","amber","jade"] as const
export type Finish=typeof finishes[number]
export const materials:Record<Finish,{name:string;blur:number;rim:number}>={
  glass:{name:"液态玻璃",blur:10,rim:1},mist:{name:"柔雾",blur:23,rim:.57},black:{name:"墨黑",blur:0,rim:0},
  nebula:{name:"星云",blur:15,rim:1.12},amber:{name:"琥珀",blur:18,rim:.82},jade:{name:"青瓷",blur:28,rim:.68}
}
export const contours=["pill","soft","square"] as const
export const idleLooks=["clock","pixel","jelly","face","dots","text","line"] as const
export const indicators=["pixel","jelly","wave","face","plain"] as const
export const petStates=["working","thinking","waiting","done","error","idle"] as const
export type PetState=typeof petStates[number]
export const petGroups={
  working:["laptop","type","spin","wrench","alarm","bubble"],
  thinking:["desk","duck","idea","think"],
  waiting:["sand","tap","look","microwave","please"],
  done:["jump","victory","like","ship","stamp"],
  error:["dizzy","fire","facepalm","sob","panic"],
  idle:["nap","coffee","tea","music"]
} as const satisfies Record<PetState,readonly string[]>
export type PetMove=typeof petGroups[PetState][number]
export function isPetMove(state:PetState,move:unknown):move is PetMove {
  return typeof move==="string"&&(petGroups[state] as readonly string[]).includes(move)
}
export type PetActions=Record<PetState,PetMove>
export const defaultPet:PetActions={working:"type",thinking:"desk",waiting:"sand",done:"jump",error:"sob",idle:"nap"}
export function petState(phase:AgentPhase,action?:AgentAction):PetState{
  if(phase==="working"&&action==="thinking")return "thinking"
  return phase==="stopped"?"idle":phase
}
export const agentViews=["split","first","subtle"] as const
export const periods=[5,3,8,0] as const
export type Align = "left" | "middle" | "right"
export const players = {netease:"网易云音乐",soda:"汽水音乐",qq:"QQ 音乐",kugou:"酷狗音乐",kuwo:"酷我音乐",spotify:"Spotify",apple:"Apple Music",local:"本地播放器",browser:"浏览器"}
export type PlayerId=keyof typeof players
export const lyricModes={off:"关闭",lrclib:"仅 LRCLIB",auto:"自动多源"}
export type LyricMode=keyof typeof lyricModes
export const lyricProviders={netease:"网易云音乐",qq:"QQ 音乐",kugou:"酷狗音乐",lrclib:"LRCLIB"}
export type LyricProvider=keyof typeof lyricProviders
export interface Prefs {
  mode:Finish
  contour:typeof contours[number]
  idle:typeof idleLooks[number]
  indicator:typeof indicators[number]
  pet:PetActions
  autoHide:boolean
  agentView:typeof agentViews[number]
  rotation:typeof periods[number]
  signature:string
  agentTitles:boolean
  align:Align
  density:number
  accent:number
  monitor:string
  margin:number
  compact:boolean
  lowMemory:boolean
  reduce:boolean
  hover:boolean
  fullscreen:boolean
  privacy:boolean
  music:boolean
  lyricMode:LyricMode
  lyricPill:boolean
  agents:boolean
  clipboard:boolean
  keepClips:boolean
  notify:boolean
  startup:boolean
  minutes:number
}
export const defaults:Prefs = {
  pet:defaultPet,autoHide:false,
  contour:"pill",idle:"clock",indicator:"pixel",agentView:"split",rotation:5,signature:"一切顺利",agentTitles:false,
  mode:"glass",align:"middle",density:1,accent:0,monitor:"primary",margin:12,compact:false,
  lowMemory:true,reduce:false,hover:false,fullscreen:true,privacy:false,music:true,lyricMode:"off",lyricPill:false,
  agents:false,clipboard:false,keepClips:false,notify:true,startup:false,minutes:25
}
export function clamp(value:number, min:number, max:number) {
  return Math.max(min, Math.min(max, Number.isFinite(value) ? value : min))
}
export function parsePrefs(obj:unknown):Prefs {
  const p = {...defaults}
  if (!obj || typeof obj !== "object") return p
  const raw=obj as Record<string,unknown>
  for (const k of Object.keys(p) as (keyof Prefs)[]) {
    const v = raw[k]
    if (typeof p[k] === "boolean" && typeof v === "boolean") Object.assign(p,{[k]:v})
  }
  const num=(key:keyof Prefs, lo:number, hi:number)=>{
    const v=raw[key]
    return typeof v==="number" && Number.isFinite(v) ? Math.round(clamp(v, lo, hi)) : defaults[key] as number
  }
  p.accent=num("accent",0,tints.length-1)
  p.density=num("density",0,2)
  p.margin=num("margin",0,100)
  p.minutes=num("minutes",1,120)
  const option=<T extends string|number>(key:keyof Prefs,values:readonly T[],fallback:T)=>
    values.includes(raw[key] as T)?raw[key] as T:fallback
  // Preserve the original LRCLIB consent until the user opts into other services.
  p.lyricMode=raw.lyricMode===undefined&&raw.online===true?"lrclib":
    option("lyricMode",Object.keys(lyricModes) as LyricMode[],"off")
  p.mode=option("mode",finishes,p.mode)
  p.contour=option("contour",contours,p.contour)
  p.indicator=option("indicator",indicators,p.indicator)
  p.pet={...defaultPet}
  if(raw.pet&&typeof raw.pet==="object"){
    for(const key of petStates){
      const move=(raw.pet as Partial<PetActions>)[key]
      if(isPetMove(key,move))p.pet[key]=move
    }
  }
  p.idle=option("idle",idleLooks,p.idle)
  p.agentView=option("agentView",agentViews,p.agentView)
  p.rotation=option("rotation",periods,p.rotation)
  if(typeof raw.signature==="string")
    p.signature=[...raw.signature.replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,"").trim()].slice(0,20).join("")||defaults.signature
  if(!p.agents)p.agentTitles=false
  if (raw.align==="left" || raw.align==="right") p.align=raw.align
  if (typeof raw.monitor==="string" && /^-?\d{1,16}$/.test(raw.monitor)) p.monitor=raw.monitor
  if (!p.clipboard) p.keepClips=false
  return p
}
export interface Song {
  id:number
  title:string
  artist:string
  album:string
  source:string
  estimated:boolean
  at:number
  playing:boolean
  rate:number
  duration:number
  position:number
  canToggle:boolean
  canSeek:boolean
  canPrev:boolean
  canNext:boolean
}
export function position(song:Song, now:number) {
  return clamp(song.position+(song.playing ? Math.max(0,now-song.at)*song.rate : 0),0,song.duration||(song.estimated?359_999_999:0))
}
export function trackKey(song:Song) {
  return [song.title.trim(),song.artist.trim(),song.album.trim()].join("\u001f").toLowerCase()
}
export interface FocusState {
  phase:"ready"|"running"|"paused"|"done"
  total:number
  remaining:number
  end:number
  completed:number
}
export type TimerAction="toggle"|"reset"|"add"|"preset"
export const clipLifetime=5*60_000
export interface Clip { id:string; text:string; time:number; pinned:boolean }
export const agentIds=["codex","claude","t3","antigravity","deepseek","zcode"] as const
export type AgentId=typeof agentIds[number]
export type AgentPhase="idle"|"working"|"waiting"|"done"|"error"|"stopped"
export const actionNames={
  thinking:"思考中",writing:"输出中",tool:"调用工具",command:"执行命令",edit:"编辑文件",read:"读取文件",
  search:"检索中",delegate:"运行子任务",retry:"重试中",approval:"等待批准",input:"等待输入",prepare:"准备中"
}
export type AgentAction=keyof typeof actionNames
export interface AgentTask {
  phase:AgentPhase
  at:number
  slot?:number
  started?:number
  action?:AgentAction
  title?:string
}
export interface Activity extends AgentTask { id:AgentId; count:number; tasks?:AgentTask[] }
export type TaskRow=AgentTask & {id:AgentId}
export const agentNames:Record<AgentId,string> = {codex:"Codex",claude:"Claude Code",t3:"T3 Code",antigravity:"Antigravity",deepseek:"DeepSeek Harness",zcode:"ZCode"}
export const phases = {idle:"空闲",working:"进行中",waiting:"等待确认",done:"已完成",error:"出错",stopped:"已停止"}
export interface Line { ms:number; value:string }
export interface Lyrics { provider?:LyricProvider; cached?:boolean; lines:Line[]; source:"file"|"library"|"online"|"none"|"loading"|"missing"|"error"|"incomplete"; shift:number }
export const noLyrics = ():Lyrics=>({lines:[],source:"none",shift:0})
export interface ScreenInfo { id:string; label:string }
export type RenderMode="light"|"webgl"|"basic"
export interface State {
  version:string
  renderMode:RenderMode
  prefs:Prefs
  song:Song|null
  pausedAt:number
  focus:FocusState
  agents:Activity[]
  native:boolean
  glass:boolean
  solid:boolean
  reduce:boolean
  mediaError:boolean
  library:boolean
  clips:number
  screens:ScreenInfo[]
  metrics:{ cpu:number; ram:number; uptime:number; total:number }
}
export type Command =
  | {kind:"pref"; key:keyof Prefs; value:unknown}
  | {kind:"focus"; action:TimerAction; value?:number}
  | {kind:"player"; action:"prev"|"toggle"|"next"|"seek"; id:number; ms?:number}
  | {kind:"lyrics"; action:"clearCache"|"import"|"folder"|"detach"|"forget"|"shift"|"retry"|"align"; ms?:number}
  | {kind:"clips"; action:"fetch"|"copy"|"pin"|"remove"|"clear"; id?:string}
  | {kind:"window"; action:"hide"|"quit"|"tray"|"refresh"|"retryNative"|"agentsGuide"}
  | {kind:"panel"; page:Page|null; pinned:boolean}
export interface Geometry { x:number; y:number; w:number; h:number; r:number }
export type Notice = {type:"pin"} | { type:"state"; value:State } | {type:"cover"; image:string; id:number} |
  {type:"lyric"; value:Lyrics} | {type:"clips"; list:Clip[]} |
  {type:"toast"; message:string } | {type:"open"; page:Page|"auto"|"close"|"toggle" }
export interface Bridge {
  send:(command:Command)=>void
  bounds:(geometry:Geometry)=>void
  subscribe:(callback:(notice:Notice)=>void)=>void
}
declare global { interface Window { tiko:Bridge } }

export const names = (id:AgentId)=>agentNames[id]
export const live=(task:Pick<AgentTask,"phase">)=>task.phase==="waiting"||task.phase==="working"
export const urgency:Record<AgentPhase,number>={waiting:5,error:4,working:3,done:2,stopped:1,idle:0}
export const onPill=(task:AgentTask,now:number)=>live(task)||(task.phase!=="idle"&&now-task.at<10_000)
export function activeAgent(items:Activity[],now:number):TaskRow|undefined {
  // An old error at the top of one provider must not mask its other live sessions.
  let lead:TaskRow|undefined
  for(const item of items)for(const task of item.tasks??[item]){
    if(onPill(task,now)&&(!lead||urgency[task.phase]>urgency[lead.phase]||
      (task.phase===lead.phase&&task.at>lead.at)))lead={...task,id:item.id}
  }
  return lead
}
export function capsule(state:State,now:number):Page {
  const {agents,focus,song,prefs}=state
  const a=!prefs.privacy && prefs.agents && activeAgent(agents,now)
  if (a && (a.phase==="waiting" || a.phase==="error" || (a.phase==="working" && prefs.agentView!=="subtle"))) return "agents"
  if (focus.phase==="running" || focus.phase==="paused" ||
    (focus.phase==="done" && now-focus.completed<12_000)) return "focus"
  if (a && a.phase==="done") return "agents"
  if (song && prefs.music && !prefs.privacy && (song.playing || now-state.pausedAt<15_000)) return "music"
  return a ? "agents" : "today"
}
export function dayKey(d:Date) {
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`
}
export const pad=(n:number)=>String(n).padStart(2,"0")
export const clockText=(d:Date)=>pad(d.getHours())+":"+pad(d.getMinutes())
export function asTime(ms:number, up=false) {
  const seconds=(up?Math.ceil:Math.floor)(Math.max(ms,0)/1000)
  const min=Math.floor(seconds/60)
  return (min>=60&&!up ? Math.floor(min/60)+":"+pad(min%60) : (up?pad(min):String(min)))+":"+pad(seconds%60)
}
export function weekOf(d:Date,n:number) {
  const start=new Date(d.getFullYear(),d.getMonth(),d.getDate()-((d.getDay()+6)%7)+7*n,12)
  return Array.from({length:7},(_,i)=>new Date(start.getFullYear(),start.getMonth(),start.getDate()+i,12))
}
