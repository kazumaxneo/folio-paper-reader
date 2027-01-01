# Paper Radar × Folio 3.0.0

[GitHub Releases](https://github.com/kazumaxneo/folio-paper-reader/releases/tag/v3.0.0) でお使いの端末の ZIP を選び、書き込み可能なフォルダに展開してください。Apple Silicon は macOS-arm64、Intel Mac は macOS-x64、Windows は Windows-x64 です。

- Mac は Folio.command、Windows は Folio.cmd を開きます。初回のMacでは同梱のPythonを展開します。起動中はターミナルを閉じないでください。署名・公証済みアプリではありません。管理端末では組織のルールに従ってください。
- ブラウザで http://127.0.0.1:8796/paper を開きます。旧版が同じポートで起動中の場合は、作業を保存して旧版を終了してください。
- 「テーマ設定」で検索語を登録し、「AI新着」で期間、件数、公開PDFの取得と定期更新を設定します。検索語と期間はEurope PMCへ送られます。取得可能なPDFはPMCなどから保存します。初期テーマは例です。
- 文献管理のローカルAIには「Folio」からモデル設定で Qwen3 4B と実行エンジンを追加してください。モデルは同梱しません。端末により導入できない場合も検索・整理・閲覧は利用できます。
- 複数文献にチェックして分類・読了記録・一括翻訳ができます。翻訳はFolioで対象・送信先・モデルを確認してから開始します。外部AI利用時は資料が送信され、サービスによっては料金がかかります。権利のある文献だけを扱い、AIの結果は原文と照合してください。
- Wordでは「連携・更新」から「アプリで更新」で原稿のコピーを更新できます。任意のWord用テンプレートは未署名のVBAです。MacではWordの「ツール」→「テンプレートとアドイン」で追加します。マクロを許可できない場合はアプリ内更新をお使いください。
- 文献管理データはMacの ~/Library/Application Support/FolioRadar またはWindowsの %LOCALAPPDATA%/FolioRadar に保存します。PDFとの手動紐付け、訳文、図解はブラウザのサイトデータに保存します。端末間の自動同期はありません。移行前に書き出してください。
- 実行環境はNode.jsとPythonです。macOS用Pythonは [python-build-standalone](https://github.com/astral-sh/python-build-standalone/releases/tag/20261215) のCPython 3.12.16、Windows用はCPython 3.12です。第三者ライセンスは同梱の各ファイルをご覧ください。
