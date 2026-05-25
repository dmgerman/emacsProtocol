const EMACS_URL = "http://localhost:9129";

const BUILTIN_RAISE_DEFAULTS = {
  "org-capture":        true,
  "org-roam-capture":   true,
  "eww":                true,
  "save-page":          false,
  "save-chatgpt":       false,
  "youtube":            false,
  "youtube-transcript": false,
};

// ── Helpers ──────────────────────────────────────────────────────────────────

async function postToEmacs(endpoint, payload) {
  const response = await fetch(`${EMACS_URL}/${endpoint}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ version: 1, payload }),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Emacs returned ${response.status}: ${text}`);
  }
  try {
    return await response.json();
  } catch (e) {
    throw new Error(`Emacs returned invalid JSON: ${e.message}`);
  }
}

function notify(message) {
  chrome.notifications.create({
    type: "basic",
    iconUrl: "icon48.png",
    title: "Emacs Protocol",
    message,
  });
}

let badgeTimer = null;

function badge(text, color, durationMs = 3000) {
  if (badgeTimer) clearTimeout(badgeTimer);
  chrome.action.setBadgeText({ text });
  chrome.action.setBadgeBackgroundColor({ color });
  badgeTimer = setTimeout(() => {
    chrome.action.setBadgeText({ text: "" });
    badgeTimer = null;
  }, durationMs);
}

function badgeOk()            { badge("✓", "#4a4"); }
function badgeError(message)  { badge("!", "#c33", 5000); notify(message); }

function getRaise(settings, actionId) {
  const overrides = settings.raise ?? {};
  return actionId in overrides ? overrides[actionId] : (BUILTIN_RAISE_DEFAULTS[actionId] ?? false);
}

function extractMainContent(tabId) {
  return chrome.scripting.executeScript({
    target: { tabId },
    func: () => {
      const el = document.querySelector("main") ||
                 document.querySelector("article") ||
                 document.querySelector("[role='main']") ||
                 document.body;
      return { html: el.innerHTML.trim(), url: location.href, title: document.title };
    },
  }).then(([result]) => {
    if (!result?.result) throw new Error("Could not extract page content");
    return result.result;
  });
}

// ── Context menu ─────────────────────────────────────────────────────────────

function setupContextMenus(settings) {
  const custom = settings.customEndpoints ?? [];
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: "org-capture-selection",      title: "Emacs: org-capture from selection",       contexts: ["selection"] });
    chrome.contextMenus.create({ id: "org-roam-capture-selection", title: "Emacs: org-roam-capture from selection",  contexts: ["selection"] });
    chrome.contextMenus.create({ id: "eww-page",                   title: "Emacs: open in eww",                      contexts: ["page"] });
    chrome.contextMenus.create({ id: "save-page",                  title: "Emacs: save page",                        contexts: ["page"] });
    chrome.contextMenus.create({ id: "save-chatgpt",               title: "Emacs: save ChatGPT conversation",        contexts: ["page"], documentUrlPatterns: ["https://chatgpt.com/*"] });
    chrome.contextMenus.create({ id: "youtube",                    title: "Emacs: add video for later",              contexts: ["page"], documentUrlPatterns: ["https://www.youtube.com/*", "https://youtu.be/*"] });
    chrome.contextMenus.create({ id: "youtube-transcript",         title: "Emacs: save transcript",                  contexts: ["page"], documentUrlPatterns: ["https://www.youtube.com/*", "https://youtu.be/*"] });
    custom.forEach((ep) => {
      const contexts = ep.source === "selection" ? ["selection"] : ["page"];
      chrome.contextMenus.create({ id: ep.id, title: `Emacs: ${ep.label}`, contexts });
    });
  });
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get(["raise", "customEndpoints"], setupContextMenus);
});

chrome.storage.onChanged.addListener(() => {
  chrome.storage.local.get(["raise", "customEndpoints"], setupContextMenus);
});

// ── Action dispatcher ─────────────────────────────────────────────────────────

function dispatchAction(actionId, tab, settings, selectionText) {
  const raise = getRaise(settings, actionId);

  const withSelection = (cb) => {
    if (selectionText !== undefined) {
      cb(selectionText);
    } else {
      chrome.scripting.executeScript(
        { target: { tabId: tab.id }, func: () => window.getSelection().toString() },
        ([result]) => cb(result?.result ?? "")
      );
    }
  };

  switch (actionId) {
    case "org-capture":
      withSelection((text) =>
        postToEmacs("org-capture", { url: tab.url, title: tab.title, text, raise })
          .then(() => badgeOk())
          .catch((e) => badgeError(`Org-capture: ${e.message}`))
      );
      break;
    case "org-roam-capture":
      withSelection((text) =>
        postToEmacs("org-roam-capture", { url: tab.url, title: tab.title, text, raise })
          .then(() => badgeOk())
          .catch((e) => badgeError(`Org-roam-capture: ${e.message}`))
      );
      break;
    case "eww":
      postToEmacs("eww", { url: tab.url, title: tab.title, raise })
        .then(() => badgeOk())
        .catch((e) => badgeError(`eww: ${e.message}`));
      break;
    case "save-page":
      extractMainContent(tab.id)
        .then((payload) => postToEmacs("save-page", { ...payload, raise }))
        .then(() => badgeOk())
        .catch((e) => badgeError(`Save page: ${e.message}`));
      break;
    case "save-chatgpt":
      captureCurrentChatGPT(tab, raise);
      break;
    case "youtube":
      withSelection((text) =>
        postToEmacs("youtube", { url: tab.url, title: tab.title, text, raise })
          .then(() => badgeOk())
          .catch((e) => badgeError(`Add video: ${e.message}`))
      );
      break;
    case "youtube-transcript":
      postToEmacs("youtube-transcript", { url: tab.url, title: tab.title, raise })
        .then(() => badgeOk())
        .catch((e) => badgeError(`Save transcript: ${e.message}`));
      break;
  }
}

// ── Context menu clicks ───────────────────────────────────────────────────────

chrome.contextMenus.onClicked.addListener((info, tab) => {
  chrome.storage.local.get(["raise", "customEndpoints"], (settings) => {
    const menuToAction = {
      "org-capture-selection":      "org-capture",
      "org-roam-capture-selection": "org-roam-capture",
      "eww-page":                   "eww",
      "save-page":                  "save-page",
      "save-chatgpt":               "save-chatgpt",
      "youtube":                    "youtube",
      "youtube-transcript":         "youtube-transcript",
    };
    const actionId = menuToAction[info.menuItemId];
    if (actionId) {
      dispatchAction(actionId, tab, settings, info.selectionText);
      return;
    }

    // Custom endpoints
    const ep = (settings.customEndpoints ?? []).find((e) => e.id === info.menuItemId);
    if (ep) handleCustomEndpoint(ep, info, tab);
  });
});

// ── Keyboard shortcuts ────────────────────────────────────────────────────────

chrome.commands.onCommand.addListener((command) => {
  chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
    if (!tab) return;
    chrome.storage.local.get(["raise", "customEndpoints"], (settings) => {
      dispatchAction(command, tab, settings);
    });
  });
});

function handleCustomEndpoint(ep, info, tab) {
  if (ep.source === "selection") {
    postToEmacs(ep.path, { url: tab.url, title: tab.title, text: info.selectionText ?? "", raise: ep.raise })
      .then(() => badgeOk())
      .catch((e) => badgeError(`${ep.label}: ${e.message}`));
  } else if (ep.source === "page") {
    extractMainContent(tab.id)
      .then((payload) => postToEmacs(ep.path, { ...payload, raise: ep.raise }))
      .then(() => badgeOk())
      .catch((e) => badgeError(`${ep.label}: ${e.message}`));
  } else if (ep.source === "url") {
    postToEmacs(ep.path, { url: tab.url, title: tab.title, raise: ep.raise })
      .then(() => badgeOk())
      .catch((e) => badgeError(`${ep.label}: ${e.message}`));
  }
}

// ── Messages from popup ──────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  chrome.storage.local.get(["raise", "customEndpoints"], (settings) => {
    if (msg.type === "org-capture-payload") {
      postToEmacs("org-capture", { ...msg.payload, raise: getRaise(settings, "org-capture") })
        .then(() => { notify("Org-capture opened in Emacs."); sendResponse({ ok: true }); })
        .catch((e) => { notify(`Error: ${e.message}`); sendResponse({ ok: false, error: e.message }); });
    }
    if (msg.type === "org-roam-capture-payload") {
      postToEmacs("org-roam-capture", { ...msg.payload, raise: getRaise(settings, "org-roam-capture") })
        .then(() => { notify("Org-roam-capture opened in Emacs."); sendResponse({ ok: true }); })
        .catch((e) => { notify(`Error: ${e.message}`); sendResponse({ ok: false, error: e.message }); });
    }
    if (msg.type === "eww-payload") {
      postToEmacs("eww", { ...msg.payload, raise: getRaise(settings, "eww") })
        .then(() => { notify("Opened in eww."); sendResponse({ ok: true }); })
        .catch((e) => { notify(`Error: ${e.message}`); sendResponse({ ok: false, error: e.message }); });
    }
    if (msg.type === "save-page-payload") {
      postToEmacs("save-page", { ...msg.payload, raise: getRaise(settings, "save-page") })
        .then((r) => { notify(`Saved: ${r.message}`); sendResponse({ ok: true }); })
        .catch((e) => { notify(`Error: ${e.message}`); sendResponse({ ok: false, error: e.message }); });
    }
    if (msg.type === "save-chatgpt-payload") {
      postToEmacs("chatgpt", { ...msg.payload, raise: getRaise(settings, "save-chatgpt") })
        .then((r) => { notify(`Saved: ${r.message}`); sendResponse({ ok: true }); })
        .catch((e) => { notify(`Error: ${e.message}`); sendResponse({ ok: false, error: e.message }); });
    }
    if (msg.type === "youtube-payload") {
      postToEmacs("youtube", { ...msg.payload, raise: getRaise(settings, "youtube") })
        .then(() => { notify("Video captured."); sendResponse({ ok: true }); })
        .catch((e) => { notify(`Error: ${e.message}`); sendResponse({ ok: false, error: e.message }); });
    }
    if (msg.type === "youtube-transcript-payload") {
      postToEmacs("youtube-transcript", { ...msg.payload, raise: getRaise(settings, "youtube-transcript") })
        .then(() => { notify("Transcript saved."); sendResponse({ ok: true }); })
        .catch((e) => { notify(`Error: ${e.message}`); sendResponse({ ok: false, error: e.message }); });
    }
  });
  return true;
});

// ── ChatGPT capture ──────────────────────────────────────────────────────────

function captureCurrentChatGPT(tab, raise) {
  chrome.tabs.sendMessage(tab.id, { type: "extract-conversation" }, (reply) => {
    if (chrome.runtime.lastError || !reply) {
      badgeError(`Could not extract conversation: ${chrome.runtime.lastError?.message ?? "no reply"}`);
      return;
    }
    postToEmacs("chatgpt", { ...reply.payload, raise })
      .then(() => badgeOk())
      .catch((e) => badgeError(`Save ChatGPT: ${e.message}`));
  });
}
