const $ = (id) => document.getElementById(id);

// 由服务端静态文件 web/build.txt 提供；和 /api/health 里的 build 对不上，说明后台跑的还是旧进程
let BUILD = "";

async function loadBuild() {
  try {
    const res = await fetch("/build.txt");
    BUILD = res.ok ? (await res.text()).trim() : "";
  } catch (e) {
    BUILD = "";
  }
}

const state = {
  mode: "work",
  items: [],
  jobId: null,
  poll: null,
  running: false,
  connected: false,
  settings: null,
  qualityHigh: false,
  bestImage: true,
  parseJob: null,
  parseAbort: false,
  lastFolder: null,
  tab: "post",
  view: "gallery",
  discover: {
    mode: "feed",
    platform: "xhs",
    category: "homefeed.fashion_v3",
    cursorScore: "",
    noteIndex: 0,
    loaded: false,
    loading: false,
    filterIrrelevant: true,
    blockWords: localStorage.getItem("douk_xhs_block_words") || "",
    hiddenIds: new Set(JSON.parse(localStorage.getItem("douk_xhs_hidden_ids") || "[]")),
    xhsItems: [],
    wbCategory: "beauty",
    wbMaxId: "0",
    wbLoaded: false,
    wbLoading: false,
    wbItems: [],
    igCategory: "explore",
    igCursor: "",
    igLoaded: false,
    igLoading: false,
    igItems: [],
    xCategory: "for_you",
    xCursor: "",
    xLoaded: false,
    xLoading: false,
    xItems: [],
    dyCategory: "beauty",
    dyOffset: 0,
    dyCursor: 0,
    dyLevel: 1,
    dyLoaded: false,
    dyLoading: false,
    dyItems: [],
    followSource: "xhs",
    followSearch: "",
    follow: {
      xhs: { items: [], cursor: "", hasMore: false, loaded: false, loading: false },
      douyin: { items: [], offset: 0, hasMore: false, loaded: false, loading: false },
      weibo: { items: [], page: 1, hasMore: false, loaded: false, loading: false },
      instagram: { items: [], cursor: "", hasMore: false, loaded: false, loading: false },
      x: { items: [], cursor: "", hasMore: false, loaded: false, loading: false },
    },
    search: { active: false, platform: "all", q: "", page: 1, hasMore: false, loading: false, items: [], allItems: [], platformStatus: {} },
  },
  creators: [],
  selected: new Set(),
  failedIds: [],
  manifestFilter: "all",
  manifestLimit: 200,
  jobItems: {},
  gallery: {
    loaded: false, loading: false, dirty: true,
    type: "all", folder: "", platform: "", q: "", sort: "newest",
    posts: [], offset: 0, limit: 60, hasMore: false,
    counts: { types: {} }, stats: null, creators: [],
  },
  lib: {
    key: null, group: "", folder: "", path: "", folders: [],
    nickname: "", sec_uid: "", url: "", accounts: [], platforms: [],
    tab: "post", posts: [], filter: "all", platformFilter: "all",
    q: "", sort: "newest", shown: 60,
    files: 0, bytes: 0, exists: false, cover: "",
  },
  viewer: {
    post: null,
    mainFiles: [],
    comfyFiles: [],
    subMode: "main",
    mainIndex: 0,
    comfyIndex: 0,
    files: [],
    index: 0,
    title: "",
    video: null,
    creator: "",
    compareActive: false,
    comparePos: 100,
    compareTargetPath: "",
    compareObserver: null,
  },
  live: { items: [], tools: null, id: null, running: false, poll: null, shown: 300, lastResp: null },
  frame: { items: [], selected: null, kind: "all", q: "", scanToken: 0, loaded: false, busy: false, out: "" },
  tool: "live",
  comfy: {
    pickMode: false,
    files: new Map(),
    pollTimer: null,
    tickTimer: null,
    promptDirty: false,
    presets: [],
    steps: [{ prompt: "", preset_name: "" }],
    chainOutputs: false,
    lastStatus: null,
  },
};

const PLACEHOLDER = {
  work: "把抖音 / 小红书 / 微博作品链接粘贴到这里，或直接粘贴分享文案",
  user: "粘贴抖音、小红书或微博博主主页链接，例如 https://weibo.com/u/...",
};

const HINT = {
  work: "支持抖音 / 小红书 / 微博，例如：https://v.douyin.com/xxxxxxx/ 或 https://xhslink.cn/... 或 https://weibo.com/...",
  user: "支持抖音 / 小红书 / 微博博主主页，例如：https://www.douyin.com/user/... 或 https://weibo.com/u/...",
};

const PLATFORM_LABEL = {
  douyin: "抖音",
  xhs: "小红书",
  weibo: "微博",
  instagram: "INS",
  x: "X",
};

function platformLabel(p) {
  return PLATFORM_LABEL[p] || "";
}

const STATUS_TEXT = {
  pending: "等待中",
  downloading: "下载中",
  done: "完成",
  skip: "已存在",
  dup: "内容重复",
  error: "失败",
};

async function api(path, body) {
  const opt = body === undefined
    ? { method: "GET" }
    : {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      };
  const res = await fetch(path, opt);
  const text = await res.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch (e) {
    if (res.status === 404) {
      throw new Error("接口不存在，界面服务还是旧版本：先双击「星图画廊」重启一次");
    }
    throw new Error(`服务返回了非 JSON 内容（HTTP ${res.status}）`);
  }
}

/* ---------------- 连接状态 ---------------- */

async function checkHealth() {
  const el = $("status");
  const txt = $("statusText");
  try {
    const r = await api("/api/health");
    state.connected = !!r.ok;
    el.className = r.ok ? "status is-ok" : "status is-bad";
    txt.textContent = r.ok ? "已连接" : "未连接 · 点此启动";
    el.title = r.ok ? (r.engine ? `内置引擎: ${r.engine}` : "已连接") : "解析引擎未就绪";
    // 旧版服务没有 build 字段；有字段但和 build.txt 不一致，也说明后台没重启
    $("staleBanner").hidden = !(r.ok && (!r.build || (BUILD && r.build !== BUILD)));
  } catch (e) {
    state.connected = false;
    el.className = "status is-bad";
    txt.textContent = "服务未启动";
  }
}

/* ---------------- 模式切换 ---------------- */

function setMode(mode) {
  state.mode = mode;
  document.querySelectorAll("#viewDownload [data-mode]").forEach((b) => {
    const on = b.dataset.mode === mode;
    b.classList.toggle("is-on", on);
    b.setAttribute("aria-selected", on ? "true" : "false");
  });
  $("link").placeholder = PLACEHOLDER[mode];
  $("hint").textContent = HINT[mode];
  $("hint").className = "hint";
  $("quickWrap").hidden = mode !== "user";
}

document.querySelectorAll("#viewDownload [data-mode]").forEach((btn) => {
  btn.addEventListener("click", () => setMode(btn.dataset.mode));
});

/* ---------------- 提示 ---------------- */

function showHint(msg, isError) {
  const h = $("hint");
  h.textContent = msg;
  h.className = isError ? "hint is-error" : "hint";
}

/* ---------------- 预览图 ---------------- */

function thumbURL(path, width, v) {
  const q = new URLSearchParams({ path: String(path || ""), w: String(width || 160) });
  if (v) q.set("v", String(v));
  return "/api/thumb?" + q.toString();
}

function fillThumb(box, src, opts) {
  const o = opts || {};
  box.classList.remove("is-ready", "is-empty");
  box.innerHTML = "";
  if (!src) {
    box.classList.add("is-empty");
    return;
  }
  const img = document.createElement("img");
  img.loading = "lazy";
  img.decoding = "async";
  img.alt = "";
  if (o.noImgDrag) img.draggable = false;
  if (/^https?:/i.test(src)) {
    // 还没下载时先用抖音的封面图，拿不到就留占位
    img.referrerPolicy = "no-referrer";
    img.src = src;
  } else {
    img.src = thumbURL(src, o.width || 160, o.v);
  }
  img.addEventListener("load", () => box.classList.add("is-ready"));
  img.addEventListener("error", () => {
    img.remove();
    // 成品封面读不出来（旧版 HEIC 之类）就退回源视频那一帧
    if (o.fallback && o.fallback !== src) {
      fillThumb(box, o.fallback, { width: o.width });
      return;
    }
    box.classList.add("is-empty");
  });
  box.append(img);
}

function thumbEl(src, opts) {
  const box = document.createElement("span");
  box.className = "thumb";
  fillThumb(box, src, opts);
  return box;
}

/* ---------------- 解析 ---------------- */

let parseTimer = null;

// 解析博主主页可能要几十秒，先把结果区变成「正在读取」，带秒表，别让人以为卡死了
function startParseUI() {
  $("result").hidden = false;
  $("intro")?.classList.add("is-hidden");
  $("resultTitle").textContent = "正在解析";
  $("resultMeta").textContent = "";
  $("userTabs").hidden = true;
  $("picker").hidden = true;
  $("manifestFilters").hidden = true;
  $("manifestMore").hidden = true;
  $("library").hidden = true;
  $("toLive").hidden = true;
  $("cancel").hidden = true;
  $("retryFailed").hidden = true;
  state.failedIds = [];
  state.jobItems = {};
  $("barWrap").hidden = true;
  $("downloadAll").disabled = true;
  $("downloadAll").textContent = "下载";
  $("manifest").innerHTML = "";
  $("loading").hidden = false;
  state.parseAbort = false;
  $("parseStop").hidden = false;
  $("parseStop").disabled = false;
  $("parseStop").textContent = "停止解析";
  $("parseBar").hidden = false;
  $("loadNote").textContent = "";

  const t0 = Date.now();
  const tick = () => {
    if (state.parseJob && state.parseJob !== "starting") return;  // 有任务时进度由 watchParse 写
    const s = Math.floor((Date.now() - t0) / 1000);
    $("loadText").textContent = s < 15
      ? `正在读取作品列表… 已等 ${s} 秒`
      : `还在读，作品有点多… 已等 ${s} 秒`;
  };
  tick();
  clearInterval(parseTimer);
  parseTimer = setInterval(tick, 500);
}

function stopParseUI() {
  clearInterval(parseTimer);
  parseTimer = null;
  $("loading").hidden = true;
  $("parseStop").hidden = true;
  $("parseStop").disabled = false;
  $("parseStop").textContent = "停止解析";
  $("parseBar").hidden = true;
  $("loadNote").textContent = "";
}

// 停止解析：后端每隔 0.35 秒看一次这个标记，正在等的那次请求也会立刻收手
async function stopParse() {
  if (!state.parseJob || state.parseAbort) return;
  state.parseAbort = true;
  $("parseStop").disabled = true;
  $("parseStop").textContent = "正在停止…";
  $("loadText").textContent = "正在停止，已经取到的作品会保留…";
  $("loadNote").textContent = "";
  if (state.parseJob === "starting") return;  // job id 还没回来，doParse 拿到后补发
  try {
    await api("/api/cancel", { id: state.parseJob });
  } catch (e) {
    /* 就算请求失败，本地也已经不再显示了；下次解析会重新开始 */
  }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// 解析是一个后台任务：服务端一页一页翻、每页落盘，这里只负责轮询进度
async function watchParse(jid) {
  const t0 = Date.now();
  let last = null;
  while (true) {
    await sleep(700);
    let r;
    try {
      r = await api("/api/job?id=" + encodeURIComponent(jid));
    } catch (e) {
      if (Date.now() - t0 > 20 * 60 * 1000) throw e;
      continue;
    }
    if (!r.ok) throw new Error(r.message || "任务不存在");
    last = r.job;
    setParseProgress(last, t0);
    if (!last.running) break;
  }
  const d = await api("/api/works/items?id=" + encodeURIComponent(jid));
  return { job: last, items: d.items || [] };
}

function setParseProgress(job, t0) {
  const s = Math.floor((Date.now() - t0) / 1000);
  const bits = [];
  if (job.phase) bits.push(job.phase);
  if (job.cached) bits.push(`缓存 ${job.cached} 个`);
  bits.push(`已取 ${job.count || 0} 个`);
  if (job.pages) bits.push(`第 ${job.pages} 段`);
  bits.push(state.parseAbort ? "正在停止" : `已等 ${s} 秒`);
  $("loadText").textContent = bits.join(" · ");
  $("loadNote").textContent = state.parseAbort
    ? "停止后会保留已经取到的作品"
    : (job.note || "");
}

async function doParse() {
  const text = $("link").value.trim();
  if (!text) {
    showHint("先粘贴一个链接", true);
    return;
  }
  if (state.parseJob) {
    showHint("上一个还在解析，等它跑完再换链接", true);
    return;
  }
  if (state.running) {
    showHint("正在下载，等下载完再解析新的", true);
    return;
  }

  state.parseJob = "starting";
  $("go").disabled = true;
  $("go").textContent = "解析中";
  showHint("正在解析：会一段段往回翻并随时保存，作品多的博主需要几分钟；中途断了也留得住已经拿到的，随时可以点「停止解析」。", false);
  startParseUI();

  try {
    const recentDays = state.mode === "user" && $("quickParse").checked ? 30 : 0;
    const r = await api("/api/works/start", { text, tab: state.tab, recent_days: recentDays });
    if (!r.ok) {
      showHint(r.message || "解析失败，检查链接和 Cookie 是否有效", true);
      stopParseUI();
      $("result").hidden = true;
      $("intro")?.classList.remove("is-hidden");
      return;
    }
    state.parseJob = r.job;
    if (r.tab) state.tab = r.tab;
    // 点停止时 job id 可能还没回来，这里补发一次取消
    if (state.parseAbort) {
      try {
        await api("/api/cancel", { id: r.job });
      } catch (e) {
        /* 忽略 */
      }
    }

    const { job, items } = await watchParse(r.job);
    const kind = job.target_kind || r.target?.kind || "user";
    if (!items.length) {
      stopParseUI();
      $("result").hidden = true;
      $("intro")?.classList.remove("is-hidden");
      showHint(job.message || job.reason || "解析失败，检查链接和 Cookie 是否有效", true);
      return;
    }

    state.items = items;
    setMode(kind === "user" ? "user" : "work");
    stopParseUI();
    renderResult({
      kind, items, nickname: job.nickname || "",
      tab: job.tab || state.tab, url: job.url || "",
    });
    // 解析到主页时后端已经记下这个博主，刷新一下卡片
    loadCreators();

    // 分享文案里常常夹着一堆中文，解析成功后把输入框换成干净的网址
    const clean = (job.url || "").trim();
    if (job.reason === "已停止解析") {
      showHint(`已停止解析：保留已经取到的 ${items.length} 个作品，可以只下载这些`, false);
    } else if (clean && $("link").value.trim() !== clean) {
      $("link").value = clean;
      showHint("已自动提取链接：" + clean, false);
    } else if (job.reason === "没有更多作品") {
      showHint(`解析完成：共 ${items.length} 个作品（已经翻到底）`, false);
    } else if (job.reason) {
      showHint(`解析完成（${job.reason}）：共 ${items.length} 个作品`, false);
    } else {
      showHint(HINT[state.mode], false);
    }
  } catch (e) {
    stopParseUI();
    $("result").hidden = true;
    $("intro")?.classList.remove("is-hidden");
    showHint("解析失败：" + e.message, true);
  } finally {
    state.parseJob = null;
    state.parseAbort = false;
    $("go").disabled = false;
    $("go").textContent = "解析";
  }
}

function typeLabel(t) {
  return ["视频", "图集", "实况"].includes(t) ? t : "其他";
}

function renderResult(r) {
  const isUser = r.kind === "user";
  $("loading").hidden = true;

  const missingCount = state.items.filter((it) => !it.exists).length;
  const existsCount = state.items.length - missingCount;
  $("resultTitle").textContent = isUser ? `${r.nickname || "博主"} · ${state.tab === "favorite" ? "收藏" : "发布"}作品` : "已解析作品";
  $("resultMeta").textContent = isUser
    ? `${state.items.length} 个作品${existsCount ? `（本地已有 ${existsCount} · 待下 ${missingCount}）` : ""}`
    : `${state.items[0]?.create_time || ""} · ${typeLabel(state.items[0]?.type || "")}`;

  $("userTabs").hidden = !isUser;
  $("toLive").hidden = !state.items.some((it) => it.type === "实况");
  if (isUser) {
    $("userTabs").querySelectorAll(".tab").forEach((b) => {
      b.classList.toggle("is-on", b.dataset.tab === state.tab);
    });
  }

  // 默认全选（如有本地已存在作品时仍保留全选/或可一键只选未下载）
  state.selected = new Set(state.items.map((it) => it.id));
  state.manifestFilter = "all";
  state.manifestLimit = 200;
  state.jobItems = {};
  $("picker").hidden = !isUser;
  $("manifestFilters").hidden = !isUser;
  updateManifestFilterTabs();
  updateSelUI();

  $("cancel").hidden = true;
  $("retryFailed").hidden = true;
  state.failedIds = [];
  $("barWrap").hidden = true;
  $("barFill").style.width = "0%";

  $("manifest").className = "manifest";
  populateDownloadTargetSelect();
  renderManifest();

  $("intro")?.classList.add("is-hidden");
  $("result").hidden = false;
  $("result").scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function updateManifestFilterTabs() {
  const total = state.items.length;
  const existsCount = state.items.filter((it) => it.exists).length;
  const missingCount = total - existsCount;
  document.querySelectorAll("#manifestFilters .tab").forEach((b) => {
    const f = b.dataset.mf;
    const n = f === "all" ? total : (f === "missing" ? missingCount : existsCount);
    const label = f === "all" ? "全部" : (f === "missing" ? "未下载" : "已存在");
    b.textContent = `${label} ${n}`;
    b.classList.toggle("is-on", f === state.manifestFilter);
  });
  const pickMissing = $("pickMissing");
  if (pickMissing) pickMissing.disabled = state.running || !missingCount;
}

function filteredManifestItems() {
  if (state.manifestFilter === "missing") return state.items.filter((it) => !it.exists);
  if (state.manifestFilter === "exists") return state.items.filter((it) => !!it.exists);
  return state.items;
}

function renderManifest() {
  const isUser = state.mode === "user";
  const list = $("manifest");
  list.innerHTML = "";
  const filtered = filteredManifestItems();
  const shown = filtered.slice(0, state.manifestLimit);

  if (!shown.length) {
    list.append(mk("div", "empty", "当前筛选下没有作品。"));
    $("manifestMore").hidden = true;
    return;
  }

  for (const it of shown) {
    const row = document.createElement("div");
    row.className = "row" + (isUser ? " has-check" : "");
    row.dataset.id = it.id;

    const jobInfo = state.jobItems[it.id];
    const thumbSrc = (jobInfo && jobInfo.file && (jobInfo.status === "done" || jobInfo.status === "skip"))
      ? jobInfo.file
      : (it.cover || "");
    const pic = thumbEl(thumbSrc);
    if (thumbSrc && !/^https?:/i.test(thumbSrc)) pic.dataset.src = thumbSrc;

    const type = document.createElement("span");
    type.className = "type";
    type.dataset.type = typeLabel(it.type);
    type.textContent = typeLabel(it.type);

    const title = document.createElement("span");
    title.className = "title";
    title.textContent = it.desc || it.id;
    title.title = it.desc || it.id;

    const date = document.createElement("span");
    date.className = "date";
    date.textContent = (it.create_time || "").slice(0, 10);

    const st = document.createElement("span");
    st.className = "state";
    if (jobInfo) {
      st.dataset.state = jobInfo.status;
      st.textContent = jobInfo.message || STATUS_TEXT[jobInfo.status] || "";
    } else if (it.exists) {
      st.dataset.state = "skip";
      st.textContent = "已存在";
    } else if (it.download_state === "partial") {
      st.dataset.state = "partial";
      st.textContent = "部分下载";
    } else if (it.dup) {
      st.dataset.state = "dup";
      st.textContent = it.dup.level === "high" ? "疑似重复" : "可能重复";
      st.title = it.dup.reason || "";
    } else {
      st.textContent = "";
    }

    if (isUser) {
      const pick = document.createElement("input");
      pick.type = "checkbox";
      pick.className = "pick";
      pick.checked = state.selected.has(it.id);
      pick.setAttribute("aria-label", "选择这个作品");
      pick.addEventListener("click", (e) => e.stopPropagation());
      pick.addEventListener("change", () => {
        if (pick.checked) state.selected.add(it.id);
        else state.selected.delete(it.id);
        updateSelUI();
      });
      row.append(pick, pic, type, title, date, st);
      row.addEventListener("click", () => {
        if (state.running) return;
        pick.checked = !pick.checked;
        pick.dispatchEvent(new Event("change"));
      });
    } else {
      row.append(pic, type, title, date, st);
    }
    list.append(row);
  }

  const remaining = filtered.length - shown.length;
  $("manifestMore").hidden = remaining <= 0;
  if (remaining > 0) {
    $("manifestMore").textContent = `加载更多（还有 ${remaining} 个作品）`;
  }
}

/* ---------------- 下载 ---------------- */

function setRowState(id, status, message, file) {
  state.jobItems[id] = { id, status, message, file };
  if (status === "done" || status === "skip") {
    const item = state.items.find((x) => x.id === id);
    if (item) {
      item.exists = true;
      item.download_state = "all";
    }
  }
  const row = $("manifest").querySelector(`.row[data-id="${CSS.escape(id)}"]`);
  if (!row) return;
  const st = row.querySelector(".state");
  st.dataset.state = status;
  st.textContent = message || STATUS_TEXT[status] || "";

  const box = row.querySelector(".thumb");
  if (box && file && (status === "done" || status === "skip") && box.dataset.src !== file) {
    box.dataset.src = file;
    fillThumb(box, file, { width: 120 });
  }
}

function updateSelUI() {
  const isUser = state.mode === "user";
  const total = state.items.length;
  const n = state.selected.size;

  $("selMeta").textContent = isUser ? `已选 ${n} / 共 ${total}` : "";
  const all = $("selectAll");
  all.checked = isUser && n > 0 && n === total;
  all.indeterminate = isUser && n > 0 && n < total;

  const btn = $("downloadAll");
  btn.disabled = state.running || !n;
  if (state.running) return;
  btn.textContent = !n ? "没选作品" : (isUser ? `下载选中 ${n}` : "下载");
}

$("selectAll").addEventListener("change", () => {
  const all = $("selectAll").checked;
  state.selected = all ? new Set(state.items.map((it) => it.id)) : new Set();
  document.querySelectorAll("#manifest .pick").forEach((c) => { c.checked = all; });
  updateSelUI();
});

$("manifestFilters").addEventListener("click", (e) => {
  const b = e.target.closest(".tab");
  if (!b) return;
  state.manifestFilter = b.dataset.mf || "all";
  state.manifestLimit = 200;
  updateManifestFilterTabs();
  renderManifest();
});

$("pickMissing").addEventListener("click", () => {
  if (state.running) return;
  let dupSkipped = 0;
  state.selected = new Set(
    state.items.filter((it) => {
      if (it.exists) return false;
      if (it.dup && it.dup.level === "high") {
        dupSkipped += 1;
        return false;
      }
      return true;
    }).map((it) => it.id),
  );
  document.querySelectorAll("#manifest .row").forEach((row) => {
    const pick = row.querySelector(".pick");
    if (pick) pick.checked = state.selected.has(row.dataset.id);
  });
  updateSelUI();
  if (dupSkipped > 0) showToast(`已跳过 ${dupSkipped} 条跨平台疑似重复作品`);
});

async function populateDownloadTargetSelect() {
  const sel = $("downloadTargetGroup");
  if (!sel) return;
  let list = state.gallery.creators || [];
  if (!list.length) {
    try {
      const r = await api("/api/creators");
      if (r.ok) list = r.creators || [];
    } catch (e) { /* 忽略 */ }
  }
  const prev = sel.value;
  sel.innerHTML = '<option value="">自动按当前账号目录</option>';
  const seen = new Set();
  for (const c of list) {
    if (!c.folder || seen.has(c.folder)) continue;
    seen.add(c.folder);
    const name = c.display_name || c.group || c.remark || c.nickname || c.folder;
    const plats = (c.platforms || []).map(platformLabel).filter(Boolean).join("/");
    sel.append(new Option(`归入：${name}${plats ? ` (${plats})` : ""}`, c.folder));
  }
  if (prev && seen.has(prev)) sel.value = prev;
}

$("manifestMore").addEventListener("click", () => {
  state.manifestLimit += 200;
  renderManifest();
});

async function doDownload() {
  if (!state.items.length || state.running) return;
  const picked = state.items.filter((it) => state.selected.has(it.id));
  if (!picked.length) {
    showHint("先勾选要下载的作品", true);
    return;
  }

  state.running = true;
  state.failedIds = [];
  $("retryFailed").hidden = true;
  $("downloadAll").disabled = true;
  $("cancel").hidden = false;
  $("barWrap").hidden = false;
  $("manifest").classList.add("show-state");
  for (const it of picked) setRowState(it.id, "pending", "");

  try {
    const r = await api("/api/download", {
      items: picked,
      root: currentRoot() || state.settings?.config?.root,
      live_folder: state.settings?.config?.live_folder,
      video_folder: state.settings?.config?.video_folder,
      quality: state.qualityHigh ? "high" : "normal",
      tab: state.tab,
      target_folder: $("downloadTargetGroup")?.value || "",
    });
    if (!r.ok) {
      showHint(r.message || "启动下载失败", true);
      state.running = false;
      $("cancel").hidden = true;
      updateSelUI();
      return;
    }
    state.jobId = r.job;
    // 下载开始时后端会更新名单里的下载时间和次数
    loadCreators();
    pollJob();
  } catch (e) {
    showHint("请求失败：" + e.message, true);
    state.running = false;
    $("cancel").hidden = true;
    updateSelUI();
  }
}

async function pollJob() {
  clearTimeout(state.poll);
  if (!state.jobId) return;

  try {
    const r = await api("/api/job?id=" + encodeURIComponent(state.jobId));
    if (!r.ok) return;
    const job = r.job;

    for (const it of Object.values(job.items)) {
      setRowState(it.id, it.status, it.message, it.file);
    }
    $("barFill").style.width = `${Math.round((job.finished / Math.max(job.total, 1)) * 100)}%`;

    if (job.running) {
      $("downloadAll").textContent = `下载中 ${job.finished}/${job.total}`;
      state.poll = setTimeout(pollJob, 700);
      return;
    }

    const done = Object.values(job.items).filter((x) => x.status === "done").length;
    const skip = Object.values(job.items).filter((x) => x.status === "skip").length;
    const failed = Object.values(job.items).filter((x) => x.status === "error");
    const err = failed.length;

    state.running = false;
    state.failedIds = failed.map((x) => x.id);
    $("cancel").hidden = true;
    $("retryFailed").hidden = err === 0;
    if (err > 0) $("retryFailed").textContent = `重试失败 ${err}`;
    updateSelUI();
    const first = Object.values(job.items).find((x) => x.file);
    if (first) state.lastFolder = folderOf(first.file);
    $("resultMeta").textContent = `完成 ${done} · 已存在 ${skip} · 失败 ${err}`;
    updateManifestFilterTabs();
    // 刚下完，博主卡片和作品数会变；画廊/博主页开着就顺手刷新
    state.gallery.dirty = true;
    if (state.view === "gallery") loadGallery(true);
    if (state.view === "creator" && state.lib.key) refreshLibrary(true);
  } catch (e) {
    state.poll = setTimeout(pollJob, 1200);
  }
}

/* ---------------- 设置 ---------------- */

async function loadSettings() {
  try {
    const r = await api("/api/settings");
    state.settings = r;
    state.qualityHigh = !!r.app?.original_quality;
    $("setRoot").value = r.config?.root || "";
    $("setLive").value = r.config?.live_folder || "实况";
    $("setVideo").value = r.config?.video_folder || "视频";
    $("setFolderTpl").value = r.config?.folder_template || "UID{uid}_{nickname}_发布作品";
    $("setWorkers").value = r.config?.workers || 3;
    $("setXhsCookie").value = r.config?.xhs_cookie || "";
    updateXhsCookieStatus();
    if ($("setWeiboCookie")) $("setWeiboCookie").value = r.config?.weibo_cookie || "";
    updateWeiboCookieStatus();
    if ($("setIgCookie")) $("setIgCookie").value = r.config?.ig_cookie || "";
    updateIgCookieStatus();
    if ($("setXCookie")) $("setXCookie").value = r.config?.x_cookie || "";
    updateXCookieStatus();
    if ($("douyinCookieStatus")) {
      $("douyinCookieStatus").textContent = r.app?.cookie_set
        ? "抖音 Cookie：已配置（迁移文件将一并导出/导入）"
        : "抖音 Cookie：未配置";
    }
    previewTpl();
    $("destPath").value = r.config?.root || "";
    $("destPath").title = r.config?.root || "";
    setQuality(state.qualityHigh);
    setBestImage(r.config?.best_image !== false);
    setDedupCheck(r.config?.dedup_check !== false);
  } catch (e) {
    $("destPath").placeholder = "读取失败";
  }
}

function parseCookiePreview(raw) {
  const text = String(raw || "").trim();
  const out = {};
  if (!text) return out;
  if (text.startsWith("[") || text.startsWith("{")) {
    try {
      const obj = JSON.parse(text);
      if (Array.isArray(obj)) {
        for (const it of obj) {
          if (it && it.name && it.value !== undefined) out[String(it.name).trim()] = String(it.value).trim();
        }
        if (Object.keys(out).length) return out;
      } else if (obj && typeof obj === "object") {
        for (const [k, v] of Object.entries(obj)) {
          if (k && v !== undefined && v !== null) out[String(k).trim()] = String(v).trim();
        }
        if (Object.keys(out).length) return out;
      }
    } catch (e) { /* ignore */ }
  }
  if (text.includes("\t")) {
    for (const line of text.split(/\r?\n/)) {
      const s = line.trim();
      if (!s || (s.startsWith("#") && !s.startsWith("#HttpOnly_"))) continue;
      const cols = line.split("\t").map((c) => c.trim());
      if (cols.length >= 7 && /^(TRUE|FALSE)$/i.test(cols[1]) && /^(TRUE|FALSE)$/i.test(cols[3])) {
        if (cols[5]) out[cols[5]] = cols[6] || "";
        continue;
      }
      if (cols.length >= 2 && cols[0] && !/^(name|名称|key|cookie)$/i.test(cols[0]) && /^[A-Za-z0-9_.\-]+$/.test(cols[0])) {
        out[cols[0]] = cols[1];
      }
    }
    if (Object.keys(out).length) return out;
  }
  const lines = text.split(/\r?\n/);
  if (lines.length > 1 && lines.some((ln) => /^\s*[A-Za-z0-9_.\-]+\s{2,}\S+/.test(ln))) {
    for (const ln of lines) {
      const m = ln.match(/^\s*([A-Za-z0-9_.\-]+)\s{2,}(\S+)/);
      if (m && !/^(name|名称|key|cookie)$/i.test(m[1])) out[m[1]] = m[2].trim();
    }
    if (Object.keys(out).length) return out;
  }
  const cleaned = text.replace(/^\s*cookie\s*:\s*/i, "");
  for (const part of cleaned.split(/[;\r\n]+/)) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim().replace(/^"|"$/g, "");
    if (k && /^[A-Za-z0-9_.\-]+$/.test(k)) out[k] = v;
  }
  return out;
}

function updateCookieCardUI(inputId, statusId, badgeId, requiredKeys, emptyMsg, warnMsg) {
  const inp = $(inputId);
  const el = $(statusId);
  const badge = $(badgeId);
  if (!inp) return;
  const raw = inp.value.trim();
  if (!raw) {
    if (el) el.textContent = emptyMsg;
    if (badge) {
      badge.textContent = "未填写";
      badge.className = "cookie-pill";
    }
    return;
  }
  const parsed = parseCookiePreview(raw);
  const cnt = Object.keys(parsed).length;
  if (!cnt) {
    if (el) el.textContent = "暂未识别出 Cookie 字段，请检查粘贴内容";
    if (badge) {
      badge.textContent = "格式异常";
      badge.className = "cookie-pill is-warn";
    }
    return;
  }
  const hasLogin = requiredKeys.every((k) => Boolean(parsed[k]));
  if (el) {
    el.textContent = hasLogin
      ? `已识别 ${cnt} 项 Cookie，登录态有效`
      : warnMsg(cnt);
  }
  if (badge) {
    badge.textContent = hasLogin ? "已就绪" : "缺登录态";
    badge.className = `cookie-pill ${hasLogin ? "is-ok" : "is-warn"}`;
  }
}

function updateXhsCookieStatus() {
  updateCookieCardUI(
    "setXhsCookie", "xhsCookieStatus", "xhsCookieBadge", ["web_session"],
    "未填写（无法浏览小红书推荐与博主主页）",
    (cnt) => `已识别 ${cnt} 项，但缺少 web_session`,
  );
}

function updateWeiboCookieStatus() {
  updateCookieCardUI(
    "setWeiboCookie", "weiboCookieStatus", "weiboCookieBadge", ["SUB"],
    "未填写（仅可解析公开单条和发现频道）",
    (cnt) => `已识别 ${cnt} 项，但缺少 SUB 登录态`,
  );
}

function updateIgCookieStatus() {
  updateCookieCardUI(
    "setIgCookie", "igCookieStatus", "igCookieBadge", ["sessionid"],
    "未填写（主页、搜博主与下载均需登录态）",
    (cnt) => `已识别 ${cnt} 项，但缺少 sessionid`,
  );
}

function updateXCookieStatus() {
  updateCookieCardUI(
    "setXCookie", "xCookieStatus", "xCookieBadge", ["auth_token", "ct0"],
    "未填写（发现流、搜博主与下载均需登录态）",
    (cnt) => `已识别 ${cnt} 项，但缺少 auth_token 或 ct0`,
  );
}

for (const [id, fn] of [
  ["setXhsCookie", updateXhsCookieStatus],
  ["setWeiboCookie", updateWeiboCookieStatus],
  ["setIgCookie", updateIgCookieStatus],
  ["setXCookie", updateXCookieStatus],
]) {
  $(id)?.addEventListener("input", fn);
  $(id)?.addEventListener("paste", () => setTimeout(fn, 20));
}

document.querySelectorAll("[data-clear-cookie]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const inp = $(btn.dataset.clearCookie);
    if (!inp) return;
    inp.value = "";
    inp.dispatchEvent(new Event("input"));
    inp.focus();
  });
});

$("exportCookiesBtn")?.addEventListener("click", () => {
  const a = document.createElement("a");
  a.href = "/api/cookies/export";
  a.download = "douk-cookies.json";
  document.body.appendChild(a);
  a.click();
  a.remove();
  showToast("正在导出 Cookie 配置文件…");
});

$("importCookiesBtn")?.addEventListener("click", () => {
  const inp = $("cookieFileInput");
  if (!inp) return;
  inp.value = "";
  inp.click();
});

$("cookieFileInput")?.addEventListener("change", async (ev) => {
  const file = ev.target?.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const r = await api("/api/cookies/import", parsed);
    if (!r.ok) {
      showToast(r.message || "导入 Cookie 失败");
      return;
    }
    await loadSettings();
    const names = {
      xhs_cookie: "小红书",
      weibo_cookie: "微博",
      ig_cookie: "Instagram",
      x_cookie: "X",
      douyin_cookie: "抖音",
    };
    const labels = (r.updated || []).map((k) => names[k] || k).join("、");
    showToast(labels ? `已导入并应用：${labels}` : "Cookie 配置已导入");
  } catch (e) {
    showToast("导入失败：" + (e.message || "文件格式无效"));
  }
});

function setSettingsTab(tab) {
  const isCookies = tab === "cookies";
  document.querySelectorAll("#settingsNavTabs [data-stab]").forEach((b) => {
    const on = b.dataset.stab === (isCookies ? "cookies" : "general");
    b.classList.toggle("is-on", on);
    b.setAttribute("aria-selected", on ? "true" : "false");
  });
  if ($("settingsGeneralPane")) $("settingsGeneralPane").hidden = isCookies;
  if ($("settingsCookiesPane")) $("settingsCookiesPane").hidden = !isCookies;
}

document.querySelectorAll("#settingsNavTabs [data-stab]").forEach((btn) => {
  btn.addEventListener("click", () => setSettingsTab(btn.dataset.stab));
});

function previewTpl() {
  const tpl = $("setFolderTpl").value || "UID{uid}_{nickname}_发布作品";
  const out = tpl
    .replace(/\{uid\}/g, "1234567890")
    .replace(/\{sec_uid\}/g, "MS4wLjABAAAA…")
    .replace(/\{nickname\}/g, "某博主")
    .replace(/\{date\}/g, new Date().toISOString().slice(0, 10));
  $("tplPreview").textContent = out.trim() || "—";
}

$("setFolderTpl").addEventListener("input", previewTpl);

$("pickRoot").addEventListener("click", async () => {
  const btn = $("pickRoot");
  btn.disabled = true;
  btn.textContent = "选择中…";
  try {
    const r = await api("/api/pickfolder", { initial: $("setRoot").value.trim() });
    if (r.ok) $("setRoot").value = r.path;
  } catch (e) {
    showHint("打开选择框失败：" + e.message, true);
  } finally {
    btn.disabled = false;
    btn.textContent = "浏览…";
  }
});

function setQuality(on) {
  state.qualityHigh = on;
  const s = $("setQuality");
  s.classList.toggle("is-on", on);
  s.setAttribute("aria-checked", on ? "true" : "false");
}

$("setQuality").addEventListener("click", () => setQuality(!state.qualityHigh));

function setBestImage(on) {
  state.bestImage = on;
  const s = $("setBestImage");
  s.classList.toggle("is-on", on);
  s.setAttribute("aria-checked", on ? "true" : "false");
}

$("setBestImage").addEventListener("click", () => setBestImage(!state.bestImage));

function setDedupCheck(on) {
  state.dedupCheck = on;
  const s = $("setDedupCheck");
  if (!s) return;
  s.classList.toggle("is-on", on);
  s.setAttribute("aria-checked", on ? "true" : "false");
}

$("setDedupCheck")?.addEventListener("click", () => setDedupCheck(!state.dedupCheck));

$("openSettings").addEventListener("click", () => {
  setSettingsTab("general");
  loadSettings().then(() => $("settings").showModal());
});

$("saveSettings").addEventListener("click", async (ev) => {
  ev.preventDefault();
  const payload = {
    root: $("setRoot").value.trim(),
    live_folder: $("setLive").value.trim() || "实况",
    video_folder: $("setVideo").value.trim() || "视频",
    folder_template: $("setFolderTpl").value.trim() || "UID{uid}_{nickname}_发布作品",
    workers: Number($("setWorkers").value) || 3,
    quality: state.qualityHigh ? "high" : "normal",
    best_image: state.bestImage,
    dedup_check: state.dedupCheck !== false,
    xhs_cookie: $("setXhsCookie").value.trim(),
    weibo_cookie: $("setWeiboCookie")?.value.trim() || "",
    ig_cookie: $("setIgCookie")?.value.trim() || "",
    x_cookie: $("setXCookie")?.value.trim() || "",
  };
  const r = await api("/api/settings", payload);
  await api("/api/apply-quality", { high: state.qualityHigh });
  await loadSettings();
  $("settings").close();
  state.gallery.dirty = true;
  if (state.view === "gallery") loadGallery(true);
  const wbCnt = r?.weibo_cookie_info?.count || 0;
  showToast(wbCnt ? `设置已保存（已格式化 ${wbCnt} 项微博 Cookie）` : "设置已保存");
});

$("tidyBtn").addEventListener("click", async () => {
  const ok = window.confirm("把「实况」文件夹里的普通照片挪回各自的博主文件夹？视频不动，同名会跳过。");
  if (!ok) return;
  const btn = $("tidyBtn");
  btn.disabled = true;
  btn.textContent = "整理中…";
  try {
    const r = await api("/api/tidy", {
      root: $("setRoot").value.trim() || currentRoot(),
      live_folder: $("setLive").value.trim() || "实况",
    });
    $("settings").close();
    if (!r.ok) showToast(r.message || "整理失败");
    else {
      showToast(`整理了 ${r.moved} 张照片${r.skipped ? `，${r.skipped} 个同名已跳过` : ""}`);
      state.gallery.dirty = true;
      if (state.view === "gallery") loadGallery(true);
    }
  } catch (e) {
    showToast("整理失败：" + e.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "整理";
  }
});

/* ---------------- 打开文件夹 ---------------- */

function folderOf(p) {
  const i = Math.max(p.lastIndexOf("\\"), p.lastIndexOf("/"));
  return i > 0 ? p.slice(0, i) : p;
}

async function openFolder(path) {
  try {
    const r = await api("/api/openfolder", { path: path || "" });
    if (!r.ok) showHint(r.message || "打不开这个文件夹", true);
  } catch (e) {
    showHint("打不开文件夹：" + e.message, true);
  }
}

$("openDest").addEventListener("click", () => {
  openFolder(state.settings?.config?.root);
});

async function saveRoot(path) {
  const p = (path || "").trim();
  if (!p) return;
  try {
    const r = await api("/api/settings", { root: p });
    if (!r.ok) return;
    state.settings = state.settings || {};
    state.settings.config = r.config;
    $("destPath").value = r.config.root;
    $("setRoot").value = r.config.root;
    state.gallery.dirty = true;
    if (state.view === "gallery") loadGallery(true);
    showToast("保存路径已改为 " + r.config.root);
  } catch (e) {
    showToast("改保存路径失败：" + e.message);
  }
}

$("destPath").addEventListener("change", () => saveRoot($("destPath").value));

$("browseDest").addEventListener("click", async () => {
  const btn = $("browseDest");
  btn.disabled = true;
  btn.textContent = "…";
  try {
    const r = await api("/api/pickfolder", { initial: $("destPath").value.trim() });
    if (r.ok) await saveRoot(r.path);
    else if (r.message && !/没有选择/.test(r.message)) showHint(r.message, true);
  } catch (e) {
    showHint("打开选择框失败：" + e.message, true);
  } finally {
    btn.disabled = false;
    btn.textContent = "浏览";
  }
});

$("openFolder").addEventListener("click", () => {
  openFolder(state.lastFolder || state.settings?.config?.root);
});

/* ---------------- 画廊：博主墙 + 全部作品流 ---------------- */

// 名单由后端在解析主页时自动记录；画廊首页进入时会把博主、统计、作品一次拉齐
async function loadCreators() {
  state.gallery.dirty = true;
  if (state.view === "gallery") await loadGallery(false);
}

async function loadGallery(force) {
  const g = state.gallery;
  const token = (g.token || 0) + 1;
  g.token = token;
  g.loading = true;
  if (!g.loaded) {
    $("feedMeta").textContent = "正在读取本地作品…";
    $("creatorMeta").textContent = "正在读取…";
    $("creatorGrid").innerHTML = '<div class="empty">正在扫描保存目录…</div>';
  }
  try {
    const qs = new URLSearchParams({ offset: "0", limit: String(g.limit), sort: g.sort || "newest" });
    if (g.type !== "all") qs.set("type", g.type);
    if (g.folder) qs.set("folder", g.folder);
    if (g.platform) qs.set("platform", g.platform);
    if (g.q) qs.set("q", g.q);
    if (force) qs.set("refresh", "1");
    const r = await api("/api/gallery?" + qs.toString());
    if (token !== g.token) return;
    if (!r.ok) throw new Error(r.message || "读取失败");
    g.creators = r.creators || [];
    g.stats = r.stats || null;
    g.counts = r.counts || { types: {} };
    g.posts = r.posts || [];
    g.offset = g.posts.length;
    g.hasMore = !!r.has_more;
    g.loaded = true;
    g.dirty = false;
    renderGallery();
    renderCreatorOptions();
    renderCreatorWall();
  } catch (e) {
    if (token === g.token) {
      $("feedMeta").textContent = "未能连接本地服务";
      if (!g.loaded) {
        $("creatorMeta").textContent = "未能连接本地服务";
        $("creatorGrid").innerHTML = '<div class="empty">本地画廊服务未连接。请先启动后台服务后点击右上角「刷新」。</div>';
        $("galGrid").innerHTML = '<div class="empty">暂无作品显示，连接本地服务后将自动加载本地作品流。</div>';
      }
    }
  } finally {
    if (token === g.token) g.loading = false;
  }
}

async function loadMoreGallery() {
  const g = state.gallery;
  if (!g.hasMore) return;
  const token = g.token;
  g.loading = true;
  try {
    const qs = new URLSearchParams({ offset: String(g.offset), limit: String(g.limit), sort: g.sort || "newest" });
    if (g.type !== "all") qs.set("type", g.type);
    if (g.folder) qs.set("folder", g.folder);
    if (g.platform) qs.set("platform", g.platform);
    if (g.q) qs.set("q", g.q);
    const r = await api("/api/gallery?" + qs.toString());
    if (token !== g.token) return;
    if (!r.ok) throw new Error(r.message || "读取失败");
    g.posts = g.posts.concat(r.posts || []);
    g.offset = g.posts.length;
    g.hasMore = !!r.has_more;
    renderFeedGrid();
  } catch (e) {
    if (token === g.token) $("feedMeta").textContent = "读取失败：" + e.message;
  } finally {
    if (token === g.token) g.loading = false;
  }
}

function renderGallery() {
  const g = state.gallery;
  const s = g.stats || {};
  $("statCreators").textContent = s.creators ?? 0;
  $("statPosts").textContent = s.posts ?? 0;
  $("statFiles").textContent = s.files ?? 0;
  $("statBytes").textContent = fmtBytes(s.bytes || 0) || "—";

  const types = (g.counts && g.counts.types) || {};
  const totalTypes = (types["视频"] || 0) + (types["图集"] || 0) + (types["实况"] || 0);
  document.querySelectorAll("#galFilters .tab").forEach((b) => {
    const t = b.dataset.ft;
    const n = t === "all" ? totalTypes : (types[t] || 0);
    b.classList.toggle("is-on", t === g.type);
    b.textContent = `${t === "all" ? "全部" : t} ${n}`;
  });

  const total = (g.counts && g.counts.filtered) ?? g.posts.length;
  const bits = [`${total} 条作品`];
  if (g.folder) {
    const c = g.creators.find((x) => x.folder === g.folder || x.group === g.folder);
    if (c) bits.push(c.display_name || c.remark || c.nickname || g.folder);
  }
  if (g.platform) bits.push(platformLabel(g.platform));
  if (g.q) bits.push(`搜「${g.q}」`);
  $("feedMeta").textContent = g.posts.length ? bits.join(" · ") : "还没有作品";
  renderFeedGrid();
}

function renderFeedGrid() {
  const g = state.gallery;
  const grid = $("galGrid");
  grid.innerHTML = "";
  if (!g.posts.length) {
    grid.append(mk("div", "empty", g.creators.length
      ? "这个筛选下还没有作品。"
      : "画廊还是空的。去「下载」页贴一条博主主页链接，下载完就会出现在这里。"));
    $("galMore").hidden = true;
    return;
  }
  for (const p of g.posts) grid.append(postTile(p, { creator: true }));
  $("galMore").hidden = !g.hasMore;
  if (g.hasMore) $("galMore").textContent = `加载更多（已显示 ${g.posts.length} 条）`;
}

function renderCreatorOptions() {
  const g = state.gallery;
  const sel = $("galCreator");
  if (!sel) return;
  const cur = g.folder;
  sel.innerHTML = "";
  sel.append(new Option("全部博主", ""));
  for (const c of g.creators) {
    if (!c.folder && !c.group) continue;
    const val = c.folder || c.group;
    const baseName = c.display_name || (c.remark ? `${c.remark} (${c.nickname || c.folder})` : (c.nickname || c.folder));
    const label = `${baseName}${c.posts ? ` (${c.posts})` : ""}`;
    sel.append(new Option(label, val));
  }
  sel.value = cur;
}

function avatarBox(src, name, cls) {
  const box = mk("span", cls);
  const letter = (name || "?").trim().slice(0, 1) || "?";
  if (!src) {
    box.classList.add("is-letter");
    box.textContent = letter;
    return box;
  }
  const img = document.createElement("img");
  img.alt = "";
  img.referrerPolicy = "no-referrer";
  img.src = /^https?:/i.test(src) ? src : thumbURL(src, 120);
  img.addEventListener("load", () => box.classList.add("is-ready"));
  img.addEventListener("error", () => {
    img.remove();
    box.classList.add("is-letter");
    box.textContent = letter;
  });
  box.append(img);
  return box;
}

function renderCreatorWall() {
  const grid = $("creatorGrid");
  if (!grid) return;
  const list = state.gallery.creators || [];
  $("creatorMeta").textContent = list.length ? `共 ${list.length} 位 · 最近在前` : "";
  $("creatorEmpty").hidden = !!list.length;
  grid.innerHTML = "";
  for (const c of list) grid.append(creatorCard(c));
}

function creatorCard(c) {
  const card = mk("article", "wall-card");
  card.tabIndex = 0;
  card.dataset.sec = c.sec_uid || "";
  card.title = c.url || c.sec_uid || c.folder || "";

  const cover = mk("div", "wall-cover");
  if (c.cover) fillThumb(cover, c.cover, { width: 480 });
  else cover.classList.add("is-empty");

  const shade = mk("div", "wall-shade");
  const body = mk("div", "wall-body");
  body.append(avatarBox(c.cover, c.nickname, "wall-avatar"));

  const info = mk("div", "wall-info");
  const displayName = c.display_name || c.group || c.remark || c.nickname || c.folder || "未命名博主";
  info.append(mk("div", "wall-name", displayName));
  const bits = [];
  const works = c.posts || c.last_count || 0;
  if (works) bits.push(`${works} 条作品`);
  if (c.files) bits.push(`${c.files} 个文件`);
  if (c.bytes) bits.push(fmtBytes(c.bytes));
  if (!c.local) bits.push("本地还没有");
  info.append(mk("div", "wall-meta", bits.join(" · ") || "等待下载"));
  const when = c.last_active || c.last_download_at || c.last_parsed_at || "";
  const subText = c.remark && c.nickname && c.remark !== c.nickname && !c.group
    ? `原名 ${c.nickname}${when ? " · " + when.slice(0, 10) : ""}`
    : (when ? `最近 ${when.slice(0, 16)}` : (c.local ? "" : "只记了主页，还没解析过"));
  info.append(mk("div", "wall-sub", subText));
  const plats = (c.platforms || []).filter(Boolean);
  if (plats.length) {
    const pills = mk("div", "plat-pills");
    for (const pl of plats) {
      pills.append(mk("span", `plat-badge is-${pl}`, platformLabel(pl)));
    }
    info.append(pills);
  }
  body.append(info);

  card.append(cover, shade, body);

  const edit = mk("button", "wall-edit");
  edit.type = "button";
  edit.title = "设置博主备注";
  edit.setAttribute("aria-label", "设置博主备注");
  edit.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11.3 2.7l2 2L5.5 12.5H3.5v-2z"/></svg>';
  edit.addEventListener("click", async (ev) => {
    ev.stopPropagation();
    await promptCreatorRemark(c);
  });
  card.append(edit);

  if (c.sec_uid) {
    const del = mk("button", "wall-del");
    del.type = "button";
    del.title = "移出名单（不会删掉已下载的文件）";
    del.setAttribute("aria-label", "移出名单");
    del.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>';
    del.addEventListener("click", async (ev) => {
      ev.stopPropagation();
      if (!window.confirm(`把「${c.nickname || "这位博主"}」移出名单？已经下载的文件不动。`)) return;
      await api("/api/creators/remove", { sec_uid: c.sec_uid });
      loadGallery(true);
    });
    card.append(del);
  }

  card.addEventListener("click", () => openCreator(c));
  card.addEventListener("contextmenu", (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    const items = [
      { label: "选择封面…", onClick: () => openCoverPicker(c) },
      { label: "恢复默认封面", onClick: () => setCreatorCover("", c) },
      { sep: true },
      { label: "隐藏画廊", onClick: () => openCreator(c, { comfyMode: true }) },
      { label: "备注…", onClick: () => promptCreatorRemark(c) },
    ];
    if (c.path) {
      items.push({ label: "打开文件夹", onClick: () => openFolder(c.path) });
    }
    if (c.sec_uid || c.folder || c.group || c.path) {
      items.push({ sep: true });
      if (c.sec_uid) {
        items.push({
          label: "移出名单",
          danger: true,
          onClick: async () => {
            if (!window.confirm(`把「${c.nickname || "这位博主"}」移出名单？已经下载的文件不动。`)) return;
            await api("/api/creators/remove", { sec_uid: c.sec_uid });
            loadGallery(true);
          },
        });
      }
      items.push({
        label: "删除画廊及全部作品…",
        danger: true,
        onClick: () => deleteCreatorGallery(c),
      });
    }
    openContextMenu(ev.clientX, ev.clientY, items);
  });
  card.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openCreator(c);
    }
  });
  return card;
}

/* ---------------- 本地作品库（点博主观摩已下载的作品） ---------------- */

async function deleteCreatorGallery(target) {
  if (!target) return false;
  const name = target.nickname || target.group || target.folder || "这位博主";
  if (!window.confirm(`确定删除「${name}」的画廊及全部已下载作品？\n\n该博主文件夹（含截帧与 ComfyUI 成品）将移入回收站，并从博主名单中移除。`)) {
    return false;
  }
  const r = await api("/api/creators/delete_gallery", {
    sec_uid: target.sec_uid || "",
    folder: target.folder || "",
    group: target.group || "",
  });
  if (!r.ok) {
    showToast(r.message || "删除画廊失败", "error");
    return false;
  }
  showToast(`已删除「${name}」画廊及全部作品`, "success");
  if (state.view === "creator") setView("library");
  await loadGallery(true);
  return true;
}

function fmtBytes(n) {
  if (!n) return "";
  const units = ["B", "KB", "MB", "GB"];
  let v = n, i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i += 1; }
  return `${v >= 10 || i === 0 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}

function fillLibAvatar(src, name) {
  const box = $("libAvatar");
  box.className = "lib-avatar";
  box.innerHTML = "";
  const letter = (name || "?").trim().slice(0, 1) || "?";
  if (!src) {
    box.classList.add("is-letter");
    box.textContent = letter;
    return;
  }
  const img = document.createElement("img");
  img.alt = "";
  img.referrerPolicy = "no-referrer";
  img.src = /^https?:/i.test(src) ? src : thumbURL(src, 160);
  img.addEventListener("load", () => box.classList.add("is-ready"));
  img.addEventListener("error", () => {
    img.remove();
    box.classList.add("is-letter");
    box.textContent = letter;
  });
  box.append(img);
}

async function promptCreatorRemark(c) {
  const cur = (c.remark || "").trim();
  const next = window.prompt(`给「${c.nickname || c.folder || "这位博主"}」设置备注（留空清除）：`, cur);
  if (next === null) return false;
  const remark = next.trim();
  try {
    const r = await api("/api/creators/remark", {
      sec_uid: c.sec_uid || "",
      folder: c.folder || "",
      group: c.group || "",
      nickname: c.nickname || "",
      uid: c.uid || "",
      remark,
    });
    if (!r.ok) {
      showToast(r.message || "保存备注失败");
      return false;
    }
    c.remark = r.remark || "";
    if (c.group && remark) c.group = remark;
    if (state.lib && ((c.group && state.lib.group === c.group) || (c.sec_uid && state.lib.sec_uid === c.sec_uid) || (c.folder && state.lib.folder === c.folder))) {
      state.lib.remark = c.remark;
      if (remark && state.lib.group) state.lib.group = remark;
    }
    showToast(c.remark ? `已备注为「${c.remark}」` : "已清除备注");
    state.gallery.dirty = true;
    if (state.view === "gallery") loadGallery(true);
    if (state.view === "creator") renderLibrary();
    return true;
  } catch (e) {
    showToast("保存备注失败：" + e.message);
    return false;
  }
}

/* ---------------- 博主详情页 ---------------- */

function openCreator(c, opts = {}) {
  if (state.parseJob) {
    showToast("正在解析，等它跑完再看作品");
    return;
  }
  const lib = state.lib;
  lib.key = c.group || c.sec_uid || c.folder || c.nickname || "";
  lib.group = c.group || "";
  lib.folder = c.folder || "";
  lib.path = c.path || "";
  lib.folders = c.folders || (c.folder ? [c.folder] : []);
  lib.nickname = c.nickname || "";
  lib.remark = c.remark || "";
  lib.uid = c.uid || "";
  lib.sec_uid = c.sec_uid || "";
  lib.url = c.url || "";
  lib.accounts = c.accounts || [];
  lib.platforms = c.platforms || [];
  lib.tab = c.last_tab === "favorite" ? "favorite" : "post";
  lib.posts = [];
  lib.filter = "all";
  lib.platformFilter = "all";
  lib.q = "";
  lib.sort = "newest";
  lib.shown = 60;
  lib.cover = c.cover || "";
  lib.comfyMode = !!opts.comfyMode;

  $("libSearch").value = "";
  if ($("libSort")) $("libSort").value = "newest";
  fillLibAvatar(c.cover || "", lib.group || lib.remark || lib.nickname);
  $("libTitle").textContent = lib.group || lib.remark || lib.nickname || "未命名博主";
  $("libUid").textContent = lib.remark && lib.nickname && lib.remark !== lib.nickname && !lib.group
    ? `原名 ${lib.nickname}${c.uid ? ` · UID ${c.uid}` : ""}`
    : (c.uid ? `UID ${c.uid}` : "CREATOR");
  renderLibAccountsBar();
  $("libMeta").textContent = "正在读取本地作品…";
  $("creatorStats").innerHTML = "";
  $("libNewest").hidden = !lib.sec_uid && !lib.accounts.length;
  $("postGrid").innerHTML = "";
  $("libMore").hidden = true;
  $("library").hidden = false;

  setView("creator");
  window.scrollTo({ top: 0, behavior: "smooth" });
  refreshLibrary();
}

function renderLibAccountsBar() {
  const bar = $("libAccountsBar");
  if (!bar) return;
  const accs = state.lib.accounts || [];
  if (!accs.length) {
    bar.hidden = true;
    bar.innerHTML = "";
    return;
  }
  bar.hidden = false;
  bar.innerHTML = "";
  for (const acc of accs) {
    const chip = mk("button", "lib-acc-chip");
    chip.type = "button";
    const pl = acc.platform || "";
    const badge = mk("span", `plat-badge is-${pl}`, platformLabel(pl) || "账号");
    const txt = mk("span", "", acc.nickname || acc.uid || acc.sec_uid || "主页");
    chip.append(badge, txt);
    chip.title = `点击预览 ${platformLabel(pl) || ""} 主页（右键可同步最新作品）`;
    chip.addEventListener("click", () => {
      if (!acc.sec_uid) {
        showToast("还没有记录她的主页链接：去「发现 → + 指定链接下载」贴一次主页链接，就会记住。");
        return;
      }
      openAccountDiscover(acc);
    });
    chip.addEventListener("contextmenu", (ev) => {
      ev.preventDefault();
      openContextMenu(ev.clientX, ev.clientY, [
        { label: `预览 ${platformLabel(pl) || ""} 主页`, onClick: () => openAccountDiscover(acc) },
        { label: `同步 ${platformLabel(pl) || ""} 最新作品`, onClick: () => jumpParseAccount(acc) },
      ]);
    });
    bar.append(chip);
  }
}

function openAccountDiscover(acc) {
  if (!acc || !acc.sec_uid) return;
  setView("discover");
  if (acc.sec_uid.startsWith("xhs_")) {
    openDiscoverUser("xhs", acc.sec_uid.slice(4), acc.nickname, "", acc.url);
  } else if (acc.sec_uid.startsWith("wb_")) {
    openDiscoverUser("weibo", acc.sec_uid.slice(3), acc.nickname, "", acc.url);
  } else if (acc.sec_uid.startsWith("ig_")) {
    openDiscoverUser("instagram", acc.sec_uid.slice(3), acc.nickname, "", acc.url);
  } else if (acc.sec_uid.startsWith("x_")) {
    openDiscoverUser("x", acc.sec_uid.slice(2), acc.nickname, "", acc.url);
  } else {
    openDiscoverUser("douyin", acc.sec_uid, acc.nickname, "", acc.url);
  }
}

function jumpParseAccount(acc) {
  if (!acc) return;
  if (state.running) { showToast("正在下载，等下载完再解析新的"); return; }
  if (state.parseJob) { showToast("上一个还在解析，等它跑完再换链接"); return; }
  setView("download");
  setMode("user");
  state.tab = acc.last_tab === "favorite" ? "favorite" : "post";
  $("link").value = acc.url || acc.sec_uid;
  doParse();
}

async function refreshLibrary(force) {
  const lib = state.lib;
  if (!lib.key) return;
  const q = new URLSearchParams();
  if (lib.group) q.set("group", lib.group);
  if (lib.folder) q.set("folder", lib.folder);
  if (lib.sec_uid) q.set("sec_uid", lib.sec_uid);
  if (force) q.set("refresh", "1");
  try {
    const r = await api("/api/library?" + q.toString());
    if (!r.ok) {
      $("libMeta").textContent = r.message || "读取失败";
      return;
    }
    lib.posts = r.posts || [];
    lib.files = r.files || 0;
    lib.bytes = r.bytes || 0;
    lib.exists = !!r.exists;
    if (r.group !== undefined) lib.group = r.group || "";
    lib.folder = r.folder || lib.folder;
    lib.path = r.path || lib.path;
    if (r.folders) lib.folders = r.folders;
    if (r.accounts) lib.accounts = r.accounts;
    if (r.platforms) lib.platforms = r.platforms;
    if (r.nickname) lib.nickname = r.nickname;
    lib.remark = r.remark || "";
    if (r.sec_uid) lib.sec_uid = r.sec_uid;
    if (r.url) lib.url = r.url;
    if (r.cover !== undefined) {
      lib.cover = r.cover || "";
      fillLibAvatar(lib.cover, lib.group || lib.remark || lib.nickname);
    }
    $("libNewest").hidden = !lib.sec_uid && !lib.accounts.length;
    renderLibAccountsBar();
    renderLibrary();
  } catch (e) {
    $("libMeta").textContent = "读取失败：" + e.message;
  }
}

function renderLibrary() {
  const lib = state.lib;
  const posts = lib.posts;
  $("libTitle").textContent = lib.group || lib.remark || lib.nickname || "未命名博主";
  $("libUid").textContent = lib.group
    ? `聚合画廊 · ${lib.accounts.length} 个平台账号 · ${lib.folders.length || 1} 个本地目录`
    : (lib.remark && lib.nickname && lib.remark !== lib.nickname
      ? `原名 ${lib.nickname}${lib.uid ? ` · UID ${lib.uid}` : ""}`
      : (lib.uid ? `UID ${lib.uid}` : "CREATOR"));
  $("libMeta").textContent = lib.exists
    ? `${posts.length} 条作品 · ${lib.files} 个文件${lib.bytes ? " · " + fmtBytes(lib.bytes) : ""}`
    : "本地还没有她的作品，可以点「下载最新作品」拉一次";

  const latest = posts.reduce((a, p) => ((p.time || "") > (a || "") ? p.time : a), "");
  const stats = $("creatorStats");
  stats.innerHTML = "";
  const rows = [
    ["作品", String(posts.length)],
    ["文件", String(lib.files || 0)],
    ["占用", fmtBytes(lib.bytes) || "—"],
    ["最近", latest ? latest.slice(0, 10) : "—"],
  ];
  for (const [k, v] of rows) {
    const box = mk("div", "lib-stat");
    box.append(mk("span", "lib-stat-num", v));
    box.append(mk("span", "lib-stat-label", k));
    stats.append(box);
  }

  const toolbarEl = document.querySelector("#viewCreator .creator-toolbar");
  const comfyBarEl = $("libComfyBar");
  if (lib.comfyMode) {
    if (toolbarEl) toolbarEl.hidden = true;
    if (comfyBarEl) comfyBarEl.hidden = false;
    renderCreatorComfyGallery();
    return;
  }
  if (toolbarEl) toolbarEl.hidden = false;
  if (comfyBarEl) comfyBarEl.hidden = true;

  const platBar = $("libPlatformFilters");
  const platCounts = { all: posts.length, douyin: 0, xhs: 0, weibo: 0, instagram: 0, x: 0 };
  const postPlats = (p) => (Array.isArray(p.platforms) && p.platforms.length ? p.platforms : (p.platform ? [p.platform] : []));
  for (const p of posts) {
    for (const pl of postPlats(p)) {
      if (pl) platCounts[pl] = (platCounts[pl] || 0) + 1;
    }
  }
  const activePlats = ["douyin", "xhs", "weibo", "instagram", "x"].filter((k) => platCounts[k] > 0);
  if (platBar) {
    platBar.hidden = activePlats.length <= 1;
    platBar.querySelectorAll(".tab").forEach((b) => {
      const pf = b.dataset.pf;
      const n = pf === "all" ? platCounts.all : (platCounts[pf] || 0);
      b.classList.toggle("is-on", pf === lib.platformFilter);
      b.textContent = pf === "all" ? `全部来源 ${n}` : `${platformLabel(pf)} ${n}`;
      b.hidden = pf !== "all" && n === 0;
    });
  }

  const platScoped = lib.platformFilter === "all"
    ? posts
    : posts.filter((p) => postPlats(p).includes(lib.platformFilter));

  const counts = { all: platScoped.length, 视频: 0, 图集: 0, 实况: 0 };
  for (const p of platScoped) counts[p.type] = (counts[p.type] || 0) + 1;
  document.querySelectorAll("#libFilters .tab").forEach((b) => {
    const t = b.dataset.ft;
    const n = t === "all" ? counts.all : (counts[t] || 0);
    b.classList.toggle("is-on", t === lib.filter);
    b.textContent = `${t === "all" ? "全部" : t} ${n}`;
    b.disabled = !n && t !== "all";
  });

  const needle = (lib.q || "").trim().toLowerCase();
  const list = platScoped.filter((p) => {
    if (lib.filter !== "all" && p.type !== lib.filter) return false;
    if (needle && !String(p.title || "").toLowerCase().includes(needle)) return false;
    return true;
  });
  if (lib.sort === "oldest") {
    list.sort((a, b) => (a.time || "").localeCompare(b.time || "") || (a.key || "").localeCompare(b.key || ""));
  } else if (lib.sort === "largest") {
    list.sort((a, b) => (b.bytes || 0) - (a.bytes || 0) || (b.time || "").localeCompare(a.time || ""));
  } else if (lib.sort === "most") {
    list.sort((a, b) => (b.count || 0) - (a.count || 0) || (b.time || "").localeCompare(a.time || ""));
  }

  const grid = $("postGrid");
  grid.innerHTML = "";
  if (!list.length) {
    grid.append(mk("div", "empty", lib.exists
      ? (needle ? "没有搜到符合条件的作品。" : "这个分类下还没有作品。")
      : "本地还没有她的作品。"));
    $("libMore").hidden = true;
    return;
  }
  for (const p of list.slice(0, lib.shown)) grid.append(postTile(p));
  $("libMore").hidden = list.length <= lib.shown;
  $("libMore").textContent = `加载更多（还有 ${list.length - lib.shown} 条）`;
}

function renderCreatorComfyGallery() {
  const lib = state.lib;
  const comfyPosts = (lib.posts || []).filter((p) => Array.isArray(p.comfy) && p.comfy.length > 0);
  const totalImgs = comfyPosts.reduce((acc, p) => acc + p.comfy.length, 0);

  const countEl = $("libComfyCount");
  if (countEl) countEl.textContent = `ComfyUI 生成图 · ${comfyPosts.length} 组 / 共 ${totalImgs} 张`;

  const grid = $("postGrid");
  grid.innerHTML = "";
  $("libMore").hidden = true;
  if (!comfyPosts.length) {
    grid.append(mk("div", "empty", "这位博主还没有用 ComfyUI 生成的图片。"));
    return;
  }

  for (const p of comfyPosts) {
    const comfyFiles = p.comfy;
    const first = comfyFiles[0];
    const tile = mk("div", "post is-comfy-tile");
    tile.tabIndex = 0;
    tile.title = p.title || first.name || "";

    const cover = mk("div", "post-cover");
    fillThumb(cover, first.path, { width: 320, noImgDrag: true });
    if (comfyFiles.length > 1) cover.append(mk("span", "post-count", `${comfyFiles.length} 个`));
    cover.append(mk("span", "post-badge", "工作流"));
    const titleEl = mk("div", "post-title", p.title || first.name || "ComfyUI 生成图");
    tile.append(cover, titleEl);

    const openComfyPost = () => {
      const virtualPost = {
        title: p.title || first.name || "隐藏画廊",
        files: comfyFiles,
        frames: [],
        comfy: [],
        creator: p.creator || lib,
        platform: p.platform || "",
        type: "图集",
        time: p.time || "",
      };
      openViewer(virtualPost);
      state.viewer.compareActive = false;
    };
    tile.addEventListener("click", openComfyPost);
    tile.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openComfyPost();
      }
    });
    tile.addEventListener("contextmenu", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      openContextMenu(ev.clientX, ev.clientY, [
        { label: "打开", onClick: openComfyPost },
        { label: "查看所属原作品", onClick: () => openViewer(p) },
        { sep: true },
        { label: "打开所在文件夹", onClick: () => openFolder(first.path) },
        { label: "返回作品画廊", onClick: () => { lib.comfyMode = false; renderLibrary(); } },
      ]);
    });
    grid.append(tile);
  }
}

function guessDragMime(filename, kind) {
  const ext = (filename.split(".").pop() || "").toLowerCase();
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  if (ext === "gif") return "image/gif";
  if (ext === "bmp") return "image/bmp";
  if (ext === "avif") return "image/avif";
  if (ext === "mp4") return "video/mp4";
  if (ext === "mov") return "video/quicktime";
  if (ext === "webm") return "video/webm";
  return kind === "video" ? "video/mp4" : "image/jpeg";
}

function pickPostDragFile(p) {
  const files = (p && p.files) || [];
  const normalImg = files.find((f) => f && f.kind !== "video" && !/\.(heic|heif)$/i.test(f.name || f.path || ""));
  if (normalImg) return normalImg;
  const anyImg = files.find((f) => f && f.kind !== "video");
  if (anyImg) return anyImg;
  const frames = (p && p.frames) || [];
  if (frames.length) return frames[0];
  if (files.length) return files[0];
  if (p && p.cover && !/^https?:/i.test(p.cover)) {
    return { path: p.cover, name: "", kind: "image" };
  }
  return null;
}

function attachAssetDrag(el, file, opts) {
  const o = opts || {};
  const rawPath = file && file.path;
  if (!rawPath || /^https?:/i.test(rawPath)) return;
  const rawName = (file.name || rawPath.split(/[\\/]/).pop() || "image.jpg").replace(/[:\\/\r\n]/g, "_");
  const isHeic = /\.(heic|heif)$/i.test(rawName);
  const ver = file.mtime ? "&v=" + encodeURIComponent(String(file.mtime)) : "";
  const relUrl = "/api/asset?path=" + encodeURIComponent(rawPath) + (isHeic ? "&preview=1" : "") + ver;
  const absUrl = new URL(relUrl, window.location.href).href;
  const filename = isHeic ? rawName.replace(/\.(heic|heif)$/i, ".jpg") : rawName;
  const mime = guessDragMime(filename, file.kind);

  el.draggable = true;
  el.addEventListener("dragstart", (ev) => {
    if (o.ignoreSelector && ev.target && ev.target.closest(o.ignoreSelector)) {
      ev.preventDefault();
      return;
    }
    const dt = ev.dataTransfer;
    if (!dt) return;
    dt.effectAllowed = "copy";
    dt.setData("text/uri-list", absUrl);
    dt.setData("text/plain", absUrl);
    dt.setData("text/html", `<img src="${escapeHtml(absUrl)}" alt="${escapeHtml(filename)}">`);
    dt.setData("DownloadURL", `${mime}:${filename}:${absUrl}`);
    if (o.dragImageEl) {
      const img = o.dragImageEl();
      if (img && img.complete && img.naturalWidth > 0) {
        try {
          dt.setDragImage(img, Math.min(48, img.width / 2), Math.min(48, img.height / 2));
        } catch (e) { /* 忽略 */ }
      }
    }
    el.classList.add("is-dragging");
  });
  el.addEventListener("dragend", () => {
    el.classList.remove("is-dragging");
  });
}

function postTile(p, opts) {
  const o = opts || {};
  const tile = mk("div", "post");
  tile.tabIndex = 0;
  tile.title = p.title;

  const cover = mk("div", "post-cover");
  fillThumb(cover, p.cover || "", { width: 320, noImgDrag: true });
  if (p.count > 1) cover.append(mk("span", "post-count", `${p.count} 个`));
  if (p.frames && p.frames.length) cover.append(mk("span", "post-frames", `截图 ${p.frames.length}`));
  if (p.comfy && p.comfy.length) cover.append(mk("span", "post-comfy", `工作流 ${p.comfy.length}`));
  const badge = mk("span", "post-badge", p.type);
  badge.dataset.type = p.type;
  cover.append(badge);
  const plats = (Array.isArray(p.platforms) && p.platforms.length)
    ? p.platforms.filter((pl) => platformLabel(pl))
    : (p.platform && platformLabel(p.platform) ? [p.platform] : []);
  if (plats.length > 1) {
    const pWrap = mk("div", "post-plat-group");
    for (const pl of plats) {
      pWrap.append(mk("span", `post-plat is-${pl}`, platformLabel(pl)));
    }
    cover.append(pWrap);
  } else if (plats.length === 1) {
    cover.append(mk("span", `post-plat is-${plats[0]}`, platformLabel(plats[0])));
  }
  if (o.creator && p.creator) {
    cover.append(mk("span", "post-owner", p.creator.display_name || p.creator.remark || p.creator.nickname || p.creator.folder || ""));
  }
  if (p.files && p.files.length) {
    const del = mk("button", "post-del");
    del.type = "button";
    del.title = "移入回收站";
    del.setAttribute("aria-label", "移入回收站");
    del.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>';
    del.addEventListener("click", (ev) => {
      ev.stopPropagation();
      deletePostFiles(p, del);
    });
    cover.append(del);
  }

  tile.addEventListener("contextmenu", (ev) => {
    const refFile = pickPostDragFile(p) || (p.files && p.files[0]);
    const items = [];
    if (postImgs.length) {
      const allPicked = postImgs.every((f) => state.comfy.files.has(f.path));
      items.push({
        label: allPicked
          ? `移出批处理 (${postImgs.length} 张图)`
          : `加入批处理 (${postImgs.length} 张图)`,
        onClick: () => {
          togglePostComfyPick(allPicked ? false : true);
          showToast(allPicked ? "已从批处理列表移除整条作品" : `已将 ${postImgs.length} 张图片加入批处理`);
        },
      });
    }
    if (refFile && refFile.path) {
      items.push({ label: "打开所在文件夹", onClick: () => openFolder(folderOf(refFile.path)) });
    }
    const coverCandidate = (p.cover && !/^https?:/i.test(p.cover) ? p.cover : "") || (postImgs[0] && postImgs[0].path) || "";
    const targetCreator = p.creator || (state.view === "creator" && state.lib.key ? state.lib : null);
    if (coverCandidate && targetCreator) {
      items.push({
        label: "设为博主封面",
        onClick: () => setCreatorCover(coverCandidate, targetCreator),
      });
    }
    if (p.files && p.files.length) {
      if (items.length) items.push({ sep: true });
      items.push({
        label: `删除整条作品 (${p.files.length})`,
        danger: true,
        onClick: () => deletePostFiles(p),
      });
    }
    if (!items.length) return;
    ev.preventDefault();
    ev.stopPropagation();
    openContextMenu(ev.clientX, ev.clientY, items);
  });

  const body = mk("div", "post-body");
  body.append(mk("div", "post-title", p.title));
  body.append(mk("div", "post-date", (p.time || p.date || "").slice(0, 16)));

  tile.append(cover, body);

  const postImgs = extractPostImages(p);
  const pickBadge = mk("span", "post-pick-badge", "");
  pickBadge.hidden = !state.comfy.pickMode;
  cover.append(pickBadge);

  function syncTilePickUI() {
    const pickedCnt = postImgs.filter((f) => state.comfy.files.has(f.path)).length;
    const isPicked = pickedCnt > 0;
    tile.classList.toggle("is-picked", isPicked);
    pickBadge.hidden = !state.comfy.pickMode && !isPicked;
    if (isPicked) {
      pickBadge.textContent = postImgs.length > 1 ? `已选 ${pickedCnt}/${postImgs.length}` : "已选";
    } else {
      pickBadge.textContent = postImgs.length ? `选 ${postImgs.length} 图` : "无图";
    }
  }
  syncTilePickUI();
  tile._syncPickUI = syncTilePickUI;

  function togglePostComfyPick(forceAdd) {
    if (!postImgs.length) return false;
    const allPicked = postImgs.every((f) => state.comfy.files.has(f.path));
    const shouldAdd = typeof forceAdd === "boolean" ? forceAdd : !allPicked;
    if (shouldAdd) {
      postImgs.forEach((f) => state.comfy.files.set(f.path, { path: f.path, name: f.name, mtime: f.mtime || f.size || "" }));
    } else {
      postImgs.forEach((f) => state.comfy.files.delete(f.path));
    }
    syncTilePickUI();
    updateComfyPickBar();
    return true;
  }
  tile._pickAllForComfy = togglePostComfyPick;

  attachAssetDrag(tile, pickPostDragFile(p), {
    ignoreSelector: "button",
    dragImageEl: () => cover.querySelector("img"),
  });
  attachComfyDrop(tile, () => {
    const f = pickPostDragFile(p);
    return f ? f.path : "";
  }, {
    onImported: (res) => {
      if (!res || !res.file) return;
      if (!Array.isArray(p.comfy)) p.comfy = [];
      p.comfy.push(res.file);
    },
  });
  tile.addEventListener("click", (ev) => {
    if (ev.shiftKey) {
      ev.preventDefault();
      const siblings = Array.from(tile.parentElement?.querySelectorAll(".post") || []);
      const curIdx = siblings.indexOf(tile);
      const anchorIdx = state.comfy.lastPostTile ? siblings.indexOf(state.comfy.lastPostTile) : curIdx;
      const from = anchorIdx >= 0 ? Math.min(anchorIdx, curIdx) : curIdx;
      const to = anchorIdx >= 0 ? Math.max(anchorIdx, curIdx) : curIdx;
      let touched = 0;
      for (let i = from; i <= to; i++) {
        if (siblings[i]?._pickAllForComfy?.(true)) touched += 1;
      }
      if (!touched) showToast("所选范围内没有可处理的图片");
      else if (to > from) showToast(`已将范围内 ${touched} 条作品的图片加入批处理`);
      return;
    }
    if (ev.ctrlKey || ev.metaKey || state.comfy.pickMode) {
      if (ev.ctrlKey || ev.metaKey) ev.preventDefault();
      if (!postImgs.length) {
        showToast("这条作品没有可处理的图片或截帧");
        return;
      }
      state.comfy.lastPostTile = tile;
      togglePostComfyPick();
      return;
    }
    state.comfy.lastPostTile = tile;
    openViewer(p);
  });
  tile.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      tile.click();
    }
  });
  return tile;
}

/* ---------------- 大图 / 视频预览 ---------------- */

function updateViewerComfyToggle() {
  const btn = $("viewerComfyToggle");
  if (!btn) return;
  const v = state.viewer;
  const cnt = (v.comfyFiles || []).length;
  if (v.subMode === "comfy") {
    btn.textContent = "← 返回主画廊";
    btn.classList.add("is-comfy-picking");
    btn.title = "返回当前 Post 的原图与视频主画廊";
  } else {
    btn.textContent = `工作流子画廊 (${cnt})`;
    btn.classList.remove("is-comfy-picking");
    btn.title = cnt ? `点此进入查看 ${cnt} 张工作流成品` : "点此进入工作流子画廊（可拖入图片）";
  }
}

function setViewerSubMode(mode) {
  const v = state.viewer;
  const next = mode === "comfy" ? "comfy" : "main";
  if (v.subMode === "main") v.mainIndex = v.index;
  else v.comfyIndex = v.index;

  v.subMode = next;
  if (next === "comfy") {
    v.files = v.comfyFiles;
    v.index = v.files.length ? Math.min(v.comfyIndex, v.files.length - 1) : 0;
  } else {
    v.files = v.mainFiles;
    v.index = v.files.length ? Math.min(v.mainIndex, v.files.length - 1) : 0;
  }
  v.pickAnchor = v.index;
  updateViewerComfyToggle();
  renderViewerThumbs();
  renderViewerFrames();
  renderViewerComfy();
  showViewerFile();
}

function isComfySelectableFile(f) {
  return !!(f && f.path && f.kind !== "video" && COMFY_IMG_RE.test(f.name || f.path));
}

function syncViewerThumbsPicked() {
  const v = state.viewer;
  const mark = (container, sel) => {
    if (!container) return;
    container.querySelectorAll(sel).forEach((btn) => {
      const idx = Number(btn.dataset.idx);
      const file = v.files[idx];
      btn.classList.toggle("is-comfy-picked", !!(file && state.comfy.files.has(file.path)));
    });
  };
  mark($("viewerThumbs"), ".viewer-thumb-btn");
  mark($("viewerFrames"), ".viewer-frame-thumb");
  mark($("viewerComfy"), ".viewer-comfy-thumb");
  syncViewerComfyBtn(v.files[v.index]);
}

function handleViewerThumbClick(idx, ev) {
  const v = state.viewer;
  if (ev && ev.shiftKey) {
    ev.preventDefault();
    const anchor = Number.isInteger(v.pickAnchor) ? v.pickAnchor : v.index;
    const from = Math.min(anchor, idx);
    const to = Math.max(anchor, idx);
    let added = 0;
    for (let i = from; i <= to; i++) {
      const file = v.files[i];
      if (!isComfySelectableFile(file)) continue;
      state.comfy.files.set(file.path, { path: file.path, name: file.name || file.path, mtime: file.mtime || file.size || "" });
      added += 1;
    }
    v.index = idx;
    showViewerFile();
    syncViewerThumbsPicked();
    updateComfyPickBar();
    syncAllPickTiles();
    showToast(added ? `已连选 ${added} 张图片加入批处理` : "所选范围内没有可批处理的图片");
    return;
  }
  if (ev && (ev.ctrlKey || ev.metaKey)) {
    ev.preventDefault();
    const file = v.files[idx];
    if (!isComfySelectableFile(file)) {
      showToast("该文件不是可批处理的图片格式");
      return;
    }
    if (state.comfy.files.has(file.path)) {
      state.comfy.files.delete(file.path);
    } else {
      state.comfy.files.set(file.path, { path: file.path, name: file.name || file.path, mtime: file.mtime || file.size || "" });
    }
    v.pickAnchor = idx;
    syncViewerThumbsPicked();
    updateComfyPickBar();
    syncAllPickTiles();
    return;
  }
  v.pickAnchor = idx;
  v.index = idx;
  showViewerFile();
}

function openViewer(post) {
  const v = state.viewer;
  v.post = post;
  v.mainFiles = [...(post.files || []), ...(post.frames || [])];
  v.comfyFiles = [...(post.comfy || [])];
  v.subMode = "main";
  v.mainIndex = 0;
  v.pickAnchor = 0;
  v.comfyIndex = 0;
  v.files = v.mainFiles;
  v.index = 0;
  v.compareActive = false;
  v.comparePos = 100;
  v.compareTargetPath = "";
  v.title = post.title;
  v.creator = post.creator
    ? (post.creator.nickname || post.creator.folder || "")
    : "";
  $("viewerTitle").textContent = post.title || "";
  $("viewerMeta").textContent = [
    state.viewer.creator,
    platformLabel(post.platform),
    post.type,
    (post.time || "").slice(0, 16),
  ].filter(Boolean).join(" · ");
  updateViewerComfyToggle();
  renderViewerThumbs();
  renderViewerFrames();
  renderViewerComfy();
  showViewerFile();
  $("viewer").showModal();
}

function renderViewerThumbs() {
  const bar = $("viewerThumbs");
  const jump = $("viewerJump");
  const v = state.viewer;
  const files = v.files || [];
  if (jump) {
    jump.innerHTML = "";
    if (files.length > 1) {
      jump.hidden = false;
      files.forEach((f, i) => {
        const opt = document.createElement("option");
        opt.value = String(i);
        const tag = f.is_comfy ? "工作流" : (f.is_frame ? "截图" : (f.kind === "video" ? "视频" : "图片"));
        opt.textContent = `第 ${i + 1} / ${files.length} 个 (${tag})`;
        jump.append(opt);
      });
      jump.value = String(v.index);
    } else {
      jump.hidden = true;
    }
  }
  if (!bar) return;
  bar.innerHTML = "";
  if (v.subMode !== "main" || files.length <= 1) {
    bar.hidden = true;
    return;
  }
  bar.hidden = false;
  files.forEach((file, idx) => {
    const btn = mk("button", "viewer-thumb-btn");
    btn.type = "button";
    btn.dataset.idx = String(idx);
    btn.title = `第 ${idx + 1} 个：${file.name || ""}（Ctrl+点击单选批处理，Shift+点击连选）`;
    if (idx === v.index) btn.classList.add("is-active");
    if (state.comfy.files.has(file.path)) btn.classList.add("is-comfy-picked");
    if (file.kind === "video") {
      const box = mk("span", "viewer-thumb-video", "视频");
      btn.append(box);
    } else {
      const img = document.createElement("img");
      img.src = thumbURL(file.path, 120, file.mtime || file.size || "");
      img.alt = "";
      img.draggable = false;
      btn.append(img);
    }
    btn.append(mk("span", "viewer-thumb-num", String(idx + 1)));
    btn.addEventListener("click", (ev) => handleViewerThumbClick(idx, ev));
    bar.append(btn);
  });
}

function renderViewerFrames() {
  const box = $("viewerFrames");
  if (!box) return;
  const v = state.viewer;
  if (v.subMode !== "main") {
    box.innerHTML = "";
    box.hidden = true;
    return;
  }
  const frames = [];
  v.files.forEach((f, idx) => {
    if (f && f.is_frame) frames.push({ file: f, idx });
  });
  box.innerHTML = "";
  if (!frames.length) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  box.append(mk("span", "viewer-frames-label", `作品截图 (${frames.length})`));
  for (const { file, idx } of frames) {
    const btn = mk("button", "viewer-frame-thumb");
    btn.type = "button";
    btn.title = `${file.name || "截图"}（点击查看，Ctrl/Shift 选入批处理，可直接拖出）`;
    btn.dataset.idx = String(idx);
    if (idx === v.index) btn.classList.add("is-active");
    if (state.comfy.files.has(file.path)) btn.classList.add("is-comfy-picked");
    const img = document.createElement("img");
    img.src = thumbURL(file.path, 160, file.mtime || file.size || "");
    img.alt = file.name || "";
    img.draggable = false;
    btn.append(img);
    attachAssetDrag(btn, file, { dragImageEl: () => img });
    btn.addEventListener("click", (ev) => handleViewerThumbClick(idx, ev));
    box.append(btn);
  }
}

function syncViewerFramesActive() {
  const cur = String(state.viewer.index);
  const tbar = $("viewerThumbs");
  if (tbar && !tbar.hidden) {
    tbar.querySelectorAll(".viewer-thumb-btn").forEach((btn) => {
      const on = btn.dataset.idx === cur;
      btn.classList.toggle("is-active", on);
      if (on) btn.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
  }
  const jump = $("viewerJump");
  if (jump && !jump.hidden) jump.value = cur;
  const box = $("viewerFrames");
  if (box && !box.hidden) {
    box.querySelectorAll(".viewer-frame-thumb").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.idx === cur);
    });
  }
  const cbox = $("viewerComfy");
  if (cbox && !cbox.hidden) {
    cbox.querySelectorAll(".viewer-comfy-thumb").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.idx === cur);
    });
  }
}

function renderViewerComfy() {
  const box = $("viewerComfy");
  if (!box) return;
  const v = state.viewer;
  box.innerHTML = "";
  if (v.subMode !== "comfy") {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  const outputs = v.comfyFiles || [];
  const head = mk("div", "viewer-comfy-head");
  head.append(mk("span", "viewer-comfy-title", `工作流子画廊 (${outputs.length})`));
  head.append(mk("span", "viewer-comfy-sub", "可直接拖入图片至此，或点击缩略图查看/拖出"));
  box.append(head);

  if (!outputs.length) {
    box.append(mk("div", "viewer-comfy-empty", "当前作品还没有工作流成品。把图片拖到这里，会自动按当前主画廊照片规范命名并归入。"));
    return;
  }

  const strip = mk("div", "viewer-comfy-strip");
  outputs.forEach((file, idx) => {
    const btn = mk("button", "viewer-comfy-thumb");
    btn.type = "button";
    btn.title = `${file.name || "工作流成品"}（点击查看，Ctrl/Shift 选入批处理，可直接拖出）`;
    btn.dataset.idx = String(idx);
    if (idx === v.index) btn.classList.add("is-active");
    if (state.comfy.files.has(file.path)) btn.classList.add("is-comfy-picked");
    const img = document.createElement("img");
    img.src = thumbURL(file.path, 160, file.mtime || file.size || "");
    img.alt = file.name || "";
    img.draggable = false;
    btn.append(img);
    attachAssetDrag(btn, file, { dragImageEl: () => img });
    btn.addEventListener("click", (ev) => handleViewerThumbClick(idx, ev));
    strip.append(btn);
  });
  box.append(strip);
}

async function deletePostFiles(p, triggerBtn) {
  if (!p || !p.files || !p.files.length) return;
  const n = p.files.length;
  const label = p.title ? `「${p.title}」` : "这条作品";
  if (!window.confirm(`把${label}（${n} 个文件）移到回收站？`)) return;
  if (triggerBtn) triggerBtn.disabled = true;
  try {
    const delPaths = p.files.map((f) => f.path);
    const r = await api("/api/post/delete", { paths: delPaths });
    if (!r.ok) {
      showToast(r.message || "删除失败");
      return;
    }
    removeComfyPickedPaths(delPaths);
    showToast(`已将 ${r.deleted || n} 个文件移到回收站`);
    state.gallery.dirty = true;
    if (state.view === "gallery") loadGallery(true);
    if (state.view === "creator" && state.lib.key) refreshLibrary(true);
  } catch (e) {
    showToast("删除失败：" + e.message);
  } finally {
    if (triggerBtn) triggerBtn.disabled = false;
  }
}

function hideContextMenu() {
  const menu = $("ctxMenu");
  if (!menu) return;
  menu.hidden = true;
  menu.innerHTML = "";
}

function openContextMenu(x, y, items) {
  const menu = $("ctxMenu");
  if (!menu || !items || !items.length) return;
  const host = $("viewer")?.open ? $("viewer") : document.body;
  if (menu.parentElement !== host) host.append(menu);
  menu.innerHTML = "";
  for (const it of items) {
    if (it.sep) {
      menu.append(mk("div", "ctx-sep"));
      continue;
    }
    const btn = mk("button", "ctx-item" + (it.danger ? " is-danger" : ""), it.label);
    btn.type = "button";
    btn.role = "menuitem";
    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      hideContextMenu();
      it.onClick();
    });
    menu.append(btn);
  }
  menu.hidden = false;
  menu.style.left = "0px";
  menu.style.top = "0px";
  const rect = menu.getBoundingClientRect();
  const left = Math.max(8, Math.min(x, window.innerWidth - rect.width - 8));
  const top = Math.max(8, Math.min(y, window.innerHeight - rect.height - 8));
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
}

document.addEventListener("click", (ev) => {
  const menu = $("ctxMenu");
  if (menu && !menu.hidden && !menu.contains(ev.target)) hideContextMenu();
});
window.addEventListener("resize", hideContextMenu);
window.addEventListener("scroll", hideContextMenu, true);

function appendViewerFrame(r) {
  const v = state.viewer;
  if (!r || !r.path) return;
  const item = { name: r.name || "", path: r.path, kind: "image", is_frame: true, mtime: r.mtime || Date.now() };
  if (v.post) {
    if (!Array.isArray(v.post.frames)) v.post.frames = [];
    v.post.frames.push(item);
  }
  v.files.push(item);
  $("viewerCount").textContent = v.files.length ? `${v.index + 1} / ${v.files.length}` : "";
  $("viewerPrev").hidden = v.files.length < 2;
  $("viewerNext").hidden = v.files.length < 2;
  renderViewerThumbs();
  renderViewerFrames();
}

function clearViewerStage() {
  const v = state.viewer;
  if (v.compareObserver) {
    try { v.compareObserver.disconnect(); } catch (e) { /* 忽略 */ }
    v.compareObserver = null;
  }
  if (v.video) {
    try {
      v.video.pause();
      v.video.removeAttribute("src");
      v.video.load();
    } catch (e) { /* 忽略 */ }
    v.video = null;
  }
  $("viewerStage").innerHTML = "";
}

function viewerFileStem(file) {
  const raw = (file && (file.name || file.path)) || "";
  const base = raw.split(/[\\/]/).pop() || "";
  return base.replace(/\.[^.]+$/, "");
}

function stripComfySuffix(stem) {
  return String(stem || "").replace(/(?:_comfy(?:_.*)?|_\d{5}_?)+$/i, "");
}

function viewerFileSrc(f) {
  const ver = f.mtime || (f.is_comfy ? Date.now() : "");
  const base = "/api/asset?path=" + encodeURIComponent(f.path) + (ver ? "&v=" + encodeURIComponent(String(ver)) : "");
  return /\.(heic|heif)$/i.test(f.name || "") ? base + "&preview=1" : base;
}

function findComparePair(f) {
  if (!f || f.kind === "video") return null;
  const v = state.viewer;
  const mainImgs = (v.mainFiles || []).filter((x) => x && x.kind !== "video");
  const comfyImgs = (v.comfyFiles || []).filter((x) => x && x.kind !== "video");
  if (!mainImgs.length || !comfyImgs.length) return null;

  if (f.is_comfy) {
    const fStem = viewerFileStem(f);
    const origStemOnly = fStem.replace(/_comfy(?:_.*)?$/i, "");
    const origStem = stripComfySuffix(fStem);
    let orig = f.source_path ? mainImgs.find((x) => x.path === f.source_path) : null;
    if (!orig) orig = mainImgs.find((x) => viewerFileStem(x) === origStemOnly);
    if (!orig && origStem !== origStemOnly) orig = mainImgs.find((x) => viewerFileStem(x) === origStem);
    if (!orig && mainImgs.length === 1) orig = mainImgs[0];
    if (!orig) return null;
    return { before: orig, after: f, candidates: [f] };
  }

  const fStem = viewerFileStem(f);
  const matches = comfyImgs.filter((c) => {
    if (c.source_path) return c.source_path === f.path;
    const cStem = viewerFileStem(c);
    return cStem.replace(/_comfy(?:_.*)?$/i, "") === fStem || stripComfySuffix(cStem) === fStem || mainImgs.length === 1;
  });
  if (!matches.length) return null;
  const after = matches.find((c) => c.path === v.compareTargetPath) || matches[0];
  return { before: f, after, candidates: matches };
}

function syncViewerCompareControls(pair) {
  const v = state.viewer;
  const btn = $("viewerCompareToggle");
  const sel = $("viewerCompareSelect");
  if (btn) {
    btn.hidden = !pair;
    const on = !!(pair && v.compareActive);
    btn.textContent = on ? "退出对比" : "前后对比";
    btn.classList.toggle("is-comfy-picking", on);
  }
  if (sel) {
    const showSel = !!(pair && v.compareActive && pair.candidates.length > 1);
    sel.hidden = !showSel;
    sel.innerHTML = "";
    if (showSel) {
      pair.candidates.forEach((c, idx) => {
        const opt = document.createElement("option");
        opt.value = c.path;
        opt.textContent = c.name || `工作流成品 ${idx + 1}`;
        sel.append(opt);
      });
      sel.value = pair.after.path;
    }
  }
}

function renderCompareStage(stage, pair) {
  const v = state.viewer;
  const wrap = mk("div", "ba-wrap");
  const beforeImg = document.createElement("img");
  beforeImg.className = "ba-img ba-before";
  beforeImg.src = viewerFileSrc(pair.before);
  beforeImg.alt = "原图";
  beforeImg.draggable = false;

  const afterImg = document.createElement("img");
  afterImg.className = "ba-img ba-after";
  afterImg.src = viewerFileSrc(pair.after);
  afterImg.alt = "工作流成品";
  afterImg.draggable = false;

  const badgeBefore = mk("span", "ba-badge ba-badge-before", "原图");
  const badgeAfter = mk("span", "ba-badge ba-badge-after", "工作流");

  const divider = mk("div", "ba-divider");

  wrap.append(afterImg, beforeImg, badgeBefore, badgeAfter, divider);
  stage.append(wrap);

  const updatePos = (pct) => {
    const clamped = Math.max(0, Math.min(100, pct));
    v.comparePos = clamped;
    const val = `${clamped.toFixed(2)}%`;
    wrap.style.setProperty("--ba-pos", val);
    badgeBefore.style.opacity = clamped < 12 ? "0" : "1";
    badgeAfter.style.opacity = clamped > 88 ? "0" : "1";
  };
  updatePos(100);

  const fitBox = () => {
    const sw = stage.clientWidth;
    const sh = stage.clientHeight;
    if (!sw || !sh) return;
    const nw = afterImg.naturalWidth || beforeImg.naturalWidth || sw;
    const nh = afterImg.naturalHeight || beforeImg.naturalHeight || sh;
    const scale = Math.min(sw / nw, sh / nh);
    wrap.style.width = `${Math.max(1, Math.round(nw * scale))}px`;
    wrap.style.height = `${Math.max(1, Math.round(nh * scale))}px`;
  };
  afterImg.addEventListener("load", fitBox);
  beforeImg.addEventListener("load", fitBox);
  fitBox();
  if (typeof ResizeObserver !== "undefined") {
    v.compareObserver = new ResizeObserver(fitBox);
    v.compareObserver.observe(stage);
  }

  const setFromClientX = (clientX) => {
    const rect = wrap.getBoundingClientRect();
    if (!rect.width) return;
    updatePos(((clientX - rect.left) / rect.width) * 100);
  };
  wrap.addEventListener("pointerenter", (ev) => {
    wrap.classList.add("is-dragging");
    setFromClientX(ev.clientX);
  });
  wrap.addEventListener("pointermove", (ev) => {
    setFromClientX(ev.clientX);
  });
  wrap.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    wrap.classList.add("is-dragging");
    setFromClientX(ev.clientX);
  });
  wrap.addEventListener("pointerleave", () => {
    wrap.classList.remove("is-dragging");
  });
}

function showViewerFile() {
  const v = state.viewer;
  clearViewerStage();
  const stage = $("viewerStage");
  vfReset();
  $("viewerExtract").hidden = true;
  $("viewerExtract").disabled = false;
  $("viewerExtract").textContent = "抽这一帧";
  const f = v.files[v.index];
  const pair = findComparePair(f);
  syncViewerCompareControls(pair);
  syncViewerComfyBtn(f);
  $("viewerCount").textContent = v.files.length ? `${v.index + 1} / ${v.files.length}` : "";
  $("viewerPrev").hidden = v.files.length < 2;
  $("viewerNext").hidden = v.files.length < 2;
  syncViewerFramesActive();
  if (!f) {
    if (v.subMode === "comfy") {
      stage.append(mk("div", "empty", "当前作品还没有工作流成品；把图片拖到这里即可归入。"));
    }
    return;
  }

  if (pair && v.compareActive) {
    renderCompareStage(stage, pair);
    return;
  }

  const ver = f.mtime || (f.is_comfy ? Date.now() : "");
  const src = "/api/asset?path=" + encodeURIComponent(f.path) + (ver ? "&v=" + encodeURIComponent(String(ver)) : "");
  if (f.kind === "video") {
    const vid = document.createElement("video");
    vid.src = src;
    vid.controls = true;
    vid.autoplay = true;
    vid.playsInline = true;
    stage.append(vid);
    v.video = vid;
    $("viewerExtract").hidden = false;
    vid.addEventListener("play", vfSyncPlayIcon);
    vid.addEventListener("pause", vfSyncPlayIcon);
    vid.addEventListener("ended", vfSyncPlayIcon);
    vid.addEventListener("loadedmetadata", () => {
      if (state.viewer.video === vid) vfInit(vid, f);
    });
    vid.addEventListener("error", () => {
      if (state.viewer.video === vid) vfReset();
    });
  } else if (/\.(heic|heif)$/i.test(f.name)) {
    const img = document.createElement("img");
    img.src = src + "&preview=1";
    img.alt = "";
    attachAssetDrag(img, f);
    img.addEventListener("error", () => {
      img.replaceWith(mk("div", "empty", "HEIC 封面预览失败；转成实况照片后去 LivePhotos 里看。"));
    });
    stage.append(img);
  } else {
    const img = document.createElement("img");
    img.src = src;
    img.alt = "";
    attachAssetDrag(img, f);
    stage.append(img);
  }
}

$("viewerCompareToggle")?.addEventListener("click", () => {
  const v = state.viewer;
  if (!findComparePair(v.files[v.index])) return;
  v.compareActive = !v.compareActive;
  showViewerFile();
});
$("viewerCompareSelect")?.addEventListener("change", () => {
  const sel = $("viewerCompareSelect");
  if (!sel) return;
  state.viewer.compareTargetPath = sel.value;
  showViewerFile();
});
$("viewerComfyToggle")?.addEventListener("click", () => {
  setViewerSubMode(state.viewer.subMode === "comfy" ? "main" : "comfy");
});
$("viewerJump")?.addEventListener("change", () => {
  const v = state.viewer;
  const idx = Number($("viewerJump").value);
  if (!Number.isFinite(idx) || idx < 0 || idx >= v.files.length) return;
  v.index = idx;
  showViewerFile();
});
$("viewerClose").addEventListener("click", () => {
  $("viewer").close();
});
$("viewer").addEventListener("close", () => {
  hideContextMenu();
  clearViewerStage();
  vfReset();
});
$("viewerPrev").addEventListener("click", () => {
  const v = state.viewer;
  if (!v.files.length) return;
  v.index = (v.index - 1 + v.files.length) % v.files.length;
  showViewerFile();
});
$("viewerNext").addEventListener("click", () => {
  const v = state.viewer;
  if (!v.files.length) return;
  v.index = (v.index + 1) % v.files.length;
  showViewerFile();
});

function viewerOpenFolder(targetIndex) {
  const v = state.viewer;
  const idx = Number.isInteger(targetIndex) ? targetIndex : v.index;
  const f = v.files[idx] || v.mainFiles[v.mainIndex] || v.mainFiles[0];
  if (f) openFolder(folderOf(f.path));
  else showToast("没有可打开的文件夹");
}

async function viewerDeleteSingle(targetIndex) {
  const v = state.viewer;
  const idx = Number.isInteger(targetIndex) ? targetIndex : v.index;
  const f = v.files[idx];
  if (!f) return;
  const label = f.name ? `「${f.name}」` : "当前文件";
  if (!window.confirm(`把${label}移到回收站？`)) return;
  try {
    const r = await api("/api/post/delete", { paths: [f.path] });
    if (!r.ok) {
      showToast(r.message || "删除失败");
      return;
    }
    removeComfyPickedPaths([f.path]);
    v.files.splice(idx, 1);
    if (v.post) {
      if (f.is_comfy && Array.isArray(v.post.comfy)) {
        v.post.comfy = v.post.comfy.filter((x) => x.path !== f.path);
      } else if (f.is_frame && Array.isArray(v.post.frames)) {
        v.post.frames = v.post.frames.filter((x) => x.path !== f.path);
      } else if (Array.isArray(v.post.files)) {
        v.post.files = v.post.files.filter((x) => x.path !== f.path);
        v.post.count = v.post.files.length;
        if (v.post.cover === f.path) {
          const nextImg = v.post.files.find((x) => x.kind !== "video") || v.post.files[0];
          v.post.cover = nextImg ? nextImg.path : "";
        }
      }
    }
    if (f.is_comfy && Array.isArray(state.comfy.lastStatus?.outputs)) {
      state.comfy.lastStatus.outputs = state.comfy.lastStatus.outputs.filter((o) => o.path !== f.path);
      renderComfyOutputs(state.comfy.lastStatus.outputs);
    }
    showToast(`已将${label}移到回收站`);
    state.gallery.dirty = true;
    if (state.view === "gallery") loadGallery(true);
    if (state.view === "creator" && state.lib.key) refreshLibrary(true);
    if (!v.files.length && v.subMode === "main") {
      $("viewer").close();
      return;
    }
    if (v.index >= v.files.length) v.index = Math.max(0, v.files.length - 1);
    updateViewerComfyToggle();
    renderViewerThumbs();
    renderViewerFrames();
    renderViewerComfy();
    showViewerFile();
  } catch (e) {
    showToast("删除失败：" + e.message);
  }
}

async function viewerDeleteAll() {
  const v = state.viewer;
  if (!v.files.length) return;
  const n = v.files.length;
  const isComfyMode = v.subMode === "comfy";
  const delPaths = v.files.map((f) => f.path);
  const label = v.title ? `「${v.title}」` : "这条作品";
  const msg = isComfyMode
    ? (n === 1 ? "把这张工作流成品移到回收站？" : `清空当前作品的全部 ${n} 张工作流成品（移到回收站）？`)
    : `把${label}（${n} 个文件）移到回收站？`;
  if (!window.confirm(msg)) return;
  try {
    const r = await api("/api/post/delete", { paths: delPaths });
    if (!r.ok) {
      showToast(r.message || "删除失败");
      return;
    }
    removeComfyPickedPaths(delPaths);
    state.gallery.dirty = true;
    if (state.view === "gallery") loadGallery(true);
    if (state.view === "creator" && state.lib.key) refreshLibrary(true);
    if (isComfyMode) {
      v.comfyFiles.length = 0;
      if (v.post) v.post.comfy = [];
      v.index = 0;
      showToast(`已将 ${r.deleted || n} 张工作流成品移到回收站`);
      updateViewerComfyToggle();
      renderViewerThumbs();
      renderViewerComfy();
      showViewerFile();
    } else {
      $("viewer").close();
      showToast(`已将 ${r.deleted || n} 个文件移到回收站`);
    }
  } catch (e) {
    showToast("删除失败：" + e.message);
  }
}

$("viewer").querySelector(".viewer-body")?.addEventListener("contextmenu", (ev) => {
  const tag = (ev.target && ev.target.tagName || "").toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select") return;
  const v = state.viewer;
  const thumbBtn = ev.target?.closest?.(".viewer-thumb-btn, .viewer-frame-thumb, .viewer-comfy-thumb");
  const idx = thumbBtn && thumbBtn.dataset.idx !== undefined ? Number(thumbBtn.dataset.idx) : v.index;
  const f = v.files[idx] || v.files[v.index];
  const refFile = f || v.mainFiles[v.mainIndex] || v.mainFiles[0];
  const items = [];
  if (f && f.kind !== "video") {
    if (findComparePair(f)) {
      items.push({
        label: v.compareActive ? "退出前后对比" : "开启前后对比",
        onClick: () => {
          v.compareActive = !v.compareActive;
          showViewerFile();
        },
      });
    }
    const targetCreator = v.post?.creator || (state.view === "creator" && state.lib.key ? state.lib : null);
    if (targetCreator) {
      items.push({
        label: "设为博主封面",
        onClick: () => setCreatorCover(f.path, targetCreator),
      });
    }
  }
  if (refFile && refFile.path) {
    items.push({ label: "打开所在文件夹", onClick: () => viewerOpenFolder(idx) });
  }
  if (f) {
    const singleLabel = f.is_comfy
      ? "删除这张成品"
      : (f.is_frame ? "删除这张截图" : (f.kind === "video" ? "删除当前视频" : "删除这一张"));
    if (items.length) items.push({ sep: true });
    items.push({ label: singleLabel, danger: true, onClick: () => viewerDeleteSingle(idx) });
  }
  if (v.files.length > 1 || (v.subMode === "main" && v.files.length === 1)) {
    const allLabel = v.subMode === "comfy"
      ? `清空全部成品 (${v.files.length})`
      : (v.files.length > 1 ? `删除整条作品 (${v.files.length})` : "删除整条作品");
    items.push({ label: allLabel, danger: true, onClick: () => viewerDeleteAll() });
  }
  if (!items.length) return;
  ev.preventDefault();
  ev.stopPropagation();
  openContextMenu(ev.clientX, ev.clientY, items);
});

$("viewerExtract").addEventListener("click", async () => {
  const v = state.viewer;
  const f = v.files[v.index];
  if (!f || !v.video) return;
  const btn = $("viewerExtract");
  btn.disabled = true;
  btn.textContent = "抽帧中…";
  try {
    const r = await api("/api/frame", {
      path: f.path,
      seconds: v.video.currentTime || 0,
      root: currentRoot(),
    });
    if (!r.ok) throw new Error(r.message || "抽帧失败");
    state.gallery.dirty = true;
    appendViewerFrame(r);
    showToast(`已抽出一帧：${r.name}`);
    btn.textContent = "再抽一帧";
  } catch (e) {
    showToast("抽帧失败：" + e.message);
    btn.textContent = "抽这一帧";
  } finally {
    btn.disabled = false;
  }
});

// 查看器开着时的键盘：视频按逐帧操作（[ ] 或 PageUp/Down 切换文件），图片沿用左右翻页
window.addEventListener("keydown", (e) => {
  if (!$("viewer").open) return;
  const tag = (e.target.tagName || "").toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select") return;

  if (e.key === "[" || e.key === "PageUp") {
    e.preventDefault();
    $("viewerPrev").click();
    return;
  }
  if (e.key === "]" || e.key === "PageDown") {
    e.preventDefault();
    $("viewerNext").click();
    return;
  }

  if (state.viewer.video) {
    const key = (e.key || "").toLowerCase();
    const code = e.code || "";
    const run = (fn) => {
      e.preventDefault();
      fn();
    };
    if (key === " " || code === "Space") return run(vfTogglePlay);
    if (key === "arrowleft") return run(() => vfStep(-1, e.shiftKey ? VFR.fps : 1));
    if (key === "arrowright") return run(() => vfStep(1, e.shiftKey ? VFR.fps : 1));
    if (key === "j" || code === "KeyJ") return run(() => vfStep(-1, VFR.fps));
    if (key === "l" || code === "KeyL") return run(() => vfStep(1, VFR.fps));
    if (key === "home") {
      return run(() => {
        state.viewer.video.pause();
        vfSeek(0);
      });
    }
    if (key === "end") {
      return run(() => {
        state.viewer.video.pause();
        vfSeek(VFR.dur - 0.05);
      });
    }
    if (key === "s" || code === "KeyS" || key === "enter") return run(vfSave);
    if (key === "c" || code === "KeyC") return run(vfCopy);
  }

  if (!state.viewer.video && ((e.key || "").toLowerCase() === "b" || e.code === "KeyB")) {
    const v = state.viewer;
    if (findComparePair(v.files[v.index])) {
      e.preventDefault();
      v.compareActive = !v.compareActive;
      showViewerFile();
      return;
    }
  }

  if (e.key === "ArrowLeft") {
    e.preventDefault();
    $("viewerPrev").click();
  } else if (e.key === "ArrowRight") {
    e.preventDefault();
    $("viewerNext").click();
  }
});

/* ---------------- 画廊与博主页的操作 ---------------- */

function reloadGallery() {
  $("feedMeta").textContent = "正在读取…";
  state.gallery.offset = 0;
  loadGallery(false);
}

$("creatorRefresh").addEventListener("click", () => loadGallery(true));
$("addCreator").addEventListener("click", () => {
  setView("download");
  $("link").focus();
});
if ($("goGallery")) $("goGallery").addEventListener("click", () => setView("gallery"));

$("galFilters").addEventListener("click", (e) => {
  const b = e.target.closest(".tab");
  if (!b || b.disabled) return;
  state.gallery.type = b.dataset.ft;
  reloadGallery();
});

$("galMore").addEventListener("click", loadMoreGallery);

$("galCreator").addEventListener("change", (e) => {
  state.gallery.folder = e.target.value;
  reloadGallery();
});

$("galPlatform")?.addEventListener("change", (e) => {
  state.gallery.platform = e.target.value || "";
  reloadGallery();
});

$("galSort").addEventListener("change", (e) => {
  state.gallery.sort = e.target.value || "newest";
  reloadGallery();
});

let gallerySearchTimer = null;
$("galSearch").addEventListener("input", (e) => {
  const value = e.target.value.trim();
  clearTimeout(gallerySearchTimer);
  gallerySearchTimer = setTimeout(() => {
    state.gallery.q = value;
    reloadGallery();
  }, 260);
});

$("creatorBack").addEventListener("click", () => {
  state.lib.comfyMode = false;
  setView("gallery");
});

$("libComfyExitBtn")?.addEventListener("click", () => {
  state.lib.comfyMode = false;
  renderLibrary();
});

$("libFilters").addEventListener("click", (e) => {
  const b = e.target.closest(".tab");
  if (!b || b.disabled) return;
  state.lib.filter = b.dataset.ft;
  state.lib.shown = 60;
  renderLibrary();
});

$("libPlatformFilters")?.addEventListener("click", (e) => {
  const b = e.target.closest(".tab");
  if (!b || b.disabled) return;
  state.lib.platformFilter = b.dataset.pf || "all";
  state.lib.shown = 60;
  renderLibrary();
});
$("libMore").addEventListener("click", () => {
  state.lib.shown += 60;
  renderLibrary();
});
$("libRefresh").addEventListener("click", () => refreshLibrary(true));

let libSearchTimer = null;
$("libSearch").addEventListener("input", (e) => {
  const value = e.target.value.trim();
  clearTimeout(libSearchTimer);
  libSearchTimer = setTimeout(() => {
    state.lib.q = value;
    state.lib.shown = 60;
    renderLibrary();
  }, 180);
});

$("libSort").addEventListener("change", (e) => {
  state.lib.sort = e.target.value || "newest";
  state.lib.shown = 60;
  renderLibrary();
});

$("libNewest").addEventListener("click", (ev) => {
  const lib = state.lib;
  const accs = (lib.accounts || []).filter((a) => a.sec_uid);
  if (accs.length > 1) {
    openContextMenu(ev.clientX, ev.clientY, accs.map((a) => ({
      label: `同步 ${platformLabel(a.platform) || ""}（${a.nickname || a.uid || ""}）`,
      onClick: () => jumpParseAccount(a),
    })));
    return;
  }
  if (accs.length === 1) {
    jumpParseAccount(accs[0]);
    return;
  }
  if (!lib.sec_uid) {
    showToast("还没有记录她的主页链接：去「下载」页贴一次主页链接，就会记住。");
    return;
  }
  jumpParseAccount({ sec_uid: lib.sec_uid, url: lib.url, last_tab: lib.tab });
});

/* ---------------- 关联多平台账号 & 内容查重弹窗 ---------------- */

async function openLinkAccountsDialog() {
  const lib = state.lib;
  if (!lib.key) return;
  let allCreators = state.gallery.creators || [];
  if (!allCreators.length) {
    try {
      const r = await api("/api/creators");
      if (r.ok) allCreators = r.creators || [];
    } catch (e) { /* 忽略 */ }
  }

  $("linkGroupName").value = lib.group || lib.remark || lib.nickname || lib.folder || "";
  $("linkNewUrl").value = "";

  const tfSel = $("linkTargetFolder");
  tfSel.innerHTML = "";
  const folderSet = new Set([...(lib.folders || []), lib.folder].filter(Boolean));
  for (const fn of folderSet) tfSel.append(new Option(fn, fn));
  for (const c of allCreators) {
    if (c.folder && !folderSet.has(c.folder)) {
      folderSet.add(c.folder);
      tfSel.append(new Option(c.folder, c.folder));
    }
  }
  if (!folderSet.size) tfSel.append(new Option("自动新建目录", ""));
  tfSel.value = lib.folder || "";

  const curWrap = $("linkCurrentAccounts");
  curWrap.innerHTML = "";
  const curSecs = new Set();
  const accs = lib.accounts || [];
  if (!accs.length) {
    curWrap.append(mk("div", "meta", lib.folder ? `当前为本地目录「${lib.folder}」` : "暂无关联账号"));
  } else {
    for (const acc of accs) {
      if (acc.sec_uid) curSecs.add(acc.sec_uid);
      const row = mk("div", "link-acc-row");
      const left = mk("div", "discover-user-id");
      left.append(mk("span", `plat-badge is-${acc.platform || ""}`, platformLabel(acc.platform) || "账号"));
      left.append(mk("span", "", `${acc.nickname || acc.uid || acc.sec_uid}${acc.folder ? ` (${acc.folder})` : ""}`));
      row.append(left);
      if (accs.length > 1 || lib.group) {
        const rm = mk("button", "mini", "解除关联");
        rm.type = "button";
        rm.addEventListener("click", async () => {
          const res = await api("/api/creators/unlink", { sec_uid: acc.sec_uid, folder: acc.folder });
          if (res.ok) {
            showToast("已解除关联");
            $("linkAccountsDialog").close();
            state.gallery.dirty = true;
            await refreshLibrary(true);
          }
        });
        row.append(rm);
      }
      curWrap.append(row);
    }
  }

  const candWrap = $("linkMergeCandidates");
  candWrap.innerHTML = "";
  let candCount = 0;
  for (const c of allCreators) {
    if (c.sec_uid && curSecs.has(c.sec_uid)) continue;
    if (c.group && lib.group && c.group === lib.group) continue;
    if (!c.sec_uid && c.folder && (lib.folders || []).includes(c.folder)) continue;
    candCount += 1;
    const label = document.createElement("label");
    label.className = "link-merge-row";
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.dataset.sec = c.sec_uid || "";
    cb.dataset.folder = c.folder || "";
    const plats = (c.platforms || []).map(platformLabel).filter(Boolean).join("/") || "本地";
    const span = mk("span", "", `${c.display_name || c.remark || c.nickname || c.folder} [${plats}${c.posts ? ` · ${c.posts}作品` : ""}]`);
    label.append(cb, span);
    candWrap.append(label);
  }
  if (!candCount) {
    candWrap.append(mk("div", "meta", "暂无其他可合并的画廊博主"));
  }

  $("linkAccountsDialog").showModal();
}

$("libLinkAccounts")?.addEventListener("click", openLinkAccountsDialog);
$("linkDlgClose")?.addEventListener("click", () => $("linkAccountsDialog").close());

$("linkDlgSave")?.addEventListener("click", async () => {
  const lib = state.lib;
  const group = $("linkGroupName").value.trim();
  if (!group) {
    showToast("请先输入统一画廊名称");
    return;
  }
  const secUids = new Set((lib.accounts || []).map((a) => a.sec_uid).filter(Boolean));
  if (lib.sec_uid) secUids.add(lib.sec_uid);
  const folders = new Set((lib.folders || []).filter(Boolean));
  if (lib.folder) folders.add(lib.folder);

  $("linkMergeCandidates").querySelectorAll("input:checked").forEach((cb) => {
    if (cb.dataset.sec) secUids.add(cb.dataset.sec);
    if (cb.dataset.folder) folders.add(cb.dataset.folder);
  });

  const btn = $("linkDlgSave");
  btn.disabled = true;
  btn.textContent = "保存中…";
  try {
    const r = await api("/api/creators/link", {
      group,
      target_folder: $("linkTargetFolder").value || "",
      sec_uids: Array.from(secUids),
      folders: Array.from(folders),
      url: $("linkNewUrl").value.trim(),
    });
    if (!r.ok) {
      showToast(r.message || "关联失败");
      return;
    }
    lib.group = r.group || group;
    lib.key = lib.group;
    if (r.target_folder) lib.folder = r.target_folder;
    $("linkAccountsDialog").close();
    state.gallery.dirty = true;
    await refreshLibrary(true);
    showToast(`已关联到「${lib.group}」画廊`);
  } catch (e) {
    showToast("关联失败：" + e.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "保存关联";
  }
});

async function runDedupScan() {
  const lib = state.lib;
  if (!lib.key) return;
  $("dedupDialogTitle").textContent = `${lib.group || lib.remark || lib.nickname || "博主"} · 内容查重审查`;
  $("dedupDialogMeta").textContent = "正在比对发布日期、图片大小/数量与视觉指纹，请稍候…";
  $("dedupClusterList").innerHTML = '<div class="empty">正在扫描作品…</div>';
  if (!$("dedupDialog").open) $("dedupDialog").showModal();

  try {
    const r = await api("/api/creator/dedup-scan", {
      group: lib.group || "",
      sec_uid: lib.sec_uid || "",
      folder: lib.folder || "",
    });
    if (!r.ok) {
      $("dedupDialogMeta").textContent = r.message || "扫描失败";
      $("dedupClusterList").innerHTML = "";
      return;
    }
    const groups = r.groups || [];
    $("dedupDialogMeta").textContent = `已扫描 ${r.scanned_posts || 0} 条作品，发现 ${groups.length} 组疑似或确认重复内容`;
    const list = $("dedupClusterList");
    list.innerHTML = "";
    if (!groups.length) {
      list.append(mk("div", "empty", "太棒了，当前画廊没有发现重复作品。"));
      return;
    }
    let hasMultiPlat = false;
    for (const grp of groups) {
      const box = mk("div", "dedup-cluster");
      const head = mk("div", "dedup-cluster-head");
      head.append(mk("span", `plat-badge ${grp.level === "confirmed" ? "is-xhs" : "is-weibo"}`, grp.level === "confirmed" ? "视觉确认重复" : "特征高度相似"));
      const grpPlats = (Array.isArray(grp.platforms) ? grp.platforms : []).filter((pl) => platformLabel(pl));
      if (grpPlats.length > 1) hasMultiPlat = true;
      if (grpPlats.length) {
        const pRow = mk("span", "dedup-cluster-plats");
        for (const pl of grpPlats) {
          pRow.append(mk("span", `plat-badge is-${pl}`, platformLabel(pl)));
        }
        head.append(pRow);
      }
      head.append(mk("span", "", grp.reason || ""));
      box.append(head);

      const itemsGrid = mk("div", "dedup-items");
      for (const it of grp.items || []) {
        const card = mk("div", `dedup-item${it.recommended_keep ? " is-keep" : ""}`);
        if (it.cover) {
          const img = document.createElement("img");
          img.className = "dedup-thumb";
          img.src = thumbURL(it.cover, 160);
          img.loading = "lazy";
          img.alt = "";
          card.append(img);
        }
        const body = mk("div", "dedup-item-body");
        const titleRow = mk("div", "dedup-item-title", it.title || it.key);
        titleRow.title = it.title || it.key;
        body.append(titleRow);
        const itPlats = (Array.isArray(it.platforms) && it.platforms.length)
          ? it.platforms.filter((pl) => platformLabel(pl))
          : (it.platform && platformLabel(it.platform) ? [it.platform] : []);
        if (itPlats.length) {
          const pWrap = mk("div", "dedup-item-plats");
          for (const pl of itPlats) {
            pWrap.append(mk("span", `plat-badge is-${pl}`, platformLabel(pl)));
          }
          body.append(pWrap);
        }
        const infoParts = [
          platformLabel(it.platform) || "本地",
          it.date || "",
          `${it.count || 0}个`,
          fmtBytes(it.bytes || 0),
        ].filter(Boolean);
        body.append(mk("div", "dedup-item-meta", infoParts.join(" · ")));
        if (it.recommended_keep) {
          body.append(mk("div", "dedup-keep-tag", "建议保留（清晰度/体积最优）"));
        } else {
          const delBtn = mk("button", "mini danger", "移入回收站");
          delBtn.type = "button";
          delBtn.addEventListener("click", async () => {
            const paths = (it.files || []).map((f) => f.path).filter(Boolean);
            if (!paths.length) return;
            if (!window.confirm(`确定把「${it.title || it.key}」（${paths.length} 个文件）移入回收站？`)) return;
            delBtn.disabled = true;
            const dr = await api("/api/post/delete", { paths });
            if (dr.ok) {
              card.remove();
              state.gallery.dirty = true;
              refreshLibrary(true);
              showToast(`已移入回收站 ${dr.deleted || paths.length} 个文件`);
            } else {
              delBtn.disabled = false;
              showToast(dr.message || "删除失败");
            }
          });
          body.append(delBtn);
        }
        card.append(body);
        itemsGrid.append(card);
      }
      box.append(itemsGrid);
      list.append(box);
    }
    if (hasMultiPlat) {
      state.gallery.dirty = true;
      refreshLibrary(true);
    }
  } catch (e) {
    $("dedupDialogMeta").textContent = "扫描失败：" + e.message;
  }
}

$("libDedupScan")?.addEventListener("click", runDedupScan);
$("dedupRescanBtn")?.addEventListener("click", runDedupScan);
$("dedupDlgClose")?.addEventListener("click", () => $("dedupDialog").close());

/* ---------------- 实况照片 ---------------- */

const LIVE_TEXT = { pending: "待转换", converting: "转换中", done: "完成", error: "失败" };
let liveScanToken = 0;

function currentRoot() {
  return ($("destPath").value || state.settings?.config?.root || "").trim();
}

function mk(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
}

let toastTimer = null;
function showToast(msg) {
  const el = $("toast");
  if (!el) return;
  el.textContent = msg || "";
  el.hidden = !msg;
  clearTimeout(toastTimer);
  if (msg) toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
}

function showLiveHint(msg, isError) {
  const el = $("liveHint");
  el.textContent = msg || "";
  el.className = isError ? "hint is-error" : "hint";
}

// 工具页子功能注册表：后续新增工具只需在这里登记并补一段 DOM 面板
const TOOLS = {
  live: {
    panelId: "toolLive",
    onEnter: () => scanLive(),
  },
  frame: {
    panelId: "toolFrame",
    wide: true,
    onEnter: () => fxScan(false),
    onLeave: () => {
      const v = $("fxVideo");
      if (v && !v.paused) v.pause();
      FX.stripToken += 1; // 停掉还在跑的胶片条生成
    },
  },
};

function isFrameActive() {
  return state.view === "tools" && state.tool === "frame";
}

function syncToolsUI() {
  const active = TOOLS[state.tool] ? state.tool : "live";
  state.tool = active;
  document.querySelectorAll("#toolsTabs [data-tool]").forEach((btn) => {
    const on = btn.dataset.tool === active;
    btn.classList.toggle("is-on", on);
    btn.setAttribute("aria-selected", on ? "true" : "false");
  });
  for (const [key, cfg] of Object.entries(TOOLS)) {
    const panel = $(cfg.panelId);
    if (panel) panel.hidden = key !== active;
  }
  document.body.classList.toggle("frame-mode", state.view === "tools" && !!TOOLS[active].wide);
}

function setTool(tool) {
  const next = TOOLS[tool] ? tool : "live";
  const prev = state.tool;
  if (prev !== next && TOOLS[prev]?.onLeave) {
    TOOLS[prev].onLeave();
  }
  state.tool = next;
  syncToolsUI();
  if (state.view === "tools" && TOOLS[next]?.onEnter) {
    TOOLS[next].onEnter();
  }
}

function setView(view, opts = {}) {
  const openDownloadPanel = view === "download";
  if (openDownloadPanel) view = "discover";
  if (view === "frame") {
    view = "tools";
    state.tool = "frame";
  }
  const prevView = state.view;
  state.view = view;
  if (window.history?.pushState) {
    if (opts.replace) {
      window.history.replaceState({ view }, "");
    } else if (!opts.fromPopstate && view !== prevView) {
      window.history.pushState({ view }, "");
    }
  }
  const navKey = view === "creator" ? "gallery" : view;
  document.querySelectorAll(".nav-item").forEach((b) => {
    b.classList.toggle("is-on", b.dataset.view === navKey);
  });
  const rail = $("appRail");
  if (rail && rail.classList.contains("is-open")) {
    rail.classList.remove("is-open");
    $("mobileMenuBtn")?.setAttribute("aria-expanded", "false");
  }
  $("viewGallery").hidden = view !== "gallery";
  $("viewCreator").hidden = view !== "creator";
  $("viewDiscover").hidden = view !== "discover";
  if (openDownloadPanel) $("viewDownload").hidden = false;
  $("viewTools").hidden = view !== "tools";
  $("viewComfy").hidden = view !== "comfy";

  if (view === "discover") {
    syncDiscoverUI();
    ensureDiscoverActiveLoaded();
  }

  if (prevView === "tools" && view !== "tools" && TOOLS[state.tool]?.onLeave) {
    TOOLS[state.tool].onLeave();
  }
  syncToolsUI();

  if (prevView === "comfy" && view !== "comfy" && !state.comfy.wasRunning) {
    stopComfyPoll();
  }
  updateComfyPickBar();

  if (view === "gallery") {
    if (!state.gallery.loaded || state.gallery.dirty) loadGallery(false);
  } else if (view === "tools") {
    TOOLS[state.tool]?.onEnter?.();
  } else if (view === "comfy") {
    renderComfyDialogThumbs();
    renderComfyPromptSteps();
    renderComfyOutputs(state.comfy.lastStatus?.outputs || []);
    loadComfyPresets();
    startComfyPoll();
  }
}

$("toolsTabs")?.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-tool]");
  if (!btn) return;
  setTool(btn.dataset.tool);
});

async function scanLive() {
  const token = ++liveScanToken;
  showLiveHint("正在扫描保存目录…", false);
  $("liveStart").disabled = true;
  try {
    const r = await api("/api/livephoto/scan", { root: currentRoot() });
    if (token !== liveScanToken) return;
    if (!r.ok) {
      showLiveHint(r.message || "扫描失败", true);
      return;
    }
    state.live.items = r.items || [];
    state.live.tools = r.tools || {};
    state.live.shown = 300;
    state.live.lastResp = r;
    renderLive(r);
  } catch (e) {
    if (token === liveScanToken) showLiveHint("扫描失败：" + e.message, true);
  }
}

function renderLive(r) {
  const pending = r.pending || 0;
  const total = r.total || 0;
  const tools = r.tools || {};

  $("liveTitle").textContent = !total ? "还没有实况视频" : pending ? `${pending} 个待转换` : "都转好了";
  $("liveMeta").textContent = `共 ${total} 个实况 · 已转换 ${r.done}`;

  const badge = $("navLiveCount");
  badge.hidden = !pending;
  badge.textContent = String(pending);

  const running = state.live.running;
  $("liveStart").disabled = running || !pending || !tools.ffmpeg || !tools.exiftool;
  $("liveStart").textContent = running ? "转换中" : pending ? "开始转换" : "都转好了";

  if (!tools.ffmpeg || !tools.exiftool) {
    showLiveHint("转换工具没找到：tools 目录里应该有 ffmpeg.exe 和 exiftool.exe", true);
  } else if (!tools.heic) {
    showLiveHint("HEIC 编码组件不可用，封面会退成 JPG（同样能和 MOV 配对导入）。", false);
  } else if (!pending) {
    showLiveHint(total ? "都转好了，成品在 LivePhotos 文件夹。" : "保存目录里没有待转换的实况视频。", false);
  } else {
    showLiveHint(`准备转换 ${pending} 个，单个大约 2–4 秒。`, false);
  }

  const list = $("liveList");
  list.innerHTML = "";
  const items = (r.items || [])
    .slice()
    .sort((a, b) => (a.done ? 1 : 0) - (b.done ? 1 : 0) || b.mtime - a.mtime);
  if (!items.length) {
    list.append(mk("div", "empty", "保存目录里没有找到文件名带「实况」的视频。"));
    $("liveMore").hidden = true;
    return;
  }

  const shown = items.slice(0, state.live.shown || 300);
  for (const it of shown) {
    const row = mk("div", "row live-row");
    if (it.done) row.classList.add("is-done");
    row.dataset.path = it.path;

    const full = it.rel || it.path;
    const pic = thumbEl(it.thumb || it.path, { width: 120, fallback: it.done ? it.path : "" });
    pic.dataset.src = it.thumb || it.path;
    const title = mk("span", "title", full.split(/[\\/]/).pop());
    title.title = it.path;
    const date = mk("span", "date", it.time || "");
    const st = mk("span", "state", it.done ? "已转换" : "待转换");
    st.dataset.state = it.done ? "done" : "pending";

    row.append(pic, title, date, st);
    list.append(row);
  }
  const remaining = items.length - shown.length;
  $("liveMore").hidden = remaining <= 0;
  if (remaining > 0) $("liveMore").textContent = `加载更多（还有 ${remaining} 个）`;
}

function setLiveRow(path, status, message, file) {
  const row = $("liveList").querySelector(`.row[data-path="${CSS.escape(path)}"]`);
  if (!row) return;
  const st = row.querySelector(".state");
  st.dataset.state = status;
  st.textContent = message || LIVE_TEXT[status] || "";
  row.classList.toggle("is-done", status === "done");

  const box = row.querySelector(".thumb");
  if (box && file && status === "done" && box.dataset.src !== file) {
    box.dataset.src = file;
    fillThumb(box, file, { width: 120, fallback: path });
  }
}

async function startLive() {
  if (state.live.running) return;
  const r = await api("/api/livephoto/start", { root: currentRoot() });
  if (!r.ok) {
    showLiveHint(r.message || "启动失败", true);
    return;
  }
  state.live.running = true;
  state.live.id = r.job;
  $("liveStart").disabled = true;
  $("liveStart").textContent = "转换中";
  $("liveRescan").disabled = true;
  $("liveStop").hidden = false;
  $("liveTrack").hidden = false;
  $("liveFill").style.width = "0%";
  showLiveHint("正在转换：抽帧、封装，再写入 iOS 认的配对信息。", false);
  livePollJob();
}

async function livePollJob() {
  clearTimeout(state.live.poll);
  if (!state.live.id) return;

  try {
    const r = await api("/api/job?id=" + encodeURIComponent(state.live.id));
    if (!r.ok) return;
    const job = r.job;
    const items = Object.values(job.items || {});

    for (const it of items) setLiveRow(it.id, it.status, it.message, it.file);
    $("liveFill").style.width = `${Math.round((job.finished / Math.max(job.total, 1)) * 100)}%`;

    if (job.running) {
      $("liveStart").textContent = `转换中 ${job.finished}/${job.total}`;
      state.live.poll = setTimeout(livePollJob, 700);
      return;
    }

    state.live.running = false;
    state.live.id = null;
    $("liveRescan").disabled = false;
    $("liveStop").hidden = true;
    const done = items.filter((x) => x.status === "done").length;
    const err = items.filter((x) => x.status === "error").length;
    showLiveHint(`完成 ${done} 个${err ? ` · 失败 ${err} 个` : ""}，成品在 LivePhotos 文件夹`, !!err);
    setTimeout(scanLive, 1400);
  } catch (e) {
    state.live.poll = setTimeout(livePollJob, 1200);
  }
}

$("liveRescan").addEventListener("click", scanLive);
$("liveMore").addEventListener("click", () => {
  state.live.shown += 300;
  if (state.live.lastResp) renderLive(state.live.lastResp);
});
$("liveStart").addEventListener("click", startLive);
$("liveStop").addEventListener("click", () => {
  if (state.live.id) api("/api/cancel", { id: state.live.id });
});
$("liveOpen").addEventListener("click", async () => {
  try {
    const r = await api("/api/livephoto/open", { root: currentRoot() });
    if (!r.ok) showLiveHint(r.message || "打不开成品文件夹", true);
  } catch (e) {
    showLiveHint("打不开成品文件夹：" + e.message, true);
  }
});

/* ---------------- 截帧页（逐帧播放器） ---------------- */

const RVFC = "requestVideoFrameCallback" in HTMLVideoElement.prototype;

// 播放器自己的瞬时状态；列表和选中沿用 state.frame
const FX = {
  fps: 30,
  t: 0,
  dur: 0,
  ready: false,
  busy: false,
  loading: false,
  dragging: false,
  stripToken: 0,
  seekEpoch: 0,
  stepBusy: false,
  stepPending: 0,
  loop: false,
  lastOut: "",
  open: new Set(), // 展开着的博主分组
};

function fxVideo() {
  return $("fxVideo");
}

function fxClamp(v, a, b) {
  return v < a ? a : (v > b ? b : v);
}

function fmtFxTime(t) {
  if (!isFinite(t) || t < 0) t = 0;
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return String(m).padStart(2, "0") + ":" + s.toFixed(3).padStart(6, "0");
}

function fmtFxShort(t) {
  if (!isFinite(t)) return "0";
  return t < 60
    ? t.toFixed(1) + "s"
    : Math.floor(t / 60) + ":" + String(Math.floor(t % 60)).padStart(2, "0");
}

function fxOnce(el, ev, timeout, errEv) {
  return new Promise((resolve, reject) => {
    let done = false;
    const ok = () => { if (done) return; done = true; cleanup(); resolve(); };
    const bad = () => { if (done) return; done = true; cleanup(); reject(new Error(ev)); };
    const to = setTimeout(bad, timeout || 10000);
    function cleanup() {
      clearTimeout(to);
      el.removeEventListener(ev, ok);
      if (errEv) el.removeEventListener(errEv, bad);
    }
    el.addEventListener(ev, ok);
    if (errEv) el.addEventListener(errEv, bad);
  });
}

/* ---------- 列表 ---------- */

function fxScan(force) {
  const f = state.frame;
  const token = ++f.scanToken;
  $("fxMeta").textContent = "正在扫描视频…";
  $("fxList").innerHTML = '<div class="empty">正在扫描…</div>';
  // 存一份在途的扫描，截图页跳转时能等它扫完再选视频
  f.pending = (async () => {
    try {
      const qs = new URLSearchParams({ kind: f.kind, limit: "0" });
      if (f.q) qs.set("q", f.q);
      if (force) qs.set("refresh", "1");
      const r = await api("/api/frame/scan?" + qs.toString());
      if (token !== f.scanToken) return;
      if (!r.ok) throw new Error(r.message || "扫描失败");
      f.items = r.items || [];
      f.loaded = true;
      fxRenderList(r);
    } catch (e) {
      if (token !== f.scanToken) return;
      $("fxMeta").textContent = "扫描失败";
      $("fxList").innerHTML = "";
      showToast("扫描失败：" + e.message);
    }
  })();
  return f.pending;
}

function fxGroupItems(items) {
  // 按博主分组，保持服务器给的顺序（新→旧）
  const groups = [];
  const map = new Map();
  for (const it of items) {
    const key = it.creator || "";
    let g = map.get(key);
    if (!g) {
      g = { name: key, items: [] };
      map.set(key, g);
      groups.push(g);
    }
    g.items.push(it);
  }
  return groups;
}

function fxRenderList(r) {
  const f = state.frame;
  const total = r.total ?? f.items.length;
  const list = $("fxList");
  list.innerHTML = "";

  if (!f.items.length) {
    $("fxMeta").textContent = "没有找到视频";
    list.append(mk("div", "empty", "保存目录里没有视频，或者筛选条件太窄。"));
    return;
  }

  const groups = fxGroupItems(f.items);
  $("fxMeta").textContent =
    `共 ${total} 条视频 · ${groups.length} 位博主` +
    (total > f.items.length ? ` · 先显示 ${f.items.length} 条` : "");

  // 第一次进来先展开第一位博主，让人一眼看到怎么用
  if (!f.seeded) {
    f.seeded = true;
    FX.open.add(groups[0].name);
  }

  const searching = !!String(f.q || "").trim();
  let budget = 2500;
  let rendered = 0;

  for (const g of groups) {
    const pinned = f.selected && (f.selected.creator || "") === g.name;
    const open = searching || FX.open.has(g.name) || pinned;
    const wrap = mk("div", "fx-creator" + (open ? " is-open" : ""));
    wrap.dataset.creator = g.name;

    const head = mk("button", "fx-creator-head");
    head.type = "button";
    head.setAttribute("aria-expanded", open ? "true" : "false");
    head.title = (g.name ? `${g.name} · ${g.items.length} 条视频`
                         : `未归类 · ${g.items.length} 条视频`);
    const chev = mk("span", "fx-chev", open ? "▾" : "▸");
    head.append(chev, thumbEl(g.items[0].thumb || g.items[0].path, { width: 120 }));

    const idBox = mk("span", "fx-creator-id");
    idBox.append(mk("span", "fx-creator-name", g.name || "未归类"));
    const lives = g.items.filter((x) => x.live).length;
    const bits = [`${g.items.length} 条`];
    if (lives) bits.push(`实况 ${lives}`);
    idBox.append(mk("span", "fx-creator-meta", bits.join(" · ")));
    head.append(idBox);

    const body = mk("div", "fx-creator-body");
    const rows = g.items.slice(0, Math.min(150, Math.max(0, budget)));
    for (const it of rows) {
      const row = mk("button", "fx-item");
      row.type = "button";
      row.dataset.path = it.path;
      const pic = thumbEl(it.thumb || it.path, { width: 120 });
      const rowBody = mk("span", "fx-item-body");
      rowBody.append(mk("span", "fx-item-name", it.name));
      const rowBits = [];
      if (it.live) rowBits.push("实况");
      if (it.time) rowBits.push(it.time.slice(0, 10));
      if (it.size) rowBits.push(fmtBytes(it.size));
      rowBody.append(mk("span", "fx-item-meta", rowBits.filter(Boolean).join(" · ")));
      row.append(pic, rowBody);
      row.addEventListener("click", () => fxSelect(it));
      body.append(row);
    }
    rendered += rows.length;
    budget -= rows.length;
    if (rows.length < g.items.length) {
      body.append(mk("div", "fx-more",
        `另外 ${g.items.length - rows.length} 条没显示，搜一下缩小范围。`));
    }

    head.addEventListener("click", () => {
      const nowOpen = !wrap.classList.contains("is-open");
      wrap.classList.toggle("is-open", nowOpen);
      head.setAttribute("aria-expanded", nowOpen ? "true" : "false");
      chev.textContent = nowOpen ? "▾" : "▸";
      if (nowOpen) FX.open.add(g.name);
      else FX.open.delete(g.name);
    });

    wrap.append(head, body);
    list.append(wrap);
  }

  if (rendered < f.items.length) {
    list.append(mk("div", "fx-more",
      `还有 ${f.items.length - rendered} 条没显示，用搜索缩小范围。`));
  }

  if (f.selected) fxMarkSelected(f.selected.path);
}

function fxExpandCreator(name) {
  FX.open.add(name);
  document.querySelectorAll("#fxList .fx-creator").forEach((w) => {
    if (w.dataset.creator !== name || w.classList.contains("is-open")) return;
    w.classList.add("is-open");
    const head = w.querySelector(".fx-creator-head");
    if (head) head.setAttribute("aria-expanded", "true");
    const chev = w.querySelector(".fx-chev");
    if (chev) chev.textContent = "▾";
  });
}

function fxMarkSelected(path) {
  document.querySelectorAll("#fxList .fx-item").forEach((b) => {
    b.classList.toggle("is-on", b.dataset.path === path);
  });
}

/* ---------- 载入 ---------- */

async function fxSelect(it) {
  const f = state.frame;
  const video = fxVideo();
  f.selected = it;
  fxMarkSelected(it.path);
  fxExpandCreator(it.creator || "");
  fxHideError();
  $("fxEmpty").hidden = true;
  $("fxSaved").hidden = true;
  $("fxName").hidden = false;
  $("fxName").textContent = it.name;
  $("fxName").title = it.path;

  FX.ready = false;
  FX.loading = true;
  FX.busy = true;
  FX.stripToken++;
  fxResetHud();
  $("fxStrip").innerHTML = "";
  fxSetFrameButtons(false);

  video.pause();
  video.removeAttribute("src");
  video.load();
  video.src = "/api/asset?path=" + encodeURIComponent(it.path);
  video.load();

  try {
    await fxOnce(video, "loadedmetadata", 12000, "error");
  } catch (e) {
    if (state.frame.selected !== it) return;
    FX.loading = false;
    FX.busy = false;
    fxShowDecodeError(it);
    return;
  }
  if (state.frame.selected !== it) return;

  FX.loading = false;
  FX.dur = isFinite(video.duration)
    ? video.duration
    : (video.seekable.length ? video.seekable.end(0) : 0);
  FX.ready = true;
  FX.busy = false;
  $("fxSeek").max = Math.max(0.001, FX.dur - 0.0005);
  fxDrawTicks();
  fxStartLoop();
  FX.t = 0;
  await fxSeekTo(0);
  fxUpdateHud();
  fxSetFrameButtons(true);

  // 先测帧率（要短暂播放），再生成胶片条（要连续 seek）；同时做会互相打断
  const myToken = FX.stripToken;
  await fxProbeFps(myToken);
  if (FX.stripToken === myToken) fxBuildStrip();
}

function fxSetFrameButtons(on) {
  ["fxSave", "fxCopy", "fxPlay", "fxPrev", "fxNext", "fxBack1", "fxFwd1", "fxStart"]
    .forEach((id) => { $(id).disabled = !on; });
}

/* ---------- 帧时间跟踪 ---------- */

function fxStartLoop() {
  if (!RVFC || FX.loop) return;
  FX.loop = true;
  const video = fxVideo();
  const loop = (now, meta) => {
    // 暂停时帧时间由 seek 结果决定，别让回调里的旧时间把 HUD 拉回去
    if (!video.paused && meta && isFinite(meta.mediaTime)) {
      FX.t = meta.mediaTime;
      fxUpdateHud();
    }
    video.requestVideoFrameCallback(loop);
  };
  video.requestVideoFrameCallback(loop);
}

function seekVideoElement(video, target, timeoutMs) {
  if (Math.abs(video.currentTime - target) < 0.0008) return Promise.resolve();
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      video.removeEventListener("seeked", finish);
      clearTimeout(to);
      resolve();
    };
    const to = setTimeout(finish, timeoutMs || 1500);
    video.addEventListener("seeked", finish);
    try {
      video.currentTime = target;
    } catch (e) {
      finish();
    }
  });
}

async function probeVideoFps(video, shouldAbort, maxWaitMs) {
  if (!RVFC) return 0;
  const samples = [];
  let last = null;
  let stop = false;
  let aborted = false;
  const cb = (now, meta) => {
    if (aborted) return;
    if (last !== null) {
      const d = meta.mediaTime - last;
      if (d > 0.003 && d < 0.2) samples.push(d);
    }
    last = meta.mediaTime;
    if (samples.length >= 10) {
      stop = true;
      return;
    }
    video.requestVideoFrameCallback(cb);
  };
  const wasMuted = video.muted;
  video.muted = true;
  try {
    video.requestVideoFrameCallback(cb);
    await video.play();
    const t0 = performance.now();
    while (!stop && performance.now() - t0 < (maxWaitMs || 1600)) {
      if (shouldAbort && shouldAbort()) {
        aborted = true;
        break;
      }
      await new Promise((r) => setTimeout(r, 25));
    }
  } catch (e) {
    /* 自动播放被拦，退回默认帧率 */
  }
  aborted = true;
  video.pause();
  video.muted = wasMuted;

  if (samples.length < 4) return 0;
  const sorted = samples.slice().sort((a, b) => a - b);
  // 取偏小的分位：丢帧只会让间隔变长，不会变短
  const fd = sorted[Math.floor(sorted.length * 0.2)];
  let fps = 1 / fd;
  const common = [23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60, 120, 240];
  for (const c of common) {
    if (Math.abs(fps - c) / c < 0.03) {
      fps = c;
      break;
    }
  }
  return (fps >= 8 && fps <= 240) ? fps : 0;
}

async function runDeckStepQueue(deck, getVideo, seekFn) {
  deck.stepBusy = true;
  const video = getVideo();
  if (video && !video.paused) video.pause();
  try {
    while (deck.stepPending !== 0 && getVideo()) {
      const n = deck.stepPending;
      deck.stepPending = 0;
      const fps = deck.fps || 30;
      const maxFrame = Math.max(0, Math.floor((deck.dur - 0.0005) * fps));
      const cur = Math.round(deck.t * fps);
      const tf = fxClamp(cur + n, 0, maxFrame);
      await seekFn((tf + 0.5) / fps);
    }
  } finally {
    deck.stepBusy = false;
  }
}

// 把任意时间点对齐到它所在这一帧的起点
function fxQuantize(t) {
  const fps = FX.fps || 30;
  const q = Math.floor(t * fps + 0.001) / fps;
  return fxClamp(q, 0, Math.max(0, FX.dur - 0.0005));
}

async function fxSeekTo(t) {
  const video = fxVideo();
  if (!FX.ready) return;
  const target = fxClamp(t, 0, Math.max(0, FX.dur - 0.0005));
  await seekVideoElement(video, target, 1500);
  FX.t = fxQuantize(target);
  fxUpdateHud();
}

/* ---------- 帧率识别 ---------- */

function fxSetFps(v, confident) {
  v = Math.round(v);
  if (!(v >= 1 && v <= 240)) v = 30;
  FX.fps = v;
  $("fxFrameNo").title = confident ? "帧率自动识别" : "按默认 30 估算，逐帧可能略有偏差";
}

async function fxProbeFps(token) {
  const video = fxVideo();
  const epoch0 = FX.seekEpoch;
  const resumeAt = FX.t;
  const fps = await probeVideoFps(
    video,
    () => FX.seekEpoch !== epoch0 || FX.stripToken !== token,
    1600,
  );
  fxSetFps(fps || 30, !!fps);
  await fxSeekTo(resumeAt);
  fxUpdateHud();
  fxDrawTicks();
}

/* ---------- HUD / 时间轴 ---------- */

function fxResetHud() {
  $("fxClock").innerHTML = "00:00.000 <i>/</i> 00:00.000";
  $("fxFrameNo").textContent = "第 — 帧";
  const seek = $("fxSeek");
  seek.value = 0;
  seek.max = 1;
  fxPaintSeek();
  $("fxTicks").innerHTML = "";
}

function fxUpdateHud() {
  $("fxClock").innerHTML = fmtFxTime(FX.t) + " <i>/</i> " + fmtFxTime(FX.dur);
  if (FX.ready) {
    const f = Math.floor(FX.t * FX.fps + 0.001) + 1;
    $("fxFrameNo").textContent = `第 ${f} 帧 · ${FX.fps} fps`;
  }
  const seek = $("fxSeek");
  if (!FX.dragging) {
    seek.value = fxClamp(FX.t, 0, parseFloat(seek.max) || 1);
    fxPaintSeek();
  }
}

function fxPaintSeek() {
  const seek = $("fxSeek");
  const max = parseFloat(seek.max) || 1;
  const p = fxClamp((parseFloat(seek.value) || 0) / max, 0, 1) * 100;
  seek.style.background =
    "linear-gradient(to right, var(--copper) 0%, var(--copper) " + p + /* taste-skill-ignore */
    "%, var(--line-2) " + p + "%, var(--line-2) 100%)";
}

function fxDrawTicks() {
  const ticks = $("fxTicks");
  ticks.innerHTML = "";
  if (!FX.dur) return;
  const n = FX.dur < 12 ? 4 : (FX.dur < 60 ? 5 : 6);
  for (let i = 0; i <= n; i += 1) {
    const sp = document.createElement("span");
    sp.textContent = fmtFxShort(FX.dur * i / n);
    sp.style.left = (i / n * 100) + "%";
    ticks.appendChild(sp);
  }
}

/* ---------- 胶片条 ---------- */

// 缩略图用「裁切填充」，竖屏视频也不会被压成细条
function fxDrawCover(ctx, el, W, H) {
  const vw = el.videoWidth;
  const vh = el.videoHeight;
  if (!vw || !vh) return;
  const s = Math.max(W / vw, H / vh);
  const dw = vw * s;
  const dh = vh * s;
  ctx.drawImage(el, (W - dw) / 2, (H - dh) / 2, dw, dh);
}

async function fxBuildStrip() {
  const video = fxVideo();
  const strip = $("fxStrip");
  const token = ++FX.stripToken;
  strip.innerHTML = "";
  const d = FX.dur;
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!d || !vw || !vh) return;

  const n = d < 4 ? 8 : (d < 15 ? 12 : 16);
  const H = 50;
  const W = Math.max(34, Math.round(H * vw / vh));
  strip.innerHTML = '<span class="fx-strip-msg">正在生成缩略图…</span>';

  const canvases = [];
  for (let i = 0; i < n; i += 1) {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    c.dataset.t = (d * (i + 0.5) / n).toFixed(3);
    c.addEventListener("click", () => fxSeekTo(parseFloat(c.dataset.t)));
    strip.appendChild(c);
    canvases.push(c);
  }

  const prev = FX.t;
  for (let i = 0; i < n; i += 1) {
    if (token !== FX.stripToken) return;
    await fxSeekTo(d * (i + 0.5) / n);
    if (token !== FX.stripToken) return;
    if (i === 0) {
      const msg = strip.querySelector(".fx-strip-msg");
      if (msg) msg.remove();
    }
    try {
      fxDrawCover(canvases[i].getContext("2d"), video, W, H);
      canvases[i].classList.add("on");
    } catch (e) {
      /* 单张失败就留着空白 */
    }
  }
  if (token === FX.stripToken) await fxSeekTo(prev);
}

/* ---------- 播放控制 ---------- */

function fxTogglePlay() {
  const video = fxVideo();
  if (!FX.ready) return;
  if (video.paused) video.play().catch(() => {});
  else video.pause();
}

function fxSyncPlayIcon() {
  const video = fxVideo();
  const playing = !video.paused && !video.ended;
  $("fxPlayIcon").innerHTML = playing
    ? '<path d="M7 5h4v14H7zM13 5h4v14h-4z"/>'
    : '<path d="M8 5v14l11-7z"/>';
}

// 逐帧步进：用帧序号算，连按/长按不会丢步（seek 没回来时先攒着）
function fxStep(dir, mult) {
  if (!FX.ready) return;
  FX.stepPending += dir * (mult || 1);
  if (!FX.stepBusy) runDeckStepQueue(FX, fxVideo, fxSeekTo);
}

/* ---------- 导出（截帧页和画廊查看器共用） ---------- */

async function frameGrabCanvas(video) {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return null;
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const c = document.createElement("canvas");
  c.width = vw;
  c.height = vh;
  c.getContext("2d").drawImage(video, 0, 0, vw, vh);
  return c;
}

// canvas 原始分辨率 → PNG → 直接写进 截帧 目录
async function frameSavePng(video, srcPath, seconds) {
  const c = await frameGrabCanvas(video);
  if (!c) throw new Error("这一帧还没解出来，稍等一下再试");
  const blob = await new Promise((res) => c.toBlob(res, "image/png"));
  if (!blob) throw new Error("导出 PNG 失败");
  const qs = new URLSearchParams({
    path: srcPath,
    seconds: Number(seconds || 0).toFixed(3),
    root: currentRoot(),
  });
  const res = await fetch("/api/frame/save?" + qs.toString(), {
    method: "POST",
    headers: { "Content-Type": "image/png" },
    body: blob,
  });
  const r = await res.json().catch(() => ({}));
  if (!res.ok || !r.ok) throw new Error(r.message || `HTTP ${res.status}`);
  state.gallery.dirty = true;
  return { ...r, width: c.width, height: c.height };
}

async function frameCopyPng(video) {
  const c = await frameGrabCanvas(video);
  if (!c) throw new Error("这一帧还没解出来");
  const blob = await new Promise((res) => c.toBlob(res, "image/png"));
  if (!navigator.clipboard || !window.ClipboardItem) throw new Error("浏览器不支持");
  await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
  return { width: c.width, height: c.height };
}

function fxShowSaved(r) {
  FX.lastOut = folderOf(r.path);
  const box = $("fxSaved");
  box.innerHTML = "";
  const img = document.createElement("img");
  img.src = "/api/thumb?path=" + encodeURIComponent(r.path) + "&w=360";
  img.alt = "";
  const info = mk("div", "fx-saved-info");
  info.append(mk("div", "fx-saved-name", r.name));
  info.append(mk("div", "fx-saved-path", r.rel));
  const btn = mk("button", "ghost", "打开文件夹");
  btn.type = "button";
  btn.addEventListener("click", () => fxOpenDir(folderOf(r.path)));
  box.append(img, info, btn);
  box.hidden = false;
}

async function fxSave() {
  const f = state.frame;
  if (!FX.ready || FX.busy || !f.selected) return;
  FX.busy = true;
  $("fxSave").disabled = true;
  try {
    await fxSeekTo(FX.t);
    const r = await frameSavePng(fxVideo(), f.selected.path, FX.t);
    fxShowSaved(r);
    showToast(`已存到 ${r.rel}（${r.width}×${r.height}）`);
  } catch (e) {
    showToast("保存失败：" + e.message);
  } finally {
    FX.busy = false;
    $("fxSave").disabled = false;
  }
}

async function fxCopy() {
  if (!FX.ready || FX.busy) return;
  FX.busy = true;
  $("fxCopy").disabled = true;
  try {
    await fxSeekTo(FX.t);
    const s = await frameCopyPng(fxVideo());
    showToast(`已复制到剪贴板（${s.width}×${s.height}）`);
  } catch (e) {
    showToast("复制失败，用「保存 PNG」吧");
  } finally {
    FX.busy = false;
    $("fxCopy").disabled = false;
  }
}

/* ---------- 打不开的文件 ---------- */

function fxHideError() {
  $("fxErr").hidden = true;
  fxVideo().style.visibility = "";
}

function fxShowDecodeError(it) {
  const video = fxVideo();
  video.style.visibility = "hidden";
  fxSetFrameButtons(false);
  const base = it.name.replace(/\.[^.]+$/, "");
  const isMov = /\.mov$/i.test(it.name);
  $("fxErrTitle").textContent = "这个文件解不开";
  $("fxErrBody").innerHTML =
    (isMov
      ? "iPhone 实况的 MOV 常见是 <b>HEVC / H.265</b> 编码，Chrome 要先装系统的「HEVC 视频扩展」才能解码。<br>"
      : "这个文件的编码浏览器认不出来（可能是 HEVC、ProRes 或 AV1）。<br>") +
    "两条路：① 去 Microsoft Store 装「HEVC 视频扩展」，装完刷新页面再选这条；" +
    "② 先用 ffmpeg 挑一帧应急，或者转成 H.264 再回来逐帧截。";
  $("fxErrCmd").textContent =
    'ffmpeg -i "' + it.name + '" -c:v libx264 -crf 18 -pix_fmt yuv420p "' +
    base + '_h264.mp4"';
  $("fxErr").hidden = false;
}

async function fxOpenDir(path) {
  if (!path) return;
  try {
    const r = await api("/api/openfolder", { path });
    if (!r.ok) showToast(r.message || "打不开这个文件夹");
  } catch (e) {
    showToast("打不开文件夹：" + e.message);
  }
}

/* ---------- 事件绑定 ---------- */

function fxInit() {
  const video = fxVideo();
  fxSetFrameButtons(false);

  video.addEventListener("play", fxSyncPlayIcon);
  video.addEventListener("pause", fxSyncPlayIcon);
  video.addEventListener("ended", fxSyncPlayIcon);
  video.addEventListener("seeking", () => { FX.seekEpoch += 1; });
  video.addEventListener("timeupdate", () => {
    if (!FX.dragging && FX.ready && !RVFC) {
      FX.t = video.currentTime;
      fxUpdateHud();
    }
  });
  video.addEventListener("error", () => {
    const sel = state.frame.selected;
    if (!FX.ready && FX.loading && sel) {
      FX.loading = false;
      fxShowDecodeError(sel);
    }
  });
  video.addEventListener("dblclick", fxTogglePlay);

  const seek = $("fxSeek");
  seek.addEventListener("input", () => {
    FX.dragging = true;
    fxPaintSeek();
    FX.t = parseFloat(seek.value) || 0;
    fxUpdateHud();
    try { video.currentTime = FX.t; } catch (e) { /* 忽略 */ }
  });
  seek.addEventListener("change", () => { FX.dragging = false; });
  seek.addEventListener("pointerup", () => { FX.dragging = false; });

  $("fxPlay").addEventListener("click", fxTogglePlay);
  $("fxPrev").addEventListener("click", () => fxStep(-1, 1));
  $("fxNext").addEventListener("click", () => fxStep(1, 1));
  $("fxBack1").addEventListener("click", () => fxStep(-1, FX.fps));
  $("fxFwd1").addEventListener("click", () => fxStep(1, FX.fps));
  $("fxStart").addEventListener("click", () => {
    video.pause();
    fxSeekTo(0);
  });

  $("fxSave").addEventListener("click", fxSave);
  $("fxCopy").addEventListener("click", fxCopy);

  $("fxZoom").addEventListener("click", () => {
    const on = document.body.classList.toggle("fx-zoom");
    $("fxZoom").textContent = on ? "原始像素" : "适应窗口";
  });

  $("fxRescan").addEventListener("click", () => fxScan(true));
  $("fxOpenOut").addEventListener("click", async () => {
    try {
      const r = await api("/api/frame/open", { root: currentRoot() });
      if (!r.ok) showToast(r.message || "打不开截帧文件夹");
    } catch (e) {
      showToast("打不开截帧文件夹：" + e.message);
    }
  });

  let searchTimer = null;
  $("fxSearch").addEventListener("input", (e) => {
    const value = e.target.value.trim();
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.frame.q = value;
      fxScan(false);
    }, 260);
  });
  $("fxKind").addEventListener("change", (e) => {
    state.frame.kind = e.target.value;
    fxScan(false);
  });

  $("fxErrClose").addEventListener("click", fxHideError);
  $("fxErrCopy").addEventListener("click", async () => {
    const txt = $("fxErrCmd").textContent;
    if (!txt) return;
    try {
      await navigator.clipboard.writeText(txt);
      showToast("命令已复制");
    } catch (e) {
      showToast("复制失败，手动选中吧");
    }
  });
  $("fxErrAuto").addEventListener("click", async () => {
    const f = state.frame;
    if (!f.selected) return;
    const btn = $("fxErrAuto");
    btn.disabled = true;
    btn.textContent = "挑帧中…";
    try {
      const r = await api("/api/frame", {
        path: f.selected.path,
        root: currentRoot(),
        auto: true,
      });
      if (!r.ok) throw new Error(r.message || "抽帧失败");
      state.gallery.dirty = true;
      fxShowSaved(r);
      showToast("已用 ffmpeg 存到 " + r.rel);
    } catch (e) {
      showToast("抽帧失败：" + e.message);
    } finally {
      btn.disabled = false;
      btn.textContent = "用 ffmpeg 挑最清晰一帧";
    }
  });
}

fxInit();

// 键盘快捷键：只在截帧工具、且没有弹窗时接管
window.addEventListener("keydown", (e) => {
  if (!isFrameActive()) return;
  // 查看器 / 设置这类弹窗开着时，把按键还回去
  if (document.querySelector("dialog[open]")) return;
  const tag = (e.target.tagName || "").toLowerCase();
  const typing = tag === "input" || tag === "textarea" || tag === "select";
  if (e.key === "Escape") {
    fxHideError();
    if (typing) e.target.blur();
    return;
  }
  if (typing || !FX.ready) return;

  // 中文输入法开着时字母会被吞成 Process，key 认不出就用 code 兜底
  const key = (e.key || "").toLowerCase();
  const code = e.code || "";
  const shift = e.shiftKey;
  const run = (fn) => {
    e.preventDefault();
    fn();
  };

  if (key === " " || code === "Space") return run(fxTogglePlay);
  if (key === "arrowleft") return run(() => fxStep(-1, shift ? FX.fps : 1));
  if (key === "arrowright") return run(() => fxStep(1, shift ? FX.fps : 1));
  if (key === "home") {
    return run(() => {
      fxVideo().pause();
      fxSeekTo(0);
    });
  }
  if (key === "end") {
    return run(() => {
      fxVideo().pause();
      fxSeekTo(FX.dur - 0.05);
    });
  }
  if (key === "j" || code === "KeyJ") return run(() => fxStep(-1, FX.fps));
  if (key === "l" || code === "KeyL") return run(() => fxStep(1, FX.fps));
  if (key === "s" || code === "KeyS" || key === "enter") return run(fxSave);
  if (key === "c" || code === "KeyC") return run(fxCopy);
});

/* ---------------- 画廊查看器里的逐帧截取 ---------------- */

const VFR = {
  path: "",
  name: "",
  dur: 0,
  fps: 30,
  t: 0,
  ready: false,
  busy: false,
  stripToken: 0,
  loop: false,
  stepBusy: false,
  stepPending: 0,
};

function vfReset() {
  VFR.path = "";
  VFR.name = "";
  VFR.dur = 0;
  VFR.t = 0;
  VFR.ready = false;
  VFR.busy = false;
  VFR.loop = false;
  VFR.stripToken += 1;
  VFR.stepPending = 0;
  $("vfBar").hidden = true;
  $("vfStrip").hidden = true;
  $("vfStrip").innerHTML = "";
  $("vfClock").innerHTML = "00:00.000 <i>/</i> 00:00.000";
  $("vfFrameNo").textContent = "第 — 帧";
  $("vfSave").disabled = true;
  $("vfCopy").disabled = true;
}

function vfUpdateHud() {
  if (!VFR.path) return;
  $("vfClock").innerHTML = fmtFxTime(VFR.t) + " <i>/</i> " + fmtFxTime(VFR.dur);
  $("vfFrameNo").textContent = VFR.ready
    ? `第 ${Math.floor(VFR.t * VFR.fps + 0.001) + 1} 帧 · ${VFR.fps} fps`
    : "第 — 帧";
}

function vfStartLoop(video) {
  if (!RVFC) return;
  VFR.loop = true;
  const loop = (now, meta) => {
    const cur = state.viewer.video;
    if (!cur) {
      VFR.loop = false;
      return;
    }
    // 暂停时帧时间由 seek 结果决定，别让回调里的旧时间把 HUD 拉回去
    if (!cur.paused && meta && isFinite(meta.mediaTime)) {
      VFR.t = meta.mediaTime;
      vfUpdateHud();
    }
    cur.requestVideoFrameCallback(loop);
  };
  video.requestVideoFrameCallback(loop);
}

async function vfInit(video, file) {
  VFR.path = file.path;
  VFR.name = file.name;
  VFR.dur = isFinite(video.duration) ? video.duration : 0;
  VFR.t = 0;
  VFR.fps = 30;
  VFR.ready = VFR.dur > 0;
  $("vfBar").hidden = false;
  $("vfStrip").hidden = false;
  $("vfSave").disabled = false;
  $("vfCopy").disabled = false;
  vfUpdateHud();
  vfSyncPlayIcon();
  vfStartLoop(video);
  video.addEventListener("seeked", () => {
    // 拖动播放器自带的进度条时也要跟着更新（播放中交给 frame callback）
    if (state.viewer.video !== video || !video.paused) return;
    const fps = VFR.fps || 30;
    VFR.t = Math.floor(video.currentTime * fps + 0.001) / fps;
    vfUpdateHud();
  });
  if (!RVFC) {
    video.addEventListener("timeupdate", () => {
      if (state.viewer.video !== video) return;
      VFR.t = video.currentTime;
      vfUpdateHud();
    });
  }
  // 另开一条隐藏的副本测帧率、做胶片条，不打断正在播放的画面
  vfProbeAndStrip(video.currentSrc || video.src);
}

async function vfProbeAndStrip(src) {
  const token = ++VFR.stripToken;
  const strip = $("vfStrip");
  strip.innerHTML = '<span class="empty">正在生成缩略图…</span>';
  const probe = document.createElement("video");
  probe.muted = true;
  probe.playsInline = true;
  probe.preload = "auto";
  probe.src = src;
  try {
    await fxOnce(probe, "loadedmetadata", 12000, "error");
  } catch (e) {
    strip.innerHTML = "";
    return;
  }
  if (token !== VFR.stripToken) return;

  const fps = Math.round(await probeVideoFps(probe, () => token !== VFR.stripToken, 1200));
  if (token !== VFR.stripToken) return;
  if (fps) {
    VFR.fps = fps;
    vfUpdateHud();
  }

  const dur = isFinite(probe.duration) ? probe.duration : VFR.dur;
  const vw = probe.videoWidth;
  const vh = probe.videoHeight;
  if (!dur || !vw || !vh) {
    strip.innerHTML = "";
    probe.removeAttribute("src");
    probe.load();
    return;
  }

  const n = 10;
  const H = 40;
  const W = Math.max(28, Math.round(H * vw / vh));
  strip.innerHTML = "";
  const canvases = [];
  for (let i = 0; i < n; i += 1) {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    c.dataset.t = (dur * (i + 0.5) / n).toFixed(3);
    c.addEventListener("click", () => vfSeek(parseFloat(c.dataset.t)));
    strip.appendChild(c);
    canvases.push(c);
  }
  for (let i = 0; i < n; i += 1) {
    if (token !== VFR.stripToken) break;
    const seekTarget = fxClamp(dur * (i + 0.5) / n, 0, Math.max(0, dur - 0.0005));
    await seekVideoElement(probe, seekTarget, 1200);
    if (token !== VFR.stripToken) break;
    try {
      fxDrawCover(canvases[i].getContext("2d"), probe, W, H);
    } catch (e) {
      /* 单张失败就留着空白 */
    }
  }
  probe.removeAttribute("src");
  probe.load();
}

async function vfSeek(t) {
  const video = state.viewer.video;
  if (!video || !VFR.ready) return;
  const target = fxClamp(t, 0, Math.max(0, VFR.dur - 0.0005));
  await seekVideoElement(video, target, 1200);
  const fps = VFR.fps || 30;
  VFR.t = Math.floor(target * fps + 0.001) / fps;
  vfUpdateHud();
}

function vfTogglePlay() {
  const video = state.viewer.video;
  if (!video || !VFR.ready) return;
  if (video.paused) video.play().catch(() => {});
  else video.pause();
}

function vfSyncPlayIcon() {
  const video = state.viewer.video;
  const playing = video && !video.paused && !video.ended;
  $("vfPlayIcon").innerHTML = playing
    ? '<path d="M7 5h4v14H7zM13 5h4v14h-4z"/>'
    : '<path d="M8 5v14l11-7z"/>';
}

function vfStep(dir, mult) {
  if (!VFR.ready) return;
  VFR.stepPending += dir * (mult || 1);
  if (!VFR.stepBusy) runDeckStepQueue(VFR, () => state.viewer.video, vfSeek);
}

async function vfSave() {
  const v = state.viewer;
  if (!VFR.ready || VFR.busy || !v.video || !VFR.path) return;
  VFR.busy = true;
  $("vfSave").disabled = true;
  try {
    await vfSeek(VFR.t);
    const r = await frameSavePng(v.video, VFR.path, VFR.t);
    appendViewerFrame(r);
    showToast(`已存到 ${r.rel}（${r.width}×${r.height}）`);
  } catch (e) {
    showToast("保存失败：" + e.message);
  } finally {
    VFR.busy = false;
    $("vfSave").disabled = false;
  }
}

async function vfCopy() {
  const v = state.viewer;
  if (!VFR.ready || VFR.busy || !v.video) return;
  VFR.busy = true;
  $("vfCopy").disabled = true;
  try {
    await vfSeek(VFR.t);
    const s = await frameCopyPng(v.video);
    showToast(`已复制到剪贴板（${s.width}×${s.height}）`);
  } catch (e) {
    showToast("复制失败，用「保存 PNG」吧");
  } finally {
    VFR.busy = false;
    $("vfCopy").disabled = false;
  }
}

// 从画廊直接把这支视频送进工具页的视频截帧
async function fxOpenPath(path, name, creator) {
  setView("frame");
  if (state.frame.pending) {
    try {
      await state.frame.pending;
    } catch (e) {
      /* 扫描失败也照样把这条塞进去 */
    }
  }
  let it = state.frame.items.find((x) => x.path === path);
  if (!it) {
    it = {
      path,
      name: name || path.split(/[\\/]/).pop(),
      creator: creator || "",
      live: false,
      thumb: path,
      size: 0,
      time: "",
    };
  }
  fxSelect(it);
}

$("vfPlay").addEventListener("click", vfTogglePlay);
$("vfPrev").addEventListener("click", () => vfStep(-1, 1));
$("vfNext").addEventListener("click", () => vfStep(1, 1));
$("vfBack1").addEventListener("click", () => vfStep(-1, VFR.fps));
$("vfFwd1").addEventListener("click", () => vfStep(1, VFR.fps));
$("vfStart").addEventListener("click", () => {
  const video = state.viewer.video;
  if (video) video.pause();
  vfSeek(0);
});
$("vfSave").addEventListener("click", vfSave);
$("vfCopy").addEventListener("click", vfCopy);
$("vfDeck").addEventListener("click", () => {
  if (!VFR.path) return;
  const path = VFR.path;
  const name = VFR.name;
  const creator = state.viewer.creator || "";
  $("viewer").close();
  fxOpenPath(path, name, creator);
});



document.querySelectorAll(".nav-item").forEach((btn) => {
  btn.addEventListener("click", () => setView(btn.dataset.view));
});

$("mobileMenuBtn")?.addEventListener("click", () => {
  const rail = $("appRail");
  if (!rail) return;
  const open = rail.classList.toggle("is-open");
  $("mobileMenuBtn")?.setAttribute("aria-expanded", open ? "true" : "false");
});

$("toLive").addEventListener("click", () => {
  state.tool = "live";
  setView("tools");
});

/* ---------------- 事件绑定 ---------------- */

$("go").addEventListener("click", doParse);
$("parseStop").addEventListener("click", stopParse);
$("link").addEventListener("keydown", (e) => {
  if (e.key === "Enter") doParse();
});
$("downloadAll").addEventListener("click", doDownload);
$("retryFailed").addEventListener("click", () => {
  if (state.running || !state.failedIds.length) return;
  const failed = new Set(state.failedIds);
  state.selected = new Set(state.items.filter((it) => failed.has(it.id)).map((it) => it.id));
  document.querySelectorAll("#manifest .row").forEach((row) => {
    const pick = row.querySelector(".pick");
    if (pick) pick.checked = state.selected.has(row.dataset.id);
  });
  updateSelUI();
  doDownload();
});

document.querySelectorAll("#userTabs .tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    if (state.running || btn.dataset.tab === state.tab) return;
    state.tab = btn.dataset.tab;
    $("userTabs").querySelectorAll(".tab").forEach((b) => {
      b.classList.toggle("is-on", b === btn);
    });
    doParse();
  });
});
$("cancel").addEventListener("click", () => {
  if (state.jobId) api("/api/cancel", { id: state.jobId });
});

/* ---------------- 初始化 ---------------- */

$("status").addEventListener("click", async () => {
  if (state.connected) return;
  $("statusText").textContent = "正在启动…";
  try {
    const r = await api("/api/start-api", {});
    showToast(r.message || "");
    setTimeout(checkHealth, 4000);
  } catch (e) {
    showToast("启动失败：" + e.message);
  }
});

$("status").style.cursor = "pointer";

setMode("work");
loadBuild().finally(checkHealth);
loadSettings();
setView("gallery", { replace: true });
pollComfyStatus().then(() => {
  if (state.comfy.lastStatus?.running && !state.comfy.pollTimer) {
    startComfyPoll();
  }
});
window.addEventListener("popstate", (ev) => {
  let target = ev.state?.view || "gallery";
  if (target === "creator" && !state.lib.key) target = "gallery";
  setView(target, { fromPopstate: true });
});
setInterval(checkHealth, 5000);

/* ---------------- 关掉窗口就收掉后台 ---------------- */

// 页面关了发一个 beacon；服务端等 8 秒，没有新请求就退出（顺带收掉 DouK 的隐藏 API）。
// 刷新页面时新页面会马上请求静态文件，等于自动取消退出。
// 页面开一条常连（SSE），窗口一关连接就断，后端据此退出；刷新时新页面马上重连，不会误杀
let presence = null;
try {
  presence = new EventSource("/api/events");
} catch (e) {
  presence = null;
}

let saidBye = false;
function sayBye() {
  if (saidBye) return;
  saidBye = true;
  try {
    navigator.sendBeacon("/api/shutdown");
  } catch (e) {
    /* 没有 sendBeacon 就算了，手动 停止.cmd */
  }
}
// beforeunload 在正常关窗口时也会触发；两个都监听，只发一次
window.addEventListener("pagehide", sayBye);
window.addEventListener("beforeunload", sayBye);

/* ---------------- 快捷操作 ---------------- */

const DOUYIN_LINK = /(v\.douyin\.com|douyin\.com|iesdouyin\.com|xiaohongshu\.com|rednote\.com|xhslink\.(?:com|cn)|weibo\.com|weibo\.cn|m\.weibo\.cn|t\.cn)/i;

// 粘贴链接或分享文案就自动解析，省掉一次点按
$("link").addEventListener("paste", () => {
  setTimeout(() => {
    const v = $("link").value.trim();
    if (!v || !DOUYIN_LINK.test(v)) return;
    if ($("go").disabled) return;   // 正在解析，别叠加
    doParse();
  }, 40);
});

// Ctrl / Cmd + K 跳到下载链接框；在空白处按 / 聚焦当前页搜索框（或下载链接框）
window.addEventListener("keydown", (e) => {
  if (document.querySelector("dialog[open]") || isFrameActive()) return;
  const tag = (e.target.tagName || "").toLowerCase();
  const typing = tag === "input" || tag === "textarea" || tag === "select";
  if (e.key === "k" && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    if (state.view !== "download") setView("download");
    $("link").focus();
    $("link").select();
    return;
  }
  if (e.key === "/" && !typing) {
    e.preventDefault();
    const target = state.view === "gallery"
      ? $("galSearch")
      : (state.view === "creator" ? $("libSearch") : $("link"));
    if (target) {
      target.focus();
      target.select();
    }
  }
});

// 在「保存到」里按回车立刻生效，不用再点空白处
$("destPath").addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    $("destPath").blur();
  }
});


/* ---------------- 发现 ---------------- */

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

function proxyImg(url) {
  return url ? `/api/proxy/img?url=${encodeURIComponent(url)}` : "";
}

function fmtCount(n) {
  const num = Number(n) || 0;
  if (num >= 10000) return (num / 10000).toFixed(1).replace(/\.0$/, "") + "w";
  return String(num);
}

function jumpToParse(url, mode) {
  if (state.running) {
    showToast("正在下载，等下载完再解析新的");
    return;
  }
  if (state.parseJob) {
    showToast("上一个还在解析，等它跑完再换链接");
    return;
  }
  setView("download");
  setMode(mode);
  $("link").value = url;
  doParse();
}

function showDiscoverXhsHint(msg, isError) {
  const el = $("discoverXhsHint");
  el.hidden = !msg;
  el.textContent = msg || "";
  el.className = isError ? "hint is-error" : "hint";
}

const XHS_IRRELEVANT_RE = /美食|做饭|菜谱|烘焙|奶茶|咖啡|外卖|探店|餐厅|火锅|烧烤|游戏|王者|原神|和平精英|手游|电竞|显卡|装机|评测|数码|代码|编程|装修|租房|买房|家具|收纳|家政|考研|考公|作业|论文|数学|英语|面试|招聘|求职|副业|理财|股票|基金|男装|男生|帅哥|猛男|兄弟|寸头|男大|钓鱼|汽车|摩托|机车|宠物|猫猫|狗狗|小猫|小狗|猫咪|二哈|表情包|壁纸|聊天记录|截图|求助|避雷|吐槽|黄金|快递|拆箱/i;

function isDiscoverItemVisible(it) {
  if (!it || !it.id) return false;
  if (state.discover.hiddenIds.has(it.id)) return false;
  const text = `${it.title || ""} ${it.nickname || ""}`;
  if (state.discover.filterIrrelevant && XHS_IRRELEVANT_RE.test(text)) {
    return false;
  }
  const rawWords = (state.discover.blockWords || "").trim();
  if (rawWords) {
    const words = rawWords.split(/[\s,，]+/).filter(Boolean);
    const lower = text.toLowerCase();
    for (const w of words) {
      if (lower.includes(w.toLowerCase())) return false;
    }
  }
  return true;
}

function formatLikes(v) {
  if (typeof v === "string" && /[a-zA-Z\u4e00-\u9fa5+]/.test(v)) return v;
  return fmtCount(v || 0);
}

const DISCOVER_PLATFORMS = {
  xhs: {
    label: "小红书",
    searchPlaceholder: "搜索小红书博主昵称或关键词…",
    cookieLabel: "去填小红书 Cookie",
    supportsFilter: true,
    refreshLabel: "换一批",
  },
  weibo: {
    label: "微博",
    searchPlaceholder: "搜索微博博主昵称或关键词…",
    cookieLabel: "去填微博 Cookie",
    supportsFilter: false,
    refreshLabel: "换一批",
  },
  instagram: {
    label: "Instagram",
    searchPlaceholder: "搜索 Instagram 博主用户名或关键词…",
    cookieLabel: "去填 INS Cookie",
    supportsFilter: true,
    refreshLabel: "换一批",
  },
  x: {
    label: "X",
    searchPlaceholder: "搜索 X 博主用户名或关键词…",
    cookieLabel: "去填 X Cookie",
    supportsFilter: true,
    refreshLabel: "换一批",
  },
  douyin: {
    label: "抖音",
    searchPlaceholder: "搜索抖音博主昵称或关键词…",
    cookieLabel: "去填抖音 Cookie",
    supportsFilter: false,
    refreshLabel: "刷新动态",
  },
};

function closeDiscoverPopovers() {
  if ($("discoverSourceMenu")) $("discoverSourceMenu").hidden = true;
  if ($("discoverSourceBtn")) $("discoverSourceBtn").setAttribute("aria-expanded", "false");
  if ($("discoverFilterPopover")) $("discoverFilterPopover").hidden = true;
  if ($("discoverFilterBtn")) $("discoverFilterBtn").setAttribute("aria-expanded", "false");
}

function syncDiscoverRefreshBtn() {
  const plat = state.discover.platform;
  const meta = DISCOVER_PLATFORMS[plat] || DISCOVER_PLATFORMS.xhs;
  const loadingMap = {
    xhs: state.discover.loading,
    weibo: state.discover.wbLoading,
    instagram: state.discover.igLoading,
    x: state.discover.xLoading,
    douyin: state.discover.dyLoading,
  };
  if ($("discoverFeedRefreshLabel")) {
    $("discoverFeedRefreshLabel").textContent = meta.refreshLabel;
  }
  if ($("discoverFeedRefresh")) {
    $("discoverFeedRefresh").disabled = Boolean(loadingMap[plat]);
  }
}

function syncDiscoverUI() {
  const d = state.discover;
  const plat = DISCOVER_PLATFORMS[d.platform] ? d.platform : "xhs";
  d.platform = plat;
  const meta = DISCOVER_PLATFORMS[plat];
  const userOpen = Boolean($("discoverUserPane") && !$("discoverUserPane").hidden);
  const searchActive = Boolean(d.search.active);

  if ($("discoverSubbar")) {
    $("discoverSubbar").hidden = userOpen || searchActive;
  }

  document.querySelectorAll("#discoverModeTabs [data-dmode]").forEach((b) => {
    const on = b.dataset.dmode === d.mode;
    b.classList.toggle("is-on", on);
    b.setAttribute("aria-selected", on ? "true" : "false");
  });

  if ($("discoverSourceDot")) $("discoverSourceDot").className = `plat-dot is-${plat}`;
  if ($("discoverSourceLabel")) $("discoverSourceLabel").textContent = meta.label;
  document.querySelectorAll("#discoverSourceMenu [data-dsource]").forEach((opt) => {
    const on = opt.dataset.dsource === plat;
    opt.classList.toggle("is-on", on);
    opt.setAttribute("aria-selected", on ? "true" : "false");
  });

  const searchInput = $("discoverUserSearchInput");
  if (searchInput) {
    searchInput.placeholder = "全平台搜索博主昵称或关键词…";
    if ($("discoverSearchClear")) {
      $("discoverSearchClear").hidden = !searchActive && !searchInput.value.trim();
    }
  }

  const isFollowing = d.mode === "following";
  if ($("discoverCatsWrap")) $("discoverCatsWrap").hidden = isFollowing;
  if ($("discoverFollowTools")) $("discoverFollowTools").hidden = !isFollowing;
  if ($("discoverFeedActions")) $("discoverFeedActions").hidden = isFollowing;
  if ($("discoverFollowActions")) $("discoverFollowActions").hidden = !isFollowing;

  const catIds = {
    xhs: "discoverXhsCats",
    weibo: "discoverWbCats",
    instagram: "discoverIgCats",
    x: "discoverXCats",
    douyin: "discoverDyCats",
  };
  for (const [k, id] of Object.entries(catIds)) {
    if ($(id)) $(id).hidden = k !== plat;
  }

  if ($("discoverFilterWrap")) {
    $("discoverFilterWrap").hidden = !meta.supportsFilter;
    if (!meta.supportsFilter && $("discoverFilterPopover")) {
      $("discoverFilterPopover").hidden = true;
      $("discoverFilterBtn")?.setAttribute("aria-expanded", "false");
    }
  }
  if ($("discoverFilterDot")) {
    $("discoverFilterDot").hidden = !(d.filterIrrelevant || (d.blockWords || "").trim());
  }

  if ($("discoverFollowCookieBtn")) {
    $("discoverFollowCookieBtn").textContent = meta.cookieLabel;
  }

  if ($("discoverXhsPane")) $("discoverXhsPane").hidden = userOpen || searchActive || isFollowing || plat !== "xhs";
  if ($("discoverWbPane")) $("discoverWbPane").hidden = userOpen || searchActive || isFollowing || plat !== "weibo";
  if ($("discoverIgPane")) $("discoverIgPane").hidden = userOpen || searchActive || isFollowing || plat !== "instagram";
  if ($("discoverXPane")) $("discoverXPane").hidden = userOpen || searchActive || isFollowing || plat !== "x";
  if ($("discoverDyPane")) $("discoverDyPane").hidden = userOpen || searchActive || isFollowing || plat !== "douyin";
  if ($("discoverFollowingPane")) $("discoverFollowingPane").hidden = userOpen || searchActive || !isFollowing;
  if ($("discoverSearchPane")) $("discoverSearchPane").hidden = userOpen || !searchActive;

  syncDiscoverRefreshBtn();
}

function ensureDiscoverActiveLoaded() {
  const d = state.discover;
  if (d.search.active || ($("discoverUserPane") && !$("discoverUserPane").hidden)) return;
  if (d.mode === "following") {
    const bucket = d.follow[d.followSource];
    if (bucket && !bucket.loaded && !bucket.loading) {
      loadDiscoverFollowing(true);
    }
    return;
  }
  if (d.platform === "xhs" && !d.loaded && !d.loading) {
    loadXhsHomefeed(true);
  } else if (d.platform === "weibo" && !d.wbLoaded && !d.wbLoading) {
    loadWeiboDiscoverFeed(true);
  } else if (d.platform === "instagram" && !d.igLoaded && !d.igLoading) {
    loadIgDiscoverFeed(true);
  } else if (d.platform === "x" && !d.xLoaded && !d.xLoading) {
    loadXDiscoverFeed(true);
  } else if (d.platform === "douyin" && !d.dyLoaded && !d.dyLoading) {
    loadDouyinBeautyFeed(true);
  }
}

function renderXhsDiscover() {
  renderDiscoverMediaGrid("discoverXhsGrid", state.discover.xhsItems, "dxhs", "小红书用户", true);
}

async function loadXhsHomefeed(reset) {
  if (state.discover.loading) return;
  state.discover.loading = true;
  if (reset) {
    state.discover.cursorScore = "";
    state.discover.noteIndex = 0;
    state.discover.xhsItems = [];
    renderXhsDiscover();
  }
  showDiscoverXhsHint("正在加载小红书主页推荐…", false);
  syncDiscoverRefreshBtn();
  $("discoverXhsMore").hidden = true;
  try {
    const qs = new URLSearchParams({
      category: state.discover.category,
      cursor_score: state.discover.cursorScore,
      refresh_type: reset ? "1" : "3",
      note_index: String(state.discover.noteIndex),
    });
    const r = await api(`/api/discover/xhs?${qs.toString()}`);
    if (!r.ok) {
      showDiscoverXhsHint(r.message || "获取推荐失败", true);
      return;
    }
    state.discover.loaded = true;
    const incoming = r.items || [];
    const seen = new Set(state.discover.xhsItems.map((x) => x.id));
    for (const it of incoming) {
      if (it.id && !seen.has(it.id)) {
        seen.add(it.id);
        state.discover.xhsItems.push(it);
      }
    }
    state.discover.cursorScore = r.cursor_score || "";
    state.discover.noteIndex += incoming.length;
    showDiscoverXhsHint(state.discover.xhsItems.length ? "" : "这一栏暂时没有推荐内容", false);
    renderXhsDiscover();
    $("discoverXhsMore").hidden = !r.has_more;
  } catch (e) {
    showDiscoverXhsHint("加载失败：" + e.message, true);
  } finally {
    state.discover.loading = false;
    syncDiscoverRefreshBtn();
  }
}

function openPlatformCookieSettings(plat) {
  setSettingsTab("cookies");
  loadSettings().then(() => {
    $("settings").showModal();
    const targetId = plat === "instagram"
      ? "setIgCookie"
      : (plat === "x" ? "setXCookie" : (plat === "xhs" ? "setXhsCookie" : "setWeiboCookie"));
    setTimeout(() => $(targetId)?.focus(), 40);
  });
}

function openWeiboCookieSettings() {
  openPlatformCookieSettings("weibo");
}

$("discoverWbCookieBtn")?.addEventListener("click", () => openPlatformCookieSettings("weibo"));
$("discoverIgCookieBtn")?.addEventListener("click", () => openPlatformCookieSettings("instagram"));
$("discoverXCookieBtn")?.addEventListener("click", () => openPlatformCookieSettings("x"));
$("discoverFollowCookieBtn")?.addEventListener("click", () => openPlatformCookieSettings(state.discover.followSource));

function showDiscoverWbHint(msg, isError, needCookie) {
  const el = $("discoverWbHint");
  el.hidden = !msg;
  el.textContent = msg || "";
  el.className = isError ? "hint is-error" : "hint";
  if ($("discoverWbCookieBtn")) $("discoverWbCookieBtn").hidden = !needCookie;
}

function renderWbDiscover() {
  renderDiscoverMediaGrid("discoverWbGrid", state.discover.wbItems, "dwb", "微博博主", false);
}

async function loadWeiboDiscoverFeed(reset) {
  if (state.discover.wbLoading) return;
  state.discover.wbLoading = true;
  if (reset) {
    state.discover.wbMaxId = "0";
    state.discover.wbItems = [];
    renderWbDiscover();
  }
  showDiscoverWbHint("正在加载微博发现内容…", false, false);
  syncDiscoverRefreshBtn();
  if ($("discoverWbMore")) $("discoverWbMore").hidden = true;
  try {
    const qs = new URLSearchParams({
      category: state.discover.wbCategory || "beauty",
      max_id: state.discover.wbMaxId || "0",
      refresh: reset ? "1" : "0",
    });
    const r = await api(`/api/discover/weibo/feed?${qs.toString()}`);
    if (!r.ok) {
      showDiscoverWbHint(r.message || "获取微博发现失败", true, Boolean(r.need_cookie));
      return;
    }
    state.discover.wbLoaded = true;
    const incoming = r.items || [];
    const seen = new Set(state.discover.wbItems.map((x) => x.id));
    for (const it of incoming) {
      if (it.id && !seen.has(it.id)) {
        seen.add(it.id);
        state.discover.wbItems.push(it);
      }
    }
    state.discover.wbMaxId = r.max_id || "";
    showDiscoverWbHint(state.discover.wbItems.length ? "" : "这一栏暂时没有含图/视频的微博", false, false);
    renderWbDiscover();
    if ($("discoverWbMore")) $("discoverWbMore").hidden = !r.has_more;
  } catch (e) {
    showDiscoverWbHint("加载失败：" + e.message, true, false);
  } finally {
    state.discover.wbLoading = false;
    syncDiscoverRefreshBtn();
  }
}

function showDiscoverPlatHint(hintId, btnId, msg, isError, needCookie) {
  const el = $(hintId);
  if (el) {
    el.hidden = !msg;
    el.textContent = msg || "";
    el.className = isError ? "hint is-error" : "hint";
  }
  if (btnId && $(btnId)) $(btnId).hidden = !needCookie;
}

function renderDiscoverMediaGrid(gridId, rawItems, prefix, fallbackAuthor, applyFilter) {
  const grid = $(gridId);
  if (!grid) return;
  const items = (rawItems || [])
    .map((it, idx) => ({ it, idx }))
    .filter(({ it }) => (applyFilter ? isDiscoverItemVisible(it) : (it && it.id && !state.discover.hiddenIds.has(it.id))));
  if (!items.length) {
    grid.innerHTML = "";
    return;
  }
  grid.innerHTML = items.map(({ it, idx }) => `
    <article class="discover-card">
      <div class="discover-cover-wrap" data-${prefix}-note="${idx}">
        <img class="discover-cover" src="${escapeHtml(proxyImg(it.cover))}" loading="lazy" alt="">
        <button class="discover-dismiss" data-${prefix}-hide="${idx}" type="button" title="不看这条" aria-label="不看这条"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg></button>
        <span class="discover-badge">${escapeHtml(it.type || "图文")}</span>
      </div>
      <div class="discover-body">
        <h3 class="discover-title" data-${prefix}-note="${idx}">${escapeHtml(it.title || it.desc || "无标题")}</h3>
        <div class="discover-author">
          <button class="discover-author-btn" data-${prefix}-user="${idx}" type="button" title="查看博主主页">
            ${it.avatar ? `<img class="discover-avatar" src="${escapeHtml(proxyImg(it.avatar))}" loading="lazy" alt="">` : ""}
            <span class="discover-nick">${escapeHtml(it.nickname || fallbackAuthor)}</span>
          </button>
          <span class="discover-likes"><svg class="discover-like-ic" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" aria-hidden="true"><path d="M8 13.5S2.2 9.9 2.2 5.7A3.2 3.2 0 0 1 8 3.8a3.2 3.2 0 0 1 5.8 1.9c0 4.2-5.8 7.8-5.8 7.8z"/></svg>${escapeHtml(formatLikes(it.liked_count))}</span>
        </div>
      </div>
    </article>
  `).join("");
}

function renderIgDiscover() {
  renderDiscoverMediaGrid("discoverIgGrid", state.discover.igItems, "dig", "Instagram博主", true);
}

async function loadIgDiscoverFeed(reset) {
  if (state.discover.igLoading) return;
  state.discover.igLoading = true;
  if (reset) {
    state.discover.igCursor = "";
    state.discover.igItems = [];
    renderIgDiscover();
  }
  showDiscoverPlatHint("discoverIgHint", "discoverIgCookieBtn", "正在加载 Instagram 发现内容…", false, false);
  syncDiscoverRefreshBtn();
  if ($("discoverIgMore")) $("discoverIgMore").hidden = true;
  try {
    const qs = new URLSearchParams({
      category: state.discover.igCategory || "explore",
      cursor: state.discover.igCursor || "",
    });
    const r = await api(`/api/discover/ig/feed?${qs.toString()}`);
    if (!r.ok) {
      showDiscoverPlatHint("discoverIgHint", "discoverIgCookieBtn", r.message || "获取 Instagram 发现失败", true, Boolean(r.need_cookie));
      return;
    }
    state.discover.igLoaded = true;
    const incoming = r.items || [];
    const seen = new Set(state.discover.igItems.map((x) => x.id));
    for (const it of incoming) {
      if (it.id && !seen.has(it.id)) {
        seen.add(it.id);
        state.discover.igItems.push(it);
      }
    }
    state.discover.igCursor = r.cursor || "";
    showDiscoverPlatHint("discoverIgHint", "discoverIgCookieBtn", state.discover.igItems.length ? "" : (r.message || "这一栏暂时没有可显示的 Instagram 作品"), false, false);
    renderIgDiscover();
    if ($("discoverIgMore")) $("discoverIgMore").hidden = !r.has_more;
  } catch (e) {
    showDiscoverPlatHint("discoverIgHint", "discoverIgCookieBtn", "加载失败：" + e.message, true, false);
  } finally {
    state.discover.igLoading = false;
    syncDiscoverRefreshBtn();
  }
}

function renderXDiscover() {
  renderDiscoverMediaGrid("discoverXGrid", state.discover.xItems, "dx", "X博主", true);
}

async function loadXDiscoverFeed(reset) {
  if (state.discover.xLoading) return;
  state.discover.xLoading = true;
  if (reset) {
    state.discover.xCursor = "";
    state.discover.xItems = [];
    renderXDiscover();
  }
  showDiscoverPlatHint("discoverXHint", "discoverXCookieBtn", "正在加载 X 发现内容…", false, false);
  syncDiscoverRefreshBtn();
  if ($("discoverXMore")) $("discoverXMore").hidden = true;
  try {
    const qs = new URLSearchParams({
      category: state.discover.xCategory || "for_you",
      cursor: state.discover.xCursor || "",
    });
    const r = await api(`/api/discover/x/feed?${qs.toString()}`);
    if (!r.ok) {
      showDiscoverPlatHint("discoverXHint", "discoverXCookieBtn", r.message || "获取 X 发现失败", true, Boolean(r.need_cookie));
      return;
    }
    state.discover.xLoaded = true;
    const incoming = r.items || [];
    const seen = new Set(state.discover.xItems.map((x) => x.id));
    for (const it of incoming) {
      if (it.id && !seen.has(it.id)) {
        seen.add(it.id);
        state.discover.xItems.push(it);
      }
    }
    state.discover.xCursor = r.cursor || "";
    showDiscoverPlatHint("discoverXHint", "discoverXCookieBtn", state.discover.xItems.length ? "" : (r.message || "这一栏暂时没有含图片/视频的推文"), false, false);
    renderXDiscover();
    if ($("discoverXMore")) $("discoverXMore").hidden = !r.has_more;
  } catch (e) {
    showDiscoverPlatHint("discoverXHint", "discoverXCookieBtn", "加载失败：" + e.message, true, false);
  } finally {
    state.discover.xLoading = false;
    syncDiscoverRefreshBtn();
  }
}

function showDiscoverDyHint(msg, isError) {
  const el = $("discoverDyHint");
  el.hidden = !msg;
  el.textContent = msg || "";
  el.className = isError ? "hint is-error" : "hint";
}

function renderDyDiscover() {
  renderDiscoverMediaGrid("discoverDyGrid", state.discover.dyItems, "ddy", "抖音博主", false);
}

async function loadDouyinBeautyFeed(reset) {
  if (state.discover.dyLoading) return;
  state.discover.dyLoading = true;
  if (reset) {
    state.discover.dyCursor = 0;
    state.discover.dyLevel = 1;
    state.discover.dyItems = [];
    renderDyDiscover();
  }
  showDiscoverDyHint("正在加载抖音关注动态…", false);
  syncDiscoverRefreshBtn();
  $("discoverDyMore").hidden = true;
  try {
    const qs = new URLSearchParams({
      cursor: String(state.discover.dyCursor || 0),
      level: String(state.discover.dyLevel || 1),
    });
    const r = await api(`/api/discover/douyin/feed?${qs.toString()}`);
    if (!r.ok) {
      showDiscoverDyHint(r.message || "获取抖音关注动态失败", true);
      return;
    }
    state.discover.dyLoaded = true;
    const incoming = r.items || [];
    const seen = new Set(state.discover.dyItems.map((x) => x.id));
    for (const it of incoming) {
      if (it.id && !seen.has(it.id)) {
        seen.add(it.id);
        state.discover.dyItems.push(it);
      }
    }
    state.discover.dyCursor = Number(r.cursor || 0);
    state.discover.dyLevel = Number(r.level || 1);
    showDiscoverDyHint(state.discover.dyItems.length ? "" : (r.message || "暂无更多关注动态"), false);
    renderDyDiscover();
    $("discoverDyMore").hidden = !r.has_more;
  } catch (e) {
    showDiscoverDyHint("加载失败：" + e.message, true);
  } finally {
    state.discover.dyLoading = false;
    syncDiscoverRefreshBtn();
  }
}

function setDiscoverMode(mode) {
  if (mode !== "feed" && mode !== "following") return;
  closeDiscoverPopovers();
  discoverBrowse.stopAll = true;
  if ($("discoverUserPane")) $("discoverUserPane").hidden = true;
  state.discover.search.active = false;
  state.discover.mode = mode;
  if (mode === "following") {
    state.discover.followSource = state.discover.platform;
  }
  syncDiscoverUI();
  if (mode === "following") {
    const bucket = state.discover.follow[state.discover.followSource];
    renderDiscoverFollowing();
    if ($("discoverFollowMore")) $("discoverFollowMore").hidden = !bucket.hasMore;
    showDiscoverFollowHint("", false, false);
    if (!bucket.loaded && !bucket.loading) {
      loadDiscoverFollowing(true);
    } else if (!bucket.items.length) {
      const label = DISCOVER_PLATFORMS[state.discover.followSource]?.label || "当前";
      showDiscoverFollowHint(`当前${label}账号暂无关注博主`, false, false);
    }
  } else {
    ensureDiscoverActiveLoaded();
  }
}

function setDiscoverPlatform(plat) {
  if (!DISCOVER_PLATFORMS[plat]) return;
  closeDiscoverPopovers();
  discoverBrowse.stopAll = true;
  if ($("discoverUserPane")) $("discoverUserPane").hidden = true;
  state.discover.platform = plat;
  state.discover.followSource = plat;
  if (!state.discover.search.active) {
    state.discover.search.platform = plat;
  }
  syncDiscoverUI();
  if (state.discover.mode === "following") {
    const bucket = state.discover.follow[plat];
    renderDiscoverFollowing();
    if ($("discoverFollowMore")) $("discoverFollowMore").hidden = !bucket.hasMore;
    showDiscoverFollowHint("", false, false);
    if (!bucket.loaded && !bucket.loading) {
      loadDiscoverFollowing(true);
    } else if (!bucket.items.length) {
      showDiscoverFollowHint(`当前${DISCOVER_PLATFORMS[plat].label}账号暂无关注博主`, false, false);
    }
  } else {
    ensureDiscoverActiveLoaded();
  }
}

document.querySelectorAll("#discoverModeTabs [data-dmode]").forEach((btn) => {
  btn.addEventListener("click", () => setDiscoverMode(btn.dataset.dmode));
});

$("discoverSourceBtn")?.addEventListener("click", (e) => {
  e.stopPropagation();
  const menu = $("discoverSourceMenu");
  if (!menu) return;
  const nextOpen = menu.hidden;
  closeDiscoverPopovers();
  menu.hidden = !nextOpen;
  $("discoverSourceBtn")?.setAttribute("aria-expanded", nextOpen ? "true" : "false");
});

document.querySelectorAll("#discoverSourceMenu [data-dsource]").forEach((btn) => {
  btn.addEventListener("click", () => setDiscoverPlatform(btn.dataset.dsource));
});

$("discoverFilterBtn")?.addEventListener("click", (e) => {
  e.stopPropagation();
  const pop = $("discoverFilterPopover");
  if (!pop) return;
  const nextOpen = pop.hidden;
  closeDiscoverPopovers();
  pop.hidden = !nextOpen;
  $("discoverFilterBtn")?.setAttribute("aria-expanded", nextOpen ? "true" : "false");
});

$("discoverSourceMenu")?.addEventListener("click", (e) => e.stopPropagation());
$("discoverFilterPopover")?.addEventListener("click", (e) => e.stopPropagation());

document.addEventListener("click", () => closeDiscoverPopovers());
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeDiscoverPopovers();
});

document.querySelectorAll(".discover-cats-scroll").forEach((el) => {
  el.addEventListener("wheel", (e) => {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && el.scrollWidth > el.clientWidth) {
      el.scrollLeft += e.deltaY;
      e.preventDefault();
    }
  }, { passive: false });
});

$("discoverFeedRefresh")?.addEventListener("click", () => {
  const plat = state.discover.platform;
  if (plat === "xhs") loadXhsHomefeed(true);
  else if (plat === "weibo") loadWeiboDiscoverFeed(true);
  else if (plat === "instagram") loadIgDiscoverFeed(true);
  else if (plat === "x") loadXDiscoverFeed(true);
  else if (plat === "douyin") loadDouyinBeautyFeed(true);
});

function showDiscoverFollowHint(msg, isError, needCookie) {
  const el = $("discoverFollowHint");
  el.hidden = !msg;
  el.textContent = msg || "";
  el.className = isError ? "hint is-error" : "hint";
  if ($("discoverFollowCookieBtn")) $("discoverFollowCookieBtn").hidden = !needCookie;
}

function renderDiscoverFollowing() {
  const src = state.discover.followSource;
  const bucket = state.discover.follow[src];
  const grid = $("discoverFollowGrid");
  const q = (state.discover.followSearch || "").trim().toLowerCase();
  const rows = (bucket.items || [])
    .map((it, idx) => ({ it, idx }))
    .filter(({ it }) => {
      if (!q) return true;
      return `${it.nickname || ""} ${it.desc || ""}`.toLowerCase().includes(q);
    });
  if (!rows.length) {
    grid.innerHTML = "";
    return;
  }
  grid.innerHTML = rows.map(({ it, idx }) => {
    const metaParts = [];
    if (it.fans > 0) metaParts.push(`粉丝 ${fmtCount(it.fans)}`);
    if (it.aweme_count > 0) metaParts.push(`作品 ${fmtCount(it.aweme_count)}`);
    if (!metaParts.length) metaParts.push(`${DISCOVER_PLATFORMS[src]?.label || "平台"}博主`);
    return `
      <article class="discover-follow-card">
        <div class="discover-follow-head">
          ${it.avatar
            ? `<img class="discover-follow-avatar" src="${escapeHtml(proxyImg(it.avatar))}" loading="lazy" alt="">`
            : `<div class="discover-follow-avatar is-empty">${escapeHtml((it.nickname || "?").slice(0, 1))}</div>`}
          <div class="discover-follow-id">
            <h3 class="discover-follow-name">${escapeHtml(it.nickname || "未命名博主")}</h3>
            <div class="discover-follow-meta">${escapeHtml(metaParts.join(" · "))}</div>
          </div>
        </div>
        <p class="discover-follow-desc">${escapeHtml(it.desc || "暂无简介")}</p>
        <div class="discover-actions">
          <button class="mini" data-dfollow-user="${idx}" type="button">看Ta主页</button>
          <button class="mini" data-dfollow-parse="${idx}" type="button">整页解析</button>
        </div>
      </article>
    `;
  }).join("");
}

async function loadDiscoverFollowing(reset) {
  const src = state.discover.followSource;
  const bucket = state.discover.follow[src];
  if (bucket.loading) return;
  bucket.loading = true;
  if (reset) {
    bucket.items = [];
    bucket.cursor = "";
    bucket.offset = 0;
    bucket.page = 1;
    bucket.hasMore = false;
    renderDiscoverFollowing();
  }
  const srcName = DISCOVER_PLATFORMS[src]?.label || "平台";
  showDiscoverFollowHint(`正在加载${srcName}关注的博主…`, false, false);
  $("discoverFollowRefresh").disabled = true;
  $("discoverFollowMore").hidden = true;
  try {
    let url = "";
    if (src === "xhs") {
      url = `/api/discover/xhs/following?cursor=${encodeURIComponent(bucket.cursor)}`;
    } else if (src === "weibo") {
      url = `/api/discover/weibo/following?page=${encodeURIComponent(String(bucket.page || 1))}`;
    } else if (src === "instagram") {
      url = `/api/discover/ig/following?cursor=${encodeURIComponent(bucket.cursor)}`;
    } else if (src === "x") {
      url = `/api/discover/x/following?cursor=${encodeURIComponent(bucket.cursor)}`;
    } else {
      url = `/api/discover/douyin/following?offset=${encodeURIComponent(String(bucket.offset))}`;
    }
    const r = await api(url);
    if (!r.ok) {
      showDiscoverFollowHint(r.message || "获取关注列表失败", true, Boolean(r.need_cookie));
      return;
    }
    bucket.loaded = true;
    const incoming = r.items || [];
    const seen = new Set(bucket.items.map((x) => x.id));
    for (const it of incoming) {
      if (it.id && !seen.has(it.id)) {
        seen.add(it.id);
        bucket.items.push(it);
      }
    }
    if (src === "xhs" || src === "instagram" || src === "x") bucket.cursor = r.cursor || "";
    else if (src === "weibo") bucket.page = Number(r.page || bucket.page || 1) + 1;
    else bucket.offset = Number(r.offset || bucket.items.length);
    bucket.hasMore = Boolean(r.has_more);
    showDiscoverFollowHint(
      bucket.items.length ? "" : `当前${srcName}账号暂无关注博主`,
      false,
      false,
    );
    renderDiscoverFollowing();
    $("discoverFollowMore").hidden = !bucket.hasMore;
  } catch (e) {
    showDiscoverFollowHint("加载失败：" + e.message, true, false);
  } finally {
    bucket.loading = false;
    $("discoverFollowRefresh").disabled = false;
  }
}

$("discoverFollowRefresh").addEventListener("click", () => loadDiscoverFollowing(true));
$("discoverFollowMore").addEventListener("click", () => loadDiscoverFollowing(false));
$("discoverFollowSearch").addEventListener("input", () => {
  state.discover.followSearch = $("discoverFollowSearch").value;
  renderDiscoverFollowing();
});

$("discoverFollowGrid").addEventListener("click", (e) => {
  const uBtn = e.target.closest("[data-dfollow-user]");
  if (uBtn) {
    const bucket = state.discover.follow[state.discover.followSource];
    const it = bucket.items[Number(uBtn.dataset.dfollowUser)];
    if (it && it.id) {
      openDiscoverUser(it.platform, it.id, it.nickname, it.avatar, it.user_url, it.followed);
    }
    return;
  }
  const pBtn = e.target.closest("[data-dfollow-parse]");
  if (pBtn) {
    const bucket = state.discover.follow[state.discover.followSource];
    const it = bucket.items[Number(pBtn.dataset.dfollowParse)];
    if (it && it.user_url) {
      jumpToParse(it.user_url, "user");
    }
  }
});

async function toggleDiscoverUserFollow(platform, id, btn, itemObj) {
  if (!platform || !id || (platform !== "xhs" && platform !== "weibo" && platform !== "instagram" && platform !== "x")) {
    showToast("该平台暂不支持网页端直接关注");
    return;
  }
  const currentlyFollowed = Boolean(itemObj ? itemObj.followed : btn?.dataset.followed === "1");
  const nextFollow = !currentlyFollowed;
  if (btn) btn.disabled = true;
  try {
    const r = await api("/api/discover/user/follow", {
      method: "POST",
      body: JSON.stringify({ platform, id, follow: nextFollow }),
    });
    if (!r.ok) {
      showToast(r.message || "操作失败");
      return;
    }
    const followed = Boolean(r.followed);
    if (itemObj) itemObj.followed = followed;
    if (btn) {
      btn.dataset.followed = followed ? "1" : "0";
      btn.textContent = followed ? "已关注" : "关注";
      btn.classList.toggle("is-on", followed);
    }
    showToast(followed ? "已关注" : "已取消关注");
  } catch (e) {
    showToast("操作失败：" + e.message);
  } finally {
    if (btn) btn.disabled = false;
  }
}

function showDiscoverSearchHint(msg, isError, needCookie) {
  const el = $("discoverSearchHint");
  if (!el) return;
  el.hidden = !msg;
  el.textContent = msg || "";
  el.className = isError ? "hint is-error" : "hint";
  if ($("discoverSearchCookieBtn")) $("discoverSearchCookieBtn").hidden = !needCookie;
}

function renderDiscoverSearchUsers() {
  const s = state.discover.search;
  const grid = $("discoverSearchGrid");
  if (!grid) return;
  if (!s.items.length) {
    grid.innerHTML = "";
    return;
  }
  grid.innerHTML = s.items.map((it, idx) => {
    const platLabel = platformLabel(it.platform) || DISCOVER_PLATFORMS[it.platform]?.label || "平台";
    const metaParts = [];
    const fansStr = formatLikes(it.fans);
    if (fansStr && fansStr !== "0") metaParts.push(`粉丝 ${fansStr}`);
    if (!metaParts.length) metaParts.push(`${platLabel}博主`);
    const canFollow = it.platform === "xhs" || it.platform === "weibo" || it.platform === "instagram" || it.platform === "x";
    return `
      <article class="discover-follow-card">
        <div class="discover-follow-head">
          ${it.avatar
            ? `<img class="discover-follow-avatar" src="${escapeHtml(proxyImg(it.avatar))}" loading="lazy" alt="">`
            : `<div class="discover-follow-avatar is-empty">${escapeHtml((it.nickname || "?").slice(0, 1))}</div>`}
          <div class="discover-follow-id">
            <div class="discover-search-name-row">
              <h3 class="discover-follow-name">${escapeHtml(it.nickname || "未命名博主")}</h3>
              <span class="plat-badge is-${escapeHtml(it.platform || "xhs")}">${escapeHtml(platLabel)}</span>
            </div>
            <div class="discover-follow-meta">${escapeHtml(metaParts.join(" · "))}</div>
          </div>
        </div>
        <p class="discover-follow-desc">${escapeHtml(it.desc || "暂无简介")}</p>
        <div class="discover-actions">
          <button class="mini" data-dsearch-user="${idx}" type="button">看Ta主页</button>
          ${canFollow
            ? `<button class="mini ${it.followed ? "is-on" : ""}" data-dsearch-follow="${idx}" data-followed="${it.followed ? "1" : "0"}" type="button">${it.followed ? "已关注" : "关注"}</button>`
            : ""}
          <button class="mini" data-dsearch-parse="${idx}" type="button">整页解析</button>
        </div>
      </article>
    `;
  }).join("");
}

function syncDiscoverSearchPlatTabs() {
  const s = state.discover.search;
  const cur = s.platform || "all";
  const all = s.allItems || [];
  const counts = { all: all.length, xhs: 0, weibo: 0, instagram: 0, x: 0, douyin: 0 };
  for (const it of all) {
    if (it.platform) counts[it.platform] = (counts[it.platform] || 0) + 1;
  }
  const baseNames = { all: "全部", xhs: "小红书", weibo: "微博", instagram: "Instagram", x: "X", douyin: "抖音" };
  document.querySelectorAll("#discoverSearchPlatTabs .tab").forEach((b) => {
    const sp = b.dataset.splat;
    const on = sp === cur;
    b.classList.toggle("is-on", on);
    b.setAttribute("aria-selected", on ? "true" : "false");
    const dot = b.querySelector(".plat-dot");
    const dotHtml = dot ? dot.outerHTML : "";
    const n = counts[sp] || 0;
    const label = all.length && n > 0 ? `${baseNames[sp] || sp} ${n}` : (baseNames[sp] || sp);
    b.innerHTML = `${dotHtml}${escapeHtml(label)}`;
  });
}

function exitDiscoverSearch(clearInput) {
  state.discover.search.active = false;
  if (clearInput && $("discoverUserSearchInput")) {
    $("discoverUserSearchInput").value = "";
  }
  syncDiscoverUI();
  ensureDiscoverActiveLoaded();
}

async function runDiscoverUserSearch(reset, targetPlat) {
  const s = state.discover.search;
  if (s.loading) return;
  const kw = ($("discoverUserSearchInput")?.value || s.q || "").trim();
  if (!kw) {
    showToast("请输入要搜索的博主昵称或关键词");
    $("discoverUserSearchInput")?.focus();
    return;
  }
  closeDiscoverPopovers();
  discoverBrowse.stopAll = true;
  if ($("discoverUserPane")) $("discoverUserPane").hidden = true;
  if (reset) {
    s.platform = targetPlat || "all";
  }
  s.active = true;
  s.q = kw;
  s.loading = true;
  if (reset) {
    s.items = [];
    if (s.platform === "all") {
      s.allItems = [];
      s.platformStatus = {};
    }
    s.page = 1;
    s.hasMore = false;
    renderDiscoverSearchUsers();
  }
  if ($("discoverSearchSummary")) {
    $("discoverSearchSummary").textContent = `搜索「${kw}」`;
  }
  syncDiscoverSearchPlatTabs();
  syncDiscoverUI();
  const btn = $("discoverUserSearchBtn");
  if (btn) btn.disabled = true;
  if ($("discoverSearchMore")) $("discoverSearchMore").hidden = true;
  const scopeLabel = s.platform === "all" ? "全平台" : (DISCOVER_PLATFORMS[s.platform]?.label || "");
  showDiscoverSearchHint(`正在${scopeLabel}搜索「${kw}」…`, false, false);
  try {
    const r = await api(`/api/discover/users/search?platform=${encodeURIComponent(s.platform)}&q=${encodeURIComponent(kw)}&page=${encodeURIComponent(String(s.page))}`);
    if (!r.ok) {
      showDiscoverSearchHint(r.message || "搜索失败", true, Boolean(r.need_cookie));
      return;
    }
    const incoming = r.items || [];
    const seen = new Set(s.items.map((x) => `${x.platform}:${x.id}`));
    for (const it of incoming) {
      const k = `${it.platform}:${it.id}`;
      if (it.id && !seen.has(k)) {
        seen.add(k);
        s.items.push(it);
      }
    }
    if (s.platform === "all") {
      s.allItems = [...s.items];
      s.platformStatus = r.platform_status || {};
    }
    s.page += 1;
    s.hasMore = Boolean(r.has_more);
    syncDiscoverSearchPlatTabs();
    showDiscoverSearchHint(s.items.length ? "" : (r.message || `没有找到与「${kw}」相关的博主`), false, false);
    renderDiscoverSearchUsers();
    if ($("discoverSearchMore")) $("discoverSearchMore").hidden = !s.hasMore;
  } catch (e) {
    showDiscoverSearchHint("搜索失败：" + e.message, true, false);
  } finally {
    s.loading = false;
    if (btn) btn.disabled = false;
  }
}

document.querySelectorAll("#discoverSearchPlatTabs .tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    const s = state.discover.search;
    const splat = btn.dataset.splat;
    s.platform = splat;
    if (s.allItems && s.allItems.length && splat !== "douyin") {
      s.items = splat === "all" ? [...s.allItems] : s.allItems.filter((it) => it.platform === splat);
      s.hasMore = false;
      syncDiscoverSearchPlatTabs();
      renderDiscoverSearchUsers();
      if ($("discoverSearchMore")) $("discoverSearchMore").hidden = true;
      const st = s.platformStatus?.[splat];
      if (!s.items.length && st && !st.ok && st.message) {
        showDiscoverSearchHint(st.message, true, Boolean(st.need_cookie));
      } else {
        showDiscoverSearchHint(s.items.length ? "" : `当前平台未找到与「${s.q}」相关的博主`, false, false);
      }
      return;
    }
    syncDiscoverSearchPlatTabs();
    s.items = [];
    s.page = 1;
    s.hasMore = false;
    renderDiscoverSearchUsers();
    if ($("discoverSearchMore")) $("discoverSearchMore").hidden = true;
    if (($("discoverUserSearchInput")?.value || "").trim()) {
      runDiscoverUserSearch(true, splat);
    }
  });
});

$("discoverUserSearchBtn")?.addEventListener("click", () => runDiscoverUserSearch(true));
$("discoverUserSearchInput")?.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    runDiscoverUserSearch(true);
  } else if (e.key === "Escape") {
    if ($("discoverUserSearchInput").value || state.discover.search.active) {
      e.stopPropagation();
      exitDiscoverSearch(true);
    }
  }
});
$("discoverUserSearchInput")?.addEventListener("input", () => {
  const val = $("discoverUserSearchInput").value;
  if ($("discoverSearchClear")) {
    $("discoverSearchClear").hidden = !state.discover.search.active && !val.trim();
  }
  if (!val.trim() && state.discover.search.active) {
    exitDiscoverSearch(false);
  }
});
$("discoverSearchClear")?.addEventListener("click", () => {
  exitDiscoverSearch(true);
  $("discoverUserSearchInput")?.focus();
});
$("discoverSearchExit")?.addEventListener("click", () => exitDiscoverSearch(true));
$("discoverSearchMore")?.addEventListener("click", () => runDiscoverUserSearch(false));
$("discoverSearchCookieBtn")?.addEventListener("click", () => {
  openPlatformCookieSettings(state.discover.search.platform);
});

$("discoverSearchGrid")?.addEventListener("click", (e) => {
  const s = state.discover.search;
  const uBtn = e.target.closest("[data-dsearch-user]");
  if (uBtn) {
    const it = s.items[Number(uBtn.dataset.dsearchUser)];
    if (it && it.id) openDiscoverUser(it.platform, it.id, it.nickname, it.avatar, it.user_url, it.followed);
    return;
  }
  const fBtn = e.target.closest("[data-dsearch-follow]");
  if (fBtn) {
    const it = s.items[Number(fBtn.dataset.dsearchFollow)];
    if (it && it.id) toggleDiscoverUserFollow(it.platform, it.id, fBtn, it);
    return;
  }
  const pBtn = e.target.closest("[data-dsearch-parse]");
  if (pBtn) {
    const it = s.items[Number(pBtn.dataset.dsearchParse)];
    if (it && it.user_url) jumpToParse(it.user_url, "user");
  }
});

function bindDiscoverGridEvents(gridId, getItems, prefix, plat, renderFn) {
  $(gridId)?.addEventListener("click", (e) => {
    const items = getItems() || [];
    const hideBtn = e.target.closest(`[data-${prefix}-hide]`);
    if (hideBtn) {
      const it = items[Number(hideBtn.dataset[`${prefix}Hide`])];
      if (it && it.id) {
        state.discover.hiddenIds.add(it.id);
        localStorage.setItem("douk_xhs_hidden_ids", JSON.stringify(Array.from(state.discover.hiddenIds).slice(-300)));
        renderFn();
      }
      return;
    }
    const uBtn = e.target.closest(`[data-${prefix}-user]`);
    if (uBtn) {
      const it = items[Number(uBtn.dataset[`${prefix}User`])];
      if (it) {
        const uid = plat === "douyin"
          ? (it.sec_uid || it.user_id || "")
          : (it.user_id || (it.sec_uid ? it.sec_uid.replace(/^(ig_|x_|xhs_|wb_)/, "") : ""));
        if (uid) openDiscoverUser(plat, uid, it.nickname, it.avatar || "", it.user_url);
      }
      return;
    }
    const nBtn = e.target.closest(`[data-${prefix}-note]`);
    if (nBtn) {
      const it = items[Number(nBtn.dataset[`${prefix}Note`])];
      if (it) openDiscoverPreview(it);
    }
  });
}

document.querySelectorAll("#discoverIgCats .tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.discover.igCategory = btn.dataset.igcat || "explore";
    document.querySelectorAll("#discoverIgCats .tab").forEach((b) => b.classList.toggle("is-on", b === btn));
    loadIgDiscoverFeed(true);
  });
});
$("discoverIgMore")?.addEventListener("click", () => loadIgDiscoverFeed(false));
bindDiscoverGridEvents("discoverIgGrid", () => state.discover.igItems, "dig", "instagram", renderIgDiscover);

document.querySelectorAll("#discoverXCats .tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.discover.xCategory = btn.dataset.xcat || "for_you";
    document.querySelectorAll("#discoverXCats .tab").forEach((b) => b.classList.toggle("is-on", b === btn));
    loadXDiscoverFeed(true);
  });
});
$("discoverXMore")?.addEventListener("click", () => loadXDiscoverFeed(false));
bindDiscoverGridEvents("discoverXGrid", () => state.discover.xItems, "dx", "x", renderXDiscover);

document.querySelectorAll("#discoverWbCats .tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.discover.wbCategory = btn.dataset.wbcat || "beauty";
    document.querySelectorAll("#discoverWbCats .tab").forEach((b) => b.classList.toggle("is-on", b === btn));
    loadWeiboDiscoverFeed(true);
  });
});
$("discoverWbMore")?.addEventListener("click", () => loadWeiboDiscoverFeed(false));
bindDiscoverGridEvents("discoverWbGrid", () => state.discover.wbItems, "dwb", "weibo", renderWbDiscover);

document.querySelectorAll("#discoverXhsCats .tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.discover.category = btn.dataset.cat;
    document.querySelectorAll("#discoverXhsCats .tab").forEach((b) => b.classList.toggle("is-on", b === btn));
    loadXhsHomefeed(true);
  });
});
$("discoverXhsMore").addEventListener("click", () => loadXhsHomefeed(false));
bindDiscoverGridEvents("discoverXhsGrid", () => state.discover.xhsItems, "dxhs", "xhs", renderXhsDiscover);

function syncDiscoverFilters(fromEl) {
  if (fromEl && fromEl.type === "checkbox") {
    state.discover.filterIrrelevant = fromEl.checked;
  } else if (fromEl) {
    state.discover.blockWords = fromEl.value;
    localStorage.setItem("douk_xhs_block_words", state.discover.blockWords);
  }
  if ($("discoverBeautyFilter")) $("discoverBeautyFilter").checked = state.discover.filterIrrelevant;
  if ($("discoverBlockInput") && $("discoverBlockInput") !== fromEl) {
    $("discoverBlockInput").value = state.discover.blockWords;
  }
  if ($("discoverFilterDot")) {
    $("discoverFilterDot").hidden = !(state.discover.filterIrrelevant || (state.discover.blockWords || "").trim());
  }
  renderXhsDiscover();
  renderIgDiscover();
  renderXDiscover();
}

syncDiscoverFilters(null);
$("discoverBeautyFilter")?.addEventListener("change", (e) => syncDiscoverFilters(e.target));
$("discoverBlockInput")?.addEventListener("input", (e) => syncDiscoverFilters(e.target));

$("discoverDyMore").addEventListener("click", () => loadDouyinBeautyFeed(false));
bindDiscoverGridEvents("discoverDyGrid", () => state.discover.dyItems, "ddy", "douyin", renderDyDiscover);


/* ---------------- 发现：博主主页浏览 & 作品预览 ---------------- */

const discoverBrowse = {
  platform: "xhs",
  id: "",
  nickname: "",
  avatar: "",
  userUrl: "",
  cursor: "",
  xsecToken: "",
  page: 1,
  hasMore: false,
  items: [],
  loading: false,
  loadingAll: false,
  stopAll: false,
  batchMode: false,
  batchDownloading: false,
  selected: new Set(),
  lastIdx: -1,
};

const discoverModal = {
  item: null,
  slides: [],
  index: 0,
  isVideo: false,
};

function syncDiscoverUserBatchUI() {
  const cnt = discoverBrowse.selected.size;
  const active = Boolean(discoverBrowse.batchMode || cnt > 0);
  const grid = $("discoverUserGrid");
  if (grid) {
    grid.classList.toggle("is-batch-mode", active);
    grid.querySelectorAll(".discover-card[data-du-idx]").forEach((card) => {
      const idx = Number(card.dataset.duIdx);
      const it = discoverBrowse.items[idx];
      card.classList.toggle("is-picked", Boolean(it && discoverBrowse.selected.has(it.id)));
    });
  }
  if ($("discoverUserBatch")) {
    $("discoverUserBatch").classList.toggle("is-on", discoverBrowse.batchMode);
    $("discoverUserBatch").textContent = discoverBrowse.batchMode ? "退出批量" : "批量选择";
  }
  if ($("discoverUserBatchBar")) {
    $("discoverUserBatchBar").hidden = !active;
  }
  if ($("discoverUserBatchCount")) {
    $("discoverUserBatchCount").textContent = `已选 ${cnt} 篇（支持 Ctrl / Shift 连选）`;
  }
  if ($("discoverUserDownloadSelected")) {
    $("discoverUserDownloadSelected").disabled = cnt === 0 || discoverBrowse.batchDownloading;
    $("discoverUserDownloadSelected").textContent = discoverBrowse.batchDownloading ? "正在下载…" : (cnt ? `下载选中 (${cnt})` : "下载选中");
  }
}

function renderDiscoverUserGrid() {
  const grid = $("discoverUserGrid");
  const items = discoverBrowse.items || [];
  if (!items.length) {
    grid.innerHTML = "";
    syncDiscoverUserBatchUI();
    return;
  }
  grid.innerHTML = items.map((it, idx) => {
    const isPartial = !it.exists && it.download_state === "partial";
    const isPicked = discoverBrowse.selected.has(it.id);
    const badgeHtml = it.exists
      ? '<span class="discover-exists-badge">已下载</span>'
      : (isPartial ? '<span class="discover-exists-badge is-partial">部分下载</span>' : "");
    const btnCls = it.exists ? " is-exists" : (isPartial ? " is-partial" : "");
    const btnText = it.exists ? "已下载" : (isPartial ? "部分下载" : "下载");
    return `
    <article class="discover-card${isPicked ? " is-picked" : ""}" data-du-idx="${idx}">
      <div class="discover-cover-wrap" data-du-open="${idx}">
        <img class="discover-cover" src="${escapeHtml(proxyImg(it.cover))}" loading="lazy" alt="">
        <span class="discover-select-check" aria-hidden="true"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8.5l3 3 6-6.5"/></svg></span>
        ${badgeHtml}
        <span class="discover-badge">${escapeHtml(it.type || "图文")}</span>
      </div>
      <div class="discover-body">
        <h3 class="discover-title" data-du-open="${idx}">${escapeHtml(it.title || it.desc || "无标题")}</h3>
        <div class="discover-actions">
          <button class="mini" data-du-open="${idx}" type="button">预览</button>
          <button class="mini${btnCls}" data-du-dl="${idx}" type="button">${btnText}</button>
        </div>
      </div>
    </article>
  `;
  }).join("");
  syncDiscoverUserBatchUI();
}

async function loadDiscoverUserPage(reset) {
  if (discoverBrowse.loading) return false;
  discoverBrowse.loading = true;
  if (reset) {
    discoverBrowse.cursor = "";
    discoverBrowse.page = 1;
    discoverBrowse.hasMore = false;
    discoverBrowse.items = [];
    renderDiscoverUserGrid();
    $("discoverUserHint").hidden = false;
    $("discoverUserHint").className = "hint";
    $("discoverUserHint").textContent = "正在加载博主主页作品…";
    if ($("discoverUserLoading")) $("discoverUserLoading").hidden = true;
  } else {
    if (discoverBrowse.items.length) $("discoverUserHint").hidden = true;
    if ($("discoverUserLoading")) {
      $("discoverUserLoading").hidden = false;
      $("discoverUserLoadingText").textContent = discoverBrowse.loadingAll
        ? `正在加载全部作品（当前已加载 ${discoverBrowse.items.length} 篇）…`
        : "正在加载更多作品…";
    }
  }
  $("discoverUserMore").hidden = true;
  if ($("discoverUserLoadAll") && !discoverBrowse.loadingAll) $("discoverUserLoadAll").hidden = true;
  try {
    let r;
    if (discoverBrowse.platform === "xhs") {
      const qs = new URLSearchParams({
        user_id: discoverBrowse.id,
        cursor: discoverBrowse.cursor,
        xsec_token: discoverBrowse.xsecToken || "",
      });
      r = await api(`/api/discover/xhs/user?${qs.toString()}`);
    } else if (discoverBrowse.platform === "weibo") {
      const qs = new URLSearchParams({
        uid: discoverBrowse.id,
        page: String(discoverBrowse.page || 1),
        since_id: discoverBrowse.cursor || "",
      });
      r = await api(`/api/discover/weibo/user?${qs.toString()}`);
    } else if (discoverBrowse.platform === "instagram") {
      const qs = new URLSearchParams({
        username: discoverBrowse.id,
        cursor: discoverBrowse.cursor || "",
      });
      r = await api(`/api/discover/ig/user?${qs.toString()}`);
    } else if (discoverBrowse.platform === "x") {
      const qs = new URLSearchParams({
        username: discoverBrowse.id,
        cursor: discoverBrowse.cursor || "",
      });
      r = await api(`/api/discover/x/user?${qs.toString()}`);
    } else {
      const qs = new URLSearchParams({
        sec_uid: discoverBrowse.id,
        cursor: discoverBrowse.cursor || "0",
      });
      r = await api(`/api/discover/douyin/user?${qs.toString()}`);
    }
    if (!r.ok) {
      $("discoverUserHint").hidden = false;
      $("discoverUserHint").className = "hint is-error";
      $("discoverUserHint").textContent = r.message || "加载博主主页失败";
      discoverBrowse.hasMore = false;
      return false;
    }
    if (r.nickname) {
      discoverBrowse.nickname = r.nickname;
      $("discoverUserName").textContent = r.nickname;
    }
    if (r.avatar) {
      discoverBrowse.avatar = r.avatar;
      $("discoverUserAvatar").src = proxyImg(r.avatar);
      $("discoverUserAvatar").hidden = false;
    }
    if (typeof r.followed === "boolean") {
      discoverBrowse.followed = r.followed;
      const fBtn = $("discoverUserFollow");
      if (fBtn) {
        fBtn.dataset.followed = r.followed ? "1" : "0";
        fBtn.textContent = r.followed ? "已关注" : "关注";
        fBtn.classList.toggle("is-on", r.followed);
      }
    }
    const incoming = r.items || [];
    const seen = new Set(discoverBrowse.items.map((x) => x.id));
    let added = 0;
    for (const it of incoming) {
      if (it.id && !seen.has(it.id)) {
        seen.add(it.id);
        discoverBrowse.items.push(it);
        added += 1;
      }
    }
    const nextCursor = r.cursor || "";
    const cursorMoved = Boolean(nextCursor && nextCursor !== discoverBrowse.cursor);
    discoverBrowse.cursor = nextCursor;
    if (r.page) discoverBrowse.page = Number(r.page);
    discoverBrowse.hasMore = Boolean(r.has_more && (added > 0 || cursorMoved));

    const existsCount = discoverBrowse.items.filter((x) => x.exists).length;
    const partialCount = discoverBrowse.items.filter((x) => !x.exists && x.download_state === "partial").length;
    const statusParts = [];
    if (existsCount) statusParts.push(`已下载 ${existsCount} 篇`);
    if (partialCount) statusParts.push(`部分下载 ${partialCount} 篇`);
    $("discoverUserMeta").textContent = `已加载 ${discoverBrowse.items.length} 篇作品${statusParts.length ? `（本地${statusParts.join("，")}）` : ""}${discoverBrowse.hasMore ? "（还有更多可加载）" : "（已全部加载）"}`;
    $("discoverUserHint").hidden = discoverBrowse.items.length > 0;
    if (!discoverBrowse.items.length) {
      $("discoverUserHint").textContent = r.message || "暂无可显示的作品";
    }
    renderDiscoverUserGrid();
    $("discoverUserMore").hidden = !discoverBrowse.hasMore;
    if ($("discoverUserLoadAll")) $("discoverUserLoadAll").hidden = !discoverBrowse.hasMore && !discoverBrowse.loadingAll;
    return true;
  } catch (e) {
    $("discoverUserHint").hidden = false;
    $("discoverUserHint").className = "hint is-error";
    $("discoverUserHint").textContent = "加载失败：" + e.message;
    discoverBrowse.hasMore = false;
    return false;
  } finally {
    discoverBrowse.loading = false;
    if ($("discoverUserLoading") && !discoverBrowse.loadingAll) {
      $("discoverUserLoading").hidden = true;
    }
  }
}

async function loadAllDiscoverUserPages() {
  if (discoverBrowse.loadingAll) {
    discoverBrowse.stopAll = true;
    return;
  }
  const btn = $("discoverUserLoadAll");
  discoverBrowse.loadingAll = true;
  discoverBrowse.stopAll = false;
  if (btn) {
    btn.hidden = false;
    btn.textContent = "停止加载";
  }
  try {
    for (let step = 0; step < 40; step++) {
      if (discoverBrowse.stopAll || !discoverBrowse.hasMore || $("discoverUserPane").hidden) break;
      const ok = await loadDiscoverUserPage(false);
      if (!ok || !discoverBrowse.hasMore || discoverBrowse.stopAll) break;
      await sleep(250);
    }
  } finally {
    discoverBrowse.loadingAll = false;
    discoverBrowse.stopAll = false;
    if ($("discoverUserLoading")) $("discoverUserLoading").hidden = true;
    if (btn) {
      btn.textContent = "加载全部";
      btn.hidden = !discoverBrowse.hasMore;
    }
    $("discoverUserMore").hidden = !discoverBrowse.hasMore;
  }
}

function openDiscoverUser(platform, id, nickname, avatar, userUrl, followed) {
  discoverBrowse.stopAll = true;
  discoverBrowse.batchMode = false;
  discoverBrowse.batchDownloading = false;
  discoverBrowse.selected.clear();
  discoverBrowse.lastIdx = -1;
  discoverBrowse.platform = platform;
  discoverBrowse.id = id;
  discoverBrowse.nickname = nickname || "博主主页";
  discoverBrowse.avatar = avatar || "";
  discoverBrowse.followed = Boolean(followed);
  discoverBrowse.userUrl = userUrl || (
    platform === "xhs"
      ? `https://www.xiaohongshu.com/user/profile/${id}`
      : (platform === "weibo"
        ? `https://weibo.com/u/${id}`
        : (platform === "instagram"
          ? `https://www.instagram.com/${id}/`
          : (platform === "x" ? `https://x.com/${id}` : `https://www.douyin.com/user/${id}`)))
  );
  discoverBrowse.xsecToken = "";
  if (platform === "xhs" && discoverBrowse.userUrl) {
    try {
      discoverBrowse.xsecToken = new URL(discoverBrowse.userUrl).searchParams.get("xsec_token") || "";
    } catch (e) { /* ignore */ }
  }
  closeDiscoverPopovers();
  $("discoverUserPane").hidden = false;
  syncDiscoverUI();
  syncDiscoverUserBatchUI();
  $("discoverUserName").textContent = discoverBrowse.nickname;
  $("discoverUserMeta").textContent = "";
  if ($("discoverUserFollow")) {
    const canFollow = platform === "xhs" || platform === "weibo" || platform === "instagram" || platform === "x";
    $("discoverUserFollow").hidden = !canFollow;
    $("discoverUserFollow").dataset.followed = discoverBrowse.followed ? "1" : "0";
    $("discoverUserFollow").textContent = discoverBrowse.followed ? "已关注" : "关注";
    $("discoverUserFollow").classList.toggle("is-on", discoverBrowse.followed);
  }
  if (discoverBrowse.avatar) {
    $("discoverUserAvatar").src = proxyImg(discoverBrowse.avatar);
    $("discoverUserAvatar").hidden = false;
  } else {
    $("discoverUserAvatar").hidden = true;
  }
  loadDiscoverUserPage(true);
}

$("discoverUserBack").addEventListener("click", () => {
  discoverBrowse.stopAll = true;
  $("discoverUserPane").hidden = true;
  syncDiscoverUI();
});

$("discoverUserMore").addEventListener("click", () => loadDiscoverUserPage(false));
$("discoverUserLoadAll")?.addEventListener("click", loadAllDiscoverUserPages);
$("discoverUserFollow")?.addEventListener("click", () => {
  toggleDiscoverUserFollow(discoverBrowse.platform, discoverBrowse.id, $("discoverUserFollow"), discoverBrowse);
});
$("discoverUserBatch")?.addEventListener("click", () => {
  discoverBrowse.batchMode = !discoverBrowse.batchMode;
  if (!discoverBrowse.batchMode) {
    discoverBrowse.selected.clear();
    discoverBrowse.lastIdx = -1;
  }
  syncDiscoverUserBatchUI();
});
$("discoverUserParseAll")?.addEventListener("click", () => {
  if (discoverBrowse.userUrl) jumpToParse(discoverBrowse.userUrl, "user");
});
$("discoverUserSelectAll")?.addEventListener("click", () => {
  for (const it of discoverBrowse.items) {
    if (it && it.id) discoverBrowse.selected.add(it.id);
  }
  syncDiscoverUserBatchUI();
});
$("discoverUserSelectMissing")?.addEventListener("click", () => {
  discoverBrowse.selected.clear();
  for (const it of discoverBrowse.items) {
    if (it && it.id && !it.exists) discoverBrowse.selected.add(it.id);
  }
  syncDiscoverUserBatchUI();
});
$("discoverUserSelectClear")?.addEventListener("click", () => {
  discoverBrowse.selected.clear();
  discoverBrowse.lastIdx = -1;
  syncDiscoverUserBatchUI();
});
$("discoverUserDownloadSelected")?.addEventListener("click", () => {
  downloadSelectedFromDiscover();
});

window.addEventListener("scroll", () => {
  const pane = $("discoverUserPane");
  if (!pane || pane.hidden || state.view !== "discover") return;
  if (!discoverBrowse.hasMore || discoverBrowse.loading || discoverBrowse.loadingAll) return;
  const remain = document.documentElement.scrollHeight - (window.scrollY + window.innerHeight);
  if (remain < 350) loadDiscoverUserPage(false);
});

function renderPreviewSlide() {
  const img = $("dpImg");
  const vid = $("dpVideo");
  const prev = $("dpPrev");
  const next = $("dpNext");
  const counter = $("dpCounter");
  const slides = discoverModal.slides || [];
  if (!slides.length) {
    img.hidden = true;
    vid.hidden = true;
    prev.hidden = true;
    next.hidden = true;
    counter.hidden = true;
    return;
  }
  const cur = slides[discoverModal.index] || "";
  if (discoverModal.isVideo) {
    img.hidden = true;
    vid.hidden = false;
    vid.src = `/api/proxy/media?url=${encodeURIComponent(cur)}`;
    vid.load();
    prev.hidden = true;
    next.hidden = true;
    counter.hidden = true;
  } else {
    vid.pause();
    vid.hidden = true;
    img.hidden = false;
    const nextSrc = proxyImg(cur);
    if (img.getAttribute("src") !== nextSrc) {
      img.src = nextSrc;
    }
    const multi = slides.length > 1;
    prev.hidden = !multi;
    next.hidden = !multi;
    counter.hidden = !multi;
    counter.textContent = `${discoverModal.index + 1} / ${slides.length}`;
  }
}

function isVideoMediaUrl(u) {
  return /\.(mp4|mov)(\?|$)/i.test(u)
    || /sns-video|douyinvod\.com|weibocdn\.com|video\.weibo\.com|video\.twimg\.com|livephoto=|livephoto\.us\.sinaimg\.cn|mime_type=video_mp4|\/video\/tos\//i.test(u);
}

async function openDiscoverPreview(rawItem) {
  const dlg = $("discoverPreview");
  discoverModal.item = null;
  discoverModal.slides = rawItem.cover ? [rawItem.cover] : [];
  discoverModal.index = 0;
  discoverModal.isVideo = false;
  $("dpTitle").textContent = rawItem.title || rawItem.desc || "正在加载详情…";
  $("dpNick").textContent = rawItem.nickname || "";
  $("dpMeta").textContent = "正在加载高清图文…";
  if (rawItem.avatar) {
    $("dpAvatar").src = proxyImg(rawItem.avatar);
    $("dpAvatar").hidden = false;
  } else {
    $("dpAvatar").hidden = true;
  }
  $("dpDownload").disabled = true;
  $("dpViewUser").hidden = !(rawItem.user_id || rawItem.sec_uid);
  renderPreviewSlide();
  if (!dlg.open) dlg.showModal();

  try {
    let fullItem = rawItem;
    if ((rawItem.platform === "xhs" || (!rawItem.platform && !rawItem.downloads)) && rawItem.id) {
      const qs = new URLSearchParams({
        id: rawItem.id,
        xsec_token: rawItem.xsec_token || "",
        xsec_source: "pc_feed",
      });
      const r = await api(`/api/discover/xhs/note?${qs.toString()}`);
      if (!r.ok || !r.item) {
        $("dpMeta").textContent = r.message || "获取详情失败";
        return;
      }
      fullItem = {
        ...r.item,
        avatar: rawItem.avatar || "",
        user_url: rawItem.user_url || `https://www.xiaohongshu.com/user/profile/${r.item.uid}`,
      };
    }
    discoverModal.item = fullItem;
    const urls = fullItem.downloads || [];
    const imgs = urls.filter((u) => !isVideoMediaUrl(u));
    const vids = urls.filter((u) => isVideoMediaUrl(u));
    if (fullItem.type === "视频" && vids.length) {
      discoverModal.isVideo = true;
      discoverModal.slides = [vids[0]];
    } else if (imgs.length) {
      discoverModal.isVideo = false;
      discoverModal.slides = imgs;
    } else if (vids.length) {
      discoverModal.isVideo = true;
      discoverModal.slides = [vids[0]];
    } else if (rawItem.cover) {
      discoverModal.isVideo = false;
      discoverModal.slides = [rawItem.cover];
    }
    discoverModal.index = 0;
    $("dpTitle").textContent = fullItem.desc || rawItem.title || "无标题";
    $("dpNick").textContent = fullItem.nickname || rawItem.nickname || "";
    $("dpMeta").textContent = [fullItem.type, fullItem.create_time, `${urls.length} 个文件`].filter(Boolean).join(" · ");
    $("dpDownload").disabled = !urls.length;
    renderPreviewSlide();
  } catch (e) {
    $("dpMeta").textContent = "加载失败：" + e.message;
  }
}

async function downloadSingleFromDiscover(item) {
  if (!item || !(item.downloads || []).length) {
    showToast("没有可下载的文件");
    return;
  }
  showToast("正在下载，请稍候…");
  try {
    const r = await api("/api/download", { items: [item], tab: "post" });
    if (!r.ok || !r.job) {
      showToast(r.message || "启动下载失败");
      return;
    }
    state.gallery.dirty = true;
    for (let i = 0; i < 120; i++) {
      await new Promise((res) => setTimeout(res, 500));
      const jr = await api(`/api/job?id=${encodeURIComponent(r.job)}`);
      const job = jr && jr.job;
      if (!job) break;
      if (!job.running) {
        const itState = (job.items || {})[item.id] || {};
        if (itState.status === "done") {
          item.exists = true;
          item.download_state = "all";
          renderDiscoverUserGrid();
          showToast("下载完成，已收录到画廊");
        } else if (itState.status === "skip") {
          item.exists = true;
          item.download_state = "all";
          renderDiscoverUserGrid();
          showToast("本地已存在该作品");
        } else if (itState.status === "error") {
          showToast("下载失败：" + (itState.message || "未知错误"));
        } else {
          showToast("下载已结束");
        }
        return;
      }
    }
    showToast("仍在后台下载中，稍后可在画廊查看");
  } catch (e) {
    showToast("下载失败：" + e.message);
  }
}

$("toggleLinkParse").addEventListener("click", () => {
  const panel = $("viewDownload");
  panel.hidden = !panel.hidden;
  if (!panel.hidden) {
    $("link").focus();
  }
});

$("closeLinkParse").addEventListener("click", () => {
  $("viewDownload").hidden = true;
});

$("dpPrev").addEventListener("click", () => {
  const n = discoverModal.slides.length;
  if (!n) return;
  discoverModal.index = (discoverModal.index - 1 + n) % n;
  renderPreviewSlide();
});

$("dpNext").addEventListener("click", () => {
  const n = discoverModal.slides.length;
  if (!n) return;
  discoverModal.index = (discoverModal.index + 1) % n;
  renderPreviewSlide();
});

$("dpClose").addEventListener("click", () => {
  $("dpVideo").pause();
  $("discoverPreview").close();
});

$("discoverPreview").addEventListener("click", (e) => {
  if (e.target === $("discoverPreview")) {
    $("dpVideo").pause();
    $("discoverPreview").close();
  }
});

$("dpViewUser").addEventListener("click", () => {
  const it = discoverModal.item;
  $("dpVideo").pause();
  $("discoverPreview").close();
  if (!it) return;
  if (it.platform === "xhs" && (it.uid || it.user_id)) {
    openDiscoverUser("xhs", it.uid || it.user_id, it.nickname, it.avatar, it.user_url);
  } else if (it.platform === "weibo" && (it.user_id || it.uid)) {
    openDiscoverUser("weibo", it.user_id || it.uid, it.nickname, it.avatar, it.user_url);
  } else if (it.platform === "instagram" && (it.user_id || it.sec_uid)) {
    openDiscoverUser("instagram", it.user_id || it.sec_uid.replace(/^ig_/, ""), it.nickname, it.avatar, it.user_url);
  } else if (it.platform === "x" && (it.user_id || it.sec_uid)) {
    openDiscoverUser("x", it.user_id || it.sec_uid.replace(/^x_/, ""), it.nickname, it.avatar, it.user_url);
  } else if (it.sec_uid) {
    openDiscoverUser("douyin", it.sec_uid, it.nickname, it.avatar, "");
  }
});

$("dpDownload").addEventListener("click", () => {
  if (discoverModal.item) downloadSingleFromDiscover(discoverModal.item);
});

async function downloadSelectedFromDiscover() {
  if (discoverBrowse.batchDownloading) return;
  const picked = discoverBrowse.items.filter((it) => it && it.id && discoverBrowse.selected.has(it.id));
  if (!picked.length) {
    showToast("请先勾选要下载的作品");
    return;
  }
  discoverBrowse.batchDownloading = true;
  syncDiscoverUserBatchUI();
  try {
    const readyItems = [];
    const needDetail = [];
    for (const it of picked) {
      if (it.downloads && it.downloads.length) {
        readyItems.push(it);
      } else {
        needDetail.push(it);
      }
    }
    if (needDetail.length) {
      showToast(`正在获取 ${needDetail.length} 篇作品详情…`);
      const concurrency = 3;
      for (let i = 0; i < needDetail.length; i += concurrency) {
        const chunk = needDetail.slice(i, i + concurrency);
        const resList = await Promise.all(chunk.map(async (it) => {
          try {
            const qs = new URLSearchParams({ id: it.id, xsec_token: it.xsec_token || "", xsec_source: "pc_user" });
            const r = await api(`/api/discover/xhs/note?${qs.toString()}`);
            return r && r.ok && r.item ? r.item : null;
          } catch (e) {
            return null;
          }
        }));
        for (const full of resList) {
          if (full && full.downloads && full.downloads.length) readyItems.push(full);
        }
      }
    }
    if (!readyItems.length) {
      showToast("所选作品暂无可下载的媒体文件");
      return;
    }
    showToast(`开始下载已选的 ${readyItems.length} 篇作品…`);
    const r = await api("/api/download", { items: readyItems, tab: "post" });
    if (!r.ok || !r.job) {
      showToast(r.message || "启动下载失败");
      return;
    }
    state.gallery.dirty = true;
    const byId = new Map(discoverBrowse.items.map((x) => [x.id, x]));
    for (let i = 0; i < 240; i++) {
      await sleep(500);
      const jr = await api(`/api/job?id=${encodeURIComponent(r.job)}`);
      const job = jr && jr.job;
      if (!job) break;
      if (!job.running) {
        let okCnt = 0;
        let skipCnt = 0;
        let errCnt = 0;
        for (const [id, st] of Object.entries(job.items || {})) {
          const target = byId.get(id);
          if (st.status === "done" || st.status === "skip") {
            if (target) {
              target.exists = true;
              target.download_state = "all";
            }
            if (st.status === "done") okCnt += 1;
            else skipCnt += 1;
          } else if (st.status === "error") {
            errCnt += 1;
          }
        }
        discoverBrowse.selected.clear();
        discoverBrowse.lastIdx = -1;
        renderDiscoverUserGrid();
        const parts = [];
        if (okCnt) parts.push(`新下载 ${okCnt} 篇`);
        if (skipCnt) parts.push(`已存在 ${skipCnt} 篇`);
        if (errCnt) parts.push(`失败 ${errCnt} 篇`);
        showToast(parts.length ? `批量完成：${parts.join("，")}` : "批量下载已结束");
        return;
      }
    }
    showToast("仍在后台下载中，稍后可在画廊查看");
  } catch (e) {
    showToast("批量下载失败：" + e.message);
  } finally {
    discoverBrowse.batchDownloading = false;
    syncDiscoverUserBatchUI();
  }
}

$("discoverUserGrid").addEventListener("click", async (e) => {
  const dlBtn = e.target.closest("[data-du-dl]");
  if (dlBtn) {
    const it = discoverBrowse.items[Number(dlBtn.dataset.duDl)];
    if (!it) return;
    if (it.downloads && it.downloads.length) {
      downloadSingleFromDiscover(it);
    } else if (it.id) {
      dlBtn.disabled = true;
      try {
        const qs = new URLSearchParams({ id: it.id, xsec_token: it.xsec_token || "", xsec_source: "pc_user" });
        const r = await api(`/api/discover/xhs/note?${qs.toString()}`);
        if (r.ok && r.item) downloadSingleFromDiscover(r.item);
        else showToast(r.message || "获取作品详情失败");
      } finally {
        dlBtn.disabled = false;
      }
    }
    return;
  }

  const card = e.target.closest(".discover-card[data-du-idx]");
  if (!card) return;
  const idx = Number(card.dataset.duIdx);
  const it = discoverBrowse.items[idx];
  if (!it) return;

  const isMod = e.ctrlKey || e.metaKey || e.shiftKey;
  if (isMod || discoverBrowse.batchMode) {
    e.preventDefault();
    if (e.shiftKey) {
      window.getSelection()?.removeAllRanges();
      discoverBrowse.batchMode = true;
      const start = discoverBrowse.lastIdx >= 0 ? Math.min(discoverBrowse.lastIdx, idx) : idx;
      const end = discoverBrowse.lastIdx >= 0 ? Math.max(discoverBrowse.lastIdx, idx) : idx;
      for (let i = start; i <= end; i++) {
        const item = discoverBrowse.items[i];
        if (item && item.id) discoverBrowse.selected.add(item.id);
      }
    } else {
      if (e.ctrlKey || e.metaKey) discoverBrowse.batchMode = true;
      if (it.id) {
        if (discoverBrowse.selected.has(it.id)) discoverBrowse.selected.delete(it.id);
        else discoverBrowse.selected.add(it.id);
      }
    }
    discoverBrowse.lastIdx = idx;
    syncDiscoverUserBatchUI();
    return;
  }

  const openEl = e.target.closest("[data-du-open]");
  if (openEl) {
    discoverBrowse.lastIdx = idx;
    openDiscoverPreview(it);
  }
});

/* ---------------- ComfyUI 画廊批量处理联动 ---------------- */

const COMFY_IMG_RE = /\.(png|jpe?g|webp|bmp|gif|heic|heif|avif|tiff?|ico)$/i;

function extractPostImages(post) {
  const out = [];
  const seen = new Set();
  for (const list of [post.files || [], post.frames || []]) {
    for (const f of list) {
      if (!f || !f.path || seen.has(f.path)) continue;
      if (f.kind !== "video" && COMFY_IMG_RE.test(f.name || f.path)) {
        seen.add(f.path);
        out.push(f);
      }
    }
  }
  return out;
}

function syncAllPickTiles() {
  document.querySelectorAll(".post").forEach((el) => {
    if (typeof el._syncPickUI === "function") el._syncPickUI();
  });
}

function syncComfyNavBadge(statusSnap) {
  const badge = $("navComfyCount");
  if (!badge) return;
  const snap = statusSnap || state.comfy.lastStatus;
  if (snap && snap.running) {
    badge.textContent = `${snap.done || 0}/${snap.total || 0}`;
    badge.hidden = false;
    return;
  }
  const cnt = state.comfy.files.size;
  if (cnt > 0) {
    badge.textContent = String(cnt);
    badge.hidden = false;
    return;
  }
  badge.hidden = true;
}

function updateComfyPickBar() {
  const cnt = state.comfy.files.size;
  const on = state.comfy.pickMode;
  document.body.classList.toggle("is-pick-active", on);
  $("galPickModeBtn").classList.toggle("is-comfy-picking", on);
  $("libPickModeBtn").classList.toggle("is-comfy-picking", on);
  $("galPickModeBtn").textContent = on ? "完成选图" : "批量选图";
  $("libPickModeBtn").textContent = on ? "完成选图" : "批量选图";
  $("comfyPickCount").textContent = `已选 ${cnt} 张图片`;
  $("comfyPickBar").hidden = state.view === "comfy" || (!on && cnt === 0);
  syncComfyNavBadge();
}

function toggleComfyPickMode(force) {
  state.comfy.pickMode = typeof force === "boolean" ? force : !state.comfy.pickMode;
  updateComfyPickBar();
  syncAllPickTiles();
}

function removeComfyPickedPaths(paths) {
  if (!Array.isArray(paths) || !paths.length) return;
  let changed = false;
  for (const p of paths) {
    if (state.comfy.files.delete(p)) changed = true;
  }
  if (changed) {
    updateComfyPickBar();
    syncAllPickTiles();
    renderComfyDialogThumbs();
  }
}

function syncViewerComfyBtn(f) {
  const btn = $("viewerAddComfy");
  if (!f || f.kind === "video" || !COMFY_IMG_RE.test(f.name || f.path)) {
    btn.hidden = true;
    return;
  }
  btn.hidden = false;
  const added = state.comfy.files.has(f.path);
  btn.textContent = added ? "已加入批处理" : "加入批处理";
  btn.classList.toggle("is-comfy-picking", added);
}

$("galPickModeBtn").addEventListener("click", () => toggleComfyPickMode());
$("libPickModeBtn").addEventListener("click", () => toggleComfyPickMode());

$("viewerAddComfy").addEventListener("click", () => {
  const f = state.viewer.files[state.viewer.index];
  if (!f) return;
  if (state.comfy.files.has(f.path)) {
    state.comfy.files.delete(f.path);
    showToast("已从批处理列表移除");
  } else {
    state.comfy.files.set(f.path, { path: f.path, name: f.name || f.path, mtime: f.mtime || f.size || "" });
    showToast("已加入批处理列表");
  }
  syncViewerThumbsPicked();
  updateComfyPickBar();
  syncAllPickTiles();
  if (state.view === "comfy") renderComfyDialogThumbs();
});

$("comfyPickClear").addEventListener("click", () => {
  state.comfy.files.clear();
  updateComfyPickBar();
  syncAllPickTiles();
  renderComfyDialogThumbs();
});

$("comfyPickExit").addEventListener("click", () => toggleComfyPickMode(false));

function comfyStepLetter(idx) {
  return idx < 26 ? String.fromCharCode(65 + idx) : String(idx + 1);
}

function updateComfyPlanSummary() {
  const cnt = state.comfy.files.size;
  const steps = state.comfy.steps.length;
  const summaryEl = $("comfyPlanSummary");
  if (summaryEl) {
    summaryEl.textContent = cnt > 0
      ? `${steps} 组提示词 · 共 ${cnt * steps} 次处理`
      : `${steps} 组提示词`;
  }
  const startBtn = $("comfyStartBtn");
  if (startBtn) {
    startBtn.textContent = (steps > 1 && cnt > 0)
      ? `开始批处理（${cnt} 张 × ${steps} 组）`
      : "开始批处理";
  }
}

function goGalleryToPickComfy() {
  state.comfy.pickMode = true;
  updateComfyPickBar();
  syncAllPickTiles();
  setView("gallery");
  showToast("请点击作品封面或大图里的「加入批处理」选图");
}

function renderComfyDialogThumbs() {
  const strip = $("comfyThumbStrip");
  if (!strip) return;
  strip.innerHTML = "";
  const items = Array.from(state.comfy.files.values());
  $("comfyDlgCount").textContent = `已选 ${items.length} 张图片`;
  if (!items.length) {
    const empty = mk("div", "comfy-thumb-empty");
    empty.append(mk("p", "", "暂未选择图片。可在画廊开启「批量选图」点击作品，或在大图预览点击「加入批处理」。"));
    const pickBtn = mk("button", "ghost mini-action", "去画廊选图");
    pickBtn.type = "button";
    pickBtn.addEventListener("click", goGalleryToPickComfy);
    empty.append(pickBtn);
    strip.append(empty);
    updateComfyPlanSummary();
    return;
  }
  for (const item of items) {
    const box = mk("div", "comfy-thumb-item");
    box.title = item.name;
    const img = document.createElement("img");
    img.src = thumbURL(item.path, 160, item.mtime || item.size || "");
    img.alt = item.name;
    const label = mk("span", "comfy-thumb-name", item.name);
    const rm = mk("button", "comfy-thumb-rm");
    rm.type = "button";
    rm.title = "移除这张";
    rm.setAttribute("aria-label", "移除这张");
    rm.innerHTML = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6"/></svg>';
    rm.addEventListener("click", () => {
      state.comfy.files.delete(item.path);
      renderComfyDialogThumbs();
      updateComfyPickBar();
      syncAllPickTiles();
    });
    box.append(img, label, rm);
    strip.append(box);
  }
  updateComfyPlanSummary();
}

function fillComfyPresetSelect(sel, selectedName = "") {
  sel.innerHTML = "";
  const opt0 = document.createElement("option");
  opt0.value = "";
  opt0.textContent = state.comfy.presets.length ? "选择提示词预设…" : "暂无预设（可点右侧存为预设）";
  sel.append(opt0);
  for (const p of state.comfy.presets) {
    const opt = document.createElement("option");
    opt.value = p.name;
    opt.textContent = p.name;
    sel.append(opt);
  }
  if (selectedName && state.comfy.presets.some((x) => x.name === selectedName)) {
    sel.value = selectedName;
  } else {
    sel.value = "";
  }
}

function syncAllComfyPresetSelects() {
  document.querySelectorAll("#comfyStepsList .comfy-step-card").forEach((card, idx) => {
    const sel = card.querySelector(".comfy-step-preset");
    const step = state.comfy.steps[idx];
    if (sel && step) fillComfyPresetSelect(sel, step.preset_name || "");
  });
}

function syncComfyStepsRunState(snap) {
  const r = snap || state.comfy.lastStatus || {};
  const running = !!r.running;
  const roundIdx = Number(r.round_index) || 0;
  const roundDone = Number(r.round_done) || 0;
  const totalFiles = Number(r.total_files) || state.comfy.files.size;
  const finished = !running && (Number(r.total) > 0) && (Number(r.done) === Number(r.total));

  document.querySelectorAll("#comfyStepsList .comfy-step-card").forEach((card, idx) => {
    const stepNo = idx + 1;
    const isCur = running && roundIdx === stepNo;
    card.classList.toggle("is-running", isCur);
    const stEl = card.querySelector(".comfy-step-state");
    if (!stEl) return;
    if (isCur) {
      stEl.textContent = totalFiles > 0 ? `处理中 ${roundDone}/${totalFiles}` : "处理中…";
    } else if ((running && roundIdx > stepNo) || (finished && stepNo <= (Number(r.round_total) || 1))) {
      stEl.textContent = "已完成";
    } else if (running && roundIdx < stepNo) {
      stEl.textContent = "排队等待";
    } else {
      stEl.textContent = "";
    }
  });
}

function renderComfyPromptSteps() {
  const list = $("comfyStepsList");
  if (!list) return;
  if (!Array.isArray(state.comfy.steps) || !state.comfy.steps.length) {
    state.comfy.steps = [{ prompt: "", preset_name: "" }];
  }
  list.innerHTML = "";
  const totalSteps = state.comfy.steps.length;

  state.comfy.steps.forEach((step, idx) => {
    const letter = comfyStepLetter(idx);
    const card = mk("div", "comfy-step-card");

    const head = mk("div", "comfy-step-head");
    const badgeWrap = mk("div", "comfy-step-badge-wrap");
    badgeWrap.append(mk("span", "comfy-step-badge", `提示词 ${letter}`));
    badgeWrap.append(mk("span", "comfy-step-state", ""));

    const actions = mk("div", "comfy-step-actions");
    if (totalSteps > 1) {
      const upBtn = mk("button", "ghost mini-action", "↑");
      upBtn.type = "button";
      upBtn.title = "上移";
      upBtn.disabled = idx === 0;
      upBtn.addEventListener("click", () => {
        const tmp = state.comfy.steps[idx - 1];
        state.comfy.steps[idx - 1] = state.comfy.steps[idx];
        state.comfy.steps[idx] = tmp;
        state.comfy.promptDirty = true;
        renderComfyPromptSteps();
      });

      const downBtn = mk("button", "ghost mini-action", "↓");
      downBtn.type = "button";
      downBtn.title = "下移";
      downBtn.disabled = idx === totalSteps - 1;
      downBtn.addEventListener("click", () => {
        const tmp = state.comfy.steps[idx + 1];
        state.comfy.steps[idx + 1] = state.comfy.steps[idx];
        state.comfy.steps[idx] = tmp;
        state.comfy.promptDirty = true;
        renderComfyPromptSteps();
      });

      const rmBtn = mk("button", "ghost mini-action danger", "移除");
      rmBtn.type = "button";
      rmBtn.addEventListener("click", () => {
        state.comfy.steps.splice(idx, 1);
        state.comfy.promptDirty = true;
        renderComfyPromptSteps();
      });
      actions.append(upBtn, downBtn, rmBtn);
    }
    head.append(badgeWrap, actions);

    const presetBar = mk("div", "comfy-preset-bar");
    const sel = document.createElement("select");
    sel.className = "select comfy-step-preset";
    sel.setAttribute("aria-label", `提示词 ${letter} 预设`);
    fillComfyPresetSelect(sel, step.preset_name || "");

    const saveBtn = mk("button", "ghost mini-action", "存为预设");
    saveBtn.type = "button";
    const delBtn = mk("button", "ghost mini-action danger", "删除预设");
    delBtn.type = "button";

    presetBar.append(sel, saveBtn, delBtn);

    const textarea = document.createElement("textarea");
    textarea.className = "field-textarea comfy-step-textarea";
    textarea.rows = 3;
    textarea.spellcheck = false;
    textarea.placeholder = `输入提示词 ${letter} 内容…`;
    textarea.value = step.prompt || "";

    textarea.addEventListener("input", () => {
      step.prompt = textarea.value;
      state.comfy.promptDirty = true;
    });

    sel.addEventListener("change", () => {
      const name = sel.value;
      step.preset_name = name;
      const hit = state.comfy.presets.find((x) => x.name === name);
      if (hit) {
        step.prompt = hit.prompt;
        textarea.value = hit.prompt;
        state.comfy.promptDirty = true;
        showToast(`提示词 ${letter} 已切换预设：${hit.name}`);
      }
    });

    saveBtn.addEventListener("click", async () => {
      const promptVal = textarea.value.trim();
      if (!promptVal) {
        showToast("提示词为空，无法保存预设");
        return;
      }
      const curName = sel.value || step.preset_name || "";
      const name = window.prompt("输入预设名称（同名会覆盖更新）：", curName);
      if (!name || !name.trim()) return;
      const cleanName = name.trim();
      const r = await api("/api/comfy/presets/save", { name: cleanName, prompt: promptVal });
      if (!r.ok) {
        showToast(r.message || "保存预设失败");
        return;
      }
      state.comfy.presets = r.presets || [];
      step.preset_name = cleanName;
      step.prompt = promptVal;
      syncAllComfyPresetSelects();
      showToast(`已保存预设：${cleanName}`);
    });

    delBtn.addEventListener("click", async () => {
      const name = sel.value;
      if (!name) {
        showToast("请先在下拉框选中要删除的预设");
        return;
      }
      if (!window.confirm(`确定删除预设「${name}」吗？`)) return;
      const r = await api("/api/comfy/presets/delete", { name });
      if (!r.ok) {
        showToast(r.message || "删除预设失败");
        return;
      }
      state.comfy.presets = r.presets || [];
      state.comfy.steps.forEach((s) => {
        if (s.preset_name === name) s.preset_name = "";
      });
      syncAllComfyPresetSelects();
      showToast(`已删除预设：${name}`);
    });

    card.append(head, presetBar, textarea);
    list.append(card);
  });

  updateComfyPlanSummary();
  syncComfyStepsRunState();
}

function formatComfyDuration(sec) {
  if (!Number.isFinite(sec) || sec < 0) return "--";
  if (sec < 60) return `${sec.toFixed(1)}s`;
  if (sec < 3600) {
    const mins = Math.floor(sec / 60);
    const rem = (sec % 60).toFixed(1).padStart(4, "0");
    return `${mins}m ${rem}s`;
  }
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const secs = Math.floor(sec % 60);
  return `${hrs}h ${mins}m ${secs}s`;
}

function renderComfyTimings() {
  const snap = state.comfy.timingSnap;
  const statsEl = $("comfyStats");
  const listEl = $("comfyTimings");
  if (!statsEl || !listEl) return;
  if (!snap || (!snap.running && snap.totalElapsed <= 0 && !snap.timings.length)) {
    statsEl.hidden = true;
    listEl.hidden = true;
    return;
  }

  statsEl.hidden = false;
  const delta = snap.running ? Math.max(0, (performance.now() - snap.syncedAt) / 1000) : 0;
  const totalSec = snap.totalElapsed + delta;
  const curSec = snap.running && snap.currentFile ? snap.currentElapsed + delta : null;

  $("comfyTotalTime").textContent = formatComfyDuration(totalSec);
  $("comfyAvgTime").textContent = snap.avgElapsed > 0 ? formatComfyDuration(snap.avgElapsed) : "--";
  $("comfyCurTime").textContent = curSec !== null ? formatComfyDuration(curSec) : "--";

  if (!snap.timings.length) {
    listEl.hidden = true;
    listEl.innerHTML = "";
    return;
  }

  const key = snap.timings.map((t) => `${t.index}:${t.round || 1}:${t.status}:${t.elapsed}`).join("|");
  if (listEl.dataset.renderKey !== key) {
    listEl.dataset.renderKey = key;
    listEl.innerHTML = "";
    for (const item of snap.timings) {
      const row = document.createElement("div");
      row.className = "comfy-timing-row" + (item.status === "error" ? " is-error" : "");
      const name = document.createElement("span");
      name.className = "comfy-timing-name";
      const roundTag = (item.round_total > 1 && item.round_label) ? `[${item.round_label}] ` : "";
      name.textContent = `#${item.index} ${roundTag}${item.file}`;
      name.title = name.textContent;
      const val = document.createElement("span");
      val.className = "comfy-timing-val";
      val.textContent = item.status === "error"
        ? `失败 ${formatComfyDuration(item.elapsed)}`
        : formatComfyDuration(item.elapsed);
      row.append(name, val);
      listEl.append(row);
    }
    listEl.scrollTop = listEl.scrollHeight;
  }
  listEl.hidden = false;
}

function openComfyOutputViewer(outputs, targetPath, startCompare = false) {
  const list = Array.isArray(outputs) ? outputs : [];
  if (!list.length) return;
  const comfyFiles = list.map((o) => ({
    name: o.name,
    path: o.path,
    kind: "image",
    is_comfy: true,
    source_path: o.source_path || "",
    mtime: o.mtime || "",
  }));
  const seenSrc = new Set();
  const mainFiles = [];
  for (const o of list) {
    if (!o.source_path || seenSrc.has(o.source_path)) continue;
    seenSrc.add(o.source_path);
    mainFiles.push({
      name: o.source_name || o.source_path,
      path: o.source_path,
      kind: "image",
      mtime: "",
    });
  }
  openViewer({
    title: `ComfyUI 生成预览（${comfyFiles.length} 张）`,
    platform: "",
    type: "图集",
    time: "",
    creator: { nickname: "ComfyUI 批处理" },
    files: mainFiles,
    frames: [],
    comfy: comfyFiles,
  });
  const v = state.viewer;
  v.subMode = "comfy";
  v.files = v.comfyFiles;
  const hitIdx = comfyFiles.findIndex((f) => f.path === targetPath);
  v.index = hitIdx >= 0 ? hitIdx : Math.max(0, comfyFiles.length - 1);
  v.comfyIndex = v.index;
  v.compareActive = !!startCompare;
  updateViewerComfyToggle();
  renderViewerThumbs();
  renderViewerComfy();
  showViewerFile();
}

function renderComfyOutputs(outputs, emptyHint = "") {
  const grid = $("comfyOutputsGrid");
  const countEl = $("comfyOutputsCount");
  const latestBtn = $("comfyOutputsLatestBtn");
  if (!grid || !countEl) return;

  const list = Array.isArray(outputs) ? outputs : [];
  const key = list.map((o) => `${o.path}:${o.mtime || ""}`).join("|") + "::" + emptyHint;
  if (grid.dataset.renderKey === key) return;
  grid.dataset.renderKey = key;

  countEl.textContent = list.length ? `已生成 ${list.length} 张` : "暂无生成结果";
  if (latestBtn) latestBtn.hidden = !list.length;

  grid.innerHTML = "";
  if (!list.length) {
    grid.append(
      mk("div", "comfy-outputs-empty", emptyHint || "开始批处理后，每生成一张图片就会实时显示在这里，点击可查看大图或与原图对比。"),
    );
    return;
  }

  const ordered = [...list].reverse();
  for (const item of ordered) {
    const card = mk("article", "comfy-output-card");
    card.title = `${item.name || ""}${item.source_name ? `\n原图：${item.source_name}` : ""}`;

    const mediaBox = mk("div", "comfy-output-media");
    const img = document.createElement("img");
    img.loading = "eager";
    img.decoding = "async";
    img.src = thumbURL(item.path, 480, item.mtime || "");
    img.alt = item.name || "ComfyUI 生成图";
    let triedDirect = false;
    img.addEventListener("error", () => {
      if (!triedDirect && item.path) {
        triedDirect = true;
        img.src = viewerFileSrc({ path: item.path, name: item.name || "", mtime: item.mtime || "", is_comfy: true });
        return;
      }
      img.remove();
      mediaBox.append(mk("div", "comfy-outputs-empty", "预览加载失败"));
    });
    mediaBox.append(img);

    if (item.round_label) {
      mediaBox.append(mk("span", "comfy-output-tag", item.round_label));
    }

    if (item.source_path) {
      const cmpBtn = mk("button", "comfy-output-compare", "对比原图");
      cmpBtn.type = "button";
      cmpBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        openComfyOutputViewer(list, item.path, true);
      });
      mediaBox.append(cmpBtn);
    }

    const meta = mk("div", "comfy-output-meta");
    meta.append(mk("div", "comfy-output-name", item.name || ""));
    const sub = mk("div", "comfy-output-sub");
    sub.append(mk("span", "comfy-output-src", item.source_name ? `原图：${item.source_name}` : ""));
    sub.append(mk("span", "num", Number.isFinite(item.elapsed) ? formatComfyDuration(item.elapsed) : ""));
    meta.append(sub);

    card.append(mediaBox, meta);
    card.addEventListener("click", () => openComfyOutputViewer(list, item.path, false));
    grid.append(card);
  }
}

function syncComfyTickTimer(running) {
  if (running && !state.comfy.tickTimer) {
    state.comfy.tickTimer = setInterval(renderComfyTimings, 250);
  } else if (!running && state.comfy.tickTimer) {
    clearInterval(state.comfy.tickTimer);
    state.comfy.tickTimer = null;
  }
}

async function pollComfyStatus() {
  try {
    const srvEl = $("comfyServer");
    const srv = encodeURIComponent(srvEl ? srvEl.value.trim() : "");
    const r = await api(`/api/comfy/status?server=${srv}`);
    if (!r.ok) return;
    state.comfy.lastStatus = r;

    if ($("comfyWorkflow")) {
      const savedWf = localStorage.getItem("douk_comfy_workflow") || "";
      if (!$("comfyWorkflow").value.trim()) {
        const wf = savedWf || r.workflow || "";
        if (wf) $("comfyWorkflow").value = wf;
      }
      if (r.workflow && !savedWf) {
        localStorage.setItem("douk_comfy_workflow", r.workflow);
      }
    }
    if ($("comfyPrefix") && !$("comfyPrefix").value.trim() && r.prefix) $("comfyPrefix").value = r.prefix;
    if (!state.comfy.promptDirty) {
      if (Array.isArray(r.prompts) && r.prompts.length) {
        state.comfy.steps = r.prompts.map((s) => ({
          prompt: s.prompt || "",
          preset_name: s.preset_name || "",
        }));
        state.comfy.chainOutputs = !!r.chain_outputs;
        if ($("comfyChainOutputs")) $("comfyChainOutputs").checked = state.comfy.chainOutputs;
        renderComfyPromptSteps();
      } else if (state.comfy.steps.length === 1 && !state.comfy.steps[0].prompt.trim()) {
        const fallbackPrompt = r.prompt || r.default_prompt || "";
        if (fallbackPrompt) {
          state.comfy.steps[0].prompt = fallbackPrompt;
          renderComfyPromptSteps();
        }
      }
    }

    const total = r.total || 0;
    const done = r.done || 0;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    $("comfyProgFill").style.width = `${pct}%`;

    const busy = r.running || (r.queue_running || 0) > 0 || (r.queue_pending || 0) > 0;
    $("comfyStartBtn").disabled = busy;
    $("comfyStopBtn").hidden = !r.running;

    const connBadge = $("comfyConnBadge");
    if (connBadge) {
      connBadge.classList.remove("is-online", "is-busy");
      if (!r.comfy_online) {
        connBadge.textContent = "未连接 ComfyUI";
      } else if (r.running) {
        connBadge.textContent = `批处理中 ${done}/${total}`;
        connBadge.classList.add("is-busy");
      } else if ((r.queue_running || 0) > 0 || (r.queue_pending || 0) > 0) {
        connBadge.textContent = `队列占用 (${r.queue_running}/${r.queue_pending})`;
        connBadge.classList.add("is-busy");
      } else {
        connBadge.textContent = "ComfyUI 已连接";
        connBadge.classList.add("is-online");
      }
    }

    const wasRunning = !!state.comfy.wasRunning;
    state.comfy.wasRunning = !!r.running;

    let totalElapsed = Number(r.total_elapsed) || 0;
    let avgElapsed = Number(r.avg_elapsed) || 0;
    let timings = Array.isArray(r.timings) ? r.timings : [];
    if (!timings.length && Array.isArray(r.logs) && r.logs.length) {
      const parsed = [];
      for (const line of r.logs) {
        const m = line.match(/\[(?:(\d+)\/(\d+)·)?(\d+)\/\d+\]\s+完成并归入子画廊:\s*(.+?)\s*\(耗时\s*(?:(\d+)h\s*)?(?:(\d+)m\s*)?([0-9.]+)s\)/);
        if (m) {
          const sec = (Number(m[5] || 0) * 3600) + (Number(m[6] || 0) * 60) + Number(m[7] || 0);
          parsed.push({ index: parsed.length + 1, file: m[4], elapsed: Math.round(sec * 100) / 100, status: "done" });
        }
      }
      if (parsed.length) {
        timings = parsed;
        const sum = parsed.reduce((a, x) => a + x.elapsed, 0);
        if (totalElapsed <= 0) totalElapsed = Math.round(sum * 100) / 100;
        if (avgElapsed <= 0) avgElapsed = Math.round((sum / parsed.length) * 100) / 100;
      }
    }

    state.comfy.timingSnap = {
      running: !!r.running,
      currentFile: r.current_file || "",
      totalElapsed,
      currentElapsed: Number(r.current_elapsed) || 0,
      avgElapsed,
      timings,
      syncedAt: performance.now(),
    };
    renderComfyTimings();
    const hasOutputsField = Array.isArray(r.outputs);
    const staleHint = !hasOutputsField
      ? "后台服务仍是旧版本（未返回预览数据），请重新运行「启动.cmd」重启后台后再试。"
      : "";
    renderComfyOutputs(hasOutputsField ? r.outputs : [], staleHint);
    syncComfyTickTimer(!!r.running);
    syncComfyStepsRunState(r);
    syncComfyNavBadge(r);

    if (r.running) {
      const roundPrefix = (r.round_total || 1) > 1
        ? `[第 ${r.round_index}/${r.round_total} 轮 · ${r.round_label || ""}] `
        : "";
      $("comfyStatusText").textContent = `${roundPrefix}正在处理 [${done}/${total}]：${r.current_file || "..."}`;
    } else if (!r.comfy_online) {
      $("comfyStatusText").textContent = "未检测到 ComfyUI 服务（请确认已启动且端口为 8188）";
    } else if ((r.queue_running || 0) > 0 || (r.queue_pending || 0) > 0) {
      $("comfyStatusText").textContent = `ComfyUI 正在执行其他任务（运行中 ${r.queue_running} / 排队中 ${r.queue_pending}），请等待空闲`;
    } else if (r.error) {
      $("comfyStatusText").textContent = `上次运行出错：${r.error}`;
    } else if (total > 0 && done === total) {
      const avgTxt = avgElapsed > 0 ? `，平均 ${formatComfyDuration(avgElapsed)}/次` : "";
      const multiTxt = (r.round_total || 1) > 1
        ? `${r.total_files || ""} 张 × ${r.round_total} 组提示词（共 ${total} 次）`
        : `${total} 张`;
      $("comfyStatusText").textContent = `全部完成！共 ${multiTxt}，总耗时 ${formatComfyDuration(totalElapsed)}${avgTxt}，已归入对应作品的「工作流子画廊」`;
    } else {
      $("comfyStatusText").textContent = `ComfyUI 已连接，就绪（已选 ${state.comfy.files.size} 张）`;
    }

    if (wasRunning && !r.running) {
      if (done > 0) {
        state.gallery.dirty = true;
        if (state.view === "gallery") loadGallery(true);
        if (state.view === "creator" && state.lib.key) refreshLibrary(true);
      }
      if (state.view !== "comfy") {
        stopComfyPoll();
      }
    }

    const logEl = $("comfyLog");
    if (logEl) {
      logEl.textContent = (r.logs || []).join("\n");
      logEl.scrollTop = logEl.scrollHeight;
    }
  } catch (_) {}
}

function startComfyPoll() {
  stopComfyPoll();
  pollComfyStatus();
  state.comfy.pollTimer = setInterval(pollComfyStatus, 1500);
}

function stopComfyPoll() {
  if (state.comfy.pollTimer) {
    clearInterval(state.comfy.pollTimer);
    state.comfy.pollTimer = null;
  }
  syncComfyTickTimer(false);
}

async function loadComfyPresets() {
  try {
    const r = await api("/api/comfy/presets");
    if (r.ok && Array.isArray(r.presets)) {
      state.comfy.presets = r.presets;
      syncAllComfyPresetSelects();
    }
  } catch (_) {}
}

$("comfyAddStepBtn")?.addEventListener("click", () => {
  state.comfy.steps.push({ prompt: "", preset_name: "" });
  state.comfy.promptDirty = true;
  renderComfyPromptSteps();
  const textareas = document.querySelectorAll("#comfyStepsList .comfy-step-textarea");
  const lastTa = textareas[textareas.length - 1];
  if (lastTa) lastTa.focus();
});

$("comfyChainOutputs")?.addEventListener("change", () => {
  state.comfy.chainOutputs = !!$("comfyChainOutputs").checked;
  state.comfy.promptDirty = true;
});

$("comfyGoPickBtn")?.addEventListener("click", goGalleryToPickComfy);

$("comfyOutputsLatestBtn")?.addEventListener("click", () => {
  const list = state.comfy.lastStatus?.outputs || [];
  if (!list.length) return;
  openComfyOutputViewer(list, list[list.length - 1].path, false);
});

function hasExternalFiles(ev) {
  const dt = ev && ev.dataTransfer;
  return !!(dt && Array.from(dt.types || []).includes("Files"));
}

async function importComfyFilesToTarget(targetPath, fileList, onEachSaved) {
  if (!targetPath) {
    showToast("当前作品没有可用的基准文件");
    return;
  }
  const files = Array.from(fileList || []).filter((f) => (
    f && (COMFY_IMG_RE.test(f.name || "") || /^image\//i.test(f.type || ""))
  ));
  if (!files.length) {
    showToast("请拖入图片文件");
    return;
  }
  let okCount = 0;
  let renamedCount = 0;
  let lastFile = null;
  for (const file of files) {
    const qs = new URLSearchParams({
      target: targetPath,
      filename: file.name || "image.png",
    });
    try {
      const resp = await fetch("/api/comfy/import?" + qs.toString(), {
        method: "POST",
        body: file,
      });
      const r = await resp.json();
      if (!r.ok || !r.file) {
        showToast(r.message || `导入 ${file.name} 失败`);
        continue;
      }
      okCount += 1;
      if (r.renamed) renamedCount += 1;
      lastFile = r.file;
      if (typeof onEachSaved === "function") onEachSaved(r);
    } catch (e) {
      showToast(`导入失败：${e.message}`);
    }
  }
  if (!okCount) return;
  state.gallery.dirty = true;
  if (state.view === "gallery") loadGallery(true);
  if (state.view === "creator" && state.lib.key) refreshLibrary(true);
  let renameTip = "";
  if (renamedCount === 1 && okCount === 1 && lastFile) {
    renameTip = `（命名不符已自动改为 ${lastFile.name}）`;
  } else if (renamedCount > 0) {
    renameTip = `（其中 ${renamedCount} 张命名不符已自动规范化）`;
  }
  showToast(`已将 ${okCount} 张工作流成品归入子画廊${renameTip}`);
}

function attachComfyDrop(el, getTargetPath, opts) {
  if (!el) return;
  const o = opts || {};
  let dragDepth = 0;
  el.addEventListener("dragenter", (e) => {
    if (!hasExternalFiles(e)) return;
    e.preventDefault();
    dragDepth += 1;
    el.classList.add("is-drop-target");
  });
  el.addEventListener("dragover", (e) => {
    if (!hasExternalFiles(e)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    el.classList.add("is-drop-target");
  });
  el.addEventListener("dragleave", () => {
    if (dragDepth > 0) dragDepth -= 1;
    if (dragDepth === 0) el.classList.remove("is-drop-target");
  });
  el.addEventListener("drop", async (e) => {
    if (!hasExternalFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepth = 0;
    el.classList.remove("is-drop-target");
    const targetPath = typeof getTargetPath === "function" ? getTargetPath() : "";
    await importComfyFilesToTarget(targetPath, e.dataTransfer.files, o.onImported);
  });
}

attachComfyDrop($("viewerStage"), () => {
  const v = state.viewer;
  const cur = v.subMode === "main"
    ? (v.files[v.index] || v.mainFiles[0])
    : (v.mainFiles[v.mainIndex] || v.mainFiles[0]);
  return cur ? cur.path : "";
}, {
  onImported: (res) => {
    const v = state.viewer;
    if (!res || !res.file) return;
    if (v.post) {
      if (!Array.isArray(v.post.comfy)) v.post.comfy = [];
      v.post.comfy.push(res.file);
    }
    v.comfyFiles.push(res.file);
    updateViewerComfyToggle();
    if (v.subMode === "comfy") {
      v.index = v.comfyFiles.length - 1;
      renderViewerThumbs();
      renderViewerComfy();
      showViewerFile();
    }
  },
});

attachComfyDrop($("viewerComfy"), () => {
  const v = state.viewer;
  const cur = v.mainFiles[v.mainIndex] || v.mainFiles[0];
  return cur ? cur.path : "";
}, {
  onImported: (res) => {
    const v = state.viewer;
    if (!res || !res.file) return;
    if (v.post) {
      if (!Array.isArray(v.post.comfy)) v.post.comfy = [];
      v.post.comfy.push(res.file);
    }
    v.comfyFiles.push(res.file);
    updateViewerComfyToggle();
    if (v.subMode === "comfy") {
      v.index = v.comfyFiles.length - 1;
      renderViewerThumbs();
      renderViewerComfy();
      showViewerFile();
    }
  },
});

$("viewer").addEventListener("dragover", (e) => {
  if (!hasExternalFiles(e)) return;
  e.preventDefault();
});
$("viewer").addEventListener("drop", (e) => {
  if (!hasExternalFiles(e)) return;
  e.preventDefault();
});

$("comfyOpenDialog").addEventListener("click", () => {
  setView("comfy");
});

if ($("comfyWorkflow")) {
  const savedWf = localStorage.getItem("douk_comfy_workflow") || "";
  if (savedWf && !$("comfyWorkflow").value.trim()) $("comfyWorkflow").value = savedWf;
  $("comfyWorkflow").addEventListener("input", () => {
    localStorage.setItem("douk_comfy_workflow", $("comfyWorkflow").value.trim());
  });
}

$("comfyDlgClear").addEventListener("click", () => {
  state.comfy.files.clear();
  renderComfyDialogThumbs();
  updateComfyPickBar();
  syncAllPickTiles();
});

$("comfyStartBtn").addEventListener("click", async () => {
  const paths = Array.from(state.comfy.files.keys());
  if (!paths.length) {
    showToast("请先选择至少 1 张图片");
    return;
  }
  const steps = (state.comfy.steps || []).map((s) => ({
    prompt: (s.prompt || "").trim(),
    preset_name: (s.preset_name || "").trim(),
  }));
  if (!steps.length) {
    showToast("请至少保留 1 组提示词");
    return;
  }
  if (steps.length > 1) {
    const emptyIdx = steps.findIndex((s) => !s.prompt);
    if (emptyIdx !== -1) {
      showToast(`提示词 ${comfyStepLetter(emptyIdx)} 内容不能为空，请填写或移除该步骤`);
      const ta = document.querySelectorAll("#comfyStepsList .comfy-step-textarea")[emptyIdx];
      if (ta) ta.focus();
      return;
    }
  }
  $("comfyStartBtn").disabled = true;
  try {
    const r = await api("/api/comfy/start", {
      paths,
      workflow: $("comfyWorkflow").value.trim(),
      server: $("comfyServer").value.trim(),
      prefix: $("comfyPrefix").value.trim(),
      prompt: steps[0].prompt,
      preset_name: steps[0].preset_name,
      prompts: steps,
      chain_outputs: !!$("comfyChainOutputs")?.checked,
    });
    if (!r.ok) {
      showToast(r.message || "启动失败");
      pollComfyStatus();
      return;
    }
    const rounds = r.rounds || steps.length;
    const filesCnt = r.total_files || paths.length;
    showToast(
      rounds > 1
        ? `已提交 ${filesCnt} 张图片 × ${rounds} 组提示词（共 ${r.total} 次）到 ComfyUI 批处理`
        : `已提交 ${filesCnt} 张图片到 ComfyUI 批处理`,
    );
    state.comfy.wasRunning = true;
    if (!state.comfy.pollTimer) startComfyPoll();
    else pollComfyStatus();
  } catch (e) {
    showToast("请求失败：" + e.message);
    pollComfyStatus();
  }
});

$("comfyStopBtn").addEventListener("click", async () => {
  try {
    const r = await api("/api/comfy/stop", {});
    if (r.ok) showToast("已请求停止，当前图片跑完后停止");
  } catch (e) {
    showToast("停止失败：" + e.message);
  }
});

/* ---------------- 博主画廊选封面 ---------------- */

async function setCreatorCover(coverPath, targetCreator) {
  const c = targetCreator || state.lib;
  const payload = {
    sec_uid: c.sec_uid || "",
    folder: c.folder || "",
    nickname: c.nickname || "",
    uid: c.uid || "",
    group: c.group || "",
    cover: coverPath || "",
  };
  try {
    const r = await api("/api/creators/cover", payload);
    if (!r.ok) {
      showToast(r.message || "设置封面失败");
      return false;
    }
    state.gallery.dirty = true;
    if (state.view === "creator" && state.lib.key) {
      await refreshLibrary(true);
    } else if (state.view === "gallery") {
      loadGallery(true);
    }
    showToast(coverPath ? "已设为博主封面" : "已恢复默认封面");
    return true;
  } catch (e) {
    showToast("设置封面失败：" + e.message);
    return false;
  }
}

let _coverPickerTarget = null;

async function openCoverPicker(creatorObj) {
  const c = creatorObj || state.lib;
  _coverPickerTarget = c;
  const dlg = $("coverPickerDialog");
  const grid = $("coverPickerGrid");
  if (!dlg || !grid) return;

  let posts = (c === state.lib || (c.group && c.group === state.lib.group) || (c.folder && c.folder === state.lib.folder && !c.group))
    ? (state.lib.posts || [])
    : null;
  if (!posts) {
    $("coverPickerMeta").textContent = "正在加载博主作品…";
    grid.innerHTML = "";
    dlg.showModal();
    try {
      const q = new URLSearchParams();
      if (c.group) q.set("group", c.group);
      if (c.folder) q.set("folder", c.folder);
      if (c.sec_uid) q.set("sec_uid", c.sec_uid);
      const r = await api("/api/library?" + q.toString());
      posts = r.ok ? (r.posts || []) : [];
    } catch (e) {
      posts = [];
    }
  }

  const seen = new Set();
  const imgs = [];
  for (const p of posts) {
    const all = [...(p.files || []), ...(p.frames || []), ...(p.comfy || [])];
    for (const f of all) {
      if (!f || f.kind === "video" || !f.path || seen.has(f.path)) continue;
      seen.add(f.path);
      imgs.push(f);
    }
  }

  $("coverPickerMeta").textContent = imgs.length
    ? `共 ${imgs.length} 张可选照片（点击即可设为画廊封面）`
    : "当前博主还没有本地图片作品";
  grid.innerHTML = "";
  if (!imgs.length) {
    grid.append(mk("div", "empty", "没有可选的本地图片"));
    if (!dlg.open) dlg.showModal();
    return;
  }

  const limit = 240;
  for (const f of imgs.slice(0, limit)) {
    const btn = mk("button", "cover-pick-item");
    btn.type = "button";
    btn.title = f.name || f.path;
    if (c.cover && c.cover === f.path) btn.classList.add("is-current");
    const img = document.createElement("img");
    img.src = thumbURL(f.path, 240, f.mtime || f.size || "");
    img.alt = f.name || "";
    img.loading = "lazy";
    btn.append(img);
    if (f.is_comfy) btn.append(mk("span", "cover-pick-tag", "工作流"));
    else if (f.is_frame) btn.append(mk("span", "cover-pick-tag", "截图"));
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      const ok = await setCreatorCover(f.path, _coverPickerTarget);
      btn.disabled = false;
      if (ok) dlg.close();
    });
    grid.append(btn);
  }
  if (!dlg.open) dlg.showModal();
}

$("viewCreator")?.addEventListener("contextmenu", (ev) => {
  const lib = state.lib;
  if (!lib.key) return;
  if (ev.target?.closest?.(".post-tile, input, textarea, select, button")) return;
  ev.preventDefault();
  const items = [
    { label: "选择博主封面…", onClick: () => openCoverPicker(lib) },
    { label: "恢复默认封面", onClick: () => setCreatorCover("", lib) },
    { sep: true },
    lib.comfyMode
      ? { label: "返回作品画廊", onClick: () => { lib.comfyMode = false; renderLibrary(); } }
      : { label: "隐藏画廊", onClick: () => { lib.comfyMode = true; renderLibrary(); } },
    { sep: true },
  ];
  if (lib.sec_uid || lib.folder || lib.group) {
    items.push({ label: "备注…", onClick: () => promptCreatorRemark(lib) });
  }
  items.push({ label: "关联账号…", onClick: () => openLinkAccountsDialog() });
  items.push({ label: "查重审查", onClick: () => runDedupScan() });
  if (lib.path) {
    items.push({ label: "打开文件夹", onClick: () => openFolder(lib.path) });
  }
  items.push({ sep: true });
  items.push({
    label: "删除画廊及全部作品…",
    danger: true,
    onClick: () => deleteCreatorGallery(lib),
  });
  openContextMenu(ev.clientX, ev.clientY, items);
});
$("coverPickerClose")?.addEventListener("click", () => $("coverPickerDialog")?.close());
$("coverPickerReset")?.addEventListener("click", async () => {
  const ok = await setCreatorCover("", _coverPickerTarget || state.lib);
  if (ok) $("coverPickerDialog")?.close();
});

/* ---------------- 独立窗口默认尺寸兜底 ---------------- */
(() => {
  const isStandalone = window.matchMedia?.("(display-mode: standalone)").matches
    || (window.menubar && !window.menubar.visible && window.toolbar && !window.toolbar.visible);
  if (!isStandalone) return;
  if (window.outerWidth < 1200 || window.outerHeight < 780) {
    const w = Math.min(1480, Math.max(1200, Math.round(screen.availWidth * 0.86)));
    const h = Math.min(960, Math.max(780, Math.round(screen.availHeight * 0.88)));
    const x = Math.max(0, Math.round((screen.availWidth - w) / 2) + (screen.availLeft || 0));
    const y = Math.max(0, Math.round((screen.availHeight - h) / 2) + (screen.availTop || 0));
    try {
      window.resizeTo(w, h);
      window.moveTo(x, y);
    } catch (e) { /* 忽略 */ }
  }
})();
