// =============================================================
//  CODE BOTS: the simple command language
//
//  One command per line, for example:
//      SCAN NARROW AHEAD
//      IF SEE ENEMY THEN FIRE
//      FORWARD
//
//  Each turn the program starts at the top and runs down the lines.
//  Radar looks (SCAN) and checks (IF) don't use up the turn. The first
//  action it reaches (FORWARD, BACK, TURN, FIRE or WAIT) is what the
//  robot does this turn, and the turn is over.
//
//  Names followed by a colon (like "aim:") mark a spot in the program;
//  GOTO aim jumps there.
//
//  This file turns the program text into steps (simpleCompile), and
//  runs one turn of those steps (simpleRunTurn).
// =============================================================

const SIMPLE_MAX_STEPS = 200;   // lines one turn may run before giving up (stops endless GOTO loops)
const SIMPLE_DEFAULT_TURN = 30;

// Words that mean the same thing, to be forgiving
const SIMPLE_SAME_AS = {
    MOVE: 'FORWARD', FORWARDS: 'FORWARD',
    BACKWARD: 'BACK', BACKWARDS: 'BACK', REVERSE: 'BACK',
    SHOOT: 'FIRE', RADAR: 'SCAN', LOOK: 'SCAN',
    SEES: 'SEE', SEEN: 'SEE', SAW: 'SEE',
    STRAIGHT: 'AHEAD', FRONT: 'AHEAD',
    ENEMIES: 'ENEMY', ROBOT: 'ENEMY', OBSTACLES: 'OBSTACLE', WALLS: 'WALL',
    PRINT: 'SAY', LOG: 'SAY',
};

class SimpleError extends Error {
    constructor(line, message) {
        super(`Line ${line}: ${message}`);
        this.name = 'Mistake';
    }
}

// Split a line into words, numbers and comparison signs
function simpleWords(text) {
    return text.match(/<=|>=|<>|!=|[<>=]|-?\d+(\.\d+)?|[A-Za-z_][A-Za-z_0-9]*|\S/g) || [];
}

// ---------- Turning text into steps ----------

function simpleCompile(source) {
    const steps = [];         // { line, command }
    const labels = {};        // name -> index into steps
    const gotos = [];         // to check every GOTO has a label

    source.split(/\r?\n/).forEach((raw, index) => {
        const line = index + 1;
        const text = raw.replace(/(#|\/\/).*$/, '').trim();   // # or // starts a note
        if (!text) return;

        const label = text.match(/^([A-Za-z_][A-Za-z_0-9]*)\s*:$/);
        if (label) {
            const name = label[1].toUpperCase();
            if (name in labels) throw new SimpleError(line, `the name "${label[1]}:" is used twice.`);
            labels[name] = steps.length;
            return;
        }

        const words = simpleWords(text);
        const reader = { words, at: 0, line, text };
        const command = readCommand(reader, gotos);
        if (reader.at < words.length) {
            throw new SimpleError(line, `I don't understand "${words.slice(reader.at).join(' ')}" at the end.`);
        }
        steps.push({ line, command });
    });

    for (const g of gotos) {
        if (!(g.label in labels)) throw new SimpleError(g.line, `GOTO ${g.name}: there's no spot called "${g.name}:" in the program.`);
    }
    return { steps, labels };
}

// The next word, in capitals, with the same-meaning words swapped in
function peek(r) {
    const w = r.words[r.at];
    if (w === undefined) return undefined;
    const up = w.toUpperCase();
    return SIMPLE_SAME_AS[up] || up;
}
function take(r) {
    const w = peek(r);
    r.at++;
    return w;
}
function takeNumber(r, what) {
    const w = r.words[r.at];
    if (w === undefined || isNaN(Number(w))) throw new SimpleError(r.line, `${what} needs a number here.`);
    r.at++;
    return Number(w);
}
function isNumber(r) {
    const w = r.words[r.at];
    return w !== undefined && !isNaN(Number(w));
}

function readCommand(r, gotos) {
    const word = take(r);
    switch (word) {
        case 'FORWARD':
            if (peek(r) === 'FORWARD') r.at++;          // "MOVE FORWARD"
            if (peek(r) === 'BACK') { r.at++; return { type: 'move', steps: -1 }; }   // "MOVE BACK"
            if (isNumber(r)) r.at++;                     // "FORWARD 1" (always 1 square a turn)
            return { type: 'move', steps: 1 };
        case 'BACK':
            if (isNumber(r)) r.at++;
            return { type: 'move', steps: -1 };
        case 'TURN': {
            const side = take(r);
            if (side !== 'LEFT' && side !== 'RIGHT') throw new SimpleError(r.line, 'TURN needs LEFT or RIGHT, like TURN LEFT 10.');
            const degrees = isNumber(r) ? takeNumber(r, 'TURN') : SIMPLE_DEFAULT_TURN;
            return { type: 'turn', degrees: side === 'LEFT' ? -degrees : degrees };
        }
        case 'FIRE':
            return { type: 'fire' };
        case 'WAIT':
            return { type: 'wait' };
        case 'SCAN': {
            let kind = 'wide';
            if (peek(r) === 'WIDE' || peek(r) === 'NARROW') kind = take(r).toLowerCase();
            let angle = 0;
            const where = peek(r);
            if (where === 'AHEAD') { r.at++; }
            else if (where === 'BEHIND') { r.at++; angle = 180; }
            else if (where === 'LEFT' || where === 'RIGHT') {
                r.at++;
                const amount = isNumber(r) ? takeNumber(r, 'SCAN') : 90;
                angle = where === 'LEFT' ? -amount : amount;
            } else if (isNumber(r)) {
                angle = takeNumber(r, 'SCAN');
            }
            if (peek(r) === 'WIDE' || peek(r) === 'NARROW') kind = take(r).toLowerCase();   // "SCAN LEFT NARROW"
            return { type: 'scan', kind, angle };
        }
        case 'GOTO':
        case 'GO': {
            if (word === 'GO' && peek(r) === 'TO') r.at++;
            const name = r.words[r.at];
            if (!name) throw new SimpleError(r.line, 'GOTO needs the name of a spot, like GOTO aim.');
            r.at++;
            const g = { type: 'goto', name, label: name.toUpperCase(), line: r.line };
            gotos.push(g);
            return g;
        }
        case 'SAY': {
            const text = r.words.slice(r.at).join(' ');
            r.at = r.words.length;
            return { type: 'say', text };
        }
        case 'IF': {
            const test = readCondition(r);
            if (peek(r) === ')') throw new SimpleError(r.line, 'there\'s a ")" without a "(" to match it.');
            if (take(r) !== 'THEN') throw new SimpleError(r.line, 'IF needs THEN, like IF SEE ENEMY THEN FIRE.');
            const then = readCommand(r, gotos);
            let otherwise = null;
            if (peek(r) === 'ELSE') {
                r.at++;
                otherwise = readCommand(r, gotos);
            }
            return { type: 'if', test, then, otherwise };
        }
        case undefined:
            throw new SimpleError(r.line, 'a command is missing.');
        default:
            throw new SimpleError(r.line, `I don't know the command "${r.words[r.at - 1]}". ${simpleSuggest(word)}`);
    }
}

// A friendly hint for a misspelled command
function simpleSuggest(word) {
    const known = ['FORWARD', 'MOVE', 'BACK', 'TURN', 'FIRE', 'SHOOT', 'WAIT', 'SCAN', 'IF', 'GOTO', 'SAY', 'SEE', 'THEN', 'ELSE'];
    const close = known.find(k => simpleDistance(k, word) <= 2);
    return close ? `Did you mean ${close}?` : 'See "How to program" for the commands.';
}
function simpleDistance(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
        for (let j = 1; j <= b.length; j++) {
            d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        }
    }
    return d[a.length][b.length];
}

// Conditions: SEE ENEMY, DISTANCE < 25, READY, NOT ..., ... AND ..., ... OR ..., ( ... )
// AND and OR are worked out from left to right; brackets change the order.
function readCondition(r) {
    let test = readTest(r);
    while (peek(r) === 'AND' || peek(r) === 'OR') {
        const join = take(r);
        test = { type: join.toLowerCase(), a: test, b: readTest(r) };
    }
    return test;
}

function readTest(r) {
    const word = take(r);
    switch (word) {
        case 'NOT':
            return { type: 'not', test: readTest(r) };
        case '(': {
            // Brackets group checks: IF (SEE OBSTACLE OR SEE WALL) AND DISTANCE < 5 THEN ...
            const inside = readCondition(r);
            if (take(r) !== ')') throw new SimpleError(r.line, 'a bracket "(" was opened but not closed with ")".');
            return inside;
        }
        case 'SEE': {
            const thing = take(r);
            const things = { ENEMY: 'enemy', OBSTACLE: 'obstacle', WALL: 'wall', NOTHING: 'nothing', FRIEND: 'friend' };
            if (!(thing in things)) throw new SimpleError(r.line, 'SEE needs ENEMY, OBSTACLE, WALL or NOTHING.');
            return { type: 'see', thing: things[thing] };
        }
        case 'DISTANCE':
        case 'HEALTH': {
            const sign = r.words[r.at];
            if (!['<', '>', '<=', '>=', '=', '<>', '!='].includes(sign)) {
                throw new SimpleError(r.line, `${word} needs a comparison, like ${word} < 25.`);
            }
            r.at++;
            return { type: 'compare', what: word, sign, number: takeNumber(r, word) };
        }
        case 'BUMPED':
            return { type: 'bumped' };
        case 'HIT':
            return { type: 'hit' };
        case 'READY':
            return { type: 'ready' };
        case 'CHANCE':
            return { type: 'chance', percent: takeNumber(r, 'CHANCE') };
        default:
            throw new SimpleError(r.line, `"${word === undefined ? '' : r.words[r.at - 1]}" isn't something IF can check. Try SEE ENEMY, DISTANCE < 25, READY, BUMPED, HIT, HEALTH < 50 or CHANCE 20.`);
    }
}

// ---------- Running one turn ----------

// Runs the program from the top until it reaches an action.
//   robot: the same robot the JavaScript programs get (scan, move, ...)
// Returns { line } of the action that ended the turn (or null if none).
function simpleRunTurn(program, robot, warn) {
    let last = { what: 'nothing', distance: null };   // the latest radar look
    let at = 0;
    let done = null;

    function check(test) {
        switch (test.type) {
            case 'not': return !check(test.test);
            case 'and': return check(test.a) && check(test.b);
            case 'or': return check(test.a) || check(test.b);
            case 'see': return last.what === test.thing;
            case 'bumped': return robot.bumped;
            case 'hit': return robot.hit;
            case 'ready': return robot.reload === 0;
            case 'chance': return Math.random() * 100 < test.percent;
            case 'compare': {
                const value = test.what === 'DISTANCE' ? last.distance : robot.health;
                if (value === null) return false;          // nothing seen: no distance to compare
                switch (test.sign) {
                    case '<': return value < test.number;
                    case '>': return value > test.number;
                    case '<=': return value <= test.number;
                    case '>=': return value >= test.number;
                    case '=': return value === test.number;
                    default: return value !== test.number;
                }
            }
        }
        return false;
    }

    // Do one command. Returns 'action', a step number to jump to, or null to go on.
    function run(command, line) {
        switch (command.type) {
            case 'move': robot.move(command.steps); done = { line }; return 'action';
            case 'turn': robot.turn(command.degrees); done = { line }; return 'action';
            case 'fire': robot.fire(); done = { line }; return 'action';
            case 'wait': robot.wait(); done = { line }; return 'action';
            case 'scan': last = robot.scan(command.angle, command.kind); return null;
            case 'say':
                robot.log(command.text + (last.what !== 'nothing' ? `  (radar: ${last.what} at ${last.distance})` : ''));
                return null;
            case 'goto': return program.labels[command.label];
            case 'if': {
                const branch = check(command.test) ? command.then : command.otherwise;
                return branch ? run(branch, line) : null;
            }
        }
        return null;
    }

    for (let count = 0; count < SIMPLE_MAX_STEPS; count++) {
        if (at >= program.steps.length) return null;          // reached the end: the robot waits
        const step = program.steps[at];
        const result = run(step.command, step.line);
        if (result === 'action') return done;
        at = typeof result === 'number' ? result : at + 1;
    }
    warn(`Your program ran ${SIMPLE_MAX_STEPS} lines without reaching an action (FORWARD, BACK, TURN, FIRE or WAIT). Is a GOTO going round in a circle?`);
    return null;
}

if (typeof module !== 'undefined') module.exports = { simpleCompile, simpleRunTurn };
