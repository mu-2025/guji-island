"use strict";
const {W,H,N,cell,x,y,types,add,cold,decide,note,advance} = Forage;
const $ = id => document.getElementById(id);
const X = i => 42 + 52*x(i), Y = i => 43 + 52*y(i);
const icon = id => '<svg viewBox="-27 -27 54 54" aria-hidden="true"><use href="#'+id+'"/></svg>';
const at = (i,id,k=1) => '<use href="#'+id+'" transform="translate('+X(i)+' '+Y(i)+') scale('+k+')"/>';
const arts = `
  <linearGradient id="grass" x1="0" y1="0" x2=".3" y2="1">
    <stop stop-color="#d6e889"/><stop offset=".52" stop-color="#b8dd79"/><stop offset="1" stop-color="#a6d77c"/>
  </linearGradient>
  <pattern id="grid" width="52" height="52" x="16" y="17" patternUnits="userSpaceOnUse">
    <path d="M0 52V0H52" fill="none" stroke="#719e58" stroke-opacity=".3" stroke-width="1.4"/>
    <circle r="2" fill="#739c52" opacity=".45"/>
  </pattern>
  <linearGradient id="pond" x2="0" y2="1"><stop stop-color="#4bbcbf"/><stop offset="1" stop-color="#7cded1"/></linearGradient>
  <g id="fish"><use href="#trout" color="#f9884b" transform="rotate(-23) scale(.66)"/></g>
  <g id="honey">
    <path d="M-15-15H15Q23-7 20 14Q19 22 0 22T-20 14Q-23-7-15-15" fill="#fcab22" stroke="#984c20" stroke-width="2.7"/>
    <rect x="-17" y="-22" width="34" height="9" rx="4" fill="#a36133" stroke="#763c20" stroke-width="2"/>
    <path d="M-18-12Q-26-4-16-5Q-10-10-9-4Q-7 0-3-6Q4-11 11-4Q17-1 18-12Z" fill="#fff198"/>
    <rect x="-18" y="0" width="36" height="15" rx="5" fill="#fff0b6"/>
    <path d="M0 1L6 4V11L0 14-6 11V4Z" fill="#ea8b05"/>
    <path d="M-15 3v7" stroke="white" stroke-width="3" stroke-linecap="round"/>
  </g>
  <g id="berry">
    <path d="M0-2Q-25-9-17-22Q-2-23 0-2Q0-23 20-20Q20-4 0-2" fill="#398c4c" stroke="#246945" stroke-width="2"/>
    <g fill="#8c67c4" stroke="#524074" stroke-width="2.5"><circle cx="-10" cy="4" r="10"/><circle cx="9" cy="0" r="11"/><circle cy="11" r="11"/></g>
    <path d="M-14 0h3M5-4h3M-5 8h4" stroke="#dfc6fd" stroke-width="3.8" stroke-linecap="round"/>
  </g>
  <g id="gem">
    <path d="M0-23 7-9 24-6 12 6 14 22 0 15-15 22-12 5-23-6-7-9Z" fill="#ffaece" stroke="#ad5275" stroke-width="2.6" stroke-linejoin="round"/>
    <path d="M0-9V8M-8 0H8" stroke="white" stroke-width="4" stroke-linecap="round"/>
  </g>
  <g id="rock">
    <ellipse cy="15" rx="24" ry="9" fill="#577943" opacity=".4"/>
    <path d="M-23 9L-16-11-5-19 12-16 23-1 20 14 10 20-16 17Z" fill="#829394" stroke="#566f6b" stroke-width="2.4" stroke-linejoin="round"/>
    <path d="M-21 8L-15-9-4-17 11-15 16-5 1 5Z" fill="#c0cdbe"/>
    <path d="M-14-7L-6-15 6-13-4-7Z" fill="#e4e9d2"/>
    <path d="M18-5L21 0 18 13 9 18 2 6Z" fill="#677b7e"/>
    <path d="M-16 12L-11 14" stroke="#adbfb8" stroke-width="3" stroke-linecap="round"/>
  </g>
  <g id="pine">
    <ellipse cy="19" rx="25" ry="8" fill="#548843" opacity=".5"/>
    <rect x="-5" y="4" width="10" height="18" rx="3" fill="#91582f"/>
    <path d="M0-24Q-5-24-24 7Q-27 20 0 18Q27 20 24 7Q5-24 0-24" fill="#21745a"/>
    <path d="M0-29Q-5-29-20-3Q-21 7 0 5Q21 7 20-3Q5-29 0-29" fill="#329562"/>
    <path d="M0-34Q-4-34-14-14Q-15-7 0-9Q15-7 14-14Q4-34 0-34" fill="#6fb65a"/>
    <path d="M-4-26l-4 8" stroke="#b1d96d" stroke-width="4" stroke-linecap="round"/>
  </g>
  <g id="wave"><path d="M-16-4q5 5 11 0t11 0t11 0M-9 5q4 5 10 0t10 0" fill="none" stroke="#c4fff5" stroke-width="3" stroke-linecap="round"/></g>
  <g id="water"><rect x="-22" y="-22" width="44" height="44" rx="14" fill="url(#pond)" stroke="#449f9d" stroke-width="2"/><use href="#wave"/></g>
  <g id="move" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round">
    <path d="M-21 0H21M0-21V21M-7-14l7-7 7 7M-7 14l7 7 7-7M-14-7l-7 7 7 7M14-7l7 7-7 7"/>
  </g>
  <g id="erase" stroke="#795549" stroke-width="3" stroke-linejoin="round">
    <path d="M-21 5L2-19Q6-22 10-19L21-8Q23-5 19-1L1 18H-9Z" fill="#f99988"/>
    <path d="M-21 5L-9-7 8 10 1 18H-9Z" fill="#fff8ea"/><path d="M0 18h23"/>
  </g>
  <g id="ice"><rect x="-23" y="-23" width="46" height="46" rx="10" fill="#bbf4f4" stroke="#27888f" stroke-width="3"/>
    <path d="M0-16v32M-14-8L14 8M-14 8L14-8" stroke="#3897ad" stroke-width="4" stroke-linecap="round"/></g>
  <g id="plate"><ellipse cy="12" rx="21" ry="9" fill="#567848" opacity=".36"/><ellipse cy="7" rx="22" ry="13" fill="#fff9da" stroke="#ba984d" stroke-width="2"/></g>
`;
$("art").insertAdjacentHTML("beforeend",arts);
$("apple").setAttribute("transform","scale(1.3)");
function terrain() {
  let seed=674;
  const random=()=>((seed=seed*16807%2147483647)/2147483647);
  let html='<rect width="864" height="554" fill="url(#grass)"/>';
  for(let i=0;i<115;i++){
    html+='<ellipse cx="'+random()*864+'" cy="'+random()*554+'" rx="'+(10+random()*38)+'" ry="'+(6+random()*10)+'" fill="'+(i%2?'#fff398':'#8abe5b')+'" opacity=".18"/>';
  }
  for(let i=0;i<185;i++){
    const pos='translate('+random()*864+' '+random()*554+') scale('+(random()*.45+.35)+')';
    if(i%6===0) html+='<use href="#flower" transform="'+pos+'"/>';
    else html+='<path transform="'+pos+'" d="M-6-4L0 1 2-7M7 0l3-4" stroke="#76ac52" stroke-width="3" stroke-linecap="round" fill="none" opacity=".7"/>';
  }
  $("land").innerHTML=html+'<rect x="16" y="17" width="832" height="520" rx="12" fill="url(#grid)" stroke="#719b56" stroke-opacity=".45" stroke-width="2"/>';
}
terrain();
const tools={move:"移动", fish:"鲜鱼", honey:"蜂蜜", apple:"苹果", berry:"浆果",
  gem:"自定义", rock:"岩石", pine:"松树", water:"池塘", erase:"橡皮"};
const hints={
  move:"拖动食物、小熊或障碍物。点食物改属性，右键删除。",
  erase:"点一下或拖动擦除食物和障碍物。冷藏格保留。",
  gem:"点击空地放自定义食物。再次点工具可重新设置。",
};
let s=Forage.meadow(), tool="move", template, plan, timer, pointer, keyboard=-1;
let saves=[], lastMeal, previousTarget, hover=-1, origin=-1;
const board=$("board");
function foodAt(i) { return s.food.find(f=>f.at===i); }
function itemAt(i) { return i===s.pos ? "bear" : s.walls[i] || foodAt(i)?.icon; }
function hint(text,error=false) {
  $("hint").textContent=text || hints[tool] || (types[tool] ?
    "点空地放"+tools[tool]+"，也能直接拖动已有食物。雪花格可冷藏。" :
    "按住拖动，连续铺设"+tools[tool]+"。小熊不能穿过障碍物。");
  $("hint").classList.toggle("error",error);
}
function pick(t) {
  tool=t;
  origin=-1;
  for(const b of $("tools").children) b.setAttribute("aria-pressed",String(b.dataset.tool===tool));
  board.style.cursor=t==="move" ? "grab" : "crosshair";
  hint();
}
for(const [t,label] of Object.entries(tools)) {
  const b=document.createElement("button");
  b.innerHTML=icon(t)+label;
  b.dataset.tool=t;
  b.onclick=()=>t==="gem" ? editFood() : pick(t);
  $("tools").append(b);
}
pick(tool);

// Render only trusted symbols and numeric grid coordinates as SVG. Custom names use textContent.
function square(i,fill,stroke="none",size=48) {
  return '<rect x="'+(X(i)-size/2)+'" y="'+(Y(i)-size/2)+'" width="'+size+'" height="'+size+'" rx="10" fill="'+fill+'" stroke="'+stroke+'" stroke-width="3"/>';
}
function drawTerrain() {
  let str='<g opacity="'+(cold(s)?1:.5)+'">'+at(s.fridge,"ice")+'</g>';
  for(const [key,id] of Object.entries(s.walls)) {
    const i=Number(key);
    if(id==="water") {
      str+=square(i,"url(#pond)","#4aada1",50);
      for(const [a,b] of [[0,1],[1,0],[0,-1],[-1,0]]) {
        if(s.walls[cell(x(i)+a,y(i)+b)]==="water")
          str+='<rect x="'+(X(i)-16+a*14)+'" y="'+(Y(i)-16+b*14)+'" width="32" height="32" fill="#62d0c8"/>';
      }
      if ([cell(x(i)+1,y(i)),cell(x(i),y(i)+1),cell(x(i)+1,y(i)+1)].every(k=>s.walls[k]==="water"))
        str+='<rect x="'+(X(i)+11)+'" y="'+(Y(i)+11)+'" width="30" height="30" fill="#62d0c8"/>';
      str+=at(i,"wave",.74);
    } else str+=at(i,id);
  }
  $("walls").innerHTML=str;
}
function foodArt(f) {
  const held=f.at===s.fridge;
  const bar=f.fresh>40?"#307a45":f.fresh>0?"#d35c1d":"#6e665a";
  const mark=held?'<g transform="translate('+ (X(f.at)+17)+' '+(Y(f.at)-17)+') scale(.43)"><use href="#ice"/></g>':"";
  return at(f.at,"plate")+'<g style="filter:'+(f.fresh?"none":"grayscale(1)")+'">'+at(f.at,f.icon,.92)+'</g>'+
    '<path d="M'+(X(f.at)-16)+' '+(Y(f.at)+21)+'h32" stroke="#ffffffbc" stroke-width="5" stroke-linecap="round"/>'+
    '<path d="M'+(X(f.at)-16)+' '+(Y(f.at)+21)+'h'+(32*f.fresh/100)+'" stroke="'+bar+'" stroke-width="4" stroke-linecap="round"/>'+mark+
    (f.fresh?"":'<path d="M'+(X(f.at)-10)+' '+(Y(f.at)-10)+'l20 20m0-20l-20 20" stroke="#a1452b" stroke-width="4"/>');
}
function drawPlan() {
  $("vision").innerHTML=$("showSight").checked ?
    Array.from({length:N},(_,i)=>plan.sight.has(i) ? square(i,"#fffabe70") : square(i,"#18454a25")).join(""):"";
  const cells=[s.pos,...plan.path], color=plan.goal?"#006655":"#665c91";
  let route="";
  if($("showPath").checked && cells.length>1) {
    const points=cells.map(i=>X(i)+","+Y(i)).join(" ");
    route='<polyline points="'+points+'" fill="none" stroke="#ffffdd" stroke-opacity=".78" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>'+
      '<polyline points="'+points+'" fill="none" stroke="'+color+'" stroke-width="4.5" stroke-dasharray="2 11" stroke-linecap="round"/>';
  }
  if(plan.goal) route+=square(plan.goal.at,"#fff5a2ab",color,50);
  $("path").innerHTML=route;
}
function drawDecision() {
  const {goal,options,mode}=plan;
  const dist=goal?.steps, blocked=options.filter(f=>f.reject).length;
  $("mode").textContent=timer?"行动中":"已暂停";
  let title,why;
  if(mode==="rest") {
    title="吃饱了，歇一会儿";
    why="饥饿值低于 35。继续走时间或调高饥饿值，就会再次觅食。";
  } else if(mode==="trapped") {
    title="四面都被挡住了";
    why="试试用橡皮擦开一个出口。";
  } else if(mode==="explore") {
    title="去别处找找";
    why=(blocked?"已知的食物都无法吃到。":"还没发现能吃的食物。")+"小熊会优先探索没看过的地方。";
  } else {
    title=(goal.via==="记忆"?"回去找":"去吃")+goal.name;
    const extra=dist-Math.abs(x(goal.at)-x(s.pos))-Math.abs(y(goal.at)-y(s.pos));
    const other=options.filter(o=>!o.reject)[1];
    why=(goal.via==="记忆"?"上次在这里发现过。":goal.via+"了"+goal.name+"。")+
      (dist?"还要走 "+dist+" 格"+(extra?"，绕路 "+extra+" 格":"")+"。":"就在脚下。")+
      (other?"比"+other.name+(goal.score===other.score?"更早放下。":"高 "+(goal.score-other.score)+" 分。"):"预计新鲜度 "+goal.estimated+"%。");
  }
  $("target").textContent=lastMeal?"吃到了"+lastMeal.name:title;
  $("explain").textContent=lastMeal?"下一步 · "+title+"。"+why:why;
  $("hungry").textContent=s.hunger+" / 100";
  $("hunger").value=s.hunger;
  $("rank").replaceChildren();
  if(!options.length) $("rank").textContent="暂时没有线索";
  for(const f of options) {
    const b=document.createElement("button"), label=document.createElement("span");
    b.classList.toggle("chosen",goal?.id===f.id);
    b.innerHTML=icon(f.icon);
    const loc=document.createElement("small"), score=document.createElement("strong");
    label.textContent=f.name;
    loc.textContent=f.via+" · "+(Number.isFinite(f.steps)?f.steps+" 格":"不可达")+" · "+f.fresh+"%";
    score.textContent=f.reject || f.score+" 分";
    label.append(loc);
    b.append(label,score);
    b.title="在地图上标出"+f.name+"的位置";
    b.onclick=()=>{ pause(); keyboard=f.at; focusTile(f.at); hint(f.name+" · "+f.via+"的位置，列 "+(x(f.at)+1)+"，行 "+(y(f.at)+1)); };
    $("rank").append(b);
  }
}
function draw(before=s.pos) {
  plan=decide(s);
  const id=plan.goal?.id;
  if(previousTarget!==id && !lastMeal) {
    if(id) note(s,(previousTarget?"改变目标，去找":"选中")+plan.goal.name+"，相距 "+plan.goal.steps+" 格");
    else if(previousTarget) note(s,"原目标失效，重新观察");
  }
  previousTarget=id;
  drawTerrain();
  $("food").innerHTML=s.food.map(foodArt).join("");
  drawPlan();
  const actor=$("actor");
  $("joy").setAttribute("display",lastMeal?"inline":"none");
  $("eyes").setAttribute("display",lastMeal?"none":"inline");
  if(before!==s.pos) {
    const ms=timer?Number($("speed").value)*.77:210;
    const face=x(s.pos)-x(before);
    if(face) $("stride").style.scale=face>0?"-1 1":"1 1";
    actor.classList.add("walk");
    clearTimeout(draw.anim);
    draw.anim=setTimeout(()=>actor.classList.remove("walk"),ms);
    actor.style.setProperty("--duration",ms+"ms");
  }
  actor.style.transform="translate("+X(s.pos)+"px,"+Y(s.pos)+"px)";
  $("clock").textContent="第 "+s.step+" 步 · 吃了 "+s.eaten+" 份";
  $("play").textContent=timer?"Ⅱ　暂停":s.step?"▶　继续觅食":"▶　开始觅食";
  $("undo").disabled=!saves.length;
  $("fridge").textContent=!s.wind&&!s.backup?"断电":!s.cooling?"已关闭":s.wind?"风力供电":"备用供电";
  $("fridge").classList.toggle("off",!cold(s));
  $("journal").replaceChildren();
  for(const entry of s.journal) {
    const li=document.createElement("li"), stamp=document.createElement("span");
    stamp.textContent="第 "+entry.step+" 步";
    li.append(stamp,entry.text);
    $("journal").append(li);
  }
  drawDecision();
}
function tick() {
  const {meal,before}=advance(s);
  lastMeal=meal;
  if(meal && $("after").checked) pause();
  draw(before);
}
function pause() {
  clearInterval(timer);
  timer=undefined;
  $("play").textContent=s.step?"▶　继续觅食":"▶　开始觅食";
  $("mode").textContent="已暂停";
}
function play() {
  pause();
  timer=setInterval(tick,Number($("speed").value));
  $("play").textContent="Ⅱ　暂停";
  $("mode").textContent="行动中";
}
function remember(snapshot=structuredClone(s)) {
  saves.push(snapshot);
  if(saves.length>40) saves.shift();
}
function restore(world) {
  pause();
  s=world;
  lastMeal=previousTarget=null;
  pointer=null;
  keyboard=-1;
  focusTile(-1);
  $("ghost").replaceChildren();
  $("actor").style.setProperty("--duration","0s");
  $("stride").style.scale="1 1";
  for(const key of ["wind","backup","cooling"]) $(key).checked=s[key];
  pick("move");
  draw();
}
$("play").onclick=()=>timer?pause():play();
$("step").onclick=()=>{pause();tick();};
$("speed").onchange=()=>{if(timer) play();};
$("reset").onclick=()=>{remember();restore(Forage.meadow());};
$("clear").onclick=()=>{
  remember();const empty=Forage.blank();empty.pos=s.pos;restore(empty);
  hint("已清空食物和障碍物。点撤销可恢复。");
};
$("undo").onclick=()=>{if(saves.length){restore(saves.pop());hint("已回到编辑前的状态。");}};
$("undo").title="回到上一次编辑前，连同当时的时间一起恢复";
$("hunger").oninput=()=>{s.hunger=Number($("hunger").value);lastMeal=null;draw();};
for(const key of ["showSight","showPath"]) $(key).onchange=drawPlan;
for(const key of ["wind","backup","cooling"]) $(key).onchange=()=>{
  remember();
  s[key]=$(key).checked;
  note(s,cold(s)?"冷藏格保鲜中":"冷藏格已失去保鲜效果");
  lastMeal=null;
  draw();
};

const ranges=[
  ["taste","喜爱度",0,100],["energy","饱腹值",1,100],["scent","气味范围（格）",0,16],
  ["fresh","当前新鲜度",0,100],["decay","每步损失的新鲜度",0,20]
];
for(const [id,label,min,max] of ranges) {
  $("sliders").insertAdjacentHTML("beforeend",'<label>'+label+'<output id="'+id+'Out"></output><input type="range" id="'+id+'" min="'+min+'" max="'+max+'"></label>');
  $(id).oninput=()=>$(id+"Out").value=$(id).value;
}
let editing;
function editFood(f) {
  pause();
  editing=f;
  const base=f || template || {...types.apple,name:"月光果",icon:"gem",fresh:100};
  $("recipeTitle").textContent=f?"调整食物":"自定义食物";
  $("save").textContent=f?"保存修改":"选择放置位置";
  $("recipeHint").textContent=f?"只修改这一份食物。":"确认后，点击地图可连续投放。";
  $("name").value=base.name;
  for(const [key] of ranges) $(key+"Out").value=$(key).value=base[key];
  $("recipe").showModal();
}
$("cancel").onclick=()=>$("recipe").close();
$("form").onsubmit=e=>{
  e.preventDefault();
  const name=$("name").value.trim();
  if(!name) { $("name").focus(); return; }
  const attrs={name};
  for(const [k] of ranges) attrs[k]=Number($(k).value);
  if(editing) {
    remember();
    Object.assign(editing,attrs);
    note(s,"修改了"+name+"的属性");
    lastMeal=null;
    draw();
  } else {
    template={...attrs,icon:"gem"};
    pick("gem");
    hint("点空地放置「"+name+"」，可以放多份。");
  }
  $("recipe").close();
};
function indexAt(e) {
  const r=board.getBoundingClientRect();
  const a=Math.floor(((e.clientX-r.left)*864/r.width-16)/52);
  const b=Math.floor(((e.clientY-r.top)*554/r.height-17)/52);
  return cell(a,b);
}
function focusTile(i) {
  hover=i;
  $("focus").innerHTML=i<0?"":square(i,"#fff8c84d","#285f57",50);
}
function remove(i) {
  if(s.walls[i]) { delete s.walls[i];return true; }
  const k=s.food.findIndex(f=>f.at===i);
  if(k<0) return false;
  s.food.splice(k,1);
  return true;
}
function move(from,to) {
  if(from===to || to<0) return false;
  const f=foodAt(from), bear=from===s.pos;
  if(s.walls[to] || to===s.pos || (!bear && foodAt(to)) || (!bear && !f && to===s.fridge)) {
    hint("这里已经被占用，请换一个空格。",true);return false;
  }
  if(bear) { s.pos=to; $("actor").style.setProperty("--duration","0s"); }
  else if(f) f.at=to;
  else if(s.walls[from]) { s.walls[to]=s.walls[from];delete s.walls[from]; }
  else return false;
  return true;
}
function paint(i,t) {
  if(i<0) return false;
  if(t==="erase") return remove(i);
  if(itemAt(i)) return false;
  if(types[t] || t==="gem") {
    const f=types[t] || template;
    return add(s,i,f,f.fresh);
  }
  if(i===s.fridge || t==="move") return false;
  s.walls[i]=t;
  return true;
}
function changed(before,message) {
  remember(before);
  note(s,message);
  lastMeal=null;
  draw();
}
function brush(i) {
  const p=pointer;
  const dx=x(i)-x(p.last),dy=y(i)-y(p.last);
  const n=Math.max(1,Math.abs(dx),Math.abs(dy));
  for(let k=1;k<=n;k++) {
    const a=cell(x(p.last)+Math.round(dx*k/n),y(p.last)+Math.round(dy*k/n));
    if(paint(a,p.tool)) p.changed=true;
  }
  p.last=i;
  if(p.changed) {drawTerrain();$("food").innerHTML=s.food.map(foodArt).join("");}
}
board.oncontextmenu=e=>e.preventDefault();
board.onpointerdown=e=>{
  if(pointer || !e.isPrimary || (e.button!==0 && e.button!==2)) return;
  const i=indexAt(e);
  if(i<0) return;
  e.preventDefault();
  keyboard=-1;
  board.setPointerCapture(e.pointerId);
  $("actor").style.setProperty("--duration","0s");
  const t=e.button===2?"erase":tool;
  const drag=t!=="erase" && !!itemAt(i) && (t==="move" || foodAt(i) || s.pos===i);
  const painting=!drag && ["rock","pine","water","erase"].includes(t);
  pointer={from:i,last:i,tool:t,drag,painting,wasRunning:!!timer,before:structuredClone(s),id:e.pointerId};
  pause();hint();focusTile(i);
  if(painting) brush(i);
};
board.onpointermove=e=>{
  const i=indexAt(e);
  if(!pointer) {if(i!==hover)focusTile(i);return;}
  if(pointer.id!==e.pointerId) return;
  focusTile(i);
  if(pointer.painting && i>=0 && i!==pointer.last) brush(i);
  if(pointer.drag) {
    const id=itemAt(pointer.from);
    $("ghost").innerHTML=i<0||i===pointer.from?"":at(i,id==="bear"?"cub":id);
  }
};
function release(e,cancel=false) {
  if(!pointer || pointer.id!==e.pointerId) return;
  const p=pointer, i=indexAt(e);
  pointer=null;
  $("ghost").replaceChildren();
  focusTile(-1);
  if(cancel) {s=p.before;draw();}
  else if(p.painting) {
    if(p.changed) changed(p.before,p.tool==="erase"?"擦除了地图上的物件":"布置了"+tools[p.tool]);
  } else if(p.drag) {
    if(i===p.from && foodAt(i)) {editFood(foodAt(i));return;}
    if(move(p.from,i)) changed(p.before,"位置改变，重新规划");
  } else if(i>=0 && paint(i,p.tool)) changed(p.before,"添加了"+foodAt(i).name);
  else if(p.tool==="move") hint("先选一种食物或障碍物，再点地图放置。");
  if(p.wasRunning) play();
}
board.onpointerup=e=>release(e);
board.onpointercancel=e=>release(e,true);
board.onlostpointercapture=e=>release(e,true);
board.onpointerleave=()=>{if(!pointer)focusTile(-1);};
board.onkeydown=e=>{
  const dirs={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
  if(!Object.hasOwn(dirs,e.key) && ![" ","Enter","Delete","Backspace","m","M","Escape"].includes(e.key))return;
  e.preventDefault();
  if(keyboard<0)keyboard=s.pos;
  if(Object.hasOwn(dirs,e.key)) {
    const [a,b]=dirs[e.key], next=cell(x(keyboard)+a,y(keyboard)+b);
    if(next>=0)keyboard=next;
  } else if(["m","M","Escape"].includes(e.key)) {origin=-1;pick("move");}
  else {
    const before=structuredClone(s);
    if(e.key==="Backspace" || e.key==="Delete") {
      if(remove(keyboard)) changed(before,"移除物件");
      origin=-1;
    } else if(tool==="move") {
      if(origin<0 && itemAt(keyboard)) {origin=keyboard;hint("移到目标格，再按空格确认。");}
      else if(origin>=0) {
        if(move(origin,keyboard))changed(before,"移动物件");
        origin=-1;hint();
      }
    } else if(paint(keyboard,tool)) changed(before,"编辑地图");
  }
  focusTile(keyboard);
};
restore(s);
