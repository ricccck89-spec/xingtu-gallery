# -*- coding: utf-8 -*-
"""X (Twitter) 链接识别、主页/单条推文解析、发现流、搜博主、关注与媒体提取。"""

import json
import re
import threading
import time
import urllib.parse
from datetime import datetime, timedelta

from curl_cffi import requests as cffi_requests

from douk_lite import config, douk_api, state, xhs_api

X_WEB = "https://x.com"
X_BEARER = (
    "Bearer AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs"
    "%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA"
)

URL_RE = re.compile(r"https?://[A-Za-z0-9\-._~:/?#\[\]@!$&'()*+,;=%]+")
X_HOST_RE = re.compile(r"(?:x\.com|twitter\.com)", re.I)
X_WORK_RE = re.compile(
    r"(?:x\.com|twitter\.com)/([A-Za-z0-9_]+)/status(?:es)?/(\d+)", re.I
)
X_USER_RE = re.compile(
    r"(?:x\.com|twitter\.com)/([A-Za-z0-9_]+)(?:[/?#]|$)", re.I
)
_RESERVED_PATHS = {
    "home", "explore", "search", "notifications", "messages", "i",
    "settings", "compose", "intent", "hashtag", "login", "signup",
    "tos", "privacy", "about", "share", "downloads",
}

_GQL_LOCK = threading.Lock()
_GQL_OPS_CACHE = {"ts": 0.0, "ops": {}}
_DEFAULT_GQL_OPS = {
    "UserByScreenName": "AMIBMjtxEEATh4z8V9GtRg",
    "UserMedia": "iTSlWbsmD00dAE7Sk9xvIw",
    "UserTweets": "D6z-FJI2pKuwEeYYxVIGbg",
    "TweetDetail": "dQDdKtt882nl-Km98FJGSQ",
    "SearchTimeline": "vLHjqbDv7TPFMBkIIO1nOA",
    "Following": "eDqlbOS46zda8jDT8dEQ_Q",
    "HomeTimeline": "KmJCeZ__ef1fNos7tKN_fg",
    "HomeLatestTimeline": "IVA5BUbeYPTrpYekQH7jiA",
}

_POST_GQL_OPS = {"SearchTimeline", "HomeTimeline", "HomeLatestTimeline"}

_DEFAULT_FEATURES = {
    "rweb_tipjar_consumption_enabled": True,
    "responsive_web_graphql_exclude_directive_enabled": True,
    "verified_phone_label_enabled": False,
    "creator_subscriptions_tweet_preview_api_enabled": True,
    "responsive_web_graphql_timeline_navigation_enabled": True,
    "responsive_web_graphql_skip_user_profile_image_extensions_enabled": False,
    "communities_web_enable_tweet_community_results_fetch": True,
    "c9s_tweet_anatomy_moderator_badge_enabled": True,
    "articles_preview_enabled": True,
    "responsive_web_edit_tweet_api_enabled": True,
    "graphql_is_translatable_rweb_tweet_is_translatable_enabled": True,
    "view_counts_everywhere_api_enabled": True,
    "longform_notetweets_consumption_enabled": True,
    "responsive_web_twitter_article_tweet_consumption_enabled": True,
    "tweet_awards_web_tipping_enabled": False,
    "creator_subscriptions_quote_tweet_preview_api_enabled": False,
    "freedom_of_speech_not_reach_fetch_enabled": True,
    "standardized_nudges_misinfo": True,
    "tweet_with_visibility_results_prefer_gql_limited_actions_policy_enabled": True,
    "rweb_video_timestamps_enabled": True,
    "longform_notetweets_rich_text_read_enabled": True,
    "longform_notetweets_inline_media_enabled": True,
    "responsive_web_enhance_cards_enabled": False,
    "responsive_web_media_download_video_enabled": False,
    "profile_label_improvements_pcf_label_in_post_enabled": True,
    "rweb_video_screen_enabled": False,
    "responsive_web_grok_analyze_button_fetch_trends_enabled": False,
    "responsive_web_grok_analyze_post_followups_enabled": True,
    "responsive_web_jetfuel_frame": False,
    "responsive_web_grok_share_attachment_enabled": True,
    "responsive_web_grok_show_grok_translated_post": False,
    "responsive_web_grok_analysis_button_from_backend": False,
    "premium_content_api_read_enabled": False,
    "rweb_cashtags_enabled": False,
    "responsive_web_profile_redirect_enabled": False,
    "rweb_cashtags_composer_attachment_enabled": False,
    "rweb_sports_post_context_enabled": False,
    "x_elections_post_context_enabled": False,
    "responsive_web_grok_annotations_enabled": False,
    "rweb_conversational_replies_downvote_enabled": False,
    "content_disclosure_indicator_enabled": False,
    "content_disclosure_ai_generated_indicator_enabled": False,
    "post_ctas_fetch_enabled": False,
    "responsive_web_nested_quote_preview_enabled": False,
    "responsive_web_grok_image_annotation_enabled": False,
    "responsive_web_grok_imagine_annotation_enabled": False,
    "responsive_web_made_on_x_label_enabled": False,
    "responsive_web_grok_community_note_auto_translation_is_enabled": False,
}

X_DISCOVER_CATEGORIES = {
    "for_you": ("for_you", "推荐"),
    "following": ("following", "关注动态"),
    "beauty": ("(美女 OR 颜值 OR 美少女 OR 写真) filter:media min_faves:100 -filter:retweets", "颜值"),
    "fashion": ("(穿搭 OR OOTD OR 街拍 OR 时尚) filter:media min_faves:80 -filter:retweets", "穿搭"),
    "photo": ("(人像摄影 OR 写真 OR 胶片 OR 少女写真) filter:media min_faves:80 -filter:retweets", "写真摄影"),
    "cosplay": ("(cosplay OR coser OR 漫展 OR 二次元) filter:media min_faves:100 -filter:retweets", "Coser"),
    "star": ("(kpop OR idol OR 女团 OR 明星) filter:media min_faves:200 -filter:retweets", "明星偶像"),
    "fitness": ("(健身 OR 普拉提 OR 瑜伽 OR 身材) filter:media min_faves:80 -filter:retweets", "健身"),
    "video": ("(舞蹈 OR 变装 OR 颜值 OR 街拍) filter:native_video min_faves:100 -filter:retweets", "视频"),
}


def _get_x_cookie():
    cfg = config.load_config()
    raw = (cfg.get("x_cookie") or "").strip()
    if not raw:
        return "", False, {}
    ck_dict = xhs_api.parse_cookie_dict(raw)
    if not ck_dict:
        return "", False, {}
    header = "; ".join(f"{k}={v}" for k, v in ck_dict.items())
    has_login = bool(ck_dict.get("auth_token") and ck_dict.get("ct0"))
    return header, has_login, ck_dict


def _x_headers(cookie, ck_dict, referer=X_WEB):
    hdrs = {
        "User-Agent": config.UA,
        "Referer": referer or f"{X_WEB}/",
        "Origin": X_WEB,
        "Accept": "*/*",
        "Authorization": X_BEARER,
        "x-twitter-auth-type": "OAuth2Session",
        "x-twitter-active-user": "yes",
        "x-twitter-client-language": "zh-cn",
    }
    if cookie:
        hdrs["Cookie"] = cookie
    ct0 = ck_dict.get("ct0") or ""
    if ct0:
        hdrs["x-csrf-token"] = ct0
    return hdrs


def _x_get(url, cookie, ck_dict, referer=X_WEB, timeout=18):
    resp = cffi_requests.get(
        url,
        headers=_x_headers(cookie, ck_dict, referer=referer),
        impersonate="chrome124",
        timeout=timeout,
    )
    if resp.status_code in (401, 403):
        raise RuntimeError(f"HTTP {resp.status_code}（X 登录态已失效或缺少 auth_token / ct0）")
    if resp.status_code == 429:
        raise RuntimeError("X 请求过于频繁，请稍后再试")
    if resp.status_code >= 400:
        raise RuntimeError(f"HTTP {resp.status_code}")
    return resp.json()


def _x_post(url, cookie, ck_dict, data=None, referer=X_WEB, timeout=18):
    hdrs = _x_headers(cookie, ck_dict, referer=referer)
    hdrs["Content-Type"] = "application/x-www-form-urlencoded"
    resp = cffi_requests.post(
        url,
        headers=hdrs,
        data=data or {},
        impersonate="chrome124",
        timeout=timeout,
    )
    if resp.status_code in (401, 403):
        raise RuntimeError(f"HTTP {resp.status_code}（X 登录态已失效或需要验证）")
    if resp.status_code == 429:
        raise RuntimeError("X 请求过于频繁，请稍后再试")
    if resp.status_code >= 400:
        raise RuntimeError(f"HTTP {resp.status_code}")
    return resp.json()


def _extract_gql_ops_from_js(js, found):
    for qid, op in re.findall(r'queryId\s*:\s*"([^"]+)"\s*,\s*operationName\s*:\s*"([^"]+)"', js):
        if op in _DEFAULT_GQL_OPS:
            found[op] = qid
    for op, qid in re.findall(r'operationName\s*:\s*"([^"]+)"\s*,\s*queryId\s*:\s*"([^"]+)"', js):
        if op in _DEFAULT_GQL_OPS:
            found.setdefault(op, qid)


def _refresh_gql_ops(cookie, ck_dict):
    """从 x.com/home 引用的前端 JS 包及按需 chunk 提取最新 GraphQL queryId。"""
    found = {}
    try:
        r = cffi_requests.get(
            f"{X_WEB}/home",
            headers={
                "User-Agent": config.UA,
                "Cookie": cookie,
                "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            },
            impersonate="chrome124",
            timeout=15,
        )
        html = r.text or ""
        js_urls = re.findall(r'https://abs\.twimg\.com/[^"\'\s<>]+\.js', html)
        js_urls = sorted(
            set(js_urls),
            key=lambda u: (0 if "/main." in u else (1 if "entry-client" in u or "/api." in u else 2)),
        )[:4]
        for ju in js_urls:
            try:
                jr = cffi_requests.get(ju, headers={"User-Agent": config.UA}, impersonate="chrome124", timeout=15)
                _extract_gql_ops_from_js(jr.text or "", found)
                if len(found) >= len(_DEFAULT_GQL_OPS):
                    break
            except Exception:
                continue

        if len(found) < len(_DEFAULT_GQL_OPS):
            by_id = {}
            for cid, val in re.findall(r'(\d+):"([^"]+)"', html):
                by_id.setdefault(cid, []).append(val)
            chunks = []
            for vals in by_id.values():
                if len(vals) >= 2:
                    cname, chash = vals[0], vals[-1]
                    if re.fullmatch(r"[0-9a-f]{7,16}", chash) and any(
                        k in cname for k in ("HomeTimeline", "GifSearch", "Search", "Explore", "Timeline", "api")
                    ):
                        priority = 0 if ("GifSearch" in cname or "HomeTimeline" in cname) else 1
                        chunks.append((priority, f"https://abs.twimg.com/responsive-web/client-web/{cname}.{chash}a.js"))
            chunks.sort(key=lambda x: x[0])
            for _, cu in chunks[:15]:
                if len(found) >= len(_DEFAULT_GQL_OPS):
                    break
                try:
                    jr = cffi_requests.get(cu, headers={"User-Agent": config.UA}, impersonate="chrome124", timeout=12)
                    if jr.status_code == 200:
                        _extract_gql_ops_from_js(jr.text or "", found)
                except Exception:
                    continue
    except Exception:
        pass

    with _GQL_LOCK:
        merged = dict(_DEFAULT_GQL_OPS)
        merged.update(_GQL_OPS_CACHE.get("ops") or {})
        merged.update(found)
        _GQL_OPS_CACHE["ops"] = merged
        _GQL_OPS_CACHE["ts"] = time.time()
        return dict(merged)


def _get_gql_op(op_name, cookie, ck_dict, force_refresh=False):
    with _GQL_LOCK:
        ts = _GQL_OPS_CACHE.get("ts") or 0.0
        ops = dict(_GQL_OPS_CACHE.get("ops") or {})
    if force_refresh or not ops or (time.time() - ts > 1800):
        ops = _refresh_gql_ops(cookie, ck_dict)
    return ops.get(op_name) or _DEFAULT_GQL_OPS.get(op_name, "")


def _send_x_gql_request(method, qid, op_name, variables, feats, cookie, ck_dict, field_toggles=None, referer=X_WEB):
    if method == "POST":
        hdrs = _x_headers(cookie, ck_dict, referer=referer)
        hdrs["Content-Type"] = "application/json"
        body = {"variables": variables, "features": feats, "queryId": qid}
        if field_toggles:
            body["fieldToggles"] = field_toggles
        return cffi_requests.post(
            f"{X_WEB}/i/api/graphql/{qid}/{op_name}",
            headers=hdrs,
            json=body,
            impersonate="chrome124",
            timeout=20,
        )
    params = {
        "variables": json.dumps(variables, separators=(",", ":"), ensure_ascii=False),
        "features": json.dumps(feats, separators=(",", ":"), ensure_ascii=False),
    }
    if field_toggles:
        params["fieldToggles"] = json.dumps(field_toggles, separators=(",", ":"), ensure_ascii=False)
    url = f"{X_WEB}/i/api/graphql/{qid}/{op_name}?{urllib.parse.urlencode(params)}"
    return cffi_requests.get(
        url,
        headers=_x_headers(cookie, ck_dict, referer=referer),
        impersonate="chrome124",
        timeout=20,
    )


def _x_graphql(op_name, variables, cookie, ck_dict, features=None, field_toggles=None, referer=X_WEB, method=None):
    feats = features or _DEFAULT_FEATURES
    req_method = (method or ("POST" if op_name in _POST_GQL_OPS else "GET")).upper()
    for attempt in range(2):
        qid = _get_gql_op(op_name, cookie, ck_dict, force_refresh=(attempt > 0))
        if not qid:
            raise RuntimeError(f"缺少 X GraphQL queryId: {op_name}")
        resp = _send_x_gql_request(
            req_method, qid, op_name, variables, feats, cookie, ck_dict,
            field_toggles=field_toggles, referer=referer,
        )
        if resp.status_code == 404 and attempt == 0:
            continue
        if resp.status_code == 404 and req_method == "GET":
            resp = _send_x_gql_request(
                "POST", qid, op_name, variables, feats, cookie, ck_dict,
                field_toggles=field_toggles, referer=referer,
            )
        if resp.status_code in (401, 403):
            raise RuntimeError(f"HTTP {resp.status_code}（X 登录态已失效或缺少 auth_token / ct0）")
        if resp.status_code == 429:
            raise RuntimeError("X 请求过于频繁，请稍后再试")
        if resp.status_code >= 400:
            raise RuntimeError(f"HTTP {resp.status_code}")
        return resp.json()
    raise RuntimeError(f"X 接口 {op_name} 返回 404")


def _extract_x_url(text):
    for m in URL_RE.finditer(text or ""):
        u = m.group(0).rstrip(".,;:!?)】」》\"'")
        if X_HOST_RE.search(u):
            return u
    return ""


def parse_x_target(text):
    """识别文本中的 X (Twitter) 主页或单条推文链接。"""
    raw = (text or "").strip()
    if not raw:
        return None

    m_internal = re.fullmatch(r"x_([A-Za-z0-9_]+)", raw)
    if m_internal:
        uname = m_internal.group(1)
        return {
            "platform": "x",
            "kind": "user",
            "id": uname,
            "username": uname,
            "url": f"{X_WEB}/{uname}",
        }

    url = _extract_x_url(raw)
    if not url:
        return None

    m_work = X_WORK_RE.search(url)
    if m_work:
        uname = m_work.group(1)
        tid = m_work.group(2)
        return {
            "platform": "x",
            "kind": "work",
            "id": tid,
            "username": "" if uname.lower() == "i" else uname,
            "url": f"{X_WEB}/{uname}/status/{tid}",
        }

    m_user = X_USER_RE.search(url)
    if m_user:
        uname = m_user.group(1)
        if uname.lower() not in _RESERVED_PATHS:
            return {
                "platform": "x",
                "kind": "user",
                "id": uname,
                "username": uname,
                "url": f"{X_WEB}/{uname}",
            }
    return None


def _orig_img_url(media_url):
    u = str(media_url or "").strip()
    if not u:
        return ""
    parsed = urllib.parse.urlparse(u)
    qs = urllib.parse.parse_qs(parsed.query)
    if "format" not in qs:
        ext = (parsed.path.rsplit(".", 1)[-1] if "." in parsed.path else "jpg").lower()
        if ext in ("jpg", "jpeg", "png", "webp"):
            qs["format"] = ["jpg" if ext == "jpeg" else ext]
    qs["name"] = ["orig"]
    new_query = urllib.parse.urlencode(qs, doseq=True)
    return urllib.parse.urlunparse(parsed._replace(query=new_query))


def _extract_tweet_result(node):
    if not isinstance(node, dict):
        return None
    if node.get("__typename") == "TweetWithVisibilityResults" and isinstance(node.get("tweet"), dict):
        node = node["tweet"]
    if not isinstance(node, dict):
        return None
    if not isinstance(node.get("legacy"), dict):
        return None
    return node


def _tweet_user_fields(tweet_node, fallback_user=None):
    fb = fallback_user or {}
    core = tweet_node.get("core") if isinstance(tweet_node.get("core"), dict) else {}
    ures = (core.get("user_results") or {}).get("result") if isinstance(core.get("user_results"), dict) else {}
    if isinstance(ures, dict) and ures.get("__typename") == "UserUnavailable":
        ures = {}
    uleg = ures.get("legacy") if isinstance(ures, dict) and isinstance(ures.get("legacy"), dict) else {}
    ucore = ures.get("core") if isinstance(ures, dict) and isinstance(ures.get("core"), dict) else {}
    uavatar = ures.get("avatar") if isinstance(ures, dict) and isinstance(ures.get("avatar"), dict) else {}
    uid = str((ures or {}).get("rest_id") or fb.get("uid") or "").strip()
    screen_name = str(uleg.get("screen_name") or ucore.get("screen_name") or fb.get("username") or "").strip()
    nickname = str(uleg.get("name") or ucore.get("name") or screen_name or fb.get("nickname") or "").strip() or "X用户"
    avatar = str(uavatar.get("image_url") or uleg.get("profile_image_url_https") or fb.get("avatar") or "").strip()
    if avatar:
        avatar = avatar.replace("_normal.", "_400x400.")
    return uid, screen_name, nickname, avatar


def normalize_x_tweet(tweet_result, fallback_user=None, allow_retweet=False):
    """把 X GraphQL tweet result 归一化为统一作品字典。"""
    node = _extract_tweet_result(tweet_result)
    if not node:
        return None
    legacy = node.get("legacy") or {}
    if not allow_retweet and isinstance(legacy.get("retweeted_status_result"), dict):
        return None

    tid = str(node.get("rest_id") or legacy.get("id_str") or "").strip()
    if not tid:
        return None

    ext = legacy.get("extended_entities") if isinstance(legacy.get("extended_entities"), dict) else {}
    ent = legacy.get("entities") if isinstance(legacy.get("entities"), dict) else {}
    media_list = ext.get("media") or ent.get("media") or []
    if not isinstance(media_list, list) or not media_list:
        return None

    img_urls = []
    vid_urls = []
    thumb_cover = ""
    for m in media_list:
        if not isinstance(m, dict):
            continue
        mtype = str(m.get("type") or "").lower()
        m_img = str(m.get("media_url_https") or m.get("media_url") or "").strip()
        if not thumb_cover and m_img:
            thumb_cover = m_img
        if mtype == "photo":
            if m_img:
                img_urls.append(_orig_img_url(m_img))
        elif mtype in ("video", "animated_gif"):
            variants = ((m.get("video_info") or {}).get("variants")) or []
            mp4s = [v for v in variants if isinstance(v, dict) and v.get("content_type") == "video/mp4" and v.get("url")]
            if mp4s:
                best = max(mp4s, key=lambda v: int(v.get("bitrate") or 0))
                vid_urls.append(str(best["url"]).strip())
            elif m_img:
                img_urls.append(_orig_img_url(m_img))

    downloads = img_urls + vid_urls
    if not downloads:
        return None

    ptype = "视频" if (vid_urls and not img_urls) else "图集"
    cover = img_urls[0] if img_urls else thumb_cover

    ts = 0
    create_time = ""
    raw_dt = str(legacy.get("created_at") or "").strip()
    if raw_dt:
        try:
            dt = datetime.strptime(raw_dt, "%a %b %d %H:%M:%S %z %Y").astimezone()
            ts = int(dt.timestamp())
            create_time = dt.strftime("%Y-%m-%d %H_%M_%S")
        except Exception:
            pass

    raw_text = str(legacy.get("full_text") or "").strip()
    note_txt = (((node.get("note_tweet") or {}).get("note_tweet_results") or {}).get("result") or {}).get("text")
    if note_txt:
        raw_text = str(note_txt).strip()
    desc = re.sub(r"\s*https://t\.co/[A-Za-z0-9]+$", "", raw_text)
    desc = re.sub(r"\s+", " ", desc).strip()[:120] or tid

    uid, screen_name, nickname, avatar = _tweet_user_fields(node, fallback_user=fallback_user)
    sec_uid = f"x_{screen_name or uid}"
    user_url = f"{X_WEB}/{screen_name}" if screen_name else ""
    note_url = f"{X_WEB}/{screen_name or 'i'}/status/{tid}"

    return {
        "platform": "x",
        "id": tid,
        "type": ptype,
        "desc": desc,
        "create_time": create_time,
        "create_timestamp": ts,
        "nickname": nickname,
        "username": screen_name,
        "uid": uid or screen_name,
        "sec_uid": sec_uid,
        "avatar": avatar,
        "cover": cover,
        "url": user_url,
        "note_url": note_url,
        "likes": int(legacy.get("favorite_count") or 0),
        "downloads": downloads,
        "count": len(downloads),
    }


def _collect_from_content(content, tweets_out, users_out):
    if not isinstance(content, dict):
        return ""
    etype = content.get("entryType") or ""
    if etype == "TimelineTimelineCursor" or content.get("cursorType") in ("Bottom", "ShowMore"):
        if content.get("cursorType") == "Bottom":
            return str(content.get("value") or "").strip()
        return ""
    ic = content.get("itemContent") if isinstance(content.get("itemContent"), dict) else {}
    if isinstance(ic.get("tweet_results"), dict):
        tr = ic["tweet_results"].get("result")
        if tr:
            tweets_out.append(tr)
    if isinstance(ic.get("user_results"), dict):
        ur = ic["user_results"].get("result")
        if ur:
            users_out.append(ur)
    for item in content.get("items") or []:
        if isinstance(item, dict):
            sub = item.get("item") if isinstance(item.get("item"), dict) else item
            sub_ic = sub.get("itemContent") if isinstance(sub.get("itemContent"), dict) else {}
            if isinstance(sub_ic.get("tweet_results"), dict):
                tr = sub_ic["tweet_results"].get("result")
                if tr:
                    tweets_out.append(tr)
            if isinstance(sub_ic.get("user_results"), dict):
                ur = sub_ic["user_results"].get("result")
                if ur:
                    users_out.append(ur)
    return ""


def _parse_timeline_entries(instructions):
    tweets_out = []
    users_out = []
    bottom_cursor = ""
    for inst in instructions or []:
        if not isinstance(inst, dict):
            continue
        itype = inst.get("type") or ""
        if itype == "TimelineAddEntries":
            for entry in inst.get("entries") or []:
                if not isinstance(entry, dict):
                    continue
                cur = _collect_from_content(entry.get("content"), tweets_out, users_out)
                if cur:
                    bottom_cursor = cur
        elif itype == "TimelineAddToModule":
            for item in inst.get("moduleItems") or []:
                if isinstance(item, dict):
                    sub = item.get("item") if isinstance(item.get("item"), dict) else item
                    sub_ic = sub.get("itemContent") if isinstance(sub.get("itemContent"), dict) else {}
                    if isinstance(sub_ic.get("tweet_results"), dict):
                        tr = sub_ic["tweet_results"].get("result")
                        if tr:
                            tweets_out.append(tr)
                    if isinstance(sub_ic.get("user_results"), dict):
                        ur = sub_ic["user_results"].get("result")
                        if ur:
                            users_out.append(ur)
        elif itype == "TimelineReplaceEntry":
            entry = inst.get("entry") if isinstance(inst.get("entry"), dict) else {}
            cur = _collect_from_content(entry.get("content"), tweets_out, users_out)
            if cur:
                bottom_cursor = cur
    return tweets_out, users_out, bottom_cursor


def _find_instructions(obj):
    if isinstance(obj, dict):
        if isinstance(obj.get("instructions"), list):
            return obj["instructions"]
        for v in obj.values():
            res = _find_instructions(v)
            if res is not None:
                return res
    elif isinstance(obj, list):
        for v in obj:
            res = _find_instructions(v)
            if res is not None:
                return res
    return None


def _x_discover_card(it):
    uname = it.get("username") or it.get("uid") or ""
    return {
        "platform": "x",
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


def fetch_x_user_info(username):
    """获取 X (Twitter) 博主基础资料（含 rest_id、nickname、avatar、粉丝数、是否已关注）。"""
    cookie, has_login, ck_dict = _get_x_cookie()
    if not cookie or not has_login:
        raise RuntimeError("请先在右上角「设置 → X (Twitter) Cookie」中填入 x.com 登录 Cookie（需含 auth_token 和 ct0）")

    uname = str(username or "").strip().lstrip("@")
    if uname.startswith("x_"):
        uname = uname[2:]
    if not uname:
        raise RuntimeError("缺少 X 用户名")

    resp = _x_graphql(
        "UserByScreenName",
        {"screen_name": uname, "withSafetyModeUserFields": True},
        cookie,
        ck_dict,
        referer=f"{X_WEB}/{uname}",
    )
    user = (((resp or {}).get("data") or {}).get("user") or {}).get("result") or {}
    if not isinstance(user, dict) or not user.get("rest_id"):
        raise RuntimeError("未找到该 X 博主（可能账号不存在、被冻结或 Cookie 已失效）")

    leg = user.get("legacy") if isinstance(user.get("legacy"), dict) else {}
    core = user.get("core") if isinstance(user.get("core"), dict) else {}
    av = user.get("avatar") if isinstance(user.get("avatar"), dict) else {}
    rel = user.get("relationship_perspectives") if isinstance(user.get("relationship_perspectives"), dict) else {}
    rc = user.get("relationship_counts") if isinstance(user.get("relationship_counts"), dict) else {}

    real_uname = str(leg.get("screen_name") or core.get("screen_name") or uname).strip()
    nickname = str(leg.get("name") or core.get("name") or real_uname).strip() or real_uname
    avatar = str(av.get("image_url") or leg.get("profile_image_url_https") or "").strip().replace("_normal.", "_400x400.")
    return {
        "uid": str(user["rest_id"]),
        "username": real_uname,
        "nickname": nickname,
        "avatar": avatar,
        "fans": int(leg.get("followers_count") or rc.get("followers") or 0),
        "followed": bool(leg.get("following") or rel.get("following")),
        "url": f"{X_WEB}/{real_uname}",
    }


def fetch_x_user_preview(identifier, cursor=""):
    """分页拉取 X 博主媒体推文供发现页预览。"""
    ident = str(identifier or "").strip()
    if ident.startswith("x_"):
        ident = ident[2:]
    if not ident:
        return {"ok": False, "message": "缺少 X 用户名", "items": []}

    cookie, has_login, ck_dict = _get_x_cookie()
    if not cookie or not has_login:
        return {
            "ok": False,
            "need_cookie": True,
            "message": "请先在右上角「设置 → X (Twitter) Cookie」中填入 x.com 登录 Cookie（需含 auth_token 和 ct0）",
            "items": [],
        }

    try:
        uinfo = fetch_x_user_info(ident)
    except Exception as exc:
        return {"ok": False, "message": str(exc), "items": []}

    variables = {
        "userId": uinfo["uid"],
        "count": 20,
        "includePromotedContent": False,
        "withClientEventToken": False,
        "withBirdwatchNotes": False,
        "withVoice": True,
        "withV2Timeline": True,
    }
    cur = str(cursor or "").strip()
    if cur:
        variables["cursor"] = cur

    try:
        resp = _x_graphql("UserMedia", variables, cookie, ck_dict, referer=f"{uinfo['url']}/media")
    except Exception as exc:
        return {"ok": False, "message": f"获取 X 博主媒体失败：{exc}", "items": []}

    insts = _find_instructions(resp) or []
    raw_tweets, _, next_cursor = _parse_timeline_entries(insts)
    out = []
    seen = set()
    for tr in raw_tweets:
        it = normalize_x_tweet(tr, fallback_user=uinfo, allow_retweet=False)
        if not it or it["id"] in seen:
            continue
        seen.add(it["id"])
        out.append(_x_discover_card(it))

    has_more = bool(out and next_cursor and next_cursor != cur)
    return {
        "ok": True,
        "items": out,
        "cursor": next_cursor,
        "has_more": has_more,
        "nickname": uinfo["nickname"],
        "avatar": uinfo["avatar"],
        "followed": uinfo["followed"],
        "user_id": uinfo["username"],
        "uid": uinfo["uid"],
        "user_url": uinfo["url"],
        "message": "" if out else "该博主暂无公开图片或视频推文",
    }


def fetch_x_discover_feed(category="for_you", cursor=""):
    """获取 X (Twitter) 发现页流（推荐、关注动态或按频道检索的高赞媒体推文）。"""
    cookie, has_login, ck_dict = _get_x_cookie()
    if not cookie or not has_login:
        return {
            "ok": False,
            "need_cookie": True,
            "message": "请先在右上角「设置 → X (Twitter) Cookie」中填入 x.com 登录 Cookie（需含 auth_token 和 ct0）",
            "items": [],
        }

    cat = (category or "for_you").strip().lower()
    if cat not in X_DISCOVER_CATEGORIES:
        cat = "for_you"
    cur = str(cursor or "").strip()

    try:
        if cat in ("for_you", "following"):
            op_name = "HomeTimeline" if cat == "for_you" else "HomeLatestTimeline"
            variables = {
                "count": 20,
                "includePromotedContent": False,
                "latestControlAvailable": True,
                "requestContext": "launch",
            }
            if cur:
                variables["cursor"] = cur
            resp = _x_graphql(op_name, variables, cookie, ck_dict, referer=f"{X_WEB}/home")
        else:
            raw_query = X_DISCOVER_CATEGORIES[cat][0]
            variables = {
                "rawQuery": raw_query,
                "count": 20,
                "querySource": "typed_query",
                "product": "Top",
            }
            if cur:
                variables["cursor"] = cur
            resp = _x_graphql("SearchTimeline", variables, cookie, ck_dict, referer=f"{X_WEB}/explore")
    except Exception as exc:
        return {"ok": False, "message": f"获取 X 发现内容失败：{exc}", "items": []}

    insts = _find_instructions(resp) or []
    raw_tweets, _, next_cursor = _parse_timeline_entries(insts)
    out = []
    seen = set()
    for tr in raw_tweets:
        it = normalize_x_tweet(tr, allow_retweet=False)
        if not it or it["id"] in seen:
            continue
        seen.add(it["id"])
        out.append(_x_discover_card(it))

    has_more = bool(next_cursor and next_cursor != cur)
    return {
        "ok": True,
        "items": out,
        "cursor": next_cursor,
        "has_more": has_more,
        "message": "" if out else "这一栏暂时没有含图片/视频的推文",
    }


def run_x_work_job(job, target):
    """解析单条 X 推文中的图片或视频。"""
    job["phase"] = "正在解析 X 推文…"
    cookie, has_login, ck_dict = _get_x_cookie()
    if not cookie or not has_login:
        job.update(
            running=False, status="error",
            message="请先在右上角「设置 → X (Twitter) Cookie」中填入 x.com 登录 Cookie（需含 auth_token 和 ct0）",
            phase="", done_at=time.time(),
        )
        return job

    tid = str(target.get("id") or "").strip()
    if not tid:
        job.update(running=False, status="error", message="无法识别推文 ID", phase="", done_at=time.time())
        return job

    try:
        resp = _x_graphql(
            "TweetDetail",
            {
                "focalTweetId": tid,
                "with_rux_injections": False,
                "rankingMode": "Relevance",
                "includePromotedContent": False,
                "withCommunity": True,
                "withQuickPromoteEligibilityTweetFields": True,
                "withBirdwatchNotes": True,
                "withVoice": True,
                "withV2Timeline": True,
            },
            cookie,
            ck_dict,
            referer=target.get("url") or X_WEB,
        )
    except Exception as exc:
        job.update(running=False, status="error", message=f"解析 X 推文失败：{exc}", phase="", done_at=time.time())
        return job

    insts = _find_instructions(resp) or []
    raw_tweets, _, _ = _parse_timeline_entries(insts)
    items = []
    for tr in raw_tweets:
        node = _extract_tweet_result(tr)
        if not node:
            continue
        if str(node.get("rest_id") or "") == tid or str((node.get("legacy") or {}).get("id_str") or "") == tid:
            it = normalize_x_tweet(node, allow_retweet=True)
            if it:
                items.append(it)
            break
    if not items and raw_tweets:
        it = normalize_x_tweet(raw_tweets[0], allow_retweet=True)
        if it:
            items.append(it)

    if not items:
        job.update(running=False, status="error", message="未在该推文中找到图片或视频", phase="", done_at=time.time())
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


def run_x_account_job(job, target, tab="post", recent_days=0):
    """分页拉取 X 博主全部（或最近 N 天）媒体推文。"""
    uname = str(target.get("username") or target.get("id") or "").strip()
    job["phase"] = "正在获取 X 博主信息…"
    cookie, has_login, ck_dict = _get_x_cookie()
    if not cookie or not has_login:
        job.update(
            running=False, status="error",
            message="请先在右上角「设置 → X (Twitter) Cookie」中填入 x.com 登录 Cookie（需含 auth_token 和 ct0）",
            phase="", done_at=time.time(),
        )
        return job

    try:
        uinfo = fetch_x_user_info(uname)
    except Exception as exc:
        job.update(running=False, status="error", message=str(exc), phase="", done_at=time.time())
        return job

    uid = uinfo["uid"]
    real_uname = uinfo["username"]
    nickname = uinfo["nickname"]
    sec_uid = f"x_{real_uname}"
    job["nickname"] = nickname

    cached, cache_complete = douk_api.load_account_cache(sec_uid, tab)
    items = list(cached or [])
    known = {x["id"]: x for x in items if x.get("id")}
    if items:
        job["count"] = len(items)

    cutoff_ts = 0
    if recent_days:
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
        job["phase"] = f"第 {page} 页：正在拉取 X 主页媒体…"
        variables = {
            "userId": uid,
            "count": 20,
            "includePromotedContent": False,
            "withClientEventToken": False,
            "withBirdwatchNotes": False,
            "withVoice": True,
            "withV2Timeline": True,
        }
        if cursor:
            variables["cursor"] = cursor

        try:
            resp = _x_graphql("UserMedia", variables, cookie, ck_dict, referer=f"{uinfo['url']}/media")
        except Exception as exc:
            reason = f"{exc}（已保留 {len(items)} 条缓存）" if items else str(exc)
            break

        insts = _find_instructions(resp) or []
        raw_tweets, _, next_cursor = _parse_timeline_entries(insts)
        if not raw_tweets:
            reached_end = True
            reason = "已拉到最后一页" if items else "该博主暂无公开媒体推文"
            break

        fresh = 0
        min_ts = 0
        for tr in raw_tweets:
            it = normalize_x_tweet(tr, fallback_user=uinfo, allow_retweet=False)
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
        job["note"] = f"第 {page} 页累计 {len(items)} 条含媒体推文"

        if cutoff_ts and min_ts and min_ts < cutoff_ts:
            reached_end = True
            reason = f"最近 {recent_days} 天共取回 {sum(1 for x in items if (x.get('create_timestamp') or 0) >= cutoff_ts)} 条推文"
            break

        if cached and cache_complete and fresh == 0:
            stall += 1
            if stall >= 2:
                reached_end = True
                reason = "已是最新" if not total_fresh else f"新增 {total_fresh} 条推文"
                break
        else:
            stall = 0

        if not next_cursor or next_cursor == cursor:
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
        message="" if out else (reason or "未获取到推文"),
        phase="", note="", waiting=0, done_at=time.time(),
    )
    return job


def _normalize_x_user_node(u):
    if not isinstance(u, dict):
        return None
    if u.get("__typename") == "UserUnavailable":
        return None
    leg = u.get("legacy") if isinstance(u.get("legacy"), dict) else {}
    core = u.get("core") if isinstance(u.get("core"), dict) else {}
    av = u.get("avatar") if isinstance(u.get("avatar"), dict) else {}
    rel = u.get("relationship_perspectives") if isinstance(u.get("relationship_perspectives"), dict) else {}
    rc = u.get("relationship_counts") if isinstance(u.get("relationship_counts"), dict) else {}
    pb = u.get("profile_bio") if isinstance(u.get("profile_bio"), dict) else {}
    uname = str(leg.get("screen_name") or core.get("screen_name") or u.get("screen_name") or "").strip()
    pk = str(u.get("rest_id") or u.get("id_str") or u.get("id") or "").strip()
    if not uname and not pk:
        return None
    nickname = str(leg.get("name") or core.get("name") or u.get("name") or uname).strip() or uname
    avatar = str(av.get("image_url") or leg.get("profile_image_url_https") or u.get("profile_image_url_https") or "").strip()
    if avatar:
        avatar = avatar.replace("_normal.", "_400x400.")
    sc = u.get("social_context") if isinstance(u.get("social_context"), dict) else {}
    followed = bool(leg.get("following") or rel.get("following") or sc.get("following"))
    desc = str(leg.get("description") or pb.get("description") or u.get("description") or "").strip()
    fans = int(leg.get("followers_count") or rc.get("followers") or u.get("followers_count") or 0)
    return {
        "platform": "x",
        "id": uname or pk,
        "uid": pk,
        "nickname": nickname,
        "avatar": avatar,
        "desc": desc or (f"@{uname}" if uname else ""),
        "fans": fans,
        "followed": followed,
        "user_url": f"{X_WEB}/{uname}" if uname else "",
    }


def search_x_users(keyword):
    """按关键词搜索 X (Twitter) 博主账号。"""
    kw = (keyword or "").strip()
    if not kw:
        return {"ok": False, "message": "请输入搜索关键词", "items": []}
    cookie, has_login, ck_dict = _get_x_cookie()
    if not cookie or not has_login:
        return {
            "ok": False,
            "need_cookie": True,
            "message": "请先在右上角「设置 → X (Twitter) Cookie」中填入 x.com 登录 Cookie（需含 auth_token 和 ct0）",
            "items": [],
        }

    items = []
    seen = set()
    try:
        resp = _x_graphql(
            "SearchTimeline",
            {"rawQuery": kw, "count": 20, "querySource": "typed_query", "product": "People"},
            cookie,
            ck_dict,
            referer=f"{X_WEB}/search?q={urllib.parse.quote(kw)}&f=user",
        )
        insts = _find_instructions(resp) or []
        _, raw_users, _ = _parse_timeline_entries(insts)
        for u in raw_users:
            nu = _normalize_x_user_node(u)
            if nu and nu["id"] not in seen:
                seen.add(nu["id"])
                items.append(nu)
    except Exception:
        pass

    if not items:
        try:
            url = (
                f"{X_WEB}/i/api/1.1/search/typeahead.json"
                f"?q={urllib.parse.quote(kw)}&src=search_box&result_type=users"
            )
            resp = _x_get(url, cookie, ck_dict, referer=f"{X_WEB}/explore")
            for u in (resp or {}).get("users") or []:
                nu = _normalize_x_user_node(u)
                if nu and nu["id"] not in seen:
                    seen.add(nu["id"])
                    items.append(nu)
        except Exception as exc:
            return {"ok": False, "message": f"搜索 X 博主失败：{exc}", "items": []}

    return {"ok": True, "items": items, "has_more": False}


def fetch_x_followings(cursor=""):
    """获取当前登录 X 账号关注的博主列表。"""
    cookie, has_login, ck_dict = _get_x_cookie()
    if not cookie or not has_login:
        return {
            "ok": False,
            "need_cookie": True,
            "message": "请先在右上角「设置 → X (Twitter) Cookie」中填入 x.com 登录 Cookie（需含 auth_token 和 ct0）",
            "items": [],
        }

    twid = urllib.parse.unquote(str(ck_dict.get("twid") or ""))
    m = re.search(r"u=(\d+)", twid)
    self_uid = m.group(1) if m else ""
    if not self_uid:
        return {
            "ok": False,
            "need_cookie": True,
            "message": "X Cookie 缺少 twid（当前账号 ID），请重新复制完整 Cookie",
            "items": [],
        }

    cur = str(cursor or "").strip()
    variables = {"userId": self_uid, "count": 20, "includePromotedContent": False}
    if cur:
        variables["cursor"] = cur
    try:
        resp = _x_graphql("Following", variables, cookie, ck_dict, referer=f"{X_WEB}/following")
    except Exception as exc:
        return {"ok": False, "message": f"获取 X 关注失败：{exc}", "items": []}

    insts = _find_instructions(resp) or []
    _, raw_users, next_cursor = _parse_timeline_entries(insts)
    items = []
    seen = set()
    for u in raw_users:
        nu = _normalize_x_user_node(u)
        if nu and nu["id"] not in seen:
            nu["followed"] = True
            seen.add(nu["id"])
            items.append(nu)

    return {
        "ok": True,
        "items": items,
        "cursor": next_cursor,
        "has_more": bool(items and next_cursor and next_cursor != cur),
    }


def follow_x_user(identifier, follow=True):
    """关注或取消关注 X (Twitter) 博主。"""
    ident = str(identifier or "").strip()
    if ident.startswith("x_"):
        ident = ident[2:]
    if not ident:
        return {"ok": False, "message": "缺少 X 用户标识"}
    cookie, has_login, ck_dict = _get_x_cookie()
    if not cookie or not has_login:
        return {
            "ok": False,
            "need_cookie": True,
            "message": "请先在右上角「设置 → X (Twitter) Cookie」中填入 x.com 登录 Cookie（需含 auth_token 和 ct0）",
        }
    uid = ident
    if not ident.isdigit():
        try:
            uid = fetch_x_user_info(ident)["uid"]
        except Exception as exc:
            return {"ok": False, "message": str(exc)}
    action = "create" if follow else "destroy"
    url = f"{X_WEB}/i/api/1.1/friendships/{action}.json"
    try:
        _x_post(url, cookie, ck_dict, data={"user_id": uid}, referer=f"{X_WEB}/i/user/{uid}")
    except Exception as exc:
        return {"ok": False, "message": f"{'关注' if follow else '取消关注'}失败：{exc}"}
    return {"ok": True, "followed": bool(follow)}
