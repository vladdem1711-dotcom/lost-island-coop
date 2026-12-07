const http = require("http");
const fs = require("fs");
const path = require("path");
const { randomUUID } = require("crypto");
const WebSocket = require("ws");
const port = process.env.PORT || 3000;
const WORLD_RADIUS=780;
const WORLD_SCALE=5;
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
const CROPS={"berrySeed":{"name":"Ягодный куст","produce":"berries","seconds":180,"min":3,"max":5,"color":11874120},"carrotSeed":{"name":"Морковь","produce":"carrot","seconds":300,"min":2,"max":4,"color":15309635},"potatoSeed":{"name":"Картофель","produce":"potato","seconds":420,"min":3,"max":5,"color":12690039},"wheatSeed":{"name":"Пшеница","produce":"wheat","seconds":600,"min":3,"max":6,"color":14796395},"pumpkinSeed":{"name":"Тыква","produce":"pumpkin","seconds":720,"min":1,"max":2,"color":15698486},"flowerSeed":{"name":"Магический цветок","produce":"magicFlower","seconds":1200,"min":1,"max":2,"color":10980841}};
RECIPES.garden={cost:{wood:4,clay:2}};
RECIPES.wateringCan={cost:{wood:2,clay:3}};
RECIPES.well={cost:{stone:12,plank:4},station:'workbench'};
RECIPES.bread={cost:{wheat:3},station:'campfire'};
RECIPES.stew={cost:{potato:1,carrot:1},station:'campfire'};
RECIPES.crystal={cost:{magicFlower:2},station:'workbench'};
const FOOD={berries:{hunger:28,health:12},carrot:{hunger:16,health:4},potato:{hunger:18,health:3},pumpkin:{hunger:35,health:5},bread:{hunger:40,health:6},stew:{hunger:50,health:10}};
const ENCHANTS={"fortune":{"name":"Удача","description":"Шанс на дополнительный ресурс: 15/30/45%","cost":[100,250,500]},"guard":{"name":"Защита","description":"Снижение игрового урона: 10/20/30%","cost":[100,250,500]},"speed":{"name":"Скорость","description":"Скорость движения: +5/10/15%","cost":[100,250,500]},"regen":{"name":"Регенерация","description":"Восстановление здоровья вне опасности: 0.3/0.6/0.9 в секунду","cost":[100,250,500]},"endurance":{"name":"Выносливость","description":"Расход энергии при беге: −10/20/30%","cost":[100,250,500]},"night":{"name":"Ночное зрение","description":"Улучшение освещения ночью","cost":[100,250,500]},"fertility":{"name":"Плодородие","description":"Шанс дополнительного урожая: 15/30/45%","cost":[100,250,500]},"nature":{"name":"Магия природы","description":"Время роста −10/20/30%","cost":[100,250,500]}};
const ALTARS=[{x:20,z:40},{x:-325,z:-390},{x:380,z:310},{x:-420,z:340},{x:480,z:-320}];
const TIER_MISSIONS=[0,8,20];
const TIER_CRYSTALS=[2,4,7];
const rank=(p,k)=>p.enchants?.[k]||0;
function awardXP(p,n){p.xp=Math.min(Number.MAX_SAFE_INTEGER,p.xp+n);p.totalXP=Math.min(Number.MAX_SAFE_INTEGER,p.totalXP+n);p.level=Math.min(50,1+Math.floor(p.totalXP/250));}
const ITEMS=[...new Set(['wood','stone','berries','ore','coal','clay','fiber','crystal','water',...Object.keys(CROPS),...Object.values(CROPS).map(v=>v.produce),...Object.keys(RECIPES)])];
const ACH={"arrival":["Первый шаг","Войти в мир"],"gather1":["Первые находки","Собрать первый ресурс"],"gather50":["Запасливый","Собрать 50 ресурсов"],"craft1":["Мастер на все руки","Создать первый предмет"],"craft25":["Ремесленник","Создать 25 предметов"],"bench":["Начало цивилизации","Разместить верстак"],"furnace":["Эра огня","Разместить печку"],"iron":["Железный век","Выплавить первый слиток"],"builder":["Архитектор","Разместить 10 объектов"],"explore":["За горизонтом","Добраться до окраины острова"],"ruins":["Тайны прошлого","Посетить каменные руины"],"team":["Не один","Войти в мир вместе с другим игроком"],"ore":["Подземные богатства","Добыть железную руду"],"pickaxe":["Прочный инструмент","Создать железную кирку"],"camp":["Дом на острове","Разместить костёр"]};
ACH.bed=['Свой уголок','Сохранить прогресс у кровати'];
ACH.enchanter=['Магия острова','Получить первое зачарование'];
ACH.masterRune=['Мастер рун','Улучшить зачарование до третьей ступени'];
function unlock(ws,p,id){if(p.achievements.includes(id))return;p.achievements.push(id);send(ws,{type:'achievement',id,title:ACH[id][0],description:ACH[id][1]});}
const PLACEABLE=new Set(['workbench','furnace','campfire','wall','floor','chest','torch','bed','garden','well']);
const buildings=new Map();
const nearStation=(p,type)=>[...buildings.values()].some(b=>b.type===type&&Math.hypot(p.x-b.x,p.z-b.z)<5);
const mobs = [];
const SAFE_CAMP={x:0,z:40,radius:48,name:'Безопасный лагерь'};
const SHIPWRECK={x:90,z:730,name:'Место кораблекрушения'};
const safe=(x,z)=>Math.hypot(x-SAFE_CAMP.x,z-SAFE_CAMP.z)<SAFE_CAMP.radius;
const spawnAtWreck=()=>{const a=Math.random()*Math.PI*2,r=5+Math.random()*3;return {x:SHIPWRECK.x+Math.cos(a)*r,z:SHIPWRECK.z+Math.sin(a)*r,rot:Math.PI};};
for(let i=0;i<150;i++){const a=i*2.399963,r=85+(i*37%650),x=Math.cos(a)*r,z=Math.sin(a)*r; mobs.push({id:'mob-'+i,type:i%3===0?'boar':'wolf',x,z,homeX:x,homeZ:z,rot:a,mode:'roam',phase:a,nextHit:0});}
const mobState=()=>mobs.map(({id,type,x,z,rot,mode})=>({id,type,x,z,rot,mode}));
const saveFile=path.join(process.env.RAILWAY_VOLUME_MOUNT_PATH||process.env.SAVE_DIR||path.join(__dirname,"data"),"players.json");
let saves={};
try{saves=JSON.parse(fs.readFileSync(saveFile,"utf8"));}catch(e){if(e.code!=="ENOENT")console.error("Save read:",e.message);}
const buildingFile=path.join(path.dirname(saveFile),'buildings.json');
try{for(const b of JSON.parse(fs.readFileSync(buildingFile,'utf8')))if(PLACEABLE.has(b.type))buildings.set(b.id,b);}catch(e){if(e.code!=='ENOENT')console.error('Building load:',e.message);}
const combinedFile=path.join(path.dirname(saveFile),'world-save.json');
let savedWorldScale=1;
try{const data=JSON.parse(fs.readFileSync(combinedFile,'utf8'));if(data.players&&Array.isArray(data.buildings)){saves=data.players;savedWorldScale=data.worldScale||1;buildings.clear();for(const b of data.buildings)if(PLACEABLE.has(b.type))buildings.set(b.id,b);}}catch(e){if(e.code!=='ENOENT')console.error('World save read:',e.message);}
if(savedWorldScale!==WORLD_SCALE){const ratio=WORLD_SCALE/savedWorldScale;for(const p of Object.values(saves)){if(Number.isFinite(p.x)&&Number.isFinite(p.z)){p.x*=ratio;p.z*=ratio;}}for(const b of buildings.values()){b.x*=ratio;b.z*=ratio;}}
// Shared story: three island seals, then the ancient guardian's trials.
const MISSIONS=[{"chapter":"1. Сигнал бедствия","id":"wreck","name":"Обломки судна","x":90,"z":730,"description":"Осмотри выброшенные на берег обломки. Найди запись о трёх печатях.","cost":{}},{"id":"beach","name":"Спасательная шлюпка","x":225,"z":630,"description":"Осмотри шлюпку и собери материалы для её восстановления.","cost":{"wood":10,"fiber":8},"chapter":"1. Сигнал бедствия"},{"chapter":"1. Сигнал бедствия","id":"camp","name":"Лагерь экспедиции","x":50,"z":-45,"description":"Собери припасы для долгого путешествия.","cost":{"wood":8,"stone":6,"fiber":6}},{"id":"beacon","name":"Маяк на берегу","x":-90,"z":695,"description":"Восстанови сигнальный фонарь. В его памяти осталась запись о шторме.","cost":{"torch":2,"stone":8},"puzzle":[0,2,1],"chapter":"1. Сигнал бедствия"},{"chapter":"2. Первые следы","id":"watch","name":"Старый наблюдательный пост","x":345,"z":-150,"description":"Восстанови настил поста и найди карту острова.","cost":{"plank":8,"rope":2}},{"id":"survey","name":"Полевой лагерь","x":210,"z":190,"description":"Подготовь инструменты и проверь архивные метки.","cost":{"campfire":1,"plank":6},"chapter":"2. Первые следы"},{"chapter":"2. Первые следы","id":"trail","name":"Лесная тропа","x":-150,"z":260,"description":"Найди записку пропавшей экспедиции.","cost":{}},{"id":"roots","name":"Святилище корней","x":-320,"z":475,"description":"Настрой три камня, чтобы открыть записку о лесной печати.","cost":{"rope":2},"puzzle":[2,0,1,2],"chapter":"2. Первые следы"},{"chapter":"3. Тайна леса","id":"shelter","name":"Заброшенное убежище","x":-445,"z":345,"description":"Восстанови убежище и прочитай журнал.","cost":{"plank":9,"rope":3,"bandage":2}},{"id":"grove","name":"Древняя роща","x":-655,"z":25,"description":"Собери материалы для восстановления знаков экспедиции.","cost":{"fiber":12,"plank":6},"chapter":"3. Тайна леса"},{"chapter":"3. Тайна леса","id":"forest","name":"Лесной алтарь","x":-560,"z":135,"description":"Восстанови печать леса. Она реагирует на природные материалы.","cost":{"wood":12,"fiber":12,"stone":8},"seal":"forest"},{"id":"stonebook","name":"Каменная библиотека","x":-510,"z":-60,"description":"Восстанови каменные таблички и расшифруй последовательность.","cost":{"stone":10},"puzzle":[1,2,0,1],"chapter":"3. Тайна леса"},{"chapter":"4. Каменные механизмы","id":"quarry","name":"Старый карьер","x":-600,"z":-120,"description":"Подготовь каменный механизм для запуска.","cost":{"stone":12,"clay":8}},{"id":"claybank","name":"Глиняная долина","x":-465,"z":-275,"description":"Подготовь сырьё для второй мастерской.","cost":{"clay":12,"coal":6},"chapter":"4. Каменные механизмы"},{"chapter":"4. Каменные механизмы","id":"kiln","name":"Мастерская древних","x":-395,"z":-180,"description":"Изготовь кирпичи в печке и восстанови основание.","cost":{"brick":8,"plank":6}},{"id":"waterworks","name":"Сухой водовод","x":-240,"z":-190,"description":"Восстанови каналы старого сооружения.","cost":{"brick":8,"plank":6},"puzzle":[0,1,2,0],"chapter":"4. Каменные механизмы"},{"chapter":"5. Забытые станции","id":"relay","name":"Каменная станция","x":-125,"z":-590,"description":"Запусти первый механизм острова.","cost":{"brick":6,"coal":5}},{"id":"relay2","name":"Резервная станция","x":-60,"z":-510,"description":"Соедини резервные механизмы.","cost":{"brick":6,"rope":2},"chapter":"5. Забытые станции"},{"chapter":"5. Забытые станции","id":"mine","name":"Рудная жила","x":110,"z":-575,"description":"Добудь руду киркой и доставь её к старой станции.","cost":{"ore":10,"coal":6}},{"id":"orecamp","name":"Лагерь геологов","x":225,"z":-525,"description":"Пополните запас руды для древней мастерской.","cost":{"ore":10,"coal":8},"chapter":"5. Забытые станции"},{"chapter":"6. Железная эпоха","id":"forge","name":"Забытый плавильный пост","x":360,"z":-445,"description":"Выплавь железо и восстанови соединения.","cost":{"ingot":5,"brick":4}},{"id":"smith","name":"Мастерская мастера","x":405,"z":-320,"description":"Настрой механизм с помощью железных деталей.","cost":{"ingot":4,"ironPlate":2},"puzzle":[2,1,0,2],"chapter":"6. Железная эпоха"},{"chapter":"6. Железная эпоха","id":"bridge","name":"Разрушенный переход","x":585,"z":-125,"description":"Почини металлические детали перехода.","cost":{"ironPlate":3,"plank":9,"rope":3}},{"id":"ironbridge","name":"Опоры перехода","x":605,"z":-245,"description":"Восстанови опоры, ведущие к побережью.","cost":{"ironPlate":3,"brick":6},"chapter":"6. Железная эпоха"},{"chapter":"7. Голос моря","id":"signal","name":"Береговая сигнальная башня","x":695,"z":90,"description":"Восстанови сигнальный механизм.","cost":{"ingot":3,"coal":5}},{"id":"lighthouse","name":"Верхний маяк","x":640,"z":195,"description":"Восстанови систему древнего маяка и настрой световые кристаллы.","cost":{"ingot":4,"brick":4},"puzzle":[1,0,2,1,0],"chapter":"7. Голос моря"},{"chapter":"7. Голос моря","id":"coast","name":"Морской алтарь","x":475,"z":100,"description":"Активируй печать моря.","cost":{"brick":6,"ironPlate":2},"seal":"coast"},{"id":"tidal","name":"Приливная станция","x":515,"z":415,"description":"Восстанови устройство, считывающее приливы.","cost":{"ironPlate":2,"rope":3},"chapter":"7. Голос моря"},{"chapter":"8. Маяки и бухты","id":"cove","name":"Затерянная бухта","x":350,"z":560,"description":"Найди последнюю запись экспедиции.","cost":{}},{"id":"cove2","name":"Грот бухты","x":190,"z":665,"description":"Расшифруй следы пропавшей экспедиции.","cost":{},"puzzle":[2,0,1,0],"chapter":"8. Маяки и бухты"},{"chapter":"8. Маяки и бухты","id":"supply","name":"Высокогорный склад","x":-90,"z":560,"description":"Подготовь припасы для восстановления горной станции.","cost":{"plank":9,"bandage":3,"rope":3}},{"id":"highcamp","name":"Горное убежище","x":-200,"z":520,"description":"Подготовь кровать и запасы для экспедиции.","cost":{"bed":1,"bandage":2},"chapter":"8. Маяки и бухты"},{"chapter":"9. Горная экспедиция","id":"highpost","name":"Верхняя станция","x":-530,"z":-335,"description":"Восстанови опоры древнего механизма.","cost":{"ironPlate":3,"brick":8}},{"id":"ridge","name":"Хребет эха","x":-560,"z":-230,"description":"Настрой резонаторы по древней последовательности.","cost":{"brick":6,"ingot":3},"puzzle":[0,2,1,0,2],"chapter":"9. Горная экспедиция"},{"chapter":"9. Горная экспедиция","id":"peak","name":"Горный алтарь","x":-310,"z":-375,"description":"Восстанови третью печать.","cost":{"ingot":4,"coal":5,"stone":12},"seal":"peak"},{"id":"summit","name":"Обсерватория","x":-410,"z":-490,"description":"Восстанови измерительный механизм.","cost":{"ironPlate":3,"coal":6},"chapter":"9. Горная экспедиция"},{"chapter":"10. Архив хранителя","id":"archive","name":"Архив острова","x":-240,"z":-525,"description":"Прочитай объяснение: хранитель защищал остров от пробуждения древней силы.","cost":{}},{"id":"archive2","name":"Зал памяти","x":-150,"z":-455,"description":"Прочитай записи и воспроизведи последовательность хранителя.","cost":{"brick":4},"puzzle":[2,1,0,1,2],"chapter":"10. Архив хранителя"},{"chapter":"10. Архив хранителя","id":"north","name":"Северный обелиск","x":60,"z":-675,"description":"Настрой первый обелиск.","cost":{"ironPlate":2,"brick":4}},{"id":"north2","name":"Северная башня","x":160,"z":-650,"description":"Стабилизируй источник энергии северной башни.","cost":{"ingot":4,"ironPlate":2},"puzzle":[1,2,0,2],"chapter":"10. Архив хранителя"},{"chapter":"11. Башни энергии","id":"east","name":"Восточный обелиск","x":550,"z":280,"description":"Настрой второй обелиск.","cost":{"ingot":3,"rope":2}},{"id":"east2","name":"Восточная башня","x":605,"z":375,"description":"Подготовь восточный канал энергии.","cost":{"brick":8,"coal":8},"puzzle":[0,1,2,1],"chapter":"11. Башни энергии"},{"chapter":"11. Башни энергии","id":"west","name":"Западный обелиск","x":-620,"z":245,"description":"Настрой последний обелиск.","cost":{"brick":6,"ironPlate":2}},{"id":"west2","name":"Западная башня","x":-660,"z":145,"description":"Восстанови последний канал энергии.","cost":{"ironPlate":3,"plank":6},"puzzle":[2,0,1,2],"chapter":"11. Башни энергии"},{"chapter":"12. Последний путь","id":"gate","name":"Врата руин","x":-325,"z":-450,"description":"Восстанови вход в святилище хранителя.","cost":{"ingot":3,"brick":6,"plank":6}},{"id":"sanctuary","name":"Внешнее святилище","x":-255,"z":-455,"description":"Собери ключевые детали и настрой защитные кристаллы.","cost":{"ingot":4,"brick":6},"puzzle":[1,0,2,0,1],"chapter":"12. Последний путь"},{"id":"memory","name":"Последнее послание","x":-350,"z":-340,"description":"Воспроизведи заключительную запись экспедиции.","cost":{},"puzzle":[0,2,1,2,0],"chapter":"12. Последний путь"},{"chapter":"12. Последний путь","id":"altar","name":"Сердце руин","x":-325,"z":-390,"description":"Прочитай последнюю запись и пробуди древнего хранителя.","cost":{}}];
const SEALS=MISSIONS.filter(m=>m.seal).map(m=>({id:m.seal,name:m.name,x:m.x,z:m.z}));
const ARENA={x:-325,z:-390};
const NODES=[{x:ARENA.x-6,z:ARENA.z},{x:ARENA.x+3,z:ARENA.z-5},{x:ARENA.x+3,z:ARENA.z+5}];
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
const SIDE_SITES=[{"id":"side-0","type":"camp","name":"Забытый лагерь","x":120,"z":240,"rot":0,"rarity":"common"},{"id":"side-1","type":"camp","name":"Лагерь картографов","x":-210,"z":-120,"rot":1.7,"rarity":"common"},{"id":"side-2","type":"camp","name":"Лагерь геологов","x":245,"z":-255,"rot":3.4,"rarity":"common"},{"id":"side-3","type":"camp","name":"Покинутый лагерь","x":-530,"z":455,"rot":5.1,"rarity":"common"},{"id":"side-4","type":"wreck","name":"Обломки шхуны","x":-240,"z":685,"rot":0.5199999999999996,"rarity":"rare"},{"id":"side-5","type":"wreck","name":"Разбитая баржа","x":695,"z":-230,"rot":2.2199999999999998,"rarity":"rare"},{"id":"side-6","type":"wreck","name":"Старый корабль","x":-695,"z":-200,"rot":3.919999999999999,"rarity":"rare"},{"id":"side-7","type":"ruin","name":"Храм леса","x":25,"z":-350,"rot":5.62,"rarity":"rare"},{"id":"side-8","type":"ruin","name":"Разрушенная башня","x":415,"z":440,"rot":1.0399999999999991,"rarity":"rare"},{"id":"side-9","type":"ruin","name":"Каменный двор","x":-375,"z":60,"rot":2.7399999999999984,"rarity":"rare"},{"id":"side-10","type":"ruin","name":"Святилище рун","x":330,"z":-565,"rot":4.4399999999999995,"rarity":"rare"},{"id":"side-11","type":"cabin","name":"Хижина рыбака","x":575,"z":80,"rot":6.139999999999999,"rarity":"common"},{"id":"side-12","type":"cabin","name":"Дом исследователя","x":-75,"z":-220,"rot":1.5599999999999978,"rarity":"common"},{"id":"side-13","type":"cabin","name":"Лесная хижина","x":275,"z":395,"rot":3.259999999999997,"rarity":"common"},{"id":"side-14","type":"cabin","name":"Старая сторожка","x":-455,"z":-25,"rot":4.96,"rarity":"common"},{"id":"side-15","type":"cache","name":"Тайник путешественника","x":105,"z":460,"rot":0.379999999999999,"rarity":"uncommon"},{"id":"side-16","type":"cache","name":"Зарытый сундук","x":-255,"z":330,"rot":2.0799999999999983,"rarity":"uncommon"},{"id":"side-17","type":"cache","name":"Склад припасов","x":480,"z":-50,"rot":3.7799999999999976,"rarity":"uncommon"},{"id":"side-18","type":"cache","name":"Кристальный тайник","x":-175,"z":-650,"rot":5.479999999999997,"rarity":"uncommon"},{"id":"side-19","type":"cache","name":"Тайник у скал","x":40,"z":735,"rot":0.8999999999999959,"rarity":"uncommon"},{"id":"side-20","type":"camp","name":"Лагерь следопытов 21","x":130,"z":0,"rot":0,"rarity":"common"},{"id":"side-21","type":"cabin","name":"Заброшенная хижина 22","x":-188,"z":172,"rot":2.399963,"rarity":"common"},{"id":"side-22","type":"ruin","name":"Древние развалины 23","x":212,"z":276,"rot":0.9167036928204144,"rarity":"rare"},{"id":"side-23","type":"wreck","name":"Обломки судна 24","x":-728,"z":-128,"rot":3.316666692820414,"rarity":"rare"},{"id":"side-24","type":"cache","name":"Скрытый запас 25","x":348,"z":-220,"rot":5.716629692820414,"rarity":"uncommon"},{"id":"side-25","type":"camp","name":"Лагерь следопытов 26","x":-114,"z":424,"rot":1.8334073856408288,"rarity":"common"},{"id":"side-26","type":"cabin","name":"Заброшенная хижина 27","x":-214,"z":-412,"rot":4.2333703856408285,"rarity":"common"},{"id":"side-27","type":"ruin","name":"Древние развалины 28","x":456,"z":166,"rot":0.35014807846124185,"rarity":"rare"},{"id":"side-28","type":"wreck","name":"Обломки судна 29","x":-664,"z":274,"rot":2.7501110784612415,"rarity":"rare"},{"id":"side-29","type":"cache","name":"Скрытый запас 30","x":224,"z":-478,"rot":5.150074078461241,"rarity":"uncommon"},{"id":"side-30","type":"camp","name":"Лагерь следопытов 31","x":164,"z":522,"rot":1.2668517712816545,"rarity":"common"},{"id":"side-31","type":"cabin","name":"Заброшенная хижина 32","x":-80,"z":-612,"rot":4.58351846410207,"rarity":"common"},{"id":"side-32","type":"ruin","name":"Древние развалины 33","x":470,"z":-468,"rot":5.500222156922483,"rarity":"rare"},{"id":"side-33","type":"wreck","name":"Обломки судна 34","x":-34,"z":722,"rot":1.6169998497428963,"rarity":"rare"},{"id":"side-34","type":"cache","name":"Скрытый запас 35","x":-444,"z":-532,"rot":4.016962849742896,"rarity":"uncommon"},{"id":"side-35","type":"camp","name":"Лагерь следопытов 36","x":66,"z":-292,"rot":4.933666542563309,"rarity":"common"},{"id":"side-36","type":"cabin","name":"Заброшенная хижина 37","x":-358,"z":-114,"rot":3.4504072353837287,"rarity":"common"},{"id":"side-37","type":"ruin","name":"Древние развалины 38","x":-168,"z":400,"rot":1.9671479282041417,"rarity":"rare"},{"id":"side-38","type":"wreck","name":"Обломки судна 39","x":-250,"z":-696,"rot":4.367110928204141,"rarity":"rare"},{"id":"side-39","type":"cache","name":"Скрытый запас 40","x":426,"z":224,"rot":0.48388862102455477,"rarity":"uncommon"},{"id":"side-40","type":"camp","name":"Лагерь следопытов 41","x":-486,"z":128,"rot":2.8838516210245544,"rarity":"common"},{"id":"side-41","type":"cabin","name":"Заброшенная хижина 42","x":284,"z":-440,"rot":5.283814621024554,"rarity":"common"},{"id":"side-42","type":"ruin","name":"Древние развалины 43","x":92,"z":536,"rot":1.4005923138449674,"rarity":"rare"},{"id":"side-43","type":"wreck","name":"Обломки судна 44","x":-568,"z":-440,"rot":3.800555313844967,"rarity":"rare"},{"id":"side-44","type":"cache","name":"Скрытый запас 45","x":578,"z":-48,"rot":6.200518313844967,"rarity":"uncommon"},{"id":"side-45","type":"camp","name":"Лагерь следопытов 46","x":-406,"z":438,"rot":2.31729600666538,"rarity":"common"},{"id":"side-46","type":"cabin","name":"Заброшенная хижина 47","x":2,"z":-614,"rot":4.71725900666538,"rarity":"common"},{"id":"side-47","type":"ruin","name":"Древние развалины 48","x":-644,"z":-60,"rot":3.2339996994857927,"rarity":"rare"},{"id":"side-48","type":"wreck","name":"Обломки судна 49","x":582,"z":-442,"rot":5.633962699485792,"rarity":"rare"},{"id":"side-49","type":"cache","name":"Скрытый запас 50","x":-120,"z":664,"rot":1.7507403923062057,"rarity":"uncommon"},{"id":"side-50","type":"camp","name":"Лагерь экспедиции 51","x":100,"z":0,"rot":0,"rarity":"common"},{"id":"side-51","type":"cabin","name":"Покинутая хижина 52","x":25,"z":-286,"rot":4.799926,"rarity":"common"},{"id":"side-52","type":"ruin","name":"Забытое святилище 53","x":-359,"z":-64,"rot":3.316666692820414,"rarity":"rare"},{"id":"side-53","type":"wreck","name":"Обломки корабля 54","x":624,"z":-397,"rot":5.716629692820414,"rarity":"rare"},{"id":"side-54","type":"cache","name":"Тайник острова 55","x":-460,"z":190,"rot":2.7501110784612415,"rarity":"uncommon"},{"id":"side-55","type":"camp","name":"Лагерь экспедиции 56","x":-343,"z":487,"rot":2.1835554641020707,"rarity":"common"},{"id":"side-56","type":"cabin","name":"Покинутая хижина 57","x":482,"z":406,"rot":0.7002961569224837,"rarity":"common"},{"id":"side-57","type":"ruin","name":"Забытое святилище 58","x":-31,"z":677,"rot":1.6169998497428963,"rarity":"rare"},{"id":"side-58","type":"wreck","name":"Обломки корабля 59","x":-465,"z":-557,"rot":4.016962849742896,"rarity":"rare"},{"id":"side-59","type":"cache","name":"Тайник острова 60","x":-179,"z":124,"rot":2.533703542563309,"rarity":"uncommon"},{"id":"side-60","type":"camp","name":"Лагерь экспедиции 61","x":160,"z":279,"rot":1.050444235383729,"rarity":"common"},{"id":"side-61","type":"cabin","name":"Покинутая хижина 62","x":-151,"z":-419,"rot":4.367110928204141,"rarity":"common"},{"id":"side-62","type":"ruin","name":"Забытое святилище 63","x":-439,"z":-340,"rot":3.800555313844967,"rarity":"rare"},{"id":"side-63","type":"wreck","name":"Обломки корабля 64","x":735,"z":-61,"rot":6.200518313844967,"rarity":"rare"},{"id":"side-64","type":"cache","name":"Тайник острова 65","x":525,"z":-398,"rot":5.633962699485792,"rarity":"uncommon"},{"id":"side-65","type":"camp","name":"Лагерь экспедиции 66","x":-367,"z":-583,"rot":4.150703392306205,"rarity":"common"},{"id":"side-66","type":"cabin","name":"Покинутая хижина 67","x":679,"z":186,"rot":0.2674810851266187,"rarity":"common"},{"id":"side-67","type":"ruin","name":"Забытое святилище 68","x":-178,"z":91,"rot":2.6674440851266183,"rarity":"rare"},{"id":"side-68","type":"wreck","name":"Обломки корабля 69","x":253,"z":-683,"rot":5.067407085126618,"rarity":"rare"},{"id":"side-69","type":"cache","name":"Тайник острова 70","x":118,"z":289,"rot":1.1841847779470314,"rarity":"uncommon"},{"id":"side-70","type":"camp","name":"Лагерь экспедиции 71","x":-317,"z":-150,"rot":3.584147777947031,"rarity":"common"},{"id":"side-71","type":"cabin","name":"Покинутая хижина 72","x":366,"z":-113,"rot":5.984110777947031,"rarity":"common"},{"id":"side-72","type":"ruin","name":"Забытое святилище 73","x":-209,"z":356,"rot":2.100888470767458,"rarity":"rare"},{"id":"side-73","type":"wreck","name":"Обломки корабля 74","x":-152,"z":-707,"rot":4.500851470767458,"rarity":"rare"},{"id":"side-74","type":"cache","name":"Тайник острова 75","x":379,"z":269,"rot":0.6176291635878712,"rarity":"uncommon"},{"id":"side-75","type":"camp","name":"Лагерь экспедиции 76","x":-484,"z":60,"rot":3.017592163587871,"rarity":"common"},{"id":"side-76","type":"cabin","name":"Покинутая хижина 77","x":330,"z":-388,"rot":5.4175551635878705,"rarity":"common"},{"id":"side-77","type":"ruin","name":"Забытое святилище 78","x":19,"z":530,"rot":1.5343328564082839,"rarity":"rare"},{"id":"side-78","type":"wreck","name":"Обломки корабля 79","x":-504,"z":-511,"rot":3.9342958564082835,"rarity":"rare"},{"id":"side-79","type":"cache","name":"Тайник острова 80","x":569,"z":29,"rot":0.05107354922868268,"rarity":"uncommon"},{"id":"side-80","type":"camp","name":"Лагерь экспедиции 81","x":-453,"z":375,"rot":2.4510365492286965,"rarity":"common"},{"id":"side-81","type":"cabin","name":"Покинутая хижина 82","x":84,"z":-600,"rot":4.850999549228682,"rarity":"common"},{"id":"side-82","type":"ruin","name":"Забытое святилище 83","x":353,"z":513,"rot":0.9677772420491095,"rarity":"rare"},{"id":"side-83","type":"wreck","name":"Обломки корабля 84","x":-695,"z":-160,"rot":3.367740242049095,"rarity":"rare"},{"id":"side-84","type":"cache","name":"Тайник острова 85","x":570,"z":-323,"rot":5.767703242049109,"rarity":"uncommon"},{"id":"side-85","type":"camp","name":"Лагерь экспедиции 86","x":-207,"z":638,"rot":1.884480934869508,"rarity":"common"},{"id":"side-86","type":"cabin","name":"Покинутая хижина 87","x":-285,"z":-624,"rot":4.284443934869522,"rarity":"common"},{"id":"side-87","type":"ruin","name":"Забытое святилище 88","x":645,"z":274,"rot":0.401221627689921,"rarity":"rare"},{"id":"side-88","type":"wreck","name":"Обломки корабля 89","x":-667,"z":236,"rot":2.801184627689935,"rarity":"rare"},{"id":"side-89","type":"cache","name":"Тайник острова 90","x":120,"z":-225,"rot":5.201147627689949,"rarity":"uncommon"},{"id":"side-90","type":"camp","name":"Лагерь экспедиции 91","x":76,"z":294,"rot":1.3179253205103478,"rarity":"common"},{"id":"side-91","type":"cabin","name":"Покинутая хижина 92","x":-287,"z":-187,"rot":3.7178883205103617,"rarity":"common"},{"id":"side-92","type":"ruin","name":"Забытое святилище 93","x":371,"z":-62,"rot":6.117851320510347,"rarity":"rare"},{"id":"side-93","type":"wreck","name":"Обломки корабля 94","x":-433,"z":554,"rot":2.2346290133307747,"rarity":"rare"},{"id":"side-94","type":"cache","name":"Тайник острова 95","x":-34,"z":-433,"rot":4.63459201333076,"rarity":"uncommon"},{"id":"side-95","type":"camp","name":"Лагерь экспедиции 96","x":336,"z":314,"rot":0.7513697061511877,"rarity":"common"},{"id":"side-96","type":"cabin","name":"Покинутая хижина 97","x":-483,"z":-5,"rot":3.151332706151173,"rarity":"common"},{"id":"side-97","type":"ruin","name":"Забытое святилище 98","x":376,"z":-338,"rot":5.551295706151187,"rarity":"rare"},{"id":"side-98","type":"wreck","name":"Обломки корабля 99","x":-72,"z":739,"rot":1.6680733989715861,"rarity":"rare"},{"id":"side-99","type":"cache","name":"Тайник острова 100","x":556,"z":104,"rot":0.18481409179199915,"rarity":"uncommon"},{"id":"side-100","type":"camp","name":"Лагерь экспедиции 101","x":-496,"z":309,"rot":2.584777091792013,"rarity":"common"},{"id":"side-101","type":"cabin","name":"Покинутая хижина 102","x":162,"z":-580,"rot":4.984740091791998,"rarity":"common"},{"id":"side-102","type":"ruin","name":"Забытое святилище 103","x":280,"z":552,"rot":1.101517784612426,"rarity":"rare"},{"id":"side-103","type":"wreck","name":"Обломки корабля 104","x":-665,"z":-250,"rot":3.5014807846124114,"rarity":"rare"},{"id":"side-104","type":"cache","name":"Тайник острова 105","x":-289,"z":602,"rot":2.0182214774328244,"rarity":"uncommon"},{"id":"side-105","type":"camp","name":"Лагерь экспедиции 106","x":-148,"z":31,"rot":2.9349251702532513,"rarity":"common"},{"id":"side-106","type":"cabin","name":"Покинутая хижина 107","x":141,"z":-197,"rot":5.334888170253237,"rarity":"common"},{"id":"side-107","type":"ruin","name":"Забытое святилище 108","x":35,"z":292,"rot":1.4516658630736643,"rarity":"rare"},{"id":"side-108","type":"wreck","name":"Обломки корабля 109","x":-539,"z":-463,"rot":3.8516288630736497,"rarity":"rare"},{"id":"side-109","type":"cache","name":"Тайник острова 110","x":370,"z":-12,"rot":6.2515918630736635,"rarity":"uncommon"},{"id":"side-110","type":"camp","name":"Лагерь экспедиции 111","x":-287,"z":280,"rot":2.3683695558940627,"rarity":"common"},{"id":"side-111","type":"cabin","name":"Покинутая хижина 112","x":24,"z":-428,"rot":4.768332555894077,"rarity":"common"},{"id":"side-112","type":"ruin","name":"Забытое святилище 113","x":288,"z":351,"rot":0.8851102487144757,"rarity":"rare"},{"id":"side-113","type":"wreck","name":"Обломки корабля 114","x":-699,"z":-101,"rot":3.2850732487144896,"rarity":"rare"},{"id":"side-114","type":"cache","name":"Тайник острова 115","x":414,"z":-282,"rot":5.685036248714475,"rarity":"uncommon"},{"id":"side-115","type":"camp","name":"Лагерь экспедиции 116","x":-120,"z":508,"rot":1.8018139415349026,"rarity":"common"},{"id":"side-116","type":"cabin","name":"Покинутая хижина 117","x":533,"z":176,"rot":0.3185546343553156,"rarity":"common"},{"id":"side-117","type":"ruin","name":"Забытое святилище 118","x":-529,"z":238,"rot":2.7185176343553294,"rarity":"rare"},{"id":"side-118","type":"wreck","name":"Обломки корабля 119","x":284,"z":-660,"rot":5.118480634355315,"rarity":"rare"},{"id":"side-119","type":"cache","name":"Тайник острова 120","x":203,"z":581,"rot":1.2352583271757425,"rarity":"uncommon"}];
const LOOT_TABLES={"camp":[["wood",4,8],["fiber",3,6],["berries",2,4],["bandage",1,2]],"wreck":[["plank",4,8],["rope",2,4],["ingot",1,3],["coal",3,6]],"ruin":[["brick",3,6],["crystal",2,4],["ironPlate",1,2],["stone",4,8]],"cabin":[["plank",3,6],["berries",2,5],["bandage",1,2],["rope",1,3]],"cache":[["coal",2,5],["ore",2,4],["crystal",1,3],["fiber",2,5]]};
const openedCaches=new Set();
try{const stored=JSON.parse(fs.readFileSync(combinedFile,'utf8')).openedCaches;if(Array.isArray(stored))for(const id of stored)if(SIDE_SITES.some(s=>s.id===id))openedCaches.add(id);}catch{}
const runeChance=site=>site.type==='ruin'?.08:site.rarity==='rare'?.05:.02;
function rollLootEnchant(p,site,random=Math.random){if(random()>=runeChance(site))return null;const options=Object.keys(ENCHANTS).filter(k=>rank(p,k)<3&&story.mission>=TIER_MISSIONS[rank(p,k)]);if(!options.length)return null;const key=options[Math.floor(random()*options.length)],tier=rank(p,key)+1;p.enchants[key]=tier;return {key,name:ENCHANTS[key].name,tier};}
ACH.treasure=['Первая находка','Обыскать тайник в необязательной локации'];
ACH.firstPlant=['Первый росток','Посадить семена на грядке'];
ACH.firstHarvest=['Первый урожай','Собрать урожай с грядки'];
ACH.gardener=['Садовод острова','Собрать 10 урожаев'];
ACH.ancientGift=['Дар древних','Найти зачарование в необязательном сундуке'];
ACH.explorerLoot=['Остров полон тайн','Обыскать 10 необязательных тайников'];
const sideState=()=>SIDE_SITES.map(s=>({...s,opened:openedCaches.has(s.id)}));
const identities=new Map();
function persist(){
  for(const [ws,key] of identities){const p=players.get(ws);if(p)saves[key]={x:p.x,z:p.z,rot:p.rot,wood:p.wood,stone:p.stone,berries:p.berries,health:p.health,hunger:p.hunger,thirst:p.thirst,bedId:p.bedId||null,lastManualSave:p.lastManualSave||null,achievements:p.achievements,progress:p.progress,xp:p.xp,totalXP:p.totalXP,enchants:p.enchants,visited:p.visited,...Object.fromEntries(ITEMS.map(k=>[k,p[k]||0]))};}
  try{fs.mkdirSync(path.dirname(saveFile),{recursive:true});fs.writeFileSync(combinedFile+".tmp",JSON.stringify({worldScale:WORLD_SCALE,players:saves,buildings:[...buildings.values()],openedCaches:[...openedCaches],story:{version:3,seals:story.seals,phase:story.phase,mission:story.mission,delivered:story.delivered,puzzleStep:story.puzzleStep}}));fs.renameSync(combinedFile+".tmp",combinedFile);return true;}catch(e){console.error("Save write:",e.message);return false;}
}
setInterval(persist,10000).unref();
process.on("SIGTERM",()=>{persist();process.exit(0);});

function spawn(type){
  const angle=Math.random()*Math.PI*2, radius=type==='crystal'?100+Math.sqrt(Math.random())*635:Math.random()<0.12?8+Math.random()*85:100+Math.sqrt(Math.random())*650;
  const item={id:randomUUID(),type,x:Math.cos(angle)*radius,z:Math.sin(angle)*radius};
  resources.set(item.id,item);
}
for(const type of ["wood","stone","berry","ore","coal","fiber","clay"]) for(let i=0;i<(type==="wood"||type==="stone"||type==="berry"?600:360);i++) spawn(type);
for(let i=0;i<200;i++)spawn('crystal');
function send(ws,data){if(ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify(data));}
function snapshot(){return {type:"state",players:[...players.values()],resources:[...resources.values()],mobs:mobState(),buildings:[...buildings.values()],recipes:RECIPES,achievementDefs:ACH,cropDefs:CROPS,worldRadius:WORLD_RADIUS,safeCamp:SAFE_CAMP,shipwreck:SHIPWRECK,sideSites:sideState(),enchantDefs:ENCHANTS,altars:ALTARS,tierMissions:TIER_MISSIONS,tierCrystals:TIER_CRYSTALS,story:storyState()};}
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
      p.achievements=Array.isArray(p.achievements)?p.achievements.filter(id=>Object.hasOwn(ACH,id)):[];p.progress={gather:0,craft:0,build:0,loot:0,harvest:0,...p.progress};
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
      p.x=m.x*scale;p.z=m.z*scale;p.rot=m.rot;if(Math.hypot(p.x,p.z)>740)unlock(ws,p,'explore');if(Math.hypot(p.x-ARENA.x,p.z-ARENA.z)<8)unlock(ws,p,'ruins');
    }
    if(m.type==="gather"){
      const item=resources.get(m.id);
      if(!item||Math.hypot(p.x-item.x,p.z-item.z)>3.6)return;
      if(item.type==='ore'&&!p.pickaxe&&!p.ironPickaxe){send(ws,{type:'notice',message:'Для руды нужна кирка'});return;}
      resources.delete(item.id);
      const field=item.type==="berry"?"berries":item.type;
      p[field]+=(item.type==='ore'&&p.ironPickaxe?2:1)+(Math.random()<rank(p,'fortune')*.15?1:0);awardXP(p,2);if(['berry','fiber'].includes(item.type)&&Math.random()<.3){const keys=Object.keys(CROPS),seed=keys[Math.floor(Math.random()*keys.length)];p[seed]++;send(ws,{type:'notice',message:'Найдены семена: '+CROPS[seed].name});}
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
      if(Math.hypot(x,z)>777||[...buildings.values()].some(b=>Math.hypot(x-b.x,z-b.z)<1.5)){send(ws,{type:'notice',message:'Здесь нельзя разместить предмет'});return;}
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
      const rewards={};for(const [key,min,max] of LOOT_TABLES[site.type])rewards[key]=min+Math.floor(Math.random()*(max-min+1));if(Math.random()<.5){const seeds=Object.keys(CROPS),seed=seeds[Math.floor(Math.random()*seeds.length)];rewards[seed]=1+Math.floor(Math.random()*3);}
      openedCaches.add(site.id);for(const [key,n] of Object.entries(rewards))p[key]+=n;
      p.progress.loot++;awardXP(p,site.rarity==='rare'?120:60);unlock(ws,p,'treasure');if(p.progress.loot>=10)unlock(ws,p,'explorerLoot');
      const enchantment=rollLootEnchant(p,site);if(enchantment){unlock(ws,p,'enchanter');if(enchantment.tier===3)unlock(ws,p,'masterRune');unlock(ws,p,'ancientGift');}
      persist();send(ws,{type:'lootFound',name:site.name,rewards,enchantment,xp:site.rarity==='rare'?120:60});broadcast(snapshot());
    }
    if(m.type==='fillWater'){
      if(!p.wateringCan){send(ws,{type:'notice',message:'Сначала создай лейку'});return;}
      if(Math.hypot(p.x,p.z)<740&&!nearStation(p,'well')){send(ws,{type:'notice',message:'Подойди к берегу или колодцу'});return;}
      p.water=8;persist();send(ws,snapshot());send(ws,{type:'notice',message:'Лейка наполнена: 8 поливов'});return;
    }
    if(m.type==='farm'){
      const plot=buildings.get(m.item);
      if(!plot||plot.type!=='garden'||!near(p,plot,4)){send(ws,{type:'notice',message:'Подойди к грядке'});return;}
      if(m.action==='plant'){
        if(plot.crop||typeof m.seed!=='string'||!Object.hasOwn(CROPS,m.seed)||!p[m.seed]){send(ws,{type:'notice',message:'Нужна пустая грядка и семена'});return;}
        p[m.seed]--;plot.crop={seed:m.seed,plantedAt:Date.now(),readyAt:null,wateredAt:null};awardXP(p,5);unlock(ws,p,'firstPlant');
      }else if(m.action==='water'){
        if(!plot.crop||plot.crop.readyAt||!p.wateringCan||p.water<1){send(ws,{type:'notice',message:'Нужны посаженные семена и наполненная лейка'});return;}
        const now=Date.now();p.water--;plot.crop.wateredAt=now;plot.crop.readyAt=now+CROPS[plot.crop.seed].seconds*1000*(1-.1*rank(p,'nature'));
      }else if(m.action==='harvest'){
        if(!plot.crop?.readyAt||Date.now()<plot.crop.readyAt){send(ws,{type:'notice',message:'Урожай ещё не созрел'});return;}
        const seed=plot.crop.seed,crop=CROPS[seed];if(!crop)return;const n=crop.min+Math.floor(Math.random()*(crop.max-crop.min+1))+(Math.random()<rank(p,'fertility')*.15?1:0);
        p[crop.produce]+=n;p[seed]+=1+(Math.random()<.35?1:0);delete plot.crop;p.progress.harvest++;awardXP(p,20);unlock(ws,p,'firstHarvest');if(p.progress.harvest>=10)unlock(ws,p,'gardener');send(ws,{type:'notice',message:'Собран урожай: '+crop.name+' ×'+n+' и семена'});
      }else return;
      persist();broadcast(snapshot());return;
    }
    if(m.type==='eatFood'){
      if(typeof m.item!=='string'||!Object.hasOwn(FOOD,m.item)||!p[m.item]||(p.hunger>=89&&p.health>=89))return;
      const food=FOOD[m.item];p[m.item]--;p.hunger=Math.min(100,p.hunger+food.hunger);p.health=Math.min(100,p.health+food.health);send(ws,snapshot());return;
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
    if(m.type==='drink'&&Math.hypot(p.x,p.z)>=740){p.thirst=100;send(ws,snapshot());}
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
  if(d>(chase?1.5:.15)){const step=Math.min(speed*dt,d),nx=m.x+dx/d*step,nz=m.z+dz/d*step;if(!safe(nx,nz)&&Math.hypot(nx,nz)<772){m.x=nx;m.z=nz;}m.rot=Math.atan2(dx,dz);}
  if(chase&&dist<1.9&&now>=m.nextHit){m.nextHit=now+1600;target.health=Math.max(0,target.health-(m.type==='wolf'?9:12)*(1-.1*rank(target,'guard')));}
 }
 broadcast({type:'state',players:[...players.values()],mobs:mobState(),story:storyState()});
},100);
server.listen(port,"0.0.0.0",()=>console.log("LOST ISLAND CO-OP listening on "+port));
