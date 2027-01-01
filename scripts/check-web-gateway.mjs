import assert from "node:assert/strict";
import gateway from "../deploy/web.mjs";
import {readFileSync} from "node:fs";
const config=JSON.parse(readFileSync(new URL("../wrangler.web.jsonc",import.meta.url),"utf8"));
assert.equal(config.name,"guji-island-web");
assert.deepEqual(config.services,[{binding:"GUJI_API",service:"guji-island"}]);
assert.deepEqual(config.assets.run_worker_first,["/api","/api/*"]);
assert.equal(config.workers_dev,false);
assert.equal(config.preview_urls,false);
for(const key of ["ai","durable_objects","migrations","vars","routes","ratelimits"]) assert(!Object.hasOwn(config,key));
let api=0, assets=0, observed;
const env={
 GUJI_API:{fetch:async req=>{api++;observed=req;return new Response("fixture",{status:200,headers:{"Cache-Control":"no-store","X-Fixture":"api"}})}},
 ASSETS:{fetch:async req=>{assets++;return new Response(new URL(req.url).pathname,{status:200})}}
};
const base="https://island.example";
for(const path of ["/","/assets/game.js","/apiary","/api-v1"]){
 const res=await gateway.fetch(new Request(base+path),env);assert.equal(await res.text(),path);
}
assert.equal(assets,4);assert.equal(api,0);
for(const path of ["/api","/api/world/v1","/api/asr/v1","/api/asr","/api/tts","/api/asr/v1/doubao"]){
 const req=new Request(base+path+"?fixture=1",{method:"POST",headers:{"Origin":base,"Content-Type":"application/octet-stream","CF-Connecting-IP":"192.0.2.9","X-Island-Dictation":"fixture"},body:new Uint8Array([1,2,3])});
 const res=await gateway.fetch(req,env);assert.equal(observed,req);assert.equal(observed.url,base+path+"?fixture=1");
 assert.equal(observed.headers.get("origin"),base);assert.equal(observed.headers.get("cf-connecting-ip"),"192.0.2.9");
 assert.equal(observed.headers.get("x-island-dictation"),"fixture");assert.deepEqual([...new Uint8Array(await observed.arrayBuffer())],[1,2,3]);
 assert.equal(res.headers.get("x-fixture"),"api");assert.equal(await res.text(),"fixture");
}
assert.equal(api,6);assert.equal(assets,4);
for(const broken of [{}, {GUJI_API:{fetch:()=>{throw Error("private")}}}]){
 const res=await gateway.fetch(new Request(base+"/api/asr/v1"),broken);
 assert.equal(res.status,503);assert.equal(res.headers.get("cache-control"),"no-store");assert.equal(await res.text(),"");
}
console.log("Web gateway: fixed service binding, asset isolation, original same-origin request, no credentials, fallback passed.");
