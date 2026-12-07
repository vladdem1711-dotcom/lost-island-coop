const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawn,spawnSync}=require('node:child_process');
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
 await start();const html=await (await fetch(url)).text();assert.match(html,/LOST ISLAND/);assert.equal((await fetch(url+'/three.module.js')).status,200);const script=html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];const syntax=spawnSync(process.execPath,['--input-type=module','--check'],{input:script,encoding:'utf8'});assert.equal(syntax.status,0,syntax.stderr);
 const a=await connect(),b=await connect(),c=await connect(),d=await connect();
 const welcome=await wait(a,m=>m.type==='welcome');await wait(a,m=>m.type==='state'&&m.players.length===4);
 const extra=await connect();await wait(extra,m=>m.type==='full');
 const state=await wait(a,m=>m.type==='state'&&m.resources?.length===540);
 assert.ok(state.resources.some(r=>Math.hypot(r.x,r.z)>100));
 assert.equal(state.mobs.length,36);assert.equal(state.mobs.filter(m=>m.type==='wolf').length,24);assert.equal(state.mobs.filter(m=>m.type==='boar').length,12);
 assert.equal(Object.keys(state.recipes).length,16);assert.equal(Object.keys(state.achievementDefs).length,16);await wait(a,m=>m.type==='achievement'&&m.id==='arrival');await wait(a,m=>m.type==='achievement'&&m.id==='team');
 send(a,{type:'saveAtBed'});await wait(a,m=>m.type==='notice'&&m.message==='Подойди к кровати');
 send(a,{type:'craft',item:'ingot'});await wait(a,m=>m.type==='notice'&&m.message==='Подойди к нужной станции');
 const item=state.resources.find(r=>r.type==='wood'&&Math.hypot(r.x,r.z)>100);send(a,{type:'move',x:item.x,z:item.z,rot:1});
 await wait(b,m=>m.type==='state'&&m.players.some(p=>p.id===welcome.id&&p.x===item.x&&p.z===item.z));
 send(a,{type:'gather',id:item.id});
 await wait(b,m=>m.type==='gathered'&&m.resourceId===item.id);
 const field=item.type==='berry'?'berries':item.type;
 await wait(a,m=>m.type==='state'&&m.players.some(p=>p.id===welcome.id&&p[field]===1));
 const second=state.resources.find(r=>r.type==='wood'&&r.id!==item.id&&Math.hypot(r.x,r.z)<30);await sleep(50);send(a,{type:'move',x:second.x,z:second.z,rot:1});await wait(b,m=>m.type==='state'&&m.players.some(p=>p.id===welcome.id&&p.x===second.x&&p.z===second.z));send(a,{type:'gather',id:second.id});await wait(a,m=>m.type==='gathered'&&m.resourceId===second.id);send(a,{type:'craft',item:'plank'});await wait(a,m=>m.type==='state'&&m.players.some(p=>p.id===welcome.id&&p.plank===3&&p.wood===0));
 send(a,{type:'craft',item:'rope'});await wait(a,m=>m.type==='notice'&&m.message==='Недостаточно материалов');
 await wait(a,m=>m.type==='achievement'&&m.id==='gather1');await wait(a,m=>m.type==='achievement'&&m.id==='craft1');
 await stop();await start();
 const again=await connect(a.key);const restored=await wait(again,m=>m.type==='welcome');
 assert.equal(restored.x,second.x);assert.equal(restored.z,second.z);
 await wait(again,m=>m.type==='state'&&m.players.some(p=>p.id===restored.id&&p.plank===3&&p.wood===0&&p.achievements.includes('craft1')&&p.achievements.includes('gather1')));
 }finally{for(const ws of sockets)ws.terminate();await stop();fs.rmSync(dir,{recursive:true,force:true});}
});
