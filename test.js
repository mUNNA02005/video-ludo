'use strict';
/* Automated checks: game logic + two WebSocket clients invite/join/start/roll/chat/signal. */
const assert = require('assert');
const http = require('http');
const WebSocket = require('ws');
const fs = require('fs');
const path = require('path');
const { server, legalMoves, applyMove, absPos, SAFE, FINISH, TRACK_LAST, TRACK, OFFSETS } = require('./server');

/* --- logic tests --- */
assert.deepStrictEqual(legalMoves([-1, -1, 10, 56], 6), [0, 1, 2], 'six leaves base');
assert.deepStrictEqual(legalMoves([-1, -1, 10, 56], 3), [2], 'no six, base stays');
assert.deepStrictEqual(legalMoves([55, 53], 3), [1], 'exact finish only');
{
  /* Direction (owner fix): tokens advance via the LEFT side first.
     Red start [0,6] -> right along left arm -> up left column of top
     arm -> across the top -> down right -> across bottom -> up left. */
  // Start square one step further forward (owner fix): offsets +1,
  // lap one square shorter (progress 0..50 track, 51..55 home, 56 done)
  assert.deepStrictEqual(OFFSETS, [1, 40, 27, 14], 'start offsets red/green/yellow/blue');
  assert.strictEqual(TRACK_LAST, 50, 'last track progress');
  assert.strictEqual(FINISH, 56, 'finish progress');
  assert.deepStrictEqual(TRACK[absPos(0, 0)], [1, 6], 'red leaves base one square forward on left arm');
  assert.deepStrictEqual(
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(p => TRACK[absPos(0, p)]),
    [[1,6],[2,6],[3,6],[4,6],[5,6],[6,5],[6,4],[6,3],[6,2],[6,1],[6,0],[7,0]],
    'red heads right along left arm, then up the left side of the top arm');
  assert.deepStrictEqual(TRACK[absPos(1, 0)], [6, 13], 'green start one forward on bottom arm');
  assert.deepStrictEqual(TRACK[absPos(2, 0)], [13, 8], 'yellow start one forward on right arm');
  assert.deepStrictEqual(TRACK[absPos(3, 0)], [8, 1], 'blue start one forward on top arm');
  // progress 50 = square just before each home column entry
  assert.deepStrictEqual(TRACK[absPos(0, 50)], [0, 7], 'red home entry from left edge');
  assert.deepStrictEqual(TRACK[absPos(1, 50)], [7, 14], 'green home entry from bottom');
  assert.deepStrictEqual(TRACK[absPos(2, 50)], [14, 7], 'yellow home entry from right');
  assert.deepStrictEqual(TRACK[absPos(3, 50)], [7, 0], 'blue home entry from top');
  // safe squares moved with the starts (starts + stars, all +1)
  assert.deepStrictEqual([...SAFE].sort((a, b) => a - b), [1, 9, 14, 22, 27, 35, 40, 48], 'safe set shifted +1');
  OFFSETS.forEach(off => assert.ok(SAFE.has(off), 'every start square is safe'));
  // full path continuity: every step orthogonally adjacent, track -> home column
  const HOME_COL_TEST = [
    [[1,7],[2,7],[3,7],[4,7],[5,7]],
    [[7,13],[7,12],[7,11],[7,10],[7,9]],
    [[13,7],[12,7],[11,7],[10,7],[9,7]],
    [[7,1],[7,2],[7,3],[7,4],[7,5]]
  ];
  for (let color = 0; color < 4; color++) {
    const route = [];
    for (let prog = 0; prog <= TRACK_LAST; prog++) route.push(TRACK[absPos(color, prog)]);
    route.push(...HOME_COL_TEST[color]);
    for (let i = 1; i < route.length; i++) {
      // adjacent incl. diagonal turns at arm corners, e.g. [5,6]->[6,5]
      const d = Math.max(Math.abs(route[i][0] - route[i - 1][0]), Math.abs(route[i][1] - route[i - 1][1]));
      assert.strictEqual(d, 1, 'colour ' + color + ' step ' + i + ' adjacent, no jump/teleport');
    }
  }
  assert.strictEqual(new Set(TRACK.map(c => c.join(','))).size, 52, '52 unique track squares');
  // client PATH/HOME_COL must match server geometry
  const appJs = fs.readFileSync(path.join(__dirname, 'public', 'app.js'), 'utf8');
  assert.ok(appJs.includes('[0,6],[1,6],[2,6],[3,6],[4,6],[5,6]'), 'client path starts on left arm');
  assert.ok(appJs.includes('const OFFSETS = [1, 40, 27, 14]'), 'client offsets match server');
  assert.ok(appJs.includes('const SAFE = new Set([1, 9, 14, 22, 27, 35, 40, 48])'), 'client safe set matches server');
  assert.ok(appJs.includes('progress >= 51') && appJs.includes('progress === 56'), 'client home/finish progress shifted');
  assert.ok(appJs.includes('[[1,7],[2,7],[3,7],[4,7],[5,7]]'), 'red home column is left middle row');
  // invite link only: no code entry UI, no code in share text
  assert.ok(!appJs.includes('joinCodeInput'), 'no code-entry field in client');
  assert.ok(!appJs.includes('Room code'), 'share text has no code');
  assert.ok(appJs.includes('maybeAutoJoin'), 'invite link auto-joins');
  // Play with Friends simple flow: button, waiting room, share popup
  assert.ok(appJs.includes('playFriendsBtn'), 'Play with Friends button wired');
  assert.ok(appJs.includes('Waiting for your friend'), 'host waiting text');
  assert.ok(appJs.includes('Waiting for host to start'), 'guest waiting text');
  assert.ok(appJs.includes('https://wa.me/?text='), 'WhatsApp share link');
  assert.ok(appJs.includes('messengerBtn'), 'Messenger copy button');
  assert.ok(appJs.includes('openInviteModal'), 'invite popup');
  assert.ok(!appJs.includes('createInviteBtn') && !appJs.includes('inviteBox'), 'old confusing invite UI gone');
  // permission remembered
  assert.ok(appJs.includes("localStorage.setItem('vl_perm', 'granted')"), 'permission choice saved');
  assert.ok(appJs.includes("localStorage.getItem('vl_perm')"), 'returning visit skips gate');
  // video/name in home corners
  assert.ok(appJs.includes('corner-tl') && appJs.includes('buildCorners'), 'corner video tiles');
  // base tokens in ONE line along the corner bottom edge (face clear):
  // single shared Y per colour, 4 spread X slots, no old 2x2 slots
  assert.ok(appJs.includes('const BASE_LINE_Y = [5.15, 14.15, 14.15, 5.15]'), 'base line Y per colour');
  assert.ok(appJs.includes('const BASE_LINE_X = [1.05, 2.35, 3.65, 4.95]'), 'base line X slots');
  assert.ok(!appJs.includes('[1.8,1.8]') && !appJs.includes('[4.2,4.2]'), 'old 2x2 base slots gone');
  assert.ok(appJs.includes('tokenCount === 2 ? tokenIdx + 1'), 'quick 2 tokens centred in the line');
  const styleCss = fs.readFileSync(path.join(__dirname, 'public', 'style.css'), 'utf8');
  assert.ok(/\.tile \.tname\{[^}]*top:0/.test(styleCss), 'name pill on top edge, face centre clear');
  assert.ok(styleCss.includes('.token.base{width:5.2%'), 'base tokens smaller in the line');
}
{
  // capture: red token lands on green token on a non-safe square
  const room = { seats: [
    { color: 0, tokens: [10, -1, -1, -1] },
    { color: 1, tokens: [0, -1, -1, -1] }   // green start abs = 40
  ]};
  assert.strictEqual(absPos(1, 0), 40);
  assert.ok(SAFE.has(40), 'start square is safe, so use another square');
  room.seats[1].tokens[0] = 27;              // green abs = (40+27)%52 = 15
  const ev = applyMove(room, 0, 0, 4);       // red progress 10+4=14, abs = 1+14 = 15 -> capture
  assert.strictEqual(ev.captured.length, 1, 'capture happened');
  assert.strictEqual(room.seats[1].tokens[0], -1, 'captured token back to base');
  assert.strictEqual(ev.extraTurn, true, 'capture gives extra turn');
}
{
  const room = { seats: [{ color: 0, tokens: [56, 56, 56, 53] }, { color: 2, tokens: [-1, -1, -1, -1] }] };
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
  assert.ok(page.body.includes('Play with Friends'), 'Play with Friends option in lobby');
  assert.ok(page.body.includes('id="waitingBox"') && page.body.includes('Waiting for your friend'), 'waiting room screen');
  assert.ok(page.body.includes('id="inviteModal"') && page.body.includes('WhatsApp'), 'invite popup with WhatsApp');
  assert.ok(!page.body.includes('createInviteBtn'), 'old Invite room button removed');

  const a = await client('Alice');
  const b = await client('Bob');
  const helloA = await a.waitFor(m => m.type === 'hello', 'hello');
  await b.waitFor(m => m.type === 'hello', 'hello');

  a.send({ type: 'createInvite', mode: 'quick', players: 2, entry: 0 });
  const inv = await a.waitFor(m => m.type === 'inviteCreated', 'invite code');
  assert.strictEqual(inv.code.length, 6, '6-char code');

  const hostWait = await a.waitFor(m => m.type === 'state' && m.room.status === 'waiting' && m.room.kind === 'friends', 'host waiting room');
  assert.strictEqual(hostWait.room.hostId, helloA.id, 'host marked');
  assert.strictEqual(hostWait.room.seats.filter(x => x.name).length, 1, 'host alone waiting');
  b.send({ type: 'joinInvite', code: inv.code.toLowerCase() });
  const joined = await a.waitFor(m => m.type === 'state' && m.room.status === 'waiting' && m.room.seats.filter(x => x.name).length === 2, 'friend joined waiting room');
  assert.ok(joined.room.seats.some(x => x.name === 'Bob'), 'host sees friend arrive');
  await b.waitFor(m => m.type === 'state' && m.room.status === 'waiting', 'guest in waiting room');
  b.send({ type: 'startInvite' }); // guest must not start
  await new Promise(r => setTimeout(r, 300));
  assert.ok(!a.msgs.some(m => m.type === 'state' && m.room.status === 'playing'), 'guest cannot start match');
  a.send({ type: 'startInvite' }); // host starts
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
  const inv2 = await e.waitFor(m => m.type === 'inviteCreated', 'invite 2');
  e.send({ type: 'startInvite' }); // alone, no bots flag -> refused
  const needFriend = await e.waitFor(m => m.type === 'error' && m.code === 'need_friend', 'start refused while alone');
  assert.ok(/বন্ধু/.test(needFriend.text), 'Bengali need-friend message');
  e.send({ type: 'startInvite', withBots: true });
  await e.waitFor(m => m.type === 'state' && m.room.status === 'playing', 'invite bot start');
  d.ws.close(); e.ws.close();

  // waiting-room edge cases: guest leaves -> seat frees; host leaves -> room closes
  const h = await client('Host');
  const g = await client('Guest');
  await h.waitFor(m => m.type === 'hello', 'hello');
  await g.waitFor(m => m.type === 'hello', 'hello');
  h.send({ type: 'createInvite', mode: 'classic', players: 4, entry: 0 });
  const inv3 = await h.waitFor(m => m.type === 'inviteCreated', 'invite 3');
  g.send({ type: 'joinInvite', code: inv3.code });
  await h.waitFor(m => m.type === 'state' && m.room.seats.filter(x => x.name).length === 2, 'guest in');
  g.send({ type: 'leave' });
  const freed = await h.waitFor(m => m.type === 'state' && m.room.status === 'waiting' && m.room.seats.filter(x => x.name).length === 1, 'seat freed after guest leaves');
  assert.strictEqual(freed.room.seats[0].name, 'Host', 'host still waiting');
  g.send({ type: 'joinInvite', code: inv3.code }); // rejoin same link
  await h.waitFor(m => m.type === 'state' && m.room.seats.filter(x => x.name).length === 2, 'guest rejoined');
  h.send({ type: 'leave' }); // host leaves -> guest informed, room gone
  const closed = await g.waitFor(m => m.type === 'roomClosed', 'guest told room closed');
  assert.ok(/Host/.test(closed.text), 'roomClosed Bengali message');
  const late = await client('Late');
  await late.waitFor(m => m.type === 'hello', 'hello');
  late.send({ type: 'joinInvite', code: inv3.code });
  const gone = await late.waitFor(m => m.type === 'error', 'closed room link dead');
  assert.strictEqual(gone.code, 'not_found');
  h.ws.close(); g.ws.close(); late.ws.close();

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
