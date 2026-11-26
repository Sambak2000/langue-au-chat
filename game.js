// Arbitre des parties en ligne, exécuté par le serveur.
//
// Chaque joueur publie sa « présence » : son pseudo et son dernier coup ({n, t, v, ph, wl}).
// L'arbitre lit les nouveaux coups, applique les règles et publie l'état de la partie.
// Comme l'arbitre tourne sur le serveur, la partie continue même si celui qui l'a créée
// ferme son écran : il redevient simple joueur à son retour.

const { key, buildNames } = require("./public/game-data.js");

const NAMES = { pays: buildNames("pays"), cap: buildNames("cap") };
const MAX_PLAYERS = 8;
const TURN_TIMES = [0, 15, 20, 30, 45, 60];

const minus = (n) => (n < 0 ? "−" + Math.abs(n) : String(n));
const cleanNick = (s) =>
  String(s || "").replace(/[\u0000-\u001f\u007f-\u009f­​-‏‪-‮⁠-⁤﻿]/g, "").trim().slice(0, 16);
const clampInt = (v, min, max, def) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def; };

function readSettings(cfg) {
  cfg = cfg && typeof cfg === "object" ? cfg : {};
  return {
    pen: clampInt(cfg.pen, 1, 100, 10),
    lim: clampInt(cfg.lim, 1, 500, 30),
    th: cfg.th === "cap" ? "cap" : "pays",
    tt: TURN_TIMES.includes(Number(cfg.tt)) ? Number(cfg.tt) : 30, // secondes par tour, 0 = sans chrono
  };
}

// Pays (ou capitales) qui commencent par `prefix`, sans ceux déjà trouvés.
function matches(names, prefix, used, max = 6) {
  const out = new Set();
  for (const [k, n] of names) if (k.startsWith(prefix.toLowerCase()) && !used.includes(n)) out.add(n);
  const arr = [...out].sort((a, b) => a.length - b.length);
  return { list: arr.slice(0, max), total: arr.length };
}

function createGame(adminPeer, cfg) {
  const s = readSettings(cfg);
  return {
    seen: {},          // dernier numéro de coup traité, par personne
    lobbyKey: "",
    emptySince: null,  // pour supprimer les parties abandonnées
    sig: null,         // tour en cours, pour savoir quand relancer le chrono
    G: { ph: "lobby", pl: [], admin: adminPeer, creator: adminPeer, pen: s.pen, lim: s.lim, th: s.th, tt: s.tt,
         dl: null, // fin du chrono (horodatage du serveur, en ms)
         v: 1, cur: 0, w: "", wp: [], ch: null, end: null, used: [] },
  };
}

function nextPlayer(G, i) {
  const n = G.pl.length;
  for (let s = 1; s <= n; s++) { const j = (i + s) % n; if (!G.pl[j].o) return j; }
  return i;
}

function endRound(G, loser, m, c) {
  const p = G.pl[loser];
  p.p -= G.pen;
  if (p.p <= -G.lim) p.o = true;
  const s = `${p.n} perd ${G.pen} points (total ${minus(p.p)}).${p.o ? ` ${p.n} est éliminé·e !` : ""}`;
  const thing = G.th === "pays" ? "pays" : "capitale";
  const mm = matches(NAMES[G.th], G.w, G.used);
  const ex = G.w
    ? (mm.total ? `Il fallait penser à : ${mm.list.join(", ")}${mm.total > mm.list.length ? "…" : ""}` : `Aucun ${thing} ne commence par ${G.w}.`)
    : "";
  G.end = { l: loser, m, s, c, ex };
  G.ph = G.pl.filter((x) => !x.o).length <= 1 ? "over" : "end";
}

function startGame(G) {
  if (G.pl.length < 2) return false;
  G.pl.forEach((x) => { x.p = 0; x.o = false; });
  G.used = [];
  G.ph = "play"; G.cur = 0; G.w = ""; G.wp = []; G.ch = null; G.end = null;
  return true;
}

// Coups réservés à l'hôte de la partie (réglages, lancement, passer le tour d'un absent).
function applyAdminAct(game, a) {
  const G = game.G;
  switch (a.t) {
    case "p": // réglages
      if (G.ph !== "lobby") return false;
      Object.assign(G, readSettings(a.v)); return true;
    case "s": // lancer
      return G.ph === "lobby" && startGame(G);
    case "r": // rejouer avec les mêmes joueurs
      return G.ph === "over" && startGame(G);
    case "o": // retour au salon
      if (G.ph !== "over") return false;
      G.ph = "lobby"; G.w = ""; G.wp = []; G.ch = null; G.end = null; game.lobbyKey = ""; return true;
    case "k": // passer le tour d'un joueur absent
      if (G.ph !== "play" || !G.pl[G.cur] || !G.pl[G.cur].a) return false;
      G.cur = nextPlayer(G, G.cur); return true;
  }
  return false;
}

// Coups des joueurs. `i` = place du joueur dans la partie.
function applyPlayerAct(G, i, a) {
  const P = G.pl, N = NAMES[G.th], v = a.v, thing = G.th === "pays" ? "pays" : "capitale";
  // Coup envoyé alors que la partie était déjà ailleurs (retard réseau, double appui) : ignoré.
  if (a.wl !== undefined && a.wl !== G.w.length) return false;
  switch (a.t) {
    case "l": {
      if (G.ph !== "play" || i !== G.cur || typeof v !== "string" || !/^[A-Z]$/.test(v) || G.w.length >= 40) return false;
      G.w += v; G.wp.push(i);
      const k = G.w.toLowerCase();
      if (N.has(k) && !G.used.includes(N.get(k))) {
        G.used.push(N.get(k));
        endRound(G, i, `${P[i].n} a complété ${N.get(k)} !`, "ko");
      } else G.cur = nextPlayer(G, i);
      return true;
    }
    case "u":
      if (G.ph !== "play" || !G.w || G.wp[G.wp.length - 1] !== i) return false;
      G.w = G.w.slice(0, -1); G.cur = G.wp.pop(); return true;
    case "c": {
      if (G.ph !== "play" || i !== G.cur || !G.w) return false;
      // C'est le joueur qui a posé la dernière lettre qui doit citer un pays.
      const prev = G.wp[G.wp.length - 1];
      G.ch = { d: i, t: prev !== i && P[prev] && !P[prev].o ? prev : nextPlayer(G, i) };
      G.ph = "chal"; return true;
    }
    case "b":
      if (G.ph !== "chal" || i !== G.ch.d) return false;
      G.ph = "play"; G.ch = null; return true;
    case "g": {
      if (G.ph !== "chal" || i !== G.ch.t || typeof v !== "string" || !v.trim()) return false;
      const g = v.trim().slice(0, 60), k = key(g), w = G.w.toLowerCase();
      if (N.has(k) && G.used.includes(N.get(k))) endRound(G, i, `${N.get(k)} a déjà été trouvé dans cette partie : il ne compte plus.`, "ko");
      else if (N.has(k) && k.startsWith(w)) { G.used.push(N.get(k)); endRound(G, G.ch.d, `${P[i].n} a trouvé ${N.get(k)} !`, "ok"); }
      else if (N.has(k)) endRound(G, i, `${N.get(k)} ne commence pas par ${G.w}.`, "ko");
      else endRound(G, i, `« ${g} » n'est pas un ${thing} de la liste.`, "ko");
      return true;
    }
    case "x":
      if (G.ph !== "chal" || i !== G.ch.t) return false;
      endRound(G, i, `${P[i].n} ne trouve pas de ${thing} qui commence par ${G.w}.`, "ko"); return true;
    case "n":
      if (G.ph !== "end") return false;
      G.w = ""; G.wp = []; G.cur = nextPlayer(G, G.end.l); G.ph = "play"; G.end = null; G.ch = null; return true;
  }
  return false;
}

// L'hôte est celui qui a créé la partie. S'il n'est pas là, c'est le premier joueur présent.
function currentAdmin(game, presentIds, lobbyList) {
  const G = game.G;
  if (presentIds.has(G.creator)) return G.creator;
  const list = G.ph === "lobby" ? lobbyList : G.pl;
  const first = list.find((x) => presentIds.has(x.id));
  return first ? first.id : G.creator;
}

/* --- Chrono ---
   Un nouveau tour commence quand change : la phase, le joueur qui doit jouer, le nombre de lettres
   ou le joueur qui doit répondre à une langue au chat. Le chrono repart alors à zéro. */
function turnSignature(G) {
  return `${G.ph}|${G.cur}|${G.w.length}|${G.ch ? G.ch.t : ""}`;
}
function rearmTimer(game) {
  const G = game.G, s = turnSignature(G);
  if (s === game.sig) return false;
  game.sig = s;
  const running = (G.ph === "play" || G.ph === "chal") && G.tt > 0;
  const dl = running ? Date.now() + G.tt * 1000 : null;
  if (dl === G.dl) return false;
  G.dl = dl;
  return true;
}
// Met le chrono en pause (personne dans la partie) ; il repart en entier au retour des joueurs.
function pauseTimer(game) { game.sig = null; game.G.dl = null; }

// Temps écoulé : le joueur qui devait jouer (ou répondre) perd les points de la manche.
function checkTimeout(game) {
  const G = game.G;
  if (!G.dl || Date.now() < G.dl - 50) return false;
  if (G.ph === "play" && G.pl[G.cur]) endRound(G, G.cur, `${G.pl[G.cur].n} n'a pas joué à temps.`, "ko");
  else if (G.ph === "chal" && G.ch && G.pl[G.ch.t]) endRound(G, G.ch.t, `${G.pl[G.ch.t].n} n'a pas répondu à temps.`, "ko");
  else { G.dl = null; return false; }
  rearmTimer(game);
  G.v++;
  return true;
}

// Lit les présences de tout le monde, applique les nouveaux coups. Renvoie true si l'état a changé.
function processGame(game, peers) {
  const G = game.G;
  let changed = false;
  const presentIds = new Set(peers.map((p) => p.peer));

  const lobbyList = peers
    .filter((p) => cleanNick(p.presence && p.presence.nick))
    .map((p) => ({ id: p.peer, n: cleanNick(p.presence.nick) }));

  const admin = currentAdmin(game, presentIds, lobbyList);
  if (G.admin !== admin) { G.admin = admin; changed = true; }

  if (G.ph === "lobby") {
    lobbyList.sort((a, b) => (a.id === G.creator ? -1 : b.id === G.creator ? 1 : 0));
    const list = lobbyList.slice(0, MAX_PLAYERS);
    const k = JSON.stringify(list);
    if (k !== game.lobbyKey) {
      game.lobbyKey = k;
      G.pl = list.map((x) => ({ id: x.id, n: x.n, p: 0, o: false, a: false }));
      changed = true;
    }
  } else {
    // Un joueur qui a rechargé sa page revient avec le même pseudo : il retrouve sa place.
    for (const p of peers) {
      if (G.pl.some((x) => x.id === p.peer)) continue;
      const n = cleanNick(p.presence && p.presence.nick);
      if (!n) continue;
      const seat = G.pl.find((x) => !presentIds.has(x.id) && x.n === n);
      if (seat) {
        if (G.creator === seat.id) G.creator = p.peer;
        seat.id = p.peer;
        const a = p.presence.act;
        game.seen[p.peer] = a && typeof a.n === "number" ? a.n : 0;
        changed = true;
      }
    }
  }

  // Nouveaux coups
  for (const p of peers) {
    const a = p.presence && p.presence.act;
    const n = a && typeof a.n === "number" ? a.n : 0;
    if (!(p.peer in game.seen)) { game.seen[p.peer] = n; continue; } // première fois qu'on le voit
    if (n <= game.seen[p.peer]) continue;
    game.seen[p.peer] = n;
    if (!a || typeof a.t !== "string" || (a.ph !== undefined && a.ph !== G.ph)) continue;
    if ("prsok".includes(a.t) && a.t.length === 1) {
      if (p.peer === G.admin && applyAdminAct(game, a)) changed = true;
      continue;
    }
    const i = G.pl.findIndex((x) => x.id === p.peer);
    if (i >= 0 && applyPlayerAct(G, i, a)) changed = true;
  }

  // Joueurs absents
  if (G.ph !== "lobby") {
    for (const x of G.pl) { const ab = !presentIds.has(x.id); if (x.a !== ab) { x.a = ab; changed = true; } }
  }

  if (rearmTimer(game)) changed = true;
  if (changed) G.v++;
  return changed;
}

module.exports = { createGame, processGame, readSettings, checkTimeout, pauseTimer };
