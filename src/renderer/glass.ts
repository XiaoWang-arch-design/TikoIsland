import type { Geometry,RenderMode } from "../shared/model"
import {paintRim,rimBounds} from "./rim"

// A procedural curved rim over Windows' host backdrop. This shader consumes
// only the window geometry, UI colour, pointer and a small synthetic light field.
const vertex=`#version 300 es
void main(){
  vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));
  gl_Position=vec4(p*2.-1.,0.,1.);
}`
const fragment=`#version 300 es
precision highp float;
uniform vec4 box;
uniform float radius;
uniform float strength;
uniform vec3 pigment;
uniform vec3 ray;
uniform vec2 viewport;
out vec4 color;

float sq(float x){return x*x;}
float beam(float x,float width){return exp(-sq(x/width));}
float studio(vec2 uv) {
  return .17+.65*beam(uv.x+.22*uv.y-.26,.16)+.50*beam(uv.x+.28*uv.y-1.04,.10)
    +.18*beam(uv.y-.64,.08)+.33*beam(uv.x-.68*uv.y-.51,.12);
}
void main() {
  vec2 pix=vec2(gl_FragCoord.x,viewport.x-gl_FragCoord.y)/viewport.y;
  vec2 size=box.zw;
  vec2 p=pix-box.xy-size*.5;
  vec2 q=abs(p)-size*.5+radius;
  float d=radius-(length(max(q,vec2(0.)))+min(max(q.x,q.y),0.));
  if(d<-.5){color=vec4(0.);return;}
  vec2 uv=p/size+.5;
  vec2 normal=sign(p)*normalize(max(q,vec2(0.0001)));
  vec2 light=normalize(vec2(-.56,-.82)+(ray.xy-box.xy-size*.5)/size*ray.z*.54);
  float l=dot(normal,light);
  float arc=pow(abs(l),5.);
  float edge=beam(d-1.,.68);
  float shoulder=beam(d-2.45,1.1);
  float width=min(12.,radius*.4);
  float slope=1.-smoothstep(0.,width,max(d,0.));
  float theta=asin(slope*.985);
  float refraction=tan(theta-asin(sin(theta)/1.46));
  vec2 bend=normal*refraction*width*3.6/size;
  vec3 dispersed=vec3(studio(uv-bend*.78),studio(uv-bend),studio(uv-bend*1.21));
  float ripple=beam(d-5.8-1.5*sin(7.*uv.x+3.*uv.y),2.3);
  float spec=edge*(.24+.60*arc)+shoulder*(.025+.20*arc);
  float caustic=ripple*(.07+.26*max(0.,-l)*max(0.,-l))*dispersed.g;
  vec2 distanceToLight=ray.xy-pix;
  float follow=ray.z*exp(-dot(distanceToLight,distanceToLight)/12500.);
  vec3 rim=clamp(mix(pigment,vec3(.91,.98,1.),.44)*(.75+dispersed*.50)
     +vec3(spec*.62)+vec3(.80,.87,1.)*follow*.33,0.,1.);
  float density=spec+caustic+slope*.038+follow*(.062+.55*edge);
  float a=smoothstep(-.4,.35,d)*min(.97,density)*strength;
  color=vec4(rim*a,a);
}`

export class Glass {
  private gl?:WebGL2RenderingContext
  private ctx?:CanvasRenderingContext2D
  private program?:WebGLProgram
  private uniforms=new Map<string,WebGLUniformLocation|null>()
  private size?:Geometry
  private pointer=[0,0,0]
  private target=[0,0,0]
  private rgb=[.4,.9,.87]
  private power=1
  private animation=0
  private last=0
  private allowed=true
  private moving=false
  private initialized=false
  constructor(private canvas:HTMLCanvasElement,private mode:RenderMode){
    if(mode==="basic"){this.fallback();return}
    if(mode==="webgl"){
      canvas.addEventListener("webglcontextlost",e=>{
        e.preventDefault()
        this.gl=undefined
        this.program=undefined
        this.uniforms.clear()
        this.fallback()
      })
      canvas.addEventListener("webglcontextrestored",()=>{this.initialized=false;this.paint()})
    }else{
      canvas.addEventListener("contextrestored",()=>this.paint())
    }
  }
  private fallback(){
    document.body.classList.add("css-light")
    this.canvas.hidden=true
    cancelAnimationFrame(this.animation)
    this.animation=0
  }
  private prepare(){
    this.initialized=true
    if(this.mode==="light"){
      this.ctx=this.canvas.getContext("2d",{alpha:true})??undefined
      if(!this.ctx)this.fallback()
      return
    }
    const g=this.canvas.getContext("webgl2",{alpha:true,premultipliedAlpha:true,antialias:false,
      depth:false,stencil:false,preserveDrawingBuffer:true,powerPreference:"low-power"})
    if(!g){this.fallback();return}
    try{
      const program=g.createProgram()!
      for(const [type,code] of [[g.VERTEX_SHADER,vertex],[g.FRAGMENT_SHADER,fragment]] as const) {
        const shader=g.createShader(type)!
        g.shaderSource(shader,code)
        g.compileShader(shader)
        if(!g.getShaderParameter(shader,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(shader)||"shader")
        g.attachShader(program,shader);g.deleteShader(shader)
      }
      g.linkProgram(program)
      if(!g.getProgramParameter(program,g.LINK_STATUS))throw Error("lens")
      g.useProgram(program)
      for(const key of ["box","radius","strength","pigment","ray","viewport"])this.uniforms.set(key,g.getUniformLocation(program,key))
      this.gl=g
      this.program=program
      document.body.classList.remove("css-light")
    }catch(e){console.warn("Glass fallback",e);this.fallback()}
  }
  material(accent:string,strength:number,allowed:boolean){
    this.rgb=[1,3,5].map(i=>parseInt(accent.slice(i,i+2),16)/255)
    this.power=strength
    this.allowed=allowed&&strength>0
    if(!this.allowed){this.pointer=this.target=[0,0,0];cancelAnimationFrame(this.animation);this.animation=0}
    this.paint()
  }
  box(g:Geometry,moving=false){this.size=g;this.moving=moving;this.paint()}
  follow(x:number,y:number,on:boolean){
    if(!this.allowed||(!this.gl&&!this.ctx))return
    if(!this.pointer[2]) this.pointer=[x,y,0]
    this.target=[x,y,on?1:0]
    if(!this.animation){this.last=performance.now();this.animation=requestAnimationFrame(this.step)}
  }
  private step=(now:number)=>{
    if(this.ctx&&now-this.last<15){this.animation=requestAnimationFrame(this.step);return}
    const mix=1-Math.exp(-Math.max(1,now-this.last)/64)
    this.last=now
    this.pointer=this.target.map((v,i)=>this.pointer[i]+(v-this.pointer[i])*mix)
    const done=this.pointer.every((v,i)=>Math.abs(this.target[i]-v)<(i===2?.006:.3))
    if(done)this.pointer=this.target
    this.paint()
    this.animation=done?0:requestAnimationFrame(this.step)
  }
  private paint(){
    const f=this.size,c=this.canvas
    if(!f||this.mode==="basic")return
    if(!this.power){
      c.hidden=true
      if(this.ctx){
        if(c.width!==1)c.width=1
        if(c.height!==1)c.height=1
      }
      return
    }
    if(!this.initialized)this.prepare()
    if(!this.gl&&!this.ctx)return
    const d=Math.min(devicePixelRatio||1,2.5)
    // Resizing a WebGL drawing buffer on every transition can queue many
    // full-sized textures in the driver. Use one buffer and scissor instead.
    const area=rimBounds(f,d,innerWidth,innerHeight,this.moving||!!this.gl)
    const x=area.x/d,y=area.y/d
    if(c.width!==area.width)c.width=area.width
    if(c.height!==area.height)c.height=area.height
    c.style.left=x+"px"
    c.style.top=y+"px"
    c.style.width=area.width/d+"px"
    c.style.height=area.height/d+"px"
    if(c.hidden)c.hidden=false
    const local={...f,x:f.x-x,y:f.y-y}
    const [px,py,light]=this.pointer
    if(this.ctx){
      paintRim(this.ctx,local,d,this.rgb,this.power,px-x,py-y,light)
      return
    }
    const gl=this.gl
    if(!gl||!this.program)return
    gl.viewport(0,0,c.width,c.height)
    const u=(s:string)=>this.uniforms.get(s)!
    gl.disable(gl.SCISSOR_TEST)
    gl.clearColor(0,0,0,0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.enable(gl.SCISSOR_TEST)
    gl.scissor(Math.floor(local.x*d)-1,Math.floor(c.height-(local.y+f.h)*d)-1,
      Math.ceil(f.w*d)+3,Math.ceil(f.h*d)+3)
    gl.uniform4f(u("box"),local.x,local.y,f.w,f.h)
    gl.uniform1f(u("radius"),f.r)
    gl.uniform1f(u("strength"),this.power)
    gl.uniform3fv(u("pigment"),this.rgb)
    gl.uniform3f(u("ray"),px-x,py-y,light)
    gl.uniform2f(u("viewport"),this.canvas.height,d)
    gl.drawArrays(gl.TRIANGLES,0,3)
  }
}
