import {fromFolder,readSongFile,validFolder} from "./library"
import {clamp,noLyrics,trackKey,type Lyrics,type LyricMode,type Song} from "../shared/model"
import {parseLrc} from "../shared/lyrics"
import type {Storage} from "./storage"

import {canQuery,lookup} from "./lyric-providers"
import {LyricCache} from "./lyric-cache"

export class LyricStore {
  private cache:LyricCache
  private cacheVersion=0
  private duration=0
  private mode:LyricMode="off"
  private local:Map<string,string>|null=null
  private track=""
  private revision=0
  private request?:AbortController
  private offsets=new Map<string,number>()
  private folder:string
  private activeFile=""
  value=noLyrics()
  constructor(private storage:Storage,private changed:(value:Lyrics)=>void,private tell:(msg:string)=>void){
    this.cache=new LyricCache(storage)
    this.folder=storage.readFolder?.()||""
  }
  get hasFolder(){return !!this.folder}
  async setFolder(location:string) {
    if(location&&!await validFolder(location)){this.tell("请使用本地歌词文件夹");return false}
    if(!this.storage.saveFolder(location)){this.tell("无法保存歌词目录设置");return false}
    this.folder=location
    this.tell(location?"已连接本地歌词文件夹":"已取消关联，原文件保留")
    return true
  }
  private localKey(song:Song){
    const key=trackKey(song)
    if(!this.local||this.local.has(key)||!song.artist.trim())return key
    // Some players omit the album. Reuse only a single unambiguous match.
    const [title,artist,album]=key.split("\u001f")
    const matches=[...this.local.keys()].filter(candidate=>{
      const [t,a,b]=candidate.split("\u001f")
      return t===title&&a===artist&&(!album||!b)
    })
    return matches.length===1?matches[0]:key
  }
  private update(value:Lyrics){
    this.value=value
    this.changed(value)
  }
  stop(){
    this.revision++
    this.request?.abort()
    this.request=undefined
    this.track=""
    this.update(noLyrics())
  }
  clearCache(){
    this.cacheVersion++
    this.tell(this.cache.clear()?"已清空联网歌词缓存":"无法清除磁盘缓存")
    if(this.value.cached)this.update({...this.value,cached:false})
  }
  async sync(song:Song|null,mode:LyricMode,force=false){
    if (!song || !song.title) {
      if(this.track) this.stop()
      return
    }
    const key=trackKey(song)
    const corrected=song.duration>0&&(!this.duration||Math.abs(this.duration-song.duration)>5000)
    if(key===this.track&&mode===this.mode&&!corrected&&!force)return
    this.duration=song.duration
    this.mode=mode
    const cacheVersion=this.cacheVersion
    this.request?.abort()
    const rev=++this.revision
    this.track=key
    const shift=this.offsets.get(key)||0
    this.local??=this.storage.readLrc()
    this.activeFile=this.localKey(song)
    const file=this.local.get(this.activeFile)
    if(file) {
      this.update({lines:parseLrc(file),shift,source:"file"})
      return
    }
    const c=new AbortController()
    this.request=c
    if(this.folder){
      this.update({lines:[],shift,source:"loading"})
      const lines=await fromFolder(this.folder,song,c.signal).catch(()=>[])
      if(rev!==this.revision)return
      if(lines.length){this.update({lines,shift,source:"library"});return}
    }
    if(mode==="off"){this.update(noLyrics());return}
    if(!canQuery(song)){this.update({lines:[],shift,source:"incomplete"});return}
    if(mode==="auto"&&!force){
      const cached=this.cache.get(song)
      if(cached){this.update({...cached,shift,source:"online",cached:true});return}
    }
    this.update({lines:[],shift,source:"loading"})
    try{
      const match=await lookup(song,mode,c.signal)
      if(rev!==this.revision)return
      if(!match){this.update({lines:[],shift,source:"missing"});return}
      if(mode==="auto"&&cacheVersion===this.cacheVersion)this.cache.put(song,match)
      this.update({...match,shift,source:"online"})
    }catch{
      if(rev===this.revision)this.update({lines:[],shift,source:"error"})
    }
  }
  async loadFile(filename:string,expected:Song) {
    const key=trackKey(expected)
    try{
      const raw=await readSongFile(filename)
      if(raw===undefined){this.tell("请选择不超过 512 KB 的 LRC 文件");return}
      const lines=parseLrc(raw)
      if(!lines.length){this.tell("没有找到可同步的时间标签");return}
      if(key!==this.track){this.tell("歌曲已经切换，请重新导入");return}
      this.request?.abort()
      this.revision++
      const next=new Map(this.local)
      next.set(key,raw)
      this.activeFile=key
      const saved=this.storage.saveLrc(next)
      if (saved)this.local=next
      this.offsets.delete(key)
      this.update({lines,shift:0,source:"file"})
      this.tell(saved?"已为本曲保存歌词":"存储空间不足，歌词仅本次生效")
    }catch{this.tell("读取失败，请检查文件格式")}
  }
  forget(song:Song){
    if(trackKey(song)!==this.track)return
    if(this.local?.has(this.activeFile)) {
      const next=new Map(this.local)
      next.delete(this.activeFile)
      if(!this.storage.saveLrc(next)) {this.tell("无法移除本地歌词");return}
      this.local=next
    }
    this.offsets.delete(this.track)
    this.update(noLyrics())
  }
  shift(delta:number) {
    const value=delta===0?0:clamp(this.value.shift+delta,-30_000,30_000)
    if(this.offsets.size>300)this.offsets.clear()
    this.offsets.set(this.track,value)
    this.update({...this.value,shift:value})
  }
}
