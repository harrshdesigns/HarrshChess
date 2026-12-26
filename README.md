# LAN Chess

Browser chess for two PCs on the same network, joined by a 6 character room code, with Stockfish
analysis that runs in the browser. **Nothing needs the internet after the one-time setup.**

- One PC is the **host**: it runs a small server.
- The other PC only needs a **browser**.

## Windows app and Android app

```
npm run windows   # release/LanChess-Setup.exe
npm run apk       # release/LanChess.apk (needs a JDK and the Android SDK)
```

**Windows:** run `LanChess-Setup.exe`. It installs for your user (no administrator needed) with Start menu and desktop shortcuts; remove it from Windows Settings → Apps, which keeps your saved games. LAN Chess starts the server, opens the game in its own window and stays in the tray; right-click the tray icon to quit. The launcher is not code-signed, so if the installer came from the internet, Windows may say "Unknown publisher": choose **More info → Run anyway**.

**Android (10 or newer):** copy `LanChess.apk` to the phone, open it and allow installing from that app when asked. It works offline; only online friend games and the new-version check use the internet. The app plays over the internet only; a PC joins it by choosing **Over the internet**.

The APK is signed with the key in `release-key/`, which is created on the first build and is not in git. Back it up: an update signed with a different key cannot be installed over the old app.

## Play online and install it as an app

The website build (Vercel) adds online play with a room code, peer to peer:

- The device that creates the room runs the game, so keep the app open there. The others reach it through a relay.
- Messages pass through the public EMQX relay (`broker.emqx.io`), so it works on any network, including mobile data. They are encrypted with a key made from the room code. Set `VITE_RELAY` when building to use another MQTT relay.
- History, players and stats stay in each browser.
- **Install**: Android/desktop Chrome or Edge: *Install app* in the address bar or menu. iPhone/iPad: Safari → Share → *Add to Home Screen*. After the first visit everything except online play works offline.

The LAN version can also play over the internet: choose *Over the internet* in the lobby.

Deploying: push this repository to GitHub, import it in Vercel and press Deploy (`vercel.json` holds the settings). Every later push deploys itself.
Locally: `npm run build:web`, `npm run preview:web`, and `npm run test:web` (needs internet).

## Setup (once, with internet)

Needs [Node.js](https://nodejs.org) 22 or newer on the host.

```powershell
npm install
```

```powershell
npm run build
```

The openings, puzzles and piece sets are already in `client/public`. `npm run data` downloads them again if you ever want fresh copies.

## Play

Double-click **`start-chess.bat`** (or run `npm start`). The window prints the addresses:

```
On this PC:        http://localhost:3000
On the other PC:   http://192.168.1.10:3000   (Wi-Fi)
```

1. On the host, open the lobby, choose variant, time control and colour, and press **Create room**.
2. On the other PC, open the host's address (type it, or scan the QR code), enter the room code and press **Join**.
   **Watch** joins as a spectator.

Keep the server window open while playing. Rooms can only be created on the host PC.

## A PC without Node.js: the portable folder

```powershell
npm run portable
```

This builds `portable\LanChess` with its own Node runtime. Copy the folder (USB stick is fine) to any 64-bit Windows PC and
run `start-chess.bat` there. Saved games are kept in its `data` folder.

## Finding the host's LAN address

The server window lists every address. You can also run this on the host and read "IPv4 Address":

```powershell
ipconfig
```

If several are listed, use the one of the adapter that connects to the other PC. Ignore virtual adapters (vEthernet, WSL, VirtualBox).

## Windows Firewall (host PC)

The first start may ask for permission: tick **Private networks** and allow. If it did not ask, open PowerShell **as administrator** and run:

```powershell
New-NetFirewallRule -DisplayName "LAN Chess" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private
```

The network must be marked Private (Settings → Network & internet → your connection → **Private network**).

## Connecting the two PCs without internet

**Through a router** (its internet cable can be unplugged): join both PCs to the same Wi-Fi or plug both into its LAN ports.
Guest Wi-Fi networks usually block PCs from seeing each other.

**Direct Ethernet cable**: connect the PCs with any network cable. Without a router, Windows gives each an address starting
`169.254.` after about a minute; use the host's one. If you prefer fixed addresses, set IPv4 manually on both:
`192.168.50.1` on the host and `192.168.50.2` on the other PC, mask `255.255.255.0`, no gateway.
Windows may call this an "Unidentified network" and treat it as **Public**; then either change the profile to Private
(administrator PowerShell: `Set-NetConnectionProfile -InterfaceAlias "Ethernet" -NetworkCategory Private`) or create the firewall rule with `-Profile Any`.

**Wi-Fi hotspot**: on one PC, Settings → Network & internet → **Mobile hotspot**, then join it from the other PC. If the host PC runs the hotspot,
its address is normally `192.168.137.1`. Windows may refuse to start a hotspot with no network connection at all; a phone hotspot with mobile data
switched off works too, as long as the phone lets its clients talk to each other.

## What is in it

- LAN games with spectators, server-checked moves and clocks, reconnect after refresh, cable pull or sleep, and recovery after a server restart
- Clocks (or **Unlimited**, no clock, in every mode with a clock): Fischer, Bronstein, simple delay, multi-stage, custom, unlimited; +15 s for the opponent
- All rules and draws (threefold and 50-move claimable, fivefold and 75-move automatic), draw offers, takebacks, abort, resign, rematch, match score, chat
- Variants: Standard, Chess960, King of the Hill, Three-check, Antichess, Atomic, Horde, Racing Kings, Crazyhouse
- Premoves, arrows and circles (right-click; Shift or Alt for other colours), keyboard move input, move confirmation, blindfold and zen modes, 5 piece sets, 6 boards, dark and light
- **Opening practice**: drill any opening in the bundled book against Stockfish, with a warning when you leave the line
- **Personal stats**: win rate by colour, variant and opening, from the games saved on each device
- **Resume**: unfinished LAN games are listed in the lobby for 30 days; pass-and-play and bot games survive a refresh
- **Light and dark mode**: switch at the bottom of the side bar; each browser remembers its choice
- **Miniplayer**: a small separate window with only the board, for games, analysis, puzzles and opening drills (allow popups if the browser asks; it does not stay on top). Close it to get everything back. Arrow keys step through moves; a wrong puzzle or drill move is taken back, and a solved puzzle moves on to the next. Clocks, chat, resign and draw offers are in the full window.
- Pass and play, play 16 bots rated from 250 to 3200 (approximate), each with its own openings and style, with a rating, graph and crowns for you; profiles with titles; a review with accuracy after each game, analysis board with variations, full game review, puzzles, position editor
- **Friends**: under Profile, swap friend codes and challenge each other from inside the app (needs the internet, and both apps open)
- **Training**: daily puzzle with a streak, 3 and 5 minute puzzle rush, tactic lessons, endgame drills against Stockfish, the mistakes from your own reviewed games, and achievements
- **Accessibility and language**: larger text, high contrast, moves said aloud, and Hindi menus and buttons
- **In the apps**: a notice when a newer [release](https://github.com/harrshdesigns/HarrshChess/releases) is published (tag it `v` plus the version, and attach the installer and APK)
- **Backup**: Settings → Backup saves profiles, games, puzzles and settings to one file that another device can restore (the host PC's own `data/` folder is separate)
- On phones: vibration, the screen stays on during a game, drag the move strip to step through moves, and share a game as a picture with its moves
- PGN and FEN import/export, board image, game history, player profiles with Elo and head-to-head

Keys: ← → step through moves, ↑ ↓ jump to start or end, `f` flips the board.

### How some things behave

- **Clocks** start once both sides have made their first move.
- **Resuming a LAN game**: when both players have left, the game and its clocks pause until both are back. On a new browser,
  join with the room code and exactly your old name to get your seat back; this only works while that seat is empty.
- **Disconnects**: a player's own clock waits for the grace period (a total per game), then runs. After a server restart clocks stay frozen until a player returns.
- **Fair play**: while a PC is playing or watching a live LAN game, the engine, hints and opening names are off on it, and the server refuses to send engine files to it.
- **History** is kept twice. Each device saves the games it plays or watches in its own browser (History → **This device**), and the host
  keeps its copy in `data/` (**Host PC**). Browser storage belongs to one address: if the host's address changes, the other PC's browser
  starts an empty list, and clearing browser data erases it. Use **Export** for a lasting copy.
- **Reconnecting** uses a token saved in the browser. Opening your room in a second tab of the same browser moves your seat to that tab.
- **Who can do what**: there are no accounts. Anyone who can open the page on your network can see and delete saved games, so use it on a network you trust.

## Stronger engine (optional)

The bundled engine is the small "lite" Stockfish, already far stronger than any person. For the full network (about 95 MB):

```powershell
npm run engine:full
```

Restart the server, then tick **Strong engine** in the analysis panel. To add it to a portable folder, run this before `npm run portable`,
or copy the `engine-full` folder next to its `start-chess.bat`.

## Troubleshooting

| Problem | Try |
| --- | --- |
| Other PC cannot open the page | Check the firewall rule and Private profile; use the exact address from the server window; from the other PC run `Test-NetConnection 192.168.1.10 -Port 3000` |
| "Port 3000 is already in use" | Close the other copy, or start with another port: `$env:PORT=3001; npm start` |
| "No network found" | Connect the cable, Wi-Fi or hotspot first, then restart the server |
| "Open this app by IP address" | Use the IP address (or the PC's own name), not another alias |
| "Too many wrong codes" | Wait one minute |
| Engine buttons missing | A live LAN game is running on this PC, or the variant is not Standard or Chess960 |
| No sound on the other PC | Click once anywhere on the page; browsers block sound until then |
| Address changed since last time | Routers hand out new addresses; read it again from the server window |

## Development

```powershell
npm test
```

```powershell
npm run build; npm run test:e2e
```

The browser tests use the installed Microsoft Edge, play the second PC through this machine's LAN address and block every other network request.
`npm run dev` starts the game server and the Vite dev server together.

| Folder | Contents |
| --- | --- |
| `shared/` | Rules, clocks, protocol, PGN, evaluation (used by both sides). Move classification thresholds: `shared/analysisConfig.ts` |
| `server/` | HTTP + WebSocket server, rooms, JSON storage |
| `client/` | The web app (React, chessground, Stockfish worker) |
| `data/` | Saved games, rooms and profiles (created on first run) |

## Licence

GPL-3.0-or-later. See [LICENSE](LICENSE) and [LICENSES.md](LICENSES.md).
