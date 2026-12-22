const key = id => 'opened'+id
chrome.tabs.onCreated.addListener(tab => chrome.storage.session.set({[key(tab.id)]:Date.now()}))
chrome.tabs.onRemoved.addListener(id => chrome.storage.session.remove(key(id)))
chrome.tabs.onReplaced.addListener(async (added,removed) => {
  const time = (await chrome.storage.session.get(key(removed)))[key(removed)]
  if(time) await chrome.storage.session.set({[key(added)]:time})
  await chrome.storage.session.remove(key(removed))
})

importScripts('shared.js')
async function launch(commands){
  const url=chrome.runtime.getURL('index.html')
  const view=(await chrome.tabs.query({})).find(isDashboard)
  if(!view)return chrome.tabs.create({url:url+(commands?'#commands':'')})
  await chrome.windows.update(view.windowId,{focused:true})
  await chrome.tabs.update(view.id,{active:true})
  if(commands)await chrome.runtime.sendMessage({type:'palette',id:view.id}).catch(()=>{})
}
chrome.action.onClicked.addListener(()=>launch(false))
chrome.commands.onCommand.addListener(()=>launch(true))

// Serialize storage updates across events and concurrent dashboard pages.
let tail=Promise.resolve()
function queue(fn){
  const result=tail.then(fn)
  tail=result.catch(console.warn)
  return result
}
const local=chrome.storage.local,session=chrome.storage.session
const getPrefs=async()=>({...defaults,...(await local.get('prefs')).prefs})
async function schedule(){
  if(!await chrome.alarms.get('minute'))await chrome.alarms.create('minute',{periodInMinutes:1})
  const {library=[]}=await local.get('library')
  for(const item of library)if(item.when)await arm(item)
}
function arm(item){
  return chrome.alarms.create('wake:'+item.id,{when:Math.max(Date.now()+500,item.when)})
}
async function restore(item){
  const remaining=[]
  for(const tab of item.pages){
    try{await chrome.tabs.create({url:tab.url,active:false})}catch{remaining.push(tab)}
  }
  return remaining
}
async function libraryAction(m){
  const {library=[]}=await local.get('library')
  if(m.type==='save'){
    const pages=m.pages.filter(t=>web(t)).map(({url,title})=>({url,title}))
    if(!pages.length)throw Error('Select a loaded HTTP or HTTPS page first.')
    const entry={pages,id:crypto.randomUUID(),name:m.name,time:Date.now(),when:m.when||0,kind:m.kind}
    await local.set({library:[entry,...library]})
    if(entry.when)await arm(entry)
    return entry.id
  }
  const item=library.find(x=>x.id===m.id)
  if(!item)return
  if(m.type==='wake'&&!item.when)return
  if(m.type==='restore'||m.type==='wake'){
    const remaining=await restore(item)
    if(item.kind==='Workspace'){
      if(remaining.length)throw Error('Some pages could not open.')
      return
    }
    if(remaining.length){
      item.pages=remaining
      item.when=0
      item.kind='Parked'
      await local.set({library})
      throw Error('Unopened pages are in Parked.')
    }
  }
  await local.set({library:library.filter(x=>x.id!==m.id)})
  await chrome.alarms.clear('wake:'+m.id)
}

function siteStat(day,site){
  if(!Object.hasOwn(day.sites,site))Object.defineProperty(day.sites,site,{value:{ms:0,visits:0,opens:0},enumerable:true})
  return day.sites[site]
}
const emptyDay=()=>({sites:{},hours:Array(24).fill(0),peak:0,slept:0})
async function sample({minute=false,slept=0}={}){
  const p=await getPrefs()
  const now=Date.now(),day=dayKey(now)
  const {days={},history=[]}=await local.get(minute?['days','history']:['days'])
  const today=days[day]??=emptyDay()
  const cutoff=new Date(now)
  cutoff.setDate(cutoff.getDate()-29)
  for(const key of Object.keys(days))if(key<dayKey(+cutoff))delete days[key]
  const list=(await chrome.tabs.query({})).filter(t=>!t.incognito&&!isDashboard(t))
  today.slept+=slept
  if(p.track){
    const {focus}=await session.get('focus')
    if(focus&&days[dayKey(focus.at)]){
      const prev=days[dayKey(focus.at)]
      const delta=Math.max(0,Math.min(now-focus.at,75000))
      const stat=prev.sites[focus.site]
      if(stat){stat.ms+=delta;prev.hours[new Date(focus.at).getHours()]+=delta}
    }
    const win=await chrome.windows.getLastFocused().catch(()=>({focused:false}))
    const active=win.focused&&list.find(t=>t.windowId===win.id&&t.active&&web(t))
    if(active&&await chrome.idle.queryState(60)==='active'){
      const site=hostOf(active.url)
      const stat=siteStat(today,site)
      if(!focus||focus.id!==active.id||focus.site!==site)stat.visits++
      await session.set({focus:{id:active.id,site,at:now}})
    }else await session.remove('focus')
  }
  today.peak=Math.max(today.peak,list.length)
  if(p.track){
    const {known={}}=await session.get('known')
    const current={}
    for(const t of list){
      if(t.pendingUrl){if(known[t.id])current[t.id]=known[t.id];continue}
      if(!web(t))continue
      const site=hostOf(t.url)
      current[t.id]=site
      if(known[t.id]!==site)(siteStat(today,site)).opens++
    }
    await session.set({known:current})
  }
  if(minute){
    const {capacity,availableCapacity}=await chrome.system.memory.getInfo()
    const pct=100*(1-availableCapacity/capacity)
    history.push([now,+pct.toFixed(2)])
    await local.set({history:history.filter(([at])=>now-at<86400000).slice(-1440)})
    if(p.alerts&&pct>=p.alerts&&now-((await local.get('warned')).warned||0)>1800000&&await chrome.permissions.contains({permissions:['notifications']})){
      await chrome.notifications.create({type:'basic',iconUrl:'128.png',title:'System memory is high',message:Math.round(pct)+'% of device RAM is in use. Review tabs in Tabgrove.'}).catch(console.warn)
      await local.set({warned:now})
    }
    if(p.sleep){
      for(const t of list){
        if(!eligible(t,p)||!t.lastAccessed||now-t.lastAccessed<p.sleep*60000)continue
        try{
          const fresh=await chrome.tabs.get(t.id)
          if(eligible(fresh,p)&&now-fresh.lastAccessed>=p.sleep*60000)await chrome.tabs.discard(t.id)
        }catch{/* The tab may already have closed. */}
      }
    }
  }
  await local.set({days})
}
chrome.runtime.onMessage.addListener((m,sender,reply)=>{
  if(sender.id!==chrome.runtime.id||m.type==='palette')return
  queue(async()=>{
    if(m.type==='prefs'){
      await local.set({prefs:m.prefs})
      if(!m.prefs.track)await session.remove(['focus','known'])
      return sample()
    }
    if(m.type==='reset'){
      await session.remove(['focus','known'])
      return local.remove(['days','history','warned'])
    }
    if(m.type==='sample')return sample()
    return libraryAction(m)
  }).then(value=>reply({value}),err=>reply({error:err.message}))
  return true
})
chrome.alarms.onAlarm.addListener(a=>{
  if(a.name==='minute')queue(()=>sample({minute:true}))
  if(a.name.startsWith('wake:'))queue(()=>libraryAction({type:'wake',id:a.name.slice(5)}))
})
chrome.notifications?.onClicked.addListener(()=>launch(false))
chrome.runtime.onInstalled.addListener(()=>queue(async()=>{await schedule();await sample({minute:true})}))
chrome.runtime.onStartup.addListener(()=>queue(schedule))
let pending
function changed(){
  clearTimeout(pending)
  pending=setTimeout(()=>queue(()=>sample()),350)
}
chrome.tabs.onCreated.addListener(changed)
chrome.tabs.onRemoved.addListener(changed)
chrome.tabs.onActivated.addListener(changed)
chrome.windows.onFocusChanged.addListener(changed)
chrome.idle.onStateChanged.addListener(changed)
chrome.tabs.onUpdated.addListener((id,change,tab)=>{
  if(change.discarded&&!tab.incognito)queue(()=>sample({slept:1}))
  else if(change.url||change.status==='complete')changed()
})
