'use strict';
let mode='',targetId=null,dirty=false,editLinks=new Set(),choosing=false,restoreObj=null;
const foot=(act,title,extra='',id='',back='close',label='Cancel')=>`<footer>${extra}${btn(back,'',label,'btn',id)}${btn(act,'',title,'btn primary',id)}</footer>`;
const selectCollection=(id,sel,only)=>`<select id="${id}" aria-label="Collection">${db.collections.filter(c=>!only||homeSpace(c.id)===only).map(c=>`<option value="${c.id}" ${sel===c.id?'selected':''}>${connected()?workNames[homeSpace(c.id)]+' · ':''}${esc(c.name)}</option>`).join('')}</select>`;
function modal(type,title,content,foot='',className='',focus=''){
 mode=type;dirty=false;hidePop();ui.expanded=false;renderSide();
 dlg.className=className;dlg.setAttribute('aria-label',title);
 dlg.innerHTML=`<div class="modalHead"><h2>${esc(title)}</h2>${closeX()}</div><section class="modalBody">${content}<p class="error" role="alert"></p></section>${foot}`;
 if(!dlg.open)dlg.showModal();
 if(focus)$(focus)?.focus();
}
function error(text){$('.error',dlg).textContent=text;$('.error',dlg).scrollIntoView({block:'nearest'})}
function closeModal(force=false){
 if(dirty&&!force){
  if(!$('#discard'))dlg.insertAdjacentHTML('beforeend',`<div id="discard">Discard unsaved changes?<div>${btn('keep','','Keep editing','btn')}${btn('discard','','Discard','btn danger')}</div></div>`);
  $('#discard button').focus();return
 }
 dlg.close();dlg.innerHTML='';mode='';dirty=false;
}
function openNote(id){
 const n=note(id);if(!n)return;
 targetId=id;track(id);
 const mapLink=e=>note(e[0]===id?e[1]:e[0]);
 const outgoing=db.links.filter(e=>e[0]===id).map(mapLink),backs=db.links.filter(e=>e[1]===id).map(mapLink);
 const block=(title,ns)=>ns.length?`<h3 class="subhead">${title} <span class="counter">${ns.length}</span></h3><div class="linkgrid">${ns.map(n=>result(n)).join('')}</div>`:'';
 modal('read','Note',`<div class="row"><button class="noteGroup" data-act="collection" data-id="${n.c}">${folder(kind(n))}${esc(kind(n).name)}</button><div class="tools">${starBtn(n)}${ib('export-one','FileDown','Export as Markdown',id)}${ib('delete','Trash2','Delete note',id)}</div></div><h2 class="readTitle">${esc(n.title)}</h2><small>${dateLine(n)?dateLine(n)+' · ':''}Edited ${timeText(n.updated)}</small>${exampleMark(n)}
 <article class="markdown">${markdown(n.body,n.c)||'<p class="hint">This note is empty.</p>'}</article>${tagList(n)}
 <div class="backlinks">${block('Linked Notes',outgoing)}${block('Backlinks',backs)}${btn('link','Plus','Connect a note','linkbutton',id,15)}</div>`,
 `<footer>${btn('peek','Waypoints','View in graph','btn',id,16)}${btn('edit','PencilLine','Edit Note','btn primary',id,16)}</footer>`,'wide');
}
function searchDialog(){
 modal('search','Search',`<div class="listSearch">${icon('Search',18)}${input('query','Find a note, collection, or #tag…','','aria-label="Search your workspace"')}</div><div id="searchResults"></div>`,'','','#query');
 searchResults();
}
function searchResults(){
 const q=$('#query').value,ns=findNotes(q);
 $('#searchResults').innerHTML=`<div class="listCaption">${q?ns.length+' results':'All notes'}</div><div class="resultlist">${ns.map(n=>result(n,'peek')).join('')||'<p class="hint">No results found. Try a shorter phrase.</p>'}</div>`;
}
function startLinks(id){
 const n=note(id);targetId=id;editLinks=new Set(related(id).map(n=>n.id));
 modal('links','Manage Connections',`<p class="hint">Choose the notes connected to <b>${esc(n.title)}</b>.</p>${linkSearch()}`,foot('save-links','Save Connections','',id),'','#linkQuery');
 linkChoices()
}
function linkSearch(){return `<div class="listSearch linkquery">${icon('Search',17)}${input('linkQuery','Find notes to connect','','aria-label="Find notes to connect"')}</div><div id="linkChoices" class="resultlist"></div>`}
function linkChoices(){
 const ns=findNotes($('#linkQuery').value).filter(n=>n.id!==targetId).sort((a,b)=>Number(editLinks.has(b.id))-Number(editLinks.has(a.id)));
 $('#linkChoices').innerHTML=ns.map(n=>result(n,'toggle-link',`<span class="checkbox ${editLinks.has(n.id)?'checked':''}">${editLinks.has(n.id)?icon('Check',14):''}</span>`)).join('')||'<p class="hint">No other notes found.</p>';
}
function editNote(n,chosenC){
 targetId=n?.id;choosing=false;editLinks=new Set(n?related(n.id).map(n=>n.id):[]);
 const c=n?.c||chosenC||ui.collection||active()?.c||db.collections[0].id;
 modal('edit',n?'Edit Note':'New Note',`
 ${input('editTitle','Note title',n?.title,'maxlength="120" aria-label="Note title"')}
 <div class="editorFields editMeta"><label>Collection${selectCollection('editC',c,n?owner(n):null)}</label><label>Tags${input('editTags','Separate with commas',n?.tags.join(', '),'maxlength="250"')}</label>
 ${personalView()?`<label id="personalDate" ${homeSpace(c)==='personal'?'':'hidden'}>Event date<input type="date" aria-label="Event date" id="editDate" value="${esc(n?n.date||'':asDay())}"></label>`:''}</div>
 <div class="editor">
 <div class="formatbar">${[['Bold','Bold'],['Italic','Italic'],['Heading2','Heading'],['List','List'],['Code','Code'],['Link2','Insert a note link']].map(([i,t])=>ib('format',i,t,i,16)).join('')}<button data-act="preview" class="linkbutton">Preview</button></div>
 <textarea id="editBody" rows="9" placeholder="Write in Markdown. Use [[Note title]] to link an idea." aria-label="Note body">${esc(n?.body)}</textarea><div class="markdown" id="mdPreview" hidden></div></div>
 <div id="chosenLinks"></div><div id="chooseBox" hidden>${linkSearch()}</div>`,foot('save-note','Save Note'),'wide','#editTitle');
 syncLinks();
}
function syncLinks(){
 $('#chosenLinks').innerHTML=`<div class="row"><b>Connections <span class="counter">${editLinks.size}</span></b>${btn('pick','Link2',choosing?'Done':'Link notes','linkbutton','',15)}</div><div class="linkchips">${[...editLinks].map(note).filter(Boolean).map(n=>`<button data-act="remove-link" data-id="${n.id}">${dot(kind(n))}${esc(n.title)}${icon('X',13)}</button>`).join('')}</div>`;
}
function format(mark){
 const area=$('#editBody');if(area.hidden)togglePreview();
 const [a,b]=[area.selectionStart,area.selectionEnd],v=area.value.slice(a,b);
 const [pre,post,def]={Bold:['**','**','bold'],Italic:['*','*','italic'],Heading2:['## ','','Heading'],List:['- ','','Item'],Code:['`','`','code'],Link2:['[[',']]','Note title']}[mark];
 const ins=v||def,prefix=(mark==='List'||mark==='Heading2')&&a&&area.value[a-1]!=='\n'?'\n'+pre:pre;
 area.setRangeText(prefix+ins+post,a,b);area.focus();area.setSelectionRange(a+prefix.length,a+prefix.length+ins.length);dirty=true;
}
function togglePreview(){
 const p=$('#mdPreview'),ta=$('#editBody');p.hidden=!p.hidden;ta.hidden=!p.hidden;
 p.innerHTML=markdown(ta.value,$('#editC').value)||'<p class="hint">Your preview is empty.</p>';p.querySelectorAll('button').forEach(b=>b.disabled=true);
 $('[data-act=preview]').textContent=p.hidden?'Preview':'Write';
}
const refsIn=text=>Array.from(text.matchAll(/\[\[([^\]\n]+)\]\]/g),m=>m[1].trim()).filter(Boolean);
function stripRef(n,title){n.body=n.body.replace(/\[\[([^\]\n]+)\]\]/g,(m,t)=>t.trim().toLowerCase()===title.toLowerCase()?t:m)}
function applyLinks(n){
 db.links=db.links.filter(e=>{
  if(!e.includes(n.id))return true;
  const other=note(e[0]===n.id?e[1]:e[0]);
  if(editLinks.has(other.id))return true;
  stripRef(n,other.title);stripRef(other,n.title);return false;
 });
 for(const id of editLinks)connect(n.id,id);
}
function saveNote(){
 let n=note(targetId),title=$('#editTitle').value.trim(),c=$('#editC').value,body=$('#editBody').value.trim();
 if(!title){error('Give the note a title.');return}
 if(byTitle(title,c)&&byTitle(title,c)!==n){error('A note with this title already exists.');return}
 const tags=Array.from(new Set($('#editTags').value.split(',').map(t=>t.trim().replace(/^#/,'')).filter(Boolean)));
 if(n){
  if(n.title!==title)for(const other of db.nodes.filter(o=>owner(o)===owner(n)))other.body=other.body.replace(/\[\[([^\]\n]+)\]\]/g,(m,t)=>t.trim().toLowerCase()===n.title.toLowerCase()?'[['+title+']]':m);
  Object.assign(n,{title,c,body,tags,updated:new Date().toISOString()});
 }else n=fresh(title,c,body,tags);
 if(owner(n)==='personal'){n.date=$('#editDate')?.value||'';n.example=false}
 for(const name of refsIn(n.body)){
  const target=byTitle(name,c)||fresh(name,c);
  if(target!==n)editLinks.add(target.id);
 }
 applyLinks(n);closeModal(true);save();peek(n.id);if(storageOK)toast('Note saved locally');
}
function collectionDialog(c){
 targetId=c?.id;
 modal('collection',c?'Edit Collection':'New Collection',`${connected()&&!c?'<label class="chooseOwner">Workspace<select id="newOwner"><option value="personal">Personal</option><option value="domain">Domain Knowledge</option></select></label>':''}<label>Collection name${input('collectionName','e.g. Philosophy',c?.name,'maxlength="60"')}</label><div class="swatches">${colors.map((v,i)=>`<label style="--accent:${v}" title="${v}"><input type="radio" name="swatch" value="${v}" aria-label="Color ${i+1}" ${v===(c?.color||colors[db.collections.length%colors.length])?'checked':''}><span>${icon('Check',16)}</span></label>`).join('')}</div>`,foot('save-c',c?'Save':'Create Collection'),'compact','#collectionName');
}
function saveCollection(){
 const title=$('#collectionName').value.trim(),color=$('input[name=swatch]:checked')?.value||colors[0];
 if(!title||allSpaces().flatMap(s=>s.collections).some(c=>c.id!==targetId&&homeSpace(c.id)===(targetId?homeSpace(targetId):$('#newOwner')?.value||view)&&c.name.toLowerCase()===title.toLowerCase())){error('Enter a unique collection name.');return}
 const c=group(targetId)||{id:uid(),icon:'Folder'};
 if(!targetId)addCollection(c,$('#newOwner')?.value||view);
 c.name=title;c.color=color;save();closeModal(true);navigate('collection',c.id);
}
function deleteDialog(id){
 modal('delete','Delete Note?',`<p>This removes <b>${esc(note(id).title)}</b> and its connections from this browser. Connected notes will remain.</p>`,`<footer>${btn('close','','Cancel','btn')}${btn('confirm-delete','Trash2','Delete Note','btn danger',id,16)}</footer>`,'compact')
}
function deleteNote(id){
 const n=note(id);if(!n)return;
 for(const other of related(id))stripRef(other,n.title);
 db.nodes=db.nodes.filter(n=>n.id!==id);db.links=db.links.filter(e=>!e.includes(id));db.recent=db.recent.filter(i=>i!==id);
 if(ui.selected===id){ui.selected=db.nodes[0]?.id;ui.inspector=false;ui.local=false}
 closeModal(true);save();render();toast('Note deleted');
}
function settings(){
 modal('settings','Workspace Settings',`<div class="row setSpace">${workspaceButton()}${btn('configure','','Choose domains','linkbutton')}</div><h3>Graph Display</h3>${[['labels','Show note labels'],['tags','Show tag dots'],['dots','Dotted background']].map(([k,t])=>`<label class="checkrow">${t}<input type="checkbox" data-option="${k}" ${db.options[k]?'checked':''}></label>`).join('')}
 <p class="hint">Small dots represent a note’s tags. Zoom in and hover over a note to see them. Drag notes in the unfiltered global graph in Personal or Domain Knowledge to rearrange them.</p>
 <h3 class="subhead">Storage</h3><p class="hint">${db.nodes.length} notes in ${db.collections.length} collections. Changes are saved in this browser only. Export a JSON backup before clearing site data.</p>
 <h3 class="subhead">Keyboard Shortcuts</h3><div class="shortcuts">${[['Search','⌘ / Ctrl + K'],['New note','N'],['Save note','⌘ / Ctrl + S'],['Zoom in or out','+ / −'],['Fit graph','0'],['Close or exit','Esc']].map(([a,b])=>`<div>${a}<kbd>${b}</kbd></div>`).join('')}</div>`,`<footer>${btn('files','ArrowDownUp','Import & Export','btn')}${btn('close','','Done','btn primary')}</footer>`);
}
function exportMD(n){
 return '# '+n.title+'\n\n'+(dateLine(n)?n.date+'\n\n':'')+n.body+'\n\n'+(n.tags.length?n.tags.map(t=>'#'+t).join(' ')+'\n\n':'')+(related(n.id).length?'## Connections\n\n'+related(n.id).map(x=>'- [['+x.title+']]').join('\n')+'\n':'');
}
function download(name,content,type='text/markdown'){
 const a=document.createElement('a'),url=URL.createObjectURL(new Blob([content],{type:type+';charset=utf-8'}));
 a.href=url;a.download=name.replace(/[/\\?%*:|"<>]/g,'-');document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000)
}
function files(){
 modal('files','Import & Export',`<h3>Export ${activeTitle()}</h3><p class="hint">Export the ${db.nodes.length} notes and their links visible in this workspace.${connected()?' This includes personal and selected domain notes.':''}</p>
 <div class="fileBtns">${connected()?'':btn('export-json','FileJson','JSON Backup','btn')}${btn('export-md','FileText','Markdown','btn')}</div>
 <details class="backupDetails"><summary>Back up both workspaces</summary><p class="hint">Includes all personal notes, hidden examples, all domains, preferences and cross-workspace links in one unencrypted JSON file.</p>${btn('backup-all','Download','Download full backup','btn')}</details>
 <h3 class="subhead">Import</h3><p class="hint">Open a Markdown or plain text file as a draft, or restore a Knowledge OS JSON backup.</p>
 <input id="file" type="file" accept=".md,.markdown,.txt,.json" aria-label="Choose a file to import">`);
}
async function importFile(file){
 if(!file)return;
 try{
 const text=await file.text();
 if(!file.name.toLowerCase().endsWith('.json')){
  const title=text.match(/^# ([^\r\n]+)/)?.[1]||file.name.replace(/\.[^.]+$/,'');
  editNote();$('#editTitle').value=title.slice(0,120);$('#editBody').value=text.replace(/^# [^\r\n]+\s*/,'');dirty=true;return
 }
 const obj=JSON.parse(text);
 if(isBundle(obj)){
  restoreObj=obj;modal('restore','Restore Both Workspaces?',`<p>Replace both workspaces and their links with ${obj.personal.nodes.length} personal notes and ${obj.domain.nodes.length} domain notes from this file.</p>`,foot('restore-all','Restore Both'),'compact');return
 }
 if(!validDB(obj)||!['personal','domain'].includes(obj.workspace||'domain'))throw Error();
 obj.recent=Array.isArray(obj.recent)?obj.recent.filter(id=>obj.nodes.some(n=>n.id===id)).slice(0,3):[];
 obj.options={labels:true,tags:true,dots:true,...obj.options};
 restoreObj=obj;modal('restore','Restore Backup?',`<p>All notes in <b>${workNames[obj.workspace||'domain']}</b> will be replaced with ${obj.nodes.length} notes in ${obj.collections.length} collections from this file. This also replaces hidden notes in that workspace and removes links to deleted notes.</p>`,foot('restore','Restore Backup'),'compact');
 }catch{error('This file could not be read. Choose a Knowledge OS JSON backup, Markdown or text file.')}
}
let analysis=null,extraction='',extractC='',chosenConcepts=new Set();
const sample='Graph neural networks use message passing to learn node embeddings. In protein classification, node embeddings capture the local structure of amino acids. Message passing connects amino acids through edges in a protein graph.';
function textDialog(back=false){
 if(!back){extraction='';extractC=ui.collection||active()?.c||db.collections[0].id}
 modal('analyze','Text to Graph',`<p class="hint">Paste English text to find key phrases and see which ones appear together in a sentence. Analysis runs in your browser.</p>
 <div class="row subhead"><label for="extract">Source text</label>${btn('sample','Sparkles','Try example','linkbutton','',15)}</div>
 <textarea id="extract" rows="8" placeholder="Paste an article, excerpt, or a few paragraphs…" maxlength="30000">${esc(extraction)}</textarea>
 <div class="row extractSelect"><label for="extractC">Collection for new notes</label>${selectCollection('extractC',extractC)}</div>`,foot('generate','Generate Graph'),'medium','#extract');
}
function generate(){
 extraction=$('#extract').value.trim();extractC=$('#extractC').value;
 analysis=analyzeText(extraction,10);
 if(!analysis.nodes.length){error('Add a few sentences with distinctive words to generate a graph.');return}
 chosenConcepts=new Set(analysis.nodes.map((n,i)=>i));
 modal('generated','Review Graph',`<p class="hint">Select a concept to inspect its source. Uncheck any concepts you want to skip. Matching note titles reuse your existing notes.</p>
 <div class="analysisgrid"><div id="sampleGraph"></div><div id="conceptList">${analysis.nodes.map((n,i)=>`<div class="conceptItem"><input type="checkbox" aria-label="Include ${esc(n.label)}" data-concept="${i}" checked><button data-act="evidence" data-id="${i}">${esc(n.label)}${byTitle(n.label,extractC)?icon('Link2',14):''}</button></div>`).join('')}</div></div>
 <div id="evidence"></div>`,foot('commit-graph','Add to Graph','<small id="counts"></small>','','back-text','Back'),'wide');
 sampleGraph();evidence(0);
}
function evidence(i){
 const n=analysis.nodes[i];
 $$('.conceptItem').forEach((el,j)=>el.classList.toggle('active',i===j));
 $('#evidence').innerHTML=`<h3>${esc(n.label)} <small>· ${n.count} ${n.count===1?'mention':'mentions'}</small></h3>${n.sentences.map(s=>`<p>${esc(s)}</p>`).join('')}`;
}
function sampleGraph(){
 const {nodes,edges}=analysis,pts=nodes.map((n,i)=>{
  const t=(i-1)*Math.PI*2/(nodes.length-1);
  return i===0?[150,116]:[150+Math.cos(t)*99,108+Math.sin(t)*80];
 });
 const lines=edges.filter(e=>chosenConcepts.has(e.a)&&chosenConcepts.has(e.b));
 $('#sampleGraph').innerHTML=`<svg viewBox="0 0 300 232" role="img" aria-label="Concept co-occurrences in source text">${lines.map(e=>`<line x1="${pts[e.a][0]}" y1="${pts[e.a][1]}" x2="${pts[e.b][0]}" y2="${pts[e.b][1]}" stroke="#aca3db" stroke-width="${Math.min(3,e.weight)}"/>`).join('')}</svg>
 ${nodes.map(({label,count},i)=>`<button class="conceptDot ${chosenConcepts.has(i)?'':'off'}" title="${esc(label)}" data-act="evidence" data-id="${i}" style="left:${pts[i][0]/3}%;top:${pts[i][1]/2.32}%;--accent:${byTitle(label,extractC)?shade(byTitle(label,extractC)):group(extractC).color};--d:${Math.min(35,14+count*5)}px"><span>${esc(label)}</span></button>`).join('')}`;
 $('#counts').textContent=chosenConcepts.size+' concepts · '+lines.length+' links';$('[data-act=commit-graph]').disabled=!chosenConcepts.size;
}
function commitGraph(){
 const mapping=new Map();let added=0;
 for(const i of chosenConcepts){
  const x=analysis.nodes[i];let n=byTitle(x.label,extractC);
  if(!n){n=fresh(x.label,extractC,x.sentences.join('\n\n'),['extracted']);added++}
  mapping.set(i,n.id);
 }
 for(const e of analysis.edges)connect(mapping.get(e.a),mapping.get(e.b));
 closeModal(true);save();ui.selected=[...mapping.values()][0];ui.subset=[...mapping.values()];ui.scopeName='Extracted concepts';
 ui.page='graph';ui.collection=null;ui.local=false;ui.inspector=!mobile();ui.allLinks=false;
 ui.hide=[];ui.tag='';ui.onlyStars=false;fit(false);render();
 if(storageOK)toast('Added '+added+' new '+(added===1?'note':'notes')+' · '+(mapping.size-added)+' existing');
}
