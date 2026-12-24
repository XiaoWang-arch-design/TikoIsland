import {clamp,type Geometry,type Prefs} from "./model"

export const surfaceWidth=494
export const surfaceHeight=478
export function dock(bounds:{x:number;y:number;width:number;height:number},prefs:Prefs) {
  const width=Math.min(surfaceWidth,bounds.width),height=Math.min(surfaceHeight,bounds.height)
  const factor=prefs.align==="middle"?.5:prefs.align==="left"?0:1
  const margin=clamp(prefs.margin-8,0,bounds.height-height)
  return {x:bounds.x+Math.round(factor*(bounds.width-width)),y:bounds.y+margin,width,height}
}
export function shape(g:Geometry,width:number,height:number) {
  if (!g || ![g.x,g.y,g.w,g.h,g.r].every(Number.isFinite)) return null
  const x=clamp(Math.round(g.x),0,width-4), y=clamp(Math.round(g.y),0,height-4)
  const w=clamp(Math.round(g.w),4,width-x), h=clamp(Math.round(g.h),4,height-y)
  return {x,y,w,h,r:clamp(Math.round(g.r),0,Math.floor(Math.min(w,h)/2))}
}
// Non-overlapping scanlines for BrowserWindow.setShape. Transparent pixels
// outside the island must never consume clicks on underlying applications.
export function rounded(g:Geometry) {
  const {x,y,w,h,r}=g
  const rects:{x:number;y:number;width:number;height:number}[]=[]
  for (let j=0;j<h;) {
    const edge=Math.min(j+.5,h-j-.5)
    const inset=edge>=r?0:Math.round(r-Math.sqrt(r*r-(r-edge)**2))
    const last=rects.at(-1)
    const n=edge>=r?Math.max(1,h-2*r):1
    if(last && last.x===x+inset) last.height+=n
    else rects.push({x:x+inset,y:y+j,width:w-2*inset,height:n})
    j+=n
  }
  return rects
}
