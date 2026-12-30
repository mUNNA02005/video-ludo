'use strict';
const $ = id => document.getElementById(id);
/* Premium board palette (owner reference style, original shades):
   saturated red / green / yellow / royal-blue yards, refined deep. */
const COLORS = ['#ed1c24', '#009444', '#ffcc00', '#159bd7'];
/* yard frame colours (reference image): blue yard is dark navy
   while its home column/token blue is bright sky blue */
const YARD_COLORS = ['#ed1c24', '#008f3e', '#ffcc00', '#174a6e'];
/* light/dark shades per colour for the metallic pin token gem */
const COLOR_LIGHT = ['#ff5a5a', '#2fbf71', '#ffe14d', '#5cc3f0'];
const COLOR_DARK = ['#a50d14', '#005c28', '#c79a00', '#0b5f8a'];
const COLOR_NAMES = ['লাল', 'সবুজ', 'হলুদ', 'নীল'];
/* Direction: tokens advance via the LEFT side first (owner's fix).
   Red leaves base at [1,6] (left arm, one square further forward
   than the classic spot — owner's fix), goes right along y=6, up the
   left column of the top arm [6,5]->[6,0], across the top, down the
   right side, across the bottom, back up the left. Must match
   server.js TRACK exactly. Starts: red 1, green 14, yellow 27, blue 40.
   Yards (owner reference): red TL, green TR, yellow BR, blue BL.
   Progress: 0..50 main track, 51..55 home column, 56 finished. */
const OFFSETS = [1, 14, 27, 40];
const SAFE = new Set([1, 9, 14, 22, 27, 35, 40, 48]);
const PATH = [
  [0,6],[1,6],[2,6],[3,6],[4,6],[5,6],
  [6,5],[6,4],[6,3],[6,2],[6,1],[6,0],
  [7,0],[8,0],
  [8,1],[8,2],[8,3],[8,4],[8,5],
  [9,6],[10,6],[11,6],[12,6],[13,6],[14,6],
  [14,7],[14,8],
  [13,8],[12,8],[11,8],[10,8],[9,8],
  [8,9],[8,10],[8,11],[8,12],[8,13],[8,14],
  [7,14],[6,14],
  [6,13],[6,12],[6,11],[6,10],[6,9],
  [5,8],[4,8],[3,8],[2,8],[1,8],[0,8],
  [0,7]
];
const HOME_COL = [
  [[1,7],[2,7],[3,7],[4,7],[5,7]],       // red (TL): left arm middle row ->
  [[7,1],[7,2],[7,3],[7,4],[7,5]],       // green (TR): top arm middle column v
  [[13,7],[12,7],[11,7],[10,7],[9,7]],   // yellow (BR): right arm middle row <-
  [[7,13],[7,12],[7,11],[7,10],[7,9]]    // blue (BL): bottom arm middle column ^
];
/* Base tokens in ONE LINE in the name strip (owner 2026-12-29):
   name sits at the left of the yard's frame strip (top strip for
   top yards, bottom strip for bottom yards) and the small pins
   line up beside it, never over the video face. Quick mode's
   2 tokens take the middle two slots of the line. */
const BASE_SLOTS = [
  [[3.05,.82],[3.77,.82],[4.49,.82],[5.21,.82]],        // red TL, top strip
  [[12.05,.82],[12.77,.82],[13.49,.82],[14.21,.82]],    // green TR, top strip
  [[12.05,14.82],[12.77,14.82],[13.49,14.82],[14.21,14.82]],// yellow BR, bottom strip
  [[3.05,14.82],[3.77,14.82],[4.49,14.82],[5.21,14.82]] // blue BL, bottom strip
];

/* Silver pin token (owner reference image style, original SVG):
   white/silver teardrop pin, coloured round centre, coloured base
   ring. Settings variants (classic pawn / gem orb) are extra groups
   toggled by CSS, default is the pin. */
const TOKEN_SVG = '<svg viewBox="0 0 60 86" aria-hidden="true">' +
  '<g class="tok-pin">' +
  '<ellipse class="pin-shadow" cx="30" cy="79" rx="21" ry="5"/>' +
  '<ellipse class="pin-base" cx="30" cy="72" rx="22" ry="10"/>' +
  '<ellipse class="pin-base-in" cx="30" cy="71" rx="15" ry="6.4"/>' +
  '<path class="pin-body" d="M30 72 C19 56 10.5 46 10.5 31 A19.5 19.5 0 1 1 49.5 31 C49.5 46 41 56 30 72 Z"/>' +
  '<path class="pin-shade" d="M38 14 A19.5 19.5 0 0 1 49.5 31 C49.5 46 41 56 30 72 C36 54 41 34 38 14 Z"/>' +
  '<circle class="pin-centre" cx="30" cy="30" r="11.5"/>' +
  '<ellipse class="pin-shine" cx="22" cy="19" rx="5" ry="3.2" transform="rotate(-30 22 19)"/>' +
  '<ellipse class="pin-centre-shine" cx="25.5" cy="25" rx="3.4" ry="2.2" transform="rotate(-30 25.5 25)"/>' +
  '</g>' +
  '<g class="tok-pawn">' +
  '<ellipse class="pin-shadow" cx="30" cy="79" rx="21" ry="5"/>' +
  '<ellipse class="pawn-base" cx="30" cy="72" rx="22" ry="9"/>' +
  '<path class="pawn-cone" d="M14 70 L23 38 Q30 34 37 38 L46 70 Q30 76 14 70 Z"/>' +
  '<circle class="pawn-ball" cx="30" cy="22" r="15"/>' +
  '<ellipse class="pin-shine" cx="24" cy="15" rx="4.6" ry="3" transform="rotate(-30 24 15)"/>' +
  '</g>' +
  '<g class="tok-orb">' +
  '<ellipse class="pin-shadow" cx="30" cy="79" rx="19" ry="4.6"/>' +
  '<ellipse class="pin-base" cx="30" cy="72" rx="19" ry="8"/>' +
  '<circle class="orb-ball" cx="30" cy="38" r="24"/>' +
  '<ellipse class="pin-shine" cx="20" cy="25" rx="7" ry="4.4" transform="rotate(-30 20 25)"/>' +
  '</g></svg>';
/* Dice rolls below the current player's face (owner request):
   bottom frame strip for top yards; for bottom yards just above
   the name/token strip on the left, so it never covers the face,
   the name, or the base-token line. CSS positions it. */
const DICE_CORNER = ['tl', 'tr', 'br', 'bl']; // by colour
function placeDice(color) {
  const d = $('dice'); if (!d) return;
  const corner = DICE_CORNER[color] || 'tl';
  if (d.dataset.corner !== corner) {
    d.dataset.corner = corner;
    const wrap = $('boardWrap');
    if (wrap) wrap.dataset.diceCorner = corner;
  }
  d.classList.remove('hidden');
}

/* ---------- profile (localStorage) ---------- */
let profile;
try { profile = JSON.parse(localStorage.getItem('vl_profile')) || null; } catch { profile = null; }
if (!profile) profile = { name: '', avatar: '🦁', coins: 1000, gems: 10, xp: 0, wins: 0, games: 0, lastDaily: '', theme: 'classic', dice: 'classic', owned: ['classic'] };
/* Older saved profiles may miss newer fields (e.g. owned): fill
   defaults so a missing field can never crash the whole script
   before the lobby/match handlers are wired. */
if (!profile || typeof profile !== 'object' || Array.isArray(profile)) profile = {};
profile = Object.assign({ name: '', avatar: '🦁', coins: 1000, gems: 10, xp: 0, wins: 0, games: 0, lastDaily: '', theme: 'classic', dice: 'classic', owned: ['classic'] }, profile);
/* Full audit 2026-12-30: a corrupt/old saved profile (wrong types,
   e.g. avatarImg:123) crashed renderWallet before initGate, leaving
   a stuck splash. Normalise every field's type, never trust storage. */
if (!Array.isArray(profile.owned)) profile.owned = ['classic'];
profile.owned = profile.owned.filter(x => typeof x === 'string');
['coins', 'gems', 'xp', 'wins', 'games'].forEach(k => {
  const n = Number(profile[k]);
  profile[k] = Number.isFinite(n) && n >= 0 ? Math.floor(n) : (k === 'coins' ? 1000 : k === 'gems' ? 10 : 0);
});
profile.name = typeof profile.name === 'string' ? profile.name.slice(0, 24) : '';
profile.avatar = typeof profile.avatar === 'string' && profile.avatar ? profile.avatar : '🦁';
profile.lastDaily = typeof profile.lastDaily === 'string' ? profile.lastDaily : '';
if (!['classic', 'royal', 'ocean', 'forest'].includes(profile.theme)) profile.theme = 'classic';
if (!['classic', 'gold', 'neon'].includes(profile.dice)) profile.dice = 'classic';
if (!(typeof profile.avatarImg === 'string' && profile.avatarImg.startsWith('data:image/'))) delete profile.avatarImg;
function saveProfile() { localStorage.setItem('vl_profile', JSON.stringify(profile)); renderWallet(); }
function level() { return 1 + Math.floor(profile.xp / 200); }
function renderWallet() {
  $('coinBal').textContent = profile.coins;
  $('gemBal').textContent = profile.gems;
  $('coinBal2').textContent = '🪙 ' + profile.coins;
  $('statsLine').textContent = 'Lv ' + level() + ' • জয় ' + profile.wins + '/' + profile.games;
  if ($('homeAvatar')) $('homeAvatar').textContent = (profile.name || 'Player').trim().split(/\s+/).slice(0,2).map(w => w[0]).join('').toUpperCase() || 'P';
  if ($('homeName')) $('homeName').textContent = profile.name || 'Player';
  if ($('profileAvatarPreview')) $('profileAvatarPreview').textContent = profile.avatar || '🦁';
  const hasImg = !!(profile.avatarImg && profile.avatarImg.startsWith('data:image/'));
  [['homeAvatarImg','homeAvatar'],['profileAvatarImg','profileAvatarPreview']].forEach(([im,tx]) => {
    if ($(im)) { if (hasImg) $(im).src = profile.avatarImg; $(im).classList.toggle('hidden', !hasImg); }
    if ($(tx)) $(tx).style.visibility = hasImg ? 'hidden' : '';
  });
  if ($('removeAvatarImgBtn')) $('removeAvatarImgBtn').classList.toggle('hidden', !hasImg);
  document.querySelectorAll('#avatarChoices button').forEach(b =>
    b.classList.toggle('on', b.dataset.avatar === (profile.avatar || '🦁')));
  const today = new Date().toDateString();
  $('dailyBtn').disabled = profile.lastDaily === today;
  $('dailyBtn').textContent = profile.lastDaily === today ? '🎡 আজকের coins নেওয়া হয়েছে' : '🎡 Daily free coins';
}
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.remove('hidden'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.add('hidden'), 3200); }
/* ---------- step-by-step game screens ----------
   Splash -> Profile -> Camera -> Home -> Mode -> Matchmaking/
   Waiting -> Board -> Result. One screen at a time, like a real
   game; shop/daily/leaderboard are their own screens. */
const SCREEN_IDS = ['splash', 'profileScreen', 'gate', 'lobby', 'modeScreen',
  'matchScreen', 'waitingScreen', 'shopScreen', 'dailyScreen', 'leaderScreen',
  'game', 'resultScreen', 'developerScreen'];
let currentScreen = 'splash';
function showScreen(id) {
  /* ROOT-CAUSE FIX (screen jumping every move, 2026-12-29): onState
     calls showGame() on EVERY server state (each roll/move/bot turn).
     Re-running the screenIn entrance animation + scrollTo there made
     the whole board slide/fade on every move (measured headless:
     20 animation restarts in 18s, board shifting 27.5px). Showing
     the screen that is already visible must be a no-op: no
     animation restart, no scroll, no class churn. The entrance
     animation runs only on a real screen change. */
  const el = $(id);
  if (id === currentScreen && el && !el.classList.contains('hidden')) return;
  currentScreen = id;
  SCREEN_IDS.forEach(x => { const s = $(x); if (s) s.classList.toggle('hidden', x !== id); });
  if (el) { el.classList.remove('screenIn'); void el.offsetWidth; el.classList.add('screenIn'); }
  window.scrollTo(0, 0);
}
/* Write text only when it actually changes, so a state update that
   repeats the same status/name cannot trigger layout work. */
function setText(el, text) { if (el && el.textContent !== text) el.textContent = text; }

/* ---------- professional sound pack (WebAudio, no files, free) ----------
   Royal Adda Night palette: wooden dice, soft token ticks, drum thump
   on capture, sparkle on six, bell on safe square, turn ding, friend
   pop, win fanfare + coin jingle, quiet button tap. Master gain keeps
   everything gentle; mute toggle is remembered. AudioContext is only
   created/resumed after a user gesture (autoplay policy). */
let audioCtx = null, masterGain = null;
let soundOn = localStorage.getItem('vl_sound') !== 'off';
/* user settings (persisted): volume, vibration, token style,
   language, camera/mic/speaker defaults. Theme/dice live in profile. */
let settings = { volume: 55, vibrate: true, token: 'pin', lang: 'bn',
                 camDef: true, micDef: true, speakerDef: true };
try { const s = JSON.parse(localStorage.getItem('vl_settings')); if (s && typeof s === 'object' && !Array.isArray(s)) Object.assign(settings, s); } catch {}
{ const v = Number(settings.volume);
  settings.volume = Number.isFinite(v) ? Math.min(100, Math.max(0, v)) : 55;
  if (!['pin', 'pawn', 'orb'].includes(settings.token)) settings.token = 'pin';
  if (!['bn', 'en'].includes(settings.lang)) settings.lang = 'bn';
  ['vibrate', 'camDef', 'micDef', 'speakerDef'].forEach(k => { settings[k] = settings[k] !== false; }); }
function saveSettings() { localStorage.setItem('vl_settings', JSON.stringify(settings)); }
function buzz(pattern) {
  if (settings.vibrate && navigator.vibrate) { try { navigator.vibrate(pattern); } catch {} }
}
function ensureAudio() {
  if (!soundOn) return null;
  try {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      masterGain = audioCtx.createGain();
      masterGain.gain.value = settings.volume / 100 * 0.9; // user volume
      const comp = audioCtx.createDynamicsCompressor();
      masterGain.connect(comp).connect(audioCtx.destination);
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  } catch { return null; }
}
document.addEventListener('pointerdown', () => ensureAudio(), { passive: true });
function tone(freq, dur, opts) {
  const ctx = ensureAudio(); if (!ctx) return;
  const o = opts || {};
  const t0 = ctx.currentTime + (o.delay || 0);
  const osc = ctx.createOscillator(), g = ctx.createGain();
  osc.type = o.type || 'sine';
  osc.frequency.setValueAtTime(freq, t0);
  if (o.slideTo) osc.frequency.exponentialRampToValueAtTime(o.slideTo, t0 + dur);
  const peak = o.gain || 0.12;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(peak, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(masterGain);
  osc.start(t0); osc.stop(t0 + dur + 0.05);
}
/* short filtered noise burst = wood/plastic knock (dice, token tick) */
function knock(delay, freq, gain, dur) {
  const ctx = ensureAudio(); if (!ctx) return;
  const t0 = ctx.currentTime + (delay || 0);
  const len = Math.max(1, Math.floor(ctx.sampleRate * (dur || 0.05)));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
  bp.frequency.value = freq || 1800; bp.Q.value = 1.1;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain || 0.16, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + (dur || 0.05));
  src.connect(bp).connect(g).connect(masterGain);
  src.start(t0);
}
const sfx = {
  /* wooden dice: normal roll knocks, then a final knock */
  roll: () => { [0,.10,.20,.30,.40,.50,.60,.70].forEach((t,i)=>
                  knock(t, 1400 + Math.random() * 900, 0.10 - i*0.006, 0.04));
                knock(.83, 900, 0.20, 0.07); tone(190, 0.10, { type: 'triangle', gain: 0.10, delay: .83, slideTo: 130 }); },
  /* one soft tick per square travelled */
  step: (n) => { const steps = Math.min(6, Math.max(1, n || 1));
                 for (let i = 0; i < steps; i++) knock(i * 0.09, 2100, 0.11, 0.035); },
  move: () => knock(0, 2100, 0.11, 0.035),
  leaveBase: () => { knock(0, 1200, 0.14, 0.05); tone(523, 0.14, { type: 'triangle', gain: 0.10, delay: 0.05 }); },
  /* capture: funny "dhoppas!" — fat thud, slap, then a boing that
     wobbles down like a cartoon spring */
  capture: () => { tone(170, 0.30, { type: 'sine', gain: 0.34, slideTo: 48 });
                   knock(0, 420, 0.26, 0.10);
                   knock(0.02, 1600, 0.12, 0.04);
                   tone(320, 0.16, { type: 'square', gain: 0.045, delay: 0.05, slideTo: 640 });
                   tone(640, 0.22, { type: 'square', gain: 0.04, delay: 0.20, slideTo: 240 });
                   tone(240, 0.18, { type: 'triangle', gain: 0.07, delay: 0.38, slideTo: 130 }); },
  /* attitude "hah hah!" when a six brings a token out: three short
     formant-ish saw bursts with falling pitch (synthesized, no voice) */
  laugh: () => { [0, 0.17, 0.34].forEach((d, i) => {
                   tone(560 - i * 60, 0.13, { type: 'sawtooth', gain: 0.055, delay: d, slideTo: 330 - i * 30 });
                   tone(1120 - i * 120, 0.10, { type: 'square', gain: 0.022, delay: d, slideTo: 700 - i * 60 });
                   knock(d, 900, 0.05, 0.03);
                 });
                 tone(880, 0.16, { type: 'triangle', gain: 0.07, delay: 0.52 });
                 tone(1175, 0.22, { type: 'triangle', gain: 0.07, delay: 0.62 }); },
  /* rolling a six: sparkle chime arpeggio */
  six: () => [880, 1108, 1318, 1760].forEach((f, i) => tone(f, 0.22, { type: 'triangle', gain: 0.09, delay: i * 0.07 })),
  /* safe/star square: bright positive "ta-ding!" major chime */
  safe: () => { [784, 1046, 1318].forEach((f, i) => tone(f, 0.34, { type: 'triangle', gain: 0.10, delay: i * 0.08 }));
                tone(2093, 0.40, { gain: 0.04, delay: 0.16 });
                knock(0.02, 3200, 0.05, 0.03); },
  finishToken: () => [784, 1046].forEach((f, i) => tone(f, 0.25, { type: 'triangle', gain: 0.10, delay: i * 0.10 })),
  /* your turn: gentle two-note ding */
  turn: () => { tone(784, 0.16, { type: 'triangle', gain: 0.09 }); tone(1046, 0.22, { type: 'triangle', gain: 0.09, delay: 0.11 }); },
  /* friend joined the waiting room: happy pop */
  joined: () => { tone(520, 0.12, { type: 'sine', gain: 0.14, slideTo: 880 });
                  tone(1175, 0.18, { type: 'triangle', gain: 0.08, delay: 0.10 }); },
  start: () => [392, 523, 659].forEach((f, i) => tone(f, 0.20, { type: 'triangle', gain: 0.10, delay: i * 0.10 })),
  /* win: fanfare + coin jingle */
  win: () => { [523, 659, 784, 1046, 784, 1046].forEach((f, i) => tone(f, 0.30, { type: 'triangle', gain: 0.13, delay: i * 0.15 }));
               for (let i = 0; i < 7; i++) tone(1500 + Math.random() * 900, 0.12, { gain: 0.05, delay: 0.55 + i * 0.09 }); },
  coin: () => { tone(988, 0.10, { type: 'triangle', gain: 0.10 }); tone(1319, 0.18, { type: 'triangle', gain: 0.10, delay: 0.09 }); },
  tap: () => knock(0, 2600, 0.05, 0.025)
};
function renderSoundToggles() {
  document.querySelectorAll('.soundToggle').forEach(b => {
    b.classList.toggle('off', !soundOn);
    b.setAttribute('aria-pressed', soundOn ? 'true' : 'false');
  });
}
document.querySelectorAll('.soundToggle').forEach(b => b.onclick = () => {
  soundOn = !soundOn;
  localStorage.setItem('vl_sound', soundOn ? 'on' : 'off');
  renderSoundToggles();
  if (soundOn) { ensureAudio(); sfx.tap(); }
  toast(soundOn ? '🔊 Sound চালু' : '🔇 Sound বন্ধ');
});
renderSoundToggles();
/* quiet tap on every button (specific event sounds play on top) */
document.addEventListener('click', e => {
  if (e.target.closest && e.target.closest('.btn') && !e.target.closest('.soundToggle')) sfx.tap();
}, true);

/* ---------- camera permission: ask once, never re-ask ----------
   Permanent permission is controlled by the BROWSER per site+browser
   (code cannot force it): tapping Allow in Chrome on this exact site
   should persist. What code CAN do, and does here:
   - query navigator.permissions first; only auto-start the camera
     silently when the browser says 'granted' (no popup, no gate);
   - NEVER fire getUserMedia on page load while state is 'prompt'
     (the old code did that for returning players, so a one-time
     Allow made the browser popup appear again on every visit);
   - one single-flight getUserMedia, stream reused across screens
     and matches, tracks never stopped between screens;
   - remember the player's cam/mic on/off choice and only request
     the devices they actually want on;
   - gate screen only on first visit / 'prompt' / 'denied', with
     recovery steps for denied. */
let localStream = null;
let acquirePromise = null; // single-flight: concurrent callers share one request
let permWatchStarted = false;
/* Manual media controls: own camera, own mic, hearing others
   (speaker). Speaker state is remembered; cam/mic follow the live
   WebRTC tracks so the in-game buttons stay in sync (no media bar on the landing; toggles live in-game only). */
let speakerOn = localStorage.getItem('vl_speaker') ? localStorage.getItem('vl_speaker') !== 'off' : settings.speakerDef;
function mediaState() {
  const vt = localStream && localStream.getVideoTracks()[0];
  const at = localStream && localStream.getAudioTracks()[0];
  return { cam: !!(vt && vt.enabled), mic: !!(at && at.enabled), speaker: speakerOn };
}
function renderMediaControls() {
  const st = mediaState();
  document.querySelectorAll('[data-media]').forEach(b => {
    const on = st[b.dataset.media];
    b.classList.toggle('off', !on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}
function applySpeaker() {
  document.querySelectorAll('.tile.corner').forEach(t => {
    const v = t.querySelector('video'); if (!v) return;
    const peer = t.dataset.peer || '';
    v.muted = !speakerOn || blocked.has(peer) || t.classList.contains('me');
  });
}
async function toggleMedia(kind) {
  if (kind === 'speaker') {
    speakerOn = !speakerOn;
    localStorage.setItem('vl_speaker', speakerOn ? 'on' : 'off');
    applySpeaker(); renderMediaControls();
    toast(speakerOn ? 'Speaker চালু — অন্যদের কথা শুনবে' : 'Speaker বন্ধ — অন্যদের কথা শুনবে না');
    return;
  }
  const t = localStream && (kind === 'cam'
    ? localStream.getVideoTracks()[0] : localStream.getAudioTracks()[0]);
  if (!t || t.readyState === 'ended') {
    /* No live track (never acquired, preference was off, or the OS
       ended it): this tap is the user gesture, acquire just this
       device once and merge it into the existing stream. */
    try {
      if (kind === 'cam') settings.camDef = true; else settings.micDef = true;
      saveSettings();
      await acquireMedia(kind === 'cam' ? { cam: true } : { mic: true });
      if (room) renderTiles();
      toast(kind === 'cam' ? 'Camera চালু হয়েছে' : 'Mic চালু হয়েছে');
    } catch { toast('⚠️ অনুমতি পাওয়া যায়নি — Chrome-এর 🔒 Permissions → Camera/Microphone → Allow করো'); }
    renderMediaControls();
    return;
  }
  /* Toggle by enabled only — never stop() the track, so turning it
     back on (this match or the next) needs no new permission ask.
     The choice is saved: next visit only wanted devices are asked. */
  t.enabled = !t.enabled;
  if (kind === 'cam') settings.camDef = t.enabled; else settings.micDef = t.enabled;
  saveSettings();
  renderMediaControls();
  toast(kind === 'cam'
    ? (t.enabled ? 'Camera চালু' : 'Camera বন্ধ — অন্যরা তোমাকে দেখবে না')
    : (t.enabled ? 'Mic চালু' : 'Mic mute — অন্যরা তোমার কথা শুনবে না'));
}
document.querySelectorAll('[data-media]').forEach(b =>
  b.onclick = () => toggleMedia(b.dataset.media));
let lobbyEntered = false;
const pendingJoin = (() => {
  const j = new URLSearchParams(location.search).get('join') ||
    (location.pathname.match(/^\/room\/([A-Za-z0-9]+)/) || [])[1] ||
    (location.hash.match(/join=([A-Za-z0-9]+)/) || [])[1];
  return j ? j.toUpperCase() : null;
})();
let joinSent = false;
function liveTrack(kind) {
  if (!localStream) return null;
  const t = kind === 'cam' ? localStream.getVideoTracks()[0]
                           : localStream.getAudioTracks()[0];
  return t && t.readyState === 'live' ? t : null;
}
async function requestMedia(wantCam, wantMic) {
  /* Full face, no zoom (owner 2026-12-29): ask for the camera's
     WIDE native 4:3 frame. A square request makes phones crop the
     sensor to a square = zoomed-in, cut-off face. CSS shows the
     whole 4:3 frame inside the square yard (object-fit:contain),
     so the full face + headroom is always visible. Constraints are
     identical on every request — changing them is another way
     browsers decide to ask again. */
  const stream = await navigator.mediaDevices.getUserMedia({
    video: wantCam ? { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 },
             aspectRatio: { ideal: 4 / 3 }, frameRate: { ideal: 24, max: 30 } } : false,
    audio: wantMic ? { echoCancellation: true, noiseSuppression: true } : false
  });
  for (const t of stream.getVideoTracks()) {
    t.enabled = settings.camDef;
    /* Pin digital zoom to 1x where the device supports it (some
       phones default above 1). Guarded: unsupported = normal lens. */
    try {
      const caps = t.getCapabilities ? t.getCapabilities() : null;
      if (caps && caps.zoom) {
        const oneX = Math.max(caps.zoom.min || 1, Math.min(1, caps.zoom.max || 1));
        await t.applyConstraints({ advanced: [{ zoom: oneX }] });
      }
    } catch {}
  }
  stream.getAudioTracks().forEach(t => t.enabled = settings.micDef);
  /* If the OS/browser ends a track (call, revoke), reflect it in
     the buttons and offer the camera-on button again instead of
     silently showing a frozen/black tile. */
  stream.getTracks().forEach(t => {
    t.onended = () => {
      renderMediaControls();
    };
    t.onmute = t.onunmute = () => renderMediaControls();
  });
  return stream;
}
function acquireMedia(force) {
  /* Single-flight + reuse: if the wanted live tracks already exist,
     return them; if a request is already running, share it. This
     is the only getUserMedia path in the app, so the browser can
     never be asked twice for the same thing. */
  const wantCam = (force && force.cam) || settings.camDef;
  const wantMic = (force && force.mic) || settings.micDef;
  const needCam = wantCam && !liveTrack('cam');
  const needMic = wantMic && !liveTrack('mic');
  if (!needCam && !needMic) return Promise.resolve(localStream);
  if (acquirePromise) // share the running request; re-check needs after it
    return acquirePromise.then(() => acquireMedia(force));
  acquirePromise = (async () => {
    let stream;
    try {
      stream = await requestMedia(needCam, needMic);
    } catch (e) {
      /* Combined request fails whole if ONE device is denied. If the
         browser says the other device is already granted, take that
         one alone (no new popup) instead of looping to the gate. */
      const states = await permissionStates();
      if (needCam && needMic && states && states.cam === 'granted' && states.mic !== 'granted')
        stream = await requestMedia(true, false);
      else if (needCam && needMic && states && states.mic === 'granted' && states.cam !== 'granted')
        stream = await requestMedia(false, true);
      else throw e;
    }
    if (!localStream) localStream = stream;
    else stream.getTracks().forEach(t => { // merge, keep old tracks alive
      const old = t.kind === 'video' ? localStream.getVideoTracks()[0]
                                     : localStream.getAudioTracks()[0];
      if (old && old.readyState === 'ended') localStream.removeTrack(old);
      if (!localStream.getTracks().includes(t)) localStream.addTrack(t);
    });
    localStorage.setItem('vl_perm', 'granted');
    publishLocalTracks(); // camera turned on mid-match reaches peers
    renderMediaControls();
    return localStream;
  })();
  const clear = () => { acquirePromise = null; };
  acquirePromise.then(clear, clear); // a failed ask may be retried by tap
  return acquirePromise;
}
/* If camera/mic is acquired after peer connections exist, add the
   tracks and renegotiate so other players actually see/hear us. */
function publishLocalTracks() {
  if (!localStream) return;
  peers.forEach(({ pc }, peerId) => {
    let added = false;
    localStream.getTracks().forEach(tr => {
      if (!pc.getSenders().some(s => s.track === tr)) { pc.addTrack(tr, localStream); added = true; }
    });
    if (added) {
      pc.createOffer().then(o => pc.setLocalDescription(o)).then(() => {
        send({ type: 'signal', to: peerId, data: { sdp: pc.localDescription } });
      }).catch(() => {});
    }
  });
}
async function askPermission() {
  /* Only ever called from the player's own tap on the gate. */
  $('allowBtn').disabled = true; $('retryBtn').disabled = true;
  $('gateAsk').classList.add('hidden'); $('gateDenied').classList.add('hidden');
  try {
    await acquireMedia();
    if (liveTrack('cam')) {
      $('previewVideo').srcObject = localStream;
      $('gatePreview').classList.remove('hidden');
    } else enterLobby(); // mic-only partial grant: no preview to show
  } catch (e) {
    localStorage.setItem('vl_perm', 'denied');
    $('gateDenied').classList.remove('hidden');
  } finally {
    $('allowBtn').disabled = false; $('retryBtn').disabled = false;
  }
}
function enterLobby() {
  if (lobbyEntered) { showLobby(); return; }
  lobbyEntered = true;
  connect();
  renderWallet(); renderShop(); renderMediaControls();
  if (pendingJoin && !joinSent) {
    /* invite link: skip home/mode, straight to matchmaking -> waiting */
    $('queueText').textContent = '👥 Invite match-এ join করা হচ্ছে…';
    showScreen('matchScreen');
  } else showScreen('lobby');
}
function chooseNoCam() {
  localStorage.setItem('vl_perm', 'nocam');
  enterLobby();
}
$('allowBtn').onclick = askPermission;
$('retryBtn').onclick = askPermission;
$('enterBtn').onclick = enterLobby;
$('noCamBtn').onclick = chooseNoCam;
$('noCamBtn2').onclick = chooseNoCam;
async function permissionStates() {
  /* { cam, mic } each 'granted'|'denied'|'prompt', or null when the
     query API is unsupported (older Safari/Firefox). Querying never
     shows a popup — it only reads what the browser already decided. */
  try {
    if (!navigator.permissions || !navigator.permissions.query) return null;
    const [cam, mic] = await Promise.all([
      navigator.permissions.query({ name: 'camera' }),
      navigator.permissions.query({ name: 'microphone' })
    ]);
    watchPermissionChanges(cam, mic);
    return { cam: cam.state, mic: mic.state };
  } catch { return null; }
}
function watchPermissionChanges(cam, mic) {
  if (permWatchStarted) return;
  permWatchStarted = true;
  const onChange = async () => {
    renderMediaControls();
    /* Player fixed it in browser settings while sitting on the
       gate: start silently, no extra tap or popup needed. */
    if (currentScreen === 'gate' && !lobbyEntered &&
        (!settings.camDef || cam.state === 'granted') &&
        (!settings.micDef || mic.state === 'granted') &&
        (settings.camDef || settings.micDef)) {
      try { await acquireMedia(); enterLobby(); } catch {}
    }
  };
  try { cam.onchange = onChange; mic.onchange = onChange; } catch {}
}
async function proceedCamera() {
  const saved = localStorage.getItem('vl_perm');
  if (saved === 'nocam') return enterLobby(); // chose camera-free: never ask
  if (!settings.camDef && !settings.micDef) return enterLobby(); // both off by choice
  const states = await permissionStates();
  const wantedGranted = states &&
    (!settings.camDef || states.cam === 'granted') &&
    (!settings.micDef || states.mic === 'granted');
  if (wantedGranted) {
    /* Browser remembers Allow for this site: auto-start, skip the
       gate, no popup. This is the permanent-permission path. */
    try { await acquireMedia(); return enterLobby(); }
    catch { /* granted but device busy/gone: fall through to gate */ }
  } else if (!states && saved === 'granted') {
    /* Query unsupported (e.g. Safari) but he allowed before: one
       silent attempt; the browser decides if a popup is needed. */
    try { await acquireMedia(); return enterLobby(); }
    catch { localStorage.setItem('vl_perm', 'denied'); }
  }
  /* First visit, 'prompt' (incl. one-time Allow that the browser
     forgot), or 'denied': show the gate and wait for HIS tap.
     Crucially do NOT call getUserMedia here — auto-asking on load
     is what made the Allow popup appear bar bar. */
  showScreen('gate');
  $('gatePreview').classList.add('hidden');
  const denied = states &&
    ((settings.camDef && states.cam === 'denied') ||
     (settings.micDef && states.mic === 'denied'));
  $('gateAsk').classList.toggle('hidden', !!denied);
  $('gateDenied').classList.toggle('hidden', !denied);
  if (!denied && saved === 'granted' && $('gateAgainNote'))
    $('gateAgainNote').classList.remove('hidden'); // browser forgot a one-time Allow
}
async function initGate() {
  /* 1) Splash with logo + progress (shorter for invite links) */
  showScreen('splash');
  const steps = ['Loading…', 'Board তৈরি হচ্ছে…', 'Player profile…', 'প্রায় হয়ে গেছে…'];
  let i = 0;
  const tick = setInterval(() => { $('loadText').textContent = steps[Math.min(++i, steps.length - 1)]; }, 320);
  await new Promise(r => setTimeout(r, pendingJoin ? 750 : 1350));
  clearInterval(tick);
  /* 2) Profile step only until a name is saved; invite guests with
        a saved name skip straight through. */
  if (!profile.name) { showScreen('profileScreen'); setTimeout(() => $('nameInput').focus(), 350); return; }
  /* 3) Camera step (skipped silently when permission is remembered) */
  proceedCamera();
}

/* ---------- websocket ---------- */
let ws = null, myId = null, room = null, lastSoundSeq = 0, lastWaitingFriends = 0, deductedRoom = null, awardedRoom = null, countedRoom = null;
let inviteCode = null;
function connect() {
  if (ws && ws.readyState <= 1) return;
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(proto + '//' + location.host);
  ws.onopen = () => {
    sendName();
    ws.send(JSON.stringify({ type: 'leaderboard' }));
    /* flush anything tapped while the socket was still connecting
       (e.g. START MATCH right after the lobby opened) instead of
       silently dropping it and leaving a dead screen */
    const queued = pendingSends; pendingSends = [];
    queued.forEach(o => ws.send(JSON.stringify(o)));
    maybeAutoJoin();
  };
  ws.onmessage = ev => handle(JSON.parse(ev.data));
  ws.onclose = () => { setTimeout(connect, 2500); };
}
let pendingSends = [];
function send(obj) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
  else { pendingSends.push(obj); connect(); }
}
function sendName() {
  const n = $('nameInput').value.trim() || profile.name;
  if (n) { profile.name = n; saveProfile(); } // remembered: invite join is one-tap
  send({ type: 'name', name: n || 'Player' });
}
$('nameInput').value = profile.name || '';
$('nameInput').addEventListener('input', () => { profile.name = $('nameInput').value.trim(); saveProfile(); });
$('nameInput').addEventListener('change', () => { sendName(); maybeAutoJoin(); });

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
$('publicBtn').onclick = () => { if (!checkEntry()) return; sendName(); send({ type: 'queue', ...matchOpts() }); $('queueText').textContent = 'Player খোঁজা হচ্ছে…'; showScreen('matchScreen'); };
$('cancelQueueBtn').onclick = () => { send({ type: 'cancelQueue' }); showLobby(); };
$('startBotsBtn').onclick = () => send({ type: 'startBots' });
$('botBtn').onclick = () => { if (!checkEntry()) return; sendName(); send({ type: 'botMatch', ...matchOpts() }); };
$('passBtn').onclick = () => { sendName(); send({ type: 'passMatch', mode: sel('modeSeg') }); };
/* Play with Friends: one tap -> straight into a waiting match room,
   invite-link popup appears there. No forms, no code. */
let invitePopupShownFor = null;
$('playFriendsBtn').onclick = () => {
  if (!checkEntry()) return;
  sendName();
  invitePopupShownFor = null; lastWaitingFriends = 0;
  send({ type: 'createInvite', ...matchOpts() });
  toast('👥 Match room তৈরি হচ্ছে…');
};
$('startMatchBtn').onclick = () => send({ type: 'startInvite' });
$('startWithBotsBtn').onclick = () => send({ type: 'startInvite', withBots: true });
$('cancelWaitBtn').onclick = () => { send({ type: 'leave' }); closeInviteModal(); closePeers(); room = null; showLobby(); };
$('openInviteBtn').onclick = openInviteModal;
$('closeInviteBtn').onclick = closeInviteModal;
function openInviteModal() {
  if (!inviteCode) return;
  $('inviteLink').value = inviteText().url;
  $('inviteModal').classList.remove('hidden');
}
function closeInviteModal() { $('inviteModal').classList.add('hidden'); }
/* Invite = link only. Opening the link auto-joins the room; no code
   is ever typed or shown to players. */
function inviteText() {
  const url = location.origin + '/?join=' + inviteCode;
  return { url, text: '🎲 Live Ludo খেলতে আসো! মুখোমুখি লুডো, live video-তে — এই link-টা খুললেই সরাসরি আমার match-এ join হয়ে যাবে: ' + url };
}
function showJoinBanner(text, isError) {
  const b = $('joinBanner');
  b.classList.remove('hidden');
  $('joinBannerText').textContent = text;
  $('joinBannerBtns').classList.toggle('hidden', !isError);
}
function maybeAutoJoin() {
  if (!pendingJoin || joinSent || !ws || ws.readyState !== 1) return;
  if (!profile.name) { showScreen('profileScreen'); return; }
  joinSent = true;
  sendName();
  send({ type: 'joinInvite', code: pendingJoin });
}
$('joinFriendsBtn').onclick = () => { $('joinBanner').classList.add('hidden'); $('playFriendsBtn').click(); };
$('joinPublicBtn').onclick = () => { $('joinBanner').classList.add('hidden'); $('publicBtn').click(); };
$('joinBotBtn').onclick = () => { $('joinBanner').classList.add('hidden'); $('botBtn').click(); };
$('whatsappBtn').onclick = () => {
  window.open('https://wa.me/?text=' + encodeURIComponent(inviteText().text), '_blank');
};
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch {}
  try { const ta = document.createElement('textarea'); ta.value = t;
    ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta);
    ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok; } catch { return false; }
}
$('messengerBtn').onclick = async () => {
  toast(await copyText(inviteText().text)
    ? '💙 Copy হয়েছে! Messenger-এ paste করে বন্ধুকে পাঠাও'
    : '⚠️ Copy হয়নি — উপরের link-টা চেপে ধরে copy করো');
};
$('shareInviteBtn').onclick = async () => {
  const { text, url } = inviteText();
  if (navigator.share) { try { await navigator.share({ title: 'Live Ludo', text, url }); } catch {} }
  else toast(await copyText(text) ? 'Invite copy হয়েছে!' : '⚠️ Copy হয়নি — উপরের link-টা চেপে ধরে copy করো');
};
$('copyInviteBtn').onclick = async () => {
  toast(await copyText(inviteText().url) ? '📋 Invite link copy হয়েছে!' : '⚠️ Copy হয়নি — উপরের link-টা চেপে ধরে copy করো');
};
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
  document.body.classList.remove('theme-royal', 'theme-ocean', 'theme-forest');
  if (profile.theme !== 'classic') document.body.classList.add('theme-' + profile.theme);
  const diceWasHidden = $('dice').classList.contains('hidden');
  $('dice').className = 'dice' + (diceWasHidden ? ' hidden' : '');
  $('diceFace').className = 'diceFace' + (profile.dice === 'classic' ? '' : ' skin-' + profile.dice);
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

/* ---------- settings panel ---------- */
const I18N = {
  bn: { sound: 'Game sound', volume: 'Sound volume', vibrate: 'Vibration', theme: 'Board theme',
        dice: 'Dice skin', token: 'Token style', language: 'ভাষা',
        mediaDefaults: 'Camera / mic / speaker defaults',
        settingsNote: 'সব setting এই phone-এ save থাকে, সঙ্গে সঙ্গে কাজ করে।',
        roll: 'Dice ফেলো', leave: '⬅ Leave', namePh: 'তোমার নাম লেখো',
        friends: '👥 Play with Friends<br><span class="small">বন্ধুকে link পাঠিয়ে একসাথে খেলো</span>',
        public: '🌍 Public Match খেলো', bot: '🤖 Computer-এর সঙ্গে খেলো' },
  en: { sound: 'Game sound', volume: 'Sound volume', vibrate: 'Vibration', theme: 'Board theme',
        dice: 'Dice skin', token: 'Token style', language: 'Language',
        mediaDefaults: 'Camera / mic / speaker defaults',
        settingsNote: 'All settings are saved on this phone and apply immediately.',
        roll: 'Roll dice', leave: '⬅ Leave', namePh: 'Write your name',
        friends: '👥 Play with Friends<br><span class="small">Send the link and play together</span>',
        public: '🌍 Play Public Match', bot: '🤖 Play vs Computer' }
};
function applySettings() {
  document.body.classList.remove('token-style-pin', 'token-style-pawn', 'token-style-orb');
  document.body.classList.add('token-style-' + settings.token);
  if (masterGain) masterGain.gain.value = settings.volume / 100 * 0.9;
  const t = I18N[settings.lang] || I18N.bn;
  document.querySelectorAll('[data-i18n]').forEach(el => {
    if (t[el.dataset.i18n]) el.textContent = t[el.dataset.i18n];
  });
  $('rollBtn').textContent = t.roll;
  $('leaveBtn').textContent = t.leave;
  $('nameInput').placeholder = t.namePh;
  $('playFriendsBtn').innerHTML = t.friends;
  $('publicBtn').textContent = t.public;
  $('botBtn').textContent = t.bot;
  renderSettingsPanel();
}
function fillSettingSelect(el, items, current, kind) {
  el.innerHTML = items.map(([id, label, price]) => {
    const owned = profile.owned.includes(kind + ':' + id) || price === 0;
    return '<option value="' + id + '"' + (owned ? '' : ' disabled') + '>' +
      label.replace(/^\S+ /, '') + (owned ? '' : ' (🪙' + price + ')') + '</option>';
  }).join('');
  el.value = current;
}
function renderSettingsPanel() {
  const setT = (id, on) => { const b = $(id); if (!b) return;
    b.classList.toggle('on', !!on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.textContent = on ? 'ON' : 'OFF'; };
  setT('setSound', soundOn); setT('setVibrate', settings.vibrate);
  setT('setCamDef', settings.camDef); setT('setMicDef', settings.micDef);
  setT('setSpeakerDef', settings.speakerDef);
  $('setVolume').value = settings.volume;
  $('setToken').value = settings.token;
  $('setLang').value = settings.lang;
  fillSettingSelect($('setTheme'), THEMES, profile.theme, 'theme');
  fillSettingSelect($('setDice'), DICES, profile.dice, 'dice');
}
document.querySelectorAll('.settingsBtn').forEach(b => b.onclick = () => {
  renderSettingsPanel(); $('settingsModal').classList.remove('hidden');
});
$('closeSettingsBtn').onclick = () => $('settingsModal').classList.add('hidden');
$('settingsModal').addEventListener('click', e => {
  if (e.target === $('settingsModal')) $('settingsModal').classList.add('hidden');
});
$('setSound').onclick = () => document.querySelector('.soundToggle').click();
$('setVolume').oninput = e => {
  settings.volume = +e.target.value; saveSettings();
  if (masterGain) masterGain.gain.value = settings.volume / 100 * 0.9;
};
$('setVolume').onchange = () => { if (soundOn) { ensureAudio(); sfx.tap(); } };
$('setVibrate').onclick = () => { settings.vibrate = !settings.vibrate; saveSettings(); renderSettingsPanel(); buzz(40); };
$('setTheme').onchange = e => { profile.theme = e.target.value; saveProfile(); applyTheme(); renderShop(); };
$('setDice').onchange = e => { profile.dice = e.target.value; saveProfile(); applyTheme(); renderShop(); };
$('setToken').onchange = e => { settings.token = e.target.value; saveSettings(); applySettings(); };
$('setLang').onchange = e => { settings.lang = e.target.value; saveSettings(); applySettings(); };
$('setCamDef').onclick = async () => {
  settings.camDef = !settings.camDef; saveSettings(); renderSettingsPanel();
  const t = liveTrack('cam');
  if (t) { t.enabled = settings.camDef; renderMediaControls(); }
  else if (settings.camDef && lobbyEntered) {
    try { await acquireMedia({ cam: true }); if (room) renderTiles(); }
    catch { toast('⚠️ Camera অনুমতি পাওয়া যায়নি — Chrome-এর 🔒 Permissions থেকে Allow করো'); }
    renderMediaControls();
  }
};
$('setMicDef').onclick = async () => {
  settings.micDef = !settings.micDef; saveSettings(); renderSettingsPanel();
  const t = liveTrack('mic');
  if (t) { t.enabled = settings.micDef; renderMediaControls(); }
  else if (settings.micDef && lobbyEntered) {
    try { await acquireMedia({ mic: true }); }
    catch { toast('⚠️ Mic অনুমতি পাওয়া যায়নি — Chrome-এর 🔒 Permissions থেকে Allow করো'); }
    renderMediaControls();
  }
};
$('setSpeakerDef').onclick = () => {
  settings.speakerDef = !settings.speakerDef; saveSettings();
  speakerOn = settings.speakerDef;
  localStorage.setItem('vl_speaker', speakerOn ? 'on' : 'off');
  applySpeaker(); renderMediaControls(); renderSettingsPanel();
};
applySettings();

/* ---------- board ---------- */
function buildBoard() {
  const board = $('board'); board.innerHTML = '';
  /* yard colour by corner (owner reference): red TL, green TR,
     yellow BR, blue BL */
  const yardOf = (x, y) => (x < 6 && y < 6) ? 0 : (x > 8 && y < 6) ? 1
    : (x > 8 && y > 8) ? 2 : (x < 6 && y > 8) ? 3 : -1;
  const ARROWS = { '0,7': ['→', 0], '7,0': ['↓', 1], '14,7': ['←', 2], '7,14': ['↑', 3] };
  for (let y = 0; y < 15; y++) for (let x = 0; x < 15; x++) {
    const c = document.createElement('div'); c.className = 'cell';
    const yard = yardOf(x, y);
    if (yard >= 0) {
      /* saturated yard frame, clean white inner yard (reference style) */
      const lx = x % 9, ly = y % 9;
      const inner = lx >= 1 && lx <= 4 && ly >= 1 && ly <= 4;
      c.classList.add('yard', 'yard-' + yard);
      if (inner) c.classList.add('yard-inner');
      c.style.setProperty('--yc', YARD_COLORS[yard]);
      c.style.setProperty('--yc-light', COLOR_LIGHT[yard]);
      c.style.setProperty('--yc-dark', COLOR_DARK[yard]);
    }
    HOME_COL.forEach((col, ci) => col.forEach(([hx, hy]) => {
      if (hx === x && hy === y) {
        c.classList.add('home-col');
        c.style.setProperty('--yc', COLORS[ci]);
        c.style.setProperty('--yc-light', COLOR_LIGHT[ci]);
        c.style.setProperty('--yc-dark', COLOR_DARK[ci]);
      }
    }));
    OFFSETS.forEach((off, ci) => {
      const [sx, sy] = PATH[off];
      if (sx === x && sy === y) {
        c.classList.add('start-cell');
        c.style.setProperty('--yc', COLORS[ci]);
        c.style.setProperty('--yc-light', COLOR_LIGHT[ci]);
        c.style.setProperty('--yc-dark', COLOR_DARK[ci]);
      }
    });
    const pi = PATH.findIndex(([px, py]) => px === x && py === y);
    if (pi >= 0 && SAFE.has(pi) && !c.classList.contains('start-cell')) c.classList.add('safe');
    const arrow = ARROWS[x + ',' + y];
    if (arrow) {
      c.classList.add('arrow-cell'); c.dataset.arrow = arrow[0];
      c.style.setProperty('--yc', COLORS[arrow[1]]);
    }
    if (x >= 6 && x <= 8 && y >= 6 && y <= 8) c.classList.add('centre-cell');
    board.appendChild(c);
  }
}
buildBoard();
function tokenXY(color, progress, tokenIdx, tokenCount) {
  if (progress === -1) {
    // one line beside the name; Quick 2 tokens in the middle slots
    const slot = tokenCount === 2 ? tokenIdx + 1 : tokenIdx % 4;
    return BASE_SLOTS[color][slot];
  }
  if (progress === 56) {
    /* finished tokens rest neatly in the premium centre medallion,
       toward their own colour segment (red left, green top,
       yellow right, blue bottom), in a tiny 2x2 cluster */
    const FINISH_POS = [[6.75, 7.5], [7.5, 6.75], [8.25, 7.5], [7.5, 8.25]];
    const [fx, fy] = FINISH_POS[color];
    return [fx + (tokenIdx % 2 ? .17 : -.17), fy + (tokenIdx < 2 ? -.17 : .17)];
  }
  if (progress >= 51) { const [x, y] = HOME_COL[color][progress - 51]; return [x + .5, y + .5]; }
  const [x, y] = PATH[(OFFSETS[color] + progress) % 52];
  return [x + .5, y + .5];
}
let tokenEls = {};
function renderTokens() {
  if (!room) return;
  const wrap = $('tokens');
  const seen = new Set();
  const stackCount = {};
  const mySeat = room.kind === 'pass' ? room.turn : room.seats.findIndex(s => s.id === myId);
  room.seats.forEach((seat, si) => {
    seat.tokens.forEach((p, ti) => {
      const key = si + '-' + ti; seen.add(key);
      let el = tokenEls[key];
      if (!el) {
        el = document.createElement('div'); el.className = 'token';
        el.innerHTML = TOKEN_SVG;
        el.onclick = () => {
          if (!room) return;
          const seatNow = room.kind === 'pass' ? room.turn : room.seats.findIndex(s => s.id === myId);
          if (diceTumbleSeq === null && room.turn === seatNow && room.phase === 'move' && room.movable.includes(ti)) {
            send({ type: 'move', token: ti });
          }
        };
        wrap.appendChild(el); tokenEls[key] = el;
      }
      if (el._color !== seat.color) {
        el._color = seat.color;
        el.style.setProperty('--tc', COLORS[seat.color]);
        el.style.setProperty('--tc-light', COLOR_LIGHT[seat.color]);
        el.style.setProperty('--tc-dark', COLOR_DARK[seat.color]);
      }
      let [x, y] = tokenXY(seat.color, p, ti, seat.tokens.length);
      el.classList.toggle('base', p === -1);
      const sk = x.toFixed(1) + ',' + y.toFixed(1);
      const n = stackCount[sk] = (stackCount[sk] || 0) + 1;
      if (n > 1 && p !== -1) { x += (n - 1) * .22; y -= (n - 1) * .22; }
      /* Transform-only movement: position lives in --tx/--ty (cqw of
         the square board) and CSS transitions those registered
         custom properties. No left/top writes, so a move never
         reflows the board. Unchanged tokens are not touched. */
      const pos = (x / 15 * 100).toFixed(3) + '|' + (y / 15 * 100).toFixed(3);
      if (el._pos !== pos && !el._hopping) {
        el._pos = pos;
        el.style.setProperty('--tx', (x / 15 * 100) + 'cqw');
        el.style.setProperty('--ty', (y / 15 * 100) + 'cqw');
      }
      el.classList.toggle('movable', si === mySeat && room.turn === mySeat && room.phase === 'move' && room.movable.includes(ti));
    });
  });
  Object.keys(tokenEls).forEach(k => { if (!seen.has(k)) { tokenEls[k].remove(); delete tokenEls[k]; } });
}

/* Token hop square-by-square (owner 2026-12-29, observed Ludo King):
   token counts each cell with a small hop + step tick per square,
   never slides in one go. Same event seq on every client, so all
   players see the same steps. */
const TOKEN_STEP_MS = 190;
function setTokenPos(el, color, progress, ti, count) {
  const [x, y] = tokenXY(color, progress, ti, count);
  el._pos = (x / 15 * 100).toFixed(3) + '|' + (y / 15 * 100).toFixed(3);
  el.style.setProperty('--tx', (x / 15 * 100) + 'cqw');
  el.style.setProperty('--ty', (y / 15 * 100) + 'cqw');
}
function animateTokenHop(ev, capturedSnapshot) {
  const seat = room.seats[ev.seat]; if (!seat) return 0;
  const el = tokenEls[ev.seat + '-' + ev.token]; if (!el) return 0;
  const steps = ev.leftBase ? 1 : Math.max(1, ev.to - ev.from);
  el._hopping = ev.seq;
  el.classList.add('hopping');
  setTokenPos(el, seat.color, ev.from, ev.token, seat.tokens.length);
  for (let i = 1; i <= steps; i++) {
    setTimeout(() => {
      if (!el.isConnected) return;
      const prog = ev.leftBase ? 0 : ev.from + i;
      setTokenPos(el, seat.color, prog, ev.token, seat.tokens.length);
      el.classList.remove('hop'); void el.offsetWidth; el.classList.add('hop');
      sfx.move();
      if (i === steps) setTimeout(() => {
        el._hopping = null; el.classList.remove('hopping', 'hop');
        renderTokens(); // settle stack offset + captured tokens home
      }, TOKEN_STEP_MS);
    }, i * TOKEN_STEP_MS);
  }
  return steps * TOKEN_STEP_MS + TOKEN_STEP_MS;
}

/* ---------- video/name inside each player's home corner + WebRTC ----------
   Each player's live video (or avatar) and name sit inside their own
   6x6 home yard on the board; base tokens line the name strip. */
const peers = new Map();   // peerId -> {pc}
const blocked = new Set();
const CORNER_POS = ['corner-tl', 'corner-tr', 'corner-br', 'corner-bl']; // by colour: red, green, yellow, blue
let cornerEls = [null, null, null, null];
let cornerPeer = ['', '', '', ''];
function buildCorners() {
  const wrap = $('corners');
  wrap.innerHTML = '';
  cornerEls = [0, 1, 2, 3].map(color => {
    const t = document.createElement('div');
    t.className = 'tile corner ' + CORNER_POS[color] + ' hidden';
    t.style.borderColor = YARD_COLORS[color];
    t.style.setProperty('--yc', YARD_COLORS[color]);
    t.style.setProperty('--yc-light', COLOR_LIGHT[color]);
    t.style.setProperty('--yc-dark', COLOR_DARK[color]);
    wrap.appendChild(t);
    return t;
  });
  cornerPeer = ['', '', '', ''];
}
buildCorners();
function renderTiles() {
  if (!room) return;
  const byColor = {};
  room.seats.forEach((seat, si) => { byColor[seat.color] = { seat, si }; });
  for (let color = 0; color < 4; color++) {
    const t = cornerEls[color];
    const entry = byColor[color];
    if (!entry) {
      /* 2-player match: the two unused yards get decorative Live Ludo
         branding (pattern + emblem + dice art) so the board never
         looks empty — but no tokens ever sit there. */
      t.classList.remove('hidden', 'turn', 'me');
      t.classList.add('deco');
      t.style.setProperty('--yc', YARD_COLORS[color]);
      if (cornerPeer[color] !== 'deco') {
        cornerPeer[color] = 'deco'; t.dataset.peer = '';
        t.innerHTML = '<div class="decoArt"><div class="decoName">Live Ludo</div></div>';
      }
      continue;
    }
    t.classList.remove('deco');
    if (!entry.seat.name) {
      // waiting room: show the empty seat so host sees who is missing
      if (room.status !== 'waiting') { t.classList.add('hidden'); cornerPeer[color] = ''; continue; }
      t.classList.remove('hidden'); t.classList.remove('turn', 'me');
      if (cornerPeer[color] !== 'empty') {
        cornerPeer[color] = 'empty'; t.dataset.peer = '';
        t.innerHTML = '<div class="avatar"></div><div class="tname">খালি আসন</div>';
      }
      continue;
    }
    const { seat, si } = entry;
    t.classList.remove('hidden');
    t.classList.toggle('me', seat.id === myId);
    t.classList.toggle('turn', room.status === 'playing' && room.turn === si);
    if (cornerPeer[color] !== seat.id) {
      cornerPeer[color] = seat.id;
      t.dataset.peer = seat.id;
      t.innerHTML = '<div class="avatar"></div>' +
        '<video autoplay playsinline' + (seat.id === myId ? ' muted' : '') + '></video>' +
        '<div class="tname"></div>' +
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
    }
    setText(t.querySelector('.tname'), seat.name + (seat.id === myId ? ' (তুমি)' : ''));
    { const v = t.querySelector('video');
      if (v) v.muted = seat.id === myId || !speakerOn || blocked.has(seat.id); }
    if (seat.id === myId && localStream) {
      const v = t.querySelector('video');
      if (v.srcObject !== localStream) v.srcObject = localStream;
    }
  }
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
  if (!room || (room.status !== 'playing' && room.status !== 'waiting')) return;
  const present = new Set(room.seats.map(s => s.id));
  peers.forEach((v, id) => { if (!present.has(id)) { try { v.pc.close(); } catch {} peers.delete(id); } });
  const mySeat = room.kind === 'pass' ? room.turn : room.seats.findIndex(s => s.id === myId);
  room.seats.forEach((seat, si) => {
    if (seat.id === myId || seat.isBot) return;
    ensurePeer(seat.id, mySeat < si);
  });
}
function closePeers() { peers.forEach(({ pc }) => { try { pc.close(); } catch {} }); peers.clear(); buildCorners(); }

/* ---------- game state ---------- */
/* Isometric 3D dice (owner 2026-12-29, reference style): white rounded
   cube seen from above, transparent around it — no background/shape.
   TOP face carries the rolled value (1 = one large red pip, others
   black inset pips); left/right faces show decorative black pips.
   Original SVG geometry, not the reference image. */
const PIP_GRID = {1:[[.5,.5]],2:[[.27,.27],[.73,.73]],
  3:[[.25,.25],[.5,.5],[.75,.75]],
  4:[[.27,.27],[.73,.27],[.27,.73],[.73,.73]],
  5:[[.25,.25],[.75,.25],[.5,.5],[.25,.75],[.75,.75]],
  6:[[.27,.22],[.73,.22],[.27,.5],[.73,.5],[.27,.78],[.73,.78]]};
const DICE_LEFT = {1:2,2:3,3:5,4:2,5:3,6:5};
const DICE_RIGHT = {1:3,2:5,3:2,4:5,5:2,6:3};
let DICE_UID=0, DICE_CUR=0;
function dicePip(x,y,r,one){
  return `<g class="dPipG${one?' dPipOne':''}">`
    +`<circle class="dPipRim" cx="${x}" cy="${y+r*.14}" r="${r}"/>`
    +`<circle class="dPip" fill="url(#${one?'dGradPipOne':'dGradPip'}${DICE_CUR})" cx="${x}" cy="${y}" r="${r}"/>`
    +`<ellipse class="dPipHi" cx="${x-r*.3}" cy="${y-r*.38}" rx="${r*.34}" ry="${r*.2}"/></g>`;
}
function dicePips(v,one){
  const r = one ? .205 : .098;
  return (PIP_GRID[v]||PIP_GRID[6]).map(([x,y])=>dicePip(x,y,r,one)).join('');
}
function diceSVG(v){
  v = PIP_GRID[v] ? v : 6;
  const u = DICE_CUR = ++DICE_UID;
  const topPath = 'M44 9.6 Q50 5.8 56 9.6 L83.5 24.8 Q90 28.4 83.5 32.2 L56 47.4 Q50 50.8 44 47.4 L16.5 32.2 Q10 28.4 16.5 24.8 Z';
  const leftPath = 'M10.8 35 L10.8 63.5 Q10.8 70.5 16.8 73.8 L43 88.2 Q50 91.8 50 84.5 L50 50 L16.5 31.8 Q10.8 28.8 10.8 35 Z';
  const rightPath = 'M50 50 L83.5 31.8 Q89.2 28.8 89.2 35 L89.2 63.5 Q89.2 70.5 83.2 73.8 L57 88.2 Q50 91.8 50 84.5 Z';
  return `<svg class="diceSvg" viewBox="0 0 100 100" aria-hidden="true"><defs>`
    +`<linearGradient id="dGradFront${u}" x1="0" y1="0" x2="1" y2="1">`
    +`<stop class="gsF1" offset="0"/><stop class="gsF2" offset=".55"/><stop class="gsF3" offset="1"/></linearGradient>`
    +`<linearGradient id="dGradTop${u}" x1="0" y1="1" x2="1" y2="0">`
    +`<stop class="gsT1" offset="0"/><stop class="gsT2" offset="1"/></linearGradient>`
    +`<linearGradient id="dGradSide${u}" x1="0" y1="0" x2="1" y2="1">`
    +`<stop class="gsS1" offset="0"/><stop class="gsS2" offset="1"/></linearGradient>`
    +`<radialGradient id="dGradPip${u}" cx=".38" cy=".3" r=".9">`
    +`<stop class="gsP1" offset="0"/><stop class="gsP2" offset=".55"/><stop class="gsP3" offset="1"/></radialGradient>`
    +`<radialGradient id="dGradPipOne${u}" cx=".42" cy=".34" r=".9">`
    +`<stop class="gsO1" offset="0"/><stop class="gsO2" offset=".55"/><stop class="gsO3" offset="1"/></radialGradient>`
    +`<radialGradient id="dGradGloss${u}" cx=".5" cy=".5" r=".5">`
    +`<stop offset="0" stop-color="#fff" stop-opacity=".9"/>`
    +`<stop offset=".55" stop-color="#fff" stop-opacity=".3"/>`
    +`<stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>`
    +`<clipPath id="dClipTop${u}"><path d="${topPath}"/></clipPath>`
    +`<clipPath id="dClipLeft${u}"><path d="${leftPath}"/></clipPath>`
    +`</defs>`
    /* left + right faces, then top face over the seams */
    +`<path class="dLeft" fill="url(#dGradFront${u})" d="${leftPath}"/>`
    +`<path class="dSide" fill="url(#dGradSide${u})" d="${rightPath}"/>`
    +`<g transform="matrix(40 22 0 42 10 28)">${dicePips(DICE_LEFT[v])}</g>`
    +`<g transform="matrix(40 -22 0 42 50 50)">${dicePips(DICE_RIGHT[v])}</g>`
    +`<path class="dTop" fill="url(#dGradTop${u})" d="${topPath}"/>`
    /* glossy sheen under the top pips */
    +`<g clip-path="url(#dClipTop${u})"><ellipse cx="42" cy="20" rx="30" ry="11" fill="url(#dGradGloss${u})" opacity=".65" transform="rotate(-14 42 20)"/></g>`
    +`<g clip-path="url(#dClipLeft${u})"><ellipse cx="26" cy="46" rx="16" ry="22" fill="url(#dGradGloss${u})" opacity=".3"/></g>`
    /* rolled value on the top face */
    +`<g transform="matrix(40 22 40 -22 10 28)">${dicePips(v,v===1)}</g>`
    /* soft edge light where faces meet */
    +`<path class="dEdge" d="M16.5 32.2 L50 50 L83.5 32.2"/>`
    +`<path class="dEdge dEdgeSide" d="M50 50 L50 88"/>`
    +`</svg>`;
}
/* REAL 3D cube dice (owner 2026-12-29: Ludo King-er moto ghura,
   flat rotation style rejected). CSS 3D cube, 6 pip faces, white
   cube / black pips / red 1. Idle angle 0: ONLY front face shows.
   Roll: whole cube tumbles IN PLACE like v30, rotateX +720deg /
   rotateY -360deg over 0.85s; ONLY settle is one straight face.
   Front face carries the rolled value; opposite face = 7-value,
   remaining faces fill top/right/bottom/left. */
function cubeFaceHTML(cls, v){
  const pips=(PIP_GRID[v]||PIP_GRID[6]).map(([x,y])=>
    `<i class="pip${v===1?' pipOne':''}" style="left:${x*100}%;top:${y*100}%"></i>`).join('');
  return `<div class="cubeFace ${cls}">${pips}</div>`;
}
function renderDiceFace(v){
  const el=$('diceFace'); if(!el) return;
  v=PIP_GRID[v]?v:6;
  if(el.dataset.cubeValue==String(v) && el.querySelector('.diceCube')) return;
  el.dataset.cubeValue=String(v);
  const rest=[1,2,3,4,5,6].filter(n=>n!==v && n!==7-v);
  el.innerHTML='<div class="diceCube">'
    +'<div class="cubeCore"><div class="coreFace front"></div><div class="coreFace back"></div><div class="coreFace top"></div><div class="coreFace right"></div><div class="coreFace bottom"></div><div class="coreFace left"></div></div>'
    +cubeFaceHTML('front',v)
    +cubeFaceHTML('back',7-v)
    +cubeFaceHTML('top',rest[0])
    +cubeFaceHTML('right',rest[1])
    +cubeFaceHTML('bottom',7-rest[0])
    +cubeFaceHTML('left',7-rest[1])
    +'</div>';
  el.setAttribute('aria-label','Dice '+v);
}
const DICE_TUMBLE_MS=850, DICE_FINAL_AT=850;
let diceTumbleTimers=[], diceTumbleSeq=null;
function cancelDiceTumble(){
  diceTumbleTimers.forEach(clearTimeout); diceTumbleTimers=[];
  diceTumbleSeq=null;
  const d=$('dice'); if(d) d.classList.remove('rolling');
}
function startDiceTumble(finalValue, seq){
  cancelDiceTumble();
  diceTumbleSeq=seq;
  renderDiceFace(finalValue); // front face = rolled value, cube tumbles to it
  const diceEl=$('dice');
  diceEl.classList.remove('rolling'); void diceEl.offsetWidth;
  diceEl.classList.add('rolling');
  diceTumbleTimers.push(setTimeout(()=>{
    diceTumbleTimers=[]; diceTumbleSeq=null;
    diceEl.classList.remove('rolling');
    renderDiceFace(finalValue);
  },DICE_TUMBLE_MS));
}
function showGame() { showScreen('game'); }
function showLobby() {
  cancelDiceTumble();
  closeInviteModal();
  showScreen('lobby');
  send({ type: 'leaderboard' }); renderWallet();
}
function handle(msg) {
  switch (msg.type) {
    case 'hello': myId = msg.id; break;
    case 'queue': $('queueText').textContent = 'Player খোঁজা হচ্ছে… ' + msg.waiting + '/' + msg.needed + ' জন এসেছে'; break;
    case 'inviteCreated':
      inviteCode = msg.code;
      $('inviteLink').value = inviteText().url;
      break;
    case 'roomClosed':
      closeInviteModal(); closePeers(); room = null;
      showLobby();
      showJoinBanner('⚠️ ' + msg.text, true);
      toast('⚠️ ' + msg.text);
      break;
    case 'error':
      toast('⚠️ ' + msg.text);
      if (pendingJoin && ['not_found', 'full', 'started'].includes(msg.code)) {
        joinSent = false; // allow retry / another route after a failed join
        showJoinBanner('⚠️ ' + msg.text, true);
      }
      break;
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

/* Waiting room (Play with Friends): host waits here with the invite
   link; friend opening the link lands in this same screen. */
function renderWaiting(r, mySeat) {
  if (r.code) inviteCode = r.code;
  showScreen('waitingScreen');
  document.querySelector('.controls').classList.add('hidden');
  $('emojiRow').classList.add('hidden');
  setText($('matchInfo'), '👥 Play with Friends • ' + (r.mode === 'quick' ? 'Quick' : 'Classic') + ' • ' + r.players + 'P' + (r.entry ? ' • Prize 🪙' + r.prize : ' • Free'));
  const humans = r.seats.filter(s => s.name && !s.isBot);
  const isHost = r.hostId ? r.hostId === myId : mySeat === 0;
  const friends = humans.filter(s => s.id !== myId);
  if (isHost && friends.length > lastWaitingFriends) sfx.joined();
  lastWaitingFriends = friends.length;
  const seatsHtml = r.seats.map(s =>
    '<div class="seat' + (s.name ? '' : ' empty') + '">' +
    (s.name ? escapeHtml(s.name) + (s.id === myId ? ' (তুমি)' : '') + (s.id === r.hostId ? ' 👑' : '') : '⏳ খালি আসন') +
    '</div>').join('');
  if ($('waitingSeats')._html !== seatsHtml) { $('waitingSeats')._html = seatsHtml; $('waitingSeats').innerHTML = seatsHtml; }
  if (isHost) {
    if (!friends.length) {
      $('waitingTitle').innerHTML = '<span class="waitPulse">⏳ Waiting for your friend…</span>';
      $('waitingSub').textContent = 'বন্ধুর জন্য অপেক্ষা করছি… Invite link-টা WhatsApp/Messenger-এ পাঠাও, সে join করলেই এখানে দেখা যাবে।';
    } else {
      closeInviteModal(); // friend arrived: show the waiting room, Start is ready
      $('waitingTitle').textContent = '🎉 ' + friends.map(s => s.name).join(', ') + ' join করেছে!';
      $('waitingSub').textContent = r.seats.some(s => !s.name)
        ? 'এখনই Start করতে পারো, অথবা আরো বন্ধুর জন্য অপেক্ষা করো (' + humans.length + '/' + r.players + ' জন এসেছে)। খালি আসনে bot বসবে।'
        : 'সবাই এসে গেছে — Start Match চাপো!';
    }
    $('openInviteBtn').classList.remove('hidden');
    $('startMatchBtn').classList.remove('hidden');
    $('startMatchBtn').disabled = !friends.length;
    $('startMatchBtn').textContent = friends.length ? '▶ Start Match' : '▶ Start Match (বন্ধু এলে চালু হবে)';
    $('startWithBotsBtn').classList.remove('hidden');
    // popup once, right after the room is created
    if (inviteCode && invitePopupShownFor !== r.id) { invitePopupShownFor = r.id; openInviteModal(); }
  } else {
    $('waitingTitle').innerHTML = '<span class="waitPulse">⏳ Waiting for host to start…</span>';
    $('waitingSub').textContent = '✅ তুমি match-এ join হয়ে গেছ! Host Start করলেই খেলা শুরু হবে।';
    $('openInviteBtn').classList.add('hidden');
    $('startMatchBtn').classList.add('hidden');
    $('startWithBotsBtn').classList.add('hidden');
    closeInviteModal();
  }
  setText($('statusLine'), '');
  $('dice').classList.add('hidden');
  if (pendingJoin) { // arrived via invite link: clean URL, hide banner
    $('joinBanner').classList.add('hidden');
    history.replaceState(null, '', location.pathname);
  }
  if (r.entry > profile.coins && !isHost) toast('⚠️ Entry fee ' + r.entry + ' coins — তোমার coins কম!');
  renderTiles(); renderTokens(); ensureMesh();
}
function mySeatOf(r) { return r.kind === 'pass' ? r.turn : r.seats.findIndex(s => s.id === myId); }
function onState(r) {
  const prev = room; room = r;
  const mySeat = mySeatOf(r);
  if (r.status === 'waiting') { renderWaiting(r, mySeat); return; }
  if (pendingJoin) { $('joinBanner').classList.add('hidden'); history.replaceState(null, '', location.pathname); }
  closeInviteModal();
  document.querySelector('.controls').classList.remove('hidden');
  $('emojiRow').classList.remove('hidden');
  showGame();
  setText($('matchInfo'), (r.mode === 'quick' ? 'Quick' : 'Classic') + ' • ' + r.players + 'P' + (r.entry ? ' • Prize 🪙' + r.prize : ' • Free'));
  if (countedRoom !== r.id) { countedRoom = r.id; profile.games++; profile.xp += 10; saveProfile(); }
  if (r.entry > 0 && deductedRoom !== r.id) { deductedRoom = r.id; profile.coins -= r.entry; saveProfile(); }
  const preEv = r.lastEvent;
  const capturedSnapshot = {};
  if (preEv && preEv.kind === 'move' && preEv.seq !== lastSoundSeq && preEv.captured) {
    preEv.captured.forEach(c => { const ce = tokenEls[c.seat + '-' + c.token];
      if (ce) capturedSnapshot[c.seat + '-' + c.token] = ce._pos; });
  }
  renderTiles(); renderTokens(); ensureMesh();
  placeDice(r.seats[r.status === 'finished' ? r.winner : r.turn].color);
  const diceEl = $('dice');
  const ev = r.lastEvent;
  const newEvent = ev && ev.seq && ev.seq !== lastSoundSeq;
  if (newEvent) lastSoundSeq = ev.seq;
  if (r.dice) {
    if (newEvent && ev.kind === 'roll') {
      startDiceTumble(r.dice, ev.seq);
      sfx.roll();
      if (ev.dice === 6) setTimeout(() => sfx.six(), DICE_FINAL_AT);
    } else if (diceTumbleSeq === null) {
      renderDiceFace(r.dice); // not tumbling: show settled face
    } // else: tumble in progress — its timers own the face
  } else { cancelDiceTumble(); renderDiceFace(6); }
  if (newEvent && ev.kind === 'start') sfx.start();
  if (newEvent && ev.kind === 'move') {
    // captured tokens stay on the landing cell until the hop arrives
    Object.entries(capturedSnapshot).forEach(([k, pos]) => {
      const ce = tokenEls[k]; if (!ce || !pos) return;
      const [cx, cy] = pos.split('|');
      ce._hopping = ev.seq; ce._pos = pos;
      ce.style.setProperty('--tx', cx + 'cqw'); ce.style.setProperty('--ty', cy + 'cqw');
      setTimeout(() => { ce._hopping = null; renderTokens(); },
        (ev.leftBase ? 1 : Math.max(1, ev.to - ev.from)) * TOKEN_STEP_MS + TOKEN_STEP_MS);
    });
    const hopMs = animateTokenHop(ev, capturedSnapshot);
    if (ev.leftBase && ev.dice === 6) { sfx.leaveBase(); setTimeout(() => sfx.laugh(), hopMs); }
    else if (ev.leftBase) sfx.leaveBase();
    if (ev.captured && ev.captured.length) { setTimeout(() => sfx.capture(), hopMs); toast('⚔️ গুটি কাটা হয়েছে!'); }
    else if (ev.finishedToken) setTimeout(() => sfx.finishToken(), hopMs);
    else if (ev.safe) setTimeout(() => sfx.safe(), hopMs);
    if (ev.captured && ev.captured.length) buzz([60, 40, 90]);
    if (ev.dice === 6) buzz(45);
  }
  /* your-turn ding when the turn passes to me (not on every state) */
  if (r.status === 'playing' && r.turn === mySeat && r.phase === 'roll' &&
      prev && !(prev.status === 'playing' && prev.turn === mySeat && prev.phase === 'roll')) sfx.turn();
  const turnSeat = r.seats[r.turn];
  if (r.status === 'finished') {
    const iWon = r.kind === 'pass' ? r.winner === 0 : r.winner === mySeat;
    $('winText').textContent = iWon ? '🎉 তুমি জিতেছ!' : '🏆 ' + r.seats[r.winner].name + ' জিতেছে';
    $('winPrize').textContent = iWon && r.prize ? 'Prize: 🪙' + r.prize + ' coins' : '';
    showScreen('resultScreen');
    setText($('statusLine'), 'Match শেষ');
    if (awardedRoom !== r.id) {
      awardedRoom = r.id;
      if (iWon) { profile.wins++; profile.xp += 50; profile.coins += r.prize; profile.gems += 1; sfx.win(); confetti(); }
      saveProfile();
    }
  } else {
    if (currentScreen === 'resultScreen') showGame();
    setText($('statusLine'), r.turn === mySeat
      ? (r.phase === 'roll' ? '👉 তোমার চাল — Dice ফেলো!'
        : singleMovableToken(r.movable) !== null ? '🎲 একটাই গুটি চলতে পারে — auto চাল হচ্ছে…'
        : '👉 গুটি বেছে নাও (ঝলমলে গুটি)')
      : '⏳ ' + turnSeat.name + '-এর চাল…');
  }
  $('rollBtn').disabled = !(r.status === 'playing' && r.turn === mySeat && r.phase === 'roll');
  renderTurnTimer();
  scheduleAutoMove(r, mySeat);
  $('rollBtn').style.opacity = $('rollBtn').disabled ? .45 : 1;
}
/* Turn timer display (server auto-plays after 20s). */
function renderTurnTimer() {
  const el = $('turnTimer'); if (!el) return;
  if (!room || room.status !== 'playing' || !room.deadline) { el.textContent = ''; return; }
  const left = Math.max(0, Math.ceil((room.deadline - Date.now()) / 1000));
  el.textContent = '⏱ ' + left + 's';
  el.classList.toggle('urgent', left <= 5);
}
setInterval(renderTurnTimer, 500);

/* ---------- auto-move: only one legal token -> it moves itself ----------
   Owner's rule: if the dice leaves exactly ONE token that can move
   (the rest have no move), don't wait for a tap — highlight that
   token briefly, then move it automatically. */
function singleMovableToken(movable) {
  return movable && movable.length === 1 ? movable[0] : null;
}
let autoMoveTimer = null, autoMoveKey = '';
function scheduleAutoMove(r, mySeat) {
  const token = (r.status === 'playing' && r.turn === mySeat && r.phase === 'move')
    ? singleMovableToken(r.movable) : null;
  if (token === null) {
    if (autoMoveTimer) { clearTimeout(autoMoveTimer); autoMoveTimer = null; autoMoveKey = ''; }
    document.querySelectorAll('.token.automove').forEach(el => el.classList.remove('automove'));
    return;
  }
  const key = r.id + ':' + (r.lastEvent ? r.lastEvent.seq : '') + ':' + token;
  if (key === autoMoveKey) return;               // already scheduled
  autoMoveKey = key;
  const el = tokenEls[mySeat + '-' + token];
  if (el) el.classList.add('automove');           // brief highlight: see why
  toast('🎲 একটাই গুটি চলতে পারে — নিজে নিজে চাল হয়ে যাচ্ছে!');
  if (autoMoveTimer) clearTimeout(autoMoveTimer);
  autoMoveTimer = setTimeout(() => {
    autoMoveTimer = null;
    if (room && room.id === r.id && room.turn === mySeat &&
        room.phase === 'move' && singleMovableToken(room.movable) === token) {
      send({ type: 'move', token });
    }
  }, DICE_TUMBLE_MS + 250); // dice settles first, then auto-move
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
$('dice').onclick = () => { if (!$('rollBtn').disabled) send({ type: 'roll' }); };
$('leaveBtn').onclick = () => { send({ type: 'leave' }); closePeers(); room = null; showLobby(); };
$('againBtn').onclick = () => { closePeers(); room = null; showLobby(); $('publicBtn').click(); };
$('homeBtn').onclick = () => { send({ type: 'leave' }); closePeers(); room = null; showLobby(); };
renderMediaControls(); // cam/mic/speaker buttons wired via [data-media]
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
/* ---------- opening-flow navigation wiring ---------- */
let playType = 'public';
const PLAY_TYPES = {
  public: { title: 'Public Match', sub: 'অচেনা player-এর সঙ্গে live match', icon: '🌍', start: '▶ FIND MATCH' },
  friends: { title: 'Play with Friends', sub: 'Invite link পাঠিয়ে বন্ধুর সঙ্গে খেলো', icon: '👥', start: '▶ CREATE ROOM' },
  computer: { title: 'VS Computer', sub: 'Bot-এর সঙ্গে practice match', icon: '🤖', start: '▶ START GAME' },
  pass: { title: 'Pass N Play', sub: 'একই phone-এ ২ জন — পালা করে চাল দাও', icon: '👥', start: '▶ START GAME' }
};
function openMode(type) {
  playType = type;
  const t = PLAY_TYPES[type];
  $('modeTitle').textContent = t.title;
  $('modeSub').textContent = t.sub;
  $('modeIcon').textContent = t.icon;
  $('modeStartBtn').textContent = t.start;
  $('diffRow').classList.toggle('hidden', type !== 'computer');
  if (type === 'pass') { document.querySelectorAll('#playersSeg button').forEach(b => b.classList.toggle('on', b.dataset.v === '2'));
    document.querySelectorAll('#entrySeg button').forEach(b => b.classList.toggle('on', b.dataset.v === '0')); }
  showScreen('modeScreen');
}
document.querySelectorAll('[data-play]').forEach(b =>
  b.onclick = () => openMode(b.dataset.play));
$('modeStartBtn').onclick = () => {
  if (playType === 'public') $('publicBtn').click();
  else if (playType === 'friends') $('playFriendsBtn').click();
  else if (playType === 'pass') $('passBtn').click();
  else $('botBtn').click();
};
document.querySelectorAll('[data-nav]').forEach(b => b.onclick = () => {
  const nav = b.dataset.nav;
  if (nav === 'shop') { renderShop(); showScreen('shopScreen'); }
  else if (nav === 'daily') { renderWallet(); showScreen('dailyScreen'); }
  else if (nav === 'leader') { send({ type: 'leaderboard' }); showScreen('leaderScreen'); }
  else if (nav === 'settings') document.querySelector('.settingsBtn').click();
  else showLobby();
});
document.querySelectorAll('[data-back]').forEach(b =>
  b.onclick = () => showLobby());
function openDeveloper() {
  $('settingsModal').classList.add('hidden');
  showScreen('developerScreen');
}
if ($('developerSettingsBtn')) $('developerSettingsBtn').onclick = openDeveloper;
document.querySelectorAll('#avatarChoices button').forEach(b => b.onclick = () => {
  profile.avatar = b.dataset.avatar; delete profile.avatarImg; saveProfile(); sfx.tap();
});
$('homeProfileBtn').onclick = () => showScreen('profileScreen');
/* Gallery avatar: tap avatar -> phone gallery, resized + saved on device */
function openGallery() { $('avatarFile').click(); }
if ($('homeAvatarBtn')) $('homeAvatarBtn').onclick = openGallery;
if ($('profileAvatarBtn')) $('profileAvatarBtn').onclick = openGallery;
if ($('galleryBtn')) $('galleryBtn').onclick = openGallery;
if ($('removeAvatarImgBtn')) $('removeAvatarImgBtn').onclick = () => { delete profile.avatarImg; saveProfile(); toast('Avatar ছবি সরানো হয়েছে'); };
if ($('avatarFile')) $('avatarFile').onchange = e => {
  const f = e.target.files && e.target.files[0]; e.target.value = '';
  if (!f) return;
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const side = Math.min(img.width, img.height);
    c.getContext('2d').drawImage(img, (img.width-side)/2, (img.height-side)/2, side, side, 0, 0, 256, 256);
    profile.avatarImg = c.toDataURL('image/jpeg', .82);
    try { saveProfile(); toast('✅ তোমার ছবি avatar হয়েছে!'); }
    catch { delete profile.avatarImg; toast('⚠️ ছবি save হয়নি — ছোট ছবি দাও'); }
    URL.revokeObjectURL(img.src);
  };
  img.onerror = () => toast('⚠️ এই ছবি পড়া যায়নি');
  img.src = URL.createObjectURL(f);
};
document.querySelectorAll('[data-plus]').forEach(b => b.onclick = () => { renderWallet(); showScreen('dailyScreen'); });
$('profileContinueBtn').onclick = () => {
  const n = $('nameInput').value.trim();
  if (!n) { toast('আগে তোমার নাম লেখো'); $('nameInput').focus(); return; }
  profile.name = n; saveProfile(); sendName();
  if (lobbyEntered) { showLobby(); maybeAutoJoin(); }
  else proceedCamera();
};
$('nameInput').addEventListener('keydown', e => {
  if (e.key === 'Enter') $('profileContinueBtn').click();
});
renderWallet();

/* Lobby gold particles v44: lightweight canvas, lobby-only, reduced-motion safe */
function initLobbyParticles() {
  const cv = $('lobbyParticles'); if (!cv || !cv.getContext) return;
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const ctx = cv.getContext('2d'); let W = 0, H = 0, raf = 0;
  const N = 34, ps = Array.from({length: N}, () => ({
    x: Math.random(), y: Math.random(), r: .8 + Math.random() * 2.1,
    vy: .00018 + Math.random() * .00045, vx: (Math.random() - .5) * .00016,
    ph: Math.random() * 6.283, sp: .008 + Math.random() * .02 }));
  function size() { const b = cv.parentElement.getBoundingClientRect();
    W = cv.width = Math.max(1, Math.round(b.width)); H = cv.height = Math.max(1, Math.round(b.height)); }
  function frame() { raf = requestAnimationFrame(frame);
    if (document.hidden || $('lobby').classList.contains('hidden')) return;
    if (!W || cv.width !== Math.round(cv.parentElement.clientWidth)) size();
    ctx.clearRect(0, 0, W, H);
    for (const q of ps) { q.y -= q.vy; q.x += q.vx + Math.sin(q.ph += q.sp) * .00012;
      if (q.y < -.02) { q.y = 1.02; q.x = Math.random(); }
      const a = .28 + .55 * Math.abs(Math.sin(q.ph));
      const g = ctx.createRadialGradient(q.x*W, q.y*H, 0, q.x*W, q.y*H, q.r*4);
      g.addColorStop(0, 'rgba(255,240,179,' + a + ')');
      g.addColorStop(.4, 'rgba(242,205,107,' + (a*.55) + ')');
      g.addColorStop(1, 'rgba(212,175,55,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(q.x*W, q.y*H, q.r*4, 0, 6.283); ctx.fill(); } }
  size(); addEventListener('resize', size); frame();
}
initLobbyParticles();

initGate(); // last: all state above must exist before entering lobby

/* ---------- PWA offline shell ----------
   After the first visit the app shell (page, style, script, icons) is
   cached, so Live Ludo opens even with no internet. Multiplayer,
   video/voice and invite rooms still need internet — the game itself
   runs on the server, so offline play is NOT faked here. */
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {}));
}
function offlineNotice() {
  if (!navigator.onLine) toast('📴 Offline আছো — খেলতে internet লাগবে (multiplayer/video server-এ চলে)');
}
window.addEventListener('offline', offlineNotice);
window.addEventListener('online', () => toast('✅ Online ফিরে এসেছে'));
