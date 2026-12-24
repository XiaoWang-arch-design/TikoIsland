import type {AgentAction,AgentId,AgentPhase,AgentTask} from "../shared/model"
import {live} from "../shared/tasks"

const hooks:Record<string,AgentPhase>={
  UserPromptSubmit:"working",PreToolUse:"working",PostToolUse:"working",PermissionRequest:"waiting",
  Stop:"done",Interrupt:"stopped",SessionEnd:"idle",StopFailure:"error"
}
const codexEvents:Record<string,AgentPhase>={
  task_started:"working",turn_started:"working",user_message:"working",exec_command_begin:"working",exec_command_end:"working",
  mcp_tool_call_begin:"working",mcp_tool_call_end:"working",turn_complete:"done",task_complete:"done",
  turn_aborted:"stopped",error:"error",turn_failed:"error",request_user_input:"waiting",
  permission_request:"waiting",permission_response:"working",user_input_answer:"working",agent_message:"working",
  agent_reasoning:"working",reasoning:"working",patch_apply_begin:"working",patch_apply_end:"working",
  web_search_begin:"working",web_search_end:"working",turn_cancelled:"stopped"
}
function pickAction(name:unknown):AgentAction{
  const n=typeof name==="string"?name.toLowerCase():""
  if(/request_user_input|askuserquestion|ask_user_question|exitplanmode/.test(n))return "input"
  if(/approval|requestpermission|permission_request|request_permissions/.test(n))return "approval"
  if(/apply_patch|patch_apply|edit|write_file|multiedit|^write$/.test(n))return "edit"
  if(/search|grep|glob|web[._]+run|fetch|find/.test(n))return "search"
  if(/exec|command|shell|bash|terminal|write_stdin/.test(n))return "command"
  if(/spawn_agent|subagent|wait_agent|^task$|^agent$/.test(n))return "delegate"
  if(/read|list_files|view_image/.test(n))return "read"
  return "tool"
}
type Signal={phase:AgentPhase,action?:AgentAction,begin?:boolean}
function tool(name:unknown):Signal{
  const action=pickAction(name)
  return {action,phase:action==="approval"||action==="input"?"waiting":"working"}
}
// Only categorical labels cross the worker boundary. Arguments, paths, tool
// output, messages and reasoning text are never used as display values.
function category(id:AgentId,r:any):Signal|undefined{
  if(!r||typeof r!=="object"||r.isSidechain||r.entrypoint==="t3-code")return
  const hook=r.hook_event_name??r.hookEventName
  if(typeof hook==="string"&&Object.hasOwn(hooks,hook)){
    const phase=hooks[hook]
    return {phase,begin:hook==="UserPromptSubmit",action:phase==="waiting"?"approval":
      hook==="PreToolUse"?"tool":phase==="working"?"thinking":undefined}
  }
  if(id==="claude"){
    if(r.type==="assistant"){
      if(r.isApiErrorMessage)return {phase:"error"}
      if(r.message?.stop_reason==="end_turn")return {phase:"done"}
      const content=r.message?.content
      if(Array.isArray(content)){
        const call=content.findLast(t=>t?.type==="tool_use")
        if(call)return tool(call.name)
        if(content.at(-1)?.type==="thinking")return {phase:"working",action:"thinking"}
      }
      return {phase:"working",action:"writing"}
    }
    if(r.type==="user"){
      const result=Array.isArray(r.message?.content)&&r.message.content.some((t:any)=>t?.type==="tool_result")
      return {phase:"working",begin:!result,action:"thinking"}
    }
    if(r.type==="progress")return {phase:"working",action:"tool"}
    if(r.type==="system"&&r.subtype==="turn_duration")return {phase:"done"}
    if(r.type==="system"&&r.subtype==="error")return {phase:"error"}
    if(r.type==="permission_request")return {phase:"waiting",action:"approval"}
    return
  }
  const p=r.payload,name=p?.type
  if(typeof name!=="string")return
  if(r.type==="event_msg"){
    if(name==="agent_message"&&p.phase==="final_answer")return {phase:"done"}
    if(name.endsWith("approval_request"))return {phase:"waiting",action:"approval"}
    if(!Object.hasOwn(codexEvents,name))return
    const phase=codexEvents[name]
    if(phase==="waiting")return {phase,action:name==="request_user_input"?"input":"approval"}
    if(phase!=="working")return {phase}
    if(name==="task_started"||name==="turn_started"||name==="user_message")return {phase,action:"thinking",begin:true}
    if(name.endsWith("_begin"))return tool(name)
    return {phase,action:name==="agent_message"?"writing":"thinking"}
  }
  if(r.type==="response_item"){
    if(name==="function_call"||name==="custom_tool_call")return tool(p.name)
    if(name==="web_search_call")return {phase:"working",action:"search"}
    if(name==="function_call_output"||name==="custom_tool_call_output"||name==="reasoning")
      return {phase:"working",action:"thinking"}
    if(name==="message"&&p.role==="assistant")
      return p.phase==="final_answer"?{phase:"done"}:{phase:"working",action:"writing"}
    if(name==="message"&&p.role==="user")return {phase:"working",action:"thinking",begin:true}
  }
}
function moment(timestamp:unknown,fallback:number){
  const time=typeof timestamp==="string"?Date.parse(timestamp):
    typeof timestamp==="number"?timestamp*(timestamp<1e11?1000:1):0
  return time>0&&Number.isFinite(time)?Math.min(time,fallback):fallback
}
export function taskFromTail(id:AgentId,text:string,fallback:number,previous?:AgentTask):AgentTask|undefined{
  let task:AgentTask|undefined
  let start=0
  let boundary=false
  let count=0
  const lines=text.split("\n")
  for(let i=lines.length-1;i>=0&&count<4000;i--,count++){
    const raw=lines[i]
    if(!raw.startsWith("{")||raw.length>320*1024)continue
    try{
      const r=JSON.parse(raw),signal=category(id,r)
      if(!signal)continue
      const at=moment(r.timestamp,fallback)
      if(task&&!live(signal)){
        // An assistant final, task_complete and a duration record can describe
        // the same end. Look through adjacent markers for its original start.
        if(task.phase==="done"&&signal.phase==="done"&&!start&&task.at-at<15_000)continue
        boundary=true
        break
      }
      if(!task){
        task={phase:signal.phase,at}
        if(signal.action)task.action=signal.action
        if(task.phase==="idle")return task
      }
      if(signal.begin){
        start=moment(r.payload?.started_at,at)
        if(id!=="codex"||!["user_message","message"].includes(r.payload?.type))break
      }
    }catch{ /* Ignore incomplete writes at the end of a live log. */ }
  }
  if(!task)return
  if(!start&&!boundary&&previous&&live(previous)&&previous.at<=task.at)
    start=previous.started||previous.at
  if(start>0)task.started=Math.min(start,task.at)
  return task
}
