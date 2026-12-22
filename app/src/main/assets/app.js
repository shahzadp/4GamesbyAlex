// =======================================================
// 4 Games by Alex - Logic & Mobile Interactions
// Fast, lightweight, solid filled chess pieces & castling
// =======================================================

// --- State Management ---
const state = {
  currentPage: 'main',
  soundEnabled: true,
};

// --- Lazy game boot -------------------------------------------------
//
// The three games used to be fully initialised inside DOMContentLoaded,
// before the home screen could paint. Between them they build a 64-square
// chess board, wire every Flappy input, read pet save data, parse settings
// and render a first frame - all on the same thread that still has to lay
// out the launcher. On a phone that showed up as a home screen that was
// visible but briefly unresponsive.
//
// Each game is now initialised on first use, and all three are warmed up
// during idle time after the first paint. Opening a game before the warm-up
// reaches it simply initialises it on the spot, so there is no window in
// which a card does nothing.
const gameBoot = {
  flappy: { ready: false, init: () => flappyGame.init() },
  chess: { ready: false, init: () => chessGame.init() },
  pet: { ready: false, init: () => setupVirtualPet() }
};

function initGameNow(name) {
  const boot = gameBoot[name];
  if (!boot || boot.ready) return;
  // Marked first: a game that throws must not be retried on every visit.
  boot.ready = true;
  try {
    boot.init();
  } catch (error) {
    console.error('Failed to initialise ' + name, error);
  }
}

function ensureGameReady(name) {
  // The pet settings page lives under the pet's own setup: arriving on it
  // directly (a deep link or a restored hash) must still build the pet page's
  // wiring, or the gear, memories and language picker would all be inert.
  const bootName = name === 'pet-settings' ? 'pet' : name;
  if (gameBoot[bootName]) initGameNow(bootName);
}

/* The saved companion name is shown on the home card, so it is applied at boot
 * even though the rest of the pet page is initialised later. Without this the
 * card would read "Virtual Pet" and then swap to the player's chosen name when
 * the idle warm-up reached setupVirtualPet(). */
function applySavedPetName() {
  let name = '';
  try {
    name = (localStorage.getItem('pet_companion_name') || '').trim();
  } catch (error) {
    return;
  }
  if (!name) return;
  const landingName = document.getElementById('landing-pet-name');
  const barName = document.getElementById('bar-pet-name');
  if (landingName) landingName.textContent = name;
  if (barName) barName.textContent = name;
}

// --- Web Audio Synthesizer for Retro & Board Sound FX ---
let audioCtx = null;

function getAudioContext() {
  if (!audioCtx) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (AudioContext) audioCtx = new AudioContext();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
  return audioCtx;
}

function playTone(freq, type = 'sine', duration = 0.15, gainValue = 0.08) {
  if (!state.soundEnabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(gainValue, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch (e) {}
}

function playChessMoveSound(isCapture = false, isCastle = false) {
  if (!state.soundEnabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    if (isCastle) {
      // Dual-step slide tone for castling
      playTone(320, 'sine', 0.1, 0.12);
      setTimeout(() => playTone(440, 'sine', 0.12, 0.12), 80);
      return;
    }

    if (isCapture) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(550, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(220, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.18, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.12);
    } else {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(280, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(140, ctx.currentTime + 0.08);
      gain.gain.setValueAtTime(0.14, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.08);
    }
  } catch(e) {}
}

function playFlapSound() {
  if (!state.soundEnabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(400, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(700, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.12);
  } catch(e) {}
}

function playBarkSound() {
  if (!state.soundEnabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(680, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(340, ctx.currentTime + 0.09);
    gain.gain.setValueAtTime(0.1, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.09);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.09);
  } catch (e) {}
}

function playScoreSound() {
  if (!state.soundEnabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(987, ctx.currentTime);
    osc.frequency.setValueAtTime(1318, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.28);
  } catch(e) {}
}

function playHitSound() {
  if (!state.soundEnabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(260, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(70, ctx.currentTime + 0.25);
    gain.gain.setValueAtTime(0.2, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.25);
  } catch(e) {}
}

function playChime(theme) {
  if (!state.soundEnabled) return;
  const notes = {
    main: [261.63, 329.63, 392.00],
    flappy: [523.25, 659.25, 783.99],
    chess: [349.23, 440.00, 523.25],
    pet: [392.00, 493.88, 587.33]
  };
  const freqs = notes[theme] || notes.main;
  freqs.forEach((freq, idx) => {
    setTimeout(() => {
      playTone(freq, 'sine', 0.2, 0.05);
    }, idx * 50);
  });
}

// --- Navigation & Page Transitions ---

/* Fullscreen is the default for a game.
 *
 * There used to be a button under the game to turn it on and off. A game
 * either fills the screen or it does not, and the player should not have to
 * think about it, so the button is gone and the game takes the screen as
 * soon as it is opened.
 *
 * On Android the system bars are hidden through the native bridge, which
 * needs no gesture from the player. In a browser the fullscreen api does
 * need one, so it is asked for while a tap is being handled; if the browser
 * says no, the game simply stays in the page and everything still works. */
const FULLSCREEN_STAGES = {
  flappy: 'stage-flappy'
};

/* The stage that is filling the screen right now, if any */
let fullscreenStage = null;

function fullscreenStageFor(pageId) {
  const id = FULLSCREEN_STAGES[pageId];
  return id ? document.getElementById(id) : null;
}

/** Puts the game on the whole screen */
function enterFullscreen(stage) {
  if (!stage) return;
  fullscreenStage = stage;
  stage.classList.add('fullscreen-active');

  if (window.AndroidBridge && typeof window.AndroidBridge.enterFullscreen === 'function') {
    document.body.classList.add('android-fullscreen');
    window.AndroidBridge.enterFullscreen();
  } else if (!document.fullscreenElement && !document.webkitFullscreenElement) {
    const request = stage.requestFullscreen
      ? stage.requestFullscreen()
      : stage.webkitRequestFullscreen
        ? stage.webkitRequestFullscreen()
        : null;
    if (request && request.catch) {
      // The browser refused, most likely because it was not asked for
      // during a tap. The game stays where it is.
      request.catch(() => {
        stage.classList.remove('fullscreen-active');
        if (fullscreenStage === stage) fullscreenStage = null;
      });
    }
  }

  // The stage is a different size now, so the canvas has to be measured
  // again once the new layout has settled.
  requestAnimationFrame(() => flappyGame.resize());
}

/** Gives the screen back to the launcher */
function leaveFullscreen() {
  const stage = fullscreenStage;
  fullscreenStage = null;
  if (!stage) return;

  stage.classList.remove('fullscreen-active');
  document.body.classList.remove('android-fullscreen');

  if (window.AndroidBridge && typeof window.AndroidBridge.exitFullscreen === 'function') {
    window.AndroidBridge.exitFullscreen();
  } else if (document.fullscreenElement || document.webkitFullscreenElement) {
    if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
    else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
  }

  requestAnimationFrame(() => flappyGame.resize());
}

function switchPage(targetPageId) {
  if (state.currentPage === targetPageId) return;

  // The web launcher is no longer the app's home: when something inside a
  // game asks for '#main' (the Escape key, an in-game back button), hand
  // control back to the Compose launcher instead of painting the old
  // launcher for a frame. In the browser this branch does not apply.
  if (targetPageId === 'main' && window.AndroidBridge && typeof window.AndroidBridge.exitToLauncher === 'function') {
    window.AndroidBridge.exitToLauncher();
    return;
  }

  // Captured before state.currentPage is reassigned below. Testing it after
  // that assignment is a silent no-op: it has already become the target page,
  // so "are we leaving chess?" never evaluates true and the cleanup never
  // runs.
  // The inline <head> boot hid page-main so it never painted first; once a
  // page switch happens for real, the rule is obsolete. Without this the
  // hidden class would pin the launcher invisible forever.
  document.documentElement.classList.remove('boot-game');

  const leavingPage = state.currentPage;

  const currentEl = document.getElementById(`page-${state.currentPage}`);
  const targetEl = document.getElementById(`page-${targetPageId}`);
  if (!targetEl) return;

  /* A game may not have been initialised yet: the warm-up runs during idle
     time after the first paint, and a card can be tapped before it gets
     there. Initialise on demand so the page is never entered half-built. */
  ensureGameReady(targetPageId);

  document.body.className = `theme-${targetPageId}`;

  if (currentEl) currentEl.classList.remove('active');
  targetEl.classList.add('active');
  state.currentPage = targetPageId;

  if (window.location.hash !== `#${targetPageId}`) {
    window.location.hash = targetPageId;
  }

  playChime(targetPageId);

  if (targetPageId === 'flappy') {
    flappyGame.resume();
    requestAnimationFrame(() => flappyGame.resize());
    // A game takes the whole screen as soon as it is opened
    enterFullscreen(fullscreenStageFor('flappy'));
  } else {
    flappyGame.pause();
    // ...and gives it back when the player leaves
    leaveFullscreen();
  }

  if (targetPageId === 'pet') {
    if (typeof window.ensurePet3D === 'function') window.ensurePet3D();
    if (typeof window.setPet3DActive === 'function') window.setPet3DActive(true);
  } else if (typeof window.setPet3DActive === 'function') {
    window.setPet3DActive(false);
  }

  if (targetPageId === 'chess') {
    // The engine is released when the page is left, so a game that was on
    // Stockfish's turn at that moment comes back with nobody to move. Pick it
    // up again; maybeBotMove() reloads the engine first.
    chessGame.resumeBotIfNeeded();
  }

  /* The 2x Stockfish match keeps two wasm-backed workers alive between
     moves. Leaving the chess page stops the match and frees both, which
     matters on a phone; they reload in about a second when the match restarts. */
  if (leavingPage === 'chess') {
    chessDuel.suspend();
    // The 1x bot's engine lives here rather than on the duel controller, so
    // it is released alongside it. Forced, because the engine may be in the
    // middle of a search when the player navigates away.
    chessGame.releaseBotEngine(true);
  }

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* The Android shell asks this before it handles a hardware back press (see
 * GameWebViewActivity.WEB_BACK_SCRIPT). Returning true claims the press.
 * Settings step back to the pet; every other page returns false, which lets
 * the activity close and show the Compose launcher — the same job the header
 * arrow used to do. */
window.__onAndroidBack = () => {
  // The Lichess online controller claims the press while a match is live.
  if (window.__lichessBack && window.__lichessBack()) return true;
  if (state.currentPage === 'pet-settings') {
    switchPage('pet');
    return true;
  }
  return false;
};

// =======================================================
// FLAPPY BIRD GAME ENGINE
// =======================================================

/* The canvas is drawn at this scale, not at the device pixel ratio.
 *
 * The backing store used to be the full device pixel ratio, so on a 3x phone
 * it was 1080 x ~2100: two and a quarter million pixels cleared and redrawn
 * every frame, then scaled down to the size they are displayed at. Measured
 * on an itel S685LN that idle redraw alone cost 76% of a core, and the frame
 * rate it produced was low enough that the game ran in slow motion.
 *
 * Two is enough: the art is axis-aligned rectangles and arcs, which upscale
 * cleanly, and the score text stays crisp. */
const FLAPPY_DPR_CAP = 2;

/* The length of one simulation step. The game is stepped at a fixed rate
 * instead of once per drawn frame, so that it plays the same on a phone
 * that draws twenty frames a second and on one that draws a hundred. */
const FLAPPY_STEP = 1 / 60;

/* The shortest the world of the game may be.
 *
 * The ground takes sixty five pixels and the gap between the pipes is a
 * hundred and twenty six, and the pipes need fifty pixels of room above
 * and below it. A space shorter than this - a phone held sideways - cannot
 * hold them, so the game keeps its shape and the space around it stays
 * empty. */
const MIN_WORLD_HEIGHT = 360;

/**
 * Flappy Bird cosmetic themes.
 *
 * Each entry is one bundled look - sky, bird, pipes and ground travel
 * together, so a theme can never clash with itself. `sky`, `pipe`,
 * `ground` and `bird` left null mean the frozen Classic Day palette.
 *
 * `decor` is drawn between the clouds and the pipes. Every theme change
 * is applied to localStorage under 'flappy_theme'.
 */

/** Soft haptic tick for round end and score flow. */
function haptic(pattern) {
  try {
    if (navigator.vibrate) navigator.vibrate(pattern);
  } catch (e) { /* vibration disabled by the platform */ }
}

const FLAPPY_THEMES = [
  {
    id: 'classic',
    name: 'Classic Day',
    swatchSky1: '#4ec0ca', swatchSky2: '#d3f2f4', swatchSun: '#ffe08a',
    swatchPipe: '#73bf2e', swatchBird: '#facc15', swatchGrass: '#73bf2e',
    sky: { top: '#4ec0ca', mid: '#74c9d2', low: '#d3f2f4' },
    stars: 0, celestial: 'sunHigh',
    cloudColor: 'rgba(255,255,255,0.92)',
    pipe: { body: '#73bf2e', lip: '#82cf36', edge: '#558022' },
    ground: { grass: '#73bf2e', grassEdge: '#558022', soil: '#ded895', soilEdge: '#cbb868' },
    bird: null, birdStyle: 'classic', hat: null, decor: 'none'
  },
  {
    id: 'sunset',
    name: 'Sunset Bay',
    swatchSky1: '#2c1e54', swatchSky2: '#f08344', swatchSun: '#ffd194',
    swatchPipe: '#c2602c', swatchBird: '#fb923c', swatchGrass: '#b06234',
    sky: { top: '#2c1e54', mid: '#8a3b54', low: '#f08344' },
    stars: 0.12, celestial: 'sun',
    cloudColor: 'rgba(255,205,180,0.9)',
    pipe: { body: '#c2602c', lip: '#d97b45', edge: '#6e3418' },
    ground: { grass: '#b06234', grassEdge: '#7a3f1e', soil: '#d8b087', soilEdge: '#b9884e' },
    bird: { body: '#fb923c', belly: '#fed7aa', stroke: '#9a3412', beak: '#fbbf24', beakStroke: '#92400e' },
    birdStyle: 'phoenix', hat: null, decor: 'none'
  },
  {
    id: 'midnight',
    name: 'Midnight Metro',
    swatchSky1: '#040a1e', swatchSky2: '#1d3260', swatchSun: '#deebfa',
    swatchPipe: '#3c4a78', swatchBird: '#b8c2d9', swatchGrass: '#25324e',
    sky: { top: '#040a1e', mid: '#0d1d3f', low: '#1d3260' },
    stars: 1, celestial: 'moon',
    cloudColor: 'rgba(40,52,90,0.9)',
    pipe: { body: '#7b8fd9', lip: '#a8b8ec', edge: '#1a2340' },
    ground: { grass: '#25324e', grassEdge: '#141c33', soil: '#1c2540', soilEdge: '#0f1527' },
    bird: { body: '#b8c2d9', belly: '#eef2fb', stroke: '#4a5568', beak: '#fbbf24', beakStroke: '#92400e' },
    birdStyle: 'moon', hat: null, decor: 'none'
  },
  {
    id: 'halloween',
    name: 'Halloween',
    swatchSky1: '#160a26', swatchSky2: '#b3451b', swatchSun: '#ffab5c',
    swatchPipe: '#4e2a63', swatchBird: '#8b5cf6', swatchGrass: '#33203f',
    sky: { top: '#160a26', mid: '#3d1d4f', low: '#b3451b' },
    stars: 0.3, celestial: 'moon',
    cloudColor: 'rgba(70,35,90,0.85)',
    pipe: { body: '#8b5cf6', lip: '#c4b5fd', edge: '#2a1544' },
    ground: { grass: '#33203f', grassEdge: '#1c1025', soil: '#241430', soilEdge: '#120920' },
    bird: { body: '#8b5cf6', belly: '#c4b5fd', stroke: '#4c1d95', beak: '#f97316', beakStroke: '#7c2d12' },
    birdStyle: 'bat', hat: null, decor: 'bats'
  },
  {
    id: 'christmas',
    name: 'Christmas',
    swatchSky1: '#16324f', swatchSky2: '#86aac9', swatchSun: '#f2f6fb',
    swatchPipe: '#c81e1e', swatchBird: '#e11d48', swatchGrass: '#eef3f8',
    sky: { top: '#16324f', mid: '#27507a', low: '#86aac9' },
    stars: 0.1, celestial: 'moon',
    cloudColor: 'rgba(235,242,248,0.92)',
    pipe: { body: '#c81e1e', lip: '#ffffff', edge: '#7f1d1d', stripes: true },
    ground: { grass: '#eef3f8', grassEdge: '#c3d2e2', soil: '#dfe8f3', soilEdge: '#b6c6d9' },
    bird: { body: '#e11d48', belly: '#fda4af', stroke: '#9f1239', beak: '#fbbf24', beakStroke: '#92400e' },
    birdStyle: 'santa', hat: 'santa', decor: 'snow'
  },
  {
    id: 'newyear',
    name: 'New Year',
    swatchSky1: '#020919', swatchSky2: '#233257', swatchSun: '#eef2fb',
    swatchPipe: '#1f2333', swatchBird: '#facc15', swatchGrass: '#141b2e',
    sky: { top: '#020919', mid: '#0d1735', low: '#233257' },
    stars: 1, celestial: 'moon',
    cloudColor: 'rgba(35,46,80,0.9)',
    pipe: { body: '#d4a017', lip: '#fbbf24', edge: '#3a2c05' },
    ground: { grass: '#141b2e', grassEdge: '#090d18', soil: '#0c1224', soilEdge: '#060a16' },
    bird: { body: '#facc15', belly: '#fef9c3', stroke: '#a16207', beak: '#f97316', beakStroke: '#7c2d12' },
    birdStyle: 'party', hat: 'party', decor: 'confetti'
  },
  {
    id: 'valentine',
    name: "Valentine's",
    swatchSky1: '#3d0a24', swatchSky2: '#c2537d', swatchSun: '#ffb3c7',
    swatchPipe: '#c81e48', swatchBird: '#fb7185', swatchGrass: '#5c1533',
    sky: { top: '#3d0a24', mid: '#6d1232', low: '#c2537d' },
    stars: 0.15, celestial: 'moon',
    cloudColor: 'rgba(120,40,70,0.85)',
    pipe: { body: '#c81e48', lip: '#e5537f', edge: '#6e0d29' },
    ground: { grass: '#5c1533', grassEdge: '#2e0818', soil: '#3b0d22', soilEdge: '#1f0511' },
    bird: { body: '#fb7185', belly: '#ffe4e6', stroke: '#9f1239', beak: '#fff7ed', beakStroke: '#9f1239' },
    birdStyle: 'cupid', hat: null, decor: 'hearts'
  },
  {
    id: 'easter',
    name: 'Easter',
    swatchSky1: '#bfe4ff', swatchSky2: '#f2e9ff', swatchSun: '#fff3a0',
    swatchPipe: '#34d399', swatchBird: '#c4b5fd', swatchGrass: '#8ff0b3',
    sky: { top: '#bfe4ff', mid: '#d9efff', low: '#f2e9ff' },
    stars: 0, celestial: 'sun',
    cloudColor: 'rgba(255,255,255,0.95)',
    pipe: { body: '#34d399', lip: '#7ce8b5', edge: '#047857' },
    ground: { grass: '#8ff0b3', grassEdge: '#34d399', soil: '#efe0b5', soilEdge: '#d3bd82' },
    bird: { body: '#c4b5fd', belly: '#ede9fe', stroke: '#6d28d9', beak: '#fb923c', beakStroke: '#9a3412' },
    birdStyle: 'bunny', hat: null, decor: 'rainbow'
  },
  {
    id: 'candy',
    name: 'Candy Land',
    swatchSky1: '#e879f9', swatchSky2: '#fbcfe8', swatchSun: '#ffdff0',
    swatchPipe: '#a855f7', swatchBird: '#f472b6', swatchGrass: '#f5a9e4',
    sky: { top: '#e879f9', mid: '#f0abfc', low: '#fbcfe8' },
    stars: 0, celestial: 'sun',
    cloudColor: 'rgba(255,220,250,0.9)',
    pipe: { body: '#7c3aed', lip: '#c4b5fd', edge: '#3b0764', stripes: true },
    ground: { grass: '#f5a9e4', grassEdge: '#c25bb5', soil: '#8e3aa8', soilEdge: '#5c226e' },
    bird: { body: '#f472b6', belly: '#fdf4ff', stroke: '#be185d', beak: '#facc15', beakStroke: '#92400e' },
    birdStyle: 'donut', hat: null, decor: 'none'
  },
  {
    id: 'ocean',
    name: 'Coral Lagoon',
    swatchSky1: '#063a54', swatchSky2: '#22a5ba', swatchSun: '#d9fbff',
    swatchPipe: '#ff7a59', swatchBird: '#2dd4bf', swatchGrass: '#cbbd8f',
    sky: { top: '#063a54', mid: '#126283', low: '#22a5ba' },
    stars: 0, celestial: 'sun',
    cloudColor: 'rgba(190,235,245,0.85)',
    pipe: { body: '#ff7a59', lip: '#ffa07a', edge: '#a23b1e' },
    ground: { grass: '#cbbd8f', grassEdge: '#8a7850', soil: '#e6d49a', soilEdge: '#c4b06e' },
    bird: { body: '#2dd4bf', belly: '#ccfbf1', stroke: '#0f766e', beak: '#fb7185', beakStroke: '#9f1239' },
    birdStyle: 'tang', hat: null, decor: 'bubbles'
  }
];

const flappyGame = {
  canvas: null,
  ctx: null,
  animId: null,
  isRunning: false,
  gameState: 'idle',
  /** Timestamp of the previous frame: the simulation runs on real time */
  lastTime: 0,
  /** Play time left over from the last frame, in seconds */
  accumulator: 0,
  /** The bird's place before the last step and the angle it had then.
   *
   * A frame is drawn between two steps rather than on one of them, so the
   * bird moves smoothly even when the device cannot draw a frame for every
   * step of the game. */
  prevBirdY: 220,
  prevBirdRotation: 0,

  /** The active cosmetic theme id. Saved under 'flappy_theme'. */
  themeId: 'classic',
  /** Lazily-built decor state for whichever theme is playing right now */
  themeDecorState: null,
  /** When the last pipe scored, for the '+1' floater */
  scoreFlash: null,

  width: 360,
  height: 520,
  groundHeight: 65,
  score: 0,
  highScore: 0,

  bird: {
    x: 80,
    y: 220,
    radius: 14,
    velocity: 0,
    gravity: 0.4,
    jumpPower: -5.9,
    /* The bird does not fall faster than this.
     *
     * The fall was left open before, so the speed it picked up kept growing
     * until it hit the ground. One late tap was enough to lose the run: the
     * bird dropped most of the screen before the finger could land again.
     * With a limit the same mistake costs height instead of the game. */
    maxFallSpeed: 9.5,
    /* How much of the bird is given away on the edges when it is hit.
     *
     * The bird is drawn with a radius of fourteen pixels, but the box it is
     * hit with is smaller than that, so a graze of the wing is not a crash.
     * It is the single biggest reason a run ends on a frame the player did
     * not see. */
    hitInset: 5,
    rotation: 0,
    wingAngle: 0
  },

  pipes: [],
  pipeTimer: 0,
  pipeWidth: 54,
  /** How often a pipe is spawned, in steps of the game */
  pipeSpacing: 96,
  /** The scroll speed right now. It is set from the score on every step. */
  speed: 2.9,

  /** Fixed stars, so they do not swim about when the sky changes */
  stars: [],

  /* The difficulty.
   *
   * There used to be a second, harder mode behind a button on the screen.
   * It was only a little faster and a little tighter, and that was not
   * enough of a difference to be worth a button: the game is the same for
   * everyone now.
   *
   * The run still gets harder on its own. The scroll speeds up and the gap
   * closes with every point, up to a cap, because a ramp with no end only
   * produces runs that end at the same score every time. The gap never
   * falls below a window the bird can still fit through, and the jump arc
   * is tuned so that one flap still clears it. */
  /** The scroll speed at the start of a run */
  baseSpeed: 2.9,
  /** How much the scroll speeds up per point */
  speedRamp: 0.03,
  /** The fastest the scroll ever gets */
  speedMax: 3.6,
  /** The window between the pipes at the start of a run */
  baseGap: 126,
  /** How much the window closes per point */
  gapRamp: 0.55,
  /** The narrowest window the pipes may ever have */
  gapMin: 112,

  // The narrowest gap the generator may produce, as a fraction of the gap
  // of the moment. Prevents an unlucky random gap from being impossible.
  MIN_GAP_RATIO: 0.86,

  /** Scroll speed at the current score */
  currentSpeed() {
    return Math.min(this.baseSpeed + this.score * this.speedRamp, this.speedMax);
  },

  /** Gap at the current score */
  currentGap() {
    return Math.max(this.gapMin, this.baseGap - this.score * this.gapRamp);
  },

  setStatus(msg) {
    const el = document.getElementById('flappy-status');
    if (el) el.textContent = msg || '';
  },
  
  clouds: [
    { x: 30, y: 50, scale: 1 },
    { x: 190, y: 110, scale: 0.75 },
    { x: 290, y: 70, scale: 0.9 }
  ],
  groundOffset: 0,

  init() {
    this.canvas = document.getElementById('flappy-canvas');
    if (!this.canvas) return;
    this.ctx = this.canvas.getContext('2d');

    this.highScore = parseInt(localStorage.getItem('flappy_best_score') || '0', 10);
    this.themeId = localStorage.getItem('flappy_theme') || 'classic';
    if (!FLAPPY_THEMES.some(t => t.id === this.themeId)) this.themeId = 'classic';
    this.updateScoreUI();
    this.stars = this.makeStars();

    // Factor the open action so the toolbar button and the two fullscreen
    // overlay entries trigger it identically.
    const openCustomize = () => {
      this.renderThemeGrid();
      this.showOverlay('flappy-customize-screen');
    };
    const customizeBtn = document.getElementById('btn-flappy-customize');
    if (customizeBtn) {
      customizeBtn.addEventListener('click', openCustomize);
    }
    // In fullscreen the bottom toolbar is hidden by design - the game owns
    // the whole screen - so the same action also lives on the two overlays.
    const openCustomizeStart = document.getElementById('btn-flappy-customize-start');
    if (openCustomizeStart) {
      openCustomizeStart.addEventListener('click', e => {
        e.stopPropagation();
        openCustomize();
      });
    }
    const openCustomizeGameOver = document.getElementById('btn-flappy-customize-gameover');
    if (openCustomizeGameOver) {
      openCustomizeGameOver.addEventListener('click', e => {
        e.stopPropagation();
        openCustomize();
      });
    }
    const customizeClose = document.getElementById('btn-flappy-customize-close');
    if (customizeClose) {
      customizeClose.addEventListener('click', () => this.hideOverlay('flappy-customize-screen'));
    }
    const customizeScreen = document.getElementById('flappy-customize-screen');
    if (customizeScreen) {
      customizeScreen.addEventListener('click', e => {
        // Tapping the backdrop closes the sheet, like any other overlay here
        if (e.target === customizeScreen) this.hideOverlay('flappy-customize-screen');
      });
    }
    const themeGrid = document.getElementById('flappy-theme-grid');
    if (themeGrid) {
      themeGrid.addEventListener('click', e => {
        const card = e.target.closest('.theme-card');
        if (!card) return;
        this.applyTheme(card.dataset.theme || 'classic');
      });
    }

    const handleTap = (e) => {
      if (state.currentPage !== 'flappy') return;
      if (this.gameState === 'idle') {
        this.start();
        this.jump();
        haptic(18);
      } else if (this.gameState === 'playing') {
        this.jump();
      } else if (this.gameState === 'gameover') {
        // One tap anywhere on the game to fly again. The customization
        // and restart buttons stop propagation before it reaches here.
        this.reset();
        this.start();
        this.jump();
        haptic(18);
      }
      if (e) e.preventDefault();
    };

    this.canvas.addEventListener('pointerdown', handleTap);
    window.addEventListener('resize', () => this.resize());

    // Bigger touch targets: tapping anywhere on the start or game-over
    // sheets fires the same action as their primary button.
    ['flappy-start-screen', 'flappy-gameover-screen'].forEach(id => {
      const sheet = document.getElementById(id);
      if (!sheet) return;
      sheet.addEventListener('pointerdown', e => {
        // The primary button and Customize handle their own taps; anything
        // that is not a button means the player tapped the sheet.
        if (e.target.closest('button')) return;
        if (id === 'flappy-start-screen') {
          this.start();
          this.jump();
        } else {
          this.reset();
          this.start();
          this.jump();
        }
        haptic(18);
      });
    });

    window.addEventListener('keydown', (e) => {
      if (state.currentPage !== 'flappy') return;
      if (e.code === 'Space' || e.key === ' ' || e.code === 'ArrowUp') {
        handleTap(e);
      }
    });

    const btnStart = document.getElementById('btn-start-flappy');
    if (btnStart) btnStart.addEventListener('click', (e) => {
      e.stopPropagation();
      this.start();
      this.jump();
    });

    const btnRestart = document.getElementById('btn-restart-flappy');
    if (btnRestart) btnRestart.addEventListener('click', (e) => {
      e.stopPropagation();
      this.reset();
      this.start();
      this.jump();
    });

    this.reset();
    this.resize();
    this.draw();
  },

  /** A fixed star field, so the night sky does not shuffle between frames */
  makeStars() {
    const stars = [];
    // A tiny deterministic generator: the stars must land in the same places
    // on every run, and Math.random would move them every time.
    let seed = 1337;
    const rand = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    for (let i = 0; i < 46; i++) {
      stars.push({
        x: rand() * this.width,
        y: rand() * (this.height - this.groundHeight) * 0.74,
        r: 0.7 + rand() * 1.5,
        phase: rand() * Math.PI * 2,
        speed: 0.6 + rand() * 1.6
      });
    }
    return stars;
  },

  resize() {
    if (!this.canvas || !this.ctx) return;

    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    /* The height of the world follows the shape of the space the game is
     * drawn in, so the game is never squashed.
     *
     * It is not allowed to go below MIN_WORLD_HEIGHT, because a wide and
     * short space - a phone held sideways - would leave a play area shorter
     * than the gap between the pipes, and the pipes would then have nowhere
     * to go. The drawing keeps its shape in that case and the space around
     * it stays empty, which is what the canvas does with object-fit. */
    const wanted = Math.round(rect.height * this.width / rect.width);
    const nextHeight = Math.max(MIN_WORLD_HEIGHT, wanted);

    /* How much of the space the world fills: all of it when the shapes
     * agree, and only the height of it when the space is wider. */
    const scale = Math.min(rect.width / this.width, rect.height / nextHeight);

    const heightScale = nextHeight / this.height;
    const dpr = Math.min(window.devicePixelRatio || 1, FLAPPY_DPR_CAP);

    /* The backing store is the size the game is really shown at, so it is
     * never scaled up to the size of the space.
     *
     * The world is drawn into it at the scale it is shown at, so that the
     * drawing fills the backing store exactly and no strip of empty canvas
     * is left at the edge. */
    const backingWidth = Math.round(this.width * scale * dpr);
    const backingHeight = Math.round(nextHeight * scale * dpr);
    if (this.canvas.width !== backingWidth || this.canvas.height !== backingHeight) {
      this.canvas.width = backingWidth;
      this.canvas.height = backingHeight;
    }
    this.ctx.setTransform(
      backingWidth / this.width, 0, 0, backingHeight / nextHeight, 0, 0
    );

    this.height = nextHeight;
    this.bird.y *= heightScale;
    this.pipes.forEach(pipe => {
      pipe.topHeight *= heightScale;
      pipe.bottomY *= heightScale;
    });
    this.clouds.forEach(cloud => {
      cloud.y *= heightScale;
    });

    if (this.gameState === 'idle') this.bird.y = this.height * 0.42;
    this.draw();
  },

  reset() {
    this.gameState = 'idle';
    this.score = 0;
    this.bird.x = 80;
    this.bird.y = this.height * 0.42;
    this.bird.velocity = 0;
    this.bird.rotation = 0;
    this.pipes = [];
    this.pipeTimer = 0;
    this.accumulator = 0;
    this.lastTime = 0;
    // The bird starts where it is drawn
    this.prevBirdY = this.bird.y;
    this.prevBirdRotation = this.bird.rotation;
    // The scroll starts at the speed of the first pipe and ramps from there
    this.speed = this.baseSpeed;

    this.showOverlay('flappy-start-screen');
    this.hideOverlay('flappy-gameover-screen');
    const newBestEl = document.getElementById('flappy-newbest');
    if (newBestEl) newBestEl.classList.remove('active');
    this.setStatus('');
  },

  start() {
    this.gameState = 'playing';
    this.hideOverlay('flappy-start-screen');
    this.hideOverlay('flappy-gameover-screen');
  },

  jump() {
    if (this.gameState !== 'playing') return;
    this.bird.velocity = this.bird.jumpPower;
    playFlapSound();
  },

  gameOver() {
    this.gameState = 'gameover';
    playHitSound();
    haptic(180);

    const isNewBest = this.score > this.highScore;
    if (isNewBest) {
      this.highScore = this.score;
      localStorage.setItem('flappy_best_score', this.highScore.toString());
    }

    this.updateScoreUI();

    const finalScoreEl = document.getElementById('flappy-final-score');
    const bestScoreEl = document.getElementById('flappy-best-score');
    if (finalScoreEl) finalScoreEl.textContent = this.score;
    if (bestScoreEl) bestScoreEl.textContent = this.highScore;

    const newBestEl = document.getElementById('flappy-newbest');
    if (newBestEl) {
      newBestEl.classList.toggle('active', isNewBest && this.score > 0);
    }

    this.showOverlay('flappy-gameover-screen');
  },

  updateScoreUI() {
    const sideBest = document.getElementById('sidebar-high-score');
    if (sideBest) sideBest.textContent = this.highScore;
  },

  /** A short kick on the BEST pill when a point lands. */
  bumpScorePill() {
    const pill = document.querySelector('#page-flappy .mobile-stat-pill');
    if (!pill) return;
    pill.classList.remove('score-bump');
    void pill.offsetWidth;
    pill.classList.add('score-bump');
  },

  showOverlay(id) {
    const el = document.getElementById(id);
    if (el) el.classList.add('active');
  },

  hideOverlay(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('active');
  },

  resume() {
    if (!this.isRunning) {
      this.isRunning = true;
      this.loop = this.loop.bind(this);
      // Start the clock fresh: the time spent on another page is not play
      // time, and catching up on it would jump the bird through a pipe.
      this.lastTime = 0;
      this.accumulator = 0;
      this.animId = requestAnimationFrame(this.loop);
    }
  },

  pause() {
    this.isRunning = false;
    if (this.animId) {
      cancelAnimationFrame(this.animId);
      this.animId = null;
    }
  },

  spawnPipe() {
    const minHeight = 50;
    // The gap closes as the run goes on, but never below a window the bird
    // can still fit through.
    const wanted = this.currentGap();
    const minGap = Math.max(56, Math.round(wanted * this.MIN_GAP_RATIO));
    const gap = Math.max(minGap, wanted);
    const maxHeight = this.height - this.groundHeight - gap - minHeight;
    let topHeight = Math.floor(Math.random() * (maxHeight - minHeight + 1)) + minHeight;

    /* A window over a screen away from the previous one cannot be flown to.
     *
     * The gap used to be placed with a uniform random number with no
     * reference to where the last window was, so two pipes in a row could
     * ask the bird to climb or dive the full height of the play field in the
     * time between spawns. That is not a difficult jump, it is an
     * impossible one: the bird cannot teleport. Keep the new window within
     * REACH of the last one: its centre may only shift by a fraction of the
     * field, softened by the gap itself so a wide window buys a little
     * slack and a narrow one demands precision. */
    const last = this.pipes[this.pipes.length - 1];
    if (last) {
      const lastGap = last.bottomY - last.topHeight;
      const lastCenter = last.topHeight + lastGap / 2;
      const maxDelta = Math.max(130, this.currentGap() * 1.6);
      const lo = Math.max(minHeight, lastCenter - maxDelta - gap / 2);
      const hi = Math.min(maxHeight, lastCenter + maxDelta - gap / 2);
      topHeight = Math.max(lo, Math.min(hi, topHeight));
    }

    const bottomY = topHeight + gap;

    this.pipes.push({
      x: this.width,
      // The place it starts from, so it can be drawn between the steps
      prevX: this.width,
      topHeight: topHeight,
      bottomY: bottomY,
      passed: false
    });
  },

  update() {
    // Where the bird was before this step, so the frame can be drawn
    // between the two steps instead of on one of them.
    this.prevBirdY = this.bird.y;
    this.prevBirdRotation = this.bird.rotation;

    this.clouds.forEach(c => {
      c.x -= 0.4 * c.scale;
      if (c.x < -80) c.x = this.width + 40;
    });

    // The scroll speeds up as the run goes on
    this.speed = this.currentSpeed();
    this.groundOffset = (this.groundOffset + this.speed) % 18;

    if (this.gameState === 'idle') {
      this.bird.y = this.height * 0.42 + Math.sin(Date.now() / 200) * 8;
      this.bird.rotation = 0;
      this.bird.wingAngle = Math.sin(Date.now() / 100) * 0.4;
      // The bird does not really move here, so there is nothing to draw
      // between the steps
      this.prevBirdY = this.bird.y;
      this.prevBirdRotation = this.bird.rotation;
      return;
    }

    if (this.gameState === 'gameover') {
      if (this.bird.y + this.bird.radius < this.height - this.groundHeight) {
        this.bird.velocity += this.bird.gravity * 1.5;
        this.bird.y += this.bird.velocity;
        this.bird.rotation = Math.min(Math.PI / 2, this.bird.rotation + 0.1);
      }
      // The pipes have stopped, so they are drawn where they are
      this.pipes.forEach(p => { p.prevX = p.x; });
      return;
    }

    this.bird.velocity += this.bird.gravity;
    // The fall has a top speed, so a late tap costs height and not the run
    if (this.bird.velocity > this.bird.maxFallSpeed) {
      this.bird.velocity = this.bird.maxFallSpeed;
    }
    this.bird.y += this.bird.velocity;
    this.bird.wingAngle = Math.sin(Date.now() / 60) * 0.5;

    if (this.bird.velocity < 0) {
      this.bird.rotation = -0.38;
    } else {
      this.bird.rotation = Math.min(Math.PI / 2.2, this.bird.rotation + 0.05);
    }

    if (this.bird.y + this.bird.radius >= this.height - this.groundHeight) {
      this.bird.y = this.height - this.groundHeight - this.bird.radius;
      this.gameOver();
      return;
    }

    if (this.bird.y - this.bird.radius <= 0) {
      this.bird.y = this.bird.radius;
      this.bird.velocity = 0;
    }

    this.pipeTimer++;
    if (this.pipeTimer >= this.pipeSpacing) {
      this.pipeTimer = 0;
      this.spawnPipe();
    }

    // The box the bird is hit with is smaller than the bird is drawn, so
    // that a wing that clips a pipe is not a crash
    const inset = this.bird.hitInset;

    for (let i = this.pipes.length - 1; i >= 0; i--) {
      const p = this.pipes[i];
      // Where the pipe was before this step, so it can be drawn between the
      // steps like the bird
      p.prevX = p.x;
      p.x -= this.speed;

      if (!p.passed && p.x + this.pipeWidth < this.bird.x) {
        p.passed = true;
        this.score++;
        playScoreSound();
        this.scoreFlash = { t0: performance.now() };
        haptic(12);
        this.bumpScorePill();
      }

      const birdBox = {
        left: this.bird.x - this.bird.radius + inset,
        right: this.bird.x + this.bird.radius - inset,
        top: this.bird.y - this.bird.radius + inset,
        bottom: this.bird.y + this.bird.radius - inset
      };

      if (birdBox.right > p.x && birdBox.left < p.x + this.pipeWidth) {
        if (birdBox.top < p.topHeight || birdBox.bottom > p.bottomY) {
          this.gameOver();
          return;
        }
      }

      if (p.x + this.pipeWidth < -10) {
        this.pipes.splice(i, 1);
      }
    }
  },

  /** The theme currently in play, or the classic fallback */
  theme() {
    return FLAPPY_THEMES.find(t => t.id === this.themeId) || FLAPPY_THEMES[0];
  },

  /** Switch theme, persist it, repaint the customization grid. */
  applyTheme(id) {
    if (!FLAPPY_THEMES.some(t => t.id === id)) return;
    this.themeId = id;
    this.themeDecorState = null;
    localStorage.setItem('flappy_theme', id);
    this.renderThemeGrid();
    // Nothing repaints on a theme change unless something draws; the page
    // is on the animation loop, so the next frame picks it up. Force one
    // anyway in case the tab is being lagged and we are between loops.
    if (this.ctx) this.draw();
  },

  /** Paint the customization grid's active state + cards */
  renderThemeGrid() {
    const grid = document.getElementById('flappy-theme-grid');
    if (!grid) return;
    grid.innerHTML = FLAPPY_THEMES.map(t => `
      <button class="theme-card${t.id === this.themeId ? ' active' : ''}" type="button"
              data-theme="${t.id}" aria-pressed="${t.id === this.themeId}" aria-label="${t.name} theme">
        <span class="theme-card-art" style="--sky1:${t.swatchSky1};--sky2:${t.swatchSky2};--bird:${t.swatchBird};--pipe:${t.swatchPipe};--grass:${t.swatchGrass};--sun:${t.swatchSun}">
          <span class="theme-card-sun"></span>
          <span class="theme-card-pipe"></span>
          <span class="theme-card-bird"></span>
        </span>
        <span class="theme-card-name">${t.name}</span>
      </button>`).join('');
  },

  /**
   * Draw the themed sun or moon. The classic theme carries a high noon sun;
   * the rest specify either 'sun' (warm low glow) or 'moon'.
   */
  drawCelestial(ctx, sky, groundY) {
    const theme = this.theme();
    if (theme.celestial === 'moon') {
      this.drawThemedMoon(ctx, this.width * 0.28, groundY * 0.32, 17, '222, 232, 250');
      return;
    }
    if (theme.celestial === 'sun') {
      this.drawThemedSun(ctx, this.width * 0.72, groundY * 0.55, 23, '255, 212, 130');
      return;
    }
    // High noon sun: brighter, cooler hue, properly up in the sky
    this.drawThemedSun(ctx, this.width * 0.72, groundY * 0.32, 21, '255, 236, 170');
  },

  drawThemedSun(ctx, x, y, r, rgb) {
    // Wide, faint halo, then the disc
    const halo = ctx.createRadialGradient(x, y, 0, x, y, r * 3.4);
    halo.addColorStop(0, `rgba(${rgb}, 0.32)`);
    halo.addColorStop(0.3, `rgba(${rgb}, 0.14)`);
    halo.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, y, r * 3.4, 0, Math.PI * 2);
    ctx.fill();
    const body = ctx.createRadialGradient(x, y, 0, x, y, r);
    body.addColorStop(0, `rgba(${rgb}, 0.95)`);
    body.addColorStop(0.62, `rgba(${rgb}, 0.85)`);
    body.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  },

  drawThemedMoon(ctx, x, y, r, rgb) {
    this.drawThemedSun(ctx, x, y, r, rgb);
    // Craters give it away as a moon, not a pale sun
    ctx.fillStyle = 'rgba(176, 186, 206, 0.32)';
    ctx.beginPath();
    ctx.arc(x - 5, y - 3, 3, 0, Math.PI * 2);
    ctx.arc(x + 4.5, y + 3, 2.2, 0, Math.PI * 2);
    ctx.fill();
  },

  /** Deterministic decor positions: stable across frames and themes */
  decorRng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  },

  /** Lazily build the decor set for the active theme, once per switch */
  decorState(kind) {
    if (this.themeDecorState && this.themeDecorState.kind === kind) return this.themeDecorState;
    const rand = this.decorRng(20260725);
    const state = { kind };
    if (kind === 'bats') {
      state.bats = [];
      for (let i = 0; i < 5; i++) {
        state.bats.push({
          x: rand() * this.width,
          y: this.height * (0.12 + rand() * 0.35),
          size: 6 + rand() * 4,
          phase: rand() * Math.PI * 2,
          speed: 1.1 + rand() * 0.5
        });
      }
    } else if (kind === 'snow' || kind === 'bubbles') {
      state.flakes = [];
      const count = kind === 'snow' ? 46 : 18;
      for (let i = 0; i < count; i++) {
        state.flakes.push({
          x: rand() * this.width,
          y: rand() * this.height,
          r: kind === 'snow' ? 0.9 + rand() * 1.7 : 2 + rand() * 4,
          speed: kind === 'snow' ? 0.5 + rand() * 0.7 : 0.4 + rand() * 0.6,
          phase: rand() * Math.PI * 2
        });
      }
    } else if (kind === 'confetti') {
      const hues = ['#f43f5e', '#facc15', '#22c55e', '#38bdf8', '#a855f7', '#fb923c'];
      state.bits = [];
      for (let i = 0; i < 40; i++) {
        state.bits.push({
          x: rand() * this.width, y: rand() * this.height,
          w: 3 + rand() * 3, h: 4 + rand() * 3,
          hue: hues[Math.floor(rand() * hues.length)],
          rot: rand() * Math.PI * 2,
          spin: (rand() - 0.5) * 0.06,
          speed: 0.6 + rand() * 0.8
        });
      }
    } else if (kind === 'hearts') {
      state.hearts = [];
      for (let i = 0; i < 12; i++) {
        state.hearts.push({
          x: rand() * this.width, y: rand() * this.height,
          size: 5 + rand() * 6,
          phase: rand() * Math.PI * 2,
          speed: 0.25 + rand() * 0.35
        });
      }
    }
    this.themeDecorState = state;
    return state;
  },

  /** Ambient decor for the active theme. Drawn after clouds, before pipes. */
  drawDecor(ctx, groundY) {
    const theme = this.theme();
    const kind = theme.decor;
    if (!kind || kind === 'none') return;
    const now = performance.now() / 1000;

    if (kind === 'rainbow') {
      ctx.save();
      ctx.globalAlpha = 0.78;
      ctx.lineCap = 'round';
      const colors = ['#f43f5e', '#fb923c', '#fde047', '#34d399', '#38bdf8', '#a78bfa'];
      for (let i = 0; i < colors.length; i++) {
        ctx.strokeStyle = colors[i];
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.arc(this.width * 0.78, groundY + 30, 130 - i * 8, Math.PI, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
      // Small clouds where the rainbow meets the ground
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      [0.55, 0.78, 1.01].forEach(fx => {
        const cx = this.width * fx;
        ctx.beginPath();
        ctx.arc(cx - 10, groundY, 8, 0, Math.PI * 2);
        ctx.arc(cx, groundY - 4, 11, 0, Math.PI * 2);
        ctx.arc(cx + 10, groundY, 8, 0, Math.PI * 2);
        ctx.fill();
      });
      return;
    }

    const state = this.decorState(kind);

    if (kind === 'bats') {
      state.bats.forEach(b => {
        b.x -= b.speed * 0.9;
        if (b.x < -30) {
          b.x = this.width + 20 + Math.random() * 140;
          b.y = this.height * (0.1 + Math.random() * 0.35);
        }
        const flap = Math.sin(now * 9 + b.phase) * 0.55;
        ctx.fillStyle = '#0e0517';
        ctx.beginPath();
        ctx.moveTo(b.x - b.size, b.y);
        ctx.quadraticCurveTo(b.x - b.size * 0.55, b.y - b.size * (0.4 + flap * 0.4), b.x, b.y - b.size * 0.18);
        ctx.quadraticCurveTo(b.x + b.size * 0.55, b.y - b.size * (0.4 + flap * 0.4), b.x + b.size, b.y);
        ctx.quadraticCurveTo(b.x + b.size * 0.45, b.y + b.size * 0.3, b.x, b.y + b.size * 0.15);
        ctx.quadraticCurveTo(b.x - b.size * 0.45, b.y + b.size * 0.3, b.x - b.size, b.y);
        ctx.fill();
      });
      return;
    }

    if (kind === 'snow' || kind === 'bubbles') {
      state.flakes.forEach(f => {
        f.y += f.speed;
        f.x += Math.sin(now * 1.1 + f.phase) * 0.35;
        if (f.y > this.height + 6) { f.y = -6; f.x = Math.random() * this.width; }
        if (f.x > this.width + 6) f.x = -6;
        if (f.x < -6) f.x = this.width + 6;
        if (kind === 'snow') {
          ctx.fillStyle = `rgba(255,255,255,${0.55 + 0.35 * Math.sin(f.phase + now)})`;
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.strokeStyle = `rgba(220,240,255,${0.5 + 0.3 * Math.sin(f.phase + now * 2)})`;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
          ctx.stroke();
        }
      });
      return;
    }

    if (kind === 'confetti') {
      state.bits.forEach(b => {
        b.y += b.speed;
        b.rot += b.spin;
        if (b.y > this.height + 8) { b.y = -8; b.x = Math.random() * this.width; }
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.rot);
        ctx.globalAlpha = 0.92;
        ctx.fillStyle = b.hue;
        ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
        ctx.restore();
      });
      ctx.globalAlpha = 1;
      return;
    }

    if (kind === 'hearts') {
      state.hearts.forEach(h => {
        h.y -= h.speed;
        h.x += Math.sin(now + h.phase) * 0.3;
        if (h.y < -16) { h.y = this.height + 8; h.x = Math.random() * this.width; }
        const s = h.size * (0.85 + 0.3 * Math.sin(now * 1.6 + h.phase));
        ctx.fillStyle = `rgba(255, 122, 156, ${0.5 + 0.3 * Math.sin(now * 2 + h.phase)})`;
        ctx.beginPath();
        ctx.moveTo(h.x, h.y + s * 0.85);
        ctx.bezierCurveTo(h.x - s * 1.1, h.y + s * 0.25, h.x - s * 0.75, h.y - s * 0.75, h.x, h.y - s * 0.12);
        ctx.bezierCurveTo(h.x + s * 0.75, h.y - s * 0.75, h.x + s * 1.1, h.y + s * 0.25, h.x, h.y + s * 0.85);
        ctx.fill();
      });
      return;
    }
  },

  // --- Per-theme bird designs --------------------------------------------

  /** Small shared helpers for the bird designs. */
  birdRadial(ctx, cx, cy, r, inner, mid, outer, line, lineWidth) {
    const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.2, cx, cy, r);
    g.addColorStop(0, inner);
    g.addColorStop(0.55, mid);
    g.addColorStop(1, outer);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = line;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  },

  birdEye(ctx, x, y, r, opts) {
    const o = opts || {};
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = o.pupil || '#0b1220';
    ctx.beginPath();
    ctx.arc(x + r * 0.28, y, r * 0.55, 0, Math.PI * 2);
    ctx.fill();
    if (o.brow) {
      ctx.strokeStyle = o.brow;
      ctx.lineWidth = r * 0.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x - r * 0.9, y - r * 1.1);
      ctx.lineTo(x + r * 0.9, y - r * 1.6);
      ctx.stroke();
    }
    if (o.lashes) {
      ctx.strokeStyle = o.lashColor || '#0b1220';
      ctx.lineWidth = Math.max(1, r * 0.28);
      ctx.lineCap = 'round';
      const ex = x + r * 0.2;
      [[ex, y - r * 0.9, ex - r * 0.6, y - r * 1.7],
       [ex, y - r * 1.4, ex + r * 0.3, y - r * 2.1]].forEach(([x1, y1, x2, y2]) => {
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      });
    }
  },

  birdWing(ctx, angle, fill, stroke, rx, ry, dy) {
    ctx.save();
    ctx.translate(-5, (dy === undefined) ? 0 : dy);
    ctx.rotate(angle);
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx || 7, ry || 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  },

  birdBeak(ctx, bc) {
    ctx.fillStyle = bc.beak;
    ctx.strokeStyle = bc.beakStroke;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(10, -2);
    ctx.lineTo(19, 2);
    ctx.lineTo(10, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  },

  /** Draw the player's bird with the look that fits the active theme. */
  drawBird(ctx, birdY, birdRotation) {
    const theme = this.theme();
    const R = this.bird.radius;
    const wingAngle = this.bird.wingAngle;
    const bc = theme.bird || { body: '#facc15', belly: '#fef08a', stroke: '#ca8a04', beak: '#f97316', beakStroke: '#c2410c' };
    ctx.save();
    ctx.translate(this.bird.x, birdY);
    ctx.rotate(birdRotation);

    switch (theme.birdStyle) {
      case 'phoenix': {
        // Warm orange body with a full gradient, flame wing, sweeping crest
        this.birdRadial(ctx, 0, 0, R, '#fde68a', '#fb923c', '#c2410c', '#7c2d12', 2.5);
        ctx.fillStyle = '#fed7aa';
        ctx.beginPath();
        ctx.arc(-2, 3, R - 5, 0, Math.PI * 2);
        ctx.fill();
        // crest: two spear feathers trailing up
        ctx.fillStyle = '#fb923c';
        ctx.beginPath();
        ctx.moveTo(-7, -R + 2);
        ctx.lineTo(-15, -R - 7);
        ctx.lineTo(-5, -R - 5);
        ctx.lineTo(-2, -R - 2);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(2, -R);
        ctx.lineTo(-4, -R - 9);
        ctx.lineTo(8, -R - 4);
        ctx.closePath();
        ctx.fill();
        this.birdEye(ctx, 6, -5, 5, { pupil: '#0b1220', brow: '#7c2d12' });
        this.birdBeak(ctx, bc);
        // flame wing: three pointed feathers
        ctx.save();
        ctx.translate(-5, 1);
        ctx.rotate(wingAngle);
        ctx.fillStyle = '#fb923c';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(-6, 6);
        ctx.lineTo(-9, -4);
        ctx.lineTo(-13, 3);
        ctx.lineTo(-11, -7);
        ctx.lineTo(-7, 4);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#c2410c';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.restore();
        break;
      }

      case 'moon': {
        // Slate moon-bird: crescent marking, sleepy lashes
        this.birdRadial(ctx, 0, 0, R, '#e2e8f0', '#94a3b8', '#334155', '#0f172a', 2.5);
        ctx.fillStyle = '#eef2fb';
        ctx.beginPath();
        ctx.arc(-2, 3, R - 5, 0, Math.PI * 2);
        ctx.fill();
        // crescent forehead marking
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(-1, -7, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.arc(0.6, -7.4, 3.3, 0, Math.PI * 2);
        ctx.fill();
        this.birdEye(ctx, 6, -5, 5, { pupil: '#0b1220', lashes: true, lashColor: '#0f172a' });
        this.birdBeak(ctx, bc);
        this.birdWing(ctx, wingAngle, '#94a3b8', '#0f172a', 7, 4.6, 0);
        break;
      }

      case 'bat': {
        // Purple bat-bird with pointed ears, fangs and membrane wings
        this.birdRadial(ctx, 0, 0, R, '#c4b5fd', '#7c3aed', '#2e1065', '#1e0533', 2.5);
        ctx.fillStyle = '#a78bfa';
        ctx.beginPath();
        ctx.arc(-2, 3, R - 5, 0, Math.PI * 2);
        ctx.fill();
        // pointed ears
        ctx.fillStyle = '#4c1d95';
        ctx.beginPath();
        ctx.moveTo(-7.5, -R + 2);
        ctx.lineTo(-12, -R - 6);
        ctx.lineTo(-4, -R - 1);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(6, -R + 2);
        ctx.lineTo(10, -R - 6);
        ctx.lineTo(12, -R + 1);
        ctx.closePath();
        ctx.fill();
        this.birdEye(ctx, 6, -5, 5, { pupil: '#ef4444' });
        this.birdBeak(ctx, bc);
        // fangs under the beak line
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(12.5, 4);
        ctx.lineTo(14.5, 7.5);
        ctx.lineTo(16.5, 4);
        ctx.closePath();
        ctx.fill();
        // membrane wings, scalloped trailing edge
        ctx.save();
        ctx.translate(-5, 1);
        ctx.rotate(wingAngle);
        ctx.fillStyle = '#4c1d95';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(-6, -8, -11, -5);
        ctx.quadraticCurveTo(-7, -2, -12, 0);
        ctx.quadraticCurveTo(-7, 2, -10, 6);
        ctx.quadraticCurveTo(-5, 4, 0, 3);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#1e0533';
        ctx.lineWidth = 1.3;
        ctx.stroke();
        ctx.restore();
        break;
      }

      case 'santa': {
        // Round red Santa bird: white fluffy beard, belt with buckle
        this.birdRadial(ctx, 0, 0, R, '#f87171', '#e11d48', '#7f1d1d', '#450a0a', 2.5);
        // fluffy white bib on the lower face/belly
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(-2, 3.5, R - 5.5, 0, Math.PI * 2);
        ctx.fill();
        // black belt across the belly with gold buckle
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(-R, 5, R * 2, 4.5);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(-2.5, 5, 5, 4.5);
        // rosy cheeks
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.beginPath();
        ctx.arc(-5, -1, 2.2, 0, Math.PI * 2);
        ctx.fill();
        this.birdEye(ctx, 6, -5, 5, { pupil: '#0b1220' });
        this.birdBeak(ctx, bc);
        // Santa hat
        ctx.fillStyle = '#e11d48';
        ctx.beginPath();
        ctx.moveTo(-R + 3, -R + 1);
        ctx.lineTo(0, -R - 12);
        ctx.lineTo(R - 3, -R + 1);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-R + 1, -R + 1, R * 2 - 2, 4);
        ctx.beginPath();
        ctx.arc(0, -R - 12, 3.2, 0, Math.PI * 2);
        ctx.fill();
        this.birdWing(ctx, wingAngle, '#ffffff', '#450a0a', 7, 4.8, -1);
        break;
      }

      case 'party': {
        // New Year: a soft, drooping party hat, not a pyramid. Rounded body,
        // flopped tip with pompom, cream spots, classic conical party silhouette.
        this.birdRadial(ctx, 0, 0, R, '#fde68a', '#facc15', '#b45309', '#422006', 2.5);
        ctx.fillStyle = '#fef9c3';
        ctx.beginPath();
        ctx.arc(-2, 4, R - 5.5, 0, Math.PI * 2);
        ctx.fill();
        // Eye shine
        this.birdEye(ctx, 6, -5, 5, { pupil: '#0b1220' });
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.beginPath();
        ctx.arc(5.2, -6.2, 1.4, 0, Math.PI * 2);
        ctx.fill();
        this.birdBeak(ctx, bc);
        // Soft, rounded cone body — quadratic curves, not straight sides
        ctx.fillStyle = '#c81e1e';
        ctx.beginPath();
        ctx.moveTo(-R + 1.5, -R + 2);
        ctx.quadraticCurveTo(-R * 0.45, -R - 3, -2, -R - 10);
        ctx.quadraticCurveTo(0.5, -R - 11.5, 2.2, -R - 6.5);
        ctx.quadraticCurveTo(3.5, -R - 2.5, R - 1.5, -R + 2);
        ctx.closePath();
        ctx.fill();
        // Cream polka spots on the cone
        ctx.fillStyle = '#fef3c7';
        [[-4.2, -R + 6.2, 1.6], [1.2, -R + 3.2, 1.9], [-1.4, -R - 1.6, 1.3]].forEach(([sx, sy, r]) => {
          ctx.beginPath();
          ctx.ellipse(sx, sy, r, r * 0.85, 0, 0, Math.PI * 2);
          ctx.fill();
        });
        // Flop pompom at the drooping tip
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(1.8, -R - 10, 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.arc(0, -R - 13, 2.3, 0, Math.PI * 2);
        ctx.fill();
        this.birdWing(ctx, wingAngle, '#fef9c3', '#422006', 7, 4.8, 0);
        break;
      }

      case 'cupid': {
        // White-pink cupid bird with heart-shaped wings, rosy cheeks
        this.birdRadial(ctx, 0, 0, R, '#ffffff', '#fbcfe8', '#f472b6', '#9f1239', 2.5);
        // heart wings, drawn in one piece with the flap
        const heart = (hx, hy, s, fill, stroke) => {
          ctx.fillStyle = fill;
          ctx.beginPath();
          ctx.moveTo(hx, hy + s * 0.85);
          ctx.bezierCurveTo(hx - s * 1.15, hy + s * 0.25, hx - s * 0.78, hy - s * 0.75, hx, hy - s * 0.12);
          ctx.bezierCurveTo(hx + s * 0.78, hy - s * 0.75, hx + s * 1.15, hy + s * 0.25, hx, hy + s * 0.85);
          ctx.closePath();
          ctx.fill();
          if (stroke) {
            ctx.strokeStyle = stroke;
            ctx.lineWidth = 1.4;
            ctx.stroke();
          }
        };
        ctx.save();
        ctx.translate(-3, 1);
        ctx.rotate(wingAngle);
        heart(0, 0, 5.5, '#fb7185', '#9f1239');
        ctx.restore();
        // rosy cheeks
        ctx.fillStyle = 'rgba(251,113,133,0.65)';
        ctx.beginPath();
        ctx.arc(-5, 2, 2.4, 0, Math.PI * 2);
        ctx.fill();
        this.birdEye(ctx, 6, -5, 5, { pupil: '#0b1220' });
        // almost no beak: a tiny pink triangle
        ctx.fillStyle = '#fb7185';
        ctx.strokeStyle = '#9f1239';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(11, 0);
        ctx.lineTo(15.5, 2.2);
        ctx.lineTo(11, 4.4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // outer wing, the other heart, slightly behind
        ctx.save();
        ctx.translate(-10, -1);
        ctx.rotate(-wingAngle * 0.6);
        ctx.globalAlpha = 0.9;
        heart(0, 0, 4.5, '#fecdd3', '#9f1239');
        ctx.restore();
        ctx.globalAlpha = 1;
        break;
      }

      case 'bunny': {
        // Lavender bunny bird: tall ears, pink nose, buck teeth
        this.birdRadial(ctx, 0, 0, R, '#ddd6fe', '#a78bfa', '#4c1d95', '#2e1065', 2.5);
        ctx.fillStyle = '#ede9fe';
        ctx.beginPath();
        ctx.arc(-2, 3, R - 5, 0, Math.PI * 2);
        ctx.fill();
        // ears
        const ear = (ex) => {
          ctx.fillStyle = '#a78bfa';
          ctx.beginPath();
          ctx.ellipse(ex, -R - 4, 3.4, 7.2, (ex < 0 ? 0.08 : -0.08), 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#2e1065';
          ctx.lineWidth = 1.6;
          ctx.stroke();
          ctx.fillStyle = '#fda4af';
          ctx.beginPath();
          ctx.ellipse(ex, -R - 4.4, 1.5, 4.8, (ex < 0 ? 0.08 : -0.08), 0, Math.PI * 2);
          ctx.fill();
        };
        ear(-4.5);
        ear(5.5);
        // pink nose right where the beak would be
        ctx.fillStyle = '#fb7185';
        ctx.beginPath();
        ctx.moveTo(11.5, 1.2);
        ctx.lineTo(15.5, 3.4);
        ctx.lineTo(11.5, 5.6);
        ctx.closePath();
        ctx.fill();
        // buck teeth
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(10.5, 6.2, 2, 2.6);
        ctx.fillRect(13.4, 6.2, 2, 2.6);
        this.birdEye(ctx, 6, -5, 5, { pupil: '#0b1220' });
        // tail puff
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(-R + 1.5, 2, 3.4, 0, Math.PI * 2);
        ctx.fill();
        this.birdWing(ctx, wingAngle, '#ddd6fe', '#2e1065', 6.4, 4.4, 0);
        break;
      }

      case 'donut': {
        // Pink frosted donut: sprinkles, hole shadow
        this.birdRadial(ctx, 0, 0, R, '#f9a8d4', '#ec4899', '#831843', '#3b0524', 2.5);
        // hole shadow in the middle
        ctx.fillStyle = '#831843';
        ctx.beginPath();
        ctx.ellipse(0, 2, 5.6, 4.4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#be185d';
        ctx.beginPath();
        ctx.ellipse(0, 1.4, 3.9, 3, 0, 0, Math.PI * 2);
        ctx.fill();
        // sprinkles
        const sprinkles = [
          [-7, -6, '#fde047', 0.4], [1, -9, '#38bdf8', -0.2], [8, -6, '#a78bfa', 0.9],
          [-5, 6, '#22c55e', -0.7], [6, 6, '#fb923c', 0.2]
        ];
        sprinkles.forEach(([sx, sy, col, rot]) => {
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(rot);
          ctx.fillStyle = col;
          ctx.fillRect(-1.8, -0.65, 3.6, 1.3);
          ctx.restore();
        });
        this.birdEye(ctx, 6, -5, 5, { pupil: '#0b1220' });
        this.birdBeak(ctx, bc);
        // frosting shine
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.beginPath();
        ctx.arc(-5.2, -6.2, 2.2, 0, Math.PI * 2);
        ctx.fill();
        this.birdWing(ctx, wingAngle, '#fbcfe8', '#831843', 7, 4.8, 0);
        break;
      }

      case 'tang': {
        // Teal tang fish-bird with dorsal crest and flowing side fins
        this.birdRadial(ctx, 0, 0, R, '#5eead4', '#2dd4bf', '#0f766e', '#042f2e', 2.5);
        ctx.fillStyle = '#ccfbf1';
        ctx.beginPath();
        ctx.arc(-2, 3, R - 5, 0, Math.PI * 2);
        ctx.fill();
        // dorsal crest fin along the top of the head
        const crest = ctx.createLinearGradient(0, -R - 8, 0, -R + 2);
        crest.addColorStop(0, '#fde047');
        crest.addColorStop(1, '#d9a80b');
        ctx.fillStyle = crest;
        ctx.beginPath();
        ctx.moveTo(-8, -R + 2);
        ctx.lineTo(-4, -R - 7);
        ctx.lineTo(0, -R + 2);
        ctx.lineTo(3, -R - 7);
        ctx.lineTo(7, -R + 2);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        // tang eye: stern, angled
        this.birdEye(ctx, 6, -5, 5, { pupil: '#0b1220', brow: '#042f2e' });
        // shoulder/brush marks typical of tangs
        ctx.fillStyle = '#f97316';
        ctx.beginPath();
        ctx.ellipse(-6, -2, 2.6, 2, 0, 0, Math.PI * 2);
        ctx.fill();
        // tiny lips
        ctx.fillStyle = '#fb7185';
        ctx.beginPath();
        ctx.ellipse(12.5, 2.6, 2.4, 1.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#9f1239';
        ctx.lineWidth = 1;
        ctx.stroke();
        // flowing side fins, long ribbons under the body
        const fin = (sign, alpha) => {
          ctx.save();
          ctx.translate(-5, 2);
          ctx.rotate(wingAngle * sign);
          ctx.globalAlpha = alpha;
          ctx.fillStyle = '#0d9488';
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(-7, 4, -9, 11);
          ctx.quadraticCurveTo(-5, 9, -2, 12);
          ctx.quadraticCurveTo(0, 6, 0, 0);
          ctx.closePath();
          ctx.fill();
          ctx.globalAlpha = 1;
          ctx.restore();
        };
        fin(1, 0.85);
        fin(-1, 0.65);
        break;
      }

      default: {
        // Classic: yellow bird, faithful to the original look
        this.birdRadial(ctx, 0, 0, R, '#fde68a', '#facc15', '#ca8a04', '#7a4c00', 2.5);
        ctx.fillStyle = bc.belly;
        ctx.beginPath();
        ctx.arc(-2, 3, R - 5, 0, Math.PI * 2);
        ctx.fill();
        this.birdEye(ctx, 6, -5, 5, { pupil: '#0b1220' });
        this.birdBeak(ctx, bc);
        this.birdWing(ctx, wingAngle, '#ffffff', '#ca8a04', 7, 5, 0);
      }
    }

    ctx.restore();
  },

  /** A decorated tree in the back; its lights come on one at a time. */
  drawChristmasTree(ctx, groundY) {
    const cx = this.width * 0.84;
    const baseY = groundY + 2;
    const scale = this.height / 520;
    const tiers = [
      { w: 78 * scale, h: 58 * scale, y: baseY - 12 * scale },
      { w: 58 * scale, h: 48 * scale, y: baseY - 52 * scale },
      { w: 40 * scale, h: 38 * scale, y: baseY - 88 * scale }
    ];

    // Trunk
    ctx.fillStyle = '#3a1f0e';
    ctx.fillRect(cx - 7 * scale, baseY - 10 * scale, 14 * scale, 10 * scale);

    // Tier silhouettes with a snowy top edging each branch row
    tiers.forEach((tier, i) => {
      ctx.fillStyle = i === 0 ? '#16301c' : (i === 1 ? '#1b3b22' : '#214a2b');
      ctx.beginPath();
      ctx.moveTo(cx - tier.w / 2, tier.y);
      ctx.lineTo(cx, tier.y - tier.h);
      ctx.lineTo(cx + tier.w / 2, tier.y);
      ctx.closePath();
      ctx.fill();
      // snow rim, a lighter band on each tier edge
      ctx.fillStyle = 'rgba(240,248,255,0.72)';
      ctx.beginPath();
      ctx.moveTo(cx - tier.w / 2, tier.y);
      ctx.lineTo(cx - tier.w * 0.32, tier.y - tier.h * 0.28);
      ctx.lineTo(cx - tier.w * 0.32, tier.y);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx + tier.w / 2, tier.y);
      ctx.lineTo(cx + tier.w * 0.32, tier.y - tier.h * 0.28);
      ctx.lineTo(cx + tier.w * 0.32, tier.y);
      ctx.closePath();
      ctx.fill();
    });

    // A fixed position star at the apex
    const lightCount = Math.min(this.score, 20);
    const apex = tiers[tiers.length - 1];
    const starY = apex.y - apex.h - 1;
    const starLit = lightCount >= 18;
    this.drawStar(ctx, cx, starY, 4.6 * scale, starLit ? '#fde047' : '#8f9b87', starLit);

    // 20 lights cascading on as score grows; each position is fixed so the
    // tree lights up the same way every run.
    const rand = this.decorRng(99173);
    const lampColors = ['#fde047', '#fb7185', '#60a5fa', '#a78bfa', '#fbbf24', '#4ade80'];
    const rows = [
      { w: tiers[0].w * 0.62, y: tiers[0].y - tiers[0].h * 0.12, count: 5 },
      { w: tiers[0].w * 0.78, y: tiers[0].y - tiers[0].h * 0.42, count: 6 },
      { w: tiers[1].w * 0.62, y: tiers[1].y - tiers[1].h * 0.15, count: 5 },
      { w: tiers[1].w * 0.75, y: tiers[1].y - tiers[1].h * 0.45, count: 3 },
      { w: tiers[2].w * 0.75, y: tiers[2].y - tiers[2].h * 0.35, count: 1 }
    ];
    // Distribute 20 bulbs across the rows (5+6+5+3+1).
    const flat = [];
    rows.forEach((row, ri) => {
      for (let i = 0; i < row.count; i++) {
        const t = row.count === 1 ? 0.5 : (i + 0.5) / row.count;
        const x = cx - row.w / 2 + row.w * t;
        flat.push({ x, y: row.y, color: lampColors[(i + ri * 2) % lampColors.length] });
      }
    });
    flat.forEach((bulb, i) => {
      const lit = i < lightCount;
      if (lit) {
        const glow = ctx.createRadialGradient(bulb.x, bulb.y, 0, bulb.x, bulb.y, 9 * scale);
        glow.addColorStop(0, bulb.color);
        glow.addColorStop(0.45, this.withAlpha(bulb.color, 0.55));
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(bulb.x, bulb.y, 9 * scale, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = lit ? bulb.color : '#1c2a1c';
      ctx.beginPath();
      ctx.arc(bulb.x, bulb.y, lit ? 2.2 * scale : 1.6 * scale, 0, Math.PI * 2);
      ctx.fill();
    });
  },

  drawStar(ctx, cx, cy, r, fill, glow) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const radius = i % 2 === 0 ? r : r * 0.45;
      const angle = (Math.PI / 5) * i - Math.PI / 2;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    if (glow) {
      const aura = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 3.2);
      aura.addColorStop(0, 'rgba(253,224,71,0.55)');
      aura.addColorStop(1, 'rgba(253,224,71,0)');
      ctx.fillStyle = aura;
      ctx.fillRect(-r * 4, -r * 4, r * 8, r * 8);
      ctx.fillStyle = fill;
    }
    ctx.fill();
    ctx.restore();
  },

  /** Turn '#rrggbb' into rgba(r,g,b,a). */
  withAlpha(hex, a) {
    const p = parseInt(hex.slice(1), 16);
    const r = (p >> 16) & 255, g = (p >> 8) & 255, b = p & 255;
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  },

  /** Fireworks state for the New Year theme. Lazy, persistent for the session. */
  newYearState() {
    if (!this._nyState) {
      const rand = this.decorRng(31337);
      const colors = ['#fde047', '#fb7185', '#60a5fa', '#a78bfa', '#4ade80', '#f472b6', '#fb923c'];
      this._nyState = {
        rockets: [],
        sparks: [],
        balloons: [],
        nextRocket: 0,
        colors,
        bunting: []
      };
      for (let i = 0; i < 5; i++) {
        this._nyState.balloons.push({
          x: 30 + rand() * 300,
          y: 40 + rand() * 160,
          size: 6.5 + rand() * 4,
          hue: ['#f43f5e', '#fde047', '#22c55e', '#38bdf8', '#a78bfa'][Math.floor(rand() * 5)],
          phase: rand() * Math.PI * 2,
          speed: 0.35 + rand() * 0.25
        });
      }
      for (let i = 0; i < 7; i++) {
        this._nyState.bunting.push({
          x: 10 + i * 56,
          y: i % 2 === 0 ? 14 : 22,
          color: colors[i % colors.length]
        });
      }
    }
    return this._nyState;
  },

  drawNewYearDecor(ctx, groundY) {
    const state = this.newYearState();
    const now = performance.now() / 1000;

    // Swag of bunting flags hanging in a lazy wave across the top
    ctx.save();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    const anchors = [
      { x: 6, y: 8 },
      { x: this.width / 2, y: 22 },
      { x: this.width - 6, y: 8 }
    ];
    ctx.beginPath();
    ctx.moveTo(anchors[0].x, anchors[0].y);
    ctx.quadraticCurveTo(anchors[1].x, anchors[1].y + 6, anchors[2].x, anchors[2].y);
    ctx.stroke();
    state.bunting.forEach(b => {
      const onMid = b.x < this.width * 0.5
        ? b.y + (1 - (b.x / (this.width * 0.5))) * 10
        : 8 + ((b.x - this.width * 0.5) / (this.width * 0.5)) * 10;
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.moveTo(b.x, onMid);
      ctx.lineTo(b.x + 9, onMid);
      ctx.lineTo(b.x + 4.5, onMid + 12);
      ctx.closePath();
      ctx.fill();
    });

    // Gold balloons bobbing gently
    state.balloons.forEach(b => {
      const y = b.y + Math.sin(now * 1.4 + b.phase) * 3;
      // string
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(b.x, y + b.size + 1);
      ctx.lineTo(b.x, y + b.size + 5);
      ctx.stroke();
      // body + highlight
      ctx.fillStyle = b.hue;
      ctx.beginPath();
      ctx.ellipse(b.x, y, b.size * 0.82, b.size, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath();
      ctx.ellipse(b.x - b.size * 0.28, y - b.size * 0.3, b.size * 0.22, b.size * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();
    });

    // Rise a rocket every ~2.8s
    if (now >= state.nextRocket) {
      const rand = this.decorRng(Date.now() & 0xffff);
      state.rockets.push({
        x: 40 + rand() * (this.width - 80),
        y: this.height + 10,
        vy: -(3.6 + rand() * 1.4),
        hue: state.colors[Math.floor(rand() * state.colors.length)]
      });
      state.nextRocket = now + 2.2 + rand() * 1.6;
    }

    // Update and draw rockets
    state.rockets = state.rockets.filter(r => {
      r.y += r.vy;
      r.vy += 0.03; // mild gravity
      ctx.fillStyle = 'rgba(255,255,235,0.9)';
      ctx.fillRect(r.x - 1, r.y, 2, 5);
      ctx.fillStyle = r.hue;
      ctx.fillRect(r.x - 0.8, r.y + 4, 1.6, 2.2);
      // trail sparks
      if (Math.random() < 0.5) {
        state.sparks.push({
          x: r.x + (Math.random() - 0.5) * 3,
          y: r.y + 5,
          vx: (Math.random() - 0.5) * 0.7,
          vy: 0.6 + Math.random() * 0.8,
          life: 0.9,
          color: 'rgba(255,255,235,0.85)'
        });
      }
      // burst on apex
      if (r.vy > -0.6) {
        const burstColor = r.hue;
        for (let i = 0; i < 26; i++) {
          const angle = (Math.PI * 2 * i) / 26 + Math.random() * 0.2;
          state.sparks.push({
            x: r.x, y: r.y,
            vx: Math.cos(angle) * (1.6 + Math.random() * 1.6),
            vy: Math.sin(angle) * (1.6 + Math.random() * 1.6),
            life: 1,
            color: burstColor
          });
        }
        return false;
      }
      return r.y > -20;
    });

    // Sparks update + draw with fade
    state.sparks = state.sparks.filter(s => {
      s.x += s.vx;
      s.y += s.vy;
      s.vy += 0.028;
      s.life -= 0.018;
      if (s.life <= 0) return false;
      ctx.globalAlpha = Math.max(0, s.life);
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 1.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      return true;
    });

    ctx.restore();
  },

  draw() {
    const ctx = this.ctx;
    if (!ctx) return;

    const theme = this.theme();
    const groundY = this.height - this.groundHeight;
    // Every theme ships a fixed sky now. Classic Day keeps its original noon
    // hues; the rest of the sets carry their own scene.
    let sky = theme.sky
      ? { top: theme.sky.top, mid: theme.sky.mid, low: theme.sky.low, tint: 'rgba(255,255,255,0)', light: 1, stars: theme.stars || 0 }
      : { top: '#4ec0ca', mid: '#74c9d2', low: '#d3f2f4', tint: 'rgba(255,255,255,0)', light: 1, stars: 0 };

    /* Where the frame sits between the last two steps of the game.
     *
     * The bird and the pipes are drawn here rather than on the state of the
     * last step, so they move smoothly even when the device cannot draw a
     * frame for every step. Without this the bird jumps from one place to
     * the next every time a frame arrives late, and a late frame looks
     * exactly like the player mistimed a tap. */
    const alpha = Math.min(1, Math.max(0, this.accumulator / FLAPPY_STEP));
    const birdY = this.prevBirdY + (this.bird.y - this.prevBirdY) * alpha;
    const birdRotation =
      this.prevBirdRotation +
      (this.bird.rotation - this.prevBirdRotation) * alpha;

    const skyGrad = ctx.createLinearGradient(0, 0, 0, groundY);
    skyGrad.addColorStop(0, sky.top);
    skyGrad.addColorStop(0.7, sky.mid);
    skyGrad.addColorStop(1, sky.low);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, this.width, this.height);

    // Stars come out as the sun goes down
    if (sky.stars > 0.01) {
      const now = performance.now();
      const stars = this.stars;
      if (!this._twinkle || this._twinkle.length !== stars.length) {
        this._twinkle = new Float32Array(stars.length);
      }
      const twinkle = this._twinkle;
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        twinkle[i] =
          sky.stars * (0.55 + 0.45 * Math.sin(now / 420 + s.phase * s.speed)) * 0.9;
      }
      /* The stars are drawn in a few groups instead of one by one.
       *
       * Each of the forty six stars had a fill of its own, and filling a
       * path is the most expensive thing a canvas does. Six fills look the
       * same and cost a fraction of it. */
      const BUCKETS = 6;
      for (let b = 0; b < BUCKETS; b++) {
        const low = b / BUCKETS;
        const high = (b + 1) / BUCKETS;
        ctx.beginPath();
        let any = false;
        for (let i = 0; i < stars.length; i++) {
          const a = twinkle[i];
          if (a < low || a >= high) continue;
          const s = stars[i];
          // moveTo keeps the stars from being joined to each other by a line
          ctx.moveTo(s.x + s.r, s.y);
          ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
          any = true;
        }
        if (!any) continue;
        ctx.fillStyle = `rgba(255, 255, 255, ${((low + high) / 2).toFixed(3)})`;
        ctx.fill();
      }
    }

    // A decorated tree for Christmas: 20 lights come online one at a time as
    // the player wins points. Behind the clouds so it sits in the scene.
    if (theme.id === 'christmas') {
      this.drawChristmasTree(ctx, groundY);
    }
    if (theme.id === 'newyear') {
      this.drawNewYearDecor(ctx, groundY);
    }

    this.drawCelestial(ctx, sky, groundY);

    ctx.fillStyle = theme.cloudColor || 'rgba(255,255,255,0.92)';
    this.clouds.forEach(c => {
      ctx.beginPath();
      ctx.arc(c.x, c.y, 20 * c.scale, 0, Math.PI * 2);
      ctx.arc(c.x + 22 * c.scale, c.y - 6 * c.scale, 24 * c.scale, 0, Math.PI * 2);
      ctx.arc(c.x + 46 * c.scale, c.y, 18 * c.scale, 0, Math.PI * 2);
      ctx.fill();
    });

    this.drawDecor(ctx, groundY);

    // Every theme ships with its own paint set, so no mixing happens here:
    // the fixed sky IS the classic palette, snapshotted.
    const pipeBody = (theme.pipe && theme.pipe.body) || '#73bf2e';
    const pipeLip  = (theme.pipe && theme.pipe.lip)  || '#82cf36';
    const pipeEdge = (theme.pipe && theme.pipe.edge) || '#558022';
    const pipeStripes = !!(theme.pipe && theme.pipe.stripes);

    this.pipes.forEach(p => {
      // The pipe is drawn between the two steps, like the bird
      const x = p.prevX + (p.x - p.prevX) * alpha;
      ctx.fillStyle = pipeBody;
      ctx.strokeStyle = pipeEdge;
      ctx.lineWidth = 3;

      ctx.fillRect(x, 0, this.pipeWidth, p.topHeight);
      ctx.strokeRect(x, -2, this.pipeWidth, p.topHeight + 2);

      const lipHeight = 20;
      const lipOverlap = 4;
      ctx.fillStyle = pipeLip;
      ctx.fillRect(x - lipOverlap, p.topHeight - lipHeight, this.pipeWidth + lipOverlap * 2, lipHeight);
      ctx.strokeRect(x - lipOverlap, p.topHeight - lipHeight, this.pipeWidth + lipOverlap * 2, lipHeight);

      const bottomHeight = this.height - this.groundHeight - p.bottomY;
      ctx.fillStyle = pipeBody;
      ctx.fillRect(x, p.bottomY, this.pipeWidth, bottomHeight);
      ctx.strokeRect(x, p.bottomY, this.pipeWidth, bottomHeight);

      ctx.fillStyle = pipeLip;
      ctx.fillRect(x - lipOverlap, p.bottomY, this.pipeWidth + lipOverlap * 2, lipHeight);
      ctx.strokeRect(x - lipOverlap, p.bottomY, this.pipeWidth + lipOverlap * 2, lipHeight);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.fillRect(x + 5, 0, 5, p.topHeight);
      ctx.fillRect(x + 5, p.bottomY, 5, bottomHeight);

      if (pipeStripes) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, -2, this.pipeWidth, p.topHeight + 2);
        ctx.rect(x, p.bottomY, this.pipeWidth, bottomHeight);
        ctx.clip();
        ctx.translate(x + this.pipeWidth / 2, 0);
        ctx.rotate(-0.5);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
        // Two loops would leave a seam where rotate meets the clip; a single
        // wide sweep covers both segments since the clip limits it.
        const span = this.height * 2;
        for (let sx = -span; sx < span; sx += 24) {
          ctx.fillRect(sx, -span, 10, span * 2);
        }
        ctx.restore();
      }
    });

    const grass = (theme.ground && theme.ground.grass) || '#73bf2e';
    const grassEdge = (theme.ground && theme.ground.grassEdge) || '#558022';
    const soil = (theme.ground && theme.ground.soil) || '#ded895';
    const soilEdge = (theme.ground && theme.ground.soilEdge) || '#cbb868';

    ctx.fillStyle = soil;
    ctx.fillRect(0, groundY, this.width, this.groundHeight);

    ctx.fillStyle = grass;
    ctx.fillRect(0, groundY, this.width, 12);
    ctx.fillStyle = grassEdge;
    ctx.fillRect(0, groundY + 10, this.width, 3);

    // The stripes of the soil are one path with one stroke, instead of a
    // stroke for every one of them
    ctx.strokeStyle = soilEdge;
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = -20 - this.groundOffset; x < this.width + 20; x += 16) {
      ctx.moveTo(x, groundY + 14);
      ctx.lineTo(x + 10, this.height);
    }
    ctx.stroke();

    this.drawBird(ctx, birdY, birdRotation);

    // Night falls over the whole scene, then the score is drawn on top of it
    // so it stays readable at any hour
    ctx.fillStyle = sky.tint;
    ctx.fillRect(0, 0, this.width, this.height);

    if (this.gameState === 'playing') {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 5;
      ctx.font = '26px "Press Start 2P", monospace, sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeText(this.score.toString(), this.width / 2, 60);
      ctx.fillText(this.score.toString(), this.width / 2, 60);
    }

    // '+1' floater on every pipe passed — a quiet jolt of feedback
    if (this.scoreFlash) {
      const age = performance.now() - this.scoreFlash.t0;
      const k = age / 700;
      if (k >= 1) {
        this.scoreFlash = null;
      } else {
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - k);
        ctx.font = '22px "Press Start 2P", monospace, sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = 'rgba(20,16,4,0.75)';
        ctx.lineWidth = 4;
        ctx.fillStyle = '#fde047';
        const y = 96 - k * 36;
        ctx.strokeText('+1', this.width / 2, y);
        ctx.fillText('+1', this.width / 2, y);
        ctx.restore();
      }
    }
  },

  loop(now) {
    if (!this.isRunning) return;

    /* The simulation runs in fixed steps of a sixtieth of a second, and the
     * number of steps is taken from the real time that passed.
     *
     * It used to move one step per animation frame, which tied the speed of
     * the game to the frame rate of the device: a phone that could only
     * manage 30 frames a second played the game at half speed, and the
     * cheaper the frame the slower the game felt. A long stall is still
     * capped, so the bird can never be teleported through a pipe. */
    if (!this.lastTime) this.lastTime = now;
    this.accumulator += Math.min((now - this.lastTime) / 1000, 0.25);
    this.lastTime = now;

    let steps = 0;
    while (this.accumulator >= FLAPPY_STEP && steps < 15) {
      this.update();
      this.accumulator -= FLAPPY_STEP;
      steps++;
    }
    // Too far behind to catch up: drop the backlog rather than spiral
    if (steps >= 15) this.accumulator = 0;

    this.draw();
    this.animId = requestAnimationFrame(this.loop);
  }
};

// =======================================================
// CHESS PIECES
// =======================================================
//
// The artwork itself lives in chess-pieces.js: the Cburnett set, the same
// pieces chess.com and lichess draw, kept there with its licence note. This
// accessor is the only way the board, the captured trays and the promotion
// picker reach it, so the three cannot drift apart.

function getPieceSvg(type, color) {
  const set = CHESS_PIECE_SVG[color === 'b' ? 'b' : 'w'];
  return (set && set[type]) || '';
}

/* Lichess online is a lazily-fetched chunk: the OTB player never downloads
   or parses it, and this promise is memoised so a double tap loads it once.
   lichess.js defines the `chessOnline` object; its init() is called here so
   wiring happens exactly once. */
function loadLichessModule() {
  if (window.__lichessModulePromise) return window.__lichessModulePromise;
  window.__lichessModulePromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'lichess.js';
    script.onload = () => {
      try {
        chessOnline.init();
        resolve(chessOnline);
      } catch (err) {
        window.__lichessModulePromise = null;
        reject(err);
      }
    };
    script.onerror = () => {
      delete window.__lichessModulePromise;
      reject(new Error('lichess.js failed to load'));
    };
    document.body.appendChild(script);
  });
  return window.__lichessModulePromise;
}

// =======================================================
// CHESS GAME UI LAYER
// =======================================================
//
// All rules live in chess-core.js; this object only handles presentation and
// input. The previous version computed its own moves inline and only ever
// produced pseudo-legal ones, which is what allowed illegal moves. It now
// delegates to chessGenerateLegalMoves, so anything highlighted on the board
// is genuinely legal.

const chessGame = {
  state: null,
  selected: null,
  legalForSelected: [],
  capturedWhite: [],   // white pieces that have been captured
  capturedBlack: [],
  moveLog: [],
  pendingPromotion: null, // { r, c } awaiting a promotion choice
  // Three explicit modes rather than one on/off toggle, because "bot off"
  // alone makes 2-player play look like an absence of a feature rather than
  // a real choice, and because the engine-vs-engine match is a third thing
  // entirely rather than a flavour of the second.
  //   'local'    - both sides played by the human on this device
  //   'stockfish'- human plays white, engine plays black
  //   'duel'     - two engines play each other (see chessDuel below)
  //   'quiz'     - two-player board plus the move-counting quiz (chessQuiz)
  mode: 'local',
  botEnabled: false,
  duelActive: false,
  quizActive: false,
  // Lichess online play lives inside the 2-player tab as the "Lichess" choice
  // next to Pass & Play. While the choice is active the board is owned by the
  // online controller (locks itself except on our move). Only the choice
  // machinery in app.js touches this flag; chessOnline refines the rest.
  onlineActive: false,
  botSide: 'b',
  botThinking: false,
  // Bumped whenever the bot engine is disposed. A search or load that was in
  // flight across the disposal must not touch the board or the status line
  // after the player has moved to another mode.
  botEngineEpoch: 0,
  botDepth: 12,
  // Set while the coach panel is showing an imported game on the board. The
  // live game's fields are parked in here until the review closes; see
  // startReview/endReview below.
  review: null,
  // The squares of the move being reviewed, tinted by its verdict:
  // { from: {r,c}, to: {r,c}, tone: 'blunder' }.
  reviewMark: null,
  // Set by the opening drill in chess-coach.js. While it is set the board
  // hands clicks to it instead of playing a normal game.
  drill: null,
  // Every position of the current game (FEN), for the previous/next bar.
  history: [],
  browseIndex: 0,
  browsing: false,

  init() {
    this.boardEl = document.getElementById('chessboard');
    this.turnPill = document.getElementById('chess-turn-pill');
    this.turnText = document.getElementById('turn-text');
    this.moveCountEl = document.getElementById('chess-move-count');
    this.capturedTrayEl = document.getElementById('captured-strip');
    this.capturedPlaceholderEl = document.getElementById('captured-placeholder');
    this.capturedWhiteEl = document.getElementById('captured-white');
    this.capturedBlackEl = document.getElementById('captured-black');
    this.statusEl = document.getElementById('chess-status');
    this.moveLogEl = document.getElementById('chess-move-log');
    this.botBtn = document.getElementById('btn-stockfish');
    this.promoEl = document.getElementById('promotion-picker');
    this.modeLocalBtn = document.getElementById('chess-mode-local');
    this.modeBotBtn = document.getElementById('chess-mode-stockfish');
    this.modeDuelBtn = document.getElementById('chess-mode-duel');
    this.modeQuizBtn = document.getElementById('chess-mode-quiz');
    this.modeLabel = document.getElementById('chess-mode-label');

    this.resetBtn = document.getElementById('btn-reset-chess');
    if (this.resetBtn) {
      this.resetBtn.addEventListener('click', () => this.reset());
    }

    // The two buttons of the 2-player sub-choice row. The Lichess module
    // itself is loaded lazily on first use, so OTB players never pay for it.
    this.choicePassBtn = document.getElementById('choice-passplay');
    this.choiceLichessBtn = document.getElementById('choice-lichess');
    this.choiceRow = document.getElementById('chess-choice-row');
    this.lichessPanel = document.getElementById('chess-lichess-panel');
    if (this.choicePassBtn) {
      this.choicePassBtn.addEventListener('click', () => this.setLocalChoice('passplay'));
    }
    if (this.choiceLichessBtn) {
      this.choiceLichessBtn.addEventListener('click', () => this.setLocalChoice('lichess'));
    }

    if (this.modeLocalBtn) {
      this.modeLocalBtn.addEventListener('click', () => this.setMode('local'));
    }
    if (this.modeBotBtn) {
      this.modeBotBtn.addEventListener('click', () => this.setMode('stockfish'));
    }
    if (this.modeDuelBtn) {
      this.modeDuelBtn.addEventListener('click', () => this.setMode('duel'));
    }
    if (this.modeQuizBtn) {
      this.modeQuizBtn.addEventListener('click', () => this.setMode('quiz'));
    }

    if (this.botBtn) {
      this.botBtn.addEventListener('click', () => {
        this.setMode(this.mode === 'stockfish' ? 'local' : 'stockfish');
      });
    }

    if (this.promoEl) {
      this.promoEl.addEventListener('click', (e) => {
        const choice = e.target.closest('[data-piece]');
        if (choice) this.completePromotion(choice.dataset.piece);
      });
    }

    // The board is built once and then only ever updated in place.
    //
    // It used to be rebuilt from scratch on every render, and a render happens
    // on every single tap. That meant each tap created 64 elements, attached
    // 64 event listeners, threw all of that away, and then re-parsed up to 32
    // inline SVG strings for the pieces. On a phone that is the difference
    // between a responsive board and one that feels like it is underwater.
    this.buildBoard();

    // The duel controller is initialised *before* this object's first render,
    // not after. reset() calls updateUI() calls updateModeUI() calls
    // chessDuel.syncVisibility(), so anything reached from there runs against
    // a controller whose element map is still being built. Building it first
    // means the ordering stops being load-bearing.
    chessDuel.init();

    // The quiz controller is built here for the same reason: it is reached
    // from updateModeUI() and from reset(), both of which run below.
    chessQuiz.init();

    this.reset();
  },

  // `startState` lets the 2x match hand in a chosen starting position - an
  // engine match set up from an opening, or from a pasted FEN - without this
  // object needing to know anything about where that position came from.
  reset(startState) {
    // Live online game: the board is not ours to wipe. The Reset button is
    // hidden in this state, so reaching here means a programmatic caller -
    // all of them are fine to ignore.
    if (typeof chessOnline !== 'undefined' && chessOnline.matchLive && chessOnline.matchLive()) {
      return;
    }
    if (this.review) this.endReview();
    if (this.drill) {
      const drill = this.drill;
      this.drill = null;
      if (drill.cancel) drill.cancel();
    }
    // The duel controller has to be told first. Resetting writes a record of
    // the match that was in progress, and it takes that record from the move
    // log, the clocks and the final position - all of which this method is
    // about to throw away.
    if (this.duelActive) chessDuel.onBoardReset();

    this.state = startState || chessInitialState();
    this.history = [chessToFen(this.state)];
    this.browseIndex = 0;
    this.browsing = false;
    this.selected = null;
    this.legalForSelected = [];
    this.capturedWhite = [];
    this.capturedBlack = [];
    this.moveLog = [];
    this.pendingPromotion = null;
    this.botThinking = false;
    this.hidePromotion();
    this.setStatus('');
    this.updateUI();
    this.render();
    if (this.botEnabled && !this.duelActive) this.maybeBotMove();

    // The quiz keeps a score and a list of the positions it has seen, and
    // both belong to the game that is ending, not to the next one. It is
    // told last, so that the position the new game starts from is already on
    // the board when it takes note of it.
    if (this.quizActive) chessQuiz.onBoardReset();
    this.boardChanged();
  },

  // --- Game review -------------------------------------------------------
  //
  // The coach panel can show an imported game on this board, one ply at a
  // time. The live game's fields are parked while the review is open and put
  // back when it closes, so reviewing never disturbs a game in progress.

  startReview(game) {
    if (this.duelActive || this.quizActive || this.onlineActive) return false;
    if (!this.review) {
      this.review = {
        state: this.state,
        selected: this.selected,
        legalForSelected: this.legalForSelected,
        capturedWhite: this.capturedWhite,
        capturedBlack: this.capturedBlack,
        moveLog: this.moveLog,
        pendingPromotion: this.pendingPromotion,
        botThinking: this.botThinking,
        // The board may already be turned for a Lichess game; the review puts
        // its own orientation on and has to give this one back.
        lichessFlip: !!(this.boardEl && this.boardEl.classList.contains('lichess-flip'))
      };
    }
    this.review.game = game;
    this.setReviewPly(0);
    return true;
  },

  setReviewPly(ply, mark) {
    if (!this.review) return;
    const game = this.review.game;
    const target = Math.max(0, Math.min(game.plies.length, ply));
    this.review.ply = target;
    this.reviewMark = mark || null;

    const state = chessInitialState();
    for (let i = 0; i < target; i++) {
      const move = chessSanToMove(state, game.plies[i].san);
      if (!move) break;
      chessApplyMove(state, move);
    }

    this.state = state;
    this.selected = null;
    this.legalForSelected = [];
    this.capturedWhite = [];
    this.capturedBlack = [];
    this.moveLog = game.plies.slice(0, target).map(ply => ply.san);
    this.pendingPromotion = null;
    this._moveLogSignature = null;
    this.updateUI();
    this.render();

    // Show the reviewed player's side at the bottom, the way an online game
    // does. The over-the-board Black glyph rotation is for two people sharing
    // one screen and would fight the full-board rotation here.
    if (this.boardEl && this.review) {
      this.boardEl.classList.remove('otb-flip-black');
      this.boardEl.classList.toggle('lichess-flip', game.color === 'b');
    }

    if (this.turnText) {
      this.turnText.textContent = target === 0
        ? 'Starting position'
        : 'Move ' + Math.ceil(target / 2) + ' · ' + game.plies[target - 1].san;
    }
  },

  endReview() {
    if (!this.review) return;
    const saved = this.review;
    this.review = null;
    this.reviewMark = null;
    this.state = saved.state;
    this.selected = saved.selected;
    this.legalForSelected = saved.legalForSelected;
    this.capturedWhite = saved.capturedWhite;
    this.capturedBlack = saved.capturedBlack;
    this.moveLog = saved.moveLog;
    this.pendingPromotion = saved.pendingPromotion;
    this.botThinking = saved.botThinking;
    this._moveLogSignature = null;
    this.updateUI();
    this.render();
    if (this.boardEl) this.boardEl.classList.toggle('lichess-flip', !!saved.lichessFlip);
    this.boardChanged();
  },

  // --- Move browsing (the bar under the board) ---------------------------

  // Steps through the positions of the current game without touching it.
  // Board input is blocked while an older position is shown; going forward
  // to the last position returns to the live game.
  browseTo(index) {
    if (!this.history.length) return;
    const target = Math.max(0, Math.min(this.history.length - 1, index));
    this.browseIndex = target;
    this.browsing = target !== this.history.length - 1;
    this.state = chessFromFen(this.history[target]);
    this.selected = null;
    this.legalForSelected = [];
    this.updateUI();
    this.render();
    if (this.browsing && this.turnText) {
      this.turnText.textContent = 'Reviewing move ' + Math.ceil(target / 2) +
        ' of ' + Math.ceil((this.history.length - 1) / 2);
    }
    this.boardChanged();
  },

  browseStep(delta) {
    if (!this.history.length) return;
    const from = this.browsing ? this.browseIndex : this.history.length - 1;
    this.browseTo(from + delta);
  },

  // Tells the coach bar that the board changed, without coupling the game to
  // it. The bar listens for this event.
  boardChanged() {
    document.dispatchEvent(new CustomEvent('chess:board'));
  },

  // --- Rendering --------------------------------------------------------

  // Creates the 64 squares once and hangs a single delegated listener off the
  // board, instead of one listener per square that is thrown away on every
  // render. The squares carry their own coordinates in data attributes, which
  // is all the click handler needs.
  buildBoard() {
    if (!this.boardEl) return;
    this.boardEl.innerHTML = '';
    this.squares = [];
    const frag = document.createDocumentFragment();

    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const sq = document.createElement('div');
        sq.className = 'chess-square ' + (((r + c) % 2 === 0) ? 'sq-w' : 'sq-b');
        sq.dataset.row = String(r);
        sq.dataset.col = String(c);
        // Board coordinates, inside the squares so they never take space from
        // the board. Both sides are built and CSS shows the pair that is on
        // the viewer's bottom and left edge, so the labels follow the flip.
        const coord = (kind, side, text) => {
          const span = document.createElement('span');
          span.className = 'coord coord-' + kind + ' coord-' + side;
          span.textContent = text;
          sq.appendChild(span);
        };
        if (r === 7) coord('file', 'file-b', 'abcdefgh'[c]);
        if (r === 0) coord('file', 'file-t', 'abcdefgh'[c]);
        if (c === 0) coord('rank', 'rank-l', String(8 - r));
        if (c === 7) coord('rank', 'rank-r', String(8 - r));
        this.squares.push(sq);
        frag.appendChild(sq);
      }
    }
    this.boardEl.appendChild(frag);

    this.boardEl.addEventListener('click', (e) => {
      const sq = e.target.closest('.chess-square');
      if (!sq || !this.boardEl.contains(sq)) return;
      this.onSquareClick(parseInt(sq.dataset.row, 10), parseInt(sq.dataset.col, 10));
    });
  },

  // Updates the squares in place. Nothing is created or destroyed here, and a
  // square whose class has not changed is left completely alone - which, after
  // a move, is most of them.
  render() {
    if (!this.squares) {
      if (!this.boardEl) return;
      this.buildBoard();
      if (!this.squares) return;
    }

    // The quiz marks the moves that counted for the side it is showing, so
    // the player can put their finger on the board and count the same moves
    // the quiz counted. The moves that were left out as blunders are marked
    // as well, because a player who counted one of them is exactly the
    // player who needs to be shown it. The two sets are worked out once per
    // render rather than once per square.
    let quizFrom = null;
    let quizTo = null;
    let quizBadFrom = null;
    let quizBadTo = null;
    const revealed = chessQuiz.highlight;
    if (revealed && revealed.moves) {
      quizFrom = new Set();
      quizTo = new Set();
      for (const m of revealed.moves) {
        quizFrom.add(m.from.r * 8 + m.from.c);
        quizTo.add(m.to.r * 8 + m.to.c);
      }
      if (revealed.blunders && revealed.blunders.length) {
        quizBadFrom = new Set();
        quizBadTo = new Set();
        for (const m of revealed.blunders) {
          quizBadFrom.add(m.from.r * 8 + m.from.c);
          quizBadTo.add(m.to.r * 8 + m.to.c);
        }
      }
    }

    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const sq = this.squares[r * 8 + c];

        let cls = 'chess-square ' + (((r + c) % 2 === 0) ? 'sq-w' : 'sq-b');
        if (this.selected && this.selected.r === r && this.selected.c === c) cls += ' selected';

        const target = this.legalForSelected.find(m => m.to.r === r && m.to.c === c);
        if (target) {
          if (target.isEnPassant) cls += ' valid-capture';
          else if (target.isCastle) cls += ' valid-castle';
          else if (target.captured) cls += ' valid-capture';
          else cls += ' valid-move';
        }

        if (this.pendingPromotion && this.pendingPromotion.r === r && this.pendingPromotion.c === c) {
          cls += ' valid-capture';
        }

        if (quizFrom) {
          const idx = r * 8 + c;
          if (quizFrom.has(idx)) cls += ' quiz-from';
          if (quizTo.has(idx)) cls += ' quiz-to';
        }
        if (quizBadFrom) {
          const idx = r * 8 + c;
          if (quizBadFrom.has(idx)) cls += ' quiz-bad-from';
          if (quizBadTo.has(idx)) cls += ' quiz-bad-to';
        }
        if (this.reviewMark) {
          const from = this.reviewMark.from;
          const to = this.reviewMark.to;
          if (from && from.r === r && from.c === c) cls += ' review-from review-' + this.reviewMark.tone;
          if (to && to.r === r && to.c === c) cls += ' review-to review-' + this.reviewMark.tone;
        }

        const piece = this.state.board[r][c];
        if (piece && piece.t === 'k' && this.kingInCheck === piece.c) cls += ' in-check';

        // Assigning className unconditionally would dirty the element and make
        // the browser recalculate style for all 64 squares on every tap.
        if (sq.className !== cls) sq.className = cls;

        // Same reasoning for the piece: only touch the DOM when the piece on
        // this square has actually changed.
        const key = piece ? piece.t + piece.c : '';
        if (sq._pieceKey !== key) {
          sq._pieceKey = key;
          if (piece) {
            let p = sq._pieceEl;
            if (!p || !p.parentNode) {
              p = document.createElement('div');
              sq.appendChild(p);
              sq._pieceEl = p;
            }
            p.className = 'chess-piece piece-' + piece.c;
            p.innerHTML = getPieceSvg(piece.t, piece.c);
          } else if (sq._pieceEl) {
            sq.removeChild(sq._pieceEl);
            sq._pieceEl = null;
          }
        }
      }
    }
  },

  updateUI() {
    const status = chessGameStatus(this.state);
    this.kingInCheck = status === 'check' || status === 'checkmate' ? this.state.turn : null;

    if (this.turnPill) {
      this.turnPill.className = 'chess-turn-pill ' +
        (this.state.turn === 'w' ? 'white-turn' : 'black-turn') +
        (this.kingInCheck ? ' in-check' : '');
    }

    if (this.turnText) {
      // In a live Lichess game (or a locked Lichess idle board) the online
      // controller owns this line: it knows whose clock is running and how
      // the game ended.
      if (this.onlineActive && typeof chessOnline !== 'undefined' && chessOnline.handlesBoardInput && chessOnline.handlesBoardInput()) {
        // leave the text to the online controller
      } else if (status === 'checkmate') {
        const winner = this.state.turn === 'w' ? 'Black' : 'White';
        this.turnText.textContent = winner + ' wins by checkmate';
      } else if (status === 'stalemate') {
        this.turnText.textContent = 'Draw by stalemate';
      } else if (this.duelActive) {
        // The duel controller owns this text while a match is selected: it
        // knows whether the match has finished and which engine is thinking.
        this.turnText.textContent = chessDuel.turnText(status);
      } else if (this.botThinking) {
        this.turnText.textContent = 'Stockfish is thinking';
      } else if (this.botEnabled && this.state.turn === 'b') {
        // The engine owns black, so this state is transient.
        this.turnText.textContent = "Black's move";
      } else {
        this.turnText.textContent = this.state.turn === 'w' ? "White's move" : "Black's move";
      }
    }

    if (this.moveCountEl) {
      // A full move is one ply per side, so the number shown is half of the
      // ply count.
      this.moveCountEl.textContent = String(Math.floor(this.moveLog.length / 2));
    }

    // Reset has nothing to reset in a live Lichess game; the Resign and
    // Draw buttons in the same bar are the controls that exist there.
    if (this.resetBtn) this.resetBtn.hidden = this.onlineActive;

    // Both trays only change when something is captured, but updateUI() runs many
    // times a second during a match. Rebuilding the same icon list every time
    // is wasted work on a page that is already trying to stay light.
    const blackTray = this.capturedBlack.map(p => p.t + p.c).join(',');
    if (this.capturedBlackEl && blackTray !== this._blackTraySig) {
      this._blackTraySig = blackTray;
      this.capturedBlackEl.innerHTML = this.capturedBlack
        .map(p => '<span class="captured-icon">' + getPieceSvg(p.t, 'w') + '</span>').join('');
    }
    const whiteTray = this.capturedWhite.map(p => p.t + p.c).join(',');
    if (this.capturedWhiteEl && whiteTray !== this._whiteTraySig) {
      this._whiteTraySig = whiteTray;
      this.capturedWhiteEl.innerHTML = this.capturedWhite
        .map(p => '<span class="captured-icon">' + getPieceSvg(p.t, 'b') + '</span>').join('');
    }
    // The placeholder behind the strip fades as soon as either side has a
    // capture; until then it keeps the strip from reading as a stray bar.
    if (this.capturedTrayEl) {
      this.capturedTrayEl.classList.toggle(
        'has-captures',
        this.capturedBlack.length > 0 || this.capturedWhite.length > 0
      );
    }

    if (this.moveLogEl) {
      // The log only changes when a move is made, but updateUI() runs on every
      // render and during a match that is several times a second. Rebuilding
      // the same rows every time is pure waste.
      const signature = this.moveLog.length + ':' + (this.moveLog[this.moveLog.length - 1] || '');
      if (signature !== this._moveLogSignature) {
        this._moveLogSignature = signature;
        this.moveLogEl.innerHTML = this.moveLog.length
          ? buildMoveRows(this.moveLog)
          : '<div class="movelog-empty">No moves yet</div>';
        // Keep the latest move visible in the one-line ticker.
        this.moveLogEl.scrollLeft = this.moveLogEl.scrollWidth;
      }
    }

    this.updateModeUI();
  },

  setStatus(msg) {
    if (this.statusEl) this.statusEl.textContent = msg || '';
  },

  // --- Input ------------------------------------------------------------

  // The colour the human is allowed to move. In two-player mode this is
  // simply whoever's turn it is, so both sides can be played on one device.
  // Against the bot it stays pinned to white, which is the side the engine
  // does not play. In the 2x match there is no human at all, and null is the
  // signal that every square is off limits. In the Lichess choice the online
  // controller decides: our colour on our turn, null otherwise.
  humanSide() {
    if (this.duelActive) return null;
    // A live Lichess match (or a locked Lichess idle board) takes over
    // input entirely. handlesBoardInput() is false whenever the Pass & Play
    // choice is active or the web bundle has no lichess.js yet.
    if (typeof chessOnline !== 'undefined' && chessOnline.handlesBoardInput && chessOnline.handlesBoardInput()) {
      return chessOnline.inputSide();
    }
    return this.botEnabled ? 'w' : this.state.turn;
  },

  onSquareClick(r, c) {
    if (this.review) return;
    if (this.drill) { this.drill.onSquare(r, c); return; }
    if (this.browsing) {
      // A tap on the board leaves the history view and returns to the game,
      // so stepping back never locks the board.
      this.browseTo(this.history.length - 1);
      return;
    }
    if (this.botThinking) return;
    // The quiz asks a question after every move, and the board is off limits
    // until that question has been answered. The question is about the
    // position that is on the board at the time, so a move played before the
    // answer would leave the player looking at a position the quiz never
    // asked about.
    if (this.quizActive && chessQuiz.blocksInput) return;
    // An engine-vs-engine match has no human player, so the board becomes a
    // spectator view. This is checked up front rather than left to the turn
    // comparison below, because that comparison would still let a tap that
    // happened to land on the side to move open a promotion picker.
    const side = this.humanSide();
    if (side === null) return;
    // Guard against a stale pending promotion: if the turn moved on while the
    // picker was open, drop it rather than letting it capture the next click.
    if (this.pendingPromotion && this.state.turn !== side) {
      this.pendingPromotion = null;
      this.hidePromotion();
    }
    if (this.state.turn !== side) return;
    if (chessGameStatus(this.state) !== 'ongoing' && chessGameStatus(this.state) !== 'check') return;

    // Choosing the promotion piece takes priority over everything else.
    if (this.pendingPromotion) {
      if (this.pendingPromotion.r === r && this.pendingPromotion.c === c) {
        this.showPromotion(r, c);
      }
      return;
    }

    const piece = this.state.board[r][c];

    if (this.selected) {
      const match = this.legalForSelected.find(m => m.to.r === r && m.to.c === c);
      if (match) {
        if (match.isPromotion) {
          this.pendingPromotion = { r, c };
          this.showPromotion(r, c);
          this.render();
          return;
        }
        this.playMove(match);
        return;
      }
    }

    if (piece && piece.c === side) {
      if (this.selected && this.selected.r === r && this.selected.c === c) {
        this.selected = null;
        this.legalForSelected = [];
      } else {
        this.selected = { r, c };
        this.legalForSelected = chessGenerateLegalMoves(this.state, side)
          .filter(m => m.from.r === r && m.from.c === c);
      }
      this.render();
      return;
    }

    this.selected = null;
    this.legalForSelected = [];
    this.render();
  },

  showPromotion(r, c) {
    if (!this.promoEl) {
      this.pendingPromotion = null;
      this.playMove(this.findPromotionMove(r, c, 'q'));
      return;
    }
    const names = { q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' };
    this.promoEl.innerHTML =
      '<div class="promo-title">Promote to</div>' +
      ['q', 'r', 'b', 'n'].map(k =>
        '<button class="promo-choice" data-piece="' + k + '">' +
        '<span class="promo-piece">' + getPieceSvg(k, this.state.turn) + '</span>' +
        '<span class="promo-name">' + names[k] + '</span></button>').join('');
    this.promoEl.classList.add('active');
  },

  hidePromotion() {
    if (this.promoEl) this.promoEl.classList.remove('active');
  },

  findPromotionMove(r, c, promo) {
    // Generate for whichever side is actually moving, so black can promote too
    // in two-player mode.
    const side = this.state.turn;
    return chessGenerateLegalMoves(this.state, side).find(
      m => m.from.r === this.selected.r && m.from.c === this.selected.c &&
           m.to.r === r && m.to.c === c && m.isPromotion && m.promotionPiece === promo
    );
  },

  completePromotion(promo) {
    const target = this.pendingPromotion;
    this.pendingPromotion = null;
    this.hidePromotion();
    if (!target || !this.selected) { this.render(); return; }
    const move = this.findPromotionMove(target.r, target.c, promo);
    if (move) this.playMove(move);
    else { this.selected = null; this.legalForSelected = []; this.render(); }
  },

  // --- Move execution ---------------------------------------------------

  playMove(move) {
    const before = this.state;
    const san = chessMoveToSan(move, before);

    if (move.captured) {
      if (move.captured.c === 'w') this.capturedBlack.push(move.captured);
      else this.capturedWhite.push(move.captured);
    }

    chessApplyMove(this.state, move);
    this.history.push(chessToFen(this.state));
    this.browseIndex = this.history.length - 1;
    this.browsing = false;

    // Record as white or black depending on who moved.
    if (before.turn === 'w') this.moveLog.push(san);
    else this.moveLog.push(san);

    this.selected = null;
    this.legalForSelected = [];
    this.pendingPromotion = null;
    this.hidePromotion();

    playChessMoveSound(!!move.captured, !!move.isCastle);

    this.updateUI();
    this.render();

    // Exactly one controller owns "what plays next". A human move and the
    // 1x bot both go through maybeBotMove; an engine-vs-engine move goes to
    // the duel controller, which has its own clocks and draw rules; a move
    // in the quiz goes to the quiz controller, which asks its question.
    // A local move in a live Lichess game is posted to the server by the
    // online controller; the board re-syncs from the stream echo.
    if (this.duelActive) chessDuel.onMovePlayed();
    else if (this.quizActive) chessQuiz.onMovePlayed();
    else if (this.onlineActive && typeof chessOnline !== 'undefined') chessOnline.onLocalMovePlayed(move);
    else this.maybeBotMove();
    this.boardChanged();
  },

  // --- Stockfish bot ----------------------------------------------------

  // Four explicit modes rather than a single on/off toggle. The old button
  // could only express "bot on" or "bot off", which made 2-player play look
  // like an absence of a feature rather than a real choice.
  //   'local'    - both sides played by the human on this device
  //   'stockfish'- human plays white, engine plays black
  //   'duel'     - two engines play each other, see chessDuel
  //   'quiz'     - two-player board plus the move-counting quiz, see chessQuiz
  setMode(mode) {
    // A live Lichess game owns the board and the clocks; abandoning it by
    // switching tabs would strand the opponent on a ticking clock.
    if (typeof chessOnline !== 'undefined' && chessOnline.matchLive && chessOnline.matchLive()) {
      this.setStatus('Finish the Lichess game first - or Resign it from the bottom bar.');
      return;
    }
    if (this.review) this.endReview();
    if (this.drill) {
      const drill = this.drill;
      this.drill = null;
      if (drill.cancel) drill.cancel();
    }
    // Leaving the 2-player tab while the Lichess choice is idle would leave
    // the flag set and the board permanently locked for the other tabs, so
    // park the choice back on Pass & Play. The Lichess panel hides with the
    // tab anyway.
    if (mode !== 'local' && this.onlineActive) this.setLocalChoice('passplay');

    const wantBot = mode === 'stockfish';
    const wantDuel = mode === 'duel';
    const wantQuiz = mode === 'quiz';

    if (this.mode === mode && this.botEnabled === wantBot &&
        this.duelActive === wantDuel && this.quizActive === wantQuiz) {
      this.updateModeUI();
      return;
    }

    // Releasing the human's current selection avoids leaving a stale
    // highlight from the other side's turn on the board.
    this.selected = null;
    this.legalForSelected = [];
    this.pendingPromotion = null;
    this.hidePromotion();

    const leavingDuel = this.duelActive && !wantDuel;
    const leavingQuiz = this.quizActive && !wantQuiz;
    const leavingBot = this.botEnabled && !wantBot;
    if (leavingDuel) chessDuel.stop();
    if (leavingQuiz) chessQuiz.leave();
    // Hand the bot's wasm module and worker back as soon as its mode is left.
    // Previously it stayed resident for the rest of the visit, so after one
    // game against Stockfish every later mode switch carried that memory and
    // the page felt heavier and heavier.
    if (leavingBot) this.releaseBotEngine(true);

    this.mode = mode;
    this.botEnabled = wantBot;
    this.duelActive = wantDuel;
    this.quizActive = wantQuiz;

    if (!wantBot) {
      this.botThinking = false;
      this.setStatus('');
      this.updateModeUI();
      this.updateUI();
      this.render();
      // Switching modes always starts from a clean board, otherwise the two
      // sides of an abandoned match stay on the board with no explanation.
      if (wantDuel || leavingDuel || wantQuiz || leavingQuiz) this.reset();
      if (wantDuel) chessDuel.onEntered();
      if (wantQuiz) chessQuiz.enter();
      return;
    }

    if (!chessEngine.isSupported()) {
      this.setStatus('Engine not supported on this device');
      // Fall back to two-player rather than leaving a dead mode selected.
      this.mode = 'local';
      this.botEnabled = false;
      this.updateModeUI();
      return;
    }

    // Deliberately no engine load here. Selecting the tab is not the same as
    // playing a move, and the engine is a wasm module with a worker thread
    // behind it - on a phone, keeping two of those alive for a game that
    // never starts is what makes the whole page feel heavy. maybeBotMove()
    // starts it on the first move, which is the first moment it is genuinely
    // needed.
    this.setStatus('Play a move to start the engine.');
    this.updateModeUI();
  },

  // Hands back the memory and the worker thread the bot engine was holding.
  // Called when a game against it is over, when its mode is left, and when the
  // chess page is left. `force` disposes even if a search is in flight; the
  // token bump makes the late result a no-op.
  releaseBotEngine(force) {
    const hasEngine = chessEngine.worker || chessEngine.ready || chessEngine.loadPromise;
    if (!hasEngine) return;
    if (this.botThinking && !force) return;
    this.botEngineEpoch = (this.botEngineEpoch || 0) + 1;
    this.botThinking = false;
    chessEngine.dispose();
  },

  updateModeUI() {
    const isBot = this.mode === 'stockfish';
    const isDuel = this.mode === 'duel';
    const isQuiz = this.mode === 'quiz';

    // Segmented control.
    if (this.modeLocalBtn) {
      this.modeLocalBtn.classList.toggle('active', !isBot && !isDuel && !isQuiz);
      this.modeLocalBtn.setAttribute('aria-selected', (!isBot && !isDuel && !isQuiz) ? 'true' : 'false');
    }
    if (this.modeBotBtn) {
      this.modeBotBtn.classList.toggle('active', isBot);
      this.modeBotBtn.setAttribute('aria-selected', isBot ? 'true' : 'false');
    }
    if (this.modeDuelBtn) {
      this.modeDuelBtn.classList.toggle('active', isDuel);
      this.modeDuelBtn.setAttribute('aria-selected', isDuel ? 'true' : 'false');
    }
    if (this.modeQuizBtn) {
      this.modeQuizBtn.classList.toggle('active', isQuiz);
      this.modeQuizBtn.setAttribute('aria-selected', isQuiz ? 'true' : 'false');
    }
    if (this.modeLabel) {
      this.modeLabel.textContent = isDuel ? '2x Stockfish 19'
        : (isBot ? 'Playing Stockfish 19'
        : (isQuiz ? 'Move count quiz'
        : (this.onlineActive ? 'Lichess · Rapid' : '2-player')));
    }

    // The match setup panel and the clocks only exist for the 2x mode.
    chessDuel.syncVisibility(isDuel);

    // Duel and quiz get a compact layout: the nav bar, capture tray and move
    // ticker are not needed there, and hiding them keeps Reset on screen.
    const stage = document.getElementById('stage-chess');
    if (stage) {
      stage.classList.toggle('mode-compact', isDuel || isQuiz);
      stage.classList.toggle('mode-duel', isDuel);
      stage.classList.toggle('mode-quiz', isQuiz);
      // The Lichess view has the board plus the whole online panel; lean
      // everything a little so it fits without taking anything away.
      stage.classList.toggle('lichess-active', this.onlineActive);
    }

    // The quiz panel only exists for the quiz mode.
    chessQuiz.syncVisibility(isQuiz);

    // The Pass & Play / Lichess choice row exists only inside the 2-player
    // tab. The Lichess panel shows whenever that choice is active; which
    // section inside it is visible (sign-in, hub, match strip, result) is
    // owned by the online controller.
    const lichessMatchLive = typeof chessOnline !== 'undefined' && chessOnline.matchLive && chessOnline.matchLive();
    if (this.choiceRow) this.choiceRow.hidden = this.mode !== 'local';

    // Over-the-board: both humans share the screen, so Black's pieces are
    // shown turned 180° towards Black. The Lichess choice keeps the standard
    // orientation; so do the engine modes.
    if (this.boardEl && !this.review) {
      this.boardEl.classList.toggle('otb-flip-black', this.mode === 'local' && !this.onlineActive);
    }
    if (this.lichessPanel) {
      this.lichessPanel.classList.toggle('active', this.mode === 'local' && this.onlineActive);
    }
    if (this.choicePassBtn) {
      this.choicePassBtn.classList.toggle('active', !this.onlineActive);
      this.choicePassBtn.setAttribute('aria-pressed', this.onlineActive ? 'false' : 'true');
      this.choicePassBtn.disabled = lichessMatchLive;
    }
    if (this.choiceLichessBtn) {
      this.choiceLichessBtn.classList.toggle('active', this.onlineActive);
      this.choiceLichessBtn.setAttribute('aria-pressed', this.onlineActive ? 'true' : 'false');
      this.choiceLichessBtn.disabled = lichessMatchLive;
    }

    // Keep the legacy toggle button working and in sync, in case it is shown.
    if (this.botBtn) {
      this.botBtn.classList.toggle('active', isBot);
      this.botBtn.disabled = this.botThinking;
      const label = this.botBtn.querySelector('.btn-label');
      if (label) label.textContent = isBot ? 'Stop Bot' : 'Stockfish 19';
    }
  },

  // --- 2-player sub-choice: Pass & Play vs Lichess -----------------------
  //
  // Switching between the two is always legal when no match is live (a
  // live match blocks the choice in setMode). Choosing Pass & Play parks
  // the board on a fresh standard position, so tapping Lichess never tears
  // apart a game in progress. Tapping Lichess the first time fetches the
  // online module on demand.
  setLocalChoice(choice) {
    // The choice buttons themselves are also disabled while a match is live,
    // but guard here too: nothing may seize the board mid-game.
    if (typeof chessOnline !== 'undefined' && chessOnline.matchLive && chessOnline.matchLive()) {
      this.setStatus('Finish the Lichess game first - or Resign it from the bottom bar.');
      return;
    }
    if (choice === 'lichess') {
      if (typeof chessOnline === 'undefined' || !chessOnline.loaded) {
        // Lock the board while the module is fetched.
        this.onlineActive = true;
        this.setStatus('Loading Lichess…');
        this.updateModeUI();
        return loadLichessModule()
          .then(() => chessOnline.setChoice('lichess'))
          .catch(err => {
            this.onlineActive = false;
            this.updateModeUI();
            this.setStatus('Could not load Lichess: ' + (err && err.message ? err.message : err));
          });
      }
      chessOnline.setChoice('lichess');
      return;
    }
    // Pass & Play
    this.onlineActive = false;
    if (typeof chessOnline !== 'undefined' && chessOnline.loaded) {
      chessOnline.hide();
    }
    this.reset();
    this.updateModeUI();
    this.setStatus('');
  },

  // Picks a bot game back up after the page was left mid-think. The engine was
  // disposed on the way out, so this is also what reloads it.
  resumeBotIfNeeded() {
    if (!this.botEnabled || this.duelActive || this.botThinking) return;
    if (this.state.turn === this.botSide) this.maybeBotMove();
  },

  maybeBotMove() {
    if (this.review || this.browsing) return;
    if (!this.botEnabled || this.botThinking) return;
    if (this.state.turn !== this.botSide) return;

    const status = chessGameStatus(this.state);
    if (status === 'checkmate' || status === 'stalemate') return;

    // A load or search started before the engine was disposed belongs to a
    // mode the player has already left. Every callback checks this epoch.
    const engineEpoch = this.botEngineEpoch || 0;

    // This is the first point at which the engine is actually wanted: the
    // player has moved and somebody has to answer. Loading it here rather than
    // when the mode was selected means an engine is only ever compiled for a
    // game that is about to happen, and the load is already off the critical
    // path of the tap that triggered it.
    if (!chessEngine.ready) {
      if (!chessEngine.loadPromise) {
        this.setStatus('Loading Stockfish 19...');
        chessEngine.load().then(() => {
          if (engineEpoch !== this.botEngineEpoch || !this.botEnabled) return;
          this.setStatus('Stockfish 19 ready');
          this.maybeBotMove();
        }).catch(err => {
          if (engineEpoch !== this.botEngineEpoch || !this.botEnabled) return;
          this.setStatus('Engine failed to load: ' + err.message + '. Playing two-player.');
          this.mode = 'local';
          this.botEnabled = false;
          this.updateModeUI();
          this.updateUI();
          this.render();
        });
      }
      return;
    }

    this.botThinking = true;
    this.updateUI();

    const fen = chessToFen(this.state);

    chessEngine.findBestMove(fen, this.botDepth)
      .then(({ uci }) => {
        if (engineEpoch !== this.botEngineEpoch || !this.botEnabled) return;
        const move = chessUciToMoveObj(uci, this.state);
        this.botThinking = false;
        if (!move) {
          this.setStatus('Engine returned an unusable move');
          this.updateUI();
          this.render();
          return;
        }
        this.setStatus('');
        this.playMove(move);
      })
      .catch(err => {
        if (engineEpoch !== this.botEngineEpoch || !this.botEnabled) return;
        this.botThinking = false;
        this.setStatus('Engine error: ' + err.message);
        this.updateUI();
        this.render();
      });
  }
};

// =======================================================
// CHESS QUIZ - COUNT THE MOVES, SCORE THE GAME
// =======================================================
//
// A fourth chess mode. After every move the quiz asks how many legal moves
// each side has, and a move that is a blunder does not count: the player is
// counting the moves that are actually playable. Every right answer is worth
// a point, every wrong one costs a point, and the running total is on screen
// the whole way through.
//
// A wrong answer always comes with the right one, and the moves that were
// counted are marked on the board, so the player can go over the position
// and find the move they missed instead of being told only that they were
// wrong.
//
// The board itself is a two-player board: both sides are played by the human
// on the device.
//
// The board is locked while a question is open. The question is about the
// position that is on the board at that moment, and letting the next move be
// played before the answer was given would make it a question about a
// position nobody saw.

const chessQuiz = {
  active: false,
  awaitingAnswer: false,
  finished: false,
  question: null,
  lastFeedback: null,
  outcome: null,
  score: 0,
  right: 0,
  wrong: 0,
  moves: 0,
  // The side whose counted moves are currently marked on the board.
  revealed: null,
  highlight: null,
  positionHistory: [],

  // True while the board must not be touched: a question is open.
  get blocksInput() {
    return this.awaitingAnswer;
  },

  init() {
    this.el = {
      panel: document.getElementById('chess-quiz-panel'),
      score: document.getElementById('quiz-score'),
      tally: document.getElementById('quiz-tally'),
      note: document.getElementById('quiz-note'),
      white: document.getElementById('quiz-white-answer'),
      black: document.getElementById('quiz-black-answer'),
      submit: document.getElementById('btn-quiz-submit'),
      feedback: document.getElementById('quiz-feedback'),
      legend: document.getElementById('quiz-legend'),
      summary: document.getElementById('quiz-summary'),
      summaryText: document.getElementById('quiz-summary-text'),
      again: document.getElementById('btn-quiz-again')
    };

    if (this.el.submit) {
      this.el.submit.addEventListener('click', () => this.submit());
    }

    // Enter answers the question, because on a phone the keyboard has a
    // return key and making the player reach for the button is a chore.
    [this.el.white, this.el.black].forEach(input => {
      if (!input) return;
      input.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        this.submit();
      });
    });

    // The feedback rows carry a button that marks the counted moves on the
    // board, so the handler is delegated: the rows are rebuilt on every
    // answer and a listener per row would have to be re-attached each time.
    if (this.el.feedback) {
      this.el.feedback.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-side]');
        if (!btn) return;
        this.toggleHighlight(btn.dataset.side);
      });
    }

    if (this.el.again) {
      this.el.again.addEventListener('click', () => {
        chessGame.reset();
        this.renderPanel();
      });
    }

    this.renderPanel();
  },

  // --- Mode entry / exit --------------------------------------------------

  syncVisibility(isQuiz) {
    if (this.el && this.el.panel) this.el.panel.classList.toggle('active', isQuiz);
  },

  enter() {
    this.active = true;
    this.renderPanel();
    this.setStatus('Make a move to start the quiz.');
  },

  leave() {
    this.active = false;
    this.awaitingAnswer = false;
    this.question = null;
    this.lastFeedback = null;
    this.positionHistory = [];
    this.clearHighlight();
    this.syncVisibility(false);
    this.renderPanel();
  },

  // Called when the board is reset, from chessGame.reset(). The board is
  // already on its new position by then, so the starting position can go
  // into the history straight away: a position that repeats three times
  // includes the one the game started from.
  onBoardReset() {
    this.awaitingAnswer = false;
    this.question = null;
    this.lastFeedback = null;
    this.finished = false;
    this.outcome = null;
    this.score = 0;
    this.right = 0;
    this.wrong = 0;
    this.moves = 0;
    this.positionHistory = [chessPositionKey(chessGame.state)];
    this.clearHighlight();
    this.renderPanel();
  },

  // --- The question -------------------------------------------------------

  // Called by chessGame.playMove after a move has been made.
  onMovePlayed() {
    if (!this.active) return;

    this.moves++;
    this.positionHistory.push(chessPositionKey(chessGame.state));
    this.question = null;
    this.lastFeedback = null;
    this.awaitingAnswer = false;
    this.finished = false;
    this.outcome = null;
    this.clearHighlight();
    this.buildQuestion();
  },

  // Works out the answer to the question and puts it on screen.
  //
  // This is all arithmetic and move generation, with no engine and no
  // waiting: a position is judged in a few milliseconds, so the question is
  // on screen as soon as the move has been made.
  buildQuestion() {
    const state = chessGame.state;
    this.question = {
      w: chessQuizTally(state, chessQuizLegalMoves(state, 'w'), 'w'),
      b: chessQuizTally(state, chessQuizLegalMoves(state, 'b'), 'b')
    };
    this.awaitingAnswer = true;
    this.clearAnswers();
    this.renderPanel();
    this.setStatus('Count the legal moves for each side, then check your answers.');
  },

  // The boxes are emptied for every new question. Leaving the last answer in
  // place would let a player submit a number they gave for a position that
  // is no longer on the board.
  clearAnswers() {
    [this.el.white, this.el.black].forEach(input => {
      if (input) input.value = '';
    });
  },

  // --- Grading ------------------------------------------------------------

  submit() {
    if (!this.awaitingAnswer || !this.question) return;

    const answers = {
      w: this.readAnswer('w'),
      b: this.readAnswer('b')
    };

    let delta = 0;
    const feedback = [];

    ['w', 'b'].forEach(side => {
      const tally = this.question[side];
      const given = answers[side];

      if (given === null) {
        // No answer is no score. It is not worth a point and it is not worth
        // a penalty either.
        feedback.push({ side, given, correct: tally.count, state: 'skipped' });
        return;
      }

      if (given === tally.count) {
        delta += 1;
        this.right++;
        feedback.push({ side, given, correct: tally.count, state: 'right' });
      } else {
        delta -= 1;
        this.wrong++;
        feedback.push({ side, given, correct: tally.count, state: 'wrong' });
      }
    });

    this.score += delta;
    this.awaitingAnswer = false;
    this.lastFeedback = feedback;

    // A wrong answer is only useful if the player can see what they missed,
    // so the counted moves go on the board straight away.
    const wrongSide = feedback.find(f => f.state === 'wrong');
    if (wrongSide) this.setHighlight(wrongSide.side);

    const outcome = this.adjudicate();
    if (outcome) {
      this.finished = true;
      this.outcome = outcome;
    }

    this.renderPanel();

    const gained = feedback.filter(f => f.state === 'right').length;
    const lost = feedback.filter(f => f.state === 'wrong').length;

    if (this.finished) {
      this.setStatus('Game over. Final score: ' + this.scoreText() + '.');
    } else if (gained && !lost) {
      this.setStatus((gained === 2 ? 'Both right' : 'Right') + '. Score ' + this.scoreText() + '.');
    } else if (lost && !gained) {
      this.setStatus((lost === 2 ? 'Both wrong' : 'Wrong') + '. Score ' + this.scoreText() +
                     '. The counted moves are on the board.');
    } else if (gained && lost) {
      this.setStatus('One right, one wrong. Score ' + this.scoreText() + '.');
    } else {
      this.setStatus('Score ' + this.scoreText() + '.');
    }
  },

  readAnswer(side) {
    const input = side === 'w' ? this.el.white : this.el.black;
    if (!input) return null;
    const raw = String(input.value || '').trim();
    if (raw === '') return null;
    const value = parseInt(raw, 10);
    if (!isFinite(value) || value < 0) return null;
    return value;
  },

  // Every way the game can end, in the order they should be tested. Returns
  // null while the game is still live.
  adjudicate() {
    const status = chessGameStatus(chessGame.state);

    if (status === 'checkmate') {
      const winner = chessGame.state.turn === 'w' ? 'Black' : 'White';
      return { headline: winner + ' wins by checkmate' };
    }
    if (status === 'stalemate') return { headline: 'Draw by stalemate' };
    if (chessGame.state.halfmoveClock >= 100) return { headline: 'Draw by the fifty-move rule' };
    if (chessInsufficientMaterial(chessGame.state)) return { headline: 'Draw by insufficient material' };

    const repeats = chessRepetitionCount(this.positionHistory, chessPositionKey(chessGame.state));
    if (repeats >= 3) return { headline: 'Draw by threefold repetition' };

    return null;
  },

  // --- Board highlights ---------------------------------------------------

  setHighlight(side) {
    if (!this.question || !this.question[side]) {
      this.clearHighlight();
      return;
    }
    const tally = this.question[side];
    this.highlight = { side, moves: tally.counted, blunders: tally.blunders };
    this.revealed = side;
    chessGame.render();
  },

  toggleHighlight(side) {
    if (this.revealed === side) {
      this.clearHighlight();
    } else {
      this.setHighlight(side);
    }
    this.renderPanel();
  },

  clearHighlight() {
    if (!this.highlight) return;
    this.highlight = null;
    this.revealed = null;
    chessGame.render();
  },

  // --- Rendering ----------------------------------------------------------

  // The quiz has no status line of its own: it uses the one under the
  // board, which is where every other chess message goes.
  setStatus(text) {
    if (chessGame && chessGame.setStatus) chessGame.setStatus(text || '');
  },

  scoreText() {
    return (this.score > 0 ? '+' : '') + String(this.score);
  },

  renderPanel() {
    if (!this.el || !this.el.panel) return;

    if (this.el.score) this.el.score.textContent = this.scoreText();
    if (this.el.tally) {
      this.el.tally.textContent = this.right + ' right · ' + this.wrong + ' wrong';
    }

    const ready = this.awaitingAnswer && !!this.question;

    if (this.el.submit) {
      this.el.submit.disabled = !ready;
    }
    [this.el.white, this.el.black].forEach(input => {
      if (!input) return;
      input.disabled = !ready;
    });

    if (this.el.note) this.el.note.textContent = this.noteText();
    this.renderFeedback();

    // The legend only makes sense while the board is showing the counted
    // moves, so it appears and disappears with them.
    if (this.el.legend) {
      this.el.legend.classList.toggle('active', !!this.highlight);
    }

    if (this.el.summary) {
      this.el.summary.classList.toggle('active', !!this.finished);
      if (this.finished && this.el.summaryText) {
        this.el.summaryText.textContent =
          (this.outcome ? this.outcome.headline + '. ' : '') +
          'Final score ' + this.scoreText() + ' · ' +
          this.right + ' right, ' + this.wrong + ' wrong.';
      }
    }
  },

  noteText() {
    if (this.finished) return 'The game is over. The final score is below.';
    if (this.awaitingAnswer) {
      return 'How many legal moves does each side have? A move that leaves a ' +
             'piece hanging does not count. +1 each right, −1 each wrong.';
    }
    if (this.moves === 0) {
      return 'Make a move to start the quiz. After every move you will be asked ' +
             'how many legal moves each side has.';
    }
    return 'Count the legal moves for each side. A move that leaves a piece hanging does not count.';
  },

  renderFeedback() {
    const host = this.el.feedback;
    if (!host) return;

    const feedback = this.lastFeedback;
    if (!feedback || !feedback.length) {
      host.innerHTML = '';
      return;
    }

    host.innerHTML = feedback.map(f => {
      const name = f.side === 'w' ? 'White' : 'Black';
      const tally = this.question ? this.question[f.side] : null;

      let text;
      if (f.state === 'right') text = 'correct — +1';
      else if (f.state === 'skipped') text = 'not answered — no points';
      else text = 'you said ' + f.given + ' — the answer is ' + f.correct + ' (−1)';

      if (tally) {
        const blunders = tally.blunders.length;
        text += ' · ' + tally.total + ' legal, ' + blunders +
                (blunders === 1 ? ' blunder' : ' blunders');
      }

      const shown = this.revealed === f.side;

      return '<div class="quiz-fb quiz-fb-' + f.state + '">' +
               '<span class="quiz-fb-side">' + name + '</span>' +
               '<span class="quiz-fb-text">' + text + '</span>' +
               (tally ? '<button class="quiz-fb-btn" type="button" data-side="' + f.side + '">' +
                        (shown ? 'Hide moves' : 'Show moves') + '</button>' : '') +
             '</div>';
    }).join('');
  }
};

// =======================================================
// 2x STOCKFISH 19 — ENGINE VS ENGINE MATCH
// =======================================================
//
// The third chess mode. Two independent Stockfish workers play each other
// under real clocks with a Fischer increment, which is the setup Cute Chess
// calls an engine match. Neither side is handicapped: a match is a strength
// comparison, not a game for a human to win.
//
// Why a separate controller rather than another flag on chessGame:
//   * Clocks. chessGame has no notion of time, and a flag-on-time loss cannot
//     be expressed through its checkmate/stalemate status at all.
//   * Two engines. chessGame owns exactly one bot on exactly one side. A
//     match needs a mover on both sides.
//   * Draw rules. An engine match at a real time control hits threefold
//     repetition and the fifty-move rule constantly, and those need game
//     history, which chessGame does not keep.
// It still drives the board through chessGame.playMove, so there is one set of
// rendering, sounds and move-log code rather than two.
//
// Everything here is inert until the player picks the mode and presses Start.

// The PGN seven tag roster includes FEN, but FEN is only required - and only
// conventional - when a game does not start from the standard position. A
// match started from a chosen opening does, so SetUp/FEN are emitted only for
// a custom starting position.
const CHESS_STANDARD_START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

// Match history lives in localStorage, which the WebView has enabled
// (domStorageEnabled). A record is small - a PGN is a kilobyte or two - so the
// cap is generous, but it is a cap: without one a long-running install fills
// the origin's quota and then every write fails, including the settings.
const CHESS_HISTORY_KEY = 'chess_match_history';
const CHESS_HISTORY_LIMIT = 200;

// Opening choices are persisted by ECO plus name rather than by index, so
// reordering or inserting entries in the book cannot silently change which
// opening a saved setup refers to.
function chessOpeningId(entry) {
  return entry.eco + '|' + entry.name;
}

function chessFindOpeningById(id) {
  if (!id) return null;
  for (const entry of CHESS_OPENINGS) {
    if (chessOpeningId(entry) === id) return entry;
  }
  return null;
}

// Escapes text before it goes into innerHTML. The opening names are authored
// constants today, but they contain apostrophes and accents and the habit is
// worth having before someone adds one with an ampersand in it.
function chessEscapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const chessDuel = {
  DEFAULTS: { baseSeconds: 180, incrementSeconds: 2, perMoveSeconds: 2 },
  LIMITS: {
    baseSeconds: { min: 30, max: 3600 },
    incrementSeconds: { min: 0, max: 60 },
    perMoveSeconds: { min: 1, max: 60 }
  },
  // Pause between moves so the game is watchable. Charged to the side that
  // just moved rather than to the side about to move, so the animation cannot
  // flag somebody who was not even thinking.
  MOVE_DELAY_MS: 220,
  // Slack left between the clock and the time handed to the engine. Stockfish
  // returns a few milliseconds after `movetime` elapses, and the round trip
  // through postMessage costs more again; without this margin a side flags
  // itself while the engine was still obeying the limit it was given.
  FLAG_MARGIN_MS: 400,
  // Backstop so a game with a huge time control cannot run forever. Real
  // clocks end games on their own, but "real clocks" assumes the operators
  // chose a sensible control.
  MAX_PLIES: 600,

  visible: false,
  loading: false,
  // running and paused are mutually exclusive and both mean "there is a match
  // in progress". Neither set means idle or finished. Pausing keeps the
  // position, the move list, the repetition history and the clocks, so Resume
  // picks the game up exactly where it stopped.
  running: false,
  paused: false,
  finished: false,
  thinking: false,
  thinkSide: null,
  lastMover: null,
  thinkStart: 0,
  thinkBudget: 0,
  generation: 0,
  // Identifies one attempt at starting a match. Bumped by stop() so a match
  // whose engines are still loading can be called off.
  startToken: 0,
  result: null,
  outcome: null,
  termination: 'normal',
  positionHistory: [],
  matchStart: 0,
  matchEnd: 0,
  // Time spent paused is not match time, so it is accumulated here and taken
  // back out of the recorded duration. Without this a game paused over lunch
  // looks like a three hour thriller.
  pauseStartedAt: 0,
  pausedTotalMs: 0,
  startFen: CHESS_STANDARD_START_FEN,
  clocks: { w: 0, b: 0 },
  baseMs: 0,
  incrementMs: 0,
  perMoveMs: 0,
  tickTimer: null,
  delayTimer: null,

  // --- Starting position -------------------------------------------------
  // 'opening' covers "no opening chosen" as well, because a plain match from
  // the initial position needs no separate state.
  setupSource: 'opening',
  selectedOpeningId: null,
  openingSide: 'both',
  openingQuery: '',
  customFen: CHESS_STANDARD_START_FEN,
  enginesReleased: false,
  // The script for this match. Each kept move remembers the position it
  // expects, so a deviation by the free side ends the script instead of
  // producing an illegal move.
  script: [],
  scriptIndex: 0,

  // --- History ------------------------------------------------------------
  history: [],
  historyOpen: false,
  // Bumped for every recorded match, so ids stay unique even after deletions.
  recordSeq: 0,
  // What the result overlay is currently showing: a live match result or a
  // saved record. The action row differs between the two, so the overlay has
  // to know which it is.
  overlayTarget: null,

  init() {
    this.el = {
      panel: document.getElementById('chess-duel-panel'),
      base: document.getElementById('duel-base'),
      increment: document.getElementById('duel-increment'),
      perMove: document.getElementById('duel-permove'),
      startBtn: document.getElementById('btn-duel-start'),
      saveBtn: document.getElementById('btn-duel-save'),
      historyBtn: document.getElementById('btn-duel-history'),
      srcOpeningBtn: document.getElementById('duel-src-opening'),
      srcFenBtn: document.getElementById('duel-src-fen'),
      openingBox: document.getElementById('duel-opening-box'),
      fenBox: document.getElementById('duel-fen-box'),
      openingSearch: document.getElementById('duel-opening-search'),
      openingList: document.getElementById('duel-opening-list'),
      openingChip: document.getElementById('duel-opening-chip'),
      openingNote: document.getElementById('duel-opening-note'),
      sideSwitch: document.getElementById('duel-side-switch'),
      fen: document.getElementById('duel-fen'),
      fenNote: document.getElementById('duel-fen-note'),
      historyPanel: document.getElementById('chess-history-panel'),
      historyList: document.getElementById('history-list'),
      historyCount: document.getElementById('history-count'),
      historyClearBtn: document.getElementById('btn-history-clear'),
      historyCloseBtn: document.getElementById('btn-history-close'),
      clocksRow: document.getElementById('chess-clocks'),
      clockW: document.getElementById('chess-clock-white'),
      clockB: document.getElementById('chess-clock-black'),
      infoW: document.getElementById('duel-info-white'),
      infoB: document.getElementById('duel-info-black'),
      engineInfo: document.querySelector('.duel-engine-info'),
      overlay: document.getElementById('chess-result-overlay'),
      badge: document.getElementById('chess-result-badge'),
      title: document.getElementById('chess-result-title'),
      sub: document.getElementById('chess-result-sub'),
      stats: document.getElementById('chess-result-stats'),
      moves: document.getElementById('chess-result-moves'),
      pgn: document.getElementById('chess-result-pgn'),
      note: document.getElementById('chess-result-note'),
      btnSave: document.getElementById('btn-result-save'),
      btnCopy: document.getElementById('btn-result-copy'),
      btnRematch: document.getElementById('btn-result-rematch'),
      btnDelete: document.getElementById('btn-result-delete'),
      btnClose: document.getElementById('btn-result-close')
    };

    this.restoreSettings();

    // Reading the inputs is the only place time control is interpreted, so a
    // value typed into the panel cannot disagree with the match it starts.
    const onConfigChange = () => {
      this.readSettings();
      this.saveSettings();
      if (!this.running) this.resetMatchState();
      this.renderAll();
    };
    [this.el.base, this.el.increment, this.el.perMove].forEach(input => {
      if (!input) return;
      // 'input' alone would recompute on every keystroke, which turns a
      // half-typed "15" into 1 and then 15 and scrubs the clocks while the
      // field is still being edited.
      input.addEventListener('change', onConfigChange);
      input.addEventListener('blur', onConfigChange);
    });

    if (this.el.startBtn) {
      this.el.startBtn.addEventListener('click', () => {
        // One button for four states. Cancel has to come first: a match can
        // only be paused once it is actually running, and only started once
        // it is neither loading nor paused.
        if (this.loading) this.stop();
        else if (this.paused) this.resume();
        else if (this.running) this.pause();
        else this.start();
      });
    }
    if (this.el.saveBtn) this.el.saveBtn.addEventListener('click', () => this.savePgn());
    if (this.el.btnSave) this.el.btnSave.addEventListener('click', () => this.saveFromOverlay());
    if (this.el.btnCopy) this.el.btnCopy.addEventListener('click', () => this.copyFromOverlay());
    if (this.el.btnRematch) {
      this.el.btnRematch.addEventListener('click', () => {
        this.hideResultOverlay();
        this.start();
      });
    }
    if (this.el.btnDelete) this.el.btnDelete.addEventListener('click', () => this.deleteFromOverlay());
    if (this.el.btnClose) this.el.btnClose.addEventListener('click', () => this.hideResultOverlay());

    // --- Starting position controls ---------------------------------------
    if (this.el.srcOpeningBtn) {
      this.el.srcOpeningBtn.addEventListener('click', () => this.setSetupSource('opening'));
    }
    if (this.el.srcFenBtn) {
      this.el.srcFenBtn.addEventListener('click', () => this.setSetupSource('fen'));
    }
    if (this.el.openingSearch) {
      // No debounce. The book is a few dozen entries and the filter is a
      // precomputed substring test, so a keystroke is cheaper than the
      // bookkeeping a debounce would need. renderOpeningList() skips the
      // rebuild when the query has not actually changed.
      this.el.openingSearch.addEventListener('input', () => {
        this.openingQuery = this.el.openingSearch.value;
        this.renderOpeningList();
        this.saveSettings();
      });
    }
    if (this.el.openingList) {
      // Delegated, because the list is re-rendered on every keystroke and a
      // listener per row would be re-attached constantly.
      this.el.openingList.addEventListener('click', (e) => {
        const row = e.target.closest('.duel-open');
        if (!row) return;
        this.selectOpeningByIndex(parseInt(row.dataset.index, 10));
      });
    }
    if (this.el.sideSwitch) {
      this.el.sideSwitch.addEventListener('click', (e) => {
        const opt = e.target.closest('.duel-side-opt');
        if (!opt) return;
        this.setOpeningSide(opt.dataset.side);
      });
    }
    if (this.el.fen) {
      // 'input' keeps the validation live; it is one FEN parse per keystroke.
      this.el.fen.addEventListener('input', () => {
        this.customFen = this.el.fen.value;
        this.renderFenNote();
        this.saveSettings();
      });
    }

    // --- History ------------------------------------------------------------
    if (this.el.historyBtn) {
      this.el.historyBtn.addEventListener('click', () => this.toggleHistory());
    }
    if (this.el.historyCloseBtn) {
      this.el.historyCloseBtn.addEventListener('click', () => this.toggleHistory(false));
    }
    if (this.el.historyClearBtn) {
      this.el.historyClearBtn.addEventListener('click', () => this.clearHistory());
    }
    if (this.el.historyList) {
      this.el.historyList.addEventListener('click', (e) => {
        const row = e.target.closest('.history-entry');
        if (!row) return;
        this.openHistoryEntry(row.dataset.id);
      });
    }

    // Depth and score from each engine, so the panel shows which side is
    // thinking and how deep it has got. Registered once; init() is called a
    // single time, from chessGame.init().
    chessEngineWhite.onLine(evt => this.onEngineLine('w', evt));
    chessEngineBlack.onLine(evt => this.onEngineLine('b', evt));

    this.readSettings();
    this.loadHistory();
    this.resetMatchState();
    this.renderSetup();
    this.renderHistory();
    this.renderAll();
  },

  // --- Starting position --------------------------------------------------

  setSetupSource(source) {
    if (this.running) return;
    this.setupSource = source;
    this.saveSettings();
    this.renderSetup();
    this.resetMatchState();
    this.renderAll();
  },

  selectedOpening() {
    return chessFindOpeningById(this.selectedOpeningId);
  },

  selectOpeningByIndex(index) {
    if (this.running) return;
    const entry = CHESS_OPENINGS[index];
    if (!entry) return;
    this.selectedOpeningId = chessOpeningId(entry);
    this.saveSettings();
    // The list is not rebuilt here. It holds a few dozen rows and only the
    // highlight can have changed; re-rendering all of them on every tap is the
    // single most expensive thing this panel could do.
    this.markSelectedOpening();
    this.renderOpeningNote();
    this.resetMatchState();
    this.renderAll();
  },

  setOpeningSide(side) {
    if (side !== 'w' && side !== 'b' && side !== 'both') return;
    if (this.running) return;
    this.openingSide = side;
    this.saveSettings();
    this.renderSetupChrome();
    this.renderOpeningNote();
    this.resetMatchState();
    this.renderAll();
  },

  // The position the match actually begins from.
  startState() {
    if (this.setupSource === 'fen') {
      const parsed = chessFromFen(this.customFen);
      if (parsed) return parsed;
    }
    return chessInitialState();
  },

  // Checks the FEN before a match is allowed to start on it. A position that
  // is already over would produce a game that ends before the engines have
  // even opened, which reads as a bug rather than as a rejection.
  validateFen() {
    const raw = String(this.customFen || '').trim();
    if (!raw) return { ok: false, message: 'Enter a FEN, or switch back to Opening.' };
    const state = chessFromFen(raw);
    if (!state) {
      return { ok: false, message: 'That FEN cannot be read. It needs board, side to move, castling, en passant and move numbers.' };
    }
    const status = chessGameStatus(state);
    if (status !== 'ongoing' && status !== 'check') {
      return { ok: false, message: 'That position is already ' + status + ', so a match cannot start there.' };
    }
    const who = state.turn === 'w' ? 'White' : 'Black';
    if (chessInsufficientMaterial(state)) {
      return { ok: true, state, warning: 'Valid, but neither side has mating material, so the match will be drawn at once.' };
    }
    return { ok: true, state, message: 'Valid — ' + who + ' to move' };
  },

  // Replays the chosen opening from the initial position and returns the moves
  // this side is meant to play. Pure: it builds its own position and touches
  // nothing on this controller, so the panel can ask what the line would do
  // without disturbing a match already in progress.
  computeScript(wants, opening) {
    const script = [];
    if (!opening) return script;

    let state = chessInitialState();
    for (let i = 0; i < opening.moves.length; i++) {
      const san = opening.moves[i];
      const move = chessSanToMove(state, san);
      // The book is checked by tools/check-openings.js, so this cannot happen
      // with the shipped data. If an entry ever does go bad, the line is
      // truncated here rather than producing an illegal move mid-match.
      if (!move) break;

      if (wants === 'both' || state.turn === wants) {
        const number = Math.floor(i / 2) + 1;
        script.push({
          fen: chessToFen(state),
          uci: chessMoveToUci(move),
          label: number + (state.turn === 'w' ? '.' : '...') + san,
          side: state.turn
        });
      }
      chessApplyMove(state, move);
    }
    return script;
  },

  // Installs the script for this match.
  //
  // Each kept move remembers the position it expects to be played from. That
  // is what makes the line safe: if the free side deviates from the book, the
  // position no longer matches, the script is abandoned, and the engines carry
  // on from wherever the game actually is. Checking legality alone would not
  // do it - most book moves stay legal after a deviation, and quietly forcing
  // them through would fight the engine that just made a good move.
  buildScript() {
    this.script = this.setupSource === 'opening'
      ? this.computeScript(this.openingSide, this.selectedOpening())
      : [];
    this.scriptIndex = 0;
  },

  // Returns the next book move when it is this side's turn and the position is
  // still the one the line expected, otherwise null.
  takeScriptedMove(side) {
    if (this.scriptIndex >= this.script.length) return null;
    const entry = this.script[this.scriptIndex];
    if (entry.side !== side) return null;

    if (chessToFen(chessGame.state) !== entry.fen) {
      this.scriptIndex = this.script.length;
      return null;
    }
    const move = chessUciToMoveObj(entry.uci, chessGame.state);
    if (!move) {
      this.scriptIndex = this.script.length;
      return null;
    }
    this.scriptIndex++;
    return { move, entry };
  },

  openingSideLabel() {
    if (this.setupSource === 'fen') return 'custom position';
    const opening = this.selectedOpening();
    if (!opening) return '';
    if (this.openingSide === 'both') return opening.name;
    return opening.name + ' (' + (this.openingSide === 'w' ? 'White' : 'Black') + ')';
  },

  renderSetup() {
    const el = this.el;
    if (!el) return;

    this.renderSetupChrome();

    if (this.setupSource === 'opening') {
      if (el.openingSearch) el.openingSearch.value = this.openingQuery;
      this.renderOpeningList();
      this.renderOpeningNote();
    } else {
      this.renderFenNote();
    }
  },

  // The source tabs, which box is showing, and the side-of-opening buttons.
  // Everything here is a class toggle on a handful of elements, so it is cheap
  // enough to run on any setup change.
  renderSetupChrome() {
    const el = this.el;
    if (!el) return;

    const isOpening = this.setupSource === 'opening';
    if (el.srcOpeningBtn) {
      el.srcOpeningBtn.classList.toggle('active', isOpening);
      el.srcOpeningBtn.setAttribute('aria-selected', isOpening ? 'true' : 'false');
    }
    if (el.srcFenBtn) {
      el.srcFenBtn.classList.toggle('active', !isOpening);
      el.srcFenBtn.setAttribute('aria-selected', !isOpening ? 'true' : 'false');
    }
    if (el.openingBox) el.openingBox.classList.toggle('active', isOpening);
    if (el.fenBox) el.fenBox.classList.toggle('active', !isOpening);

    if (!el.sideSwitch) return;
    const wants = this.openingSide;
    for (const opt of el.sideSwitch.querySelectorAll('.duel-side-opt')) {
      const active = opt.dataset.side === wants;
      opt.classList.toggle('active', active);
      opt.setAttribute('aria-checked', active ? 'true' : 'false');
    }
  },

  renderOpeningList(force) {
    const el = this.el;
    if (!el || !el.openingList) return;
    // Only rebuild when the query actually changed. This runs from renderSetup()
    // on several paths and the list is dozens of rows.
    if (!force && el.openingList.dataset.query === this.openingQuery) {
      this.markSelectedOpening();
      return;
    }
    el.openingList.dataset.query = this.openingQuery;

    const hits = chessSearchOpenings(this.openingQuery);
    if (!hits.length) {
      el.openingList.innerHTML = '<div class="duel-open-empty">No opening matches that. Try a name, an ECO code, or some moves.</div>';
      return;
    }

    const selectedId = this.selectedOpeningId;
    el.openingList.innerHTML = hits.map(hit => {
      const entry = hit.entry;
      const isSelected = chessOpeningId(entry) === selectedId;
      return '<button class="duel-open' + (isSelected ? ' selected' : '') +
        '" data-index="' + hit.index + '" role="option" aria-selected="' + (isSelected ? 'true' : 'false') +
        '" type="button">' +
        '<span class="duel-open-eco">' + chessEscapeHtml(entry.eco) + '</span>' +
        '<span class="duel-open-name">' + chessEscapeHtml(entry.name) + '</span>' +
        '<span class="duel-open-moves">' + chessEscapeHtml(entry.moves.join(' ')) + '</span>' +
        '</button>';
    }).join('');
  },

  // Moves the highlight without touching the rest of the list. Only the row that
  // was highlighted and the row that now is can have changed, so at most two
  // elements are written to.
  markSelectedOpening() {
    const el = this.el;
    if (!el || !el.openingList) return;

    if (this._selectedRow) {
      this._selectedRow.classList.remove('selected');
      this._selectedRow.setAttribute('aria-selected', 'false');
      this._selectedRow = null;
    }
    const selectedId = this.selectedOpeningId;
    if (!selectedId) return;

    const rows = el.openingList.children;
    for (let i = 0; i < rows.length; i++) {
      const entry = CHESS_OPENINGS[parseInt(rows[i].dataset.index, 10)];
      if (entry && chessOpeningId(entry) === selectedId) {
        rows[i].classList.add('selected');
        rows[i].setAttribute('aria-selected', 'true');
        this._selectedRow = rows[i];
        return;
      }
    }
  },

  renderOpeningNote() {
    const el = this.el;
    if (!el || !el.openingChip) return;

    const opening = this.selectedOpening();
    if (!opening) {
      el.openingChip.textContent = 'Standard game — no opening';
      if (el.openingNote) {
        el.openingNote.textContent = 'Pick an opening to have the engines start from a book line.';
        el.openingNote.className = 'duel-note';
      }
      return;
    }

    const sideWord = this.openingSide === 'both' ? 'Both sides'
      : (this.openingSide === 'w' ? 'White' : 'Black');
    el.openingChip.textContent = opening.eco + ' · ' + opening.name + ' · ' + opening.moves.length + ' plies';

    if (!el.openingNote) return;
    // Read from a freshly computed script rather than from this.script, which
    // belongs to a match that may already be in progress.
    const preview = this.computeScript(this.openingSide, opening);
    const sideText = this.openingSide === 'both' ? '' : this.openingSide;
    const playsSomething = !sideText || preview.some(entry => entry.side === sideText);

    if (!playsSomething) {
      el.openingNote.textContent = 'This opening has no ' + sideWord.toLowerCase() +
        ' moves, so nothing will be played from the book. The match starts from the initial position.';
      el.openingNote.className = 'duel-note is-error';
    } else if (this.openingSide === 'both') {
      el.openingNote.textContent = sideWord + ' play the book line until the position changes.';
      el.openingNote.className = 'duel-note';
    } else {
      el.openingNote.textContent = sideWord + ' plays the book moves; the other side answers freely.';
      el.openingNote.className = 'duel-note';
    }
  },

  renderFenNote() {
    const el = this.el;
    if (!el || !el.fenNote) return;
    const check = this.validateFen();
    this.fenCheck = check;
    if (!check.ok) {
      el.fenNote.textContent = check.message;
      el.fenNote.className = 'duel-note is-error';
    } else if (check.warning) {
      el.fenNote.textContent = check.warning;
      el.fenNote.className = 'duel-note is-error';
    } else {
      el.fenNote.textContent = check.message;
      el.fenNote.className = 'duel-note is-ok';
    }
  },

  // --- Configuration ----------------------------------------------------

  // Clamp a numeric input into its permitted range. Routing every value
  // through one helper means an empty field, a stray letter or an absurd
  // number can never produce a NaN clock or a six-hour match.
  clampValue(value, limits, fallback) {
    const n = Math.round(Number(value));
    if (!Number.isFinite(n)) return fallback;
    return Math.max(limits.min, Math.min(limits.max, n));
  },

  readSettings() {
    const d = this.DEFAULTS;
    const L = this.LIMITS;
    this.baseMs = 1000 * this.clampValue(this.el.base && this.el.base.value, L.baseSeconds, d.baseSeconds);
    this.incrementMs = 1000 * this.clampValue(this.el.increment && this.el.increment.value, L.incrementSeconds, d.incrementSeconds);
    this.perMoveMs = 1000 * this.clampValue(this.el.perMove && this.el.perMove.value, L.perMoveSeconds, d.perMoveSeconds);
    // Write the clamped value back, so the field shows what will actually be
    // used rather than what was typed.
    if (this.el.base) this.el.base.value = String(this.baseMs / 1000);
    if (this.el.increment) this.el.increment.value = String(this.incrementMs / 1000);
    if (this.el.perMove) this.el.perMove.value = String(this.perMoveMs / 1000);
  },

  restoreSettings() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem('chess_duel_time_control') || 'null'); }
    catch (e) { saved = null; }
    if (!saved || typeof saved !== 'object') {
      // No saved setup: still put the default FEN in the box so the field is
      // never mysteriously empty.
      if (this.el && this.el.fen) this.el.fen.value = this.customFen;
      return;
    }
    if (this.el.base && Number.isFinite(Number(saved.baseSeconds))) this.el.base.value = String(saved.baseSeconds);
    if (this.el.increment && Number.isFinite(Number(saved.incrementSeconds))) this.el.increment.value = String(saved.incrementSeconds);
    if (this.el.perMove && Number.isFinite(Number(saved.perMoveSeconds))) this.el.perMove.value = String(saved.perMoveSeconds);
    if (saved.source === 'fen' || saved.source === 'opening') this.setupSource = saved.source;
    if (saved.openingSide === 'w' || saved.openingSide === 'b' || saved.openingSide === 'both') {
      this.openingSide = saved.openingSide;
    }
    if (typeof saved.openingId === 'string' && chessFindOpeningById(saved.openingId)) {
      this.selectedOpeningId = saved.openingId;
    }
    if (typeof saved.openingQuery === 'string') this.openingQuery = saved.openingQuery;
    if (typeof saved.fen === 'string' && saved.fen.trim()) {
      this.customFen = saved.fen;
      if (this.el.fen) this.el.fen.value = saved.fen;
    }
  },

  saveSettings() {
    try {
      localStorage.setItem('chess_duel_time_control', JSON.stringify({
        baseSeconds: this.baseMs / 1000,
        incrementSeconds: this.incrementMs / 1000,
        perMoveSeconds: this.perMoveMs / 1000,
        source: this.setupSource,
        openingId: this.selectedOpeningId,
        openingSide: this.openingSide,
        openingQuery: this.openingQuery,
        fen: this.customFen
      }));
    } catch (e) { /* storage disabled: the match still works, it just forgets */ }
  },

  timeControlTag() {
    return Math.round(this.baseMs / 1000) + '+' + Math.round(this.incrementMs / 1000);
  },

  // --- Mode entry / exit ------------------------------------------------

  syncVisibility(isDuel) {
    this.visible = isDuel;
    if (this.el && this.el.panel) this.el.panel.classList.toggle('active', isDuel);
    if (this.el && this.el.clocksRow) this.el.clocksRow.classList.toggle('active', isDuel);
    if (!isDuel) {
      // The history panel lives outside the match panel, so it has to be
      // closed explicitly or it stays on screen in the other two modes.
      this.toggleHistory(false);
      this.hideResultOverlay();
      this.stop();
    }
    this.renderAll();
  },

  onEntered() {
    this.hideResultOverlay();
    this.resetMatchState();
    this.renderSetup();
    this.renderAll();
    this.setStatus('Set the time control and starting position, then press Start.');
    chessGame.updateUI();
  },

  // The Reset button on the chess page, and every internal board reset.
  onBoardReset() {
    this.stop();
    this.resetMatchState();
    this.hideResultOverlay();
    this.renderAll();
  },

  // Called when the player navigates away from the chess page entirely.
  // Each worker holds its own wasm module, and three of those is a lot of
  // memory to keep around for a page nobody is looking at. The match engines
  // are released by stop() already, but the 1x bot's engine is not, so it has
  // to be released here or it would outlive the session.
  suspend() {
    this.stop();
    this.releaseMatchEngines();
    this.hideResultOverlay();
    chessEngineWhite.dispose();
    chessEngineBlack.dispose();
    chessEngine.dispose();
    this.setStatus('');
  },

  // --- Match lifecycle --------------------------------------------------

  resetMatchState() {
    this.result = null;
    this.outcome = null;
    this.termination = 'normal';
    this.paused = false;
    this.pauseStartedAt = 0;
    this.pausedTotalMs = 0;
    this.clocks = { w: this.baseMs, b: this.baseMs };
    this.positionHistory = [];
    this.matchStart = 0;
    this.matchEnd = 0;
  },

  async start() {
    if (this.loading || this.running || this.paused) return;

    if (!chessEngineWhite.isSupported()) {
      this.setStatus('WebAssembly or Web Workers are unavailable, so no engine can start.', true);
      return;
    }

    this.readSettings();

    // Refuse a starting position that cannot host a match, before spending a
    // second starting the engines.
    if (this.setupSource === 'fen') {
      this.renderFenNote();
      const check = this.validateFen();
      if (!check.ok) {
        this.setStatus(check.message, true);
        return;
      }
    }

    this.saveSettings();
    this.hideResultOverlay();

    // Cleared before the engines are awaited, not after. Loading takes about
    // a second, and leaving `finished` set for that second leaves the turn
    // pill and the Start button describing the previous game while the new
    // one is already being set up.
    this.finished = false;
    this.result = null;
    this.outcome = null;
    this.thinking = false;
    this.thinkSide = null;
    this.paused = false;
    this.clearTimers();

    this.loading = true;
    // Claim the engines before the load starts, not after it. A cancel during
    // loading goes through stop() -> releaseMatchEngines(), and if the flag
    // were still set from the previous match that release would be a no-op
    // and the newly created workers would be left running.
    this.claimMatchEngines();
    this.setStatus('Starting both engines...');
    this.renderAll();
    chessGame.updateUI();

    // Identifies this particular start attempt. The engines take about a
    // second to come up and that wait has to be cancellable, so the token is
    // checked again below.
    const token = ++this.startToken;

    try {
      // Both workers have to be up before the first move, otherwise white
      // would sit on the board waiting while black's module still compiles.
      await Promise.all([
        chessEngineWhite.load().then(() => chessEngineWhite.setFullStrength()),
        chessEngineBlack.load().then(() => chessEngineBlack.setFullStrength())
      ]);
    } catch (err) {
      if (token !== this.startToken) return;
      this.loading = false;
      // A half-loaded engine still holds a worker and a wasm module. Release
      // them so a later Start can retry from scratch.
      this.releaseMatchEngines();
      this.setStatus('Engine failed to load: ' + err.message, true);
      this.renderAll();
      return;
    }

    // Cancelled while the engines were loading. Without this the match would
    // sail on and start playing after the player already pressed Cancel.
    if (token !== this.startToken) return;

    const startState = this.startState();
    this.startFen = chessToFen(startState);
    this.buildScript();

    // chessGame.reset() calls back into onBoardReset(), which calls stop().
    // stop() treats "loading" as a cancelled Start and releases the engines,
    // so the flag has to be cleared before the reset rather than after it.
    // The reset also clears the match state assigned below, so those
    // assignments come afterwards.
    this.loading = false;
    chessGame.reset(startState);
    this.running = true;
    this.finished = false;
    this.thinking = false;
    this.termination = 'normal';
    this.clocks = { w: this.baseMs, b: this.baseMs };
    this.positionHistory = [chessPositionKey(chessGame.state)];
    this.matchStart = Date.now();

    const setup = this.matchSetupSummary();
    this.setStatus(setup);
    this.renderAll();
    chessGame.updateUI();
    this.beginTurn();
  },

  // One line describing what this match is, shown in the status line while it
  // runs and stored with the record afterwards.
  matchSetupSummary() {
    if (this.setupSource === 'fen') return 'Match running: ' + this.timeControlTag() + ' from a custom position';
    const opening = this.selectedOpening();
    if (!opening) return 'Match running: ' + this.timeControlTag();
    const who = this.openingSide === 'both' ? 'both sides'
      : (this.openingSide === 'w' ? 'White' : 'Black');
    return 'Match running: ' + this.timeControlTag() + ' · ' + opening.eco + ' ' + opening.name + ' (' + who + ')';
  },

  // Freezes the match without ending it. The board, the move list, the
  // repetition history and both clocks are all left exactly as they are, so
  // Resume picks up the same game on the same move.
  pause() {
    if (!this.running || this.paused) return;

    const side = this.thinking ? this.thinkSide : null;

    // Bank the thinking side's clock before stopping the clock that displays
    // it. The running clock is derived from thinkStart rather than decremented
    // each tick, so without this the time already spent would come back.
    // Nothing is adjudicated here: a side that happened to hit zero at the
    // instant of the pause is flagged by beginTurn on resume, through the
    // same check a real overrun goes through.
    if (side) {
      this.clocks[side] = Math.max(0, this.thinkBudget - (Date.now() - this.thinkStart));
    }

    // Orphan any search still in flight. Its result belongs to a turn that is
    // no longer happening, and the generation bump makes the handler a no-op
    // when it does arrive.
    this.generation++;
    this.paused = true;
    this.running = false;
    this.thinking = false;
    this.thinkSide = null;
    this.pauseStartedAt = Date.now();
    this.clearTimers();

    // Stop burning a core on a search nobody is waiting for.
    if (side) {
      const engine = this.engineFor(side);
      if (engine && engine.busy) engine.post('stop');
    }

    this.setStatus('Paused after ' + Math.ceil(chessGame.moveLog.length / 2) +
      (chessGame.moveLog.length === 1 ? ' move. ' : ' moves. ') + 'Press Resume to carry on.');
    this.renderAll();
    chessGame.updateUI();
  },

  resume() {
    if (!this.paused) return;

    if (this.pauseStartedAt) {
      this.pausedTotalMs += Date.now() - this.pauseStartedAt;
      this.pauseStartedAt = 0;
    }

    this.paused = false;
    this.running = true;
    this.setStatus(this.matchSetupSummary());
    this.renderAll();
    chessGame.updateUI();
    // beginTurn works out whose move it is from the position itself, so it is
    // the same entry point whether the pause caught an engine mid-search, a
    // scripted book move about to play, or the gap between two moves.
    this.beginTurn();
  },

  // Ends the match for good: this is what Reset, switching mode and leaving
  // the page all go through. Unlike pause() it writes a record, because the
  // game did happen.
  stop() {
    this.startToken++;
    const wasLoading = this.loading;
    this.loading = false;

    const wasActive = this.running || this.paused || this.thinking;
    this.paused = false;

    if (!wasActive) {
      this.clearTimers();
      // Deliberately no updateUI() on this path unless something changed.
      // chessGame.updateUI() reaches updateModeUI(), which calls
      // syncVisibility(), which calls stop() again - so an unconditional
      // updateUI() here would recurse until the stack gave out.
      if (wasLoading) {
        // The start attempt is abandoned, but its "Starting both engines..."
        // message is still on screen and would otherwise never be replaced.
        this.setStatus('Start cancelled.');
        // Both workers were still compiling. Hand them back now; otherwise
        // they finish loading into a match that no longer exists and stay
        // resident for the rest of the visit.
        this.releaseMatchEngines();
        this.renderAll();
        chessGame.updateUI();
      }
      return;
    }

    const side = this.thinking ? this.thinkSide : null;
    if (side) {
      this.clocks[side] = Math.max(0, this.thinkBudget - (Date.now() - this.thinkStart));
    }
    if (this.pauseStartedAt) {
      this.pausedTotalMs += Date.now() - this.pauseStartedAt;
      this.pauseStartedAt = 0;
    }

    this.generation++;
    this.termination = 'abandoned';
    this.running = false;
    this.thinking = false;
    this.thinkSide = null;
    this.clearTimers();

    if (side) {
      const engine = this.engineFor(side);
      if (engine && engine.busy) engine.post('stop');
    }

    // An abandoned match has no use for its engines.
    this.releaseMatchEngines();

    this.recordMatch({ headline: 'Match stopped', detail: 'abandoned' });
    this.setStatus('Match stopped. Press Start for a new game, or Reset to clear the board.');
    this.renderAll();
    chessGame.updateUI();
  },

  clearTimers() {
    this.clearTickOnly();
    if (this.delayTimer) { clearTimeout(this.delayTimer); this.delayTimer = null; }
  },

  clearTickOnly() {
    if (this.tickTimer) { clearInterval(this.tickTimer); this.tickTimer = null; }
  },

  engineFor(side) {
    return side === 'w' ? chessEngineWhite : chessEngineBlack;
  },

  beginTurn() {
    if (!this.running || this.finished || this.thinking) return;

    const side = chessGame.state.turn;

    // A book move comes first, and it comes without asking an engine. The
    // clocks still behave: the move costs almost no time, and the increment is
    // added exactly as it would be for an engine move, so a scripted opening
    // does not quietly hand the opponent time.
    const scripted = this.takeScriptedMove(side);
    if (scripted) {
      this.thinkSide = side;
      this.thinkStart = Date.now();
      this.thinkBudget = this.clocks[side];
      this.clocks[side] = this.thinkBudget + this.incrementMs;
      this.lastMover = side;
      this.setStatus((side === 'w' ? 'White' : 'Black') + ' plays ' + scripted.entry.label +
        ' from the book line');
      this.renderAll();
      // playMove re-enters through onMovePlayed(), exactly as an engine move
      // does, so the draw rules and scheduling need no separate path.
      chessGame.playMove(scripted.move);
      return;
    }

    const engine = this.engineFor(side);

    // The book line is finished, so put the normal running message back. It
    // would otherwise sit there saying somebody is about to play a book move
    // that no longer exists.
    if (this.scriptIndex >= this.script.length && this.script.length) {
      this.setStatus(this.matchSetupSummary());
    }

    if (!engine || !engine.ready) {
      this.finish({
        result: '1/2-1/2',
        winner: null,
        headline: 'Match stopped',
        detail: 'an engine was not available'
      });
      return;
    }

    const usable = this.clocks[side] - this.FLAG_MARGIN_MS;
    if (usable <= 0) {
      this.flag(side);
      return;
    }

    // The engine gets the smaller of its per-move cap and whatever is
    // actually left on the clock. Clamped at a floor because "movetime 0"
    // means "search indefinitely" to UCI, which is the opposite of what a
    // side with 300ms left needs.
    const movetime = Math.max(60, Math.min(this.perMoveMs, usable));

    const gen = ++this.generation;
    this.thinking = true;
    this.thinkSide = side;
    this.thinkStart = Date.now();
    this.thinkBudget = this.clocks[side];
    this.startTick();
    this.renderAll();
    chessGame.updateUI();

    // ucinewgame only on the opening move. Re-sending it every ply throws away
    // the transposition table, which is most of what makes an engine strong,
    // and two engines doing that to each other play a visibly weaker game.
    const isOpening = chessGame.moveLog.length === 0;
    const fen = chessToFen(chessGame.state);

    engine.findBestMove(fen, 0, { movetime, newGame: isOpening })
      .then(res => this.onEngineMove(gen, side, res && res.uci))
      .catch(err => this.onEngineError(gen, side, err));
  },

  onEngineMove(gen, side, uci) {
    if (gen !== this.generation) return;

    const remaining = this.thinkBudget - (Date.now() - this.thinkStart);

    this.thinking = false;
    this.thinkSide = null;
    this.clearTickOnly();

    // Flags fall on the side that ran out, and are checked before the move is
    // played: a side that overran its clock has forfeited whatever it was
    // about to move.
    if (remaining <= 0) {
      this.flag(side);
      return;
    }
    if (!this.running) return;

    const move = chessUciToMoveObj(uci, chessGame.state);
    if (!move) {
      this.finish({
        result: '1/2-1/2',
        winner: null,
        headline: 'Match stopped',
        detail: 'the engine returned an unusable move'
      });
      return;
    }

    this.clocks[side] = remaining + this.incrementMs;
    this.lastMover = side;
    this.renderAll();

    // playMove re-enters this controller through onMovePlayed().
    chessGame.playMove(move);
  },

  onEngineError(gen, side, err) {
    if (gen !== this.generation) return;
    this.thinking = false;
    this.thinkSide = null;
    this.clearTickOnly();
    const name = side === 'w' ? 'White' : 'Black';
    this.finish({
      result: '1/2-1/2',
      winner: null,
      headline: 'Match stopped',
      detail: name + "'s engine failed: " + (err && err.message ? err.message : 'unknown error')
    });
  },

  // Called by chessGame.playMove right after an engine move lands.
  onMovePlayed() {
    if (!this.running || this.finished) return;

    this.positionHistory.push(chessPositionKey(chessGame.state));

    const outcome = this.adjudicate();
    if (outcome) {
      this.finish(outcome);
      return;
    }

    // Charge the between-move animation to the side that just moved.
    if (this.lastMover) {
      this.clocks[this.lastMover] = Math.max(0, this.clocks[this.lastMover] - this.MOVE_DELAY_MS);
      if (this.clocks[this.lastMover] <= 0) {
        this.flag(this.lastMover);
        return;
      }
    }

    this.renderAll();
    this.delayTimer = setTimeout(() => {
      this.delayTimer = null;
      this.beginTurn();
    }, this.MOVE_DELAY_MS);
  },

  // Every way a match can end, in the order they should be tested. Returns
  // null while the game is still live.
  adjudicate() {
    const status = chessGameStatus(chessGame.state);

    if (status === 'checkmate') {
      const winner = chessGame.state.turn === 'w' ? 'b' : 'w';
      return {
        result: winner === 'w' ? '1-0' : '0-1',
        winner,
        headline: (winner === 'w' ? 'White' : 'Black') + ' wins',
        detail: 'by checkmate'
      };
    }

    if (status === 'stalemate') {
      return { result: '1/2-1/2', winner: null, headline: 'Draw', detail: 'by stalemate' };
    }

    // Tested after mate on purpose: a position can satisfy both, and mate
    // takes precedence in the rules.
    if (chessGame.state.halfmoveClock >= 100) {
      return { result: '1/2-1/2', winner: null, headline: 'Draw', detail: 'by the fifty-move rule' };
    }

    if (chessGame.moveLog.length >= this.MAX_PLIES) {
      return {
        result: '1/2-1/2',
        winner: null,
        headline: 'Draw',
        detail: 'by adjudication at ' + this.MAX_PLIES + ' plies'
      };
    }

    if (chessInsufficientMaterial(chessGame.state)) {
      return { result: '1/2-1/2', winner: null, headline: 'Draw', detail: 'by insufficient material' };
    }

    const repeats = chessRepetitionCount(this.positionHistory, chessPositionKey(chessGame.state));
    if (repeats >= 3) {
      return { result: '1/2-1/2', winner: null, headline: 'Draw', detail: 'by threefold repetition' };
    }

    return null;
  },

  flag(side) {
    this.clocks[side] = 0;
    const winner = side === 'w' ? 'b' : 'w';
    this.termination = 'time forfeit';
    this.renderAll();
    this.finish({
      result: winner === 'w' ? '1-0' : '0-1',
      winner,
      headline: (winner === 'w' ? 'White' : 'Black') + ' wins',
      // "on time" rather than naming the loser: the headline already says who
      // won, and "<winner> wins Black flagged" reads like a stutter.
      detail: 'on time'
    });
  },

  finish(outcome) {
    this.clearTimers();
    this.running = false;
    this.paused = false;
    this.finished = true;
    this.thinking = false;
    this.thinkSide = null;
    this.result = outcome.result;
    this.outcome = outcome;
    this.matchEnd = Date.now();

    this.renderAll();
    this.setStatus(outcome.headline + ' ' + outcome.detail);
    chessGame.updateUI();
    this.recordMatch(outcome);
    this.showResultOverlay();
  },

  // --- Match history ------------------------------------------------------

  loadHistory() {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(CHESS_HISTORY_KEY) || 'null'); }
    catch (e) { raw = null; }
    this.history = Array.isArray(raw) ? raw.filter(e => e && typeof e.id === 'string') : [];
  },

  saveHistory() {
    try {
      localStorage.setItem(CHESS_HISTORY_KEY, JSON.stringify(this.history));
      return true;
    } catch (e) {
      // Almost certainly the quota. Drop the oldest half and try once more
      // rather than losing the record the player just finished.
      this.history = this.history.slice(0, Math.max(1, Math.floor(this.history.length / 2)));
      try {
        localStorage.setItem(CHESS_HISTORY_KEY, JSON.stringify(this.history));
        return true;
      } catch (e2) {
        this.setStatus('Match history is full and could not be written.', true);
        return false;
      }
    }
  },

  // Called once, when a match ends. finish() passes its outcome; stop() passes
  // "abandoned", because a match the player called off still happened and
  // losing it from the record would be a surprise.
  recordMatch(outcome) {
    if (!this.matchStart) return;
    const detail = outcome || this.outcome || { headline: 'Match ended', detail: '' };
    const endedAt = this.matchEnd || Date.now();
    const when = new Date(this.matchStart);
    const pad = n => String(n).padStart(2, '0');

    const entry = {
      // Timestamp plus a per-session counter. The timestamp alone would almost
      // always be unique, but a deleted entry could then let a later match
      // reuse an id and the history list would show the wrong game.
      id: 'm' + this.matchStart + '-' + (++this.recordSeq),
      startedAt: this.matchStart,
      endedAt,
      durationMs: this.elapsedMatchMs(),
      date: when.getFullYear() + '-' + pad(when.getMonth() + 1) + '-' + pad(when.getDate()),
      time: pad(when.getHours()) + ':' + pad(when.getMinutes()),
      result: this.result || '*',
      termination: this.termination,
      headline: detail.headline,
      detail: detail.detail || '',
      timeControl: this.timeControlTag(),
      moves: Math.ceil(chessGame.moveLog.length / 2),
      opening: this.openingSideLabel() || 'Standard game',
      finalFen: chessToFen(chessGame.state),
      san: chessGame.moveLog.slice(),
      whiteClock: Math.round(this.clocks.w / 1000),
      blackClock: Math.round(this.clocks.b / 1000),
      pgn: this.buildPgn()
    };

    this.history.unshift(entry);
    if (this.history.length > CHESS_HISTORY_LIMIT) {
      this.history = this.history.slice(0, CHESS_HISTORY_LIMIT);
    }
    this.saveHistory();
    this.renderHistory();
  },

  clearHistory() {
    this.history = [];
    this.saveHistory();
    this.renderHistory();
    this.setStatus('Match history cleared.');
  },

  toggleHistory(force) {
    this.historyOpen = force === undefined ? !this.historyOpen : !!force;
    // The guard matters more than it looks. chessGame.updateUI() calls
    // syncVisibility() during its own init, which is *before* this
    // controller's init has built the element map - so every method
    // updateModeUI() can reach has to survive being called on a controller
    // whose `el` does not exist yet. Missing that here threw during startup
    // and took the rest of the app's initialisation down with it: the launch
    // cards are wired after the games, so all four stopped responding.
    if (!this.el) return;
    if (this.el.historyPanel) this.el.historyPanel.classList.toggle('active', this.historyOpen);
    if (this.historyOpen) this.renderHistory();
  },

  historyBadgeClass(result) {
    if (result === '1-0') return 'white';
    if (result === '0-1') return 'black';
    if (result === '1/2-1/2') return 'draw';
    return '';
  },

  renderHistory() {
    const el = this.el;
    if (!el || !el.historyList) return;

    if (el.historyCount) {
      const n = this.history.length;
      el.historyCount.textContent = n ? n + (n === 1 ? ' game' : ' games') : '';
    }
    if (el.historyClearBtn) el.historyClearBtn.disabled = this.history.length === 0;

    if (!this.history.length) {
      el.historyList.innerHTML = '<div class="history-empty">No games yet. Every match you play is recorded here.</div>';
      return;
    }

    el.historyList.innerHTML = this.history.map(entry => {
      const when = entry.date + ' ' + entry.time;
      const meta = [
        entry.timeControl,
        entry.moves + (entry.moves === 1 ? ' move' : ' moves'),
        entry.opening,
        when
      ].join(' · ');
      return '<button class="history-entry" data-id="' + chessEscapeHtml(entry.id) + '" type="button">' +
        '<span class="history-badge ' + this.historyBadgeClass(entry.result) + '">' +
        chessEscapeHtml(entry.result || '*') + '</span>' +
        '<span class="history-main">' +
        '<span class="history-line1">' + chessEscapeHtml(entry.headline + ' · ' + entry.detail) + '</span>' +
        '<span class="history-line2">' + chessEscapeHtml(meta) + '</span>' +
        '</span></button>';
    }).join('');
  },

  openHistoryEntry(id) {
    const entry = this.history.find(e => e.id === id);
    if (!entry) return;

    const mins = Math.floor(entry.durationMs / 60000);
    const secs = Math.floor((entry.durationMs % 60000) / 1000);
    const view = {
      result: entry.result || '*',
      headline: entry.headline,
      detail: entry.detail,
      stats: [
        ['Date', entry.date + ' at ' + entry.time],
        ['Time control', entry.timeControl],
        ['Moves', String(entry.moves)],
        ['Duration', mins + 'm ' + String(secs).padStart(2, '0') + 's'],
        ['Opening', entry.opening],
        ['Termination', entry.termination],
        ['White left', this.formatClock(entry.whiteClock * 1000)],
        ['Black left', this.formatClock(entry.blackClock * 1000)]
      ],
      moveLog: entry.san || [],
      pgn: entry.pgn || ''
    };
    this.showResultOverlay(view, { mode: 'history', entry });
  },

  // --- Clock rendering --------------------------------------------------

  startTick() {
    this.clearTickOnly();
    this.tickTimer = setInterval(() => this.renderClocks(), 100);
  },

  // The clock as it should read right now. The side that is thinking has not
  // had its time deducted yet - it is deducted once, in a single step, when
  // the move comes back - so the live value is derived from the think start.
  clockValue(side) {
    if (this.thinking && side === this.thinkSide) {
      return Math.max(0, this.thinkBudget - (Date.now() - this.thinkStart));
    }
    return Math.max(0, this.clocks[side]);
  },

  formatClock(ms) {
    const clamped = Math.max(0, ms);
    const minutes = Math.floor(clamped / 60000);
    const seconds = Math.floor((clamped % 60000) / 1000);
    const base = minutes + ':' + String(seconds).padStart(2, '0');
    // Tenths only in the last stretch, where a tenth of a second is the entire
    // drama. Above that they are noise that makes the digits jitter.
    if (clamped < 20000) return base + '.' + Math.floor((clamped % 1000) / 100);
    return base;
  },

  renderClocks() {
    if (!this.el || !this.el.clockW || !this.el.clockB) return;
    this.el.clockW.textContent = this.formatClock(this.clockValue('w'));
    this.el.clockB.textContent = this.formatClock(this.clockValue('b'));

    const wrapW = this.el.clockW.parentNode;
    const wrapB = this.el.clockB.parentNode;
    if (wrapW) {
      wrapW.classList.toggle('low', this.clockValue('w') < 30000);
      wrapW.classList.toggle('active', this.thinking && this.thinkSide === 'w');
    }
    if (wrapB) {
      wrapB.classList.toggle('low', this.clockValue('b') < 30000);
      wrapB.classList.toggle('active', this.thinking && this.thinkSide === 'b');
    }
  },

  onEngineLine(side, evt) {
    if (!evt || evt.type !== 'info' || !this.el) return;
    // Ignore anything that arrives when no search is in flight for that side.
    // An engine keeps streaming info for a few milliseconds after its search
    // is cancelled, and without this a pause would be stamped over by
    // "depth 13" the instant it is pressed.
    if (!this.thinking || this.thinkSide !== side) return;

    const el = side === 'w' ? this.el.infoW : this.el.infoB;
    if (!el) return;
    const name = side === 'w' ? 'White' : 'Black';
    if (evt.depth === null || evt.depth === undefined) {
      el.textContent = name + ': ready';
      return;
    }
    const score = evt.score === null || evt.score === undefined ? '' : formatDuelScore(evt.score);
    el.textContent = name + ': depth ' + evt.depth + (score ? ' · ' + score : '');
  },

  renderAll() {
    if (!this.el) return;
    this.renderClocks();

    if (this.el.startBtn) {
      const label = this.loading
        ? '<span class="btn-icon">×</span> <span class="btn-label">Cancel</span>'
        : (this.paused
          ? '<span class="btn-icon duel-play-icon"></span> <span class="btn-label">Resume</span>'
          : (this.running
            ? '<span class="btn-icon duel-pause-icon"></span> <span class="btn-label">Pause</span>'
            : '<span class="btn-icon duel-play-icon"></span> <span class="btn-label">Start</span>'));
      // renderAll() runs on every render, and renderAll() is reached from
      // updateUI() several times a second during a match. Assigning innerHTML
      // re-parses the markup and drops the button's children each time, so it
      // only happens when the label has genuinely changed.
      if (this._startBtnHtml !== label) {
        this._startBtnHtml = label;
        this.el.startBtn.innerHTML = label;
      }
      this.el.startBtn.classList.toggle('active', this.running || this.loading);
      this.el.startBtn.classList.toggle('paused', this.paused);
      // Never disabled: during the load second this button is the only way to
      // call the match off, so disabling it would strand the player for as
      // long as the workers take to come up.
      this.el.startBtn.disabled = false;
    }
    if (this.el.saveBtn) {
      this.el.saveBtn.disabled = chessGame.moveLog.length === 0;
    }

    // Only touched when no search is in flight. onEngineLine() refuses to write
    // at any other time, so the live depth reading and this state label cannot
    // fight over the same element.
    if (!this.thinking) {
      const label = this.paused ? 'paused'
        : (this.finished ? 'finished' : (this.running ? 'ready' : 'idle'));
      if (this.el.infoW) this.el.infoW.textContent = 'White: ' + label;
      if (this.el.infoB) this.el.infoB.textContent = 'Black: ' + label;
      // The idle readout is informational noise before any match has ever
      // run; keep it on screen once the player has committed to a match.
      if (this.el.engineInfo) {
        this.el.engineInfo.classList.toggle('is-idle', label === 'idle');
      }
    }

    // A finished match does not need two wasm modules sitting in memory. The
    // engines are reloaded on the next Start, and the Cancel button covers the
    // second or so it takes.
    //
    // Deliberately keyed on `finished` rather than on "not running". start()
    // loads the engines, then resets the board - which renders - and only then
    // sets `running`. A negated condition fires in that gap, hands the engines
    // straight back, and the match dies on its first move with "an engine was
    // not available".
    if (this.finished) {
      this.releaseMatchEngines();
    }
  },

  // Frees the two match engines. Idempotent, because it is called from every
  // render once a match is over and from several teardown paths.
  releaseMatchEngines() {
    if (this.enginesReleased) return;
    this.enginesReleased = true;
    chessEngineWhite.dispose();
    chessEngineBlack.dispose();
  },

  // start() has to be able to load them again after a release.
  claimMatchEngines() {
    this.enginesReleased = false;
  },

  // Match messages go to the same status line as every other chess message.
  // A second status element next to the time control panel would only ever
  // repeat the same sentence in two places.
  setStatus(text, isError) {
    if (chessGame) chessGame.setStatus(text || '');
    if (chessGame && chessGame.statusEl) {
      chessGame.statusEl.classList.toggle('is-error', !!isError);
    }
  },

  // Text for the turn pill. Called from chessGame.updateUI on every render.
  turnText(status) {
    if (this.finished && this.outcome) return this.outcome.headline + ' ' + this.outcome.detail;
    if (this.loading) return 'Loading engines...';
    if (this.paused) return 'Match paused';
    if (this.thinking) return (this.thinkSide === 'w' ? 'White engine' : 'Black engine') + ' thinking';
    if (this.running) return this.thinkSide === 'w' ? "White's move" : "Black's move";
    return 'Press Start to run the match';
  },

  // --- PGN --------------------------------------------------------------

  pgnFileName() {
    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    return 'stockfish19-duel-' + now.getFullYear() + pad(now.getMonth() + 1) + pad(now.getDate()) +
      '-' + pad(now.getHours()) + pad(now.getMinutes()) + pad(now.getSeconds()) + '.pgn';
  },

  buildPgn() {
    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    const dateTag = now.getFullYear() + '.' + pad(now.getMonth() + 1) + '.' + pad(now.getDate());

    // '*' is the PGN token for "no result yet", which is what a match saved
    // mid-play has to carry.
    const result = this.result || '*';

    const tags = [
      ['Event', 'Cute Chess engine match'],
      ['Site', '4GamesbyAlex'],
      ['Date', dateTag],
      ['Round', '1'],
      ['White', (chessEngineWhite.engineName || 'Stockfish 19') + ' (White)'],
      ['Black', (chessEngineBlack.engineName || 'Stockfish 19') + ' (Black)'],
      ['Result', result],
      ['Termination', this.termination],
      ['TimeControl', this.timeControlTag()],
      ['Annotator', '4GamesbyAlex'],
      ['Mode', '2x Stockfish 19']
    ];

    // Which book line the match was set up with, and which side played it. Not
    // part of the seven tag roster, but it is the one thing that distinguishes
    // one engine game from another and it is what a later reader actually
    // wants to know.
    //
    // The custom position is tested first, and deliberately so: an opening can
    // stay selected in the panel while the source is switched to FEN, and a
    // header claiming a Catalan for a game that began from a pasted position
    // is worse than no opening tag at all.
    if (this.setupSource === 'fen') {
      tags.push(['Opening', 'Custom position']);
    } else {
      const opening = this.selectedOpening();
      if (opening) {
        tags.push(['Opening', opening.name]);
        tags.push(['ECO', opening.eco]);
        tags.push(['OpeningSide',
          this.openingSide === 'both' ? 'both' : (this.openingSide === 'w' ? 'white' : 'black')]);
      }
    }

    // SetUp and FEN only belong in the header when the game does not start
    // from the standard position. A match set up from an opening does, because
    // the book line is played out as part of the game; only a custom starting
    // position needs them.
    if (this.startFen && this.startFen !== CHESS_STANDARD_START_FEN) {
      tags.push(['SetUp', '1'], ['FEN', this.startFen]);
    }

    const header = tags
      .map(pair => '[' + pair[0] + ' "' + String(pair[1]).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"]')
      .join('\n');

    return header + '\n\n' + buildPgnMovetext(chessGame.moveLog, result) + '\n';
  },

  // The panel button, which always saves the match in progress.
  savePgn() {
    if (chessGame.moveLog.length === 0) {
      this.setStatus('No moves yet, so there is nothing to save.', true);
      return;
    }
    this.writePgnFile(this.buildPgn(), this.pgnFileName());
  },

  // Writes a PGN through the native bridge, falling back to a blob download
  // outside the Android shell. The outcome is reported in both places it can
  // be seen: the status line, and the overlay note if one is open.
  writePgnFile(pgn, fileName) {
    if (!pgn) {
      this.setStatus('There is nothing to save.', true);
      return;
    }

    const bridge = window.AndroidBridge;
    if (bridge && typeof bridge.savePgn === 'function') {
      let location = '';
      try { location = bridge.savePgn(fileName, pgn); }
      catch (e) { location = ''; }
      if (location) {
        this.setStatus('Saved ' + fileName + ' to ' + location);
        this.setOverlayNote('Saved ' + fileName + ' to ' + location);
      } else {
        this.setStatus('Android could not write ' + fileName + '. Try Copy PGN instead.', true);
        this.setOverlayNote('The file could not be written. Use Copy PGN instead.');
      }
      return;
    }

    try {
      const blob = new Blob([pgn], { type: 'application/x-chess-pgn' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.setStatus('Saved ' + fileName);
      this.setOverlayNote('Saved ' + fileName);
    } catch (e) {
      this.setStatus('Could not save the file. Use Copy PGN instead.', true);
      this.setOverlayNote('Could not save the file. Use Copy PGN instead.');
    }
  },

  copyPgn() {
    if (chessGame.moveLog.length === 0) {
      this.setStatus('No moves yet, so there is nothing to copy.', true);
      return;
    }
    this.copyPgnText(this.buildPgn());
  },

  copyPgnText(pgn) {
    if (!pgn) {
      this.setStatus('There is nothing to copy.', true);
      return;
    }
    const unavailable = 'Clipboard unavailable. Select the text below instead.';

    const bridge = window.AndroidBridge;
    if (bridge && typeof bridge.copyToClipboard === 'function') {
      let ok = false;
      try { ok = !!bridge.copyToClipboard(pgn); } catch (e) { ok = false; }
      this.setStatus(ok ? 'PGN copied to the clipboard' : unavailable, !ok);
      this.setOverlayNote(ok ? 'PGN copied to the clipboard' : unavailable);
      return;
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(pgn)
        .then(() => {
          this.setStatus('PGN copied to the clipboard');
          this.setOverlayNote('PGN copied to the clipboard');
        })
        .catch(() => {
          this.setStatus(unavailable, true);
          this.setOverlayNote(unavailable);
        });
      return;
    }

    this.setStatus(unavailable, true);
    this.setOverlayNote(unavailable);
  },

  // --- Result overlay -------------------------------------------------------
  //
  // One overlay serves both a match that has just finished and a record opened
  // from the history. The two differ only in the data and in which actions
  // make sense - Rematch for a live match, Delete for a stored one - so the
  // view is built separately from the display, and overlayTarget records which
  // of the two is on screen.
  matchResultView() {
    return {
      result: this.result || '*',
      headline: this.outcome ? this.outcome.headline : 'Match finished',
      detail: this.outcome ? this.outcome.detail : '',
      stats: [
        ['Time control', this.timeControlTag()],
        ['Starting position', this.openingSideLabel() || 'Standard game'],
        ['Moves', String(Math.ceil(chessGame.moveLog.length / 2))],
        ['Duration', this.matchDuration()],
        ['White left', this.formatClock(this.clocks.w)],
        ['Black left', this.formatClock(this.clocks.b)],
        ['Termination', this.termination]
      ],
      moveLog: chessGame.moveLog,
      pgn: this.buildPgn()
    };
  },

  showResultOverlay(view, target) {
    const el = this.el;
    if (!el || !el.overlay) return;
    const data = view || this.matchResultView();
    const mode = (target && target.mode) || 'match';
    this.overlayTarget = target || { mode: 'match' };

    if (el.badge) el.badge.textContent = data.result || '*';
    if (el.title) el.title.textContent = data.headline;
    if (el.sub) el.sub.textContent = data.detail;

    if (el.stats) {
      el.stats.innerHTML = data.stats
        .map(row => '<div class="chess-stat"><span class="chess-stat-k">' + chessEscapeHtml(row[0]) +
                    '</span><span class="chess-stat-v">' + chessEscapeHtml(row[1]) + '</span></div>')
        .join('');
    }

    if (el.moves) {
      el.moves.innerHTML = data.moveLog && data.moveLog.length
        ? buildMoveRows(data.moveLog)
        : '<div class="movelog-empty">No moves were played</div>';
    }

    // The PGN is on screen as well as in the buttons, so it can still be read
    // or selected by hand when saving and copying both fail.
    if (el.pgn) el.pgn.textContent = data.pgn || '';
    if (el.note) el.note.textContent = '';

    // The action row is mode-dependent. The `hidden` attribute needs an
    // explicit rule here, because .result-btn sets display:inline-flex, which
    // overrides the browser's default [hidden] styling.
    if (el.btnRematch) el.btnRematch.hidden = mode !== 'match';
    if (el.btnDelete) el.btnDelete.hidden = mode !== 'history';

    el.overlay.classList.add('active');
  },

  hideResultOverlay() {
    if (this.el && this.el.overlay) this.el.overlay.classList.remove('active');
    this.overlayTarget = null;
    if (this.el && this.el.note) this.el.note.textContent = '';
  },

  // --- Overlay actions ------------------------------------------------------

  // The overlay may be showing a live result or a stored record, so these
  // resolve their PGN from whichever is on screen.
  overlayPgn() {
    if (this.overlayTarget && this.overlayTarget.mode === 'history') {
      return this.overlayTarget.entry.pgn || '';
    }
    return this.buildPgn();
  },

  overlayFileName() {
    if (this.overlayTarget && this.overlayTarget.mode === 'history') {
      const entry = this.overlayTarget.entry;
      return 'chess-game-' + entry.date + '-' + entry.time.replace(':', '') + '.pgn';
    }
    return this.pgnFileName();
  },

  saveFromOverlay() {
    this.writePgnFile(this.overlayPgn(), this.overlayFileName());
  },

  copyFromOverlay() {
    this.copyPgnText(this.overlayPgn());
  },

  deleteFromOverlay() {
    const target = this.overlayTarget;
    if (!target || target.mode !== 'history') return;
    this.history = this.history.filter(e => e.id !== target.entry.id);
    this.saveHistory();
    this.renderHistory();
    this.hideResultOverlay();
    this.setStatus('Removed ' + target.entry.date + ' ' + target.entry.time + ' from the history.');
  },

  setOverlayNote(text) {
    if (this.el && this.el.note) this.el.note.textContent = text || '';
  },

  // Elapsed *playing* time. Time spent paused is subtracted, because a game
  // left alone over lunch did not take lunch to play.
  elapsedMatchMs() {
    if (!this.matchStart) return 0;
    const end = this.matchEnd || Date.now();
    const paused = this.pausedTotalMs + (this.pauseStartedAt ? Date.now() - this.pauseStartedAt : 0);
    return Math.max(0, (end - this.matchStart) - paused);
  },

  matchDuration() {
    if (!this.matchStart) return '-';
    const totalSeconds = Math.round(this.elapsedMatchMs() / 1000);
    return Math.floor(totalSeconds / 60) + 'm ' + String(totalSeconds % 60).padStart(2, '0') + 's';
  }
};

// Renders the "n. white black" move rows shared by the on-board move log and
// the result overlay, so the two can never drift apart.
// The move log is a single scrolling ticker: the game is the board, so
// moves don't get their own block of vertical space. The container is the
// one to scroll; the wrapper keeps it a hairline.
function buildMoveRows(moveLog) {
  const parts = [];
  for (let i = 0; i < moveLog.length; i += 2) {
    const number = Math.floor(i / 2) + 1;
    const white = moveLog[i];
    const black = moveLog[i + 1] || '';
    parts.push('<span class="movelog-pair"><span class="movelog-num">' + number + '.</span>' +
               '<span class="movelog-san">' + white + '</span>' +
               (black ? '<span class="movelog-san">' + black + '</span>' : '') +
               '</span>');
  }
  return parts.join('');
}

// PGN movetext: move numbers paired up, wrapped at the 80-column limit the
// standard asks for, with the result on the end of the final line.
function buildPgnMovetext(moveLog, result) {
  const tokens = [];
  for (let i = 0; i < moveLog.length; i += 2) {
    tokens.push((Math.floor(i / 2) + 1) + '.');
    tokens.push(moveLog[i]);
    if (moveLog[i + 1]) tokens.push(moveLog[i + 1]);
  }

  const lines = [];
  let line = '';
  for (const token of tokens) {
    if (line && line.length + 1 + token.length > 80) {
      lines.push(line);
      line = token;
    } else {
      line += (line ? ' ' : '') + token;
    }
  }

  if (result && result !== '*') {
    if (line && line.length + 1 + result.length <= 80) line += ' ' + result;
    else { lines.push(line); line = result; }
  }
  if (line) lines.push(line);

  return lines.join('\n');
}

// A score from the engine's point of view. Mate scores are a distance in
// plies rather than centipawns, so they get their own rendering instead of
// showing up as a five digit pawn count.
function formatDuelScore(score) {
  if (Math.abs(score) > 10000) {
    const moves = Math.ceil((10000 - Math.abs(score)) / 2);
    return (score > 0 ? 'M' : '-M') + moves;
  }
  return (score > 0 ? '+' : '') + (score / 100).toFixed(2);
}
// --- Interactive Drawing / Doodling Logic (Solar, Fire) ---

function setupCanvas(canvasId) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;

  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;

  if (canvas.width !== rect.width * dpr || canvas.height !== rect.height * dpr) {
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = canvas.width;
    tempCanvas.height = canvas.height;
    const tempCtx = tempCanvas.getContext('2d');
    tempCtx.drawImage(canvas, 0, 0);

    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;

    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.drawImage(tempCanvas, 0, 0, rect.width, rect.height);
  }

  if (canvas._initialized) return;
  canvas._initialized = true;

  const ctx = canvas.getContext('2d');
  let isDrawing = false;
  let lastX = 0;
  let lastY = 0;

  function getCoords(e) {
    const box = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: clientX - box.left,
      y: clientY - box.top
    };
  }

  function startDraw(e) {
    isDrawing = true;
    const coords = getCoords(e);
    lastX = coords.x;
    lastY = coords.y;
    e.preventDefault();
  }

  function draw(e) {
    if (!isDrawing) return;
    const coords = getCoords(e);
    ctx.beginPath();
    ctx.strokeStyle = state.brushColors[canvasId] || '#ffffff';
    ctx.lineWidth = state.brushSizes[canvasId] || 5;
    ctx.moveTo(lastX, lastY);
    ctx.lineTo(coords.x, coords.y);
    ctx.stroke();
    lastX = coords.x;
    lastY = coords.y;
    e.preventDefault();
  }

  function stopDraw() {
    isDrawing = false;
  }

  canvas.addEventListener('mousedown', startDraw);
  canvas.addEventListener('mousemove', draw);
  window.addEventListener('mouseup', stopDraw);

  canvas.addEventListener('touchstart', startDraw, { passive: false });
  canvas.addEventListener('touchmove', draw, { passive: false });
  window.addEventListener('touchend', stopDraw);
}

function clearCanvas(canvasId) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  playTone(220, 'triangle', 0.15, 0.05);
}

function setupVirtualPet() {
  const avatar = document.getElementById('pet-avatar');
  const chatForm = document.getElementById('pet-chat-form');
  const messageInput = document.getElementById('pet-message');
  const chatLog = document.getElementById('pet-chat-log');
  const apiKeyInput = document.getElementById('pet-api-key');
  const status = document.getElementById('pet-connection-status');
  const mood = document.getElementById('pet-mood');
  const affectionDisplay = document.getElementById('pet-affection');
  const pendingReplies = new Map();
  const conversation = [];

  /* The chat can be lifted into a big block via the chevron arrow at the
     top of the conversation panel; the rest of the page stays half size. */
  const chatToggle = document.getElementById('pet-chat-toggle');
  const conversationSection = document.getElementById('pet-conversation');
  if (chatToggle && conversationSection) {
    chatToggle.addEventListener('click', () => {
      const world = document.querySelector('.pet-world');
      const open = conversationSection.classList.toggle('is-open');
      if (world) world.classList.toggle('is-chat-expanded', open);
      chatToggle.setAttribute('aria-pressed', open ? 'true' : 'false');
    });
  }

  /* Settings live on their own page, reached from the gear in the header. */
  const settingsOpen = document.getElementById('pet-settings-open');
  if (settingsOpen) {
    settingsOpen.addEventListener('click', () => switchPage('pet-settings'));
  }
  const settingsBack = document.getElementById('pet-settings-back');
  if (settingsBack) {
    settingsBack.addEventListener('click', () => switchPage('pet'));
  }
  const nativeBridge = window.AndroidBridge;
  let apiKey = '';
  let hasSavedApiKey = Boolean(nativeBridge && typeof nativeBridge.hasPetApiKey === 'function' && nativeBridge.hasPetApiKey());
  // The user's account works fine with this one.
  const model = 'openai/gpt-4o-mini';
  const clampNeed = value => Math.max(0, Math.min(100, Number(value) || 0));

  // The pet page's own i18n table. English by default; Urdu selectable in
  // Voice and AI settings.
  const petLanguage = () => {
    try { return localStorage.getItem('pet_language') === 'ur' ? 'ur' : 'en'; }
    catch (e) { return 'en'; }
  };

  const PET_TEXT = {
    en: {
      moodHappy: 'Happy and energetic',
      moodTired: 'A little tired',
      moodHungry: 'I am hungry',
      moodPlayful: 'Let us play!',
      feed: 'Feed',
      energy: 'Energy',
      joy: 'Joy',
      play: 'Play',
      rest: 'Rest',
      askPlaceholder: 'Ask your pet something...',
      greeting: 'Hi! Pet me or ask me anything.',
      level: n => `Friendship · Level ${n}`,
      settingsTitle: 'Voice and AI settings',
      settingsKicker: 'Your companion',
      settingsHeading: 'Settings',
      memoriesTitle: 'Things I remember',
      memoriesHelp: 'Anything saved here is given to your pet in every chat. You can also just say "remember this" in a message.',
      memoryPlaceholder: 'Something to remember...',
      memoryAdd: 'Add',
      memoriesEmpty: 'Nothing saved yet.',
      memoryEdit: 'Edit',
      memorySave: 'Save',
      memoryCancel: 'Cancel',
      memoryDelete: 'Delete',
      memoryNote: 'Saved to memories',
      backToGames: 'Back to the games',
      apiKeyLabel: 'OpenRouter API key',
      petLanguage: 'Pet language',
      saveKey: 'Save key securely',
      forgetKey: 'Forget saved key',
      statusAndroid: 'On Android, saved API keys are encrypted on this device.',
      playReply: 'Yay! Zoomies time! Playing with you is the best!',
      moodChat: 'Nice to hear from you!',
    },
    ur: {
      moodHappy: 'خوش اور پُرجوش',
      moodTired: 'تھوڑا تھک گیا ہوں',
      moodHungry: 'مجھے بھوک لگی ہے',
      moodPlayful: 'آپ کے ساتھ کھیلنا ہے',
      feed: 'پیٹ',
      energy: 'توانائی',
      joy: 'خوشی',
      play: 'کھیل',
      rest: 'آرام',
      askPlaceholder: 'اپنے پالتو سے کچھ پوچھیں...',
      greeting: 'سلام! مجھے پیار کریں یا کوئی سوال پوچھیں۔',
      level: n => `دوستی · سطح ${n}`,
      settingsTitle: 'آواز اور اے آئی سیٹنگز',
      settingsKicker: 'آپ کا ساتھی',
      settingsHeading: 'سیٹنگز',
      memoriesTitle: 'وہ باتیں جو مجھے یاد ہیں',
      memoriesHelp: 'یہاں محفوظ کی گئی باتیں ہر بات چیت میں آپ کے پالتو کو بتائی جاتی ہیں۔ آپ چیٹ میں "یاد رکھنا" بھی لکھ سکتے ہیں۔',
      memoryPlaceholder: 'یاد رکھنے کے لیے کچھ لکھیں...',
      memoryAdd: 'شامل کریں',
      memoriesEmpty: 'ابھی کچھ محفوظ نہیں ہے۔',
      memoryEdit: 'تبدیل کریں',
      memorySave: 'محفوظ کریں',
      memoryCancel: 'منسوخ',
      memoryDelete: 'حذف کریں',
      memoryNote: 'یادوں میں محفوظ کر لیا',
      backToGames: 'کھیلوں پر واپس',
      apiKeyLabel: 'OpenRouter API کلید',
      petLanguage: 'پالتو کی زبان',
      saveKey: 'کلید محفوظ کریں',
      forgetKey: 'محفوظ کلید بھول جائیں',
      statusAndroid: 'Android پر محفوظ کیز اس آلے پر خفیہ رہتی ہیں۔',
      playReply: 'واہ! زومیز کا وقت! آپ کے ساتھ کھیلنا مزے کا ہے!',
      moodChat: 'آپ سے بات کر کے خوشی ہوئی',
    },
  };

  const petText = () => PET_TEXT[petLanguage()];

  /* ---- Saved memories --------------------------------------------------
     Small facts the player asked the pet to keep: a birthday, a favourite
     colour, a friend's name. They are plain text, stored on this device,
     listed in Settings where they can be edited or deleted, and handed to
     the model with every request. */
  const MEMORY_KEY = 'pet_memories_v1';
  let memories = [];
  try {
    const storedMemories = JSON.parse(localStorage.getItem(MEMORY_KEY) || '[]');
    if (Array.isArray(storedMemories)) {
      memories = storedMemories
        .filter(item => item && typeof item.text === 'string' && item.text.trim())
        .map(item => ({
          id: String(item.id || `m-${Math.random().toString(36).slice(2, 10)}`),
          text: item.text.replace(/\s+/g, ' ').trim().slice(0, 280),
          createdAt: Number(item.createdAt) || Date.now()
        }));
    }
  } catch (error) {
    memories = [];
  }

  function persistMemories() {
    try { localStorage.setItem(MEMORY_KEY, JSON.stringify(memories)); } catch (error) { /* private mode */ }
  }

  function addMemory(text) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 280);
    if (!clean) return null;
    const existing = memories.find(item => item.text.toLowerCase() === clean.toLowerCase());
    if (existing) return existing;
    const entry = {
      id: `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      text: clean,
      createdAt: Date.now()
    };
    memories.push(entry);
    persistMemories();
    renderMemories();
    return entry;
  }

  function updateMemory(id, text) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 280);
    const memory = memories.find(item => item.id === id);
    if (!memory) return;
    if (!clean) {
      deleteMemory(id);
      return;
    }
    memory.text = clean;
    persistMemories();
    renderMemories();
  }

  function deleteMemory(id) {
    memories = memories.filter(item => item.id !== id);
    persistMemories();
    renderMemories();
  }

  /* Recognises the two ways a player asks the pet to remember something:
     an English command at the start of the sentence ("remember my birthday
     is 5 May", "please remember that I like blue"), and the Urdu command at
     the end ("میری سالگرہ 5 مئی ہے، یاد رکھنا" or "mera birthday 5 may hai
     yaad rakhna"). Returns the fact itself, or an empty string. */
  function extractMemory(raw) {
    const text = String(raw || '').trim();
    if (!text) return '';
    let match = text.match(/^(?:please\s+)?remember(?:\s+(?:this|that|it))?\s*[:,]?\s+([\s\S]+)$/i);
    if (match && match[1].trim()) return match[1].trim();
    const urduCommand = /(?:یاد\s*رکھنا|یاد\s*رکھو|یاد\s*رکھیں|یاد\s*رکھ)[\s:،,!.۔]*$/;
    if (urduCommand.test(text)) {
      const body = text.replace(urduCommand, '').replace(/[\s،,:]+$/, '').trim();
      if (body) return body;
    }
    match = text.match(/^(.*?)[,،]?\s*(?:please\s+)?yaad\s*(?:rakhna|rakho|rakhein|rakh)\s*[.!]?$/i);
    if (match && match[1].trim()) return match[1].trim();
    return '';
  }

  function appendMemoryNote(text) {
    const note = document.createElement('p');
    note.className = 'pet-memory-note';
    note.textContent = `${petText().memoryNote}: ${text}`;
    note.lang = /[\u0600-\u06FF]/.test(note.textContent) ? 'ur' : 'en';
    chatLog.appendChild(note);
    chatLog.scrollTop = chatLog.scrollHeight;
  }

  /* The saved list on the settings page. Rows are rebuilt on every change so
     editing, deleting and switching language all end in the same state. */
  function renderMemories() {
    const list = document.getElementById('pet-memory-list');
    const empty = document.getElementById('pet-memory-empty');
    if (!list) return;
    const T = petText();
    list.innerHTML = '';

    memories.forEach(memory => {
      const row = document.createElement('li');
      row.className = 'pet-memory-item';
      row.dataset.id = memory.id;
      row.lang = /[\u0600-\u06FF]/.test(memory.text) ? 'ur' : 'en';

      const text = document.createElement('p');
      text.className = 'pet-memory-text';
      text.textContent = memory.text;

      const actions = document.createElement('div');
      actions.className = 'pet-memory-actions';

      const edit = document.createElement('button');
      edit.type = 'button';
      edit.textContent = '✏️';
      edit.title = T.memoryEdit;
      edit.setAttribute('aria-label', T.memoryEdit);
      edit.addEventListener('click', () => startMemoryEdit(row, memory));

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = '🗑️';
      remove.title = T.memoryDelete;
      remove.setAttribute('aria-label', T.memoryDelete);
      remove.addEventListener('click', () => deleteMemory(memory.id));

      actions.append(edit, remove);
      row.append(text, actions);
      list.appendChild(row);
    });

    if (empty) empty.hidden = memories.length > 0;
  }

  function startMemoryEdit(row, memory) {
    const T = petText();
    row.innerHTML = '';

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'pet-memory-edit-input';
    input.maxLength = 280;
    input.value = memory.text;
    input.setAttribute('aria-label', T.memoryEdit);

    const actions = document.createElement('div');
    actions.className = 'pet-memory-actions';

    const save = document.createElement('button');
    save.type = 'button';
    save.textContent = '✓';
    save.title = T.memorySave;
    save.setAttribute('aria-label', T.memorySave);

    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.textContent = '✕';
    cancel.title = T.memoryCancel;
    cancel.setAttribute('aria-label', T.memoryCancel);

    const commit = () => updateMemory(memory.id, input.value);
    save.addEventListener('click', commit);
    cancel.addEventListener('click', () => renderMemories());
    input.addEventListener('keydown', event => {
      if (event.key === 'Enter') {
        event.preventDefault();
        commit();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        renderMemories();
      }
    });

    actions.append(save, cancel);
    row.append(input, actions);
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }

  const memoryForm = document.getElementById('pet-memory-form');
  const memoryInput = document.getElementById('pet-memory-input');
  if (memoryForm && memoryInput) {
    memoryForm.addEventListener('submit', event => {
      event.preventDefault();
      const saved = addMemory(memoryInput.value);
      if (!saved) return;
      memoryInput.value = '';
      memoryInput.blur();
    });
  }

  let petCare = {
    fullness: 72,
    energy: 78,
    joy: 68,
    bond: Math.max(0, Number(localStorage.getItem('pet_affection') || 0))
  };
  let tapChain = 0;
  let lastPetTap = 0;
  let lastTouchSpeech = 0;
  let animationTimeout = 0;

  try {
    const savedCare = JSON.parse(localStorage.getItem('pet_care_state') || 'null');
    if (savedCare) {
      petCare.fullness = clampNeed(savedCare.fullness);
      petCare.energy = clampNeed(savedCare.energy);
      petCare.joy = clampNeed(savedCare.joy);
      petCare.bond = Math.max(petCare.bond, Math.floor(Number(savedCare.bond) || 0));
    }
  } catch (error) {}
  document.getElementById('pet-forget-key').hidden = !hasSavedApiKey;
  if (hasSavedApiKey) status.textContent = 'A saved key is ready. It is encrypted on this device.';

  function savePetCare() {
    localStorage.setItem('pet_care_state', JSON.stringify(petCare));
    localStorage.setItem('pet_affection', petCare.bond.toString());
  }

  function renderPetCare() {
    document.getElementById('pet-fullness').value = petCare.fullness;
    document.getElementById('pet-energy').value = petCare.energy;
    document.getElementById('pet-joy').value = petCare.joy;
    affectionDisplay.textContent = petCare.bond.toString();

    const level = Math.floor(petCare.bond / 10) + 1;
    const levelProgress = petCare.bond % 10;
    document.getElementById('pet-level').textContent = petText().level(level);
    document.getElementById('pet-bond-meter').value = levelProgress;
    document.getElementById('pet-bond-next').textContent = `${levelProgress}/10`;

    const T = petText();
    if (petCare.energy < 22) mood.textContent = T.moodTired;
    else if (petCare.fullness < 22) mood.textContent = T.moodHungry;
    else if (petCare.joy < 28) mood.textContent = T.moodPlayful;
    else mood.textContent = T.moodHappy;
  }

  /* Touch-dog: five reactions, each bound to its own region in the SVG.
     `bark` = head/face, `giggle` = torso, `boop` = nose, `flap` = ears, `wag` = tail.

     The same five reactions now run on the 3D model. The Blender build
     names its rig nodes after the SVG's groups (gz:hz, gz:torso, gz:nose,
     gz:earL/earR, gz:tail) and places every pivot on the SVG's own
     transform-origin, so one table drives both renderers and each
     reaction lands on the same part of the pet it always did. */
  const DOG_REACTIONS = {
    bark:   { text: 'WOOF!',   ms: 1000 },
    giggle: { text: 'hehehe!', ms: 1100 },
    boop:   { text: 'ACHOO!',  ms: 1700 },
    flap:   { text: 'brrrr!',  ms: 1200 },
    wag:    { text: 'yay!',    ms: 1600 }
  };
  const DOG_ZONES = [
    ['hz', 'bark'], ['torso', 'giggle'], ['noseG', 'boop'],
    ['earL', 'flap'], ['earR', 'flap'], ['tail', 'wag']
  ];
  const dogSvg = document.getElementById('touch-dog-svg');
  const dogBubbleText = dogSvg ? dogSvg.querySelector('#bubbleText') : null;
  let dogReactionTimer = 0;

  /* ---- 3D stage -------------------------------------------------- */
  const petWorld = document.querySelector('.pet-world');
  const petCanvas = document.getElementById('pet-canvas');
  const petBubble = document.getElementById('pet-bubble');
  const petBubbleText = document.getElementById('pet-bubble-text');
  let petStage = null;
  let petBubbleTimer = 0;
  let petHintTimer = 0;

  function showPetHint() {
    if (!petWorld) return;
    let hint = petWorld.querySelector('.pet-hint');
    if (!hint) {
      hint = document.createElement('div');
      hint.className = 'pet-hint';
      hint.setAttribute('aria-hidden', 'true');
      hint.textContent = '← drag to turn the pet →';
      const wrap = petWorld.querySelector('.pet-image-wrap');
      if (wrap) wrap.appendChild(hint);
    }
    window.requestAnimationFrame(() => hint.classList.add('is-shown'));
    window.clearTimeout(petHintTimer);
    petHintTimer = window.setTimeout(() => hint.classList.remove('is-shown'), 4200);
  }

  function showPetReaction(text, ms = 1600) {
    if (dogBubbleText) dogBubbleText.textContent = text;
    if (!petBubble) return;
    if (petBubbleText) petBubbleText.textContent = text;
    petBubble.hidden = false;
    petBubble.classList.remove('is-shown');
    // restart the pop animation
    void petBubble.offsetWidth;
    petBubble.classList.add('is-shown');
    window.clearTimeout(petBubbleTimer);
    petBubbleTimer = window.setTimeout(() => {
      petBubble.classList.remove('is-shown');
    }, Math.max(400, ms));
  }

  function reactToDog(name) {
    const reaction = DOG_REACTIONS[name];
    if (!reaction) return;
    showPetReaction(reaction.text, reaction.ms);
    if (dogSvg) {
      dogSvg.setAttribute('class', '');
      void dogSvg.getBoundingClientRect();
      dogSvg.setAttribute('class', 'r ' + name);
    }
    if (petStage && petStage.ready) petStage.react(name);
    window.clearTimeout(dogReactionTimer);
    dogReactionTimer = window.setTimeout(() => {
      if (dogSvg) dogSvg.setAttribute('class', '');
    }, reaction.ms);
  }

  let pet3dUnavailable = false;
  let pet3dHintShown = false;
  let pet3dWanted = false;
  let pet3dScriptPromise = null;

  /* pet3d/pet3d.js is ~550 KB of minified three.js plus the pet stage.
   *
   * It used to be a plain <script> in index.html, so every launch paid to
   * download, parse and compile it before the launcher could settle - even
   * for players who only ever opened Flappy Bird. It is now injected the
   * first time the pet page is opened. The promise is cached so repeated
   * visits and a tap that races the warm-up share one request.
   */
  function loadPet3DScript() {
    if (window.PetStage) return Promise.resolve(true);
    if (pet3dScriptPromise) return pet3dScriptPromise;
    pet3dScriptPromise = new Promise((resolve) => {
      const script = document.createElement('script');
      script.src = 'pet3d/pet3d.js';
      script.async = true;
      script.onload = () => resolve(!!window.PetStage);
      script.onerror = () => resolve(false);
      document.head.appendChild(script);
    });
    return pet3dScriptPromise;
  }

  function initPet3D() {
    if (pet3dUnavailable || petStage) return;
    if (!petCanvas || !petWorld) {
      pet3dUnavailable = true;
      return;
    }

    /* Hide the flat dog the moment 3D is requested, not when the runtime
       finishes loading. The script is ~550 KB and the model ~1 MB, so the old
       order showed the SVG dog first and then swapped it for the model. The
       loading class stays until the model is ready, and is removed on every
       failure path so a device without WebGL still gets the SVG dog. */
    petWorld.classList.add('pet-3d-loading');

    /* The runtime may still be in flight. Initialise as soon as it arrives,
       but only if the player still wants the stage. */
    if (!window.PetStage) {
      loadPet3DScript().then((loaded) => {
        if (!loaded) {
          pet3dUnavailable = true;
          petWorld.classList.remove('pet-3d-loading');
          return;
        }
        if (pet3dWanted) initPet3D();
      });
      return;
    }

    try {
      /* The 3D dog cannot be allowed to strand the player on a spinner when
       * the model stalls or WebGL dies silently mid-load. If the stage is
       * not ready eight seconds after creation, fall back to the SVG dog. */
      let loadWatchdog = null;
      const armWatchdog = () => {
        if (loadWatchdog) clearTimeout(loadWatchdog);
        loadWatchdog = setTimeout(() => {
          if (petStage && petStage.ready) return;
          pet3dUnavailable = true;
          petStage = null;
          petWorld.classList.remove('pet-3d-loading', 'pet-3d-active');
          petCanvas.classList.remove('is-live');
        }, 8000);
      };
      armWatchdog();

      const stage = new window.PetStage(petCanvas, {
        onReady: () => {
          if (loadWatchdog) clearTimeout(loadWatchdog);
          petWorld.classList.add('pet-3d-active');
          petWorld.classList.remove('pet-3d-loading');
          petCanvas.classList.add('is-live');
          showPetHintOnce();
        },
        onFailure: (err) => {
          if (loadWatchdog) clearTimeout(loadWatchdog);
          console.error('[pet3d] stage failed:', err && (err.message || err), err && err.target ? err.target.src : '');
          pet3dUnavailable = true;
          petStage = null;
          petWorld.classList.remove('pet-3d-loading', 'pet-3d-active');
          petCanvas.classList.remove('is-live');
        },
        onTap: (zone, relativeX) => handlePetTap(zone, relativeX)
      });
      if (stage.failed) {
        stage.destroy();
        pet3dUnavailable = true;
        petWorld.classList.remove('pet-3d-loading');
        return;
      }
      petStage = stage;
      stage.load('models/virtual_pet.glb');
      /* The page may have been left while the script was loading. Start the
         render loop only if the pet page is the one on screen now. */
      stage.setActive(state.currentPage === 'pet');
    } catch (error) {
      petStage = null;
      pet3dUnavailable = true;
      petWorld.classList.remove('pet-3d-loading', 'pet-3d-active');
      petCanvas.classList.remove('is-live');
    }
  }

  function showPetHintOnce() {
    if (pet3dHintShown) return;
    pet3dHintShown = true;
    showPetHint();
  }

  /* switchPage() lives outside this setup function, so expose the two hooks
     it needs. The 3D runtime is only fetched and built when the pet page is
     actually opened, and rendering pauses again when it is left. */
  window.ensurePet3D = () => {
    pet3dWanted = true;
    initPet3D();
  };
  window.setPet3DActive = (active) => {
    if (active) pet3dWanted = true;
    if (!petStage) return;
    petStage.setActive(active);
    if (active && petStage.ready) showPetHintOnce();
  };

  DOG_ZONES.forEach(([id, reaction]) => {
    const zone = dogSvg ? dogSvg.querySelector('#' + id) : null;
    if (!zone) return;
    zone.addEventListener('pointerdown', (event) => {
      event.stopPropagation();
      reactToDog(reaction);
    });
  });

  function animatePet(action) {
    const world = document.querySelector('.pet-world');
    world.classList.remove('pet-reacting', 'pet-playing', 'pet-feeding', 'pet-napping');
    avatar.classList.remove('pet-reacting');
    void world.offsetWidth;
    if (action === 'pet') avatar.classList.add('pet-reacting');
    const worldClass = { play: 'pet-playing', feeding: 'pet-feeding', napping: 'pet-napping' }[action];
    if (worldClass) world.classList.add(worldClass);
    const duration = action === 'play' ? 1100 : 750;
    window.clearTimeout(animationTimeout);
    animationTimeout = window.setTimeout(() => {
      avatar.classList.remove('pet-reacting');
      if (worldClass) world.classList.remove(worldClass);
    }, duration);
  }

  renderPetCare();

  function appendMessage(text, role, id) {
    const message = document.createElement('div');
    message.className = `pet-message pet-message-${role}`;
    message.lang = /[\u0600-\u06FF]/.test(text) ? 'ur' : 'en';
    message.dir = message.lang === 'ur' ? 'rtl' : 'ltr';
    message.dataset.role = role;
    if (id) message.dataset.requestId = id;

    const body = document.createElement('div');
    body.className = 'pet-message-text';
    body.textContent = text;
    message.appendChild(body);

    // Every concrete message (not the "Thinking..." placeholder) gets a
    // copy button so the player can share what the dog said or asked.
    if (role === 'user' || role === 'bot') {
      const copy = document.createElement('button');
      copy.type = 'button';
      copy.className = 'pet-message-copy';
      copy.dataset.copyText = text;
      copy.setAttribute('aria-label', 'Copy message');
      copy.title = 'Copy';
      copy.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>';
      message.appendChild(copy);
    }

    chatLog.appendChild(message);
    chatLog.scrollTop = chatLog.scrollHeight;
    return message;
  }

  chatLog.addEventListener('click', (event) => {
    const btn = event.target.closest('.pet-message-copy');
    if (!btn) return;
    const text = btn.dataset.copyText || '';
    const icon = btn.innerHTML;
    const done = () => {
      btn.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M20 6 9 17l-5-5"/></svg>';
      btn.classList.add('is-copied');
      setTimeout(() => {
        btn.innerHTML = icon;
        btn.classList.remove('is-copied');
      }, 1400);
    };
    const fallbackCopy = () => {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(done, done);
          return;
        }
      } catch (_) { /* fall through */ }
      // Last resort: selection + execCommand (works in older WebViews)
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try { document.execCommand('copy'); } catch (_) { /* nothing else */ }
      textarea.remove();
      done();
    };
    try {
      if (window.AndroidBridge && typeof window.AndroidBridge.copyToClipboard === 'function') {
        if (window.AndroidBridge.copyToClipboard(text)) { done(); return; }
      }
    } catch (_) { /* fall back */ }
    fallbackCopy();
  });

  function speak(text) {
    if (window.AndroidBridge && typeof window.AndroidBridge.speak === 'function') {
      window.AndroidBridge.speak(text);
    } else if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'en-US';
      window.speechSynthesis.speak(utterance);
    }
  }

  /* Resolve which SVG region a click landed on. Uses the event target when a
     shape was hit, otherwise falls back to viewBox-space bounds so taps on
     empty space still map to a sensible region. */
  function resolveTouchZone(target, clientX, clientY) {
    const node = target instanceof Element ? target.closest('[id]') : null;
    if (node && node.id) {
      if (node.closest('#earL, #earR')) return 'flap';
      if (node.closest('#hz')) return 'bark';
      if (node.closest('#noseG')) return 'boop';
      if (node.closest('#tail')) return 'wag';
      if (node.closest('#torso')) return 'giggle';
    }
    const rect = avatar.getBoundingClientRect();
    if (!rect.width || !rect.height) return 'bark';
    const x = ((clientX - rect.left) / rect.width) * 400;
    const y = ((clientY - rect.top) / rect.height) * 600;
    if (y >= 330 && x >= 250) return 'wag';
    if (y < 270 && Math.abs(x - 200) < 36) return 'boop';
    if (y < 264 && (x < 150 || x > 250)) return 'flap';
    return y < 306 ? 'bark' : 'giggle';
  }

  /* One tap pipeline, shared by the flat artwork and the 3D model.
     `zone` is the part of the pet that was touched; `relativeX` is where
     across the pet it happened, which picks the pitch of the reply. */
  function handlePetTap(zone, relativeX) {
    const now = Date.now();
    tapChain = now - lastPetTap < 950 ? tapChain + 1 : 1;
    lastPetTap = now;

    let reply;

    if (tapChain >= 3) {
      tapChain = 0;
      petCare.joy = clampNeed(petCare.joy + 16);
      petCare.energy = clampNeed(petCare.energy - 7);
      petCare.fullness = clampNeed(petCare.fullness - 3);
      petCare.bond += 2;
      reply = petText().playReply;
      animatePet('play');
      showPetReaction('ZOOMIES TIME! PLAY!');
    } else {
      petCare.joy = clampNeed(petCare.joy + 8);
      petCare.energy = clampNeed(petCare.energy - 1);
      petCare.bond++;
      const touchReplies = {
        bark: 'WOOF! WOOF!',
        giggle: 'hehehe! Haaa!',
        boop: 'ACHOO! SNIFF!',
        flap: 'FLAP FLAP!',
        wag: 'WAG WAG! TAIL!',
      };
      reply = touchReplies[zone] || touchReplies.bark;
      animatePet('pet');
      reactToDog(zone);
    }

    renderPetCare();
    savePetCare();
    playBarkSound();
    playTone(tapChain === 0 ? 740 : 520 + Math.round(relativeX * 120), 'sine', 0.14, 0.07);
    appendMessage(reply, 'bot');
    if (tapChain === 0 || now - lastTouchSpeech > 1400) {
      speak(reply);
      lastTouchSpeech = now;
    }
  }

  avatar.addEventListener('click', (event) => {
    // The 3D canvas owns its own taps: it raycasts the model to work out
    // which part was touched, and it swallows drags so a spin of the pet
    // does not also count as a pet.
    if (petCanvas && event.target === petCanvas) return;

    const bounds = avatar.getBoundingClientRect();
    const relativeX = (event.clientX - bounds.left) / bounds.width;
    const zone = resolveTouchZone(event.target, event.clientX, event.clientY);
    handlePetTap(zone, relativeX);
  });

  document.querySelectorAll('[data-pet-action]').forEach(button => {
    button.addEventListener('click', () => {
      const action = button.dataset.petAction;
      let reply;

      if (action === 'feed') {
        if (petCare.fullness >= 94) {
          reply = 'YUM! Tummy full! No more!';
          showPetReaction('FULL!');
          animatePet('pet');
        } else {
          petCare.fullness = clampNeed(petCare.fullness + 26);
          petCare.joy = clampNeed(petCare.joy + 5);
          petCare.bond++;
          reply = 'WOOF! Yummy snack! Thank you!';
          showPetReaction('NOM NOM!');
          animatePet('feeding');
        }
      } else if (action === 'play') {
        if (petCare.energy < 20) {
          reply = 'I want to play, but rest first?';
          showPetReaction('REST?');
          animatePet('pet');
        } else {
          petCare.energy = clampNeed(petCare.energy - 15);
          petCare.fullness = clampNeed(petCare.fullness - 5);
          petCare.joy = clampNeed(petCare.joy + 23);
          petCare.bond += 2;
          reply = 'FETCH! Throw ball, play again!';
          showPetReaction('BALL!');
          animatePet('play');
        }
      } else {
        if (petCare.energy >= 96) {
          reply = 'I am ready! Ready to play!';
          showPetReaction('ENERGY!');
          animatePet('pet');
        } else {
          petCare.energy = clampNeed(petCare.energy + 32);
          petCare.joy = clampNeed(petCare.joy + 3);
          petCare.bond++;
          reply = 'Sweet nap coming... zzz';
          showPetReaction('NAP!');
          animatePet('napping');
        }
      }

      renderPetCare();
      savePetCare();
      appendMessage(reply, 'bot');
      speak(reply);
    });
  });

  document.getElementById('pet-connect').addEventListener('click', () => {
    const enteredKey = apiKeyInput.value.trim();
    if (!enteredKey) {
      status.textContent = 'Enter your OpenRouter API key first.';
      apiKeyInput.focus();
      return;
    }
    apiKeyInput.value = '';
    if (nativeBridge && typeof nativeBridge.savePetApiKey === 'function') {
      if (!nativeBridge.savePetApiKey(enteredKey)) {
        status.textContent = 'Could not encrypt and save the key on this device.';
        return;
      }
      apiKey = '';
      hasSavedApiKey = true;
      document.getElementById('pet-forget-key').hidden = false;
      status.textContent = 'Key saved encrypted on this device. You can chat after restarting the app.';
    } else {
      apiKey = enteredKey;
      status.textContent = 'Key ready for this browser session. It is not saved.';
    }
  });

  document.getElementById('pet-forget-key').addEventListener('click', () => {
    const removed = nativeBridge && typeof nativeBridge.removePetApiKey === 'function'
      ? nativeBridge.removePetApiKey()
      : true;
    if (!removed) {
      status.textContent = 'Could not remove the saved key.';
      return;
    }
    apiKey = '';
    hasSavedApiKey = false;
    document.getElementById('pet-forget-key').hidden = true;
    status.textContent = 'Saved key removed from this device.';
  });

  // Companion rename
  const petNameEl = document.getElementById('pet-name');
  if (petNameEl) {
    const savedName = localStorage.getItem('pet_companion_name');
    if (savedName) petNameEl.value = savedName;
    petNameEl.addEventListener('blur', () => {
      localStorage.setItem('pet_companion_name', petNameEl.value.trim() || 'Doggo');
      const name = petNameEl.value.trim() || 'Doggo';
      const landingName = document.getElementById('landing-pet-name');
      if (landingName) landingName.textContent = name;
    });
    // Enter finishes the edit, like tapping away.
    petNameEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        petNameEl.blur();
      }
    });
  }

  // Pet language. English by default, Urdu selectable — the choice is
  // mirrored to the native side for text-to-speech and the speech recogniser.
  const languageSelect = document.getElementById('pet-language');
  if (languageSelect) {
    const applyLanguage = (lang, notify) => {
      languageSelect.value = lang;
      try { localStorage.setItem('pet_language', lang); } catch (e) { /* private mode */ }
      if (notify && window.AndroidBridge && typeof window.AndroidBridge.setPetLanguage === 'function') {
        window.AndroidBridge.setPetLanguage(lang);
      }
      applyPetLanguage();
    };
    languageSelect.addEventListener('change', () => {
      applyLanguage(languageSelect.value === 'ur' ? 'ur' : 'en', true);
    });
  }


  // Swap every string in the pet page to the chosen language.
  function applyPetLanguage() {
    const lang = petLanguage();
    const T = PET_TEXT[lang];
    document.querySelectorAll('[data-i18n]').forEach(el => {
      const value = T[el.dataset.i18n];
      if (typeof value === 'string') {
        el.textContent = value;
        el.setAttribute('lang', lang);
      }
    });
    document.querySelectorAll('[data-i18n-ph]').forEach(el => {
      const value = T[el.dataset.i18nPh];
      if (typeof value === 'string') {
        el.setAttribute('placeholder', value);
        el.setAttribute('lang', lang);
      }
    });
    renderMemories();
    renderPetCare();
  }

  // Initial language for the native side (for voice and TTS) and the page.
  if (languageSelect) {
    if (window.AndroidBridge && typeof window.AndroidBridge.setPetLanguage === 'function') {
      window.AndroidBridge.setPetLanguage(petLanguage());
    }
    languageSelect.value = petLanguage();
    applyPetLanguage();
  }

  // Load saved pet name into landing card and bar title on init
  applySavedPetName();

  function receiveReply(requestId, text, isError) {
    const pendingMessage = pendingReplies.get(requestId);
    if (!pendingMessage) return;

    pendingMessage.remove();
    pendingReplies.delete(requestId);
    document.getElementById('pet-send').disabled = pendingReplies.size > 0;

    if (isError) {
      mood.textContent = 'Having trouble connecting';
      status.textContent = text;
      appendMessage(text, 'bot');
      return;
    }

    let reply = (text || '').trim();
    if (!reply || reply.toLowerCase() === 'null' || reply.toLowerCase() === 'undefined') {
      reply = 'I am here with you. What else would you like to know?';
    }
    mood.textContent = petText().moodChat;
    conversation.push({ role: 'assistant', content: reply });
    appendMessage(reply, 'bot');
    speak(reply);
  }

  window.onPetReply = receiveReply;
  window.onPetSpeechResult = (text) => {
    if (!text) {
      status.textContent = 'I did not catch that. Try again or type your question.';
      return;
    }
    messageInput.value = text;
    chatForm.requestSubmit();
  };

  chatForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const question = messageInput.value.trim();
    if (!question) return;

    const userMessage = { role: 'user', content: question };
    conversation.push(userMessage);
    appendMessage(question, 'user');
    messageInput.value = '';

    /* "remember this" / "yaad rakhna" saves the fact before the request goes
       out, so it is part of the system prompt for the very next answer. */
    const memoryText = extractMemory(question);
    if (memoryText) {
      const saved = addMemory(memoryText);
      if (saved) appendMemoryNote(saved.text);
    }

    if (!apiKey && !hasSavedApiKey) {
      status.textContent = 'Add your OpenRouter API key to start a conversation.';
      switchPage('pet-settings');
      setTimeout(() => apiKeyInput.focus(), 200);
      return;
    }

    mood.textContent = 'Thinking about it';

    askPet(question);
  });

  // Builds the request, shows the "thinking" placeholder and fires it at
  // OpenRouter. Split out so the error path in receiveReply can retry with
  // a different model without duplicating the plumbing.
  async function askPet(question) {
    const requestId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const thinking = appendMessage('Thinking...', 'thinking', requestId);
    pendingReplies.set(requestId, thinking);
    document.getElementById('pet-send').disabled = true;

    const PET_PROMPTS = {
      en: 'You are a friendly, playful virtual pet dog in a mobile game. Speak simply and warmly. If the player asks you to write a story, write a full story — never give a one-line reply. If the player writes in Urdu, reply in Urdu.',
      ur: 'آپ ایک موبائل گیم کے دوستانہ اور شوخ ورچوئل پالتو کتے ہیں۔ سادہ اور پُرجوش انداز میں بات کریں۔ اگر کھلاڑی کہانی مانگے تو پوری کہانی لکھیں۔ اگر کھلاڑی اردو میں لکھے تو اردو میں جواب دیں۔'
    };

    /* Facts the player saved. They ride along with every request, and the
       model is told not to invent any. */
    const memoryBlock = memories.length
      ? `\n\nThings your player asked you to remember:\n${memories.map(item => `- ${item.text}`).join('\n')}\nUse them naturally when they matter. Do not invent memories beyond this list. If the player asks you to remember something, confirm it in one short sentence.`
      : '';

    const messages = [
      {
        role: 'system',
        content: PET_PROMPTS[petLanguage()] + memoryBlock
      },
      ...conversation.slice(-12)
    ];

    try {
      if (window.AndroidBridge && typeof window.AndroidBridge.askPet === 'function') {
        window.AndroidBridge.askPet(requestId, model, JSON.stringify(messages));
      } else {
        const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ model, messages, max_tokens: 1500 })
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error?.message || 'OpenRouter could not answer. Check your key and model.');
        receiveReply(requestId, data.choices?.[0]?.message?.content || '', false);
      }
    } catch (error) {
      receiveReply(requestId, error.message || 'Could not connect to OpenRouter.', true);
    }
  }

  document.getElementById('pet-voice').addEventListener('click', () => {
    if (window.AndroidBridge && typeof window.AndroidBridge.listenForPet === 'function') {
      status.textContent = 'Listening...';
      window.AndroidBridge.listenForPet();
      return;
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      status.textContent = 'Voice input is not available here. Type your question instead.';
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = 'en-US';
    recognition.onresult = event => window.onPetSpeechResult(event.results[0][0].transcript);
    recognition.onerror = () => {
      status.textContent = 'Voice input failed. Try again or type your question.';
    };
    recognition.start();
  });
}

// --- App Initialization & Event Wiring ---

document.addEventListener('DOMContentLoaded', () => {
  /* The launcher is wired before any game is built.
   *
   * The card wiring used to run after three full game initialisations, and a
   * throw in any one of them aborted the rest of this handler - so a broken
   * game made every game, and the home screen itself, unreachable. Wiring is
   * now first and cannot be skipped, and the games are initialised lazily
   * (see gameBoot above) with failures contained to the game that threw. */

  /* A launcher that is not on screen must not keep drawing.
   *
   * The browser stops the animation frames of a hidden tab on its own, but
   * the loop is still scheduled, and every other page of the launcher keeps
   * its game paused through switchPage(). The one that does not is the game
   * itself: it lives in its own WebView on Android, and its own document in
   * the browser, and neither of them is told when the launcher goes away. */
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flappyGame.pause();
    } else if (state.currentPage === 'flappy') {
      flappyGame.resume();
      // The game takes the whole screen, so it has to take it again when the
      // launcher comes back.
      enterFullscreen(fullscreenStageFor('flappy'));
    }
  });

  // 1. Wire App Launch Cards (2x2 Grid)
  applySavedPetName();

  const launchCards = document.querySelectorAll('.app-launch-card');
  launchCards.forEach(card => {
    card.addEventListener('click', () => {
      const target = card.getAttribute('data-target');
      switchPage(target);
    });
  });

  // The top-bar arrows are gone from every game page; the system back
  // button or the app's exit path is how you leave a game. Nothing left to
  // wire here.

  // 4. Fullscreen
  // There is no button for it any more: a game takes the whole screen as
  // soon as it is opened, and gives it back when it is left. The functions
  // that do that live next to switchPage(), because the page change is what
  // calls them.
  //
  // On Android WebView requestFullscreen() is silently ignored, so the
  // system bars are hidden through the native bridge (window.AndroidBridge)
  // injected by MainActivity.kt instead.
  //
  // This only watches for the browser leaving fullscreen on its own, for
  // instance when the escape key is pressed: the stage has to go back to the
  // layout of the page, or the game would keep the size of the screen while
  // sitting in a strip of it.
  document.addEventListener('fullscreenchange', () => {
    const active = document.fullscreenElement || document.webkitFullscreenElement;
    if (active || !fullscreenStage) return;
    const stage = fullscreenStage;
    fullscreenStage = null;
    stage.classList.remove('fullscreen-active');
    requestAnimationFrame(() => flappyGame.resize());
  });

  // 5. Wire Palette & Brushes for Artwork Pages
  const palettes = document.querySelectorAll('.color-palette');
  palettes.forEach(palette => {
    const canvasId = palette.getAttribute('data-target-canvas');
    const swatches = palette.querySelectorAll('.color-swatch');

    swatches.forEach(swatch => {
      swatch.addEventListener('click', () => {
        swatches.forEach(s => s.classList.remove('active'));
        swatch.classList.add('active');
        state.brushColors[canvasId] = swatch.getAttribute('data-color');
        playTone(440, 'sine', 0.1, 0.05);
      });
    });
  });

  // 6. Wire Clear Doodle Buttons
  const clearBtns = document.querySelectorAll('.clear-doodle-btn');
  clearBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const page = btn.closest('.page');
      if (!page) return;
      const pageId = page.getAttribute('data-page');
      clearCanvas(`doodle-${pageId}`);
    });
  });

  // 7. Keyboard Shortcut Navigation (ESC = Back to main)
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.currentPage !== 'main') {
      switchPage('main');
    }
  });

  // 8. URL Hash Navigation
  //
  // `main` is the web build's own launcher page. The Android shell no longer
  // shows it: GameWebViewActivity injects a listener that leaves the activity
  // when the hash becomes `main`, so the native Compose launcher is the only
  // home screen. The branch stays for the browser build.
  function handleHash() {
    const hash = window.location.hash.replace('#', '');
    if (['flappy', 'chess', 'pet', 'pet-settings'].includes(hash)) {
      switchPage(hash);
    } else {
      switchPage('main');
    }
  }

  window.addEventListener('hashchange', handleHash);
  if (window.location.hash) {
    handleHash();
  }

  /* 9. Warm the games up once the launcher is on screen.
   *
   * requestIdleCallback lets the first paint and the first tap land before a
   * 64-square board, three canvas setups and a pet save file are built. The
   * timeout is a ceiling, not a delay: if the main thread never goes idle the
   * work still starts within 1.5s. Anything opened before the warm-up reaches
   * it is initialised by switchPage() instead, so this is purely anticipatory. */
  const warmUpGames = () => {
    initGameNow('flappy');
    initGameNow('chess');
    initGameNow('pet');
  };
  if (typeof requestIdleCallback === 'function') {
    requestIdleCallback(warmUpGames, { timeout: 1500 });
  } else {
    setTimeout(warmUpGames, 80);
  }
});

// Horizon (game 4) is not part of this bundle. It is a native Rust client that
// the Compose launcher starts as its own activity, so there is no iframe, no
// mount step and no pause hook here.
