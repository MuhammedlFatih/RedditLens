// ─────────────────────────────────────────────
//  RedditLens — Content Script
//  Reddit sayfasına enjekte edilir ve DOM'u yönetir.
// ─────────────────────────────────────────────

// ── Varsayılan ayarlar ────────────────────────────────────────────────────────
const DEFAULT_SETTINGS = {
  filters: { video: true, image: true, gif: true, text: true, link: true, poll: true },
  blockedKeywords: [],
  minScore: 0,
  enabled: true,
};

// ── Storage: Ayarları oku ─────────────────────────────────────────────────────
async function getSettings() {
  return new Promise((resolve) => {
    chrome.storage.sync.get("rlSettings", (data) => {
      resolve(data.rlSettings ?? DEFAULT_SETTINGS);
    });
  });
}

// ── Post türünü tespit et ─────────────────────────────────────────────────────
// Gerçek Reddit post-type değerleri: image, gallery, video, text, crosspost, customPost
function detectPostType(postElement) {
  const attrType = (postElement.getAttribute("post-type") ?? "").toLowerCase();
  const typeMap = {
    "video":      "video",
    "crosspost":  "video",
    "image":      "image",
    "gallery":    "image",
    "text":       "text",
    "custompost": "text",
  };
  return typeMap[attrType] ?? "unknown";
}

// ── Yasaklı kelime kontrolü ───────────────────────────────────────────────────
function containsBlockedKeyword(postElement, blockedKeywords) {
  if (!blockedKeywords || blockedKeywords.length === 0) return false;
  const title = (
    postElement.getAttribute("post-title") ??
    postElement.getAttribute("aria-label") ?? ""
  ).toLowerCase();
  const subreddit = (postElement.getAttribute("subreddit-name") ?? "").toLowerCase();
  const combined = `${title} ${subreddit}`;
  return blockedKeywords.some((kw) => combined.includes(kw.toLowerCase()));
}

// ── Post skoru ────────────────────────────────────────────────────────────────
function getPostScore(postElement) {
  const attrScore = postElement.getAttribute("score");
  if (attrScore !== null) return parseInt(attrScore, 10) || 0;
  return 0;
}

// ── Debounce ──────────────────────────────────────────────────────────────────
function debounce(fn, delay = 150) {
  let timer;
  return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), delay); };
}

// ── Benzersiz ID ──────────────────────────────────────────────────────────────
function generateId() {
  return `rl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

(() => {
  // Aynı script'in birden fazla çalışmasını engelle
  if (window.__redditLensLoaded) return;
  window.__redditLensLoaded = true;

  // ── State ─────────────────────────────────────────────────────────────────
  // Mevcut ayarları hafızada tutar, her post kontrolünde storage'a gitmeyiz.

  let settings = null;
  let hiddenCount = 0;

  // ── Ayarları yükle ────────────────────────────────────────────────────────

  async function loadSettings() {
    settings = await getSettings();
  }

  // ── Post seçicileri ───────────────────────────────────────────────────────
  // Reddit iki farklı arayüz kullanır: yeni (shreddit) ve eski.
  // Her ikisini de destekliyoruz.

  const POST_SELECTORS = [
    "shreddit-post",            // Yeni Reddit (2024+)
    "[data-testid='post-container']", // Ara dönem Reddit
    ".thing.link",              // Old Reddit
  ].join(", ");

  // ── Ana filtre fonksiyonu ─────────────────────────────────────────────────
  // Sayfadaki tüm postları tarar, her birine kural uygular.

  function applyFilters() {
    if (!settings || !settings.enabled) return;

    hiddenCount = 0;
    const posts = document.querySelectorAll(POST_SELECTORS);

    posts.forEach((post) => {
      const shouldHide = evaluatePost(post);
      togglePost(post, shouldHide);
    });

    // Popup'a gizlenen post sayısını bildir
    notifyHiddenCount(hiddenCount);
  }

  // ── Post değerlendirme ────────────────────────────────────────────────────
  // Bir postun gizlenip gizlenmeyeceğine karar verir.
  // true dönerse post gizlenir.

  function evaluatePost(post) {
    // 1. İçerik türü filtresi
    const postType = detectPostType(post);
    if (postType !== "unknown" && !settings.filters[postType]) {
      return true;
    }

    // 2. Yasaklı kelime filtresi
    if (containsBlockedKeyword(post, settings.blockedKeywords)) {
      return true;
    }

    // 2.5 Subreddit filtresi
    const postSubreddit = (
      post.getAttribute("subreddit-name") ?? ""
    ).toLowerCase();
    if (
      settings.blockedSubreddits?.length &&
      settings.blockedSubreddits.includes(postSubreddit)
    ) {
      return true;
    }

    // 3. Minimum puan filtresi
    if (settings.minScore > 0) {
      const score = getPostScore(post);
      if (score < settings.minScore) return true;
    }

    return false;
  }

  // ── Post göster/gizle ─────────────────────────────────────────────────────
  // Postu tamamen silmek yerine gizleriz — kullanıcı isterse görebilir.

  function togglePost(post, shouldHide) {
    if (shouldHide) {
      post.setAttribute("data-rl-hidden", "true");
      hiddenCount++;
    } else {
      post.removeAttribute("data-rl-hidden");
    }
  }

  // ── Hover toolbar ─────────────────────────────────────────────────────────
  // Her postun üzerine gelindiğinde bir aksiyon çubuğu gösterir.

  function injectHoverToolbar(post) {
    // Zaten enjekte edilmişse tekrar yapma
    if (post.querySelector(".rl-toolbar")) return;

    const toolbar = document.createElement("div");
    toolbar.className = "rl-toolbar";
    toolbar.innerHTML = `
      <button class="rl-toolbar-btn" data-rl-action="tag" title="Save & tag post">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <path d="M19 21l-7-5-7 5V5a2 2 0 012-2h10a2 2 0 012 2z"/>
        </svg>
        <span>Save</span>
      </button>
      <button class="rl-toolbar-btn" data-rl-action="screenshot" title="Share as image">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/>
          <polyline points="21 15 16 10 5 21"/>
        </svg>
        <span>Share</span>
      </button>
    `;

    // Toolbar buton olayları
    toolbar.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-rl-action]");
      if (!btn) return;
      e.preventDefault();
      e.stopPropagation();
      handleToolbarAction(btn.dataset.rlAction, post);
    });

    post.appendChild(toolbar);
  }

  // ── Toolbar aksiyonları ───────────────────────────────────────────────────

  function handleToolbarAction(action, post) {
    const postData = extractPostData(post);
    if (action === "tag")        openTagModal(postData);
    if (action === "screenshot") openScreenshotModal(postData, post);
  }

  // ── Post verisini çıkar ───────────────────────────────────────────────────
  // shreddit-post element attribute'larından işimize yarayacak verileri alır.
  // Shadow DOM'a girmeye gerek yok — tüm metadata dışarıda.

  function extractPostData(post) {
    // Yeni Reddit: tüm metadata doğrudan attribute olarak geliyor
    const id        = post.getAttribute("id") ?? post.id ?? generateId();
    const title     = post.getAttribute("post-title") ?? "Untitled";
    const permalink = post.getAttribute("permalink") ?? "";
    const url       = permalink ? `https://www.reddit.com${permalink}` : window.location.href;

    return {
      id,
      title,
      url,
      type:      detectPostType(post),
      score:     getPostScore(post),
      subreddit: post.getAttribute("subreddit-name") ?? extractSubreddit(),
      savedAt:   Date.now(),
    };
  }

  function extractSubreddit() {
    const match = window.location.pathname.match(/\/r\/([^/]+)/);
    return match ? match[1] : "unknown";
  }

  // ── Post kaydet ───────────────────────────────────────────────────────────

  async function savePost(postData) {
    const result = await chrome.storage.sync.get("rlSavedPosts");
    const saved  = result.rlSavedPosts ?? [];

    // Aynı post zaten kaydedilmişse ekleme
    const exists = saved.some((p) => p.id === postData.id);
    if (exists) {
      showToast("Already saved!", "info");
      return;
    }

    saved.push(postData);
    await chrome.storage.sync.set({ rlSavedPosts: saved });
    showToast("Post saved!", "success");
  }

  // ── Drawer — Tag & Album sistemi ─────────────────────────────────────────
  // Sayfa sağından kayarak açılan panel. Backdrop tıklanınca kapanır.

  let drawerPostData = null;  // Hangi post için açıldığını tutar
  let selectedAlbums = [];    // Seçili albüm isimleri

  function openTagModal(postData) {
    drawerPostData = postData;
    selectedTags   = [...(postData.tags ?? [])];
    selectedAlbums = [...(postData.albums ?? [])];
    renderDrawer();
    openDrawer();
  }

  // ── Drawer DOM'u oluştur ──────────────────────────────────────────────────

  function renderDrawer() {
    // Varsa eskiyi temizle
    document.getElementById("rl-drawer")?.remove();
    document.getElementById("rl-backdrop")?.remove();

    // Backdrop
    const backdrop = document.createElement("div");
    backdrop.id        = "rl-backdrop";
    backdrop.className = "rl-backdrop";
    backdrop.addEventListener("click", closeDrawer);
    document.body.appendChild(backdrop);

    // Drawer
    const drawer = document.createElement("div");
    drawer.id        = "rl-drawer";
    drawer.className = "rl-drawer";
    drawer.innerHTML  = buildDrawerHTML();
    document.body.appendChild(drawer);

    bindDrawerEvents(drawer);
  }

  function buildDrawerHTML() {
    return `
      <div class="rl-drawer-header">
        <span class="rl-drawer-title">Save to Album</span>
        <button class="rl-drawer-close" id="rl-drawer-close-btn">✕</button>
      </div>

      <div class="rl-drawer-preview">
        <span class="rl-preview-badge">${drawerPostData.type}</span>
        <span class="rl-preview-title">${escapeHtml(drawerPostData.title)}</span>
      </div>

      <div class="rl-drawer-body">
        <div class="rl-drawer-section">
          <div class="rl-drawer-section-header">
            <span class="rl-drawer-section-label">Add to Album</span>
          </div>
          <div class="rl-album-list" id="rl-album-list">
            ${buildAlbumRows()}
          </div>
          <div class="rl-new-album-row">
            <input class="rl-new-album-input" id="rl-new-album-input" placeholder="New album name..." maxlength="30" />
            <button class="rl-new-album-add" id="rl-new-album-add">+ Create</button>
          </div>
        </div>
      </div>

      <div class="rl-drawer-footer">
        <button class="rl-drawer-cancel" id="rl-drawer-cancel">Cancel</button>
        <button class="rl-drawer-save" id="rl-drawer-save">Save Post</button>
      </div>
    `;
  }

  // ── Album row HTML'i ──────────────────────────────────────────────────────

  async function getAllAlbums() {
    const result = await chrome.storage.sync.get("rlAlbums");
    return result.rlAlbums ?? [
      { name: "Favorites" },
      { name: "Gaming" },
      { name: "Inspiration" },
    ];
  }

  function buildAlbumRows() {
    return `<div style="font-size:11px;color:#444;">Loading albums...</div>`;
  }

  async function refreshAlbumList() {
    const albums = await getAllAlbums();
    const list   = document.getElementById("rl-album-list");
    if (!list) return;

    list.innerHTML = albums.map((album) => {
      const isSelected = selectedAlbums.includes(album.name);
      return `
        <div class="rl-album-row ${isSelected ? "rl-album-selected" : ""}" data-album="${escapeHtml(album.name)}">
          <span class="rl-album-name">${escapeHtml(album.name)}</span>
          <div class="rl-album-check"></div>
          <button class="rl-album-delete" data-delete-album="${escapeHtml(album.name)}">✕</button>
        </div>
      `;
    }).join("");
  }

  // ── Drawer event'leri ─────────────────────────────────────────────────────

  function bindDrawerEvents(drawer) {
    drawer.querySelector("#rl-drawer-close-btn").addEventListener("click", closeDrawer);
    drawer.querySelector("#rl-drawer-cancel").addEventListener("click", closeDrawer);
    drawer.querySelector("#rl-drawer-save").addEventListener("click", saveWithTagsAndAlbums);

    drawer.addEventListener("click", (e) => {
      const albumRow = e.target.closest("[data-album]");
      if (albumRow) {
        const album = albumRow.dataset.album;
        if (selectedAlbums.includes(album)) {
          selectedAlbums = selectedAlbums.filter((a) => a !== album);
        } else {
          selectedAlbums.push(album);
        }
        albumRow.classList.toggle("rl-album-selected", selectedAlbums.includes(album));
      }
    });

    drawer.addEventListener("click", async (e) => {
      const deleteBtn = e.target.closest("[data-delete-album]");
      if (deleteBtn) {
        e.stopPropagation();
        const name = deleteBtn.dataset.deleteAlbum;
        const albums = await getAllAlbums();
        const updated = albums.filter((a) => a.name !== name);
        await chrome.storage.sync.set({ rlAlbums: updated });
        selectedAlbums = selectedAlbums.filter((a) => a !== name);
        await refreshAlbumList();
      }
    });

    drawer.querySelector("#rl-new-album-add").addEventListener("click", addNewAlbum);
    drawer.querySelector("#rl-new-album-input").addEventListener("keydown", (e) => {
      if (e.key === "Enter") addNewAlbum();
    });

    refreshAlbumList();
  }

  // ── Yeni album ekle ───────────────────────────────────────────────────────

  async function addNewAlbum() {
    const input = document.getElementById("rl-new-album-input");
    const raw   = input?.value.trim();
    if (!raw) return;

    const albums = await getAllAlbums();

    // Pro kontrolü
    const sessionResult = await chrome.storage.sync.get("rlSession");
    const session = sessionResult.rlSession ?? null;
    let pro = false;
    if (session) {
      const res = await fetch("http://localhost:3000/api/check-pro", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: session.user.id }),
      });
      const data = await res.json();
      pro = data.is_pro;
    }

    if (!pro && albums.length >= 3) {
      showToast("Free limit: 3 albums. Upgrade to Pro!", "error");
      return;
    }

    if (albums.some((a) => a.name === raw)) { input.value = ""; return; }
    albums.push({ name: raw });
    await chrome.storage.sync.set({ rlAlbums: albums });
    input.value = "";
    await refreshAlbumList();
  }

  // ── Post kaydet (album ile) ─────────────────────────────────────────

  async function saveWithTagsAndAlbums() {
    const result = await chrome.storage.sync.get("rlSavedPosts");
    const saved  = result.rlSavedPosts ?? [];
    const session = result.rlSession ?? null;

    // Pro kontrolü
    let pro = false;
    if (session) {
      const res = await fetch("http://localhost:3000/api/check-pro", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: session.user.id }),
      });
      const data = await res.json();
      pro = data.is_pro;
    }

    // Free limiti
    if (!pro && saved.length >= 10) {
      showToast("Free limit reached! Upgrade to Pro for unlimited saves.", "error");
      closeDrawer();
      return;
    }

    const existingIndex = saved.findIndex((p) => p.id === drawerPostData.id);
    const postToSave    = {
      ...drawerPostData,
      albums:  selectedAlbums,
      savedAt: Date.now(),
    };

    if (existingIndex >= 0) {
      saved[existingIndex] = postToSave;
    } else {
      saved.push(postToSave);
    }

    await chrome.storage.sync.set({ rlSavedPosts: saved });
    closeDrawer();
    showToast("Post saved!", "success");
  }

  // ── Drawer aç / kapat ─────────────────────────────────────────────────────

  function openDrawer() {
    const drawer   = document.getElementById("rl-drawer");
    const backdrop = document.getElementById("rl-backdrop");
    requestAnimationFrame(() => {
      drawer?.classList.add("rl-open");
      backdrop?.classList.add("rl-visible");
    });
  }

  function closeDrawer() {
    const drawer   = document.getElementById("rl-drawer");
    const backdrop = document.getElementById("rl-backdrop");
    drawer?.classList.remove("rl-open");
    backdrop?.classList.remove("rl-visible");
    setTimeout(() => {
      drawer?.remove();
      backdrop?.remove();
    }, 240);
  }

  // ── HTML escape ───────────────────────────────────────────────────────────

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // ── Screenshot modal (Faz 3'te gelecek) ─────────────────────────────────

function openScreenshotModal(postData, postElement) {
  const rect = postElement.getBoundingClientRect();

  chrome.runtime.sendMessage({ action: "CAPTURE_TAB" }, (res) => {
    if (!res?.dataUrl) { showToast("Screenshot failed", "error"); return; }

    const dpr = window.devicePixelRatio || 1;
    const img = new Image();
    img.src   = res.dataUrl;
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width  = rect.width  * dpr;
      canvas.height = rect.height * dpr;

      const ctx = canvas.getContext("2d");

      ctx.drawImage(
        img,
        rect.left * dpr,
        rect.top  * dpr,
        rect.width  * dpr,
        rect.height * dpr,
        0, 0,
        canvas.width,
        canvas.height
      );

      // Watermark
      const wSize = 20 * dpr;
      const wPadX = 30 * dpr;
      const wPadY = 50 * dpr;
      ctx.font          = `600 ${wSize}px -apple-system, sans-serif`;
      ctx.fillStyle     = "#ff683a";
      ctx.textAlign     = "right";
      ctx.textBaseline  = "bottom";
      ctx.fillText("RedditLens", canvas.width - wPadX, canvas.height - wPadY);

      showScreenshotPreview(canvas, postData.title);
    };
  });
}

  function showScreenshotPreview(canvas, title) {
    document.getElementById("rl-screenshot-backdrop")?.remove();

    const dataUrl  = canvas.toDataURL("image/png");
    const filename = `redditlens-${Date.now()}.png`;

    const backdrop = document.createElement("div");
    backdrop.id        = "rl-screenshot-backdrop";
    backdrop.className = "rl-screenshot-backdrop";
    backdrop.innerHTML = `
      <div class="rl-screenshot-modal">
        <div class="rl-screenshot-modal-header">
          <span class="rl-screenshot-modal-title">Screenshot Preview</span>
          <button class="rl-drawer-close" id="rl-sc-close">✕</button>
        </div>
        <img class="rl-screenshot-preview" src="${dataUrl}" alt="preview" />
        <div class="rl-screenshot-modal-footer">
          <button class="rl-screenshot-cancel" id="rl-sc-cancel">Cancel</button>
          <a class="rl-screenshot-download" id="rl-sc-download" href="${dataUrl}" download="${filename}">
            Download PNG
          </a>
        </div>
      </div>
    `;

    // Screenshot'ı kaydet
    (async () => {
      const result = await chrome.storage.local.get("rlScreenshots");
      const shots  = result.rlScreenshots ?? [];
      shots.push({
        id:      `sc_${Date.now()}`,
        dataUrl,
        title,
        savedAt: Date.now(),
      });
      // Son 50 screenshot'ı tut
      if (shots.length > 50) shots.splice(0, shots.length - 50);
      await chrome.storage.local.set({ rlScreenshots: shots });
    })();

    document.body.appendChild(backdrop);
    requestAnimationFrame(() => backdrop.classList.add("rl-visible"));

    const close = () => {
      backdrop.classList.remove("rl-visible");
      setTimeout(() => backdrop.remove(), 220);
    };

    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) close();
    });
    backdrop.querySelector("#rl-sc-close").addEventListener("click", close);
    backdrop.querySelector("#rl-sc-cancel").addEventListener("click", close);
  }

  // ── Toast bildirimi ───────────────────────────────────────────────────────
  // Kullanıcıya kısa süreli geri bildirim verir.

  function showToast(message, type = "success") {
    const existing = document.querySelector(".rl-toast");
    if (existing) existing.remove();

    const toast = document.createElement("div");
    toast.className = `rl-toast rl-toast-${type}`;
    toast.textContent = message;
    document.body.appendChild(toast);

    // Animasyon için kısa gecikme
    requestAnimationFrame(() => toast.classList.add("rl-toast-visible"));

    setTimeout(() => {
      toast.classList.remove("rl-toast-visible");
      setTimeout(() => toast.remove(), 300);
    }, 2500);
  }

  // ── Popup'a bildirim gönder ───────────────────────────────────────────────

  function notifyHiddenCount(count) {
    chrome.runtime.sendMessage({
      action:  "HIDDEN_COUNT_UPDATE",
      payload: count,
    }).catch(() => {}); // Popup kapalıysa hata vermeden geç
  }

  // ── MutationObserver — Infinite scroll ───────────────────────────────────
  // Reddit yeni postlar yüklediğinde (infinite scroll) filtreyi tekrar uygular.

  const observer = new MutationObserver(
    debounce(() => {
      applyFilters();
      observeNewPosts();
    }, 200)
  );

  function startObserving() {
    // Yeni Reddit: shreddit-feed veya ana içerik alanı
    // Eski Reddit: .listings-page veya #siteTable
    const feed = document.querySelector(
      "shreddit-feed, main, [data-scroller-first], .listings-page, #siteTable, #content"
    );

    if (feed) {
      observer.observe(feed, { childList: true, subtree: true });
      console.log("[RedditLens] Observer started on:", feed.tagName);
    } else {
      // Feed henüz yüklenmediyse 500ms sonra tekrar dene
      setTimeout(startObserving, 500);
    }
  }

  // ── Hover event'lerini yönet ──────────────────────────────────────────────
  // Her yeni yüklenen posta toolbar ekler.

  function observeNewPosts() {
    document.querySelectorAll(`${POST_SELECTORS}:not([data-rl-observed])`).forEach((post) => {
      post.setAttribute("data-rl-observed", "true");
      injectHoverToolbar(post);
    });
  }

  // ── Background'dan gelen mesajları dinle ──────────────────────────────────

  chrome.runtime.onMessage.addListener((message) => {
    switch (message.action) {
      case "PAGE_UPDATED":
        loadSettings().then(applyFilters);
        break;
      case "SETTINGS_UPDATED":
        settings = message.payload;
        applyFilters();
        break;
      case "DOWNLOAD_SCREENSHOT": {
        const a      = document.createElement("a");
        a.href       = message.dataUrl;
        a.download   = message.filename;
        a.click();
        break;
      }
    }
  });

  // ── Başlat ────────────────────────────────────────────────────────────────

  async function init() {
    await loadSettings();
    applyFilters();
    observeNewPosts();
    startObserving();
  }

  init();
})();
