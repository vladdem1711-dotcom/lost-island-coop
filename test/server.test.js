const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawn,spawnSync}=require('node:child_process');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const WS=require('ws');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
test('HTTP, four clients, capacity, movement, gathering and restart persistence',{timeout:90000},async()=>{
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
 await start();const html=await (await fetch(url)).text();assert.match(html,/LOST ISLAND/);for(const id of ['worldMapPanel','worldMapCanvas','journalHistory','storyRecord','compassHud','onboarding','craftCategory'])assert.ok(html.includes('id="'+id+'"'),'Missing UI: '+id);for(const marker of ['id="graphicsQuality"','const qualityPresets=','const skyUniforms=','function updateAtmosphere(','foliageMat.onBeforeCompile','sceneryChunks.push','const moteGeo='])assert.ok(html.includes(marker),'Missing graphics feature: '+marker);for(const id of ['actionBar','navResume','navCraft','navStory','navRunes','navAchievements','navHelp','contextPrompt','craftSearch','craftFilter','helpPanel','startMessage'])assert.ok(html.includes('id="'+id+'"'),'Missing interface element: '+id);const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length,'Duplicate interface IDs');assert.equal((await fetch(url+'/three.module.js')).status,200);const script=html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];const syntax=spawnSync(process.execPath,['--input-type=module','--check'],{input:script,encoding:'utf8'});assert.equal(syntax.status,0,syntax.stderr);
 const a=await connect(),b=await connect(),c=await connect(),d=await connect();
 const welcome=await wait(a,m=>m.type==='welcome');for(const player of [a,b,c,d]){const w=await wait(player,m=>m.type==='welcome');assert.equal(w.fresh,true);assert.ok(Math.hypot(w.x-90,w.z-730)>=4.99&&Math.hypot(w.x-90,w.z-730)<=8.01);assert.ok(Math.hypot(w.x,w.z-40)>48);}await wait(a,m=>m.type==='state'&&m.players.length===4);
 const extra=await connect();await wait(extra,m=>m.type==='full');
 const state=await wait(a,m=>m.type==='state'&&m.resources?.length===3440);
 assert.ok(state.resources.some(r=>Math.hypot(r.x,r.z)>300));assert.equal(state.worldRadius,780);assert.equal(state.safeCamp.x,0);assert.equal(state.safeCamp.z,40);assert.equal(state.safeCamp.radius,48);assert.equal(state.shipwreck.x,90);assert.equal(state.shipwreck.z,730);assert.ok(html.includes('id="campDistance"'));
 assert.equal(state.mobs.length,150);assert.equal(state.mobs.filter(m=>m.type==='wolf').length,100);assert.equal(state.mobs.filter(m=>m.type==='boar').length,50);
 assert.equal(Object.keys(state.recipes).length,22);assert.equal(state.sideSites.length,120);assert.equal(Object.keys(state.cropDefs).length,6);assert.ok(html.includes('id="farmPanel"'));assert.equal(new Set(state.sideSites.map(s=>s.type)).size,5);assert.equal(Object.keys(state.enchantDefs).length,8);assert.equal(state.resources.filter(r=>r.type==='crystal').length,200);assert.equal(Object.keys(state.achievementDefs).length,26);await wait(a,m=>m.type==='achievement'&&m.id==='arrival');await wait(a,m=>m.type==='achievement'&&m.id==='team');
 send(a,{type:'saveAtBed'});await wait(a,m=>m.type==='notice'&&m.message==='Подойди к кровати');
 send(a,{type:'loot',item:state.sideSites[0].id});await wait(a,m=>m.type==='notice'&&m.message==='Подойди к сундуку');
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
 await stop();
 const savePath=path.join(dir,'world-save.json'),saved=JSON.parse(fs.readFileSync(savePath,'utf8'));saved.players[a.key].plank=11;saved.players[a.key].fiber=6;saved.players[a.key].rope=2;saved.players[a.key].x=0;saved.players[a.key].z=8;saved.players[a.key].rot=0;saved.buildings.push({id:'test-bench',type:'workbench',x:3,z:8,rot:0});fs.writeFileSync(savePath,JSON.stringify(saved));await start();
 const again=await connect(a.key);const restored=await wait(again,m=>m.type==='welcome');
 assert.equal(restored.x,0);assert.equal(restored.z,8);assert.equal(restored.fresh,false);
 await wait(again,m=>m.type==='state'&&m.players.some(p=>p.id===restored.id&&p.plank===11&&p.wood===0&&p.achievements.includes('craft1')&&p.achievements.includes('gather1')));
 send(again,{type:'craft',item:'bed'});await wait(again,m=>m.type==='state'&&m.players.some(p=>p.id===restored.id&&p.bed===1&&p.plank===3));
 send(again,{type:'place',item:'bed'});const placed=await wait(again,m=>m.type==='state'&&m.buildings?.some(b=>b.type==='bed'));const bed=placed.buildings.find(b=>b.type==='bed');
 send(again,{type:'saveAtBed'});await wait(again,m=>m.type==='saved'&&m.bedId===bed.id);
 await stop();const final=JSON.parse(fs.readFileSync(savePath,'utf8'));assert.equal(final.players[a.key].bedId,bed.id);assert.ok(final.players[a.key].achievements.includes('bed'));assert.ok(Number.isFinite(final.players[a.key].hunger));assert.ok(Number.isFinite(final.players[a.key].thirst));for(const k of ['wood','stone','fiber','clay','coal','ore','plank','rope','brick','ingot','ironPlate','bandage','torch','campfire','bed'])final.players[a.key][k]=200;final.players[a.key].xp=500;final.players[a.key].totalXP=500;final.players[a.key].crystal=10;final.players[a.key].carrotSeed=2;final.players[a.key].wateringCan=1;final.buildings.push({id:'test-well',type:'well',x:12,z:8,rot:0},{id:'ripe-plot',type:'garden',x:8,z:8,rot:0,crop:{seed:'berrySeed',plantedAt:Date.now()-200000,wateredAt:Date.now()-200000,readyAt:Date.now()-1000}});fs.writeFileSync(savePath,JSON.stringify(final));await start();const last=await connect(a.key);await wait(last,m=>m.type==='state'&&m.buildings?.some(b=>b.id===bed.id)&&m.players.some(p=>p.bedId===bed.id&&p.achievements.includes('bed')));
 const initial=await wait(last,m=>m.type==='state'&&m.story?.phase==='locked');
 async function visit(o){await sleep(60);const at=last.messages.length;send(last,{type:'move',x:o.x,z:o.z,rot:0});await wait(last,m=>last.messages.indexOf(m)>=at&&m.type==='state'&&m.players.some(p=>p.id===last.messages.find(x=>x.type==='welcome').id&&p.x===o.x&&p.z===o.z));}
 assert.equal(initial.story.total,48);assert.equal(initial.story.objective.kind,'investigation');assert.equal(initial.story.evidenceNodes.length,3);assert.equal(initial.journalEntries.length,0);send(last,{type:'enchant',item:'guard'});await wait(last,m=>m.type==='notice'&&m.message==='Подойди к магическому алтарю');await visit(initial.altars[0]);send(last,{type:'enchant',item:'guard'});await wait(last,m=>m.type==='state'&&m.players.some(p=>p.enchants?.guard===1&&p.xp===400&&p.crystal===8));send(last,{type:'enchant',item:'guard'});await wait(last,m=>m.type==='notice'&&m.message==='Продвинься по сюжету для этой ступени');send(last,{type:'storyInteract'});await wait(last,m=>m.type==='notice'&&m.message==='Следуй к отмеченной цели задания');
 const cache=initial.sideSites[0];await visit(cache);send(last,{type:'loot',item:cache.id});const reward=await wait(last,m=>m.type==='lootFound');assert.equal(reward.xp,60);if(reward.enchantment){assert.equal(reward.enchantment.tier,1);assert.ok(Object.hasOwn(initial.enchantDefs,reward.enchantment.key));await wait(last,m=>m.type==='achievement'&&m.id==='ancientGift');}assert.ok(reward.rewards.wood>=4);await wait(last,m=>m.type==='state'&&m.sideSites?.some(s=>s.id===cache.id&&s.opened));send(last,{type:'loot',item:cache.id});await wait(last,m=>m.type==='notice'&&m.message==='Этот тайник уже пуст');
 await visit({x:8,z:8});send(last,{type:'farm',item:'ripe-plot',action:'harvest'});await wait(last,m=>m.type==='achievement'&&m.id==='firstHarvest');await wait(last,m=>m.type==='state'&&m.buildings?.some(b=>b.id==='ripe-plot'&&!b.crop)&&m.players.some(p=>p.id===last.messages.find(x=>x.type==='welcome').id&&p.berrySeed>=1));
 await visit({x:12,z:8});send(last,{type:'fillWater'});await wait(last,m=>m.type==='state'&&m.players.some(p=>p.id===last.messages.find(x=>x.type==='welcome').id&&p.water===8));
 await visit({x:18,z:8});send(last,{type:'craft',item:'garden'});await wait(last,m=>m.type==='state'&&m.players.some(p=>p.id===last.messages.find(x=>x.type==='welcome').id&&p.garden===1));send(last,{type:'place',item:'garden'});const gardenState=await wait(last,m=>m.type==='state'&&m.buildings?.some(b=>b.type==='garden'&&b.id!=='ripe-plot'));const garden=gardenState.buildings.find(b=>b.type==='garden'&&b.id!=='ripe-plot');await visit(garden);send(last,{type:'farm',item:garden.id,action:'plant',seed:'carrotSeed'});await wait(last,m=>m.type==='state'&&m.buildings?.some(b=>b.id===garden.id&&b.crop?.seed==='carrotSeed'));send(last,{type:'farm',item:garden.id,action:'harvest'});await wait(last,m=>m.type==='notice'&&m.message==='Урожай ещё не созрел');send(last,{type:'farm',item:garden.id,action:'water'});await wait(last,m=>m.type==='state'&&m.buildings?.some(b=>b.id===garden.id&&b.crop?.readyAt>b.crop?.wateredAt)&&m.players.some(p=>p.id===last.messages.find(x=>x.type==='welcome').id&&p.water===7));

 for(let i=0;i<48;i++){const q=await wait(last,m=>m.type==='state'&&m.story?.mission===i&&m.story.objective);await visit(q.story.objective);send(last,{type:'storyInteract'});if(q.story.objective.evidence){for(let k=0;k<q.story.objective.evidence.length;k++){await visit(q.story.evidenceNodes[k]);send(last,{type:'storyInteract'});if(k+1<q.story.objective.evidence.length)await wait(last,m=>m.type==='state'&&m.story?.mission===i&&m.story.evidence.includes(k));}}if(q.story.objective.puzzle){await wait(last,m=>m.type==='notice'&&m.message==='Материалы готовы. Настрой кристаллы по подсказке.');for(let k=0;k<q.story.objective.puzzle.length;k++){await visit(q.story.puzzleNodes[q.story.objective.puzzle[k]]);send(last,{type:'storyInteract'});if(k+1<q.story.objective.puzzle.length)await wait(last,m=>m.type==='state'&&m.story?.mission===i&&m.story.puzzleStep===k+1);}}await wait(last,m=>m.type==='state'&&m.story?.mission===i+1);}
 await wait(last,m=>m.type==='achievement'&&m.id==='expedition');const journal=await wait(last,m=>m.type==='state'&&m.journalEntries?.length===48);assert.equal(journal.journalEntries[0].speaker,'Капитан Рей');assert.ok(journal.journalEntries.every(e=>e.record));
 await visit(initial.story.arena);send(last,{type:'storyInteract'});
 for(let round=1;round<=3;round++){const trial=await wait(last,m=>m.type==='state'&&m.story?.phase==='trial'&&m.story.round===round&&m.story.step===0);for(let step=0;step<3;step++){await visit(trial.story.nodes[trial.story.sequence[step]]);send(last,{type:'storyInteract'});if(step<2)await wait(last,m=>m.type==='state'&&m.story?.round===round&&m.story.step===step+1);}}
 await wait(last,m=>m.type==='storyComplete');await wait(last,m=>m.type==='achievement'&&m.id==='guardian');await stop();const finished=JSON.parse(fs.readFileSync(savePath,'utf8'));assert.equal(finished.worldScale,5);assert.ok(finished.buildings.find(b=>b.id===garden.id)?.crop?.readyAt);assert.ok(finished.players[a.key].achievements.includes('firstPlant'));assert.equal(finished.story.phase,'complete');assert.equal(finished.story.mission,48);assert.equal(finished.story.seals.length,3);assert.ok(finished.openedCaches.includes(cache.id));assert.ok(finished.players[a.key].achievements.includes('treasure'));assert.equal(finished.players[a.key].enchants.guard,1);assert.ok(finished.players[a.key].achievements.includes('enchanter'));assert.ok(finished.players[a.key].totalXP>500);
 }finally{for(const ws of sockets)ws.terminate();await stop();fs.rmSync(dir,{recursive:true,force:true});}
});

// Run the exact server drop logic with a deterministic random source.
test('Rare enchantment chances and unlocked tiers',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8'),vm=require('node:vm');
 const lines=source.split('\n');
 const snippet=['const ENCHANTS=','const TIER_MISSIONS=','const rank=','const runeChance=','function rollLootEnchant('].map(start=>{const line=lines.find(l=>l.startsWith(start));assert.ok(line,start);return line;}).join('\n');
 const ctx={story:{mission:0}};vm.createContext(ctx);vm.runInContext(snippet+'\nthis.roll=rollLootEnchant;this.chance=runeChance;',ctx);
 const common={type:'camp',rarity:'common'},wreck={type:'wreck',rarity:'rare'},ruin={type:'ruin',rarity:'rare'};
 assert.equal(ctx.chance(common),.02);assert.equal(ctx.chance(wreck),.05);assert.equal(ctx.chance(ruin),.08);
 const p={enchants:{}};assert.equal(ctx.roll(p,common,()=>.02),null);const drop=ctx.roll(p,common,()=>0);assert.equal(drop.tier,1);assert.equal(p.enchants[drop.key],1);
 const another=ctx.roll(p,common,()=>0);assert.notEqual(another.key,drop.key);
 const full={enchants:Object.fromEntries(['fortune','guard','speed','regen','endurance','night','fertility','nature'].map(k=>[k,1]))};
 assert.equal(ctx.roll(full,ruin,()=>0),null);ctx.story.mission=8;assert.equal(ctx.roll(full,ruin,()=>0).tier,2);
 ctx.story.mission=20;assert.equal(ctx.roll(full,ruin,()=>0).tier,3);assert.equal(ctx.roll(full,ruin,()=>.08),null);
});
