// The recorder of page faults.
// Pass absolute asset URLs in deployment manifest order. The server stores indices.
export function start(release, files, state, post = fetch.bind(window)) {
  const seen = new Set(), steps = []
  const pick = (x, list) => list.split(" ").includes(x) ? x : "other"
  const step = x => {
    steps.push(pick(x, "study-start swipe-card show-answer rate navigate save login"))
    if (steps.length > 20) steps.shift()
  }
  function send(body) {
    if (body.length <= 24576)
      post("/api/visit-fault", {method:"POST", body, credentials:rec?"same-origin":"omit", referrerPolicy:"no-referrer",
        headers:{"Content-Type":"application/json"}, keepalive:true}).catch(()=>{})
  }
  let last,rec,epoch=0
  function disable(){epoch++;rec?.stop();rec=null}
  async function enable(){
    if(rec)return
    const n=++epoch,m=await import("./diagnostics.js")
    if(n===epoch)rec=m.record()
  }
  function body(base){
    try {if(rec)return JSON.stringify({...base,diagnostics:rec.read()})}catch{}
    return JSON.stringify(base)
  }
  function report(kind, e, url, line, col, status=0) {
    try {
      if (seen.size >= 10) return
      const stack = []
      function frame(u,l,c) {
        const i = files.indexOf(u)
        if (i>=0 && l && stack.length<6) stack.push([i,+l,+c||0])
      }
      frame(url,line,col)
      for(const m of String(e?.stack).slice(0,2500).matchAll(/(https?:\/\/[^\s)]+):(\d+):(\d+)/g))
        frame(m[1],m[2],m[3])
      const name = e instanceof DOMException?"DOMException":pick(e?.name,"TypeError RangeError SyntaxError ReferenceError DOMException ChunkLoadError Error")
      let message = ""
      if(name!="other" && name!="Error")
        message = String(e.message).slice(0,200).replace(/(['"])(.*?)\1/g,(_,q,v)=>q+(/^(length|map|value|id|name|data|type|then|filter|push|slice|split|trim|find)$/.test(v)?v:"...")+q)
          .replace(/[^\s'".()]+/g,w=>/^(Cannot|read|properties|of|null|undefined|reading|is|not|a|function|defined|Maximum|call|stack|size|exceeded|Invalid|array|length|Unexpected|token|in|JSON|at|position|Failed|to|fetch|Loading|chunk|failed|imported|module|dynamically|length|map|value|id|name|data|type|then|filter|push|slice|split|trim|find)$/.test(w)?w:"...")
      const {page,phone,dark}=state()
      const key=JSON.stringify([kind,name,stack[0],message,status])
      if(seen.has(key)) return
      seen.add(key)
      last={release,kind,name,message,stack,status,page:pick(page,"study library editor home settings login"),phone:!!phone,dark:!!dark,steps:steps.slice()}
      send(body(last))
    } catch {}
  }
  function listen(w) {
    // "ResizeObserver loop ...": a size told one picture later, by a busy browser; nothing broke
    w.addEventListener("error",e=>/^ResizeObserver loop/.test(e.message)||report(e.target?.tagName=="IMG"?"image":w==window?"error":"frame",e.error,e.filename,e.lineno,e.colno),true)
    w.addEventListener("unhandledrejection",e=>report("promise",e.reason))
  }
  listen(window)
  addEventListener("load",e=>{
    if(e.target?.tagName=="IFRAME")try{listen(e.target.contentWindow)}catch{}
  },true)
  function request(method,route,status) {
    if(!Number.isInteger(status)||status<0||status>599)return
    steps.push([pick(method,"GET POST PUT PATCH DELETE"),pick(route,"cards auth courses media library"),status])
    if(steps.length>20)steps.shift()
    if(!status||status>=400){rec?.failed(status);report("request",null,null,0,0,status)}
  }
  async function preview(sentence="") {
    if(!navigator.userActivation?.isActive)return
    const n=epoch,base=last||{release,kind:"manual",name:"other",message:"",stack:[],status:0,page:"other",phone:false,dark:false,steps}
    let model=""
    try{model=(await navigator.userAgentData.getHighEntropyValues(["model"])).model}catch{}
    const note=sentence.replace(/\b(?:password|bearer|cookie|secret|key|token|passwort|slaptažodis)\b\s*[:=]?\s*\S+|\S*(?:[@/:?=#\\%]|\w{20}|[a-z]\d|\d[a-z]|[-_]\w+[-_])\S*/gi,"...").slice(0,300)
    if(n!==epoch)return
    const text=body({...base,extra:{width:innerWidth,height:innerHeight,dpr:devicePixelRatio,touch:navigator.maxTouchPoints||0,
      model:/^(Pixel [0-9]{1,2}( Pro|a)?|SM-[A-Z]\d{3}[A-Z]{0,2}|iPhone)$/.test(model)?model:"",
      online:navigator.onLine,installed:!!navigator.standalone||matchMedia("(display-mode: standalone)").matches,note}})
    let ready=true
    return {body:text,send(){if(ready&&n===epoch){ready=false;send(text)}}}
  }
  return {step,request,preview,listen,enable,disable,page:p=>rec?.page(p)}
}
