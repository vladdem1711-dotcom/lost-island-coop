local Players=game:GetService("Players")
local RS=game:GetService("ReplicatedStorage")
local DS=game:GetService("DataStoreService")
local Market=game:GetService("MarketplaceService")
local Lighting=game:GetService("Lighting")
local C=require(RS:WaitForChild("LostIsland"):WaitForChild("Config"))
local remote=Instance.new("RemoteEvent")
remote.Name="Action"; remote.Parent=RS.LostIsland
local store=DS:GetDataStore("LostIslandRoblox_v1")
local states,ready,last,plots,structures={},{},{},{},{}
local world=Instance.new("Folder");world.Name="LostIslandWorld";world.Parent=workspace
local rng=Random.new(4926)
local offsets={island=0,cave=1800,guardian=2600}
local radii={island=390,cave=110,guardian=90}
local colors={island=Color3.fromRGB(75,132,83),cave=Color3.fromRGB(66,78,100),guardian=Color3.fromRGB(103,86,155)}
local function name(k) return C.Names[k] or k end
local function pos(realm,x,z,y) return Vector3.new((x or 0)*.5+offsets[realm],y or 2,(z or 0)*.5) end
local function part(parent,n,size,position,color,material,shape)
 local p=Instance.new("Part");p.Name=n;p.Anchored=true;p.Size=size;p.Position=position;p.Color=color;p.Material=material or Enum.Material.SmoothPlastic
 if shape then p.Shape=shape end
 p.TopSurface=Enum.SurfaceType.Smooth;p.BottomSurface=Enum.SurfaceType.Smooth;p.Parent=parent;return p
end
local function root(p) return p.Character and p.Character:FindFirstChild("HumanoidRootPart") end
local function near(p,v,d) local rt=root(p);return rt and (rt.Position-v).Magnitude<=d end
local function prompt(p,action,label,fn)
 local pr=Instance.new("ProximityPrompt");pr.ActionText=action;pr.ObjectText=label;pr.HoldDuration=.15;pr.MaxActivationDistance=12;pr.RequiresLineOfSight=false;pr.Parent=p
 pr.Triggered:Connect(function(pl) if ready[pl] and near(pl,p.Position,15) then fn(pl) end end);return pr
end
local function tell(p,msg) remote:FireClient(p,"notice",msg) end
local function send(p) if states[p] then remote:FireClient(p,"state",states[p]) end end
local function give(s,k,n) s.inv[k]=(s.inv[k] or 0)+n end
local function has(s,cost) for k,n in pairs(cost or {}) do if (s.inv[k] or 0)<n then return false end end return true end
local function pay(s,cost) for k,n in pairs(cost or {}) do give(s,k,-n) end end
local function advance(p)
 local s=states[p];local q=C.Missions[s.mission+1];if not q then return end
 s.mission+=1;s.step=0;s.evidence={};s.delivered=false;s.xp+=50
 tell(p,q.name.." • "..(q.record or "Задание завершено"));send(p)
end
local function enter(p,realm,x,z)
 local s=states[p];s.realm=realm;local rt=root(p);if rt then rt.CFrame=CFrame.new(pos(realm,x,z,5)) end;send(p)
end
local function cylinder(parent,n,r,depth,center,col,mat)
 local p=part(parent,n,Vector3.new(depth,r*2,r*2),center,col,mat,Enum.PartType.Cylinder);p.Orientation=Vector3.new(0,0,90);return p
end
Lighting.ClockTime=14;Lighting.Brightness=2;Lighting.Ambient=Color3.fromRGB(105,115,128);Lighting.OutdoorAmbient=Color3.fromRGB(140,151,158)
local at=Instance.new("Atmosphere");at.Density=.22;at.Color=Color3.fromRGB(199,222,230);at.Parent=Lighting
part(world,"Ocean",Vector3.new(1000,2,1000),Vector3.new(0,-6,0),Color3.fromRGB(38,136,171),Enum.Material.Glass)
for realm,rad in pairs(radii) do
 cylinder(world,realm,rad,8,pos(realm,0,0,-4),colors[realm],realm=="island" and Enum.Material.Grass or Enum.Material.Slate)
 if realm=="island" then cylinder(world,"Beach",rad+12,4,pos(realm,0,0,-5),Color3.fromRGB(218,190,133),Enum.Material.Sand) end
end
local function tree(v)
 part(world,"Trunk",Vector3.new(2,10,2),v+Vector3.new(0,5,0),Color3.fromRGB(104,73,47),Enum.Material.Wood)
 local crown=part(world,"Crown",Vector3.new(9,9,9),v+Vector3.new(0,11,0),Color3.fromRGB(45,105+rng:NextInteger(0,38),58),Enum.Material.Grass,Enum.PartType.Ball);crown.CanCollide=false
end
local resourceColors={wood=Color3.fromRGB(119,83,52),stone=Color3.fromRGB(130,139,148),fiber=Color3.fromRGB(70,180,92),berries=Color3.fromRGB(186,64,99),ore=Color3.fromRGB(166,136,106),coal=Color3.fromRGB(48,48,55),clay=Color3.fromRGB(184,113,73),crystal=Color3.fromRGB(110,210,239),deepCrystal=Color3.fromRGB(65,236,180),starDust=Color3.fromRGB(219,146,255)}
local function resource(realm,k,v)
 local p=part(world,k,Vector3.new(3,3,3),v+Vector3.new(0,1.5,0),resourceColors[k],Enum.Material.SmoothPlastic)
 -- explicit material assignment avoids mixed expression types
 if k=="crystal" or k=="deepCrystal" or k=="starDust" then p.Material=Enum.Material.Neon;p.Orientation=Vector3.new(25,35,20) end
 local busy=false
 local pr
 pr=prompt(p,"Собрать",name(k),function(pl)
  if busy or states[pl].realm~=realm then return end
  busy=true;local s=states[pl];give(s,k,2+((s.runes.fortune or 0)>0 and rng:NextNumber()<.15*(s.runes.fortune or 0) and 1 or 0));s.xp+=3
  local seedlist=realm=="cave" and {"glowSeed"} or realm=="guardian" and {"starSeed"} or {"berrySeed","carrotSeed","potatoSeed","wheatSeed","pumpkinSeed","flowerSeed"}
  if rng:NextNumber()<.3 then give(s,seedlist[rng:NextInteger(1,#seedlist)],1) end
  send(pl);pr.Enabled=false;p.Transparency=1;p.CanCollide=false
  task.delay(16,function()busy=false;p.Transparency=0;p.CanCollide=true;pr.Enabled=true end)
 end)
end
for realm,rad in pairs(radii) do
 local keys=realm=="island" and {"wood","stone","fiber","berries","ore","coal","clay","crystal"} or realm=="cave" and {"deepCrystal","stone","crystal","fiber"} or {"starDust","crystal","stone","fiber"}
 for i=1,(realm=="island" and 450 or 100) do local a=i*2.39996;local r=math.sqrt(rng:NextNumber())*(rad-9);local v=Vector3.new(offsets[realm]+math.cos(a)*r,0,math.sin(a)*r);local k=keys[(i-1)%#keys+1];resource(realm,k,v);if realm=="island" and k=="wood" then tree(v+Vector3.new(4,0,3)) end end
end
for i=1,24 do local a=i*2.39996;local v=Vector3.new(45+math.cos(a)*(10+i),0,365+math.sin(a)*(10+i));if Vector3.new(v.X,0,v.Z).Magnitude<385 then resource("island",({"wood","fiber","stone","berries"})[(i-1)%4+1],v) end end
local function questAction(pl,index,node)
 local s=states[pl];if s.mission~=index-1 then tell(pl,"Текущая цель: "..(C.Missions[s.mission+1] and C.Missions[s.mission+1].name or "Экспедиция завершена"));return end
 local q=C.Missions[index];if s.realm~=(q.realm or "island") then return end
 if q.evidence then
  if node then s.evidence[tostring(node)]=true;local n=0;for _ in pairs(s.evidence) do n+=1 end;if n>=#q.evidence then advance(pl) else tell(pl,"Улики: "..n.."/"..#q.evidence);send(pl) end end;return
 end
 if not s.delivered then
  if not has(s,q.cost) then tell(pl,"Нужны материалы из журнала");return end
  pay(s,q.cost);s.delivered=true
 end
 if q.puzzle then
  if not node then tell(pl,"Активируй кристаллы по последовательности в журнале");send(pl);return end
  if q.puzzle[s.step+1]==node-1 then s.step+=1 else s.step=0;tell(pl,"Последовательность сброшена") end
  if s.step>=#q.puzzle then advance(pl) else send(pl) end
 else advance(pl) end
end
local nodeColors={Color3.fromRGB(82,174,255),Color3.fromRGB(91,222,123),Color3.fromRGB(245,192,79)}
for i,q in ipairs(C.Missions) do
 local v=pos(q.realm or "island",q.x,q.z,1)
 local altar=part(world,q.name,Vector3.new(5,2,5),v,Color3.fromRGB(145,145,152),Enum.Material.Slate)
 prompt(altar,"Исследовать",q.name,function(p)questAction(p,i,nil)end)
 for j=1,3 do
  if q.puzzle or q.evidence then
   local a=(j-1)*math.pi*2/3;local b=part(world,q.evidence and q.evidence[j] or "Кристалл "..j,Vector3.new(2,3,2),v+Vector3.new(math.cos(a)*5,1.5,math.sin(a)*5),nodeColors[j],Enum.Material.Neon)
   prompt(b,q.evidence and "Найти улику" or "Активировать",b.Name,function(p)questAction(p,i,j)end)
  end
 end
end
for i,site in ipairs(C.Sites) do
 local v=pos(site.realm or "island",site.x,site.z,1);local box=part(world,site.name,Vector3.new(3,2,2),v,Color3.fromRGB(126,86,52),Enum.Material.WoodPlanks)
 prompt(box,"Открыть",site.name,function(p)
  local s=states[p];if s.realm~=(site.realm or "island") or s.loot[tostring(i)] then return end
  s.loot[tostring(i)]=true;give(s,"wood",3);give(s,"fiber",3);give(s,"crystal",2);s.xp+=20
  if rng:NextNumber()<.2 then for k,d in pairs(C.Relics) do if (s.inv[k] or 0)==0 and (d.realm or "island")==s.realm then give(s,k,1);tell(p,"Артефакт: "..d.name);break end end end;send(p)
 end)
end
local function gate(realm,x,z,dest,tx,tz,min)
 local p=part(world,"Portal",Vector3.new(7,10,2),pos(realm,x,z,5),Color3.fromRGB(117,145,245),Enum.Material.Neon);p.CanCollide=false
 prompt(p,"Перейти",dest,function(pl) if states[pl].mission>=min then enter(pl,dest,tx,tz) else tell(pl,"Открой врата по сюжету") end end)
end
gate("island",-310,-390,"cave",0,190,48);gate("cave",0,196,"island",-302,-390,0);gate("cave",0,-205,"guardian",0,150,58);gate("guardian",0,156,"cave",0,-197,48)
for realm,rad in pairs(radii) do
 local well=part(world,"Источник",Vector3.new(5,2,5),pos(realm,realm=="island" and 90 or 8,realm=="island" and 710 or realm=="cave" and 185 or 145,1),Color3.fromRGB(80,179,211),Enum.Material.Glass)
 prompt(well,"Пить / набрать воду","Источник",function(p)local s=states[p];s.thirst=100;if (s.inv.wateringCan or 0)>0 then s.inv.water=5 end;send(p)end)
end
local spawn=Instance.new("SpawnLocation");spawn.Anchored=true;spawn.Size=Vector3.new(6,1,6);spawn.Position=pos("island",90,730,1);spawn.Neutral=true;spawn.Parent=world
local function station(p,k)
 if not k then return true end
 for b,t in pairs(structures) do if t==k and b.Parent and near(p,b.Position,16) then return true end end;return false
end
local placeable={workbench=true,furnace=true,campfire=true,wall=true,floor=true,chest=true,torch=true,bed=true,garden=true,well=true,travelGate=true,deepGate=true,starGate=true}
local food={berries=28,carrot=16,potato=18,pumpkin=35,bread=40,stew=50,glowMushroom=26,starFlower=30}
local function cosmetic(p)
 local char=p.Character;if not char then return end
 for _,key in ipairs({"title","trail","aura"}) do
  local pass=C.Passes[key];local own=false
  if pass.id>0 then local ok,value=pcall(Market.UserOwnsGamePassAsync,Market,p.UserId,pass.id);own=ok and value end
  local old=char:FindFirstChild("LI_"..key,true);if old then old:Destroy() end
  if own and char==p.Character then
   if key=="title" then local bb=Instance.new("BillboardGui");bb.Name="LI_title";bb.Size=UDim2.fromOffset(160,28);bb.StudsOffset=Vector3.new(0,3,0);bb.Adornee=char:FindFirstChild("Head");bb.AlwaysOnTop=true;bb.Parent=char;local t=Instance.new("TextLabel");t.Size=UDim2.fromScale(1,1);t.BackgroundTransparency=1;t.Text="Исследователь";t.TextColor3=Color3.fromRGB(245,215,140);t.TextScaled=true;t.Parent=bb
   else local rt=root(p);if rt then local pe=Instance.new("ParticleEmitter");pe.Name="LI_"..key;pe.Color=ColorSequence.new(key=="trail" and Color3.fromRGB(103,192,255) or Color3.fromRGB(255,213,109));pe.Rate=key=="trail" and 9 or 4;pe.Lifetime=NumberRange.new(.4,.8);pe.Speed=NumberRange.new(.5,2);pe.Parent=rt end end
  end
 end
end
Market.PromptGamePassPurchaseFinished:Connect(function(p,id,bought) if bought then task.spawn(cosmetic,p) end end)
local function fresh()return {inv={wood=4,fiber=4,berries=3},mission=0,xp=0,realm="island",step=0,evidence={},delivered=false,loot={},runes={},hunger=100,thirst=100}end
local function save(p)
 local s=states[p];if not ready[p] or not s or s.noSave then return end
 local ok,err=pcall(function()store:UpdateAsync(tostring(p.UserId),function()return s end)end);if not ok then warn("Save failed",err) end
end
local function joined(p)
 if states[p] then return end
 if #Players:GetPlayers()>4 then p:Kick("Сервер рассчитан на четырёх игроков");return end
 local s=fresh();states[p]=s
 local ok,old=pcall(function()return store:GetAsync(tostring(p.UserId))end)
 if ok and type(old)=="table" then for k,v in pairs(s) do if type(old[k])==type(v) then s[k]=old[k] end end elseif not ok then s.noSave=true end
 s.mission=math.clamp(math.floor(s.mission),0,#C.Missions);if not offsets[s.realm] then s.realm="island" end
 ready[p]=true
 local function spawned(ch) ch:WaitForChild("HumanoidRootPart");if not ready[p] then return end;local realm=s.realm;enter(p,realm,realm=="island" and 90 or 0,realm=="island" and 730 or realm=="cave" and 190 or 150);task.spawn(cosmetic,p) end
 p.CharacterAdded:Connect(spawned);if p.Character then task.spawn(spawned,p.Character) end;send(p)
end
Players.PlayerAdded:Connect(joined);for _,p in ipairs(Players:GetPlayers())do task.spawn(joined,p)end
Players.PlayerRemoving:Connect(function(p)save(p);states[p]=nil;ready[p]=nil;last[p]=nil end)
game:BindToClose(function()for p in pairs(states) do task.spawn(save,p)end;task.wait(3)end)
task.spawn(function()while task.wait(60) do for p in pairs(states) do task.spawn(save,p) end end end)
remote.OnServerEvent:Connect(function(p,action,key)
 if not ready[p] or type(action)~="string" then return end
 local s=states[p];if action=="sync" then send(p);return end
 if os.clock()-(last[p] or 0)<.18 then return end;last[p]=os.clock()
 if type(key)~="string" then return end
 if action=="craft" then local r=C.Recipes[key];if not r or not has(s,r.cost) or not station(p,r.station) then tell(p,"Не хватает материалов или станции");return end
  if key=="deepGate" and s.mission<48 or key=="starGate" and s.mission<58 then return end;pay(s,r.cost);give(s,key,r.qty or 1);s.xp+=5
 elseif action=="eat" and food[key] and (s.inv[key] or 0)>0 then give(s,key,-1);s.hunger=math.min(100,s.hunger+food[key])
 elseif action=="bandage" and (s.inv.bandage or 0)>0 then local hum=p.Character and p.Character:FindFirstChildOfClass("Humanoid");if hum and hum.Health<hum.MaxHealth then give(s,"bandage",-1);hum.Health=math.min(hum.MaxHealth,hum.Health+35) end
 elseif action=="place" and placeable[key] and (s.inv[key] or 0)>0 then
  local rt=root(p);if not rt then return end;local count=0;for _ in pairs(structures)do count+=1 end;if count>=300 then return end
  local v=rt.Position+rt.CFrame.LookVector*7;v=Vector3.new(v.X,1.5,v.Z);if Vector3.new(v.X-offsets[s.realm],0,v.Z).Magnitude>radii[s.realm]-3 then return end
  local size=key=="wall" and Vector3.new(8,7,1) or key=="floor" and Vector3.new(8,1,8) or Vector3.new(5,3,4)
  local b=part(world,name(key),size,v,Color3.fromRGB(143,103,66),Enum.Material.WoodPlanks);structures[b]=key;b:SetAttribute("Realm",s.realm);give(s,key,-1)
  if key=="garden" then
   local plot={seed=nil,at=0};plots[b]=plot
   prompt(b,"Грядка",name(key),function(pl)
    local st=states[pl]
    if not plot.seed then for seed,def in pairs(C.Crops) do if (st.inv[seed] or 0)>0 then give(st,seed,-1);plot.seed=seed;plot.at=0;tell(pl,"Посажено: "..def.name);break end end
    elseif plot.at==0 then if (st.inv.water or 0)>0 then give(st,"water",-1);plot.at=os.time();tell(pl,"Полито") else tell(pl,"Наполни лейку у колодца") end
    elseif os.time()-plot.at>=C.Crops[plot.seed].seconds then local d=C.Crops[plot.seed];give(st,d.produce,d.min);give(st,plot.seed,1);plot.seed=nil;tell(pl,"Урожай собран") else tell(pl,"Растение ещё растёт") end;send(pl)
   end)
  elseif key=="well" then prompt(b,"Набрать воду","Колодец",function(pl)local st=states[pl];st.thirst=100;if (st.inv.wateringCan or 0)>0 then st.inv.water=5 end;send(pl)end)
  elseif key:find("Gate") then prompt(b,"Переместиться",name(key),function(pl)for dest,typ in pairs(structures)do if dest~=b and typ==key and dest:GetAttribute("Realm")==states[pl].realm then local rr=root(pl);if rr then rr.CFrame=CFrame.new(dest.Position+Vector3.new(0,5,0));end;break end end end)
  end
 elseif action=="rune" then local d=C.Runes[key];local n=s.runes[key] or 0;if not d or n>=3 or s.mission<({0,8,20})[n+1] or s.xp<d.cost[n+1] or (s.inv.crystal or 0)<({2,4,7})[n+1] or d.realm and d.realm~=s.realm then return end
  s.xp-=d.cost[n+1];give(s,"crystal",-({2,4,7})[n+1]);s.runes[key]=n+1
 elseif action=="pass" then local pass=C.Passes[key];if pass and pass.id>0 then Market:PromptGamePassPurchase(p,pass.id) end;return
 else return end
 send(p)
end)
task.spawn(function()while task.wait(15) do for p,s in pairs(states) do if ready[p] then s.hunger=math.max(0,s.hunger-1);s.thirst=math.max(0,s.thirst-1);local hum=p.Character and p.Character:FindFirstChildOfClass("Humanoid");if hum then hum.WalkSpeed=16*(1+.05*(s.runes.speed or 0));if s.hunger==0 or s.thirst==0 then hum:TakeDamage(2) end end;send(p)end end end end)
