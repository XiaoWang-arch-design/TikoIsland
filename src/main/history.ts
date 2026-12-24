import {clipLifetime,type Clip} from "../shared/model"

export const LIMIT=48
const MAX_PINNED=12
// Best effort only. Unknown credentials may resemble ordinary prose, which is
// why the collector is opt-in, honours Windows exclusion hints and defaults to RAM.
export function allowedText(value:unknown):value is string {
  if(typeof value!=="string" || value.length>32768 || !value.trim() || value.includes("\0")) return false
  const text=value.trim()
  if(/^[0-9]{4,8}$/.test(text)||/\b(?:gh[pousr]_|github_pat_|sk-(?:proj-)?|AKIA|xox[baprs]-)[a-zA-Z0-9_=-]{12,}/.test(text)) return false
  if(/(?:-----BEGIN [ A-Z]*PRIVATE KEY-----|(?:密码|验证码|口令|password|otp|api[-_ ]?key|secret|access[_-]?token|authorization)\s*["']?\s*[:=：]\s*\S|bearer\s+\S{8,})/i.test(text))return false
  if (/^eyJ[A-Za-z0-9_=-]{8,}\.[\w-]+\.[\w-]+$/.test(text))return false
  if (/^[a-z\d/_+=-]{32,}$/i.test(text) && /[0-9]/.test(text) && /[a-z]/i.test(text)) return false
  return true
}
export class History {
  private list:Clip[]=[]
  private seq=0
  get items(){return this.list}
  private sort(){
    this.list.sort((a,b)=>Number(b.pinned)-Number(a.pinned)||b.time-a.time)
    this.list.length=Math.min(this.list.length,LIMIT)
  }
  expire(now=Date.now()){
    // Pins only change ordering. Ignore future timestamps after a clock reset.
    const before=this.list.length
    if(!before)return false
    this.list=this.list.filter(c=>c.time<=now&&now-c.time<clipLifetime)
    return before!==this.list.length
  }
  restore(raw:unknown,now=Date.now()){
    if(!Array.isArray(raw))return
    for(const x of raw.slice(0,LIMIT).reverse()) {
      if(!x || typeof x!=="object" || !allowedText(x.text))continue
      if(!Number.isSafeInteger(x.time)||x.time>now||now-x.time>=clipLifetime)continue
      const entry=this.add(x.text,x.time)
      if (entry && x.pinned===true) this.pin(entry.id)
    }
  }
  add(text:unknown, time=Date.now()){
    if(!allowedText(text))return
    const same=this.list.find(c=>c.text===text)
    if(same) {same.time=time;this.sort();return same}
    const entry={text,time,pinned:false,id:(++this.seq).toString(36)}
    this.list.unshift(entry)
    this.sort()
    return entry
  }
  get(id:string){return this.list.find(c=>c.id===id)}
  pin(id:string){
    const c=this.get(id)
    if(!c||(!c.pinned&&this.list.filter(x=>x.pinned).length>=MAX_PINNED))return false
    c.pinned=!c.pinned
    this.sort()
    return true
  }
  remove(id:string){this.list=this.list.filter(c=>c.id!==id)}
  clear(){this.list=[]}
}
