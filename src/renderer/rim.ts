import type {Geometry} from "../shared/model"

// Keep the backing store aligned with physical pixels. During a transition
// reuse a single workspace instead of reallocating a texture on every frame.
export function rimBounds(f:Geometry,ratio:number,w:number,h:number,moving:boolean) {
  const x=moving?0:Math.max(0,Math.floor(f.x*ratio)-1)
  const y=moving?0:Math.max(0,Math.floor(f.y*ratio)-1)
  const right=Math.ceil(w*ratio),bottom=Math.ceil(h*ratio)
  return {x,y,
    width:Math.max(1,(moving?right:Math.min(right,Math.ceil((f.x+f.w)*ratio)+1))-x),
    height:Math.max(1,(moving?bottom:Math.min(bottom,Math.ceil((f.y+f.h)*ratio)+1))-y)}
}

// Canvas only draws the translucent rim. Windows still supplies the live blur.
// Keep the interior clear and let the pointer light fall off inside the clip.
export function paintRim(ctx:CanvasRenderingContext2D,f:Geometry,ratio:number,
  pigment:number[],power:number,px:number,py:number,light:number){
  const {x,y,w,h,r}=f
  ctx.resetTransform()
  ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height)
  ctx.save()
  ctx.setTransform(ratio,0,0,ratio,x*ratio,y*ratio)
  const outline=(inset:number)=>{
    ctx.beginPath()
    ctx.roundRect(inset,inset,w-2*inset,h-2*inset,Math.max(0,r-inset))
  }
  const stroke=(offset:number,size:number,color:string|CanvasGradient,alpha:number)=>{
    if(2*offset>=Math.min(w,h))return
    outline(offset)
    ctx.strokeStyle=color
    ctx.lineWidth=size
    ctx.globalAlpha=Math.min(1,alpha*power)
    ctx.stroke()
  }
  const tint=pigment.map(v=>Math.round((.56*v+.44)*255)).join(",")
  const edge=ctx.createLinearGradient(0,0,0,h)
  edge.addColorStop(0,"#f4ffff83")
  edge.addColorStop(.5,"rgba("+tint+",.25)")
  edge.addColorStop(1,"#e2faff80")
  stroke(1,1.15,edge,.94)
  stroke(2,3.6,edge,.09)
  stroke(2.45,1.6,edge,.08)
  // Two opposing specular arcs and the softer, tinted light just below them.
  const glints=ctx.createLinearGradient(0,0,w,h)
  glints.addColorStop(0,"#ffffffce")
  glints.addColorStop(.12,"#ecfbff00")
  glints.addColorStop(.87,"#ecfbff00")
  glints.addColorStop(1,"#eafaffc7")
  stroke(1.12,1.3,glints,.84)
  stroke(2.45,2.3,glints,.19)
  const band=ctx.createLinearGradient(0,0,w,h*.38)
  const color=(a:number)=>"rgba("+tint+","+a+")"
  band.addColorStop(0,color(.03))
  band.addColorStop(.24,color(.09))
  band.addColorStop(.47,color(.025))
  band.addColorStop(.75,"#ced9ff21")
  band.addColorStop(1,color(.06))
  // Feather the inner reflection with concentric strokes. No offscreen blur
  // surface is needed, even on a high-DPI display.
  const depth=Math.min(r*.42,5.6)
  for(let i=5;i>=1;i--){
    const strength=i===5 ? .09 : i===4 ? .13 : .21
    stroke(depth,depth*.31*i,band,strength)
  }
  if(light>0){
    const dx=px-x,dy=py-y
    const glow=ctx.createRadialGradient(dx,dy,0,dx,dy,205)
    glow.addColorStop(0,"#f2ffff")
    glow.addColorStop(.42,"#d4f9ff90")
    glow.addColorStop(.8,"#c3e2ff1c")
    glow.addColorStop(1,"#b1ddff00")
    outline(0)
    ctx.clip()
    ctx.globalAlpha=Math.min(1,.062*light*power)
    ctx.fillStyle=glow
    ctx.fillRect(0,0,w,h)
    stroke(1,1.55,glow,.76*light)
    stroke(2.75,2.5,glow,.13*light)
  }
  ctx.restore()
}
