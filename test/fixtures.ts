import {join,dirname,resolve} from "node:path"
import {mkdirSync,writeFileSync,readFileSync,mkdtempSync,rmSync} from "node:fs"
import {tmpdir} from "node:os"
import {after} from "node:test"
import {DatabaseSync} from "node:sqlite"
import {zstdCompressSync} from "node:zlib"
import {dayKey,type Song,type Activity} from "../src/shared/model"

// Keep generated files under a fresh root for this run, even if an assertion fails.
const parent=resolve(tmpdir())
const root=mkdtempSync(join(parent,"tiko-tests-"))
after(()=>{
  if(dirname(root)!==parent)throw Error("Unexpected test directory")
  rmSync(root,{recursive:true,force:true,maxRetries:3})
})
export function temporaryDirectory(){
  return mkdtempSync(join(root,"case-"))
}

export function prepareFixtures(tmp:string){
  const at=Date.now(),iso=new Date(at).toISOString()
  const dir=(...sub:string[])=>{const root=join(tmp,...sub);mkdirSync(root,{recursive:true});return root}
  const codex=dir(".codex","sessions",...dayKey(new Date(at)).split("-"))
  const claude=dir(".claude","projects","project")
  const thread=crypto.randomUUID()
  const title="session-" + at
  writeFileSync(join(tmp,".codex","session_index.jsonl"),JSON.stringify({id:thread,thread_name:title}))
  writeFileSync(join(codex,"rollout-test-"+thread+".jsonl"),JSON.stringify({type:"event_msg",timestamp:iso,payload:{type:"task_started",prompt:"never displayed"}}))
  writeFileSync(join(claude,"session.jsonl"),JSON.stringify({type:"assistant",timestamp:iso,message:{stop_reason:"end_turn"}}))
  const sql=(name:string,query:string)=>{
    const db=new DatabaseSync(name)
    db.exec(query)
    db.close()
  }
  const t3=join(dir(".t3","userdata"),"statev2.sqlite")
  sql(t3,`CREATE TABLE orchestration_v2_projection_runs (run_id TEXT,thread_id TEXT,status TEXT,requested_at TEXT,completed_at TEXT);
    INSERT INTO orchestration_v2_projection_runs VALUES('1','a','running','${iso}',NULL);
    CREATE TABLE provider_session_runtime(thread_id TEXT,status TEXT);
    INSERT INTO provider_session_runtime VALUES('a','waiting');`)
  const initial=readFileSync(t3)
  sql(join(dir(".gemini","antigravity"),"conversation_summaries.db"),`CREATE TABLE conversation_summaries(status TEXT,not_fully_idle INTEGER,last_modified_time TEXT,killed INTEGER);
    INSERT INTO conversation_summaries VALUES('CASCADE_RUN_STATUS_RUNNING',1,'${iso}',0)`)
  sql(join(dir(".zcode","v2"),"tasks-index.sqlite"),`CREATE TABLE tasks(task_status TEXT,updated_at INTEGER,archived INTEGER,deleted INTEGER);
    INSERT INTO tasks VALUES('failed',${at},0,0)`)
  const deep=dir(".dsh","sessions","project","session1")
  writeFileSync(join(deep,"session.v4.jsonl.zstd"),zstdCompressSync(JSON.stringify({type:"approval/asked",time:at})+"\n"))
  const expected=[["codex","working"],["claude","done"],["deepseek","waiting"],["antigravity","working"],["zcode","error"],["t3","waiting"]] as const
  dir("signals")
  return {expected,t3,initial,at,title,thread}
}

export function newSong(overrides:Partial<Song>={}):Song {
  return {id:1,source:"netease",title:"Track",artist:"Artist",album:"Album",duration:180000,
    playing:true,estimated:false,rate:1,at:Date.now(),position:0,
    canSeek:true,canNext:true,canPrev:true,canToggle:true,...overrides}
}
export function activities(at:number):Activity[]{
  return [
    {id:"codex",phase:"working",at,count:2,tasks:[
      {slot:1,phase:"working",action:"edit",started:at-8000,at,title:"Task A"},
      {slot:2,phase:"working",action:"thinking",started:at-5000,at,title:"Task B"}
    ]},
    {id:"claude",phase:"waiting",at,count:1,tasks:[
      {slot:1,phase:"waiting",action:"approval",started:at-3000,at}
    ]}
  ]
}
