'use strict';
(function () {
  const COUNTRIES = [["BN","Brunei Darussalam"],["KH","Cambodia"],["ID","Indonesia"],["LA","Lao PDR"],["MY","Malaysia"],["MM","Myanmar"],["PH","Philippines"],["SG","Singapore"],["TH","Thailand"],["TL","Timor-Leste"],["VN","Viet Nam"]];
  const CN = Object.fromEntries(COUNTRIES);
  const STAGES = ["Interest","Provisional","Definitive"];
  const STAGE_HELP = {
    Interest: "Countries indicate which skills they may enter. Names are optional.",
    Provisional: "Countries confirm likely entries once host venues, dates and requirements are shared.",
    Definitive: "Final entries with competitor and expert names, confirmed by the deadline.",
  };
  const DECISIONS = ["Pending","Accepted","Reserve","Withdrawn"];
  const DEFAULT_ROLES = [
    { id: "od", name: "Official Delegate", max: 1 },
    { id: "td", name: "Technical Delegate", max: 1 },
    { id: "tda", name: "Technical Delegate Assistant", max: 2 },
    { id: "tl", name: "Team Leader", max: 10 },
  ];
  const SKILL_STATUS = ["Proposed","Official","TBD","Demo Skill","Withdrawn"];
  const STATUS_HELP = {
    Proposed: "From the first meeting until the host has accepted enough participants.",
    Official: "Meets the minimum participation rule (set by the Central Secretariat), as adopted by the members.",
    TBD: "Did not reach the minimum participation rule. To be decided: more entries, Demo Skill or Withdrawn.",
    "Demo Skill": "Not enough accepted participants, but the skill continues as a demonstration only.",
    Withdrawn: "The skill will not run.",
  };
  const DOC_KINDS = {
    skill: ["Technical description","Infrastructure list","Test project","Marking scheme","Workshop layout","Health and safety plan","Other"],
    host: ["Host information pack","Travel and accommodation","Invitation letter template","CIS guide","Other"],
    entry: ["Registration form","Consent form","Other"],
  };
  const DEFAULT_SECTORS = ["Construction and Building Technology","Creative Arts and Fashion","Information and Communication Technology","Manufacturing and Engineering Technology","Social and Personal Services","Transportation and Logistics"];
  // usual WorldSkills sector of common skills, offered as a suggestion for skills without one
  const SUGGESTED_SECTOR = {
    "Electrical Installations": 0, "Plumbing and Heating": 0, "Refrigeration and Air Conditioning": 0, "Bricklaying": 0, "Carpentry": 0, "Joinery": 0, "Painting and Decorating": 0, "Wall and Floor Tiling": 0, "Landscape Gardening": 0, "Cabinetmaking": 0, "Plastering and Drywall Systems": 0, "Concrete Construction Work": 0, "Architectural Stonemasonry": 0, "Digital Construction": 0,
    "3D Digital Game Art": 1, "Graphic Design Technology": 1, "Fashion Technology": 1, "Floristry": 1, "Jewellery": 1, "Visual Merchandising": 1, "Visual Merchandising and Window Dressing": 1,
    "Cloud Computing": 2, "IT Network Systems Administration": 2, "Software Applications Development": 2, "Web Technology": 2, "Cyber Security": 2, "Information Network Cabling": 2, "IT Software Solutions for Business": 2, "Software Testing": 2, "ICT Mobile Applications Development": 2,
    "Industry 4.0": 3, "Mechanical Engineering CAD": 3, "Mechatronics": 3, "Mobile Robotics": 3, "Welding": 3, "CNC Milling": 3, "CNC Turning": 3, "Electronics": 3, "Industrial Control": 3, "Additive Manufacturing": 3, "Water Technology": 3, "Plastic Die Engineering": 3, "Prototype Modelling": 3, "Construction Metal Work": 3, "Industrial Mechanic Millwright": 3, "Robot Systems Integration": 3, "Renewable Energy": 3,
    "Cooking": 4, "Hotel Reception": 4, "Restaurant Service": 4, "Bakery": 4, "Beauty Therapy": 4, "Hairdressing": 4, "Health and Social Care": 4, "Pâtisserie and Confectionery": 4, "Patisserie and Confectionery": 4, "Retail": 4,
    "Automobile Technology": 5, "Autobody Repair": 5, "Car Painting": 5, "Freight Forwarding": 5, "Heavy Vehicle Technology": 5, "Aircraft Maintenance": 5,
  };
  const ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp,.csv,.txt,.md,.json";
  const TYPE_BY_EXT = { pdf:"application/pdf", png:"image/png", jpg:"image/jpeg", jpeg:"image/jpeg", webp:"image/webp", csv:"text/csv", txt:"text/plain", md:"text/markdown", json:"application/json" };

  const S = {
    ready: false, me: null, today: "", signupAllowed: true,
    settings: { hostCountries: [], windowStart: "2027-08-02", windowEnd: "2027-09-30", registration: { Interest: { open: "", close: "" }, Provisional: { open: "", close: "" }, Definitive: { open: "", close: "" } }, roles: DEFAULT_ROLES, delegationReg: { open: "", close: "" } },
    skills: [], entries: [], stats: {}, totals: { entries: 0, countries: 0 }, delegates: [], hosts: {}, users: [], people: {}, log: [], meetings: [],
    actingAs: "", view: "skills", authView: "login", newPw: null, pwPrompted: false, deferred: false,
    filter: { host: "all", status: "active", q: "" }, openSkill: null, pendingDel: null,
    sub: { central: "overview", host: "skills" }, moreStats: false, conn: "connecting", synced: 0, dirty: null, big: false, narrow: false,
  };
  Object.defineProperty(S, "isCentral", { get() { return !!(S.me && S.me.status === "active" && S.me.role === "central"); } });
  Object.defineProperty(S, "uid", { get() { return (S.me && S.me.id) || null; } });
  try { S.actingAs = localStorage.getItem("ws27-acting") || ""; S.big = localStorage.getItem("ws27-big") === "1"; } catch (e) {}

  /* ---------- helpers ---------- */
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
  const MON = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  const fmtDate = (s) => { if (!s) return ""; const [y, m, d] = s.split("-").map(Number); return d && m ? `${d} ${MON[m - 1]} ${y}` : esc(s); };
  const dayDiff = (a, b) => Math.round((Date.UTC(...b.split("-").map((v, i) => i === 1 ? v - 1 : +v)) - Date.UTC(...a.split("-").map((v, i) => i === 1 ? v - 1 : +v))) / 86400000);
  const fmtWhen = (t) => { const d = new Date(t); return `${d.getDate()} ${MON[d.getMonth()]} ${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}`; };
  const countryName = (c) => (c === "CENTRAL" ? "Central Secretariat" : CN[c] || c || "—");
  const nameOf = (id) => (id && id === S.uid ? "You" : (id && S.people[id]) || "Someone");
  const asLabel = (a) => { a = String(a || ""); if (a.startsWith("CENTRAL")) { const c = a.split(":")[1]; return c ? `Central for ${countryName(c)}` : "Central Secretariat"; } return countryName(a); };
  function toast(msg, o = {}) {
    const t = $("#toast"); clearTimeout(toast.t);
    t.innerHTML = `<span>${esc(msg)}</span>${o.undo ? `<button type="button" class="tbtn" data-toast="undo">Undo</button>` : ""}<button type="button" class="tx" data-toast="x" aria-label="Dismiss">${icon("x")}</button>`;
    t.hidden = false;
    t.onclick = (e) => { const b = e.target.closest("[data-toast]"); if (!b) return; t.hidden = true; clearTimeout(toast.t); if (b.dataset.toast === "undo" && o.undo) o.undo(); };
    toast.t = setTimeout(() => { t.hidden = true; }, o.undo ? 8000 : Math.max(4000, Math.min(9000, String(msg).length * 70)));
  }

  const member = () => (S.me && S.me.status === "active" && S.me.role === "country" && S.me.country ? { country: S.me.country } : null);
  const myCountry = () => (S.isCentral ? S.actingAs : (member() && member().country) || "");
  const sectors = () => (Array.isArray(S.settings.sectors) && S.settings.sectors.length ? S.settings.sectors : DEFAULT_SECTORS);
  // general rule for an Official Skill (Central settings): minimum competitors from minimum countries
  const ruleNow = () => ({ competitors: 5, countries: 3, teamAs: "members", ...(S.settings.minParticipation || {}) });
  const ruleText = (r) => `at least ${r.competitors} competitor${r.competitors === 1 ? "" : "s"} from at least ${r.countries} countr${r.countries === 1 ? "y" : "ies"}${r.teamAs === "team" ? " (a team counts as one)" : ""}`;
  const ruleCount = (sk, entries, r) => (sk.type === "Team" && r.teamAs !== "team" ? entries * (Number(sk.teamSize) || 1) : entries);
  function ruleCheck(counted, countries, r) {
    const needC = Math.max(0, r.competitors - counted), needN = Math.max(0, r.countries - countries), ok = !needC && !needN;
    const short = [needC ? `${needC} more competitor${needC === 1 ? "" : "s"}` : "", needN ? `${needN} more countr${needN === 1 ? "y" : "ies"}` : ""].filter(Boolean).join(" and ");
    return { ok, cls: ok ? "Official" : "TBD", short, title: `${counted} competitor${counted === 1 ? "" : "s"} from ${countries} countr${countries === 1 ? "y" : "ies"}; the rule is ${ruleText(r)}${ok ? "" : `. Needs ${short}.`}` };
  }
  const rulePill = (c) => `<span class="pill ${c.ok ? "good" : "warn"}" title="${esc(c.title)}">${c.ok ? "Official Skill" : "TBD"}</span>`;
  const suggestedSector = (sk) => { const i = SUGGESTED_SECTOR[(sk.name || "").trim()]; return i === undefined ? "" : sectors()[i] || ""; };
  const isHost = (c) => (S.settings.hostCountries || []).includes(c);
  const skillById = (id) => S.skills.find((s) => s.id === id);
  const canEditSkill = (sk) => S.isCentral || (member() && member().country === sk.host && isHost(sk.host));
  // Withdrawn by the host, or the country is no longer a host: the skill can be deleted.
  // withdrawn or former-host skills (Central also removes their entries), or any skill nobody has entered and no meeting has used
  const canDeleteSkill = (sk) => (sk.status === "Withdrawn" || !isHost(sk.host) || (!sk.entered && !sk.inMeeting)) && (S.isCentral || !!(member() && member().country === sk.host));
  const delSkillBlock = (sk) => sk.status === "Withdrawn" || !isHost(sk.host) ? (S.isCentral || !sk.entered ? "" : "Countries have entries in this skill. Ask the Central Secretariat to delete it.")
    : sk.entered ? "Countries have entries in this skill. Set it to Withdrawn first." : sk.inMeeting ? `This skill has records in the meeting “${sk.inMeeting}”. Set it to Withdrawn first.` : "";
  const formerHostPill = (sk) => (isHost(sk.host) ? "" : ` <span class="pill bad" title="${esc(countryName(sk.host))} is no longer a host country">Not a host</span>`);
  const canEditEntry = (e) => S.isCentral || (member() && member().country === e.country);
  const canSeeEntry = (e) => { if (S.isCentral) return true; const m = member(); if (!m) return false; const sk = skillById(e.skillId); return e.country === m.country || (sk && sk.host === m.country); };
  const canDecide = (e) => { if (S.isCentral) return true; const m = member(); const sk = skillById(e.skillId); return !!(m && sk && m.country === sk.host && isHost(sk.host)); };
  const todayStr = () => { if (S.today) return S.today; const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const reg = () => S.settings.registration || {};
  function currentStage() { const t = todayStr(), r = reg(); return STAGES.find((st) => r[st] && r[st].open && r[st].close && t >= r[st].open && t <= r[st].close) || null; }
  function nextStage() { const t = todayStr(), r = reg(); return STAGES.find((st) => r[st] && r[st].open && r[st].open > t) || null; }
  const decisionOf = (e) => e.decision || "Pending";
  const isActive = (e) => !["Withdrawn", "Reserve"].includes(decisionOf(e));
  const canAddEntries = () => !!myCountry() && !!currentStage() && (S.isCentral || !!member());
  const roles = () => (Array.isArray(S.settings.roles) && S.settings.roles.length ? S.settings.roles : DEFAULT_ROLES);
  const roleName = (id) => (roles().find((r) => r.id === id) || {}).name || "Removed role";
  function delegOpen() { const r = S.settings.delegationReg || {}, t = todayStr(); return !!(r.open && r.close && t >= r.open && t <= r.close); }
  function delegBanner() {
    const r = S.settings.delegationReg || {};
    if (delegOpen()) return `<div class="note"><b>Delegation registration is open</b> until ${fmtDate(r.close)}.</div>`;
    const t = todayStr();
    return `<div class="note warn"><b>Delegation registration is closed.</b> ${r.open && r.open > t ? `It opens on ${fmtDate(r.open)}.` : "The Central Secretariat sets when it opens."}</div>`;
  }
  const canSeeDelegate = (d) => S.isCentral || (member() && member().country === d.country);
  const canManageDelegation = (c) => !!c && (S.isCentral || (member() && member().country === c));
  function regBanner() {
    const cur = currentStage(), nx = nextStage(), r = reg();
    if (cur) return `<div class="note"><b>Registration open: ${esc(cur)} stage</b> until ${fmtDate(r[cur].close)}. <span class="muted">${esc(STAGE_HELP[cur])}</span></div>`;
    return `<div class="note warn"><b>Registration is closed.</b> ${nx ? `The ${esc(nx)} stage opens on ${fmtDate(r[nx].open)}.` : "No further stage is scheduled."} <span class="muted">The Central Secretariat sets the registration periods.</span></div>`;
  }

  function demand(sk) {
    const st = S.stats[sk.id] || { n: 0, countries: 0, accepted: 0 };
    const n = st.n, countries = st.countries, accepted = st.accepted;
    const min = Number(sk.min) || 0, max = Number(sk.max) || 0;
    let label = "No limits set", cls = "", rule = "Host to set minimum and maximum";
    if (min || max) {
      if (min && n < min) { label = "Below minimum"; cls = "warn"; rule = "Each country may enter up to 2"; }
      else if (max && n > max && countries > max) { label = "Over capacity"; cls = "bad"; rule = "OCM-chosen method; rest to reserve list"; }
      else if (max && n > max) { label = "Above maximum"; cls = "bad"; rule = "Host checks extra workstations; else 1 per country"; }
      else { label = "Within range"; cls = "good"; rule = "Accept all eligible entries"; }
    }
    let hint = "";
    if (sk.status === "Proposed" && min && accepted >= min) hint = "Ready to make Official";
    else if (sk.status === "Proposed" && min && reg().Definitive && reg().Definitive.close && todayStr() > reg().Definitive.close && accepted < min) hint = "Below accepted minimum: decide Demo Skill or Withdrawn";
    return { n, accepted, countries, min, max, left: max ? max - n : null, label, cls, rule, hint };
  }
  const statusPill = (s) => `<span class="pill ${s === "Official" ? "good" : s === "Demo Skill" || s === "TBD" ? "warn" : s === "Withdrawn" ? "bad" : ""}" title="${esc(STATUS_HELP[s || "Proposed"] || "")}">${esc(s || "Proposed")}</span>`;
  const stagePill = (s) => `<span class="pill ${s === "Definitive" ? "good" : s === "Provisional" ? "info" : ""}">${esc(s || "Interest")}</span>`;
  const decisionPill = (s) => `<span class="pill ${s === "Accepted" ? "good" : s === "Reserve" ? "warn" : s === "Withdrawn" ? "bad" : ""}">${esc(s)}</span>`;
  function meter(d) {
    if (!d.max) return `<span class="muted">—</span>`;
    const top = Math.max(d.max, d.n, 1);
    const w = Math.min(100, (d.n / top) * 100);
    const minAt = d.min ? (d.min / top) * 100 : null;
    return `<div class="meter" role="img" aria-label="${d.n} of ${d.max} places"><i class="${d.n > d.max ? "over" : ""}" style="width:${w}%"></i>${minAt !== null ? `<u style="left:calc(${minAt}% - 1px)" title="Minimum ${d.min}"></u>` : ""}</div>`;
  }
  function docList(docs, scope, targetId, editable) {
    if (!docs || !docs.length) return `<div class="empty">No documents yet.${editable ? " Upload PDFs, images, CSV or text files." : ""}</div>`;
    return `<ul class="doclist">${docs.map((d) => {
      const key = `${scope}|${targetId}|${d.id}`;
      return `<li><span><a href="/api/files/${esc(d.id)}" target="_blank" rel="noopener">${esc(d.name)}</a> <span class="muted">· ${esc(d.kind)} · ${fmtWhen(d.at)} · ${esc(nameOf(d.by))}</span></span>
      ${editable ? (S.pendingDel === key
        ? `<span><button class="btn small danger" data-act="doc-del-confirm" data-key="${esc(key)}">Confirm remove</button> <button class="btn small" data-act="doc-del-cancel">Keep</button></span>`
        : `<button class="btn small" data-act="doc-del" data-key="${esc(key)}">Remove</button>`) : ""}</li>`;
    }).join("")}</ul>`;
  }

  /* ---------- server ---------- */
  function report(msg) {
    const p = (!$("#modal").hidden && $("#modal #form-err")) || $("#main #form-err");
    if (p) { p.textContent = msg; p.hidden = false; } else toast(msg);
  }
  async function api(method, url, body, okMsg, opts = {}) {
    let res, data = {};
    try {
      res = await fetch(url, {
        method, credentials: "same-origin",
        headers: { "Content-Type": opts.raw ? opts.type : "application/json", "X-Requested-With": "fetch" },
        body: opts.raw ? body : body === undefined ? undefined : JSON.stringify(body),
      });
      data = await res.json().catch(() => ({}));
    } catch (e) { report("Couldn't reach the server. Check your connection and try again."); return null; }
    if (res.status === 401 && !opts.auth) { S.me = null; stopLive(); closeModal(); render(); toast("Your session ended. Please sign in again."); return null; }
    if (!res.ok) { report(data.error || "Couldn't save. Try again."); return null; }
    if (okMsg) toast(okMsg);
    if (!opts.noRefresh) await refresh();
    return data;
  }
  async function refresh() {
    try {
      const r = await fetch("/api/state", { credentials: "same-origin" });
      if (r.status === 401) { S.me = null; S.ready = true; stopLive(); render(); return; }
      const d = await r.json();
      Object.assign(S, {
        me: d.me, today: d.today, signupAllowed: d.signupAllowed !== false, settings: { ...S.settings, ...d.settings },
        skills: d.skills || [], hosts: d.hosts || {}, stats: d.stats || {}, totals: d.totals || { entries: 0, countries: 0 },
        entries: d.entries || [], delegates: d.delegates || [], people: d.people || {}, users: d.users || [], log: d.log || [], meetings: d.meetings || [],
      });
      S.ready = true; S.synced = Date.now(); syncLogo(); mAlert(); mPruneDrafts();
      S.liveRender = true; try { render(true); } finally { S.liveRender = false; }
      if (S.isCentral && S.view === "meetings" && M.tab === "country") mLoadPreview();
      if (S.me && S.me.mustChange && !S.pwPrompted && $("#modal").hidden) { S.pwPrompted = true; passwordForm(true); }
    } catch (e) { S.ready = true; render(true); }
  }
  let es = null, rt = null;
  function startLive() {
    if (es || !S.me) return;
    es = new EventSource("/api/events");
    es.addEventListener("change", () => { clearTimeout(rt); rt = setTimeout(scheduleRefresh, 250); });
    es.onopen = () => { const was = S.conn; S.conn = "live"; updateNet(); if (was === "down") refresh(); };
    es.onerror = () => { S.conn = "down"; updateNet(); if (es && es.readyState === 2) { stopLive(); setTimeout(() => { if (S.me) startLive(); }, 3000); } };
  }
  function stopLive() { if (es) { es.close(); es = null; } }
  function busyTyping() { const a = document.activeElement; return !!(a && a.matches("input, select, textarea") && (a.closest("#main form") || a.closest("#modal"))); }
  function scheduleRefresh() { if (busyTyping() || !$("#modal").hidden || S.dirty || !$("#dialog").hidden) { S.deferred = true; return; } S.deferred = false; refresh(); }
  function resolveNames() {}
  const flagOf = (c) => ((S.settings && S.settings.flags) || {})[c];
  const flagSrc = (c) => { const f = flagOf(c); return f ? `/api/flags/${c}?v=${encodeURIComponent(f.id)}` : ""; };
  const flagImg = (c, cls = "") => (flagOf(c) ? `<img class="flag ${cls}" src="${flagSrc(c)}" alt="Flag of ${esc(countryName(c))}">` : `<span class="cc ${cls === "lg" ? "lg" : ""}">${esc(c)}</span>`);
  const logoSrc = () => { const b = (S.settings && S.settings.branding) || {}; return `/api/branding/logo${b.logoId ? `?v=${encodeURIComponent(b.logoId)}` : S.logoBust ? `?v=${S.logoBust}` : ""}`; };
  function syncLogo() { const img = $("#brand-logo"); const src = logoSrc(); if (img && img.getAttribute("src") !== src) img.setAttribute("src", src); }


  /* ---------- UI kit: icons, dialogs, menus, toasts, hints ---------- */
  // one simple stroke icon set, the same on every device (replaces emoji)
  const ICON_PATHS = {
    home: '<path d="M3.5 10.5 12 3.5l8.5 7V20a1 1 0 0 1-1 1H15v-6H9v6H4.5a1 1 0 0 1-1-1z"/>',
    skills: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
    entries: '<path d="M9 3.5h6v3H9z"/><path d="M7 5H5v16h14V5h-2"/><path d="M8.5 11.5h7M8.5 15.5h5"/>',
    delegation: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.2A6.5 6.5 0 0 1 21.5 20"/>',
    host: '<path d="M4 21V6l8-3 8 3v15"/><path d="M9.5 21v-5h5v5M8 8.5h.01M12 8.5h.01M16 8.5h.01M8 12.5h.01M12 12.5h.01M16 12.5h.01"/>',
    meetings: '<path d="M4 5h16v11H10l-5 4v-4H4z"/><path d="M8 9.5h8M8 12.5h5"/>',
    central: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M4.6 4.6l2.1 2.1M17.3 17.3l2.1 2.1M2.5 12h3M18.5 12h3M4.6 19.4l2.1-2.1M17.3 6.7l2.1-2.1"/>',
    more: '<circle cx="5" cy="12" r="1.7" class="f"/><circle cx="12" cy="12" r="1.7" class="f"/><circle cx="19" cy="12" r="1.7" class="f"/>',
    up: '<path d="M12 19V5M6 11l6-6 6 6"/>', down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
    undo: '<path d="M4 4v6h6"/><path d="M4.5 15a8 8 0 1 0 1.9-8.3L4 10"/>',
    trash: '<path d="M4 7h16M9.5 7V4h5v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
    dice: '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><circle cx="8.5" cy="8.5" r="1.3" class="f"/><circle cx="12" cy="12" r="1.3" class="f"/><circle cx="15.5" cy="15.5" r="1.3" class="f"/>',
    download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>', external: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>',
    play: '<path d="M7 4.5v15l12-7.5z" class="f"/>', stop: '<rect x="6" y="6" width="12" height="12" rx="1.5" class="f"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', check: '<path d="M5 12.5l4.5 4.5L19 7"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.4c-.7.3-1 .8-1 1.5v.4M12 17h.01"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3"/>', logout: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>',
    text: '<path d="M4 7V5h10v2M9 5v14M7 19h4M14 12v-1h7v1M17.5 11v8M16 19h3"/>', screen: '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M12 16v4M8 20h8"/>',
    keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7.5 14h9"/>',
    print: '<path d="M7 9V3.5h10V9M7 17H4.5V9h15v8H17"/><path d="M7 14h10v6.5H7z"/>', flag: '<path d="M5 21V4M5 4h12l-2 4 2 4H5"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>', arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  };
  const icon = (n, cls = "") => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICON_PATHS[n] || ""}</svg>`;
  // an icon-only button always carries a visible tooltip and an accessible name
  const iconBtn = (n, label, attrs) => `<button type="button" class="icon-btn" title="${esc(label)}" aria-label="${esc(label)}" ${attrs}>${icon(n)}</button>`;

  // relative time for "last sign-in" and similar
  function fmtAgo(t) {
    if (!t) return "";
    const s = Math.round((Date.now() - t) / 1000);
    if (s < 60) return "just now";
    if (s < 3600) return `${Math.floor(s / 60)} min ago`;
    if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
    if (s < 86400 * 7) { const d = Math.floor(s / 86400); return `${d} day${d === 1 ? "" : "s"} ago`; }
    return fmtWhen(t);
  }
  const DAYS = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
  const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
  // "Thursday 8 January 2027": shown under every date field, so a swapped day and month is visible
  function dateWords(s) { if (!/^\d{4}-\d{2}-\d{2}$/.test(s || "")) return ""; const [y, m, d] = s.split("-").map(Number); const dt = new Date(Date.UTC(y, m - 1, d)); return `${DAYS[dt.getUTCDay()]} ${d} ${MONTHS[m - 1]} ${y}`; }
  function syncDateWords(root) {
    (root || document).querySelectorAll('input[type="date"]').forEach((el) => {
      let w = el.nextElementSibling;
      if (!w || !w.classList.contains("dw")) { w = document.createElement("small"); w.className = "dw"; w.setAttribute("aria-live", "polite"); el.after(w); }
      w.textContent = el.value ? dateWords(el.value) : "No date set";
    });
  }

  // terms explained where they appear: a small "?" that opens a one-line explanation
  const TERMS = {
    c13: ["C1–C3", "The competition days: C1 is the first day and C3 the last."],
    minmax: ["Min–Max", "The fewest and the most entries the host accepts in this skill."],
    places: ["Places left", "How many more entries fit before the host's maximum is reached."],
    against: ["Against min/max", "How the active entries compare with the host's minimum and maximum. Below minimum: more entries are needed. Above maximum: not every entry fits."],
    status: ["Status", "Proposed: being prepared. Official Skill: meets the minimum participation rule. TBD: to be decided (more entries, Demo Skill or Withdrawn). Demo Skill: runs as a demonstration only. Withdrawn: will not run."],
    stage: ["Stage", "How firm an entry is: Interest (may enter), then Provisional (likely to enter), then Definitive (final, with names)."],
    decision: ["Decision", "The host or the Central Secretariat records each entry: Pending, Accepted, Reserve (waiting list) or Withdrawn."],
    rule: ["General rule", "The minimum participation for an Official Skill, set by the Central Secretariat. Skills below it are TBD."],
    quorum: ["Quorum", "The number of member countries that must be present for decisions."],
  };
  const tip = (k) => { const t = TERMS[k]; return t ? `<details class="pop tip"><summary aria-label="What does ${esc(t[0])} mean?" title="What does this mean?">?</summary><div class="popbox" role="note"><b>${esc(t[0])}</b>${esc(t[1])}</div></details>` : ""; };
  // a "⋯" style menu; items are [label, attrs, {danger, icon}] or "" (skipped)
  function menu(label, items, o = {}) {
    const list = items.filter(Boolean);
    if (!list.length) return "";
    return `<details class="pop menu ${o.cls || ""}"><summary class="${o.btnCls || "icon-btn"}" aria-label="${esc(label)}" title="${esc(label)}">${o.face || icon("more")}</summary>
      <div class="popbox" role="menu">${list.map(([l, attrs, x = {}]) => x.head ? `<div class="mhead">${l}</div>` : x.raw ? l : `<${x.href ? "a" : "button type=\"button\""} role="menuitem" class="mi ${x.danger ? "danger" : ""}" ${x.href ? `href="${esc(x.href)}"` : ""} ${attrs || ""}>${x.icon ? icon(x.icon) : ""}<span>${l}</span></${x.href ? "a" : "button"}>`).join("")}</div></details>`;
  }
  function placePop(d) {
    const box = d.querySelector(".popbox"); if (!box) return;
    const r = d.querySelector("summary").getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = window.innerHeight;
    box.style.position = "fixed"; box.style.visibility = "hidden"; box.style.left = "0px"; box.style.top = "0px";
    const w = box.offsetWidth, h = box.offsetHeight;
    let left = d.classList.contains("tip") ? r.left + r.width / 2 - w / 2 : r.right - w;
    left = Math.max(8, Math.min(left, vw - w - 8));
    let top = r.bottom + 6; if (top + h > vh - 8 && r.top - h - 6 > 8) top = r.top - h - 6;
    box.style.left = `${left}px`; box.style.top = `${Math.max(8, top)}px`; box.style.visibility = "";
  }
  const closePops = (except) => document.querySelectorAll("details.pop[open]").forEach((d) => { if (d !== except && !d.contains(except)) d.open = false; });

  // the optional clean slate offered by the reset dialogs
  const cleanCheck = (reg) => `<b>Also start the registry from zero</b>: put every Official and TBD skill back to <b>Proposed</b>, remove the officials recorded on skills, and <b>delete every entry of every country</b> (no country is taking part any more). Now: ${esc(reg)}. Demo and Withdrawn skills keep their status.`;
  // the app's own dialog, in place of the browser's confirm() and prompt()
  function ask(o) {
    return new Promise((resolve) => {
      const d = $("#dialog"), prev = document.activeElement;
      d.innerHTML = `<div class="dlg" role="alertdialog" aria-modal="true" aria-labelledby="dlg-t" aria-describedby="dlg-b">
        <h2 id="dlg-t">${esc(o.title)}</h2><div id="dlg-b" class="dlg-b">${o.html || `<p>${esc(o.body || "")}</p>`}</div>
        ${o.check ? `<label class="dlg-ck"><input type="checkbox" id="dlg-ck"><span>${o.check}</span></label>` : ""}
        ${o.input ? `<label class="fl">${esc(o.input.label)}<textarea id="dlg-in" maxlength="300" rows="3" placeholder="${esc(o.input.placeholder || "")}"></textarea></label><small class="ferr" id="dlg-err" hidden></small>` : ""}
        <div class="factions">${o.cancel === false ? "" : `<button type="button" class="btn" data-dlg="0">${esc(o.cancel || "Cancel")}</button>`}<button type="button" class="btn ${o.danger ? "dangerfill" : "primary"}" data-dlg="1">${esc(o.ok || "OK")}</button></div></div>`;
      d.hidden = false;
      const done = (v) => { const ck = $("#dlg-ck"); ask.checked = !!(ck && ck.checked); d.hidden = true; d.innerHTML = ""; d.onclick = null; document.removeEventListener("keydown", key, true); if (prev && prev.focus && document.contains(prev)) prev.focus(); resolve(v); };
      const ok = () => { if (!o.input) return done(true); const v = $("#dlg-in").value.trim(); if (!v || (o.input.match !== undefined && v !== o.input.match)) { const e = $("#dlg-err"); e.textContent = !v ? o.input.required || "This is required." : o.input.mismatch || "That does not match."; e.hidden = false; $("#dlg-in").setAttribute("aria-invalid", "true"); $("#dlg-in").focus(); return; } done(v); };
      const key = (e) => {
        if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); done(false); }
        else if (e.key === "Enter" && !e.shiftKey && (!o.input || e.target.id === "dlg-in")) { e.preventDefault(); e.stopImmediatePropagation(); ok(); }
        else if (e.key === "Tab") { const f = [...d.querySelectorAll("button, textarea, input")]; const i = f.indexOf(document.activeElement); if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); } }
        else e.stopImmediatePropagation();
      };
      d.onclick = (e) => { if (e.target === d) return done(false); const b = e.target.closest("[data-dlg]"); if (!b) return; if (b.dataset.dlg === "0") done(false); else ok(); };
      document.addEventListener("keydown", key, true);
      setTimeout(() => { const f = o.input ? $("#dlg-in") : d.querySelector(o.danger ? '[data-dlg="0"]' : '[data-dlg="1"]'); if (f) f.focus(); }, 0);
    });
  }

  // screen-reader announcements for live changes
  function announce(msg) { const a = $("#announce"); if (!a) return; a.textContent = ""; setTimeout(() => { a.textContent = msg; }, 60); }

  // inline field errors: next to the field, focused and scrolled into view
  function clearFieldErrs(form) { form.querySelectorAll(".ferr.field").forEach((e) => e.remove()); form.querySelectorAll('[aria-invalid="true"]').forEach((e) => e.removeAttribute("aria-invalid")); }
  function fieldErr(form, name, msg) {
    clearFieldErrs(form);
    const el = form.querySelector(`[name="${name}"]`);
    if (el) {
      const id = `fe-${name}`, e = document.createElement("small");
      e.className = "ferr field"; e.id = id; e.textContent = msg;
      (el.closest("label") || el).after(e);
      el.setAttribute("aria-invalid", "true"); el.setAttribute("aria-describedby", id);
      el.scrollIntoView({ block: "center", behavior: "smooth" }); el.focus({ preventScroll: true });
    }
    const p = form.querySelector("#form-err"); if (p) { p.textContent = msg; p.hidden = false; } else if (!el) toast(msg);
    return null;
  }

  // a short first sentence, the rest behind "How this works"
  const intro = (first, more) => `<p class="muted">${first}</p>${more ? `<details class="how"><summary>How this works</summary><div>${more}</div></details>` : ""}`;
  // an empty state that says what to do
  const emptyHint = (msg, hint) => `<div class="empty"><b>${msg}</b>${hint ? `<span>${hint}</span>` : ""}</div>`;
  // stat cards: on phones a two-column grid with at most four, the rest behind "More figures"
  function statCards(list) {
    const items = list.filter(Boolean);
    return `<div class="stats ${S.moreStats ? "all" : ""}">${items.map((x, i) => `<div class="stat ${i >= 4 ? "extra" : ""}"><b class="num">${x[0]}</b><span>${x[1]}</span></div>`).join("")}
      ${items.length > 4 ? `<button type="button" class="btn small morefig" data-act="more-stats" aria-expanded="${!!S.moreStats}">${S.moreStats ? "Fewer figures" : `More figures (${items.length - 4})`}</button>` : ""}</div>`;
  }
  // tables: label each cell with its column (phones show rows as cards); fade the edge of tables that scroll sideways
  function labelTables(root) {
    (root || document).querySelectorAll("table.rt").forEach((t) => {
      const heads = [...t.querySelectorAll("thead th")].map((th) => { const c = th.cloneNode(true); c.querySelectorAll(".pop").forEach((x) => x.remove()); return c.textContent.trim(); });
      t.querySelectorAll("tbody tr").forEach((tr) => { [...tr.children].forEach((td, i) => { if (td.colSpan > 1) return; const l = heads[i] || ""; if (l && !td.dataset.l) td.dataset.l = l; if (!l || i === 0) td.classList.add("full"); }); });
    });
    (root || document).querySelectorAll(".tablebox").forEach(fadeState);
  }
  function fadeState(box) { box.classList.toggle("more-r", box.scrollWidth - box.clientWidth - box.scrollLeft > 4); }

  // the stage timeline: Interest → Provisional → Definitive with dates and days left
  function stageStrip() {
    const t = todayStr(), r = reg(), cur = currentStage();
    const items = STAGES.map((st) => { const p = r[st] || {};
      const state = !p.open ? "" : st === cur ? "now" : p.close && p.close < t ? "done" : "";
      const left = st === cur ? dayDiff(t, p.close) : null, until = !state && p.open && p.open > t ? dayDiff(t, p.open) : null;
      return `<li class="${state}" ${state === "now" ? 'aria-current="step"' : ""}>${esc(st)}<small>${p.open ? `${fmtDate(p.open)} – ${fmtDate(p.close)}` : "Dates not set"}</small>
        ${left !== null ? `<small class="left">${left === 0 ? "Last day today" : `${left} day${left === 1 ? "" : "s"} left`}</small>` : until !== null ? `<small>Opens in ${until} day${until === 1 ? "" : "s"}</small>` : state === "done" ? "<small>Closed</small>" : ""}</li>`; }).join("");
    return `<div class="panel stagebox"><div class="panel-head"><h2>Registration stages ${tip("stage")}</h2>${cur ? `<span class="pill info">${esc(cur)} stage open</span>` : `<span class="pill warn">Registration closed</span>`}</div>
      <ol class="steps three" aria-label="Registration stages">${items}</ol>${cur ? `<div class="muted" style="font-size:14px">${esc(STAGE_HELP[cur])}</div>` : ""}</div>`;
  }

  // what this user still has to do, most urgent first
  function homeTodo() {
    const out = [], c = myCountry(), live = liveMeeting(), cur = currentStage(), nx = nextStage();
    const add = (tone, ic, title, text, href, btn) => out.push({ tone, ic, title, text, href, btn });
    if (S.me.status === "pending") { add("warn", "key", "Your account is waiting for approval", `The Central Secretariat will confirm you as the ${countryName(S.me.country)} Secretariat. You can browse the skills meanwhile.`, "#skills", "Browse skills"); return out; }
    if (live && canMeet()) add("live", "meetings", `${live.title} is in session`, S.isCentral ? "Run it from the Chair's console." : "Join to confirm your attendance and vote.", "#meetings", S.isCentral ? "Open the console" : "Join the meeting");
    if (c) {
      const mine = S.entries.filter((e) => e.country === c && decisionOf(e) !== "Withdrawn");
      if (cur && !mine.length) add("info", "entries", "Add your first entry", `The ${cur} stage is open until ${fmtDate(reg()[cur].close)}.`, "#entries", "Go to entries");
      const noNames = mine.filter((e) => !e.competitors || !e.expert);
      if (noNames.length && (cur === "Definitive" || nx === "Definitive")) add("warn", "entries", `${noNames.length} entr${noNames.length === 1 ? "y needs" : "ies need"} competitor or expert names`, `Names are required at the Definitive stage${cur === "Definitive" ? `, which closes on ${fmtDate(reg().Definitive.close)}` : ""}.`, "#entries", "Add names");
      if (roles().some((r) => r.id === "td") && !S.delegates.some((d) => d.country === c && d.role === "td")) add("warn", "delegation", "Register your Technical Delegate", `Your country is in the Jury Chairperson draw either way; the Technical Delegate's name is shown with any jury your country chairs.${delegOpen() ? "" : " Delegation registration is closed; ask the Central Secretariat."}`, "#delegation", "Go to delegation");
      if (isHost(c)) {
        const ids = new Set(S.skills.filter((s) => s.host === c).map((s) => s.id));
        const pend = S.entries.filter((e) => ids.has(e.skillId) && decisionOf(e) === "Pending");
        if (pend.length) add("info", "host", `Decide ${pend.length} entr${pend.length === 1 ? "y" : "ies"} in your skills`, "Accept, place on reserve or withdraw each entry.", "#host/decisions", "Review entries");
        const gaps = S.skills.filter((s) => s.host === c && s.status !== "Withdrawn" && (!s.c1 || (!s.min && !s.max)));
        if (gaps.length) add("info", "host", `${gaps.length} skill${gaps.length === 1 ? " misses" : "s miss"} dates or entry limits`, gaps.slice(0, 4).map((s) => s.name).join(", ") + (gaps.length > 4 ? "…" : ""), "#host/skills", "Complete skills");
      }
    }
    if (S.isCentral) {
      const pu = S.users.filter((u) => u.status === "pending");
      if (pu.length) add("warn", "key", `${pu.length} account request${pu.length === 1 ? "" : "s"} waiting`, pu.slice(0, 3).map((u) => `${u.name} (${countryName(u.country)})`).join(", "), "#central/accounts", "Review requests");
      const noTd = roles().some((r) => r.id === "td") ? COUNTRIES.filter(([k]) => !S.delegates.some((d) => d.country === k && d.role === "td")) : [];
      if (noTd.length) add("info", "delegation", `${noTd.length} countr${noTd.length === 1 ? "y has" : "ies have"} no Technical Delegate`, noTd.map(([, n]) => n).join(", "), "#central/overview", "See delegations");
      const noSec = S.skills.filter((s) => s.status !== "Withdrawn" && isHost(s.host) && !s.sector);
      if (noSec.length) add("info", "skills", `${noSec.length} skill${noSec.length === 1 ? " has" : "s have"} no sector`, "The registration round calls skills sector by sector.", "#central/sectors", "Assign sectors");
      const tbd = S.skills.filter((s) => s.status === "TBD");
      if (tbd.length) add("warn", "skills", `${tbd.length} skill${tbd.length === 1 ? " is" : "s are"} TBD`, "Decide: more entries, Demo Skill or Withdrawn.", "#central/demand", "See demand");
      const pe = S.entries.filter((e) => decisionOf(e) === "Pending");
      if (pe.length && !c) add("info", "entries", `${pe.length} entr${pe.length === 1 ? "y" : "ies"} without a decision`, "Hosts record decisions; Central can too.", "#central/demand", "Entry decisions");
    }
    return out;
  }
  function viewHome() {
    const c = myCountry(), m = member(), todo = homeTodo(), first = String(S.me.name || "").split(" ")[0];
    const role = S.isCentral ? `Central Secretariat${c ? ` · acting for ${countryName(c)}` : ""}` : m ? `${countryName(m.country)} Secretariat${isHost(m.country) ? " · Host" : ""}` : S.me.status === "pending" ? "Awaiting approval" : "No country assigned";
    const live = S.skills.filter((s) => s.status !== "Withdrawn"), mine = c ? S.entries.filter((e) => e.country === c && decisionOf(e) !== "Withdrawn") : [];
    const figs = c ? [[mine.length, "Our entries"], [mine.filter((e) => decisionOf(e) === "Accepted").length, "Accepted"], [S.delegates.filter((d) => d.country === c).length, "Delegates"], [live.length, "Skills offered"]]
      : [[live.length, "Skills"], [S.totals.entries, "Entries"], [S.totals.countries, "Countries entering"], [live.filter((s) => s.status === "Official").length, "Official Skills"]];
    return `<div class="pagehead"><div><h1>Hello${first ? `, ${esc(first)}` : ""}</h1><p class="muted">${esc(role)} · today is ${esc(dateWords(todayStr()))}</p></div></div>
      <section class="panel todo-panel" aria-labelledby="todo-h"><div class="panel-head"><h2 id="todo-h">What to do now</h2>${todo.length ? `<span class="pill">${todo.length}</span>` : ""}</div>
        ${todo.length ? `<ol class="todo">${todo.map((t, i) => `<li class="${t.tone}"><span class="ti">${icon(t.ic)}</span><div class="tt"><b>${esc(t.title)}</b><small>${esc(t.text)}</small></div>${t.href ? `<a class="btn ${i === 0 ? "primary" : ""}" href="${esc(t.href)}">${esc(t.btn)}</a>` : ""}</li>`).join("")}</ol>`
          : `<div class="note good"><b>You're up to date.</b> Nothing needs your attention right now.</div>`}</section>
      ${stageStrip()}
      ${statCards(figs)}`;
  }

  // URL state: #view/sub?filters, so the place survives a reload and live updates
  function readHash() {
    const raw = location.hash.slice(1), [path, qs] = raw.split("?"), [view, sub] = path.split("/");
    S.view = view || "home";
    if (sub) S.sub[S.view] = sub;
    if (S.view === "meetings" && sub) M.tab = sub;
    if (S.view === "skills") { const p = new URLSearchParams(qs || ""); S.filter.host = p.get("host") || "all"; S.filter.status = p.get("status") || "active"; S.filter.q = p.get("q") || ""; }
  }
  function writeHash() {
    if (!S.me || !S.ready) return;
    let sub = S.view === "meetings" ? (S.isCentral ? M.tab : "") : S.sub[S.view] || "", qs = "";
    if (S.view === "skills") { const p = new URLSearchParams(); if (S.filter.host !== "all") p.set("host", S.filter.host); if (S.filter.status !== "active") p.set("status", S.filter.status); if (S.filter.q) p.set("q", S.filter.q); qs = p.toString(); }
    const h = `#${S.view}${sub ? "/" + sub : ""}${qs ? "?" + qs : ""}`;
    if (location.hash !== h) history.replaceState(null, "", h);
  }
  const subnav = (view, list, label) => `<nav class="subtabs" aria-label="${esc(label)}">${list.map(([k, l, n]) => `<a href="#${view}/${k}" ${S.sub[view] === k ? 'aria-current="page"' : ""}>${esc(l)}${n ? ` <span class="pill ${typeof n === "string" ? "" : "warn"}">${n}</span>` : ""}</a>`).join("")}</nav>`;

  // live connection status, for country screens in a meeting
  function updateNet() {
    const bar = $("#netbar"); if (!bar) return;
    const down = !!S.me && S.conn === "down", show = !!S.me && (down || (S.view === "meetings" && !S.isCentral && !!liveMeeting()));
    document.body.classList.toggle("offline", down);
    bar.hidden = !show; if (!show) return;
    const ago = S.synced ? Math.round((Date.now() - S.synced) / 1000) : null;
    bar.className = `netbar ${down ? "down" : ""}`;
    bar.innerHTML = `<div class="wrap"><span class="dot"></span>${down ? "<b>Connection lost.</b> Reconnecting… Don't vote until this says Connected." : `<b>Connected</b> · live · updated ${ago === null ? "now" : ago < 5 ? "just now" : ago < 60 ? `${ago} s ago` : `at ${mTime(S.synced)}`}`}</div>`;
  }

  // unsaved changes in the long Central forms
  const DIRTY_NAMES = { settings: "Settings", roles: "Delegation settings", sectors: "Sectors" };
  function updateDirty() {
    const bar = $("#dirtybar"); if (!bar) return;
    bar.hidden = !S.dirty;
    if (S.dirty) bar.innerHTML = `<div class="wrap"><span><b>Unsaved changes</b> · ${esc(DIRTY_NAMES[S.dirty] || "this form")}</span><span class="factions"><button type="button" class="btn" data-act="dirty-discard">Discard</button><button type="button" class="btn primary" data-act="dirty-save">Save</button></span></div>`;
  }
  async function leaveIfClean() {
    if (!S.dirty) return true;
    const ok = await ask({ title: "Leave without saving?", body: `Your changes to ${DIRTY_NAMES[S.dirty] || "this form"} are not saved yet.`, ok: "Leave and discard", cancel: "Stay", danger: true });
    if (ok) { S.dirty = null; updateDirty(); }
    return ok;
  }

  // larger text, remembered on this device
  function applyBig() { document.documentElement.classList.toggle("big", !!S.big); }

  /* ---------- render ---------- */
  function render(skipNames) {
    if (S.ready && !S.isCentral && S.actingAs) S.actingAs = "";
    renderWho(); renderTabs();
    const main = $("#main");
    if (!S.ready) return;
    document.body.classList.toggle("auth-mode", !S.me);
    if (!S.me) { main.innerHTML = viewAuth(); updateNet(); return; }
    const v = S.view;
    main.innerHTML = v === "meetings" ? (S.isCentral ? viewMeetingsCentral() : viewMeetingsCountry()) : v === "projector" ? viewProjector() : v === "home" ? viewHome() : v === "entries" ? viewEntries() : v === "delegation" ? viewDelegation() : v === "host" ? viewHost() : v === "central" ? viewCentral() : viewSkills();
    document.body.classList.toggle("projecting", v === "projector");
    enhance(main);
    writeHash(); updateNet(); updateDirty();
    if (M.focusCard && v === "meetings") { M.focusCard = false; const f = main.querySelector(".focus"); if (f && $("#modal").hidden) { f.tabIndex = -1; f.focus({ preventScroll: true }); } }
    if (S.openSkill) renderSkillSheet();
    if (!skipNames) resolveNames();
  }
  // after any render: dates in words, table labels and fades
  function enhance(root) { syncDateWords(root); labelTables(root); }
  const initials = (n) => String(n || "?").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  function renderWho() {
    const el = $("#who"), bar = $("#acting-bar");
    if (!S.ready || !S.me) { el.innerHTML = ""; if (bar) bar.hidden = true; return; }
    const m = member();
    const role = S.isCentral ? "Central Secretariat" : m ? `${countryName(m.country)} Secretariat${isHost(m.country) ? " · Host" : ""}` : S.me.status === "pending" ? "Awaiting approval" : "No access";
    // a live update must not rebuild the account menu while it is open: that would close it, and any open dropdown in it
    const open = el.querySelector("details.acct[open]");
    if (open && S.liveRender) { renderActingBar(bar); return; }
    el.innerHTML = `<span class="who-role">${esc(role)}</span>${menu("Account menu", [
      [`<b>${esc(S.me.name)}</b><span>${esc(S.me.email || "")}</span><span class="role">${esc(role)}</span>`, "", { head: true }],
      S.isCentral ? [`<label class="mact"><span>Act for a country</span><select id="acting" data-change="acting"><option value="">— Central only —</option>${COUNTRIES.map(([c, n]) => `<option value="${c}" ${S.actingAs === c ? "selected" : ""}>${n}${isHost(c) ? " (host)" : ""}</option>`).join("")}</select></label>`, "", { raw: true }] : "",
      ["Change password", 'data-act="password"', { icon: "key" }],
      [S.big ? "Normal text size" : "Larger text", 'data-act="big-text"', { icon: "text" }],
      ["Sign out", 'data-act="logout"', { icon: "logout" }],
    ], { cls: "acct", btnCls: "avatar", face: `<span aria-hidden="true">${esc(initials(S.me.name))}</span>` })}`;
    renderActingBar(bar);
  }
  function renderActingBar(bar) {
    if (bar) {
      bar.hidden = !(S.isCentral && S.actingAs);
      if (S.isCentral && S.actingAs) bar.innerHTML = `<div class="wrap">${flagImg(S.actingAs, "sm")}<span>Acting for <b>${esc(countryName(S.actingAs))}</b>: entries and delegation are changed on its behalf.</span><button type="button" class="btn small" data-act="acting-stop">Stop</button></div>`;
    }
  }
  const TAB_ICON = { home: "home", skills: "skills", entries: "entries", delegation: "delegation", host: "host", meetings: "meetings", central: "central" };
  function renderTabs() {
    const c = myCountry();
    const tabs = S.me ? [["home", "Home"], ["skills", "Skills"]] : [];
    if (S.ready && S.me && S.me.status === "active") {
      tabs.push(["entries", "Entries"]);
      if (c) tabs.push(["delegation", "Delegation"]);
      if (c && isHost(c)) tabs.push(["host", "Host desk"]);
      if (canMeet()) tabs.push(["meetings", "Meetings"]);
      if (S.isCentral) tabs.push(["central", "Central"]);
    }
    if (tabs.length && !tabs.some((t) => t[0] === S.view) && !(S.view === "projector" && S.isCentral)) S.view = "home";
    const live = !!liveMeeting();
    const dot = (k) => (k === "meetings" && live ? `<span class="live" title="A meeting is in session"></span>` : "");
    $("#tabs").innerHTML = tabs.map(([k, l]) => `<a href="#${k}" ${S.view === k ? 'aria-current="page"' : ""}>${esc(l)}${dot(k)}</a>`).join("");
    // phones: a bottom bar with five places at most; the rest under "More"
    const order = ["home", "skills", "entries", "meetings", "delegation", "host", "central"];
    const sorted = [...tabs].sort((x, y) => order.indexOf(x[0]) - order.indexOf(y[0]));
    const first = sorted.length > 5 ? sorted.slice(0, 4) : sorted, rest = sorted.length > 5 ? sorted.slice(4) : [];
    const item = ([k, l]) => `<a href="#${k}" ${S.view === k ? 'aria-current="page"' : ""}>${icon(TAB_ICON[k])}<span>${esc(l)}</span>${dot(k)}</a>`;
    const bn = $("#bnav");
    if (bn) bn.innerHTML = tabs.length ? first.map(item).join("") + (rest.length ? menu("More sections", rest.map(([k, l]) => [esc(l), "", { href: `#${k}`, icon: TAB_ICON[k] }]), { cls: "bmore up", btnCls: `bm ${rest.some((t) => t[0] === S.view) ? "on" : ""}`, face: `${icon("more")}<span>More</span>` }) : "") : "";
  }

  /* ---- Skills catalogue ---- */
  function filteredSkills() {
    const f = S.filter, q = f.q.trim().toLowerCase();
    return S.skills.filter((s) => (f.host === "all" || s.host === f.host)
      && (f.status === "all" || (f.status === "active" ? s.status !== "Withdrawn" : s.status === f.status))
      && (!q || (s.name || "").toLowerCase().includes(q) || (s.city || "").toLowerCase().includes(q)))
      .sort((a, b) => (a.host || "").localeCompare(b.host || "") || (a.name || "").localeCompare(b.name || ""));
  }
  const placesLeft = (d) => (d.left === null ? "" : d.left >= 0 ? `${d.left} left` : `${-d.left} over`);
  function skillRows() {
    const list = filteredSkills();
    if (!S.skills.length) return emptyHint("No skills in the catalogue yet.", "Host Secretariats add their skills from the Host desk.");
    if (!list.length) return emptyHint("No skills match these filters.", `<button type="button" class="btn small" data-act="f-clear">Clear the filters</button>`);
    const seeEntries = S.isCentral || !!member();
    const offl = (s) => (s.officials ? `<span class="sub offl">Jury Chair ${esc(s.officials.jc)} · Chief Expert ${esc(s.officials.ce)} · Deputy ${esc(s.officials.dce || "–")}</span>` : "");
    if (S.narrow) {
      // phones: one card per skill, grouped under sector headers
      const secs = [...sectors(), ""], groups = secs.map((sec) => ({ sec, list: list.filter((s) => (sectors().includes(s.sector) ? s.sector : "") === sec).sort((a, b) => (a.name || "").localeCompare(b.name || "")) })).filter((g) => g.list.length);
      return `<div class="skcards">${groups.map((g) => `<h2 class="sechead">${esc(g.sec || "No sector yet")} <span>${g.list.length}</span></h2>
        ${g.list.map((s) => { const d = demand(s); return `<div class="skcard" role="button" tabindex="0" data-act="open-skill" data-id="${esc(s.id)}" aria-label="${esc(s.name)}, ${esc(countryName(s.host))}">
          <div class="t"><b>${esc(s.name)}</b>${statusPill(s.status)}${formerHostPill(s)}</div>
          <div class="m"><span class="host">${esc(s.host)}</span> ${esc(countryName(s.host))}${s.city ? " · " + esc(s.city) : ""} · ${esc(s.type || "Individual")}${s.open === false ? " · closed for entries" : ""}</div>
          <div class="m">${s.c1 ? `${fmtDate(s.c1)}${s.c3 ? ` – ${fmtDate(s.c3)}` : ""}` : "Dates to be confirmed"}${d.min || d.max ? ` · entries ${d.min || "–"}–${d.max || "–"}` : ""}</div>
          ${seeEntries ? `<div class="d">${meter(d)}<span class="num">${d.n} entr${d.n === 1 ? "y" : "ies"} · ${d.countries} countr${d.countries === 1 ? "y" : "ies"}${placesLeft(d) ? ` · ${placesLeft(d)}` : ""}</span><span class="pill ${d.cls}">${esc(d.label)}</span></div>` : ""}
          ${offl(s)}</div>`; }).join("")}`).join("")}</div>`;
    }
    return `<div class="tablebox"><table class="rt"><thead><tr><th>Skill</th><th>Host</th><th>C1–C3 ${tip("c13")}</th><th class="num">Min–Max ${tip("minmax")}</th><th class="num">Entries</th><th>Places left ${tip("places")}</th><th>Against min/max ${tip("against")}</th><th>Status ${tip("status")}</th></tr></thead><tbody>
      ${list.map((s) => { const d = demand(s); return `<tr class="click" tabindex="0" data-act="open-skill" data-id="${esc(s.id)}">
        <td><b>${esc(s.name)}</b><span class="sub">${esc(s.type || "Individual")}${s.sector ? " · " + esc(s.sector) : ""}${s.city ? " · " + esc(s.city) : ""}${s.open === false ? " · closed for entries" : ""}</span>${offl(s)}</td>
        <td><span class="host">${esc(s.host)}</span></td>
        <td class="num">${s.c1 ? fmtDate(s.c1) + (s.c3 ? "<span class='sub'>to " + fmtDate(s.c3) + "</span>" : "") : "<span class='muted'>TBC</span>"}</td>
        <td class="num">${d.min || d.max ? `${d.min || "–"}–${d.max || "–"}` : "<span class='muted'>—</span>"}</td>
        <td class="num">${seeEntries ? `${d.n}<span class="sub">${d.countries} countr${d.countries === 1 ? "y" : "ies"}</span>` : "<span class='muted'>—</span>"}</td>
        <td>${seeEntries ? meter(d) + (placesLeft(d) ? `<span class="sub num">${placesLeft(d)}</span>` : "") : "<span class='muted'>—</span>"}</td>
        <td>${seeEntries ? `<span class="pill ${d.cls}">${esc(d.label)}</span>` : "<span class='muted'>—</span>"}</td>
        <td>${statusPill(s.status)}${formerHostPill(s)}</td></tr>`; }).join("")}
      </tbody></table></div>`;
  }
  function viewSkills() {
    const hosts = [...new Set(S.skills.map((s) => s.host))].sort();
    const liveSkills = S.skills.filter((s) => s.status !== "Withdrawn");
    const seeEntries = S.isCentral || !!member();
    const f = S.filter, filtered = f.host !== "all" || f.status !== "active" || f.q;
    return `<div class="pagehead"><div><h1>Skills catalogue</h1>
      ${intro("Every skill offered by the host countries. Select a skill for details, documents and entries.", `The competition window is ${fmtDate(S.settings.windowStart)} – ${fmtDate(S.settings.windowEnd)} (tentative). Each host sets the dates (C1–C3), the venue and the minimum and maximum entries of its skills. A skill becomes an <b>Official Skill</b> when it meets the minimum participation rule (${esc(ruleText(ruleNow()))}); below it, it is <b>TBD</b> until the members decide.`)}</div></div>
      ${statCards([[liveSkills.length, "Skills"], [new Set(liveSkills.map((s) => s.host).filter(isHost)).size, "Hosts"], seeEntries ? [S.totals.entries, "Entries"] : null, seeEntries ? [S.totals.countries, "Countries entering"] : null])}
      ${regBanner()}
      ${!seeEntries && S.ready ? accessNote() : ""}
      <div class="filters" role="search">
        <input type="search" id="f-q" placeholder="Search skill or city" value="${esc(f.q)}" aria-label="Search skills">
        <select id="f-host" data-change="f-host" aria-label="Host"><option value="all">All hosts</option>${hosts.map((h) => `<option value="${esc(h)}" ${f.host === h ? "selected" : ""}>${esc(countryName(h))}</option>`).join("")}</select>
        <select id="f-status" data-change="f-status" aria-label="Status"><option value="active" ${f.status === "active" ? "selected" : ""}>Active skills</option>${SKILL_STATUS.map((s) => `<option ${f.status === s ? "selected" : ""}>${s}</option>`).join("")}<option value="all" ${f.status === "all" ? "selected" : ""}>All statuses</option></select>
        ${filtered ? `<button type="button" class="btn small" data-act="f-clear">Clear</button>` : ""}
        <span class="muted" id="f-count" aria-live="polite">${filteredSkills().length} shown</span>
      </div>
      <div id="skill-list">${skillRows()}</div>`;
  }
  function accessNote() {
    if (S.me && S.me.status === "pending") return `<div class="note"><b>Your account is waiting for approval.</b> The Central Secretariat will confirm you as the ${esc(countryName(S.me.country))} Secretariat. You can browse the skills catalogue meanwhile.</div>`;
    if (S.me && S.me.status === "active" && S.me.role === "country" && !S.me.country) return `<div class="note warn">Your account has no country yet. Ask the Central Secretariat to assign one.</div>`;
    return "";
  }
  function viewAuth() {
    const signup = S.authView === "signup" && S.signupAllowed;
    return `<div class="login">
      <section class="hero"><img src="${logoSrc()}" alt="Event logo">
        <div><div class="eyebrow">WorldSkills ASEAN Special Edition 2027</div>
          <h1>Skills Registry</h1>
          <p>Skills, entries, delegations and Organizing Committee meetings for the Central, Host and Country Secretariats.</p></div>
        <div class="codes">${COUNTRIES.map(([c]) => `<span>${c}</span>`).join("")}</div></section>
      <section class="form"><form data-form="${signup ? "signup" : "login"}">
        <div><h2>${signup ? "Request an account" : "Sign in"}</h2>
        <p class="muted" style="margin:4px 0 0">${signup ? "For Country Secretariat staff. The Central Secretariat approves each request." : "Use the email and password of your Secretariat account."}</p></div>
        ${signup ? `<label class="fl">Full name<input type="text" name="name" id="au-name" required maxlength="100" autocomplete="name"></label>
        <label class="fl">Country<select name="country" id="au-country" required><option value="">Choose…</option>${COUNTRIES.map(([c, n]) => `<option value="${c}">${n}</option>`).join("")}</select></label>` : ""}
        <label class="fl">Email<input type="email" name="email" id="au-email" required maxlength="160" autocomplete="email"></label>
        <label class="fl">Password${signup ? " <small>at least 10 characters</small>" : ""}<input type="password" name="password" id="au-pw" required ${signup ? 'minlength="10" autocomplete="new-password"' : 'autocomplete="current-password"'}></label>
        <p class="err" id="form-err" hidden></p>
        <button class="btn primary lg block" type="submit">${signup ? "Send request" : "Sign in"}</button>
        ${S.signupAllowed ? `<button type="button" class="btn block" data-act="auth-switch">${signup ? "I have an account" : "Request an account"}</button>` : ""}
        ${signup ? "" : `<p class="muted" style="font-size:13px;margin:6px 0 0">Forgot your password? Ask the Central Secretariat to reset it.</p>`}
      </form></section></div>`;
  }

  /* ---- Skill sheet ---- */
  function renderSkillSheet() {
    const sk = skillById(S.openSkill);
    if (!sk) { closeModal(); return; }
    const d = demand(sk), editable = canEditSkill(sk), c = myCountry();
    const seeAll = S.isCentral || (member() && member().country === sk.host);
    const ents = S.entries.filter((e) => e.skillId === sk.id && canSeeEntry(e));
    const others = Math.max(0, ((S.stats[sk.id] || {}).n || 0) - ents.filter(isActive).length);
    const canAdd = canAddEntries() && sk.open !== false && sk.status !== "Withdrawn";
    openModal(`<div class="sheet-head"><div><div class="crumb">Skills › ${esc(countryName(sk.host))}</div><span class="host">${esc(sk.host)}</span> ${statusPill(sk.status)}${formerHostPill(sk)}<h2 style="margin-top:6px">${esc(sk.name)}</h2><span style="color:var(--band-muted)">${esc(countryName(sk.host))}${sk.city ? " · " + esc(sk.city) : ""}</span></div>
      <button class="x" data-act="close" aria-label="Close">${icon("x")}<span>Close</span></button></div>
      <div class="sheet-body">
        <div class="panel"><div class="panel-head"><h3>Details</h3><div style="display:flex;gap:6px;flex-wrap:wrap">${editable && isHost(sk.host) ? `<button class="btn small" data-act="edit-skill" data-id="${esc(sk.id)}">Edit skill</button>` : ""}${canDeleteSkill(sk) ? `<button class="btn small danger" data-act="del-skill" data-id="${esc(sk.id)}" data-sure-label="${S.isCentral && (S.stats[sk.id] || {}).n ? `Confirm: delete skill and ${(S.stats[sk.id] || {}).n} entr${(S.stats[sk.id] || {}).n === 1 ? "y" : "ies"}` : "Confirm delete"}">Delete skill</button>` : ""}</div></div>
        ${!isHost(sk.host) ? `<div class="note warn">${esc(countryName(sk.host))} is no longer a host country, so this skill can't be edited. ${S.isCentral ? "Delete it, or tick the country again under Host countries to keep it." : ""}</div>` : sk.status === "Withdrawn" && canDeleteSkill(sk) ? `<div class="note">This skill is withdrawn. It can be deleted${S.isCentral ? " together with its entries and documents" : " if no country has entered it"}.</div>` : ""}
        <dl class="facts">
          <dt>Type</dt><dd>${esc(sk.type || "Individual")}${sk.type === "Team" && sk.teamSize ? ` · ${esc(sk.teamSize)} per team` : ""}</dd>
          <dt>Venue</dt><dd>${esc(sk.venue) || "<span class='muted'>TBC</span>"}${sk.city ? ", " + esc(sk.city) : ""}</dd>
          <dt>Competition</dt><dd class="num">${sk.c1 ? `C1 ${fmtDate(sk.c1)}${sk.c3 ? ` · C3 ${fmtDate(sk.c3)}` : ""}` : "<span class='muted'>Dates TBC</span>"}</dd>
          <dt>Workstations</dt><dd class="num">${esc(sk.workstations) || "—"}</dd>
          <dt>Status</dt><dd>${statusPill(sk.status)} <span class="muted">${esc(STATUS_HELP[sk.status || "Proposed"])}</span></dd>
          <dt>Entries allowed</dt><dd class="num">${d.min || d.max ? `Minimum ${d.min || "–"} · Maximum ${d.max || "–"}` : "<span class='muted'>Not set</span>"}</dd>
          <dt>Infrastructure list</dt><dd>${esc(sk.infra) || "—"}</dd>
          ${sk.officials ? (() => { const o = sk.officials, nm = sk.officialNames || {}, who = (c, n) => (c ? `${flagImg(c, "sm")} ${esc(countryName(c))}${n ? ` · ${esc(n)}` : ""}` : "—");
            return `<dt>Jury Chairperson</dt><dd>${who(o.jc, nm.jc)}</dd><dt>Chief Expert</dt><dd>${who(o.ce, nm.ce)}</dd><dt>Deputy Chief Expert</dt><dd>${who(o.dce, nm.dce)}</dd>`; })() : ""}
          <dt>Technical lead</dt><dd>${esc(sk.techLead) || "—"}</dd>
          <dt>Workshop manager</dt><dd>${esc(sk.workshopManager) || "—"}</dd>
          ${sk.gaps ? `<dt>Technical gaps</dt><dd>${esc(sk.gaps)}</dd>` : ""}
          ${sk.notes ? `<dt>Notes</dt><dd>${esc(sk.notes)}</dd>` : ""}
          <dt>Entries</dt><dd>${sk.open === false ? "Closed" : "Open"}</dd>
        </dl></div>
        ${(S.isCentral || member()) ? `<div class="panel"><div class="panel-head"><h3>Against min/max ${tip("against")}</h3><span class="pill ${d.cls}">${esc(d.label)}</span></div>
          ${meter(d)}<div class="muted num">${d.n} active entr${d.n === 1 ? "y" : "ies"} from ${d.countries} countr${d.countries === 1 ? "y" : "ies"} · ${d.accepted} accepted${d.min ? ` of ${d.min} needed for Official` : ""}${d.max ? ` · ${d.max} places` : ""}. Rule to apply: <b style="color:var(--ink)">${esc(d.rule)}</b>.${d.hint ? ` <span class="pill info">${esc(d.hint)}</span>` : ""}</div></div>` : ""}
        <div class="panel"><div class="panel-head"><h3>Documents</h3>${editable ? `<button class="btn small" data-act="upload" data-scope="skill" data-id="${esc(sk.id)}">Upload document</button>` : ""}</div>
          ${docList(sk.docs, "skill", sk.id, editable)}</div>
        ${(S.isCentral || member()) ? `<div class="panel"><div class="panel-head"><h3>Entries${seeAll ? "" : c ? ` from ${esc(countryName(c))}` : ""}</h3>${canAdd ? `<button class="btn small primary" data-act="add-entry" data-skill="${esc(sk.id)}">Add ${esc(countryName(c))} entry</button>` : ""}</div>
          ${ents.length ? entryTable(ents, { showSkill: false, decide: true }) : emptyHint(`No entries${seeAll ? "" : " from your country"} yet.`, canAdd ? `Add one with <b>Add ${esc(countryName(c))} entry</b>.` : currentStage() ? "" : "Entries can be added while a registration stage is open.")}
          ${!seeAll && others ? `<div class="muted">${others} entr${others === 1 ? "y" : "ies"} from other countries.</div>` : ""}</div>` : ""}
      </div>`);
  }

  /* ---- entries table ---- */
  function entryTable(list, o) {
    const open = !!currentStage();
    return `<div class="tablebox"><table class="rt"><thead><tr>${o.showSkill ? "<th>Skill</th><th>Host</th>" : ""}<th>Country</th><th>Competitor(s)</th><th>Expert</th><th>Stage ${tip("stage")}</th><th>Decision ${tip("decision")}</th><th>Documents</th><th></th></tr></thead><tbody>
      ${list.map((e) => { const sk = skillById(e.skillId) || {}; const ed = canEditEntry(e), dec = decisionOf(e);
        const canEditNow = ed && (S.isCentral || (open && dec !== "Withdrawn"));
        return `<tr>${o.showSkill ? `<td><b>${esc(sk.name || "Removed skill")}</b></td><td><span class="host">${esc(sk.host || "?")}</span></td>` : ""}
        <td>${esc(countryName(e.country))}</td><td>${esc(e.competitors) || "<span class='muted'>TBC</span>"}</td><td>${esc(e.expert) || "<span class='muted'>TBC</span>"}</td>
        <td>${stagePill(e.stage)}</td>
        <td>${o.decide && canDecide(e) ? `<select data-change="decision" data-id="${esc(e.id)}" aria-label="Decision">${DECISIONS.map((s) => `<option ${dec === s ? "selected" : ""}>${s}</option>`).join("")}</select>` : decisionPill(dec)}</td>
        <td>${(e.docs || []).length ? `${e.docs.length} file${e.docs.length === 1 ? "" : "s"}` : "<span class='muted'>None</span>"}</td>
        <td style="white-space:nowrap">${canEditNow ? `<button class="btn small" data-act="edit-entry" data-id="${esc(e.id)}">Edit</button> ` : ""}<button class="btn small" data-act="entry-docs" data-id="${esc(e.id)}">Files</button>${ed && dec !== "Withdrawn" && !S.isCentral ? ` <button class="btn small danger" data-act="withdraw" data-id="${esc(e.id)}">Withdraw</button>` : ""}</td></tr>`; }).join("")}
      </tbody></table></div>`;
  }

  /* ---- Our entries ---- */
  function viewEntries() {
    const c = myCountry();
    if (!c) {
      if (S.isCentral) return `<div class="pagehead"><div><h1>Country entries</h1><p class="muted">Choose a country with <b>Act for a country</b> in the account menu (top right) to register or edit entries on its behalf.</p></div></div>${emptyHint("No country chosen.", `<button type="button" class="btn small" data-act="open-acct">Act for a country</button>`)}`;
      return `<div class="pagehead"><div><h1>Our entries</h1><p class="muted">Country Secretariats register their competitors here, in any skill at any host.</p></div></div>${accessNote()}`;
    }
    const list = S.entries.filter((e) => e.country === c).sort((a, b) => ((skillById(a.skillId) || {}).host || "").localeCompare((skillById(b.skillId) || {}).host || ""));
    const live = list.filter((e) => decisionOf(e) !== "Withdrawn");
    const hostsEntered = new Set(live.map((e) => (skillById(e.skillId) || {}).host).filter(Boolean));
    return `<div class="pagehead"><div><h1>${esc(countryName(c))} entries</h1>
      ${intro("Register competitors or teams in any open skill, at any host, while a registration stage is open.", "Entries move through three stages: <b>Interest</b> (names optional), <b>Provisional</b> (likely entries, once hosts share venues, dates and requirements) and <b>Definitive</b> (final, with competitor and expert names). The host or the Central Secretariat records each entry's decision: Accepted, Reserve or Withdrawn.")}</div>
      ${canAddEntries() ? `<button class="btn primary" data-act="add-entry">${icon("plus")} Add entry</button>` : ""}</div>
      ${stageStrip()}
      ${statCards([[live.length, "Active entries"], [live.filter((e) => decisionOf(e) === "Accepted").length, "Accepted"], [live.filter((e) => !e.competitors || !e.expert).length, "Missing names"], [hostsEntered.size, "Hosts"], ...STAGES.map((st) => [live.filter((e) => (e.stage || "Interest") === st).length, st])])}
      ${list.length ? entryTable(list, { showSkill: true }) : emptyHint("No entries yet.", currentStage() ? "Choose <b>Add entry</b> and pick a skill. Competitor names can follow at the Definitive stage." : "Entries can be added once a registration stage opens.")}`;
  }

  /* ---- Host desk ---- */
  function viewHost() {
    const c = myCountry();
    if (!c || !isHost(c)) return emptyHint("The Host desk is for host countries.", "");
    const h = S.hosts[c] || {};
    const mySkills = S.skills.filter((s) => s.host === c).sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    const ids = new Set(mySkills.map((s) => s.id));
    const received = S.entries.filter((e) => ids.has(e.skillId)), pend = received.filter((e) => decisionOf(e) === "Pending").length;
    if (!["skills", "decisions", "info"].includes(S.sub.host)) S.sub.host = "skills";
    const sub = S.sub.host;
    let body;
    if (sub === "info") body = `<div class="grid2">
        <div class="panel"><div class="panel-head"><h2>Host information</h2><button class="btn small" data-act="edit-host">${icon("edit")} Edit</button></div>
          <dl class="facts"><dt>Host Secretariat</dt><dd>${esc(h.contact) || "<span class='muted'>Not set</span>"}</dd><dt>Email</dt><dd>${esc(h.email) || "—"}</dd><dt>Phone</dt><dd>${esc(h.phone) || "—"}</dd>
          <dt>Cities</dt><dd>${esc(h.cities) || "—"}</dd><dt>Announcement</dt><dd>${esc(h.announcement) || "—"}</dd></dl></div>
        <div class="panel"><div class="panel-head"><h2>Host documents</h2><button class="btn small" data-act="upload" data-scope="host" data-id="${esc(c)}">Upload</button></div>
          ${docList(h.docs, "host", c, true)}</div></div>`;
    else if (sub === "decisions") body = `<div class="panel"><div class="panel-head"><h2>Entries received</h2><span class="muted">${received.filter(isActive).length} active · ${pend} without a decision</span></div>
        ${received.length ? entryTable(received.sort((a, b) => (decisionOf(a) === "Pending" ? 0 : 1) - (decisionOf(b) === "Pending" ? 0 : 1)), { showSkill: true, decide: true }) : emptyHint("No entries in your skills yet.", "Countries add entries while a registration stage is open; they appear here for your decision.")}</div>`;
    else body = `<div class="panel"><div class="panel-head"><h2>Our skills</h2><span class="muted">${mySkills.length} skill${mySkills.length === 1 ? "" : "s"}</span></div>
        ${mySkills.length ? `<div class="tablebox"><table class="rt"><thead><tr><th>Skill</th><th>C1–C3 ${tip("c13")}</th><th class="num">Workstations</th><th class="num">Min–Max ${tip("minmax")}</th><th class="num">Entries</th><th class="num">Accepted</th><th>Against min/max ${tip("against")}</th><th>Status ${tip("status")}</th><th></th></tr></thead><tbody>
          ${mySkills.map((s) => { const d = demand(s); return `<tr><td><b>${esc(s.name)}</b><span class="sub">${esc(s.type || "Individual")}${s.venue ? " · " + esc(s.venue) : ""}</span></td>
          <td class="num">${s.c1 ? fmtDate(s.c1) + (s.c3 ? "<span class='sub'>to " + fmtDate(s.c3) + "</span>" : "") : "<span class='pill warn'>Dates missing</span>"}</td><td class="num">${esc(s.workstations) || "—"}</td>
          <td class="num">${d.min || d.max ? `${d.min || "–"}–${d.max || "–"}` : "<span class='pill warn'>Not set</span>"}</td><td class="num">${d.n}</td><td class="num">${d.accepted}${d.min ? `/${d.min}` : ""}</td><td><span class="pill ${d.cls}">${esc(d.label)}</span></td><td>${statusPill(s.status)}${d.hint ? `<span class="sub">${esc(d.hint)}</span>` : ""}</td>
          <td style="white-space:nowrap"><button class="btn small" data-act="edit-skill" data-id="${esc(s.id)}">${icon("edit")} Edit</button> <button class="btn small" data-act="open-skill" data-id="${esc(s.id)}">Open</button> ${delSkillBlock(s) ? `<button class="btn small danger" disabled title="${esc(delSkillBlock(s))}">Delete</button>` : `<button class="btn small danger" data-act="del-skill" data-id="${esc(s.id)}" data-sure-label="Confirm delete">Delete</button>`}</td></tr>`; }).join("")}
          </tbody></table></div>` : emptyHint("No skills yet.", "Choose <b>Add skill</b>. It starts as Proposed and becomes an Official Skill once it meets the minimum participation rule.")}</div>`;
    return `<div class="pagehead"><div><h1>${esc(countryName(c))} host desk</h1>${intro("Your skills, the entries received in them, and your host information.", "Add each skill you host with its dates, venue and minimum and maximum entries. Record a decision on every entry received: Accepted, Reserve (waiting list) or Withdrawn. Host information and documents are shown to every country.")}</div>
      ${sub === "skills" ? `<button class="btn primary" data-act="add-skill">${icon("plus")} Add skill</button>` : ""}</div>
      ${subnav("host", [["skills", "My skills", mySkills.length ? String(mySkills.length) : ""], ["decisions", "Entry decisions", pend || ""], ["info", "Host information"]], "Host desk sections")}
      ${body}`;
  }

  /* ---- Delegation ---- */
  function viewDelegation() {
    const c = myCountry();
    if (!c) return emptyHint("No country chosen.", `Choose <b>Act for a country</b> in the account menu to manage its delegation. <button type="button" class="btn small" data-act="open-acct">Act for a country</button>`);
    const mine = S.delegates.filter((d) => d.country === c);
    const open = delegOpen(), can = canManageDelegation(c);
    const total = roles().reduce((a, r) => a + (Number(r.max) || 0), 0);
    return `<div class="pagehead"><div><h1>${esc(countryName(c))} delegation</h1>
      ${intro("Register your country's representatives.", "Each role has a set number of places, decided by the Central Secretariat. The Jury Chairpersons are drawn per country at the Organizing Committee meeting; your Technical Delegate chairs the juries drawn for your country.")}</div></div>
      ${delegBanner()}
      ${statCards([[`${mine.length}<small> / ${total}</small>`, "Registered"], ...roles().map((r) => [`${mine.filter((d) => d.role === r.id).length}<small> / ${esc(r.max)}</small>`, esc(r.name)])])}
      ${roles().map((r) => { const list = mine.filter((d) => d.role === r.id); const full = list.length >= (Number(r.max) || 0);
        return `<div class="panel"><div class="panel-head"><h2>${esc(r.name)} <span class="muted num" style="font-size:1rem;font-weight:500">${list.length} of ${esc(r.max)}</span></h2>
          ${can ? (open && !full ? `<button class="btn small primary" data-act="add-delegate" data-role="${esc(r.id)}">Add ${esc(r.name)}</button>` : `<span class="muted">${!open ? "Registration closed" : "All places filled"}</span>`) : ""}</div>
          ${list.length ? delegateTable(list, can && (open || S.isCentral)) : emptyHint(`No ${esc(r.name)} registered yet.`, can && open && !full ? `Add one with <b>Add ${esc(r.name)}</b>.` : "")}
          ${list.length > (Number(r.max) || 0) ? `<div class="note warn">${list.length - r.max} more than the ${esc(r.max)} place${Number(r.max) === 1 ? "" : "s"} now allowed. Remove someone, or ask the Central Secretariat to raise the number.</div>` : ""}</div>`; }).join("")}
      ${mine.some((d) => !roles().some((r) => r.id === d.role)) ? `<div class="panel"><h2>Roles no longer in use</h2>${delegateTable(mine.filter((d) => !roles().some((r) => r.id === d.role)), can)}</div>` : ""}`;
  }
  function delegateTable(list, editable) {
    return `<div class="tablebox"><table class="rt"><thead><tr><th>Name</th><th>Position and organisation</th><th>Email</th><th>Phone</th><th></th></tr></thead><tbody>
      ${list.map((d) => `<tr><td><b>${esc(d.name)}</b>${d.notes ? `<span class="sub">${esc(d.notes)}</span>` : ""}</td><td>${esc(d.position) || "—"}</td><td>${esc(d.email) || "—"}</td><td class="num">${esc(d.phone) || "—"}</td>
        <td style="white-space:nowrap">${editable ? `<button class="btn small" data-act="edit-delegate" data-id="${esc(d.id)}">Edit</button> <button class="btn small danger" data-act="del-delegate" data-id="${esc(d.id)}">${icon("trash")} Remove</button>` : ""}</td></tr>`).join("")}
      </tbody></table></div>`;
  }

  /* ---- Central ---- */
  function formerHostsPanel() {
    const former = [...new Set(S.skills.filter((sk) => !isHost(sk.host)).map((sk) => sk.host))].sort();
    if (!former.length) return "";
    return `<div class="panel" style="margin-bottom:16px"><div class="panel-head"><h2>Skills of countries no longer hosting</h2></div>
      <p class="muted" style="margin:0">These countries were unticked under Host countries but still have skills. The skills can't be edited. Delete them (with their entries and documents), or tick the country again to keep them.</p>
      <div class="tablebox"><table><thead><tr><th>Country</th><th>Skills</th><th class="num">Active entries</th><th></th></tr></thead><tbody>
      ${former.map((c) => { const list = S.skills.filter((sk) => sk.host === c); const n = list.reduce((t, sk) => t + ((S.stats[sk.id] || {}).n || 0), 0);
        return `<tr><td><span class="host">${esc(c)}</span> ${esc(countryName(c))}</td><td><div style="display:flex;gap:6px;flex-wrap:wrap">${list.map((sk) => `<button class="chip" data-act="open-skill" data-id="${esc(sk.id)}">${esc(sk.name)}</button>`).join("")}</div></td><td class="num">${n}</td>
        <td style="white-space:nowrap"><button class="btn small danger" data-act="del-host-skills" data-id="${esc(c)}" data-sure-label="Confirm: delete ${list.length} skill${list.length === 1 ? "" : "s"}${n ? ` and ${n} entr${n === 1 ? "y" : "ies"}` : ""}">Delete ${list.length} skill${list.length === 1 ? "" : "s"}</button></td></tr>`; }).join("")}
      </tbody></table></div></div>`;
  }
  // the general rule applied to a skill's active entries (Withdrawn and Reserve excluded)
  function entryRule(sk) {
    const act = S.entries.filter((e) => e.skillId === sk.id && isActive(e)), r = ruleNow();
    return ruleCheck(ruleCount(sk, act.length, r), new Set(act.map((e) => e.country)).size, r);
  }
  function sectorsPanel() {
    const list = S.skills.filter((sk) => sk.status !== "Withdrawn" && isHost(sk.host)).sort((a, b) => (a.host || "").localeCompare(b.host || "") || (a.name || "").localeCompare(b.name || ""));
    const none = list.filter((sk) => !sk.sector), canSuggest = none.some((sk) => suggestedSector(sk));
    const count = (sec) => list.filter((sk) => sk.sector === sec).length;
    return `<div class="panel"><div class="panel-head"><div><h2>Skill sectors</h2><span class="muted">The Provisional registration round calls skills sector by sector, A to Z within each sector.</span></div>
        <div class="factions">${none.length ? `<span class="pill warn">${none.length} without a sector</span>` : `<span class="pill good">All skills have a sector</span>`}</div></div>
      <div class="filters">${sectors().map((sec) => `<span class="pill">${esc(sec)} · ${count(sec)}</span>`).join("")}</div>
      ${list.length ? `<form class="f" data-form="sectors" data-track="1"><div class="tablebox"><table class="fix"><thead><tr><th>Host</th><th>Skill</th><th>Type</th><th style="min-width:280px">Sector</th></tr></thead><tbody>
        ${list.map((sk) => `<tr><td><span class="host">${esc(sk.host)}</span></td><td><b>${esc(sk.name)}</b></td><td>${esc(sk.type || "Individual")}</td>
          <td><select name="sector-${esc(sk.id)}" data-skill="${esc(sk.id)}" data-suggest="${esc(suggestedSector(sk))}" aria-label="Sector of ${esc(sk.name)}" style="width:100%"><option value="">— Choose a sector —</option>${sectors().map((sec) => `<option ${sk.sector === sec ? "selected" : ""}>${esc(sec)}</option>`).join("")}</select></td></tr>`).join("")}
        </tbody></table></div>
        <div class="factions">${canSuggest ? `<button type="button" class="btn" data-act="sector-suggest">Fill in the usual sector for skills without one</button>` : ""}<button class="btn primary" type="submit">Save sectors</button></div></form>` : `<div class="empty">No active skills yet.</div>`}</div>`;
  }
  const CENTRAL_SUBS = [["overview", "Overview"], ["settings", "Settings"], ["accounts", "Accounts"], ["sectors", "Sectors"], ["demand", "Demand & decisions"], ["log", "Log"]];
  function accountsPanel() {
    const pendingUsers = S.users.filter((u) => u.status === "pending");
    const otherUsers = S.users.filter((u) => u.status !== "pending").sort((a, b) => (a.role === b.role ? 0 : a.role === "central" ? -1 : 1) || (a.name || "").localeCompare(b.name || ""));
    return `<div class="panel"><div class="panel-head"><h2>Account requests</h2>${pendingUsers.length ? `<span class="pill warn">${pendingUsers.length} waiting</span>` : ""}</div>
        ${pendingUsers.length ? `<div class="hits">${pendingUsers.map((u) => `<div class="hit"><span><b>${esc(u.name)}</b> <span class="muted">${esc(u.email)}</span> asks to join as <b>${esc(countryName(u.country))}</b></span>
          <span class="factions"><button class="btn small" data-act="user-delete" data-id="${esc(u.id)}" data-what="decline">Decline</button><button class="btn small primary" data-act="user-approve" data-id="${esc(u.id)}">${icon("check")} Approve</button></span></div>`).join("")}</div>` : emptyHint("No pending requests.", "Country Secretariat staff can request an account from the sign-in page.")}</div>
      <div class="panel"><h2>Create an account</h2>
        <form class="f" data-form="new-user"><div class="frow"><label class="fl">Full name<input type="text" name="name" id="nu-name" required maxlength="100"></label>
          <label class="fl">Email<input type="email" name="email" id="nu-email" required maxlength="160"></label>
          <label class="fl">Role<select name="role" id="nu-role"><option value="CENTRAL">Central Secretariat</option>${COUNTRIES.map(([c, n]) => `<option value="${c}">${n} Secretariat</option>`).join("")}</select></label></div>
          <p class="err" id="form-err" hidden></p>
          <div class="factions"><button class="btn primary" type="submit">Create account</button></div></form>
        ${S.newPw ? `<div class="note"><b>Temporary password for ${esc(S.newPw.name)}:</b> <code class="pw" id="new-pw">${esc(S.newPw.password)}</code> <button class="btn small" data-act="copy-pw">Copy</button>
          <span class="muted" style="display:block;margin-top:4px">Shown only once. Share it privately; they set their own password at first sign-in.</span></div>` : ""}</div>
      <div class="panel"><div class="panel-head"><h2>Accounts</h2><span class="muted">${otherUsers.length}</span></div>
        ${otherUsers.length ? `<div class="tablebox"><table class="rt accounts"><thead><tr><th>Person</th><th>Role</th><th>Status</th><th>Last sign-in</th><th></th></tr></thead><tbody>${otherUsers.map((u) => `<tr>
          <td><b>${esc(u.name)}</b><span class="sub">${esc(u.email)}</span></td>
          <td><select data-change="user-role" data-id="${esc(u.id)}" aria-label="Role of ${esc(u.name)}" ${u.id === S.uid ? "disabled" : ""}><option value="CENTRAL" ${u.role === "central" ? "selected" : ""}>Central Secretariat</option>${COUNTRIES.map(([c, n]) => `<option value="${c}" ${u.role === "country" && u.country === c ? "selected" : ""}>${n}${isHost(c) ? " (host)" : ""}</option>`).join("")}</select></td>
          <td><span class="pill ${u.status === "active" ? "good" : u.status === "disabled" ? "bad" : "warn"}">${u.status === "active" ? "Active" : u.status === "disabled" ? "Disabled" : esc(u.status)}</span></td>
          <td><span title="${u.lastLogin ? esc(fmtWhen(u.lastLogin)) : ""}">${u.lastLogin ? esc(fmtAgo(u.lastLogin)) : `<span class="muted">Never</span>`}</span></td>
          <td class="act">${u.id === S.uid ? `<span class="pill info">You</span>` : menu(`Actions for ${u.name}`, [
            ["Reset password", `data-act="user-reset" data-id="${esc(u.id)}"`, { icon: "key" }],
            [u.status === "disabled" ? "Enable account" : "Disable account", `data-act="user-toggle" data-id="${esc(u.id)}"`, { icon: u.status === "disabled" ? "check" : "x" }],
            ["Delete account", `data-act="user-delete" data-id="${esc(u.id)}"`, { icon: "trash", danger: true }]])}</td></tr>`).join("")}</tbody></table></div>` : ""}
        <div class="muted" style="font-size:.9rem">Central Secretariat accounts see the Central tab and can act for any country. Country Secretariat accounts manage only their own country; host countries also get the Host desk.</div></div>`;
  }
  function viewCentral() {
    const live = [...S.skills].sort((a, b) => (a.host || "").localeCompare(b.host || "") || (a.name || "").localeCompare(b.name || ""));
    const entries = [...S.entries].sort((a, b) => ((skillById(a.skillId) || {}).name || "").localeCompare((skillById(b.skillId) || {}).name || "") || a.country.localeCompare(b.country));
    if (!CENTRAL_SUBS.some(([k]) => k === S.sub.central)) S.sub.central = "overview";
    const sub = S.sub.central, pu = S.users.filter((u) => u.status === "pending").length, noSec = S.skills.filter((sk) => sk.status !== "Withdrawn" && isHost(sk.host) && !sk.sector).length;
    const pe = S.entries.filter((e) => decisionOf(e) === "Pending").length;
    const counts = { accounts: pu, sectors: noSec, demand: pe };
    let body = "";
    if (sub === "overview") {
      const todo = homeTodo().filter((t) => t.tone !== "live");
      const actSkills = S.skills.filter((s) => s.status !== "Withdrawn");
      body = `<section class="panel"><div class="panel-head"><h2>Needs attention</h2>${todo.length ? `<span class="pill warn">${todo.length}</span>` : ""}</div>
          ${todo.length ? `<ol class="todo">${todo.map((t) => `<li class="${t.tone}"><span class="ti">${icon(t.ic)}</span><div class="tt"><b>${esc(t.title)}</b><small>${esc(t.text)}</small></div><a class="btn" href="${esc(t.href)}">${esc(t.btn)}</a></li>`).join("")}</ol>` : `<div class="note good"><b>Nothing needs attention.</b> Account requests, sectors, TBD skills and entry decisions are all up to date.</div>`}</section>
        ${statCards([[actSkills.length, "Skills"], [actSkills.filter((s) => s.status === "Official").length, "Official Skills"], [actSkills.filter((s) => s.status === "TBD").length, "TBD"], [S.totals.entries, "Entries"], [S.totals.countries, "Countries entering"], [S.delegates.length, "Delegates"]])}
        ${stageStrip()}
        <div class="panel"><div class="panel-head"><h2>Exports</h2><span class="muted">CSV files for spreadsheets</span></div>
          <div class="filters"><a class="btn" href="/api/export/entries.csv">${icon("download")} Entries</a><a class="btn" href="/api/export/delegates.csv">${icon("download")} Delegations</a><a class="btn" href="/api/export/skills.csv">${icon("download")} Skills</a></div></div>
        ${formerHostsPanel()}
        <div class="panel"><h2>Delegations by country</h2>
          <div class="tablebox"><table class="fix"><thead><tr><th>Country</th>${roles().map((r) => `<th class="num">${esc(r.name)}</th>`).join("")}<th class="num">Total</th></tr></thead><tbody>
            ${COUNTRIES.map(([c, n]) => { const mine = S.delegates.filter((d) => d.country === c); return `<tr><td>${esc(n)}</td>${roles().map((r) => { const k = mine.filter((d) => d.role === r.id).length; return `<td class="num"${k > r.max ? ' style="color:var(--bad);font-weight:700"' : ""}>${k}/${esc(r.max)}</td>`; }).join("")}<td class="num"><b>${mine.length}</b></td></tr>`; }).join("")}
          </tbody></table></div>
          <div class="muted" style="font-size:.9rem">Use <b>Act for a country</b> in the account menu to open a country's delegation and see names.</div></div>`;
    } else if (sub === "settings") {
      body = `<div class="grid2">
        <div class="panel"><h2>Settings</h2>
          <form class="f" data-form="settings" data-track="1"><div class="frow">
            <label class="fl">Competition window opens<input type="date" name="windowStart" id="set-ws" value="${esc(S.settings.windowStart)}"></label>
            <label class="fl">Competition window closes<input type="date" name="windowEnd" id="set-we" value="${esc(S.settings.windowEnd)}"></label></div>
            <fieldset style="border:0;padding:0;margin:0;display:grid;gap:8px"><legend style="font-weight:600;margin-bottom:6px">Registration periods <span class="muted" style="font-weight:400">· Country Secretariats can add or update entries only while a stage is open</span></legend>
            ${STAGES.map((st) => `<div class="frow"><label class="fl">${st} opens<input type="date" name="${st}-open" id="reg-${st}-open" value="${esc((reg()[st] || {}).open)}"></label><label class="fl">${st} closes<input type="date" name="${st}-close" id="reg-${st}-close" value="${esc((reg()[st] || {}).close)}"></label></div>`).join("")}</fieldset>
            <fieldset style="border:0;padding:0;margin:0;display:grid;gap:8px"><legend style="font-weight:600;margin-bottom:6px">Minimum participation ${tip("rule")} <span class="muted" style="font-weight:400">· general rule for an Official Skill; skills below it are TBD</span></legend>
            <div class="frow"><label class="fl">Minimum competitors<input type="number" name="mpCompetitors" id="mp-c" min="1" max="500" required value="${esc(ruleNow().competitors)}"></label>
              <label class="fl">Minimum countries<input type="number" name="mpCountries" id="mp-n" min="1" max="${COUNTRIES.length}" required value="${esc(ruleNow().countries)}"></label>
              <label class="fl">In team skills, count<select name="mpTeamAs" id="mp-t"><option value="members" ${ruleNow().teamAs !== "team" ? "selected" : ""}>each team member as a competitor</option><option value="team" ${ruleNow().teamAs === "team" ? "selected" : ""}>each team as one competitor</option></select></label></div></fieldset>
            <fieldset style="border:0;padding:0;margin:0;display:grid;gap:6px"><legend style="font-weight:600;margin-bottom:6px">Host countries</legend>
            <div class="frow">${COUNTRIES.map(([c, n]) => `<label class="chk"><input type="checkbox" name="host" id="host-${c}" value="${c}" ${isHost(c) ? "checked" : ""}> ${n}</label>`).join("")}</div></fieldset>
            <div class="factions"><button class="btn primary" type="submit">Save settings</button></div></form></div>
        <div class="panel"><h2>Delegation registration</h2>
          <form class="f" data-form="roles" data-track="1">
            <div class="frow"><label class="fl">Registration opens<input type="date" name="dOpen" id="dl-open" value="${esc((S.settings.delegationReg || {}).open)}"></label>
              <label class="fl">Registration closes<input type="date" name="dClose" id="dl-close" value="${esc((S.settings.delegationReg || {}).close)}"></label></div>
            <div class="tablebox"><table><thead><tr><th>Role</th><th class="num">Places per country</th><th>Remove</th></tr></thead><tbody>
              ${roles().map((r, i) => { const used = S.delegates.filter((d) => d.role === r.id).length; return `<tr><td><input type="hidden" name="rid-${i}" value="${esc(r.id)}"><input type="text" name="rname-${i}" id="rname-${i}" maxlength="60" value="${esc(r.name)}" aria-label="Role name" style="width:100%"></td>
                <td><input type="number" name="rmax-${i}" id="rmax-${i}" min="0" max="200" value="${esc(r.max)}" aria-label="Places" style="width:90px"></td>
                <td>${used ? `<span class="muted">${used} registered</span>` : `<label class="chk"><input type="checkbox" name="rdel-${i}" id="rdel-${i}"> Remove</label>`}</td></tr>`; }).join("")}
              ${[0, 1].map((k) => `<tr><td><input type="text" name="new-${k}" id="rnew-${k}" maxlength="60" placeholder="New role, e.g. Interpreter" aria-label="New role name" style="width:100%"></td><td><input type="number" name="newmax-${k}" id="rnewmax-${k}" min="0" max="200" placeholder="0" aria-label="Places" style="width:90px"></td><td></td></tr>`).join("")}
            </tbody></table></div>
            <input type="hidden" name="rcount" value="${roles().length}">
            <p class="muted" style="margin:0;font-size:.9rem">A role with people registered can't be removed; ask the countries to remove them first. Lowering a number below what a country already registered flags it on their page.</p>
            <div class="factions"><button class="btn primary" type="submit">Save delegation settings</button></div></form></div>
      </div>
      <div class="panel"><div class="panel-head"><h2>Event logo</h2><span class="muted">Shown at the top left of every page and on the sign-in page</span></div>
        <div class="logo-preview"><img src="${logoSrc()}" alt="Current event logo"><span>WorldSkills ASEAN 2027</span></div>
        <form class="f" data-form="logo"><div class="frow"><label class="fl">New logo <small>PNG, JPG or WEBP, up to 2 MB. Use a white or light logo with a transparent background, at least 96 px tall, as it sits on the navy bar.</small><input type="file" name="file" id="logo-file" accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" required></label></div>
          <p class="err" id="form-err" hidden></p>
          <div class="factions">${(S.settings.branding || {}).logoId ? `<button type="button" class="btn" data-act="logo-reset">Restore default logo</button>` : ""}<button class="btn primary" type="submit">Upload logo</button></div></form></div>`;
    } else if (sub === "accounts") body = accountsPanel();
    else if (sub === "sectors") body = formerHostsPanel() + sectorsPanel();
    else if (sub === "demand") body = `
      <div class="panel"><div class="panel-head"><h2>Demand vs capacity</h2><span class="muted">Active entries exclude Withdrawn and Reserve · General rule: ${esc(ruleText(ruleNow()))}</span></div>
        ${live.length ? `<div class="tablebox"><table class="rt"><thead><tr><th>Host</th><th>Skill</th><th class="num">Min</th><th class="num">Max</th><th class="num">Entries</th><th class="num">Countries</th><th class="num">Accepted</th><th>General rule ${tip("rule")}</th><th>Against min/max ${tip("against")}</th><th>Rule to apply</th><th>Status ${tip("status")}</th></tr></thead><tbody>
          ${live.map((s) => { const d = demand(s), gr = entryRule(s); return `<tr class="click" data-act="open-skill" data-id="${esc(s.id)}" tabindex="0"><td><span class="host">${esc(s.host)}</span></td><td><b>${esc(s.name)}</b></td><td class="num">${d.min || "—"}</td><td class="num">${d.max || "—"}</td><td class="num">${d.n}</td><td class="num">${d.countries}</td><td class="num">${d.accepted}${d.min ? `/${d.min}` : ""}</td><td>${rulePill(gr)}</td><td><span class="pill ${d.cls}">${esc(d.label)}</span></td><td>${esc(d.rule)}</td><td>${statusPill(s.status)}${formerHostPill(s)}${d.hint ? `<span class="sub">${esc(d.hint)}</span>` : ""}</td></tr>`; }).join("")}
          </tbody></table></div>` : `<div class="empty">No skills yet.</div>`}</div>
      <div class="panel"><div class="panel-head"><h2>Entry decisions</h2><span class="muted">Set each entry's decision; edit an entry to change its stage</span></div>
        ${entries.length ? entryTable(entries, { showSkill: true, decide: true }) : emptyHint("No entries yet.", "Country Secretariats add them from their Entries page while a registration stage is open.")}</div>`;
    else body = `<div class="panel"><h2>Activity log</h2>
        ${S.log.length ? `<div class="tablebox"><table class="rt"><thead><tr><th>When</th><th>Who</th><th>As</th><th>What</th></tr></thead><tbody>${S.log.map((l) => `<tr><td class="num" style="white-space:nowrap">${fmtWhen(l.at)}</td><td>${esc(nameOf(l.by))}</td><td>${esc(asLabel(l.as))}</td><td><b>${esc(l.action)}</b> <span class="muted">${esc(l.detail)}</span></td></tr>`).join("")}</tbody></table></div>` : emptyHint("No activity yet.", "Every change made in the registry is listed here.")}</div>`;
    return `<div class="pagehead"><div><h1>Central Secretariat</h1><p class="muted">${esc({ overview: "What needs attention, the figures and the exports.", settings: "Dates, the minimum participation rule, host countries, delegation places and the event logo.", accounts: "Account requests and every Secretariat account.", sectors: "The sector of each skill, used by the registration round.", demand: "Entries against each skill's minimum and maximum, and every entry's decision.", log: "Every change made in the registry." }[sub])}</p></div></div>
      ${subnav("central", CENTRAL_SUBS.map(([k, l]) => [k, l, counts[k] || ""]), "Central sections")}
      ${body}`;
  }

  /* ---------- modal & forms ---------- */
  function openModal(html) { const m = $("#modal"), was = m.hidden; m.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-t">${html}</div>`; m.hidden = false; const h = m.querySelector(".sheet-head h2"); if (h) h.id = "sheet-t"; enhance(m); if (was) { const f = m.querySelector("input:not([type=hidden]), select, textarea") || m.querySelector(".x"); if (f) f.focus({ preventScroll: true }); } }
  function closeModal() { const m = $("#modal"); m.hidden = true; m.innerHTML = ""; S.openSkill = null; S.pendingDel = null; if (S.deferred) setTimeout(scheduleRefresh, 0); }
  function formSheet(title, sub, body) {
    S.openSkill = null;
    openModal(`<div class="sheet-head"><div><h2>${esc(title)}</h2>${sub ? `<span style="color:var(--band-muted)">${esc(sub)}</span>` : ""}</div><button class="x" data-act="close" aria-label="Close">${icon("x")}<span>Close</span></button></div><div class="sheet-body">${body}</div>`);
    const first = $("#modal input, #modal select, #modal textarea"); if (first) first.focus();
  }
  const opt = (list, cur) => list.map((v) => `<option ${v === cur ? "selected" : ""}>${esc(v)}</option>`).join("");

  function skillForm(sk) {
    const isNew = !sk; sk = sk || { host: myCountry(), status: "Proposed", type: "Individual", open: true };
    const statuses = S.isCentral ? SKILL_STATUS : (sk.status === "Proposed" || sk.status === "Withdrawn" ? ["Proposed", "Withdrawn"] : [sk.status, "Withdrawn"]);
    formSheet(isNew ? "Add skill" : "Edit skill", countryName(sk.host), `<form class="f" data-form="skill" data-id="${esc(sk.id || "")}">
      <input type="hidden" name="host" value="${esc(sk.host)}">
      <label class="fl">Skill name<input type="text" name="name" id="sk-name" required maxlength="80" value="${esc(sk.name)}"></label>
      <div class="frow"><label class="fl">Type<select name="type" id="sk-type">${opt(["Individual", "Team"], sk.type)}</select></label>
        <label class="fl">Team size <small>team skills only</small><input type="number" min="2" max="10" name="teamSize" id="sk-team" value="${esc(sk.teamSize)}"></label>
        <label class="fl">Status<select name="status" id="sk-status">${opt(statuses, sk.status)}</select></label></div>
      <p class="muted" style="margin:0;font-size:.9rem">${SKILL_STATUS.map((st) => `<b>${st}</b>: ${esc(STATUS_HELP[st])}`).join(" ")}${S.isCentral ? "" : " Only the Central Secretariat sets Official or Demo Skill."}</p>
      <div class="frow"><label class="fl">City<input type="text" name="city" id="sk-city" maxlength="60" value="${esc(sk.city)}"></label><label class="fl">Venue<input type="text" name="venue" id="sk-venue" maxlength="120" value="${esc(sk.venue)}"></label></div>
      <div class="frow"><label class="fl">Competition start (C1)<input type="date" name="c1" id="sk-c1" value="${esc(sk.c1)}" min="${esc(S.settings.windowStart)}" max="${esc(S.settings.windowEnd)}"></label>
        <label class="fl">Competition end (C3)<input type="date" name="c3" id="sk-c3" value="${esc(sk.c3)}" min="${esc(S.settings.windowStart)}" max="${esc(S.settings.windowEnd)}"></label></div>
      <div class="frow"><label class="fl">Workstations available<input type="number" min="0" max="500" name="workstations" id="sk-ws" value="${esc(sk.workstations)}"></label>
        <label class="fl">Minimum entries <small>${sk.type === "Team" ? "teams" : "competitors or teams"}</small><input type="number" min="0" max="500" name="min" id="sk-min" value="${esc(sk.min)}"></label>
        <label class="fl">Maximum entries<input type="number" min="0" max="500" name="max" id="sk-max" value="${esc(sk.max)}"></label></div>
      <div class="frow"><label class="fl">Infrastructure list<select name="infra" id="sk-infra">${opt(["", "Ready", "In progress", "Not started"], sk.infra || "")}</select></label>
        <label class="fl">Consumables provided by host<select name="consumables" id="sk-cons">${opt(["", "Yes", "Partly", "No"], sk.consumables || "")}</select></label></div>
      <div class="frow"><label class="fl">Technical lead <small>name, email</small><input type="text" name="techLead" id="sk-tl" maxlength="120" value="${esc(sk.techLead)}"></label>
        <label class="fl">Workshop manager <small>name, email</small><input type="text" name="workshopManager" id="sk-wm" maxlength="120" value="${esc(sk.workshopManager)}"></label></div>
      <label class="fl">Technical gaps<textarea name="gaps" id="sk-gaps" maxlength="600">${esc(sk.gaps)}</textarea></label>
      <label class="fl">Notes<textarea name="notes" id="sk-notes" maxlength="600">${esc(sk.notes)}</textarea></label>
      ${S.isCentral ? `<label class="chk"><input type="checkbox" name="open" id="sk-open" ${sk.open !== false ? "checked" : ""}> Open for entries</label>` : ""}
      <p class="err" id="form-err" hidden></p>
      <div class="factions"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary" type="submit">${isNew ? "Add skill" : "Save skill"}</button></div></form>`);
  }
  function entryForm(e, skillId) {
    const c = e ? e.country : myCountry(); const isNew = !e; const cur = currentStage();
    if (isNew && !cur) { toast("Registration is closed. New entries can be added only while a registration stage is open."); return; }
    if (!isNew && !S.isCentral && !cur) { toast("Registration is closed. Entries can be changed only while a registration stage is open."); return; }
    e = e || { skillId: skillId || "", stage: cur || "Interest", decision: "Pending" };
    const open = S.skills.filter((s) => (s.open !== false && s.status !== "Withdrawn") || s.id === e.skillId).sort((a, b) => (a.host || "").localeCompare(b.host || "") || (a.name || "").localeCompare(b.name || ""));
    const hosts = [...new Set(open.map((s) => s.host))];
    // The stage is never chosen by hand: a new entry takes the stage now open; an edit during a later stage moves the entry forward to it.
    const stageNow = isNew ? cur : (cur && STAGES.indexOf(cur) > STAGES.indexOf(e.stage || "Interest") ? cur : (e.stage || "Interest"));
    formSheet(isNew ? "Add entry" : "Edit entry", countryName(c), `<form class="f" data-form="entry" data-id="${esc(e.id || "")}">
      <input type="hidden" name="country" value="${esc(c)}">
      <label class="fl">Skill<select name="skillId" id="en-skill" required ${isNew ? "" : "disabled"}><option value="">Choose a skill…</option>
        ${hosts.map((h) => `<optgroup label="${esc(countryName(h))}">${open.filter((s) => s.host === h).map((s) => { const d = demand(s); return `<option value="${esc(s.id)}" ${s.id === e.skillId ? "selected" : ""}>${esc(s.name)}${d.left !== null ? ` · ${d.left >= 0 ? d.left + " places left" : "over capacity"}` : ""}</option>`; }).join("")}</optgroup>`).join("")}</select></label>
      ${!isNew ? `<input type="hidden" name="skillId" value="${esc(e.skillId)}">` : ""}
      <div class="note"><b>Stage: ${esc(stageNow)}</b>${!isNew && stageNow !== e.stage ? ` (moves from ${esc(e.stage)} when you save)` : ""}${cur ? ` · open until ${fmtDate(reg()[cur].close)}` : " · registration closed"}. <span class="muted">${esc(STAGE_HELP[stageNow])}</span></div>
      ${S.isCentral && !isNew ? `<label class="fl">Decision<select name="decision" id="en-dec">${opt(DECISIONS, decisionOf(e))}</select></label>` : ""}
      <label class="fl">Competitor name(s) <small>For a team, separate names with commas. Required at the Definitive stage.</small><input type="text" name="competitors" id="en-comp" maxlength="200" value="${esc(e.competitors)}"></label>
      <label class="fl">Expert name <small>Required at the Definitive stage.</small><input type="text" name="expert" id="en-exp" maxlength="100" value="${esc(e.expert)}"></label>
      <label class="fl">Notes<textarea name="notes" id="en-notes" maxlength="500">${esc(e.notes)}</textarea></label>
      <p class="muted" style="margin:0;font-size:.9rem">Collect only what the registration needs. Competitor names are visible to your country, the host of this skill, and the Central Secretariat.</p>
      <p class="err" id="form-err" hidden></p>
      <div class="factions"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary" type="submit">${isNew ? "Add entry" : "Save entry"}</button></div></form>`);
  }
  function delegateForm(d, roleId) {
    const isNew = !d; const c = d ? d.country : myCountry();
    if (!S.isCentral && !delegOpen()) { toast("Delegation registration is closed."); return; }
    d = d || { role: roleId, country: c };
    formSheet(isNew ? `Add ${roleName(d.role)}` : `Edit ${roleName(d.role)}`, countryName(c), `<form class="f" data-form="delegate" data-id="${esc(d.id || "")}">
      <input type="hidden" name="country" value="${esc(c)}"><input type="hidden" name="role" value="${esc(d.role)}">
      <label class="fl">Full name<input type="text" name="name" id="dg-name" required maxlength="100" value="${esc(d.name)}"></label>
      <label class="fl">Position and organisation<input type="text" name="position" id="dg-pos" maxlength="150" value="${esc(d.position)}"></label>
      <div class="frow"><label class="fl">Email<input type="text" name="email" id="dg-email" maxlength="120" value="${esc(d.email)}"></label><label class="fl">Phone<input type="text" name="phone" id="dg-phone" maxlength="40" value="${esc(d.phone)}"></label></div>
      <label class="fl">Notes<textarea name="notes" id="dg-notes" maxlength="400">${esc(d.notes)}</textarea></label>
      <p class="muted" style="margin:0;font-size:.9rem">Visible to your country's secretariat and the Central Secretariat.</p>
      <p class="err" id="form-err" hidden></p>
      <div class="factions"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary" type="submit">${isNew ? "Add" : "Save"}</button></div></form>`);
  }
  function hostForm(c) {
    const h = S.hosts[c] || {};
    formSheet("Host information", countryName(c), `<form class="f" data-form="host" data-id="${esc(c)}">
      <label class="fl">Host Secretariat contact <small>name and position</small><input type="text" name="contact" id="ho-contact" maxlength="120" value="${esc(h.contact)}"></label>
      <div class="frow"><label class="fl">Email<input type="text" name="email" id="ho-email" maxlength="120" value="${esc(h.email)}"></label><label class="fl">Phone<input type="text" name="phone" id="ho-phone" maxlength="40" value="${esc(h.phone)}"></label></div>
      <label class="fl">Host cities<input type="text" name="cities" id="ho-cities" maxlength="120" value="${esc(h.cities)}"></label>
      <label class="fl">Announcement <small>shown to all secretariats</small><textarea name="announcement" id="ho-ann" maxlength="600">${esc(h.announcement)}</textarea></label>
      <div class="factions"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary" type="submit">Save</button></div></form>`);
  }
  function uploadForm(scope, id) {
    const where = scope === "skill" ? (skillById(id) || {}).name : scope === "host" ? countryName(id) + " host" : "entry";
    formSheet("Upload document", where, `<form class="f" data-form="upload" data-scope="${esc(scope)}" data-id="${esc(id)}">
      <label class="fl">Document type<select name="kind" id="up-kind">${opt(DOC_KINDS[scope], "")}</select></label>
      <label class="fl">Title <small>optional; defaults to the file name</small><input type="text" name="title" id="up-title" maxlength="120"></label>
      <label class="fl">File <small>PDF, image, CSV or text, up to 20 MB. Save Word or Excel files as PDF first.</small><input type="file" name="file" id="up-file" accept="${ACCEPT}" required></label>
      <p class="err" id="form-err" hidden></p>
      <div class="factions"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary" type="submit" id="up-go">Upload</button></div></form>`);
  }
  function entryDocsSheet(id) {
    const e = S.entries.find((x) => x.id === id); if (!e) return;
    const sk = skillById(e.skillId) || {}; const ed = canEditEntry(e);
    formSheet("Entry documents", `${countryName(e.country)} · ${sk.name || ""}`, `<div class="panel"><div class="panel-head"><h3>${esc(e.competitors || "Competitor TBC")}</h3>${ed ? `<button class="btn small" data-act="upload" data-scope="entry" data-id="${esc(e.id)}">Upload</button>` : ""}</div>${docList(e.docs, "entry", e.id, ed)}</div>`);
  }
  function formErr(msg) { const p = $("#form-err"); if (p) { p.textContent = msg; p.hidden = false; } }

  async function onSubmit(form) {
    const fd = new FormData(form), kind = form.dataset.form, id = form.dataset.id;
    if (kind.startsWith("m-")) return meetingSubmit(form, kind, fd);
    const v = (k) => String(fd.get(k) || "").trim();
    const n = (k) => (v(k) === "" ? "" : Number(v(k)));
    const btn = form.querySelector('button[type="submit"]');
    const hold = async (p) => { if (btn) btn.disabled = true; try { return await p; } finally { if (btn) btn.disabled = false; } };
    if (kind === "login") {
      const ok = await hold(api("POST", "/api/auth/login", { email: v("email"), password: String(fd.get("password") || "") }, "", { auth: true }));
      if (ok) startLive();
      return;
    }
    if (kind === "signup") {
      if (String(fd.get("password") || "").length < 10) return fieldErr(form, "password", "Use a password of at least 10 characters.");
      const ok = await hold(api("POST", "/api/auth/register", { name: v("name"), email: v("email"), password: String(fd.get("password") || ""), country: v("country") }, "Request sent to the Central Secretariat", { auth: true }));
      if (ok) startLive();
      return;
    }
    if (kind === "password") {
      if (String(fd.get("next") || "").length < 10) return fieldErr(form, "next", "Use a password of at least 10 characters.");
      if (fd.get("next") !== fd.get("again")) return fieldErr(form, "again", "The new passwords don't match.");
      if (await hold(api("POST", "/api/auth/password", { current: String(fd.get("current") || ""), next: String(fd.get("next") || "") }, "Password changed"))) { S.pwPrompted = true; closeModal(); render(); }
      return;
    }
    if (kind === "new-user") {
      const r = v("role");
      const res = await hold(api("POST", "/api/users", { name: v("name"), email: v("email"), role: r === "CENTRAL" ? "central" : "country", country: r === "CENTRAL" ? "" : r }, "Account created"));
      if (res) { S.newPw = { name: v("name"), password: res.password }; render(); }
      return;
    }
    if (kind === "logo") {
      const file = fd.get("file"); if (!file || !file.size) return fieldErr(form, "file", "Choose an image file.");
      const ext = (file.name.split(".").pop() || "").toLowerCase();
      const type = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" }[ext];
      if (!type) return fieldErr(form, "file", "Use a PNG, JPG or WEBP image.");
      if (file.size > 2 * 1024 * 1024) return fieldErr(form, "file", "The logo is over 2 MB. Export a smaller version and try again.");
      if (await hold(api("POST", `/api/branding/logo?${new URLSearchParams({ name: file.name })}`, file, "Event logo updated", { raw: true, type }))) { form.reset(); syncLogo(); }
      return;
    }
    if (kind === "sectors") {
      const skills = {};
      for (const sel of form.querySelectorAll("select[data-skill]")) { const sk = skillById(sel.dataset.skill); if (sk && (sk.sector || "") !== sel.value) skills[sk.id] = sel.value; }
      if (!Object.keys(skills).length) { S.dirty = null; updateDirty(); toast("No changes to save."); return; }
      if (await hold(api("PUT", "/api/settings/sectors", { skills }, "Sectors saved"))) { S.dirty = null; render(true); }
      return;
    }
    if (kind === "settings") {
      const hosts = fd.getAll("host");
      if (v("windowStart") && v("windowEnd") && v("windowEnd") < v("windowStart")) return fieldErr(form, "windowEnd", "The window must close after it opens.");
      const registration = {};
      for (const st of STAGES) {
        const o = v(st + "-open"), c = v(st + "-close");
        if (o && !c) return fieldErr(form, st + "-close", `Set the closing date of the ${st} stage too, or clear both.`);
        if (!o && c) return fieldErr(form, st + "-open", `Set the opening date of the ${st} stage too, or clear both.`);
        if (o && c && c < o) return fieldErr(form, st + "-close", `The ${st} stage must close after it opens.`);
        registration[st] = { open: o, close: c };
      }
      for (const [k, max] of [["mpCompetitors", 500], ["mpCountries", COUNTRIES.length]]) { const x = Number(v(k)); if (!Number.isInteger(x) || x < 1 || x > max) return fieldErr(form, k, `Enter a whole number from 1 to ${max}.`); }
      if (await hold(api("PUT", "/api/settings", { windowStart: v("windowStart"), windowEnd: v("windowEnd"), hostCountries: hosts, registration, minParticipation: { competitors: Number(v("mpCompetitors")), countries: Number(v("mpCountries")), teamAs: v("mpTeamAs") } }, "Settings saved"))) { S.dirty = null; render(true); }
      return;
    }
    if (kind === "skill") {
      const data = { host: v("host"), name: v("name"), type: v("type"), teamSize: v("type") === "Team" ? n("teamSize") : "", status: v("status") || "Proposed", city: v("city"), venue: v("venue"),
        c1: v("c1"), c3: v("c3"), workstations: n("workstations"), min: n("min"), max: n("max"), infra: v("infra"), consumables: v("consumables"),
        techLead: v("techLead"), workshopManager: v("workshopManager"), gaps: v("gaps"), notes: v("notes") };
      if (!data.name) return fieldErr(form, "name", "Enter the skill name.");
      if (data.min !== "" && data.max !== "" && data.min > data.max) return fieldErr(form, "min", "Minimum entries can't be more than the maximum.");
      if (data.max !== "" && data.workstations !== "" && data.max > data.workstations) return fieldErr(form, "max", "Maximum entries can't be more than the workstations available.");
      if (data.c1 && data.c3 && data.c3 < data.c1) return fieldErr(form, "c3", "C3 must be on or after C1.");
      if (S.isCentral) data.open = fd.get("open") === "on";
      const res = await hold(api(id ? "PUT" : "POST", id ? `/api/skills/${encodeURIComponent(id)}` : "/api/skills", data, id ? "Skill saved" : "Skill added"));
      if (res) { closeModal(); render(); if (res.note) toast("Note: " + res.note); }
      return;
    }
    if (kind === "entry") {
      const skillId = v("skillId"); if (!skillId) return fieldErr(form, "skillId", "Choose a skill.");
      const country = v("country");
      if (!id && S.entries.some((x) => x.skillId === skillId && x.country === country && decisionOf(x) !== "Withdrawn") && !confirmTwo(form)) return formErr("Your country already has an entry in this skill. A second entry is allowed only if the skill is below its minimum or the OCM approves it. Select Add entry again to add it anyway.");
      const body = { skillId, country, competitors: v("competitors"), expert: v("expert"), notes: v("notes") };
      if (S.isCentral && id && v("decision")) body.decision = v("decision");
      const res = await hold(api(id ? "PUT" : "POST", id ? `/api/entries/${encodeURIComponent(id)}` : "/api/entries", body, id ? "Entry saved" : "Entry added"));
      if (res) { closeModal(); render(); }
      return;
    }
    if (kind === "delegate") {
      if (!v("name")) return fieldErr(form, "name", "Enter the full name.");
      if (v("email") && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v("email"))) return fieldErr(form, "email", "Check the email address: it should look like name@example.org.");
      const body = { country: v("country"), role: v("role"), name: v("name"), position: v("position"), email: v("email"), phone: v("phone"), notes: v("notes") };
      const res = await hold(api(id ? "PUT" : "POST", id ? `/api/delegates/${encodeURIComponent(id)}` : "/api/delegates", body, id ? "Saved" : `${roleName(v("role"))} added`));
      if (res) { closeModal(); render(); }
      return;
    }
    if (kind === "roles") {
      const out = [], count = Number(v("rcount")) || 0;
      for (let i = 0; i < count; i++) {
        if (fd.get("rdel-" + i) === "on") continue;
        out.push({ id: v("rid-" + i), name: v("rname-" + i), max: Number(v("rmax-" + i)) });
      }
      for (const k of [0, 1]) { const name = v("new-" + k); if (name) out.push({ name, max: Number(v("newmax-" + k) || 0) }); }
      if (v("dOpen") && v("dClose") && v("dClose") < v("dOpen")) return fieldErr(form, "dClose", "Registration must close after it opens.");
      if (await hold(api("PUT", "/api/settings/delegation", { roles: out, delegationReg: { open: v("dOpen"), close: v("dClose") } }, "Delegation settings saved"))) { S.dirty = null; render(true); }
      return;
    }
    if (kind === "host") {
      const res = await hold(api("PUT", `/api/hosts/${encodeURIComponent(id)}`, { contact: v("contact"), email: v("email"), phone: v("phone"), cities: v("cities"), announcement: v("announcement") }, "Host information saved"));
      if (res) { closeModal(); render(); }
      return;
    }
    if (kind === "upload") {
      const file = fd.get("file"); if (!file || !file.size) return fieldErr(form, "file", "Choose a file.");
      const ext = (file.name.split(".").pop() || "").toLowerCase(); const type = TYPE_BY_EXT[ext];
      if (!type) return fieldErr(form, "file", "This file type isn't supported. Save it as PDF and upload again.");
      if (file.size > 20 * 1024 * 1024) return fieldErr(form, "file", "The file is over 20 MB. Compress it or split it.");
      const scope = form.dataset.scope;
      const qs = new URLSearchParams({ scope, target: id, kind: v("kind"), name: v("title") || file.name });
      btn.textContent = "Uploading…";
      const res = await hold(api("POST", `/api/files?${qs}`, file, "Document uploaded", { raw: true, type }));
      btn.textContent = "Upload";
      if (res) { closeModal(); if (scope === "skill") S.openSkill = id; render(); if (scope === "entry") entryDocsSheet(id); }
    }
  }
  function confirmTwo(form) { if (form.dataset.confirmed === "1") return true; form.dataset.confirmed = "1"; return false; }

  async function removeDoc(key) {
    const [scope, id, fileId] = key.split("|"); S.pendingDel = null;
    await api("DELETE", `/api/files/${encodeURIComponent(fileId)}`, undefined, "Document removed");
    if (scope === "entry") entryDocsSheet(id); else render();
  }
  function passwordForm(forced) {
    formSheet("Change password", forced ? "Set your own password before you continue" : S.me.email, `<form class="f" data-form="password">
      <label class="fl">Current password${forced ? " <small>the temporary password you were given</small>" : ""}<input type="password" name="current" id="pw-cur" required autocomplete="current-password"></label>
      <label class="fl">New password <small>at least 10 characters</small><input type="password" name="next" id="pw-new" required minlength="10" autocomplete="new-password"></label>
      <label class="fl">Repeat new password<input type="password" name="again" id="pw-again" required minlength="10" autocomplete="new-password"></label>
      <p class="err" id="form-err" hidden></p>
      <div class="factions">${forced ? "" : `<button type="button" class="btn" data-act="close">Cancel</button>`}<button class="btn primary" type="submit">Change password</button></div></form>`);
  }

  /* ---- Meetings: roll call and voting ---- */
  const M_DECISION = { approved: "Approved", not_approved: "Not approved", deferred: "Deferred", noted: "Noted" };
  const M_ICON = { yes: "✓", abstain: "–", no: "✕" };
  const M_ORDER = ["yes", "abstain", "no"];
  // the voting cards raised in the room: green affirmative, yellow abstain, red negative
  const VOTE_CARD = { yes: "/cards/approve.jpg", abstain: "/cards/abstain.jpg", no: "/cards/disapprove.jpg" };
  const M_REMARKS = { optional: "Optional", required_dissent: "Required when abstaining or voting against", off: "No remarks" };
  const M_SETS = { approve: { label: "Approve / Abstain / Disapprove", options: { yes: "Approve", abstain: "Abstain", no: "Disapprove" } },
    accept: { label: "Accept / Abstain / Do not accept", options: { yes: "Accept", abstain: "Abstain", no: "Do not accept" } }, none: { label: "For information (no vote)", options: {} } };
  const M = { drafts: {}, rdrafts: {}, roundId: null, rgroup: "", pgroup: "skill", offId: null, open: new Set(), editing: {}, tab: "attendance", id: null, preview: null, previewCode: "", lastOpen: undefined };
  const liveMeeting = () => S.meetings.find((m) => m.status === "live") || null;
  // A vote or answer picked but not sent only lasts while its item (or skill) is open:
  // after a close or a reset, nothing picked earlier shows up again.
  function mPruneDrafts() {
    const openIds = new Set(), current = new Set();
    for (const m of S.meetings) for (const a of m.agenda || []) { if (a.status === "open") openIds.add(a.id); if (a.status === "open" && a.current) current.add(a.current); }
    for (const id of Object.keys(M.drafts)) if (!openIds.has(id)) { delete M.drafts[id]; delete M.editing[id]; }
    for (const id of Object.keys(M.rdrafts)) if (!current.has(id)) { delete M.rdrafts[id]; delete M.editing["r:" + id]; }
  }
  const canMeet = () => !!(S.me && S.me.status === "active" && (S.isCentral || member()));
  const mTime = (t) => (t ? `${String(new Date(t).getHours()).padStart(2, "0")}:${String(new Date(t).getMinutes()).padStart(2, "0")}` : "");
  const mPct = (n, d) => (d ? Math.round((n / d) * 100) : 0);
  const mStatusPill = (m) => m.status === "live" ? `<span class="pill live">In session</span>` : m.status === "closed" ? `<span class="pill">Closed</span>` : `<span class="pill info">Upcoming</span>`;
  const mWhen = (m) => [m.date, m.venue].filter(Boolean).map(esc).join(" · ");
  function mItemPill(a) {
    if (isRound(a)) return a.status === "open" ? `<span class="pill live">Registration open</span>` : a.confirmed ? `<span class="pill good">Entries created</span>` : a.status === "closed" ? `<span class="pill">Round finished</span>` : `<span class="pill info">Registration round</span>`;
    if (a.status === "open") return `<span class="pill live">${a.choiceSet === "none" ? "Under discussion" : "Voting open"}</span>`;
    if (a.status === "closed") return a.decision ? mDecisionPill(a.decision) : `<span class="pill">${a.choiceSet === "none" ? "Done" : "Voting closed"}</span>`;
    return a.choiceSet === "none" ? `<span class="pill info">For information</span>` : `<span class="pill">Upcoming</span>`;
  }
  const mDecisionPill = (d) => `<span class="pill ${d === "approved" ? "good" : d === "not_approved" ? "bad" : d === "deferred" ? "warn" : "info"}">${M_DECISION[d]}</span>`;
  function mTally(a) {
    const t = a.tally, o = a.options, max = Math.max(1, t.yes + t.abstain + t.no);
    return `<div class="tally">${M_ORDER.map((k) => `<div class="bar ${k}"><span>${esc(o[k])}</span><div class="t"><i style="width:${mPct(t[k], max)}%"></i></div><b class="num">${t[k]}</b></div>`).join("")}</div>`;
  }
  function mIndicative(a) {
    const t = a.tally; if (!t) return "";
    const o = a.options, by = "of votes cast, abstentions excluded";
    if (t.yes > t.no) return `Majority ${esc(o.yes.toLowerCase())} (${by})`;
    if (t.no > t.yes) return `Majority ${esc(o.no.toLowerCase())} (${by})`;
    return t.yes ? "Tied" : "No votes for or against";
  }
  function mVotesTable(m, a) {
    return `<div class="tablebox"><table><thead><tr><th></th><th>Country</th><th>Vote</th><th>Remarks</th></tr></thead><tbody>${COUNTRIES.map(([c, n]) => {
      const v = (a.votes || {})[c], at = (m.attendance || {})[c] || {};
      return `<tr><td><span class="cc">${c}</span></td><td>${esc(n)}${v ? `<span class="sub">${esc(nameOf(v.by))} · ${mTime(v.at)}</span>` : ""}</td>
        <td>${v ? `<span class="pill ${v.choice}">${M_ICON[v.choice]} ${esc(a.options[v.choice])}</span>` : `<span class="muted">${at.present ? "No vote" : m.me ? "—" : "Absent"}</span>`}</td>
        <td>${v && v.remarks ? `<span class="remark">“${esc(v.remarks)}”</span>` : `<span class="muted">—</span>`}</td></tr>`; }).join("")}</tbody></table></div>`;
  }

  /* country: one card for the action needed now */
  function viewMeetingsCountry() {
    const live = liveMeeting();
    const others = S.meetings.filter((m) => m !== live);
    const upcoming = others.filter((m) => m.status === "upcoming"), past = others.filter((m) => m.status === "closed");
    let top;
    if (live) top = mFocus(live);
    else top = `<div class="focus-wrap"><section class="focus calm"><div class="f-eyebrow">Organizing Committee</div><h1 class="f-title">No meeting in session</h1>
      <p class="muted">When the Central Secretariat starts a meeting, it appears here and this page updates by itself.</p>
      ${upcoming.length ? `<div class="mini" style="text-align:left;margin-top:18px;padding:0">${upcoming.map((m) => `<li><span class="t"><b>${esc(m.title)}</b>${mWhen(m) ? `<small class="muted">${mWhen(m)}</small>` : ""}</span>${mStatusPill(m)}</li>`).join("")}</div>` : ""}</section></div>`;
    const pastHtml = past.length ? `<div class="focus-wrap"><h2 style="margin-top:6px">Past meetings</h2>${past.map((m) => mDrawer("past-" + m.id, esc(m.title), m.agenda.filter((a) => a.choiceSet !== "none").length + " votes",
      `<ul class="mini">${m.agenda.map((a) => `<li><span class="no">${a.no}</span><span class="t">${esc(a.title)}${a.myVote ? `<small>Your vote: ${esc(a.options[a.myVote.choice])}${a.myVote.remarks ? ` · “${esc(a.myVote.remarks)}”` : ""}</small>` : ""}${a.tally ? `<small>${M_ORDER.map((k) => `${esc(a.options[k])} ${a.tally[k]}`).join(" · ")}</small>` : ""}</span>${mItemPill(a)}</li>`).join("")}</ul>`)).join("")}</div>` : "";
    return top + pastHtml;
  }
  function mDrawer(key, label, count, inner) {
    const on = M.open.has(key);
    return `<section class="drawer"><button class="drawer-h" data-act="m-toggle" data-id="${esc(key)}" aria-expanded="${on}"><span>${label}</span><span class="count">${esc(count)}</span><span class="spacer"></span><span class="muted">${on ? "▴" : "▾"}</span></button>${on ? inner : ""}</section>`;
  }
  function mFocus(m) {
    const me = (m.attendance || {})[m.me] || {}, set = m.settings;
    const byId = (id) => m.agenda.find((a) => a.id === id);
    const open = byId(m.focus.openId), last = byId(m.focus.lastClosedId), n = m.agendaCount;
    let card;
    if (!me.present && m.attendanceOpen) card = mCardCheckin(m, me);
    else if (isRound(open)) card = mCardRound(m, open, me);
    else if (isOff(open)) card = mCardOfficials(m, open);
    else if (open && open.choiceSet !== "none" && !me.present) card = mCardNotPresent(open);
    else if (open && open.choiceSet !== "none") card = open.myVote && !M.editing[open.id] ? mCardVoted(m, open) : mCardVote(m, open);
    else if (open) card = `<section class="focus">${mHead("Now discussing", open, true)}${open.description ? `<p class="muted">${esc(open.description)}</p>` : ""}<div class="note">No vote is needed for this item. This screen changes when voting opens.</div></section>`;
    else card = mCardStandby(m, me, last);
    const step = isRound(open) && open.current ? `Registration · skill ${rPos(open, open.current)} of ${open.queue.length}` : open ? `Item ${open.no} of ${n}` : last ? `After item ${last.no} of ${n}` : `${n} agenda items`;
    const extras = [];
    if (m.late && !open) extras.push(mLateCountry(m, me));
    if (set.showAgenda) extras.push(mDrawer("agenda", "Meeting agenda", m.agenda.length, `<ul class="mini">${m.agenda.map((a) => `<li class="${a.status === "open" ? "now" : ""}"><span class="no">${a.no}</span><span class="t">${esc(a.title)}</span>${mItemPill(a)}</li>`).join("")}</ul>`));
    const mine = m.agenda.filter((a) => a.myVote);
    if (mine.length) extras.push(mDrawer("mine", "My votes", mine.length, `<ul class="mini">${mine.map((a) => `<li><span class="no">${a.no}</span><span class="t">${esc(a.title)}${a.myVote.remarks ? `<small class="remark">“${esc(a.myVote.remarks)}”</small>` : ""}</span><span class="pill ${a.myVote.choice}">${M_ICON[a.myVote.choice]} ${esc(a.options[a.myVote.choice])}</span></li>`).join("")}</ul>`));
    return `<div class="focus-wrap">
      <div class="statusline"><span class="cc">${esc(m.me)}</span><b>${esc(countryName(m.me))}</b>
        <span class="pill ${me.present ? "good" : ""}"><span class="dot ${me.present ? "on" : ""}"></span>${me.present ? "Present" : "Not checked in"}</span>
        <span class="spacer"></span><span class="muted" style="font-size:13px">${esc(m.title)} · ${step}</span>
        <span class="pill">${m.present}/${m.total} present${m.quorumMet ? " · quorum" : ""}</span></div>
      ${m.notice ? `<div class="announce"><b>Notice from the Secretariat</b><span>${esc(m.notice)}</span></div>` : ""}
      ${card}${extras.join("")}</div>`;
  }
  /* Standby: no agenda item is open. The screen rests until the Chair opens the next item. */
  const mClock = () => new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  function mCardStandby(m, me, last) {
    const next = m.agenda.find((a) => a.status === "pending");
    const why = !me.present && !last ? `The meeting will begin shortly. ${m.attendanceOpen ? "" : "When the Central Secretariat opens the roll call, you will be asked to confirm your attendance here."}`
      : !me.present ? "Your country is not marked present. Ask the Central Secretariat to mark you present so that you can vote."
      : "No agenda item is open. Nothing needs your action. This screen wakes up by itself when the Chair opens the next item, and your device alerts you when a vote or answer is needed.";
    let lastHtml = "";
    if (last && isRound(last) && (me.present || last.queue.some((id) => (last.rounds[id] || {}).mine))) lastHtml = mDrawer("sb-" + last.id, `Last item · ${last.no}. ${esc(last.title)}`, last.confirmed ? "Entries created" : "Finished", `<div style="padding:0 16px 14px">${mCardRoundDone(last).replace('<section class="focus">', '<section>')}</div>`);
    else if (last && last.choiceSet !== "none" && (me.present || last.myVote)) lastHtml = mDrawer("sb-" + last.id, `Last result · ${last.no}. ${esc(last.title)}`, last.decision ? M_DECISION[last.decision] : "Closed", `<div style="padding:4px 16px 14px">${mCardResult(m, last).replace(/^<section class="focus">/, "<section>")}</div>`);
    return `<section class="focus standby" aria-live="polite"><div class="sb-mode"><span class="sb-dot"></span>Standby</div>
      <div class="sb-clock" data-clock>${mClock()}</div>
      <h1 class="f-title">${me.present ? "Please stand by" : last ? "Standby" : "Welcome"}</h1>
      <p>${why}</p>
      ${next ? `<div class="sb-next"><span>Next on the agenda</span><b><span class="f-no">${next.no}</span>${esc(next.title)}</b></div>` : ""}
    </section>${lastHtml}`;
  }
  const mHead = (eyebrow, a, live) => `<div class="f-eyebrow ${live ? "live-dot" : ""}">${eyebrow}</div><h1 class="f-title">${a ? `<span class="f-no">${a.no}</span>${esc(a.title)}` : ""}</h1>`;
  function mCardCheckin(m, me) {
    return `<section class="focus"><div class="f-eyebrow live-dot">Roll call is open</div><h1 class="f-title">Confirm your attendance</h1>
      <p class="muted">Confirm that ${esc(countryName(m.me))} is present. Only countries marked present can vote.</p>
      <form class="f" data-form="m-checkin" data-id="${esc(m.id)}">
        <label class="fl">Name of representative attending<input type="text" name="delegate" id="m-delegate" required maxlength="100" autocomplete="name" value="${esc(me.delegate || (S.me && S.me.name) || "")}"></label>
        <label class="fl">Position <small>optional, e.g. Official Delegate</small><input type="text" name="position" id="m-position" maxlength="80" value="${esc(me.position || "")}"></label>
        <button class="btn primary lg block" type="submit">✓ We are present</button></form></section>`;
  }
  const mCardNotPresent = (a) => `<section class="focus">${mHead("Voting is open", a, true)}<div class="note warn">Your country is not marked present, so you cannot vote on this item. Ask the Central Secretariat to mark you present.</div></section>`;
  function mRemarksLabel(a, choice) {
    if (a.remarksRule === "required_dissent") return choice && choice !== "yes" ? `Reason <span class="req">required</span>` : `Remarks <small>optional; required if you abstain or vote ${esc(a.options.no.toLowerCase())}</small>`;
    return `Remarks <small>optional</small>`;
  }
  function mCardVote(m, a) {
    const mine = a.myVote, set = m.settings;
    const d = M.drafts[a.id] || (M.drafts[a.id] = { choice: mine ? mine.choice : "", remarks: mine ? mine.remarks : "" });
    const needReason = a.remarksRule === "required_dissent" && d.choice && d.choice !== "yes" && !d.remarks.trim();
    return `<section class="focus is-open">${mHead(mine ? "Change your vote" : "Vote now", a, true)}
      ${a.description ? `<div class="resolution"><div class="k">Proposal</div>${esc(a.description)}</div>` : ""}${mAdoptBlock(a)}
      <form class="f" data-form="m-vote" data-id="${esc(m.id)}" data-item="${esc(a.id)}">
      <div class="choices cards ${d.choice ? "picked" : ""}" role="radiogroup" aria-label="Your vote">${M_ORDER.map((k) => `<button type="button" role="radio" aria-checked="${d.choice === k}" class="choice vcard ${k} ${d.choice === k ? "sel" : ""}" data-act="m-choose" data-id="${esc(a.id)}" data-choice="${k}"><img src="${VOTE_CARD[k]}" alt="" draggable="false"><span class="vc-l"><span class="vc-ic" aria-hidden="true">${M_ICON[k]}</span>${esc(a.options[k])}</span>${d.choice === k ? `<span class="vc-sel" aria-hidden="true">${icon("check")}</span>` : ""}</button>`).join("")}</div>
      ${a.remarksRule === "off" ? "" : `<label class="fl"><span id="m-rl-${esc(a.id)}">${mRemarksLabel(a, d.choice)}</span><textarea name="remarks" data-mdraft="${esc(a.id)}" maxlength="1000" placeholder="Condition, reservation or comment for the record">${esc(d.remarks)}</textarea></label>`}
      <button class="btn primary lg block" type="submit" id="m-submit-${esc(a.id)}" ${!d.choice || needReason ? "disabled" : ""}>${d.choice ? `Submit vote: ${esc(a.options[d.choice])}` : "Choose an option"}</button></form>
      <div class="filters" style="justify-content:space-between;margin-top:10px;font-size:13px;color:var(--muted)">
        <span>${set.allowChange ? "You can change your vote until voting closes." : `<b style="color:var(--warn)">A vote cannot be changed once submitted.</b>`}</span>
        ${a.voted != null ? `<span>${a.voted} of ${m.present} have voted</span>` : ""}
        ${mine ? `<button class="btn small" data-act="m-cancel-edit" data-id="${esc(a.id)}">Keep my vote</button>` : ""}</div></section>`;
  }
  function mCardVoted(m, a) {
    const v = a.myVote;
    return `<section class="focus done">${mHead("Voting is open", a, true)}${mAdoptBlock(a)}
      <div class="ballot ${v.choice}"><img class="vc-mini" src="${VOTE_CARD[v.choice]}" alt=""><div><div class="muted" style="font-size:13px">Your vote is recorded · ${mTime(v.at)}${v.by && v.by !== S.uid ? ` · by ${esc(nameOf(v.by))}` : ""}</div><div class="v">${esc(a.options[v.choice])}</div>${v.remarks ? `<div class="remark">“${esc(v.remarks)}”</div>` : ""}</div></div>
      <div class="filters" style="margin-top:14px"><span class="muted" style="font-size:13px">${a.voted != null ? `${a.voted} of ${m.present} have voted. ` : ""}Waiting for voting to close.</span><span class="spacer"></span>
        ${m.settings.allowChange ? `<button class="btn" data-act="m-edit-vote" data-id="${esc(a.id)}">Change our vote</button>` : ""}</div></section>`;
  }
  function mCardResult(m, a) {
    const v = a.myVote;
    const yours = v ? `<div style="margin-top:12px;font-size:14px"><span class="muted">Your vote:</span> <span class="pill ${v.choice}">${M_ICON[v.choice]} ${esc(a.options[v.choice])}</span></div>` : "";
    if (!a.tally) return `<section class="focus">${mHead("Voting closed", a)}<div class="note">${a.decision ? `Decision: <b>${M_DECISION[a.decision]}</b>` : "The Chair will announce the result."}</div>${yours}<p class="muted" style="margin:14px 0 0;font-size:13px">The next item will appear here when it opens.</p></section>`;
    const on = M.open.has(a.id);
    return `<section class="focus">${mHead("Result", a)}
      ${a.decision ? `<div class="decision ${a.decision}">${M_DECISION[a.decision]}</div>` : `<div class="muted" style="margin-bottom:10px;font-size:13px">Decision to be announced by the Chair.</div>`}
      ${mTally(a)}${yours}${mAdoptBlock(a)}
      ${a.votes ? `<button class="btn small" style="margin-top:12px" data-act="m-toggle" data-id="${esc(a.id)}">${on ? "Hide" : "Show"} country votes and remarks</button>${on ? `<div style="margin-top:12px">${mVotesTable(m, a)}</div>` : ""}` : ""}
      <p class="muted" style="margin:14px 0 0;font-size:13px">The next item will appear here when it opens.</p></section>`;
  }

  /* central: run meetings */
  function mSelected() {
    let m = S.meetings.find((x) => x.id === M.id);
    if (!m) { m = liveMeeting() || S.meetings.find((x) => x.status === "upcoming") || S.meetings[0] || null; M.id = m ? m.id : null; }
    return m;
  }
  // the one next step of the meeting, for the Chair's "Next step" button
  function mNext(m) {
    const q = (x) => `data-id="${esc(x)}"`;
    if (m.status === "upcoming") return { label: "Start meeting", attrs: `data-act="m-status" data-status="live"`, ic: "play", now: "The meeting has not started", hint: "Opens the meeting to the countries' screens." };
    if (m.status === "closed") return { now: "The meeting is closed", hint: "Reopen it from the menu to make changes." };
    if (!m.present && !m.attendanceOpen) return { label: "Open the roll call", attrs: `data-act="m-rollcall"`, ic: "check", now: "Roll call", hint: "Countries confirm their attendance from their screens." };
    const open = m.agenda.find((a) => a.status === "open");
    const nextOf = (it, from) => { const qq = it.queue || [], k = from ? qq.indexOf(from) : -1; return qq.slice(k + 1).find((id) => (it.rounds[id] || {}).status === "pending") || qq.find((id) => (it.rounds[id] || {}).status === "pending") || null; };
    if (open && isRound(open)) {
      const it = open, cur = it.current, nx = nextOf(it, cur), r = `data-round="${esc(it.id)}"`, tab = "round";
      if (cur) { const s2 = rSum(it, cur); return { label: nx ? `Close and call next: ${rSkill(nx).name}` : `Close ${rSkill(cur).name} (last skill)`, attrs: `data-act="m-round-act" data-id="next" ${r}`, ic: "arrow", now: `Registration round · ${rSkill(cur).name}`, hint: `${s2.answered} of ${m.present} present countries have answered.`, tab }; }
      if (nx) return { label: `Call ${rCalled(it) ? "next" : "first"} skill: ${rSkill(nx).name}`, attrs: `data-act="m-round-act" data-id="next" ${r}`, ic: "arrow", now: `Item ${it.no}: ${it.title}`, hint: `${rCalled(it)} of ${it.queue.length} skills called.`, tab };
      if (!it.adoptionId) return { label: "Put the results to the members", attrs: `data-act="m-round-adopt" ${r}`, ic: "arrow", now: `Item ${it.no}: every skill called`, hint: "Review the summary, then ask the members to adopt it.", tab };
    }
    if (open && isOff(open)) {
      const a = open, o = `data-off="${esc(a.id)}"`, tab = "officials", now = `Item ${a.no}: ${a.title}`;
      if (!a.queue.length) return { now, hint: "There are no Official Skills yet.", tab };
      if (!a.jcConfirmed) {
        if (!(a.draws || []).length) return { label: "Draw the Jury Chairpersons", attrs: `data-act="m-off-draw" ${o}`, ic: "dice", now, hint: "Step 1 of 5. The system draws one country per skill, with equal shares; its Technical Delegate chairs the jury.", tab };
        if (a.queue.every((id) => a.posts[id].jc)) return { label: "Confirm the Jury Chairpersons", attrs: `data-act="m-off-act" data-id="confirm-jc" ${o}`, ic: "check", now, hint: "Step 2 of 5. Change any chair first if the meeting agrees.", tab };
        return { now, hint: "Choose a Jury Chairperson for every skill, then confirm.", tab };
      }
      if (oAgreed(a) < a.queue.length) {
        const cur = a.current && a.posts[a.current] && !a.posts[a.current].agreed ? a.current : null;
        if (cur) { const p2 = a.posts[cur], part = (oInfo(a).participants[cur] || []).length;
          return p2.ce && (p2.dce || part < 2) ? { label: `Agreed: ${rSkill(cur).name} · next skill`, attrs: `data-act="m-off-agree" ${q(cur)} ${o}`, ic: "check", now: `Officials · ${rSkill(cur).name}`, hint: "Step 3 of 5.", tab }
            : { now: `Officials · ${rSkill(cur).name}`, hint: "Choose the Chief Expert and the Deputy, as agreed in the room.", tab }; }
        const nx = a.queue.find((id) => !a.posts[id].agreed);
        return { label: `Call ${rSkill(nx).name}`, attrs: `data-act="m-off-call" ${q(nx)} ${o}`, ic: "arrow", now, hint: `Step 3 of 5 · ${oAgreed(a)} of ${a.queue.length} skills agreed.`, tab };
      }
      if (!a.adoptionId) return { label: "Put the list to the members", attrs: `data-act="m-off-act" data-id="adopt" ${o}`, ic: "arrow", now, hint: "Step 4 of 5. The members adopt the list by vote.", tab };
    }
    if (open) {
      const votable = open.choiceSet !== "none";
      return { label: votable ? `Close voting on item ${open.no}` : `Mark item ${open.no} done`, attrs: `data-act="m-item-status" ${q(open.id)} data-status="closed"`, ic: "stop", now: `Item ${open.no}: ${open.title}`, hint: votable ? `${open.voted} of ${m.present} present countries have voted.` : "For information: no vote.", tab: "agenda" };
    }
    const und = m.agenda.find((a) => a.status === "closed" && a.choiceSet !== "none" && !a.decision);
    if (und) return { label: `Record the decision on item ${und.no}`, attrs: `data-act="m-tab" data-id="agenda" data-scroll="${esc(und.id)}"`, ic: "edit", now: `Item ${und.no}: voting closed`, hint: "Choose the Committee's decision under the item.", tab: "agenda" };
    for (const it of m.agenda.filter((x) => isRound(x) && x.confirmed)) {
      const r = `data-round="${esc(it.id)}"`, late = it.late || [];
      const req = late.filter((x) => x.status === "requested");
      if (req.length) return { label: `Review ${req.length} late change request${req.length === 1 ? "" : "s"}`, attrs: `data-act="m-tab" data-id="round" ${r}`, ic: "arrow", now: "Late change requested", hint: req.map((x) => `${countryName(x.country)}: ${rSkill(x.skillId).name}`).join(" · "), tab: "round" };
    }
    for (const it of m.agenda.filter(isRound)) { const ad = it.adoptionId && m.agenda.find((x) => x.id === it.adoptionId);
      if (ad && ad.status === "closed" && ad.decision === "approved" && !it.confirmed) return { label: "Create the Provisional entries", attrs: `data-act="m-round-confirm" data-round="${esc(it.id)}"`, ic: "check", now: `Item ${it.no}: adopted by the members`, hint: "Creates the entries and sets each skill to Official or TBD.", tab: "round" }; }
    for (const a of m.agenda.filter(isOff)) { const ad = a.adoptionId && m.agenda.find((x) => x.id === a.adoptionId);
      if (ad && ad.status === "closed" && ad.decision === "approved" && !a.recorded) return { label: "Record the appointments", attrs: `data-act="m-off-act" data-id="record" data-off="${esc(a.id)}"`, ic: "check", now: `Item ${a.no}: adopted by the members`, hint: "Step 5 of 5. Saves the officials on each skill.", tab: "officials" }; }
    const pend = m.agenda.find((a) => a.status === "pending" && !(isRound(a) && (a.confirmed || a.adoptionId)) && !(isOff(a) && (a.recorded || a.adoptionId)));
    if (pend) {
      if (isRound(pend)) { const nx = nextOf(pend, null); if (nx) return { label: `Start item ${pend.no}: call ${rSkill(nx).name}`, attrs: `data-act="m-round-act" data-id="next" data-round="${esc(pend.id)}"`, ic: "play", now: "No item open", hint: `Next: ${pend.title}.`, tab: "round" }; }
      return { label: pend.choiceSet === "none" || isRound(pend) || isOff(pend) ? `Start item ${pend.no}` : `Open voting on item ${pend.no}`, attrs: `data-act="m-item-status" ${q(pend.id)} data-status="open"`, ic: "play", now: "No item open", hint: `Next: ${pend.title}.`, tab: isOff(pend) ? "officials" : isRound(pend) ? "round" : "agenda" };
    }
    return { label: "Close meeting", attrs: `data-act="m-status" data-status="closed"`, ic: "stop", plain: true, now: "Every agenda item is done", hint: "Close the meeting when the Chair ends it." };
  }
  const PROJ_OPTS = [["auto", "The open item"], ["roll", "Roll call"], ["summary", "Registration summary"], ["officials", "Skill officials"]];
  function mNowBar(m, readOnly) {
    const n = mNext(m), pj = m.settings.projector || "auto";
    const avail = PROJ_OPTS.filter(([k]) => k === "auto" || k === "roll" || (k === "summary" ? m.agenda.some(isRound) : m.agenda.some(isOff)));
    return `<section class="nowbar" aria-label="Now and next step"><div class="nb-t"><span class="eyebrow">Now</span><b>${esc(n.now || "")}</b>${n.hint ? `<small>${esc(n.hint)}</small>` : ""}</div>
      ${!readOnly && n.label ? `<button type="button" class="btn ${n.plain ? "" : "primary"} next lg" ${n.attrs} ${n.tab ? `data-goto="${n.tab}"` : ""} aria-keyshortcuts="N">${icon(n.ic || "arrow")} ${esc(n.label)}</button>` : ""}
      ${readOnly ? "" : `<label class="pjsel"><span>${icon("screen")} Projector shows</span><select data-change="m-setting" data-id="projector" aria-label="What the projector shows">${avail.map(([k, l]) => `<option value="${k}" ${pj === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      ${iconBtn("keyboard", "Keyboard shortcuts (?)", 'data-act="m-keys"')}`}</section>`;
  }
  function viewMeetingsCentral() {
    const m = mSelected();
    const list = `<div class="filters">${S.meetings.map((x) => `<button class="chip" data-act="m-select" data-id="${esc(x.id)}" aria-pressed="${!!m && x.id === m.id}">${esc(x.title)}${x.status === "live" ? ` <span class="pill live">Live</span>` : ""}</button>`).join("")}
      <button class="btn small" data-act="m-new">${icon("plus")} New meeting</button></div>`;
    const head = `<div class="pagehead"><div><h1>Meetings</h1>${intro("Organizing Committee meetings: roll call, voting and decisions.", "Each member country votes once per item from its Country Secretariat accounts. Open one item at a time; the countries' screens follow the open item. The <b>Next step</b> button always shows what to do next.")}</div></div>${list}`;
    if (!m) return head + emptyHint("No meetings yet.", "Create one with <b>New meeting</b>, then add the agenda.");
    const votable = m.agenda.filter((a) => a.choiceSet !== "none"), decided = votable.filter((a) => a.status === "closed").length;
    const actions = menu("Meeting actions", [
      m.status === "live" ? ["Close meeting", `data-act="m-status" data-status="closed"`, { icon: "stop" }] : "",
      m.status === "closed" ? ["Reopen meeting", `data-act="m-status" data-status="live"`, { icon: "play" }] : "",
      ["Edit details", `data-act="m-edit" data-id="${esc(m.id)}"`, { icon: "edit" }],
      ["New meeting with this agenda", `data-act="m-new" data-id="${esc(m.id)}"`, { icon: "plus" }],
      S.meetings.length > 1 ? ["Copy agenda items from…", `data-act="m-copy"`, { icon: "download" }] : "",
      ["Projector view", "", { href: "#projector", icon: "screen" }],
      ["Export CSV", "", { href: `/api/export/meeting-${esc(m.id)}.csv`, icon: "download" }],
      ["Reset meeting data", `data-act="m-reset" data-id="${esc(m.id)}"`, { icon: "undo", danger: true }],
      ["Delete meeting", `data-act="m-delete" data-id="${esc(m.id)}"`, { icon: "trash", danger: true }]]);
    const ri = rItem(m), oi = oItem(m);
    const stats = statCards([[`${m.present}<small> / ${m.total}</small>`, "Present"], [`<em style="color:${m.quorumMet ? "var(--good)" : "var(--warn)"}">${m.quorumMet ? "Met" : "Not yet"}</em>`, `Quorum (${m.quorum}) ${tip("quorum")}`], [`${decided}<small> / ${votable.length}</small>`, "Items decided"]]);
    const title = `<div class="panel mhead"><div class="panel-head"><div><h2 style="font-size:20px">${esc(m.title)} ${mStatusPill(m)}</h2>${mWhen(m) ? `<div class="muted">${mWhen(m)}</div>` : ""}</div>
      <div class="factions">${S.narrow ? "" : `<a class="btn" href="#projector">${icon("screen")} Projector</a>`}${actions}</div></div></div>`;
    if (S.narrow && !M.full) {
      const open = m.agenda.find((a) => a.status === "open");
      return `${head}${title}${stats}${mNowBar(m, true)}
        <div class="note"><b>The Chair's console is made for a laptop or tablet.</b> On a phone it is read-only. <button type="button" class="btn small" data-act="m-full">Use the full console anyway</button></div>
        <div class="panel"><h2>Agenda</h2><ol class="ro-agenda">${m.agenda.map((a) => `<li class="${a === open ? "now" : ""}"><span class="num-badge">${a.no}</span><span><b>${esc(a.title)}</b> ${mItemPill(a)}${a.decision ? ` ${mDecisionPill(a.decision)}` : ""}</span></li>`).join("") || "<li class='muted'>No agenda items yet.</li>"}</ol></div>
        <div class="panel"><h2>Attendance</h2><div class="ro-att">${COUNTRIES.map(([c, n]) => `<span class="${(m.attendance[c] || {}).present ? "on" : ""}">${flagImg(c, "sm")} ${esc(n)}</span>`).join("")}</div></div>`;
    }
    const tabs = [["attendance", "Attendance", `${m.present}/${m.total}`], ["agenda", "Agenda & voting", m.agenda.length], ["round", "Registration round", ri ? (() => { const n = m.agenda.filter(isRound).reduce((t, x) => t + (x.late || []).filter((y) => y.status === "requested").length, 0); return n ? `${n} request${n === 1 ? "" : "s"}` : `${rCalled(ri)}/${ri.queue.length}`; })() : ""], ["officials", "Skill officials", oi ? `${oAgreed(oi)}/${oi.queue.length}` : ""], ["country", "Country screen", ""], ["results", "Results", ""]];
    const body = { attendance: mAttendance, agenda: mAgenda, round: mRound, officials: mOfficials, country: mCountryScreen, results: mResults }[M.tab] || mAttendance;
    return `${head}${title}${stats}
      ${mNowBar(m, false)}
      <nav class="subtabs" aria-label="Console sections">${tabs.map(([k, l, c], i) => `<button data-act="m-tab" data-id="${k}" aria-current="${M.tab === k}" title="Shortcut: ${i + 1}">${l}${c !== "" ? ` <span class="pill" style="margin-left:4px">${c}</span>` : ""}</button>`).join("")}</nav>
      ${m.status !== "live" && M.tab !== "results" ? `<div class="note warn">${m.status === "upcoming" ? "This meeting has not started. Prepare the agenda, then press <b>Start meeting</b> to open it to countries." : "This meeting is closed. Reopen it from the ⋯ menu to change attendance or voting."}</div>` : ""}
      <div class="console">${body(m)}</div>`;
  }
  function mAttendance(m) {
    const cards = COUNTRIES.map(([c, n]) => { const at = m.attendance[c] || {};
      return `<div class="ccard ${at.present ? "present" : ""}">${flagImg(c, "lg")}<div style="flex:1;min-width:0"><b>${esc(n)}</b>
        <div style="font-size:13px;margin-top:2px"><span class="dot ${at.present ? "on" : ""}"></span> ${at.present ? `Present · ${mTime(at.at)}` : "Not checked in"}</div>
        ${at.delegate ? `<div style="font-size:13px;margin-top:4px"><b>${esc(at.delegate)}</b>${at.position ? `<span class="muted"> · ${esc(at.position)}</span>` : ""}</div>${at.markedBy === "central" ? `<div class="muted" style="font-size:12px">marked by Central</div>` : ""}` : ""}
        <div class="filters" style="margin-top:10px;gap:6px">${at.present ? `<button class="btn small" data-act="m-mark" data-id="${c}" data-present="0">Mark absent</button>` : `<button class="btn small" data-act="m-mark" data-id="${c}" data-present="1">Mark present</button>`}
        <button class="btn small" data-act="m-delegate" data-id="${c}">Representative &amp; flag</button></div></div></div>`; }).join("");
    return `<div class="panel"><div class="filters">
      <label class="switch"><input type="checkbox" data-change="m-attendance" ${m.attendanceOpen ? "checked" : ""} ${m.status !== "live" ? "disabled" : ""}><i></i>${m.attendanceOpen ? "Roll call open: countries can check in" : "Roll call closed"}</label>
      <span class="spacer"></span><span class="pill ${m.quorumMet ? "good" : "warn"}">${m.quorumMet ? "Quorum met" : `Quorum needs ${m.quorum}`}</span>
      <button class="btn small danger" data-act="m-reset-att">Reset attendance</button></div>
      <p class="muted" style="margin:0;font-size:14px">Open the roll call at the start of the meeting. Each Country Secretariat confirms attendance from its own account; you can also mark a country present or absent here. Only countries marked present can vote.</p></div>
      <div class="cgrid">${cards}</div>`;
  }
  function mAgenda(m) {
    const items = m.agenda.map((a, i) => {
      if (isRound(a)) {
        const answered = a.queue.some((id) => rSum(a, id).answered), ent = a.queue.reduce((t, id) => t + rSum(a, id).entries, 0);
        return `<div class="panel ${a.status === "open" ? "is-open" : ""}" style="gap:0"><div class="aitem"><div class="num-badge">${a.no}</div>
          <div style="min-width:0"><div class="filters"><h3>${esc(a.title)}</h3>${mItemPill(a)}</div>${a.description ? `<div class="muted" style="font-size:14px;margin-top:3px">${esc(a.description)}</div>` : ""}
            <div class="muted" style="font-size:12px;margin-top:4px">${a.queue.length} skills by sector · ${rCalled(a)} called · ${ent} entr${ent === 1 ? "y" : "ies"} so far${a.current ? ` · now: ${esc(rSkill(a.current).name)}` : ""}</div></div>
          <div class="ctl"><button class="btn small ${a.status === "open" ? "primary" : ""}" data-act="m-round-pick" data-id="${esc(a.id)}">Open console</button>
            ${a.status === "open" && !a.confirmed ? `<button class="btn small" data-act="m-item-status" data-id="${esc(a.id)}" data-status="closed">${icon("stop")} Pause round</button>` : ""}
            ${iconBtn("up", "Move up", `data-act="m-move" data-id="${esc(a.id)}" data-dir="up" ${i === 0 ? "disabled" : ""}`)}
            ${iconBtn("down", "Move down", `data-act="m-move" data-id="${esc(a.id)}" data-dir="down" ${i === m.agenda.length - 1 ? "disabled" : ""}`)}
            ${iconBtn("edit", "Edit item", `data-act="m-item-edit" data-id="${esc(a.id)}"`)}
            ${answered || a.confirmed ? "" : iconBtn("trash", "Delete item", `data-act="m-item-delete" data-id="${esc(a.id)}"`)}</div></div></div>`;
      }
      if (isOff(a)) {
        return `<div class="panel ${a.status === "open" ? "is-open" : ""}" style="gap:0"><div class="aitem"><div class="num-badge">${a.no}</div>
          <div style="min-width:0"><div class="filters"><h3>${esc(a.title)}</h3>${mItemPill(a)}</div>${a.description ? `<div class="muted" style="font-size:14px;margin-top:3px">${esc(a.description)}</div>` : ""}
            <div class="muted" style="font-size:12px;margin-top:4px">${a.queue.length} Official Skills · Jury Chairpersons ${a.jcConfirmed ? "confirmed" : a.draws.length ? "drawn" : "not drawn yet"} · ${oAgreed(a)} of ${a.queue.length} agreed${a.recorded ? " · adopted and recorded" : a.adoptionId ? " · with the members for adoption" : ""}</div></div>
          <div class="ctl"><button class="btn small ${a.status === "open" ? "primary" : ""}" data-act="m-off-pick" data-id="${esc(a.id)}">Open console</button>
            ${iconBtn("up", "Move up", `data-act="m-move" data-id="${esc(a.id)}" data-dir="up" ${i === 0 ? "disabled" : ""}`)}
            ${iconBtn("down", "Move down", `data-act="m-move" data-id="${esc(a.id)}" data-dir="down" ${i === m.agenda.length - 1 ? "disabled" : ""}`)}
            ${iconBtn("edit", "Edit item", `data-act="m-item-edit" data-id="${esc(a.id)}"`)}
            ${a.draws.length || a.recorded ? "" : iconBtn("trash", "Delete item", `data-act="m-item-delete" data-id="${esc(a.id)}"`)}</div></div></div>`;
      }
      const votable = a.choiceSet !== "none", live = m.status === "live";
      let ctl = "";
      if (a.status === "pending" && live) ctl = `<button class="btn small green" data-act="m-item-status" data-id="${esc(a.id)}" data-status="open">${votable ? `${icon("play")} Open voting` : `${icon("play")} Start item`}</button>`;
      if (a.status === "open") ctl = `<button class="btn small primary" data-act="m-item-status" data-id="${esc(a.id)}" data-status="closed">${icon("stop")} ${votable ? "Close voting" : "Mark done"}</button>`;
      if (a.status === "closed" && live) ctl = `<button class="btn small" data-act="m-item-status" data-id="${esc(a.id)}" data-status="open">Reopen</button>`;
      ctl += ` ${iconBtn("up", "Move up", `data-act="m-move" data-id="${esc(a.id)}" data-dir="up" ${i === 0 ? "disabled" : ""}`)}
        ${iconBtn("down", "Move down", `data-act="m-move" data-id="${esc(a.id)}" data-dir="down" ${i === m.agenda.length - 1 ? "disabled" : ""}`)}
        ${iconBtn("edit", "Edit item", `data-act="m-item-edit" data-id="${esc(a.id)}"`)}
        ${a.voted ? "" : iconBtn("trash", "Delete item", `data-act="m-item-delete" data-id="${esc(a.id)}"`)}
        ${a.status !== "pending" && !a.voted ? `<button class="btn small" data-act="m-item-status" data-id="${esc(a.id)}" data-status="pending">Reset</button>` : ""}`;
      let detail = "";
      if (votable && a.status !== "pending") {
        const chips = COUNTRIES.map(([c, n]) => { const v = a.votes[c], at = m.attendance[c] || {};
          return `<span class="${v ? v.choice : at.present ? "" : "out"}" title="${esc(n)}${v ? `: ${esc(a.options[v.choice])} (${esc(nameOf(v.by))})` : at.present ? ": not yet voted" : ": absent"}">${c}${v ? " " + M_ICON[v.choice] : ""}</span>`; }).join("");
        const remarks = Object.entries(a.votes).filter(([, v]) => v.remarks);
        detail = `<div class="grid2" style="margin-top:14px"><div>${mTally(a)}<div class="muted" style="font-size:12px;margin:8px 0">${a.voted} of ${m.present} present voted · ${mIndicative(a)}</div><div class="voters">${chips}</div></div>
          <div>${a.status === "closed" ? `<label class="fl">Decision of the Committee<select data-change="m-decision" data-id="${esc(a.id)}"><option value="">— Record the decision —</option>${Object.entries(M_DECISION).map(([k, l]) => `<option value="${k}" ${a.decision === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>` : `<div class="note" style="font-size:14px">Votes appear here as they arrive. Close voting to record the decision.</div>`}
          ${remarks.length ? `<div style="margin-top:12px"><b style="font-size:13px">Remarks (${remarks.length})</b>${remarks.map(([c, v]) => `<div style="font-size:14px;margin-top:6px"><span class="cc">${c}</span> <span class="remark">“${esc(v.remarks)}”</span></div>`).join("")}</div>` : ""}</div></div>`;
      }
      return `<div class="panel ${a.status === "open" ? "is-open" : ""}" style="gap:0"><div class="aitem"><div class="num-badge">${a.no}</div>
        <div style="min-width:0"><div class="filters"><h3>${esc(a.title)}</h3>${mItemPill(a)}</div>${a.description ? `<div class="muted" style="font-size:14px;margin-top:3px">${esc(a.description)}</div>` : ""}
          <div class="muted" style="font-size:12px;margin-top:4px">Choices: ${votable ? esc(M_ORDER.map((k) => a.options[k]).join(" / ")) + ` · Remarks: ${esc(M_REMARKS[a.remarksRule || "optional"].toLowerCase())}` : "for information (no vote)"}${a.openedAt ? ` · opened ${mTime(a.openedAt)}` : ""}${a.closedAt ? ` · closed ${mTime(a.closedAt)}` : ""}</div></div>
        <div class="ctl">${ctl}</div></div>${detail}</div>`;
    }).join("");
    return `<div class="filters"><p class="muted" style="margin:0;flex:1;min-width:240px;font-size:14px">Open one item at a time; opening an item closes any other open item. Countries can change their vote until you close it (unless switched off under Country screen).</p>
      <button class="btn" data-act="m-round-new">${icon("plus")} Add registration round</button><button class="btn" data-act="m-off-new">${icon("plus")} Add skill officials</button>${S.meetings.length > 1 ? `<button class="btn" data-act="m-copy">${icon("download")} Copy from a meeting</button>` : ""}<button class="btn primary" data-act="m-item-new">${icon("plus")} Add agenda item</button></div>${items || (S.meetings.length > 1 ? emptyHint("No agenda items yet.", "Add items one by one, or press <b>Copy from a meeting</b> to reuse the agenda of an earlier meeting.") : `<div class="empty">No agenda items yet.</div>`)}`;
  }
  function mResults(m) {
    const rows = m.agenda.filter((a) => a.choiceSet !== "none").map((a) => { const t = a.tally, sum = t.yes + t.abstain + t.no, on = M.open.has("r-" + a.id);
      return `<tr><td class="num"><b>${a.no}</b></td><td><b>${esc(a.title)}</b><span class="sub">${esc(M_ORDER.map((k) => a.options[k]).join(" / "))}</span></td><td>${mItemPill(a)}</td>
        <td class="num" style="color:var(--good);font-weight:700">${t.yes}</td><td class="num" style="color:var(--abs);font-weight:700">${t.abstain}</td><td class="num" style="color:var(--bad);font-weight:700">${t.no}</td>
        <td><div class="stackbar"><i class="y" style="width:${mPct(t.yes, sum)}%"></i><i class="a" style="width:${mPct(t.abstain, sum)}%"></i><i class="n" style="width:${mPct(t.no, sum)}%"></i></div></td>
        <td><button class="btn small" data-act="m-toggle" data-id="r-${esc(a.id)}">${on ? "Hide" : "Details"}</button></td></tr>
        ${on ? `<tr><td></td><td colspan="7">${mVotesTable(m, a)}</td></tr>` : ""}`; }).join("");
    return `<div class="panel"><div class="panel-head"><h2>Voting results</h2><div class="factions"><a class="btn small" href="/api/export/meeting-${esc(m.id)}.csv">${icon("download")} Export CSV</a><button class="btn small" data-act="m-print">Print</button></div></div>
      ${rows ? `<div class="tablebox"><table><thead><tr><th>#</th><th>Agenda item</th><th>Status</th><th>For</th><th>Abst.</th><th>Against</th><th style="min-width:130px">Split</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : `<div class="empty">No items to vote on yet.</div>`}</div>`;
  }
  function mCountryScreen(m) {
    const st = m.settings;
    const sw = (k, label, help) => `<label class="setting"><span class="switch"><input type="checkbox" data-change="m-setting" data-id="${k}" ${st[k] ? "checked" : ""}><i></i></span><span><b>${label}</b><small>${help}</small></span></label>`;
    const radio = (v, label, help) => `<label class="radio"><input type="radio" name="m-results" data-change="m-setting" data-id="results" value="${v}" ${st.results === v ? "checked" : ""}><span><b>${label}</b><small>${help}</small></span></label>`;
    if (!M.previewCode) M.previewCode = myCountry() || (COUNTRIES.find(([c]) => (m.attendance[c] || {}).present) || COUNTRIES[0])[0];
    const p = M.preview && M.preview.id === m.id && M.preview.me === M.previewCode ? M.preview : null;
    let preview = `<div class="muted">Loading preview…</div>`;
    if (p) preview = mFocus(p);
    return `<div class="grid2">
      <div style="display:grid;gap:18px">
        <div class="panel"><h2>Notice to all countries</h2><p class="muted" style="margin:-6px 0 0;font-size:14px">Shown at the top of every country screen until you clear it.</p>
          <form class="f" data-form="m-notice" data-id="${esc(m.id)}"><textarea name="notice" maxlength="300" placeholder="e.g. Coffee break until 10:30.">${esc(m.notice)}</textarea>
          <div class="filters">${["Coffee break. The meeting resumes in 15 minutes.", "Lunch break. The meeting resumes at 13:30.", "Please review the documents for the next item."].map((t) => `<button type="button" class="btn small" data-act="m-notice-preset" data-text="${esc(t)}">${esc(t.split(".")[0])}</button>`).join("")}
            <span class="spacer"></span>${m.notice ? `<button type="button" class="btn small danger" data-act="m-notice-preset" data-text="">Clear</button>` : ""}<button class="btn small primary" type="submit">Send</button></div></form></div>
        <div class="panel"><h2>What countries can see</h2><div>
          ${sw("showAgenda", "Show the full agenda", "Off: countries see only the item in hand. On: a collapsed agenda list is added below it.")}
          ${sw("showProgress", "Show voting progress", "“7 of 9 have voted” while voting is open.")}
          ${sw("allowChange", "Allow changing a vote", "Countries can change their vote and remarks until you close voting.")}
          ${sw("showBreakdown", "Show country-by-country votes", "Once a result is shown, countries can open each country’s vote and remarks.")}</div>
          <b style="font-size:13px">When countries see the result of a vote</b><div>
          ${radio("closed", "As soon as voting closes", "The tally appears on country screens when you close voting.")}
          ${radio("decided", "After the decision is recorded", "The tally appears once you record the Committee’s decision.")}
          ${radio("hidden", "Never on screen", "Countries see only their own vote; the Chair announces the result.")}</div></div></div>
      <div class="panel"><div class="panel-head"><h2>Live preview</h2><select data-change="m-preview">${COUNTRIES.map(([c, n]) => `<option value="${c}" ${c === M.previewCode ? "selected" : ""}>${esc(n)}${(m.attendance[c] || {}).present ? "" : " (absent)"}</option>`).join("")}</select></div>
        <div class="phone"><div class="phone-in" inert>${preview}</div></div></div></div>`;
  }
  async function mLoadPreview() {
    const m = mSelected(); if (!m || !S.isCentral) return;
    if (!M.previewCode) M.previewCode = myCountry() || (COUNTRIES.find(([c]) => (m.attendance[c] || {}).present) || COUNTRIES[0])[0];
    try { const r = await fetch(`/api/meetings/${encodeURIComponent(m.id)}/preview/${M.previewCode}`, { credentials: "same-origin" }); if (r.ok) { M.preview = await r.json(); if (S.view === "meetings" && M.tab === "country") render(true); } } catch (e) {}
  }
  /* ---------- provisional registration round ---------- */
  const isRound = (a) => !!a && a.kind === "registration";
  const rTeam = (sk) => !!sk && sk.type === "Team";
  const rAns = (sk, x) => (!x ? "" : !x.join ? "Not joining" : rTeam(sk) ? "1 team" : `${x.count} competitor${x.count === 1 ? "" : "s"}`);
  // an answer changed after the round by an applied late change
  const ltc = (x) => (x && x.late ? " lt" : "");
  const ltt = (sk, x) => (x && x.late ? ` · late change (adopted: ${rAns(sk, x.late.adopted) || "no answer"})` : "");
  const rShort = (sk, x) => (!x ? "" : !x.join ? "–" : rTeam(sk) ? "1T" : String(x.count));
  const rSkill = (id) => skillById(id) || { id, name: "Removed skill", host: "", type: "Individual" };
  function rGroups(it) {
    const out = [];
    for (const id of it.queue || []) { const sec = rSkill(id).sector || "No sector"; let g = out[out.length - 1]; if (!g || g.sector !== sec) out.push(g = { sector: sec, ids: [] }); g.ids.push(id); }
    return out;
  }
  const rCalled = (it) => (it.queue || []).filter((id) => ((it.rounds || {})[id] || {}).status === "closed").length;
  const rPos = (it, id) => (it.queue || []).indexOf(id) + 1;
  function rSum(it, id) { // central view: computed from all answers
    const r = (it.rounds || {})[id] || { answers: {} }, sk = rSkill(id), ans = Object.values(r.answers || {}), j = ans.filter((x) => x.join);
    const entries = j.reduce((t, x) => t + x.count, 0);
    const rule = it.rule || ruleNow(), check = ruleCheck(ruleCount(sk, entries, rule), j.length, rule);
    return { answered: ans.length, joining: j.length, notJoining: ans.length - j.length, entries, competitors: rTeam(sk) ? entries * (Number(sk.teamSize) || 1) : entries, check };
  }
  function rDemand(sk, entries) {
    const min = Number(sk.min) || 0, max = Number(sk.max) || 0;
    if (!entries) return { cls: "", label: "No entries" };
    if (max && entries > max) return { cls: "warn", label: `Over maximum by ${entries - max}` };
    if (min && entries < min) return { cls: "bad", label: `Below minimum by ${min - entries}` };
    return { cls: "good", label: min || max ? "Within range" : `${entries} entr${entries === 1 ? "y" : "ies"}` };
  }
  function rCap(sk, entries) {
    const min = Number(sk.min) || 0, max = Number(sk.max) || 0, top = Math.max(max || Number(sk.workstations) || 0, entries, min, 1) * 1.1;
    const pc = (n) => Math.min(100, Math.round((n / top) * 100));
    return `<div class="cap" title="${entries} entr${entries === 1 ? "y" : "ies"}${min ? ` · minimum ${min}` : ""}${max ? ` · maximum ${max}` : ""}"><i class="${max && entries > max ? "over" : ""}" style="width:${pc(entries)}%"></i>${min ? `<span class="mk" style="left:${pc(min)}%"></span>` : ""}${max ? `<span class="mk" style="left:${pc(max)}%"></span>` : ""}</div>`;
  }
  const rFacts = (sk) => [`Host: ${countryName(sk.host)}`, rTeam(sk) ? `Team of ${Number(sk.teamSize) || 2} · 1 team per country` : `Individual · up to 2 per country`,
    sk.min || sk.max ? `min ${sk.min || "–"} · max ${sk.max || "–"}` : "", sk.workstations ? `${sk.workstations} workstations` : ""].filter(Boolean);
  const rItem = (m) => { const list = m.agenda.filter(isRound); return list.find((a) => a.id === M.roundId) || list.find((a) => a.status === "open") || list.find((a) => !a.confirmed) || list[0] || null; };


  /* summary of a round's answers, by skill or by country (used by the Chair and on the adoption ballot) */
  const rResults = (it) => ({ rule: it.rule || ruleNow(), queue: it.queue || [], answers: Object.fromEntries((it.queue || []).map((id) => [id, ((it.rounds || {})[id] || {}).answers || {}])) });
  function rTotals(res) {
    let entries = 0, competitors = 0; const countries = new Set();
    for (const id of res.queue) { const sk = rSkill(id); for (const [c, x] of Object.entries(res.answers[id] || {})) if (x.join) { entries += x.count; competitors += rTeam(sk) ? x.count * (Number(sk.teamSize) || 1) : x.count; countries.add(c); } }
    return { entries, competitors, countries: countries.size, skills: res.queue.length };
  }
  const rGroupChips = (cur, withTable) => `<div class="filters" role="tablist" aria-label="Group the summary">${[...(withTable ? [["table", "Table"]] : []), ["skill", "By skill"], ["country", "By country"]].map(([k, l]) => `<button class="chip" data-act="m-rgroup" data-id="${k}" aria-pressed="${cur === k}">${l}</button>`).join("")}</div>`;
  function rCheckOf(res, id) {
    const sk = rSkill(id), rule = res.rule || ruleNow(), j = Object.values(res.answers[id] || {}).filter((x) => x.join);
    return ruleCheck(ruleCount(sk, j.reduce((t, x) => t + x.count, 0), rule), j.length, rule);
  }
  function rSummary(res, group, compact) {
    const T = rTotals(res), rule = res.rule || ruleNow();
    const nOff = res.queue.filter((id) => rCheckOf(res, id).ok).length;
    const head = `<div class="rulebar"><b>General rule:</b> an Official Skill has ${esc(ruleText(rule))}. Skills below it are <b>TBD</b>.</div>
      <div class="stats" style="margin:0"><div class="stat"><b class="num" style="color:var(--good)">${nOff}</b><span>Official Skills</span></div><div class="stat"><b class="num" style="color:var(--warn)">${T.skills - nOff}</b><span>TBD</span></div>
      <div class="stat"><b class="num">${T.countries}</b><span>Countries joining</span></div><div class="stat"><b class="num">${T.competitors}</b><span>Competitors · ${T.entries} entries</span></div></div>`;
    const groups = rGroups({ queue: res.queue });
    if (compact) { // phone-friendly lists for the ballot
      if (group === "country") return `${head}<div class="clist">${COUNTRIES.map(([c, n]) => { let comp = 0, ent = 0;
        const chips = groups.map((g) => g.ids.map((id) => { const x = (res.answers[id] || {})[c]; if (!x || !x.join) return ""; const k = rSkill(id); ent += x.count; comp += rTeam(k) ? x.count * (Number(k.teamSize) || 1) : x.count;
          return `<span class="jn ${rCheckOf(res, id).ok ? "" : "tbd"}${ltc(x)}"><b>${esc(k.name)}</b><i class="${rTeam(k) ? "t" : ""}">${rTeam(k) ? "Team" : x.count}</i></span>`; }).join("")).join("");
        return `<div class="ci"><div class="h">${flagImg(c, "sm")}<b>${esc(n)}</b><small>${ent ? `${comp} competitors · ${ent} entries` : "No entries"}</small></div>${chips ? `<div class="joiners">${chips}</div>` : ""}</div>`; }).join("")}</div>`;
      return `${head}<div class="clist">${groups.map((g) => `<div class="sec">${esc(g.sector)}</div>${g.ids.map((id) => { const k = rSkill(id), j = Object.entries(res.answers[id] || {}).filter(([, x]) => x.join);
        const ent = j.reduce((t, [, x]) => t + x.count, 0), comp = rTeam(k) ? ent * (Number(k.teamSize) || 1) : ent;
        return `<div class="ci"><div class="h"><b>${esc(k.name)}</b><small>${comp} competitor${comp === 1 ? "" : "s"}${rTeam(k) ? ` · ${ent} team${ent === 1 ? "" : "s"}` : ""}</small>${rulePill(rCheckOf(res, id))}</div>
          <div class="joiners">${j.length ? j.map(([c, x]) => `<span class="jn${ltc(x)}">${flagImg(c, "sm")}<b>${c}</b>${rTeam(k) ? "" : `<i>${x.count}</i>`}</span>`).join("") : `<span class="muted" style="font-size:13px">No country joined</span>`}</div></div>`; }).join("")}`).join("")}</div>`;
    }
    if (group === "country") {
      const rows = COUNTRIES.map(([c, n]) => {
        let comp = 0, ent = 0, sk = 0;
        const chips = groups.map((g) => g.ids.map((id) => { const x = (res.answers[id] || {})[c]; if (!x || !x.join) return ""; const k = rSkill(id);
          ent += x.count; comp += rTeam(k) ? x.count * (Number(k.teamSize) || 1) : x.count; sk++;
          return `<span class="jn ${rCheckOf(res, id).ok ? "" : "tbd"}${ltc(x)}" title="${esc(g.sector)} · ${esc(rAns(k, x))}${rCheckOf(res, id).ok ? "" : " · skill is TBD"}${esc(ltt(k, x))}"><b>${esc(k.name)}</b><i class="${rTeam(k) ? "t" : ""}">${rTeam(k) ? "Team" : x.count}</i></span>`; }).join("")).join("");
        return `<tr><td><div class="filters" style="flex-wrap:nowrap;gap:8px">${flagImg(c, "sm")}<b>${esc(n)}</b></div></td>
          <td><div class="joiners">${chips || `<span class="muted">Did not join any skill</span>`}</div></td>
          <td class="num"><b>${sk}</b></td><td class="num"><b>${comp}</b></td><td class="num">${ent}</td></tr>`; }).join("");
      return `${head}<div class="tablebox"><table class="mx"><thead><tr><th>Country</th><th style="text-align:left">Skills joined (competitors, or Team)</th><th>Skills</th><th>Competitors</th><th>Entries</th></tr></thead><tbody>${rows}</tbody></table></div>`;
    }
    const rows = groups.map((g) => `<tr class="sec"><td colspan="6">${esc(g.sector)}</td></tr>${g.ids.map((id) => { const sk = rSkill(id), j = Object.entries(res.answers[id] || {}).filter(([, x]) => x.join);
      const ent = j.reduce((t, [, x]) => t + x.count, 0), comp = rTeam(sk) ? ent * (Number(sk.teamSize) || 1) : ent;
      return `<tr><td><b>${esc(sk.name)}</b><span class="sub">${esc(sk.host)} · ${rTeam(sk) ? "Team" : "Individual"}</span></td>
        <td><div class="joiners">${j.length ? j.map(([c, x]) => `<span class="jn${ltc(x)}" title="${esc(countryName(c))}: ${esc(rAns(sk, x))}${esc(ltt(sk, x))}">${flagImg(c, "sm")}<b>${c}</b>${rTeam(sk) ? "" : `<i>${x.count}</i>`}</span>`).join("") : `<span class="muted">No country joined</span>`}</div></td>
        <td class="num"><b>${comp}</b>${rTeam(sk) ? `<span class="sub">${ent} team${ent === 1 ? "" : "s"}</span>` : ""}</td><td class="num">${j.length}</td>
        <td>${rulePill(rCheckOf(res, id))}${rCheckOf(res, id).ok ? "" : `<span class="sub">needs ${esc(rCheckOf(res, id).short)}</span>`}</td><td><span class="pill ${rDemand(sk, ent).cls}">${esc(rDemand(sk, ent).label)}</span></td></tr>`; }).join("")}`).join("");
    return `${head}<div class="tablebox"><table class="mx"><thead><tr><th>Skill</th><th style="text-align:left">Countries joining (competitors)</th><th>Competitors</th><th>Countries</th><th>General rule</th><th>Against min / max</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }
  function mAdoptBlock(a) {
    if (!a.adoptionOf || !a.results) return "";
    if (a.results.kind === "officials") return `<div class="adopt"><div class="k">List for adoption: Jury Chairperson, Chief Expert and Deputy per skill</div>${oTable(a.results, true)}</div>`;
    const g = M.rgroup === "country" ? "country" : "skill";
    return `<div class="adopt"><div class="k">Summary for adoption</div>${rGroupChips(g, false)}${rSummary(a.results, g, true)}</div>`;
  }

  /* central: the Chair's console */
  function mRound(m) {
    const it = rItem(m);
    if (!it) return `<div class="panel"><h2>Provisional registration round</h2><p class="muted" style="margin:0">The Chair calls each skill, sector by sector and A to Z, and every present country answers whether it joins and with how many competitors (up to 2 in an individual skill, 1 team in a team skill). When you confirm the round, the answers become Provisional entries.</p>
      <div class="factions"><button class="btn primary" data-act="m-round-new">${icon("plus")} Add a registration round to the agenda</button></div></div>`;
    const adoption = it.adoptionId ? m.agenda.find((x) => x.id === it.adoptionId) : null;
    const live = m.status === "live", locked = !!it.confirmed || !!adoption, cur = it.current, anyAns = (it.queue || []).some((id) => rSum(it, id).answered);
    const others = m.agenda.filter(isRound);
    const nextId = (() => { const from = cur ? it.queue.indexOf(cur) : -1; return it.queue.slice(from + 1).find((id) => it.rounds[id].status === "pending") || it.queue.find((id) => it.rounds[id].status === "pending") || null; })();
    const queue = rGroups(it).map((g) => `<h4>${esc(g.sector)}</h4>${g.ids.map((id) => { const sk = rSkill(id), r = it.rounds[id], s = rSum(it, id);
      const cls = id === cur ? "now" : r.status === "closed" ? "done" : "";
      return `<button class="q ${cls}" data-act="m-round-open" data-id="${esc(id)}" ${!live || locked ? "disabled" : ""} title="${live && !locked ? (r.status === "closed" ? "Reopen this skill" : "Call this skill") : ""}"><span class="no">${r.status === "closed" ? "✓" : rPos(it, id)}</span><span class="t"><b>${esc(sk.name)}</b><small>${esc(sk.host)} · ${rTeam(sk) ? "Team" : "Individual"}${r.status === "closed" ? ` · ${s.joining} joining · ${s.entries} ${rTeam(sk) ? "team" : "competitor"}${s.entries === 1 ? "" : "s"}` : ""}</small></span>${id === cur ? `<span class="pill live">Now</span>` : ""}</button>`; }).join("")}`).join("");
    let main;
    if (cur) {
      const sk = rSkill(cur), s = rSum(it, cur), r = it.rounds[cur], d = rDemand(sk, s.entries);
      const tiles = COUNTRIES.map(([c, n]) => { const x = (r.answers || {})[c], at = m.attendance[c] || {};
        const cls = x ? (x.join ? "join" : "nj") : at.present ? "wait" : "abs";
        return `<div class="r ${cls}" title="${x ? `Answered ${mTime(x.at)}${x.byCentral ? " · recorded by Central" : ""}` : ""}">${flagImg(c, "sm")}<div class="w"><b>${esc(n)}</b>${x ? `<span class="v">${esc(rAns(sk, x))}${x.byCentral ? ` <small>· by Central</small>` : ""}</span>` : `<small>${at.present ? "Waiting…" : "Absent"}</small>`}</div>
          ${at.present && !locked ? `${iconBtn("edit", `Record the answer for ${n}`, `data-act="m-round-record" data-id="${c}"`)}` : ""}</div>`; }).join("");
      main = `<section class="panel is-open"><div class="sector-tag">${esc(sk.sector || "No sector")}</div>
        <div class="filters" style="align-items:center"><span class="num-badge">${rPos(it, cur)}</span><h2 style="font-size:26px;margin:0">${esc(sk.name)}</h2><span class="pill live">Answering open</span></div>
        <div class="facts3">${rFacts(sk).map((f) => `<span class="pill">${esc(f)}</span>`).join("")}</div>
        <div class="stats" style="margin:0">
          <div class="stat"><b class="num">${s.answered}<small class="muted" style="font-size:14px"> / ${m.present}</small></b><span>Answered</span></div>
          <div class="stat"><b class="num">${s.joining}</b><span>Countries joining</span></div>
          <div class="stat"><b class="num">${s.competitors}</b><span>Competitors${rTeam(sk) ? ` (${s.entries} team${s.entries === 1 ? "" : "s"})` : ""}</span></div>
          <div class="stat"><b style="font-size:16px;margin-top:6px">${rulePill(s.check)}</b><span>${s.check.ok ? "Meets the general rule" : `Needs ${esc(s.check.short)}`}</span></div></div>
        <div class="muted" style="font-size:13px">General rule: ${esc(ruleText(ruleNow()))} · Against min / max: <span class="pill ${d.cls}">${esc(d.label)}</span></div>
        ${rCap(sk, s.entries)}
        <div class="resp">${tiles}</div>
        <div class="factions"><button class="btn" data-act="m-round-act" data-id="close">${icon("stop")} Close this skill</button>
          <button class="btn primary" data-act="m-round-act" data-id="next">${nextId ? `Close and call next: ${esc(rSkill(nextId).name)}` : "Close: last skill"}</button></div></section>`;
    } else if (adoption && !it.confirmed) {
      const ok = adoption.status === "closed" && adoption.decision === "approved";
      main = `<section class="panel"><h2>With the members for adoption</h2>
        <p class="muted" style="margin:0">Every skill has been called. Item ${adoption.no}, <b>${esc(adoption.title)}</b>, asks the members to adopt the summary below. Answers can no longer change${adoption.voted ? "" : "; delete that item to reopen the round"}.</p>
        <div class="filters">${mItemPill(adoption)}${adoption.voted ? `<span class="muted">${adoption.voted} of ${m.present} voted · ${M_ORDER.map((k) => `${esc(adoption.options[k])} ${adoption.tally[k]}`).join(" · ")}</span>` : ""}</div>
        <div class="factions">${adoption.status === "pending" ? `<button class="btn green" data-act="m-item-status" data-id="${esc(adoption.id)}" data-status="open" ${live ? "" : "disabled"}>${icon("play")} Open voting on adoption</button>` : ""}
          ${adoption.status === "open" ? `<button class="btn primary" data-act="m-item-status" data-id="${esc(adoption.id)}" data-status="closed">${icon("stop")} Close voting</button>` : ""}
          ${adoption.status === "closed" ? `<label class="fl" style="min-width:240px">Decision of the Committee<select data-change="m-decision" data-id="${esc(adoption.id)}"><option value="">— Record the decision —</option>${Object.entries(M_DECISION).map(([k, l]) => `<option value="${k}" ${adoption.decision === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>` : ""}</div>
        ${ok ? `<div class="note">Adopted by the members. Press <b>Create entries</b> under the summary to create all Provisional entries.</div>` : ""}</section>`;
    } else if (locked) {
      main = `<section class="panel"><h2>Round confirmed</h2><div class="note">${it.confirmed.created} Provisional entr${it.confirmed.created === 1 ? "y was" : "ies were"} created${it.confirmed.upgraded ? ` and ${it.confirmed.upgraded} earlier entr${it.confirmed.upgraded === 1 ? "y was" : "ies were"} moved to Provisional` : ""} on ${fmtWhen(it.confirmed.at)}, after the members adopted the results${(() => { const ad = m.agenda.find((x) => x.id === it.confirmed.adoption); return ad ? ` (item ${ad.no})` : ""; })()}. Hosts now review them under Entry decisions.</div>
        ${(() => { const st = Object.entries(it.confirmed.statuses || {}); if (!st.length) return ""; const off = st.filter(([, v]) => v === "Official"), tbd = st.filter(([, v]) => v === "TBD");
          return `<div class="note">Skill status set by the general rule: <b>${off.length} Official Skill${off.length === 1 ? "" : "s"}</b>${tbd.length ? ` and <b>${tbd.length} TBD</b>: ${tbd.map(([id]) => esc(rSkill(id).name)).join(", ")}` : ""}. Demo Skills and withdrawn skills were left as they were.</div>`; })()}
        ${(it.confirmed.review || []).length ? `<div class="note warn"><b>Check these countries' earlier entries:</b><ul style="margin:6px 0 0">${it.confirmed.review.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}
        <p class="muted" style="margin:0">Countries that were absent register in the Entries tab while the Provisional stage is open.</p></section>`;
    } else {
      const done = rCalled(it), total = (it.queue || []).length;
      main = `<section class="panel"><h2>${done ? `${done} of ${total} skills called` : "Ready to start"}</h2>
        <p class="muted" style="margin:0">${nextId ? `Next skill: <b>${esc(rSkill(nextId).name)}</b> (${esc(rSkill(nextId).sector || "No sector")}). Countries answer on their own screens; you can also record an answer for a present country.` : "Every skill has been called. Review the summary below by skill or by country, then put it to the members for final approval and adoption. The entries are created once they adopt it."}</p>
        ${!live ? `<div class="note warn">Start the meeting to call skills.</div>` : ""}
        <div class="factions">${!anyAns ? `<button class="btn" data-act="m-round-act" data-id="refresh" title="Use after changing skills or sectors">Rebuild the list of skills</button>` : ""}
          ${nextId ? `<button class="btn green" data-act="m-round-act" data-id="next" ${live ? "" : "disabled"}>${icon("play")} Call ${done ? "next" : "first"} skill: ${esc(rSkill(nextId).name)}</button>` : anyAns ? `<button class="btn primary" data-act="m-round-adopt">Put the results to the members for adoption</button>` : ""}</div></section>`;
    }
    if (it.confirmed) main += mLatePanel(m, it);
    return `${others.length > 1 ? `<div class="filters">${others.map((a) => `<button class="chip" data-act="m-round-pick" data-id="${esc(a.id)}" aria-pressed="${a.id === it.id}">Item ${a.no}: ${esc(a.title)}</button>`).join("")}</div>` : ""}
      <div class="rr"><div class="queue">${queue || `<div class="empty">No skills in this round.</div>`}</div><div style="display:grid;gap:18px">${main}</div></div>
      ${mRoundMatrix(m, it)}`;
  }
  function mRoundMatrix(m, it) {
    const group = ["table", "skill", "country"].includes(M.rgroup) ? M.rgroup : "table";
    const adoption = it.adoptionId ? m.agenda.find((x) => x.id === it.adoptionId) : null, adopted = !!(adoption && adoption.status === "closed" && adoption.decision === "approved");
    const allCalled = !(it.queue || []).some((id) => it.rounds[id].status !== "closed");
    let entries = 0, competitors = 0;
    const rows = rGroups(it).map((g) => `<tr class="sec"><td colspan="${COUNTRIES.length + 4}">${esc(g.sector)}</td></tr>${g.ids.map((id) => {
      const sk = rSkill(id), r = it.rounds[id], s = rSum(it, id), d = rDemand(sk, s.entries); entries += s.entries; competitors += s.competitors;
      return `<tr><td><b>${esc(sk.name)}</b><span class="sub">${esc(sk.host)} · ${rTeam(sk) ? "Team" : "Individual"}${r.status === "pending" ? " · not called yet" : r.status === "open" ? " · answering" : ""}</span></td>
        ${COUNTRIES.map(([c]) => { const x = (r.answers || {})[c]; return `<td><span class="c ${!x ? "q" : !x.join ? "n" : rTeam(sk) ? "t" : "j"}${ltc(x)}"${x && x.late ? ` title="${esc(countryName(c))}: ${esc(rAns(sk, x))}${esc(ltt(sk, x))}"` : ""}>${x ? rShort(sk, x) : ""}</span></td>`; }).join("")}
        <td class="num"><b>${s.competitors}</b></td><td>${r.status === "pending" ? `<span class="muted" style="font-size:12px">not called</span>` : rulePill(s.check)}</td><td>${r.status === "pending" ? "" : `<span class="pill ${d.cls}">${esc(d.label)}</span>`}</td></tr>`; }).join("")}`).join("");
    const can = !it.confirmed && adopted && entries > 0;
    const why = it.current ? "Close the skill in hand first" : !allCalled ? "Call every skill first" : !adoption ? "Put the results to the members for adoption first" : !adopted ? "The members have not adopted the results yet" : "";
    const action = it.confirmed ? `<span class="pill good">Entries created</span>`
      : allCalled && !adoption && entries ? `<button class="btn primary" data-act="m-round-adopt">Put to the members for adoption</button>`
      : `<button class="btn primary" data-act="m-round-confirm" ${can ? "" : "disabled"} title="${esc(why)}">Create ${entries} Provisional entr${entries === 1 ? "y" : "ies"}</button>`;
    const steps = `<ol class="steps"><li class="${allCalled ? "done" : "now"}">Call every skill <small>${rCalled(it)} of ${(it.queue || []).length}</small></li>
      <li class="${adoption ? "done" : allCalled ? "now" : ""}">Put to the members</li>
      <li class="${adopted ? "done" : adoption ? "now" : ""}">Members adopt <small>${adoption ? (adoption.decision ? esc(M_DECISION[adoption.decision]) : adoption.status === "open" ? "voting open" : adoption.status === "closed" ? "decision to record" : "item " + adoption.no) : ""}</small></li>
      <li class="${it.confirmed ? "done" : adopted ? "now" : ""}">Create entries <small>and set Official / TBD</small></li></ol>`;
    const lateNote = it.lateApplied ? ` · <span class="lt-key">outlined</span> = changed by a late change (${it.lateApplied} applied)` : "";
    const legend = group === "table" ? `<span class="muted">1 or 2 = competitors · 1T = one team · – = not joining · blank = no answer yet${lateNote}</span>` : `<span class="muted">${group === "skill" ? "Countries joining each skill, sector by sector" : "Skills each country joins, sector by sector"}${lateNote}</span>`;
    const top = `<div class="panel"><div class="panel-head"><div><h2>Summary</h2>${legend}</div>
      <div class="factions"><a class="btn small" href="/api/export/meeting-${esc(m.id)}.csv">${icon("download")} Export CSV</a>${it.reset && (it.reset.records || it.reset.effects || it.reset.registry) ? `<button class="btn small danger" data-act="m-item-reset" data-id="${esc(it.id)}">${icon("undo")} Reset round</button>` : ""}${action}</div></div>${steps}${rGroupChips(group, true)}`;
    if (group !== "table") return `${top}${rSummary(rResults(it), group)}</div>`;
    return `${top}<div class="rulebar"><b>General rule:</b> an Official Skill has ${esc(ruleText(it.rule || ruleNow()))}. Skills below it are <b>TBD</b>.${it.rule ? " (Rule as put to the members.)" : ""}</div>
      <div class="tablebox"><table class="mx"><thead><tr><th>Skill</th>${COUNTRIES.map(([c, n]) => `<th title="${esc(n)}">${c}</th>`).join("")}<th>Competitors</th><th>General rule</th><th>Demand</th></tr></thead><tbody>${rows}</tbody>
        <tfoot><tr><td><b>Total</b></td><td colspan="${COUNTRIES.length}"></td><td class="num"><b>${competitors}</b></td><td><span class="muted">${it.queue.filter((id) => it.rounds[id].status !== "pending" && rSum(it, id).check.ok).length} Official</span></td><td><span class="muted">${entries} entr${entries === 1 ? "y" : "ies"}</span></td></tr></tfoot></table></div>
      ${it.confirmed ? "" : `<p class="muted" style="margin:0;font-size:14px">Nothing is entered until the members adopt the results and you press <b>Create entries</b>: then each competitor (or team) becomes one Provisional entry with the decision Pending, all at once. A country's earlier entries in a skill count toward its answer.</p>`}</div>`;
  }
  function mRoundRecordForm(m, c) {
    const it = rItem(m), sk = rSkill(it.current), x = (it.rounds[it.current].answers || {})[c];
    const opts = [["no", "Not joining"], ...(rTeam(sk) ? [["1", "Join with 1 team"]] : [["1", "Join with 1 competitor"], ["2", "Join with 2 competitors"]])];
    const curv = !x ? "" : !x.join ? "no" : String(x.count);
    formSheet(`${countryName(c)}: ${sk.name}`, "Record the answer given in the meeting", `<form class="f" data-form="m-round-record" data-id="${esc(m.id)}" data-item="${c}">
      ${opts.map(([v, l]) => `<label class="radio"><input type="radio" name="ans" value="${v}" ${curv === v ? "checked" : ""} required><span><b>${l}</b></span></label>`).join("")}
      <p class="err" id="form-err" hidden></p><div class="factions"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary" type="submit">Save</button></div></form>`);
  }

  /* country: answer the skill in hand */
  function mCardRound(m, a, me) {
    const cur = a.current, mineList = (a.queue || []).map((id) => [id, (a.rounds[id] || {}).mine]).filter(([, x]) => x);
    const mineHtml = mineList.length ? mDrawer("r-mine", "Our answers", mineList.length, `<ul class="mini">${mineList.map(([id, x]) => { const sk = rSkill(id); return `<li><span class="no">${rPos(a, id)}</span><span class="t">${esc(sk.name)}<small>${esc(sk.sector || "")}</small></span><span class="pill ${x.join ? "good" : ""}">${esc(rAns(sk, x))}</span></li>`; }).join("")}</ul>`) : "";
    if (!me.present) return `<section class="focus">${mHead("Provisional registration", a, true)}<div class="note warn">Your country is not marked present, so you cannot answer in this round. Register in the <a href="#entries">Entries</a> tab while the Provisional stage is open, or ask the Central Secretariat to mark you present.</div></section>`;
    if (!cur) return `<section class="focus calm"><div class="f-eyebrow live-dot">Provisional registration round</div><h1 class="f-title">Waiting for the Chair to call the next skill</h1>
      <p class="muted">${rCalled(a)} of ${(a.queue || []).length} skills called. The next skill appears here by itself.</p><div class="pulse-ring"></div></section>${mineHtml}`;
    const sk = rSkill(cur), r = a.rounds[cur], x = r.mine, team = rTeam(sk);
    const head = `<div class="f-eyebrow live-dot">${esc(sk.sector || "Provisional registration")}</div><h1 class="f-title"><span class="f-no">${rPos(a, cur)}</span>${esc(sk.name)}</h1>
      <div class="facts3" style="margin-bottom:14px">${rFacts(sk).map((f) => `<span class="pill">${esc(f)}</span>`).join("")}</div>`;
    const progress = r.answered != null ? `<span>${r.answered} of ${m.present} answered</span>` : "";
    if (x && !M.editing["r:" + cur]) return `<section class="focus done">${head}
      <div class="ballot ${x.join ? "yes" : "no"}"><div class="ic">${x.join ? "✓" : "✕"}</div><div><div class="muted" style="font-size:13px">Your answer is recorded · ${mTime(x.at)}${x.byCentral ? " · recorded by the Central Secretariat" : x.by && x.by !== S.uid ? ` · by ${esc(nameOf(x.by))}` : ""}</div><div class="v">${x.join ? `Join with ${esc(rAns(sk, x))}` : "Not joining"}</div></div></div>
      <div class="filters" style="margin-top:14px;font-size:13px;color:var(--muted)">${progress}<span class="spacer"></span>${m.settings.allowChange ? `<button class="btn" data-act="m-round-edit" data-id="${esc(cur)}">Change our answer</button>` : ""}</div></section>${mineHtml}`;
    const d = M.rdrafts[cur] || (M.rdrafts[cur] = { join: x ? x.join : null, count: x && x.join ? x.count : team ? 1 : 0 });
    const ready = d.join === false || (d.join === true && (team || d.count === 1 || d.count === 2));
    const label = d.join === false ? "Submit: not joining" : d.join === true ? (ready ? `Submit: join with ${team ? "1 team" : `${d.count} competitor${d.count === 1 ? "" : "s"}`}` : "Choose how many competitors") : "Choose an answer";
    return `<section class="focus is-open">${head}
      <form class="f" data-form="m-round-answer" data-id="${esc(m.id)}" data-item="${esc(a.id)}">
      <b>Will ${esc(countryName(m.me))} join this skill?</b>
      <div class="choices two" role="radiogroup" aria-label="Join this skill">
        <button type="button" role="radio" aria-checked="${d.join === true}" class="choice yes ${d.join === true ? "sel" : ""}" data-act="m-round-join" data-id="${esc(cur)}" data-v="1"><span class="ic">✓</span>Join</button>
        <button type="button" role="radio" aria-checked="${d.join === false}" class="choice no ${d.join === false ? "sel" : ""}" data-act="m-round-join" data-id="${esc(cur)}" data-v="0"><span class="ic">✕</span>Not joining</button></div>
      ${d.join === true ? (team ? `<b>Team</b><div class="teamfix"><span class="ic" style="font-size:22px">👥</span><div><b>1 team · ${Number(sk.teamSize) || 2} competitors</b><div style="font-size:13px">A team skill allows one team per country.</div></div></div>`
        : `<b>How many competitors? <span class="muted" style="font-weight:400">up to 2 per country</span></b><div class="seg2" role="radiogroup" aria-label="Number of competitors">${[1, 2].map((k) => `<button type="button" role="radio" aria-checked="${d.count === k}" class="${d.count === k ? "sel" : ""}" data-act="m-round-count" data-id="${esc(cur)}" data-v="${k}">${k}<small>competitor${k === 1 ? "" : "s"}</small></button>`).join("")}</div>`) : ""}
      <button class="btn primary lg block" type="submit" ${ready ? "" : "disabled"}>${label}</button></form>
      <div class="filters" style="justify-content:space-between;margin-top:10px;font-size:13px;color:var(--muted)"><span>${m.settings.allowChange ? "You can change this until the Chair moves to the next skill." : `<b style="color:var(--warn)">An answer cannot be changed once submitted.</b>`}</span>${progress}
        ${x ? `<button class="btn small" data-act="m-round-cancel" data-id="${esc(cur)}">Keep our answer</button>` : ""}</div></section>${mineHtml}`;
  }
  function mCardRoundDone(a) {
    const mine = (a.queue || []).map((id) => [id, (a.rounds[id] || {}).mine]).filter(([, x]) => x && x.join);
    return `<section class="focus"><div class="f-eyebrow">Provisional registration round</div><h1 class="f-title">${a.confirmed ? "Your entries have been created" : "The round has finished"}</h1>
      <p class="muted">${a.confirmed ? `They are in the <a href="#entries">Entries</a> tab as Provisional, waiting for each host's decision. Add competitor names there when you have them.` : "The Chair will confirm the results. Your entries then appear in the Entries tab."}</p>
      ${mine.length ? `<ul class="mini" style="text-align:left">${mine.map(([id, x]) => { const sk = rSkill(id); return `<li><span class="t">${esc(sk.name)}<small>${esc(sk.host)} · ${esc(sk.sector || "")}</small></span><span class="pill good">${esc(rAns(sk, x))}</span></li>`; }).join("")}</ul>` : `<div class="note">Your country did not join any skill in this round.</div>`}</section>`;
  }

  /* ---------- late changes after a confirmed round ---------- */
  const LATE_STATUS = { requested: ["Waiting for the Chair", "warn"], applied: ["Agreed and applied", "good"], declined: ["Declined", ""] };
  const latePill = (s) => `<span class="pill ${(LATE_STATUS[s] || ["", ""])[1]}">${esc((LATE_STATUS[s] || [s])[0])}</span>`;
  const lateAppliedText = (r, sk) => `Applied: ${r.created} entr${r.created === 1 ? "y" : "ies"} created, ${r.withdrawn} withdrawn${r.status ? ` · ${sk ? sk.name : "the skill"} is now ${r.status === "Official" ? "an Official Skill" : r.status}` : ""}`;
  const lateFromTo = (sk, x) => `${esc(rAns(sk, x.before) || "No answer")} → <b>${esc(rAns(sk, x))}</b>`;
  function lateEffectHtml(e) {
    if (!e) return "";
    const b = e.before, a = e.after;
    return `<span class="num">${b.counted} → ${a.counted} counted · ${b.countries} → ${a.countries} countr${a.countries === 1 ? "y" : "ies"}</span>
      ${b.class !== a.class ? ` <span class="pill ${a.class === "Official" ? "good" : "warn"}">Becomes ${a.class === "Official" ? "Official Skill" : "TBD"}</span>` : ` <span class="pill">Stays ${esc(a.class)}</span>`}
      ${e.officials ? ` <span class="pill warn" title="Agree a new ${esc(e.officials)} in a skill officials item">Is the ${esc(e.officials)}</span>` : ""}`;
  }
  function lateTable(list, ctl, withStatus) {
    return `<div class="tablebox"><table class="rt"><thead><tr><th>Country</th><th>Skill</th><th>Change</th><th>Effect on the skill ${tip("rule")}</th>${withStatus ? "<th>Status</th>" : ""}<th></th></tr></thead><tbody>
      ${list.map((x) => { const sk = rSkill(x.skillId); return `<tr><td><span class="fx">${flagImg(x.country, "sm")} <b>${esc(countryName(x.country))}</b></span></td>
        <td><b>${esc(sk.name)}</b><span class="sub">${esc(sk.host)} · ${rTeam(sk) ? "Team" : "Individual"}</span></td>
        <td>${lateFromTo(sk, x)}${x.reason ? `<span class="sub">“${esc(x.reason)}”</span>` : ""}${x.byCentral ? `<span class="sub">Recorded by Central</span>` : ""}</td>
        <td>${lateEffectHtml(x.effect)}</td>${withStatus ? `<td>${latePill(x.status)}</td>` : ""}<td style="white-space:nowrap">${ctl ? ctl(x) : ""}</td></tr>`; }).join("")}</tbody></table></div>`;
  }
  function mLatePanel(m, it) {
    const late = it.late || [], live = m.status === "live", r = `data-round="${esc(it.id)}"`;
    const req = late.filter((x) => x.status === "requested"), done = late.filter((x) => x.status !== "requested").sort((p, q) => (q.decidedAt || q.at) - (p.decidedAt || p.at));
    const act = (x, a, label, cls = "") => `<button class="btn small ${cls}" data-act="m-late-act" data-id="${esc(x.id)}" data-action="${a}" ${r}>${label}</button>`;
    return `<div class="panel" id="late-panel"><div class="panel-head"><div><h2>Late changes ${req.length ? `<span class="pill warn">${req.length} new</span>` : ""}</h2>
        <div class="muted" style="font-size:14px;max-width:72ch">After the round is confirmed, a present country can ask to join a skill, change its number of competitors, or withdraw. The Chair agrees or declines each request. Agreeing applies it at once: the country's Provisional entries are created or withdrawn, and the skill becomes Official or TBD under the rule adopted with the round. There is no members' vote.</div></div>
        <div class="factions"><button class="btn" data-act="m-late-new" ${r} ${live ? "" : "disabled"} title="${live ? "" : "The meeting must be in session"}">${icon("plus")} Record a change for a country</button></div></div>
      ${req.length ? `<h3>Requests to review</h3>${lateTable(req, (x) => `${act(x, "decline", "Decline")} ${act(x, "agree", `${icon("check")} Agree and apply`, "primary")}`, false)}` : emptyHint("No late changes waiting.", "Requests from countries appear here as they arrive.")}
      ${done.length ? `<details class="how"><summary>Decided (${done.length})</summary><div>${lateTable(done, (x) => (x.status === "declined" ? act(x, "reopen", "Reopen") : ""), true)}</div></details>` : ""}</div>`;
  }
  function mLateForm(m, central) {
    const L = central ? null : m.late, it = central ? rItem(m) : null;
    const queue = central ? it.queue : L.queue, cur = (id) => (central ? null : L.mine[id]);
    const present = central ? COUNTRIES.filter(([c]) => (m.attendance[c] || {}).present) : [];
    formSheet(central ? "Record a late change" : "Ask for a late change", `${m.title} · item ${central ? it.no : L.no}`, `<form class="f" data-form="m-late" data-id="${esc(m.id)}" data-item="${esc(central ? it.id : L.item)}">
      <p class="muted" style="margin:0">${central ? "Record a change a country asked for in the room. It counts as agreed by the Chair and applies at once: the country's entries are created or withdrawn, and the skill's status is updated." : "The Chair reviews your request in the meeting. If the Chair agrees, it applies at once: your entries are created or withdrawn to match."}</p>
      ${central ? `<label class="fl">Country<select name="country" required><option value="">Choose a present country…</option>${present.map(([c, n]) => `<option value="${c}">${esc(n)}</option>`).join("")}</select></label>` : ""}
      <label class="fl">Skill<select name="skillId" required data-change="m-late-skill"><option value="">Choose a skill…</option>${rGroups({ queue }).map((g) => `<optgroup label="${esc(g.sector)}">${g.ids.map((id) => { const sk = rSkill(id), x = central ? null : cur(id); return `<option value="${esc(id)}" data-team="${rTeam(sk) ? 1 : 0}">${esc(sk.name)} (${esc(sk.host)})${central ? "" : ` · now: ${esc(rAns(sk, x) || "no answer")}`}</option>`; }).join("")}</optgroup>`).join("")}</select></label>
      <fieldset class="fl" style="border:0;padding:0;margin:0"><legend style="font-weight:600;font-size:13px;margin-bottom:6px">${central ? "The country's answer" : "Our answer"}</legend>
        <div class="late-ch">${[["0", "Not joining", "Withdraw from the skill"], ["1", "Join with 1", "1 competitor, or 1 team"], ["2", "Join with 2", "2 competitors (individual skills only)"]].map(([v, l, h]) => `<label class="radio"><input type="radio" name="answer" value="${v}" required><span><b>${l}</b><small>${h}</small></span></label>`).join("")}</div></fieldset>
      <label class="fl">Reason <small>optional, shown to the Chair</small><textarea name="reason" maxlength="300" placeholder="e.g. Our competitor was confirmed after the round"></textarea></label>
      <p class="err" id="form-err" hidden></p>
      <div class="factions"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary" type="submit">${central ? "Record and apply" : "Send to the Chair"}</button></div></form>`);
  }
  function mLateCountry(m, me) {
    const L = m.late; if (!L) return "";
    const can = m.status === "live" && me.present, list = L.changes || [];
    const rows = list.map((x) => { const sk = rSkill(x.skillId); return `<li><span class="t">${esc(sk.name)}<small>${lateFromTo(sk, x)}</small></span>${latePill(x.status)}${x.status === "requested" ? `<button class="btn small" data-act="m-late-cancel" data-id="${esc(x.id)}">Withdraw request</button>` : ""}</li>`; }).join("");
    if (!can && !list.length) return "";
    return `<section class="drawer late-box"><div class="drawer-h" style="cursor:default"><span>Late changes to the registration</span></div>
      <div style="padding:4px 16px 14px;display:grid;gap:10px"><p class="muted" style="margin:0;font-size:14px">The registration round is confirmed. If your country needs to join a skill, change its number of competitors, or withdraw, ask the Chair here.</p>
        ${rows ? `<ul class="mini">${rows}</ul>` : ""}
        ${can ? `<button class="btn" data-act="m-late-ask">${icon("plus")} Ask for a late change</button>` : ""}</div></section>`;
  }

  /* ---------- skill officials: Jury Chairperson (draw), Chief Expert and Deputy (agreed) ---------- */
  const isOff = (a) => !!a && a.kind === "officials";
  const oItem = (m) => { const list = m.agenda.filter(isOff); return list.find((a) => a.id === M.offId) || list.find((a) => a.status === "open") || list.find((a) => !a.recorded) || list[0] || null; };
  const oInfo = (a) => a.info || { eligible: [], td: {}, participants: {}, experts: {}, hosts: {}, prior: {} };
  const oExpert = (a, id, c) => ((oInfo(a).experts || {})[id] || {})[c] || "";
  const oTd = (a, c) => (oInfo(a).td || {})[c] || "";
  // Chief Expert and Deputy posts a country already holds in this item, other than the given skill
  const oLoad = (a, c, except) => { const n = { ce: 0, dce: 0 }; for (const id of a.queue || []) if (id !== except) { const p = a.posts[id] || {}; if (p.ce === c) n.ce++; if (p.dce === c) n.dce++; } return n; };
  const oAgreed = (a) => (a.queue || []).filter((id) => (a.posts[id] || {}).agreed).length;
  const oNeutral = (a, id, c) => !!c && !(oInfo(a).participants[id] || []).includes(c) && oInfo(a).hosts[id] !== c;
  function oShares(a) {
    const inf = oInfo(a), n = {}; for (const c of inf.eligible) n[c] = inf.prior[c] || 0;
    for (const id of a.queue || []) { const c = (a.posts[id] || {}).jc; if (c) n[c] = (n[c] || 0) + 1; }
    const vals = Object.values(n); return { n, min: vals.length ? Math.min(...vals) : 0, max: vals.length ? Math.max(...vals) : 0 };
  }
  const oFlagTag = (a, id) => { const c = a.posts[id].jc; if (!c) return ""; const inf = oInfo(a);
    if (inf.hosts[id] === c) return `<span class="pill warn" title="The chair is from the host country">host country</span>`;
    if ((inf.participants[id] || []).includes(c)) return `<span class="pill warn" title="The chair's country takes part in this skill">takes part</span>`;
    return `<span class="pill good" title="Not taking part and not the host">neutral</span>`; };
  const oSteps = (a) => { const s = a.recorded ? 5 : a.adoptionId ? 4 : a.jcConfirmed ? (oAgreed(a) === a.queue.length ? 4 : 3) : 1;
    return `<div class="steps">${["Draw the Jury Chairpersons", "Confirm them", "Agree Chief Expert and Deputy, skill by skill", "Members adopt the list", "Record the appointments"].map((l, i) => `<span class="${i + 1 < s || a.recorded ? "done" : i + 1 === s ? "on" : ""}"><b>${i + 1}</b>${esc(l)}${i + 1 < s || a.recorded ? " ✓" : ""}</span>`).join("")}</div>`; };
  // the list of appointments; `a` is the officials item or the results carried by its adoption item
  function oTable(a, compact) {
    if (compact) return `<ul class="mini olist">${(a.queue || []).map((id) => { const sk = rSkill(id), p = a.posts[id] || {}, f = (k, c) => (c ? `<span class="fx"><i>${k}</i>${flagImg(c, "sm")}${esc(countryName(c))}</span>` : "");
      return `<li><span class="t"><b>${esc(sk.name)}</b><small>${esc(sk.host)} · ${esc(sk.sector || "")}</small><span class="ol">${f("Jury Chair", p.jc)}${f("Chief Expert", p.ce)}${f("Deputy", p.dce)}</span></span></li>`; }).join("")}</ul>`;
    const cell = (c, name) => (c ? `<span class="fx">${flagImg(c, "sm")}<b>${esc(compact ? c : countryName(c))}</b></span>${compact ? "" : `<span class="sub">${esc(name || "Name to come")}</span>`}` : `<span class="muted">—</span>`);
    return `<div class="tablebox"><table class="${compact ? "otab" : ""}"><thead><tr><th>Skill</th><th>Jury Chair${compact ? "" : "person"}</th><th>Chief Expert</th><th>Deputy${compact ? "" : " Chief Expert"}</th></tr></thead><tbody>${(a.queue || []).map((id) => { const sk = rSkill(id), p = a.posts[id] || {};
      return `<tr><td><b>${esc(sk.name)}</b><span class="sub">${esc(sk.host)}${compact ? "" : ` · ${(oInfo(a).participants[id] || []).length} countries`}</span></td><td>${cell(p.jc, oTd(a, p.jc) || "name to follow")}</td><td>${cell(p.ce, oExpert(a, id, p.ce))}</td><td>${cell(p.dce, oExpert(a, id, p.dce))}${p.agreed === false ? ` <span class="pill">open</span>` : ""}</td></tr>`; }).join("")}</tbody></table></div>`;
  }
  function oAdoptPanel(m, a, adoption) {
    const live = m.status === "live", ready = oAgreed(a) === a.queue.length;
    if (a.recorded) return `<div class="note">Adopted by the members${adoption ? ` (item ${adoption.no})` : ""} and recorded on each skill on ${fmtWhen(a.recorded.at)}. They appear in the Skills catalogue.</div>`;
    if (!adoption) return `<div class="factions"><span class="muted" style="font-size:13px;margin-right:auto">${ready ? "Every skill is agreed. Put the list to the members for adoption and approval." : `${a.queue.length - oAgreed(a)} skill${a.queue.length - oAgreed(a) === 1 ? "" : "s"} still to agree.`}</span>
      <button class="btn primary" data-act="m-off-act" data-id="adopt" ${ready ? "" : "disabled"}>Put the list to the members for adoption</button></div>`;
    const ok = adoption.status === "closed" && adoption.decision === "approved";
    return `<div class="note"><b>With the members for adoption.</b> Item ${adoption.no}, <b>${esc(adoption.title)}</b>, asks the members to adopt this list. It can no longer change${adoption.voted ? "" : "; delete that item to make changes"}.</div>
      <div class="filters">${mItemPill(adoption)}${adoption.voted ? `<span class="muted">${adoption.voted} of ${m.present} voted · ${M_ORDER.map((k) => `${esc(adoption.options[k])} ${adoption.tally[k]}`).join(" · ")}</span>` : ""}</div>
      <div class="factions">${adoption.status === "pending" ? `<button class="btn green" data-act="m-item-status" data-id="${esc(adoption.id)}" data-status="open" ${live ? "" : "disabled"}>${icon("play")} Open voting on adoption</button>` : ""}
        ${adoption.status === "open" ? `<button class="btn primary" data-act="m-item-status" data-id="${esc(adoption.id)}" data-status="closed">${icon("stop")} Close voting</button>` : ""}
        ${adoption.status === "closed" ? `<label class="fl" style="min-width:240px">Decision of the Committee<select data-change="m-decision" data-id="${esc(adoption.id)}"><option value="">— Record the decision —</option>${Object.entries(M_DECISION).map(([k, l]) => `<option value="${k}" ${adoption.decision === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>` : ""}
        <button class="btn primary" data-act="m-off-act" data-id="record" ${ok ? "" : "disabled"} title="${ok ? "" : "Available once the members adopt the list (decision Approved)"}">Record the appointments</button></div>`;
  }
  function mOfficials(m) {
    const a = oItem(m), others = m.agenda.filter(isOff);
    const chips = others.length > 1 ? `<div class="filters">${others.map((x) => `<button class="chip" data-act="m-off-pick" data-id="${esc(x.id)}" aria-pressed="${!!a && x.id === a.id}">Item ${x.no}: ${esc(x.title)}${x.recorded ? " ✓" : ""}</button>`).join("")}</div>` : "";
    if (!a) return `<div class="panel"><h2>Skill officials</h2><p class="muted" style="margin:0">For each Official Skill the meeting assigns, by consensus, a <b>Jury Chairperson</b> (drawn per country by the system so every country chairs the same number of juries; the country's Technical Delegate chairs, and can be named later), a <b>Chief Expert</b> and a <b>Deputy Chief Expert</b> (chosen together from the countries taking part in the skill).</p>
      <div class="factions"><button class="btn primary" data-act="m-off-new">${icon("plus")} Add skill officials to the agenda</button></div></div>`;
    const inf = oInfo(a), live = m.status === "live", open = a.status === "open", adoption = a.adoptionId ? m.agenda.find((x) => x.id === a.adoptionId) : null, locked = !!a.recorded || !!adoption, sh = oShares(a);
    const missing = COUNTRIES.filter(([c]) => !(inf.td || {})[c]);
    const head = `<div class="panel"><div class="panel-head"><div><h2>${esc(a.title)}</h2><div class="muted">Item ${a.no} · ${a.queue.length} Official Skill${a.queue.length === 1 ? "" : "s"} · TBD skills get their officials once they become Official</div></div>
      <div class="factions">${mItemPill(a)}${!open && !locked ? `<button class="btn green" data-act="m-item-status" data-id="${esc(a.id)}" data-status="open" ${live ? "" : "disabled"}>${icon("play")} Start this item</button>` : ""}
        ${open ? `<button class="btn" data-act="m-item-status" data-id="${esc(a.id)}" data-status="closed">${icon("stop")} Pause</button>` : ""}
        ${a.reset && (a.reset.records || a.reset.effects || a.reset.registry) ? `<button class="btn danger" data-act="m-item-reset" data-id="${esc(a.id)}">${icon("undo")} Reset</button>` : ""}</div></div>${oSteps(a)}</div>`;
    if (!a.queue.length) return head + `<div class="panel"><div class="note warn">There are no Official Skills yet. Confirm the registration round first, or set skill statuses.</div>
      <div class="factions"><button class="btn" data-act="m-off-act" data-id="refresh">Rebuild the list of skills</button></div></div>`;
    // step 1: Jury Chairpersons
    const canJc = !a.jcConfirmed && !locked;
    const rows = a.queue.map((id, i) => { const sk = rSkill(id), p = a.posts[id], part = inf.participants[id] || [];
      return `<tr><td class="num">${i + 1}</td><td><b>${esc(sk.name)}</b><span class="sub">${esc(sk.host)}</span></td>
        <td><span class="jn">${part.map((c) => flagImg(c, "sm")).join("")}</span><span class="sub">${part.length} countr${part.length === 1 ? "y" : "ies"}</span></td>
        <td>${canJc ? `<select data-change="m-off-jc" data-id="${esc(id)}" aria-label="Jury Chairperson for ${esc(sk.name)}"><option value="">— Choose —</option>${inf.eligible.map((c) => `<option value="${c}" ${p.jc === c ? "selected" : ""}>${esc(countryName(c))} · ${esc(oTd(a, c) || "name to follow")}${oNeutral(a, id, c) ? "" : " (takes part / host)"}</option>`).join("")}</select>`
          : p.jc ? `<b>${esc(countryName(p.jc))}</b><span class="sub">Technical Delegate · ${oTd(a, p.jc) ? esc(oTd(a, p.jc)) : `<i>name to follow</i>`}</span>` : `<span class="muted">—</span>`}</td>
        <td>${oFlagTag(a, id)} ${p.jcBy === "chair" ? `<span class="pill" title="Changed by agreement in the meeting">changed in the meeting</span>` : ""}</td></tr>`; }).join("");
    const shares = inf.eligible.map((c) => `<div class="share ${sh.n[c] > sh.min + 1 || (sh.max - sh.min > 1 && sh.n[c] === sh.max) ? "over" : ""}">${flagImg(c, "sm")}<span class="nm">${esc(countryName(c))}</span><b class="num">${sh.n[c]}${inf.prior[c] ? `<small> incl. ${inf.prior[c]} earlier</small>` : ""}</b></div>`).join("");
    const draw = a.draws && a.draws.length ? a.draws[a.draws.length - 1] : null;
    const jc = `<div class="panel ${!a.jcConfirmed ? "is-open" : ""}"><div class="panel-head"><h2>1 · Jury Chairpersons</h2>
        <div class="factions">${a.jcConfirmed ? `<span class="pill good">Confirmed ${fmtWhen(a.jcConfirmed.at)}</span>${locked ? "" : `<button class="btn small" data-act="m-off-act" data-id="reopen-jc">Reopen</button>`}` : ""}</div></div>
      <label class="switch"><input type="checkbox" data-change="m-off-neutral" ${a.neutral ? "checked" : ""} ${canJc ? "" : "disabled"}><i></i><span><b>Neutral chair</b>: not from a country taking part in the skill or hosting it, wherever the equal shares allow. The meeting can switch this off, or change any chair, before confirming.</span></label>
      ${missing.length ? `<div class="note">The draw is per country, so every member country is in it. No Technical Delegate registered yet: ${missing.map(([, n]) => esc(n)).join(", ")}. Their juries show <i>name to follow</i> until they register one in the Delegation tab.</div>` : ""}
      <div class="filters">${canJc ? `<button class="btn ${draw ? "" : "primary"}" data-act="m-off-draw" ${open ? "" : "disabled"} title="${open ? "" : "Start this item first"}">${icon("dice")} ${draw ? "Draw again" : "Draw the Jury Chairpersons"}</button>` : ""}
        ${draw ? `<span class="muted" style="font-size:13px">Draw ${a.draws.length} · ${fmtWhen(draw.at)} · code <code>${esc(draw.code.slice(0, 16))}…</code></span><button class="btn small" data-act="m-off-verify">Check the draw</button>` : ""}
        ${draw && (draw.notNeutral || []).length ? `<span class="pill warn">Not neutral by the draw: ${draw.notNeutral.map((x) => esc(rSkill(x).name)).join(", ")}</span>` : ""}</div>
      <div class="grid-jc"><div class="tablebox"><table class="jct"><thead><tr><th>#</th><th>Skill</th><th>Taking part</th><th>Jury Chairperson</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
        <div><b style="font-size:13px">Juries per country</b><div class="muted" style="font-size:12px;margin-bottom:6px">${sh.max - sh.min > 1 ? `<span style="color:var(--warn);font-weight:700">Not equal: shares differ by ${sh.max - sh.min}.</span>` : "Equal shares: no country has more than one jury more than another."}</div>${shares}</div></div>
      ${canJc ? `<div class="factions"><button class="btn primary" data-act="m-off-act" data-id="confirm-jc" ${a.queue.every((id) => a.posts[id].jc) ? "" : "disabled"}>${icon("check")} Confirm the Jury Chairpersons</button></div>` : ""}</div>`;
    // step 2: Chief Expert and Deputy
    let ce = "";
    if (a.jcConfirmed) {
      const cur = a.current && a.posts[a.current] ? a.current : null;
      const queue = rGroups(a).map((g) => `<h4>${esc(g.sector)}</h4>${g.ids.map((id) => { const sk = rSkill(id), p = a.posts[id];
        return `<button class="q ${id === cur ? "now" : p.agreed ? "done" : ""}" data-act="m-off-call" data-id="${esc(id)}" ${locked || !open ? "disabled" : ""}><span class="no">${p.agreed ? "✓" : a.queue.indexOf(id) + 1}</span><span class="t"><b>${esc(sk.name)}</b><small>${p.agreed ? `CE ${esc(p.ce)} · DCE ${esc(p.dce || "–")}` : `${(inf.participants[id] || []).length} countries`}</small></span>${id === cur ? `<span class="pill live">Now</span>` : ""}</button>`; }).join("")}`).join("");
      let main;
      if (cur) {
        const sk = rSkill(cur), p = a.posts[cur], part = inf.participants[cur] || [];
        const tiles = part.map((c) => { const role = p.ce === c ? "ce" : p.dce === c ? "dce" : "";
          return `<div class="ot ${role}">${flagImg(c, "lg")}<div class="w"><b>${esc(countryName(c))}</b><small>${oExpert(a, cur, c) ? `Expert: ${esc(oExpert(a, cur, c))}` : "Expert name to come"}</small>${(() => { const n = oLoad(a, c, cur); return n.ce || n.dce ? `<small class="load">Already: ${[n.ce ? `Chief Expert in ${n.ce}` : "", n.dce ? `Deputy in ${n.dce}` : ""].filter(Boolean).join(" · ")}</small>` : ""; })()}</div>
            ${p.agreed || locked ? (role ? `<span class="pill ${role === "ce" ? "good" : ""}">${role === "ce" ? "Chief Expert" : "Deputy"}</span>` : "")
              : `<div class="ob"><button class="btn small ${p.ce === c ? "primary" : ""}" data-act="m-off-ce" data-id="${esc(cur)}" data-k="ce" data-c="${c}" aria-pressed="${p.ce === c}">Chief Expert</button><button class="btn small ${p.dce === c ? "primary" : ""}" data-act="m-off-ce" data-id="${esc(cur)}" data-k="dce" data-c="${c}" aria-pressed="${p.dce === c}">Deputy</button></div>`}</div>`; }).join("");
        main = `<section class="panel is-open"><div class="sector-tag">${esc(sk.sector || "No sector")}</div>
          <div class="filters" style="align-items:center"><span class="num-badge">${a.queue.indexOf(cur) + 1}</span><h2 style="font-size:24px;margin:0">${esc(sk.name)}</h2>${p.agreed ? `<span class="pill good">Agreed</span>` : `<span class="pill live">Choosing</span>`}</div>
          <div class="muted" style="font-size:14px">Jury Chairperson: <b>${esc(countryName(p.jc))}</b> · ${esc(oTd(a, p.jc) || "name to follow")}. Choose, as agreed in the room, the Chief Expert and the Deputy from the ${part.length} countries taking part. They must be two different countries.</div>
          <div class="otiles">${tiles || `<div class="note warn">No country has an active entry in this skill.</div>`}</div>
          <div class="factions">${locked ? "" : p.agreed ? `<button class="btn" data-act="m-off-unagree" data-id="${esc(cur)}">Change</button>` : `<button class="btn primary" data-act="m-off-agree" data-id="${esc(cur)}" ${p.ce && (p.dce || part.length < 2) ? "" : "disabled"}>${icon("check")} Agreed · next skill</button>`}</div></section>`;
      } else main = `<section class="panel"><h2>2 · Chief Expert and Deputy</h2><p class="muted" style="margin:0">${oAgreed(a)} of ${a.queue.length} skills agreed. ${open ? "Pick a skill on the left to show its participating countries to the room." : "Start this item to call the skills."}</p></section>`;
      ce = `<div class="rr"><div class="queue">${queue}</div><div style="display:grid;gap:18px">${main}</div></div>`;
    }
    // step 3: record
    const all = a.jcConfirmed ? `<div class="panel"><div class="panel-head"><h2>3 · The list of appointments</h2>${a.recorded ? `<span class="pill good">Recorded ${fmtWhen(a.recorded.at)}</span>` : ""}</div>
      ${oTable(a)}${oAdoptPanel(m, a, adoption)}</div>` : "";
    return chips + head + jc + ce + all;
  }
  function mCardOfficials(m, a) {
    const inf = oInfo(a), me = m.me, cur = a.current && a.posts[a.current] ? a.current : null;
    const chairs = a.queue.filter((id) => a.posts[id].jc === me);
    const mine = chairs.length ? `<div class="note" style="margin-top:12px">${a.jcConfirmed ? "Your country chairs" : "By the draw, your country would chair"}: <b>${chairs.map((id) => esc(rSkill(id).name)).join(", ")}</b>.${S.delegates.some((d) => d.role === "td") ? "" : ` Your Technical Delegate chairs ${chairs.length === 1 ? "this jury" : "these juries"}: register one in the <a href="#delegation">Delegation</a> tab so the name is shown.`}</div>` : "";
    if (cur) {
      const sk = rSkill(cur), p = a.posts[cur], part = inf.participants[cur] || [];
      return `<section class="focus"><div class="f-eyebrow live-dot">${esc(sk.sector || "Skill officials")}</div><h1 class="f-title">${esc(sk.name)}</h1>
        <p class="muted" style="margin:0 0 10px">Jury Chairperson: <b>${esc(countryName(p.jc))}</b>${oTd(a, p.jc) ? ` · ${esc(oTd(a, p.jc))}` : ""}. The meeting agrees the Chief Expert and the Deputy among the countries taking part.</p>
        ${part.includes(me) ? `<div class="note">${esc(countryName(me))} takes part in this skill.</div>` : ""}
        <ul class="mini" style="padding:0">${part.map((c) => `<li class="${c === me ? "now" : ""}"><span class="t"><span class="fx">${flagImg(c, "sm")}${esc(countryName(c))}</span>${oExpert(a, cur, c) ? `<small>Expert: ${esc(oExpert(a, cur, c))}</small>` : ""}</span>${p.ce === c ? `<span class="pill good">Chief Expert</span>` : p.dce === c ? `<span class="pill">Deputy</span>` : ""}</li>`).join("")}</ul>
        <div class="muted" style="font-size:13px;margin-top:10px">${p.agreed ? "✓ Agreed by the meeting" : "Being agreed in the room…"}</div>${mine}</section>`;
    }
    const drawn = a.queue.some((id) => a.posts[id].jc);
    return `<section class="focus"><div class="f-eyebrow live-dot">Skill officials</div><h1 class="f-title">${a.jcConfirmed ? "Jury Chairpersons confirmed" : drawn ? "Draw of the Jury Chairpersons" : "Jury Chairpersons will be drawn"}</h1>
      <p class="muted" style="margin:0">${drawn ? "Every country chairs the same number of juries, give or take one." : "The system draws them per country, among all member countries, so that every country chairs the same number of juries. Each country's Technical Delegate chairs its juries."}</p>
      ${drawn ? `<ul class="mini" style="padding:0;margin-top:10px">${a.queue.map((id) => { const c = a.posts[id].jc; return `<li class="${c === me ? "now" : ""}"><span class="t">${esc(rSkill(id).name)}<small>${esc(rSkill(id).host)}</small></span>${c ? `<span class="fx">${flagImg(c, "sm")}${esc(c)}</span>` : ""}</li>`; }).join("")}</ul>` : `<div class="pulse-ring"></div>`}${mine}</section>`;
  }
  function viewProjectorOfficials(m, a, head) {
    const inf = oInfo(a), cur = a.current && a.posts[a.current] ? a.current : null;
    if (cur) {
      const sk = rSkill(cur), p = a.posts[cur], part = inf.participants[cur] || [];
      return `<div class="projector">${head}<div><div class="sub">${esc(sk.sector || "No sector")} · skill ${a.queue.indexOf(cur) + 1} of ${a.queue.length} · ${p.agreed ? `<span style="color:#4ade80">✓ Agreed</span>` : "Chief Expert and Deputy"}</div><h1>${esc(sk.name)}</h1>
        <div class="meta" style="margin-top:12px"><span>Jury Chairperson: <b>${esc(countryName(p.jc))}</b>${oTd(a, p.jc) ? ` · ${esc(oTd(a, p.jc))}` : ""}</span><span>${part.length} countries taking part</span></div></div>
        <div class="rgrid">${part.map((c) => `<div class="rg ${p.ce === c ? "ce" : p.dce === c ? "dce" : ""}">${flagImg(c, "pj")}<div class="pw"><b>${esc(countryName(c))}</b><span class="pos">${oExpert(a, cur, c) ? `Expert: ${esc(oExpert(a, cur, c))}` : ""}</span>${p.ce === c ? `<span class="st">Chief Expert</span>` : p.dce === c ? `<span class="st">Deputy Chief Expert</span>` : ""}</div></div>`).join("")}</div></div>`;
    }
    const drawn = a.queue.some((id) => a.posts[id].jc), sh = oShares(a), draw = a.draws && a.draws[a.draws.length - 1];
    if (!drawn) return `<div class="projector">${head}<div><div class="sub">Skill officials · ${a.queue.length} Official Skills</div><h1>Draw of the Jury Chairpersons</h1></div>
      <div class="sub" style="font-size:22px">Drawn per country, among ${inf.eligible.length} member countries. Every country chairs the same number of juries, give or take one.</div></div>`;
    return `<div class="projector">${head}<div class="ptop"><div><div class="sub">Skill officials · ${a.jcConfirmed ? "Confirmed" : "Drawn, to be confirmed"}${a.neutral ? " · neutral chair where the shares allow" : ""}</div><h1>Jury Chairpersons</h1></div></div>
      <div class="pjc"><div class="psum" style="columns:2 420px">${a.queue.map((id) => { const c = a.posts[id].jc; return `<div class="ps ${oNeutral(a, id, c) ? "ok" : "tbd"}" style="grid-template-columns:minmax(0,1fr) auto"><div class="nm"><b>${esc(rSkill(id).name)}</b><small>${esc(rSkill(id).host)} · ${esc(rSkill(id).sector || "")}</small></div><div class="who">${c ? flagImg(c, "sm") : ""} <b>${esc(countryName(c) || "–")}</b><small>${esc(oTd(a, c))}</small></div></div>`; }).join("")}</div>
        <div class="box"><div class="sub" style="font-size:15px;margin-bottom:8px">Juries per country</div>${inf.eligible.map((c) => `<div class="bal"><span>${flagImg(c, "sm")} ${esc(countryName(c))}</span><b>${sh.n[c]}</b></div>`).join("")}
          ${draw ? `<div class="seed">Draw code ${esc(draw.code)}</div>` : ""}</div></div>
      <div class="prule">Green edge: neutral chair (not taking part, not the host). Yellow edge: from a country taking part or hosting, where the equal shares left no neutral choice${a.queue.some((id) => a.posts[id].jcBy === "chair") ? ", or as agreed in the meeting" : ""}.</div></div>`;
  }
  /* projector */
  function viewProjectorRound(m, a, head) {
    const cur = a.current;
    if (!cur && (a.queue || []).length && rCalled(a) === a.queue.length) return viewProjectorSummary(m, a, head);
    if (!cur) return `<div class="projector">${head}<div><div class="sub">Provisional registration round · ${rCalled(a)} of ${(a.queue || []).length} skills called</div><h1>Waiting for the Chair to call the next skill</h1></div></div>`;
    const sk = rSkill(cur), s = rSum(a, cur), r = a.rounds[cur];
    const tiles = COUNTRIES.map(([c, n]) => { const x = (r.answers || {})[c], at = m.attendance[c] || {};
      return `<div class="rg ${x ? (x.join ? "join" : "nj") : at.present ? "" : "abs"}">${flagImg(c, "pj")}<div class="pw"><b>${esc(n)}</b><span class="pos">${x ? "" : at.present ? "Waiting…" : "Absent"}</span></div><span class="v">${x ? esc(x.join ? (rTeam(sk) ? "1 team" : `${x.count}`) : "–") : ""}</span></div>`; }).join("");
    return `<div class="projector">${head}<div><div class="sub">${esc(sk.sector || "No sector")} · skill ${rPos(a, cur)} of ${(a.queue || []).length} · <span style="color:#4ade80">● Answering open</span></div><h1>${esc(sk.name)}</h1>
      <div class="meta" style="margin-top:12px">${rFacts(sk).map((f) => `<span>${esc(f)}</span>`).join("")}<span class="${s.check.ok ? "ok" : "tbd"}">${s.check.ok ? "✓ Official Skill" : `TBD · needs ${esc(s.check.short)}`}</span></div></div>
      <div class="big"><div class="box"><div class="n">${s.answered}<span style="font-size:40px;opacity:.6"> / ${m.present}</span></div><div class="l">answered</div></div>
        <div class="box"><div class="n">${s.joining}</div><div class="l">countries joining</div></div>
        <div class="box"><div class="n">${s.competitors}</div><div class="l">competitors${rTeam(sk) ? ` · ${s.entries} team${s.entries === 1 ? "" : "s"}` : ""}${sk.max ? ` · max ${esc(sk.max)}` : ""}</div></div></div>
      ${rCap(sk, s.entries)}
      <div class="rgrid">${tiles}</div></div>`;
  }
  /* Projector summary: shown once every skill in the round has been called, until the members vote on it. */
  function viewProjectorSummary(m, a, head) {
    const res = rResults(a), T = rTotals(res), rule = res.rule || ruleNow();
    const checks = Object.fromEntries(res.queue.map((id) => [id, rCheckOf(res, id)]));
    const nOff = res.queue.filter((id) => checks[id].ok).length;
    const group = M.pgroup === "country" ? "country" : "skill";
    const joinOf = (id) => Object.entries(res.answers[id] || {}).filter(([, x]) => x.join);
    const competitors = (id) => { const sk = rSkill(id); return joinOf(id).reduce((t, [, x]) => t + (rTeam(sk) ? x.count * (Number(sk.teamSize) || 1) : x.count), 0); };
    const nLate = a.lateApplied || 0, state = a.confirmed ? `Entries created${nLate ? ` · updated with ${nLate} late change${nLate === 1 ? "" : "s"}` : ""}` : a.adoptionId ? "Put to the members for adoption" : a.status === "closed" ? "Calling finished" : "All skills called";
    let body;
    if (group === "skill") {
      const bySector = [];
      for (const id of res.queue) { const sec = rSkill(id).sector || "No sector"; let g = bySector.find((x) => x[0] === sec); if (!g) bySector.push(g = [sec, []]); g[1].push(id); }
      body = `<div class="psum">${bySector.map(([sec, ids]) => `<section><h3>${esc(sec)}</h3>${ids.map((id) => { const sk = rSkill(id), j = joinOf(id), c = checks[id];
        return `<div class="ps ${c.ok ? "ok" : "tbd"}"><div class="nm"><b>${esc(sk.name)}</b><small>${esc(sk.host)}${rTeam(sk) ? " · team" : ""}</small></div>
          <div class="fl">${j.map(([cc, x]) => (x.late ? `<span class="lt" title="Late change">${flagImg(cc, "sm")}</span>` : flagImg(cc, "sm"))).join("") || `<span class="none">No country joined</span>`}</div>
          <div class="num"><b>${competitors(id)}</b><small>competitor${competitors(id) === 1 ? "" : "s"} · ${j.length} ${j.length === 1 ? "country" : "countries"}</small></div>
          <span class="badge">${c.ok ? "Official" : "TBD"}</span></div>`; }).join("")}</section>`).join("")}</div>`;
    } else {
      const rows = COUNTRIES.map(([cc, n]) => { const ids = res.queue.filter((id) => ((res.answers[id] || {})[cc] || {}).join);
        const comp = ids.reduce((t, id) => { const sk = rSkill(id), x = res.answers[id][cc]; return t + (rTeam(sk) ? x.count * (Number(sk.teamSize) || 1) : x.count); }, 0);
        return [cc, n, ids, comp]; }).filter(([, , ids]) => ids.length);
      body = `<div class="pcty">${rows.map(([cc, n, ids, comp]) => `<div class="pc">${flagImg(cc, "pj")}<div class="pw"><b>${esc(n)}</b><span>${ids.length} skill${ids.length === 1 ? "" : "s"} · ${comp} competitor${comp === 1 ? "" : "s"}</span>
        <div class="chips">${ids.map((id) => { const sk = rSkill(id), x = res.answers[id][cc]; return `<i class="${checks[id].ok ? "" : "tbd"}${ltc(x)}">${esc(sk.name)}${rTeam(sk) ? "" : ` <em>${x.count}</em>`}</i>`; }).join("")}</div></div></div>`).join("") || `<div class="sub">No country joined a skill.</div>`}</div>`;
    }
    return `<div class="projector">${head}
      <div class="ptop"><div><div class="sub">Provisional registration round · ${state}</div><h1>Summary of provisional registration</h1></div><span class="spacer"></span>
        <div class="pchips">${[["skill", "By skill"], ["country", "By country"]].map(([k, l]) => `<button data-act="m-pgroup" data-id="${k}" aria-pressed="${group === k}">${l}</button>`).join("")}</div></div>
      <div class="big four"><div class="box yes"><div class="n">${nOff}</div><div class="l">Official Skills</div></div>
        <div class="box tbd"><div class="n">${res.queue.length - nOff}</div><div class="l">TBD</div></div>
        <div class="box"><div class="n">${T.countries}</div><div class="l">countries joining</div></div>
        <div class="box"><div class="n">${T.competitors}</div><div class="l">competitors${T.entries !== T.competitors ? ` · ${T.entries} entries` : ""}</div></div></div>
      <div class="prule">General rule: an Official Skill has ${esc(ruleText(rule))}. Skills below it are TBD.</div>
      ${body}</div>`;
  }
  function viewProjectorRoll(m, head) {
    return `<div class="projector">${head}<div><div class="sub">Roll call</div><h1>${m.attendanceOpen ? "Delegations, please confirm your attendance" : "Waiting for the next agenda item"}</h1></div>
      <div class="rgrid">${COUNTRIES.map(([c, n]) => { const at = m.attendance[c] || {};
        return `<div class="rg ${at.present ? "present" : "absent"}">${flagImg(c, "pj")}<div class="pw"><b>${esc(n)}</b>${at.delegate ? `<span class="rep">${esc(at.delegate)}</span>` : ""}${at.position ? `<span class="pos">${esc(at.position)}</span>` : ""}<span class="st">${at.present ? "✓ Present" : "Not checked in"}</span></div></div>`; }).join("")}</div></div>`;
  }
  function viewProjector() {
    const m = S.isCentral ? (liveMeeting() || mSelected()) : null;
    if (!m) return `<div class="empty">No meeting to show.</div>`;
    const votable = m.agenda.filter((a) => a.choiceSet !== "none");
    const a = m.agenda.find((x) => x.status === "open") || [...votable].reverse().find((x) => x.status === "closed");
    const head = `<div class="hd"><img src="${logoSrc()}" alt=""><div><div class="sub">WorldSkills ASEAN Special Edition 2027</div><div style="font-size:22px;font-weight:700">${esc(m.title)}</div></div>
      <span class="spacer"></span><div style="text-align:right"><div style="font-size:34px;font-weight:800">${m.present}/${m.total}</div><div class="sub" style="font-size:15px">present · quorum ${m.quorumMet ? "met" : "not met"}</div></div>
      <a class="exit" href="#meetings" style="margin-left:14px;text-decoration:none">Exit</a></div>`;
    const pj = m.settings.projector || "auto";
    if (pj === "summary") { const r = [...m.agenda].reverse().find(isRound); if (r) return viewProjectorSummary(m, r, head); }
    if (pj === "officials") { const o = m.agenda.find((x) => isOff(x) && x.status === "open") || [...m.agenda].reverse().find(isOff); if (o) return viewProjectorOfficials(m, o, head); }
    if (pj === "roll") return viewProjectorRoll(m, head);
    if (isRound(a)) return viewProjectorRound(m, a, head);
    if (isOff(a)) return viewProjectorOfficials(m, a, head);
    const lastClosed = [...m.agenda].filter((x) => x.status === "closed" && x.closedAt).sort((x, y) => y.closedAt - x.closedAt)[0];
    if (!m.agenda.some((x) => x.status === "open") && isRound(lastClosed) && rCalled(lastClosed) === (lastClosed.queue || []).length) return viewProjectorSummary(m, lastClosed, head);
    if (!a) return viewProjectorRoll(m, head);
    const closed = a.status === "closed";
    const grid = COUNTRIES.map(([c, n]) => { const v = a.votes[c], at = m.attendance[c] || {};
      return `<div class="vg ${!at.present && !v ? "absent" : v ? (closed ? v.choice : "done") : ""}" title="${esc(n)}">${flagImg(c, "sm")}<span class="pw"><b>${c}</b>${at.delegate ? `<small>${esc(at.delegate)}</small>` : ""}</span><span class="ic">${v ? (closed ? M_ICON[v.choice] : "✓") : at.present ? "…" : "—"}</span></div>`; }).join("");
    const boxes = closed ? `<div class="big">${M_ORDER.map((k) => `<div class="box ${k}"><div class="n">${a.tally[k]}</div><div class="l">${esc(a.options[k])}</div></div>`).join("")}</div>${a.decision ? `<div style="font-size:30px;font-weight:800">Decision: ${M_DECISION[a.decision]}</div>` : ""}`
      : `<div class="big"><div class="box" style="grid-column:span 3"><div class="n">${a.voted}<span style="font-size:40px;opacity:.6"> / ${m.present}</span></div><div class="l">votes received. Results are shown when voting closes.</div></div></div>`;
    return `<div class="projector">${head}<div><div class="sub">Agenda item ${a.no} · ${closed ? "Voting closed" : `<span style="color:#4ade80">● Voting open</span>`}</div><h1>${esc(a.title)}</h1></div>${boxes}<div class="vgrid">${grid}</div></div>`;
  }
  function mItemForm(m, a) {
    const cs = a ? a.choiceSet : "approve", locked = a && a.voted;
    if (isOff(a)) return formSheet("Edit agenda item", m.title, `<form class="f" data-form="m-item" data-id="${esc(m.id)}" data-item="${esc(a.id)}">
      <label class="fl">Title<input type="text" name="title" required maxlength="200" value="${esc(a.title)}"></label>
      <label class="fl">Description <small>optional</small><textarea name="description" maxlength="2000">${esc(a.description)}</textarea></label>
      <p class="err" id="form-err" hidden></p><div class="factions"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary" type="submit">Save</button></div></form>`);
    if (isRound(a)) return formSheet("Edit registration round", m.title, `<form class="f" data-form="m-item" data-id="${esc(m.id)}" data-item="${esc(a.id)}">
      <label class="fl">Title<input type="text" name="title" required maxlength="200" value="${esc(a.title)}"></label>
      <label class="fl">Description <small>optional</small><textarea name="description" maxlength="2000">${esc(a.description)}</textarea></label>
      <p class="muted" style="margin:0;font-size:14px">Skills are listed by sector, then A to Z. Assign sectors in the Central tab, then use <b>Rebuild the list of skills</b> in the console before anyone answers.</p>
      <p class="err" id="form-err" hidden></p><div class="factions"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary" type="submit">Save</button></div></form>`);
    formSheet(a ? "Edit agenda item" : "Add agenda item", m.title, `<form class="f" data-form="m-item" data-id="${esc(m.id)}" data-item="${a ? esc(a.id) : ""}">
      <label class="fl">Title<input type="text" name="title" required maxlength="200" value="${esc(a ? a.title : "")}"></label>
      <label class="fl">Description / proposed resolution<textarea name="description" maxlength="2000">${esc(a ? a.description : "")}</textarea></label>
      <label class="fl">Choices<select name="choiceSet" data-change="m-cs" ${locked ? "disabled" : ""}>${Object.entries(M_SETS).map(([k, v]) => `<option value="${k}" ${cs === k ? "selected" : ""}>${esc(v.label)}</option>`).join("")}</select></label>
      <div id="m-labels" ${cs === "none" ? "hidden" : ""}><label class="fl">Button labels <small>optional: leave blank for the defaults</small></label>
        <div class="frow" style="margin-top:6px">${M_ORDER.map((k) => `<input type="text" name="label_${k}" maxlength="40" value="${esc((a && a.labels && a.labels[k]) || "")}" placeholder="${esc(M_SETS[cs === "none" ? "approve" : cs].options[k])}" ${locked ? "disabled" : ""}>`).join("")}</div></div>
      <label class="fl">Remarks from countries<select name="remarksRule">${Object.entries(M_REMARKS).map(([k, l]) => `<option value="${k}" ${(a ? a.remarksRule || "optional" : "optional") === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      <p class="err" id="form-err" hidden></p>
      <div class="factions"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary" type="submit">Save</button></div></form>`);
  }
  /* ---------- copy the agenda of another meeting ---------- */
  const KIND_LABEL = { registration: "Registration round", officials: "Skill officials" };
  const mCopyable = (x) => (x.agenda || []).filter((a) => !a.adoptionOf);
  const nextTitle = (t) => { const r = /^(\d+)(st|nd|rd|th)\b/i.exec(t || ""); if (!r) return ""; const n = Number(r[1]) + 1, sfx = n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"; return `${n}${sfx}${t.slice(r[0].length)}`; };
  function mCopyItems(srcId) {
    const src = S.meetings.find((x) => x.id === srcId);
    if (!src) return "";
    const list = mCopyable(src), skipped = (src.agenda || []).length - list.length;
    if (!list.length) return `<p class="muted" style="margin:0">“${esc(src.title)}” has no agenda items to copy.</p>`;
    return `<div class="copy-list" role="group" aria-label="Agenda items to copy">
      <div class="filters" style="justify-content:space-between"><b style="font-size:13px">${list.length} item${list.length === 1 ? "" : "s"} to copy</b><span><button type="button" class="btn small" data-act="m-copy-all" data-on="1">All</button> <button type="button" class="btn small" data-act="m-copy-all" data-on="0">None</button></span></div>
      ${list.map((a, i) => `<label class="chk"><input type="checkbox" name="items" value="${esc(a.id)}" checked> <span><b>${i + 1}.</b> ${esc(a.title)}${KIND_LABEL[a.kind] ? ` <span class="pill info">${KIND_LABEL[a.kind]}</span>` : a.choiceSet === "none" ? ` <span class="pill">No vote</span>` : ""}</span></label>`).join("")}
      <p class="muted" style="margin:0;font-size:13px">Copies start fresh: pending, no votes, no decision. A registration round or skill officials item gets a new list of skills from today's settings.${skipped ? ` ${skipped} adoption item${skipped === 1 ? " is" : "s are"} left out; ${skipped === 1 ? "it is" : "they are"} added again from the round or officials item.` : ""}</p></div>`;
  }
  function mCopyFrom(exclude, selected) {
    const others = S.meetings.filter((x) => x.id !== exclude);
    return `<label class="fl">Agenda<select name="copyFrom" data-change="m-copy-from"><option value="">Start with an empty agenda</option>${others.map((x) => `<option value="${esc(x.id)}" ${x.id === selected ? "selected" : ""}>Copy from ${esc(x.title)}${x.date ? ` (${esc(x.date)})` : ""} · ${mCopyable(x).length} item${mCopyable(x).length === 1 ? "" : "s"}</option>`).join("")}</select></label>
      <div id="copy-items">${selected ? mCopyItems(selected) : ""}</div>`;
  }
  function mMeetingForm(m, fromId) {
    const src = !m && (fromId ? S.meetings.find((x) => x.id === fromId) : S.meetings[0]);
    formSheet(m ? "Edit meeting" : "New meeting", m ? m.title : "Organizing Committee", `<form class="f" data-form="m-meeting" data-id="${m ? esc(m.id) : ""}">
      <label class="fl">Title<input type="text" name="title" required maxlength="160" value="${esc(m ? m.title : (src && nextTitle(src.title)) || "")}" placeholder="e.g. 3rd Organizing Committee Meeting"></label>
      <div class="frow"><label class="fl">Date<input type="text" name="date" maxlength="80" value="${esc(m ? m.date : "")}" placeholder="e.g. 15 January 2027"></label>
        <label class="fl">Venue<input type="text" name="venue" maxlength="120" value="${esc(m ? m.venue : (src && src.venue) || "")}" placeholder="City or online"></label></div>
      ${!m && S.meetings.length ? `${mCopyFrom(null, src ? src.id : "")}
        <label class="chk"><input type="checkbox" name="copySettings" checked> Also copy the country screen and projector settings</label>` : ""}
      <p class="err" id="form-err" hidden></p>
      <div class="factions"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary" type="submit">${m ? "Save" : "Create meeting"}</button></div></form>`);
  }
  function mCopyForm(m) {
    const others = S.meetings.filter((x) => x.id !== m.id), first = others.find((x) => mCopyable(x).length);
    formSheet("Copy agenda items", `Into ${m.title}`, `<form class="f" data-form="m-copy" data-id="${esc(m.id)}">
      <p class="muted" style="margin:0">${m.agenda.length ? `The items are added after the ${m.agenda.length} item${m.agenda.length === 1 ? "" : "s"} already on the agenda.` : "The items become the agenda of this meeting."} You can reorder, edit or delete them afterwards.</p>
      ${mCopyFrom(m.id, first ? first.id : "").replace('<option value="">Start with an empty agenda</option>', '<option value="">Choose a meeting…</option>').replace('<label class="fl">Agenda', '<label class="fl">From')}
      <p class="err" id="form-err" hidden></p>
      <div class="factions"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary" type="submit">Copy items</button></div></form>`);
  }
  function mAlert() {
    if (!S.me || S.isCentral) return;
    const m = liveMeeting(), a = m && m.agenda.find((x) => x.id === m.focus.openId);
    const present = !!(m && ((m.attendance || {})[m.me] || {}).present), round = isRound(a) && a.current;
    const needs = round ? present && !(a.rounds[a.current] || {}).mine : !!(a && a.choiceSet !== "none" && present && !a.myVote);
    document.title = needs ? (round ? `● Answer now: ${rSkill(a.current).name}` : `● Vote now: item ${a.no}`) : "ASEAN 2027 Skills Registry";
    const id = a ? (round ? `${a.id}:${a.current}` : a.id) : null;
    if (M.lastOpen !== undefined && id && id !== M.lastOpen && needs) {
      try { navigator.vibrate && navigator.vibrate([120, 60, 120]); } catch (e) {}
      try { const ctx = new (window.AudioContext || window.webkitAudioContext)();
        [660, 880].forEach((f, i) => { const o = ctx.createOscillator(), g = ctx.createGain(), t0 = ctx.currentTime + i * 0.18; o.frequency.value = f; g.gain.setValueAtTime(0.08, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16); o.connect(g).connect(ctx.destination); o.start(t0); o.stop(t0 + 0.17); }); } catch (e) {}
      if (S.view === "meetings") window.scrollTo(0, 0); else toast(round ? `Registration is open for ${rSkill(a.current).name}. Open the Meetings tab.` : `Voting is open on item ${a.no}. Open the Meetings tab.`);
    }
    if (M.lastOpen !== undefined && id !== M.lastOpen) {
      announce(!id ? "No item is open. The screen is on standby." : round ? `Registration is open for ${rSkill(a.current).name}.${needs ? " Answer now." : ""}` : `Item ${a.no} is open: ${a.title}.${needs ? " Vote now." : ""}`);
      if (S.view === "meetings") M.focusCard = true;
    }
    M.lastOpen = id;
  }
  // keyboard shortcuts for the Chair, so eyes can stay on the room
  const CHAIR_KEYS = [["N", "Next step (the blue button in the Now bar)"], ["O", "Open voting on the next item, or close the open vote"], ["1 – 6", "Attendance, Agenda, Registration round, Skill officials, Country screen, Results"], ["P", "Open the projector view in a new window"], ["?", "Show these shortcuts"]];
  function chairHelp() { ask({ title: "Keyboard shortcuts", html: `<dl class="keys">${CHAIR_KEYS.map(([k, l]) => `<dt><kbd>${k}</kbd></dt><dd>${esc(l)}</dd>`).join("")}</dl><p class="muted" style="margin:0">Shortcuts work in the Chair's console when you are not typing in a field.</p>`, ok: "Close", cancel: false }); }
  function chairKeys(ev) {
    if (!S.isCentral || S.view !== "meetings" || ev.ctrlKey || ev.metaKey || ev.altKey || !$("#modal").hidden || !$("#dialog").hidden) return;
    if (ev.target.matches && ev.target.matches("input, select, textarea, [contenteditable]")) return;
    const m = mSelected(); if (!m) return;
    const k = ev.key.toLowerCase(), tabs = ["attendance", "agenda", "round", "officials", "country", "results"];
    const fire = (attrs) => { const b = document.createElement("button"); Object.assign(b.dataset, attrs); ev.preventDefault(); meetingAct(b, attrs.act, attrs.id); };
    if (k === "n") { const b = $(".nowbar .next"); if (b) { ev.preventDefault(); b.click(); } }
    else if (k === "o") {
      const open = m.agenda.find((a) => a.status === "open" && !isRound(a) && !isOff(a)), pend = m.agenda.find((a) => a.status === "pending" && !isRound(a) && !isOff(a));
      if (open) fire({ act: "m-item-status", id: open.id, status: "closed" }); else if (pend && m.status === "live") fire({ act: "m-item-status", id: pend.id, status: "open" }); else toast("No vote to open or close.");
    }
    else if (/^[1-6]$/.test(k)) { ev.preventDefault(); M.tab = tabs[Number(k) - 1]; render(true); if (M.tab === "country") mLoadPreview(); }
    else if (k === "p") { ev.preventDefault(); window.open(`${location.pathname}#projector`, "_blank"); }
    else if (ev.key === "?") { ev.preventDefault(); chairHelp(); }
  }
  async function meetingAct(t, a, id) {
    if (a === "m-copy-all") { const on = t.dataset.on === "1"; t.closest("form").querySelectorAll('input[name="items"]').forEach((c) => { c.checked = on; }); return; }
    const m = S.isCentral ? mSelected() : liveMeeting();
    const mid = m ? encodeURIComponent(m.id) : "";
    const iurl = (x) => `/api/meetings/${mid}/agenda/${encodeURIComponent(x)}`;
    if (t.dataset.round) M.roundId = t.dataset.round;
    if (t.dataset.off) M.offId = t.dataset.off;
    if (t.dataset.goto) M.tab = t.dataset.goto;
    if (a === "m-late-new") { mLateForm(m, true); return; }
    if (a === "m-late-ask") { mLateForm(m, false); return; }
    if (a === "m-late-cancel") { const L = m.late; if (await api("POST", `/api/meetings/${mid}/agenda/${encodeURIComponent(L.item)}/late`, { action: "cancel", id }, "Request withdrawn")) render(true); return; }
    if (a === "m-late-act") { const it = rItem(m), x = (it.late || []).find((y) => y.id === id), sk = x && rSkill(x.skillId), act = t.dataset.action;
      if (act === "decline" && !(await ask({ title: `Decline the change for ${countryName(x.country)}?`, body: `${countryName(x.country)} keeps ${rAns(sk, x.before) || "no entry"} in ${sk.name}. The country sees that the request was declined; you can reopen it later.`, ok: "Decline", danger: true }))) return;
      if (act === "agree" && !(await ask({ title: `Agree and apply the change for ${countryName(x.country)}?`, body: `${sk.name}: ${rAns(sk, x.before) || "no answer"} → ${rAns(sk, x)}. ${x.join ? "Provisional entries are created to match" : "The country's entries in the skill are withdrawn"}, and the skill is classified again (Official or TBD) under the rule adopted with the round. There is no members' vote.`, ok: "Agree and apply" }))) return;
      const r = await api("POST", `${iurl(it.id)}/late`, { action: act, id }, act === "agree" ? "" : { decline: "Declined", reopen: "Reopened" }[act]);
      if (r && r.applied) toast(lateAppliedText(r.applied, sk));
      return; }
    if (a === "m-rollcall") { await api("PUT", `/api/meetings/${mid}`, { attendanceOpen: true }, "Roll call opened"); return; }
    if (a === "m-full") { M.full = true; render(true); return; }
    if (a === "m-keys") { chairHelp(); return; }
    if (a === "m-toggle") { M.open.has(id) ? M.open.delete(id) : M.open.add(id); render(true); }
    else if (a === "m-choose") { const d = M.drafts[id]; if (d) { d.choice = t.dataset.choice; render(true); } }
    else if (a === "m-edit-vote") { M.editing[id] = true; delete M.drafts[id]; render(true); }
    else if (a === "m-cancel-edit") { M.editing[id] = false; delete M.drafts[id]; render(true); }
    else if (a === "m-select") { M.id = id; M.preview = null; render(true); if (M.tab === "country") mLoadPreview(); }
    else if (a === "m-tab") { M.tab = id; render(true); if (id === "country") mLoadPreview();
      if (t.dataset.scroll) { const sel = document.querySelector(`select[data-change="m-decision"][data-id="${CSS.escape(t.dataset.scroll)}"]`); if (sel) { sel.scrollIntoView({ block: "center" }); sel.focus({ preventScroll: true }); } } }
    else if (a === "m-round-new") { const r = await api("POST", `/api/meetings/${mid}/agenda`, { kind: "registration" }, "Registration round added"); if (r) { M.roundId = r.id; M.tab = "round"; render(true); } }
    else if (a === "m-rgroup") { M.rgroup = id; render(true); }
    else if (a === "m-off-new") { const r = await api("POST", `/api/meetings/${mid}/agenda`, { kind: "officials" }, "Skill officials added to the agenda"); if (r) { M.offId = r.id; M.tab = "officials"; render(true); } }
    else if (a === "m-off-pick") { M.offId = id; M.tab = "officials"; render(true); }
    else if (a === "m-off-draw") { const it = oItem(m); M.offId = it.id; let reason = "";
      if (it.draws.length) { reason = await ask({ title: "Draw the Jury Chairpersons again?", body: `The new draw replaces the current chairs. The reason is kept in the record, with all ${it.draws.length} earlier draw${it.draws.length === 1 ? "" : "s"}.`, input: { label: "Why draw again?", placeholder: "e.g. A Technical Delegate was registered after the first draw", required: "Give the reason; it is kept in the record." }, ok: "Draw again" }); if (!reason) return; }
      await api("POST", `${iurl(it.id)}/officials`, { action: "draw", reason }, "Jury Chairpersons drawn"); }
    else if (a === "m-off-verify") { const it = oItem(m); M.offId = it.id; const r = await api("POST", `${iurl(it.id)}/officials`, { action: "verify" }); if (r) toast(r.match ? "Checked: running the draw again from its code gives the same result." : "The current chairs differ from the draw: some were changed in the meeting."); }
    else if (a === "m-off-act") { const it = oItem(m); M.offId = it.id;
      if (id === "record" && !(await ask({ title: "Record the appointments?", body: `The members adopted the list. The Jury Chairperson, Chief Expert and Deputy of ${it.queue.length} skill${it.queue.length === 1 ? "" : "s"} are saved on each skill and can no longer change here.`, ok: `Record ${it.queue.length} skill${it.queue.length === 1 ? "" : "s"}` }))) return;
      await api("POST", `${iurl(it.id)}/officials`, { action: id }, { "confirm-jc": "Jury Chairpersons confirmed", "reopen-jc": "Reopened", refresh: "List of skills rebuilt", record: "Appointments recorded", adopt: "Put to the members for adoption" }[id] || ""); }
    else if (a === "m-off-call") { const it = oItem(m); M.offId = it.id; await api("POST", `${iurl(it.id)}/officials`, { action: "call", skillId: id }); }
    else if (a === "m-off-ce") { const it = oItem(m), p = it.posts[id], k = t.dataset.k, c = t.dataset.c, other = k === "ce" ? "dce" : "ce"; M.offId = it.id;
      const body = { action: "set-ce", skillId: id, [k]: p[k] === c ? "" : c }; if (p[other] === c && p[k] !== c) body[other] = "";
      await api("POST", `${iurl(it.id)}/officials`, body); }
    else if (a === "m-off-agree") { const it = oItem(m); M.offId = it.id; await api("POST", `${iurl(it.id)}/officials`, { action: "agree", skillId: id }, "Agreed"); }
    else if (a === "m-off-unagree") { const it = oItem(m); M.offId = it.id; await api("POST", `${iurl(it.id)}/officials`, { action: "unagree", skillId: id }); }
    else if (a === "m-pgroup") { M.pgroup = id; render(true); }
    else if (a === "m-round-adopt") { const it = rItem(m); const r = await api("POST", `${iurl(it.id)}/adoption`, {}, "Put to the members for adoption"); if (r) render(true); }
    else if (a === "m-round-pick") { M.roundId = id; M.tab = "round"; render(true); }
    else if (a === "m-round-open") { const it = rItem(m); await api("POST", `${iurl(it.id)}/round`, { action: "open", skillId: id }); }
    else if (a === "m-round-act") { const it = rItem(m);
      if (id === "next" || id === "close") { const s = rSum(it, it.current || ""), k = m.present - s.answered; if (it.current && k > 0 && !(await ask({ title: `Close ${rSkill(it.current).name}?`, body: `${k} present countr${k === 1 ? "y has" : "ies have"} not answered yet. ${k === 1 ? "It" : "They"} can no longer answer for this skill once it is closed, unless you reopen it.`, ok: `Close: ${k} not answered`, danger: true }))) return; }
      await api("POST", `${iurl(it.id)}/round`, { action: id }, id === "refresh" ? "List of skills rebuilt" : ""); }
    else if (a === "m-round-confirm") { const it = rItem(m), n = it.queue.reduce((t, x) => t + rSum(it, x).entries, 0);
      if (!(await ask({ title: "Create the Provisional entries?", body: `The members adopted the results. ${n} Provisional entr${n === 1 ? "y is" : "ies are"} created now, and each skill is set to Official or TBD under the general rule.`, ok: `Create ${n} entr${n === 1 ? "y" : "ies"}` }))) return;
      const r = await api("POST", `${iurl(it.id)}/confirm`, {}, ""); if (r) toast(`${r.created} entr${r.created === 1 ? "y" : "ies"} created${r.upgraded ? `, ${r.upgraded} moved to Provisional` : ""} · skill status updated`); }
    else if (a === "m-round-record") mRoundRecordForm(m, id);
    else if (a === "m-round-join") { const d = M.rdrafts[id]; if (d) { d.join = t.dataset.v === "1"; render(true); } }
    else if (a === "m-round-count") { const d = M.rdrafts[id]; if (d) { d.count = Number(t.dataset.v); render(true); } }
    else if (a === "m-round-edit") { M.editing["r:" + id] = true; delete M.rdrafts[id]; render(true); }
    else if (a === "m-round-cancel") { M.editing["r:" + id] = false; delete M.rdrafts[id]; render(true); }
    else if (a === "m-new") mMeetingForm(null, id);
    else if (a === "m-copy") mCopyForm(m);
    else if (a === "m-edit") mMeetingForm(m);
    else if (a === "m-item-reset") {
      const it = m.agenda.find((x) => x.id === id); if (!it) return;
      const round = isRound(it), r = it.reset || {}, csv = `/api/export/meeting-${mid}.csv`, must = !!(r.records || r.effects || r.registry);
      const html = round
        ? `<p>The round goes back to the start, with a new list of skills from today's settings. The rest of the meeting (attendance, other items, votes and decisions) is kept.</p>
          <ul style="margin:0 0 8px 18px;padding:0"><li>every country's answers and the late changes are cleared</li><li>the adoption item is removed, with its votes</li><li>the Provisional entries the round created are deleted (with any names or files added to them since), entries it withdrew or moved are put back, and skill statuses (Official, TBD) go back to what they were before</li></ul>`
        : `<p>The skill officials go back to the start, with a new list of Official Skills. The rest of the meeting is kept.</p>
          <ul style="margin:0 0 8px 18px;padding:0"><li>the Jury Chairperson draws, the Chief Expert and Deputy choices are cleared</li><li>the adoption item is removed, with its votes</li><li>the Jury Chairperson, Chief Expert and Deputy recorded on the skills are removed</li></ul>`;
      const ok = await ask({ title: `Reset “${it.title}”?`, danger: true, ok: round ? "Reset round" : "Reset skill officials",
        html: `${html}${r.records ? `<p><b>Cleared:</b> ${esc(r.records)}.</p>` : ""}${r.effects ? `<p><b>Taken back from the registry:</b> ${esc(r.effects)}.</p>` : ""}
          <p>This cannot be undone. The change log keeps a note.</p><p><a href="${csv}" download>${icon("download")} Download the minutes (CSV) first</a></p>`,
        ...(r.registry ? { check: cleanCheck(r.registry) } : {}),
        ...(must ? { input: { label: `Type the item title to confirm: ${it.title}`, required: "Type the item title.", match: it.title.trim(), mismatch: "The title does not match." } } : {}) });
      if (!ok) return;
      const res = await api("POST", `${iurl(it.id)}/reset`, must ? { confirm: ok, clean: ask.checked } : {}, "");
      if (res) { toast(`${round ? "Round" : "Skill officials"} reset${res.undone ? `; taken back: ${res.undone}` : ""}${res.cleaned ? "; all skills Proposed, no entries left" : ""}`); render(true); }
    }
    else if (a === "m-reset") {
      if (m.status === "live") { if (await ask({ title: `“${m.title}” is in session`, body: "Close the meeting before resetting it. Closing ends any open vote and the roll call.", ok: "Close meeting" })) await api("PUT", `/api/meetings/${mid}`, { status: "closed" }, "Meeting closed"); return; }
      const rec = m.records || {}, csv = `/api/export/meeting-${mid}.csv`, nAd = m.agenda.filter((x) => x.adoptionOf).length;
      const html = `<p>The meeting keeps its title, date, venue, settings and its ${m.agenda.length - nAd} agenda item${m.agenda.length - nAd === 1 ? "" : "s"}, and goes back to <b>upcoming</b> with nothing recorded:</p>
        <ul style="margin:0 0 8px 18px;padding:0"><li>attendance and the roll call</li><li>votes, remarks and decisions</li><li>registration round answers and late changes (the list of skills is rebuilt)</li><li>skill officials draws and choices</li>${nAd ? `<li>the ${nAd} adoption item${nAd === 1 ? "" : "s"} (added again from the round or officials item)</li>` : ""}</ul>
        <p>Whatever the meeting wrote to the registry is <b>taken back</b>: the Provisional entries it created are deleted (with any names or files added to them since), entries it withdrew or moved are put back as they were, skill statuses (Official, TBD) go back to what they were before the meeting, and the Jury Chairperson, Chief Expert and Deputy it recorded are removed from the skills. Only the agenda remains. The change log keeps a note of the reset. This cannot be undone.</p>
        ${rec.effects ? `<p><b>Taken back from the registry:</b> ${esc(rec.effects)}.</p>` : ""}
        ${rec.any || rec.effects ? `${rec.any ? `<p><b>This meeting has a record:</b> ${esc(rec.text)}.</p>` : ""}<p><a href="${csv}" download>${icon("download")} Download the minutes (CSV) first</a></p>` : ""}`;
      const must = rec.any || !!rec.effects || !!rec.registry;
      const ok = await ask({ title: `Reset “${m.title}”?`, html, ok: "Reset meeting", danger: true, ...(rec.registry ? { check: cleanCheck(rec.registry) } : {}),
        ...(must ? { input: { label: `Type the meeting title to confirm: ${m.title}`, required: "Type the meeting title.", match: m.title.trim(), mismatch: "The title does not match." } } : {}) });
      if (!ok) return;
      const r = await api("POST", `/api/meetings/${mid}/reset`, must ? { confirm: ok, clean: ask.checked } : {}, "");
      if (r) { toast(`Meeting reset: ${r.kept} agenda item${r.kept === 1 ? "" : "s"} kept, nothing recorded${r.undone ? `; taken back: ${r.undone}` : ""}${r.cleaned ? "; all skills Proposed, no entries left" : ""}`); M.tab = "agenda"; render(true); }
    }
    else if (a === "m-delete") {
      if (m.status === "live") { if (await ask({ title: `“${m.title}” is in session`, body: "Close the meeting before deleting it. Closing ends any open vote and the roll call.", ok: "Close meeting", danger: false })) await api("PUT", `/api/meetings/${mid}`, { status: "closed" }, "Meeting closed"); return; }
      const rec = m.records || {}, csv = `/api/export/meeting-${mid}.csv`;
      const html = `<p>The meeting, its agenda${rec.any ? `, attendance, votes and decisions` : " and attendance"} are removed. This cannot be undone.</p>
        ${rec.any ? `<p><b>This meeting has a record:</b> ${esc(rec.text)}.</p>
        <p>Entries, skill statuses and officials it already created stay in the registry; only the meeting's own record goes. The deletion is noted in the change log.</p>
        <p><a href="${csv}" download>${icon("download")} Download the minutes (CSV) first</a></p>` : ""}`;
      const ok = await ask({ title: `Delete “${m.title}”?`, html, ok: "Delete meeting", danger: true,
        ...(rec.any ? { input: { label: `Type the meeting title to confirm: ${m.title}`, required: "Type the meeting title.", match: m.title.trim(), mismatch: "The title does not match." } } : {}) });
      if (!ok) return;
      if (await api("DELETE", `/api/meetings/${mid}`, rec.any ? { confirm: ok } : undefined, "Meeting deleted")) { M.id = null; render(true); }
    }
    else if (a === "m-status") {
      const s = t.dataset.status, msg = s === "live" ? "Meeting started" : "Meeting closed";
      if (s === "closed" && !(await ask({ title: `Close “${m.title}”?`, body: `Any open item is closed and the roll call ends. Countries see the meeting as closed. You can reopen it later from the ⋯ menu.`, ok: "Close meeting" }))) return;
      await api("PUT", `/api/meetings/${mid}`, { status: s }, msg);
    }
    else if (a === "m-mark") { const on = t.dataset.present === "1";
      if (await api("POST", `/api/meetings/${mid}/attendance/${id}`, { present: on }) && !on) toast(`${countryName(id)} marked absent`, { undo: () => api("POST", `/api/meetings/${mid}/attendance/${id}`, { present: true }, `${countryName(id)} marked present`) }); }
    else if (a === "m-delegate") { const at = m.attendance[id] || {};
      formSheet(`${countryName(id)}: representative and flag`, `${m.title} · shown on the projector`, `<form class="f" data-form="m-delegate" data-id="${esc(m.id)}" data-item="${id}">
        <label class="fl">Name of representative<input type="text" name="delegate" maxlength="100" value="${esc(at.delegate || "")}"></label>
        <label class="fl">Position <small>optional, e.g. Official Delegate</small><input type="text" name="position" maxlength="80" value="${esc(at.position || "")}"></label>
        <div class="fl">Flag <small>used for every meeting</small>
          <div class="flagrow">${flagOf(id) ? `<img class="flag xl" src="${flagSrc(id)}" alt="Current flag"><button type="button" class="btn small danger" data-act="m-flag-del" data-id="${id}">Remove flag</button>` : `<span class="cc lg">${esc(id)}</span><span class="muted" style="font-size:13px">No flag yet. The country code is shown instead.</span>`}</div>
          <input type="file" name="flag" accept=".svg,.png,.jpg,.jpeg,.webp,image/svg+xml,image/png,image/jpeg,image/webp" aria-label="Upload flag"><small class="muted" style="display:block;margin-top:4px">SVG, PNG, JPG or WEBP, up to 1 MB. A 3:2 image without a border looks best.</small></div>
        <p class="err" id="form-err" hidden></p><div class="factions"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary" type="submit">Save</button></div></form>`); }
    else if (a === "m-flag-del") { if (!(await ask({ title: `Remove the flag of ${countryName(id)}?`, body: "The country code is shown instead, in every meeting.", ok: "Remove flag", danger: true }))) return; if (await api("DELETE", `/api/flags/${id}`, undefined, "Flag removed")) { closeModal(); render(true); } }
    else if (a === "m-reset-att") { if (!(await ask({ title: "Mark every country absent?", body: `${m.present} countr${m.present === 1 ? "y is" : "ies are"} marked present now. They need to check in again, or you mark them present.`, ok: "Mark all absent", danger: true }))) return; await api("POST", `/api/meetings/${mid}/attendance-reset`, {}, "Attendance reset"); }
    else if (a === "m-item-new") mItemForm(m, null);
    else if (a === "m-item-edit") mItemForm(m, m.agenda.find((x) => x.id === id));
    else if (a === "m-item-delete") { const it = m.agenda.find((x) => x.id === id); if (!(await ask({ title: `Delete item ${it ? it.no : ""}?`, body: `“${it ? it.title : "This item"}” is removed from the agenda. This cannot be undone.`, ok: "Delete item", danger: true }))) return; await api("DELETE", iurl(id), undefined, "Item deleted"); }
    else if (a === "m-move") await api("POST", `${iurl(id)}/move`, { dir: t.dataset.dir });
    else if (a === "m-item-status") {
      const it = m.agenda.find((x) => x.id === id), s = t.dataset.status;
      const k = m.present - it.voted;
      if (s === "closed" && it.choiceSet !== "none" && k > 0 && !(await ask({ title: `Close voting on item ${it.no}?`, body: `${k} present countr${k === 1 ? "y has" : "ies have"} not voted. ${k === 1 ? "It" : "They"} can no longer vote once voting is closed.`, ok: `Close voting: ${k} not voted`, danger: true }))) return;
      await api("POST", `${iurl(id)}/status`, { status: s });
    }
    else if (a === "m-notice-preset") await api("PUT", `/api/meetings/${mid}`, { notice: t.dataset.text }, t.dataset.text ? "Notice sent" : "Notice cleared");
    else if (a === "m-print") window.print();
  }
  async function meetingSubmit(form, kind, fd) {
    const v = (k) => String(fd.get(k) || "").trim();
    const mid = encodeURIComponent(form.dataset.id || ""), item = form.dataset.item;
    if (kind === "m-checkin") return api("POST", `/api/meetings/${mid}/checkin`, { delegate: v("delegate"), position: v("position") }, "Attendance confirmed");
    if (kind === "m-vote") {
      const d = M.drafts[item]; if (!d || !d.choice) return;
      const m = liveMeeting(), it = m && m.agenda.find((x) => x.id === item);
      if (m && !m.settings.allowChange && !(await ask({ title: `Submit “${it.options[d.choice]}”?`, body: "Changes are not allowed in this meeting: you cannot change your vote afterwards.", ok: `Submit: ${it.options[d.choice]}` }))) return;
      const ok = await api("POST", `/api/meetings/${mid}/agenda/${encodeURIComponent(item)}/vote`, { choice: d.choice, remarks: d.remarks }, "Vote recorded");
      if (ok) { M.editing[item] = false; delete M.drafts[item]; render(true); }
      return;
    }
    if (kind === "m-round-answer") {
      const m = liveMeeting(), it = m && m.agenda.find((x) => x.id === item), cur = it && it.current, d = cur && M.rdrafts[cur]; if (!d || d.join === null) return;
      const team = rTeam(rSkill(cur)), body = { skillId: cur, join: d.join, ...(d.join && !team ? { count: d.count } : {}) };
      if (!m.settings.allowChange && !(await ask({ title: "Submit this answer?", body: "Changes are not allowed in this meeting: you cannot change your answer afterwards.", ok: "Submit answer" }))) return;
      if (await api("POST", `/api/meetings/${mid}/agenda/${encodeURIComponent(item)}/answer`, body, "Answer recorded")) { M.editing["r:" + cur] = false; delete M.rdrafts[cur]; render(true); }
      return;
    }
    if (kind === "m-round-record") {
      const m = S.meetings.find((x) => x.id === form.dataset.id), it = m && rItem(m), ans = v("ans"); if (!it || !ans) return formErr("Choose an answer.");
      const body = { country: item, skillId: it.current, join: ans !== "no", ...(ans !== "no" && !rTeam(rSkill(it.current)) ? { count: Number(ans) } : {}) };
      if (await api("POST", `/api/meetings/${mid}/agenda/${encodeURIComponent(it.id)}/answer`, body, "Answer recorded")) closeModal();
      return;
    }
    if (kind === "m-late") {
      const ans = v("answer"), sel = form.querySelector('select[name="skillId"]'), team = sel && sel.selectedOptions[0] && sel.selectedOptions[0].dataset.team === "1";
      if (form.querySelector('select[name="country"]') && !v("country")) return fieldErr(form, "country", "Choose the country.");
      if (!v("skillId")) return fieldErr(form, "skillId", "Choose a skill.");
      if (!ans) return fieldErr(form, "answer", "Choose an answer.");
      if (team && ans === "2") return fieldErr(form, "answer", "A team skill takes 1 team per country.");
      const body = { action: "request", skillId: v("skillId"), join: ans !== "0", count: Number(ans), reason: v("reason"), ...(v("country") ? { country: v("country") } : {}) };
      const r = await api("POST", `/api/meetings/${mid}/agenda/${encodeURIComponent(item)}/late`, body, S.isCentral ? "" : "Request sent to the Chair");
      if (r) { closeModal(); if (r.applied) toast(lateAppliedText(r.applied, rSkill(body.skillId))); render(true); }
      return;
    }
    if (kind === "m-notice") return api("PUT", `/api/meetings/${mid}`, { notice: v("notice") }, v("notice") ? "Notice sent" : "Notice cleared");
    if (kind === "m-copy") {
      if (!v("copyFrom")) return fieldErr(form, "copyFrom", "Choose the meeting to copy from.");
      const items = fd.getAll("items"); if (!items.length) return fieldErr(form, "copyFrom", "Choose at least one agenda item.");
      const r = await api("POST", `/api/meetings/${mid}/agenda/copy`, { from: v("copyFrom"), items }, "");
      if (r) { toast(`${r.copied} agenda item${r.copied === 1 ? "" : "s"} copied`); closeModal(); M.tab = "agenda"; render(true); }
      return;
    }
    if (kind === "m-meeting") {
      const body = { title: v("title"), date: v("date"), venue: v("venue") };
      if (!form.dataset.id && v("copyFrom")) {
        body.copyFrom = v("copyFrom"); body.items = fd.getAll("items"); body.copySettings = fd.get("copySettings") === "on";
        if (!body.items.length) return fieldErr(form, "copyFrom", "Choose at least one agenda item, or start with an empty agenda.");
      }
      const r = form.dataset.id ? await api("PUT", `/api/meetings/${mid}`, body, "Meeting saved") : await api("POST", "/api/meetings", body, body.copyFrom ? "" : "Meeting created");
      if (r && r.copied) toast(`Meeting created with ${r.copied} agenda item${r.copied === 1 ? "" : "s"}`);
      if (r) { if (r.id) M.id = r.id; closeModal(); render(true); }
      return;
    }
    if (kind === "m-delegate") { const m = S.meetings.find((x) => x.id === form.dataset.id), at = (m && m.attendance[item]) || {};
      const file = form.querySelector('input[name="flag"]').files[0];
      if (file) {
        const type = file.type || ({ svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" })[(file.name.split(".").pop() || "").toLowerCase()] || "";
        if (file.size > 1024 * 1024) return formErr("The flag is over 1 MB.");
        if (!(await api("POST", `/api/flags/${item}`, file, "", { raw: true, type, noRefresh: true }))) return;
      }
      if (await api("POST", `/api/meetings/${mid}/attendance/${item}`, { present: !!at.present, delegate: v("delegate"), position: v("position") }, "Saved")) { closeModal(); render(true); } return; }
    if (kind === "m-item") {
      const body = { title: v("title"), description: v("description") };
      if (fd.has("remarksRule")) body.remarksRule = v("remarksRule");
      if (fd.has("choiceSet")) body.choiceSet = v("choiceSet");
      if (fd.has("label_yes")) body.labels = { yes: v("label_yes"), abstain: v("label_abstain"), no: v("label_no") };
      const r = item ? await api("PUT", `/api/meetings/${mid}/agenda/${encodeURIComponent(item)}`, body, "Item saved") : await api("POST", `/api/meetings/${mid}/agenda`, body, "Item added");
      if (r) { closeModal(); render(true); }
    }
  }
  async function meetingChange(t, k) {
    if (k === "m-copy-from") { const box = t.form.querySelector("#copy-items"); if (box) box.innerHTML = mCopyItems(t.value); return; }
    if (k === "m-late-skill") { const team = t.selectedOptions[0] && t.selectedOptions[0].dataset.team === "1", two = t.form.querySelector('input[name="answer"][value="2"]'); if (two) { two.disabled = team; if (team && two.checked) two.checked = false; } return; }
    const m = mSelected(); if (!m) return;
    const mid = encodeURIComponent(m.id);
    if (k === "m-attendance") await api("PUT", `/api/meetings/${mid}`, { attendanceOpen: t.checked }, t.checked ? "Roll call opened" : "Roll call closed");
    else if (k === "m-setting") await api("PUT", `/api/meetings/${mid}`, { settings: { [t.dataset.id]: t.type === "checkbox" ? t.checked : t.value } }, t.dataset.id === "projector" ? `Projector shows: ${(PROJ_OPTS.find((x) => x[0] === t.value) || ["", t.value])[1]}` : "Country screens updated");
    else if (k === "m-decision") await api("POST", `/api/meetings/${mid}/agenda/${encodeURIComponent(t.dataset.id)}/decision`, { decision: t.value }, "Decision recorded");
    else if (k === "m-preview") { M.previewCode = t.value; mLoadPreview(); }
    else if (k === "m-off-neutral") { const it = oItem(m); await api("POST", `/api/meetings/${mid}/agenda/${encodeURIComponent(it.id)}/officials`, { action: "neutral", on: t.checked }, t.checked ? "Neutral chair rule on" : "Neutral chair rule off"); }
    else if (k === "m-off-jc") { const it = oItem(m); if (!t.value) return; await api("POST", `/api/meetings/${mid}/agenda/${encodeURIComponent(it.id)}/officials`, { action: "set-jc", skillId: t.dataset.id, country: t.value }, "Jury Chairperson changed"); }
    else if (k === "m-cs") { const box = $("#m-labels"); if (box) box.hidden = t.value === "none"; if (t.value !== "none") M_ORDER.forEach((x) => { const i = document.querySelector(`[name=label_${x}]`); if (i) i.placeholder = M_SETS[t.value].options[x]; }); }
  }
  function meetingInput(t) {
    const id = t.dataset.mdraft, d = M.drafts[id]; if (!d) return;
    d.remarks = t.value;
    const m = liveMeeting(), a = m && m.agenda.find((x) => x.id === id); if (!a) return;
    const btn = $(`#m-submit-${CSS.escape(id)}`); if (btn) btn.disabled = !d.choice || (a.remarksRule === "required_dissent" && d.choice !== "yes" && !d.remarks.trim());
    const lbl = $(`#m-rl-${CSS.escape(id)}`); if (lbl) lbl.innerHTML = mRemarksLabel(a, d.choice);
  }

  /* ---------- events ---------- */
  document.addEventListener("click", async (ev) => {
    const t = ev.target.closest("[data-act]"); if (!t) { if (ev.target.id === "modal" && !(S.me && S.me.mustChange)) closeModal(); return; }
    const a = t.dataset.act, id = t.dataset.id;
    if (a.startsWith("m-")) { ev.preventDefault(); return meetingAct(t, a, id); }
    const confirmOnce = (label) => { if (t.dataset.sure === "1") return true; t.dataset.sure = "1"; t.textContent = label; return false; };
    if (a === "close") { closeModal(); render(); }
    else if (a === "f-clear") { S.filter = { host: "all", status: "active", q: "" }; render(true); }
    else if (a === "more-stats") { S.moreStats = !S.moreStats; render(true); }
    else if (a === "big-text") { S.big = !S.big; try { localStorage.setItem("ws27-big", S.big ? "1" : "0"); } catch (e) {} applyBig(); render(true); toast(S.big ? "Larger text on. It is remembered on this device." : "Normal text size"); }
    else if (a === "acting-stop") { S.actingAs = ""; try { localStorage.setItem("ws27-acting", ""); } catch (e) {} render(); toast("Back to Central only"); }
    else if (a === "open-acct") { const d = $("#who details.acct"); if (d) { d.open = true; setTimeout(() => { const sel = $("#acting"); if (sel) sel.focus(); }, 0); } }
    else if (a === "dirty-discard") { S.dirty = null; render(true); toast("Changes discarded"); if (S.deferred) scheduleRefresh(); }
    else if (a === "dirty-save") { const f = document.querySelector(`#main form[data-form="${S.dirty}"]`); if (f) f.requestSubmit(); }
    else if (a === "auth-switch") { S.authView = S.authView === "signup" ? "login" : "signup"; render(); }
    else if (a === "logout") { if (!(await leaveIfClean())) return; await api("POST", "/api/auth/logout", {}, "", { noRefresh: true, auth: true }); stopLive(); S.me = null; S.actingAs = ""; S.newPw = null; S.pwPrompted = false; closeModal(); history.replaceState(null, "", location.pathname); S.view = "home"; render(); }
    else if (a === "password") passwordForm(false);
    else if (a === "logo-reset") { if (!confirmOnce("Confirm restore")) return; if (await api("DELETE", "/api/branding/logo", undefined, "Default logo restored")) { S.logoBust = Date.now(); syncLogo(); render(); } }
    else if (a === "sector-suggest") { let n = 0; for (const sel of document.querySelectorAll("select[data-skill]")) if (!sel.value && sel.dataset.suggest) { sel.value = sel.dataset.suggest; n++; } toast(n ? `Filled in ${n}. Check them, then press Save sectors.` : "Nothing to fill in."); }
    else if (a === "open-skill") { S.openSkill = id; renderSkillSheet(); }
    else if (a === "f-host") { S.filter.host = t.dataset.v; render(true); }
    else if (a === "add-skill") skillForm(null);
    else if (a === "edit-skill") skillForm(skillById(id));
    else if (a === "del-skill") { if (!confirmOnce(t.dataset.sureLabel || "Confirm delete")) return; if (await api("DELETE", `/api/skills/${encodeURIComponent(id)}`, undefined, "Skill deleted")) closeModal(); }
    else if (a === "del-host-skills") { if (!confirmOnce(t.dataset.sureLabel || "Confirm delete")) return; await api("DELETE", `/api/hosts/${encodeURIComponent(id)}/skills`, undefined, "Skills deleted"); }
    else if (a === "add-entry") { if (!canAddEntries()) { toast(currentStage() ? "Your account can't add entries yet." : "Registration is closed."); return; } entryForm(null, t.dataset.skill); }
    else if (a === "edit-entry") entryForm(S.entries.find((x) => x.id === id));
    else if (a === "entry-docs") entryDocsSheet(id);
    else if (a === "add-delegate") delegateForm(null, t.dataset.role);
    else if (a === "edit-delegate") delegateForm(S.delegates.find((x) => x.id === id));
    else if (a === "del-delegate") { const d = S.delegates.find((x) => x.id === id); if (!d) return;
      if (await api("DELETE", `/api/delegates/${encodeURIComponent(id)}`, undefined, "")) toast(`${d.name} removed`, { undo: () => api("POST", "/api/delegates", { country: d.country, role: d.role, name: d.name, position: d.position || "", email: d.email || "", phone: d.phone || "", notes: d.notes || "" }, `${d.name} restored`) }); }
    else if (a === "withdraw") { if (!confirmOnce("Confirm withdraw")) return; await api("POST", `/api/entries/${encodeURIComponent(id)}/withdraw`, {}, "Entry withdrawn"); }
    else if (a === "edit-host") hostForm(myCountry());
    else if (a === "upload") uploadForm(t.dataset.scope, id);
    else if (a === "doc-del") { S.pendingDel = t.dataset.key; const sc = t.dataset.key.split("|"); if (sc[0] === "entry") entryDocsSheet(sc[1]); else render(true); }
    else if (a === "doc-del-cancel") { const k = S.pendingDel || ""; S.pendingDel = null; const sc = k.split("|"); if (sc[0] === "entry") entryDocsSheet(sc[1]); else render(true); }
    else if (a === "doc-del-confirm") removeDoc(t.dataset.key);
    else if (a === "user-approve") await api("PUT", `/api/users/${encodeURIComponent(id)}`, { status: "active" }, "Account approved");
    else if (a === "user-toggle") { const u = S.users.find((x) => x.id === id); if (!u) return; const was = u.status, to = was === "disabled" ? "active" : "disabled";
      if (await api("PUT", `/api/users/${encodeURIComponent(id)}`, { status: to }, "")) toast(to === "disabled" ? `${u.name} can no longer sign in` : `${u.name} can sign in again`, { undo: () => api("PUT", `/api/users/${encodeURIComponent(id)}`, { status: was }, "Undone") }); }
    else if (a === "user-reset") { const u = S.users.find((x) => x.id === id);
      if (!(await ask({ title: "Reset the password?", body: `${u ? u.name : "This account"} gets a new temporary password, shown to you once. Their current password stops working.`, ok: "Reset password" }))) return;
      const res = await api("POST", `/api/users/${encodeURIComponent(id)}/reset-password`, {}, "Password reset"); if (res) { S.newPw = { name: u ? u.name : "this account", password: res.password }; S.sub.central = "accounts"; render(); } }
    else if (a === "user-delete") { const u = S.users.find((x) => x.id === id), decline = t.dataset.what === "decline";
      if (!(await ask({ title: decline ? "Decline this request?" : "Delete this account?", body: decline ? `${u ? u.name : "The person"} will not get access. They can send a new request later.` : `${u ? u.name : "This account"} can no longer sign in, and the account is removed. Their past changes stay in the log. This cannot be undone.`, ok: decline ? "Decline" : "Delete account", danger: true }))) return;
      await api("DELETE", `/api/users/${encodeURIComponent(id)}`, undefined, decline ? "Request declined" : "Account removed"); }
    else if (a === "copy-pw") {
      const el = $("#new-pw"); if (!el) return;
      try { await navigator.clipboard.writeText(el.textContent); toast("Copied"); }
      catch (e) { const r = document.createRange(); r.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(r); toast("Selected. Press Ctrl+C to copy."); }
    }
  });
  // menus and term pop-ups: one open at a time, placed on screen, closed after a choice
  document.addEventListener("click", (ev) => {
    // keep open the menu that was clicked, on its button or inside it (e.g. a select in the account menu)
    const sum = ev.target.closest("details.pop > summary"), inside = ev.target.closest("details.pop");
    closePops(sum ? sum.parentElement : inside);
    const item = ev.target.closest("details.pop .mi");
    if (item) item.closest("details").open = false;
    // leaving a form with unsaved changes
    const link = ev.target.closest('a[href^="#"]');
    if (link && S.dirty && link.getAttribute("href") !== location.hash) { ev.preventDefault(); ev.stopImmediatePropagation(); leaveIfClean().then((ok) => { if (ok) location.hash = link.getAttribute("href"); }); }
  }, true);
  document.addEventListener("toggle", (ev) => { const d = ev.target; if (d.matches && d.matches("details.pop") && d.open) { placePop(d); const f = d.querySelector(".popbox select, .popbox .mi"); if (f && d.classList.contains("menu") && ev.target.querySelector("summary") === document.activeElement) f.focus({ preventScroll: true }); } }, true);
  document.addEventListener("scroll", (ev) => {
    const t = ev.target;
    if (t && t.classList && t.classList.contains("tablebox")) fadeState(t);
    if (!(t && t.closest && t.closest(".popbox"))) document.querySelectorAll("details.pop[open]").forEach(placePop);
  }, true);
  window.addEventListener("resize", () => { document.querySelectorAll(".tablebox").forEach(fadeState); document.querySelectorAll("details.pop[open]").forEach(placePop); });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && document.querySelector("details.pop[open]")) { const d = document.querySelector("details.pop[open]"); d.open = false; d.querySelector("summary").focus(); return; }
    if (ev.key === "Escape" && !$("#modal").hidden) { if (S.me && S.me.mustChange) return; closeModal(); render(); return; }
    if ((ev.key === "Enter" || ev.key === " ") && ev.target.matches("tr[data-act], [role=button][data-act]")) { ev.preventDefault(); ev.target.click(); return; }
    chairKeys(ev);
  });
  document.addEventListener("submit", (ev) => { const f = ev.target.closest("form[data-form]"); if (!f) return; ev.preventDefault(); clearFieldErrs(f); onSubmit(f); });
  document.addEventListener("change", async (ev) => {
    const t = ev.target;
    if (t.closest && t.closest("#main form[data-track]")) { S.dirty = t.closest("form").dataset.form; updateDirty(); }
    const k = t.dataset && t.dataset.change; if (!k) return;
    if (k.startsWith("m-")) return meetingChange(t, k);
    if (k === "acting") { S.actingAs = t.value; try { localStorage.setItem("ws27-acting", S.actingAs); } catch (e) {} closePops(null); render(); toast(t.value ? `Acting for ${countryName(t.value)}` : "Central only"); }
    else if (k === "f-status" || k === "f-host") { S.filter[k === "f-host" ? "host" : "status"] = t.value; render(true); }
    else if (k === "decision") { const e = S.entries.find((x) => x.id === t.dataset.id); if (!e || decisionOf(e) === t.value) return; const was = decisionOf(e), to = t.value;
      if (!(await api("POST", `/api/entries/${encodeURIComponent(e.id)}/decision`, { decision: to }, ""))) t.value = was;
      else toast(`Decision set to ${to}`, { undo: () => api("POST", `/api/entries/${encodeURIComponent(e.id)}/decision`, { decision: was }, `Back to ${was}`) }); }
    else if (k === "user-role") { const val = t.value;
      await api("PUT", `/api/users/${encodeURIComponent(t.dataset.id)}`, val === "CENTRAL" ? { role: "central" } : { role: "country", country: val }, "Role updated"); }
  });
  document.addEventListener("input", (ev) => {
    const t = ev.target;
    if (t.getAttribute && t.getAttribute("aria-invalid") === "true") { t.removeAttribute("aria-invalid"); const e = t.getAttribute("aria-describedby") && document.getElementById(t.getAttribute("aria-describedby")); if (e && e.classList.contains("field")) e.remove(); }
    if (t.type === "date") syncDateWords(t.parentElement);
    if (t.closest && t.closest("#main form[data-track]")) { const f = t.closest("form").dataset.form; if (S.dirty !== f) { S.dirty = f; updateDirty(); } }
    if (t.dataset && t.dataset.mdraft) return meetingInput(t);
    if (t.id === "f-q") { S.filter.q = t.value; const l = $("#skill-list"); l.innerHTML = skillRows(); enhance(l); const n = $("#f-count"); if (n) n.textContent = `${filteredSkills().length} shown`; writeHash(); }
  });
  window.addEventListener("hashchange", () => { const prevView = S.view; readHash(); if (S.view !== prevView) closeModal(); render(true); if (S.view !== prevView) window.scrollTo(0, 0); });
  window.addEventListener("beforeunload", (ev) => { if (S.dirty) { ev.preventDefault(); ev.returnValue = ""; } });
  const narrowMq = matchMedia("(max-width: 700px)");
  S.narrow = narrowMq.matches;
  narrowMq.addEventListener("change", (e) => { S.narrow = e.matches; if (S.me && !S.dirty && !busyTyping()) render(true); });
  readHash(); applyBig();
  { const top = $(".top"); if (top && window.ResizeObserver) new ResizeObserver(() => document.documentElement.style.setProperty("--toph", `${top.offsetHeight + 8}px`)).observe(top); }

  /* ---------- boot ---------- */
  document.addEventListener("focusout", () => setTimeout(() => { if (S.deferred && !busyTyping() && $("#modal").hidden) scheduleRefresh(); }, 60));
  setInterval(() => { if (S.me && document.visibilityState === "visible") scheduleRefresh(); }, 10 * 60 * 1000);
  setInterval(() => { document.querySelectorAll("[data-clock]").forEach((el) => { el.textContent = mClock(); }); updateNet(); }, 5 * 1000);
  render();
  refresh().then(() => startLive());
})();
