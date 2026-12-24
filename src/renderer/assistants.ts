import {sprite} from "./pet"
import {petState,type AgentAction,agentNames,agentIds,asTime,clockText,phases,type Prefs,type TaskRow,type AgentId,type AgentPhase} from "../shared/model"
import {companions,currentTasks,elapsed,live,rows,spotlight,taskLabel,verb} from "../shared/tasks"
import {left} from "../shared/timer"
import {button as b,icon,escapeText as e,jelly,symbol} from "./icons"
import type {Ui} from "./ui"

const brands:Record<AgentId,string>={
  codex:"codex.svg",claude:"claude.svg",t3:"t3code.png",antigravity:"antigravity.png",deepseek:"deepseek.svg",zcode:"zcode.svg"
}
export function badge(id:AgentId){
  return `<span class="source-mark ${id}" aria-hidden="true"><img src="../assets/brands/${brands[id]}" alt="" draggable="false"></span>`
}

const faces:Record<AgentPhase,string>={idle:"( ˘ᴗ˘ )",working:"( •̀ᴗ•́ )و",waiting:"( •᷄⌓•᷅ )?",done:"(˶ᵔ ᵕ ᵔ˶)",error:"( ×﹏× )",stopped:"( ᵕ‸ᵕ )"}
export function signal(style:Prefs["indicator"],phase:AgentPhase,p:Prefs,action?:AgentAction){
  const graphic=style==="pixel"?sprite(p.pet[petState(phase,action)]):style==="jelly"?jelly(32):
    style==="wave"?`<span class="signal-wave">${[8,14,21,11,17,8].map((h,n)=>`<i style="height:${h}px;--d:${-n*.14}s"></i>`).join("")}</span>`:
    style==="face"?`<span class="kaomoji">${faces[phase]}</span>`:`<i class="beacon"></i>`
  return `<span aria-hidden="true" class="indicator ${phase} ${style}">${graphic}</span>`
}
export function idleContent(p:Prefs,now:number){
  const d=new Date(now),night=d.getHours()<6||d.getHours()>=19
  const clock=`<strong id="clock">${clockText(d)}</strong>`
  if(p.privacy||p.idle==="clock")return `<span class="weather ${night?"night":""}">${icon(p.privacy?"LockKeyhole":night?"Moon":"Sun",19)}</span>
    ${clock}<span class="day-divider"></span><span class="day">周${"日一二三四五六"[d.getDay()]}</span>`
  if(p.idle==="line")return '<i class="thin-line"></i>'
  if(p.idle==="dots")return '<span class="idle-dots"><i></i><i></i><i></i></span>'
  if(p.idle==="text")return `${signal("plain","idle",p)}<span class="signature-text ellipsis">${e(p.signature)}</span>`
  return `${signal(p.idle,"idle",p)}${clock}`
}
function timeMark(t:TaskRow,now:number){
  if(!t.started&&!live(t))return ""
  const start=t.started||t.at
  return `<time class="runtime" ${live(t)?`data-since="${start}"`:""}>${elapsed(start,live(t)?now:t.at)}</time>`
}
function agentBody(task:TaskRow,all:TaskRow[],now:number,p:Prefs){
  const label=taskLabel(task,all,p.agentTitles)
  const others=all.filter(live).length-Number(live(task))
  const provider=(p.agentTitles&&task.title&&task.id==="codex")?agentNames[task.id]+" · ":""
  const more=others>0?`<span class="running-count">+${others}</span>`:""
  return `${badge(task.id)}<span class="lead-lines">
    <b><span class="ellipsis">${e(label)}</span>${more}</b>
    <span class="subtitle ${task.phase}">${provider}${verb(task)}</span></span>
    ${signal(p.indicator,task.phase,p,task.action)}${timeMark(task,now)}`
}
export function previewBody(p:Prefs,now:number){
  return `${signal(p.indicator,"working",p,"edit")}<span class="ellipsis">工作中</span><time>${clockText(new Date(now))}</time>`
}
export function taskPill(u:Ui){
  const {now,state:s}=u,p=s.prefs
  const tasks=currentTasks(s,now)
  const top=spotlight(tasks,p,now,u.reduced)
  if(!top)return ""
  const aux=companions(s,now)
  const split=p.agentView==="split"
  return `<div class="pill-group">
   ${b("expand",agentNames[top.id]+" · "+verb(top)+"，展开助手",agentBody(top,tasks,now,p),"pill pill-agents")}
   ${split&&aux.focus?b("tab-focus","查看专注",icon("Timer",15)+`<span id="timer-text">${s.focus.phase==="done"?"完成":asTime(left(s.focus,now),true)}</span>`,"side-task focus-mini"):""}
   ${split&&aux.music?b("tab-music","查看音乐",icon("Music2",16),"side-task"):""}
  </div>`
}
export function summaryPill(u:Ui,base:string){
  const active=currentTasks(u.state,u.now).filter(live)
  if(!active.length||u.state.prefs.agentView!=="subtle")return base
  return `<div class="pill-group">${base}${b("tab-agents",agentNames[active[0].id]+" · "+verb(active[0]),badge(active[0].id),"side-task mini-agent")}</div>`
}
export function agentWidth(u:Ui){
  const p=u.state.prefs,aux=companions(u.state,u.now)
  return 260+(p.indicator==="face"?28:0)+(p.agentTitles?40:0)+(p.agentView==="split"?Number(aux.focus)*85+Number(aux.music)*39:0)
}
export function idleSize(p:Prefs){
  if(p.privacy||p.idle==="clock")return {w:162,h:46}
  if(p.idle==="line")return {w:98,h:13}
  if(p.idle==="dots")return {w:94,h:32}
  if(p.idle==="text")return {w:Math.max(134,Math.min(340,48+[...p.signature].length*15)),h:42}
  return {w:p.idle==="face"?168:137,h:46}
}
export const filters=["all","working","waiting","recent"] as const
export type TaskFilter=typeof filters[number]
const filterLabels={all:"全部",working:"运行中",waiting:"待确认",recent:"已结束"}
function taskView(u:Ui){
  const p=u.state.prefs
  const all=p.privacy||!p.agents?[]:rows(u.state.agents)
  const group=(key:TaskFilter)=>all.filter(t=>key==="all"||(key==="recent"?!live(t):t.phase===key))
  const filter=all.length>1&&u.taskFilter&&group(u.taskFilter).length?u.taskFilter:"all"
  const visible=group(filter)
  const dense=visible.length>4
  const height=visible.length?Math.min(6,visible.length)*(dense?44:56)-(dense?4:5):126
  return {all,group,filter,visible,dense,height}
}
export function panelHeight(u:Ui){
  if(u.state.prefs.privacy||!u.state.prefs.agents)return 299
  if(u.agentSources)return 394
  const {all,height}=taskView(u)
  return 170+height+(all.length>1?28:0)
}
function renderRow(t:TaskRow,all:TaskRow[],p:Prefs,now:number){
  const label=taskLabel(t,all,p.agentTitles)
  const titled=t.id==="codex"&&t.title&&p.agentTitles
  const action=verb(t)
  const sub=(titled?agentNames[t.id]+" · ":"")+(live(t)?action:t.phase==="error"?"执行出错":t.phase==="stopped"?"已中止":"最近完成")
  return `<div class="task-row ${t.phase}" role="listitem">
    ${badge(t.id)}
    <div class="lead-lines"><b class="ellipsis">${e(label)}</b><small class="ellipsis">${sub}</small></div>
    ${live(t)?'<span class="task-meter" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>':""}
    <div class="task-meta"><span class="state"><i></i>${t.phase==="working"?"运行中":phases[t.phase]}</span>
      ${timeMark(t,now)||`<span class="stamp" data-at="${t.at}">刚刚</span>`}</div>
  </div>`
}
export function taskPanel(u:Ui){
  const {state:s,now}=u,p=s.prefs
  const {all,group,filter,visible,dense,height}=taskView(u)
  const active=all.filter(live)
  const waiting=group("waiting").length
  const count=active.length-waiting
  const heading=active.length?[count&&count+" 个运行中",waiting&&waiting+" 个待确认"].filter(Boolean).join(" · "):all.length?"本轮任务已结束":"暂无活动任务"
  const titles=b("toggle-agentTitles",p.agentTitles?"隐藏 Codex 会话名":"显示 Codex 会话名，可能含私人信息",
    icon(p.agentTitles?"Eye":"EyeOff",14)+(p.agentTitles?"隐藏会话名":"显示会话名"),"title-toggle")
  const filterBar=all.length<2?"":`<div class="task-filters" aria-label="筛选任务">${filters.map(key=>{
    const n=group(key).length
    return b("filter-"+key,filterLabels[key]+" "+n,filterLabels[key]+`<b>${n}</b>`,key===filter?"selected":"",!n)
  }).join("")}</div>`
  const pane=u.agentSources?`<div class="agent-list">${agentIds.map(id=>{
    const a=s.agents.find(t=>t.id===id)
    const phase=a?.phase||"idle"
    return `<div class="agent-line ${phase}">${badge(id)}<div class="agent-info"><b>${agentNames[id]}</b>
      <span><em></em>${phases[phase]}${a&&a.count>1?" × "+a.count:""}</span></div></div>`
  }).join("")}</div>`:all.length?`${filterBar}<div class="task-scroll${dense?" dense":""}" style="height:${height}px" role="list" aria-label="任务列表">${visible.map(t=>renderRow(t,all,p,now)).join("")}</div>`:
    `<div class="quiet-agents">${signal("pixel","idle",p)}<h2>助手就绪</h2><p>开始一个任务后，在这里查看操作和用时。</p></div>`
  const top=visible[0]
  return `<header class="agents-head">
    <div>${signal(p.indicator,top?.phase||"idle",p,top?.action)}<div><h2>助手动态</h2><p>${heading}</p></div></div>
    <div class="agent-actions">
      ${b("sources-view",u.agentSources?"返回任务":"查看六类助手",u.agentSources?"任务列表":"全部助手","switch-source")}
      ${symbol("guide","接入说明","CircleHelp",17,"quiet")}
    </div>
  </header>${pane}
  <footer class="task-footer">${titles}
   ${p.idle==="line"?b("agent-options","空闲时已选择常驻细线",icon("Minus",14)+"常驻细线","title-toggle"):b("toggle-autoHide",p.autoHide?"关闭空闲自动收起":"开启空闲自动收起",icon(p.autoHide?"Check":"Minus",14)+"空闲收起","title-toggle"+(p.autoHide?" highlighted":""))}
   ${b("agent-options","设置助手胶囊",icon("SlidersHorizontal",14)+"胶囊样式","title-toggle")}</footer>`
}
