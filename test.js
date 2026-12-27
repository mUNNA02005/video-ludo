'use strict';
/* Automated checks: game logic + two WebSocket clients invite/join/start/roll/chat/signal. */
const assert = require('assert');
const http = require('http');
const WebSocket = require('ws');
const fs = require('fs');
const path = require('path');
const { server, legalMoves, applyMove, absPos, SAFE, TRACK, OFFSETS } = require('./server');

/* --- logic tests --- */
assert.deepStrictEqual(legalMoves([-1, -1, 10, 57], 6), [0, 1, 2], 'six leaves base');
assert.deepStrictEqual(legalMoves([-1, -1, 10, 57], 3), [2], 'no six, base stays');
assert.deepStrictEqual(legalMoves([56, 54], 3), [1], 'exact finish only');
{
  /* Direction (owner fix): tokens advance via the LEFT side first.
     Red start [0,6] -> right along left arm -> up left column of top
     arm -> across the top -> down right -> across bottom -> up left. */
  assert.deepStrictEqual(OFFSETS, [0, 39, 26, 13], 'start offsets red/green/yellow/blue');
  assert.deepStrictEqual(TRACK[absPos(0, 0)], [0, 6], 'red leaves base on left arm');
  assert.deepStrictEqual(
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(p => TRACK[absPos(0, p)]),
    [[0,6],[1,6],[2,6],[3,6],[4,6],[5,6],[6,5],[6,4],[6,3],[6,2],[6,1],[6,0],[7,0]],
    'red heads right along left arm, then up the left side of the top arm');
  assert.deepStrictEqual(TRACK[absPos(1, 0)], [6, 14], 'green start bottom arm');
  assert.deepStrictEqual(TRACK[absPos(2, 0)], [14, 8], 'yellow start right arm');
  assert.deepStrictEqual(TRACK[absPos(3, 0)], [8, 0], 'blue start top arm');
  // progress 51 = square just before each home column entry
  assert.deepStrictEqual(TRACK[absPos(0, 51)], [0, 7], 'red home entry from left edge');
  assert.deepStrictEqual(TRACK[absPos(1, 51)], [7, 14], 'green home entry from bottom');
  assert.deepStrictEqual(TRACK[absPos(2, 51)], [14, 7], 'yellow home entry from right');
  assert.deepStrictEqual(TRACK[absPos(3, 51)], [7, 0], 'blue home entry from top');
  assert.strictEqual(new Set(TRACK.map(c => c.join(','))).size, 52, '52 unique track squares');
  // client PATH/HOME_COL must match server geometry
  const appJs = fs.readFileSync(path.join(__dirname, 'public', 'app.js'), 'utf8');
  assert.ok(appJs.includes('[0,6],[1,6],[2,6],[3,6],[4,6],[5,6]'), 'client path starts on left arm');
  assert.ok(appJs.includes('const OFFSETS = [0, 39, 26, 13]'), 'client offsets match server');
  assert.ok(appJs.includes('[[1,7],[2,7],[3,7],[4,7],[5,7]]'), 'red home column is left middle row');
  // invite link only: no code entry UI, no code in share text
  assert.ok(!appJs.includes('joinCodeInput'), 'no code-entry field in client');
  assert.ok(!appJs.includes('Room code'), 'share text has no code');
  assert.ok(appJs.includes('maybeAutoJoin'), 'invite link auto-joins');
  // permission remembered
  assert.ok(appJs.includes("localStorage.setItem('vl_perm', 'granted')"), 'permission choice saved');
  assert.ok(appJs.includes("localStorage.getItem('vl_perm')"), 'returning visit skips gate');
  // video/name in home corners
  assert.ok(appJs.includes('corner-tl') && appJs.includes('buildCorners'), 'corner video tiles');
}
{
  // capture: red token lands on green token on a non-safe square
  const room = { seats: [
    { color: 0, tokens: [10, -1, -1, -1] },
    { color: 1, tokens: [0, -1, -1, -1] }   // green start abs = 39
  ]};
  assert.strictEqual(absPos(1, 0), 39);
  assert.ok(SAFE.has(39), 'start square is safe, so use another square');
  room.seats[1].tokens[0] = 27;              // green abs = (39+27)%52 = 14
  const ev = applyMove(room, 0, 0, 4);       // red 10+4=14 -> capture
  assert.strictEqual(ev.captured.length, 1, 'capture happened');
  assert.strictEqual(room.seats[1].tokens[0], -1, 'captured token back to base');
  assert.strictEqual(ev.extraTurn, true, 'capture gives extra turn');
}
{
  const room = { seats: [{ color: 0, tokens: [57, 57, 57, 54] }, { color: 2, tokens: [-1, -1, -1, -1] }] };
  const ev = applyMove(room, 0, 3, 3);
  assert.strictEqual(ev.won, true, 'all tokens finished = win');
}
console.log('logic tests passed');

/* --- live server tests --- */
function client(name) {
  return new Promise(resolve => {
    const ws = new WebSocket('ws://127.0.0.1:3456');
    const c = { ws, name, msgs: [], waiters: [] };
    ws.on('message', raw => {
      const m = JSON.parse(raw.toString());
      c.msgs.push(m);
      c.waiters = c.waiters.filter(w => !w(m));
    });
    c.waitFor = (pred, label) => new Promise((res, rej) => {
      const found = c.msgs.find(pred);
      if (found) return res(found);
      const t = setTimeout(() => rej(new Error(name + ' timeout waiting: ' + label)), 8000);
      c.waiters.push(m => { if (pred(m)) { clearTimeout(t); res(m); return true; } return false; });
    });
    c.send = o => ws.send(JSON.stringify(o));
    ws.on('open', () => { c.send({ type: 'name', name }); resolve(c); });
  });
}
(async () => {
  await new Promise(r => server.listen(3456, r));
  const page = await new Promise((res, rej) => http.get('http://127.0.0.1:3456/', r => {
    let d = ''; r.on('data', c => d += c); r.on('end', () => res({ status: r.statusCode, body: d }));
  }).on('error', rej));
  assert.strictEqual(page.status, 200);
  assert.ok(page.body.includes('Video Ludo'), 'page served');
  assert.ok(!/claude/i.test(page.body), 'no third-party branding in page');
  assert.ok(!page.body.includes('joinCodeInput'), 'no room-code entry in page');
  assert.ok(!page.body.includes('Room code'), 'no room code shown to players');
  assert.ok(page.body.includes('id="corners"'), 'home-corner video layer present');
  assert.ok(!page.body.includes('id="tiles"'), 'old top tiles removed');

  const a = await client('Alice');
  const b = await client('Bob');
  const helloA = await a.waitFor(m => m.type === 'hello', 'hello');
  await b.waitFor(m => m.type === 'hello', 'hello');

  a.send({ type: 'createInvite', mode: 'quick', players: 2, entry: 0 });
  const inv = await a.waitFor(m => m.type === 'inviteCreated', 'invite code');
  assert.strictEqual(inv.code.length, 6, '6-char code');

  b.send({ type: 'joinInvite', code: inv.code.toLowerCase() });
  const started = await a.waitFor(m => m.type === 'state' && m.room.status === 'playing', 'match start');
  assert.strictEqual(started.room.seats.length, 2);
  assert.strictEqual(started.room.seats[0].tokens.length, 2, 'quick mode = 2 tokens');
  await b.waitFor(m => m.type === 'state' && m.room.status === 'playing', 'b sees start');

  // chat + signaling relay
  a.send({ type: 'chat', text: 'hello bob' });
  await b.waitFor(m => m.type === 'chat' && m.text === 'hello bob', 'chat relay');
  const helloB = b.msgs.find(m => m.type === 'hello');
  a.send({ type: 'signal', to: helloB.id, data: { sdp: { type: 'offer', sdp: 'x' } } });
  const sig = await b.waitFor(m => m.type === 'signal', 'signal relay');
  assert.strictEqual(sig.from, helloA.id);

  // whoever's turn it is rolls; if movable, moves
  const turnSeat = started.room.turn;
  const roller = turnSeat === 0 ? a : b;
  roller.send({ type: 'roll' });
  const rolled = await roller.waitFor(m => m.type === 'state' && m.room.dice >= 1 && m.room.dice <= 6, 'dice roll');
  if (rolled.room.phase === 'move' && rolled.room.movable.length) {
    roller.send({ type: 'move', token: rolled.room.movable[0] });
    await roller.waitFor(m => m.type === 'state' && m.room.lastEvent && m.room.lastEvent.kind === 'move', 'token move');
  }

  // bot match + public queue start-with-bots
  const c = await client('Carol');
  await c.waitFor(m => m.type === 'hello', 'hello');
  c.send({ type: 'botMatch', mode: 'classic', players: 4, entry: 50, difficulty: 'hard' });
  const botRoom = await c.waitFor(m => m.type === 'state' && m.room.status === 'playing', 'bot match');
  assert.strictEqual(botRoom.room.seats.filter(s => s.isBot).length, 3, '3 bots');
  assert.strictEqual(botRoom.room.prize, 200, 'prize = entry x players');

  // public queue, then start now with bots
  const d = await client('Dina');
  await d.waitFor(m => m.type === 'hello', 'hello');
  d.send({ type: 'queue', mode: 'classic', players: 4, entry: 0 });
  await d.waitFor(m => m.type === 'queue', 'queue position');
  d.send({ type: 'startBots' });
  const qRoom = await d.waitFor(m => m.type === 'state' && m.room.status === 'playing', 'queue bot-fill start');
  assert.strictEqual(qRoom.room.seats.length, 4);

  // invite room started early by host (bots fill)
  const e = await client('Emon');
  await e.waitFor(m => m.type === 'hello', 'hello');
  e.send({ type: 'createInvite', mode: 'classic', players: 4, entry: 0 });
  await e.waitFor(m => m.type === 'inviteCreated', 'invite 2');
  e.send({ type: 'startInvite' });
  await e.waitFor(m => m.type === 'state' && m.room.status === 'playing', 'invite early start');
  d.ws.close(); e.ws.close();

  // expired / bogus invite link -> clear Bengali error, no crash
  const f = await client('Faruk');
  await f.waitFor(m => m.type === 'hello', 'hello');
  f.send({ type: 'joinInvite', code: 'ZZZZZZ' });
  const err = await f.waitFor(m => m.type === 'error', 'bogus invite error');
  assert.strictEqual(err.code, 'not_found');
  assert.ok(/invite link/.test(err.text) && /Public Match/.test(err.text), 'Bengali recovery message');
  f.ws.close();

  console.log('live server tests passed');
  a.ws.close(); b.ws.close(); c.ws.close();
  server.close();
  process.exit(0);
})().catch(e => { console.error('TEST FAILED:', e.message); process.exit(1); });
