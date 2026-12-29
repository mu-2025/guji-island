// node examples/forage/check.mjs
import assert from "node:assert/strict";
import "./simulation.js";
const {N,cell,x,y,types,blank,meadow,add,paths,decide,advance} = globalThis.Forage;
const neighbours = i => [[0,1],[1,0],[-1,0],[0,-1]].map(([dx,dy])=>cell(x(i)+dx,y(i)+dy));
const set = (s,places,kind="rock") => { for(const i of places) s.walls[i]=kind; };
const step = s => {
  const before=s.pos;
  advance(s);
  assert(!s.walls[s.pos]);
  assert(s.pos===before || neighbours(before).includes(s.pos));
};

// With identical geometry, loss of cooling alone changes the best destination.
{
  const s=meadow();
  assert.equal(decide(s).goal.icon,"fish");
  s.wind=false;
  assert.equal(decide(s).goal.icon,"honey");
  s.backup=true;
  assert.equal(decide(s).goal.icon,"fish");
  step(s);
  const f=s.food[0];
  assert.equal(f.fresh,100);
  set(s,neighbours(f.at));
  const p=decide(s);
  assert.equal(p.options.find(o=>o.id===f.id).reject,"路被堵住");
  assert.notEqual(p.goal.id,f.id);
}
// A step to the right is blocked. The shortest route must go around it.
{
  const s=blank();
  add(s,s.pos+2,types.apple);
  s.walls[s.pos+1]="water";
  assert.equal(decide(s).path.length,4);
  for(let k=0;k<4;k++) step(s);
  assert.equal(s.eaten,1);
  assert.equal(s.food.length,0);
}
// A food with a new name and arbitrary properties is selected by value and
// reachability. The agent can change direction, forget and recover.
{
  const s=blank();
  add(s,s.pos+3,types.apple);
  step(s);
  add(s,s.pos-2,{...types.honey,name:"Comet",taste:100,energy:95});
  assert.equal(decide(s).goal.name,"Comet");
  s.food[1].at=s.pos-3;
  assert.equal(decide(s).goal.at,s.pos-3);
  s.food.pop();
  assert.equal(decide(s).goal.icon,"apple");
  s.food[0].fresh=1;
  assert.equal(decide(s).mode,"explore");
  step(s);
  assert.equal(s.food[0].fresh,0);
  assert.equal(s.eaten,0);
}
// Checking an old location invalidates memory. An unseen move cannot leak
// the destination. The bear cannot decide by consulting the scene's food list.
{
  const s=blank();
  add(s,s.pos+3,{...types.apple,scent:0});
  const first=decide(s).goal;
  s.pos=cell(3,6);
  s.food[0].at=cell(15,0);
  assert.equal(decide(s).goal.via,"记忆");
  assert.equal(decide(s).goal.at,first.at);
  s.pos=cell(7,6);
  assert.equal(decide(s).mode,"explore");
  set(s,neighbours(s.pos));
  assert.equal(decide(s).mode,"trapped");
  step(s);
  assert.equal(s.pos,cell(7,6));
  delete s.walls[s.pos-1];
  step(s);
  assert.equal(s.pos,cell(6,6));
}
// Sweep different layouts with a single scentless target at a reachable cell.
let seed=325, tested=0;
const random=()=>((seed=seed*16807%2147483647)/2147483647);
for(let trial=0;trial<300;trial++) {
  const s=blank();
  for(let i=0;i<N;i++) if(i!==s.pos && random()<.29) s.walls[i]="rock";
  const cells=paths(s.pos,s.walls).costs.flatMap((n,i)=>Number.isFinite(n)&&n>0?[i]:[]);
  if(!cells.length) continue;
  const to=cells[Math.floor(random()*cells.length)];
  add(s,to,{...types.honey,scent:0});
  for(let j=0;j<500 && !s.eaten;j++) step(s);
  assert.equal(s.pos,to);
  assert.equal(s.eaten,1);
  tested++;
}
console.log("Foraging checks passed, including",tested,"seeded reachable layouts.");
