import {build} from "esbuild"
import {copyFileSync,mkdirSync} from "node:fs"
import "./icon.mjs"

mkdirSync("build",{recursive:true})
const node={bundle:true,platform:"node",format:"cjs",target:"node24",external:["electron"],legalComments:"inline"}
for(const [from,to] of [["main","main"],["preload","preload"],["agent-worker","agents"]]){
  await build({...node,entryPoints:["src/main/"+from+".ts"],outfile:"build/"+to+".cjs"})
}
await build({entryPoints:["src/renderer/island.ts","src/renderer/island.css"],bundle:true,platform:"browser",
  format:"iife",outdir:"build",minify:true,target:"chrome145",legalComments:"inline",charset:"utf8"})
copyFileSync("src/renderer/index.html","build/index.html")
console.log("Renderer, isolated preload, main and agent worker compiled")
