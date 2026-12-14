'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { EventEmitter } = require('events');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg'
};

function createNativeStaticHandler({ routes = [], staticMounts = [] } = {}) {
  const normalizedMounts = staticMounts.map((m) => ({
    prefix: m.prefix || '/',
    root: path.resolve(m.dir)
  }));

  return function handleRequest(req, res) {
    const method = (req.method || 'GET').toUpperCase();
    let pathname = '/';
    try {
      const parsed = new URL(req.url || '/', 'http://localhost');
      pathname = decodeURIComponent(parsed.pathname);
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad Request');
      return;
    }

    // 1. Custom exact routes (supports GET, POST, etc.)
    for (const route of routes) {
      const routeMethod = (route.method || 'GET').toUpperCase();
      if (route.path === pathname && (routeMethod === method || (routeMethod === 'GET' && method === 'HEAD'))) {
        route.handler(req, res);
        return;
      }
    }

    if (method !== 'GET' && method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }

    // 2. Mounted static directories (specific prefixes first, '/' last)
    for (const mount of normalizedMounts) {
      let relPath = null;
      if (mount.prefix === '/') {
        relPath = pathname.replace(/^\/+/, '');
      } else if (pathname === mount.prefix || pathname.startsWith(mount.prefix + '/')) {
        relPath = pathname.slice(mount.prefix.length).replace(/^\/+/, '');
      }
      if (relPath === null) continue;

      if (!relPath && mount.prefix === '/') {
        relPath = 'index.html';
      }

      if (relPath.endsWith('.test.js')) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }

      const candidate = path.resolve(mount.root, relPath);
      // Strict path-traversal protection
      if (candidate !== mount.root && !candidate.startsWith(mount.root + path.sep)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
      }

      try {
        const stat = fs.statSync(candidate);
        let filePath = candidate;
        if (stat.isDirectory()) {
          const indexFile = path.join(candidate, 'index.html');
          if (!fs.existsSync(indexFile)) continue;
          filePath = indexFile;
        }
        const ext = path.extname(filePath).toLowerCase();
        const contentType = MIME_TYPES[ext] || 'application/octet-stream';
        const fileStat = filePath === candidate ? stat : fs.statSync(filePath);
        res.writeHead(200, {
          'Content-Type': contentType,
          'Content-Length': fileStat.size
        });
        if (method === 'HEAD') {
          res.end();
        } else {
          const stream = fs.createReadStream(filePath);
          stream.on('error', () => {
            if (!res.headersSent) res.writeHead(500);
            res.end();
          });
          stream.pipe(res);
        }
        return;
      } catch {
        // Not found in this mount; try next mount
      }
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
  };
}

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const WS_CONNECTING = 0;
const WS_OPEN = 1;
const WS_CLOSING = 2;
const WS_CLOSED = 3;

function encodeWsFrame(opcode, payloadBuf) {
  const payload = Buffer.isBuffer(payloadBuf) ? payloadBuf : Buffer.from(String(payloadBuf || ''), 'utf8');
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.allocUnsafe(2);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.allocUnsafe(4);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

class NativeWebSocket extends EventEmitter {
  constructor(socket) {
    super();
    this._socket = socket;
    this.readyState = WS_OPEN;
    this._buffer = Buffer.alloc(0);
    this._fragments = [];
    this._fragmentOpcode = 0;

    socket.on('data', (chunk) => this._onData(chunk));
    socket.on('close', () => this._markClosed());
    socket.on('end', () => this._markClosed());
    socket.on('error', (err) => {
      if (this.listenerCount('error') > 0) this.emit('error', err);
      this._markClosed();
    });
  }

  _markClosed() {
    if (this.readyState === WS_CLOSED) return;
    this.readyState = WS_CLOSED;
    this._buffer = Buffer.alloc(0);
    this._fragments = [];
    this.emit('close');
  }

  send(data) {
    if (this.readyState !== WS_OPEN || this._socket.destroyed) return;
    const isBuf = Buffer.isBuffer(data);
    const frame = encodeWsFrame(isBuf ? 0x2 : 0x1, isBuf ? data : Buffer.from(String(data), 'utf8'));
    try {
      this._socket.write(frame);
    } catch {
      this._markClosed();
    }
  }

  close(code = 1000) {
    if (this.readyState === WS_CLOSED || this.readyState === WS_CLOSING) return;
    this.readyState = WS_CLOSING;
    const payload = Buffer.allocUnsafe(2);
    payload.writeUInt16BE(code, 0);
    try {
      if (!this._socket.destroyed) {
        this._socket.write(encodeWsFrame(0x8, payload));
        this._socket.end();
      }
    } catch {
      // ignore socket shutdown race
    }
    this._markClosed();
  }

  _onData(chunk) {
    if (this.readyState !== WS_OPEN) return;
    this._buffer = this._buffer.length ? Buffer.concat([this._buffer, chunk]) : chunk;

    // Guard against abusive multi-MB unframed payloads
    if (this._buffer.length > 4 * 1024 * 1024) {
      this.close(1009);
      return;
    }

    while (this._buffer.length >= 2) {
      const b0 = this._buffer[0];
      const b1 = this._buffer[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (this._buffer.length < 4) return;
        payloadLen = this._buffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (this._buffer.length < 10) return;
        const bigLen = this._buffer.readBigUInt64BE(2);
        if (bigLen > BigInt(4 * 1024 * 1024)) {
          this.close(1009);
          return;
        }
        payloadLen = Number(bigLen);
        offset = 10;
      }

      const maskBytes = masked ? 4 : 0;
      const frameLen = offset + maskBytes + payloadLen;
      if (this._buffer.length < frameLen) return;

      let payload = Buffer.allocUnsafe(payloadLen);
      if (masked) {
        const maskKey = this._buffer.subarray(offset, offset + 4);
        const dataStart = offset + 4;
        for (let i = 0; i < payloadLen; i++) {
          payload[i] = this._buffer[dataStart + i] ^ maskKey[i & 3];
        }
      } else {
        this._buffer.copy(payload, 0, offset, frameLen);
      }

      this._buffer = this._buffer.subarray(frameLen);

      if (opcode === 0x8) {
        // Close frame
        try {
          if (!this._socket.destroyed) {
            this._socket.write(encodeWsFrame(0x8, Buffer.alloc(0)));
            this._socket.end();
          }
        } catch {}
        this._markClosed();
        return;
      }
      if (opcode === 0x9) {
        // Ping -> Pong
        try {
          if (!this._socket.destroyed) this._socket.write(encodeWsFrame(0xA, payload));
        } catch {}
        continue;
      }
      if (opcode === 0xA) {
        // Pong
        continue;
      }

      if (opcode === 0x1 || opcode === 0x2) {
        if (fin) {
          this.emit('message', payload);
        } else {
          this._fragmentOpcode = opcode;
          this._fragments = [payload];
        }
      } else if (opcode === 0x0) {
        if (this._fragments.length > 0) {
          this._fragments.push(payload);
          if (fin) {
            const full = Buffer.concat(this._fragments);
            this._fragments = [];
            this._fragmentOpcode = 0;
            this.emit('message', full);
          }
        }
      }
    }
  }
}

class NativeWebSocketServer extends EventEmitter {
  constructor({ server }) {
    super();
    this.clients = new Set();
    server.on('upgrade', (req, socket, head) => {
      const upgradeHeader = String(req.headers.upgrade || '').toLowerCase();
      const wsKey = req.headers['sec-websocket-key'];
      if (upgradeHeader !== 'websocket' || !wsKey) {
        socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
        socket.destroy();
        return;
      }

      const accept = crypto
        .createHash('sha1')
        .update(String(wsKey).trim() + WS_GUID)
        .digest('base64');

      const responseHeaders = [
        'HTTP/1.1 101 Switching Protocols',
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Accept: ${accept}`,
        '\r\n'
      ].join('\r\n');

      socket.write(responseHeaders);
      if (typeof socket.setNoDelay === 'function') socket.setNoDelay(true);

      const ws = new NativeWebSocket(socket);
      this.clients.add(ws);
      ws.on('close', () => this.clients.delete(ws));
      this.emit('connection', ws, req);

      if (head && head.length > 0) {
        ws._onData(head);
      }
    });
  }
}

const NativeWebSocketShim = {
  CONNECTING: WS_CONNECTING,
  OPEN: WS_OPEN,
  CLOSING: WS_CLOSING,
  CLOSED: WS_CLOSED,
  Server: NativeWebSocketServer
};

module.exports = {
  createNativeStaticHandler,
  NativeWebSocketShim,
  encodeWsFrame
};
