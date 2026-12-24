import {clamp, type FocusState, type TimerAction} from "./model"

const MIN=60_000
export function preset(minutes:number):FocusState {
  const total=clamp(Math.round(minutes),1,120)*MIN
  return {phase:"ready",total,remaining:total,end:0,completed:0}
}
export function left(f:FocusState, now:number):number {
  return f.phase==="running" ? clamp(f.end-now,0,f.total) : f.remaining
}
export function advance(f:FocusState,now:number):FocusState {
  return f.phase==="running" && f.end<=now ? {...f,phase:"done",remaining:0,completed:now,end:0}:f
}
export function timerAction(f:FocusState, presetMinutes:number, action:TimerAction, now:number):FocusState {
  if (action==="reset") return preset(presetMinutes)
  const current=advance(f,now)
  if(current!==f) return current
  if (action==="preset") return f.phase==="done"||f.phase==="ready"?preset(presetMinutes):f
  if (action==="add") {
    if (!["paused","running"].includes(f.phase) || f.total>115*MIN) return f
    return {...f,total:f.total+5*MIN,remaining:left(f,now)+5*MIN,end:f.phase==="running"?f.end+5*MIN:0}
  }
  if (action!=="toggle") return f
  if (f.phase==="running") return {...f,phase:"paused",end:0,remaining:left(f,now)}
  const next = f.phase==="done" ? preset(presetMinutes) : f
  return {...next,phase:"running",end:now+next.remaining}
}
