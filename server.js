// Serveur du jeu « Langue au chat »
// - sert la page du jeu (dossier public/)
// - relaie en temps réel la « présence » des joueurs de chaque partie via WebSocket (/ws)
//
// - arbitre les parties en ligne (game.js) : les joueurs publient leurs coups dans leur
//   présence, le serveur applique les règles et publie l'état de la partie.
//   La partie continue donc même si celui qui l'a créée quitte son écran.

const http = require("http");
const fs = require("fs");
const path = require("path");
const { attachWebSocketServer } = require("./websocket");
const { createGame, processGame, checkTimeout, pauseTimer } = require("./game");

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, "public");

const MAX_ROOMS = 500;            // parties ouvertes en même temps
const MAX_PEERS_PER_ROOM = 16;    // personnes par partie (8 joueurs + spectateurs)
const MAX_PRESENCE_BYTES = 4096;  // taille max de l'état publié par une personne
const GAME_TTL_MS = 30 * 60 * 1000; // une partie sans personne est supprimée après 30 min
const ARBITER = "arbitre";        // identifiant du serveur dans la liste des personnes
const ROOM_RE = /^[a-z0-9][a-z0-9_.-]{0,47}$/;
const PEER_RE = /^[a-z0-9]{8,32}$/;

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".json": "application/json",
};

/* ---------- Fichiers statiques ---------- */
const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");

  if (url.pathname === "/healthz") {
    res.writeHead(200, { "content-type": "text/plain" });
    return res.end("ok");
  }

  const rel = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403);
    return res.end();
  }

  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      return res.end("Page introuvable");
    }
    res.writeHead(200, {
      "content-type": TYPES[path.extname(file)] || "application/octet-stream",
      "cache-control": "no-cache",
      "x-content-type-options": "nosniff",
    });
    res.end(data);
  });
});

/* ---------- Salles temps réel ---------- */
// rooms : nom de la partie -> Map(peer -> { ws, presence })
const rooms = new Map();
// games : nom de la partie -> état de l'arbitre (voir game.js)
const games = new Map();
const wss = attachWebSocketServer(server, { path: "/ws", maxPayload: 8 * 1024 });

const send = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };

function isValidPresence(p) {
  if (!p || typeof p !== "object" || Array.isArray(p)) return false;
  try { return Buffer.byteLength(JSON.stringify(p)) <= MAX_PRESENCE_BYTES; } catch { return false; }
}

// Programme la fin du chrono de la partie.
function scheduleTimeout(name, game) {
  clearTimeout(game.timer);
  if (!game.G.dl) return;
  game.timer = setTimeout(() => {
    if (rooms.has(name) && checkTimeout(game)) broadcast(name);
  }, Math.max(0, game.G.dl - Date.now()) + 20);
}

// Crée la partie quand son créateur arrive, puis applique les coups reçus.
function runArbiter(name) {
  const room = rooms.get(name);
  if (!room) return;
  const peers = [...room].map(([peer, c]) => ({ peer, presence: c.presence }));
  let game = games.get(name);
  if (!game) {
    const creator = peers.find((p) => p.presence && p.presence.create === true);
    if (!creator || games.size >= MAX_ROOMS) return;
    game = createGame(creator.peer, creator.presence.cfg);
    games.set(name, game);
  }
  game.emptySince = null;
  processGame(game, peers);
}

function broadcast(name) {
  const room = rooms.get(name);
  if (!room) return;
  runArbiter(name);
  const peers = [...room].map(([peer, c]) => ({ peer, presence: c.presence }));
  const game = games.get(name);
  if (game) {
    scheduleTimeout(name, game);
    game.G.sn = Date.now(); // heure du serveur : les téléphones s'en servent pour afficher le chrono
    peers.push({ peer: ARBITER, presence: { host: true, st: game.G } });
  }
  const msg = JSON.stringify({ t: "peers", peers });
  for (const c of room.values()) if (c.ws.readyState === 1) c.ws.send(msg);
}

function leaveRoom(ws) {
  if (!ws.room) return;
  const room = rooms.get(ws.room);
  const name = ws.room;
  ws.room = null;
  if (room && room.get(ws.peer)?.ws === ws) {
    room.delete(ws.peer);
    if (room.size === 0) {
      rooms.delete(name);
      const game = games.get(name);
      if (game) { game.emptySince = Date.now(); clearTimeout(game.timer); pauseTimer(game); }
    } else broadcast(name);
  }
}

wss.on("connection", (ws) => {
  ws.alive = true;
  ws.tokens = 40; // limite simple : environ 20 messages par seconde
  ws.on("pong", () => { ws.alive = true; });

  ws.on("message", (raw) => {
    if (--ws.tokens < 0) return;
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== "object") return;

    if (m.t === "join") {
      if (typeof m.room !== "string" || !ROOM_RE.test(m.room) || typeof m.peer !== "string" || !PEER_RE.test(m.peer)) {
        return send(ws, { t: "error", code: "invalid_argument", message: "Nom de partie ou identifiant invalide." });
      }
      leaveRoom(ws);
      let room = rooms.get(m.room);
      if (!room) {
        if (rooms.size >= MAX_ROOMS) return send(ws, { t: "error", code: "limit_reached", message: "Trop de parties ouvertes." });
        room = new Map();
        rooms.set(m.room, room);
      }
      const old = room.get(m.peer);
      if (!old && room.size >= MAX_PEERS_PER_ROOM) {
        if (room.size === 0) rooms.delete(m.room);
        return send(ws, { t: "error", code: "limit_reached", message: "La partie est complète." });
      }
      if (old && old.ws !== ws) { old.ws.room = null; old.ws.close(); } // même page reconnectée
      room.set(m.peer, { ws, presence: isValidPresence(m.presence) ? m.presence : {} });
      ws.room = m.room;
      ws.peer = m.peer;
      send(ws, { t: "joined", peer: m.peer });
      broadcast(m.room);
    } else if (m.t === "presence") {
      if (!ws.room || !isValidPresence(m.presence)) return;
      const c = rooms.get(ws.room)?.get(ws.peer);
      if (c && c.ws === ws) { c.presence = m.presence; broadcast(ws.room); }
    } else if (m.t === "leave") {
      leaveRoom(ws);
    }
  });

  ws.on("close", () => leaveRoom(ws));
});

// Recharge la limite de messages et coupe les connexions mortes.
setInterval(() => { for (const ws of wss.clients) ws.tokens = Math.min(40, ws.tokens + 20); }, 1000).unref();
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false;
    ws.ping();
  }
}, 25000).unref();

// Supprime les parties restées vides trop longtemps.
setInterval(() => {
  const now = Date.now();
  for (const [name, game] of games) {
    if (!rooms.has(name) && game.emptySince && now - game.emptySince > GAME_TTL_MS) { clearTimeout(game.timer); games.delete(name); }
  }
}, 60 * 1000).unref();

server.listen(PORT, () => console.log(`Langue au chat : http://localhost:${PORT}`));
