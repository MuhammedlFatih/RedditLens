// ─────────────────────────────────────────────
//  RedditLens — Popup Script
// ─────────────────────────────────────────────

const els = {
  statusPill:      document.getElementById("statusPill"),
  statusText:      document.getElementById("statusText"),
  filterCount:     document.getElementById("filterCount"),
  keywordCount:    document.getElementById("keywordCount"),
  keywordInput:    document.getElementById("keywordInput"),
  addKeywordBtn:   document.getElementById("addKeywordBtn"),
  tagList:         document.getElementById("tagList"),
  minScoreInput:   document.getElementById("minScoreInput"),
  hiddenCount:     document.getElementById("hiddenCount"),
  applyBtn:        document.getElementById("applyBtn"),
  enabledToggle:   document.getElementById("enabledToggle"),
  savedList:       document.getElementById("savedList"),
  savedEmpty:      document.getElementById("savedEmpty"),
  subredditInput:  document.getElementById("subredditInput"),
  addSubredditBtn: document.getElementById("addSubredditBtn"),
  subredditList:   document.getElementById("subredditList"),
  subredditCount:  document.getElementById("subredditCount"),
};

let settings = null;
let savedView = "all";
let savedAlbumFilter = null;

// ── Başlat ────────────────────────────────────────────────────────────────────

async function init() {
  settings = await loadSettings();
  renderUI();
  renderSubreddits();
  bindEvents();
}

// ── Ayarları yükle ────────────────────────────────────────────────────────────

function loadSettings() {
  return new Promise((resolve) => {
    chrome.storage.sync.get("rlSettings", (data) => {
      resolve(data.rlSettings ?? {
        filters: { video: true, image: true, text: true },
        blockedKeywords: [],
        blockedSubreddits: [],
        minScore: 0,
        enabled: true,
      });
    });
  });
}

// ── UI ────────────────────────────────────────────────────────────────────────

function renderUI() {
  renderStatusPill();
  renderChips();
  renderKeywords();
  renderMinScore();
  renderEnabledToggle();
  updateFilterCount();
}

function renderStatusPill() {
  const active = settings.enabled;
  els.statusPill.className = `status-pill ${active ? "status-on" : "status-off"}`;
  els.statusText.textContent = active ? "Active" : "Paused";
  els.statusPill.querySelector(".dot").style.background = active ? "#46d160" : "#666";
}

function renderChips() {
  document.querySelectorAll(".chip[data-filter]").forEach((chip) => {
    const type = chip.dataset.filter;
    const isOn = settings.filters[type] ?? true;
    chip.classList.toggle("on", isOn);
  });
}

function renderKeywords() {
  els.tagList.innerHTML = "";
  const keywords = settings.blockedKeywords ?? [];
  keywords.forEach((kw, index) => {
    const tag = document.createElement("div");
    tag.className = "tag";
    tag.innerHTML = `<span>${kw}</span><div class="tag-x" data-index="${index}">×</div>`;
    els.tagList.appendChild(tag);
  });
  els.keywordCount.textContent = `${keywords.length} word${keywords.length !== 1 ? "s" : ""}`;
}

function renderMinScore() {
  const stops = [0, 100, 500, 1000, 2500, 5000, 10000, 25000, 50000];

  function scoreFromPct(p) {
    const i = p / 100 * (stops.length - 1);
    const lo = Math.floor(i), hi = Math.ceil(i);
    return Math.round(stops[lo] + (stops[hi] - stops[lo]) * (i - lo));
  }

  function pctFromScore(score) {
    for (let i = 0; i < stops.length - 1; i++) {
      if (score <= stops[i + 1]) {
        const t = (score - stops[i]) / (stops[i + 1] - stops[i]);
        return (i + t) / (stops.length - 1) * 100;
      }
    }
    return 100;
  }

  function setSlider(pct) {
    pct = Math.max(0, Math.min(100, pct));
    document.getElementById("scoreFill").style.width = pct + "%";
    document.getElementById("scoreKnob").style.left  = pct + "%";
    const s = scoreFromPct(pct);
    settings.minScore = s;
    const display = document.getElementById("minScoreDisplay");
    display.textContent = s >= 1000 ? (s / 1000).toFixed(s % 1000 === 0 ? 0 : 1) + "k" : s;
  }

  setSlider(pctFromScore(settings.minScore ?? 0));

  const track = document.getElementById("scoreTrack");
  const knob  = document.getElementById("scoreKnob");
  let drag = false;

  knob.addEventListener("mousedown", (e) => { drag = true; e.preventDefault(); });
  document.addEventListener("mousemove", (e) => {
    if (!drag) return;
    const r = track.getBoundingClientRect();
    setSlider((e.clientX - r.left) / r.width * 100);
  });
  document.addEventListener("mouseup", () => { drag = false; });
  track.addEventListener("click", (e) => {
    const r = track.getBoundingClientRect();
    setSlider((e.clientX - r.left) / r.width * 100);
  });
}

function renderEnabledToggle() {
  els.enabledToggle.checked = settings.enabled ?? true;
}

function updateFilterCount() {
  const activeCount = Object.values(settings.filters).filter(Boolean).length;
  els.filterCount.textContent = `${activeCount} active`;
}

// ── Saved Posts ───────────────────────────────────────────────────────────────

async function loadSavedPosts() {
  const [postsResult, albumsResult] = await Promise.all([
    chrome.storage.sync.get("rlSavedPosts"),
    chrome.storage.sync.get("rlAlbums"),
  ]);

  const posts  = postsResult.rlSavedPosts ?? [];
  const albums = albumsResult.rlAlbums    ?? [];

  els.savedEmpty.style.display = posts.length === 0 ? "block" : "none";
  if (posts.length === 0) {
    document.getElementById("savedList").innerHTML = "";
    return;
  }

  switch (savedView) {
    case "album":
      renderByAlbum(posts, albums);
      break;
    default:
      document.getElementById("albumFilterRow").innerHTML = "";
      renderAllPosts(posts);
      break;
  }
}

function renderAllPosts(posts) {
  document.getElementById("savedList").innerHTML =
    posts.length === 0
      ? `<div class="saved-empty-filtered">No posts match this filter.</div>`
      : posts.map((p, i) => postCardHTML(p, i)).join("");
}

function renderByAlbum(posts, albums) {
  const filterRow = document.getElementById("albumFilterRow");
  filterRow.innerHTML = [
    `<button class="filter-chip ${!savedAlbumFilter ? "active" : ""}" data-album-filter="">All Albums</button>`,
    ...albums.map((a) =>
      `<button class="filter-chip ${savedAlbumFilter === a.name ? "active" : ""}" data-album-filter="${escapeHtml(a.name)}">${escapeHtml(a.name)}</button>`
    ),
  ].join("");

  const albumPosts = savedAlbumFilter
    ? posts.filter((p) => (p.albums ?? []).includes(savedAlbumFilter))
    : posts;

  const noAlbum = albumPosts.filter((p) => !(p.albums ?? []).length);
  let html = "";

  albums.forEach((album) => {
    const group = albumPosts.filter((p) => (p.albums ?? []).includes(album.name));
    if (!group.length) return;
    html += albumSectionHTML(album.name, group);
  });

  if (noAlbum.length) {
    html += albumSectionHTML("Unsorted", noAlbum);
  }

  document.getElementById("savedList").innerHTML = html || `<div class="saved-empty-filtered">No posts in any album.</div>`;
}

function albumSectionHTML(name, posts) {
  return `
    <div class="album-section">
      <div class="album-section-header">
        <span class="album-section-name">${escapeHtml(name)}</span>
        <span class="album-section-count">${posts.length} post${posts.length !== 1 ? "s" : ""}</span>
      </div>
      ${posts.map((p, i) => postCardHTML(p, i)).join("")}
    </div>
    <div class="saved-sep"></div>
  `;
}

function postCardHTML(post, index) {
  return `
    <div class="post-card">
      <span class="post-type-badge">${post.type ?? "?"}</span>
      <div class="post-card-info">
        <div class="post-card-title">${escapeHtml(post.title)}</div>
        <div class="post-card-meta">r/${post.subreddit ?? "?"} · ${post.score ?? 0} pts</div>
      </div>
      <div class="post-card-actions">
        <a class="post-action-btn" href="${post.url}" target="_blank" title="Open">↗</a>
        <button class="post-action-btn post-action-delete" data-delete-id="${escapeHtml(post.id)}" title="Remove">✕</button>
      </div>
    </div>
  `;
}

async function deletePost(postId) {
  const result = await chrome.storage.sync.get("rlSavedPosts");
  const posts  = (result.rlSavedPosts ?? []).filter((p) => p.id !== postId);
  await chrome.storage.sync.set({ rlSavedPosts: posts });
  loadSavedPosts();
}

// ── Events ────────────────────────────────────────────────────────────────────

function bindEvents() {
  document.querySelectorAll(".nav-item[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  document.querySelectorAll(".chip[data-filter]").forEach((chip) => {
    chip.addEventListener("click", () => {
      const type = chip.dataset.filter;
      settings.filters[type] = !settings.filters[type];
      chip.classList.toggle("on", settings.filters[type]);
      updateFilterCount();
    });
  });

  document.getElementById("resetBtn").addEventListener("click", () => {
    settings.filters = { video: true, image: true, text: true };
    settings.blockedKeywords = [];
    settings.blockedSubreddits = [];
    settings.minScore = 0;
    renderUI();
    renderSubreddits();
  });

  els.addKeywordBtn.addEventListener("click", addKeyword);
  els.keywordInput.addEventListener("keydown", (e) => { if (e.key === "Enter") addKeyword(); });

  els.tagList.addEventListener("click", (e) => {
    const x = e.target.closest(".tag-x");
    if (!x) return;
    const index = parseInt(x.dataset.index, 10);
    settings.blockedKeywords.splice(index, 1);
    renderKeywords();
  });

  els.applyBtn.addEventListener("click", applyAndClose);

  els.enabledToggle.addEventListener("change", () => {
    settings.enabled = els.enabledToggle.checked;
    renderStatusPill();
  });

  els.addSubredditBtn.addEventListener("click", addSubreddit);
  els.subredditInput.addEventListener("keydown", (e) => { if (e.key === "Enter") addSubreddit(); });
  els.subredditList.addEventListener("click", (e) => {
    const x = e.target.closest(".tag-x");
    if (!x) return;
    const index = parseInt(x.dataset.index, 10);
    settings.blockedSubreddits.splice(index, 1);
    renderSubreddits();
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.action === "HIDDEN_COUNT_UPDATE") {
      els.hiddenCount.textContent = msg.payload;
    }
  });

}

// ── Keyword & Subreddit ───────────────────────────────────────────────────────
function addKeyword() {
  const raw = els.keywordInput.value.trim().toLowerCase();
  if (!raw) return;

  if (settings.blockedKeywords.includes(raw)) {
    els.keywordInput.value = "";
    return;
  }

  settings.blockedKeywords.push(raw);
  els.keywordInput.value = "";
  renderKeywords();
}

// addSubreddit() fonksiyonuna ekle
function addSubreddit() {
  const raw = els.subredditInput.value.trim()
    .toLowerCase()
    .replace(/^r\//, "");
  if (!raw) return;

  settings.blockedSubreddits = settings.blockedSubreddits ?? [];

  if (settings.blockedSubreddits.includes(raw)) {
    els.subredditInput.value = "";
    return;
  }

  settings.blockedSubreddits.push(raw);
  els.subredditInput.value = "";
  renderSubreddits();
}

function renderSubreddits() {
  els.subredditList.innerHTML = "";
  const subs = settings.blockedSubreddits ?? [];
  subs.forEach((sub, index) => {
    const tag = document.createElement("div");
    tag.className = "tag";
    tag.innerHTML = `<span>r/${sub}</span><div class="tag-x" data-index="${index}">×</div>`;
    els.subredditList.appendChild(tag);
  });
  els.subredditCount.textContent = `${subs.length} sub${subs.length !== 1 ? "s" : ""}`;
}

// ── Tab ───────────────────────────────────────────────────────────────────────

function switchTab(tabId) {
  document.querySelectorAll(".nav-item").forEach((b) => b.classList.remove("active"));
  document.querySelectorAll(".tab-content").forEach((t) => t.classList.remove("active"));
  document.querySelector(`[data-tab="${tabId}"]`).classList.add("active");
  document.getElementById(`tab-${tabId}`).classList.add("active");
  if (tabId === "saved") loadSavedPosts();
  if (tabId === "screenshots") loadScreenshots();
}

document.addEventListener("click", (e) => {
  const donateBtn = e.target.closest("#donateBtn");
  if (donateBtn) {
    chrome.tabs.create({ url: "https://kitforge7.gumroad.com/l/RedditLensDonate" });
    return;
  }
  const viewBtn = e.target.closest(".view-btn[data-view]");
  if (viewBtn) {
    savedView = viewBtn.dataset.view;
    document.querySelectorAll(".view-btn").forEach((b) => b.classList.remove("active"));
    viewBtn.classList.add("active");
    loadSavedPosts();
    return;
  }

  const albumChip = e.target.closest("[data-album-filter]");
  if (albumChip) {
    savedAlbumFilter = albumChip.dataset.albumFilter || null;
    loadSavedPosts();
    return;
  }

  const deleteBtn = e.target.closest(".post-action-delete[data-delete-id]");
  if (deleteBtn) {
    deletePost(deleteBtn.dataset.deleteId);
    return;
  }

});

// ── Apply ─────────────────────────────────────────────────────────────────────

async function applyAndClose() {
  await chrome.storage.sync.set({ rlSettings: settings });
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id) {
    chrome.tabs.sendMessage(tab.id, {
      action: "SETTINGS_UPDATED",
      payload: settings,
    }).catch(() => {});
  }
  els.applyBtn.textContent = "Applied ✓";
  els.applyBtn.style.background = "#46d160";
  setTimeout(() => {
    els.applyBtn.textContent = "Apply filters";
    els.applyBtn.style.background = "";
  }, 1500);
}

// ── Screenshots ───────────────────────────────────────────────────────────────

async function loadScreenshots() {
  const result = await chrome.storage.local.get("rlScreenshots");
  const shots  = result.rlScreenshots ?? [];

  const empty = document.getElementById("screenshotsEmpty");
  const list  = document.getElementById("screenshotsList");

  empty.style.display = shots.length === 0 ? "flex" : "none";
  list.innerHTML = "";

  shots.slice().reverse().forEach((shot) => {
    const card = document.createElement("div");
    card.className = "sc-card";
    card.innerHTML = `
      <img src="${shot.dataUrl}" alt="screenshot" data-id="${shot.id}" />
      <div class="sc-card-footer">
        <span class="sc-card-meta">${new Date(shot.savedAt).toLocaleDateString()}</span>
        <div class="sc-card-actions">
          <button class="sc-action-btn copy-btn" data-id="${shot.id}">Copy</button>
          <button class="sc-action-btn save-btn" data-id="${shot.id}">Save</button>
          <button class="sc-action-btn delete-btn" data-id="${shot.id}">✕</button>
        </div>
      </div>
    `;

    card.querySelector(".copy-btn").addEventListener("click", async (e) => {
      const id = e.target.dataset.id;
      const s  = shots.find((x) => x.id === id);
      if (!s) return;
      try {
        const res  = await fetch(s.dataUrl);
        const blob = await res.blob();
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        e.target.textContent = "Copied!";
        setTimeout(() => { e.target.textContent = "Copy"; }, 1500);
      } catch {
        e.target.textContent = "Failed";
        setTimeout(() => { e.target.textContent = "Copy"; }, 1500);
      }
    });

    card.querySelector(".save-btn").addEventListener("click", async (e) => {
      const id = e.target.dataset.id;
      const s  = shots.find((x) => x.id === id);
      if (!s) return;
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      chrome.tabs.sendMessage(tab.id, {
        action:   "DOWNLOAD_SCREENSHOT",
        dataUrl:  s.dataUrl,
        filename: `redditlens-${s.id}.png`,
      });
    });

    card.querySelector(".delete-btn").addEventListener("click", async (e) => {
      const id      = e.target.dataset.id;
      const updated = shots.filter((x) => x.id !== id);
      await chrome.storage.local.set({ rlScreenshots: updated });
      loadScreenshots();
    });

    list.appendChild(card);
  });
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function escapeHtml(str) {
  return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// ── Start ─────────────────────────────────────────────────────────────────────

init();