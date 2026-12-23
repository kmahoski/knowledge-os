'use strict';
const $=(s,p=document)=>p.querySelector(s), $$=(s,p=document)=>Array.from(p.querySelectorAll(s));
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon=(name,size=18,extra='')=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="icon ${extra}">${typeof icons[name]==='string'?icons[name]:icons.FileText}</svg>`;
const btn=(a,i,name,cls='',id='',sz=18)=>`<button type="button" class="${cls}" data-act="${a}" data-id="${esc(id)}">${i?icon(i,sz):''}${name?`<span>${esc(name)}</span>`:''}</button>`;
const ib=(a,i,name,id='',sz=18,cls='')=>`<button type="button" class="ib ${cls}" data-act="${a}" data-id="${esc(id)}" aria-label="${esc(name)}" title="${esc(name)}">${icon(i,sz)}</button>`;
const folder=(c,s=17)=>`<span class="folder" style="color:${c.color}">${icon('Folder',s)}</span>`;
const dot=c=>`<span class="dot" style="background:${c.color}"></span>`;
const input=(id,placeholder='',value='',attrs='')=>`<input id="${id}" placeholder="${esc(placeholder)}" value="${esc(value)}" autocomplete="off" ${attrs}>`;
const closeX=()=>ib('close','X','Close');
const starBtn=n=>ib('star','Star',n.star?'Remove from starred':'Add to starred',n.id,18,n.star?'gold':'');
const timeText=t=>{let d=new Date(t);return Number.isFinite(+d)?d.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}):''};
const shell=$('#shell'),main=$('#main'),sidebar=$('#sidebar'),dlg=$('#dialog'),pop=$('#popover');
const ui={page:'graph',selected:homeNote(),inspector:innerWidth>960&&!connected(),local:false,z:1,px:0,py:0,allLinks:false,hide:[],tag:'',onlyStars:false,filterText:'',sort:'edited',expanded:false,collection:null,collapsed:false,presentation:false};
let storageOK=true,toastID;
const mobile=()=>innerWidth<=960;
const active=()=>note(ui.selected);
function toast(message){
 const el=$('#toast');el.textContent=message;el.classList.add('on'); clearTimeout(toastID);toastID=setTimeout(()=>el.classList.remove('on'),3300);
}
function save(){
 syncView();try{localStorage.setItem(workKey,JSON.stringify(vault));storageOK=true}
 catch{storageOK=false;toast('Local storage unavailable. Export a backup to keep your changes.')}
}
function track(id){db.recent=[id,...db.recent.filter(i=>i!==id)].slice(0,3);save();renderSide()}
function inScope(n){return (!ui.subset||ui.subset.includes(n.id))&&!ui.hide.includes(n.c)&&(!ui.tag||n.tags.includes(ui.tag))&&(!ui.onlyStars||n.star)}
function graphSet(){
 const all=db.nodes.filter(inScope);
 if(!ui.local||!active())return all;
 const ids=related(ui.selected).map(n=>n.id);return all.filter(n=>n===active()||ids.includes(n.id));
}
const numFilters=()=>Number(!!ui.subset)+ui.hide.length+Number(!!ui.tag)+Number(ui.onlyStars);
function resetFilter(){ui.subset=null;ui.hide=[];ui.onlyStars=false;ui.tag=''}
function renderSide(){
 shell.dataset.space=view;
 shell.classList.toggle('collapsed',ui.collapsed&&!mobile());
 shell.classList.toggle('drawer',ui.expanded&&mobile());
 shell.classList.toggle('present',ui.presentation&&ui.page==='graph');
 const nav=(id,i,t,count)=>`<button class="nav ${ui.page===id?'chosen':''}" data-act="page" data-id="${id}">${icon(i,19)}${t}${count!==undefined?`<small>${count}</small>`:''}</button>`;
 sidebar.innerHTML=`
 <div class="brand"><button data-act="home"><img src="mark.svg" alt="" width="34" height="34">Knowledge OS</button>${ib('sidebar','X','Close navigation','','20','mobileonly')}</div>
 <div class="sideScroll">
 <button class="quickfind" data-act="search">${icon('Search',17)}Search<kbd>⌘ K</kbd></button>
 <nav>${nav('graph','Waypoints','Knowledge Graph')}${nav('notes','FileText','All Notes',db.nodes.length)}${personalView()?nav('timeline','CalendarDays','Timeline'):''}${nav('star','Star','Starred')}${nav('discover','Compass','Discover')}</nav>
 <div class="sideGroup"><div class="sideLabel">${connected()?"Personal":"Collections"}${ib('new-collection','Plus','New collection','',16)}</div>
 ${db.collections.map(c=>`${connected()&&c.id===db.collections.find(g=>homeSpace(g.id)==="domain")?.id?'<div class="sideLabel domainLabel">Domains</div>':''}<button data-act="collection" data-id="${c.id}" class="nav collection ${ui.page==='collection'&&ui.collection===c.id?'chosen':''}">${homeSpace(c.id)==="personal"?`<span class="lifeIcon" style="color:${c.color}">${icon(c.icon,18)}</span>`:folder(c,18)}<span title="${esc(c.name)}">${esc(c.name)}</span><small>${db.nodes.filter(n=>n.c===c.id).length}</small></button>`).join('')}</div>
 <div class="sideGroup recents" ${db.recent.length?"":"hidden"}><div class="sideLabel">Recent</div>${db.recent.map(note).filter(Boolean).map(n=>btn('peek','FileText',n.title,'nav',n.id,17)).join('')}</div>
 </div>
 <div class="sidebottom">${personalView()?btn('analyze','WandSparkles','Text to Graph','nav','',17):''}${btn('files','ArrowDownUp','Import & Export','nav','',17)}
 <div class="account"><div class="avatar">LP</div><div><b>Local Profile</b><small>${storageOK?"Saved locally":"Storage unavailable"}</small></div>${ib('settings','Settings','Workspace settings')}</div></div>`;
}
function renderHeader(){
 const title={timeline:'Timeline',graph:'Knowledge Graph',notes:'All Notes',star:'Starred',collection:group(ui.collection)?.name,discover:'Discover'}[ui.page];
 $('#header').innerHTML=`${ib('sidebar',mobile()?'Menu':'PanelLeft','Toggle navigation','',20)}<span class="vline"></span><div class="crumb">${workspaceButton()}<span class="crumbSlash">/</span><h1>${esc(title)}</h1></div>
 <div class="headeractions">${personalView()?'<button class="btn" data-act="reflect" aria-label="Reflect" title="Reflect">'+icon('Feather',17)+'<span>Reflect</span></button>':`<button class="btn" data-act="analyze" aria-label="Text to Graph" title="Text to Graph">${icon('WandSparkles',17)}<span>Text to Graph</span></button>`}
 <button class="btn primary" data-act="new" aria-label="New Note" title="New Note">${icon('Plus',19)}<span>New Note</span></button></div>`;
}
function render(){
 hidePop();renderSide();renderHeader();if(ui.page==='graph')renderGraph();else renderPage();
}
function navigate(page,c){
 ui.page=page;ui.collection=c;ui.expanded=false;ui.filterText='';ui.presentation=false;ui.sort='edited';
 if(page==='graph'){ui.local=false;resetFilter();fit(false);ui.inspector=!mobile()&&!!active()&&!connected()}
 render();
}
function peek(id,keep=false){
 if(!note(id))return;
 if(!keep){ui.local=false;resetFilter();fit(false)}
 ui.expanded=false;ui.page='graph';ui.collection=null;ui.selected=id;ui.inspector=true;ui.allLinks=false;
 if(ui.local||!inScope(note(id))){fit(false);if(!inScope(note(id)))resetFilter()}
 track(id);hidePop();
 if($('#board')){inspect();draw();ensureVisible(id)}
 else {render();ensureVisible(id)}
}
function inspect(){
 let ins=$('#detail'),n=active();if(!ins)return;
 ins.hidden=!ui.inspector||!n;
 if(ins.hidden){ins.innerHTML='';return}
 const c=kind(n),rels=related(n.id),links=ui.allLinks?rels:rels.slice(0,5);
 ins.scrollTop=0;ins.style.setProperty('--accent',c.color);
 ins.innerHTML=`<div class="detailtop"><div class="noteicon">${icon(n.icon||c.icon,24)}</div>
 <div class="tools">${starBtn(n)}${ib('more','Ellipsis','Note options',n.id,19)}<span class="vline"></span>${ib('dismiss','X','Close details')}</div></div>
 <div class="detailbody">
 <h2>${esc(n.title)}</h2>
 <button class="noteGroup" data-act="collection" data-id="${c.id}">${folder(c,16)}${esc(c.name)}</button>${exampleMark(n)}
 ${connected()?`<div class="homeLabel">${workNames[owner(n)]} workspace</div>`:''}
 ${dateLine(n)&&n.id!=='about'?`<div class="when">${icon('CalendarDays',14)}${dateLine(n)}</div>`:''}
 <p class="preview">${esc((n.body.trim().split(/\n\s*\n/)[0]||'Write your first thought in this note.').replace(/[\[\]*`#_]/g,''))}</p>
 ${tagList(n)}${btn('open','BookOpen','Open Note','btn openNote',n.id,16)}</div>
 <div class="connections"><div class="connhead">Connections <span class="counter">${rels.length}</span>${ib('link','Plus','Connect another note',n.id,17)}</div>
 <div class="relationList">${links.map(r=>`<button data-act="node" data-id="${r.id}" class="related" title="${esc(r.title)}">${dot(kind(r))}<span>${esc(r.title)}</span>${connected()&&owner(n)!==owner(r)?icon('Blend',16):icon('ChevronRight',15)}</button>`).join('')||'<p class="hint">Use + to connect a note.</p>'}</div>
 ${rels.length>5?btn('expandlinks',ui.allLinks?'ChevronUp':'ChevronDown',ui.allLinks?'Show fewer':'View all '+rels.length+' connections','linkbutton reverse','',14):''}</div>`;
}
function tagList(n){
 return n.tags.length?`<div class="tags" style="--accent:${shade(n)}">${n.tags.map(t=>`<button data-act="tag" data-id="${esc(t)}">#${esc(t)}</button>`).join('')}</div>`:'';
}
function hidePop(){pop.hidden=true;pop.innerHTML='';pop.dataset.type=''}
function popup(at,html,type){
 if(pop.dataset.type===type&&!pop.hidden){hidePop();return}
 pop.hidden=false;pop.innerHTML=html;pop.dataset.type=type;
 const r=at.getBoundingClientRect(),w=pop.offsetWidth,h=pop.offsetHeight;
 pop.style.left=Math.max(10,Math.min(innerWidth-w-12,type==='filter'?r.left:r.right-w))+'px';
 pop.style.top=Math.max(10,Math.min(innerHeight-h-12,r.bottom+7+h<innerHeight?r.bottom+7:r.top-h-7))+'px';
}
function graphFilter(at){
 const tags=Array.from(new Set(db.nodes.flatMap(n=>n.tags))).sort();
 popup(at,`<div class="popHead">Filter Graph ${btn('clear-filters','','Reset','linkbutton')}</div>
 ${ui.subset?'<p class="hint">Showing a selection. Reset to include all notes.</p>':''}<div class="checklist">${db.collections.map(c=>`<label>${dot(c)}<span>${esc(c.name)}</span><input type="checkbox" data-collection="${c.id}" ${ui.hide.includes(c.id)?'':'checked'}></label>`).join('')}</div>
 <label class="checkrow">${icon('Star',16)}Starred only <input type="checkbox" id="onlyStars" ${ui.onlyStars?'checked':''}></label>
 <select id="tagSelect" aria-label="Filter by tag"><option value="">All tags</option>${tags.map(t=>`<option ${t===ui.tag?'selected':''} value="${esc(t)}">#${esc(t)}</option>`).join('')}</select>`,'filter');
}
