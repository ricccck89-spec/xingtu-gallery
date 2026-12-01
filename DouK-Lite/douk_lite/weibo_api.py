# -*- coding: utf-8 -*-
"""微博链接识别、单条/主页解析与关注列表（基于开源库 f2.apps.weibo）。"""

import html
import json
import re
import ssl
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta

from curl_cffi import requests as cffi_requests

from f2.apps.weibo.api import WeiboAPIEndpoints as wbendpoint
from f2.apps.weibo.crawler import WeiboCrawler
from f2.apps.weibo.model import UserInfo, UserInfoByScreenName, UserWeibo, WeiboDetail
from f2.apps.weibo.utils import (
    ClientConfManager,
    VisitorManager,
    extract_desc,
    is_pinned_weibo,
    mix_media_video_urls,
    weibo_created_at_to_timestamp,
)

from douk_lite import config, douk_api, state, xhs_api

WB_WEB = "https://weibo.com"

URL_RE = re.compile(r"https?://[A-Za-z0-9\-._~:/?#\[\]@!$&'()*+,;=%]+")
WB_HOST_RE = re.compile(
    r"(?:weibo\.com|weibo\.cn|m\.weibo\.cn|share\.api\.weibo\.cn|t\.cn)", re.I
)
WB_SHORT_RE = re.compile(r"(?:t\.cn|share\.api\.weibo\.cn|weibo\.cn/sinaurl)", re.I)

WB_USER_U_RE = re.compile(
    r"(?:weibo\.com|weibo\.cn|m\.weibo\.cn)/(?:u|profile)/(\d{5,15})(?:/|\?|#|$)"
)
WB_USER_NAME_RE = re.compile(
    r"(?:weibo\.com|weibo\.cn|m\.weibo\.cn)/n/([^/?#]+)"
)
WB_WORK_RE = re.compile(
    r"(?:weibo\.com|weibo\.cn|m\.weibo\.cn)/(?:\d{5,15}|status|detail)/([A-Za-z0-9]{8,20})(?:/|\?|#|$)"
)
WB_USER_NUM_RE = re.compile(
    r"(?:weibo\.com|weibo\.cn|m\.weibo\.cn)/(\d{5,13})(?:/|\?|#|$)"
)

_VISITOR_CACHE = {"cookie": "", "ts": 0.0}
_SELF_UID_CACHE = {}
_TAG_RE = re.compile(r"<[^>]+>")


def _get_weibo_cookie(allow_visitor=True):
    """返回 (cookie_str, has_login_cookie)。未配置微博 Cookie 时按需申请 f2 访客 Cookie。"""
    cfg = config.load_config()
    raw = (cfg.get("weibo_cookie") or "").strip()
    if raw:
        parsed = xhs_api.parse_cookie_dict(raw)
        if parsed:
            cookie_str = "; ".join(f"{k}={v}" for k, v in parsed.items())
            has_login = bool(parsed.get("SUB"))
            return cookie_str, has_login

    if not allow_visitor:
        return "", False

    now = time.time()
    if _VISITOR_CACHE["cookie"] and (now - _VISITOR_CACHE["ts"]) < 1800:
        return _VISITOR_CACHE["cookie"], False

    try:
        vc = douk_api._run_async(VisitorManager.gen_visitor())
        if vc:
            _VISITOR_CACHE["cookie"] = vc
            _VISITOR_CACHE["ts"] = now
            return vc, False
    except Exception:
        pass
    return "", False


def _weibo_kwargs(cookie, referer="https://weibo.com/"):
    headers = dict(ClientConfManager.headers() or {})
    headers.setdefault("User-Agent", config.UA)
    headers["Referer"] = referer
    headers["X-Requested-With"] = "XMLHttpRequest"
    xsrf = xhs_api.parse_cookie_dict(cookie).get("XSRF-TOKEN")
    if xsrf:
        headers["X-XSRF-TOKEN"] = xsrf
    return {
        "headers": headers,
        "cookie": cookie or "",
        "proxies": {"http://": None, "https://": None},
    }


def _extract_weibo_url(text):
    urls = [u.rstrip(".,;:!?'\")]") for u in URL_RE.findall(text or "")]
    for u in urls:
        if WB_HOST_RE.search(u):
            return u
    return ""


def _resolve_short(url, timeout=15):
    req = urllib.request.Request(url, headers={"User-Agent": config.UA})
    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
            return resp.geturl()
    except Exception:
        return ""


def parse_weibo_target(text, _depth=0):
    """识别微博单条微博、博主主页、短链或内部 wb_<uid> 标识。"""
    text = (text or "").strip()
    if not text:
        return None

    m_internal = re.fullmatch(r"wb_(\d{5,15})", text)
    if m_internal:
        uid = m_internal.group(1)
        return {
            "platform": "weibo",
            "kind": "user",
            "id": uid,
            "url": f"{WB_WEB}/u/{uid}",
        }

    url = _extract_weibo_url(text)
    if not url:
        return None

    m = WB_USER_U_RE.search(url)
    if m:
        uid = m.group(1)
        return {
            "platform": "weibo",
            "kind": "user",
            "id": uid,
            "url": f"{WB_WEB}/u/{uid}",
        }

    m = WB_USER_NAME_RE.search(url)
    if m:
        screen_name = urllib.parse.unquote(m.group(1))
        return {
            "platform": "weibo",
            "kind": "user",
            "id": "",
            "screen_name": screen_name,
            "url": url,
        }

    m = WB_WORK_RE.search(url)
    if m:
        return {
            "platform": "weibo",
            "kind": "work",
            "id": m.group(1),
            "url": url,
        }

    m = WB_USER_NUM_RE.search(url)
    if m:
        uid = m.group(1)
        return {
            "platform": "weibo",
            "kind": "user",
            "id": uid,
            "url": f"{WB_WEB}/u/{uid}",
        }

    if _depth < 3 and WB_SHORT_RE.search(url):
        real = _resolve_short(url)
        if real and real != url:
            return parse_weibo_target(real, _depth + 1)

    return None


def _clean_weibo_desc(raw):
    text = str(raw.get("text_raw") or "").strip()
    if not text:
        raw_html = str(raw.get("text") or "").strip()
        text = html.unescape(_TAG_RE.sub(" ", raw_html))
    text = extract_desc(text) or text
    text = re.sub(r"\s+", " ", text).strip()
    return text[:120]


def _pick_pic_url(pic_id, info):
    if isinstance(info, dict):
        for key in ("largest", "mw2000", "original", "large", "bmiddle"):
            sub = info.get(key)
            if isinstance(sub, dict) and sub.get("url"):
                return str(sub["url"]), int(sub.get("width") or 0), int(sub.get("height") or 0)
        ptype = str(info.get("type") or "").lower()
    else:
        ptype = ""
    ext = "gif" if ptype == "gif" else "jpg"
    return f"{wbendpoint.LARGEST}/{pic_id}.{ext}", 0, 0


def _pick_video_url(media_info, high_quality=True):
    if not isinstance(media_info, dict):
        return ""
    cands = []
    for pb in media_info.get("playback_list") or []:
        if not isinstance(pb, dict):
            continue
        pi = pb.get("play_info") or {}
        url = str(pi.get("url") or "").strip()
        if not url.startswith("http"):
            continue
        try:
            br = int(pi.get("bitrate") or 0)
        except (TypeError, ValueError):
            br = 0
        cands.append((br, url))
    if cands:
        cands.sort(key=lambda x: x[0], reverse=high_quality)
        return cands[0][1]
    for key in ("mp4_720p_mp4", "mp4_hd_url", "stream_url_hd", "stream_url", "mp4_sd_url"):
        val = str(media_info.get(key) or "").strip()
        if val.startswith("http"):
            return val
    return ""


def _is_target_weibo_post(raw, target_uid):
    """过滤微博主页流中混入的他人点赞/推荐/推广/快转等非博主本人博文。"""
    if not isinstance(raw, dict):
        return False
    if raw.get("promotion"):
        return False
    title_obj = raw.get("title")
    title_text = str(
        title_obj.get("text") if isinstance(title_obj, dict) else (title_obj or "")
    ).strip()
    if title_text and any(k in title_text for k in ("赞过", "推荐", "快转")):
        return False
    target_uid = str(target_uid or "").strip()
    if target_uid:
        user = raw.get("user") if isinstance(raw.get("user"), dict) else {}
        raw_uid = str(user.get("idstr") or user.get("id") or "").strip()
        if raw_uid and raw_uid != target_uid:
            return False
    return True


def normalize_weibo_item(raw, fallback_user=None, allow_retweet=False, high_quality=True):
    """把微博 ajax 接口返回的原始帖子转成 DouK-Lite 统一作品字典。"""
    if not isinstance(raw, dict):
        return None
    idstr = str(raw.get("idstr") or raw.get("id") or "").strip()
    if not idstr:
        return None

    user = raw.get("user") if isinstance(raw.get("user"), dict) else {}
    fb = fallback_user if isinstance(fallback_user, dict) else {}
    uid = str(user.get("idstr") or user.get("id") or fb.get("uid") or "").strip()
    nickname = str(user.get("screen_name") or fb.get("nickname") or "").strip()

    ts = weibo_created_at_to_timestamp(raw.get("created_at")) or 0
    create_time = datetime.fromtimestamp(ts).strftime("%Y-%m-%d %H_%M_%S") if ts > 0 else ""

    pic_infos = raw.get("pic_infos") if isinstance(raw.get("pic_infos"), dict) else {}
    pic_ids = raw.get("pic_ids") if isinstance(raw.get("pic_ids"), list) else []
    img_urls = []
    live_urls = []
    media_dims = []
    for pid in pic_ids:
        pid_str = str(pid or "").strip()
        if not pid_str:
            continue
        info = pic_infos.get(pid_str)
        img_u, w, h = _pick_pic_url(pid_str, info)
        if img_u:
            img_urls.append(img_u)
            media_dims.append({"w": w, "h": h})
        if isinstance(info, dict) and info.get("type") == "livephoto":
            lv = str(info.get("video") or "").strip()
            if lv.startswith("http"):
                live_urls.append(lv)

    mix_groups = mix_media_video_urls((raw.get("mix_media_info") or {}).get("items"))
    mix_video_urls = []
    for grp in mix_groups:
        if grp:
            mix_video_urls.append(grp[0] if high_quality else grp[-1])

    page_info = raw.get("page_info") if isinstance(raw.get("page_info"), dict) else {}
    video_url = ""
    if not img_urls and not mix_video_urls:
        video_url = _pick_video_url(page_info.get("media_info"), high_quality=high_quality)

    if live_urls:
        item_type = "实况"
        downloads = live_urls + img_urls
    elif img_urls or mix_video_urls:
        item_type = "图集"
        downloads = img_urls + mix_video_urls
    elif video_url:
        item_type = "视频"
        downloads = [video_url]
    elif allow_retweet and isinstance(raw.get("retweeted_status"), dict):
        rt = normalize_weibo_item(
            raw["retweeted_status"],
            fallback_user=fallback_user,
            allow_retweet=False,
            high_quality=high_quality,
        )
        if rt:
            return rt
        return None
    else:
        return None

    cover = img_urls[0] if img_urls else ""
    if not cover:
        cover = str(page_info.get("page_pic") or "").strip()
    if not cover:
        for it in (raw.get("mix_media_info") or {}).get("items") or []:
            if isinstance(it, dict):
                pic_u = ((it.get("data") or {}).get("page_pic") or {}).get("url")
                if pic_u:
                    cover = str(pic_u)
                    break

    desc = _clean_weibo_desc(raw) or idstr
    sec_uid = f"wb_{uid}" if uid else ""

    return {
        "platform": "weibo",
        "id": idstr,
        "mblogid": str(raw.get("mblogid") or "").strip(),
        "type": item_type,
        "desc": desc,
        "create_time": create_time,
        "create_timestamp": ts,
        "nickname": nickname,
        "uid": uid,
        "sec_uid": sec_uid,
        "duration": "",
        "cover": cover,
        "is_top": 1 if is_pinned_weibo(raw) else 0,
        "downloads": [u for u in downloads if isinstance(u, str) and u.startswith("http")],
        "media_dims": media_dims,
        "image_count": len(img_urls),
        "video_count": len(live_urls) + len(mix_video_urls) + (1 if video_url else 0),
    }


def _translate_weibo_error(exc):
    msg = str(exc)
    if "403" in msg or "401" in msg or "20112" in msg:
        return "微博接口需要登录态：请在右上角「设置 → 微博 Cookie」中填入 weibo.com 的 Cookie"
    if "404" in msg:
        return "未找到该微博或主页，可能已删除或设为私密"
    return msg


def fetch_weibo_user_info(uid="", screen_name=""):
    """通过 f2.apps.weibo 获取微博博主基本信息。"""
    cookie, _ = _get_weibo_cookie(allow_visitor=True)

    async def _go():
        referer = f"{WB_WEB}/u/{uid}" if uid else f"{WB_WEB}/n/{urllib.parse.quote(screen_name or '')}"
        async with WeiboCrawler(_weibo_kwargs(cookie, referer=referer)) as crawler:
            if uid:
                return await crawler.fetch_user_info(UserInfo(uid=str(uid)))
            return await crawler.fetch_user_info(UserInfoByScreenName(screen_name=str(screen_name)))

    resp = douk_api._run_async(_go())
    data = (resp or {}).get("data") or {}
    user = data.get("user") if isinstance(data.get("user"), dict) else {}
    if not user or not user.get("idstr"):
        msg = (resp or {}).get("msg") or (resp or {}).get("message") or "未能获取微博博主信息"
        raise RuntimeError(msg)
    return {
        "uid": str(user.get("idstr") or "").strip(),
        "nickname": str(user.get("screen_name") or "").strip(),
        "avatar": str(user.get("avatar_hd") or user.get("avatar_large") or "").strip(),
        "desc": str(user.get("description") or "").strip(),
        "followers": int(user.get("followers_count") or 0),
        "statuses_count": int(user.get("statuses_count") or 0),
    }


def fetch_weibo_detail(weibo_id):
    """通过 f2.apps.weibo 获取单条微博详情。"""
    cookie, _ = _get_weibo_cookie(allow_visitor=True)
    cfg = config.load_config()
    high_quality = cfg.get("quality", "high") == "high"

    async def _go():
        async with WeiboCrawler(_weibo_kwargs(cookie)) as crawler:
            return await crawler.fetch_weibo_detail(WeiboDetail(id=str(weibo_id)))

    try:
        resp = douk_api._run_async(_go())
    except Exception as exc:
        raise RuntimeError(_translate_weibo_error(exc)) from exc

    if not isinstance(resp, dict):
        raise RuntimeError("微博接口返回异常")
    if resp.get("error_code") == 20112:
        raise RuntimeError("该微博无查看权限，请在右上角「设置 → 微博 Cookie」配置 Cookie")
    if resp.get("ok") != 1:
        raise RuntimeError(resp.get("message") or resp.get("msg") or "无法获取该微博内容")

    item = normalize_weibo_item(resp, allow_retweet=True, high_quality=high_quality)
    if not item:
        raise RuntimeError("这条微博没有可下载的图片或视频")
    return item


def run_weibo_work_job(job, target):
    """解析单条微博作品。"""
    job["phase"] = "正在获取微博作品信息…"
    try:
        it = fetch_weibo_detail(target["id"])
    except Exception as exc:
        state.remember_parse(job["id"], [])
        job.update(
            running=False, status="error",
            message=f"取微博作品失败：{exc}",
            phase="", note="", waiting=0, done_at=time.time(),
        )
        return job

    items = [it] if it and it.get("id") else []
    state.remember_parse(job["id"], items)
    if items:
        try:
            douk_api.remember_creator(items, full=False)
        except Exception:
            pass
    job.update(
        running=False,
        status="done" if items else "error",
        count=len(items),
        nickname=items[0]["nickname"] if items else "",
        message="" if items else "没有取到微博作品数据",
        phase="", note="", waiting=0, done_at=time.time(),
    )
    return job


def _nap_cancellable(job, seconds):
    end = time.time() + max(0.0, seconds)
    while time.time() < end and not job.get("cancelled"):
        time.sleep(0.15)


def run_weibo_account_job(job, target, tab="post", recent_days=0):
    """分页拉取微博博主主页原创作品，支持增量缓存与快速模式。"""
    cfg = config.load_config()
    high_quality = cfg.get("quality", "high") == "high"
    cookie, has_login = _get_weibo_cookie(allow_visitor=True)

    uid = (target.get("id") or "").strip()
    screen_name = (target.get("screen_name") or "").strip()
    nickname = ""
    if not uid and screen_name:
        job["phase"] = "正在识别微博博主 UID…"
        try:
            uinfo = fetch_weibo_user_info(screen_name=screen_name)
            uid = uinfo["uid"]
            nickname = uinfo["nickname"]
        except Exception as exc:
            msg = f"识别微博博主失败：{_translate_weibo_error(exc)}"
            state.remember_parse(job["id"], [])
            job.update(
                running=False, status="error", message=msg, reason=msg,
                phase="", note="", waiting=0, done_at=time.time(),
            )
            return job

    if not uid:
        msg = "没能从链接中提取到微博 UID"
        state.remember_parse(job["id"], [])
        job.update(
            running=False, status="error", message=msg, reason=msg,
            phase="", note="", waiting=0, done_at=time.time(),
        )
        return job

    sec_uid = f"wb_{uid}"
    cached, cache_complete = douk_api.load_account_cache(sec_uid, tab)
    known = {x["id"]: x for x in cached if isinstance(x, dict) and x.get("id")}
    items = list(known.values())
    if not nickname:
        nickname = next((x.get("nickname") for x in items if x.get("nickname")), "")
    if items:
        job["cached"] = len(items)
        job["count"] = len(items)
        job["nickname"] = nickname

    if not nickname:
        try:
            uinfo = fetch_weibo_user_info(uid=uid)
            nickname = uinfo["nickname"]
            job["nickname"] = nickname
        except Exception:
            pass

    cutoff_ts = 0
    if recent_days:
        cutoff_ts = int((datetime.now() - timedelta(days=max(1, min(int(recent_days), 365)))).timestamp())

    def finish(reason, complete=False):
        items.sort(key=lambda x: x.get("create_timestamp") or 0, reverse=True)
        out = [x for x in items if (x.get("create_timestamp") or 0) >= cutoff_ts] if cutoff_ts else items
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
            message="" if out else reason,
            phase="", note="", waiting=0, done_at=time.time(),
        )
        return job

    page = 0
    since_id = ""
    stall = 0
    total_fresh = 0
    reached_end = False
    reason = ""
    fallback_user = {"uid": uid, "nickname": nickname}

    while not job.get("cancelled") and page < 150:
        page += 1
        job["pages"] = page
        job["phase"] = f"第 {page} 页：正在拉取微博主页作品…"

        async def _fetch_page():
            async with WeiboCrawler(_weibo_kwargs(cookie, referer=f"{WB_WEB}/u/{uid}")) as crawler:
                return await crawler.fetch_user_weibo(
                    UserWeibo(uid=uid, page=page, feature=0, since_id=since_id)
                )

        try:
            resp = douk_api._run_async(_fetch_page())
        except Exception as exc:
            err = _translate_weibo_error(exc)
            if not has_login and ("403" in str(exc) or "登录" in err):
                err = "微博博主主页需要登录态：请先在右上角「设置 → 微博 Cookie」中填入 weibo.com Cookie"
            reason = f"{err}（已保留 {len(items)} 条缓存）" if items else err
            break

        if not isinstance(resp, dict) or resp.get("ok") != 1:
            msg = (resp or {}).get("message") or (resp or {}).get("msg") or "获取微博列表失败"
            if not has_login:
                msg = "微博博主主页需要登录态：请先在右上角「设置 → 微博 Cookie」中填入 weibo.com Cookie"
            reason = f"{msg}（已保留 {len(items)} 条缓存）" if items else msg
            break

        data = resp.get("data") or {}
        raw_list = data.get("list") or []
        if not raw_list:
            reached_end = True
            reason = "已拉到微博最后一页" if items else "该博主暂无含图片/视频的原创微博"
            break

        fresh = 0
        non_pinned_min_ts = 0
        for raw in raw_list:
            if not _is_target_weibo_post(raw, uid):
                continue
            it = normalize_weibo_item(raw, fallback_user=fallback_user, allow_retweet=False, high_quality=high_quality)
            if it and it.get("id"):
                if it.get("nickname") and not nickname:
                    nickname = it["nickname"]
                    fallback_user["nickname"] = nickname
                    job["nickname"] = nickname
                if it["id"] not in known:
                    fresh += 1
                else:
                    # 保留最新的可下载地址，避免缓存过期
                    pass
                known[it["id"]] = it
            if not is_pinned_weibo(raw):
                raw_ts = weibo_created_at_to_timestamp(raw.get("created_at")) or 0
                if raw_ts > 0 and (non_pinned_min_ts == 0 or raw_ts < non_pinned_min_ts):
                    non_pinned_min_ts = raw_ts

        items = list(known.values())
        total_fresh += fresh
        job["count"] = len(items)
        job["note"] = f"第 {page} 页累计 {len(items)} 条含媒体微博"

        if cutoff_ts and non_pinned_min_ts and non_pinned_min_ts < cutoff_ts:
            reached_end = True
            reason = f"最近 {recent_days} 天共取回 {sum(1 for x in items if (x.get('create_timestamp') or 0) >= cutoff_ts)} 条微博"
            break

        if cached and cache_complete and fresh == 0:
            stall += 1
            if stall >= 2:
                reached_end = True
                reason = "已是最新" if not total_fresh else f"新增 {total_fresh} 条微博"
                break
        else:
            stall = 0

        next_since = str(data.get("since_id") or "").strip()
        if not next_since or next_since == since_id:
            reached_end = True
            reason = "已拉到最后一页"
            break
        since_id = next_since
        _nap_cancellable(job, 0.35)

    if job.get("cancelled"):
        reason = "已停止解析"
    complete = cache_complete if recent_days else (reached_end and not job.get("cancelled"))
    return finish(reason or "解析完成", complete=complete)


def fetch_weibo_user_preview(uid, page=1, since_id=""):
    """快速拉取微博博主作品列表供发现页分页浏览（feature=0 完整分页，自动过滤纯文字和转发）。"""
    uid = str(uid or "").strip()
    if not uid:
        return {"ok": False, "message": "缺少微博 UID", "items": []}
    cookie, has_login = _get_weibo_cookie(allow_visitor=True)
    cfg = config.load_config()
    high_quality = cfg.get("quality", "high") == "high"

    cur_page = max(1, int(page or 1))
    cur_since = str(since_id or "").strip()

    nickname = ""
    avatar = ""
    if cur_page == 1 and not cur_since:
        try:
            uinfo = fetch_weibo_user_info(uid=uid)
            nickname = uinfo.get("nickname") or ""
            avatar = uinfo.get("avatar") or ""
        except Exception:
            pass

    out = []
    seen_ids = set()
    has_more = False
    fb = {"uid": uid, "nickname": nickname}

    for _hop in range(3):
        async def _go(p=cur_page, sid=cur_since):
            async with WeiboCrawler(_weibo_kwargs(cookie, referer=f"{WB_WEB}/u/{uid}")) as crawler:
                return await crawler.fetch_user_weibo(
                    UserWeibo(uid=uid, page=p, feature=0, since_id=sid)
                )

        try:
            resp = douk_api._run_async(_go())
        except Exception as exc:
            if out:
                break
            msg = _translate_weibo_error(exc)
            if not has_login and ("403" in str(exc) or "登录" in msg):
                msg = "微博博主主页需要登录态：请先在右上角「设置 → 微博 Cookie」中填入 weibo.com Cookie"
            return {"ok": False, "message": msg, "items": []}

        if not isinstance(resp, dict) or resp.get("ok") != 1:
            if out:
                break
            msg = (resp or {}).get("message") or (resp or {}).get("msg") or "获取微博主页失败"
            if not has_login:
                msg = "微博博主主页需要登录态：请先在右上角「设置 → 微博 Cookie」中填入 weibo.com Cookie"
            return {"ok": False, "message": msg, "items": []}

        data = resp.get("data") or {}
        raw_list = data.get("list") or []
        for raw in raw_list:
            if not _is_target_weibo_post(raw, uid):
                continue
            it = normalize_weibo_item(raw, fallback_user=fb, allow_retweet=False, high_quality=high_quality)
            if not it or it["id"] in seen_ids:
                continue
            seen_ids.add(it["id"])
            if it.get("nickname") and not nickname:
                nickname = it["nickname"]
                fb["nickname"] = nickname
            user = raw.get("user") if isinstance(raw.get("user"), dict) else {}
            av = avatar or str(user.get("avatar_hd") or user.get("avatar_large") or "").strip()
            if av and not avatar:
                avatar = av
            out.append({
                "platform": "weibo",
                "id": it["id"],
                "mblogid": it.get("mblogid") or "",
                "type": it["type"],
                "title": it["desc"],
                "cover": it["cover"],
                "liked_count": str(raw.get("attitudes_count") or 0),
                "user_id": uid,
                "nickname": it["nickname"] or nickname,
                "avatar": av,
                "user_url": f"{WB_WEB}/u/{uid}",
                "note_url": f"{WB_WEB}/{uid}/{it.get('mblogid') or it['id']}",
                "downloads": it["downloads"],
                "create_time": it["create_time"],
                "create_timestamp": it["create_timestamp"],
                "sec_uid": f"wb_{uid}",
                "uid": uid,
                "desc": it["desc"],
            })

        next_since = str(data.get("since_id") or "").strip()
        if not raw_list or not next_since or next_since == cur_since:
            has_more = False
            cur_since = ""
            break
        cur_since = next_since
        cur_page += 1
        has_more = True
        if len(out) >= 12:
            break

    return {
        "ok": True,
        "items": out,
        "cursor": cur_since,
        "page": cur_page,
        "has_more": has_more,
        "nickname": nickname,
        "avatar": avatar,
        "user_id": uid,
        "user_url": f"{WB_WEB}/u/{uid}",
        "message": "" if out else "该页暂无含图片/视频的原创微博",
    }


def _weibo_json_get(url, cookie, referer="https://weibo.com/"):
    hdrs = {
        "User-Agent": config.UA,
        "Referer": referer,
        "Accept": "application/json, text/plain, */*",
        "X-Requested-With": "XMLHttpRequest",
        "Cookie": cookie,
    }
    xsrf = xhs_api.parse_cookie_dict(cookie).get("XSRF-TOKEN")
    if xsrf:
        hdrs["X-XSRF-TOKEN"] = xsrf
    last_exc = None
    for attempt in range(2):
        try:
            resp = cffi_requests.get(url, headers=hdrs, impersonate="chrome124", timeout=15)
            if resp.status_code >= 400:
                raise urllib.error.HTTPError(url, resp.status_code, f"HTTP {resp.status_code}", resp.headers, None)
            return resp.json()
        except urllib.error.HTTPError:
            raise
        except Exception as exc:
            last_exc = exc
            if attempt == 0:
                time.sleep(0.25)
                continue
            raise last_exc


def _resolve_self_weibo_uid(cookie):
    if cookie in _SELF_UID_CACHE:
        return _SELF_UID_CACHE[cookie]
    try:
        r = _weibo_json_get("https://m.weibo.cn/api/config", cookie, referer="https://m.weibo.cn/")
        uid = str(((r or {}).get("data") or {}).get("uid") or "").strip()
        if uid:
            _SELF_UID_CACHE[cookie] = uid
            return uid
    except Exception:
        pass
    try:
        r = _weibo_json_get(f"{WB_WEB}/ajax/statuses/config", cookie)
        uid = str(((r or {}).get("data") or {}).get("uid") or "").strip()
        if uid:
            _SELF_UID_CACHE[cookie] = uid
            return uid
    except Exception:
        pass
    try:
        r = _weibo_json_get(f"{WB_WEB}/ajax/feed/allGroups?is_new_segment=1&fetch_hot=1", cookie)
        for g in (r or {}).get("groups") or []:
            for sub in g.get("group") or []:
                gid = str(sub.get("gid") or "").strip()
                if gid.startswith("10001") and len(gid) > 10 and gid[5:].isdigit():
                    uid = gid[5:]
                    _SELF_UID_CACHE[cookie] = uid
                    return uid
    except Exception:
        pass
    return ""


def fetch_weibo_followings(page=1):
    """获取当前登录微博账号关注的博主列表。"""
    cookie, has_login = _get_weibo_cookie(allow_visitor=False)
    if not cookie or not has_login:
        return {
            "ok": False,
            "need_cookie": True,
            "message": "请先在右上角「设置 → 微博 Cookie」中填入 weibo.com 登录 Cookie（需含 SUB）",
            "items": [],
        }

    uid = _resolve_self_weibo_uid(cookie)
    if not uid:
        return {
            "ok": False,
            "need_cookie": True,
            "message": "未能识别当前微博登录账号，请检查微博 Cookie 是否有效或已过期",
            "items": [],
        }

    p = max(1, int(page or 1))
    url = f"{wbendpoint.USER_FOLLOW}?page={p}&uid={urllib.parse.quote(uid)}"
    try:
        resp = _weibo_json_get(url, cookie, referer=f"{WB_WEB}/u/page/follow/{uid}")
    except urllib.error.HTTPError as exc:
        if exc.code in (401, 403):
            return {"ok": False, "need_cookie": True, "message": "微博 Cookie 已失效，请重新粘贴 weibo.com Cookie", "items": []}
        return {"ok": False, "message": f"获取微博关注失败：HTTP {exc.code}", "items": []}
    except Exception as exc:
        return {"ok": False, "message": f"获取微博关注失败：{exc}", "items": []}

    users = (resp or {}).get("users") or ((resp or {}).get("data") or {}).get("users") or []
    items = []
    for u in users:
        if not isinstance(u, dict):
            continue
        uid_item = str(u.get("idstr") or u.get("id") or "").strip()
        if not uid_item:
            continue
        items.append({
            "platform": "weibo",
            "id": uid_item,
            "nickname": str(u.get("screen_name") or "").strip() or "微博用户",
            "avatar": str(u.get("avatar_hd") or u.get("avatar_large") or u.get("profile_image_url") or "").strip(),
            "desc": str(u.get("description") or "").strip(),
            "fans": int(u.get("followers_count") or 0),
            "aweme_count": int(u.get("statuses_count") or 0),
            "user_url": f"{WB_WEB}/u/{uid_item}",
        })

    next_cursor = int((resp or {}).get("next_cursor") or 0)
    total_number = int((resp or {}).get("total_number") or 0)
    return {
        "ok": True,
        "items": items,
        "page": p,
        "has_more": bool(items and (next_cursor > 0 or (total_number and p * 20 < total_number))),
    }


WEIBO_DISCOVER_CHANNELS = {
    "beauty": ("102803600165", "102803_ctg1_600165_-_ctg1_600165", "颜值"),
    "fashion": ("1028034488", "102803_ctg1_4488_-_ctg1_4488", "时尚"),
    "photo": ("1028034988", "102803_ctg1_4988_-_ctg1_4988", "摄影"),
    "star": ("1028034288", "102803_ctg1_4288_-_ctg1_4288", "明星"),
    "fitness": ("1028034788", "102803_ctg1_4788_-_ctg1_4788", "健身"),
    "travel": ("1028032588", "102803_ctg1_2588_-_ctg1_2588", "旅游"),
    "hot": ("102803", "102803", "热门"),
    "friends": ("", "", "关注动态"),
}


def fetch_weibo_discover_feed(category="beauty", max_id="0", refresh=0):
    """获取微博发现频道或登录账号关注动态流。"""
    cat = category if category in WEIBO_DISCOVER_CHANNELS else "beauty"
    cfg = config.load_config()
    high_quality = cfg.get("quality", "high") == "high"

    if cat == "friends":
        cookie, has_login = _get_weibo_cookie(allow_visitor=False)
        if not cookie or not has_login:
            return {
                "ok": False,
                "need_cookie": True,
                "message": "查看微博关注动态需要先填入微博 Cookie（需含 SUB）",
                "items": [],
            }
        qs = urllib.parse.urlencode({
            "list_id": "",
            "refresh": "4",
            "since_id": "0",
            "max_id": str(max_id or "0"),
            "count": "15",
        })
        url = f"{WB_WEB}/ajax/feed/unreadfriendstimeline?{qs}"
        referer = f"{WB_WEB}/"
    else:
        gid, cid, _ = WEIBO_DISCOVER_CHANNELS[cat]
        cookie, _ = _get_weibo_cookie(allow_visitor=True)
        qs = urllib.parse.urlencode({
            "since_id": "0",
            "refresh": str(int(refresh or 0)),
            "group_id": gid,
            "containerid": cid,
            "extparam": "discover|new_feed",
            "max_id": str(max_id or "0"),
            "count": "15",
        })
        url = f"{WB_WEB}/ajax/feed/hottimeline?{qs}"
        referer = f"{WB_WEB}/hot"

    try:
        resp = _weibo_json_get(url, cookie, referer=referer)
    except urllib.error.HTTPError as exc:
        if exc.code in (401, 403):
            return {
                "ok": False,
                "need_cookie": True,
                "message": "微博接口需要登录态或 Cookie 已失效，请更新微博 Cookie",
                "items": [],
            }
        return {"ok": False, "message": f"获取微博发现失败：HTTP {exc.code}", "items": []}
    except Exception as exc:
        return {"ok": False, "message": f"获取微博发现失败：{exc}", "items": []}

    if not isinstance(resp, dict) or (resp.get("ok") is not None and resp.get("ok") != 1):
        msg = (resp or {}).get("message") or (resp or {}).get("msg") or "获取微博内容失败"
        return {"ok": False, "message": msg, "items": []}

    statuses = resp.get("statuses") or []
    out = []
    for raw in statuses:
        it = normalize_weibo_item(raw, allow_retweet=False, high_quality=high_quality)
        if not it:
            continue
        user = raw.get("user") if isinstance(raw.get("user"), dict) else {}
        uid = it.get("uid") or ""
        avatar = str(user.get("avatar_hd") or user.get("avatar_large") or user.get("profile_image_url") or "").strip()
        out.append({
            "platform": "weibo",
            "id": it["id"],
            "mblogid": it.get("mblogid") or "",
            "type": it["type"],
            "title": it["desc"],
            "cover": it["cover"],
            "liked_count": str(raw.get("attitudes_count") or 0),
            "user_id": uid,
            "nickname": it["nickname"] or "微博用户",
            "avatar": avatar,
            "user_url": f"{WB_WEB}/u/{uid}" if uid else "",
            "note_url": f"{WB_WEB}/{uid}/{it.get('mblogid') or it['id']}" if uid else "",
            "downloads": it["downloads"],
            "create_time": it["create_time"],
            "create_timestamp": it["create_timestamp"],
            "sec_uid": f"wb_{uid}" if uid else "",
            "uid": uid,
            "desc": it["desc"],
        })

    next_max = str(resp.get("max_id") or "").strip()
    if not next_max and cat != "friends":
        try:
            next_max = str(int(max_id or 0) + 1)
        except ValueError:
            next_max = "1"
    return {
        "ok": True,
        "items": out,
        "max_id": next_max,
        "has_more": bool(out and next_max and next_max != str(max_id or "")),
    }


def _weibo_json_post(url, cookie, payload=None, referer=WB_WEB, timeout=15):
    headers = {
        "User-Agent": config.UA,
        "Referer": referer or WB_WEB,
        "Origin": WB_WEB,
        "Accept": "application/json, text/plain, */*",
        "Content-Type": "application/json;charset=UTF-8",
        "X-Requested-With": "XMLHttpRequest",
    }
    if cookie:
        headers["Cookie"] = cookie
        m = re.search(r"(?:^|;\s*)XSRF-TOKEN=([^;]+)", cookie)
        if m:
            headers["X-XSRF-TOKEN"] = urllib.parse.unquote(m.group(1).strip())
    data = json.dumps(payload or {}).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers=headers, method="POST")
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read().decode("utf-8", errors="ignore")
    return json.loads(raw)


def search_weibo_users(keyword):
    """按关键词搜索微博博主账号。"""
    kw = (keyword or "").strip()
    if not kw:
        return {"ok": False, "message": "请输入搜索关键词", "items": []}
    cookie, has_login = _get_weibo_cookie(allow_visitor=True)
    if not cookie:
        return {
            "ok": False,
            "need_cookie": True,
            "message": "请先在右上角「设置 → 微博 Cookie」中填入 weibo.com Cookie",
            "items": [],
        }
    url = f"{WB_WEB}/ajax/side/search?q={urllib.parse.quote(kw)}"
    try:
        resp = _weibo_json_get(url, cookie, referer=f"{WB_WEB}/")
    except urllib.error.HTTPError as exc:
        if exc.code in (401, 403):
            return {"ok": False, "need_cookie": True, "message": "微博 Cookie 已失效，请重新粘贴 weibo.com Cookie", "items": []}
        return {"ok": False, "message": f"搜索微博博主失败：HTTP {exc.code}", "items": []}
    except Exception as exc:
        return {"ok": False, "message": f"搜索微博博主失败：{exc}", "items": []}

    users = ((resp or {}).get("data") or {}).get("user") or []
    items = []
    for u in users:
        if not isinstance(u, dict):
            continue
        uid_item = str(u.get("uid") or u.get("idstr") or u.get("id") or "").strip()
        if not uid_item:
            continue
        nickname = str(u.get("nick") or u.get("screen_name") or "").strip() or "微博用户"
        items.append({
            "platform": "weibo",
            "id": uid_item,
            "nickname": nickname,
            "avatar": str(u.get("avatar_hd") or u.get("avatar_large") or "").strip(),
            "desc": str(u.get("note") or u.get("description") or "").strip(),
            "fans": int(u.get("followers_count") or 0),
            "followed": bool(u.get("following")),
            "user_url": f"{WB_WEB}/u/{uid_item}",
        })

    if items:
        from concurrent.futures import ThreadPoolExecutor

        def _enrich(it):
            if it["fans"] > 0 and it["avatar"]:
                return
            try:
                p = _weibo_json_get(
                    f"{WB_WEB}/ajax/profile/info?uid={urllib.parse.quote(it['id'])}",
                    cookie,
                    referer=f"{WB_WEB}/u/{it['id']}",
                )
                pu = ((p or {}).get("data") or {}).get("user") or {}
                if isinstance(pu, dict):
                    if not it["fans"]:
                        it["fans"] = int(pu.get("followers_count") or 0)
                    if not it["avatar"]:
                        it["avatar"] = str(pu.get("avatar_hd") or pu.get("avatar_large") or "").strip()
                    if not it["desc"]:
                        it["desc"] = str(pu.get("description") or "").strip()
                    it["followed"] = bool(pu.get("following") or it["followed"])
            except Exception:
                pass

        with ThreadPoolExecutor(max_workers=5) as pool:
            list(pool.map(_enrich, items[:10]))

    return {"ok": True, "items": items, "has_more": False}


def follow_weibo_user(uid, follow=True):
    """关注或取消关注微博博主。"""
    target_uid = str(uid or "").strip()
    if not target_uid:
        return {"ok": False, "message": "缺少微博用户 ID"}
    cookie, has_login = _get_weibo_cookie(allow_visitor=False)
    if not cookie or not has_login:
        return {
            "ok": False,
            "need_cookie": True,
            "message": "请先在右上角「设置 → 微博 Cookie」中填入 weibo.com 登录 Cookie（需含 SUB）",
        }
    url = f"{WB_WEB}/ajax/friendships/{'create' if follow else 'destroy'}"
    try:
        resp = _weibo_json_post(url, cookie, payload={"uid": target_uid}, referer=f"{WB_WEB}/u/{target_uid}")
    except urllib.error.HTTPError as exc:
        if exc.code in (401, 403):
            return {"ok": False, "need_cookie": True, "message": "微博 Cookie 已失效，请重新粘贴 weibo.com Cookie"}
        return {"ok": False, "message": f"{'关注' if follow else '取消关注'}失败：HTTP {exc.code}"}
    except Exception as exc:
        return {"ok": False, "message": f"{'关注' if follow else '取消关注'}失败：{exc}"}
    if isinstance(resp, dict) and resp.get("ok") == 0:
        return {"ok": False, "message": resp.get("msg") or resp.get("message") or "操作失败"}
    return {"ok": True, "followed": bool(follow)}
