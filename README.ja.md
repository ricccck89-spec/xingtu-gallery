<div align="center">

<img src="DouK-Lite/web/icon-180.png" width="96" height="96" alt="Xingtu Gallery Logo">

# Xingtu Gallery（星図ギャラリー）

**完全ローカル完結・クラウド DB 不要のマルチプラットフォーム作品ライブラリ＆ AI / メディアワークベンチ（Windows & macOS）。**

<p>
  <a href="README.md">English</a> |
  <a href="README.zh-CN.md">简体中文</a> |
  <a href="README.zh-TW.md">繁體中文</a> |
  <strong>日本語</strong> |
  <a href="README.fr.md">Français</a> |
  <a href="README.ru.md">Русский</a> |
  <a href="README.tr.md">Türkçe</a>
</p>

<p>
  <a href="https://github.com/ricccck89-spec/xingtu-gallery/releases/latest"><img alt="GitHub Release" src="https://img.shields.io/github/v/release/ricccck89-spec/xingtu-gallery?color=e0a64b"></a>
  <img alt="Platform" src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS-blue">
  <img alt="Python" src="https://img.shields.io/badge/python-3.10%2B%20(3.12%20recommended)-brightgreen">
  <img alt="Architecture" src="https://img.shields.io/badge/frontend-Zero--Build%20Vanilla%20JS-orange">
  <img alt="Privacy" src="https://img.shields.io/badge/storage-100%25%20%E3%83%AD%E3%83%BC%E3%82%AB%E3%83%AB%20%C2%B7%20%E3%82%AF%E3%83%A9%E3%82%A6%E3%83%89%E4%B8%8D%E8%A6%81-2ea44f">
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/badge/license-MIT-blue"></a>
</p>

<p>
  <a href="#features">主な機能</a> ·
  <a href="#platforms">対応プラットフォーム</a> ·
  <a href="#quickstart">クイックスタート</a> ·
  <a href="#shortcuts">ショートカット</a> ·
  <a href="#architecture">構成・保存ルール</a> ·
  <a href="#faq">FAQ</a>
</p>

</div>

---

**Xingtu Gallery**（独立エンジン `DouK-Lite` 搭載）は、Windows / macOS 上で完結するデスクトップ Web アプリです。**Douyin、小紅書（RED）、Weibo、Instagram、X（Twitter）** のクリエイター作品アーカイブ、重複排除、iPhone Live Photos（`HEIC + MOV`）変換、ロスレス動画フレーム抽出、さらに **ComfyUI** 連携バッチ処理ワークベンチを 1 つに統合しています。

<a id="features"></a>
## 主な機能

- **ローカルギャラリー＆ビューア**
  外部データベースを使わずローカルフォルダを直接スキャンして表示。プラットフォーム・種別フィルタ、検索、並び替え、`Ctrl` / `Shift` 複数選択、右クリックメニュー、HEIC プレビュー、動画内フレームスクラバー、ComfyUI 生成元の系譜比較（`B` キー）、OS ゴミ箱移動に対応しています。
- **統合探索・横断検索・レジューム対応ダウンロード**
  ブラウザタブを切り替えずに **小紅書・Douyin・Weibo・Instagram・X** のフィード閲覧やクリエイター検索・プレビューが可能。`xhslink.cn` 短縮 URL を含む各種リンク解析、マルチフォーマット Cookie の自動正規化、カーソル保存による差分取得と厳密な重複排除を備えています。
- **メディアツール台**
  - **Live Photos 変換**：保存済みのライブ動画を iPhone 互換の `HEIC + MOV` ペアへ一括パッケージ化（`LivePhotos\` 出力）。
  - **動画コマ送りフレーム抽出**：クリエイター単位で動画を展開し、FPS 自動検出、フィルムストリップ表示、矢印キーによる 1 フレーム送り、原解像度 PNG 保存（`截帧\`）、ブラウザ非対応コーデック向けの `ffmpeg` 鮮明フレーム自動抽出に対応。
- **独立 ComfyUI 連結バッチワークベンチ**
  ギャラリーの「一括選択モード」またはドラッグ＆ドロップで素材を送り、ローカル ComfyUI（`127.0.0.1:8188`）でマルチプロンプト連結パイプラインを実行。リアルタイム生成プレビュー、サブギャラリー自動整理、プリセット命名、ユーザーワークフロー JSON の永続化（`config` / `localStorage`）に対応しています。

<a id="platforms"></a>
## 対応プラットフォーム

| プラットフォーム | 投稿・プロフィール解析 | 探索 / フォローフィード | 検索＆プレビュー | 重複排除 | Live Photos / 高画質 |
|---|:---:|:---:|:---:|:---:|:---:|
| **Douyin（抖音）** | 単体投稿・全作品取得 | フォローフィード | ページングプレビュー | クロスプラットフォーム重複判定 | 高画質動画・画像セット |
| **小紅書（RED）** | ノート・`xhslink.cn`・プロフィール | おすすめ・フォロー作者 | 検索・`xsec_token` 対応 | ハッシュ / ID 重複排除 | Live Photos・高解像度画像 |
| **Weibo（微博）** | 投稿・ユーザーアーカイブ（`via f2`） | 発見チャンネル | プレビュー＆全件ページング | 内容重複排除 | Weibo Live Photos・HD 動画 |
| **Instagram** | 投稿・Reels・プロフィール | Explore / Reels | ユーザー検索＆ページング | 内容重複排除 | 最高解像度画像・動画 |
| **X (Twitter)** | ツイート・メディア・プロフィール | フィード・チャンネル | ユーザー検索＆ページング | 内容重複排除 | `:orig` オリジナル解像度 |

<a id="quickstart"></a>
## クイックスタート

パッケージ済みバイナリは [GitHub Releases](https://github.com/ricccck89-spec/xingtu-gallery/releases/latest) から入手できます。

### Windows ポータブル版（環境構築不要）

1. [Releases](https://github.com/ricccck89-spec/xingtu-gallery/releases/latest) から `XingtuGallery-v2.0.0-win64.zip` をダウンロードして展開します（ポータブル Python 3.12・必要ライブラリ・`ffmpeg`・`exiftool` 同梱）。
2. `DouK-Lite\星图画廊.vbs`（または `DouK-Lite\scripts\启动.cmd`）をダブルクリックします。
3. Chrome `--app` ウィンドウ（未導入時は既定ブラウザ）で開き、ウィンドウを閉じると SSE ハートビートによりローカルサーバーも自動終了します。

### macOS 版

1. Python 3.10+（3.12 推奨）、`ffmpeg`、`exiftool` を導入します：
   ```bash
   brew install python@3.12 ffmpeg exiftool
   ```
2. `XingtuGallery-v2.0.0-macos.zip` を展開（またはリポジトリをクローン）し、依存パッケージをインストールします：
   ```bash
   cd XingtuGallery-v2.0.0/DouK-Lite
   python3.12 -m venv .venv
   .venv/bin/pip install -r requirements.txt
   ```
   *（`WMI` や `pywin32` など Windows 専用パッケージは環境マーカーにより自動でスキップされます。）*
3. `DouK-Lite/星图画廊.command` をダブルクリックするか、ターミナルから起動・停止します：
   ```bash
   bash DouK-Lite/scripts/start_mac.sh
   bash DouK-Lite/scripts/stop_mac.sh
   ```

### 任意：ローカル ComfyUI 連携

1. ローカルで ComfyUI（既定：`http://127.0.0.1:8188`）を起動します。
2. **ComfyUI** タブ（またはギャラリーの**一括選択**）から API 形式のワークフロー JSON を読み込むと設定が自動保存され、複数プロンプトの連続バッチ処理を実行できます。

<a id="shortcuts"></a>
## キーボードショートカット

<details>
<summary>ビューア・動画フレーム抽出のショートカット一覧を表示</summary>

| 画面 / 対象 | キー | 動作 |
|---|---|---|
| ギャラリー / 投稿一覧 | `Ctrl` / `Shift` + クリック | 複数選択（一括操作・ComfyUI 連携用） |
| 画像ビューア | `←` / `→` | 前へ / 次へ |
| 画像ビューア（ComfyUI 生成対比） | `B` | 元画像 / 生成結果の比較切り替え |
| 動画ビューア＆抽出ツール | `Space` | 再生 / 一時停止 |
| 動画ビューア＆抽出ツール | `←` / `→` | `-1` / `+1` フレーム移動 |
| 動画ビューア＆抽出ツール | `Shift + ←/→` または `J` / `L` | `-1` / `+1` 秒移動 |
| 動画ビューア＆抽出ツール | `Home` / `End` | 先頭 / 末尾へジャンプ |
| 動画ビューア＆抽出ツール | `S` または `Enter` | 元解像度 PNG として書き出し |
| 動画ビューア＆抽出ツール | `C` | 現在のフレームをクリップボードへコピー |

</details>

<a id="architecture"></a>
## アーキテクチャと保存ルール

```text
启动.cmd / start_mac.sh
  ├─ 127.0.0.1:8765 の稼働確認（logs/server.build と web/build.txt を照合）
  ├─ 未起動または更新時 → python -u server.py > logs/server.log
  └─ Chrome --app=http://127.0.0.1:8765/ を起動（なければ既定ブラウザ）
```

<details>
<summary>バックエンドモジュール構成（DouK-Lite/）</summary>

| パス | 役割 |
|---|---|
| `server.py` & `douk_lite/http_server.py` | 起動エントリ・`ThreadingHTTPServer` によるローカル API と SSE 自動終了 |
| `douk_lite/douk_api.py` | Douyin 解析（`f2`）、日付ウィンドウ＋カーソル分割取得・差分キャッシュ |
| `douk_lite/xhs_api.py` | 小紅書フィード、`xhslink.cn` 短縮解決、クリエイター取得・Live Photo 判定 |
| `douk_lite/weibo_api.py` | Weibo 投稿/アカウント解析（`f2`）、チャンネル＆フォロー取得 |
| `douk_lite/ig_api.py` | Instagram 投稿/フィード解析、最高解像度選定、ユーザー検索 |
| `douk_lite/x_api.py` | X (Twitter) GraphQL オペレーション動的解決・`:orig` 画像取得 |
| `douk_lite/downloader.py` & `dedup.py` | `.part` 並列ダウンロード・マジックバイト判定・重複排除 |
| `douk_lite/gallery.py` & `media.py` | フォルダベース作品走査、サムネイル、フレーム抽出、`HEIC+MOV`、ゴミ箱連携 |
| `douk_lite/comfy_batch.py` | ComfyUI API バッチキュー、連結プロンプト実行・ライブプレビュー |
| `douk_lite/config.py` & `state.py` | 設定管理・UTF-8 ローテーションログ・ジョブ状態管理 |
| `web/`（`index.html`, `style.css`, `app.js`） | ビルド不要のネイティブ UI と `web/build.txt` 再起動マーカー |

</details>

<details>
<summary>ローカル保存ディレクトリ構造</summary>

```text
<保存ルート>/
  ├─ UID<uid>_<ニックネーム>_发布作品/
  │    ├─ <日時>-图集-<ニックネーム>-<タイトル>_1.jpeg   # 通常画像
  │    ├─ 实况/                                       # Live Photo 用動画 (.mp4)
  │    ├─ 视频/                                       # 通常動画 (.mp4)
  │    └─ ComfyUI/                                    # ComfyUI バッチ生成結果
  ├─ LivePhotos/                                      # 「ツール → Live Photos」出力 (.HEIC + .MOV)
  └─ 截帧/                                            # 「ツール → フレーム抽出」書き出し (.png / .jpg)
       └─ <元クリエイターフォルダ>/
```

- フォルダ命名テンプレート（`{uid}`, `{nickname}`, `{sec_uid}`, `{date}`）やサブフォルダ名は設定から変更できます。

</details>

<details>
<summary>テストと開発メモ</summary>

- **コア単体テストの実行**：
  ```bash
  cd DouK-Lite
  python tests/test_core.py
  ```
- **再起動検知マーカー**：`douk_lite/*.py` や `server.py` を編集した場合は `DouK-Lite/web/build.txt` を更新してください。起動時に差分を検知して自動でサーバーを再起動します。
- **マジックバイト優先の拡張子決定**：`.part` として保存後に先頭バイト列（`ftyp`, `FFD8FF`, `RIFF` 等）を検査し正しい拡張子を付与します。
- **関連設計ドキュメント**：`docs/` 配下（[現状監査と 2.0 計画](docs/05-现状审计与2.0规划.md) など）を参照してください。

</details>

<a id="faq"></a>
## FAQ・トラブルシューティング

- **Cookie が認識されない／フィードが空になる**：設定画面の Cookie 欄には生ヘッダ文字列・Netscape 形式・ブラウザエクスポート JSON のいずれを貼り付けても自動正規化されます。
- **コード更新が反映されない**：`DouK-Lite/scripts/stop_mac.sh`（macOS）または `DouK-Lite\scripts\停止.cmd`（Windows）で一度停止するか、`DouK-Lite/web/build.txt` を更新して再起動してください。
- **ComfyUI のキュー登録が失敗する**：ローカル ComfyUI が `http://127.0.0.1:8188` で起動していること、および **API 形式（Save API Format）** の JSON であることを確認してください。

---

## プライバシーと免責事項

- 本アプリは **100% ローカル（`127.0.0.1:8765`）で動作** し、テレメトリ送信や外部データベースへの接続は一切行いません。
- Cookie や設定情報はすべてローカルストレージにのみ保持されます。
- 個人のローカルメディア整理および正当なバックアップ用途を前提としています。各プラットフォームの利用規約および関連法規を遵守してご利用ください。

## ライセンス

[MIT License](LICENSE) の下で公開されています。
