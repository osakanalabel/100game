// ゲームの状態と難易度ルール。DOM に触らない。
// 時刻 t は「一時停止を除いた経過時間（ミリ秒）」を受け取る。
//
// 進み方は「枠」で考える。盤面のボール1個につき枠が1つあり、枠には番号（読み）が付く。
// 組の片方だけが盤面にあるボールの枠は、2通りの読みを持つ（SPEC 4.1）。
// 押す順は、まだ埋めていない枠の読みのうち、一番先に来るもの。
// 2通りの読みの先の方は飛ばせる（飛ばすと、そのボールはあとの読みに確定する）。

import { PAIRS, CUSTOM_DEFAULTS, DIFFICULTY_SETTINGS, SKIP_RANGE_RATE } from './config.js';
import { createBoard } from './packing.js';
import { findHit } from './hit.js';
import { shuffle } from './random.js';
import { createMotion, settleGravity, addSwirl } from './motion.js';

const PARTNER = new Map();
for (const [a, b] of PAIRS) {
  PARTNER.set(a, b);
  PARTNER.set(b, a);
}

/** 組の相手の番号。組でなければ null */
export function partnerOf(n) {
  return PARTNER.get(n) ?? null;
}

/** 難易度名（practice・easy・normal）か custom の設定から、完全な設定を作る */
export function resolveSettings(difficultyOrSettings) {
  if (typeof difficultyOrSettings === 'string') {
    const s = DIFFICULTY_SETTINGS[difficultyOrSettings];
    if (!s) throw new Error(`未知の難易度: ${difficultyOrSettings}`);
    return { ...s };
  }
  return { ...CUSTOM_DEFAULTS, ...difficultyOrSettings };
}

/** 盤面に使う番号。連続なら 1〜N、飛び番号なら 1〜（N × 1.5）から N 個 */
export function pickNumbers(count, mode, rng) {
  const all = (max) => Array.from({ length: max }, (_, i) => i + 1);
  if (mode !== 'skip') return all(count);
  const max = Math.floor(count * SKIP_RANGE_RATE);
  return shuffle(all(max), rng)
    .slice(0, count)
    .sort((a, b) => a - b);
}

/**
 * ゲームを作る。
 * @param difficultyOrSettings 'practice' | 'easy' | 'normal' か、custom の設定
 */
export function createGame(difficultyOrSettings, rng) {
  const settings = resolveSettings(difficultyOrSettings);
  const numbers = pickNumbers(settings.n, settings.numbers, rng);
  const balls = createBoard(rng, {
    count: settings.n,
    size: settings.size,
    numbers,
    color: settings.color,
    orient: settings.orient,
  });
  const game = createGameFromBoard(settings, balls, rng);
  // 重力は、見せる前に積もった状態まで計算しておく
  if (settings.motion === 'gravity') settleGravity(game.motion, game.balls, rng);
  return game;
}

/** できている盤面からゲームを作る（テストで決まった盤面を使うときにも使う） */
export function createGameFromBoard(difficultyOrSettings, balls, rng = Math.random) {
  const settings = resolveSettings(difficultyOrSettings);
  const numbers = balls.map((b) => b.n);
  const pairs = settings.orient === 'random'; // 正立なら読み間違いが起きないので組を使わない
  const dir = settings.order === 'desc' ? -1 : 1;
  const onBoard = new Set(numbers);
  const slots = numbers.map((n) => {
    const p = pairs ? partnerOf(n) : null;
    const options = p != null && !onBoard.has(p) ? [n, p].sort((a, b) => (a - b) * dir) : [n];
    return { n, options, done: false };
  });

  const game = {
    settings,
    pairs,
    dir,
    count: balls.length,
    balls,
    slots,
    last: -Infinity, // 最後に埋めた読み（dir を掛けた値。大きいほど先）
    progress: 0, // 正解した個数
    next: null,
    misses: 0,
    hints: 0,
    hint: null, // 最後に出したヒント（hint.js）
    motion: createMotion(settings, rng),
    lockedUntil: -Infinity,
    cleared: false,
  };
  game.next = candidates(game)[0]?.value ?? null;
  return game;
}

/**
 * いま正解になる読みの一覧（先に来る順）。
 * 一番先の読みに加え、それが2通りの読みの先の方なら、飛ばした先の読みも入る。
 * @returns {{value:number, slot:object}[]}
 */
export function candidates(game) {
  const { dir, last } = game;
  const list = [];
  for (const slot of game.slots) {
    if (slot.done) continue;
    const opts = slot.options.filter((v) => v * dir > last);
    opts.forEach((value, i) => list.push({ value, slot, skippable: i < opts.length - 1 }));
  }
  list.sort((a, b) => (a.value - b.value) * dir);
  const out = [];
  for (const c of list) {
    out.push({ value: c.value, slot: c.slot });
    if (!c.skippable) break;
  }
  return out;
}

/** ボール ball で枠 slot を埋められるか（自分の枠か、組の相手の枠） */
function canFill(game, slot, ball) {
  return slot.n === ball.n || (game.pairs && partnerOf(ball.n) === slot.n);
}

/** 次に押すボールの候補（ヒントの基準。先に来る読みを持つボールが先） */
export function nextBalls(game) {
  const first = candidates(game)[0];
  if (!first) return [];
  const own = game.balls.filter((b) => b.n === first.slot.n);
  const partner = game.balls.filter((b) => b.n !== first.slot.n && canFill(game, first.slot, b));
  return [...own, ...partner];
}

/**
 * タップを処理する。game をその場で更新し、起きたことを返す。
 * - ignored：どのボールにも当たらない、またはクリア後
 * - locked：ミス後の停止中（ミスに数えない）
 * - miss：違うボールを押した
 * - correct：正解（number はその読み、index は何個目の正解か）
 * - clear：最後のボールに正解した
 */
export function tap(game, x, y, t) {
  if (game.cleared) return { type: 'ignored' };
  if (t < game.lockedUntil) return { type: 'locked' };

  const ball = findHit(game.balls, x, y);
  if (!ball) return { type: 'ignored' };

  const hit = candidates(game).find((c) => canFill(game, c.slot, ball));
  if (!hit) {
    game.misses += 1;
    game.lockedUntil = t + game.settings.lock;
    if (game.settings.swirl) addSwirl(game.motion, x, y);
    return { type: 'miss', ball };
  }

  hit.slot.done = true;
  game.last = hit.value * game.dir;
  game.progress += 1;
  if (game.settings.vanish) game.balls = game.balls.filter((b) => b !== ball);
  game.next = candidates(game)[0]?.value ?? null;

  const result = { ball, number: hit.value, index: game.progress };
  if (game.progress >= game.count) {
    game.cleared = true;
    return { type: 'clear', ...result };
  }
  return { type: 'correct', ...result };
}
