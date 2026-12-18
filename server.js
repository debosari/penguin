// Penguin World multiplayer server
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const DATA = path.join(__dirname, 'designs.json');
let designs = fs.existsSync(DATA) ? JSON.parse(fs.readFileSync(DATA, 'utf8')) : [];

const server = http.createServer((req, res) => {
  const file = path.join(__dirname, 'public', 'index.html');
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  fs.createReadStream(file).pipe(res);
});

const wss = new WebSocketServer({ server });
const players = new Map();
let nextId = 1;

const pub = p => ({ id: p.id, name: p.name, color: p.color, worn: p.worn, x: p.x, y: p.y, dance: p.dance });
function toRoom(room, msg, except) {
  const s = JSON.stringify(msg);
  for (const [ws, p] of players) if (p.room === room && ws !== except && ws.readyState === 1) ws.send(s);
}
function toAll(msg, except) {
  const s = JSON.stringify(msg);
  for (const ws of players.keys()) if (ws !== except && ws.readyState === 1) ws.send(s);
}
const clean = (t, n) => String(t || '').slice(0, n);
function validItem(it) {
  return it && typeof it.id === 'string' && Array.isArray(it.pix) && it.pix.length === 256 &&
    ['hat', 'face', 'neck', 'body', 'hand', 'feet'].includes(it.slot);
}

wss.on('connection', ws => {
  ws.send(JSON.stringify({ t: 'catalog', items: designs }));
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    let p = players.get(ws);
    if (m.t === 'join' && !p) {
      p = { id: nextId++, name: clean(m.name, 14), color: clean(m.color, 9), worn: m.worn || {}, room: clean(m.room, 20), x: +m.x || 480, y: +m.y || 420, dance: false };
      players.set(ws, p);
      return;
    }
    if (!p) return;
    switch (m.t) {
      case 'goto':
        toRoom(p.room, { t: 'leave', id: p.id }, ws);
        Object.assign(p, { room: clean(m.room, 20), x: +m.x || 480, y: +m.y || 420, dance: false });
        ws.send(JSON.stringify({ t: 'room', players: [...players.values()].filter(o => o.room === p.room && o !== p).map(pub) }));
        toRoom(p.room, { t: 'enter', p: pub(p) }, ws);
        break;
      case 'move': p.x = +m.x; p.y = +m.y; p.dance = false; toRoom(p.room, { t: 'move', id: p.id, x: p.x, y: p.y }, ws); break;
      case 'chat': toRoom(p.room, { t: 'chat', id: p.id, msg: clean(m.msg, 60) }, ws); break;
      case 'dance': p.dance = !!m.on; toRoom(p.room, { t: 'dance', id: p.id, on: p.dance }, ws); break;
      case 'look': p.color = clean(m.color, 9); p.worn = m.worn || {}; toRoom(p.room, { t: 'look', id: p.id, color: p.color, worn: p.worn }, ws); break;
      case 'design':
        if (!validItem(m.item) || designs.length > 5000) break;
        m.item.name = clean(m.item.name, 30);
        designs.push(m.item);
        fs.writeFileSync(DATA, JSON.stringify(designs));
        toAll({ t: 'design', item: m.item }, ws);
        break;
    }
  });
  ws.on('close', () => {
    const p = players.get(ws);
    if (p) toRoom(p.room, { t: 'leave', id: p.id }, ws);
    players.delete(ws);
  });
});

server.listen(PORT, () => console.log(`Penguin World running on http://localhost:${PORT}`));
