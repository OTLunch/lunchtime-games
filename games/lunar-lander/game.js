const canvas = document.getElementById('gameCanvas');

// Is this a phone or tablet (a touch screen)? If so, show the touch buttons
// and say "Tap" instead of "Press SPACE".
const IS_TOUCH = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
if (IS_TOUCH) document.body.classList.add('touch');
const START_HINT = IS_TOUCH ? 'Tap the screen to start' : 'Press SPACE to start';
const AGAIN_HINT = IS_TOUCH ? 'Tap the screen to play again' : 'Press SPACE to play again';
const ctx = canvas.getContext('2d');

// ---------------------------------------------------------------
// Settings
// ---------------------------------------------------------------
const START_ALTITUDE = 5000;    // feet
const START_Y = 50;             // where the lander's top starts on the full view (pixels from top)
const LANDER_WIDTH = 30;        // pixels (the lander is always drawn the same size)
const LANDER_HEIGHT = 40;       // pixels
const SAFE_LANDING_SPEED = 5;   // ft/s; faster than this, sideways OR down, is a crash
const MAX_START_SPEED = 328;    // ft/s (100 meters per second); starting speed is always below this
const MIN_START_SPEED = 50;     // ft/s
const MOUNTAIN_MAX = 1400;      // ft; tallest possible peak
const LEG_SPREAD = 10;          // feet from the rocket centre to each foot

// Zoom levels: how many feet tall the screen shows as you get lower.
// The camera switches to a closer level once your altitude drops below
// ZOOM_SWITCH of that level's height.
const ZOOM_LEVELS = [2500, 800, 250, 80];
const ZOOM_SWITCH = 0.6;

// Landing pads: where they sit (fraction of the way across the world)
// and how wide they are in feet
const PAD_LAYOUT = [
    { at: 0.20, width: 300 },
    { at: 0.56, width: 200 },
    { at: 0.85, width: 250 },
];

// ---------------------------------------------------------------
// Screen size and the "world" (all set by resizeCanvas)
// ---------------------------------------------------------------
let groundY = 0;          // pixel row where the ground is drawn
let fullViewScale = 1;    // pixels per foot when fully zoomed out
let worldWidth = 1;       // how many feet wide the whole moonscape is
let landingZones = [];    // pads in feet: { x: left edge, width }

function resizeCanvas() {
    const headerHeight = document.querySelector('header').offsetHeight;
    const touchHeight = IS_TOUCH ? document.getElementById('touch-controls').offsetHeight + 8 : 0;
    const margin = window.innerWidth < 600 ? 12 : 28;
    canvas.width = window.innerWidth - margin;
    canvas.height = window.innerHeight - headerHeight - touchHeight - margin;
    groundY = canvas.height - 20;

    // Fully zoomed out, the lander's feet at the starting altitude sit just below the top
    const startBottom = START_Y + LANDER_HEIGHT;
    fullViewScale = (groundY - startBottom) / START_ALTITUDE;
    worldWidth = canvas.width / fullViewScale;

    landingZones = PAD_LAYOUT.map(p => ({ x: p.at * worldWidth - p.width / 2, width: p.width }));
}
resizeCanvas();
window.addEventListener('resize', () => { resizeCanvas(); makeStars(); makeTerrain(); });

// ---------------------------------------------------------------
// Mountains: a new random range every game.
// The ground height is stored at evenly spaced points; between points
// it is a straight line. Landing pads are always flat and at height 0.
// ---------------------------------------------------------------
let terrain = { spacing: 1, heights: [0] };

function makeTerrain() {
    const segments = 64;
    const heights = new Array(segments + 1).fill(0);

    // "Midpoint displacement": start with the two ends, then keep adding
    // a random bump halfway between points, smaller each round. This makes
    // natural-looking jagged peaks.
    // Both ends get the same height so the mountains join up seamlessly
    // where the world wraps around
    heights[0] = Math.random();
    heights[segments] = heights[0];
    let bump = 1;
    for (let step = segments; step > 1; step /= 2) {
        for (let i = 0; i < segments; i += step) {
            const mid = i + step / 2;
            heights[mid] = (heights[i] + heights[i + step]) / 2 + (Math.random() - 0.5) * bump;
        }
        bump *= 0.55;
    }

    // Stretch the result to run from 0 up to the tallest peak
    const low = Math.min(...heights), high = Math.max(...heights);
    const peak = MOUNTAIN_MAX * (0.6 + Math.random() * 0.4);
    const spacing = worldWidth / segments;
    for (let i = 0; i <= segments; i++) {
        heights[i] = ((heights[i] - low) / (high - low || 1)) * peak;
    }

    // Flatten the ground at each landing pad (plus a little room either side)
    landingZones.forEach(z => {
        for (let i = 0; i <= segments; i++) {
            const x = i * spacing;
            if (x >= z.x - spacing && x <= z.x + z.width + spacing) heights[i] = 0;
        }
    });

    terrain = { spacing, heights };
}

// Height of the ground (in feet) at a spot across the world
function groundHeightAt(x) {
    x = wrapX(x);
    if (landingZones.some(z => x >= z.x && x <= z.x + z.width)) return 0;
    const pos = Math.min(Math.max(x / terrain.spacing, 0), terrain.heights.length - 1);
    const i = Math.min(Math.floor(pos), terrain.heights.length - 2);
    const t = pos - i;
    return terrain.heights[i] * (1 - t) + terrain.heights[i + 1] * t;
}

// Highest ground under either foot or the middle of the rocket
function groundUnderLander() {
    const x = game.lander.x;
    return Math.max(groundHeightAt(x - LEG_SPREAD), groundHeightAt(x), groundHeightAt(x + LEG_SPREAD));
}

// ---------------------------------------------------------------
// Game state
// ---------------------------------------------------------------
const game = {
    running: false,
    landed: false,
    crashed: false,

    // Lander position and speed, all in feet and feet per second
    lander: {
        x: worldWidth / 2,         // feet from the left edge of the world
        altitude: START_ALTITUDE,  // feet above the ground (to the lander's feet)
        rotation: 0,               // degrees; 0 = pointing straight up
        velocityX: 0,              // ft/s; positive = moving right
        velocityY: 0,              // ft/s; positive = falling
    },

    // Physics
    fuel: 1000,
    maxFuel: 1000,
    gravity: 5.31,       // ft/s per second (pulls down) — real Moon gravity
    thrustPower: 16,     // ft/s per second (pushes the way the lander points), about 3x gravity
    rotationSpeed: 30,   // degrees per second while holding an arrow

    // Camera: current zoom (pixels per foot), eased smoothly toward the target
    scale: fullViewScale,

    keys: { left: false, right: false, thrust: false },

    // Message drawn in the middle of the screen
    message: { title: 'LUNAR LANDER', detail: START_HINT, color: '#00ff00' },
};

// ---------------------------------------------------------------
// Camera: turns feet into screen pixels
// ---------------------------------------------------------------

// How zoomed in the camera wants to be at this altitude
function targetScale() {
    let viewHeight = null;
    for (const level of ZOOM_LEVELS) {
        if (game.lander.altitude < level * ZOOM_SWITCH) viewHeight = level;
    }
    if (viewHeight === null) return fullViewScale;
    return Math.max(fullViewScale, groundY / viewHeight);
}

// Feet from the left of the world that sits in the middle of the screen
// The camera always keeps the rocket in the middle, side to side
function cameraCenterX() {
    return game.lander.x;
}

// The world wraps around: fly off one side and you come back on the other.
// wrapX keeps any position inside the world (0 up to worldWidth).
function wrapX(feetX) {
    return ((feetX % worldWidth) + worldWidth) % worldWidth;
}

// Distance from the camera to a spot, going the short way around the world
function wrappedOffset(feetX) {
    return wrapX(feetX - cameraCenterX() + worldWidth / 2) - worldWidth / 2;
}

function toScreenX(feetX) {
    return canvas.width / 2 + wrappedOffset(feetX) * game.scale;
}

function toScreenY(altitude) {
    return groundY - altitude * game.scale;
}

function updateCamera(dt) {
    // Ease toward the target zoom so the change is smooth, not a jump
    const target = targetScale();
    game.scale += (target - game.scale) * Math.min(1, dt * 3);
}

// ---------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------
// Random starfield: a new pattern every game (and when the window resizes)
let stars = [];

function makeStars() {
    stars = [];
    const count = Math.round((canvas.width * groundY) / 2500); // more stars on bigger screens
    for (let i = 0; i < count; i++) {
        const big = Math.random() < 0.08;           // a few brighter, bigger stars
        stars.push({
            x: Math.random() * canvas.width,
            y: Math.random() * (groundY - 10),
            size: big ? 2 : 1,
            brightness: big ? 1 : 0.3 + Math.random() * 0.6,
            twinkle: Math.random() < 0.3 ? Math.random() * Math.PI * 2 : null, // some twinkle
            tint: Math.random() < 0.15 ? (Math.random() < 0.5 ? "#aaccff" : "#ffe9b0") : "#ffffff",
        });
    }
}

function drawStars(time) {
    stars.forEach(star => {
        let alpha = star.brightness;
        if (star.twinkle !== null) {
            alpha *= 0.6 + 0.4 * Math.sin(time / 600 + star.twinkle);
        }
        ctx.globalAlpha = alpha;
        ctx.fillStyle = star.tint;
        ctx.fillRect(star.x, star.y, star.size, star.size);
    });
    ctx.globalAlpha = 1;
}

// The rocket is drawn around its centre. With LANDER_HEIGHT = 40,
// the nose is at y = -20 and the landing-leg feet are at y = +20.
function drawRocket() {
    const bottom = LANDER_HEIGHT / 2;

    // Landing legs (behind the body)
    ctx.strokeStyle = "#9aa3ad";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-5, 6);  ctx.lineTo(-13, bottom);
    ctx.moveTo(5, 6);   ctx.lineTo(13, bottom);
    ctx.moveTo(-16, bottom); ctx.lineTo(-10, bottom); // foot pads
    ctx.moveTo(10, bottom);  ctx.lineTo(16, bottom);
    ctx.stroke();

    // Fins
    ctx.fillStyle = "#d93a3a";
    ctx.beginPath();
    ctx.moveTo(-7, 0); ctx.lineTo(-13, 11); ctx.lineTo(-7, 9);
    ctx.closePath();
    ctx.moveTo(7, 0);  ctx.lineTo(13, 11);  ctx.lineTo(7, 9);
    ctx.closePath();
    ctx.fill();

    // Engine nozzle
    ctx.fillStyle = "#5c636b";
    ctx.beginPath();
    ctx.moveTo(-4, 11); ctx.lineTo(4, 11); ctx.lineTo(6, 15); ctx.lineTo(-6, 15);
    ctx.closePath();
    ctx.fill();

    // Body (shiny silver)
    const shine = ctx.createLinearGradient(-7, 0, 7, 0);
    shine.addColorStop(0, "#8f98a3");
    shine.addColorStop(0.4, "#f2f5f8");
    shine.addColorStop(1, "#a3acb6");
    ctx.fillStyle = shine;
    ctx.fillRect(-7, -8, 14, 19);

    // Nose cone
    ctx.fillStyle = "#d93a3a";
    ctx.beginPath();
    ctx.moveTo(-7, -8);
    ctx.quadraticCurveTo(-6, -17, 0, -20);
    ctx.quadraticCurveTo(6, -17, 7, -8);
    ctx.closePath();
    ctx.fill();

    // Red stripe near the bottom of the body
    ctx.fillStyle = "#d93a3a";
    ctx.fillRect(-7, 7, 14, 2);

    // Round window
    ctx.fillStyle = "#4fc3f7";
    ctx.strokeStyle = "#5c636b";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, -2, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
}

function drawLander() {
    const { x, altitude, rotation } = game.lander;
    const sx = toScreenX(x);
    const sy = toScreenY(altitude) - LANDER_HEIGHT / 2; // centre of the rocket

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate((rotation * Math.PI) / 180);

    // Thrust flame (drawn first so it sits behind the nozzle)
    if (game.running && game.keys.thrust && game.fuel > 0) {
        const flicker = Math.random() * 12;
        ctx.fillStyle = "#ff6600";
        ctx.beginPath();
        ctx.moveTo(-5, 15); ctx.lineTo(5, 15); ctx.lineTo(0, 15 + 18 + flicker);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#ffd54f";
        ctx.beginPath();
        ctx.moveTo(-2.5, 15); ctx.lineTo(2.5, 15); ctx.lineTo(0, 15 + 9 + flicker / 2);
        ctx.closePath();
        ctx.fill();
    }

    drawRocket();
    ctx.restore();
}

// Pick a tidy spacing (in feet) for the ground markers at this zoom
function markerSpacing() {
    const viewWidth = canvas.width / game.scale;
    const choices = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000];
    return choices.find(c => viewWidth / c <= 12) || 5000;
}

function drawGround() {
    // Flat strip below the lowest ground level
    ctx.fillStyle = '#2b2f36';
    ctx.fillRect(0, groundY, canvas.width, canvas.height - groundY);

    // Mountains: trace the ground across the screen, a few pixels at a time
    ctx.beginPath();
    ctx.moveTo(0, canvas.height);
    for (let sx = 0; sx <= canvas.width + 3; sx += 3) {
        const feetX = cameraCenterX() + (sx - canvas.width / 2) / game.scale;
        ctx.lineTo(sx, toScreenY(groundHeightAt(feetX)));
    }
    ctx.lineTo(canvas.width, canvas.height);
    ctx.closePath();
    ctx.fillStyle = '#2b2f36';
    ctx.fill();
    ctx.strokeStyle = '#9aa3ad';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Ground markers, so you can see sideways drift when zoomed in
    const spacing = markerSpacing();
    const leftFeet = cameraCenterX() - canvas.width / game.scale / 2;
    ctx.strokeStyle = 'rgba(154, 163, 173, 0.35)';
    ctx.lineWidth = 1;
    for (let f = Math.floor(leftFeet / spacing) * spacing; ; f += spacing) {
        const sx = canvas.width / 2 + (f - cameraCenterX()) * game.scale;
        if (sx > canvas.width) break;
        ctx.beginPath();
        ctx.moveTo(sx, groundY);
        ctx.lineTo(sx, canvas.height);
        ctx.stroke();
    }

    // Landing pads (bright strips on the surface)
    // (each pad is also drawn one world-width to either side, so a pad
    // near the wrap-around seam is never cut in half)
    const worldPixels = worldWidth * game.scale;
    landingZones.forEach(zone => {
        const width = Math.max(4, zone.width * game.scale);
        for (const shift of [-worldPixels, 0, worldPixels]) {
            const left = toScreenX(zone.x) + shift;
            ctx.fillStyle = 'rgba(0, 255, 0, 0.5)';
            ctx.fillRect(left, groundY, width, 6);
            ctx.strokeStyle = '#00ff00';
            ctx.lineWidth = 2;
            ctx.strokeRect(left, groundY, width, 6);
        }
    });
}

// Small label showing how much the camera is showing
function drawZoomLabel() {
    const viewHeight = Math.round(groundY / game.scale);
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(0, 255, 0, 0.7)';
    ctx.font = '12px "Courier New", monospace';
    ctx.fillText(`View: ${viewHeight.toLocaleString()} ft tall`, 10, 18);
}

// Draw the message box in the middle of the screen
function drawMessage() {
    if (!game.message) return;
    const { title, detail, speeds, color } = game.message;
    const cx = canvas.width / 2;
    const cy = canvas.height / 3;
    // On a narrow screen (a phone) the box and its text shrink to fit
    const boxWidth = Math.min(560, canvas.width - 16);
    const s = Math.max(0.6, boxWidth / 560);          // text size factor
    const textWidth = boxWidth - 16;                   // squeeze long lines to fit
    const boxHeight = (speeds ? 160 : 130) * s;
    const top = cy - 60 * s;

    ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
    ctx.fillRect(cx - boxWidth / 2, top, boxWidth, boxHeight);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.strokeRect(cx - boxWidth / 2, top, boxWidth, boxHeight);

    ctx.textAlign = 'center';
    ctx.fillStyle = color;
    ctx.font = `bold ${32 * s}px "Courier New", monospace`;
    ctx.fillText(title, cx, cy - 10 * s, textWidth);
    ctx.font = `${18 * s}px "Courier New", monospace`;
    ctx.fillText(detail, cx, cy + 22 * s, textWidth);
    let nextLine = cy + 52 * s;
    if (speeds) {
        ctx.font = `${16 * s}px "Courier New", monospace`;
        ctx.fillText(speeds, cx, nextLine, textWidth);
        nextLine += 30 * s;
    }
    if (!game.running && (game.landed || game.crashed)) {
        ctx.font = `${14 * s}px "Courier New", monospace`;
        ctx.fillText(AGAIN_HINT, cx, nextLine, textWidth);
    }
}

function updateStats() {
    // Altitude = height above the ground directly below the rocket
    const altitude = Math.round(Math.max(0, game.lander.altitude - groundHeightAt(game.lander.x)));

    // Horizontal: arrow shows left/right drift. Vertical: arrow shows falling/rising.
    // Rounded to one decimal place (e.g. 4.6)
    const vx = Math.round(game.lander.velocityX * 10) / 10;
    const vy = Math.round(game.lander.velocityY * 10) / 10;
    const xArrow = vx > 0 ? '→ ' : vx < 0 ? '← ' : '';
    const yArrow = vy > 0 ? '↓ ' : vy < 0 ? '↑ ' : '';

    document.getElementById('altitude').textContent = altitude;
    document.getElementById('velocity-x').textContent = xArrow + Math.abs(vx).toFixed(1);
    document.getElementById('velocity-y').textContent = yArrow + Math.abs(vy).toFixed(1);

    // Colour each speed: green = safe to land, yellow = too fast,
    // red = much too fast (over 3 times the limit). Rising is always safe.
    const speedColor = speed => speed > SAFE_LANDING_SPEED * 3 ? '#ff4d4d'
        : speed > SAFE_LANDING_SPEED ? '#ffd100' : '#00ff00';
    document.getElementById('velocity-x').style.color = speedColor(Math.abs(vx));
    document.getElementById('velocity-y').style.color = speedColor(vy);
    document.getElementById('fuel').textContent = '∞';
}

// ---------------------------------------------------------------
// Physics. dt = seconds since the last frame (about 1/60).
// ---------------------------------------------------------------
function updatePhysics(dt) {
    if (!game.running) return;
    const lander = game.lander;

    // Rotation
    if (game.keys.left) lander.rotation -= game.rotationSpeed * dt;
    if (game.keys.right) lander.rotation += game.rotationSpeed * dt;

    // Thrust pushes in the direction the lander points
    if (game.keys.thrust) {
        const rad = (lander.rotation * Math.PI) / 180;
        lander.velocityX += Math.sin(rad) * game.thrustPower * dt;
        lander.velocityY -= Math.cos(rad) * game.thrustPower * dt;
    }

    // Gravity
    lander.velocityY += game.gravity * dt;

    // No air on the Moon, so nothing slows the lander down.
    // Speed only changes from gravity and your rockets.
    lander.x += lander.velocityX * dt;
    lander.altitude -= lander.velocityY * dt;

    // Wrap around the edges of the world
    lander.x = wrapX(lander.x);

    // Touched the ground?
    if (lander.altitude <= groundUnderLander()) {
        checkLanding();
    }

    updateStats();
}

function checkLanding() {
    const lander = game.lander;

    // Final speeds at touchdown
    const down = lander.velocityY;
    const sideways = lander.velocityX;
    const downText = down.toFixed(1);
    const sideText = Math.abs(sideways).toFixed(1);
    const sideArrow = sideways > 0.05 ? ' →' : sideways < -0.05 ? ' ←' : '';
    const speeds = `Horizontal: ${sideText} ft/s${sideArrow}   Vertical: ${downText} ft/s ↓`;

    // Is the rocket over a landing pad (and not clipping a mountain)?
    const onPad = landingZones.some(z => lander.x >= z.x && lander.x <= z.x + z.width)
        && groundUnderLander() === 0;
    const tooFastDown = down > SAFE_LANDING_SPEED;
    const tooFastSideways = Math.abs(sideways) > SAFE_LANDING_SPEED;

    game.running = false;
    lander.altitude = groundUnderLander(); // rest on the ground

    // Score for a safe landing: 1000 (the fuel bonus; fuel is unlimited, so always 1000)
    // plus 100 for every ft/s under the limits, down and sideways. A perfect landing is 2000.
    let score = null;

    if (onPad && !tooFastDown && !tooFastSideways) {
        game.landed = true;
        score = Math.round(game.fuel + (2 * SAFE_LANDING_SPEED - down - Math.abs(sideways)) * 100);
        game.message = {
            title: '🎉 CONGRATULATIONS! 🎉',
            detail: `Safe landing!  Score: ${score}`,
            speeds,
            color: '#00ff00',
        };
    } else {
        game.crashed = true;
        let reason;
        if (!onPad) reason = groundHeightAt(lander.x) > 0 ? 'Hit a mountain!' : 'Missed the landing pad';
        else if (tooFastDown && tooFastSideways) reason = 'Too fast down AND sideways!';
        else if (tooFastDown) reason = 'Coming down too fast!';
        else reason = 'Moving sideways too fast!';
        if (onPad) reason += ` (limit ${SAFE_LANDING_SPEED} ft/s)`;
        game.message = {
            title: '💥 CRASHED!',
            detail: reason,
            speeds,
            color: '#ff3333',
        };
    }
    // Speeds are left as they were at touchdown, so the header shows them too
    updateStats();
    saveFlight(game.landed, Math.abs(sideways), down, game.landed ? score : null);
}

// Send the finished flight to the database, then celebrate any new best
async function saveFlight(landed, horizontal, vertical, score) {
    if (!currentPilot) return;
    const message = game.message;
    try {
        const result = await recordFlight(currentPilot, { landed, horizontal, vertical, score });
        if (game.message !== message) return; // a new game already started
        const bests = [result.newBestScore && 'score', result.newBestHorizontal && 'horizontal',
            result.newBestVertical && 'vertical'].filter(Boolean);
        if (bests.length > 1) message.detail += `  ⭐ ${bests.length} new bests!`;
        else if (bests.length === 1) message.detail += `  ⭐ Best ${bests[0]}!`;
    } catch (error) {
        if (game.message === message) message.detail += '  (score not saved)';
        console.error('Could not save flight:', error);
    }
}

// ---------------------------------------------------------------
// Game loop
// ---------------------------------------------------------------
let lastTime = null;
function gameLoop(now) {
    // Time since the last frame, capped so a paused tab doesn't make the lander jump
    const dt = lastTime === null ? 0 : Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    ctx.fillStyle = '#0a0a1a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    updatePhysics(dt);
    updateCamera(dt);

    drawStars(now);
    drawGround();
    drawLander();
    drawZoomLabel();
    drawMessage();

    requestAnimationFrame(gameLoop);
}

// ---------------------------------------------------------------
// Controls
// ---------------------------------------------------------------
document.addEventListener('keydown', e => {
    if (popupIsOpen()) return; // typing a name, or reading the scoreboard
    if (e.key === 'ArrowLeft') game.keys.left = true;
    if (e.key === 'ArrowRight') game.keys.right = true;
    if (e.key === 'ArrowUp') game.keys.thrust = true;
    if (e.key === ' ') {
        e.preventDefault();
        if (!game.running) {
            if (currentPilot) startGame();
            else showPilotScreen();
        }
    }
});

document.addEventListener('keyup', e => {
    if (e.key === 'ArrowLeft') game.keys.left = false;
    if (e.key === 'ArrowRight') game.keys.right = false;
    if (e.key === 'ArrowUp') game.keys.thrust = false;
});

function startGame() {
    game.running = true;
    game.landed = false;
    game.crashed = false;
    game.fuel = game.maxFuel;
    game.lander.x = worldWidth / 2;
    game.lander.altitude = START_ALTITUDE;
    game.lander.rotation = 0;
    // Arrive with a random speed and direction, always heading downward
    // somewhere between down-left and down-right (never more than 75° from straight down)
    const speed = MIN_START_SPEED + Math.random() * (MAX_START_SPEED - MIN_START_SPEED);
    const angle = (Math.random() * 2 - 1) * (75 * Math.PI / 180);
    game.lander.velocityX = Math.sin(angle) * speed;
    game.lander.velocityY = Math.cos(angle) * speed;
    game.scale = fullViewScale;
    makeTerrain(); // fresh mountains each game
    game.keys = { left: false, right: false, thrust: false };
    game.message = null;
    makeStars(); // a fresh star pattern each game
}

document.getElementById('new-game-btn').addEventListener('click', e => {
    e.target.blur(); // so SPACE and arrows go to the game, not the button
    if (currentPilot) startGame();
    else showPilotScreen();
});

// ---------------------------------------------------------------
// Touch controls (phones and tablets)
// ---------------------------------------------------------------

// Hold a button down = same as holding the arrow key. Each finger is
// tracked separately, so you can thrust and turn at the same time.
function holdButton(id, key) {
    const button = document.getElementById(id);
    const press = e => {
        e.preventDefault();
        if (popupIsOpen()) return;
        // keep following this finger even if it slides off the button
        try { button.setPointerCapture(e.pointerId); } catch { /* not supported: fine */ }
        button.classList.add('pressed');
        game.keys[key] = true;
    };
    const release = () => {
        button.classList.remove('pressed');
        game.keys[key] = false;
    };
    button.addEventListener('pointerdown', press);
    button.addEventListener('pointerup', release);
    button.addEventListener('pointercancel', release);
    button.addEventListener('lostpointercapture', release);
    button.addEventListener('contextmenu', e => e.preventDefault()); // no long-press menu
}
holdButton('touch-left', 'left');
holdButton('touch-thrust', 'thrust');
holdButton('touch-right', 'right');

// Tap the game screen to start (or play again)
canvas.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' || popupIsOpen() || game.running) return;
    if (currentPilot) startGame();
    else showPilotScreen();
});

// ---------------------------------------------------------------
// Pilots and scoreboard (pilots are the site's shared players, see pilots.js)
// ---------------------------------------------------------------
let currentPilot = null; // name of whoever is flying

// True when this page is showing inside a Lunchtime Games tab
const insideHub = window.parent !== window;

const pilotScreen = document.getElementById('pilot-screen');
const scoreboard = document.getElementById('scoreboard');
const pilotError = document.getElementById('pilot-error');
const pilotInput = document.getElementById('pilot-name-input');

function popupIsOpen() {
    return !pilotScreen.classList.contains('hidden') || !scoreboard.classList.contains('hidden');
}

function choosePilot(name) {
    currentPilot = name;
    LunchtimePlayers.setCurrent(name); // the other games will know who's playing too
    document.getElementById('pilot-display').textContent = name;
    pilotScreen.classList.add('hidden');
    game.landed = false;   // clear the last flight, so the welcome box
    game.crashed = false;  // doesn't say "play again"
    game.message = { title: `Welcome, ${name}!`, detail: START_HINT, color: '#00ff00' };
}

async function showPilotScreen() {
    game.running = false;
    pilotError.textContent = '';
    pilotInput.value = '';
    pilotScreen.classList.remove('hidden');
    pilotInput.focus();

    // List the pilots already in the database as buttons
    const list = document.getElementById('pilot-list');
    list.textContent = 'Loading pilots…';
    try {
        const pilots = await loadPilots();
        list.textContent = pilots.length ? '' : "No pilots yet — you'll be the first!";
        pilots.sort((a, b) => a.name.localeCompare(b.name)).forEach(p => {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = p.name; // textContent keeps odd names harmless
            button.addEventListener('click', () => choosePilot(p.name));
            list.appendChild(button);
        });
    } catch (error) {
        list.textContent = '';
        pilotError.textContent = `Couldn't load pilots: ${error.message}`;
    }
}

document.getElementById('new-pilot-form').addEventListener('submit', async e => {
    e.preventDefault(); // stay on this page instead of reloading it
    pilotError.textContent = 'Saving…';
    const error = await addPilot(pilotInput.value);
    if (error) {
        pilotError.textContent = error;
    } else {
        choosePilot(pilotInput.value.trim().replace(/\s+/g, ' '));
    }
});

document.getElementById('switch-pilot-btn').addEventListener('click', e => {
    e.target.blur();
    game.running = false;
    // Inside the hub, the hub's own sign-in screen does the switching
    if (insideHub) window.parent.postMessage({ type: 'switch-player' }, '*');
    else showPilotScreen();
});

function formatSpeed(value) {
    return value === null ? '—' : `${value.toFixed(1)} ft/s`;
}

// The seven Top 5 lists. Each says who can appear, how to rank, and how to show the number.
const TOP5_LISTS = [
    { title: 'Most Tries',          include: p => p.tries > 0,    value: p => p.tries,          higherIsBetter: true,  show: v => v },
    { title: 'Most Safe Landings',  include: p => p.landings > 0, value: p => p.landings,       higherIsBetter: true,  show: v => v },
    { title: 'Most Crashes',        include: p => p.crashes > 0,  value: p => p.crashes,        higherIsBetter: true,  show: v => v },
    { title: 'Best Safe %',         include: p => p.tries > 0,    value: p => safePercent(p),   higherIsBetter: true,  show: v => `${v.toFixed(0)}%` },
    { title: 'Best Horizontal',     include: p => p.landings > 0, value: p => p.bestHorizontal, higherIsBetter: false, show: v => `${v.toFixed(1)} ft/s` },
    { title: 'Best Vertical',       include: p => p.landings > 0, value: p => p.bestVertical,   higherIsBetter: false, show: v => `${v.toFixed(1)} ft/s` },
    { title: 'Best Score',          include: p => p.bestScore !== null, value: p => p.bestScore, higherIsBetter: true, show: v => v },
];

function renderTop5(pilots) {
    const grid = document.getElementById('top5-grid');
    grid.innerHTML = '';
    const medals = ['🥇', '🥈', '🥉', '4.', '5.'];

    TOP5_LISTS.forEach(list => {
        const ranked = pilots
            .filter(list.include)
            .sort((a, b) => (list.higherIsBetter ? list.value(b) - list.value(a) : list.value(a) - list.value(b))
                || a.name.localeCompare(b.name))
            .slice(0, 5);

        const card = document.createElement('div');
        card.className = 'top5-card';
        const heading = document.createElement('h3');
        heading.textContent = list.title;
        card.appendChild(heading);

        const ol = document.createElement('ol');
        if (ranked.length === 0) {
            const li = document.createElement('li');
            li.className = 'empty';
            li.textContent = 'No one yet';
            ol.appendChild(li);
        }
        ranked.forEach((p, i) => {
            const li = document.createElement('li');
            if (p.name === currentPilot) li.className = 'me';
            const who = document.createElement('span');
            who.textContent = `${medals[i]} ${p.name}`;
            const score = document.createElement('span');
            score.textContent = list.show(list.value(p));
            li.append(who, score);
            ol.appendChild(li);
        });
        card.appendChild(ol);
        grid.appendChild(card);
    });
}

// Switch between the "All Pilots" table and the "Top 5" lists
function showScoreTab(which) {
    document.getElementById('view-all').classList.toggle('hidden-view', which !== 'all');
    document.getElementById('view-top5').classList.toggle('hidden-view', which !== 'top5');
    document.getElementById('tab-all').classList.toggle('active', which === 'all');
    document.getElementById('tab-top5').classList.toggle('active', which === 'top5');
}
document.getElementById('tab-all').addEventListener('click', () => showScoreTab('all'));
document.getElementById('tab-top5').addEventListener('click', () => showScoreTab('top5'));

async function showScoreboard() {
    scoreboard.classList.remove('hidden');
    const rows = document.getElementById('scoreboard-rows');
    const status = document.getElementById('scoreboard-status');
    rows.innerHTML = '';
    status.textContent = 'Loading…';
    try {
        const pilots = await pilotsForScoreboard();
        status.textContent = pilots.length ? '' : 'No flights recorded yet.';
        renderTop5(pilots);

        // Who leads each column? (gets a ⭐)
        const withLandings = pilots.filter(p => p.landings > 0);
        const bestH = Math.min(...withLandings.map(p => p.bestHorizontal));
        const bestV = Math.min(...withLandings.map(p => p.bestVertical));
        const bestScore = Math.max(0, ...pilots.filter(p => p.bestScore !== null).map(p => p.bestScore));
        const bestPct = Math.max(0, ...pilots.filter(p => p.tries > 0).map(safePercent));

        pilots.forEach(p => {
            const pct = safePercent(p);
            const cells = [
                p.name,
                p.tries,
                p.landings,
                p.crashes,
                p.tries ? `${pct.toFixed(0)}%${pct === bestPct && pct > 0 ? ' ⭐' : ''}` : '—',
                formatSpeed(p.bestHorizontal) + (p.landings && p.bestHorizontal === bestH ? ' ⭐' : ''),
                formatSpeed(p.bestVertical) + (p.landings && p.bestVertical === bestV ? ' ⭐' : ''),
                p.bestScore === null ? '—' : p.bestScore + (p.bestScore === bestScore ? ' ⭐' : ''),
            ];
            const tr = document.createElement('tr');
            if (p.name === currentPilot) tr.className = 'me';
            cells.forEach(value => {
                const td = document.createElement('td');
                td.textContent = value;
                tr.appendChild(td);
            });
            rows.appendChild(tr);
        });
    } catch (error) {
        status.textContent = `Couldn't load pilots: ${error.message}`;
    }
}

document.getElementById('scores-btn').addEventListener('click', e => {
    e.target.blur();
    game.running = false;
    showScoreboard();
});
document.getElementById('close-scores-btn').addEventListener('click', () => {
    scoreboard.classList.add('hidden');
});

// Start: fly as whoever signed in on the site, or ask who's flying
const signedIn = LunchtimePlayers.current();
if (signedIn) choosePilot(signedIn);
else showPilotScreen();
makeStars();
makeTerrain();
updateStats();
requestAnimationFrame(gameLoop);
