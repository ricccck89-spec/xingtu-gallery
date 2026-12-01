# Xingtu Gallery（星図ギャラリー）

<p align="center">
  <a href="README.md">English</a> | <a href="README.zh-CN.md">简体中文</a> | <strong>日本語</strong>
</p>

<p align="center">
  <img alt="Platform" src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS-blue">
  <img alt="Python" src="https://img.shields.io/badge/python-3.10%2B%20(3.12%20recommended)-brightgreen">
  <img alt="Architecture" src="https://img.shields.io/badge/frontend-Zero--Build%20Vanilla%20JS-orange">
</p>

> **Douyin / 小紅書（RED）/ Weibo / Instagram / X（Twitter）** 対応のローカル完結型クリエイター作品ライブラリ＆メディアワークベンチ。ギャラリー管理、マルチプラットフォーム探索・一括ダウンロード、iPhone Live Photos（`HEIC + MOV`）変換、動画コマ送りフレーム抽出、独立した **ComfyUI** バッチ処理ワークベンチを備えています。

---

## 概要

**Xingtu Gallery** は `DouK-Lite` コアで動作する完全ローカルのデスクトップ Web アプリケーション（Windows / macOS 対応）です。「**ローカルクリエイター作品庫 ＋ オールインワン素材ツール台**」をコンセプトに設計されています。

- **Windows**：ルート配下の `DouK-Lite\星图画廊.vbs`（または `DouK-Lite\scripts\启动.cmd`）をダブルクリック。
- **macOS**：`DouK-Lite/星图画廊.command` をダブルクリック（または `bash DouK-Lite/scripts/start_mac.sh` を実行）。

専用の Chrome `--app` ウィンドウで起動し（Chrome が見つからない場合は既定のブラウザを使用）、ウィンドウを閉じるとバックグラウンドサーバーも自動終了します。

### 主な機能

- **ギャラリー（Gallery）**：クリエイター一覧と全作品フィード。ダウンロード済みの画像・動画・Live Photos をクリエイター別／時系列で閲覧でき、メディア種別フィルタ・検索・並び替え・ページングに対応。HEIC プレビュー、動画内フレームスクラバー、ComfyUI 生成元の系譜表示、システムゴミ箱への移動を備えたビューアを内蔵しています。
- **探索＆ダウンロード（Discover）**：**小紅書・Douyin・Weibo・Instagram・X** のおすすめ／フォローフィードをローカル UI から直接ブラウズし、プラットフォーム横断検索、クリエイタープロフィール閲覧、重複排除付きの一括選択ダウンロードが可能です。単一投稿やクリエイター全作品の URL 解析にも対応しています。
- **ツール（Tools）**：
  - **Live Photos 変換**：保存ディレクトリ内のライブ動画をスキャンし、iPhone 互換の `HEIC + MOV` ペアへ一括変換・パッケージ化します（出力先：`LivePhotos\`）。
  - **動画フレーム抽出**：クリエイターごとにローカル動画を展開し、FPS 自動検出、フィルムストリップサムネイル、矢印キーによるコマ送り、原解像度 PNG 出力（`截帧\`）、ブラウザでデコードできない動画に対する `ffmpeg` 鮮明フレーム自動抽出に対応しています。
- **ComfyUI ワークベンチ**：マルチプロンプトパイプライン、出力チェーン実行、リアルタイム生成プレビュー、プリセット管理、サブギャラリー自動整理を備えた独立バッチ処理ワークスペースです。

---

## アーキテクチャ概要

外部ラッパーやフロントエンドのビルドツールに依存せず、単体で動作します：

```text
启动.cmd / start_mac.sh
  ├─ 127.0.0.1:8765 の起動状態を確認（logs/server.build と web/build.txt を比較）
  ├─ 未起動またはバージョン更新時 → python -u server.py > logs/server.log
  └─ Chrome --app=http://127.0.0.1:8765/ を起動（未導入時は既定ブラウザへフォールバック）
```

- **バックエンド（`DouK-Lite/server.py` + `DouK-Lite/douk_lite/`）**：
  - `http_server.py`：Python 標準ライブラリ `ThreadingHTTPServer` ベースのローカル HTTP サーバー＆SSE ハートビート自動終了機構。
  - `douk_api.py` / `xhs_api.py` / `weibo_api.py` / `ig_api.py` / `x_api.py`：各プラットフォームの解析エンジン（単一投稿、クリエイター投稿／お気に入り、日付ウィンドウ＋カーソル分割クロール、中断・再開、差分キャッシュ対応）。
  - `downloader.py` & `dedup.py`：`.part` 一時ファイル書き込み後にマジックバイトから実拡張子を判別する並列ダウンローダーとコンテンツ重複排除。
  - `gallery.py`：外部データベース不要のファイルシステム走査＆命名規則ベースのグルーピング。
  - `media.py`：サムネイルキャッシュ、動画フレーム抽出、Live Photos 変換・メタデータ付与、ゴミ箱削除。
  - `comfy_batch.py`：マルチプロンプト・チェーン実行・リアルタイムプレビュー対応の ComfyUI API バッチランナー。
  - `config.py` / `state.py`：設定管理、UTF-8 ローテーションログ、タスク状態管理。
- **フロントエンド（`DouK-Lite/web/`）**：ビルド不要のネイティブ `index.html` / `style.css` / `app.js`。
- **同梱ランタイム（Windows）**：ポータブル Python 3.12 embeddable（`python\`）およびオフラインメディアツール（`tools\ffmpeg.exe`、`tools\exiftool.exe`）。
- **macOS での実行**：
  - Python 3.10+（3.12 推奨）、`ffmpeg`、`exiftool` が必要です（例：`brew install python@3.12 ffmpeg exiftool`）。
  - 依存パッケージのインストール：`pip install -r DouK-Lite/requirements.txt`（`WMI` / `pywin32` などの Windows 専用パッケージは環境マーカーにより自動スキップされます）。
  - 起動と停止：`bash DouK-Lite/scripts/start_mac.sh`（または `DouK-Lite/星图画廊.command`）で起動、`bash DouK-Lite/scripts/stop_mac.sh` で停止します。

---

## ディレクトリ・アーカイブ規則

```text
<保存ルート>/
  ├─ UID<uid>_<ニックネーム>_发布作品/
  │    ├─ <日時>-图集-<ニックネーム>-<タイトル>_1.jpeg   # 通常画像はクリエイタールートに保存
  │    ├─ 实况/                                       # Live Photos 用動画 (.mp4)
  │    ├─ 视频/                                       # 通常動画 (.mp4)
  │    └─ ComfyUI/                                    # ComfyUI バッチ処理出力
  ├─ LivePhotos/                                      # 「ツール → Live Photos」出力 (.HEIC + .MOV)
  └─ 截帧/                                            # 「ツール → フレーム抽出」出力 (.png / .jpg)
       └─ <元のクリエイターフォルダ>/
```

- クリエイターフォルダ名は設定の `folder_template` でカスタマイズ可能です（`{uid}`、`{nickname}`、`{sec_uid}`、`{date}` に対応）。
- Live Photos サブフォルダ名・動画サブフォルダ名も設定から変更できます。

---

## 開発とバージョン管理

- `DouK-Lite/web/build.txt` はサーバーのビルド識別子です。`server.py` 起動時に `logs/server.build` へ書き込まれ、起動スクリプトが両者を比較して差異があればバックエンドを自動再起動します。
- **バックエンド（`douk_lite/*.py` または `server.py`）を変更した際は、必ず `DouK-Lite/web/build.txt` を更新してください。**
- ユニットテストは `DouK-Lite/tests/test_core.py` にあります。

---

## 主な技術的ポイント

- **ファイルヘッダに基づく拡張子判定**：SNS のメディア URL には拡張子がない場合や圧縮パラメータが付く場合があるため、まず `.part` として保存し、マジックバイト（`ftyp`、`FFD8FF`、`RIFF` 等）を検査して正しい拡張子へリネームします。
- **分割クロールと中断・再開**：クリエイター全作品の取得では日付ウィンドウ＋カーソル方式で `cache/accounts/` に永続化するため、いつでも解析を停止・再開でき、再解析時はデフォルトで直近 30 日分の差分のみを補完します。
- **Windows 文字コードと外部ツール互換性**：ユーザー向け `.cmd` スクリプトは GBK（CP936）で統一し、`exiftool` のメタデータ書き込みは純 ASCII の `%TEMP%` パス上で実行してから最終的な Unicode ファイル名へアトミックにリネームします。
- **詳細ドキュメント**：`docs/` ディレクトリ（[現状監査と 2.0 計画](docs/05-现状审计与2.0规划.md) など）を参照してください。
