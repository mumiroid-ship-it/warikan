# 割り勘

複数人の支払いを記録して、誰が誰にいくら送ればよいかを計算するWebアプリです。
依存ライブラリはありません。データはブラウザの localStorage に保存します。

## 動かし方

```
npm start        # http://localhost:8080 で開く（python3 が必要）
npm test         # 計算処理のテスト（Node.js 18 以上）
```

## 構成

| 場所 | 内容 |
|---|---|
| `index.html` | 画面とCSP（外部通信を許可しない設定） |
| `src/app.js` | 画面の処理と保存 |
| `src/logic/settle.js` | 計算処理（画面に依存しない） |
| `src/logic/settle.test.js` | 計算処理のテスト |
| `sw.js` | オフライン対応。ファイルを変えたら `VERSION` を上げる |
| `manifest.webmanifest` / `icons/` | PWAの設定とアイコン（`icons/README.md` を参照） |
| `scripts/build-preview.mjs` | 確認用に1つのHTMLにまとめる（配布には使わない） |
