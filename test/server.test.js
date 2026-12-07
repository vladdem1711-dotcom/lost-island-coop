const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const WS=require('ws');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
test('HTTP, four clients, capacity, movement, gathering and restart persistence',{timeout:30000},async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'island-'));
 const port=18000+Math.floor(Math.random()*10000);
 const url='http://127.0.0.1:'+port;
 let child;const sockets=[];
 async function start(){child=spawn(process.execPath,['server.js'],{env:{...process.env,PORT:String(port),SAVE_DIR:dir,RAILWAY_VOLUME_MOUNT_PATH:''},stdio:'inherit'});for(let i=0;i<80;i++){try{if((await fetch(url+'/health')).ok)return;}catch{}await sleep(100);}throw Error('Server did not start');}
 async function stop(){if(child&&child.exitCode===null){const done=new Promise(r=>child.once('exit',r));child.kill('SIGTERM');await done;}}
 function connect(key=randomUUID()){return new Promise((resolve,reject)=>{const ws=new WS(url.replace('http','ws'));sockets.push(ws);const messages=[];ws.on('message',raw=>messages.push(JSON.parse(raw)));ws.on('error',reject);ws.on('open',()=>{ws.send(JSON.stringify({type:'join',key,name:'Tester'}));resolve({ws,messages,key});});});}
 async function wait(c,p){for(let i=0;i<100;i++){const m=c.messages.find(p);if(m)return m;await sleep(40);}throw Error('Expected message missing');}
 function send(c,m){c.ws.send(JSON.stringify(m));}
 try{
 await start();assert.match(await (await fetch(url)).text(),/LOST ISLAND/);
 const a=await connect(),b=await connect(),c=await connect(),d=await connect();
 const welcome=await wait(a,m=>m.type==='welcome');await wait(a,m=>m.type==='state'&&m.players.length===4);
 const extra=await connect();await wait(extra,m=>m.type==='full');
 const state=await wait(a,m=>m.type==='state'&&m.resources.length>0);
 const item=state.resources[0];send(a,{type:'move',x:item.x,z:item.z,rot:1});
 await wait(b,m=>m.type==='state'&&m.players.some(p=>p.id===welcome.id&&p.x===item.x&&p.z===item.z));
 send(a,{type:'gather',id:item.id});
 await wait(b,m=>m.type==='gathered'&&m.resourceId===item.id);
 const field=item.type==='berry'?'berries':item.type;
 await wait(a,m=>m.type==='state'&&m.players.some(p=>p.id===welcome.id&&p[field]===1));
 await stop();await start();
 const again=await connect(a.key);const restored=await wait(again,m=>m.type==='welcome');
 assert.equal(restored.x,item.x);assert.equal(restored.z,item.z);
 await wait(again,m=>m.type==='state'&&m.players.some(p=>p.id===restored.id&&p[field]===1));
 }finally{for(const ws of sockets)ws.terminate();await stop();fs.rmSync(dir,{recursive:true,force:true});}
});
