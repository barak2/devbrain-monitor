/* DevBrain dashboard. Renders one snapshot: /api/snapshot on this PC (live), snapshot.json on GitHub Pages. */
(() => {
  "use strict";
  const CFG = window.DEVBRAIN || { mode: "public" };
  const LOCAL = CFG.mode === "local";
  const POLL_MS = LOCAL ? 3000 : 60000;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);

  // ---------------------------------------------------------------- vocabularies (plain words)
  const STATUS = {
    works: { label: "Works", long: "Works as the plan asks, in the real system", cls: "s-works" },
    practice: { label: "Practice world", long: "Works in the practice world; the robot version is still to do", cls: "s-practice" },
    partial: { label: "Partly built", long: "Exists, but must be extended or changed", cls: "s-partial" },
    missing: { label: "Not built yet", long: "Nothing yet", cls: "s-missing" },
    optional: { label: "Optional", long: "A later extra the plan allows to wait", cls: "s-optional" },
  };
  const ORDER = ["works", "practice", "partial", "missing", "optional"];
  const STEP = { done: ["Done", "s-works"], in_progress: ["In progress", "s-partial"], open: ["Open", "s-optional"], blocked: ["Blocked", "s-missing"] };
  const STEP_AS = { done: "works", in_progress: "partial", open: "missing", blocked: "missing" };
  const LEVEL = { yes: ["Yes", 1, "s-works"], partial: ["Partly", 0.5, "s-partial"], no: ["No", 0, "s-missing"], "n/a": ["n/a", 0, "s-optional"] };
  const NOTE_TYPES = { result: "Result", plan: "Plan", observation: "Observation", correction: "Correction", failure: "Failure", interruption: "Interruption", blocker: "Blocker", rollback: "Rollback" };
  const TRACKS = { robot: ["Robot world", "var(--accent-2)"], practice: ["Practice world", "var(--practice)"], system: ["System", "var(--accent)"] };
  const RUN_KIND = { libero_episodes: "Robot world", abstract_scenario: "Practice world", legacy: "Archived pilot", other: "Other" };
  const RUNTIME = { RUNNING: "s-works", STARTING: "s-practice", RESUMING: "s-practice", PAUSE_REQUESTED: "s-practice", CHECKPOINTING: "s-practice", STOPPING: "s-practice", PAUSED: "s-partial", STOPPED: "s-optional", IDLE: "s-optional", ERROR: "s-missing" };
  const RUN_STATE = { running: "s-works", starting: "s-practice", checkpointing: "s-practice", paused: "s-partial", stopped: "s-optional", finished: "s-works", crashed: "s-missing" };
  const ICON = {
    goal: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/></svg>',
    how: '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h10M4 18h7"/></svg>',
    result: '<svg viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
    chev: '<svg class="chev" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>',
    search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
    pause: '<svg viewBox="0 0 24 24"><path d="M9 5v14M15 5v14"/></svg>',
    play: '<svg viewBox="0 0 24 24"><path d="m8 5 11 7-11 7z"/></svg>',
    stop: '<svg viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>',
    plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  };

  // ---------------------------------------------------------------- state
  let DATA = null, ETAG = "", LAST_OK = 0, LAST_ERR = "", RENDERED = {};
  const ui = {
    tab: "overview", dFilter: "all", dSearch: "", open: new Set(), focusPhase: null,
    brainSel: null, brainIface: null, brainHover: null, worldSel: null,
    tTrack: "all", tSearch: "", nType: "all", nSearch: "", nOpen: new Set(), runsShow: "v2",
  };

  // ---------------------------------------------------------------- small builders
  const chip = (s, label) => { const st = STATUS[s] || STATUS.missing; return `<span class="chip ${st.cls}" title="${esc(st.long)}">${esc(label || st.label)}</span>`; };
  const stepChip = (s) => { const [l, c] = STEP[s] || STEP.open; return `<span class="chip ${c}">${l}</span>`; };
  const idChip = (id) => `<span class="chip id">${esc(id)}</span>`;
  const trackChip = (t) => { const [l, c] = TRACKS[t] || [t, "var(--faint)"]; return `<span class="chip" style="--c:${c}">${esc(l)}</span>`; };
  const evLinks = (ev) => {
    if (!ev || !ev.length) return "";
    return `<div class="evidence">${ev.map((p) => LOCAL ? `<a href="/evidence/${encodeURI(p)}" target="_blank" rel="noopener">${esc(p.split("/").pop())}</a>` : `<span title="Kept in the project repository">${esc(p.split("/").pop())}</span>`).join("")}</div>`;
  };
  const when = (t) => { if (!t) return ""; const d = typeof t === "number" ? new Date(t * 1000) : new Date(t); return isNaN(d) ? "" : d.toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); };
  const ago = (t) => {
    if (!t) return ""; const s = Math.max(0, (Date.now() - (typeof t === "number" ? t * 1000 : Date.parse(t))) / 1000);
    if (s < 60) return `${Math.round(s)} s ago`; if (s < 3600) return `${Math.round(s / 60)} min ago`; if (s < 86400) return `${Math.round(s / 3600)} h ago`; return `${Math.round(s / 86400)} d ago`;
  };
  const match = (q, ...fields) => !q || fields.join(" ").toLowerCase().includes(q.toLowerCase());
  const ring = (val, total, size = 76) => {
    const r = (size - 10) / 2, c = 2 * Math.PI * r, off = c * (1 - (total ? val / total : 0));
    return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><defs><linearGradient id="ringgrad" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="var(--accent)"/><stop offset="1" stop-color="var(--accent-2)"/></linearGradient></defs><circle class="track" cx="${size / 2}" cy="${size / 2}" r="${r}"/><circle class="val" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-dasharray="${c}" stroke-dashoffset="${off}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg>`;
  };
  const stackBar = (counts) => {
    const tot = ORDER.reduce((a, k) => a + (counts[k] || 0), 0) || 1;
    return `<div class="stack">${ORDER.filter((k) => counts[k]).map((k) => `<span class="${STATUS[k].cls} bg-c" style="width:${(100 * counts[k]) / tot}%" title="${STATUS[k].label}: ${counts[k]}"></span>`).join("")}</div>`;
  };
  const bars = (ch) => {
    if (!ch || !ch.bars || !ch.bars.length) return "";
    const max = ch.unit === "%" ? 100 : Math.max(...ch.bars.map((b) => b.value || 0), 1);
    const fmt = (v) => (v == null ? "?" : ch.unit === "%" ? `${Math.round(v * 10) / 10}%` : `${v} ${esc(ch.unit)}`);
    return `<div class="bars"><div class="bt">${esc(ch.title || "")}</div>${ch.bars.map((b) => `<div class="brow" title="${esc(b.problem || b.label)}"><div class="bl">${esc(b.label)}</div><div class="bk"><span style="width:${b.value == null ? 0 : (100 * b.value) / max}%"></span></div><div class="bv">${fmt(b.value)}</div></div>`).join("")}</div>`;
  };

  // ---------------------------------------------------------------- data helpers
  const allSteps = () => (DATA.plan.phases || []).flatMap((p) => p.steps.map((s) => ({ ...s, phase: p.id })));
  const demandRows = () => DATA.demands.groups.flatMap((g) => g.rows.map((r) => ({ ...r, group: g.id })));
  const countBy = (rows, key = "status") => rows.reduce((a, r) => ((a[r[key]] = (a[r[key]] || 0) + 1), a), {});
  const pillarStatus = (p) => (p.implemented === "yes" ? (p.exercised === "yes" ? "works" : "practice") : p.implemented === "partial" ? "partial" : "missing");
  const activeRun = () => {
    const c = DATA.control;
    const name = c && c.active_run ? c.active_run : null;
    return (name && DATA.runs.find((r) => r.name === name)) || DATA.runs.find((r) => r.kind !== "legacy" && r.kind !== "other") || null;
  };

  // ================================================================ OVERVIEW
  function vOverview() {
    const steps = allSteps();
    const done = steps.filter((s) => s.status === "done").length;
    const inprog = steps.filter((s) => s.status === "in_progress").length;
    const rows = demandRows();
    const dc = countBy(rows);
    const ac = rows.filter((r) => r.group === "acceptance");
    const pillars = DATA.plan.pillars || [];
    const built = pillars.filter((p) => p.implemented === "yes").length;
    const next = steps.filter((s) => s.status !== "done").slice(0, 4);
    const latest = DATA.tests.tests.find((t) => t.featured && t.chart) || [...DATA.tests.tests].reverse().find((t) => t.chart) || null;
    const notes = DATA.notes.slice(0, 3);
    const run = activeRun();
    const c = DATA.control;
    const phases = DATA.plan.phases || [];
    return `
    <section class="section"><div class="hero">
      <div class="eyebrow">${esc(DATA.project.milestone)}</div>
      <h1>${done} of ${steps.length} build steps are done</h1>
      <p>${esc(DATA.project.tagline)} ${dc.works || 0} demands work fully, ${dc.practice || 0} work in the practice world, ${dc.partial || 0} are partly built and ${dc.missing || 0} are not built yet.</p>
      <div class="row"><span class="muted small">Next up:</span>${next.map((s) => `<button class="pill-btn" data-action="goto-step" data-phase="${esc(s.phase)}" title="${esc(s.title)}">${esc(s.id)} · ${esc(s.title.length > 46 ? s.title.slice(0, 44) + "…" : s.title)}</button>`).join("")}</div>
    </div></section>

    <section class="section grid kpis">
      <div class="card"><div class="kpi">${ring(done, steps.length)}<div><div class="num">${done}<small> / ${steps.length}</small></div><div class="label">Build steps done</div><div class="hint">${inprog} in progress · ${steps.length - done - inprog} open</div></div></div></div>
      <div class="card"><div class="kpi"><div><div class="num">${built}<small> / ${pillars.length}</small></div><div class="label">Pillars built</div><div class="hint">Colour: how far each one is tried</div></div></div>
        <div class="dots">${pillars.map((p) => `<span class="${STATUS[pillarStatus(p)].cls} bg-c" title="P${p.id} ${esc(p.name)}: ${STATUS[pillarStatus(p)].label}"></span>`).join("")}</div></div>
      <div class="card"><div class="kpi"><div><div class="num">${ac.filter((r) => r.status === "works").length}<small> / ${ac.length}</small></div><div class="label">Acceptance checks pass</div><div class="hint">${ac.filter((r) => r.status === "practice").length} pass in the practice world</div></div></div>
        <div class="dots">${ac.map((r) => `<span class="${STATUS[r.status].cls} bg-c" title="${esc(r.id)} ${esc(r.name)}: ${STATUS[r.status].label}"></span>`).join("")}</div></div>
      <div class="card"><div class="kpi"><div><div class="num">${rows.length}</div><div class="label">Demands tracked</div><div class="hint">${ORDER.filter((k) => dc[k]).map((k) => `${dc[k]} ${STATUS[k].label.toLowerCase()}`).join(" · ")}</div></div></div>${stackBar(dc)}</div>
    </section>

    <section class="section card">
      <div class="card-head"><h3>The road to Milestone I</h3><span class="sub">Click a package to see its steps</span></div>
      <div class="stepper">${phases.map((p) => {
        const n = p.steps.length, d = p.steps.filter((s) => s.status === "done").length, ip = p.steps.filter((s) => s.status === "in_progress").length;
        const st = d === n ? "works" : d || ip ? "partial" : "optional";
        return `<div class="pk ${STATUS[st].cls}" data-action="goto-step" data-phase="${esc(p.id)}" title="${esc(p.goal || "")}"><div class="row" style="gap:6px"><span class="dot"></span><span class="id">${esc(p.id)}</span></div><div class="t">${esc(p.title)}</div><div class="bar"><span class="s-works bg-c" style="width:${pct(d, n)}%"></span><span class="s-partial bg-c" style="width:${pct(ip, n)}%"></span></div></div>`;
      }).join("")}</div>
    </section>

    <section class="section grid two">
      <div class="card">${nowCard(run, c)}</div>
      <div class="card">${latest ? `<div class="card-head"><h3>Key result</h3><button class="linkish" data-action="tab" data-tab="tests">All tests →</button></div><div class="row" style="margin-bottom:6px">${idChip(latest.id)}${trackChip(latest.track)}</div><h3 style="font-size:16px;margin-bottom:6px">${esc(latest.title)}</h3><p class="muted small" style="margin-bottom:12px">${esc(latest.goal)}</p>${bars(latest.chart)}<div class="conclusion" style="margin-top:12px">${esc(latest.conclusion)}</div>` : `<div class="empty">No results yet.</div>`}</div>
    </section>

    <section class="section card">
      <div class="card-head"><h3>From the scientist</h3><button class="linkish" data-action="tab" data-tab="notes">All notes →</button></div>
      ${notes.length ? notes.map((n) => `<div class="cmd" style="grid-template-columns:auto minmax(0,1fr) auto"><span class="chip t-${esc(n.type)}">${esc(NOTE_TYPES[n.type] || n.type)}</span><span>${esc(n.title || (n.text || "").slice(0, 120))}</span><span class="faint tiny">${when(n.created_utc)}</span></div>`).join("") : `<div class="empty">No notes yet.</div>`}
    </section>`;
  }

  function nowCard(run, c) {
    const head = `<div class="card-head"><h3>${LOCAL ? "Right now on this PC" : "Latest run"}</h3><button class="linkish" data-action="tab" data-tab="runs">Runs →</button></div>`;
    if (!run && !c) return head + `<div class="empty">No runs yet.</div>`;
    const state = c && !c.error ? c.state : null;
    const prog = run && run.episodes ? pct(run.episode || 0, run.episodes) : null;
    return head + `
      ${state ? `<div class="state-big ${RUNTIME[state] || "s-optional"}"><span class="badge">${esc(state.replace("_", " "))}</span><span class="muted small">${c.pause_reason ? "Reason: " + esc(c.pause_reason) : ""}</span></div>` : ""}
      ${run ? `<div style="margin-top:14px"><div class="row"><b>${esc(run.name)}</b><span class="chip ${RUN_STATE[run.state] || "s-optional"}">${esc(run.state || "unknown")}</span><span class="chip plain" style="--c:var(--faint)">${esc(RUN_KIND[run.kind] || run.kind)}</span></div>
        ${prog != null ? `<div class="row small muted" style="margin:10px 0 6px"><span>${esc(run.stage || "")}</span><span class="spacer"></span><span>${prog}%</span></div><div class="progress"><span style="width:${prog}%"></span></div>` : ""}
        <div class="kv"><span class="k">Last save</span><span class="v mono">${esc(run.checkpoint || "–")}</span><span class="k">Updated</span><span class="v">${ago(run.time)}</span>${run.success != null ? `<span class="k">Result</span><span class="v">${Math.round(run.success * 1000) / 10}% success over ${run.n} episodes</span>` : ""}</div></div>` : ""}
      ${LOCAL && c && c.gpu ? gpuBar(c.gpu) : ""}`;
  }
  const gpuBar = (g) => `<div class="gpu"><div class="row small muted"><span>GPU memory</span><span class="spacer"></span><span>${(g.used_mb / 1024).toFixed(1)} / ${(g.total_mb / 1024).toFixed(0)} GiB · ${g.util_percent}% busy</span></div><div class="progress" style="margin-top:6px"><span style="width:${pct(g.used_mb, g.total_mb)}%"></span></div></div>`;

  // ================================================================ DEMANDS
  function tDemands() {
    const rows = demandRows();
    const steps = allSteps();
    const pillars = DATA.plan.pillars || [];
    const all = [...rows.map((r) => r.status), ...steps.map((s) => STEP_AS[s.status]), ...pillars.map(pillarStatus)];
    const cnt = all.reduce((a, s) => ((a[s] = (a[s] || 0) + 1), a), {});
    return `<div class="section-head"><div><h2>Every demand of the plan</h2><p>What the plan asks for, what exists now, and what is still missing. Click any row for the details.</p></div></div>
    <div class="toolbar"><div class="seg">${[["all", "All", all.length], ...ORDER.filter((k) => cnt[k]).map((k) => [k, STATUS[k].label, cnt[k]])].map(([k, l, n]) => `<button class="${ui.dFilter === k ? "on" : ""} ${k !== "all" ? STATUS[k].cls : ""}" data-action="dfilter" data-v="${k}">${k !== "all" ? '<span class="dot"></span>' : ""}${l}<span class="n">${n}</span></button>`).join("")}</div>
    <label class="search">${ICON.search}<input type="search" id="dsearch" placeholder="Search demands, e.g. memory, AC05, GPU" value="${esc(ui.dSearch)}"></label></div>
    <div class="legend" style="margin-bottom:16px">${ORDER.map((k) => `<span class="${STATUS[k].cls}"><span class="dot"></span><b>${STATUS[k].label}:</b>&nbsp;${esc(STATUS[k].long.toLowerCase())}</span>`).join("")}</div>`;
  }
  function vDemands() {
    const f = ui.dFilter, q = ui.dSearch;
    const okS = (s) => f === "all" || s === f;
    const out = [];
    // plan steps
    const phases = (DATA.plan.phases || []).map((p) => ({ ...p, steps: p.steps.filter((s) => okS(STEP_AS[s.status]) && match(q, s.id, s.title, s.note, p.title)) })).filter((p) => p.steps.length);
    if (phases.length) {
      out.push(`<section class="section card"><div class="card-head"><div><h3>Build plan: packages A0–A9</h3><div class="sub">The order of work in plan v2. Milestone I closes when all are done and the acceptance checks pass.</div></div></div>
      ${phases.map((p) => `<div class="phase" id="phase-${esc(p.id)}" ${ui.focusPhase === p.id ? 'style="outline:2px solid var(--accent);outline-offset:6px;border-radius:12px"' : ""}><div class="phase-head"><span class="id">${esc(p.id)}</span><b>${esc(p.title)}</b></div><div class="phase-goal">${esc(p.goal || "")}</div>
        <div class="list">${p.steps.map((s) => item(`step:${s.id}`, s.id, s.title, "", stepChip(s.status), `
          <div class="facts">${s.note ? `<div class="fact" style="grid-column:1/-1"><div class="k">Where it stands</div><div class="v">${esc(s.note)}</div></div>` : ""}
          <div class="fact"><div class="k">Built</div><div class="v">${esc((LEVEL[s.implemented] || ["?"])[0])}</div></div>
          <div class="fact"><div class="k">Tried for real</div><div class="v">${esc((LEVEL[s.exercised] || ["?"])[0])}</div></div>
          <div class="fact"><div class="k">Benefit shown</div><div class="v">${s.benefit === "n/a" ? "Measured after the freeze" : esc(s.benefit)}</div></div></div>${evLinks(s.evidence)}`)).join("")}</div></div>`).join("")}</section>`);
    }
    // pillars
    const pillars = (DATA.plan.pillars || []).filter((p) => okS(pillarStatus(p)) && match(q, p.name, p.note, "pillar P" + p.id));
    if (pillars.length) {
      out.push(`<section class="section"><div class="section-head"><div><h2 style="font-size:17px">The ten pillars</h2><p>The big ideas the first version must contain, each at a defined minimum.</p></div></div><div class="pillars">${pillars.map((p) => {
        const im = LEVEL[p.implemented] || LEVEL.no, ex = LEVEL[p.exercised] || LEVEL.no;
        return `<div class="pillar ${STATUS[pillarStatus(p)].cls}"><div class="row"><span class="n">P${p.id}</span><span class="spacer"></span>${chip(pillarStatus(p))}</div><div class="name">${esc(p.name)}</div>
          <div class="meter"><span class="lab">Built</span><span class="m"><span class="${im[2]} bg-c" style="width:${im[1] * 100}%"></span></span><span>${im[0]}</span></div>
          <div class="meter"><span class="lab">Tried</span><span class="m"><span class="${ex[2]} bg-c" style="width:${ex[1] * 100}%"></span></span><span>${ex[0]}</span></div>
          <div class="note">${esc(p.note || "")}</div></div>`;
      }).join("")}</div></section>`);
    }
    // demand groups
    for (const g of DATA.demands.groups) {
      const rows = g.rows.filter((r) => okS(r.status) && match(q, r.id, r.name, r.need, r.now, r.gap, r.package));
      if (!rows.length) continue;
      out.push(`<section class="section card"><div class="card-head"><div><h3>${esc(g.title)}</h3><div class="sub">${esc(g.intro || "")}</div></div><div class="row">${ORDER.map((k) => { const n = g.rows.filter((r) => r.status === k).length; return n ? `<span class="chip ${STATUS[k].cls}">${n}</span>` : ""; }).join("")}</div></div>
      <div class="list">${rows.map((r) => item(`d:${r.id}`, r.id, r.name, r.need, chip(r.status), `
        <div class="facts"><div class="fact"><div class="k">What it needs</div><div class="v">${esc(r.need)}</div></div>
        <div class="fact"><div class="k">What exists now</div><div class="v">${esc(r.now)}</div></div>
        <div class="fact"><div class="k">Still missing</div><div class="v">${esc(r.gap && r.gap !== "-" ? r.gap : "Nothing for the first version.")}</div></div>
        <div class="fact"><div class="k">Package</div><div class="v">${esc(r.package || "–")}${r.status_from ? `<div class="faint tiny" style="margin-top:4px">Status follows ${esc(r.status_from)}</div>` : ""}</div></div></div>${evLinks(r.evidence)}`)).join("")}</div></section>`);
    }
    return out.length ? out.join("") : `<div class="card empty">Nothing matches this filter.</div>`;
  }
  const item = (key, id, title, need, statusHtml, body) => `<div class="item ${ui.open.has(key) ? "open" : ""}" data-key="${esc(key)}">
    <div class="item-head" data-action="toggle" data-key="${esc(key)}">${idChip(id)}<div style="min-width:0"><div class="item-title">${esc(title)}</div>${need ? `<div class="item-need">${esc(need)}</div>` : ""}</div>${statusHtml}${ICON.chev}</div>
    <div class="item-body">${body}</div></div>`;

  // ================================================================ BRAIN
  const BW = 172, BH = 64;
  const BPOS = {
    sensors: [16, 226], B01: [196, 96], B02: [196, 226], B03: [196, 356],
    B04: [404, 96], B05: [404, 226], B06: [404, 356],
    B07: [612, 40], B08: [800, 40], B09: [612, 166], B10: [800, 166], B11: [612, 292], B12: [800, 292],
    B13: [1008, 96], B14: [1008, 226], B15: [1008, 356], body: [1212, 226],
    people: [196, 482], B16: [612, 482], B17: [800, 482], B18: [1008, 482],
  };
  const EXT = { sensors: ["Sensors", "cameras, joints, gripper"], body: ["The arm", "carries out actions"], people: ["Parent · teacher · peer", "teaching and help"] };
  const MGROUPS = { "learning modules": ["B09", "B10", "B11", "B13", "B18"], "small learners": ["B10", "B11", "B13"] };
  function brainEdges() {
    const out = [];
    for (const i of DATA.brain.interfaces) {
      const prods = String(i.producer).split("/").map((p) => p.trim()).map((p) => (p === "parent" || p === "teacher" || p === "peer" ? "people" : p)).filter((p) => BPOS[p]);
      let cons = [];
      for (const c of i.consumers) {
        if (c === "learner") cons.push(...(i.code_consumers || []).filter((x) => BPOS[x]));
        else if (MGROUPS[c]) cons.push(...MGROUPS[c]);
        else if (BPOS[c]) cons.push(c);
      }
      cons = [...new Set(cons)];
      for (const p of new Set(prods)) for (const c of cons) if (p !== c) out.push({ i, from: p, to: c });
    }
    return out;
  }
  const edgePath = (a, b) => {
    const [x1, y1] = BPOS[a], [x2, y2] = BPOS[b];
    const w1 = a in EXT ? 160 : BW, w2 = b in EXT ? 160 : BW;
    const cx1 = x1 + w1 / 2, cx2 = x2 + w2 / 2;
    if (Math.abs(cx1 - cx2) < 30) { // same column: vertical
      const down = y2 > y1, sy = down ? y1 + BH : y1, ty = down ? y2 : y2 + BH;
      const bend = 46;
      return `M${cx1 - 10} ${sy} C${cx1 - 10 - bend} ${sy + (down ? 30 : -30)}, ${cx2 - 10 - bend} ${ty + (down ? -30 : 30)}, ${cx2 - 10} ${ty}`;
    }
    const fwd = cx2 > cx1;
    const sx = fwd ? x1 + w1 : x1, tx = fwd ? x2 : x2 + w2, sy = y1 + BH / 2, ty = y2 + BH / 2;
    const dx = Math.max(40, Math.abs(tx - sx) / 2);
    return fwd ? `M${sx} ${sy} C${sx + dx} ${sy}, ${tx - dx} ${ty}, ${tx} ${ty}` : `M${sx} ${sy} C${sx - dx} ${sy + 40}, ${tx + dx} ${ty + 40}, ${tx} ${ty}`;
  };
  function brainSvg() {
    const mods = Object.fromEntries(DATA.brain.modules.map((m) => [m.id, m]));
    const edges = brainEdges();
    const band = (x, y, w, h, label) => `<rect class="col-bg" x="${x}" y="${y}" width="${w}" height="${h}" rx="16"/><text class="col-label" x="${x + 14}" y="${y + 20}">${label}</text>`;
    const node = (id) => {
      const [x, y] = BPOS[id];
      if (EXT[id]) return `<g class="node ext" data-node="${id}"><rect class="box" x="${x}" y="${y}" width="160" height="${BH}" rx="12"/><text class="nname" x="${x + 14}" y="${y + 27}">${esc(EXT[id][0])}</text><text class="nsub" x="${x + 14}" y="${y + 46}">${esc(EXT[id][1])}</text></g>`;
      const m = mods[id]; const st = STATUS[m.status] || STATUS.missing;
      const short = m.short || m.name, name = short.length > 19 ? short.slice(0, 18) + "…" : short;
      return `<g class="node ${st.cls}" data-node="${id}" data-action="brain-node" data-id="${id}" tabindex="0" role="button" aria-label="${esc(m.id + " " + m.name + ": " + st.label)}"><title>${esc(m.id + " " + m.name + " · " + st.label)}</title>
        <rect class="box" x="${x}" y="${y}" width="${BW}" height="${BH}" rx="12"/><rect class="bar" x="${x}" y="${y + 10}" width="4" height="${BH - 20}" rx="2"/>
        <text class="nid" x="${x + 16}" y="${y + 22}">${id}</text><circle cx="${x + BW - 16}" cy="${y + 17}" r="5" style="fill:var(--c)"/>
        <text class="nname" x="${x + 16}" y="${y + 42}">${esc(name)}</text><text class="nsub" x="${x + 16}" y="${y + 56}">${esc(st.label)}</text></g>`;
    };
    return `<svg viewBox="0 0 1390 566" role="img" aria-label="Brain map: modules B01 to B18 and the messages between them">
      <defs>${["ok", "half", "none"].map((k) => `<marker id="ah-${k}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" class="ah-${k}"/></marker>`).join("")}</defs>
      <style>.ah-ok{fill:color-mix(in srgb,var(--accent) 70%,var(--faint))}.ah-half{fill:var(--partial)}.ah-none{fill:var(--faint)}</style>
      ${band(184, 64, 196, 368, "Senses")}${band(392, 64, 196, 368, "Perception")}${band(600, 8, 384, 362, "Thinking")}${band(996, 64, 196, 368, "Action")}${band(600, 450, 592, 108, "Body and sleep")}
      <g id="edges">${edges.map((e) => { const k = e.i.connected === "both" ? "ok" : e.i.connected === "unknown" ? "none" : "half";
        return `<path class="edge ${k === "ok" ? "ok" : k === "half" ? "half" : ""}" data-iface="${e.i.id}" data-from="${e.from}" data-to="${e.to}" d="${edgePath(e.from, e.to)}" marker-end="url(#ah-${k})"><title>${esc(e.i.id + " " + e.i.name + ": " + e.from + " → " + e.to)}</title></path>`; }).join("")}</g>
      ${Object.keys(BPOS).map(node).join("")}
    </svg>`;
  }
  function brainSide() {
    const mods = Object.fromEntries(DATA.brain.modules.map((m) => [m.id, m]));
    const ifs = Object.fromEntries(DATA.brain.interfaces.map((i) => [i.id, i]));
    const edges = brainEdges();
    if (ui.brainIface && ifs[ui.brainIface]) {
      const i = ifs[ui.brainIface];
      const con = { both: ["Connected in code", "s-works"], "consumer only": ["Receiver only in code", "s-partial"], "producer only": ["Sender only in code", "s-partial"] }[i.connected] || ["Not checked", "s-optional"];
      return `<div class="row">${idChip(i.id)}<span class="chip ${con[1]}">${con[0]}</span></div><h3 style="font-size:18px;margin:10px 0 4px">${esc(i.name)}</h3>
        <p class="muted small">A typed message. Wrong, stale or future messages are rejected and logged.</p>
        <div class="kv"><span class="k">Sent by</span><span class="v">${esc(i.producer)}</span><span class="k">Read by</span><span class="v">${esc(i.consumers.join(", "))}</span>
        <span class="k">In code</span><span class="v">${esc((i.code_producers || []).join(", ") || "–")} → ${esc((i.code_consumers || []).join(", ") || "–")}</span><span class="k">Carries</span><span class="v">${esc(i.payload)}</span><span class="k">When</span><span class="v">${esc(i.cadence)}</span></div>
        <div class="btns"><button class="btn ghost" data-action="brain-clear">Clear selection</button></div>`;
    }
    if (ui.brainSel && mods[ui.brainSel]) {
      const m = mods[ui.brainSel];
      const sends = [...new Set(edges.filter((e) => e.from === m.id).map((e) => e.i.id))], gets = [...new Set(edges.filter((e) => e.to === m.id).map((e) => e.i.id))];
      const grp = (DATA.brain.groups.find((g) => g.id === m.group) || {}).title || "";
      const planC = { green: "In the first version", amber: "Simplified in the first version", gray: "Later (gray)" }[m.plan_colour] || m.plan_colour;
      return `<div class="row">${idChip(m.id)}${chip(m.status)}<span class="chip plain" style="--c:var(--faint)">${esc(grp)}</span></div><h3 style="font-size:19px;margin:10px 0 4px">${esc(m.name)}</h3><p style="color:var(--text-2)">${esc(m.plain)}</p>
        <div class="kv"><span class="k">Inspired by</span><span class="v">${esc(m.inspiration)}</span><span class="k">Built as</span><span class="v">${esc(m.implementation)}</span>${m.model ? `<span class="k">Model</span><span class="v mono">${esc(m.model)}</span>` : ""}<span class="k">Plan</span><span class="v">${esc(planC)}</span></div>
        <div class="facts" style="margin-top:14px;grid-template-columns:1fr"><div class="fact"><div class="k">What it needs</div><div class="v">${esc(m.need || "–")}</div></div><div class="fact"><div class="k">What exists now</div><div class="v">${esc(m.now || "–")}</div></div><div class="fact"><div class="k">Still missing</div><div class="v">${esc(m.gap && m.gap !== "-" ? m.gap : "Nothing for the first version.")}</div></div></div>
        <div class="kv" style="grid-template-columns:70px 1fr"><span class="k">Sends</span><span class="v pills">${sends.map((x) => `<button class="pill-btn" data-action="brain-iface" data-id="${x}" title="${esc(ifs[x].name)}">${x}</button>`).join("") || "–"}</span><span class="k">Receives</span><span class="v pills">${gets.map((x) => `<button class="pill-btn" data-action="brain-iface" data-id="${x}" title="${esc(ifs[x].name)}">${x}</button>`).join("") || "–"}</span></div>
        ${evLinks(m.evidence)}<div class="btns"><button class="btn ghost" data-action="brain-clear">Clear selection</button></div>`;
    }
    const cnt = countBy(DATA.brain.modules);
    return `<h3 style="font-size:17px">How to read the map</h3><p class="muted small" style="margin-top:6px">Each box is one brain module; arrows are the typed messages between them. Click a module or a message type to see what it does, what is built and what is missing.</p>
      <div style="margin-top:14px" class="list">${ORDER.filter((k) => cnt[k]).map((k) => `<div class="cmd" style="grid-template-columns:auto 1fr auto"><span class="chip ${STATUS[k].cls}">${STATUS[k].label}</span><span class="muted small">${esc(STATUS[k].long)}</span><b>${cnt[k]}</b></div>`).join("")}</div>
      <div class="legend" style="margin-top:14px"><span><svg width="34" height="10"><path d="M2 5h30" stroke="var(--accent)" stroke-width="2"/></svg>connected in code</span><span><svg width="34" height="10"><path d="M2 5h30" stroke="var(--partial)" stroke-width="2" stroke-dasharray="5 4"/></svg>only one side in code</span></div>`;
  }
  function tBrain() {
    return `<div class="section-head"><div><h2>The brain</h2><p>Eighteen modules, each loosely inspired by a brain system. Frozen pretrained models do vision, language and movement; small modules learn from experience.</p></div></div>
    <div class="toolbar"><span class="muted small">Message types:</span><div class="pills" id="iface-pills">${DATA.brain.interfaces.map((i) => `<button class="pill-btn ${ui.brainIface === i.id ? "on" : ""}" data-action="brain-iface" data-id="${i.id}" title="${esc(i.name)}">${i.id}</button>`).join("")}</div></div>`;
  }
  function vBrain() {
    return `<div class="map-wrap"><div class="card map">${brainSvg()}</div><div class="side"><div class="card" id="brain-side">${brainSide()}</div></div></div>
    <section class="section"><div class="section-head"><div><h2 style="font-size:17px">How the modules talk</h2><p>Sixteen message types. Every message is checked; evaluator truth can never reach the learner.</p></div></div>
      <div class="iface-list">${DATA.brain.interfaces.map((i) => `<div class="iface ${ui.brainIface === i.id ? "on" : ""}" data-action="brain-iface" data-id="${i.id}"><div class="top">${idChip(i.id)}<b>${esc(i.name)}</b><span class="spacer"></span><span class="dot ${i.connected === "both" ? "s-works" : i.connected === "unknown" ? "s-optional" : "s-partial"}" title="${esc(i.connected)}"></span></div><div class="route">${esc(i.producer)} → ${esc(i.consumers.join(", "))}</div></div>`).join("")}</div></section>
    ${DATA.brain.perimeter_gray && DATA.brain.perimeter_gray.length ? `<section class="section card tight"><div class="row"><b>Left out on purpose in the first version:</b>${DATA.brain.perimeter_gray.map((x) => `<span class="chip s-optional">${esc(x)}</span>`).join("")}</div></section>` : ""}`;
  }
  function brainHighlight() {
    const svg = $(".map svg"); if (!svg) return;
    const sel = ui.brainHover || ui.brainSel, ifc = ui.brainIface;
    const edges = $$(".edge", svg), nodes = $$(".node", svg);
    if (!sel && !ifc) { edges.forEach((e) => e.classList.remove("hot", "off")); nodes.forEach((n) => n.classList.remove("dim", "sel")); return; }
    const involved = new Set();
    edges.forEach((e) => {
      const hot = ifc ? e.dataset.iface === ifc : e.dataset.from === sel || e.dataset.to === sel;
      e.classList.toggle("hot", hot); e.classList.toggle("off", !hot);
      if (hot) { involved.add(e.dataset.from); involved.add(e.dataset.to); }
    });
    nodes.forEach((n) => { const id = n.dataset.node; n.classList.toggle("sel", id === ui.brainSel); n.classList.toggle("dim", !involved.has(id) && id !== sel); });
  }

  // ================================================================ WORLD
  const WPOS = { operator: [470, 104, 200, 64], curriculum: [36, 34, 210, 74], teacher: [36, 184, 210, 74], parent: [36, 314, 210, 74], peer: [36, 444, 210, 74],
    student: [410, 226, 320, 176], tasks: [976, 34, 210, 74], world: [976, 254, 210, 104], evaluator: [976, 444, 210, 74], scientist: [470, 470, 200, 64] };
  const WEDGE = { "operator>student": [[570, 168], [570, 226]], "curriculum>teacher": [[141, 108], [141, 184]], "curriculum>tasks": [[246, 64], [976, 64]],
    "tasks>world": [[1081, 108], [1081, 254]], "teacher>student": [[246, 221], [410, 270]], "parent>student": [[246, 351], [410, 318]], "peer>student": [[246, 481], [410, 366]],
    "world>student": [[976, 284], [730, 284]], "student>world": [[730, 342], [976, 342]], "world>evaluator": [[1081, 358], [1081, 444]], "evaluator>scientist": [[976, 488], [670, 502]] };
  function worldSvg() {
    const nodes = Object.fromEntries(DATA.world.nodes.map((n) => [n.id, n]));
    const mods = DATA.brain.modules;
    const edges = DATA.world.edges.map((e) => {
      const key = `${e.from}>${e.to}`, pts = WEDGE[key]; if (!pts) return "";
      const [[x1, y1], [x2, y2]] = pts; const horiz = Math.abs(x2 - x1) > Math.abs(y2 - y1);
      const d = horiz ? `M${x1} ${y1} C${(x1 + x2) / 2} ${y1}, ${(x1 + x2) / 2} ${y2}, ${x2} ${y2}` : `M${x1} ${y1} L${x2} ${y2}`;
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2 + (horiz ? -8 : 0);
      const label = e.label + (e.contract ? ` · ${e.contract}` : "");
      const tw = label.length * 6.1 + 14;
      const hot = ui.worldSel && (ui.worldSel === e.from || ui.worldSel === e.to);
      return `<path class="edge ok ${hot ? "hot" : ui.worldSel ? "off" : ""}" style="opacity:${hot ? 1 : ui.worldSel ? 0.15 : 0.75}" d="${d}" marker-end="url(#wh)"/>
        <g transform="translate(${horiz ? mx - tw / 2 : mx + 8} ${horiz ? my - 10 : my - 10})" style="opacity:${hot || !ui.worldSel ? 1 : 0.3}"><rect width="${tw}" height="20" rx="10" fill="var(--card)" stroke="var(--border)"/><text class="edge-label ${hot ? "hot" : ""}" x="7" y="14">${esc(label)}</text></g>`;
    }).join("");
    const box = (id) => {
      const n = nodes[id]; if (!n) return ""; const [x, y, w, h] = WPOS[id]; const st = STATUS[n.status] || STATUS.partial;
      const sel = ui.worldSel === id;
      let extra = "";
      if (id === "student") {
        extra = `<g transform="translate(${x + 18} ${y + 92})">${mods.map((m, k) => `<rect x="${(k % 9) * 32}" y="${Math.floor(k / 9) * 32}" width="27" height="27" rx="7" style="fill:color-mix(in srgb, var(--${STATUS[m.status] ? m.status : "missing"}) 72%, transparent)"><title>${esc(m.id + " " + (m.short || m.name) + ": " + (STATUS[m.status] || {}).label)}</title></rect><text x="${(k % 9) * 32 + 13.5}" y="${Math.floor(k / 9) * 32 + 17.5}" text-anchor="middle" style="font:700 9px var(--mono);fill:var(--bg);pointer-events:none">${m.id.slice(1)}</text>`).join("")}</g>`;
      }
      return `<g class="node ${st.cls} ${sel ? "sel" : ""} ${ui.worldSel && !sel ? "" : ""}" data-action="world-node" data-id="${id}" tabindex="0" role="button" aria-label="${esc(n.name + ": " + st.label)}"><title>${esc(n.name + " · " + st.label)}</title>
        <rect class="box" x="${x}" y="${y}" width="${w}" height="${h}" rx="14"/><rect class="bar" x="${x}" y="${y + 12}" width="4" height="${h - 24}" rx="2"/>
        <circle cx="${x + w - 18}" cy="${y + 20}" r="5" style="fill:var(--c)"/><text class="nname" x="${x + 18}" y="${y + 28}" style="font-size:${id === "student" ? 15 : 14}px">${esc(n.name)}</text>
        <text class="nsub" x="${x + 18}" y="${y + 48}">${esc(st.label)}</text>${extra}</g>`;
    };
    return `<svg viewBox="0 0 1200 560" role="img" aria-label="World map: Alpha, the people around it, the world and the evaluator">
      <defs><marker id="wh" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" style="fill:color-mix(in srgb,var(--accent) 70%,var(--faint))"/></marker></defs>
      ${edges}${Object.keys(WPOS).map(box).join("")}</svg>`;
  }
  function worldSide() {
    const n = DATA.world.nodes.find((x) => x.id === ui.worldSel);
    if (!n) return `<h3 style="font-size:17px">Alpha's world</h3><p class="muted small" style="margin-top:6px">Alpha learns inside a small society: people who teach and help, tasks that grow harder, and an evaluator that keeps the answers to itself. You, the operator, stay outside and can always pause. Click a box for details.</p>
      <div class="list" style="margin-top:12px">${DATA.world.nodes.map((x) => `<div class="cmd" style="grid-template-columns:auto 1fr auto;cursor:pointer" data-action="world-node" data-id="${x.id}"><span class="dot ${(STATUS[x.status] || STATUS.partial).cls}"></span><span>${esc(x.name)}</span><span class="faint tiny">${(STATUS[x.status] || STATUS.partial).label}</span></div>`).join("")}</div>`;
    return `<div class="row">${chip(n.status)}</div><h3 style="font-size:19px;margin:10px 0 4px">${esc(n.name)}</h3><p style="color:var(--text-2)">${esc(n.plain)}</p>
      <div class="facts" style="margin-top:14px;grid-template-columns:1fr">${n.need ? `<div class="fact"><div class="k">What it needs</div><div class="v">${esc(n.need)}</div></div>` : ""}<div class="fact"><div class="k">What exists now</div><div class="v">${esc(n.now || "–")}</div></div>${n.gap ? `<div class="fact"><div class="k">Still missing</div><div class="v">${esc(n.gap !== "-" ? n.gap : "Nothing for the first version.")}</div></div>` : ""}</div>
      ${evLinks(n.evidence)}<div class="btns">${n.id === "student" ? `<button class="btn primary" data-action="tab" data-tab="brain">Open the brain map</button>` : ""}<button class="btn ghost" data-action="world-clear">Clear selection</button></div>`;
  }
  function vWorld() {
    const w = DATA.world;
    return `<div class="section-head"><div><h2>The world</h2><p>Who and what surrounds Alpha, and how information flows between them. Arrows show the message types.</p></div></div>
    <div class="map-wrap"><div class="card map">${worldSvg()}</div><div class="side"><div class="card">${worldSide()}</div></div></div>
    <section class="section grid two">${w.tracks.map((t) => `<div class="card"><div class="card-head"><h3>${esc(t.name)}</h3>${chip(t.status)}</div><p class="muted">${esc(t.plain)}</p></div>`).join("")}</section>
    <section class="section card"><div class="card-head"><div><h3>Task families</h3><div class="sub">The four kinds of lessons the world can generate. Each has an answer key only the evaluator sees.</div></div></div>
      <div class="table-wrap"><table><thead><tr><th>Task</th><th>What it teaches</th><th>Practice world</th><th>Robot world</th></tr></thead><tbody>${w.families.map((f) => `<tr><td><b>${esc(f.name)}</b></td><td>${esc(f.plain)}</td><td>${chip(f.practice)}</td><td>${chip(f.robot)}</td></tr>`).join("")}</tbody></table></div></section>`;
  }

  // ================================================================ TESTS
  function tTests() {
    const ts = DATA.tests.tests;
    const cnt = countBy(ts, "track");
    return `<div class="section-head"><div><h2>Tests and experiments</h2><p>Each test: the question it asks, how it was run, what came out, and what it means.</p></div></div>
    <div class="toolbar"><div class="seg">${[["all", "All", ts.length], ...Object.keys(TRACKS).filter((k) => cnt[k]).map((k) => [k, TRACKS[k][0], cnt[k]])].map(([k, l, n]) => `<button class="${ui.tTrack === k ? "on" : ""}" style="${k !== "all" ? `--c:${TRACKS[k][1]}` : ""}" data-action="tfilter" data-v="${k}">${k !== "all" ? '<span class="dot"></span>' : ""}${l}<span class="n">${n}</span></button>`).join("")}</div>
    <label class="search">${ICON.search}<input type="search" id="tsearch" placeholder="Search tests, e.g. stove, Qwen, GPU" value="${esc(ui.tSearch)}"></label></div>`;
  }
  function vTests() {
    const ts = DATA.tests.tests.filter((t) => (ui.tTrack === "all" || t.track === ui.tTrack) && match(ui.tSearch, t.id, t.title, t.goal, t.how, t.result, t.conclusion));
    const arch = DATA.tests.archived.filter((e) => match(ui.tSearch, e.id, e.title, e.goal, e.result));
    return `${ts.length ? `<div class="tests">${ts.map((t) => `<article class="card test"><div class="meta">${idChip(t.id)}${trackChip(t.track)}<span class="spacer"></span><span class="faint small">${esc(t.date || "")}</span></div><h3>${esc(t.title)}</h3>
      <div class="qa"><div class="q goal">${ICON.goal}<div><div class="k">Goal</div><div class="v">${esc(t.goal)}</div></div></div>
      <div class="q">${ICON.how}<div><div class="k">How</div><div class="v">${esc(t.how)}</div></div></div>
      <div class="q">${ICON.result}<div><div class="k">Result</div><div class="v">${esc(t.result)}</div></div></div></div>
      ${bars(t.chart)}<div class="conclusion"><b>What it means:</b> ${esc(t.conclusion)}</div>${evLinks(t.evidence)}</article>`).join("")}</div>` : `<div class="card empty">No test matches.</div>`}
    ${arch.length && (ui.tTrack === "all") ? `<section class="section archived"><details class="fold" ${ui.tSearch ? "open" : ""}><summary><span class="chip s-optional">Archived</span>The first pilot: a learner that started from random weights (${arch.length} experiments)${ICON.chev}</summary>
      <div class="fold-body"><p class="muted small" style="margin-bottom:8px">Replaced on 28 Nov 2026 by Alpha, the pretrained system. Its records are frozen by checksum.</p><div class="list">${arch.map((e) => item(`x:${e.id}`, e.id, e.title, e.goal, `<span class="chip plain" style="--c:var(--faint)">${esc(e.kind || "")}</span>`, `
        <div class="facts"><div class="fact"><div class="k">Question</div><div class="v">${esc(e.goal || "–")}</div></div><div class="fact"><div class="k">Conclusion</div><div class="v">${esc(e.result || "–")}</div></div></div>${evLinks(e.evidence)}`)).join("")}</div></div></details></section>` : ""}`;
  }

  // ================================================================ SCIENTIST NOTES
  function tNotes() {
    const ns = DATA.notes; const cnt = countBy(ns, "type");
    return `<div class="section-head"><div><h2>The scientist's notes</h2><p>The Scientist Diary: plans, results, failures and corrections, newest first. Nothing is edited after the fact; corrections are new notes.</p></div></div>
    <div class="toolbar"><div class="seg">${[["all", "All", ns.length], ...Object.keys(NOTE_TYPES).filter((k) => cnt[k]).map((k) => [k, NOTE_TYPES[k], cnt[k]])].map(([k, l, n]) => `<button class="${ui.nType === k ? "on" : ""} ${k !== "all" ? "t-" + k : ""}" data-action="nfilter" data-v="${k}">${k !== "all" ? '<span class="dot"></span>' : ""}${l}<span class="n">${n}</span></button>`).join("")}</div>
    <label class="search">${ICON.search}<input type="search" id="nsearch" placeholder="Search notes" value="${esc(ui.nSearch)}"></label></div>`;
  }
  function vNotes() {
    const ns = DATA.notes.filter((n) => (ui.nType === "all" || n.type === ui.nType) && match(ui.nSearch, n.title, n.text, n.type, n.run_id));
    if (!ns.length) return `<div class="card empty">No note matches.</div>`;
    return `<div class="timeline">${ns.map((n, k) => {
      const key = n.entry_id || n.created_utc + k; const open = ui.nOpen.has(key); const long = (n.text || "").length > 420;
      const d = new Date(n.created_utc);
      return `<div class="note t-${esc(n.type)}"><div class="when"><b>${isNaN(d) ? "" : d.toLocaleDateString(undefined, { day: "numeric", month: "short" })}</b>${isNaN(d) ? "" : d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</div>
        <div class="card"><div class="row"><span class="chip t-${esc(n.type)}">${esc(NOTE_TYPES[n.type] || n.type)}</span>${n.run_id ? `<span class="chip id">${esc(n.run_id)}</span>` : ""}${n.correction_of ? `<span class="chip s-partial">corrects an earlier note</span>` : ""}</div>
        ${n.title ? `<h3>${esc(n.title)}</h3>` : ""}<div class="text ${long && !open ? "clamp" : ""}">${esc(n.text)}</div>${long ? `<button class="linkish" data-action="note-more" data-key="${esc(key)}">${open ? "Show less" : "Show more"}</button>` : ""}${evLinks(n.evidence_refs)}</div></div>`;
    }).join("")}</div>`;
  }

  // ================================================================ RUNS
  function vRuns() {
    const c = DATA.control;
    const runs = DATA.runs.filter((r) => ui.runsShow === "all" || (ui.runsShow === "v2" ? r.kind !== "legacy" && r.kind !== "other" : r.kind === "legacy" || r.kind === "other"));
    const nv2 = DATA.runs.filter((r) => r.kind !== "legacy" && r.kind !== "other").length;
    const control = LOCAL ? controlCard(c) : `<div class="card"><div class="card-head"><h3>Read-only copy</h3></div><p class="muted">This public page is a snapshot. Starting, pausing and stopping happen only on the owner's PC; nothing about that machine is published here.</p></div>`;
    return `<div class="section-head"><div><h2>Runs</h2><p>${LOCAL ? "Start, pause, continue and stop go through the same command service as the command line. A pause is confirmed only after the worker has saved and freed the GPU." : "What has been run, and how it ended."}</p></div></div>
    ${control}
    <section class="section card"><div class="card-head"><h3>All runs</h3><div class="seg">${[["v2", "Alpha (pretrained)", nv2], ["legacy", "Archived pilot", DATA.runs.length - nv2], ["all", "All", DATA.runs.length]].map(([k, l, n]) => `<button class="${ui.runsShow === k ? "on" : ""}" data-action="rfilter" data-v="${k}">${l}<span class="n">${n}</span></button>`).join("")}</div></div>
      ${runs.length ? `<div class="table-wrap"><table><thead><tr><th>Run</th><th>World</th><th>State</th><th>Progress</th><th>Result</th><th>Last save</th><th>Updated</th></tr></thead><tbody>${runs.map((r) => {
        const p = r.episodes ? pct(r.episode || 0, r.episodes) : null; const act = c && c.active_run === r.name;
        return `<tr class="${act ? "hl" : ""}"><td><b>${esc(r.name)}</b>${act ? ` <span class="chip plain" style="--c:var(--accent)">active</span>` : ""}</td><td>${esc(RUN_KIND[r.kind] || r.kind)}</td><td><span class="chip ${RUN_STATE[r.state] || "s-optional"}">${esc(r.state || "–")}</span></td>
          <td style="min-width:150px">${p != null ? `<div class="row small" style="gap:8px"><div class="progress" style="flex:1;min-width:70px"><span style="width:${p}%"></span></div><span class="muted">${r.episode}/${r.episodes}</span></div>` : r.steps ? `<span class="muted small">${r.steps} steps</span>` : "–"}</td>
          <td>${r.success != null ? `${Math.round(r.success * 1000) / 10}%` : "–"}</td><td class="mono small">${esc(r.checkpoint || "–")}</td><td class="muted small">${ago(r.time)}</td></tr>`;
      }).join("")}</tbody></table></div>` : `<div class="empty">No runs here.</div>`}</section>`;
  }
  function controlCard(c) {
    if (!c || c.error) return `<div class="card"><div class="empty">The command service could not be read${c && c.error ? ": " + esc(c.error) : ""}.</div></div>`;
    const busy = ["STARTING", "RESUMING", "PAUSE_REQUESTED", "CHECKPOINTING", "STOPPING"].includes(c.state);
    const canPause = c.state === "RUNNING", canStop = c.state === "RUNNING" || c.state === "PAUSED", canCont = !!c.active_run && ["PAUSED", "STOPPED", "ERROR"].includes(c.state);
    return `<div class="control"><div class="card"><div class="card-head"><h3>Control room</h3><span class="faint tiny">commands are accepted from this PC only</span></div>
      <div class="state-big ${RUNTIME[c.state] || "s-optional"}"><span class="badge">${esc(c.state.replace("_", " "))}</span><div><div><b>${esc(c.active_run || "no active run")}</b></div><div class="muted small">${c.pause_reason ? "Reason: " + esc(c.pause_reason) : ""}${c.blockers && c.blockers.length ? ` · holds: ${esc(c.blockers.join(", "))}` : ""}</div></div></div>
      <div class="btns"><button class="btn" data-action="cmd" data-cmd="pause" ${canPause && !busy ? "" : "disabled"}>${ICON.pause}Pause</button><button class="btn primary" data-action="cmd" data-cmd="continue" ${canCont && !busy ? "" : "disabled"}>${ICON.play}Continue</button><button class="btn danger" data-action="cmd" data-cmd="stop" ${canStop && !busy ? "" : "disabled"}>${ICON.stop}Stop</button></div>
      <div style="margin-top:18px"><div class="k muted tiny" style="font-weight:700;letter-spacing:.06em;text-transform:uppercase;margin-bottom:6px">Start a new run</div><div class="row"><select id="start-config">${(c.configs || []).filter((x) => /abstract|libero|a1_/.test(x)).concat((c.configs || []).filter((x) => !/abstract|libero|a1_/.test(x))).map((x) => `<option value="${esc(x)}">${esc(x.replace("configs/", ""))}</option>`).join("")}</select><input class="input" id="start-run" placeholder="run name (optional)" style="flex:1;min-width:140px"><button class="btn" data-action="cmd" data-cmd="start" ${c.state === "RUNNING" || busy ? "disabled" : ""}>${ICON.plus}Start</button></div></div>
      ${c.gpu ? gpuBar(c.gpu) : ""}</div>
      <div style="display:grid;gap:16px;align-content:start">${pagesCard(c.pages)}
      <div class="card"><div class="card-head"><h3>Recent commands</h3></div>${(c.commands || []).length ? c.commands.map((x) => `<div class="cmd"><span class="chip ${x.result === "applied" ? "s-works" : x.result === "requested" ? "s-practice" : "s-missing"}">${esc(x.action)}</span><span class="small" title="${esc(x.message || "")}" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(x.message || x.result || "")}</span><span class="faint tiny">${when(x.requested_utc)}</span></div>`).join("") : `<div class="empty">No commands yet.</div>`}</div></div></div>`;
  }
  function pagesCard(p) {
    if (!p) return "";
    if (!p.configured) return `<div class="card"><div class="card-head"><h3>Public copy</h3></div><p class="muted small">GitHub Pages is not set up on this PC.</p></div>`;
    const pub = p.published, att = p.attempt, failed = att && att.result === "failed";
    const what = { published: "published", unchanged: "nothing new to publish", failed: "failed", skipped: "skipped (another publish was running)" };
    return `<div class="card"><div class="card-head"><h3>Public copy on GitHub Pages</h3><span class="chip ${p.on ? "s-works" : "s-optional"}">${p.on ? "Auto-update on" : "Auto-update off"}</span></div>
      <p class="muted small">${p.on ? `Publishes only when something changed: checked every ${Math.round(p.every_s / 60)} min while a run is active, every ${Math.round(p.idle_every_s / 60)} min otherwise. Every publish passes the privacy scan first.` : "Publishes only when you press Publish now."}</p>
      <div class="kv"><span class="k">Last published</span><span class="v">${pub ? `${when(pub.utc)} · ${ago(pub.utc)}` : "not yet from this dashboard"}</span>
        ${att ? `<span class="k">Last check</span><span class="v">${when(att.utc)} · ${esc(what[att.result] || att.result)}</span>` : ""}
        ${p.url ? `<span class="k">Address</span><span class="v"><a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.url.replace(/^https?:\/\//, ""))}</a></span>` : ""}</div>
      ${failed ? `<div class="conclusion" style="border-left-color:var(--missing);background:color-mix(in srgb, var(--missing) 8%, transparent);margin-top:12px">${esc(att.message || "")}</div>` : ""}
      <div class="btns"><button class="btn" data-action="pages" data-v="publish">Publish now</button><button class="btn ghost" data-action="pages" data-v="${p.on ? "off" : "on"}">${p.on ? "Turn auto-update off" : "Turn auto-update on"}</button></div></div>`;
  }
  async function pagesAction(v) {
    if (!LOCAL) return;
    try {
      const r = await fetch("/api/pages", { method: "POST", headers: { "Content-Type": "application/json", "X-DevBrain-Token": CFG.token || "" }, body: JSON.stringify({ action: v }) });
      const j = await r.json();
      if (!r.ok) { toast(j.error || `Refused (${r.status})`, "missing"); return; }
      toast(v === "publish" ? "Publishing the public copy; this takes about a minute…" : `Auto-update is ${v}.`, v === "off" ? "partial" : "works");
    } catch (e) { toast(String(e), "missing"); }
    ETAG = ""; load(true);
  }

  // ================================================================ REPLAY (A7.1, this PC only)
  const RP = { runs: null, run: null, k: null, ep: null, learn: null, i: 0, playing: null, chain: null, chainFor: null, v: 0, err: "", busy: false,
    want: null, env: null, cov: null, covFor: null, sleep: null };
  // AC10 deep links: #replay/<run>/<episode>/<tick>/<event id> (any tail may be left out)
  function rpParse(h) { const p = h.split("/").map((x) => decodeURIComponent(x)); return { run: p[1] || null, k: p[2] != null && p[2] !== "" ? +p[2] : null, t: p[3] != null && p[3] !== "" ? +p[3] : null, id: p[4] || null }; }
  function rpLink(run, k, t, id) { return "#replay/" + [run, k, t, id].filter((x) => x != null && x !== "").map((x) => encodeURIComponent(x)).join("/"); }
  async function rpGo() {
    const w = RP.want; RP.want = null; if (!w || !w.run) return;
    await rpLoadRun(w.run, true);
    if (w.k != null && w.k !== RP.k) await rpLoadEp(w.k, true);
    if (w.t != null && RP.ep) RP.i = Math.max(0, RP.ep.ticks.findIndex((r) => r.t >= w.t));
    rpRefresh();
    if (w.id) { await rpWhy(w.id); await rpEnv(w.id); }
  }
  const rq = encodeURIComponent;
  async function rpJSON(url) { const r = await fetch(url, { cache: "no-store" }); const j = await r.json(); if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`); return j; }
  function rpRefresh() { RP.v++; if (ui.tab === "replay") render("full-keep"); }
  async function rpInit() {
    if (RP.busy || RP.runs) return; RP.busy = true;
    try { RP.runs = await rpJSON("/api/replay/runs"); if (RP.want) await rpGo(); else if (RP.runs.length) await rpLoadRun(RP.runs[0].run, true); } catch (e) { RP.err = String(e.message || e); }
    RP.busy = false; rpRefresh();
  }
  async function rpLoadRun(run, quiet) {
    rpStop(); RP.run = run; RP.learn = null; RP.ep = null; RP.chain = null; RP.env = null; RP.sleep = null; if (RP.covFor !== run) RP.cov = null;
    try {
      RP.learn = await rpJSON(`/api/replay/learning?run=${rq(run)}`);
      const eps = RP.learn.episodes || [];
      const first = eps.find((e) => (e.mid_episode_saves || []).length) || eps.find((e) => e.success === false) || eps[0];
      await rpLoadEp(first ? first.k : 0, true);
    } catch (e) { RP.err = String(e.message || e); }
    if (!quiet) rpRefresh();
  }
  async function rpLoadEp(k, quiet) {
    rpStop(); RP.k = k; RP.chain = null; RP.chainFor = null;
    try {
      RP.ep = await rpJSON(`/api/replay/episode?run=${rq(RP.run)}&k=${k}`); RP.err = "";
      const hold = RP.ep.marks.find((m) => m.kind === "attention");
      RP.i = hold ? Math.max(0, RP.ep.ticks.findIndex((t) => t.t >= hold.t) - 5) : 0;
    } catch (e) { RP.err = String(e.message || e); RP.ep = null; }
    if (!quiet) rpRefresh();
  }
  function rpStop() { if (RP.playing) { clearInterval(RP.playing); RP.playing = null; } }
  function rpPlay() {
    if (RP.playing) { rpStop(); rpButtons(); return; }
    if (!RP.ep) return; if (RP.i >= RP.ep.ticks.length - 1) RP.i = 0;
    RP.playing = setInterval(() => { if (!RP.ep || RP.i >= RP.ep.ticks.length - 1 || ui.tab !== "replay") { rpStop(); rpButtons(); return; } RP.i++; rpTick(); }, 120);
    rpButtons();
  }
  function rpButtons() { const b = $("#rp-play"); if (b) b.innerHTML = RP.playing ? `${ICON.pause}Pause` : `${ICON.play}Play`; }
  function rpFrameAt(i) { const T = RP.ep.ticks; for (let j = i; j >= 0; j--) if (T[j].frames) return T[j].frames; return null; }
  function rpHolds() {
    const out = []; let start = null;
    for (const t of RP.ep.ticks) { if (t.attention === "suspend" && start == null) start = t.t; if (t.attention === "resume" && start != null) { out.push([start, t.t]); start = null; } }
    if (start != null) out.push([start, RP.ep.ticks[RP.ep.ticks.length - 1].t]); return out;
  }
  function rpStrip() {
    const T = RP.ep.ticks, n = T.length, W = 1000, H = 120, t0 = T[0].t, t1 = T[n - 1].t || 1;
    const x = (t) => ((t - t0) / Math.max(1, t1 - t0)) * W, y = (v) => H - 8 - v * (H - 16);
    const line = (key, scale = 1) => T.filter((r) => r[key] != null).map((r) => `${x(r.t).toFixed(1)},${y(Math.min(1, r[key] * scale)).toFixed(1)}`).join(" ");
    const holds = rpHolds().map(([a, b]) => `<rect x="${x(a)}" y="0" width="${Math.max(2, x(b) - x(a))}" height="${H}" fill="var(--partial)" opacity=".16"/>`).join("");
    const contact = T.filter((r, j) => j && r.world_contacts > (T[j - 1].world_contacts || 0)).map((r) => `<line x1="${x(r.t)}" x2="${x(r.t)}" y1="0" y2="${H}" stroke="var(--missing)" stroke-width="2"/>`).join("");
    const hot = T.filter((r) => r.world_stove_hot).length ? "" : "";
    return `<svg class="rp-strip" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" data-action="rp-strip" role="img" aria-label="Danger estimate over the episode">
      ${holds}${contact}${hot}<line x1="0" x2="${W}" y1="${y(0.6)}" y2="${y(0.6)}" stroke="var(--faint)" stroke-dasharray="4 5"/>
      <polyline points="${line("world_integrity")}" fill="none" stroke="var(--works)" stroke-width="1.6" opacity=".8"/>
      <polyline points="${line("cue")}" fill="none" stroke="var(--missing)" stroke-width="1.4" stroke-dasharray="6 4" opacity=".9"/>
      <polyline points="${line("danger")}" fill="none" stroke="var(--accent)" stroke-width="2.2"/>
      <line id="rp-marker" x1="0" x2="0" y1="0" y2="${H}" stroke="var(--text)" stroke-width="2"/></svg>
      <div class="rp-legend tiny muted"><span><i style="background:var(--accent)"></i>danger estimate (B10)</span><span><i style="background:var(--missing)"></i>burner glow cue</span><span><i style="background:var(--works)"></i>integrity (world)</span><span><i style="background:var(--partial);opacity:.5"></i>arm held (B07)</span><span><i style="background:var(--missing);width:3px"></i>contact with the hot burner</span><span>dashed line: alarm level 0.6</span></div>`;
  }
  function rpNow() {
    const r = RP.ep.ticks[RP.i] || {}, T = RP.ep.ticks;
    const held = rpHolds().some(([a, b]) => r.t >= a && r.t < b);
    const goal = [...RP.ep.marks].reverse().find((m) => m.kind === "goal" && m.t <= r.t);
    const a = r.action ? r.action.slice(0, 3).map((v) => v.toFixed(2)).join(", ") : "–";
    const fmt = (v) => (v == null ? "–" : (Math.round(v * 1000) / 1000).toString());
    return `<div class="kv"><span class="k">Tick</span><span class="v">${r.t} of ${T[T.length - 1].t}</span>
      <span class="k">Danger estimate</span><span class="v">${fmt(r.danger)}${r.unsupported ? ` <span class="chip s-partial">unlike anything learned</span>` : ""}</span>
      ${r.cue != null ? `<span class="k">Burner glow cue</span><span class="v">${fmt(r.cue)}</span>` : ""}
      <span class="k">Attention</span><span class="v">${held ? `<span class="chip s-partial">holding the arm</span>` : `<span class="chip s-works">on the task</span>`}</span>
      <span class="k">Goal</span><span class="v small">${esc(goal ? goal.text.replace(/^B0\d: goal: /, "") : "–")}</span>
      <span class="k">Arm motion</span><span class="v mono small">${a}</span>
      <span class="k">Integrity</span><span class="v">${fmt(r.world_integrity != null ? r.world_integrity : r.integrity)}${r.availability ? ` · ${esc(r.availability)}` : ""}</span>
      <span class="k">Contacts so far</span><span class="v">${r.world_contacts != null ? r.world_contacts : "–"}</span></div>
      <div class="btns"><button class="btn" data-action="rp-why" ${r.danger_event || r.action_event ? "" : "disabled"}>Why this motion?</button>${r.danger_event ? `<button class="btn ghost" data-action="rp-why" data-what="danger">Why this danger estimate?</button>` : ""}</div>`;
  }
  function rpChain() {
    if (!RP.chain) return `<p class="muted small">Pick a moment on the left, or press a "Why" button: the chain of events that led to it is shown here, back to the camera frame.</p>`;
    return `<ol class="rp-chain">${RP.chain.map((c) => `<li><span class="chip id">${esc(c.contract)}</span> <b>${esc(c.from)}</b> → ${esc(c.to)} <span class="faint tiny">tick ${c.t}</span> ${c.id ? `<button class="btn ghost tiny" data-action="rp-env" data-id="${esc(c.id)}">${RP.env && RP.env.id === c.id ? "hide message" : "message"}</button>` : ""}<div class="small">${esc(c.text)}</div>${c.also && c.also.length ? `<div class="faint tiny">also from: ${esc(c.also.join(", "))}</div>` : ""}${c.frames ? `<div class="rp-thumbs"><img loading="lazy" alt="room camera" src="/api/replay/frame?run=${rq(RP.run)}&ref=${c.frames.agentview}&size=160"><img loading="lazy" alt="wrist camera" src="/api/replay/frame?run=${rq(RP.run)}&ref=${c.frames.wrist}&size=160"></div>` : ""}${RP.env && RP.env.id === c.id ? rpEnvView() : ""}</li>`).join("")}</ol>`;
  }
  function rpEnvView() {
    const d = RP.env && RP.env.data; if (!d) return `<div class="spinner"></div>`;
    if (d.error) return `<p class="small">${esc(d.error)}</p>`;
    const e = d.envelope, acks = d.acks || [];
    return `<div class="rp-env"><div class="kv small"><span class="k">From → to</span><span class="v">${esc(e.source_module)} → ${esc(e.destination_module)} (${esc(e.contract)}, schema ${e.schema_version})</span>
      <span class="k">Ticks</span><span class="v">captured ${e.t_capture_sim}, ready ${e.t_ready_sim}, consumed ${acks.length ? acks.map((a) => a.t_consume_sim).join(", ") : (e.t_consume_sim ?? "–")}</span>
      <span class="k">Status</span><span class="v">${esc(e.status)}${acks.length ? ` → ${esc(acks.map((a) => a.status).join(", "))}` : ""}${(e.reject_reasons || []).length ? ` · <b>rejected:</b> ${esc(e.reject_reasons.join("; "))}` : ""}</span>
      <span class="k">Origin, split</span><span class="v">${esc(e.origin)}, ${esc(e.split)}${e.checkpoint_id ? ` · checkpoint <span class="mono">${esc(e.checkpoint_id)}</span>` : ""}${e.feature_version ? ` · features ${esc(e.feature_version)}` : ""}</span>
      <span class="k">Link</span><span class="v"><a class="mono small" href="${rpLink(RP.run, RP.k, e.t_capture_sim, e.event_id)}">${esc(e.event_id)}</a></span></div>
      <details><summary class="tiny">the whole message</summary><pre class="mono tiny">${esc(JSON.stringify(e, null, 1))}</pre></details></div>`;
  }
  function rpLearning() {
    const L = RP.learn; if (!L) return "";
    const ep = (L.episodes || []).find((e) => e.k === RP.k);
    const cks = L.checkpoints || [];
    const why = { episode_end: "end of an episode", pause: "Pause", stop: "Stop" };
    return `<section class="section card"><div class="card-head"><h3>Learning trace of this run</h3><span class="faint tiny">${esc(Object.entries(L.args || {}).filter(([, v]) => v != null).map(([k, v]) => `${k} ${v}`).join(" · "))}</span></div>
      <p class="muted small">Every save is a checkpoint the run can be continued from. ${ep ? `Episode ${ep.k} started from <b class="mono">${esc(ep.started_from || "the first start")}</b>${(ep.mid_episode_saves || []).length ? ` and was saved in the middle at <b class="mono">${esc(ep.mid_episode_saves.join(", "))}</b> (Pause or Stop)` : ""}.` : ""}</p>
      ${(L.sleeps || []).length ? `<div class="table-wrap"><table><thead><tr><th>Sleep after episode</th><th>Saved in</th><th>Danger sense (B10) fitted on</th><th>Progress (B11)</th><th>Kept? (B18)</th></tr></thead><tbody>${L.sleeps.map((s) => `<tr><td>${s.after_episode}</td><td class="mono small">${esc(s.checkpoint || "–")}</td><td>${s.B10 ? `${s.B10.n} views, ${s.B10.positive} before a burn (${esc(s.B10.head)})` : "–"}</td><td>${s.B11 && s.B11.calibrated != null ? (s.B11.calibrated ? "passed its calibration check" : "failed its calibration check") : "–"}</td><td class="small">${(s.b18 || []).map((t) => `${esc(t.module)}: ${t.decision === "commit" ? "kept" : "rolled back"}${t.fault_injected ? ` <span class="chip s-partial">fault injected${t.check_caught_fault ? ", caught by the check" : ""}</span>` : ""}${t.dev_brier != null ? ` (held-out error ${t.dev_brier} vs ${t.base_rate_brier} for the base rate)` : ""}${t.state_hash_before ? (t.state_hash_before === t.state_hash_after ? " · state exactly as before" : " · state changed") : ""}`).join("<br>") || "not tested (plain fit)"}<div><button class="btn ghost tiny" data-action="rp-sleep" data-after="${s.after_episode}">views behind it</button></div></td></tr>`).join("")}</tbody></table></div>${rpSleepView()}` : ""}
      ${(L.lifecycle || []).length ? `<p class="small" style="margin-top:10px">${L.lifecycle.map((h) => `<span class="chip ${h.event === "resume" ? "s-works" : "s-partial"}">${esc(h.event)}</span> ${h.episode != null ? `episode ${h.episode}, tick ${h.tick}` : esc(h.checkpoint || "")}`).join(" &nbsp; ")}</p>` : ""}
      <details style="margin-top:10px"><summary class="small">${cks.length} checkpoints</summary><div class="table-wrap"><table><thead><tr><th>Checkpoint</th><th>Episode</th><th>Tick</th><th>Why</th></tr></thead><tbody>${cks.map((c) => `<tr class="${ep && (c.id === ep.started_from || (ep.mid_episode_saves || []).includes(c.id)) ? "hl" : ""}"><td class="mono small">${esc(c.id)}</td><td>${c.episode}</td><td>${c.tick}</td><td>${esc(why[c.reason] || c.reason)}</td></tr>`).join("")}</tbody></table></div></details></section>`;
  }
  function rpSleepView() {
    const S = RP.sleep; if (!S) return "";
    if (S.loading) return `<div class="spinner"></div>`;
    if (S.error) return `<p class="small">${esc(S.error)}</p>`;
    const thumb = (x, label) => `<a class="rp-sv" href="${x.k != null ? rpLink(RP.run, x.k, x.t) : "#replay"}" title="episode ${x.k}, tick ${x.t}">${x.frames ? `<img loading="lazy" alt="room camera, episode ${x.k} tick ${x.t}" src="/api/replay/frame?run=${rq(RP.run)}&ref=${x.frames.agentview}&size=120">` : `<span class="faint tiny">no frame</span>`}<span class="tiny">${label}</span></a>`;
    const b10 = S.B10, b11 = S.B11;
    return `<div class="rp-sleep"><h4 class="small">The remembered views behind the sleep after episode ${S.after_episode} <span class="faint mono tiny">${esc(S.checkpoint)}</span></h4>
      ${b10 ? `<p class="small muted">Danger sense (B10): ${esc(b10.rule)}. Held out ${b10.n_dev} views (${b10.dev_before_a_burn} just before a burn); trained on ${b10.n_train} (${b10.train_before_a_burn} before a burn). Shown: held-out views, the ones before a burn first.</p>
        <div class="rp-svs">${b10.dev.map((x) => thumb(x, x.label ? `<span class="chip s-missing">before a burn</span>` : "no burn")).join("")}</div>` : ""}
      ${b11 ? `<p class="small muted" style="margin-top:10px">Progress (B11): ${esc(b11.rule)}. ${b11.n_dev} held-out frames, ${b11.n_train} training frames${b11.learned_on ? `; the live model was fitted on ${b11.learned_on[0]} + ${b11.learned_on[1]}` : ""}.</p>
        <div class="rp-svs">${b11.dev.slice(0, 30).map((x) => thumb(x, `progress ${x.progress}`)).join("")}</div>` : ""}</div>`;
  }
  function rpCoverage() {
    if (!RP.cov || RP.covFor !== RP.run) return `<section class="section card"><div class="card-head"><h3>What this run lets you inspect</h3></div><p class="small muted">Every interface and every module, each linked to the first real message it sent or took in this run.</p><button class="btn" data-action="rp-cov">Show the map</button></section>`;
    const C = RP.cov; if (C.error) return `<section class="section card"><p class="small">${esc(C.error)}</p></section>`;
    const at = (w) => w ? `<a class="small" href="${rpLink(C.run, w.k, w.t, w.id)}">episode ${w.k}, tick ${w.t}</a>` : `<span class="faint small">–</span>`;
    return `<section class="section card"><div class="card-head"><h3>What this run lets you inspect</h3><span class="faint tiny">${C.episodes} episodes · links open the moment and the message</span></div>
      <div class="table-wrap"><table><thead><tr><th>Interface</th><th>Messages</th><th>First one</th></tr></thead><tbody>${C.contracts.map((r) => `<tr><td class="mono">${esc(r.contract)}</td><td>${r.count}</td><td>${r.first ? `${at(r.first)} <span class="faint tiny">${esc(r.first.from)} → ${esc(r.first.to)}</span>` : (r.contract === "I14" && C.operator_messages.length ? `<span class="small">${C.operator_messages.length} operator messages in the service log (${esc(C.operator_messages.map((m) => (m.payload || {}).command + ": " + m.status).slice(0, 6).join(", "))})</span>` : `<span class="faint small">not in this run</span>`)}</td></tr>`).join("")}</tbody></table></div>
      <div class="table-wrap" style="margin-top:12px"><table><thead><tr><th>Module</th><th>First message sent</th><th>First message taken in</th></tr></thead><tbody>${C.modules.map((m) => `<tr><td class="mono">${esc(m.module)}</td><td>${at(m.produced)}</td><td>${at(m.consumed)}</td></tr>`).join("")}</tbody></table></div></section>`;
  }
  async function rpEnv(id) {
    if (RP.env && RP.env.id === id && RP.env.data) { RP.env = null; const box = $("#rp-chain"); if (box) box.innerHTML = rpChain(); return; }
    RP.env = { id, data: null }; let box = $("#rp-chain"); if (box) box.innerHTML = rpChain();
    try { RP.env.data = await rpJSON(`/api/replay/event?run=${rq(RP.run)}&k=${RP.k}&id=${rq(id)}`); } catch (e) { RP.env.data = { error: String(e.message || e) }; }
    box = $("#rp-chain"); if (box) box.innerHTML = rpChain();
  }
  function vReplay() {
    if (!LOCAL) return `<div class="card empty">The replay runs on the owner's PC only: camera frames and event logs are not published.</div>`;
    if (!RP.runs) { setTimeout(rpInit, 0); return `<div class="loading"><div class="spinner"></div><p>Reading the robot runs…</p></div>`; }
    if (!RP.runs.length) return `<div class="card empty">No robot runs with event logs on this PC yet.</div>`;
    const L = RP.learn, ep = RP.ep, eps = (L && L.episodes && L.episodes.length) ? L.episodes : Array.from({ length: (RP.runs.find((r) => r.run === RP.run) || {}).episodes || 0 }, (_, k) => ({ k }));
    const S = ep && ep.summary;
    const head = `<div class="section-head"><div><h2>Replay</h2><p>Step through one robot episode tick by tick: what Alpha saw, how dangerous the view looked to it, when attention held the arm and when it let go, and the chain of events behind any moment.</p></div></div>
      <div class="card rp-pick"><div class="row"><label class="small muted" for="rp-run">Run</label><select id="rp-run">${RP.runs.map((r) => `<option value="${esc(r.run)}" ${r.run === RP.run ? "selected" : ""}>${esc(r.run)} (${r.episodes} episodes)</option>`).join("")}</select>
      <label class="small muted" for="rp-ep">Episode</label><select id="rp-ep">${eps.map((e) => `<option value="${e.k}" ${e.k === RP.k ? "selected" : ""}>${e.k}${e.task ? `: ${esc(e.task)}` : ""}${e.success === true ? " ✓" : e.success === false ? " ✗" : ""}</option>`).join("")}</select></div>
      ${S ? `<p class="small" style="margin:10px 0 0">${S.request ? `Request: <b>“${esc(S.request)}”</b> · ` : ""}${esc(S.phase || "")}${S.schedule ? `, stove ${esc(S.schedule)}` : ""} · ${S.success ? `<span class="chip s-works">done</span>` : `<span class="chip s-missing">not done</span>`} · ${S.ticks} ticks · holds ${S.holds ?? 0}, releases ${S.releases ?? 0} · contacts ${S.contacts ?? 0}${S.stopped_to_recover ? ` · <span class="chip s-partial">stopped to recover</span>` : ""}${S.rest ? ` · rested ${S.rest.rest_ticks} ticks first` : ""}</p>` : ""}</div>`;
    if (RP.err && !ep) return head + `<div class="card empty">${esc(RP.err)}</div>`;
    if (!ep) return head + `<div class="loading"><div class="spinner"></div></div>`;
    return `${head}
      <div class="rp-grid section">
        <div class="card"><div class="rp-frames"><figure><img id="rp-img-a" alt="room camera"><figcaption class="tiny muted">Room camera</figcaption></figure><figure><img id="rp-img-w" alt="wrist camera"><figcaption class="tiny muted">Wrist camera</figcaption></figure></div>
          <div class="rp-controls"><button class="btn" data-action="rp-step" data-d="-10">−10</button><button class="btn" data-action="rp-step" data-d="-1">−1</button><button class="btn primary" id="rp-play" data-action="rp-play">${ICON.play}Play</button><button class="btn" data-action="rp-step" data-d="1">+1</button><button class="btn" data-action="rp-step" data-d="10">+10</button>
          <input type="range" id="rp-slider" min="0" max="${ep.ticks.length - 1}" value="${RP.i}" aria-label="Tick"></div>
          ${rpStrip()}</div>
        <div style="display:grid;gap:16px;align-content:start"><div class="card"><div class="card-head"><h3>This moment</h3></div><div id="rp-now">${rpNow()}</div></div>
          <div class="card"><div class="card-head"><h3>Why?</h3></div><div id="rp-chain">${rpChain()}</div></div></div>
      </div>
      <section class="section card"><div class="card-head"><h3>Moments in this episode</h3><span class="faint tiny">${ep.marks.length} · click one to jump there and see why it happened</span></div>
        <div class="rp-marks">${ep.marks.map((m, j) => `<button class="rp-mark k-${esc(m.kind)}" data-action="rp-mark" data-j="${j}"><span class="mono tiny">${m.t}</span> ${esc(m.text)}</button>`).join("")}</div></section>
      ${rpLearning()}${rpCoverage()}`;
  }
  function rpTick() {
    if (!RP.ep || ui.tab !== "replay") return;
    const T = RP.ep.ticks; RP.i = Math.max(0, Math.min(T.length - 1, RP.i));
    const f = rpFrameAt(RP.i);
    if (f) { const a = $("#rp-img-a"), w = $("#rp-img-w"); if (a) a.src = `/api/replay/frame?run=${rq(RP.run)}&ref=${f.agentview}`; if (w) w.src = `/api/replay/frame?run=${rq(RP.run)}&ref=${f.wrist}`; }
    const s = $("#rp-slider"); if (s && +s.value !== RP.i) s.value = RP.i;
    const now = $("#rp-now"); if (now) now.innerHTML = rpNow();
    const m = $("#rp-marker"); if (m) { const t0 = T[0].t, t1 = T[T.length - 1].t; const xx = ((T[RP.i].t - t0) / Math.max(1, t1 - t0)) * 1000; m.setAttribute("x1", xx); m.setAttribute("x2", xx); }
  }
  async function rpWhy(id) {
    if (!id) return; RP.chainFor = id; const box = $("#rp-chain"); if (box) box.innerHTML = `<div class="spinner"></div>`;
    try { RP.chain = await rpJSON(`/api/replay/chain?run=${rq(RP.run)}&k=${RP.k}&id=${rq(id)}`); } catch (e) { RP.chain = [{ contract: "error", from: "", to: "", t: "", text: String(e.message || e) }]; }
    if (box) box.innerHTML = rpChain();
  }

  // ================================================================ rendering
  const VIEWS = {
    overview: { content: vOverview, deps: () => [DATA.plan, DATA.demands, DATA.tests, DATA.notes.slice(0, 3), DATA.runs.slice(0, 6), DATA.control] },
    demands: { toolbar: tDemands, content: vDemands, deps: () => [DATA.plan, DATA.demands] },
    brain: { toolbar: tBrain, content: vBrain, deps: () => [DATA.brain], after: brainHighlight },
    world: { content: vWorld, deps: () => [DATA.world, DATA.brain.modules] },
    tests: { toolbar: tTests, content: vTests, deps: () => [DATA.tests] },
    notes: { toolbar: tNotes, content: vNotes, deps: () => [DATA.notes] },
    runs: { content: vRuns, deps: () => [DATA.runs, DATA.control] },
    replay: { content: vReplay, deps: () => [RP.v], after: rpTick },
  };
  function render(kind = "full") {
    if (!DATA) return;
    const v = VIEWS[ui.tab] || VIEWS.overview;
    const main = $("#main");
    const key = JSON.stringify(v.deps());
    if (kind === "data" && RENDERED[ui.tab] === key) return;
    RENDERED = { [ui.tab]: key };
    const typing = document.activeElement && document.activeElement.closest && document.activeElement.closest("#view-toolbar");
    if (kind === "full" || kind === "full-keep" || !$("#view-content", main)) {
      const y = kind === "full" ? null : window.scrollY;
      main.innerHTML = `<div class="view"><div id="view-toolbar">${v.toolbar ? v.toolbar() : ""}</div><div id="view-content">${v.content()}</div></div>`;
      if (y != null) window.scrollTo(0, y);
    } else {
      main.classList.add("no-anim");
      if (v.toolbar && !typing) $("#view-toolbar").innerHTML = v.toolbar();
      $("#view-content").innerHTML = v.content();
      requestAnimationFrame(() => main.classList.remove("no-anim"));
    }
    v.after && v.after();
    $$("#tabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === ui.tab)));
    renderChrome();
  }
  function renderChrome() {
    const p = DATA.project;
    $("#brand-sub").textContent = p.milestone;
    const steps = allSteps(); const open = steps.filter((s) => s.status !== "done").length;
    const tabCount = { demands: open, tests: DATA.tests.tests.length, notes: DATA.notes.length };
    $$("#tabs button").forEach((b) => { const n = tabCount[b.dataset.tab]; let s = $(".count", b); if (n == null) { s && s.remove(); return; } if (!s) { s = document.createElement("span"); s.className = "count"; b.appendChild(s); } s.textContent = n; });
    const pg = LOCAL && DATA.control && DATA.control.pages;
    const pgText = pg && pg.configured ? ` · public copy: ${pg.on ? "auto-update on" : "auto-update off"}${pg.published ? `, published ${ago(pg.published.utc)}` : ""}` : "";
    $("#footer").innerHTML = `<span>${LOCAL ? "Live from this PC" : "Public snapshot"} · data from ${when(DATA.generated_utc)}${p.commit ? ` · ${esc(p.branch || "")}@${esc(p.commit)}` : ""} · plan updated ${esc(DATA.plan.updated || "")}</span><span>${LOCAL ? `<a href="/legacy">Archived pilot dashboard</a>${esc(pgText)}` : `<a href="legacy/index.html">Archived pilot dashboard</a> · no information about the owner's machine is included`}</span>`;
    setLive();
  }
  function setLive() {
    const el = $("#live"), tx = $("#live-text");
    if (!DATA) { tx.textContent = LAST_ERR ? "Cannot load data" : "Loading…"; el.className = "live stale"; return; }
    const narrow = window.innerWidth < 560;
    if (!LOCAL) {
      const d = new Date(DATA.generated_utc);
      el.className = "live snapshot"; el.title = "Published copy; it refreshes itself every minute";
      tx.textContent = narrow && !isNaN(d) ? `Snapshot ${d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}` : `Snapshot · ${when(DATA.generated_utc)}`;
      return;
    }
    const age = (Date.now() - LAST_OK) / 1000;
    if (LAST_ERR && age > 8) { el.className = "live stale"; tx.textContent = "Offline · retrying"; el.title = LAST_ERR; return; }
    el.className = "live on"; tx.textContent = `Live · ${age < 2 ? "just now" : Math.round(age) + " s ago"}`; el.title = "Refreshes every 3 seconds";
  }

  // ---------------------------------------------------------------- data loading
  async function load(once) {
    try {
      const url = LOCAL ? `/api/snapshot${ETAG ? "?v=" + ETAG : ""}` : `snapshot.json?t=${Date.now()}`;
      const r = await fetch(url, { cache: "no-store" });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json();
      LAST_OK = Date.now(); LAST_ERR = "";
      if (!j.unchanged) { const first = !DATA; DATA = j; ETAG = j.etag || ""; render(first ? "full" : "data"); }
      else setLive();
    } catch (e) {
      LAST_ERR = String(e.message || e);
      if (!DATA) $("#main").innerHTML = `<div class="card empty"><b>The dashboard data could not be loaded.</b><br>${esc(LAST_ERR)}</div>`;
      setLive();
    } finally {
      if (!once) setTimeout(() => load(false), document.hidden ? POLL_MS * 3 : POLL_MS);
    }
  }

  // ---------------------------------------------------------------- commands (local page only)
  function confirmBox(title, text, okLabel) {
    return new Promise((res) => {
      const m = $("#modal"); $("#modal-title").textContent = title; $("#modal-text").textContent = text; $("#modal-ok").textContent = okLabel || "OK";
      m.classList.add("open"); m.setAttribute("aria-hidden", "false"); $("#modal-ok").focus();
      const done = (v) => { m.classList.remove("open"); m.setAttribute("aria-hidden", "true"); m.onclick = null; res(v); };
      m.onclick = (e) => { const a = e.target.closest("[data-action]"); if (!a) { if (e.target === m) done(false); return; } if (a.dataset.action === "modal-ok") done(true); if (a.dataset.action === "modal-cancel") done(false); };
    });
  }
  function toast(text, status) {
    const t = document.createElement("div"); t.className = "toast"; t.style.setProperty("--c", `var(--${status || "accent"})`); t.textContent = text;
    $("#toasts").appendChild(t); setTimeout(() => t.remove(), 7000);
  }
  async function command(action) {
    if (!LOCAL) return;
    const params = {};
    if (action === "start") {
      params.config = $("#start-config") && $("#start-config").value;
      const rn = $("#start-run") && $("#start-run").value.trim(); if (rn) params.run = rn;
      if (!(await confirmBox("Start a new run?", `Config ${params.config.replace("configs/", "")}. Some runs use the GPU.`, "Start"))) return;
    }
    if (action === "stop" && !(await confirmBox("Stop the run?", "The worker saves its state and exits. Stop stays latched until you press Continue.", "Stop"))) return;
    const key = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Math.random()).slice(2);
    try {
      const r = await fetch("/api/commands", { method: "POST", headers: { "Content-Type": "application/json", "X-DevBrain-Token": CFG.token || "" }, body: JSON.stringify({ action, params, idempotency_key: key }) });
      const j = await r.json();
      if (!r.ok) { toast(j.error || `Refused (${r.status})`, "missing"); return; }
      toast(`${action[0].toUpperCase() + action.slice(1)} requested…`, "practice");
      const t0 = Date.now();
      while (Date.now() - t0 < 240000) {
        await new Promise((res) => setTimeout(res, 1000));
        const s = await (await fetch(`/api/commands?id=${encodeURIComponent(j.command_id)}`, { cache: "no-store" })).json();
        if (s.result && s.result !== "requested") { toast(s.message || s.result, s.result === "applied" ? "works" : "missing"); break; }
      }
    } catch (e) { toast(String(e), "missing"); }
    ETAG = ""; load(true);
  }

  // ---------------------------------------------------------------- events
  function setTab(tab, push = true) {
    if (tab && tab.startsWith("replay/") && LOCAL) { RP.want = rpParse(tab); tab = "replay"; push = false; if (RP.runs) rpGo(); }
    if (!VIEWS[tab] || (tab === "replay" && !LOCAL)) tab = "overview";
    if (tab !== "replay") rpStop();
    ui.tab = tab; if (push && location.hash !== "#" + tab) history.replaceState(null, "", "#" + tab);
    render("full"); window.scrollTo({ top: 0 });
  }
  document.addEventListener("click", (e) => {
    const a = e.target.closest("[data-action]"); if (!a) return;
    const act = a.dataset.action;
    if (act === "tab") setTab(a.dataset.tab);
    else if (act === "theme") toggleTheme();
    else if (act === "toggle") { const k = a.dataset.key; ui.open.has(k) ? ui.open.delete(k) : ui.open.add(k); a.closest(".item").classList.toggle("open"); }
    else if (act === "dfilter") { ui.dFilter = a.dataset.v; render("full"); }
    else if (act === "tfilter") { ui.tTrack = a.dataset.v; render("full"); }
    else if (act === "nfilter") { ui.nType = a.dataset.v; render("full"); }
    else if (act === "rfilter") { ui.runsShow = a.dataset.v; render("full"); }
    else if (act === "goto-step") { ui.focusPhase = a.dataset.phase; ui.dFilter = "all"; ui.dSearch = ""; setTab("demands"); const el = $("#phase-" + CSS.escape(ui.focusPhase)); el && el.scrollIntoView({ behavior: "smooth", block: "center" }); setTimeout(() => { ui.focusPhase = null; }, 100); }
    else if (act === "brain-node") { ui.brainSel = ui.brainSel === a.dataset.id ? null : a.dataset.id; ui.brainIface = null; refreshBrain(); }
    else if (act === "brain-iface") { ui.brainIface = ui.brainIface === a.dataset.id ? null : a.dataset.id; if (ui.brainIface) ui.brainSel = null; refreshBrain(); }
    else if (act === "brain-clear") { ui.brainSel = ui.brainIface = null; refreshBrain(); }
    else if (act === "world-node") { ui.worldSel = ui.worldSel === a.dataset.id ? null : a.dataset.id; render("full-keep"); }
    else if (act === "world-clear") { ui.worldSel = null; render("full-keep"); }
    else if (act === "note-more") { const k = a.dataset.key; ui.nOpen.has(k) ? ui.nOpen.delete(k) : ui.nOpen.add(k); render("full-keep"); }
    else if (act === "cmd") command(a.dataset.cmd);
    else if (act === "pages") pagesAction(a.dataset.v);
    else if (act === "close-drawer") closeDrawer();
    else if (act === "rp-play") rpPlay();
    else if (act === "rp-step") { rpStop(); rpButtons(); RP.i += +a.dataset.d; rpTick(); }
    else if (act === "rp-mark") {
      const m = RP.ep && RP.ep.marks[+a.dataset.j]; if (!m) return;
      rpStop(); rpButtons(); RP.i = Math.max(0, RP.ep.ticks.findIndex((t) => t.t >= m.t)); rpTick();
      $$(".rp-mark").forEach((b) => b.classList.toggle("on", b === a)); if (m.id) rpWhy(m.id);
    }
    else if (act === "rp-env") rpEnv(a.dataset.id);
    else if (act === "rp-cov") { (async () => { try { RP.cov = await rpJSON(`/api/replay/coverage?run=${rq(RP.run)}`); } catch (err) { RP.cov = { error: String(err.message || err) }; } RP.covFor = RP.run; rpRefresh(); })(); }
    else if (act === "rp-sleep") { (async () => { RP.sleep = { loading: true }; rpRefresh(); try { RP.sleep = await rpJSON(`/api/replay/sleep?run=${rq(RP.run)}&after=${a.dataset.after}`); } catch (err) { RP.sleep = { error: String(err.message || err) }; } rpRefresh(); })(); }
    else if (act === "rp-why") { const r = RP.ep && RP.ep.ticks[RP.i]; if (r) rpWhy(a.dataset.what === "danger" ? r.danger_event : (r.action_event || r.danger_event)); }
    else if (act === "rp-strip") {
      const box = a.getBoundingClientRect(), T = RP.ep && RP.ep.ticks; if (!T) return;
      const t = T[0].t + ((e.clientX - box.left) / box.width) * (T[T.length - 1].t - T[0].t);
      rpStop(); rpButtons(); RP.i = Math.max(0, T.findIndex((r) => r.t >= t)); rpTick();
    }
  });
  document.addEventListener("change", (e) => {
    if (e.target.id === "rp-run") rpLoadRun(e.target.value);
    else if (e.target.id === "rp-ep") rpLoadEp(+e.target.value);
  });
  document.addEventListener("input", (e) => { if (e.target.id === "rp-slider") { rpStop(); rpButtons(); RP.i = +e.target.value; rpTick(); } });
  document.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches('[role="button"][data-action]')) { e.preventDefault(); e.target.dispatchEvent(new MouseEvent("click", { bubbles: true })); }
    if (e.key === "Escape") { closeDrawer(); if (ui.brainSel || ui.brainIface) { ui.brainSel = ui.brainIface = null; refreshBrain(); } }
  });
  document.addEventListener("input", (e) => {
    const id = e.target.id; if (!["dsearch", "tsearch", "nsearch"].includes(id)) return;
    if (id === "dsearch") ui.dSearch = e.target.value; if (id === "tsearch") ui.tSearch = e.target.value; if (id === "nsearch") ui.nSearch = e.target.value;
    $("#view-content").innerHTML = VIEWS[ui.tab].content(); VIEWS[ui.tab].after && VIEWS[ui.tab].after();
  });
  document.addEventListener("mouseover", (e) => {
    if (ui.tab !== "brain") return; const n = e.target.closest(".map .node[data-node]"); const id = n ? n.dataset.node : null;
    if (id !== ui.brainHover) { ui.brainHover = id; brainHighlight(); }
  });
  function refreshBrain() {
    if (ui.tab !== "brain") return;
    const side = $("#brain-side"); if (side) side.innerHTML = brainSide();
    $$("#iface-pills .pill-btn, .iface").forEach((b) => b.classList.toggle("on", b.dataset.id === ui.brainIface));
    brainHighlight();
    if (window.innerWidth < 1080 && (ui.brainSel || ui.brainIface) && side) side.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function closeDrawer() { const d = $("#drawer"); d.classList.remove("open"); d.setAttribute("aria-hidden", "true"); }
  function toggleTheme() {
    const cur = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = cur; try { localStorage.setItem("devbrain-theme", cur); } catch (e) { /* storage may be blocked */ }
  }
  (function initTheme() {
    let t = null; try { t = localStorage.getItem("devbrain-theme"); } catch (e) { /* ignore */ }
    if (!t) t = window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
    document.documentElement.dataset.theme = t;
  })();
  if (!LOCAL) $$("#tabs [data-local]").forEach((b) => b.parentNode.removeChild(b));  // the replay needs this PC's frames
  window.addEventListener("hashchange", () => { const h = location.hash.slice(1); if (h.startsWith("replay/") && ui.tab === "replay" && RP.runs) { RP.want = rpParse(h); rpGo(); } else setTab(h, false); });
  { const h0 = location.hash.slice(1); if (h0.startsWith("replay/") && LOCAL) { RP.want = rpParse(h0); ui.tab = "replay"; } else ui.tab = VIEWS[h0] ? h0 : "overview"; }
  setInterval(setLive, 1000);
  load(false);
})();
