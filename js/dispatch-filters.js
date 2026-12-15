// ══════════════════════════════════════════════════════════════
//  ORCHESTRA — Dispatch : filtres « AWB », « Date », « Approval »
//  Barre de filtres Google (puces avec menu) au-dessus du tableau Dispatch.
//    • AWB      : Pas encore livré / Livré / Sans AWB
//    • Date     : Aujourd'hui / 7 derniers jours / 30 derniers jours / Ce mois-ci / période au choix
//    • Destination : valeurs de la colonne DESTINATION
//    • Approval : Vide / Approved / Rejected / Comments (valeurs trouvées)
//  Les filtres s'ajoutent à la recherche et aux autres filtres de l'app.
// ══════════════════════════════════════════════════════════════
(function () {
    "use strict";

    const MENU_RX = /dispatch/i;
    const FONT = `"Google Sans","Google Sans Text",Roboto,"Segoe UI",Arial,sans-serif`;
    const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const pad = n => String(n).padStart(2, "0");
    const F = { awb: "", date: "", from: "", to: "", ap: "", dest: "" };      // filtres actifs (pour la session)

    const cfgAll = () => window.SHEET_CONFIG || {};
    const isDispatch = key => { const c = cfgAll()[key] || {}; return MENU_RX.test(key || "") || MENU_RX.test(c.label || "") || MENU_RX.test(c.sheetName || ""); };
    const active = () => { const st = window.state; return !!(st && st.activeView === "sheet" && isDispatch(st.activeSheet)); };
    const rowsOf = key => ((window.state && window.state.data && window.state.data[key]) || []);

    function colsOf(key) {
        const set = new Set();
        ((cfgAll()[key] || {}).cols || []).forEach(c => c && c.key && set.add(c.key));
        rowsOf(key).slice(0, 30).forEach(r => Object.keys(r).forEach(k => { if (k[0] !== "_") set.add(k); }));
        return [...set];
    }
    const dateCol = key => colsOf(key).find(k => /^\s*date\s*$/i.test(k)) || colsOf(key).find(k => /date/i.test(k) && !/approv/i.test(k)) || "DATE";
    const destCol = key => colsOf(key).find(k => /^\s*destination\s*$/i.test(k)) || colsOf(key).find(k => /destination|dest\b/i.test(k)) || null;
    const destVal = (r, c) => String(c ? (r[c] == null ? "" : r[c]) : "").trim().toUpperCase() || "__empty";
    const apCol = key => colsOf(key).find(k => /approv/i.test(k) && !/file|fichier|attach|pdf|png|date|comment|url/i.test(k)) || null;

    // ── Valeurs d'une ligne ──────────────────────────────────
    function dayOf(v) {
        if (v == null || v === "") return "";
        const t = String(v).trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
        const d = new Date(t);
        if (isNaN(d)) return "";
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    }
    const todayIso = (plus) => { const d = new Date(); d.setDate(d.getDate() + (plus || 0)); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

    function awbState(key, r) {
        const list = typeof window.orcRowAwbs === "function" ? window.orcRowAwbs(key, r) : [];
        if (!list.length) return "none";
        const st = list.map(a => typeof window.orcDhlStatus === "function" ? window.orcDhlStatus(a) : null);
        return st.every(x => x && x.code === "delivered") ? "delivered" : "pending";
    }
    function dateOk(key, r, dc) {
        if (!F.date) return true;
        const d = dayOf(r[dc]);
        if (!d) return false;
        if (F.date === "today") return d === todayIso();
        if (F.date === "7") return d >= todayIso(-6) && d <= todayIso();
        if (F.date === "30") return d >= todayIso(-29) && d <= todayIso();
        if (F.date === "month") return d.slice(0, 7) === todayIso().slice(0, 7);
        if (F.date === "range") return (!F.from || d >= F.from) && (!F.to || d <= F.to);
        return true;
    }
    // « Pending / En attente / TBC » comptent comme vide (même règle que la cloche)
    const apVal = (r, ac) => { const v = String(ac ? (r[ac] == null ? "" : r[ac]) : "").trim(); return !v || /pending|attente|wait|^tbc$|^[-–—?]+$/i.test(v) ? "__empty" : v; };

    function match(key, r, skip) {
        const dc = dateCol(key), ac = apCol(key);
        if (skip !== "awb" && F.awb && awbState(key, r) !== F.awb) return false;
        if (skip !== "date" && !dateOk(key, r, dc)) return false;
        if (skip !== "dest" && F.dest && destVal(r, destCol(key)) !== F.dest) return false;
        if (skip !== "ap" && F.ap && apVal(r, ac).toLowerCase() !== F.ap.toLowerCase()) return false;
        return true;
    }
    const anyOn = () => !!(F.awb || F.date || F.ap || F.dest);

    // ── Styles ───────────────────────────────────────────────
    function css() {
        if (document.getElementById("dspf-css")) return;
        const st = document.createElement("style");
        st.id = "dspf-css";
        st.textContent = `
        #dsp-filter-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 10px 16px 12px; font-family: ${FONT}; }
        #dsp-filter-bar .dspf-lbl { font: 500 13px ${FONT}; color: #5F6368; margin-right: 2px; }
        .dspf-chip { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 8px 0 12px; border: 1px solid #C4C7C5; border-radius: 8px; background: #fff;
            font: 500 13px ${FONT}; color: #444746; cursor: pointer; white-space: nowrap; }
        .dspf-chip:hover { background: #F1F3F4; }
        .dspf-chip svg { width: 18px; height: 18px; fill: currentColor; }
        .dspf-chip.on { background: #D3E3FD; border-color: #D3E3FD; color: #041E49; }
        .dspf-chip .dspf-x { display: none; width: 18px; height: 18px; border-radius: 50%; align-items: center; justify-content: center; }
        .dspf-chip.on .dspf-x { display: inline-flex; } .dspf-chip.on .dspf-dd { display: none; }
        .dspf-chip .dspf-x:hover { background: rgba(4,30,73,.12); }
        .dspf-clear { height: 32px; padding: 0 12px; border: none; border-radius: 16px; background: transparent; color: #0B57D0; font: 500 13px ${FONT}; cursor: pointer; }
        .dspf-clear:hover { background: rgba(11,87,208,.08); }
        .dspf-count { font: 400 13px ${FONT}; color: #5F6368; margin-left: 4px; }
        .dspf-menu { position: fixed; z-index: 12500; min-width: 240px; max-width: 320px; max-height: 60vh; overflow-y: auto; background: #fff; border-radius: 8px; padding: 8px 0;
            box-shadow: 0 2px 6px 2px rgba(60,64,67,.15), 0 1px 2px rgba(60,64,67,.3); font-family: ${FONT}; animation: dspfIn .14s ease-out; }
        @keyframes dspfIn { from { opacity: 0; transform: translateY(-4px) scale(.98); } to { opacity: 1; transform: none; } }
        .dspf-it { display: flex; align-items: center; gap: 12px; width: 100%; height: 40px; padding: 0 16px; border: none; background: transparent; text-align: left;
            font: 400 14px ${FONT}; color: #1F1F1F; cursor: pointer; }
        .dspf-it:hover { background: #F1F3F4; }
        .dspf-it .ck { width: 18px; display: inline-flex; color: #0B57D0; } .dspf-it .ck svg { width: 18px; height: 18px; fill: currentColor; }
        .dspf-it .dot { width: 10px; height: 10px; border-radius: 50%; flex-shrink: 0; }
        .dspf-it em { margin-left: auto; font-style: normal; font-size: 12px; color: #5F6368; }
        .dspf-it.sel { background: #E8F0FE; }
        .dspf-sep { height: 1px; background: #E3E3E3; margin: 6px 0; }
        .dspf-range { display: flex; flex-direction: column; gap: 8px; padding: 6px 16px 8px; }
        .dspf-range label { display: flex; align-items: center; justify-content: space-between; gap: 10px; font: 400 13px ${FONT}; color: #444746; }
        .dspf-range input { height: 34px; border: 1px solid #747775; border-radius: 6px; padding: 0 8px; font: 400 13px ${FONT}; color: #1F1F1F; }
        .dspf-range input:focus { outline: none; border: 2px solid #0B57D0; padding: 0 7px; }
        .dspf-range button { align-self: flex-end; height: 32px; padding: 0 16px; border: none; border-radius: 16px; background: #0B57D0; color: #fff; font: 500 13px ${FONT}; cursor: pointer; }
        `;
        document.head.appendChild(st);
    }

    const ICO = {
        awb: '<svg viewBox="0 0 24 24"><path d="M20 8h-3V4H3c-1.1 0-2 .9-2 2v11h2c0 1.66 1.34 3 3 3s3-1.34 3-3h6c0 1.66 1.34 3 3 3s3-1.34 3-3h2v-5l-3-4zM6 18.5c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm13.5-9 1.96 2.5H17V9.5h2.5zM18 18.5c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5z"/></svg>',
        date: '<svg viewBox="0 0 24 24"><path d="M19 4h-1V2h-2v2H8V2H6v2H5a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2V6a2 2 0 00-2-2zm0 16H5V10h14v10zm0-12H5V6h14v2z"/></svg>',
        dest: '<svg viewBox="0 0 24 24"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 010-5 2.5 2.5 0 010 5z"/></svg>',
        ap: '<svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6zm-3.06 16L7.4 14.46l1.41-1.41 2.12 2.12 4.24-4.24 1.41 1.41L10.94 18zM13 9V3.5L18.5 9H13z"/></svg>',
        dd: '<svg class="dspf-dd" viewBox="0 0 24 24"><path d="M7 10l5 5 5-5z"/></svg>',
        x: '<span class="dspf-x" title="Retirer le filtre"><svg viewBox="0 0 24 24" style="width:14px;height:14px"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg></span>',
        ck: '<svg viewBox="0 0 24 24"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>'
    };
    const fmt = d => { const x = new Date(d + "T12:00:00"); return isNaN(x) ? d : x.toLocaleDateString("fr-FR", { day: "2-digit", month: "short" }); };

    // ── Libellés des puces ───────────────────────────────────
    const AWB_OPT = [["pending", "Pas encore livré", "#E8710A"], ["delivered", "Livré", "#188038"], ["none", "Sans AWB", "#9AA0A6"]];
    const DATE_OPT = [["today", "Aujourd'hui"], ["7", "7 derniers jours"], ["30", "30 derniers jours"], ["month", "Ce mois-ci"]];
    const AP_COLOR = { __empty: "#F9AB00", approved: "#188038", rejected: "#D93025", comments: "#9334E6" };
    function chipLabel(kind) {
        if (kind === "awb") return F.awb ? "AWB : " + AWB_OPT.find(o => o[0] === F.awb)[1] : "AWB";
        if (kind === "date") {
            if (!F.date) return "Date";
            if (F.date === "range") return "Date : " + (F.from ? fmt(F.from) : "…") + " → " + (F.to ? fmt(F.to) : "…");
            return "Date : " + DATE_OPT.find(o => o[0] === F.date)[1];
        }
        if (kind === "dest") return F.dest ? "Destination : " + (F.dest === "__empty" ? "Non renseignée" : F.dest) : "Destination";
        if (kind === "ap") return F.ap ? "Approval : " + (F.ap === "__empty" ? "Vide" : F.ap) : "Approval";
        return "";
    }

    // ── Barre ────────────────────────────────────────────────
    function bar() {
        let b = document.getElementById("dsp-filter-bar");
        if (!active()) { if (b) b.style.display = "none"; return; }
        css();
        if (!b) {
            const wrap = document.querySelector(".table-wrap");
            if (!wrap) return;
            b = document.createElement("div");
            b.id = "dsp-filter-bar";
            b.setAttribute("role", "toolbar");
            b.setAttribute("aria-label", "Filtres Dispatch");
            wrap.parentNode.insertBefore(b, wrap);
            b.addEventListener("click", e => {
                const x = e.target.closest(".dspf-x");
                const chip = e.target.closest(".dspf-chip");
                if (x && chip) {
                    e.stopPropagation();
                    const k = chip.dataset.k;
                    if (k === "date") { F.date = ""; F.from = ""; F.to = ""; } else F[k] = "";
                    apply(); return;
                }
                if (chip) { openMenu(chip); return; }
                if (e.target.closest(".dspf-clear")) { F.awb = F.date = F.from = F.to = F.ap = F.dest = ""; apply(); }
            });
        }
        b.style.display = "flex";
        const key = window.state.activeSheet;
        const shown = (window.state.filteredData || []).length, total = rowsOf(key).length;
        b.innerHTML = `<span class="dspf-lbl">Filtrer</span>` +
            ["awb", "date", "dest", "ap"].map(k => {
                const on = k === "date" ? !!F.date : !!F[k];
                return `<button type="button" class="dspf-chip${on ? " on" : ""}" data-k="${k}" aria-haspopup="menu">${ICO[k]}<span>${esc(chipLabel(k))}</span>${ICO.dd}${ICO.x}</button>`;
            }).join("") +
            (anyOn() ? `<button type="button" class="dspf-clear">Effacer les filtres</button><span class="dspf-count">${shown} / ${total} ligne${total > 1 ? "s" : ""}</span>` : "");
    }

    // ── Menus ────────────────────────────────────────────────
    function closeMenu() { const m = document.querySelector(".dspf-menu"); if (m) m.remove(); document.removeEventListener("mousedown", outside, true); }
    function outside(e) { if (!e.target.closest(".dspf-menu") && !e.target.closest(".dspf-chip")) closeMenu(); }

    function openMenu(chip) {
        const k = chip.dataset.k;
        const was = document.querySelector(`.dspf-menu[data-k="${k}"]`);
        closeMenu();
        if (was) return;
        const key = window.state.activeSheet;
        const base = rowsOf(key).filter(r => match(key, r, k));      // compte avec les autres filtres
        const m = document.createElement("div");
        m.className = "dspf-menu"; m.dataset.k = k; m.setAttribute("role", "menu");
        const item = (val, label, n, color) => `<button type="button" role="menuitemradio" class="dspf-it${F[k] === val ? " sel" : ""}" data-v="${esc(val)}">
            <span class="ck">${F[k] === val ? ICO.ck : ""}</span>${color ? `<span class="dot" style="background:${color}"></span>` : ""}${esc(label)}${n != null ? `<em>${n}</em>` : ""}</button>`;
        let html = "";
        if (k === "awb") {
            const cnt = {}; base.forEach(r => { const s = awbState(key, r); cnt[s] = (cnt[s] || 0) + 1; });
            html = item("", "Tous", base.length) + `<div class="dspf-sep"></div>` + AWB_OPT.map(o => item(o[0], o[1], cnt[o[0]] || 0, o[2])).join("");
        } else if (k === "dest") {
            const dc = destCol(key);
            if (!dc) html = `<div style="padding:10px 16px;font-size:13px;color:#5F6368">Pas de colonne DESTINATION dans ce menu.</div>`;
            else {
                const cnt = {}; base.forEach(r => { const v = destVal(r, dc); cnt[v] = (cnt[v] || 0) + 1; });
                const vals = Object.keys(cnt).filter(v => v !== "__empty").sort((a, b) => cnt[b] - cnt[a] || a.localeCompare(b));
                if (cnt.__empty) vals.push("__empty");
                html = item("", "Toutes", base.length) + `<div class="dspf-sep"></div>` +
                    vals.map(v => item(v, v === "__empty" ? "Non renseignée" : v, cnt[v])).join("");
            }
        } else if (k === "ap") {
            const ac = apCol(key);
            if (!ac) html = `<div style="padding:10px 16px;font-size:13px;color:#5F6368">Pas de colonne APPROVAL dans ce menu.</div>`;
            else {
                const cnt = {}; base.forEach(r => { const v = apVal(r, ac); cnt[v] = (cnt[v] || 0) + 1; });
                const vals = ["__empty", "Approved", "Rejected", "Comments"];
                Object.keys(cnt).forEach(v => { if (!vals.some(x => x.toLowerCase() === v.toLowerCase())) vals.push(v); });
                const n = v => Object.keys(cnt).filter(x => x.toLowerCase() === v.toLowerCase()).reduce((s, x) => s + cnt[x], 0);
                html = item("", "Tous", base.length) + `<div class="dspf-sep"></div>` +
                    vals.map(v => item(v, v === "__empty" ? "Vide (en attente)" : v, n(v), AP_COLOR[v.toLowerCase()] || "#5F6368")).join("");
            }
        } else if (k === "date") {
            const dc = dateCol(key);
            const save = F.date; const cnt = {};
            DATE_OPT.forEach(o => { F.date = o[0]; cnt[o[0]] = base.filter(r => dateOk(key, r, dc)).length; });
            F.date = save;
            html = item("", "Toutes les dates", base.length) + `<div class="dspf-sep"></div>` +
                DATE_OPT.map(o => item(o[0], o[1], cnt[o[0]])).join("") + `<div class="dspf-sep"></div>` +
                `<div class="dspf-range"><label>Du <input type="date" class="dspf-from" value="${esc(F.from)}"></label>
                 <label>Au <input type="date" class="dspf-to" value="${esc(F.to)}"></label>
                 <button type="button" class="dspf-ok">Appliquer la période</button></div>`;
        }
        m.innerHTML = html;
        document.body.appendChild(m);
        const r = chip.getBoundingClientRect();
        m.style.left = Math.min(r.left, window.innerWidth - m.offsetWidth - 8) + "px";
        m.style.top = (r.bottom + 4) + "px";
        m.querySelectorAll(".dspf-it").forEach(b => b.onclick = () => {
            if (k === "date") { F.date = b.dataset.v; F.from = ""; F.to = ""; } else F[k] = b.dataset.v;
            closeMenu(); apply();
        });
        const ok = m.querySelector(".dspf-ok");
        if (ok) ok.onclick = () => {
            F.from = m.querySelector(".dspf-from").value; F.to = m.querySelector(".dspf-to").value;
            if (F.from && F.to && F.from > F.to) { const t = F.from; F.from = F.to; F.to = t; }
            F.date = (F.from || F.to) ? "range" : "";
            closeMenu(); apply();
        };
        setTimeout(() => document.addEventListener("mousedown", outside, true), 0);
    }

    function apply() {
        if (typeof window.applyFilters === "function") window.applyFilters();
        else if (typeof window.renderTable === "function") window.renderTable();
    }

    // ── Filtrage : juste avant l'affichage du tableau ─────────
    function hook() {
        if (typeof window.renderTable !== "function" || window.renderTable._dspFilt) return;
        const orig = window.renderTable;
        const w = function () {
            try {
                if (active() && anyOn() && Array.isArray(window.state.filteredData)) {
                    const key = window.state.activeSheet;
                    window.state.filteredData = window.state.filteredData.filter(r => match(key, r));
                }
            } catch (e) { console.warn("[Dispatch filtres]", e); }
            const res = orig.apply(this, arguments);
            try { bar(); } catch (_) {}
            return res;
        };
        Object.keys(orig).forEach(k => { w[k] = orig[k]; });
        w._dspFilt = true;
        window.renderTable = w;
    }
    window.orcDispatchFilters = F;
    function init() { hook(); try { bar(); } catch (_) {} setInterval(() => { hook(); try { if (!active()) bar(); } catch (_) {} }, 1500); }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
