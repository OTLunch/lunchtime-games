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
    { team: 'red',  color: '#ff5c5c', glow: 'rgba(255, 92, 92, ', defaultName: 'Red',  defaultExample: 'Hunter' },
    { team: 'blue', color: '#4fa8ff', glow: 'rgba(79, 168, 255, ', defaultName: 'Blue', defaultExample: 'Spinner' },
];
const SPEEDS = [1, 3, 8, 20, 50, 150, Infinity];   // turns per second (Infinity = as fast as possible)
const TURN_TIME_LIMIT = 300;    // ms a program may think each turn before it's stopped
const LOAD_TIME_LIMIT = 2000;   // ms to get a program started
const SAVE = 'codebots.';       // start of the names this game saves things under in the browser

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

// =============================================================
//  The code panels
// =============================================================
const panels = [];
const panelTemplate = document.getElementById('bot-panel');

BOTS.forEach((bot, i) => {
    const panel = panelTemplate.content.firstElementChild.cloneNode(true);
    panel.dataset.panel = i;
    if (i !== 0) panel.classList.add('hidden');
    document.getElementById('panels').appendChild(panel);

    const nameInput = panel.querySelector('.name-input');
    const code = panel.querySelector('.code');
    const gutter = panel.querySelector('.gutter');
    const slotSelect = panel.querySelector('.slot-select');
    const langSelect = panel.querySelector('.lang-select');
    const select = panel.querySelector('.example-select');
    const consoleBox = panel.querySelector('.console');
    const me = { panel, nameInput, code, gutter, consoleBox, slot: 1, language: 'simple' };

    // Each robot keeps 3 programs ("slots"). Each slot remembers its own language,
    // and a program for each language, so switching back and forth loses nothing.
    // (Before there were slots, programs were saved without a slot number: they become Program 1.)
    const slotKey = () => SAVE + 'slot.' + i;
    const langKey = slot => SAVE + 'lang.' + i + '.' + slot;
    const codeKey = (slot, language) => SAVE + 'code.' + i + '.' + slot + '.' + language;
    const save = () => localStorage.setItem(codeKey(me.slot, me.language), code.value);

    function savedLanguage(slot) {
        const lang = localStorage.getItem(langKey(slot)) || (slot === 1 ? localStorage.getItem(SAVE + 'lang.' + i) : null);
        return lang === 'js' ? 'js' : 'simple';
    }
    function savedCode(slot, language) {
        const saved = localStorage.getItem(codeKey(slot, language));
        if (saved !== null) return saved;
        if (slot === 1) {
            const older = localStorage.getItem(SAVE + 'code.' + i + '.' + language)
                || (language === 'js' ? localStorage.getItem(SAVE + 'code.' + i) : null);
            if (older) return older;
        }
        // A new program starts as this robot's example (Program 1) or a blank one
        return EXAMPLES[language][slot === 1 ? bot.defaultExample : 'Blank'];
    }

    function showProgram(slot, language) {
        me.slot = slot;
        me.language = language;
        slotSelect.value = String(slot);
        langSelect.value = language;
        localStorage.setItem(slotKey(), slot);
        localStorage.setItem(langKey(slot), language);
        code.value = savedCode(slot, language);
        code.scrollTop = 0;
        select.innerHTML = '';
        select.appendChild(new Option('— choose —', ''));
        Object.keys(EXAMPLES[language]).forEach(name => select.appendChild(new Option(name, name)));
        showLineNumbers();
    }

    // Line numbers down the left, kept level with the text as it scrolls
    me.actionLine = 0;
    function showLineNumbers() {
        const count = code.value.split('\n').length;
        let html = '';
        for (let n = 1; n <= count; n++) html += n === me.actionLine ? `<span class="action-line">${n}</span>\n` : n + '\n';
        gutter.innerHTML = html;
        gutter.scrollTop = code.scrollTop;
    }
    me.markLine = line => { if ((line || 0) !== me.actionLine) { me.actionLine = line || 0; showLineNumbers(); } };
    code.addEventListener('scroll', () => { gutter.scrollTop = code.scrollTop; });

    nameInput.value = localStorage.getItem(SAVE + 'name.' + i) || bot.defaultName;
    const startSlot = Math.min(3, Math.max(1, parseInt(localStorage.getItem(slotKey()), 10) || 1));
    showProgram(startSlot, savedLanguage(startSlot));

    nameInput.addEventListener('input', () => {
        localStorage.setItem(SAVE + 'name.' + i, nameInput.value);
        updateScoreboard();
    });
    code.addEventListener('input', () => { save(); me.actionLine = 0; showLineNumbers(); });
    slotSelect.addEventListener('change', () => {
        save();
        const slot = Number(slotSelect.value);
        showProgram(slot, savedLanguage(slot));
        say(i, `Switched to Program ${slot}. Press ⟲ Reset to use it.`, 'info');
    });
    langSelect.addEventListener('change', () => {
        save();
        showProgram(me.slot, langSelect.value);
        say(i, `Program ${me.slot} is now in ${langSelect.value === 'js' ? 'JavaScript' : 'simple commands'}. Press ⟲ Reset to use it.`, 'info');
    });
    select.addEventListener('change', () => {
        const name = select.value;
        select.value = '';
        if (!name) return;
        const example = EXAMPLES[me.language][name];
        if (code.value.trim() && code.value !== example
            && !confirm(`Replace ${botName(i)}'s Program ${me.slot} with the ${name} example?`)) return;
        code.value = example;
        save();
        showLineNumbers();
        say(i, `Loaded the ${name} example into Program ${me.slot}. Press ⟲ Reset to use it.`, 'info');
    });
    panel.querySelector('.clear-btn').addEventListener('click', () => { consoleBox.innerHTML = ''; });

    // The Tab key puts in two spaces instead of leaving the box
    code.addEventListener('keydown', e => {
        if (e.key !== 'Tab') return;
        e.preventDefault();
        const start = code.selectionStart, end = code.selectionEnd;
        code.setRangeText('  ', start, end, 'end');
        save();
        showLineNumbers();
    });

    panels.push(me);
});

function botName(i) {
    return panels[i].nameInput.value.trim() || BOTS[i].defaultName;
}

// Tabs above the panels
document.querySelectorAll('.code-tab').forEach(tab => tab.addEventListener('click', () => {
    document.querySelectorAll('.code-tab').forEach(t => t.classList.toggle('active', t === tab));
    document.querySelectorAll('.panel').forEach(p => p.classList.toggle('hidden', p.dataset.panel !== tab.dataset.panel));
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
        brain.worker.postMessage({ type: 'load', code: panels[i].code.value, language: panels[i].language, grid: battle.map.grid });
    });
}

function stopBrain(i, reason) {
    const brain = battle.brains[i];
    if (!brain || brain.stopped) return;
    brain.stopped = true;
    brain.worker.terminate();
    if (brain.pending) brain.pending.done(null);
    say(i, `⛔ ${reason} ${botName(i)}'s robot will just sit still. Fix the program and press ⟲ Reset.`, 'error');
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
    BOTS.forEach((b, i) => say(i, `——— New battle on map #${battle.map.seed} (Program ${panels[i].slot}) ———`, 'info'));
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
        answer.logs.forEach(l => say(i, l.text, l.error ? 'error' : l.warn ? 'warn' : '', turn));
        // Playing one turn at a time (Step): say which line chose the action
        if (!battle.running && answer.actionLine) say(i, `line ${answer.actionLine}: ${describeAction(answer.action)}` + (answer.vars ? `   (${answer.vars})` : ''), '', turn);
        panels[i].markLine(battle.running ? 0 : answer.actionLine);
    });

    const happened = cbPlayTurn(battle.map.grid, battle.robots, actions);
    happened.notes.forEach(n => say(n.robot, n.text, 'warn', turn));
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
    setStatus('');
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
        BOTS.forEach((b, j) => say(j, j === i ? '🏆 You won!' : lost + ' Better luck next time!', j === i ? 'info' : 'warn'));
    }
}

// =============================================================
//  Buttons and the scoreboard
// =============================================================
function setStatus(text) {
    document.getElementById('status').textContent = text;
}

function updateButtons() {
    const start = document.getElementById('start-btn');
    start.textContent = battle.running ? '⏸ Pause' : battle.result ? '▶ Play again' : '▶ Start';
    document.getElementById('step-btn').disabled = battle.running || !!battle.result;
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
updateButtons();
reset();
