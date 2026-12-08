# 100game

1から100までのボールを順番にタップして、タイムを競うブラウザゲーム。スマホ向けで、PCでも遊べる。

**遊ぶ** → https://osakanalabel.github.io/100game/

<img src="assets/qr.svg" width="160" alt="https://osakanalabel.github.io/100game/ の QR コード">

## 難易度

| | |
|---|---|
| practice | 1〜20で練習 |
| easy | タップしたボールが消える |
| normal | 消えない |
| custom | ボール数、大きさ、色、動き（重力・風・虫）、飛び番号、逆順、ヒントなどを組み合わせる |

## 開発

ビルドなし、依存なし。

```sh
npx serve .     # 手元で遊ぶ
node --test     # テスト
```

仕様は [SPEC.md](SPEC.md) にあります。
