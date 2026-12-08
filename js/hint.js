// ヒント（SPEC 6.5）：盤面を上下に分ける線を引き、次のボールがある側を教える。DOM に触らない。
// 何度押しても教えるのは「半分」まで。同じ番号の間は同じ線を使い、
// 次のボールが線の反対側へ動いた（または線にかかった）ときだけ引き直す。

import {
  FIELD_W,
  FIELD_H,
  HINT_OFFSET,
  HINT_TILT_DEG,
  HINT_BALL_MARGIN,
  HINT_TRIES,
} from './config.js';
import { nextBalls } from './game.js';

/** 線 {cx, cy, slope} の x での高さ。線は y = cy + slope·(x − cx) */
export function lineY(line, x) {
  return line.cy + line.slope * (x - line.cx);
}

/** ボールが線の上側（y が小さい側）にあるか下側にあるか */
export function sideOf(line, ball) {
  return ball.y < lineY(line, ball.x) ? 'top' : 'bottom';
}

/** ボールの縁が、線から HINT_BALL_MARGIN 以上離れているか */
export function clearOf(line, ball) {
  const dist = Math.abs(line.slope * (ball.x - line.cx) - (ball.y - line.cy)) / Math.hypot(1, line.slope);
  return dist >= ball.r + HINT_BALL_MARGIN;
}

/** ボールにかからない線を選ぶ。盤面の中央 ±HINT_OFFSET、傾き ±HINT_TILT_DEG でランダムにずらす */
export function pickLine(ball, rng, { width = FIELD_W, height = FIELD_H } = {}) {
  const cx = width / 2;
  for (let i = 0; i < HINT_TRIES; i++) {
    const cy = height / 2 + (rng() * 2 - 1) * HINT_OFFSET;
    const tilt = ((rng() * 2 - 1) * HINT_TILT_DEG * Math.PI) / 180;
    const line = { cx, cy, slope: Math.tan(tilt) };
    if (clearOf(line, ball)) return line;
  }
  // 大きなボールが中央にあって選べないときは、ボールのすぐ上か下に水平な線を引く
  const gap = ball.r + HINT_BALL_MARGIN + 1;
  const above = ball.y - gap;
  const below = ball.y + gap;
  const cy = Math.abs(above - height / 2) <= Math.abs(below - height / 2) && above > 0 ? above : below;
  return { cx, cy, slope: 0 };
}

/**
 * ヒントを使う。回数を数え、線と光らせる側を返す（次のボールがなければ null）。
 * @returns {{line:{cx:number, cy:number, slope:number}, side:'top'|'bottom', progress:number} | null}
 */
export function useHint(game, rng) {
  const [ball] = nextBalls(game);
  if (!ball || game.cleared) return null;
  game.hints += 1;
  const h = game.hint;
  if (h && h.progress === game.progress && clearOf(h.line, ball) && sideOf(h.line, ball) === h.side) {
    return h;
  }
  const line = pickLine(ball, rng);
  game.hint = { line, side: sideOf(line, ball), progress: game.progress };
  return game.hint;
}
