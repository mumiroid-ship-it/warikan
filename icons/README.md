# アイコン画像の置き場所

画像は後から入れます。次の名前とサイズで、このフォルダに置いてください。

| ファイル | サイズ | 使う場所 |
|---|---|---|
| favicon.png | 32×32 以上の正方形 | index.html の favicon |
| apple-touch-icon.png | 180×180 | index.html の apple-touch-icon |
| icon-192.png | 192×192 | manifest.webmanifest |
| icon-512.png | 512×512 | manifest.webmanifest |

名前を変えるときは、index.html、manifest.webmanifest、sw.js の3か所を同じ名前にそろえてください。
画像を置いたあとは、sw.js の VERSION を上げると、保存済みのファイルが新しくなります。
