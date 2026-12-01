# Adda Arcade

Card and board games for a group of friends, each on their own phone. One phone creates a room, everyone else joins with a code, link or QR, and you play:

- **Color Clash**: a color-matching shedding game (2–10 players) with house rules: stacking, 7-0 swaps, draw until playable, jump-in, play to 500.
- **Color Clash: No Mercy**: the brutal 168-card version. Stack +10s, Color Roulette, Discard All, and anyone with 25 cards is out.
- **Callbreak**: 4 seats (bots fill the empty ones), spades are always trump, bidding and a running score table.
- **Poker**: No-Limit Texas Hold'em with virtual chips, side pots, blinds that can rise, and rebuys.
- **Ludo**: 2–4 players with animated dice and tokens, safe squares, captures and an optional turn timer.

There are no accounts and no server of our own. The host's phone holds the deck, deals, checks every move, and sends each player only their own cards. Phones talk to each other directly over WebRTC (PeerJS); the free PeerJS cloud broker is used only to make the first connection.

Also included: emoji reactions and taunts, a scoreboard for the night, reconnecting with your seat and cards intact, resuming a room after a host refresh, sound effects, vibration, dark and light themes, and offline install as a PWA.

## Run locally

```bash
npm install
npm run dev
```

Open the printed URL. `npm run dev` listens on your local network, so phones on the same Wi-Fi can open `http://<your-computer-ip>:5173`.

## Test with several tabs

Use a separate browser profile or an incognito window for each player. Every tab in one profile shares the same saved player.

1. Window A: pick a nickname, then tap **Create room**.
2. Window B (incognito): pick a nickname, tap **Join room** and type the 4 digits, or open `http://localhost:5173/join/<code>`.
3. In window A, pick a game, add bots if you like, and tap **Deal**.

To test without the public broker, run a local one:

```bash
node scripts/peer-server.mjs        # broker on :9000
# .env.development.local
VITE_PEER_HOST=localhost
VITE_PEER_PORT=9000
VITE_PEER_SECURE=false
```

## Tests

```bash
npm test             # Vitest: every game engine, hand evaluator, side pots, host protocol
npm run test:e2e     # Playwright: host + 2 friends join by code/link and play Color Clash; Callbreak vs bots
npm run lint
npm run build
```

The end-to-end tests start their own PeerJS broker and dev server. Run `npx playwright install chromium` once beforehand.

## Deploy on Vercel

1. Push this repo to GitHub.
2. In Vercel: **Add New → Project → Import** the repo.
3. Framework preset: **Vite** (build `npm run build`, output `dist`).
4. Deploy.

`vercel.json` already rewrites every path to `index.html`, so links like `/join/4821` work. Nothing else needs configuring.

Optional environment variables:

| Variable | Purpose |
| --- | --- |
| `VITE_PEER_HOST`, `VITE_PEER_PORT`, `VITE_PEER_PATH`, `VITE_PEER_SECURE` | Use your own PeerJS broker instead of the public cloud |
| `VITE_TURN_URL`, `VITE_TURN_USERNAME`, `VITE_TURN_CREDENTIAL` | Add a TURN relay for networks that block direct connections |

## Troubleshooting

- **"Found the room, but couldn't reach the host's phone"**: college and office Wi-Fi often isolates devices so phones can't talk to each other. Have one person turn on a **mobile hotspot** and everyone (host included) join it. Mobile data on every phone usually works too.
- **"No open room with that code"**: the host must keep Adda Arcade open. If their screen locked, they open the app again and the room resumes with the same code.
- **The host refreshed or the app closed**: reopen it on the same phone. The home screen offers **Resume**, and friends reconnect on their own within about 90 seconds.
- **A friend dropped out mid-game**: their seat waits 20 seconds, then a bot plays for them until they rejoin with the same code.
- **No sound**: tap anywhere once (browsers block audio until you interact), and check the setting in Settings.

## Project layout

```
src/core        GameModule interface, seeded RNG, card helpers
src/games       pure rules modules (one per game), no React
src/net         protocol, PeerJS wiring, host authority, client reconnect
src/store       Zustand stores (profile/settings, session)
src/tables      one React table per game
src/screens     home, join, lobby, game screen, settings
scripts         sound and icon generators, local PeerJS broker
tests, e2e      Vitest unit tests, Playwright multiplayer tests
```

The sound effects are synthesised by `scripts/make-sounds.mjs` and are original. Color Clash uses its own name and card designs and is not affiliated with any commercial card game.
