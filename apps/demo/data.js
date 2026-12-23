'use strict';
const colors=['#7254ed','#3688ee','#0fb798','#f69439','#e75c97','#009dc5','#ce5e44','#a78245','#8756c3','#4b953e'];
const defaultCollections = [
 ['ml','Artificial Intelligence','BrainCircuit'],['math','Mathematics','Sigma'],['stats','Statistics','ChartColumn'],
 ['cs','Computer Science','CodeXml'],['bio','Biology','Dna']
].map(([id,name,icon],i)=>({id,name,icon,color:colors[i]}));
const initialLayout=[
 ['ml','Machine Learning',496,358,66,1],
 ['dl','Deep Learning',493,183,30,1],
 ['gnn','Graph Neural Networks',344,474,27,1],
 ['rl','Reinforcement Learning',632,302,20,2],
 ['transformers','Transformers',421,73,21,2],
 ['attention','Attention',541,38,14,3],
 ['embeddings','Embeddings',362,262,17,2],
 ['cnn','Convolutional Networks',602,126,13,3],
 ['generative','Generative Models',584,506,19,2],
 ['learning','Representation Learning',445,560,16,3],
 ['math','Mathematics',212,185,48,1],
 ['linalg','Linear Algebra',298,94,24,1],
 ['graphs','Graph Theory',193,310,25,1],
 ['calculus','Calculus',86,183,17,2],
 ['opt','Optimization',237,41,15,3],
 ['eigen','Eigenvalues',107,75,14,3],
 ['matrices','Matrix Factorization',57,270,12,4],
 ['spectral','Spectral Graph Theory',291,362,12,4],
 ['stats','Statistics',790,182,47,1],
 ['bayes','Bayesian Inference',776,320,26,1],
 ['probability','Probability',890,101,21,1],
 ['inference','Causal Inference',910,250,14,3],
 ['markov','Markov Chains',736,56,14,3],
 ['distribution','Distributions',968,181,12,4],
 ['sampling','Monte Carlo Methods',914,349,16,3],
 ['regression','Regression',671,211,18,2],
 ['cs','Computer Science',208,562,47,1],
 ['algorithms','Algorithms',140,428,24,1],
 ['data','Data Structures',76,658,19,2],
 ['complexity','Complexity Theory',325,650,16,3],
 ['distributed','Distributed Systems',188,711,14,3],
 ['search','Graph Traversal',39,510,14,4],
 ['networks','Networks',235,476,17,2],
 ['info','Information Theory',390,714,18,2],
 ['bio','Computational Biology',777,557,48,1],
 ['proteins','Protein Classification',597,622,24,1],
 ['folding','Protein Folding',896,482,20,2],
 ['genomics','Genomics',828,683,20,1],
 ['dna','DNA Sequencing',956,610,14,3],
 ['systems','Systems Biology',685,431,15,3],
 ['pathways','Biological Pathways',796,415,12,4],
 ['structure','Protein Structure',673,720,15,3]
];
const seedEdges={
 ml:'dl gnn rl linalg bayes opt regression algorithms learning generative stats',
 dl:'transformers cnn learning embeddings generative',
 gnn:'graphs dl embeddings networks proteins',
 rl:'markov opt', transformers:'attention embeddings',attention:'embeddings',
 learning:'embeddings proteins',cnn:'learning',generative:'bayes',
 math:'linalg graphs calculus opt',linalg:'eigen matrices graphs embeddings',
 graphs:'spectral networks search',calculus:'opt',opt:'linalg algorithms',spectral:'eigen linalg gnn',
 eigen:'matrices',matrices:'embeddings',stats:'probability bayes regression distribution inference',
 bayes:'probability sampling inference',probability:'distribution markov',markov:'sampling',
 sampling:'distribution',regression:'inference linalg',inference:'probability',
 cs:'algorithms data complexity networks distributed info',algorithms:'data search complexity',data:'search graphs',
 complexity:'info',distributed:'networks data',networks:'systems',info:'probability learning',search:'networks',
 bio:'proteins genomics systems pathways folding',proteins:'structure folding genomics ml',genomics:'dna pathways',
 dna:'algorithms',folding:'structure',systems:'pathways graphs',structure:'bio',pathways:'gnn'
};
function initialData(){
 let c;
 const nodes=initialLayout.map(([id,title,x,y,size,rank],i)=>{
  if(defaultCollections.some(a=>a.id===id))c=id;
  return {id,title,x,y,size,rank,c,...seeds[id],star:['ml','gnn','graphs','proteins','bayes'].includes(id),updated:new Date(Date.now()-1000*60*(25+i*78)).toISOString()};
 });
 nodes[0].tags=['AI','algorithms','models'];
 nodes[0].body='Machine learning is a branch of artificial intelligence that enables systems to learn from data and improve with experience.'+nodes[0].body.slice(nodes[0].body.indexOf('\n'));
 return {version:1,nodes,links:Object.entries(seedEdges).flatMap(([a,s])=>s.split(' ').map(b=>[a,b])),collections:structuredClone(defaultCollections),recent:['gnn','bayes','linalg'],options:{labels:true,tags:true,dots:true}};
}
const dbKey='knowledge-os.workspace.v1';
function validDB(obj){
 const id=x=>typeof x==='string'&&/^[a-z][a-z0-9_-]{0,63}$/i.test(x);
 if(!obj||obj.version!==1||!Array.isArray(obj.nodes)||!Array.isArray(obj.collections)||!Array.isArray(obj.links)||!obj.collections.length)return false;
 const ids=new Set(obj.nodes.map(n=>n.id)), cs=new Set(obj.collections.map(c=>c.id));
 return ids.size===obj.nodes.length && cs.size===obj.collections.length && obj.collections.every(c=>id(c.id)&&typeof c.name==='string'&&/^#[0-9a-f]{6}$/i.test(c.color))&&
 obj.nodes.every(n=>id(n.id)&&typeof n.title==='string'&&n.title.trim()&&cs.has(n.c)&&typeof n.body==='string'&&Array.isArray(n.tags)&&n.tags.every(t=>typeof t==='string')&&[n.x,n.y,n.size,n.rank].every(Number.isFinite)&&n.size>0&&n.size<=80)&&
 obj.links.every(e=>Array.isArray(e)&&e.length===2&&ids.has(e[0])&&ids.has(e[1])&&e[0]!==e[1]);
}
function loadDB(){
 try{const o=JSON.parse(localStorage.getItem(dbKey));if(validDB(o))return o;}catch{}
 return initialData();
}
let db;
const uid=()=> 'k'+Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const note=id=>db.nodes.find(n=>n.id===id),group=id=>db.collections.find(c=>c.id===id);
function related(id){
 return Array.from(new Set(db.links.filter(e=>e.includes(id)).map(e=>e[0]===id?e[1]:e[0]))).map(note).filter(Boolean)
}
const kind=n=>group(n.c), shade=n=>kind(n).color;
function connect(a,b){
 if(!a||!b||a===b||db.links.some(e=>e.includes(a)&&e.includes(b)))return;
 db.links.push([a,b]);
}
function freePoint(c){
 const ns=db.nodes.filter(n=>n.c===c),center=note(c)||ns[0]||{x:500,y:380};
 let pt,max=-1e6;
 for(let i=0;i<450;i++){
  const x=60+880*Math.random(),y=40+680*Math.random();
  const d=Math.min(150,...db.nodes.map(n=>Math.hypot(n.x-x,n.y-y)-n.size*.55));
  const score=Math.min(d,105)-Math.hypot(center.x-x,center.y-y)*.103;
  if(score>max){pt={x,y};max=score}
 }
 return pt;
}
function fresh(title,c,body='',tags=[]){
 const n={id:uid(),title,c,body,tags,updated:new Date().toISOString(),star:false,rank:1.5,size:23,...freePoint(c)};
 db.nodes.push(n);return n;
}
