const http = require("http");
const fs = require("fs");
const path = require("path");
const WebSocket = require("ws");

const PORT = process.env.PORT || 3000;
const MAX_PLAYERS = 4;
const publicDir = path.join(__dirname, "public");

function createResources() {
  const out = [];
  for (let i=0;i<22;i++) { const a=Math.random()*Math.PI*2,r=7+Math.random()*30; out.push({id:`wood-${i}`,type:"wood",x:Math.cos(a)*r,z:Math.sin(a)*r}); }
  for (let i=0;i<18;i++) { const a=Math.random()*Math.PI*2,r=7+Math.random()*31; out.push({id:`stone-${i}`,type:"stone",x:Math.cos(a)*r,z:Math.sin(a)*r}); }
  return out;
}
let resources=createResources();
const players=new Map();
let nextId=1;

const server=http.createServer((req,res)=>{
  const requested=req.url==="/"?"/index.html":decodeURIComponent(req.url.split("?")[0]);
  const file=path.normalize(path.join(publicDir,requested));
  if(!file.startsWith(publicDir)){res.writeHead(403);return res.end("Forbidden");}
  fs.readFile(file,(err,data)=>{
    if(err){res.writeHead(404);return res.end("Not found");}
    const ext=path.extname(file);
    res.writeHead(200,{"Content-Type":ext===".html"?"text/html; charset=utf-8":ext===".js"?"text/javascript; charset=utf-8":"application/octet-stream","Cache-Control":"no-cache"});
    res.end(data);
  });
});
const wss=new WebSocket.Server({server});
function state(){return {type:"state",players:[...players.values()].map(p=>({id:p.id,x:p.x,z:p.z,rot:p.rot,wood:p.wood,stone:p.stone})),resources};}
function sendAll(data){const msg=JSON.stringify(data);for(const p of players.values())if(p.ws.readyState===WebSocket.OPEN)p.ws.send(msg);}
function sendState(){sendAll(state());}
wss.on("connection",ws=>{
  if(players.size>=MAX_PLAYERS){ws.send(JSON.stringify({type:"full",message:"В комнате уже 4 игрока."}));ws.close();return;}
  const id=`Игрок ${nextId++}`,p={id,ws,x:(Math.random()-.5)*4,z:(Math.random()-.5)*4,rot:0,wood:0,stone:0,lastMove:0};
  players.set(id,p);
  ws.send(JSON.stringify({type:"welcome",id,maxPlayers:MAX_PLAYERS}));
  sendState();
  ws.on("message",raw=>{
    if(raw.length>2048)return;
    let m;try{m=JSON.parse(raw.toString())}catch{return}
    if(m.type==="move"){
      const now=Date.now();if(now-p.lastMove<40)return;p.lastMove=now;
      const x=Number(m.x),z=Number(m.z),rot=Number(m.rot);
      if(Number.isFinite(x)&&Number.isFinite(z)&&Number.isFinite(rot)){
        p.x=Math.max(-39,Math.min(39,x));p.z=Math.max(-39,Math.min(39,z));p.rot=rot;
        // Broadcast authoritative player positions so everyone sees movement.
        sendState();
      }
    } else if(m.type==="gather"&&typeof m.id==="string"){
      const i=resources.findIndex(r=>r.id===m.id);
      if(i>=0){const r=resources[i];if(Math.hypot(p.x-r.x,p.z-r.z)<3.2){resources.splice(i,1);if(r.type==="wood")p.wood++;else p.stone++;sendAll({type:"gathered",resourceId:r.id,playerId:id,resourceType:r.type,players:[...players.values()].map(q=>({id:q.id,x:q.x,z:q.z,rot:q.rot,wood:q.wood,stone:q.stone}))});}}
    } else if(m.type==="requestState")ws.send(JSON.stringify(state()));
  });
  ws.on("close",()=>{players.delete(id);sendAll({type:"left",id,state:state()});});
});
const heartbeat=setInterval(()=>{for(const p of players.values())if(p.ws.readyState===WebSocket.OPEN)p.ws.ping();},25000);
wss.on("close",()=>clearInterval(heartbeat));
server.listen(PORT,"0.0.0.0",()=>console.log(`LOST ISLAND CO-OP on port ${PORT}`));
