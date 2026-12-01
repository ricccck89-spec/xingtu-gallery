# -*- coding: utf-8 -*-
r"""DouK-Lite 核心功能、安全边界与实况转换测试。

用法（在 DouK-Lite 目录下）：
    python\python.exe tests\test_core.py
"""
import json
import sys
import tempfile
import threading
import urllib.error
import urllib.request
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(APP))

from douk_lite import comfy_batch, config, douk_api, downloader, gallery, http_server, media, state, xhs_api  # noqa: E402


def main():
    # 1. 作品归组正则边界
    assert gallery._post_group_key("IMG_0001") == "IMG_0001"
    assert gallery._post_group_key("IMG_0002") == "IMG_0002"
    assert gallery._post_group_key("2024-01-06 18.40.17-视频-昵称-vlog_2025") == "2024-01-06 18.40.17-视频-昵称-vlog_2025"
    assert gallery._post_group_key("2024-01-06 18.40.17-图集-昵称-标题_1") == "2024-01-06 18.40.17-图集-昵称-标题"
    assert gallery._post_group_key("2024-01-06 18.40.17-实况-昵称-标题_2") == "2024-01-06 18.40.17-实况-昵称-标题"

    # 2. 路径白名单校验
    assert config.validate_root("")[0] is None
    assert config.validate_root(str(config.APP_DIR))[0] is None
    assert config.validate_root(str(config.WEB_DIR))[0] is None
    sample_root = r"E:\Files\pics" if sys.platform == "win32" else str(Path(tempfile.gettempdir()) / "pics")
    assert config.validate_root(sample_root)[0] == sample_root

    # 3. scan_live 跳过 截帧 与 LivePhotos
    td = Path(tempfile.mkdtemp(prefix="douk_core_test_"))
    (td / "博主A").mkdir()
    (td / "博主A" / "2025-01-01 10.00.00-实况-博主A-测试.mp4").write_bytes(b"00")
    (td / "截帧" / "博主A").mkdir(parents=True)
    (td / "截帧" / "博主A" / "2025-01-01 10.00.00-实况-博主A-测试.mp4").write_bytes(b"00")
    (td / "LivePhotos").mkdir()
    (td / "LivePhotos" / "2025-01-01 10.00.00-实况-博主A-测试.mp4").write_bytes(b"00")
    live_items, _ = media.scan_live(td)
    assert len(live_items) == 1 and "截帧" not in live_items[0]["rel"]

    # 4. gallery_payload 排序与缓存
    (td / "自制").mkdir()
    (td / "自制" / "IMG_0001.jpg").write_bytes(b"\xff\xd8\xff\xe0" + b"x" * 100)
    (td / "自制" / "IMG_0002.jpg").write_bytes(b"\xff\xd8\xff\xe0" + b"x" * 500)
    old_cfg_file = config.CONFIG_FILE
    old_creators_file = config.CREATORS_FILE
    config.CONFIG_FILE = td / "config.json"
    config.CREATORS_FILE = td / "creators.json"
    config.save_config({**config.DEFAULT_CONFIG, "root": str(td)})
    state.invalidate_library()

    g1 = gallery.gallery_payload(folder="自制", sort="largest")
    assert g1["counts"]["filtered"] == 2
    assert g1["posts"][0]["key"] == "IMG_0002"
    g2 = gallery.gallery_payload(folder="自制", sort="newest")
    assert len(g2["posts"]) == 2

    # 5. HTTP 同源拦截 + 删除越权拦截
    httpd = http_server.QuietThreadingHTTPServer(("127.0.0.1", 0), http_server.Handler)
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    try:
        req = urllib.request.Request(
            f"http://127.0.0.1:{port}/api/settings",
            data=b'{"workers":2}',
            headers={"Content-Type": "application/json", "Origin": "https://evil.example"},
            method="POST",
        )
        try:
            urllib.request.urlopen(req, timeout=5)
            assert False, "Expected 403 for cross-origin POST"
        except urllib.error.HTTPError as exc:
            assert exc.code == 403

        req2 = urllib.request.Request(
            f"http://127.0.0.1:{port}/api/post/delete",
            data=json.dumps({"paths": [str(config.APP_DIR / "server.py")]}).encode(),
            headers={"Content-Type": "application/json", "Origin": f"http://127.0.0.1:{port}"},
            method="POST",
        )
        try:
            urllib.request.urlopen(req2, timeout=5)
            assert False, "Expected 403 for deleting outside root"
        except urllib.error.HTTPError as exc:
            assert exc.code == 403
    finally:
        httpd.shutdown()
        httpd.server_close()
        config.CONFIG_FILE = old_cfg_file
        config.CREATORS_FILE = old_creators_file
        state.invalidate_library()

    # 6. 实况照片端到端转换
    tools = config.tool_status()
    assert tools["ffmpeg"] and tools["exiftool"] and tools["heic"]
    src = td / "2026-11-18 12.00.00-实况-测试-demo.mp4"
    out = td / "live_out"
    out.mkdir()
    config.run_tool([
        tools["ffmpeg"], "-y", "-hide_banner", "-loglevel", "error",
        "-f", "lavfi", "-i", "color=c=blue:s=320x240:d=1.5",
        "-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono", "-t", "1.5",
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", str(src),
    ], timeout=30)
    rec = media.convert_live_one(src, out, "demo", tools["ffmpeg"], tools["exiftool"])
    assert Path(rec["still"]).exists() and Path(rec["still"]).stat().st_size > 0
    assert Path(rec["mov"]).exists() and Path(rec["mov"]).stat().st_size > 0

    # 7. Cookie 字典与字符串转换
    assert config.cookie_header({"a": "1", "b": "2", "empty": ""}) == "a=1; b=2"
    assert config.cookie_header("  k=v; x=y  ") == "k=v; x=y"
    assert config.cookie_header(None) == ""

    # 8. 配置缓存刷新 + item_exists 查重 + /api/works/items exists 标注
    td2 = Path(tempfile.mkdtemp(prefix="douk_core_test2_"))
    old_cfg_file = config.CONFIG_FILE
    config.CONFIG_FILE = td2 / "config.json"
    config.save_config({**config.DEFAULT_CONFIG, "root": str(td2), "folder_template": "{nickname}"})
    assert config.load_config()["root"] == str(td2)
    config.save_config({**config.DEFAULT_CONFIG, "root": str(td2), "folder_template": "{nickname}", "workers": 5})
    assert config.load_config()["workers"] == 5

    creator_dir = td2 / "测试作者"
    (creator_dir / "视频").mkdir(parents=True)
    (creator_dir / "视频" / "2026-11-18 10.00.00-视频-测试作者-单条.mp4").write_bytes(b"ftyp" + b"0" * 32)
    (creator_dir / "2026-11-18 11_00_00-图集-测试作者-双图_1.jpg").write_bytes(b"\xff\xd8\xff\xe0" + b"0" * 32)
    (creator_dir / "2026-11-18 11_00_00-图集-测试作者-双图_2.jpg").write_bytes(b"\xff\xd8\xff\xe0" + b"0" * 32)

    it_vid = {
        "id": "w1", "type": "视频", "desc": "单条", "create_time": "2026-11-18 10:00:00",
        "nickname": "测试作者", "uid": "1", "sec_uid": "S1", "downloads": ["http://x/1"],
    }
    it_img = {
        "id": "w2", "type": "图集", "desc": "双图", "create_time": "2026-11-18 11:00:00",
        "nickname": "测试作者", "uid": "1", "sec_uid": "S1", "downloads": ["http://x/1", "http://x/2"],
    }
    it_miss = {
        "id": "w3", "type": "视频", "desc": "未下", "create_time": "2026-11-18 12:00:00",
        "nickname": "测试作者", "uid": "1", "sec_uid": "S1", "downloads": ["http://x/3"],
    }
    assert downloader.item_exists(td2, it_vid) is True
    assert downloader.item_exists(td2, it_img) is True
    assert downloader.item_exists(td2, it_miss) is False
    assert downloader.item_download_status(td2, it_vid) == "all"
    assert downloader.item_download_status(td2, it_img) == "all"
    assert downloader.item_download_status(td2, it_miss) == "none"

    it_partial = {
        "id": "w4", "type": "图集", "desc": "部分图", "create_time": "2026-11-18 11:30:00",
        "nickname": "测试作者", "uid": "1", "sec_uid": "S1", "downloads": ["http://x/1", "http://x/2", "http://x/3"],
    }
    (creator_dir / "2026-11-18 11_30_00-图集-测试作者-部分图_1.jpg").write_bytes(b"\xff\xd8\xff\xe0" + b"0" * 32)
    assert downloader.item_download_status(td2, it_partial) == "partial"
    assert downloader.item_exists(td2, it_partial) is False
    marked = http_server._mark_discover_exists({"ok": True, "items": [it_vid, it_partial, it_miss]})
    by_marked = {x["id"]: x for x in marked["items"]}
    assert by_marked["w1"]["download_state"] == "all" and by_marked["w1"]["exists"] is True
    assert by_marked["w4"]["download_state"] == "partial" and by_marked["w4"]["exists"] is False
    assert by_marked["w3"]["download_state"] == "none" and by_marked["w3"]["exists"] is False

    # 9. _jobs 快照隔离 + /api/works/items 返回 exists + scan_frame_videos limit 排序截断
    jid = "test_job_1"
    state.set_job(jid, {"id": jid, "running": False, "target_kind": "user", "tab": "post",
                        "items": {"a": {"status": "pending"}}})
    snap = state.get_job_snapshot(jid)
    snap["items"]["a"]["status"] = "mutated"
    assert state.get_job_snapshot(jid)["items"]["a"]["status"] == "pending"
    state.remember_parse(jid, [it_vid, it_partial, it_miss])

    httpd2 = http_server.QuietThreadingHTTPServer(("127.0.0.1", 0), http_server.Handler)
    port2 = httpd2.server_address[1]
    threading.Thread(target=httpd2.serve_forever, daemon=True).start()
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port2}/api/works/items?id={jid}", timeout=5) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
            by_id = {x["id"]: x for x in payload["items"]}
            assert by_id["w1"]["exists"] is True and by_id["w1"]["download_state"] == "all"
            assert by_id["w4"]["exists"] is False and by_id["w4"]["download_state"] == "partial"
            assert by_id["w3"]["exists"] is False and by_id["w3"]["download_state"] == "none"
    finally:
        httpd2.shutdown()
        httpd2.server_close()

    # 10. 局部失效缓存与视频扫描排序
    (td2 / "另一作者").mkdir()
    (td2 / "另一作者" / "a.jpg").write_bytes(b"\xff\xd8\xff\xe0" + b"1" * 20)
    state.invalidate_library()
    gallery.creator_dir_info(td2, folder_name="测试作者")
    gallery.creator_dir_info(td2, folder_name="另一作者")
    assert len(state._lib_cache) == 2
    state.invalidate_library("测试作者")
    assert any(Path(k).name == "另一作者" for k in state._lib_cache)
    assert not any(Path(k).name == "测试作者" for k in state._lib_cache)

    vids = media.scan_frame_videos(td2, refresh=True, limit=1)
    assert len(vids) == 1
    config.CONFIG_FILE = old_cfg_file
    state.invalidate_library()

    # 11. 小红书链接识别、作品归一化与博主记忆
    t_user = douk_api.parse_target("https://www.xiaohongshu.com/user/profile/59d8cb33de5fb4696bf17217?xsec_token=abc")
    assert t_user and t_user["platform"] == "xhs" and t_user["kind"] == "user"
    assert t_user["id"] == "59d8cb33de5fb4696bf17217" and t_user["xsec_token"] == "abc"

    t_note = douk_api.parse_target("看这个 https://www.xiaohongshu.com/explore/66aabbccdd11223344556677?xsec_token=tok")
    assert t_note and t_note["platform"] == "xhs" and t_note["kind"] == "work"
    assert t_note["id"] == "66aabbccdd11223344556677"

    t_pnote = douk_api.parse_target("https://www.rednote.com/user/profile/59d8cb33de5fb4696bf17217/66aabbccdd11223344556677")
    assert t_pnote and t_pnote["platform"] == "xhs" and t_pnote["kind"] == "work"
    assert t_pnote["id"] == "66aabbccdd11223344556677"

    t_internal = douk_api.parse_target("xhs_59d8cb33de5fb4696bf17217")
    assert t_internal and t_internal["platform"] == "xhs" and t_internal["kind"] == "user"

    n_vid = xhs_api.normalize_xhs_note({
        "note_id": "n1", "type": "video", "title": "测试视频", "desc": "正文",
        "time": 1700000000000,
        "user": {"user_id": "u1", "nickname": "小红书博主"},
        "video": {"consumer": {"origin_video_key": "abc/vid.mp4"}},
        "image_list": [{"url_default": "https://sns-img-bd.xhscdn.com/00/11/22/33/44/cover!nd_dft"}],
    })
    assert n_vid["type"] == "视频" and n_vid["sec_uid"] == "xhs_u1"
    assert n_vid["downloads"] == ["https://sns-video-bd.xhscdn.com/abc/vid.mp4"]

    n_live = xhs_api.normalize_xhs_note({
        "noteId": "n2", "type": "normal", "title": "实况图",
        "time": 1700000000000,
        "user": {"userId": "u1", "nickname": "小红书博主"},
        "imageList": [{
            "fileId": "img_tok_1",
            "livePhoto": True,
            "stream": {"h264": [{"masterUrl": "http://sns-video-bd.xhscdn.com/live1.mp4"}]},
        }],
    })
    assert n_live["type"] == "实况"
    assert n_live["downloads"] == [
        "https://sns-video-bd.xhscdn.com/live1.mp4",
        "https://sns-img-bd.xhscdn.com/img_tok_1",
    ]

    cookies_dict, cookie_str, has_sess = xhs_api._ensure_cookies("a1=testa1; web_session=sess123")
    assert has_sess is True and "webId=" in cookie_str and cookies_dict["a1"] == "testa1"

    tsv_cookie = "a1\tmya1\t.xiaohongshu.com\nacw_tc\tshort\twww.xiaohongshu.com\nweb_session\tmysess\t.xiaohongshu.com"
    parsed_tsv = xhs_api.parse_cookie_dict(tsv_cookie)
    assert parsed_tsv == {"a1": "mya1", "web_session": "mysess"}

    json_cookie = json.dumps([{"name": "web_session", "value": "jsess"}, {"name": "sec_poison_id", "value": "skip"}])
    assert xhs_api.parse_cookie_dict(json_cookie) == {"web_session": "jsess"}

    # 12. 微博链接识别与作品归一化
    from douk_lite import dedup, weibo_api
    wb_w1 = douk_api.parse_target("https://weibo.com/2265830070/O8DM0BLLm")
    assert wb_w1 and wb_w1["platform"] == "weibo" and wb_w1["kind"] == "work" and wb_w1["id"] == "O8DM0BLLm"
    wb_w2 = douk_api.parse_target("https://m.weibo.cn/detail/5020595169001740")
    assert wb_w2 and wb_w2["platform"] == "weibo" and wb_w2["kind"] == "work" and wb_w2["id"] == "5020595169001740"
    wb_u1 = douk_api.parse_target("https://weibo.com/u/2265830070?from=feed")
    assert wb_u1 and wb_u1["platform"] == "weibo" and wb_u1["kind"] == "user" and wb_u1["id"] == "2265830070"
    wb_u2 = douk_api.parse_target("https://weibo.com/2265830070")
    assert wb_u2 and wb_u2["platform"] == "weibo" and wb_u2["kind"] == "user" and wb_u2["id"] == "2265830070"
    wb_u3 = douk_api.parse_target("https://weibo.com/n/%E6%9D%8E%E9%97%BD%E8%BD%A9")
    assert wb_u3 and wb_u3["platform"] == "weibo" and wb_u3["kind"] == "user" and wb_u3["screen_name"] == "李闽轩"
    wb_u4 = douk_api.parse_target("wb_2265830070")
    assert wb_u4 and wb_u4["platform"] == "weibo" and wb_u4["kind"] == "user" and wb_u4["id"] == "2265830070"

    wb_img = weibo_api.normalize_weibo_item({
        "idstr": "5020595169001740",
        "mblogid": "O8DM0BLLm",
        "created_at": "Sun Apr 07 18:43:48 +0800 2024",
        "text_raw": "今日穿搭分享 http://t.cn/A6nqzsFe",
        "user": {"idstr": "2265830070", "screen_name": "测试博主"},
        "pic_ids": ["p1", "p2"],
        "pic_infos": {
            "p1": {"type": "pic", "largest": {"url": "https://wx4.sinaimg.cn/large/p1.jpg", "width": 1000, "height": 1500}},
            "p2": {"type": "gif", "largest": {"url": "https://wx4.sinaimg.cn/large/p2.gif", "width": 600, "height": 600}},
        },
    })
    assert wb_img["platform"] == "weibo" and wb_img["type"] == "图集" and wb_img["sec_uid"] == "wb_2265830070"
    assert wb_img["downloads"] == ["https://wx4.sinaimg.cn/large/p1.jpg", "https://wx4.sinaimg.cn/large/p2.gif"]

    wb_live = weibo_api.normalize_weibo_item({
        "idstr": "5020595169001741",
        "created_at": "Sun Apr 07 18:43:48 +0800 2024",
        "text_raw": "实况测试",
        "user": {"idstr": "2265830070", "screen_name": "测试博主"},
        "pic_ids": ["lp1"],
        "pic_infos": {
            "lp1": {"type": "livephoto", "video": "https://livephoto.us.sinaimg.cn/lp1.mov", "largest": {"url": "https://wx4.sinaimg.cn/large/lp1.jpg", "width": 800, "height": 1000}},
        },
    })
    assert wb_live["type"] == "实况"
    assert wb_live["downloads"] == ["https://livephoto.us.sinaimg.cn/lp1.mov", "https://wx4.sinaimg.cn/large/lp1.jpg"]

    wb_vid = weibo_api.normalize_weibo_item({
        "idstr": "5020595169001742",
        "created_at": "Sun Apr 07 18:43:48 +0800 2024",
        "text_raw": "视频测试",
        "user": {"idstr": "2265830070", "screen_name": "测试博主"},
        "page_info": {"type": "11", "media_info": {"playback_list": [
            {"play_info": {"bitrate": 500, "url": "https://f.video.weibocdn.com/sd.mp4"}},
            {"play_info": {"bitrate": 2000, "url": "https://f.video.weibocdn.com/hd.mp4"}},
        ]}},
    })
    assert wb_vid["type"] == "视频" and wb_vid["downloads"] == ["https://f.video.weibocdn.com/hd.mp4"]

    # 13. 多平台博主聚合 & 内容查重（dHash、日期、数量、分辨率）
    from PIL import Image, ImageDraw
    td3 = Path(tempfile.mkdtemp(prefix="douk_agg_dedup_"))
    old_cfg_file2 = config.CONFIG_FILE
    old_creators_file2 = config.CREATORS_FILE
    config.CONFIG_FILE = td3 / "config.json"
    config.CREATORS_FILE = td3 / "creators.json"
    config.save_config({**config.DEFAULT_CONFIG, "root": str(td3)})
    state.invalidate_library()

    dy_dir = td3 / "李闽轩_抖音"
    wb_dir = td3 / "李闽轩_微博"
    dy_dir.mkdir()
    wb_dir.mkdir()

    # 生成两张内容相同的图（不同分辨率/压缩率）与一张完全不同的图
    im_hi = Image.new("RGB", (600, 800), (240, 200, 180))
    dr_hi = ImageDraw.Draw(im_hi)
    dr_hi.rectangle([60, 100, 320, 620], fill=(30, 80, 190))
    dr_hi.ellipse([260, 220, 540, 700], fill=(220, 40, 90))
    p_hi = dy_dir / "2026-11-20 12.00.00-图集-李闽轩-海边日常_1.jpg"
    im_hi.save(p_hi, quality=95)

    im_lo = im_hi.resize((300, 400))
    p_lo = wb_dir / "2026-11-21 09.30.00-图集-李闽轩-海边日记_1.jpg"
    im_lo.save(p_lo, quality=70)

    im_diff = Image.new("RGB", (600, 800), (15, 25, 35))
    dr_diff = ImageDraw.Draw(im_diff)
    dr_diff.polygon([(10, 790), (300, 40), (590, 790)], fill=(230, 230, 40))
    p_diff = wb_dir / "2026-11-22 18.00.00-图集-李闽轩-独有微博_1.jpg"
    im_diff.save(p_diff, quality=90)

    assert dedup.hamming_distance(dedup.compute_dhash(p_hi), dedup.compute_dhash(p_lo)) <= 6
    assert dedup.hamming_distance(dedup.compute_dhash(p_hi), dedup.compute_dhash(p_diff)) > 10

    dedup.record_post_meta(dy_dir, "2026-11-20 12.00.00-图集-李闽轩-海边日常", {
        "platform": "douyin", "id": "dy1", "sec_uid": "MS4_dy", "create_time": "2026-11-20 12:00:00",
        "type": "图集", "desc": "海边日常",
    }, [p_hi])
    dedup.record_post_meta(wb_dir, "2026-11-21 09.30.00-图集-李闽轩-海边日记", {
        "platform": "weibo", "id": "wb1", "sec_uid": "wb_12345", "create_time": "2026-11-21 09:30:00",
        "type": "图集", "desc": "海边日记",
    }, [p_lo])
    dedup.record_post_meta(wb_dir, "2026-11-22 18.00.00-图集-李闽轩-独有微博", {
        "platform": "weibo", "id": "wb2", "sec_uid": "wb_12345", "create_time": "2026-11-22 18:00:00",
        "type": "图集", "desc": "独有微博",
    }, [p_diff])

    douk_api.save_creators([
        {"sec_uid": "MS4_dy", "uid": "1001", "nickname": "李闽轩/", "platform": "douyin", "folder": "李闽轩_抖音", "group": "李闽轩", "target_folder": "李闽轩_抖音"},
        {"sec_uid": "wb_12345", "uid": "12345", "nickname": "李闽轩", "platform": "weibo", "folder": "李闽轩_微博", "group": "李闽轩", "target_folder": "李闽轩_抖音"},
    ])
    state.invalidate_library()

    agg_creators = gallery.creators_payload()
    assert len(agg_creators) == 1 and agg_creators[0]["group"] == "李闽轩"
    assert set(agg_creators[0]["platforms"]) == {"douyin", "weibo"}
    assert agg_creators[0]["posts"] == 3

    gp_all = gallery.gallery_payload(folder="李闽轩", refresh=True)
    assert gp_all["counts"]["filtered"] == 3
    gp_wb = gallery.gallery_payload(folder="李闽轩", platform="weibo")
    assert gp_wb["counts"]["filtered"] == 2 and all(p["platform"] == "weibo" for p in gp_wb["posts"])

    # 下载前不做宽泛启发式误判，必须等实际文件落盘后再比对
    pre_dup = dedup.check_item_duplicate(td3, {
        "platform": "xhs", "id": "xhs99", "type": "图集", "desc": "海边日常打卡",
        "create_time": "2026-11-20 15:00:00", "downloads": ["https://example.com/1.jpg"], "image_count": 1,
    }, [dy_dir, wb_dir])
    assert pre_dup is None

    # 下载时视觉查重：低清重复保留旧图，更高清允许保留
    dl_dup_lo = dedup.check_downloaded_file_duplicate(p_lo, {
        "platform": "xhs", "id": "xhs99", "type": "图集", "create_time": "2026-11-20 15:00:00", "downloads": ["https://example.com/1.jpg"],
    }, [dy_dir])
    assert dl_dup_lo and dl_dup_lo["is_dup"] and dl_dup_lo["keep_existing"] is True

    # 画廊聚合查重审查
    scan_res = dedup.scan_creator_duplicates(td3, [dy_dir, wb_dir], {"李闽轩_抖音": "douyin", "李闽轩_微博": "weibo"})
    assert scan_res["ok"] and len(scan_res["groups"]) == 1
    assert scan_res["groups"][0]["items"][0]["folder"] == "李闽轩_抖音"
    assert scan_res["groups"][0]["items"][0]["recommended_keep"] is True

    config.CONFIG_FILE = old_cfg_file2
    config.CREATORS_FILE = old_creators_file2
    state.invalidate_library()

    # 14. 微博发现频道映射与关注动态登录校验
    assert "beauty" in weibo_api.WEIBO_DISCOVER_CHANNELS and "friends" in weibo_api.WEIBO_DISCOVER_CHANNELS
    old_cfg_file3 = config.CONFIG_FILE
    td4 = Path(tempfile.mkdtemp(prefix="douk_wb_feed_"))
    config.CONFIG_FILE = td4 / "config.json"
    config.save_config({**config.DEFAULT_CONFIG, "weibo_cookie": ""})
    wb_fr = weibo_api.fetch_weibo_discover_feed("friends")
    assert wb_fr["ok"] is False and wb_fr.get("need_cookie") is True
    config.CONFIG_FILE = old_cfg_file3

    # 15. 多格式 Cookie 自动识别与格式化
    wb_tsv = (
        "Name\tValue\tDomain\tPath\tExpires\n"
        "_s_tentry\tweibo.com\t.weibo.com\t/\t会话\n"
        "SUB\tdummy_sub_val\t.weibo.com\t/\t2027-01-01\n"
        "XSRF-TOKEN\tdummy_xsrf\tweibo.com\t/\t会话\n"
    )
    hdr_tsv, dict_tsv = xhs_api.format_cookie_header(wb_tsv)
    assert dict_tsv == {"_s_tentry": "weibo.com", "SUB": "dummy_sub_val", "XSRF-TOKEN": "dummy_xsrf"}
    assert "SUB=dummy_sub_val" in hdr_tsv and "XSRF-TOKEN=dummy_xsrf" in hdr_tsv

    netscape_txt = (
        "# Netscape HTTP Cookie File\n"
        ".weibo.com\tTRUE\t/\tTRUE\t1800000000\tSUB\tdummy_ns_sub\n"
        "weibo.com\tFALSE\t/\tFALSE\t1800000000\tXSRF-TOKEN\tdummy_ns_xsrf\n"
    )
    assert xhs_api.parse_cookie_dict(netscape_txt) == {"SUB": "dummy_ns_sub", "XSRF-TOKEN": "dummy_ns_xsrf"}
    assert xhs_api.parse_cookie_dict("Cookie: SUB=abc; XSRF-TOKEN=xyz") == {"SUB": "abc", "XSRF-TOKEN": "xyz"}
    assert xhs_api.parse_cookie_dict('{"SUB": "j_sub", "SUBP": "j_subp"}') == {"SUB": "j_sub", "SUBP": "j_subp"}

    # 16. Cookie 配置文件导出与导入
    orig_cfg_file = config.CONFIG_FILE
    orig_set_file = config.SETTINGS_FILE
    try:
        with tempfile.TemporaryDirectory() as ck_td:
            ck_dir = Path(ck_td)
            config.CONFIG_FILE = ck_dir / "config.json"
            config.SETTINGS_FILE = ck_dir / "settings.json"
            config.save_config({
                **config.DEFAULT_CONFIG,
                "xhs_cookie": "web_session=ws1; a1=a1v",
                "weibo_cookie": "SUB=wb1",
                "ig_cookie": "sessionid=ig1",
                "x_cookie": "auth_token=xt1; ct0=xc1",
            })
            config._save_app_cookie({"sessionid": "dy1", "ttwid": "tw1"})
            exported = config.export_cookies_bundle()
            assert exported["version"] == 1
            assert exported["cookies"]["xhs_cookie"] == "web_session=ws1; a1=a1v"
            assert exported["cookies"]["douyin_cookie"] == {"sessionid": "dy1", "ttwid": "tw1"}

            # 清空后从导出文件结构重新导入
            config.save_config(dict(config.DEFAULT_CONFIG))
            config._save_app_cookie({})
            imp = config.import_cookies_bundle(
                exported,
                format_cookie_fn=xhs_api.format_cookie_header,
                parse_cookie_fn=xhs_api.parse_cookie_dict,
            )
            assert imp["ok"] is True
            assert set(imp["updated"]) == {"xhs_cookie", "weibo_cookie", "ig_cookie", "x_cookie", "douyin_cookie"}
            reloaded = config.load_config()
            assert "web_session=ws1" in reloaded["xhs_cookie"]
            assert reloaded["weibo_cookie"] == "SUB=wb1"
            assert config.read_app_settings()["cookie"] == {"sessionid": "dy1", "ttwid": "tw1"}
    finally:
        config.CONFIG_FILE = orig_cfg_file
        config.SETTINGS_FILE = orig_set_file
        with config._json_cache_lock:
            config._json_cache.clear()

    # 17. 画廊工作流成品 source_path 匹配（Before & After 对比依据）
    with tempfile.TemporaryDirectory() as g_td:
        g_root = Path(g_td)
        creator_dir = g_root / "测试博主_发布作品"
        comfy_dir = g_root / config.COMFY_DIR / "测试博主_发布作品"
        creator_dir.mkdir(parents=True)
        comfy_dir.mkdir(parents=True)
        img1 = creator_dir / "2026-01-01 12_00_00-图集-测试_1.jpg"
        img2 = creator_dir / "2026-01-01 12_00_00-图集-测试_2.jpg"
        img1.write_bytes(b"orig1")
        img2.write_bytes(b"orig2")
        c1 = comfy_dir / "2026-01-01 12_00_00-图集-测试_1_comfy.png"
        c1_v2 = comfy_dir / "2026-01-01 12_00_00-图集-测试_1_comfy_2.png"
        c2 = comfy_dir / "2026-01-01 12_00_00-图集-测试_2_00001_.png"
        c1.write_bytes(b"comfy1")
        c1_v2.write_bytes(b"comfy1v2")
        c2.write_bytes(b"comfy2")
        posts, _, _ = gallery.scan_creator_posts(creator_dir)
        assert len(posts) == 1
        by_name = {item["name"]: item for item in posts[0]["comfy"]}
        assert by_name[c1.name]["source_path"] == str(img1)
        assert by_name[c1_v2.name]["source_path"] == str(img1)
        assert by_name[c2.name]["source_path"] == str(img2)

    # 18. 小红书笔记缺少 user 字段时通过 hint 回填作者信息，避免落入“未知作者”
    xhs_no_user = xhs_api.normalize_xhs_note(
        {"note_id": "n_missing_user", "title": "测试", "type": "normal", "time": 1783064003000},
        user_id_hint="5edb8fbd0000000001003581",
        nickname_hint="鞠婧祎_Official",
    )
    assert xhs_no_user["uid"] == "5edb8fbd0000000001003581"
    assert xhs_no_user["sec_uid"] == "xhs_5edb8fbd0000000001003581"
    assert xhs_no_user["nickname"] == "鞠婧祎_Official"

    # 19. 博主自定义封面优先级测试
    with tempfile.TemporaryDirectory() as cv_td:
        cv_file = Path(cv_td) / "chosen.jpg"
        cv_file.write_bytes(b"img")
        assert gallery._resolve_custom_cover([{"custom_cover": str(cv_file)}]) == str(cv_file)
        assert gallery._resolve_custom_cover([{"custom_cover": str(Path(cv_td) / "missing.jpg")}]) == ""

    # 20. 微博主页混入他人赞过/推荐/推广博文过滤
    assert weibo_api._is_target_weibo_post({"user": {"idstr": "6323939607"}}, "6323939607") is True
    assert weibo_api._is_target_weibo_post({"user": {"idstr": "5360410020"}, "title": {"text": "她2024-04-04赞过的微博(3)"}}, "6323939607") is False
    assert weibo_api._is_target_weibo_post({"user": {"idstr": "6323939607"}, "title": {"text": "她赞过的微博"}}, "6323939607") is False
    assert weibo_api._is_target_weibo_post({"user": {"idstr": "6323939607"}, "promotion": {"ad": 1}}, "6323939607") is False

    # 21. 删除画廊及全部作品（包含博主目录、截帧/ComfyUI 子目录与名单记录）
    with tempfile.TemporaryDirectory() as del_td:
        del_root = Path(del_td)
        c_dir = del_root / "测试删除博主_发布作品"
        f_dir = del_root / config.FRAME_DIR / "测试删除博主_发布作品"
        cm_dir = del_root / config.COMFY_DIR / "测试删除博主_发布作品"
        for d in (c_dir, f_dir, cm_dir):
            d.mkdir(parents=True)
            (d / "sample.jpg").write_bytes(b"x")
        orig_cf = config.CREATORS_FILE
        orig_recycle = gallery.media.recycle_files
        recycled_paths = []
        try:
            config.CREATORS_FILE = del_root / "creators.json"
            douk_api.save_creators([
                {"sec_uid": "sec_del_1", "nickname": "测试删除博主", "folder": c_dir.name},
                {"sec_uid": "sec_keep_1", "nickname": "保留博主", "folder": "保留博主_发布作品"},
            ])
            gallery.media.recycle_files = lambda ps: recycled_paths.extend(ps) or len(ps)
            del_res = gallery.delete_creator_gallery(del_root, sec_uid="sec_del_1", folder=c_dir.name)
            assert del_res["ok"] is True and del_res["deleted_dirs"] == 3 and del_res["removed_creators"] == 1
            assert set(recycled_paths) == {c_dir.resolve(), f_dir.resolve(), cm_dir.resolve()}
            assert [c["sec_uid"] for c in douk_api.load_creators()] == ["sec_keep_1"]
        finally:
            gallery.media.recycle_files = orig_recycle
            config.CREATORS_FILE = orig_cf

    # 22. ComfyUI 多提示词批处理（同一组照片先跑提示词 A，再自动跑提示词 B；以及串联模式）
    steps = comfy_batch._normalize_prompt_steps(
        [
            {"prompt": "prompt A", "preset_name": "预设A"},
            {"prompt": "prompt B", "preset_name": ""},
        ]
    )
    assert len(steps) == 2
    assert steps[0]["label"] == "预设A"
    assert steps[1]["label"] == "提示词 B"
    try:
        comfy_batch._normalize_prompt_steps([{"prompt": "A"}, {"prompt": "  "}])
        assert False, "Expected ValueError for empty prompt in multi-step batch"
    except ValueError:
        pass

    with tempfile.TemporaryDirectory() as cb_td:
        cb_root = Path(cb_td)
        cb_creator = cb_root / "测试Comfy博主_发布作品"
        cb_creator.mkdir(parents=True)
        img_a = cb_creator / "photo_1.jpg"
        img_b = cb_creator / "photo_2.jpg"
        img_a.write_bytes(b"\xff\xd8\xff\xe0" + b"a" * 32)
        img_b.write_bytes(b"\xff\xd8\xff\xe0" + b"b" * 32)
        wf_file = cb_root / "wf.json"
        wf_file.write_text(json.dumps({
            comfy_batch.LOAD_IMAGE_NODE_ID: {"inputs": {"image": ""}},
            comfy_batch.PROMPT_NODE_ID: {"inputs": {"value": ""}},
            comfy_batch.SEED_NODE_ID: {"inputs": {"seed": 1}},
            comfy_batch.SAVE_IMAGE_NODE_ID: {"inputs": {"filename_prefix": ""}},
        }), encoding="utf-8")

        orig_cfg_file = config.CONFIG_FILE
        orig_upload = comfy_batch._upload_image
        orig_queue = comfy_batch._queue_prompt
        orig_wait = comfy_batch._wait_for_completion
        orig_extract = comfy_batch._extract_output_images
        orig_download = comfy_batch._download_output_image
        orig_q_status = comfy_batch.get_queue_status
        try:
            config.CONFIG_FILE = cb_root / "config.json"
            config.save_config({**config.DEFAULT_CONFIG, "root": str(cb_root)})
            recorded_runs = []

            def fake_upload(server, path):
                recorded_runs.append(("upload", path.name, path.parent.name))
                return f"uploaded/{path.name}"

            def fake_queue(server, wf, client_id):
                prompt_val = wf[comfy_batch.PROMPT_NODE_ID]["inputs"]["value"]
                img_ref = wf[comfy_batch.LOAD_IMAGE_NODE_ID]["inputs"]["image"]
                recorded_runs.append(("queue", img_ref, prompt_val))
                return f"pid_{len(recorded_runs)}"

            comfy_batch._upload_image = fake_upload
            comfy_batch._queue_prompt = fake_queue
            comfy_batch._wait_for_completion = lambda srv, pid: {"status": {"completed": True}}
            comfy_batch._extract_output_images = lambda hist: [{"filename": "out.png", "subfolder": "", "type": "output"}]
            comfy_batch._download_output_image = lambda srv, meta: b"\x89PNG\r\n\x1a\nfake"
            comfy_batch.get_queue_status = lambda srv="": (0, 0)

            # 22a: 同一组原图先后执行 提示词A -> 提示词B
            with comfy_batch._lock:
                comfy_batch._state["outputs"] = []
                comfy_batch._state["timings"] = []
            comfy_batch._worker(
                wf_file,
                [img_a, img_b],
                "http://127.0.0.1:8188",
                "QW21_batch",
                [
                    {"prompt": "Prompt A", "preset_name": "风格A", "label": "风格A"},
                    {"prompt": "Prompt B", "preset_name": "风格B", "label": "风格B"},
                ],
                chain_outputs=False,
            )
            queued = [x for x in recorded_runs if x[0] == "queue"]
            assert queued == [
                ("queue", "uploaded/photo_1.jpg", "Prompt A"),
                ("queue", "uploaded/photo_2.jpg", "Prompt A"),
                ("queue", "uploaded/photo_1.jpg", "Prompt B"),
                ("queue", "uploaded/photo_2.jpg", "Prompt B"),
            ], f"Unexpected queue sequence: {queued}"
            out_dir = cb_root / config.COMFY_DIR / cb_creator.name
            out_names = sorted(p.name for p in out_dir.iterdir())
            assert out_names == [
                "photo_1_comfy_风格A.png",
                "photo_1_comfy_风格B.png",
                "photo_2_comfy_风格A.png",
                "photo_2_comfy_风格B.png",
            ], f"Unexpected outputs: {out_names}"
            st_a = comfy_batch.get_status()
            assert [o["name"] for o in st_a["outputs"]] == [
                "photo_1_comfy_风格A.png",
                "photo_2_comfy_风格A.png",
                "photo_1_comfy_风格B.png",
                "photo_2_comfy_风格B.png",
            ], f"Unexpected preview outputs: {st_a['outputs']}"
            assert st_a["outputs"][0]["round_label"] == "风格A"
            assert st_a["outputs"][2]["round_label"] == "风格B"
            assert st_a["outputs"][0]["source_path"] == str(img_a)

            # 22b: 串联模式（Prompt A 输出作为 Prompt B 输入）
            recorded_runs.clear()
            with comfy_batch._lock:
                comfy_batch._state["outputs"] = []
                comfy_batch._state["timings"] = []
            comfy_batch._worker(
                wf_file,
                [img_a],
                "http://127.0.0.1:8188",
                "QW21_batch",
                [
                    {"prompt": "Prompt A", "preset_name": "步骤1", "label": "步骤1"},
                    {"prompt": "Prompt B", "preset_name": "步骤2", "label": "步骤2"},
                ],
                chain_outputs=True,
            )
            queued_chain = [x for x in recorded_runs if x[0] == "queue"]
            assert queued_chain == [
                ("queue", "uploaded/photo_1.jpg", "Prompt A"),
                ("queue", "uploaded/photo_1_comfy_步骤1.png", "Prompt B"),
            ], f"Unexpected chain sequence: {queued_chain}"
            st_b = comfy_batch.get_status()
            assert len(st_b["outputs"]) == 2
            assert st_b["outputs"][1]["name"] == "photo_1_comfy_步骤2.png"
            assert st_b["outputs"][1]["source_path"] == str(img_a)
            assert st_b["outputs"][1]["source_name"] == img_a.name

            # 22c: 对已生成的 ComfyUI 图片（含 _comfy 后缀与原生 _00001_ 后缀）再次处理，以及保留原图本身末尾5位数字
            recorded_runs.clear()
            reprocess_comfy_img = out_dir / "photo_1_comfy_步骤1.png"
            native_comfy_img = out_dir / "photo_2_00001_.png"
            native_comfy_img.write_bytes(b"\x89PNG\r\n\x1a\nfake_native")
            img_digits = cb_creator / "photo_12345.jpg"
            img_digits.write_bytes(b"\xff\xd8\xff\xe0" + b"d" * 32)
            with comfy_batch._lock:
                comfy_batch._state["outputs"] = []
                comfy_batch._state["timings"] = []
            comfy_batch._worker(
                wf_file,
                [reprocess_comfy_img, native_comfy_img, img_digits],
                "http://127.0.0.1:8188",
                "QW21_batch",
                [{"prompt": "Prompt C", "preset_name": "精修", "label": "精修"}],
                chain_outputs=False,
            )
            st_c = comfy_batch.get_status()
            assert [o["name"] for o in st_c["outputs"]] == [
                "photo_1_comfy_精修.png",
                "photo_2_comfy_精修.png",
                "photo_12345_comfy_精修.png",
            ], f"Unexpected reprocess outputs: {st_c['outputs']}"
            assert [o["source_path"] for o in st_c["outputs"]] == [
                str(img_a),
                str(img_b),
                str(img_digits),
            ], f"Unexpected reprocess source_paths: {st_c['outputs']}"

            # 再次对 photo_12345_comfy_精修.png 二次处理，仍匹配原图 photo_12345.jpg，不会误砍 _12345
            reprocess_digits = out_dir / "photo_12345_comfy_精修.png"
            imp_res = comfy_batch.import_to_post_comfy(reprocess_digits, "custom.png", b"\x89PNG\r\n\x1a\nimp")
            assert imp_res["ok"] is True
            assert imp_res["file"]["name"] == "photo_12345_comfy.png"
            assert imp_res["file"]["source_path"] == str(img_digits)

            # 确认画廊扫描时全部归属到原图对应 Post 且 source_path 指向最初始原图
            re_posts, _, _ = gallery.scan_creator_posts(cb_creator)
            by_key = {p["key"]: p for p in re_posts}
            assert any(c["name"] == "photo_1_comfy_精修.png" and c["source_path"] == str(img_a) for c in by_key["photo_1"]["comfy"])
            assert any(c["name"] == "photo_2_comfy_精修.png" and c["source_path"] == str(img_b) for c in by_key["photo_2"]["comfy"])
            assert any(c["name"] == "photo_12345_comfy_精修.png" and c["source_path"] == str(img_digits) for c in by_key["photo_12345"]["comfy"])
        finally:
            comfy_batch._upload_image = orig_upload
            comfy_batch._queue_prompt = orig_queue
            comfy_batch._wait_for_completion = orig_wait
            comfy_batch._extract_output_images = orig_extract
            comfy_batch._download_output_image = orig_download
            comfy_batch.get_queue_status = orig_q_status
            config.CONFIG_FILE = orig_cfg_file
            with config._json_cache_lock:
                config._json_cache.clear()
            state.invalidate_library()

    print("ALL CORE TESTS PASS")


if __name__ == "__main__":
    main()
