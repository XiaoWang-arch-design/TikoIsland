import {contextBridge,ipcRenderer} from "electron"
import type {Bridge, Notice} from "../shared/model"
const bridge:Bridge={
  send:command=>ipcRenderer.send("tide:command",command),
  bounds:g=>ipcRenderer.send("tide:bounds",g),
  subscribe:fn=>{
    if(typeof fn!=="function")return
    ipcRenderer.removeAllListeners("tide:update")
    ipcRenderer.on("tide:update",(_event,notice:Notice)=>fn(notice))
    ipcRenderer.send("tide:ready")
  }
}
contextBridge.exposeInMainWorld("tiko",bridge)
