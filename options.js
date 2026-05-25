const BUILTIN_ACTIONS = [
  { id: "org-capture",        label: "Org-capture from selection" },
  { id: "org-roam-capture",   label: "Org-roam-capture from selection" },
  { id: "eww",                label: "Open in eww" },
  { id: "save-page",          label: "Save page" },
  { id: "save-chatgpt",       label: "Save ChatGPT conversation" },
  { id: "youtube",            label: "Add YouTube video for later" },
  { id: "youtube-transcript", label: "Save YouTube transcript" },
];

const BUILTIN_RAISE_DEFAULTS = {
  "org-capture":        true,
  "org-roam-capture":   true,
  "eww":                true,
  "save-page":          false,
  "save-chatgpt":       false,
  "youtube":            false,
  "youtube-transcript": false,
};

const SOURCE_LABELS = { selection: "selection", page: "full page", url: "URL only" };

function setStatus(msg) {
  document.getElementById("status").textContent = msg;
  setTimeout(() => { document.getElementById("status").textContent = ""; }, 2000);
}

// ── Keyboard shortcuts ────────────────────────────────────────────────────────

function renderHotkeys() {
  chrome.commands.getAll((commands) => {
    const tbody = document.querySelector("#hotkeys-table tbody");
    tbody.innerHTML = "";
    commands.forEach((cmd) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${cmd.description || cmd.name}</td>
        <td>${cmd.shortcut || "<em style='color:#aaa'>not set</em>"}</td>
      `;
      tbody.appendChild(tr);
    });
  });
}

document.getElementById("btn-open-shortcuts").addEventListener("click", () => {
  chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
});

// ── Load and render ───────────────────────────────────────────────────────────

function loadSettings() {
  chrome.storage.local.get(["raise", "customEndpoints"], (data) => {
    const raise   = { ...BUILTIN_RAISE_DEFAULTS, ...(data.raise ?? {}) };
    const custom  = data.customEndpoints ?? [];
    renderHotkeys();
    renderBuiltins(raise);
    renderCustom(custom);
  });
}

function renderBuiltins(raise) {
  const tbody = document.querySelector("#builtin-table tbody");
  tbody.innerHTML = "";
  BUILTIN_ACTIONS.forEach((action) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${action.label}</td>
      <td><input type="checkbox" data-id="${action.id}" ${raise[action.id] ? "checked" : ""}></td>
    `;
    tbody.appendChild(tr);
  });
  tbody.querySelectorAll("input[type=checkbox]").forEach((cb) => {
    cb.addEventListener("change", saveBuiltinRaise);
  });
}

function saveBuiltinRaise() {
  const raise = {};
  document.querySelectorAll("#builtin-table input[type=checkbox]").forEach((cb) => {
    raise[cb.dataset.id] = cb.checked;
  });
  chrome.storage.local.set({ raise }, () => setStatus("Saved."));
}

function renderCustom(endpoints) {
  const list = document.getElementById("custom-list");
  list.innerHTML = "";
  if (endpoints.length === 0) {
    list.innerHTML = "<div class='empty'>No custom endpoints.</div>";
    return;
  }
  endpoints.forEach((ep) => {
    const div = document.createElement("div");
    div.className = "custom-item";
    div.innerHTML = `
      <span>
        <strong>${ep.label}</strong>
        → <code>/${ep.path}</code>
        <span class="meta">${SOURCE_LABELS[ep.source] ?? ep.source}${ep.raise ? " · raise" : ""}</span>
      </span>
      <button class="del" data-id="${ep.id}">Delete</button>
    `;
    div.querySelector("button").addEventListener("click", () => deleteCustom(ep.id));
    list.appendChild(div);
  });
}

// ── Add / delete custom endpoints ─────────────────────────────────────────────

function deleteCustom(id) {
  chrome.storage.local.get("customEndpoints", (data) => {
    const endpoints = (data.customEndpoints ?? []).filter((ep) => ep.id !== id);
    chrome.storage.local.set({ customEndpoints: endpoints }, () => {
      setStatus("Deleted.");
      loadSettings();
    });
  });
}

document.getElementById("add-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const label  = document.getElementById("new-label").value.trim();
  const path   = document.getElementById("new-path").value.trim().replace(/^\//, "");
  const source = document.getElementById("new-source").value;
  const raise  = document.getElementById("new-raise").checked;

  if (!label || !path) return;

  const id = `custom-${Date.now()}`;
  chrome.storage.local.get("customEndpoints", (data) => {
    const endpoints = [...(data.customEndpoints ?? []), { id, label, path, source, raise }];
    chrome.storage.local.set({ customEndpoints: endpoints }, () => {
      document.getElementById("new-label").value = "";
      document.getElementById("new-path").value  = "";
      document.getElementById("new-raise").checked = false;
      setStatus("Added.");
      loadSettings();
    });
  });
});

loadSettings();
