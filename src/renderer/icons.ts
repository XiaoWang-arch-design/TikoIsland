import {
  Sun, Moon, Music2, Timer, Bot, ClipboardList, SlidersHorizontal, Pin, PinOff, ChevronUp,
  ChevronDown, ChevronLeft, ChevronRight, X, SkipBack, Play, Pause, SkipForward, Plus,
  Minus, RotateCcw, Power, EyeOff, Eye, Check, CheckCheck, Clipboard, Search, Trash2, Copy,
  FolderOpen, AudioLines, Waves, Clock3, Coffee, ListMusic, Bluetooth, ChevronLast,
  AlarmClock, ArrowRight, Cpu, MemoryStick, Sparkles, Activity, Monitor, CloudDownload,
  AlignLeft, LockKeyhole, CircleHelp, OctagonAlert, LoaderCircle, Volume2, FileMusic,
  Settings2, RefreshCw, Headphones, CirclePause, Cable, CircleCheck, SwatchBook,
  ScreenShareOff, CalendarDays, ArrowUpRight, Lock, Keyboard, Eclipse, MoreHorizontal,
  Hourglass, Circle, ChevronDown as Arrow, ExternalLink, Equal
} from "lucide"

const icons={Sun,Moon,Music2,Timer,Bot,ClipboardList,SlidersHorizontal,Pin,PinOff,ChevronUp,
  ChevronDown,ChevronLeft,ChevronRight,X,SkipBack,Play,Pause,SkipForward,Plus,Minus,RotateCcw,
  Power,EyeOff,Eye,Check,CheckCheck,Clipboard,Search,Trash2,Copy,FolderOpen,AudioLines,Waves,Clock3,
  Coffee,ListMusic,Bluetooth,ChevronLast,AlarmClock,ArrowRight,Cpu,MemoryStick,Sparkles,Activity,
  Monitor,CloudDownload,AlignLeft,LockKeyhole,CircleHelp,OctagonAlert,LoaderCircle,Volume2,FileMusic,
  Settings2,RefreshCw,Headphones,CirclePause,Cable,CircleCheck,SwatchBook,ScreenShareOff,CalendarDays,
  ArrowUpRight,Lock,Keyboard,Eclipse,MoreHorizontal,Hourglass,Circle,Arrow,ExternalLink,Equal}
export type Icon=keyof typeof icons
export function icon(name:Icon,size=18,fill=false){
  const elements=icons[name].map(([tag,props])=>`<${tag} ${Object.entries(props).map(([k,v])=>`${k}="${v}"`).join(" ")}/>`).join("")
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fill?"currentColor":"none"}" stroke="currentColor" stroke-width="${fill?1.6:1.85}" stroke-linejoin="round" stroke-linecap="round">${elements}</svg>`
}
export function escapeText(text:unknown):string{
  return String(text??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!))
}
export function button(action:string, name:string, children:string, classes="",disabled=false) {
  return `<button type="button" class="${classes}" data-act="${action}" data-hint="${escapeText(name)}" aria-label="${escapeText(name)}" ${disabled?"disabled":""}>${children}</button>`
}
export function symbol(action:string,name:string,glyph:Icon,size=18,classes="",disabled=false){
  return button(action,name,icon(glyph,size,["Play","Pause","SkipBack","SkipForward"].includes(glyph)),`round ${classes}`,disabled)
}

// Original tide motif. The upper curl and its reflection also appear on the tray icon.
export function mark(size=26){
  return `<svg aria-hidden="true" class="mark" width="${size}" height="${size}" viewBox="0 0 36 36">
    <path fill="#a7f8ec" d="M2 22C4 10 13 4 21 6C27 7 31 12 31 16C24 10 19 13 14 18C10 22 7 23 2 22Z"/>
    <path fill="#48caec" d="M4 25C12 28 19 16 25 16C30 16 33 19 34 21C30 30 16 35 4 25Z"/>
    <circle cx="28" cy="6" r="3.1" fill="#ffe1a4"/>
  </svg>`
}
export function jelly(size=35) {
  return `<svg class="jelly" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 44 44" fill="none">
    <g stroke="currentColor" stroke-width="3.6" stroke-linecap="round">
      <path d="M12 24Q14 30 9 35M21 25Q19 33 23 37M31 23Q28 31 35 33" opacity=".7"/>
    </g><path d="M5 23C5 12 10 5 21 5C32 5 39 13 39 23C39 30 5 30 5 23Z" fill="currentColor"/>
    <path d="M10 16Q12 10 19 9" stroke="#fff" stroke-width="2.8" stroke-linecap="round" opacity=".7"/>
    <g class="eyes" fill="#103242"><ellipse cx="17" cy="19.5" rx="1.65" ry="2.55"/><ellipse cx="29" cy="19.5" rx="1.65" ry="2.55"/></g>
    <path d="M21 21Q23 23 25 21" stroke="#103242" stroke-width="1.5" stroke-linecap="round"/>
    <path d="M11 22L14 22M32 22L35 22" stroke="#ff99a7" stroke-width="2" stroke-linecap="round"/>
  </svg>`
}
