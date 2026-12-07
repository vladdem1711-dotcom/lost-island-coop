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
const saveFile=path.join(process.env.RAILWAY_VOLUME_MOUNT_PATH||process.env.SAVE_DIR||path.join(__dirname,"data"),"players.json");
let saves={};
try{saves=JSON.parse(fs.readFileSync(saveFile,"utf8"));}catch(e){if(e.code!=="ENOENT")console.error("Save read:",e.message);}
const identities=new Map();
function persist(){
  for(const [ws,key] of identities){const p=players.get(ws);if(p)saves[key]={x:p.x,z:p.z,rot:p.rot,wood:p.wood,stone:p.stone,berries:p.berries};}
  try{fs.mkdirSync(path.dirname(saveFile),{recursive:true});fs.writeFileSync(saveFile+".tmp",JSON.stringify(saves));fs.renameSync(saveFile+".tmp",saveFile);}catch(e){console.error("Save write:",e.message);}
}
setInterval(persist,10000).unref();
process.on("SIGTERM",()=>{persist();process.exit(0);});

function spawn(type){
  const angle=Math.random()*Math.PI*2, radius=Math.random()<0.25?5+Math.random()*30:35+Math.sqrt(Math.random())*115;
  const item={id:randomUUID(),type,x:Math.cos(angle)*radius,z:Math.sin(angle)*radius};
  resources.set(item.id,item);
}
for(const type of ["wood","stone","berry"]) for(let i=0;i<100;i++) spawn(type);
function send(ws,data){if(ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify(data));}
function snapshot(){return {type:"state",players:[...players.values()],resources:[...resources.values()]};}
function broadcast(data){for(const ws of players.keys())send(ws,data);}
wss.on("connection",ws=>{
  if(players.size>=4){send(ws,{type:"full",message:"Сервер заполнен"});ws.close();return;}
  const p={id:randomUUID(),name:"Путник",x:Math.random()*4-2,z:8,rot:0,wood:0,stone:0,berries:0};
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
      p[item.type==="berry"?"berries":item.type]++;
      broadcast({type:"gathered",resourceId:item.id,playerId:p.id,players:[...players.values()]});
      const timer=setTimeout(()=>{spawn(item.type);broadcast(snapshot());},30000);timer.unref();
    }
    if(m.type==="consumeBerry"&&p.berries>0){p.berries--;send(ws,snapshot());}
  });
  ws.on("close",()=>{persist();identities.delete(ws);players.delete(ws);broadcast(snapshot());});
});
setInterval(()=>broadcast({type:"state",players:[...players.values()]}),100);
server.listen(port,"0.0.0.0",()=>console.log("LOST ISLAND CO-OP listening on "+port));
