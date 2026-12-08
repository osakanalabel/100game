import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createGame,
  createGameFromBoard,
  tap,
  partnerOf,
  pickNumbers,
  nextBalls,
  candidates,
} from '../js/game.js';
import { seededRandom } from '../js/random.js';
import { PAIRS, DIFFICULTIES, CUSTOM_BASE, CUSTOM_NEW, TWO_COLORS, BALL_COLORS } from '../js/config.js';

const find = (game, n) => game.balls.find((b) => b.n === n);
const tapBall = (game, b, t) => tap(game, b.x, b.y, t);

/** 番号 n のボールの中心をタップする */
function tapNumber(game, n, t) {
  const b = find(game, n);
  assert.ok(b, `番号 ${n} のボールが盤面にない`);
  return tapBall(game, b, t);
}

/** 次のボールを押し続ける。stop(game) が true になったら止める。最後の結果と時刻を返す */
function play(game, { t = 0, stop = (g) => g.cleared } = {}) {
  let last = null;
  while (!stop(game)) {
    const [ball] = nextBalls(game);
    assert.ok(ball, '次のボールが見つからない');
    last = tapBall(game, ball, (t += 1000));
    assert.notEqual(last.type, 'miss', `next=${game.next} でミス`);
  }
  return { last, t };
}

/** 番号 target の番になるまで押し進める */
const advanceTo = (game, target) => play(game, { stop: (g) => g.next === target }).t;

/** 決まった番号の盤面（重ならないよう横一列に並べる） */
function boardOf(numbers) {
  return numbers.map((n, i) => ({
    n,
    x: 30 + (i % 6) * 60,
    y: 30 + Math.floor(i / 6) * 60,
    r: 15,
    angle: 0,
    color: 0,
  }));
}

test('組：4組は互いに相手、それ以外は組ではない', () => {
  for (const [a, b] of PAIRS) {
    assert.equal(partnerOf(a), b);
    assert.equal(partnerOf(b), a);
  }
  for (const n of [16, 91, 19, 61, 18, 81, 60, 1]) assert.equal(partnerOf(n), null);
});

for (const difficulty of DIFFICULTIES) {
  test(`${difficulty}：1から最後の番号まで押すとクリアする`, () => {
    const game = createGame(difficulty, seededRandom(3));
    const { last } = play(game);
    assert.equal(last.type, 'clear');
    assert.equal(last.index, game.count);
    assert.equal(last.number, game.count);
    assert.equal(game.misses, 0);
  });
}

test('practice：ボールは1〜20の20個で、20番でクリアする', () => {
  const game = createGame('practice', seededRandom(41));
  assert.equal(game.count, 20);
  assert.deepEqual(
    game.balls.map((b) => b.n).sort((a, b) => a - b),
    Array.from({ length: 20 }, (_, i) => i + 1),
  );
  const t = advanceTo(game, 20);
  assert.equal(game.balls.length, 1);
  assert.equal(tapNumber(game, 20, t + 1000).type, 'clear');
});

test('practice：easy と同じく、正解したボールが消える', () => {
  const game = createGame('practice', seededRandom(42));
  assert.equal(game.settings.vanish, true);
  assert.equal(game.settings.color, '8');
  tapNumber(game, 1, 1000);
  assert.equal(game.balls.length, 19);
});

test('practice：6の番に「9」、9の番に残った「6」で進める', () => {
  const game = createGame('practice', seededRandom(43));
  let t = advanceTo(game, 6);
  assert.equal(tapNumber(game, 9, (t += 1000)).type, 'correct');
  t = advanceTo(game, 9);
  assert.equal(tapNumber(game, 6, (t += 1000)).type, 'correct');
  assert.equal(game.next, 10);
});

test('組（normal）：4組とも、先の番で後の番号を押し、後の番でも同じボールを押してよい', () => {
  for (const [a, b] of PAIRS) {
    const game = createGame('normal', seededRandom(a));
    let t = advanceTo(game, a);
    assert.equal(tapNumber(game, b, (t += 1000)).type, 'correct', `${a} の番に ${b}`);
    t = advanceTo(game, b);
    assert.equal(tapNumber(game, b, (t += 1000)).type, 'correct', `${b} の番にもう一度 ${b}`);
    assert.equal(game.next, b + 1);
  }
});

test('組（easy）：片方が消えたあとは、残った方が正解になる', () => {
  for (const [a, b] of PAIRS) {
    const game = createGame('easy', seededRandom(a));
    let t = advanceTo(game, a);
    assert.equal(tapNumber(game, b, (t += 1000)).type, 'correct', `${a} の番に ${b}`);
    assert.equal(find(game, b), undefined, `${b} が消えていない`);
    t = advanceTo(game, b);
    assert.equal(tapNumber(game, a, (t += 1000)).type, 'correct', `${b} の番に残った ${a}`);
  }
});

test('組：正立のときは組の規則が効かない', () => {
  const game = createGame({ orient: 'upright' }, seededRandom(7));
  assert.ok(game.balls.every((b) => b.angle === 0));
  const t = advanceTo(game, 6);
  assert.equal(tapNumber(game, 9, t + 1000).type, 'miss');
  assert.equal(tapNumber(game, 6, t + 5000).type, 'correct');
});

test('ミス：ミス回数が増え、停止中のタップは無視されミスに数えない', () => {
  const game = createGame('normal', seededRandom(11));
  const lock = game.settings.lock;
  assert.equal(lock, 300);
  assert.equal(tapNumber(game, 50, 1000).type, 'miss');
  assert.equal(game.misses, 1);

  assert.equal(tapNumber(game, 1, 1000 + lock - 1).type, 'locked');
  assert.equal(tapNumber(game, 50, 1000 + lock - 1).type, 'locked');
  assert.equal(game.misses, 1);
  assert.equal(game.next, 1);

  assert.equal(tapNumber(game, 1, 1000 + lock).type, 'correct');
  assert.equal(game.next, 2);
});

test('ミス（custom）：停止時間 0.6秒・1秒が効く', () => {
  for (const lock of [600, 1000]) {
    const game = createGame({ lock }, seededRandom(12));
    tapNumber(game, 50, 1000);
    assert.equal(tapNumber(game, 1, 1000 + lock - 1).type, 'locked');
    assert.equal(tapNumber(game, 1, 1000 + lock).type, 'correct');
  }
});

test('ミス：何もないところのタップは無視される', () => {
  const game = createGameFromBoard('easy', [{ n: 1, x: 10, y: 10, r: 15, angle: 0, color: 0 }]);
  assert.equal(tap(game, 300, 600, 1000).type, 'ignored');
  assert.equal(game.misses, 0);
});

test('easy：正解したボールが消える', () => {
  const game = createGame('easy', seededRandom(21));
  tapNumber(game, 1, 1000);
  assert.equal(game.balls.length, 99);
  assert.equal(find(game, 1), undefined);
});

test('normal：正解しても消えず、配置も変わらない', () => {
  const game = createGame('normal', seededRandom(22));
  const before = game.balls;
  tapNumber(game, 1, 1000);
  assert.equal(game.balls, before);
  assert.equal(game.balls.length, 100);
});

test('custom：基準の設定は normal と同じで、足りない項目はその値で補う', () => {
  assert.deepEqual(createGame({}, seededRandom(1)).settings, createGame('normal', seededRandom(1)).settings);
  assert.deepEqual(createGame({}, seededRandom(1)).settings, { ...CUSTOM_BASE });
});

test('custom：新しく作ったときの値は、ボール数 30・消える・ヒントあり で、ほかは normal と同じ', () => {
  assert.deepEqual(CUSTOM_NEW, { ...CUSTOM_BASE, n: 30, vanish: true, hint: true });
  const game = createGame({ ...CUSTOM_NEW }, seededRandom(1));
  assert.equal(game.balls.length, 30);
});

test('custom：ボール数と消える・消えない', () => {
  for (const n of [10, 50]) {
    for (const vanish of [true, false]) {
      const game = createGame({ n, vanish }, seededRandom(n));
      assert.equal(game.balls.length, n);
      tapNumber(game, 1, 1000);
      assert.equal(game.balls.length, vanish ? n - 1 : n);
    }
  }
});

test('custom：色（8色・2色・グレー）', () => {
  const colors = (color) => new Set(createGame({ color }, seededRandom(5)).balls.map((b) => b.color));
  assert.equal(colors('8').size, BALL_COLORS.length);
  assert.deepEqual([...colors('2')].sort(), [...TWO_COLORS].sort());
  assert.equal(createGame({ color: 'gray' }, seededRandom(5)).settings.color, 'gray');
});

test('custom：向き（ランダム・正立）', () => {
  const angles = (orient) => createGame({ orient }, seededRandom(6)).balls.map((b) => b.angle);
  assert.ok(angles('upright').every((a) => a === 0));
  assert.ok(new Set(angles('random')).size > 50);
});

test('飛び番号：1〜（N × 1.5）から重ならずに N 個選ぶ', () => {
  for (const n of [10, 20, 50, 100]) {
    for (let seed = 1; seed <= 20; seed++) {
      const nums = pickNumbers(n, 'skip', seededRandom(seed));
      assert.equal(nums.length, n);
      assert.equal(new Set(nums).size, n);
      assert.ok(nums.every((v) => Number.isInteger(v) && v >= 1 && v <= n * 1.5));
    }
  }
  assert.deepEqual(pickNumbers(5, 'seq', seededRandom(1)), [1, 2, 3, 4, 5]);
  assert.notDeepEqual(pickNumbers(20, 'skip', seededRandom(1)), pickNumbers(20, 'skip', seededRandom(2)));
});

test('飛び番号：正順なら小さい順、逆順なら大きい順に進む', () => {
  for (const order of ['asc', 'desc']) {
    const game = createGame({ n: 50, numbers: 'skip', orient: 'upright', order }, seededRandom(8));
    const sorted = game.balls.map((b) => b.n).sort((a, b) => (order === 'asc' ? a - b : b - a));
    const seen = [];
    let t = 0;
    while (!game.cleared) {
      seen.push(game.next);
      assert.equal(tapNumber(game, game.next, (t += 1000)).type === 'miss', false);
    }
    assert.deepEqual(seen, sorted);
  }
});

test('逆順：N から 1 まで下がり、1 でクリアする', () => {
  const game = createGame({ n: 30, order: 'desc' }, seededRandom(9));
  assert.equal(game.next, 30);
  assert.equal(tapNumber(game, 1, 1000).type, 'miss');
  const { last } = play(game, { t: 5000 });
  assert.equal(last.type, 'clear');
  assert.equal(last.number, 1);
  assert.equal(last.index, 30);
});

test('どの設定の組み合わせでも、次のボールを押し続ければミスなくクリアできる', () => {
  let seed = 100;
  for (const numbers of ['seq', 'skip']) {
    for (const order of ['asc', 'desc']) {
      for (const vanish of [true, false]) {
        for (const orient of ['random', 'upright']) {
          for (const n of [10, 70, 100]) {
            const game = createGame({ n, numbers, order, vanish, orient }, seededRandom(seed++));
            const { last } = play(game);
            assert.equal(last.type, 'clear');
            assert.equal(game.misses, 0);
            assert.equal(game.progress, n);
          }
        }
      }
    }
  }
});

// ---------- 2通りの読み（SPEC 4.1） ----------

test('2通りの読み：6 はある、9 はない（表の1〜4行目）', () => {
  const mk = () => {
    const game = createGameFromBoard({}, boardOf([5, 6, 7, 8, 10]));
    assert.equal(tapNumber(game, 5, 1000).type, 'correct');
    assert.equal(game.next, 6, 'NEXT は先の読み');
    return game;
  };

  // 6 のボールを押す → 「6」として正解。次は 7
  let game = mk();
  let r = tapNumber(game, 6, 2000);
  assert.equal(r.type, 'correct');
  assert.equal(r.number, 6);
  assert.equal(game.next, 7);

  // 7 を押す → 正解。6 のボールは「9」に確定。8 より先に 6 のボールはミス
  game = mk();
  assert.equal(tapNumber(game, 7, 2000).type, 'correct');
  assert.equal(game.next, 8);
  assert.equal(tapNumber(game, 6, 3000).type, 'miss');
  // 8 のあとに 6 のボールを押す → 「9」として正解
  assert.equal(tapNumber(game, 8, 5000).type, 'correct');
  assert.equal(game.next, 9);
  r = tapNumber(game, 6, 6000);
  assert.equal(r.type, 'correct');
  assert.equal(r.number, 9);
  assert.equal(tapNumber(game, 10, 7000).type, 'clear');
});

test('2通りの読み：9 はある、6 はない（表の5〜6行目）', () => {
  const mk = () => {
    const game = createGameFromBoard({}, boardOf([5, 7, 8, 9, 10]));
    tapNumber(game, 5, 1000);
    assert.equal(game.next, 6, '9 のボールを「6」と読める');
    return game;
  };

  // 9 のボールを押す → 「6」として正解。次は 7
  let game = mk();
  const r = tapNumber(game, 9, 2000);
  assert.equal(r.type, 'correct');
  assert.equal(r.number, 6);
  assert.equal(game.next, 7);

  // 7 を押す → 正解。9 のボールは「9」のまま
  game = mk();
  assert.equal(tapNumber(game, 7, 2000).type, 'correct');
  assert.equal(tapNumber(game, 9, 3000).type, 'miss');
  assert.equal(tapNumber(game, 8, 5000).type, 'correct');
  assert.equal(tapNumber(game, 9, 6000).number, 9);
});

test('2通りの読み：「消える」でも同じように進む', () => {
  const game = createGameFromBoard({ vanish: true }, boardOf([5, 6, 7]));
  tapNumber(game, 5, 1000);
  assert.equal(tapNumber(game, 7, 2000).type, 'correct');
  assert.equal(game.next, 9);
  assert.equal(tapNumber(game, 6, 3000).type, 'clear');
  assert.equal(game.balls.length, 0);
});

test('2通りの読み：組が2つ同時に片方だけある', () => {
  // 66（99 なし）と 68（89 なし）
  let game = createGameFromBoard({}, boardOf([65, 66, 67, 68, 70]));
  tapNumber(game, 65, 1000);
  assert.deepEqual(candidates(game).map((c) => c.value), [66, 67]);
  assert.equal(tapNumber(game, 67, 2000).type, 'correct'); // 66 は「99」に確定
  assert.deepEqual(candidates(game).map((c) => c.value), [68, 70]);
  assert.equal(tapNumber(game, 70, 3000).type, 'correct'); // 68 は「89」に確定
  assert.equal(game.next, 89);
  assert.equal(tapNumber(game, 66, 4000).type, 'miss'); // 89 が先
  assert.equal(tapNumber(game, 68, 5000).number, 89);
  assert.equal(tapNumber(game, 66, 6000).number, 99);
  assert.ok(game.cleared);

  // 間の番号がないとき：66 を飛ばして 68 を押してよい
  game = createGameFromBoard({}, boardOf([65, 66, 68, 70]));
  tapNumber(game, 65, 1000);
  assert.deepEqual(candidates(game).map((c) => c.value), [66, 68, 70]);
  assert.equal(tapNumber(game, 68, 2000).number, 68);
  assert.equal(game.next, 70);
  assert.equal(tapNumber(game, 66, 3000).type, 'miss');
  assert.equal(tapNumber(game, 70, 4000).type, 'correct');
  assert.equal(tapNumber(game, 66, 5000).number, 99);
  assert.ok(game.cleared);
});

test('2通りの読み：逆順では向きを逆にして効く', () => {
  // 9 はある、6 はない：9 のボールは「9」が先、飛ばすと「6」に確定
  let game = createGameFromBoard({ order: 'desc' }, boardOf([10, 9, 8, 7, 5]));
  tapNumber(game, 10, 1000);
  assert.equal(game.next, 9);
  assert.equal(tapNumber(game, 8, 2000).type, 'correct');
  assert.equal(tapNumber(game, 9, 3000).type, 'miss'); // 「6」に確定したので 7 が先
  assert.equal(tapNumber(game, 7, 5000).type, 'correct');
  assert.equal(tapNumber(game, 9, 6000).number, 6);
  assert.equal(tapNumber(game, 5, 7000).type, 'clear');

  // 6 はある、9 はない：6 のボールを「9」と読んで、10 の次に押せる
  game = createGameFromBoard({ order: 'desc' }, boardOf([10, 8, 7, 6, 5]));
  tapNumber(game, 10, 1000);
  assert.equal(game.next, 9);
  const r = tapNumber(game, 6, 2000);
  assert.equal(r.number, 9);
  assert.equal(game.next, 8);
});

test('2通りの読み：組の両方が盤面にあるときは使わない', () => {
  const game = createGameFromBoard({}, boardOf([5, 6, 7, 8, 9]));
  tapNumber(game, 5, 1000);
  assert.deepEqual(candidates(game).map((c) => c.value), [6]);
  assert.equal(tapNumber(game, 7, 2000).type, 'miss');
});

test('2通りの読み：正立のときは使わない', () => {
  const game = createGameFromBoard({ orient: 'upright' }, boardOf([5, 6, 7]));
  tapNumber(game, 5, 1000);
  assert.deepEqual(candidates(game).map((c) => c.value), [6]);
  assert.equal(tapNumber(game, 7, 2000).type, 'miss');
});

test('次のボール：先に来る読みを持つボールが先に来る', () => {
  const game = createGameFromBoard('normal', boardOf([5, 6, 7, 8, 9]));
  tapNumber(game, 5, 1000);
  assert.deepEqual(nextBalls(game).map((b) => b.n), [6, 9]);
});

test('未知の難易度は例外', () => {
  assert.throws(() => createGame('nomal', seededRandom(1)));
  assert.throws(() => createGame('hard', seededRandom(1)));
});
