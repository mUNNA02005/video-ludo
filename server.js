'use strict';
/* Live Ludo — standalone game server.
   One Node.js service: static frontend + WebSocket game/signaling server.
   All state is in memory (free-tier friendly). No database needed. */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');

/* ---------------- Ludo rules (pure logic, exported for tests) ----------------
   Token progress: -1 = base, 0 = start square, 1..49 = main track,
   50 = square before home entry, 51..55 = home column, 56 = finished.
   (Start square sits one step further forward than the classic spot
   at owner's request, so the lap is one square shorter.) */
const FINISH = 56;
const TRACK_LAST = 50;   // last main-track progress, before home column
/* Track direction (fixed 2026-12-27 at owner's request): tokens advance
   via the LEFT side first. Red (top-left base) leaves base onto the left
   arm at [1,6], moves right along the top row of the left arm, then up
   the left column of the top arm [6,5]->[6,0], across the top to the
   right side, down, across the bottom, and back up the left side.
   Absolute track coordinates [x,y] (x=column, y=row, 0..14), index =
   absolute square. Client public/app.js PATH must match this exactly. */
const TRACK = [
  [0,6],[1,6],[2,6],[3,6],[4,6],[5,6],          // 0-5   left arm, top row ->
  [6,5],[6,4],[6,3],[6,2],[6,1],[6,0],          // 6-11  top arm, left column ^
  [7,0],[8,0],                                  // 12-13 across the top ->
  [8,1],[8,2],[8,3],[8,4],[8,5],                // 14-18 top arm, right column v
  [9,6],[10,6],[11,6],[12,6],[13,6],[14,6],     // 19-24 right arm, top row ->
  [14,7],[14,8],                                // 25-26 down the right edge
  [13,8],[12,8],[11,8],[10,8],[9,8],            // 27-31 right arm, bottom row <-
  [8,9],[8,10],[8,11],[8,12],[8,13],[8,14],     // 32-37 bottom arm, right column v
  [7,14],[6,14],                                // 38-39 across the bottom <-
  [6,13],[6,12],[6,11],[6,10],[6,9],            // 40-44 bottom arm, left column ^
  [5,8],[4,8],[3,8],[2,8],[1,8],[0,8],          // 45-50 left arm, bottom row <-
  [0,7]                                         // 51    left edge, red home-entry square
];
/* Start square per colour (one square further forward than the
   classic corner spot, owner's fix). Board layout (owner reference
   2026-12-28): red top-left, green top-right, yellow bottom-right,
   blue bottom-left. Starts: red [1,6]=1, green [8,1]=14,
   yellow [13,8]=27, blue [6,13]=40. Square at progress 50 is just
   before each colour's home column (red [0,7]->[1,7], green
   [7,0]->[7,1], yellow [14,7]->[13,7], blue [7,14]->[7,13]). */
const OFFSETS = [1, 14, 27, 40];
const SAFE = new Set([1, 9, 14, 22, 27, 35, 40, 48]); // starts + star squares
const COLORS = ['red', 'green', 'yellow', 'blue'];

function absPos(colorIdx, progress) {
  if (progress < 0 || progress > TRACK_LAST) return -1;
  return (OFFSETS[colorIdx] + progress) % 52;
}
function legalMoves(tokens, dice) {
  const out = [];
  tokens.forEach((p, i) => {
    if (p === FINISH) return;
    if (p === -1) { if (dice === 6) out.push(i); return; }
    if (p + dice <= FINISH) out.push(i);
  });
  return out;
}
/* Apply a move inside a room-like state. Returns events. */
function applyMove(room, seatIdx, tokenIdx, dice) {
  const seat = room.seats[seatIdx];
  const from = seat.tokens[tokenIdx];
  const to = from === -1 ? 0 : from + dice;
  seat.tokens[tokenIdx] = to;
  const events = { captured: [], finishedToken: to === FINISH, leftBase: from === -1 };
  if (to >= 0 && to <= TRACK_LAST) {
    const abs = absPos(seat.color, to);
    if (!SAFE.has(abs)) {
      room.seats.forEach((other, oi) => {
        if (oi === seatIdx) return;
        other.tokens.forEach((p, ti) => {
          if (p >= 0 && p <= TRACK_LAST && absPos(other.color, p) === abs) {
            other.tokens[ti] = -1;
            events.captured.push({ seat: oi, token: ti });
          }
        });
      });
    }
  }
  events.won = seat.tokens.every(p => p === FINISH);
  events.extraTurn = dice === 6 || events.captured.length > 0 || events.finishedToken;
  return events;
}
function botChoose(room, seatIdx, moves, dice, difficulty) {
  if (!moves.length) return -1;
  if (difficulty === 'easy') return moves[Math.floor(Math.random() * moves.length)];
  let best = moves[0], bestScore = -1e9;
  for (const ti of moves) {
    const seat = room.seats[seatIdx];
    const from = seat.tokens[ti];
    const to = from === -1 ? 0 : from + dice;
    let score = to;                                   // prefer advancing
    if (from === -1) score += 30;                     // leave base
    if (to === FINISH) score += 40;                   // finish a token
    if (to >= 0 && to <= TRACK_LAST) {
      const abs = absPos(seat.color, to);
      if (SAFE.has(abs)) score += 15;                 // land safe
      room.seats.forEach((other, oi) => {             // capture
        if (oi === seatIdx) return;
        other.tokens.forEach(p => {
          if (p >= 0 && p <= TRACK_LAST && absPos(other.color, p) === abs && !SAFE.has(abs)) score += 60;
        });
      });
      if (difficulty === 'hard') {                    // avoid leaving a safe square
        const fromAbs = absPos(seat.color, from);
        if (from >= 0 && SAFE.has(fromAbs)) score -= 10;
        // danger: opponent within 6 behind the landing square
        room.seats.forEach((other, oi) => {
          if (oi === seatIdx) return;
          other.tokens.forEach(p => {
            if (p < 0 || p > TRACK_LAST) return;
            const d = (abs - absPos(other.color, p) + 52) % 52;
            if (d >= 1 && d <= 6 && !SAFE.has(abs)) score -= 12;
          });
        });
      }
    }
    if (difficulty === 'medium') score += Math.random() * 8;
    if (score > bestScore) { bestScore = score; best = ti; }
  }
  return best;
}

/* ---------------- Server state ---------------- */
const rooms = new Map();       // roomId -> room
const invites = new Map();     // code -> roomId (waiting invite rooms)
let queue = [];                // {client, mode, players, entry}
const reports = [];            // in-memory report log
const sessionWins = new Map(); // name -> wins (session leaderboard)
let nextId = 1;

const BOT_NAMES = ['Rahim', 'Karim', 'Sakib', 'Nusrat', 'Tanvir', 'Priya', 'Arif', 'Mitu'];

function send(client, obj) {
  if (client && client.ws && client.ws.readyState === 1) client.ws.send(JSON.stringify(obj));
}
function roomView(room) {
  return {
    id: room.id, code: room.code || null, kind: room.kind || 'public', hostId: room.hostId || null,
    mode: room.mode, players: room.players,
    entry: room.entry, prize: room.prize, status: room.status,
    turn: room.turn, dice: room.dice, phase: room.phase, movable: room.movable,
    winner: room.winner, deadline: room.deadline, lastEvent: room.lastEvent,
    seats: room.seats.map(s => ({
      color: s.color, name: s.name, isBot: !!s.isBot, connected: s.isBot || !!(s.client && s.client.ws.readyState === 1),
      tokens: s.tokens.slice(), isLocal: !!s.isLocal, id: s.client ? s.client.id : (s.isLocal ? 'local' + s.color : 'bot' + s.color)
    }))
  };
}
function broadcast(room, obj) {
  room.seats.forEach(s => { if (s.client) send(s.client, obj); });
}
function broadcastState(room) { broadcast(room, { type: 'state', room: roomView(room) }); }

function makeRoom(opts) {
  const players = opts.players === 2 ? 2 : 4;
  const colorIdx = players === 2 ? [0, 2] : [0, 1, 2, 3];
  const room = {
    id: 'r' + (nextId++), code: opts.code || null, kind: opts.kind || 'public', hostId: opts.hostId || null,
    mode: opts.mode === 'quick' ? 'quick' : 'classic',
    players, entry: [0, 50, 200, 1000].includes(opts.entry) ? opts.entry : 0,
    difficulty: ['easy', 'medium', 'hard'].includes(opts.difficulty) ? opts.difficulty : 'medium',
    status: 'waiting', turn: 0, dice: null, phase: 'roll', movable: [],
    winner: null, deadline: null, lastEvent: null, eventSeq: 0, timer: null, botTimer: null, pendingTimer: null,
    seats: colorIdx.map(c => ({ color: c, name: null, client: null, isBot: false, tokens: [] }))
  };
  room.prize = room.entry * players;
  const tokenCount = room.mode === 'quick' ? 2 : 4;
  room.seats.forEach(s => { s.tokens = Array(tokenCount).fill(-1); });
  rooms.set(room.id, room);
  return room;
}
function seatClient(room, client) {
  const seat = room.seats.find(s => !s.client && !s.isBot);
  if (!seat) return null;
  seat.client = client; seat.name = client.name || 'Player';
  client.roomId = room.id;
  return seat;
}
function fillBots(room) {
  const used = new Set(room.seats.map(s => s.name));
  room.seats.forEach(s => {
    if (!s.client && !s.isBot && !s.isLocal) {
      s.isBot = true;
      const free = BOT_NAMES.filter(n => !used.has(n + ' (Bot)'));
      const pick = free.length ? free[Math.floor(Math.random() * free.length)] : 'Bot' + s.color;
      s.name = pick + ' (Bot)';
      used.add(s.name);
    }
  });
}
function startRoom(room) {
  if (room.status !== 'waiting') return; // never restart a live/finished match
  fillBots(room);
  room.status = 'playing';
  room.turn = Math.floor(Math.random() * room.seats.length);
  room.phase = 'roll'; room.dice = null; room.movable = [];
  room.lastEvent = { kind: 'start', seq: ++room.eventSeq };
  broadcastState(room);
  scheduleTurn(room);
}

function clearTimers(room) {
  if (room.timer) clearTimeout(room.timer);
  if (room.botTimer) clearTimeout(room.botTimer);
  if (room.pendingTimer) clearTimeout(room.pendingTimer);
  room.timer = room.botTimer = room.pendingTimer = null;
}
function scheduleTurn(room) {
  clearTimers(room);
  if (room.status !== 'playing') return;
  room.phase = 'roll'; room.movable = [];
  room.deadline = Date.now() + 20000;
  const seat = room.seats[room.turn];
  room.timer = setTimeout(() => {           // 20s turn timer -> auto move
    if (room.status !== 'playing') return;
    if (room.phase === 'roll') doRoll(room);
    else if (room.phase === 'move' && room.movable.length) {
      doMove(room, room.movable[Math.floor(Math.random() * room.movable.length)]);
    }
  }, 20000);
  if (seat.isBot) {
    room.botTimer = setTimeout(() => {
      if (room.status !== 'playing' || room.seats[room.turn] !== seat) return;
      if (room.phase === 'roll') doRoll(room);
    }, 900 + Math.random() * 700);
  }
  broadcastState(room);
}
function doRoll(room) {
  if (room.status !== 'playing' || room.phase !== 'roll') return;
  room.dice = 1 + Math.floor(Math.random() * 6);
  const seat = room.seats[room.turn];
  room.movable = legalMoves(seat.tokens, room.dice);
  room.lastEvent = { kind: 'roll', seat: room.turn, dice: room.dice, seq: ++room.eventSeq };
  if (!room.movable.length) {
    room.phase = 'wait'; // no re-roll while the turn passes
    broadcastState(room);
    room.pendingTimer = setTimeout(() => { room.pendingTimer = null; if (room.status === 'playing') nextTurn(room); }, 1100); // cube dice tumble settles (0.85s) first
    return;
  }
  room.phase = 'move';
  broadcastState(room);
  if (seat.isBot) {
    clearTimeout(room.botTimer);
    room.botTimer = setTimeout(() => {
      if (room.status !== 'playing' || room.phase !== 'move') return;
      doMove(room, botChoose(room, room.turn, room.movable, room.dice, room.difficulty));
    }, 1050 + Math.random() * 450); // move only after cube dice tumble settles
  }
}
function doMove(room, tokenIdx) {
  if (room.status !== 'playing' || room.phase !== 'move') return;
  if (!room.movable.includes(tokenIdx)) return;
  const seatIdx = room.turn;
  const from = room.seats[seatIdx].tokens[tokenIdx];
  const ev = applyMove(room, seatIdx, tokenIdx, room.dice);
  const to = room.seats[seatIdx].tokens[tokenIdx];
  room.lastEvent = { kind: 'move', seat: seatIdx, token: tokenIdx, dice: room.dice, from, to,
    leftBase: ev.leftBase, captured: ev.captured, finishedToken: ev.finishedToken,
    safe: to >= 0 && to <= TRACK_LAST && SAFE.has(absPos(room.seats[seatIdx].color, to)),
    extraTurn: ev.extraTurn, won: ev.won, seq: ++room.eventSeq };
  room.movable = []; room.phase = 'wait'; // until extra turn / next turn
  if (ev.won) {
    room.status = 'finished'; room.winner = seatIdx; room.deadline = null;
    clearTimers(room);
    const w = room.seats[seatIdx];
    if (!w.isBot && w.name) sessionWins.set(w.name, (sessionWins.get(w.name) || 0) + 1);
    broadcastState(room);
    return;
  }
  broadcastState(room);
  // turn passes only after token finishes hopping square-by-square
  const hopMs = (ev.leftBase ? 1 : Math.max(1, to - from)) * 190 + 320;
  room.pendingTimer = setTimeout(() => { room.pendingTimer = null; if (room.status !== 'playing') return;
    if (ev.extraTurn) scheduleTurn(room); else nextTurn(room); }, hopMs);
}
function nextTurn(room) {
  room.turn = (room.turn + 1) % room.seats.length;
  room.phase = 'roll'; room.dice = null; room.movable = [];
  scheduleTurn(room);
}
function leaveRoom(client, silent) {
  const room = rooms.get(client.roomId);
  client.roomId = null;
  if (!room) return;
  // Host leaves a waiting friends room -> room closes, guests are told.
  if (room.kind === 'friends' && room.status === 'waiting' && room.hostId === client.id) {
    clearTimers(room);
    if (room.code) invites.delete(room.code);
    room.seats.forEach(s => {
      if (s.client && s.client !== client) {
        s.client.roomId = null;
        send(s.client, { type: 'roomClosed', text: 'Host match ছেড়ে গেছে, তাই এই room বন্ধ হয়ে গেছে। Play with Friends দিয়ে নিজে নতুন match বানাও।' });
      }
      s.client = null; s.name = null;
    });
    rooms.delete(room.id);
    return;
  }
  const seatIdx = room.seats.findIndex(s => s.client === client);
  const seat = seatIdx >= 0 ? room.seats[seatIdx] : null;
  if (seat) {
    if (room.status === 'waiting') { seat.client = null; seat.name = null; }
    else { seat.isBot = true; seat.name = (seat.name || 'Player') + ' (Bot)'; seat.client = null; }
  }
  if (!silent) broadcast(room, { type: 'chat', name: 'System', text: (client.name || 'Player') + ' left the match' });
  const humans = room.seats.some(s => s.client);
  if (!humans) {
    clearTimers(room);
    if (room.code) invites.delete(room.code);
    rooms.delete(room.id);
  } else if (room.status === 'playing' && seatIdx === room.turn) {
    /* Current player left: seat is a bot now, give it a fresh turn.
       (clearTimers inside scheduleTurn also cancels any pending
       hop/no-move timeout, so the turn cannot advance twice.) */
    scheduleTurn(room);
  } else {
    /* Non-current player left: do NOT reset the turn. The old code
       called scheduleTurn unconditionally, wiping the current
       player's dice/move phase and letting them roll again. */
    broadcastState(room);
  }
}
function tryQueue() {
  // group waiting clients by mode+players+entry
  const groups = new Map();
  queue = queue.filter(q => q.client.ws.readyState === 1);
  for (const q of queue) {
    const key = q.mode + '|' + q.players + '|' + q.entry;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(q);
  }
  for (const list of groups.values()) {
    while (list.length && list.length >= list[0].players) {
      const group = list.splice(0, list[0].players);
      queue = queue.filter(q => !group.includes(q));
      const room = makeRoom(group[0]);
      group.forEach(q => seatClient(room, q.client));
      startRoom(room);
    }
  }
  // tell everyone still waiting how many are in their group
  for (const q of queue) {
    const key = q.mode + '|' + q.players + '|' + q.entry;
    send(q.client, { type: 'queue', waiting: (groups.get(key) || []).length, needed: q.players });
  }
}
function makeCode() {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let code;
  do { code = Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join(''); }
  while (invites.has(code));
  return code;
}

/* ---------------- HTTP + WebSocket ---------------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.mp4': 'video/mp4', '.webm': 'video/webm', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.webmanifest': 'application/manifest+json; charset=utf-8', '.apk': 'application/vnd.android.package-archive' };
const server = http.createServer((req, res) => {
  let urlPath;
  try { urlPath = decodeURIComponent((req.url || '/').split('?')[0]); }
  catch { res.writeHead(400); return res.end('bad request'); }
  if (urlPath === '/') urlPath = '/index.html';
  if (urlPath === '/health') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end('ok'); }
  const file = path.normalize(path.join(PUBLIC, urlPath));
  if (file !== PUBLIC && !file.startsWith(PUBLIC + path.sep)) { res.writeHead(403); return res.end('forbidden'); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': /\.(html|css|js)$/i.test(file) ? 'no-store, no-cache, must-revalidate' : 'no-cache' });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server, maxPayload: 64 * 1024 });
wss.on('connection', ws => {
  const client = { id: 'p' + (nextId++), ws, name: 'Player', roomId: null };
  send(client, { type: 'hello', id: client.id });

  ws.on('message', raw => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }
    /* Full audit 2026-12-30: a bare 'null' (or number/string) frame
       crashed the whole server for every player via msg.type.
       Only plain objects with a string type are valid messages. */
    if (!msg || typeof msg !== 'object' || Array.isArray(msg) || typeof msg.type !== 'string') return;
    const room = rooms.get(client.roomId);
    switch (msg.type) {
      case 'name': {
        client.name = String(msg.name || 'Player').slice(0, 24) || 'Player';
        if (room && room.status === 'waiting') {
          const seat = room.seats.find(s => s.client === client);
          if (seat) { seat.name = client.name; broadcastState(room); }
        }
        break;
      }
      case 'queue': {
        leaveRoom(client, true);
        queue = queue.filter(q => q.client !== client);
        queue.push({ client, mode: msg.mode === 'quick' ? 'quick' : 'classic', players: msg.players === 2 ? 2 : 4, entry: [0, 50, 200, 1000].includes(msg.entry) ? msg.entry : 0, difficulty: ['easy', 'medium', 'hard'].includes(msg.difficulty) ? msg.difficulty : 'medium' });
        tryQueue();
        break;
      }
      case 'cancelQueue':
        queue = queue.filter(q => q.client !== client);
        tryQueue();
        break;
      case 'botMatch': {  // start now against computer
        leaveRoom(client, true);
        queue = queue.filter(q => q.client !== client);
        const r = makeRoom({ mode: msg.mode, players: msg.players, entry: msg.entry, difficulty: msg.difficulty });
        seatClient(r, client);
        startRoom(r);
        break;
      }
      case 'passMatch': {  // Pass N Play: 2 humans, same device
        leaveRoom(client, true);
        queue = queue.filter(q => q.client !== client);
        const r = makeRoom({ mode: msg.mode, players: 2, entry: 0, kind: 'pass', hostId: client.id });
        seatClient(r, client);
        r.seats[1].isLocal = true; r.seats[1].name = 'Player 2';
        startRoom(r);
        break;
      }
      case 'startBots': { // from queue: fill empty seats with bots now
        const q = queue.find(x => x.client === client);
        if (!q) break;
        const group = queue.filter(x => x.mode === q.mode && x.players === q.players && x.entry === q.entry).slice(0, q.players);
        queue = queue.filter(x => !group.includes(x));
        const r = makeRoom(q);
        group.forEach(x => seatClient(r, x.client));
        startRoom(r);
        break;
      }
      case 'createInvite': {
        leaveRoom(client, true);
        queue = queue.filter(q => q.client !== client);
        const code = makeCode();
        const r = makeRoom({ ...msg, code, kind: 'friends', hostId: client.id });
        invites.set(code, r.id);
        seatClient(r, client);
        send(client, { type: 'inviteCreated', code });
        broadcastState(r);
        break;
      }
      case 'joinInvite': {
        const code = String(msg.code || '').toUpperCase().trim();
        const r = rooms.get(invites.get(code));
        if (!r) { send(client, { type: 'error', code: 'not_found', text: 'এই invite link-এর match আর নেই (সময় শেষ বা host চলে গেছে)। Play with Friends, Public Match বা Computer-এর সঙ্গে খেলো।' }); break; }
        if (r.seats.some(s => s.client === client)) { broadcastState(r); break; } // already in: link re-opened
        if (r.status !== 'waiting') { send(client, { type: 'error', code: 'started', text: 'এই match ইতিমধ্যে শুরু হয়ে গেছে। Play with Friends, Public Match বা Computer-এর সঙ্গে খেলো।' }); break; }
        if (!r.seats.some(s => !s.client && !s.isBot)) { send(client, { type: 'error', code: 'full', text: 'এই room ভরে গেছে। Play with Friends, Public Match বা Computer-এর সঙ্গে খেলো।' }); break; }
        leaveRoom(client, true);
        queue = queue.filter(q => q.client !== client);
        if (!seatClient(r, client)) { send(client, { type: 'error', code: 'full', text: 'এই room ভরে গেছে। Play with Friends, Public Match বা Computer-এর সঙ্গে খেলো।' }); break; }
        // No auto-start: host sees the friend arrive and presses Start Match
        // (or waits for more friends). Invite stays valid until start.
        broadcastState(r);
        break;
      }
      case 'startInvite': {
        if (!room || room.status !== 'waiting') break;
        if (room.kind === 'friends' && room.hostId !== client.id) break; // host only
        const humans = room.seats.filter(s => s.client).length;
        if (humans < 2 && !msg.withBots) {
          send(client, { type: 'error', code: 'need_friend', text: 'আগে বন্ধুকে invite link পাঠাও — বন্ধু join করলেই Start করা যাবে।' });
          break;
        }
        if (room.code) invites.delete(room.code);
        startRoom(room); // fills empty seats with bots
        break;
      }
      case 'roll':
        if (room && room.seats[room.turn] && (room.seats[room.turn].client === client || (room.kind === 'pass' && room.hostId === client.id))) doRoll(room);
        break;
      case 'move':
        if (room && room.seats[room.turn] && (room.seats[room.turn].client === client || (room.kind === 'pass' && room.hostId === client.id))) doMove(room, msg.token | 0);
        break;
      case 'chat':
        if (room) broadcast(room, { type: 'chat', name: client.name, text: String(msg.text || '').slice(0, 200) });
        break;
      case 'emoji':
        if (room) broadcast(room, { type: 'emoji', name: client.name, emoji: String(msg.emoji || '').slice(0, 8) });
        break;
      case 'signal': { // WebRTC signaling relay inside the room
        if (!room) break;
        const target = room.seats.find(s => s.client && s.client.id === msg.to);
        if (target) send(target.client, { type: 'signal', from: client.id, data: msg.data });
        break;
      }
      case 'report': {
        const entry = { at: new Date().toISOString(), from: client.name, target: String(msg.target || '').slice(0, 40), reason: String(msg.reason || '').slice(0, 200) };
        reports.push(entry);
        if (reports.length > 200) reports.splice(0, reports.length - 200);
        console.log('[report]', JSON.stringify(entry));
        send(client, { type: 'reported' });
        break;
      }
      case 'leaderboard': {
        const list = [...sessionWins.entries()].map(([name, wins]) => ({ name, wins })).sort((a, b) => b.wins - a.wins).slice(0, 20);
        send(client, { type: 'leaderboard', list });
        break;
      }
      case 'leave':
        leaveRoom(client);
        break;
    }
  });
  ws.on('close', () => {
    queue = queue.filter(q => q.client !== client);
    leaveRoom(client);
    tryQueue();
  });
});

if (require.main === module) {
  server.listen(PORT, () => console.log('Live Ludo listening on port ' + PORT));
}
module.exports = { server, absPos, legalMoves, applyMove, botChoose, SAFE, FINISH, TRACK_LAST, TRACK, OFFSETS };
