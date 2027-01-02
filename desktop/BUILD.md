# デスクトップ版をmacOSで作成する

Node.js 24、Python 3.12以降、Xcode Command Line Tools、GitHub CLIを使います。リポジトリ直下から、空の .build フォルダで開始します。3.1.0の公式ZIPにあるPython、OCRデータ、依存パッケージを再利用します。個人のインストール先は使用しません。

```zsh
set -e
npm ci
FOLIO_PORT=18799 npm test
(cd radar && npm ci && npm run build)
mkdir .build
(
 cd .build
 gh release download v3.1.0 -R kazumaxneo/folio-paper-reader -p '*.zip' -p SHA256SUMS.txt
 tr -d '\r' <SHA256SUMS.txt | shasum -a 256 -c -
 gh release download v45.8.3 -R electron/electron -p 'electron-v45.8.3-darwin-arm64.zip' -p 'electron-v45.8.3-darwin-x64.zip' -p 'electron-v45.8.3-win32-x64.zip' -p SHASUMS256.txt
 grep -E 'electron-v45.8.3-(darwin-(arm64|x64)|win32-x64).zip$' SHASUMS256.txt | shasum -a 256 -c -
 for f in *.zip; do ditto -x -k "$f" "${f%.zip}"; done
 npm install --prefix . resedit@3.1.1 playwright-core@1.66.1
 sips -s format png -z 1024 1024 ../Core/dist/paper.webp --out icon.png
 mkdir Folio.iconset
 for n in 16 32 128 256 512; do
   sips -z $n $n icon.png --out Folio.iconset/icon_${n}x$n.png
   sips -z $((n*2)) $((n*2)) icon.png --out Folio.iconset/icon_${n}x$n@2x.png
 done
 iconutil -c icns Folio.iconset
)
python3 desktop/package.py macOS-arm64 macOS-x64 Windows-x64
python3 -B -X utf8 tests/genres.py
node desktop/check.cjs
node desktop/translation-test.cjs
python3 desktop/archive.py
```

画面テストはWindows x64、Apple Silicon Mac、Intel Macに対応しています。別の場所に展開済みの場合は環境変数 FOLIO_TEST_EXE に実行ファイルの絶対パスを指定できます。ポート18796を空けてから実行してください。テスト用の文献とプロファイルを .build 内に作成します。配布物は .build/release に出力します。Appleの公証とWindowsのコード署名は含みません。
