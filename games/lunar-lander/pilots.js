// ---------------------------------------------------------------
// Pilot records (Lunchtime Games version)
//
// Pilots are the site's shared players (see ../../shared/players.js).
// This file only keeps Lunar Lander's own numbers for each of them,
// under the game id 'lunar-lander'. The rest of game.js calls these
// functions exactly as before.
// ---------------------------------------------------------------
const LANDER_GAME_ID = 'lunar-lander';

function newPilotStats() {
    return {
        tries: 0,
        landings: 0,
        crashes: 0,
        bestHorizontal: null,   // lowest sideways speed on a safe landing (ft/s)
        bestVertical: null,     // lowest downward speed on a safe landing (ft/s)
        bestScore: null,        // highest score on a safe landing (saved since 2026-12-17)
    };
}

// Every player on the site, with their Lunar Lander numbers
// (all zeros for someone who hasn't flown yet)
async function loadPilots() {
    const everyone = await LunchtimePlayers.allStats(LANDER_GAME_ID);
    return everyone.map(({ name, stats }) => ({ name, ...newPilotStats(), ...stats }));
}

// Add a new pilot. Returns an error message, or null if it worked.
async function addPilot(rawName) {
    const { error } = await LunchtimePlayers.add(rawName);
    return error || null;
}

// Save the result of one flight. Only safe landings can set a best speed.
// Returns which personal bests were just beaten.
async function recordFlight(name, { landed, horizontal, vertical, score }) {
    // Keep one decimal place, the same as shown on screen
    horizontal = Math.round(horizontal * 10) / 10;
    vertical = Math.round(vertical * 10) / 10;

    const result = { newBestHorizontal: false, newBestVertical: false, newBestScore: false };
    await LunchtimePlayers.updateStats(LANDER_GAME_ID, name, saved => {
        const pilot = { ...newPilotStats(), ...saved };
        pilot.tries += 1;
        if (landed) {
            pilot.landings += 1;
            if (pilot.bestHorizontal === null || horizontal < pilot.bestHorizontal) {
                pilot.bestHorizontal = horizontal;
                result.newBestHorizontal = true;
            }
            if (pilot.bestVertical === null || vertical < pilot.bestVertical) {
                pilot.bestVertical = vertical;
                result.newBestVertical = true;
            }
            if (pilot.bestScore === null || score > pilot.bestScore) {
                pilot.bestScore = score;
                result.newBestScore = true;
            }
        } else {
            pilot.crashes += 1;
        }
        return pilot;
    });
    return result;
}

// Percentage of tries that were safe landings (0 to 100)
function safePercent(pilot) {
    return pilot.tries ? (pilot.landings / pilot.tries) * 100 : 0;
}

// Pilots who have flown at least once, best safe-landing percentage first
// (players who only play the other games are left off this scoreboard)
async function pilotsForScoreboard() {
    const pilots = (await loadPilots()).filter(p => p.tries > 0);
    return pilots.sort((a, b) =>
        safePercent(b) - safePercent(a) || b.landings - a.landings || a.name.localeCompare(b.name));
}
