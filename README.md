# Xingtu Gallery (星图画廊)

<p align="center">
  <strong>English</strong> | <a href="README.zh-CN.md">简体中文</a> | <a href="README.ja.md">日本語</a>
</p>

<p align="center">
  <img alt="Platform" src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS-blue">
  <img alt="Python" src="https://img.shields.io/badge/python-3.10%2B%20(3.12%20recommended)-brightgreen">
  <img alt="Architecture" src="https://img.shields.io/badge/frontend-Zero--Build%20Vanilla%20JS-orange">
</p>

> A local-first creator media library & AI/media workbench for **Douyin, Xiaohongshu, Weibo, Instagram, and X (Twitter)**: gallery management, multi-platform discovery & batch download, iPhone Live Photo (`HEIC + MOV`) conversion, frame-by-frame video capture, and a standalone **ComfyUI** batch processing workbench.

---

## What It Is

**Xingtu Gallery** is a pure-local desktop web application powered by the `DouK-Lite` engine (supporting Windows and macOS). It combines a **local creator media library** with an **all-in-one asset processing workbench**.

- **Windows**: Double-click `DouK-Lite\星图画廊.vbs` (or `DouK-Lite\scripts\启动.cmd`).
- **macOS**: Double-click `DouK-Lite/星图画廊.command` (or run `bash DouK-Lite/scripts/start_mac.sh`).

It launches inside a dedicated Chrome `--app` window (falling back to your default browser if Chrome is unavailable), and automatically shuts down the local backend server when the window is closed.

### Core Modules

- **Gallery**: Creator wall and unified post stream. Browse downloaded images, videos, and Live Photos by creator or timeline; filter by media type, search, sort, and paginate; built-in media viewer with HEIC preview, inline video frame scrubber, ComfyUI output lineage tracking, and system trash integration.
- **Discover & Download**: Browse **Xiaohongshu, Douyin, Weibo, Instagram, and X** feeds, search across platforms, inspect creator profiles, and batch-download selected posts directly from the local UI—plus a **URL parser** for single posts or full creator archives with content deduplication.
- **Tools**:
  - **Live Photos**: Scan downloaded live-photo videos and package them into iPhone-compatible `HEIC + MOV` pairs (output to `LivePhotos\`).
  - **Video Frame Capture**: Expand local videos by creator with FPS auto-detection, filmstrip thumbnails, arrow-key frame stepping, original-resolution PNG export to `截帧\`, and `ffmpeg` sharpest-frame fallback for codecs the browser cannot decode.
- **ComfyUI Workbench**: Standalone batch image-processing workspace supporting multi-prompt pipelines, chained outputs, live output previews, preset management, and automatic sub-gallery organization.

---

## Architecture Overview

The project runs completely standalone with zero external wrapper or frontend build step:

```text
启动.cmd / start_mac.sh
  ├─ Check if 127.0.0.1:8765 is already running (compare logs/server.build vs web/build.txt)
  ├─ Not running or version updated → python -u server.py > logs/server.log
  └─ Open Chrome --app=http://127.0.0.1:8765/ (fallback to default browser)
```

- **Backend (`DouK-Lite/server.py` + `DouK-Lite/douk_lite/`)**:
  - `http_server.py`: Local HTTP server based on Python's `ThreadingHTTPServer` with SSE heartbeat auto-exit.
  - `douk_api.py` / `xhs_api.py` / `weibo_api.py` / `ig_api.py` / `x_api.py`: Platform parsers supporting single posts, creator profiles, date-window + cursor segmented crawling, resumable parsing, and incremental caching.
  - `downloader.py` & `dedup.py`: Concurrent downloader writing `.part` temp files and sniffing true file extensions from magic headers, with content deduplication.
  - `gallery.py`: Filesystem-driven media scanner and post grouping (no external database required).
  - `media.py`: Thumbnail cache, video frame extraction, Live Photo transcoding/packaging, and trash cleanup.
  - `comfy_batch.py`: ComfyUI API batch runner with multi-prompt pipelines, chained execution, and live output previews.
  - `config.py` / `state.py`: Configuration management, UTF-8 rotating logs, and task state tracking.
- **Frontend (`DouK-Lite/web/`)**: Vanilla `index.html` / `style.css` / `app.js` with zero build dependencies.
- **Bundled Runtime (Windows)**: Portable Python 3.12 embeddable (`python\`) and offline media tools (`tools\ffmpeg.exe`, `tools\exiftool.exe`).
- **macOS Setup**:
  - Requires Python 3.10+ (3.12 recommended), `ffmpeg`, and `exiftool` (e.g. `brew install python@3.12 ffmpeg exiftool`).
  - Install dependencies: `pip install -r DouK-Lite/requirements.txt` (Windows-only packages like `WMI` / `pywin32` are automatically skipped via environment markers).
  - Start / Stop: `bash DouK-Lite/scripts/start_mac.sh` (or double-click `DouK-Lite/星图画廊.command`) to start; `bash DouK-Lite/scripts/stop_mac.sh` to stop.

---

## Directory & Archive Layout

```text
<Save Root>/
  ├─ UID<uid>_<Nickname>_发布作品/
  │    ├─ <Date Time>-图集-<Nickname>-<Title>_1.jpeg   # Regular images in creator root
  │    ├─ 实况/                                       # Live Photo motion videos (.mp4)
  │    ├─ 视频/                                       # Regular videos (.mp4)
  │    └─ ComfyUI/                                    # Processed outputs from ComfyUI workbench
  ├─ LivePhotos/                                      # "Tools → Live Photos" outputs (.HEIC + .MOV)
  └─ 截帧/                                            # "Tools → Frame Capture" & viewer exports (.png / .jpg)
       └─ <Original Creator Folder>/
```

- Creator folder naming is customizable via `folder_template` in Settings (supports `{uid}`, `{nickname}`, `{sec_uid}`, `{date}`).
- Live Photo and Video subfolder names can also be customized in Settings.

---

## Development & Versioning

- `DouK-Lite/web/build.txt` acts as the server build marker. `server.py` writes its contents to `logs/server.build` on startup; launch scripts compare both and automatically restart the backend when they differ.
- **Always bump `DouK-Lite/web/build.txt` after editing backend files (`douk_lite/*.py` or `server.py`)** so the next launch picks up the updated code.
- Unit tests are located in `DouK-Lite/tests/test_core.py`.

---

## Key Engineering Notes

- **Header-based file extensions**: Social media URLs often lack extensions or include compression parameters. Downloads write to `.part` first, then sniff magic bytes (`ftyp`, `FFD8FF`, `RIFF`, etc.) to assign the true extension.
- **Segmented & resumable crawling**: Full creator archives are fetched via date-window + cursor pagination and persisted under `cache/accounts/`, allowing pause/resume at any time and incremental updates (last 30 days by default) on re-runs.
- **Windows encoding & external tool compatibility**: User-facing `.cmd` scripts use GBK (CP936); `exiftool` metadata injection runs in a pure-ASCII `%TEMP%` path before atomically renaming to the final Unicode filename.
- **Additional docs**: See `docs/` (including [Audit & 2.0 Roadmap](docs/05-现状审计与2.0规划.md)).
