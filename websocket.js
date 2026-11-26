// Serveur WebSocket minimal (RFC 6455), sans dépendance externe.
// Gère : poignée de main, trames texte, fragmentation, ping/pong, fermeture.
// Limité aux besoins du jeu : petits messages texte JSON.

const crypto = require("crypto");
const { EventEmitter } = require("events");

const GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

class WebSocketConnection extends EventEmitter {
  constructor(socket, maxPayload) {
    super();
    this.socket = socket;
    this.maxPayload = maxPayload;
    this.readyState = 1; // 1 = ouvert, 2 = en fermeture, 3 = fermé
    this.buffer = Buffer.alloc(0);
    this.fragments = [];
    this.fragmentsSize = 0;

    socket.setNoDelay(true);
    socket.on("data", (chunk) => this._onData(chunk));
    socket.on("close", () => this._finish());
    socket.on("error", () => this._finish());
  }

  send(text) {
    if (this.readyState !== 1) return;
    this._sendFrame(0x1, Buffer.from(text, "utf8"));
  }

  ping() {
    if (this.readyState === 1) this._sendFrame(0x9, Buffer.alloc(0));
  }

  close(code = 1000) {
    if (this.readyState !== 1) return;
    this.readyState = 2;
    const payload = Buffer.alloc(2);
    payload.writeUInt16BE(code, 0);
    this._sendFrame(0x8, payload);
    // Laisse au client le temps de répondre, puis coupe.
    setTimeout(() => this.socket.destroy(), 1000).unref();
  }

  terminate() {
    this.socket.destroy();
    this._finish();
  }

  _finish() {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.emit("close");
  }

  _sendFrame(opcode, payload) {
    const len = payload.length;
    let header;
    if (len < 126) {
      header = Buffer.from([0x80 | opcode, len]);
    } else if (len < 65536) {
      header = Buffer.alloc(4);
      header[0] = 0x80 | opcode; header[1] = 126; header.writeUInt16BE(len, 2);
    } else {
      header = Buffer.alloc(10);
      header[0] = 0x80 | opcode; header[1] = 127; header.writeBigUInt64BE(BigInt(len), 2);
    }
    try { this.socket.write(Buffer.concat([header, payload])); } catch { this.terminate(); }
  }

  _protocolError(code) {
    this.close(code);
  }

  _onData(chunk) {
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;
    while (this.readyState !== 3) {
      const b = this.buffer;
      if (b.length < 2) return;
      const fin = (b[0] & 0x80) !== 0;
      const opcode = b[0] & 0x0f;
      const masked = (b[1] & 0x80) !== 0;
      let len = b[1] & 0x7f;
      let offset = 2;
      if (len === 126) {
        if (b.length < 4) return;
        len = b.readUInt16BE(2); offset = 4;
      } else if (len === 127) {
        if (b.length < 10) return;
        const big = b.readBigUInt64BE(2);
        if (big > BigInt(this.maxPayload)) return this._protocolError(1009);
        len = Number(big); offset = 10;
      }
      if (!masked) return this._protocolError(1002); // un client doit toujours masquer
      if (len > this.maxPayload) return this._protocolError(1009);
      if (b.length < offset + 4 + len) return;

      const mask = b.subarray(offset, offset + 4);
      const payload = Buffer.from(b.subarray(offset + 4, offset + 4 + len));
      for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
      this.buffer = b.subarray(offset + 4 + len);

      if (opcode === 0x8) { // fermeture
        if (this.readyState === 1) { this.readyState = 2; this._sendFrame(0x8, payload.subarray(0, 2)); }
        this.socket.end();
        this._finish();
        return;
      }
      if (opcode === 0x9) { this._sendFrame(0xA, payload); continue; } // ping -> pong
      if (opcode === 0xA) { this.emit("pong"); continue; }

      if (opcode === 0x1 || opcode === 0x2 || opcode === 0x0) {
        if (opcode !== 0x0) { this.fragments = []; this.fragmentsSize = 0; this.isText = opcode === 0x1; }
        this.fragments.push(payload);
        this.fragmentsSize += payload.length;
        if (this.fragmentsSize > this.maxPayload) return this._protocolError(1009);
        if (fin) {
          const data = Buffer.concat(this.fragments);
          this.fragments = []; this.fragmentsSize = 0;
          if (this.isText) this.emit("message", data.toString("utf8"));
        }
        continue;
      }
      return this._protocolError(1002);
    }
  }
}

// Attache un serveur WebSocket à un serveur HTTP Node, sur un chemin donné.
function attachWebSocketServer(httpServer, { path, maxPayload = 8 * 1024 }) {
  const wss = new EventEmitter();
  wss.clients = new Set();

  httpServer.on("upgrade", (req, socket) => {
    const url = new URL(req.url, "http://localhost");
    const key = req.headers["sec-websocket-key"];
    if (url.pathname !== path || !key || (req.headers.upgrade || "").toLowerCase() !== "websocket") {
      socket.write("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n");
      return socket.destroy();
    }
    const accept = crypto.createHash("sha1").update(key + GUID).digest("base64");
    socket.write(
      "HTTP/1.1 101 Switching Protocols\r\n" +
      "Upgrade: websocket\r\n" +
      "Connection: Upgrade\r\n" +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
    );
    const ws = new WebSocketConnection(socket, maxPayload);
    wss.clients.add(ws);
    ws.on("close", () => wss.clients.delete(ws));
    wss.emit("connection", ws, req);
  });

  return wss;
}

module.exports = { attachWebSocketServer };
