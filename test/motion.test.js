import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMotion, stepMotion, advanceMotion, addSwirl, isMoving, settleGravity } from '../js/motion.js';
import { createGame, tap } from '../js/game.js';
import { createBoard } from '../js/packing.js';
import { seededRandom } from '../js/random.js';
import { FIELD_W, FIELD_H, MOTION_STEP_MS, SWIRL_RADIUS, SWIRL_MS, CUSTOM_DEFAULTS } from '../js/config.js';

const EPS = 1e-9;

/** 全ボールが盤面の内側にあり、互いに重ならない */
function assertValid(balls, label) {
  for (const b of balls) {
    assert.ok(b.x - b.r >= -EPS && b.x + b.r <= FIELD_W + EPS, `横にはみ出し ${label}`);
    assert.ok(b.y - b.r >= -EPS && b.y + b.r <= FIELD_H + EPS, `縦にはみ出し ${label}`);
  }
  for (let i = 0; i < balls.length; i++) {
    for (let j = i + 1; j < balls.length; j++) {
      const a = balls[i];
      const b = balls[j];
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y) + EPS >= a.r + b.r, `重なり ${label}`);
    }
  }
}

const positions = (balls) => balls.map((b) => [b.x, b.y]);
const moved = (before, balls) => balls.filter((b, i) => Math.hypot(b.x - before[i][0], b.y - before[i][1]) > 0.01).length;

for (const kind of ['gravity', 'lowgravity', 'wind', 'bug']) {
  test(`動き（${kind}）：何ステップ進めても、全ボールが盤面の内側にあり、重ならない`, () => {
    for (const [count, size] of [[100, 'std'], [100, 'mix'], [30, 'same']]) {
      const rng = seededRandom(count + kind.length);
      const balls = createBoard(rng, { count, size });
      const motion = createMotion({ motion: kind }, rng);
      for (let i = 0; i < 400; i++) {
        stepMotion(motion, balls, rng);
        if (i % 20 === 0) assertValid(balls, `${kind} ${size} ${count}個 step=${i}`);
      }
      assertValid(balls, `${kind} ${size} ${count}個 最後`);
    }
  });
}

test('かきまぜ：ミスした位置のまわりだけが渦巻き状に動き、盤面からはみ出さず重ならない', () => {
  const rng = seededRandom(5);
  const balls = createBoard(rng);
  const motion = createMotion({ motion: 'none' }, rng);
  assert.equal(isMoving(motion), false);

  const cx = FIELD_W / 2;
  const cy = FIELD_H / 2;
  const before = positions(balls);
  addSwirl(motion, cx, cy);
  assert.equal(isMoving(motion), true);
  for (let i = 0; i < 500 / MOTION_STEP_MS; i++) stepMotion(motion, balls, rng);
  assertValid(balls, 'かきまぜ');

  const near = balls.filter((b) => Math.hypot(b.x - cx, b.y - cy) < SWIRL_RADIUS * 0.6);
  const far = balls.filter((b, i) => Math.hypot(before[i][0] - cx, before[i][1] - cy) > SWIRL_RADIUS + 120);
  assert.ok(moved(before, balls) > 0);
  assert.ok(near.length > 0);
  for (const b of far) {
    const i = balls.indexOf(b);
    assert.ok(Math.hypot(b.x - before[i][0], b.y - before[i][1]) < 1, '渦から遠いボールまで動いた');
  }

  // 渦巻き：中心のまわりを回る向き（反時計回り＝角度が増える向き）に動く
  let turn = 0;
  for (const [i, b] of balls.entries()) {
    const a0 = Math.atan2(before[i][1] - cy, before[i][0] - cx);
    const a1 = Math.atan2(b.y - cy, b.x - cx);
    if (Math.hypot(before[i][0] - cx, before[i][1] - cy) < SWIRL_RADIUS) {
      turn += Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0));
    }
  }
  assert.ok(turn > 0, '渦の向きに回っていない');

  // 少しの間で終わる
  for (let i = 0; i < Math.ceil(SWIRL_MS / MOTION_STEP_MS) + 2; i++) stepMotion(motion, balls, rng);
  assert.equal(isMoving(motion), false);
  assertValid(balls, 'かきまぜ後');
});

test('かきまぜ：重力と重ねて使える', () => {
  const rng = seededRandom(6);
  const game = createGame({ motion: 'gravity', swirl: true }, rng);
  tap(game, FIELD_W / 2, FIELD_H - 40, 1000); // 1番以外を押せばミス
  if (game.misses === 0) tap(game, FIELD_W / 2, FIELD_H - 100, 2000);
  assert.equal(game.motion.swirls.length > 0, true);
  for (let i = 0; i < 100; i++) stepMotion(game.motion, game.balls, rng);
  assertValid(game.balls, '重力＋かきまぜ');
});

test('かきまぜ：なしならミスしても渦は起きない', () => {
  const game = createGame({}, seededRandom(7));
  const two = game.balls.find((b) => b.n === 2);
  assert.equal(tap(game, two.x, two.y, 1000).type, 'miss');
  assert.equal(game.motion.swirls.length, 0);
});

test('重力：見せる前に積もりきっていて、そのあと動かない（消えない）', () => {
  const rng = seededRandom(8);
  const game = createGame({ motion: 'gravity' }, rng);
  assertValid(game.balls, '積もったあと');
  assert.equal(game.motion.time, 0);
  // 一番下のボールは床に着いている
  assert.ok(game.balls.some((b) => b.y + b.r > FIELD_H - 0.5));
  // 盤面の上の方は空いている
  const top = Math.min(...game.balls.map((b) => b.y - b.r));
  assert.ok(top > FIELD_H * 0.2, `上が空いていない top=${top}`);

  const before = positions(game.balls);
  for (let i = 0; i < 2000 / MOTION_STEP_MS; i++) stepMotion(game.motion, game.balls, rng);
  const maxMove = Math.max(...game.balls.map((b, i) => Math.hypot(b.x - before[i][0], b.y - before[i][1])));
  assert.ok(maxMove < 2, `積もったあとも動いている ${maxMove}`);
});

test('重力：消えるなら、下のボールが消えるたびに上のボールが落ちて隙間を埋める', () => {
  // 摩擦のない円でも、穴の上でアーチ状に支え合って落ちないことがある。
  // 1個ずつではなく、下の10個を消したときに山全体が下がることを確かめる
  for (const seed of [1, 2, 9]) {
    const rng = seededRandom(seed);
    const game = createGame({ motion: 'gravity', vanish: true }, rng);
    const low = [...game.balls].sort((a, b) => b.y - a.y).slice(0, 10);
    game.balls = game.balls.filter((b) => !low.includes(b));
    const meanY = () => game.balls.reduce((sum, b) => sum + b.y, 0) / game.balls.length;
    const topY = () => Math.min(...game.balls.map((b) => b.y - b.r));
    const [mean0, top0] = [meanY(), topY()];
    for (let i = 0; i < 360; i++) stepMotion(game.motion, game.balls, rng);
    assertValid(game.balls, `消えたあと seed=${seed}`);
    assert.ok(meanY() > mean0 + 3, `山が下がっていない seed=${seed} ${mean0} → ${meanY()}`);
    assert.ok(topY() > top0, `山の上の端が下がっていない seed=${seed}`);
  }
});

test('重力 弱：積もらせずに始まり、ゆっくり沈んで、だんだん下に積もる', () => {
  const rng = seededRandom(15);
  const game = createGame({ motion: 'lowgravity' }, rng);
  const fresh = createBoard(seededRandom(15), {});
  // 盤面の上の方にもボールがある（積もらせていない）
  assert.ok(Math.min(...game.balls.map((b) => b.y - b.r)) < FIELD_H * 0.1);
  assert.equal(game.motion.time, 0);
  assert.equal(game.balls.length, fresh.length);

  const meanY = () => game.balls.reduce((sum, b) => sum + b.y, 0) / game.balls.length;
  const topY = () => Math.min(...game.balls.map((b) => b.y - b.r));
  const before = positions(game.balls);
  const mean0 = meanY();

  // 1秒ではゆっくり（どのボールも 40 以上は動かない）
  for (let t = 16; t <= 1000; t += 16) advanceMotion(game.motion, game.balls, t, rng); // フレームごとに進める
  const maxMove = Math.max(...game.balls.map((b, i) => Math.hypot(b.x - before[i][0], b.y - before[i][1])));
  assert.ok(maxMove > 1 && maxMove < 40, `1秒で ${maxMove} 動いた`);

  // 40秒たつと、下に積もっている
  for (let t = 1000; t <= 40000; t += 50) advanceMotion(game.motion, game.balls, t, rng);
  assertValid(game.balls, '重力 弱 40秒');
  assert.ok(meanY() > mean0 + 50, `沈んでいない ${mean0} → ${meanY()}`);
  assert.ok(topY() > FIELD_H * 0.2, `上が空いていない top=${topY()}`);
});

test('風：ボールが流され、向きが変わる', () => {
  const rng = seededRandom(10);
  const balls = createBoard(rng, { count: 50 });
  const motion = createMotion({ motion: 'wind' }, rng);
  const before = positions(balls);
  const angle0 = motion.wind.to.angle;
  for (let i = 0; i < (9000 / MOTION_STEP_MS); i++) stepMotion(motion, balls, rng);
  assert.ok(moved(before, balls) > 40, '風で流れていない');
  assert.notEqual(motion.wind.to.angle, angle0, '9秒たっても向きが変わらない');
  assertValid(balls, '風');
});

test('虫：動いているのは一部だけ', () => {
  const rng = seededRandom(11);
  const balls = createBoard(rng);
  const motion = createMotion({ motion: 'bug' }, rng);
  for (let i = 0; i < 5000 / MOTION_STEP_MS; i++) stepMotion(motion, balls, rng);
  let samples = 0;
  for (let i = 0; i < 1000 / MOTION_STEP_MS; i++) {
    stepMotion(motion, balls, rng);
    const running = balls.filter((b) => b.bug?.running).length;
    assert.ok(running < balls.length * 0.4, `走っている虫が多すぎる ${running}`);
    samples += running;
  }
  assert.ok(samples > 0, '虫が走らない');
});

test('動き：進める時間は経過時間に合わせ、遅れが大きければ捨てる', () => {
  const rng = seededRandom(12);
  const balls = createBoard(rng, { count: 20 });
  const motion = createMotion({ motion: 'bug' }, rng);
  advanceMotion(motion, balls, MOTION_STEP_MS * 2.5, rng);
  assert.ok(Math.abs(motion.time - MOTION_STEP_MS * 2) < 1e-6);
  advanceMotion(motion, balls, 60000, rng); // 一時停止明けなどで大きく遅れた
  assert.equal(motion.time, 60000);
  // 隠している間は経過時間が進まないので、動きも進まない
  const before = positions(balls);
  advanceMotion(motion, balls, 60000, rng);
  assert.equal(moved(before, balls), 0);
});

test('動き：なしなら何もしない', () => {
  const rng = seededRandom(13);
  const game = createGame({ ...CUSTOM_DEFAULTS }, rng);
  const before = positions(game.balls);
  advanceMotion(game.motion, game.balls, 5000, rng);
  assert.equal(moved(before, game.balls), 0);
});

test('重力：100個を積もらせるのにかかる時間', () => {
  const t0 = performance.now();
  const rng = seededRandom(14);
  const balls = createBoard(rng);
  settleGravity(createMotion({ motion: 'gravity' }, rng), balls, rng);
  const ms = performance.now() - t0;
  assert.ok(ms < 1000, `${ms}ms`);
});
