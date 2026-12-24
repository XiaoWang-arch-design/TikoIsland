import {lstat,opendir,open,realpath} from "node:fs/promises"
import {join} from "node:path"
import type {Song} from "../shared/model"
import {decodeLyrics,parseLrc} from "../shared/lyrics"

export const LRC_MAX=512*1024
export async function readSongFile(file:string){
  if(!/\.lrc$/i.test(file)) return
  const info=await lstat(file)
  if(!info.isFile()||info.isSymbolicLink()||info.size>LRC_MAX)return
  const handle=await open(file,"r")
  try{
    const data=Buffer.alloc(info.size+1)
    let length=0
    while(length<data.length){
      const {bytesRead}=await handle.read(data,length,data.length-length,length)
      if(!bytesRead)break
      length+=bytesRead
    }
    if(length!==info.size)return
    return decodeLyrics(data.subarray(0,length))
  }finally{await handle.close()}
}

// Only explicit local directories are eligible. Neither a song name nor
// artist metadata is ever interpreted as part of a file path.
export async function validFolder(location:string) {
  if(!location||location.length>1024)return false
  if(process.platform==="win32"&&!/^[a-z]:[\\/]/i.test(location))return false
  try{
    const info=await lstat(location)
    if(!info.isDirectory()||info.isSymbolicLink())return false
    const actual=await realpath(location)
    return process.platform!=="win32"||/^[a-z]:[\\/]/i.test(actual)
  }catch{return false}
}
const norm=(s:string)=>s.normalize("NFKC").toLowerCase().replace(/[‐‑–—﹣]/g,"-").replace(/\s+/g,"")
export function matchName(name:string,song:Pick<Song,"title"|"artist">){
  if(!/\.lrc$/i.test(name))return 0
  const title=norm(song.title),artist=norm(song.artist)
  if(!title)return 0
  const candidate=norm(name.slice(0,-4))
  if(artist&&[artist+"-"+title,title+"-"+artist,artist+"_"+title,title+"_"+artist].includes(candidate))return 2
  return candidate===title?1:0
}

export async function fromFolder(folder:string,song:Song,signal:AbortSignal){
  if(!await validFolder(folder)||signal.aborted)return []
  const picks:string[][]=[[],[],[]]
  let seen=0
  for await(const entry of await opendir(folder,{bufferSize:128})){
    if(signal.aborted||++seen>12000)break
    if(!entry.isFile()||entry.isSymbolicLink())continue
    const rank=matchName(entry.name,song)
    if(rank&&picks[rank].length<8)picks[rank].push(entry.name)
  }
  for(const name of [...picks[2],...picks[1]]){
    if(signal.aborted)break
    const raw=await readSongFile(join(folder,name)).catch(()=>undefined)
    if(!raw)continue
    const artist=raw.match(/^\s*\[ar:([^\]\r\n]{1,180})\]/im)?.[1].trim()
    if(artist&&song.artist&&norm(artist)!==norm(song.artist))continue
    const title=raw.match(/^\s*\[ti:([^\]\r\n]{1,180})\]/im)?.[1].trim()
    if(title&&norm(title)!==norm(song.title))continue
    const lines=parseLrc(raw)
    if(lines.length)return lines
  }
  return []
}
