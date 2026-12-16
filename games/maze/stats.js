// =============================================================
//  PLAYER STATS for Tilt Maze
//
//  Players are the site's shared players (see ../../shared/players.js).
//  This file keeps each player's maze numbers under the game id 'maze',
//  and draws the Top Players screen.
//
//  Saved for each player:
//    solved:  mazes finished, all sizes
//    easy / medium / hard: { solved, bestMs }  (bestMs = fastest time,
//             in thousandths of a second; null until one is finished)
// =============================================================
const MAZE_GAME_ID = 'maze';
const SIZE_NAMES = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

function newMazeStats() {
    return {
        solved: 0,
        easy:   { solved: 0, bestMs: null },
        medium: { solved: 0, bestMs: null },
        hard:   { solved: 0, bestMs: null },
    };
}

// Fill in anything missing, so older saved records still work
function mazeWithDefaults(saved) {
    const fresh = newMazeStats();
    const s = { ...fresh, ...saved };
    for (const size of Object.keys(SIZE_NAMES)) s[size] = { ...fresh[size], ...(saved && saved[size]) };
    return s;
}

// The signed-in player's name, or null (for example, this page opened on its own)
function signedInPlayer() {
    return typeof LunchtimePlayers === 'undefined' ? null : LunchtimePlayers.current();
}

// 12345 -> "12.3"
function showTime(ms) {
    return ms == null ? '—' : (ms / 1000).toFixed(1);
}

// This player's saved numbers (empty ones if they haven't played yet)
async function myMazeStats() {
    const name = signedInPlayer();
    if (!name) return newMazeStats();
    return mazeWithDefaults(await LunchtimePlayers.getStats(MAZE_GAME_ID, name));
}

// Save one finished maze. Returns { stats, newBest } after saving.
async function recordSolve(size, ms) {
    const name = signedInPlayer();
    if (!name) return null;
    let newBest = false;
    const stats = await LunchtimePlayers.updateStats(MAZE_GAME_ID, name, (saved) => {
        const s = mazeWithDefaults(saved);
        s.solved += 1;
        s[size].solved += 1;
        if (s[size].bestMs == null || ms < s[size].bestMs) {
            s[size].bestMs = ms;
            newBest = true;
        }
        return s;
    });
    return { stats, newBest };
}

// ---------- The Top Players screen ----------
const TOP5_LISTS = [
    ...Object.entries(SIZE_NAMES).map(([size, label]) => ({
        title: `Fastest ${label}`,
        include: (p) => p[size].bestMs != null,
        order: (a, b) => a[size].bestMs - b[size].bestMs,
        show: (p) => showTime(p[size].bestMs) + 's',
    })),
    {
        title: 'Most Mazes Solved',
        include: (p) => p.solved > 0,
        order: (a, b) => b.solved - a.solved,
        show: (p) => p.solved,
    },
];

function cell(tag, text, className) {
    const el = document.createElement(tag);
    el.textContent = text; // textContent keeps odd names harmless
    if (className) el.className = className;
    return el;
}

async function fillScoreboard() {
    const me = signedInPlayer();
    const grid = document.getElementById('top5-grid');
    const status = document.getElementById('score-status');
    grid.innerHTML = '';
    status.textContent = 'Loading…';

    let players;
    try {
        players = (await LunchtimePlayers.allStats(MAZE_GAME_ID))
            .filter((p) => p.stats && p.stats.solved > 0)
            .map((p) => ({ name: p.name, ...mazeWithDefaults(p.stats) }));
    } catch (error) {
        status.textContent = "Couldn't load the scores: " + error.message;
        return;
    }
    status.textContent = players.length ? '' : 'No mazes finished yet. Be the first!';
    fillAllPlayers(players, me);

    const medals = ['🥇', '🥈', '🥉', '4.', '5.'];
    TOP5_LISTS.forEach((list) => {
        const ranked = players.filter(list.include)
            .sort((a, b) => list.order(a, b) || a.name.localeCompare(b.name))
            .slice(0, 5);
        const card = cell('div', '', 'top5-card');
        card.appendChild(cell('h3', list.title));
        const ol = document.createElement('ol');
        if (!ranked.length) ol.appendChild(cell('li', 'No one yet', 'empty'));
        ranked.forEach((p, i) => {
            const li = document.createElement('li');
            if (p.name === me) li.className = 'me';
            li.append(cell('span', medals[i] + ' ' + p.name), cell('span', list.show(p)));
            ol.appendChild(li);
        });
        card.appendChild(ol);
        grid.appendChild(card);
    });
}

// The All Players table, most mazes solved first. The leader of each
// column gets a ⭐, like Lunar Lander's board (ties all get one).
function fillAllPlayers(players, me) {
    const rows = document.getElementById('score-rows');
    rows.innerHTML = '';
    const sizes = Object.keys(SIZE_NAMES);
    const mostSolved = Math.max(0, ...players.map((p) => p.solved));
    const fastest = {};
    for (const size of sizes) {
        const times = players.map((p) => p[size].bestMs).filter((ms) => ms != null);
        fastest[size] = times.length ? Math.min(...times) : null;
    }

    [...players]
        .sort((a, b) => b.solved - a.solved || a.name.localeCompare(b.name))
        .forEach((p, i) => {
            const tr = document.createElement('tr');
            if (p.name === me) tr.className = 'me';
            const values = [
                i + 1,
                p.name,
                p.solved + (p.solved > 0 && p.solved === mostSolved ? ' ⭐' : ''),
                ...sizes.map((size) => p[size].bestMs == null ? '—'
                    : showTime(p[size].bestMs) + 's' + (p[size].bestMs === fastest[size] ? ' ⭐' : '')),
            ];
            values.forEach((v) => tr.appendChild(cell('td', v)));
            rows.appendChild(tr);
        });
}

// Switch between the "Top 5" lists and the "All Players" table
function showScoreTab(which) {
    document.getElementById('view-top5').classList.toggle('hidden', which !== 'top5');
    document.getElementById('view-all').classList.toggle('hidden', which !== 'all');
    document.getElementById('tab-top5').classList.toggle('active', which === 'top5');
    document.getElementById('tab-all').classList.toggle('active', which === 'all');
}
document.getElementById('tab-top5').addEventListener('click', () => showScoreTab('top5'));
document.getElementById('tab-all').addEventListener('click', () => showScoreTab('all'));
