import {defaultPet,indicators,petGroups,petStates,type PetMove,type PetState,type Prefs} from "../shared/model"
import {button as b,icon} from "./icons"

export const stateName:Record<PetState,string>={working:"工作中",thinking:"思考",waiting:"等待",done:"完成",error:"出错",idle:"空闲"}
// Native-resolution animations. Attribution and upstream filenames in docs/licenses/clawd.md.
export const clips:Record<PetMove,readonly [string,string]>={
  laptop:["laptop","笔记本"],type:["desk_typing","书桌打字"],spin:["coffee_code","咖啡编程"],
  wrench:["wrench","拧齿轮"],alarm:["keyboard_smash","砸键盘"],bubble:["bubbles","吹泡泡"],
  desk:["desk_think","书桌思考"],duck:["rubber_duck","小黄鸭"],idea:["idea","灵光一闪"],think:["thinking","沉思"],
  sand:["hourglass","沙漏等待"],tap:["tapping","敲桌子"],look:["confused","疑惑"],
  microwave:["microwave","等微波炉"],please:["pretty_please","拜托啦"],
  jump:["happy_skip","蹦蹦跳跳"],victory:["victory","胜利之舞"],like:["thumbs_up","点赞"],ship:["ship_it","打包发货"],stamp:["lgtm","盖章通过"],
  dizzy:["dizzy","晕头转向"],fire:["this_is_fine","着火了"],facepalm:["facepalm","捂脸"],sob:["sob","嚎啕大哭"],panic:["panic","慌张"],
  nap:["doze","看书打盹"],coffee:["coffee","喝咖啡"],tea:["tea","喝茶"],music:["vibe","听音乐"]
}
export function sprite(move:PetMove){
  return `<img class="pixel-pet pet-${move}" src="../assets/clawd/${clips[move][0]}.gif" alt="" aria-hidden="true" draggable="false">`
}
function option(action:string,label:string,body:string,style:string,selected:boolean){
  return b(action,label,body,style+(selected?" chosen":"")).replace("<button",`<button aria-pressed="${selected}"`)
}
export function petEditor(p:Prefs,state:PetState,reduced:boolean){
  const selected=p.pet[state], idle=state==="idle"
  const enabled=idle?p.idle==="pixel":p.indicator==="pixel"
  const moves=petGroups[state]
  return `<header class="pet-head">
    ${b("pet-back","返回胶囊设置",icon("ChevronLeft",16)+"胶囊","pet-back")}
    <h2>像素表情</h2>
    ${b("pet-reset","恢复当前状态的默认动作",icon("RotateCcw",14)+"还原","pet-back",selected===defaultPet[state])}
  </header>
  <div class="setting-tabs pet-styles" role="group" aria-label="工作指示器">${indicators.map((name,n)=>{
    const label=["Clawd","水母","音浪","颜文字","圆点"][n]
    return option("pref-indicator-"+n,"工作时显示"+label,label,"",p.indicator===name)
  }).join("")}</div>
  <div class="setting-tabs pet-states" role="group" aria-label="助手状态">${petStates.map(k=>option("pose-"+k,stateName[k],stateName[k],"",k===state)).join("")}</div>
  <div class="pet-grid" role="group" aria-label="${stateName[state]}动作" style="--poses:${moves.length}">${moves.map(move=>
    option("move-"+move,clips[move][1],sprite(move)+`<span>${clips[move][1]}</span>`,"pet-pick",move===selected)).join("")}</div>
  <div class="pet-stage">
    ${sprite(selected)}
    <div><b>${stateName[state]} · ${clips[selected][1]}</b><p>${reduced?"减少动态已开启，显示静态画面":enabled?"已应用到"+(idle?"空闲":"助手")+"胶囊":idle?"空闲时使用其他样式":"工作时使用其他样式"}</p></div>
    ${enabled?icon("CircleCheck",20):b("pet-use",idle?"空闲时显示像素表情":"工作时显示像素表情","启用表情","pet-enable")}
  </div>
  <footer class="pet-help"><span>Clawd 400 · 风花叶 · CC BY 4.0</span>${b("pet-back","完成","完成","pet-finish")}</footer>`
}
