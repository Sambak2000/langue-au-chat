// Test rapide du serveur : démarre-le, connecte deux clients et vérifie le relais de présence.
// Lancer avec : npm test   (Node 22 ou plus, qui a WebSocket intégré)
const { spawn } = require("child_process");
const path = require("path");
const assert = require("assert");

const PORT = 3999;
const srv = spawn(process.execPath, [path.join(__dirname, "..", "server.js")], { env: { ...process.env, PORT } });

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function client(peer) {
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`);
  const inbox = [];
  ws.onmessage = (e) => inbox.push(JSON.parse(e.data));
  return new Promise((resolve) => { ws.onopen = () => resolve({ ws, inbox, peer }); });
}

(async () => {
  try {
    await wait(400);
    const res = await fetch(`http://localhost:${PORT}/healthz`);
    assert.strictEqual(await res.text(), "ok");
    const page = await fetch(`http://localhost:${PORT}/`);
    assert.ok((await page.text()).includes("Langue au chat"));

    const a = await client("aaaaaaaaaa"), b = await client("bbbbbbbbbb");
    a.ws.send(JSON.stringify({ t: "join", room: "lac-test", peer: a.peer, presence: { nick: "Samba" } }));
    await wait(100);
    b.ws.send(JSON.stringify({ t: "join", room: "lac-test", peer: b.peer, presence: { nick: "Awa" } }));
    await wait(100);
    a.ws.send(JSON.stringify({ t: "presence", presence: { nick: "Samba", host: true } }));
    await wait(150);

    const last = b.inbox.filter((m) => m.t === "peers").pop();
    assert.strictEqual(last.peers.length, 2);
    assert.strictEqual(last.peers.find((p) => p.peer === a.peer).presence.host, true);

    const bad = await client("cccccccccc");
    bad.ws.send(JSON.stringify({ t: "join", room: "Pas valide!", peer: bad.peer }));
    await wait(100);
    assert.strictEqual(bad.inbox[0].code, "invalid_argument");

    b.ws.close();
    await wait(200);
    const afterLeave = a.inbox.filter((m) => m.t === "peers").pop();
    assert.strictEqual(afterLeave.peers.length, 1);

    // L'arbitre du serveur : création, lancement, une lettre jouée.
    const h = await client("hhhhhhhhhh"), j = await client("jjjjjjjjjj");
    h.ws.send(JSON.stringify({ t: "join", room: "lac-jeu", peer: h.peer, presence: { nick: "Samba", create: true, cfg: { pen: 5 } } }));
    await wait(100);
    j.ws.send(JSON.stringify({ t: "join", room: "lac-jeu", peer: j.peer, presence: { nick: "Awa" } }));
    await wait(100);
    const state = () => h.inbox.filter((m) => m.t === "peers").pop().peers.find((p) => p.peer === "arbitre").presence.st;
    assert.strictEqual(state().ph, "lobby");
    assert.strictEqual(state().pen, 5);
    assert.strictEqual(state().pl.length, 2);
    h.ws.send(JSON.stringify({ t: "presence", presence: { nick: "Samba", create: true, act: { n: 1, t: "s", ph: "lobby" } } }));
    await wait(100);
    assert.strictEqual(state().ph, "play");
    h.ws.send(JSON.stringify({ t: "presence", presence: { nick: "Samba", create: true, act: { n: 2, t: "l", v: "M", ph: "play", wl: 0 } } }));
    await wait(100);
    assert.strictEqual(state().w, "M");
    h.ws.close(); // l'hôte part : la partie continue et Awa devient hôte
    await wait(150);
    const st = j.inbox.filter((m) => m.t === "peers").pop().peers.find((p) => p.peer === "arbitre").presence.st;
    assert.strictEqual(st.admin, j.peer);
    assert.strictEqual(st.ph, "play");

    console.log("OK : le serveur sert la page, relaie la présence et arbitre les parties.");
    process.exitCode = 0;
  } catch (e) {
    console.error("ÉCHEC :", e);
    process.exitCode = 1;
  } finally {
    srv.kill();
    setTimeout(() => process.exit(), 100);
  }
})();
