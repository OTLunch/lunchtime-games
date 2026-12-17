// =============================================================
//  CODE BOTS: each player's bots and their records
//
//  Every player has 3 bots. Each bot has a name (like "Fred"), a
//  language, and a program. They're saved online under the player's
//  name (Supabase, through shared/players.js, game id 'code-bots'),
//  with a copy in this browser so the page opens quickly.
//
//  What's saved online for each player:
//    {
//      bots:   [ { name, language, code: { simple, js } }, x3 ],
//      record: { '1': { wins, losses, draws, vs: { 'Kevin|2': { wins, losses, draws } } }, '2': ..., '3': ... }
//    }
//  The record counts ranked battles against other players' bots only.
//  'Kevin|2' means Kevin's bot number 2 (its name can change; its number can't).
// =============================================================

const BOT_SLOTS = 3;
const CB_GAME_ID = 'code-bots';
const CB_SAVE = 'codebots.';
const BOT_NAME_LENGTH = 16;
const ONLINE_SAVE_DELAY = 1500;   // ms after typing stops before saving online

const BotStore = (() => {
    const online = typeof LunchtimePlayers !== 'undefined';
    const player = online ? LunchtimePlayers.current() : null;
    // This player's copy in the browser (kept apart, in case family members share a computer)
    const localKey = player ? `${CB_SAVE}player.${player.toLowerCase()}.bots` : `${CB_SAVE}bots`;
    const OLD_USED = CB_SAVE + 'oldProgramsMoved';

    let bots = null;
    let onStatus = () => {};
    let timer = null;
    let saving = Promise.resolve();

    function cleanBot(bot, slot) {
        bot = bot && typeof bot === 'object' ? bot : {};
        const code = bot.code && typeof bot.code === 'object' ? bot.code : {};
        return {
            name: String(bot.name || '').trim().slice(0, BOT_NAME_LENGTH) || `Bot ${slot}`,
            language: bot.language === 'js' ? 'js' : 'simple',
            code: {
                simple: typeof code.simple === 'string' ? code.simple : EXAMPLES.simple[slot === 1 ? 'Hunter' : 'Blank'],
                js: typeof code.js === 'string' ? code.js : EXAMPLES.js[slot === 1 ? 'Hunter' : 'Blank'],
            },
        };
    }
    const cleanBots = list => Array.from({ length: BOT_SLOTS }, (_, k) => cleanBot(Array.isArray(list) ? list[k] : null, k + 1));

    // Before bots were saved online, the red robot's Programs 1-3 were kept in this
    // browser. The first player to use bots here starts with those.
    function oldPrograms() {
        return cleanBots([1, 2, 3].map(slot => {
            const get = lang => localStorage.getItem(`${CB_SAVE}code.0.${slot}.${lang}`)
                ?? (slot === 1 ? localStorage.getItem(`${CB_SAVE}code.0.${lang}`) : null) ?? undefined;
            return { language: localStorage.getItem(`${CB_SAVE}lang.0.${slot}`), code: { simple: get('simple'), js: get('js') } };
        }));
    }

    function readLocal() {
        try {
            const saved = JSON.parse(localStorage.getItem(localKey));
            if (Array.isArray(saved)) return cleanBots(saved);
        } catch { /* fall through */ }
        return localStorage.getItem(OLD_USED) ? cleanBots([]) : oldPrograms();
    }
    function writeLocal() {
        localStorage.setItem(localKey, JSON.stringify(bots));
        localStorage.setItem(OLD_USED, player || 'not signed in');
    }

    async function saveOnline() {
        if (!player) return;
        const copy = JSON.parse(JSON.stringify(bots));
        onStatus('saving');
        try {
            // Only the bots are replaced; the record (which other players' battles
            // also change) is read fresh and kept as it is.
            await LunchtimePlayers.updateStats(CB_GAME_ID, player, stats => ({ ...(stats || {}), bots: copy }));
            onStatus('saved');
        } catch (error) {
            console.error('Could not save bots online:', error);
            onStatus('error');
        }
    }

    function emptyRecord() { return { wins: 0, losses: 0, draws: 0 }; }

    return {
        player,
        signedIn: !!player,

        // status: 'local', 'loading', 'saving', 'saved', 'error', 'offline'
        onStatus(fn) { onStatus = fn; },

        // My 3 bots, right away from this browser
        loadLocal() {
            bots = readLocal();
            return bots;
        },

        // Then the online copy, which wins if there is one
        async loadOnline() {
            if (!player) { onStatus('local'); return bots; }
            onStatus('loading');
            try {
                const stats = await LunchtimePlayers.getStats(CB_GAME_ID, player);
                if (stats && Array.isArray(stats.bots)) {
                    bots = cleanBots(stats.bots);
                    writeLocal();
                    onStatus('saved');
                } else {
                    onStatus('new');    // nothing online yet: saved when a bot is first changed
                }
            } catch (error) {
                console.error('Could not load bots online:', error);
                onStatus('offline');
            }
            return bots;
        },

        bots() { return bots; },

        // Call after changing a bot: saved in the browser now, online a moment later
        changed() {
            writeLocal();
            if (!player) return;
            onStatus('waiting');
            clearTimeout(timer);
            timer = setTimeout(() => { timer = null; saving = saveOnline(); }, ONLINE_SAVE_DELAY);
        },

        // Save online straight away (before a ranked battle, or when the page is closed)
        async saveNow() {
            if (!player) return;
            if (timer) { clearTimeout(timer); timer = null; saving = saveOnline(); }
            await saving;
        },

        // Every player who has saved bots: [{ name, bots, record }]
        async everyone() {
            const rows = await LunchtimePlayers.allStats(CB_GAME_ID);
            return rows
                .filter(r => r.stats && Array.isArray(r.stats.bots))
                .map(r => ({ name: r.name, bots: cleanBots(r.stats.bots), record: r.stats.record || {} }));
        },

        // Add one ranked result ('wins', 'losses' or 'draws') to a player's bot,
        // against another player's bot (key like 'Kevin|2')
        async addResult(name, slot, against, result) {
            await LunchtimePlayers.updateStats(CB_GAME_ID, name, stats => {
                stats = stats || {};
                const record = stats.record || {};
                const mine = record[slot] || { ...emptyRecord(), vs: {} };
                mine.vs = mine.vs || {};
                const vs = mine.vs[against] || emptyRecord();
                mine[result] = (mine[result] || 0) + 1;
                vs[result] = (vs[result] || 0) + 1;
                mine.vs[against] = vs;
                record[slot] = mine;
                return { ...stats, record };
            });
        },

        emptyRecord,
        key: (name, slot) => `${name}|${slot}`,
        splitKey(key) {
            const at = key.lastIndexOf('|');
            return { name: key.slice(0, at), slot: Number(key.slice(at + 1)) };
        },
    };
})();
