import {clamp,type Song} from "./model"

// Keep the last raw player clock separate from our local estimate. A seek,
// restored timeline or new track must immediately take precedence again.
export class Progress {
  private last:Song|null=null
  private observed=0
  private raw=0
  private stalled=false
  update(song:Song|null,now:number):Song|null{
    if(!song){this.last=null;this.stalled=false;return null}
    const prev=this.last
    const changed=!prev||prev.id!==song.id||prev.source!==song.source||prev.title!==song.title
    const resumed=!!prev&&song.duration>0&&(prev.duration===0||this.raw!==song.position)
    if(changed||resumed){this.stalled=false;this.observed=now}
    if(!prev?.playing||!song.playing)this.observed=now
    this.raw=song.position
    const item={...song,estimated:false}
    if(!changed&&song.playing&&song.duration>0&&now-this.observed>4500&&song.position<song.duration-5000)
      this.stalled=true
    if(song.duration<=0||this.stalled) {
      const elapsed=prev?.playing?Math.max(0,now-prev.at)*prev.rate:0
      const first=this.stalled?song.position+(now-this.observed)*song.rate:0
      const estimate=!changed&&prev?.estimated?prev.position+elapsed:first
      item.position=clamp(estimate,0,item.duration||359_999_999)
      item.estimated=true
      item.canSeek=false
      item.at=now
    }
    this.last=item
    return item
  }
  align(ms:number,now:number) {
    if(!this.last?.estimated)return null
    this.last={...this.last,position:clamp(ms,0,this.last.duration||359_999_999),at:now}
    return this.last
  }
}
