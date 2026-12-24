import type { Geometry } from "../shared/model"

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
  private ratio=1
  constructor(private canvas:HTMLCanvasElement){
    canvas.addEventListener("webglcontextlost",e=>{e.preventDefault();this.gl=undefined;this.fallback()})
    canvas.addEventListener("webglcontextrestored",()=>{this.prepare();this.paint()})
    this.prepare()
    window.addEventListener("resize",()=>{this.resize();this.paint()})
  }
  private fallback(){document.body.classList.add("css-light");this.canvas.hidden=true}
  private prepare(){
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
      this.resize()
      document.body.classList.remove("css-light")
      this.canvas.hidden=false
    }catch(e){console.warn("Glass fallback",e);this.fallback()}
  }
  private resize(){
    const g=this.gl
    if(!g)return
    this.ratio=Math.min(window.devicePixelRatio||1,2.5)
    this.canvas.width=Math.ceil(innerWidth*this.ratio)
    this.canvas.height=Math.ceil(innerHeight*this.ratio)
    g.viewport(0,0,this.canvas.width,this.canvas.height)
  }
  material(accent:string,strength:number,allowed:boolean){
    this.rgb=[1,3,5].map(i=>parseInt(accent.slice(i,i+2),16)/255)
    this.power=strength
    this.allowed=allowed&&strength>0
    if(!this.allowed){this.pointer=this.target=[0,0,0];cancelAnimationFrame(this.animation);this.animation=0}
    this.paint()
  }
  box(g:Geometry){this.size=g;this.paint()}
  follow(x:number,y:number,on:boolean){
    if(!this.allowed||!this.gl)return
    if(!this.pointer[2]) this.pointer=[x,y,0]
    this.target=[x,y,on?1:0]
    if(!this.animation){this.last=performance.now();this.animation=requestAnimationFrame(this.step)}
  }
  private step=(now:number)=>{
    const mix=1-Math.exp(-Math.max(1,now-this.last)/64)
    this.last=now
    this.pointer=this.target.map((v,i)=>this.pointer[i]+(v-this.pointer[i])*mix)
    const done=this.pointer.every((v,i)=>Math.abs(this.target[i]-v)<(i===2?.006:.3))
    if(done)this.pointer=this.target
    this.paint()
    this.animation=done?0:requestAnimationFrame(this.step)
  }
  private paint(){
    const gl=this.gl,f=this.size
    if(!f||!gl||!this.program)return
    if(this.ratio!==Math.min(devicePixelRatio||1,2.5))this.resize()
    const u=(s:string)=>this.uniforms.get(s)!
    gl.disable(gl.SCISSOR_TEST)
    gl.clearColor(0,0,0,0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    if(!this.power)return
    const d=this.ratio
    gl.enable(gl.SCISSOR_TEST)
    gl.scissor(Math.floor(f.x*d)-1,Math.floor(this.canvas.height-(f.y+f.h)*d)-1,
      Math.ceil(f.w*d)+3,Math.ceil(f.h*d)+3)
    gl.uniform4f(u("box"),f.x,f.y,f.w,f.h)
    gl.uniform1f(u("radius"),f.r)
    gl.uniform1f(u("strength"),this.power)
    gl.uniform3fv(u("pigment"),this.rgb)
    gl.uniform3fv(u("ray"),this.pointer)
    gl.uniform2f(u("viewport"),this.canvas.height,d)
    gl.drawArrays(gl.TRIANGLES,0,3)
  }
}
