const {test}=require('node:test');
const assert=require('node:assert/strict');
const {RESOURCE_RULES,makeResourceLayout}=require('../resource-layout');
test('all realms enforce spacing, protected arrival areas, resource budgets and nearby starter resources',()=>{
 const camps={island:{x:0,z:40,radius:54},cave:{x:0,z:190,radius:22},guardian:{x:0,z:150,radius:22}};
 for(const [realm,rule] of Object.entries(RESOURCE_RULES))for(let seed=1;seed<=8;seed++){
 let state=seed;const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
 const exclusion=[camps[realm],...(realm==='island'?[{x:90,z:730,radius:18}]:[])],starters=exclusion;
 const {slots,placements}=makeResourceLayout(realm,exclusion,starters,random);
 assert.equal(placements.length,Object.values(rule.counts).reduce((a,b)=>a+b,0));
 assert.equal(new Set(placements.map(p=>p.slot)).size,placements.length);
 assert.equal(new Set(slots.map(p=>p.slot)).size,slots.length);
 for(const [type,n] of Object.entries(rule.counts))assert.equal(placements.filter(p=>p.type===type).length,n);
 for(const p of placements){assert.ok(Math.hypot(p.x,p.z)<=rule.radius);for(const e of exclusion)assert.ok(Math.hypot(p.x-e.x,p.z-e.z)>=e.radius);}
 for(let i=0;i<placements.length;i++)for(let j=i+1;j<placements.length;j++)assert.ok(Math.hypot(placements[i].x-placements[j].x,placements[i].z-placements[j].z)>=rule.spacing-2*rule.jitter-1e-6);
 for(const s of starters)for(const type of ['wood','stone','berry','fiber'])assert.ok(placements.some(p=>p.type===type&&Math.hypot(p.x-s.x,p.z-s.z)<100),realm+' '+type);
 }
});
