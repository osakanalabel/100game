// エントリ。画面遷移、入力、描画ループ。

import {
  COUNTDOWN_FROM,
  COUNTDOWN_STEP_MS,
  DIFFICULTIES,
  BALL_COLORS,
  GRAY_COLOR,
  SHAKE_MS,
  CUSTOM_DEFAULTS,
  PRESET_LIMIT,
  PRESET_NAME_MAX,
} from './config.js';
import { createGame, tap } from './game.js';
import { advanceMotion, isMoving } from './motion.js';
import { useHint } from './hint.js';
import { createTimer, startTimer, pauseTimer, elapsed, formatTime } from './timer.js';
import {
  loadData,
  saveData,
  addRecord,
  addCustomRecord,
  customRecord,
  addPreset,
  updatePreset,
  deletePreset,
  autoName,
} from './storage.js';
import { buildSettingsForm, setFormSettings } from './custom-ui.js';
import { Renderer, effect } from './render.js';
import { Sound } from './audio.js';
import { registerServiceWorker } from './pwa.js';

const $ = (id) => document.getElementById(id);

const screens = { title: $('title'), custom: $('custom'), edit: $('edit'), game: $('game') };
const overlays = { countdown: $('countdown'), pause: $('pause'), result: $('result') };

const sound = new Sound();
const renderer = new Renderer($('board'));
const data = loadData();
sound.muted = data.settings.muted;

/** 'title' | 'countdown' | 'playing' | 'paused' | 'result' */
let phase = 'title';
let game = null;
/**
 * 遊んでいるもの。difficulty は practice・easy・normal のとき、presetId は custom のとき
 * @type {{label:string, settings:object|null, difficulty:string|null, presetId:number|null} | null}
 */
let current = null;
/** 設定画面で書き換えている設定の id（新しく作るときは null） */
let editingId = null;
let timer = null;
let effects = [];
let shakeUntil = 0;
let countdownHandles = [];

// ---------- 画面 ----------

function showScreen(name) {
  for (const [key, el] of Object.entries(screens)) el.hidden = key !== name;
}

function showOverlay(name) {
  for (const [key, el] of Object.entries(overlays)) el.hidden = key !== name;
}

const bestText = (record) => (record?.best ? formatTime(record.best.time) : '--:--.--');

function renderTitle() {
  for (const d of DIFFICULTIES) {
    document.querySelector(`[data-best="${d}"]`).textContent = bestText(data.records[d]);
  }
  // custom ボタンには、最後に遊んだ設定の名前とベストを出す
  const last = data.presets.find((p) => p.id === data.lastPreset);
  $('custom-last').textContent = last?.name ?? '';
  $('custom-best').textContent = last ? bestText(customRecord(data, last.settings)) : '--:--.--';
}

function showTitle() {
  showScreen('title');
  renderTitle();
}

// ---------- custom 画面 ----------

const EDIT_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z M13 7l4 4" fill="none"/></svg>';

function showCustom() {
  const list = $('preset-list');
  list.replaceChildren(
    ...data.presets.map((preset) => {
      const li = document.createElement('li');
      li.className = 'preset-row';

      const play = document.createElement('button');
      play.type = 'button';
      play.className = 'level';
      const name = document.createElement('span');
      name.className = 'level-name preset-name';
      name.textContent = preset.name;
      const best = document.createElement('span');
      best.className = 'level-best';
      best.textContent = bestText(customRecord(data, preset.settings));
      play.append(name, best);
      play.addEventListener('click', () => startPreset(preset));

      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'icon-btn';
      edit.setAttribute('aria-label', `${preset.name} を編集`);
      edit.innerHTML = EDIT_ICON;
      edit.addEventListener('click', () => showEdit(preset.id));

      li.append(play, edit);
      return li;
    }),
  );
  $('preset-new').disabled = data.presets.length >= PRESET_LIMIT;
  showScreen('custom');
}

// ---------- 設定画面 ----------

const form = buildSettingsForm($('edit-items'));

function showEdit(id) {
  editingId = id;
  const preset = data.presets.find((p) => p.id === id);
  $('edit-name').value = preset?.name ?? '';
  $('edit-name').placeholder = preset ? '' : autoName(data);
  setFormSettings(form, preset?.settings ?? CUSTOM_DEFAULTS);
  $('edit-delete').hidden = !preset;
  $('confirm').hidden = true;
  showScreen('edit');
  screens.edit.scrollTop = 0;
}

function saveEdit() {
  const name = $('edit-name').value;
  if (editingId == null) addPreset(data, name, form.settings);
  else updatePreset(data, editingId, name, form.settings);
  saveData(data);
  showCustom();
}

function deleteEdit() {
  deletePreset(data, editingId);
  saveData(data);
  $('confirm').hidden = true;
  showCustom();
}

/** 名前は8文字まで（全角・半角とも1文字）。日本語の変換中は切らない */
function limitName(e) {
  if (e.isComposing) return;
  const input = $('edit-name');
  const chars = Array.from(input.value);
  if (chars.length > PRESET_NAME_MAX) input.value = chars.slice(0, PRESET_NAME_MAX).join('');
}

function renderMute() {
  for (const btn of document.querySelectorAll('[data-mute]')) {
    btn.setAttribute('aria-pressed', String(sound.muted));
    btn.setAttribute('aria-label', sound.muted ? '音を出す' : '音を消す');
    btn.classList.toggle('is-muted', sound.muted);
  }
}

const isGray = () => game.settings.color === 'gray';

function updateHud() {
  $('hud-next').textContent = game.next == null ? '—' : String(game.next);
  $('hud-misses').textContent = String(game.misses);
}

// ---------- 進行 ----------

function startDifficulty(difficulty) {
  startGame({ label: difficulty, settings: null, difficulty, presetId: null });
}

function startPreset(preset) {
  data.lastPreset = preset.id;
  saveData(data);
  startGame({ label: preset.name, settings: { ...preset.settings }, difficulty: null, presetId: preset.id });
}

function startGame(target) {
  sound.unlock();
  current = target;
  game = createGame(target.difficulty ?? target.settings, Math.random);
  timer = createTimer();
  effects = [];
  shakeUntil = 0;
  $('hud-difficulty').textContent = target.label;
  $('hud-hint').hidden = !game.settings.hint;
  $('hud-next-box').classList.toggle('is-off', !game.settings.next);
  $('hud-time').textContent = formatTime(0);
  showScreen('game');
  renderer.resize();
  renderer.setBoard(game.balls, isGray());
  updateHud();
  runCountdown();
}

function clearCountdown() {
  for (const h of countdownHandles) clearTimeout(h);
  countdownHandles = [];
}

/** 盤面を隠して 3・2・1 を数え、表示した瞬間に計測を始める（再開も同じ） */
function runCountdown() {
  clearCountdown();
  phase = 'countdown';
  showOverlay('countdown');
  const num = $('countdown-num');
  for (let i = 0; i < COUNTDOWN_FROM; i++) {
    countdownHandles.push(
      setTimeout(() => {
        num.textContent = String(COUNTDOWN_FROM - i);
        num.classList.remove('tick');
        void num.offsetWidth; // アニメーションをやり直す
        num.classList.add('tick');
        sound.countdown();
      }, i * COUNTDOWN_STEP_MS),
    );
  }
  countdownHandles.push(
    setTimeout(() => {
      showOverlay(null);
      phase = 'playing';
      startTimer(timer, performance.now());
      sound.start();
    }, COUNTDOWN_FROM * COUNTDOWN_STEP_MS),
  );
}

function pause() {
  if (phase !== 'playing' && phase !== 'countdown') return;
  clearCountdown();
  pauseTimer(timer, performance.now());
  phase = 'paused';
  showOverlay('pause');
}

function resume() {
  if (phase !== 'paused') return;
  sound.unlock();
  runCountdown();
}

function quit() {
  clearCountdown();
  phase = 'title';
  game = null;
  showOverlay(null);
  showTitle();
}

function finish(time) {
  phase = 'result';
  const record = { time: Math.round(time), misses: game.misses, date: new Date().toISOString() };
  const custom = current.difficulty == null;
  let result;
  if (custom) {
    result = addCustomRecord(data, current.settings, { ...record, hints: game.hints });
  } else {
    result = addRecord(data, current.difficulty, record);
  }
  const { isBest, previousBest } = result;
  saveData(data);
  const best = custom ? customRecord(data, current.settings).best : data.records[current.difficulty].best;

  $('result-difficulty').textContent = current.label;
  $('result-time').textContent = formatTime(record.time);
  $('result-misses').textContent = String(record.misses);
  // ヒント回数は、ヒント「あり」のときだけ出す
  $('result-hints-row').hidden = !game.settings.hint;
  $('result-hints').textContent = String(game.hints);
  const bestEl = $('result-best');
  if (isBest) {
    bestEl.textContent = previousBest ? `ベスト更新（前回 ${formatTime(previousBest.time)}）` : 'はじめての記録';
    bestEl.classList.add('is-new');
  } else {
    bestEl.textContent = `ベスト ${formatTime(best.time)}`;
    bestEl.classList.remove('is-new');
  }
  showOverlay('result');
}

// ---------- 入力 ----------

function onPointerDown(e) {
  if (phase !== 'playing') return;
  e.preventDefault();
  const now = performance.now();
  const p = renderer.toField(e.clientX, e.clientY);
  const result = tap(game, p.x, p.y, elapsed(timer, now));

  switch (result.type) {
    case 'correct':
    case 'clear': {
      sound.correct(result.index, game.count);
      effects.push(effect.ripple(p.x, p.y, now));
      if (game.settings.vanish) {
        const color = isGray() ? GRAY_COLOR.fill : BALL_COLORS[result.ball.color].fill;
        effects.push(effect.pop(result.ball, color, now));
        renderer.setBoard(game.balls, isGray());
      } else if (game.settings.flash) {
        effects.push(effect.flash(result.ball, now));
      }
      updateHud();
      if (result.type === 'clear') {
        pauseTimer(timer, now);
        sound.clear();
        $('hud-time').textContent = formatTime(elapsed(timer, now));
        finish(elapsed(timer, now));
      }
      break;
    }
    case 'miss':
      sound.miss();
      shakeUntil = now + SHAKE_MS;
      effects.push(effect.miss(result.ball, now));
      updateHud();
      break;
    default:
      break;
  }
}

function onHint() {
  if (phase !== 'playing' || !game.settings.hint) return;
  const now = performance.now();
  const h = useHint(game, Math.random);
  if (h) effects.push(effect.hint(h, now));
}

// ---------- ループ ----------

function frame(now) {
  if (phase !== 'title' && game) {
    if (phase === 'playing') {
      const t = elapsed(timer, now);
      $('hud-time').textContent = formatTime(t);
      // 動きは計測している間だけ進める（隠している間は経過時間が止まるので、動きも止まる）
      advanceMotion(game.motion, game.balls, t, Math.random);
    }
    effects = effects.filter((fx) => now - fx.t0 < fx.duration);
    renderer.draw({
      hidden: phase === 'countdown' || phase === 'paused',
      effects,
      now,
      shakeUntil,
      moving: isMoving(game.motion),
    });
  }
  requestAnimationFrame(frame);
}

// ---------- 配線 ----------

for (const btn of document.querySelectorAll('[data-difficulty]')) {
  btn.addEventListener('click', () => startDifficulty(btn.dataset.difficulty));
}
for (const btn of document.querySelectorAll('[data-mute]')) {
  btn.addEventListener('click', () => {
    sound.muted = !sound.muted;
    data.settings.muted = sound.muted;
    saveData(data);
    if (!sound.muted) sound.unlock();
    renderMute();
  });
}
$('hud-pause').addEventListener('click', pause);
$('hud-hint').addEventListener('click', onHint);
$('resume').addEventListener('click', resume);
$('quit').addEventListener('click', quit);
$('retry').addEventListener('click', () => startGame(current));
$('to-custom').addEventListener('click', showCustom);
$('custom-back').addEventListener('click', showTitle);
$('preset-new').addEventListener('click', () => showEdit(null));
$('edit-back').addEventListener('click', showCustom);
$('edit-save').addEventListener('click', saveEdit);
$('edit-delete').addEventListener('click', () => ($('confirm').hidden = false));
$('confirm-yes').addEventListener('click', deleteEdit);
$('confirm-no').addEventListener('click', () => ($('confirm').hidden = true));
$('edit-name').addEventListener('input', limitName);
$('edit-name').addEventListener('compositionend', limitName);
$('edit-name').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.isComposing) e.target.blur();
});
$('to-title').addEventListener('click', quit);
$('board').addEventListener('pointerdown', onPointerDown);

document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause();
});
window.addEventListener('resize', () => {
  if (phase !== 'title') renderer.resize();
});

renderMute();
showTitle();
// フォントが読み込まれる前に描くと別の字形になるので、先に読み込んでおく
document.fonts
  ?.load('700 32px "Roboto Mono"')
  .then(() => {
    renderer.dirty = true; // 読み込み前に描いた盤面を描き直す
  })
  .catch(() => {});
requestAnimationFrame(frame);
registerServiceWorker();
