// =============================================================
//  CODE BOTS: example robot programs
//
//  Starting points to learn from, copy and improve: in simple
//  commands (SIMPLE_EXAMPLES) and in JavaScript (JS_EXAMPLES).
// =============================================================
const JS_EXAMPLES = {
    'Hunter': `// HUNTER
// Explores the arena. When the radar finds the enemy, it lines up
// carefully, drives closer, and fires.

let target = null;   // where to explore next

// Which compass direction points from the robot to a spot
function directionTo(robot, spot) {
  return Math.atan2(spot.x - robot.x, robot.y - spot.y) * 180 / Math.PI;
}

// The smallest turn (between -180 and 180) to face a direction
function turnNeeded(robot, direction) {
  return ((direction - robot.heading) % 360 + 540) % 360 - 180;
}

function pickNewTarget() {
  target = { x: 10 + Math.random() * 80, y: 10 + Math.random() * 80 };
}

function onTurn(robot) {
  // First turn: the map is the same on both sides, turned around the
  // middle, so the enemy starts at the mirror image of our starting spot
  if (!target) target = { x: 100 - robot.x, y: 100 - robot.y };

  // Look straight ahead with the long, thin beam
  const ahead = robot.scan(0, 'narrow');

  if (ahead.what === 'enemy') {
    // The beam is 10 degrees wide, so the enemy might be a little off
    // to one side. Peek just left and just right to line up exactly.
    const seenLeft = robot.scan(-4, 'narrow').what === 'enemy';
    const seenRight = robot.scan(4, 'narrow').what === 'enemy';
    if (seenLeft && !seenRight) return robot.turn(-3);
    if (seenRight && !seenLeft) return robot.turn(3);

    // Lined up!
    if (ahead.distance <= 25 && robot.reload === 0) return robot.fire();
    if (ahead.distance > 15) return robot.move(1);     // get closer
    return robot.wait();                               // keep aiming while reloading
  }

  // Not straight ahead. Is it off to one side?
  if (robot.scan(-50, 'wide').what === 'enemy') return robot.turn(-10);  // small turns,
  if (robot.scan(50, 'wide').what === 'enemy') return robot.turn(10);    // so the beam can't miss it

  // No one in sight: head for the target spot
  const arrived = Math.hypot(target.x - robot.x, target.y - robot.y) < 3;
  if (arrived || robot.bumped) pickNewTarget();

  const turn = turnNeeded(robot, directionTo(robot, target));
  if (Math.abs(turn) > 5) return robot.turn(turn);      // (the game turns at most 30 a turn)

  if (ahead.what !== 'nothing' && ahead.distance < 2) {
    pickNewTarget();                                   // something's in the way
    return robot.turn(30);
  }
  robot.move(1);
}
`,

    'Spinner': `// SPINNER
// Stays in one place, sweeping its long radar beam around like a
// lighthouse. When the beam finds the enemy, it lines up and fires.

let direction = 1;      // 1 = sweeping right, -1 = sweeping left

function onTurn(robot) {
  const ahead = robot.scan(0, 'narrow');

  if (ahead.what === 'enemy') {
    // Line up exactly: peek just left and just right
    const seenLeft = robot.scan(-4, 'narrow').what === 'enemy';
    const seenRight = robot.scan(4, 'narrow').what === 'enemy';
    if (seenLeft && !seenRight) return robot.turn(-3);
    if (seenRight && !seenLeft) return robot.turn(3);

    if (ahead.distance <= 25 && robot.reload === 0) return robot.fire();
    return robot.wait();          // out of range or reloading: keep it in our sights
  }

  // If we were hit, change sweep direction (it may help find them)
  if (robot.hit) direction = -direction;

  robot.turn(10 * direction);
}
`,

    'Wanderer': `// WANDERER
// Drives around the arena, turns when something is in the way,
// and fires if it happens to see an enemy straight ahead.

function onTurn(robot) {
  const ahead = robot.scan(0, 'narrow');

  if (ahead.what === 'enemy' && ahead.distance <= 25 && robot.reload === 0) {
    robot.fire();
    return;
  }

  if (robot.bumped || (ahead.what !== 'nothing' && ahead.distance < 2)) {
    // Turn a random amount, left or right
    robot.turn(Math.random() < 0.5 ? -30 : 30);
    return;
  }

  robot.move(1);
}
`,

    'Blank': `// MY ROBOT
// The game calls onTurn once every turn.
// Look around with robot.scan(), then choose ONE action:
//   robot.move(1)   robot.turn(30)   robot.fire()   robot.wait()
// See "How to program" for everything your robot can do.

function onTurn(robot) {
  const ahead = robot.scan(0, 'narrow');
  robot.log('I see', ahead.what, 'at', ahead.distance);

  robot.wait();
}
`,
};

const SIMPLE_EXAMPLES = {
    'Hunter': `# HUNTER
# Each turn the program starts again at the top and runs down
# until it reaches an action: FORWARD, BACK, TURN, FIRE or WAIT.
# (Lines starting with # are notes for people. The robot skips them.)

# Look straight ahead with the long, thin radar beam
SCAN NARROW AHEAD
IF SEE ENEMY THEN GOTO aim

# Not straight ahead. Is it off to one side?
SCAN WIDE LEFT 50
IF SEE ENEMY THEN TURN LEFT 10
SCAN WIDE RIGHT 50
IF SEE ENEMY THEN TURN RIGHT 10

# Nobody in sight: explore
IF BUMPED THEN TURN RIGHT 30
IF CHANCE 3 THEN TURN LEFT 30
FORWARD

aim:
# The beam is 10 degrees wide, so the enemy may be a little off
# to one side. Peek just left and just right to line up exactly.
SCAN NARROW LEFT 4
IF NOT SEE ENEMY THEN TURN RIGHT 3
SCAN NARROW RIGHT 4
IF NOT SEE ENEMY THEN TURN LEFT 3

# Lined up!
IF READY AND DISTANCE <= 25 THEN FIRE
IF DISTANCE > 15 THEN FORWARD
WAIT
`,

    'Spinner': `# SPINNER
# Stays in one place, sweeping its long radar beam around
# like a lighthouse. When the beam finds the enemy, it lines
# up and fires.

SCAN NARROW AHEAD
IF NOT SEE ENEMY THEN TURN RIGHT 10

# Found it! Peek just left and just right to line up exactly
SCAN NARROW LEFT 4
IF NOT SEE ENEMY THEN TURN RIGHT 3
SCAN NARROW RIGHT 4
IF NOT SEE ENEMY THEN TURN LEFT 3

IF READY AND DISTANCE <= 25 THEN FIRE
WAIT
`,

    'Wanderer': `# WANDERER
# Drives around, turns when something is in the way, and
# fires if it happens to see an enemy straight ahead.

SCAN NARROW AHEAD
IF SEE ENEMY AND READY AND DISTANCE <= 25 THEN FIRE
IF BUMPED THEN GOTO change
IF DISTANCE < 2 THEN GOTO change
FORWARD

change:
# Turn left or right, 50/50
IF CHANCE 50 THEN TURN LEFT 30 ELSE TURN RIGHT 30
`,

    'Sweeper': `# SWEEPER
# Shows off variables and a FOR loop.
# Every turn it sweeps its thin radar beam across the front,
# 10 degrees at a time, and remembers how long since it last
# saw the enemy. (The sweep uses 13 radar looks a turn.)

# Sweep from 60 degrees left (-60) to 60 degrees right
FOR a = -60 TO 60 STEP 10
  SCAN NARROW RIGHT a
  IF SEE ENEMY THEN GOTO found
NEXT a

# Not found: count the turns since we last saw it
SET lost = lost + 1
IF lost > 40 THEN GOTO turnaround
IF BUMPED THEN TURN LEFT 30
IF CHANCE 3 THEN TURN RIGHT 30
FORWARD

turnaround:
# Nothing seen for 40 turns: turn half way round
# (6 turns of 30 degrees), then explore again
SET spin = spin + 1
IF spin >= 6 THEN SET lost = 0
IF spin >= 6 THEN SET spin = 0
TURN RIGHT 30

found:
SET lost = 0
# The loop stopped with a = the angle where the enemy is.
# Turn toward it (a minus number turns left).
IF a <> 0 THEN TURN RIGHT a

# Straight ahead: peek just left and right to line up exactly
SCAN NARROW LEFT 4
IF NOT SEE ENEMY THEN TURN RIGHT 3
SCAN NARROW RIGHT 4
IF NOT SEE ENEMY THEN TURN LEFT 3
IF READY AND DISTANCE <= 25 THEN FIRE
IF DISTANCE > 15 THEN FORWARD
WAIT
`,

    'Blank': `# MY ROBOT
# Each turn the program starts at the top and runs down until
# it reaches an action. Actions:
#   FORWARD   BACK   TURN LEFT 10   TURN RIGHT 10   FIRE   WAIT
# Radar:
#   SCAN WIDE AHEAD    SCAN NARROW LEFT 20    ...
# Checks:
#   IF SEE ENEMY THEN FIRE
# Variables (remembered from turn to turn) and loops:
#   SET count = count + 1      FOR a = 1 TO 5 ... NEXT a
# See "How to program" for everything your robot can do.

SCAN NARROW AHEAD
SAY I'm looking
WAIT
`,
};

const EXAMPLES = { simple: SIMPLE_EXAMPLES, js: JS_EXAMPLES };
