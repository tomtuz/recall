// Only imported from enable() or from the synthetic runner.
const parts = ["shell","header","nav","panel","card","prompt","answer","actions","dialog","footer"]
const languages = "en lt de fr it es pt ru pl uk ja zh ko nl sv fi et lv ar hi tr cs da no ro hu el he".split(" ")
const zones = "UTC Europe/Vilnius Europe/London Europe/Berlin Europe/Paris Europe/Riga Europe/Warsaw Europe/Helsinki Europe/Kyiv Europe/Tallinn America/New_York America/Los_Angeles Asia/Tokyo Asia/Kolkata Australia/Sydney".split(" ")
const pages = ["study","library","editor","home","settings","login"]
const media = query => matchMedia("("+query+")").matches
const round = x => Math.max(-100000, Math.min(100000, Math.round(x||0)))
const box = r => [r.x,r.y,r.width,r.height].map(round)

function sketch() {
  const result=[]
  for(const node of document.querySelectorAll("[data-visit-part]")) {
    const kind=parts.indexOf(node.dataset.visitPart)
    if(kind<0)continue
    const r=node.getBoundingClientRect()
    let clipped=r.left<0||r.top<0||r.right>innerWidth||r.bottom>innerHeight
    for(let p=node.parentElement;p&&!clipped;p=p.parentElement) {
      const b=p.getBoundingClientRect(),s=getComputedStyle(p)
      clipped=(s.overflowX!="visible"&&(r.left<b.left||r.right>b.right))||
        (s.overflowY!="visible"&&(r.top<b.top||r.bottom>b.bottom))
    }
    const walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT)
    let len=0,n
    while((n=walker.nextNode()))if(!n.parentElement.closest('input,textarea,select,[contenteditable],script,style'))len+=n.length
    result.push([kind,...box(r),+clipped,+(node.scrollWidth>node.clientWidth||node.scrollHeight>node.clientHeight),round(len)])
    if(result.length>=32)break
  }
  return result
}
function environment() {
  const n=navigator, probe=document.createElement("div")
  probe.style.cssText="visibility:hidden;position:fixed;pointer-events:none;"+["top","right","bottom","left"].map(s=>"padding-"+s+":env(safe-area-inset-"+s+",0px)").join(";")
  document.documentElement.append(probe)
  const style=getComputedStyle(probe)
  const safe=["Top","Right","Bottom","Left"].map(s=>round(parseFloat(style["padding"+s])))
  probe.remove()
  const e={
    viewport:[innerWidth,innerHeight],screen:[screen.width,screen.height],safe,
    dpr:devicePixelRatio,touch:n.maxTouchPoints||0,fine:media("any-pointer:fine"),coarse:media("any-pointer:coarse"),
    hover:media("hover:hover"),installed:!!n.standalone||media("display-mode:standalone"),
    languages:n.languages.slice(0,6).map(x=>languages.indexOf(x.split("-")[0])),
    zone:zones.indexOf(Intl.DateTimeFormat().resolvedOptions().timeZone),offset:new Date().getTimezoneOffset(),
    reduced:media("prefers-reduced-motion:reduce"),dark:media("prefers-color-scheme:dark"),
    memory:n.deviceMemory||0,cores:n.hardwareConcurrency||0,
    connection:["slow-2g","2g","3g","4g"].indexOf(n.connection?.effectiveType),online:n.onLine,
    transitions:!!document.startViewTransition,dialog:!!window.HTMLDialogElement,opfs:!!n.storage?.getDirectory,
    wasm:!!window.WebAssembly,avif:-1,backdrop:CSS.supports("backdrop-filter","blur(1px)"),
    timeline:CSS.supports("animation-timeline","scroll()"),container:CSS.supports("container-type","inline-size"),
    dvh:CSS.supports("height","100dvh"),worker:!!window.Worker,sw:!!n.serviceWorker,model:""
  }
  return e
}
export function record() {
  const abort=new AbortController()
  let env=environment(),events=[],next=0,timer,observer
  const now=()=>Math.floor(performance.now())
  const expire=()=>{
    clearTimeout(timer)
    const cutoff=now()-30000
    while(events.length&&events[0][0]<=cutoff)events.shift()
    if(events.length)timer=setTimeout(expire,events[0][0]-cutoff)
  }
  function add(type,...args) {
    if(!env)return
    events.push([now(),type,...args.map(round)])
    if(events.length>360)events.shift()
    expire()
  }
  const listen=(name,fn)=>addEventListener(name,fn,{capture:true,passive:true,signal:abort.signal})
  let start,scroll=0
  for(const type of ["pointerdown","pointermove","pointerup","pointercancel"])
    listen(type,e=>{
      if(!e.isPrimary||e.target.closest?.('input,textarea,select,[contenteditable]'))return
      const {clientX:x,clientY:y}=e
      if(type=="pointerdown")start=[x,y,now()]
      if(type=="pointerup"&&start&&now()-start[2]<30000)
        add(Math.hypot(x-start[0],y-start[1])>25?2:1,x,y)
      if(type=="pointerup"||type=="pointercancel")start=null
      if(now()>=next){add(0,x,y,["mouse","touch","pen"].indexOf(e.pointerType));next=now()+100}
    })
  listen("scroll",e=>{
    if(now()<scroll)return
    scroll=now()+200
    add(3,e.target.scrollLeft??scrollX,e.target.scrollTop??scrollY)
  })
  if(window.ResizeObserver){
    observer=new ResizeObserver(rows=>{
      for(const row of rows)add(4,parts.indexOf(row.target.dataset.visitPart),row.contentRect.width,row.contentRect.height)
    })
    for(const n of [...document.querySelectorAll("[data-visit-part]")].slice(0,32))observer.observe(n)
  }
  let frames
  const fallback=!window.PerformanceObserver?.supportedEntryTypes?.includes("long-animation-frame")
  if(!fallback){
    frames=new PerformanceObserver(list=>{for(const entry of list.getEntries())add(5,entry.duration)})
    frames.observe({type:"long-animation-frame"})
  }
  let raf,prev
  function loop(t){
    if(prev&&t-prev>50&&!document.hidden)add(5,t-prev)
    prev=document.hidden?undefined:t
    raf=requestAnimationFrame(loop)
  }
  if(fallback)raf=requestAnimationFrame(loop)
  navigator.userAgentData?.getHighEntropyValues(["model"]).then(({model})=>{
    if(env&&/^(Pixel [0-9]{1,2}( Pro|a)?|SM-[A-Z]\d{3}[A-Z]{0,2}|iPhone)$/.test(model))env.model=model
  }).catch(()=>{})
  window.ImageDecoder?.isTypeSupported("image/avif").then(ok=>{if(env)env.avif=+ok}).catch(()=>{})
  return {
    page:p=>add(6,pages.indexOf(p)),failed:s=>add(7,s),
    read(){
      if(!env)return
      expire()
      const t=now()
      return {env:{...env},events:events.map(([at,...args])=>[t-at,...args]),boxes:sketch()}
    },
    stop(){
      abort.abort();observer?.disconnect();frames?.disconnect();cancelAnimationFrame(raf)
      clearTimeout(timer);env=null;start=null;events=[]
    }
  }
}
