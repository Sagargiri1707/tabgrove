const view=$('#view'), sheet=$('#sheet'), bodyBox=$('#body')
const button=(label,fn,cls='')=>{
  const b=el('button',label,cls)
  b.onclick=fn
  return b
}
function box(cls,...children){
  const n=el('div','',cls)
  n.append(...children)
  return n
}
const line=(...children)=>box('line',...children)
const card=(title,...children)=>box('block',el('h3',title),...children)
const text=message=>el('p',message)
function field(label,type='text',value=''){
  const n=el('input')
  n.type=type;n.value=value;n.placeholder=label;n.setAttribute('aria-label',label)
  return n
}
function modal(title,...contents){
  $('#sheetTitle').textContent=title
  bodyBox.replaceChildren(...contents)
  if(!sheet.open)sheet.showModal()
  sheet.scrollTop=0
}
$('#dismiss').onclick=()=>sheet.close()
function notice(msg){
  if(sheet.open)bodyBox.prepend(text(msg))
  else toast(msg)
}
window.addEventListener('unhandledrejection',e=>notice(e.reason?.message||'Could not complete this action.'))
async function request(type,args={}){
  const r=await chrome.runtime.sendMessage({type,...args})
  if(r?.error)throw Error(r.error)
  return r?.value
}
const chosen=()=>visible.filter(t=>selected.has(t.id))
const pagesOf=list=>list.filter(web).map(({title,url,id,windowId,lastAccessed})=>({title,url,id,windowId,lastAccessed}))
function listing(pages){
  const d=el('details')
  d.append(el('summary',pages.length+' pages'))
  for(const t of pages)d.append(el('div',t.title+' · '+hostOf(t.url)))
  return d
}
let page='Tabs',epoch=0
async function navigate(name){
  page=name
  const token=++epoch
  document.querySelectorAll('[data-page]').forEach(b=>b.classList.toggle('current',b.dataset.page===page))
  $('#home').hidden=name!=='Tabs'
  view.hidden=!$('#home').hidden
  view.replaceChildren(el('h1',name))
  if(name==='Tabs')await refresh()
  if(name==='Library')await library(token)
  if(name==='Insights')await insights(token)
  if(name==='Settings')settings()
}
document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>navigate(b.dataset.page))
function safeExtra(list){
  const seen=new Set()
  return [...list].sort((a,b)=>b.lastAccessed-a.lastAccessed).filter(t=>{
    const duplicate=seen.has(t.url)
    seen.add(t.url)
    return duplicate&&web(t)&&!t.active&&!t.pinned&&!t.audible&&!belongs(t.host,prefs.protect)
  })
}
function health(){
  const extra=safeExtra(tabs), stale=tabs.filter(t=>eligible(t,prefs)&&Date.now()-t.lastAccessed>=86400000)
  const inactive=tabs.filter(idle)
  const score=100-Math.round(100*(.45*extra.length+.35*inactive.length+.2*stale.length)/Math.max(1,tabs.length))
  return {score,extra,stale,inactive}
}
function updateHealth(){
  $('#health').textContent='Tab health  '+health().score+' / 100'
}
function cleanup(){
  const {score,extra,stale,inactive}=health()
  const option=(title,list,fn)=>{
    const btn=button('Review',()=>{sheet.close();fn(list)})
    btn.disabled=!list.length
    return line(el('strong',list.length+' '+title),btn)
  }
  modal('Tab health · '+score+'/100',text('Across all windows. The score subtracts the share of extra copies (45%), eligible idle tabs (35%) and day-old idle tabs (20%). Counts can overlap.'),
    option('extra copies',extra,list=>confirmTabs(list,true)),
    option('idle for an hour',inactive,list=>confirmTabs(list,false,true)),
    option('unused for a day',stale,list=>saveDialog('Parked',list)),
    el('small','Active, pinned, audible and protected sites are excluded from recommendations.'))
}
function confirmTabs(items,close=false,onlyIdle=false){
  if(!items.length)return toast('No eligible tabs.')
  const verb=close?'Close':'Sleep'
  showDialog(verb+' '+items.length+' tabs?',close?'Review these extra copies. Unsaved changes can be lost.':'Pages reload when revisited. Save any edits first.',verb,items,()=>close?closeBatch(items,true):perform(items,discard,true,onlyIdle))
}
$('#health').onclick=cleanup
$('#light').onclick=()=>confirmTabs(tabs.filter(canSleep))
function saveDialog(kind,list){
  const pages=pagesOf(list)
  if(!pages.length)return notice('Choose loaded HTTP or HTTPS tabs.')
  const snooze=kind==='Snoozed',keep=kind==='Workspace'
  const name=field('Collection name','text',suggestName(pages))
  const date=new Date()
  date.setDate(date.getDate()+1);date.setHours(9,0,0,0)
  const wake=field('Reopen at','datetime-local',dayKey(+date)+'T09:00')
  const save=button(keep?'Save workspace':'Save and close',async()=>{
    const when=snooze?Date.parse(wake.value):0
    if(snooze&&!(when>Date.now()+1000))return notice('Choose a future time.')
    if(!name.value.trim())return notice('Enter a name.')
    save.disabled=true
    try{
      await request('save',{pages,name:name.value.trim(),kind,when})
      sheet.close()
      if(!keep)await perform(pages,t=>chrome.tabs.remove(t.id),true)
      else toast('Workspace saved to Library')
    }finally{save.disabled=false}
  },'primary')
  modal(kind==='Workspace'?'Save workspace':snooze?'Snooze tabs':'Park tabs',
    text(keep?'Save these URLs locally and reopen them together later.':'Save URLs locally, then close these tabs. Save edits first. Form state is not stored.'),
    listing(pages),name,...(prefs.ai?[button('Suggest name with AI',()=>aiName(name,pages))]:[]),
    ...(snooze?[text('Reopen at local time, or when Chrome next starts.'),wake]:[]),save)
}
$('#save').onclick=()=>saveDialog('Workspace',tabs)
for(const [id,kind] of Object.entries({store:'Workspace',park:'Parked',snooze:'Snoozed'})){
  $('#'+id).onclick=()=>saveDialog(kind,chosen())
}
async function library(token){
  const [{library=[]},closed]=await Promise.all([chrome.storage.local.get('library'),chrome.sessions.getRecentlyClosed({maxResults:20})])
  if(token!==epoch)return
  const grid=box('grid')
  view.append(line(text('Saved pages stay on this device. Switch window opens a dedicated workspace window or focuses its existing one.'),button('Save all open sites',()=>{navigate('Tabs');saveDialog('Workspace',tabs)},'primary')),grid)
  if(!library.length)grid.append(card('No saved pages yet',text('Select tabs to save a workspace, park them for later or schedule a return.')))
  for(const item of library){
    const apply=async type=>{
      await request(type,{id:item.id})
      await navigate('Library')
    }
    const open=button(item.kind==='Workspace'?'Open workspace':'Restore now',async()=>{open.disabled=true;try{await apply('restore')}finally{open.disabled=false}})
    grid.append(card(item.name,el('small',item.kind+' · '+new Date(item.when||item.time).toLocaleString()),listing(item.pages),
      line(open,...(item.kind==='Workspace'?[button('Switch window',()=>switchWorkspace(item))]:[]),button('Delete',()=>showDialog('Delete saved pages?',item.name,'Delete',item.pages,()=>apply('delete')),'danger'))))
  }
  const recent=card('Recently closed',text('Restore tabs or windows from Chrome’s recent sessions.'))
  for(const entry of closed){
    const item=entry.tab||entry.window||entry.group
    if(!item?.sessionId||isDashboard(item))continue
    const name=item.title||((item.tabs||[]).length+' tabs in window')
    recent.append(line(el('span',name),button('Restore',async()=>{
      await chrome.sessions.restore(item.sessionId)
      navigate('Library')
    })))
  }
  view.append(recent)
}
async function groupPages(list,topic=false){
  const pages=list.filter(t=>web(t)&&!t.pinned&&t.groupId===-1)
  if(!pages.length)return notice('Choose unpinned, ungrouped sites.')
  const names=topic?await topics(pages):pages.map(t=>t.host.replace(/^www\./,''))
  const groups=new Map()
  pages.forEach((t,i)=>{
    const key=t.windowId+' '+names[i]
    if(!groups.has(key))groups.set(key,{title:names[i],pages:[]})
    groups.get(key).pages.push(t)
  })
  const plans=[...groups.values()].filter(g=>g.pages.length>1)
  if(!plans.length)return notice('No matching pairs of ungrouped tabs in the same window.')
  modal('Review groups',text('Only unpinned, ungrouped tabs in the same window are combined.'),
    ...plans.map(g=>card(g.title,listing(g.pages))),button('Create groups',async()=>{
      sheet.close()
      for(const g of plans){
        const ids=[]
        for(const t of g.pages){
          const live=await chrome.tabs.get(t.id).catch(()=>null)
          if(live?.url===t.url&&!live.pendingUrl&&!live.pinned&&live.groupId===-1&&live.windowId===t.windowId)ids.push(t.id)
        }
        if(ids.length<2)continue
        const id=await chrome.tabs.group({tabIds:ids,createProperties:{windowId:g.pages[0].windowId}})
        await chrome.tabGroups.update(id,{title:g.title})
      }
      toast('Groups created')
    },'primary'))
}
async function merge(){
  const current=await chrome.windows.getCurrent()
  const wins=await chrome.windows.getAll({windowTypes:['normal']})
  const items=tabs.filter(t=>wins.some(w=>w.id===t.windowId&&w.id!==current.id&&!w.incognito))
  if(!items.length)return notice('No other normal windows to merge.')
  sheet.close()
  showDialog('Merge windows here?','This moves tabs into this window. Existing groups on moved tabs are removed. Empty windows will close.','Merge',items,()=>perform(items,t=>chrome.tabs.move(t.id,{windowId:current.id,index:-1}),true))
}
function organize(list=tabs){
  modal('Organize tabs',text('Grouping works within each window. Existing groups are preserved.'),
    button('Group by website',()=>groupPages(list),'result'),
    button(prefs.ai?'Group by topic with AI':'Group by topic using keywords',()=>groupPages(list,true),'result'),
    ...(list===tabs?[button('Merge other windows here',merge,'result')]:[]))
}
$('#group').onclick=()=>organize(chosen())
$('#organize').onclick=()=>organize()
function palette(){
  const input=field('Type a command or tab title','search'),results=box('stack')
  const commands=[...['Tabs','Library','Insights','Settings'].map(n=>[n,()=>navigate(n)]),['Review cleanup',cleanup],['Lightweight mode',()=>$('#light').click()],['Organize tabs',()=>organize()],['Save workspace',()=>$('#save').click()],['Ask tabs',askTabs],...tabs.map(t=>[t.title+' · '+t.host,()=>perform([t],async tab=>{await chrome.windows.update(tab.windowId,{focused:true});await chrome.tabs.update(tab.id,{active:true})})])]
  input.oninput=()=>results.replaceChildren(...commands.filter(([name])=>name.toLowerCase().includes(input.value.toLowerCase())).slice(0,30).map(([name,action])=>button(name,()=>{sheet.close();action()},'result')))
  input.onkeydown=e=>{if(e.key==='Enter')results.firstChild?.click();if(e.key==='ArrowDown')results.firstChild?.focus()}
  modal('Commands',input,results)
  input.oninput();input.focus()
}
$('#commands').onclick=palette
document.addEventListener('keydown',e=>{
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'&&!$('dialog[open]')){e.preventDefault();palette()}
})
chrome.runtime.onMessage.addListener(m=>{
  if(m.type==='palette')chrome.tabs.getCurrent().then(t=>{if(t?.id===m.id)palette()})
})
chrome.storage.onChanged.addListener((changes,area)=>{
  if(area!=='local')return
  if(changes.prefs){prefs={...defaults,...changes.prefs.newValue};applyTheme();refresh()}
  if(changes.library&&page==='Library')navigate(page)
  if(changes.history&&page==='Insights')navigate(page)
})
document.addEventListener('DOMContentLoaded',async()=>{
  prefs={...defaults,...(await chrome.storage.local.get('prefs')).prefs}
  applyTheme()
  ram()
  await navigate('Tabs')
  if(location.hash==='#commands')palette()
})

// Keep the last cleanup in session memory, separate from persistent saved pages.
async function closeBatch(items,protect=false){
  const closed=[]
  await perform(items,async tab=>{
    if(protect&&(tab.active||tab.pinned||tab.audible||belongs(hostOf(tab.url),prefs.protect)))throw Error()
    await chrome.tabs.remove(tab.id)
    if(web(tab))closed.push({url:tab.url,title:tab.title})
  },true)
  if(closed.length){
    await chrome.storage.session.set({undo:closed})
    showUndo(closed)
    toast('Closed '+closed.length+' web tabs. Undo is available.')
  }
}
function showUndo(pages=[]){
  $('#undo').hidden=!pages.length
  $('#undo').textContent='Undo close ('+pages.length+')'
}
$('#undo').onclick=async()=>{
  const {undo=[]}=await chrome.storage.session.get('undo')
  showDialog('Reopen last cleanup?','Reopen these URLs in the current window.','Reopen',undo,async()=>{
    const remaining=[]
    for(const t of undo){
      try{await chrome.tabs.create({url:t.url,active:false})}catch{remaining.push(t)}
    }
    await chrome.storage.session.set({undo:remaining})
    showUndo(remaining)
  })
}
chrome.storage.session.get('undo').then(s=>showUndo(s.undo))
chrome.storage.onChanged.addListener((data,area)=>{if(area==='session'&&data.undo)showUndo(data.undo.newValue)})
async function switchWorkspace(item){
  const key='workspace'+item.id
  const id=(await chrome.storage.session.get(key))[key]
  if(id&&await chrome.windows.get(id).catch(()=>null)){
    await chrome.windows.update(id,{focused:true})
    return
  }
  const win=await chrome.windows.create({url:item.pages.map(p=>p.url)})
  await chrome.storage.session.set({[key]:win.id})
}
async function focusMode(){
  const {focusGroups=[]}=await chrome.storage.session.get('focusGroups')
  if(focusGroups.length){
    for(const {id,ids} of focusGroups){
      const members=(await chrome.tabs.query({groupId:id})).filter(t=>ids.includes(t.id))
      if(members.length)await chrome.tabs.ungroup(members.map(t=>t.id))
    }
    await chrome.storage.session.remove('focusGroups')
    return
  }
  const list=tabs.filter(t=>web(t)&&!t.pinned&&!t.active&&t.groupId===-1&&belongs(t.host,prefs.distracting))
  if(!list.length)return toast('Set distracting domains in Settings. Only ungrouped, unpinned background tabs can be tucked away.')
  showDialog('Start focus mode?','Collapse distracting tabs into a group in each window. End focus to ungroup them.','Start focus',list,async()=>{
    const groups=[]
    for(const windowId of new Set(list.map(t=>t.windowId))){
      const ids=(await chrome.tabs.query({windowId})).filter(t=>!t.active&&!t.pinned&&t.groupId===-1&&list.some(x=>x.id===t.id&&x.url===t.url)).map(t=>t.id)
      if(!ids.length)continue
      const id=await chrome.tabs.group({tabIds:ids,createProperties:{windowId}})
      groups.push({id,ids})
      await chrome.storage.session.set({focusGroups:groups})
      await chrome.tabGroups.update(id,{title:'For later',collapsed:true})
    }
  })
}
function focusLabel(groups){$('#focus').textContent=groups?.length?'End focus':'Focus mode'}
$('#focus').onclick=focusMode
chrome.storage.session.get('focusGroups').then(s=>focusLabel(s.focusGroups))
chrome.storage.onChanged.addListener((data,area)=>{if(area==='session'&&data.focusGroups)focusLabel(data.focusGroups.newValue)})
