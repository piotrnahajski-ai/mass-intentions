/* Mass Intentions — single-page app (no build step, runs on GitHub Pages) */
(function () {
  "use strict";
  const C = window.APP_CONFIG;
  const DB_KEY = "massIntentions.db.v1";
  const SESSION_KEY = "massIntentions.user";
  const CART_KEY = "massIntentions.cart";

  /* ------------------------------------------------------------------ utils */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const uid = (p) => p + "_" + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
  const ref = () => "MI-" + Math.random().toString(36).slice(2, 8).toUpperCase();
  const money = (n) => "£" + Number(n || 0).toFixed(2);
  const pad = (n) => String(n).padStart(2, "0");
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const todayStr = () => ymd(new Date());
  const mondayOf = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
  const fmtLong = (s) => parse(s).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const fmtShort = (s) => parse(s).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  const fmtMonth = (d) => d.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  const fmtTime = (t) => { const [h, m] = t.split(":").map(Number); return `${((h + 11) % 12) + 1}.${pad(m)}${h >= 12 ? "pm" : "am"}`; };
  const fmtDateTime = (iso) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
  const phoneOk = (p) => p.replace(/[^\d]/g, "").length >= 10;

  /* Small synchronous SHA-256 (passwords are stored salted + hashed, never in plain text) */
  function sha256(str) {
    const ascii = unescape(encodeURIComponent(str));
    const rr = (v, a) => (v >>> a) | (v << (32 - a));
    const maxWord = 2 ** 32; const words = []; const bitLen = ascii.length * 8;
    const hash = []; const k = []; let pc = 0; const comp = {};
    for (let c = 2; pc < 64; c++) {
      if (!comp[c]) { for (let i = 0; i < 313; i += c) comp[i] = c; hash[pc] = (Math.pow(c, 0.5) * maxWord) | 0; k[pc++] = (Math.pow(c, 1 / 3) * maxWord) | 0; }
    }
    let s = ascii + "\x80"; while (s.length % 64 - 56) s += "\x00";
    for (let i = 0; i < s.length; i++) words[i >> 2] |= s.charCodeAt(i) << ((3 - i) % 4) * 8;
    words[words.length] = (bitLen / maxWord) | 0; words[words.length] = bitLen;
    let H = hash.slice(0, 8);
    for (let j = 0; j < words.length;) {
      const w = words.slice(j, (j += 16)); const old = H; H = H.slice(0, 8);
      for (let i = 0; i < 64; i++) {
        const w15 = w[i - 15], w2 = w[i - 2], a = H[0], e = H[4];
        const t1 = H[7] + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & H[5]) ^ (~e & H[6])) + k[i] +
          (w[i] = i < 16 ? w[i] : (w[i - 16] + (rr(w15, 7) ^ rr(w15, 18) ^ (w15 >>> 3)) + w[i - 7] + (rr(w2, 17) ^ rr(w2, 19) ^ (w2 >>> 10))) | 0);
        const t2 = (rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & H[1]) ^ (a & H[2]) ^ (H[1] & H[2]));
        H = [(t1 + t2) | 0].concat(H); H[4] = (H[4] + t1) | 0;
      }
      for (let i = 0; i < 8; i++) H[i] = (H[i] + old[i]) | 0;
    }
    let out = ""; for (let i = 0; i < 8; i++) for (let j = 3; j + 1; j--) { const b = (H[i] >> (j * 8)) & 255; out += (b < 16 ? "0" : "") + b.toString(16); }
    return out;
  }
  const hashPw = (pw, salt) => sha256(salt + ":" + pw);
  const newSalt = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
  window.__sha256 = sha256; // exposed for testing

  /* --------------------------------------------------------------- database */
  let db;
  function save() { localStorage.setItem(DB_KEY, JSON.stringify(db)); }
  function load() {
    try { db = JSON.parse(localStorage.getItem(DB_KEY)); } catch (e) { db = null; }
    if (!db || !db.masses) { db = seed(); save(); }
  }

  function makeUser(username, name, role, password) {
    const salt = newSalt();
    return { id: uid("u"), username, name, role, salt, hash: hashPw(password, salt), createdAt: new Date().toISOString() };
  }

  function seed() {
    let r = 20251205; const rnd = () => ((r = (r * 1103515245 + 12345) % 2147483648) / 2147483648);
    const pick = (a) => a[Math.floor(rnd() * a.length)];
    const churches = [
      { id: "ch_peter", name: "St Peter's, Winchester", active: true },
      { id: "ch_stephen", name: "St Stephen's, Winchester", active: true },
      { id: "ch_gregory", name: "St Gregory the Great, Alresford", active: true },
      { id: "ch_thomas", name: "St Thomas More's, Stockbridge", active: true },
    ];
    const priests = [
      { id: "pr_1", name: "Fr Michael Rowe", active: true },
      { id: "pr_2", name: "Fr Peter Adeyemi", active: true },
      { id: "pr_3", name: "Fr Joseph Clarke", active: true },
    ];
    const P = ["pr_1", "pr_2", "pr_3"];
    const pattern = {
      0: [["08:00", "ch_peter", 0], ["09:00", "ch_thomas", 2], ["09:30", "ch_stephen", 1], ["10:30", "ch_peter", 0], ["11:00", "ch_gregory", 2], ["17:30", "ch_peter", 1]],
      1: [["10:00", "ch_peter", 0]],
      2: [["10:00", "ch_peter", 1], ["19:00", "ch_stephen", 2]],
      3: [["10:00", "ch_peter", 0], ["10:00", "ch_gregory", 2]],
      4: [["10:00", "ch_peter", 1]],
      5: [["10:00", "ch_peter", 0], ["12:15", "ch_stephen", 1]],
      6: [["10:00", "ch_peter", 2], ["17:30", "ch_peter", 0]],
    };
    const masses = [];
    const start = addDays(new Date(), -80), end = addDays(new Date(), 100);
    for (let d = new Date(start); d <= end; d = addDays(d, 1)) {
      for (const [time, churchId, pi] of pattern[d.getDay()]) {
        masses.push({ id: uid("m"), date: ymd(d), time, churchId, priestId: P[pi], notes: "" });
      }
    }
    const intentions = [
      ["rip", "Margaret O'Brien"], ["rip", "John & Mary Fitzgerald"], ["living", "the Kowalski family"], ["thanks", "a safe recovery"],
      ["rip", "Patrick Doyle"], ["special", "Peace in the Holy Land"], ["living", "Anne Hughes on her 80th birthday"], ["rip", "Teresa Santos"],
      ["rip", "deceased members of the Clarke family"], ["special", "the Holy Souls in Purgatory"], ["thanks", "50 years of marriage"],
      ["rip", "Bernard Walsh"], ["living", "Fr Tom's ministry"], ["rip", "Rose Mbeki"], ["special", "vocations to the priesthood"],
    ];
    const people = [["Catherine Moore", "c.moore"], ["David Okafor", "d.okafor"], ["Siobhan Kelly", "skelly"], ["Tomasz Nowak", "tnowak"],
      ["Helen Barker", "hbarker"], ["Joseph Pereira", "jpereira"], ["Ruth Andrews", "randrews"], ["Michael Byrne", "mbyrne"]];
    const bookings = [];
    const today = todayStr();
    for (const m of masses) {
      const past = m.date < today;
      if (rnd() < (past ? 0.55 : 0.2)) {
        const [type, intention] = pick(intentions); const [name, em] = pick(people);
        const fee = pick([10, 10, 10, 10, 10, 15, 20, 20, 25, 50]);
        let paid = addDays(parse(m.date), -Math.floor(rnd() * 25 + 2)); paid.setHours(9 + Math.floor(rnd() * 9), Math.floor(rnd() * 60));
        if (paid > new Date()) paid = addDays(new Date(), -1);
        const office = rnd() < 0.25;
        bookings.push({
          id: uid("b"), ref: ref(), orderId: uid("o"), massId: m.id, type, intention, name, email: em + "@example.com",
          phone: "07700 900" + String(Math.floor(rnd() * 900) + 100), fee, status: "paid", source: office ? "office" : "online",
          method: office ? pick(["Cash", "Cheque", "Card (office)"]) : "Card (online)", paidAt: paid.toISOString(), createdAt: paid.toISOString(),
        });
      }
    }
    const users = [
      makeUser("admin", "Parish Administrator", "office", "admin123"),
      makeUser("office", "Parish Office", "office", "office123"),
      makeUser("priest", "Fr Michael Rowe", "priest", "priest123"),
    ];
    return { version: 1, churches, priests, masses, bookings, users, outbox: [] };
  }

  const churchName = (id) => (db.churches.find((c) => c.id === id) || {}).name || "—";
  const priestName = (id) => (db.priests.find((p) => p.id === id) || {}).name || "To be confirmed";
  const massById = (id) => db.masses.find((m) => m.id === id);
  const activeBookings = (massId) => db.bookings.filter((b) => b.massId === massId && b.status !== "cancelled");
  const massesOn = (date) => db.masses.filter((m) => m.date === date).sort((a, b) => a.time.localeCompare(b.time) || churchName(a.churchId).localeCompare(churchName(b.churchId)));
  const sortMasses = (arr) => arr.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const cutoffDate = () => ymd(addDays(new Date(), C.minNoticeDays));

  const TYPES = {
    rip: { label: "For the repose of the soul of", show: (t) => `${t} (RIP)` },
    living: { label: "For the intentions of (living)", show: (t) => `For the intentions of ${t}` },
    thanks: { label: "In thanksgiving for", show: (t) => `In thanksgiving for ${t}` },
    special: { label: "Special intention", show: (t) => `Special intention: ${t}` },
  };
  const intentionText = (b) => (TYPES[b.type] || TYPES.special).show(b.intention);
  const massLabel = (m) => `${fmtLong(m.date)}, ${fmtTime(m.time)} — ${churchName(m.churchId)}`;

  /* ------------------------------------------------------------------ state */
  const state = {
    calMonth: (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); })(),
    cart: [], contact: null, draft: null, lastOrder: null,
    reportTab: "list", schedWeek: mondayOf(new Date()),
  };
  try { const saved = JSON.parse(sessionStorage.getItem(CART_KEY)); if (saved) { state.cart = saved.cart || []; state.contact = saved.contact || null; } } catch (e) {}
  const saveCart = () => sessionStorage.setItem(CART_KEY, JSON.stringify({ cart: state.cart, contact: state.contact }));

  function bookable(m, { ignoreCart = false } = {}) {
    if (m.date < cutoffDate()) return false;
    const inCart = ignoreCart ? 0 : state.cart.filter((c) => c.massId === m.id).length;
    return activeBookings(m.id).length + inCart < C.intentionsPerMass;
  }

  /* ------------------------------------------------------------------- auth */
  const currentUser = () => db.users.find((u) => u.id === sessionStorage.getItem(SESSION_KEY)) || null;
  const canEdit = () => (currentUser() || {}).role === "office";

  /* --------------------------------------------------------------------- UI */
  const app = $("#app");
  function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("show"), 2800); }
  function openModal(html, opts = {}) {
    $("#modal-body").innerHTML = html;
    $(".modal").classList.toggle("wide", !!opts.wide);
    $("#modal-root").hidden = false;
    document.body.style.overflow = "hidden";
    const f = $("#modal-body input:not([type=hidden]), #modal-body select, #modal-body textarea, #modal-body button");
    if (f) setTimeout(() => f.focus(), 30);
  }
  function closeModal() { $("#modal-root").hidden = true; document.body.style.overflow = ""; }
  $("#modal-root").addEventListener("click", (e) => { if (e.target.closest("[data-close]")) closeModal(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#modal-root").hidden) closeModal(); });

  const opts = (list, sel, { includeInactive = false } = {}) => list.filter((x) => x.active !== false || includeInactive || x.id === sel)
    .map((x) => `<option value="${x.id}" ${x.id === sel ? "selected" : ""}>${esc(x.name)}</option>`).join("");

  function renderChrome() {
    $("#diocese-line").textContent = C.dioceseLine;
    $("#main-site-link").href = C.mainWebsite;
    $("#brand-name").textContent = C.parishShortName;
    $("#footer-parish").textContent = C.parishName;
    $("#footer-address").textContent = C.address;
    $("#footer-phone").textContent = C.officePhone;
    $("#footer-email").textContent = C.officeEmail; $("#footer-email").href = "mailto:" + C.officeEmail;
    $("#footer-diocese").textContent = C.dioceseLine;
    $("#year").textContent = new Date().getFullYear();
    $("#demo-banner").hidden = !C.demoMode;
  }

  function renderNav(path) {
    const u = currentUser();
    const link = (href, text) => `<a href="#${href}" class="${path === href ? "active" : ""}">${text}</a>`;
    let html = link("/", "Book a Mass");
    if (u) {
      html += link("/staff", "Calendar");
      if (canEdit()) html += link("/staff/schedule", "Schedule");
      html += link("/staff/reports", "Reports");
      if (canEdit()) html += link("/staff/users", "Users") + link("/staff/emails", "Email log");
      html += link("/staff/account", "Account");
      html += `<span class="who">${esc(u.name)} · ${u.role === "office" ? "Office" : "Clergy (view only)"}</span><a href="#/logout">Log out</a>`;
    } else html += link("/staff", "Staff login");
    $("#main-nav").innerHTML = html;
  }

  function renderCartBar(path) {
    const bar = $("#cart-bar");
    if (!state.cart.length || path !== "/") { bar.hidden = true; return; }
    const n = state.cart.length;
    bar.innerHTML = `<span>You have <b>${n}</b> Mass intention${n > 1 ? "s" : ""} ready to confirm.</span>
      <a class="btn gold sm" href="#/checkout">Continue to offering &amp; payment →</a>`;
    bar.hidden = false;
  }

  /* ----------------------------------------------------------------- router */
  const routes = {
    "/": viewHome, "/checkout": viewCheckout, "/payment": viewPayment, "/thanks": viewThanks,
    "/staff": viewStaffCalendar, "/staff/schedule": viewSchedule, "/staff/reports": viewReports,
    "/staff/users": viewUsers, "/staff/emails": viewEmails, "/staff/account": viewAccount,
  };
  const officeOnly = ["/staff/schedule", "/staff/users", "/staff/emails"];
  let lastPath = null;

  function render() {
    let path = location.hash.replace(/^#/, "") || "/";
    if (path === "/logout") { sessionStorage.removeItem(SESSION_KEY); toast("You have been logged out."); location.hash = "#/staff"; return; }
    if (!routes[path]) path = "/";
    closeModal();
    renderNav(path);
    if (path.startsWith("/staff") && !currentUser()) { viewLogin(path); }
    else if (officeOnly.includes(path) && !canEdit()) { app.innerHTML = `<div class="panel"><h2>Office staff only</h2><p>This page is for parish office staff. You have view-only access.</p><a class="btn" href="#/staff">Back to calendar</a></div>`; }
    else routes[path]();
    renderCartBar(path);
    if (path !== lastPath) { window.scrollTo(0, 0); lastPath = path; }
  }
  const rerender = () => { const y = window.scrollY; render(); window.scrollTo(0, y); };

  /* --------------------------------------------------------------- calendar */
  function renderCalendar(el, mode, onDay) {
    const m0 = state.calMonth;
    const first = new Date(m0.getFullYear(), m0.getMonth(), 1);
    const days = new Date(m0.getFullYear(), m0.getMonth() + 1, 0).getDate();
    const lead = (first.getDay() + 6) % 7;
    const today = todayStr(), cutoff = cutoffDate();
    const byDate = {};
    for (const m of db.masses) if (m.date.startsWith(ymd(first).slice(0, 7))) (byDate[m.date] = byDate[m.date] || []).push(m);

    let cells = "";
    for (let i = 0; i < lead; i++) cells += `<div class="cal-day blank"></div>`;
    for (let d = 1; d <= days; d++) {
      const ds = ymd(new Date(m0.getFullYear(), m0.getMonth(), d));
      const ms = (byDate[ds] || []).sort((a, b) => a.time.localeCompare(b.time));
      const todayCls = ds === today ? " today" : "";
      if (mode === "public") {
        const avail = ms.filter((m) => bookable(m)).length;
        const inCart = state.cart.some((c) => (massById(c.massId) || {}).date === ds);
        if (ds < cutoff && ms.length) {
          const nb = ms.filter((m) => activeBookings(m.id).length).length;
          cells += `<button type="button" class="cal-day past${todayCls}" data-day="${ds}" aria-label="${fmtLong(ds)}: view intentions"><span class="cal-num">${d}</span>${nb ? `<span class="cal-tag tag-cart">${nb}<span class="lg"> intention${nb > 1 ? "s" : ""}</span></span>` : ""}</button>`;
        } else if (!ms.length) {
          cells += `<div class="cal-day ${ds < cutoff ? "past" : "none"}${todayCls}"><span class="cal-num">${d}</span></div>`;
        } else {
          const tag = avail ? `<span class="cal-tag tag-ok">${avail}<span class="lg"> available</span></span>` : `<span class="cal-tag tag-full">Full<span class="lg">y booked</span></span>`;
          cells += `<button type="button" class="cal-day${todayCls}" data-day="${ds}" aria-label="${fmtLong(ds)}: ${avail} Masses available">
            <span class="cal-num">${d}</span>${tag}${inCart ? `<span class="cal-tag tag-cart">✓<span class="lg"> In your basket</span></span>` : ""}</button>`;
        }
      } else {
        if (!ms.length) { cells += `<div class="cal-day none${todayCls}"><span class="cal-num">${d}</span></div>`; continue; }
        const lines = ms.map((m) => {
          const n = activeBookings(m.id).length;
          const pr = priestName(m.priestId).replace(/^Fr\.? /, "");
          return `<span class="cal-mass ${n ? "booked" : ""}" title="${esc(fmtTime(m.time) + " " + churchName(m.churchId) + " – " + priestName(m.priestId))}">${fmtTime(m.time)} ${esc(churchName(m.churchId).split(",")[0])} · ${esc(pr)}</span>`;
        }).join("");
        const booked = ms.filter((m) => activeBookings(m.id).length).length;
        cells += `<button type="button" class="cal-day${ds < today ? " past" : ""}${todayCls}" data-day="${ds}">
          <span class="cal-num">${d} <span class="small muted" style="font-weight:400">${booked}/${ms.length}</span></span>${lines}</button>`;
      }
    }
    el.innerHTML = `
      <div class="cal-head">
        <button class="btn ghost sm" data-cal="-1" aria-label="Previous month">← Prev</button>
        <h2>${fmtMonth(first)}</h2>
        <button class="btn ghost sm" data-cal="1" aria-label="Next month">Next →</button>
      </div>
      <div class="cal-grid">${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((x) => `<div class="cal-dow">${x}</div>`).join("")}${cells}</div>
      ${mode === "public"
        ? `<div class="legend"><span><span class="cal-tag tag-ok">2 available</span> Masses you can book</span><span><span class="cal-tag tag-full">Fully booked</span> All intentions taken</span><span>Greyed days are closed for booking — click them to see their intentions.</span></div>`
        : `<div class="legend"><span>Numbers show <b>intentions booked / Masses</b> that day.</span><span><span class="cal-mass booked" style="display:inline">gold</span> = intention booked</span><span>Click a day for full details.</span></div>`}`;
    el.querySelectorAll("[data-cal]").forEach((b) => b.addEventListener("click", () => {
      state.calMonth = new Date(m0.getFullYear(), m0.getMonth() + Number(b.dataset.cal), 1);
      renderCalendar(el, mode, onDay);
    }));
    el.querySelectorAll("[data-day]").forEach((b) => b.addEventListener("click", () => onDay(b.dataset.day)));
  }

  /* ============================================================ PARISHIONER */
  function viewHome() {
    app.innerHTML = `
      <section class="hero">
        <div class="eyebrow">${esc(C.parishName)}</div>
        <h1>${esc(C.welcomeTitle)}</h1>
        <p>${esc(C.welcomeText)}</p>
        <div class="steps"><span><b>1</b>Choose a date</span><span><b>2</b>Tell us your intention</span><span><b>3</b>Make your offering</span><span><b>4</b>Receive confirmation by email</span></div>
      </section>
      <section class="panel" aria-label="Calendar of available Masses"><div id="cal"></div></section>
      ${weekIntentionsHtml()}
      <div class="notice small">The recommended offering is <b>${money(C.recommendedFee)}</b> per Mass. Bookings close ${C.minNoticeDays} day${C.minNoticeDays === 1 ? "" : "s"} before the Mass. If you would prefer to book by phone, please call the Parish Office on ${esc(C.officePhone)}.</div>`;
    renderCalendar($("#cal"), "public", openDayPublic);
  }

  function weekIntentionsHtml() {
    const from = todayStr(), to = ymd(addDays(new Date(), 6));
    const ms = sortMasses(db.masses.filter((m) => m.date >= from && m.date <= to && activeBookings(m.id).length));
    let rows = "", last = "";
    for (const m of ms) {
      if (m.date !== last) { rows += `<tr class="day-row"><td colspan="3">${esc(fmtLong(m.date))}</td></tr>`; last = m.date; }
      for (const b of activeBookings(m.id)) rows += `<tr><td style="white-space:nowrap">${fmtTime(m.time)}</td><td>${esc(churchName(m.churchId))}</td><td><b>${esc(intentionText(b))}</b></td></tr>`;
    }
    return `<section class="panel" aria-label="Mass intentions this week"><h2>Mass intentions this week</h2>
      <p class="muted small">Please remember these intentions in your prayers. Click any date on the calendar to see the intentions for that day.</p>
      <div class="table-wrap"><table><thead><tr><th>Time</th><th>Church</th><th>Offered for</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="3" class="muted">No intentions booked for the next seven days.</td></tr>`}</tbody></table></div></section>`;
  }

  function openDayPublic(date) {
    const ms = massesOn(date);
    const items = ms.map((m) => {
      const ok = bookable(m);
      const inCart = state.cart.some((c) => c.massId === m.id);
      return `<div class="mass-item"><div><div class="time">${fmtTime(m.time)}</div>
        <div class="meta">${esc(churchName(m.churchId))}<br>Celebrant: ${esc(priestName(m.priestId))}${m.notes ? `<br><i>${esc(m.notes)}</i>` : ""}</div></div>
        ${ok ? `<button class="btn gold" data-book="${m.id}">Book this Mass</button>` : inCart ? `<span class="pill gold">In your basket</span>` : m.date < cutoffDate() && !activeBookings(m.id).length ? `<span class="pill">Closed for booking</span>` : ""}
        ${activeBookings(m.id).map((b) => `<div class="booking-line"><span>Offered for: <b>${esc(intentionText(b))}</b></span></div>`).join("")}</div>`;
    }).join("");
    openModal(`<h2 id="modal-title">${fmtLong(date)}</h2><p class="muted">${date < cutoffDate() ? "Intentions for the Masses on this day." : "Choose a Mass to be offered for your intention."}</p>${items}`);
    $$("#modal-body [data-book]").forEach((b) => b.addEventListener("click", () => { state.draft = { massId: b.dataset.book, type: "rip", intention: "" }; stepDetails(); }));
  }

  const dots = (n) => `<div class="step-dots">${[1, 2, 3].map((i) => `<i class="${i <= n ? "on" : ""}"></i>`).join("")}</div>`;

  function stepDetails(err = "") {
    const m = massById(state.draft.massId); const c = state.contact || {};
    openModal(`${dots(1)}<h2 id="modal-title">Your Mass intention</h2>
      <p class="muted">${esc(massLabel(m))}<br>Celebrant: ${esc(priestName(m.priestId))}</p>
      <form id="f-details" novalidate>
        <label for="f-name">Your name</label><input id="f-name" required autocomplete="name" value="${esc(c.name || "")}">
        <div class="form-row">
          <div><label for="f-email">Email address</label><input id="f-email" type="email" required autocomplete="email" value="${esc(c.email || "")}"></div>
          <div><label for="f-phone">Telephone number</label><input id="f-phone" type="tel" required autocomplete="tel" value="${esc(c.phone || "")}"></div>
        </div>
        <label for="f-type">Type of intention</label>
        <select id="f-type">${Object.entries(TYPES).map(([k, v]) => `<option value="${k}" ${state.draft.type === k ? "selected" : ""}>${v.label}</option>`).join("")}</select>
        <label for="f-int">Name of the person or cause for whom the Mass is to be offered</label>
        <input id="f-int" required maxlength="140" value="${esc(state.draft.intention)}" placeholder="e.g. Mary Smith">
        <div class="hint">This is how the intention will be read out, printed in the newsletter and shown on this website. Your own name and contact details are never shown publicly.</div>
        ${err ? `<div class="error">${esc(err)}</div>` : ""}
        <div class="btn-row end"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn gold">Continue</button></div>
      </form>`);
    $("#f-details").addEventListener("submit", (e) => {
      e.preventDefault();
      const name = $("#f-name").value.trim(), email = $("#f-email").value.trim(), phone = $("#f-phone").value.trim();
      const intention = $("#f-int").value.trim(), type = $("#f-type").value;
      state.draft.type = type; state.draft.intention = intention; state.contact = { name, email, phone };
      if (!name) return stepDetails("Please enter your name.");
      if (!emailOk(email)) return stepDetails("Please enter a valid email address.");
      if (!phoneOk(phone)) return stepDetails("Please enter a valid telephone number.");
      if (!intention) return stepDetails("Please enter the name of the person or cause.");
      saveCart(); stepConfirm();
    });
  }

  function stepConfirm() {
    const m = massById(state.draft.massId), c = state.contact;
    openModal(`${dots(2)}<h2 id="modal-title">Please confirm your request</h2>
      <dl class="summary-dl">
        <dt>Mass</dt><dd>${esc(fmtLong(m.date))} at ${fmtTime(m.time)}</dd>
        <dt>Church</dt><dd>${esc(churchName(m.churchId))}</dd>
        <dt>Celebrant</dt><dd>${esc(priestName(m.priestId))}</dd>
        <dt>Offered for</dt><dd><b>${esc(intentionText(state.draft))}</b></dd>
        <dt>Requested by</dt><dd>${esc(c.name)}<br>${esc(c.email)}<br>${esc(c.phone)}</dd>
      </dl>
      <div class="btn-row end"><button class="btn ghost" id="b-back">← Change details</button><button class="btn gold" id="b-confirm">Confirm request</button></div>`);
    $("#b-back").addEventListener("click", () => stepDetails());
    $("#b-confirm").addEventListener("click", () => {
      if (!bookable(m)) { openModal(`<h2>Sorry</h2><p>This Mass has just been booked by someone else. Please choose another.</p><div class="btn-row end"><button class="btn" data-close>OK</button></div>`); return; }
      state.cart.push({ id: uid("c"), massId: m.id, type: state.draft.type, intention: state.draft.intention, fee: C.recommendedFee });
      state.draft = null; saveCart(); stepAnother();
    });
  }

  function stepAnother() {
    const n = state.cart.length;
    openModal(`${dots(3)}<h2 id="modal-title">Request added ✓</h2>
      <p>You now have <b>${n}</b> Mass intention${n > 1 ? "s" : ""} ready to confirm.</p>
      <p style="font-size:1.15rem">Would you like to book another Mass?</p>
      <div class="btn-row end"><button class="btn ghost" id="b-no">No, continue to payment</button><button class="btn gold" id="b-yes">Yes, book another Mass</button></div>`);
    $("#b-yes").addEventListener("click", () => { closeModal(); rerender(); toast("Choose another date on the calendar."); $("#cal").scrollIntoView({ behavior: "smooth" }); });
    $("#b-no").addEventListener("click", () => { closeModal(); location.hash = "#/checkout"; });
  }

  function cartTotal() { return state.cart.reduce((s, c) => s + Number(c.fee || 0), 0); }

  function viewCheckout() {
    if (!state.cart.length) { app.innerHTML = `<div class="panel"><h2>No Masses selected yet</h2><p>Choose a date on the calendar to book a Mass intention.</p><a class="btn" href="#/">Go to the calendar</a></div>`; return; }
    const rows = state.cart.map((c) => {
      const m = massById(c.massId);
      return `<tr><td><b>${esc(fmtShort(m.date))}</b>, ${fmtTime(m.time)}<br><span class="small muted">${esc(churchName(m.churchId))} · ${esc(priestName(m.priestId))}</span></td>
        <td>${esc(intentionText(c))}</td>
        <td class="num"><input class="fee-input" type="number" min="${C.recommendedFee}" step="1" value="${c.fee}" data-fee="${c.id}" aria-label="Offering for this Mass"></td>
        <td class="num"><button class="btn danger sm" data-remove="${c.id}">Remove</button></td></tr>`;
    }).join("");
    app.innerHTML = `<div class="panel"><div class="panel-head"><h2>Your Mass offerings</h2><a class="btn ghost sm" href="#/">+ Book another Mass</a></div>
      <div class="notice">The recommended offering is <b>${money(C.recommendedFee)} per Mass</b>. If you wish, you may give a higher amount — simply change the figure next to any Mass.</div>
      <p class="small muted">Requested by ${esc(state.contact.name)} · ${esc(state.contact.email)} · ${esc(state.contact.phone)}</p>
      <div class="table-wrap"><table><thead><tr><th>Mass</th><th>Offered for</th><th class="num">Offering (£)</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="total-line"><span>Total</span><span id="tot">${money(cartTotal())}</span></div>
      <div id="fee-err" class="error"></div>
      <div class="btn-row end"><button class="btn gold" id="b-pay">Confirm and pay</button></div></div>`;
    $$("[data-fee]").forEach((i) => i.addEventListener("input", () => {
      const c = state.cart.find((x) => x.id === i.dataset.fee); c.fee = Math.round(Number(i.value) * 100) / 100 || 0;
      $("#tot").textContent = money(cartTotal()); saveCart();
    }));
    $$("[data-remove]").forEach((b) => b.addEventListener("click", () => { state.cart = state.cart.filter((x) => x.id !== b.dataset.remove); saveCart(); rerender(); }));
    $("#b-pay").addEventListener("click", () => {
      const low = state.cart.find((c) => !(c.fee >= C.recommendedFee));
      if (low) { $("#fee-err").textContent = `Each offering must be at least ${money(C.recommendedFee)}.`; return; }
      location.hash = "#/payment";
    });
  }

  function luhn(num) { let s = 0, alt = false; for (let i = num.length - 1; i >= 0; i--) { let n = +num[i]; if (alt) { n *= 2; if (n > 9) n -= 9; } s += n; alt = !alt; } return s % 10 === 0; }

  function viewPayment() {
    if (!state.cart.length) { location.hash = "#/"; return; }
    const total = cartTotal();
    app.innerHTML = `<div class="panel card-box">
      <h2>Secure payment</h2>
      <p>${state.cart.length} Mass intention${state.cart.length > 1 ? "s" : ""} · <b style="font-size:1.2rem">${money(total)}</b></p>
      ${C.demoMode ? `<div class="notice warn small"><b>Demonstration only — no money is taken.</b> Please do not enter a real card. Use the test card <b>4242 4242 4242 4242</b>, any future expiry date and any 3-digit security code.</div>` : ""}
      <form id="f-pay" novalidate autocomplete="off">
        <div class="card-icons"><span>VISA</span><span>Mastercard</span><span>AMEX</span><span>Maestro</span></div>
        <label for="p-name">Name on card</label><input id="p-name" value="${esc(state.contact.name)}">
        <label for="p-num">Card number</label><input id="p-num" inputmode="numeric" placeholder="1234 1234 1234 1234" maxlength="23">
        <div class="form-row"><div><label for="p-exp">Expiry (MM/YY)</label><input id="p-exp" placeholder="MM/YY" maxlength="5"></div>
        <div><label for="p-cvc">Security code</label><input id="p-cvc" inputmode="numeric" placeholder="CVC" maxlength="4"></div></div>
        <div id="p-err" class="error"></div>
        <div class="btn-row"><a class="btn ghost" href="#/checkout">← Back</a><button class="btn gold" id="p-btn" style="flex:1">Pay ${money(total)}</button></div>
        <div class="secure">🔒 Your payment is processed securely. Card details are never stored by the parish.</div>
      </form></div>`;
    $("#p-num").addEventListener("input", (e) => { e.target.value = e.target.value.replace(/\D/g, "").slice(0, 19).replace(/(.{4})/g, "$1 ").trim(); });
    $("#p-exp").addEventListener("input", (e) => { let v = e.target.value.replace(/\D/g, "").slice(0, 4); if (v.length > 2) v = v.slice(0, 2) + "/" + v.slice(2); e.target.value = v; });
    $("#f-pay").addEventListener("submit", (e) => {
      e.preventDefault();
      const num = $("#p-num").value.replace(/\s/g, ""), exp = $("#p-exp").value, cvc = $("#p-cvc").value.trim(), err = $("#p-err");
      if (!$("#p-name").value.trim()) return (err.textContent = "Please enter the name on the card.");
      if (num.length < 13 || !luhn(num)) return (err.textContent = "That card number doesn't look right.");
      const [mm, yy] = exp.split("/").map(Number);
      if (!mm || mm > 12 || !yy || new Date(2000 + yy, mm, 1) <= new Date()) return (err.textContent = "Please enter a valid future expiry date.");
      if (!/^\d{3,4}$/.test(cvc)) return (err.textContent = "Please enter the security code.");
      err.textContent = ""; const btn = $("#p-btn"); btn.disabled = true; btn.textContent = "Processing…";
      setTimeout(() => completeOrder(num.slice(-4)), 1200);
    });
  }

  function completeOrder(last4) {
    load(); // pick up any changes made in another tab
    const clash = state.cart.find((c) => { const m = massById(c.massId); return !m || !bookable(m, { ignoreCart: true }); });
    if (clash) {
      state.cart = state.cart.filter((c) => c !== clash); saveCart();
      app.innerHTML = `<div class="panel"><h2>One Mass is no longer available</h2><p>Sorry — a Mass in your basket was booked by someone else while you were paying. It has been removed and <b>no payment has been taken</b>. Please review your basket.</p><a class="btn" href="#/checkout">Review basket</a></div>`;
      return;
    }
    const orderId = "ORD-" + Math.random().toString(36).slice(2, 8).toUpperCase();
    const now = new Date().toISOString();
    const created = state.cart.map((c) => ({
      id: uid("b"), ref: ref(), orderId, massId: c.massId, type: c.type, intention: c.intention,
      name: state.contact.name, email: state.contact.email, phone: state.contact.phone, fee: Number(c.fee),
      status: "paid", source: "online", method: `Card (online) •••• ${last4}`, paidAt: now, createdAt: now,
    }));
    db.bookings.push(...created);
    save();
    const mail = confirmationEmail(created);
    sendEmail(state.contact.email, mail.subject, mail.body, "Confirmation");
    sendEmail(C.officeEmail, `New Mass intention booking ${orderId}`, `New online booking received.\n\n${mail.list}\n\nTotal: ${money(created.reduce((s, b) => s + b.fee, 0))}`, "Office notification");
    state.lastOrder = { orderId, bookings: created.map((b) => b.id), email: mail, contact: state.contact };
    state.cart = []; saveCart();
    location.hash = "#/thanks";
  }

  function bookingLines(bs) {
    return bs.map((b) => { const m = massById(b.massId); return `• ${massLabel(m)}\n   Offered for: ${intentionText(b)}\n   Celebrant: ${priestName(m.priestId)}\n   Offering: ${money(b.fee)}   (Ref ${b.ref})`; }).join("\n\n");
  }
  function confirmationEmail(bs) {
    const total = bs.reduce((s, b) => s + b.fee, 0); const list = bookingLines(bs);
    return {
      subject: `Your Mass intention${bs.length > 1 ? "s" : ""} — ${C.parishShortName}`,
      list,
      body: `Dear ${bs[0].name},\n\nThank you for your Mass offering. We confirm that the following Mass${bs.length > 1 ? "es" : ""} will be offered for your intention${bs.length > 1 ? "s" : ""}:\n\n${list}\n\nTotal offering received: ${money(total)}\nOrder reference: ${bs[0].orderId}\n\nIf you need to make any changes, please contact the Parish Office on ${C.officePhone} or ${C.officeEmail}, quoting your reference.\n\nWith every blessing,\n\nThe Parish Office\n${C.parishName}`,
    };
  }
  function sendEmail(to, subject, body, kind) {
    db.outbox.unshift({ id: uid("e"), to, subject, body, kind, sentAt: new Date().toISOString(), via: C.emailjs.serviceId ? "EmailJS" : "Demo (not sent)" });
    db.outbox = db.outbox.slice(0, 300); save();
    const ej = C.emailjs;
    if (ej.serviceId && ej.templateId && ej.publicKey) {
      fetch("https://api.emailjs.com/api/v1.0/email/send", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ service_id: ej.serviceId, template_id: ej.templateId, user_id: ej.publicKey, template_params: { to_email: to, subject, message: body } }),
      }).catch(() => {});
    }
  }

  function viewThanks() {
    const o = state.lastOrder;
    if (!o) { location.hash = "#/"; return; }
    app.innerHTML = `<div class="panel" style="max-width:820px;margin:0 auto">
      <div class="print-only print-title">${esc(C.parishName)} — Mass intention confirmation</div>
      <h1>Thank you, ${esc(o.contact.name.split(" ")[0])}</h1>
      <p style="font-size:1.1rem">Your offering has been received and the calendar has been updated. A confirmation email has been sent to <b>${esc(o.contact.email)}</b>.</p>
      <p class="muted">Order reference: <b>${esc(o.orderId)}</b></p>
      <h3>Confirmation email</h3>
      <div class="email-preview"><div class="email-head"><b>To:</b> ${esc(o.contact.email)}<br><b>Subject:</b> ${esc(o.email.subject)}</div><pre>${esc(o.email.body)}</pre></div>
      ${C.demoMode && !C.emailjs.serviceId ? `<p class="small muted">Demo mode: this email is shown here and saved in the staff Email Log rather than actually sent.</p>` : ""}
      <div class="btn-row no-print"><a class="btn" href="#/">Back to the calendar</a><button class="btn ghost" onclick="window.print()">Print confirmation</button></div></div>`;
  }

  /* ================================================================== STAFF */
  function viewLogin(target) {
    app.innerHTML = `<div class="panel login-box"><h2>Staff &amp; clergy login</h2>
      <p class="muted">For parish office staff and clergy.</p>
      <form id="f-login"><label for="l-user">Username</label><input id="l-user" autocomplete="username" required>
      <label for="l-pass">Password</label><input id="l-pass" type="password" autocomplete="current-password" required>
      <div id="l-err" class="error"></div><div class="btn-row"><button class="btn" style="flex:1">Log in</button></div></form>
      ${C.demoMode ? `<div class="notice small"><b>Demo accounts</b><br>Office (can edit): <code>office</code> / <code>office123</code><br>Priest (view only): <code>priest</code> / <code>priest123</code><br>Administrator: <code>admin</code> / <code>admin123</code></div>` : ""}</div>`;
    $("#f-login").addEventListener("submit", (e) => {
      e.preventDefault();
      const un = $("#l-user").value.trim().toLowerCase(), pw = $("#l-pass").value;
      const u = db.users.find((x) => x.username.toLowerCase() === un);
      if (!u || u.hash !== hashPw(pw, u.salt)) { $("#l-err").textContent = "Incorrect username or password."; return; }
      sessionStorage.setItem(SESSION_KEY, u.id); toast(`Welcome, ${u.name}`);
      location.hash = "#" + (target || "/staff"); render();
    });
  }

  function viewStaffCalendar() {
    const t = todayStr(), in30 = ymd(addDays(new Date(), 30));
    const up = db.masses.filter((m) => m.date >= t && m.date <= in30);
    const upBooked = up.filter((m) => activeBookings(m.id).length).length;
    const mKey = t.slice(0, 7);
    const monthPaid = db.bookings.filter((b) => b.status !== "cancelled" && b.paidAt.slice(0, 7) === mKey);
    app.innerHTML = `
      <div class="panel-head"><h1 style="margin:0">Mass calendar</h1>
        <div class="btn-row" style="margin:0">${canEdit() ? `<a class="btn gold sm" href="#/staff/schedule">+ Add Masses</a>` : ""}<a class="btn ghost sm" href="#/staff/reports">Reports</a></div></div>
      ${canEdit() ? "" : `<div class="notice small">You have <b>view-only</b> access. Please contact the Parish Office to make changes.</div>`}
      <div class="stats">
        <div class="stat"><div class="v">${up.length}</div><div class="l">Masses, next 30 days</div></div>
        <div class="stat"><div class="v">${upBooked}</div><div class="l">With intentions booked</div></div>
        <div class="stat"><div class="v">${up.length - upBooked}</div><div class="l">Still available</div></div>
        <div class="stat"><div class="v">${money(monthPaid.reduce((s, b) => s + b.fee, 0))}</div><div class="l">Received ${fmtMonth(new Date())}</div></div>
      </div>
      <section class="panel"><div id="cal"></div></section>`;
    renderCalendar($("#cal"), "staff", openDayStaff);
  }

  function openDayStaff(date) {
    const edit = canEdit();
    const ms = massesOn(date);
    const items = ms.map((m) => {
      const bs = activeBookings(m.id);
      const lines = bs.map((b) => `<div class="booking-line"><div><b>${esc(intentionText(b))}</b><br>
          <span class="small">Requested by ${esc(b.name)} · <a href="mailto:${esc(b.email)}">${esc(b.email)}</a> · ${esc(b.phone)}</span><br>
          <span class="small muted">${money(b.fee)} · ${esc(b.method || b.source)} · Ref ${esc(b.ref)} · paid ${fmtDateTime(b.paidAt)}</span></div>
          ${edit ? `<div><button class="btn ghost sm" data-ebook="${b.id}">Edit</button> <button class="btn danger sm" data-cbook="${b.id}">Cancel</button></div>` : ""}</div>`).join("");
      const space = bs.length < C.intentionsPerMass;
      return `<div class="mass-item"><div style="flex:1"><div class="time">${fmtTime(m.time)}</div>
          <div class="meta">${esc(churchName(m.churchId))} · Celebrant: <b>${esc(priestName(m.priestId))}</b>${m.notes ? ` · <i>${esc(m.notes)}</i>` : ""}</div></div>
          ${edit ? `<div><button class="btn ghost sm" data-emass="${m.id}">Edit Mass</button> <button class="btn danger sm" data-dmass="${m.id}">Delete</button></div>` : ""}
          ${lines || `<div class="booking-line"><span class="muted">No intention booked</span></div>`}
          ${edit && space ? `<button class="btn sm" data-abook="${m.id}">+ Add intention (office booking)</button>` : ""}</div>`;
    }).join("");
    openModal(`<h2 id="modal-title">${fmtLong(date)}</h2>${items || `<p>No Masses scheduled.</p>`}
      <div class="btn-row">${edit ? `<button class="btn gold sm" id="b-newmass">+ Add a Mass on this day</button>` : ""}
      <a class="btn ghost sm" href="#/staff/reports" id="b-printday">Print this day's intentions</a></div>`, { wide: true });
    const b = $("#modal-body");
    b.querySelectorAll("[data-emass]").forEach((x) => x.addEventListener("click", () => massForm(massById(x.dataset.emass))));
    b.querySelectorAll("[data-dmass]").forEach((x) => x.addEventListener("click", () => deleteMass(x.dataset.dmass, date)));
    b.querySelectorAll("[data-ebook]").forEach((x) => x.addEventListener("click", () => bookingForm(db.bookings.find((y) => y.id === x.dataset.ebook))));
    b.querySelectorAll("[data-cbook]").forEach((x) => x.addEventListener("click", () => cancelBooking(x.dataset.cbook, date)));
    b.querySelectorAll("[data-abook]").forEach((x) => x.addEventListener("click", () => bookingForm(null, x.dataset.abook)));
    const nm = $("#b-newmass"); if (nm) nm.addEventListener("click", () => massForm(null, date));
    $("#b-printday").addEventListener("click", () => { state.reportTab = "list"; state.reportDate = date; state.reportSpan = "day"; });
  }

  function massForm(m, presetDate) {
    const isNew = !m; m = m || { date: presetDate || todayStr(), time: "10:00", churchId: db.churches[0].id, priestId: db.priests[0].id, notes: "" };
    openModal(`<h2 id="modal-title">${isNew ? "Add a Mass" : "Edit Mass"}</h2>
      <form id="f-mass"><div class="form-row"><div><label for="m-date">Date</label><input id="m-date" type="date" required value="${m.date}"></div>
      <div><label for="m-time">Time</label><input id="m-time" type="time" required value="${m.time}"></div></div>
      <label for="m-church">Church</label><select id="m-church">${opts(db.churches, m.churchId)}</select>
      <label for="m-priest">Celebrant</label><select id="m-priest"><option value="">To be confirmed</option>${opts(db.priests, m.priestId)}</select>
      <label for="m-notes">Notes (optional, shown to parishioners)</label><input id="m-notes" value="${esc(m.notes)}" placeholder="e.g. Feast of St Andrew, Requiem Mass">
      ${!isNew && activeBookings(m.id).length ? `<div class="notice small">Any booked intentions will move with this Mass if you change the date or time.</div>` : ""}
      <div class="btn-row end"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn gold">Save</button></div></form>`);
    $("#f-mass").addEventListener("submit", (e) => {
      e.preventDefault();
      const data = { date: $("#m-date").value, time: $("#m-time").value, churchId: $("#m-church").value, priestId: $("#m-priest").value, notes: $("#m-notes").value.trim() };
      if (!data.date || !data.time) return;
      if (isNew) db.masses.push({ id: uid("m"), ...data }); else Object.assign(m, data);
      save(); closeModal(); toast(isNew ? "Mass added." : "Mass updated."); rerender();
      if ($("#cal")) openDayStaff(data.date);
    });
  }

  function deleteMass(id, date) {
    const n = activeBookings(id).length;
    if (n) { alertModal("Cannot delete this Mass", `This Mass has ${n} intention${n > 1 ? "s" : ""} booked. Please cancel the booking${n > 1 ? "s" : ""} first, or edit the Mass to move it to another date or time.`); return; }
    if (!confirm("Delete this Mass from the calendar?")) return;
    db.masses = db.masses.filter((m) => m.id !== id); save(); toast("Mass deleted."); rerender();
    if (date && $("#cal")) openDayStaff(date);
  }

  function alertModal(title, msg) { openModal(`<h2>${esc(title)}</h2><p>${esc(msg)}</p><div class="btn-row end"><button class="btn" data-close>OK</button></div>`); }

  function bookingForm(b, massId) {
    const isNew = !b; const m = massById(isNew ? massId : b.massId);
    b = b || { type: "rip", intention: "", name: "", email: "", phone: "", fee: C.recommendedFee, method: "Cash" };
    openModal(`<h2 id="modal-title">${isNew ? "Add intention (office booking)" : "Edit intention"}</h2>
      <p class="muted">${esc(massLabel(m))}</p>
      <form id="f-book"><label for="b-type">Type of intention</label><select id="b-type">${Object.entries(TYPES).map(([k, v]) => `<option value="${k}" ${b.type === k ? "selected" : ""}>${v.label}</option>`).join("")}</select>
      <label for="b-int">Offered for</label><input id="b-int" required value="${esc(b.intention)}">
      <label for="b-name">Requested by</label><input id="b-name" required value="${esc(b.name)}">
      <div class="form-row"><div><label for="b-email">Email</label><input id="b-email" type="email" value="${esc(b.email)}"></div>
      <div><label for="b-phone">Telephone</label><input id="b-phone" value="${esc(b.phone)}"></div></div>
      <div class="form-row"><div><label for="b-fee">Offering (£)</label><input id="b-fee" type="number" min="0" step="0.01" value="${b.fee}"></div>
      <div><label for="b-method">Payment method</label><select id="b-method">${["Cash", "Cheque", "Card (office)", "Bank transfer", "Card (online)", "No offering"].map((x) => `<option ${String(b.method || "").startsWith(x) ? "selected" : ""}>${x}</option>`).join("")}${b.method && b.method.includes("••••") ? `<option selected>${esc(b.method)}</option>` : ""}</select></div></div>
      ${isNew ? `<label class="checks"><label><input type="checkbox" id="b-send" checked> Email a confirmation to the requester (if email given)</label></label>` : ""}
      <div id="b-err" class="error"></div>
      <div class="btn-row end"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn gold">Save</button></div></form>`);
    $("#f-book").addEventListener("submit", (e) => {
      e.preventDefault();
      const data = { type: $("#b-type").value, intention: $("#b-int").value.trim(), name: $("#b-name").value.trim(), email: $("#b-email").value.trim(), phone: $("#b-phone").value.trim(), fee: Number($("#b-fee").value) || 0, method: $("#b-method").value };
      if (!data.intention || !data.name) { $("#b-err").textContent = "Please fill in who the Mass is for and who requested it."; return; }
      if (data.email && !emailOk(data.email)) { $("#b-err").textContent = "That email address doesn't look right."; return; }
      if (isNew) {
        const now = new Date().toISOString();
        const nb = { id: uid("b"), ref: ref(), orderId: "OFFICE-" + Math.random().toString(36).slice(2, 7).toUpperCase(), massId: m.id, ...data, status: "paid", source: "office", paidAt: now, createdAt: now, enteredBy: currentUser().name };
        db.bookings.push(nb); save();
        if (data.email && $("#b-send").checked) { const mail = confirmationEmail([nb]); sendEmail(data.email, mail.subject, mail.body, "Confirmation (office)"); }
      } else { Object.assign(b, data, { updatedAt: new Date().toISOString(), updatedBy: currentUser().name }); save(); }
      closeModal(); toast("Intention saved."); rerender(); if ($("#cal")) openDayStaff(m.date);
    });
  }

  function cancelBooking(id, date) {
    const b = db.bookings.find((x) => x.id === id);
    if (!confirm(`Cancel the intention "${intentionText(b)}"?\n\nAny refund of the ${money(b.fee)} offering must be arranged separately.`)) return;
    b.status = "cancelled"; b.cancelledAt = new Date().toISOString(); b.cancelledBy = currentUser().name; save();
    toast("Intention cancelled — the Mass is available again."); rerender(); if (date && $("#cal")) openDayStaff(date);
  }

  /* --------------------------------------------------------------- schedule */
  function viewSchedule() {
    const wk = state.schedWeek, wkEnd = addDays(wk, 6);
    const list = sortMasses(db.masses.filter((m) => m.date >= ymd(wk) && m.date <= ymd(wkEnd)));
    const rows = list.map((m) => {
      const n = activeBookings(m.id).length;
      return `<tr><td>${esc(fmtShort(m.date))}</td><td>${fmtTime(m.time)}</td><td>${esc(churchName(m.churchId))}</td>
        <td><select data-priest="${m.id}" aria-label="Celebrant"><option value="">To be confirmed</option>${opts(db.priests, m.priestId)}</select></td>
        <td>${n ? `<span class="pill gold">${n} booked</span>` : `<span class="muted small">—</span>`}</td>
        <td class="num" style="white-space:nowrap"><button class="btn ghost sm" data-emass="${m.id}">Edit</button> <button class="btn danger sm" data-dmass="${m.id}">Delete</button></td></tr>`;
    }).join("");
    const dayChecks = [["1", "Mon"], ["2", "Tue"], ["3", "Wed"], ["4", "Thu"], ["5", "Fri"], ["6", "Sat"], ["0", "Sun"]].map(([v, l]) => `<label><input type="checkbox" name="dow" value="${v}"> ${l}</label>`).join("");
    const listItems = (arr, kind) => arr.map((x) => `<tr><td>${esc(x.name)} ${x.active === false ? `<span class="pill bad">hidden</span>` : ""}</td><td class="num" style="white-space:nowrap">
      <button class="btn ghost sm" data-rename-${kind}="${x.id}">Rename</button>
      ${x.active === false ? `<button class="btn sm" data-restore-${kind}="${x.id}">Restore</button>` : `<button class="btn danger sm" data-remove-${kind}="${x.id}">Remove</button>`}</td></tr>`).join("");

    app.innerHTML = `<h1>Schedule</h1>
      <section class="panel"><h3>Add Masses to the calendar</h3>
        <p class="muted small">Add a single Mass, or a regular pattern (e.g. every weekday at 10am at St Peter's) over a date range. Duplicates are skipped automatically.</p>
        <form id="f-gen"><div class="form-row three"><div><label for="g-from">From</label><input type="date" id="g-from" required value="${todayStr()}"></div>
          <div><label for="g-to">To</label><input type="date" id="g-to" required value="${ymd(addDays(new Date(), 27))}"></div>
          <div><label for="g-time">Time</label><input type="time" id="g-time" required value="10:00"></div></div>
          <label>On these days</label><div class="checks">${dayChecks}</div><div class="hint">Leave all unticked to add a Mass on every day in the range (set From and To to the same date for a single Mass).</div>
          <div class="form-row"><div><label for="g-church">Church</label><select id="g-church">${opts(db.churches)}</select></div>
          <div><label for="g-priest">Celebrant</label><select id="g-priest"><option value="">To be confirmed</option>${opts(db.priests)}</select></div></div>
          <label for="g-notes">Notes (optional)</label><input id="g-notes">
          <div class="btn-row"><button class="btn gold">Add Masses</button></div></form></section>

      <section class="panel"><div class="panel-head"><h3>Masses for the week of ${esc(fmtLong(ymd(wk)))}</h3>
        <div class="btn-row" style="margin:0"><button class="btn ghost sm" data-wk="-7">← Previous week</button><button class="btn ghost sm" data-wk="0">This week</button><button class="btn ghost sm" data-wk="7">Next week →</button></div></div>
        <p class="small muted">Change the celebrant directly in the table — it saves immediately.</p>
        <div class="table-wrap"><table><thead><tr><th>Date</th><th>Time</th><th>Church</th><th>Celebrant</th><th>Intentions</th><th></th></tr></thead>
        <tbody>${rows || `<tr><td colspan="6" class="muted">No Masses this week.</td></tr>`}</tbody></table></div></section>

      <div class="grid-2">
        <section class="panel"><h3>Priests</h3><table><tbody>${listItems(db.priests, "priest")}</tbody></table>
          <form id="f-addpriest" class="btn-row"><input id="np" placeholder="e.g. Fr John Smith" style="flex:1"><button class="btn sm">Add priest</button></form></section>
        <section class="panel"><h3>Churches</h3><table><tbody>${listItems(db.churches, "church")}</tbody></table>
          <form id="f-addchurch" class="btn-row"><input id="nc" placeholder="Church name" style="flex:1"><button class="btn sm">Add church</button></form></section>
      </div>`;

    $("#f-gen").addEventListener("submit", (e) => {
      e.preventDefault();
      const from = $("#g-from").value, to = $("#g-to").value, time = $("#g-time").value;
      const dows = $$("input[name=dow]:checked").map((x) => Number(x.value));
      if (!from || !to || to < from) return alertModal("Check the dates", "The 'To' date must be the same as or after the 'From' date.");
      if ((parse(to) - parse(from)) / 864e5 > 400) return alertModal("Range too long", "Please add at most about a year of Masses at a time.");
      let added = 0, skipped = 0; const churchId = $("#g-church").value;
      for (let d = parse(from); ymd(d) <= to; d = addDays(d, 1)) {
        if (dows.length && !dows.includes(d.getDay())) continue;
        const ds = ymd(d);
        if (db.masses.some((m) => m.date === ds && m.time === time && m.churchId === churchId)) { skipped++; continue; }
        db.masses.push({ id: uid("m"), date: ds, time, churchId, priestId: $("#g-priest").value, notes: $("#g-notes").value.trim() }); added++;
      }
      save(); toast(`Added ${added} Mass${added === 1 ? "" : "es"}${skipped ? ` (${skipped} duplicate${skipped === 1 ? "" : "s"} skipped)` : ""}.`);
      state.schedWeek = mondayOf(parse(from)); rerender();
    });
    $$("[data-wk]").forEach((b) => b.addEventListener("click", () => { const n = Number(b.dataset.wk); state.schedWeek = n ? addDays(state.schedWeek, n) : mondayOf(new Date()); rerender(); }));
    $$("[data-priest]").forEach((s) => s.addEventListener("change", () => { massById(s.dataset.priest).priestId = s.value; save(); toast("Celebrant updated."); }));
    $$("[data-emass]").forEach((x) => x.addEventListener("click", () => massForm(massById(x.dataset.emass))));
    $$("[data-dmass]").forEach((x) => x.addEventListener("click", () => deleteMass(x.dataset.dmass)));

    const wireList = (kind, arr, usedKey) => {
      $$(`[data-rename-${kind}]`).forEach((b) => b.addEventListener("click", () => {
        const x = arr.find((y) => y.id === b.getAttribute(`data-rename-${kind}`)); const n = prompt("New name:", x.name);
        if (n && n.trim()) { x.name = n.trim(); save(); rerender(); }
      }));
      $$(`[data-remove-${kind}]`).forEach((b) => b.addEventListener("click", () => {
        const id = b.getAttribute(`data-remove-${kind}`);
        const used = db.masses.some((m) => m[usedKey] === id);
        if (used) { arr.find((y) => y.id === id).active = false; toast("Hidden from lists (kept on existing Masses and reports)."); }
        else { arr.splice(arr.findIndex((y) => y.id === id), 1); toast("Removed."); }
        save(); rerender();
      }));
      $$(`[data-restore-${kind}]`).forEach((b) => b.addEventListener("click", () => { arr.find((y) => y.id === b.getAttribute(`data-restore-${kind}`)).active = true; save(); rerender(); }));
    };
    wireList("priest", db.priests, "priestId"); wireList("church", db.churches, "churchId");
    $("#f-addpriest").addEventListener("submit", (e) => { e.preventDefault(); const n = $("#np").value.trim(); if (!n) return; db.priests.push({ id: uid("pr"), name: n, active: true }); save(); toast("Priest added."); rerender(); });
    $("#f-addchurch").addEventListener("submit", (e) => { e.preventDefault(); const n = $("#nc").value.trim(); if (!n) return; db.churches.push({ id: uid("ch"), name: n, active: true }); save(); toast("Church added."); rerender(); });
  }

  /* ---------------------------------------------------------------- reports */
  function downloadCSV(name, rows) {
    const csv = rows.map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv" })); a.download = name; a.click();
  }

  function viewReports() {
    const tab = state.reportTab;
    app.innerHTML = `<h1 class="no-print">Reports</h1>
      <div class="tabs"><button data-tab="list" class="${tab === "list" ? "active" : ""}">Intentions for a day / week</button>
      <button data-tab="priest" class="${tab === "priest" ? "active" : ""}">Summary by priest</button>
      <button data-tab="month" class="${tab === "month" ? "active" : ""}">Monthly income</button></div>
      <div id="rep"></div>`;
    $$("[data-tab]").forEach((b) => b.addEventListener("click", () => { state.reportTab = b.dataset.tab; rerender(); }));
    ({ list: reportList, priest: reportPriest, month: reportMonth })[tab]($("#rep"));
  }

  const printHead = (title, sub) => `<div class="print-only"><div class="print-title">${esc(C.parishName)}</div><h2 style="margin:0">${esc(title)}</h2><p class="small">${esc(sub)} · Printed ${fmtDateTime(new Date().toISOString())}</p></div>`;

  function reportList(el) {
    const date = state.reportDate || todayStr(), span = state.reportSpan || "week";
    const from = span === "week" ? ymd(mondayOf(parse(date))) : date, to = span === "week" ? ymd(addDays(parse(from), 6)) : date;
    const incEmpty = state.reportIncEmpty !== false;
    const ms = sortMasses(db.masses.filter((m) => m.date >= from && m.date <= to));
    let body = "", lastDay = "", count = 0, total = 0; const csv = [["Date", "Time", "Church", "Celebrant", "Offered for", "Requested by", "Email", "Phone", "Offering", "Ref"]];
    for (const m of ms) {
      const bs = activeBookings(m.id);
      if (!bs.length && !incEmpty) continue;
      if (m.date !== lastDay) { body += `<tr class="day-row"><td colspan="6">${esc(fmtLong(m.date))}</td></tr>`; lastDay = m.date; }
      if (!bs.length) body += `<tr><td>${fmtTime(m.time)}</td><td>${esc(churchName(m.churchId))}</td><td>${esc(priestName(m.priestId))}</td><td class="muted">— no intention booked —</td><td></td><td></td></tr>`;
      for (const b of bs) {
        count++; total += b.fee;
        body += `<tr><td>${fmtTime(m.time)}</td><td>${esc(churchName(m.churchId))}</td><td>${esc(priestName(m.priestId))}</td><td><b>${esc(intentionText(b))}</b></td><td>${esc(b.name)}<br><span class="small muted">${esc(b.phone)}</span></td><td class="num">${money(b.fee)}</td></tr>`;
        csv.push([m.date, m.time, churchName(m.churchId), priestName(m.priestId), intentionText(b), b.name, b.email, b.phone, b.fee.toFixed(2), b.ref]);
      }
    }
    const title = span === "week" ? `Mass intentions — week commencing ${fmtLong(from)}` : `Mass intentions — ${fmtLong(from)}`;
    el.innerHTML = `<div class="panel no-print"><div class="form-row three">
        <div><label for="r-date">Date</label><input type="date" id="r-date" value="${date}"></div>
        <div><label for="r-span">Show</label><select id="r-span"><option value="day" ${span === "day" ? "selected" : ""}>That day</option><option value="week" ${span === "week" ? "selected" : ""}>That whole week (Mon–Sun)</option></select></div>
        <div><label>&nbsp;</label><div class="checks"><label><input type="checkbox" id="r-empty" ${incEmpty ? "checked" : ""}> Include Masses with no intention</label></div></div></div>
        <div class="btn-row"><button class="btn" onclick="window.print()">🖨 Print</button><button class="btn ghost" id="r-csv">Download spreadsheet (CSV)</button></div></div>
      <div class="panel">${printHead(title, `${count} intention${count === 1 ? "" : "s"} · offerings ${money(total)}`)}
        <h3 class="no-print">${esc(title)}</h3><p class="no-print muted">${count} intention${count === 1 ? "" : "s"} · offerings ${money(total)}</p>
        <div class="table-wrap"><table><thead><tr><th>Time</th><th>Church</th><th>Celebrant</th><th>Offered for</th><th>Requested by</th><th class="num">Offering</th></tr></thead>
        <tbody>${body || `<tr><td colspan="6" class="muted">No Masses in this period.</td></tr>`}</tbody></table></div></div>`;
    $("#r-date").addEventListener("change", (e) => { state.reportDate = e.target.value; rerender(); });
    $("#r-span").addEventListener("change", (e) => { state.reportSpan = e.target.value; rerender(); });
    $("#r-empty").addEventListener("change", (e) => { state.reportIncEmpty = e.target.checked; rerender(); });
    $("#r-csv").addEventListener("click", () => downloadCSV(`mass-intentions-${from}${span === "week" ? "-week" : ""}.csv`, csv));
  }

  function presetRange(p) {
    const now = new Date(), mon = mondayOf(now);
    switch (p) {
      case "lastweek": return [ymd(addDays(mon, -7)), ymd(addDays(mon, -1))];
      case "thisweek": return [ymd(mon), ymd(addDays(mon, 6))];
      case "lastmonth": return [ymd(new Date(now.getFullYear(), now.getMonth() - 1, 1)), ymd(new Date(now.getFullYear(), now.getMonth(), 0))];
      case "thismonth": return [ymd(new Date(now.getFullYear(), now.getMonth(), 1)), ymd(new Date(now.getFullYear(), now.getMonth() + 1, 0))];
      case "last30": return [ymd(addDays(now, -30)), ymd(addDays(now, -1))];
      default: return null;
    }
  }

  function reportPriest(el) {
    const preset = state.prPreset || "lastmonth";
    let [from, to] = presetRange(preset) || [state.prFrom || ymd(addDays(new Date(), -30)), state.prTo || todayStr()];
    const showDetail = !!state.prDetail;
    const ms = sortMasses(db.masses.filter((m) => m.date >= from && m.date <= to));
    const agg = {};
    for (const m of ms) {
      const k = m.priestId || "";
      const a = (agg[k] = agg[k] || { masses: 0, withInt: 0, ints: 0, fees: 0, rows: [] });
      a.masses++; const bs = activeBookings(m.id);
      if (bs.length) a.withInt++;
      for (const b of bs) { a.ints++; a.fees += b.fee; a.rows.push([m, b]); }
    }
    const keys = Object.keys(agg).sort((x, y) => priestName(x).localeCompare(priestName(y)));
    const T = keys.reduce((t, k) => ({ masses: t.masses + agg[k].masses, withInt: t.withInt + agg[k].withInt, ints: t.ints + agg[k].ints, fees: t.fees + agg[k].fees }), { masses: 0, withInt: 0, ints: 0, fees: 0 });
    const csv = [["Celebrant", "Masses celebrated", "Masses with intentions", "Intentions", "Offerings (GBP)"]];
    const rows = keys.map((k) => { const a = agg[k]; csv.push([priestName(k), a.masses, a.withInt, a.ints, a.fees.toFixed(2)]);
      return `<tr><td><b>${esc(priestName(k))}</b></td><td class="num">${a.masses}</td><td class="num">${a.withInt}</td><td class="num">${a.ints}</td><td class="num">${money(a.fees)}</td></tr>`; }).join("");
    csv.push(["TOTAL", T.masses, T.withInt, T.ints, T.fees.toFixed(2)]);
    const detail = showDetail ? keys.map((k) => agg[k].rows.length ? `<h3 style="margin-top:24px">${esc(priestName(k))}</h3><table><thead><tr><th>Date</th><th>Time</th><th>Church</th><th>Offered for</th><th class="num">Offering</th></tr></thead><tbody>
      ${agg[k].rows.map(([m, b]) => `<tr><td>${esc(fmtShort(m.date))}</td><td>${fmtTime(m.time)}</td><td>${esc(churchName(m.churchId))}</td><td>${esc(intentionText(b))}</td><td class="num">${money(b.fee)}</td></tr>`).join("")}
      <tr class="total"><td colspan="4">Total</td><td class="num">${money(agg[k].fees)}</td></tr></tbody></table>` : "").join("") : "";
    const sub = `${fmtLong(from)} to ${fmtLong(to)} (by date of Mass)`;
    el.innerHTML = `<div class="panel no-print"><div class="form-row three">
        <div><label for="p-preset">Period</label><select id="p-preset">${[["lastweek", "Last week (Mon–Sun)"], ["thisweek", "This week"], ["last30", "Last 30 days"], ["lastmonth", "Last calendar month"], ["thismonth", "This calendar month"], ["custom", "Custom dates…"]].map(([v, l]) => `<option value="${v}" ${preset === v ? "selected" : ""}>${l}</option>`).join("")}</select></div>
        <div><label for="p-from">From</label><input type="date" id="p-from" value="${from}" ${preset !== "custom" ? "disabled" : ""}></div>
        <div><label for="p-to">To</label><input type="date" id="p-to" value="${to}" ${preset !== "custom" ? "disabled" : ""}></div></div>
        <div class="checks" style="margin-top:12px"><label><input type="checkbox" id="p-detail" ${showDetail ? "checked" : ""}> Show each Mass intention under each priest</label></div>
        <div class="btn-row"><button class="btn" onclick="window.print()">🖨 Print</button><button class="btn ghost" id="p-csv">Download spreadsheet (CSV)</button></div></div>
      <div class="panel">${printHead("Special intention Masses by priest", sub)}
        <h3 class="no-print">Special intention Masses by priest</h3><p class="muted no-print">${esc(sub)}</p>
        <div class="stats"><div class="stat"><div class="v">${T.ints}</div><div class="l">Intentions</div></div><div class="stat"><div class="v">${money(T.fees)}</div><div class="l">Offerings</div></div><div class="stat"><div class="v">${T.masses}</div><div class="l">Masses celebrated</div></div></div>
        <div class="table-wrap"><table><thead><tr><th>Celebrant</th><th class="num">Masses celebrated</th><th class="num">Masses with intentions</th><th class="num">Intentions</th><th class="num">Offerings</th></tr></thead>
        <tbody>${rows || `<tr><td colspan="5" class="muted">No Masses in this period.</td></tr>`}<tr class="total"><td>Total</td><td class="num">${T.masses}</td><td class="num">${T.withInt}</td><td class="num">${T.ints}</td><td class="num">${money(T.fees)}</td></tr></tbody></table></div>
        ${detail}</div>`;
    $("#p-preset").addEventListener("change", (e) => { state.prPreset = e.target.value; if (e.target.value === "custom") { state.prFrom = from; state.prTo = to; } rerender(); });
    $("#p-from").addEventListener("change", (e) => { state.prFrom = e.target.value; rerender(); });
    $("#p-to").addEventListener("change", (e) => { state.prTo = e.target.value; rerender(); });
    $("#p-detail").addEventListener("change", (e) => { state.prDetail = e.target.checked; rerender(); });
    $("#p-csv").addEventListener("click", () => downloadCSV(`intentions-by-priest-${from}-to-${to}.csv`, csv));
  }

  function reportMonth(el) {
    const month = state.repMonth || todayStr().slice(0, 7);
    const year = month.slice(0, 4);
    const paid = db.bookings.filter((b) => b.status !== "cancelled");
    const inMonth = paid.filter((b) => b.paidAt.slice(0, 7) === month);
    const total = inMonth.reduce((s, b) => s + b.fee, 0);
    const byPriest = {}, byMethod = {};
    for (const b of inMonth) {
      const m = massById(b.massId); const k = m ? m.priestId : "";
      const p = (byPriest[k] = byPriest[k] || { n: 0, f: 0 }); p.n++; p.f += b.fee;
      const meth = (b.method || b.source || "").replace(/ •••• \d+/, "");
      const q = (byMethod[meth] = byMethod[meth] || { n: 0, f: 0 }); q.n++; q.f += b.fee;
    }
    const months = Array.from({ length: 12 }, (_, i) => `${year}-${pad(i + 1)}`);
    const yearRows = months.map((mk) => { const bs = paid.filter((b) => b.paidAt.slice(0, 7) === mk); return [mk, bs.length, bs.reduce((s, b) => s + b.fee, 0)]; });
    const yTot = yearRows.reduce((s, r) => s + r[2], 0), yN = yearRows.reduce((s, r) => s + r[1], 0);
    const mLabel = (mk) => fmtMonth(parse(mk + "-01"));
    const csv = [["Month", "Intentions paid", "Total received (GBP)"], ...yearRows.map((r) => [mLabel(r[0]), r[1], r[2].toFixed(2)]), ["TOTAL", yN, yTot.toFixed(2)]];
    el.innerHTML = `<div class="panel no-print"><div class="form-row three"><div><label for="mo">Month</label><input type="month" id="mo" value="${month}"></div></div>
        <div class="btn-row"><button class="btn" onclick="window.print()">🖨 Print</button><button class="btn ghost" id="mo-csv">Download year (CSV)</button></div></div>
      <div class="panel">${printHead(`Mass offerings received — ${mLabel(month)}`, "By date payment was received; cancelled intentions excluded")}
        <h3 class="no-print">Mass offerings received — ${esc(mLabel(month))}</h3><p class="muted small no-print">By date the payment was received. Cancelled intentions are excluded.</p>
        <div class="stats"><div class="stat"><div class="v">${money(total)}</div><div class="l">Total received</div></div>
          <div class="stat"><div class="v">${inMonth.length}</div><div class="l">Intentions paid</div></div>
          <div class="stat"><div class="v">${money(inMonth.length ? total / inMonth.length : 0)}</div><div class="l">Average offering</div></div></div>
        <div class="grid-2"><div><h3>By celebrant</h3><table><thead><tr><th>Celebrant</th><th class="num">Intentions</th><th class="num">Received</th></tr></thead><tbody>
          ${Object.entries(byPriest).sort((a, b) => priestName(a[0]).localeCompare(priestName(b[0]))).map(([k, v]) => `<tr><td>${esc(priestName(k))}</td><td class="num">${v.n}</td><td class="num">${money(v.f)}</td></tr>`).join("") || `<tr><td colspan="3" class="muted">None</td></tr>`}
          <tr class="total"><td>Total</td><td class="num">${inMonth.length}</td><td class="num">${money(total)}</td></tr></tbody></table></div>
        <div><h3>By payment method</h3><table><thead><tr><th>Method</th><th class="num">Intentions</th><th class="num">Received</th></tr></thead><tbody>
          ${Object.entries(byMethod).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num">${v.n}</td><td class="num">${money(v.f)}</td></tr>`).join("") || `<tr><td colspan="3" class="muted">None</td></tr>`}</tbody></table></div></div>
        <h3 style="margin-top:28px">Year at a glance — ${year}</h3>
        <table><thead><tr><th>Month</th><th class="num">Intentions paid</th><th class="num">Total received</th></tr></thead><tbody>
        ${yearRows.map((r) => `<tr ${r[0] === month ? 'style="background:#fbf7ef;font-weight:700"' : ""}><td>${esc(mLabel(r[0]))}</td><td class="num">${r[1]}</td><td class="num">${money(r[2])}</td></tr>`).join("")}
        <tr class="total"><td>Total ${year}</td><td class="num">${yN}</td><td class="num">${money(yTot)}</td></tr></tbody></table></div>`;
    $("#mo").addEventListener("change", (e) => { if (e.target.value) { state.repMonth = e.target.value; rerender(); } });
    $("#mo-csv").addEventListener("click", () => downloadCSV(`mass-offerings-${year}.csv`, csv));
  }

  /* ------------------------------------------------------------------ users */
  function viewUsers() {
    const me = currentUser();
    const rows = db.users.map((u) => `<tr><td><b>${esc(u.username)}</b></td><td>${esc(u.name)}</td>
      <td>${u.role === "office" ? `<span class="pill gold">Office — can edit</span>` : `<span class="pill ok">Priest — view only</span>`}</td>
      <td class="num" style="white-space:nowrap"><button class="btn ghost sm" data-reset="${u.id}">Reset password</button>
      ${u.id !== me.id ? `<button class="btn danger sm" data-del="${u.id}">Delete</button>` : `<span class="small muted">(you)</span>`}</td></tr>`).join("");
    app.innerHTML = `<h1>Users</h1>
      <section class="panel"><h3>Staff and clergy accounts</h3><div class="table-wrap"><table><thead><tr><th>Username</th><th>Name</th><th>Access</th><th></th></tr></thead><tbody>${rows}</tbody></table></div></section>
      <section class="panel"><h3>Add a user</h3><form id="f-user">
        <div class="form-row"><div><label for="u-un">Username</label><input id="u-un" required autocomplete="off"></div><div><label for="u-name">Full name</label><input id="u-name" required></div></div>
        <label for="u-role">Access level</label><select id="u-role"><option value="office">Office staff — can view and make changes</option><option value="priest">Priest — can view only</option></select>
        <div class="form-row"><div><label for="u-pw">Password</label><input id="u-pw" type="password" required autocomplete="new-password"></div><div><label for="u-pw2">Confirm password</label><input id="u-pw2" type="password" required autocomplete="new-password"></div></div>
        <div class="hint">At least 8 characters, including a number.</div><div id="u-err" class="error"></div>
        <div class="btn-row"><button class="btn gold">Add user</button></div></form></section>`;
    $("#f-user").addEventListener("submit", (e) => {
      e.preventDefault();
      const un = $("#u-un").value.trim(), name = $("#u-name").value.trim(), pw = $("#u-pw").value, err = $("#u-err");
      if (!/^[a-zA-Z0-9._-]{3,}$/.test(un)) return (err.textContent = "Username: at least 3 letters/numbers, no spaces.");
      if (db.users.some((u) => u.username.toLowerCase() === un.toLowerCase())) return (err.textContent = "That username is already taken.");
      const pe = pwProblem(pw, $("#u-pw2").value); if (pe) return (err.textContent = pe);
      db.users.push(makeUser(un, name || un, $("#u-role").value, pw)); save(); toast("User added."); rerender();
    });
    $$("[data-reset]").forEach((b) => b.addEventListener("click", () => {
      const u = db.users.find((x) => x.id === b.dataset.reset);
      openModal(`<h2>Reset password for ${esc(u.name)}</h2><form id="f-rp"><label for="rp1">New password</label><input id="rp1" type="password" autocomplete="new-password"><label for="rp2">Confirm</label><input id="rp2" type="password" autocomplete="new-password"><div id="rp-err" class="error"></div><div class="btn-row end"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn gold">Set password</button></div></form>`);
      $("#f-rp").addEventListener("submit", (e) => { e.preventDefault(); const pe = pwProblem($("#rp1").value, $("#rp2").value); if (pe) return ($("#rp-err").textContent = pe);
        u.salt = newSalt(); u.hash = hashPw($("#rp1").value, u.salt); save(); closeModal(); toast("Password changed."); });
    }));
    $$("[data-del]").forEach((b) => b.addEventListener("click", () => {
      const u = db.users.find((x) => x.id === b.dataset.del);
      if (u.role === "office" && db.users.filter((x) => x.role === "office").length < 2) return alertModal("Not allowed", "There must always be at least one office account.");
      if (confirm(`Delete the account for ${u.name}?`)) { db.users = db.users.filter((x) => x.id !== u.id); save(); rerender(); }
    }));
  }
  function pwProblem(pw, pw2) {
    if (pw.length < 8 || !/\d/.test(pw)) return "Password must be at least 8 characters and include a number.";
    if (pw !== pw2) return "The two passwords don't match.";
    return "";
  }

  /* ---------------------------------------------------------------- emails */
  function viewEmails() {
    const rows = db.outbox.map((e) => `<tr data-mail="${e.id}" style="cursor:pointer"><td style="white-space:nowrap">${fmtDateTime(e.sentAt)}</td><td>${esc(e.kind || "")}</td><td>${esc(e.to)}</td><td>${esc(e.subject)}</td><td class="small muted">${esc(e.via)}</td></tr>`).join("");
    app.innerHTML = `<h1>Email log</h1><section class="panel"><p class="muted small">Every confirmation and notification email the system has generated. Click a row to read it.${C.demoMode && !C.emailjs.serviceId ? " In demo mode emails are recorded here but not actually sent." : ""}</p>
      <div class="table-wrap"><table><thead><tr><th>When</th><th>Type</th><th>To</th><th>Subject</th><th>Sent via</th></tr></thead><tbody>${rows || `<tr><td colspan="5" class="muted">No emails yet — make a test booking to see one here.</td></tr>`}</tbody></table></div></section>`;
    $$("[data-mail]").forEach((r) => r.addEventListener("click", () => {
      const e = db.outbox.find((x) => x.id === r.dataset.mail);
      openModal(`<div class="email-preview"><div class="email-head"><b>To:</b> ${esc(e.to)}<br><b>Subject:</b> ${esc(e.subject)}<br><b>Sent:</b> ${fmtDateTime(e.sentAt)}</div><pre>${esc(e.body)}</pre></div>`, { wide: true });
    }));
  }

  /* --------------------------------------------------------------- account */
  function viewAccount() {
    const u = currentUser();
    app.innerHTML = `<h1>My account</h1><div class="grid-2">
      <section class="panel"><h3>Change my password</h3><p class="muted small">Signed in as <b>${esc(u.username)}</b> (${esc(u.name)}).</p>
        <form id="f-cp"><label for="cp0">Current password</label><input id="cp0" type="password" autocomplete="current-password">
        <label for="cp1">New password</label><input id="cp1" type="password" autocomplete="new-password"><label for="cp2">Confirm new password</label><input id="cp2" type="password" autocomplete="new-password">
        <div id="cp-err" class="error"></div><div class="btn-row"><button class="btn gold">Change password</button></div></form></section>
      ${canEdit() ? `<section class="panel"><h3>Data &amp; backups</h3>
        <p class="small muted">Download a backup of all Masses, intentions and users, or restore one.</p>
        <div class="btn-row"><button class="btn" id="d-backup">Download backup</button><label class="btn ghost" style="margin:0">Restore backup<input type="file" id="d-restore" accept=".json" hidden></label></div>
        ${C.demoMode ? `<hr style="margin:24px 0;border:none;border-top:1px solid var(--line)"><p class="small muted">Demo only: wipe everything and reload the sample data.</p><button class="btn danger" id="d-reset">Reset demo data</button>` : ""}</section>` : ""}</div>`;
    $("#f-cp").addEventListener("submit", (e) => {
      e.preventDefault();
      if (hashPw($("#cp0").value, u.salt) !== u.hash) return ($("#cp-err").textContent = "Your current password is incorrect.");
      const pe = pwProblem($("#cp1").value, $("#cp2").value); if (pe) return ($("#cp-err").textContent = pe);
      u.salt = newSalt(); u.hash = hashPw($("#cp1").value, u.salt); save(); toast("Password changed."); rerender();
    });
    if (!canEdit()) return;
    $("#d-backup").addEventListener("click", () => {
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(db, null, 1)], { type: "application/json" }));
      a.download = `mass-intentions-backup-${todayStr()}.json`; a.click();
    });
    $("#d-restore").addEventListener("change", (e) => {
      const f = e.target.files[0]; if (!f) return; const rd = new FileReader();
      rd.onload = () => { try { const d = JSON.parse(rd.result); if (!d.masses || !d.users) throw 0; if (!confirm("Replace ALL current data with this backup?")) return; db = d; save(); toast("Backup restored."); rerender(); } catch (x) { alertModal("Restore failed", "That file is not a valid backup."); } };
      rd.readAsText(f);
    });
    const r = $("#d-reset"); if (r) r.addEventListener("click", () => { if (confirm("Reset all demo data?")) { localStorage.removeItem(DB_KEY); sessionStorage.clear(); load(); location.hash = "#/staff"; render(); } });
  }

  /* ------------------------------------------------------------------ start */
  load();
  renderChrome();
  window.addEventListener("hashchange", render);
  window.addEventListener("storage", (e) => { if (e.key === DB_KEY) { load(); if ($("#modal-root").hidden) rerender(); } });
  render();
})();
