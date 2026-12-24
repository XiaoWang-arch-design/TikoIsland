import {build,Platform,Arch} from "electron-builder"
import {existsSync,readFileSync,writeFileSync,statSync,mkdirSync} from "node:fs"
import {join,basename} from "node:path"
import {createHash} from "node:crypto"
import {execFileSync} from "node:child_process"
import {createRequire} from "node:module"
const require=createRequire(import.meta.url)
const pkg=require("../package.json")
// Resolve the locked runtime on clean installs before pointing builder at its directory.
require("electron")
if(process.platform!=="win32"||process.arch!=="x64")throw Error("Build on Windows x64")
const dirOnly=process.argv.includes("--dir")
const dir="release"
const bin="native/target/release/tiko-surface.exe"
if(!existsSync(bin))throw Error("Build the native adapter first")
const exe=basename("Tiko-Island-"+pkg.version+"-win-x64.exe")
const license=readFileSync("LICENSE","utf8")
const cargo=JSON.parse(execFileSync("cargo",["metadata","--locked","--manifest-path","native/Cargo.toml","--format-version","1"],{encoding:"utf8",windowsHide:true}))
const licenses=new Map()
for(const p of cargo.packages){
  if(!p.source)continue
  const path=join(p.manifest_path,"..")
  const names=require("node:fs").readdirSync(path).filter(n=>/^license-(mit|unicode)$/i.test(n))
  if(!names.length)throw Error("Check notices for "+p.name)
  for(const file of names){
    const body=readFileSync(join(path,file),"utf8").trim()
    if(!licenses.has(body))licenses.set(body,[])
    licenses.get(body).push(p.name+" "+p.version)
  }
}
mkdirSync("build",{recursive:true})
writeFileSync("build/third-party.txt",["RUST COMPONENTS",...[...licenses.entries()].map(([body,p])=>p.join(", ")+"\n\n"+body),
  "LUCIDE\n\n"+readFileSync("node_modules/lucide/LICENSE","utf8"),
  "Implementation references\n\n"+readFileSync("docs/REFERENCES.md","utf8"),
  readFileSync("docs/licenses/clawd.md","utf8"),readFileSync("docs/licenses/lobe-icons.txt","utf8"),
  readFileSync("docs/licenses/agent-island.txt","utf8"),readFileSync("docs/licenses/dynamic-island-for-windows.txt","utf8")].join("\n\n---\n\n"))
writeFileSync("build/notice.txt",license)
process.env.CSC_IDENTITY_AUTO_DISCOVERY="false"
const result=await build({
  publish:"never",
  targets:Platform.WINDOWS.createTarget([dirOnly?"dir":"portable"],Arch.x64),
  config:{
    appId:"com.tiko.island",productName:"Tiko Island",
    asar:true, npmRebuild:false,buildDependenciesFromSource:false,
    electronDist:"node_modules/electron/dist",
    electronVersion:pkg.devDependencies.electron,
    directories:{output:dir,buildResources:"assets"},
    files:["build/main.cjs","build/preload.cjs","build/agents.cjs","build/island.js","build/island.css",
      "build/index.html","assets/island.ico","assets/island.png","assets/brands/*.svg","assets/brands/*.png","assets/clawd/*.gif","package.json","LICENSE"],
    extraResources:[
      {from:bin,to:"native/tiko-surface.exe"},
      {from:"build/third-party.txt",to:"licenses/components.txt"},
      {from:"build/notice.txt",to:"licenses/Tiko-Island.txt"},
      {from:"docs/助手接入.txt",to:"guides/助手接入.txt"},
      {from:"docs/AGENTS-GUIDE.md",to:"guides/AGENTS-GUIDE.md"},
      {from:"tools/status.ps1",to:"guides/status.ps1"}
    ],
    electronFuses:{runAsNode:false,enableNodeOptionsEnvironmentVariable:false,
      enableNodeCliInspectArguments:false,enableEmbeddedAsarIntegrityValidation:true,onlyLoadAppFromAsar:true},
    win:{icon:"assets/island.ico",signExecutable:false},
    portable:{artifactName:exe,requestExecutionLevel:"user"},
    compression:"normal",
    publish:null
  }
})
const nativeOut=join(dir,"win-unpacked","resources","native","tiko-surface.exe")
const hash=f=>createHash("sha256").update(readFileSync(f)).digest("hex")
if(hash(nativeOut)!==hash(bin))throw Error("Native payload mismatch")
if(!dirOnly){
  const file=join(dir,exe)
  const digest=hash(file)
  writeFileSync(join(dir,"SHA256SUMS.txt"),digest+"  "+exe+"\n")
  console.log("Portable",exe,statSync(file).size,"bytes",digest)
}
console.log("Local output",result)
