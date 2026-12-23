'use strict';
let dragging=null, pointers=new Map(), pinching=null, current=[], geom, hoverId='', suppress=false;
function renderGraph(){
 main.innerHTML=`<section id="graph" aria-label="Knowledge graph">
 <div id="board"><canvas id="wires"></canvas><div id="orbs"></div></div>
 <div class="graphrow">
 <div class="seg surface"><button data-act="global" class="${ui.local?'':'on'}">${icon('Globe',16)}Global</button><button data-act="local" class="${ui.local?'on':''}">${icon('Focus',17)}Local</button></div>
 <button class="surface filterBtn" data-act="filter">${icon('ListFilter',17)}Filters<span class="filterNum"></span>${icon('ChevronDown',14)}</button>
 </div>
 ${connected()?`<button class="surface filterBtn bridgeButton" data-act="cross">${icon('Blend',17)}<span>Cross-links</span><span class="counter">${bridges().length}</span></button>`:''}
 <div class="scopeRow"></div>
 <div class="graphbottom">
 <div class="zoom surface">${ib('out','Minus','Zoom out')}<button id="percent" data-act="resetzoom" title="Reset zoom">100%</button>${ib('in','Plus','Zoom in')}<span class="vline"></span>${ib('fit','Scan','Fit graph')}${ib('present',ui.presentation?'Minimize':'Maximize',ui.presentation?'Exit full screen':'Full screen','',16)}</div>
 <div class="surface viewSettings">${ib('display','SlidersHorizontal','Graph display settings','',17)}</div>
 </div>
 <div id="graphStatus"></div>
 <div id="emptyGraph" hidden></div>
 <aside id="detail" aria-label="Note details"></aside>
 </section>`;
 inspect();draw();bindDrag();
}
function displayMenu(at){
 popup(at,`<div class="popHead">Graph Display</div>${[['labels','Show labels'],['tags','Show tag dots'],['dots','Dotted background']].map(([k,v])=>`<label class="checkrow">${v}<input type="checkbox" data-option="${k}" ${db.options[k]?'checked':''}></label>`).join('')}${btn('reset-layout','RotateCcw','Reset positions','nav','',16)}`,'display');
}
function fit(renderNow=true){ui.z=1;ui.px=ui.py=0;if(renderNow)draw()}
function zoom(factor,x=geom.cx,y=geom.cy){
 const z=Math.min(3.4,Math.max(.4,ui.z*factor)),ratio=z/ui.z;
 ui.px=(ui.px+geom.cx-x)*ratio+x-geom.cx;ui.py=(ui.py+geom.cy-y)*ratio+y-geom.cy;ui.z=z;draw();
}
function ensureVisible(id){
 if(mobile()&&ui.inspector)return;
 const n=current.find(n=>n.id===id);
 if(n&&(n.x<48||n.y<80||n.x>geom.cx*2-46||n.y>geom.cy*2-85)){ui.px+=geom.cx-n.x;ui.py+=geom.cy-n.y;draw()}
}
function bounds(){
 const board=$('#board'), detail=$('#detail'), small=innerWidth<600;
 let W=board.clientWidth,H=board.clientHeight,room= !detail.hidden&&!mobile()?detail.offsetWidth+(innerWidth<=1200?19:30):0;
 const width=W-room, top=small?80:72,bot=small?92:80, mx=small?23:Math.max(37,width*.052);
 const magnify=Math.max(.58,Math.min(1.18,Math.sqrt((width*(H-top-bot))/(810*580))));
 geom={W,H,cx:width/2,cy:(H+top-bot)/2,w:width-mx*2,h:H-top-bot,m:magnify};
}
function layout(nodes){
 const {cx,cy,w,h,m}=geom,z=ui.z;
 let x0=500,y0=380,dx=1000,dy=760;
 if(numFilters()&&!ui.local&&nodes.length){
  const xs=nodes.map(n=>n.x),ys=nodes.map(n=>n.y);
  x0=(Math.max(...xs)+Math.min(...xs))/2;y0=(Math.max(...ys)+Math.min(...ys))/2;
  dx=Math.max(Math.max(...xs)-Math.min(...xs)+130,420);dy=Math.max(Math.max(...ys)-Math.min(...ys)+120,350);
 }
 const list=ui.local?[active(),...nodes.filter(n=>n!==active())].filter(n=>n&&nodes.includes(n)):nodes;
 const pair=!ui.local&&connected()&&nodes.some(n=>owner(n)==='personal')&&nodes.some(n=>owner(n)==='domain');
 const vertical=pair&&w<h*1.11;
 const boundsBySpace={};
 if(pair){
  for(const space of ['personal','domain']){
   const members=nodes.filter(n=>owner(n)===space),xs=members.map(n=>n.x),ys=members.map(n=>n.y);
   boundsBySpace[space]=[(Math.max(...xs)+Math.min(...xs))/2,(Math.max(...ys)+Math.min(...ys))/2,Math.max(620,Math.max(...xs)-Math.min(...xs)+95),Math.max(540,Math.max(...ys)-Math.min(...ys)+90)];
  }
 }
 const positioned=list.map((n,i)=>{
  let x=(n.x-x0)/dx, y=(n.y-y0)/dy;
  if(pair){
   const sign=owner(n)==='personal'?-1:1;
   const [ax,ay,aw,ah]=boundsBySpace[owner(n)];
   x=(n.x-ax)/aw;y=(n.y-ay)/ah;
   if(vertical)y=y*.46+sign*.263;else x=x*.46+sign*.263;
   if(nodes.length===2&&ui.subset){x=vertical?0:sign*.21;y=vertical?sign*.21:0}
  }
  if(ui.local){
   const t=2*Math.PI*(i-1)/(list.length-1)-Math.PI/2,r=(i&&list.length>1)?((list.length>10&&i%2)?.33:.43):0;
   x=r?Math.cos(t)*r:0;y=r?Math.sin(t)*r:0;
  }
  const selected=ui.selected===n.id, big=n.size>=40||selected;
  let size=selected?68:(ui.local?Math.max(31,n.size):n.size);
  if(pair&&nodes.length>20)size*=.74;
  size=Math.round(size*(.24+.76*m)*Math.min(z**.64,1.8));
  return {n,id:n.id,x:cx+ui.px+x*z*w,y:cy+ui.py+y*z*h,r:size/2,big,selected,c:shade(n)};
 });
 const picked=positioned.find(o=>o.selected);
 if(mobile()&&picked&&ui.inspector&&!$('#detail').hidden){
  const top=$('#detail').offsetTop;
  const isSheet=innerWidth<=650&&innerHeight>510;
  if(isSheet||picked.x>$('#detail').offsetLeft-95||picked.x<70||picked.y<90||picked.y>geom.H-85){
   const tx=(isSheet?cx:$('#detail').offsetLeft/2)-picked.x;
   const ty=(isSheet?(top+43)/2:cy)-picked.y;
   for(const o of positioned){o.x+=tx;o.y+=ty}
  }
 }
 return positioned;
}
function draw(){
 const board=$('#board');if(!board)return;
 bounds();const {cx,cy,W,H,m}=geom;
 const nodes=graphSet();current=layout(nodes);
 $('#graph').classList.toggle('nodots',!db.options.dots);
 $('#graph').style.setProperty('--room',(W-2*cx)+'px');
 const ids=new Set(nodes.map(n=>n.id)),count=db.links.filter(([a,b])=>ids.has(a)&&ids.has(b)).length;
 $('.filterNum').textContent=numFilters()||'';
 const scope=ui.subset?ui.scopeName:ui.tag?'#'+ui.tag:ui.onlyStars?'Starred':'';
 $('.scopeRow').innerHTML=scope?btn('clear-filters','X',scope,'surface scopePill reverse','',14):'';
 $('#percent').textContent=Math.round(ui.z*100)+'%';
 $('#graphStatus').innerHTML=`<span>${icon('CircleDot',14)}${nodes.length} ${nodes.length===1?'node':'nodes'}</span><b></b><span>${icon('GitFork',14)}${count} ${count===1?'connection':'connections'}</span>`;
 const empty=$('#emptyGraph');empty.hidden=!!nodes.length;
 if(!nodes.length)empty.innerHTML=numFilters()?'No matching notes'+btn('clear-filters','','Clear filters','btn'):personalView()?'<div class="emptyLife">'+icon('NotebookPen',34)+'<h2>Where would you like to begin?</h2><p>Capture a memory, a person, or something you’ve learned about yourself.</p><div>'+btn('reflect','Feather','Reflect','btn primary')+btn('new','Plus','New Note','btn')+'</div></div>':'Start a graph'+btn('new','Plus','New Note','btn primary');
 let orbBox=$('#orbs');
 const refs=new Map(Array.from(orbBox.children,e=>[e.dataset.id,e]));
 for(const o of current){
  let el=refs.get(o.id);
  if(!el){
   el=document.createElement('button');el.className='node';el.dataset.act='node';el.dataset.id=o.id;
   el.innerHTML='<span class="orb"></span><span class="caption"></span>';orbBox.append(el);
  }else refs.delete(o.id);
  o.el=el;el.setAttribute('aria-label',o.n.title);el.setAttribute('aria-pressed',o.selected);
  el.className='node'+(o.big?' big':'')+(o.selected?' selected':'');
  el.style.cssText=`--color:${o.c};--d:${o.r*2}px;left:${o.x}px;top:${o.y}px`;
  const orb=el.firstElementChild,key=o.big?(o.n.icon||kind(o.n).icon)+o.r:'';
  if(orb.dataset.key!==key){orb.dataset.key=key;orb.innerHTML=o.big?icon(o.n.icon||kind(o.n).icon,Math.round(o.r*1.04)):''}
 }
 refs.forEach(e=>e.remove());
 placeLabels();paint();
}
function placeLabels(){
 const {cx,cy,m,W,H}=geom, ctx=$('#wires').getContext('2d');
 const entries=[...current].sort((a,b)=>((b.selected-a.selected)*10+a.n.rank-b.n.rank||b.r-a.r));
 const bridgeIds=connected()?new Set(bridges().flat()):new Set();
 const occupied=entries.map(o=>[o.x-o.r-3,o.y-o.r-3,o.x+o.r+3,o.y+o.r+3]);
 const fitRect=r=>!occupied.some(q=>!(r[2]<q[0]||r[0]>q[2]||r[1]>q[3]||r[3]<q[1]));
 for(const o of entries){
  let cap=o.el.lastElementChild, t=o.n.title;
  if(t.length>(m<.82?24:32))t=t.slice(0,m<.82?22:30)+'…';
  const z=ui.z;
  let px=(o.big?15:13)+(o.selected?1:0)+(m<.86?-1:0)+(innerWidth<560?-1:0)+Math.min(2,Math.max(-1,Math.round((z-1)*2)));
  let weight=o.big?650:515;
  ctx.font=weight+' '+px+'px Inter, sans-serif';
  const width=Math.ceil(ctx.measureText(t).width)+4,hh=(px+3)/2,r=o.r+(o.selected?15:o.big?9:7);
  const places=[[0,r+hh],[0,-r-hh],[r+width/2,0],[-r-width/2,0]];
  const allowed=o.selected||((db.options.labels||hoverId===o.id)&&(o.big||bridgeIds.has(o.id)||ui.local||current.length<17||o.n.rank<=(current.length>50?.3:m<.7?1:m<.96?2:2.6)+(z-1)*4||hoverId===o.id));
  let pos;
  if(allowed) for(const [dx,dy] of places){
   const l=o.x+dx-width/2,v=o.y+dy-hh,rect=[l-3,v-3,l+width+3,v+hh*2+3];
   if(rect[0]>0&&rect[2]<cx*2&&rect[1]>6&&rect[3]<H-5&&fitRect(rect)){
    pos=[dx,dy];occupied.push(rect);break;
   }
  }
  if(!pos&&(o.selected||o.big&&o.x>0&&o.x<2*cx)){
   pos=[Math.min(cx*2-width/2-7,Math.max(width/2+7,o.x))-o.x,o.y+r+2*hh>H-36?-r-hh:r+hh];
   occupied.push([o.x+pos[0]-width/2,o.y+pos[1]-hh,o.x+pos[0]+width/2,o.y+pos[1]+hh]);
  }
  cap.textContent=t;
  cap.className='caption'+(!pos?' hiddenCap':'');
  const [dx,dy]=pos||places[0];
  cap.style.cssText=`font-size:${px}px;font-weight:${weight};left:calc(50% + ${dx}px);top:calc(50% + ${dy}px)`;
 }
}
function paint(){
 const canvas=$('#wires');if(!canvas)return;
 const ctx=canvas.getContext('2d'),ratio=Math.min(2,devicePixelRatio||1),{W,H,m,cx}=geom;
 if(canvas.width!==Math.floor(W*ratio)||canvas.height!==Math.floor(H*ratio)){
  canvas.width=W*ratio;canvas.height=H*ratio;
 }
 ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,W,H);
 const byId=new Map(current.map(o=>[o.id,o]));
 const nearby=hoverId?related(hoverId).map(n=>n.id):[];
 for(let i=0;i<db.links.length;i++){
  const [a,b]=db.links[i], A=byId.get(a),B=byId.get(b);
  if(!A||!B)continue;
  const direct=A.selected||B.selected, same=A.c===B.c,hot=hoverId&&(hoverId===a||hoverId===b);
  const grad=ctx.createLinearGradient(A.x,A.y,B.x,B.y);
  grad.addColorStop(0,A.c);grad.addColorStop(1,B.c);
  const length=Math.hypot(A.x-B.x,A.y-B.y)/m/ui.z;
  const cross=connected()&&owner(A.n)!==owner(B.n);
  ctx.setLineDash(cross?[6,4]:[]);
  ctx.strokeStyle=cross?'#7550e6':grad;
  ctx.globalAlpha=hot?.84:hoverId?.14:cross?.78:direct?.63:length>470?.14:same?.40:.29;
  ctx.lineWidth=(cross?2:hot?2.15:direct?1.65:same?1.23:1.08)*Math.pow(ui.z,.25);
  const bend=((i%5)-2)*.018;
  ctx.beginPath();ctx.moveTo(A.x,A.y);
  ctx.quadraticCurveTo((A.x+B.x)/2+(A.y-B.y)*bend,(A.y+B.y)/2+(B.x-A.x)*bend,B.x,B.y);
  ctx.stroke();
 }
 ctx.setLineDash([]);
 for(const o of current){
  const hot=!hoverId||o.id===hoverId||nearby.includes(o.id);
  o.el.classList.toggle('faded',!hot);
  if(!db.options.tags||ui.local||(connected()&&current.length>50&&ui.z<1.15))continue;
  const seed=[...o.id].reduce((a,v)=>a*11+v.charCodeAt(0),1)%203;
  o.n.tags.forEach((tag,i)=>{
   const angle=seed*2.39+i*2.12,r=(o.r+(25+((seed+i*19)%46))*m*ui.z);
   let x=o.x+Math.cos(angle)*r,y=o.y+Math.sin(angle)*r;
   if(x<9||x>2*cx-9||y<12||y>H-12||current.some(p=>Math.hypot(p.x-x,p.y-y)<p.r+8))return;
   ctx.globalAlpha=hot?.31:.09;ctx.strokeStyle=o.c;ctx.lineWidth=1;
   ctx.beginPath();ctx.moveTo(o.x,o.y);ctx.lineTo(x,y);ctx.stroke();
   ctx.globalAlpha=hot?.57:.12;ctx.fillStyle=o.c;ctx.beginPath();ctx.arc(x,y,(2.5+((seed+i)%4)*.57)*(.45+m*.55)*Math.pow(ui.z,.55),0,2*Math.PI);ctx.fill();
   if(ui.z>1.65&&hoverId===o.id){
    ctx.globalAlpha=.98;ctx.fillStyle='#31334e';ctx.font='500 12px Inter, sans-serif';ctx.textAlign='center';ctx.fillText('#'+tag,x,y-9);
   }
  })
 }
 ctx.globalAlpha=1;
}
function bindDrag(){
 const b=$('#board');dragging=null;hoverId='';pointers.clear();pinching=null;
 b.addEventListener('wheel',e=>{
  e.preventDefault();const r=b.getBoundingClientRect();
  zoom(Math.exp(-Math.min(110,Math.max(-110,e.deltaY))*.00165),e.clientX-r.x,e.clientY-r.y)
 },{passive:false});
 function pinch(){
  const [a,z]=[...pointers.values()],r=b.getBoundingClientRect();
  return {d:Math.hypot(a.x-z.x,a.y-z.y),x:(a.x+z.x)/2-r.x,y:(a.y+z.y)/2-r.y};
 }
 b.onpointerdown=e=>{
  if(e.button!==0)return;
  hidePop();suppress=false;
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  const target=e.target.closest('.node');
  (target||b).setPointerCapture(e.pointerId);
  if(pointers.size===2){pinching=pinch();dragging=null;suppress=true;return}
  const obj=target&&!connected()&&!ui.local&&!numFilters()&&note(target.dataset.id);
  dragging={sx:e.clientX,sy:e.clientY,obj,x:obj?obj.x:ui.px,y:obj?obj.y:ui.py};
 };
 b.onpointermove=e=>{
  if(!pointers.has(e.pointerId))return;
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pinching&&pointers.size===2){
   const next=pinch();if(pinching.d)zoom(next.d/pinching.d,next.x,next.y);pinching=next;return
  }
  if(!dragging)return;
  if(mobile()&&ui.inspector){if(Math.hypot(e.clientX-dragging.sx,e.clientY-dragging.sy)<6)return;ui.inspector=false;inspect();draw();dragging.obj=null;}
  const {sx,sy,obj,x,y}=dragging,dx=e.clientX-sx,dy=e.clientY-sy;
  if(!suppress&&Math.hypot(dx,dy)<5)return;
  suppress=true;hoverId='';b.classList.add('moving');
  if(!obj){ui.px=x+dx;ui.py=y+dy}
  else{obj.x=Math.max(0,Math.min(1000,x+dx/geom.w*1000/ui.z));obj.y=Math.max(0,Math.min(760,y+dy/geom.h*760/ui.z))}
  draw()
 };
 b.onpointerup=b.onpointercancel=e=>{
  pointers.delete(e.pointerId);if(pointers.size<2)pinching=null;
  if(dragging?.obj&&suppress)save();dragging=null;b.classList.remove('moving');
 };
 b.addEventListener('click',e=>{if(suppress){e.stopPropagation();suppress=false}},{capture:true});
 b.onpointerover=e=>{
  if(e.pointerType==='touch'||dragging)return;
  const el=e.target.closest('.node');if(el&&hoverId!==el.dataset.id){hoverId=el.dataset.id;paint()}
 };
 b.onpointerout=e=>{
  const el=e.target.closest('.node');
  if(el&&!el.contains(e.relatedTarget)){hoverId='';paint()}
 };
}
