# 🔴 RedditLens

<div align="center">

![Version](https://img.shields.io/badge/Version-2.1.1-FF4500?style=for-the-badge)
![Manifest](https://img.shields.io/badge/Manifest-V3-4A90D9?style=for-the-badge&logo=googlechrome&logoColor=white)
![Platform](https://img.shields.io/badge/Platform-Chrome-34A853?style=for-the-badge&logo=googlechrome&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-22C55E?style=for-the-badge)

**A powerful Chrome extension to filter, save, and manage your Reddit feed.**  
Block by content type · Hide keywords & subreddits · Save posts to albums · Screenshot any post

[Features](#-features) · [Installation](#-installation) · [How It Works](#-how-it-works) · [Architecture](#-architecture) · [Privacy](#-privacy)

</div>

---

## 📖 Overview

RedditLens gives you full control over your Reddit feed without touching Reddit's settings. It injects directly into Reddit pages, hides unwanted content in real time, and adds a lightweight toolbar on every post for saving and sharing.

Works on both **new Reddit** (`shreddit-post`) and **old Reddit** (`.thing.link`).

---

## ✨ Features

### 🎛️ Feed Filtering
- **Content type filter** — individually toggle Video & GIF, Image & Gallery, Text & Other posts
- **Keyword blocking** — hide any post whose title or subreddit contains a blocked word
- **Subreddit blocking** — block entire subreddits by name
- **Minimum score** — hide posts below a custom upvote threshold (0 → 50k+, non-linear slider)

### 🔖 Post Saving
- **Save posts** directly from any Reddit page via hover toolbar
- **Album system** — create named albums and organize saved posts
- **By Album view** — filter saved posts by album in the popup
- Saved posts persist via `chrome.storage.sync`

### 📸 Screenshots
- **Crop & capture** any post as a PNG — uses `captureVisibleTab` + Canvas cropping
- **RedditLens watermark** applied automatically
- **Preview modal** before downloading
- **Gallery tab** in popup — copy to clipboard or re-download
- Last 50 screenshots stored in `chrome.storage.local`

### ⚙️ General
- **Enable/disable toggle** — pause all filters without losing settings
- **Settings persist** across sessions via `chrome.storage.sync`
- **Zero external dependencies** — pure vanilla JS + CSS

---

## 🚀 Installation

### From Source (Developer Mode)

1. Clone or download this repository
   ```bash
   git clone https://github.com/your-username/redditlens.git
   ```

2. Open Chrome and navigate to `chrome://extensions/`

3. Enable **Developer mode** (top right toggle)

4. Click **Load unpacked** and select the project folder

5. Navigate to any Reddit page — RedditLens is now active

### From Chrome Web Store

> *Coming soon*

---

## 🎮 Usage

### Popup

Click the RedditLens icon in your toolbar to open the popup.

| Tab | What it does |
|-----|-------------|
| **Filters** | Set content type, keywords, subreddits, minimum score |
| **Saved** | Browse and manage saved posts (All / By Album view) |
| **Screenshots** | Gallery of captured post images |
| **Settings** | Enable/disable toggle, donate link |

Click **Apply filters** to push settings to the active tab instantly.

### On-Page Toolbar

Hover over any Reddit post to reveal two action buttons:

| Button | Action |
|--------|--------|
| **Save** | Opens album picker drawer — select albums and save post |
| **Share** | Captures a cropped screenshot of the post with preview modal |

---

## 🔧 How It Works

### Filtering Pipeline

```
Page load / infinite scroll mutation
        ↓
MutationObserver fires (debounced 200ms)
        ↓
applyFilters() scans all matching posts
        ↓
evaluatePost() checks:
  1. Content type  → settings.filters[postType]
  2. Keywords      → title + subreddit contains blocked word?
  3. Subreddits    → subreddit-name in blockedSubreddits?
  4. Min score     → score < settings.minScore?
        ↓
Match → data-rl-hidden="true" (display: none via CSS)
No match → attribute removed (post visible)
```

### Post Type Detection

RedditLens reads the `post-type` attribute on `shreddit-post` elements (new Reddit) and maps them:

| Reddit attribute | RedditLens type |
|-----------------|-----------------|
| `video`, `crosspost` | `video` |
| `image`, `gallery` | `image` |
| `text`, `customPost` | `text` |

### Screenshot Capture

```
User clicks "Share"
        ↓
Content script → background: CAPTURE_TAB
        ↓
background: captureVisibleTab() → base64 PNG of full viewport
        ↓
Content script: Canvas crops to post's getBoundingClientRect()
        ↓
DPR scaling applied (retina support)
        ↓
Watermark drawn → preview modal shown
        ↓
User downloads / stored in chrome.storage.local
```

---

## 🏗️ Architecture

```
redditlens/
├── manifest.json                 # MV3 manifest — permissions, CSP, content scripts
│
├── background/
│   └── background.js             # Service worker
│                                 # Handles: GET_SETTINGS, SAVE_SETTINGS,
│                                 #          TOGGLE_ENABLED, CAPTURE_TAB
│                                 # Notifies content script on tab navigation
│
├── content/
│   ├── content.js                # Injected into reddit.com
│   │                             # DOM filtering, MutationObserver,
│   │                             # hover toolbar, drawer, screenshot modal
│   └── content.css               # Toolbar, drawer, toast, screenshot modal styles
│
├── popup/
│   ├── popup.html                # 4-tab popup UI
│   ├── popup.css                 # Full popup styling
│   └── popup.js                  # Settings load/save, tab switching,
│                                 # saved posts rendering, screenshot gallery
│
└── icons/
    ├── icon16.png
    ├── icon48.png
    ├── icon128.png
    ├── video.png                 # Content type chip icon
    ├── image.png                 # Content type chip icon
    └── text.png                  # Content type chip icon
```

---

## 💾 Storage Schema

| Key | Storage | Type | Description |
|-----|---------|------|-------------|
| `rlSettings` | `sync` | Object | All filter settings |
| `rlSavedPosts` | `sync` | Array | Saved post objects |
| `rlAlbums` | `sync` | Array | Album list `[{ name }]` |
| `rlScreenshots` | `local` | Array | Screenshot objects (max 50) |

### `rlSettings` shape

```json
{
  "filters": {
    "video": true,
    "image": true,
    "text": true
  },
  "blockedKeywords": ["spoiler", "rant"],
  "blockedSubreddits": ["worldnews"],
  "minScore": 100,
  "enabled": true
}
```

---

## 📡 Message API

Messages pass between popup ↔ background ↔ content script via `chrome.runtime.sendMessage`.

| Action | Direction | Payload | Description |
|--------|-----------|---------|-------------|
| `GET_SETTINGS` | → background | — | Fetch current settings |
| `SAVE_SETTINGS` | → background | `rlSettings` | Persist settings |
| `TOGGLE_ENABLED` | → background | — | Flip enabled state |
| `CAPTURE_TAB` | → background | — | Screenshot visible tab |
| `SETTINGS_UPDATED` | → content | `rlSettings` | Re-apply filters immediately |
| `PAGE_UPDATED` | → content | — | Tab navigated, re-run filters |
| `HIDDEN_COUNT_UPDATE` | → popup | `count` | Update footer counter |
| `DOWNLOAD_SCREENSHOT` | → content | `dataUrl`, `filename` | Trigger PNG download |

---

## 🔒 Privacy

- **No data leaves your browser** — all storage is local (`chrome.storage.sync` syncs across your own Chrome profile via your Google account)
- **No analytics, no tracking, no remote requests**
- `activeTab` permission is used only for screenshot capture
- `tabs` permission is used only to send messages to the active Reddit tab

---

## 🤝 Contributing

Pull requests are welcome. For major changes, please open an issue first.

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/new-filter`)
3. Commit your changes (`git commit -m 'Add: new filter type'`)
4. Push to the branch (`git push origin feature/new-filter`)
5. Open a Pull Request

---

## 📄 License

Distributed under the MIT License. See `LICENSE` for more information.

---

<div align="center">

**Built with ❤️ for a cleaner Reddit experience**

</div>
