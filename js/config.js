// ゲームの定数。数値はここに集め、ほかのファイルに直接書かない。
// 各値の理由は SPEC.md を参照。

/** 盤面の論理サイズ（9:16） */
export const FIELD_W = 360;
export const FIELD_H = 640;

export const BALL_COUNT = 100;

/**
 * ボールの大きさ（SPEC 2.3）。盤面が埋まる割合と直径の比を決め、ボール数から直径を逆算する。
 * groups の share は、ボールが覆う面積のうちその組が占める割合。
 * 標準は 100個で 30〜48、20個で 67〜107 になる（埋まる割合 52.9%）。
 */
export const SIZE_PRESETS = {
  same: { fill: 0.48, groups: [{ share: 1, ratio: 1.1 }] },
  std: { fill: 0.529, groups: [{ share: 1, ratio: 1.6 }] },
  // 大玉まじり：ボール数の5%（最低2個）を大玉にし、残りを小さめにそろえる
  mix: {
    fill: 0.52,
    groups: [
      { share: 0.36, ratio: 4 / 3, countRate: 0.05, countMin: 2 },
      { share: 0.64, ratio: 9 / 7 },
    ],
  },
};

/** ボール同士の最小の隙間 */
export const BALL_GAP = 1;

/** 1個あたりの配置の試行回数。超えたら盤面全体を作り直す */
export const PLACE_TRIES = 5000;

/** 盤面全体の作り直しの上限 */
export const MAX_REBUILDS = 50;

/** 当たり判定：ボールの縁からこの距離（論理座標）以内なら当たり */
export const HIT_MAX_DIST = 12;

/** カウントダウン */
export const COUNTDOWN_FROM = 3;
export const COUNTDOWN_STEP_MS = 800;

/** 回して見分けがつかない組。組の番号の番なら、どちらのボールでも正解 */
export const PAIRS = [
  [6, 9],
  [66, 99],
  [68, 89],
  [86, 98],
];

/**
 * custom の設定項目（SPEC 6.1）。並びは記録のキーの順（11.2）。
 * base は normal の値で、記録のキーの基準（11.2）。記録のキーが変わるので、あとから変えない。
 */
export const CUSTOM_ITEMS = [
  { key: 'n', values: [10, 20, 30, 40, 50, 60, 70, 80, 90, 100], base: 100 },
  { key: 'size', values: ['same', 'std', 'mix'], base: 'std' },
  { key: 'color', values: ['8', '2', 'gray'], base: '8' },
  { key: 'vanish', values: [true, false], base: false },
  { key: 'motion', values: ['none', 'gravity', 'lowgravity', 'wind', 'bug'], base: 'none' },
  { key: 'swirl', values: [true, false], base: false },
  { key: 'orient', values: ['random', 'upright'], base: 'random' },
  { key: 'lock', values: [300, 600, 1000], base: 300 },
  { key: 'flash', values: [true, false], base: true },
  { key: 'numbers', values: ['seq', 'skip'], base: 'seq' },
  { key: 'order', values: ['asc', 'desc'], base: 'asc' },
  { key: 'next', values: [true, false], base: true },
  { key: 'hint', values: [true, false], base: false },
];

/** custom の基準の設定（normal と同じ）。記録のキーの基準で、足りない項目もこの値で補う */
export const CUSTOM_BASE = Object.freeze(
  Object.fromEntries(CUSTOM_ITEMS.map((item) => [item.key, item.base])),
);

/** 「新しく作る」を押したときの custom の設定（SPEC 6.1）。記録のキーには使わないので、変えてよい */
export const CUSTOM_NEW = Object.freeze({ ...CUSTOM_BASE, n: 30, vanish: true, hint: true });

/** practice のボール数（直径は「標準」で 67〜107 になる） */
export const PRACTICE_COUNT = 20;

/** 決まった難易度。並びはタイトル画面の表示順。中身は custom と同じ形の設定 */
export const DIFFICULTIES = ['practice', 'easy', 'normal'];

export const DIFFICULTY_SETTINGS = {
  practice: { ...CUSTOM_BASE, n: PRACTICE_COUNT, vanish: true },
  easy: { ...CUSTOM_BASE, vanish: true },
  normal: { ...CUSTOM_BASE },
};

/** 飛び番号：N 個を 1〜（N × この値）から選ぶ */
export const SKIP_RANGE_RATE = 1.5;

/** ボールの色と、その上に載せる番号の文字色 */
export const BALL_COLORS = [
  { fill: '#e5484d', text: '#ffffff' },
  { fill: '#f76b15', text: '#ffffff' },
  { fill: '#f5c400', text: '#3a2e00' },
  { fill: '#2f9e5f', text: '#ffffff' },
  { fill: '#0f9fb3', text: '#ffffff' },
  { fill: '#3e63dd', text: '#ffffff' },
  { fill: '#8e4ec6', text: '#ffffff' },
  { fill: '#e93d82', text: '#ffffff' },
];

export const GRAY_COLOR = { fill: '#6f7682', text: '#ffffff' };

/** 2色のときに使う色（BALL_COLORS の赤と青の番号） */
export const TWO_COLORS = [0, 5];

/** 記録 */
export const HISTORY_SIZE = 10;
/** custom の記録を残す組の数（最後に遊んだ順） */
export const CUSTOM_RECORD_LIMIT = 50;
/** 名前付きの設定の数と、名前の文字数の上限 */
export const PRESET_LIMIT = 20;
export const PRESET_NAME_MAX = 8;
/** 名前を付けなかった設定の名前（「custom 1」…） */
export const PRESET_AUTO_NAME = 'custom';
/** localStorage のキー。名前の v1 は最初の版のなごり。データの版は中身の version で見分ける */
export const STORAGE_KEY = '100game:v1';
export const STORAGE_VERSION = 2;

/** 演出の長さ（ミリ秒）。入力を待たせない */
export const RIPPLE_MS = 380;
export const FLASH_MS = 160;
export const POP_MS = 220;
export const SHAKE_MS = 260;

/**
 * 動き（SPEC 6.2）とかきまぜ（6.3）。長さは論理座標、時間はミリ秒、加速度は 論理座標/秒²。
 * 強さはプレイヤーが選べない。遊んで調整する。
 */
export const MOTION_STEP_MS = 1000 / 120; // 1ステップの長さ（固定）。長いと積もった山を押し戻しきれない
export const MOTION_MAX_STEPS = 6; // 1フレームで進める最大のステップ数。遅れた分は捨てる
export const MOTION_ITERATIONS = 16; // ぶつかったボールを押し戻す反復の回数
export const MOTION_GAP = 0.5; // 押し戻すときに空ける隙間
export const MOTION_PAIR_MARGIN = 8; // ぶつかりうる組を集めるときの余裕（1ステップで動く距離より大きく）
/** 速さの減衰（1秒あたり）。動きの種類ごと */
export const MOTION_DRAG = { none: 4, gravity: 1.5, lowgravity: 6, wind: 1.5, bug: 8 };

export const GRAVITY_ACCEL = 1800;
/** 重力 弱：減衰と釣り合って、秒速 27 前後で沈む（一番上のボールが山に着くまで8秒前後） */
export const LOW_GRAVITY_ACCEL = 160;
/** 重力：見せる前に積もらせる。全ボールがこの速さを下回ったら積もったとみなす */
export const GRAVITY_SETTLE_SPEED = 3;
export const GRAVITY_SETTLE_MAX_STEPS = 2400;

export const WIND_ACCEL = 260;
export const WIND_ACCEL_MIN_RATE = 0.6; // 風の強さは WIND_ACCEL の この割合〜1倍で変わる
export const WIND_HOLD_MIN_MS = 4000; // 向きを変えるまでの間隔
export const WIND_HOLD_MAX_MS = 7000;
export const WIND_TURN_MS = 1000; // 次の向きへ変わるのにかける時間

export const BUG_ACCEL = 960; // 走っている間の加速度（減衰と釣り合って秒速 120 前後）
export const BUG_REST_MIN_MS = 1500;
export const BUG_REST_MAX_MS = 5000;
export const BUG_RUN_MIN_MS = 250;
export const BUG_RUN_MAX_MS = 700;

export const SWIRL_RADIUS = 100;
export const SWIRL_MS = 1200;
export const SWIRL_ACCEL = 1400; // 渦の中心の近くでの接線方向の加速度。外側と終わり際ほど弱い

/** ヒント（SPEC 6.5）：線の位置は盤面の中央 ±この値、傾きは ±この角度（度） */
export const HINT_OFFSET = 60;
export const HINT_TILT_DEG = 15;
export const HINT_BALL_MARGIN = 4; // 線とボールの縁の最小の間隔
export const HINT_TRIES = 50;
export const HINT_MS = 900; // 線と光を出す時間
