import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useHint, pickLine, clearOf, sideOf, lineY } from '../js/hint.js';
import { createGame, createGameFromBoard, nextBalls, tap } from '../js/game.js';
import { stepMotion } from '../js/motion.js';
import { seededRandom } from '../js/random.js';
import { FIELD_W, FIELD_H, HINT_OFFSET, HINT_TILT_DEG } from '../js/config.js';

test('ヒント：線は次のボールにかからず、光らせる側に次のボールがある', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const rng = seededRandom(seed);
    const game = createGame({ hint: true, size: seed % 2 ? 'std' : 'mix', n: 20 + (seed % 5) * 20 }, rng);
    const h = useHint(game, rng);
    const [ball] = nextBalls(game);
    assert.ok(clearOf(h.line, ball), `線がボールにかかる seed=${seed}`);
    assert.equal(sideOf(h.line, ball), h.side);
    const y = lineY(h.line, ball.x);
    assert.ok(h.side === 'top' ? ball.y + ball.r < y : ball.y - ball.r > y);
  }
});

test('ヒント：線は盤面の中央 ±60、傾き ±15° の範囲', () => {
  const rng = seededRandom(3);
  const ball = { x: 30, y: 30, r: 15 };
  for (let i = 0; i < 200; i++) {
    const line = pickLine(ball, rng);
    assert.ok(Math.abs(line.cy - FIELD_H / 2) <= HINT_OFFSET);
    assert.ok(Math.abs(Math.atan(line.slope)) <= (HINT_TILT_DEG * Math.PI) / 180 + 1e-9);
  }
});

test('ヒント：中央に大きなボールがあっても、かからない線を引く', () => {
  const ball = { x: FIELD_W / 2, y: FIELD_H / 2, r: 95 };
  const line = pickLine(ball, seededRandom(4));
  assert.ok(clearOf(line, ball));
  assert.ok(line.cy > 0 && line.cy < FIELD_H);
});

test('ヒント：同じ番号の間は同じ線、次の番号では引き直す。回数を数える', () => {
  const rng = seededRandom(5);
  const game = createGame({ hint: true }, rng);
  const a = useHint(game, rng);
  const b = useHint(game, rng);
  assert.equal(b.line, a.line);
  assert.equal(game.hints, 2);

  const [ball] = nextBalls(game);
  tap(game, ball.x, ball.y, 1000);
  const c = useHint(game, rng);
  assert.notEqual(c.line, a.line);
  assert.equal(game.hints, 3);
  // ヒントはタイムにもミスにも影響しない
  assert.equal(game.misses, 0);
});

test('ヒント：ボールが反対側へ動いたときだけ引き直す', () => {
  const balls = [
    { n: 1, x: 100, y: 100, r: 20, angle: 0, color: 0 },
    { n: 2, x: 300, y: 600, r: 20, angle: 0, color: 0 },
  ];
  const rng = seededRandom(6);
  const game = createGameFromBoard({ hint: true }, balls, rng);
  const a = useHint(game, rng);
  assert.equal(a.side, 'top');

  // 同じ側で少し動いただけなら同じ線
  balls[0].x += 30;
  assert.equal(useHint(game, rng).line, a.line);

  // 反対側へ動いたら引き直す
  balls[0].y = 560;
  const c = useHint(game, rng);
  assert.notEqual(c.line, a.line);
  assert.equal(c.side, 'bottom');
  assert.ok(clearOf(c.line, balls[0]));
});

test('ヒント：組の番では、先に来る読みを持つボールを基準にする', () => {
  const balls = [
    { n: 6, x: 60, y: 60, r: 20, angle: 0, color: 0 },
    { n: 9, x: 300, y: 600, r: 20, angle: 0, color: 0 },
  ];
  const game = createGameFromBoard({ hint: true }, balls);
  const h = useHint(game, seededRandom(7));
  assert.equal(h.side, 'top');
  assert.ok(clearOf(h.line, balls[0]));
});

test('ヒント：動きがあっても、線は次のボールにかからない', () => {
  const rng = seededRandom(8);
  const game = createGame({ hint: true, motion: 'wind' }, rng);
  for (let i = 0; i < 20; i++) {
    for (let s = 0; s < 30; s++) stepMotion(game.motion, game.balls, rng);
    const h = useHint(game, rng);
    const [ball] = nextBalls(game);
    assert.ok(clearOf(h.line, ball));
    assert.equal(sideOf(h.line, ball), h.side);
  }
});

test('ヒント：クリア後は何もしない', () => {
  const game = createGameFromBoard({ hint: true }, [{ n: 1, x: 50, y: 50, r: 20, angle: 0, color: 0 }]);
  tap(game, 50, 50, 1000);
  assert.equal(useHint(game, seededRandom(9)), null);
  assert.equal(game.hints, 0);
});
