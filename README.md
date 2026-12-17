# ACE ARENA

A deployable browser FPS foundation: Google accounts, persistent profiles, weapon shop, coins, CPU practice, ELO ranks, and Socket.IO 1v1 matchmaking.

## Run locally

Requirements: Node.js 20+ and a Firebase project.

```bash
npm install
cp .env.example .env
cp public/config.example.js public/config.js
```

Fill in `public/config.js` with your Firebase **web app** config, enable Google Authentication, and put your Firebase Admin service-account JSON into `.env`. Then:

```bash
npm start
```

Open http://localhost:3000.

For a front-end-only visual preview, set `ALLOW_DEMO_AUTH=true`. Demo auth is for local UI testing only; it does not provide real Google accounts and should never be enabled in production.

## Deploy with the least setup

1. Push this folder to a private or public GitHub repository.
2. Create a **Web Service** on Render and connect the repository.
3. Build command: `npm install`
4. Start command: `npm start`
5. Add environment variables from `.env.example` in Render. Set `CLIENT_ORIGIN` to your deployed URL.
6. Add the Render URL to Firebase Authentication's Authorized domains.
7. Set the Firebase web config in `public/config.js` before deploying.

The server serves the client and Socket.IO from one origin, so you only need one Render service. Keep the Firebase Admin service account secret in Render environment variables.

## Controls

- WASD: move
- Mouse: aim
- Left click: shoot
- Shift: sprint
- Esc: release mouse
- Shop: buy weapons between matches

## Included systems

- Google sign-in through Firebase Authentication.
- Firestore-backed player profile, coins, owned weapons, equipped weapon, wins/losses and ELO.
- Server-validated shop purchases and match reward updates.
- ELO rating update using an Elo expected-score formula (K=32).
- CPU practice with five difficulty settings.
- Socket.IO public matchmaking plus friend-only 1v1 invitations.
- Friends lobby with online presence and exact display-name friend adding.
- Random cosmetic weapon-skin crates, duplicate compensation, and saved skin inventory.
- Global ELO leaderboard.
- Responsive lobby/shop interface and a lightweight 3D arena.

## Important production work

Friends are added reciprocally by exact display name after the target has signed in at least once. Skin crates are cosmetic-only and use in-game coins (no real-money purchases). Friend presence is session-based. This is a playable MVP foundation, not a finished commercial live-service game. Before opening it publicly, add rate limiting, abuse detection, authoritative server-side movement/physics, reconnect handling, moderation/reporting, telemetry, automated tests, and load testing. The current CPU opponent runs in the browser; CPU match results are submitted to the backend, so add server-side match simulation/verification before treating competitive CPU results as cheat-proof. Multiplayer damage and match completion are handled by the server, but this is not a substitute for a full anti-cheat system.

## Project layout

```text
ace-arena/
├── public/
│   ├── index.html
│   ├── styles.css
│   ├── game.js
│   ├── config.example.js
│   └── config.js             # create from example; not committed
├── server.js
├── package.json
├── .env.example
├── firebase-setup.md
└── README.md
```


## Weapon customization

The lobby includes a weapon customization station. Select any owned weapon and equip any skin in your collection; each weapon stores its own equipped finish in the player profile. Skins are cosmetic and can be earned from themed crates.


## Season 01 Battle Pass
The lobby includes a 10-tier Season 01 Battle Pass with free and premium reward tracks. Match results grant Season XP (250 for a win, 100 for a loss). Players can claim unlocked rewards; Premium costs 1,200 in-game coins. Progress, claims, and Premium ownership are saved in each player profile.
