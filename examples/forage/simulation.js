// A small deterministic world. The planner sees the terrain and observations,
// never the list of food positions. One step traverses one orthogonal edge.
globalThis.Forage = (() => {
  const W = 16, H = 10, N = W * H;
  const x = i => i % W, y = i => Math.floor(i / W);
  const cell = (a,b) => a>=0 && b>=0 && a<W && b<H ? a+b*W : -1;
  const distance = (a,b) => Math.hypot(x(a)-x(b),y(a)-y(b));
  const types = {
    fish:  {name:"鲜鱼", icon:"fish", taste:95, energy:68, scent:8, decay:6},
    honey: {name:"蜂蜜", icon:"honey", taste:88, energy:52, scent:6, decay:0},
    apple: {name:"苹果", icon:"apple", taste:65, energy:32, scent:4, decay:1},
    berry: {name:"浆果", icon:"berry", taste:72, energy:24, scent:3, decay:2}
  };
  function blank() {
    return {step:0, pos:cell(7,6), hunger:78, wind:true, backup:false, cooling:true,
      walls:{}, food:[], fridge:cell(2,3), next:1, memory:[], seen:{}, journal:[], eaten:0};
  }
  function add(s, at, type, fresh=100) {
    if(at<0 || at>=N || s.walls[at] || s.food.some(f=>f.at===at)) return false;
    s.food.push({...type, id:s.next++, at, fresh});
    return true;
  }
  function meadow() {
    const s=blank();
    for (const [kind,places] of Object.entries({
      pine:[[0,0],[1,0],[0,1],[0,8],[1,9],[2,9],[6,0],[14,0],[15,0],[15,1],[15,7],[14,9],[15,9]],
      rock:[[4,3],[4,4],[4,5],[4,6],[9,1],[10,1],[12,7],[13,7],[7,9]],
      water:[[9,4],[10,4],[11,4],[10,5],[11,5],[10,6],[11,6]]
    })) for (const p of places) s.walls[cell(...p)]=kind;
    add(s,s.fridge,types.fish);
    add(s,cell(12,3),types.honey);
    add(s,cell(6,2),types.apple);
    add(s,cell(2,7),types.berry);
    return s;
  }
  const cold = s=>(s.wind||s.backup)&&s.cooling;
  function paths(start,walls) {
    const costs = Array(N).fill(Infinity), parent = [];
    costs[start] = 0;
    const queue = [start];
    for (const i of queue) {
      const a=x(i), b=y(i);
      for (const n of [cell(a+1,b),cell(a,b-1),cell(a-1,b),cell(a,b+1)]) {
        if(n<0 || walls[n] || costs[n]!==Infinity) continue;
        parent[n]=i;
        costs[n]=costs[i]+1;
        queue.push(n);
      }
    }
    return {costs, route(end) {
      const path=[];
      if(Number.isFinite(costs[end]))
        for(let at=end; at!==start; at=parent[at]) path.push(at);
      return path.reverse();
    }};
  }
  function visible(start,end,walls) {
    const d=distance(start,end);
    if(d>4.5) return false;
    const n=Math.ceil(d*4);
    for(let j=1;j<n;j++) {
      const tile=cell(Math.round(x(start)+(x(end)-x(start))*j/n),
        Math.round(y(start)+(y(end)-y(start))*j/n));
      if(walls[tile] && walls[tile]!=="water") return false;
    }
    return true;
  }
  function observe(s) {
    const sight = new Set();
    for(let i=0;i<N;i++) if(visible(s.pos,i,s.walls)) {
      sight.add(i);
      s.seen[i]=s.step;
    }
    const senses = (f) => sight.has(f.at) ? "看见" :
      distance(s.pos,f.at)<=f.scent ? "闻到" : "";
    // Forget a missing item only when its old location has been checked.
    const known = new Map();
    for(const f of s.memory) {
      if(!senses(f) && s.step-f.time<=24 && !s.walls[f.at])
        known.set(f.id,{...f,via:"记忆"});
    }
    for(const f of s.food) {
      const via=senses(f);
      if(via) known.set(f.id,{...f,via,time:s.step});
    }
    s.memory=[...known.values()];
    return sight;
  }
  function decide(s) {
    const sight=observe(s);
    const {costs,route}=paths(s.pos,s.walls);
    const options=s.memory.map(f=>{
      const steps=costs[f.at];
      const blocked=!Number.isFinite(steps);
      const loss=f.at===s.fridge && cold(s) ? 0 : f.decay;
      const eta=Math.max(1,steps);
      const estimated=blocked ? 0 : Math.max(0,f.fresh-loss*eta);
      const reject=f.fresh<=0 ? "已变质" : blocked ? "路被堵住" : estimated<=0 ? "来不及" : "";
      const score=reject ? -Infinity : Math.round(
        .42*f.taste + .46*Math.min(f.energy,s.hunger) + .24*estimated
        - steps*(2+s.hunger/40) - (f.via==="记忆" ? 8 : 0)
      );
      return {...f,steps,score,reject,estimated};
    }).sort((a,b)=>b.score-a.score || a.id-b.id);
    const base={sight,options,path:[],goal:null};
    if(s.hunger<35) return {...base,mode:"rest"};
    const goal=options.find(f=>!f.reject);
    if(goal) return {...base,mode:"seek",goal,path:route(goal.at)};
    // Move toward the closest unexplored reachable area. When the whole map
    // has been seen, visit the least recently observed ground first.
    let dest=-1, best=-Infinity;
    for(let i=0;i<N;i++) {
      if(i===s.pos || !Number.isFinite(costs[i])) continue;
      const age=s.seen[i]===undefined ? 10000 : Math.min(500,s.step-s.seen[i]);
      const value=age*10-costs[i];
      if(value>best) {best=value;dest=i;}
    }
    return dest<0 ? {...base,mode:"trapped"} : {...base,mode:"explore",path:route(dest)};
  }
  function note(s,text) {
    s.journal.unshift({step:s.step,text});
    s.journal.length=Math.min(s.journal.length,20);
  }
  function advance(s) {
    // Food expires before the next bite. Re-evaluate after any user edit.
    const plan=decide(s);
    s.step++;
    for(const f of s.food) {
      if(f.fresh===0 || (f.at===s.fridge && cold(s))) continue;
      f.fresh=Math.max(0,f.fresh-f.decay);
      if(!f.fresh) note(s,f.name+"变质了");
    }
    s.hunger=Math.min(100,s.hunger+2);
    const before=s.pos;
    if(plan.path.length) s.pos=plan.path[0];
    let meal=null;
    if(plan.goal && s.pos===plan.goal.at) {
      const f=s.food.find(f=>f.at===s.pos && f.id===plan.goal.id && f.fresh>0);
      if(f) {
        const gain=Math.min(s.hunger,f.energy);
        s.hunger-=gain;
        s.food.splice(s.food.indexOf(f),1);
        s.eaten++;
        note(s,"吃掉"+f.name+"，饥饿值 −"+gain);
        meal=f;
      } else note(s,"扑空了，重新找食物");
    }
    return {before,meal};
  }
  return {W,H,N,x,y,cell,types,blank,meadow,add,cold,paths,visible,decide,note,advance};
})();
