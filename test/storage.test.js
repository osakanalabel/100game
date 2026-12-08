import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  emptyData,
  parseData,
  addRecord,
  addCustomRecord,
  customRecord,
  customKey,
  normalizeSettings,
  cleanName,
  autoName,
  addPreset,
  updatePreset,
  deletePreset,
} from '../js/storage.js';
import {
  DIFFICULTIES,
  HISTORY_SIZE,
  STORAGE_VERSION,
  CUSTOM_BASE,
  CUSTOM_NEW,
  CUSTOM_RECORD_LIMIT,
  PRESET_LIMIT,
} from '../js/config.js';

const rec = (time, misses = 0) => ({ time, misses, date: '2026-11-22T00:00:00.000Z' });
const crec = (time, hints = 0) => ({ ...rec(time), hints });

test('記録：空や壊れたデータは空の記録になる', () => {
  for (const raw of [null, '', '{', '"x"', 'null', JSON.stringify({ version: STORAGE_VERSION + 1 })]) {
    const data = parseData(raw);
    assert.deepEqual(data, emptyData());
    for (const d of DIFFICULTIES) assert.equal(data.records[d].best, null);
  }
  assert.equal(STORAGE_VERSION, 2);
  assert.deepEqual(DIFFICULTIES, ['practice', 'easy', 'normal']);
});

test('記録：速いタイムだけがベストを更新する', () => {
  const data = emptyData();
  assert.equal(addRecord(data, 'easy', rec(50000)).isBest, true);
  assert.equal(addRecord(data, 'easy', rec(60000)).isBest, false);
  const r = addRecord(data, 'easy', rec(40000));
  assert.equal(r.isBest, true);
  assert.equal(r.previousBest.time, 50000);
  assert.equal(data.records.easy.best.time, 40000);
  assert.equal(data.records.normal.best, null);
});

test('記録：履歴は新しい順に最大10回', () => {
  const data = emptyData();
  for (let i = 1; i <= HISTORY_SIZE + 3; i++) addRecord(data, 'normal', rec(i * 1000));
  const h = data.records.normal.history;
  assert.equal(h.length, HISTORY_SIZE);
  assert.equal(h[0].time, (HISTORY_SIZE + 3) * 1000);
});

// ---------- custom の記録のキー ----------

test('キー：normal の値なら空文字列', () => {
  assert.equal(customKey(CUSTOM_BASE), '');
  assert.equal(customKey({}), '');
});

test('キー：新しく作ったときの値は、normal と違う項目だけが入る', () => {
  assert.equal(customKey(CUSTOM_NEW), 'n=30;vanish=on;hint=on');
});

test('キー：標準と違う項目だけを、決まった順に キー=値 で並べる', () => {
  const s = { ...CUSTOM_BASE, next: false, motion: 'bug', color: '2', size: 'same', n: 50 };
  assert.equal(customKey(s), 'n=50;size=same;color=2;motion=bug;next=off');
  assert.equal(customKey({ vanish: true, swirl: true, hint: true, flash: false }), 'vanish=on;swirl=on;flash=off;hint=on');
  assert.equal(customKey({ motion: 'gravity' }), 'motion=gravity');
  assert.equal(customKey({ motion: 'lowgravity' }), 'motion=lowgravity');
  assert.equal(
    customKey({ orient: 'upright', lock: 1000, numbers: 'skip', order: 'desc' }),
    'orient=upright;lock=1000;numbers=skip;order=desc',
  );
});

test('キー：同じ設定なら、項目の並びが違っても同じ文字列', () => {
  const a = { n: 30, color: 'gray', hint: true };
  const b = { hint: true, color: 'gray', n: 30, size: 'std' };
  assert.equal(customKey(a), customKey(b));
  assert.equal(customKey(a), 'n=30;color=gray;hint=on');
});

test('キー：知らない値は標準の値として扱う', () => {
  assert.deepEqual(normalizeSettings({ n: 15, motion: 'spin', lock: 0 }), { ...CUSTOM_BASE });
});

// ---------- custom の記録 ----------

test('custom の記録：設定の中身ごとに分かれ、ヒント回数も残る', () => {
  const data = emptyData();
  addCustomRecord(data, { n: 50 }, crec(30000, 2));
  addCustomRecord(data, { n: 50 }, crec(25000, 1));
  addCustomRecord(data, { n: 60 }, crec(40000));
  assert.equal(customRecord(data, { n: 50 }).best.time, 25000);
  assert.equal(customRecord(data, { n: 50 }).history[1].hints, 2);
  assert.equal(customRecord(data, { n: 60 }).best.time, 40000);
  assert.equal(customRecord(data, { n: 70 }).best, null);
});

test('custom の記録：最後に遊んだ順に並び、50組を超えたら一番前に遊んだ組から消える', () => {
  const data = emptyData();
  const settingsOf = (i) => ({ n: (i % 10) * 10 + 10, lock: [300, 600, 1000][Math.floor(i / 10) % 3], hint: i >= 30 });
  // 60 通りの設定を作る
  const all = Array.from({ length: 60 }, (_, i) => settingsOf(i));
  assert.equal(new Set(all.map(customKey)).size, 60);

  for (let i = 0; i < CUSTOM_RECORD_LIMIT; i++) addCustomRecord(data, all[i], crec(1000 + i));
  // 一番前に遊んだ組（0）をもう一度遊ぶと、先頭に来る
  addCustomRecord(data, all[0], crec(500));
  assert.equal(data.custom[0].key, customKey(all[0]));
  assert.equal(data.custom.length, CUSTOM_RECORD_LIMIT);

  // 51組目を足すと、一番前に遊んだ組（いまは 1）が消える
  addCustomRecord(data, all[50], crec(2000));
  assert.equal(data.custom.length, CUSTOM_RECORD_LIMIT);
  assert.equal(customRecord(data, all[1]).best, null);
  assert.equal(customRecord(data, all[0]).best.time, 500);
  assert.equal(customRecord(data, all[2]).best.time, 1002);
});

// ---------- 版の移行 ----------

test('版の移行：版 1 の hard は color=gray の記録へ、maniac は捨て、ミュートは引き継ぐ', () => {
  const v1 = {
    version: 1,
    records: {
      practice: { best: rec(9000), history: [rec(9000)] },
      easy: { best: rec(50000, 1), history: [rec(50000, 1), rec(55000)] },
      normal: { best: null, history: [] },
      hard: { best: rec(90000, 3), history: [rec(90000, 3), rec(99000)] },
      maniac: { best: rec(200000), history: [rec(200000)] },
    },
    settings: { muted: true },
  };
  const data = parseData(JSON.stringify(v1));
  assert.equal(data.version, 2);
  assert.deepEqual(data.records.practice, v1.records.practice);
  assert.deepEqual(data.records.easy, v1.records.easy);
  assert.deepEqual(data.records.normal, v1.records.normal);
  assert.equal(data.records.hard, undefined);
  assert.equal(data.records.maniac, undefined);

  assert.equal(data.custom.length, 1);
  assert.equal(data.custom[0].key, 'color=gray');
  assert.deepEqual(customRecord(data, { color: 'gray' }).best, rec(90000, 3));
  assert.equal(customRecord(data, { color: 'gray' }).history.length, 2);
  assert.ok(!JSON.stringify(data).includes('200000'), 'maniac の記録が残っている');

  assert.equal(data.settings.muted, true);
  assert.deepEqual(data.presets, []);
});

test('版の移行：hard を遊んでいなければ custom の記録は作らない', () => {
  const data = parseData(JSON.stringify({ version: 1, records: { hard: { best: null, history: [] } } }));
  assert.deepEqual(data.custom, []);
  assert.equal(data.settings.muted, false);
});

// ---------- 名前付きの設定 ----------

test('名前付きの設定：名前は前後の空白を取り、8文字まで（全角・半角とも1文字）', () => {
  assert.equal(cleanName('  虫100  '), '虫100');
  assert.equal(cleanName('あいうえおかきくけこ'), 'あいうえおかきく');
  assert.equal(cleanName('abcdefghij'), 'abcdefgh');
  assert.equal(cleanName('😀😀😀😀😀😀😀😀😀'), '😀😀😀😀😀😀😀😀');
});

test('名前付きの設定：名前がなければ custom 1、custom 2…（空いた番号を使う）', () => {
  const data = emptyData();
  assert.equal(addPreset(data, '', {}).name, 'custom 1');
  assert.equal(addPreset(data, '  ', {}).name, 'custom 2');
  const named = addPreset(data, '虫', { motion: 'bug' });
  assert.equal(named.name, '虫');
  deletePreset(data, data.presets[0].id);
  assert.equal(autoName(data), 'custom 1');
});

test('名前付きの設定：20個まで', () => {
  const data = emptyData();
  for (let i = 0; i < PRESET_LIMIT; i++) assert.ok(addPreset(data, `s${i}`, {}));
  assert.equal(addPreset(data, 'over', {}), null);
  assert.equal(data.presets.length, PRESET_LIMIT);
  assert.equal(new Set(data.presets.map((p) => p.id)).size, PRESET_LIMIT);
});

test('名前付きの設定：書き換えると、書き換えた中身の記録に切り替わる。削除しても記録は消えない', () => {
  const data = emptyData();
  const p = addPreset(data, '虫', { motion: 'bug' });
  addCustomRecord(data, p.settings, crec(80000));
  data.lastPreset = p.id;

  updatePreset(data, p.id, '虫50', { motion: 'bug', n: 50 });
  assert.equal(p.name, '虫50');
  assert.equal(customRecord(data, p.settings).best, null);

  updatePreset(data, p.id, '虫', { motion: 'bug' });
  assert.equal(customRecord(data, p.settings).best.time, 80000);

  deletePreset(data, p.id);
  assert.deepEqual(data.presets, []);
  assert.equal(data.lastPreset, null);
  assert.equal(customRecord(data, { motion: 'bug' }).best.time, 80000);
});

test('記録：保存して読み戻せる', () => {
  const data = emptyData();
  addRecord(data, 'normal', rec(123456, 4));
  const p = addPreset(data, 'グレー', { color: 'gray', n: 70 });
  addCustomRecord(data, p.settings, crec(70000, 3));
  data.lastPreset = p.id;
  data.settings.muted = true;
  const back = parseData(JSON.stringify(data));
  assert.deepEqual(back, data);
});

test('記録：壊れた設定や記録は読み飛ばす', () => {
  const raw = JSON.stringify({
    version: 2,
    records: { easy: { best: { time: 'x' }, history: [rec(1), null, { time: 2 }] } },
    custom: [{ key: 'n=50', best: rec(5), history: [] }, { key: 'n=50', best: rec(1), history: [] }, { best: rec(1) }],
    presets: [{ id: 1, name: 'a', settings: { n: 999 } }, { id: 1, name: 'dup' }, { id: 'x', name: 'b' }],
    lastPreset: 7,
  });
  const data = parseData(raw);
  assert.equal(data.records.easy.best, null);
  assert.equal(data.records.easy.history.length, 1);
  assert.deepEqual(data.custom.map((c) => c.best.time), [5]);
  assert.deepEqual(data.presets, [{ id: 1, name: 'a', settings: { ...CUSTOM_BASE } }]);
  assert.equal(data.lastPreset, null);
});
