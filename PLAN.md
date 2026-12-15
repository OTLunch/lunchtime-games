# Lunchtime Games: the plan (for Larry to check with Kevin)

**The idea:** one website. You sign in once with a username, then use tabs at the top to play Solitaire, Lunar Lander or Tank Wars. Every game saves its stats under the signed-in player. Usernames are unique, ignoring upper/lower case ("Larry" and "larry" are the same person).

## What we found today
| Game | Where its stats live now |
|---|---|
| Solitaire | **Online, in Supabase** (a `players` table). It's live, with real players already (Larry, Kathy and others). |
| Lunar Lander | In the browser only (localStorage), through one file, `pilots.js`. |
| Tank Wars | No stats saved. Its online play already uses the same Supabase project as Solitaire. |

## The proposed approach

**1. One website, with the games copied inside it.**
The `Lunchtime Games` folder holds the hub page plus a copy of each game under `games/`. From now on, new work on any of the three games happens here. The old folders and their Netlify sites can stay up as they are, but stop changing.
*Why:* a browser only shares saved data between pages on the same website, so a shared sign-in is easiest when everything is one site. One folder also means one GitHub repository and one Netlify site.

**2. Each game sits in its own frame inside its tab.**
The hub page shows each game as a small page inside a frame (an "iframe"). The games barely change and can't trip over each other (they each have things with the same names inside them, like `state` and `SUPABASE_URL`).

**3. One shared player file that every game uses.**
`shared/players.js` keeps the list of players, who is signed in, and each player's stats for each game (kept apart by a game name: `solitaire`, `lunar-lander`, `tank-wars`). A game reports a result by calling one function: "update my stats for this player". It's the same pattern Lunar Lander's `pilots.js` already uses.

**4. Where usernames and stats live: browser storage now, Supabase next.**
Right now `players.js` saves in the browser, so it only works on one computer. Since Solitaire already has real players online, the next big step should be moving `players.js` to Supabase. Only that one file changes; the games don't. The Supabase design would be:
- a `players` table: one row per username, unique ignoring case
- a `game_stats` table: one row per player per game
- Solitaire's existing players and stats copied across, so nobody loses their record.

## What's working now (first stretch: done)
- The hub page: sign-in (new name, or pick yours from a list), three game tabs, a "Playing as" name with a Switch button. It remembers who's signed in and which tab you used last.
- **Lunar Lander is connected:** it skips its own sign-in and flies as the hub's player, and its flights and scoreboard are saved under that player. Its own Switch button opens the hub's sign-in.
- **Tank Wars is connected (added later the same day):** every finished battle is saved under the signed-in player, and a 🏆 Top Players screen shows Top 5 lists and an All Players table.
- **Solitaire is connected (later the same day):** it plays as the hub's player and keeps saving to its online Supabase records, so everyone's history carried straight over. A game played in the hub counts on the live Solitaire board too.

## Questions for Kevin
1. Is it OK to copy the three games into one folder and one GitHub repository, rather than keep three separate ones?
2. Are frames (iframes) fine for showing each game, or would he rather each game be its own full page with a shared menu bar?
3. Should we move to Supabase now (before connecting Solitaire, so Solitaire's live records carry straight over), or connect all three games locally first?
4. Supabase design: is one `game_stats` row per player per game, with the stats stored as a flexible bundle (JSON), OK? Or should each game get its own table with proper columns?
5. Safety: today anyone with the page could change anyone's stats (Solitaire works this way already). Is that fine for friends and family, or should we add a little protection (such as database rules that only allow adding to stats)?
6. What should Tank Wars count? Suggestion: games played, wins and losses against the computer at each level, and 2-player and online games.

## Next steps (after Kevin's OK)
1. ~~Connect Solitaire~~ (done; it kept its online records)
2. ~~Add stats to Tank Wars~~ (done)
3. ~~Move `players.js` to Supabase~~ (done 2026-12-15)
4. New GitHub repository and one Netlify site for Lunchtime Games
