'use strict';
const workKey='knowledge-os.spaces.v2';
const personalGroups=[
 ['about','Self-Knowledge','UserRound','#7754ed'],
 ['people','Relationships','UsersRound','#ec6897'],
 ['memories','Memories','Camera','#398aeb'],
 ['tastes','Tastes & Preferences','Heart','#f37e51'],
 ['ideas','Ideas & Goals','Lightbulb','#e7a122'],
 ['life','Everyday Life','Leaf','#15ad96']
];
const personalLayout=[
 ['about','About Me',498,347,68,1],
 ['values','My Values',388,239,28,1],
 ['energy','What Gives Me Energy',607,271,19,2],
 ['alone','Time Alone',378,382,17,2],
 ['limits','My Boundaries',316,311,14,3],
 ['strength','How I Learn',602,429,17,2],
 ['journal','Morning Pages',424,475,23,1],
 ['people','My Circle',178,209,48,1],
 ['mira','Mira',277,100,24,1],
 ['alex','Alex',60,156,19,2],
 ['grandma','Grandma',181,50,18,1],
 ['family','Family Traditions',90,314,21,1],
 ['friends','Old Friends',54,56,13,3],
 ['memories','Milestones',496,125,45,1],
 ['lake','A Summer by the Lake',399,39,21,2],
 ['concert','First Concert',620,61,17,2],
 ['trip','Train to Vienna',710,131,21,1],
 ['move','Moving Day',567,201,14,3],
 ['book','First Sketchbook',313,181,16,3],
 ['tastes','Things I Love',824,249,48,1],
 ['music','Piano Music',913,134,24,1],
 ['food','Sunday Breakfast',950,326,16,2],
 ['photo','Film Photography',764,363,23,1],
 ['design','Simple Interiors',717,228,13,3],
 ['films','Favorite Films',964,232,13,3],
 ['ideas','Ideas to Explore',737,554,48,1],
 ['sound','Sound Map',869,472,24,1],
 ['album','Family Archive',614,628,23,1],
 ['sketch','A Sketch a Day',565,530,17,2],
 ['studio','Home Studio',868,662,16,2],
 ['club','Listening Club',719,726,14,3],
 ['life','My Routines',202,538,48,1],
 ['walk','Evening Walks',91,421,21,1],
 ['habit','Screen-Free Sundays',231,700,20,2],
 ['coffee','Morning Coffee',77,632,25,1],
 ['space','Reading Corner',385,648,23,1],
 ['focus','Deep Work',295,466,18,2]
];
function personalData(){
 const collections=personalGroups.map(([id,name,icon,color])=>({id,name,icon,color}));
 const links=[];let c;
 const nodes=personalLayout.map(([id,title,x,y,size,rank])=>{
  if(collections.some(col=>col.id===id))c=id;
  const {body,tags,date,linkTo}=lifeSeeds[id];
  for(const to of linkTo)if(lifeSeeds[to]&&!links.some(e=>e.includes(id)&&e.includes(to)))links.push([id,to]);
  return {id,title,c,x,y,size,rank,body,tags,date,example:true,updated:date+'T12:00:00',star:['about','values','lake','mira','sound','walk'].includes(id)};
 });
 return {version:1,collections,nodes,links,recent:['lake','mira','sound'],options:{labels:true,tags:true,dots:true}};
}
const workNames={personal:'Personal',domain:'Domain Knowledge',connected:'Connected'};
const workIcons={personal:'UserRound',domain:'GraduationCap',connected:'Blend'};
const personalSample='Mira and I took our film cameras on a lake walk. The lake walk gave Mira an idea for a photo journal. We want to add old photographs to the photo journal.';
const asDay=()=>{const now=new Date();return new Date(now-now.getTimezoneOffset()*60000).toISOString().slice(0,10)};
function cleanDB(d){
 const ids=new Set(d.nodes.map(n=>n.id));
 d.recent=(Array.isArray(d.recent)?d.recent:[]).filter(id=>ids.has(id)).slice(0,3);
 d.options={labels:true,tags:true,dots:true,...d.options};
 return d;
}
function readSpaces(){
 try{
  const saved=JSON.parse(localStorage.getItem(workKey));
  if(saved&&saved.version===2&&validDB(saved.personal)&&validDB(saved.domain)&&Object.keys(workNames).includes(saved.view))return saved;
 }catch{}
 const domain=cleanDB(loadDB()),personal=personalData();
 const bridges=[['strength','ml'],['sound','graphs'],['photo','cnn'],['album','data'],['people','networks']].filter(([a,b])=>domain.nodes.some(n=>n.id===b&&initialLayout.some(([id,title])=>n.title===title&&b===id)));
 return {version:2,personal,domain,view:'personal',bridges,connected:{options:{labels:true,tags:true,dots:false},recent:[]},included:domain.collections.map(c=>c.id),examples:true};
}
let vault=readSpaces(),beforeIds,view=vault.view;
const connected=()=>view==='connected', personalView=()=>view!=='domain';
const homeSpace=c=>vault.domain.collections.some(g=>g.id===c)?'domain':'personal';
const owner=n=>homeSpace(n.c);
const allSpaces=()=>[vault.personal,vault.domain];
const activeTitle=()=>workNames[view];
const homeNote=()=> (view==='domain'?note('ml'):note('about'))?.id||db.nodes[0]?.id;
function buildView(){
 const spaces=connected()?allSpaces():[vault[view]],all=spaces.flatMap(s=>s.collections);
 const collections=all.filter(c=>!connected()||homeSpace(c.id)==='personal'||vault.included.includes(c.id));
 const allowed=new Set(collections.map(c=>c.id));
 const nodes=spaces.flatMap(s=>s.nodes).filter(n=>allowed.has(n.c)&&(vault.examples||owner(n)==='domain'||!n.example));
 beforeIds=new Set(nodes.map(n=>n.id));
 const links=spaces.flatMap(s=>s.links).concat(connected()?vault.bridges:[]).filter(e=>e.every(id=>beforeIds.has(id)));
 db={version:1,collections,nodes,links,options:vault[view].options,recent:vault[view].recent.filter(id=>beforeIds.has(id))};
}
// Persist only visible edits. Edges to out-of-scope notes survive edits and filtering.
function syncView(){
 const visible=new Set(db.nodes.map(n=>n.id)),deleted=new Set([...beforeIds].filter(id=>!visible.has(id)));
 const carry=e=>!e.some(id=>deleted.has(id))&&!e.every(id=>beforeIds.has(id));
 const live=new Map(db.nodes.map(n=>[n.id,owner(n)]));
 for(const key of ['personal','domain']){
  const s=vault[key],inSpace=id=>live.get(id)===key;
  s.nodes=s.nodes.filter(n=>!beforeIds.has(n.id)).concat(db.nodes.filter(n=>inSpace(n.id)));
  s.links=s.links.filter(carry).concat(db.links.filter(e=>e.every(inSpace)));
  s.recent=s.recent.filter(id=>!deleted.has(id));
 }
 vault.bridges=vault.bridges.filter(carry).concat(db.links.filter(([a,b])=>live.get(a)!==live.get(b)));
 vault[view].recent=[...db.recent].filter(id=>visible.has(id));
 vault[view].options=db.options;
 beforeIds=visible;
}
function addCollection(c,target){
 vault[target].collections.push(c);
 if(target==='domain'&&!vault.included.includes(c.id))vault.included.push(c.id);
 db.collections.push(c);
}
function switchWorkspace(next){
 closeModal(true);view=next;vault.view=view;buildView();ui.selected=homeNote();ui.allLinks=false;
 ui.timelineFilter='';ui.timelineYear='';ui.collapsed=false;ui.presentation=false;
 save();navigate('graph');
}
function restoreWorkspace(){
 const d=restoreObj,which=d.workspace||'domain';
 const old=vault[which],other=which==='personal'?vault.domain:vault.personal;
 if(other.nodes.some(n=>d.nodes.some(x=>x.id===n.id))||other.collections.some(c=>d.collections.some(x=>x.id===c.id))){error('This backup contains IDs already used in the other workspace. Restore the original workspace backup.');return}
 vault[which]=cleanDB(d);
 if(which==='domain')vault.included=d.collections.map(c=>c.id);
 else vault.examples=true;
 const kept=new Set(allSpaces().flatMap(s=>s.nodes.map(n=>n.id)));
 vault.bridges=vault.bridges.filter(e=>e.every(id=>kept.has(id)));
 restoreObj=null;switchWorkspace(which);if(storageOK)toast('Workspace restored');
}
buildView();
