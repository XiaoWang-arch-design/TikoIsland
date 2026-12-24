// Original two-wave tile. Write multi-resolution PNG frames into a Windows icon.
import {deflateSync} from "node:zlib"
import {writeFileSync} from "node:fs"
function crc(b){
  let v=0xffffffff
  for(const n of b){v^=n;for(let i=0;i<8;i++)v=(v>>>1)^(v&1?0xedb88320:0)}
  return (v^0xffffffff)>>>0
}
const clamp=x=>Math.min(1,Math.max(0,x))
const lerp=(c,d,t)=>c.map((x,i)=>x+(d[i]-x)*clamp(t))
function logo(x,y){
  const corner=Math.hypot(Math.max(Math.abs(x-.5)-.235,0),Math.max(Math.abs(y-.5)-.235,0))
  if(corner>.244)return [0,0,0,0]
  let c=lerp([42,82,107],[5,14,38],y+.13*x)
  c=lerp(c,[133,229,247],clamp((corner-.222)*43)*(.82-y*.6))
  const u=(x-.125)/.75
  const a=(y-.5)/.245,b=(u-.5)*2
  const border=a*a+b*b
  if (border<1){
    const edge=clamp((border-.79)*4.8)
    c=lerp([8,27,48],[212,254,255],edge*(.72+.2*Math.cos(x*8)))
    const wave=.50+.074*Math.cos(u*5.6-1.32)
    if(y>wave && border<.76)c=lerp([157,255,220],[46,172,255],u)
    if(y>wave+.051 && border<.76)c=lerp([52,217,212],[0,117,245],(u+y)*.55)
    if(y>wave-.08&&y<wave-.024&&border<.60)c=lerp([100,228,251],[171,255,224],u)
    if(Math.hypot(x-.38,y-.413)<.054)c=[255,224,152]
  }
  return [...c,255]
}
function chunk(key,bytes){
  const buf=Buffer.alloc(bytes.length+12)
  buf.writeUInt32BE(bytes.length);buf.write(key,4);bytes.copy(buf,8)
  buf.writeUInt32BE(crc(buf.subarray(4,-4)),buf.length-4)
  return buf
}
function png(n) {
  const data=Buffer.alloc(n*(n*4+1)),header=Buffer.alloc(13)
  header.writeUInt32BE(n);header.writeUInt32BE(n,4);header.set([8,6],8)
  const factor=n<=64?5:2
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const c=[0,0,0,0]
    for(let i=0;i<factor;i++)for(let j=0;j<factor;j++){
      const p=logo((x+(i+.5)/factor)/n,(y+(j+.5)/factor)/n)
      for(let k=0;k<4;k++)c[k]+=p[k]
    }
    const ptr=y*(n*4+1)+1+4*x
    for(let i=0;i<4;i++)data[ptr+i]=Math.round(c[i]/(factor*factor))
  }
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk("IHDR",header),
    chunk("IDAT",deflateSync(data,{level:9})),chunk("IEND",Buffer.alloc(0))])
}
const sizes=[16,20,24,32,40,48,64,128,256]
const table=Buffer.alloc(6+sizes.length*16)
table.writeUInt16LE(1,2)
table.writeUInt16LE(sizes.length,4)
const parts=[table]
let at=table.length
for(const [index,size] of sizes.entries()){
  const image=png(size)
  const off=6+16*index
  table[off]=table[off+1]=size%256
  table.writeUInt16LE(1,off+4);table.writeUInt16LE(32,off+6)
  table.writeUInt32LE(image.length,off+8);table.writeUInt32LE(at,off+12)
  parts.push(image);at+=image.length
  if(size===256)writeFileSync("assets/island.png",image)
}
writeFileSync("assets/island.ico",Buffer.concat(parts))
