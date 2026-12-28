import {test} from "node:test"
import assert from "node:assert/strict"
import {defaults,noLyrics,parsePrefs,type State,type Geometry} from "../src/shared/model"
import {rimBounds} from "../src/renderer/rim"
import {view,type Ui} from "../src/renderer/ui"
import {preset} from "../src/shared/timer"

test("Low memory is the default and a stored WebGL choice survives a restart",()=>{
  assert.equal(defaults.lowMemory,true)
  for(const value of [undefined,"false",0,null,{}]){
    const parsed=parsePrefs({lowMemory:value,mode:"jade",music:false})
    assert.equal(parsed.lowMemory,true)
    assert.equal(parsed.mode,"jade")
    assert.equal(parsed.music,false)
  }
  const prefs=parsePrefs({lowMemory:false,mode:"glass",compact:true})
  assert.equal(parsePrefs(JSON.parse(JSON.stringify(prefs))).lowMemory,false)
  assert.equal(prefs.compact,true)
})

test("The rendering preference distinguishes a pending switch from a compatibility launch",()=>{
  const state:State={prefs:{...defaults},renderMode:"light",version:"0.1.1",focus:preset(25),
    agents:[],song:null,pausedAt:0,native:true,glass:true,solid:false,reduce:false,mediaError:false,
    library:false,clips:0,screens:[],metrics:{cpu:0,ram:0,uptime:0,total:0}}
  const ui:Ui={state,settings:1,page:"settings",now:Date.now(),agentSources:false,clips:[],search:"",
    art:"",lyrics:noLyrics(),expandedLyrics:false,reduced:false,pinned:false,confirm:false,week:0}
  assert.match(view(ui),/data-act="toggle-lowMemory" role="switch" aria-checked="true"/)
  state.prefs.lowMemory=false
  assert.match(view(ui),/重启汐岛后恢复 WebGL/)
  state.renderMode="webgl"
  assert.doesNotMatch(view(ui),/重启汐岛后恢复 WebGL/)
  state.prefs.lowMemory=true
  assert.match(view(ui),/重启汐岛后启用/)
  state.renderMode="basic"
  assert.match(view(ui),/data-act="toggle-lowMemory"[^>]*disabled/)
})

test("Settled rims cover the complete island with a one-pixel bleed and shrink after each transition",()=>{
  for(const ratio of [1,1.25,1.5,1.75,2,2.5]){
    const width=Math.ceil(494*ratio),height=Math.ceil(478*ratio)
    for(const [w,h] of [[162,46],[98,13],[438,458],[452,52],[438,265]]){
      for(const x of [12,(494-w)*.5,494-w-12]){
        const frame:Geometry={x:x+.1,y:7.75,w,h,r:Math.min(h*.5,32)}
        const cropped=rimBounds(frame,ratio,494,478,false)
        assert.equal(cropped.x,Math.floor(frame.x*ratio)-1)
        assert.equal(cropped.y,Math.floor(frame.y*ratio)-1)
        assert.equal(cropped.x+cropped.width,Math.ceil((frame.x+w)*ratio)+1)
        assert.equal(cropped.y+cropped.height,Math.ceil((frame.y+h)*ratio)+1)
        assert.deepEqual(rimBounds(frame,ratio,494,478,true),{x:0,y:0,width,height})
        if(h<=52)assert(cropped.width*cropped.height<width*height*.12)
      }
    }
    assert.deepEqual(rimBounds({x:0,y:0,w:494,h:478,r:15},ratio,494,478,false),
      {x:0,y:0,width,height})
  }
})
