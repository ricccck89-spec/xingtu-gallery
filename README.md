<div align="center">

<img src="DouK-Lite/web/icon-180.png" width="96" height="96" alt="Xingtu Gallery Logo">

# Xingtu Gallery (星图画廊)

**A 100% local-first multi-platform creator media archive & AI/media workbench for Windows and macOS.**

<p>
  <strong>English</strong> |
  <a href="README.zh-CN.md">简体中文</a> |
  <a href="README.zh-TW.md">繁體中文</a> |
  <a href="README.ja.md">日本語</a> |
  <a href="README.fr.md">Français</a> |
  <a href="README.ru.md">Русский</a> |
  <a href="README.tr.md">Türkçe</a>
</p>

<p>
  <a href="https://github.com/ricccck89-spec/xingtu-gallery/releases/latest"><img alt="GitHub Release" src="https://img.shields.io/github/v/release/ricccck89-spec/xingtu-gallery?color=e0a64b"></a>
  <img alt="Platform" src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS-blue">
  <img alt="Python" src="https://img.shields.io/badge/python-3.10%2B%20(3.12%20recommended)-brightgreen">
  <img alt="Frontend" src="https://img.shields.io/badge/frontend-Zero--Build%20Vanilla%20JS-orange">
  <img alt="Privacy" src="https://img.shields.io/badge/storage-100%25%20Local%20%C2%B7%20Zero%20Cloud%20DB-2ea44f">
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/badge/license-MIT-blue"></a>
</p>

<p>
  <a href="#features">Features</a> ·
  <a href="#platforms">Platforms</a> ·
  <a href="#quickstart">Quick Start</a> ·
  <a href="#shortcuts">Shortcuts</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#faq">FAQ</a>
</p>

</div>

---

**Xingtu Gallery** (powered by the standalone `DouK-Lite` core) turns any local folder into a structured, fast creator media library and asset processing studio—supporting **Douyin, Xiaohongshu (RED), Weibo, Instagram, and X (Twitter)** with built-in iPhone Live Photo packaging, lossless frame capture, and a chained **ComfyUI** batch workbench.

<a id="features"></a>
## Core Features

- **Local Gallery & Lineage Viewer**
  Browse creators and unified post streams directly from disk with zero external database. Filter by platform or media type, search, sort, multi-select (`Ctrl` / `Shift`), open context menus, inspect HEIC images, step through videos frame-by-frame, compare ComfyUI outputs (`B`), and move items safely to the system trash.
- **Unified Discover, Multi-Platform Search & Batch Download**
  Explore **Xiaohongshu, Douyin, Weibo, Instagram, and X** feeds, follow updates, and creator previews without switching browser tabs. Paste post or creator links (including `xhslink.cn` short links), auto-normalize multi-format cookies, and download incrementally with cursor persistence and strict content deduplication.
- **Media Tools Workbench**
  - **Live Photos**: Scan motion videos and package them into iPhone-recognized `HEIC + MOV` pairs (`LivePhotos/`).
  - **Video Frame Capture**: Expand local videos by creator with FPS auto-detection, filmstrip previews, arrow-key frame stepping, original-resolution PNG exports (`截帧/`), and an `ffmpeg` sharpest-frame fallback for unsupported codecs.
- **Standalone ComfyUI Chained Workbench**
  Pick gallery assets directly (via Batch Pick mode or drag-and-drop) and run multi-prompt chained pipelines against local ComfyUI (`127.0.0.1:8188`). Features live output previews, automatic sub-gallery organization, original post lineage tracking, preset naming rules, and persistent custom workflow JSON stored in `config` / `localStorage`.

<a id="platforms"></a>
## Supported Platforms

| Platform | URL & Creator Archive | Discover / Feeds | Creator Search & Preview | Deduplication | Live Photos / HD Media |
|---|:---:|:---:|:---:|:---:|:---:|
| **Douyin (抖音)** | Single post & full archive | Follow feed | User preview pagination | Cross-platform check | Original video / image sets |
| **Xiaohongshu (小红书)** | Notes, `xhslink.cn` & profiles | Recommendation & follow feeds | Keyword & `xsec_token` preview | Content hash / ID dedup | Live Photo motion & HD images |
| **Weibo (微博)** | Posts & user archives (`via f2`) | Discover channels | Creator preview & pagination | Content dedup | Live Photo & HD video |
| **Instagram** | Posts, Reels & profiles | Explore / Reels | User search & pagination | Content dedup | Highest-res image & video |
| **X (Twitter)** | Tweets, media & profiles | Feeds & channels | User search & pagination | Content dedup | Original `:orig` media |

<a id="quickstart"></a>
## Quick Start

Pre-packaged binaries are available on [GitHub Releases](https://github.com/ricccck89-spec/xingtu-gallery/releases/latest).

### Windows (Portable ZIP — Zero Setup)

1. Download `XingtuGallery-v2.0.0-win64.zip` from [Releases](https://github.com/ricccck89-spec/xingtu-gallery/releases/latest) and extract it (bundles portable Python 3.12, required packages, `ffmpeg`, and `exiftool`).
2. Double-click `DouK-Lite\星图画廊.vbs` (or `DouK-Lite\scripts\启动.cmd`).
3. The app opens in a dedicated Chrome `--app` window (falling back to your default browser) and automatically shuts down the local server when closed.

### macOS

1. Install Python 3.10+ (3.12 recommended), `ffmpeg`, and `exiftool`:
   ```bash
   brew install python@3.12 ffmpeg exiftool
   ```
2. Download `XingtuGallery-v2.0.0-macos.zip` (or clone this repo) and install dependencies:
   ```bash
   cd XingtuGallery-v2.0.0/DouK-Lite
   python3.12 -m venv .venv
   .venv/bin/pip install -r requirements.txt
   ```
   *(Windows-only packages such as `WMI` and `pywin32` are automatically skipped via environment markers.)*
3. Double-click `DouK-Lite/星图画廊.command`, or start/stop from terminal:
   ```bash
   bash DouK-Lite/scripts/start_mac.sh
   bash DouK-Lite/scripts/stop_mac.sh
   ```

### Optional: Connect Local ComfyUI

1. Start your local ComfyUI server (default endpoint: `http://127.0.0.1:8188`).
2. Open the **ComfyUI** tab (or turn on **Batch Pick** in Gallery), load or paste your API-format workflow JSON—your configuration persists automatically across reloads—and launch multi-prompt batch runs.

<a id="shortcuts"></a>
## Keyboard Shortcuts

<details>
<summary>Expand Viewer & Video Frame Capture shortcuts</summary>

| Context | Key | Action |
|---|---|---|
| Gallery / Creator Grid | `Ctrl` / `Shift` + Click | Multi-select items for batch actions or ComfyUI pick |
| Image Viewer | `←` / `→` | Previous / Next item |
| Image Viewer (ComfyUI pair) | `B` | Toggle Before / After comparison |
| Video Viewer & Tools Scrubber | `Space` | Play / Pause |
| Video Viewer & Tools Scrubber | `←` / `→` | Step `-1` / `+1` frame |
| Video Viewer & Tools Scrubber | `Shift + ←/→` or `J` / `L` | Step `-1` / `+1` second |
| Video Viewer & Tools Scrubber | `Home` / `End` | Jump to start / end |
| Video Viewer & Tools Scrubber | `S` or `Enter` | Export original-resolution PNG frame |
| Video Viewer & Tools Scrubber | `C` | Copy current frame to clipboard |

</details>

<a id="architecture"></a>
## Architecture & Archive Layout

```text
启动.cmd / start_mac.sh
  ├─ Check 127.0.0.1:8765 (compare logs/server.build vs web/build.txt)
  ├─ Start or restart on mismatch → python -u server.py > logs/server.log
  └─ Launch Chrome --app=http://127.0.0.1:8765/ (fallback to default browser)
```

<details>
<summary>Backend Module Map (DouK-Lite/)</summary>

| Path | Responsibility |
|---|---|
| `server.py` & `douk_lite/http_server.py` | Entry point & `ThreadingHTTPServer` local API + SSE heartbeat auto-exit |
| `douk_lite/douk_api.py` | Douyin crawler (`f2`), date-window + cursor pagination & incremental cache |
| `douk_lite/xhs_api.py` | Xiaohongshu recommendations, `xhslink.cn` short links, creator profiles & Live Photos |
| `douk_lite/weibo_api.py` | Weibo post/profile crawler (`f2`), channels & followings |
| `douk_lite/ig_api.py` | Instagram profile/feed crawler, media resolution selection & user search |
| `douk_lite/x_api.py` | X (Twitter) GraphQL operation discovery, media parsing & `:orig` downloader |
| `douk_lite/downloader.py` & `dedup.py` | Concurrent `.part` downloader, magic-header extension sniffing & dedup |
| `douk_lite/gallery.py` & `media.py` | Folder-native scanner, thumbnails, frame capture, Live Photo `HEIC+MOV` & trash |
| `douk_lite/comfy_batch.py` | ComfyUI batch queue, chained multi-prompt runner & live output previews |
| `douk_lite/config.py` & `state.py` | Settings persistence, rotating UTF-8 logs & task state tracking |
| `web/` (`index.html`, `style.css`, `app.js`) | Zero-build vanilla web UI + `web/build.txt` hot-restart marker |

</details>

<details>
<summary>Local Save Directory Layout</summary>

```text
<Save Root>/
  ├─ UID<uid>_<Nickname>_发布作品/
  │    ├─ <Date Time>-图集-<Nickname>-<Title>_1.jpeg   # Regular images
  │    ├─ 实况/                                       # Live Photo motion videos (.mp4)
  │    ├─ 视频/                                       # Regular videos (.mp4)
  │    └─ ComfyUI/                                    # Processed outputs from ComfyUI workbench
  ├─ LivePhotos/                                      # "Tools → Live Photos" (.HEIC + .MOV pairs)
  └─ 截帧/                                            # "Tools → Frame Capture" & viewer exports (.png / .jpg)
       └─ <Original Creator Folder>/
```

- Customize folder naming templates (`{uid}`, `{nickname}`, `{sec_uid}`, `{date}`) and subfolder names in **Settings**.

</details>

<details>
<summary>Development, Tests & Engineering Notes</summary>

- **Run core unit tests**:
  ```bash
  cd DouK-Lite
  python tests/test_core.py
  ```
- **Backend hot-reload marker**: Launch scripts compare `logs/server.build` against `DouK-Lite/web/build.txt` and restart the server if they differ. Always bump `DouK-Lite/web/build.txt` after editing backend Python files.
- **Header-first extensions**: Media URLs often lack suffixes or carry resize params; files download to `.part` first, then inspect magic bytes (`ftyp`, `FFD8FF`, `RIFF`, etc.) before final naming.
- **Windows path safety**: User-facing `.cmd` launchers use GBK (`CP936`), while `exiftool` runs in an ASCII `%TEMP%` staging path before atomic rename.
- **Architecture docs**: See `docs/` (including [Audit & 2.0 Roadmap](docs/05-现状审计与2.0规划.md)).

</details>

<a id="faq"></a>
## FAQ & Troubleshooting

- **Cookie parsing fails or feeds stay empty**: Paste either raw Cookie header strings, Netscape format, or browser JSON exports into Settings—the backend auto-detects and normalizes formats across Douyin, Xiaohongshu, Weibo, Instagram, and X.
- **Backend didn't stop or updated code didn't load**: Run `DouK-Lite/scripts/stop_mac.sh` (macOS) or `DouK-Lite\scripts\停止.cmd` (Windows), or bump `DouK-Lite/web/build.txt` before restarting.
- **ComfyUI job fails to queue**: Confirm ComfyUI is reachable at `http://127.0.0.1:8188` and the imported workflow is exported in **API format** (`Save (API Format)`).

---

## Privacy & Disclaimer

- Runs **100% locally** on your machine (`127.0.0.1:8765`). No telemetry, analytics, or external database is used.
- Platform cookies and configuration remain strictly inside your local directory.
- Intended solely for personal media organization and legitimate backup workflows. Users are responsible for complying with applicable laws and platform terms of service.

## License

Released under the [MIT License](LICENSE).
