// ─────────────────────────────────────────────
//  RedditLens — Background Service Worker
//  Arka planda çalışır, sayfa açık olmasa da aktiftir.
// ─────────────────────────────────────────────

// ── İlk kurulum ───────────────────────────────────────────────────────────────
// Eklenti yüklendiğinde varsayılan ayarları storage'a yaz.
// "install" — ilk kurulum, "update" — eklenti güncellendi

chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason === "install") {
    const defaults = {
      filters: {
        video: true,
        image: true,
        text:  true,
      },
      blockedKeywords: [],
      minScore: 0,
      enabled: true,
    };

    await chrome.storage.sync.set({ rlSettings: defaults });
    console.log("[RedditLens] Installed. Default settings written.");
  }

  if (details.reason === "update") {
    console.log(`[RedditLens] Updated to v${chrome.runtime.getManifest().version}`);
  }
});

// ── Content script ile mesajlaşma ────────────────────────────────────────────
// Popup veya content script bir mesaj gönderince burada yakalanır.
// "action" alanına göre ne yapılacağına karar verilir.

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  switch (message.action) {

    // Ayarları getir
    case "GET_SETTINGS": {
      chrome.storage.sync.get("rlSettings", (data) => {
        sendResponse({ success: true, data: data.rlSettings });
      });
      return true; // async response için gerekli
    }

    // Ayarları güncelle
    case "SAVE_SETTINGS": {
      chrome.storage.sync.set({ rlSettings: message.payload }, () => {
        sendResponse({ success: true });
      });
      return true;
    }

    // Eklentiyi aç/kapat
    case "TOGGLE_ENABLED": {
      chrome.storage.sync.get("rlSettings", (data) => {
        const settings = data.rlSettings ?? {};
        settings.enabled = !settings.enabled;
        chrome.storage.sync.set({ rlSettings: settings }, () => {
          sendResponse({ success: true, enabled: settings.enabled });
        });
      });
      return true;
    }

    case "CAPTURE_TAB": {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (!tabs[0]) {
          sendResponse({ success: false, dataUrl: null });
          return;
        }
        chrome.tabs.captureVisibleTab(tabs[0].windowId, { format: "png" }, (dataUrl) => {
          if (chrome.runtime.lastError) {
            console.error("[RedditLens] captureVisibleTab error:", chrome.runtime.lastError.message);
            sendResponse({ success: false, dataUrl: null });
          } else {
            sendResponse({ success: true, dataUrl });
          }
        });
      });
      return true;
    }

    default:
      sendResponse({ success: false, error: "Unknown action" });
  }
});

// ── Sekme güncellenince content script'e haber ver ───────────────────────────
// Kullanıcı Reddit'te farklı bir sayfaya geçince filtrelerin yeniden
// uygulanması gerekir.

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  const isReddit = tab.url?.includes("reddit.com");
  const isComplete = changeInfo.status === "complete";

  if (isReddit && isComplete) {
    chrome.tabs.sendMessage(tabId, { action: "PAGE_UPDATED" }).catch(() => {
      // Content script henüz hazır değilse sessizce geç
    });
  }
});
