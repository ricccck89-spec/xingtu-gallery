# -*- coding: utf-8 -*-
"""ComfyUI 批量图像处理后台任务。"""

from __future__ import annotations

import copy
import io
import json
import mimetypes
import random
import re
import subprocess
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

from douk_lite import config, media, state

DEFAULT_WORKFLOW = ""
DEFAULT_SERVER = "http://127.0.0.1:8188"
DEFAULT_PREFIX = "QW21_batch"
COMFY_NATIVE_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".bmp"}
IMAGE_EXTS = set(config.IMAGE_EXT) | COMFY_NATIVE_EXTS | {".avif", ".tif", ".tiff", ".ico"}
_COMFY_ONLY_SUFFIX_RE = re.compile(r"_comfy(?:_.*)?$", re.IGNORECASE)
_COMFY_SUFFIX_RE = re.compile(r"(?:_comfy(?:_.*)?|_\d{5}_?)+$", re.IGNORECASE)
_ILLEGAL_NAME_CHARS_RE = re.compile(r'[<>:"/\\|?*\x00-\x1f\s]+')
PRESETS_FILE = Path(__file__).resolve().parent.parent / "cache" / "comfy_presets.json"

LOAD_IMAGE_NODE_ID = "425"
PROMPT_NODE_ID = "427"
SEED_NODE_ID = "454"
SAVE_IMAGE_NODE_ID = "422"


def _configured_workflow() -> str:
    try:
        return str(config.load_config().get("comfy_workflow") or "").strip()
    except Exception:
        return ""


def _save_configured_workflow(workflow_path: str) -> None:
    clean = (workflow_path or "").strip()
    if not clean:
        return
    try:
        cfg = config.load_config()
        if str(cfg.get("comfy_workflow") or "").strip() != clean:
            cfg["comfy_workflow"] = clean
            config.save_config(cfg)
    except Exception:
        pass


_lock = threading.Lock()
_stop_event = threading.Event()
_state: dict = {
    "running": False,
    "total": 0,
    "done": 0,
    "total_files": 0,
    "round_total": 0,
    "round_index": 0,
    "round_label": "",
    "round_done": 0,
    "current_file": "",
    "workflow": DEFAULT_WORKFLOW,
    "server": DEFAULT_SERVER,
    "prefix": DEFAULT_PREFIX,
    "prompt": "",
    "prompts": [],
    "chain_outputs": False,
    "error": "",
    "logs": [],
    "started_at": 0.0,
    "ended_at": 0.0,
    "current_started_at": 0.0,
    "timings": [],
    "outputs": [],
}


def _format_duration(seconds: float) -> str:
    sec = max(0.0, float(seconds))
    if sec < 60:
        return f"{sec:.1f}s"
    if sec < 3600:
        mins, rem = divmod(sec, 60)
        return f"{int(mins)}m {rem:.1f}s"
    hours, rem = divmod(sec, 3600)
    mins, secs = divmod(rem, 60)
    return f"{int(hours)}h {int(mins)}m {secs:.0f}s"


def _append_log(msg: str) -> None:
    ts = time.strftime("%H:%M:%S")
    line = f"[{ts}] {msg}"
    with _lock:
        _state["logs"].append(line)
        if len(_state["logs"]) > 80:
            _state["logs"] = _state["logs"][-80:]


def read_default_prompt(workflow_path: str = DEFAULT_WORKFLOW) -> str:
    raw = (workflow_path or _configured_workflow()).strip()
    if not raw:
        return ""
    p = Path(raw)
    if not p.is_file():
        return ""
    try:
        data = json.loads(p.read_text(encoding="utf-8"))
        return str(data.get(PROMPT_NODE_ID, {}).get("inputs", {}).get("value", ""))
    except Exception:
        return ""


def _write_presets(presets: list[dict]) -> None:
    PRESETS_FILE.parent.mkdir(parents=True, exist_ok=True)
    PRESETS_FILE.write_text(json.dumps(presets, ensure_ascii=False, indent=2), encoding="utf-8")


def list_presets() -> list[dict]:
    with _lock:
        if not PRESETS_FILE.exists():
            default_p = read_default_prompt()
            initial = [{"name": "默认提示词", "prompt": default_p}] if default_p else []
            _write_presets(initial)
            return initial
        try:
            data = json.loads(PRESETS_FILE.read_text(encoding="utf-8"))
            return [x for x in data if isinstance(x, dict) and x.get("name")]
        except Exception:
            return []


def save_preset(name: str, prompt: str) -> dict:
    clean_name = (name or "").strip()
    clean_prompt = (prompt or "").strip()
    if not clean_name:
        return {"ok": False, "message": "预设名称不能为空"}
    if not clean_prompt:
        return {"ok": False, "message": "提示词内容不能为空"}
    with _lock:
        presets = []
        if PRESETS_FILE.exists():
            try:
                presets = json.loads(PRESETS_FILE.read_text(encoding="utf-8"))
            except Exception:
                presets = []
        updated = False
        for item in presets:
            if item.get("name") == clean_name:
                item["prompt"] = clean_prompt
                updated = True
                break
        if not updated:
            presets.append({"name": clean_name, "prompt": clean_prompt})
        _write_presets(presets)
    return {"ok": True, "presets": presets}


def delete_preset(name: str) -> dict:
    clean_name = (name or "").strip()
    if not clean_name:
        return {"ok": False, "message": "未指定要删除的预设"}
    with _lock:
        presets = []
        if PRESETS_FILE.exists():
            try:
                presets = json.loads(PRESETS_FILE.read_text(encoding="utf-8"))
            except Exception:
                presets = []
        presets = [x for x in presets if x.get("name") != clean_name]
        _write_presets(presets)
    return {"ok": True, "presets": presets}


def _normalize_server(server: str) -> str:
    s = (server or DEFAULT_SERVER).strip().rstrip("/")
    parsed = urllib.parse.urlparse(s)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ValueError("ComfyUI 地址必须以 http:// 或 https:// 开头")
    return s


def _base_stem(stem: str) -> str:
    """剥离末尾的 _comfy 及 ComfyUI 数字序号后缀，还原基础文件名。"""
    stripped = _COMFY_SUFFIX_RE.sub("", stem or "")
    return stripped or (stem or "")


def _safe_preset_tag(preset_name: str) -> str:
    cleaned = _ILLEGAL_NAME_CHARS_RE.sub("_", (preset_name or "").strip())
    cleaned = re.sub(r"_+", "_", cleaned).strip("._- ")
    return cleaned[:40]


def _detect_image_ext(data: bytes) -> str:
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return ".png"
    if data[:3] == b"\xff\xd8\xff":
        return ".jpg"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return ".webp"
    if data[:2] == b"BM":
        return ".bmp"
    return ""


def get_queue_status(server: str = DEFAULT_SERVER) -> tuple[int, int] | None:
    try:
        srv = _normalize_server(server)
        with urllib.request.urlopen(f"{srv}/queue", timeout=1.5) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        return len(data.get("queue_running", [])), len(data.get("queue_pending", []))
    except Exception:
        return None


def _read_image_for_comfy(image_path: Path) -> tuple[bytes, str, str]:
    safe_name = image_path.name.replace('"', "_").replace("\r", "").replace("\n", "")
    ext = image_path.suffix.lower()
    if ext in COMFY_NATIVE_EXTS:
        mime_type = mimetypes.guess_type(safe_name)[0] or "application/octet-stream"
        return image_path.read_bytes(), safe_name, mime_type

    png_name = f"{image_path.stem}.png".replace('"', "_").replace("\r", "").replace("\n", "")
    try:
        from PIL import Image, ImageOps

        with Image.open(image_path) as im:
            im = ImageOps.exif_transpose(im)
            if im.mode not in ("RGB", "RGBA"):
                im = im.convert("RGBA" if "A" in im.getbands() else "RGB")
            buf = io.BytesIO()
            im.save(buf, format="PNG")
            return buf.getvalue(), png_name, "image/png"
    except Exception:
        pass

    ffmpeg = config.tool_path("ffmpeg", "ffmpeg.exe")
    if ffmpeg:
        with tempfile.TemporaryDirectory() as td:
            out_png = Path(td) / "conv.png"
            proc = subprocess.run(
                [ffmpeg, "-y", "-hide_banner", "-loglevel", "error", "-i", str(image_path), "-frames:v", "1", str(out_png)],
                capture_output=True,
                timeout=30,
            )
            if proc.returncode == 0 and out_png.is_file():
                return out_png.read_bytes(), png_name, "image/png"

    mime_type = mimetypes.guess_type(safe_name)[0] or "application/octet-stream"
    return image_path.read_bytes(), safe_name, mime_type


def _upload_image(server: str, image_path: Path, subfolder: str = "batch_input") -> str:
    boundary = f"----ComfyBatch{uuid.uuid4().hex}"
    file_bytes, safe_name, mime_type = _read_image_for_comfy(image_path)
    parts = [
        f"--{boundary}\r\n"
        f'Content-Disposition: form-data; name="subfolder"\r\n\r\n{subfolder}\r\n'.encode("utf-8"),
        f"--{boundary}\r\n"
        f'Content-Disposition: form-data; name="overwrite"\r\n\r\ntrue\r\n'.encode("utf-8"),
        f"--{boundary}\r\n"
        f'Content-Disposition: form-data; name="image"; filename="{safe_name}"\r\n'
        f"Content-Type: {mime_type}\r\n\r\n".encode("utf-8"),
        file_bytes,
        f"\r\n--{boundary}--\r\n".encode("utf-8"),
    ]
    req = urllib.request.Request(
        f"{server.rstrip('/')}/upload/image",
        data=b"".join(parts),
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        res = json.loads(resp.read().decode("utf-8"))
    name = res["name"]
    sub = res.get("subfolder", "")
    return f"{sub}/{name}" if sub else name


def _queue_prompt(server: str, workflow: dict, client_id: str) -> str:
    payload = json.dumps({"prompt": workflow, "client_id": client_id}).encode("utf-8")
    req = urllib.request.Request(
        f"{server.rstrip('/')}/prompt",
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            res = json.loads(resp.read().decode("utf-8"))
        return res["prompt_id"]
    except urllib.error.HTTPError as exc:
        err_body = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"提交任务失败 HTTP {exc.code}: {err_body}") from exc


def _wait_for_completion(
    server: str,
    prompt_id: str,
    poll_interval: float = 1.5,
    timeout_sec: float = 1800.0,
) -> dict:
    url = f"{server.rstrip('/')}/history/{urllib.parse.quote(prompt_id)}"
    started = time.monotonic()
    consecutive_errors = 0
    empty_queue_misses = 0
    while True:
        if time.monotonic() - started > timeout_sec:
            raise RuntimeError(f"等待 ComfyUI 完成超时（超过 {int(timeout_sec)} 秒）")
        try:
            with urllib.request.urlopen(url, timeout=30) as resp:
                history = json.loads(resp.read().decode("utf-8"))
            consecutive_errors = 0
        except Exception as exc:
            consecutive_errors += 1
            if consecutive_errors >= 5:
                raise RuntimeError(f"查询 ComfyUI 进度失败：{exc}") from exc
            time.sleep(poll_interval)
            continue
        if prompt_id in history:
            entry = history[prompt_id]
            status = entry.get("status", {})
            if status.get("status_str") == "error":
                raise RuntimeError(f"ComfyUI 执行出错: {json.dumps(status, ensure_ascii=False)}")
            if status.get("completed", True):
                return entry
            empty_queue_misses = 0
        else:
            q = get_queue_status(server)
            if q == (0, 0):
                empty_queue_misses += 1
                if empty_queue_misses >= 4:
                    raise RuntimeError("ComfyUI 队列已空但未找到该任务结果，可能已被手动取消或服务重启")
            else:
                empty_queue_misses = 0
        time.sleep(poll_interval)


def _extract_output_images(history_entry: dict) -> list[dict]:
    outputs = history_entry.get("outputs") or {}
    preferred = (outputs.get(SAVE_IMAGE_NODE_ID) or {}).get("images") or []
    if preferred:
        return [img for img in preferred if isinstance(img, dict) and img.get("filename")]
    fallback: list[dict] = []
    for node_out in outputs.values():
        if not isinstance(node_out, dict):
            continue
        for img in node_out.get("images") or []:
            if isinstance(img, dict) and img.get("filename") and img.get("type", "output") == "output":
                fallback.append(img)
    return fallback


def _download_output_image(server: str, img_meta: dict) -> bytes:
    params = urllib.parse.urlencode({
        "filename": img_meta["filename"],
        "subfolder": img_meta.get("subfolder", ""),
        "type": img_meta.get("type", "output"),
    })
    url = f"{server.rstrip('/')}/view?{params}"
    with urllib.request.urlopen(url, timeout=60) as resp:
        return resp.read()


def _rel_parts_under_root(src_path: Path) -> tuple[Path, tuple[str, ...]]:
    """返回媒体根目录及输入路径相对根目录的路径片段。"""
    root = config.resolve_root()
    try:
        rel = src_path.resolve().relative_to(root.resolve())
        return root, rel.parts
    except Exception:
        return root, ()


def _find_original_in_creator(
    root: Path,
    creator_folder: str,
    candidates: list[str],
) -> Path | None:
    """在博主作品目录或截帧目录中按候选 stem 优先级查找初始原图。"""
    if not candidates:
        return None
    cand_set = set(candidates)
    found: dict[str, Path] = {}
    search_dirs = [
        (root / creator_folder, True),
        (root / config.FRAME_DIR / creator_folder, False),
    ]
    for base_dir, recursive in search_dirs:
        if not base_dir.is_dir():
            continue
        try:
            it = base_dir.rglob("*") if recursive else base_dir.iterdir()
            paths = sorted((p for p in it if p.is_file()), key=lambda x: x.name)
        except OSError:
            continue
        for p in paths:
            if p.suffix.lower() not in IMAGE_EXTS:
                continue
            if p.stem in cand_set and p.stem not in found:
                found[p.stem] = p
        for cand in candidates:
            if cand in found:
                return found[cand]
    return None


def _resolve_source_info(src_path: Path) -> tuple[Path, str, Path]:
    """将输入图（含已处理图）还原为最初始的 Post 原图路径、原图 stem 与 ComfyUI 输出目录。"""
    root, parts = _rel_parts_under_root(src_path)
    if len(parts) >= 2 and parts[0] in (config.FRAME_DIR, config.COMFY_DIR):
        creator_folder = parts[1]
    elif parts:
        creator_folder = parts[0]
    else:
        creator_folder = "_外部"
    dest_dir = root / config.COMFY_DIR / creator_folder

    in_comfy_dir = len(parts) >= 2 and parts[0] == config.COMFY_DIR
    if in_comfy_dir and creator_folder != "_外部":
        candidates: list[str] = []
        for pat in (_COMFY_ONLY_SUFFIX_RE, _COMFY_SUFFIX_RE):
            cand = pat.sub("", src_path.stem or "")
            if cand and cand not in candidates:
                candidates.append(cand)
        orig_file = _find_original_in_creator(root, creator_folder, candidates)
        if orig_file is not None:
            return orig_file, orig_file.stem, dest_dir

    if in_comfy_dir or not parts:
        return src_path, _base_stem(src_path.stem), dest_dir

    return src_path, src_path.stem, dest_dir


def _comfy_out_dir(src_path: Path) -> Path:
    _, _, dest_dir = _resolve_source_info(src_path)
    return dest_dir


def import_to_post_comfy(target_path: Path, filename: str, data: bytes) -> dict:
    magic_ext = _detect_image_ext(data)
    if not magic_ext:
        return {"ok": False, "message": "仅支持导入有效图片文件（PNG/JPG/WEBP/BMP）"}
    orig_target, target_stem, dest_dir = _resolve_source_info(target_path)
    dest_dir.mkdir(parents=True, exist_ok=True)
    orig_name = (filename or "image.png").strip()
    orig_path = Path(orig_name)
    ext = orig_path.suffix.lower()
    if ext not in IMAGE_EXTS:
        ext = magic_ext

    orig_stem = orig_path.stem
    expected_prefix = f"{target_stem}_comfy"
    is_valid_name = orig_stem == expected_prefix or (
        orig_stem.startswith(f"{expected_prefix}_")
        and orig_stem[len(expected_prefix) + 1:].isdigit()
    )

    candidate = dest_dir / f"{orig_stem}{ext}" if is_valid_name else dest_dir / f"{expected_prefix}{ext}"
    renamed = not is_valid_name
    if candidate.exists():
        seq = 2
        while True:
            cand = dest_dir / f"{expected_prefix}_{seq}{ext}"
            if not cand.exists():
                candidate = cand
                break
            seq += 1
        renamed = True

    tmp = dest_dir / f".{candidate.name}.{uuid.uuid4().hex[:6]}.part"
    tmp.write_bytes(data)
    tmp.replace(candidate)
    state.invalidate_library()
    mtime_ns = candidate.stat().st_mtime_ns
    return {
        "ok": True,
        "renamed": renamed,
        "original_name": orig_name,
        "file": {
            "name": candidate.name,
            "path": str(candidate),
            "kind": "image",
            "size": len(data),
            "mtime": mtime_ns,
            "is_comfy": True,
            "source_path": str(orig_target),
        },
    }


def _save_output_to_post(
    src_path: Path,
    img_meta: dict,
    data: bytes,
    preset_name: str = "",
    base_stem: str = "",
    dest_dir: Path | None = None,
) -> Path:
    if dest_dir is None or not base_stem:
        _, resolved_stem, resolved_dir = _resolve_source_info(src_path)
        dest_dir = dest_dir or resolved_dir
        base_stem = base_stem or resolved_stem
    dest_dir.mkdir(parents=True, exist_ok=True)
    ext = Path(img_meta.get("filename") or ".png").suffix.lower()
    if ext not in IMAGE_EXTS:
        ext = ".png"
    tag = _safe_preset_tag(preset_name)
    stem_prefix = f"{base_stem}_comfy_{tag}" if tag else f"{base_stem}_comfy"
    candidate = dest_dir / f"{stem_prefix}{ext}"
    seq = 2
    while candidate.exists():
        candidate = dest_dir / f"{stem_prefix}_{seq}{ext}"
        seq += 1
    tmp = dest_dir / f".{candidate.name}.{uuid.uuid4().hex[:6]}.part"
    tmp.write_bytes(data)
    tmp.replace(candidate)
    return candidate


def _step_alpha_label(idx: int) -> str:
    if 1 <= idx <= 26:
        return f"提示词 {chr(64 + idx)}"
    return f"提示词 {idx}"


def _normalize_prompt_steps(
    prompts: list[dict] | None,
    prompt: str = "",
    preset_name: str = "",
) -> list[dict]:
    if isinstance(prompts, list) and len(prompts) > 0:
        steps: list[dict] = []
        multi = len(prompts) > 1
        for idx, raw in enumerate(prompts, start=1):
            if isinstance(raw, str):
                p_text = raw.strip()
                p_name = ""
            elif isinstance(raw, dict):
                p_text = str(raw.get("prompt") or "").strip()
                p_name = str(raw.get("preset_name") or "").strip()
            else:
                raise ValueError(f"第 {idx} 组提示词格式无效")
            if multi and not p_text:
                raise ValueError(f"{_step_alpha_label(idx)} 内容不能为空，请填写或移除该步骤")
            label = p_name or _step_alpha_label(idx)
            steps.append({
                "prompt": p_text,
                "preset_name": p_name,
                "label": label,
            })
        return steps

    p_text = (prompt or "").strip()
    p_name = (preset_name or "").strip()
    return [{
        "prompt": p_text,
        "preset_name": p_name,
        "label": p_name or "提示词 A",
    }]


def get_status(server: str = "") -> dict:
    now = time.monotonic()
    with _lock:
        started_at = _state["started_at"]
        ended_at = _state["ended_at"]
        cur_started_at = _state["current_started_at"]
        timings = [dict(t) for t in _state["timings"]]
        running = _state["running"]
        total_elapsed = (
            round(max(0.0, (now if running else (ended_at or now)) - started_at), 2)
            if started_at > 0
            else 0.0
        )
        current_elapsed = (
            round(max(0.0, now - cur_started_at), 2)
            if running and cur_started_at > 0
            else 0.0
        )
        done_timings = [t["elapsed"] for t in timings if t.get("status") == "done"]
        avg_elapsed = round(sum(done_timings) / len(done_timings), 2) if done_timings else 0.0
        snap = {
            "ok": True,
            "running": running,
            "total": _state["total"],
            "done": _state["done"],
            "total_files": _state["total_files"],
            "round_total": _state["round_total"],
            "round_index": _state["round_index"],
            "round_label": _state["round_label"],
            "round_done": _state["round_done"],
            "current_file": _state["current_file"],
            "workflow": _state["workflow"],
            "server": _state["server"],
            "prefix": _state["prefix"],
            "prompt": _state["prompt"],
            "prompts": [dict(s) for s in _state["prompts"]],
            "chain_outputs": _state["chain_outputs"],
            "error": _state["error"],
            "logs": list(_state["logs"]),
            "total_elapsed": total_elapsed,
            "current_elapsed": current_elapsed,
            "avg_elapsed": avg_elapsed,
            "timings": timings,
            "outputs": [dict(o) for o in _state["outputs"] if o.get("path") and Path(o["path"]).is_file()],
        }
    if not snap["workflow"]:
        snap["workflow"] = _configured_workflow()
    srv = (server or snap["server"] or DEFAULT_SERVER).strip()
    q = get_queue_status(srv)
    snap["comfy_online"] = q is not None
    snap["queue_running"] = q[0] if q else 0
    snap["queue_pending"] = q[1] if q else 0
    snap["default_prompt"] = read_default_prompt(snap["workflow"])
    return snap


def start_batch(
    paths: list[str],
    workflow: str = "",
    server: str = "",
    prefix: str = "",
    prompt: str = "",
    preset_name: str = "",
    prompts: list[dict] | None = None,
    chain_outputs: bool = False,
) -> dict:
    wf_raw = (workflow or _configured_workflow() or DEFAULT_WORKFLOW).strip()
    if not wf_raw:
        return {"ok": False, "message": "请先在「高级设置」中填写 ComfyUI 工作流 JSON 路径"}
    wf_path = Path(wf_raw)
    try:
        srv = _normalize_server((server or DEFAULT_SERVER).strip())
        steps = _normalize_prompt_steps(prompts, prompt=prompt, preset_name=preset_name)
    except ValueError as exc:
        return {"ok": False, "message": str(exc)}
    out_prefix = (prefix or DEFAULT_PREFIX).strip()

    if not wf_path.is_file():
        return {"ok": False, "message": f"找不到工作流文件：{wf_path}"}
    _save_configured_workflow(str(wf_path))

    valid_paths: list[Path] = []
    seen: set[str] = set()
    for raw in paths or []:
        p = media.thumb_allowed(str(raw))
        if p and p.is_file() and p.suffix.lower() in IMAGE_EXTS:
            key = str(p.resolve())
            if key not in seen:
                seen.add(key)
                valid_paths.append(p)
    if not valid_paths:
        return {"ok": False, "message": "没有有效的图片文件可处理"}

    q = get_queue_status(srv)
    if q is None:
        return {"ok": False, "message": f"无法连接 ComfyUI（{srv}），请确认已启动"}
    if q[0] > 0 or q[1] > 0:
        return {"ok": False, "message": f"ComfyUI 正在执行任务（运行中 {q[0]} / 排队中 {q[1]}），请稍后再试"}

    round_total = len(steps)
    total_files = len(valid_paths)
    total_tasks = total_files * round_total
    chain = bool(chain_outputs)

    with _lock:
        if _state["running"]:
            return {"ok": False, "message": "已有批处理任务正在运行中"}
        _stop_event.clear()
        _state.update({
            "running": True,
            "total": total_tasks,
            "done": 0,
            "total_files": total_files,
            "round_total": round_total,
            "round_index": 1,
            "round_label": steps[0]["label"],
            "round_done": 0,
            "current_file": "",
            "workflow": str(wf_path),
            "server": srv,
            "prefix": out_prefix,
            "prompt": steps[0]["prompt"],
            "prompts": [dict(s) for s in steps],
            "chain_outputs": chain,
            "error": "",
            "logs": [],
            "started_at": time.monotonic(),
            "ended_at": 0.0,
            "current_started_at": 0.0,
            "timings": [],
            "outputs": [],
        })
        state.set_comfy_running(True)

    try:
        threading.Thread(
            target=_worker,
            args=(wf_path, valid_paths, srv, out_prefix, steps, chain),
            daemon=True,
        ).start()
    except Exception:
        with _lock:
            _state["running"] = False
        state.set_comfy_running(False)
        raise
    return {"ok": True, "total": total_tasks, "total_files": total_files, "rounds": round_total}


def stop_batch() -> dict:
    with _lock:
        running = _state["running"]
    if not running:
        return {"ok": False, "message": "当前没有运行中的批处理任务"}
    _stop_event.set()
    _append_log("已请求停止，将在当前图片处理完成后停止...")
    return {"ok": True}


def _worker(
    wf_path: Path,
    files: list[Path],
    server: str,
    prefix: str,
    steps: list[dict],
    chain_outputs: bool = False,
) -> None:
    try:
        base_wf = json.loads(wf_path.read_text(encoding="utf-8"))
        if LOAD_IMAGE_NODE_ID not in base_wf:
            raise KeyError(f"工作流中未找到 LoadImage 节点 {LOAD_IMAGE_NODE_ID}")

        client_id = f"xingtu_{uuid.uuid4().hex[:8]}"
        round_total = len(steps)
        total_tasks = len(files) * round_total
        if round_total > 1:
            mode_txt = "串联上一轮输出" if chain_outputs else "同一组原图依次处理"
            _append_log(
                f"开始多轮批处理（{mode_txt}）：{len(files)} 张图片 × {round_total} 组提示词（共 {total_tasks} 次）-> {server}"
            )
        else:
            _append_log(f"开始批量处理 {len(files)} 张图片 -> {server}")

        current_inputs = list(files)
        global_done = 0

        for r_idx, step in enumerate(steps, start=1):
            if _stop_event.is_set():
                break
            if not current_inputs:
                _append_log(f"[第 {r_idx}/{round_total} 轮] 没有可处理的输入图片，结束后续步骤")
                break

            prompt_str = step.get("prompt") or ""
            preset_name = step.get("preset_name") or ""
            round_label = step.get("label") or _step_alpha_label(r_idx)
            save_tag = preset_name or (f"step{r_idx}" if round_total > 1 else "")

            with _lock:
                _state["round_index"] = r_idx
                _state["round_label"] = round_label
                _state["round_done"] = 0
                _state["prompt"] = prompt_str

            if round_total > 1:
                _append_log(f"--- 第 {r_idx}/{round_total} 轮：{round_label}（{len(current_inputs)} 张）---")

            round_len = len(current_inputs)
            next_inputs: list[Path] = []

            for f_idx, img_path in enumerate(current_inputs, start=1):
                if _stop_event.is_set():
                    break

                t0 = time.monotonic()
                global_idx = global_done + 1
                with _lock:
                    _state["current_file"] = img_path.name
                    _state["current_started_at"] = t0

                prefix_log = f"[{r_idx}/{round_total}·{f_idx}/{round_len}]" if round_total > 1 else f"[{f_idx}/{round_len}]"
                _append_log(f"{prefix_log} 上传并提交: {img_path.name}")
                uploaded_ref = _upload_image(server, img_path)

                orig_source, base_stem, dest_dir = _resolve_source_info(img_path)

                wf = copy.deepcopy(base_wf)
                wf[LOAD_IMAGE_NODE_ID]["inputs"]["image"] = uploaded_ref
                if PROMPT_NODE_ID in wf and prompt_str:
                    wf[PROMPT_NODE_ID]["inputs"]["value"] = prompt_str
                if SEED_NODE_ID in wf:
                    wf[SEED_NODE_ID]["inputs"]["seed"] = random.randint(1, 2**31 - 1)
                if SAVE_IMAGE_NODE_ID in wf and prefix:
                    wf[SAVE_IMAGE_NODE_ID]["inputs"]["filename_prefix"] = f"{prefix}/{base_stem}"

                prompt_id = _queue_prompt(server, wf, client_id)
                history_entry = _wait_for_completion(server, prompt_id)
                out_images = _extract_output_images(history_entry)
                if not out_images:
                    raise RuntimeError(f"ComfyUI 未返回输出图片（prompt_id={prompt_id}）")

                saved_names: list[str] = []
                new_outputs: list[dict] = []
                for img_meta in out_images:
                    img_bytes = _download_output_image(server, img_meta)
                    saved_path = _save_output_to_post(
                        img_path,
                        img_meta,
                        img_bytes,
                        preset_name=save_tag,
                        base_stem=base_stem,
                        dest_dir=dest_dir,
                    )
                    saved_names.append(saved_path.name)
                    try:
                        mtime_ns = saved_path.stat().st_mtime_ns
                    except OSError:
                        mtime_ns = int(time.time() * 1e9)
                    new_outputs.append({
                        "index": global_idx,
                        "round": r_idx,
                        "round_total": round_total,
                        "round_label": round_label,
                        "source_name": orig_source.name,
                        "source_path": str(orig_source),
                        "name": saved_path.name,
                        "path": str(saved_path),
                        "mtime": mtime_ns,
                    })
                    if chain_outputs:
                        next_inputs.append(saved_path)
                state.invalidate_library()

                elapsed = time.monotonic() - t0
                elapsed_round = round(elapsed, 2)
                for out_item in new_outputs:
                    out_item["elapsed"] = elapsed_round
                global_done = global_idx
                with _lock:
                    _state["done"] = global_done
                    _state["round_done"] = f_idx
                    _state["current_started_at"] = 0.0
                    _state["outputs"].extend(new_outputs)
                    if len(_state["outputs"]) > 200:
                        _state["outputs"] = _state["outputs"][-200:]
                    _state["timings"].append({
                        "index": global_idx,
                        "round": r_idx,
                        "round_total": round_total,
                        "round_label": round_label,
                        "file": img_path.name,
                        "elapsed": elapsed_round,
                        "status": "done",
                    })
                _append_log(
                    f"{prefix_log} 完成并归入子画廊: {', '.join(saved_names)} (耗时 {_format_duration(elapsed)})"
                )

            if chain_outputs and not _stop_event.is_set():
                current_inputs = next_inputs
                remaining_rounds = round_total - r_idx
                if remaining_rounds > 0:
                    with _lock:
                        _state["total"] = global_done + len(current_inputs) * remaining_rounds

        end_ts = time.monotonic()
        with _lock:
            _state["ended_at"] = end_ts
            total_tasks = _state["total"]
            total_elapsed = max(0.0, end_ts - _state["started_at"]) if _state["started_at"] > 0 else 0.0
            done_timings = [t["elapsed"] for t in _state["timings"] if t.get("status") == "done"]
            done_cnt = len(done_timings)
            avg_elapsed = (sum(done_timings) / done_cnt) if done_cnt else 0.0

        if _stop_event.is_set():
            if done_cnt > 0:
                _append_log(
                    f"已手动停止剩余任务。已完成 {done_cnt}/{total_tasks} 次，总耗时 {_format_duration(total_elapsed)}，平均单张 {_format_duration(avg_elapsed)}。"
                )
            else:
                _append_log(f"已手动停止剩余任务（耗时 {_format_duration(total_elapsed)}）。")
        else:
            _append_log(
                f"全部完成！共 {done_cnt} 次处理，总耗时 {_format_duration(total_elapsed)}，平均单张 {_format_duration(avg_elapsed)}。结果已归入画廊作品子画廊（{config.COMFY_DIR}/）。"
            )
    except Exception as exc:
        now = time.monotonic()
        with _lock:
            _state["error"] = str(exc)
            if _state["current_file"] and _state["current_started_at"] > 0:
                _state["timings"].append({
                    "index": _state["done"] + 1,
                    "round": _state["round_index"],
                    "round_total": _state["round_total"],
                    "round_label": _state["round_label"],
                    "file": _state["current_file"],
                    "elapsed": round(max(0.0, now - _state["current_started_at"]), 2),
                    "status": "error",
                })
        _append_log(f"[错误] {exc}")
    finally:
        end_ts = time.monotonic()
        with _lock:
            _state["running"] = False
            _state["current_file"] = ""
            _state["current_started_at"] = 0.0
            if _state["started_at"] > 0 and _state["ended_at"] == 0.0:
                _state["ended_at"] = end_ts
        state.set_comfy_running(False)
