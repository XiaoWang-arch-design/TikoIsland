import {collectExtra} from "./extra-agents"
import {lstat,open,readdir} from "node:fs/promises"
import {watch,type FSWatcher} from "node:fs"
import {homedir} from "node:os"
import path from "node:path"
import {dayKey,type Activity,type AgentTask,type AgentId} from "../shared/model"
import {live,urgency} from "../shared/tasks"
import {taskFromTail} from "./task-events"

const MIN=60_000
type Stamp={filename:string;mtime:number;size:number}
type Entry={marker:string;item?:AgentTask;slot:number}
export function readTail(id:AgentId,text:string,fallback:number){
  const trend=taskFromTail(id,text,fallback)
  return trend?{phase:trend.phase,at:trend.at}:undefined
}
export function summarize(id:AgentId,items:AgentTask[],now:number):Activity{
  const tasks=items.filter(t=>t.phase!=="idle"&&now-t.at<(t.phase==="waiting"?30*MIN:t.phase==="working"?12*MIN:3*MIN))
  tasks.sort((a,b)=>urgency[b.phase]-urgency[a.phase]||b.at-a.at)
  const primary=tasks[0]
  return {id,phase:primary?.phase??"idle",at:primary?.at||0,count:tasks.filter(live).length,tasks}
}
async function dir(folder:string) {
  try{
    const info=await lstat(folder)
    if (!info.isDirectory()||info.isSymbolicLink()) return []
    return await readdir(folder,{withFileTypes:true})
  }catch{return []}
}
async function stamp(filename:string,now:number){
  const s=await lstat(filename).catch(()=>null)
  if(s?.isFile()&&!s.isSymbolicLink()&&s.size>0&&now-s.mtimeMs<32*MIN)
    return {filename,mtime:Math.min(now,Math.round(s.mtimeMs)),size:s.size}
}
async function candidates(root:string,now:number,limit=160){
  const files=(await dir(root)).filter(d=>d.isFile()&&!d.isSymbolicLink()&&d.name.endsWith(".jsonl"))
    .sort((a,b)=>b.name.localeCompare(a.name)).slice(0,limit)
  const out:Stamp[]=[]
  for(let i=0;i<files.length;i+=16){
    const group=await Promise.all(files.slice(i,i+16).map(f=>stamp(path.join(root,f.name),now)))
    for(const item of group)if(item)out.push(item)
  }
  return out
}
async function suffix(s:Stamp,max:number){
  const file=await open(s.filename,"r")
  try {
    const length=Math.min(s.size,max),buffer=Buffer.alloc(length)
    const {bytesRead}=await file.read(buffer,0,length,s.size-length)
    return buffer.toString("utf8",0,bytesRead)
  }finally{await file.close()}
}
function titleText(value:unknown){
  if(typeof value!=="string")return ""
  return [...value.replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g," ").trim()].slice(0,60).join("")
}
export class AgentReader {
  private cache=new Map<string,Entry>()
  private running=new Map<string,AgentTask>()
  private names=new Map<string,string>()
  private nameMarker=""
  private recent=new Map<string,number>()
  private previousSweep=0
  private watcher?:FSWatcher
  private serial:Partial<Record<AgentId,number>>={}
  constructor(private codex=process.env.CODEX_HOME||path.join(homedir(),".codex"),
    private claude=process.env.CLAUDE_CONFIG_DIR||path.join(homedir(),".claude"),
    private signalRoot=path.join(process.env.LOCALAPPDATA||homedir(),"TikoIsland","signals"),
    private home=homedir(),private showTitles=false){}
  reset(){
    this.cache.clear()
    this.running.clear()
    this.names.clear()
    this.recent.clear()
    this.previousSweep=0
    this.nameMarker=""
    this.watcher?.close()
    this.watcher=undefined
    this.serial={}
  }
  // A resumed thread keeps its original creation-date folder. Listen for changes
  // to old Codex rollouts as well as polling the current day; no archive content.
  watchCodex(wake:()=>void){
    if(this.watcher)return
    const root=path.join(this.codex,"sessions")
    try{
      this.watcher=watch(root,{recursive:true,persistent:false},(_,name)=>{
        if(!name||!/^\d{4}[\\/]\d{2}[\\/]\d{2}[\\/][^\\/]+\.jsonl$/i.test(name)||name.includes(":"))return
        this.recent.set(path.join(root,name),Date.now())
        if(this.recent.size>200)this.recent.delete(this.recent.keys().next().value!)
        wake()
      })
      this.watcher.once("error",()=>{this.watcher?.close();this.watcher=undefined})
    }catch{ /* The dated polling fallback still works without notifications. */ }
  }
  private async index(){
    if(!this.showTitles)return
    const filename=path.join(this.codex,"session_index.jsonl")
    const info=await lstat(filename).catch(()=>null)
    if(!info?.isFile()||info.isSymbolicLink()){this.names.clear();this.nameMarker="";return}
    const marker=info.mtimeMs+"-"+info.size
    if(marker===this.nameMarker)return
    const data=await suffix({filename,size:info.size,mtime:info.mtimeMs},512*1024).catch(()=>null)
    if(data===null)return
    this.names.clear()
    for(const line of data.split("\n")){
      if(line.length>16384||!line.startsWith("{"))continue
      try{
        const v=JSON.parse(line)
        if(typeof v.id==="string"&&v.id.length<=80)this.names.set(v.id.toLowerCase(),titleText(v.thread_name))
      }catch{}
    }
    this.nameMarker=marker
  }
  private async tail(id:AgentId,s:Stamp,signal=false){
    const marker=s.mtime+"-"+s.size
    const previous=this.cache.get(s.filename)
    let entry=previous
    if(!entry||entry.marker!==marker){
      const window=signal?512:512*1024
      let task=taskFromTail(id,await suffix(s,window),s.mtime,previous?.item)
      if(!signal&&s.size>window&&(!task||live(task)&&!task.started&&!previous?.item))
        task=taskFromTail(id,await suffix(s,2*1024*1024),s.mtime,previous?.item)??task
      task??=previous?.item
      if(task&&live(task)&&!task.started)task.started=task.at
      const slot=previous?.slot??(signal?0:(this.serial[id]=(this.serial[id]||0)+1))
      entry={marker,item:task,slot}
      this.cache.set(s.filename,entry)
    }
    if(!entry.item)return
    const result={...entry.item,slot:entry.slot}
    if(id==="codex"&&this.showTitles&&!signal){
      const key=path.basename(s.filename,".jsonl").match(/([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/i)?.[1]
      const name=key&&this.names.get(key.toLowerCase())
      if(name)result.title=name
    }
    return result
  }
  private async older(root:string,hot:Set<string>,now:number){
    if(now-this.previousSweep<90_000)return
    this.previousSweep=now
    let budget=2600
    const sub=async(f:string,format:RegExp)=>(await dir(f)).filter(d=>d.isDirectory()&&!d.isSymbolicLink()&&format.test(d.name)).map(d=>d.name).sort().reverse()
    for(const y of (await sub(root,/^\d{4}$/)).slice(0,3)){
      for(const m of await sub(path.join(root,y),/^\d\d$/)){
        for(const d of await sub(path.join(root,y,m),/^\d\d$/)){
          const day=path.join(root,y,m,d)
          if(hot.has(day))continue
          const files=(await dir(day)).filter(f=>f.isFile()&&f.name.endsWith(".jsonl")).slice(-budget)
          for(let i=0;i<files.length;i+=24){
            const list=await Promise.all(files.slice(i,i+24).map(e=>stamp(path.join(day,e.name),now)))
            for(const item of list)if(item)this.recent.set(item.filename,item.mtime)
          }
          budget-=files.length+1
          if(budget<=0)return
        }
      }
    }
  }
  async scan(id:AgentId,now=Date.now()):Promise<Activity>{
    const roots=new Set<string>()
    const files=new Map<string,Stamp>()
    if(id==="codex"){
      const date=new Date(now)
      const root=path.join(this.codex,"sessions")
      for(const offset of [0,1]){
        const day=new Date(date.getFullYear(),date.getMonth(),date.getDate()-offset,12)
        roots.add(path.join(root,...dayKey(day).split("-")))
      }
      await this.index()
      await this.older(root,roots,now)
      for(const [file,t] of this.recent){
        if(t<now-32*MIN){this.recent.delete(file);continue}
        const s=await stamp(file,now)
        if(s)files.set(file,s)
        else this.recent.delete(file)
      }
    }else if(id==="claude"){
      const projects=path.join(this.claude,"projects")
      for(const entry of (await dir(projects)).filter(e=>e.isDirectory()&&!e.isSymbolicLink()).slice(0,64))
        roots.add(path.join(projects,entry.name))
    }
    if(this.cache.size>160){
      for(const [k,v] of this.cache)if(!v.item||v.item.at<now-32*MIN)this.cache.delete(k)
    }
    const records:AgentTask[]=[]
    for(const [key,v] of this.running)if(v.at<now-32*MIN)this.running.delete(key)
    for(const {localKey,...task} of await collectExtra(id,this.home,now)){
      if(!task.at||task.at<now-32*MIN)continue
      if(localKey){
        const key=id+":"+localKey
        const old=this.running.get(key)
        task.slot=old?.slot??(this.serial[id]=(this.serial[id]||0)+1)
        task.at=Math.min(task.at,now)
        if(!task.started){
          if(old&&old.at<=task.at&&(live(old)||(old.phase===task.phase&&old.at===task.at)))
            task.started=old.started
          if(!task.started&&live(task))task.started=task.at
        }
        this.running.set(key,task)
      }
      records.push(task)
    }
    for(const root of roots)for(const f of await candidates(root,now))files.set(f.filename,f)
    for(const s of [...files.values()].sort((a,b)=>b.mtime-a.mtime).slice(0,24)){
      const item=await this.tail(id,s).catch(()=>undefined)
      if(item)records.push(item)
    }
    const info=await stamp(path.join(this.signalRoot,id+".json"),now)
    if(info&&info.size<=512){
      const hook=await this.tail(id,info,true).catch(()=>undefined)
      // A status-only hook represents one session. Never drop parallel tasks.
      const newest=records.reduce<AgentTask|undefined>((p,t)=>!p||p.at<t.at?t:p,undefined)
      if(hook&&(!newest||hook.at>=newest.at-1000)){
        if(newest){
          const started=live(newest)||!live(hook)?newest.started:hook.started
          Object.assign(newest,{phase:hook.phase,at:hook.at,action:hook.action,started})
        }else records.push(hook)
      }
    }
    return summarize(id,records,now)
  }
}
