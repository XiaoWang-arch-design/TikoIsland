import {createHash} from "node:crypto"
import {lyricProviders,trackKey,type Line,type Song} from "../shared/model"
import type {OnlineLyrics} from "./lyric-providers"
import type {Storage} from "./storage"

interface Entry extends OnlineLyrics {key:string; saved:number}
const ttl=7*24*60*60*1000
const keyOf=(song:Song)=>createHash("sha256").update(trackKey(song)+"\u001f"+Math.round(song.duration/1000)).digest("hex")
function valid(item:Entry,now:number){
  return !!item&&typeof item.key==="string"&&/^[a-f0-9]{64}$/.test(item.key)&&
    typeof item.provider==="string"&&Object.hasOwn(lyricProviders,item.provider)&&
    Number.isSafeInteger(item.saved)&&item.saved<=now&&now-item.saved<ttl&&
    Array.isArray(item.lines)&&item.lines.length>0&&item.lines.length<=4000&&
    item.lines.every((l:Line,i:number)=>l&&Number.isSafeInteger(l.ms)&&l.ms>=0&&
      (!i||l.ms>item.lines[i-1].ms)&&typeof l.value==="string"&&l.value.length>0&&l.value.length<=220)
}
export class LyricCache{
  private entries?:Entry[]
  constructor(private storage:Storage){}
  private active(now:number){
    if(!this.entries){
      const raw=this.storage.readLyricCache?.()
      this.entries=Array.isArray(raw)?raw.slice(-80):[]
    }
    const count=this.entries.length
    this.entries=this.entries.filter(item=>valid(item,now))
    if(this.entries.length<count){
      if(this.entries.length)this.storage.saveLyricCache(JSON.stringify(this.entries))
      else this.storage.purgeLyricCache()
    }
    return this.entries
  }
  get(song:Song,now=Date.now()):OnlineLyrics|undefined{
    const key=keyOf(song)
    const entry=this.active(now).find(item=>item.key===key)
    if(entry)return {provider:entry.provider,lines:entry.lines}
  }
  put(song:Song,value:OnlineLyrics,now=Date.now()){
    const item={key:keyOf(song),provider:value.provider,lines:value.lines,saved:now}
    if(!valid(item,now)||Buffer.byteLength(JSON.stringify(item))>256*1024)return
    const next=this.active(now).filter(old=>old.key!==item.key).slice(-79)
    next.push(item)
    let size=2
    for(let i=next.length-1;i>=0;i--){
      size+=Buffer.byteLength(JSON.stringify(next[i]))+1
      if(size>1536*1024){next.splice(0,i+1);break}
    }
    this.entries=next
    this.storage.saveLyricCache?.(JSON.stringify(next))
  }
  clear(){
    this.entries=[]
    return this.storage.purgeLyricCache()
  }
}
