// ══════════════════════════════════════════════════════════════
//  ORCHESTRA — AWB cliquables (DHL) + arrivée estimée
//
//  • Sample et Pre Shipment : chaque numéro AWB de la colonne « AWB »
//    devient un lien qui ouvre son suivi DHL (nouvel onglet).
//  • Pre Shipment : pour un PSS envoyé et pas encore approuvé/refusé,
//    une puce « ≈ arrivée … » donne une ESTIMATION (DHL Express,
//    jours ouvrés selon la destination). Ce n'est pas le suivi réel.
//  • Statut réel lu dans les e-mails DHL (Apps Script « DhlMail.gs ») :
//    puce « Livré 12 déc. », « En transit », « En douane »… à côté de l'AWB.
//    Un clic ouvre la chronologie. Quand le vrai statut est connu,
//    il remplace l'estimation.
// ══════════════════════════════════════════════════════════════
(function () {
    "use strict";

    const DHL_URL = n => `https://www.dhl.com/mg-fr/home/tracking.html?tracking-id=${encodeURIComponent(n)}&submit=1`;
    const SHEETS = ["sample", "preship"];
    // Menus sans colonne AWB : le numéro est tapé dans Remarks / Comments
    const NOTE_SHEETS = ["ordering"];
    const NOTE_COL = /^\s*(remarks?|comments?|commentaires?|notes?)\s*$/i;
    // « AWB 1234567890 », « DHL: 12 3456 7890 », « LTA n° 1234567890 », « tracking # … »
    const NOTE_AWB = /(?:awb|dhl|lta|waybill|tracking|suivi)\s*(?:n[°ºo]\.?|no\.?|num(?:[ée]ro)?\.?|#)?\s*[:\-]?\s*((?:\d[\s.]?){9}\d|JD\d{16,18})/gi;
    function awbsInNote(text) {
        const s = String(text || ""), out = [];
        let m; NOTE_AWB.lastIndex = 0;
        while ((m = NOTE_AWB.exec(s))) { const n = m[1].replace(/[\s.]/g, "").toUpperCase(); if (!out.includes(n)) out.push(n); }
        // un numéro déjà connu du suivi DHL (saisi dans l'admin, e-mail…) compte aussi, même sans mot-clé
        (s.match(/\b\d{10}\b/g) || []).forEach(n => { if (DHL.map[n] && !out.includes(n)) out.push(n); });
        return out;
    }
    const noteKeyOf = row => Object.keys(row || {}).find(k => NOTE_COL.test(k));
    // Colonnes qui contiennent un numéro de suivi (dans n'importe quel menu, menus perso compris)
    const TRACK_COL = /^\s*awb\b|tracking|waybill|\blta\b|\bdhl\b|\btnt\b|n[°o]\s*de\s*suivi/i;
    const isTrackCol = k => TRACK_COL.test(String(k || "")) && !NOTE_COL.test(String(k || "")) && String(k).charAt(0) !== "_";
    function trackColsOf(sheet) {
        const cfg = (window.SHEET_CONFIG || {})[sheet];
        const keys = new Set();
        ((cfg && cfg.cols) || []).forEach(c => { if (isTrackCol(c.key)) keys.add(c.key); });
        (((window.state && window.state.data) || {})[sheet] || []).slice(0, 30).forEach(r => Object.keys(r).forEach(k => { if (isTrackCol(k)) keys.add(k); }));
        return [...keys];
    }
    const hasTracking = sheet => SHEETS.includes(sheet) || trackColsOf(sheet).length > 0;
    // Délais DHL Express habituels depuis Madagascar (jours ouvrés) — estimation
    const TRANSIT = { MAURITIUS: 2, HEADQUARTERS: 4, ARRAS: 4 };
    const TRANSIT_DEFAULT = 4;

    const esc = v => String(v ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

    function css() {
        if (document.getElementById("awb-dhl-css")) return;
        const st = document.createElement("style");
        st.id = "awb-dhl-css";
        st.textContent = `
        a.awb-link{display:inline-flex;align-items:center;gap:5px;color:#0b57d0;text-decoration:none;font-weight:500;border-radius:6px;padding:1px 4px;margin:-1px -4px;white-space:nowrap;}
        a.awb-link:hover{background:#e8f0fe;text-decoration:underline;}
        a.awb-link .awb-dhl{display:inline-flex;align-items:center;justify-content:center;height:14px;padding:0 4px;border-radius:3px;background:#ffcc00;color:#d40511;font:900 8.5px/14px Arial,sans-serif;letter-spacing:.3px;font-style:italic;}
        .awb-eta{display:inline-flex;align-items:center;gap:4px;margin-left:8px;height:20px;padding:0 8px;border-radius:10px;font:500 11px/20px 'Google Sans',Roboto,Arial,sans-serif;white-space:nowrap;cursor:help;}
        .awb-eta.wait{background:#e8f0fe;color:#0b57d0;} .awb-eta.late{background:#fef7e0;color:#8a4b00;}
        .awb-st{display:inline-flex;align-items:center;gap:5px;margin-left:8px;height:22px;padding:0 9px 0 7px;border-radius:11px;border:none;cursor:pointer;
            font:500 11.5px/22px 'Google Sans',Roboto,Arial,sans-serif;white-space:nowrap;vertical-align:middle;}
        .awb-st i{width:14px;height:14px;display:inline-flex;flex-shrink:0;} .awb-st i svg{width:100%;height:100%;fill:currentColor;}
        .awb-st:hover{filter:brightness(.96);box-shadow:0 1px 2px rgba(60,64,67,.25);}
        .awb-st.delivered{background:#137333;color:#fff;font-weight:500;} .awb-st.out{background:#e4f7fb;color:#007b83;}
        .awb-st.transit{background:#e8f0fe;color:#0b57d0;} .awb-st.shipped{background:#fff;color:#5f6368;box-shadow:inset 0 0 0 1px #c4c7c5;}
        .awb-st.customs{background:#f3e8fd;color:#8430ce;}
        .awb-st.issue{background:#fce8e6;color:#c5221f;} .awb-st.info{background:#f1f3f4;color:#444746;}
        .awb-cell{display:flex;flex-direction:column;gap:6px;padding:2px 0;}
        .awb-blk{display:flex;flex-direction:column;gap:2px;}
        .awb-l1{display:flex;align-items:center;gap:0;white-space:nowrap;}
        .awb-l2{display:flex;align-items:center;gap:4px;font:400 11.5px/15px Roboto,Arial,sans-serif;color:#5f6368;white-space:nowrap;padding-left:2px;}
        .awb-l2 i{width:13px;height:13px;display:inline-flex;flex-shrink:0;} .awb-l2 i svg{width:100%;height:100%;fill:currentColor;}
        .awb-l2.stale{color:#b06000;}
        .awb-note{margin-top:6px;padding-top:6px;border-top:1px dashed #dadce0;white-space:normal;}
                .dt-big{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:2px 0 14px;}
        .dt-big .awb-st{margin:0;height:30px;font-size:14px;padding:0 14px 0 11px;border-radius:15px;cursor:default;}
        .dt-big .awb-st i{width:18px;height:18px;}
        .dt-eta{font-size:13px;color:#444746;}
        .dt-tl{position:relative;margin:4px 0 0;padding:0;}
        .dt-ev{position:relative;padding:0 0 14px 26px;}
        .dt-ev:before{content:"";position:absolute;left:6px;top:16px;bottom:-2px;width:2px;background:#e3e3e3;}
        .dt-ev:last-child:before{display:none;}
        .dt-ev b.dot{position:absolute;left:0;top:3px;width:10px;height:10px;border-radius:50%;border:2px solid currentColor;background:#fff;box-sizing:content-box;}
        
        .dt-tl .l1{font-size:14px;color:#1f1f1f;font-weight:500;} .dt-tl .l2{font-size:12.5px;color:#5f6368;margin-top:2px;}
        #awb-scan-btn{position:relative;display:inline-flex;align-items:center;justify-content:center;width:40px;height:40px;padding:0;border:none;border-radius:12px;
            background:#ffcc00;cursor:pointer;flex-shrink:0;overflow:hidden;transition:box-shadow .15s,transform .1s;margin-right:8px;}
        #awb-scan-btn:hover{box-shadow:0 1px 3px rgba(60,64,67,.3),0 4px 8px 3px rgba(60,64,67,.15);}
        #awb-scan-btn:active{transform:scale(.95);}
        #awb-scan-btn:focus-visible{outline:2px solid #0b57d0;outline-offset:2px;}
        #awb-scan-btn svg{width:28px;height:28px;display:block;}
        #awb-scan-btn .laser{position:absolute;left:4px;right:4px;top:50%;height:2px;margin-top:-1px;border-radius:1px;background:#d40511;box-shadow:0 0 4px rgba(212,5,17,.7);opacity:0;}
        #awb-scan-btn:hover .laser,#awb-scan-btn.busy .laser{opacity:.9;animation:awbLaser 1.1s ease-in-out infinite;}
        @keyframes awbLaser{0%,100%{top:22%;}50%{top:78%;}}
        @media (prefers-reduced-motion:reduce){#awb-scan-btn .laser{animation:none!important;}}

        .scan-load{display:flex;align-items:center;gap:10px;font-size:13px;color:#0b57d0;margin:0 0 12px;}
        .scan-kpi{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin-bottom:12px;}
        .scan-kpi div{border-radius:14px;padding:10px 8px;text-align:center;} .scan-kpi b{display:block;font:500 22px 'Google Sans',Roboto,sans-serif;}
        .scan-kpi span{font-size:12px;}
        .scan-list{max-height:46vh;overflow:auto;border:1px solid #e3e3e3;border-radius:16px;}
        .scan-row{display:flex;align-items:center;gap:12px;padding:9px 14px;border-top:1px solid #f1f3f4;cursor:pointer;}
        .scan-row:first-child{border-top:none;} .scan-row:hover{background:#f8fafd;}
        .scan-row .awb-st{margin:0;width:168px;flex-shrink:0;justify-content:flex-start;overflow:hidden;text-overflow:ellipsis;}
        .scan-tx{flex:1;min-width:0;} .scan-tx .t1{font-size:13.5px;color:#1f1f1f;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
        .scan-tx .t2{font-size:12px;color:#5f6368;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:1px;}
        .scan-empty{padding:24px;text-align:center;color:#5f6368;font-size:13px;}
        @media (max-width:600px){.scan-kpi{grid-template-columns:repeat(3,1fr)}}
        .dt-src{font-size:12px;color:#5f6368;margin-top:6px;padding:10px 12px;border-radius:12px;background:#f8fafd;}`;
        document.head.appendChild(st);
    }

    // Numéros de suivi dans un texte (10 chiffres DHL Express, ou code long avec ≥ 8 chiffres)
    function linkify(text) {
        const s = String(text || "");
        return esc(s).replace(/\b([A-Z]{0,4}\d[\dA-Z]{7,24})\b/gi, (m) => {
            if ((m.match(/\d/g) || []).length < 8) return m;
            return `<a class="awb-link" href="${DHL_URL(m)}" target="_blank" rel="noopener" title="Suivre ${m} sur DHL" data-awb="${m}"><span class="awb-dhl">DHL</span>${m}</a>`;
        });
    }

    function parseDate(v) {
        if (!v) return null;
        if (v instanceof Date) return isNaN(v) ? null : v;
        const s = String(v).trim();
        let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (m) { const d = new Date(s.length > 10 ? s : `${m[1]}-${m[2]}-${m[3]}T12:00:00`); return isNaN(d) ? null : d; }
        m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
        if (m) {   // Sheet : M/D/YYYY (D/M si le 1er nombre > 12)
            let a = +m[1], b = +m[2]; const [mo, da] = a > 12 ? [b, a] : [a, b];
            return new Date(+m[3], mo - 1, da, 12);
        }
        const d = new Date(s); return isNaN(d) ? null : d;
    }
    function addBusinessDays(d, n) {
        const r = new Date(d); let k = 0;
        while (k < n) { r.setDate(r.getDate() + 1); const w = r.getDay(); if (w !== 0 && w !== 6) k++; }
        return r;
    }

    function etaChip(row) {
        const sent = parseDate(row["PSS Sending"]);
        if (!sent) return "";
        const appr = String(row["Approval"] || "").trim().toLowerCase();
        if (appr === "approved" || appr === "rejected") return "";
        const dest = String(row["Destination"] || "").trim().toUpperCase();
        const days = TRANSIT[dest] || TRANSIT_DEFAULT;
        const eta = addBusinessDays(sent, days);
        const today = new Date(); today.setHours(0, 0, 0, 0);
        const label = eta.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" });
        const tip = `Estimation : envoyé le ${sent.toLocaleDateString("fr-FR")} + ${days} jours ouvrés DHL Express${dest ? " vers " + dest : ""}. Cliquez sur l'AWB pour le suivi réel.`;
        return eta < today
            ? `<span class="awb-eta late" title="${esc(tip)}">≈ devrait être arrivé (${label})</span>`
            : `<span class="awb-eta wait" title="${esc(tip)}">≈ arrivée ${label}</span>`;
    }

    // ── Statut réel (lu dans les e-mails DHL par Apps Script) ──
    const CACHE_KEY = "orc_dhl_cache";
    const OWNER = "mcformation1@gmail.com";
    let DHL = { map: {}, syncedAt: "" };
    try { const c = JSON.parse(localStorage.getItem(CACHE_KEY) || "null"); if (c && c.map) DHL = c; } catch (_) {}
    const shortDate = iso => { const d = parseDate(iso); if (!d) return "";
        const o = { day: "numeric", month: "short" }; if (d.getFullYear() !== new Date().getFullYear()) o.year = "numeric";
        return d.toLocaleDateString("fr-FR", o); };
    const longDate = iso => { const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" }) + " · " + d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }); };
    const ago = iso => { if (!iso) return "jamais"; const m = Math.round((Date.now() - new Date(iso)) / 60000); return m < 1 ? "à l'instant" : m < 60 ? `il y a ${m} min` : m < 1440 ? `il y a ${Math.round(m / 60)} h` : `le ${shortDate(iso)}`; };
    const awbsOf = v => (String(v || "").match(/[A-Z]{0,4}\d[\dA-Z]{7,24}/gi) || []).filter(n => (n.match(/\d/g) || []).length >= 8).map(n => n.toUpperCase());

    const CODE_COLOR = { delivered: "#137333", out: "#007b83", transit: "#0b57d0", shipped: "#5f6368", customs: "#8430ce", issue: "#c5221f", info: "#5f6368" };
    // Livré : la date de livraison est toujours affichée, même ancienne (avec l'année si besoin)
    const recentDelivery = r => r.code === "delivered" && !!r.at;
    function chipText(r) {
        if (r.code === "delivered") return recentDelivery(r) ? `Livré le ${shortDate(r.at)}` : "Livré";
        if (r.eta && r.code !== "issue") return `${r.label} · prévu ${shortDate(r.eta)}`;
        return r.label || "Notification DHL";
    }
    // Une icône par statut, pour ne pas confondre (livré = coche dans un rond plein)
    const ST_ICON = {
        delivered: "M12 2a10 10 0 100 20 10 10 0 000-20zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z",
        out: "M20 8h-3V4H3c-1.1 0-2 .9-2 2v11h2a3 3 0 006 0h6a3 3 0 006 0h2v-5l-3-4zM6 18.5a1.5 1.5 0 110-3 1.5 1.5 0 010 3zm13.5-9l1.96 2.5H17V9.5h2.5zM18 18.5a1.5 1.5 0 110-3 1.5 1.5 0 010 3z",
        transit: "M21 16v-2l-8-5V3.5a1.5 1.5 0 00-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z",
        shipped: "M20 2H4c-1 0-2 .9-2 2v3.01c0 .72.43 1.34 1 1.69V20c0 1.1 1.1 2 2 2h14c.9 0 2-.9 2-2V8.7c.57-.35 1-.97 1-1.69V4c0-1.1-1-2-2-2zm-5 12H9v-2h6v2zm5-7H4V4h16v3z",
        customs: "M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm0 10.99h7c-.53 4.12-3.28 7.79-7 8.94V12H5V6.3l7-3.11v8.8z",
        issue: "M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z",
        info: "M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z"
    };
    const stIcon = c => `<svg viewBox="0 0 24 24"><path d="${ST_ICON[c] || ST_ICON.info}"/></svg>`;
    function statusChip(awb) {
        const r = DHL.map[awb]; if (!r) return "";
        return `<button type="button" class="awb-st ${esc(r.code || "info")}" data-awb-st="${esc(awb)}" title="${esc(((r.events || [])[0] || {}).loc ? "Dernier lieu : " + r.events[0].loc + " — " : "")}Suivi DHL d'après vos e-mails — cliquer pour le détail"><i>${stIcon(r.code)}</i>${esc(chipText(r))}</button>`;
    }

    let _loadedOnce = false;
    async function gas(action, extra) {
        const url = window.GOOGLE_APPS_SCRIPT_URL;
        if (!url || url === "YOUR_WEB_APP_URL_HERE") throw new Error("URL Apps Script manquante");
        const res = await fetch(url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, redirect: "follow", body: JSON.stringify(Object.assign({ action }, extra || {})) });
        const j = await res.json();
        if (j.status !== "ok") throw new Error(j.message || "Erreur Apps Script");
        const map = {};
        (j.data || []).forEach(r => { map[String(r.awb).toUpperCase()] = r; });
        // Lecture automatique (toutes les 3 min) : si rien n'a changé, on ne touche à rien
        const sig = m => Object.keys(m).sort().map(k => k + ":" + m[k].code + ":" + m[k].at).join("|");
        const silent = action === "GET_DHL_STATUS";
        if (silent && DHL.syncedAt === (j.syncedAt || "") && sig(DHL.map) === sig(map) && _loadedOnce) return DHL;
        _loadedOnce = true;
        DHL = { map, syncedAt: j.syncedAt || "" };
        try { localStorage.setItem(CACHE_KEY, JSON.stringify(DHL)); } catch (_) {}
        // Mise à jour faite ailleurs (admin, autre utilisateur, tâche horaire) : sans message
        refresh(!silent);
        return DHL;
    }
    // ── Ordering : AWB livré → Delivery Status « Delivered » automatiquement ──
    // Règle : la ligne a au moins un AWB (dans Remarks / Comments ou colonne AWB),
    // TOUS ses AWB sont « Livré » chez DHL, la commande n'est pas annulée et
    // Delivery Status n'est pas déjà « Delivered ».
    const _autoDone = new Set();
    async function autoDeliver(loud) {
        const st = window.state;
        const rows = st && st.data && st.data.ordering;
        if (!rows || !rows.length || !Object.keys(DHL.map).length) return;
        if (typeof window.orcRole === "function" && window.orcRole() === "viewer") return;
        const send = window.sendRequest || (typeof sendRequest === "function" ? sendRequest : null);
        if (!send) return;
        const todo = rows.filter(r => {
            if (/deliver/i.test(r["Delivery Status"] || "") || /cancel/i.test(r.Status || "")) return false;
            const list = awbsInNote(r[noteKeyOf(r)]).concat(r.AWB ? awbsOf(r.AWB) : []).filter((x, i, a) => a.indexOf(x) === i);
            if (!list.length) return false;
            if (!list.every(a => (DHL.map[a] || {}).code === "delivered")) return false;
            const key = r._rowIndex + "|" + list.join(",");
            if (_autoDone.has(key)) return false;
            _autoDone.add(key);
            r._autoAwbs = list;
            return true;
        });
        if (!todo.length) return;
        const ok = [];
        for (const r of todo) {
            const before = r["Delivery Status"];
            try {
                await send("UPDATE", { data: { "Delivery Status": "Delivered" }, rowIndex: r._rowIndex }, "ordering");
                r["Delivery Status"] = "Delivered";
                ok.push(r);
            } catch (e) {
                r["Delivery Status"] = before;
                console.info("[AWB] passage auto en Delivered impossible :", e.message);
            }
            delete r._autoAwbs;
        }
        if (!ok.length) return;
        try { if (typeof window.applyFilters === "function") window.applyFilters(); } catch (_) {}
        try { if (st.activeView === "sheet" && st.activeSheet === "ordering" && typeof window.renderTable === "function") window.renderTable(); } catch (_) {}
        try { if (typeof window.updateGlobalNotifBadge === "function") window.updateGlobalNotifBadge(); } catch (_) {}
        const names = ok.map(r => [r.Style, r.Trims].filter(Boolean).join(" · ")).slice(0, 3).join(", ");
        if (loud && typeof window.showToast === "function")
            window.showToast(`Ordering : ${ok.length} ligne${ok.length > 1 ? "s" : ""} passée${ok.length > 1 ? "s" : ""} en Delivered (AWB livré chez DHL) — ${names}${ok.length > 3 ? "…" : ""}`, "success", 7000);
    }
    window.orcAwbAutoDeliver = autoDeliver;

    function load() { gas("GET_DHL_STATUS").catch(e => console.info("[AWB] statut DHL indisponible :", e.message)); }
    function refresh(loud) {
        document.querySelectorAll('#table-body td[data-awb-done]').forEach(td => delete td.dataset.awbDone);
        enhance();
        autoDeliver(!!loud).catch(e => console.info("[AWB]", e.message));
        try { if (typeof window.updateGlobalNotifBadge === "function") window.updateGlobalNotifBadge(); } catch (_) {}
    }

    // ── Fenêtre de détail ──────────────────────────────────────
    function openDetail(awb) {
        const r = DHL.map[awb];
        if (!r || typeof window.orcDialog !== "function") { window.open(DHL_URL(awb), "_blank", "noopener"); return; }
        const isOwner = ((window.currentUser && window.currentUser.email) || "").toLowerCase() === OWNER;
        const body = () => {
            const x = DHL.map[awb] || r;
            const ev = (x.events || []);
            return `<div class="dt-big">${statusChip(awb).replace("<button", "<span").replace("</button>", "</span>")}
                    ${x.eta && x.code !== "delivered" ? `<span class="dt-eta">Livraison prévue : <b>${esc(longDate(x.eta + "T12:00:00").split(" · ")[0])}</b></span>` : ""}</div>
                <div class="dt-tl">${ev.map((e, k) => { const c = CODE_COLOR[e.code] || "#5f6368"; return `<div class="dt-ev">
                    <b class="dot" style="border-color:${c};background:${k ? "#fff" : c}"></b><div class="l1">${esc(e.label)}</div><div class="l2">${esc(longDate(e.at))}${e.loc ? ` · <b style="font-weight:500;color:#1f1f1f">📍 ${esc(e.loc)}</b>` : ""} — ${esc(e.subject || "")}</div></div>`; }).join("")}</div>
                <div class="dt-src">Statut déduit des e-mails DHL reçus. Dernière lecture : <b>${esc(ago(DHL.syncedAt))}</b>. Pour le détail officiel (lieux, heures), ouvrez le suivi DHL.</div>`;
        };
        const actions = [
            { id: "dt-ref", label: "Actualiser", kind: "text", onClick: async (ctx, b) => {
                if (b) { b.disabled = true; b.innerHTML = '<span class="orc-ring"></span> Lecture des e-mails…'; }
                try { await gas("GET_DHL_REFRESH"); const sec = ctx.root.querySelector(".dt-body"); if (sec) sec.innerHTML = body(); }
                catch (e) { if (typeof window.showToast === "function") window.showToast("Actualisation impossible : " + e.message, "error"); }
                if (b) { b.disabled = false; b.textContent = "Actualiser"; }
            } }
        ];
        if (isOwner && r.thread) actions.push({ id: "dt-mail", label: "Voir l'e-mail", kind: "tonal",
            onClick: () => window.open(`https://mail.google.com/mail/?authuser=${encodeURIComponent(OWNER)}#all/${encodeURIComponent(r.thread)}`, "_blank", "noopener") });
        actions.push({ id: "dt-dhl", label: "Ouvrir sur DHL", kind: "fill", onClick: () => window.open(DHL_URL(awb), "_blank", "noopener") });
        window.orcDialog({ id: "awb-dt", icon: (window.ORC_ICONS || {}).send, title: `Suivi DHL · ${awb}`, subtitle: "D'après vos e-mails DHL",
            width: 560, body: `<div class="dt-body">${body()}</div>`, actions });
    }

    // Bulle Google au survol des boutons icône (remplace le texte)
    // Style de la bulle : toujours chargé, même sur un écran sans AWB (PSD Commitment…).
    // Sans lui, la bulle se plaçait en bas de la page, faisait apparaître une barre de défilement
    // et l'écran sautait en boucle sous la souris.
    function tipCss() {
        if (document.getElementById("orc-tip-css")) return;
        const st = document.createElement("style");
        st.id = "orc-tip-css";
        st.textContent = `.orc-tip-ic{position:fixed;left:0;top:0;z-index:13000;pointer-events:none;background:#3c4043;color:#fff;font:500 12px 'Google Sans',Roboto,Arial,sans-serif;padding:6px 10px;border-radius:4px;white-space:nowrap;opacity:0;transform:translateY(-2px);transition:opacity .12s,transform .12s;}
        .orc-tip-ic.on{opacity:1;transform:none;}`;
        document.head.appendChild(st);
    }
    function orcIconTip(el) {
        tipCss();
        let tip = null, timer = null;
        const hide = () => {
            if (timer) { clearInterval(timer); timer = null; }
            if (tip) { tip.remove(); tip = null; }
        };
        const show = () => {
            hide();
            if (!el.dataset.tip) return;
            document.querySelectorAll(".orc-tip-ic").forEach(t => t.remove());   // une seule bulle à la fois
            tipCss();
            tip = document.createElement("div"); tip.className = "orc-tip-ic"; tip.textContent = el.dataset.tip;
            tip.style.position = "fixed"; tip.style.pointerEvents = "none";   // ne touche jamais la mise en page
            document.body.appendChild(tip);
            const r = el.getBoundingClientRect();
            tip.style.left = Math.max(8, Math.min(window.innerWidth - tip.offsetWidth - 8, r.left + r.width / 2 - tip.offsetWidth / 2)) + "px";
            tip.style.top = (r.bottom + 8) + "px";
            requestAnimationFrame(() => tip && tip.classList.add("on"));
            // Le bouton peut disparaître sous la souris (changement de menu) : on vérifie et on retire la bulle
            timer = setInterval(() => {
                const visible = el.isConnected && el.offsetParent !== null && getComputedStyle(el).display !== "none";
                if (!visible || (!el.matches(":hover") && document.activeElement !== el)) hide();
            }, 250);
        };
        el.addEventListener("mouseenter", show);
        // Au clavier seulement : après un clic ou la fermeture d'une fenêtre, le focus revient sur le bouton sans survol
        el.addEventListener("focus", () => { try { if (el.matches(":focus-visible")) show(); } catch (_) {} });
        el.addEventListener("mouseleave", hide); el.addEventListener("blur", hide); el.addEventListener("click", hide);
        window.addEventListener("scroll", hide, true);
    }
    window.orcIconTip = orcIconTip;

    // ── Bouton « Scanner tous les AWB » ───────────────────────
    function scanButton(show) {
        let b = document.getElementById("awb-scan-btn");
        if (!show) { if (b) b.style.display = "none"; return; }
        if (!b) {
            const bar = document.querySelector(".table-controls");
            if (!bar) return;
            b = document.createElement("button");
            b.id = "awb-scan-btn"; b.type = "button";
            b.setAttribute("aria-label", "Scanner tous les AWB");
            b.dataset.tip = "Scanner tous les AWB";
            // Code-barres DHL : barres rouges, « DHL » au milieu, laser qui balaie au survol
            b.innerHTML = `<svg viewBox="0 0 28 28" aria-hidden="true">
                <g fill="#d40511"><rect x="2" y="4" width="2" height="20"/><rect x="5.5" y="4" width="1" height="20"/><rect x="8" y="4" width="2.5" height="20"/>
                <rect x="12" y="4" width="1" height="20"/><rect x="14.5" y="4" width="2" height="20"/><rect x="18" y="4" width="1" height="20"/>
                <rect x="20.5" y="4" width="2.5" height="20"/><rect x="24.5" y="4" width="1.5" height="20"/></g>
                <rect x="1" y="10" width="26" height="8" rx="1" fill="#ffcc00"/>
                <text x="14" y="16.6" text-anchor="middle" font-family="Arial,sans-serif" font-size="8" font-weight="900" font-style="italic" fill="#d40511" letter-spacing=".3">DHL</text>
            </svg><span class="laser"></span>`;
            b.onclick = () => { b.classList.add("busy"); setTimeout(() => b.classList.remove("busy"), 2500); openScan(true); };
            orcIconTip(b);
            bar.insertBefore(b, bar.firstChild);
        }
        b.style.display = "";
    }

    const ORDER = { issue: 0, customs: 1, out: 2, transit: 3, shipped: 4, info: 5, none: 6, delivered: 7 };
    function allAwbRows() {
        const data = (window.state && window.state.data) || {};
        const cfg = window.SHEET_CONFIG || {};
        const out = [], seen = {};
        const sheets = Object.keys(data).filter(sh => Array.isArray(data[sh]) && data[sh].length && sh !== "preShipment" && (NOTE_SHEETS.includes(sh) || hasTracking(sh)));
        const colsBy = {}; sheets.forEach(sh => { colsBy[sh] = trackColsOf(sh); });
        const awbList = (sh, r) => {
            const out = NOTE_SHEETS.includes(sh) ? awbsInNote(r[noteKeyOf(r)]) : [];
            colsBy[sh].forEach(k => awbsOf(r[k]).forEach(n => { if (!out.includes(n)) out.push(n); }));
            return out;
        };
        sheets.forEach(sh => (data[sh] || []).forEach(r => awbList(sh, r).forEach(awb => {
            const style = r["Style"] || r["Cust Style Ref"] || r["CTLStyleRef"] || "";
            const key = awb;
            if (seen[key]) { if (style && !seen[key].styles.includes(style)) seen[key].styles.push(style); return; }
            seen[key] = { awb, sheet: (cfg[sh] && cfg[sh].label) || sh, styles: style ? [style] : [], desc: r["Description"] || (r["Supplier"] ? "Fournisseur " + r["Supplier"] : ""),
                dest: r["Destination"] || r["Type"] || (r["PO"] ? "PO " + r["PO"] : "") };
            out.push(seen[key]);
        })));
        return out;
    }
    let scanGroup = 0;
    function openScan(refresh) {
        if (typeof window.orcDialog !== "function") return;
        css();
        scanGroup = 0;
        const draw = (ctx, loading, err) => {
            const list = allAwbRows();
            list.forEach(x => { x.st = DHL.map[x.awb] || null; x.code = x.st ? x.st.code : "none"; });
            list.sort((a, b) => (ORDER[a.code] ?? 9) - (ORDER[b.code] ?? 9) || String(a.awb).localeCompare(b.awb));
            const n = c => list.filter(x => c.includes(x.code)).length;
            const k = [["Livrés", n(["delivered"]), "#137333", "#e6f4ea"], ["En route", n(["out", "transit", "shipped"]), "#0b57d0", "#e8f0fe"],
                       ["Douane", n(["customs"]), "#8430ce", "#f3e8fd"], ["À traiter", n(["issue"]), "#c5221f", "#fce8e6"], ["Sans info", n(["none", "info"]), "#444746", "#f1f3f4"]];
            const sub = ctx.root.querySelector("#awb-scan-sub");
            if (sub) sub.textContent = loading ? "Lecture des e-mails DHL en cours…" : err ? "Lecture impossible : " + err : `${list.length} AWB · dernière lecture ${ago(DHL.syncedAt)}`;
            ctx.root.querySelector(".scan-body").innerHTML = `
                ${loading ? `<div class="scan-load"><span class="orc-ring"></span> Lecture de tous les e-mails DHL…</div>` : ""}
                <div class="scan-kpi">${k.map(x => `<div style="background:${x[3]};color:${x[2]}"><b>${x[1]}</b><span>${x[0]}</span></div>`).join("")}</div>
                <div class="scan-list">${list.map(x => `
                    <div class="scan-row" data-awb="${esc(x.awb)}">
                        ${x.st ? statusChip(x.awb) : `<span class="awb-st info" style="cursor:default"><i>${stIcon("info")}</i>Aucun e-mail</span>`}
                        <div class="scan-tx"><div class="t1"><a class="awb-link" href="${DHL_URL(x.awb)}" target="_blank" rel="noopener">${esc(x.awb)}</a> · ${esc(x.styles.join(", ") || "—")}</div>
                        <div class="t2">${esc([x.sheet, x.desc, x.dest].filter(Boolean).join(" · "))}${x.st && x.st.events && x.st.events[0] && x.st.events[0].loc ? " · 📍 " + esc(x.st.events[0].loc) : ""}</div></div>
                    </div>`).join("") || `<div class="scan-empty">Aucun AWB dans Sample, Pre Shipment ni Ordering.</div>`}</div>
                ${!loading && n(["none", "info"]) ? `<div class="dt-src">Pour les AWB sans info : ouvrez-les sur DHL (10 par page), copiez le bloc « Code de suivi … Dernière mise à jour … » et envoyez-le à mcformation1@gmail.com, puis relancez le scan.</div>` : ""}`;
            const g = ctx.root.querySelector("#scan-open");
            const none = list.filter(x => x.code === "none" || x.code === "info").map(x => x.awb);
            if (g) {
                const from = scanGroup * 10, part = none.slice(from, from + 10);
                g.style.display = loading || !none.length ? "none" : "";
                g.textContent = !part.length ? "Tous ouverts ✓" : none.length <= 10 ? `Ouvrir sur DHL les ${none.length} sans info` : `Ouvrir sur DHL : ${from + 1}–${from + part.length} sur ${none.length}`;
                g.disabled = !part.length;
                g._part = part;
            }
            const r = ctx.root.querySelector("#scan-ref"); if (r) r.disabled = !!loading;
        };
        const run = async ctx => {
            draw(ctx, true);
            try { await gas("GET_DHL_REFRESH", { force: true }); draw(ctx, false); }
            catch (e) { draw(ctx, false, e.message); }
        };
        window.orcDialog({
            id: "awb-scan", icon: (window.ORC_ICONS || {}).scan || (window.ORC_ICONS || {}).send, title: "Suivi DHL · tous les AWB",
            subtitle: "", subtitleId: "awb-scan-sub", width: 680, body: `<div class="scan-body"></div>`,
            actions: [
                { id: "scan-ref", label: "Scanner à nouveau", kind: "text", onClick: ctx => run(ctx) },
                { id: "scan-open", label: "Ouvrir sur DHL", kind: "tonal", onClick: (ctx, b) => {
                    const part = b && b._part; if (!part || !part.length) return;
                    window.open(DHL_URL(part.join(",")), "_blank", "noopener");
                    scanGroup++; draw(ctx, false);
                } },
                { id: "scan-close", label: "Fermer", kind: "fill", onClick: ctx => ctx.close() }
            ],
            onOpen: ctx => {
                ctx.root.addEventListener("click", e => {
                    if (e.target.closest("a.awb-link,button.awb-st")) return;
                    const row = e.target.closest(".scan-row"); if (row) openDetail(row.dataset.awb);
                });
                if (refresh) run(ctx); else draw(ctx, false);
            }
        });
    }

    // ── Vue « deux lignes » dans le tableau ───────────────────
    const titleCase = t => String(t || "").toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
    const placeOf = r => {
        const ev = (r.events || []).find(e => e.at === r.at && e.loc) || (r.events || []).find(e => e.loc);
        return ev ? titleCase(String(ev.loc).split(/\s+[–-]\s+/)[0]) : "";
    };
    function whenText(iso) {
        const d = new Date(iso); if (isNaN(d)) return "";
        const t = d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
        const day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
        const diff = Math.round((day(new Date()) - day(d)) / 864e5);
        if (diff <= 0) return "aujourd'hui " + t;
        if (diff === 1) return "hier " + t;
        return "il y a " + diff + " j";
    }
    const STALE_DAYS = 5;
    function cellBlock(awb) {
        const r = DHL.map[awb];
        if (!r) return `<div class="awb-blk"><div class="awb-l1">${linkify(awb)}</div></div>`;
        const place = placeOf(r);
        const days = r.at ? (Date.now() - new Date(r.at)) / 864e5 : 0;
        let l2 = "", cls = "";
        if (r.code === "delivered") {
            const parts = [];
            if (place) parts.push(esc(place));
            if (r.at) parts.push("le " + esc(shortDate(r.at)));
            l2 = parts.length ? `<i>${PIN}</i>${parts.join(" · ")}` : "";
        } else if (["shipped", "transit", "customs", "info"].includes(r.code) && days >= STALE_DAYS) {
            cls = " stale";
            l2 = `<i>${CLOCK}</i>pas de nouvelle depuis ${Math.floor(days)} j`;
        } else {
            const parts = [];
            if (place) parts.push(esc(place));
            parts.push(esc(whenText(r.at)));
            if (r.eta && r.code !== "issue") parts.push("prévu " + esc(shortDate(r.eta)));
            l2 = `<i>${place ? PIN : CLOCK}</i>${parts.filter(Boolean).join(" · ")}`;
        }
        const chip = `<button type="button" class="awb-st ${esc(r.code || "info")}" data-awb-st="${esc(awb)}" title="Cliquer pour la chronologie du colis"><i>${stIcon(r.code)}</i>${esc(r.label || "Notification DHL")}</button>`;
        return `<div class="awb-blk"><div class="awb-l1">${linkify(awb)}${chip}</div>${l2 ? `<div class="awb-l2${cls}">${l2}</div>` : ""}</div>`;
    }
    const PIN = `<svg viewBox="0 0 24 24"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 010-5 2.5 2.5 0 010 5z"/></svg>`;
    const CLOCK = `<svg viewBox="0 0 24 24"><path d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z"/></svg>`;

    function enhance() {
        const st = window.state;
        const onSheet = !!(st && st.activeView === "sheet" && (NOTE_SHEETS.includes(st.activeSheet) || hasTracking(st.activeSheet)));
        scanButton(onSheet);
        if (!onSheet) return;
        const rows = (st.data && st.data[st.activeSheet]) || [];
        css();
        if (NOTE_SHEETS.includes(st.activeSheet)) {
            // Ordering : AWB trouvés dans Remarks / Comments → ajoutés sous le texte
            document.querySelectorAll('#table-body td[data-key]').forEach(td => {
                if (td.dataset.awbDone || !NOTE_COL.test(td.dataset.key)) return;
                const row = rows.find(r => r._rowIndex === +td.dataset.rowIndex);
                const own = td.querySelector(".awb-note");
                const list = awbsInNote(row ? row[td.dataset.key] : (own ? td.textContent.replace(own.textContent, "") : td.textContent));
                td.dataset.awbDone = "1";
                // un seul bloc : on retire celui d'un affichage précédent (sinon il se répète à chaque actualisation)
                td.querySelectorAll(".awb-note").forEach(x => x.remove());
                if (!list.length) return;
                const box = document.createElement("div");
                box.className = "awb-cell awb-note";
                box.innerHTML = list.map(cellBlock).join("");
                td.appendChild(box);
            });
            return;
        }
        const tcols = new Set(trackColsOf(st.activeSheet));
        document.querySelectorAll('#table-body td[data-key]').forEach(td => {
            if (td.dataset.awbDone || !tcols.has(td.dataset.key)) return;
            const ri = +td.dataset.rowIndex;
            const row = rows.find(r => r._rowIndex === ri);
            const val = row ? String(row[td.dataset.key] || "").trim() : td.textContent.trim();
            if (!val) return;
            td.dataset.awbDone = "1";
            const inner = td.firstElementChild && td.children.length === 1 && !td.firstElementChild.matches("a") ? td.firstElementChild : td;
            const list = awbsOf(val);
            const known = list.filter(n => DHL.map[n]);
            if (!known.length) {
                // Pas encore de statut : lien(s) + arrivée estimée (Pre Shipment)
                const est = st.activeSheet === "preship" && row ? etaChip(row) : "";
                inner.innerHTML = linkify(val) + est;
                return;
            }
            // Vue « deux lignes » : numéro + statut, puis lieu et depuis quand
            inner.innerHTML = `<div class="awb-cell">${list.map(cellBlock).join("")}</div>`;
        });
    }

    // Un clic sur le lien ne doit pas ouvrir l'édition de la cellule
    document.addEventListener("click", e => {
        const chip = e.target.closest("button.awb-st[data-awb-st]");
        if (chip) { e.stopPropagation(); e.preventDefault(); openDetail(chip.dataset.awbSt); return; }
        if (e.target.closest("a.awb-link")) e.stopPropagation();
    }, true);
    document.addEventListener("dblclick", e => { if (e.target.closest("a.awb-link,.awb-st")) e.stopPropagation(); }, true);

    // Ancien suivi simulé (désactivé) → ouvre le vrai suivi DHL
    window.awbDoTrack = function (btn, awb) { if (awb) window.open(DHL_URL(awb), "_blank", "noopener"); };
    window.orcAwbUrl = DHL_URL;
    window.orcAwbLinkify = linkify;
    // Tous les AWB d'une ligne (colonnes de suivi du menu + Remarks pour Ordering)
    window.orcRowAwbs = (sheet, row) => {
        const out = NOTE_SHEETS.includes(sheet) ? awbsInNote(row && row[noteKeyOf(row)]) : [];
        trackColsOf(sheet).forEach(k => awbsOf(row && row[k]).forEach(n => { if (!out.includes(n)) out.push(n); }));
        return out;
    };
    window.orcDhlStatus = awb => DHL.map[String(awb || "").toUpperCase()] || null;
    window.orcDhlOpen = openDetail;
    window.orcDhlRefresh = () => gas("GET_DHL_REFRESH", { force: true });
    window.orcDhlReload = load;
    window.orcDhlScanAll = () => openScan(true);

    // Chargement du statut quand l'app est prête, puis toutes les 3 min (sans message) :
    // un scan fait par l'admin arrive tout seul chez les utilisateurs
    const start = () => { load(); setInterval(() => { if (!document.hidden) load(); }, 3 * 60 * 1000); };
    document.addEventListener("visibilitychange", () => { if (!document.hidden && _loadedOnce) load(); });
    // (orcWhenAppReady est défini plus loin, dans user-controls.js)
    const boot = () => (typeof window.orcWhenAppReady === "function" ? window.orcWhenAppReady(start) : setTimeout(start, 4000));
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else setTimeout(boot, 0);

    // Après chaque affichage du tableau
    function hook() {
        if (typeof window.renderTable !== "function" || window.renderTable._awb) return false;
        const orig = window.renderTable;
        const w = function () { const r = orig.apply(this, arguments); try { enhance(); } catch (e) { console.warn("[AWB]", e); } autoDeliver().catch(() => {}); return r; };
        Object.assign(w, orig);   // garde les marqueurs d'autres modules
        w._awb = true;
        window.renderTable = w;
        try { renderTable = w; } catch (_) {}
        return true;
    }
    if (!hook()) { let n = 0; const t = setInterval(() => { if (hook() || ++n > 40) clearInterval(t); }, 250); }
    // filet de sécurité (tableau reconstruit autrement)
    const tb = () => document.getElementById("table-body");
    const startObs = () => { if (tb()) { let p = false; new MutationObserver(() => { if (p) return; p = true; requestAnimationFrame(() => { p = false; enhance(); }); }).observe(tb(), { childList: true }); } };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", startObs); else startObs();
})();
