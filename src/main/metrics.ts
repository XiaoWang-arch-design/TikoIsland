import {cpus,freemem,totalmem,uptime} from "node:os"
function read(){
  let idle=0,all=0
  for(const c of cpus()){
    const t=c.times
    idle+=t.idle
    all+=t.idle+t.irq+t.nice+t.sys+t.user
  }
  return {idle,all}
}
let prev=read()
export function metrics(){
  const next=read()
  const cpu=next.all>prev.all?Math.round((1-(next.idle-prev.idle)/(next.all-prev.all))*100):0
  prev=next
  const total=totalmem()
  return {cpu:Math.max(0,Math.min(100,cpu)),ram:Math.round((1-freemem()/total)*100),total,uptime:uptime()}
}
