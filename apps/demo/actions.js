'use strict';
function filtered(){
 if(active()&&!inScope(active())){ui.selected=db.nodes.find(inScope)?.id;ui.inspector=false;ui.local=false}
 if(!active())ui.selected=db.nodes.find(inScope)?.id;
 inspect();fit();
}
function setMode(local){
 if(!active()&&local){toast('Select a note first.');return}
 ui.local=local;fit(false);renderGraph();
}
function action(a,id,el){
 const n=note(id);
 switch(a){
  case 'spaces':workspaceMenu();break;
  case 'workspace':switchWorkspace(id);break;
  case 'configure':configureSpaces();break;
  case 'apply-domains':applyDomains();break;
  case 'select-all':$$('.domainChecks input').forEach(c=>c.checked=true);break;
  case 'reflect':showPrompts();break;
  case 'prompt':startPrompt(id);break;
  case 'cross':crossLinks();break;
  case 'add-bridge':addBridge();break;
  case 'unlink-bridge':removeBridge(id);break;
  case 'bridge-focus':focusBridge(id);break;
  case 'backup-all':backupAll();break;
  case 'restore-all':recoverAll();break;
  case 'home':ui.selected=homeNote();navigate('graph');break;
  case 'sidebar':if(mobile())ui.expanded=!ui.expanded;else ui.collapsed=!ui.collapsed;renderSide();draw();break;
  case 'page':navigate(id);break;
  case 'collection':closeModal(true);navigate('collection',id);break;
  case 'node':hoverId='';peek(id,true);break;
  case 'peek':closeModal(true);peek(id);break;
  case 'global':if(ui.subset)resetFilter();setMode(false);break;
  case 'local':setMode(true);break;
  case 'in':zoom(1.2);break;case 'out':zoom(1/1.2);break;
  case 'fit':case 'resetzoom':fit();break;
  case 'present':ui.presentation=!ui.presentation;ui.inspector=!ui.presentation&&!mobile()&&!!active();render();break;
  case 'filter':graphFilter(el);break;
  case 'display':displayMenu(el);break;
  case 'clear-filters':resetFilter();hidePop();filtered();break;
  case 'reset-layout':for(const item of db.nodes){
   const spec=[...initialLayout,...personalLayout].find(s=>s[0]===item.id);
   if(spec)Object.assign(item,{x:spec[2],y:spec[3]});else Object.assign(item,freePoint(item.c))
  }save();hidePop();fit();break;
  case 'graph-collection':
   resetFilter();ui.hide=db.collections.filter(c=>c.id!==id).map(c=>c.id);ui.local=false;ui.page='graph';ui.selected=db.nodes.find(inScope)?.id;ui.inspector=false;ui.expanded=false;ui.collection=null;fit(false);render();break;
  case 'tag':closeModal(true);resetFilter();ui.tag=id;ui.local=false;ui.page='graph';ui.selected=db.nodes.find(inScope)?.id;ui.inspector=false;ui.expanded=false;ui.collection=null;fit(false);render();break;
  case 'dismiss':ui.inspector=false;inspect();draw();break;
  case 'expandlinks':ui.allLinks=!ui.allLinks;inspect();if(ui.allLinks)$('#detail').scrollTop=$('#detail').scrollHeight;break;
  case 'star':
   n.star=!n.star;save();
   if(dlg.open){el.outerHTML=starBtn(n)}
   if(ui.page==='graph'){if(ui.onlyStars)filtered();else inspect()}
   else if($('#listContent'))renderList();else if(ui.page==='timeline'){const y=$('.scrollPage').scrollTop;renderTimeline();$('.scrollPage').scrollTop=y}break;
  case 'more':popup(el,`${btn('edit','PencilLine','Edit note','nav',id,16)}${btn('link','Link2','Manage connections','nav',id,16)}${btn('export-one','Download','Export Markdown','nav',id,16)}${btn('delete','Trash2','Delete note','nav red',id,16)}`,'more');break;
  case 'new':editNote();break;
  case 'edit':editNote(n);break;
  case 'open':openNote(id);break;
  case 'close':closeModal();break;
  case 'keep':$('#discard').remove();break;
  case 'discard':closeModal(true);break;
  case 'format':format(id);break;
  case 'preview':togglePreview();break;
  case 'save-note':saveNote();break;
  case 'link':startLinks(id);break;
  case 'pick':choosing=!choosing;$('#chooseBox').hidden=!choosing;syncLinks();if(choosing){linkChoices();$('#linkQuery').focus();$('#chooseBox').scrollIntoView({block:'nearest'})}break;
  case 'remove-link':case 'toggle-link':
   dirty=true;
   if(editLinks.has(id)){editLinks.delete(id);if(mode==='edit'){const x={body:$('#editBody').value};stripRef(x,n.title);$('#editBody').value=x.body}}
   else editLinks.add(id);
   if(mode==='edit')syncLinks();
   if(a==='toggle-link')$('.checkbox',el).outerHTML=`<span class="checkbox ${editLinks.has(id)?'checked':''}">${editLinks.has(id)?icon('Check',14):''}</span>`;
   else if(choosing)linkChoices();break;
  case 'save-links':applyLinks(n);save();closeModal(true);if(ui.page==='graph'){inspect();draw()}else renderPage();toast('Connections saved');break;
  case 'delete':deleteDialog(id);break;
  case 'confirm-delete':deleteNote(id);break;
  case 'new-collection':collectionDialog();break;
  case 'rename-collection':collectionDialog(group(id));break;
  case 'save-c':saveCollection();break;
  case 'search':searchDialog();break;
  case 'random':openNote(db.nodes[Math.floor(Math.random()*db.nodes.length)].id);break;
  case 'pair':connect(...id.split('|'));save();discover();toast('Notes connected');break;
  case 'settings':settings();break;
  case 'files':files();break;
  case 'export-json':download('Knowledge-OS-'+view+'.json',JSON.stringify(scopedBackup(),null,2),'application/json');break;
  case 'export-one':download(n.title+'.md',exportMD(n));break;
  case 'export-md':download('Knowledge-OS-'+view+'.md',db.nodes.map(exportMD).join('\n---\n\n'));break;
  case 'restore':restoreWorkspace();break;
  case 'analyze':textDialog();break;
  case 'sample':$('#extract').value=homeSpace($('#extractC').value)==='personal'?personalSample:sample;$('#extract').focus();break;
  case 'generate':generate();break;
  case 'evidence':evidence(Number(id));break;
  case 'back-text':textDialog(true);break;
  case 'commit-graph':commitGraph();break;
 }
}
document.addEventListener('click',e=>{
 if(e.target===dlg){const r=dlg.getBoundingClientRect();if(e.clientX<r.x||e.clientX>r.right||e.clientY<r.y||e.clientY>r.bottom)closeModal();return}
 const el=e.target.closest('[data-act]'),a=el?.dataset.act;
 if(!pop.contains(e.target)&&!['filter','display','more'].includes(a))hidePop();
 if(a){if(pop.contains(el))hidePop();action(a,el.dataset.id,el)}
});
document.addEventListener('input',e=>{
 const id=e.target.id;
 if(id==='query')searchResults();
 if(id==='linkQuery')linkChoices();
 if(id==='filterText'){ui.filterText=e.target.value;renderList()}
 if(dlg.open&&['edit','collection'].includes(mode)&&id!=='linkQuery')dirty=true;
});
document.addEventListener('change',e=>{
 const t=e.target,{collection,option,concept}=t.dataset;
 if(collection){ui.hide=t.checked?ui.hide.filter(id=>id!==collection):[...ui.hide,collection];filtered()}
 if(t.id==='timelineYear'){ui.timelineYear=t.value;renderTimeline()}
 if(t.id==='timelineCollection'){ui.timelineFilter=t.value;renderTimeline()}
 if(t.id==='examples'){vault.examples=t.checked;switchWorkspace(view);workspaceMenu()}
 if(t.id==='editC'&&$('#personalDate'))$('#personalDate').hidden=homeSpace(t.value)!=='personal';
 if(t.id==='onlyStars'){ui.onlyStars=t.checked;filtered()}
 if(t.id==='tagSelect'){ui.tag=t.value;filtered()}
 if(t.id==='sort'){ui.sort=t.value;renderList()}
 if(option){db.options[option]=t.checked;save();draw()}
 if(t.id==='file')importFile(t.files[0]);
 if(concept!==undefined){if(t.checked)chosenConcepts.add(+concept);else chosenConcepts.delete(+concept);sampleGraph()}
});
dlg.addEventListener('cancel',e=>{e.preventDefault();if($('#discard'))$('#discard').remove();else closeModal()});
document.addEventListener('keydown',e=>{
 const key=e.key.toLowerCase(),mod=e.metaKey||e.ctrlKey;
 if(dlg.open){
  if($('#discard'))return;
  if(mode==='edit'&&mod&&key==='s'){e.preventDefault();saveNote()}
  if(key==='enter'&&e.target.id==='query'){e.preventDefault();$('#searchResults .result')?.click()}
  if(key==='enter'&&e.target.id==='collectionName'){e.preventDefault();saveCollection()}
  return;
 }
 if(key==='escape'){
  if(!pop.hidden)hidePop();
  else if(ui.expanded){ui.expanded=false;renderSide()}
  else if(ui.presentation)action('present');
  else if(ui.page==='graph')action('dismiss');
  return;
 }
 if(mod&&key==='k'){e.preventDefault();searchDialog();return}
 if(mod||e.altKey||['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName))return;
 if(key==='n'){e.preventDefault();editNote()}
 else if(ui.page==='graph'){
  if(key==='+'||key==='=')zoom(1.2);if(key==='-')zoom(1/1.2);if(key==='0')fit();
 }
});
render();
document.fonts.ready.then(draw);
let wasMobile=mobile();
window.addEventListener('resize',()=>{hidePop();if(wasMobile!==mobile()){wasMobile=mobile();ui.expanded=false;ui.inspector=!mobile()&&!!active();renderHeader();inspect()}renderSide();draw()});
