<div align="center">

<img src="DouK-Lite/web/icon-180.png" width="96" height="96" alt="Xingtu Gallery Logo">

# 星图画廊 (Xingtu Gallery)

**纯本地、零云端数据库的多平台博主作品库与 AI / 素材工作台（Windows & macOS）。**

<p>
  <a href="README.md">English</a> |
  <strong>简体中文</strong> |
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
  <img alt="Architecture" src="https://img.shields.io/badge/frontend-Zero--Build%20Vanilla%20JS-orange">
  <img alt="Privacy" src="https://img.shields.io/badge/storage-100%25%20%E7%BA%AF%E6%9C%AC%E5%9C%B0%20%C2%B7%20%E9%9B%B6%E4%BA%91%E7%AB%AF-2ea44f">
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/badge/license-MIT-blue"></a>
</p>

<p>
  <a href="#features">核心特性</a> ·
  <a href="#platforms">支持平台</a> ·
  <a href="#quickstart">快速开始</a> ·
  <a href="#shortcuts">快捷键</a> ·
  <a href="#architecture">架构与归档</a> ·
  <a href="#faq">常见问题</a>
</p>

</div>

---

**星图画廊**（内核为完全独立的 `DouK-Lite`）是一款运行在 Windows 与 macOS 本地的桌面 Web 应用，融合「**多平台博主作品库 + 一站式素材工具台**」：支持 **抖音、小红书、微博、Instagram、X（Twitter）** 聚合归档与查重、iPhone 实况照片封装、无损视频逐帧截取，以及独立 **ComfyUI** 多提示词串联批处理工作台。

<a id="features"></a>
## 核心特性

- **本地画廊与查看器**
  直接扫描磁盘目录组织博主墙与统一作品流，无需外部数据库。支持按平台/媒体类型筛选、搜索、排序、`Ctrl`/`Shift` 多选、右键菜单、HEIC 实况预览、视频内嵌逐帧条、ComfyUI 成品对比（`B` 键）及安全移入系统回收站。
- **统一发现、跨平台搜索与断点续爬**
  在本地统一界面浏览 **小红书、抖音、微博、Instagram、X** 推荐/关注流与搜索博主预览。支持粘贴作品或博主链接（含 `xhslink.cn` 短链）、多格式 Cookie 自动识别规范化、分段断点续爬与严格内容查重。
- **本地素材工具台**
  - **实况照片**：扫描本地实况视频，一键封装为 iPhone 可识别的 `HEIC + MOV` 配对实况（输出至 `LivePhotos\`）。
  - **视频逐帧截取**：按博主分组展开视频，支持 FPS 自动探测、胶片缩略图条、方向键逐帧步进、原分辨率 PNG 导出（`截帧\`），以及浏览器无法解码时的 `ffmpeg` 最清晰帧自动提取。
- **独立 ComfyUI 串联工作台**
  可在画廊开启「批量选图」或直接拖拽图片送入本地 ComfyUI（`127.0.0.1:8188`）。支持多提示词串联管线、出图实时预览、作品子画廊自动归档、二次处理保留原帖谱系、预设命名与用户工作流配置持久化（`config` / `localStorage`）。

<a id="platforms"></a>
## 支持平台矩阵

| 平台 | 单帖与主页解析 | 发现 / 关注动态 | 博主搜索与预览 | 内容查重 | 实况 / 高清原图 |
|---|:---:|:---:|:---:|:---:|:---:|
| **抖音** | 单个作品与博主全量 | 关注动态流 | 博主预览分页加载 | 跨平台查重 | 原画视频与图集 |
| **小红书** | 笔记、`xhslink.cn` 短链与主页 | 主页推荐与关注博主 | 搜索与 `xsec_token` 预览 | 内容哈希/ID 查重 | 实况动图与无水印高清图 |
| **微博** | 微博详情与用户归档（`via f2`） | 发现频道动态 | 博主预览与全量分页 | 内容去重 | 微博实况与高清视频 |
| **Instagram** | 帖子、Reels 与博主主页 | Explore / Reels | 用户搜索与分页加载 | 内容去重 | 最高分辨率图片与视频 |
| **X (Twitter)** | 推文、媒体与用户主页 | 频道与时间线 | 用户搜索与分页加载 | 内容去重 | `:orig` 原画分辨率媒体 |

<a id="quickstart"></a>
## 快速开始

可在 [GitHub Releases](https://github.com/ricccck89-spec/xingtu-gallery/releases/latest) 直接下载打包版本。

### Windows 便携版（开箱即用）

1. 前往 [Releases](https://github.com/ricccck89-spec/xingtu-gallery/releases/latest) 下载 `XingtuGallery-v2.0.0-win64.zip` 并解压（已内置免安装 Python 3.12、核心依赖、`ffmpeg` 与 `exiftool`）。
2. 双击 `DouK-Lite\星图画廊.vbs`（或 `DouK-Lite\scripts\启动.cmd`）。
3. 应用将在独立 Chrome `--app` 窗口中打开（未安装 Chrome 时自动回退默认浏览器），关闭窗口后后台服务通过 SSE 心跳自动退出。

### macOS 版

1. 安装基础运行环境（Python 3.10+，推荐 3.12，以及 `ffmpeg`、`exiftool`）：
   ```bash
   brew install python@3.12 ffmpeg exiftool
   ```
2. 下载 `XingtuGallery-v2.0.0-macos.zip` 并解压（或克隆本仓库），安装依赖：
   ```bash
   cd XingtuGallery-v2.0.0/DouK-Lite
   python3.12 -m venv .venv
   .venv/bin/pip install -r requirements.txt
   ```
   *（Windows 专用包 `WMI` / `pywin32` 已通过环境标记自动跳过。）*
3. 双击 `DouK-Lite/星图画廊.command`，或在终端执行启停脚本：
   ```bash
   bash DouK-Lite/scripts/start_mac.sh
   bash DouK-Lite/scripts/stop_mac.sh
   ```

### 可选：连接本地 ComfyUI

1. 启动本地 ComfyUI 服务（默认地址 `http://127.0.0.1:8188`）。
2. 切换到 **ComfyUI** 页面（或在画廊打开**批量选图**），导入或粘贴 API 格式的工作流 JSON（修改会自动持久化保留），即可启动多提示词串联批处理。

<a id="shortcuts"></a>
## 快捷键一览

<details>
<summary>展开查看画廊与逐帧截取快捷键</summary>

| 使用场景 | 按键 | 功能说明 |
|---|---|---|
| 画廊 / 博主作品网格 | `Ctrl` / `Shift` + 点击 | 多选作品用于批量操作或送入 ComfyUI |
| 图片查看器 | `←` / `→` | 上一张 / 下一张 |
| 图片查看器（ComfyUI 成品） | `B` | 切换原图 / 生成图对比 |
| 视频查看器 & 工具截帧台 | `Space` | 播放 / 暂停 |
| 视频查看器 & 工具截帧台 | `←` / `→` | 后退 / 前进 `1` 帧 |
| 视频查看器 & 工具截帧台 | `Shift + ←/→` 或 `J` / `L` | 后退 / 前进 `1` 秒 |
| 视频查看器 & 工具截帧台 | `Home` / `End` | 跳至片头 / 片尾 |
| 视频查看器 & 工具截帧台 | `S` 或 `Enter` | 导出当前原画 PNG |
| 视频查看器 & 工具截帧台 | `C` | 复制当前画面帧 |

</details>

<a id="architecture"></a>
## 架构与归档规则

```text
启动.cmd / start_mac.sh
  ├─ 检测 127.0.0.1:8765 是否已运行（比对 logs/server.build 与 web/build.txt）
  ├─ 未运行或版本更新 → python -u server.py > logs/server.log
  └─ 启动 Chrome --app=http://127.0.0.1:8765/（找不到时回退默认浏览器）
```

<details>
<summary>后端模块说明（DouK-Lite/）</summary>

| 路径 | 职责 |
|---|---|
| `server.py` & `douk_lite/http_server.py` | 服务入口与基于 `ThreadingHTTPServer` 的本地 HTTP API / SSE 心跳 |
| `douk_lite/douk_api.py` | 抖音解析引擎（`f2`）、日期窗 + 游标分段爬取与增量缓存 |
| `douk_lite/xhs_api.py` | 小红书推荐流、`xhslink.cn` 短链解析、博主主页与实况识别 |
| `douk_lite/weibo_api.py` | 微博解析引擎（`f2`）、频道动态与关注列表拉取 |
| `douk_lite/ig_api.py` | Instagram 主页/帖子解析、最高分辨率媒体选取与用户搜索 |
| `douk_lite/x_api.py` | X (Twitter) GraphQL 接口动态发现、推文解析与 `:orig` 原图下载 |
| `douk_lite/downloader.py` & `dedup.py` | `.part` 并发下载器、文件头嗅探与内容查重 |
| `douk_lite/gallery.py` & `media.py` | 目录驱动作品扫描、缩略图缓存、截帧、`HEIC+MOV` 封装与回收站 |
| `douk_lite/comfy_batch.py` | ComfyUI API 批处理队列、多提示词串联与实时输出预览 |
| `douk_lite/config.py` & `state.py` | 配置管理、UTF-8 轮转日志与后台任务状态管理 |
| `web/`（`index.html`, `style.css`, `app.js`） | 零构建原生前端与 `web/build.txt` 热更新版本标识 |

</details>

<details>
<summary>本地文件归档结构</summary>

```text
<保存根目录>\
  ├─ UID<uid>_<昵称>_发布作品\
  │    ├─ <日期 时间>-图集-<昵称>-<标题>_1.jpeg   # 普通图片留在博主根目录
  │    ├─ 实况\                                   # 实况帖子的动图视频 (.mp4)
  │    ├─ 视频\                                   # 普通视频 (.mp4)
  │    └─ ComfyUI\                                # ComfyUI 批处理成品
  ├─ LivePhotos\                                  # 「工具 → 实况照片」成品 (.HEIC + .MOV)
  └─ 截帧\                                        # 「工具 → 视频截帧」与查看器抽帧成品 (.png / .jpg)
       └─ <原博主文件夹>\
```

- 博主文件夹模板（`{uid}`、`{nickname}`、`{sec_uid}`、`{date}`）与子目录名均可在设置页自定义。

</details>

<details>
<summary>开发调试、单测与工程经验</summary>

- **运行核心测试**：
  ```bash
  cd DouK-Lite
  python tests/test_core.py
  ```
- **版本重启机制**：修改 `DouK-Lite/douk_lite/*.py` 或 `server.py` 后，请同步更新 `DouK-Lite/web/build.txt`，下次启动将自动对比并重启后台进程。
- **文件扩展名以文件头为准**：下载先写 `.part`，按魔数（`ftyp` / `FFD8FF` / `RIFF` 等）嗅探真实扩展名。
- **中文路径与外部工具兼容**：`.cmd` 脚本使用 GBK（CP936）编码；`exiftool` 写入元数据时经由纯 ASCII `%TEMP%` 路径处理后再原子重命名。
- **更多设计文档**：见 `docs/`（含 [现状审计与 2.0 规划](docs/05-现状审计与2.0规划.md)）。

</details>

<a id="faq"></a>
## 常见问题

- **Cookie 无法识别或列表为空**：支持直接粘贴请求头 Cookie 字符串、Netscape 格式或浏览器导出 JSON，设置保存时会自动识别并规范化。
- **更新代码后网页仍是旧后端**：请运行 `DouK-Lite/scripts/stop_mac.sh`（macOS）或 `DouK-Lite\scripts\停止.cmd`（Windows）彻底停止服务，或递增 `DouK-Lite/web/build.txt` 后重开。
- **ComfyUI 任务提示失败**：确认本地 ComfyUI 服务运行在 `http://127.0.0.1:8188`，且导出的工作流为 **API 格式** JSON。

---

## 隐私与免责声明

- 本项目完全运行在本地（`127.0.0.1:8765`），无任何数据统计上报或云端数据库。
- 平台 Cookie 与配置文件仅保存于用户本地磁盘。
- 本工具仅供个人本地媒体整理与合法合规备份使用，请遵守所在地区法律法规及目标平台服务条款。

## 开源协议

本项目基于 [MIT License](LICENSE) 开源。
