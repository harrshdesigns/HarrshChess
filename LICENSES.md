# Licences and notices

LAN Chess is licensed under the **GNU General Public License v3.0 or later** (see [LICENSE](LICENSE)),
because it builds on Stockfish, chessops and chessground, which are GPL.

## Bundled in the build

| Component | Author | Licence | Source |
| --- | --- | --- | --- |
| Stockfish.js 19 (lite single-threaded WASM) and Stockfish | Chess.com, Nathan Rugg, the Stockfish developers | GPL-3.0 | https://github.com/nmrugg/stockfish.js , https://github.com/official-stockfish/Stockfish |
| chessops | Niklas Fiekas | GPL-3.0-or-later | https://github.com/niklasf/chessops |
| chessground (including its board CSS) | Lichess team | GPL-3.0-or-later | https://github.com/lichess-org/chessground |
| React, React DOM, Scheduler | Meta Platforms | MIT | https://github.com/facebook/react |
| ws | Einar Otto Stangvik and contributors | MIT | https://github.com/websockets/ws |
| node-qrcode (and dijkstrajs) | Ryan Day and others | MIT | https://github.com/soldair/node-qrcode |
| @badrap/result | Badrap Oy | MIT | https://github.com/badrap/result |

The engine's licence text is also shipped next to it (`engine/Copying.txt`).

## Piece sets (`client/public/pieces`)

| Set | Author | Licence | Source |
| --- | --- | --- | --- |
| cburnett | Colin M.L. Burnett | Multi-licensed by the author, including BSD and GPLv2+ | https://en.wikipedia.org/wiki/User:Cburnett (copy shipped with chessground) |
| chessnut | Alexis Luengas | Apache-2.0 | https://github.com/LexLuengas/chessnut-pieces |
| rhosgfx | RhosGFX | CC0 1.0 | https://rhosgfx.itch.io/ |
| fantasy | Maurizio Monge | MIT | https://github.com/maurimo/chess-art |
| celtic | Maurizio Monge | MIT | https://github.com/maurimo/chess-art |

The chessnut, rhosgfx, fantasy and celtic files were taken from the Lichess repository (`public/piece`),
whose `COPYING.md` records the authors and licences above.

## Data (`client/public/data`)

| Data | Source | Licence |
| --- | --- | --- |
| Opening names and ECO codes | https://github.com/lichess-org/chess-openings | CC0 1.0 |
| Puzzles (a sample of about 4,400) | https://database.lichess.org/#puzzles | CC0 1.0 |

## Made for this project

Board colour themes (CSS) and all sounds (synthesised at run time with Web Audio). Only system fonts are used.

## Portable folder

`runtime/node.exe` is Node.js (MIT licence, with third-party notices): https://github.com/nodejs/node/blob/main/LICENSE
The project source is included in `source/`.
