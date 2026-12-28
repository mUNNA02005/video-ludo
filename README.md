# Live Ludo 🎲

**মুখোমুখি লুডো — বন্ধুদের সাথে live video-তে**

Play Ludo face-to-face in the mobile browser with **live camera video + voice
talk** with other players. Public match with strangers, invite friends with a
link, or play against the computer. Completely free to run on a free hosting
tier. Royal Adda Night look: deep navy + gold, premium centre medallion.

## Features

- 📷 Camera/mic permission asked **once** on first visit (Allow → preview →
  lobby); the choice and your name are remembered, so returning visits go
  straight to the lobby with camera on — no repeated popup. Camera-free
  choice is remembered too, with Bengali help text if permission is blocked
- 🌍 Public Match queue (2 or 4 players) with "start now with bots" option
- 👥 **Play with Friends** — one tap goes straight into a waiting room
  ("Waiting for your friend…") with an invite-link popup (WhatsApp /
  Messenger copy / Share / Copy). The friend opens the link and lands
  directly in the same waiting room; the host then presses Start Match.
  No code is ever typed or shown. Expired/full/started links show a
  Bengali message with Play with Friends / Public Match / Computer options
- 🎲 Full Ludo rules: roll 6 to leave base, capture, safe squares (★),
  extra turn on 6 / capture / finishing a token, exact roll to finish
- Classic (4 tokens) and Quick (2 tokens) modes, 2/4 players
- 🤖 Computer bots (easy / medium / hard)
- ⏱️ 20-second turn timer with auto-move, dice/token animation,
  emoji reactions, in-match chat
- 🔊 Professional sound pack (WebAudio, no audio files): wooden dice roll,
  token step ticks, capture drum thump, six sparkle chime, safe-square bell,
  your-turn ding, friend-joined pop, win fanfare + coin jingle, button tap.
  🔊/🔇 mute toggle in lobby and match, remembered between visits
- 👑 Premium centre home: navy/gold medallion with the 4 colour segments,
  gold ring and crown emblem; finished tokens rest neatly in the centre
- 📴 PWA offline shell: after the first visit the page itself is cached
  (manifest + service worker) and opens with no internet, and the game can
  be added to the home screen. **Honest limit:** multiplayer, video/voice,
  invite rooms and Computer mode all run on the server, so actually
  *playing* still needs internet — offline only opens the cached shell
- 📹 WebRTC peer-to-peer video + voice shown **inside each player's own
  home corner** on the board (name + live video/avatar, turn glow),
  camera/mic on-off,
  block and report per player
- 🪙 Coin profile saved in the browser (localStorage): starting coins,
  entry fee / prize (coins only, not real money), daily free coins,
  board theme + dice skin shop, session leaderboard

## Run locally

```bash
npm install
npm start          # http://localhost:3000
npm test           # automated logic + WebSocket checks
```

Camera works on `localhost` and on HTTPS sites. On a phone, open the deployed
HTTPS link in **Chrome** (camera may not work inside Messenger/WhatsApp's
built-in browser).

## Deploy FREE on Render (step by step)

You get a free link like `https://video-ludo.onrender.com` — anyone can open
it and play, no account needed for players.

1. Put this project folder on GitHub (create a free GitHub account, make a new
   repository, upload all these files), **or** zip the folder for upload where
   supported. GitHub is the easiest way for Render.
2. Go to **render.com** and sign up free (you can sign in with GitHub).
3. Click **New +** → **Web Service**.
4. Connect your GitHub repository with this project.
5. Settings:
   - **Name:** `video-ludo` (this becomes your link: `video-ludo.onrender.com`;
     if the name is taken, pick another, e.g. `video-ludo-bd`)
   - **Runtime:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type / Plan:** **Free**
6. Click **Create Web Service** and wait a few minutes for the first deploy.
7. Open your link on your mobile Chrome, tap **Allow** for camera/mic, and play.
   Share the invite link with friends — it joins them directly, no code.

A `render.yaml` is included, so Render can also pick up these settings
automatically ("Blueprint" deploy).

## Honest free-tier limits (read this)

- **Sleep:** the free service sleeps after about **15 minutes** with no
  visitors. The next player who opens the link waits about **1 minute** while
  it wakes up, then everything works. This is normal for free hosting.
- **Memory resets:** rooms, queue, reports and the session leaderboard live in
  server memory. When the service sleeps/restarts, they reset. Coin profiles
  are saved in each player's own browser, so coins survive.
- **Video on strict networks:** video/voice uses free public STUN servers
  only (no paid TURN relay). On most home Wi-Fi and mobile data it connects
  directly. On some strict networks (some office Wi-Fi / carrier setups) the
  video may not connect — the game, chat and voice-less play still work, and
  players can retry on another network. Adding a TURN server later fixes this
  but usually costs money.
- **No accounts:** players just type a name. Coins are per-browser and can be
  reset by clearing browser data. There is no real-money anything.
- **Moderation is basic:** block works instantly on your own screen; reports
  are stored in server memory/log only (they reset on restart). For a big
  public launch you would add accounts, a database and real moderation.

## Tech

Single Node.js service (`server.js`): serves the frontend from `public/` and
runs the authoritative game + WebRTC signaling over WebSockets (`ws`).
No build step, no database, one dependency.

## Files

- `server.js` — game rules, rooms, queue, bots, signaling, reports
- `public/index.html`, `public/style.css`, `public/app.js` — mobile-first UI
- `public/manifest.webmanifest`, `public/sw.js`, `public/icon-192.png`,
  `public/icon-512.png` — PWA install + offline app shell
- `render.yaml` — Render free deploy config
- `test.js` — automated checks (`npm test`)
