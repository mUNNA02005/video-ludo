'use strict';
const $ = id => document.getElementById(id);
const COLORS = ['#e63946', '#2a9d8f', '#ffb703', '#4361ee'];
const COLOR_NAMES = ['লাল', 'সবুজ', 'হলুদ', 'নীল'];
const OFFSETS = [0, 13, 26, 39];
const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
const PATH = (() => {
  const p = [];
  for (let i = 0; i < 6; i++) p.push([6, i]);
  for (let i = 0; i < 6; i++) p.push([5 - i, 6]);
  p.push([0, 7]);
  for (let i = 0; i < 6; i++) p.push([i, 8]);
  for (let i = 0; i < 6; i++) p.push([6, 9 + i]);
  p.push([7, 14]);
  for (let i = 0; i < 6; i++) p.push([8, 14 - i]);
  for (let i = 0; i < 6; i++) p.push([9 + i, 8]);
  p.push([14, 7]);
  for (let i = 0; i < 6; i++) p.push([14 - i, 6]);
  for (let i = 0; i < 6; i++) p.push([8, 5 - i]);
  p.push([7, 0]);
  return p;
})();
const HOME_COL = [
  [[7,1],[7,2],[7,3],[7,4],[7,5]],
  [[1,7],[2,7],[3,7],[4,7],[5,7]],
  [[7,13],[7,12],[7,11],[7,10],[7,9]],
  [[13,7],[12,7],[11,7],[10,7],[9,7]]
];
const BASE_SLOTS = [
  [[1.8,1.8],[4.2,1.8],[1.8,4.2],[4.2,4.2]],
  [[1.8,10.8],[4.2,10.8],[1.8,13.2],[4.2,13.2]],
  [[10.8,10.8],[13.2,10.8],[10.8,13.2],[13.2,13.2]],
  [[10.8,1.8],[13.2,1.8],[10.8,4.2],[13.2,4.2]]
];

/* ---------- profile (localStorage) ---------- */
let profile;
try { profile = JSON.parse(localStorage.getItem('vl_profile')) || null; } catch { profile = null; }
if (!profile) profile = { name: '', coins: 1000, gems: 10, xp: 0, wins: 0, games: 0, lastDaily: '', theme: 'classic', dice: 'classic', owned: ['classic'] };
function saveProfile() { localStorage.setItem('vl_profile', JSON.stringify(profile)); renderWallet(); }
function level() { return 1 + Math.floor(profile.xp / 200); }
function renderWallet() {
  $('coinBal').textContent = '🪙 ' + profile.coins;
  $('gemBal').textContent = '💎 ' + profile.gems;
  $('coinBal2').textContent = '🪙 ' + profile.coins;
  $('statsLine').textContent = 'Level ' + level() + ' • XP ' + profile.xp + ' • জয় ' + profile.wins + ' / ম্যাচ ' + profile.games;
  const today = new Date().toDateString();
  $('dailyBtn').disabled = profile.lastDaily === today;
  $('dailyBtn').textContent = profile.lastDaily === today ? '🎡 আজকের coins নেওয়া হয়েছে' : '🎡 Daily free coins';
}
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.remove('hidden'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.add('hidden'), 3200); }

/* ---------- sound (WebAudio, no files) ---------- */
let audioCtx = null;
function beep(freq, dur, delay) {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.frequency.value = freq; o.type = 'sine';
    g.gain.setValueAtTime(0.12, audioCtx.currentTime + (delay || 0));
    g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + (delay || 0) + dur);
    o.connect(g).connect(audioCtx.destination);
    o.start(audioCtx.currentTime + (delay || 0)); o.stop(audioCtx.currentTime + (delay || 0) + dur);
  } catch {}
}
const sfx = {
  roll: () => { beep(300, .08); beep(420, .08, .09); },
  move: () => beep(520, .09),
  capture: () => { beep(700, .1); beep(350, .16, .1); },
  win: () => [523, 659, 784, 1046].forEach((f, i) => beep(f, .22, i * .16)),
  coin: () => { beep(900, .09); beep(1300, .14, .09); }
};

/* ---------- camera permission gate ---------- */
let localStream = null;
async function askPermission() {
  $('gateAsk').classList.add('hidden'); $('gateDenied').classList.add('hidden');
  try {
    localStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 640 } }, audio: true });
    $('previewVideo').srcObject = localStream;
    $('gatePreview').classList.remove('hidden');
  } catch (e) {
    $('gateDenied').classList.remove('hidden');
  }
}
function enterLobby() {
  $('gate').classList.add('hidden');
  $('lobby').classList.remove('hidden');
  connect();
  renderWallet(); renderShop();
  const join = new URLSearchParams(location.search).get('join') || (location.hash.match(/join=([A-Za-z0-9]+)/) || [])[1];
  if (join) { $('joinCodeInput').value = join.toUpperCase(); toast('Invite code বসানো হয়েছে — Join চাপো'); }
}
$('allowBtn').onclick = askPermission;
$('retryBtn').onclick = askPermission;
$('enterBtn').onclick = enterLobby;
$('noCamBtn').onclick = enterLobby;
$('noCamBtn2').onclick = enterLobby;

/* ---------- websocket ---------- */
let ws = null, myId = null, room = null, deductedRoom = null, awardedRoom = null, countedRoom = null;
let inviteCode = null;
function connect() {
  if (ws && ws.readyState <= 1) return;
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(proto + '//' + location.host);
  ws.onopen = () => { sendName(); ws.send(JSON.stringify({ type: 'leaderboard' })); };
  ws.onmessage = ev => handle(JSON.parse(ev.data));
  ws.onclose = () => { setTimeout(connect, 2500); };
}
function send(obj) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); }
function sendName() {
  profile.name = $('nameInput').value.trim() || profile.name || 'Player';
  send({ type: 'name', name: profile.name });
}
$('nameInput').value = profile.name || '';
$('nameInput').addEventListener('change', () => { saveProfile(); sendName(); });

function sel(id) { return document.querySelector('#' + id + ' button.on').dataset.v; }
document.querySelectorAll('.seg').forEach(seg => {
  seg.addEventListener('click', e => {
    if (e.target.tagName !== 'BUTTON') return;
    seg.querySelectorAll('button').forEach(b => b.classList.remove('on'));
    e.target.classList.add('on');
  });
});
function matchOpts() {
  return { mode: sel('modeSeg'), players: +sel('playersSeg'), entry: +sel('entrySeg'), difficulty: sel('diffSeg') };
}
function checkEntry() {
  const e = +sel('entrySeg');
  if (profile.coins < e) { toast('Coins কম! Daily free coins নাও বা Free mode খেলো'); return false; }
  return true;
}
$('publicBtn').onclick = () => { if (!checkEntry()) return; sendName(); send({ type: 'queue', ...matchOpts() }); $('queueBox').classList.remove('hidden'); $('queueText').textContent = 'Player খোঁজা হচ্ছে…'; };
$('cancelQueueBtn').onclick = () => { send({ type: 'cancelQueue' }); $('queueBox').classList.add('hidden'); };
$('startBotsBtn').onclick = () => send({ type: 'startBots' });
$('botBtn').onclick = () => { if (!checkEntry()) return; sendName(); send({ type: 'botMatch', ...matchOpts() }); };
$('createInviteBtn').onclick = () => { if (!checkEntry()) return; sendName(); send({ type: 'createInvite', ...matchOpts() }); };
$('joinBtn').onclick = () => {
  const code = $('joinCodeInput').value.trim().toUpperCase();
  if (code.length !== 6) return toast('৬ অক্ষরের code দাও');
  sendName(); send({ type: 'joinInvite', code });
};
$('startInviteBtn').onclick = () => send({ type: 'startInvite' });
function inviteText() {
  const url = location.origin + location.pathname + '?join=' + inviteCode;
  return { url, text: '🎲 Video Ludo খেলতে আসো! এই link খুলে Join করো: ' + url + ' (Room code: ' + inviteCode + ')' };
}
$('shareInviteBtn').onclick = async () => {
  const { text } = inviteText();
  if (navigator.share) { try { await navigator.share({ title: 'Video Ludo', text }); } catch {} }
  else { await navigator.clipboard.writeText(text); toast('Invite copy হয়েছে!'); }
};
$('copyInviteBtn').onclick = async () => { await navigator.clipboard.writeText(inviteText().text); toast('Invite link copy হয়েছে!'); };
$('dailyBtn').onclick = () => {
  const today = new Date().toDateString();
  if (profile.lastDaily === today) return;
  const prize = [100, 150, 200, 250, 300, 500][Math.floor(Math.random() * 6)];
  profile.lastDaily = today; profile.coins += prize; saveProfile(); sfx.coin();
  toast('🎡 +' + prize + ' coins পেলে!');
};

/* ---------- shop ---------- */
const THEMES = [['classic', 'Classic', 0], ['royal', '👑 Royal', 500], ['ocean', '🌊 Ocean', 800], ['forest', '🌿 Forest', 800]];
const DICES = [['classic', 'Classic', 0], ['gold', '✨ Gold', 300], ['neon', '💠 Neon', 600]];
function applyTheme() {
  document.body.className = profile.theme === 'classic' ? '' : 'theme-' + profile.theme;
  $('dice').className = 'dice' + (profile.dice === 'classic' ? '' : ' skin-' + profile.dice);
}
function renderShop() {
  const mk = (items, current, kind) => items.map(([id, label, price]) => {
    const owned = profile.owned.includes(kind + ':' + id) || price === 0;
    return '<button data-kind="' + kind + '" data-id="' + id + '" data-price="' + price + '" class="' + (current === id ? 'on' : '') + '">' +
      label + (owned ? '' : '<br>🪙' + price) + '</button>';
  }).join('');
  $('themeShop').innerHTML = mk(THEMES, profile.theme, 'theme');
  $('diceShop').innerHTML = mk(DICES, profile.dice, 'dice');
  document.querySelectorAll('.shop button').forEach(b => b.onclick = () => {
    const key = b.dataset.kind + ':' + b.dataset.id, price = +b.dataset.price;
    if (!profile.owned.includes(key) && price > 0) {
      if (profile.coins < price) return toast('Coins কম!');
      profile.coins -= price; profile.owned.push(key); sfx.coin(); toast('কেনা হয়েছে!');
    }
    if (b.dataset.kind === 'theme') profile.theme = b.dataset.id; else profile.dice = b.dataset.id;
    saveProfile(); applyTheme(); renderShop();
  });
}
applyTheme();

/* ---------- board ---------- */
function buildBoard() {
  const board = $('board'); board.innerHTML = '';
  const pale = ['#f8d7da', '#d3f0e8', '#fff0c2', '#dbe4ff'];
  for (let y = 0; y < 15; y++) for (let x = 0; x < 15; x++) {
    const c = document.createElement('div'); c.className = 'cell';
    if (x < 6 && y < 6) c.style.background = pale[0];
    else if (x < 6 && y > 8) c.style.background = pale[1];
    else if (x > 8 && y > 8) c.style.background = pale[2];
    else if (x > 8 && y < 6) c.style.background = pale[3];
    HOME_COL.forEach((col, ci) => col.forEach(([hx, hy]) => { if (hx === x && hy === y) c.style.background = COLORS[ci]; }));
    OFFSETS.forEach((off, ci) => { const [sx, sy] = PATH[off]; if (sx === x && sy === y) c.style.background = COLORS[ci]; });
    const pi = PATH.findIndex(([px, py]) => px === x && py === y);
    if (pi >= 0 && SAFE.has(pi)) c.classList.add('safe');
    if (x >= 6 && x <= 8 && y >= 6 && y <= 8) c.style.background = '#ffe9a8';
    if (x === 7 && y === 7) c.textContent = '🏠';
    board.appendChild(c);
  }
}
buildBoard();
function tokenXY(color, progress, tokenIdx) {
  if (progress === -1) return BASE_SLOTS[color][tokenIdx % 4];
  if (progress === 57) return [7.5 + (tokenIdx % 2 ? .45 : -.45), 7.5 + (tokenIdx < 2 ? -.45 : .45)];
  if (progress >= 52) { const [x, y] = HOME_COL[color][progress - 52]; return [x + .5, y + .5]; }
  const [x, y] = PATH[(OFFSETS[color] + progress) % 52];
  return [x + .5, y + .5];
}
let tokenEls = {};
function renderTokens() {
  if (!room) return;
  const wrap = $('tokens');
  const seen = new Set();
  const stackCount = {};
  const mySeat = room.seats.findIndex(s => s.id === myId);
  room.seats.forEach((seat, si) => {
    seat.tokens.forEach((p, ti) => {
      const key = si + '-' + ti; seen.add(key);
      let el = tokenEls[key];
      if (!el) {
        el = document.createElement('div'); el.className = 'token';
        el.onclick = () => { if (room && room.turn === mySeat && room.phase === 'move') send({ type: 'move', token: ti }); };
        wrap.appendChild(el); tokenEls[key] = el;
      }
      el.style.background = COLORS[seat.color];
      let [x, y] = tokenXY(seat.color, p, ti);
      const sk = x.toFixed(1) + ',' + y.toFixed(1);
      const n = stackCount[sk] = (stackCount[sk] || 0) + 1;
      if (n > 1 && p !== -1) { x += (n - 1) * .22; y -= (n - 1) * .22; }
      el.style.left = (x / 15 * 100) + '%';
      el.style.top = (y / 15 * 100) + '%';
      el.classList.toggle('movable', si === mySeat && room.turn === mySeat && room.phase === 'move' && room.movable.includes(ti));
    });
  });
  Object.keys(tokenEls).forEach(k => { if (!seen.has(k)) { tokenEls[k].remove(); delete tokenEls[k]; } });
}

/* ---------- video tiles + WebRTC ---------- */
const peers = new Map();   // peerId -> {pc}
const blocked = new Set();
let tileKey = '';
function renderTiles() {
  if (!room) return;
  const key = room.seats.map(s => s.id).join(',');
  const tiles = $('tiles');
  if (key !== tileKey) {
    tileKey = key; tiles.innerHTML = '';
    tiles.style.gridTemplateColumns = 'repeat(' + room.seats.length + ',1fr)';
    room.seats.forEach(seat => {
      const t = document.createElement('div');
      t.className = 'tile' + (seat.id === myId ? ' me' : '');
      t.dataset.peer = seat.id;
      t.innerHTML = '<div class="avatar">' + (seat.isBot ? '🤖' : '👤') + '</div><video autoplay playsinline' + (seat.id === myId ? ' muted' : '') + '></video>' +
        '<div class="dot" style="background:' + COLORS[seat.color] + '"></div><div class="tname"></div>' +
        (seat.id !== myId && !seat.isBot ? '<div class="tbtns"><button data-act="block" title="Block">🚫</button><button data-act="report" title="Report">⚑</button></div>' : '');
      t.querySelectorAll('.tbtns button').forEach(b => b.onclick = () => {
        if (b.dataset.act === 'block') {
          blocked.add(seat.id);
          const v = t.querySelector('video'); v.muted = true; v.style.display = 'none';
          toast(seat.name + ' block করা হয়েছে');
        } else {
          const reason = prompt('Report-এর কারণ লেখো:');
          if (reason) { send({ type: 'report', target: seat.name, reason }); toast('Report পাঠানো হয়েছে'); }
        }
      });
      tiles.appendChild(t);
      if (seat.id === myId && localStream) t.querySelector('video').srcObject = localStream;
    });
  }
  room.seats.forEach((seat, si) => {
    const t = tiles.children[si]; if (!t) return;
    t.classList.toggle('turn', room.status === 'playing' && room.turn === si);
    t.querySelector('.tname').textContent = seat.name + (seat.id === myId ? ' (তুমি)' : '');
  });
}
function ensurePeer(peerId, initiator) {
  if (peers.has(peerId)) return peers.get(peerId).pc;
  const pc = new RTCPeerConnection({ iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] });
  peers.set(peerId, { pc });
  if (localStream) localStream.getTracks().forEach(tr => pc.addTrack(tr, localStream));
  else { pc.addTransceiver('video', { direction: 'recvonly' }); pc.addTransceiver('audio', { direction: 'recvonly' }); }
  pc.onicecandidate = e => { if (e.candidate) send({ type: 'signal', to: peerId, data: { ice: e.candidate } }); };
  pc.ontrack = e => {
    const tile = document.querySelector('.tile[data-peer="' + peerId + '"] video');
    if (tile && !blocked.has(peerId)) { tile.srcObject = e.streams[0]; tile.style.display = ''; }
  };
  if (initiator) {
    pc.createOffer().then(o => pc.setLocalDescription(o)).then(() => {
      send({ type: 'signal', to: peerId, data: { sdp: pc.localDescription } });
    }).catch(() => {});
  }
  return pc;
}
async function handleSignal(from, data) {
  const pc = ensurePeer(from, false);
  try {
    if (data.sdp) {
      await pc.setRemoteDescription(data.sdp);
      if (data.sdp.type === 'offer') {
        const ans = await pc.createAnswer();
        await pc.setLocalDescription(ans);
        send({ type: 'signal', to: from, data: { sdp: pc.localDescription } });
      }
    } else if (data.ice) await pc.addIceCandidate(data.ice);
  } catch {}
}
function ensureMesh() {
  if (!room || room.status !== 'playing') return;
  const mySeat = room.seats.findIndex(s => s.id === myId);
  room.seats.forEach((seat, si) => {
    if (seat.id === myId || seat.isBot) return;
    ensurePeer(seat.id, mySeat < si);
  });
}
function closePeers() { peers.forEach(({ pc }) => { try { pc.close(); } catch {} }); peers.clear(); tileKey = ''; }

/* ---------- game state ---------- */
const DICE_FACES = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
function showGame() { $('lobby').classList.add('hidden'); $('game').classList.remove('hidden'); }
function showLobby() {
  $('game').classList.add('hidden'); $('lobby').classList.remove('hidden');
  $('queueBox').classList.add('hidden'); $('inviteBox').classList.add('hidden');
  $('winBox').classList.add('hidden');
  send({ type: 'leaderboard' }); renderWallet();
}
function handle(msg) {
  switch (msg.type) {
    case 'hello': myId = msg.id; break;
    case 'queue': $('queueText').textContent = 'Player খোঁজা হচ্ছে… ' + msg.waiting + '/' + msg.needed + ' জন এসেছে'; break;
    case 'inviteCreated':
      inviteCode = msg.code;
      $('inviteCode').textContent = msg.code;
      $('inviteBox').classList.remove('hidden');
      break;
    case 'error': toast('⚠️ ' + msg.text); break;
    case 'reported': toast('✅ Report জমা হয়েছে'); break;
    case 'leaderboard': {
      const list = msg.list || [];
      $('leaderList').innerHTML = list.length
        ? list.map((r, i) => '<li>' + (i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : '') + ' ' + escapeHtml(r.name) + ' — ' + r.wins + ' জয়</li>').join('')
        : '<li class="muted">এখনো কেউ জেতেনি — প্রথম জয়টা তোমার হোক!</li>';
      break;
    }
    case 'chat': addChat(msg.name, msg.text); break;
    case 'emoji': floatEmoji(msg.emoji); addChat(msg.name, msg.emoji); break;
    case 'signal': handleSignal(msg.from, msg.data); break;
    case 'state': onState(msg.room); break;
  }
}
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function onState(r) {
  const prev = room; room = r;
  const mySeat = r.seats.findIndex(s => s.id === myId);
  if (r.status === 'waiting') {
    if (r.code) {
      inviteCode = r.code;
      $('inviteCode').textContent = r.code;
      $('inviteBox').classList.remove('hidden');
      $('inviteSeats').textContent = r.seats.map(s => s.name || 'খালি আসন').join(' • ');
      if (r.entry > profile.coins && mySeat > 0) toast('⚠️ Entry fee ' + r.entry + ' coins — তোমার coins কম!');
    }
    return;
  }
  showGame();
  $('matchInfo').textContent = (r.mode === 'quick' ? 'Quick' : 'Classic') + ' • ' + r.players + 'P' + (r.entry ? ' • Prize 🪙' + r.prize : ' • Free');
  if (countedRoom !== r.id) { countedRoom = r.id; profile.games++; profile.xp += 10; saveProfile(); }
  if (r.entry > 0 && deductedRoom !== r.id) { deductedRoom = r.id; profile.coins -= r.entry; saveProfile(); }
  renderTiles(); renderTokens(); ensureMesh();
  const diceEl = $('dice');
  if (r.dice) {
    if (!prev || prev.dice !== r.dice || (r.lastEvent && r.lastEvent.kind === 'roll')) {
      diceEl.classList.remove('rolling'); void diceEl.offsetWidth; diceEl.classList.add('rolling'); sfx.roll();
    }
    diceEl.textContent = DICE_FACES[r.dice - 1];
  } else diceEl.textContent = '🎲';
  if (r.lastEvent && r.lastEvent.kind === 'move' && (!prev || prev.lastEvent !== r.lastEvent)) {
    if (r.lastEvent.captured && r.lastEvent.captured.length) { sfx.capture(); toast('⚔️ গুটি কাটা হয়েছে!'); }
    else sfx.move();
  }
  const turnSeat = r.seats[r.turn];
  if (r.status === 'finished') {
    const iWon = r.winner === mySeat;
    $('winText').textContent = iWon ? '🎉 তুমি জিতেছ!' : '🏆 ' + r.seats[r.winner].name + ' জিতেছে';
    $('winPrize').textContent = iWon && r.prize ? 'Prize: 🪙' + r.prize + ' coins' : '';
    $('winBox').classList.remove('hidden');
    $('statusLine').textContent = 'Match শেষ';
    if (awardedRoom !== r.id) {
      awardedRoom = r.id;
      if (iWon) { profile.wins++; profile.xp += 50; profile.coins += r.prize; profile.gems += 1; sfx.win(); confetti(); }
      saveProfile();
    }
  } else {
    $('winBox').classList.add('hidden');
    $('statusLine').textContent = r.turn === mySeat
      ? (r.phase === 'roll' ? '👉 তোমার চাল — Dice ফেলো!' : '👉 গুটি বেছে নাও (ঝলমলে গুটি)')
      : '⏳ ' + turnSeat.name + '-এর চাল…';
  }
  $('rollBtn').disabled = !(r.status === 'playing' && r.turn === mySeat && r.phase === 'roll');
  $('rollBtn').style.opacity = $('rollBtn').disabled ? .45 : 1;
}
function confetti() {
  const box = $('confetti'); box.innerHTML = '';
  for (let i = 0; i < 60; i++) {
    const d = document.createElement('div'); d.className = 'conf';
    d.style.left = Math.random() * 100 + '%';
    d.style.background = COLORS[i % 4];
    d.style.animationDelay = (Math.random() * .8) + 's';
    box.appendChild(d);
  }
  setTimeout(() => box.innerHTML = '', 3800);
}

/* ---------- controls / chat / emoji ---------- */
$('rollBtn').onclick = () => send({ type: 'roll' });
$('leaveBtn').onclick = () => { send({ type: 'leave' }); closePeers(); room = null; showLobby(); };
$('againBtn').onclick = () => { closePeers(); room = null; showLobby(); $('publicBtn').click(); };
$('homeBtn').onclick = () => { send({ type: 'leave' }); closePeers(); room = null; showLobby(); };
$('camBtn').onclick = () => {
  if (!localStream) return toast('Camera চালু নেই');
  const t = localStream.getVideoTracks()[0]; if (!t) return;
  t.enabled = !t.enabled; $('camBtn').classList.toggle('off', !t.enabled);
};
$('micBtn').onclick = () => {
  if (!localStream) return toast('Mic চালু নেই');
  const t = localStream.getAudioTracks()[0]; if (!t) return;
  t.enabled = !t.enabled; $('micBtn').classList.toggle('off', !t.enabled);
};
$('chatBtn').onclick = () => $('chatBox').classList.toggle('hidden');
function addChat(name, text) {
  const log = $('chatLog');
  const d = document.createElement('div');
  d.innerHTML = '<b>' + escapeHtml(name) + ':</b> ' + escapeHtml(text);
  log.appendChild(d); log.scrollTop = log.scrollHeight;
}
$('chatSend').onclick = () => {
  const v = $('chatInput').value.trim(); if (!v) return;
  send({ type: 'chat', text: v }); $('chatInput').value = '';
};
$('chatInput').addEventListener('keydown', e => { if (e.key === 'Enter') $('chatSend').click(); });
const EMOJIS = ['😀', '😂', '😎', '🔥', '👏', '😱', '❤️', '🎲'];
$('emojiRow').innerHTML = EMOJIS.map(e => '<button>' + e + '</button>').join('');
$('emojiRow').addEventListener('click', e => { if (e.target.tagName === 'BUTTON') send({ type: 'emoji', emoji: e.target.textContent }); });
function floatEmoji(e) {
  const d = document.createElement('div'); d.className = 'floatEmoji'; d.textContent = e;
  d.style.left = (20 + Math.random() * 60) + 'vw'; d.style.bottom = '120px';
  document.body.appendChild(d); setTimeout(() => d.remove(), 1900);
}
renderWallet();
