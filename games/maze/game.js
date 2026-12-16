// =============================================================
//  TILT MAZE
//
//  A new random maze every time. Roll the ball to the green hole:
//    - phone: tilt the phone (uses its motion sensor)
//    - computer: arrow keys or W A S D
//    - anywhere: hold a finger (or the mouse) down and the ball rolls
//      toward it (handy if a phone won't share its tilt)
//
//  Everything about the maze is measured in "cells" (one square of
//  the maze), so it looks the same on any screen size.
// =============================================================

const IS_TOUCH = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
const SIZE_KEY = 'lunchtime.mazeSize';

// Roughly how many squares each size has. The exact rows and columns
// are picked to fit the screen's shape.
const SIZE_CELLS = { easy: 60, medium: 150, hard: 300 };

// How the ball moves
const BALL_RADIUS = 0.28;     // in cells
const WALL = 0.14;            // wall thickness, in cells
const PUSH = 45;              // how hard gravity pulls (cells per second², phone tipped on its side)
const MAX_TILT = 50;          // tilting further than this (degrees) doesn't go any faster
const KEY_TILT = 22;          // arrow keys act like tilting this far
const ROLLING_DRAG = 1.2;     // slows the ball down a little all the time
const MAX_SPEED = 9;          // cells per second
const BOUNCE = 0.25;          // how much speed is kept bouncing off a wall (0 = none)
const GOAL_REACH = 0.32;      // how close to the hole's middle counts as "in"

const canvas = document.getElementById('maze');
const ctx = canvas.getContext('2d');

const game = {
    size: localStorage.getItem(SIZE_KEY) in SIZE_CELLS ? localStorage.getItem(SIZE_KEY) : 'easy',
    cols: 0, rows: 0,
    cells: [],          // cells[row][col] = { n, e, s, w }: true where a wall is
    wallBoxes: [],      // every wall as a box { x1, y1, x2, y2 }, for bumping into
    ball: { x: 0.5, y: 0.5, vx: 0, vy: 0 },
    goal: { x: 0.5, y: 0.5 },
    phase: 'ready',     // 'ready' (start screen), 'playing', 'won'
    moved: false,       // the clock starts when the ball first moves
    elapsedMs: 0,
    best: newMazeStats(),
};

// =============================================================
//  Making a maze
//
//  "Recursive backtracker": start in a corner, keep walking to a
//  random square you haven't visited (knocking down the wall between),
//  and when you're stuck, step back until there's somewhere new to go.
//  That visits every square, so there's always exactly one way through.
// =============================================================
function makeMaze() {
    const board = document.getElementById('board');
    const shape = Math.max(0.3, Math.min(3, board.clientWidth / Math.max(1, board.clientHeight)));
    const total = SIZE_CELLS[game.size];
    game.cols = Math.max(4, Math.round(Math.sqrt(total * shape)));
    game.rows = Math.max(4, Math.round(total / game.cols));

    game.cells = [];
    for (let r = 0; r < game.rows; r++) {
        game.cells.push([]);
        for (let c = 0; c < game.cols; c++) game.cells[r].push({ n: true, e: true, s: true, w: true });
    }

    const steps = [
        { dc: 0, dr: -1, wall: 'n', other: 's' },
        { dc: 1, dr: 0, wall: 'e', other: 'w' },
        { dc: 0, dr: 1, wall: 's', other: 'n' },
        { dc: -1, dr: 0, wall: 'w', other: 'e' },
    ];
    const visited = new Set(['0,0']);
    const path = [[0, 0]];
    while (path.length) {
        const [c, r] = path[path.length - 1];
        const choices = steps.filter(s => {
            const nc = c + s.dc, nr = r + s.dr;
            return nc >= 0 && nr >= 0 && nc < game.cols && nr < game.rows && !visited.has(nc + ',' + nr);
        });
        if (!choices.length) { path.pop(); continue; }
        const s = choices[Math.floor(Math.random() * choices.length)];
        const nc = c + s.dc, nr = r + s.dr;
        game.cells[r][c][s.wall] = false;
        game.cells[nr][nc][s.other] = false;
        visited.add(nc + ',' + nr);
        path.push([nc, nr]);
    }

    // Each wall becomes a thin box the ball can bump into.
    // (A square's top and left walls; the edge of the maze closes the rest.)
    const half = WALL / 2;
    game.wallBoxes = [];
    for (let r = 0; r < game.rows; r++) {
        for (let c = 0; c < game.cols; c++) {
            const cell = game.cells[r][c];
            if (cell.n) game.wallBoxes.push({ x1: c - half, y1: r - half, x2: c + 1 + half, y2: r + half });
            if (cell.w) game.wallBoxes.push({ x1: c - half, y1: r - half, x2: c + half, y2: r + 1 + half });
        }
    }
    game.wallBoxes.push({ x1: -half, y1: game.rows - half, x2: game.cols + half, y2: game.rows + half }); // bottom
    game.wallBoxes.push({ x1: game.cols - half, y1: -half, x2: game.cols + half, y2: game.rows + half }); // right

    // Ball in the top-left square, hole in the bottom-right
    game.ball = { x: 0.5, y: 0.5, vx: 0, vy: 0 };
    game.goal = { x: game.cols - 0.5, y: game.rows - 0.5 };
    game.moved = false;
    game.elapsedMs = 0;
    updateClock();
}

// =============================================================
//  Tilt: reading the phone's motion sensor
// =============================================================
const tilt = {
    on: false,          // the phone is sending tilt readings
    down: null,         // which way is "down" right now, seen from the phone held upright
    level: null,        // { down, angle }: "down" when you tapped Start (that counts as
                        // flat), and which way the screen was turned then
};

// Which way the screen is turned, as the browser reports it:
// 0 upright, 90 or 270 sideways, 180 upside down.
// (Some iPads report 0 even when sideways, so see screenTurn() below.)
function reportedAngle() {
    if (screen.orientation && typeof screen.orientation.angle === 'number') return screen.orientation.angle;
    return typeof window.orientation === 'number' ? window.orientation : 0;
}

// Which way the screen is turned, worked out from how the phone is held:
// people hold a screen with its bottom edge lower, so "down" points toward
// the bottom of the picture. Even a few degrees is enough to tell.
function screenTurn(down) {
    const along = Math.hypot(down.x, down.y);         // how much "down" points along the screen
    if (along < Math.sin(4 * Math.PI / 180)) return guessedTurn();
    const toward = Math.atan2(down.y, down.x) * 180 / Math.PI; // which edge is lowest
    // Upright: bottom edge lowest (-90°). Each quarter turn of the screen moves that edge by 90°.
    const turn = Math.round((-90 - toward) / 90) * 90;
    return ((turn % 360) + 360) % 360;
}

// Lying flat (on a table, say), the sensor can't tell which edge is the
// bottom, so go by the browser. Some iPads say "upright" while sideways,
// so if the page is wider than tall but the browser says upright, trust
// the page's shape (and the browser's "landscape" name, if it has one).
// (Only on iPhones and iPads: some Android tablets and foldables really are
// "upright" when wide, so there the browser is right.)
const IS_APPLE = /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); // iPads say they're Macs
function guessedTurn() {
    const said = ((reportedAngle() % 360) + 360) % 360;
    const wide = window.innerWidth > window.innerHeight;
    const saysSideways = said === 90 || said === 270;
    if (!IS_APPLE || wide === saysSideways) return said;
    if (!wide) return 0;
    const type = screen.orientation && screen.orientation.type;
    return type === 'landscape-secondary' ? 270 : 90;
}

// An arrow seen from the phone held upright, turned to match a screen
// that's been turned by `angle` degrees
function turnToScreen(p, angle) {
    const a = angle * Math.PI / 180;
    return {
        x: p.x * Math.cos(a) - p.y * Math.sin(a),
        y: p.x * Math.sin(a) + p.y * Math.cos(a),
        z: p.z,
    };
}

// The phone reports its tilt as two angles (beta: front/back, gamma:
// left/right). Those angles get muddled when a phone or tablet is held
// fairly upright, so instead we work out which way "down" points,
// as an arrow seen from the phone held upright:
//   x: toward its right edge, y: toward its top edge,
//   z: straight out of the screen toward you.
// (Each is between -1 and 1; lying flat, down is { 0, 0, -1 }.)
function onTilt(e) {
    if (e.beta == null || e.gamma == null) return;
    const b = e.beta * Math.PI / 180, g = e.gamma * Math.PI / 180;
    tilt.down = {
        x: Math.cos(b) * Math.sin(g),
        y: -Math.sin(b),
        z: -Math.cos(b) * Math.cos(g),
    };
    tilt.on = true;
    if (!tilt.level) levelTilt();
}

// Take how the phone is held right now as "flat", and which way the screen is turned
function levelTilt() {
    tilt.level = tilt.down ? { down: { ...tilt.down }, angle: screenTurn(tilt.down) } : null;
}

// How the ball should roll: "down" right now, compared with how you held
// the phone at the start. We turn both arrows together until the start
// one points straight into the screen (as if you'd held the phone flat);
// what's left of today's arrow, along the screen, is the pull on the ball.
// Returns { x, y } with x toward the right and y toward the bottom of the
// screen, in "g" (1 = the phone tipped right up on its edge).
function sensorPull() {
    if (!tilt.on || !tilt.down || !tilt.level) return { x: 0, y: 0 };
    const d = turnToScreen(tilt.down, tilt.level.angle);
    const L = turnToScreen(tilt.level.down, tilt.level.angle);
    // Turning arrow L onto (0, 0, -1): spin around the axis L × (0, 0, -1)
    const ax = -L.y, ay = L.x;                  // that axis (its z part is 0)
    const sin = Math.hypot(ax, ay);             // how far to turn (as a sine)
    const cos = -L.z;                           // ... and cosine
    let x = d.x, y = d.y;
    if (sin > 1e-6) {
        const kx = ax / sin, ky = ay / sin;     // unit axis
        // Rodrigues' turning formula, keeping only the x and y parts we need
        const kDotD = kx * d.x + ky * d.y;
        const crossX = ky * d.z;                // (k × d).x, since k has no z
        const crossY = -kx * d.z;               // (k × d).y
        x = d.x * cos + crossX * sin + kx * kDotD * (1 - cos);
        y = d.y * cos + crossY * sin + ky * kDotD * (1 - cos);
    }
    return { x, y: -y };                        // screen "y" counts downward
}

// Turning the phone changes which way is "down", so start level again
window.addEventListener('orientationchange', () => { tilt.level = null; });
if (screen.orientation) screen.orientation.addEventListener('change', () => { tilt.level = null; });
// (Some iPads don't say they've turned, so also watch the screen change shape)
let wasWide = window.innerWidth > window.innerHeight;
window.addEventListener('resize', () => {
    const wide = window.innerWidth > window.innerHeight;
    if (wide !== wasWide) tilt.level = null;
    wasWide = wide;
});

// iPhones ask "Allow access to motion?" the first time, and only after a tap.
async function askForTilt() {
    if (tilt.on || typeof DeviceOrientationEvent === 'undefined') return;
    if (!IS_TOUCH) {
        // A computer: keys and mouse. Listen anyway (a tablet in a keyboard
        // case might tilt), but don't ask or complain.
        window.addEventListener('deviceorientation', onTilt);
        return;
    }
    try {
        if (typeof DeviceOrientationEvent.requestPermission === 'function') {
            const answer = await DeviceOrientationEvent.requestPermission();
            if (answer !== 'granted') {
                showTiltProblem('Motion access was turned down, so tilting won\'t work. Hold your finger on the screen instead: the ball rolls toward it.');
                return;
            }
        }
        window.addEventListener('deviceorientation', onTilt);
    } catch (error) {
        console.error('Tilt not available:', error);
    }
    // A phone that has a sensor starts sending readings straight away
    setTimeout(() => {
        if (!tilt.on && IS_TOUCH) {
            showTiltProblem('This phone isn\'t sharing its tilt. Hold your finger on the screen instead: the ball rolls toward it.');
        }
    }, 1500);
}

function showTiltProblem(message) {
    document.getElementById('tilt-message').textContent = message;
    showMessage(message);
}

// A short note across the top of the maze, for a few seconds
let messageTimer = null;
let messageText = '';
function showMessage(text) {
    messageText = text;
    clearTimeout(messageTimer);
    messageTimer = setTimeout(() => { messageText = ''; }, 6000);
}

// =============================================================
//  Keys and finger
// =============================================================
const keys = {};
const KEY_DIRECTIONS = {
    ArrowLeft: 'left', a: 'left', A: 'left',
    ArrowRight: 'right', d: 'right', D: 'right',
    ArrowUp: 'up', w: 'up', W: 'up',
    ArrowDown: 'down', s: 'down', S: 'down',
};
window.addEventListener('keydown', e => {
    if (KEY_DIRECTIONS[e.key]) { keys[KEY_DIRECTIONS[e.key]] = true; e.preventDefault(); }
    if (e.key === ' ' || e.key === 'Enter') {
        if (game.phase === 'ready') { e.preventDefault(); startPlaying(); }
        else if (game.phase === 'won') { e.preventDefault(); newMaze(); }
    }
});
window.addEventListener('keyup', e => {
    if (KEY_DIRECTIONS[e.key]) keys[KEY_DIRECTIONS[e.key]] = false;
});
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

// Holding a finger (or mouse button) down: the ball rolls toward it
const finger = { down: false, x: 0, y: 0 };
canvas.addEventListener('pointerdown', e => {
    finger.down = true;
    moveFinger(e);
    canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', moveFinger);
['pointerup', 'pointercancel'].forEach(name =>
    canvas.addEventListener(name, () => { finger.down = false; }));
function moveFinger(e) {
    const rect = canvas.getBoundingClientRect();
    finger.x = e.clientX - rect.left;
    finger.y = e.clientY - rect.top;
}

// Which way, and how hard, the ball is pulled, in "g"
// (0 = held flat, 1 = tipped right up on its edge)
const sinDeg = d => Math.sin(d * Math.PI / 180);
function currentPull() {
    if (finger.down) {
        const view = mazeView();
        const dx = (finger.x - view.left) / view.cell - game.ball.x;
        const dy = (finger.y - view.top) / view.cell - game.ball.y;
        const far = Math.hypot(dx, dy) || 1;
        const strength = sinDeg(Math.min(1, far / 2) * KEY_TILT * 1.3); // gentle when the finger is close
        return { x: dx / far * strength, y: dy / far * strength };
    }
    const key = sinDeg(KEY_TILT);
    const sensor = sensorPull();
    return {
        x: sensor.x + (keys.right ? key : 0) - (keys.left ? key : 0),
        y: sensor.y + (keys.down ? key : 0) - (keys.up ? key : 0),
    };
}

// =============================================================
//  Moving the ball
// =============================================================
function step(dt) {
    const ball = game.ball;
    const pull = currentPull();
    const most = sinDeg(MAX_TILT);
    const clamp = p => Math.max(-most, Math.min(most, p));
    const ax = clamp(pull.x) * PUSH;
    const ay = clamp(pull.y) * PUSH;

    ball.vx += ax * dt;
    ball.vy += ay * dt;
    const drag = Math.exp(-ROLLING_DRAG * dt);
    ball.vx *= drag;
    ball.vy *= drag;
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > MAX_SPEED) { ball.vx *= MAX_SPEED / speed; ball.vy *= MAX_SPEED / speed; }

    // Move in small hops, so a fast ball can't jump through a wall
    const hops = Math.ceil(Math.max(Math.abs(ball.vx), Math.abs(ball.vy)) * dt / 0.08) || 1;
    for (let i = 0; i < hops; i++) {
        ball.x += ball.vx * dt / hops;
        ball.y += ball.vy * dt / hops;
        bumpWalls();
    }

    if (!game.moved && Math.hypot(ball.x - 0.5, ball.y - 0.5) > 0.05) game.moved = true;
    if (game.moved) game.elapsedMs += dt * 1000;

    if (Math.hypot(ball.x - game.goal.x, ball.y - game.goal.y) < GOAL_REACH) finish();
}

// Push the ball out of any wall it has rolled into
function bumpWalls() {
    const ball = game.ball;
    const r = BALL_RADIUS;
    for (const w of game.wallBoxes) {
        if (ball.x + r < w.x1 || ball.x - r > w.x2 || ball.y + r < w.y1 || ball.y - r > w.y2) continue;
        // The point on the wall closest to the ball's middle
        const nx = Math.max(w.x1, Math.min(ball.x, w.x2));
        const ny = Math.max(w.y1, Math.min(ball.y, w.y2));
        let dx = ball.x - nx, dy = ball.y - ny;
        let dist = Math.hypot(dx, dy);
        if (dist >= r) continue;
        if (dist === 0) {
            // Middle of the ball is inside the wall: push out the shortest way
            const outs = [
                { d: ball.x - w.x1, x: -1, y: 0 }, { d: w.x2 - ball.x, x: 1, y: 0 },
                { d: ball.y - w.y1, x: 0, y: -1 }, { d: w.y2 - ball.y, x: 0, y: 1 },
            ].sort((a, b) => a.d - b.d)[0];
            dx = outs.x; dy = outs.y; dist = 1;
            ball.x += dx * (outs.d + r);
            ball.y += dy * (outs.d + r);
        } else {
            const push = r - dist;
            dx /= dist; dy /= dist;
            ball.x += dx * push;
            ball.y += dy * push;
        }
        // Stop (most of) the speed going into the wall
        const into = ball.vx * dx + ball.vy * dy;
        if (into < 0) {
            ball.vx -= (1 + BOUNCE) * into * dx;
            ball.vy -= (1 + BOUNCE) * into * dy;
        }
    }
}

// =============================================================
//  Drawing
// =============================================================
// Where the maze sits on the screen, and how big a square is (in screen pixels)
function mazeView() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const pad = 6;
    const cell = Math.max(4, Math.min((w - pad * 2) / game.cols, (h - pad * 2) / game.rows));
    return {
        cell,
        left: (w - cell * game.cols) / 2,
        top: (h - cell * game.rows) / 2,
    };
}

function draw() {
    // Sharp on phone screens, which pack in extra pixels
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const { cell, left, top } = mazeView();
    const px = x => left + x * cell;
    const py = y => top + y * cell;

    // Floor
    ctx.fillStyle = '#1d2132';
    ctx.fillRect(px(0), py(0), game.cols * cell, game.rows * cell);

    // Start square
    ctx.fillStyle = 'rgba(94, 194, 255, 0.12)';
    ctx.fillRect(px(0), py(0), cell, cell);

    // The hole
    const holeR = cell * 0.36;
    const glow = ctx.createRadialGradient(px(game.goal.x), py(game.goal.y), 0, px(game.goal.x), py(game.goal.y), holeR * 1.6);
    glow.addColorStop(0, 'rgba(127, 224, 138, 0.55)');
    glow.addColorStop(1, 'rgba(127, 224, 138, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(px(game.goal.x) - holeR * 2, py(game.goal.y) - holeR * 2, holeR * 4, holeR * 4);
    ctx.beginPath();
    ctx.arc(px(game.goal.x), py(game.goal.y), holeR, 0, Math.PI * 2);
    ctx.fillStyle = '#061a0a';
    ctx.fill();
    ctx.lineWidth = Math.max(2, cell * 0.06);
    ctx.strokeStyle = '#7fe08a';
    ctx.stroke();

    // Walls
    ctx.fillStyle = '#5ec2ff';
    for (const wbox of game.wallBoxes) {
        ctx.fillRect(px(wbox.x1), py(wbox.y1), (wbox.x2 - wbox.x1) * cell, (wbox.y2 - wbox.y1) * cell);
    }

    // Ball: a shiny steel ball, with a little shadow
    const bx = px(game.ball.x), by = py(game.ball.y), br = BALL_RADIUS * cell;
    ctx.beginPath();
    ctx.arc(bx + br * 0.15, by + br * 0.25, br, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fill();
    const shine = ctx.createRadialGradient(bx - br * 0.35, by - br * 0.35, br * 0.1, bx, by, br);
    shine.addColorStop(0, '#ffffff');
    shine.addColorStop(0.35, '#d7dbe6');
    shine.addColorStop(1, '#6d7486');
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fillStyle = shine;
    ctx.fill();

    // A note across the top (for example, "tilt isn't available")
    if (messageText && game.phase === 'playing') {
        ctx.font = '14px Segoe UI, Arial, sans-serif';
        const lines = wrapText(messageText, w - 40);
        const boxH = lines.length * 18 + 12;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
        ctx.fillRect(10, 10, w - 20, boxH);
        ctx.fillStyle = '#ffb36b';
        ctx.textAlign = 'center';
        lines.forEach((line, i) => ctx.fillText(line, w / 2, 28 + i * 18));
    }
}

function wrapText(text, width) {
    const lines = [];
    let line = '';
    for (const word of text.split(' ')) {
        const tryLine = line ? line + ' ' + word : word;
        if (ctx.measureText(tryLine).width > width && line) { lines.push(line); line = word; }
        else line = tryLine;
    }
    if (line) lines.push(line);
    return lines;
}

// =============================================================
//  The clock and the screens
// =============================================================
function updateClock() {
    document.getElementById('time').textContent = showTime(game.elapsedMs);
    document.getElementById('best').textContent = 'Best ' + showTime(game.best[game.size].bestMs);
}

function setOverlay(id) {
    ['start', 'won', 'scores'].forEach(o => document.getElementById(o).classList.toggle('hidden', o !== id));
}

function startPlaying() {
    askForTilt();       // must happen right after a tap, for iPhones
    levelTilt();
    game.phase = 'playing';
    setOverlay(null);
}

// A fresh maze, straight into play once tilt is set up
function newMaze() {
    makeMaze();
    if (tilt.on || !IS_TOUCH) startPlaying();
    else { game.phase = 'ready'; setOverlay('start'); }
}

async function finish() {
    game.phase = 'won';
    game.ball.vx = game.ball.vy = 0;
    game.ball.x = game.goal.x;
    game.ball.y = game.goal.y;
    const ms = Math.round(game.elapsedMs);
    const size = game.size;
    const oldBest = game.best[size].bestMs;
    if (navigator.vibrate) navigator.vibrate(80);

    document.getElementById('won-time').textContent = showTime(ms) + ' s';
    document.getElementById('won-note').textContent = SIZE_NAMES[size] + ' maze';
    const saved = document.getElementById('won-saved');
    setOverlay('won');

    if (!signedInPlayer()) {
        saved.textContent = 'Sign in to save your times.';
        return;
    }
    saved.textContent = 'Saving…';
    try {
        const result = await recordSolve(size, ms);
        game.best = mazeWithDefaults(result.stats);
        saved.textContent = result.newBest
            ? (oldBest == null ? '⭐ Your first ' + SIZE_NAMES[size] + ' time!' : '⭐ New best! (was ' + showTime(oldBest) + ' s)')
            : 'Saved. Your best is ' + showTime(game.best[size].bestMs) + ' s.';
    } catch (error) {
        saved.textContent = "Couldn't save this time (" + error.message + ').';
    }
    updateClock();
}

function chooseSize(size) {
    game.size = size;
    localStorage.setItem(SIZE_KEY, size);
    document.querySelectorAll('.size-btn').forEach(b => b.classList.toggle('active', b.dataset.size === size));
    newMaze();
}

document.querySelectorAll('.size-btn').forEach(b =>
    b.addEventListener('click', () => { b.blur(); chooseSize(b.dataset.size); }));
document.getElementById('start-btn').addEventListener('click', startPlaying);
document.getElementById('again-btn').addEventListener('click', newMaze);

// Top Players
let scoresCameFrom = null;
async function openScores() {
    scoresCameFrom = game.phase;
    if (game.phase === 'playing') game.phase = 'paused';
    setOverlay('scores');
    await fillScoreboard();
}
document.getElementById('scores-btn').addEventListener('click', e => { e.currentTarget.blur(); openScores(); });
document.querySelector('.scores-link').addEventListener('click', openScores);
document.getElementById('scores-close').addEventListener('click', () => {
    if (scoresCameFrom === 'won') setOverlay('won');
    else if (scoresCameFrom === 'ready') setOverlay('start');
    else { game.phase = 'playing'; setOverlay(null); }
});

// =============================================================
//  Start
// =============================================================
document.getElementById('start-how').textContent = IS_TOUCH
    ? 'Tilt your phone to roll the ball into the green hole. Hold the phone however is comfortable, then tap Start: that\'s "flat".'
    : 'Roll the ball into the green hole with the arrow keys (or W A S D). You can also hold the mouse button down and the ball rolls toward it.';
const me = signedInPlayer();
document.getElementById('playing-as').textContent = me
    ? 'Playing as ' + me + '. Your best times are saved.'
    : 'Not signed in: your times won\'t be saved.';

document.querySelectorAll('.size-btn').forEach(b => b.classList.toggle('active', b.dataset.size === game.size));
makeMaze();
setOverlay('start');

// Load this player's best times for the top bar
myMazeStats().then(stats => { game.best = stats; updateClock(); })
    .catch(error => console.error("Couldn't load best times:", error));

// The game loop: about 60 times a second
let lastTime = performance.now();
function frame(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000); // a long pause doesn't make the ball jump
    lastTime = now;
    if (game.phase === 'playing') {
        step(dt);
        updateClock();
    }
    draw();
    requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// A new screen shape (phone turned, window resized) before play starts: remake the maze to fit
window.addEventListener('resize', () => {
    if (game.phase === 'ready') makeMaze();
});
