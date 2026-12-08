// custom の設定画面（項目名と選択肢）。DOM に触る。
// 画面には項目名と選択肢だけを置く。説明は書かない（CLAUDE.md の UI の方針）。

import { CUSTOM_ITEMS } from './config.js';

/** 項目名と、選択肢の表示名（値を文字列にしたものがキー）。並びは CUSTOM_ITEMS の順 */
const LABELS = {
  n: { name: 'ボール数' },
  size: { name: '大きさ', values: { same: '同じ', std: '標準', mix: '差が大きい' } },
  color: { name: '色', values: { 8: '8色', 2: '2色', gray: 'グレー' } },
  vanish: { name: '正解したボール', values: { true: '消える', false: '消えない' } },
  motion: {
    name: '動き',
    values: { none: 'なし', gravity: '重力 強', lowgravity: '重力 弱', wind: '風', bug: '虫' },
  },
  swirl: { name: 'かきまぜ', values: { true: 'あり', false: 'なし' } },
  orient: { name: '番号の向き', values: { random: 'ランダム', upright: '正立' } },
  lock: { name: 'ミスの停止時間', values: { 300: '0.3秒', 600: '0.6秒', 1000: '1秒' } },
  flash: { name: '正解時に光る', values: { true: 'あり', false: 'なし' } },
  numbers: { name: '番号', values: { seq: '連続', skip: '飛び番号' } },
  order: { name: '順番', values: { asc: '正順', desc: '逆順' } },
  next: { name: 'NEXT 表示', values: { true: 'あり', false: 'なし' } },
  hint: { name: 'ヒント', values: { true: 'あり', false: 'なし' } },
};

const valueLabel = (key, v) => LABELS[key].values?.[String(v)] ?? String(v);

/** 設定画面の項目を container に並べる。選んだ値は form.settings に入る */
export function buildSettingsForm(container) {
  const form = { settings: {}, buttons: new Map() };
  container.replaceChildren();
  for (const item of CUSTOM_ITEMS) {
    const group = document.createElement('div');
    group.className = 'item';
    group.setAttribute('role', 'group');

    const name = document.createElement('span');
    name.className = 'item-name';
    name.id = `item-${item.key}`;
    name.textContent = LABELS[item.key].name;
    group.setAttribute('aria-labelledby', name.id);

    const choices = document.createElement('div');
    choices.className = `choices${item.values.length > 4 ? ' is-many' : ''}`;
    const buttons = item.values.map((v) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'choice';
      btn.textContent = valueLabel(item.key, v);
      btn.addEventListener('click', () => setFormValue(form, item.key, v));
      choices.append(btn);
      return [v, btn];
    });
    form.buttons.set(item.key, buttons);
    group.append(name, choices);
    container.append(group);
  }
  return form;
}

function setFormValue(form, key, value) {
  form.settings[key] = value;
  for (const [v, btn] of form.buttons.get(key)) btn.setAttribute('aria-pressed', String(v === value));
}

/** 設定画面に設定を入れる */
export function setFormSettings(form, settings) {
  for (const item of CUSTOM_ITEMS) setFormValue(form, item.key, settings[item.key]);
}
