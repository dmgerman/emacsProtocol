const status = document.getElementById("status");

function setStatus(msg) {
  status.textContent = msg;
}

function getActiveTab(cb) {
  chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => cb(tab));
}

// ── Capture (selection or empty) ─────────────────────────────────────────────

function sendCapture(msgType, successMsg) {
  getActiveTab((tab) => {
    chrome.scripting.executeScript(
      { target: { tabId: tab.id }, func: () => window.getSelection().toString() },
      ([result]) => {
        if (chrome.runtime.lastError) {
          setStatus(`Error: ${chrome.runtime.lastError.message}`);
          return;
        }
        const text = result?.result ?? "";
        chrome.runtime.sendMessage(
          { type: msgType, payload: { url: tab.url, title: tab.title, text } },
          (r) => setStatus(r?.ok ? successMsg : `Error: ${r?.error}`)
        );
      }
    );
  });
}

document.getElementById("btn-org-capture-selection").addEventListener("click", () => {
  setStatus("Capturing…");
  sendCapture("org-capture-payload", "Org-capture opened.");
});

document.getElementById("btn-org-roam-capture-selection").addEventListener("click", () => {
  setStatus("Capturing…");
  sendCapture("org-roam-capture-payload", "Org-roam-capture opened.");
});

// ── Page actions ─────────────────────────────────────────────────────────────

document.getElementById("btn-eww").addEventListener("click", () => {
  setStatus("Opening in eww…");
  getActiveTab((tab) => {
    chrome.runtime.sendMessage(
      { type: "eww-payload", payload: { url: tab.url, title: tab.title } },
      (r) => setStatus(r?.ok ? "Opened in eww." : `Error: ${r?.error}`)
    );
  });
});

document.getElementById("btn-save-page").addEventListener("click", () => {
  setStatus("Extracting page…");
  getActiveTab((tab) => {
    chrome.scripting.executeScript(
      {
        target: { tabId: tab.id },
        func: () => {
          const el = document.querySelector("main") ||
                     document.querySelector("article") ||
                     document.querySelector("[role='main']") ||
                     document.body;
          return { html: el.innerHTML.trim(), url: location.href, title: document.title };
        },
      },
      ([result]) => {
        if (chrome.runtime.lastError || !result?.result) {
          setStatus(`Error: ${chrome.runtime.lastError?.message ?? "could not extract page"}`);
          return;
        }
        chrome.runtime.sendMessage(
          { type: "save-page-payload", payload: result.result },
          (r) => setStatus(r?.ok ? "Page saved." : `Error: ${r?.error}`)
        );
      }
    );
  });
});

// ── ChatGPT ──────────────────────────────────────────────────────────────────

document.getElementById("btn-save-chatgpt").addEventListener("click", () => {
  setStatus("Saving…");
  getActiveTab((tab) => {
    if (!tab?.url?.startsWith("https://chatgpt.com")) {
      setStatus("Not a ChatGPT page.");
      return;
    }
    chrome.tabs.sendMessage(tab.id, { type: "extract-conversation" }, (reply) => {
      if (chrome.runtime.lastError || !reply) {
        const msg = chrome.runtime.lastError?.message ?? "";
        if (msg.includes("Receiving end does not exist") || msg.includes("Could not establish connection")) {
          setStatus("Could not extract conversation: the script injected into the page is not running. Please reload the ChatGPT tab and try again.");
        } else {
          setStatus(`Could not extract conversation: ${msg || "no response from content script"}`);
        }
        return;
      }
      chrome.runtime.sendMessage(
        { type: "save-chatgpt-payload", payload: reply.payload },
        (r) => setStatus(r?.ok ? "Conversation saved." : `Error: ${r?.error}`)
      );
    });
  });
});

// ── YouTube ───────────────────────────────────────────────────────────────────

document.getElementById("btn-youtube").addEventListener("click", () => {
  setStatus("Capturing video…");
  getActiveTab((tab) => {
    if (!tab?.url?.match(/youtube\.com|youtu\.be/)) {
      setStatus("Not a YouTube page.");
      return;
    }
    chrome.scripting.executeScript(
      { target: { tabId: tab.id }, func: () => window.getSelection().toString() },
      ([result]) => {
        if (chrome.runtime.lastError) {
          setStatus(`Error: ${chrome.runtime.lastError.message}`);
          return;
        }
        const text = result?.result ?? "";
        chrome.runtime.sendMessage(
          { type: "youtube-payload", payload: { url: tab.url, title: tab.title, text } },
          (r) => setStatus(r?.ok ? "Video captured." : `Error: ${r?.error}`)
        );
      }
    );
  });
});

document.getElementById("btn-youtube-transcript").addEventListener("click", () => {
  setStatus("Saving transcript…");
  getActiveTab((tab) => {
    if (!tab?.url?.match(/youtube\.com|youtu\.be/)) {
      setStatus("Not a YouTube page.");
      return;
    }
    chrome.runtime.sendMessage(
      { type: "youtube-transcript-payload", payload: { url: tab.url, title: tab.title } },
      (r) => setStatus(r?.ok ? "Transcript saved." : `Error: ${r?.error}`)
    );
  });
});
