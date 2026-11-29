# -*- coding: utf-8 -*-
"""Instagram 链接识别、主页/单篇解析、搜博主、关注与媒体提取。"""

import json
import re
import threading
import time
import urllib.parse
from datetime import datetime

from curl_cffi import requests as cffi_requests

from douk_lite import config, douk_api, state, xhs_api

IG_WEB = "https://www.instagram.com"
IG_APP_ID = "936619743392459"
_IG_GQL_LOCK = threading.Lock()
_IG_GQL_CACHE = {
    "ts": 0.0,
    "lsd": "",
    "fb_dtsg": "",
    "posts_doc_id": "29911767465181002",
    "relay_vars": {},
}
_IG_USER_CACHE = {}
_IG_RELAY_PV_VARS = {
    "__relay_internal__pv__PolarisMultiCaptionCarouselEnabledrelayprovider": True,
    "__relay_internal__pv__PolarisShortDramaEnabledrelayprovider": True,
    "__relay_internal__pv__PolarisSEOIsCrawlerrelayprovider": False,
    "__relay_internal__pv__PolarisProductTagIndicatorEnabledrelayprovider": False,
    "__relay_internal__pv__PolarisThreadsStyleCommentsEnabledrelayprovider": False,
    "__relay_internal__pv__PolarisReelsRecoDebugOverlayEnabledrelayprovider": False,
}

URL_RE = re.compile(r"https?://[A-Za-z0-9\-._~:/?#\[\]@!$&'()*+,;=%]+")
IG_HOST_RE = re.compile(r"(?:instagram\.com|instagr\.am)", re.I)
IG_WORK_RE = re.compile(r"(?:instagram\.com|instagr\.am)/(?:p|reel|reels|tv)/([A-Za-z0-9_-]+)", re.I)
IG_USER_RE = re.compile(r"(?:instagram\.com|instagr\.am)/([A-Za-z0-9._]+)(?:[/?#]|$)", re.I)
_RESERVED_PATHS = {
    "p", "reel", "reels", "tv", "stories", "explore", "direct",
    "accounts", "api", "about", "developer", "legal", "privacy", "terms",
}
_SHORTCODE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"


def shortcode_to_media_id(shortcode):
    """把 Instagram 短链 code（如 C8abc123）转成数字 media_id。"""
    code = str(shortcode or "").strip()
    if not code:
        return ""
    if code.isdigit():
        return code
    mid = 0
    for ch in code:
        idx = _SHORTCODE_ALPHABET.find(ch)
        if idx < 0:
            return ""
        mid = mid * 64 + idx
    return str(mid)


def _get_ig_cookie():
    cfg = config.load_config()
    raw = (cfg.get("ig_cookie") or "").strip()
    if not raw:
        return "", False, {}
    ck_dict = xhs_api.parse_cookie_dict(raw)
    if not ck_dict:
        return "", False, {}
    header = "; ".join(f"{k}={v}" for k, v in ck_dict.items())
    has_login = bool(ck_dict.get("sessionid"))
    return header, has_login, ck_dict


def _ig_headers(cookie, ck_dict, referer=IG_WEB):
    hdrs = {
        "User-Agent": config.UA,
        "Referer": referer or f"{IG_WEB}/",
        "Origin": IG_WEB,
        "Accept": "*/*",
        "x-ig-app-id": IG_APP_ID,
        "x-requested-with": "XMLHttpRequest",
    }
    if cookie:
        hdrs["Cookie"] = cookie
    csrf = ck_dict.get("csrftoken") or ""
    if csrf:
        hdrs["x-csrftoken"] = csrf
    return hdrs


def _ig_get(url, cookie, ck_dict, referer=IG_WEB, timeout=18):
    resp = cffi_requests.get(
        url,
        headers=_ig_headers(cookie, ck_dict, referer=referer),
        impersonate="chrome124",
        timeout=timeout,
    )
    if resp.status_code in (401, 403):
        raise RuntimeError(f"HTTP {resp.status_code}（Instagram 登录态已失效或需要验证）")
    if resp.status_code == 429:
        raise RuntimeError("Instagram 请求过于频繁，请稍后再试")
    if resp.status_code >= 400:
        raise RuntimeError(f"HTTP {resp.status_code}")
    return resp.json()


def _ig_post(url, cookie, ck_dict, data=None, referer=IG_WEB, timeout=18):
    resp = cffi_requests.post(
        url,
        headers=_ig_headers(cookie, ck_dict, referer=referer),
        data=data or {},
        impersonate="chrome124",
        timeout=timeout,
    )
    if resp.status_code in (401, 403):
        raise RuntimeError(f"HTTP {resp.status_code}（Instagram 登录态已失效或需要验证）")
    if resp.status_code == 429:
        raise RuntimeError("Instagram 请求过于频繁，请稍后再试")
    if resp.status_code >= 400:
        raise RuntimeError(f"HTTP {resp.status_code}")
    return resp.json()


def _extract_ig_url(text):
    for m in URL_RE.finditer(text or ""):
        u = m.group(0).rstrip(".,;:!?)】」》\"'")
        if IG_HOST_RE.search(u):
            return u
    return ""


def parse_ig_target(text):
    """识别文本中的 Instagram 主页或单篇作品链接。"""
    raw = (text or "").strip()
    if not raw:
        return None

    m_internal = re.fullmatch(r"ig_([A-Za-z0-9._]+)", raw)
    if m_internal:
        uname = m_internal.group(1)
        return {
            "platform": "instagram",
            "kind": "user",
            "id": uname,
            "username": uname,
            "url": f"{IG_WEB}/{uname}/",
        }

    url = _extract_ig_url(raw)
    if not url:
        return None

    m_work = IG_WORK_RE.search(url)
    if m_work:
        code = m_work.group(1)
        return {
            "platform": "instagram",
            "kind": "work",
            "id": code,
            "url": f"{IG_WEB}/p/{code}/",
        }

    m_user = IG_USER_RE.search(url)
    if m_user:
        uname = m_user.group(1)
        if uname.lower() not in _RESERVED_PATHS:
            return {
                "platform": "instagram",
                "kind": "user",
                "id": uname,
                "username": uname,
                "url": f"{IG_WEB}/{uname}/",
            }
    return None


def _pick_best_image(obj):
    candidates = ((obj or {}).get("image_versions2") or {}).get("candidates") or []
    if not candidates:
        return ""
    best = max(candidates, key=lambda c: int(c.get("width") or 0) * int(c.get("height") or 0))
    return str(best.get("url") or "").strip()


def _pick_best_video(obj):
    versions = (obj or {}).get("video_versions") or []
    if not versions:
        return ""
    best = max(versions, key=lambda v: int(v.get("width") or 0) * int(v.get("height") or 0))
    return str(best.get("url") or "").strip()


def normalize_ig_item(raw, fallback_user=None):
    """把 Instagram v1 media 对象归一化为统一作品字典。"""
    if not isinstance(raw, dict):
        return None
    code = str(raw.get("code") or "").strip()
    pk = str(raw.get("pk") or raw.get("id") or "").split("_")[0].strip()
    item_id = code or pk
    if not item_id:
        return None

    user = raw.get("user") if isinstance(raw.get("user"), dict) else {}
    fb = fallback_user or {}
    username = str(user.get("username") or fb.get("username") or "").strip()
    uid = str(user.get("pk") or user.get("id") or fb.get("uid") or "").strip()
    nickname = str(user.get("full_name") or username or fb.get("nickname") or "").strip() or "Instagram用户"
    avatar = str(user.get("profile_pic_url") or fb.get("avatar") or "").strip()

    media_type = int(raw.get("media_type") or 1)
    downloads = []
    cover = _pick_best_image(raw)

    if media_type == 8:
        slides = raw.get("carousel_media") or []
        for sl in slides:
            if not isinstance(sl, dict):
                continue
            vurl = _pick_best_video(sl)
            iurl = _pick_best_image(sl)
            if not cover and iurl:
                cover = iurl
            if vurl:
                downloads.append(vurl)
            elif iurl:
                downloads.append(iurl)
        ptype = "图集"
    elif media_type == 2:
        vurl = _pick_best_video(raw)
        if vurl:
            downloads.append(vurl)
        elif cover:
            downloads.append(cover)
        ptype = "视频"
    else:
        if cover:
            downloads.append(cover)
        ptype = "图集"

    if not downloads:
        return None

    ts = int(raw.get("taken_at") or 0)
    create_time = datetime.fromtimestamp(ts).strftime("%Y-%m-%d %H_%M_%S") if ts else ""
    cap = raw.get("caption") if isinstance(raw.get("caption"), dict) else {}
    desc = re.sub(r"\s+", " ", str(cap.get("text") or "").strip())[:120]

    sec_uid = f"ig_{username or uid}"
    user_url = f"{IG_WEB}/{username}/" if username else ""
    note_url = f"{IG_WEB}/p/{code}/" if code else user_url

    return {
        "platform": "instagram",
        "id": item_id,
        "pk": pk,
        "code": code,
        "type": ptype,
        "desc": desc,
        "create_time": create_time,
        "create_timestamp": ts,
        "nickname": nickname,
        "username": username,
        "uid": uid or username,
        "sec_uid": sec_uid,
        "avatar": avatar,
        "cover": cover,
        "url": user_url,
        "note_url": note_url,
        "likes": int(raw.get("like_count") or 0),
        "downloads": downloads,
        "count": len(downloads),
    }


def _build_ig_uinfo(user, fallback_uname=""):
    real_uname = str(user.get("username") or fallback_uname).strip()
    pk = str(user.get("pk") or user.get("id") or "").strip()
    nickname = str(user.get("full_name") or real_uname).strip() or real_uname
    hd_info = user.get("hd_profile_pic_url_info") if isinstance(user.get("hd_profile_pic_url_info"), dict) else {}
    avatar = str(hd_info.get("url") or user.get("profile_pic_url_hd") or user.get("profile_pic_url") or "").strip()
    edge_follow = user.get("edge_followed_by") if isinstance(user.get("edge_followed_by"), dict) else {}
    fans = int(user.get("follower_count") or edge_follow.get("count") or 0)
    fs = user.get("friendship_status") if isinstance(user.get("friendship_status"), dict) else {}
    return {
        "uid": pk,
        "username": real_uname,
        "nickname": nickname,
        "avatar": avatar,
        "fans": fans,
        "followed": bool(fs.get("following") or user.get("followed_by_viewer")),
        "is_private": bool(user.get("is_private")),
        "url": f"{IG_WEB}/{real_uname}/" if real_uname else "",
    }


def _fetch_ig_profile_page(username, cookie, ck_dict):
    """请求 Instagram 主页 HTML，提取 Relay 令牌、博主信息与首屏作品分页数据。"""
    uname = str(username or "").strip().lstrip("@")
    if uname.startswith("ig_"):
        uname = uname[3:]
    if not uname:
        raise RuntimeError("缺少 Instagram 用户名")

    resp = cffi_requests.get(
        f"{IG_WEB}/{urllib.parse.quote(uname)}/",
        headers={
            "User-Agent": config.UA,
            "Cookie": cookie,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        },
        impersonate="chrome124",
        timeout=20,
    )
    if resp.status_code == 404:
        raise RuntimeError("未找到该 Instagram 博主（账号不存在或已改名）")
    if resp.status_code in (401, 403):
        raise RuntimeError(f"HTTP {resp.status_code}（Instagram 登录态已失效或需要验证）")
    if resp.status_code == 429:
        raise RuntimeError("Instagram 请求过于频繁，请稍后再试")
    if resp.status_code >= 400:
        raise RuntimeError(f"HTTP {resp.status_code}")

    html = resp.text or ""
    m_lsd = re.search(r'"LSD",\[\],\{"token":"([^"]+)"\}', html)
    m_dtsg = re.search(r'"DTSGInitialData",\[\],\{"token":"([^"]+)"\}', html)
    lsd = m_lsd.group(1) if m_lsd else ""
    fb_dtsg = m_dtsg.group(1) if m_dtsg else ""

    posts_doc_id = ""
    relay_vars = {}
    first_page_conn = None
    profile_user = None
    uname_lower = uname.lower()

    def _walk(obj):
        nonlocal posts_doc_id, relay_vars, first_page_conn, profile_user
        if isinstance(obj, dict):
            pre_id = str(obj.get("preloaderID") or "")
            if "PolarisProfilePostsQuery" in pre_id and obj.get("queryID"):
                posts_doc_id = str(obj["queryID"])
                vrs = obj.get("variables")
                if isinstance(vrs, dict):
                    relay_vars = {k: v for k, v in vrs.items() if k.startswith("__relay_internal__")}
            conn = obj.get("xdt_api__v1__feed__user_timeline_graphql_connection")
            if isinstance(conn, dict) and isinstance(conn.get("edges"), list):
                first_page_conn = conn
            u = obj.get("user")
            if isinstance(u, dict) and str(u.get("username") or "").lower() == uname_lower:
                if "follower_count" in u or "full_name" in u or "pk" in u or "id" in u:
                    if profile_user is None or ("follower_count" in u and "follower_count" not in profile_user):
                        profile_user = u
            for v in obj.values():
                _walk(v)
        elif isinstance(obj, list):
            for v in obj:
                _walk(v)

    for block in re.findall(r'<script[^>]*type="application/json"[^>]*>(.*?)</script>', html, re.S):
        if (
            "PolarisProfile" in block
            or "xdt_api__v1__feed__user_timeline_graphql_connection" in block
            or "follower_count" in block
        ):
            try:
                _walk(json.loads(block))
            except Exception:
                continue

    if not profile_user and isinstance(first_page_conn, dict):
        for edge in first_page_conn.get("edges") or []:
            node = edge.get("node") if isinstance(edge, dict) else None
            if isinstance(node, dict) and isinstance(node.get("user"), dict):
                profile_user = node["user"]
                break

    if not profile_user or not (profile_user.get("pk") or profile_user.get("id")):
        raise RuntimeError("未找到该 Instagram 博主（可能需要更新 Cookie）")

    uinfo = _build_ig_uinfo(profile_user, fallback_uname=uname)
    with _IG_GQL_LOCK:
        if lsd:
            _IG_GQL_CACHE["lsd"] = lsd
        if fb_dtsg:
            _IG_GQL_CACHE["fb_dtsg"] = fb_dtsg
        if posts_doc_id:
            _IG_GQL_CACHE["posts_doc_id"] = posts_doc_id
        if relay_vars:
            _IG_GQL_CACHE["relay_vars"] = relay_vars
        if lsd or posts_doc_id:
            _IG_GQL_CACHE["ts"] = time.time()
        _IG_USER_CACHE[uinfo["username"].lower()] = {"ts": time.time(), "uinfo": dict(uinfo)}
        _IG_USER_CACHE[uname_lower] = {"ts": time.time(), "uinfo": dict(uinfo)}

    return uinfo, first_page_conn


def _extract_ig_conn_page(conn, cur_cursor=""):
    if not isinstance(conn, dict):
        return [], "", False
    nodes = []
    for edge in conn.get("edges") or []:
        if isinstance(edge, dict) and isinstance(edge.get("node"), dict):
            nodes.append(edge["node"])
    pi = conn.get("page_info") if isinstance(conn.get("page_info"), dict) else {}
    end_cursor = str(pi.get("end_cursor") or "").strip()
    has_more = bool(pi.get("has_next_page") and end_cursor and end_cursor != str(cur_cursor or ""))
    return nodes, end_cursor, has_more


def _fetch_ig_profile_posts_gql(username, cursor, cookie, ck_dict):
    """通过 Instagram GraphQL Relay 接口分页获取博主作品。"""
    uname = str(username or "").strip().lstrip("@")
    for attempt in range(2):
        with _IG_GQL_LOCK:
            ts = _IG_GQL_CACHE.get("ts") or 0.0
            lsd = _IG_GQL_CACHE.get("lsd") or ""
            fb_dtsg = _IG_GQL_CACHE.get("fb_dtsg") or ""
            doc_id = _IG_GQL_CACHE.get("posts_doc_id") or "29911767465181002"
            relay_vars = dict(_IG_GQL_CACHE.get("relay_vars") or _IG_RELAY_PV_VARS)

        if attempt > 0 or not lsd or not doc_id or (time.time() - ts > 1800):
            _, _ = _fetch_ig_profile_page(uname, cookie, ck_dict)
            with _IG_GQL_LOCK:
                lsd = _IG_GQL_CACHE.get("lsd") or ""
                fb_dtsg = _IG_GQL_CACHE.get("fb_dtsg") or ""
                doc_id = _IG_GQL_CACHE.get("posts_doc_id") or "29911767465181002"
                relay_vars = dict(_IG_GQL_CACHE.get("relay_vars") or _IG_RELAY_PV_VARS)

        variables = {
            "data": {
                "count": 12,
                "include_reel_media_seen_timestamp": True,
                "include_relationship_info": True,
                "latest_besties_reel_media": True,
                "latest_reel_media": True,
            },
            "username": uname,
            "after": str(cursor) if cursor else None,
            "before": None,
            "first": 12,
            "last": None,
        }
        for k, v in _IG_RELAY_PV_VARS.items():
            variables[k] = relay_vars.get(k, v)

        hdrs = _ig_headers(cookie, ck_dict, referer=f"{IG_WEB}/{uname}/")
        if lsd:
            hdrs["x-fb-lsd"] = lsd
        hdrs["x-asbd-id"] = "129477"
        hdrs["x-fb-friendly-name"] = "PolarisProfilePostsQuery"
        hdrs["Content-Type"] = "application/x-www-form-urlencoded"

        payload = {
            "fb_dtsg": fb_dtsg,
            "lsd": lsd,
            "fb_api_caller_class": "RelayModern",
            "fb_api_req_friendly_name": "PolarisProfilePostsQuery",
            "variables": json.dumps(variables, separators=(",", ":")),
            "doc_id": doc_id,
        }
        resp = cffi_requests.post(
            f"{IG_WEB}/graphql/query",
            headers=hdrs,
            data=payload,
            impersonate="chrome124",
            timeout=20,
        )
        if resp.status_code in (401, 403):
            raise RuntimeError(f"HTTP {resp.status_code}（Instagram 登录态已失效或需要验证）")
        if resp.status_code == 429:
            raise RuntimeError("Instagram 请求过于频繁，请稍后再试")
        if resp.status_code >= 400:
            if attempt == 0:
                continue
            raise RuntimeError(f"HTTP {resp.status_code}")
        try:
            data = resp.json()
        except Exception:
            if attempt == 0:
                continue
            raise RuntimeError("Instagram 返回了非 JSON 数据（可能需要更新 Cookie）")
        conn = ((data or {}).get("data") or {}).get("xdt_api__v1__feed__user_timeline_graphql_connection") or {}
        if not isinstance(conn, dict) or not conn:
            if attempt == 0:
                continue
            return [], "", False
        return _extract_ig_conn_page(conn, cur_cursor=cursor)
    return [], "", False


def fetch_ig_user_info(username="", uid=""):
    """获取 Instagram 博主基础资料（含数字 user_id、nickname、avatar）。"""
    cookie, has_login, ck_dict = _get_ig_cookie()
    if not cookie or not has_login:
        raise RuntimeError("请先在右上角「设置 → Instagram Cookie」中填入 instagram.com 登录 Cookie（需含 sessionid）")

    uname = str(username or "").strip().lstrip("@")
    if uname and not uname.isdigit():
        uinfo, _ = _fetch_ig_profile_page(uname, cookie, ck_dict)
        return uinfo
    if uid or uname.isdigit():
        target_id = str(uid or uname).strip()
        url = f"{IG_WEB}/api/v1/users/{urllib.parse.quote(target_id)}/info/"
        resp = _ig_get(url, cookie, ck_dict)
        user = (resp or {}).get("user") or {}
        if not str(user.get("id") or user.get("pk") or "").strip():
            raise RuntimeError("未找到该 Instagram 博主（可能需要更新 Cookie）")
        return _build_ig_uinfo(user)
    raise RuntimeError("缺少 Instagram 用户名")


def fetch_ig_user_preview(identifier, cursor=""):
    """分页拉取 Instagram 博主主页作品供发现页预览。"""
    ident = str(identifier or "").strip().lstrip("@")
    if ident.startswith("ig_"):
        ident = ident[3:]
    if not ident:
        return {"ok": False, "message": "缺少 Instagram 用户名", "items": []}

    cookie, has_login, ck_dict = _get_ig_cookie()
    if not cookie or not has_login:
        return {
            "ok": False,
            "need_cookie": True,
            "message": "请先在右上角「设置 → Instagram Cookie」中填入 instagram.com 登录 Cookie（需含 sessionid）",
            "items": [],
        }

    cur = str(cursor or "").strip()
    uinfo = None
    first_conn = None

    if not cur:
        try:
            uinfo, first_conn = _fetch_ig_profile_page(ident, cookie, ck_dict)
        except Exception as exc:
            return {"ok": False, "message": str(exc), "items": []}
        raw_nodes, next_cursor, has_more = _extract_ig_conn_page(first_conn, cur_cursor="")
        if not raw_nodes and not uinfo.get("is_private"):
            try:
                raw_nodes, next_cursor, has_more = _fetch_ig_profile_posts_gql(uinfo["username"], "", cookie, ck_dict)
            except Exception as exc:
                return {"ok": False, "message": f"获取 Instagram 作品失败：{exc}", "items": []}
    else:
        with _IG_GQL_LOCK:
            cached_u = _IG_USER_CACHE.get(ident.lower())
            if cached_u and (time.time() - cached_u["ts"] < 600):
                uinfo = dict(cached_u["uinfo"])
        if not uinfo:
            try:
                uinfo, _ = _fetch_ig_profile_page(ident, cookie, ck_dict)
            except Exception as exc:
                return {"ok": False, "message": str(exc), "items": []}
        try:
            raw_nodes, next_cursor, has_more = _fetch_ig_profile_posts_gql(uinfo["username"], cur, cookie, ck_dict)
        except Exception as exc:
            return {"ok": False, "message": f"获取 Instagram 作品失败：{exc}", "items": []}

    uid = uinfo["uid"]
    uname = uinfo["username"]
    out = []
    for raw in raw_nodes:
        it = normalize_ig_item(raw, fallback_user=uinfo)
        if not it:
            continue
        out.append({
            "platform": "instagram",
            "id": it["id"],
            "type": it["type"],
            "title": it["desc"],
            "cover": it["cover"],
            "liked_count": str(it["likes"]),
            "user_id": uname,
            "nickname": it["nickname"],
            "avatar": it["avatar"] or uinfo["avatar"],
            "user_url": uinfo["url"],
            "note_url": it["note_url"],
            "downloads": it["downloads"],
            "create_time": it["create_time"],
            "create_timestamp": it["create_timestamp"],
            "sec_uid": f"ig_{uname}",
            "uid": uid,
            "desc": it["desc"],
        })

    empty_msg = "该博主为私密账号，需关注后查看" if (uinfo.get("is_private") and not out) else "该博主暂无公开作品"
    return {
        "ok": True,
        "items": out,
        "cursor": next_cursor,
        "has_more": has_more,
        "nickname": uinfo["nickname"],
        "avatar": uinfo["avatar"],
        "followed": uinfo["followed"],
        "user_id": uname,
        "uid": uid,
        "user_url": uinfo["url"],
        "message": "" if out else empty_msg,
    }


def run_ig_work_job(job, target):
    """解析单个 Instagram 作品/Reel 链接。"""
    job["phase"] = "正在解析 Instagram 作品…"
    cookie, has_login, ck_dict = _get_ig_cookie()
    if not cookie or not has_login:
        job.update(
            running=False, status="error",
            message="请先在右上角「设置 → Instagram Cookie」中填入 instagram.com 登录 Cookie（需含 sessionid）",
            phase="", done_at=time.time(),
        )
        return job

    code = str(target.get("id") or "").strip()
    mid = shortcode_to_media_id(code)
    if not mid:
        job.update(running=False, status="error", message="无法识别 Instagram 作品短链", phase="", done_at=time.time())
        return job

    try:
        resp = _ig_get(f"{IG_WEB}/api/v1/media/{mid}/info/", cookie, ck_dict, referer=target.get("url") or IG_WEB)
    except Exception as exc:
        job.update(running=False, status="error", message=f"解析 Instagram 作品失败：{exc}", phase="", done_at=time.time())
        return job

    raw_items = (resp or {}).get("items") or []
    items = []
    for raw in raw_items:
        it = normalize_ig_item(raw)
        if it:
            items.append(it)
    if not items:
        job.update(running=False, status="error", message="未提取到可下载的图片或视频", phase="", done_at=time.time())
        return job

    try:
        douk_api.remember_creator(items, tab="post", full=False)
    except Exception:
        pass
    state.remember_parse(job["id"], items)
    job.update(
        running=False, status="done", count=len(items),
        nickname=items[0]["nickname"], phase="", done_at=time.time(),
    )
    return job


def run_ig_account_job(job, target, tab="post", recent_days=0):
    """分页拉取 Instagram 博主全部（或最近 N 天）作品。"""
    uname = str(target.get("username") or target.get("id") or "").strip()
    job["phase"] = "正在获取 Instagram 博主信息…"
    cookie, has_login, ck_dict = _get_ig_cookie()
    if not cookie or not has_login:
        job.update(
            running=False, status="error",
            message="请先在右上角「设置 → Instagram Cookie」中填入 instagram.com 登录 Cookie（需含 sessionid）",
            phase="", done_at=time.time(),
        )
        return job

    try:
        uinfo, first_conn = _fetch_ig_profile_page(uname, cookie, ck_dict)
    except Exception as exc:
        job.update(running=False, status="error", message=str(exc), phase="", done_at=time.time())
        return job

    real_uname = uinfo["username"]
    nickname = uinfo["nickname"]
    sec_uid = f"ig_{real_uname}"
    job["nickname"] = nickname

    cached, cache_complete = douk_api.load_account_cache(sec_uid, tab)
    items = list(cached or [])
    known = {x["id"]: x for x in items if x.get("id")}
    if items:
        job["count"] = len(items)

    cutoff_ts = 0
    if recent_days:
        from datetime import timedelta
        cutoff_ts = int((datetime.now() - timedelta(days=max(1, min(int(recent_days), 365)))).timestamp())

    cursor = ""
    page = 0
    stall = 0
    total_fresh = 0
    reached_end = False
    reason = ""

    while not job.get("cancelled") and page < 150:
        page += 1
        job["pages"] = page
        job["phase"] = f"第 {page} 页：正在拉取 Instagram 主页作品…"
        if page == 1 and first_conn:
            raw_list, next_cursor, has_next = _extract_ig_conn_page(first_conn, cur_cursor="")
            if not raw_list and not uinfo.get("is_private"):
                try:
                    raw_list, next_cursor, has_next = _fetch_ig_profile_posts_gql(real_uname, "", cookie, ck_dict)
                except Exception as exc:
                    reason = f"{exc}（已保留 {len(items)} 条缓存）" if items else str(exc)
                    break
        else:
            try:
                raw_list, next_cursor, has_next = _fetch_ig_profile_posts_gql(real_uname, cursor, cookie, ck_dict)
            except Exception as exc:
                reason = f"{exc}（已保留 {len(items)} 条缓存）" if items else str(exc)
                break

        if not raw_list:
            reached_end = True
            reason = "已拉到最后一页" if items else ("该博主为私密账号，需关注后查看" if uinfo.get("is_private") else "该博主暂无公开作品")
            break

        fresh = 0
        min_ts = 0
        for raw in raw_list:
            it = normalize_ig_item(raw, fallback_user=uinfo)
            if it and it.get("id"):
                if it["id"] not in known:
                    fresh += 1
                known[it["id"]] = it
                ts = it.get("create_timestamp") or 0
                if ts > 0 and (min_ts == 0 or ts < min_ts):
                    min_ts = ts

        items = list(known.values())
        total_fresh += fresh
        job["count"] = len(items)
        job["note"] = f"第 {page} 页累计 {len(items)} 条 Instagram 作品"

        if cutoff_ts and min_ts and min_ts < cutoff_ts:
            reached_end = True
            reason = f"最近 {recent_days} 天共取回 {sum(1 for x in items if (x.get('create_timestamp') or 0) >= cutoff_ts)} 条作品"
            break

        if cached and cache_complete and fresh == 0:
            stall += 1
            if stall >= 2:
                reached_end = True
                reason = "已是最新" if not total_fresh else f"新增 {total_fresh} 条作品"
                break
        else:
            stall = 0

        if not has_next or not next_cursor or next_cursor == cursor:
            reached_end = True
            reason = "已拉到最后一页"
            break
        cursor = next_cursor
        time.sleep(0.35)

    if job.get("cancelled"):
        reason = "已停止解析"

    items.sort(key=lambda x: x.get("create_timestamp") or 0, reverse=True)
    out = [x for x in items if (x.get("create_timestamp") or 0) >= cutoff_ts] if cutoff_ts else items
    complete = cache_complete if recent_days else (reached_end and not job.get("cancelled"))
    if items:
        douk_api.save_account_cache(sec_uid, tab, nickname, items, complete=complete)
        try:
            douk_api.remember_creator(items, tab=tab, full=complete)
        except Exception:
            pass
    state.remember_parse(job["id"], out)
    job.update(
        running=False,
        status="done" if out else "error",
        count=len(out),
        nickname=nickname,
        reason=reason,
        message="" if out else (reason or "未获取到作品"),
        phase="", note="", waiting=0, done_at=time.time(),
    )
    return job


def _parse_ig_social_fans(ctx):
    m = re.search(r"([\d,.]+)\s*([KkMmWw万亿]?)\s*(?:followers|位粉丝|粉丝)", str(ctx or ""))
    if not m:
        return 0
    num_s = m.group(1).replace(",", "")
    unit = m.group(2).lower()
    mult = {"k": 1000, "m": 1000000, "w": 10000, "万": 10000, "亿": 100000000}.get(unit, 1)
    try:
        return max(0, int(float(num_s) * mult))
    except ValueError:
        return 0


def search_ig_users(keyword):
    """按关键词搜索 Instagram 博主账号。"""
    kw = (keyword or "").strip()
    if not kw:
        return {"ok": False, "message": "请输入搜索关键词", "items": []}
    cookie, has_login, ck_dict = _get_ig_cookie()
    if not cookie or not has_login:
        return {
            "ok": False,
            "need_cookie": True,
            "message": "请先在右上角「设置 → Instagram Cookie」中填入 instagram.com 登录 Cookie（需含 sessionid）",
            "items": [],
        }
    url = f"{IG_WEB}/api/v1/fbsearch/topsearch_flat/?query={urllib.parse.quote(kw)}&context=blended"
    hdrs = _ig_headers(cookie, ck_dict, referer=f"{IG_WEB}/")
    hdrs["User-Agent"] = (
        "Instagram 317.0.0.34.109 Android "
        "(33/13; 420dpi; 1080x2400; samsung; SM-S918B; dm3q; qcom; en_US; 562483948)"
    )
    items = []
    seen = set()
    last_exc = None
    try:
        r = cffi_requests.get(url, headers=hdrs, impersonate="chrome124", timeout=15)
        if r.status_code in (401, 403):
            raise RuntimeError(f"HTTP {r.status_code}（Instagram 登录态已失效或需要验证）")
        if r.status_code == 429:
            raise RuntimeError("Instagram 请求过于频繁，请稍后再试")
        if r.status_code >= 400:
            raise RuntimeError(f"HTTP {r.status_code}")
        resp = r.json()
        for row in (resp or {}).get("list") or []:
            u = row.get("user") if isinstance(row, dict) else None
            if not isinstance(u, dict):
                continue
            uname = str(u.get("username") or "").strip()
            pk = str(u.get("pk") or u.get("id") or "").strip()
            uid_key = uname or pk
            if not uid_key or uid_key in seen:
                continue
            seen.add(uid_key)
            fs = u.get("friendship_status") if isinstance(u.get("friendship_status"), dict) else {}
            ctx = str(u.get("search_social_context") or u.get("social_context") or "").strip()
            desc_parts = [f"@{uname}" if uname else ""]
            if u.get("is_verified"):
                desc_parts.append("已认证")
            if ctx:
                desc_parts.append(ctx)
            fans = int(u.get("follower_count") or 0) or _parse_ig_social_fans(ctx)
            items.append({
                "platform": "instagram",
                "id": uid_key,
                "uid": pk,
                "nickname": str(u.get("full_name") or uname).strip(),
                "avatar": str(u.get("profile_pic_url") or "").strip(),
                "desc": " · ".join(p for p in desc_parts if p),
                "fans": fans,
                "followed": bool(fs.get("following")),
                "user_url": f"{IG_WEB}/{uname}/" if uname else "",
            })
    except Exception as exc:
        last_exc = exc

    if not items and re.fullmatch(r"@?[A-Za-z0-9._]{2,30}", kw):
        handle = kw.lstrip("@")
        try:
            uinfo = fetch_ig_user_info(username=handle)
            items.append({
                "platform": "instagram",
                "id": uinfo["username"],
                "uid": uinfo["uid"],
                "nickname": uinfo["nickname"],
                "avatar": uinfo["avatar"],
                "desc": f"@{uinfo['username']}",
                "fans": int(uinfo.get("fans") or 0),
                "followed": bool(uinfo.get("followed")),
                "user_url": uinfo["url"],
            })
        except Exception:
            pass

    if not items and last_exc is not None:
        return {"ok": False, "message": f"搜索 Instagram 博主失败：{last_exc}", "items": []}
    return {"ok": True, "items": items, "has_more": False}


def fetch_ig_followings(cursor=""):
    """获取当前登录 Instagram 账号关注的博主列表。"""
    cookie, has_login, ck_dict = _get_ig_cookie()
    if not cookie or not has_login:
        return {
            "ok": False,
            "need_cookie": True,
            "message": "请先在右上角「设置 → Instagram Cookie」中填入 instagram.com 登录 Cookie（需含 sessionid）",
            "items": [],
        }
    self_uid = str(ck_dict.get("ds_user_id") or "").strip()
    if not self_uid:
        return {
            "ok": False,
            "need_cookie": True,
            "message": "Instagram Cookie 缺少 ds_user_id，请重新从已登录浏览器复制完整 Cookie",
            "items": [],
        }
    params = {"count": "24"}
    if cursor:
        params["max_id"] = str(cursor)
    url = f"{IG_WEB}/api/v1/friendships/{urllib.parse.quote(self_uid)}/following/?{urllib.parse.urlencode(params)}"
    try:
        resp = _ig_get(url, cookie, ck_dict)
    except Exception as exc:
        return {"ok": False, "message": f"获取 Instagram 关注失败：{exc}", "items": []}

    items = []
    for u in (resp or {}).get("users") or []:
        if not isinstance(u, dict):
            continue
        uname = str(u.get("username") or "").strip()
        pk = str(u.get("pk") or u.get("id") or "").strip()
        if not uname and not pk:
            continue
        items.append({
            "platform": "instagram",
            "id": uname or pk,
            "uid": pk,
            "nickname": str(u.get("full_name") or uname).strip(),
            "avatar": str(u.get("profile_pic_url") or "").strip(),
            "desc": f"@{uname}",
            "fans": 0,
            "followed": True,
            "user_url": f"{IG_WEB}/{uname}/" if uname else "",
        })
    next_max = str((resp or {}).get("next_max_id") or "").strip()
    return {
        "ok": True,
        "items": items,
        "cursor": next_max,
        "has_more": bool(next_max and next_max != str(cursor or "")),
    }


def follow_ig_user(identifier, follow=True):
    """关注或取消关注 Instagram 博主。"""
    ident = str(identifier or "").strip()
    if ident.startswith("ig_"):
        ident = ident[3:]
    if not ident:
        return {"ok": False, "message": "缺少 Instagram 用户标识"}
    cookie, has_login, ck_dict = _get_ig_cookie()
    if not cookie or not has_login:
        return {
            "ok": False,
            "need_cookie": True,
            "message": "请先在右上角「设置 → Instagram Cookie」中填入 instagram.com 登录 Cookie（需含 sessionid）",
        }
    uid = ident
    if not ident.isdigit():
        try:
            uid = fetch_ig_user_info(username=ident)["uid"]
        except Exception as exc:
            return {"ok": False, "message": str(exc)}
    action = "create" if follow else "destroy"
    url = f"{IG_WEB}/api/v1/friendships/{action}/{urllib.parse.quote(uid)}/"
    try:
        resp = _ig_post(url, cookie, ck_dict, data={"user_id": uid})
    except Exception as exc:
        return {"ok": False, "message": f"{'关注' if follow else '取消关注'}失败：{exc}"}
    if isinstance(resp, dict) and resp.get("status") == "fail":
        return {"ok": False, "message": resp.get("message") or "操作失败"}
    return {"ok": True, "followed": bool(follow)}


IG_DISCOVER_CATEGORIES = {
    "explore": ("explore", "推荐"),
    "following": ("following", "关注动态"),
    "fashion": ("ootd", "穿搭"),
    "beauty": ("koreanfashion", "颜值"),
    "photo": ("portraitphotography", "摄影"),
    "star": ("kpop", "明星"),
    "fitness": ("pilates", "健身"),
    "reels": ("reels", "Reels"),
}


def _collect_ig_explore_medias(resp):
    raw_medias = []
    for sec in (resp or {}).get("sectional_items") or []:
        if not isinstance(sec, dict):
            continue
        lc = sec.get("layout_content") if isinstance(sec.get("layout_content"), dict) else {}
        for m in lc.get("medias") or []:
            if isinstance(m, dict) and isinstance(m.get("media"), dict):
                raw_medias.append(m["media"])
        for m in lc.get("fill_items") or []:
            if isinstance(m, dict) and isinstance(m.get("media"), dict):
                raw_medias.append(m["media"])
        two = lc.get("two_by_two_item")
        if isinstance(two, dict):
            ch = two.get("channel") if isinstance(two.get("channel"), dict) else {}
            if isinstance(ch.get("media"), dict):
                raw_medias.append(ch["media"])
        one = lc.get("one_by_two_item")
        if isinstance(one, dict):
            clips = one.get("clips") if isinstance(one.get("clips"), dict) else {}
            for it in clips.get("items") or []:
                if isinstance(it, dict) and isinstance(it.get("media"), dict):
                    raw_medias.append(it["media"])
    return raw_medias


def _ig_discover_card(it):
    uname = it.get("username") or it.get("uid") or ""
    return {
        "platform": "instagram",
        "id": it["id"],
        "type": it["type"],
        "title": it["desc"],
        "cover": it["cover"],
        "liked_count": str(it["likes"]),
        "user_id": uname,
        "nickname": it["nickname"],
        "avatar": it["avatar"],
        "user_url": it["url"],
        "note_url": it["note_url"],
        "downloads": it["downloads"],
        "create_time": it["create_time"],
        "create_timestamp": it["create_timestamp"],
        "sec_uid": it["sec_uid"],
        "uid": it["uid"],
        "desc": it["desc"],
    }


def fetch_ig_discover_feed(category="explore", cursor=""):
    """获取 Instagram 发现流（推荐探索、关注动态、标签频道或 Reels）。"""
    cookie, has_login, ck_dict = _get_ig_cookie()
    if not cookie or not has_login:
        return {
            "ok": False,
            "need_cookie": True,
            "message": "请先在右上角「设置 → Instagram Cookie」中填入 instagram.com 登录 Cookie（需含 sessionid）",
            "items": [],
        }

    cat = (category or "explore").strip().lower()
    if cat not in IG_DISCOVER_CATEGORIES:
        cat = "explore"
    cur = str(cursor or "").strip()

    raw_medias = []
    next_cursor = ""
    has_more = False

    try:
        if cat == "explore":
            params = {
                "is_prefetch": "false",
                "omit_cover_media": "false",
                "use_sectional_payload": "true",
                "cluster_id": "explore_all:0",
            }
            if cur:
                params["max_id"] = cur
            url = f"{IG_WEB}/api/v1/discover/topical_explore/?{urllib.parse.urlencode(params)}"
            resp = _ig_get(url, cookie, ck_dict, referer=f"{IG_WEB}/explore/")
            raw_medias = _collect_ig_explore_medias(resp)
            next_cursor = str((resp or {}).get("next_max_id") or "").strip()
            has_more = bool((resp or {}).get("more_available") and next_cursor and next_cursor != cur)
        elif cat == "following":
            data = {"reason": "pagination" if cur else "cold_start_fetch"}
            if cur:
                data["max_id"] = cur
            resp = _ig_post(f"{IG_WEB}/api/v1/feed/timeline/", cookie, ck_dict, data=data, referer=f"{IG_WEB}/")
            for fi in (resp or {}).get("feed_items") or []:
                if not isinstance(fi, dict):
                    continue
                m = fi.get("media_or_ad")
                if not isinstance(m, dict) or m.get("ad_id") or m.get("injected"):
                    continue
                raw_medias.append(m)
            next_cursor = str((resp or {}).get("next_max_id") or "").strip()
            has_more = bool((resp or {}).get("more_available", True) and next_cursor and next_cursor != cur)
        elif cat == "reels":
            data = {}
            if cur:
                data["max_id"] = cur
            resp = _ig_post(f"{IG_WEB}/api/v1/clips/discover/", cookie, ck_dict, data=data, referer=f"{IG_WEB}/reels/")
            for it in (resp or {}).get("items") or []:
                if isinstance(it, dict) and isinstance(it.get("media"), dict):
                    raw_medias.append(it["media"])
            pinfo = (resp or {}).get("paging_info") if isinstance((resp or {}).get("paging_info"), dict) else {}
            next_cursor = str(pinfo.get("max_id") or "").strip()
            has_more = bool(pinfo.get("more_available") and next_cursor and next_cursor != cur)
        else:
            tag = IG_DISCOVER_CATEGORIES[cat][0]
            data = {"tab": "top", "include_persistent": "0"}
            if cur:
                data["max_id"] = cur
            resp = _ig_post(
                f"{IG_WEB}/api/v1/tags/{urllib.parse.quote(tag)}/sections/",
                cookie, ck_dict, data=data, referer=f"{IG_WEB}/explore/tags/{tag}/",
            )
            for sec in (resp or {}).get("sections") or []:
                if not isinstance(sec, dict):
                    continue
                lc = sec.get("layout_content") if isinstance(sec.get("layout_content"), dict) else {}
                for m in lc.get("medias") or []:
                    if isinstance(m, dict) and isinstance(m.get("media"), dict):
                        raw_medias.append(m["media"])
            next_cursor = str((resp or {}).get("next_max_id") or "").strip()
            has_more = bool((resp or {}).get("more_available") and next_cursor and next_cursor != cur)
    except Exception as exc:
        return {"ok": False, "message": f"获取 Instagram 发现失败：{exc}", "items": []}

    out = []
    seen = set()
    for raw in raw_medias:
        it = normalize_ig_item(raw)
        if not it or it["id"] in seen:
            continue
        seen.add(it["id"])
        out.append(_ig_discover_card(it))

    return {
        "ok": True,
        "items": out,
        "cursor": next_cursor,
        "has_more": has_more,
        "message": "" if out else "这一栏暂时没有可显示的 Instagram 作品",
    }
