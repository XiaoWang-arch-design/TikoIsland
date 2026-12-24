// Local, status-only adapters for Agent Island-compatible sources.
// Never select task titles, prompts, source code or working directories.
import {lstat, readdir, readFile} from "node:fs/promises"
import {existsSync} from "node:fs"
import {join} from "node:path"
import {zstdDecompressSync} from "node:zlib"
import type {DatabaseSync} from "node:sqlite"
import type {AgentPhase, AgentId,AgentTask} from "../shared/model"

// Used only inside the reader to keep a stable timer and ordinal per session.
type Signal=AgentTask & {localKey?:string}
type Row=Record<string,any>
function time(v:unknown) {
  if(typeof v==="number")return v>0&&v<1e11?v*1000:v
  if(typeof v!=="string")return 0
  if(/^\d{10,13}$/.test(v))return time(Number(v))
  return Date.parse(v)||0
}
function phase(s:string):AgentPhase {
  const t=s.toLowerCase()
  if(/wait|approval|permission|ask_user|user_input/.test(t))return "waiting"
  if(/error|failed|failure/.test(t))return "error"
  if(/cancel|interrupt|aborted/.test(t))return "stopped"
  if(/running|work|in_progress|prepar|queued|start|pending|execut|stream/.test(t))return "working"
  if(/complet|ended|succeed|success|done|finished/.test(t))return "done"
  return "idle"
}

async function database(file:string, query:(db:DatabaseSync)=>Signal[]) {
  let db:DatabaseSync|undefined
  try{
    const stat=await lstat(file)
    if(!stat.isFile()||stat.isSymbolicLink())return []
    // Never initialise a new WAL or shared-memory file on the user's behalf.
    if(existsSync(file+"-wal")&&!existsSync(file+"-shm"))return []
    const {DatabaseSync}=require("node:sqlite") as typeof import("node:sqlite")
    db=new DatabaseSync(file,{readOnly:true,allowExtension:false,timeout:40})
    db.exec("PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; PRAGMA temp_store=MEMORY")
    return query(db)
  }catch{return []}
  finally{db?.close()}
}

function rows(db:DatabaseSync,statement:string,...args:(string|number)[]):Row[] {
  try{return db.prepare(statement).all(...args)}catch{return []}
}
function readT3(db:DatabaseSync) {
  const out:Signal[]=[]
  const seen=new Set()
  const runs=rows(db,`SELECT thread_id,run_id,status,requested_at,completed_at
      FROM orchestration_v2_projection_runs ORDER BY requested_at DESC LIMIT 20`)
  for(const r of runs){
    if(seen.has(r.thread_id))continue
    seen.add(r.thread_id)
    let label=phase(String(r.status)),at=time(r.completed_at||r.requested_at)
    if(label==="working"||label==="waiting"){
      const item=rows(db,`SELECT status, updated_at FROM orchestration_v2_projection_turn_items
        WHERE run_id=? ORDER BY updated_at DESC LIMIT 1`,r.run_id)[0]
      const active=rows(db,"SELECT status FROM provider_session_runtime WHERE thread_id=? LIMIT 1",r.thread_id)[0]
      if(active?.status==="waiting" || item?.status==="waiting")label="waiting"
      at=Math.max(at,time(item?.updated_at))
    }
    if(at)out.push({phase:label,at,started:time(r.requested_at)||undefined,localKey:String(r.thread_id)})
  }
  return out
}
function recentRows(db:DatabaseSync,statement:string) {
  // Preserve support for views / WITHOUT ROWID schemas that lack a numeric key.
  try{return db.prepare("SELECT rowid AS local_id,"+statement).all() as Row[]}
  catch{return rows(db,"SELECT "+statement)}
}
function readGravity(db:DatabaseSync,source:string){
  return recentRows(db,`status,not_fully_idle,last_modified_time FROM conversation_summaries
     WHERE killed=0 ORDER BY last_modified_time DESC LIMIT 18`).flatMap(r=>{
    const status=String(r.status||"").toLowerCase()
    if(!status)return []
    let current=phase(status)
    if(current==="idle") {
      if(status.endsWith("idle")&&!Number(r.not_fully_idle))return []
      current="working"
    }
    return [{phase:current,at:time(r.last_modified_time),localKey:r.local_id==null?undefined:source+':'+r.local_id}]
  })
}
function readZCode(db:DatabaseSync) {
  const events:Signal[]=[]
  const sessions=rows(db,`SELECT id,time_updated FROM session WHERE time_archived IS NULL
    ORDER BY time_updated DESC LIMIT 16`)
  for(const session of sessions) {
    const message=rows(db,`SELECT id,time_updated, json_extract(data,'$.role') AS role,
      json_extract(data,'$.finish') AS finish,json_extract(data,'$.time.completed') AS completed,
      json_type(data,'$.error') AS error FROM message
      WHERE session_id=? ORDER BY time_created DESC LIMIT 1`,session.id)[0]
    if(!message)continue
    let p:AgentPhase="working"
    const part=rows(db,`SELECT time_updated,json_extract(data,'$.type') AS kind,
      json_extract(data,'$.tool') AS tool,json_extract(data,'$.state.status') AS status
      FROM part WHERE message_id=? ORDER BY time_created DESC LIMIT 1`,message.id)[0]
    if(message.error && message.error!=="null")p="error"
    else if(message.role==="assistant"&&message.completed&&message.finish!=="tool-calls")p="done"
    else if(part?.kind==="tool" && ["pending","running"].includes(part.status) &&
            /question|ask_user|permission/.test(String(part.tool)))p="waiting"
    const at=Math.max(time(message.time_updated),time(part?.time_updated),time(session.time_updated))
    events.push({phase:p,at,localKey:'cli:'+session.id})
  }
  return events
}

export function harnessLine(raw:string,mtime:number):Signal|undefined{
  const lines=raw.split("\n")
  for(let n=lines.length-1;n>=0;n--){
    if(!lines[n]||lines[n].length>256_000)continue
    try{
      const v=JSON.parse(lines[n]),at=time(v.time)||mtime
      if(v.type==="turn/end")return {at,phase:/completed|max-tokens/.test(v.data?.reason?.kind||"completed")?"done":"error"}
      if(v.type==="approval/asked"||v.type==="tool/call"&&v.data?.name==="ask_user_question")return {at,phase:"waiting",action:v.type==="approval/asked"?"approval":"input"}
      if(["turn/start","user/message","step/start","tool/call","approval/decided","tool/result","assistant/message","llm/retry"].includes(v.type))return {at,phase:"working",
        action:v.type==="llm/retry"?"retry":v.type==="tool/call"?"tool":v.type==="assistant/message"?"writing":"thinking"}
    }catch{}
  }
}
async function folders(root:string){
  const files=await readdir(root,{withFileTypes:true}).catch(()=>[])
  return files.filter(f=>f.isDirectory()&&!f.isSymbolicLink()).slice(-40).map(d=>join(root,d.name))
}
async function harness(root:string,now:number) {
  const files=new Map<string,Signal>()
  const project=join(root,"storages","session_projcache","sessions")
  for(const f of (await readdir(project,{withFileTypes:true}).catch(()=>[])).filter(d=>d.isFile()&&d.name.endsWith(".json")).slice(-100)){
    try{
      const name=join(project,f.name),stat=await lstat(name)
      if(!stat.isFile()||stat.size>1_500_000||now-stat.mtimeMs>1_900_000) continue
      const s=JSON.parse(await readFile(name,"utf8"))?.record?.rows
      if(!s)continue
      const stats=s.sessionStats?.val
      const running=s.turnBoundary?.val?.openTurnStartSeq!=null || stats?.openStep!=null ||
        Object.keys(stats?.pendingCalls||{}).length>0
      const waiting=s.userQuestions?.val?.questions?.active?.length>0
      files.set(f.name.slice(0,-5),{phase:waiting?"waiting":running?"working":"done",at:stat.mtimeMs})
    }catch{}
  }
  let budget=100,bytes=0
  for (const p of await folders(join(root,"sessions"))){
    if(budget<=0)break
    for(const folder of (await folders(p)).reverse()) {
      if(--budget<0)break
      try{
        const name=join(folder,"session.v4.jsonl.zstd")
        const stat=await lstat(name)
        if(!stat.isFile()||now-stat.mtimeMs>1_900_000||stat.size>4_000_000||bytes+stat.size>8_000_000)continue
        bytes+=stat.size
        const file=await readFile(name)
        const data=zstdDecompressSync(file,{maxOutputLength:20*1024*1024})
        const e=harnessLine(data.subarray(-512*1024).toString("utf8"),stat.mtimeMs)
        const key=folder.split(/[\\/]/).at(-1)!
        if(e && (files.get(key)?.at||0)<=e.at+1000)files.set(key,e)
      }catch{}
    }
  }
  return [...files].map(([localKey,item])=>({...item,localKey}))
}
export async function collectExtra(id:AgentId,home:string,now:number):Promise<Signal[]>{
  switch(id){
    case "t3":return database(join(home,".t3","userdata","statev2.sqlite"),readT3)
    case "antigravity":return (await Promise.all(["antigravity","antigravity-cli"].map(sub=>
      database(join(home,".gemini",sub,"conversation_summaries.db"),db=>readGravity(db,sub))))).flat()
    case "zcode":return [
      ...await database(join(home,".zcode","cli","db","db.sqlite"),readZCode),
      ...await database(join(home,".zcode","v2","tasks-index.sqlite"),db=>
        recentRows(db,`task_status,updated_at FROM tasks WHERE deleted=0 AND archived=0
          ORDER BY updated_at DESC LIMIT 24`).map(r=>({at:time(r.updated_at),phase:phase(r.task_status||""),localKey:r.local_id==null?undefined:"v2:"+r.local_id}))) ]
    case "deepseek":return harness(join(home,".dsh"),now)
    default:return []
  }
}
