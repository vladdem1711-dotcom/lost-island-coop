const http = require("http");
const fs = require("fs");
const path = require("path");
const { randomUUID } = require("crypto");
const WebSocket = require("ws");
const port = process.env.PORT || 3000;
const WORLD_RADIUS=156;
const server = http.createServer((req,res) => {
  const pathname = new URL(req.url, "http://localhost").pathname;
  console.log("HTTP",req.method,pathname);
  if (pathname === "/health") { res.writeHead(200); return res.end("ok"); }
  if (pathname === "/three.module.js") {res.writeHead(200,{"Content-Type":"text/javascript; charset=utf-8"});return fs.createReadStream(path.join(__dirname,"node_modules","three","build","three.module.js")).pipe(res);}
  if (pathname === "/favicon.ico") {res.writeHead(204);return res.end();}
  if (pathname !== "/" && pathname !== "/index.html") { res.writeHead(404); return res.end("Not found"); }
  fs.readFile(path.join(__dirname,"public","index.html"),(err,body)=>{
    if(err){res.writeHead(500);return res.end("Missing client");}
    res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"});res.end(body);
  });
});
const wss = new WebSocket.Server({server,maxPayload:4096});
const players = new Map();
const resources = new Map();
const RECIPES={"plank":{"cost":{"wood":2},"qty":3},"rope":{"cost":{"fiber":3}},"brick":{"cost":{"clay":2,"coal":1},"station":"furnace","qty":2},"workbench":{"cost":{"wood":8,"stone":4}},"furnace":{"cost":{"stone":12,"clay":6},"station":"workbench"},"ingot":{"cost":{"ore":2,"coal":1},"station":"furnace"},"pickaxe":{"cost":{"wood":3,"stone":4},"station":"workbench"},"ironPickaxe":{"cost":{"ingot":3,"plank":2},"station":"workbench"},"campfire":{"cost":{"wood":4,"stone":4}},"bandage":{"cost":{"fiber":4}},"wall":{"cost":{"plank":5,"rope":1},"station":"workbench"},"floor":{"cost":{"plank":4},"station":"workbench"},"chest":{"cost":{"plank":6,"ingot":1},"station":"workbench"},"torch":{"cost":{"wood":2,"coal":1}},"ironPlate":{"cost":{"ingot":2},"station":"workbench"}};
const ITEMS=['wood','stone','berries','ore','coal','clay','fiber',...Object.keys(RECIPES)];
const PLACEABLE=new Set(['workbench','furnace','campfire','wall','floor','chest','torch']);
const buildings=new Map();
const nearStation=(p,type)=>[...buildings.values()].some(b=>b.type===type&&Math.hypot(p.x-b.x,p.z-b.z)<5);
const recipes={"rope":{"cost":{"fiber":3}},"plank":{"cost":{"wood":2}},"brick":{"cost":{"clay":2,"coal":1},"station":"furnace"},"ingot":{"cost":{"ore":2,"coal":1},"station":"furnace"},"workbench":{"cost":{"wood":10,"stone":5},"build":true},"furnace":{"cost":{"stone":12,"clay":6},"build":true},"campfire":{"cost":{"wood":5,"stone":4},"build":true},"chest":{"cost":{"plank":4,"rope":1},"station":"workbench","build":true},"wall":{"cost":{"plank":3},"station":"workbench","build":true},"floor":{"cost":{"plank":3},"station":"workbench","build":true},"roof":{"cost":{"plank":4,"fiber":2},"station":"workbench","build":true},"lamp":{"cost":{"ingot":2,"coal":1},"station":"workbench","build":true},"bandage":{"cost":{"fiber":3}},"pickaxe":{"cost":{"wood":2,"stone":4}},"ironPickaxe":{"cost":{"ingot":3,"wood":2},"station":"workbench"},"waterCollector":{"cost":{"plank":4,"rope":2,"ingot":1},"station":"workbench","build":true},"stoneWall":{"cost":{"brick":4},"station":"workbench","build":true},"compass":{"cost":{"ingot":2,"stone":1},"station":"workbench"}};
const inventoryFields=["ore","coal","fiber","clay","rope","plank","brick","ingot","bandage","pickaxe","ironPickaxe","compass"];
const buildings=new Map();
const nearStation=(p,type)=>[...buildings.values()].some(b=>b.type===type&&Math.hypot(p.x-b.x,p.z-b.z)<5);

const mobs = [];
const safe=(x,z)=>Math.hypot(x,z-8)<22;
for(let i=0;i<36;i++){const a=i*2.399963,r=32+(i*37%110),x=Math.cos(a)*r,z=Math.sin(a)*r; mobs.push({id:'mob-'+i,type:i%3===0?'boar':'wolf',x,z,homeX:x,homeZ:z,rot:a,mode:'roam',phase:a,nextHit:0});}
const mobState=()=>mobs.map(({id,type,x,z,rot,mode})=>({id,type,x,z,rot,mode}));
const saveFile=path.join(process.env.RAILWAY_VOLUME_MOUNT_PATH||process.env.SAVE_DIR||path.join(__dirname,"data"),"players.json");
const worldFile=path.join(path.dirname(saveFile),"buildings.json");
try{for(const b of JSON.parse(fs.readFileSync(worldFile,"utf8")))if(b&&recipes[b.type]?.build&&Number.isFinite(b.x)&&Number.isFinite(b.z))buildings.set(b.id,b);}catch(e){if(e.code!=="ENOENT")console.error("World read:",e.message);}
let saves={};
try{saves=JSON.parse(fs.readFileSync(saveFile,"utf8"));}catch(e){if(e.code!=="ENOENT")console.error("Save read:",e.message);}
const buildingFile=path.join(path.dirname(saveFile),'buildings.json');
try{for(const b of JSON.parse(fs.readFileSync(buildingFile,'utf8')))if(PLACEABLE.has(b.type))buildings.set(b.id,b);}catch(e){if(e.code!=='ENOENT')console.error('Building load:',e.message);}
const identities=new Map();
function persist(){
  for(const [ws,key] of identities){const p=players.get(ws);if(p)saves[key]={x:p.x,z:p.z,rot:p.rot,wood:p.wood,stone:p.stone,berries:p.berries,health:p.health,...Object.fromEntries(inventoryFields.map(k=>[k,p[k]||0]))};}
  try{fs.mkdirSync(path.dirname(saveFile),{recursive:true});fs.writeFileSync(saveFile+".tmp",JSON.stringify(saves));fs.renameSync(saveFile+".tmp",saveFile);fs.writeFileSync(buildingFile+".tmp",JSON.stringify([...buildings.values()]));fs.renameSync(buildingFile+".tmp",buildingFile);fs.writeFileSync(worldFile+".tmp",JSON.stringify([...buildings.values()]));fs.renameSync(worldFile+".tmp",worldFile);}catch(e){console.error("Save write:",e.message);}
}
setInterval(persist,10000).unref();
process.on("SIGTERM",()=>{persist();process.exit(0);});

function spawn(type){
  const angle=Math.random()*Math.PI*2, radius=Math.random()<0.25?5+Math.random()*30:35+Math.sqrt(Math.random())*115;
  const item={id:randomUUID(),type,x:Math.cos(angle)*radius,z:Math.sin(angle)*radius};
  resources.set(item.id,item);
}
for(const type of ["wood","stone","berry","ore","coal","fiber","clay"]) for(let i=0;i<(type==="wood"||type==="stone"||type==="berry"?100:70);i++) spawn(type);
function send(ws,data){if(ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify(data));}
function snapshot(){return {type:"state",players:[...players.values()],resources:[...resources.values()],mobs:mobState(),buildings:[...buildings.values()],recipes};}
function broadcast(data){for(const ws of players.keys())send(ws,data);}
wss.on("connection",ws=>{
  if(players.size>=4){send(ws,{type:"full",message:"Сервер заполнен"});ws.close();return;}
  const p={id:randomUUID(),name:"Путник",x:Math.random()*4-2,z:8,rot:0,wood:0,stone:0,berries:0,health:100,...Object.fromEntries(inventoryFields.map(k=>[k,0]))};
  players.set(ws,p);
  let lastMove=0;
  ws.on("error",()=>ws.terminate());
  ws.on("message",raw=>{
    let m;try{m=JSON.parse(raw.toString());}catch{return;}
    if(!m||typeof m!=="object")return;
    if(m.type==="join"){
      if(identities.has(ws))return;
      p.name=String(m.name||"Путник").slice(0,18);
      const key=typeof m.key==="string"&&/^[a-f0-9-]{36}$/i.test(m.key)?m.key:randomUUID();
      if([...identities.values()].includes(key)){ws.close(1008,"Already connected");return;}
      identities.set(ws,key);
      if(Object.hasOwn(saves,key))Object.assign(p,saves[key]);
      for(const k of ITEMS)p[k]=Number.isSafeInteger(p[k])&&p[k]>=0?p[k]:0;
      p.health=Number.isFinite(p.health)&&p.health>0?Math.min(100,p.health):100;
      send(ws,{type:"welcome",id:p.id,x:p.x,z:p.z});
      send(ws,snapshot());
    }
    if(!identities.has(ws))return;
    if(m.type==="requestState")send(ws,snapshot());
    if(m.type==="move"&&[m.x,m.z,m.rot].every(Number.isFinite)){
      const now=Date.now();if(now-lastMove<30)return;lastMove=now;
      const radius=Math.hypot(m.x,m.z),scale=radius>WORLD_RADIUS?WORLD_RADIUS/radius:1;
      p.x=m.x*scale;p.z=m.z*scale;p.rot=m.rot;
    }
    if(m.type==="gather"){
      const item=resources.get(m.id);
      if(!item||Math.hypot(p.x-item.x,p.z-item.z)>3.6)return;
      resources.delete(item.id);
      const field=item.type==="berry"?"berries":item.type;
      p[field]+=(item.type==="ore"||item.type==="coal")?(p.ironPickaxe?3:p.pickaxe?2:1):1;
      broadcast({type:"gathered",resourceId:item.id,playerId:p.id,players:[...players.values()]});
      const timer=setTimeout(()=>{spawn(item.type);broadcast(snapshot());},30000);timer.unref();
    }
    if(m.type==="craft"){
      const recipe=typeof m.item==="string"&&Object.hasOwn(recipes,m.item)?recipes[m.item]:null;
      if(!recipe)return;
      if(recipe.station&&!nearStation(p,recipe.station)){send(ws,{type:"notice",message:"Подойди к нужной станции"});return;}
      if(Object.entries(recipe.cost).some(([k,n])=>(p[k]||0)<n)){send(ws,{type:"notice",message:"Недостаточно ресурсов"});return;}
      let b=null;
      if(recipe.build){
        if(buildings.size>=500){send(ws,{type:"notice",message:"Достигнут лимит построек"});return;}
        const x=p.x+Math.sin(p.rot)*2.8,z=p.z+Math.cos(p.rot)*2.8;
        if(Math.hypot(x,z)>150||[...buildings.values()].some(o=>Math.hypot(o.x-x,o.z-z)<1.6)){send(ws,{type:"notice",message:"Выбери свободное место"});return;}
        b={id:randomUUID(),type:m.item,x,z,rot:p.rot};
      }
      for(const [k,n] of Object.entries(recipe.cost))p[k]-=n;
      if(b){buildings.set(b.id,b);broadcast(snapshot());}else{p[m.item]=(p[m.item]||0)+1;send(ws,snapshot());}
      persist();send(ws,{type:"notice",message:"Готово!"});
    }
    if(m.type==="useBandage"&&p.bandage>0&&p.health<100){p.bandage--;p.health=Math.min(100,p.health+35);send(ws,snapshot());}
    if(m.type==="collectWater"&&nearStation(p,"waterCollector"))send(ws,{type:"water"});
    if(m.type==='craft'){
      const recipe=Object.hasOwn(RECIPES,m.item)?RECIPES[m.item]:null;
      if(!recipe)return;
      if(recipe.station&&!nearStation(p,recipe.station)){send(ws,{type:'notice',message:'Подойди к нужной станции'});return;}
      if(!Object.entries(recipe.cost).every(([k,n])=>p[k]>=n)){send(ws,{type:'notice',message:'Недостаточно материалов'});return;}
      for(const [k,n] of Object.entries(recipe.cost))p[k]-=n;
      p[m.item]=(p[m.item]||0)+(recipe.qty||1);send(ws,snapshot());send(ws,{type:'notice',message:'Предмет создан'});
    }
    if(m.type==='place'&&PLACEABLE.has(m.item)&&p[m.item]>0&&buildings.size<600){
      const x=p.x+Math.sin(p.rot)*3,z=p.z+Math.cos(p.rot)*3;
      if(Math.hypot(x,z)>153||[...buildings.values()].some(b=>Math.hypot(x-b.x,z-b.z)<1.5)){send(ws,{type:'notice',message:'Здесь нельзя разместить предмет'});return;}
      const b={id:randomUUID(),type:m.item,x,z,rot:p.rot};buildings.set(b.id,b);p[m.item]--;persist();broadcast(snapshot());
    }
    if(m.type==='useBandage'&&p.bandage>0&&p.health<100){p.bandage--;p.health=Math.min(100,p.health+35);send(ws,snapshot());}
    if(m.type==="consumeBerry"&&p.berries>0){p.berries--;p.health=Math.min(100,p.health+12);send(ws,snapshot());}
  });
  ws.on("close",()=>{persist();identities.delete(ws);players.delete(ws);broadcast(snapshot());});
});
let lastTick=Date.now();const protectedUntil=new Map();
setInterval(()=>{
 const now=Date.now(),dt=Math.min(.2,(now-lastTick)/1000);lastTick=now;
 const active=[...players.entries()].filter(([ws])=>identities.has(ws));
 for(const [ws,p] of active){if(safe(p.x,p.z))p.health=Math.min(100,p.health+dt*3);if(p.health<=0){p.health=100;p.x=0;p.z=8;protectedUntil.set(p.id,now+5000);send(ws,{type:'respawn',x:p.x,z:p.z});}}
 for(const m of mobs){
  let target=null,dist=Infinity;
  for(const [ws,p] of active){if(safe(p.x,p.z)||(protectedUntil.get(p.id)||0)>now)continue;const d=Math.hypot(p.x-m.x,p.z-m.z);if(d<dist){dist=d;target=p;}}
  const range=m.type==='wolf'?17:11, chase=target&&dist<range&&Math.hypot(m.x-m.homeX,m.z-m.homeZ)<26;
  m.mode=chase?'alert':'roam';m.phase+=dt*.18;
  const tx=chase?target.x:m.homeX+Math.cos(m.phase)*5,tz=chase?target.z:m.homeZ+Math.sin(m.phase)*5;
  const dx=tx-m.x,dz=tz-m.z,d=Math.hypot(dx,dz),speed=chase?(m.type==='wolf'?4.1:3.3):1.1;
  if(d>(chase?1.5:.15)){const step=Math.min(speed*dt,d),nx=m.x+dx/d*step,nz=m.z+dz/d*step;if(!safe(nx,nz)&&Math.hypot(nx,nz)<151){m.x=nx;m.z=nz;}m.rot=Math.atan2(dx,dz);}
  if(chase&&dist<1.9&&now>=m.nextHit){m.nextHit=now+1600;target.health=Math.max(0,target.health-(m.type==='wolf'?9:12));}
 }
 broadcast({type:'state',players:[...players.values()],mobs:mobState()});
},100);
server.listen(port,"0.0.0.0",()=>console.log("LOST ISLAND CO-OP listening on "+port));
