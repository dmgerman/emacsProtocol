// Extracts the current ChatGPT conversation from the DOM.
// ChatGPT uses a virtualized list — messages are mounted and unmounted as you
// scroll in both directions. We scroll top-to-bottom collecting messages at
// each step, using data-message-id to deduplicate.

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function findScrollableAncestor(el) {
  let node = el.parentElement;
  while (node && node !== document.documentElement) {
    const oy = window.getComputedStyle(node).overflowY;
    if ((oy === "auto" || oy === "scroll") && node.scrollHeight > node.clientHeight) {
      return node;
    }
    node = node.parentElement;
  }
  return document.documentElement;
}

function collectVisible(map) {
  document.querySelectorAll("[data-message-author-role]").forEach((node) => {
    const id = node.getAttribute("data-message-id");
    if (!id || map.has(id)) return;
    const role = node.getAttribute("data-message-author-role");
    const html = node.innerHTML.trim();
    const text = node.innerText.trim();
    if (text) {
      map.set(id, { role, html, text });
    }
  });
}

async function scrollToLoadAll() {
  const firstMsg = document.querySelector("[data-message-author-role]");
  if (!firstMsg) return new Map();

  const container = findScrollableAncestor(firstMsg);
  const turns = new Map();

  // Scroll to top and collect.
  container.scrollTop = 0;
  await sleep(800);
  collectVisible(turns);

  // Scroll down until we reach the bottom, collecting at each step.
  let lastScrollTop = -1;
  while (true) {
    const { scrollTop, clientHeight, scrollHeight } = container;

    // Stop if we've reached the bottom or scroll position didn't change.
    if (scrollTop + clientHeight >= scrollHeight - 50) break;
    if (scrollTop === lastScrollTop) break;

    lastScrollTop = scrollTop;
    container.scrollTop += clientHeight * 0.8;
    await sleep(700);
    collectVisible(turns);
  }

  // One final collect at the bottom.
  await sleep(500);
  collectVisible(turns);

  return turns;
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === "extract-conversation") {
    scrollToLoadAll()
      .then((turnsMap) => {
        sendResponse({
          payload: {
            source: "chatgpt",
            url: location.href,
            title: document.title,
            turns: Array.from(turnsMap.values()),
          },
        });
      })
      .catch((err) => {
        console.error("chrome-server: scrollToLoadAll failed, falling back to visible turns:", err);
        // Fallback: extract whatever is currently visible.
        const turns = [];
        document.querySelectorAll("[data-message-author-role]").forEach((node) => {
          const role = node.getAttribute("data-message-author-role");
          const html = node.innerHTML.trim();
          const text = node.innerText.trim();
          if (text) turns.push({ role, html, text });
        });
        sendResponse({
          payload: { source: "chatgpt", url: location.href, title: document.title, turns },
        });
      });
    return true; // keep channel open for async response
  }
});
