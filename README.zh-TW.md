<div align="center">

<img src="DouK-Lite/web/icon-180.png" width="96" height="96" alt="Xingtu Gallery Logo">

# 星圖畫廊 (Xingtu Gallery)

**純本地、零雲端資料庫的多平台創作者作品庫與 AI / 素材工作台（Windows & macOS）。**

<p>
  <a href="README.md">English</a> |
  <a href="README.zh-CN.md">简体中文</a> |
  <strong>繁體中文</strong> |
  <a href="README.ja.md">日本語</a> |
  <a href="README.fr.md">Français</a> |
  <a href="README.ru.md">Русский</a> |
  <a href="README.tr.md">Türkçe</a>
</p>

<p>
  <a href="https://github.com/ricccck89-spec/xingtu-gallery/releases/latest"><img alt="GitHub Release" src="https://img.shields.io/github/v/release/ricccck89-spec/xingtu-gallery?color=e0a64b"></a>
  <img alt="Platform" src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS-blue">
  <img alt="Python" src="https://img.shields.io/badge/python-3.10%2B%20(3.12%20recommended)-brightgreen">
  <img alt="Architecture" src="https://img.shields.io/badge/frontend-Zero--Build%20Vanilla%20JS-orange">
  <img alt="Privacy" src="https://img.shields.io/badge/storage-100%25%20%E7%B4%94%E6%9C%AC%E5%9C%B0%20%C2%B7%20%E9%9B%B6%E9%9B%B2%E7%AB%AF-2ea44f">
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/badge/license-MIT-blue"></a>
</p>

<p>
  <a href="#features">核心功能</a> ·
  <a href="#platforms">支援平台</a> ·
  <a href="#quickstart">快速開始</a> ·
  <a href="#shortcuts">快速鍵</a> ·
  <a href="#architecture">架構與歸檔</a> ·
  <a href="#faq">常見問題</a>
</p>

</div>

---

**星圖畫廊**（核心為獨立執行的 `DouK-Lite`）是一款運行於 Windows 與 macOS 本地的桌面 Web 應用，結合「**多平台創作者作品庫 + 一站式素材工具台**」：支援 **抖音、小紅書、微博、Instagram、X（Twitter）** 聚合歸檔與去重、iPhone 原況照片封裝、無損影片逐格擷取，以及獨立 **ComfyUI** 多提示詞串聯批次處理工作台。

<a id="features"></a>
## 核心功能

- **本地畫廊與檢視器**
  直接掃描磁碟資料夾組織創作者牆與統一作品流，無需外部資料庫。支援依平台或媒體類型篩選、搜尋、排序、`Ctrl`/`Shift` 多選、右鍵選單、HEIC 原況預覽、影片內嵌逐格時間條、ComfyUI 成品對比（`B` 鍵），並可安全移至系統資源回收桶。
- **統一探索、跨平台搜尋與斷點續抓**
  於本地單一介面直接瀏覽 **小紅書、抖音、微博、Instagram、X** 推薦/追蹤動態與搜尋創作者預覽。支援貼上貼文或主頁連結（含 `xhslink.cn` 短網址）、多格式 Cookie 自動辨識與正規化、分段斷點續抓與嚴格內容去重。
- **本地素材工具台**
  - **原況照片（Live Photos）**：掃描本地動態影片並一鍵封裝為 iPhone 可辨識的 `HEIC + MOV` 配對檔案（輸出至 `LivePhotos\`）。
  - **影片逐格擷取**：依創作者分類展開本地影片，支援 FPS 自動偵測、底片縮圖條、方向鍵逐格步進、原解析度 PNG 匯出（`截帧\`），以及瀏覽器無法解碼時由 `ffmpeg` 自動挑選最清晰影格。
- **獨立 ComfyUI 串聯工作台**
  在畫廊開啟「批次選圖」或直接拖曳圖片送入本地 ComfyUI（`127.0.0.1:8188`）。支援多提示詞串聯管線、產出即時預覽、作品子畫廊自動歸檔、二次處理保留原貼譜系、預設命名規則，以及使用者工作流設定持久化（`config` / `localStorage`）。

<a id="platforms"></a>
## 支援平台矩陣

| 平台 | 單篇與主頁解析 | 探索 / 追蹤動態 | 創作者搜尋與預覽 | 內容去重 | 原況 / 高清原圖 |
|---|:---:|:---:|:---:|:---:|:---:|
| **抖音 (Douyin)** | 單篇作品與主頁全量 | 追蹤動態流 | 創作者預覽分頁載入 | 跨平台去重 | 原畫影片與圖集 |
| **小紅書 (Xiaohongshu)** | 筆記、`xhslink.cn` 與主頁 | 首頁推薦與追蹤作者 | 關鍵字與 `xsec_token` 預覽 | 內容雜湊/ID 去重 | 原況動圖與無浮水印高畫質圖 |
| **微博 (Weibo)** | 貼文與使用者歸檔（`via f2`） | 探索頻道動態 | 創作者預覽與全量分頁 | 內容去重 | 微博原況與高清影片 |
| **Instagram** | 貼文、Reels 與個人檔案 | Explore / Reels | 用戶搜尋與分頁載入 | 內容去重 | 最高解析度圖片與影片 |
| **X (Twitter)** | 推文、媒體與個人檔案 | 頻道與時間軸 | 用戶搜尋與分頁載入 | 內容去重 | `:orig` 原畫解析度媒體 |

<a id="quickstart"></a>
## 快速開始

可至 [GitHub Releases](https://github.com/ricccck89-spec/xingtu-gallery/releases/latest) 直接下載封裝版本。

### Windows 便攜版（免安裝環境）

1. 前往 [Releases](https://github.com/ricccck89-spec/xingtu-gallery/releases/latest) 下載 `XingtuGallery-v2.0.0-win64.zip` 並解壓縮（已內建免安裝 Python 3.12、必要套件、`ffmpeg` 與 `exiftool`）。
2. 雙擊 `DouK-Lite\星图画廊.vbs`（或 `DouK-Lite\scripts\启动.cmd`）。
3. 程式會在獨立 Chrome `--app` 視窗中開啟（未找到 Chrome 時改用預設瀏覽器），關閉視窗後背景服務會透過 SSE 心跳自動結束。

### macOS 版

1. 安裝基礎環境（建議 Python 3.12、需 Python 3.10+ 與 `ffmpeg`、`exiftool`）：
   ```bash
   brew install python@3.12 ffmpeg exiftool
   ```
2. 下載 `XingtuGallery-v2.0.0-macos.zip` 並解壓縮（或 Clone 本倉庫），安裝相依套件：
   ```bash
   cd XingtuGallery-v2.0.0/DouK-Lite
   python3.12 -m venv .venv
   .venv/bin/pip install -r requirements.txt
   ```
   *（Windows 專用套件如 `WMI` / `pywin32` 已透過環境標記自動略過。）*
3. 雙擊 `DouK-Lite/星图画廊.command`，或於終端機執行啟停腳本：
   ```bash
   bash DouK-Lite/scripts/start_mac.sh
   bash DouK-Lite/scripts/stop_mac.sh
   ```

### 選用：連接本地 ComfyUI

1. 啟動本地 ComfyUI 服務（預設位址 `http://127.0.0.1:8188`）。
2. 切換至 **ComfyUI** 分頁（或在畫廊開啟**批次選圖**），匯入或貼上 API 格式工作流 JSON（設定會自動持久化儲存），即可執行多提示詞串聯批次任務。

<a id="shortcuts"></a>
## 快速鍵總覽

<details>
<summary>展開檢視畫廊與逐格擷取快速鍵</summary>

| 操作情境 | 按鍵 | 功能說明 |
|---|---|---|
| 畫廊 / 創作者作品網格 | `Ctrl` / `Shift` + 點擊 | 多選作品進行批次操作或送入 ComfyUI |
| 圖片檢視器 | `←` / `→` | 上一張 / 下一張 |
| 圖片檢視器（ComfyUI 成品） | `B` | 切換原圖 / 生成圖對比 |
| 影片檢視器 & 工具擷取台 | `Space` | 播放 / 暫停 |
| 影片檢視器 & 工具擷取台 | `←` / `→` | 後退 / 前進 `1` 影格 |
| 影片檢視器 & 工具擷取台 | `Shift + ←/→` 或 `J` / `L` | 後退 / 前進 `1` 秒 |
| 影片檢視器 & 工具擷取台 | `Home` / `End` | 跳至影片開頭 / 結尾 |
| 影片檢視器 & 工具擷取台 | `S` 或 `Enter` | 匯出目前原畫 PNG |
| 影片檢視器 & 工具擷取台 | `C` | 複製目前影格至剪貼簿 |

</details>

<a id="architecture"></a>
## 架構與歸檔規則

```text
启动.cmd / start_mac.sh
  ├─ 檢查 127.0.0.1:8765 是否已啟動（比對 logs/server.build 與 web/build.txt）
  ├─ 未啟動或版本更新 → python -u server.py > logs/server.log
  └─ 開啟 Chrome --app=http://127.0.0.1:8765/（找不到時改用預設瀏覽器）
```

<details>
<summary>後端模組一覽（DouK-Lite/）</summary>

| 路徑 | 職責 |
|---|---|
| `server.py` & `douk_lite/http_server.py` | 程式進入點與 `ThreadingHTTPServer` 本地 API / SSE 心跳機制 |
| `douk_lite/douk_api.py` | 抖音解析引擎（`f2`）、日期窗 + 游標分段抓取與增量快取 |
| `douk_lite/xhs_api.py` | 小紅書推薦流、`xhslink.cn` 短鏈解析、創作者主頁與原況識別 |
| `douk_lite/weibo_api.py` | 微博解析引擎（`f2`）、探索頻道與追蹤清單擷取 |
| `douk_lite/ig_api.py` | Instagram 檔案/貼文解析、最佳畫質媒體選取與用戶搜尋 |
| `douk_lite/x_api.py` | X (Twitter) GraphQL 介面動態探測、推文解析與 `:orig` 原圖下載 |
| `douk_lite/downloader.py` & `dedup.py` | `.part` 並發下載器、檔案標頭嗅探與內容去重 |
| `douk_lite/gallery.py` & `media.py` | 資料夾掃描歸組、縮圖快取、擷取影格、`HEIC+MOV` 封裝與資源回收桶 |
| `douk_lite/comfy_batch.py` | ComfyUI API 批次佇列、多提示詞串聯與即時產出預覽 |
| `douk_lite/config.py` & `state.py` | 設定持久化、UTF-8 輪轉日誌與背景任務狀態管理 |
| `web/`（`index.html`, `style.css`, `app.js`） | 零建置原生前端介面與 `web/build.txt` 熱重啟標記 |

</details>

<details>
<summary>本地檔案歸檔結構</summary>

```text
<儲存根目錄>\
  ├─ UID<uid>_<暱稱>_发布作品\
  │    ├─ <日期 時間>-图集-<暱稱>-<標題>_1.jpeg   # 一般圖片
  │    ├─ 实况\                                   # 原況貼文的動態影片 (.mp4)
  │    ├─ 视频\                                   # 一般影片 (.mp4)
  │    └─ ComfyUI\                                # ComfyUI 批次處理成品
  ├─ LivePhotos\                                  # 「工具 → 原況照片」成品 (.HEIC + .MOV)
  └─ 截帧\                                        # 「工具 → 影片擷格」與檢視器匯出成品 (.png / .jpg)
       └─ <原創作者資料夾>\
```

- 創作者資料夾命名範本（`{uid}`、`{nickname}`、`{sec_uid}`、`{date}`）與子資料夾名稱皆可於設定頁自訂。

</details>

<details>
<summary>開發測試與工程細節</summary>

- **執行核心單元測試**：
  ```bash
  cd DouK-Lite
  python tests/test_core.py
  ```
- **版本熱重啟機制**：修改 `DouK-Lite/douk_lite/*.py` 或 `server.py` 後，請同步更新 `DouK-Lite/web/build.txt`，下次啟動將自動比對並重啟後端。
- **副檔名以檔案標頭為準**：下載時先寫入 `.part`，再依魔數（`ftyp` / `FFD8FF` / `RIFF` 等）嗅探真實副檔名。
- **中文路徑與外部工具相容**：`.cmd` 腳本採用 GBK（CP936）編碼；`exiftool` 寫入中繼資料時先於純 ASCII `%TEMP%` 路徑完成再原子重新命名。
- **更多設計文件**：參閱 `docs/`（含 [現況審計與 2.0 規劃](docs/05-现状审计与2.0规划.md)）。

</details>

<a id="faq"></a>
## 常見問題

- **Cookie 無法辨識或清單為空**：可直接貼上請求標頭 Cookie 字串、Netscape 格式或瀏覽器匯出 JSON，儲存設定時會自動辨識並正規化。
- **修改程式碼後仍為舊版後端**：請執行 `DouK-Lite/scripts/stop_mac.sh`（macOS）或 `DouK-Lite\scripts\停止.cmd`（Windows）停止服務，或更新 `DouK-Lite/web/build.txt` 後重新啟動。
- **ComfyUI 任務送出失敗**：請確認本地 ComfyUI 已啟動於 `http://127.0.0.1:8188`，且匯入的工作流為 **API 格式** JSON。

---

## 隱私與免責聲明

- 本程式 **100% 於本地端執行**（`127.0.0.1:8765`），不上傳任何遙測或使用紀錄，亦不依賴外部雲端資料庫。
- 平台 Cookie 與設定檔僅儲存於使用者本地磁碟。
- 僅供個人本地媒體整理與合法備份使用，請遵守當地法規及各平台服務條款。

## 開源授權

本專案採用 [MIT License](LICENSE) 授權條款。
