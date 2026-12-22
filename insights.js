const themeButton=$('#theme')
function applyTheme(){
  const dark=prefs.theme==='Dark'
  const changed=document.documentElement.classList.contains('dark')!==dark
  document.documentElement.classList.toggle('dark',dark)
  themeButton.title=dark?'Switch to light mode':'Switch to dark mode'
  themeButton.setAttribute('aria-label',themeButton.title)
  themeButton.replaceChildren()
  icon(themeButton,dark?'sun':'moon',19)
  const appearance=$('#view select[aria-label="Appearance"]')
  if(appearance)appearance.value=dark?'Dark':'Light'
  if(changed&&page==='Insights')navigate(page)
}
themeButton.onclick=async()=>{
  const theme=prefs.theme==='Dark'?'Light':'Dark'
  await chrome.storage.local.set({prefs:{...prefs,theme}})
}
function settings(){
  const inputs={}
  function setting(key,title,options){
    const n=options?el('select'):typeof prefs[key]==='boolean'?field(title,'checkbox'):el('textarea')
    n.setAttribute('aria-label',title)
    if(options)for(const [val,name] of options)n.add(new Option(name,val))
    if(n.type==='checkbox')n.checked=prefs[key]
    else n.value=key==='theme'&&prefs.theme!=='Dark'?'Light':prefs[key]
    inputs[key]=n
    return box(n.type==='checkbox'?'line':'field',el('span',title),n)
  }
  const save=button('Save settings',async()=>{
    const next={...prefs}
    for(const [k,n] of Object.entries(inputs)){
      next[k]=n.type==='checkbox'?n.checked:typeof defaults[k]==='number'?Number(n.value):n.value
    }
    if(next.alerts&&!await chrome.permissions.request({permissions:['notifications']}))return toast('Allow notifications or turn alerts off.')
    await request('prefs',{prefs:next})
    prefs=next
    applyTheme()
    toast('Settings saved')
  },'primary')
  view.append(box('grid',
    card('Memory management',setting('sleep','Auto-sleep after',[[0,'Off'],[15,'15 minutes'],[30,'30 minutes'],[60,'1 hour']]),
      text('Unloads background pages. Save edits first. Active, pinned and audible tabs are skipped.'),
      setting('protect','Never sleep these domains'),el('small','Enter domains separated by commas or spaces. Subdomains are included.'),
      setting('alerts','Notify at system RAM usage',[[0,'Off'],[75,'75%'],[80,'80%'],[85,'85%'],[90,'90%'],[95,'95%']]),el('small','At most once every 30 minutes.')),
    card('Browsing insights',setting('track','Track website activity locally'),
      text('Store domain totals and hourly activity for 30 days. Time counts the focused tab while the device is active.'),
      setting('productive','Productive domains'),setting('distracting','Distracting domains'),el('small','Use bare domains, such as docs.google.com, youtube.com.'),
      button('Clear report data',()=>showDialog('Clear report data?','Deletes local RAM history, activity, sleep and peak counts. Saved pages remain.','Clear',[],async()=>{await request('reset');toast('Reports cleared')}),'danger')),
    card('Appearance and AI',setting('theme','Appearance',['Light','Dark'].map(v=>[v,v])),
      setting('ai','Use Chrome’s on-device AI'),
      text('Chrome may download a model on first use. Titles and extracted article text are processed locally. When unavailable, Tabgrove uses keyword matches and extracts.'),
      el('strong','New Tab page'),text(chrome.runtime.getManifest().chrome_url_overrides?'This edition replaces New Tab.':'This edition opens from the toolbar. Use the New Tab edition to replace Chrome’s New Tab page.'))),save)
}
const duration=ms=>ms>=3600000?Math.floor(ms/3600000)+'h '+Math.floor(ms/60000)%60+'m':ms>=60000?Math.floor(ms/60000)+'m':Math.round(ms/1000)+'s'
function chart(samples){
  const canvas=el('canvas','','chart')
  canvas.width=980;canvas.height=230
  const c=canvas.getContext('2d')
  c.font='20px sans-serif';c.fillStyle=document.documentElement.classList.contains('dark')?'#d4c2af':'#597268'
  for(const tick of [0,50,100]){
    const y=202-tick*1.8
    c.fillText(tick+'%',0,y+6)
    c.fillRect(65,y,910,1)
  }
  const start=samples[0][0],span=Math.max(60000,samples.at(-1)[0]-start)
  c.strokeStyle=c.fillStyle=prefs.theme==='Dark'?'#ffbd80':'#1e8967';c.lineWidth=4
  samples.forEach(([at,pct],i)=>{
    const x=70+900*(at-start)/span,y=202-pct*1.8
    if(!i||at-samples[i-1][0]>150000)c.moveTo(x,y)
    else c.lineTo(x,y)
    c.fillRect(x-3,y-3,6,6)
  })
  c.stroke()
  canvas.setAttribute('aria-label','System memory history, latest '+samples.at(-1)[1]+'%')
  return canvas
}
let period=7
async function insights(token){
  await request('sample')
  const {days={},history=[]}=await chrome.storage.local.get(['days','history'])
  if(token!==epoch)return
  const dates=Array.from({length:period},(_,i)=>{
    const d=new Date();d.setDate(d.getDate()+i-period+1);return dayKey(+d)
  })
  const sites=new Map(),totals={Productive:0,Distracting:0,Other:0}
  const daily=card('Daily report',el('small','Date · peak tabs · unloads · focused time'))
  const heat=box('heat',el('span','Hour'))
  for(let i=0;i<24;i++)heat.append(el('span',i%6?'':i+'h'))
  for(const date of dates){
    const {sites:data={},hours=Array(24).fill(0),peak=0,slept=0}=days[date]||{}
    for(const [name,stat] of Object.entries(data)){
      const site=sites.get(name)||{ms:0,visits:0,opens:0}
      for(const k of Object.keys(site))site[k]+=stat[k]
      sites.set(name,site)
      totals[belongs(name,prefs.productive)?'Productive':belongs(name,prefs.distracting)?'Distracting':'Other']+=stat.ms
    }
    daily.append(line(date.slice(5),days[date]?peak+' peak · '+slept+' unloaded · '+duration(hours.reduce((a,b)=>a+b,0)):'No samples'))
    heat.append(el('span',date.slice(5)))
    hours.forEach((ms,h)=>{
      const tile=el('i')
      tile.style.background=(prefs.theme==='Dark'?'rgba(255,188,119,':'rgba(18,116,79,')+(.07+.93*Math.min(1,ms/3600000))+')'
      tile.title=date+' '+h+':00 · '+duration(ms)
      heat.append(tile)
    })
  }
  const samples=history.filter(([at])=>Date.now()-at<=86400000)
  const range=button(period===7?'Show today':'Show this week',()=>{period=period===7?1:7;navigate('Insights')})
  const memory=card('System RAM · last 24 hours',samples.length?chart(samples):text('Waiting for the next minute sample.'))
  if(samples.length)memory.append(line(new Date(samples[0][0]).toLocaleTimeString(),samples.at(-1)[1]+'% at '+new Date(samples.at(-1)[0]).toLocaleTimeString()))
  view.append(line(text(period===7?'Last seven days':'Today'),range),box('grid',memory,daily))
  if(!prefs.track)view.append(card('Website tracking is off',text('Enable it in Settings to record future domain activity.'),button('Open settings',()=>navigate('Settings'))))
  if(sites.size){
    const ranking=card('Most visited sites',el('small','Visits count focus changes. Opens count tabs arriving at a domain, including those present when tracking starts.'))
    const order=[...sites].sort((a,b)=>b[1].visits-a[1].visits||b[1].ms-a[1].ms)
    for(const [name,s] of order)ranking.append(line(name,s.visits+' visits · '+duration(s.ms)))
    const repeats=card('Frequently reopened sites')
    for(const [name,s] of order.sort((a,b)=>b[1].opens-a[1].opens).filter(([,s])=>s.opens>1))repeats.append(line(name,s.opens+' opens'))
    if(repeats.children.length===1)repeats.append(text('No repeat opens yet.'))
    view.append(card('Focused time by hour',heat,line(...Object.entries(totals).map(([k,v])=>el('strong',k+' · '+duration(v))))),box('grid',ranking,repeats))
  }
  const oldest=card('Longest inactive',el('small','Background tabs ordered by their last activation.'))
  for(const t of tabs.filter(t=>!t.active&&t.lastAccessed).sort((a,b)=>a.lastAccessed-b.lastAccessed).slice(0,5))oldest.append(line(t.title,age(t.lastAccessed)))
  view.append(oldest)
}
