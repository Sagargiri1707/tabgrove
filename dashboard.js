const $ = selector => document.querySelector(selector)
const el = (tag, text='', cls='') => Object.assign(document.createElement(tag),{textContent:text,className:cls})
const paths = {
  sun:'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
  refresh:'M20 11a8 8 0 1 0-2 7M20 4v7h-7',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2l-2 2v1m0 3h.1',
  info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v5m0-9v.2',
  ram:'M2 5h20v12H2zM6 9v4m4-4v4m4-4v4m4-4v4M5 17v3m5-3v3m4-3v3m5-3v3',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
  moon:'M21 14A9 9 0 0 1 10 3a9.2 9.2 0 1 0 11 11Z',
  pin:'M14 3l7 7-2 1-4 4v4L5 9h4l4-4zM10 14l-7 7',
  close:'M6 6l12 12M18 6 6 18',
  sound:'M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8m3-11q7 7 0 14',
  muted:'M3 9h4l5-5v16l-5-5H3zM16 10l5 5m0-5-5 5'
}
function icon(node,name,size=18){
  node.insertAdjacentHTML('afterbegin','<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.8"><path d="'+paths[name]+'"/></svg>')
}
document.querySelectorAll('[data-icon]').forEach(n=>icon(n,n.dataset.icon))
function landscape(){
  const canvas=el('canvas')
  canvas.width=1000
  canvas.height=400
  $('article').append(canvas)
  const c=canvas.getContext('2d')
  c.scale(2,2)
  let seed=517
  const random=()=> (seed=seed*16807%2147483647)/2147483647
  c.fillStyle='#ffcf82'
  c.beginPath();c.arc(362,71,33,0,Math.PI*2);c.fill()
  for(const [x,y] of [[242,62],[267,44],[287,52]]){
    c.strokeStyle='#397664';c.lineWidth=1.6;c.beginPath();c.moveTo(x-6,y-3);c.quadraticCurveTo(x,y-2,x+1,y+2);c.quadraticCurveTo(x+3,y-3,x+9,y-4);c.stroke()
  }
  function pine(x,y,h){
    c.fillRect(x-h*.014,y-h,h*.028,h)
    for(let j=1;j<=9;j++){
      const w=h*(.03+j*.016)*(.8+random()*.35)
      const base=y-h+j*h*.1
      c.beginPath();c.moveTo(x,base-h*.24);c.lineTo(x-w,base);c.lineTo(x,base-h*.035);c.lineTo(x+w,base);c.fill()
    }
  }
  ;['#c3dfd3','#96c9b5','#67a890','#347e69','#165643'].forEach((color,i)=>{
    c.fillStyle=color
    for(let x=0;x<501;x++){
      const y=148+i*23-x*.16+Math.sin(x/47+i*2)*17+Math.cos(x/19+i)*4+random()*2
      c.fillRect(x,y,1.5,210)
      if(i>=2 && x%3===0)pine(x,y+5,6+random()*i*4)
    }
  })
  pine(444,189,115);pine(475,187,139);pine(410,196,85)
}
landscape()
let tabs=[], visible=[], selected=new Set(), filter='All tabs', revision=0, toastTimer
const filters={'All tabs':()=>true,Duplicates:t=>t.duplicate,Idle:t=>idle(t),Sleeping:t=>t.discarded,Pinned:t=>t.pinned,Audio:t=>t.audible||t.mutedInfo?.muted}
let prefs={...defaults}
const canSleep=t=>eligible(t,prefs)
const idle=t=>canSleep(t)&&t.lastAccessed>0&&Date.now()-t.lastAccessed>=3600000
function toast(message){
  const o=$('output')
  o.hidden=false;o.textContent=message
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>o.hidden=true,3500)
}
function age(ms,cls){
  const mins=Math.max(0,Math.floor((Date.now()-ms)/60000))
  const n=el('span',!ms?'Unknown':mins<1?'Just now':mins<60?mins+'m ago':mins<1440?Math.floor(mins/60)+'h ago':Math.floor(mins/1440)+'d ago',cls)
  n.title=ms?new Date(ms).toLocaleString():'No timestamp recorded for this tab'
  return n
}
function showDialog(title,message,ok,items=[],run){
  const d=$('#confirm')
  $('#question').textContent=title
  $('#detail').textContent=message
  $('#review').replaceChildren(...items.map(t=>el('div','• '+t.title)))
  $('form button').hidden=!run
  $('form .primary').textContent=ok
  d.returnValue=''
  d.onclose=()=>{if(d.returnValue==='ok')run?.()}
  d.showModal()
}
const memoryHelp='System RAM covers the whole device, including other apps. For per-process memory and CPU, open Chrome’s ⋮ menu → More tools → Task Manager. Several tabs can share a process.'
$('#info').onclick=()=>showDialog('System memory',memoryHelp,'Got it')
$('#help').onclick=()=>showDialog('Using Tabgrove',`Click a tab title to switch to it. Press / to search. Duplicates share an identical URL. Active means selected in a window.

Idle tabs have been inactive for at least an hour and are eligible for sleep. Sleeping unloads a page until you revisit it. Save any edits first.

Opened records creation in this session, including restored tabs. Earlier times may be unknown. Last active records when a tab became active in its window.

${memoryHelp}

The dashboard excludes itself. Opening times stay in Chrome’s session storage. Library items and aggregate reports stay on this device.`,'Got it')
async function ram(){
  try{
    const {capacity,availableCapacity}=await chrome.system.memory.getInfo()
    const gb=n=>(n/2**30).toFixed(1)+' GB'
    const used=capacity-availableCapacity, pct=Math.round(used/capacity*100)
    $('#ram').replaceChildren(el('span',pct+'%'),el('b',gb(used)),' / '+gb(capacity))
    $('progress').value=pct
    $('#free').textContent=gb(availableCapacity)+' available'
  }catch{$('#ram').textContent='Memory unavailable';$('progress').hidden=true;$('#free').textContent=''}
}
async function refresh(){
  const id=++revision
  const list=await chrome.tabs.query({})
  const times=await chrome.storage.session.get(list.map(t=>'opened'+t.id))
  if(id!==revision)return
  tabs=list.filter(t=>!t.incognito&&!isDashboard(t))
  const wins=[...new Set(tabs.map(t=>t.windowId))].sort((a,b)=>a-b)
  const counts=new Map()
  for(const t of tabs){
    t.url=t.pendingUrl||t.url||''
    counts.set(t.url,(counts.get(t.url)||0)+1)
    t.opened=times['opened'+t.id]
    t.win=wins.indexOf(t.windowId)+1
    try{t.host=new URL(t.url).hostname||t.url}catch{t.host=t.url}
    t.title=t.title||t.host||'Untitled'
  }
  for(const t of tabs)t.duplicate=t.url&&counts.get(t.url)>1
  const w=$('#windows'), prev=+w.value
  w.replaceChildren(new Option('All windows',''),...wins.map((v,i)=>new Option('Window '+(i+1),v)))
  if(wins.includes(prev))w.value=prev
  $('#stats').replaceChildren(...Object.entries({'Open tabs':tabs.length,Windows:wins.length,Sleeping:tabs.filter(filters.Sleeping).length,Duplicates:tabs.filter(filters.Duplicates).length}).map(([label,count])=>{
    const n=el('div',label);n.prepend(el('b',count));return n
  }))
  render()
}
function render(){
  const query=$('#search').value.trim().toLowerCase()
  const matches=tabs.filter(t=>(!$('#windows').value||t.windowId===+$('#windows').value)&&(t.title+' '+t.url).toLowerCase().includes(query))
  $('#filters').replaceChildren(...Object.entries(filters).map(([name,test])=>{
    const b=el('button',name)
    b.append(el('span',matches.filter(test).length))
    b.setAttribute('aria-pressed',name===filter)
    b.onclick=()=>{filter=name;render()}
    return b
  }))
  visible=matches.filter(filters[filter])
  visible.sort([(a,b)=>a.win-b.win||a.index-b.index,(a,b)=>b.lastAccessed-a.lastAccessed,(a,b)=>(a.opened||Infinity)-(b.opened||Infinity),(a,b)=>a.host.localeCompare(b.host)][$('#sort').selectedIndex])
  selected=new Set(visible.filter(t=>selected.has(t.id)).map(t=>t.id))
  $('#rows').replaceChildren(...visible.map(row))
  if(!visible.length)$('#rows').append(el('footer',tabs.length?'No tabs match these filters.':'Open another tab to see it here.'))
  $('#home > footer').textContent='Showing '+visible.length+' of '+tabs.length+' tabs · Tabgrove is excluded'
  if(filter==='Duplicates'){
    const extras=el('button','Select extra copies','extras')
    extras.title='Keep the most recently active copy per URL in this view. Also protect pinned, active and audible tabs.'
    extras.onclick=()=>{
      const kept=new Set()
      selected.clear()
      for(const t of [...visible].sort((a,b)=>b.lastAccessed-a.lastAccessed)){
        if(kept.has(t.url)&&!t.active&&!t.pinned&&!t.audible)selected.add(t.id)
        kept.add(t.url)
      }
      if(!selected.size)toast('No extra copies eligible in this view')
      render()
    }
    $('#filters').append(extras)
  }
  updateSelection()
  updateHealth()
}
function row(t){
  const r=el('div','','row'), check=el('input'), link=el('button','','site'), img=el('img'), name=el('span',t.title)
  check.type='checkbox';check.checked=selected.has(t.id);check.setAttribute('aria-label','Select '+t.title)
  check.onchange=()=>{if(check.checked)selected.add(t.id);else selected.delete(t.id);updateSelection()}
  img.alt=''
  img.src=chrome.runtime.getURL('/_favicon/?pageUrl='+encodeURIComponent(t.url)+'&size=32')
  name.append(el('small',t.host));link.append(img,name);link.title=t.title+'\n'+t.url
  link.onclick=()=>perform([t],async tab=>{
    await chrome.tabs.update(tab.id,{active:true})
    await chrome.windows.update(tab.windowId,{focused:true})
  })
  const status=t.discarded?'Sleeping':t.audible&&!t.mutedInfo?.muted?'Playing':t.active?'Active':t.frozen?'Frozen':'Loaded'
  const actions=el('div','','actions')
  function action(title,glyph,fn,on=false,disabled=false){
    const b=el('button','',on?'on':'')
    b.title=title;b.disabled=disabled;b.setAttribute('aria-label',title+' — '+t.title)
    icon(b,glyph,17);b.onclick=()=>perform([t],fn);actions.append(b)
  }
  const muted=t.mutedInfo?.muted
  action(t.pinned?'Unpin':'Pin','pin',tab=>chrome.tabs.update(tab.id,{pinned:!t.pinned}),t.pinned)
  action(muted?'Unmute':'Mute',muted?'muted':'sound',tab=>chrome.tabs.update(tab.id,{muted:!muted}),muted)
  action(canSleep(t)?'Sleep':'Sleep unavailable for this tab','moon',discard,false,!canSleep(t))
  action('Close','close',tab=>chrome.tabs.remove(tab.id))
  r.append(check,link,el('span','Window '+t.win,'win'),el('span',status,'status '+status),age(t.opened,'opened'),age(t.lastAccessed,'last'),actions)
  return r
}
function updateSelection(){
  $('#bulk').hidden=!selected.size
  $('#bulk strong').textContent=selected.size+' selected'
  $('#all').checked=!!selected.size&&selected.size===visible.length
  $('#all').indeterminate=!!selected.size&&!$('#all').checked
  $('#nap').disabled=!visible.some(t=>selected.has(t.id)&&canSleep(t))
}
async function discard(tab){
  if(!canSleep(tab)||!await chrome.tabs.discard(tab.id))throw Error('Unavailable')
}
async function perform(items,fn,bulk=false,onlyIdle=false){
  let failed=0
  for(const t of items){
    try{
      const tab=await chrome.tabs.get(t.id)
      if((tab.pendingUrl||tab.url)!==t.url||(onlyIdle&&!idle(tab)))throw Error('Tab changed')
      await fn(tab)
      if(bulk)selected.delete(t.id)
    }catch{failed++}
  }
  if(failed)toast('Could not update '+failed+' tab(s). They may have changed.')
  else if(bulk)toast('Updated '+items.length+' tab(s)')
  await refresh()
}
function review(close=false,onlyIdle=false){
  const items=visible.filter(t=>onlyIdle?idle(t):selected.has(t.id)&&(close||canSleep(t)))
  if(!items.length)return toast('No eligible idle tabs in this view. Idle starts after one hour.')
  const verb=close?'Close':'Sleep'
  showDialog(verb+' '+items.length+' tab(s)?',close?'Unsaved edits may be lost.':'These pages will reload when revisited. Save edits first. Active, pinned and audible tabs are skipped.',verb,items,()=>close?closeBatch(items):perform(items,discard,true,onlyIdle))
}
$('#all').onchange=()=>{selected=new Set($('#all').checked?visible.map(t=>t.id):[]);render()}
$('#clear').onclick=()=>{selected.clear();render()}
$('#nap').onclick=()=>review()
$('#sleep').onclick=()=>review(false,true)
$('#closeTabs').onclick=()=>review(true)
$('#refresh').onclick=async()=>{await Promise.all([ram(),refresh()]);toast('Updated')}
$('#search').oninput=$('#sort').onchange=$('#windows').onchange=render
document.onkeydown=e=>{
  if(e.key==='/'&&!e.metaKey&&!e.ctrlKey&&!$('dialog[open]')&&!$('#home').hidden&&document.activeElement!==$('#search')){
    e.preventDefault();$('#search').focus()
  }
}
let timer
for(const event of ['onCreated','onRemoved','onUpdated','onActivated','onReplaced','onMoved','onAttached']){
  chrome.tabs[event].addListener(()=>{clearTimeout(timer);timer=setTimeout(()=>{if(!document.hidden)refresh()},160)})
}
document.onvisibilitychange=()=>{if(!document.hidden){ram();refresh();if(page==='Library'||page==='Insights')navigate(page)}}
setInterval(()=>{if(!document.hidden)ram()},5000)
setInterval(()=>{if(!document.hidden)refresh()},60000)
