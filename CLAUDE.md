# Lunchtime Games — Project Context

## Who is this for?
Built by Larry with Claude. Kevin (his son, experienced with game development) advises; defer to Kevin on architecture decisions. Keep explanations beginner-friendly and avoid jargon unless it is explained. Larry often speaks his requests by voice, so messages may contain stray dictation.

## Project Goal
One website where a player signs in once with a username, then uses tabs to play Solitaire, Lunar Lander, Tank Wars or Tilt Maze. Usernames are unique, ignoring upper/lower case. Every game records its stats under the signed-in player. See `PLAN.md` for the plan Larry is checking with Kevin.

## Files
| File | What it does |
|---|---|
| `index.html`, `hub.css`, `hub.js` | The hub: sign-in screen, game tabs, "Playing as" name. Each game opens in its own frame (iframe) the first time its tab is clicked. |
| `shared/players.js` | The one place players and stats are saved (`LunchtimePlayers`). **Online in Supabase since 2026-12-15** (tables `lunchtime_players` and `lunchtime_stats`, in the same project as Solitaire and Tank Wars). Pages must load the supabase-js library before it. Only who is signed in stays in the browser. The first time a browser connects, it copies that browser's old local players online once (`lunchtime.copiedOnline`). |
| `manifest.webmanifest`, `icons/` | Phones: "Add to Home Screen" opens the site full screen like an app (iPhone and Android). The hub also has a ⛶ Full screen button, shown only where the browser allows it (Android, computers; not iPhone). The hub fills the *visible* screen (`100dvh`) so phone toolbars don't hide Lunar Lander's touch buttons. Larry confirmed touch buttons and full screen work on his phone (2026-12-16). The browser pane can't test real full screen. |
| `supabase-setup.sql` | Makes the two online tables and their rules (anyone can read, add players and save stats; nobody can delete). Larry ran it on 2026-12-15; it also copied Solitaire's 4 player names into `lunchtime_players`. |
| `games/lunar-lander/` | Copy of Lunar Lander (taken 2026-12-15 from the Lunar Lander folder, including its uncommitted changes). **Connected:** its `pilots.js` saves under game id `lunar-lander`. |
| `games/solitaire/` | Copy of Solitaire (from its folder, 2026-12-15). **Connected (2026-12-15, Larry's choice):** plays as the hub's signed-in player, but its stats still live **online in Supabase's `players` table**, the records the old stand-alone Solitaire site used (that site, lunchtimesolitare.netlify.app, was deleted 2026-12-16; Lunchtime Games is now the only place to play) (matched by name, ignoring case; `%` and `_` escaped in the lookup). Picking a name on its own player screen (when nobody is signed in) also signs that player in to the hub (`joinLunchtimePlayer()`). If the online lookup fails, `statsUnavailable` stops any save, so a record is never overwritten with zeros. **Testing: never let a test win or start a New Game against the real database; swap `dbSavePlayer` for a stand-in first.** |
| `games/tank-wars/` | Copy of Tank Wars (2026-12-15). **Connected (2026-12-15):** `stats.js` saves each finished battle under game id `tank-wars` (`saveResult()` in `game.js`, called from `showGameOver()`, once per battle) and draws the 🏆 Top Players screen (Top 5 lists and an All Players table; the leader of each column gets a ⭐, and Win % needs 3 battles for one), opened from the menu and game over screens. Counts: battles, wins, losses, ties; per computer level 1–5; 2 Players (the signed-in player is the left tank, shown with their name); Online; toughest computer level beaten. Opened on its own with nobody signed in, it saves nothing. |
| `games/maze/` | **Tilt Maze (new, 2026-12-16).** A new random maze each time (Easy ~60 squares, Medium ~150, Hard ~300, shaped to fit the screen). Roll a steel ball from the top-left to the green hole: tilt the phone (motion sensor; iPhones ask permission on the Start tap; the way the phone is held at Start counts as flat. Since 2026-12-16 tilt is worked out from which way "down" points, not straight from the beta/gamma angles, which went wrong on an upright iPad; see `sensorPull()`). Which way the screen is turned is found from how the device is held at Start (`screenTurn()`: the lowest edge is the bottom), because Larry's wife's 13" iPad Pro reported "upright" while sideways, swapping the directions by 90°. A tilt of 4° toward you is enough. Held flatter than that, `guessedTurn()` goes by the browser, except on iPhones/iPads where a wide page reported as "upright" is taken as sideways (90°, or 270° if the browser says landscape-secondary); Android is trusted because some tablets and foldables are naturally wide., arrow keys or W A S D on a computer, or hold a finger/mouse down and the ball rolls toward it. `stats.js` saves under game id `maze`: `solved`, and for each size `{ solved, bestMs }`; 🏆 Top Players shows Top 5 lists (Fastest Easy/Medium/Hard, Most Mazes Solved) and an All Players table where the leader of each column gets a ⭐ (as on Lunar Lander and Tank Wars). The clock starts when the ball first moves. |

## How the pieces talk
- Online (Supabase): `lunchtime_players` (id, name; unique ignoring case) and `lunchtime_stats` (player_id, game, stats as JSON). Solitaire's stats stay in its own `players` table.
- In the browser: `lunchtime.currentPlayer`, `lunchtime.lastTab`, `lunchtime.copiedOnline`, and `lunchtime.players` (the old local records, kept only as a backup).
- A game reads the signed-in player with `LunchtimePlayers.current()` and saves with `LunchtimePlayers.updateStats(gameId, name, change)`.
- A game's own Switch button sends `{ type: 'switch-player' }` to the hub with `postMessage`; the hub shows its sign-in and reloads the open games.
- Opened directly (not in the hub), Lunar Lander still works and shows its own pilot screen.

## Running it locally
Serve the folder, for example `npx --yes http-server -p 8090 -c-1` in this folder, then open http://localhost:8090. Port 8090 keeps its saved data apart from Lunar Lander's own on 8080. Opening `index.html` by double-click hasn't been tested.

## Phases
### Phase 1 — Local hub
- [x] Look at how the three games are built
- [x] Write the plan (`PLAN.md`)
- [ ] Kevin agrees the plan
- [x] Hub page with sign-in and the three game tabs
- [x] Connect Lunar Lander
- [x] Connect Solitaire (stats stay in the online Supabase records)
- [x] Add stats and a Top Players board to Tank Wars (Kevin OK with the stats list)

### Phase 2 — Online players and hosting (current)
- [x] Move `shared/players.js` to Supabase (Solitaire's player names copied across)
- [x] GitHub repository: **https://github.com/OTLunch/lunchtime-games** (public, branch `master`, made 2026-12-15)
- [x] Netlify site: **https://lunchtime-games.netlify.app** (made 2026-12-15 on Larry's Netlify account, which he signs in to with **Continue with GitHub**). Auto-deploys on every `git push` to master; `netlify.toml` says no build, serve the folder as it is. The Netlify command-line tool on this computer is broken, and the browser pane can't open Netlify's GitHub pop-up, so Netlify setup is done in Larry's own browser. Since 2026-12-16 this is the only Netlify project: the old stand-alone sites (lunchtimesolitare, lunchtime-tankwars) and an accidental duplicate of this site (friendly-sherbet-c8070e) were deleted.
- [ ] Share the link with family and friends

### Phase 3 — More games
- [x] Tilt Maze: built and tested in the browser pane (keys, pretend tilt, a stand-in save) on 2026-12-16
- [x] Larry tried the tilt on his Pixel and his wife's iPad: works (2026-12-16)
- [ ] **Code Bots** (robot programming battle), started 2026-12-16. **Local only, on git branch `code-bots` (never pushed): Larry wants it kept off the live site until it's a good working model.** Open at http://localhost:8090/games/code-bots/ (not in the hub yet). Live-site fixes go on `master`: switch back with `git switch master` first.

#### Code Bots (`games/code-bots/`)
Two players each write a program, in **simple commands** (the default, Larry's request 2026-12-16: `simple.js`, one command per line, BASIC-like: FORWARD, BACK, TURN LEFT/RIGHT n, FIRE, WAIT, SCAN WIDE|NARROW AHEAD|LEFT|RIGHT|BEHIND [n], IF check THEN cmd [ELSE cmd] (checks can use brackets; AND/OR go left to right), `name:` + GOTO, SAY; each turn runs from the top until the first action, 1000-line limit; **variables** (2026-12-17): `SET a = expr` (also LET or bare `a = ...`), numbers only, start at 0, kept from turn to turn until Reset, maths + - * / and brackets, built-ins DISTANCE HEALTH X Y HEADING TURN RELOAD, usable wherever a number goes; a variable used but never SET is a mistake (catches typos); **loops** `FOR a = x TO y [STEP n]` ... `NEXT [a]` on their own lines; Step mode shows the variables) or **JavaScript** `onTurn(robot)` (for experienced programmers), chosen per robot; robots fight on a 100×100 arena with random obstacles (the same on both sides, turned around the middle; the map number picks the map). Each turn a robot may use the radar 6 times (was 3; Larry changed it 2026-12-17; **for testing, `engine.js` has it unlimited (Infinity), not committed, Larry's choice: put back to 6 when he says**), then chooses one action (move 1, turn ≤30°, fire, wait); both act at once. Radar `scan(angle, 'wide'|'narrow')`: wide 90°/15 squares, narrow 10°/45; returns `{ what: 'enemy'|'obstacle'|'wall'|'nothing'|'friend', distance }` only (no exact angle, Larry's choice), robots first. Shots reach 25, hit within 1 square of a robot's middle, 20 damage, 5 turns to reload (was 8; Larry 2026-12-17). 3000 turns max. Files: `engine.js` (rules, also loads in Node for tests), `worker.js` (each program runs in its own worker; 0.3 s per turn or it's stopped; errors show with line numbers), `ui.js` (screen, battle loop, drawing), `examples.js` (Hunter, Spinner, Wanderer, Blank in both languages; Sweeper, simple only, shows variables and FOR). Step mode shows which line chose each action, and lights that line's number in the line-number gutter (added 2026-12-17). Each robot (Red, Blue) keeps **3 programs** (Larry's request 2026-12-17), picked with the Program menu; each has its own language and a program per language: `codebots.code.{robot}.{1-3}.{simple|js}`, `codebots.lang.{robot}.{1-3}`, `codebots.slot.{robot}` (older unnumbered saves become Program 1; new Programs 2 and 3 start Blank). Programs, names, map and speed are saved in the browser (`codebots.*`), no Supabase yet. Ideas for later from Larry: teams of 2 or 4 that talk to each other; maybe real-time instead of turns.

## Current Status
> **2026-12-15:** Live at https://lunchtime-games.netlify.app with all three games connected and players and stats online in Supabase. Next: share the link with family and friends. (Larry decided not to bring the stand-alone Lunar Lander's old pilot records across.)

## Notes for Claude
- Check this file at the start of every session, and update the checklist and "Current Status" as work progresses.
- The data is live and shared with family: **tests must not add players or change stats in Supabase** (there is no delete, so test rows can't be removed). Test with reads, duplicate-name checks and re-saving stats unchanged, or swap the save step for a stand-in. Never send deletes to test the rules.
- Larry may be playing in the shared browser pane: back up any browser data before a test that changes it, and put it back afterward.
- Game work now happens in `games/`; the original game folders stay as they were. Their old Claude sessions (Solitaire, Tank Wars, Lunar Lander) were archived 2026-12-16; this session is the one to use.
