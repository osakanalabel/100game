// ボールの動き（重力 強・弱、風、虫）と、かきまぜの渦。DOM に触らない。
//
// どれも同じ仕組みで動かす（SPEC 6.2）：
//   1. 各ボールにかかる力（加速度）を足して、速さと位置を進める
//   2. ボール同士・壁とぶつかったら押し戻す（何回か反復する）
//   3. それでも重なりやはみ出しが残ったボールは、そのステップの前の位置に戻す
// 3 があるので、ステップのあとも必ず「盤面の内側にあり、重ならない」状態が保たれる。
// 時間は固定の長さのステップで進める。乱数は引数で受け取る。

import {
  FIELD_W,
  FIELD_H,
  MOTION_STEP_MS,
  MOTION_MAX_STEPS,
  MOTION_ITERATIONS,
  MOTION_GAP,
  MOTION_PAIR_MARGIN,
  MOTION_DRAG,
  GRAVITY_ACCEL,
  LOW_GRAVITY_ACCEL,
  GRAVITY_SETTLE_SPEED,
  GRAVITY_SETTLE_MAX_STEPS,
  WIND_ACCEL,
  WIND_ACCEL_MIN_RATE,
  WIND_HOLD_MIN_MS,
  WIND_HOLD_MAX_MS,
  WIND_TURN_MS,
  BUG_ACCEL,
  BUG_REST_MIN_MS,
  BUG_REST_MAX_MS,
  BUG_RUN_MIN_MS,
  BUG_RUN_MAX_MS,
  SWIRL_RADIUS,
  SWIRL_MS,
  SWIRL_ACCEL,
} from './config.js';

const TAU = Math.PI * 2;
const EPS = 1e-9;
const between = (rng, min, max) => min + rng() * (max - min);

/**
 * 動きの状態を作る。
 * @param settings.motion 'none' | 'gravity'（重力 強） | 'lowgravity'（重力 弱） | 'wind' | 'bug'
 */
export function createMotion(settings, rng, { width = FIELD_W, height = FIELD_H } = {}) {
  const motion = { kind: settings.motion ?? 'none', time: 0, swirls: [], wind: null, width, height };
  if (motion.kind === 'wind') {
    const angle = rng() * TAU;
    const rate = between(rng, WIND_ACCEL_MIN_RATE, 1);
    motion.wind = {
      from: { angle, rate },
      to: { angle, rate },
      turnAt: 0,
      nextAt: between(rng, WIND_HOLD_MIN_MS, WIND_HOLD_MAX_MS),
    };
  }
  return motion;
}

/** 毎フレーム描き直す必要があるか（動きがあるか、渦が残っているか） */
export function isMoving(motion) {
  return motion.kind !== 'none' || motion.swirls.length > 0;
}

/** かきまぜ：位置 (x, y) を中心に渦を起こす */
export function addSwirl(motion, x, y) {
  motion.swirls.push({ x, y, t0: motion.time });
}

/**
 * 経過時間 elapsedMs まで動きを進める。遅れが大きいときは、進めきれなかった分を捨てる
 * （遅い端末や、タブが裏に回っていたときに、一度にたくさん進めて暴れないように）。
 */
export function advanceMotion(motion, balls, elapsedMs, rng) {
  let steps = 0;
  while (motion.time + MOTION_STEP_MS <= elapsedMs) {
    if (steps >= MOTION_MAX_STEPS) {
      motion.time = elapsedMs;
      break;
    }
    stepMotion(motion, balls, rng);
    steps += 1;
  }
}

/** 1ステップ進める */
export function stepMotion(motion, balls, rng) {
  const dt = MOTION_STEP_MS / 1000;
  const drag = Math.exp(-MOTION_DRAG[motion.kind] * dt);
  motion.swirls = motion.swirls.filter((s) => motion.time - s.t0 < SWIRL_MS);
  const wind = motion.kind === 'wind' ? windAt(motion, rng) : null;

  for (const b of balls) {
    b.vx ??= 0;
    b.vy ??= 0;
    let ax = 0;
    let ay = 0;
    if (motion.kind === 'gravity') ay += GRAVITY_ACCEL;
    if (motion.kind === 'lowgravity') ay += LOW_GRAVITY_ACCEL;
    if (wind) {
      ax += Math.cos(wind.angle) * WIND_ACCEL * wind.rate;
      ay += Math.sin(wind.angle) * WIND_ACCEL * wind.rate;
    }
    if (motion.kind === 'bug') {
      const dir = bugDirection(b, motion.time, rng);
      if (dir != null) {
        ax += Math.cos(dir) * BUG_ACCEL;
        ay += Math.sin(dir) * BUG_ACCEL;
      }
    }
    for (const s of motion.swirls) {
      const dx = b.x - s.x;
      const dy = b.y - s.y;
      const d = Math.hypot(dx, dy);
      if (d >= SWIRL_RADIUS || d < EPS) continue;
      // 接線方向（反時計回り）。外側ほど、終わり際ほど弱い
      const k = SWIRL_ACCEL * (1 - d / SWIRL_RADIUS) * (1 - (motion.time - s.t0) / SWIRL_MS);
      ax += (-dy / d) * k;
      ay += (dx / d) * k;
    }
    b.vx = (b.vx + ax * dt) * drag;
    b.vy = (b.vy + ay * dt) * drag;
    b.px = b.x;
    b.py = b.y;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
  }

  resolve(balls, motion.width, motion.height);
  for (const b of balls) {
    b.vx = (b.x - b.px) / dt;
    b.vy = (b.y - b.py) / dt;
  }
  revertConflicts(balls, motion.width, motion.height);
  motion.time += MOTION_STEP_MS;
}

/**
 * 重力：見せる前に積もらせる。全ボールが止まるか、上限のステップ数まで進める。
 * 終わったら速さと時刻を 0 に戻す（計測の開始時点で、もう積もっている）。
 */
export function settleGravity(motion, balls, rng) {
  for (let i = 0; i < GRAVITY_SETTLE_MAX_STEPS; i++) {
    stepMotion(motion, balls, rng);
    if (i > 10 && balls.every((b) => Math.hypot(b.vx, b.vy) < GRAVITY_SETTLE_SPEED)) break;
  }
  for (const b of balls) {
    b.vx = 0;
    b.vy = 0;
  }
  motion.time = 0;
}

// ---------- 風 ----------

/** いまの風の向きと強さ。数秒ごとに次の向きを決め、WIND_TURN_MS かけてなめらかに変える */
function windAt(motion, rng) {
  const w = motion.wind;
  if (motion.time >= w.nextAt) {
    w.from = blend(w, motion.time);
    w.to = { angle: rng() * TAU, rate: between(rng, WIND_ACCEL_MIN_RATE, 1) };
    w.turnAt = motion.time;
    w.nextAt = motion.time + WIND_TURN_MS + between(rng, WIND_HOLD_MIN_MS, WIND_HOLD_MAX_MS);
  }
  return blend(w, motion.time);
}

function blend(w, time) {
  const p = Math.min(1, Math.max(0, (time - w.turnAt) / WIND_TURN_MS));
  const e = p * p * (3 - 2 * p); // なめらかに始まり、なめらかに止まる
  // 近い方の回り方で向きを変える
  const delta = ((((w.to.angle - w.from.angle) % TAU) + TAU * 1.5) % TAU) - Math.PI;
  return { angle: w.from.angle + delta * e, rate: w.from.rate + (w.to.rate - w.from.rate) * e };
}

// ---------- 虫 ----------

/** 虫：止まる→ある向きへ短く走る→止まる、をボールごとに勝手なタイミングでくり返す。走っていれば向きを返す */
function bugDirection(b, time, rng) {
  // 最初は止まっている。止まっている時間をずらして、一斉に走り出さないようにする
  b.bug ??= { running: false, until: time + rng() * BUG_REST_MAX_MS, dir: 0 };
  const s = b.bug;
  if (time >= s.until) {
    s.running = !s.running;
    if (s.running) {
      s.dir = rng() * TAU;
      s.until = time + between(rng, BUG_RUN_MIN_MS, BUG_RUN_MAX_MS);
    } else {
      s.until = time + between(rng, BUG_REST_MIN_MS, BUG_REST_MAX_MS);
    }
  }
  return s.running ? s.dir : null;
}

// ---------- ぶつかったときの押し戻し ----------

function clampToField(b, width, height) {
  b.x = Math.min(Math.max(b.x, b.r), width - b.r);
  b.y = Math.min(Math.max(b.y, b.r), height - b.r);
}

/** x 方向に重なりうる組だけを調べる（左端で並べ、右端を越えたら打ち切る） */
function forEachNearPair(balls, gap, fn) {
  const sorted = [...balls].sort((a, b) => a.x - a.r - (b.x - b.r));
  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i];
    const right = a.x + a.r + gap;
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j];
      if (b.x - b.r >= right) break;
      fn(a, b);
    }
  }
}

/**
 * 重なったボールを押し戻す。大きいボールほど動きにくい（重さは半径の2乗）。
 * ぶつかりうる組をステップの初めに一度だけ集め、下にある組から順に押し戻す
 * （重力で積もった山で、下から支える力が上まで早く伝わるように）。
 */
function resolve(balls, width, height) {
  const pairs = [];
  forEachNearPair(balls, MOTION_GAP + MOTION_PAIR_MARGIN, (a, b) => pairs.push([a, b]));
  pairs.sort((p, q) => Math.max(q[0].y, q[1].y) - Math.max(p[0].y, p[1].y));
  for (let iter = 0; iter < MOTION_ITERATIONS; iter++) {
    for (const b of balls) clampToField(b, width, height);
    for (const [a, b] of pairs) {
      const min = a.r + b.r + MOTION_GAP;
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= min * min) continue;
      let d = Math.sqrt(d2);
      if (d < EPS) {
        dx = 1;
        dy = 0;
        d = 1;
      }
      const overlap = min - d;
      const ma = a.r * a.r;
      const mb = b.r * b.r;
      const wa = mb / (ma + mb); // a が受け持つ押し戻しの割合
      const nx = dx / d;
      const ny = dy / d;
      a.x -= nx * overlap * wa;
      a.y -= ny * overlap * wa;
      b.x += nx * overlap * (1 - wa);
      b.y += ny * overlap * (1 - wa);
    }
  }
  for (const b of balls) clampToField(b, width, height);
}

/**
 * 押し戻しきれずに重なり・はみ出しが残ったボールを、ステップの前の位置に戻す。
 * 前の位置は重なっていなかったので、戻すボールを増やしていけば必ず解消する。
 */
function revertConflicts(balls, width, height) {
  const reverted = new Set();
  const revert = (b) => {
    if (reverted.has(b)) return false;
    reverted.add(b);
    b.x = b.px;
    b.y = b.py;
    b.vx = 0;
    b.vy = 0;
    return true;
  };
  let changed = true;
  while (changed) {
    changed = false;
    for (const b of balls) {
      const out = b.x - b.r < -EPS || b.x + b.r > width + EPS || b.y - b.r < -EPS || b.y + b.r > height + EPS;
      if (out && revert(b)) changed = true;
    }
    forEachNearPair(balls, 0, (a, b) => {
      const min = a.r + b.r - EPS;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      if (dx * dx + dy * dy >= min * min) return;
      if (revert(a)) changed = true;
      if (revert(b)) changed = true;
    });
  }
}
