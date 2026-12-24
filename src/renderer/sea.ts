// Local vector artwork for the clock and the default album cover.
export function sea(hour=18,cover=0) {
  const night=hour>=19||hour<6
  const midday=!night&&hour>=9&&hour<=15
  const theme=cover===1?"dusk":cover===2?"light":cover===3?"night":night?"night":midday?"light":"dusk"
  const c={
    light:["#146796","#359cb5","#b0e6db","#fff1bf","#297ea0","#1b557f","#103453","#e6fff7"],
    dusk:["#344c95","#a587d1","#ffa187","#ffe9ab","#655385","#34416d","#192d56","#fff2c5"],
    night:["#101642","#2a3981","#6e81bb","#7ae2e1","#423c8a","#292e6d","#121c4b","#d4faff"]
  }[theme]
  const sym="sky"+cover
  const stars=Array.from({length:theme==="night"?64:14},(_,i)=>{
    const x=8+(Math.sin(i*38+2)*.5+.5)*270,y=3+(Math.sin(i*271+1)*.5+.5)*74
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${i%5===0?1:.52}" opacity="${theme==="night"?.72:.38}"/>`
  }).join("")
  const water=Array.from({length:39},(_,i)=>{
    const x=175+Math.sin(i*21)*(3+i*.46),y=106+i*1.69
    const l=2+Math.abs(Math.sin(i*2))*8+i*.32
    return `<path d="M${x-l} ${y}h${l*2}" opacity="${.86-i*.018}" stroke-width="${.5+i%3*.38}"/>`
  }).join("")
  const moon=theme==="night"
  return `<svg viewBox="${cover?"64 0 180 180":"0 0 288 180"}" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <linearGradient id="${sym}" x2="0" y2="1"><stop stop-color="${c[0]}"/><stop offset=".32" stop-color="${c[1]}"/><stop offset=".5" stop-color="${c[2]}"/><stop offset=".61" stop-color="${c[3]}"/><stop offset="1" stop-color="${c[4]}"/></linearGradient>
      <linearGradient id="sea${cover}" x2=".21" y2="1"><stop stop-color="${c[2]}"/><stop offset=".34" stop-color="${c[4]}"/><stop offset="1" stop-color="${c[6]}"/></linearGradient>
      <radialGradient id="glow${cover}"><stop stop-color="${c[7]}" stop-opacity=".95"/><stop offset="1" stop-color="${c[7]}" stop-opacity="0"/></radialGradient>
      <linearGradient id="ridge${cover}" x2="0" y2="1"><stop stop-color="${c[5]}"/><stop offset="1" stop-color="${c[6]}"/></linearGradient>
    </defs>
    <path fill="url(#${sym})" d="M0 0H288V180H0Z"/>
    <g fill="white">${stars}</g>
    <circle cx="175" cy="${moon?49:75}" r="68" fill="url(#glow${cover})" opacity=".62"/>
    ${moon?`<path fill="${c[7]}" d="M168 30a20 20 0 1 0 26 26a20 20 0 0 1-26-26Z"/>`:
      `<circle cx="175" cy="75" r="26" fill="${c[7]}"/>`}
    <path d="M26 53q50 -6 109 -1q-22 4 -109 1M201 62q50 -8 86 0M116 75q18 -2 59 0M44 77q40 -5 86 0" opacity=".29" fill="#fff7e5"/>
    <path d="M0 92L36 78L47 81L68 73L102 96L131 85L150 94L173 98L194 91L213 77L229 83L271 64L288 68V120H0" opacity=".46" fill="${c[4]}"/>
    <path d="M0 73L42 87L69 82L113 97L131 94L151 100L176 103L209 96L225 86L238 86L272 67L288 67V124H0Z" fill="${c[5]}" opacity=".68"/>
    <path d="M0 103H288V180H0Z" fill="url(#sea${cover})"/>
    <g stroke="${c[7]}" stroke-linecap="round">${water}</g>
    <path fill="${c[5]}" d="M0 84L67 92L85 95L112 103L150 108L126 112H0Z"/>
    <path fill="url(#ridge${cover})" d="M288 68L260 75L239 90L226 101L211 104L195 111L223 116L255 122L288 142Z"/>
    <path d="M0 96L56 101L94 112L104 117L145 125L126 130Q86 135 67 142L0 137Z" fill="${c[6]}" opacity=".87"/>
    <path fill="#0e203c" d="M0 109L82 128L117 143L142 149L157 157L207 180H0ZM288 102L251 132L233 138L216 146L201 157L184 164L162 180H288Z"/>
    <g transform="translate(${cover?111:224},${cover?118:103}) scale(${cover?1.25:.94})">
      <path d="M-10 1L-4 -4L5 -4L10 1Z" fill="#132a48"/>
      <path d="M-3 0L-2 -21H2L3 0Z" fill="#eee1c6"/><path d="M0 0V-21H2L3 0Z" fill="#ba7072"/>
      <path d="M-4 -21H4V-19H-4ZM-4 -26L0 -30L4 -26Z" fill="#132a48"/>
      <path d="M-2 -26H2V-21H-2Z" fill="#ffe4a2"/>
      <circle cy="-23" r="12" fill="url(#glow${cover})" opacity=".48"/>
    </g>
    <g fill="none" stroke="${c[6]}" stroke-width="1.5" stroke-linecap="round">
      <path d="M106 41q5 0 8 4q3 -5 8 -5M129 31q3 0 6 3q2 -3 6 -3M100 30q3 0 5 2q2 -2 5 -3"/>
    </g>
  </svg>`
}
