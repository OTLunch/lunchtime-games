// =============================================================
//  CODE BOTS: the simple command language
//
//  One command per line, for example:
//      SCAN NARROW AHEAD
//      IF SEE ENEMY THEN FIRE
//      FORWARD
//
//  Each turn the program starts at the top and runs down the lines.
//  Radar looks (SCAN), checks (IF), SET and loops don't use up the turn.
//  The first action it reaches (FORWARD, BACK, TURN, FIRE or WAIT) is
//  what the robot does this turn, and the turn is over.
//
//  Names followed by a colon (like "aim:") mark a spot in the program;
//  GOTO aim jumps there.
//
//  Variables: SET count = count + 1. A variable holds a number, starts
//  at 0, and keeps its value from turn to turn (until ⟲ Reset).
//  Loops: FOR a = -60 TO 60 STEP 10 ... NEXT a
//
//  This file turns the program text into steps (simpleCompile), and
//  runs one turn of those steps (simpleRunTurn).
// =============================================================

const SIMPLE_MAX_STEPS = 1000;  // lines one turn may run before giving up (stops endless loops)
const SIMPLE_DEFAULT_TURN = 30;

// Words that mean the same thing, to be forgiving
const SIMPLE_SAME_AS = {
    MOVE: 'FORWARD', FORWARDS: 'FORWARD',
    BACKWARD: 'BACK', BACKWARDS: 'BACK', REVERSE: 'BACK',
    SHOOT: 'FIRE', RADAR: 'SCAN', LOOK: 'SCAN',
    SEES: 'SEE', SEEN: 'SEE', SAW: 'SEE',
    STRAIGHT: 'AHEAD', FRONT: 'AHEAD',
    ENEMIES: 'ENEMY', ROBOT: 'ENEMY', OBSTACLES: 'OBSTACLE', WALLS: 'WALL',
    PRINT: 'SAY', LOG: 'SAY', LET: 'SET',
};

// Numbers the robot knows about itself, usable anywhere a number goes
const SIMPLE_BUILT_IN = {
    DISTANCE: 'how far away the last radar look\'s thing is',
    HEALTH: 'your health',
    X: 'across, 0 to 100', Y: 'down, 0 to 100',
    HEADING: 'which way you face (0 up, 90 right)',
    TURN: 'the turn number',
    RELOAD: 'turns until you can fire',
};

// Words with a job of their own, so they can't be variable names
const SIMPLE_KEYWORDS = new Set([
    'FORWARD', 'BACK', 'TURN', 'FIRE', 'WAIT', 'SCAN', 'IF', 'THEN', 'ELSE', 'GOTO', 'GO', 'SAY',
    'AND', 'OR', 'NOT', 'SEE', 'ENEMY', 'OBSTACLE', 'WALL', 'NOTHING', 'FRIEND',
    'BUMPED', 'HIT', 'READY', 'CHANCE', 'WIDE', 'NARROW', 'AHEAD', 'LEFT', 'RIGHT', 'BEHIND',
    'SET', 'FOR', 'TO', 'STEP', 'NEXT',
]);

class SimpleError extends Error {
    constructor(line, message) {
        super(`Line ${line}: ${message}`);
        this.name = 'Mistake';
    }
}

// Split a line into words, numbers, signs and brackets
function simpleWords(text) {
    return text.match(/<=|>=|<>|!=|==|[<>=]|\d+(\.\d+)?|\.\d+|[A-Za-z_][A-Za-z_0-9]*|\S/g) || [];
}

// ---------- Turning text into steps ----------

function simpleCompile(source) {
    const steps = [];         // { line, command }
    const labels = {};        // name -> index into steps
    const gotos = [];         // to check every GOTO has a label
    const fors = [];          // FORs still waiting for their NEXT
    const variables = { set: {}, used: [] };   // to catch misspelled variable names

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
        const reader = { words, at: 0, line, text, variables };
        const command = readCommand(reader, gotos, true);
        if (reader.at < words.length) {
            throw new SimpleError(line, `I don't understand "${words.slice(reader.at).join(' ')}" at the end.`);
        }
        if (command.type === 'for') fors.push(steps.length);
        if (command.type === 'next') {
            const open = fors.pop();
            if (open === undefined) throw new SimpleError(line, 'there\'s a NEXT without a FOR above it.');
            const loop = steps[open].command;
            if (command.name && command.name !== loop.name) {
                throw new SimpleError(line, `NEXT ${command.display} doesn't match FOR ${loop.display} (line ${steps[open].line}).`);
            }
            command.name = loop.name;
            command.forAt = open;
            loop.nextAt = steps.length;
        }
        steps.push({ line, command });
    });

    if (fors.length) {
        const open = steps[fors.pop()];
        throw new SimpleError(open.line, `FOR ${open.command.display} needs a NEXT ${open.command.display} below it, to end the loop.`);
    }
    for (const g of gotos) {
        if (!(g.label in labels)) throw new SimpleError(g.line, `GOTO ${g.name}: there's no spot called "${g.name}:" in the program.`);
    }
    for (const u of variables.used) {
        if (!(u.name in variables.set)) {
            const close = Object.keys(variables.set).find(k => simpleDistance(k, u.name) <= 2);
            throw new SimpleError(u.line, `"${u.display}" is used, but never SET anywhere. ` +
                (close ? `Did you mean ${variables.set[close]}?` : `Give it a value first, like SET ${u.display} = 0.`));
        }
    }
    return { steps, labels, vars: {}, names: variables.set };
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
function isNumber(r) {
    const w = r.words[r.at];
    return w !== undefined && !isNaN(Number(w));
}
const isName = w => w !== undefined && /^[A-Za-z_]/.test(w);

// A variable name, for SET and FOR
function readVariableName(r, what) {
    const raw = r.words[r.at];
    if (!isName(raw)) throw new SimpleError(r.line, `${what} needs a variable name, like ${what} count = 0.`);
    const up = raw.toUpperCase();
    if (up in SIMPLE_BUILT_IN) throw new SimpleError(r.line, `${up} is the robot's own number, so it can't be changed. Pick another name.`);
    if (SIMPLE_KEYWORDS.has(up) || up in SIMPLE_SAME_AS) throw new SimpleError(r.line, `"${raw}" is a command word, so it can't be a variable name. Pick another name.`);
    r.at++;
    if (!(up in r.variables.set)) r.variables.set[up] = raw;
    return { name: up, display: raw };
}

function expectEquals(r, what) {
    if (r.words[r.at] !== '=' && r.words[r.at] !== '==') throw new SimpleError(r.line, `${what} needs an = sign, like ${what} count = 0.`);
    r.at++;
}

// Is there a number (or something that works one out) next?
function startsValue(r) {
    const w = r.words[r.at];
    if (w === undefined) return false;
    if (isNumber(r) || w === '-' || w === '(') return true;
    if (!isName(w)) return false;
    const up = w.toUpperCase();
    return up in SIMPLE_BUILT_IN || !(SIMPLE_KEYWORDS.has(up) || up in SIMPLE_SAME_AS);
}

// Maths: numbers, variables, + - * / and brackets ( * and / go first )
function readExpression(r) {
    let value = readProduct(r);
    while (r.words[r.at] === '+' || r.words[r.at] === '-') {
        const sign = r.words[r.at++];
        value = { type: 'math', sign, a: value, b: readProduct(r) };
    }
    return value;
}
function readProduct(r) {
    let value = readValue(r);
    while (r.words[r.at] === '*' || r.words[r.at] === '/') {
        const sign = r.words[r.at++];
        value = { type: 'math', sign, a: value, b: readValue(r) };
    }
    return value;
}
function readValue(r) {
    const w = r.words[r.at];
    if (w === undefined) throw new SimpleError(r.line, 'a number is missing at the end.');
    if (isNumber(r)) { r.at++; return { type: 'number', value: Number(w) }; }
    if (w === '-') { r.at++; return { type: 'minus', of: readValue(r) }; }
    if (w === '(') {
        r.at++;
        const inside = readExpression(r);
        if (r.words[r.at] !== ')') throw new SimpleError(r.line, 'a bracket "(" was opened but not closed with ")".');
        r.at++;
        return inside;
    }
    if (isName(w)) {
        const up = w.toUpperCase();
        if (up in SIMPLE_BUILT_IN) { r.at++; return { type: 'built-in', name: up }; }
        if (SIMPLE_KEYWORDS.has(up) || up in SIMPLE_SAME_AS) throw new SimpleError(r.line, `a number or variable was expected, but found the command word "${w}".`);
        r.at++;
        r.variables.used.push({ name: up, display: w, line: r.line });
        return { type: 'variable', name: up };
    }
    throw new SimpleError(r.line, `a number was expected, but found "${w}".`);
}

function readCommand(r, gotos, ownLine) {
    // "count = count + 1" works as well as "SET count = count + 1"
    if (isName(r.words[r.at]) && (r.words[r.at + 1] === '=' || r.words[r.at + 1] === '==')
        && !SIMPLE_KEYWORDS.has(r.words[r.at].toUpperCase())) {
        const v = readVariableName(r, 'SET');
        expectEquals(r, 'SET');
        return { type: 'set', name: v.name, value: readExpression(r) };
    }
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
            const degrees = startsValue(r) ? readExpression(r) : { type: 'number', value: SIMPLE_DEFAULT_TURN };
            return { type: 'turn', degrees, side: side === 'LEFT' ? -1 : 1 };
        }
        case 'FIRE':
            return { type: 'fire' };
        case 'WAIT':
            return { type: 'wait' };
        case 'SCAN': {
            let kind = 'wide';
            if (peek(r) === 'WIDE' || peek(r) === 'NARROW') kind = take(r).toLowerCase();
            let angle = { type: 'number', value: 0 }, side = 1;
            const where = peek(r);
            if (where === 'AHEAD') { r.at++; }
            else if (where === 'BEHIND') { r.at++; angle = { type: 'number', value: 180 }; }
            else if (where === 'LEFT' || where === 'RIGHT') {
                r.at++;
                angle = startsValue(r) ? readExpression(r) : { type: 'number', value: 90 };
                side = where === 'LEFT' ? -1 : 1;
            } else if (startsValue(r)) {
                angle = readExpression(r);
            }
            if (peek(r) === 'WIDE' || peek(r) === 'NARROW') kind = take(r).toLowerCase();   // "SCAN LEFT NARROW"
            return { type: 'scan', kind, angle, side };
        }
        case 'SET': {
            const v = readVariableName(r, 'SET');
            expectEquals(r, 'SET');
            return { type: 'set', name: v.name, value: readExpression(r) };
        }
        case 'FOR': {
            if (!ownLine) throw new SimpleError(r.line, 'FOR needs a line of its own (it can\'t go after THEN or ELSE).');
            const v = readVariableName(r, 'FOR');
            expectEquals(r, 'FOR');
            const from = readExpression(r);
            if (take(r) !== 'TO') throw new SimpleError(r.line, 'FOR needs TO, like FOR a = 1 TO 10.');
            const to = readExpression(r);
            let by = { type: 'number', value: 1 };
            if (peek(r) === 'STEP') { r.at++; by = readExpression(r); }
            return { type: 'for', name: v.name, display: v.display, from, to, by, nextAt: null };
        }
        case 'NEXT': {
            if (!ownLine) throw new SimpleError(r.line, 'NEXT needs a line of its own (it can\'t go after THEN or ELSE).');
            const raw = r.words[r.at];
            if (isName(raw)) { r.at++; return { type: 'next', name: raw.toUpperCase(), display: raw }; }
            return { type: 'next', name: null };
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
            const then = readCommand(r, gotos, false);
            let otherwise = null;
            if (peek(r) === 'ELSE') {
                r.at++;
                otherwise = readCommand(r, gotos, false);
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
    const known = ['FORWARD', 'MOVE', 'BACK', 'TURN', 'FIRE', 'SHOOT', 'WAIT', 'SCAN', 'IF', 'GOTO', 'SAY', 'SEE', 'THEN', 'ELSE',
        'SET', 'LET', 'FOR', 'NEXT', 'STEP'];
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

// Conditions: SEE ENEMY, DISTANCE < 25, count >= 3, READY, NOT ..., ... AND ..., ... OR ..., ( ... )
// AND and OR are worked out from left to right; brackets change the order.
function readCondition(r) {
    let test = readTest(r);
    while (peek(r) === 'AND' || peek(r) === 'OR') {
        const join = take(r);
        test = { type: join.toLowerCase(), a: test, b: readTest(r) };
    }
    return test;
}

const SIMPLE_SIGNS = ['<', '>', '<=', '>=', '=', '==', '<>', '!='];

function readTest(r) {
    const word = peek(r);
    switch (word) {
        case 'NOT':
            r.at++;
            return { type: 'not', test: readTest(r) };
        case '(': {
            // Brackets either group checks: (SEE OBSTACLE OR SEE WALL) AND ...
            // or are part of the maths: (a + 5) * 2 > 20. Try checks first.
            const start = r.at, usedBefore = r.variables.used.length;
            try {
                r.at++;
                const inside = readCondition(r);
                if (r.words[r.at] === ')' && !SIMPLE_SIGNS.includes(r.words[r.at + 1])
                    && !['+', '-', '*', '/'].includes(r.words[r.at + 1])) {
                    r.at++;
                    return inside;
                }
            } catch (e) { /* not checks: try it as maths below */ }
            r.at = start;
            r.variables.used.length = usedBefore;
            return readComparison(r);
        }
        case 'SEE': {
            r.at++;
            const thing = take(r);
            const things = { ENEMY: 'enemy', OBSTACLE: 'obstacle', WALL: 'wall', NOTHING: 'nothing', FRIEND: 'friend' };
            if (!(thing in things)) throw new SimpleError(r.line, 'SEE needs ENEMY, OBSTACLE, WALL or NOTHING.');
            return { type: 'see', thing: things[thing] };
        }
        case 'BUMPED': r.at++; return { type: 'bumped' };
        case 'HIT': r.at++; return { type: 'hit' };
        case 'READY': r.at++; return { type: 'ready' };
        case 'CHANCE': r.at++; return { type: 'chance', percent: readExpression(r) };
        default:
            if (!startsValue(r)) {
                throw new SimpleError(r.line, `"${word === undefined ? '' : r.words[r.at]}" isn't something IF can check. Try SEE ENEMY, DISTANCE < 25, READY, BUMPED, HIT, HEALTH < 50, count > 3 or CHANCE 20.`);
            }
            return readComparison(r);
    }
}

// Two numbers compared: DISTANCE < 25, count >= 3, a + 10 = b
function readComparison(r) {
    const first = r.words[r.at];
    const a = readExpression(r);
    const sign = r.words[r.at];
    if (!SIMPLE_SIGNS.includes(sign)) {
        if (a.type === 'variable' && !(a.name in r.variables.set)) {
            r.variables.used.pop();
            throw new SimpleError(r.line, `"${first}" isn't something IF can check. ${simpleSuggest(first.toUpperCase())}`);
        }
        throw new SimpleError(r.line, `${first.toUpperCase()} needs a comparison, like ${first.toUpperCase()} < 25.`);
    }
    r.at++;
    return { type: 'compare', a, sign, b: readExpression(r) };
}

// ---------- Running one turn ----------

// Runs the program from the top until it reaches an action.
//   robot: the same robot the JavaScript programs get (scan, move, ...)
// Variables live in program.vars, so they last from turn to turn.
// Returns { line } of the action that ended the turn (or null if none).
function simpleRunTurn(program, robot, warn) {
    let last = { what: 'nothing', distance: null };   // the latest radar look
    let at = 0;
    let done = null;
    const vars = program.vars;
    const loops = {};                                  // FOR loops running now: where they end and their STEP

    // Work out a number. null means "no number" (like DISTANCE when the radar saw nothing).
    function value(e) {
        switch (e.type) {
            case 'number': return e.value;
            case 'variable': return vars[e.name] || 0;
            case 'minus': { const v = value(e.of); return v === null ? null : -v; }
            case 'built-in':
                switch (e.name) {
                    case 'DISTANCE': return last.distance;
                    case 'HEALTH': return robot.health;
                    case 'X': return robot.x;
                    case 'Y': return robot.y;
                    case 'HEADING': return robot.heading;
                    case 'TURN': return robot.turnNumber;
                    case 'RELOAD': return robot.reload;
                }
                return null;
            case 'math': {
                const a = value(e.a), b = value(e.b);
                if (a === null || b === null) return null;
                switch (e.sign) {
                    case '+': return a + b;
                    case '-': return a - b;
                    case '*': return a * b;
                    default: return b === 0 ? 0 : a / b;    // dividing by 0 gives 0, not an error
                }
            }
        }
        return null;
    }

    function check(test) {
        switch (test.type) {
            case 'not': return !check(test.test);
            case 'and': return check(test.a) && check(test.b);
            case 'or': return check(test.a) || check(test.b);
            case 'see': return last.what === test.thing;
            case 'bumped': return robot.bumped;
            case 'hit': return robot.hit;
            case 'ready': return robot.reload === 0;
            case 'chance': return Math.random() * 100 < (value(test.percent) || 0);
            case 'compare': {
                const a = value(test.a), b = value(test.b);
                if (a === null || b === null) return false;   // nothing seen: no distance to compare
                switch (test.sign) {
                    case '<': return a < b;
                    case '>': return a > b;
                    case '<=': return a <= b;
                    case '>=': return a >= b;
                    case '=': case '==': return a === b;
                    default: return a !== b;
                }
            }
        }
        return false;
    }

    const stillGoing = (v, loop) => loop.by >= 0 ? v <= loop.to : v >= loop.to;

    // Do one command. Returns 'action', a step number to jump to, or null to go on.
    function run(command, line, here) {
        switch (command.type) {
            case 'move': robot.move(command.steps); done = { line }; return 'action';
            case 'turn': robot.turn((value(command.degrees) || 0) * command.side); done = { line }; return 'action';
            case 'fire': robot.fire(); done = { line }; return 'action';
            case 'wait': robot.wait(); done = { line }; return 'action';
            case 'scan': last = robot.scan((value(command.angle) || 0) * command.side, command.kind); return null;
            case 'set': { const v = value(command.value); vars[command.name] = v === null ? 0 : v; return null; }
            case 'for': {
                const from = value(command.from);
                const loop = { to: value(command.to), by: value(command.by) };
                if (loop.by === null || loop.by === 0) loop.by = 1;
                vars[command.name] = from === null ? 0 : from;
                loops[here] = loop;
                if (loop.to === null || !stillGoing(vars[command.name], loop)) return command.nextAt + 1;   // nothing to do
                return null;
            }
            case 'next': {
                const loop = loops[command.forAt];
                if (!loop) return null;                       // got here without passing its FOR: just go on
                vars[command.name] = (vars[command.name] || 0) + loop.by;
                if (stillGoing(vars[command.name], loop)) return command.forAt + 1;
                delete loops[command.forAt];
                return null;
            }
            case 'say':
                robot.log(command.text + (last.what !== 'nothing' ? `  (radar: ${last.what} at ${last.distance})` : ''));
                return null;
            case 'goto': return program.labels[command.label];
            case 'if': {
                const branch = check(command.test) ? command.then : command.otherwise;
                return branch ? run(branch, line, here) : null;
            }
        }
        return null;
    }

    for (let count = 0; count < SIMPLE_MAX_STEPS; count++) {
        if (at >= program.steps.length) return null;          // reached the end: the robot waits
        const step = program.steps[at];
        const result = run(step.command, step.line, at);
        if (result === 'action') return done;
        at = typeof result === 'number' ? result : at + 1;
    }
    warn(`Your program ran ${SIMPLE_MAX_STEPS} lines without reaching an action (FORWARD, BACK, TURN, FIRE or WAIT). Is a GOTO or a loop going round in a circle?`);
    return null;
}

// The variables and their values, for showing while you Step: "count=3, a=-20"
function simpleShowVariables(program) {
    return Object.keys(program.names)
        .map(name => `${program.names[name]}=${Math.round((program.vars[name] || 0) * 100) / 100}`)
        .join(', ');
}

if (typeof module !== 'undefined') module.exports = { simpleCompile, simpleRunTurn, simpleShowVariables };
