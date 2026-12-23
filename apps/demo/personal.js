'use strict';
const prompts={
 about:['Self-reflection','When do I feel most like myself?','A moment that felt right','What was I doing? Who was there? What did I notice about myself?'],
 people:['Relationship','What do I want to remember about someone?','A person or a shared moment','What brought us together? What matters to them? What would I like to do together next?'],
 memories:['Memory','Which moment would I like to revisit in ten years?','A memory worth keeping','Where was I? What could I see, hear or smell? Why has this stayed with me?'],
 tastes:['Preference','What have I changed my mind about lately?','Something I like or dislike','What do I prefer now? When does that change? Which example captures my taste?'],
 ideas:['Idea','What would I try if I had a free afternoon?','An idea to explore','Where did the idea come from? What would I make? What is the smallest way to try it?'],
 life:['Everyday life','Which small ritual makes my day better?','A routine worth keeping','When do I do it? How do I feel afterward? What makes it easier to keep doing it?']
};
function workspaceButton(){
 return `<button class="switcher" data-act="spaces" aria-label="Switch workspace, ${activeTitle()}" aria-haspopup="dialog"><span class="wsicon">${icon(workIcons[view],16)}</span><span>${activeTitle()}</span>${icon('ChevronDown',15)}</button>`;
}
function workspaceMenu(){
 const groups=vault.domain.collections;
 const descriptions={personal:'Self-knowledge, people, memories, tastes and ideas',domain:'Explore your subjects and study notes separately',connected:'See personal notes and chosen subjects together'};
 modal('spaces','Switch Workspace',`<div class="workOptions">${Object.keys(workNames).map(key=>`<button data-act="workspace" data-id="${key}" class="workOption ${key===view?'chosen':''}"><span class="wsicon">${icon(workIcons[key],21)}</span><span><b>${workNames[key]}</b><small>${descriptions[key]}</small></span>${key===view?icon('Check',18):icon('ChevronRight',17)}</button>`).join('')}</div>
 <div class="row prefRow"><div><b>Connected domains</b><small>${vault.included.length} of ${groups.length} collections included</small></div>${btn('configure','','Choose domains','linkbutton')}</div>
 <label class="row prefRow"><div><b>Personal examples</b><small>Show the fictional notes in Personal and Connected.</small></div><input type="checkbox" id="examples" ${vault.examples?'checked':''}></label>
 <p class="hint">This browser remembers your last workspace. Switching views keeps notes in their original workspace.</p>`,'','workspaceModal');
}
function configureSpaces(){
 const groups=vault.domain.collections;
 modal('configure','Choose Domains',`<p class="hint">Select which Domain Knowledge collections to include with Personal in the Connected workspace. You can change this anytime.</p>
 <div class="configHead"><b>Domain Knowledge</b>${btn('select-all','','Select all','linkbutton')}</div>
 <div class="domainChecks">${groups.map(c=>`<label class="checkrow">${folder(c)}<span>${esc(c.name)}</span><input type="checkbox" value="${c.id}" ${vault.included.includes(c.id)?'checked':''}></label>`).join('')}</div>`,foot('apply-domains','Open Connected','','','spaces','Back'));
}
function applyDomains(){
 const list=$$('.domainChecks input:checked').map(i=>i.value);
 if(!list.length){error('Choose at least one domain, or open Personal on its own.');return}
 vault.included=list;switchWorkspace('connected');
}
function showPrompts(){
 modal('reflect','Reflect',`<p class="hint">Pick a question to start a dated note in Personal. You can change the date to record a past event.</p><div class="promptGrid">${Object.entries(prompts).filter(([id])=>group(id)).map(([id,[type,question]])=>`<button class="promptTile" data-act="prompt" data-id="${id}" style="--accent:${group(id).color}"><span>${icon(group(id).icon,18)}${type}</span><b>${question}</b></button>`).join('')}</div>`,'','medium');
}
function startPrompt(id){
 const [type,prompt,name,hint]=prompts[id];
 editNote(null,id);
 $('#editTitle').placeholder=name;
 $('#editBody').placeholder=hint;
 $('.modalHead h2').textContent=type;
 $('.editor').insertAdjacentHTML('beforebegin',`<p class="promptQuestion">${esc(prompt)}</p>`);
}
function exampleMark(n){return n.example&&owner(n)==='personal'?'<span class="exampleMark" title="This note belongs to the fictional sample collection">Example</span>':''}
function dateLine(n){
 if(!n.date||!/^\d{4}-\d{2}-\d{2}$/.test(n.date))return '';
 return timeText(n.date+'T12:00:00');
}
function renderTimeline(){
 const ns=db.nodes.filter(n=>dateLine(n));
 const years=[...new Set(ns.map(n=>n.date.slice(0,4)))].sort().reverse();
 const collections=db.collections.filter(c=>ns.some(n=>n.c===c.id));
 if(!years.includes(ui.timelineYear))ui.timelineYear='';
 if(!collections.some(c=>c.id===ui.timelineFilter))ui.timelineFilter='';
 main.innerHTML=`<div class="scrollPage"><div class="notesPage chronology">
 <div class="pagehead"><div><h2>Life Timeline</h2><p class="hint">A look back through your dated notes, by the day they happened.</p></div>${btn('prompt','Camera','Add memory','btn','memories',17)}</div>
 <div class="timeControls"><select aria-label="Filter timeline by collection" id="timelineCollection"><option value="">All collections</option>${collections.map(c=>`<option value="${c.id}" ${ui.timelineFilter===c.id?'selected':''}>${esc(c.name)}</option>`).join('')}</select><select aria-label="Filter timeline by year" id="timelineYear"><option value="">All years</option>${years.map(y=>`<option ${ui.timelineYear===y?'selected':''}>${y}</option>`).join('')}</select></div>
 <div id="timeList"></div></div></div>`;
 const shown=ns.filter(n=>(!ui.timelineYear||n.date.startsWith(ui.timelineYear))&&(!ui.timelineFilter||n.c===ui.timelineFilter)).sort((a,b)=>b.date.localeCompare(a.date));
 let prev='';
 $('#timeList').innerHTML=shown.map(n=>{
  const year=n.date.slice(0,4),head=year===prev?'':`<h3 class="timeYear">${year}</h3>`;prev=year;
  return head+`<div class="timeRow" style="--accent:${shade(n)}"><time>${new Date(n.date+'T12:00:00').toLocaleDateString('en-US',{day:'numeric',month:'short'})}</time><div class="timeDot">${icon(kind(n).icon,18)}</div><article class="timeCard"><div class="row"><button class="noteGroup" data-act="collection" data-id="${n.c}">${esc(kind(n).name)}</button>${exampleMark(n)}${starBtn(n)}</div><button data-act="open" data-id="${n.id}" class="cardTitle"><h3>${esc(n.title)}</h3><span class="preview">${esc(n.body.split('\n')[0].replace(/[\[\]*#_]/g,''))}</span></button><div class="timeFooter">${btn('peek','Waypoints','View in graph','linkbutton',n.id,15)}<small>${related(n.id).length} ${related(n.id).length===1?'connection':'connections'}</small></div></article></div>`
 }).join('')||'<div class="blank">No dated notes here yet. Try another year or add a memory.</div>';
}
function bridges(){
 return db.links.filter(([a,b])=>owner(note(a))!==owner(note(b)));
}
function crossLinks(){
 const links=bridges(),partition=space=>db.nodes.filter(n=>owner(n)===space).sort((a,b)=>a.title.localeCompare(b.title));
 const select=(space,id)=>`<label>${workNames[space]}<select id="${id}">${partition(space).map(n=>`<option value="${n.id}" ${n.id===ui.selected?'selected':''}>${esc(n.title)}</option>`).join('')}</select></label>`;
 modal('cross','Cross-Workspace Links',`<p class="hint">Connect a personal note to a domain note. These links appear only when both are in the Connected workspace.</p>
 <div class="editorFields">${select('personal','fromLife')}${select('domain','toDomain')}</div>
 ${btn('add-bridge','Link2','Connect notes','btn primary','',16)}
 <h3 class="subhead">Connected Notes <span class="counter">${links.length}</span></h3>
 ${links.map(e=>{
 const [a,b]=e.map(note).sort((a,b)=>Number(owner(a)==='domain')-Number(owner(b)==='domain'));
 return `<div class="crossRow"><button data-act="bridge-focus" data-id="${a.id}|${b.id}"><span>${dot(kind(a))}${esc(a.title)}</span>${icon('Link2',16)}<span>${dot(kind(b))}${esc(b.title)}</span></button>${ib('unlink-bridge','Unlink2','Remove link between '+a.title+' and '+b.title,e.join('|'),16)}</div>`
 }).join('')||'<p class="hint">No links between these workspaces yet.</p>'}`,`<footer>${btn('configure','Settings2','Choose domains','btn','',16)}${btn('close','','Done','btn primary')}</footer>`,'medium');
}
function focusBridge(id){
 const pair=id.split('|');closeModal(true);resetFilter();ui.local=false;ui.selected=pair[0];ui.inspector=!mobile();ui.subset=pair;ui.scopeName='Cross-workspace link';ui.allLinks=false;fit(false);render();
}
function removeBridge(id){
 const [a,b]=id.split('|');
 db.links=db.links.filter(e=>!(e.includes(a)&&e.includes(b)));
 stripRef(note(a),note(b).title);stripRef(note(b),note(a).title);save();render();crossLinks();
}
function addBridge(){
 const a=$('#fromLife').value,b=$('#toDomain').value;
 if(!a||!b){error('Add a note in each workspace first.');return}
 if(related(a).includes(note(b))){error('These two notes are already connected.');return}
 connect(a,b);save();render();crossLinks();$('.subhead',dlg).insertAdjacentHTML('beforebegin','<p class="hint savedStatus" role="status">Connected '+esc(note(a).title)+' with '+esc(note(b).title)+'.</p>');
}
function scopedBackup(){
 return {...db,workspace:view};
}
function backupAll(){
 syncView();download('Knowledge-OS-All-Workspaces.json',JSON.stringify(vault,null,2),'application/json');
}
function isBundle(obj){
 if(!obj||obj.version!==2||!validDB(obj.personal)||!validDB(obj.domain)||!Array.isArray(obj.bridges)||!Array.isArray(obj.included))return false;
 const ids=new Set(obj.personal.nodes.map(n=>n.id)),others=new Set(obj.domain.nodes.map(n=>n.id));
 if(obj.domain.nodes.some(n=>ids.has(n.id))||obj.domain.collections.some(c=>obj.personal.collections.some(d=>d.id===c.id)))return false;
 return obj.bridges.every(e=>Array.isArray(e)&&e.length===2&&((ids.has(e[0])&&others.has(e[1]))||(others.has(e[0])&&ids.has(e[1]))));
}
function recoverAll(){
 const o=restoreObj;
 vault={...o,personal:cleanDB(o.personal),domain:cleanDB(o.domain),connected:{recent:[],options:{labels:true,tags:true,dots:false}},examples:o.examples!==false};
 vault.included=vault.domain.collections.filter(c=>o.included.includes(c.id)).map(c=>c.id);
 if(!vault.included.length)vault.included=vault.domain.collections.map(c=>c.id);
 restoreObj=null;switchWorkspace('personal');if(storageOK)toast('Both workspaces restored');
}
