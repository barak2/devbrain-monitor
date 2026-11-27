/* Alpha dashboard: renders one snapshot. On this PC it reads /api/snapshot (live, every 5 s); on GitHub Pages it
   reads snapshot.json (every minute). Sections: where Alpha is now, Alpha's brain and Alpha in its world (two maps
   lit by a classroom run: live through /api/kg/stream on this PC, otherwise a replay of the newest run from the
   snapshot's progress.activity), the working plan, images and videos of the tests, and Milestone I. The earlier,
   detailed dashboard is details.html. */
(() => {
  "use strict";
  const CFG = window.DEVBRAIN || { mode: "public" };
  const LOCAL = CFG.mode === "local";
  // VM047: a labelled UI fixture replaces the newest run on this PC only (?fixture=playback_10min); never on Pages
  const FIXTURE = LOCAL ? (new URLSearchParams(location.search).get("fixture") || "").replace(/[^a-z0-9_]/g, "") : "";
  let fixtureData = null;
  const $ = (s) => document.querySelector(s);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const fileUrl = (rel) => (LOCAL ? "/evidence/" : "") + String(rel).split("/").map(encodeURIComponent).join("/");
  const NAMES = { verified: "Done", active: "Active", ready: "Ready next", pending: "Later", blocked: "Blocked", "excluded-conditional": "Optional" };
  const ORDER = ["active", "ready", "verified", "blocked", "pending", "excluded-conditional"];
  const FILTERS = [["now", "Active, next and done"], ["all", "All 72"], ["verified", "Done"], ["ready", "Ready next"], ["pending", "Later"]];
  const ui = { filter: localStorage.getItem("alpha.filter") || "now", snap: null, etag: "", got: 0, open: new Set(), more: new Set(), follow: true };
  // VM045: on phones and tablets long lists show their first rows and one button for the rest (CSS: .cut > .later)
  const cutCls = (key, n, keep) => (n > keep ? ` cut${ui.more.has(key) ? " open" : ""}` : "");
  const later = (k, keep) => (k >= keep ? "later" : "");
  const moreBtn = (key, n, keep, what) => (n > keep ? `<button class="btn ghost show-all" data-more="${key}" data-n="${n}" data-what="${esc(what)}">${ui.more.has(key) ? "Show fewer" : `Show all ${n} ${esc(what)}`}</button>` : "");

  // ------------------------------------------------------------------ theme
  function setTheme(t) {
    document.documentElement.dataset.theme = t;
    localStorage.setItem("alpha.theme", t);
  }
  setTheme(localStorage.getItem("alpha.theme") || (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark"));
  $("#theme").addEventListener("click", () => setTheme(document.documentElement.dataset.theme === "light" ? "dark" : "light"));

  // ------------------------------------------------------------------ helpers
  function ago(t) {
    const s = Math.max(0, Math.round(Date.now() / 1000 - t));
    if (s < 60) return `${s} s ago`;
    if (s < 3600) return `${Math.round(s / 60)} min ago`;
    if (s < 86400) return `${Math.round(s / 3600)} h ago`;
    return `${Math.round(s / 86400)} days ago`;
  }
  function short(text, n) {
    const t = String(text || "").replace(/\s+/g, " ").trim();
    return t.length > n ? t.slice(0, n - 1).replace(/[ ,;:.]+\S*$/, "") + "…" : t;
  }
  function link(rel, label) {
    if (!rel) return "";
    const r = String(rel).replace(/\/$/, "");
    const ok = /^(reports|docs)\//.test(r) && LOCAL && !/\/$/.test(String(rel));
    return ok ? `<a href="${fileUrl(r)}" target="_blank" rel="noopener">${esc(label || r)}</a>` : `<code>${esc(label || r)}</code>`;
  }

  // ------------------------------------------------------------------ where Alpha is now
  function renderNow(p) {
    const n = p.now || {};
    const c = p.counts || {};
    const total = p.total || 0;
    const items = p.items || [];
    const byId = Object.fromEntries(items.map((i) => [i.id, i]));
    const pct = (k) => (total ? (100 * (c[k] || 0)) / total : 0);
    const active = items.filter((i) => i.status === "active");
    const ready = items.filter((i) => i.status === "ready");
    const latest = (n.latest || []).map((l, k) => `<li class="${later(k, 3)}"><b>${esc(l.item)}${byId[l.item] ? " · " + esc(byId[l.item].title) : ""}.</b> ${esc(l.text)}${l.source ? ` <span class="small">(${link(l.source, "report")})</span>` : ""}</li>`).join("");
    const nextRows = [...active, ...ready].map((i, k) => `<div class="${later(k, 4)}"><span class="pill ${i.status}">${NAMES[i.status]}</span> <b>${esc(i.id)}</b> ${esc(i.title)}<div class="small muted">${esc(short(i.work, 150))}</div></div>`).join("");
    return `<section class="card hero" id="now" data-pane="now">
      <div class="kicker">Where Alpha is now${n.updated ? " · " + esc(n.updated) : ""}</div>
      <h1>${esc(n.headline || "Kindergarten proof of concept")}</h1>
      <div class="lead${cutCls("summary", (n.summary || []).length, 2)}">${(n.summary || []).map((s, k) => `<p class="${later(k, 2)}">${esc(s)}</p>`).join("")}</div>${moreBtn("summary", (n.summary || []).length, 2, "paragraphs")}
      <div class="stats">
        <div class="stat"><b>${c.verified || 0} <span class="muted">of ${total}</span></b><span>work items verified</span></div>
        <div class="stat"><b>${(c.active || 0) + (c.ready || 0)}</b><span>${c.active ? "active or " : ""}ready to start</span></div>
        <div class="stat"><b>${c.pending || 0}</b><span>waiting on earlier items</span></div>
        <div class="stat"><b>${c.blocked || 0}</b><span>blocked</span></div>
      </div>
      <div class="bar" title="Done ${c.verified || 0}, active ${c.active || 0}, ready ${c.ready || 0}, later ${c.pending || 0}">
        <i style="width:${pct("verified")}%;background:var(--done)"></i><i style="width:${pct("active")}%;background:var(--active)"></i>
        <i style="width:${pct("ready")}%;background:var(--ready)"></i></div>
      <div class="small muted">${esc(n.tests || "")}${n.report && LOCAL ? " · " + link(n.report.src, n.report.title || "the summary (PDF)") : ""}</div>
      <div class="cols">
        <div><h3>Latest results</h3><ul class="list${cutCls("latest", (n.latest || []).length, 3)}">${latest || "<li>No results yet.</li>"}</ul>${moreBtn("latest", (n.latest || []).length, 3, "results")}</div>
        <div><h3>Next</h3>${n.next_note ? `<p class="muted small" style="margin-top:6px">${esc(n.next_note)}</p>` : ""}<div class="next${cutCls("next", active.length + ready.length, 4)}">${nextRows || "<div>Nothing is ready.</div>"}</div>${moreBtn("next", active.length + ready.length, 4, "items")}
          <h3 style="margin-top:18px">Limits</h3><ul class="list limits${cutCls("limits", (n.limits || []).length, 2)}">${(n.limits || []).map((l, k) => `<li class="${later(k, 2)}">${esc(l)}</li>`).join("")}</ul>${moreBtn("limits", (n.limits || []).length, 2, "limits")}</div>
      </div>
    </section>`;
  }

  // ------------------------------------------------------------------ the working plan
  function itemRow(i, byId, later) {
    const waiting = (i.dependencies || []).filter((d) => (byId[d] || {}).status !== "verified");
    const line = i.status === "verified" ? short(i.result, 170)
      : i.status === "ready" ? `Ready: ${i.dependencies.length ? "everything it needs is done (" + i.dependencies.join(", ") + ")" : "needs nothing else"}`
      : i.status === "active" ? "In progress"
      : waiting.length ? `Waits for ${waiting.join(", ")}` : "";
    const deps = (i.dependencies || []).map((d) => `${esc(d)} <span class="muted">(${esc(NAMES[(byId[d] || {}).status] || "?")})</span>`).join(", ");
    const arts = (i.artifacts || []).filter(Boolean).map((a) => link(a)).join(", ");
    return `<details class="item${later ? " later" : ""}" data-id="${esc(i.id)}"${ui.open.has(i.id) ? " open" : ""}>
      <summary><span class="id">${esc(i.id)}</span><span class="t">${esc(i.title)}<small>${esc(line)}</small></span><span class="pill ${esc(i.status)}">${esc(NAMES[i.status] || i.status)}</span></summary>
      <div class="body">
        ${i.work ? `<div><b>Work.</b> ${esc(i.work)}</div>` : ""}
        ${i.acceptance ? `<div><b>Accepted when.</b> ${esc(i.acceptance)}</div>` : ""}
        <div><b>Needs.</b> ${deps || "nothing"} · <b>Checks.</b> ${esc((i.checks || []).join(", ") || "none")}</div>
        ${i.result ? `<div><b>Result.</b> ${esc(i.result)}</div>` : ""}
        ${i.uncertainty ? `<div><b>Remaining uncertainty.</b> ${esc(i.uncertainty)}</div>` : ""}
        ${i.commit ? `<div class="small muted"><b>Commits.</b> ${esc(i.commit)}</div>` : ""}
        ${arts ? `<div class="small"><b>Artifacts.</b> ${arts}</div>` : ""}
      </div></details>`;
  }
  function renderPlan(p) {
    const items = p.items || [];
    const byId = Object.fromEntries(items.map((i) => [i.id, i]));
    const want = ui.filter === "now" ? ["active", "ready", "verified"] : ui.filter === "all" ? ORDER : [ui.filter];
    const groups = ORDER.filter((s) => want.includes(s)).map((s) => {
      const rows = items.filter((i) => i.status === s);
      if (s === "verified") rows.sort((a, b) => (b.done_rank ?? 0) - (a.done_rank ?? 0));  // newest first
      const keep = s === "verified" ? 8 : rows.length;  // VM045: phones show the newest eight done items first
      return rows.length ? `<div class="group-title">${esc(NAMES[s])} · ${rows.length}${s === "verified" ? " (newest first)" : ""}</div><div class="items${cutCls("plan-" + s, rows.length, keep)}">${rows.map((i, k) => itemRow(i, byId, k >= keep)).join("")}</div>${moreBtn("plan-" + s, rows.length, keep, "done items")}` : "";
    }).join("");
    return `<section class="card" id="plan" data-pane="plan">
      <div class="kicker">The working plan</div>
      <h2>${esc(p.title || "Kindergarten proof of concept")}: ${p.total || 0} work items</h2>
      <p class="muted small" style="margin:-6px 0 14px">Each item closes only when its check passes on a real run and the evidence is recorded. Click an item for what it must show and what its run showed.</p>
      <div class="filters">${FILTERS.map(([k, l]) => `<button class="chip" data-filter="${k}" aria-pressed="${ui.filter === k}">${esc(l)}</button>`).join("")}</div>
      ${groups || '<p class="muted">No items in this view.</p>'}
    </section>`;
  }

  // ------------------------------------------------------------------ images and videos
  function renderGallery(p) {
    const media = p.media || [];
    if (!media.length) return "";
    const cards = media.map((m, k) => {
      const lt = k >= 4 ? " later" : "";
      const cap = `<div class="cap"><b>${esc(m.title)}</b><p>${esc(m.caption)}</p><span class="tag">${esc(m.item)}</span></div>`;
      if (m.kind === "video") {
        return `<div class="media wide${lt}"><video controls muted playsinline preload="metadata"${m.poster ? ` poster="${fileUrl(m.poster)}"` : ""}>
          <source src="${fileUrl(m.src)}" type="video/mp4"></video>${cap}</div>`;
      }
      return `<div class="media${/sheet|steps|map/.test(m.src) ? " wide" : ""}${lt}"><img loading="lazy" src="${fileUrl(m.src)}" alt="${esc(m.title)}" data-zoom="${k}">${cap}</div>`;
    }).join("");
    return `<section class="card" id="gallery" data-pane="more">
      <div class="kicker">Images and videos of the tests</div>
      <h2>What the runs looked like</h2>
      <div class="gallery${cutCls("gallery", media.length, 4)}">${cards}</div>${moreBtn("gallery", media.length, 4, "images and videos")}
    </section>`;
  }

  // ------------------------------------------------------------------ Milestone I
  function renderMilestone(s) {
    const t = (s.plan || {}).totals || {};
    const acc = (((s.demands || {}).groups || []).find((g) => g.id === "acceptance") || {}).rows || [];
    const details = LOCAL ? "/details" : "details.html";
    return `<section class="card" id="milestone" data-pane="more">
      <div class="kicker">Before the kindergarten</div>
      <h2>Milestone I: the pretrained child in a robot kitchen</h2>
      <p class="muted">Alpha was first built and tested on a simulated robot arm: frozen pretrained models for seeing, language and motion, plus small brain modules that learn from experience, teaching and sleep. Plan v2: ${t.done || 0} steps done, ${t.in_progress || 0} in progress. The freeze of Milestone I, the default switches and the Milestone II choices are the owner's decisions.</p>
      <div class="acc">${acc.map((r) => `<div class="${esc(r.status)}"><b>${esc(r.id)} · ${r.status === "works" ? "met" : esc(r.status)}</b>${esc(r.name)}</div>`).join("")}</div>
      <p class="small" style="margin-top:14px"><a href="${details}">The detailed Milestone I dashboard</a> (brain map, demands, tests, notes and runs) · <a href="${LOCAL ? "/legacy" : "legacy/"}">the archived pilot dashboard</a></p>
    </section>`;
  }

  // ------------------------------------------------------------------ page
  function renderFoot(s) {
    const pr = s.project || {};
    const c = s.control || {};
    const gpu = c.gpu ? `GPU ${c.gpu.util_percent ?? "?"}% (${Math.round((c.gpu.used_mb || 0) / 1024)} of ${Math.round((c.gpu.total_mb || 0) / 1024)} GB)` : "";
    const pub = c.pages && c.pages.published;
    const pages = c.pages ? `public copy: ${c.pages.on ? "published automatically" : "published by hand"}${pub && pub.utc ? ", last " + pub.utc.replace("T", " ").replace("Z", " UTC") : ""}` : "";
    return `<div>Branch <code>${esc(pr.branch || "?")}</code> · commit <code>${esc(pr.commit || "?")}</code> · snapshot ${esc(s.generated_utc || "")}</div>
      ${LOCAL ? `<div>This PC: ${esc([gpu, pages].filter(Boolean).join(" · ") || "no machine data")}. The public copy on GitHub Pages is the same page without machine information.</div>`
        : "<div>Public copy: the same page as on the development PC, without any machine information.</div>"}`;
  }
  function render() {
    const s = ui.snap;
    if (!s) return;
    const p = s.progress;
    if (!p) {
      $("#main").innerHTML = '<section class="card"><p>This snapshot has no kindergarten section yet: the dashboard server needs a restart.</p></section>';
      return;
    }
    const anchor = scrollAnchor(), y = scrollY;  // VM046: what the reader is looking at stays where it is
    $("#foot").innerHTML = renderFoot(s);
    let rebuilt = $("#sec-maps") ? renderMaps(s) : false;
    const key = JSON.stringify([{ ...p, activity: null }, (s.plan || {}).totals, s.demands, s.project, ui.filter]);
    if (key !== ui.key) {
      const first = !ui.key;
      ui.key = key;
      if (!$("#sec-top")) $("#main").innerHTML = '<div id="sec-top"></div><div id="sec-maps"></div><div id="sec-rest"></div>';
      $("#sec-top").innerHTML = renderNow(p);
      $("#sec-rest").innerHTML = renderPlan(p) + renderGallery(p) + renderMilestone(s);
      renderMaps(s);
      rebuilt = true;
      if (first) {
        if (location.hash && document.querySelector(location.hash)) document.querySelector(location.hash).scrollIntoView({ behavior: "instant" });
        else if (ui.restoredY) scrollTo({ top: ui.restoredY, behavior: "instant" });
        return;
      }
    }
    if (rebuilt) restoreAnchor(anchor, y);
  }
  // The anchor is the topmost element the reader can see that a rebuild recreates with the same identity.
  const ANCHORS = "#main section[id], #main details.item[data-id], #inspector, .mod-list, .viewer";
  function anchorSel(el) {
    if (el.matches("details.item")) return `details.item[data-id="${el.dataset.id}"]`;
    if (el.id) return `#${el.id}`;
    return `#${el.closest("[id]").id} .mod-list`;
  }
  function scrollAnchor() {
    let best = null;
    for (const el of document.querySelectorAll(ANCHORS)) {
      const r = el.getBoundingClientRect();
      if (!r.height || r.bottom <= 0 || r.top >= innerHeight) continue;
      const score = r.top >= 0 ? r.top : 1e6 - r.bottom;  // the first one starting on screen, else the one covering it
      if (!best || score < best.score) best = { el, score, top: r.top };
    }
    return best ? { sel: anchorSel(best.el), top: best.top } : null;
  }
  function restoreAnchor(a, y) {
    const el = a && document.querySelector(a.sel);
    // instant, never smooth: the page's own corrections must not glide (html has scroll-behavior: smooth for links)
    if (!el || !el.getBoundingClientRect().height) { scrollTo({ top: y, behavior: "instant" }); return; }
    const d = el.getBoundingClientRect().top - a.top;
    if (Math.abs(d) >= 0.5) scrollBy({ top: d, behavior: "instant" });
  }
  function setLive() {
    const s = ui.snap;
    const el = $("#live");
    if (!s) return;
    const fresh = Date.now() - ui.got < (LOCAL ? 15000 : 180000);
    el.classList.toggle("on", LOCAL && fresh);
    $("#live-text").textContent = LOCAL ? (fresh ? "Live on this PC" : "Not updating") : `Snapshot ${ago(s.generated_t || 0)}`;
    el.title = s.generated_utc || "";
  }
  async function load() {
    try {
      const url = LOCAL ? `/api/snapshot${ui.etag ? "?v=" + ui.etag : ""}` : `snapshot.json?t=${Date.now()}`;
      const r = await fetch(url, { cache: "no-store" });
      const j = await r.json();
      if (FIXTURE && !j.unchanged && j.progress) {
        fixtureData = fixtureData || await (await fetch(`/evidence/reports/visual_memory/playback_recordings/fixture_${FIXTURE}.json`, { cache: "no-store" })).json();
        j.progress.activity = fixtureData;
      }
      ui.got = Date.now();
      if (!j.unchanged) {
        ui.snap = j;
        ui.etag = j.etag || "";
        if (![...document.querySelectorAll("video")].some((v) => !v.paused)) render();  // never cut a playing video
      }
    } catch (e) {
      console.error(e);
      $("#live-text").textContent = "Cannot load the snapshot";
    }
    setLive();
  }

  // ------------------------------------------------------------------ Alpha's brain and world, lit by a run
  // Both maps are drawn once and stay; a player lights modules and arrows as each message of a run passes.
  // Live: while a classroom run is going, its events arrive through /api/kg/stream (this PC only). Otherwise the
  // newest run in the snapshot replays. Paced by simulated time, so a 27 s run plays in about 9 s at 3x.
  const NS = "http://www.w3.org/2000/svg";
  const BW = 172, BH = 64;
  const BPOS = {
    sensors: [16, 226], B01: [196, 96], B02: [196, 226], B03: [196, 356],
    B04: [404, 96], B05: [404, 226], B06: [404, 356],
    B07: [612, 40], B08: [800, 40], B09: [612, 166], B10: [800, 166], B11: [612, 292], B12: [800, 292],
    B13: [1008, 96], B14: [1008, 226], B15: [1008, 356], body: [1212, 226],
    people: [196, 482], B16: [612, 482], B17: [800, 482], B18: [1008, 482],
  };
  const EXT = { sensors: ["Senses", "camera and body"], body: ["Body", "walks, looks, holds"], people: ["People", "parent, teacher, peers"] };
  const MGROUPS = { "learning modules": ["B09", "B10", "B11", "B13", "B18"], "small learners": ["B10", "B11", "B13"] };
  const PEOPLE = { parent: "parent", teacher: "teacher", peer: "peer", "peer.a": "peer A", "peer.b": "peer B" };
  const bw = (id) => (id in EXT ? 160 : BW);
  const bcenter = (id) => [BPOS[id][0] + bw(id) / 2, BPOS[id][1] + BH / 2];
  function brainEdges(brain) {
    const out = [];
    for (const i of brain.interfaces || []) {
      const prods = String(i.producer).split("/").map((p) => p.trim()).map((p) => (PEOPLE[p] ? "people" : p)).filter((p) => BPOS[p]);
      let cons = [];
      for (const c of i.consumers || []) {
        if (c === "learner") cons.push(...(i.code_consumers || []).filter((x) => BPOS[x]));
        else if (MGROUPS[c]) cons.push(...MGROUPS[c]);
        else if (BPOS[c]) cons.push(c);
      }
      for (const p of new Set(prods)) for (const c of new Set(cons)) if (p !== c) out.push({ i, from: p, to: c });
    }
    return out;
  }
  function bpath(a, b) {
    const [x1, y1] = BPOS[a], [x2, y2] = BPOS[b];
    const cx1 = x1 + bw(a) / 2, cx2 = x2 + bw(b) / 2;
    if (Math.abs(cx1 - cx2) < 30) {
      const down = y2 > y1, sy = down ? y1 + BH : y1, ty = down ? y2 : y2 + BH;
      return `M${cx1 - 10} ${sy} C${cx1 - 56} ${sy + (down ? 30 : -30)}, ${cx2 - 56} ${ty + (down ? -30 : 30)}, ${cx2 - 10} ${ty}`;
    }
    const fwd = cx2 > cx1, sx = fwd ? x1 + bw(a) : x1, tx = fwd ? x2 : x2 + bw(b), sy = y1 + BH / 2, ty = y2 + BH / 2;
    const dx = Math.max(40, Math.abs(tx - sx) / 2);
    return fwd ? `M${sx} ${sy} C${sx + dx} ${sy}, ${tx - dx} ${ty}, ${tx} ${ty}` : `M${sx} ${sy} C${sx - dx} ${sy + 40}, ${tx + dx} ${ty + 40}, ${tx} ${ty}`;
  }
  function brainSvg(brain, insp) {
    const mods = Object.fromEntries((brain.modules || []).map((m) => [m.id, m]));
    const ins = Object.fromEntries(((insp || {}).modules || []).map((m) => [m.id, m]));
    const band = (x, y, w, h, label) => `<rect class="band" x="${x}" y="${y}" width="${w}" height="${h}" rx="16"/><text class="band-l" x="${x + 14}" y="${y + 20}">${label}</text>`;
    const node = (id) => {
      const [x, y] = BPOS[id];
      if (EXT[id]) return `<g class="mn ext" data-n="${id}"><rect x="${x}" y="${y}" width="160" height="${BH}" rx="12"/><text class="t1" x="${x + 14}" y="${y + 27}">${esc(EXT[id][0])}</text><text class="t2" x="${x + 14}" y="${y + 46}">${esc(EXT[id][1])}</text><text class="cnt" x="${x + 146}" y="${y + 22}" text-anchor="end"></text></g>`;
      const m = mods[id] || { id, name: id, status: "missing" };
      const nm = String(m.short || m.name);
      const im = ins[id];
      const ic = im ? INSP_CLASS[im.state] || "" : "";
      const tag = !im ? "" : im.state === "in process" ? "inside another module" : im.state === "inactive" ? (im.built === "not built" ? "not built yet" : "idle in this run") : "";
      return `<g class="mn st-${esc(m.status)} ${ic}" data-n="${id}"><title>${esc(m.id + " " + m.name + ": " + (m.plain || "") + (im ? " (in this run: " + im.state + ", " + im.why + ")" : ""))}</title><rect x="${x}" y="${y}" width="${BW}" height="${BH}" rx="12"/>
        <text class="t0" x="${x + 14}" y="${y + 21}">${id}</text><text class="t1" x="${x + 14}" y="${y + 43}">${esc(nm.length > 19 ? nm.slice(0, 18) + "…" : nm)}</text><text class="t3" x="${x + 14}" y="${y + 58}">${esc(tag)}</text><text class="cnt" x="${x + BW - 12}" y="${y + 21}" text-anchor="end"></text></g>`;
    };
    return `<svg viewBox="0 0 1390 566" role="img" aria-label="Alpha's brain: 18 modules and the messages between them">
      ${band(184, 64, 196, 368, "Senses")}${band(392, 64, 196, 368, "Perception")}${band(600, 8, 384, 362, "Thinking")}${band(996, 64, 196, 368, "Action")}${band(600, 450, 592, 108, "Body and sleep")}
      <g class="edges">${brainEdges(brain).map((e) => `<path d="${bpath(e.from, e.to)}" data-e="${e.from}>${e.to}"><title>${esc(e.i.id + " " + e.i.name)}</title></path>`).join("")}</g>
      ${Object.keys(BPOS).map(node).join("")}<g class="fx"></g></svg>`;
  }
  // ------------------------------------------------------------------ K048: the brain inspectors
  // What a module is in the classroom and what it did in the run the map shows (progress.inspectors), with its traces
  // to evidence as devbrain/tools/kg_inspectors_check.py stored them.
  const INSP_CLASS = { active: "in-on", "in process": "in-proc", inactive: "in-off" };
  const LEARN = {
    frozen: "a pretrained model, frozen: never trained here", learned: "learned: trained only in a learning transaction while Alpha rests (B18)",
    memory: "it remembers: written by experience, not trained", supplied: "supplied: an endowment, never learned",
    fixed: "fixed rules and declared numbers", machinery: "the learning machinery: it trains the learned heads", none: "not built",
  };
  const obj = (o) => String(o || "").replace(/^object\./, "").replace(/_/g, " ");
  const words = (a) => String(a || "").replace(/_/g, " ");
  const termStr = (t) => Object.entries(t || {}).map(([k, v]) => (typeof v === "number" ? `${k.replace(/_/g, " ")} ${v < 0 ? "−" : "+"}${Math.abs(v).toFixed(2)}` : `${k.replace(/_/g, " ")}: ${v}`)).join(", ");
  function traceBlock(id, T) {
    if (!T) return "";
    if (id === "B13") {
      const d = (T.decisions || []).find((x) => /selector_B_selector/.test(x.report)) || (T.decisions || [])[0];
      if (!d) return "";
      const li = (x) => `<li><b>Tick ${x.tick}.</b> Goal: ${esc(words(x.goal.action || x.goal.act))} ${esc(obj(x.goal.object))}. Options: ${x.options.map((o) => `${esc(words(o.option))}${o.object ? " " + esc(obj(o.object)) : ""} = ${Number(o.score).toFixed(2)}${Object.keys(o.terms || {}).length ? ` (${esc(termStr(o.terms))})` : ""}${o.guarded ? " · <b>guarded</b>: " + esc(o.permission || "refused") : ""}`).join("; ")}. Chose <b>${esc(words(x.choice))}</b>${x.choice_ok ? " (the best option the guard admits)" : ""}.<div class="small muted">Evidence: ${x.evidence.map((e) => `${esc(e.speaker)}: “${esc(e.text)}” <code>${esc(e.id)}</code>${e.found ? "" : " (not found)"}`).join(" · ")}</div></li>`;
      return `<h4>Its decisions, traced to the messages behind them</h4><p class="small muted">From ${link(d.report)} (run <code>${esc(d.run)}</code>); every score is the sum of its terms, and every message was found in the run's log.</p><ul class="insp-list">${d.decisions.map(li).join("")}</ul>`;
    }
    if (id === "B18") {
      const u = T.updates || {};
      const rows = (u.transactions || []).map((t) => `<tr><td>${t.n}</td><td>${esc(t.head)}</td><td>${esc(t.result)}</td><td>${t.data ? `${t.found} of ${t.data}` : "none"}</td><td class="small">${esc(t.reason)}</td></tr>`).join("");
      return `<h4>Its updates, traced to Alpha's results</h4><p class="small muted">From ${link(u.report)}: each data row is a real result (I07) found in its run's log.</p><table><tr><th>#</th><th>Head</th><th>Result</th><th>Results found</th><th>Why</th></tr>${rows}</table>`;
    }
    if (id === "B01" || id === "B03") {
      const f = T.features || {};
      const ex = (f.examples || []).filter((x) => x.from === id);
      return `<h4>Its features, traced to their frames</h4><p class="small muted">In <code>${esc(f.run)}</code>: ${f.traced} of ${f.n} feature messages (I02) were read back from the run's frame store with their hashes recomputed, each with its camera frame (I01) at the same tick.</p>${ex.length ? `<ul class="insp-list">${ex.map((x) => `<li>Tick ${x.tick}, ${esc(x.part)} features to ${esc(x.to)}: frame <code>${esc(x.frame_id)}</code>, features <code>${esc(String(x.features_ref).slice(0, 16))}…</code></li>`).join("")}</ul>` : ""}`;
    }
    return "";
  }
  function renderInspector() {
    const el = $("#inspector");
    if (!el) return;
    const I = ((ui.snap || {}).progress || {}).inspectors || {};
    for (const n of document.querySelectorAll("#brain-map .mn.sel, .mod-list .sel")) n.classList.remove("sel");
    const id = ui.inspect;
    if (!id) { el.innerHTML = `<p class="small muted">Click a module to see what it is in the classroom, what it did in this run, and the evidence behind it.</p>`; return; }
    const node = document.querySelector(`#brain-map .mn[data-n="${id}"]`);
    if (node) node.classList.add("sel");
    const li = document.querySelector(`.mod-list [data-mod="${id}"]`);
    if (li) li.classList.add("sel");
    const m = (I.modules || []).find((x) => x.id === id);
    const b = (((ui.snap || {}).brain || {}).modules || []).find((x) => x.id === id) || {};
    if (!m) { el.innerHTML = `<p class="small muted">No inspector data for ${esc(id)} yet.</p>`; return; }
    const label = { active: "active in this run", "in process": "inside another module", inactive: "inactive" }[m.state] || m.state;
    const cs = [...new Set([...Object.keys(m.sent || {}), ...Object.keys(m.received || {})])].sort();
    const row = (c) => {
      const sn = (m.sent || {})[c], rc = (m.received || {})[c], a = sn || rc;
      return `<tr><td>${esc(c)}</td><td>${sn ? sn.n : ""}</td><td>${rc ? rc.n : ""}</td><td>${a.first ?? ""}–${a.last ?? ""}</td><td><code>${esc(a.example)}</code></td></tr>`;
    };
    const acks = Object.entries(m.acks || {}).map(([k, v]) => `${esc(k)} ${v}`).join(", ");
    const msgs = cs.length ? `<table><tr><th>Message</th><th>Sent</th><th>Received</th><th>Ticks</th><th>One of them</th></tr>${cs.map(row).join("")}</table>${acks ? `<p class="small muted">Acknowledged: ${acks}.</p>` : ""}` : "";
    const ck = I.checked ? `Checked by kg_inspectors_check: ${esc(I.checked.verdict)} (commit ${esc(I.checked.code_commit)}).` : "";
    el.innerHTML = `<div class="insp-head"><b>${esc(id)} · ${esc(b.short || b.name || "")}</b> <span class="ip ${INSP_CLASS[m.state] || ""}">${esc(label)}</span> <span class="small muted">${esc(m.why)}</span></div>
      <p>${esc(m.does)}</p>
      <dl class="insp-dl"><dt>Built in</dt><dd>${esc(m.built)}</dd><dt>How it learns</dt><dd>${esc(LEARN[m.learns] || m.learns)}</dd>
        <dt>Its state lives in</dt><dd>${(m.state_in || []).length ? m.state_in.map(esc).join("; ") : "nothing kept"}</dd>
        <dt>Code</dt><dd>${(m.code || []).length ? m.code.map((c) => `<code>${esc(c)}</code>`).join(" ") : "none yet"}</dd>
        <dt>Evidence</dt><dd>${(m.evidence || []).map((e) => link(e)).join(" · ") || "none yet"}</dd></dl>
      ${msgs}${traceBlock(id, I.traces)}
      <p class="small muted">Run shown: <code>${esc(I.run)}</code>. ${ck}</p>`;
  }
  // The classroom around Alpha: who and what sends Alpha messages, and where its actions go.
  const WN = {
    operator: [400, 14, 220, 62, "You, the operator", "pause and stop at any time", ["K012"]],
    parent: [16, 104, 200, 54, "Parent", "", ["K023"]], teacher: [16, 176, 200, 54, "Teacher", "", ["K023"]],
    peer_a: [16, 248, 200, 54, "Peer A", "", ["K023"]], peer_b: [16, 320, 200, 54, "Peer B", "", ["K023"]],
    alpha: [330, 104, 360, 270, "Alpha", "", ["K025"]],
    classroom: [800, 104, 214, 112, "Classroom", "Godot 4: room, furniture, toys", ["K017", "K009"]],
    body: [800, 262, 214, 112, "Alpha's body", "walks, looks, picks up", ["K018", "K014"]],
    evaluator: [400, 420, 220, 62, "Evaluator", "keeps the true answers", ["K013"]],
    evidence: [800, 420, 214, 62, "Evidence", "reports for the scientist", ["K001"]],
  };
  const WE = [["classroom", "alpha", "sees and feels"], ["alpha", "body", "actions"], ["body", "alpha", "results"],
    ["body", "classroom", "moves in the room"], ["parent", "alpha", "speech"], ["teacher", "alpha", "speech"], ["peer_a", "alpha", "speech"],
    ["peer_b", "alpha", "speech"], ["operator", "alpha", "pause · stop"],
    ["evaluator", "evidence", "outcomes"], ["evaluator", "alpha", "never to Alpha"]];
  function wanchor(a, b) {  // the point on a's border facing b
    const [x, y, w, h] = WN[a], [x2, y2, w2, h2] = WN[b];
    const cx = x + w / 2, cy = y + h / 2, dx = x2 + w2 / 2 - cx, dy = y2 + h2 / 2 - cy;
    const sx = dx === 0 ? Infinity : (w / 2) / Math.abs(dx), sy = dy === 0 ? Infinity : (h / 2) / Math.abs(dy), k = Math.min(sx, sy);
    return [cx + dx * k, cy + dy * k];
  }
  function wpath(a, b, off = 0) {
    const [x1, y1] = wanchor(a, b), [x2, y2] = wanchor(b, a);
    const nx = -(y2 - y1), ny = x2 - x1, n = Math.hypot(nx, ny) || 1;
    return `M${x1 + (nx / n) * off} ${y1 + (ny / n) * off} L${x2 + (nx / n) * off} ${y2 + (ny / n) * off}`;
  }
  function worldSvg(brain, p) {
    const st = Object.fromEntries((p.items || []).map((i) => [i.id, i.status]));
    const status = (ids) => (ids.every((i) => st[i] === "verified") ? "done" : ids.some((i) => st[i] === "verified" || st[i] === "active") ? "part" : "todo");
    const pair = new Set(WE.map(([a, b]) => `${a}>${b}`));
    const edges = WE.map(([a, b, label]) => {
      const off = pair.has(`${b}>${a}`) ? 9 : 0, d = wpath(a, b, off), never = label === "never to Alpha";
      const [x1, y1] = wanchor(a, b), [x2, y2] = wanchor(b, a), mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
      const showLabel = !["teacher", "peer_a", "peer_b"].includes(a) && !(a === "body" && b === "alpha");
      return `<path class="we ${never ? "never" : ""}" d="${d}" data-e="${a}>${b}" marker-end="url(#wa)"/>${showLabel ? `<text class="wl" x="${mx + (a === "alpha" && b === "body" ? 0 : 0)}" y="${my - (Math.abs(x2 - x1) > Math.abs(y2 - y1) ? 8 : -4)}" text-anchor="middle">${esc(label)}</text>` : ""}`;
    }).join("");
    const box = (id) => {
      const [x, y, w, h, title, sub, items] = WN[id], s = status(items);
      const people = ["parent", "teacher", "peer_a", "peer_b"].includes(id);
      return `<g class="wn s-${s}" data-w="${id}"><title>${esc(title + (s === "todo" ? " (not built yet: " + items.join(", ") + ")" : ""))}</title><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14"/>
        <text class="t1" x="${x + 14}" y="${y + (people ? 33 : 28)}">${esc(title)}</text>${sub ? `<text class="t2" x="${x + 14}" y="${y + 50}">${esc(sub)}</text>` : ""}
        ${people && s === "todo" ? `<text class="t2" x="${x + w - 12}" y="${y + 33}" text-anchor="end">no body yet</text>` : ""}</g>`;
    };
    const mods = brain.modules || [];
    const [ax, ay] = WN.alpha;
    const grid = mods.map((m, k) => {
      const cx = ax + 22 + (k % 6) * 54, cy = ay + 62 + Math.floor(k / 6) * 64;
      return `<g class="cell st-${esc(m.status)}" data-c="${m.id}"><title>${esc(m.id + " " + m.name)}</title><rect x="${cx}" y="${cy}" width="46" height="52" rx="9"/><text x="${cx + 23}" y="${cy + 22}" text-anchor="middle" class="c0">${m.id}</text><text x="${cx + 23}" y="${cy + 40}" text-anchor="middle" class="c1">${esc(String(m.short || m.name).split(/[ /]/)[0].slice(0, 7))}</text></g>`;
    }).join("");
    return `<svg viewBox="0 0 1030 496" role="img" aria-label="Alpha in its world: the classroom, the body, the people, the evaluator and you">
      <defs><marker id="wa" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z"/></marker></defs>
      <g class="edges">${edges}</g>${Object.keys(WN).map(box).join("")}
      <text class="t2" x="${ax + 22}" y="${ay + 46}">the brain: 18 modules (lit while they work)</text>${grid}<g class="fx"></g></svg>`;
  }

  const WORLD_OF = (id, it) => (id === "sensors" ? "classroom" : id === "body" ? "body" : /^B\d\d$/.test(id) ? "alpha"
    : id === "peer" ? ((it && it.who) === "peer.b" ? "peer_b" : "peer_a") : WN[id] ? id : null);
  const BRAIN_OF = (id) => (PEOPLE[id] ? "people" : BPOS[id] ? id : null);
  const MODN = () => Object.fromEntries((((ui.snap || {}).brain || {}).modules || []).map((m) => [m.id, m.short || m.name]));
  function stepName(it) {
    const m = /^k\d+-\d+-(.+)$/.exec(it.a || "");
    return (m ? m[1] : it.x || "an action").replace(/_/g, " ");
  }
  function sentence(it) {
    const who = PEOPLE[it.who] || PEOPLE[it.f] || it.f;
    if (it.c === "I01") return null;
    if (it.c === "limit") return ["no", `Safety check refused ${stepName(it)}: ${it.x}`];
    if (it.c === "I06" && it.to === "B15") return ["think", `Decides: ${stepName(it)}`];
    if (it.c === "I06" && it.to === "body") return ["act", `Safety check passed; the body starts: ${stepName(it)}`];
    if (it.c === "I07") {
      if (it.r === "duplicate") return ["think", `Body: ignored a second copy of ${stepName(it)}`];
      const how = { completed: "done", failed: "failed", rejected: "refused", cancelled: "cancelled", expired: "too late, not done" }[it.r] || it.r || "";
      const why = it.why && it.r !== "completed" ? ` (${String(it.why).replace(/_/g, " ")})` : "";
      return [it.r === "completed" ? "ok" : "no", `Body: ${stepName(it)}, ${how}${why}${it.m ? `, ${(+it.m).toFixed(2)} m from where it started` : ""}`];
    }
    if (it.c === "I10") return it.s === "rejected" ? ["no", `The privacy guard stopped a message from the ${who}`] : ["say", `The ${who} says: “${it.x || "…"}”`];
    if (it.c === "I12") return it.s === "rejected" ? ["no", "The privacy guard kept the evaluator's answers from Alpha"] : ["ok", "The evaluator recorded the true outcome (never shown to Alpha)"];
    const n = MODN();
    return ["think", `${n[it.f] || it.f} → ${n[it.to] || it.to}: ${it.c}`];
  }
  function fromRecord(rec) {  // a live log line, as the snapshot's activity items
    if (rec.kind === "note") return rec.what === "limited" ? { t: rec.t_sim ?? rec.tick, c: "limit", f: "B15", to: "B15", s: "limited", x: rec.reason || "out of bounds", a: rec.action_id } : null;
    if (rec.kind !== "event") return null;
    const p = rec.payload || {}, it = { t: rec.t_capture_sim, c: rec.contract, f: rec.source_module, to: rec.destination_module, s: rec.status };
    if (it.c === "I06") Object.assign(it, { x: p.selected_option, a: p.action_id });
    else if (it.c === "I07") { const o = p.outcome || {}; Object.assign(it, { x: o.skill, a: o.action_id, r: o.status, m: o.moved_m, why: o.code && o.code !== "ok" ? o.code : undefined }); }
    else if (it.c === "I10" && it.s === "emitted") { const c = p.content || {}; Object.assign(it, { x: String(c.text || "").slice(0, 160), who: c.speaker }); }
    return it;
  }

  const act = { key: "", run: null, items: [], i: 0, playing: false, live: null, timer: 0, speed: 3, frames: 0, counts: {}, feed: [], seq: 0, tick: 0, total: 0, done: false, raf: 0 };
  function pulse(svg, sel) {
    const el = svg && svg.querySelector(sel);
    if (!el) return;
    el.classList.remove("lit");
    void el.getBBox();
    el.classList.add("lit");
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove("lit"), 900);
  }
  const REDUCED = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  function packet(svg, d, bad) {  // decorative: none when the reader asks for reduced motion
    const fx = svg && svg.querySelector(".fx");
    if (!fx || !d || REDUCED()) return;
    const p = document.createElementNS(NS, "path");
    p.setAttribute("d", d);
    p.setAttribute("class", bad ? "pk bad" : "pk");
    p.setAttribute("pathLength", "100");
    fx.appendChild(p);
    setTimeout(() => p.remove(), 950);
  }
  function show(it) {
    const bs = $("#brain-map svg"), ws = $("#world-map svg");
    const bad = it.s === "rejected" || it.c === "limit";
    act.tick = Math.max(act.tick, it.t || 0);
    if (it.c === "I01") act.frames += 1;
    const bf = BRAIN_OF(it.f), bt = BRAIN_OF(it.to);
    if (bf) { pulse(bs, `[data-n="${bf}"]`); litMod(bf); }
    if (bt && bt !== bf) { pulse(bs, `[data-n="${bt}"]`); litMod(bt); }
    if (bf && bt && bf !== bt) packet(bs, bs && bs.querySelector(`[data-e="${bf}>${bt}"]`) ? bpath(bf, bt) : `M${bcenter(bf)} L${bcenter(bt)}`, bad);
    for (const id of new Set([bf, bt].filter(Boolean))) act.counts[id] = (act.counts[id] || 0) + 1;
    for (const id of [it.f, it.to]) if (/^B\d\d$/.test(id || "")) pulse(ws, `[data-c="${id}"]`);
    const wf = WORLD_OF(it.f, it), wt = it.c === "I12" && it.to !== "evidence" ? "alpha" : WORLD_OF(it.to, it);
    if (wf && wf !== "alpha") pulse(ws, `[data-w="${wf}"]`);  // Alpha's own box stays calm: its modules light
    if (wt && wt !== wf) { if (wt !== "alpha") pulse(ws, `[data-w="${wt}"]`); packet(ws, wpath(wf || "classroom", wt, 0), bad); }
    if (it.c === "I06" && it.to === "body") { pulse(ws, '[data-w="classroom"]'); packet(ws, wpath("body", "classroom"), false); }
    const s = sentence(it);
    if (s) { act.feed.unshift([s[0], s[1], it.t, ++act.seq]); act.feed.length = Math.min(act.feed.length, 9); }
    drawSoon();  // every event is counted above; the page is redrawn at most once per frame
  }
  function drawSoon() {  // the next frame, or within 200 ms where frames are paused (a covered window, some webviews)
    if (act.raf) return;
    const go = () => { cancelAnimationFrame(act.raf); clearTimeout(act.rafT); act.raf = 0; drawFeed(); };
    act.raf = requestAnimationFrame(go);
    act.rafT = setTimeout(go, 200);
  }
  function drawFeed() {  // VM044: keyed, in-place updates; nothing above the maps changes height
    const bs = $("#brain-map svg");
    for (const [id, n] of Object.entries(act.counts)) {
      const c = bs && bs.querySelector(`[data-n="${id}"] .cnt`); if (c && c.textContent !== String(n)) c.textContent = n;
      const l = document.querySelector(`.mod-list [data-mc="${id}"]`); if (l && l.textContent !== String(n)) l.textContent = n;
    }
    const t = (n) => (n == null ? "" : `${(n / 60).toFixed(1)} s`);
    const rows = act.feed.length ? act.feed.map(([k, txt, tk, q]) => [String(q), k, `<span class="ft">${t(tk)}</span>${esc(txt)}`])
      : [["idle", "idle", act.items.length ? "Press Replay to watch the last run." : "No classroom run yet."]];
    for (const el of document.querySelectorAll(".feed")) {
      const keep = new Set(rows.map((r) => r[0]));
      for (const li of [...el.children]) if (!keep.has(li.dataset.k)) li.remove();
      let at = el.firstChild;
      for (const [k, cls, html] of rows) {
        let li = [...el.children].find((x) => x.dataset.k === k);
        if (!li) { li = document.createElement("li"); li.dataset.k = k; li.className = `f-${cls}`; li.innerHTML = html; }
        else if (k === "idle" && li.innerHTML !== html) li.innerHTML = html;
        if (li !== at) el.insertBefore(li, at); else at = at.nextSibling;
        at = li.nextSibling;
      }
    }
    const now = act.feed[0];
    for (const el of document.querySelectorAll(".now-line")) { const txt = now ? now[1] : ""; if (el.textContent !== txt) { el.textContent = txt; el.title = txt; } }
    drawBar();
  }
  function drawBar() {  // VM044: built once per bar, then only its texts change (the buttons keep their identity and focus)
    const a = ((ui.snap || {}).progress || {}).activity;
    const total = act.total || (a && a.tick) || 0;
    const mode = act.live ? "Live" : act.playing ? "Replaying" : act.done ? "Replayed" : "Last run";
    const name = act.run && act.run.startsWith("ui-fixture/") ? "Not Alpha · synthetic UI fixture · " : act.run ? act.run.replace(/^kg_(k\d+)_(?:[a-z]+_)?(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)\d\d\/?/, (m, k, y, mo, d, h, mi) => `${k.toUpperCase()} · ${d}.${mo} ${h}:${mi} · `) : "none";
    const prog = act.tick ? `${(act.tick / 60).toFixed(1)}${total >= act.tick ? ` of ${(total / 60).toFixed(1)}` : ""} s` : "";
    const set = (el, txt) => { if (el.textContent !== txt) el.textContent = txt; };
    for (const el of document.querySelectorAll(".runbar")) {
      if (!el.querySelector("[data-act=replay]")) {
        el.innerHTML = `<span class="txt"><span class="l1"><span class="mode"></span><span class="run"></span></span><span class="prog"><span class="pv"></span><span class="sim"> simulated</span></span></span>`
          + `<button class="btn" data-act="replay"></button><button class="btn ghost" data-act="speed" title="Playback speed"></button>`;
      }
      const m = el.querySelector(".mode");
      set(m, mode);
      m.classList.toggle("live", !!act.live);
      set(el.querySelector(".run"), name);
      el.querySelector(".run").title = name;
      set(el.querySelector(".pv"), prog);
      el.querySelector(".sim").hidden = !prog;
      el.querySelector(".prog").title = prog ? `${prog} of classroom time simulated` : "";
      const rb = el.querySelector("[data-act=replay]");
      rb.disabled = !act.items.length || !!act.live;
      set(rb, act.playing && !act.live ? "Pause" : act.paused ? "Resume" : "▶ Replay");
      rb.title = "Pauses or replays this recording only; Alpha itself is not affected";
      set(el.querySelector("[data-act=speed]"), `${act.speed}×`);
      let fb = el.querySelector("[data-act=follow]");
      if (!fb) {
        fb = document.createElement("button");
        fb.className = "btn ghost";
        fb.dataset.act = "follow";
        el.insertBefore(fb, rb);
      }
      fb.hidden = ui.follow && !act.pending;
      set(fb, act.pending ? "New run" : "Follow");
      fb.title = act.pending ? "A newer run is waiting: show it and follow new runs again" : "Follow new runs again";
    }
  }
  function stop() { clearTimeout(act.timer); act.playing = false; act.paused = false; }
  function play(items, total) {
    stop();
    Object.assign(act, { items, i: 0, frames: 0, counts: {}, feed: [], tick: 0, total, playing: true, done: false });
    drawSoon();
    for (const c of document.querySelectorAll("#brain-map .cnt, .mod-list .mc")) c.textContent = "";
    tick();
  }
  function tick() {
    if (!act.playing) return;
    if (act.i >= act.items.length) {
      if (act.live) { act.timer = setTimeout(tick, 120); return; }
      act.playing = false; act.done = true; drawBar(); return;
    }
    const it = act.items[act.i++];
    show(it);
    const nxt = act.items[act.i];
    const dt = nxt ? Math.min(0.9, Math.max(0.02, (((nxt.t ?? it.t) || 0) - (it.t || 0)) / 60 / act.speed)) : 0.05;
    act.timer = setTimeout(tick, dt * 1000);
  }
  function goLive(a) {
    if (act.live) act.live.close();
    const es = new EventSource(`/api/kg/stream?ep=${a.episode || 0}&run=${encodeURIComponent(a.run)}`);
    act.live = es;
    act.run = a.run;
    play([], a.tick || 0);
    const take = (m) => { try { const it = fromRecord(JSON.parse(m.data)); if (it) act.items.push(it); } catch (e) { /* not a log line */ } };
    es.addEventListener("event", take);
    es.addEventListener("note", take);
    es.addEventListener("status", (m) => { try { const s = JSON.parse(m.data).status || {}; act.total = Math.max(act.total, s.tick || 0); } catch (e) { /* ignore */ } });
    es.addEventListener("end", () => { es.close(); act.live = null; drawBar(); });
    es.onerror = () => { if (es.readyState === 2) { act.live = null; drawBar(); } };
  }
  const running = (st) => !!st && !["finished", "stopped", "failed", "error"].includes(st);  // starting, running, inference, paused
  async function watchRuns() {  // this PC: attach to a classroom run the moment it starts (runs can last 2 s)
    if (!LOCAL || act.live || !ui.follow || !$("#brain-map")) return;
    try {
      const runs = await (await fetch("/api/kg/runs", { cache: "no-store" })).json();
      const n = runs[0];
      if (n && running(n.state) && n.run !== act.run) goLive({ run: n.run, episode: n.episodes[n.episodes.length - 1], tick: 0 });
    } catch (e) { /* the next look will do */ }
  }
  function renderMaps(s) {
    const a = (s.progress || {}).activity;
    const brain = s.brain || {};
    const insp = (s.progress || {}).inspectors || {};
    const key = JSON.stringify([(brain.modules || []).map((m) => [m.id, m.status]), (s.progress.items || []).map((i) => i.status),
      insp.run, (insp.modules || []).map((m) => [m.id, m.state])]);
    let rebuilt = false;
    if (key !== act.key || !$("#brain-map svg")) {
      rebuilt = true;
      act.key = key;
      $("#sec-maps").innerHTML = `<section class="card maps" id="brain" data-pane="brain"><div class="sec-head"><h2>Alpha's brain</h2><p>Each box is a module; arrows are the typed messages between them. While a run plays, a module lights up when it receives or sends a message, and the number counts its messages.</p></div>
        <div class="runbar"></div><div class="now-line"></div><div class="viewer" id="brain-viewer">${VBAR}<div class="map" id="brain-map">${brainSvg(brain, insp)}</div></div>
        <div class="insp-legend">In the run shown: <span class="lg lg-on">active</span> sent or received messages · <span class="lg lg-proc">inside another module</span> worked inside another module's call · <span class="lg lg-off">faded</span> inactive (not built yet, or idle in this run). Click a module to inspect it.</div>${modList(brain, insp)}
        <div class="inspector" id="inspector"></div></section>
        <section class="card maps" id="world" data-pane="world"><div class="sec-head"><h2>Alpha in its world</h2><p>The classroom around Alpha's brain: what it sees, what its body does, the people (no bodies yet), the evaluator who keeps the answers, and you.</p></div>
        <div class="runbar"></div><div class="world-grid"><div class="viewer" id="world-viewer">${VBAR}<div class="map" id="world-map">${worldSvg(brain, s.progress)}</div></div><div class="side-feed"><h3>What is being processed</h3><ul class="feed"></ul></div></div></section>`;
      drawFeed();
      applyVB("brain-map");
      applyVB("world-map");
    }
    renderInspector();
    if (!a) return rebuilt;
    const fresh = a.run !== act.run || (LOCAL && running(a.state) && !act.live);
    if (!fresh) return rebuilt;
    if (!ui.follow && act.run !== null) {  // VM046: the reader is inspecting; the newer run waits behind a button
      if (!act.pending || act.pending.run !== a.run) { act.pending = a; drawBar(); }
      return rebuilt;
    }
    switchTo(a);
    return rebuilt;
  }
  function switchTo(a) {
    const first = act.run === null;
    act.pending = null;
    act.run = a.run;
    act.items = a.items || [];
    if (LOCAL && running(a.state)) goLive(a);
    else if (!first || !act.done) play(a.items || [], a.tick || 0);  // a new run appeared, or the page just opened
    drawBar();
  }
  function setFollow(on) {
    if (ui.follow === on) return;
    ui.follow = on;
    saveState();
    drawBar();
  }

  // ------------------------------------------------------------------ VM045: one view at a time on phones and tablets
  const PHONE = matchMedia("(max-width: 860px)");
  const VIEW_OF = { now: "now", brain: "brain", world: "world", plan: "plan", gallery: "more", milestone: "more", more: "more" };
  const HASH_OF = { now: "#now", brain: "#brain", world: "#world", plan: "#plan", more: "#gallery" };
  function setView(v) {
    v = VIEW_OF[v] || "now";
    document.body.dataset.view = v;
    for (const b of document.querySelectorAll(".tabbar [data-view]")) b.setAttribute("aria-pressed", String(b.dataset.view === v));
    localStorage.setItem("alpha.view", v);
    if (typeof saveState === "function") saveState();
  }
  setView(VIEW_OF[(location.hash || "").slice(1)] || localStorage.getItem("alpha.view") || "now");
  function litMod(id) {
    const el = document.querySelector(`.mod-list [data-mod="${id}"]`);
    if (!el) return;
    el.classList.add("lit");
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove("lit"), 900);
  }
  function modList(brain, insp) {  // the map's modules as readable buttons (phones and tablets)
    const st = Object.fromEntries(((insp || {}).modules || []).map((m) => [m.id, m.state]));
    const mods = (brain.modules || []).filter((m) => /^B\d\d$/.test(m.id));
    return `<ul class="mod-list" aria-label="The brain's modules">${mods.map((m) => `<li><button data-mod="${esc(m.id)}" class="${INSP_CLASS[st[m.id]] || ""}" title="${esc(m.name + (m.plain ? ": " + m.plain : ""))}"><b>${esc(m.id)}</b><span class="mnm">${esc(m.short || m.name)}</span><span class="mc" data-mc="${esc(m.id)}">${act.counts[m.id] || ""}</span></button></li>`).join("")}</ul>`;
  }

  // the diagram viewer: Fit, zoom out, zoom in, full screen; drag to pan and pinch to zoom once zoomed. Only the SVG's
  // viewBox changes (same aspect ratio), so the page layout, the node identities and the replay lighting are untouched.
  const VBAR = `<div class="vbar"><button class="btn ghost" data-view-act="fit">Fit</button><button class="btn ghost" data-view-act="out" aria-label="Zoom out">−</button><span class="vz">100%</span><button class="btn ghost" data-view-act="in" aria-label="Zoom in">+</button><span class="vsp"></span><button class="btn ghost" data-view-act="full">Full screen</button></div>`;
  const VB = {};  // map id -> { z, cx, cy }
  function vbBase(svg) {
    if (!svg.dataset.vb0) svg.dataset.vb0 = svg.getAttribute("viewBox");
    const [x, y, w, h] = svg.dataset.vb0.split(/[\s,]+/).map(Number);
    return { x, y, w, h };
  }
  function applyVB(id) {
    const svg = document.querySelector(`#${id} svg`);
    if (!svg) return;
    const b = vbBase(svg);
    const s = VB[id] || { z: 1, cx: b.x + b.w / 2, cy: b.y + b.h / 2 };
    s.z = Math.min(8, Math.max(1, s.z));
    const w = b.w / s.z, h = b.h / s.z;
    s.cx = Math.min(Math.max(s.cx, b.x + w / 2), b.x + b.w - w / 2);
    s.cy = Math.min(Math.max(s.cy, b.y + h / 2), b.y + b.h - h / 2);
    VB[id] = s;
    const vb = `${+(s.cx - w / 2).toFixed(2)} ${+(s.cy - h / 2).toFixed(2)} ${+w.toFixed(2)} ${+h.toFixed(2)}`;
    if (svg.getAttribute("viewBox") !== vb) svg.setAttribute("viewBox", vb);
    const v = svg.closest(".viewer");
    saveState();
    if (v) {
      v.classList.toggle("zoomed", s.z > 1.01);
      const z = v.querySelector(".vz");
      if (z) z.textContent = `${Math.round(s.z * 100)}%`;
    }
  }
  function zoomBy(id, f, fx = 0.5, fy = 0.5) {  // keep the point at (fx, fy) of the visible area still
    const svg = document.querySelector(`#${id} svg`);
    if (!svg) return;
    const b = vbBase(svg);
    const s = VB[id] || { z: 1, cx: b.x + b.w / 2, cy: b.y + b.h / 2 };
    const z2 = Math.min(8, Math.max(1, s.z * f));
    const w = b.w / s.z, h = b.h / s.z, w2 = b.w / z2, h2 = b.h / z2;
    const ax = s.cx - w / 2 + fx * w, ay = s.cy - h / 2 + fy * h;
    VB[id] = { z: z2, cx: ax - fx * w2 + w2 / 2, cy: ay - fy * h2 + h2 / 2 };
    applyVB(id);
  }
  function unitsPerPx(svg) {  // the SVG letterboxes (meet), so the larger ratio applies
    const [, , w, h] = svg.getAttribute("viewBox").split(/[\s,]+/).map(Number);
    const r = svg.getBoundingClientRect();
    return Math.max(w / r.width, h / r.height);
  }
  function fracIn(svg, x, y) {
    const r = svg.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (x - r.left) / r.width)), Math.min(1, Math.max(0, (y - r.top) / r.height))];
  }
  function viewerAct(btn) {
    if (btn.dataset.viewAct !== "full") setFollow(false);
    const v = btn.closest(".viewer");
    const m = v && v.querySelector(".map");
    if (!m) return;
    const a = btn.dataset.viewAct;
    if (a === "fit") { VB[m.id] = null; delete VB[m.id]; applyVB(m.id); }
    else if (a === "in") zoomBy(m.id, 1.5);
    else if (a === "out") zoomBy(m.id, 1 / 1.5);
    else if (a === "full") {
      const on = !v.classList.contains("full");
      for (const o of document.querySelectorAll(".viewer.full")) { o.classList.remove("full"); o.querySelector('[data-view-act="full"]').textContent = "Full screen"; }
      v.classList.toggle("full", on);
      btn.textContent = on ? "Close" : "Full screen";
      document.body.classList.toggle("noscroll", on);
    }
  }
  const pz = { id: null, pts: new Map(), moved: 0, block: false };
  document.addEventListener("pointerdown", (e) => {
    const m = e.target.closest(".viewer .map");
    if (!m) return;
    const v = m.closest(".viewer");
    if (!v.classList.contains("zoomed") && !v.classList.contains("full")) return;
    if (e.pointerType === "mouse") e.preventDefault();  // VM047: a mouse drag pans the map and selects no page text
    if (pz.id && pz.id !== m.id) pz.pts.clear();
    pz.id = m.id;
    if (!pz.pts.size) pz.moved = 0;
    pz.pts.set(e.pointerId, [e.clientX, e.clientY]);
  });
  document.addEventListener("pointermove", (e) => {
    if (!pz.pts.has(e.pointerId)) return;
    const svg = document.querySelector(`#${pz.id} svg`);
    if (!svg) return;
    const old = pz.pts.get(e.pointerId);
    const other = [...pz.pts.entries()].find(([k]) => k !== e.pointerId);
    pz.pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (!other) {
      const k = unitsPerPx(svg), s = VB[pz.id];
      if (!s) return;
      const dx = e.clientX - old[0], dy = e.clientY - old[1];
      pz.moved += Math.abs(dx) + Math.abs(dy);
      if (pz.moved > 6) setFollow(false);
      s.cx -= dx * k; s.cy -= dy * k;
      applyVB(pz.id);
    } else {
      const o = other[1];
      const d0 = Math.hypot(old[0] - o[0], old[1] - o[1]), d1 = Math.hypot(e.clientX - o[0], e.clientY - o[1]);
      if (d0 > 0) {
        const [fx, fy] = fracIn(svg, (e.clientX + o[0]) / 2, (e.clientY + o[1]) / 2);
        zoomBy(pz.id, d1 / d0, fx, fy);
        pz.moved += 10;
      }
    }
    e.preventDefault();
  }, { passive: false });
  const pzEnd = (e) => {
    if (!pz.pts.delete(e.pointerId)) return;
    if (!pz.pts.size) { pz.block = pz.moved > 6; pz.id = null; }
  };
  document.addEventListener("pointerup", pzEnd);
  document.addEventListener("pointercancel", pzEnd);
  document.addEventListener("wheel", (e) => {  // a mouse wheel or trackpad zooms only a zoomed or full-screen diagram
    const m = e.target.closest(".viewer .map");
    const v = m && m.closest(".viewer");
    if (!v || (!v.classList.contains("zoomed") && !v.classList.contains("full"))) return;
    e.preventDefault();
    const [fx, fy] = fracIn(m.querySelector("svg"), e.clientX, e.clientY);
    zoomBy(m.id, e.deltaY < 0 ? 1.2 : 1 / 1.2, fx, fy);
  }, { passive: false });
  document.addEventListener("click", (e) => {  // a drag that panned is not a click on a module
    if (pz.block && e.target.closest(".viewer .map")) { e.stopPropagation(); e.preventDefault(); }
    pz.block = false;
  }, true);

  // ------------------------------------------------------------------ events
  document.addEventListener("click", (e) => {
    const tv = e.target.closest(".tabbar [data-view]");
    if (tv) {
      setView(tv.dataset.view);
      history.replaceState(null, "", HASH_OF[tv.dataset.view]);
      scrollTo({ top: 0, behavior: "instant" });  // the user chose another view: start it at its top
      return;
    }
    const va = e.target.closest("[data-view-act]");
    if (va) { viewerAct(va); return; }
    const md = e.target.closest(".mod-list [data-mod]");
    if (md) {
      ui.inspect = ui.inspect === md.dataset.mod ? null : md.dataset.mod;
      setFollow(false);
      saveState();
      renderInspector();
      if (ui.inspect) $("#inspector").scrollIntoView({ block: "nearest" });
      return;
    }
    const mr = e.target.closest("[data-more]");
    if (mr) {
      const k = mr.dataset.more, on = !ui.more.has(k);
      on ? ui.more.add(k) : ui.more.delete(k);
      const box = mr.previousElementSibling;
      if (box) box.classList.toggle("open", on);
      mr.textContent = on ? "Show fewer" : `Show all ${mr.dataset.n} ${mr.dataset.what}`;
      saveState();
      return;
    }
    const j = e.target.closest('a[href^="#"]');
    if (j && document.querySelector(j.getAttribute("href"))) {
      e.preventDefault();
      const t = document.querySelector(j.getAttribute("href"));
      const pane = t.closest("[data-pane]");
      if (PHONE.matches && pane) setView(pane.dataset.pane);
      history.replaceState(null, "", j.getAttribute("href"));
      t.scrollIntoView({ behavior: REDUCED() ? "auto" : "smooth" });
      return;
    }
    const b = e.target.closest("[data-act]");
    if (b) {
      const k = b.dataset.act;
      if (k === "speed") { act.speed = { 1: 3, 3: 10, 10: 1 }[act.speed] || 3; drawBar(); }
      else if (k === "follow") {
        setFollow(true);
        if (act.pending) switchTo(act.pending);
      } else if (k === "replay" && !act.live) {
        setFollow(false);  // the reader took charge of the playback
        if (act.playing) { clearTimeout(act.timer); act.playing = false; act.paused = true; drawBar(); }  // pause at the cursor
        else if (act.paused && act.i < act.items.length) { act.paused = false; act.playing = true; drawBar(); tick(); }
        else play(act.items, act.total || ((((ui.snap || {}).progress || {}).activity || {}).tick || 0));
      }
      return;
    }
    const mn = e.target.closest("#brain-map .mn[data-n]");
    if (mn && /^B\d\d$/.test(mn.dataset.n)) {
      ui.inspect = ui.inspect === mn.dataset.n ? null : mn.dataset.n;
      setFollow(false);
      saveState();
      renderInspector();
      return;
    }
    const f = e.target.closest("[data-filter]");
    if (f) {
      ui.filter = f.dataset.filter;
      localStorage.setItem("alpha.filter", ui.filter);
      render();
      return;
    }
    const z = e.target.closest("[data-zoom]");
    if (z) {
      const m = ((ui.snap || {}).progress || {}).media[+z.dataset.zoom];
      const lb = $("#lightbox");
      lb.querySelector("img").src = z.src;
      lb.querySelector("img").alt = m ? m.title : "";
      lb.querySelector("figcaption").textContent = m ? `${m.title}. ${m.caption}` : "";
      lb.hidden = false;
      return;
    }
    if (e.target.closest("#lightbox")) $("#lightbox").hidden = true;
  });
  document.addEventListener("toggle", (e) => {
    const d = e.target;
    if (d.matches && d.matches("details.item")) { d.open ? ui.open.add(d.dataset.id) : ui.open.delete(d.dataset.id); saveState(); }
  }, true);
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    $("#lightbox").hidden = true;
    const f = document.querySelector('.viewer.full [data-view-act="full"]');
    if (f) viewerAct(f);
  });

  // ------------------------------------------------------------------ VM046: the reader's state survives reloads (this tab)
  function saveState() {
    clearTimeout(saveState._t);
    saveState._t = setTimeout(() => {
      try {
        sessionStorage.setItem("alpha.state", JSON.stringify({ view: document.body.dataset.view, inspect: ui.inspect || null,
          open: [...ui.open], more: [...ui.more], vb: VB, follow: ui.follow, y: scrollY }));
      } catch (e) { /* storage refused: the state lives for this page only */ }
    }, 120);
  }
  function restoreState() {
    let st = null;
    try { st = JSON.parse(sessionStorage.getItem("alpha.state") || "null"); } catch (e) { st = null; }
    if (!st) return;
    ui.inspect = st.inspect || null;
    ui.open = new Set(st.open || []);
    ui.more = new Set(st.more || []);
    Object.assign(VB, st.vb || {});
    ui.follow = st.follow !== false;
    ui.restoredY = st.y || 0;
    if (st.view && !location.hash) setView(st.view);
  }
  addEventListener("scroll", () => saveState(), { passive: true });
  addEventListener("pagehide", () => { clearTimeout(saveState._t); try { sessionStorage.setItem("alpha.state", JSON.stringify({ view: document.body.dataset.view, inspect: ui.inspect || null, open: [...ui.open], more: [...ui.more], vb: VB, follow: ui.follow, y: scrollY })); } catch (e) { /* ignore */ } });
  restoreState();
  load();
  setInterval(load, LOCAL ? 5000 : 60000);
  setInterval(setLive, 1000);
  if (LOCAL) setInterval(watchRuns, 1000);
})();
