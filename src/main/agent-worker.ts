import {parentPort,workerData} from "node:worker_threads"
import {agentIds,type Activity} from "../shared/model"
import {AgentReader} from "./agents"

const reader=new AgentReader(undefined,undefined,undefined,undefined,workerData?.titles===true)
let inFlight=false,queued=false,fullScan=false
let lastScan=0,pending:NodeJS.Timeout|undefined
const latest=new Map<string,Activity>()
function update(all=false){
  fullScan||=all
  if(inFlight){queued=true;return}
  if(!pending)pending=setTimeout(()=>{pending=undefined;void scan()},Math.max(80,700+lastScan-Date.now()))
}
async function scan(){
  if(inFlight){queued=true;return}
  inFlight=true
  lastScan=Date.now()
  const sources=fullScan||!latest.size?agentIds:["codex"] as const
  fullScan=false
  try {
    // Newly written Codex events should not reopen five unrelated data sources.
    reader.watchCodex(()=>update())
    await Promise.all(sources.map(async id=>{
      try{latest.set(id,await reader.scan(id))}
      catch{latest.set(id,{id,phase:"idle",at:0,count:0})}
    }))
    parentPort?.postMessage(agentIds.map(id=>latest.get(id)!))
  }finally {
    inFlight=false
    if(queued){queued=false;update()}
  }
}
parentPort?.on("message",message=>{if(message==="scan")update(true)})
