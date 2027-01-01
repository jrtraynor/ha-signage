// Signage page: screens, playlists and media of the Signage integration.
// A plain web component (no build step) that uses Home Assistant's own elements
// and theme variables, so it looks like the rest of Home Assistant.

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fmtTime = (s) => {
  if (!s && s !== 0) return "";
  s = Math.round(s);
  return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : `${s} s`;
};
const fmtAgo = (ts) => {
  if (!ts) return "never checked in";
  const diff = Math.max(0, Math.round(Date.now() / 1000 - ts));
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.round(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.round(diff / 3600)}h ago`;
  return `${Math.round(diff / 86400)}d ago`;
};
const has = (tag) => !!customElements.get(tag);

const STYLE = `
:host { display:block; min-height:100vh; background:var(--primary-background-color); color:var(--primary-text-color);
  font-family:var(--ha-font-family-body, var(--paper-font-body1_-_font-family, Roboto, sans-serif)); }
.header { position:sticky; top:0; z-index:3; background:var(--app-header-background-color); color:var(--app-header-text-color, #fff);
  border-bottom:var(--app-header-border-bottom, none); }
.toolbar { height:var(--header-height, 56px); display:flex; align-items:center; gap:4px; padding:0 12px; box-sizing:border-box; }
.toolbar .title { font-size:20px; font-weight:400; margin-left:8px; flex:1; }
.toolbar .admin-link { background:none; border:none; color:inherit; opacity:.88; cursor:pointer; display:inline-flex; align-items:center; gap:6px;
  font:inherit; font-size:14px; font-weight:500; padding:6px 12px; border-radius:18px; text-decoration:none; }
.toolbar .admin-link:hover { opacity:1; background:rgba(255,255,255,.12); }
.tabs { display:flex; padding:0 8px; }
.tab { background:none; border:none; color:inherit; opacity:.75; font:inherit; font-size:14px; font-weight:500; letter-spacing:.03em;
  text-transform:uppercase; padding:12px 16px; cursor:pointer; border-bottom:2px solid transparent; }
.tab.active { opacity:1; border-bottom-color:var(--app-header-text-color, #fff); }
.content { max-width:1280px; margin:0 auto; padding:16px; box-sizing:border-box; }
.grid { display:grid; grid-template-columns:repeat(auto-fill, minmax(290px, 1fr)); gap:16px; }
.card { background:var(--ha-card-background, var(--card-background-color, #fff)); border-radius:var(--ha-card-border-radius, 12px);
  border:var(--ha-card-border-width, 1px) solid var(--ha-card-border-color, var(--divider-color, #e0e0e0));
  box-shadow:var(--ha-card-box-shadow, none); overflow:hidden; }
.thumb { aspect-ratio:16/9; background:#000; display:flex; align-items:center; justify-content:center; color:#888; position:relative; }
.thumb img { width:100%; height:100%; object-fit:contain; }
.body { padding:12px 16px 16px; display:flex; flex-direction:column; gap:10px; }
.row { display:flex; align-items:center; gap:12px; justify-content:space-between; }
.name { font-size:18px; font-weight:500; }
.secondary { color:var(--secondary-text-color); font-size:14px; }
.chip { font-size:12px; font-weight:500; padding:2px 10px; border-radius:12px; white-space:nowrap; }
.chip.playing { background:rgba(var(--rgb-success-color, 67,160,71), .15); color:var(--success-color, #43a047); }
.chip.paused, .chip.stopped, .chip.off { background:rgba(var(--rgb-secondary-text-color, 114,114,114), .15); color:var(--secondary-text-color); }
.chip.offline { background:rgba(var(--rgb-error-color, 219,68,55), .15); color:var(--error-color, #db4437); }
label.field { display:flex; flex-direction:column; gap:4px; font-size:12px; color:var(--secondary-text-color); flex:1; }
select, input[type=number], input[type=text] { font:inherit; font-size:15px; color:var(--primary-text-color);
  background:var(--input-fill-color, var(--secondary-background-color)); border:none; border-bottom:1px solid var(--input-idle-line-color, var(--divider-color));
  border-radius:4px 4px 0 0; padding:10px 12px; min-width:0; width:100%; box-sizing:border-box; }
select:focus, input:focus { outline:none; border-bottom:2px solid var(--primary-color); }
.btn { font:inherit; font-size:14px; font-weight:500; border:none; border-radius:20px; padding:9px 20px; cursor:pointer;
  background:var(--primary-color); color:var(--text-primary-color, #fff); display:inline-flex; align-items:center; gap:6px; }
.btn.text { background:none; color:var(--primary-color); padding:9px 12px; }
.btn.danger { background:none; color:var(--error-color, #db4437); }
.btn:disabled { opacity:.5; cursor:default; }
.chips { display:flex; flex-wrap:wrap; gap:8px; margin-bottom:16px; }
.pchip { font:inherit; font-size:14px; border:1px solid var(--divider-color); background:var(--card-background-color); color:var(--primary-text-color);
  border-radius:18px; padding:7px 16px; cursor:pointer; }
.pchip.active { background:var(--primary-color); color:var(--text-primary-color, #fff); border-color:var(--primary-color); }
.editor .fields { display:flex; flex-wrap:wrap; gap:16px; align-items:flex-end; padding:16px; border-bottom:1px solid var(--divider-color); }
.editor .fields .field.name { flex:2; min-width:200px; }
.editor .fields .field.secs { flex:0 0 150px; }
.editor .fields .hint { flex-basis:100%; font-size:12px; margin-top:-8px; }
.toggle { display:flex; align-items:center; gap:8px; font-size:14px; padding-bottom:8px; }
.files { display:grid; grid-template-columns:repeat(auto-fill, minmax(150px, 1fr)); gap:12px; padding:16px; }
.tile { border-radius:8px; overflow:hidden; cursor:pointer; border:2px solid transparent; background:var(--secondary-background-color); position:relative; }
.tile.selected { border-color:var(--primary-color); }
.tile.off .thumb img { opacity:.45; }
.tile .label { font-size:13px; padding:6px 8px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.tile .check { position:absolute; top:6px; right:6px; color:var(--primary-color); background:var(--card-background-color); border-radius:50%; line-height:0; }
.tile .badge, .thumb .badge { position:absolute; left:6px; bottom:6px; background:rgba(0,0,0,.65); color:#fff; font-size:11px; padding:2px 6px; border-radius:4px; }
.card.editor { overflow:visible; }
.editbar { position:sticky; top:var(--sticky-top, 0px); z-index:2; display:flex; gap:8px; align-items:center; flex-wrap:wrap;
  padding:10px 16px; border-bottom:1px solid var(--divider-color); background:var(--ha-card-background, var(--card-background-color, #fff));
  border-radius:var(--ha-card-border-radius, 12px) var(--ha-card-border-radius, 12px) 0 0; }
.editbar.stuck { border-radius:0; box-shadow:0 2px 4px rgba(0,0,0,.12); }
.editbar .spacer { flex:1; }
.chip.dirty { background:rgba(var(--rgb-warning-color, 255,166,0), .18); color:var(--warning-color, #ffa600); }
.pick { display:flex; gap:4px; align-items:center; padding:12px 16px 0; }
.pick .secondary { flex:1; font-size:13px; }
.section-title { font-size:14px; color:var(--secondary-text-color); margin:4px 0 12px; }
.empty { padding:32px; text-align:center; color:var(--secondary-text-color); }
.uploadbar { display:flex; align-items:center; gap:16px; margin-bottom:16px; flex-wrap:wrap; }
.progress { flex-basis:100%; height:6px; border-radius:3px; background:var(--divider-color); overflow:hidden; }
.progress > div { height:100%; background:var(--primary-color); transition:width .2s; }
.media .tile { cursor:default; }
.content.dropping { outline:2px dashed var(--primary-color); outline-offset:-8px; border-radius:12px; }
.sched { border-top:1px solid var(--divider-color); margin:4px -16px -16px; padding:10px 16px 14px; display:flex; flex-direction:column; gap:10px; }
.sched .row .secondary { flex:1; }
.days { display:flex; gap:6px; flex-wrap:wrap; }
.day { font:inherit; font-size:13px; width:38px; height:32px; border-radius:16px; border:1px solid var(--divider-color);
  background:none; color:var(--primary-text-color); cursor:pointer; padding:0; }
.modes { display:flex; border:1px solid var(--divider-color); border-radius:18px; overflow:hidden; align-self:flex-start; }
.mode { font:inherit; font-size:13px; padding:6px 16px; background:none; border:none; color:var(--primary-text-color); cursor:pointer; }
.mode + .mode { border-left:1px solid var(--divider-color); }
.mode:disabled { opacity:.45; cursor:default; }
.daysrc { justify-content:flex-start; }
.mode.on { background:var(--primary-color); color:var(--text-primary-color, #fff); }
.card.disabled .thumb, .card.disabled .body > :not(:first-child) { opacity:.5; }
.card.offline { border-color:var(--error-color, #db4437); box-shadow:0 0 0 1px rgba(var(--rgb-error-color, 219,68,55), .35); }
.card.offline .thumb { background:#2a1212; color:var(--error-color, #db4437); }
.day.on { background:var(--primary-color); border-color:var(--primary-color); color:var(--text-primary-color, #fff); }
input[type=time] { font:inherit; font-size:15px; color:var(--primary-text-color); background:var(--input-fill-color, var(--secondary-background-color));
  border:none; border-bottom:1px solid var(--divider-color); border-radius:4px 4px 0 0; padding:8px 10px; color-scheme:light dark; }
.media .tile .meta { font-size:12px; color:var(--secondary-text-color); padding:0 8px 8px; display:flex; justify-content:space-between; align-items:center; gap:4px; }
.media .tile .meta .actions { display:inline-flex; align-items:center; gap:2px; flex-shrink:0; }
.media .tile .meta button { background:none; border:none; color:var(--secondary-text-color); cursor:pointer; padding:2px; line-height:0; border-radius:4px; }
.media .tile .meta button:hover { color:var(--primary-color); }
.media .tile .meta button.del { color:var(--error-color, #db4437); }
.lightbox { position:fixed; inset:0; z-index:999; background:rgba(0,0,0,.92); display:flex; flex-direction:column; align-items:center; justify-content:center; padding:16px; box-sizing:border-box; }
.lightbox .lb-bar { position:absolute; top:0; left:0; right:0; display:flex; align-items:center; justify-content:space-between; padding:12px 16px; color:#fff; background:linear-gradient(rgba(0,0,0,.7), transparent); }
.lightbox .lb-title { font-size:16px; font-weight:500; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.lightbox .lb-close { background:rgba(255,255,255,.15); border:none; color:#fff; cursor:pointer; width:36px; height:36px; border-radius:50%; display:inline-flex; align-items:center; justify-content:center; }
.lightbox .lb-close:hover { background:rgba(255,255,255,.28); }
.lightbox img, .lightbox video { max-width:96vw; max-height:88vh; object-fit:contain; border-radius:4px; box-shadow:0 8px 32px rgba(0,0,0,.6); }
.breadcrumbs { display:flex; align-items:center; gap:4px; flex-wrap:wrap; padding:8px 0; margin-bottom:8px; font-size:14px; }
.breadcrumbs .crumb { background:none; border:none; color:var(--primary-color); font:inherit; cursor:pointer; padding:4px 8px; border-radius:6px;
  display:inline-flex; align-items:center; gap:4px; }
.breadcrumbs .crumb:hover { background:var(--secondary-background-color); }
.breadcrumbs .crumb.current { color:var(--primary-text-color); font-weight:500; cursor:default; }
.breadcrumbs .crumb.current:hover { background:none; }
.breadcrumbs .sep { color:var(--secondary-text-color); }
.breadcrumbs .spacer { flex:1; }
.tile.folder { cursor:pointer; }
.tile.folder .thumb { background:var(--secondary-background-color); color:var(--primary-color); }
.tile.folder .thumb ha-icon { --mdc-icon-size:48px; }
.pl-section { border-top:1px solid var(--divider-color); padding:14px 16px; }
.pl-section-head { display:flex; align-items:center; gap:8px; margin-bottom:10px; flex-wrap:wrap; }
.pl-section-head .title { font-size:14px; font-weight:500; flex:1; }
.pl-items { display:flex; flex-direction:column; gap:8px; }
.pl-item { display:flex; align-items:center; gap:12px; padding:8px 10px; border-radius:8px; background:var(--secondary-background-color); flex-wrap:wrap; }
.pl-item .mini-thumb { width:64px; aspect-ratio:16/9; border-radius:4px; overflow:hidden; background:#000; display:flex; align-items:center; justify-content:center; color:#888; flex-shrink:0; }
.pl-item .mini-thumb img { width:100%; height:100%; object-fit:contain; }
.pl-item .info { flex:1; min-width:140px; overflow:hidden; }
.pl-item .info .ititle { font-size:14px; font-weight:500; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.pl-item .info .ipath { font-size:12px; color:var(--secondary-text-color); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.pl-item .dur-field { display:flex; align-items:center; gap:6px; font-size:12px; color:var(--secondary-text-color); }
.pl-item .dur-field input { width:115px; padding:6px 8px; font-size:13px; background:var(--card-background-color); }
.pl-item .rm { background:none; border:none; color:var(--secondary-text-color); cursor:pointer; padding:4px; line-height:0; border-radius:50%; }
.pl-item .rm:hover { color:var(--error-color, #db4437); }
.pl-item .drag-handle { color:var(--secondary-text-color); cursor:grab; display:inline-flex; align-items:center; padding:2px; flex-shrink:0; }
.pl-item .drag-handle:active { cursor:grabbing; }
.pl-item.dragging { opacity:.4; }
.pl-item.drag-over { outline:2px solid var(--primary-color); outline-offset:-2px; }
.rtsp-add { display:flex; flex-wrap:wrap; gap:8px; align-items:flex-end; margin-top:12px; padding-top:12px; border-top:1px dashed var(--divider-color); }
.rtsp-add .field.url { flex:3; min-width:220px; }
.rtsp-add .field.rlabel { flex:1.5; min-width:130px; }
.rtsp-add .field.rdur { flex:0 0 120px; }
.http-hint { font-size:12px; color:var(--secondary-text-color); display:flex; align-items:center; gap:6px; background:var(--secondary-background-color);
  padding:6px 10px; border-radius:6px; }
.http-hint code { font-family:monospace; font-size:11px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; flex:1; }
.http-hint button { background:none; border:none; color:var(--primary-color); cursor:pointer; padding:2px; line-height:0; }
`;

class SignagePanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._tab = "screens";
    this._data = null;
    this._selected = null; // playlist being edited (name, or "" for a new one)
    this._draft = null;
    this._busy = false;
    this._mediaPath = "";
    this._playlistPath = "";
    this._folderCache = new Map(); // path -> { path, folders, files }
    this._loadingFolder = null;
    this._scanToken = 0;
    this._fileMeta = new Map(); // rel -> { name, title, kind, duration, thumb }
    this._beforeUnload = (e) => { if (this._dirty()) { e.preventDefault(); e.returnValue = ""; } };
    this._keydown = (e) => {
      if (e.key === "Escape" && this._closeLightbox()) return;
      if ((e.ctrlKey || e.metaKey) && e.key === "s" && this._tab === "playlists" && this._draft) {
        e.preventDefault();
        this._savePlaylist();
      }
    };
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first) {
      this._renderShell();
      this._refresh();
    }
    const menu = this.shadowRoot.querySelector("ha-menu-button");
    if (menu) menu.hass = hass;
  }

  set narrow(narrow) {
    this._narrow = narrow;
    const menu = this.shadowRoot.querySelector("ha-menu-button");
    if (menu) menu.narrow = narrow;
  }

  set panel(_p) {}

  connectedCallback() {
    this._timer = setInterval(() => this._refresh(true), 10000);
    window.addEventListener("beforeunload", this._beforeUnload);
    window.addEventListener("keydown", this._keydown);
  }

  disconnectedCallback() {
    clearInterval(this._timer);
    window.removeEventListener("beforeunload", this._beforeUnload);
    window.removeEventListener("keydown", this._keydown);
  }

  _toast(message) {
    this.dispatchEvent(new CustomEvent("hass-notification", { detail: { message }, bubbles: true, composed: true }));
  }

  async _call(msg, okMessage) {
    try {
      const result = await this._hass.callWS(msg);
      if (okMessage) this._toast(okMessage);
      setTimeout(() => this._refresh(), 1500); // saving reloads the integration
      return result ?? true;
    } catch (err) {
      this._toast(err.message || String(err));
      return null;
    }
  }

  async _refresh(background = false) {
    if (!this._hass || (background && document.hidden)) return;
    try {
      this._data = await this._hass.callWS({ type: "ha_signage/state" });
    } catch (err) {
      if (!background) this._content.innerHTML = `<div class="empty">${esc(err.message || err)}</div>`;
      return;
    }
    // seed cached metadata from playlist items without scanning disk
    for (const pl of this._data.playlists || []) {
      for (const it of pl.items || []) {
        const prev = this._fileMeta.get(it.file) || {};
        this._fileMeta.set(it.file, {
          name: it.file,
          title: it.title ?? prev.title ?? it.file.split("/").pop(),
          kind: it.kind ?? prev.kind ?? "image",
          duration: it.media_duration ?? prev.duration ?? null,
          thumb: it.thumb ?? prev.thumb ?? null,
        });
      }
    }
    // keep a playlist being edited; otherwise show the first one
    if (this._selected === null && this._data.playlists.length) this._selectPlaylist(this._data.playlists[0].name);
    // don't redraw under the user's edits
    if (background && (this._tab === "playlists" || (this._tab === "screens" && this._editing))) return;
    this._render();
  }

  async _browse(path, force = false) {
    const clean = String(path || "").replace(/^\/+|\/+$/g, "");
    if (!force && this._folderCache.has(clean)) {
      const cached = this._folderCache.get(clean);
      this._scanUncached(clean);
      return cached;
    }
    if (this._loadingFolder === clean) return null;
    this._loadingFolder = clean;
    this._render();
    try {
      const res = await this._hass.callWS({ type: "ha_signage/browse", path: clean });
      this._folderCache.set(clean, res);
      for (const f of res.files || []) this._fileMeta.set(f.name, f);
      this._loadingFolder = null;
      this._render();
      this._scanUncached(clean);
      return res;
    } catch (err) {
      this._toast(err.message || String(err));
      // fall back to root if a subfolder was deleted
      if (clean) {
        if (this._tab === "media" && this._mediaPath === clean) this._mediaPath = "";
        if (this._tab === "playlists" && this._playlistPath === clean) this._playlistPath = "";
      }
      this._loadingFolder = null;
      this._render();
      return null;
    }
  }

  async _scanUncached(path) {
    const entry = this._folderCache.get(path);
    if (!entry) return;
    const pending = (entry.files || []).filter((f) => !f.scanned).map((f) => f.name);
    if (!pending.length) return;
    const token = ++this._scanToken;
    for (let i = 0; i < pending.length; i += 4) {
      if (token !== this._scanToken) return;
      const activePath = this._tab === "media" ? this._mediaPath : this._tab === "playlists" ? this._playlistPath : null;
      if (activePath !== path) return;
      const batch = pending.slice(i, i + 4);
      try {
        const res = await this._hass.callWS({ type: "ha_signage/scan_files", files: batch });
        if (token !== this._scanToken) return;
        const updates = new Map((res.files || []).map((f) => [f.name, f]));
        entry.files = entry.files.map((f) => updates.get(f.name) || f);
        for (const f of updates.values()) {
          this._fileMeta.set(f.name, f);
          this._patchTile(f);
        }
        if (this._tab === "playlists") this._updateEditbar();
      } catch (_) {
        return;
      }
    }
  }

  _patchTile(f) {
    const sel = CSS.escape(f.name);
    this._content.querySelectorAll(`.tile[data-name="${sel}"]`).forEach((tile) => {
      const thumb = tile.querySelector(".thumb");
      if (thumb) {
        thumb.innerHTML = `${f.thumb ? `<img src="${esc(f.thumb)}" loading="lazy" alt="">` : `<ha-icon icon="${f.kind === "video" ? "mdi:movie-outline" : "mdi:file-image"}"></ha-icon>`}${f.kind === "video" ? `<span class="badge">▶ ${fmtTime(f.duration)}</span>` : ""}`;
      }
    });
    this._content.querySelectorAll(`.pl-item[data-file="${sel}"]`).forEach((row) => {
      const thumb = row.querySelector(".mini-thumb");
      if (thumb && f.thumb) thumb.innerHTML = `<img src="${esc(f.thumb)}" loading="lazy" alt="">`;
    });
  }

  _breadcrumbsHtml(path) {
    const parts = path ? path.split("/").filter(Boolean) : [];
    const crumbs = [`<button class="crumb ${parts.length ? "" : "current"}" data-path=""><ha-icon icon="mdi:folder-home-outline" style="--mdc-icon-size:18px"></ha-icon> Media</button>`];
    let acc = "";
    parts.forEach((part, idx) => {
      acc = acc ? `${acc}/${part}` : part;
      const isLast = idx === parts.length - 1;
      crumbs.push(`<span class="sep">/</span><button class="crumb ${isLast ? "current" : ""}" data-path="${esc(acc)}">${esc(part)}</button>`);
    });
    return `<div class="breadcrumbs">${crumbs.join("")}<span class="spacer"></span>
      <button class="crumb refresh-folder" title="Rescan this folder"><ha-icon icon="mdi:refresh" style="--mdc-icon-size:18px"></ha-icon></button></div>`;
  }

  _bindBreadcrumbs(root, currentPath, onNavigate) {
    root.querySelectorAll(".breadcrumbs .crumb[data-path]").forEach((b) =>
      b.addEventListener("click", () => {
        if (b.dataset.path !== currentPath) onNavigate(b.dataset.path, false);
      }));
    root.querySelector(".refresh-folder")?.addEventListener("click", () => onNavigate(currentPath, true));
  }

  _renderShell() {
    this.shadowRoot.innerHTML = `
      <style>${STYLE}</style>
      <div class="header">
        <div class="toolbar">
          ${has("ha-menu-button") ? "<ha-menu-button></ha-menu-button>" : ""}
          <div class="title">Signage</div>
          <a class="admin-link" href="/config/integrations/integration/ha_signage" title="Signage admin tools (Configure displays, playlists &amp; schedules)">
            <ha-icon icon="mdi:cog" style="--mdc-icon-size:20px"></ha-icon>
            <span>Admin</span>
          </a>
        </div>
        <div class="tabs">
          <button class="tab" data-tab="screens">Screens</button>
          <button class="tab" data-tab="playlists">Playlists</button>
          <button class="tab" data-tab="media">Media</button>
        </div>
      </div>
      <div class="content"><div class="empty">Loading…</div></div>`;
    this._content = this.shadowRoot.querySelector(".content");
    const menu = this.shadowRoot.querySelector("ha-menu-button");
    if (menu) { menu.hass = this._hass; menu.narrow = this._narrow; }
    this.shadowRoot.querySelector(".admin-link")?.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      history.pushState(null, "", "/config/integrations/integration/ha_signage");
      window.dispatchEvent(new Event("location-changed"));
    });
    this.shadowRoot.querySelectorAll(".tab").forEach((tab) =>
      tab.addEventListener("click", () => { this._tab = tab.dataset.tab; this._render(); }));
    // drop pictures or videos on the Media tab or Playlists tab to upload into the open folder
    const dropping = (e) => (this._tab === "media" || this._tab === "playlists") && !this._busy && [...(e.dataTransfer?.types || [])].includes("Files");
    this._content.addEventListener("dragover", (e) => {
      if (!dropping(e)) return;
      e.preventDefault();
      this._content.classList.add("dropping");
    });
    this._content.addEventListener("dragleave", (e) => {
      if (!this._content.contains(e.relatedTarget)) this._content.classList.remove("dropping");
    });
    this._content.addEventListener("drop", (e) => {
      this._content.classList.remove("dropping");
      if (!dropping(e)) return;
      e.preventDefault();
      const list = [...e.dataTransfer.files].filter((f) => /^(image|video)\//.test(f.type));
      const targetFolder = this._tab === "playlists" ? this._playlistPath : this._mediaPath;
      if (list.length) this._upload(list, targetFolder);
      else this._toast("Only pictures and videos can be uploaded");
    });
  }

  _render() {
    this.shadowRoot.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === this._tab));
    if (!this._data) return;
    if (this._tab === "screens") this._renderScreens();
    else if (this._tab === "playlists") this._renderPlaylists();
    else this._renderMedia();
  }

  _switch(checked, onChange) {
    if (has("ha-switch")) {
      const sw = document.createElement("ha-switch");
      sw.checked = checked;
      sw.addEventListener("change", () => onChange(sw.checked));
      return sw;
    }
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = checked;
    box.addEventListener("change", () => onChange(box.checked));
    return box;
  }

  // ------------------------------------------------------------ screens

  _renderScreens() {
    const { screens, playlists, default_schedule: def } = this._data;
    const stateText = { playing: "Playing", paused: "Paused", stopped: "Stopped", off: "Off", offline: "Offline" };
    const modeText = { default: "Default schedule", own: "Own schedule", none: "No schedule" };
    const defaultCard = `
      <div class="card default-card" style="margin-bottom:16px">
        <div class="body">
          <div class="row"><ha-icon icon="mdi:calendar-clock" style="color:var(--secondary-text-color)"></ha-icon>
            <div style="flex:1"><div class="name" style="font-size:16px">Default schedule</div>
              <div class="secondary">${esc(def.text)} · ${((n) => `${n} screen${n === 1 ? "" : "s"}`)(screens.filter((s) => s.mode === "default").length)}</div></div>
            <button class="btn text edit-default">${this._editing === "__default" ? "Close" : "Change"}</button></div>
          ${this._editing === "__default" ? this._timesEditor(this._sched, "Keep screens on during these hours") +
            `<div class="row" style="justify-content:flex-end"><button class="btn save-default">Save</button></div>` : ""}
        </div>
      </div>`;
    if (!screens.length) {
      this._content.innerHTML = defaultCard + `<div class="empty">No screens yet. An admin adds them in Settings › Devices & services › Signage › Configure.</div>`;
      this._bindDefault(def);
      return;
    }
    const listSecs = (s) => (playlists.find((p) => p.name === s.playlist) || {}).picture_seconds;
    this._content.innerHTML = defaultCard + `<div class="grid">${screens.map((s) => {
      const isOffline = s.enabled && (!s.online || s.state === "offline");
      const subText = !s.enabled
        ? "Disabled"
        : isOffline
          ? `Offline · ${fmtAgo(s.last_seen)}`
          : s.now_title
            ? `Showing ${esc(s.now_title)}`
            : s.kind === "pc" ? "Display" : "Cast TV";
      return `
      <div class="card ${s.enabled ? "" : "disabled"} ${isOffline ? "offline" : ""}" data-id="${esc(s.id)}">
        <div class="thumb">${s.now_thumb && s.enabled && !isOffline ? `<img src="${esc(s.now_thumb)}" alt="">` : `<ha-icon icon="${!s.enabled ? "mdi:television-off" : isOffline ? "mdi:lan-disconnect" : "mdi:television"}"></ha-icon>`}</div>
        <div class="body">
          <div class="row"><div class="name">${esc(s.name)}</div><span class="enable-slot"></span></div>
          <div class="row"><div class="secondary">${subText}</div>
            ${s.enabled ? `<span class="chip ${esc(isOffline ? "offline" : s.state)}">${stateText[isOffline ? "offline" : s.state] || esc(s.state)}</span>` : ""}</div>
          ${s.kind === "pc" ? `<div class="http-hint" title="HTTP playlist endpoint for displays that cannot reach MQTT (use a Home Assistant Long-Lived Access Token)">
            <ha-icon icon="mdi:api" style="--mdc-icon-size:16px"></ha-icon>
            <code>/api/ha_signage/display/${esc(s.id)}/playlist</code>
            <button class="copy-http" data-url="/api/ha_signage/display/${esc(s.id)}/playlist" title="Copy full HTTP URL"><ha-icon icon="mdi:content-copy" style="--mdc-icon-size:16px"></ha-icon></button>
          </div>` : ""}
          <div class="row">
            <label class="field">Playlist
              <select class="playlist">${playlists.map((p) => `<option ${p.name === s.playlist ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select>
            </label>
            <label class="field" style="flex:0 0 130px">Display time (s)
              <input class="secs" type="number" min="0" value="${s.picture_seconds || ""}"
                placeholder="${listSecs(s) ? `Default: ${listSecs(s)}` : "Default"}"
                title="How long each picture stays up; videos always play to the end. Leave empty to use the ${esc(s.playlist || "")} playlist's ${listSecs(s) || ""} s; a number here overrides it for this screen only.">
            </label>
          </div>
          <div class="sched">
            <div class="row"><ha-icon icon="mdi:calendar-clock" style="color:var(--secondary-text-color)"></ha-icon>
              <span class="secondary">${modeText[s.mode]}${s.mode === "own" ? ` · ${esc(s.schedule_text)}` : ""}</span>
              <button class="btn text edit-sched">${this._editing === s.id ? "Close" : "Change"}</button></div>
            ${s.enabled && s.mode === "none" && s.kind !== "pc" ? `<div class="row" style="justify-content:flex-end">
              <button class="btn text startstop">${s.state === "playing" ? "Stop" : "Start"}</button></div>` : ""}
            ${this._editing === s.id ? this._scheduleEditor(s) : ""}
          </div>
        </div>
      </div>`; }).join("")}</div>`;
    this._bindDefault(def);
    this._content.querySelectorAll(".card[data-id]").forEach((card) => {
      const s = screens.find((x) => x.id === card.dataset.id);
      card.querySelector(".enable-slot").replaceWith(this._switch(s.enabled, (on) =>
        this._call({ type: "ha_signage/set_enabled", screen_id: s.id, enabled: on }, `${s.name} ${on ? "enabled" : "disabled"}`)));
      card.querySelector(".playlist").addEventListener("change", (e) =>
        this._call({ type: "ha_signage/set_screen", screen_id: s.id, playlist: e.target.value }, `${s.name}: playlist ${e.target.value}`));
      card.querySelector(".secs").addEventListener("change", (e) =>
        this._call({ type: "ha_signage/set_screen", screen_id: s.id, picture_seconds: Number(e.target.value) || 0 },
          Number(e.target.value) ? `${s.name}: display time ${e.target.value} s` : `${s.name}: playlist's display time`));
      card.querySelector(".edit-sched").addEventListener("click", () => {
        this._editing = this._editing === s.id ? null : s.id;
        this._sched = { mode: s.mode, ...s.schedule, days: [...s.schedule.days], workday_entity: s.workday_entity || null };
        this._renderScreens();
      });
      card.querySelector(".startstop")?.addEventListener("click", () =>
        this._call({ type: "ha_signage/screen_power", screen_id: s.id, on: s.state !== "playing" }, `${s.name} ${s.state === "playing" ? "stopped" : "started"}`));
      card.querySelector(".copy-http")?.addEventListener("click", async (e) => {
        const full = `${location.origin}${e.currentTarget.dataset.url}`;
        try { await navigator.clipboard.writeText(full); this._toast(`Copied ${full}`); }
        catch (_) { this._toast(full); }
      });
      if (this._editing === s.id) this._bindScheduleEditor(card, s);
    });
  }

  _bindDefault(def) {
    const card = this._content.querySelector(".default-card");
    card.querySelector(".edit-default").addEventListener("click", () => {
      this._editing = this._editing === "__default" ? null : "__default";
      this._sched = { ...def, days: [...def.days] };
      this._renderScreens();
    });
    if (this._editing !== "__default") return;
    const d = this._sched;
    this._bindTimes(card, d);
    card.querySelector(".save-default").addEventListener("click", async () => {
      if (!d.workday_entity && !d.days.length) return this._toast("Pick at least one day");
      if (await this._call({ type: "ha_signage/set_default_schedule", days: d.days, start: d.start.slice(0, 5),
        end: d.end.slice(0, 5), keep_on: !!d.keep_on, workday_entity: d.workday_entity || null }, "Default schedule saved")) this._editing = null;
    });
  }

  // Workday sensors to offer, plus the one in use if it's some other on/off entity
  _workdays(d) {
    const list = [...(this._data.workday_sensors || [])];
    if (d.workday_entity && !list.some((w) => w.entity_id === d.workday_entity)) {
      const st = this._hass.states[d.workday_entity];
      list.push({ entity_id: d.workday_entity, name: st?.attributes.friendly_name || d.workday_entity });
    }
    return list;
  }

  _timesEditor(d, keepLabel) {
    const names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    const sensors = this._workdays(d);
    const current = sensors.find((w) => w.entity_id === d.workday_entity);
    return `
      <div class="row daysrc"><span class="secondary">Days</span>
        <div class="modes">
          <button class="mode src ${d.workday_entity ? "on" : ""}" data-src="workday" ${sensors.length ? ""
            : `disabled title="Add the Workday integration in Settings › Devices & services first"`}>Workdays</button>
          <button class="mode src ${d.workday_entity ? "" : "on"}" data-src="days">Pick days</button>
        </div></div>
      ${d.workday_entity ? (sensors.length > 1
        ? `<label class="field">Workday sensor<select class="workday">${sensors.map((w) =>
            `<option value="${esc(w.entity_id)}" ${w.entity_id === d.workday_entity ? "selected" : ""}>${esc(w.name)}</option>`).join("")}</select></label>`
        : `<div class="secondary" style="font-size:12px">Runs on the days ${esc(current?.name || d.workday_entity)} counts as workdays, so public holidays are skipped too.</div>`)
      : `<div class="days">${names.map((n, i) => `<button class="day ${d.days.includes(i) ? "on" : ""}" data-day="${i}">${n}</button>`).join("")}</div>`}
      <div class="row">
        <label class="field">Start<input type="time" class="start" value="${esc(d.start)}"></label>
        <label class="field">End<input type="time" class="end" value="${esc(d.end)}"></label>
      </div>
      <div class="secondary midnight" style="font-size:12px" ${this._overnight(d) ? "" : "hidden"}>Ends the next day: the end is before the start.</div>
      <div class="row"><span class="secondary">${keepLabel}<br><span style="font-size:12px">Starts it again if someone stops it or the TV drops out</span></span><span class="keep-switch"></span></div>`;
  }

  _overnight(d) {
    return !!(d.start && d.end && d.end.slice(0, 5) < d.start.slice(0, 5));
  }

  _bindTimes(root, d) {
    root.querySelectorAll(".src").forEach((b) => b.addEventListener("click", () => {
      const sensors = this._workdays(d);
      if (b.dataset.src === "workday") d.workday_entity = d.workday_entity || this._lastWorkday || sensors[0]?.entity_id || null;
      else { if (d.workday_entity) this._lastWorkday = d.workday_entity; d.workday_entity = null; }
      this._renderScreens();
    }));
    root.querySelector(".workday")?.addEventListener("change", (e) => (d.workday_entity = e.target.value));
    root.querySelectorAll(".day").forEach((b) => b.addEventListener("click", () => {
      const day = Number(b.dataset.day);
      d.days = d.days.includes(day) ? d.days.filter((x) => x !== day) : [...d.days, day];
      b.classList.toggle("on");
    }));
    const midnight = () => (root.querySelector(".midnight").hidden = !this._overnight(d));
    root.querySelector(".start").addEventListener("input", (e) => { d.start = e.target.value; midnight(); });
    root.querySelector(".end").addEventListener("input", (e) => { d.end = e.target.value; midnight(); });
    root.querySelector(".keep-switch").replaceWith(this._switch(!!d.keep_on, (on) => (d.keep_on = on)));
  }

  _scheduleEditor(s) {
    const d = this._sched;
    const modes = [["default", "Default"], ["own", "Own"], ["none", "None"]];
    return `
      <div class="modes">${modes.map(([m, label]) => `<button class="mode ${d.mode === m ? "on" : ""}" data-mode="${m}">${label}</button>`).join("")}</div>
      ${d.mode === "own" ? this._timesEditor(d, "Keep it on during these hours") : `<div class="secondary" style="font-size:12px">${d.mode === "default"
        ? "Follows the default schedule at the top of this page." : "Started and stopped by hand, here or with its switch."}</div>`}
      ${s.power_name ? `<div class="secondary" style="font-size:12px">Turns ${esc(s.power_name)} on at the start and off at the end.</div>` : ""}
      <div class="row" style="justify-content:flex-end"><button class="btn save-sched">Save</button></div>`;
  }

  _bindScheduleEditor(card, s) {
    const d = this._sched;
    card.querySelectorAll(".mode").forEach((b) => b.addEventListener("click", () => { d.mode = b.dataset.mode; this._renderScreens(); }));
    if (d.mode === "own") this._bindTimes(card.querySelector(".sched"), d);
    card.querySelector(".save-sched").addEventListener("click", async () => {
      if (d.mode === "own" && !d.workday_entity && !d.days.length) return this._toast("Pick at least one day");
      const ok = await this._call({ type: "ha_signage/set_schedule", screen_id: s.id, mode: d.mode,
        days: d.days, start: d.start.slice(0, 5), end: d.end.slice(0, 5), keep_on: !!d.keep_on,
        ...(d.mode === "own" ? { workday_entity: d.workday_entity || null } : {}) }, `${s.name}: schedule saved`);
      if (ok) this._editing = null;
    });
  }

  // ------------------------------------------------------------ playlists

  _selectPlaylist(name) {
    this._selected = name;
    const pl = this._data.playlists.find((p) => p.name === name);
    const items = new Map();
    const titles = new Map();
    if (pl) {
      for (const it of pl.items || []) {
        items.set(it.file, it.duration ?? null);
        if (it.title && /^rtsps?:\/\//i.test(it.file)) titles.set(it.file, it.title);
      }
    }
    this._draft = pl
      ? { old_name: pl.name, name: pl.name, items, titles, picture_seconds: pl.picture_seconds, shuffle: pl.shuffle }
      : { old_name: null, name: "", items: new Map(), titles: new Map(), picture_seconds: 150, shuffle: true };
    this._draft.base = this._draftKey(this._draft);
  }

  _draftKey(d) {
    return JSON.stringify([d.name.trim(), [...d.items.entries()], [...d.titles.entries()], Number(d.picture_seconds), !!d.shuffle]);
  }

  // true when the playlist editor has changes that aren't saved yet
  _dirty() {
    return !!this._draft && this._draftKey(this._draft) !== this._draft.base;
  }

  _itemMeta(rel) {
    if (/^rtsps?:\/\//i.test(rel)) {
      let label = "RTSP stream";
      try {
        const u = new URL(rel);
        label = `${u.hostname}${u.port ? `:${u.port}` : ""}${u.pathname || ""}` || label;
      } catch (_) { /* keep fallback */ }
      const custom = this._draft?.titles?.get(rel) || this._fileMeta.get(rel)?.title;
      return { name: rel, title: custom || label, kind: "rtsp", duration: null, thumb: null };
    }
    const m = this._fileMeta.get(rel);
    if (m) return m;
    const ext = (rel.split(".").pop() || "").toLowerCase();
    const isVid = ["mp4", "m4v", "mov", "mkv", "webm", "avi"].includes(ext);
    const base = rel.split("/").pop() || rel;
    return { name: rel, title: base.replace(/\.[^.]+$/, ""), kind: isVid ? "video" : "image", duration: null, thumb: null };
  }

  // "12 files · about 34 min a loop · on ONE TV, TWO TV"
  _playlistSummary(d) {
    const { screens } = this._data;
    const users = d.old_name ? screens.filter((s) => s.playlist === d.old_name).map((s) => s.name) : [];
    let secs = 0;
    let hasForever = false;
    for (const [rel, customDur] of d.items.entries()) {
      const m = this._itemMeta(rel);
      if (customDur != null && customDur > 0) secs += Number(customDur);
      else if (m.kind === "rtsp") hasForever = true;
      else if (m.kind === "video") secs += m.duration || 0;
      else secs += Number(d.picture_seconds) || 0;
    }
    const loop = hasForever
      ? " · includes continuous RTSP stream"
      : secs >= 60 ? ` · about ${Math.round(secs / 60)} min a loop` : secs ? ` · ${Math.round(secs)} s a loop` : "";
    return `${d.items.size} item${d.items.size === 1 ? "" : "s"}${loop}${users.length ? ` · on ${users.map(esc).join(", ")}` : ""}`;
  }

  // refresh the bar at the top of the editor without redrawing the thumbnails
  _updateEditbar() {
    const d = this._draft;
    const bar = this._content.querySelector(".editbar");
    if (!bar || !d) return;
    const dirty = this._dirty();
    bar.querySelector(".summary").innerHTML = this._playlistSummary(d);
    bar.querySelector(".chip.dirty").hidden = !dirty || !d.old_name;
    bar.querySelector(".save").disabled = !!d.old_name && !dirty;
  }

  _renderSelectedItems(d) {
    const entries = [...d.items.entries()];
    if (!entries.length) {
      return `<div class="secondary" style="font-size:13px">No files selected yet. Browse folders below and tap files to add them.</div>`;
    }
    return `<div class="pl-items">${entries.map(([rel, customDur]) => {
      const m = this._itemMeta(rel);
      const isRtsp = m.kind === "rtsp";
      const isVid = m.kind === "video";
      const folder = !isRtsp && rel.includes("/") ? rel.slice(0, rel.lastIndexOf("/")) : "";
      const sub = isRtsp
        ? "RTSP stream · proxied via Home Assistant for remote displays"
        : [isVid ? `Video${m.duration ? ` · ${fmtTime(m.duration)}` : ""}` : "Image", folder].filter(Boolean).join(" · ");
      const icon = isRtsp ? "mdi:cctv" : isVid ? "mdi:movie-outline" : "mdi:file-image";
      const durLabel = isRtsp ? "Duration (s)" : isVid ? "Loop (s)" : "Duration (s)";
      const durPlaceholder = isRtsp ? "Forever" : isVid ? "Play once" : `Default (${d.picture_seconds})`;
      const durTitle = isRtsp
        ? "Leave empty to show this RTSP stream forever; set seconds to show it for that duration"
        : isVid
          ? "Leave empty to play once; set seconds to loop this video for that duration"
          : "Display duration in seconds for this image; leave empty to use the playlist default";
      return `<div class="pl-item" draggable="true" data-file="${esc(rel)}">
        <span class="drag-handle" title="Drag to reorder"><ha-icon icon="mdi:drag" style="--mdc-icon-size:20px"></ha-icon></span>
        <div class="mini-thumb">${m.thumb ? `<img src="${esc(m.thumb)}" loading="lazy" alt="">` : `<ha-icon icon="${icon}"></ha-icon>`}</div>
        <div class="info">
          <div class="ititle" title="${esc(isRtsp ? m.title : rel)}">${esc(m.title)}</div>
          <div class="ipath">${esc(sub)}</div>
        </div>
        <label class="dur-field" title="${durTitle}">
          ${durLabel}
          <input class="item-dur" type="number" min="1" max="86400" value="${customDur ?? ""}"
            placeholder="${durPlaceholder}">
        </label>
        <button class="rm" title="Remove from playlist"><ha-icon icon="mdi:close" style="--mdc-icon-size:18px"></ha-icon></button>
      </div>`;
    }).join("")}</div>`;
  }

  _bindSelectedItems(root, d, onChanged) {
    let draggedFile = null;
    root.querySelectorAll(".pl-item").forEach((row) => {
      const rel = row.dataset.file;
      row.querySelector(".item-dur").addEventListener("input", (e) => {
        const raw = e.target.value.trim();
        d.items.set(rel, raw === "" ? null : Number(raw));
        this._updateEditbar();
      });
      row.querySelector(".rm").addEventListener("click", () => {
        d.items.delete(rel);
        d.titles.delete(rel);
        onChanged(rel);
      });
      row.addEventListener("dragstart", (e) => {
        if (e.target.closest("input, button")) { e.preventDefault(); return; }
        draggedFile = rel;
        row.classList.add("dragging");
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", rel);
      });
      row.addEventListener("dragover", (e) => {
        if (!draggedFile || draggedFile === rel) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        row.classList.add("drag-over");
      });
      row.addEventListener("dragleave", () => row.classList.remove("drag-over"));
      row.addEventListener("drop", (e) => {
        e.preventDefault();
        row.classList.remove("drag-over");
        if (!draggedFile || draggedFile === rel) return;
        const entries = [...d.items.entries()];
        const fromIdx = entries.findIndex(([k]) => k === draggedFile);
        const toIdx = entries.findIndex(([k]) => k === rel);
        if (fromIdx < 0 || toIdx < 0) return;
        const [moved] = entries.splice(fromIdx, 1);
        entries.splice(toIdx, 0, moved);
        d.items = new Map(entries);
        onChanged();
      });
      row.addEventListener("dragend", () => {
        draggedFile = null;
        root.querySelectorAll(".pl-item").forEach((r) => r.classList.remove("dragging", "drag-over"));
      });
    });
  }

  _renderPlaylists() {
    const { playlists } = this._data;
    const d = this._draft || (this._selectPlaylist(""), this._draft);
    const folder = this._folderCache.get(this._playlistPath);
    if (!folder && this._loadingFolder !== this._playlistPath) {
      this._browse(this._playlistPath);
    }
    const folders = folder ? folder.folders : [];
    const files = folder ? folder.files : [];
    const loading = !folder && this._loadingFolder === this._playlistPath;

    this._content.innerHTML = `
      <div class="chips">
        ${playlists.map((p) => `<button class="pchip ${p.name === d.old_name ? "active" : ""}" data-name="${esc(p.name)}">${esc(p.name)}</button>`).join("")}
        <button class="pchip ${d.old_name === null ? "active" : ""}" data-name=""><ha-icon icon="mdi:plus" style="--mdc-icon-size:18px;vertical-align:-3px"></ha-icon> New playlist</button>
      </div>
      <div class="card editor">
        <div class="editbar">
          <span class="secondary summary"></span>
          <span class="chip dirty" hidden>Unsaved changes</span>
          <span class="spacer"></span>
          ${d.old_name ? `<button class="btn danger delete">Delete</button>` : ""}
          <button class="btn save" title="Ctrl+S"><ha-icon icon="mdi:content-save" style="--mdc-icon-size:18px"></ha-icon> ${d.old_name ? "Save" : "Create"}</button>
        </div>
        <div class="fields">
          <label class="field name">Name<input type="text" class="pname" value="${esc(d.name)}" placeholder="For example Kitchen"></label>
          <label class="field secs" title="Default time each image stays up when it has no custom duration">Default image time (s)<input type="number" class="psecs" min="1" value="${d.picture_seconds}"></label>
          <div class="toggle"><span class="shuffle-slot"></span>Random order</div>
          <div class="secondary hint">Each image can override the default time below. Videos play once unless given a loop duration.</div>
        </div>
        <div class="pl-section selected-section">
          <div class="pl-section-head">
            <span class="title">Playlist items (${d.items.size})</span>
            ${d.items.size ? `<button class="btn text clear-all">Clear all</button>` : ""}
          </div>
          <div class="selected-wrap">${this._renderSelectedItems(d)}</div>
          <div class="rtsp-add">
            <label class="field url">Add RTSP stream URL<input type="text" class="rtsp-url" placeholder="rtsp://192.168.1.50:554/stream1"></label>
            <label class="field rlabel">Label (optional)<input type="text" class="rtsp-label" placeholder="Lobby camera"></label>
            <label class="field rdur" title="Leave empty to play forever">Duration (s)<input type="number" class="rtsp-dur" min="1" max="86400" placeholder="Forever"></label>
            <button class="btn text add-rtsp"><ha-icon icon="mdi:cctv" style="--mdc-icon-size:18px"></ha-icon> Add RTSP</button>
          </div>
        </div>
        <div class="pl-section browse-section">
          <div class="pl-section-head">
            <span class="title">Browse media</span>
            <button class="btn text pl-upload" ${this._busy ? "disabled" : ""}><ha-icon icon="mdi:upload" style="--mdc-icon-size:18px"></ha-icon> Upload</button>
            <button class="btn text pl-new-folder" ${this._busy ? "disabled" : ""}><ha-icon icon="mdi:folder-plus-outline" style="--mdc-icon-size:18px"></ha-icon> New folder</button>
            <input type="file" class="pl-file-input" multiple accept="image/*,video/*" hidden>
            ${files.length ? `<button class="btn text folder-all">Select folder</button><button class="btn text folder-none">Deselect folder</button>` : ""}
          </div>
          ${this._busy ? `<div class="uploadbar" style="margin-bottom:8px"><span class="secondary status">${esc(this._busy)}</span>${this._progress != null ? `<div class="progress"><div style="width:${this._progress}%"></div></div>` : ""}</div>` : ""}
          ${this._breadcrumbsHtml(this._playlistPath)}
          ${loading ? `<div class="empty">Scanning folder…</div>` : (!folders.length && !files.length
            ? `<div class="empty">This folder has no subfolders or media files.</div>`
            : `<div class="files" style="padding:0">${folders.map((dir) => `
              <div class="tile folder" data-folder="${esc(dir.path)}" title="${esc(dir.path)}">
                <div class="thumb"><ha-icon icon="mdi:folder"></ha-icon></div>
                <div class="label">${esc(dir.name)}</div>
              </div>`).join("")}${files.map((f) => `
              <div class="tile file ${d.items.has(f.name) ? "selected" : "off"}" data-name="${esc(f.name)}" title="${esc(f.name)}">
                <div class="thumb">${f.thumb ? `<img src="${esc(f.thumb)}" loading="lazy" alt="">` : `<ha-icon icon="${f.kind === "video" ? "mdi:movie-outline" : "mdi:file-image"}"></ha-icon>`}
                  ${f.kind === "video" ? `<span class="badge">▶ ${fmtTime(f.duration)}</span>` : ""}</div>
                <span class="check"><ha-icon icon="mdi:check-circle"></ha-icon></span>
                <div class="label">${esc(f.title)}</div>
              </div>`).join("")}</div>`)}
        </div>
      </div>`;
    const c = this._content;
    const header = this.shadowRoot.querySelector(".header");
    this.style.setProperty("--sticky-top", `${header ? header.offsetHeight : 0}px`);
    const bar = c.querySelector(".editbar");
    const fileTiles = c.querySelectorAll(".tile.file");
    const paint = (t) => {
      const on = d.items.has(t.dataset.name);
      t.classList.toggle("selected", on);
      t.classList.toggle("off", !on);
      t.querySelector(".check").hidden = !on;
    };
    fileTiles.forEach(paint);
    this._updateEditbar();
    if (this._stuck) this._stuck.disconnect();
    this._stuck = new IntersectionObserver(([e]) => bar.classList.toggle("stuck", e.intersectionRatio < 1),
      { rootMargin: `-${header ? header.offsetHeight + 1 : 1}px 0px 0px 0px`, threshold: [1] });
    this._stuck.observe(bar);

    const refreshSelectedUI = () => {
      const sec = c.querySelector(".selected-section");
      sec.querySelector(".title").textContent = `Playlist items (${d.items.size})`;
      const clearBtn = sec.querySelector(".clear-all");
      if (d.items.size && !clearBtn) {
        const b = document.createElement("button");
        b.className = "btn text clear-all";
        b.textContent = "Clear all";
        b.addEventListener("click", () => { d.items.clear(); fileTiles.forEach(paint); refreshSelectedUI(); });
        sec.querySelector(".pl-section-head").appendChild(b);
      } else if (!d.items.size && clearBtn) {
        clearBtn.remove();
      }
      const wrap = sec.querySelector(".selected-wrap");
      wrap.innerHTML = this._renderSelectedItems(d);
      this._bindSelectedItems(wrap, d, () => { fileTiles.forEach(paint); refreshSelectedUI(); });
      this._updateEditbar();
    };

    this._bindSelectedItems(c.querySelector(".selected-wrap"), d, () => { fileTiles.forEach(paint); refreshSelectedUI(); });
    c.querySelector(".clear-all")?.addEventListener("click", () => { d.items.clear(); d.titles.clear(); fileTiles.forEach(paint); refreshSelectedUI(); });
    c.querySelector(".add-rtsp")?.addEventListener("click", () => {
      const urlEl = c.querySelector(".rtsp-url");
      const labelEl = c.querySelector(".rtsp-label");
      const durEl = c.querySelector(".rtsp-dur");
      const url = urlEl.value.trim();
      if (!/^rtsps?:\/\/.+/i.test(url)) return this._toast("Enter a valid rtsp:// or rtsps:// URL");
      const rawDur = durEl.value.trim();
      const dur = rawDur === "" ? null : Number(rawDur);
      if (dur !== null && (!(dur >= 1) || dur > 86400)) return this._toast("Duration must be between 1 and 86400 seconds");
      d.items.set(url, dur);
      const label = labelEl.value.trim();
      if (label) d.titles.set(url, label);
      urlEl.value = "";
      labelEl.value = "";
      durEl.value = "";
      refreshSelectedUI();
    });

    c.querySelectorAll(".pchip").forEach((b) => b.addEventListener("click", () => {
      if (b.dataset.name === (d.old_name ?? "")) return;
      if (this._dirty() && !confirm(`Discard the changes to ${d.old_name || "the new playlist"}?`)) return;
      this._selectPlaylist(b.dataset.name);
      this._renderPlaylists();
    }));
    c.querySelector(".pname").addEventListener("input", (e) => { d.name = e.target.value; this._updateEditbar(); });
    c.querySelector(".psecs").addEventListener("input", (e) => {
      d.picture_seconds = Number(e.target.value);
      c.querySelectorAll(".pl-item").forEach((row) => {
        const m = this._itemMeta(row.dataset.file);
        if (m.kind !== "video") row.querySelector(".item-dur").placeholder = `Default (${d.picture_seconds || ""})`;
      });
      this._updateEditbar();
    });
    c.querySelector(".shuffle-slot").replaceWith(this._switch(d.shuffle, (on) => { d.shuffle = on; this._updateEditbar(); }));

    this._bindBreadcrumbs(c, this._playlistPath, (nextPath, force) => {
      this._playlistPath = nextPath;
      this._browse(nextPath, force);
    });
    c.querySelectorAll(".tile.folder").forEach((t) => t.addEventListener("click", () => {
      this._playlistPath = t.dataset.folder;
      this._browse(this._playlistPath);
    }));
    const plFileInput = c.querySelector(".pl-file-input");
    c.querySelector(".pl-upload")?.addEventListener("click", () => plFileInput.click());
    plFileInput?.addEventListener("change", () => {
      if (plFileInput.files.length) this._upload([...plFileInput.files], this._playlistPath);
      plFileInput.value = "";
    });
    c.querySelector(".pl-new-folder")?.addEventListener("click", () => this._createFolder(this._playlistPath));
    fileTiles.forEach((t) => t.addEventListener("click", () => {
      const name = t.dataset.name;
      if (d.items.has(name)) d.items.delete(name);
      else d.items.set(name, null);
      paint(t);
      refreshSelectedUI();
    }));
    c.querySelector(".folder-all")?.addEventListener("click", () => {
      files.forEach((f) => { if (!d.items.has(f.name)) d.items.set(f.name, null); });
      fileTiles.forEach(paint);
      refreshSelectedUI();
    });
    c.querySelector(".folder-none")?.addEventListener("click", () => {
      files.forEach((f) => d.items.delete(f.name));
      fileTiles.forEach(paint);
      refreshSelectedUI();
    });
    c.querySelector(".save").addEventListener("click", () => this._savePlaylist());
    c.querySelector(".delete")?.addEventListener("click", async () => {
      if (!confirm(`Delete the playlist ${d.old_name}?`)) return;
      if (await this._call({ type: "ha_signage/delete_playlist", name: d.old_name }, `Playlist ${d.old_name} deleted`)) {
        this._selected = null; this._draft = null;
      }
    });
  }

  async _savePlaylist() {
    const d = this._draft;
    if (this._saving || (d.old_name && !this._dirty())) return;
    if (!d.name.trim()) return this._toast("Give the playlist a name");
    if (!(d.picture_seconds >= 1)) return this._toast("Default image time needs at least 1 second");
    const payloadFiles = [];
    for (const [file, dur] of d.items.entries()) {
      const title = d.titles.get(file) || null;
      if (dur != null) {
        if (!(dur >= 1) || dur > 86400) return this._toast(`Duration for ${file} must be between 1 and 86400 seconds`);
        payloadFiles.push({ file, duration: Math.round(dur), ...(title ? { title } : {}) });
      } else {
        payloadFiles.push({ file, duration: null, ...(title ? { title } : {}) });
      }
    }
    this._saving = true;
    const ok = await this._call({
      type: "ha_signage/save_playlist", ...(d.old_name ? { old_name: d.old_name } : {}),
      name: d.name.trim(), files: payloadFiles,
      picture_seconds: Math.round(d.picture_seconds), shuffle: d.shuffle,
    }, `Playlist ${d.name.trim()} saved`);
    this._saving = false;
    if (ok) {
      this._selected = d.name.trim();
      d.name = d.name.trim();
      d.old_name = d.name;
      d.base = this._draftKey(d);
      if (this._tab === "playlists") this._renderPlaylists();
    }
  }

  // ------------------------------------------------------------ media

  async _createFolder(parentPath) {
    const raw = prompt(`New folder name${parentPath ? ` in ${parentPath}` : ""}:`);
    if (!raw || !raw.trim()) return;
    try {
      const res = await this._hass.callWS({ type: "ha_signage/create_folder", path: parentPath, name: raw.trim() });
      this._toast(`Created folder ${res.name}`);
      this._folderCache.delete(parentPath);
      await this._browse(parentPath, true);
    } catch (err) {
      this._toast(err.message || String(err));
    }
  }

  _openLightbox(f) {
    this._closeLightbox();
    if (!f?.media_url) return;
    const lb = document.createElement("div");
    lb.className = "lightbox";
    lb.innerHTML = `
      <div class="lb-bar">
        <span class="lb-title">${esc(f.title)}</span>
        <button class="lb-close" title="Close (Esc)"><ha-icon icon="mdi:close" style="--mdc-icon-size:22px"></ha-icon></button>
      </div>
      ${f.kind === "video"
        ? `<video src="${esc(f.media_url)}" controls autoplay playsinline></video>`
        : `<img src="${esc(f.media_url)}" alt="${esc(f.title)}">`}`;
    lb.addEventListener("click", (e) => { if (e.target === lb) this._closeLightbox(); });
    lb.querySelector(".lb-close").addEventListener("click", () => this._closeLightbox());
    this.shadowRoot.appendChild(lb);
  }

  _closeLightbox() {
    const lb = this.shadowRoot.querySelector(".lightbox");
    if (!lb) return false;
    lb.querySelector("video")?.pause();
    lb.remove();
    return true;
  }

  _renderMedia() {
    const { playlists } = this._data;
    const folder = this._folderCache.get(this._mediaPath);
    if (!folder && this._loadingFolder !== this._mediaPath) {
      this._browse(this._mediaPath);
    }
    const folders = folder ? folder.folders : [];
    const files = folder ? folder.files : [];
    const loading = !folder && this._loadingFolder === this._mediaPath;
    const usedBy = (name) => playlists.filter((p) => (p.files || []).includes(name)).map((p) => p.name);
    const counts = folder
      ? `${folders.length ? `${folders.length} folder${folders.length === 1 ? "" : "s"}, ` : ""}${files.length} file${files.length === 1 ? "" : "s"}`
      : "Scanning folder…";

    this._content.innerHTML = `
      <div class="uploadbar">
        <button class="btn upload" ${this._busy ? "disabled" : ""}><ha-icon icon="mdi:upload" style="--mdc-icon-size:18px"></ha-icon> Upload${this._mediaPath ? " here" : " pictures or videos"}</button>
        <button class="btn text new-folder" ${this._busy ? "disabled" : ""}><ha-icon icon="mdi:folder-plus-outline" style="--mdc-icon-size:18px"></ha-icon> New folder</button>
        <span class="secondary status">${this._busy ? esc(this._busy) : `${counts} · drop files here · double-click to preview`}</span>
        <input type="file" multiple accept="image/*,video/*" hidden>
        ${this._busy && this._progress != null ? `<div class="progress"><div style="width:${this._progress}%"></div></div>` : ""}
      </div>
      ${this._breadcrumbsHtml(this._mediaPath)}
      ${loading ? `<div class="empty">Scanning folder…</div>` : (!folders.length && !files.length
        ? `<div class="empty">This folder is empty. Upload pictures or videos or create a folder.</div>`
        : `<div class="files media" style="padding:0">${folders.map((dir) => `
          <div class="tile folder" data-folder="${esc(dir.path)}" title="${esc(dir.path)}">
            <div class="thumb"><ha-icon icon="mdi:folder"></ha-icon></div>
            <div class="label">${esc(dir.name)}</div>
          </div>`).join("")}${files.map((f) => {
          const used = usedBy(f.name);
          return `<div class="tile media-file" data-name="${esc(f.name)}" title="${esc(f.name)} (double-click to view)">
            <div class="thumb">${f.thumb ? `<img src="${esc(f.thumb)}" loading="lazy" alt="">` : `<ha-icon icon="${f.kind === "video" ? "mdi:movie-outline" : "mdi:file-image"}"></ha-icon>`}
              ${f.kind === "video" ? `<span class="badge">▶ ${fmtTime(f.duration)}</span>` : ""}</div>
            <div class="label">${esc(f.title)}</div>
            <div class="meta"><span>${used.length ? esc(used.join(", ")) : "Not in a playlist"}</span>
              <span class="actions">
                <button class="ren" data-name="${esc(f.name)}" title="Rename this file"><ha-icon icon="mdi:pencil-outline" style="--mdc-icon-size:18px"></ha-icon></button>
                <button class="del" data-name="${esc(f.name)}" title="Delete this file"><ha-icon icon="mdi:delete-outline" style="--mdc-icon-size:18px"></ha-icon></button>
              </span>
            </div>
          </div>`; }).join("")}</div>`)}`;

    this._bindBreadcrumbs(this._content, this._mediaPath, (nextPath, force) => {
      this._mediaPath = nextPath;
      this._browse(nextPath, force);
    });
    this._content.querySelectorAll(".tile.folder").forEach((t) => t.addEventListener("click", () => {
      this._mediaPath = t.dataset.folder;
      this._browse(this._mediaPath);
    }));
    this._content.querySelectorAll(".tile.media-file").forEach((t) => t.addEventListener("dblclick", (e) => {
      if (e.target.closest("button")) return;
      const f = files.find((x) => x.name === t.dataset.name);
      if (f) this._openLightbox(f);
    }));
    const input = this._content.querySelector("input[type=file]");
    this._content.querySelector(".upload").addEventListener("click", () => input.click());
    input.addEventListener("change", () => {
      if (input.files.length) this._upload([...input.files], this._mediaPath);
      input.value = "";
    });
    this._content.querySelector(".new-folder")?.addEventListener("click", () => this._createFolder(this._mediaPath));
    this._content.querySelectorAll(".ren").forEach((b) => b.addEventListener("click", async () => {
      const oldName = b.dataset.name;
      const base = oldName.split("/").pop() || oldName;
      const next = prompt("Rename file:", base);
      if (!next || !next.trim() || next.trim() === base) return;
      try {
        const res = await this._hass.callWS({ type: "ha_signage/rename_file", old_name: oldName, new_name: next.trim() });
        const plMsg = res.updated_playlists?.length ? ` (updated ${res.updated_playlists.join(", ")})` : "";
        this._toast(`Renamed to ${res.new_name.split("/").pop()}${plMsg}`);
        this._folderCache.delete(this._mediaPath);
        await this._browse(this._mediaPath, true);
        if (res.updated_playlists?.length) setTimeout(() => this._refresh(), 1200);
      } catch (err) {
        this._toast(err.message || String(err));
      }
    }));
    this._content.querySelectorAll(".del").forEach((b) => b.addEventListener("click", async () => {
      const name = b.dataset.name;
      const used = usedBy(name);
      const msg = used.length
        ? `Delete ${name}?\n\nThis file is used in these playlists:\n• ${used.join("\n• ")}\n\nDeleting it will also remove it from those playlists.`
        : `Delete ${name} from the media folder?`;
      if (!confirm(msg)) return;
      const ok = await this._call({ type: "ha_signage/delete_file", name, force: used.length > 0 }, `${name} deleted`);
      if (ok) {
        this._folderCache.delete(this._mediaPath);
        await this._browse(this._mediaPath, true);
      }
    }));
  }

  async _upload(list, targetFolder = this._mediaPath) {
    let done = 0;
    for (const [index, file] of list.entries()) {
      const label = `Uploading ${file.name}${list.length > 1 ? ` (${index + 1} of ${list.length})` : ""}`;
      this._busy = `${label}…`;
      this._progress = 0;
      this._render();
      try {
        const { status, body } = await this._send(file, targetFolder, (loaded, total) => {
          this._progress = Math.round((loaded / total) * 100);
          this._busy = loaded < total
            ? `${label}: ${this._progress}% · ${fmtSize(loaded)} of ${fmtSize(total)}`
            : `${label}: processing…`;
          const bar = this._content.querySelector(".progress > div");
          const text = this._content.querySelector(".uploadbar .status");
          if (bar) bar.style.width = `${this._progress}%`;
          if (text) text.textContent = this._busy;
        });
        if (status >= 200 && status < 300) done++;
        else this._toast(body.message || `Upload failed (${status})`);
      } catch (err) {
        this._toast(`Upload failed: ${err.message || err}`);
      }
    }
    this._busy = false;
    this._progress = null;
    if (done) this._toast(`${done} file${done === 1 ? "" : "s"} uploaded`);
    this._folderCache.delete(targetFolder);
    await this._browse(targetFolder, true);
  }

  // XMLHttpRequest, not fetch: fetch can't report upload progress.
  async _send(file, folder, onProgress) {
    const auth = this._hass.auth;
    if (auth.expired) await auth.refreshAccessToken();
    const form = new FormData();
    form.append("file", file);
    const url = folder ? `/api/ha_signage/upload?folder=${encodeURIComponent(folder)}` : "/api/ha_signage/upload";
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", url);
      xhr.setRequestHeader("Authorization", `Bearer ${auth.data.access_token}`);
      xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded, e.total); };
      xhr.onload = () => {
        let body = {};
        try { body = JSON.parse(xhr.responseText); } catch (_) { /* not JSON */ }
        resolve({ status: xhr.status, body });
      };
      xhr.onerror = () => reject(new Error("network error"));
      xhr.send(form);
    });
  }
}

function fmtSize(bytes) {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${Math.round(bytes / 1e6)} MB`;
  return `${Math.max(1, Math.round(bytes / 1e3))} kB`;
}

customElements.define("ha-signage-panel", SignagePanel);
