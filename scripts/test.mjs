import {build} from "esbuild"
import {spawnSync} from "node:child_process"
import {mkdirSync} from "node:fs"
mkdirSync("local",{recursive:true})
await build({bundle:true,entryPoints:["test/specs.ts"],outfile:"local/specs.cjs",
  platform:"node",target:"node22",format:"cjs",external:["electron"]})
const result=spawnSync(process.execPath,["--test","local/specs.cjs"],{windowsHide:true,stdio:"inherit"})
if(result.status!==0)process.exit(result.status||1)
