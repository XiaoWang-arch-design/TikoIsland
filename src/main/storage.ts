import {safeStorage} from "electron"
import {existsSync, lstatSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync} from "node:fs"
import {join} from "node:path"
import {defaults,parsePrefs,type Clip,type Prefs} from "../shared/model"
export class Storage {
  constructor(private root:string) {mkdirSync(root,{recursive:true})}
  private read(name:string,limit:number) {
    try{
      const file=join(this.root,name)
      const s=lstatSync(file)
      if(s.isFile()&&s.size<=limit&&!s.isSymbolicLink())return readFileSync(file)
    }catch{}
  }
  private save(name:string,value:Buffer|string) {
    const file=join(this.root,name)
    const temp=file+"."+process.pid+"."+Date.now()+".tmp"
    try{
      writeFileSync(temp,value,{flag:"wx",mode:0o600})
      renameSync(temp,file)
      return true
    }catch{
      try{unlinkSync(temp)}catch{}
      return false
    }
  }
  readPrefs() {
    try{return parsePrefs(JSON.parse(this.read("settings.json",8192)?.toString()||"{}"))}
    catch{return {...defaults}}
  }
  savePrefs(p:Prefs){return this.save("settings.json",JSON.stringify(p,null,2))}
  readClips(){
    const encrypted=this.read("clips.bin",12*1024*1024)
    if(!encrypted)return existsSync(join(this.root,"clips.bin"))?null:[]
    if(!safeStorage.isEncryptionAvailable())return null
    try{
      const raw=JSON.parse(safeStorage.decryptString(encrypted))
      return Array.isArray(raw)?raw:null
    }catch{return null}
  }
  saveClips(items:Clip[]) {
    try{
      if(!safeStorage.isEncryptionAvailable())return false
      return this.save("clips.bin",safeStorage.encryptString(JSON.stringify(items)))
    }catch{return false}
  }
  purgeClips(){
    const file=join(this.root,"clips.bin")
    try{if (existsSync(file))unlinkSync(file);return true}catch{return false}
  }
  readLyricCache():unknown{
    try{
      const data=this.read("lyrics-cache.bin",4*1024*1024)
      if(data&&safeStorage.isEncryptionAvailable())return JSON.parse(safeStorage.decryptString(data))
    }catch{}
    return []
  }
  saveLyricCache(raw:string){
    try{
      if(!safeStorage.isEncryptionAvailable())return false
      return this.save("lyrics-cache.bin",safeStorage.encryptString(raw))
    }catch{return false}
  }
  purgeLyricCache(){
    const file=join(this.root,"lyrics-cache.bin")
    try{if(existsSync(file))unlinkSync(file);return true}catch{return false}
  }
  readFolder(){
    const path=this.read("lyric-folder.txt",4096)?.toString()
    return path&&path.length<=1024?path:""
  }
  saveFolder(location:string){return this.save("lyric-folder.txt",location)}
  readLrc():Map<string,string>{
    const map=new Map<string,string>()
    try{
      const pairs=JSON.parse(this.read("local-lyrics.json",8*1024*1024)?.toString()||"[]")
      if(Array.isArray(pairs))for(const p of pairs.slice(-120)) {
        if(Array.isArray(p) && typeof p[0]==="string" && typeof p[1]==="string" &&
           p[0].length<=1200 && p[1].length<=524288)map.set(p[0],p[1])
      }
    }catch{}
    return map
  }
  saveLrc(items:Map<string,string>){
    const raw=JSON.stringify([...items])
    if (items.size>120 || Buffer.byteLength(raw)>8*1024*1024)return false
    return this.save("local-lyrics.json",raw)
  }
}
