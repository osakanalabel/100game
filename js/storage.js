// 記録と設定の読み書き。localStorage にはこのファイルからだけ触る。
// オンラインランキングを足すときは、このファイルを差し替える。
// loadData・saveData 以外は純粋関数（Node からテストできる）。

import {
  DIFFICULTIES,
  HISTORY_SIZE,
  STORAGE_KEY,
  STORAGE_VERSION,
  CUSTOM_ITEMS,
  CUSTOM_DEFAULTS,
  CUSTOM_RECORD_LIMIT,
  PRESET_LIMIT,
  PRESET_NAME_MAX,
  PRESET_AUTO_NAME,
} from './config.js';

// ---------- custom の設定と記録のキー ----------

/** 設定の値を、記録のキーに書く文字列にする（true → on、false → off） */
function encodeValue(v) {
  if (v === true) return 'on';
  if (v === false) return 'off';
  return String(v);
}

/**
 * custom の記録のキー（SPEC 11.2）。項目の決まった順に `キー=値` を `;` でつなぐ。
 * 新しく作ったときの値と同じ項目は含めない（すべてその値なら空文字列）。
 */
export function customKey(settings) {
  const s = normalizeSettings(settings);
  return CUSTOM_ITEMS.filter((item) => s[item.key] !== item.default)
    .map((item) => `${item.key}=${encodeValue(s[item.key])}`)
    .join(';');
}

/** 設定を、すべての項目がそろった正しい値にする。知らない値は新しく作ったときの値にする */
export function normalizeSettings(settings) {
  const out = {};
  for (const item of CUSTOM_ITEMS) {
    const v = settings?.[item.key];
    out[item.key] = item.values.includes(v) ? v : item.default;
  }
  return out;
}

// ---------- 保存データ ----------

const emptyRecord = () => ({ best: null, history: [] });

export function emptyData() {
  const records = {};
  for (const d of DIFFICULTIES) records[d] = emptyRecord();
  return {
    version: STORAGE_VERSION,
    records,
    custom: [], // { key, best, history }。最後に遊んだ順（新しいものが先）
    presets: [], // { id, name, settings }
    lastPreset: null, // 最後に遊んだ名前付きの設定の id
    settings: { muted: false },
  };
}

/** 保存された文字列を読む。版 1 なら版 2 に移す。壊れていたり知らない版なら空のデータを返す */
export function parseData(raw) {
  const data = emptyData();
  if (!raw) return data;
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return data;
  }
  if (!parsed || typeof parsed !== 'object') return data;
  if (parsed.version === 1) return migrateV1(parsed);
  if (parsed.version !== STORAGE_VERSION) return data;

  for (const d of DIFFICULTIES) data.records[d] = readRecord(parsed.records?.[d]);
  if (Array.isArray(parsed.custom)) {
    const seen = new Set();
    for (const c of parsed.custom) {
      if (typeof c?.key !== 'string' || seen.has(c.key)) continue;
      seen.add(c.key);
      data.custom.push({ key: c.key, ...readRecord(c) });
    }
    data.custom = data.custom.slice(0, CUSTOM_RECORD_LIMIT);
  }
  if (Array.isArray(parsed.presets)) {
    const ids = new Set();
    for (const p of parsed.presets) {
      if (!Number.isInteger(p?.id) || ids.has(p.id) || typeof p.name !== 'string') continue;
      ids.add(p.id);
      data.presets.push({ id: p.id, name: p.name, settings: normalizeSettings(p.settings) });
    }
    data.presets = data.presets.slice(0, PRESET_LIMIT);
  }
  if (data.presets.some((p) => p.id === parsed.lastPreset)) data.lastPreset = parsed.lastPreset;
  data.settings.muted = parsed.settings?.muted === true;
  return data;
}

/**
 * 版 1 → 2（SPEC 11.3）。practice・easy・normal はそのまま、hard は custom の
 * `color=gray` の記録に移し、maniac は捨てる。ミュートの設定は引き継ぐ。
 */
function migrateV1(old) {
  const data = emptyData();
  for (const d of DIFFICULTIES) data.records[d] = readRecord(old.records?.[d]);
  const hard = readRecord(old.records?.hard);
  if (hard.best || hard.history.length > 0) {
    data.custom.push({ key: customKey({ ...CUSTOM_DEFAULTS, color: 'gray' }), ...hard });
  }
  data.settings.muted = old.settings?.muted === true;
  return data;
}

function readRecord(r) {
  const out = emptyRecord();
  if (!r) return out;
  if (isRecord(r.best)) out.best = r.best;
  if (Array.isArray(r.history)) out.history = r.history.filter(isRecord).slice(0, HISTORY_SIZE);
  return out;
}

function isRecord(v) {
  return (
    v != null &&
    Number.isFinite(v.time) &&
    Number.isFinite(v.misses) &&
    (v.hints === undefined || Number.isFinite(v.hints)) &&
    typeof v.date === 'string'
  );
}

// ---------- 記録 ----------

function pushRecord(r, record) {
  const previousBest = r.best;
  const isBest = previousBest == null || record.time < previousBest.time;
  if (isBest) r.best = record;
  r.history = [record, ...r.history].slice(0, HISTORY_SIZE);
  return { isBest, previousBest };
}

/**
 * practice・easy・normal の記録を足す。data をその場で更新する。
 * @param record {{time:number, misses:number, date:string}}
 * @returns {{isBest:boolean, previousBest:object|null}}
 */
export function addRecord(data, difficulty, record) {
  return pushRecord(data.records[difficulty], record);
}

/**
 * custom の記録を足す。設定の中身ごとに残し、最後に遊んだ順に並べ替える。
 * 50組を超えたら、一番前に遊んだ組から消す。
 * @param record {{time:number, misses:number, hints:number, date:string}}
 */
export function addCustomRecord(data, settings, record) {
  const key = customKey(settings);
  let entry = data.custom.find((c) => c.key === key);
  if (!entry) entry = { key, ...emptyRecord() };
  const result = pushRecord(entry, record);
  data.custom = [entry, ...data.custom.filter((c) => c !== entry)].slice(0, CUSTOM_RECORD_LIMIT);
  return result;
}

/** custom の設定の記録。まだなければ空の記録 */
export function customRecord(data, settings) {
  const key = customKey(settings);
  return data.custom.find((c) => c.key === key) ?? emptyRecord();
}

// ---------- 名前付きの設定 ----------

/** 名前を整える。前後の空白を取り、8文字（全角・半角とも1文字）までにする */
export function cleanName(name) {
  return Array.from(String(name ?? '').trim())
    .slice(0, PRESET_NAME_MAX)
    .join('');
}

/** 名前を付けなかったときの名前。「custom 1」「custom 2」…のうち、使われていない一番小さいもの */
export function autoName(data) {
  const used = new Set(data.presets.map((p) => p.name));
  for (let i = 1; ; i++) {
    const name = `${PRESET_AUTO_NAME} ${i}`;
    if (!used.has(name)) return name;
  }
}

/** 設定を保存する。いっぱい（20個）なら null */
export function addPreset(data, name, settings) {
  if (data.presets.length >= PRESET_LIMIT) return null;
  const id = data.presets.reduce((max, p) => Math.max(max, p.id), 0) + 1;
  const preset = { id, name: cleanName(name) || autoName(data), settings: normalizeSettings(settings) };
  data.presets.push(preset);
  return preset;
}

/** 設定を書き換える。記録は中身に結び付くので、書き換えた中身の記録に切り替わる */
export function updatePreset(data, id, name, settings) {
  const preset = data.presets.find((p) => p.id === id);
  if (!preset) return null;
  const others = { presets: data.presets.filter((p) => p !== preset) };
  preset.name = cleanName(name) || autoName(others);
  preset.settings = normalizeSettings(settings);
  return preset;
}

/** 設定を削除する。記録は消さない */
export function deletePreset(data, id) {
  data.presets = data.presets.filter((p) => p.id !== id);
  if (data.lastPreset === id) data.lastPreset = null;
}

// ---------- localStorage ----------

export function loadData() {
  try {
    return parseData(globalThis.localStorage?.getItem(STORAGE_KEY));
  } catch {
    return emptyData();
  }
}

export function saveData(data) {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // 保存できない環境（プライベートモードなど）でも遊べるようにする
  }
}
