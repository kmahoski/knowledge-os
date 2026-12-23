'use strict';
function findNotes(query,from=db.nodes){
 const q=query.toLowerCase().trim();
 if(!q)return [...from];
 if(q.startsWith('#'))return from.filter(n=>n.tags.some(t=>t.toLowerCase().includes(q.slice(1))));
 return from.filter(n=>q.split(/\s+/).every(t=>[n.title,kind(n).name,n.body,...n.tags].join(' ').toLowerCase().includes(t)))
 .sort((a,b)=>Number(b.title.toLowerCase().includes(q))-Number(a.title.toLowerCase().includes(q)));
}
function result(n,act='open',extra=''){
 return `<button class="result" data-act="${act}" data-id="${n.id}"><span class="miniIcon" style="--accent:${shade(n)}">${icon(kind(n).icon,18)}</span><span class="resultName">${esc(n.title)}<small>${connected()?workNames[owner(n)]+' · ':''}${esc(kind(n).name)}</small></span>${extra||icon('ChevronRight',16)}</button>`;
}
function renderPage(){
 if(ui.page==='timeline'){renderTimeline();return}
 if(ui.page==='discover'){discover();return}
 const c=group(ui.collection);
 main.innerHTML=`<div class="scrollPage"><div class="notesPage"><div class="listControls">
 <div class="listSearch">${icon('Search',17)}${input('filterText','Search notes or #tags',ui.filterText,'aria-label="Search notes"')}</div>
 <select id="sort" aria-label="Sort notes">${[['edited','Last edited'],['title','Title A–Z'],['connections','Most connected']].map(([k,t])=>`<option value="${k}" ${ui.sort===k?'selected':''}>${t}</option>`).join('')}</select>
 ${c?ib('rename-collection','Pencil','Edit collection',c.id)+btn('graph-collection','Waypoints','View graph','btn',c.id,16):''}</div>
 <div id="listContent"></div></div></div>`;
 renderList();
}
function renderList(){
 const ns=findNotes(ui.filterText,db.nodes.filter(n=>ui.page==='star'?n.star:ui.page==='collection'?n.c===ui.collection:true));
 ns.sort((a,b)=>ui.sort==='title'?a.title.localeCompare(b.title):ui.sort==='connections'?related(b.id).length-related(a.id).length:Date.parse(b.updated)-Date.parse(a.updated));
 $('#listContent').innerHTML=`<div class="listCaption">${ns.length} ${ns.length===1?'note':'notes'}</div>
 ${ns.length?`<div class="noteGrid">${ns.map(n=>`<article class="noteCard" style="--accent:${shade(n)}"><div class="row">
 <button class="noteGroup" data-act="collection" data-id="${n.c}">${folder(kind(n),16)}${esc(kind(n).name)}</button>
 ${starBtn(n)}</div><button class="cardTitle" data-act="open" data-id="${n.id}"><h3>${esc(n.title)}</h3><span class="preview">${esc(n.body.replace(/[\[\]*`#_]/g,''))}</span></button>${tagList(n)}
 <div class="cardBottom"><small>${dateLine(n)||timeText(n.updated)}</small>${exampleMark(n)}${btn('peek','Waypoints',related(n.id).length+' links','linkbutton',n.id,15)}</div></article>`).join('')}</div>`:
 `<div class="blank">${icon('FileSearch',34)}<h3>${ui.filterText?'No notes match your search':ui.page==='star'?'Star notes to find them here':'This collection is empty'}</h3>${btn(ui.page==='star'?'page':'new','Plus',ui.page==='star'?'Browse notes':'New Note','btn', 'notes')}</div>`}`;
}
function recommendations(){
 const pairs=[];
 for(let i=0;i<db.nodes.length;i++){
  const a=db.nodes[i],rel=related(a.id);
  for(let j=i+1;j<db.nodes.length;j++){
   const b=db.nodes[j];if(rel.includes(b)||a.c===b.c)continue;
   const tags=a.tags.filter(t=>b.tags.includes(t)),shared=related(b.id).filter(n=>rel.includes(n));
   if(tags.length||shared.length>1)pairs.push({a,b,tags,shared,score:tags.length*3+shared.length});
  }
 }
 const out=[],seen=new Set();
 for(const pair of pairs.sort((a,b)=>b.score-a.score)){
  if(seen.has(pair.a.id)||seen.has(pair.b.id))continue;
  seen.add(pair.a.id);seen.add(pair.b.id);out.push(pair);if(out.length===6)break;
 }
 return out;
}
function discover(){
 const ideas=recommendations();
 const counts=new Map();db.nodes.forEach(n=>n.tags.forEach(t=>counts.set(t,(counts.get(t)||0)+1)));
 main.innerHTML=`<div class="scrollPage"><div class="notesPage">
 <div class="pagehead"><div><h2>Suggested Connections</h2><p class="hint">Notes in different collections with shared tags or common neighbors.</p></div>${db.nodes.length?btn('random','Shuffle','Random note','btn','',16):''}</div>
 <div class="discoveryGrid">${ideas.map(({a,b,tags,shared})=>`<article class="noteCard idea">
 ${result(a,'peek')}${result(b,'peek')}
 <div class="common">${icon('Blend',17)}<span>${tags.length?'Shared '+(tags.length>1?'tags':'tag')+' '+tags.map(t=>'#'+esc(t)).join(', '):'Both link to '+shared.slice(0,2).map(n=>esc(n.title)).join(' and ')}</span></div>
 ${btn('pair','Link2','Connect notes','btn',a.id+'|'+b.id,16)}</article>`).join('')||'<p class="hint">Add shared tags to notes across collections to see suggestions.</p>'}</div>
 <h2 class="tagheading">Explore by Tag</h2><div class="allTags">${[...counts].sort((a,b)=>b[1]-a[1]).map(([tag,num])=>`<button data-act="tag" data-id="${esc(tag)}" class="btn">#${esc(tag)}<span class="counter">${num}</span></button>`).join('')}</div>
 </div></div>`;
}
const byTitle=(t,c)=>db.nodes.find(n=>(!c||owner(n)===homeSpace(c))&&n.title.toLowerCase()===t.trim().toLowerCase());
function markdown(text,c){
 const inline=s=>s.split(/(\[\[[^\]\n]+\]\]|\x60[^\x60]+\x60)/g).map(part=>{
  if(part.startsWith('[[')&&part.endsWith(']]')){
   const t=part.slice(2,-2),n=byTitle(t,c);
   return n?btn('open','',n.title,'wiki',n.id):esc(part);
  }
  if(part.startsWith('`')&&part.endsWith('`'))return '<code>'+esc(part.slice(1,-1))+'</code>';
  return esc(part).replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>').replace(/\*([^*]+)\*/g,'<em>$1</em>');
 }).join('');
 return text.split(/\r?\n/).map(line=>{
  if(/^#{1,4} /.test(line))return '<h3>'+inline(line.replace(/^#+ /,''))+'</h3>';
  if(/^[-*] /.test(line))return '<div class="bullet">'+inline(line.slice(2))+'</div>';
  if(/^> /.test(line))return '<blockquote>'+inline(line.slice(2))+'</blockquote>';
  return line?'<p>'+inline(line)+'</p>':'<div class="break"></div>';
 }).join('');
}
