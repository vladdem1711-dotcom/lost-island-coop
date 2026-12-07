'use strict';
const RESOURCE_RULES={
  "island": {
    "radius": 748,
    "spacing": 32,
    "jitter": 4,
    "counts": {
      "wood": 280,
      "stone": 260,
      "berry": 240,
      "ore": 130,
      "coal": 110,
      "fiber": 150,
      "clay": 120,
      "crystal": 90
    }
  },
  "cave": {
    "radius": 204,
    "spacing": 26,
    "jitter": 3,
    "counts": {
      "deepCrystal": 45,
      "glowMushroom": 20,
      "wood": 16,
      "stone": 16,
      "berry": 16,
      "fiber": 16
    }
  },
  "guardian": {
    "radius": 164,
    "spacing": 23,
    "jitter": 3,
    "counts": {
      "starDust": 38,
      "starFlower": 16,
      "wood": 13,
      "stone": 13,
      "berry": 13,
      "fiber": 13
    }
  }
};
function makeResourceLayout(realm, exclusions=[], starters=[], random=Math.random){
 const rule=RESOURCE_RULES[realm];
 if(!rule)throw Error('Unknown realm '+realm);
 const slots=[],placements=[],remaining={...rule.counts},used=new Set();
 // One slot per grid cell: independent of type, so different resource kinds cannot pile up.
 for(let gx=Math.ceil(-rule.radius/rule.spacing);gx<=Math.floor(rule.radius/rule.spacing);gx++)for(let gz=Math.ceil(-rule.radius/rule.spacing);gz<=Math.floor(rule.radius/rule.spacing);gz++){
  const x=gx*rule.spacing+(random()*2-1)*rule.jitter,z=gz*rule.spacing+(random()*2-1)*rule.jitter;
  if(Math.hypot(x,z)>rule.radius||exclusions.some(e=>Math.hypot(x-e.x,z-e.z)<e.radius))continue;
  slots.push({x,z,slot:gx+','+gz});
 }
 function take(type,p){if(!p||!remaining[type])return;used.add(p.slot);remaining[type]--;placements.push({...p,type,realm});}
 // A handful of essential materials near each arrival point, without putting any inside the camp.
 for(const starter of starters)for(const type of ['wood','stone','berry','fiber']){
  let best=null,dist=Infinity;
  for(const p of slots)if(!used.has(p.slot)){const d=Math.hypot(p.x-starter.x,p.z-starter.z);if(d<dist){dist=d;best=p;}}
  take(type,best);
 }
 const available=slots.filter(p=>!used.has(p.slot));
 for(let i=available.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[available[i],available[j]]=[available[j],available[i]];}
 const types=[];for(const [type,n] of Object.entries(remaining))for(let i=0;i<n;i++)types.push(type);
 for(let i=types.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[types[i],types[j]]=[types[j],types[i]];}
 for(let i=0;i<Math.min(available.length,types.length);i++)take(types[i],available[i]);
 return {slots,placements};
}
module.exports={RESOURCE_RULES,makeResourceLayout};
