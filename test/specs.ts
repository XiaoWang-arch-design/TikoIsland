import "./assistant-specs"
import "./lyric-specs"
import "./render-specs"
import {test} from "node:test"
import assert from "node:assert/strict"
import {join} from "node:path"
import {mkdtempSync,writeFileSync,readFileSync,existsSync} from "node:fs"
import {prepareFixtures,newSong,temporaryDirectory} from "./fixtures"
import {preset,advance,timerAction,left} from "../src/shared/timer"
import {capsule,asTime,dayKey,weekOf,parsePrefs,position,defaults,activeAgent,type State,type Activity,type Song} from "../src/shared/model"
import {Progress} from "../src/shared/progress"
import {parseLrc,pickLyrics,lineAt,decodeLyrics} from "../src/shared/lyrics"
import {rounded,dock,shape} from "../src/shared/geometry"
import {AgentReader,readTail,summarize} from "../src/main/agents"
import {collectExtra,harnessLine} from "../src/main/extra-agents"
import {History,allowedText,LIMIT} from "../src/main/history"
import {escapeText} from "../src/renderer/icons"
import {matchName,fromFolder,readSongFile,validFolder} from "../src/main/library"
import {LyricStore} from "../src/main/lyrics"
import type {Storage} from "../src/main/storage"

const sec=1000,min=60*sec,now=Date.now()
const tmp=temporaryDirectory()
const fake=(overrides:Partial<Song>={}):Song=>newSong({at:now,...overrides})
test("Preferences allow only typed values from the supported range",()=>{
  assert.deepEqual(parsePrefs(null),defaults)
  assert.deepEqual(parsePrefs(JSON.parse('{"__proto__":{"privacy":true},"player":"valueOf","mode":"../file","music":null}')),defaults)
  for(const value of [null,Infinity,NaN,-5,"25",125]){
    const prefs=parsePrefs({minutes:value,density:5,keepClips:true})
    assert(!prefs.keepClips)
    assert(prefs.minutes>=1&&prefs.minutes<=120)
    assert.equal(prefs.density,2)
  }
  for(const player of ["auto","soda","qq","kugou","netease","spotify","browser"])assert(!("player" in parsePrefs({player})))
})
test("Calendar rolls over years and leap days",()=>{
  assert.equal(dayKey(weekOf(new Date(2027,0,3),0)[0]),"2026-12-28")
  assert.equal(dayKey(weekOf(new Date(2024,1,27),0)[3]),"2024-02-29")
  assert.equal(dayKey(weekOf(new Date(2026,11,26),1)[6]),"2027-01-03")
})
test("Restart uses the original preset after multiple extensions including while paused",()=>{
  let f=timerAction(preset(25),25,"toggle",now)
  assert.equal(left(f,now+300),25*min-300)
  f=timerAction(f,25,"add",now+5*min)
  assert.equal(f.total,30*min)
  f=timerAction(f,25,"toggle",now+6*min)
  assert.equal(left(f,now+80*min),24*min)
  f=timerAction(f,25,"add",now+90*min)
  assert.equal(f.remaining,29*min)
  f=timerAction(f,25,"toggle",now+100*min)
  f=advance(f,now+130*min)
  assert.equal(f.phase,"done")
  assert.strictEqual(advance(f,now+180*min),f)
  const next=timerAction(f,25,"toggle",now+135*min)
  assert.equal(next.total,25*min);assert.equal(next.end,now+160*min)
  const nearMax=timerAction(preset(116),116,"toggle",now)
  assert.strictEqual(nearMax,timerAction(nearMax,116,"add",now))
  assert.equal(timerAction(next,25,"add",now+161*min).phase,"done")
  assert.equal(asTime(120*min,true),"120:00")
  assert.equal(asTime(61*min+4*sec),"1:01:04")
})
test("Pending approvals take priority over active timers and music",()=>{
  const s={prefs:{...defaults,agents:true},song:fake(),focus:preset(25),agents:[],pausedAt:0} as unknown as State
  assert.equal(capsule(s,now),"music")
  s.focus=timerAction(s.focus,25,"toggle",now)
  assert.equal(capsule(s,now),"focus")
  s.agents=[{id:"claude",phase:"waiting",at:now,count:1}]
  assert.equal(capsule(s,now),"agents")
  s.agents=[]
  s.focus=advance(s.focus,now+25*min)
  assert.equal(capsule(s,now+25*min+11999),"focus")
  assert.equal(capsule(s,now+25*min+12000),"music")
  s.pausedAt=now+26*min;s.song!.playing=false
  assert.equal(capsule(s,s.pausedAt+14999),"music")
  assert.equal(capsule(s,s.pausedAt+15000),"today")
  s.prefs.privacy=true;s.song!.playing=true
  assert.equal(capsule(s,now+30*min),"today")
})
test("Timeline interpolation respects rate, pause, stale updates and track changes",()=>{
  const p=new Progress()
  assert.equal(position(fake({rate:1.5,position:30*sec}),now+sec),31500)
  assert.equal(position(fake({playing:false,position:0}),now+sec),0)
  const none=fake({duration:0,position:0})
  assert(p.update(none,now)?.estimated)
  assert.equal(p.update(none,now+sec)?.position,sec)
  assert.equal(p.align(50000,now+sec)?.position,50000)
  assert.equal(p.update({...none,playing:false},now+2*sec)?.position,51000)
  assert.equal(p.update({...none,playing:false},now+2*min)?.position,51000)
  assert.equal(p.update({...none,id:99},now+3*min)?.position,0)
  assert.equal(p.update(null,now+4*min),null)
  const actual=fake({position:22*sec})
  assert(!p.update(actual,now)?.estimated)
  assert(p.update({...actual,at:now+5*sec},now+5*sec)?.estimated)
  assert.equal(p.update({...actual,at:now+6*sec},now+6*sec)?.position,28*sec)
  assert(!p.update({...actual,at:now+7*sec,position:15*sec},now+7*sec)?.estimated)
})
test("LRC supports multiple tags, translations, offset, enhanced tags and legacy encodings",()=>{
  const l=parseLrc("\ufeff[ar:测试]\n[offset:+250]\n[00:03.0][00:07.62]山风\n[00:01.25]<00:01.01>海面\n[00:01.250]夜色")
  assert.deepEqual(l,[{ms:1000,value:"海面 · 夜色"},{ms:2750,value:"山风"},{ms:7370,value:"山风"}])
  assert.equal(lineAt(l,999),-1)
  assert.equal(lineAt(l,2750),1)
  assert.equal(lineAt(l,500,500),0)
  assert.equal(lineAt(l,8500,-1200),1)
  assert.equal(decodeLyrics(Buffer.from("\ufeff歌词","utf16le")),"歌词")
  assert.equal(decodeLyrics(Buffer.from([0xb8,0xe8,0xb4,0xca])),"歌词")
  assert.equal(parseLrc("x".repeat(530000)).length,0)
  assert.equal(parseLrc("[05:89]bad").length,0)
  assert.equal(parseLrc("[00:00.5]0\n".repeat(4100)).length,0)
})
test("Matching chooses the closest duration and declines a wrong artist or song",()=>{
  const song=fake({title:"晨光",artist:"阿潮",duration:195000})
  const result={trackName:"晨光",artistName:"阿潮",duration:195,syncedLyrics:"[00:01]潮水"}
  assert.equal(pickLyrics([{...result,artistName:"其他"}, {...result,duration:165}],song).length,0)
  assert.equal(pickLyrics([{...result,duration:199,syncedLyrics:"[00:00]清风"},result],song)[0].value,"潮水")
})
test("Local lyric association stays local and ignores an obsolete import",async()=>{
  const file=join(tmp,"示例.lrc")
  writeFileSync(file,"[00:03]山谷\n[00:04]晴空")
  let data=new Map<string,string>()
  const storage={readLrc:()=>new Map(data),saveLrc:(next:Map<string,string>)=>{data=new Map(next);return true}} as unknown as Storage
  const l=new LyricStore(storage,()=>{},()=>{})
  const first=fake(),second=fake({title:"新曲",id:2})
  await l.sync(first,"off")
  await l.loadFile(file,first)
  assert.equal(l.value.source,"file");assert.equal(data.size,1)
  l.shift(500)
  assert.equal(l.value.shift,500)
  await l.sync(second,"off")
  assert.equal(l.value.source,"none")
  await l.loadFile(file,first)
  assert.equal(l.value.lines.length,0)
  await l.sync(first,"off")
  assert.equal(l.value.lines.length,2)
  l.forget(first);assert.equal(data.size,0)
})
test("Folder matches Chinese, prioritizes the artist and never reads a path from media metadata",async()=>{
  const folder=mkdtempSync(join(tmp,"歌词库-"))
  const song=fake({title:"潮汐",artist:"南屿"})
  assert(await validFolder(folder))
  assert.equal(matchName("南屿 - 潮汐.LRC",song),2)
  assert.equal(matchName("潮汐_南屿.lrc",song),2)
  assert.equal(matchName("潮汐.lrc",song),1)
  assert.equal(matchName("潮汐.lrc.exe",song),0)
  writeFileSync(join(folder,"潮汐.lrc"),"[ar:其他]\n[00:00]错误歌手")
  const controller=new AbortController()
  assert.deepEqual(await fromFolder(folder,song,controller.signal),[])
  writeFileSync(join(folder,"潮汐.lrc"),"[00:00]同名")
  writeFileSync(join(folder,"南屿 - 潮汐.lrc"),"[ar:南屿]\n[ti:潮汐]\n[00:03.01]完整匹配")
  assert.equal((await fromFolder(folder,song,controller.signal))[0].value,"完整匹配")
  writeFileSync(join(tmp,"外部.lrc"),"[00:02]不应读取")
  assert.deepEqual(await fromFolder(folder,{...song,title:"..\\外部"},controller.signal),[])
  const huge=join(folder,"大文件.lrc")
  writeFileSync(huge,Buffer.alloc(524289))
  assert.equal(await readSongFile(huge),undefined)
  controller.abort()
  assert.deepEqual(await fromFolder(folder,song,controller.signal),[])
})
test("Library and individual LRC files work across all four sources and supersede online lookup",async()=>{
  const dir=mkdtempSync(join(tmp,"同步-"))
  const song=fake()
  const file=join(dir,song.title+".lrc")
  writeFileSync(file,"[00:01]匹配的歌词")
  let folder="",data=new Map<string,string>()
  const storage={readLrc:()=>new Map(data),saveLrc:(next:Map<string,string>)=>{data=new Map(next);return true},
    readFolder:()=>folder, saveFolder:(v:string)=>{folder=v;return true}} as unknown as Storage
  const lyrics=new LyricStore(storage,()=>{},()=>{})
  const network=globalThis.fetch
  let calls=0
  globalThis.fetch=async()=>{calls++;throw Error("forbidden")}
  try{
    assert(await lyrics.setFolder(dir))
    for(const source of ["netease","soda","qq","kugou"]){
      const track={...song,source,album:["netease","kugou","soda"].includes(source)?"":song.album}
      await lyrics.sync(track,"auto",true)
      assert.equal(lyrics.value.source,"library")
    }
    await lyrics.sync(song,"auto",true)
    await lyrics.loadFile(file,song)
    assert.equal(lyrics.value.source,"file")
    assert(await lyrics.setFolder(""))
    const other={...song,source:"kugou",album:""}
    await lyrics.sync(other,"auto")
    assert.equal(lyrics.value.source,"file")
    assert.equal(calls,0)
    lyrics.forget(other)
    assert.equal(data.size,0)
  }finally{globalThis.fetch=network}
})
test("An aborted lyrics request cannot replace the next track",async()=>{
  const network=globalThis.fetch
  let finish:(r:Response)=>void=()=>{}
  globalThis.fetch=()=>new Promise(resolve=>{finish=resolve})
  try{
    const l=new LyricStore({readLrc:()=>new Map()} as unknown as Storage,()=>{},()=>{})
    const first=fake()
    const request=l.sync(first,"lrclib")
    await l.sync(fake({title:"新曲",id:2}),"off")
    finish(new Response(JSON.stringify([{trackName:first.title,artistName:first.artist,duration:213,syncedLyrics:"[00:01]旧曲"}])))
    await request
    assert.equal(l.value.source,"none")
  }finally{globalThis.fetch=network}
})
test("History ignores known secrets and deduplicates without losing pins",()=>{
  for(const v of ["","   ","890423","验证码：36432","Authorization: Bearer xyz","x".repeat(40000),
    "sk-"+"z".repeat(50),"password=demo","-----BEGIN PRIVATE KEY-----","\0data",undefined]){
    assert(!allowedText(v))
  }
  const h=new History()
  const t=h.add("临时测试",1)!
  h.pin(t.id)
  assert.equal(h.add("临时测试",2)?.id,t.id)
  assert(h.items[0].pinned)
  for(let i=0;i<60;i++)h.add("说明 "+i,i+3)
  assert.equal(h.items.length,LIMIT)
  assert.equal(h.items[0].text,"临时测试")
  const restored=new History()
  restored.restore(h.items,62)
  assert.deepEqual(restored.items.map(c=>c.text),h.items.map(c=>c.text))
  restored.remove(restored.items[0].id);assert.equal(restored.items.length,LIMIT-1)
  restored.clear();assert.equal(restored.items.length,0)
})
test("Every clip expires after five minutes, including pins, restored records and repeat copies",()=>{
  const h=new History()
  const item=h.add("临时数据",now)!
  h.pin(item.id)
  h.add("再次复制",now)
  h.add("再次复制",now+2*min)
  assert(!h.expire(now+5*min-1))
  assert.equal(h.items.length,2)
  assert(h.expire(now+5*min))
  assert(!h.get(item.id))
  assert.equal(h.items.length,1)
  const second=new History()
  second.restore([...h.items,item,{...item,time:now+6*min},{...item,time:"no"}],now+5*min)
  assert.equal(second.items.length,1)
  assert(!second.expire(now+7*min-1))
  assert(second.expire(now+7*min))
  assert.equal(second.items.length,0)
})
test("Calendar and clipboard text are escaped before DOM insertion",()=>{
  assert.equal(escapeText('"><b>&'),"&quot;&gt;&lt;b&gt;&amp;")
})
test("Assistant parsing keeps only status and time, suppresses T3-launched Claude duplicates",()=>{
  const raw=(x:object)=>JSON.stringify({timestamp:new Date(now).toISOString(),...x})
  assert.deepEqual(readTail("codex",raw({type:"event_msg",payload:{type:"task_started",prompt:"private"}}),now),{phase:"working",at:now})
  assert.equal(readTail("codex",raw({type:"response_item",payload:{type:"function_call",name:"request_user_input"}}),now)?.phase,"waiting")
  assert.equal(readTail("codex",raw({type:"event_msg",payload:{type:"turn_aborted"}}),now)?.phase,"stopped")
  assert.equal(readTail("claude",raw({type:"assistant",message:{stop_reason:"end_turn"}}),now)?.phase,"done")
  assert.equal(readTail("claude",raw({type:"user",entrypoint:"t3-code"}),now),undefined)
  assert.equal(readTail("claude",raw({type:"user",isSidechain:true}),now),undefined)
  const active:Activity[]= [summarize("codex",[{phase:"waiting",at:now-1000},{phase:"working",at:now}],now),
    summarize("claude",[{phase:"working",at:now}],now)]
  assert.equal(active[0].count,2)
  assert.equal(activeAgent(active,now)?.id,"codex")
  assert.equal(summarize("codex",[{phase:"working",at:now-min*15}],now).phase,"idle")
})
test("All six assistant adapters read representative local files in a temporary directory",async()=>{
  const {at,expected,t3,initial}=prepareFixtures(tmp)
  const reader=new AgentReader(join(tmp,".codex"),join(tmp,".claude"),join(tmp,"signals"),tmp)
  for(const [id,phase] of expected){
    const value=await reader.scan(id,Date.now())
    assert.equal(value.phase,phase,id)
    assert(!JSON.stringify(value).includes("never displayed"))
    assert.equal((await reader.scan(id,Date.now())).phase,phase)
  }
  assert.deepEqual(readFileSync(t3),initial);assert(!existsSync(t3+"-wal"))
  const signal=join(tmp,"signals","codex.json")
  writeFileSync(signal,JSON.stringify({hook_event_name:"PermissionRequest",timestamp:new Date().toISOString()}))
  assert.equal((await reader.scan("codex")).phase,"waiting")
  assert.equal(harnessLine('{"type":"turn/end","data":{"reason":{"kind":"completed"}}}',at)?.phase,"done")
  assert.deepEqual(await collectExtra("zcode",join(tmp,"missing"),at),[])
})
test("Shapes retain a central target and exclude corners across widths and displays",()=>{
  assert.equal(shape({x:NaN,y:0,w:10,h:10,r:0},494,478),null)
  for(const w of [94,98,137,150,162,185,244,270,438,452])for(const h of [13,32,38,46,52,265,294,333,375,394,423,434,458]){
    const box=shape({x:(494-w)/2,y:8,w,h,r:Math.min(h/2,32)},494,478)!
    const rows=rounded(box)
    assert.equal(rows.reduce((n,r)=>n+r.height,0),h)
    assert(rows[0].x>box.x)
    assert(rows.every(r=>r.x>=box.x&&r.x+r.width<=box.x+w&&r.height>0))
    assert(rows.some(r=>r.width===w&&r.x===box.x))
  }
  for(const align of ["left","middle","right"] as const)for(const x of [-1920,0,1920])for(const width of [350,1280,2560]){
    const g=dock({x,y:-40,width,height:700},{...defaults,align})
    assert(g.x>=x&&g.x+g.width<=x+width&&g.y>=-40)
  }
})
