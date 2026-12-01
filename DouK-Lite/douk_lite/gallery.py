# -*- coding: utf-8 -*-
"""本地作品库扫描、作品归组与画廊数据聚合。"""

import re
from datetime import datetime
from pathlib import Path

from douk_lite import config, dedup, douk_api, media, state

POST_NAME_RE = re.compile(
    r"^(\d{4}-\d{2}-\d{2})[ _]?(\d{2}[.:_]\d{2}[.:_]\d{2})-(视频|图集|实况)-(.*)$"
)
DIR_UID_RE = re.compile(r"^UID(\d+)_(.+)$")
FOLDER_SUFFIX = "_发布作品"


_COMFY_ONLY_SUFFIX_RE = re.compile(r"_comfy(?:_.*)?$", re.IGNORECASE)
_COMFY_SUFFIX_RE = re.compile(r"(?:_comfy(?:_.*)?|_\d{5}_?)+$", re.IGNORECASE)


def _strip_comfy_suffix(stem):
    return _COMFY_SUFFIX_RE.sub("", stem)


def _post_group_key(stem):
    """只在符合 DouK 命名规则且属于多文件分片时才剥掉末尾 _序号。"""
    m = POST_NAME_RE.match(stem)
    if not m:
        return stem
    ptype = m.group(3)
    stripped = re.sub(r"_\d{1,3}$", "", stem)
    if stripped != stem and ptype in ("图集", "实况"):
        return stripped
    return stem


def _infer_platform_from_sec(sec_uid):
    sec = str(sec_uid or "").strip()
    if sec.startswith("xhs_"):
        return "xhs"
    if sec.startswith("wb_"):
        return "weibo"
    if sec.startswith("ig_"):
        return "instagram"
    if sec.startswith("x_"):
        return "x"
    return "douyin" if sec else ""


def scan_creator_posts(folder, nickname="", default_platform=""):
    """把一个博主文件夹里的媒体文件归组成作品。返回 (posts, 文件数, 总字节)。"""
    groups = {}
    total_files = 0
    total_bytes = 0
    folder_meta = dedup.load_folder_meta(folder)
    for p in folder.rglob("*"):
        if not p.is_file():
            continue
        ext = p.suffix.lower()
        if ext not in config.IMAGE_EXT | config.VIDEO_EXT:
            continue
        try:
            st = p.stat()
        except OSError:
            continue
        total_files += 1
        total_bytes += st.st_size
        base = _post_group_key(p.stem)
        g = groups.get(base)
        if g is None:
            g = groups[base] = {"key": base, "files": []}
        g["files"].append((p, st.st_size, st.st_mtime))

    posts = []
    for base, g in groups.items():
        files = sorted(g["files"], key=lambda x: x[0].name)
        has_img = any(f[0].suffix.lower() in config.IMAGE_EXT for f in files)
        has_vid = any(f[0].suffix.lower() in config.VIDEO_EXT for f in files)

        m = POST_NAME_RE.match(base)
        if m:
            date, clock, ptype, rest = m.groups()
            desc = rest
            if nickname and rest.startswith(nickname):
                desc = rest[len(nickname):].lstrip("-_ ")
            elif "-" in rest:
                desc = rest.split("-", 1)[1]
            when = f"{date} {clock.replace('.', ':').replace('_', ':')}"
        else:
            date, ptype, desc = "", "", base
            when = datetime.fromtimestamp(max(f[2] for f in files)).strftime("%Y-%m-%d %H:%M")
            date = when[:10]

        if not ptype:
            ptype = "实况" if has_img and has_vid else ("视频" if has_vid else "图集")

        p_meta = dedup.get_post_meta_entry(folder_meta, base)
        plat = dedup.infer_meta_platform(p_meta, default_platform)
        plats = dedup.infer_meta_platforms(p_meta, plat)

        cover = next((f[0] for f in files if f[0].suffix.lower() in config.IMAGE_EXT), files[0][0])
        posts.append({
            "key": base,
            "folder": folder.name,
            "platform": plat,
            "platforms": plats,
            "title": (desc if desc else ("无标题" if m else base)),
            "type": ptype,
            "date": date,
            "time": when,
            "cover": str(cover),
            "count": len(files),
            "bytes": sum(f[1] for f in files),
            "files": [{
                "name": f[0].name,
                "path": str(f[0]),
                "kind": "video" if f[0].suffix.lower() in config.VIDEO_EXT else "image",
                "size": f[1],
            } for f in files],
            "frames": [],
            "comfy": [],
        })

    # 把「截帧/<博主目录>/」里对应视频的截图挂到所属作品下
    frame_dir = folder.parent / config.FRAME_DIR / folder.name
    if frame_dir.is_dir() and posts:
        by_stem = {}
        for p_item in posts:
            for f_item in p_item["files"]:
                if f_item["kind"] == "video":
                    stem80 = config.safe_name(Path(f_item["path"]).stem, 80)
                    by_stem.setdefault(stem80, p_item)
        if by_stem:
            try:
                frame_files = sorted(frame_dir.iterdir(), key=lambda x: x.name)
            except OSError:
                frame_files = []
            for img in frame_files:
                if not img.is_file() or img.suffix.lower() not in config.IMAGE_EXT:
                    continue
                if "_帧_" not in img.stem:
                    continue
                prefix = img.stem.split("_帧_", 1)[0]
                target_post = by_stem.get(prefix)
                if not target_post:
                    continue
                try:
                    st = img.stat()
                except OSError:
                    continue
                target_post["frames"].append({
                    "name": img.name,
                    "path": str(img),
                    "kind": "image",
                    "size": st.st_size,
                    "is_frame": True,
                })

    # 把「ComfyUI/<博主目录>/」里的工作流生成图挂到所属作品的 comfy 子画廊下
    comfy_dir = folder.parent / config.COMFY_DIR / folder.name
    if comfy_dir.is_dir() and posts:
        by_file_stem = {}
        by_post_key = {}
        for p_item in posts:
            by_post_key.setdefault(p_item["key"], p_item)
            for f_item in p_item["files"]:
                by_file_stem.setdefault(Path(f_item["path"]).stem, (p_item, f_item))
            for fr_item in p_item["frames"]:
                by_file_stem.setdefault(Path(fr_item["path"]).stem, (p_item, fr_item))
        try:
            comfy_files = sorted(comfy_dir.iterdir(), key=lambda x: x.name)
        except OSError:
            comfy_files = []
        for img in comfy_files:
            if not img.is_file() or img.suffix.lower() not in config.IMAGE_EXT:
                continue
            orig_stem = _COMFY_ONLY_SUFFIX_RE.sub("", img.stem)
            matched = by_file_stem.get(orig_stem)
            if not matched:
                orig_stem = _strip_comfy_suffix(img.stem)
                matched = by_file_stem.get(orig_stem)
            source_file = matched[1] if matched and matched[1].get("kind") == "image" else None
            target_post = matched[0] if matched else by_post_key.get(_post_group_key(orig_stem))
            if not target_post and "_帧_" in orig_stem:
                frame_prefix = orig_stem.split("_帧_", 1)[0]
                for p_item in posts:
                    if any(
                        f_item["kind"] == "video"
                        and config.safe_name(Path(f_item["path"]).stem, 80) == frame_prefix
                        for f_item in p_item["files"]
                    ):
                        target_post = p_item
                        break
            if not target_post:
                continue
            if not source_file:
                img_candidates = [
                    x for x in (target_post["files"] + target_post["frames"])
                    if x.get("kind") == "image"
                ]
                if len(img_candidates) == 1:
                    source_file = img_candidates[0]
            try:
                st = img.stat()
            except OSError:
                continue
            entry = {
                "name": img.name,
                "path": str(img),
                "kind": "image",
                "size": st.st_size,
                "mtime": st.st_mtime_ns,
                "is_comfy": True,
            }
            if source_file:
                entry["source_path"] = source_file["path"]
            target_post["comfy"].append(entry)

    posts.sort(key=lambda x: (x["time"], x["key"]), reverse=True)
    return posts, total_files, total_bytes


def creator_dir_info(root, entry=None, folder_name="", refresh=False, default_platform=""):
    """定位某个博主的文件夹并统计作品；定位不到返回 None。"""
    root = Path(root)
    target = None
    if folder_name:
        name = Path(folder_name).name
        if name == folder_name:
            cand = root / name
            if cand.is_dir():
                target = cand
    if target is None and entry:
        for fk in ("target_folder", "folder"):
            stored = (entry.get(fk) or "").strip()
            if stored:
                cand = root / Path(stored).name
                if cand.is_dir():
                    target = cand
                    break
        if target is None:
            uid = str(entry.get("uid") or "")
            nick = entry.get("nickname") or ""
            try:
                dirs = [d for d in root.iterdir() if d.is_dir()]
            except OSError:
                dirs = []
            if uid:
                target = next((d for d in dirs if uid in d.name), None)
            if target is None and nick:
                target = next((d for d in dirs if nick in d.name and d.name not in config.SKIP_DIRS), None)
    if target is None:
        return None

    try:
        name = target.name
        uid = ""
        nickname = name
        m = DIR_UID_RE.match(name)
        if m:
            uid, nickname = m.group(1), m.group(2)
        if nickname.endswith(FOLDER_SUFFIX):
            nickname = nickname[:-len(FOLDER_SUFFIX)]

        key = str(target.resolve())
        with state._lib_lock:
            cached = state._lib_cache.get(key)
        if cached and not refresh:
            posts, files, total = cached["posts"], cached["files"], cached["bytes"]
        else:
            posts, files, total = scan_creator_posts(target, nickname)
            with state._lib_lock:
                state._lib_cache[key] = {"posts": posts, "files": files, "bytes": total}
        if default_platform:
            posts = [
                {
                    **p,
                    "platform": p.get("platform") or default_platform,
                    "platforms": dedup.infer_meta_platforms(
                        {"platforms": p.get("platforms") or []},
                        p.get("platform") or default_platform,
                    ),
                }
                for p in posts
            ]
        return {
            "folder": name, "path": str(target), "uid": uid,
            "nickname": nickname, "posts": posts, "files": files,
            "bytes": total, "mtime": target.stat().st_mtime,
        }
    except OSError:
        return None


def discover_creator_dirs(root, refresh=False):
    root = Path(root)
    out = []
    try:
        dirs = [d for d in root.iterdir() if d.is_dir()]
    except OSError:
        return out
    for d in dirs:
        if d.name in config.SKIP_DIRS or d.name.startswith("."):
            continue
        info = creator_dir_info(root, folder_name=d.name, refresh=refresh)
        if info and info["files"]:
            out.append(info)
    return out


def _match_entry_dir(entry, by_folder, dirs):
    for fk in ("folder", "target_folder"):
        stored = (entry.get(fk) or "").strip()
        if stored:
            name = Path(stored).name
            if name in by_folder:
                return by_folder[name]
    uid = str(entry.get("uid") or "")
    nick = entry.get("nickname") or ""
    for d in dirs:
        if (uid and uid == d.get("uid")) or (nick and nick == d["nickname"]):
            return d
    return None


def _resolve_custom_cover(entries):
    for e in entries or ():
        cc = str((e or {}).get("custom_cover") or "").strip()
        if cc and Path(cc).is_file():
            return cc
    return ""


def creators_payload(dirs=None, entries=None):
    """名单 + 磁盘上的博主文件夹，按 group 或同目录聚合成界面列表。"""
    cfg = config.load_config()
    root = Path(cfg.get("root") or config.VOLUME_DIR)
    if entries is None:
        entries = douk_api.load_creators()
    if dirs is None:
        dirs = discover_creator_dirs(root)
    by_folder = {d["folder"]: d for d in dirs}

    buckets = {}
    bucket_order = []
    used_folders = set()

    for idx, e in enumerate(entries):
        info = _match_entry_dir(e, by_folder, dirs)
        grp = str(e.get("group") or "").strip()
        if grp:
            bkey = ("group", grp)
        elif info:
            bkey = ("folder", info["folder"])
        else:
            bkey = ("sec", str(e.get("sec_uid") or f"idx_{idx}"))
        if bkey not in buckets:
            buckets[bkey] = {"group": grp, "entries": [], "folders": {}}
            bucket_order.append(bkey)
        buckets[bkey]["entries"].append((e, info))
        if info:
            buckets[bkey]["folders"][info["folder"]] = info
            used_folders.add(info["folder"])
        tf = str(e.get("target_folder") or "").strip()
        if tf and Path(tf).name in by_folder:
            tf_name = Path(tf).name
            buckets[bkey]["folders"][tf_name] = by_folder[tf_name]
            used_folders.add(tf_name)

    out = []
    for bkey in bucket_order:
        b = buckets[bkey]
        grp = b["group"]
        fmap = b["folders"]
        accounts = []
        platforms = []
        remark = ""
        cover = _resolve_custom_cover([e for e, _ in b["entries"]])
        last_active = ""
        primary_entry = b["entries"][0][0]
        primary_folder_name = ""

        for e, info in b["entries"]:
            sec = str(e.get("sec_uid") or "").strip()
            plat = e.get("platform") or _infer_platform_from_sec(sec)
            if plat and plat not in platforms:
                platforms.append(plat)
            if not remark and (e.get("remark") or "").strip():
                remark = str(e.get("remark") or "").strip()
            if not cover:
                cover = str(e.get("cover") or "").strip()
            la = str(e.get("last_active") or "").strip()
            if la > last_active:
                last_active = la
            tf_name = Path(str(e.get("target_folder") or "")).name if e.get("target_folder") else ""
            if not primary_folder_name and tf_name and tf_name in fmap:
                primary_folder_name = tf_name
            accounts.append({
                "platform": plat,
                "sec_uid": sec,
                "uid": str(e.get("uid") or (info or {}).get("uid") or ""),
                "nickname": e.get("nickname") or (info or {}).get("nickname") or "",
                "url": e.get("url") or "",
                "folder": info["folder"] if info else Path(str(e.get("folder") or "")).name,
                "target_folder": tf_name,
                "last_tab": e.get("last_tab") or "post",
            })

        folder_list = list(fmap.keys())
        if not primary_folder_name and folder_list:
            primary_folder_name = folder_list[0]
        primary_info = fmap.get(primary_folder_name)

        posts_cnt = sum(len(d["posts"]) for d in fmap.values())
        files_cnt = sum(d["files"] for d in fmap.values())
        bytes_cnt = sum(d["bytes"] for d in fmap.values())

        if not cover:
            for d in fmap.values():
                if d["posts"]:
                    cover = d["posts"][0]["cover"]
                    break

        nickname = primary_entry.get("nickname") or (primary_info or {}).get("nickname") or ""
        display_name = grp or remark or nickname or primary_folder_name or "未命名博主"
        item = dict(primary_entry)
        item.update({
            "group": grp,
            "display_name": display_name,
            "nickname": nickname,
            "remark": remark,
            "uid": primary_entry.get("uid") or (primary_info or {}).get("uid") or "",
            "platforms": platforms,
            "accounts": accounts,
            "folders": folder_list,
            "folder": primary_folder_name,
            "path": primary_info["path"] if primary_info else "",
            "posts": posts_cnt,
            "files": files_cnt,
            "bytes": bytes_cnt,
            "cover": cover,
            "last_active": last_active or item.get("last_active") or "",
            "local": bool(fmap),
        })
        out.append(item)

    for d in dirs:
        if d["folder"] in used_folders:
            continue
        out.append({
            "sec_uid": "", "uid": d["uid"], "nickname": d["nickname"],
            "display_name": d["nickname"], "group": "",
            "url": "", "folder": d["folder"], "path": d["path"],
            "folders": [d["folder"]], "platforms": [], "accounts": [],
            "cover": d["posts"][0]["cover"] if d["posts"] else "",
            "posts": len(d["posts"]), "files": d["files"], "bytes": d["bytes"],
            "last_active": datetime.fromtimestamp(d["mtime"]).strftime("%Y-%m-%d %H:%M:%S"),
            "local": True, "local_only": True,
        })

    out.sort(key=lambda c: (c.get("last_active") or "", c.get("posts") or 0), reverse=True)
    return out


def resolve_creator_scope(root, group="", sec_uid="", folder="", refresh=False):
    """解析单个博主或聚合博主组对应的全部账户、目录与作品列表。"""
    root = Path(root)
    entries = douk_api.load_creators()
    matched_entries = []
    target_group = (group or "").strip()

    if target_group:
        matched_entries = [e for e in entries if str(e.get("group") or "").strip() == target_group]
    if not matched_entries and sec_uid:
        hit = next((e for e in entries if e.get("sec_uid") == sec_uid), None)
        if hit:
            target_group = str(hit.get("group") or "").strip()
            if target_group:
                matched_entries = [e for e in entries if str(e.get("group") or "").strip() == target_group]
            else:
                matched_entries = [hit]
    if not matched_entries and folder:
        fname = Path(folder).name
        hits = [
            e for e in entries
            if (e.get("folder") and Path(e["folder"]).name == fname)
            or (e.get("target_folder") and Path(e["target_folder"]).name == fname)
        ]
        if hits:
            grp = next((str(h.get("group") or "").strip() for h in hits if h.get("group")), "")
            if grp:
                target_group = grp
                matched_entries = [e for e in entries if str(e.get("group") or "").strip() == grp]
            else:
                matched_entries = hits

    folder_names = []
    default_platforms = {}
    own_folder_platforms = {}
    accounts = []
    platforms = []

    def _add_folder(fn, plat="", is_own=False):
        if not fn:
            return
        name = Path(fn).name
        if (root / name).is_dir():
            if name not in folder_names:
                folder_names.append(name)
            if is_own:
                if name in own_folder_platforms:
                    if own_folder_platforms[name] != plat:
                        # 多个不同平台（或无平台）的账号共用同一目录时，不强行覆盖整目录默认平台
                        own_folder_platforms[name] = ""
                        default_platforms.pop(name, None)
                else:
                    own_folder_platforms[name] = plat
                    if plat:
                        default_platforms[name] = plat

    for e in matched_entries:
        sec = str(e.get("sec_uid") or "").strip()
        plat = e.get("platform") or _infer_platform_from_sec(sec)
        if plat and plat not in platforms:
            platforms.append(plat)
        ef = e.get("folder") or ""
        tf = e.get("target_folder") or ""
        _add_folder(tf, plat, is_own=False)
        _add_folder(ef, plat, is_own=True)
        if not ef:
            info = creator_dir_info(root, entry=e, refresh=refresh, default_platform=plat)
            if info and (not tf or (e.get("uid") and str(info.get("uid") or "") == str(e.get("uid")))):
                _add_folder(info["folder"], plat, is_own=True)
        accounts.append({
            "platform": plat,
            "sec_uid": sec,
            "uid": str(e.get("uid") or ""),
            "nickname": e.get("nickname") or "",
            "url": e.get("url") or "",
            "folder": Path(ef).name if ef else "",
            "target_folder": Path(tf).name if tf else "",
            "last_tab": e.get("last_tab") or "post",
        })

    if folder and not folder_names:
        _add_folder(folder)

    merged_posts = []
    total_files = 0
    total_bytes = 0
    primary_info = None
    for fn in folder_names:
        info = creator_dir_info(
            root, folder_name=fn, refresh=refresh, default_platform=default_platforms.get(fn, ""),
        )
        if not info:
            continue
        if primary_info is None:
            primary_info = info
        total_files += info["files"]
        total_bytes += info["bytes"]
        for p in info["posts"]:
            plat = p.get("platform") or default_platforms.get(fn, "")
            plats = dedup.infer_meta_platforms({"platforms": p.get("platforms") or []}, plat)
            for pl in plats:
                if pl and pl not in platforms:
                    platforms.append(pl)
            merged_posts.append({**p, "platform": plat, "platforms": plats})

    merged_posts.sort(key=lambda x: (x.get("time") or "", x.get("key") or ""), reverse=True)
    primary_entry = matched_entries[0] if matched_entries else None
    remark = next((str(e.get("remark") or "").strip() for e in matched_entries if (e.get("remark") or "").strip()), "")
    nickname = (primary_entry or {}).get("nickname") or (primary_info or {}).get("nickname") or ""

    return {
        "group": target_group,
        "entries": matched_entries,
        "primary_entry": primary_entry,
        "primary_info": primary_info,
        "folder": primary_info["folder"] if primary_info else (Path(folder).name if folder else ""),
        "path": primary_info["path"] if primary_info else "",
        "folders": folder_names,
        "default_platforms": default_platforms,
        "accounts": accounts,
        "platforms": platforms,
        "nickname": nickname,
        "remark": remark,
        "display_name": target_group or remark or nickname or (primary_info or {}).get("folder") or "",
        "sec_uid": (primary_entry or {}).get("sec_uid") or "",
        "uid": (primary_entry or {}).get("uid") or (primary_info or {}).get("uid") or "",
        "url": (primary_entry or {}).get("url") or "",
        "cover": _resolve_custom_cover(matched_entries) or (primary_entry or {}).get("cover") or (merged_posts[0]["cover"] if merged_posts else ""),
        "posts": merged_posts,
        "files": total_files,
        "bytes": total_bytes,
        "exists": bool(primary_info),
    }


def _gallery_snapshot(root, refresh=False):
    root_key = str(Path(root).resolve()) if Path(root).exists() else str(root)
    if not refresh:
        with state._lib_lock:
            snap = state._gallery_cache.get(root_key)
        if snap is not None:
            return snap

    entries = douk_api.load_creators()
    dirs = discover_creator_dirs(root, refresh=refresh)
    creators = creators_payload(dirs=dirs, entries=entries)

    folder_to_creator = {}
    folder_default_plat = {}
    for c in creators:
        for fn in c.get("folders") or ([c["folder"]] if c.get("folder") else []):
            folder_to_creator.setdefault(fn, c)
        for acc in c.get("accounts") or []:
            af = acc.get("folder") or acc.get("target_folder")
            if af and acc.get("platform") and af not in folder_default_plat:
                folder_default_plat[af] = acc["platform"]
        if c.get("folder") and len(c.get("platforms") or []) == 1:
            folder_default_plat.setdefault(c["folder"], c["platforms"][0])

    posts = []
    type_counts = {"视频": 0, "图集": 0, "实况": 0}
    platform_counts = {"douyin": 0, "xhs": 0, "weibo": 0, "instagram": 0, "x": 0}
    total_files = 0
    total_bytes = 0
    for d in dirs:
        c = folder_to_creator.get(d["folder"]) or {}
        def_plat = folder_default_plat.get(d["folder"], "")
        total_files += d["files"]
        total_bytes += d["bytes"]
        meta = {
            "nickname": c.get("nickname") or d["nickname"],
            "remark": (c.get("remark") or "").strip(),
            "group": c.get("group") or "",
            "display_name": c.get("display_name") or c.get("remark") or c.get("nickname") or d["nickname"],
            "folder": c.get("folder") or d["folder"],
            "folders": c.get("folders") or [d["folder"]],
            "platforms": c.get("platforms") or ([def_plat] if def_plat else []),
            "accounts": c.get("accounts") or [],
            "sec_uid": c.get("sec_uid") or "",
            "url": c.get("url") or "",
            "uid": c.get("uid") or d.get("uid") or "",
            "cover": c.get("cover") or (d["posts"][0]["cover"] if d["posts"] else ""),
        }
        for p in d["posts"]:
            item = dict(p)
            plat = item.get("platform") or def_plat
            plats = dedup.infer_meta_platforms({"platforms": item.get("platforms") or []}, plat)
            item["platform"] = plat
            item["platforms"] = plats
            item["creator"] = meta
            posts.append(item)
            type_counts[p["type"]] = type_counts.get(p["type"], 0) + 1
            for pl in plats:
                if pl:
                    platform_counts[pl] = platform_counts.get(pl, 0) + 1

    posts.sort(key=lambda x: (x.get("time") or "", x.get("key") or ""), reverse=True)
    local = [c for c in creators if c.get("local")]
    snap = {
        "root": str(root),
        "creators": creators,
        "posts": posts,
        "stats": {
            "creators": len(creators),
            "local_creators": len(local),
            "posts": len(posts),
            "files": total_files,
            "bytes": total_bytes,
            "types": type_counts,
            "platforms": platform_counts,
        },
    }
    with state._lib_lock:
        state._gallery_cache[root_key] = snap
    return snap


def gallery_payload(folder="", post_type="", q="", sort="newest", offset=0, limit=60, refresh=False, platform=""):
    """一次调用给画廊首页备齐数据：博主卡片、统计、全部作品（可筛选排序分页）。"""
    cfg = config.load_config()
    root = Path(cfg.get("root") or config.VOLUME_DIR)
    snap = _gallery_snapshot(root, refresh=refresh)

    keyword = (q or "").strip().casefold()
    plat_filter = (platform or "").strip().lower()
    picked = []
    context_counts = {"视频": 0, "图集": 0, "实况": 0}
    platform_counts = {"douyin": 0, "xhs": 0, "weibo": 0, "instagram": 0, "x": 0}
    for p in snap["posts"]:
        cr = p["creator"]
        if folder:
            if folder != (cr.get("folder") or "") and folder not in (cr.get("folders") or []) and folder != (cr.get("group") or ""):
                continue
        if keyword:
            hay = f"{p.get('title') or ''} {cr.get('nickname') or ''} {cr.get('remark') or ''} {cr.get('group') or ''}".casefold()
            if keyword not in hay:
                continue
        plat = p.get("platform") or ""
        plats = p.get("platforms") or ([plat] if plat else [])
        for pl in plats:
            if pl:
                platform_counts[pl] = platform_counts.get(pl, 0) + 1
        if plat_filter and plat_filter not in plats:
            continue
        context_counts[p["type"]] = context_counts.get(p["type"], 0) + 1
        if post_type and p["type"] != post_type:
            continue
        picked.append(p)

    if sort == "oldest":
        picked.sort(key=lambda x: (x.get("time") or "", x.get("key") or ""))
    elif sort == "largest":
        picked.sort(key=lambda x: (x.get("bytes") or 0, x.get("time") or ""), reverse=True)
    elif sort == "most":
        picked.sort(key=lambda x: (x.get("count") or 0, x.get("time") or ""), reverse=True)

    try:
        offset = max(0, int(offset))
    except (TypeError, ValueError):
        offset = 0
    try:
        limit = max(1, min(int(limit), 200))
    except (TypeError, ValueError):
        limit = 60
    page = picked[offset:offset + limit]

    return {
        "ok": True,
        "root": snap["root"],
        "creators": snap["creators"],
        "stats": snap["stats"],
        "counts": {
            "types": context_counts,
            "platforms": platform_counts,
            "filtered": len(picked),
        },
        "posts": page,
        "offset": offset,
        "limit": limit,
        "has_more": offset + len(page) < len(picked),
    }


def delete_creator_gallery(root, group="", sec_uid="", folder=""):
    """删除博主画廊及其全部作品（移入回收站），并清理博主名单与解析缓存。"""
    root = Path(root).resolve()
    group = str(group or "").strip()
    sec_uid = str(sec_uid or "").strip()
    folder = str(folder or "").strip()
    if not group and not sec_uid and not folder:
        return {"ok": False, "message": "缺少博主或画廊标识"}

    scope = resolve_creator_scope(root, group=group, sec_uid=sec_uid, folder=folder, refresh=False)
    folder_names = []
    for fn in scope.get("folder_names") or []:
        name = Path(fn).name
        if name and name not in config.SKIP_DIRS and name not in folder_names:
            folder_names.append(name)
    if folder:
        fname = Path(folder).name
        if fname and fname not in config.SKIP_DIRS and fname not in folder_names and (root / fname).is_dir():
            folder_names.append(fname)

    targets = []
    for fn in folder_names:
        for cand in (root / fn, root / config.FRAME_DIR / fn, root / config.COMFY_DIR / fn):
            try:
                resolved = cand.resolve()
            except OSError:
                continue
            if resolved != root and config.is_under(resolved, root) and resolved.is_dir():
                targets.append(resolved)

    deleted_dirs = media.recycle_files(targets) if targets else 0

    del_secs = {str(a.get("sec_uid") or "").strip() for a in (scope.get("accounts") or []) if a.get("sec_uid")}
    if sec_uid:
        del_secs.add(sec_uid)
    del_folders = set(folder_names)

    removed_creators = 0
    with state._creators_lock:
        creators = douk_api.load_creators()
        kept = []
        for c in creators:
            c_sec = str(c.get("sec_uid") or "").strip()
            c_grp = str(c.get("group") or "").strip()
            c_folder = Path(c["folder"]).name if c.get("folder") else ""
            c_target = Path(c["target_folder"]).name if c.get("target_folder") else ""
            hit = (
                (c_sec and c_sec in del_secs)
                or (group and c_grp == group)
                or (c_folder and c_folder in del_folders and not c_target)
            )
            if hit:
                removed_creators += 1
            else:
                kept.append(c)
        if removed_creators:
            douk_api.save_creators(kept)

    for s in del_secs:
        for tab in ("post", "like"):
            cf = douk_api.account_cache_file(s, tab)
            try:
                if cf.is_file():
                    cf.unlink()
            except OSError:
                pass

    state.invalidate_library()
    return {
        "ok": True,
        "deleted_dirs": deleted_dirs,
        "removed_creators": removed_creators,
        "folders": folder_names,
    }
