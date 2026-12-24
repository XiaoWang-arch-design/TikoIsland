import {test} from "node:test"
import assert from "node:assert/strict"
import {parsePrefs,type Song} from "../src/shared/model"
import {lineAt,matchDistance} from "../src/shared/lyrics"
import {LyricStore} from "../src/main/lyrics"
import {LyricCache} from "../src/main/lyric-cache"
import {canQuery,lookup} from "../src/main/lyric-providers"
import type {Storage} from "../src/main/storage"
import {newSong} from "./fixtures"

const song:Song=newSong({source:"browser",duration:236000})
const text="[00:02]海岛\n[00:09.80]潮音\n[00:16.10]白帆"
const b64=Buffer.from(text).toString("base64")
const entry={id:18,name:song.title,artists:[{name:song.artist}],duration:236870}
const search={code:200,result:{songs:[{...entry,id:21,duration:232000},{...entry,id:22,duration:196000},entry]}}
const fresh=()=>new AbortController().signal
function memory(){
  let data:unknown=[]
  return {readLrc:()=>new Map(),readLyricCache:()=>data,
    saveLyricCache:(raw:string)=>{data=JSON.parse(raw);return true},
    purgeLyricCache:()=>{data=[];return true}} as unknown as Storage
}
async function using(respond:(url:URL,init:RequestInit)=>unknown,check:(requests:URL[])=>Promise<void>){
  const prev=globalThis.fetch,requests:URL[]=[]
  globalThis.fetch=async(input,init)=>{
    const u=new URL(String(input))
    requests.push(u)
    assert.equal(u.protocol,"https:")
    assert.equal(init?.credentials,"omit")
    assert.equal(init?.redirect,"error")
    assert(!String(u).includes(encodeURIComponent(song.album)))
    const r=await respond(u,init!)
    return r instanceof Response?r:Response.json(r)
  }
  try{await check(requests)}finally{globalThis.fetch=prev}
}
test("Old settings retain LRCLIB only, defaults remain offline and browser metadata is bounded",async()=>{
  assert.equal(parsePrefs({online:true}).lyricMode,"lrclib")
  assert.equal(parsePrefs({online:false}).lyricMode,"off")
  assert.equal(parsePrefs({lyricMode:"all"}).lyricMode,"off")
  assert.equal(parsePrefs({lyricMode:"auto"}).lyricMode,"auto")
  for(const fields of [{artist:""},{title:"D:\\private\\name"},{title:"https://example.com/x"},{title:"x".repeat(181)}])
    assert(!canQuery({...song,...fields}))
  await using(()=>[],async requests=>{
    const manager=new LyricStore(memory(),()=>{},()=>{})
    await manager.sync(song,"off")
    await manager.sync({...song,artist:""},"auto")
    assert.equal(manager.value.source,"incomplete")
    assert.equal(requests.length,0)
    await manager.sync(song,"lrclib")
    assert.equal(manager.value.source,"missing")
    assert.deepEqual(requests.map(u=>u.hostname),["lrclib.net"])
  })
})
test("Browser uses nearest NetEase version, time tags, cache, manual refresh and rechecks late durations",async()=>{
  const storage=memory()
  await using(u=>u.pathname.includes("search")?search:{code:200,lrc:{lyric:text}},async requests=>{
    const manager=new LyricStore(storage,()=>{},()=>{})
    await manager.sync(song,"auto")
    assert.equal(manager.value.provider,"netease")
    assert.equal(lineAt(manager.value.lines,11000),1)
    assert.equal(requests[1].searchParams.get("id"),"18")
    await manager.sync({...song,position:33000},"auto")
    assert.equal(requests.length,2)
    const again=new LyricStore(storage,()=>{},()=>{})
    await again.sync(song,"auto")
    assert.equal(again.value.cached,true)
    assert.equal(requests.length,2)
    await again.sync(song,"auto",true)
    assert.equal(requests.length,4)
    assert(!again.value.cached)
    again.clearCache()
    again.stop()
    await again.sync({...song,duration:0},"auto")
    await again.sync(song,"auto")
    assert.equal(requests.length,8)
    assert.equal(requests.at(-1)?.searchParams.get("id"),"18")
  })
})
test("A failed first service falls through to vetted Kugou LRC without persisting download credentials",async()=>{
  const store=memory()
  await using(u=>{
    if(u.hostname==="music.163.com")throw Error("unavailable")
    if(u.pathname==="/search")return {status:200,candidates:[
      {song:song.title,singer:song.artist,duration:196800,id:"1",accesskey:"wrong"},
      {song:song.title,singer:song.artist,duration:236500,id:"2",accesskey:"fixture-only&"}]}
    return {status:200,content:b64}
  },async requests=>{
    const manager=new LyricStore(store,()=>{},()=>{})
    await manager.sync(song,"auto")
    assert.equal(manager.value.provider,"kugou")
    assert.equal(requests.length,3)
    assert.equal(requests.at(-1)?.searchParams.get("accesskey"),"fixture-only&")
    assert(!JSON.stringify(store.readLyricCache()).includes("fixture-only"))
  })
})
test("QQ verifies suggestion identity, duration and plain format, then falls back on a mismatch",async()=>{
  const s={...song,source:"qq"}
  let interval=236
  await using((u,init)=>{
    if(u.hostname==="c.y.qq.com")return {code:0,data:{song:{itemlist:[{id:"15",name:s.title,singer:s.artist}]}}}
    if(u.hostname==="u.y.qq.com"){
      assert.equal(JSON.parse(String(init.body)).req_1.param.songID,15)
      return {code:0,song:{code:0,data:{track_info:{id:15,interval,name:s.title,singer:entry.artists}}},
        req_1:{code:0,data:{songID:15,crypt:0,qrc:0,lyric:b64}}}
    }
    if(u.hostname==="music.163.com")return {code:200,result:{songs:[]}}
    if(u.hostname==="krcs.kugou.com")return {status:200,candidates:[]}
    return [{trackName:s.title,artistName:s.artist,duration:236,syncedLyrics:text}]
  },async requests=>{
    assert.equal((await lookup(s,"auto",fresh()))?.provider,"qq")
    assert.equal(requests.length,2)
    interval=196
    assert.equal((await lookup(s,"auto",fresh()))?.provider,"lrclib")
    assert.equal(requests.at(-1)?.hostname,"lrclib.net")
  })
})
test("Only normalized artist names or actual collaborators can match",()=>{
  assert.equal(matchDistance(song,song.title,song.artist+"乐队",song.duration),Infinity)
  assert.equal(matchDistance(song,song.title,song.artist+" / 远洋",song.duration),0)
  assert.equal(matchDistance(song,song.title+" (Live)",song.artist,song.duration),Infinity)
  assert.equal(matchDistance(song,song.title,song.artist,song.duration+5001),Infinity)
})
test("Switching off during a search prevents fallback, downloads and stale writes",async()=>{
  let done:(x:unknown)=>void=()=>{}
  const storage=memory()
  await using(()=>new Promise(resolve=>{done=resolve}),async requests=>{
    const manager=new LyricStore(storage,()=>{},()=>{})
    const pending=manager.sync(song,"auto")
    await manager.sync(song,"off")
    done(search)
    await pending
    assert.equal(manager.value.source,"none")
    assert.equal(requests.length,1)
    assert.deepEqual(storage.readLyricCache(),[])
  })
})
test("Malformed, oversized or failed responses yield an error and no negative cache",async()=>{
  await using(u=>{
    if(u.hostname==="music.163.com")return new Response("{}",{headers:{"content-length":"2000001"}})
    if(u.hostname==="krcs.kugou.com")return new Response("x".repeat(2000001))
    if(u.hostname==="lrclib.net")return new Response("not json")
    return new Response("",{status:502})
  },async requests=>{
    const manager=new LyricStore(memory(),()=>{},()=>{})
    await manager.sync(song,"auto")
    assert.equal(manager.value.source,"error")
    manager.stop()
    await manager.sync(song,"auto")
    assert.equal(requests.length,8)
  })
})
test("Cache ignores corrupt entries, expires after a week and respects version and size bounds",()=>{
  const storage=memory()
  storage.saveLyricCache('[null,{"id":1}]')
  const cache=new LyricCache(storage),at=1700000000000
  const item={provider:"qq" as const,lines:[{ms:0,value:"晨雾"}]}
  cache.put(song,item,at)
  assert.deepEqual(cache.get(song,at+1000),item)
  assert(!cache.get({...song,duration:song.duration-50000},at+1000))
  assert(!cache.get(song,at+7*86400000))
  for(let i=0;i<81;i++)cache.put({...song,title:String(i)},item,at+i)
  assert(!cache.get({...song,title:"0"},at+100))
  assert.equal((storage.readLyricCache() as unknown[]).length,80)
  cache.clear()
  assert.deepEqual(storage.readLyricCache(),[])
})

test("A provider deadline cancels the pending fetch and allows the next service",async t=>{
  let deadlines=0
  t.mock.method(AbortSignal,"timeout",()=>{
    const c=new AbortController()
    if(++deadlines===1)queueMicrotask(()=>c.abort(new DOMException("timeout","TimeoutError")))
    return c.signal
  })
  await using((u,init)=>{
    if(u.hostname==="music.163.com")return new Promise((_,reject)=>{
      init.signal!.addEventListener("abort",()=>reject(init.signal!.reason),{once:true})
    })
    if(u.pathname==="/search")return {status:200,candidates:[
      {song:song.title,singer:song.artist,duration:song.duration,id:9,accesskey:"abc"}]}
    return {status:200,content:b64}
  },async requests=>{
    assert.equal((await lookup(song,"auto",fresh()))?.provider,"kugou")
    assert.equal(requests.length,3)
  })
})

