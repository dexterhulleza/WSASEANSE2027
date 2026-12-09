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
  const SKILL_STATUS = ["Proposed","Official","Demo Skill","Withdrawn"];
  const STATUS_HELP = {
    Proposed: "From the first meeting until the host has accepted enough participants.",
    Official: "The host's accepted number of participants has been reached.",
    "Demo Skill": "Not enough accepted participants, but the skill continues as a demonstration only.",
    Withdrawn: "The skill will not run.",
  };
  const DOC_KINDS = {
    skill: ["Technical description","Infrastructure list","Test project","Marking scheme","Workshop layout","Health and safety plan","Other"],
    host: ["Host information pack","Travel and accommodation","Invitation letter template","CIS guide","Other"],
    entry: ["Registration form","Consent form","Other"],
  };
  const ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp,.csv,.txt,.md,.json";
  const TYPE_BY_EXT = { pdf:"application/pdf", png:"image/png", jpg:"image/jpeg", jpeg:"image/jpeg", webp:"image/webp", csv:"text/csv", txt:"text/plain", md:"text/markdown", json:"application/json" };

  const S = {
    ready: false, me: null, today: "", signupAllowed: true,
    settings: { hostCountries: [], windowStart: "2027-08-02", windowEnd: "2027-09-30", registration: { Interest: { open: "", close: "" }, Provisional: { open: "", close: "" }, Definitive: { open: "", close: "" } }, roles: DEFAULT_ROLES, delegationReg: { open: "", close: "" } },
    skills: [], entries: [], stats: {}, totals: { entries: 0, countries: 0 }, delegates: [], hosts: {}, users: [], people: {}, log: [], meetings: [],
    actingAs: "", view: "skills", authView: "login", newPw: null, pwPrompted: false, deferred: false,
    filter: { host: "all", status: "active", q: "" }, openSkill: null, pendingDel: null,
  };
  Object.defineProperty(S, "isCentral", { get() { return !!(S.me && S.me.status === "active" && S.me.role === "central"); } });
  Object.defineProperty(S, "uid", { get() { return (S.me && S.me.id) || null; } });
  try { S.actingAs = localStorage.getItem("ws27-acting") || ""; } catch (e) {}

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
  function toast(msg) { const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 2800); }

  const member = () => (S.me && S.me.status === "active" && S.me.role === "country" && S.me.country ? { country: S.me.country } : null);
  const myCountry = () => (S.isCentral ? S.actingAs : (member() && member().country) || "");
  const isHost = (c) => (S.settings.hostCountries || []).includes(c);
  const skillById = (id) => S.skills.find((s) => s.id === id);
  const canEditSkill = (sk) => S.isCentral || (member() && member().country === sk.host && isHost(sk.host));
  // Withdrawn by the host, or the country is no longer a host: the skill can be deleted.
  const canDeleteSkill = (sk) => (sk.status === "Withdrawn" || !isHost(sk.host)) && (S.isCentral || !!(member() && member().country === sk.host));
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
  const statusPill = (s) => `<span class="pill ${s === "Official" ? "good" : s === "Demo Skill" ? "warn" : s === "Withdrawn" ? "bad" : ""}" title="${esc(STATUS_HELP[s || "Proposed"] || "")}">${esc(s || "Proposed")}</span>`;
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
      S.ready = true; syncLogo(); mAlert(); render(true);
      if (S.isCentral && S.view === "meetings" && M.tab === "country") mLoadPreview();
      if (S.me && S.me.mustChange && !S.pwPrompted && $("#modal").hidden) { S.pwPrompted = true; passwordForm(true); }
    } catch (e) { S.ready = true; render(true); }
  }
  let es = null, rt = null;
  function startLive() {
    if (es || !S.me) return;
    es = new EventSource("/api/events");
    es.addEventListener("change", () => { clearTimeout(rt); rt = setTimeout(scheduleRefresh, 250); });
  }
  function stopLive() { if (es) { es.close(); es = null; } }
  function busyTyping() { const a = document.activeElement; return !!(a && a.matches("input, select, textarea") && (a.closest("#main form") || a.closest("#modal"))); }
  function scheduleRefresh() { if (busyTyping() || !$("#modal").hidden) { S.deferred = true; return; } S.deferred = false; refresh(); }
  function resolveNames() {}
  const flagOf = (c) => ((S.settings && S.settings.flags) || {})[c];
  const flagSrc = (c) => { const f = flagOf(c); return f ? `/api/flags/${c}?v=${encodeURIComponent(f.id)}` : ""; };
  const flagImg = (c, cls = "") => (flagOf(c) ? `<img class="flag ${cls}" src="${flagSrc(c)}" alt="Flag of ${esc(countryName(c))}">` : `<span class="cc ${cls === "lg" ? "lg" : ""}">${esc(c)}</span>`);
  const logoSrc = () => { const b = (S.settings && S.settings.branding) || {}; return `/api/branding/logo${b.logoId ? `?v=${encodeURIComponent(b.logoId)}` : S.logoBust ? `?v=${S.logoBust}` : ""}`; };
  function syncLogo() { const img = $("#brand-logo"); const src = logoSrc(); if (img && img.getAttribute("src") !== src) img.setAttribute("src", src); }

  /* ---------- render ---------- */
  function render(skipNames) {
    if (S.ready && !S.isCentral && S.actingAs) S.actingAs = "";
    renderWho(); renderTabs();
    const main = $("#main");
    if (!S.ready) return;
    document.body.classList.toggle("auth-mode", !S.me);
    if (!S.me) { main.innerHTML = viewAuth(); return; }
    const v = S.view;
    main.innerHTML = v === "meetings" ? (S.isCentral ? viewMeetingsCentral() : viewMeetingsCountry()) : v === "projector" ? viewProjector() : v === "entries" ? viewEntries() : v === "delegation" ? viewDelegation() : v === "host" ? viewHost() : v === "central" ? viewCentral() : viewSkills();
    if (S.openSkill) renderSkillSheet();
    if (!skipNames) resolveNames();
  }
  function renderWho() {
    const el = $("#who");
    if (!S.ready || !S.me) { el.innerHTML = ""; return; }
    const m = member();
    const role = S.isCentral ? "Central Secretariat" : m ? `${countryName(m.country)} Secretariat${isHost(m.country) ? " · Host" : ""}` : S.me.status === "pending" ? "Awaiting approval" : "No access";
    el.innerHTML = `<span>${esc(S.me.name)} · <span class="role">${esc(role)}</span></span>
      ${S.isCentral ? `<label><span style="color:var(--band-muted)">Acting for</span>
        <select id="acting" data-change="acting"><option value="">— Central only —</option>${COUNTRIES.map(([c, n]) => `<option value="${c}" ${S.actingAs === c ? "selected" : ""}>${n}${isHost(c) ? " (host)" : ""}</option>`).join("")}</select></label>` : ""}
      <button class="linkbtn" data-act="password">Password</button><button class="linkbtn" data-act="logout">Sign out</button>`;
  }
  function renderTabs() {
    const c = myCountry();
    const tabs = S.me ? [["skills", "Skills catalogue"]] : [];
    if (S.ready && S.me && S.me.status === "active") {
      tabs.push(["entries", c ? `${countryName(c)} entries` : "Our entries"]);
      if (c) tabs.push(["delegation", `${countryName(c)} delegation`]);
      if (c && isHost(c)) tabs.push(["host", "Host desk"]);
      if (canMeet()) tabs.push(["meetings", "Meetings"]);
      if (S.isCentral) tabs.push(["central", "Central"]);
    }
    if (tabs.length && !tabs.some((t) => t[0] === S.view) && !(S.view === "projector" && S.isCentral)) S.view = "skills";
    const live = !!liveMeeting();
    $("#tabs").innerHTML = tabs.map(([k, l]) => `<a href="#${k}" ${S.view === k ? 'aria-current="page"' : ""}>${esc(l)}${k === "meetings" && live ? `<span class="live" title="A meeting is in session"></span>` : ""}</a>`).join("");
  }

  /* ---- Skills catalogue ---- */
  function filteredSkills() {
    const f = S.filter, q = f.q.trim().toLowerCase();
    return S.skills.filter((s) => (f.host === "all" || s.host === f.host)
      && (f.status === "all" || (f.status === "active" ? s.status !== "Withdrawn" : s.status === f.status))
      && (!q || (s.name || "").toLowerCase().includes(q) || (s.city || "").toLowerCase().includes(q)))
      .sort((a, b) => (a.host || "").localeCompare(b.host || "") || (a.name || "").localeCompare(b.name || ""));
  }
  function skillRows() {
    const list = filteredSkills();
    if (!S.skills.length) return `<div class="empty">No skills in the catalogue yet. Host Secretariats add their skills from the Host desk.</div>`;
    if (!list.length) return `<div class="empty">No skills match these filters.</div>`;
    const seeEntries = S.isCentral || !!member();
    return `<div class="tablebox"><table><thead><tr><th>Skill</th><th>Host</th><th>C1–C3</th><th class="num">Min–Max</th><th class="num">Entries</th><th>Places</th><th>Demand</th><th>Status</th></tr></thead><tbody>
      ${list.map((s) => { const d = demand(s); return `<tr class="click" tabindex="0" data-act="open-skill" data-id="${esc(s.id)}">
        <td><b>${esc(s.name)}</b><span class="sub">${esc(s.type || "Individual")}${s.city ? " · " + esc(s.city) : ""}${s.open === false ? " · closed for entries" : ""}</span></td>
        <td><span class="host">${esc(s.host)}</span></td>
        <td class="num">${s.c1 ? fmtDate(s.c1) + (s.c3 ? "<span class='sub'>to " + fmtDate(s.c3) + "</span>" : "") : "<span class='muted'>TBC</span>"}</td>
        <td class="num">${d.min || d.max ? `${d.min || "–"}–${d.max || "–"}` : "<span class='muted'>—</span>"}</td>
        <td class="num">${seeEntries ? `${d.n}<span class="sub">${d.countries} countr${d.countries === 1 ? "y" : "ies"}</span>` : "<span class='muted'>—</span>"}</td>
        <td>${seeEntries ? meter(d) + (d.left !== null ? `<span class="sub num">${d.left >= 0 ? d.left + " left" : -d.left + " over"}</span>` : "") : "<span class='muted'>—</span>"}</td>
        <td>${seeEntries ? `<span class="pill ${d.cls}">${esc(d.label)}</span>` : "<span class='muted'>—</span>"}</td>
        <td>${statusPill(s.status)}${formerHostPill(s)}</td></tr>`; }).join("")}
      </tbody></table></div>`;
  }
  function viewSkills() {
    const hosts = [...new Set(S.skills.map((s) => s.host))].sort();
    const liveSkills = S.skills.filter((s) => s.status !== "Withdrawn");

    const seeEntries = S.isCentral || !!member();
    return `<div class="pagehead"><div><h1>Skills catalogue</h1>
      <p class="muted">Every skill offered by the host countries. Competition window ${fmtDate(S.settings.windowStart)} – ${fmtDate(S.settings.windowEnd)} (tentative). Select a skill for details, documents and entries.</p></div></div>
      <div class="stats"><div class="stat"><b>${liveSkills.length}</b><span>Skills</span></div><div class="stat"><b>${new Set(liveSkills.map((s) => s.host).filter(isHost)).size}</b><span>Hosts</span></div>
      ${seeEntries ? `<div class="stat"><b>${S.totals.entries}</b><span>Entries</span></div><div class="stat"><b>${S.totals.countries}</b><span>Countries entering</span></div>` : ""}</div>
      ${regBanner()}
      ${!seeEntries && S.ready ? accessNote() : ""}
      <div class="filters">
        <button class="chip" data-act="f-host" data-v="all" aria-pressed="${S.filter.host === "all"}">All hosts</button>
        ${hosts.map((h) => `<button class="chip" data-act="f-host" data-v="${esc(h)}" aria-pressed="${S.filter.host === h}">${esc(countryName(h))}</button>`).join("")}
        <select id="f-status" data-change="f-status" aria-label="Status"><option value="active" ${S.filter.status === "active" ? "selected" : ""}>Active skills</option>${SKILL_STATUS.map((s) => `<option ${S.filter.status === s ? "selected" : ""}>${s}</option>`).join("")}<option value="all" ${S.filter.status === "all" ? "selected" : ""}>All statuses</option></select>
        <input type="search" id="f-q" placeholder="Search skill or city" value="${esc(S.filter.q)}" aria-label="Search skills">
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
    openModal(`<div class="sheet-head"><div><span class="host">${esc(sk.host)}</span> ${statusPill(sk.status)}${formerHostPill(sk)}<h2 style="margin-top:6px">${esc(sk.name)}</h2><span style="color:var(--band-muted)">${esc(countryName(sk.host))}${sk.city ? " · " + esc(sk.city) : ""}</span></div>
      <button class="x" data-act="close">Close</button></div>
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
          <dt>Technical lead</dt><dd>${esc(sk.techLead) || "—"}</dd>
          <dt>Workshop manager</dt><dd>${esc(sk.workshopManager) || "—"}</dd>
          ${sk.gaps ? `<dt>Technical gaps</dt><dd>${esc(sk.gaps)}</dd>` : ""}
          ${sk.notes ? `<dt>Notes</dt><dd>${esc(sk.notes)}</dd>` : ""}
          <dt>Entries</dt><dd>${sk.open === false ? "Closed" : "Open"}</dd>
        </dl></div>
        ${(S.isCentral || member()) ? `<div class="panel"><div class="panel-head"><h3>Demand</h3><span class="pill ${d.cls}">${esc(d.label)}</span></div>
          ${meter(d)}<div class="muted num">${d.n} active entr${d.n === 1 ? "y" : "ies"} from ${d.countries} countr${d.countries === 1 ? "y" : "ies"} · ${d.accepted} accepted${d.min ? ` of ${d.min} needed for Official` : ""}${d.max ? ` · ${d.max} places` : ""}. Rule to apply: <b style="color:var(--ink)">${esc(d.rule)}</b>.${d.hint ? ` <span class="pill info">${esc(d.hint)}</span>` : ""}</div></div>` : ""}
        <div class="panel"><div class="panel-head"><h3>Documents</h3>${editable ? `<button class="btn small" data-act="upload" data-scope="skill" data-id="${esc(sk.id)}">Upload document</button>` : ""}</div>
          ${docList(sk.docs, "skill", sk.id, editable)}</div>
        ${(S.isCentral || member()) ? `<div class="panel"><div class="panel-head"><h3>Entries${seeAll ? "" : c ? ` from ${esc(countryName(c))}` : ""}</h3>${canAdd ? `<button class="btn small primary" data-act="add-entry" data-skill="${esc(sk.id)}">Add ${esc(countryName(c))} entry</button>` : ""}</div>
          ${ents.length ? entryTable(ents, { showSkill: false, decide: true }) : `<div class="empty">No entries${seeAll ? "" : " from your country"} yet.</div>`}
          ${!seeAll && others ? `<div class="muted">${others} entr${others === 1 ? "y" : "ies"} from other countries.</div>` : ""}</div>` : ""}
      </div>`);
  }

  /* ---- entries table ---- */
  function entryTable(list, o) {
    const open = !!currentStage();
    return `<div class="tablebox"><table><thead><tr>${o.showSkill ? "<th>Skill</th><th>Host</th>" : ""}<th>Country</th><th>Competitor(s)</th><th>Expert</th><th>Stage</th><th>Decision</th><th>Documents</th><th></th></tr></thead><tbody>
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
      if (S.isCentral) return `<div class="pagehead"><div><h1>Country entries</h1><p class="muted">Choose a country in "Acting for" at the top to register or edit entries on its behalf.</p></div></div>`;
      return `<div class="pagehead"><div><h1>Our entries</h1><p class="muted">Country Secretariats register their competitors here, in any skill at any host.</p></div></div>${accessNote()}`;
    }
    const list = S.entries.filter((e) => e.country === c).sort((a, b) => ((skillById(a.skillId) || {}).host || "").localeCompare((skillById(b.skillId) || {}).host || ""));
    const live = list.filter((e) => decisionOf(e) !== "Withdrawn");
    const hostsEntered = new Set(live.map((e) => (skillById(e.skillId) || {}).host).filter(Boolean));
    return `<div class="pagehead"><div><h1>${esc(countryName(c))} entries</h1>
      <p class="muted">Register competitors or teams in any skill that is open, at any host, while a registration stage is open: Interest, then Provisional, then Definitive. The host or the Central Secretariat records each decision.</p></div>
      ${canAddEntries() ? `<button class="btn primary" data-act="add-entry">Add entry</button>` : ""}</div>
      ${regBanner()}
      <div class="stats"><div class="stat"><b>${live.length}</b><span>Active entries</span></div>${STAGES.map((st) => `<div class="stat"><b>${live.filter((e) => (e.stage || "Interest") === st).length}</b><span>${st}</span></div>`).join("")}<div class="stat"><b>${live.filter((e) => decisionOf(e) === "Accepted").length}</b><span>Accepted</span></div><div class="stat"><b>${hostsEntered.size}</b><span>Hosts</span></div></div>
      ${list.length ? entryTable(list, { showSkill: true }) : `<div class="empty">No entries yet. While a stage is open, choose <b>Add entry</b> and pick a skill. Competitor names can follow at the Definitive stage.</div>`}`;
  }

  /* ---- Host desk ---- */
  function viewHost() {
    const c = myCountry();
    if (!c || !isHost(c)) return `<div class="empty">Host desk is for host countries.</div>`;
    const h = S.hosts[c] || {};
    const mySkills = S.skills.filter((s) => s.host === c).sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    const ids = new Set(mySkills.map((s) => s.id));
    const received = S.entries.filter((e) => ids.has(e.skillId));
    return `<div class="pagehead"><div><h1>${esc(countryName(c))} host desk</h1><p class="muted">Manage your skills, host information and documents, and see every entry received in your skills.</p></div>
      <button class="btn primary" data-act="add-skill">Add skill</button></div>
      <div class="grid2">
        <div class="panel"><div class="panel-head"><h2>Host information</h2><button class="btn small" data-act="edit-host">Edit</button></div>
          <dl class="facts"><dt>Host Secretariat</dt><dd>${esc(h.contact) || "<span class='muted'>Not set</span>"}</dd><dt>Email</dt><dd>${esc(h.email) || "—"}</dd><dt>Phone</dt><dd>${esc(h.phone) || "—"}</dd>
          <dt>Cities</dt><dd>${esc(h.cities) || "—"}</dd><dt>Announcement</dt><dd>${esc(h.announcement) || "—"}</dd></dl></div>
        <div class="panel"><div class="panel-head"><h2>Host documents</h2><button class="btn small" data-act="upload" data-scope="host" data-id="${esc(c)}">Upload</button></div>
          ${docList(h.docs, "host", c, true)}</div>
      </div>
      <div class="panel"><div class="panel-head"><h2>Our skills</h2><span class="muted">${mySkills.length} skill${mySkills.length === 1 ? "" : "s"}</span></div>
        ${mySkills.length ? `<div class="tablebox"><table><thead><tr><th>Skill</th><th>C1–C3</th><th class="num">Workstations</th><th class="num">Min–Max</th><th class="num">Entries</th><th class="num">Accepted</th><th>Demand</th><th>Status</th><th></th></tr></thead><tbody>
          ${mySkills.map((s) => { const d = demand(s); return `<tr><td><b>${esc(s.name)}</b><span class="sub">${esc(s.type || "Individual")}${s.venue ? " · " + esc(s.venue) : ""}</span></td>
          <td class="num">${s.c1 ? fmtDate(s.c1) + (s.c3 ? "<span class='sub'>to " + fmtDate(s.c3) + "</span>" : "") : "<span class='muted'>TBC</span>"}</td><td class="num">${esc(s.workstations) || "—"}</td>
          <td class="num">${d.min || d.max ? `${d.min || "–"}–${d.max || "–"}` : "—"}</td><td class="num">${d.n}</td><td class="num">${d.accepted}${d.min ? `/${d.min}` : ""}</td><td><span class="pill ${d.cls}">${esc(d.label)}</span></td><td>${statusPill(s.status)}${d.hint ? `<span class="sub">${esc(d.hint)}</span>` : ""}</td>
          <td style="white-space:nowrap"><button class="btn small" data-act="edit-skill" data-id="${esc(s.id)}">Edit</button> <button class="btn small" data-act="open-skill" data-id="${esc(s.id)}">Open</button></td></tr>`; }).join("")}
          </tbody></table></div>` : `<div class="empty">No skills yet. Choose <b>Add skill</b>; it starts as Proposed and becomes Official once you have accepted enough participants.</div>`}</div>
      <div class="panel"><div class="panel-head"><h2>Entries received</h2><span class="muted">${received.filter(isActive).length} active · set each entry's decision</span></div>
        ${received.length ? entryTable(received, { showSkill: true, decide: true }) : `<div class="empty">No entries in your skills yet.</div>`}</div>`;
  }

  /* ---- Delegation ---- */
  function viewDelegation() {
    const c = myCountry();
    if (!c) return `<div class="empty">Choose a country in "Acting for" to manage its delegation.</div>`;
    const mine = S.delegates.filter((d) => d.country === c);
    const open = delegOpen(), can = canManageDelegation(c);
    const total = roles().reduce((a, r) => a + (Number(r.max) || 0), 0);
    return `<div class="pagehead"><div><h1>${esc(countryName(c))} delegation</h1>
      <p class="muted">Register your country's representatives. Each role has a set number of places, decided by the Central Secretariat.</p></div></div>
      ${delegBanner()}
      <div class="stats"><div class="stat"><b>${mine.length}<span style="font-size:1rem;color:var(--muted)"> / ${total}</span></b><span>Registered</span></div>
        ${roles().map((r) => { const n = mine.filter((d) => d.role === r.id).length; return `<div class="stat"><b>${n}<span style="font-size:1rem;color:var(--muted)"> / ${esc(r.max)}</span></b><span>${esc(r.name)}</span></div>`; }).join("")}</div>
      ${roles().map((r) => { const list = mine.filter((d) => d.role === r.id); const full = list.length >= (Number(r.max) || 0);
        return `<div class="panel"><div class="panel-head"><h2>${esc(r.name)} <span class="muted num" style="font-size:1rem;font-weight:500">${list.length} of ${esc(r.max)}</span></h2>
          ${can ? (open && !full ? `<button class="btn small primary" data-act="add-delegate" data-role="${esc(r.id)}">Add ${esc(r.name)}</button>` : `<span class="muted">${!open ? "Registration closed" : "All places filled"}</span>`) : ""}</div>
          ${list.length ? delegateTable(list, can && (open || S.isCentral)) : `<div class="empty">No ${esc(r.name)} registered yet.</div>`}
          ${list.length > (Number(r.max) || 0) ? `<div class="note warn">${list.length - r.max} more than the ${esc(r.max)} place${Number(r.max) === 1 ? "" : "s"} now allowed. Remove someone, or ask the Central Secretariat to raise the number.</div>` : ""}</div>`; }).join("")}
      ${mine.some((d) => !roles().some((r) => r.id === d.role)) ? `<div class="panel"><h2>Roles no longer in use</h2>${delegateTable(mine.filter((d) => !roles().some((r) => r.id === d.role)), can)}</div>` : ""}`;
  }
  function delegateTable(list, editable) {
    return `<div class="tablebox"><table><thead><tr><th>Name</th><th>Position and organisation</th><th>Email</th><th>Phone</th><th></th></tr></thead><tbody>
      ${list.map((d) => `<tr><td><b>${esc(d.name)}</b>${d.notes ? `<span class="sub">${esc(d.notes)}</span>` : ""}</td><td>${esc(d.position) || "—"}</td><td>${esc(d.email) || "—"}</td><td class="num">${esc(d.phone) || "—"}</td>
        <td style="white-space:nowrap">${editable ? `<button class="btn small" data-act="edit-delegate" data-id="${esc(d.id)}">Edit</button> <button class="btn small danger" data-act="del-delegate" data-id="${esc(d.id)}">Remove</button>` : ""}</td></tr>`).join("")}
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
  function viewCentral() {
    const live = [...S.skills].sort((a, b) => (a.host || "").localeCompare(b.host || "") || (a.name || "").localeCompare(b.name || ""));
    const pendingUsers = S.users.filter((u) => u.status === "pending");
    const otherUsers = S.users.filter((u) => u.status !== "pending");
    const entries = [...S.entries].sort((a, b) => ((skillById(a.skillId) || {}).name || "").localeCompare((skillById(b.skillId) || {}).name || "") || a.country.localeCompare(b.country));
    return `<div class="pagehead"><div><h1>Central Secretariat</h1><p class="muted">Settings, accounts, demand vs capacity, entry decisions and the activity log.</p></div>
      <div class="filters"><a class="btn" href="/api/export/entries.csv">Export entries</a><a class="btn" href="/api/export/delegates.csv">Export delegations</a><a class="btn" href="/api/export/skills.csv">Export skills</a></div></div>
      ${formerHostsPanel()}
      <div class="grid2">
        <div class="panel"><h2>Settings</h2>
          <form class="f" data-form="settings"><div class="frow">
            <label class="fl">Competition window opens<input type="date" name="windowStart" id="set-ws" value="${esc(S.settings.windowStart)}"></label>
            <label class="fl">Competition window closes<input type="date" name="windowEnd" id="set-we" value="${esc(S.settings.windowEnd)}"></label></div>
            <fieldset style="border:0;padding:0;margin:0;display:grid;gap:8px"><legend style="font-weight:600;margin-bottom:6px">Registration periods <span class="muted" style="font-weight:400">· Country Secretariats can add or update entries only while a stage is open</span></legend>
            ${STAGES.map((st) => `<div class="frow"><label class="fl">${st} opens<input type="date" name="${st}-open" id="reg-${st}-open" value="${esc((reg()[st] || {}).open)}"></label><label class="fl">${st} closes<input type="date" name="${st}-close" id="reg-${st}-close" value="${esc((reg()[st] || {}).close)}"></label></div>`).join("")}</fieldset>
            <fieldset style="border:0;padding:0;margin:0;display:grid;gap:6px"><legend style="font-weight:600;margin-bottom:6px">Host countries</legend>
            <div class="frow">${COUNTRIES.map(([c, n]) => `<label class="chk"><input type="checkbox" name="host" id="host-${c}" value="${c}" ${isHost(c) ? "checked" : ""}> ${n}</label>`).join("")}</div></fieldset>
            <div class="factions"><button class="btn primary" type="submit">Save settings</button></div></form></div>
        <div class="panel"><h2>Accounts</h2>
          ${pendingUsers.length ? `<div class="hits">${pendingUsers.map((u) => `<div class="hit"><span><b>${esc(u.name)}</b> <span class="muted">${esc(u.email)}</span> asks to join as <b>${esc(countryName(u.country))}</b></span>
            <span><button class="btn small primary" data-act="user-approve" data-id="${esc(u.id)}">Approve</button> <button class="btn small" data-act="user-delete" data-id="${esc(u.id)}">Decline</button></span></div>`).join("")}</div>` : `<div class="muted">No pending requests.</div>`}
          <form class="f" data-form="new-user"><div class="frow"><label class="fl">Full name<input type="text" name="name" id="nu-name" required maxlength="100"></label>
            <label class="fl">Email<input type="email" name="email" id="nu-email" required maxlength="160"></label>
            <label class="fl">Role<select name="role" id="nu-role"><option value="CENTRAL">Central Secretariat</option>${COUNTRIES.map(([c, n]) => `<option value="${c}">${n} Secretariat</option>`).join("")}</select></label></div>
            <div class="factions"><button class="btn primary" type="submit">Create account</button></div></form>
          ${S.newPw ? `<div class="note"><b>Temporary password for ${esc(S.newPw.name)}:</b> <code class="pw" id="new-pw">${esc(S.newPw.password)}</code> <button class="btn small" data-act="copy-pw">Copy</button>
            <span class="muted" style="display:block;margin-top:4px">Shown only once. Share it privately; they set their own password at first sign-in.</span></div>` : ""}
          ${otherUsers.length ? `<div class="tablebox"><table><thead><tr><th>Person</th><th>Role</th><th>Status</th><th></th></tr></thead><tbody>${otherUsers.map((u) => `<tr>
            <td><b>${esc(u.name)}</b><span class="sub">${esc(u.email)}</span></td>
            <td><select data-change="user-role" data-id="${esc(u.id)}" aria-label="Role" ${u.id === S.uid ? "disabled" : ""}><option value="CENTRAL" ${u.role === "central" ? "selected" : ""}>Central Secretariat</option>${COUNTRIES.map(([c, n]) => `<option value="${c}" ${u.role === "country" && u.country === c ? "selected" : ""}>${n}${isHost(c) ? " (host)" : ""}</option>`).join("")}</select></td>
            <td><span class="pill ${u.status === "active" ? "good" : u.status === "disabled" ? "bad" : "warn"}">${esc(u.status)}</span>${u.lastLogin ? `<span class="sub">Last in ${fmtWhen(u.lastLogin)}</span>` : ""}</td>
            <td style="min-width:160px">${u.id === S.uid ? `<span class="muted">You</span>` : `<div style="display:flex;flex-wrap:wrap;gap:6px"><button class="btn small" data-act="user-reset" data-id="${esc(u.id)}">Reset password</button> <button class="btn small" data-act="user-toggle" data-id="${esc(u.id)}">${u.status === "disabled" ? "Enable" : "Disable"}</button> <button class="btn small danger" data-act="user-delete" data-id="${esc(u.id)}">Delete</button></div>`}</td></tr>`).join("")}</tbody></table></div>` : ""}
          <div class="muted" style="font-size:.9rem">Central Secretariat accounts see this tab and can act for any country. Country Secretariat accounts manage only their own country; host countries also get the Host desk.</div></div>
      </div>
      <div class="panel"><div class="panel-head"><h2>Demand vs capacity</h2><span class="muted">Active entries exclude Withdrawn and Reserve</span></div>
        ${live.length ? `<div class="tablebox"><table><thead><tr><th>Host</th><th>Skill</th><th class="num">Min</th><th class="num">Max</th><th class="num">Entries</th><th class="num">Countries</th><th class="num">Accepted</th><th>Demand</th><th>Rule to apply</th><th>Status</th></tr></thead><tbody>
          ${live.map((s) => { const d = demand(s); return `<tr class="click" data-act="open-skill" data-id="${esc(s.id)}" tabindex="0"><td><span class="host">${esc(s.host)}</span></td><td><b>${esc(s.name)}</b></td><td class="num">${d.min || "—"}</td><td class="num">${d.max || "—"}</td><td class="num">${d.n}</td><td class="num">${d.countries}</td><td class="num">${d.accepted}${d.min ? `/${d.min}` : ""}</td><td><span class="pill ${d.cls}">${esc(d.label)}</span></td><td>${esc(d.rule)}</td><td>${statusPill(s.status)}${formerHostPill(s)}${d.hint ? `<span class="sub">${esc(d.hint)}</span>` : ""}</td></tr>`; }).join("")}
          </tbody></table></div>` : `<div class="empty">No skills yet.</div>`}</div>
      <div class="panel"><div class="panel-head"><h2>Entry decisions</h2><span class="muted">Set each entry's decision; edit an entry to change its stage</span></div>
        ${entries.length ? entryTable(entries, { showSkill: true, decide: true }) : `<div class="empty">No entries yet. Country Secretariats add them from their entries page.</div>`}</div>
      <div class="panel"><div class="panel-head"><h2>Event logo</h2><span class="muted">Shown at the top left of every page and on the sign-in page</span></div>
        <div class="logo-preview"><img src="${logoSrc()}" alt="Current event logo"><span>WorldSkills ASEAN 2027</span></div>
        <form class="f" data-form="logo"><div class="frow"><label class="fl">New logo <small>PNG, JPG or WEBP, up to 2 MB. Use a white or light logo with a transparent background, at least 96 px tall, as it sits on the navy bar.</small><input type="file" name="file" id="logo-file" accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" required></label></div>
          <p class="err" id="form-err" hidden></p>
          <div class="factions">${(S.settings.branding || {}).logoId ? `<button type="button" class="btn" data-act="logo-reset">Restore default logo</button>` : ""}<button class="btn primary" type="submit">Upload logo</button></div></form></div>
      <div class="grid2">
        <div class="panel"><h2>Delegation registration</h2>
          <form class="f" data-form="roles">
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
        <div class="panel"><h2>Delegations by country</h2>
          <div class="tablebox"><table><thead><tr><th>Country</th>${roles().map((r) => `<th class="num">${esc(r.name)}</th>`).join("")}<th class="num">Total</th></tr></thead><tbody>
            ${COUNTRIES.map(([c, n]) => { const mine = S.delegates.filter((d) => d.country === c); return `<tr><td>${esc(n)}</td>${roles().map((r) => { const k = mine.filter((d) => d.role === r.id).length; return `<td class="num"${k > r.max ? ' style="color:var(--bad);font-weight:700"' : ""}>${k}/${esc(r.max)}</td>`; }).join("")}<td class="num"><b>${mine.length}</b></td></tr>`; }).join("")}
          </tbody></table></div>
          <div class="muted" style="font-size:.9rem">Use "Acting for" to open a country's delegation and see names.</div></div>
      </div>
      <div class="panel"><h2>Activity log</h2>
        ${S.log.length ? `<div class="tablebox"><table><thead><tr><th>When</th><th>Who</th><th>As</th><th>What</th></tr></thead><tbody>${S.log.map((l) => `<tr><td class="num" style="white-space:nowrap">${fmtWhen(l.at)}</td><td>${esc(nameOf(l.by))}</td><td>${esc(asLabel(l.as))}</td><td><b>${esc(l.action)}</b> <span class="muted">${esc(l.detail)}</span></td></tr>`).join("")}</tbody></table></div>` : `<div class="muted">No activity yet.</div>`}</div>`;
  }

  /* ---------- modal & forms ---------- */
  function openModal(html) { const m = $("#modal"); m.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">${html}</div>`; m.hidden = false; }
  function closeModal() { const m = $("#modal"); m.hidden = true; m.innerHTML = ""; S.openSkill = null; S.pendingDel = null; if (S.deferred) setTimeout(scheduleRefresh, 0); }
  function formSheet(title, sub, body) {
    S.openSkill = null;
    openModal(`<div class="sheet-head"><div><h2>${esc(title)}</h2>${sub ? `<span style="color:var(--band-muted)">${esc(sub)}</span>` : ""}</div><button class="x" data-act="close">Close</button></div><div class="sheet-body">${body}</div>`);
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
      if (String(fd.get("password") || "").length < 10) return formErr("Use a password of at least 10 characters.");
      const ok = await hold(api("POST", "/api/auth/register", { name: v("name"), email: v("email"), password: String(fd.get("password") || ""), country: v("country") }, "Request sent to the Central Secretariat", { auth: true }));
      if (ok) startLive();
      return;
    }
    if (kind === "password") {
      if (fd.get("next") !== fd.get("again")) return formErr("The new passwords don't match.");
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
      const file = fd.get("file"); if (!file || !file.size) return formErr("Choose an image file.");
      const ext = (file.name.split(".").pop() || "").toLowerCase();
      const type = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" }[ext];
      if (!type) return formErr("Use a PNG, JPG or WEBP image.");
      if (file.size > 2 * 1024 * 1024) return formErr("The logo is over 2 MB. Export a smaller version and try again.");
      if (await hold(api("POST", `/api/branding/logo?${new URLSearchParams({ name: file.name })}`, file, "Event logo updated", { raw: true, type }))) { form.reset(); syncLogo(); }
      return;
    }
    if (kind === "settings") {
      const hosts = fd.getAll("host");
      if (v("windowStart") && v("windowEnd") && v("windowEnd") < v("windowStart")) { toast("The window must close after it opens."); return; }
      const registration = {};
      for (const st of STAGES) {
        const o = v(st + "-open"), c = v(st + "-close");
        if ((o && !c) || (!o && c)) { toast(`Set both dates for the ${st} stage, or neither.`); return; }
        if (o && c && c < o) { toast(`The ${st} stage must close after it opens.`); return; }
        registration[st] = { open: o, close: c };
      }
      await hold(api("PUT", "/api/settings", { windowStart: v("windowStart"), windowEnd: v("windowEnd"), hostCountries: hosts, registration }, "Settings saved"));
      return;
    }
    if (kind === "skill") {
      const data = { host: v("host"), name: v("name"), type: v("type"), teamSize: v("type") === "Team" ? n("teamSize") : "", status: v("status") || "Proposed", city: v("city"), venue: v("venue"),
        c1: v("c1"), c3: v("c3"), workstations: n("workstations"), min: n("min"), max: n("max"), infra: v("infra"), consumables: v("consumables"),
        techLead: v("techLead"), workshopManager: v("workshopManager"), gaps: v("gaps"), notes: v("notes") };
      if (!data.name) return formErr("Enter the skill name.");
      if (data.min !== "" && data.max !== "" && data.min > data.max) return formErr("Minimum entries can't be more than the maximum.");
      if (data.max !== "" && data.workstations !== "" && data.max > data.workstations) return formErr("Maximum entries can't be more than the workstations available.");
      if (data.c1 && data.c3 && data.c3 < data.c1) return formErr("C3 must be on or after C1.");
      if (S.isCentral) data.open = fd.get("open") === "on";
      const res = await hold(api(id ? "PUT" : "POST", id ? `/api/skills/${encodeURIComponent(id)}` : "/api/skills", data, id ? "Skill saved" : "Skill added"));
      if (res) { closeModal(); render(); if (res.note) toast("Note: " + res.note); }
      return;
    }
    if (kind === "entry") {
      const skillId = v("skillId"); if (!skillId) return formErr("Choose a skill.");
      const country = v("country");
      if (!id && S.entries.some((x) => x.skillId === skillId && x.country === country && decisionOf(x) !== "Withdrawn") && !confirmTwo(form)) return formErr("Your country already has an entry in this skill. A second entry is allowed only if the skill is below its minimum or the OCM approves it. Select Add entry again to add it anyway.");
      const body = { skillId, country, competitors: v("competitors"), expert: v("expert"), notes: v("notes") };
      if (S.isCentral && id && v("decision")) body.decision = v("decision");
      const res = await hold(api(id ? "PUT" : "POST", id ? `/api/entries/${encodeURIComponent(id)}` : "/api/entries", body, id ? "Entry saved" : "Entry added"));
      if (res) { closeModal(); render(); }
      return;
    }
    if (kind === "delegate") {
      if (!v("name")) return formErr("Enter the full name.");
      if (v("email") && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v("email"))) return formErr("Check the email address.");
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
      await hold(api("PUT", "/api/settings/delegation", { roles: out, delegationReg: { open: v("dOpen"), close: v("dClose") } }, "Delegation settings saved"));
      return;
    }
    if (kind === "host") {
      const res = await hold(api("PUT", `/api/hosts/${encodeURIComponent(id)}`, { contact: v("contact"), email: v("email"), phone: v("phone"), cities: v("cities"), announcement: v("announcement") }, "Host information saved"));
      if (res) { closeModal(); render(); }
      return;
    }
    if (kind === "upload") {
      const file = fd.get("file"); if (!file || !file.size) return formErr("Choose a file.");
      const ext = (file.name.split(".").pop() || "").toLowerCase(); const type = TYPE_BY_EXT[ext];
      if (!type) return formErr("This file type isn't supported. Save it as PDF and upload again.");
      if (file.size > 20 * 1024 * 1024) return formErr("The file is over 20 MB. Compress it or split it.");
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
  const M_REMARKS = { optional: "Optional", required_dissent: "Required when abstaining or voting against", off: "No remarks" };
  const M_SETS = { approve: { label: "Approve / Abstain / Disapprove", options: { yes: "Approve", abstain: "Abstain", no: "Disapprove" } },
    accept: { label: "Accept / Abstain / Do not accept", options: { yes: "Accept", abstain: "Abstain", no: "Do not accept" } }, none: { label: "For information (no vote)", options: {} } };
  const M = { drafts: {}, open: new Set(), editing: {}, tab: "attendance", id: null, preview: null, previewCode: "", lastOpen: undefined };
  const liveMeeting = () => S.meetings.find((m) => m.status === "live") || null;
  const canMeet = () => !!(S.me && S.me.status === "active" && (S.isCentral || member()));
  const mTime = (t) => (t ? `${String(new Date(t).getHours()).padStart(2, "0")}:${String(new Date(t).getMinutes()).padStart(2, "0")}` : "");
  const mPct = (n, d) => (d ? Math.round((n / d) * 100) : 0);
  const mStatusPill = (m) => m.status === "live" ? `<span class="pill live">In session</span>` : m.status === "closed" ? `<span class="pill">Closed</span>` : `<span class="pill info">Upcoming</span>`;
  const mWhen = (m) => [m.date, m.venue].filter(Boolean).map(esc).join(" · ");
  function mItemPill(a) {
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
    else if (open && open.choiceSet !== "none" && !me.present) card = mCardNotPresent(open);
    else if (open && open.choiceSet !== "none") card = open.myVote && !M.editing[open.id] ? mCardVoted(m, open) : mCardVote(m, open);
    else if (open) card = `<section class="focus">${mHead("Now discussing", open, true)}${open.description ? `<p class="muted">${esc(open.description)}</p>` : ""}<div class="note">No vote is needed for this item. This screen changes when voting opens.</div></section>`;
    else if (last && last.choiceSet !== "none" && (me.present || last.myVote)) card = mCardResult(m, last);
    else if (me.present) card = `<section class="focus calm"><div class="f-eyebrow">You are checked in</div><h1 class="f-title">Waiting for the next item</h1><p class="muted">Nothing needs your action right now. When the Chair opens an item, it appears here and your device will alert you.</p><div class="pulse-ring"></div></section>`;
    else card = `<section class="focus calm"><div class="f-eyebrow">${esc(m.title)}</div><h1 class="f-title">Welcome</h1><p class="muted">The meeting will begin shortly. When the Central Secretariat opens the roll call, you will be asked to confirm your attendance here.</p><div class="pulse-ring"></div></section>`;
    const step = open ? `Item ${open.no} of ${n}` : last ? `After item ${last.no} of ${n}` : `${n} agenda items`;
    const extras = [];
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
      ${a.description ? `<div class="resolution"><div class="k">Proposal</div>${esc(a.description)}</div>` : ""}
      <form class="f" data-form="m-vote" data-id="${esc(m.id)}" data-item="${esc(a.id)}">
      <div class="choices" role="radiogroup" aria-label="Your vote">${M_ORDER.map((k) => `<button type="button" role="radio" aria-checked="${d.choice === k}" class="choice ${k} ${d.choice === k ? "sel" : ""}" data-act="m-choose" data-id="${esc(a.id)}" data-choice="${k}"><span class="ic">${M_ICON[k]}</span>${esc(a.options[k])}</button>`).join("")}</div>
      ${a.remarksRule === "off" ? "" : `<label class="fl"><span id="m-rl-${esc(a.id)}">${mRemarksLabel(a, d.choice)}</span><textarea name="remarks" data-mdraft="${esc(a.id)}" maxlength="1000" placeholder="Condition, reservation or comment for the record">${esc(d.remarks)}</textarea></label>`}
      <button class="btn primary lg block" type="submit" id="m-submit-${esc(a.id)}" ${!d.choice || needReason ? "disabled" : ""}>${d.choice ? `Submit vote: ${esc(a.options[d.choice])}` : "Choose an option"}</button></form>
      <div class="filters" style="justify-content:space-between;margin-top:10px;font-size:13px;color:var(--muted)">
        <span>${set.allowChange ? "You can change your vote until voting closes." : `<b style="color:var(--warn)">A vote cannot be changed once submitted.</b>`}</span>
        ${a.voted != null ? `<span>${a.voted} of ${m.present} have voted</span>` : ""}
        ${mine ? `<button class="btn small" data-act="m-cancel-edit" data-id="${esc(a.id)}">Keep my vote</button>` : ""}</div></section>`;
  }
  function mCardVoted(m, a) {
    const v = a.myVote;
    return `<section class="focus done">${mHead("Voting is open", a, true)}
      <div class="ballot ${v.choice}"><div class="ic">${M_ICON[v.choice]}</div><div><div class="muted" style="font-size:13px">Your vote is recorded · ${mTime(v.at)}${v.by && v.by !== S.uid ? ` · by ${esc(nameOf(v.by))}` : ""}</div><div class="v">${esc(a.options[v.choice])}</div>${v.remarks ? `<div class="remark">“${esc(v.remarks)}”</div>` : ""}</div></div>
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
      ${mTally(a)}${yours}
      ${a.votes ? `<button class="btn small" style="margin-top:12px" data-act="m-toggle" data-id="${esc(a.id)}">${on ? "Hide" : "Show"} country votes and remarks</button>${on ? `<div style="margin-top:12px">${mVotesTable(m, a)}</div>` : ""}` : ""}
      <p class="muted" style="margin:14px 0 0;font-size:13px">The next item will appear here when it opens.</p></section>`;
  }

  /* central: run meetings */
  function mSelected() {
    let m = S.meetings.find((x) => x.id === M.id);
    if (!m) { m = liveMeeting() || S.meetings.find((x) => x.status === "upcoming") || S.meetings[0] || null; M.id = m ? m.id : null; }
    return m;
  }
  function viewMeetingsCentral() {
    const m = mSelected();
    const list = `<div class="filters">${S.meetings.map((x) => `<button class="chip" data-act="m-select" data-id="${esc(x.id)}" aria-pressed="${!!m && x.id === m.id}">${esc(x.title)}${x.status === "live" ? " ●" : ""}</button>`).join("")}
      <button class="btn small primary" data-act="m-new">＋ New meeting</button></div>`;
    const head = `<div class="pagehead"><div><h1>Meetings</h1><p>Organizing Committee meetings: roll call, voting on agenda items and decisions. Each member country votes once per item from its Country Secretariat accounts.</p></div></div>${list}`;
    if (!m) return head + `<div class="empty">No meetings yet. Create one to start.</div>`;
    const votable = m.agenda.filter((a) => a.choiceSet !== "none"), decided = votable.filter((a) => a.status === "closed").length;
    const open = m.agenda.find((a) => a.status === "open");
    const anyVotes = m.agenda.some((a) => a.voted);
    const ctl = [
      m.status === "upcoming" ? `<button class="btn green" data-act="m-status" data-id="${esc(m.id)}" data-status="live">▶ Start meeting</button>` : "",
      m.status === "live" ? `<button class="btn primary" data-act="m-status" data-id="${esc(m.id)}" data-status="closed">■ Close meeting</button>` : "",
      m.status === "closed" ? `<button class="btn" data-act="m-status" data-id="${esc(m.id)}" data-status="live">Reopen</button>` : "",
      `<button class="btn" data-act="m-edit" data-id="${esc(m.id)}">Edit details</button>`,
      `<a class="btn" href="#projector">Projector view ↗</a>`,
      `<a class="btn" href="/api/export/meeting-${esc(m.id)}.csv">⬇ CSV</a>`,
      anyVotes ? "" : `<button class="btn danger" data-act="m-delete" data-id="${esc(m.id)}">Delete</button>`].join(" ");
    const tabs = [["attendance", "Attendance", `${m.present}/${m.total}`], ["agenda", "Agenda & voting", m.agenda.length], ["country", "Country screen", ""], ["results", "Results", ""]];
    const body = { attendance: mAttendance, agenda: mAgenda, country: mCountryScreen, results: mResults }[M.tab] || mAttendance;
    return `${head}
      <div class="panel"><div class="panel-head"><div><h2 style="font-size:20px">${esc(m.title)} ${mStatusPill(m)}</h2>${mWhen(m) ? `<div class="muted">${mWhen(m)}</div>` : ""}</div><div class="factions">${ctl}</div></div></div>
      <div class="stats">
        <div class="stat"><b class="num">${m.present}<small class="muted" style="font-size:14px"> / ${m.total}</small></b><span>Present</span></div>
        <div class="stat"><b style="color:${m.quorumMet ? "var(--good)" : "var(--warn)"}">${m.quorumMet ? "Met" : "Not yet"}</b><span>Quorum (${m.quorum})</span></div>
        <div class="stat"><b class="num">${decided}<small class="muted" style="font-size:14px"> / ${votable.length}</small></b><span>Items decided</span></div>
        <div class="stat"><b style="font-size:16px;line-height:1.35;margin-top:6px">${open ? `Item ${open.no}: ${esc(open.title)}` : `<span class="muted">No item open</span>`}</b><span>Now</span></div></div>
      <nav class="subtabs">${tabs.map(([k, l, c]) => `<button data-act="m-tab" data-id="${k}" aria-current="${M.tab === k}">${l}${c !== "" ? ` <span class="pill" style="margin-left:4px">${c}</span>` : ""}</button>`).join("")}</nav>
      ${m.status !== "live" && M.tab !== "results" ? `<div class="note warn">${m.status === "upcoming" ? "This meeting has not started. Prepare the agenda, then press <b>Start meeting</b> to open it to countries." : "This meeting is closed. Reopen it to make changes to attendance or voting."}</div>` : ""}
      ${body(m)}`;
  }
  function mAttendance(m) {
    const cards = COUNTRIES.map(([c, n]) => { const at = m.attendance[c] || {};
      return `<div class="ccard ${at.present ? "present" : ""}">${flagImg(c, "lg")}<div style="flex:1;min-width:0"><b>${esc(n)}</b>
        <div style="font-size:13px;margin-top:2px"><span class="dot ${at.present ? "on" : ""}"></span> ${at.present ? `Present · ${mTime(at.at)}` : "Not checked in"}</div>
        ${at.delegate ? `<div style="font-size:13px;margin-top:4px"><b>${esc(at.delegate)}</b>${at.position ? `<span class="muted"> · ${esc(at.position)}</span>` : ""}</div>${at.markedBy === "central" ? `<div class="muted" style="font-size:12px">marked by Central</div>` : ""}` : ""}
        <div class="filters" style="margin-top:10px;gap:6px">${at.present ? `<button class="btn small" data-act="m-mark" data-id="${c}" data-present="0">Mark absent</button>` : `<button class="btn small green" data-act="m-mark" data-id="${c}" data-present="1">Mark present</button>`}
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
      const votable = a.choiceSet !== "none", live = m.status === "live";
      let ctl = "";
      if (a.status === "pending" && live) ctl = `<button class="btn small green" data-act="m-item-status" data-id="${esc(a.id)}" data-status="open">${votable ? "▶ Open voting" : "▶ Start item"}</button>`;
      if (a.status === "open") ctl = `<button class="btn small primary" data-act="m-item-status" data-id="${esc(a.id)}" data-status="closed">■ ${votable ? "Close voting" : "Mark done"}</button>`;
      if (a.status === "closed" && live) ctl = `<button class="btn small" data-act="m-item-status" data-id="${esc(a.id)}" data-status="open">Reopen</button>`;
      ctl += ` <button class="icon-btn" title="Move up" data-act="m-move" data-id="${esc(a.id)}" data-dir="up" ${i === 0 ? "disabled" : ""}>↑</button>
        <button class="icon-btn" title="Move down" data-act="m-move" data-id="${esc(a.id)}" data-dir="down" ${i === m.agenda.length - 1 ? "disabled" : ""}>↓</button>
        <button class="icon-btn" title="Edit" data-act="m-item-edit" data-id="${esc(a.id)}">✎</button>
        ${a.voted ? "" : `<button class="icon-btn" title="Delete" data-act="m-item-delete" data-id="${esc(a.id)}">🗑</button>`}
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
      <button class="btn primary" data-act="m-item-new">＋ Add agenda item</button></div>${items || `<div class="empty">No agenda items yet.</div>`}`;
  }
  function mResults(m) {
    const rows = m.agenda.filter((a) => a.choiceSet !== "none").map((a) => { const t = a.tally, sum = t.yes + t.abstain + t.no, on = M.open.has("r-" + a.id);
      return `<tr><td class="num"><b>${a.no}</b></td><td><b>${esc(a.title)}</b><span class="sub">${esc(M_ORDER.map((k) => a.options[k]).join(" / "))}</span></td><td>${mItemPill(a)}</td>
        <td class="num" style="color:var(--good);font-weight:700">${t.yes}</td><td class="num" style="color:var(--abs);font-weight:700">${t.abstain}</td><td class="num" style="color:var(--bad);font-weight:700">${t.no}</td>
        <td><div class="stackbar"><i class="y" style="width:${mPct(t.yes, sum)}%"></i><i class="a" style="width:${mPct(t.abstain, sum)}%"></i><i class="n" style="width:${mPct(t.no, sum)}%"></i></div></td>
        <td><button class="btn small" data-act="m-toggle" data-id="r-${esc(a.id)}">${on ? "Hide" : "Details"}</button></td></tr>
        ${on ? `<tr><td></td><td colspan="7">${mVotesTable(m, a)}</td></tr>` : ""}`; }).join("");
    return `<div class="panel"><div class="panel-head"><h2>Voting results</h2><div class="factions"><a class="btn small" href="/api/export/meeting-${esc(m.id)}.csv">⬇ Export CSV</a><button class="btn small" data-act="m-print">Print</button></div></div>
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
  function viewProjector() {
    const m = S.isCentral ? (liveMeeting() || mSelected()) : null;
    if (!m) return `<div class="empty">No meeting to show.</div>`;
    const votable = m.agenda.filter((a) => a.choiceSet !== "none");
    const a = m.agenda.find((x) => x.status === "open") || [...votable].reverse().find((x) => x.status === "closed");
    const head = `<div class="hd"><img src="${logoSrc()}" alt=""><div><div class="sub">WorldSkills ASEAN Special Edition 2027</div><div style="font-size:22px;font-weight:700">${esc(m.title)}</div></div>
      <span class="spacer"></span><div style="text-align:right"><div style="font-size:34px;font-weight:800">${m.present}/${m.total}</div><div class="sub" style="font-size:15px">present · quorum ${m.quorumMet ? "met" : "not met"}</div></div>
      <a class="exit" href="#meetings" style="margin-left:14px;text-decoration:none">Exit</a></div>`;
    if (!a) return `<div class="projector">${head}<div><div class="sub">Roll call</div><h1>${m.attendanceOpen ? "Delegations, please confirm your attendance" : "Waiting for the next agenda item"}</h1></div>
      <div class="rgrid">${COUNTRIES.map(([c, n]) => { const at = m.attendance[c] || {};
        return `<div class="rg ${at.present ? "present" : "absent"}">${flagImg(c, "pj")}<div class="pw"><b>${esc(n)}</b>${at.delegate ? `<span class="rep">${esc(at.delegate)}</span>` : ""}${at.position ? `<span class="pos">${esc(at.position)}</span>` : ""}<span class="st">${at.present ? "✓ Present" : "Not checked in"}</span></div></div>`; }).join("")}</div></div>`;
    const closed = a.status === "closed";
    const grid = COUNTRIES.map(([c, n]) => { const v = a.votes[c], at = m.attendance[c] || {};
      return `<div class="vg ${!at.present && !v ? "absent" : v ? (closed ? v.choice : "done") : ""}" title="${esc(n)}">${flagImg(c, "sm")}<span class="pw"><b>${c}</b>${at.delegate ? `<small>${esc(at.delegate)}</small>` : ""}</span><span class="ic">${v ? (closed ? M_ICON[v.choice] : "✓") : at.present ? "…" : "—"}</span></div>`; }).join("");
    const boxes = closed ? `<div class="big">${M_ORDER.map((k) => `<div class="box ${k}"><div class="n">${a.tally[k]}</div><div class="l">${esc(a.options[k])}</div></div>`).join("")}</div>${a.decision ? `<div style="font-size:30px;font-weight:800">Decision: ${M_DECISION[a.decision]}</div>` : ""}`
      : `<div class="big"><div class="box" style="grid-column:span 3"><div class="n">${a.voted}<span style="font-size:40px;opacity:.6"> / ${m.present}</span></div><div class="l">votes received. Results are shown when voting closes.</div></div></div>`;
    return `<div class="projector">${head}<div><div class="sub">Agenda item ${a.no} · ${closed ? "Voting closed" : `<span style="color:#4ade80">● Voting open</span>`}</div><h1>${esc(a.title)}</h1></div>${boxes}<div class="vgrid">${grid}</div></div>`;
  }
  function mItemForm(m, a) {
    const cs = a ? a.choiceSet : "approve", locked = a && a.voted;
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
  function mMeetingForm(m) {
    formSheet(m ? "Edit meeting" : "New meeting", m ? m.title : "Organizing Committee", `<form class="f" data-form="m-meeting" data-id="${m ? esc(m.id) : ""}">
      <label class="fl">Title<input type="text" name="title" required maxlength="160" value="${esc(m ? m.title : "")}" placeholder="e.g. 2nd Organizing Committee Meeting"></label>
      <div class="frow"><label class="fl">Date<input type="text" name="date" maxlength="80" value="${esc(m ? m.date : "")}" placeholder="e.g. 15 January 2027"></label>
        <label class="fl">Venue<input type="text" name="venue" maxlength="120" value="${esc(m ? m.venue : "")}" placeholder="City or online"></label></div>
      <p class="err" id="form-err" hidden></p>
      <div class="factions"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary" type="submit">${m ? "Save" : "Create meeting"}</button></div></form>`);
  }
  function mAlert() {
    if (!S.me || S.isCentral) return;
    const m = liveMeeting(), a = m && m.agenda.find((x) => x.id === m.focus.openId);
    const needs = !!(a && a.choiceSet !== "none" && ((m.attendance || {})[m.me] || {}).present && !a.myVote);
    document.title = needs ? `● Vote now: item ${a.no}` : "ASEAN 2027 Skills Registry";
    const id = a ? a.id : null;
    if (M.lastOpen !== undefined && id && id !== M.lastOpen && needs) {
      try { navigator.vibrate && navigator.vibrate([120, 60, 120]); } catch (e) {}
      try { const ctx = new (window.AudioContext || window.webkitAudioContext)();
        [660, 880].forEach((f, i) => { const o = ctx.createOscillator(), g = ctx.createGain(), t0 = ctx.currentTime + i * 0.18; o.frequency.value = f; g.gain.setValueAtTime(0.08, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16); o.connect(g).connect(ctx.destination); o.start(t0); o.stop(t0 + 0.17); }); } catch (e) {}
      if (S.view === "meetings") window.scrollTo(0, 0); else toast(`Voting is open on item ${a.no}. Open the Meetings tab.`);
    }
    M.lastOpen = id;
  }
  async function meetingAct(t, a, id) {
    const m = S.isCentral ? mSelected() : liveMeeting();
    const mid = m ? encodeURIComponent(m.id) : "";
    const iurl = (x) => `/api/meetings/${mid}/agenda/${encodeURIComponent(x)}`;
    if (a === "m-toggle") { M.open.has(id) ? M.open.delete(id) : M.open.add(id); render(true); }
    else if (a === "m-choose") { const d = M.drafts[id]; if (d) { d.choice = t.dataset.choice; render(true); } }
    else if (a === "m-edit-vote") { M.editing[id] = true; delete M.drafts[id]; render(true); }
    else if (a === "m-cancel-edit") { M.editing[id] = false; delete M.drafts[id]; render(true); }
    else if (a === "m-select") { M.id = id; M.preview = null; render(true); if (M.tab === "country") mLoadPreview(); }
    else if (a === "m-tab") { M.tab = id; render(true); if (id === "country") mLoadPreview(); }
    else if (a === "m-new") mMeetingForm(null);
    else if (a === "m-edit") mMeetingForm(m);
    else if (a === "m-delete") { if (!confirm(`Delete “${m.title}”? This cannot be undone.`)) return; if (await api("DELETE", `/api/meetings/${mid}`, undefined, "Meeting deleted")) M.id = null; render(true); }
    else if (a === "m-status") {
      const s = t.dataset.status, msg = s === "live" ? "Meeting started" : "Meeting closed";
      if (s === "closed" && !confirm(`Close “${m.title}”? Any open item is closed and the roll call ends.`)) return;
      await api("PUT", `/api/meetings/${mid}`, { status: s }, msg);
    }
    else if (a === "m-mark") await api("POST", `/api/meetings/${mid}/attendance/${id}`, { present: t.dataset.present === "1" });
    else if (a === "m-delegate") { const at = m.attendance[id] || {};
      formSheet(`${countryName(id)}: representative and flag`, `${m.title} · shown on the projector`, `<form class="f" data-form="m-delegate" data-id="${esc(m.id)}" data-item="${id}">
        <label class="fl">Name of representative<input type="text" name="delegate" maxlength="100" value="${esc(at.delegate || "")}"></label>
        <label class="fl">Position <small>optional, e.g. Official Delegate</small><input type="text" name="position" maxlength="80" value="${esc(at.position || "")}"></label>
        <div class="fl">Flag <small>used for every meeting</small>
          <div class="flagrow">${flagOf(id) ? `<img class="flag xl" src="${flagSrc(id)}" alt="Current flag"><button type="button" class="btn small danger" data-act="m-flag-del" data-id="${id}">Remove flag</button>` : `<span class="cc lg">${esc(id)}</span><span class="muted" style="font-size:13px">No flag yet. The country code is shown instead.</span>`}</div>
          <input type="file" name="flag" accept=".svg,.png,.jpg,.jpeg,.webp,image/svg+xml,image/png,image/jpeg,image/webp" aria-label="Upload flag"><small class="muted" style="display:block;margin-top:4px">SVG, PNG, JPG or WEBP, up to 1 MB. A 3:2 image without a border looks best.</small></div>
        <p class="err" id="form-err" hidden></p><div class="factions"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary" type="submit">Save</button></div></form>`); }
    else if (a === "m-flag-del") { if (!confirmOnce("Confirm remove")) return; if (await api("DELETE", `/api/flags/${id}`, undefined, "Flag removed")) { closeModal(); render(true); } }
    else if (a === "m-reset-att") { if (!confirm("Mark every country absent?")) return; await api("POST", `/api/meetings/${mid}/attendance-reset`, {}, "Attendance reset"); }
    else if (a === "m-item-new") mItemForm(m, null);
    else if (a === "m-item-edit") mItemForm(m, m.agenda.find((x) => x.id === id));
    else if (a === "m-item-delete") { if (!confirm("Delete this agenda item?")) return; await api("DELETE", iurl(id), undefined, "Item deleted"); }
    else if (a === "m-move") await api("POST", `${iurl(id)}/move`, { dir: t.dataset.dir });
    else if (a === "m-item-status") {
      const it = m.agenda.find((x) => x.id === id), s = t.dataset.status;
      if (s === "closed" && it.choiceSet !== "none" && it.voted < m.present && !confirm(`${m.present - it.voted} present countries have not voted. Close voting anyway?`)) return;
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
      if (m && !m.settings.allowChange && !confirm(`Submit “${it.options[d.choice]}”? You cannot change it afterwards.`)) return;
      const ok = await api("POST", `/api/meetings/${mid}/agenda/${encodeURIComponent(item)}/vote`, { choice: d.choice, remarks: d.remarks }, "Vote recorded");
      if (ok) { M.editing[item] = false; delete M.drafts[item]; render(true); }
      return;
    }
    if (kind === "m-notice") return api("PUT", `/api/meetings/${mid}`, { notice: v("notice") }, v("notice") ? "Notice sent" : "Notice cleared");
    if (kind === "m-meeting") {
      const body = { title: v("title"), date: v("date"), venue: v("venue") };
      const r = form.dataset.id ? await api("PUT", `/api/meetings/${mid}`, body, "Meeting saved") : await api("POST", "/api/meetings", body, "Meeting created");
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
      const body = { title: v("title"), description: v("description"), remarksRule: v("remarksRule") };
      if (fd.has("choiceSet")) body.choiceSet = v("choiceSet");
      if (fd.has("label_yes")) body.labels = { yes: v("label_yes"), abstain: v("label_abstain"), no: v("label_no") };
      const r = item ? await api("PUT", `/api/meetings/${mid}/agenda/${encodeURIComponent(item)}`, body, "Item saved") : await api("POST", `/api/meetings/${mid}/agenda`, body, "Item added");
      if (r) { closeModal(); render(true); }
    }
  }
  async function meetingChange(t, k) {
    const m = mSelected(); if (!m) return;
    const mid = encodeURIComponent(m.id);
    if (k === "m-attendance") await api("PUT", `/api/meetings/${mid}`, { attendanceOpen: t.checked }, t.checked ? "Roll call opened" : "Roll call closed");
    else if (k === "m-setting") await api("PUT", `/api/meetings/${mid}`, { settings: { [t.dataset.id]: t.type === "checkbox" ? t.checked : t.value } }, "Country screens updated");
    else if (k === "m-decision") await api("POST", `/api/meetings/${mid}/agenda/${encodeURIComponent(t.dataset.id)}/decision`, { decision: t.value }, "Decision recorded");
    else if (k === "m-preview") { M.previewCode = t.value; mLoadPreview(); }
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
    else if (a === "auth-switch") { S.authView = S.authView === "signup" ? "login" : "signup"; render(); }
    else if (a === "logout") { await api("POST", "/api/auth/logout", {}, "", { noRefresh: true, auth: true }); stopLive(); S.me = null; S.actingAs = ""; S.newPw = null; S.pwPrompted = false; closeModal(); location.hash = ""; render(); }
    else if (a === "password") passwordForm(false);
    else if (a === "logo-reset") { if (!confirmOnce("Confirm restore")) return; if (await api("DELETE", "/api/branding/logo", undefined, "Default logo restored")) { S.logoBust = Date.now(); syncLogo(); render(); } }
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
    else if (a === "del-delegate") { if (!confirmOnce("Confirm remove")) return; await api("DELETE", `/api/delegates/${encodeURIComponent(id)}`, undefined, "Removed"); }
    else if (a === "withdraw") { if (!confirmOnce("Confirm withdraw")) return; await api("POST", `/api/entries/${encodeURIComponent(id)}/withdraw`, {}, "Entry withdrawn"); }
    else if (a === "edit-host") hostForm(myCountry());
    else if (a === "upload") uploadForm(t.dataset.scope, id);
    else if (a === "doc-del") { S.pendingDel = t.dataset.key; const sc = t.dataset.key.split("|"); if (sc[0] === "entry") entryDocsSheet(sc[1]); else render(true); }
    else if (a === "doc-del-cancel") { const k = S.pendingDel || ""; S.pendingDel = null; const sc = k.split("|"); if (sc[0] === "entry") entryDocsSheet(sc[1]); else render(true); }
    else if (a === "doc-del-confirm") removeDoc(t.dataset.key);
    else if (a === "user-approve") await api("PUT", `/api/users/${encodeURIComponent(id)}`, { status: "active" }, "Account approved");
    else if (a === "user-toggle") { const u = S.users.find((x) => x.id === id); if (!u) return; await api("PUT", `/api/users/${encodeURIComponent(id)}`, { status: u.status === "disabled" ? "active" : "disabled" }, u.status === "disabled" ? "Account enabled" : "Account disabled"); }
    else if (a === "user-reset") { if (!confirmOnce("Confirm reset")) return; const u = S.users.find((x) => x.id === id); const res = await api("POST", `/api/users/${encodeURIComponent(id)}/reset-password`, {}, "Password reset"); if (res) { S.newPw = { name: u ? u.name : "this account", password: res.password }; render(); } }
    else if (a === "user-delete") { if (!confirmOnce("Confirm")) return; await api("DELETE", `/api/users/${encodeURIComponent(id)}`, undefined, "Account removed"); }
    else if (a === "copy-pw") {
      const el = $("#new-pw"); if (!el) return;
      try { await navigator.clipboard.writeText(el.textContent); toast("Copied"); }
      catch (e) { const r = document.createRange(); r.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(r); toast("Selected. Press Ctrl+C to copy."); }
    }
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && !$("#modal").hidden) { closeModal(); render(); }
    if ((ev.key === "Enter" || ev.key === " ") && ev.target.matches("tr[data-act]")) { ev.preventDefault(); ev.target.click(); }
  });
  document.addEventListener("submit", (ev) => { const f = ev.target.closest("form[data-form]"); if (!f) return; ev.preventDefault(); onSubmit(f); });
  document.addEventListener("change", async (ev) => {
    const t = ev.target; const k = t.dataset && t.dataset.change; if (!k) return;
    if (k.startsWith("m-")) return meetingChange(t, k);
    if (k === "acting") { S.actingAs = t.value; try { localStorage.setItem("ws27-acting", S.actingAs); } catch (e) {} render(); }
    else if (k === "f-status") { S.filter.status = t.value; $("#skill-list").innerHTML = skillRows(); }
    else if (k === "decision") { const e = S.entries.find((x) => x.id === t.dataset.id); if (!e || decisionOf(e) === t.value) return;
      if (!(await api("POST", `/api/entries/${encodeURIComponent(e.id)}/decision`, { decision: t.value }, `Decision set to ${t.value}`))) t.value = decisionOf(e); }
    else if (k === "user-role") { const val = t.value;
      await api("PUT", `/api/users/${encodeURIComponent(t.dataset.id)}`, val === "CENTRAL" ? { role: "central" } : { role: "country", country: val }, "Role updated"); }
  });
  document.addEventListener("input", (ev) => {
    const t = ev.target;
    if (t.dataset && t.dataset.mdraft) return meetingInput(t);
    if (t.id === "f-q") { S.filter.q = t.value; $("#skill-list").innerHTML = skillRows(); }
  });
  window.addEventListener("hashchange", () => { S.view = (location.hash || "#skills").slice(1); closeModal(); render(true); window.scrollTo(0, 0); });
  S.view = (location.hash || "#skills").slice(1);

  /* ---------- boot ---------- */
  document.addEventListener("focusout", () => setTimeout(() => { if (S.deferred && !busyTyping() && $("#modal").hidden) scheduleRefresh(); }, 60));
  setInterval(() => { if (S.me && document.visibilityState === "visible") scheduleRefresh(); }, 10 * 60 * 1000);
  render();
  refresh().then(() => startLive());
})();
