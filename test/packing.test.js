import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBoard, packCircles, sizeGroups } from '../js/packing.js';
import { seededRandom } from '../js/random.js';
import { FIELD_W, FIELD_H, BALL_GAP, BALL_COLORS, CUSTOM_ITEMS } from '../js/config.js';

const EPS = 1e-9;

/** 全ボールが盤面の内側にあり、互いに重ならない */
function assertPacked(balls, label) {
  for (const b of balls) {
    assert.ok(b.x - b.r >= -EPS && b.x + b.r <= FIELD_W + EPS, `横にはみ出し ${label}`);
    assert.ok(b.y - b.r >= -EPS && b.y + b.r <= FIELD_H + EPS, `縦にはみ出し ${label}`);
  }
  for (let i = 0; i < balls.length; i++) {
    for (let j = i + 1; j < balls.length; j++) {
      const a = balls[i];
      const b = balls[j];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      assert.ok(dist + EPS >= a.r + b.r + BALL_GAP, `重なり ${label}`);
    }
  }
}

/** 直径がどれかの組の範囲に入っている */
function assertDiameters(balls, groups, label) {
  for (const b of balls) {
    const d = b.r * 2;
    assert.ok(
      groups.some((g) => d >= g.dMin - EPS && d <= g.dMax + EPS),
      `直径 ${d} が範囲外 ${label}`,
    );
  }
}

test('大きさ：標準は 100個で 30〜48、20個で 67〜107', () => {
  assert.deepEqual(sizeGroups(100, 'std'), [{ count: 100, dMin: 30, dMax: 48 }]);
  assert.deepEqual(sizeGroups(20, 'std'), [{ count: 20, dMin: 67, dMax: 107 }]);
});

test('大きさ：同じは比 1.1 前後、差が大きいは5%前後の大玉と残り', () => {
  const [same] = sizeGroups(100, 'same');
  assert.deepEqual([same.dMin, same.dMax], [36, 39]);

  const [big, small] = sizeGroups(100, 'mix');
  assert.equal(big.count, 5);
  assert.equal(small.count, 95);
  assert.ok(small.dMin >= 28, '大玉まじりでも小さいボールは 28 以上');
  assert.ok(big.dMin > small.dMax * 2, '大玉ははっきり大きい');
  for (const n of [10, 20]) assert.equal(sizeGroups(n, 'mix')[0].count, 2);
});

test('盤面：100個すべてが盤面に収まり、重ならず、直径が 30〜48', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const balls = createBoard(seededRandom(seed));
    assert.equal(balls.length, 100);
    assertPacked(balls, `seed=${seed}`);
    assertDiameters(balls, [{ dMin: 30, dMax: 48 }], `seed=${seed}`);
    for (const b of balls) {
      assert.ok(b.angle >= 0 && b.angle < Math.PI * 2);
      assert.ok(Number.isInteger(b.color) && b.color >= 0 && b.color < BALL_COLORS.length);
    }
  }
});

test('盤面（practice）：20個すべてが盤面に収まり、重ならず、直径が 67〜107', () => {
  for (let seed = 1; seed <= 50; seed++) {
    const balls = createBoard(seededRandom(seed), { count: 20 });
    assert.equal(balls.length, 20);
    assert.deepEqual(
      balls.map((b) => b.n).sort((a, b) => a - b),
      Array.from({ length: 20 }, (_, i) => i + 1),
    );
    assertPacked(balls, `seed=${seed}`);
    assertDiameters(balls, [{ dMin: 67, dMax: 107 }], `seed=${seed}`);
  }
});

test('盤面（custom）：大きさ3種類 × ボール数 10〜100 のどれでも全ボールが収まる', () => {
  const counts = CUSTOM_ITEMS.find((i) => i.key === 'n').values;
  for (const size of ['same', 'std', 'mix']) {
    for (const count of counts) {
      const groups = sizeGroups(count, size);
      assert.equal(groups.reduce((a, g) => a + g.count, 0), count);
      for (let seed = 1; seed <= 8; seed++) {
        const label = `${size} ${count}個 seed=${seed}`;
        const balls = createBoard(seededRandom(seed * 1000 + count), { count, size });
        assert.equal(balls.length, count, label);
        assertPacked(balls, label);
        assertDiameters(balls, groups, label);
      }
    }
  }
});

test('盤面：番号は1〜100がちょうど1回ずつ。番号を渡せばその番号を使う', () => {
  const nums = createBoard(seededRandom(7)).map((b) => b.n).sort((a, b) => a - b);
  assert.deepEqual(nums, Array.from({ length: 100 }, (_, i) => i + 1));

  const given = [3, 8, 15, 21, 29, 30, 33, 40, 41, 44];
  const balls = createBoard(seededRandom(7), { count: 10, numbers: given });
  assert.deepEqual(balls.map((b) => b.n).sort((a, b) => a - b), given);
});

test('盤面：同じ種なら同じ配置、違う種なら違う配置', () => {
  const a = createBoard(seededRandom(42));
  const b = createBoard(seededRandom(42));
  const c = createBoard(seededRandom(43));
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
});

test('充填：どうしても置けなければ例外を投げる', () => {
  assert.throws(() =>
    packCircles(seededRandom(1), { count: 10, dMin: 300, dMax: 300, tries: 20, maxRebuilds: 3 }),
  );
});
