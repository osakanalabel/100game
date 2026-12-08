// ランダム円充填で盤面を作る。DOM に触らない。

import {
  FIELD_W,
  FIELD_H,
  BALL_COUNT,
  SIZE_PRESETS,
  BALL_GAP,
  PLACE_TRIES,
  MAX_REBUILDS,
  BALL_COLORS,
  TWO_COLORS,
} from './config.js';
import { shuffle } from './random.js';

/**
 * ボール数と大きさの設定から、直径の範囲を組ごとに決める（SPEC 2.3）。
 * 盤面が埋まる割合（fill）と直径の比（ratio）が、どのボール数でも同じになるように逆算し、
 * 整数に丸める。
 * @returns {{count:number, dMin:number, dMax:number}[]} 大きい組が先
 */
export function sizeGroups(count, size = 'std', { width = FIELD_W, height = FIELD_H } = {}) {
  const preset = SIZE_PRESETS[size];
  if (!preset) throw new Error(`未知の大きさ: ${size}`);

  // 数が決まっている組（大玉）を先に取り、残りを最後の組に入れる
  const counts = preset.groups.map((g) =>
    g.countRate == null ? 0 : Math.max(g.countMin ?? 0, Math.round(count * g.countRate)),
  );
  counts[counts.length - 1] = count - counts.slice(0, -1).reduce((a, b) => a + b, 0);

  return preset.groups.map((g, i) => {
    const area = width * height * preset.fill * g.share;
    const k = g.ratio;
    // 直径を [a, k·a] から一様に選ぶとき、直径の2乗の平均は a²(1 + k + k²)/3
    const meanSq = (4 * area) / (Math.PI * counts[i]);
    const a = Math.sqrt((meanSq * 3) / (1 + k + k * k));
    return { count: counts[i], dMin: Math.round(a), dMax: Math.round(a * k) };
  });
}

const DEFAULTS = {
  width: FIELD_W,
  height: FIELD_H,
  gap: BALL_GAP,
  tries: PLACE_TRIES,
  maxRebuilds: MAX_REBUILDS,
};

/**
 * 重ならない円を並べる。大きい円から順に、ランダムな位置を試して置く。
 * 1個でも置けなければ最初からやり直す。
 * 直径は groups（{count, dMin, dMax} の配列）で渡す。count・dMin・dMax だけでもよい。
 * @returns {{x:number, y:number, r:number}[]}
 */
export function packCircles(rng, options = {}) {
  const opt = { ...DEFAULTS, ...options };
  const groups = opt.groups ?? [
    { count: opt.count ?? BALL_COUNT, dMin: opt.dMin, dMax: opt.dMax },
  ];
  for (let attempt = 0; attempt < opt.maxRebuilds; attempt++) {
    const circles = tryPack(rng, groups, opt);
    if (circles) return circles;
  }
  throw new Error(`packCircles: ${opt.maxRebuilds} 回作り直しても配置できませんでした`);
}

function tryPack(rng, groups, { width, height, gap, tries }) {
  const radii = [];
  for (const { count, dMin, dMax } of groups) {
    for (let i = 0; i < count; i++) radii.push((dMin + rng() * (dMax - dMin)) / 2);
  }
  radii.sort((a, b) => b - a);

  const placed = [];
  for (const r of radii) {
    let ok = false;
    for (let t = 0; t < tries; t++) {
      const x = r + rng() * (width - 2 * r);
      const y = r + rng() * (height - 2 * r);
      if (fits(placed, x, y, r, gap)) {
        placed.push({ x, y, r });
        ok = true;
        break;
      }
    }
    if (!ok) return null;
  }
  return placed;
}

function fits(placed, x, y, r, gap) {
  for (const p of placed) {
    const dx = p.x - x;
    const dy = p.y - y;
    const min = p.r + r + gap;
    if (dx * dx + dy * dy < min * min) return false;
  }
  return true;
}

/**
 * 盤面を作る。番号・向き・色を割り当てる。
 * @param options.count ボール数（既定 100）
 * @param options.size 大きさ 'same' | 'std' | 'mix'（既定 'std'）
 * @param options.numbers 使う番号。省略すると 1〜count
 * @param options.color '8' | '2' | 'gray'。gray でも色番号は振っておく（描くときに使わない）
 * @param options.orient 'random' | 'upright'
 * @returns {{n:number, x:number, y:number, r:number, angle:number, color:number}[]}
 */
export function createBoard(rng, options = {}) {
  const { count = BALL_COUNT, size = 'std', numbers, color = '8', orient = 'random', ...rest } = options;
  const groups = sizeGroups(count, size, rest);
  const circles = packCircles(rng, { ...rest, groups });
  const nums = shuffle(
    numbers ? [...numbers] : Array.from({ length: circles.length }, (_, i) => i + 1),
    rng,
  );
  const palette = color === '2' ? TWO_COLORS : BALL_COLORS.map((_, i) => i);
  return circles.map((c, i) => ({
    n: nums[i],
    x: c.x,
    y: c.y,
    r: c.r,
    angle: orient === 'upright' ? 0 : rng() * Math.PI * 2,
    color: palette[Math.floor(rng() * palette.length)],
  }));
}
