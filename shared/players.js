// ---------------------------------------------------------------
// Lunchtime Games: shared player records
//
// Every game on the site loads this one file. It keeps:
//   - the list of players (names are unique, ignoring upper/lower
//     case, so "Larry" and "larry" are the same player)
//   - who is signed in on this computer
//   - each player's stats for each game, kept apart by a game id
//     such as 'lunar-lander' or 'tank-wars'
//
// Players and stats are saved online in Supabase (an online database),
// so every computer sees the same players and scoreboards. The tables
// are made by supabase-setup.sql. Only "who is signed in" stays in this
// browser, since that's different on each computer.
//
// Pages that load this file must load the Supabase library first:
//   <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js"></script>
//
// (Solitaire is the exception for stats: it keeps its own older online
// records in Supabase's "players" table, matched by name.)
// ---------------------------------------------------------------
const LunchtimePlayers = (() => {
    // The same Supabase project Solitaire and Tank Wars use.
    // This key is the public one: it's meant to be in web pages.
    const SUPABASE_URL = 'https://bdfflithcyzwbtuhtwsn.supabase.co';
    const SUPABASE_KEY = 'sb_publishable_AJJXYJV2yvSGIkq5WBqL6A_XkYGk4pB';
    const PLAYERS_TABLE = 'lunchtime_players';
    const STATS_TABLE = 'lunchtime_stats';

    const CURRENT_KEY = 'lunchtime.currentPlayer';
    const OLD_LOCAL_KEY = 'lunchtime.players';            // where players were kept before Supabase
    const COPIED_KEY = 'lunchtime.copiedOnline';          // set once they've been copied online
    const MAX_NAME_LENGTH = 20;

    let client = null;
    function db() {
        if (!client) {
            if (!window.supabase) throw new Error("The online database library didn't load (no internet?)");
            client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
        }
        return client;
    }

    // Supabase answers with { data, error }: hand back the data, or stop with the error
    function check({ data, error }) {
        if (error) throw new Error(error.message || 'Database error');
        return data;
    }

    // Trim spaces and squash double spaces: "  Larry   H " -> "Larry H"
    function cleanName(rawName) {
        return String(rawName || '').trim().replace(/\s+/g, ' ');
    }

    // A name search that ignores upper/lower case. "%" and "_" mean
    // "anything" in this kind of search, so they're made ordinary first.
    function exactly(name) {
        return cleanName(name).replace(/[\\%_]/g, '\\$&');
    }

    // Look a player up by name: { id, name } or null
    async function findPlayer(name) {
        const rows = check(await db().from(PLAYERS_TABLE).select('id, name').ilike('name', exactly(name)).limit(1));
        return rows.length ? rows[0] : null;
    }

    async function playerOrError(name) {
        const player = await findPlayer(name);
        if (!player) throw new Error(`No player called ${name}`);
        return player;
    }

    // Add a player. Returns { error } or { name }.
    async function addPlayer(rawName) {
        const name = cleanName(rawName);
        if (!name) return { error: 'Please type a name.' };
        if (name.length > MAX_NAME_LENGTH) return { error: `Names can be up to ${MAX_NAME_LENGTH} letters long.` };
        try {
            const { error } = await db().from(PLAYERS_TABLE).insert({ name });
            if (error && error.code === '23505') { // "already exists"
                const taken = await findPlayer(name);
                return { error: `"${taken ? taken.name : name}" is already taken. Pick it from the list, or choose another name.` };
            }
            if (error) throw new Error(error.message);
            return { name };
        } catch (e) {
            return { error: `Couldn't reach the online player list (${e.message}). Check the internet and try again.` };
        }
    }

    // One player's stats for one game, or undefined if they haven't played it
    async function readStats(playerId, gameId) {
        const rows = check(await db().from(STATS_TABLE).select('stats')
            .eq('player_id', playerId).eq('game', gameId).limit(1));
        return rows.length ? rows[0].stats : undefined;
    }

    async function writeStats(playerId, gameId, stats) {
        check(await db().from(STATS_TABLE).upsert(
            { player_id: playerId, game: gameId, stats, updated_at: new Date().toISOString() },
            { onConflict: 'player_id,game' }));
    }

    // Before Supabase, players were saved in this browser only. The first
    // time this browser goes online, copy those players and stats across
    // (stats only where the online record has none yet). The local copy
    // is kept as a backup.
    async function copyLocalRecordsOnline() {
        if (localStorage.getItem(COPIED_KEY)) return;
        let local = {};
        try { local = JSON.parse(localStorage.getItem(OLD_LOCAL_KEY)) || {}; } catch { local = {}; }
        for (const player of Object.values(local)) {
            await addPlayer(player.name); // "already taken" is fine
            const online = await findPlayer(player.name);
            if (!online) continue;
            for (const [gameId, stats] of Object.entries(player.games || {})) {
                if ((await readStats(online.id, gameId)) === undefined) await writeStats(online.id, gameId, stats);
            }
        }
        localStorage.setItem(COPIED_KEY, new Date().toISOString());
    }

    // Started as soon as the page loads; everything below waits for it
    let ready = null;
    function whenReady() {
        if (!ready) {
            ready = copyLocalRecordsOnline().catch(error => {
                ready = null; // try again next time (no internet right now?)
                console.error('Could not copy local players online:', error);
            });
        }
        return ready;
    }

    return {
        cleanName,

        // Everyone's names, A to Z
        async listNames() {
            await whenReady();
            const rows = check(await db().from(PLAYERS_TABLE).select('name'));
            return rows.map(r => r.name).sort((a, b) => a.localeCompare(b));
        },

        // Add a new player. Returns { error } if it didn't work, or { name } if it did.
        async add(rawName) {
            await whenReady();
            return addPlayer(rawName);
        },

        // A player's name as saved (with their capitals), or null if there's no such player
        async find(name) {
            const player = await findPlayer(name);
            return player ? player.name : null;
        },

        // Who is signed in on this computer (their name), or null
        current() {
            return localStorage.getItem(CURRENT_KEY) || null;
        },

        setCurrent(name) {
            localStorage.setItem(CURRENT_KEY, cleanName(name));
        },

        signOut() {
            localStorage.removeItem(CURRENT_KEY);
        },

        // One player's stats for one game, or undefined if they haven't played it
        async getStats(gameId, name) {
            await whenReady();
            const player = await playerOrError(name);
            return readStats(player.id, gameId);
        },

        // Change one player's stats for one game.
        // `change` gets the current stats (or undefined the first time) and
        // returns the new stats. The new stats are saved and returned.
        async updateStats(gameId, name, change) {
            await whenReady();
            const player = await playerOrError(name);
            const stats = change(await readStats(player.id, gameId));
            await writeStats(player.id, gameId, stats);
            return stats;
        },

        // Every player with their stats for one game:
        // [{ name: "Larry", stats: {...} or undefined }, ...]
        async allStats(gameId) {
            await whenReady();
            const players = check(await db().from(PLAYERS_TABLE).select('id, name'));
            const rows = check(await db().from(STATS_TABLE).select('player_id, stats').eq('game', gameId));
            const statsById = new Map(rows.map(r => [r.player_id, r.stats]));
            return players.map(p => ({ name: p.name, stats: statsById.get(p.id) }));
        },
    };
})();
