import {matchDistance,matchesTrack,parseLrc,pickLyrics} from "../shared/lyrics"
import type {Line,LyricMode,LyricProvider,Song} from "../shared/model"

export interface OnlineLyrics {provider:LyricProvider; lines:Line[]}
type Row=Record<string,unknown>
const row=(item:unknown):Row=>item&&typeof item==="object"&&!Array.isArray(item)?item as Row:{}
const rows=(items:unknown):Row[]=>Array.isArray(items)?items.slice(0,32).map(row):[]
const names=(items:unknown)=>rows(items).map(x=>x.name).filter(n=>typeof n==="string").join("/")
const numericId=(v:unknown)=>typeof v==="number"||typeof v==="string"?/^[1-9]\d{0,14}$/.test(String(v)):false
const keyword=(song:Song)=>encodeURIComponent((song.title.trim()+" "+song.artist.trim()).trim())
const limit=2_000_000

// Only contact fixed service hosts. A search response can supply IDs, never a URL.
async function json(url:string,signal:AbortSignal,body?:object):Promise<unknown>{
  signal.throwIfAborted()
  const response=await fetch(url,{
    redirect:"error",credentials:"omit",signal,method:body?"POST":"GET",body:body?JSON.stringify(body):undefined,
    headers:{Accept:"application/json","User-Agent":"TikoIsland/0.1 (Windows desktop music overlay)",
      ...(body?{"Content-Type":"application/json"}:{})}
  })
  if(!response.ok||!response.body||Number(response.headers.get("content-length"))>limit){
    await response.body?.cancel()
    throw Error("lyrics unavailable")
  }
  const reader=response.body.getReader(),bytes:Uint8Array[]=[]
  let length=0
  while(true){
    const {done,value}=await reader.read()
    if(done)break
    length+=value.length
    if(length>limit){await reader.cancel();throw Error("lyrics too large")}
    bytes.push(value)
  }
  signal.throwIfAborted()
  return JSON.parse(Buffer.concat(bytes).toString("utf8"))
}
function unpack(value:unknown){
  if(typeof value!=="string"||value.length>800000)return []
  const raw=value.trim().startsWith("[")?value:Buffer.from(value,"base64").toString("utf8")
  return parseLrc(raw)
}
function closest(song:Song,candidates:Row[],map:(r:Row)=>[unknown,unknown,unknown]){
  let best=Infinity,choice:Row|undefined
  for(const item of candidates){
    if(!numericId(item.id))continue
    const diff=matchDistance(song,...map(item))
    if(diff<best){best=diff;choice=item}
  }
  return choice
}
async function netease(song:Song,signal:AbortSignal){
  const root="https://music.163.com/api/"
  const res=row(await json(root+"search/get/web?s="+keyword(song)+"&type=1&offset=0&limit=12",signal))
  if(res.code!==200)throw Error("search unavailable")
  const item=closest(song,rows(row(res.result).songs),r=>[r.name,names(r.artists),r.duration])
  if(!item)return []
  const result=row(await json(root+"song/lyric?id="+item.id+"&lv=-1&tv=-1",signal))
  if(result.code!==200)throw Error("lyrics unavailable")
  const text=row(result.lrc).lyric
  return typeof text==="string"?parseLrc(text):[]
}
async function kugou(song:Song,signal:AbortSignal){
  const root="https://krcs.kugou.com/"
  const res=row(await json(root+"search?ver=1&man=yes&client=mobi&keyword="+keyword(song)+"&duration="+Math.round(song.duration),signal))
  if(res.status!==200)throw Error("search unavailable")
  const item=closest(song,rows(res.candidates),r=>[r.song,r.singer,r.duration])
  if(!item||typeof item.accesskey!=="string"||!item.accesskey||item.accesskey.length>256)return []
  const result=row(await json(root+"download?ver=1&client=pc&id="+item.id+
    "&accesskey="+encodeURIComponent(item.accesskey)+"&fmt=lrc&charset=utf8",signal))
  if(result.status!==200)throw Error("lyrics unavailable")
  return unpack(result.content)
}
async function qq(song:Song,signal:AbortSignal){
  const res=row(await json("https://c.y.qq.com/splcloud/fcgi-bin/smartbox_new.fcg?key="+keyword(song)+"&format=json",signal))
  if(res.code!==0)throw Error("search unavailable")
  // Suggestions lack a duration. Verify the full track in the same call as the plain LRC.
  const item=rows(row(row(res.data).song).itemlist).find(r=>numericId(r.id)&&
    matchesTrack(song,r.name,r.singer))
  if(!item)return []
  const id=Number(item.id)
  const result=row(await json("https://u.y.qq.com/cgi-bin/musicu.fcg",signal,{
    comm:{ct:24,cv:0,format:"json"},
    req_1:{module:"music.musichallSong.PlayLyricInfo",method:"GetPlayLyricInfo",
      param:{songID:id,qrc:0,trans:0,roma:0,crypt:0,nobase64:1}},
    song:{module:"music.pf_song_detail_svr",method:"get_song_detail_yqq",param:{song_id:id}}
  }))
  const detail=row(result.song),reply=row(result.req_1)
  if(result.code!==0||reply.code!==0||detail.code!==0)throw Error("lyrics unavailable")
  const track=row(row(detail.data).track_info),data=row(reply.data)
  if(Number(track.id)!==id||Number(data.songID)!==id||data.crypt!==0||data.qrc!==0||
    !Number.isFinite(matchDistance(song,track.name,names(track.singer),Number(track.interval)*1000)))return []
  return unpack(data.lyric)
}
async function lrclib(song:Song,signal:AbortSignal){
  const url=new URL("https://lrclib.net/api/search")
  url.searchParams.set("track_name",song.title.trim())
  if(song.artist.trim())url.searchParams.set("artist_name",song.artist.trim())
  const results=await json(url.href,signal)
  if(!Array.isArray(results))throw Error("search unavailable")
  return pickLyrics(results,song)
}
const providers={netease,kugou,qq,lrclib}
export function canQuery(song:Song){
  const title=song.title.trim(),artist=song.artist.trim()
  return !!title&&title.length<=180&&artist.length<=140&&
    !/[\x00-\x1f\\]|(?:https?|file):\/\/|[a-z]:\//i.test(title+" "+artist)&&
    (!!artist||(song.source!=="browser"&&song.duration>0))
}
export async function lookup(song:Song,mode:LyricMode,signal:AbortSignal):Promise<OnlineLyrics|undefined>{
  if(mode==="off"||!canQuery(song))return
  const order:LyricProvider[]=mode==="lrclib"?["lrclib"]:
    song.source==="qq"?["qq","netease","kugou","lrclib"]:
    song.source==="kugou"?["kugou","netease","qq","lrclib"]:["netease","kugou","qq","lrclib"]
  let responded=false
  for(const provider of order){
    signal.throwIfAborted()
    const deadline=AbortSignal.any([signal,AbortSignal.timeout(3800)])
    try{
      const lines=await providers[provider](song,deadline)
      deadline.throwIfAborted()
      responded=true
      if(lines.length)return {provider,lines}
    }catch{
      signal.throwIfAborted()
    }
  }
  if(!responded)throw Error("all lyric sources unavailable")
}
