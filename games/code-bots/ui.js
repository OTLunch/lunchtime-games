// =============================================================
//  CODE BOTS: the game screen
//
//  Runs the battle one turn at a time:
//    1. send each robot's brain (its worker) what the arena looks like
//    2. wait for each to choose an action (a stuck program is stopped)
//    3. carry out all the actions together (engine.js)
//    4. draw, and see if someone has won
// =============================================================

const BOTS = [
    { team: 'red',  color: '#ff5c5c', glow: 'rgba(255, 92, 92, ' },    // your bot
    { team: 'blue', color: '#4fa8ff', glow: 'rgba(79, 168, 255, ' },   // the opponent
];
const SPEEDS = [1, 3, 8, 20, 50, 150, Infinity];   // turns per second (Infinity = as fast as possible)
const TURN_TIME_LIMIT = 300;    // ms a program may think each turn before it's stopped
const LOAD_TIME_LIMIT = 2000;   // ms to get a program started
const SAVE = 'codebots.';       // start of the names this game saves things under in the browser
const COMPUTER_BOTS = ['Hunter', 'Spinner', 'Wanderer', 'Sweeper'];

const canvas = document.getElementById('arena');
const ctx = canvas.getContext('2d');

const battle = {
    map: null,
    robots: [],
    turn: 0,
    result: null,
    running: false,
    busy: false,                // a turn is being worked out right now
    brains: [],                 // one { worker, stopped, pending } per robot
    lastScans: [[], []],        // radar looks from the latest turn, for drawing
    shots: [],                  // recent shots, for drawing: { ..., at: time fired }
};
let ranked = null;              // the ranked battle being played, if there is one
let everyone = [];              // players who have saved bots (from BotStore.everyone)

// =============================================================
//  Program boxes with line numbers, and the message boxes
// =============================================================
function makeEditor(panel) {
    const code = panel.querySelector('.code');
    const gutter = panel.querySelector('.gutter');
    const me = { panel, code, gutter, consoleBox: panel.querySelector('.console'), actionLine: 0 };
    me.showLineNumbers = () => {
        const count = code.value.split('\n').length;
        let html = '';
        for (let n = 1; n <= count; n++) html += n === me.actionLine ? `<span class="action-line">${n}</span>\n` : n + '\n';
        gutter.innerHTML = html;
        gutter.scrollTop = code.scrollTop;
    };
    me.markLine = line => { if ((line || 0) !== me.actionLine) { me.actionLine = line || 0; me.showLineNumbers(); } };
    code.addEventListener('scroll', () => { gutter.scrollTop = code.scrollTop; });
    panel.querySelector('.clear-btn').addEventListener('click', () => { me.consoleBox.innerHTML = ''; });
    return me;
}
const panels = [makeEditor(document.getElementById('my-panel')), makeEditor(document.getElementById('opponent-panel'))];

// Tabs above the panels
document.querySelectorAll('.code-tab').forEach(tab => tab.addEventListener('click', () => {
    document.querySelectorAll('.code-tab').forEach(t => t.classList.toggle('active', t === tab));
    document.querySelectorAll('.panel').forEach(p => p.classList.toggle('hidden', p.dataset.panel !== tab.dataset.panel));
    if (tab.dataset.panel === 'records') showRecords();
}));

// A message under a robot's program
function say(i, text, kind, turn) {
    const box = panels[i].consoleBox;
    const line = document.createElement('div');
    line.className = 'line' + (kind ? ' ' + kind : '');
    if (turn != null) {
        const no = document.createElement('span');
        no.className = 'turn-no';
        no.textContent = `T${turn} `;
        line.appendChild(no);
    }
    line.appendChild(document.createTextNode(text));   // text, never HTML: programs can't change the page
    const atBottom = box.scrollTop + box.clientHeight >= box.scrollHeight - 4;
    box.appendChild(line);
    while (box.childElementCount > 400) box.firstElementChild.remove();
    if (atBottom) box.scrollTop = box.scrollHeight;
}

// A bit of page, made safely (names people type are shown as text, never as HTML)
function el(tag, props, ...children) {
    const e = document.createElement(tag);
    Object.assign(e, props || {});
    children.flat().forEach(c => e.append(c instanceof Node ? c : String(c)));
    return e;
}

// =============================================================
//  My bots (the red robot)
// =============================================================
const mine = panels[0];
const myBotSelect = document.getElementById('my-bot');
const myName = document.getElementById('my-bot-name');
const myLang = document.getElementById('my-lang');
const myExample = document.getElementById('my-example');
const saveNote = document.getElementById('save-note');
const mySlotKey = SAVE + (BotStore.player ? `player.${BotStore.player.toLowerCase()}.` : '') + 'bot';
let mySlot = Math.min(BOT_SLOTS, Math.max(1, parseInt(localStorage.getItem(mySlotKey), 10) || 1));
const myBot = () => BotStore.bots()[mySlot - 1];

BotStore.onStatus(status => {
    const who = BotStore.player;
    saveNote.textContent = {
        local: 'Not signed in: your bots are saved on this computer only. Sign in on the Lunchtime Games page to save them online and play ranked battles.',
        loading: `Loading ${who}'s bots…`,
        new: `Your bots will be saved online for ${who} as soon as you change one (give them names!).`,
        waiting: 'Saving soon…',
        saving: 'Saving online…',
        saved: `Your bots are saved online for ${who} ✓  Changes start when you press ⟲ Reset.`,
        error: 'Couldn\'t save online (no internet?). Your bots are kept on this computer and will be saved online when you next type.',
        offline: 'Couldn\'t reach the online records (no internet?). Using the copy on this computer.',
    }[status] || '';
    saveNote.classList.toggle('problem', status === 'error' || status === 'offline');
});

function fillBotList() {
    myBotSelect.innerHTML = '';
    BotStore.bots().forEach((bot, k) => myBotSelect.appendChild(new Option(`${k + 1}: ${bot.name}`, k + 1)));
    myBotSelect.value = String(mySlot);
}

function showMyBot() {
    const bot = myBot();
    fillBotList();
    myName.value = bot.name;
    myLang.value = bot.language;
    mine.code.value = bot.code[bot.language];
    mine.code.scrollTop = 0;
    myExample.innerHTML = '';
    myExample.appendChild(new Option('— choose —', ''));
    Object.keys(EXAMPLES[bot.language]).forEach(name => myExample.appendChild(new Option(name, name)));
    mine.actionLine = 0;
    mine.showLineNumbers();
    updateScoreboard();
}

function myBotChanged() {
    BotStore.changed();
    updateScoreboard();
}

myBotSelect.addEventListener('change', () => {
    mySlot = Number(myBotSelect.value);
    localStorage.setItem(mySlotKey, mySlot);
    showMyBot();
    fillOpponents();
    say(0, `Switched to ${myBot().name}. Press ⟲ Reset to battle with it.`, 'info');
});
myName.addEventListener('input', () => {
    myBot().name = myName.value.trim().slice(0, BOT_NAME_LENGTH) || `Bot ${mySlot}`;
    myBotSelect.options[mySlot - 1].text = `${mySlot}: ${myBot().name}`;
    myBotChanged();
    fillOpponents();
});
myLang.addEventListener('change', () => {
    myBot().language = myLang.value;
    myBotChanged();
    showMyBot();
    say(0, `${myBot().name} is now in ${myLang.value === 'js' ? 'JavaScript' : 'simple commands'}. Press ⟲ Reset to use it.`, 'info');
});
myExample.addEventListener('change', () => {
    const name = myExample.value;
    myExample.value = '';
    if (!name) return;
    const bot = myBot();
    const example = EXAMPLES[bot.language][name];
    if (mine.code.value.trim() && mine.code.value !== example
        && !confirm(`Replace ${bot.name}'s program with the ${name} example?`)) return;
    mine.code.value = example;
    bot.code[bot.language] = example;
    myBotChanged();
    mine.showLineNumbers();
    say(0, `Loaded the ${name} example into ${bot.name}. Press ⟲ Reset to use it.`, 'info');
});
mine.code.addEventListener('input', () => {
    const bot = myBot();
    bot.code[bot.language] = mine.code.value;
    BotStore.changed();
    mine.actionLine = 0;
    mine.showLineNumbers();
});
// The Tab key puts in two spaces instead of leaving the box
mine.code.addEventListener('keydown', e => {
    if (e.key !== 'Tab' || mine.code.readOnly) return;
    e.preventDefault();
    mine.code.setRangeText('  ', mine.code.selectionStart, mine.code.selectionEnd, 'end');
    mine.code.dispatchEvent(new Event('input'));
});
// Closing or hiding the page: save online now rather than in a moment
document.addEventListener('visibilitychange', () => { if (document.hidden) BotStore.saveNow(); });
window.addEventListener('pagehide', () => BotStore.saveNow());   // also when the hub reloads the game (Switch player)

// =============================================================
//  The opponent (the blue robot)
// =============================================================
const them = panels[1];
const opponentSelect = document.getElementById('opponent');
const opponentAbout = document.getElementById('opponent-about');
const opponentKey = SAVE + (BotStore.player ? `player.${BotStore.player.toLowerCase()}.` : '') + 'opponent';

// The chosen opponent: { kind: 'computer'|'mine'|'player', name, slot, bot }
function opponent() {
    const [kind, rest] = (opponentSelect.value || 'computer:Spinner').split(/:(.*)/s);
    if (kind === 'mine') {
        const slot = Number(rest);
        return { kind, slot, bot: BotStore.bots()[slot - 1] };
    }
    if (kind === 'player') {
        const { name, slot } = BotStore.splitKey(rest);
        const p = everyone.find(x => x.name === name);
        if (p) return { kind, name, slot, bot: p.bots[slot - 1], record: recordOf(p, slot) };
    }
    const name = COMPUTER_BOTS.includes(rest) ? rest : 'Spinner';
    return { kind: 'computer', name, bot: { name, language: 'simple', code: { simple: EXAMPLES.simple[name] } } };
}

function recordOf(player, slot) {
    const r = player.record[slot] || {};
    return { wins: r.wins || 0, losses: r.losses || 0, draws: r.draws || 0, vs: r.vs || {} };
}
const wld = r => `${r.wins} won, ${r.losses} lost, ${r.draws} drawn`;

// Is this one of the default bots nobody has written yet?
// (empty, only notes, or the untouched Blank example)
const unwritten = bot => {
    const code = bot.code[bot.language].trim();
    const withoutNotes = code.split('\n').filter(l => !/^\s*(#|\/\/)/.test(l) && l.trim()).join('');
    return !withoutNotes || code === EXAMPLES[bot.language].Blank.trim();
};

function fillOpponents() {
    const chosen = localStorage.getItem(opponentKey) || 'computer:Spinner';
    opponentSelect.innerHTML = '';
    const group = label => opponentSelect.appendChild(el('optgroup', { label }));

    const players = everyone.filter(p => p.name.toLowerCase() !== (BotStore.player || '').toLowerCase());
    if (players.length) {
        const g = group('🏅 Players\' bots (ranked battles count)');
        players.forEach(p => p.bots.forEach((bot, k) => {
            if (unwritten(bot)) return;
            const r = recordOf(p, k + 1);
            g.appendChild(new Option(`${bot.name}  (${p.name})  ${r.wins}-${r.losses}-${r.draws}`, `player:${BotStore.key(p.name, k + 1)}`));
        }));
    }
    const computer = group('💻 Computer bots (practice)');
    COMPUTER_BOTS.forEach(name => computer.appendChild(new Option(name, `computer:${name}`)));
    const own = group('🔴 My other bots (practice)');
    BotStore.bots().forEach((bot, k) => { if (k + 1 !== mySlot) own.appendChild(new Option(bot.name, `mine:${k + 1}`)); });

    opponentSelect.value = chosen;
    if (!opponentSelect.value) opponentSelect.value = 'computer:Spinner';
    showOpponent();
}

function showOpponent() {
    const o = opponent();
    const secret = o.kind === 'player';
    document.getElementById('opponent-editor').classList.toggle('hidden', secret);
    document.getElementById('opponent-secret').classList.toggle('hidden', !secret);
    if (secret) {
        opponentAbout.textContent = `${o.name}'s bot ${o.bot.name}. Ranked record: ${wld(o.record)}.`;
        them.code.value = '';
    } else {
        opponentAbout.textContent = o.kind === 'computer'
            ? `A computer bot, for practice. Its program is shown so you can learn from it.`
            : `Your own bot ${o.bot.name}, for practice. Battles against your own bots don't count in the records.`;
        them.code.value = o.bot.code[o.bot.language];
    }
    them.actionLine = 0;
    them.showLineNumbers();
    updateScoreboard();
    updateButtons();
}

opponentSelect.addEventListener('change', () => {
    localStorage.setItem(opponentKey, opponentSelect.value);
    showOpponent();
    say(1, `Opponent: ${botName(1)}. Press ⟲ Reset to battle it.`, 'info');
});

async function loadEveryone() {
    try {
        everyone = await BotStore.everyone();
    } catch (error) {
        console.error('Could not load the players\' bots:', error);
    }
    fillOpponents();
}
document.getElementById('opponent-refresh').addEventListener('click', loadEveryone);

// The names on the scoreboard
function botName(i) {
    if (i === 0) return myBot().name;
    const o = opponent();
    if (o.kind === 'player') return `${o.bot.name} (${o.name})`;
    if (o.kind === 'computer') return `${o.name} (computer)`;
    return o.bot.name;
}

// The program each robot runs: { code, language }
function programFor(i) {
    const bot = i === 0 ? myBot() : opponent().bot;
    return { code: bot.code[bot.language], language: bot.language };
}

// Another player's bot: its program, messages and line numbers stay secret
const isSecret = i => i === 1 && opponent().kind === 'player';

// =============================================================
//  Robot brains (one worker each)
// =============================================================
function stopBrains() {
    battle.brains.forEach(b => b && b.worker.terminate());
    battle.brains = [];
}

// Start a robot's program. Resolves when it's ready (or failed).
function startBrain(i) {
    return new Promise(resolve => {
        const brain = { worker: new Worker('worker.js'), stopped: false, pending: null };
        battle.brains[i] = brain;
        const timer = setTimeout(() => {
            stopBrain(i, 'Your program took too long to start. Is there an endless loop outside onTurn?');
            resolve();
        }, LOAD_TIME_LIMIT);
        brain.worker.onmessage = e => {
            const m = e.data;
            if (m.type === 'loaded') {
                clearTimeout(timer);
                if (m.error) {
                    stopBrain(i, m.error);
                } else {
                    say(i, `Program loaded. ${botName(i)} is ready.`, 'info');
                }
                resolve();
            } else if (m.type === 'turn' && brain.pending && m.turn === brain.pending.turn) {
                brain.pending.done(m);
            }
        };
        brain.worker.onerror = e => {
            e.preventDefault();
            clearTimeout(timer);
            stopBrain(i, e.message || 'Your program could not start.');
            resolve();
        };
        const program = programFor(i);
        brain.worker.postMessage({ type: 'load', code: program.code, language: program.language, grid: battle.map.grid });
    });
}

function stopBrain(i, reason) {
    const brain = battle.brains[i];
    if (!brain || brain.stopped) return;
    brain.stopped = true;
    brain.worker.terminate();
    if (brain.pending) brain.pending.done(null);
    if (isSecret(i)) say(i, `⛔ ${botName(i)}'s program has a mistake in it, so it will just sit still.`, 'error');
    else say(i, `⛔ ${reason} ${botName(i)} will just sit still. Fix the program and press ⟲ Reset.`, 'error');
}

// Ask one robot's program for its action this turn
function askBrain(i, state) {
    const brain = battle.brains[i];
    if (!brain || brain.stopped) return Promise.resolve(null);
    return new Promise(resolve => {
        const timer = setTimeout(() => stopBrain(i,
            `Your program took too long to choose an action on turn ${state.turn} (the limit is ${TURN_TIME_LIMIT / 1000} seconds). Is there an endless loop?`),
            TURN_TIME_LIMIT);
        brain.pending = {
            turn: state.turn,
            done: answer => {
                clearTimeout(timer);
                brain.pending = null;
                resolve(answer);
            },
        };
        brain.worker.postMessage({ type: 'turn', state: { ...state, me: i } });
    });
}

// =============================================================
//  The battle
// =============================================================
function mapNumber() {
    const n = parseInt(document.getElementById('map-number').value, 10);
    return n >= 1 ? n : 1;
}

async function reset() {
    battle.running = false;
    while (battle.busy) await new Promise(r => setTimeout(r, 10));  // let the current turn finish
    stopBrains();
    battle.map = cbMakeMap(mapNumber());
    battle.robots = cbNewRobots(battle.map, BOTS.map((b, i) => ({ team: b.team, name: botName(i) })));
    battle.turn = 0;
    battle.result = null;
    battle.lastScans = [[], []];
    battle.shots = [];
    panels.forEach(p => p.markLine(0));
    BOTS.forEach((b, i) => say(i, `——— ${ranked ? '🏅 Ranked battle' : 'New battle'} on map #${battle.map.seed}: ${botName(0)} vs ${botName(1)} ———`, 'info'));
    setStatus('Getting the programs ready…');
    updateScoreboard();
    await Promise.all(BOTS.map((b, i) => startBrain(i)));
    setStatus('Press ▶ Start (or Step to play one turn).');
    updateButtons();
}

async function playOneTurn() {
    if (battle.result || battle.busy) return;
    battle.busy = true;
    const turn = battle.turn + 1;
    const state = {
        turn,
        robots: battle.robots.map(r => ({ ...r })),
    };
    const answers = await Promise.all(battle.robots.map((r, i) => r.alive ? askBrain(i, state) : null));

    const actions = {};
    answers.forEach((answer, i) => {
        battle.lastScans[i] = answer ? answer.scans : [];
        if (!answer) return;
        actions[i] = answer.action;
        if (isSecret(i)) return;    // another player's bot: its messages stay secret
        answer.logs.forEach(l => say(i, l.text, l.error ? 'error' : l.warn ? 'warn' : '', turn));
        // Playing one turn at a time (Step): say which line chose the action
        if (!battle.running && answer.actionLine) say(i, `line ${answer.actionLine}: ${describeAction(answer.action)}` + (answer.vars ? `   (${answer.vars})` : ''), '', turn);
        panels[i].markLine(battle.running ? 0 : answer.actionLine);
    });

    const happened = cbPlayTurn(battle.map.grid, battle.robots, actions);
    happened.notes.forEach(n => { if (!isSecret(n.robot)) say(n.robot, n.text, 'warn', turn); });
    const now = performance.now();
    happened.shots.forEach(s => battle.shots.push({ ...s, at: now }));
    battle.turn = turn;
    battle.result = cbResult(battle.robots, turn);
    updateScoreboard();
    if (battle.result) showResult();
    battle.busy = false;
}

function describeAction(a) {
    if (a.type === 'move') return a.steps < 0 ? 'BACK' : 'FORWARD';
    if (a.type === 'turn') return `TURN ${a.degrees < 0 ? 'LEFT' : 'RIGHT'} ${Math.abs(a.degrees)}`;
    return a.type.toUpperCase();
}

async function run() {
    battle.running = true;
    updateButtons();
    setStatus(ranked ? ranked.status : '');
    while (battle.running && !battle.result) {
        const started = performance.now();
        await playOneTurn();
        const speed = SPEEDS[document.getElementById('speed').value - 1];
        const wait = speed === Infinity ? 0 : 1000 / speed - (performance.now() - started);
        await new Promise(r => setTimeout(r, Math.max(0, wait)));
    }
    battle.running = false;
    updateButtons();
}

function showResult() {
    const r = battle.result;
    if (r.winner === null) setStatus(`🤝 A draw: ${r.reason}.`);
    else {
        const i = BOTS.findIndex(b => b.team === r.winner);
        setStatus(`🏆 ${botName(i)} wins! (${r.reason}, turn ${battle.turn})`);
        const lost = battle.robots.some((robot, j) => j !== i && !robot.alive) ? 'Knocked out.' : 'Time ran out with less health.';
        BOTS.forEach((b, j) => say(j, j === i ? '🏆 Won!' : lost + ' Better luck next time!', j === i ? 'info' : 'warn'));
    }
    if (ranked) finishRanked();
}

// =============================================================
//  Ranked battles: your bot against another player's bot, on a fresh
//  random map, from start to finish. Only these count in the records.
// =============================================================
function rankedProblem() {
    if (!BotStore.signedIn) return 'Sign in on the Lunchtime Games page to play ranked battles.';
    if (opponent().kind !== 'player') return 'Pick another player\'s bot in the Opponent tab for a ranked battle.';
    return null;
}

async function startRanked() {
    if (rankedProblem() || ranked) return;
    const o = opponent();
    ranked = { mySlot, myName: myBot().name, theirName: o.name, theirSlot: o.slot, theirBot: o.bot.name };
    lockForRanked(true);
    await BotStore.saveNow();
    mapInput.value = 1 + Math.floor(Math.random() * 99999);
    ranked.status = `🏅 Ranked battle: ${ranked.myName} vs ${ranked.theirBot} (${ranked.theirName}). It counts in the records!`;
    await reset();
    run();
}

async function finishRanked() {
    const r = ranked;
    ranked = null;
    lockForRanked(false);
    const winner = battle.result.winner;
    const mine = winner === null ? 'draws' : winner === 'red' ? 'wins' : 'losses';
    const theirs = { wins: 'losses', losses: 'wins', draws: 'draws' }[mine];
    const said = { wins: `🏆 ${r.myName} beat ${r.theirBot} (${r.theirName})!`, losses: `${r.theirBot} (${r.theirName}) beat ${r.myName}.`, draws: `🤝 ${r.myName} and ${r.theirBot} (${r.theirName}) drew.` }[mine];
    setStatus(said + ' Saving to the records…');
    try {
        await BotStore.addResult(BotStore.player, r.mySlot, BotStore.key(r.theirName, r.theirSlot), mine);
        await BotStore.addResult(r.theirName, r.theirSlot, BotStore.key(BotStore.player, r.mySlot), theirs);
        setStatus(said + ' Saved in the 🏆 Records.');
    } catch (error) {
        console.error('Could not save the ranked result:', error);
        setStatus(said + ' (Couldn\'t save it to the records: no internet?)');
    }
    // If the Records page is showing, redraw it with the new result
    if (!document.getElementById('records').classList.contains('hidden')) await showRecords();
    else await loadEveryone();
}

// While a ranked battle is on, nothing can be changed (only Pause and the speed)
function lockForRanked(on) {
    ['step-btn', 'reset-btn', 'new-map-btn', 'map-number', 'my-bot', 'my-bot-name', 'my-lang', 'my-example', 'opponent', 'opponent-refresh']
        .forEach(id => { document.getElementById(id).disabled = on; });
    mine.code.readOnly = on;
    document.body.classList.toggle('ranked-on', on);
    updateButtons();
}

// =============================================================
//  Records: how each bot has done in ranked battles
// =============================================================
const percent = r => r.wins + r.losses + r.draws ? Math.round(100 * r.wins / (r.wins + r.losses + r.draws)) + '%' : '–';
const addUp = list => list.reduce((t, r) => ({ wins: t.wins + r.wins, losses: t.losses + r.losses, draws: t.draws + r.draws }), BotStore.emptyRecord());

function recordTable(heads, rows) {
    return el('table', { className: 'record-table' },
        el('tr', null, heads.map(h => el('th', null, h))),
        rows.map(row => el('tr', { className: row.className || '' }, row.cells.map(c => el('td', null, c)))));
}
const recordCells = r => [r.wins, r.losses, r.draws, percent(r)];

// Name of another player's bot by its number (names can change, numbers don't)
function botCalled(key) {
    const { name, slot } = BotStore.splitKey(key);
    const p = everyone.find(x => x.name.toLowerCase() === name.toLowerCase());
    return `${p ? p.bots[slot - 1].name : 'Bot ' + slot} (${name})`;
}

async function showRecords() {
    const box = document.getElementById('records');
    if (!box.childElementCount) box.replaceChildren(el('p', null, 'Loading the records…'));   // (a redraw keeps the old page until the new one is ready)
    await loadEveryone();
    const parts = [el('h2', null, '🏆 Records'),
        el('p', { className: 'records-note' }, 'Ranked battles against other players\' bots. Practice battles don\'t count.')];

    // My bots, one by one, and all together
    const me = everyone.find(p => p.name.toLowerCase() === (BotStore.player || '').toLowerCase());
    if (BotStore.signedIn) {
        const myRecords = BotStore.bots().map((bot, k) => ({ bot, r: me ? recordOf(me, k + 1) : { ...BotStore.emptyRecord(), vs: {} } }));
        parts.push(el('h3', null, `${BotStore.player}'s bots`));
        parts.push(recordTable(['Bot', 'Won', 'Lost', 'Drawn', 'Win %'], [
            ...myRecords.map(({ bot, r }) => ({ cells: [bot.name, ...recordCells(r)] })),
            { className: 'total', cells: ['All my bots', ...recordCells(addUp(myRecords.map(x => x.r)))] },
        ]));
        myRecords.forEach(({ bot, r }) => {
            const vs = Object.entries(r.vs);
            if (!vs.length) return;
            parts.push(el('details', { className: 'vs' },
                el('summary', null, `${bot.name} against each opponent`),
                recordTable(['Opponent bot', 'Won', 'Lost', 'Drawn', 'Win %'],
                    vs.map(([key, v]) => ({ cells: [botCalled(key), ...recordCells({ ...BotStore.emptyRecord(), ...v })] })))));
        });
    } else {
        parts.push(el('p', null, 'Sign in on the Lunchtime Games page to see your own bots\' records.'));
    }

    // Every player: all their bots added together
    const players = everyone.map(p => ({ name: p.name, r: addUp([1, 2, 3].map(slot => recordOf(p, slot))) }))
        .filter(p => p.r.wins + p.r.losses + p.r.draws > 0)
        .sort((a, b) => b.r.wins - a.r.wins || a.r.losses - b.r.losses);
    parts.push(el('h3', null, 'Players (all their bots together)'));
    parts.push(players.length ? recordTable(['Player', 'Won', 'Lost', 'Drawn', 'Win %'], players.map((p, k) => ({ cells: [(k === 0 ? '⭐ ' : '') + p.name, ...recordCells(p.r)] })))
        : el('p', null, 'No ranked battles yet. Pick another player\'s bot in the Opponent tab and press 🏅 Ranked battle!'));

    // Every bot
    const bots = [];
    everyone.forEach(p => p.bots.forEach((bot, k) => {
        const r = recordOf(p, k + 1);
        if (r.wins + r.losses + r.draws) bots.push({ name: bot.name, player: p.name, r });
    }));
    bots.sort((a, b) => b.r.wins - a.r.wins || a.r.losses - b.r.losses);
    if (bots.length) {
        parts.push(el('h3', null, 'Bots'));
        parts.push(recordTable(['Bot', 'Player', 'Won', 'Lost', 'Drawn', 'Win %'], bots.map((b, k) => ({ cells: [(k === 0 ? '⭐ ' : '') + b.name, b.player, ...recordCells(b.r)] }))));
    }
    // Keep opened "against each opponent" lists open, and the same place on the page
    const wasOpen = new Set([...box.querySelectorAll('details[open] summary')].map(s => s.textContent));
    const scrolled = box.scrollTop;
    box.replaceChildren(...parts);
    box.querySelectorAll('details').forEach(d => { if (wasOpen.has(d.querySelector('summary').textContent)) d.open = true; });
    box.scrollTop = scrolled;
}

// =============================================================
//  Buttons and the scoreboard
// =============================================================
function setStatus(text) {
    document.getElementById('status').textContent = text;
}

function updateButtons() {
    const start = document.getElementById('start-btn');
    start.textContent = battle.running ? '⏸ Pause' : ranked && battle.turn ? '▶ Carry on' : battle.result ? '▶ Play again' : '▶ Start';
    document.getElementById('step-btn').disabled = !!ranked || battle.running || !!battle.result;
    const rankedButton = document.getElementById('ranked-btn');
    const problem = rankedProblem();
    rankedButton.disabled = !!ranked || !!problem;
    rankedButton.title = problem || 'Battle this player\'s bot on a fresh random map. The result counts in the records.';
}

function updateScoreboard() {
    document.getElementById('turn').textContent = battle.turn;
    document.querySelectorAll('.bot-card').forEach(card => {
        const i = Number(card.dataset.bot);
        const r = battle.robots[i];
        card.querySelector('.bot-name').textContent = botName(i);
        const health = r ? r.health : CB.START_HEALTH;
        const fill = card.querySelector('.health-fill');
        fill.style.width = health + '%';
        fill.style.background = health > 50 ? '#7fe08a' : health > 20 ? '#f4b942' : '#ff5c5c';
        card.querySelector('.health-text').textContent = r && !r.alive ? 'Out' : health;
    });
}

document.getElementById('start-btn').addEventListener('click', async () => {
    if (battle.running) {
        battle.running = false;
        setStatus('Paused.');
        return;
    }
    if (battle.result) await reset();
    run();
});
document.getElementById('ranked-btn').addEventListener('click', startRanked);
document.getElementById('step-btn').addEventListener('click', () => playOneTurn().then(updateButtons));
document.getElementById('reset-btn').addEventListener('click', reset);

const speedInput = document.getElementById('speed');
function showSpeed() {
    const s = SPEEDS[speedInput.value - 1];
    document.getElementById('speed-label').textContent = s === Infinity ? 'Fastest' : `${s} turns/s`;
    localStorage.setItem(SAVE + 'speed', speedInput.value);
}
speedInput.value = localStorage.getItem(SAVE + 'speed') || 4;
speedInput.addEventListener('input', showSpeed);
showSpeed();

const mapInput = document.getElementById('map-number');
mapInput.value = localStorage.getItem(SAVE + 'map') || 1 + Math.floor(Math.random() * 99999);
mapInput.addEventListener('change', () => {
    localStorage.setItem(SAVE + 'map', mapNumber());
    reset();
});
document.getElementById('new-map-btn').addEventListener('click', () => {
    mapInput.value = 1 + Math.floor(Math.random() * 99999);
    localStorage.setItem(SAVE + 'map', mapInput.value);
    reset();
});

// =============================================================
//  Drawing
// =============================================================
function fitCanvas() {
    const box = document.getElementById('arena-box');
    const cell = Math.max(3, Math.floor(Math.min(box.clientWidth - 8, box.clientHeight - 8) / CB.SIZE));
    const px = cell * CB.SIZE;
    const dpr = window.devicePixelRatio || 1;
    canvas.style.width = canvas.style.height = px + 'px';
    canvas.width = canvas.height = Math.round(px * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return cell;
}
let cell = fitCanvas();
window.addEventListener('resize', () => { cell = fitCanvas(); });

// A compass heading (0 = up) as the angle the canvas uses (0 = right)
const canvasAngle = heading => (heading - 90) * Math.PI / 180;

function draw(now) {
    const size = cell * CB.SIZE;
    ctx.clearRect(0, 0, size, size);
    if (!battle.map) { requestAnimationFrame(draw); return; }

    // Faint grid lines every 10 squares
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 1;
    for (let i = 10; i < CB.SIZE; i += 10) {
        ctx.beginPath();
        ctx.moveTo(i * cell + 0.5, 0); ctx.lineTo(i * cell + 0.5, size);
        ctx.moveTo(0, i * cell + 0.5); ctx.lineTo(size, i * cell + 0.5);
        ctx.stroke();
    }

    // Obstacles
    ctx.fillStyle = '#4a5275';
    const grid = battle.map.grid;
    for (let y = 0; y < CB.SIZE; y++) {
        for (let x = 0; x < CB.SIZE; x++) {
            if (grid[y * CB.SIZE + x]) ctx.fillRect(x * cell, y * cell, cell, cell);
        }
    }

    // Radar fans from the latest turn
    battle.robots.forEach((r, i) => {
        if (!r.alive) return;
        for (const scan of battle.lastScans[i] || []) {
            const radar = CB.RADAR[scan.kind];
            const mid = canvasAngle(r.heading + scan.angle);
            const half = radar.spread / 2 * Math.PI / 180;
            ctx.beginPath();
            ctx.moveTo(r.x * cell, r.y * cell);
            ctx.arc(r.x * cell, r.y * cell, radar.range * cell, mid - half, mid + half);
            ctx.closePath();
            ctx.fillStyle = BOTS[i].glow + (scan.what === 'enemy' ? '0.30)' : '0.10)');
            ctx.fill();
        }
    });

    // Shots: a line that fades over half a second
    battle.shots = battle.shots.filter(s => now - s.at < 500);
    for (const s of battle.shots) {
        const fade = 1 - (now - s.at) / 500;
        ctx.strokeStyle = BOTS[s.from].glow + fade + ')';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(s.x1 * cell, s.y1 * cell);
        ctx.lineTo(s.x2 * cell, s.y2 * cell);
        ctx.stroke();
        if (s.hit !== null) {
            ctx.fillStyle = `rgba(255, 220, 120, ${fade})`;
            ctx.beginPath();
            ctx.arc(s.x2 * cell, s.y2 * cell, cell * 1.6 * (1.2 - fade), 0, Math.PI * 2);
            ctx.fill();
        }
    }

    // Robots (drawn a bit bigger than they really are, so they're easy to see)
    battle.robots.forEach((r, i) => {
        const x = r.x * cell, y = r.y * cell;
        const radius = Math.max(5, cell * 0.9);
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fillStyle = r.alive ? BOTS[i].color : '#555';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#fff';
        ctx.stroke();
        if (r.alive) {
            // Which way it faces
            const a = canvasAngle(r.heading);
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x + Math.cos(a) * radius * 1.8, y + Math.sin(a) * radius * 1.8);
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 2.5;
            ctx.stroke();
        } else {
            ctx.strokeStyle = '#ff5c5c';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(x - radius, y - radius); ctx.lineTo(x + radius, y + radius);
            ctx.moveTo(x + radius, y - radius); ctx.lineTo(x - radius, y + radius);
            ctx.stroke();
        }
    });

    requestAnimationFrame(draw);
}
requestAnimationFrame(draw);

// =============================================================
//  Start
// =============================================================
BotStore.loadLocal();
showMyBot();
fillOpponents();
updateButtons();
reset();
// Then the online copies: my bots (if signed in) and everyone else's
(async () => {
    const before = JSON.stringify(BotStore.bots());
    await BotStore.loadOnline();
    if (JSON.stringify(BotStore.bots()) !== before) { showMyBot(); reset(); }
    await loadEveryone();
})();
