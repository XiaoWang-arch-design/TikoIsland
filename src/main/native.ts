import {spawn,type ChildProcessWithoutNullStreams} from "node:child_process"
import {join} from "node:path"
import {app,nativeImage,type BrowserWindow} from "electron"
import {createInterface} from "node:readline"
import {clamp,type Geometry,type Song} from "../shared/model"

export function nativePath(){
  return app.isPackaged?join(process.resourcesPath,"native","tiko-surface.exe"):
    join(app.getAppPath(),"native","target","release","tiko-surface.exe")
}

function songValue(v:any):Song|null {
  if(!v || typeof v!=="object" || ![v.duration,v.position,v.rate,v.id,v.at].every(Number.isFinite) ||
     ![v.title,v.artist,v.source,v.album].every(s=>typeof s==="string"&&s.length<=360))return null
  const duration=clamp(v.duration,0,360_000_000)
  return {
    title:v.title,artist:v.artist,source:v.source,album:v.album,estimated:false,
    playing:!!v.playing, at:v.at, position:clamp(v.position,0,duration), duration,
    rate:clamp(v.rate,0.01,8),id:v.id,canPrev:!!v.canPrev,canSeek:!!v.canSeek,
    canToggle:!!v.canToggle,canNext:!!v.canNext
  }
}

export function safeImage(data:string){
  if(typeof data!=="string" || data.length>2_100_000 || !/^data:image\/(png|jpeg);base64,/.test(data))return ""
  const bytes=Buffer.from(data.slice(data.indexOf(",")+1),"base64")
  if(!smallImage(bytes)) return ""
  try{
    const img=nativeImage.createFromBuffer(bytes)
    const {width,height}=img.getSize()
    if(!width||!height||Math.max(width,height)>4096)return ""
    return img.resize(width>height?{width:256}:{height:256}).toDataURL()
  }catch{return ""}
}
function smallImage(b:Buffer) {
  const ok=(w:number,h:number)=>w>0&&h>0&&w<=4096&&h<=4096&&w*h<=12_000_000
  if (b.length<24)return false
  if(b.readUInt32BE(0)===0x89504e47&&b.readUInt32BE(4)===0x0d0a1a0a)return ok(b.readUInt32BE(16),b.readUInt32BE(20))
  if(b.readUInt16BE(0)!==0xffd8)return false
  for(let i=2;i+9<b.length && b[i]===255;) {
    const k=b[i+1]
    if(k===255){i++;continue}
    const l=b.readUInt16BE(i+2)
    if(l<2||i+2+l>b.length)return false
    if(k>=192&&k<=195)return ok(b.readUInt16BE(i+7),b.readUInt16BE(i+5))
    i+=2+l
  }
  return false
}

export type Events={
  ready:(yes:boolean)=>void
  glass:(active:boolean)=>void
  screen:(full:boolean)=>void
  media:(s:Song|null,error:boolean)=>void
  cover:(id:number,image:string)=>void
  text:(s:string)=>void
  error:()=>void
}
export class Native {
  private child?:ChildProcessWithoutNullStreams
  private mediaGen=0
  private clipGen=0
  private current=false
  private watching=false
  private online=false
  private lastFrame=""
  private pendingFrame?:string
  private blocked=false
  private stopped=false
  private retry=0
  private reboot?:NodeJS.Timeout
  private heartbeat?:NodeJS.Timeout
  private lastScreen=0
  private lastReply=0
  private checkScreen=false
  constructor(private win:BrowserWindow, private events:Events){}
  start(){
    if(this.stopped||this.child||this.win.isDestroyed())return
    clearTimeout(this.reboot)
    const hwnd=this.win.getNativeWindowHandle().readBigUInt64LE().toString()
    const cp=spawn(nativePath(),[hwnd,String(process.pid)],{windowsHide:true,stdio:"pipe"})
    this.child=cp
    this.lastReply=Date.now()
    this.lastFrame=""
    this.blocked=false
    this.pendingFrame=undefined
    const lines=createInterface({input:cp.stdout,crlfDelay:Infinity})
    const disconnect=()=>{
      if(this.child!==cp)return
      this.child=undefined
      this.online=false
      clearInterval(this.heartbeat)
      lines.close()
      if(!cp.killed)cp.kill()
      if(this.stopped)return
      this.events.ready(false)
      if(this.retry++<3)this.reboot=setTimeout(()=>this.start(),2000*this.retry)
    }
    cp.on("error",disconnect).on("exit",disconnect)
    cp.stdin.on("error",disconnect)
    cp.stderr.resume()
    cp.stdin.on("drain",()=>{
      if(this.child!==cp)return
      this.blocked=false
      if(this.pendingFrame) {
        const data=this.pendingFrame
        this.pendingFrame=undefined
        this.blocked=!cp.stdin.write(data)
      }
    })
    lines.on("line",s=>{
      if(s.length>2_200_000||this.child!==cp)return
      let msg
      try{msg=JSON.parse(s)}catch{return}
      if (!msg || typeof msg!=="object")return
      this.lastReply=Date.now()
      switch(msg.type) {
        case "ready":
          this.online=true
          this.transmit({type:"media",enabled:this.current,generation:++this.mediaGen})
          this.transmit({type:"clipboard",enabled:this.watching,generation:++this.clipGen})
          this.events.ready(true)
          break
        case "glass":this.events.glass(msg.active===true);break
        case "screen":if(this.checkScreen)this.events.screen(msg.full===true);break
        case "text":if(this.watching&&msg.generation===this.clipGen&&typeof msg.value==="string")this.events.text(msg.value);break
        case "cover":if(this.current&&msg.generation===this.mediaGen)this.events.cover(msg.id,safeImage(msg.image));break
        case "media":if(this.current&&msg.generation===this.mediaGen)this.events.media(songValue(msg.song),!!msg.error);break
        case "result":if(this.current&&msg.generation===this.mediaGen&&!msg.ok)this.events.error();break
      }
    })
    this.heartbeat=setInterval(()=>{
      const now=Date.now()
      if(!this.online && now-this.lastReply>9000){disconnect();return}
      if(this.watching)this.transmit({type:"checkText"})
      if(now-this.lastScreen>=(this.checkScreen?580:9500)){
        this.lastScreen=now
        this.transmit({type:this.checkScreen?"screen":"ping"})
      }
      if(now-this.lastReply>30_000)disconnect()
    },310)
  }
  private transmit(obj:object){
    if(!this.online||!this.child || this.child.stdin.destroyed)return
    const line=JSON.stringify(obj)+"\n"
    if(this.blocked&&"type" in obj&&obj.type==="draw"){this.pendingFrame=line;return}
    this.blocked=!this.child.stdin.write(line)
  }
  configure(music:boolean,clips:boolean,screen:boolean) {
    if(this.current!==music) {
      this.current=music
      this.transmit({type:"media",enabled:music,generation:++this.mediaGen})
    }
    if(this.watching!==clips) {
      this.watching=clips
      this.transmit({type:"clipboard",enabled:clips,generation:++this.clipGen})
    }
    this.checkScreen=screen
  }
  play(action:string,id:number,ms:number){
    if(!this.current||!this.online)return
    this.transmit({type:"command",action,id,ms,generation:this.mediaGen})
  }
  refresh(){if(this.current)this.transmit({type:"refresh"})}
  draw(g:Geometry,scale:number,sigma:number,force=false) {
    if(!this.online)return
    const frame={x:Math.round(g.x*scale),y:Math.round(g.y*scale),w:Math.round(g.w*scale),
      h:Math.round(g.h*scale),radius:Math.round(g.r*scale),sigma}
    const key=JSON.stringify(frame)
    if(!force&&key===this.lastFrame)return
    this.lastFrame=key
    this.transmit({type:"draw",frame})
  }
  reconnect(){
    this.retry=0
    if(this.child)this.child.kill()
    else this.start()
  }
  stop(){
    this.stopped=true
    clearTimeout(this.reboot)
    clearInterval(this.heartbeat)
    const child=this.child
    if(child){
      child.stdin.end('{"type":"quit"}\n')
      setTimeout(()=>{if(child.exitCode===null&&!child.killed)child.kill()},700).unref()
    }
  }
}
