// =======================================================
// IMPORT YOUR GAMES + TWO-PASS ANALYSIS (prototype)
// =======================================================
//
// Reads the last N games of a Lichess or Chess.com account by username
// alone - both sites serve public games over CORS - replays them through
// chess-core.js and judges every move the account made with Stockfish.
//
// Why two passes: the engine search is the cost. The first pass searches
// every unique position to a shallow depth; only positions involved in a
// move that looked doubtful are searched again, deeper. Most quiet moves
// never change their label, so the second pass is a fraction of the first.
//
// Two kinds of sharing make this much cheaper than analysing game by game:
//   * a position is keyed by the first four FEN fields, so transpositions
//     and repeated openings are searched once however many games reach
//     them;
//   * the evaluation after your move is the evaluation before the next
//     one, so one cache entry serves both sides of the move.
//
// This is the speed prototype: nothing is stored between runs, and the
// per-game output is a summary rather than a review board.

const COACH_START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

// Win-percentage drop, in points, where a move stops being good. These are
// the Lichess-style bands.
const COACH_DROP_INACCURACY = 10;
const COACH_DROP_MISTAKE = 20;
const COACH_DROP_BLUNDER = 30;

// Bumped whenever the labelling rules change. Labels are never stored - they
// are recomputed from the saved evaluations every time a game is opened - so
// this is only shown in the technical details. An old label can never survive
// a new rule.
const COACH_CLASSIFIER_VERSION = 8;

const COACH_LABELS = {
  best: { text: 'Best', tone: 'best' },
  good: { text: 'Good', tone: 'good' },
  inaccuracy: { text: 'Inaccuracy', tone: 'inaccuracy' },
  mistake: { text: 'Mistake', tone: 'mistake' },
  blunder: { text: 'Blunder', tone: 'blunder' }
};

// The verdicts shown in the summary, best first.
const COACH_TONES = ['best', 'good', 'inaccuracy', 'mistake', 'blunder'];

const coachState = {
  source: 'lichess',
  username: '',
  pgnText: '',
  running: false,
  stop: false,
  abort: null,
  games: [],
  tasks: new Map(),   // position key -> { key, fen }
  cache: new Map(),   // position key -> { depth, score, mate, bestUci }
  engines: [],
  pass1: null,
  pass2: null,
  references: 0,
  searches: 0,
  cacheHits: 0,
  errors: 0,
  analysisStart: 0,
  loadMs: 0,
  totalMs: 0,
  lastNotifyAt: 0,
  lastNotifyText: '',
  dirtyKeys: new Set(),
  saveTimer: null,
  heartbeat: null,
  progressTimer: null,
  nativeOffset: 0,
  workers: 2,
  // True when the engine count is chosen automatically from the import size.
  workersAuto: true,
  // 'native' when the Android engine ran, 'browser' for the WebAssembly
  // fallback. Shown in the technical details.
  engineMode: '',
  // Set when a fetch was cut short but kept its partial result.
  partialNote: '',
  depth1: 12,
  depth2: 16,
  nativeRan: false,
  nativeCompleted: false,
  nativeError: '',
  classifiedDirty: true,
  profileDirty: true,
  allAnalysis: null,
  // The daily task that opened the current review or drill, so finishing it
  // can tick it off.
  activeTask: null,
  // Which verdict chip is filtering the game list, or null for all games.
  filter: null,
  // Opponent search in the results list.
  gameQuery: '',
  // The training program of the current account (mastery, boxes, XP).
  program: null,
  // Set as soon as a run starts in this page, so the delayed resume check
  // cannot start a second one after the player already pressed Analyze.
  hasRun: false,
  // Whether the profile's full opening list is expanded.
  openingsOpen: false,
  // The 3D pieces stage, alive only while its tab is open.
  piecesStage: null,
  pieceStats: null,
  pieceSelected: 'knight',
  // AI explanation requests in flight, by request id.
  aiPending: new Map(),
  aiRouted: false,
  review: null,
  el: null,
  tickAt: 0
};

// --- Small helpers ---------------------------------------------------------

function coachEl() {
  if (coachState.el) return coachState.el;
  const byId = id => document.getElementById(id);
  coachState.el = {
    panel: byId('chess-coach-panel'),
    open: byId('coach-open'),
    openTip: byId('coach-open-tip'),
    close: byId('coach-close'),
    sourceButtons: document.querySelectorAll('[data-coach-source]'),
    username: byId('coach-username'),
    count: byId('coach-count'),
    workers: byId('coach-workers'),
    depth1: byId('coach-depth1'),
    depth2: byId('coach-depth2'),
    start: byId('coach-start'),
    update: byId('coach-update'),
    resume: byId('coach-resume'),
    autoNote: byId('coach-auto-note'),
    stop: byId('coach-stop'),
    powerStatus: byId('coach-power-status'),
    powerBtn: byId('coach-power-btn'),
    status: byId('coach-status'),
    phase: byId('coach-phase'),
    pct: byId('coach-pct'),
    eta: byId('coach-eta'),
    detail: byId('coach-detail'),
    bar: byId('coach-bar'),
    summary: byId('coach-summary'),
    profile: byId('coach-profile'),
    term: byId('coach-review-term'),
    arrow: byId('coach-arrow'),
    arrowShape: byId('coach-arrow-shape'),
    arrowShaft: byId('coach-arrow-shaft'),
    arrowHead: byId('coach-arrow-head'),
    arrowAlt: byId('coach-arrow-alt'),
    arrowAltShaft: byId('coach-arrow-alt-shaft'),
    arrowAltHead: byId('coach-arrow-alt-head'),
    drill: byId('coach-drill'),
    drillTitle: byId('coach-drill-title'),
    drillProgress: byId('coach-drill-progress'),
    drillNote: byId('coach-drill-note'),
    drillExit: byId('coach-drill-exit'),
    exercise: byId('coach-exercise'),
    exerciseTitle: byId('coach-exercise-title'),
    exerciseCount: byId('coach-exercise-count'),
    exerciseNote: byId('coach-exercise-note'),
    exerciseHint: byId('coach-exercise-hint'),
    exerciseAi: byId('coach-exercise-ai'),
    exerciseAiText: byId('coach-exercise-ai-text'),
    exerciseNext: byId('coach-exercise-next'),
    exerciseExit: byId('coach-exercise-exit'),
    saved: byId('coach-saved'),
    savedRefresh: byId('coach-saved-refresh'),
    review: byId('coach-review'),
    reviewTitle: byId('coach-review-title'),
    reviewNote: byId('coach-review-note'),
    reviewClose: byId('coach-review-close'),
    reviewBack: byId('coach-review-back'),
    reviewTrain: byId('coach-review-train'),
    navStart: byId('board-nav-start'),
    navPrev: byId('board-nav-prev'),
    navLabel: byId('board-nav-label'),
    navNext: byId('board-nav-next'),
    navEnd: byId('board-nav-end'),
    evalFill: byId('eval-fill'),
    evalText: byId('eval-text'),
    piecesGrid: byId('coach-pieces-grid'),
    piecesName: byId('pieces-name'),
    piecesMood: byId('pieces-mood'),
    piecesQuote: byId('pieces-quote'),
    piecesStat: byId('pieces-stat')
  };
  return coachState.el;
}

function coachSetStatus(text) {
  const el = coachEl();
  if (el.status) el.status.textContent = text;
  coachNotify(text);
}

// One place updates the whole progress card and the notification, so the
// phase, bar, percentage, ETA and detail can never disagree.
function coachSetProgress(phase, text, percent, eta, detail) {
  const el = coachEl();
  if (el.phase && phase) el.phase.textContent = phase;
  if (percent !== undefined && percent !== null) {
    const p = Math.max(0, Math.min(100, Number(percent) || 0));
    if (el.bar) el.bar.style.width = p.toFixed(1) + '%';
    if (el.pct) el.pct.textContent = Math.round(p) + '%';
  }
  if (el.eta) el.eta.textContent = eta || '';
  if (el.detail) el.detail.textContent = detail || '';
  coachSetStatus(text);
}

// The progress block only exists while an import runs; it is hidden again a
// few seconds after the run ends.
function coachProgressShow(show) {
  const block = document.getElementById('coach-progress-block');
  if (!block) return;
  clearTimeout(coachState.progressTimer);
  coachState.progressTimer = null;
  block.hidden = !show;
}

function coachProgressHideLater() {
  clearTimeout(coachState.progressTimer);
  coachState.progressTimer = setTimeout(() => {
    const block = document.getElementById('coach-progress-block');
    if (block) block.hidden = true;
  }, 3000);
}

// --- Foreground service + notification -------------------------------------
//
// On Android the native side keeps the process alive and mirrors this text
// into an ongoing notification. Every call is optional: in a plain browser,
// or on a build without the bridge, the analysis still runs.

function coachBridge() {
  return typeof AndroidBridge !== 'undefined' ? AndroidBridge : null;
}

function coachForegroundStart(text) {
  const bridge = coachBridge();
  if (!bridge || !bridge.coachForegroundStart) return;
  try { bridge.coachForegroundStart(text); } catch (error) { /* older build */ }
}

function coachForegroundStop() {
  const bridge = coachBridge();
  if (!bridge || !bridge.coachForegroundStop) return;
  try { bridge.coachForegroundStop(); } catch (error) { /* older build */ }
}

// Notification updates are throttled: the progress line changes far more
// often than a notification should be rebuilt.
function coachNotify(text) {
  const now = performance.now();
  if (text === coachState.lastNotifyText || now - coachState.lastNotifyAt < 1000) return;
  coachState.lastNotifyText = text;
  coachState.lastNotifyAt = now;
  const bridge = coachBridge();
  if (!bridge || !bridge.coachForegroundUpdate) return;
  try { bridge.coachForegroundUpdate(text); } catch (error) { /* older build */ }
}

function coachPositionKey(fen) {
  return String(fen).split(' ').slice(0, 4).join(' ');
}

function coachClock(ms) {
  const total = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return minutes + ':' + String(seconds).padStart(2, '0');
}

function coachNumber(value) {
  return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

// --- Import size and adaptive engine count ----------------------------------
//
// Only these four import sizes are offered. Saved settings from older builds
// (10, 20, 50) are upgraded to the nearest supported size instead of breaking.
const COACH_COUNT_OPTIONS = [100, 250, 500, 1000];
// Must not exceed CoachService.MAX_ENGINE_WORKERS.
const COACH_MAX_ENGINES = 8;

function coachCountNorm(value) {
  const n = parseInt(value, 10);
  if (!n || n <= 0) return 250;
  let best = COACH_COUNT_OPTIONS[0];
  for (const option of COACH_COUNT_OPTIONS) {
    if (Math.abs(option - n) < Math.abs(best - n)) best = option;
  }
  return best;
}

// The engine count scales with the size of the import and uses every core the
// device has (one single-threaded Stockfish per core), up to the native
// service's cap. The player accepts heat and battery use in exchange for speed.
// Depth is never touched.
function coachAdaptiveWorkers(count) {
  const cores = navigator.hardwareConcurrency || 4;
  const cap = Math.max(1, Math.min(COACH_MAX_ENGINES, cores));
  const wanted = count >= 500 ? 8 : count >= 250 ? 6 : 4;
  return Math.max(1, Math.min(wanted, cap));
}

function coachResolveWorkers(count) {
  const el = coachEl();
  const mode = el.workers ? el.workers.value : 'auto';
  coachState.workersAuto = mode === 'auto';
  if (!coachState.workersAuto) {
    const manual = parseInt(mode, 10);
    if (manual >= 1 && manual <= COACH_MAX_ENGINES) return manual;
  }
  return coachAdaptiveWorkers(count);
}

function coachRefreshAutoNote() {
  const el = coachEl();
  if (!el.autoNote || !el.count) return;
  const count = coachCountNorm(el.count.value);
  const workers = coachResolveWorkers(count);
  el.autoNote.textContent = coachState.workersAuto
    ? 'Auto for ' + count + ' games: ' + workers + ' engine' + (workers === 1 ? '' : 's') +
      ' (depths stay ' + coachState.depth1 + ' / ' + coachState.depth2 + ').'
    : 'Manual: ' + workers + ' engine' + (workers === 1 ? '' : 's') +
      ' (depths stay ' + coachState.depth1 + ' / ' + coachState.depth2 + ').';
}

function coachHash(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

// PGN dates are UTC, written as YYYY.MM.DD (or with dashes) plus an optional
// HH:MM:SS. Games come from two APIs with different native orders, so they are
// sorted on this timestamp instead of trusting either one.
function coachTimestamp(tags) {
  const date = /^(\d{4})[.-](\d{2})[.-](\d{2})$/.exec(String(tags.UTCDate || tags.Date || '').trim());
  if (!date) return 0;
  const time = /^(\d{2}):(\d{2}):(\d{2})$/.exec(String(tags.UTCTime || '').trim());
  return time
    ? Date.UTC(+date[1], +date[2] - 1, +date[3], +time[1], +time[2], +time[3])
    : Date.UTC(+date[1], +date[2] - 1, +date[3]);
}

function coachWait(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    if (!signal) return;
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(new DOMException('Stopped', 'AbortError'));
    }, { once: true });
  });
}

// fetch has no timeout of its own, so a connection that stalls half-way can
// leave the panel saying "loading" forever. This wraps the caller's signal
// with an inactivity deadline (bumped as data arrives) plus an overall cap,
// so a 1000-game download is not cut off just for taking a few minutes.
function coachTimedSignal(outer, idleMs, capMs) {
  const controller = new AbortController();
  const startedAt = Date.now();
  const cap = capMs || idleMs * 10;
  let timedOut = false;
  let timer = null;
  const arm = () => {
    clearTimeout(timer);
    const remaining = Math.max(0, cap - (Date.now() - startedAt));
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, Math.min(idleMs, remaining));
  };
  arm();
  if (outer) {
    if (outer.aborted) controller.abort();
    else outer.addEventListener('abort', () => controller.abort(), { once: true });
  }
  return {
    signal: controller.signal,
    timedOut: () => timedOut,
    bump: () => { if (!timedOut && !controller.signal.aborted) arm(); },
    dispose: () => clearTimeout(timer)
  };
}

// --- Storage ---------------------------------------------------------------
//
// The page is served from a real https origin by the WebView asset loader, so
// IndexedDB is available. Two stores:
//   accounts - one record per (source, username): the fetched PGN and when it
//              was saved. Re-parsing it later is cheap and keeps the record
//              small compared with storing every move.
//   analysis - one record per position, keyed by the same four-field FEN key
//              the run uses. It is shared by every account, because a
//              position is a position no matter who reached it.
//
// Everything fails quietly: without storage the analysis still runs, it just
// does not survive a reload.

const COACH_DB_NAME = '4games-coach';
const COACH_DB_VERSION = 1;
let coachDbPromise = null;

function coachOpenDb() {
  if (coachDbPromise) return coachDbPromise;
  const requestPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(COACH_DB_NAME, COACH_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('accounts')) {
        db.createObjectStore('accounts', { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains('analysis')) {
        db.createObjectStore('analysis', { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  // A failed open is not cached: the next save gets another chance instead
  // of the panel staying broken until the page is reloaded.
  coachDbPromise = requestPromise.catch(error => {
    coachDbPromise = null;
    throw error;
  });
  return coachDbPromise;
}

async function coachStoreAll(store) {
  const db = await coachOpenDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(store, 'readonly').objectStore(store).getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
}

async function coachStoreGet(store, key) {
  const db = await coachOpenDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(store, 'readonly').objectStore(store).get(key);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
}

async function coachStorePut(store, value) {
  const db = await coachOpenDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function coachStoreDelete(store, key) {
  const db = await coachOpenDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function coachDeleteAnalysis(keys) {
  if (!keys.length) return 0;
  const db = await coachOpenDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction('analysis', 'readwrite');
    const store = tx.objectStore('analysis');
    for (const key of keys) store.delete(key);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
  return keys.length;
}

// Every position a PGN touches, for the deletion garbage collector. A
// superset is fine: it only ever protects more entries.
function coachPositionsOf(pgn, username, source) {
  const keys = new Set();
  for (const game of coachGamesOf(coachParsePgn(pgn), username, source)) {
    for (const ply of game.plies) {
      keys.add(coachPositionKey(ply.fen));
      keys.add(coachPositionKey(ply.afterFen));
    }
  }
  return keys;
}

// Deletes an account AND the evaluations only it needed. Evaluations are
// shared between accounts by position, so deleting every position of the
// removed account would throw away work another saved account still uses -
// but leaving them all behind is why a re-import used to do a quick check
// instead of a full one.
function coachAccountPositions(account) {
  if (account.parsed && account.parsed.length) {
    const keys = new Set();
    for (const game of account.parsed) {
      for (const move of game.moves || []) {
        if (move.beforeKey) keys.add(move.beforeKey);
        if (move.afterKey) keys.add(move.afterKey);
      }
      for (const ply of game.plies || []) keys.add(coachPositionKey(ply.fen));
    }
    return keys;
  }
  return coachPositionsOf(coachAccountPgn(account), account.username, account.source);
}

async function coachDeleteAccount(account) {
  await coachStoreDelete('accounts', account.key);

  const usedByDeleted = coachAccountPositions(account);
  if (!usedByDeleted.size) return 0;

  const stillNeeded = new Set();
  for (const other of await coachStoreAll('accounts')) {
    for (const key of coachAccountPositions(other)) stillNeeded.add(key);
  }

  const all = await coachStoreAll('analysis');
  const doomed = all.map(entry => entry.key)
    .filter(key => usedByDeleted.has(key) && !stillNeeded.has(key));

  // Drop them from the in-memory cache too, so a re-import in this session
  // cannot reuse them.
  for (const key of doomed) coachState.cache.delete(key);
  if (coachState.allAnalysis) {
    const doomedSet = new Set(doomed);
    coachState.allAnalysis = coachState.allAnalysis.filter(entry => !doomedSet.has(entry.key));
  }
  return coachDeleteAnalysis(doomed);
}

function coachAccountKey() {
  return coachState.source + ':' + String(coachState.username).toLowerCase();
}

// Splits fetched PGN into one chunk per game. Both sites start every game
// with the Event tag, which is what the split keys on.
function coachSplitPgnGames(text) {
  return String(text)
    .replace(/\r\n/g, '\n')
    .split(/(?=\[Event )/)
    .map(chunk => chunk.trim())
    .filter(chunk => chunk.startsWith('[Event '));
}

// The stored games of an account, as one PGN text.
function coachAccountPgn(account) {
  if (account.games && account.games.length) {
    return [...account.games]
      .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
      .map(game => game.pgn)
      .join('\n\n');
  }
  return account.pgn || '';
}

// The timestamp of the newest stored game, which is where an update starts.
function coachNewestTimestamp(account) {
  if (!account) return 0;
  let newest = 0;
  for (const game of account.parsed || []) newest = Math.max(newest, game.timestamp || 0);
  for (const game of account.games || []) newest = Math.max(newest, game.timestamp || 0);
  if (!newest && account.pgn) {
    for (const chunk of coachSplitPgnGames(account.pgn)) {
      const games = coachGamesOf(coachParsePgn(chunk), account.username, account.source);
      if (games.length) newest = Math.max(newest, games[0].timestamp || 0);
    }
  }
  return newest;
}

// Lightweight metadata for saving a PGN chunk: no chess-move replay here, so
// checkpointing 1000 games as they stream in stays quick and never stalls the
// page's heartbeat.
function coachGameMetaOf(chunk, username) {
  const parsed = coachParsePgn(chunk);
  if (!parsed.length) return null;
  const { tags, moves } = parsed[0];
  if (!moves.length || !coachIsStandard(tags)) return null;
  const white = (tags.White || '').trim();
  const black = (tags.Black || '').trim();
  const wanted = String(username).trim().toLowerCase();
  const color = white.toLowerCase() === wanted ? 'w'
    : black.toLowerCase() === wanted ? 'b'
    : null;
  if (!color) return null;
  const link = tags.Link || (String(tags.Site || '').startsWith('http') ? tags.Site : '');
  const id = tags.GameId || link ||
    coachHash([white, black, tags.UTCDate || tags.Date || '', moves[0], moves.length].join('|'));
  return { id, pgn: chunk, timestamp: coachTimestamp(tags) };
}

// Importing the same account again MERGES into what is already stored: a
// smaller re-fetch (or one that only returns the newest games) never removes
// games that were fetched before. Each game is kept as its own PGN chunk,
// keyed by its game id, so the merge is a simple map.
//
// Fully replayed games are also cached in `parsed`, so opening a 500-game
// account does not have to re-play every PGN through the chess rules engine.
async function coachSaveAccount() {
  if (!coachState.pgnText || !coachState.username) return;
  const key = coachAccountKey();
  let existing = null;
  try { existing = await coachStoreGet('accounts', key); } catch (error) { /* first save */ }

  const byId = new Map();
  const parsedById = new Map();
  if (existing) {
    // Current records keep one entry per game; an older record kept one blob.
    for (const game of existing.games || []) byId.set(game.id, game);
    for (const game of existing.parsed || []) parsedById.set(game.id, game);
    if (existing.pgn) {
      for (const chunk of coachSplitPgnGames(existing.pgn)) {
        const meta = coachGameMetaOf(chunk, existing.username);
        if (meta) byId.set(meta.id, meta);
      }
    }
  }
  // Games parsed in this session are authoritative and need no replay.
  for (const game of coachState.games) parsedById.set(game.id, game);

  for (const chunk of coachSplitPgnGames(coachState.pgnText)) {
    const meta = coachGameMetaOf(chunk, coachState.username);
    if (!meta) continue;
    byId.set(meta.id, meta);
    if (!parsedById.has(meta.id)) {
      const parsed = coachGamesOf(coachParsePgn(chunk), coachState.username, coachState.source)[0];
      if (parsed) parsedById.set(meta.id, parsed);
    }
  }

  const games = [...byId.values()].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  // games[] already holds each PGN, so don't duplicate it inside parsed[].
  const parsed = [...parsedById.values()]
    .map(game => {
      const copy = { ...game };
      delete copy.pgn;
      return copy;
    })
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  await coachStorePut('accounts', {
    key,
    source: coachState.source,
    username: coachState.username,
    savedAt: Date.now(),
    gameCount: games.length,
    references: coachState.references,
    games,
    parsed
  });
}

// Best effort: without this the browser may evict the stored games when the
// device runs low on space. A granted request makes the storage persistent
// instead of "best effort".
function coachRequestPersistence() {
  if (!navigator.storage || !navigator.storage.persist) return;
  navigator.storage.persisted()
    .then(persisted => persisted ? true : navigator.storage.persist())
    .catch(() => false);
}

// Analysis entries are written in small batches instead of one IndexedDB
// transaction per position. A timer can be throttled in the background, so
// pass boundaries and the end of a run flush explicitly too.
function coachMarkDirty(key) {
  coachState.dirtyKeys.add(key);
  coachState.classifiedDirty = true;
  if (coachState.saveTimer) return;
  coachState.saveTimer = setTimeout(() => {
    coachState.saveTimer = null;
    coachFlushAnalysis();
  }, 15000);
}

async function coachFlushAnalysis() {
  if (!coachState.dirtyKeys.size) return;
  const keys = [...coachState.dirtyKeys];
  coachState.dirtyKeys.clear();
  try {
    const db = await coachOpenDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction('analysis', 'readwrite');
      const store = tx.objectStore('analysis');
      for (const key of keys) {
        const entry = coachState.cache.get(key);
        if (entry) store.put({ key, ...entry, updatedAt: Date.now() });
      }
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    if (coachState.allAnalysis) {
      const byKey = new Map(coachState.allAnalysis.map(entry => [entry.key, entry]));
      for (const key of keys) {
        const entry = coachState.cache.get(key);
        if (entry) byKey.set(key, { key, ...entry, updatedAt: Date.now() });
      }
      coachState.allAnalysis = [...byKey.values()];
    }
  } catch (error) {
    // Put them back so the next flush tries again.
    for (const key of keys) coachState.dirtyKeys.add(key);
  }
}

// Pulls the stored evaluations for the positions this account needs. The
// analysis store is read from IndexedDB once per page load and kept in memory,
// so returning to the app or resuming never blocks on a second full read.
async function coachLoadAnalysisCache() {
  const needed = new Set(coachState.tasks.keys());
  let entries = coachState.allAnalysis;
  if (!entries) {
    try {
      entries = await coachStoreAll('analysis');
      coachState.allAnalysis = entries;
    } catch (error) {
      return 0;
    }
  }
  let loaded = 0;
  for (const entry of entries) {
    if (!needed.has(entry.key)) continue;
    const cached = coachState.cache.get(entry.key);
    if (cached && cached.depth >= entry.depth) continue;
    coachState.cache.set(entry.key, {
      depth: entry.depth,
      score: entry.score,
      mate: entry.mate,
      bestUci: entry.bestUci
    });
    loaded++;
  }
  return loaded;
}

// --- Reading PGN -----------------------------------------------------------

// Splits PGN text into { tags, moves } games. Moves are the main line in SAN:
// comments, variations, NAGs, move numbers and the result token are dropped.
function coachParsePgn(text) {
  const games = [];
  let tags = {};
  let body = [];

  const flush = () => {
    if (Object.keys(tags).length || body.length) {
      games.push({ tags, moves: coachMovesFromText(body.join('\n')) });
    }
    tags = {};
    body = [];
  };

  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('%')) continue;
    const tag = /^\[(\w+)\s+"((?:[^"\\]|\\.)*)"\]$/.exec(line);
    if (tag) {
      if (body.length) flush();
      tags[tag[1]] = tag[2].replace(/\\(["\\])/g, '$1');
    } else {
      body.push(line);
    }
  }
  flush();
  return games;
}

function coachMovesFromText(text) {
  // Comments first (they may span lines), then variations, innermost first.
  let clean = String(text)
    .replace(/;[^\n]*/g, ' ')
    .replace(/\{[^}]*\}/g, ' ');
  let previous;
  do {
    previous = clean;
    clean = clean.replace(/\([^()]*\)/g, ' ');
  } while (clean !== previous);
  clean = clean.replace(/\([^)]*$/g, ' ');

  const moves = [];
  for (let token of clean.split(/\s+/)) {
    if (!token) continue;
    token = token.replace(/^\d+\.+/, '');
    if (!token) continue;
    if (/^\$?\d+$/.test(token)) continue;          // NAG or a bare number
    if (/^(1-0|0-1|1\/2-1\/2|½-½|\*)$/.test(token)) break;
    moves.push(token);
  }
  return moves;
}

function coachIsStandard(tags) {
  const variant = String(tags.Variant || 'standard').toLowerCase();
  if (variant !== 'standard' && variant !== 'chess') return false;
  if (tags.FEN && coachPositionKey(tags.FEN) !== coachPositionKey(COACH_START_FEN)) return false;
  return true;
}

// Turns parsed PGN into the games of one account, with every move already
// replayed through the rules engine. Games that are not standard, are not
// played by this account, or stop replaying are dropped.
function coachGamesOf(parsed, username, source) {
  const wanted = String(username).trim().toLowerCase();
  const games = [];

  for (const { tags, moves } of parsed) {
    if (!moves.length || !coachIsStandard(tags)) continue;
    const white = (tags.White || '').trim();
    const black = (tags.Black || '').trim();
    const color = white.toLowerCase() === wanted ? 'w'
      : black.toLowerCase() === wanted ? 'b'
      : null;
    if (!color) continue;

    let state = chessInitialState();
    const plies = [];
    for (const san of moves) {
      const move = chessSanToMove(state, san);
      if (!move) break;
      const fen = chessToFen(state);
      chessApplyMove(state, move);
      plies.push({
        san,
        uci: chessMoveToUci(move),
        fen,
        afterFen: chessToFen(state),
        side: fen.split(' ')[1]
      });
    }
    if (!plies.length) continue;

    const link = tags.Link || (String(tags.Site || '').startsWith('http') ? tags.Site : '');
    const id = tags.GameId || link ||
      coachHash([white, black, tags.UTCDate || tags.Date || '', plies[0].san, plies.length].join('|'));

    games.push({
      id,
      source,
      color,
      white,
      black,
      result: tags.Result || '*',
      date: (tags.UTCDate || tags.Date || '').replace(/\./g, '-'),
      time: tags.UTCTime || '',
      timestamp: coachTimestamp(tags),
      elo: parseInt(color === 'w' ? tags.WhiteElo : tags.BlackElo, 10) || 0,
      speed: tags.Event || '',
      opening: tags.Opening || '',
      url: link,
      plies,
      moves: [],
      accuracy: null
    });
  }
  return games;
}

// --- Fetching --------------------------------------------------------------

async function coachFetchLichess(username, max, signal, since, onProgress, activity) {
  const url = new URL('https://lichess.org/api/games/user/' + encodeURIComponent(username));
  if (max > 0) url.searchParams.set('max', String(max));
  if (since > 0) url.searchParams.set('since', String(since));
  // Without this the export is oldest-first, which is the opposite of what
  // "last N games" means.
  url.searchParams.set('sort', 'dateDesc');
  url.searchParams.set('clocks', 'false');
  url.searchParams.set('evals', 'false');
  url.searchParams.set('opening', 'false');
  url.searchParams.set('ongoing', 'false');

  const response = await coachRequest(url.toString(), {
    headers: { Accept: 'application/x-chess-pgn' },
    signal
  }, 'Lichess');
  if (response.status === 404) throw new Error('Lichess has no player called "' + username + '".');
  if (!response.ok) throw new Error('Lichess answered with error ' + response.status + '.');

  // Read the PGN as a stream: if the connection drops half-way, the games
  // that already arrived are still a valid import instead of being lost. A
  // thousand games can take a while, so completed games are checkpointed to
  // IndexedDB every 100 as they come in.
  if (response.body && response.body.getReader && typeof TextDecoder !== 'undefined') {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let text = '';
    let checkpoint = 0;
    const receive = async (chunk, streaming) => {
      text += chunk;
      if (activity) activity.bump();
      if (!onProgress) {
        const got = (text.match(/\[Event /g) || []).length;
        coachSetProgress('Fetching games',
          'Lichess · ' + coachNumber(got) + (max > 0 ? ' / ' + coachNumber(max) : '') + ' games received',
          max > 0 ? got / max * 100 : 0, '', 'Lichess');
        return;
      }
      const chunks = coachSplitPgnGames(text);
      // The last game of a live stream may be cut off mid-move; don't save it
      // until the next chunk proves it is complete.
      const count = streaming ? chunks.length - 1 : chunks.length;
      const got = Math.max(0, count);
      coachSetProgress('Fetching games',
        'Lichess · ' + coachNumber(got) + (max > 0 ? ' / ' + coachNumber(max) : '') + ' games received' +
        (onProgress ? ' · saved along the way' : ''),
        max > 0 ? got / max * 100 : 0, '', 'Lichess');
      if (count >= checkpoint + 100) {
        checkpoint = count;
        await onProgress(chunks.slice(0, count).join('\n\n'));
      }
    };
    const completeSoFar = (extra) => {
      const chunks = coachSplitPgnGames(text + extra);
      return chunks.slice(0, -1).join('\n\n') || text;
    };
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        await receive(decoder.decode(value, { stream: true }), true);
      }
      await receive(decoder.decode(), false);
      return text;
    } catch (error) {
      const kept = text.trim() ? completeSoFar(decoder.decode()) : '';
      if (error && error.name === 'AbortError') {
        if (coachState.stop && kept) {
          coachState.partialNote = 'Stopped during the download - kept ' +
            (coachSplitPgnGames(kept).length) + ' games.';
          return kept;
        }
        throw error;
      }
      if (!kept) throw error;
      coachState.partialNote = 'Lichess stopped answering - the games received so far were kept.';
      return kept;
    }
  }
  return response.text();
}

async function coachFetchChessCom(username, max, signal, since, onProgress, activity) {
  const name = String(username).trim().toLowerCase();
  const archivesUrl = 'https://api.chess.com/pub/player/' + encodeURIComponent(name) + '/games/archives';
  const archivesResponse = await coachChessComRequest(archivesUrl, signal);
  if (archivesResponse.status === 404) throw new Error('Chess.com has no player called "' + username + '".');
  if (!archivesResponse.ok) throw new Error('Chess.com answered with error ' + archivesResponse.status + '.');

  const { archives = [] } = await archivesResponse.json();
  const pgns = [];
  let checkpoint = 0;

  for (const archiveUrl of [...archives].reverse()) {
    if (activity) activity.bump();
    if (max > 0 && pgns.length >= max) break;
    const [year, month] = archiveUrl.split('/').slice(-2).map(Number);
    // Months are read newest first, so once a whole month is older than the
    // update cutoff, every month after it is too.
    if (since > 0 && Date.UTC(year, month, 1) <= since) break;
    const monthLabel = archiveUrl.split('/').slice(-2).join('/');
    coachSetProgress('Fetching games',
      'Chess.com · ' + monthLabel + ' · ' + coachNumber(pgns.length) +
      (max > 0 ? ' / ' + coachNumber(max) : '') + ' games',
      max > 0 ? pgns.length / max * 100 : 0, '', 'Chess.com');

    let games;
    try {
      const response = await coachChessComRequest(archiveUrl, signal);
      if (!response.ok) throw new Error('Chess.com answered with error ' + response.status + ' for ' + monthLabel + '.');
      games = (await response.json()).games || [];
    } catch (error) {
      if (error && error.name === 'AbortError' && !coachState.stop) throw error;
      if (!pgns.length) throw error;
      // Keep the months that were read before the connection broke or Stop
      // was pressed.
      coachState.partialNote = (error && error.name === 'AbortError' ? 'Stopped' : 'Chess.com stopped answering') +
        ' at ' + monthLabel + ' - kept ' + pgns.length + ' games.';
      break;
    }

    const list = games
      .filter(game => game.pgn && (!game.rules || game.rules === 'chess'))
      .filter(game => !since || (game.end_time || 0) * 1000 > since)
      .sort((a, b) => (b.end_time || 0) - (a.end_time || 0));

    for (const game of list) {
      if (max > 0 && pgns.length >= max) break;
      pgns.push(game.pgn);
    }
    if (onProgress && pgns.length >= checkpoint + 100) {
      checkpoint = pgns.length;
      await onProgress(pgns.join('\n\n'));
    }
  }
  return pgns.join('\n\n');
}

async function coachChessComRequest(url, signal) {
  const waits = [2000, 5000, 10000];
  for (let attempt = 0; ; attempt++) {
    const response = await coachRequest(url, { signal }, 'Chess.com');
    if (response.status !== 429 || attempt >= waits.length) return response;
    coachSetStatus('Chess.com asks to slow down; trying again in ' + (waits[attempt] / 1000) + 's…');
    await coachWait(waits[attempt], signal);
  }
}

// A failed fetch is a network error or a block; both arrive as an opaque
// TypeError, so they get one readable message here.
async function coachRequest(url, init, site) {
  try {
    return await fetch(url, init);
  } catch (error) {
    if (error && error.name === 'AbortError') throw error;
    throw new Error('Could not reach ' + site + '. Check the connection and try again.');
  }
}

// --- Positions and moves ---------------------------------------------------

// Every unique position needed, plus the per-game list of the account's own
// moves keyed into it. A position is needed when it is the position before
// or after one of those moves.
function coachBuildTasks(games) {
  const tasks = new Map();
  let references = 0;

  const add = (fen) => {
    const key = coachPositionKey(fen);
    references++;
    if (!tasks.has(key)) tasks.set(key, { key, fen });
    return key;
  };

  for (const game of games) {
    game.plies.forEach((ply, index) => {
      if (ply.side !== game.color) return;
      game.moves.push({
        ...ply,
        plyIndex: index,
        elo: game.elo || 0,
        beforeKey: add(ply.fen),
        afterKey: add(ply.afterFen)
      });
    });
  }
  coachState.references = references;
  return tasks;
}

function coachWinPercent(entry) {
  if (!entry) return 50;
  if (entry.mate) return entry.score > 0 ? 100 : 0;
  const cp = Math.max(-2000, Math.min(2000, entry.score));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

function coachLabel(move) {
  const before = coachState.cache.get(move.beforeKey);
  const after = coachState.cache.get(move.afterKey);
  if (!before || !after) return null;

  const winBefore = coachWinPercent(before);
  const winAfter = 100 - coachWinPercent(after);
  move.drop = winBefore - winAfter;

  if (before.bestUci && before.bestUci === move.uci) return 'best';
  if (move.drop >= COACH_DROP_BLUNDER) return 'blunder';
  if (move.drop >= COACH_DROP_MISTAKE) return 'mistake';
  if (move.drop >= COACH_DROP_INACCURACY) return 'inaccuracy';
  return 'good';
}

// Square name ("e4") to the board coordinates chess-core uses.
function coachSquare(name) {
  return { r: 8 - Number(name[1]), c: name.charCodeAt(0) - 97 };
}

// The move Stockfish preferred over the one played, as UCI. Falls back to
// the first move of the stored line when an older cache entry has no best
// move of its own.
function coachBetterUci(move) {
  const before = coachState.cache.get(move.beforeKey);
  if (!before) return '';
  const uci = before.bestUci || (Array.isArray(before.pv) && before.pv[0]) || '';
  return uci && uci !== move.uci ? uci : '';
}

// The SAN of a UCI move in a position, for "Stockfish preferred Nf3" notes.
function coachSanOfUci(fen, uci) {
  try {
    const state = chessFromFen(fen);
    const move = chessGenerateLegalMoves(state).find(m => chessMoveToUci(m) === uci);
    return move ? chessMoveToSan(move, state) : '';
  } catch (error) {
    return '';
  }
}

function coachMoveAccuracy(drop) {
  const accuracy = 103.1668 * Math.exp(-0.04354 * Math.max(0, drop || 0)) - 3.1669;
  return Math.max(0, Math.min(100, accuracy));
}

// The accuracy of a game, using Lichess's published method: per-move accuracy
// averaged twice - a volatility-weighted mean and a harmonic mean - and the
// two combined. A plain mean lets one blunder disappear among forty good
// moves, which is why it read too high.
function coachGameAccuracy(moves) {
  const entries = [];
  for (const move of moves) {
    if (!move.label) continue;
    const before = coachState.cache.get(move.beforeKey);
    const after = coachState.cache.get(move.afterKey);
    if (!before || !after) continue;
    entries.push({
      before: coachWinPercent(before),
      after: 100 - coachWinPercent(after),
      accuracy: coachMoveAccuracy(move.drop)
    });
  }
  if (!entries.length) return null;

  // The win% of every position around the considered moves, for the
  // volatility weights: positions that swung a lot count more.
  const points = [];
  for (const entry of entries) points.push(entry.before, entry.after);
  const windowSize = Math.max(2, Math.min(8, Math.round((points.length - 1) / 10)));
  const weights = [];
  for (let i = 0; i + windowSize <= points.length; i++) {
    const window = points.slice(i, i + windowSize);
    const mean = window.reduce((a, b) => a + b, 0) / window.length;
    const variance = window.reduce((sum, v) => sum + (v - mean) * (v - mean), 0) / window.length;
    weights.push(Math.max(0.5, Math.min(12, Math.sqrt(variance))));
  }

  let weightSum = 0;
  let weighted = 0;
  entries.forEach((entry, i) => {
    const weight = weights[i] || 1;
    weightSum += weight;
    weighted += entry.accuracy * weight;
  });
  const weightedMean = weightSum ? weighted / weightSum : 0;
  const harmonic = entries.length /
    entries.reduce((sum, entry) => sum + 1 / Math.max(0.01, entry.accuracy), 0);
  return (weightedMean + harmonic) / 2;
}

// Re-labels every move and recomputes each game's accuracy from the cache.
function coachClassify() {
  coachState.classifiedDirty = false;
  for (const game of coachState.games) {
    for (const move of game.moves) move.label = coachLabel(move);

    const counts = {};
    for (const tone of COACH_TONES) counts[tone] = 0;
    let judged = 0;
    for (const move of game.moves) {
      if (!move.label) continue;
      counts[move.label]++;
      judged++;
    }
    game.counts = counts;
    game.judged = judged;
    game.accuracy = coachGameAccuracy(game.moves);
  }
}

// Positions worth a second, deeper look: both sides of any move whose quick
// judgement was not clearly good.
function coachFlaggedKeys() {
  const keys = new Set();
  for (const game of coachState.games) {
    for (const move of game.moves) {
      // Same rule as the native service: only moves that lost win chance.
      if (typeof move.drop === 'number' && move.drop >= 5) {
        keys.add(move.beforeKey);
        keys.add(move.afterKey);
      }
    }
  }
  return keys;
}

// --- Searching -------------------------------------------------------------

// Loads one engine, retrying once. Returns null rather than throwing: a pool
// with one engine fewer still analyses, and a pool with none gets a clear
// error in the panel.
async function coachLoadEngine(slot) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const engine = new ChessEngineClient('coach-' + slot, {
      useWindowFallback: false,
      loadTimeout: 45000
    });
    try {
      await engine.load();
      return engine;
    } catch (error) {
      try { engine.dispose(); } catch (ignored) { /* already gone */ }
    }
  }
  return null;
}

async function coachReplaceEngine(slot) {
  const old = coachState.engines[slot];
  coachState.engines[slot] = null;
  if (old) {
    try { old.dispose(); } catch (error) { /* already gone */ }
  }
  coachState.engines[slot] = await coachLoadEngine(slot);
}

// --- Native engine (Android foreground service) ---------------------------
//
// The Android build hands whole batches of positions to the foreground
// service, which searches them with a native Stockfish process. That work is
// independent of the WebView, so a frozen page cannot stop it; the page just
// reads the results back from disk when it runs again.

function coachNativeAvailable() {
  const bridge = coachBridge();
  return !!(bridge && bridge.coachEngineStart && bridge.coachEngineStatus && bridge.coachEngineResults);
}

// Copies new result lines from the service into the evaluation cache. The
// bridge returns bounded chunks, and the offset is a byte offset, so catching
// up after a reload only reads the bytes added since the last poll. A time
// budget keeps a big backlog from freezing the page (and its heartbeat).
function coachMergeNativeResults(drainAll) {
  const bridge = coachBridge();
  if (!bridge || !bridge.coachEngineResults) return 0;
  let total = 0;
  const startedAt = performance.now();
  const maxCalls = drainAll ? 500 : 24;
  for (let guard = 0; guard < maxCalls &&
       (drainAll || performance.now() - startedAt < 120); guard++) {
    let payload = null;
    try {
      payload = JSON.parse(bridge.coachEngineResults(coachState.nativeOffset) || '{}');
    } catch (error) {
      break;
    }
    const items = (payload && payload.items) || [];
    for (const item of items) {
      const existing = coachState.cache.get(item.key);
      // A shallower result never replaces a deeper one.
      if (existing && existing.depth > (item.depth || 0)) continue;
      coachState.cache.set(item.key, {
        depth: item.depth || 0,
        score: typeof item.score === 'number' ? item.score : 0,
        mate: !!item.mate,
        bestUci: item.bestUci || null,
        pv: Array.isArray(item.pv) ? item.pv : []
      });
      coachMarkDirty(item.key);
    }
    const next = payload && typeof payload.next === 'number' ? payload.next : coachState.nativeOffset;
    const advanced = next !== coachState.nativeOffset;
    coachState.nativeOffset = next;
    total += items.length;
    if (!items.length || !advanced) break;
  }
  return total;
}

// One native job for the whole import: no pauses between parts, engines spawn
// once and share their transposition tables across every game and both passes.
// The service's per-job executor is always shut down, and a stalled or failed
// job is restarted from cached positions by coachAnalyze.
async function coachAnalyzeNative(depth1, depth2) {
  const positions = [];
  for (const task of coachState.tasks.values()) {
    const cached = coachState.cache.get(task.key);
    const entry = { key: task.key, fen: task.fen, depth: cached ? cached.depth : 0 };
    if (cached) {
      entry.score = cached.score;
      entry.mate = !!cached.mate;
      entry.bestUci = cached.bestUci || '';
    }
    positions.push(entry);
  }

  // Unique moves only: repeated positions/moves across games are sent once.
  const moves = [];
  const seenMoves = new Set();
  for (const game of coachState.games) {
    for (const move of game.moves) {
      const sig = move.beforeKey + '|' + move.afterKey + '|' + move.uci;
      if (seenMoves.has(sig)) continue;
      seenMoves.add(sig);
      moves.push({ beforeKey: move.beforeKey, afterKey: move.afterKey, uci: move.uci });
    }
  }
  seenMoves.clear();
  const result = await coachRunNativeJob(positions, moves, depth1, depth2, positions.length);
  return result.ok || coachState.stop;
}

async function coachRunNativeJob(positions, moves, depth1, depth2, totalPositions) {
  // Results of an earlier job (from before a reload) come first: the new job
  // overwrites the results file.
  coachMergeNativeResults();

  const job = JSON.stringify({
    depth1,
    depth2,
    dropThreshold: 5,
    workers: coachState.workers || 4,
    positions,
    moves
  });

  let started = false;
  try {
    started = !!coachBridge().coachEngineStart(job);
  } catch (error) {
    started = false;
  }
  if (!started) return { ok: false };

  coachState.nativeOffset = 0;
  const startedAt = performance.now();
  let lastFlushAt = startedAt;
  let status = {};
  let stale = false;
  const rateSamples = [];

  for (;;) {
    await coachWait(1000);
    coachMergeNativeResults();
    try {
      status = JSON.parse(coachBridge().coachEngineStatus() || '{}');
    } catch (error) {
      status = {};
    }
    if (status.error) coachState.nativeError = status.error;

    const elapsed = performance.now() - startedAt;
    const done = status.done || 0;
    const pass1Total = status.pass1Total || positions.length;
    const pass2Total = status.pass2Total || 0;
    const second = status.phase === 'second' || (pass2Total > 0 && done >= pass1Total);
    const passDone = second ? Math.min(pass2Total, Math.max(0, done - pass1Total))
      : Math.min(pass1Total, done);
    const passTotal = second ? pass2Total : pass1Total;
    const overallTotal = pass1Total + pass2Total;

    // Estimate the finish time from the last 20 seconds of actual throughput.
    const now = Date.now();
    rateSamples.push({ at: now, done });
    while (rateSamples.length > 1 && now - rateSamples[0].at > 20000) rateSamples.shift();
    const firstSample = rateSamples[0];
    const span = (now - firstSample.at) / 1000;
    const rate = span >= 3 ? Math.max(0, (done - firstSample.done) / span) : 0;
    const eta = rate > 0 ? '~' + coachClock((overallTotal - done) / rate * 1000) + ' left' : '';

    // Quick check fills the first 65% of the bar, second look the last 35%.
    const pass1Frac = pass1Total ? Math.min(1, done / pass1Total) : 1;
    const pass2Frac = pass2Total ? Math.min(1, Math.max(0, done - pass1Total) / pass2Total) : 0;
    const percent = (pass2Total > 0 || second)
      ? 65 + pass2Frac * 35 : pass1Frac * 65;

    coachSetProgress(
      second ? 'Second look' : 'Quick check',
      coachNumber(passDone) + ' / ' + coachNumber(passTotal) +
        (second ? ' flagged positions' : ' unique positions'),
      percent,
      eta,
      (coachState.workers || 1) + ' engines · ' + coachClock(elapsed)
    );
    if (elapsed - lastFlushAt > 15000) {
      lastFlushAt = elapsed;
      await coachFlushAnalysis();
    }

    // No status update for 90s means the service or its engines died.
    stale = !!(status.running && status.updatedAt &&
      Date.now() - status.updatedAt > 90000);
    if (coachState.stop || !status.running || status.failed || stale) {
      break;
    }
  }

  if (coachState.stop) {
    try { coachBridge().coachEngineStop(); } catch (error) { /* older build */ }
  }
  coachMergeNativeResults(true);
  await coachFlushAnalysis();
  return { ok: !status.failed && !stale };
}

async function coachAnalyze(keys, depth, session) {
  if (coachNativeAvailable() && !coachState.nativeRan && depth === coachState.depth1) {
    coachState.nativeRan = true;
    coachState.engineMode = 'native';
    // One native job runs both passes, so a frozen page cannot stop the run
    // between the first look and the second.
    let used = await coachAnalyzeNative(coachState.depth1, coachState.depth2);
    // If the native job died part-way through, restart from the cached
    // positions: already-evaluated ones are skipped, so no work is repeated.
    for (let attempt = 0; attempt < 2 && !used && !coachState.stop; attempt++) {
      coachSetStatus('Engine paused - restarting where it left off…');
      await coachWait(1200);
      used = await coachAnalyzeNative(coachState.depth1, coachState.depth2);
    }
    if (used) {
      coachState.nativeCompleted = true;
      return;
    }
    if (!coachState.engines.length) {
      coachSetStatus('Native engine unavailable (' + (coachState.nativeError || 'no details') +
        ') - falling back to the slower browser engine.');
      // The browser fallback is memory-heavy: four WASM Stockfish instances
      // on a phone can be slower than two. Cap it.
      const fallbackWorkers = Math.min(2, coachState.workers);
      const loaded = await Promise.all(
        Array.from({ length: fallbackWorkers }, (_, slot) => coachLoadEngine(slot))
      );
      coachState.engines = loaded.filter(Boolean);
      coachState.engineMode = 'browser';
    }
  }

  const queue = keys.slice();
  const attempts = new Map();
  session.done = 0;
  session.total = queue.length;
  session.start = performance.now();
  // Deep searches legitimately take longer; a search that hits this is a
  // wedged engine, not a hard position.
  const timeout = depth >= 13 ? 180000 : 90000;

  const runSlot = async (slot) => {
    while (!coachState.stop) {
      const key = queue.shift();
      if (!key) return;

      const cached = coachState.cache.get(key);
      if (cached && cached.depth >= depth) {
        coachState.cacheHits++;
        session.done++;
        coachTick();
        continue;
      }

      if (!coachState.engines[slot]) {
        coachState.engines[slot] = await coachLoadEngine(slot);
        if (!coachState.engines[slot]) {
          queue.unshift(key);
          return;
        }
      }

      try {
        const result = await coachState.engines[slot].findBestMove(
          coachState.tasks.get(key).fen,
          depth,
          { newGame: false, timeout }
        );
        coachState.cache.set(key, {
          depth: result.depth || depth,
          score: typeof result.score === 'number' ? result.score : 0,
          mate: result.scoreType === 'mate',
          bestUci: result.uci || null,
          pv: Array.isArray(result.pv) ? result.pv : []
        });
        coachState.searches++;
        coachMarkDirty(key);
      } catch (error) {
        coachState.errors++;
        if (coachState.errors <= 3) console.warn('coach search failed', key, error);
        // One retry on a dead worker. A search that timed out is not retried:
        // it would just burn the same timeout again.
        const timedOut = /timed out/i.test(String(error && error.message || ''));
        const tried = attempts.get(key) || 0;
        if (!coachState.stop && !timedOut && tried < 1) {
          attempts.set(key, tried + 1);
          queue.push(key);
          await coachReplaceEngine(slot);
        }
      }
      session.done++;
      coachTick();
    }
  };

  await Promise.all(coachState.engines.map((engine, slot) => runSlot(slot)));
}

function coachTick() {
  const now = performance.now();
  if (now - coachState.tickAt < 150) return;
  coachState.tickAt = now;
  coachRenderProgress();
}

function coachRenderProgress() {
  const pass1 = coachState.pass1;
  const pass2 = coachState.pass2;
  if (!pass1) return;

  let done = pass1.done;
  let total = pass1.total;
  let phase = 'Quick check';
  if (pass2) {
    done += pass2.done;
    total += pass2.total;
    phase = 'Second look';
  }

  const elapsed = performance.now() - coachState.analysisStart;
  const rate = done > 0 ? done / (elapsed / 1000) : 0;
  const left = rate > 0 ? (total - done) / rate : 0;

  coachSetStatus(
    phase + ' · ' + coachNumber(done) + ' / ' + coachNumber(total) + ' positions · ' +
    rate.toFixed(1) + ' pos/s · ' + coachClock(elapsed) + ' elapsed · ~' + coachClock(left * 1000) + ' left'
  );

  const el = coachEl();
  if (el.bar) el.bar.style.width = (total ? Math.min(100, (done / total) * 100) : 0).toFixed(1) + '%';
}

// --- Rendering the result --------------------------------------------------

function coachRenderSummary() {
  const el = coachEl();
  if (!el.summary) return;

  if (coachState.classifiedDirty) coachClassify();

  let moves = 0;
  let judged = 0;
  const counts = {};
  for (const tone of COACH_TONES) counts[tone] = 0;
  let accuracySum = 0;
  for (const game of coachState.games) {
    moves += game.moves.length;
    judged += game.judged;
    accuracySum += (game.accuracy || 0) * game.judged;
    for (const label of Object.keys(counts)) counts[label] += game.counts[label];
  }

  el.summary.textContent = '';
  const search = document.createElement('input');
  search.type = 'search';
  search.className = 'coach-input coach-game-search';
  search.placeholder = 'Search opponent';
  search.value = coachState.gameQuery || '';
  search.setAttribute('aria-label', 'Search games by opponent name');
  el.summary.appendChild(search);

  // Accuracy first, big and plain.
  if (judged) {
    const box = document.createElement('div');
    box.className = 'coach-accuracy';
    const value = document.createElement('span');
    value.className = 'coach-accuracy-value';
    value.textContent = (accuracySum / judged).toFixed(0) + '%';
    const label = document.createElement('span');
    label.className = 'coach-accuracy-label';
    label.textContent = 'accuracy over ' + coachNumber(judged) + ' of your moves';
    box.append(value, label);
    el.summary.appendChild(box);
  }

  // The five verdicts, in words rather than symbols. Each one is also a
  // filter for the game list below.
  const chips = document.createElement('div');
  chips.className = 'coach-chips';
  for (const label of COACH_TONES) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'coach-chip coach-chip-' + COACH_LABELS[label].tone +
      (coachState.filter === label ? ' active' : '');
    chip.setAttribute('aria-pressed', String(coachState.filter === label));
    const dot = document.createElement('span');
    dot.className = 'coach-chip-dot';
    const text = document.createElement('span');
    text.textContent = COACH_LABELS[label].text + ' ' + counts[label];
    chip.append(dot, text);
    chip.addEventListener('click', () => {
      coachState.filter = coachState.filter === label ? null : label;
      coachRenderSummary();
    });
    chips.appendChild(chip);
  }
  el.summary.appendChild(chips);

  // The explanation lives behind a summary, so the numbers stay uncluttered.
  const legend = document.createElement('details');
  legend.className = 'coach-legend';
  const legendSummary = document.createElement('summary');
  legendSummary.textContent = 'What do these mean?';
  const legendText = document.createElement('p');
  legendText.textContent =
    'Best: the move Stockfish would have played. Good: a fine move. ' +
    'Inaccuracy: a small slip, about 10% of your win chance lost. ' +
    'Mistake: a clear error, about 20% lost. Blunder: a serious error, 30% or more lost. ' +
    'Accuracy compares your moves with Stockfish and runs from 0 to 100%.';
  legend.append(legendSummary, legendText);
  el.summary.appendChild(legend);

  if (coachState.errors) {
    const errors = document.createElement('p');
    errors.className = 'coach-worst';
    errors.textContent = coachState.errors +
      ' position(s) could not be checked. The rest of the results are unaffected.';
    el.summary.appendChild(errors);
  }

  // Technical details for the people who like them.
  const tech = document.createElement('details');
  tech.className = 'coach-tech';
  const techSummary = document.createElement('summary');
  techSummary.textContent = 'Technical details';
  const techText = document.createElement('p');
  const bits = [
    coachState.games.length + ' games',
    coachNumber(moves) + ' of your moves',
    coachNumber(coachState.tasks.size) + ' unique positions from ' + coachNumber(coachState.references) + ' references'
  ];
  if (coachState.searches) bits.push(coachNumber(coachState.searches) + ' searches');
  if (coachState.cacheHits) bits.push(coachNumber(coachState.cacheHits) + ' cached');
  if (coachState.totalMs) bits.push(coachClock(coachState.totalMs) + ' total');
  if (coachState.loadMs) bits.push('engine load ' + coachClock(coachState.loadMs));
  if (coachState.engineMode) {
    bits.push(coachState.engineMode === 'native'
      ? 'native engine ×' + (coachState.workers || 1)
      : 'browser engine ×' + (coachState.engines.length || 1));
  }
  bits.push('labels v' + COACH_CLASSIFIER_VERSION);
  techText.textContent = bits.join(' · ');
  tech.append(techSummary, techText);
  el.summary.appendChild(tech);

  // Newest first, like the import. Accuracy is a separate sorted copy used
  // only for the "weakest game" detail below.
  const byAccuracy = [...coachState.games].sort((a, b) => (a.accuracy ?? 101) - (b.accuracy ?? 101));
  const newestFirst = [...coachState.games].sort((a, b) => b.timestamp - a.timestamp);
  const filter = coachState.filter;
  const shown = filter ? newestFirst.filter(game => coachGameTags(game).has(filter)) : newestFirst;

  if (filter) {
    const note = document.createElement('p');
    note.className = 'coach-filter-note';
    note.textContent = 'Showing ' + shown.length + ' of ' + newestFirst.length + ' games with ' +
      COACH_LABELS[filter].text.toLowerCase() + '. Tap the chip again for all games.';
    el.summary.appendChild(note);
  }

  // Render a small page of rows up front. Creating 500 rows and 500 listeners
  // on a phone stalls the tab for seconds; the rest load on demand.
  const COACH_GAMES_PAGE = 60;
  const list = document.createElement('div');
  list.className = 'coach-games';
  const moreBtn = document.createElement('button');
  moreBtn.type = 'button';
  moreBtn.className = 'coach-saved-btn';
  el.summary.append(list, moreBtn);

  let shownByQuery = shown;
  let rendered = 0;
  const buildRow = (game) => {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'coach-game';
    row.dataset.gameId = game.id;

    const acc = document.createElement('span');
    acc.className = 'coach-game-acc';
    acc.textContent = game.accuracy == null ? '–' : game.accuracy.toFixed(0) + '%';

    const main = document.createElement('span');
    main.className = 'coach-game-main';
    const name = document.createElement('span');
    name.className = 'coach-game-name';
    const opponent = game.color === 'w' ? game.black : game.white;
    name.textContent = (game.color === 'w' ? 'White' : 'Black') + ' vs ' + (opponent || '?');
    const meta = document.createElement('span');
    meta.className = 'coach-game-meta';
    meta.textContent = [game.date, game.time].filter(Boolean).join(' ');
    main.append(name, meta);

    const bad = document.createElement('span');
    bad.className = 'coach-game-bad';
    bad.textContent = game.judged ? coachErrorText(game.counts) : 'not checked yet';

    row.append(acc, main, bad);
    return row;
  };
  const renderMore = () => {
    const frag = document.createDocumentFragment();
    const end = Math.min(shownByQuery.length, rendered + COACH_GAMES_PAGE);
    while (rendered < end) frag.appendChild(buildRow(shownByQuery[rendered++]));
    list.appendChild(frag);
    moreBtn.hidden = rendered >= shownByQuery.length;
    moreBtn.textContent = 'Show more (' + (shownByQuery.length - rendered) + ' remaining)';
  };
  // One listener for all rows instead of one per game.
  list.addEventListener('click', (event) => {
    const row = event.target.closest('.coach-game');
    if (!row || !list.contains(row)) return;
    const game = shownByQuery.find(item => item.id === row.dataset.gameId);
    if (game) coachReviewGame(game);
  });
  moreBtn.addEventListener('click', renderMore);

  const applyQuery = () => {
    const query = String(coachState.gameQuery || '').trim().toLowerCase();
    shownByQuery = query
      ? shown.filter(game => ((game.white || '') + ' ' + (game.black || '')).toLowerCase().indexOf(query) !== -1)
      : shown;
    list.textContent = '';
    rendered = 0;
    renderMore();
  };
  search.addEventListener('input', () => {
    coachState.gameQuery = search.value;
    applyQuery();
  });
  applyQuery();

  // The worst moves of the worst game, as a sanity check on the judgement.
  const worst = byAccuracy.find(game => game.accuracy != null);
  if (worst) {
    const badMoves = worst.moves
      .filter(move => move.label === 'blunder' || move.label === 'mistake')
      .sort((a, b) => (b.drop || 0) - (a.drop || 0))
      .slice(0, 5);
    if (badMoves.length) {
      const detail = document.createElement('p');
      detail.className = 'coach-worst';
      detail.textContent = 'Worst moves in your weakest game: ' + badMoves
        .map(move => move.san + ' (' + COACH_LABELS[move.label].text +
          ', lost ' + Math.round(move.drop) + '%)')
        .join(', ');
      el.summary.appendChild(detail);
    }
  }

  // The profile belongs to the Coach tab; don't compute it while the player
  // is looking at Games.
  const coachTab = document.querySelector('[data-coach-panel="coach"]');
  if (coachTab && coachTab.classList.contains('active')) coachRenderProfile();
  else coachState.profileDirty = true;
}

// "1 blunder · 2 inaccuracies" - the plain-words version of the symbol row.
function coachErrorText(counts) {
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  const parts = [];
  if (counts.blunder) parts.push(plural(counts.blunder, 'blunder', 'blunders'));
  if (counts.mistake) parts.push(plural(counts.mistake, 'mistake', 'mistakes'));
  if (counts.inaccuracy) parts.push(plural(counts.inaccuracy, 'inaccuracy', 'inaccuracies'));
  return parts.length ? parts.join(' · ') : 'no mistakes';
}

// Which verdict filters a game belongs to. Every game has to belong to at
// least one, so an unchecked game lands under Good.
function coachGameTags(game) {
  const tags = new Set();
  if (game.counts) {
    for (const tone of COACH_TONES) {
      if (game.counts[tone] > 0) tags.add(tone);
    }
  }
  if (!tags.size) tags.add('good');
  return tags;
}

// --- Your profile ----------------------------------------------------------
//
// Derived entirely from the saved games' move labels: the openings played,
// the ones that score, where the win chance actually goes, and a daily plan
// built from that. No server and no model.

const COACH_KIND_TEXT = {
  tactics: 'hanging pieces',
  missedWin: 'missed captures',
  opening: 'opening errors',
  endgame: 'endgame technique',
  positional: 'positional slips'
};

const COACH_KIND_FIX = {
  tactics: 'Before every move, check what the opponent can take. Most of your lost win chance is a piece left where it can be captured.',
  missedWin: 'When a capture is on the board, spend five seconds checking it before playing something else.',
  opening: 'Stick to one opening per colour and learn the first ten moves. Most early mistakes come from leaving the book.',
  endgame: 'Train king-and-pawn endgames. Late mistakes cost more than they look.',
  positional: 'Slow down in quiet positions. Your slips come when there is no forcing move to guide you.'
};

function coachSanKey(san) {
  return String(san || '')
    .replace(/[+#!?]+/g, '')
    .replace(/^0-0-0$/, 'O-O-O')
    .replace(/^0-0$/, 'O-O');
}

// The longest opening-book line the game followed, or the PGN's own name.
// The full Lichess theory book names it precisely; the short hand-written
// book is the fallback. Cached on the game: the profile rebuilds often.
function coachOpeningBook() {
  return typeof CHESS_THEORY !== 'undefined' ? CHESS_THEORY : CHESS_OPENINGS;
}

// Theory lines grouped by their first two plies, built once. A thousand games
// against 3,865 lines is otherwise millions of comparisons on every load.
let coachOpeningIndex = null;

function coachOpeningCandidates(plies) {
  if (!coachOpeningIndex) {
    coachOpeningIndex = new Map();
    for (const entry of coachOpeningBook()) {
      const key = entry.moves.slice(0, 2).map(coachSanKey).join(' ');
      const list = coachOpeningIndex.get(key) || [];
      list.push(entry);
      coachOpeningIndex.set(key, list);
    }
  }
  const key = plies.slice(0, 2).map(ply => coachSanKey(ply.san)).join(' ');
  return coachOpeningIndex.get(key) || [];
}

function coachGameOpening(game) {
  if (game._opening) return game._opening;
  let best = null;
  for (const entry of coachOpeningCandidates(game.plies)) {
    if (entry.moves.length > game.plies.length) continue;
    if (entry.moves.length <= (best ? best.moves.length : 0)) continue;
    let matches = true;
    for (let i = 0; i < entry.moves.length; i++) {
      if (coachSanKey(game.plies[i].san) !== coachSanKey(entry.moves[i])) {
        matches = false;
        break;
      }
    }
    if (matches) best = entry;
  }
  game._opening = best ? best.name : (game.opening || 'Other opening');
  return game._opening;
}

// The name after the first few moves only. The full book names by move order,
// so a Nimzo-Larsen set-up can deepen into a Réti line and keep the Réti name
// at the deepest match; this is what it started as.
function coachGameOpeningEarly(game) {
  if (game._openingEarly) return game._openingEarly;
  let best = null;
  for (const entry of coachOpeningCandidates(game.plies)) {
    if (entry.moves.length > 6 || entry.moves.length > game.plies.length) continue;
    if (best && entry.moves.length <= best.moves.length) continue;
    let matches = true;
    for (let i = 0; i < entry.moves.length; i++) {
      if (coachSanKey(game.plies[i].san) !== coachSanKey(entry.moves[i])) {
        matches = false;
        break;
      }
    }
    if (matches) best = entry;
  }
  game._openingEarly = best ? best.name : '';
  return game._openingEarly;
}

function coachOpeningFamily(name) {
  return String(name || '').split(':')[0].trim();
}

// A theory line by name, from the full book first. There are many entries
// sharing a name (Zukertort Opening appears at one ply and at eight), so the
// deepest one is used: that is what makes practice a real line.
function coachTheoryEntry(name) {
  const book = coachOpeningBook();
  let best = null;
  for (const entry of book) {
    if (entry.name !== name) continue;
    if (!best || entry.moves.length > best.moves.length) best = entry;
  }
  if (best) return best;
  return CHESS_OPENINGS.find(entry => entry.name === name) || null;
}

function coachGameOutcome(game) {
  const won = game.color === 'w' ? '1-0' : '0-1';
  const lost = game.color === 'w' ? '0-1' : '1-0';
  if (game.result === won) return 'win';
  if (game.result === lost) return 'loss';
  if (game.result === '1/2-1/2' || game.result === '½-½') return 'draw';
  return null;
}

function coachOpeningScore(entry) {
  if (!entry || !entry.games) return 0;
  return (entry.wins + entry.draws * 0.5) / entry.games;
}

// Where a mistake happened: the opening, once queens and most pieces are
// gone the endgame, everything between is the middlegame.
function coachPhaseOf(move) {
  if (move.plyIndex < 16) return 'opening';
  try {
    const state = chessFromFen(move.afterFen);
    let material = 0;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const piece = state.board[r][c];
        if (!piece || piece.t === 'k' || piece.t === 'p') continue;
        material += { q: 9, r: 5, b: 3, n: 3 }[piece.t] || 0;
      }
    }
    if (material <= 12) return 'endgame';
  } catch (error) { /* keep the middlegame */ }
  return 'middlegame';
}

// Why a move was bad, in broad terms, from what the engine wanted next.
function coachWeaknessKind(move, phase) {
  if (phase === 'opening') return 'opening';
  const before = coachState.cache.get(move.beforeKey);
  const after = coachState.cache.get(move.afterKey);
  try {
    // The opponent's best answer captures one of our pieces.
    if (after && after.bestUci) {
      const state = chessFromFen(move.afterFen);
      const to = coachSquare(after.bestUci.slice(2, 4));
      if (state.board[to.r][to.c]) return 'tactics';
    }
    // The engine's move was a capture and we did not play it.
    if (before && before.bestUci && before.bestUci !== move.uci) {
      const state = chessFromFen(move.fen);
      const to = coachSquare(before.bestUci.slice(2, 4));
      if (state.board[to.r][to.c]) return 'missedWin';
    }
  } catch (error) { /* fall through */ }
  if (phase === 'endgame') return 'endgame';
  return 'positional';
}

function coachBuildProfile() {
  const games = coachState.games.filter(game => game.judged > 0);
  if (!games.length) return null;

  const openings = new Map();
  const kinds = {};
  for (const kind of Object.keys(COACH_KIND_TEXT)) kinds[kind] = { kind, count: 0, drop: 0 };
  const phases = { opening: 0, middlegame: 0, endgame: 0 };
  const firstSlips = [];
  let captures = 0;
  let checks = 0;
  let moveCount = 0;

  for (const game of games) {
    const name = coachGameOpening(game);
    const entry = openings.get(name) || { name, games: 0, wins: 0, draws: 0, losses: 0, early: '' };
    entry.games++;
    if (!entry.early) {
      const early = coachGameOpeningEarly(game);
      if (early && coachOpeningFamily(early) !== coachOpeningFamily(name)) entry.early = early;
    }
    const outcome = coachGameOutcome(game);
    if (outcome === 'win') entry.wins++;
    else if (outcome === 'draw') entry.draws++;
    else if (outcome === 'loss') entry.losses++;
    openings.set(name, entry);

    let first = null;
    for (const move of game.moves) {
      if (!move.label) continue;
      moveCount++;
      if (move.san.indexOf('x') !== -1) captures++;
      if (/[+#]/.test(move.san)) checks++;
      if (move.label === 'best' || move.label === 'good') continue;

      const phase = coachPhaseOf(move);
      const kind = coachWeaknessKind(move, phase);
      const drop = Math.max(0, move.drop || 0);
      phases[phase] += drop;
      kinds[kind].count++;
      kinds[kind].drop += drop;
      if (first == null) first = Math.floor(move.plyIndex / 2) + 1;
    }
    if (first != null) firstSlips.push(first);
  }

  const openingList = [...openings.values()].sort((a, b) => b.games - a.games);
  const scored = openingList
    .filter(entry => entry.games >= 2)
    .sort((a, b) => coachOpeningScore(b) - coachOpeningScore(a) || b.games - a.games);

  const kindList = Object.values(kinds)
    .filter(entry => entry.count > 0)
    .sort((a, b) => b.drop - a.drop);

  const phaseList = Object.entries(phases).sort((a, b) => b[1] - a[1]);

  firstSlips.sort((a, b) => a - b);
  const median = firstSlips.length ? firstSlips[Math.floor(firstSlips.length / 2)] : null;

  return {
    games: games.length,
    favourite: openingList[0] || null,
    bestOpening: scored[0] || null,
    allOpenings: openingList,
    openingCount: openingList.length,
    weakest: kindList[0] || null,
    phase: phaseList[0] && phaseList[0][1] > 0 ? phaseList[0][0] : null,
    phaseLoss: phaseList[0] ? phaseList[0][1] : 0,
    medianSlip: median,
    captureRate: moveCount ? captures / moveCount : 0,
    checkRate: moveCount ? checks / moveCount : 0
  };
}

function coachPlanKey(day) {
  return 'coach_daily_' + day + '_' + String(coachState.username || 'guest').toLowerCase();
}

function coachDailyPlan(profile) {
  const day = new Date().toISOString().slice(0, 10);
  const key = coachPlanKey(day);

  const pool = [];
  const openingName = coachNextOpeningName();
  if (openingName) {
    pool.push({
      text: 'Practice ' + openingName + ' and keep it clean.',
      action: 'drill',
      opening: openingName
    });
  }
  if (profile.bestOpening) {
    pool.push({
      text: 'Revisit ' + profile.bestOpening.name + ' - your best-scoring opening.',
      action: 'drill',
      opening: profile.bestOpening.name
    });
  }
  if (profile.weakest) {
    pool.push({
      text: 'Find the better move in 3 moments that cost you win chance (' +
        COACH_KIND_TEXT[profile.weakest.kind] + ').',
      action: 'review',
      kind: profile.weakest.kind
    });
  }
  if (profile.phase) {
    pool.push({
      text: 'Slow down in the ' + profile.phase + ', where most of your win chance goes.',
      action: 'review',
      phase: profile.phase
    });
  }
  pool.push({ text: 'Replay your worst game of the week move by move.', action: 'review', worst: true });

  // A stable pick for the day: same list until tomorrow.
  let seed = parseInt(coachHash(day + '|' + (coachState.username || '')), 36) || 1;
  const tasks = [];
  const available = pool.slice();
  while (tasks.length < 3 && available.length) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    const picked = available.splice(seed % available.length, 1)[0];
    tasks.push({ ...picked, done: false });
  }

  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(key) || 'null'); } catch (error) { saved = null; }
  if (Array.isArray(saved)) {
    saved.forEach((done, index) => { if (tasks[index]) tasks[index].done = !!done; });
  }
  return { day, key, tasks };
}

// The worst analyzed move matching a task, used to jump straight to it.
function coachFindWorstMoment(filter) {
  if (filter.worst) {
    const sorted = [...coachState.games].sort((a, b) => (a.accuracy ?? 101) - (b.accuracy ?? 101));
    const game = sorted.find(entry => entry.judged > 0);
    if (game) {
      let bad = null;
      for (const move of game.moves) {
        if (!move.label || move.label === 'best' || move.label === 'good') continue;
        if (!bad || (move.drop || 0) > (bad.drop || 0)) bad = move;
      }
      if (bad) return { game, move: bad, drop: bad.drop };
    }
    return null;
  }

  let worst = null;
  for (const game of coachState.games) {
    for (const move of game.moves) {
      if (!move.label || move.label === 'best' || move.label === 'good') continue;
      const phase = coachPhaseOf(move);
      const kind = coachWeaknessKind(move, phase);
      if (filter.kind && kind !== filter.kind) continue;
      if (filter.phase && phase !== filter.phase) continue;
      const drop = Math.max(0, move.drop || 0);
      if (!worst || drop > worst.drop) worst = { game, move, drop };
    }
  }
  return worst;
}

// Runs the action behind a daily task. The board is the coach: it opens the
// exact move and names the better one, or starts an opening drill.
function coachRunTask(task) {
  if (!task || !task.action) return;
  if (task.action === 'drill') {
    const entry = coachPracticeEntry(task.opening);
    if (entry) coachStartDrill(entry, task.opening);
    return;
  }
  const found = coachFindWorstMoment(task);
  if (!found) {
    coachSetStatus('No saved moment matches that task yet.');
    return;
  }
  coachReviewGame(found.game);
  coachReviewSet(found.move.plyIndex + 1);
}

function coachToggleTask(key, index, done) {
  let saved = [];
  try { saved = JSON.parse(localStorage.getItem(key) || '[]'); } catch (error) { saved = []; }
  if (!Array.isArray(saved)) saved = [];
  saved[index] = done;
  try { localStorage.setItem(key, JSON.stringify(saved)); } catch (error) { /* private mode */ }
  coachRenderProfile();
}

// Ticks the task that started the current review or drill, once it is done.
function coachCompleteTask() {
  const active = coachState.activeTask;
  if (!active) return;
  coachState.activeTask = null;
  coachToggleTask(active.key, active.index, true);
}

// The longest theory line that starts with the same moves as one of your
// games in this opening. Exact-name lookup is not enough: "Nimzo-Larsen
// Attack" only exists at one ply, while the lines you actually reach are
// named as its variations.
function coachPracticeEntry(name) {
  let best = null;
  let bestPrefix = -1;
  for (const game of coachState.games) {
    if (coachGameOpening(game) !== name) continue;
    for (const entry of coachOpeningBook()) {
      const limit = Math.min(entry.moves.length, game.plies.length);
      let prefix = 0;
      while (prefix < limit &&
             coachSanKey(entry.moves[prefix]) === coachSanKey(game.plies[prefix].san)) {
        prefix++;
      }
      if (prefix < 2) continue;
      if (prefix > bestPrefix ||
          (prefix === bestPrefix && entry.moves.length > (best ? best.moves.length : 0))) {
        best = entry;
        bestPrefix = prefix;
      }
    }
  }
  return best || coachTheoryEntry(name);
}

function coachRenderProfile() {
  const el = coachEl();
  if (!el.profile) return;
  const profile = coachBuildProfile();
  el.profile.textContent = '';

  if (!profile) {
    const note = document.createElement('p');
    note.className = 'coach-help';
    note.textContent = 'Analyze at least one of your games and your profile appears here.';
    el.profile.appendChild(note);
    return;
  }

  const row = (label, value) => {
    const line = document.createElement('div');
    line.className = 'coach-profile-row';
    const name = document.createElement('span');
    name.className = 'coach-profile-label';
    name.textContent = label;
    const text = document.createElement('span');
    text.className = 'coach-profile-value';
    text.textContent = value;
    line.append(name, text);
    return line;
  };
  const percent = value => Math.round(value * 100) + '%';
  const program = coachProgram();

  // Level, XP and streak.
  const homeHead = document.createElement('div');
  homeHead.className = 'coach-home-head';
  const level = document.createElement('span');
  level.className = 'coach-level';
  level.textContent = 'Level ' + coachLevel();
  const xp = document.createElement('span');
  xp.className = 'coach-xp';
  xp.textContent = (program.xp || 0) + ' XP';
  const streak = document.createElement('span');
  streak.className = 'coach-streak';
  streak.textContent = '🔥 ' + (program.streak || 0) + ' day' + ((program.streak || 0) === 1 ? '' : 's');
  homeHead.append(level, xp, streak);
  el.profile.appendChild(homeHead);

  // The one next action.
  const weakestTrack = COACH_TRACKS.slice().sort((a, b) => coachTrackMastery(a) - coachTrackMastery(b))[0];
  const nextStep = document.createElement('button');
  nextStep.type = 'button';
  nextStep.className = 'coach-next-step';
  const nextTitle = document.createElement('span');
  nextTitle.className = 'coach-next-title';
  nextTitle.textContent = coachSession.active
    ? coachSession.progress()
    : 'Continue your program · ' + weakestTrack.name;
  const nextSub = document.createElement('span');
  nextSub.className = 'coach-next-sub';
  nextSub.textContent = coachSession.active
    ? 'Tap to bring the session back on screen.'
    : 'Three positions from your own games.';
  nextStep.append(nextTitle, nextSub);
  nextStep.addEventListener('click', () => {
    if (coachSession.active) coachSession.resume();
    else coachSession.start();
  });
  el.profile.appendChild(nextStep);

  // Skill tracks.
  const tracks = document.createElement('div');
  tracks.className = 'coach-tracks';
  for (const track of COACH_TRACKS) {
    const value = coachTrackMastery(track);
    const item = document.createElement('div');
    item.className = 'coach-track';
    const ring = document.createElement('span');
    ring.className = 'coach-ring';
    ring.style.background = 'conic-gradient(#4e8df7 ' + value + '%, rgba(255,255,255,0.08) 0)';
    const inner = document.createElement('span');
    inner.className = 'coach-ring-inner';
    inner.textContent = value + '%';
    ring.appendChild(inner);
    const name = document.createElement('span');
    name.className = 'coach-track-name';
    name.textContent = track.name;
    item.append(ring, name);
    tracks.appendChild(item);
  }
  el.profile.appendChild(tracks);

  // One game a day to review, picked from the last 24 hours.
  const dailyGame = coachBestRecentGame();
  if (dailyGame) {
    const card = document.createElement('div');
    card.className = 'coach-daily-review';
    const title = document.createElement('span');
    title.className = 'coach-daily-title';
    title.textContent = 'Daily review';
    const meta = document.createElement('span');
    meta.className = 'coach-daily-meta';
    const opponent = dailyGame.color === 'w' ? dailyGame.black : dailyGame.white;
    meta.textContent = (dailyGame.accuracy != null ? Math.round(dailyGame.accuracy) + '% · ' : '') +
      (dailyGame.judged || 0) + ' moves · ' +
      (dailyGame.color === 'w' ? 'White' : 'Black') + ' vs ' + (opponent || '?') +
      (dailyGame.date ? ' · ' + dailyGame.date : '');
    const reviewButton = document.createElement('button');
    reviewButton.type = 'button';
    reviewButton.className = 'coach-saved-btn';
    reviewButton.textContent = 'Review';
    reviewButton.addEventListener('click', () => coachReviewGame(dailyGame));
    card.append(title, meta, reviewButton);
    el.profile.appendChild(card);
  }

  // A profile line with a Practice button that starts the drill for that line.
  const practiceRow = (label, value, openingName) => {
    const line = row(label, value);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'coach-saved-btn';
    button.textContent = 'Practice';
    button.addEventListener('click', () => {
      const entry = coachPracticeEntry(openingName);
      if (entry) coachStartDrill(entry, openingName);
      else coachSetStatus('No book line for that opening yet.');
    });
    line.appendChild(button);
    return line;
  };

  if (profile.favourite) {
    el.profile.appendChild(practiceRow('Favourite',
      profile.favourite.name + ' · ' + profile.favourite.games + ' games · ' +
      percent(coachOpeningScore(profile.favourite)) +
      (profile.favourite.early ? ' · starts as ' + profile.favourite.early : ''),
      profile.favourite.name));
  }
  if (profile.bestOpening && profile.favourite && profile.bestOpening.name === profile.favourite.name) {
    el.profile.appendChild(row('Best scoring', 'The same one - your favourite is also your best.'));
  } else if (profile.bestOpening) {
    el.profile.appendChild(practiceRow('Best scoring',
      profile.bestOpening.name + ' · ' + profile.bestOpening.games + ' games · ' +
      percent(coachOpeningScore(profile.bestOpening)), profile.bestOpening.name));
  }

  // The full repertoire, so a "favourite" count can be checked against the
  // rest. Collapsed by default to keep the page short.
  if (profile.allOpenings && profile.allOpenings.length) {
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'coach-saved-btn coach-openings-toggle';
    toggle.textContent = coachState.openingsOpen
      ? 'Hide all openings'
      : 'Show all ' + profile.allOpenings.length + ' openings';
    toggle.addEventListener('click', () => {
      coachState.openingsOpen = !coachState.openingsOpen;
      coachRenderProfile();
    });
    el.profile.appendChild(toggle);

    if (coachState.openingsOpen) {
      const box = document.createElement('div');
      box.className = 'coach-all-openings';
      for (const entry of profile.allOpenings) {
        const line = document.createElement('div');
        line.className = 'coach-opening-row';
        const name = document.createElement('span');
        name.className = 'coach-opening-name';
        name.textContent = entry.name;
        const meta = document.createElement('span');
        meta.className = 'coach-opening-meta';
        meta.textContent = entry.games + ' games · ' + percent(coachOpeningScore(entry)) + ' score';
        line.append(name, meta);
        box.appendChild(line);
      }
      el.profile.appendChild(box);
    }
  }
  if (profile.weakest) {
    el.profile.appendChild(row('Weakness',
      COACH_KIND_TEXT[profile.weakest.kind] + ' · ' + profile.weakest.count + ' times · ' +
      (profile.weakest.drop / Math.max(1, profile.weakest.count)).toFixed(1) +
      '% average win chance lost'));
  }
  if (profile.medianSlip != null) {
    el.profile.appendChild(row('First slip',
      'Your first real slip usually comes around move ' + profile.medianSlip + '.'));
  }
  if (profile.phase) {
    el.profile.appendChild(row('Phase',
      profile.phase + ' · where most of your lost win chance happens.'));
  }
  el.profile.appendChild(row('Style',
    'Captures on ' + percent(profile.captureRate) + ' of your moves and checks on ' +
    percent(profile.checkRate) + ' - ' +
    (profile.captureRate + profile.checkRate > 0.25 ? 'tactical and attacking.' : 'calm and positional.')));

  if (profile.weakest) {
    const fix = document.createElement('p');
    fix.className = 'coach-profile-fix';
    fix.textContent = 'How to fix it: ' + COACH_KIND_FIX[profile.weakest.kind];
    el.profile.appendChild(fix);
  }

  const plan = coachDailyPlan(profile);
  const heading = document.createElement('p');
  heading.className = 'coach-plan-heading';
  heading.textContent = 'Daily plan · ' + plan.day;
  el.profile.appendChild(heading);

  const list = document.createElement('div');
  list.className = 'coach-plan';
  plan.tasks.forEach((task, index) => {
    const line = document.createElement('div');
    line.className = 'coach-plan-task' + (task.done ? ' done' : '');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = task.done;
    box.setAttribute('aria-label', 'Mark this task done');
    box.addEventListener('change', () => coachToggleTask(plan.key, index, box.checked));
    // The text is the action: open the exact moment on the board, or start
    // the opening drill.
    const text = document.createElement('button');
    text.type = 'button';
    text.className = 'coach-plan-text';
    text.textContent = task.text;
    text.addEventListener('click', () => {
      coachState.activeTask = { key: plan.key, index };
      coachRunTask(task);
    });
    line.append(box, text);
    list.appendChild(line);
  });
  el.profile.appendChild(list);
}

// --- Daily review ----------------------------------------------------------
//
// One game a day to review, the way Chess.com picks it: the best game you
// played in the last 24 hours. "Best" is the highest accuracy, then the
// fewest mistakes, then the most recent. It is recomputed every time the
// profile is drawn, so a newly analyzed game updates it.

// How good a game is for the daily review. Accuracy alone would put a
// five-move game at 100% above a 35-move game at 90%; this shrinks a short
// game towards a neutral prior, so the longer game wins.
const COACH_REVIEW_PRIOR = 70;
const COACH_REVIEW_WEIGHT = 10;

function coachReviewScore(game) {
  const moves = Math.max(0, game.judged || 0);
  const accuracy = game.accuracy || 0;
  return (accuracy * moves + COACH_REVIEW_PRIOR * COACH_REVIEW_WEIGHT) /
    (moves + COACH_REVIEW_WEIGHT);
}

function coachBestRecentGame() {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  const pool = coachState.games.filter(game =>
    game.judged >= 5 && (game.timestamp || 0) >= cutoff);
  if (!pool.length) return null;
  pool.sort((a, b) =>
    coachReviewScore(b) - coachReviewScore(a) ||
    (b.accuracy || 0) - (a.accuracy || 0) ||
    (a.counts.blunder + a.counts.mistake) - (b.counts.blunder + b.counts.mistake) ||
    (b.timestamp || 0) - (a.timestamp || 0));
  return pool[0];
}


// --- The coach page --------------------------------------------------------

// Opens the coach page. If nothing is loaded yet, the most recent saved
// account comes back automatically instead of making the player tap Open
// every time.
async function coachOpenPage() {
  coachEndReview();
  const el = coachEl();
  if (el.panel) el.panel.classList.add('active');
  coachRefreshPowerStatus();

  if (coachState.running || coachState.games.length) {
    coachRefreshSaved();
    return;
  }
  try {
    const accounts = await coachStoreAll('accounts');
    coachRefreshSaved(accounts);
    if (!accounts.length) return;
    accounts.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
    coachLoadAccount(accounts[0]);
  } catch (error) { /* no storage: the page still works */ }
}

function coachClosePage() {
  coachUnmountPieces();
  const el = coachEl();
  if (el.panel) el.panel.classList.remove('active');
}

// --- Reviewing a game on the board -----------------------------------------

function coachReviewGame(game) {
  if (coachState.running || !game || !game.plies.length) return;
  if (!chessGame.startReview(game)) {
    coachSetStatus('Finish the current game before reviewing an imported one.');
    return;
  }
  coachState.review = { game, ply: 0 };
  coachRenderReview();
  document.querySelectorAll('.coach-game').forEach(row => {
    row.classList.toggle('selected', row.dataset.gameId === game.id);
  });
  coachClosePage();
  const board = document.getElementById('chessboard');
  if (board && board.scrollIntoView) board.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function coachEndReview() {
  if (!coachState.review) return;
  coachState.review = null;
  chessGame.endReview();
  coachRenderReview();
  document.querySelectorAll('.coach-game.selected').forEach(row => row.classList.remove('selected'));
}

function coachReviewSet(ply) {
  const review = coachState.review;
  if (!review) return;
  review.ply = Math.max(0, Math.min(review.game.plies.length, ply));
  coachRenderReview();
}

// Turns the move currently shown in a review into an exercise. Useful on its
// own, and the shortest path from "I blundered here" to practising it.
function coachTrainCurrent() {
  const review = coachState.review;
  if (!review) return;
  const index = review.ply - 1;
  if (index < 0) return;
  const move = review.game.moves.find(entry => entry.plyIndex === index);
  if (!move || !move.label || move.label === 'best' || move.label === 'good') {
    coachSetStatus('Play a move that lost win chance, then train it.');
    return;
  }
  const before = coachState.cache.get(move.beforeKey);
  if (!before || !before.bestUci) {
    coachSetStatus('No best move stored for this position yet.');
    return;
  }
  coachExercise.start({
    key: move.beforeKey + '|' + before.bestUci,
    fen: move.fen,
    bestUci: before.bestUci,
    playedUci: move.uci,
    san: move.san,
    label: move.label,
    drop: Math.round(move.drop || 0),
    theme: coachWeaknessKind(move, coachPhaseOf(move)),
    phase: coachPhaseOf(move),
    game: review.game,
    ply: move.plyIndex
  });
}

function coachReviewGo(delta) {
  if (!coachState.review) return;
  coachReviewSet(coachState.review.ply + delta);
}

function coachRenderReview() {
  const el = coachEl();
  if (!el.review) return;
  const review = coachState.review;
  if (!review) {
    el.review.hidden = true;
    if (el.term) el.term.hidden = true;
    coachShowArrow(null);
    coachUpdateNav();
    coachUpdateEval();
    return;
  }

  const game = review.game;
  let judged = null;
  let mark = null;
  if (review.ply > 0) {
    const index = review.ply - 1;
    judged = game.moves.find(move => move.plyIndex === index) || null;
    if (judged && judged.label) {
      mark = {
        from: coachSquare(judged.uci.slice(0, 2)),
        to: coachSquare(judged.uci.slice(2, 4)),
        tone: judged.label
      };
    }
  }

  // The board draws the move and its colour; the verdict pops over it below.
  chessGame.setReviewPly(review.ply, mark);

  el.review.hidden = false;
  el.reviewTitle.textContent = (game.color === 'w' ? 'White' : 'Black') + ' vs ' +
    (game.color === 'w' ? game.black : game.white) + (game.date ? ' · ' + game.date : '');

  let note = 'Starting position. Use ▶ to step through the game.';
  if (review.ply > 0) {
    const index = review.ply - 1;
    const ply = game.plies[index];
    note = Math.ceil(review.ply / 2) + (ply.side === 'w' ? '. ' : '... ') + ply.san;
    if (judged && judged.label) {
      note += ' · ' + COACH_LABELS[judged.label].text;
      if (typeof judged.drop === 'number') {
        const delta = Math.round(judged.drop);
        note += delta > 0
          ? ' (lost ' + delta + '% win chance)'
          : delta < 0 ? ' (gained ' + (-delta) + '%)' : '';
      }
      const betterUci = coachBetterUci(judged);
      if (betterUci) {
        const better = coachSanOfUci(judged.fen, betterUci);
        if (better) note += ' · Stockfish preferred ' + better;
      }
    }
  }
  el.reviewNote.textContent = note;

  if (el.term) {
    if (judged && judged.label) {
      const tone = COACH_LABELS[judged.label].tone;
      // Restart the pop animation even when two moves in a row share a term.
      el.term.style.animation = 'none';
      void el.term.offsetWidth;
      el.term.style.animation = '';
      el.term.className = 'coach-review-term term-' + tone;
      // Sit on the move's destination square, above it unless that would go
      // off the top of the board. The board is turned when the player had
      // Black, so the square's visual position is mirrored too.
      const flip = game.color === 'b';
      const row = flip ? 7 - mark.to.r : mark.to.r;
      const col = flip ? 7 - mark.to.c : mark.to.c;
      el.term.style.left = ((col + 0.5) / 8 * 100).toFixed(2) + '%';
      el.term.style.top = ((row + 0.5) / 8 * 100).toFixed(2) + '%';
      el.term.classList.toggle('term-below', row < 2);
      el.term.textContent = COACH_LABELS[judged.label].text;
      el.term.hidden = false;
    } else {
      el.term.hidden = true;
    }
  }

  // Arrow to the move Stockfish would have played instead, when it disagreed
  // and the played move was worse than good.
  let arrow = null;
  if (judged && judged.label && judged.label !== 'best' && judged.label !== 'good') {
    const betterUci = coachBetterUci(judged);
    if (betterUci) {
      arrow = {
        from: coachSquare(betterUci.slice(0, 2)),
        to: coachSquare(betterUci.slice(2, 4))
      };
    }
  }
  coachShowArrow(arrow);
  coachUpdateNav();
  coachUpdateEval();

  // Reaching the end of the game counts the task as done.
  if (review.ply >= game.plies.length) coachCompleteTask();
}

// Whether the board is currently turned, whichever mode owns it. Review,
// opening drills and exercises each flip it for a player who had Black.
function coachBoardFlipped() {
  if (coachState.review) return coachState.review.game.color === 'b';
  if (coachExercise.active && coachExercise.exercise) return coachExercise.exercise.game.color === 'b';
  if (coachDrill.active) return coachDrill.side === 'b';
  return false;
}

// Geometry of one arrow in viewBox units.
function coachArrowGeometry(arrow) {
  const flip = coachBoardFlipped();
  const point = square => ({
    x: (flip ? 7 - square.c : square.c) + 0.5,
    y: (flip ? 7 - square.r : square.r) + 0.5
  });
  const from = point(arrow.from);
  const to = point(arrow.to);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  const ux = dx / length;
  const uy = dy / length;
  // Perpendicular, for the width of the shaft and the head.
  const px = -uy;
  const py = ux;

  const headLength = Math.min(length * 0.55, Math.min(0.7, Math.max(0.35, length * 0.3)));
  const headHalf = 0.27;
  const baseX = to.x - ux * headLength;
  const baseY = to.y - uy * headLength;
  const n = value => value.toFixed(3);

  return {
    x1: n(from.x),
    y1: n(from.y),
    x2: n(baseX),
    y2: n(baseY),
    head: [
      n(baseX + px * headHalf) + ',' + n(baseY + py * headHalf),
      n(to.x) + ',' + n(to.y),
      n(baseX - px * headHalf) + ',' + n(baseY - py * headHalf)
    ].join(' ')
  };
}

// Draws one arrow. The shape is a shaft plus a triangular head rather than a
// stroke with a marker, so it scales cleanly with the board.
function coachDrawArrow(svg, shaft, head, shape, arrow) {
  if (!svg || !shaft || !head) return;
  if (!arrow) {
    // SVGElement has no `hidden` property - the attribute is the only thing
    // the [hidden] rule reacts to.
    svg.setAttribute('hidden', '');
    return;
  }
  const geometry = coachArrowGeometry(arrow);
  shaft.setAttribute('x1', geometry.x1);
  shaft.setAttribute('y1', geometry.y1);
  shaft.setAttribute('x2', geometry.x2);
  shaft.setAttribute('y2', geometry.y2);
  head.setAttribute('points', geometry.head);

  // Restart the fade-in even when the same arrow is drawn again.
  if (shape) {
    shape.style.animation = 'none';
    void shape.offsetWidth;
    shape.style.animation = '';
  }
  svg.removeAttribute('hidden');
}

// The green arrow: the move Stockfish preferred.
function coachShowArrow(arrow) {
  const el = coachEl();
  coachDrawArrow(el.arrow, el.arrowShaft, el.arrowHead, el.arrowShape, arrow);
}

// The red arrow: the move that was actually played.
function coachShowArrowAlt(arrow) {
  const el = coachEl();
  coachDrawArrow(el.arrowAlt, el.arrowAltShaft, el.arrowAltHead, null, arrow);
}

// --- The bar under the board ----------------------------------------------
//
// It drives the coach review when one is open, and the current game's move
// history otherwise, so the same controls work everywhere.

function coachNavStep(delta) {
  if (coachState.review) coachReviewGo(delta);
  else chessGame.browseStep(delta);
  coachUpdateNav();
}

function coachNavTo(index) {
  if (coachState.review) coachReviewSet(index);
  else chessGame.browseTo(index === Infinity ? chessGame.history.length - 1 : index);
  coachUpdateNav();
}

function coachUpdateNav() {
  const el = coachEl();
  if (!el.navLabel) return;
  let at = 0;
  let total = 0;
  if (coachState.review) {
    at = coachState.review.ply;
    total = coachState.review.game.plies.length;
  } else if (typeof chessGame !== 'undefined' && chessGame.history) {
    total = Math.max(0, chessGame.history.length - 1);
    at = chessGame.browsing ? chessGame.browseIndex : total;
  }
  el.navLabel.textContent = at + ' / ' + total;
  if (el.navPrev) el.navPrev.disabled = at <= 0;
  if (el.navStart) el.navStart.disabled = at <= 0;
  if (el.navNext) el.navNext.disabled = at >= total;
  if (el.navEnd) el.navEnd.disabled = at >= total;
}

  // The evaluation bar: White's share of the result from the stored evaluation
// of the position on the board. Without one it stays neutral.
function coachUpdateEval() {
  const el = coachEl();
  if (!el.evalFill || !el.evalText) return;

  // A finished game is known from the board itself, no evaluation needed.
  try {
    const status = chessGameStatus(chessGame.state);
    if (status === 'checkmate') {
      const whiteWins = chessGame.state.turn === 'b';
      el.evalFill.style.height = whiteWins ? '100%' : '0%';
      el.evalText.textContent = whiteWins ? '+M' : '-M';
      return;
    }
    if (status === 'stalemate') {
      el.evalFill.style.height = '50%';
      el.evalText.textContent = '½';
      return;
    }
  } catch (error) { /* fall through to the stored evaluation */ }

  let entry = null;
  let sideToMove = 'w';
  try {
    sideToMove = chessGame.state.turn;
    if (coachState.review) {
      entry = coachState.cache.get(coachPositionKey(chessToFen(chessGame.state))) || null;
    }
  } catch (error) {
    entry = null;
  }
  if (!entry) {
    el.evalFill.style.height = '50%';
    el.evalText.textContent = '–';
    return;
  }
  const sideWin = coachWinPercent(entry);
  const whiteWin = sideToMove === 'w' ? sideWin : 100 - sideWin;
  el.evalFill.style.height = Math.max(0, Math.min(100, whiteWin)).toFixed(1) + '%';

  if (entry.mate) {
    const whiteMates = sideToMove === 'w' ? entry.score > 0 : entry.score < 0;
    el.evalText.textContent = (whiteMates ? '+M' : '-M') + Math.abs(entry.score);
  } else {
    const whiteCp = sideToMove === 'w' ? entry.score : -entry.score;
    el.evalText.textContent = (whiteCp >= 0 ? '+' : '') + (whiteCp / 100).toFixed(1);
  }
}

// --- Opening practice ------------------------------------------------------
//
// A daily task can start a drill: a book line is put on the board and you play
// your side of it. A move that leaves the line is refused - and the coach
// names the right one - while the opponent's replies come from the book.

const coachDrill = {
  active: false,
  entry: null,
  side: 'w',
  index: 0,

  start(entry, side, practiceName) {
    if (!entry || !entry.moves.length) return false;
    if (chessGame.duelActive || chessGame.quizActive || chessGame.onlineActive) return false;
    coachEndReview();
    // The name the player saw in their profile, so the session rotation can
    // tell that this opening has been practised.
    coachNoteOpeningPracticed(practiceName || entry.name);

    this.active = true;
    this.entry = entry;
    this.side = side || 'w';
    this.index = 0;
    chessGame.drill = this;

    chessGame.state = chessInitialState();
    chessGame.selected = null;
    chessGame.legalForSelected = [];
    chessGame.moveLog = [];
    chessGame.pendingPromotion = null;
    chessGame._moveLogSignature = null;
    chessGame.updateUI();
    chessGame.render();
    this.applyOrientation();

    const el = coachEl();
    if (el.drill) el.drill.hidden = false;
    if (el.drillTitle) el.drillTitle.textContent = entry.name;
    this.renderProgress();
    this.message('Play the ' + entry.name + ' as ' +
      (this.side === 'w' ? 'White' : 'Black') + '. Wrong moves are refused.');

    if (this.side === 'b') setTimeout(() => this.playBookReply(), 400);
    return true;
  },

  stop() {
    if (!this.active) return;
    this.active = false;
    chessGame.drill = null;
    chessGame.reset();
    const el = coachEl();
    if (el.drill) el.drill.hidden = true;
  },

  // Called by chessGame.reset()/setMode() when the board is taken away.
  cancel() {
    this.active = false;
    const el = coachEl();
    if (el.drill) el.drill.hidden = true;
  },

  // The board hands clicks here while the drill is active.
  onSquare(r, c) {
    const game = chessGame;
    if (game.state.turn !== this.side) return;

    if (!game.selected) {
      const piece = game.state.board[r][c];
      if (!piece || piece.c !== this.side) return;
      game.selected = { r, c };
      game.legalForSelected = chessGenerateLegalMoves(game.state)
        .filter(move => move.from.r === r && move.from.c === c);
      game.render();
      return;
    }

    const move = game.legalForSelected.find(m => m.to.r === r && m.to.c === c);
    if (!move) {
      game.selected = null;
      game.legalForSelected = [];
      game.render();
      return;
    }

    const expected = this.expectedSan();
    const san = chessMoveToSan(move, game.state);
    if (expected && coachSanKey(san) !== coachSanKey(expected)) {
      this.message('Not the line - the book move is ' + expected + '.', true);
      game.selected = null;
      game.legalForSelected = [];
      game.render();
      return;
    }
    this.play(san, move);
  },

  play(san, move) {
    const game = chessGame;
    chessApplyMove(game.state, move);
    game.moveLog.push(san);
    game.selected = null;
    game.legalForSelected = [];
    game._moveLogSignature = null;
    game.updateUI();
    game.render();
    this.applyOrientation();
    this.index++;
    this.renderProgress();
    this.afterMove();
  },

  playBookReply() {
    if (!this.active) return;
    const line = this.entry.moves;
    if (this.index >= line.length) return this.finish();
    const san = line[this.index];
    const move = chessSanToMove(chessGame.state, san);
    if (!move) return this.finish();
    this.play(san, move);
  },

  afterMove() {
    if (!this.active) return;
    const line = this.entry.moves;
    if (this.index >= line.length) return this.finish();
    const turn = this.index % 2 === 0 ? 'w' : 'b';
    if (turn === this.side) {
      this.message('Your move.');
    } else {
      this.message('Book reply: ' + line[this.index] + '…');
      setTimeout(() => this.playBookReply(), 450);
    }
  },

  expectedSan() {
    const line = this.entry.moves;
    if (this.index >= line.length) return null;
    return (this.index % 2 === 0 ? 'w' : 'b') === this.side ? line[this.index] : null;
  },

  applyOrientation() {
    const board = chessGame.boardEl;
    if (!board) return;
    board.classList.remove('otb-flip-black');
    board.classList.toggle('lichess-flip', this.side === 'b');
  },

  renderProgress() {
    const el = coachEl();
    if (el.drillProgress) {
      el.drillProgress.textContent = Math.min(this.index, this.entry.moves.length) +
        ' / ' + this.entry.moves.length;
    }
  },

  finish() {
    this.message('Line complete. Well played.');
    this.renderProgress();
    coachCompleteTask();
    // A drill inside a session hands over to the next item.
    if (coachSession.active) {
      setTimeout(() => { if (coachSession.active) coachSession.next(); }, 900);
    }
  },

  message(text, error) {
    const el = coachEl();
    if (!el.drillNote) return;
    el.drillNote.textContent = text;
    el.drillNote.classList.toggle('error', !!error);
  }
};

// The side the account plays most with this opening, so the drill is the moves
// they would actually have to find.
function coachPreferredSide(name) {
  let white = 0;
  let black = 0;
  for (const game of coachState.games) {
    if (coachGameOpening(game) !== name) continue;
    if (game.color === 'w') white++;
    else black++;
  }
  return black > white ? 'b' : 'w';
}

function coachStartDrill(entry, practiceName) {
  coachClosePage();
  if (!coachDrill.start(entry, coachPreferredSide(entry.name), practiceName)) {
    coachSetStatus('Finish the current game before practicing.');
  }
}


// --- Saved games -----------------------------------------------------------

async function coachRefreshSaved(cachedAccounts) {
  const el = coachEl();
  if (!el.saved) return;
  let accounts = [];
  let failed = false;
  try {
    accounts = cachedAccounts || await coachStoreAll('accounts');
  } catch (error) {
    failed = true;
  }
  accounts.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
  el.saved.textContent = '';
  if (failed) {
    el.saved.textContent = 'Saved games are not available in this browser.';
    return;
  }
  if (!accounts.length) {
    el.saved.textContent = 'No saved games yet. An import is saved automatically.';
    return;
  }
  for (const account of accounts) {
    const row = document.createElement('div');
    row.className = 'coach-saved-row';

    const name = document.createElement('span');
    name.className = 'coach-saved-name';
    name.textContent = (account.source === 'lichess' ? 'Lichess' : 'Chess.com') + ' · ' + account.username;

    const meta = document.createElement('span');
    meta.className = 'coach-saved-meta';
    meta.textContent = (account.games ? account.games.length : account.gameCount || 0) + ' games';

    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'coach-saved-btn';
    open.textContent = 'Open';
    open.addEventListener('click', () => coachLoadAccount(account));

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'coach-saved-btn';
    remove.textContent = '✕';
    remove.setAttribute('aria-label', 'Delete the saved games of ' + account.username);
    remove.addEventListener('click', async () => {
      try {
        await coachDeleteAccount(account);
      } catch (error) { /* nothing to do */ }
      coachRefreshSaved();
      coachRenderProfile();
    });

    row.append(name, meta, open, remove);
    el.saved.appendChild(row);
  }
}

async function coachLoadAccount(account) {
  if (coachState.running) {
    coachSetStatus('Stop the analysis first.');
    return;
  }
  coachEndReview();
  coachSetSource(account.source);
  coachState.username = account.username;
  coachState.program = null;
  const el = coachEl();
  if (el.username) el.username.value = account.username;

  coachState.cache = new Map();
  const cached = await coachRestoreAccount(account);
  if (!coachState.games.length) {
    coachSetStatus('That saved game list could not be read.');
    return;
  }
  coachState.pass1 = { done: coachState.tasks.size, total: coachState.tasks.size, start: 0 };
  coachState.pass2 = null;
  coachState.searches = 0;
  coachState.cacheHits = cached;
  coachState.errors = 0;
  coachState.loadMs = 0;
  coachState.totalMs = 0;
  coachSetStatus('Loaded ' + coachState.games.length + ' saved games, ' + cached +
    ' positions already analyzed. Press Import & analyze to continue.');
  if (el.bar) el.bar.style.width = '100%';
}

// Rebuilds the panel state from a stored account: all its games, their
// positions, and every evaluation already known for them. Returns the number
// of positions restored from storage.
async function coachRestoreAccount(account) {
  if (account.parsed && account.parsed.length) {
    // Cached parsed games: no PGN parsing or move replay on open.
    coachState.pgnText = '';
    const games = account.parsed.slice();
    const parsedIds = new Set(games.map(game => game.id));
    const legacy = (account.games || []).filter(entry => !parsedIds.has(entry.id));
    if (legacy.length) {
      const chunk = legacy.map(entry => entry.pgn).filter(Boolean).join('\n\n');
      if (chunk) games.push(...coachGamesOf(coachParsePgn(chunk), account.username, account.source));
    }
    coachState.games = games.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  } else {
    coachState.pgnText = coachAccountPgn(account);
    coachState.games = coachGamesOf(coachParsePgn(coachState.pgnText), account.username, account.source)
      .sort((a, b) => b.timestamp - a.timestamp);
  }
  if (!coachState.games.length) return 0;
  coachState.tasks = coachBuildTasks(coachState.games);
  const cached = await coachLoadAnalysisCache();
  coachClassify();
  coachRenderSummary();
  // One-time migration of older PGN-only accounts: cache the parsed games in
  // the background so every later open skips the replay.
  if (!(account.parsed && account.parsed.length) && coachState.pgnText) {
    coachSaveAccount().catch(() => { /* storage full: keep using PGN */ });
  }
  return cached;
}


// --- Resume after a stall --------------------------------------------------
//
// The save file lives in IndexedDB, so a reload costs only the searches since
// the last flush. CoachService reloads a frozen WebView and sets a native
// flag; the record below remembers what was running so the fresh page can
// pick it up without asking.

const COACH_RESUME_KEY = 'coach_resume';
const COACH_PENDING_KEY = 'coach_pending';

function coachWriteResumeRecord(depth1, depth2, workers, count) {
  try {
    localStorage.setItem(COACH_RESUME_KEY, JSON.stringify({
      source: coachState.source,
      username: coachState.username,
      count,
      depth1,
      depth2,
      workers,
      at: Date.now()
    }));
  } catch (error) { /* private mode */ }
}

function coachClearResumeRecord() {
  try { localStorage.removeItem(COACH_RESUME_KEY); } catch (error) { /* private mode */ }
}

// Written only when a run is interrupted (Stop, a fetch error, a failed
// engine). Unlike the resume record it survives a normal page load, so the
// player can continue later without downloading the same games again.
function coachWritePendingRecord() {
  if (!coachState.username) return;
  const el = coachEl();
  try {
    localStorage.setItem(COACH_PENDING_KEY, JSON.stringify({
      source: coachState.source,
      username: coachState.username,
      count: coachCountNorm(el.count ? el.count.value : 250),
      workers: el.workers ? el.workers.value : 'auto',
      depth1: coachState.depth1,
      depth2: coachState.depth2,
      at: Date.now()
    }));
  } catch (error) { /* private mode */ }
}

function coachClearPendingRecord() {
  try { localStorage.removeItem(COACH_PENDING_KEY); } catch (error) { /* private mode */ }
}

function coachReadPendingRecord() {
  try {
    const saved = JSON.parse(localStorage.getItem(COACH_PENDING_KEY) || 'null');
    if (!saved || !saved.username) return null;
    if (Date.now() - (saved.at || 0) > 7 * 24 * 60 * 60 * 1000) return null;
    return saved;
  } catch (error) { return null; }
}

function coachRefreshResumeButton() {
  const el = coachEl();
  if (!el.resume) return;
  const pending = coachReadPendingRecord();
  el.resume.hidden = !pending || coachState.running;
  if (pending) el.resume.textContent = 'Resume ' + pending.username;
}

async function coachRunResume() {
  const pending = coachReadPendingRecord();
  if (!pending || coachState.running) return;
  const el = coachEl();
  coachSetSource(pending.source || 'lichess');
  if (el.username) el.username.value = pending.username;
  if (el.count) el.count.value = String(coachCountNorm(pending.count));
  if (el.workers && pending.workers) el.workers.value = String(pending.workers);
  if (el.depth1 && pending.depth1) el.depth1.value = String(pending.depth1);
  if (el.depth2 && pending.depth2) el.depth2.value = String(pending.depth2);
  await coachRun(false, { resume: true });
}

async function coachCheckResume() {
  const bridge = coachBridge();
  let flag = false;
  if (bridge && bridge.coachConsumeResume) {
    try { flag = bridge.coachConsumeResume(); } catch (error) { flag = false; }
  }
  coachRefreshResumeButton();
  if (!flag) return;
  // The player already started a run in this page: the flag was for the
  // frozen page before it, not for this one.
  if (coachState.running || coachState.hasRun) return;

  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(COACH_RESUME_KEY) || 'null'); } catch (error) { saved = null; }
  if (!saved || !saved.username) {
    // Older builds had no resume record: fall back to the incremental update.
    coachRun(true);
    return;
  }
  if (Date.now() - (saved.at || 0) > 12 * 60 * 60 * 1000) return;

  const el = coachEl();
  coachSetSource(saved.source || 'lichess');
  if (el.username) el.username.value = saved.username;
  if (el.count) el.count.value = String(coachCountNorm(saved.count));
  if (el.depth1 && saved.depth1) el.depth1.value = String(saved.depth1);
  if (el.depth2 && saved.depth2) el.depth2.value = String(saved.depth2);
  if (el.workers && saved.workers) el.workers.value = String(saved.workers);
  coachSetStatus('Picking the analysis back up after a reload…');
  coachRun(false, { resume: true });
}

// --- Running ---------------------------------------------------------------

async function coachRun(update, opts) {
  if (coachState.running) return;
  const resume = !!(opts && opts.resume);
  coachState.hasRun = true;
  coachEndReview();
  const el = coachEl();
  const username = (el.username.value || '').trim();
  if (!username) {
    coachSetStatus('Enter a username first.');
    return;
  }

  const count = coachCountNorm(el.count.value);
  const workersMode = el.workers ? el.workers.value : 'auto';
  const workers = coachResolveWorkers(count);
  coachState.workers = workers;
  const depth1 = Math.max(6, Math.min(18, parseInt(el.depth1.value, 10) || 12));
  const depth2 = Math.max(depth1, Math.min(20, parseInt(el.depth2.value, 10) || 16));
  coachSaveSettings(count, workersMode, depth1, depth2);
  coachRefreshAutoNote();
  coachState.depth1 = depth1;
  coachState.depth2 = depth2;
  coachState.nativeRan = false;
  coachState.nativeCompleted = false;
  coachState.nativeError = '';

  coachState.running = true;
  coachState.stop = false;
  coachState.abort = new AbortController();
  coachState.username = username;
  coachState.program = null;
  coachState.pgnText = '';
  coachState.games = [];
  coachState.tasks = new Map();
  coachState.cache = new Map();
  coachState.pass1 = null;
  coachState.pass2 = null;
  coachState.references = 0;
  coachState.searches = 0;
  coachState.cacheHits = 0;
  coachState.errors = 0;
  coachState.filter = null;
  coachState.gameQuery = '';
  coachState.engineMode = '';
  coachState.loadMs = 0;
  coachState.totalMs = 0;
  coachState.partialNote = '';
  el.start.disabled = true;
  el.update.disabled = true;
  if (el.resume) el.resume.hidden = true;
  el.stop.disabled = false;
  el.summary.textContent = '';
  coachSetProgress('Preparing…', 'Getting ready…', 0, '', '');
  coachState.lastNotifyAt = 0;
  coachState.lastNotifyText = '';
  coachForegroundStart(resume ? 'Resuming your analysis…' : 'Fetching games…');
  coachWriteResumeRecord(depth1, depth2, workersMode, count);

  // The service reloads the page when these stop arriving, which is how a
  // frozen WebView is recovered without the player noticing more than a
  // short pause.
  coachState.heartbeat = setInterval(() => {
    const bridge = coachBridge();
    if (!bridge || !bridge.coachHeartbeat) return;
    try { bridge.coachHeartbeat(); } catch (error) { /* older build */ }
  }, 5000);

  const sourceName = coachState.source === 'lichess' ? 'Lichess' : 'Chess.com';
  const started = performance.now();
  coachProgressShow(true);
  let failed = false;

  try {
    // A large import checkpoints completed games to IndexedDB as they stream
    // in, so a dropped connection or a killed app keeps what already arrived.
    const checkpoint = async (partialPgn) => {
      if (coachState.stop) return;
      coachState.pgnText = partialPgn;
      await coachSaveAccount();
      await coachRefreshSaved();
    };
    let text = '';
    if (!resume) {
      let since = 0;
      if (update) {
        let existing = null;
        try { existing = await coachStoreGet('accounts', coachAccountKey()); } catch (error) { /* none saved */ }
        // A minute of overlap: the APIs filter by game time while the stored
        // timestamp comes from a PGN tag, so an exact boundary could miss one.
        since = existing ? coachNewestTimestamp(existing) + 60000 : 0;
      }

      coachSetProgress('Fetching games',
        update ? 'Checking ' + sourceName + ' for new games…'
          : 'Fetching the last ' + count + ' games from ' + sourceName + '…',
        0, '', sourceName);
      const timed = coachTimedSignal(coachState.abort.signal, 45000, Math.max(180000, count * 600));
      try {
        text = coachState.source === 'lichess'
          ? await coachFetchLichess(username, update ? 0 : count, timed.signal, since, checkpoint, timed)
          : await coachFetchChessCom(username, update ? 0 : count, timed.signal, since, checkpoint, timed);
      } catch (error) {
        if (error && error.name === 'AbortError' && timed.timedOut()) {
          throw new Error('The site took too long to answer. Check the connection and try again.');
        }
        throw error;
      } finally {
        timed.dispose();
      }
      // Stop pressed mid-download: whatever arrived is saved below, then the
      // engine starts are skipped.
      if (coachState.stop && !text) return;
    }

    if (!resume) coachSetStatus('Reading the games…');
    const parsed = text ? coachParsePgn(text) : [];
    const fetched = text ? coachGamesOf(parsed, username, coachState.source) : [];
    if (resume || (!fetched.length && update)) {
      const existing = await coachStoreGet('accounts', coachAccountKey()).catch(() => null);
      if (!existing) throw new Error('No saved games for "' + username + '". Import an account first.');
      if (!resume) coachSetStatus('No new games. Finishing the analysis of the saved ones…');
      coachState.cacheHits = await coachRestoreAccount(existing);
    } else if (!fetched.length) {
      throw new Error('No standard games of "' + username + '" were found in the ' + parsed.length + ' fetched.');
    } else {
      // Merge the fetched games into what is already stored - never replace -
      // and, for an update, continue from the merged list so the summary still
      // covers the whole account.
      coachState.pgnText = text;
      await coachSaveAccount();
      await coachRefreshSaved();

      if (update) {
        const merged = await coachStoreGet('accounts', coachAccountKey());
        coachState.cacheHits = await coachRestoreAccount(merged);
      } else {
        // Both APIs are asked for the newest games first, but the account's own
        // games are the only ones kept and each source has its own idea of
        // order. Sorting here makes "newest first" true for both.
        coachState.games = fetched.sort((a, b) => b.timestamp - a.timestamp);
        coachState.tasks = coachBuildTasks(coachState.games);
        // Positions judged before are not searched again.
        coachState.cacheHits = await coachLoadAnalysisCache();
      }
    }
    if (!coachState.games.length) throw new Error('No saved games could be read.');

    if (coachState.stop) return;
    const moveCount = coachState.games.reduce((sum, game) => sum + game.moves.length, 0);
    const checked = coachState.cache.size;
    coachSetProgress('Starting engines',
      (resume ? 'Resuming · ' : '') +
      coachState.games.length + ' games · ' + coachNumber(moveCount) + ' of your moves · ' +
      coachNumber(coachState.tasks.size) + ' unique positions' +
      (resume ? ', ' + coachNumber(checked) + ' already checked' : '') +
      '. Starting ' + workers + ' engine' + (workers === 1 ? '' : 's') +
      (coachState.workersAuto ? ' (auto)' : '') + '…',
      0, '', coachNumber(coachState.tasks.size - checked) + ' to check');

    const loadStart = performance.now();
    if (coachNativeAvailable()) {
      // The native engine lives in the foreground service; a WASM worker is
      // only loaded if it turns out to be unavailable.
      coachState.engines = [];
    } else {
      // Two WASM Stockfish instances is the practical limit on a phone.
      const loaded = await Promise.all(
        Array.from({ length: Math.min(2, workers) }, (_, slot) => coachLoadEngine(slot))
      );
      coachState.engines = loaded.filter(Boolean);
      if (!coachState.engines.length) {
        throw new Error('Stockfish could not start on this device. Close other apps and try again.');
      }
    }
    coachState.loadMs = performance.now() - loadStart;
    if (coachState.stop) return;

    coachState.analysisStart = performance.now();

    coachState.pass1 = { done: 0, total: 0, start: 0 };
    await coachAnalyze([...coachState.tasks.keys()], depth1, coachState.pass1);
    coachClassify();
    await coachFlushAnalysis();

    if (!coachState.stop && !coachState.nativeCompleted) {
      const flagged = [...coachFlaggedKeys()].filter(key => {
        const cached = coachState.cache.get(key);
        return !cached || cached.depth < depth2;
      });
      coachState.pass2 = { done: 0, total: 0, start: 0 };
      await coachAnalyze(flagged, depth2, coachState.pass2);
    }

    coachState.totalMs = performance.now() - started;
    coachRenderSummary();
    if (!coachState.stop) coachClearPendingRecord();
    coachSetProgress(
      coachState.stop ? 'Stopped' : 'Done',
      (coachState.stop ? 'Results so far are saved. Tap Resume to continue.'
        : 'Finished ' + coachState.games.length + ' games in ' + coachClock(coachState.totalMs) + '.') +
      (coachState.partialNote ? ' ' + coachState.partialNote : ''),
      coachState.stop ? undefined : 100,
      '',
      coachState.stop ? coachNumber(coachState.cache.size) + ' positions saved' : 'complete'
    );
    if (coachState.stop && coachEl().bar) coachEl().bar.style.width = '100%';
  } catch (error) {
    if (error && error.name === 'AbortError') {
      coachSetProgress('Stopped', 'Results so far are saved. Tap Resume to continue.',
        undefined, '', coachNumber(coachState.cache.size) + ' positions saved');
    } else {
      failed = true;
      coachSetProgress('Could not finish',
        (error && error.message ? error.message : 'Something went wrong.') +
        ' Tap Resume to try again.', undefined, '', 'progress saved');
    }
    if (coachState.games.length) coachRenderSummary();
  } finally {
    if (coachState.heartbeat) {
      clearInterval(coachState.heartbeat);
      coachState.heartbeat = null;
    }
    // Reaching here means the page is still alive, so there is nothing to
    // resume: only a reload (which never runs this) leaves the record behind.
    coachClearResumeRecord();
    if (coachState.stop || failed) coachWritePendingRecord();
    else coachClearPendingRecord();
    await coachFlushAnalysis();
    coachForegroundStop();
    for (const engine of coachState.engines) {
      if (!engine) continue;
      try { engine.dispose(); } catch (error) { /* already gone */ }
    }
    coachState.engines = [];
    coachState.running = false;
    const controls = coachEl();
    controls.start.disabled = false;
    controls.update.disabled = false;
    controls.stop.disabled = true;
    coachRefreshResumeButton();
    coachRefreshAutoNote();
    coachState.abort = null;
    // The progress area goes away again once the result has been readable
    // for a moment - but stays up when something failed.
    if (!failed) coachProgressHideLater();
  }
}

function coachStop() {
  if (!coachState.running) return;
  coachState.stop = true;
  if (coachState.abort) coachState.abort.abort();
  coachSetProgress('Stopping', 'Saving the results already computed…', undefined, '', '');
}

// --- Wiring ----------------------------------------------------------------

// --- Background protection status -----------------------------------------

// Mirrors Android's Doze exemption state into the panel. Without the
// exemption a wake lock is ignored in Doze, which is exactly how a long run
// silently stops while the screen is off.
function coachRefreshPowerStatus() {
  const el = coachEl();
  if (!el.powerStatus) return;
  const bridge = coachBridge();
  if (!bridge || !bridge.coachBatteryExempt) {
    el.powerStatus.textContent = 'Background protection: managed by Android';
    if (el.powerBtn) el.powerBtn.hidden = true;
    return;
  }
  let exempt = false;
  try { exempt = bridge.coachBatteryExempt(); } catch (error) { exempt = false; }
  el.powerStatus.textContent = exempt
    ? 'Background protection: allowed'
    : 'Background protection: restricted';
  if (el.powerBtn) el.powerBtn.hidden = exempt;
}

function coachRequestPower() {
  const bridge = coachBridge();
  if (!bridge || !bridge.coachRequestBatteryExemption) return;
  try { bridge.coachRequestBatteryExemption(); } catch (error) { /* older build */ }
  setTimeout(coachRefreshPowerStatus, 1500);
}

// =======================================================
// COACH V2 - TRAINING PROGRAM, EXERCISES AND SESSIONS
// =======================================================
//
// The coach turns your analyzed games into a training program:
//   errors  - every judged mistake becomes an exercise position, indexed by
//             theme (hanging pieces, missed captures, opening, endgame...);
//   program - per account, mastery per theme, spaced-repetition boxes, XP and
//             a daily streak, kept in localStorage next to the rest of the UI
//             state;
//   session - one opening drill plus a few exercises, played on the board.
//
// Nothing here needs a new engine search: an exercise is a position from your
// own game with the best move Stockfish already found.

const COACH_TRACKS = [
  { id: 'tactics', name: 'Tactics', themes: ['tactics'] },
  { id: 'openings', name: 'Openings', themes: ['opening'] },
  { id: 'middlegame', name: 'Middlegame', themes: ['positional', 'missedWin'] },
  { id: 'endgame', name: 'Endgame', themes: ['endgame'] }
];

// Days until an exercise comes back, by box. Box 0 is "today".
const COACH_BOX_DAYS = [0, 1, 3, 7, 14, 30];

const COACH_THEME_WHY = {
  tactics: 'Your piece was where the opponent could take it. Before every move, check what they attack.',
  missedWin: 'You had a capture that won material and played something else. Scan captures first.',
  opening: 'You left the opening book here. Develop a piece or castle instead of drifting.',
  endgame: 'Endgames are about activity: the king first, then passed pawns.',
  positional: 'There was a stronger move that improved your pieces. Compare your worst piece with the best square it could reach.'
};

function coachProgramKey() {
  return 'coach_program_' + String(coachState.username || 'guest').toLowerCase();
}

function coachLoadProgram() {
  let program = null;
  try { program = JSON.parse(localStorage.getItem(coachProgramKey()) || 'null'); } catch (error) { program = null; }
  if (!program || typeof program !== 'object') {
    program = { mastery: {}, exercises: {}, xp: 0, streak: 0, lastDay: '', sessions: 0 };
  }
  program.mastery = program.mastery || {};
  program.exercises = program.exercises || {};
  program.openings = program.openings || {};
  coachState.program = program;
  return program;
}

function coachSaveProgram() {
  try {
    localStorage.setItem(coachProgramKey(), JSON.stringify(coachState.program));
  } catch (error) { /* private mode: the program still lives in memory */ }
}

function coachProgram() {
  return coachState.program || coachLoadProgram();
}

function coachLevel() {
  return 1 + Math.floor((coachProgram().xp || 0) / 100);
}

function coachTrackMastery(track) {
  const program = coachProgram();
  let sum = 0;
  for (const theme of track.themes) sum += program.mastery[theme] || 0;
  return Math.round(sum / track.themes.length);
}

// --- Error index ----------------------------------------------------------

// Every judged mistake in the loaded games, one entry per position and best
// move. This is the pool the exercises are drawn from.
function coachErrorIndex() {
  const list = [];
  const seen = new Set();
  for (const game of coachState.games) {
    for (const move of game.moves) {
      if (!move.label || move.label === 'best' || move.label === 'good') continue;
      const before = coachState.cache.get(move.beforeKey);
      if (!before || !before.bestUci) continue;
      const key = move.beforeKey + '|' + before.bestUci;
      if (seen.has(key)) continue;
      seen.add(key);
      const phase = coachPhaseOf(move);
      list.push({
        key,
        fen: move.fen,
        bestUci: before.bestUci,
        playedUci: move.uci,
        san: move.san,
        label: move.label,
        drop: Math.round(move.drop || 0),
        theme: coachWeaknessKind(move, phase),
        phase,
        game,
        ply: move.plyIndex
      });
    }
  }
  return list;
}

// The next exercises: due ones first, then the weakest themes.
function coachPickExercises(count) {
  const program = coachProgram();
  const now = Date.now();
  const pool = coachErrorIndex().map(exercise => {
    const record = program.exercises[exercise.key] || { box: 0, due: 0 };
    exercise.box = record.box || 0;
    exercise.due = record.due || 0;
    exercise.mastery = program.mastery[exercise.theme] || 0;
    return exercise;
  });
  pool.sort((a, b) =>
    (a.due <= now ? 0 : 1) - (b.due <= now ? 0 : 1) ||
    a.box - b.box ||
    a.mastery - b.mastery ||
    b.drop - a.drop);
  return pool.slice(0, count);
}

// Records one exercise: box up or down, mastery of its theme, XP, streak.
function coachRecordExercise(exercise, outcome) {
  const program = coachProgram();
  const record = program.exercises[exercise.key] || { box: 0, due: 0, correct: 0, wrong: 0 };
  const now = Date.now();

  if (outcome === 'correct') {
    record.box = Math.min(COACH_BOX_DAYS.length - 1, (record.box || 0) + 1);
    record.correct = (record.correct || 0) + 1;
    program.mastery[exercise.theme] = Math.min(100, (program.mastery[exercise.theme] || 0) + 12);
    program.xp = (program.xp || 0) + 10;
  } else if (outcome === 'hint') {
    record.correct = (record.correct || 0) + 1;
    program.mastery[exercise.theme] = Math.min(100, (program.mastery[exercise.theme] || 0) + 5);
    program.xp = (program.xp || 0) + 5;
  } else {
    record.box = Math.max(0, (record.box || 0) - 1);
    record.wrong = (record.wrong || 0) + 1;
    program.mastery[exercise.theme] = Math.max(0, (program.mastery[exercise.theme] || 0) - 4);
    program.xp = (program.xp || 0) + 1;
  }
  record.due = now + COACH_BOX_DAYS[Math.min(record.box, COACH_BOX_DAYS.length - 1)] * 24 * 60 * 60 * 1000;
  program.exercises[exercise.key] = record;

  const day = new Date().toISOString().slice(0, 10);
  if (program.lastDay !== day) {
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    program.streak = program.lastDay === yesterday ? (program.streak || 0) + 1 : 1;
    program.lastDay = day;
  }
  coachSaveProgram();
}

// --- Exercise player -------------------------------------------------------

const coachExercise = {
  active: false,
  done: false,
  exercise: null,
  hint: 0,
  tries: 0,

  start(exercise) {
    if (!exercise) return false;
    if (chessGame.duelActive || chessGame.quizActive || chessGame.onlineActive) return false;
    coachEndReview();
    if (coachDrill.active) coachDrill.stop();

    this.active = true;
    this.done = false;
    this.exercise = exercise;
    this.hint = 0;
    this.tries = 0;

    chessGame.drill = this;
    chessGame.state = chessFromFen(exercise.fen);
    chessGame.selected = null;
    chessGame.legalForSelected = [];
    chessGame.moveLog = [];
    chessGame.pendingPromotion = null;
    chessGame._moveLogSignature = null;
    chessGame.updateUI();
    chessGame.render();
    this.applyOrientation();

    const el = coachEl();
    if (el.exercise) el.exercise.hidden = false;
    if (el.exerciseTitle) el.exerciseTitle.textContent = 'Find the better move · ' + COACH_KIND_TEXT[exercise.theme];
    if (el.exerciseHint) el.exerciseHint.hidden = false;
    if (el.exerciseAi) el.exerciseAi.hidden = true;
    if (el.exerciseNext) el.exerciseNext.hidden = true;
    coachShowArrow(null);
    coachShowArrowAlt(null);
    this.message('From your game vs ' + this.opponentName() + '. Find what Stockfish wanted here.');
    const board = document.getElementById('chessboard');
    if (board && board.scrollIntoView) board.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return true;
  },

  opponentName() {
    const game = this.exercise && this.exercise.game;
    if (!game) return 'your opponent';
    const name = game.color === 'w' ? game.black : game.white;
    return name || 'your opponent';
  },

  applyOrientation() {
    const board = chessGame.boardEl;
    if (!board || !this.exercise) return;
    board.classList.remove('otb-flip-black');
    board.classList.toggle('lichess-flip', this.exercise.game.color === 'b');
  },

  onSquare(r, c) {
    if (this.done) return;
    const game = chessGame;
    const turn = game.state.turn;
    if (turn !== this.exercise.game.color) return;

    if (!game.selected) {
      const piece = game.state.board[r][c];
      if (!piece || piece.c !== turn) return;
      game.selected = { r, c };
      game.legalForSelected = chessGenerateLegalMoves(game.state)
        .filter(move => move.from.r === r && move.from.c === c);
      game.render();
      return;
    }

    const move = game.legalForSelected.find(m => m.to.r === r && m.to.c === c);
    if (!move) {
      game.selected = null;
      game.legalForSelected = [];
      game.render();
      return;
    }

    const uci = chessMoveToUci(move);
    const state = chessFromFen(this.exercise.fen);
    const san = chessMoveToSan(move, state);

    if (uci === this.exercise.bestUci) {
      this.solved(san);
      return;
    }

    this.tries++;
    coachBuzz([15, 40, 15]);
    game.selected = null;
    game.legalForSelected = [];
    game.render();
    this.message(this.tries >= 2
      ? 'Not that one. Tap Hint for a nudge.'
      : 'Not the best. Try again - look at every check and capture.', true);
  },

  solved(san) {
    coachBuzz(25);
    // The board stays on the exercise position so both arrows line up:
    // green for Stockfish's move, red for the one actually played.
    coachShowArrow({
      from: coachSquare(this.exercise.bestUci.slice(0, 2)),
      to: coachSquare(this.exercise.bestUci.slice(2, 4))
    });
    coachShowArrowAlt({
      from: coachSquare(this.exercise.playedUci.slice(0, 2)),
      to: coachSquare(this.exercise.playedUci.slice(2, 4))
    });
    this.message('Correct - ' + san + ' was the move (green). In the game you played ' +
      this.exercise.san + ' (red). ' + (COACH_THEME_WHY[this.exercise.theme] || ''));
    this.finish(this.tries === 0 && this.hint === 0 ? 'correct' : 'hint');
  },

  hintAction() {
    if (this.done || !this.exercise) return;
    this.hint++;
    if (this.hint === 1) {
      this.message('Look for captures, checks and threats first.');
    } else if (this.hint === 2) {
      this.message('The best move starts from ' + this.exercise.bestUci.slice(0, 2) + '.');
    } else {
      coachBuzz(50);
      const best = coachSanOfUci(this.exercise.fen, this.exercise.bestUci);
      this.message('The best move was ' + (best || this.exercise.bestUci) + ' (green). ' +
        'You played ' + this.exercise.san + ' (red). ' +
        (COACH_THEME_WHY[this.exercise.theme] || ''), true);
      coachShowArrow({
        from: coachSquare(this.exercise.bestUci.slice(0, 2)),
        to: coachSquare(this.exercise.bestUci.slice(2, 4))
      });
      coachShowArrowAlt({
        from: coachSquare(this.exercise.playedUci.slice(0, 2)),
        to: coachSquare(this.exercise.playedUci.slice(2, 4))
      });
      this.finish(this.tries === 0 ? 'hint' : 'wrong');
    }
  },

  finish(outcome) {
    if (this.done) return;
    this.done = true;
    coachRecordExercise(this.exercise, outcome);
    const el = coachEl();
    if (el.exerciseHint) el.exerciseHint.hidden = true;
    if (el.exerciseAi && coachAiAvailable()) el.exerciseAi.hidden = false;
    if (el.exerciseNext) el.exerciseNext.hidden = false;
  },

  close() {
    this.active = false;
    this.done = false;
    chessGame.drill = null;
    chessGame.reset();
    coachShowArrow(null);
    coachShowArrowAlt(null);
    const el = coachEl();
    if (el.exercise) el.exercise.hidden = true;
  },

  message(text, error) {
    const el = coachEl();
    if (!el.exerciseNote) return;
    el.exerciseNote.textContent = text;
    el.exerciseNote.classList.toggle('error', !!error);
  }
};

function coachExerciseNext() {
  coachExercise.close();
  if (coachSession.active) coachSession.next();
  else coachRenderProfile();
}

// --- Optional AI explanation ----------------------------------------------
//
// The offline text is always there. When the pet's OpenRouter key is saved,
// the same explanation can be rewritten in plain language. Only the position
// and the verdict are sent, never the account.

function coachAiAvailable() {
  const bridge = coachBridge();
  return !!(bridge && typeof bridge.askPet === 'function');
}

// Routes the pet's reply callback by request id, leaving the pet's own
// handler in place for everything else.
function coachInstallAiRoute() {
  if (coachState.aiRouted) return;
  coachState.aiRouted = true;
  const previous = window.onPetReply;
  window.onPetReply = function (requestId, text, isError) {
    if (String(requestId).indexOf('coach-') === 0 && coachState.aiPending.has(requestId)) {
      const target = coachState.aiPending.get(requestId);
      coachState.aiPending.delete(requestId);
      target.textContent = isError
        ? 'The AI could not be reached. The explanation above still applies.'
        : text;
      const button = document.getElementById('coach-exercise-ai');
      if (button) button.disabled = false;
      return;
    }
    if (typeof previous === 'function') return previous.apply(this, arguments);
  };
}

function coachAskAi(prompt, target) {
  const bridge = coachBridge();
  if (!bridge || typeof bridge.askPet !== 'function') return false;
  coachInstallAiRoute();
  const requestId = 'coach-' + Date.now() + '-' + Math.random().toString(36).slice(2);
  const messages = [
    {
      role: 'system',
      content: 'You are a concise chess coach for an improving club player. ' +
        'Explain in two short sentences, in plain language. Do not invent moves or lines.'
    },
    { role: 'user', content: prompt }
  ];
  coachState.aiPending.set(requestId, target);
  try {
    bridge.askPet(requestId, 'openai/gpt-4o-mini', JSON.stringify(messages));
  } catch (error) {
    coachState.aiPending.delete(requestId);
    return false;
  }
  return true;
}

function coachExplainExercise() {
  const exercise = coachExercise.exercise;
  const el = coachEl();
  if (!exercise || !el.exerciseAi || !el.exerciseAiText) return;
  const best = coachSanOfUci(exercise.fen, exercise.bestUci);
  const prompt = 'In this position I played ' + exercise.san + ', graded ' +
    COACH_LABELS[exercise.label].text.toLowerCase() + '. Stockfish preferred ' +
    (best || exercise.bestUci) + '. FEN: ' + exercise.fen +
    '. Why does the better move work, and what should I look for next time?';
  // The answer goes in its own wrapped paragraph, never inside the button:
  // a long line there would push the Next button off screen.
  el.exerciseAiText.hidden = false;
  el.exerciseAiText.textContent = 'Thinking…';
  el.exerciseAi.disabled = true;
  if (!coachAskAi(prompt, el.exerciseAiText)) {
    el.exerciseAiText.textContent = 'The AI is not available right now.';
    el.exerciseAi.disabled = false;
  }
}

// --- Session ---------------------------------------------------------------

const coachSession = {
  active: false,
  items: [],
  index: 0,

  start() {
    const exercises = coachPickExercises(3);
    if (!exercises.length) {
      coachSetStatus('Analyze a game first - exercises come from your own mistakes.');
      coachOpenPage();
      return;
    }
    // Openings belong to the daily plan; the program session is only the
    // personalised positions from the player's own games.
    this.items = exercises.map(exercise => ({ type: 'exercise', exercise }));
    this.index = -1;
    this.active = true;
    this.next();
  },

  next() {
    if (!this.active) return;
    this.index++;
    if (this.index >= this.items.length) {
      this.active = false;
      coachSetStatus('Session complete - your program is updated.');
      coachRenderProfile();
      return;
    }
    coachRenderProfile();
    const item = this.items[this.index];
    // Straight to the board, like the daily plan does.
    coachClosePage();
    if (item.type === 'opening') coachDrill.start(item.entry, coachPreferredSide(item.entry.name), item.practiceName);
    else coachExercise.start(item.exercise);
  },

  stop() {
    if (!this.active) return;
    this.active = false;
    this.index = 0;
    this.items = [];
    coachRenderProfile();
  },

  // Brings the current item back after the coach page was opened over it.
  resume() {
    if (!this.active) return;
    const item = this.items[this.index];
    if (!item) return;
    coachClosePage();
    // The item is still on the board behind the page: restarting it would
    // replay the same opening from move one, which is exactly what made the
    // session feel repetitive.
    if (item.type === 'opening' && coachDrill.active) return;
    if (item.type === 'exercise' && coachExercise.active) return;
    if (item.type === 'opening') coachDrill.start(item.entry, coachPreferredSide(item.entry.name), item.practiceName);
    else coachExercise.start(item.exercise);
  },

  progress() {
    if (!this.active) return '';
    return 'Session ' + Math.min(this.index + 1, this.items.length) + ' / ' + this.items.length;
  }
};

// The opening for the session's warm-up. A simple turn counter over your ten
// most played openings guarantees a different one each session - name-based
// bookkeeping kept missing because profile and book names differ.
function coachNextOpeningName() {
  const counts = new Map();
  for (const game of coachState.games) {
    const name = coachGameOpening(game);
    const entry = counts.get(name) || { name, games: 0 };
    entry.games++;
    counts.set(name, entry);
  }
  const list = [...counts.values()].sort((a, b) => b.games - a.games).slice(0, 10);
  if (!list.length) return null;
  const turn = coachProgram().openingTurn || 0;
  return list[turn % list.length].name;
}

// Remember that an opening was practised, and advance the rotation so the
// next opening task or drill uses a different line.
function coachNoteOpeningPracticed(name) {
  if (!name) return;
  const program = coachProgram();
  program.openings = program.openings || {};
  program.openings[name] = Date.now();
  program.openingTurn = (program.openingTurn || 0) + 1;
  coachSaveProgram();
}


// --- Small conveniences ----------------------------------------------------

function coachOnChessPage() {
  const page = document.getElementById('page-chess');
  return !!page && page.classList.contains('active');
}

// The import and engine settings survive a restart. Old settings from the
// 10/20/50 selector and numeric worker fields are upgraded cleanly.
function coachLoadSettings() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem('coach_settings') || 'null'); } catch (error) { saved = null; }
  if (!saved) return;
  const el = coachEl();
  if (saved.count && el.count) el.count.value = String(coachCountNorm(saved.count));
  if (saved.workers !== undefined && saved.workers !== null && el.workers) {
    const mode = String(saved.workers);
    if (mode === 'auto' || (parseInt(mode, 10) >= 1 && parseInt(mode, 10) <= COACH_MAX_ENGINES)) {
      el.workers.value = mode;
    }
  }
  if (saved.depth1 && el.depth1) el.depth1.value = String(saved.depth1);
  if (saved.depth2 && el.depth2) el.depth2.value = String(saved.depth2);
}

function coachSaveSettings(count, workersMode, depth1, depth2) {
  try {
    localStorage.setItem('coach_settings', JSON.stringify({ count, workers: workersMode, depth1, depth2 }));
  } catch (error) { /* private mode */ }
}

// A short vibration for a right or wrong answer, when the device allows it.
function coachBuzz(pattern) {
  try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (error) { /* no vibration */ }
}

// --- The pieces ------------------------------------------------------------
//
// Six 3D pieces, each with a mood taken from the moves it made: serious
// faces (brow angle, eye shape, mouth) plus a lean and a tremble.
// The GLB and viewer come from tools/pieces3d.

const COACH_PIECE_IDS = ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];
const COACH_PIECE_LETTERS = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const COACH_PIECE_TITLES = {
  pawn: 'Pawn', knight: 'Knight', bishop: 'Bishop', rook: 'Rook', queen: 'Queen', king: 'King'
};
const COACH_PIECE_LETTER_OF = { pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k' };

const COACH_PIECE_QUOTES = {
  pawn: {
    proud: ['You promoted me once. I still bring it up at family dinners.'],
    content: ['I am the only one who cannot move backwards. You have not once asked me to.'],
    uneasy: ['You pushed me to the sixth rank and then forgot about me. I can feel the bishop staring.'],
    scared: ['Everyone keeps stepping over me. Some of them do not step.'],
    panicking: ['I am one square from the edge and you keep calling it a "pawn move". I have feelings.']
  },
  knight: {
    proud: ['That fork was mine. I accept partial credit.'],
    content: ['I jump. You point. It works.'],
    uneasy: ['You moved me to h3 again. On purpose. I am not a decoration.'],
    scared: ['You keep trading me for a bishop. Do you know what a bishop is worth? I do. I have counted.'],
    panicking: ['Four times. You sacrificed me FOUR times. I have a family - eight of us at the start.']
  },
  bishop: {
    proud: ['Long diagonals, clean lines. You finally let me do my job.'],
    content: ['I stay on my colour. You stay on yours.'],
    uneasy: ['You blocked my diagonal with my own pawn. My own PAWN.'],
    scared: ['I have been staring at this same pawn for six moves. Please move something.'],
    panicking: ['I am a bishop on the rim! You know what they say about bishops on the rim!']
  },
  rook: {
    proud: ['Open file, full control. I have never felt so tall.'],
    content: ['Castle early and I am happy. That is all I ask.'],
    uneasy: ['You castled into the file I was supposed to be on. We need to talk.'],
    scared: ['You put me behind that pawn and called it "development".'],
    panicking: ['I have not moved in forty moves and I am still on the board somehow. What is happening.']
  },
  queen: {
    proud: ['Nine points of pure talent. Finally deployed correctly.'],
    content: ['I am doing fine. Everyone keeps asking me to do everything, but I am fine.'],
    uneasy: ['You brought me out on move three again. The knight is laughing.'],
    scared: ['You keep offering me to their pawns. As a "gambit". I am not a gambit, I am a QUEEN.'],
    panicking: ['I am worth nine pawns and you are using me to block a check like I am furniture.']
  },
  king: {
    proud: ['Castled, safe, and I never had to move a leg. Perfect game.'],
    content: ['I sat in the corner and watched my army work. That is leadership.'],
    uneasy: ['That pawn in front of me moved. Who told it to move.'],
    scared: ['They have two rooks and a queen near my face. I would like to castle again, please.'],
    panicking: ['I am in check. I am in check. I am in check. I AM IN CHECK.']
  }
};

// Counts per piece: how often it moved, how much win chance its moves cost,
// and its worst single verdict.
function coachPieceStats() {
  const stats = {};
  for (const id of COACH_PIECE_IDS) {
    stats[id] = { moves: 0, weight: 0, bad: 0, worst: '', worstWeight: 0, labels: {} };
  }
  for (const game of coachState.games) {
    for (const move of game.moves) {
      if (!move.label) continue;
      const letter = /^[KQRBN]/.test(move.san) ? move.san[0].toLowerCase() : 'p';
      const id = COACH_PIECE_LETTERS[letter];
      if (!id) continue;
      const stat = stats[id];
      stat.moves++;
      stat.labels[move.label] = (stat.labels[move.label] || 0) + 1;
      const weight = move.label === 'blunder' ? 3
        : move.label === 'mistake' ? 2
        : move.label === 'inaccuracy' ? 1 : 0;
      stat.weight += weight;
      if (weight) stat.bad++;
      if (weight > stat.worstWeight) {
        stat.worstWeight = weight;
        stat.worst = move.label;
      }
    }
  }
  // The verdict that dominated this piece's moves, ties going to the worse one.
  const order = ['blunder', 'mistake', 'inaccuracy', 'good', 'best'];
  for (const id of COACH_PIECE_IDS) {
    const labels = stats[id].labels;
    let dominant = 'good';
    let max = 0;
    for (const label of order) {
      if ((labels[label] || 0) > max) {
        max = labels[label];
        dominant = label;
      }
    }
    stats[id].dominant = dominant;
  }
  return stats;
}

function coachPieceMood(stat) {
  const order = ['proud', 'content', 'uneasy', 'worried', 'scared', 'panicking'];
  if (!stat || !stat.moves) return 'content';
  if (!stat.bad) return 'proud';
  // The share of moves that cost win chance, in percent: inaccuracy 1,
  // mistake 2, blunder 3, divided by the moves and multiplied by 100. It is
  // recomputed from the games every time, so as the player improves and the
  // percentage comes down the emotion follows.
  const lossPercent = (stat.weight / stat.moves) * 100;
  const index = lossPercent < 4 ? 0
    : lossPercent < 8 ? 1
    : lossPercent < 13 ? 2
    : lossPercent < 20 ? 3
    : lossPercent < 30 ? 4
    : 5;
  return order[index];
}

// The quote buckets are coarser than the moods.
const COACH_QUOTE_MOOD = {
  happy: 'proud',
  proud: 'proud',
  content: 'content',
  uneasy: 'uneasy',
  worried: 'uneasy',
  scared: 'scared',
  panicking: 'panicking'
};

// One variant per piece and mood, stable for the day.
function coachPieceQuote(id, mood) {
  const bucket = COACH_QUOTE_MOOD[mood] || 'content';
  const list = (COACH_PIECE_QUOTES[id] || {})[bucket] || [];
  if (!list.length) return '';
  const day = new Date().toISOString().slice(0, 10);
  const seed = parseInt(coachHash(day + '|' + id + '|' + bucket), 36) || 0;
  return list[seed % list.length];
}

function coachShowPiece(id) {
  if (!id) return;
  const el = coachEl();
  const stats = coachState.pieceStats || coachPieceStats();
  const stat = stats[id];
  const mood = coachPieceMood(stat);
  if (el.piecesName) el.piecesName.textContent = COACH_PIECE_TITLES[id] || id;
  if (el.piecesMood) el.piecesMood.textContent = mood;
  if (el.piecesQuote) el.piecesQuote.textContent = coachPieceQuote(id, mood);
  if (el.piecesStat) {
    el.piecesStat.textContent = stat && stat.moves
      ? stat.moves + ' moves · ' + ((stat.weight / stat.moves) * 100).toFixed(1) + '% cost you win chance'
      : 'Not enough moves yet - import and analyze some games.';
  }
}

// Where the face sits on each piece's artwork, in the 45x45 viewBox.
const COACH_PIECE_ANCHORS = {
  pawn: [22.5, 13.5],
  knight: [23, 18],
  bishop: [22.5, 19],
  rook: [22.5, 17],
  queen: [22.5, 17],
  king: [22.5, 17]
};

// What each mood does to the 2D face: eye height, brow lift and tilt, mouth
// width and height, mouth-corner lift, tear size. Bigger than any 3D face can
// be, which is the point.
const COACH_FACE_MOODS = {
  happy: { eye: 0.55, browY: -1.6, browTilt: -0.8, mouthW: 1.5, mouthH: 1, corner: -1.5, tear: 0 },
  proud: { eye: 0.8, browY: -0.9, browTilt: -0.4, mouthW: 1.25, mouthH: 1, corner: -0.8, tear: 0 },
  content: { eye: 1, browY: 0, browTilt: 0, mouthW: 1, mouthH: 1, corner: 0, tear: 0 },
  uneasy: { eye: 1.15, browY: 0.6, browTilt: 0.7, mouthW: 0.8, mouthH: 1.4, corner: 0.7, tear: 0.45 },
  worried: { eye: 1.35, browY: 1.1, browTilt: 1.1, mouthW: 0.7, mouthH: 2.2, corner: 1.2, tear: 0.75 },
  scared: { eye: 1.6, browY: 1.7, browTilt: 1.6, mouthW: 0.6, mouthH: 3.4, corner: 1, tear: 1 },
  panicking: { eye: 1.9, browY: 2.2, browTilt: 2.1, mouthW: 0.7, mouthH: 4.6, corner: 1.3, tear: 1.3 }
};

function coachPieceFaceMarkup(cx, cy) {
  const n = value => value.toFixed(2);
  // Kept small enough to sit inside a piece's head: a face wider than the
  // head is what read as creepy.
  return [
    '<ellipse data-part="eye_l" cx="' + n(cx - 2.1) + '" cy="' + n(cy) + '" rx="1" ry="1.25" fill="#0b0e14"/>',
    '<ellipse data-part="eye_r" cx="' + n(cx + 2.1) + '" cy="' + n(cy) + '" rx="1" ry="1.25" fill="#0b0e14"/>',
    '<rect data-part="brow_l" x="' + n(cx - 3.7) + '" y="' + n(cy - 1.9) + '" width="3.2" height=".7" rx=".35" fill="#0b0e14"/>',
    '<rect data-part="brow_r" x="' + n(cx + 0.5) + '" y="' + n(cy - 1.9) + '" width="3.2" height=".7" rx=".35" fill="#0b0e14"/>',
    '<rect data-part="mouth" x="' + n(cx - 2.2) + '" y="' + n(cy + 2.6) + '" width="4.4" height=".8" rx=".4" fill="#0b0e14"/>',
    '<rect data-part="corner_l" x="' + n(cx - 3) + '" y="' + n(cy + 2.6) + '" width="1.1" height=".8" rx=".4" fill="#0b0e14"/>',
    '<rect data-part="corner_r" x="' + n(cx + 1.9) + '" y="' + n(cy + 2.6) + '" width="1.1" height=".8" rx=".4" fill="#0b0e14"/>',
    '<ellipse data-part="tear" cx="' + n(cx - 2.5) + '" cy="' + n(cy + 2) + '" rx=".6" ry="1.1" fill="#6fb3e8"/>'
  ].join('');
}

function coachApplyPieceFace(cell, moodName, cx, cy) {
  const mood = COACH_FACE_MOODS[moodName] || COACH_FACE_MOODS.content;
  const part = name => cell.querySelector('[data-part="' + name + '"]');
  for (const side of ['l', 'r']) {
    const sign = side === 'l' ? -1 : 1;
    const eye = part('eye_' + side);
    if (eye) {
      eye.setAttribute('ry', (1.9 * mood.eye).toFixed(2));
      eye.setAttribute('rx', (1.5 * (0.8 + mood.eye * 0.2)).toFixed(2));
    }
    const brow = part('brow_' + side);
    if (brow) {
      brow.setAttribute('y', (cy - 2.8 - mood.browY).toFixed(2));
      brow.setAttribute('transform',
        'rotate(' + (sign * -mood.browTilt * 8).toFixed(1) + ' ' +
        (cx + sign * 3.2).toFixed(2) + ' ' + (cy - 2.8).toFixed(2) + ')');
    }
    const corner = part('corner_' + side);
    if (corner) {
      const width = 6.8 * mood.mouthW;
      corner.setAttribute('x', (cx + sign * (width / 2 + 0.2) - 0.8).toFixed(2));
      corner.setAttribute('y', (cy + 4 - mood.corner).toFixed(2));
      corner.setAttribute('height', (1.1 * mood.mouthH).toFixed(2));
    }
  }
  const mouth = part('mouth');
  if (mouth) {
    const width = 6.8 * mood.mouthW;
    mouth.setAttribute('x', (cx - width / 2).toFixed(2));
    mouth.setAttribute('width', width.toFixed(2));
    mouth.setAttribute('height', (1.1 * mood.mouthH).toFixed(2));
  }
  const tear = part('tear');
  if (tear) {
    tear.setAttribute('opacity', Math.min(1, mood.tear).toFixed(2));
    tear.setAttribute('ry', (1.6 * Math.max(0.4, mood.tear)).toFixed(2));
  }
}

// The colour of an emotion follows the move-classification scale: green is
// good, blue is fine, yellow a slip, orange a clear error, red a blunder.
const COACH_MOOD_TONE = {
  happy: 'best',
  proud: 'best',
  content: 'good',
  uneasy: 'inaccuracy',
  worried: 'mistake',
  scared: 'blunder',
  panicking: 'blunder'
};

function coachRenderPiecesGrid() {
  const el = coachEl();
  const host = el.piecesGrid;
  if (!host) return;
  host.textContent = '';
  const stats = coachState.pieceStats || coachPieceStats();
  for (const id of COACH_PIECE_IDS) {
    const mood = coachPieceMood(stats[id]);
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'piece-cell tone-' + (COACH_MOOD_TONE[mood] || 'good') +
      ' mood-' + mood + (coachState.pieceSelected === id ? ' selected' : '');
    cell.dataset.piece = id;
    cell.setAttribute('aria-label', COACH_PIECE_TITLES[id] + ', ' + mood);
    cell.innerHTML =
      '<svg viewBox="0 0 45 45" class="piece-art" aria-hidden="true">' +
      getPieceSvg(COACH_PIECE_LETTER_OF[id], 'w') + '</svg>' +
      '<span class="piece-caption">' + COACH_PIECE_TITLES[id] + '</span>';
    cell.addEventListener('click', () => {
      coachState.pieceSelected = id;
      coachRenderPiecesGrid();
      coachShowPiece(id);
    });
    host.appendChild(cell);
  }
}

let coachPiecesPromise = null;

// The viewer is half a megabyte of three.js: load it only when the tab opens.
function coachLoadPiecesScript() {
  if (window.PiecesStage) return Promise.resolve();
  if (coachPiecesPromise) return coachPiecesPromise;
  coachPiecesPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'pieces3d/pieces3d.js';
    script.onload = () => resolve();
    script.onerror = () => {
      coachPiecesPromise = null;
      reject(new Error('pieces3d.js failed to load'));
    };
    document.head.appendChild(script);
  });
  return coachPiecesPromise;
}

function coachMountPieces() {
  const el = coachEl();
  if (!el.piecesGrid) return;
  coachState.pieceStats = coachPieceStats();
  coachRenderPiecesGrid();
  coachShowPiece(coachState.pieceSelected);
}

function coachUnmountPieces() {
  // The 2D pieces hold no WebGL resources; nothing to release.
}

// No WebGL or no viewer: the same quotes over the 2D piece art.
function coachPiecesFallback() {
  const el = coachEl();
  if (!el.piecesFallback) return;
  if (el.piecesCanvas) el.piecesCanvas.hidden = true;
  el.piecesFallback.hidden = false;
  el.piecesFallback.textContent = '';
  for (const id of COACH_PIECE_IDS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'pieces-fallback-piece';
    button.innerHTML = getPieceSvg(COACH_PIECE_LETTER_OF[id], 'w');
    button.setAttribute('aria-label', COACH_PIECE_TITLES[id]);
    button.addEventListener('click', () => coachShowPiece(id));
    el.piecesFallback.appendChild(button);
  }
  coachShowPiece('knight');
}


function coachSetSource(source) {
  coachState.source = source;
  const el = coachEl();
  el.sourceButtons.forEach(button => {
    const active = button.dataset.coachSource === source;
    button.classList.toggle('active', active);
    button.setAttribute('aria-selected', String(active));
  });
  if (el.username) el.username.placeholder = source === 'lichess' ? 'Lichess username' : 'Chess.com username';
}

function coachInit() {
  const el = coachEl();
  if (!el.panel) return;

  // Auto is the default; saved choices (including older numeric ones) win.
  coachLoadSettings();
  coachRefreshAutoNote();
  coachRefreshResumeButton();
  for (const field of [el.count, el.workers, el.depth1, el.depth2]) {
    if (field) field.addEventListener('change', coachRefreshAutoNote);
  }

  el.sourceButtons.forEach(button => {
    button.addEventListener('click', () => {
      if (coachState.running) return;
      coachSetSource(button.dataset.coachSource);
    });
  });

  el.start.addEventListener('click', () => coachRun(false));
  el.update.addEventListener('click', () => coachRun(true));
  if (el.resume) el.resume.addEventListener('click', coachRunResume);
  el.stop.addEventListener('click', coachStop);
  if (el.powerBtn) el.powerBtn.addEventListener('click', coachRequestPower);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) coachRefreshPowerStatus();
  });
  coachRequestPersistence();

  if (el.savedRefresh) el.savedRefresh.addEventListener('click', coachRefreshSaved);
  if (el.reviewClose) el.reviewClose.addEventListener('click', coachEndReview);
  if (el.reviewTrain) el.reviewTrain.addEventListener('click', coachTrainCurrent);
  if (el.reviewBack) {
    el.reviewBack.addEventListener('click', () => {
      coachEndReview();
      coachOpenPage();
    });
  }
  if (el.navStart) el.navStart.addEventListener('click', () => coachNavTo(0));
  if (el.navPrev) el.navPrev.addEventListener('click', () => coachNavStep(-1));
  if (el.navNext) el.navNext.addEventListener('click', () => coachNavStep(1));
  if (el.navEnd) el.navEnd.addEventListener('click', () => coachNavTo(Infinity));
  document.addEventListener('chess:board', () => {
    coachUpdateNav();
    coachUpdateEval();
  });
  if (el.open) {
    // Tap opens the coach page; a long press only shows its name.
    let timer = 0;
    let suppress = false;
    const hideTip = () => {
      clearTimeout(timer);
      timer = 0;
      if (el.openTip) el.openTip.hidden = true;
    };
    el.open.addEventListener('pointerdown', () => {
      suppress = false;
      clearTimeout(timer);
      timer = setTimeout(() => {
        suppress = true;
        if (el.openTip) el.openTip.hidden = false;
      }, 450);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(type =>
      el.open.addEventListener(type, hideTip));
    el.open.addEventListener('click', event => {
      if (suppress) {
        suppress = false;
        event.preventDefault();
        return;
      }
      coachOpenPage();
    });
  }
  if (el.close) el.close.addEventListener('click', coachClosePage);
  if (el.drillExit) {
    el.drillExit.addEventListener('click', () => {
      coachDrill.stop();
      coachSession.stop();
    });
  }
  if (el.exerciseHint) el.exerciseHint.addEventListener('click', () => coachExercise.hintAction());
  if (el.exerciseAi) el.exerciseAi.addEventListener('click', coachExplainExercise);
  if (el.exerciseNext) el.exerciseNext.addEventListener('click', coachExerciseNext);
  if (el.exerciseExit) {
    el.exerciseExit.addEventListener('click', () => {
      coachExercise.close();
      coachSession.stop();
    });
  }

  // Arrow keys step the board bar; Home/End jump. Only on the chess page and
  // never while the coach page is covering the board.
  document.addEventListener('keydown', event => {
    if (!coachOnChessPage()) return;
    const panel = document.getElementById('chess-coach-panel');
    if (panel && panel.classList.contains('active')) return;
    const tag = event.target && event.target.tagName ? event.target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
    if (event.key === 'ArrowLeft') { event.preventDefault(); coachNavStep(-1); }
    else if (event.key === 'ArrowRight') { event.preventDefault(); coachNavStep(1); }
    else if (event.key === 'Home') { event.preventDefault(); coachNavTo(0); }
    else if (event.key === 'End') { event.preventDefault(); coachNavTo(Infinity); }
  });

  // The same on a phone: a horizontal swipe over the board.
  const board = document.getElementById('chessboard');
  if (board) {
    let startX = 0;
    let startY = 0;
    board.addEventListener('touchstart', event => {
      if (!event.touches.length) return;
      startX = event.touches[0].clientX;
      startY = event.touches[0].clientY;
    }, { passive: true });
    board.addEventListener('touchend', event => {
      if (!coachOnChessPage() || !event.changedTouches.length) return;
      if (coachDrill.active || coachExercise.active) return;
      const dx = event.changedTouches[0].clientX - startX;
      const dy = event.changedTouches[0].clientY - startY;
      if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      coachNavStep(dx < 0 ? 1 : -1);
    }, { passive: true });
  }

  // Tabs of the coach page: Coach (profile), Games (import and results),
  // Settings (engine and background).
  const tabs = document.querySelectorAll('[data-coach-tab]');
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(other => {
        const active = other === tab;
        other.classList.toggle('active', active);
        other.setAttribute('aria-selected', String(active));
      });
      document.querySelectorAll('[data-coach-panel]').forEach(panel => {
        panel.classList.toggle('active', panel.dataset.coachPanel === tab.dataset.coachTab);
      });
      // The 3D stage only lives while its tab is open.
      if (tab.dataset.coachTab === 'pieces') coachMountPieces();
      else coachUnmountPieces();
      if (tab.dataset.coachTab === 'coach' && coachState.profileDirty) {
        coachRenderProfile();
        coachState.profileDirty = false;
      }
    });
  });

  // A reload from the stall recovery resumes the run once the rest of the
  // page has initialized.
  setTimeout(coachCheckResume, 1000);
}

coachInit();
