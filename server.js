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
  if (pathname === "/three.module.js") {return fs.readFile(path.join(__dirname,"node_modules","three","build","three.module.js"),(err,body)=>{if(err){res.writeHead(500);return res.end("Missing graphics module");}res.writeHead(200,{"Content-Type":"text/javascript; charset=utf-8"});res.end(body);});}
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
RECIPES.bed={cost:{plank:8,fiber:6,rope:2},station:'workbench'};
const ENCHANTS={"fortune":{"name":"Удача","description":"Шанс на дополнительный ресурс: 15/30/45%","cost":[100,250,500]},"guard":{"name":"Защита","description":"Снижение игрового урона: 10/20/30%","cost":[100,250,500]},"speed":{"name":"Скорость","description":"Скорость движения: +5/10/15%","cost":[100,250,500]},"regen":{"name":"Регенерация","description":"Восстановление здоровья вне опасности: 0.3/0.6/0.9 в секунду","cost":[100,250,500]},"endurance":{"name":"Выносливость","description":"Расход энергии при беге: −10/20/30%","cost":[100,250,500]},"night":{"name":"Ночное зрение","description":"Улучшение освещения ночью","cost":[100,250,500]}};
const ALTARS=[{x:15,z:9},{x:-65,z:-78}];
const TIER_MISSIONS=[0,8,20];
const TIER_CRYSTALS=[2,4,7];
const rank=(p,k)=>p.enchants?.[k]||0;
function awardXP(p,n){p.xp=Math.min(Number.MAX_SAFE_INTEGER,p.xp+n);p.totalXP=Math.min(Number.MAX_SAFE_INTEGER,p.totalXP+n);p.level=Math.min(50,1+Math.floor(p.totalXP/250));}
const ITEMS=['wood','stone','berries','ore','coal','clay','fiber','crystal',...Object.keys(RECIPES)];
const ACH={"arrival":["Первый шаг","Войти в мир"],"gather1":["Первые находки","Собрать первый ресурс"],"gather50":["Запасливый","Собрать 50 ресурсов"],"craft1":["Мастер на все руки","Создать первый предмет"],"craft25":["Ремесленник","Создать 25 предметов"],"bench":["Начало цивилизации","Разместить верстак"],"furnace":["Эра огня","Разместить печку"],"iron":["Железный век","Выплавить первый слиток"],"builder":["Архитектор","Разместить 10 объектов"],"explore":["За горизонтом","Добраться до окраины острова"],"ruins":["Тайны прошлого","Посетить каменные руины"],"team":["Не один","Войти в мир вместе с другим игроком"],"ore":["Подземные богатства","Добыть железную руду"],"pickaxe":["Прочный инструмент","Создать железную кирку"],"camp":["Дом на острове","Разместить костёр"]};
ACH.bed=['Свой уголок','Сохранить прогресс у кровати'];
ACH.enchanter=['Магия острова','Получить первое зачарование'];
ACH.masterRune=['Мастер рун','Улучшить зачарование до третьей ступени'];
function unlock(ws,p,id){if(p.achievements.includes(id))return;p.achievements.push(id);send(ws,{type:'achievement',id,title:ACH[id][0],description:ACH[id][1]});}
const PLACEABLE=new Set(['workbench','furnace','campfire','wall','floor','chest','torch','bed']);
const buildings=new Map();
const nearStation=(p,type)=>[...buildings.values()].some(b=>b.type===type&&Math.hypot(p.x-b.x,p.z-b.z)<5);
const mobs = [];
const SAFE_CAMP={x:0,z:8,radius:22,name:'Безопасный лагерь'};
const SHIPWRECK={x:18,z:132,name:'Место кораблекрушения'};
const safe=(x,z)=>Math.hypot(x-SAFE_CAMP.x,z-SAFE_CAMP.z)<SAFE_CAMP.radius;
const spawnAtWreck=()=>{const a=Math.random()*Math.PI*2,r=5+Math.random()*3;return {x:SHIPWRECK.x+Math.cos(a)*r,z:SHIPWRECK.z+Math.sin(a)*r,rot:Math.PI};};
for(let i=0;i<36;i++){const a=i*2.399963,r=32+(i*37%110),x=Math.cos(a)*r,z=Math.sin(a)*r; mobs.push({id:'mob-'+i,type:i%3===0?'boar':'wolf',x,z,homeX:x,homeZ:z,rot:a,mode:'roam',phase:a,nextHit:0});}
const mobState=()=>mobs.map(({id,type,x,z,rot,mode})=>({id,type,x,z,rot,mode}));
const saveFile=path.join(process.env.RAILWAY_VOLUME_MOUNT_PATH||process.env.SAVE_DIR||path.join(__dirname,"data"),"players.json");
let saves={};
try{saves=JSON.parse(fs.readFileSync(saveFile,"utf8"));}catch(e){if(e.code!=="ENOENT")console.error("Save read:",e.message);}
const buildingFile=path.join(path.dirname(saveFile),'buildings.json');
try{for(const b of JSON.parse(fs.readFileSync(buildingFile,'utf8')))if(PLACEABLE.has(b.type))buildings.set(b.id,b);}catch(e){if(e.code!=='ENOENT')console.error('Building load:',e.message);}
const combinedFile=path.join(path.dirname(saveFile),'world-save.json');
try{const data=JSON.parse(fs.readFileSync(combinedFile,'utf8'));if(data.players&&Array.isArray(data.buildings)){saves=data.players;buildings.clear();for(const b of data.buildings)if(PLACEABLE.has(b.type))buildings.set(b.id,b);}}catch(e){if(e.code!=='ENOENT')console.error('World save read:',e.message);}
// Shared story: three island seals, then the ancient guardian's trials.
const MISSIONS=[{"chapter":"1. Сигнал бедствия","id":"wreck","name":"Обломки судна","x":18,"z":132,"description":"Осмотри выброшенные на берег обломки. Найди запись о трёх печатях.","cost":{}},{"id":"beach","name":"Спасательная шлюпка","x":45,"z":126,"description":"Осмотри шлюпку и собери материалы для её восстановления.","cost":{"wood":10,"fiber":8},"chapter":"1. Сигнал бедствия"},{"chapter":"1. Сигнал бедствия","id":"camp","name":"Лагерь экспедиции","x":10,"z":-9,"description":"Собери припасы для долгого путешествия.","cost":{"wood":8,"stone":6,"fiber":6}},{"id":"beacon","name":"Маяк на берегу","x":-18,"z":139,"description":"Восстанови сигнальный фонарь. В его памяти осталась запись о шторме.","cost":{"torch":2,"stone":8},"puzzle":[0,2,1],"chapter":"1. Сигнал бедствия"},{"chapter":"2. Первые следы","id":"watch","name":"Старый наблюдательный пост","x":69,"z":-30,"description":"Восстанови настил поста и найди карту острова.","cost":{"plank":8,"rope":2}},{"id":"survey","name":"Полевой лагерь","x":42,"z":38,"description":"Подготовь инструменты и проверь архивные метки.","cost":{"campfire":1,"plank":6},"chapter":"2. Первые следы"},{"chapter":"2. Первые следы","id":"trail","name":"Лесная тропа","x":-30,"z":52,"description":"Найди записку пропавшей экспедиции.","cost":{}},{"id":"roots","name":"Святилище корней","x":-64,"z":95,"description":"Настрой три камня, чтобы открыть записку о лесной печати.","cost":{"rope":2},"puzzle":[2,0,1,2],"chapter":"2. Первые следы"},{"chapter":"3. Тайна леса","id":"shelter","name":"Заброшенное убежище","x":-89,"z":69,"description":"Восстанови убежище и прочитай журнал.","cost":{"plank":9,"rope":3,"bandage":2}},{"id":"grove","name":"Древняя роща","x":-131,"z":5,"description":"Собери материалы для восстановления знаков экспедиции.","cost":{"fiber":12,"plank":6},"chapter":"3. Тайна леса"},{"chapter":"3. Тайна леса","id":"forest","name":"Лесной алтарь","x":-112,"z":27,"description":"Восстанови печать леса. Она реагирует на природные материалы.","cost":{"wood":12,"fiber":12,"stone":8},"seal":"forest"},{"id":"stonebook","name":"Каменная библиотека","x":-102,"z":-12,"description":"Восстанови каменные таблички и расшифруй последовательность.","cost":{"stone":10},"puzzle":[1,2,0,1],"chapter":"3. Тайна леса"},{"chapter":"4. Каменные механизмы","id":"quarry","name":"Старый карьер","x":-120,"z":-24,"description":"Подготовь каменный механизм для запуска.","cost":{"stone":12,"clay":8}},{"id":"claybank","name":"Глиняная долина","x":-93,"z":-55,"description":"Подготовь сырьё для второй мастерской.","cost":{"clay":12,"coal":6},"chapter":"4. Каменные механизмы"},{"chapter":"4. Каменные механизмы","id":"kiln","name":"Мастерская древних","x":-79,"z":-36,"description":"Изготовь кирпичи в печке и восстанови основание.","cost":{"brick":8,"plank":6}},{"id":"waterworks","name":"Сухой водовод","x":-48,"z":-38,"description":"Восстанови каналы старого сооружения.","cost":{"brick":8,"plank":6},"puzzle":[0,1,2,0],"chapter":"4. Каменные механизмы"},{"chapter":"5. Забытые станции","id":"relay","name":"Каменная станция","x":-25,"z":-118,"description":"Запусти первый механизм острова.","cost":{"brick":6,"coal":5}},{"id":"relay2","name":"Резервная станция","x":-12,"z":-102,"description":"Соедини резервные механизмы.","cost":{"brick":6,"rope":2},"chapter":"5. Забытые станции"},{"chapter":"5. Забытые станции","id":"mine","name":"Рудная жила","x":22,"z":-115,"description":"Добудь руду киркой и доставь её к старой станции.","cost":{"ore":10,"coal":6}},{"id":"orecamp","name":"Лагерь геологов","x":45,"z":-105,"description":"Пополните запас руды для древней мастерской.","cost":{"ore":10,"coal":8},"chapter":"5. Забытые станции"},{"chapter":"6. Железная эпоха","id":"forge","name":"Забытый плавильный пост","x":72,"z":-89,"description":"Выплавь железо и восстанови соединения.","cost":{"ingot":5,"brick":4}},{"id":"smith","name":"Мастерская мастера","x":81,"z":-64,"description":"Настрой механизм с помощью железных деталей.","cost":{"ingot":4,"ironPlate":2},"puzzle":[2,1,0,2],"chapter":"6. Железная эпоха"},{"chapter":"6. Железная эпоха","id":"bridge","name":"Разрушенный переход","x":117,"z":-25,"description":"Почини металлические детали перехода.","cost":{"ironPlate":3,"plank":9,"rope":3}},{"id":"ironbridge","name":"Опоры перехода","x":121,"z":-49,"description":"Восстанови опоры, ведущие к побережью.","cost":{"ironPlate":3,"brick":6},"chapter":"6. Железная эпоха"},{"chapter":"7. Голос моря","id":"signal","name":"Береговая сигнальная башня","x":139,"z":18,"description":"Восстанови сигнальный механизм.","cost":{"ingot":3,"coal":5}},{"id":"lighthouse","name":"Верхний маяк","x":128,"z":39,"description":"Восстанови систему древнего маяка и настрой световые кристаллы.","cost":{"ingot":4,"brick":4},"puzzle":[1,0,2,1,0],"chapter":"7. Голос моря"},{"chapter":"7. Голос моря","id":"coast","name":"Морской алтарь","x":95,"z":20,"description":"Активируй печать моря.","cost":{"brick":6,"ironPlate":2},"seal":"coast"},{"id":"tidal","name":"Приливная станция","x":103,"z":83,"description":"Восстанови устройство, считывающее приливы.","cost":{"ironPlate":2,"rope":3},"chapter":"7. Голос моря"},{"chapter":"8. Маяки и бухты","id":"cove","name":"Затерянная бухта","x":70,"z":112,"description":"Найди последнюю запись экспедиции.","cost":{}},{"id":"cove2","name":"Грот бухты","x":38,"z":133,"description":"Расшифруй следы пропавшей экспедиции.","cost":{},"puzzle":[2,0,1,0],"chapter":"8. Маяки и бухты"},{"chapter":"8. Маяки и бухты","id":"supply","name":"Высокогорный склад","x":-18,"z":112,"description":"Подготовь припасы для восстановления горной станции.","cost":{"plank":9,"bandage":3,"rope":3}},{"id":"highcamp","name":"Горное убежище","x":-40,"z":104,"description":"Подготовь кровать и запасы для экспедиции.","cost":{"bed":1,"bandage":2},"chapter":"8. Маяки и бухты"},{"chapter":"9. Горная экспедиция","id":"highpost","name":"Верхняя станция","x":-106,"z":-67,"description":"Восстанови опоры древнего механизма.","cost":{"ironPlate":3,"brick":8}},{"id":"ridge","name":"Хребет эха","x":-112,"z":-46,"description":"Настрой резонаторы по древней последовательности.","cost":{"brick":6,"ingot":3},"puzzle":[0,2,1,0,2],"chapter":"9. Горная экспедиция"},{"chapter":"9. Горная экспедиция","id":"peak","name":"Горный алтарь","x":-62,"z":-75,"description":"Восстанови третью печать.","cost":{"ingot":4,"coal":5,"stone":12},"seal":"peak"},{"id":"summit","name":"Обсерватория","x":-82,"z":-98,"description":"Восстанови измерительный механизм.","cost":{"ironPlate":3,"coal":6},"chapter":"9. Горная экспедиция"},{"chapter":"10. Архив хранителя","id":"archive","name":"Архив острова","x":-48,"z":-105,"description":"Прочитай объяснение: хранитель защищал остров от пробуждения древней силы.","cost":{}},{"id":"archive2","name":"Зал памяти","x":-30,"z":-91,"description":"Прочитай записи и воспроизведи последовательность хранителя.","cost":{"brick":4},"puzzle":[2,1,0,1,2],"chapter":"10. Архив хранителя"},{"chapter":"10. Архив хранителя","id":"north","name":"Северный обелиск","x":12,"z":-135,"description":"Настрой первый обелиск.","cost":{"ironPlate":2,"brick":4}},{"id":"north2","name":"Северная башня","x":32,"z":-130,"description":"Стабилизируй источник энергии северной башни.","cost":{"ingot":4,"ironPlate":2},"puzzle":[1,2,0,2],"chapter":"10. Архив хранителя"},{"chapter":"11. Башни энергии","id":"east","name":"Восточный обелиск","x":110,"z":56,"description":"Настрой второй обелиск.","cost":{"ingot":3,"rope":2}},{"id":"east2","name":"Восточная башня","x":121,"z":75,"description":"Подготовь восточный канал энергии.","cost":{"brick":8,"coal":8},"puzzle":[0,1,2,1],"chapter":"11. Башни энергии"},{"chapter":"11. Башни энергии","id":"west","name":"Западный обелиск","x":-124,"z":49,"description":"Настрой последний обелиск.","cost":{"brick":6,"ironPlate":2}},{"id":"west2","name":"Западная башня","x":-132,"z":29,"description":"Восстанови последний канал энергии.","cost":{"ironPlate":3,"plank":6},"puzzle":[2,0,1,2],"chapter":"11. Башни энергии"},{"chapter":"12. Последний путь","id":"gate","name":"Врата руин","x":-65,"z":-90,"description":"Восстанови вход в святилище хранителя.","cost":{"ingot":3,"brick":6,"plank":6}},{"id":"sanctuary","name":"Внешнее святилище","x":-51,"z":-91,"description":"Собери ключевые детали и настрой защитные кристаллы.","cost":{"ingot":4,"brick":6},"puzzle":[1,0,2,0,1],"chapter":"12. Последний путь"},{"id":"memory","name":"Последнее послание","x":-70,"z":-68,"description":"Воспроизведи заключительную запись экспедиции.","cost":{},"puzzle":[0,2,1,2,0],"chapter":"12. Последний путь"},{"chapter":"12. Последний путь","id":"altar","name":"Сердце руин","x":-65,"z":-78,"description":"Прочитай последнюю запись и пробуди древнего хранителя.","cost":{}}];
const SEALS=MISSIONS.filter(m=>m.seal).map(m=>({id:m.seal,name:m.name,x:m.x,z:m.z}));
const ARENA={x:-65,z:-78};
const NODES=[{x:-71,z:-78},{x:-62,z:-83},{x:-62,z:-73}];
const story={version:3,seals:[],phase:'locked',mission:0,delivered:{},puzzleStep:0,round:0,step:0,sequence:[0,1,2],deadline:0};
try{const old=JSON.parse(fs.readFileSync(combinedFile,'utf8')).story;if(old?.version===3||old?.version===2){
 const n=Number.isInteger(old.mission)?old.mission:0;
 story.mission=Math.max(0,Math.min(MISSIONS.length,old.version===2?Math.min(46,n*2):n));
 if(old.version===2&&old.phase==='complete')story.mission=48;
 story.delivered=old.delivered&&typeof old.delivered==='object'&&old.version===3?old.delivered:{};
 story.puzzleStep=old.version===3&&Number.isInteger(old.puzzleStep)?Math.max(0,Math.min(MISSIONS[story.mission]?.puzzle?.length||0,old.puzzleStep)):0;
 story.seals=SEALS.filter(s=>old.seals?.includes(s.id)).map(s=>s.id);story.phase=old.phase==='complete'?'complete':story.mission===MISSIONS.length?'ready':'locked';
}}catch{}
ACH.guardian=['Хранитель острова','Завершить испытание древнего хранителя'];
ACH.expedition=['Следопыт экспедиции','Завершить двенадцать глав истории острова'];
const puzzleNodes=goal=>[{x:goal.x-6,z:goal.z},{x:goal.x+3,z:goal.z-5},{x:goal.x+3,z:goal.z+5}];
const storyState=()=>({...story,seals:[...story.seals],sites:SEALS,arena:ARENA,nodes:NODES,objective:MISSIONS[story.mission]||null,total:MISSIONS.length,puzzleNodes:MISSIONS[story.mission]?.puzzle?puzzleNodes(MISSIONS[story.mission]):[]});
const near=(p,o,r=3.8)=>Math.hypot(p.x-o.x,p.z-o.z)<=r;
const SIDE_SITES=[{"id":"side-0","type":"camp","name":"Забытый лагерь","x":24,"z":48,"rot":0,"rarity":"common"},{"id":"side-1","type":"camp","name":"Лагерь картографов","x":-42,"z":-24,"rot":1.7,"rarity":"common"},{"id":"side-2","type":"camp","name":"Лагерь геологов","x":49,"z":-51,"rot":3.4,"rarity":"common"},{"id":"side-3","type":"camp","name":"Покинутый лагерь","x":-106,"z":91,"rot":5.1,"rarity":"common"},{"id":"side-4","type":"wreck","name":"Обломки шхуны","x":-48,"z":137,"rot":0.5199999999999996,"rarity":"rare"},{"id":"side-5","type":"wreck","name":"Разбитая баржа","x":139,"z":-46,"rot":2.2199999999999998,"rarity":"rare"},{"id":"side-6","type":"wreck","name":"Старый корабль","x":-139,"z":-40,"rot":3.919999999999999,"rarity":"rare"},{"id":"side-7","type":"ruin","name":"Храм леса","x":5,"z":-70,"rot":5.62,"rarity":"rare"},{"id":"side-8","type":"ruin","name":"Разрушенная башня","x":83,"z":88,"rot":1.0399999999999991,"rarity":"rare"},{"id":"side-9","type":"ruin","name":"Каменный двор","x":-75,"z":12,"rot":2.7399999999999984,"rarity":"rare"},{"id":"side-10","type":"ruin","name":"Святилище рун","x":66,"z":-113,"rot":4.4399999999999995,"rarity":"rare"},{"id":"side-11","type":"cabin","name":"Хижина рыбака","x":115,"z":16,"rot":6.139999999999999,"rarity":"common"},{"id":"side-12","type":"cabin","name":"Дом исследователя","x":-15,"z":-44,"rot":1.5599999999999978,"rarity":"common"},{"id":"side-13","type":"cabin","name":"Лесная хижина","x":55,"z":79,"rot":3.259999999999997,"rarity":"common"},{"id":"side-14","type":"cabin","name":"Старая сторожка","x":-91,"z":-5,"rot":4.96,"rarity":"common"},{"id":"side-15","type":"cache","name":"Тайник путешественника","x":21,"z":92,"rot":0.379999999999999,"rarity":"uncommon"},{"id":"side-16","type":"cache","name":"Зарытый сундук","x":-51,"z":66,"rot":2.0799999999999983,"rarity":"uncommon"},{"id":"side-17","type":"cache","name":"Склад припасов","x":96,"z":-10,"rot":3.7799999999999976,"rarity":"uncommon"},{"id":"side-18","type":"cache","name":"Кристальный тайник","x":-35,"z":-130,"rot":5.479999999999997,"rarity":"uncommon"},{"id":"side-19","type":"cache","name":"Тайник у скал","x":8,"z":147,"rot":0.8999999999999959,"rarity":"uncommon"}];
const LOOT_TABLES={"camp":[["wood",4,8],["fiber",3,6],["berries",2,4],["bandage",1,2]],"wreck":[["plank",4,8],["rope",2,4],["ingot",1,3],["coal",3,6]],"ruin":[["brick",3,6],["crystal",2,4],["ironPlate",1,2],["stone",4,8]],"cabin":[["plank",3,6],["berries",2,5],["bandage",1,2],["rope",1,3]],"cache":[["coal",2,5],["ore",2,4],["crystal",1,3],["fiber",2,5]]};
const openedCaches=new Set();
try{const stored=JSON.parse(fs.readFileSync(combinedFile,'utf8')).openedCaches;if(Array.isArray(stored))for(const id of stored)if(SIDE_SITES.some(s=>s.id===id))openedCaches.add(id);}catch{}
ACH.treasure=['Первая находка','Обыскать тайник в необязательной локации'];
ACH.explorerLoot=['Остров полон тайн','Обыскать 10 необязательных тайников'];
const sideState=()=>SIDE_SITES.map(s=>({...s,opened:openedCaches.has(s.id)}));
const identities=new Map();
function persist(){
  for(const [ws,key] of identities){const p=players.get(ws);if(p)saves[key]={x:p.x,z:p.z,rot:p.rot,wood:p.wood,stone:p.stone,berries:p.berries,health:p.health,hunger:p.hunger,thirst:p.thirst,bedId:p.bedId||null,lastManualSave:p.lastManualSave||null,achievements:p.achievements,progress:p.progress,xp:p.xp,totalXP:p.totalXP,enchants:p.enchants,visited:p.visited,...Object.fromEntries(ITEMS.map(k=>[k,p[k]||0]))};}
  try{fs.mkdirSync(path.dirname(saveFile),{recursive:true});fs.writeFileSync(combinedFile+".tmp",JSON.stringify({players:saves,buildings:[...buildings.values()],openedCaches:[...openedCaches],story:{version:3,seals:story.seals,phase:story.phase,mission:story.mission,delivered:story.delivered,puzzleStep:story.puzzleStep}}));fs.renameSync(combinedFile+".tmp",combinedFile);return true;}catch(e){console.error("Save write:",e.message);return false;}
}
setInterval(persist,10000).unref();
process.on("SIGTERM",()=>{persist();process.exit(0);});

function spawn(type){
  const angle=Math.random()*Math.PI*2, radius=type==='crystal'?35+Math.sqrt(Math.random())*105:Math.random()<0.25?5+Math.random()*30:35+Math.sqrt(Math.random())*115;
  const item={id:randomUUID(),type,x:Math.cos(angle)*radius,z:Math.sin(angle)*radius};
  resources.set(item.id,item);
}
for(const type of ["wood","stone","berry","ore","coal","fiber","clay"]) for(let i=0;i<(type==="wood"||type==="stone"||type==="berry"?100:60);i++) spawn(type);
for(let i=0;i<35;i++)spawn('crystal');
function send(ws,data){if(ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify(data));}
function snapshot(){return {type:"state",players:[...players.values()],resources:[...resources.values()],mobs:mobState(),buildings:[...buildings.values()],recipes:RECIPES,achievementDefs:ACH,safeCamp:SAFE_CAMP,shipwreck:SHIPWRECK,sideSites:sideState(),enchantDefs:ENCHANTS,altars:ALTARS,tierMissions:TIER_MISSIONS,tierCrystals:TIER_CRYSTALS,story:storyState()};}
function broadcast(data){for(const ws of players.keys())send(ws,data);}
wss.on("connection",ws=>{
  if(players.size>=4){send(ws,{type:"full",message:"Сервер заполнен"});ws.close();return;}
  const p={id:randomUUID(),name:"Путник",...spawnAtWreck(),wood:0,stone:0,berries:0,health:100,...Object.fromEntries(ITEMS.map(k=>[k,0]))};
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
      const fresh=!Object.hasOwn(saves,key);if(!fresh)Object.assign(p,saves[key]);else protectedUntil.set(p.id,Date.now()+20000);
      for(const k of ITEMS)p[k]=Number.isSafeInteger(p[k])&&p[k]>=0?p[k]:0;
      p.achievements=Array.isArray(p.achievements)?p.achievements.filter(id=>Object.hasOwn(ACH,id)):[];p.progress={gather:0,craft:0,build:0,loot:0,...p.progress};
      p.hunger=Number.isFinite(p.hunger)?Math.max(0,Math.min(100,p.hunger)):100;p.thirst=Number.isFinite(p.thirst)?Math.max(0,Math.min(100,p.thirst)):100;
      p.xp=Number.isSafeInteger(p.xp)&&p.xp>=0?p.xp:0;p.totalXP=Number.isSafeInteger(p.totalXP)&&p.totalXP>=p.xp?p.totalXP:p.xp;p.level=Math.min(50,1+Math.floor(p.totalXP/250));p.enchants=Object.fromEntries(Object.keys(ENCHANTS).map(k=>[k,Math.max(0,Math.min(3,Number.isInteger(p.enchants?.[k])?p.enchants[k]:0))]));p.visited=Array.isArray(p.visited)?p.visited:[];
      p.health=Number.isFinite(p.health)&&p.health>0?Math.min(100,p.health):100;
      send(ws,{type:"welcome",id:p.id,x:p.x,z:p.z,rot:p.rot,fresh});
      unlock(ws,p,'arrival');for(const [other,o] of players){if(other!==ws&&identities.has(other)){unlock(ws,p,'team');unlock(other,o,'team');}}send(ws,snapshot());
    }
    if(!identities.has(ws))return;
    if(m.type==="requestState")send(ws,snapshot());
    if(m.type==="move"&&[m.x,m.z,m.rot].every(Number.isFinite)){
      const now=Date.now();if(now-lastMove<30)return;lastMove=now;
      const radius=Math.hypot(m.x,m.z),scale=radius>WORLD_RADIUS?WORLD_RADIUS/radius:1;
      p.x=m.x*scale;p.z=m.z*scale;p.rot=m.rot;if(Math.hypot(p.x,p.z)>145)unlock(ws,p,'explore');if(Math.hypot(p.x+65,p.z+78)<8)unlock(ws,p,'ruins');
    }
    if(m.type==="gather"){
      const item=resources.get(m.id);
      if(!item||Math.hypot(p.x-item.x,p.z-item.z)>3.6)return;
      if(item.type==='ore'&&!p.pickaxe&&!p.ironPickaxe){send(ws,{type:'notice',message:'Для руды нужна кирка'});return;}
      resources.delete(item.id);
      const field=item.type==="berry"?"berries":item.type;
      p[field]+=(item.type==='ore'&&p.ironPickaxe?2:1)+(Math.random()<rank(p,'fortune')*.15?1:0);awardXP(p,2);
      p.progress.gather++;unlock(ws,p,'gather1');if(p.progress.gather>=50)unlock(ws,p,'gather50');if(item.type==='ore')unlock(ws,p,'ore');
      broadcast({type:"gathered",resourceId:item.id,playerId:p.id,players:[...players.values()]});
      const timer=setTimeout(()=>{spawn(item.type);broadcast(snapshot());},30000);timer.unref();
    }
    if(m.type==='craft'){
      const recipe=typeof m.item==='string'&&Object.hasOwn(RECIPES,m.item)?RECIPES[m.item]:null;
      if(!recipe)return;
      if(recipe.station&&!nearStation(p,recipe.station)){send(ws,{type:'notice',message:'Подойди к нужной станции'});return;}
      if(!Object.entries(recipe.cost).every(([k,n])=>p[k]>=n)){send(ws,{type:'notice',message:'Недостаточно материалов'});return;}
      for(const [k,n] of Object.entries(recipe.cost))p[k]-=n;
      p[m.item]=(p[m.item]||0)+(recipe.qty||1);p.progress.craft++;awardXP(p,5);unlock(ws,p,'craft1');if(p.progress.craft>=25)unlock(ws,p,'craft25');if(m.item==='ingot')unlock(ws,p,'iron');if(m.item==='ironPickaxe')unlock(ws,p,'pickaxe');send(ws,snapshot());send(ws,{type:'notice',message:'Предмет создан'});
    }
    if(m.type==='place'&&PLACEABLE.has(m.item)&&p[m.item]>0&&buildings.size<600){
      const x=p.x+Math.sin(p.rot)*3,z=p.z+Math.cos(p.rot)*3;
      if(Math.hypot(x,z)>153||[...buildings.values()].some(b=>Math.hypot(x-b.x,z-b.z)<1.5)){send(ws,{type:'notice',message:'Здесь нельзя разместить предмет'});return;}
      const b={id:randomUUID(),type:m.item,x,z,rot:p.rot};buildings.set(b.id,b);p[m.item]--;p.progress.build++;awardXP(p,10);if(p.progress.build>=10)unlock(ws,p,'builder');if(m.item==='workbench')unlock(ws,p,'bench');if(m.item==='furnace')unlock(ws,p,'furnace');if(m.item==='campfire')unlock(ws,p,'camp');persist();broadcast(snapshot());
    }
    if(m.type==='storyInteract'){
      if(story.phase==='complete'){send(ws,{type:'notice',message:'Хранитель пробуждён. Остров свободен.'});return;}
      if(story.phase==='locked'){
        const goal=MISSIONS[story.mission];
        if(!goal||(!near(p,goal,4.5)&&!(goal.puzzle&&puzzleNodes(goal).some(n=>near(p,n,2.5))))){send(ws,{type:'notice',message:'Следуй к отмеченной цели задания'});return;}
        if(!p.visited.includes(goal.id)){p.visited.push(goal.id);awardXP(p,50);}
        let donated=0;for(const [k,n] of Object.entries(goal.cost)){const remaining=Math.max(0,n-(story.delivered[k]||0)),amount=Math.min(remaining,p[k]||0);p[k]-=amount;story.delivered[k]=(story.delivered[k]||0)+amount;donated+=amount;}
        const done=Object.entries(goal.cost).every(([k,n])=>(story.delivered[k]||0)>=n);
        if(!done){if(donated){persist();broadcast(snapshot());}send(ws,{type:'notice',message:donated?'Материалы внесены. Нужны ещё припасы.':'Для задания нужны материалы — смотри журнал.'});return;}
        if(goal.puzzle&&story.puzzleStep<goal.puzzle.length){
          const index=puzzleNodes(goal).findIndex(n=>near(p,n,2.5));
          if(index<0){persist();broadcast(snapshot());send(ws,{type:'notice',message:'Материалы готовы. Настрой кристаллы по подсказке.'});return;}
          if(index!==goal.puzzle[story.puzzleStep]){story.puzzleStep=0;persist();broadcast(snapshot());send(ws,{type:'notice',message:'Последовательность сброшена. Следуй цветам.'});return;}
          story.puzzleStep++;if(story.puzzleStep<goal.puzzle.length){persist();broadcast(snapshot());return;}
        }
        if(goal.seal&&!story.seals.includes(goal.seal))story.seals.push(goal.seal);
        story.mission++;for(const [other,q] of players)if(identities.has(other))awardXP(q,100+(story.mission%4===0?250:0));story.delivered={};story.puzzleStep=0;if(story.mission===MISSIONS.length){story.phase='ready';for(const [other,q] of players)if(identities.has(other))unlock(other,q,'expedition');}
        persist();broadcast({type:'notice',message:'Задание выполнено: '+goal.name});broadcast(snapshot());return;
      }
      if(story.phase==='ready'){
        if(!near(p,ARENA,5)){send(ws,{type:'notice',message:'Вернись к хранителю в руинах'});return;}
        story.phase='trial';story.round=1;story.step=0;story.sequence=[0,1,2];story.deadline=Date.now()+45000;broadcast(snapshot());return;
      }
      if(story.phase==='trial'){
        const n=NODES.findIndex(o=>near(p,o,2.8));
        if(n<0){send(ws,{type:'notice',message:'Подойди к одному из кристаллов'});return;}
        if(n!==story.sequence[story.step]){story.step=0;broadcast({type:'notice',message:'Порядок сброшен. Следуй подсказке хранителя.'});return;}
        story.step++;
        if(story.step===3){
          if(story.round===3){story.phase='complete';story.deadline=0;for(const [other,q] of players)if(identities.has(other)&&near(q,ARENA,25)){awardXP(q,1500);unlock(other,q,'guardian');}persist();broadcast({type:'storyComplete'});broadcast(snapshot());}
          else{story.round++;story.step=0;story.sequence=story.round===2?[2,0,1]:[1,2,0];story.deadline=Date.now()+35000;broadcast(snapshot());}
        }
        return;
      }
    }
    if(m.type==='loot'){
      const site=SIDE_SITES.find(s=>s.id===m.item);
      if(!site||!near(p,site,3.5)){send(ws,{type:'notice',message:'Подойди к сундуку'});return;}
      if(openedCaches.has(site.id)){send(ws,{type:'notice',message:'Этот тайник уже пуст'});return;}
      const rewards={};for(const [key,min,max] of LOOT_TABLES[site.type])rewards[key]=min+Math.floor(Math.random()*(max-min+1));
      openedCaches.add(site.id);for(const [key,n] of Object.entries(rewards))p[key]+=n;
      p.progress.loot++;awardXP(p,site.rarity==='rare'?120:60);unlock(ws,p,'treasure');if(p.progress.loot>=10)unlock(ws,p,'explorerLoot');
      persist();send(ws,{type:'lootFound',name:site.name,rewards,xp:site.rarity==='rare'?120:60});broadcast(snapshot());
    }
    if(m.type==='enchant'){
      if(typeof m.item!=='string'||!Object.hasOwn(ENCHANTS,m.item))return;
      if(!ALTARS.some(a=>near(p,a,5))){send(ws,{type:'notice',message:'Подойди к магическому алтарю'});return;}
      const tier=rank(p,m.item);if(tier>=3)return;
      if(story.mission<TIER_MISSIONS[tier]){send(ws,{type:'notice',message:'Продвинься по сюжету для этой ступени'});return;}
      const cost=ENCHANTS[m.item].cost[tier],crystals=TIER_CRYSTALS[tier];
      if(p.xp<cost||p.crystal<crystals){send(ws,{type:'notice',message:'Недостаточно опыта или кристаллов'});return;}
      p.xp-=cost;p.crystal-=crystals;p.enchants[m.item]=tier+1;
      unlock(ws,p,'enchanter');if(tier===2)unlock(ws,p,'masterRune');persist();send(ws,snapshot());send(ws,{type:'notice',message:'Зачарование улучшено'});
    }
    if(m.type==='saveAtBed'){
      const bed=[...buildings.values()].filter(b=>b.type==='bed'&&Math.hypot(p.x-b.x,p.z-b.z)<=3.5).sort((a,b)=>Math.hypot(p.x-a.x,p.z-a.z)-Math.hypot(p.x-b.x,p.z-b.z))[0];
      if(!bed){send(ws,{type:'notice',message:'Подойди к кровати'});return;}
      const previous=p.bedId,previousTime=p.lastManualSave;p.bedId=bed.id;p.lastManualSave=Date.now();
      const newly=!p.achievements.includes('bed');if(newly)p.achievements.push('bed');
      if(!persist()){p.bedId=previous;p.lastManualSave=previousTime;if(newly)p.achievements=p.achievements.filter(id=>id!=='bed');send(ws,{type:'notice',message:'Ошибка записи сохранения'});return;}
      if(newly)send(ws,{type:'achievement',id:'bed',title:ACH.bed[0],description:ACH.bed[1]});
      send(ws,{type:'saved',at:p.lastManualSave,bedId:bed.id});send(ws,snapshot());
    }
    if(m.type==='useBandage'&&p.bandage>0&&p.health<100){p.bandage--;p.health=Math.min(100,p.health+35);send(ws,snapshot());}
    if(m.type==="consumeBerry"&&p.berries>0&&(p.hunger<89||p.health<89)){p.berries--;p.health=Math.min(100,p.health+12);p.hunger=Math.min(100,p.hunger+28);send(ws,snapshot());}
    if(m.type==='drink'&&Math.hypot(p.x,p.z)>=145){p.thirst=100;send(ws,snapshot());}
  });
  ws.on("close",()=>{persist();protectedUntil.delete(p.id);identities.delete(ws);players.delete(ws);broadcast(snapshot());});
});
let lastTick=Date.now();const protectedUntil=new Map();
setInterval(()=>{
 const now=Date.now(),dt=Math.min(.2,(now-lastTick)/1000);lastTick=now;
 if(story.phase==='trial'&&now>story.deadline){story.phase='ready';story.round=0;story.step=0;story.deadline=0;broadcast({type:'notice',message:'Испытание завершилось. Попробуй ещё раз.'});}
 const active=[...players.entries()].filter(([ws])=>identities.has(ws));
 for(const [ws,p] of active){p.hunger=Math.max(0,p.hunger-dt*.08125);p.thirst=Math.max(0,p.thirst-dt*.13125);if(p.health<=0){p.health=100;p.hunger=100;p.thirst=100;const bed=buildings.get(p.bedId);p.x=bed?.type==='bed'?bed.x:SAFE_CAMP.x;p.z=bed?.type==='bed'?bed.z:SAFE_CAMP.z;protectedUntil.set(p.id,now+5000);send(ws,{type:'respawn',x:p.x,z:p.z});}else if(safe(p.x,p.z))p.health=Math.min(100,p.health+dt*3);else if(rank(p,'regen')&&!mobs.some(m=>Math.hypot(m.x-p.x,m.z-p.z)<18))p.health=Math.min(100,p.health+dt*.3*rank(p,'regen'));}
 for(const m of mobs){
  let target=null,dist=Infinity;
  for(const [ws,p] of active){if(safe(p.x,p.z)||(protectedUntil.get(p.id)||0)>now)continue;const d=Math.hypot(p.x-m.x,p.z-m.z);if(d<dist){dist=d;target=p;}}
  const range=m.type==='wolf'?17:11, chase=target&&dist<range&&Math.hypot(m.x-m.homeX,m.z-m.homeZ)<26;
  m.mode=chase?'alert':'roam';m.phase+=dt*.18;
  const tx=chase?target.x:m.homeX+Math.cos(m.phase)*5,tz=chase?target.z:m.homeZ+Math.sin(m.phase)*5;
  const dx=tx-m.x,dz=tz-m.z,d=Math.hypot(dx,dz),speed=chase?(m.type==='wolf'?4.1:3.3):1.1;
  if(d>(chase?1.5:.15)){const step=Math.min(speed*dt,d),nx=m.x+dx/d*step,nz=m.z+dz/d*step;if(!safe(nx,nz)&&Math.hypot(nx,nz)<151){m.x=nx;m.z=nz;}m.rot=Math.atan2(dx,dz);}
  if(chase&&dist<1.9&&now>=m.nextHit){m.nextHit=now+1600;target.health=Math.max(0,target.health-(m.type==='wolf'?9:12)*(1-.1*rank(target,'guard')));}
 }
 broadcast({type:'state',players:[...players.values()],mobs:mobState(),story:storyState()});
},100);
server.listen(port,"0.0.0.0",()=>console.log("LOST ISLAND CO-OP listening on "+port));
