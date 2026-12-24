import {test} from "node:test"
import assert from "node:assert/strict"
import {join} from "node:path"
import {appendFileSync,mkdirSync,writeFileSync,utimesSync} from "node:fs"
import {DatabaseSync} from "node:sqlite"
import {taskFromTail} from "../src/main/task-events"
import {AgentReader,summarize} from "../src/main/agents"
import {capsule,dayKey,defaults,finishes,tints,contours,parsePrefs,indicators,idleLooks,defaultPet,petGroups,petStates,petState,type State} from "../src/shared/model"
import {currentTasks,elapsed,rows,spotlight,taskLabel,verb} from "../src/shared/tasks"
import {timerAction,preset} from "../src/shared/timer"
import {taskPanel,idleContent,taskPill} from "../src/renderer/assistants"
import {dims,view,type Ui} from "../src/renderer/ui"
import {sprite} from "../src/renderer/pet"
import {prepareFixtures,activities,newSong,temporaryDirectory} from "./fixtures"

const at=Date.now(),stamp=(ms:number)=>new Date(ms).toISOString()
const event=(type:string,dt=0,fields:object={})=>JSON.stringify({timestamp:stamp(at+dt),type:"event_msg",payload:{type,...fields}})
const item=(type:string,dt=0,fields:object={})=>JSON.stringify({timestamp:stamp(at+dt),type:"response_item",payload:{type,...fields}})
const codex=(...lines:string[])=>taskFromTail("codex",lines.join("\n"),at)
const experiment=()=>({
  prefs:{...defaults,agents:true},song:newSong(),focus:timerAction(preset(25),25,"toggle",at),
  agents:activities(at).filter(a=>a.id==="codex"),pausedAt:0
} as State)
const temp=temporaryDirectory
const reader=(root:string,titles=false)=>new AgentReader(join(root,".codex"),join(root,".claude"),join(root,"signals"),root,titles)

test("Older preferences keep their colors and opt-ins. Invalid style IDs are never rendered",()=>{
  assert.equal(new Set(tints.map(t=>t[1])).size,16)
  for(let n=0;n<5;n++){
    const p=parsePrefs({mode:"mist",accent:n,agents:true,density:0})
    assert.equal(p.accent,n);assert.equal(p.mode,"mist");assert(p.agents&&!p.agentTitles)
    assert.equal(p.density,0);assert.equal(p.indicator,"pixel")
  }
  for(const key of ["mode","idle","contour","rotation","agentView","indicator"] as const)
    assert.equal(parsePrefs({[key]:"toString"})[key],defaults[key])
  assert(!parsePrefs({agentTitles:true,agents:false}).agentTitles)
  assert.equal(parsePrefs({rotation:0}).rotation,0)
  assert.equal(parsePrefs({accent:999}).accent,15)
  const clean=parsePrefs({signature:" \n\u202e"+"🐳".repeat(22)}).signature
  assert.equal(clean,"🐳".repeat(20))
})
test("Each status maps to a distinct, validated pixel action and falls back independently",()=>{
  assert.equal(new Set(Object.values(petGroups).flat().map(sprite)).size,29)
  for(const key of petStates){
    assert((petGroups[key] as readonly string[]).includes(defaultPet[key]))
    for(const move of petGroups[key])assert.equal(parsePrefs({pet:{[key]:move}}).pet[key],move)
  }
  assert.deepEqual(parsePrefs({pet:{working:"sob",error:"idea",waiting:"laptop",idle:"bubble"}}).pet,defaultPet)
  assert.equal(new Set(petStates.map(key=>defaultPet[key])).size,6)
  assert.equal(petState("working","thinking"),"thinking")
  assert.equal(petState("working","edit"),"working")
  assert.equal(petState("stopped"),"idle")
  assert.equal(petState("waiting","thinking"),"waiting")
  const p=parsePrefs({pet:{working:"bubble",thinking:"<svg>",waiting:null,unknown:"love"},autoHide:1})
  assert.deepEqual(p.pet,{...defaultPet,working:"bubble"})
  assert.equal(p.autoHide,false)
  assert.equal(defaultPet.working,"type")
  assert.equal(parsePrefs(JSON.parse(JSON.stringify(p))).pet.working,"bubble")
  const state=experiment()
  state.prefs=p
  state.prefs.agents=true
  state.prefs.rotation=0
  const ui={state,now:at,page:null} as Ui
  assert(taskPill(ui).includes("pet-bubble"))
  state.agents[0].tasks![0].action="thinking"
  assert(taskPill(ui).includes("pet-desk"))
})
test("The assistant panel only shows live, opted-in activity and respects privacy",()=>{
  const state=experiment()
  state.agents=activities(at)
  state.prefs.agents=false
  const u={state,now:at,page:"agents"} as Ui
  assert(!view(u).includes("task-row"))
  assert(view(u).includes("开启助手状态"))
  state.prefs.agents=true
  assert.equal(view(u).match(/class="task-row /g)?.length,3)
  assert(!view(u).includes("Task A"))
  assert(dims(u).h<=458)
  u.taskFilter="waiting"
  assert.equal(view(u).match(/class="task-row /g)?.length,1)
  assert(dims(u).h<260)
  state.prefs.privacy=true
  assert(!view(u).includes("task-row"))
  state.prefs.privacy=false
  state.agents=[]
  assert(view(u).includes("助手就绪"))
  assert(!view(u).includes("task-row"))
})
test("Codex distinguishes operations, prompt responses, approvals and interruptions without copying content",()=>{
  const first=event("task_started",-78000,{started_at:Math.floor((at-78000)/1000),prompt:"private"})
  const submission=item("message",-76500,{role:"user",content:"private"})
  const user=event("user_message",-75000,{message:"private"})
  for(const [name,action] of Object.entries({apply_patch:"edit",exec_command:"command",read_file:"read",shell:"command",
    spawn_agent:"delegate",web_search:"search",request_user_input:"input",request_permissions:"approval",another_tool:"tool"})){
    const task=codex(first,submission,user,item("function_call",0,{name,arguments:"private"}),'{"type":"incom')!
    assert.equal(task.action,action)
    assert.equal(task.phase,["input","approval"].includes(action)?"waiting":"working")
    assert.equal(task.started,Math.floor((at-78000)/1000)*1000)
    assert(!JSON.stringify(task).includes("private"))
  }
  assert.equal(codex(event("exec_approval_request"))?.action,"approval")
  assert.equal(codex(event("request_user_input"),item("function_call_output"))?.phase,"working")
  assert.equal(codex(event("turn_aborted"))?.phase,"stopped")
  assert.equal(codex(event("turn_cancelled"))?.phase,"stopped")
  assert.equal(codex(item("message",0,{phase:"final_answer",role:"assistant"}))?.phase,"done")
  assert.equal(codex(event("turn_failed"))?.phase,"error")
  assert.equal(codex(event("task_complete"),event("token_count"))?.phase,"done")
  const result=codex(event("task_started",-9000),item("message",-12,{role:"assistant",phase:"final_answer"}),event("task_complete"))!
  assert.equal(result.started,at-9000)
  const next=codex(event("task_started",-9000),event("task_complete",-2000),event("task_started",-1500),item("reasoning"))!
  assert.equal(next.started,at-1500)
  const prev={phase:"working",at:at-5000,started:at-14000} as const
  assert.equal(taskFromTail("codex",item("reasoning"),at,prev)?.started,at-14000)
  assert.equal(taskFromTail("codex",[event("turn_aborted",-2000),item("reasoning")].join("\n"),at,prev)?.started,undefined)
})
test("Claude tool results keep the original turn and do not reveal arguments",()=>{
  const msg=(type:string,dt:number,content:object[])=>JSON.stringify({timestamp:stamp(at+dt),type,message:{content}})
  const start=msg("user",-3000,[{type:"text",text:"private"}])
  const call=msg("assistant",-2000,[{type:"tool_use",name:"Edit",input:"private"}])
  const result=msg("user",0,[{type:"tool_result",content:"private"}])
  assert.equal(taskFromTail("claude",call,at)?.action,"edit")
  const t=taskFromTail("claude",[start,call,result].join("\n"),at)!
  assert.deepEqual(t,{phase:"working",action:"thinking",at,started:at-3000})
})
test("Concurrent work rotates by priority. Errors expire without masking another active session",()=>{
  const s=experiment()
  const tasks=currentTasks(s,at)
  assert.equal(tasks.length,2)
  assert.deepEqual(tasks.map(t=>taskLabel(t,tasks,false)),["Codex · 1","Codex · 2"])
  assert.equal(taskLabel(tasks[0],tasks,true),"Task A")
  assert.equal(verb(tasks[0]),"编辑文件")
  assert.equal(elapsed(at-3723000,at),"1:02:03")
  assert.equal(elapsed(at+100,at),"00:00")
  for(const rotation of [3,5,8] as const){
    const p={...s.prefs,rotation}
    assert.notEqual(spotlight(tasks,p,0),spotlight(tasks,p,rotation*1000))
    assert.equal(spotlight(tasks,p,0),spotlight(tasks,p,rotation*1000,true))
    assert.equal(spotlight(tasks,p,0),spotlight(tasks,{...p,reduce:true},rotation*1000))
  }
  assert.equal(spotlight(tasks,{...s.prefs,rotation:0},15000),tasks[0])
  for(const v of ["split","first","subtle"] as const){
    s.prefs.agentView=v
    assert.equal(capsule(s,at),v==="subtle"?"focus":"agents")
  }
  s.focus=preset(25)
  assert.equal(capsule(s,at),"music")
  s.agents=activities(at)
  assert.equal(capsule(s,at),"agents")
  assert.equal(spotlight(currentTasks(s,at),s.prefs,at+15000)?.phase,"waiting")
  s.agents=[summarize("codex",[{at,phase:"working"},{at,phase:"error"}],at)]
  assert.equal(capsule(s,at),"agents");assert.equal(capsule(s,at+11000),"music")
  s.prefs.agentView="split"
  assert.equal(capsule(s,at+11000),"agents")
  const ui={state:s,now:at} as Ui
  assert(taskPill(ui).includes("+1"))
  s.prefs.privacy=true
  assert.equal(currentTasks(s,at).length,0);assert.equal(capsule(s,at),"today")
})
test("All style combinations fit the surface. Title and signature text are escaped",()=>{
  const state=experiment(),p=state.prefs,ui={state,now:at,page:null} as Ui
  p.agentTitles=true
  p.signature='<input value="&">'
  state.agents[0].tasks![0].title=p.signature
  assert(taskPanel(ui).includes("&lt;input"))
  for(const mode of finishes)for(const contour of contours)for(const indicator of indicators)for(const compact of [true,false]){
    Object.assign(p,{mode,contour,indicator,compact})
    const d=dims(ui)
    assert(d.w<=470&&d.h<=52)
    assert(!taskPill(ui).includes("<input"))
  }
  for(const idle of idleLooks){
    const html=idleContent({...p,idle},at)
    assert(!html.includes("<input"))
    if(idle==="text")assert(html.includes("&lt;input"))
  }
  assert(!idleContent({...p,idle:"text",privacy:true},at).includes("input"))
})
test("Resumed Codex sessions are found across dates and only explicit opt-in exposes the index name",async()=>{
  const root=temp(),{title,thread}=prepareFixtures(root)
  const older=join(root,".codex","sessions",...dayKey(new Date(at-15*86400000)).split("-"))
  mkdirSync(older,{recursive:true})
  const oldFile=join(older,"rollout-older.jsonl")
  writeFileSync(oldFile,event("task_started",-32000)+"\n"+item("function_call",-700,{name:"shell",arguments:"private"}))
  const plain=reader(root)
  const a=await plain.scan("codex")
  assert.equal(a.count,2)
  assert(![title,thread,"private","never displayed",root].some(v=>JSON.stringify(a).includes(v)))
  const old=a.tasks!.find(t=>t.action==="command")!
  assert.equal(old.started,at-32000)
  appendFileSync(oldFile,"\n"+event("exec_approval_request"))
  const b=await plain.scan("codex")
  assert.equal(b.phase,"waiting")
  assert.equal(b.tasks![0].slot,old.slot)
  assert.equal(b.tasks![0].started,old.started)
  appendFileSync(oldFile,"\n"+event("task_complete"))
  assert.equal((await plain.scan("codex")).count,1)
  const named=reader(root,true)
  const getTitle=async()=>rows([await named.scan("codex")]).find(t=>t.title)?.title
  assert.equal(await getTitle(),title)
  appendFileSync(join(root,".codex","session_index.jsonl"),"\n"+JSON.stringify({id:thread,thread_name:"\u202e\n"+"风".repeat(80)}))
  assert.equal(await getTitle(),"风".repeat(60))
  assert.equal((await plain.scan("codex")).tasks!.some(t=>t.title),false)
  plain.reset();named.reset()
})
test("A file notification revives an old, previously inactive thread without waiting for another metadata sweep",async()=>{
  const root=temp(),old=join(root,".codex","sessions","2024","05","02")
  mkdirSync(old,{recursive:true})
  const file=join(old,"rollout-old.jsonl")
  writeFileSync(file,event("task_complete",-4000000))
  utimesSync(file,new Date(at-4000000),new Date(at-4000000))
  const r=reader(root)
  assert.equal((await r.scan("codex")).count,0)
  let timeout:NodeJS.Timeout|undefined
  try{
    const wake=new Promise<void>((resolve,reject)=>{
      timeout=setTimeout(()=>reject(Error("No session change notification")),4500)
      r.watchCodex(resolve)
    })
    appendFileSync(file,"\n"+event("task_started"))
    await wake
    assert.equal((await r.scan("codex")).count,1)
  }finally{clearTimeout(timeout);r.reset()}
})
test("A large response and a partial final line do not erase a task, and the next valid record completes it",async()=>{
  const root=temp(),folder=join(root,".codex","sessions",...dayKey(new Date(at)).split("-"))
  mkdirSync(folder,{recursive:true})
  const file=join(folder,"rollout-large.jsonl")
  writeFileSync(file,event("task_started",-99000)+"\n"+item("function_call_output",-4000,{output:"x".repeat(610000)})+"\n"+item("reasoning",-1000)+'\n{"type":')
  const r=reader(root)
  const first=await r.scan("codex")
  assert.equal(first.count,1)
  assert.equal(first.tasks![0].started,at-99000)
  appendFileSync(file,"\n"+event("task_complete"))
  const done=await r.scan("codex")
  assert.equal(done.phase,"done")
  assert.equal(done.tasks![0].started,at-99000)
})
test("Database-only tasks keep elapsed time and never return internal IDs",async()=>{
  const root=temp()
  prepareFixtures(root)
  const r=reader(root)
  const first=await r.scan("antigravity")
  const db=new DatabaseSync(join(root,".gemini","antigravity","conversation_summaries.db"))
  try{db.prepare("UPDATE conversation_summaries SET last_modified_time=?").run(stamp(Date.now()+5000))}finally{db.close()}
  const next=await r.scan("antigravity",Date.now()+5000)
  assert(next.tasks![0].at>first.tasks![0].at)
  assert.equal(next.tasks![0].started,first.tasks![0].started)
  assert.equal(next.tasks![0].slot,first.tasks![0].slot)
  assert(!JSON.stringify(next).includes("localKey"))
})
