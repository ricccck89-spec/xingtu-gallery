# -*- coding: utf-8 -*-
"""作品元信息存储（.douk_meta.json）与跨平台内容查重引擎。"""

import json
import re
import threading
import time
from datetime import datetime
from pathlib import Path

from douk_lite import config

META_FILENAME = ".douk_meta.json"
_meta_lock = threading.Lock()
_meta_cache = {}
_heif_registered = False
_heif_lock = threading.Lock()


def _ensure_heif():
    global _heif_registered
    if _heif_registered:
        return
    with _heif_lock:
        if _heif_registered:
            return
        try:
            import pillow_heif
            pillow_heif.register_heif_opener()
        except Exception:
            pass
        _heif_registered = True


def compute_dhash(path):
    """计算图片 64-bit 差异感知哈希（dHash），返回 16 位十六进制字符串；失败返回空串。"""
    p = Path(path)
    if not p.is_file():
        return ""
    _ensure_heif()
    try:
        from PIL import Image
        resampling = getattr(getattr(Image, "Resampling", Image), "LANCZOS", Image.BICUBIC)
        with Image.open(p) as img:
            gray = img.convert("L").resize((9, 8), resampling)
            pixels = list(gray.getdata())
        bits = 0
        for row in range(8):
            offset = row * 9
            for col in range(8):
                if pixels[offset + col] > pixels[offset + col + 1]:
                    bits |= 1 << (row * 8 + col)
        return f"{bits:016x}"
    except Exception:
        return ""


def _image_dims_pil(path):
    _ensure_heif()
    try:
        from PIL import Image
        with Image.open(path) as img:
            return int(img.width or 0), int(img.height or 0)
    except Exception:
        return 0, 0


def image_info(path):
    """采集本地媒体文件信息（名称、体积、分辨率、图片 dHash）。"""
    p = Path(path)
    try:
        size = int(p.stat().st_size)
    except OSError:
        size = 0
    ext = p.suffix.lower()
    if ext in config.IMAGE_EXT:
        w, h = _image_dims_pil(p)
        dhash = compute_dhash(p)
    else:
        w, h, dhash = 0, 0, ""
    return {
        "name": p.name,
        "size": size,
        "w": w,
        "h": h,
        "dhash": dhash,
    }


def hamming_distance(h1, h2):
    """计算两个 16 进制 dHash 的汉明距离；无效输入返回 64。"""
    if not h1 or not h2 or len(h1) != len(h2):
        return 64
    try:
        return (int(h1, 16) ^ int(h2, 16)).bit_count()
    except ValueError:
        return 64


def load_folder_meta(folder):
    """读取博主目录的 .douk_meta.json（按 mtime_ns+size 缓存）。"""
    p = Path(folder) / META_FILENAME
    key = str(p)
    try:
        st = p.stat()
    except OSError:
        with _meta_lock:
            _meta_cache.pop(key, None)
        return {"posts": {}}
    sig = (st.st_mtime_ns, st.st_size)
    with _meta_lock:
        hit = _meta_cache.get(key)
        if hit and hit[0] == sig:
            return json.loads(hit[1])
    try:
        raw = p.read_text(encoding="utf-8")
        data = json.loads(raw)
        if not isinstance(data, dict) or not isinstance(data.get("posts"), dict):
            data = {"posts": {}}
    except Exception:
        return {"posts": {}}
    serialized = json.dumps(data, ensure_ascii=False)
    with _meta_lock:
        _meta_cache[key] = (sig, serialized)
    return data


def save_folder_meta(folder, data):
    """原子写入博主目录的 .douk_meta.json。"""
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    p = folder / META_FILENAME
    tmp = folder / (META_FILENAME + ".tmp")
    payload = data if isinstance(data, dict) else {"posts": {}}
    payload.setdefault("posts", {})
    text = json.dumps(payload, ensure_ascii=False, indent=2)
    with _meta_lock:
        tmp.write_text(text, encoding="utf-8")
        tmp.replace(p)
        try:
            st = p.stat()
            _meta_cache[str(p)] = ((st.st_mtime_ns, st.st_size), json.dumps(payload, ensure_ascii=False))
        except OSError:
            _meta_cache.pop(str(p), None)


def _infer_platform(item):
    plat = str((item or {}).get("platform") or "").strip().lower()
    if plat in ("douyin", "xhs", "weibo"):
        return plat
    sec = str((item or {}).get("sec_uid") or "").strip()
    if sec.startswith("xhs_"):
        return "xhs"
    if sec.startswith("wb_"):
        return "weibo"
    return "douyin" if sec else ""


def _parse_ts(val, time_str=""):
    try:
        ts = int(val or 0)
        if ts > 10 ** 11:
            ts = ts // 1000
        if ts > 0:
            return ts
    except (TypeError, ValueError):
        pass
    s = str(time_str or "").strip()
    if not s:
        return 0
    s_norm = re.sub(r"[._]", ":", s[:19]) if len(s) >= 19 else s
    for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M", "%Y-%m-%d"):
        try:
            return int(datetime.strptime(s_norm[:len(fmt) + 2], fmt).timestamp())
        except ValueError:
            continue
    return 0


def _days_between(ts1, date1, ts2, date2):
    if ts1 > 0 and ts2 > 0:
        return abs(ts1 - ts2) / 86400.0
    d1 = str(date1 or "")[:10]
    d2 = str(date2 or "")[:10]
    if len(d1) == 10 and len(d2) == 10:
        try:
            dt1 = datetime.strptime(d1, "%Y-%m-%d")
            dt2 = datetime.strptime(d2, "%Y-%m-%d")
            return abs((dt1 - dt2).days)
        except ValueError:
            pass
    return 9999.0


def _clean_text(s):
    s = re.sub(r"https?://\S+", "", str(s or ""))
    s = re.sub(r"\[[^\]]{1,12}\]", "", s)
    s = re.sub(r"[\s\W_]+", "", s, flags=re.UNICODE).lower()
    return s


def _text_similarity(a, b):
    ca, cb = _clean_text(a), _clean_text(b)
    if not ca or not cb:
        return 0.0
    if ca == cb:
        return 1.0
    if len(ca) < 2 or len(cb) < 2:
        return 1.0 if ca in cb or cb in ca else 0.0
    if min(len(ca), len(cb)) >= 6 and (ca in cb or cb in ca):
        return 0.85
    g1 = {ca[i:i + 2] for i in range(len(ca) - 1)}
    g2 = {cb[i:i + 2] for i in range(len(cb) - 1)}
    inter = len(g1 & g2)
    union = len(g1 | g2)
    return inter / union if union else 0.0


def _types_compatible(t1, t2):
    if not t1 or not t2 or t1 == t2:
        return True
    pair = {t1, t2}
    return pair == {"图集", "实况"}


def record_post_meta(folder, post_key, item, saved_files):
    """下载完成后把作品平台来源与文件指纹写入 .douk_meta.json。"""
    if not post_key or not saved_files:
        return
    meta = load_folder_meta(folder)
    posts = meta.setdefault("posts", {})
    files_info = [image_info(f) for f in saved_files]
    img_cnt = sum(1 for f in files_info if Path(f["name"]).suffix.lower() in config.IMAGE_EXT)
    vid_cnt = sum(1 for f in files_info if Path(f["name"]).suffix.lower() in config.VIDEO_EXT)
    posts[post_key] = {
        "platform": _infer_platform(item),
        "item_id": str(item.get("id") or ""),
        "sec_uid": str(item.get("sec_uid") or ""),
        "uid": str(item.get("uid") or ""),
        "nickname": str(item.get("nickname") or ""),
        "create_time": str(item.get("create_time") or ""),
        "create_timestamp": _parse_ts(item.get("create_timestamp"), item.get("create_time")),
        "type": str(item.get("type") or ""),
        "title": str(item.get("desc") or "")[:120],
        "media_count": len(files_info),
        "image_count": img_cnt,
        "video_count": vid_cnt,
        "updated_at": time.strftime("%Y-%m-%d %H:%M:%S"),
        "files": files_info,
    }
    save_folder_meta(folder, meta)


def _meta_variants(post_key):
    yield post_key
    alt = re.sub(r"^(\d{4}-\d{2}-\d{2} \d{2})\.(\d{2})\.(\d{2})(-)", r"\1_\2_\3\4", post_key)
    if alt != post_key:
        yield alt
    alt2 = re.sub(r"^(\d{4}-\d{2}-\d{2} \d{2})_(\d{2})_(\d{2})(-)", r"\1.\2.\3\4", post_key)
    if alt2 != post_key:
        yield alt2


def get_post_meta_entry(meta, post_key):
    posts = (meta or {}).get("posts") or {}
    for k in _meta_variants(post_key):
        if k in posts and isinstance(posts[k], dict):
            return posts[k]
    return None


def ensure_post_fingerprints(folder, post, meta=None, save=True):
    """确保本地作品的媒体指纹（宽高、体积、dHash）已缓存到 .douk_meta.json。"""
    folder = Path(folder)
    own_meta = meta is None
    if own_meta:
        meta = load_folder_meta(folder)
    posts = meta.setdefault("posts", {})
    key = post.get("key") or ""
    entry = get_post_meta_entry(meta, key)
    cached_by_name = {}
    if entry and isinstance(entry.get("files"), list):
        for cf in entry["files"]:
            if isinstance(cf, dict) and cf.get("name"):
                cached_by_name[cf["name"]] = cf

    updated = False
    out_files = []
    for f in post.get("files") or []:
        name = f.get("name") or Path(f.get("path") or "").name
        size = int(f.get("size") or 0)
        cached = cached_by_name.get(name)
        is_img = f.get("kind") == "image" or Path(name).suffix.lower() in config.IMAGE_EXT
        if (
            cached
            and int(cached.get("size") or -1) == size
            and (not is_img or (cached.get("dhash") and cached.get("w")))
        ):
            out_files.append(cached)
        else:
            info = image_info(f["path"])
            out_files.append(info)
            updated = True

    if updated or entry is None:
        img_cnt = sum(1 for x in out_files if Path(x["name"]).suffix.lower() in config.IMAGE_EXT)
        vid_cnt = sum(1 for x in out_files if Path(x["name"]).suffix.lower() in config.VIDEO_EXT)
        new_entry = dict(entry or {})
        new_entry.update({
            "create_time": new_entry.get("create_time") or post.get("time") or "",
            "create_timestamp": new_entry.get("create_timestamp") or _parse_ts(0, post.get("time")),
            "type": new_entry.get("type") or post.get("type") or "",
            "title": new_entry.get("title") or post.get("title") or "",
            "media_count": len(out_files),
            "image_count": img_cnt,
            "video_count": vid_cnt,
            "files": out_files,
        })
        posts[key] = new_entry
        if save and own_meta:
            save_folder_meta(folder, meta)
    return out_files


def _item_counts(item):
    urls = item.get("downloads") or []
    total = len(urls)
    img_cnt = item.get("image_count")
    vid_cnt = item.get("video_count")
    if img_cnt is not None and vid_cnt is not None:
        return int(img_cnt), int(vid_cnt), total
    ptype = item.get("type") or ""
    if ptype == "视频":
        return 0, max(1, total), total
    if ptype == "实况":
        half = total // 2
        return max(1, total - half), max(1, half), total
    return total, 0, total


def _dedup_folders(folders):
    out = []
    seen = set()
    for f in folders or []:
        p = Path(f)
        try:
            key = str(p.resolve())
        except OSError:
            key = str(p)
        if key not in seen and p.is_dir():
            seen.add(key)
            out.append(p)
    return out


def check_item_duplicate(root, item, folders, cfg=None):
    """下载前多信号查重（发布时间、媒体数量、文案相似度），返回匹配告警或 None。"""
    if not item or not folders:
        return None
    cfg = cfg or config.load_config()
    if cfg.get("dedup_check", True) is False:
        return None

    from douk_lite import gallery

    in_ts = _parse_ts(item.get("create_timestamp"), item.get("create_time"))
    in_date = str(item.get("create_time") or "")[:10]
    if not in_date and in_ts > 0:
        in_date = datetime.fromtimestamp(in_ts).strftime("%Y-%m-%d")
    if not in_ts and not in_date:
        return None

    in_plat = _infer_platform(item)
    in_id = str(item.get("id") or "")
    in_type = str(item.get("type") or "")
    in_img, _in_vid, in_total = _item_counts(item)
    in_desc = str(item.get("desc") or "")

    best = None
    for folder in _dedup_folders(folders):
        info = gallery.creator_dir_info(root, folder_name=folder.name)
        if not info or not info.get("posts"):
            continue
        meta = load_folder_meta(folder)
        for p in info["posts"]:
            if not _types_compatible(in_type, p.get("type")):
                continue
            p_meta = get_post_meta_entry(meta, p["key"]) or {}
            p_plat = p_meta.get("platform") or ""
            p_id = str(p_meta.get("item_id") or "")
            if in_plat and p_plat == in_plat and in_id and p_id == in_id:
                continue

            p_ts = _parse_ts(p_meta.get("create_timestamp"), p.get("time"))
            days = _days_between(in_ts, in_date, p_ts, p.get("date"))
            if days > 3.0:
                continue

            p_files = p.get("files") or []
            p_img = sum(1 for f in p_files if f.get("kind") == "image")
            p_total = len(p_files)
            title_sim = _text_similarity(in_desc, p.get("title") or "")

            score = 0
            reasons = []
            if days <= 1.0:
                score += 40
                reasons.append("同日发布" if (in_date and in_date == p.get("date")) else "发布间隔≤24h")
            else:
                score += 20
                reasons.append(f"发布日期相差 {int(round(days))} 天")

            if in_img > 0 and p_img > 0 and in_img == p_img:
                if in_img >= 2:
                    score += 35
                    reasons.append(f"同为 {in_img} 张图")
                else:
                    score += 20
                    reasons.append("同为单图")
            elif in_total > 0 and in_total == p_total:
                score += 25
                reasons.append(f"同为 {in_total} 个文件")
            elif in_img >= 4 and p_img >= 4 and abs(in_img - p_img) == 1:
                score += 15
                reasons.append(f"图片数量相近（{in_img}/{p_img} 张）")

            if title_sim >= 0.45:
                score += 30
                reasons.append("文案高度相似")
            elif title_sim >= 0.25:
                score += 15
                reasons.append("文案部分相似")

            if p_plat and in_plat and p_plat != in_plat and score >= 55:
                reasons.append(f"跨平台已存（{p_plat}）")

            if score >= 55 and (best is None or score > best["score"]):
                best = {
                    "level": "high" if score >= 70 else "suspected",
                    "score": score,
                    "reason": " · ".join(reasons),
                    "matched": {
                        "key": p["key"],
                        "platform": p_plat,
                        "date": p.get("date") or "",
                        "count": p_total,
                        "bytes": p.get("bytes") or 0,
                        "title": p.get("title") or "",
                        "folder": folder.name,
                    },
                }
    return best


def check_downloaded_file_duplicate(sample_file, item, folders, live_folder="实况", video_folder="视频"):
    """下载首个文件后做像素/dHash/体积深查，判定是否内容重复及是否保留旧版本。"""
    sample = Path(sample_file)
    if not sample.is_file() or not folders:
        return None

    from douk_lite import gallery

    new_info = image_info(sample)
    new_dhash = new_info["dhash"]
    new_area = new_info["w"] * new_info["h"]
    new_size = new_info["size"]

    in_ts = _parse_ts(item.get("create_timestamp"), item.get("create_time"))
    in_date = str(item.get("create_time") or "")[:10]
    in_img, _in_vid, in_total = _item_counts(item)
    in_type = str(item.get("type") or "")
    in_plat = _infer_platform(item)
    in_id = str(item.get("id") or "")

    for folder in _dedup_folders(folders):
        posts, _, _ = gallery.scan_creator_posts(folder)
        if not posts:
            continue
        meta = load_folder_meta(folder)
        meta_dirty = False

        for p in posts:
            if not _types_compatible(in_type, p.get("type")):
                continue
            p_meta = get_post_meta_entry(meta, p["key"]) or {}
            if in_plat and p_meta.get("platform") == in_plat and in_id and str(p_meta.get("item_id") or "") == in_id:
                continue

            p_ts = _parse_ts(p_meta.get("create_timestamp"), p.get("time"))
            days = _days_between(in_ts, in_date, p_ts, p.get("date"))
            p_files = p.get("files") or []
            p_img = sum(1 for f in p_files if f.get("kind") == "image")

            if new_dhash:
                # 只对日期相近（<=10天）或图片数量一致的候选作品计算 dHash，兼顾精度与速度
                if days > 10.0 and not (in_img > 0 and p_img == in_img):
                    continue
                before = json.dumps(get_post_meta_entry(meta, p["key"]) or {}, sort_keys=True)
                f_infos = ensure_post_fingerprints(folder, p, meta=meta, save=False)
                after = json.dumps(get_post_meta_entry(meta, p["key"]) or {}, sort_keys=True)
                if before != after:
                    meta_dirty = True
                for lf in f_infos:
                    dist = hamming_distance(new_dhash, lf.get("dhash"))
                    if dist <= 6:
                        local_area = int(lf.get("w") or 0) * int(lf.get("h") or 0)
                        local_size = int(lf.get("size") or 0)
                        keep_existing = True
                        if new_area > 0 and local_area > 0:
                            if new_area > local_area * 1.15:
                                keep_existing = False
                            elif new_area >= local_area * 0.95 and new_size > local_size * 1.25:
                                keep_existing = False
                        if meta_dirty:
                            save_folder_meta(folder, meta)
                        plat_label = p_meta.get("platform") or "本地"
                        return {
                            "is_dup": True,
                            "keep_existing": keep_existing,
                            "reason": f"内容重复（与{plat_label} {p.get('date') or ''} 作品视觉一致）",
                            "matched": {"key": p["key"], "folder": folder.name, "distance": dist},
                        }
            else:
                # 纯视频：比对发布日期相近且体积相近
                if days <= 3.0 and in_total == len(p_files) and new_size > 0:
                    for lf in p_files:
                        lsize = int(lf.get("size") or 0)
                        if lsize > 0 and 0.85 <= (new_size / lsize) <= 1.15:
                            return {
                                "is_dup": True,
                                "keep_existing": lsize >= new_size,
                                "reason": f"内容重复（同日视频文件体积相近：{p.get('date') or ''}）",
                                "matched": {"key": p["key"], "folder": folder.name},
                            }
        if meta_dirty:
            save_folder_meta(folder, meta)
    return None


def _aspect_ratios(files_info):
    ratios = []
    for f in files_info:
        w = int(f.get("w") or 0)
        h = int(f.get("h") or 0)
        if w > 0 and h > 0:
            ratios.append(round(w / h, 2))
    return ratios


def _compare_posts(a, b):
    """比较两条已落盘作品是否重复，返回 (level, reason) 或 (None, '')。"""
    if not _types_compatible(a["type"], b["type"]):
        return None, ""
    days = _days_between(a["ts"], a["date"], b["ts"], b["date"])

    # Signal A: 图片 dHash 视觉比对
    ha = [f["dhash"] for f in a["file_infos"] if f.get("dhash")]
    hb = [f["dhash"] for f in b["file_infos"] if f.get("dhash")]
    if ha and hb:
        matches = 0
        for h1 in ha:
            if any(hamming_distance(h1, h2) <= 6 for h2 in hb):
                matches += 1
        min_cnt = min(len(ha), len(hb))
        if (min_cnt == 1 and matches == 1) or (min_cnt >= 2 and matches >= max(2, (min_cnt + 1) // 2)):
            reasons = [f"{matches}/{min_cnt} 张图片视觉一致"]
            if days <= 3.0:
                reasons.append("同日发布" if a["date"] == b["date"] else f"日期相差 {int(round(days))} 天")
            if len(ha) == len(hb):
                reasons.append(f"同为 {len(ha)} 张图")
            return "confirmed", " · ".join(reasons)

    # Signal B: 发布日期 + 图片数量 + 比例 + 体积/文案
    if days <= 3.0 and a["img_count"] >= 2 and a["img_count"] == b["img_count"]:
        ra = _aspect_ratios(a["file_infos"])
        rb = _aspect_ratios(b["file_infos"])
        ratio_ok = (
            len(ra) == len(rb) and len(ra) > 0
            and all(abs(x - y) <= 0.08 for x, y in zip(ra, rb))
        )
        size_ratio = (a["bytes"] / b["bytes"]) if b["bytes"] > 0 else 0
        size_ok = 0.35 <= size_ratio <= 2.85
        tsim = _text_similarity(a["title"], b["title"])
        if ratio_ok and (size_ok or tsim >= 0.4):
            reasons = [
                "同日发布" if a["date"] == b["date"] else f"发布日期相差 {int(round(days))} 天",
                f"同为 {a['img_count']} 张图且尺寸比例一致",
            ]
            if tsim >= 0.4:
                reasons.append("文案相似")
            return "suspected", " · ".join(reasons)

    # Signal C: 纯视频同日体积接近
    if a["type"] == "视频" and b["type"] == "视频" and days <= 3.0 and a["bytes"] > 0 and b["bytes"] > 0:
        ratio = a["bytes"] / b["bytes"]
        if 0.85 <= ratio <= 1.15:
            return "suspected", f"同日视频且文件体积接近（{round(ratio * 100)}%）"

    return None, ""


def scan_creator_duplicates(root, folders, default_platforms=None):
    """扫描指定博主（含多平台聚合后的多个目录）内的重复作品并聚类。"""
    from douk_lite import gallery

    default_platforms = default_platforms or {}
    all_posts = []
    for folder in _dedup_folders(folders):
        posts, _, _ = gallery.scan_creator_posts(folder, default_platform=default_platforms.get(folder.name, ""))
        if not posts:
            continue
        meta = load_folder_meta(folder)
        before_snap = json.dumps(meta, sort_keys=True)
        for p in posts:
            f_infos = ensure_post_fingerprints(folder, p, meta=meta, save=False)
            p_meta = get_post_meta_entry(meta, p["key"]) or {}
            total_pixels = sum(int(f.get("w") or 0) * int(f.get("h") or 0) for f in f_infos)
            img_cnt = sum(1 for f in f_infos if Path(f["name"]).suffix.lower() in config.IMAGE_EXT)
            all_posts.append({
                "key": p["key"],
                "folder": folder.name,
                "platform": p.get("platform") or p_meta.get("platform") or default_platforms.get(folder.name, ""),
                "title": p.get("title") or "",
                "type": p.get("type") or "",
                "date": p.get("date") or "",
                "time": p.get("time") or "",
                "ts": _parse_ts(p_meta.get("create_timestamp"), p.get("time")),
                "count": p.get("count") or len(f_infos),
                "img_count": img_cnt,
                "bytes": p.get("bytes") or 0,
                "total_pixels": total_pixels,
                "cover": p.get("cover") or "",
                "files": p.get("files") or [],
                "file_infos": f_infos,
            })
        if json.dumps(meta, sort_keys=True) != before_snap:
            save_folder_meta(folder, meta)

    n = len(all_posts)
    parent = list(range(n))

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    def union(a, b):
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[rb] = ra

    pair_reasons = {}
    for i in range(n):
        for j in range(i + 1, n):
            level, reason = _compare_posts(all_posts[i], all_posts[j])
            if level:
                union(i, j)
                pair_reasons.setdefault(find(i), []).append((level, reason))

    clusters_map = {}
    for idx in range(n):
        root_id = find(idx)
        clusters_map.setdefault(root_id, []).append(idx)

    groups = []
    for root_id, idxs in clusters_map.items():
        if len(idxs) < 2:
            continue
        items = [all_posts[i] for i in idxs]
        items.sort(key=lambda x: (x["total_pixels"], x["bytes"], x["img_count"]), reverse=True)
        reasons_list = []
        levels = set()
        for i in idxs:
            for lv, rsn in pair_reasons.get(find(i), []):
                levels.add(lv)
                if rsn not in reasons_list:
                    reasons_list.append(rsn)
        group_level = "confirmed" if "confirmed" in levels else "suspected"
        out_items = []
        for pos, it in enumerate(items):
            out_items.append({
                "key": it["key"],
                "folder": it["folder"],
                "platform": it["platform"],
                "title": it["title"],
                "type": it["type"],
                "date": it["date"],
                "time": it["time"],
                "count": it["count"],
                "bytes": it["bytes"],
                "total_pixels": it["total_pixels"],
                "cover": it["cover"],
                "files": it["files"],
                "recommended_keep": pos == 0,
            })
        groups.append({
            "level": group_level,
            "reason": "；".join(reasons_list[:2]) or "内容高度相似",
            "items": out_items,
        })

    return {
        "ok": True,
        "groups": groups,
        "scanned_posts": n,
    }
