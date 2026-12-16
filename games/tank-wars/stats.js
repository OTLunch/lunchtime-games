// =============================================================
//  PLAYER STATS (Lunchtime Games version)
//
//  Players are the site's shared players (see ../../shared/players.js).
//  This file keeps Tank Wars' own numbers for each of them, under the
//  game id 'tank-wars', and draws the Top Players scoreboard.
// =============================================================
const TANK_GAME_ID = 'tank-wars';
const LEVEL_NAMES = ['', 'Rookie', 'Easy', 'Normal', 'Hard', 'Ace'];

function newRecord() {
  return { wins: 0, losses: 0, ties: 0 };
}

function newTankStats() {
  return {
    battles: 0,
    wins: 0,
    losses: 0,
    ties: 0,
    vsComputer: { 1: newRecord(), 2: newRecord(), 3: newRecord(), 4: newRecord(), 5: newRecord() },
    twoPlayer: newRecord(),   // the signed-in player is the left tank
    online: newRecord(),
    bestLevelBeaten: 0,       // toughest computer level beaten (0 = none yet)
  };
}

// Fill in anything missing, so older saved records still work
function withDefaults(saved) {
  const s = { ...newTankStats(), ...saved };
  s.vsComputer = { ...newTankStats().vsComputer, ...(saved && saved.vsComputer) };
  return s;
}

// The signed-in player's name, or null when nobody is signed in
// (for example, when this page is opened on its own)
function signedInPlayer() {
  return typeof LunchtimePlayers === 'undefined' ? null : LunchtimePlayers.current();
}

// Save one finished battle.
//   mode:   '1p', '2p' or 'online'
//   result: 'win', 'loss' or 'tie' (for the signed-in player)
//   level:  the computer's level (1 Player only)
async function recordBattle(mode, result, level) {
  const name = signedInPlayer();
  if (!name) return;
  const key = { win: 'wins', loss: 'losses', tie: 'ties' }[result];
  await LunchtimePlayers.updateStats(TANK_GAME_ID, name, (saved) => {
    const s = withDefaults(saved);
    s.battles += 1;
    s[key] += 1;
    if (mode === '1p') {
      s.vsComputer[level][key] += 1;
      if (result === 'win') s.bestLevelBeaten = Math.max(s.bestLevelBeaten, level);
    } else if (mode === '2p') {
      s.twoPlayer[key] += 1;
    } else if (mode === 'online') {
      s.online[key] += 1;
    }
    return s;
  });
}

// Wins out of all battles, 0 to 100
function winPercent(s) {
  return s.battles ? (s.wins / s.battles) * 100 : 0;
}

// Everyone who has played at least one battle, most wins first
async function tankScoreboard() {
  const everyone = await LunchtimePlayers.allStats(TANK_GAME_ID);
  return everyone
    .filter((p) => p.stats && p.stats.battles > 0)
    .map((p) => ({ name: p.name, ...withDefaults(p.stats) }))
    .sort((a, b) => b.wins - a.wins || winPercent(b) - winPercent(a) || a.name.localeCompare(b.name));
}

// ---------- The Top Players screen ----------
const MIN_BATTLES_FOR_PERCENT = 3; // so one lucky win doesn't top "Best Win %"

const TOP5_LISTS = [
  { title: 'Most Wins',          include: (p) => p.wins > 0,            value: (p) => p.wins,            show: (v) => v },
  { title: 'Best Win %',         include: (p) => p.battles >= MIN_BATTLES_FOR_PERCENT, value: winPercent, show: (v) => v.toFixed(0) + '%' },
  { title: 'Toughest Computer Beaten', include: (p) => p.bestLevelBeaten > 0,
    value: (p) => p.bestLevelBeaten * 1000 + p.vsComputer[p.bestLevelBeaten].wins, // ties broken by wins at that level
    show: (v) => LEVEL_NAMES[Math.floor(v / 1000)] + ' ×' + (v % 1000) },
  { title: 'Most Online Wins',   include: (p) => p.online.wins > 0,     value: (p) => p.online.wins,     show: (v) => v },
  { title: 'Most Battles',       include: (p) => p.battles > 0,         value: (p) => p.battles,         show: (v) => v },
];

function cell(tag, text, className) {
  const el = document.createElement(tag);
  el.textContent = text; // textContent keeps odd names harmless
  if (className) el.className = className;
  return el;
}

async function showScoreboard() {
  const me = signedInPlayer();
  const rows = document.getElementById('score-rows');
  const grid = document.getElementById('top5-grid');
  const status = document.getElementById('score-status');
  rows.innerHTML = '';
  grid.innerHTML = '';
  status.textContent = 'Loading…';
  hideAllOverlays();
  show(document.getElementById('scores'));

  let players;
  try {
    players = await tankScoreboard();
  } catch (error) {
    status.textContent = "Couldn't load the scores: " + error.message;
    return;
  }
  status.textContent = players.length ? '' : 'No battles saved yet. Play one!';

  // Who leads each column? (gets a ⭐, like Lunar Lander's board; ties all get one)
  const most = (value) => Math.max(0, ...players.map(value));
  const top = {
    battles: most((p) => p.battles),
    wins: most((p) => p.wins),
    percent: most((p) => (p.battles >= MIN_BATTLES_FOR_PERCENT ? winPercent(p) : 0)),
    level: most((p) => p.bestLevelBeaten),
    online: most((p) => p.online.wins),
  };
  const star = (value, best) => (best > 0 && value === best ? ' ⭐' : '');

  // All Players table
  players.forEach((p, i) => {
    const tr = document.createElement('tr');
    if (p.name === me) tr.className = 'me';
    const pct = winPercent(p);
    [
      i + 1,
      p.name,
      p.battles + star(p.battles, top.battles),
      p.wins + star(p.wins, top.wins),
      p.losses,
      p.ties,
      p.battles ? pct.toFixed(0) + '%' + (p.battles >= MIN_BATTLES_FOR_PERCENT ? star(pct, top.percent) : '') : '—',
      p.bestLevelBeaten ? p.bestLevelBeaten + ' · ' + LEVEL_NAMES[p.bestLevelBeaten] + star(p.bestLevelBeaten, top.level) : '—',
      p.online.wins + ' – ' + p.online.losses + star(p.online.wins, top.online),
    ].forEach((v) => tr.appendChild(cell('td', v)));
    rows.appendChild(tr);
  });

  // Top 5 lists
  const medals = ['🥇', '🥈', '🥉', '4.', '5.'];
  TOP5_LISTS.forEach((list) => {
    const ranked = players
      .filter(list.include)
      .sort((a, b) => list.value(b) - list.value(a) || a.name.localeCompare(b.name))
      .slice(0, 5);
    const card = cell('div', '', 'top5-card');
    card.appendChild(cell('h3', list.title));
    const ol = document.createElement('ol');
    if (!ranked.length) ol.appendChild(cell('li', 'No one yet', 'empty'));
    ranked.forEach((p, i) => {
      const li = document.createElement('li');
      if (p.name === me) li.className = 'me';
      li.append(cell('span', medals[i] + ' ' + p.name), cell('span', list.show(list.value(p))));
      ol.appendChild(li);
    });
    card.appendChild(ol);
    grid.appendChild(card);
  });
}

// Switch between the "Top 5" lists and the "All Players" table
function showScoreTab(which) {
  document.getElementById('view-top5').classList.toggle('hidden', which !== 'top5');
  document.getElementById('view-all').classList.toggle('hidden', which !== 'all');
  document.getElementById('tab-top5').classList.toggle('active', which === 'top5');
  document.getElementById('tab-all').classList.toggle('active', which === 'all');
}
