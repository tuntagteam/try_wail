import "./style.css";
import { DeckService } from "../bindings/bytedeck";

import layoutDashboardIcon from "lucide-static/icons/layout-dashboard.svg?raw";
import terminalIcon from "lucide-static/icons/terminal.svg?raw";
import fileTextIcon from "lucide-static/icons/file-text.svg?raw";
import historyIcon from "lucide-static/icons/history.svg?raw";
import lockKeyholeIcon from "lucide-static/icons/lock-keyhole.svg?raw";
import trash2Icon from "lucide-static/icons/trash-2.svg?raw";
import hammerIcon from "lucide-static/icons/hammer.svg?raw";
import boxesIcon from "lucide-static/icons/boxes.svg?raw";
import hardDriveIcon from "lucide-static/icons/hard-drive.svg?raw";
import listChecksIcon from "lucide-static/icons/list-checks.svg?raw";
import arrowRightIcon from "lucide-static/icons/arrow-right.svg?raw";
import loaderCircleIcon from "lucide-static/icons/loader-circle.svg?raw";
import scanLineIcon from "lucide-static/icons/scan-line.svg?raw";
import chevronRightIcon from "lucide-static/icons/chevron-right.svg?raw";
import triangleAlertIcon from "lucide-static/icons/triangle-alert.svg?raw";
import circleCheckIcon from "lucide-static/icons/circle-check.svg?raw";

const icons = {
  "layout-dashboard": layoutDashboardIcon,
  "terminal": terminalIcon,
  "file-text": fileTextIcon,
  "history": historyIcon,
  "lock-keyhole": lockKeyholeIcon,
  "trash-2": trash2Icon,
  "hammer": hammerIcon,
  "boxes": boxesIcon,
  "hard-drive": hardDriveIcon,
  "list-checks": listChecksIcon,
  "arrow-right": arrowRightIcon,
  "loader-circle": loaderCircleIcon,
  "scan-line": scanLineIcon,
  "chevron-right": chevronRightIcon,
  "triangle-alert": triangleAlertIcon,
  "circle-check": circleCheckIcon,
};
const view = document.querySelector("#main-view");
const status = document.querySelector("#status");
const dialog = document.querySelector("#confirm-dialog");
const desktop = Boolean(window._wails?.environment);
document.body.classList.toggle("desktop", desktop);

const sources = {
  xcode: { title: "Xcode Build Data", detail: "DerivedData and build indexes", icon: "hammer", tint: "amber" },
  javascript: { title: "JavaScript Caches", detail: "npm and Yarn package caches", icon: "boxes", tint: "sage" },
  go: { title: "Go Build Cache", detail: "Compiled Go build artifacts", icon: "terminal", tint: "blue" },
  reports: { title: "Diagnostic Reports", detail: "Crash reports at least seven days old", icon: "file-text", tint: "clay" },
};

const state = {
  page: "overview",
  scan: null,
  drive: null,
  busy: null,
  filter: "all",
  selected: new Set(),
  activity: [],
  notices: [],
};

const previewItems = [
  { id: "1", category: "xcode", name: "Studio-builds", path: "~/Library/Developer/Xcode/DerivedData/Studio-builds", bytes: 3_280_000_000 },
  { id: "2", category: "javascript", name: "content-v2", path: "~/.npm/_cacache/content-v2", bytes: 735_000_000 },
  { id: "3", category: "go", name: "a9", path: "~/Library/Caches/go-build/a9", bytes: 181_000_000 },
  { id: "4", category: "reports", name: "Studio.ips", path: "~/Library/Logs/DiagnosticReports/Studio.ips", bytes: 14_000_000 },
];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const api = desktop ? DeckService : {
  async Storage() { return { total: 512e9, available: 184.7e9 }; },
  async Scan() {
    await wait(650);
    return { id: "preview", items: [...previewItems], warnings: [] };
  },
  async MoveToTrash(_id, ids) {
    await wait(300);
    const matches = previewItems.filter((item) => ids.includes(item.id));
    for (const item of matches) previewItems.splice(previewItems.indexOf(item), 1);
    return { moved: matches.length, bytes: byteTotal(matches), errors: [] };
  },
};

function icon(name) {
  return (icons[name] ?? "").replace("<svg", '<svg aria-hidden="true"');
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

function size(bytes, digits = 1) {
  const unit = bytes >= 1e9 ? ["GB", 1e9] : bytes >= 1e6 ? ["MB", 1e6] : bytes >= 1e3 ? ["KB", 1e3] : ["B", 1];
  return `${(bytes / unit[1]).toLocaleString("en-US", { maximumFractionDigits: digits })} ${unit[0]}`;
}

function byteTotal(items) {
  return items.reduce((sum, item) => sum + item.bytes, 0);
}

function candidates() {
  return state.scan?.items ?? [];
}

function drivePanel() {
  const drive = state.drive;
  const percent = drive?.total ? Math.min(100, Math.max(0, (1 - drive.available / drive.total) * 100)) : 0;
  return `<div class="drive">
    <div class="drive-top"><span>${icon("hard-drive")} HOME VOLUME</span><strong>${drive ? size(drive.available) + " free" : "—"}</strong></div>
    <div class="drive-track" role="meter" aria-label="Home volume used" aria-valuenow="${Math.round(percent)}" aria-valuemin="0" aria-valuemax="100" ${drive ? "" : "hidden"}><span style="width:${percent}%"></span></div>
  </div>`;
}

function hero() {
  const count = candidates().length;
  const scanning = state.busy === "scan";
  const display = scanning ? "SCANNING" : state.scan ? (count ? "SCAN COMPLETE" : "ALL CLEAR") : "STANDBY";
  return `<section class="scanner ${scanning ? "is-scanning" : ""}" aria-label="Disk scanner">
    <span class="screw tl" aria-hidden="true"></span><span class="screw tr" aria-hidden="true"></span>
    <span class="screw bl" aria-hidden="true"></span><span class="screw br" aria-hidden="true"></span>
    <div class="scanner-copy">
      <div class="scanner-label"><span></span> STORAGE SCANNER</div>
      <h2>${state.scan && !scanning ? (count ? "Ready to review." : "All clear.") : "Disk maintenance"}</h2>
      <p>${state.scan && !scanning
        ? (count ? `${count} ${count === 1 ? "item" : "items"} across your cleanup targets.` : "No cleanup candidates found in the scanned locations.")
        : "Check developer caches and diagnostic reports from one console."}</p>
      <div class="scanner-actions">
        <button class="hardware-key key-ivory" data-action="${state.scan && count && !scanning ? "review" : "scan"}" ${state.busy ? "disabled" : ""}>
          <span class="key-face">${icon(scanning ? "loader-circle" : state.scan && count ? "list-checks" : "scan-line")}
            ${scanning ? "Scanning…" : state.scan && count ? "Review scan" : state.scan ? "Scan again" : "Scan disk"}</span>
        </button>
        <button class="hardware-key key-orange" data-action="caches" ${state.busy ? "disabled" : ""}>
          <span class="key-face">${icon("trash-2")} Clear caches</span>
        </button>
      </div>
    </div>
    <div class="monitor">
      <div class="screen">
        <div class="screen-scale" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>
        <div class="radar" aria-hidden="true">
          <div class="radar-grid"></div><div class="radar-sweep"></div>
          <i class="radar-center"></i><i class="blip a"></i><i class="blip b"></i><i class="blip c"></i>
        </div>
        <div class="readout">
          <span>SCAN OUTPUT</span>
          <strong>${state.scan && !scanning ? size(byteTotal(candidates()), 2) : "—"}</strong>
          <small>EST. CANDIDATE SIZE</small>
        </div>
        <span class="screen-state"><i></i> ${display}</span>
      </div>
    </div>
  </section>`;
}

function sourceCards(categories) {
  return `<div class="source-grid">${categories.map((key) => {
    const source = sources[key];
    const bytes = byteTotal(candidates().filter((item) => item.category === key));
    return `<button type="button" class="source-card" data-source="${key}" ${state.busy ? "disabled" : ""}>
      <span class="source-icon ${source.tint}">${icon(source.icon)}</span>
      <span class="source-copy"><strong>${source.title}</strong><small>${source.detail}</small></span>
      <span class="source-end">${state.scan ? `<b>${size(bytes)}</b>` : ""}${icon("chevron-right")}</span>
    </button>`;
  }).join("")}</div>`;
}

function notices() {
  const messages = [...state.notices, ...(state.scan?.warnings ?? [])];
  return messages.length ? `<aside class="notice" role="status">${icon("triangle-alert")}<ul>${messages.map((entry) => `<li>${escapeHTML(entry)}</li>`).join("")}</ul></aside>` : "";
}

function heading(kicker, title, detail, side = "") {
  return `<header class="page-heading">
    <div><div class="eyebrow">${kicker}</div><h1 tabindex="-1">${title}</h1><p>${detail}</p></div>${side}
  </header>`;
}

function overview() {
  return `${heading("CONTROL PANEL", "Disk overview", "A cleanup console for your development machine.", drivePanel())}
    ${hero()}${notices()}
    <section class="sources" aria-labelledby="targets-heading">
      <div class="section-heading"><h2 id="targets-heading">Cleanup targets</h2><span>4 TARGET GROUPS</span></div>
      ${sourceCards(Object.keys(sources))}
    </section>`;
}

function filteredItems() {
  let items = candidates();
  if (state.filter === "developer") items = items.filter((item) => item.category !== "reports");
  else if (state.filter !== "all") items = items.filter((item) => item.category === state.filter);
  return [...items].sort((first, second) => second.bytes - first.bytes);
}

function review(title, detail, filters) {
  const items = filteredItems();
  const selected = items.filter((item) => state.selected.has(item.id));
  const filterBar = filters.length > 1 ? `<div class="filters" aria-label="Filter cleanup targets">${filters.map((key) =>
    `<button type="button" data-filter="${key}" aria-pressed="${state.filter === key}" ${state.busy ? "disabled" : ""}>${key === "all" ? "All targets" : key === "developer" ? "All caches" : sources[key].title}</button>`
  ).join("")}</div>` : "";
  return `${heading("CLEANUP", title, detail,
    `<button class="button" data-action="scan" ${state.busy ? "disabled" : ""}>${icon("scan-line")} ${state.busy === "scan" ? "Scanning…" : state.scan ? "Rescan" : "Run scan"}</button>`)}
    ${notices()}${filterBar}
    <section class="results" aria-label="Cleanup items">
      ${items.length ? `<div class="results-header">
        <label><input type="checkbox" id="select-all" ${selected.length === items.length ? "checked" : ""} ${state.busy ? "disabled" : ""}> Select all shown</label>
        <span>${items.length} ${items.length === 1 ? "item" : "items"} · ${size(byteTotal(items))}</span>
      </div>
      <div class="results-list">${items.map((item) => `<label class="result-row">
        <input type="checkbox" data-item="${escapeHTML(item.id)}" ${state.selected.has(item.id) ? "checked" : ""} ${state.busy ? "disabled" : ""}>
        <span class="result-text"><strong>${escapeHTML(item.name)}</strong><small>${escapeHTML(item.path)}</small></span>
        <span class="result-size">${size(item.bytes)}</span>
      </label>`).join("")}</div>
      <div class="results-footer">
        <span id="selection-count">${selected.length} selected · ${size(byteTotal(selected))}</span>
        <button class="button button-amber" data-action="confirm" ${!selected.length || state.busy ? "disabled" : ""}>${icon("trash-2")} ${state.busy === "move" ? "Moving…" : "Move to Trash"}</button>
      </div>` : `<div class="empty">${icon(state.scan ? "circle-check" : "scan-line")}
        <h2>${state.busy === "scan" ? "Scanning your cleanup targets…" : state.scan ? "No candidates here" : "Ready for a scan"}</h2>
        <p>${state.scan ? "This view has no items to review." : "Run a scan to see individual items and their paths."}</p>
      </div>`}
    </section>`;
}

function activity() {
  return `${heading("WORKSPACE", "Activity", "Scans and cleanup actions from this session.")}
    <section class="results" aria-label="Session history">
      ${state.activity.length ? state.activity.map((entry) => `<div class="event"><span class="source-icon sage">${icon(entry.icon)}</span>
        <div><strong>${escapeHTML(entry.title)}</strong><small>${escapeHTML(entry.detail)}</small></div>
        <time>${entry.time}</time>
      </div>`).join("") : `<div class="empty">${icon("history")}<h2>No activity yet</h2><p>Run a scan to start your session history.</p></div>`}
    </section>`;
}

function render(focusHeading = false) {
  document.querySelectorAll("[data-page]").forEach((button) => {
    if (button.dataset.page === state.page) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
    button.disabled = Boolean(state.busy);
  });
  switch (state.page) {
    case "developer":
      view.innerHTML = review("Developer caches", "Review regenerable build and package artifacts.", ["developer", "xcode", "javascript", "go"]);
      break;
    case "reports":
      view.innerHTML = review("Diagnostic reports", "Review old crash, hang, and diagnostic files.", ["reports"]);
      break;
    case "review":
      view.innerHTML = review("Scan results", "Choose the files and folders you want to move to Trash.", ["all", ...Object.keys(sources)]);
      break;
    case "activity":
      view.innerHTML = activity();
      break;
    default:
      view.innerHTML = overview();
  }
  const all = view.querySelector("#select-all");
  if (all) {
    const items = filteredItems();
    all.indeterminate = items.some((item) => state.selected.has(item.id)) && !all.checked;
  }
  if (focusHeading) {
    view.scrollTop = 0;
    view.querySelector("h1").focus();
  }
}

function openPage(page, filter) {
  if (state.busy) return;
  state.page = page;
  state.filter = filter ?? ({ developer: "developer", reports: "reports" }[page] || "all");
  state.selected.clear();
  render(true);
}

function record(title, detail, iconName) {
  state.activity.unshift({ title, detail, icon: iconName, time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) });
}

async function refreshStorage() {
  try {
    state.drive = await api.Storage();
    if (state.page === "overview" && !state.busy) {
      const drive = view.querySelector(".drive");
      if (drive) drive.outerHTML = drivePanel();
    }
  } catch {
    state.drive = null;
  }
}

async function runScan(cachesOnly = false) {
  if (state.busy) return;
  if (cachesOnly) openPage("developer");
  state.busy = "scan";
  state.notices = [];
  status.textContent = "Scanning cleanup targets…";
  render();
  try {
    state.scan = await api.Scan();
    state.selected.clear();
    const count = candidates().length;
    const suffix = state.scan.warnings.length ? " · see scan warnings" : "";
    status.textContent = `Scan complete · ${count} ${count === 1 ? "candidate" : "candidates"}${suffix}`;
    record("Scan completed", `${count} candidates · ${size(byteTotal(candidates()))}`, "scan-line");
  } catch (error) {
    state.notices = [error?.message || String(error)];
    status.textContent = "Scan failed";
  } finally {
    state.busy = null;
    render();
    view.querySelector('[data-action="review"], [data-action="scan"]')?.focus({ preventScroll: true });
  }
}

function confirmSelection() {
  const selected = filteredItems().filter((item) => state.selected.has(item.id));
  if (!selected.length || state.busy) return;
  const summary = `${selected.length} ${selected.length === 1 ? "item" : "items"} (${size(byteTotal(selected))})`;
  dialog.querySelector("#confirm-copy").textContent = desktop
    ? `Move ${summary} to macOS Trash. Disk space is reclaimed when Trash is emptied.`
    : `Simulate moving ${summary} to Trash in the browser preview.`;
  dialog.showModal();
}

async function moveSelected() {
  const ids = filteredItems().filter((item) => state.selected.has(item.id)).map((item) => item.id);
  if (state.busy || !ids.length) return;
  state.busy = "move";
  state.notices = [];
  status.textContent = "Moving selected items…";
  render();
  try {
    const result = await api.MoveToTrash(state.scan.id, ids);
    const action = desktop ? "Moved to Trash" : "Preview cleanup";
    state.notices = result.errors;
    status.textContent = result.moved ? `${action} · ${result.moved} ${result.moved === 1 ? "item" : "items"}` : "No items moved";
    if (result.moved) record(action, `${result.moved} items · ${size(result.bytes)}`, "trash-2");
    state.selected.clear();
    try {
      state.scan = await api.Scan();
    } catch (error) {
      state.scan = null;
      state.notices.push(error?.message || String(error));
    }
    await refreshStorage();
  } catch (error) {
    status.textContent = "Cleanup could not start";
    state.notices = [error?.message || String(error)];
  } finally {
    state.busy = null;
    render();
    view.querySelector('[data-action="scan"]')?.focus({ preventScroll: true });
  }
}

function updateSelection() {
  const items = filteredItems();
  const selected = items.filter((item) => state.selected.has(item.id));
  const all = view.querySelector("#select-all");
  all.checked = selected.length === items.length;
  all.indeterminate = selected.length > 0 && !all.checked;
  view.querySelector("#selection-count").textContent = `${selected.length} selected · ${size(byteTotal(selected))}`;
  view.querySelector('[data-action="confirm"]').disabled = selected.length === 0;
}

document.querySelectorAll("[data-icon]").forEach((element) => {
  element.outerHTML = icon(element.dataset.icon);
});
if (!desktop) {
  document.querySelector(".title-mode").textContent = "BROWSER PREVIEW";
  document.querySelector("#mode-label").textContent = "Preview mode";
  document.querySelector("#mode-detail").textContent = "SAMPLE DATA";
}

document.querySelector("nav").addEventListener("click", (event) => {
  const button = event.target.closest("[data-page]");
  if (button) openPage(button.dataset.page);
});

view.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button || state.busy) return;
  if (button.dataset.source) {
    const category = button.dataset.source;
    openPage(category === "reports" ? "reports" : "developer", category);
  }
  if (button.dataset.filter) {
    state.filter = button.dataset.filter;
    state.selected.clear();
    render();
    view.querySelector(`[data-filter="${state.filter}"]`)?.focus();
  }
  if (button.dataset.action === "scan") runScan();
  if (button.dataset.action === "caches") runScan(true);
  if (button.dataset.action === "review") openPage("review");
  if (button.dataset.action === "confirm") confirmSelection();
});

view.addEventListener("change", (event) => {
  const input = event.target;
  if (input.id === "select-all") {
    state.selected = input.checked ? new Set(filteredItems().map((item) => item.id)) : new Set();
    view.querySelectorAll("[data-item]").forEach((checkbox) => { checkbox.checked = input.checked; });
  } else if (input.dataset.item) {
    if (input.checked) state.selected.add(input.dataset.item);
    else state.selected.delete(input.dataset.item);
  } else {
    return;
  }
  updateSelection();
});

dialog.addEventListener("close", () => {
  if (dialog.returnValue === "move") moveSelected();
  dialog.returnValue = "";
});

render();
refreshStorage();
