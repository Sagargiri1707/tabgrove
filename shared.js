const defaults={sleep:0,protect:'',track:false,alerts:0,productive:'',distracting:'',ai:false,theme:'Light'}
const hostOf=url=>{try{return new URL(url).hostname.toLowerCase()}catch{return ''}}
const web=t=>/^https?:\/\//.test(t.url)&&!t.incognito&&!t.pendingUrl
function belongs(host,list){
  return list.toLowerCase().split(/[\s,]+/).filter(Boolean).some(d=>host===d||host.endsWith('.'+d))
}
const eligible=(t,p)=>web(t)&&!t.active&&!t.discarded&&!t.pinned&&!t.audible&&t.autoDiscardable&&!belongs(hostOf(t.url),p.protect)
const dayKey=(ms=Date.now())=>{
  const d=new Date(ms)
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
}
const isDashboard=t=>t.url?.startsWith(chrome.runtime.getURL('index.html'))||('chrome_url_overrides' in chrome.runtime.getManifest()&&t.url==='chrome://newtab/')
