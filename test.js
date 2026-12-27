'use strict';
/* Automated checks: game logic + two WebSocket clients invite/join/start/roll/chat/signal. */
const assert = require('assert');
const http = require('http');
const WebSocket = require('ws');
const { server, legalMoves, applyMove, absPos, SAFE } = require('./server');

/* --- logic tests --- */
assert.deepStrictEqual(legalMoves([-1, -1, 10, 57], 6), [0, 1, 2], 'six leaves base');
assert.deepStrictEqual(legalMoves([-1, -1, 10, 57], 3), [2], 'no six, base stays');
assert.deepStrictEqual(legalMoves([56, 54], 3), [1], 'exact finish only');
{
  // capture: red token lands on green token on a non-safe square
  const room = { seats: [
    { color: 0, tokens: [10, -1, -1, -1] },
    { color: 1, tokens: [0, -1, -1, -1] }   // green start abs = 13; red 10+3=13
  ]};
  assert.strictEqual(absPos(1, 0), 13);
  assert.ok(SAFE.has(13), 'start square is safe, so use another square');
  room.seats[1].tokens[0] = 1;               // green abs = 14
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

  console.log('live server tests passed');
  a.ws.close(); b.ws.close(); c.ws.close();
  server.close();
  process.exit(0);
})().catch(e => { console.error('TEST FAILED:', e.message); process.exit(1); });
