import {clamp, type Line, type Song} from "./model"

export function parseLrc(text:string):Line[] {
  if (text.length>512*1024) return []
  const raw = text.replace(/^\uFEFF/,"").split(/\r?\n|\r/)
  const offset=clamp(Number(text.match(/\[offset\s*:\s*([+-]?\d+)\s*\]/i)?.[1]||0),-60_000,60_000)
  const lines: Line[]=[]
  for (const l of raw) {
    if (l.length>2048) continue
    const ts=/\[(\d{1,3}):([0-5]\d)(?:[.:](\d{1,3}))?\]/g
    const words=l.replace(ts,"").replace(/<\d+:\d+(?:\.\d+)?>/g,"")
      .replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,"").trim().slice(0,180)
    if (!words) continue
    for (const m of l.matchAll(ts)) {
      const ms=Math.max(0,(Number(m[1])*60+Number(m[2]))*1000+Number((m[3]??"").padEnd(3,"0"))-offset)
      lines.push({ms,value:words})
      if (lines.length>4000) return []
    }
  }
  // Merge translation lines that share a timestamp.
  const result:Line[]=[]
  for (const item of lines.sort((a,b)=>a.ms-b.ms)) {
    const last=result.at(-1)
    if(last?.ms===item.ms) {
      if (last.value!==item.value) last.value=(last.value+" · "+item.value).slice(0,220)
    } else result.push(item)
  }
  return result
}
export function lineAt(lines:Line[],ms:number,shift=0):number {
  let low=0, high=lines.length
  while(low<high) {
    const middle=(low+high)>>>1
    if (lines[middle].ms<=ms+shift) low=middle+1
    else high=middle
  }
  return low-1
}
export function decodeLyrics(bytes:Uint8Array) {
  if(bytes[0]===255 && bytes[1]===254) return new TextDecoder("utf-16le").decode(bytes)
  if(bytes[0]===254 && bytes[1]===255) return new TextDecoder("utf-16be").decode(bytes)
  try { return new TextDecoder("utf-8",{fatal:true}).decode(bytes) }
  catch { return new TextDecoder("gb18030").decode(bytes) }
}
const normal=(s:string)=>s.normalize("NFKC").toLowerCase().replace(/[\s\p{P}]/gu,"")
const parts=(artist:string)=>artist.split(/\s*(?:[,，、;；&＆/]| feat\.? | ft\.? )\s*/i).map(normal).filter(Boolean)
export function matchesTrack(song:Song,title:unknown,artist:unknown){
  if(typeof title!=="string"||typeof artist!=="string"||!normal(title)||normal(title)!==normal(song.title))return false
  if(!song.artist.trim())return true
  if(!normal(artist))return false
  if(normal(artist)===normal(song.artist))return true
  const a=parts(artist),b=parts(song.artist)
  return a.length>0&&b.length>0&&(a.every(x=>b.includes(x))||b.every(x=>a.includes(x)))
}
export function matchDistance(song:Song,title:unknown,artist:unknown,ms:unknown) {
  if(typeof ms!=="number"||!Number.isFinite(ms)||ms<=0||!matchesTrack(song,title,artist))return Infinity
  const diff=song.duration>0?Math.abs(ms-song.duration):0
  return diff<=5000?diff:Infinity
}
export function pickLyrics(results:unknown,song:Song) {
  if (!Array.isArray(results)) return []
  let best=Infinity, chosen:Line[]=[]
  for(const candidate of results.slice(0,32)){
    if(typeof candidate?.syncedLyrics!=="string"||!Number.isFinite(candidate.duration))continue
    const diff=matchDistance(song,candidate.trackName,candidate.artistName,candidate.duration*1000)
    if(diff>=best)continue
    const lines=parseLrc(candidate.syncedLyrics)
    if (lines.length) {best=diff;chosen=lines}
  }
  return chosen
}
