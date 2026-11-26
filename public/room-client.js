// Client temps réel du jeu : se connecte au serveur en WebSocket (/ws)
// et expose la même interface que la page attend (join, presence, onPeers, onConnection, leave).
// Reconnexion automatique : la page garde le même identifiant, le serveur lui rend sa place.

function createRoomClient() {
  const wsUrl = (location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/ws";
  const me = (Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)).replace(/[^a-z0-9]/g, "").slice(0, 20).padEnd(10, "0");

  let ws = null;
  let roomName = null;
  let presence = {};
  let peers = Object.freeze([]);
  let peerHandlers = [];
  let connHandlers = [];
  let connected = false;
  let retries = 0;
  let pendingJoin = null;
  let reconnectTimer = null;

  const toPeer = (p) => Object.freeze({
    peer: p.peer,
    presence: Object.freeze(p.presence && typeof p.presence === "object" ? p.presence : {}),
    sameTab: p.peer === me,
    isMe: p.peer === me,
    kind: "viewer",
    by: null,
    guest: false,
    updatedAt: Date.now(),
  });

  function setConnected(c) {
    if (connected === c) return;
    connected = c;
    connHandlers.forEach((h) => { try { h(c); } catch (e) { console.error(e); } });
  }

  function emitPeers() {
    const change = { peers, joined: [], left: [], updated: [] };
    peerHandlers.forEach((h) => { try { h(change); } catch (e) { console.error(e); } });
  }

  function sendRaw(msg) {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg));
  }

  function connect() {
    clearTimeout(reconnectTimer);
    ws = new WebSocket(wsUrl);
    ws.onopen = () => {
      retries = 0;
      if (roomName) sendRaw({ t: "join", room: roomName, peer: me, presence });
    };
    ws.onmessage = (e) => {
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === "joined") {
        setConnected(true);
        if (pendingJoin) { pendingJoin.resolve(); pendingJoin = null; }
      } else if (m.t === "peers" && Array.isArray(m.peers)) {
        peers = Object.freeze(m.peers.map(toPeer));
        emitPeers();
      } else if (m.t === "error") {
        if (pendingJoin) {
          pendingJoin.reject({ code: m.code || "upstream_error", message: m.message || "" });
          pendingJoin = null;
          stop();
        }
      }
    };
    ws.onclose = () => {
      setConnected(false);
      if (roomName) {
        const delay = Math.min(10000, 500 * 2 ** retries++);
        reconnectTimer = setTimeout(connect, delay);
      }
    };
  }

  function stop() {
    roomName = null;
    clearTimeout(reconnectTimer);
    if (ws) { try { sendRaw({ t: "leave" }); ws.close(); } catch {} }
    ws = null;
    peers = Object.freeze([]);
    setConnected(false);
  }

  const room = {
    get name() { return roomName; },
    presence(patch) {
      const next = { ...presence, ...patch };
      for (const k of Object.keys(next)) if (next[k] === null) delete next[k];
      const text = JSON.stringify(next);
      if (new Blob([text]).size > 4096) return Promise.reject({ code: "invalid_argument", message: "Présence trop grande (4 Ko max)." });
      presence = JSON.parse(text);
      sendRaw({ t: "presence", presence });
      return Promise.resolve();
    },
    peers: () => peers,
    onPeers(handler) {
      peerHandlers.push(handler);
      setTimeout(() => handler({ peers, joined: [], left: [], updated: [] }), 0);
      return () => { peerHandlers = peerHandlers.filter((h) => h !== handler); };
    },
    connected: () => connected,
    onConnection(handler) {
      connHandlers.push(handler);
      setTimeout(() => handler(connected), 0);
      return () => { connHandlers = connHandlers.filter((h) => h !== handler); };
    },
    leave() {
      peerHandlers = [];
      connHandlers = [];
      presence = {};
      stop();
      return Promise.resolve();
    },
  };

  return {
    join(name) {
      return new Promise((resolve, reject) => {
        if (!/^[a-z0-9][a-z0-9_.-]{0,47}$/.test(name)) return reject({ code: "invalid_argument", message: "Nom de partie invalide." });
        if (roomName && roomName !== name) room.leave();
        roomName = name;
        presence = {};
        const timer = setTimeout(() => {
          if (pendingJoin) { pendingJoin = null; stop(); reject({ code: "upstream_error", message: "Le serveur ne répond pas." }); }
        }, 15000);
        pendingJoin = {
          resolve: () => { clearTimeout(timer); resolve(room); },
          reject: (e) => { clearTimeout(timer); reject(e); },
        };
        if (ws && ws.readyState === 1) sendRaw({ t: "join", room: name, peer: me, presence });
        else if (!ws || ws.readyState > 1) connect();
      });
    },
  };
}
