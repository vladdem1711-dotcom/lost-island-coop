local Players=game:GetService("Players")
local RS=game:GetService("ReplicatedStorage")
local UIS=game:GetService("UserInputService")
local Run=game:GetService("RunService")
local player=Players.LocalPlayer
local shared=RS:WaitForChild("LostIsland")
local C=require(shared:WaitForChild("Config"))
local remote=shared:WaitForChild("Action")
local screen=Instance.new("ScreenGui");screen.Name="LostIslandHUD";screen.ResetOnSpawn=false;screen.Parent=player:WaitForChild("PlayerGui")
local bg=Color3.fromRGB(21,34,39);local gold=Color3.fromRGB(226,202,145);local white=Color3.fromRGB(231,239,231)
local function corner(o,r)local c=Instance.new("UICorner");c.CornerRadius=UDim.new(0,r or 8);c.Parent=o end
local function frame(parent,size,position)local f=Instance.new("Frame");f.Size=size;f.Position=position;f.BackgroundColor3=bg;f.BackgroundTransparency=.12;f.BorderSizePixel=0;f.Parent=parent;corner(f);return f end
local function label(parent,text,size,position,sz)local t=Instance.new("TextLabel");t.BackgroundTransparency=1;t.Text=text;t.TextColor3=white;t.TextSize=sz or 15;t.Font=Enum.Font.Gotham;t.Size=size;t.Position=position;t.TextWrapped=true;t.Parent=parent;return t end
local function button(parent,text,size,position,fn)local b=Instance.new("TextButton");b.Text=text;b.Font=Enum.Font.GothamBold;b.TextSize=14;b.TextColor3=white;b.BackgroundColor3=Color3.fromRGB(49,70,66);b.Size=size;b.Position=position;b.TextWrapped=true;b.Parent=parent;corner(b);b.Activated:Connect(fn);return b end
local stats=frame(screen,UDim2.fromOffset(220,98),UDim2.new(0,12,1,-190))
local status=label(stats,"LOST ISLAND • ROBLOX",UDim2.new(1,-12,1,-12),UDim2.fromOffset(6,6),14)
local goal=frame(screen,UDim2.new(.42,0,0,112),UDim2.new(.58,-10,0,12));local goalText=label(goal,"Загрузка экспедиции…",UDim2.new(1,-12,1,-12),UDim2.fromOffset(6,6),14)
local toast=label(screen,"",UDim2.new(.76,0,0,75),UDim2.new(.12,0,.16,0),17);toast.TextStrokeTransparency=.3;toast.TextColor3=gold
local nav=frame(screen,UDim2.new(.95,0,0,48),UDim2.new(.025,0,1,-55))
local panel=frame(screen,UDim2.new(.88,0,.68,0),UDim2.new(.06,0,.16,0));panel.Visible=false
local title=label(panel,"",UDim2.new(1,-65,0,36),UDim2.fromOffset(10,3),22);title.TextColor3=gold
local list=Instance.new("ScrollingFrame");list.BackgroundTransparency=1;list.BorderSizePixel=0;list.Position=UDim2.fromOffset(10,45);list.Size=UDim2.new(1,-20,1,-55);list.CanvasSize=UDim2.new();list.AutomaticCanvasSize=Enum.AutomaticSize.Y;list.ScrollBarThickness=5;list.Parent=panel
local layout=Instance.new("UIListLayout");layout.Padding=UDim.new(0,6);layout.Parent=list
local state=nil;local mode=nil;local render;local chosen=1;local hot={"berries","bandage","campfire","wall","chest","workbench","torch","bread","garden"}
local hotFrame=frame(screen,UDim2.new(.96,0,0,42),UDim2.new(.02,0,1,-104));local hotButtons={}
local function act(a,k)remote:FireServer(a,k)end
local function use(k)
 if not state or not k or (state.inv[k] or 0)<=0 then return end
 if k=="bandage" then act("bandage",k)
 elseif table.find({"berries","carrot","potato","pumpkin","bread","stew","glowMushroom","starFlower"},k) then act("eat",k)
 else act("place",k) end
end
for i=1,9 do hotButtons[i]=button(hotFrame,tostring(i),UDim2.new(1/9,-3,1,-4),UDim2.new((i-1)/9,2,0,2),function()chosen=i;if not panel.Visible then use(hot[i])end;if render then render()end end)end
local function row(text,fn,caption)
 local f=frame(list,UDim2.new(1,-5,0,57),UDim2.new());f.BackgroundColor3=Color3.fromRGB(36,51,55)
 local t=label(f,text,UDim2.new(fn and .68 or 1,-14,1,-8),UDim2.fromOffset(7,4),14);t.TextXAlignment=Enum.TextXAlignment.Left
 if fn then button(f,caption or "Выбрать",UDim2.new(.30,-4,1,-12),UDim2.new(.70,0,0,6),fn)end
end
local function costs(cost)local out={};for k,n in pairs(cost or {})do table.insert(out,(C.Names[k] or k).." "..(state.inv[k] or 0).."/"..n)end;table.sort(out);return table.concat(out," • ")end
local function show(m)mode=m;panel.Visible=true;render()end
button(panel,"×",UDim2.fromOffset(40,32),UDim2.new(1,-45,0,6),function()panel.Visible=false;mode=nil end)
local modes={{"Рюкзак","inv"},{"Крафт","craft"},{"Журнал","quest"},{"Руны","runes"},{"Украшения","shop"}}
for i,v in ipairs(modes)do button(nav,v[1],UDim2.new(.2,-4,1,-6),UDim2.new((i-1)*.2,2,0,3),function()show(v[2])end)end
render=function()
 if not state then return end
 local q=C.Missions[state.mission+1];local realm=({island="Остров",cave="Пещеры",guardian="Мир хранителя"})[state.realm] or state.realm
 status.Text=realm.."\nОпыт: "..state.xp.."\nГолод "..state.hunger.."%  •  Вода "..state.thirst.."%"
 goalText.Text=q and ("Задание "..(state.mission+1).."/"..#C.Missions.."\n"..q.name.."\n"..(q.realm and ({cave="Пещеры",guardian="Мир хранителя"})[q.realm] or "Остров")) or "Экспедиция завершена!"
 for i,b in ipairs(hotButtons)do local k=hot[i];b.Text=i.." • "..(C.Names[k] or k or "—").."\n×"..(state.inv[k] or 0);b.TextSize=10;b.BackgroundColor3=i==chosen and Color3.fromRGB(123,107,64) or Color3.fromRGB(49,70,66)end
 if not panel.Visible then return end
 for _,x in ipairs(list:GetChildren())do if x~=layout then x:Destroy()end end
 title.Text=({inv="Рюкзак • выбери слот",craft="Крафт",quest="Журнал экспедиции",runes="Руны острова",shop="Необязательные украшения"})[mode] or ""
 if mode=="inv" then local keys={};for k,n in pairs(state.inv)do if n>0 then table.insert(keys,k)end end;table.sort(keys);for _,k in ipairs(keys)do row((C.Names[k] or k).." ×"..state.inv[k],function()hot[chosen]=k;render()end,"В слот "..chosen)end
 elseif mode=="craft" then local keys={};for k in pairs(C.Recipes)do table.insert(keys,k)end;table.sort(keys);for _,k in ipairs(keys)do local r=C.Recipes[k];row((C.Names[k] or k).."\n"..costs(r.cost)..(r.station and " • "..(C.Names[r.station] or r.station) or ""),function()act("craft",k)end,"Создать")end
 elseif mode=="quest" then if q then row(q.chapter or "Экспедиция");row(q.name.."\n"..q.description);row("Материалы: "..costs(q.cost));if q.puzzle then local cols={ "Синий","Зелёный","Золотой" };local a={};for _,n in ipairs(q.puzzle)do table.insert(a,cols[n+1])end;row(table.concat(a," → ").." • "..state.step.."/"..#a)end;if q.evidence then for i,n in ipairs(q.evidence)do row((state.evidence[tostring(i)] and "✓ " or "○ ")..n)end end end;for i=state.mission,math.max(1,state.mission-8),-1 do local m=C.Missions[i];row(m.name.."\n"..(m.record or ""))end
 elseif mode=="runes" then for k,d in pairs(C.Runes)do local rank=state.runes[k] or 0;row(d.name.." • "..rank.."/3\n"..(rank<3 and d.cost[rank+1].." XP" or "Максимум"),rank<3 and function()act("rune",k)end or nil,"Улучшить")end
 elseif mode=="shop" then row("Все задания и миры бесплатны. Только внешний вид, без игровых преимуществ.");for k,d in pairs(C.Passes)do row(d.name..(d.id==0 and " • пока недоступно" or ""),d.id>0 and function()act("pass",k)end or nil,"Посмотреть")end end
end
remote.OnClientEvent:Connect(function(kind,payload)if kind=="state" then state=payload;render()elseif kind=="notice" then toast.Text=payload;local txt=payload;task.delay(5,function()if toast.Text==txt then toast.Text=""end end)end end)
UIS.InputBegan:Connect(function(input,processed)if processed then return end;local n=input.KeyCode.Value-Enum.KeyCode.One.Value+1;if n>=1 and n<=9 then chosen=n;render()elseif input.KeyCode==Enum.KeyCode.X then use(hot[chosen])elseif input.KeyCode==Enum.KeyCode.C then show("inv")elseif input.KeyCode==Enum.KeyCode.L then show("quest")end end)
task.spawn(function()while not state do act("sync","");task.wait(2)end end)
Run.RenderStepped:Connect(function()if not state then return end;local q=C.Missions[state.mission+1];local rt=player.Character and player.Character:FindFirstChild("HumanoidRootPart");if q and rt and (q.realm or "island")==state.realm then local x=({island=0,cave=1800,guardian=2600})[state.realm]+q.x*.5;local delta=Vector3.new(x,rt.Position.Y,q.z*.5)-rt.Position;goalText.Text="Задание "..(state.mission+1).."/"..#C.Missions.."\n"..q.name.." • "..math.floor(delta.Magnitude).." м\nКоординаты: "..math.floor(x)..", "..math.floor(q.z*.5)end end)
