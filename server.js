const http = require("http");
const fs = require("fs");
const path = require("path");
const WebSocket = require("ws");

const PORT = process.env.PORT || 3000;
const MAX_PLAYERS = 4;

const server = http.createServer((req, res) => {
let filePath = req.url === "/"
? path.join(__dirname, "public", "index.html")
: path.join(__dirname, "public", req.url);

if (!filePath.startsWith(path.join(__dirname, "public"))) {
res.writeHead(403);
return res.end("Forbidden");
}

fs.readFile(filePath, (err, data) => {
if (err) {
res.writeHead(404);
return res.end("Not found");
}

res.writeHead(200, {
  "Content-Type": filePath.endsWith(".html")
    ? "text/html"
    : "application/octet-stream"
});
res.end(data);
});
});

const wss = new WebSocket.Server({ server });
const players = new Map();

function broadcast(data, except) {
const message = JSON.stringify(data);
for (const [id, socket] of players) {
if (socket !== except && socket.readyState === WebSocket.OPEN) {
socket.send(message);
}
}
}

wss.on("connection", (socket) => {
if (players.size >= MAX_PLAYERS) {
socket.send(JSON.stringify({ type: "full" }));
socket.close();
return;
}

const id = Math.random().toString(36).slice(2, 10);

const player = {
id,
x: Math.random() * 4 - 2,
z: Math.random() * 4 - 2,
rotation: 0
};

players.set(id, player);

socket.send(JSON.stringify({
type: "welcome",
id,
players: Array.from(players.values())
}));

broadcast({ type: "join", player }, socket);

socket.on("message", (raw) => {
let data;
try {
data = JSON.parse(raw.toString());
} catch {
return;
}

if (data.type !== "move") return;

const current = players.get(id);
if (!current) return;

const x = Number(data.x);
const z = Number(data.z);
const rotation = Number(data.rotation);

if (![x, z, rotation].every(Number.isFinite)) return;

current.x = Math.max(-100, Math.min(100, x));
current.z = Math.max(-100, Math.min(100, z));
current.rotation = rotation;

broadcast({
  type: "move",
  player: current
}, socket);
});

socket.on("close", () => {
players.delete(id);
broadcast({ type: "leave", id });
});
});

server.listen(PORT, "0.0.0.0", () => {
console.log(LOST ISLAND CO-OP server running on port ${PORT});
});
