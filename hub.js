// ---------------------------------------------------------------
// Lunchtime Games hub
//
// Signs a player in once (see shared/players.js), then shows each game
// in its own tab. Each game is its own little web page inside a frame,
// so the games can't get in each other's way. They all read the signed-in
// player from the same shared player file.
// ---------------------------------------------------------------
const GAMES = {
    'solitaire':    'games/solitaire/index.html',
    'lunar-lander': 'games/lunar-lander/index.html',
    'tank-wars':    'games/tank-wars/index.html',
    'maze':         'games/maze/index.html',
    'code-bots':    'games/code-bots/index.html',
};
const LAST_TAB_KEY = 'lunchtime.lastTab';

const gameArea = document.getElementById('game-area');
const signIn = document.getElementById('sign-in');
const signInError = document.getElementById('sign-in-error');
const nameInput = document.getElementById('new-player-input');
const cancelButton = document.getElementById('cancel-sign-in');

const frames = {}; // game id -> its frame, once it has been opened
let currentTab = null;

// ---------- Tabs ----------
function showTab(gameId) {
    currentTab = gameId;
    localStorage.setItem(LAST_TAB_KEY, gameId);

    // Open the game the first time its tab is picked
    if (!frames[gameId]) {
        const frame = document.createElement('iframe');
        frame.src = GAMES[gameId];
        frame.title = gameId;
        frame.allow = 'accelerometer; gyroscope; fullscreen'; // the Maze reads the phone's tilt
        frame.addEventListener('load', () => { if (currentTab === gameId) focusGame(); });
        gameArea.appendChild(frame);
        frames[gameId] = frame;
    }

    document.querySelectorAll('.game-tab').forEach(tab =>
        tab.classList.toggle('active', tab.dataset.game === gameId));
    Object.entries(frames).forEach(([id, frame]) =>
        frame.classList.toggle('active', id === gameId));
    focusGame();
}

// Send the keyboard (arrow keys, space) to the game in front
function focusGame() {
    const frame = frames[currentTab];
    if (!frame || !signIn.classList.contains('hidden')) return;
    frame.focus();
    if (frame.contentWindow) frame.contentWindow.focus();
}

document.querySelectorAll('.game-tab').forEach(tab =>
    tab.addEventListener('click', () => showTab(tab.dataset.game)));

// ---------- Sign-in ----------
function setPlayer(name) {
    LunchtimePlayers.setCurrent(name);
    document.getElementById('player-name').textContent = name;
    signIn.classList.add('hidden');
    // Reload the games that are already open, so they pick up the new player
    Object.values(frames).forEach(frame => { frame.src = frame.src; });
    if (!currentTab) showTab(localStorage.getItem(LAST_TAB_KEY) in GAMES ? localStorage.getItem(LAST_TAB_KEY) : 'lunar-lander');
    else focusGame();
}

async function showSignIn() {
    signInError.textContent = '';
    nameInput.value = '';
    // Someone already signed in can back out without switching
    cancelButton.classList.toggle('hidden', !LunchtimePlayers.current());
    signIn.classList.remove('hidden');
    nameInput.focus();

    const list = document.getElementById('player-list');
    list.textContent = 'Loading players…';
    let names;
    try {
        names = await LunchtimePlayers.listNames();
    } catch (error) {
        list.textContent = `Couldn't load the players (${error.message}). Check the internet and try again.`;
        return;
    }
    list.textContent = names.length ? '' : "No players yet — you'll be the first!";
    names.forEach(name => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = name; // textContent keeps odd names harmless
        button.addEventListener('click', () => setPlayer(name));
        list.appendChild(button);
    });
}

document.getElementById('new-player-form').addEventListener('submit', async e => {
    e.preventDefault(); // stay on this page instead of reloading it
    const { error, name } = await LunchtimePlayers.add(nameInput.value);
    if (error) signInError.textContent = error;
    else setPlayer(name);
});

document.getElementById('switch-player-btn').addEventListener('click', e => {
    e.target.blur();
    showSignIn();
});

cancelButton.addEventListener('click', () => {
    signIn.classList.add('hidden');
    focusGame();
});

// A game's own "Switch" button asks the hub to show the sign-in screen
window.addEventListener('message', e => {
    // Only listen to our own games' frames
    if (!Object.values(frames).some(frame => frame.contentWindow === e.source)) return;
    if (e.data && e.data.type === 'switch-player') showSignIn();
});

// ---------- Full screen ----------
// A ⛶ button hides the browser's bars. Android phones and computers allow
// this; iPhones don't, so there the button stays hidden and "Add to Home
// Screen" is the way to play full screen. Once the site is opened from a
// home-screen icon it's already full screen, so the button isn't needed.
const fullscreenButton = document.getElementById('fullscreen-btn');
const openedFromHomeScreen = window.matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches
    || window.navigator.standalone === true; // iPhone
if (document.fullscreenEnabled && !openedFromHomeScreen) {
    fullscreenButton.classList.remove('hidden');
}
fullscreenButton.addEventListener('click', async e => {
    e.target.blur();
    try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    } catch (error) {
        console.error('Full screen not allowed:', error);
    }
    focusGame();
});
document.addEventListener('fullscreenchange', () => {
    fullscreenButton.title = document.fullscreenElement ? 'Leave full screen' : 'Full screen';
    fullscreenButton.classList.toggle('on', !!document.fullscreenElement);
});

// ---------- Start ----------
const signedIn = LunchtimePlayers.current();
if (signedIn) setPlayer(signedIn);
else showSignIn();
