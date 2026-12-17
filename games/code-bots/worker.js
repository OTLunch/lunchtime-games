// =============================================================
//  CODE BOTS: a robot's brain
//
//  Each robot's program runs here, in its own "worker" (a separate
//  little program the browser runs on the side). If a program gets
//  stuck in an endless loop, only its worker freezes: the game notices,
//  stops that worker, and carries on.
//
//  Every turn the game sends what the arena looks like now; we run the
//  player's onTurn(robot) and send back the one action it chose.
// =============================================================
importScripts('engine.js', 'simple.js');

(() => {
    // Kept inside this wrapper, so the player's program can't peek at the map
    let grid = null;
    let onTurn = null;      // a JavaScript program
    let simple = null;      // a simple-commands program

    // new Function() adds a few lines in front of the player's code, so
    // line numbers in error messages need adjusting to match the editor
    const LINES_ADDED = 3;

    // "ReferenceError: spead is not defined (line 12)"
    function explain(error) {
        const match = String(error && error.stack || '').match(/<anonymous>:(\d+):(\d+)/);
        const line = match ? Number(match[1]) - LINES_ADDED : null;
        const what = error && error.name ? `${error.name}: ${error.message}` : String(error);
        return line && line > 0 ? `${what} (line ${line})` : what;
    }

    function show(value) {
        if (typeof value === 'string') return value;
        try { return JSON.stringify(value); } catch { return String(value); }
    }

    function load(code, language) {
        onTurn = null;
        simple = null;
        if (language === 'simple') {
            try {
                simple = simpleCompile(code);
                if (!simple.steps.length) return 'Your program has no commands yet.';
                return null;
            } catch (error) {
                return error.message;
            }
        }
        try {
            const make = new Function('"use strict";\n' + code + '\n;return typeof onTurn === "function" ? onTurn : null;');
            onTurn = make();
            if (!onTurn) return 'Your program needs a function called onTurn(robot). The game calls it every turn.';
            return null;
        } catch (error) {
            onTurn = null;
            return explain(error);
        }
    }

    function playTurn(state) {
        const me = state.robots.find(r => r.id === state.me);
        const logs = [];
        const scans = [];
        let action = null;
        let scansLeft = CB.SCANS_PER_TURN;

        // Messages for the player, at most 20 a turn (so a runaway program can't flood the screen)
        const note = (entry) => {
            if (logs.length < 20) logs.push(entry);
            else if (logs.length === 20) logs.push({ warn: true, text: '(more messages this turn were left out)' });
        };

        const choose = (chosen) => {
            if (action) {
                note({ warn: true, text: `Only one action per turn: ${chosen.type}() was ignored because you already chose ${action.type}().` });
                return;
            }
            action = chosen;
        };

        // What the player's program can see and do
        const robot = Object.freeze({
            x: Math.round(me.x * 100) / 100,
            y: Math.round(me.y * 100) / 100,
            heading: Math.round(me.heading * 100) / 100,
            health: me.health,
            reload: me.reload,
            bumped: me.bumped,
            hit: me.hit,
            turnNumber: state.turn,
            get scansLeft() { return scansLeft; },

            scan(angle = 0, kind = 'wide') {
                if (kind !== 'wide' && kind !== 'narrow') {
                    note({ warn: true, text: `scan(): the kind must be 'wide' or 'narrow', not ${show(kind)}. Using 'wide'.` });
                    kind = 'wide';
                }
                if (scansLeft <= 0) {
                    note({ warn: true, text: `No radar left this turn (${CB.SCANS_PER_TURN} looks per turn).` });
                    return { what: 'nothing', distance: null };
                }
                scansLeft--;
                const result = cbScan(grid, state.robots, me, Number(angle) || 0, kind);
                scans.push({ angle: Number(angle) || 0, kind, what: result.what });
                return result;
            },
            move(steps = 1) { choose({ type: 'move', steps: Number(steps) }); },
            turn(degrees) { choose({ type: 'turn', degrees: Number(degrees) }); },
            fire() { choose({ type: 'fire' }); },
            wait() { choose({ type: 'wait' }); },
            log(...things) {
                note({ text: things.map(show).join(' ') });
            },
        });

        let actionLine = null, vars = '';
        if (simple) {
            const done = simpleRunTurn(simple, robot, text => note({ warn: true, text }));
            actionLine = done && done.line;
            vars = simpleShowVariables(simple);
        } else if (onTurn) {
            try {
                onTurn(robot);
            } catch (error) {
                note({ error: true, text: explain(error) });
            }
        }
        return { action: action || { type: 'wait' }, actionLine, vars, logs, scans };
    }

    self.onmessage = (e) => {
        const m = e.data;
        if (m.type === 'load') {
            grid = m.grid;
            postMessage({ type: 'loaded', error: load(m.code, m.language) });
        } else if (m.type === 'turn') {
            postMessage({ type: 'turn', turn: m.state.turn, ...playTurn(m.state) });
        }
    };
})();
