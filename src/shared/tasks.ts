import {agentIds,agentNames,actionNames,phases,pad,live,onPill,urgency,type Activity,type TaskRow,type AgentTask,type State,type Prefs} from "./model"
export {live,urgency}
export function rows(items:Activity[]):TaskRow[]{
  return items.flatMap(item=>(item.tasks??[item]).filter(t=>t.phase!=="idle").map(t=>({...t,id:item.id})))
    .sort((a,b)=>urgency[b.phase]-urgency[a.phase]||agentIds.indexOf(a.id)-agentIds.indexOf(b.id)||(a.slot||0)-(b.slot||0)||b.at-a.at)
}
export function taskLabel(task:TaskRow,all:TaskRow[],titles:boolean){
  const label=agentNames[task.id]
  if(titles&&task.title&&task.id==="codex")return task.title
  const same=all.filter(t=>t.id===task.id)
  if(same.length<2)return label
  const offset=same.indexOf(task)
  const rank=offset>=0?offset:same.findIndex(t=>t.at===task.at&&t.phase===task.phase)
  return label+" · "+(task.slot||Math.max(1,rank+1))
}
export function verb(task:AgentTask){
  return task.action&&live(task)?actionNames[task.action]:task.phase==="working"?"运行中":phases[task.phase]
}
export function elapsed(start:number,end:number){
  const seconds=Math.max(0,Math.floor((end-start)/1000))
  const m=Math.floor(seconds/60)
  return (m>=60?Math.floor(m/60)+":"+pad(m%60):pad(m))+":"+pad(seconds%60)
}
export function currentTasks(s:Pick<State,"prefs"|"agents">,now:number) {
  if(!s.prefs.agents||s.prefs.privacy)return []
  return rows(s.agents).filter(t=>onPill(t,now))
}
export function spotlight(tasks:TaskRow[],prefs:Prefs,now:number,reduce=false){
  const lead=tasks[0]
  if(!lead)return undefined
  // Only rotate between tasks of equal priority. Pending approvals remain visible.
  const lane=tasks.filter(t=>t.phase===lead.phase)
  const cycle=prefs.rotation&&!prefs.reduce&&!reduce?Math.floor(now/(prefs.rotation*1000)):0
  return lane[cycle%lane.length]
}
export function companions(s:State,now:number){
  const focus=["running","paused"].includes(s.focus.phase)||(s.focus.phase==="done"&&now-s.focus.completed<12_000)
  return {focus,music:!!(s.song?.playing&&s.prefs.music&&!s.prefs.privacy)}
}
