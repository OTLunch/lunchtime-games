// =============================================================
//  TANK WARS - a side-view artillery game
//  Everything that makes the game work lives in this one file.
// =============================================================
'use strict';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = canvas.width;   // 1000
const H = canvas.height;  // 560

// ---------- Game settings (tweak these to change how it feels) ----------
const GRAVITY = 300;        // how fast shells fall
const POWER_SCALE = 6.5;    // power 100 = 650 pixels per second
const WIND_FORCE = 8;       // how hard each point of wind pushes
const MAX_WIND = 10;
const STEP = 1 / 120;       // physics runs in small, equal time steps
const BARREL_LENGTH = 18;
const TANK_HIT_RADIUS = 12;
const FALL_SAFE = 12;          // a tank can drop this many pixels without getting hurt
const FALL_DAMAGE_PER_PX = 0.6; // damage for each extra pixel it falls
const MAX_FALL_DAMAGE = 40;
const DRIVE_DISTANCE = 30;     // one "tank length" when you choose to move
const DRIVE_TIME = 0.7;        // seconds the drive takes
const MAX_CLIMB = 45;          // the tallest step up a tank can drive
const TURN_TIME = 45;          // seconds each player has to shoot or move
const MAX_TIMEOUTS = 2;        // run out of time this many turns in a row and you lose

const COLORS = ['#4caf50', '#e53935'];
const MAX_HEALTH = 100;
const START_ANGLE = 60;        // both tanks start aimed 60° up, toward each other
const START_POWER = 60;

// ---------- Computer difficulty (1 = Rookie ... 5 = Ace) ----------
// miss:    how far off its power can be on the first shot
// best:    the smallest that miss can get
// learn:   how much the miss shrinks after each shot
// tilt:    how far off its angle can be
// weapons: how keen it is on special weapons (1 = normal)
const AI_LEVELS = {
  1: { name: 'Rookie', miss: 20, best: 10,  learn: 1,   tilt: 6,   weapons: 0 },
  2: { name: 'Easy',   miss: 15, best: 6,   learn: 1.5, tilt: 4,   weapons: 0.5 },
  3: { name: 'Normal', miss: 9,  best: 1.5, learn: 2.5, tilt: 2,   weapons: 1 },
  4: { name: 'Hard',   miss: 5,  best: 0.8, learn: 2,   tilt: 1,   weapons: 1.2 },
  5: { name: 'Ace',    miss: 2,  best: 0.3, learn: 1,   tilt: 0.5, weapons: 1.5 },
};

// ---------- Weapons ----------
// ammo: how many each tank gets per game (Infinity = never runs out)
// blast: size of the explosion   damage: damage of a direct hit
const WEAPONS = {
  shell:   { id: 'shell',   name: 'Shell',      ammo: Infinity, blast: 32, damage: 35, size: 3.5 },
  bertha:  { id: 'bertha',  name: 'Big Bertha', ammo: 2, blast: 56, damage: 50, size: 6 },
  triple:  { id: 'triple',  name: 'Triple Shot', ammo: 2, blast: 24, damage: 22, size: 3, count: 3, spread: 5 },
  digger:  { id: 'digger',  name: 'Digger',     ammo: 2, blast: 16, damage: 12, size: 3.5 },
  dirt:    { id: 'dirt',    name: 'Dirt Bomb',  ammo: 2, blast: 42, damage: 0, size: 4.5 },
  bouncer: { id: 'bouncer', name: 'Bouncer',    ammo: 2, blast: 30, damage: 32, size: 4, bounces: 2 },
  // Firebomb: small hit, then the tank burns for burnTurns of its turns,
  // losing up to burnDamage % of its full health at the start of each one.
  // Like the hit itself, the burn is weaker the farther from the middle it lands.
  // A second hit adds its own burn on top of the first.
  fire:    { id: 'fire',    name: 'Firebomb',   ammo: 2, blast: 30, damage: 10, size: 4, burnTurns: 5, burnDamage: 10 },
};
// What the weapon buttons say about the most damage a dead-center hit does
const WEAPON_DAMAGE_TEXT = {
  shell: '35', bertha: '50', triple: '22 each', digger: '12 + fall',
  dirt: 'buries', bouncer: '32', fire: '10 + 50🔥',
};
// Little pictures for the weapon buttons
const WEAPON_ICONS = {
  shell: '<circle cx="14" cy="14" r="6" fill="#222" stroke="#ffd166" stroke-width="2"/>',
  bertha: '<circle cx="14" cy="14" r="12" fill="#ffb300" opacity=".3"/><circle cx="14" cy="14" r="8.5" fill="#222" stroke="#ef5350" stroke-width="2.5"/>',
  triple: '<g fill="#222" stroke="#ffd166" stroke-width="1.6"><circle cx="6" cy="19" r="4"/><circle cx="14" cy="9" r="4"/><circle cx="22" cy="19" r="4"/></g>',
  digger: '<path d="M2 10 H9 V25 H19 V10 H26" fill="none" stroke="#a0703f" stroke-width="2.5"/><path d="M14 2 V17 M9.5 12.5 L14 17 L18.5 12.5" fill="none" stroke="#64b5f6" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>',
  dirt: '<path d="M2 25 Q14 0 26 25Z" fill="#8a5a32"/>',
  bouncer: '<path d="M2 21 Q7 6 12 21 Q17 11 22 21" fill="none" stroke="#ffd166" stroke-width="2" stroke-dasharray="1.5 3" stroke-linecap="round"/><circle cx="23" cy="19" r="3.5" fill="#2f6db5"/><path d="M1 25 H27" stroke="#a0703f" stroke-width="2"/>',
  fire: '<path d="M14 2 C19 9 23 13 23 18 A9 9 0 0 1 5 18 C5 13 9 11 10 6 C11 10 13 11 14 11Z" fill="#ff5722"/><path d="M14 14 C16.5 17 18 18 18 21 A4 4 0 0 1 10 21 C10 18 12.5 17 14 14Z" fill="#ffc107"/>',
};
const WEAPON_ORDER = ['shell', 'bertha', 'triple', 'digger', 'dirt', 'bouncer', 'fire'];

function startingAmmo() {
  const ammo = {};
  WEAPON_ORDER.forEach((id) => {
    if (WEAPONS[id].ammo !== Infinity) ammo[id] = WEAPONS[id].ammo;
  });
  return ammo;
}

function ammoLeft(tank, id) {
  if (!WEAPONS[id]) return 0;
  return WEAPONS[id].ammo === Infinity ? Infinity : tank.ammo[id] || 0;
}

// Switch to the next weapon that still has ammo
function nextWeapon(tank) {
  let i = WEAPON_ORDER.indexOf(tank.weapon);
  for (let n = 0; n < WEAPON_ORDER.length; n++) {
    i = (i + 1) % WEAPON_ORDER.length;
    if (ammoLeft(tank, WEAPON_ORDER[i]) > 0) {
      tank.weapon = WEAPON_ORDER[i];
      return;
    }
  }
}

// ---------- Everything that changes while playing ----------
const state = {
  mode: null,          // '1p' or '2p'
  phase: 'menu',       // menu, aiming, flying, exploding, settling, waiting, gameover
  terrain: new Float32Array(W), // height of the ground at each x
  tanks: [],
  current: 0,          // whose turn it is (0 or 1)
  wind: 0,
  shells: [],          // shells in the air (Triple Shot has 3)
  stepCount: 0,
  accumulator: 0,
  explosions: [],
  particles: [],
  texts: [],           // floating "-35" style numbers
  trails: [[], []],    // dotted line of each player's last shot
  ai: null,
  aiShots: 0,
  waitTimer: 0,
  afterWait: null,
  muted: false,
  time: 0,
};

// ---------- Small helpers ----------
const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const toRad = (deg) => (deg * Math.PI) / 180;

// =============================================================
//  THE GROUND
// =============================================================
function makeTerrain() {
  const t = state.terrain;
  // Add a few smooth waves together to make rolling hills
  const waves = [
    { amp: rand(50, 80), freq: rand(1, 2), phase: rand(0, 6.28) },
    { amp: rand(20, 40), freq: rand(2.5, 4.5), phase: rand(0, 6.28) },
    { amp: rand(6, 14), freq: rand(7, 11), phase: rand(0, 6.28) },
  ];
  const base = H * rand(0.6, 0.68);
  for (let x = 0; x < W; x++) {
    let y = base;
    for (const w of waves) y += w.amp * Math.sin((x / W) * w.freq * Math.PI * 2 + w.phase);
    t[x] = clamp(y, H * 0.3, H - 40);
  }
}

// Level out a little pad so a tank can sit flat
function flattenAt(cx) {
  const t = state.terrain;
  const y = t[cx];
  for (let x = cx - 16; x <= cx + 16; x++) {
    if (x >= 0 && x < W) t[x] = y;
  }
}

// The highest ground under a tank (where it rests)
function groundUnder(x) {
  let top = H;
  for (let i = Math.round(x) - 10; i <= Math.round(x) + 10; i++) {
    if (i >= 0 && i < W) top = Math.min(top, state.terrain[i]);
  }
  return top;
}

// Carve a round hole in the ground.
// throughDirt: also clear the dirt above the hole (a buried tank digging out)
function makeCrater(cx, cy, r, throughDirt = false) {
  const t = state.terrain;
  for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
    if (x < 0 || x >= W) continue;
    const dx = x - cx;
    if (Math.abs(dx) > r) continue;
    const dy = Math.sqrt(r * r - dx * dx);
    const top = cy - dy;
    const bottom = cy + dy;
    if ((top <= t[x] || throughDirt) && bottom > t[x]) t[x] = Math.min(bottom, H - 4);
  }
}

// =============================================================
//  STARTING A GAME
// =============================================================
function newGame(mode) {
  state.mode = mode;
  makeTerrain();

  const x1 = randInt(70, 220);
  const x2 = W - randInt(70, 220);
  flattenAt(x1);
  flattenAt(x2);
  makeTanks(x1, x2);

  state.current = 0;
  state.wind = randInt(-5, 5);
  resetEffects();
  hideAllOverlays();

  // Online: tell the other computer about the new battlefield
  if (mode === 'online') {
    online.started = true;
    send('start', snapshot());
    showChat();
  }
  startTurn();
}

function makeTanks(x1, x2) {
  const mode = state.mode;
  let names = ['Player 1', 'Player 2'];
  if (mode === '1p') names = ['You', 'Computer (' + AI_LEVELS[state.level].name + ')'];
  if (mode === 'online') names = online.me === 0 ? ['You', 'Friend'] : ['Friend', 'You'];
  // 2 Players: the signed-in player is the left tank (see stats.js)
  if (mode === '2p' && signedInPlayer()) names[0] = signedInPlayer();
  state.resultSaved = false; // a new battle: its result hasn't been saved yet
  state.tanks = [x1, x2].map((x, i) => ({
    name: names[i],
    color: COLORS[i],
    x,
    y: groundUnder(x),
    angle: i === 0 ? START_ANGLE : 180 - START_ANGLE,
    power: START_POWER,
    health: MAX_HEALTH,
    burns: [],           // Firebomb fires: each { turns, dmg } (damage per turn)
    weapon: 'shell',
    ammo: startingAmmo(),
    lastWind: null,      // the wind when this tank last fired
    timeouts: 0,         // turns in a row this player ran out of time
    forfeited: false,    // lost the game by running out of time
    isAI: mode === '1p' && i === 1,
    isRemote: mode === 'online' && i !== online.me, // the friend on the other computer
  }));
}

function resetEffects() {
  state.shells = [];
  state.explosions = [];
  state.particles = [];
  state.texts = [];
  state.trails = [[], []];
  state.aiShots = 0;
}

function startTurn() {
  state.phase = 'aiming';
  state.ai = null;
  const tank = state.tanks[state.current];
  // Real clock time, so it keeps counting even if the window is in the background
  state.turnEnds = tank.isAI ? null : performance.now() + TURN_TIME * 1000;
  state.lastBeep = null;
  if (tank.isAI) state.ai = planComputerShot(tank);
  updateControls();
}

function nextTurn() {
  state.current = 1 - state.current;
  // The wind shifts a little each turn
  state.wind = clamp(state.wind + randInt(-3, 3), -MAX_WIND, MAX_WIND);
  startTurn();
}

// =============================================================
//  SHOOTING
// =============================================================
function barrelTip(tank) {
  const a = toRad(tank.angle);
  return {
    x: tank.x + Math.cos(a) * BARREL_LENGTH,
    y: tank.y - 12 - Math.sin(a) * BARREL_LENGTH,
  };
}

function makeShell(tank, angle, power, ownerIndex, weaponId) {
  const w = WEAPONS[weaponId] || WEAPONS.shell;
  const a = toRad(angle);
  const tip = barrelTip({ ...tank, angle });
  return {
    x: tip.x,
    y: tip.y,
    vx: Math.cos(a) * power * POWER_SCALE,
    vy: -Math.sin(a) * power * POWER_SCALE,
    age: 0,
    owner: ownerIndex,
    weapon: w.id,
    bounces: w.bounces || 0,
  };
}

// Move a shell forward by one small step.
// Returns null while still flying, or what it hit.
function stepShell(s, wind) {
  s.vx += wind * WIND_FORCE * STEP;
  s.vy += GRAVITY * STEP;
  s.x += s.vx * STEP;
  s.y += s.vy * STEP;
  s.age += STEP;

  if (s.x < -60 || s.x > W + 60) return { type: 'off', x: s.x, y: s.y };
  if (s.y >= H) return { type: 'ground', x: s.x, y: H };

  for (let i = 0; i < state.tanks.length; i++) {
    const t = state.tanks[i];
    if (i === s.owner && s.age < 0.15) continue; // don't hit yourself right away
    if (Math.hypot(s.x - t.x, s.y - (t.y - 8)) < TANK_HIT_RADIUS) {
      return { type: 'tank', tank: i, x: s.x, y: s.y };
    }
  }

  if (s.x >= 0 && s.x < W && s.y >= state.terrain[Math.floor(s.x)]) {
    if (s.bounces > 0) {
      bounceOffGround(s);
      return null;
    }
    return { type: 'ground', x: s.x, y: s.y };
  }
  return null;
}

// The Bouncer: reflect off the slope of the hill and lose some speed
function bounceOffGround(s) {
  const t = state.terrain;
  const xi = clamp(Math.floor(s.x), 2, W - 3);
  const slope = (t[xi + 2] - t[xi - 2]) / 4;
  const len = Math.hypot(slope, 1);
  const nx = slope / len;
  const ny = -1 / len; // points up, out of the ground
  const dot = s.vx * nx + s.vy * ny;
  s.vx = (s.vx - 2 * dot * nx) * 0.65;
  s.vy = (s.vy - 2 * dot * ny) * 0.65;
  s.y = t[xi] - 2;
  s.bounces--;
  s.justBounced = true;
}

function fire() {
  if (state.phase !== 'aiming') return;
  const tank = state.tanks[state.current];
  // Buried: pressing FIRE spends the whole turn digging out. No shell, no ammo used.
  if (isBuried(tank)) return digOut(tank);
  if (ammoLeft(tank, tank.weapon) <= 0) tank.weapon = 'shell';
  const w = WEAPONS[tank.weapon];
  if (w.ammo !== Infinity) tank.ammo[w.id]--;
  tank.lastWind = state.wind;
  tank.timeouts = 0;

  // Triple shot fires a fan of 3 shells; everything else fires 1
  const angles = w.count === 3 ? [tank.angle - w.spread, tank.angle, tank.angle + w.spread] : [tank.angle];
  const buried = isBuried(tank);
  state.shells = angles.map((a) => ({ ...makeShell(tank, a, tank.power, state.current, w.id), fromBuried: buried }));
  state.trails[state.current] = [];
  state.stepCount = 0;
  state.accumulator = 0;
  state.phase = 'flying';
  if (tank.isAI) state.aiShots++;
  if (state.mode === 'online' && !tank.isRemote) {
    send('fire', { angle: tank.angle, power: tank.power, weapon: w.id });
  }
  playFire(w.id === 'bertha' ? 1.4 : 1);
  if (ammoLeft(tank, tank.weapon) <= 0) tank.weapon = 'shell'; // out of that weapon
  updateControls();
}

function handleImpact(s, hit) {
  if (hit.type === 'off') {
    addText(clamp(hit.x, 40, W - 40), 80, 'Miss!', '#ffffff');
    return;
  }
  explode(hit.x, hit.y, hit.type === 'tank', WEAPONS[s.weapon] || WEAPONS.shell, s.fromBuried ? s.owner : -1);
}

function explode(x, y, direct, w, safeTank = -1) {
  w = w || WEAPONS.shell;
  if (w.id === 'digger') digHole(x, y);
  else if (w.id === 'dirt') addMound(x, y);
  else makeCrater(x, y, w.blast, safeTank >= 0);

  // Damage anything close to the blast
  state.tanks.forEach((t, i) => {
    if (w.damage <= 0 || i === safeTank) return; // a buried tank digging out isn't hurt
    const d = Math.hypot(x - t.x, y - (t.y - 8));
    const k = clamp(1 - d / (w.blast + 14), 0, 1); // 1 = dead center, 0 = edge of the blast
    const dmg = Math.round(w.damage * k);
    if (dmg > 0 && t.health > 0) {
      t.health = Math.max(0, t.health - dmg);
      addText(t.x, t.y - 40, '-' + dmg, '#ffeb3b');
      if (w.burnTurns) {
        const perTurn = Math.max(1, Math.round((MAX_HEALTH * w.burnDamage) / 100 * k));
        t.burns.push({ turns: w.burnTurns, dmg: perTurn }); // adds on top of any fire already burning
        addText(t.x, t.y - 62, 'On fire! ' + perTurn + ' a turn', '#ff7043');
      }
    }
  });
  if (direct && w.damage > 0) addText(x, y - 70, 'Direct hit!', '#ffffff');
  if (w.id === 'dirt') {
    state.tanks.forEach((t) => {
      if (isBuried(t)) addText(t.x, t.y - 60, 'Buried!', '#d7b98e');
    });
  }

  // Flying dirt and sparks
  const dirtOnly = w.id === 'dirt' || w.id === 'digger';
  const sparkColor = w.id === 'fire' ? '#ff5722' : '#ffb300';
  const count = Math.round(20 + w.blast);
  for (let i = 0; i < count; i++) {
    const a = rand(0, Math.PI * 2);
    const sp = rand(60, 200 + w.blast * 2);
    state.particles.push({
      x, y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - 120,
      life: rand(0.5, 1.1),
      age: 0,
      color: dirtOnly || Math.random() < 0.5 ? '#6d4c2f' : sparkColor,
      size: rand(2, 4),
    });
  }

  state.explosions.push({ x, y, t: 0, r: w.blast, dirt: dirtOnly });
  playBoom(w.id === 'bertha' ? 1.5 : dirtOnly ? 0.5 : 1);
}

// The Digger: a narrow, deep hole
function digHole(cx, cy) {
  // If it lands close to a tank, dig right under that tank
  const near = state.tanks.find((tk) => Math.abs(tk.x - cx) < 28 && Math.abs(tk.y - cy) < 40);
  if (near) cx = near.x;
  const t = state.terrain;
  const halfWidth = 17;
  const depth = 65;
  const top = Math.min(cy, groundUnder(cx));
  for (let x = Math.floor(cx - halfWidth); x <= Math.ceil(cx + halfWidth); x++) {
    if (x < 0 || x >= W) continue;
    const k = 1 - Math.abs(x - cx) / halfWidth;
    const bottom = top + depth * Math.min(1, k / 0.3); // steep walls, flat bottom
    if (bottom > t[x]) t[x] = Math.min(bottom, H - 4);
  }
}

// The Dirt Bomb: pile up a round mound of dirt
function addMound(cx, cy) {
  const t = state.terrain;
  const r = 42;
  for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
    if (x < 0 || x >= W) continue;
    const dx = x - cx;
    const top = cy - Math.sqrt(r * r - dx * dx) * 0.85;
    t[x] = Math.max(Math.min(t[x], top), 30);
  }
}

// A tank is buried when dirt covers the middle of it
// A buried tank clears the dirt around itself. The ground under it stays put, so it doesn't fall.
function digOut(tank) {
  tank.timeouts = 0;
  const t = state.terrain;
  for (let x = Math.floor(tank.x - 34); x <= Math.ceil(tank.x + 34); x++) {
    if (x < 0 || x >= W) continue;
    const dx = Math.abs(x - tank.x);
    const floor = dx <= 16 ? tank.y : tank.y - (dx - 16) * 2.5; // a little pit with sloped sides
    if (t[x] < floor) t[x] = floor;
  }
  for (let i = 0; i < 25; i++) {
    state.particles.push({ x: tank.x + rand(-20, 20), y: tank.y - rand(5, 25), vx: rand(-90, 90), vy: rand(-200, -60), age: 0, life: rand(0.5, 1), color: '#8a5a32', size: rand(2, 4) });
  }
  addText(tank.x, tank.y - 40, 'Dug out!', '#d7a86e');
  playNoise(0.35, 500, 0.4);
  if (state.mode === 'online' && !tank.isRemote) {
    send('fire', { angle: tank.angle, power: tank.power, weapon: tank.weapon });
  }
  state.phase = 'settling'; // then the turn passes
  updateControls();
}

function isBuried(t) {
  const xi = clamp(Math.round(t.x), 0, W - 1);
  return state.terrain[xi] < t.y - 8;
}

// =============================================================
//  THE TURN TIMER
// =============================================================
// A chat message (from either player) starts the clock over, so talking never costs a turn
function restartTurnClock() {
  if (state.phase !== 'aiming' || state.turnEnds == null) return;
  state.turnEnds = performance.now() + TURN_TIME * 1000;
  state.lastBeep = null;
  showTimer();
}

function secondsLeft() {
  if (state.phase !== 'aiming' || state.turnEnds == null) return null;
  return Math.max(0, (state.turnEnds - performance.now()) / 1000);
}

// Checked every frame, and 4 times a second in case the window is in the background
function checkTurnTimer() {
  const left = secondsLeft();
  if (left == null) return;
  const t = state.tanks[state.current];
  // A tick sound for the last 5 seconds of your own turn
  const whole = Math.ceil(left);
  if (!t.isRemote && whole <= 5 && whole > 0 && whole !== state.lastBeep) {
    state.lastBeep = whole;
    playThump(1200, 1100, 0.06, 0.12);
  }
  if (left > 0) return;
  // Online, the player's own computer decides. If the friend has left,
  // this computer decides for them after a few extra seconds.
  if (t.isRemote) {
    if (online.friendHere || performance.now() < state.turnEnds + 5000) return;
  }
  timeOut();
}

// Time's up: the turn passes. Twice in a row and the game is lost.
function timeOut() {
  const i = state.current;
  const t = state.tanks[i];
  state.turnEnds = null;
  t.timeouts++;
  showTimeUp(i);
  if (t.timeouts >= MAX_TIMEOUTS) {
    t.forfeited = true;
    t.health = 0;
  }
  if (state.mode === 'online') return onlineAfterShot(true);
  afterShot();
}

function showTimeUp(i) {
  const t = state.tanks[i];
  addText(t.x, t.y - 40, t.timeouts >= MAX_TIMEOUTS ? 'Out of time again!' : "Time's up!", '#ffca28');
  playThump(300, 120, 0.4, 0.3);
}

setInterval(checkTurnTimer, 250);

// A burning tank loses health at the start of each of its turns
function burnTick(i) {
  const t = state.tanks[i];
  if (!t.burns.length || t.health <= 0) return;
  const dmg = burnPerTurn(t); // every fire on the tank adds up
  t.health = Math.max(0, t.health - dmg);
  t.burns.forEach((b) => b.turns--);
  t.burns = t.burns.filter((b) => b.turns > 0);
  if (state.burnedNow) state.burnedNow[i] = dmg;
  showBurn(i, dmg);
}

function burnPerTurn(t) {
  return t.burns.reduce((sum, b) => sum + b.dmg, 0);
}

function showBurn(i, dmg) {
  const t = state.tanks[i];
  addText(t.x, t.y - 40, '-' + dmg + ' burn', '#ff7043');
  if (!t.burns.length) addText(t.x, t.y - 62, 'Fire out', '#bdbdbd');
  playNoise(0.5, 900, 0.25);
}

// After everything has landed: is the game over, or next player's turn?
function afterShot() {
  if (state.mode === 'online') return onlineAfterShot();
  state.turnEnds = null;
  if (!state.tanks.some((t) => t.health <= 0)) burnTick(1 - state.current); // next player burns
  const dead = state.tanks.filter((t) => t.health <= 0);
  if (dead.length > 0) {
    state.phase = 'waiting';
    wait(1.0, showGameOver);
  } else {
    nextTurn();
  }
}

function wait(seconds, then) {
  state.phase = 'waiting';
  state.waitTimer = seconds;
  state.afterWait = then;
}

function showGameOver() {
  state.phase = 'gameover';
  const alive = state.tanks.filter((t) => t.health > 0);
  let msg;
  if (alive.length === 0) msg = "It's a tie!";
  else if (state.mode === '1p') msg = alive[0].isAI ? 'The computer wins!' : 'You win!';
  else if (state.mode === 'online') msg = alive[0].isRemote ? 'Your friend wins!' : 'You win!';
  else msg = alive[0].name + ' wins!';
  const quitter = state.tanks.find((t) => t.forfeited);
  if (quitter && alive.length === 1) {
    const who = quitter.name === 'You' ? 'You' : quitter.name === 'Friend' ? 'Your friend' : quitter.name;
    msg += ` (${who} ran out of time twice in a row)`;
  }
  document.getElementById('winner-text').textContent = msg;
  show(gameoverEl);
  updateControls();
  saveResult(alive);
}

// Save how the battle went for the signed-in player (once per battle)
function saveResult(alive) {
  if (state.resultSaved) return;
  state.resultSaved = true;
  let result = 'tie';
  if (alive.length === 1) {
    const iWon = state.mode === '1p' ? !alive[0].isAI
      : state.mode === 'online' ? !alive[0].isRemote
      : alive[0] === state.tanks[0]; // 2 Players: I'm the left tank
    result = iWon ? 'win' : 'loss';
  }
  recordBattle(state.mode, result, state.level).catch((error) => console.error('Could not save the result:', error));
}

// =============================================================
//  THE COMPUTER PLAYER
// =============================================================
// It tries lots of shots "in its head", picks the best one,
// then adds some wobble so it isn't perfect. It gets a bit
// more accurate each time it shoots.
function planComputerShot(tank) {
  const me = state.tanks.indexOf(tank);
  const target = state.tanks[1 - me];
  const shootLeft = target.x < tank.x;
  // Pick a weapon: sometimes a special one while it has ammo
  const lvl = AI_LEVELS[state.level] || AI_LEVELS[3];
  const keen = (chance) => Math.random() < chance * lvl.weapons;
  tank.weapon = 'shell';
  if (ammoLeft(tank, 'bertha') > 0 && keen(0.4)) tank.weapon = 'bertha';
  else if (ammoLeft(tank, 'triple') > 0 && keen(0.4)) tank.weapon = 'triple';
  else if (ammoLeft(tank, 'fire') > 0 && keen(0.35)) tank.weapon = 'fire';
  else if (ammoLeft(tank, 'digger') > 0 && keen(0.2)) tank.weapon = 'digger';

  let best = { angle: shootLeft ? 135 : 45, power: 60, score: Infinity };

  const aStart = shootLeft ? 95 : 15;
  const aEnd = shootLeft ? 165 : 85;
  for (let angle = aStart; angle <= aEnd; angle += 2) {
    for (let power = 15; power <= 100; power += 1.5) {
      const s = makeShell(tank, angle, power, me, tank.weapon);
      let hit = null;
      for (let i = 0; i < 2000 && !hit; i++) hit = stepShell(s, state.wind);
      if (!hit || hit.type === 'off') continue;
      let score;
      if (hit.type === 'tank') score = hit.tank === me ? Infinity : 0;
      else score = Math.abs(hit.x - target.x);
      if (score < best.score) best = { angle, power, score };
    }
  }

  if (state.level >= 4) {
    for (let angle = best.angle - 2; angle <= best.angle + 2; angle += 1) {
      for (let power = best.power - 2; power <= best.power + 2; power += 0.5) {
        const s = makeShell(tank, angle, power, me, tank.weapon);
        let hit = null;
        for (let i = 0; i < 2000 && !hit; i++) hit = stepShell(s, state.wind);
        if (!hit || hit.type === 'off') continue;
        const score = hit.type === 'tank' ? (hit.tank === me ? Infinity : 0) : Math.abs(hit.x - target.x);
        if (score < best.score) best = { angle, power, score };
      }
    }
  }
  const wobble = Math.max(lvl.best, lvl.miss - state.aiShots * lvl.learn);
  return {
    angle: clamp(Math.round(best.angle + rand(-lvl.tilt, lvl.tilt)), 0, 180),
    power: clamp(Math.round(best.power + rand(-wobble, wobble)), 5, 100),
    pause: 0.5,
  };
}

function updateComputer(dt) {
  const tank = state.tanks[state.current];
  const plan = state.ai;
  if (!plan) return;
  // Slowly turn the barrel and set power so you can watch it aim
  const da = plan.angle - tank.angle;
  const dp = plan.power - tank.power;
  if (Math.abs(da) > 0.5) tank.angle += Math.sign(da) * Math.min(Math.abs(da), 50 * dt);
  else tank.angle = plan.angle;
  if (Math.abs(dp) > 0.5) tank.power += Math.sign(dp) * Math.min(Math.abs(dp), 40 * dt);
  else tank.power = plan.power;

  if (tank.angle === plan.angle && tank.power === plan.power) {
    plan.pause -= dt;
    if (plan.pause <= 0) fire();
  }
  updateControls();
}

// =============================================================
//  UPDATING EVERY FRAME
// =============================================================
function update(dt) {
  state.time += dt;

  // Particles and floating text always move
  for (const p of state.particles) {
    p.age += dt;
    if (!p.smoke) p.vy += GRAVITY * dt; // smoke drifts up instead of falling
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  state.particles = state.particles.filter((p) => p.age < p.life);
  for (const e of state.explosions) e.t += dt;
  state.explosions = state.explosions.filter((e) => e.t < 0.5);
  for (const t of state.texts) t.age += dt;
  state.texts = state.texts.filter((t) => t.age < 1.4);

  switch (state.phase) {
    case 'aiming':
      if (state.tanks[state.current].isAI) updateComputer(dt);
      checkTurnTimer();
      showTimer();
      break;

    case 'flying':
      // Move every shell in the air; when they've all landed and the
      // explosions have finished, let the tanks settle
      state.accumulator += dt;
      while (state.accumulator >= STEP && state.shells.length) {
        state.accumulator -= STEP;
        state.stepCount++;
        for (const s of [...state.shells]) {
          const hit = stepShell(s, state.wind);
          if (s.justBounced) {
            s.justBounced = false;
            playThump(200, 90, 0.12, 0.3);
          }
          if (state.stepCount % 3 === 0) state.trails[state.current].push({ x: s.x, y: s.y });
          if (hit) {
            state.shells.splice(state.shells.indexOf(s), 1);
            handleImpact(s, hit);
          }
        }
      }
      if (!state.shells.length && !state.explosions.length) state.phase = 'settling';
      break;

    case 'settling': {
      // Tanks fall down into craters, and a long fall hurts
      let moving = false;
      for (const t of state.tanks) {
        const g = groundUnder(t.x);
        if (t.y < g - 0.5) {
          if (t.fallFrom == null) t.fallFrom = t.y;
          t.y = Math.min(g, t.y + 220 * dt);
          moving = true;
        } else if (isBuried(t)) {
          t.fallFrom = null; // stuck under the dirt until it's dug out
        } else {
          t.y = g;
          if (t.fallFrom != null) {
            landFromFall(t, g - t.fallFrom);
            t.fallFrom = null;
          }
        }
      }
      if (!moving) afterShot();
      break;
    }

    case 'driving': {
      const d = state.drive;
      const tank = state.tanks[state.current];
      d.t = Math.min(1, d.t + dt / DRIVE_TIME);
      tank.x = d.from + (d.to - d.from) * d.t;
      tank.y = groundUnder(tank.x);
      if (d.t >= 1) {
        tank.x = d.to;
        state.drive = null;
        state.phase = 'settling'; // then the turn passes, just like after a shot
      }
      break;
    }

    case 'waiting':
      state.waitTimer -= dt;
      if (state.waitTimer <= 0) {
        const then = state.afterWait;
        state.afterWait = null;
        then();
      }
      break;
  }
}

// Damage from falling when the ground is blown out from under a tank
function fallDamage(drop) {
  if (drop <= FALL_SAFE) return 0;
  return Math.min(MAX_FALL_DAMAGE, Math.round((drop - FALL_SAFE) * FALL_DAMAGE_PER_PX));
}

function landFromFall(t, drop) {
  const dmg = fallDamage(drop);
  if (dmg <= 0 || t.health <= 0) return;
  t.health = Math.max(0, t.health - dmg);
  addText(t.x, t.y - 40, '-' + dmg + ' fall', '#ffb74d');
  playThump(120, 50, 0.25, 0.5);
}

// =============================================================
//  DRIVING (instead of firing, move one tank length)
// =============================================================
function tryDrive(dir) {
  const t = state.tanks[state.current];
  const to = clamp(t.x + dir * DRIVE_DISTANCE, 16, W - 16);
  const other = state.tanks[1 - state.current];
  let problem = null;
  if (Math.abs(to - t.x) < 5) problem = "Can't go further!";
  else if (Math.abs(to - other.x) < 30) problem = 'Too close!';
  else if (groundUnder(t.x) - groundUnder(to) > MAX_CLIMB) problem = 'Too steep!';
  if (problem) {
    addText(t.x, t.y - 40, problem, '#ffffff');
    return;
  }
  startDrive(to);
}

function startDrive(to) {
  const t = state.tanks[state.current];
  state.drive = { from: t.x, to, t: 0 };
  t.timeouts = 0;
  state.phase = 'driving';
  if (state.mode === 'online' && !t.isRemote) send('move', { to });
  playThump(70, 55, DRIVE_TIME, 0.25); // engine rumble
  updateControls();
}

function addText(x, y, text, color) {
  state.texts.push({ x, y, text, color, age: 0 });
}

// =============================================================
//  DRAWING
// =============================================================
function draw() {
  // Sky
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#1b2a4a');
  sky.addColorStop(0.6, '#4a6fa5');
  sky.addColorStop(1, '#f2b880');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  state.tanks.forEach((t, i) => drawTank(t, i));
  drawTerrain(); // drawn after the tanks, so dirt can cover a buried tank
  drawTrails();
  state.tanks.forEach((t) => drawFlames(t));
  state.tanks.forEach((t, i) => drawTurnArrow(t, i));
  drawShells();
  drawExplosions();
  drawParticles();
  drawTexts();
  if (state.tanks.length) drawHud();
}

function drawTerrain() {
  const t = state.terrain;
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x < W; x++) ctx.lineTo(x, t[x]);
  ctx.lineTo(W, H);
  ctx.closePath();
  const dirt = ctx.createLinearGradient(0, H * 0.3, 0, H);
  dirt.addColorStop(0, '#7a5a35');
  dirt.addColorStop(1, '#3e2b19');
  ctx.fillStyle = dirt;
  ctx.fill();

  // Grass along the top
  ctx.beginPath();
  for (let x = 0; x < W; x++) {
    if (x === 0) ctx.moveTo(x, t[x]);
    else ctx.lineTo(x, t[x]);
  }
  ctx.strokeStyle = '#5c9e3a';
  ctx.lineWidth = 4;
  ctx.stroke();
}

function drawTrails() {
  state.trails.forEach((trail, i) => {
    ctx.fillStyle = COLORS[i];
    ctx.globalAlpha = 0.45;
    for (const p of trail) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  ctx.globalAlpha = 1;
}

function drawTank(t, i) {
  if (t.health <= 0) {
    // A wrecked tank: dark and smoking
    ctx.fillStyle = '#2b2b2b';
    ctx.fillRect(t.x - 12, t.y - 7, 24, 7);
    ctx.fillStyle = 'rgba(80,80,80,0.6)';
    for (let k = 0; k < 3; k++) {
      const s = (state.time * 0.8 + k / 3) % 1;
      ctx.beginPath();
      ctx.arc(t.x + Math.sin(s * 6 + k) * 4, t.y - 10 - s * 40, 4 + s * 8, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  // Barrel
  const tip = barrelTip(t);
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(t.x, t.y - 12);
  ctx.lineTo(tip.x, tip.y);
  ctx.stroke();

  // Dome
  ctx.fillStyle = t.color;
  ctx.beginPath();
  ctx.arc(t.x, t.y - 10, 7, Math.PI, 0);
  ctx.fill();

  // Body
  ctx.fillRect(t.x - 12, t.y - 11, 24, 6);

  // Tracks
  ctx.fillStyle = '#2b2b2b';
  ctx.beginPath();
  ctx.roundRect(t.x - 14, t.y - 6, 28, 7, 3);
  ctx.fill();

}

// Bouncing arrow over whoever's turn it is (above the dirt, even if buried)
function drawTurnArrow(t, i) {
  if (state.phase !== 'aiming' || i !== state.current || t.health <= 0) return;
  const top = Math.min(t.y, state.terrain[clamp(Math.round(t.x), 0, W - 1)]);
  const bob = Math.sin(state.time * 5) * 4;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(t.x, top - 34 + bob);
  ctx.lineTo(t.x - 7, top - 44 + bob);
  ctx.lineTo(t.x + 7, top - 44 + bob);
  ctx.closePath();
  ctx.fill();
}

// Flickering flames and smoke on a burning tank
function drawFlames(t) {
  if (!t.burns.length || t.health <= 0) return;
  const time = state.time;
  for (let k = 0; k < 4; k++) {
    const fx = t.x - 10 + k * 7;
    const flick = Math.sin(time * 14 + k * 1.7) * 3 + Math.sin(time * 23 + k) * 2;
    const h = 14 + flick + (k % 2) * 4;
    const base = t.y - 10;
    const g = ctx.createLinearGradient(fx, base, fx, base - h);
    g.addColorStop(0, 'rgba(255,80,0,0.95)');
    g.addColorStop(0.6, 'rgba(255,170,0,0.85)');
    g.addColorStop(1, 'rgba(255,240,120,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(fx - 4, base);
    ctx.quadraticCurveTo(fx - 4, base - h * 0.6, fx + Math.sin(time * 9 + k) * 2, base - h);
    ctx.quadraticCurveTo(fx + 4, base - h * 0.6, fx + 4, base);
    ctx.closePath();
    ctx.fill();
  }
  // A puff of smoke now and then
  if (Math.random() < 0.15) {
    state.particles.push({ x: t.x + rand(-8, 8), y: t.y - 24, vx: rand(-10, 10), vy: rand(-40, -25), age: 0, life: 1.2, color: 'rgba(60,60,60,0.5)', size: rand(3, 6), smoke: true });
  }
}

function drawShells() {
  for (const s of state.shells) {
    const w = WEAPONS[s.weapon] || WEAPONS.shell;
    if (s.y < 0) {
      // Above the screen: show a little marker at the top edge
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(s.x, 4);
      ctx.lineTo(s.x - 6, 14);
      ctx.lineTo(s.x + 6, 14);
      ctx.closePath();
      ctx.fill();
      continue;
    }
    ctx.fillStyle = w.id === 'dirt' ? '#6d4c2f' : w.id === 'bouncer' ? '#2f6db5' : w.id === 'fire' ? '#ff5722' : '#111';
    ctx.beginPath();
    ctx.arc(s.x, s.y, w.size, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawExplosions() {
  for (const e of state.explosions) {
    const k = e.t / 0.5;
    const r = e.r * (0.4 + k * 0.9);
    const g = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, r);
    if (e.dirt) {
      g.addColorStop(0, `rgba(150,110,70,${0.9 * (1 - k)})`);
      g.addColorStop(1, 'rgba(110,76,47,0)');
    } else {
      g.addColorStop(0, `rgba(255,255,220,${1 - k})`);
      g.addColorStop(0.4, `rgba(255,170,0,${0.9 * (1 - k)})`);
      g.addColorStop(1, 'rgba(200,40,0,0)');
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(e.x, e.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawParticles() {
  for (const p of state.particles) {
    ctx.globalAlpha = 1 - p.age / p.life;
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x, p.y, p.size, p.size);
  }
  ctx.globalAlpha = 1;
}

function drawTexts() {
  ctx.textAlign = 'center';
  ctx.font = 'bold 20px Segoe UI, Arial';
  for (const t of state.texts) {
    ctx.globalAlpha = 1 - t.age / 1.4;
    ctx.fillStyle = '#000';
    ctx.fillText(t.text, t.x + 1, t.y - t.age * 30 + 1);
    ctx.fillStyle = t.color;
    ctx.fillText(t.text, t.x, t.y - t.age * 30);
  }
  ctx.globalAlpha = 1;
}

function drawHud() {
  // Health bars in the top corners
  state.tanks.forEach((t, i) => {
    const w = 200;
    const x = i === 0 ? 16 : W - 16 - w;
    const y = 16;
    ctx.textAlign = i === 0 ? 'left' : 'right';
    ctx.font = 'bold 16px Segoe UI, Arial';
    ctx.fillStyle = t.color;
    const fireTag = t.burns.length && t.health > 0 ? `  🔥 -${burnPerTurn(t)} a turn` : '';
    ctx.fillText(t.name + fireTag, i === 0 ? x : x + w, y + 12);
    const pct = clamp(t.health / MAX_HEALTH, 0, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(x, y + 18, w, 16);
    ctx.fillStyle = pct > 0.5 ? '#66bb6a' : pct > 0.25 ? '#ffca28' : '#ef5350';
    ctx.fillRect(x, y + 18, w * pct, 16);
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 18.5, w - 1, 15);
    // Health as numbers, e.g. 64/100
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = 'bold 12px Segoe UI, Arial';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.7)';
    const hp = Math.ceil(Math.max(0, t.health)) + '/' + MAX_HEALTH;
    ctx.strokeText(hp, x + w / 2, y + 30);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(hp, x + w / 2, y + 30);
    ctx.restore();
    // The wind on this player's last shot
    ctx.font = '14px Segoe UI, Arial';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    const last = t.lastWind == null ? 'no shots yet' : windWords(t.lastWind);
    ctx.fillText('Last shot wind: ' + last, i === 0 ? x : x + w, y + 50);
  });

  // Wind in the top middle
  const cx = W / 2;
  ctx.textAlign = 'center';
  ctx.font = 'bold 15px Segoe UI, Arial';
  ctx.fillStyle = '#ffffff';
  const w = state.wind;
  ctx.fillText('Wind: ' + windWords(w), cx, 28);
  if (w !== 0) {
    const len = Math.abs(w) * 7;
    const dir = Math.sign(w);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - (dir * len) / 2, 42);
    ctx.lineTo(cx + (dir * len) / 2, 42);
    ctx.lineTo(cx + (dir * len) / 2 - dir * 6, 37);
    ctx.moveTo(cx + (dir * len) / 2, 42);
    ctx.lineTo(cx + (dir * len) / 2 - dir * 6, 47);
    ctx.stroke();
  }
}

// =============================================================
//  SOUND (made by the browser, no sound files needed)
// =============================================================
let audio = null;

function ensureAudio() {
  if (!audio) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) audio = new AC();
  }
  if (audio && audio.state === 'suspended') audio.resume();
}

function playNoise(duration, filterFreq, volume) {
  if (!audio || state.muted) return;
  const len = Math.floor(audio.sampleRate * duration);
  const buffer = audio.createBuffer(1, len, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = audio.createBufferSource();
  src.buffer = buffer;
  const filter = audio.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = filterFreq;
  const gain = audio.createGain();
  const now = audio.currentTime;
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  src.connect(filter).connect(gain).connect(audio.destination);
  src.start();
}

function playThump(fromHz, toHz, duration, volume) {
  if (!audio || state.muted) return;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  const now = audio.currentTime;
  osc.frequency.setValueAtTime(fromHz, now);
  osc.frequency.exponentialRampToValueAtTime(toHz, now + duration);
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  osc.connect(gain).connect(audio.destination);
  osc.start();
  osc.stop(now + duration);
}

function playFire(scale = 1) {
  playNoise(0.25 * scale, 1500 / scale, Math.min(0.6, 0.35 * scale));
  playThump(160 / scale, 50, 0.18 * scale, 0.5);
}

function playBoom(scale = 1) {
  playNoise(1.0 * scale, 600 / scale, Math.min(0.9, 0.7 * scale));
  playThump(90 / scale, 30, 0.6 * scale, Math.min(1, 0.8 * scale));
}

// =============================================================
//  BUTTONS AND KEYBOARD
// =============================================================
const menuEl = document.getElementById('menu');
const gameoverEl = document.getElementById('gameover');
const lobbyEl = document.getElementById('lobby');
const turnLabel = document.getElementById('turn-label');
const lastWindEl = document.getElementById('last-wind');
const timerEl = document.getElementById('turn-timer');

function showTimer() {
  const left = secondsLeft();
  if (left == null) {
    timerEl.textContent = '';
    return;
  }
  const t = state.tanks[state.current];
  const strikes = t.timeouts > 0 ? '  ⚠ last turn timed out' : '';
  timerEl.textContent = '⏱ ' + Math.ceil(left) + 's' + strikes;
  timerEl.classList.toggle('low', left <= 10);
}
const angleValue = document.getElementById('angle-value');
const powerValue = document.getElementById('power-value');
const muteBtn = document.getElementById('mute-btn');
const weaponBar = document.getElementById('weapon-bar');
WEAPON_ORDER.forEach((id) => {
  const w = WEAPONS[id];
  const b = document.createElement('button');
  b.className = 'wpn-btn';
  b.dataset.action = 'pick-' + id;
  b.dataset.weapon = id;
  b.title = w.name + ' (most damage: ' + WEAPON_DAMAGE_TEXT[id] + ')';
  b.innerHTML = '<svg viewBox="0 0 28 28" aria-hidden="true">' + WEAPON_ICONS[id] + '</svg>' +
    '<span class="wname">' + w.name + '</span>' +
    '<span class="wdmg">💥 ' + WEAPON_DAMAGE_TEXT[id] + '</span>' +
    '<span class="wammo"></span>';
  weaponBar.appendChild(b);
});
const weaponButtons = weaponBar.querySelectorAll('.wpn-btn');
const actionButtons = document.querySelectorAll('#controls [data-action]');

function show(el) { el.classList.remove('hidden'); }
function hide(el) { el.classList.add('hidden'); }

function hideAllOverlays() {
  hide(menuEl);
  hide(gameoverEl);
  hide(lobbyEl);
  hide(document.getElementById('levels'));
  hide(document.getElementById('scores'));
}

function humanCanAim() {
  const t = state.tanks[state.current];
  return state.phase === 'aiming' && !t.isAI && !t.isRemote;
}

function doAction(action, big) {
  if (!humanCanAim()) return;
  const t = state.tanks[state.current];
  const step = big ? 5 : 1;
  if (action === 'angle-left') t.angle = clamp(t.angle + step, 0, 180);
  if (action === 'angle-right') t.angle = clamp(t.angle - step, 0, 180);
  if (action === 'power-up') t.power = clamp(t.power + step, 5, 100);
  if (action === 'power-down') t.power = clamp(t.power - step, 5, 100);
  if (action === 'fire') fire();
  else if (action === 'weapon' || action.startsWith('pick-')) {
    if (action === 'weapon') nextWeapon(t);
    else {
      const id = action.slice(5);
      if (WEAPONS[id] && ammoLeft(t, id) > 0) t.weapon = id;
    }
    if (state.mode === 'online') sendAimSoon();
  }
  else if (action === 'drive-left') tryDrive(-1);
  else if (action === 'drive-right') tryDrive(1);
  else if (state.mode === 'online') sendAimSoon();
  updateControls();
}

// Wind as words: "calm", "3 →" or "5 ←"
function windWords(w) {
  return w === 0 ? 'calm' : `${Math.abs(w)} ${w > 0 ? '→' : '←'}`;
}

// Show angle as "45° →" or "30° ←" so it's easy to read
function angleText(a) {
  a = Math.round(a);
  if (a === 90) return '90° ↑';
  return a < 90 ? `${a}° →` : `${180 - a}° ←`;
}

function updateControls() {
  const t = state.tanks[state.current];
  if (!t) return;
  angleValue.textContent = angleText(t.angle);
  powerValue.textContent = Math.round(t.power);
  const left = ammoLeft(t, t.weapon);
  // (the weapon buttons are updated at the end, after enabling)

  let label;
  if (state.phase === 'gameover') label = 'Game over';
  else if (t.isAI) label = 'Computer is aiming…';
  else if (t.isRemote && state.phase === 'aiming') label = online.friendHere ? 'Friend is aiming…' : 'Waiting for your friend…';
  else if (state.phase === 'driving') label = 'Driving…';
  else if (state.phase !== 'aiming') label = 'Fire!';
  else label = t.name === 'You' ? 'Your turn' : `${t.name}'s turn`;
  if (state.phase === 'aiming' && state.terrain && isBuried(t)) label += ' (buried: FIRE digs out)';
  turnLabel.textContent = label;
  lastWindEl.textContent = t.lastWind == null
    ? 'Last shot wind: no shots yet'
    : 'Last shot wind: ' + windWords(t.lastWind) + '  (now: ' + windWords(state.wind) + ')';
  turnLabel.style.color = t.color;
  showTimer();

  const enabled = humanCanAim();
  actionButtons.forEach((b) => (b.disabled = !enabled));
  weaponButtons.forEach((b) => {
    const id = b.dataset.weapon;
    const n = ammoLeft(t, id);
    b.querySelector('.wammo').textContent = n === Infinity ? 'unlimited' : n + ' left';
    b.classList.toggle('picked', t.weapon === id);
    if (n <= 0) b.disabled = true;
  });
}

// Holding a button down keeps changing the value
actionButtons.forEach((btn) => {
  let holdTimer = null;
  let repeatTimer = null;
  const stop = () => {
    clearTimeout(holdTimer);
    clearInterval(repeatTimer);
  };
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    ensureAudio();
    const action = btn.dataset.action;
    doAction(action, false);
    if (action === 'fire' || action === 'weapon' || action.startsWith('drive') || action.startsWith('pick-')) return; // one press = one action
    holdTimer = setTimeout(() => {
      repeatTimer = setInterval(() => doAction(action, false), 45);
    }, 350);
  });
  btn.addEventListener('pointerup', stop);
  btn.addEventListener('pointerleave', stop);
  btn.addEventListener('pointercancel', stop);
});

document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return; // typing a game code
  const keys = {
    ArrowLeft: 'angle-left',
    ArrowRight: 'angle-right',
    ArrowUp: 'power-up',
    ArrowDown: 'power-down',
    ' ': 'fire',
    Enter: 'fire',
    a: 'drive-left',
    A: 'drive-left',
    d: 'drive-right',
    D: 'drive-right',
    w: 'weapon',
    W: 'weapon',
  };
  const action = keys[e.key];
  if (!action) return;
  e.preventDefault();
  if ((action === 'fire' || action === 'weapon' || action.startsWith('drive')) && e.repeat) return; // no repeats by holding a key
  ensureAudio();
  doAction(action, e.shiftKey);
});

// 1 Player: choose a level first (remembered for next time)
const levelsEl = document.getElementById('levels');
state.level = Number(localStorage.getItem('tankwars-level')) || 3;
document.getElementById('one-player-btn').addEventListener('click', () => {
  ensureAudio();
  hideAllOverlays();
  levelsEl.querySelectorAll('[data-level]').forEach((b) => b.classList.toggle('picked', Number(b.dataset.level) === state.level));
  show(levelsEl);
});
levelsEl.querySelectorAll('[data-level]').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.level = Number(btn.dataset.level);
    try { localStorage.setItem('tankwars-level', String(state.level)); } catch (e) {}
    newGame('1p');
  });
});
document.getElementById('levels-back').addEventListener('click', () => {
  hideAllOverlays();
  show(menuEl);
});

menuEl.querySelectorAll('[data-mode]').forEach((btn) => {
  btn.addEventListener('click', () => {
    ensureAudio();
    newGame(btn.dataset.mode);
  });
});
document.getElementById('again-btn').addEventListener('click', () => newGame(state.mode));

// Top Players screen: opened from the menu or the game over screen, and
// "Back" returns to whichever one it came from
let scoresCameFrom = menuEl;
document.querySelectorAll('.scores-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    scoresCameFrom = gameoverEl.classList.contains('hidden') ? menuEl : gameoverEl;
    showScoreboard();
  });
});
document.getElementById('scores-back').addEventListener('click', () => {
  hideAllOverlays();
  show(scoresCameFrom);
});
document.getElementById('tab-top5').addEventListener('click', () => showScoreTab('top5'));
document.getElementById('tab-all').addEventListener('click', () => showScoreTab('all'));

// Show who's playing on the start menu
const playingAsEl = document.getElementById('playing-as');
if (signedInPlayer()) {
  playingAsEl.textContent = 'Playing as ' + signedInPlayer() + ' · your results are saved (in 2 Players you are the left tank)';
} else {
  playingAsEl.textContent = 'Not signed in · results are not saved';
}
document.getElementById('menu-btn').addEventListener('click', () => {
  leaveOnline();
  hideAllOverlays();
  show(menuEl);
  state.phase = 'menu';
});
muteBtn.addEventListener('click', () => {
  state.muted = !state.muted;
  muteBtn.textContent = state.muted ? '🔇' : '🔊';
});

// =============================================================
//  ONLINE PLAY (two computers)
// =============================================================
// Both computers join the same Supabase "channel", named after a
// 4-letter game code. Each computer sends its moves to the other:
//   start - the battlefield (hills, tanks, wind) for a new game
//   aim   - barrel and power, so your friend can watch you aim
//   fire  - the exact shot, so both screens show the same shell
//   sync  - after a shot lands, the shooter sends how things ended
//           up, so both screens always agree
// Supabase is the same free service Solitaire uses for its leaderboard.
const SUPABASE_URL = 'https://bdfflithcyzwbtuhtwsn.supabase.co';
const SUPABASE_KEY = 'sb_publishable_AJJXYJV2yvSGIkq5WBqL6A_XkYGk4pB';

const online = {
  channel: null,
  code: '',
  me: 0,              // 0 = host (left tank), 1 = guest (right tank)
  started: false,
  friendHere: false,
  pendingSync: null,  // a "sync" that arrived before our own shell landed
  helloTimer: null,
};
let supa = null;
let aimTimer = null;

const lobbyChoose = document.getElementById('lobby-choose');
const lobbyCode = document.getElementById('lobby-code');
const lobbyMsgEl = document.getElementById('lobby-msg');
const codeInput = document.getElementById('code-input');

function lobbyMsg(text) { lobbyMsgEl.textContent = text; }

// ---------- Chat ----------
const chatEl = document.getElementById('chat');
const chatLog = document.getElementById('chat-log');
const chatInput = document.getElementById('chat-input');

function addChat(who, text, color) {
  const row = document.createElement('div');
  row.className = 'msg';
  const name = document.createElement('b');
  name.textContent = who + ': ';
  name.style.color = color;
  const words = document.createElement('span');
  words.textContent = text; // shown as plain text, never as code
  row.append(name, words);
  chatLog.append(row);
  while (chatLog.children.length > 60) chatLog.firstChild.remove();
  chatLog.scrollTop = chatLog.scrollHeight;
}

function showChat() { show(chatEl); }

document.getElementById('chat-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = chatInput.value.trim().slice(0, 200);
  if (!text || !online.channel) return;
  send('chat', { text });
  addChat('You', text, COLORS[online.me]);
  restartTurnClock();
  chatInput.value = '';
});

function makeCode() {
  const letters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no look-alikes like O/0 or I/1
  let code = '';
  for (let i = 0; i < 4; i++) code += letters[randInt(0, letters.length - 1)];
  return code;
}

function send(type, data) {
  if (online.channel) online.channel.send({ type: 'broadcast', event: type, payload: data || {} });
}

function sendAimSoon() {
  if (aimTimer) return;
  aimTimer = setTimeout(() => {
    aimTimer = null;
    const t = state.tanks[state.current];
    if (t && !t.isRemote) send('aim', { angle: t.angle, power: t.power, weapon: t.weapon });
  }, 100);
}

// Everything the other computer needs to draw the same battle
function snapshot() {
  return {
    terrain: Array.from(state.terrain, (v) => Math.round(v * 10) / 10),
    tanks: state.tanks.map((t) => ({
      x: t.x, y: t.y, health: t.health, angle: t.angle, power: t.power, weapon: t.weapon, ammo: { ...t.ammo }, lastWind: t.lastWind, timeouts: t.timeouts, forfeited: t.forfeited, burns: t.burns.map((b) => ({ ...b })),
    })),
    wind: state.wind,
    current: state.current,
  };
}

function applySnapshot(p) {
  state.terrain.set(p.terrain);
  p.tanks.forEach((d, i) => Object.assign(state.tanks[i], d));
  state.wind = p.wind;
  state.current = p.current;
}

function openLobby() {
  leaveOnline();
  hideAllOverlays();
  show(lobbyEl);
  lobbyChoose.classList.remove('hidden');
  hide(lobbyCode);
  lobbyMsg('Host a game and tell your friend the code, or type the code your friend gave you.');
}

function connect(code, role) {
  leaveOnline();
  if (!supa && window.supabase) supa = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  if (!supa) {
    lobbyMsg("Can't reach the online service. Check your internet connection and try again.");
    return;
  }
  online.code = code;
  online.me = role;
  online.started = false;
  online.friendHere = false;
  online.pendingSync = null;
  lobbyChoose.classList.add('hidden');

  const ch = supa.channel('tankwars-' + code, {
    config: {
      broadcast: { self: false },
      presence: { key: role === 0 ? 'host' : 'guest' },
    },
  });
  online.channel = ch;

  ch.on('broadcast', { event: 'hello' }, () => {
    if (online.me !== 0) return;
    if (online.started) send('start', snapshot()); // friend reloaded: send the game in progress
    else newGame('online');
  })
    .on('broadcast', { event: 'start' }, ({ payload }) => receiveStart(payload))
    .on('broadcast', { event: 'aim' }, ({ payload }) => receiveAim(payload))
    .on('broadcast', { event: 'fire' }, ({ payload }) => receiveFire(payload))
    .on('broadcast', { event: 'move' }, ({ payload }) => {
      const t = state.tanks[state.current];
      if (state.mode !== 'online' || state.phase !== 'aiming' || !t || !t.isRemote) return;
      if (typeof payload.to !== 'number') return;
      startDrive(clamp(payload.to, 16, W - 16));
    })
    .on('broadcast', { event: 'sync' }, ({ payload }) => receiveSync(payload))
    .on('broadcast', { event: 'chat' }, ({ payload }) => {
      if (!payload || typeof payload.text !== 'string' || !payload.text.trim()) return;
      showChat();
      addChat('Friend', payload.text.slice(0, 200), COLORS[1 - online.me]);
      restartTurnClock();
      playThump(900, 700, 0.12, 0.15); // little "ding" for a new message
    })
    .on('presence', { event: 'sync' }, () => {
      online.friendHere = Object.keys(ch.presenceState()).length > 1;
      updateControls();
    })
    .subscribe((status) => {
      if (ch !== online.channel) return;
      if (status === 'SUBSCRIBED') {
        ch.track({ role });
        if (role === 0) {
          lobbyCode.textContent = code;
          show(lobbyCode);
          lobbyMsg('Tell your friend this code. The game starts as soon as they join.');
        } else {
          lobbyMsg('Looking for game ' + code + '… Make sure your friend has hosted it.');
          send('hello');
          online.helloTimer = setInterval(() => {
            if (online.started) clearInterval(online.helloTimer);
            else send('hello');
          }, 2000);
        }
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        lobbyMsg('Connection trouble. Check your internet connection, then press Back and try again.');
      }
    });
}

function leaveOnline() {
  clearInterval(online.helloTimer);
  online.helloTimer = null;
  if (online.channel && supa) supa.removeChannel(online.channel);
  online.channel = null;
  online.started = false;
  hide(chatEl);
  chatLog.textContent = '';
  online.friendHere = false;
  online.pendingSync = null;
}

function receiveStart(p) {
  if (!online.channel) return;
  clearInterval(online.helloTimer);
  state.mode = 'online';
  online.started = true;
  makeTanks(p.tanks[0].x, p.tanks[1].x);
  applySnapshot(p);
  resetEffects();
  hideAllOverlays();
  showChat();
  if (state.tanks.some((t) => t.health <= 0)) showGameOver();
  else startTurn();
}

function receiveAim(p) {
  const t = state.tanks[state.current];
  if (state.mode !== 'online' || state.phase !== 'aiming' || !t || !t.isRemote) return;
  t.angle = p.angle;
  t.power = p.power;
  if (WEAPONS[p.weapon]) t.weapon = p.weapon;
  updateControls();
}

function receiveFire(p) {
  const t = state.tanks[state.current];
  if (state.mode !== 'online' || state.phase !== 'aiming' || !t || !t.isRemote) return;
  t.angle = p.angle;
  t.power = p.power;
  if (WEAPONS[p.weapon]) t.weapon = p.weapon;
  fire();
}

function receiveSync(p) {
  if (state.mode !== 'online' || state.phase === 'gameover') return;
  // Our copy of the shell is still flying: use the result once it lands
  if (['flying', 'settling', 'waiting', 'driving'].includes(state.phase)) online.pendingSync = p;
  else applySync(p);
}

function applySync(p) {
  // Did my friend run out of time? Show it here too
  const timedOut = p.tanks.findIndex((d, i) => d.timeouts > state.tanks[i].timeouts);
  // Did a tank burn as the turn passed?
  const burned = Array.isArray(p.burned) ? p.burned : [0, 0];
  applySnapshot(p);
  if (timedOut >= 0) showTimeUp(timedOut);
  burned.forEach((dmg, i) => { if (dmg > 0) showBurn(i, dmg); });
  if (state.tanks.some((t) => t.health <= 0)) wait(1.0, showGameOver);
  else startTurn();
}

// Called when a shot has finished landing in an online game
function onlineAfterShot(iDecide = !state.tanks[state.current].isRemote) {
  if (iDecide) {
    // My shot: I decide what happens next and tell my friend
    let over = state.tanks.some((t) => t.health <= 0);
    if (!over) {
      state.current = 1 - state.current;
      state.wind = clamp(state.wind + randInt(-3, 3), -MAX_WIND, MAX_WIND);
      state.burnedNow = [0, 0];
      burnTick(state.current);
      over = state.tanks.some((t) => t.health <= 0);
    }
    const snap = snapshot();
    snap.burned = state.burnedNow || [0, 0];
    state.burnedNow = null;
    applySnapshot(snap); // use the exact same numbers we sent, so both screens match
    send('sync', snap);
    if (over) wait(1.0, showGameOver);
    else startTurn();
  } else if (online.pendingSync) {
    const p = online.pendingSync;
    online.pendingSync = null;
    applySync(p);
  } else {
    state.phase = 'syncing'; // wait for my friend's computer to send the result
    updateControls();
  }
}

document.getElementById('online-btn').addEventListener('click', () => {
  ensureAudio();
  openLobby();
});
document.getElementById('host-btn').addEventListener('click', () => connect(makeCode(), 0));
function joinFromInput() {
  const code = codeInput.value.trim().toUpperCase();
  if (code.length !== 4) {
    lobbyMsg('Game codes are 4 letters or numbers.');
    return;
  }
  connect(code, 1);
}
document.getElementById('join-btn').addEventListener('click', joinFromInput);
codeInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') joinFromInput();
});
document.getElementById('lobby-back').addEventListener('click', () => {
  leaveOnline();
  hideAllOverlays();
  show(menuEl);
  state.phase = 'menu';
});

// =============================================================
//  START!
// =============================================================
makeTerrain(); // pretty hills behind the start menu
updateControls();
actionButtons.forEach((b) => (b.disabled = true));

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
