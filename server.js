const http = require("http");
const fs = require("fs");
const path = require("path");
const WebSocket = require("ws");
const PORT = process.env.PORT || 3000;
const MAX_PLAYERS = 4;
const publicDir = path.join(__dirname, "public");
function rand(a,b){return a+Math.random()*(b-a)}
function createResources(){const out=[];for(let i=0;i<24;i++){const a=Math.random()*Math.PI*2,r=7+Math.random()*29;out.push({id:`wood-${i}`,type:"wood",x:Math.cos(a)*r,z:Math.sin(a)*r})}for(let i=0;i<20;i++){const a=Math.random()*Math.PI*2,r=7+Math.random()*29;out.push({id:`stone-${i}`,type:"stone",x:Math.cos(a)*r,z:Math.sin(a)*r})}
 for(let i=0;i<18;i++){const a=Math.random()*Math.PI*2,r=8+Math.random()*28;out.push({id:`berry-${i}`,type:"berry",x:Math.cos(a)*r,z:Math.sin(a)*r})}
 return out}
let resources=createResources();const players=new Map();let nextId=1;
const server=http.createServer((req,res)=>{let requested;try{requested=req.url==="/"?"/index.html":decodeURIComponent(req.url.split("?")[0])}catch{res.writeHead(400);return res.end("Bad request")}const file=path.resolve(publicDir,"."+requested);if(!file.startsWith(path.resolve(publicDir)+path.sep)){res.writeHead(403);return res.end("Forbidden")}fs.readFile(file,(err,data)=>{if(err){res.writeHead(404);return res.end("Not found")}const ext=path.extname(file);const types={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".png":"image/png",".jpg":"image/jpeg",".svg":"image/svg+xml"};res.writeHead(200,{"Content-Type":types[ext]||"application/octet-stream","Cache-Control":"no-cache","X-Content-Type-Options":"nosniff"});res.end(data)})});
const wss=new WebSocket.Server({server,maxPayload:2048});
function state(){return {type:"state",players:[...players.values()].map(p=>({id:p.id,name:p.name,x:p.x,z:p.z,rot:p.rot,wood:p.wood,stone:p.stone,berries:p.berries})),resources}}
function sendAll(data){const msg=JSON.stringify(data);for(const p of players.values())if(p.ws.readyState===WebSocket.OPEN)p.ws.send(msg)}
function sendState(){sendAll(state())}
wss.on("connection",ws=>{if(players.size>=MAX_PLAYERS){ws.send(JSON.stringify({type:"full",message:"В комнате уже 4 игрока."}));ws.close();return}
 const id=`Игрок ${nextId++}`,p={id,name:id,ws,x:rand(-2,2),z:rand(-2,2),rot:0,wood:0,stone:0,berries:0,lastMove:0,lastX:0,lastZ:0};players.set(id,p);ws.send(JSON.stringify({type:"welcome",id,maxPlayers:MAX_PLAYERS,x:p.x,z:p.z}));sendState();
 ws.on("message",raw=>{let m;try{m=JSON.parse(raw.toString())}catch{return}if(!m||typeof m.type!=="string")return;
  if(m.type==="join"&&typeof m.name==="string"){p.name=m.name.replace(/[<>\\u0000-\\u001f]/g,"").trim().slice(0,18)||id;sendState()}
  else if(m.type==="move"){const now=Date.now();if(now-p.lastMove<30)return;const x=Number(m.x),z=Number(m.z),rot=Number(m.rot);if(!Number.isFinite(x)||!Number.isFinite(z)||!Number.isFinite(rot))return;const nx=Math.max(-39,Math.min(39,x)),nz=Math.max(-39,Math.min(39,z));const dt=Math.max(.03,Math.min(.5,(now-(p.lastMove||now-50))/1000));const distance=Math.hypot(nx-p.x,nz-p.z);if(distance>Math.max(1.2,dt*13))return;if(Math.hypot(nx,nz)>40)return;p.x=nx;p.z=nz;p.rot=rot;p.lastMove=now}
  else if(m.type==="consumeBerry"){if(p.berries>0){p.berries--;sendState()}}
  else if(m.type==="gather"&&typeof m.id==="string"){const i=resources.findIndex(r=>r.id===m.id);if(i>=0){const r=resources[i];if(Math.hypot(p.x-r.x,p.z-r.z)<3.2){resources.splice(i,1);if(r.type==="wood")p.wood++;else if(r.type==="stone")p.stone++;else p.berries++;sendAll({type:"gathered",resourceId:r.id,playerId:p.name,resourceType:r.type,players:[...players.values()].map(q=>({id:q.id,name:q.name,x:q.x,z:q.z,rot:q.rot,wood:q.wood,stone:q.stone,berries:q.berries}))})}}}
  else if(m.type==="requestState")ws.send(JSON.stringify(state()))
 });ws.on("close",()=>{players.delete(id);sendAll({type:"left",id,state:state()})});ws.on("error",()=>{});
});
// Broadcast at 10 Hz instead of sending a full world snapshot for every movement packet.
const stateTimer=setInterval(sendState,100);
const heartbeat=setInterval(()=>{for(const p of players.values()){if(p.ws.readyState===WebSocket.OPEN){if(p.ws.isAlive===false){p.ws.terminate();continue}p.ws.isAlive=false;p.ws.ping()}}},25000);
wss.on("connection",ws=>{ws.isAlive=true;ws.on("pong",()=>ws.isAlive=true)});
server.listen(PORT,"0.0.0.0",()=>console.log(`LOST ISLAND CO-OP 0.5 listening on ${PORT}`));
process.on("SIGTERM",()=>{clearInterval(stateTimer);clearInterval(heartbeat);server.close(()=>process.exit(0))});
