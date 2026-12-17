// =============================================================
//  CODE BOTS: the rules of the arena
//
//  This file is shared by the game screen and by the "robot brains"
//  (each robot's program runs in its own worker, see worker.js).
//  It keeps no game going by itself: it only knows the rules.
//
//  Directions are compass directions, in degrees:
//    0 = up (north), 90 = right (east), 180 = down, 270 = left.
//  The arena is 100 × 100 squares. x goes right, y goes down.
// =============================================================
const CB = {
    SIZE: 100,              // the arena is SIZE × SIZE squares
    ROBOT_RADIUS: 0.5,      // a robot is about one square across
    START_HEALTH: 100,
    MOVE_MAX: 1,            // squares a robot can move in one turn
    TURN_MAX: 30,           // degrees a robot can turn in one turn
    FIRE_RANGE: 25,         // how far a shot reaches
    FIRE_DAMAGE: 20,        // health a hit takes off (5 hits and you're out)
    SHOT_HIT_RADIUS: 1,     // a shot hits a robot if it passes this close to the robot's middle
    RELOAD_TURNS: 5,        // turns to wait between shots
    SCANS_PER_TURN: 50,     // radar looks allowed each turn (Larry chose 50, 2026-12-17)
    RADAR: {
        wide:   { spread: 90, range: 15 },   // sees a lot, but not far
        narrow: { spread: 10, range: 45 },   // a thin beam that reaches far
    },
    MAX_TURNS: 3000,        // after this, the healthier robot wins
};

// ---------- Little helpers ----------

// A repeatable random number maker: the same map number always makes the same map
function cbRandom(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// Keep an angle between 0 and 360
function cbAngle(a) {
    return ((a % 360) + 360) % 360;
}

// The shortest turn from angle a to angle b (between -180 and 180)
function cbTurnBetween(a, b) {
    let d = cbAngle(b - a);
    if (d > 180) d -= 360;
    return d;
}

// One step in a compass direction
function cbStep(heading) {
    const r = heading * Math.PI / 180;
    return { dx: Math.sin(r), dy: -Math.cos(r) };
}

// The compass direction from one point to another
function cbBearing(x1, y1, x2, y2) {
    return cbAngle(Math.atan2(x2 - x1, -(y2 - y1)) * 180 / Math.PI);
}

// ---------- The map ----------

// What's at a point: 'wall' (edge of the arena), 'obstacle', or null (open)
function cbWhatIsAt(grid, x, y) {
    if (x < 0 || y < 0 || x >= CB.SIZE || y >= CB.SIZE) return 'wall';
    return grid[Math.floor(y) * CB.SIZE + Math.floor(x)] ? 'obstacle' : null;
}

// Make a map: random blocks, the same on both sides (turned around the
// middle), so neither robot gets a better start.
function cbMakeMap(seed) {
    const rand = cbRandom(seed);
    const N = CB.SIZE;
    const grid = new Uint8Array(N * N);
    const put = (x, y) => {
        if (x < 0 || y < 0 || x >= N || y >= N) return;
        grid[y * N + x] = 1;
        grid[(N - 1 - y) * N + (N - 1 - x)] = 1;      // the matching block on the other side
    };
    const pieces = 28;
    for (let i = 0; i < pieces; i++) {
        // Mostly long thin walls, some chunky blocks
        const long = rand() < 0.6;
        let w = 1 + Math.floor(rand() * (long ? 10 : 5));
        let h = 1 + Math.floor(rand() * (long ? 2 : 5));
        if (rand() < 0.5) [w, h] = [h, w];
        const x0 = Math.floor(rand() * (N - w));
        const y0 = Math.floor(rand() * (N - h));
        for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) put(x, y);
    }

    // Starting places: one robot somewhere on the left, the other the
    // mirror image on the right, facing the opposite way. Clear a space around each.
    const sx = 8 + rand() * 20;
    const sy = 8 + rand() * (N - 16);
    const heading = Math.floor(rand() * 8) * 45;
    const starts = [
        { x: sx, y: sy, heading },
        { x: N - sx, y: N - sy, heading: cbAngle(heading + 180) },
    ];
    for (const s of starts) {
        for (let y = Math.floor(s.y) - 3; y <= Math.floor(s.y) + 3; y++) {
            for (let x = Math.floor(s.x) - 3; x <= Math.floor(s.x) + 3; x++) {
                if (x >= 0 && y >= 0 && x < N && y < N) grid[y * N + x] = 0;
            }
        }
    }
    return { seed, grid, starts };
}

// Does a round robot at (x, y) overlap a wall or an obstacle?
function cbRobotHitsMap(grid, x, y) {
    const r = CB.ROBOT_RADIUS;
    if (x - r < 0 || y - r < 0 || x + r > CB.SIZE || y + r > CB.SIZE) return true;
    for (let cy = Math.floor(y - r); cy <= Math.floor(y + r); cy++) {
        for (let cx = Math.floor(x - r); cx <= Math.floor(x + r); cx++) {
            if (!grid[cy * CB.SIZE + cx]) continue;
            // Closest point of that square to the robot's middle
            const nx = Math.max(cx, Math.min(x, cx + 1));
            const ny = Math.max(cy, Math.min(y, cy + 1));
            if ((x - nx) ** 2 + (y - ny) ** 2 < r * r) return true;
        }
    }
    return false;
}

// ---------- Seeing and shooting ----------

// Follow a straight line until it reaches a wall or obstacle.
// Returns { what, distance } or null if nothing within range.
function cbCastRay(grid, x, y, heading, range) {
    const { dx, dy } = cbStep(heading);
    const stepSize = 0.1;
    for (let d = stepSize; d <= range; d += stepSize) {
        const what = cbWhatIsAt(grid, x + dx * d, y + dy * d);
        if (what) return { what, distance: d };
    }
    return null;
}

// Can you see from one point to another without a wall or obstacle in the way?
function cbClearLine(grid, x1, y1, x2, y2) {
    const dist = Math.hypot(x2 - x1, y2 - y1);
    const hit = cbCastRay(grid, x1, y1, cbBearing(x1, y1, x2, y2), dist);
    return !hit;
}

// A radar look from robot `me`.
//   angle: which way to point the radar, compared with where the robot faces
//          (0 = straight ahead, -90 = to its left, 90 = to its right)
//   kind:  'wide' or 'narrow'
// Returns { what, distance }: what is 'enemy', 'friend', 'obstacle',
// 'wall' or 'nothing'. A robot in view is reported before anything else.
function cbScan(grid, robots, me, angle, kind) {
    const radar = CB.RADAR[kind] || CB.RADAR.wide;
    const center = cbAngle(me.heading + angle);
    const half = radar.spread / 2;

    // Robots first: is one inside the beam, in range, with nothing in between?
    let best = null;
    for (const r of robots) {
        if (r.id === me.id || !r.alive) continue;
        const dist = Math.hypot(r.x - me.x, r.y - me.y);
        if (dist - CB.ROBOT_RADIUS > radar.range) continue;
        // A robot is a little round thing, not a dot: it counts if any of it is in the beam
        const widthAngle = Math.atan2(CB.ROBOT_RADIUS, dist) * 180 / Math.PI;
        const off = Math.abs(cbTurnBetween(center, cbBearing(me.x, me.y, r.x, r.y)));
        if (off > half + widthAngle) continue;
        if (!cbClearLine(grid, me.x, me.y, r.x, r.y)) continue;
        const distance = Math.max(0, dist - CB.ROBOT_RADIUS);
        if (!best || distance < best.distance) {
            best = { what: r.team === me.team ? 'friend' : 'enemy', distance };
        }
    }
    if (best && best.what === 'enemy') return cbRound(best);

    // Then the nearest wall or obstacle, fanning out across the beam
    const rays = Math.max(2, Math.ceil(radar.spread / 2));
    let nearest = best;
    for (let i = 0; i <= rays; i++) {
        const heading = center - half + (radar.spread * i) / rays;
        const hit = cbCastRay(grid, me.x, me.y, heading, radar.range);
        if (hit && (!nearest || hit.distance < nearest.distance)) nearest = hit;
    }
    return nearest ? cbRound(nearest) : { what: 'nothing', distance: null };
}

function cbRound(result) {
    return { what: result.what, distance: Math.round(result.distance * 10) / 10 };
}

// A shot from robot `shooter`, straight ahead. Stops at the first robot,
// obstacle or wall, or at FIRE_RANGE. Returns { target, endX, endY }.
function cbShoot(grid, robots, shooter) {
    const { dx, dy } = cbStep(shooter.heading);
    const stepSize = 0.05;
    for (let d = CB.ROBOT_RADIUS; d <= CB.FIRE_RANGE; d += stepSize) {
        const x = shooter.x + dx * d, y = shooter.y + dy * d;
        if (cbWhatIsAt(grid, x, y)) return { target: null, endX: x, endY: y };
        for (const r of robots) {
            if (r.id === shooter.id || !r.alive) continue;
            if ((r.x - x) ** 2 + (r.y - y) ** 2 <= CB.SHOT_HIT_RADIUS ** 2) return { target: r, endX: x, endY: y };
        }
    }
    return { target: null, endX: shooter.x + dx * CB.FIRE_RANGE, endY: shooter.y + dy * CB.FIRE_RANGE };
}

// ---------- One turn ----------

// Make the robots for a new battle
function cbNewRobots(map, teams) {
    return teams.map((t, i) => ({
        id: i,
        team: t.team,
        name: t.name,
        x: map.starts[i].x,
        y: map.starts[i].y,
        heading: map.starts[i].heading,
        health: CB.START_HEALTH,
        reload: 0,
        alive: true,
        bumped: false,      // its last move was blocked
        hit: false,         // it was shot last turn
    }));
}

// Carry out everyone's chosen action at the same time.
//   actions: { robotId: { type: 'move' | 'turn' | 'fire' | 'wait', ... } }
// Returns what happened, for drawing: { shots: [...], notes: [...] }
function cbPlayTurn(grid, robots, actions) {
    const happened = { shots: [], notes: [] };
    const alive = robots.filter(r => r.alive);
    for (const r of alive) {
        r.hit = false;
        if (r.reload > 0) r.reload--;
    }

    // 1. Turning
    for (const r of alive) {
        const a = actions[r.id];
        if (a && a.type === 'turn') {
            const deg = Math.max(-CB.TURN_MAX, Math.min(CB.TURN_MAX, Number(a.degrees) || 0));
            r.heading = cbAngle(r.heading + deg);
        }
    }

    // 2. Moving: everyone plans a move, then any move into the map or
    //    into another robot is blocked
    const planned = new Map();
    for (const r of alive) {
        const a = actions[r.id];
        r.bumped = false;
        if (!a || a.type !== 'move') continue;
        const steps = Math.max(-CB.MOVE_MAX, Math.min(CB.MOVE_MAX, Number(a.steps) || 0));
        const { dx, dy } = cbStep(r.heading);
        const nx = r.x + dx * steps, ny = r.y + dy * steps;
        if (cbRobotHitsMap(grid, nx, ny)) r.bumped = true;
        else planned.set(r.id, { x: nx, y: ny });
    }
    const placeOf = r => planned.get(r.id) || r;
    for (const r of alive) {
        if (!planned.has(r.id)) continue;
        const me = planned.get(r.id);
        const crash = alive.some(o => o !== r && Math.hypot(placeOf(o).x - me.x, placeOf(o).y - me.y) < CB.ROBOT_RADIUS * 2);
        if (crash) r.bumped = true;
    }
    for (const r of alive) {
        if (planned.has(r.id) && !r.bumped) Object.assign(r, planned.get(r.id));
    }

    // 3. Firing (after moving, so everyone shoots from where they ended up)
    const damage = new Map();
    for (const r of alive) {
        const a = actions[r.id];
        if (!a || a.type !== 'fire') continue;
        if (r.reload > 0) {
            happened.notes.push({ robot: r.id, text: `Still reloading (${r.reload} more turns), so the shot didn't fire.` });
            continue;
        }
        r.reload = CB.RELOAD_TURNS;
        const shot = cbShoot(grid, alive, r);
        happened.shots.push({ from: r.id, x1: r.x, y1: r.y, x2: shot.endX, y2: shot.endY, hit: shot.target ? shot.target.id : null });
        if (shot.target) damage.set(shot.target.id, (damage.get(shot.target.id) || 0) + CB.FIRE_DAMAGE);
    }
    for (const [id, amount] of damage) {
        const r = robots[id];
        r.health = Math.max(0, r.health - amount);
        r.hit = true;
        if (r.health === 0) r.alive = false;
    }
    return happened;
}

// Who has won? Returns null while the battle goes on, or
// { winner: team or null (a draw), reason }
function cbResult(robots, turn) {
    const teamsLeft = [...new Set(robots.filter(r => r.alive).map(r => r.team))];
    if (teamsLeft.length === 1) return { winner: teamsLeft[0], reason: 'last one standing' };
    if (teamsLeft.length === 0) return { winner: null, reason: 'both knocked out at once' };
    if (turn >= CB.MAX_TURNS) {
        const health = {};
        for (const r of robots) health[r.team] = (health[r.team] || 0) + r.health;
        const sorted = Object.entries(health).sort((a, b) => b[1] - a[1]);
        if (sorted[0][1] === sorted[1][1]) return { winner: null, reason: 'time ran out, same health' };
        return { winner: sorted[0][0], reason: 'time ran out, more health left' };
    }
    return null;
}

// Let Node (for tests) use this file too
if (typeof module !== 'undefined') {
    module.exports = { CB, cbMakeMap, cbScan, cbShoot, cbPlayTurn, cbNewRobots, cbResult, cbRobotHitsMap, cbBearing, cbTurnBetween };
}
