// ============================================================
//  AW27 CHECKERS — Statistiques de commande
//  Fichier : order-stats.js
//  Charger après smartAlerts.js et header-google.js :
//  <script src="js/order-stats.js"></script>
//
//  • Nouvel onglet « Statistiques » dans la barre latérale (sous Dashboard)
//  • Calendriers en liste (style Google Agenda), chaque style avec sa date :
//      - Calendrier Ex-Fty    (Details › Possible etd)
//      - Calendrier PSD       (Details › PSD) — PSD proches mises en avant,
//        PSD passées affichées « Il y a N j » puis retirées après 7 jours
//  • En attente de PSS : PSD passée (vraie date), PSS à envoyer PSD + 4 j.
//    Dates PSS lues dans la feuille « Pre Shipment » (PSS Received / PSS Sending).
//    « All OK » dans PSD = PSD pas encore commencée (pas une date) → jamais en attente de PSS.
//  • Menu fixe « PSD Commitment » (sous Statistiques) : styles dont la PSD n'est pas encore passée,
//    avec leurs commitments : PPS Approval (N), PPS Sending (P), SRS Launching (Q),
//    Sewing (S), Packing (T), A4 Approval (U), Comments (Y), Leadtime Production (AD)
//  • Filtre par saison (Details › Full Season) appliqué à toute la page
//  • Le dashboard ne garde que le grand titre et les filtres
// ============================================================

(function initOrderStats() {

    const EXFTY_SOON_DAYS = 14;
    const PSD_SOON_DAYS   = 14;
    const PSD_PAST_KEEP   = 7;   // PSD passée : visible encore 7 jours, puis retirée
    const PSS_AFTER_PSD   = 4;   // Le shipment sample (PSS) doit être envoyé 4 jours après la PSD
    let _season = "";        // "" = toutes les saisons
    // Bouton « Importer PSD » du menu PSD Commitment : même fenêtre de confirmation que le menu Outils
    window.orcPsdImport = function () {
        const item = document.getElementById("sc-am-psd");
        if (item) { item.click(); return; }
        if (typeof window._psdTriggerUpload === "function") window._psdTriggerUpload();
        else if (typeof window.showToast === "function") window.showToast("Import PSD pas encore prêt, réessayez dans un instant.", "info");
    };
    // ── Rappel d'import PSD (bandeau en haut de PSD Commitment) ──
    //  Date du dernier import : enregistrée à chaque application PSD (journal d'activité + ce navigateur)
    const PSD_REMIND_DAYS = 2;
    const TRUCK = '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" style="vertical-align:-2px;margin-right:2px"><path d="M20 8h-3V4H3c-1.1 0-2 .9-2 2v11h2c0 1.66 1.34 3 3 3s3-1.34 3-3h6c0 1.66 1.34 3 3 3s3-1.34 3-3h2v-5l-3-4zM6 18.5c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm13.5-9 1.96 2.5H17V9.5h2.5zM18 18.5c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5z"/></svg>';
    const RISK_IC = {
        late: '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"/></svg>',
        soon: '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17a5 5 0 110-10 5 5 0 010 10zm0-8a3 3 0 100 6 3 3 0 000-6z"/></svg>',
        ok: '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>'
    };
    const psdLsKey = () => "orc_psd_last_import_" + (window.ORC_DB_ID || (window.currentUser && window.currentUser.email) || "base");
    let _psdLastLog = null, _psdLogAsked = false;
    function psdLastImport() {
        let t = 0;
        try { t = +new Date(localStorage.getItem(psdLsKey()) || 0) || 0; } catch (_) {}
        if (_psdLastLog && +_psdLastLog > t) t = +_psdLastLog;
        return t ? new Date(t) : null;
    }
    // Lit une seule fois le journal d'activité du serveur (dernier « PSD_IMPORT »), sans bloquer l'affichage
    function askPsdLog() {
        if (_psdLogAsked) return; _psdLogAsked = true;
        const url = window.GOOGLE_APPS_SCRIPT_URL; if (!url) return;
        fetch(url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, redirect: "follow",
            body: JSON.stringify({ action: "GET_LOGS", sheet: "_activity_log" }) })
            .then(r => r.json()).then(j => {
                const hit = (j && Array.isArray(j.logs) ? j.logs : []).filter(l => l && l.action === "PSD_IMPORT")
                    .map(l => new Date(l.timestamp)).filter(d => !isNaN(d)).sort((a, b) => b - a)[0];
                if (hit) { _psdLastLog = hit; if (_view === "prep") render(); }
            }).catch(() => {});
    }
    window.orcPsdImported = function () {           // appelé par psd-updater.js après une application réussie
        try { localStorage.setItem(psdLsKey(), new Date().toISOString()); } catch (_) {}
        _psdLastLog = new Date();
        try { if (typeof window.logActivity === "function") window.logActivity("PSD_IMPORT", "details", "Import du fichier PSD"); } catch (_) {}
        if (_view === "prep") render();
    };
    function psdReminderHTML() {
        askPsdLog();
        const last = psdLastImport();
        const days = last ? Math.floor((today0() - new Date(last.getFullYear(), last.getMonth(), last.getDate())) / 86400000) : null;
        if (days != null && days < PSD_REMIND_DAYS) return "";
        const txt = days == null
            ? `<b>Aucun import PSD enregistré</b> pour l'instant. Importez le fichier PSD de la semaine.`
            : `<b>Dernier import PSD il y a ${days} jour${days > 1 ? "s" : ""}</b> (${fmtShort(last)}). Pensez à importer le fichier de la semaine.`;
        return `<div class="os-psd-remind" role="status">
            <span class="ic"><svg width="18" height="18" viewBox="0 0 24 24" fill="#fff"><path d="M19 4h-1V2h-2v2H8V2H6v2H5a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2V6a2 2 0 00-2-2zm0 16H5V10h14v10zm-7-1l4-4h-3v-3h-2v3H8l4 4z"/></svg></span>
            <span class="tx">${txt}</span>
            <button type="button" class="bt" onclick="window.orcPsdImport && window.orcPsdImport()">Importer PSD</button></div>`;
    }
    let _riskF = "";        // filtre d'état PSD Commitment : "" | late | soon | ok
    let _view = "stats";     // "stats" = Statistiques · "prep" = menu fixe « PSD Commitment »
    let _prepQ = "";         // recherche dans Préparation des styles
    let _updatedAt = null;
    let _planBy = "exfty";   // Planning des quantités : "exfty" ou "psd"
    let _planUnit = "week";  // regroupement : "week" (semaine) ou "month" (mois)
    const _planOpen = new Set();   // périodes dépliées

    function esc(s) {
        return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    }
    const norm = v => String(v || "").replace(/[\s\-_]/g, "").toLowerCase();

    // ── Dates (ISO du Sheet en heure locale, YYYY-MM-DD, MM/JJ/AAAA) ──
    function parseD(v) {
        const s = String(v == null ? "" : v).trim();
        if (!s || /invalid/i.test(s)) return null;
        let m;
        if (/^\d{4}-\d{2}-\d{2}T/.test(s)) { const d = new Date(s); return isNaN(d) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
        if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) return new Date(+m[1], +m[2] - 1, +m[3]);
        // « 12/9/2026 » dans le Sheet = MOIS/JOUR (format US du Sheet : 12/9 = 9 déc.).
        // Si le 1er nombre est > 12, c'est forcément JOUR/MOIS (ex. 25/11/2026).
        if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) {
            const a = +m[1], b = +m[2];
            return a > 12 ? new Date(+m[3], b - 1, a) : new Date(+m[3], a - 1, b);
        }
        return null;
    }
    // Ordering : dates "11/30/2026" = mois/jour (sauf si le 1er nombre > 12)
    function parseOrd(v) {
        const s = String(v == null ? "" : v).trim();
        const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
        if (m) { let a = +m[1], b = +m[2]; return a > 12 ? new Date(+m[3], b - 1, a) : new Date(+m[3], a - 1, b); }
        return parseD(s);
    }
    const PARTIAL_RE = /\b(balance|partial|partiel|partielle|missing|manque|manquant|manquante|reliquat|remaining|solde|short)\b/i;

    function today0() { const t = new Date(); t.setHours(0, 0, 0, 0); return t; }
    const dayDiff = d => Math.round((d - today0()) / 86400000);
    function mondayOf(d) { const x = new Date(d); const k = (x.getDay() + 6) % 7; x.setDate(x.getDate() - k); x.setHours(0, 0, 0, 0); return x; }
    function isoWeek(d) {
        const x = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
        const day = x.getUTCDay() || 7; x.setUTCDate(x.getUTCDate() + 4 - day);
        const y0 = new Date(Date.UTC(x.getUTCFullYear(), 0, 1));
        return Math.ceil(((x - y0) / 86400000 + 1) / 7);
    }
    const fmtShort = d => d.toLocaleDateString("fr-FR", { day: "2-digit", month: "short" });

    // ══════════════════════════════════════════════════════════
    //  DONNÉES
    // ══════════════════════════════════════════════════════════
    function seasonOf(r) { return String(r["Full Season"] || r.SEASON || "").trim(); }

    function data() {
        const st = window.state?.data || {};
        const allDetails = st.details || [];
        const details = _season ? allDetails.filter(r => seasonOf(r) === _season) : allDetails;

        // Styles de la saison (pour filtrer Ordering et les alertes)
        const keys = new Set();
        details.forEach(r => [r["Cust Style Ref"], r.CTLStyleRef, r["CTL Style Ref"], r.Style].forEach(k => { if (k) keys.add(norm(k)); }));
        const inSeason = k => !_season || keys.has(norm(k));

        const ordering = (st.ordering || []).filter(r => inSeason(r.Style) || inSeason(r.Description));
        const alerts = (typeof window.saGetAlerts === "function" ? window.saGetAlerts() : [])
            .filter(a => !_season || [a.style].concat(a.styles || []).some(inSeason));

        const seasons = [...new Set(allDetails.map(seasonOf).filter(Boolean))].sort();
        // Feuille « Pre Shipment » (PSS Received / PSS Sending / Approval)
        const psKey = Object.keys(st).find(k => k.replace(/[\s_\-]/g, "").toLowerCase() === "preshipment");
        const preShip = psKey ? (st[psKey] || []) : [];
        return { details, ordering, alerts, seasons, preShip };
    }

    // ══════════════════════════════════════════════════════════
    //  CSS
    // ══════════════════════════════════════════════════════════
    function injectCSS() {
        if (document.getElementById("os-styles")) return;
        const s = document.createElement("style");
        s.id = "os-styles";
        s.textContent = `
        /* Le dashboard ne garde que le grand titre et les filtres */
        html body #sa-kpi-bar { display: none !important; }
        html body .header .header-title p { display: none !important; }
        html body .header .header-title h1, html body #header-sheet-title { font-size: 28px !important; line-height: 36px !important; font-weight: 400 !important; }

        #stats-screen { display: none; padding: 4px 24px 32px; font-family: "Google Sans", Roboto, "Segoe UI", Arial, sans-serif; color: #1f1f1f; }
        #stats-screen.show { display: block; overflow-y: auto; overscroll-behavior: contain; }
        .os-top { display: flex; align-items: center; gap: 12px; margin: 4px 0 16px; flex-wrap: wrap; }
        .os-upd { font-size: 13px; color: #5f6368; }
        .os-season {
            margin-left: auto; -webkit-appearance: none; appearance: none; height: 32px; border-radius: 8px;
            border: 1px solid #747775; padding: 0 30px 0 12px; font: 500 13.5px Roboto, Arial, sans-serif; color: #444746; cursor: pointer;
            background: #fff url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='%23444746'%3E%3Cpath d='M7 10l5 5 5-5z'/%3E%3C/svg%3E") no-repeat right 6px center / 20px;
        }
        .os-season.on { background-color: #d3e3fd; border-color: #d3e3fd; color: #041e49; }

        .os-kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px; margin-bottom: 16px; }
        .os-k { display: flex; align-items: center; gap: 12px; background: #fff; border: 1px solid #e3e3e3; border-radius: 16px; padding: 14px 16px; transition: box-shadow .15s; }
        .os-k.click { cursor: pointer; }
        .os-k.click:hover { box-shadow: 0 1px 2px rgba(60,64,67,.3), 0 1px 3px 1px rgba(60,64,67,.15); }
        .os-ic { width: 40px; height: 40px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 20px; flex-shrink: 0; }
        .os-v { font-size: 26px; line-height: 30px; font-weight: 400; }
        .os-l { font-size: 13px; color: #444746; }
        .os-blue  { background: #d3e3fd; color: #0b57d0; } .os-green { background: #e6f4ea; color: #137333; }
        .os-red   { background: #fce8e6; color: #c5221f; } .os-amber { background: #fef7e0; color: #b06000; }


        .os-box { background: #fff; border: 1px solid #e3e3e3; border-radius: 16px; padding: 16px 18px; min-width: 0; }
        .os-bt { font-size: 15px; font-weight: 500; margin-bottom: 2px; }
        .os-prep-h { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
        .os-psd-remind { display: flex; align-items: center; gap: 12px; background: #FEF7E0; border-radius: 12px; padding: 10px 14px; margin: 0 0 12px; font-size: 13px; color: #7A4F01; animation: osRemIn .3s ease-out; }
        .os-psd-remind b { font-weight: 500; }
        .os-psd-remind .ic { width: 32px; height: 32px; border-radius: 10px; background: #1A73E8; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
        .os-psd-remind .tx { flex: 1; min-width: 0; }
        .os-psd-remind .bt { height: 32px; padding: 0 16px; border: none; border-radius: 16px; background: #0B57D0; color: #fff; font: 500 13px 'Google Sans', Roboto, Arial, sans-serif; cursor: pointer; white-space: nowrap; }
        .os-psd-remind .bt:hover { background: #0A4DB8; box-shadow: 0 1px 3px rgba(60,64,67,.3); }
        @keyframes osRemIn { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
        .os-rk-sum { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 8px; }
        .os-rk-chip { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 12px; border-radius: 14px; font: 500 12px 'Google Sans', Roboto, Arial, sans-serif; border: 1px solid transparent; cursor: pointer; transition: opacity .15s, box-shadow .15s; }
        .os-rk-chip:hover { box-shadow: 0 1px 2px rgba(60,64,67,.3); }
        .os-rk-chip.on { border-color: currentColor; box-shadow: 0 1px 2px rgba(60,64,67,.3); }
        .os-rk-chip.dim { opacity: .55; }
        .os-rk-chip:focus-visible, .os-rk-all:focus-visible, .os-risk-more:focus-visible { outline: 2px solid #0B57D0; outline-offset: 2px; }
        .os-rk-all, .os-rk-reset { height: 28px; padding: 0 12px; border: none; border-radius: 14px; background: transparent; color: #0B57D0; font: 500 12px 'Google Sans', Roboto, Arial, sans-serif; cursor: pointer; }
        .os-rk-all:hover, .os-rk-reset:hover { background: rgba(11,87,208,.08); }
        .os-risk-why { display: flex !important; align-items: center; gap: 6px; max-width: 200px !important; overflow: visible !important; }
        .os-risk-1 { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .os-risk-more { flex-shrink: 0; height: 18px; padding: 0 7px; border: none; border-radius: 9px; background: #E8EAED; color: #3C4043; font: 500 10.5px 'Google Sans', Roboto, Arial, sans-serif; cursor: pointer; }
        .os-risk-more:hover { background: #DADCE0; }
        #os-why-pop { position: fixed; z-index: 12500; min-width: 220px; max-width: 300px; background: #fff; border-radius: 12px; padding: 12px 14px; font-family: 'Google Sans', Roboto, Arial, sans-serif;
            box-shadow: 0 2px 6px 2px rgba(60,64,67,.15), 0 1px 2px rgba(60,64,67,.3); animation: osWhyIn .14s ease-out; }
        @keyframes osWhyIn { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
        #os-why-pop .hd { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; font-size: 13px; color: #1F1F1F; }
        #os-why-pop .hd b { font-weight: 500; }
        #os-why-pop ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
        #os-why-pop li { display: flex; align-items: center; gap: 8px; font-size: 13px; color: #3C4043; }
        #os-why-pop li i { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; background: #E8710A; }
        #os-why-pop li i.late { background: #D93025; }
        .os-rk-chip i { width: 8px; height: 8px; border-radius: 50%; }
        .os-rk-chip.late { background: #FCE8E6; color: #A50E0E; } .os-rk-chip.late i { background: #D93025; }
        .os-rk-chip.soon { background: #FEEFE3; color: #8A3C00; } .os-rk-chip.soon i { background: #E8710A; }
        .os-rk-chip.ok { background: #E6F4EA; color: #0D652D; } .os-rk-chip.ok i { background: #188038; }
        .os-risk { display: inline-flex; align-items: center; gap: 5px; height: 22px; padding: 0 9px; border-radius: 11px; font-size: 11.5px; font-weight: 500; white-space: nowrap; }
        .os-risk.late { background: #FCE8E6; color: #A50E0E; } .os-risk.soon { background: #FEEFE3; color: #8A3C00; } .os-risk.ok { background: #E6F4EA; color: #0D652D; }
        .os-risk-why { display: block; font-size: 10.5px; color: #5F6368; margin-top: 3px; max-width: 170px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .os-pc tr.os-rk-late td.stk { box-shadow: inset 3px 0 #D93025; } .os-pc tr.os-rk-soon td.stk { box-shadow: inset 3px 0 #E8710A; }
        .os-j { display: block; width: fit-content; margin-top: 3px; height: 18px; line-height: 18px; padding: 0 7px; border-radius: 9px; font-size: 10.5px; font-weight: 500; background: #F1F3F4; color: #444746; }
        .os-help .os-j { display: inline-block; margin: 0; }
        .os-j.j7 { background: #FCE8E6; color: #A50E0E; } .os-j.j14 { background: #FEEFE3; color: #8A3C00; }
        .pc-tag { font-size: 9.5px; background: #E8F0FE; color: #0B57D0; border-radius: 5px; padding: 0 4px; }
        .pc-dsp { color: #137333; }
        .os-psd-btn { position: relative; flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center; width: 40px; height: 40px; padding: 0;
            border: none; border-radius: 12px; background: #1A73E8; cursor: pointer; transition: box-shadow .15s, transform .1s; }
        .os-psd-btn:hover { box-shadow: 0 1px 3px rgba(60,64,67,.3), 0 4px 8px 3px rgba(60,64,67,.15); }
        .os-psd-btn:active { transform: scale(.95); }
        .os-psd-btn:focus-visible { outline: 2px solid #0B57D0; outline-offset: 2px; }
        .os-psd-btn svg { width: 26px; height: 26px; display: block; }
        .os-psd-btn .up { transition: transform .2s; } .os-psd-btn:hover .up { transform: translateY(-2px); }
        .os-bs { font-size: 12.5px; color: #5f6368; margin-bottom: 14px; }
        .os-empty { font-size: 13px; color: #5f6368; padding: 24px 0; text-align: center; }

        /* Calendriers en liste (Ex-Fty / PSD) */
        .os-cal { max-height: 440px; overflow-y: auto; margin: 0 -8px; padding: 0 8px; }
        .os-gh { font-size: 12px; font-weight: 500; color: #444746; padding: 12px 4px 6px; display: flex; align-items: center; gap: 8px; position: sticky; top: 0; background: #fff; z-index: 1; }
        .os-gh .c { font-weight: 400; color: #5f6368; }
        .os-gh.late { color: #c5221f; }
        .os-row { display: flex; align-items: center; gap: 12px; padding: 8px 6px; border-radius: 12px; }

        .os-date { width: 46px; flex-shrink: 0; text-align: center; border-radius: 10px; padding: 4px 0; background: #f0f4f9; }
        .os-date .d { font-size: 18px; line-height: 20px; font-weight: 500; color: #1f1f1f; }
        .os-date .m { font-size: 11px; color: #5f6368; text-transform: lowercase; }
        .os-row.late .os-date { background: #fce8e6; } .os-row.late .os-date .d { color: #c5221f; }
        .os-row.soon .os-date { background: #fef7e0; } .os-row.soon .os-date .d { color: #b06000; }
        .os-row.near .os-date { background: #d3e3fd; } .os-row.near .os-date .d { color: #0b57d0; }
        .os-row.past .os-date { background: #f1f3f4; } .os-row.past .os-date .d { color: #5f6368; }
        .os-row.past .os-st .n { color: #5f6368; }
        .os-st { flex: 1; min-width: 0; }
        .os-st .n { font-size: 14px; font-weight: 500; color: #1f1f1f; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .os-st .s { font-size: 12px; color: #5f6368; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .os-cd { flex-shrink: 0; height: 24px; padding: 0 10px; border-radius: 8px; font-size: 12px; font-weight: 500; display: inline-flex; align-items: center; white-space: nowrap; }
        .os-cd.late { background: #fce8e6; color: #c5221f; } .os-cd.soon { background: #fef7e0; color: #b06000; }
        .os-cd.near { background: #d3e3fd; color: #041e49; } .os-cd.far { background: #f1f3f4; color: #444746; }
        .os-cd.done { background: #e6f4ea; color: #137333; } .os-cd.past { background: #f1f3f4; color: #5f6368; font-weight: 400; }
        .os-foot { font-size: 12px; color: #5f6368; padding: 10px 4px 0; border-top: 1px solid #e3e3e3; margin-top: 6px; }
        /* Planning des quantités — même thème que le reste de l'app (Google : plat, blanc, bleu #1a73e8) */
        .os-pl-h { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 12px; }
        .os-pl-h .os-bt { margin: 0; }
        /* Boutons : même style que les filtres (chips) de l'app */
        .os-seg { display: inline-flex; gap: 6px; }
        .os-seg button { height: 32px; padding: 0 12px; border-radius: 8px; border: 1px solid #747775; background: #fff;
            font: 500 13px Roboto, Arial, sans-serif; color: #444746; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; }
        .os-seg button:hover { background: #f1f3f4; }
        .os-seg button.on { background: #d3e3fd; border-color: #d3e3fd; color: #041e49; }
        .os-seg button.on::before { content: "✓"; font-size: 12px; }
        /* Chiffres : même style que les KPI du Suivi des PSS */
        .os-pl-kpis { display: flex; gap: 8px; flex-wrap: wrap; margin: 0 0 14px; }
        .os-pl-kpi { display: flex; align-items: baseline; gap: 6px; padding: 6px 12px; border-radius: 10px; background: #f1f3f4; font-size: 12.5px; color: #444746; }
        .os-pl-kpi b { font-size: 18px; font-weight: 500; color: #1f1f1f; }
        .os-pl-kpi.ok { background: #e8f0fe; } .os-pl-kpi.ok b { color: #0b57d0; }
        .os-pl-kpi.today { background: #fef7e0; } .os-pl-kpi.today b { color: #b06000; }
        /* Vue d'ensemble : colonnes plates */
        .os-pl-chart { display: flex; align-items: flex-end; gap: 12px; height: 170px; padding: 8px 4px 0; border-bottom: 1px solid #dadce0; overflow-x: auto; }
        .os-pl-col { flex: 1 0 48px; max-width: 96px; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; height: 100%; cursor: pointer; }
        .os-pl-col .v { font-size: 11.5px; font-weight: 500; color: #444746; margin-bottom: 4px; white-space: nowrap; font-variant-numeric: tabular-nums; }
        .os-pl-col .b { width: 64%; min-height: 3px; border-radius: 6px 6px 0 0; background: #8ab4f8; transition: background .15s; }
        .os-pl-col:hover .b { background: #669df6; }
        .os-pl-col.past .b { background: #dadce0; }
        .os-pl-col.now .b { background: #1a73e8; }
        .os-pl-col.nodate .b { background: #e8eaed; }
        .os-pl-col.sel .v { color: #0b57d0; }
        .os-pl-col.sel .b { box-shadow: inset 0 0 0 2px #0b57d0; }
        .os-pl-axis { display: flex; gap: 12px; padding: 6px 4px 12px; }
        .os-pl-axis span { flex: 1 0 48px; max-width: 96px; text-align: center; font-size: 11px; color: #5f6368; line-height: 1.3; }
        .os-pl-axis span b { display: block; font-weight: 500; color: #444746; font-size: 11.5px; }
        .os-pl-axis span.now b { color: #0b57d0; }
        .os-pl-axis span.past b { color: #9aa0a6; }
        /* Liste : comme les lignes des calendriers (os-row) */
        .os-pl-row { display: grid; grid-template-columns: 20px 150px minmax(0, 1fr) 90px 62px; align-items: center; gap: 12px;
            padding: 8px 6px; border-radius: 12px; cursor: pointer; }
        .os-pl-row:hover { background: #f1f3f4; }
        .os-pl-row.open { background: #e8f0fe; }
        .os-pl-row .chev { color: #5f6368; transition: transform .15s; }
        .os-pl-row.open .chev { transform: rotate(90deg); color: #0b57d0; }
        .os-pl-lbl { font-size: 13px; font-weight: 500; color: #1f1f1f; }
        .os-pl-lbl small { display: block; font-size: 11.5px; color: #5f6368; font-weight: 400; }
        .os-pl-lbl .pill { display: inline-block; margin-left: 6px; font-size: 10.5px; font-weight: 500; padding: 1px 7px; border-radius: 10px; background: #e8f0fe; color: #0b57d0; vertical-align: 1px; }
        .os-pl-row.past .os-pl-lbl { color: #80868b; }
        .os-pl-stack { display: flex; height: 10px; border-radius: 99px; overflow: hidden; background: #f1f3f4; gap: 1px; }
        .os-pl-stack i { display: block; height: 100%; min-width: 3px; }
        .os-pl-row.past .os-pl-stack i { opacity: .45; }
        .os-pl-q { text-align: right; font-size: 13px; font-weight: 500; font-variant-numeric: tabular-nums; }
        .os-pl-q small { display: block; font-size: 11px; color: #5f6368; font-weight: 400; }
        .os-pl-n { text-align: right; font-size: 12px; color: #5f6368; }
        .os-pl-list { margin: 0 6px 8px 38px; border-left: 2px solid #d3e3fd; padding-left: 12px; }
        .os-pl-it { display: grid; grid-template-columns: 10px minmax(0, 1fr) 70px 90px; gap: 10px; align-items: center; padding: 6px 0; font-size: 12.5px; border-bottom: 1px solid #f1f3f4; }
        .os-pl-it:last-child { border-bottom: none; }
        .os-pl-it .dot { width: 10px; height: 10px; border-radius: 50%; }
        .os-pl-it .s { color: #5f6368; font-size: 11.5px; }
        .os-pl-it .d { color: #5f6368; text-align: right; }
        .os-pl-it .q { text-align: right; font-weight: 500; font-variant-numeric: tabular-nums; }
        .os-pl-it .q small { color: #5f6368; font-weight: 400; margin-left: 4px; }
        @media (max-width: 700px) { .os-pl-row { grid-template-columns: 18px 110px minmax(0, 1fr) 80px; } .os-pl-n { display: none; } }
        .os-grid2 { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; margin-bottom: 12px; }
        @media (max-width: 1000px) { .os-grid2 { grid-template-columns: 1fr; } }

        /* Tableau Préparation des styles */
        .os-tw { overflow-x: auto; margin: 0 -4px; }
        .os-t { width: 100%; border-collapse: collapse; font-size: 13px; }
        html body #stats-screen .os-t th {
            text-transform: none !important; letter-spacing: 0 !important; background: #fff !important;
            color: #444746 !important; font-weight: 500 !important; font-size: 12.5px !important; box-shadow: none !important;
        }
        html body #stats-screen .os-t td { background: transparent; }
        .os-t th { text-align: left; font-weight: 500; color: #444746; font-size: 12.5px; padding: 8px 10px; border-bottom: 1px solid #e3e3e3; white-space: nowrap; position: sticky; top: 0; background: #fff; }
        .os-t th.r, .os-t td.r { text-align: right; } .os-t th.c, .os-t td.c { text-align: center; }
        .os-t td { padding: 10px; border-bottom: 1px solid #f1f3f4; color: #1f1f1f; vertical-align: middle; }
        .os-t tr.click { cursor: pointer; } .os-t tr.click:hover td { background: #f8fafd; }
        .os-t .sub { display: block; font-size: 12px; color: #5f6368; }
        .os-t tfoot td { font-weight: 500; border-top: 1px solid #e3e3e3; border-bottom: none; }
        .os-pill { display: inline-flex; align-items: center; justify-content: center; min-width: 26px; height: 24px; padding: 0 8px; border-radius: 8px; font-size: 12.5px; font-weight: 500; }
        .os-pill.z { color: #c4c7c5; font-weight: 400; }
        .os-pill.red { background: #fce8e6; color: #c5221f; } .os-pill.amber { background: #fef7e0; color: #b06000; }
        .os-pill.blue { background: #d3e3fd; color: #041e49; } .os-pill.green { background: #e6f4ea; color: #137333; }
        .os-pill.grey { background: #f1f3f4; color: #444746; }
        .os-prog { display: flex; align-items: center; gap: 8px; min-width: 150px; }
        .os-prog .tr { flex: 1; height: 8px; border-radius: 4px; background: #e9eef6; overflow: hidden; display: flex; }
        .os-prog .tr div { height: 100%; }
        .os-prog .v { font-size: 12.5px; color: #444746; white-space: nowrap; min-width: 54px; text-align: right; }
        .os-cm { display: inline-flex; align-items: center; gap: 4px; height: 24px; padding: 0 8px; border-radius: 8px; font-size: 12px; font-weight: 500; white-space: nowrap; }
        .os-cm.ok { background: #e6f4ea; color: #137333; } .os-cm.late { background: #fce8e6; color: #c5221f; }
        .os-cm.soon { background: #fef7e0; color: #b06000; } .os-cm.date { background: #f1f3f4; color: #444746; }
        .os-cm.txt { background: #f3e8fd; color: #6a1b9a; } .os-cm.none { color: #c4c7c5; font-weight: 400; }
        .os-pss-kpis { display: flex; gap: 8px; flex-wrap: wrap; margin: 4px 0 12px; }
        .os-pss-kpi { display: flex; align-items: baseline; gap: 6px; padding: 6px 12px; border-radius: 10px; background: #f1f3f4; font-size: 12.5px; color: #444746; }
        .os-pss-kpi b { font-size: 18px; font-weight: 500; color: #1f1f1f; }
        .os-pss-kpi.late { background: #fce8e6; } .os-pss-kpi.late b { color: #c5221f; }
        .os-pss-kpi.today { background: #fef7e0; } .os-pss-kpi.today b { color: #b06000; }
        .os-pss-kpi.ok { background: #e8f0fe; } .os-pss-kpi.ok b { color: #0b57d0; }
        .os-pss-tag { display: inline-block; white-space: nowrap; font-size: 11.5px; font-weight: 500; padding: 2px 8px; border-radius: 10px; background: #fef7e0; color: #b06000; }
        .os-pss-tag.late { background: #fce8e6; color: #c5221f; }
        .os-pss-tag.send { background: #e8f0fe; color: #0b57d0; }
        .os-pss-kpi.appr { background: #e6f4ea; } .os-pss-kpi.appr b { color: #137333; }
        .os-pss-tag.appr { background: #e6f4ea; color: #137333; }
        .os-help { font-size: 12px; color: #5f6368; margin-top: 10px; display: flex; gap: 14px; flex-wrap: wrap; }
        .os-help span { display: inline-flex; align-items: center; gap: 6px; }
        .os-help i { width: 10px; height: 10px; border-radius: 3px; display: inline-block; }
        .os-scroll { max-height: 420px; overflow-y: auto; }
        .os-scroll thead th { z-index: 2; }
        .os-prep { max-height: 480px; }
        /* PSD Commitment : familles de colonnes, cellules légères, Style figé */
        .os-pc tr.fam th { border-bottom: none; padding-bottom: 0; font-size: 11px; color: #5f6368; letter-spacing: .4px; text-transform: uppercase; position: static; }
        .os-pc tr.fam th span { display: block; border-bottom: 2px solid #e8eaed; padding-bottom: 4px; margin: 0 4px; }
        .os-pc tr.fam th[rowspan] { text-transform: none; letter-spacing: 0; font-size: 12.5px; color: #444746; vertical-align: bottom; border-bottom: 1px solid #e3e3e3; padding-bottom: 8px; }
        .os-pc thead tr:last-child th { position: static; }
        html body #stats-screen .os-pc .stk { position: sticky; left: 0; z-index: 2; background: #fff; box-shadow: 1px 0 0 #e8eaed; min-width: 150px; }
        html body #stats-screen .os-pc tr.click:hover td.stk { background: #f8fafd; }
        .pc { font-size: 12.5px; color: #1f1f1f; white-space: nowrap; }
        .pc.late { color: #c5221f; font-weight: 500; } .pc.soon { color: #b06000; font-weight: 500; }
        .pc.ok { color: #137333; }
        .pc-2l { display: inline-block; line-height: 1.15; }
        .pc-2l small { display: block; font-size: 11px; color: #5f6368; font-weight: 400; } .pc.na { color: #c4c7c5; } .pc.tx { color: #5f6368; }
        .pc-psd { font-weight: 500; white-space: nowrap; } .pc-psd.soon { color: #b06000; }
        .pc-psd .sub { display: block; font-weight: 400; font-size: 11.5px; color: #5f6368; }
        .os-cmt { max-width: 240px; min-width: 140px; font-size: 12px; color: #444746; line-height: 1.35;
                  display: table-cell; overflow: hidden; text-overflow: ellipsis; white-space: normal; }
        #stats-screen.prep-view .os-prep { max-height: none; }
        .os-search { border: 1px solid #c4c7c5; border-radius: 18px; padding: 7px 14px; font: inherit; font-size: 13px; min-width: 240px; background: #fff; color: #1f1f1f; }
        .os-search:focus { outline: 2px solid #0b57d0; outline-offset: -1px; border-color: transparent; }

        /* Barres horizontales (Alertes par type) */
        .os-hb { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; font-size: 13px; color: #444746; }
        .os-hb .lbl { width: 130px; flex-shrink: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .os-hb .tr { flex: 1; height: 12px; border-radius: 6px; background: #e9eef6; overflow: hidden; }
        .os-hb .fl { height: 100%; border-radius: 6px; }
        .os-hb .n { width: 24px; text-align: right; font-weight: 500; color: #1f1f1f; }

        /* Barre empilée (Statut des commandes) */
        .os-stack { display: flex; height: 14px; border-radius: 7px; overflow: hidden; background: #e9eef6; margin: 6px 0 10px; }
        .os-stack div { height: 100%; }
        .os-sl { display: flex; flex-direction: column; gap: 8px; }
        .os-sl div { display: flex; align-items: center; gap: 8px; font-size: 13px; color: #444746; }
        .os-sl b { margin-left: auto; font-weight: 500; color: #1f1f1f; }
        .os-sl i { width: 10px; height: 10px; border-radius: 3px; display: inline-block; }
        `;
        document.head.appendChild(s);
    }

    // ══════════════════════════════════════════════════════════
    //  ONGLET + ÉCRAN
    // ══════════════════════════════════════════════════════════
    function ensureNav() {
        if (document.getElementById("tab-stats") && document.getElementById("tab-prep")) return true;
        if (document.getElementById("tab-stats")) document.getElementById("tab-stats").remove();
        const dash = document.getElementById("tab-dashboard");
        if (!dash) return false;
        const b = document.createElement("button");
        b.className = "nav-item"; b.id = "tab-stats";
        b.setAttribute("role", "tab"); b.setAttribute("aria-selected", "false");
        b.innerHTML = `<span class="nav-icon"><i class="ti ti-chart-bar" style="font-size:18px" aria-hidden="true"></i></span>
                       <span class="nav-label">Statistiques</span>`;
        b.addEventListener("click", () => openStats("stats"));
        dash.insertAdjacentElement("afterend", b);

        // Menu fixe « PSD Commitment », juste sous Statistiques
        const p = document.createElement("button");
        p.className = "nav-item"; p.id = "tab-prep";
        p.setAttribute("role", "tab"); p.setAttribute("aria-selected", "false");
        p.innerHTML = `<span class="nav-icon"><i class="ti ti-list-check" style="font-size:18px" aria-hidden="true"></i></span>
                       <span class="nav-label">PSD Commitment</span>`;
        p.addEventListener("click", () => openStats("prep"));
        b.insertAdjacentElement("afterend", p);
        return true;
    }

    function ensureScreen() {
        let sc = document.getElementById("stats-screen");
        if (sc) return sc;
        const ds = document.getElementById("dashboard-screen");
        if (!ds) return null;
        sc = document.createElement("div");
        sc.id = "stats-screen";
        sc.setAttribute("role", "region"); sc.setAttribute("aria-label", "Statistiques de commande");
        ds.insertAdjacentElement("afterend", sc);
        sc.addEventListener("change", e => {
            if (e.target.classList.contains("os-season")) { _season = e.target.value; render(); }
        });
        sc.addEventListener("input", e => {
            if (!e.target.classList.contains("os-search")) return;
            _prepQ = e.target.value;
            const pos = e.target.selectionStart;
            render();
            const f = sc.querySelector(".os-search");
            if (f) { f.focus(); try { f.setSelectionRange(pos, pos); } catch (_) {} }
        });
        sc.addEventListener("click", e => {
            const k = e.target.closest("[data-os]");
            if (!k) return;
            if (k.dataset.os === "alerts" && window.openHGNotifications) window.openHGNotifications("smart");
            if (k.dataset.os === "planby")   { _planBy = k.dataset.v; _planOpen.clear(); render(); return; }
            if (k.dataset.os === "planunit") { _planUnit = k.dataset.v; _planOpen.clear(); render(); return; }
            if (k.dataset.os === "riskf") { _riskF = k.dataset.v || ""; closeWhy(); render(); return; }
            if (k.dataset.os === "riskwhy") { openWhy(k); return; }
            if (k.dataset.os === "plangrp")  { const id = k.dataset.v; _planOpen.has(id) ? _planOpen.delete(id) : _planOpen.add(id); render(); return; }
            // Clic sur une ligne / cellule : aucune action (plus de redirection vers Details)
        });
        return sc;
    }

    // Liste complète des raisons du risque (petit menu Google sous la puce « +N »)
    function closeWhy() { const p = document.getElementById("os-why-pop"); if (p) p.remove(); document.removeEventListener("mousedown", whyOut, true); }
    function whyOut(e) { if (!e.target.closest("#os-why-pop") && !e.target.closest(".os-risk-more")) closeWhy(); }
    function openWhy(btn) {
        const was = document.getElementById("os-why-pop");
        closeWhy();
        if (was && was._btn === btn) return;
        const items = String(btn.dataset.why || "").split("\n").filter(Boolean);
        const k = btn.dataset.k;
        const p = document.createElement("div");
        p.id = "os-why-pop"; p._btn = btn; p.setAttribute("role", "dialog");
        p.innerHTML = `<div class="hd"><span class="os-risk ${k}">${RISK_IC[k] || ""}${k === "late" ? "À risque" : k === "soon" ? "À surveiller" : "En bonne voie"}</span><b>${esc(btn.dataset.st || "")}</b></div>
            <ul>${items.map(t => `<li><i class="${/retard|rejet/i.test(t) ? "late" : "soon"}"></i>${esc(t)}</li>`).join("")}</ul>`;
        document.body.appendChild(p);
        const r = btn.getBoundingClientRect();
        p.style.left = Math.max(8, Math.min(window.innerWidth - p.offsetWidth - 8, r.left - 10)) + "px";
        const below = r.bottom + 6 + p.offsetHeight < window.innerHeight;
        p.style.top = (below ? r.bottom + 6 : r.top - p.offsetHeight - 6) + "px";
        setTimeout(() => document.addEventListener("mousedown", whyOut, true), 0);
    }
    window.addEventListener("scroll", () => closeWhy(), true);

    function openStats(view) {
        if (!window.state) return;
        _view = view === "prep" ? "prep" : "stats";
        window.state.activeView = _view === "prep" ? "prep" : "stats";
        document.querySelectorAll(".nav-item").forEach(x => { x.classList.remove("active"); x.setAttribute("aria-selected", "false"); });
        const tab = document.getElementById(_view === "prep" ? "tab-prep" : "tab-stats");
        if (tab) { tab.classList.add("active"); tab.setAttribute("aria-selected", "true"); }

        ["dashboard-screen", "kpi-grid", "table-card-wrap", "db-filter-bar", "sample-alerts-panel"].forEach(id => {
            const el = document.getElementById(id); if (el) el.style.display = "none";
        });
        const t = document.getElementById("header-sheet-title");
        if (t) t.textContent = _view === "prep" ? "PSD Commitment" : "Statistiques de commande";

        const sc = ensureScreen();
        if (sc) { sc.classList.add("show"); sc.classList.toggle("prep-view", _view === "prep"); sc.scrollTop = 0; render(); fitHeight(); }
    }

    // L'écran Statistiques défile lui-même : hauteur = espace visible restant sous le header
    function fitHeight() {
        const sc = document.getElementById("stats-screen");
        if (!sc || !sc.classList.contains("show")) return;
        const top = Math.max(0, sc.getBoundingClientRect().top);
        sc.style.height = Math.max(300, window.innerHeight - top) + "px";
    }
    window.addEventListener("resize", fitHeight);

    function closeStats() {
        const sc = document.getElementById("stats-screen");
        if (sc) { sc.classList.remove("show"); sc.style.height = ""; }
        document.getElementById("tab-stats")?.classList.remove("active");
        document.getElementById("tab-prep")?.classList.remove("active");
    }

    // ══════════════════════════════════════════════════════════
    //  RENDU
    // ══════════════════════════════════════════════════════════
    function render() {
        const sc = document.getElementById("stats-screen");
        if (!sc || !sc.classList.contains("show")) return;
        const { details, ordering, alerts, seasons, preShip } = data();
        _updatedAt = new Date();

        const exfty = r => parseD(r["Possible etd"] || r["Possible Vsl date"]);

        // ── Calendriers en liste : chaque style avec sa date ──
        const psdOf = r => parseD(r.PSD);
        const isDoneText = v => /^(all\s*ok|in\s*house)/i.test(String(v || "").trim());
        const isAllOk = v => /^all\s*ok/i.test(String(v || "").trim());   // PSD « All OK » = prête, pas encore commencée
        const endOfWeek = (() => { const e = mondayOf(today0()); e.setDate(e.getDate() + 6); return e; })();
        const endNextWeek = (() => { const e = new Date(endOfWeek); e.setDate(e.getDate() + 7); return e; })();

        function calendar(getDate, soonDays, opts) {
            const rows = [], noDate = [], done = [];
            details.forEach(r => {
                const raw = opts.raw(r);
                if (opts.doneText && isDoneText(raw)) { done.push(r); return; }
                const d = getDate(r);
                if (!d) { noDate.push(r); return; }
                const n = dayDiff(d);
                if (opts.pastKeep != null && n < -opts.pastKeep) return;   // trop ancienne : retirée de la liste
                rows.push({ r, d, n });
            });
            rows.sort((a, b) => a.d - b.d);
            const groups = [
                { key: "late", title: opts.lateTitle, list: rows.filter(x => x.n < 0) },
                { key: "week", title: "Cette semaine", list: rows.filter(x => x.n >= 0 && x.d <= endOfWeek) },
                { key: "next", title: "Semaine prochaine", list: rows.filter(x => x.d > endOfWeek && x.d <= endNextWeek) },
                { key: "later", title: "Plus tard", list: rows.filter(x => x.d > endNextWeek) }
            ];
            const pastMode = opts.pastKeep != null;   // passé = neutre (« Il y a N j »), pas un retard
            const cd = n => n < 0 ? (pastMode ? (n === -1 ? "Hier" : `Il y a ${-n} j`) : `${opts.lateWord} de ${-n} j`)
                : n === 0 ? "Aujourd'hui" : n === 1 ? "Demain" : `Dans ${n} j`;
            const cls = n => n < 0 ? (pastMode ? "past" : "late") : n <= 7 ? "soon" : n <= soonDays ? "near" : "far";
            const row = x => {
                const st = x.r["Cust Style Ref"] || x.r.Style || "—";
                const sub = [x.r.CTLStyleRef || x.r["CTL Style Ref"], x.r.Client || x.r.Coll, opts.sub ? opts.sub(x.r) : ""].filter(Boolean).join(" · ");
                return `<div class="os-row ${cls(x.n)}" data-os="row" data-row="${x.r._rowIndex}">
                    <div class="os-date"><div class="d">${x.d.getDate()}</div><div class="m">${x.d.toLocaleDateString("fr-FR", { month: "short" }).replace(".", "")}</div></div>
                    <div class="os-st"><div class="n">${esc(st)}</div><div class="s">${esc(sub)}</div></div>
                    <span class="os-cd ${cls(x.n)}">${cd(x.n)}</span>
                </div>`;
            };
            let html = groups.filter(g => g.list.length).map(g =>
                `<div class="os-gh ${g.key === "late" && !pastMode ? "late" : ""}">${g.title}<span class="c">· ${g.list.length}</span></div>${g.list.map(row).join("")}`).join("");
            if (done.length) {
                html += `<div class="os-gh">${opts.doneTitle || "Terminé"}<span class="c">· ${done.length}</span></div>` + done.map(r => {
                    const st = r["Cust Style Ref"] || r.Style || "—";
                    return `<div class="os-row" data-os="row" data-row="${r._rowIndex}">
                        <div class="os-date">${opts.doneIcon || `<div class="d" style="color:#137333">✓</div><div class="m">ok</div>`}</div>
                        <div class="os-st"><div class="n">${esc(st)}</div><div class="s">${esc([r.CTLStyleRef, r.Client].filter(Boolean).join(" · "))}</div></div>
                        <span class="os-cd ${opts.doneCls || "done"}">${esc(String(opts.raw(r)).trim())}</span></div>`;
                }).join("");
            }
            if (!html) html = `<div class="os-empty">${opts.empty}</div>`;
            const foot = noDate.length ? `<div class="os-foot">${noDate.length} style${noDate.length > 1 ? "s" : ""} sans date : ${esc(noDate.slice(0, 8).map(r => r["Cust Style Ref"] || r.Style).join(", "))}${noDate.length > 8 ? "…" : ""}</div>` : "";
            const soonCount = rows.filter(x => x.n >= 0 && x.n <= soonDays).length;
            const lateCount = rows.filter(x => x.n < 0).length;
            return { html: `<div class="os-cal">${html}</div>${foot}`, soonCount, lateCount, soonList: rows.filter(x => x.n >= 0 && x.n <= soonDays).map(x => x.r) };
        }

        const calEx = calendar(exfty, EXFTY_SOON_DAYS, {
            raw: r => r["Possible etd"] || r["Possible Vsl date"], lateTitle: "Ex-Fty dépassée", lateWord: "Dépassée",
            empty: "Aucune date Ex-Fty.", sub: r => r.PSD && parseD(r.PSD) ? `PSD ${fmtShort(parseD(r.PSD))}` : ""
        });
        const calPsd = calendar(psdOf, PSD_SOON_DAYS, {
            raw: r => r.PSD, doneText: true, doneTitle: "All OK · PSD pas encore commencée", doneCls: "far",
            doneIcon: `<div class="d" style="color:#5f6368;font-size:15px">—</div><div class="m">à venir</div>`, lateTitle: `PSD passées (${PSD_PAST_KEEP} derniers jours)`, pastKeep: PSD_PAST_KEEP,
            empty: "Aucune PSD renseignée.", sub: r => exfty(r) ? `Ex-Fty ${fmtShort(exfty(r))}` : ""
        });

        // ── Préparation des styles : styles sans PSD passée + commitments (Details) ──
        // Commitments affichés, dans l'ordre des colonnes de l'Excel commitment (N, P, Q, S, T, U, AD)
        const PREP_COMMITS = [
            { key: "PPS_Approval",        label: "PPS Approval",   xl: "N",  fam: "Échantillons" },
            // done : date passée (et inchangée depuis l'upload PSD) = étape faite → « ✓ Envoyé / ✓ Lancé » + la date
            { key: "PPS_Sending",         label: "PPS Sending",    xl: "P",  fam: "Échantillons", done: "Envoyé" },
            { key: "SRS_Launching",       label: "SRS Launching",  xl: "Q",  fam: "Échantillons", done: "Lancé" },
            { key: "Sewing_Trims",        label: "Sewing",         xl: "S",  fam: "Accessoires" },
            { key: "Packing_Trims",       label: "Packing",        xl: "T",  fam: "Accessoires" },
            { key: "A4_Approval",         label: "A4 Approval",    xl: "U",  fam: "Validation & production" },
            { key: "PSD_Comments",        label: "Comments",       xl: "Y",  fam: "Validation & production", text: true },
            { key: "Leadtime_Production", label: "Leadtime Prod.", xl: "AD", fam: "Validation & production" }
        ];
        // Familles consécutives → ligne de titres au-dessus des colonnes
        const FAMS = PREP_COMMITS.reduce((acc, c) => {
            const last = acc[acc.length - 1];
            if (last && last.name === c.fam) last.n++; else acc.push({ name: c.fam, n: 1 });
            return acc;
        }, []);

        // Cellules légères (5) : texte coloré, sans pastille · détail au survol
        //  rouge = dépassé · orange = ≤ 7 j · noir = plus tard · vert = ✓ In House / All OK / Lancé
        const lc = (v, doneWord) => {
            const raw = String(v == null ? "" : v).trim();
            if (!raw || /invalid/i.test(raw)) return `<span class="pc na">—</span>`;
            if (/^(in\s*house|all\s*ok)/i.test(raw)) return `<span class="pc ok" title="${esc(raw)}">✓ ${esc(raw.replace(/\s*-\s*\d.*$/, ""))}</span>`;
            const d = parseD(raw);
            if (!d) return `<span class="pc tx" title="${esc(raw)}">${esc(raw.length > 16 ? raw.slice(0, 15) + "…" : raw)}</span>`;
            const n = dayDiff(d);
            // SRS dont la date (venue de l'upload PSD) est passée = lancé : « ✓ Lancé » + la date en petit dessous
            // PPS Sending / SRS Launching dont la date est passée = fait : « ✓ Envoyé » / « ✓ Lancé » + la date dessous
            if (doneWord && n < 0) return `<span class="pc ok pc-2l" title="${doneWord} le ${fmtShort(d)} (il y a ${-n} j)">✓ ${doneWord}<small>${fmtShort(d)}</small></span>`;
            const tip = n < 0 ? `Dépassé de ${-n} j` : n === 0 ? "Aujourd'hui" : `Dans ${n} j`;
            return `<span class="pc ${n < 0 ? "late" : n <= 7 ? "soon" : ""}" title="${fmtShort(d)} · ${tip}">${fmtShort(d)}</span>`;
        };
        // PSD à venir : date du jour ou future, « All OK » (prête, pas encore commencée) ou pas encore de date.
        // Exclues : PSD passée ou « In House ».
        const psdCell = x => {
            if (!x.psd && isAllOk(x.r.PSD)) return `<span class="pc-psd">All OK<span class="sub">pas encore commencée</span></span>`;
            if (!x.psd) return String(x.r.PSD || "").trim() ? `<span class="pc tx">${esc(x.r.PSD)}</span>` : `<span class="pc na">—</span>`;
            const n = x.psdN;
            const when = n === 0 ? "aujourd'hui" : n === 1 ? "demain" : `dans ${n} j`;
            // Compte à rebours : rouge ≤ 7 j · orange ≤ 14 j · gris au-delà
            const jc = n <= 7 ? "j7" : n <= 14 ? "j14" : "";
            return `<span class="pc-psd" title="PSD ${when}">${fmtShort(x.psd)}<span class="os-j ${jc}">${n === 0 ? "Jour J" : "J-" + n}</span></span>`;
        };
        // ── Dispatch → PPS (affichage seulement, Details n'est jamais modifié) ──
        //  Ligne Dispatch dont ITEM = PPS (ou PP sample / pre-production) et REF CO = le style
        //  → PPS Sending : « ✓ Envoyé » + date d'envoi · PPS Approval : statut APPROVAL du client
        const dspKey = Object.keys(window.state.data || {}).find(k => {
            const c = (window.SHEET_CONFIG || {})[k] || {};
            return Array.isArray(window.state.data[k]) && (/dispatch/i.test(k) || /dispatch/i.test(c.label || "") || /dispatch/i.test(c.sheetName || ""));
        });
        const dspRows = dspKey ? window.state.data[dspKey] : [];
        const dCols = dspRows.length ? Object.keys(dspRows[0]) : [];
        const dcol = rx => dCols.find(k => rx.test(k));
        const D_REF = dcol(/^\s*ref\s*co\s*$/i) || dcol(/style/i), D_ITEM = dcol(/^\s*item\s*$/i), D_DATE = dcol(/^\s*date\s*$/i);
        const D_AP = dCols.find(k => /approv/i.test(k) && !/date|file|pdf|attach|comment/i.test(k)), D_APD = dCols.find(k => /approv/i.test(k) && /date/i.test(k));
        const D_AWB = dcol(/tracking|awb|dhl/i);
        const PPS_RX = /\bpps\b|\bpp\s*samples?\b|pre[\s-]?prod/i;
        const ppsRows = (D_REF && D_ITEM) ? dspRows.filter(d => PPS_RX.test(String(d[D_ITEM] || ""))) : [];
        const dspFor = r => {
            const keys = [r["Cust Style Ref"], r.Style, r.CTLStyleRef, r["CTL Style Ref"]].map(norm).filter(k => k.length >= 4);
            if (!keys.length || !ppsRows.length) return null;
            // Sets (même nom, numéros différents) : la colonne CTL de Dispatch décide quand elle est remplie
            const ctl = norm(r.CTLStyleRef || r["CTL Style Ref"]);
            const hits = ppsRows.filter(d => {
                const list = String(d.CTL || "").split(/[,;\s]+/).map(norm).filter(Boolean);
                if (ctl && list.length) return list.includes(ctl) || list.includes(ctl.replace(/[tp]$/, "s"));
                const ref = norm(d[D_REF]); return ref && keys.some(k => ref.startsWith(k) || k.startsWith(ref));
            });
            if (!hits.length) return null;
            const dOf = d => parseD(d[D_DATE]);
            hits.sort((a, b) => (dOf(b) || 0) - (dOf(a) || 0));                 // envoi le plus récent d'abord
            const last = hits[0];
            const apHit = D_AP ? hits.find(d => String(d[D_AP] || "").trim() && !/pending|attente/i.test(d[D_AP])) : null;
            return {
                sent: dOf(last), awb: D_AWB ? String(last[D_AWB] || "").trim() : "", n: hits.length,
                ap: apHit ? String(apHit[D_AP]).trim() : "", apDate: apHit && D_APD ? parseD(apHit[D_APD]) : null
            };
        };
        // Cellules PPS remplacées par Dispatch quand une info existe
        const ppsSendCell = (x, fallback) => {
            const d = x.dsp; if (!d || !d.sent) return fallback;
            return `<span class="pc ok pc-2l pc-dsp" title="PPS envoyée le ${fmtShort(d.sent)}${d.awb ? " · " + esc(d.awb) : ""} (menu Dispatch)">${TRUCK} Envoyé<small>${fmtShort(d.sent)} · Dispatch</small></span>`;
        };
        const ppsApCell = (x, fallback) => {
            const d = x.dsp; if (!d || !d.ap) return fallback;
            const a = d.ap.toLowerCase();
            const cls = a.startsWith("approv") ? "ok" : a.startsWith("reject") ? "late" : "soon";
            const ic = cls === "ok" ? "✓" : cls === "late" ? "✕" : "•";
            return `<span class="pc ${cls} pc-2l" title="Approval du client dans Dispatch${d.apDate ? " le " + fmtShort(d.apDate) : ""}">${ic} ${esc(d.ap)}<small><span class="pc-tag">Dispatch</span>${d.apDate ? " " + fmtShort(d.apDate) : ""}</small></span>`;
        };

        // ── Risque de chaque style ──
        //  Rouge « À risque »     : un commitment dont la date est passée et qui n'est pas fait, ou PPS rejetée dans Dispatch
        //  Orange « À surveiller » : un commitment pas fait dans les 7 prochains jours
        //  Vert « En bonne voie » : le reste
        //  Fait = In House / All OK, PPS Sending ou SRS dont la date est passée, info Dispatch (envoyée / approuvée)
        const RISK_COMMITS = PREP_COMMITS.filter(c => !c.text);
        const riskOf = x => {
            const late = [], soon = [];
            if (x.dsp && /^reject/i.test(x.dsp.ap)) late.push("PPS rejetée (Dispatch)");
            RISK_COMMITS.forEach(c => {
                if (c.key === "PPS_Sending" && x.dsp && x.dsp.sent) return;
                if (c.key === "PPS_Approval" && x.dsp && x.dsp.ap) return;
                const raw = String(x.r[c.key] == null ? "" : x.r[c.key]).trim();
                if (!raw || /^(in\s*house|all\s*ok)/i.test(raw)) return;
                const d = parseD(raw); if (!d) return;
                const n = dayDiff(d);
                if (c.done && n < 0) return;                          // PPS envoyée / SRS lancé
                if (n < 0) late.push(`${c.label} en retard de ${-n} j`);
                else if (n <= 7) soon.push(`${c.label} ${n === 0 ? "aujourd'hui" : "dans " + n + " j"}`);
            });
            // Composants de Style Components pas encore In House alors que la date Sewing / Packing approche (≤ 7 j)
            try {
                const gap = typeof window.orcScGap === "function" ? window.orcScGap(x.r) : null;
                if (gap) [["sew", "Sewing_Trims", "sewing trim"], ["pack", "Packing_Trims", "packing trim"]].forEach(([g, key, lbl]) => {
                    const n = gap[g]; if (!n) return;
                    const d = parseD(String(x.r[key] == null ? "" : x.r[key]).trim()); if (!d) return;
                    const dd = dayDiff(d);
                    if (dd >= 0 && dd <= 7) soon.push(`${n} ${lbl}${n > 1 ? "s" : ""} pas encore In House`);
                });
            } catch (_) { }
            if (late.length) return { k: "late", label: "À risque", why: late };
            if (soon.length) return { k: "soon", label: "À surveiller", why: soon };
            return { k: "ok", label: "En bonne voie", why: [] };
        };
        const riskCell = x => {
            const rk = x.risk;
            const ic = rk.k === "late" ? RISK_IC.late : rk.k === "soon" ? RISK_IC.soon : RISK_IC.ok;
            // 1re raison en clair ; les autres derrière une puce « +N » (clic = liste complète)
            const more = rk.why.length - 1;
            return `<span class="os-risk ${rk.k}">${ic}${rk.label}</span>${rk.why.length ? `<span class="os-risk-why"><span class="os-risk-1">${esc(rk.why[0])}</span>${more > 0
                ? `<button type="button" class="os-risk-more" data-os="riskwhy" data-k="${rk.k}" data-st="${esc(x.r["Cust Style Ref"] || x.r.Style || "")}" data-why="${esc(rk.why.join("\n"))}" aria-label="Voir les ${rk.why.length} raisons">+${more}</button>` : ""}</span>` : ""}`;
        };

        const prepRows = details.map(r => {
            if (isDoneText(r.PSD) && !isAllOk(r.PSD)) return null;
            const psd = parseD(r.PSD);
            const psdN = psd ? dayDiff(psd) : null;
            if (psdN != null && psdN < 0) return null;
            const x = { r, psd, psdN, dsp: dspFor(r) };
            x.risk = riskOf(x);
            return x;
        }).filter(Boolean).sort((a, b) => {
            // PSD la plus proche d'abord, puis « All OK », puis styles sans date
            const rank = x => x.psdN != null ? x.psdN : isAllOk(x.r.PSD) ? 9000 : 9999;
            const ap = rank(a), bp = rank(b);
            return ap - bp;
        });
        const q = norm(_prepQ);
        const prepSearch = !q ? prepRows : prepRows.filter(x =>
            [x.r["Cust Style Ref"], x.r.Style, x.r.CTLStyleRef, x.r.Client, x.r.Coll].some(v => norm(v).includes(q)));
        // Filtre d'état (puces « à risque / à surveiller / en bonne voie »)
        const prepShown = !_riskF ? prepSearch : prepSearch.filter(x => x.risk.k === _riskF);
        const prepHTML = prepShown.length ? `
            <div class="os-tw os-scroll os-prep"><table class="os-t os-pc">
                <thead>
                    <tr class="fam"><th class="stk" rowspan="2">Style</th><th rowspan="2">PSD</th><th rowspan="2">Risque</th>${FAMS.map(f => `<th colspan="${f.n}" class="c"><span>${esc(f.name)}</span></th>`).join("")}</tr>
                    <tr>${PREP_COMMITS.map(c => `<th class="${c.text ? "" : "c"}" title="Colonne ${c.xl} de l'Excel commitment">${c.label}</th>`).join("")}</tr>
                </thead>
                <tbody>${prepShown.map(x => {
                    const st = x.r["Cust Style Ref"] || x.r.Style || "—";
                    return `<tr data-os="row" data-row="${x.r._rowIndex}" class="os-rk-${x.risk.k}">
                        <td class="stk"><b style="font-weight:500">${esc(st)}</b><span class="sub">${esc([x.r.CTLStyleRef, x.r.Client || x.r.Coll].filter(Boolean).join(" · "))}</span></td>
                        <td>${psdCell(x)}</td>
                        <td>${riskCell(x)}</td>
                        ${PREP_COMMITS.map(c => c.text
                            ? `<td class="os-cmt" title="${esc(x.r[c.key] || "")}">${esc(x.r[c.key] || "") || `<span class="pc na">—</span>`}</td>`
                            : `<td class="c">${c.key === "PPS_Sending" ? ppsSendCell(x, lc(x.r[c.key], c.done))
                                : c.key === "PPS_Approval" ? ppsApCell(x, lc(x.r[c.key], c.done))
                                : lc(x.r[c.key], c.done)}</td>`).join("")}</tr>`;
                }).join("")}</tbody></table></div>
            <div class="os-help"><span><span class="pc ok">✓</span>In House / All OK / PPS envoyé / SRS lancé</span><span><span class="pc late">date</span>Dépassé</span><span><span class="pc soon">date</span>≤ 7 j</span><span><span class="pc">date</span>Plus tard</span><span>${TRUCK} lu depuis Dispatch</span><span><span class="os-j j7">J-5</span>PSD ≤ 7 j</span><span><span class="os-j j14">J-12</span>≤ 14 j</span><span>Survoler une date pour le détail</span></div>`
            : `<div class="os-empty">${_riskF ? `Aucun style « ${({ late: "à risque", soon: "à surveiller", ok: "en bonne voie" })[_riskF]} »${q ? " pour cette recherche" : ""}. <button type="button" class="os-rk-reset" data-os="riskf" data-v="">Voir tous les styles</button>` : q ? "Aucun style ne correspond à la recherche." : "Tous les styles ont déjà eu leur PSD."}</div>`;

        // ── Suivi PSS : PSD passée → réception, envoi, puis approval du PSS ──
        // Règles :
        //  1. Seules les PSD avec une vraie date passée (ou aujourd'hui) comptent. « All OK » n'est pas une date
        //     et veut dire que la PSD n'a pas encore commencé → jamais dans cette liste.
        //  2. Le PSS doit partir PSS_AFTER_PSD (4) jours calendaires après la PSD.
        //  3. Données PSS : feuille « Pre Shipment » (PSS Received / PSS Sending / Approval), reliée par
        //     Style = CTLStyleRef (ou Cust Style Ref). Un style peut avoir plusieurs lignes (couleurs, destinations) :
        //     son statut est celui de la ligne la moins avancée.
        //  4. Statuts :
        //     • À recevoir            : PSS Received vide
        //     • Reçu · à envoyer      : PSS Received rempli, PSS Sending vide
        //     • Envoyé · attente approval : PSS Sending rempli, Approval vide (ou Pending)
        //     • Rejeté                : Approval = Rejected → reste dans la liste
        //     • Approved sur toutes les lignes → le style sort de la liste
        // Pièce d'un set : même numéro CTL dans « Style » ; le nom ne sert que si un numéro manque
        const pssOf = r => {
            if (typeof window.orcPieceMatch === "function")
                return preShip.filter(x => window.orcPieceMatch(x, r.CTLStyleRef || r["CTL Style Ref"], r["Cust Style Ref"]));
            const keys = [r.CTLStyleRef, r["CTL Style Ref"], r["Cust Style Ref"]].filter(Boolean).map(norm);
            return preShip.filter(x => keys.includes(norm(x.Style)) || keys.includes(norm(x.Description)));
        };
        const filled = v => !!String(v == null ? "" : v).trim();
        const pDate = v => parseOrd(v) || parseD(v);
        const STAGE = {
            0: { key: "recv",  label: "À recevoir",                 cls: "" },
            1: { key: "send",  label: "Reçu · à envoyer",           cls: "send" },
            2: { key: "appr",  label: "Envoyé · attente approval",  cls: "appr" },
            9: { key: "rej",   label: "Rejeté",                     cls: "late" }
        };
        const lineStage = x => {
            const ap = String(x.Approval || "").trim().toLowerCase();
            if (ap.startsWith("reject")) return 9;
            if (ap.startsWith("approv")) return 3;
            if (filled(x["PSS Sending"])) return 2;
            if (filled(x["PSS Received"])) return 1;
            return 0;
        };
        const pssRows = details.map(r => {
            if (isDoneText(r.PSD)) return null;            // « All OK » / « In House » : pas une date de PSD
            const psd = parseD(r.PSD);
            if (!psd) return null;
            const since = -dayDiff(psd);                   // jours depuis la PSD
            if (since < 0) return null;                    // PSD pas encore passée
            const pss = pssOf(r);
            const stages = pss.length ? pss.map(lineStage) : [0];
            let stage = stages.includes(9) ? 9 : Math.min(...stages);
            if (stage === 3) return null;                  // tout est approuvé → terminé
            const due = new Date(psd); due.setDate(due.getDate() + PSS_AFTER_PSD);
            const left = dayDiff(due);                     // > 0 : reste N j · 0 : aujourd'hui · < 0 : retard
            const latest = k => pss.map(x => pDate(x[k])).filter(Boolean).sort((p, q) => q - p)[0] || null;
            const recv = latest("PSS Received"), sent = latest("PSS Sending");
            const nSent = pss.filter(x => filled(x["PSS Sending"])).length;
            const late = stage <= 1 && left < 0;          // en retard seulement tant que le PSS n'est pas parti
            return { r, psd, since, due, left, recv, sent, stage, late, nLines: pss.length, nSent };
        }).filter(Boolean).sort((a, b) => (b.late - a.late) || (a.stage === 9 ? -1 : b.stage === 9 ? 1 : a.stage - b.stage) || (a.left - b.left));

        const cnt = st => pssRows.filter(x => x.stage === st).length;
        const pssLate = pssRows.filter(x => x.late).length;
        const pssDue = x => x.stage >= 2
            ? `<span class="os-cm ok">Envoyé${x.sent ? " le " + fmtShort(x.sent) : ""}</span>`
            : x.left < 0 ? `<span class="os-cm late">${fmtShort(x.due)} · retard ${-x.left} j</span>`
            : x.left === 0 ? `<span class="os-cm soon">Aujourd'hui</span>`
            : `<span class="os-cm ${x.left <= 1 ? "soon" : "date"}">${fmtShort(x.due)} · dans ${x.left} j</span>`;
        const pssRecv = x => x.recv ? `<span class="os-cm date">Reçu le ${fmtShort(x.recv)}</span>` : `<span class="os-cm txt">Pas encore reçu</span>`;
        const pssTag = x => {
            const s0 = STAGE[x.stage];
            const icon = x.stage === 0 ? "📦" : x.stage === 1 ? "📤" : x.stage === 2 ? "⏳" : "✖";
            return `<span class="os-pss-tag ${x.late ? "late" : s0.cls}">${icon} ${s0.label}</span>` +
                (x.nLines > 1 && x.nSent && x.nSent < x.nLines ? `<span class="sub">${x.nSent}/${x.nLines} lignes envoyées</span>` : "");
        };
        const pssHTML = pssRows.length ? `
            <div class="os-pss-kpis">
                <span class="os-pss-kpi"><b>${pssRows.length}</b>en cours</span>
                ${pssLate ? `<span class="os-pss-kpi late"><b>${pssLate}</b>en retard</span>` : ""}
                ${cnt(0) ? `<span class="os-pss-kpi"><b>${cnt(0)}</b>à recevoir</span>` : ""}
                ${cnt(1) ? `<span class="os-pss-kpi ok"><b>${cnt(1)}</b>reçus · à envoyer</span>` : ""}
                ${cnt(2) ? `<span class="os-pss-kpi appr"><b>${cnt(2)}</b>envoyés · attente approval</span>` : ""}
                ${cnt(9) ? `<span class="os-pss-kpi late"><b>${cnt(9)}</b>rejetés</span>` : ""}
            </div>
            <div class="os-tw os-scroll"><table class="os-t">
                <thead><tr><th>Style</th><th>Statut</th><th>PSD</th><th class="c">Depuis la PSD</th><th class="c">PSS à envoyer le</th><th class="c">PSS reçu</th></tr></thead>
                <tbody>${pssRows.map(x => {
                    const st = x.r["Cust Style Ref"] || x.r.Style || "—";
                    return `<tr data-os="row" data-row="${x.r._rowIndex}">
                        <td><b style="font-weight:500">${esc(st)}</b><span class="sub">${esc([x.r.CTLStyleRef, x.r.Client || x.r.Coll].filter(Boolean).join(" · "))}</span></td>
                        <td>${pssTag(x)}</td>
                        <td>${fmtShort(x.psd)}</td>
                        <td class="c">${x.since === 0 ? "Aujourd'hui" : `${x.since} j`}</td>
                        <td class="c">${pssDue(x)}</td>
                        <td class="c">${pssRecv(x)}</td></tr>`;
                }).join("")}</tbody></table></div>
            <div class="os-help"><span>Règle : PSS à envoyer ${PSS_AFTER_PSD} jours après la PSD</span><span><span class="os-cm late">date</span>Envoi en retard</span><span>Feuille « Pre Shipment » : PSS Received → PSS Sending → Approval · le style sort de la liste quand toutes ses lignes sont « Approved »</span><span>« All OK » = PSD pas encore commencée</span></div>`
            : `<div class="os-empty">Aucun PSS en cours.</div>`;

        // ── Planning des quantités : styles regroupés par semaine / mois d'Ex-Fty ou de PSD ──
        //  Quantité = Conf Total (sinon Target Qty). PSD « All OK » / « In House » et styles
        //  sans date sont regroupés à part, en fin de liste.
        const qtyOf = r => {
            const v = r["Conf Total"] != null && String(r["Conf Total"]).trim() !== "" ? r["Conf Total"] : r["Target Qty"];
            const n = parseFloat(String(v == null ? "" : v).replace(/[^0-9.\-]/g, ""));
            return isFinite(n) ? n : 0;
        };
        const fmtQ = n => Math.round(n).toLocaleString("fr-FR");
        const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
        const planDate = r => _planBy === "psd" ? (isDoneText(r.PSD) ? null : parseD(r.PSD)) : exfty(r);
        const periodOf = d => {
            if (_planUnit === "month") {
                const start = new Date(d.getFullYear(), d.getMonth(), 1);
                return { id: "m" + d.getFullYear() + "-" + d.getMonth(), start,
                         lbl: MONTHS[d.getMonth()].replace(/^./, c => c.toUpperCase()) + " " + d.getFullYear(), sub: "" };
            }
            const start = mondayOf(d), end = new Date(start); end.setDate(end.getDate() + 6);
            return { id: "w" + start.toISOString().slice(0, 10), start, lbl: "Semaine " + isoWeek(d),
                     sub: `${start.getDate()} ${MONTHS[start.getMonth()]} – ${end.getDate()} ${MONTHS[end.getMonth()]}` };
        };
        const planGroups = {}, planOther = { allok: [], nodate: [] };
        details.forEach(r => {
            if (_planBy === "psd" && isDoneText(r.PSD)) { planOther.allok.push(r); return; }
            const d = planDate(r);
            if (!d) { planOther.nodate.push(r); return; }
            const p = periodOf(d);
            (planGroups[p.id] = planGroups[p.id] || { ...p, items: [] }).items.push({ r, d });
        });
        const nowP = periodOf(today0()).id;
        const planList = Object.values(planGroups).sort((a, b) => a.start - b.start).map(g => ({
            ...g, qty: g.items.reduce((t, x) => t + qtyOf(x.r), 0),
            past: g.start < periodOf(today0()).start, now: g.id === nowP
        }));
        [["allok", "All OK / In House", "PSD sans date (prête ou faite en interne)"], ["nodate", "Sans date", _planBy === "psd" ? "PSD non renseignée" : "Ex-Fty non renseignée"]]
            .forEach(([k, lbl, sub]) => {
                if (!planOther[k].length) return;
                planList.push({ id: k, lbl, sub, nodate: true, items: planOther[k].map(r => ({ r, d: null })),
                                qty: planOther[k].reduce((t, r) => t + qtyOf(r), 0) });
            });
        const planMax = Math.max(1, ...planList.map(g => g.qty));
        const planTotalQ = planList.reduce((t, g) => t + g.qty, 0);
        const planComing = planList.filter(g => !g.past && !g.nodate);
        const comingQ = planComing.reduce((t, g) => t + g.qty, 0);
        const comingN = planComing.reduce((t, g) => t + g.items.length, 0);
        const nextG = planComing[0];
        const PAL = ["#1a73e8", "#ea4335", "#fbbc04", "#34a853", "#8ab4f8", "#f28b82", "#fdd663", "#81c995", "#174ea6", "#a50e0e"];   // couleurs Google
        const styleColor = {};
        details.forEach((r, i) => { styleColor[r._rowIndex != null ? r._rowIndex : i] = PAL[i % PAL.length]; });
        const colorOf = r => styleColor[r._rowIndex] || PAL[0];
        const pct = n => planTotalQ ? Math.round(n / planTotalQ * 100) : 0;
        const unitW = _planUnit === "week" ? "semaine" : "mois";
        const chartList = planList;
        const planHTML = `
            <div class="os-pl">
            <div class="os-pl-h">
                <div>
                    <div class="os-bt">Planning des quantités</div>
                    <div class="os-bs" style="margin:2px 0 0">Styles et pièces (Conf Total) par ${unitW} de ${_planBy === "psd" ? "PSD" : "Ex-Fty"} · cliquer une colonne ou une ligne pour voir les styles</div>
                </div>
                <div style="display:flex;gap:8px;flex-wrap:wrap">
                    <span class="os-seg" role="group" aria-label="Date utilisée">
                        <button data-os="planby" data-v="exfty" class="${_planBy === "exfty" ? "on" : ""}">Ex-Fty</button>
                        <button data-os="planby" data-v="psd" class="${_planBy === "psd" ? "on" : ""}">PSD</button>
                    </span>
                    <span class="os-seg" role="group" aria-label="Regroupement">
                        <button data-os="planunit" data-v="week" class="${_planUnit === "week" ? "on" : ""}">Semaine</button>
                        <button data-os="planunit" data-v="month" class="${_planUnit === "month" ? "on" : ""}">Mois</button>
                    </span>
                </div>
            </div>
            <div class="os-pl-kpis">
                <span class="os-pl-kpi"><b>${fmtQ(planTotalQ)}</b>pièces · ${details.length} styles</span>
                <span class="os-pl-kpi ok"><b>${fmtQ(comingQ)}</b>à venir · ${comingN} style${comingN > 1 ? "s" : ""}</span>
                ${nextG ? `<span class="os-pl-kpi ${nextG.now ? "today" : ""}"><b>${fmtQ(nextG.qty)}</b>${nextG.now ? (_planUnit === "week" ? "cette semaine" : "ce mois-ci") : "prochaine période"} · ${esc(nextG.lbl)}</span>` : ""}
                ${(() => { const pk = planList.filter(g => !g.nodate).sort((a, b) => b.qty - a.qty)[0];
                    return pk ? `<span class="os-pl-kpi"><b>${fmtQ(pk.qty)}</b>pic · ${esc(pk.lbl)}</span>` : ""; })()}
            </div>
            ${chartList.length ? `
            <div class="os-pl-chart" role="img" aria-label="Pièces par ${unitW}">
                ${chartList.map(g => `<div class="os-pl-col ${g.past ? "past" : ""} ${g.now ? "now" : ""} ${g.nodate ? "nodate" : ""} ${_planOpen.has(g.id) ? "sel" : ""}"
                        data-os="plangrp" data-v="${g.id}" title="${esc(g.lbl)} · ${fmtQ(g.qty)} pcs · ${g.items.length} style${g.items.length > 1 ? "s" : ""}">
                        <span class="v">${g.qty >= 10000 ? (g.qty / 1000).toFixed(1).replace(".0", "") + "k" : fmtQ(g.qty)}</span>
                        <span class="b" style="height:${Math.max(3, Math.round(g.qty / planMax * 130))}px"></span>
                    </div>`).join("")}
            </div>
            <div class="os-pl-axis">${chartList.map(g => `<span class="${g.past ? "past" : ""} ${g.now ? "now" : ""}"><b>${esc(g.nodate ? (g.id === "allok" ? "All OK" : "Sans date") : _planUnit === "week" ? "S" + g.lbl.replace(/\D+/g, "") : g.lbl)}</b>${esc(g.nodate ? "" : _planUnit === "week" ? (g.sub || "").split(" – ")[0] : "")}</span>`).join("")}</div>` : ""}
            ${planList.length ? planList.map(g => {
                const open = _planOpen.has(g.id);
                const cls = [open ? "open" : "", g.past ? "past" : "", g.now ? "now" : "", g.nodate ? "nodate" : ""].join(" ");
                const items = g.items.slice().sort((a, b) => (a.d || 0) - (b.d || 0) || qtyOf(b.r) - qtyOf(a.r));
                const gq = Math.max(1, g.qty);
                return `<div class="os-pl-row ${cls}" data-os="plangrp" data-v="${g.id}" role="button" aria-expanded="${open}">
                        <i class="ti ti-chevron-right chev" aria-hidden="true"></i>
                        <div class="os-pl-lbl">${esc(g.lbl)}${g.now ? `<span class="pill">en cours</span>` : ""}<small>${esc(g.sub || "")}</small></div>
                        <div class="os-pl-stack" style="width:${Math.max(6, Math.round(g.qty / planMax * 100))}%">${items.map(x =>
                            `<i style="flex:${Math.max(1, qtyOf(x.r))};background:${colorOf(x.r)}" title="${esc(x.r["Cust Style Ref"] || x.r.Style || "")} · ${fmtQ(qtyOf(x.r))} pcs"></i>`).join("")}</div>
                        <div class="os-pl-q">${fmtQ(g.qty)}<small>pcs · ${pct(g.qty)} %</small></div>
                        <div class="os-pl-n">${g.items.length} style${g.items.length > 1 ? "s" : ""}</div>
                    </div>` + (open ? `<div class="os-pl-list">${items.map(x => {
                        const st = x.r["Cust Style Ref"] || x.r.Style || "—";
                        return `<div class="os-pl-it"><span class="dot" style="background:${colorOf(x.r)}"></span>
                            <div><b style="font-weight:500">${esc(st)}</b><span class="s"> · ${esc([x.r.CTLStyleRef, x.r["Style Type"]].filter(Boolean).join(" · "))}</span></div>
                            <div class="d">${x.d ? fmtShort(x.d) : esc(String(x.r.PSD || "—"))}</div>
                            <div class="q">${fmtQ(qtyOf(x.r))}<small>${Math.round(qtyOf(x.r) / gq * 100)} %</small></div></div>`;
                    }).join("")}</div>` : "");
            }).join("") : `<div class="os-empty">Aucun style.</div>`}
            </div>`;

        const topHTML = `
            <div class="os-top">
                <span class="os-upd">Mis à jour à ${_updatedAt.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}${_season ? ` · ${esc(_season)}` : ""}</span>
                <span style="display:flex;gap:8px;align-items:center">
                    ${_view === "prep" ? `<input class="os-search" type="search" placeholder="Rechercher un style, CTL ref…" value="${esc(_prepQ)}" aria-label="Rechercher un style">` : ""}
                    <select class="os-season ${_season ? "on" : ""}" aria-label="Filtrer par saison">
                        <option value="">Toutes les saisons</option>
                        ${seasons.map(x => `<option value="${esc(x)}" ${x === _season ? "selected" : ""}>${esc(x)}</option>`).join("")}
                    </select>
                </span>
            </div>`;

        // ── Menu fixe « PSD Commitment » ──
        if (_view === "prep") {
            setTimeout(() => {
                const b = document.getElementById("os-psd-import");
                if (b && !b._tip && typeof window.orcIconTip === "function") { window.orcIconTip(b); b._tip = 1; }
            }, 0);
            sc.innerHTML = topHTML + psdReminderHTML() + `
            <div class="os-box" style="margin-bottom:12px">
                <div class="os-prep-h">
                    <div style="min-width:0"><div class="os-bt">PSD Commitment</div>
                <div class="os-bs">${prepShown.length}${(q || _riskF) ? ` sur ${prepRows.length}` : ""} style${prepShown.length > 1 ? "s" : ""} sans PSD passée · commitments dans l'ordre de l'Excel (PPS Approval → Comments → Leadtime Prod.) · trié par PSD la plus proche</div>
                <div class="os-rk-sum" role="group" aria-label="Filtrer par état">${["late", "soon", "ok"].map(k => {
                    const n = prepSearch.filter(x => x.risk.k === k).length;
                    const lab = { late: "à risque", soon: "à surveiller", ok: "en bonne voie" }[k];
                    const on = _riskF === k;
                    return `<button type="button" class="os-rk-chip ${k}${on ? " on" : ""}${_riskF && !on ? " dim" : ""}" data-os="riskf" data-v="${on ? "" : k}" aria-pressed="${on}">${on ? RISK_IC.ok.replace('width="13" height="13"', 'width="14" height="14"') : "<i></i>"}${n} ${lab}</button>`;
                }).join("")}${_riskF ? `<button type="button" class="os-rk-all" data-os="riskf" data-v="">Tous (${prepSearch.length})</button>` : ""}</div></div>
                    <button type="button" id="os-psd-import" class="os-psd-btn" aria-label="Importer PSD" data-tip="Importer PSD" onclick="window.orcPsdImport && window.orcPsdImport()">
                        <svg viewBox="0 0 26 26" aria-hidden="true"><rect x="3" y="5" width="16" height="16" rx="2.5" fill="#fff"/><path d="M3 10h16" stroke="#1A73E8" stroke-width="1.5"/>
                        <path d="M7.5 3.5v3M14.5 3.5v3" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>
                        <text x="11" y="18.2" text-anchor="middle" font-family="Arial,sans-serif" font-size="6" font-weight="900" fill="#1A73E8">PSD</text>
                        <g class="up"><circle cx="20" cy="7" r="5.2" fill="#fff"/><path d="M20 9.8V4.4M17.7 6.6L20 4.3l2.3 2.3" fill="none" stroke="#1A73E8" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></g></svg>
                    </button>
                </div>
                ${prepHTML}
            </div>`;
            return;
        }

        // ── Statistiques ──
        sc.innerHTML = topHTML + `
            <div class="os-grid2">
                <div class="os-box">
                    <div class="os-bt">Calendrier Ex-Fty</div>
                    <div class="os-bs">Chaque style avec sa date Ex-Fty (Possible etd)</div>
                    ${calEx.html}
                </div>
                <div class="os-box">
                    <div class="os-bt">Calendrier PSD</div>
                    <div class="os-bs">${calPsd.soonCount ? `<b style="color:#b06000;font-weight:500">${calPsd.soonCount} PSD dans les ${PSD_SOON_DAYS} prochains jours</b>` : `Aucune PSD dans les ${PSD_SOON_DAYS} prochains jours`}${calPsd.lateCount ? ` · ${calPsd.lateCount} passée${calPsd.lateCount > 1 ? "s" : ""} ces ${PSD_PAST_KEEP} derniers jours` : ""}</div>
                    ${calPsd.html}
                </div>
            </div>
            <div class="os-box" style="margin-bottom:12px">${planHTML}</div>
            <div class="os-box" style="margin-bottom:12px">
                <div class="os-bt">Suivi des PSS</div>
                <div class="os-bs">Styles dont la PSD est passée : réception, envoi puis approval du shipment sample · trié par urgence</div>
                ${pssHTML}
            </div>`;
    }

    // ══════════════════════════════════════════════════════════
    //  INIT
    // ══════════════════════════════════════════════════════════
    function init() {
        injectCSS();
        let tries = 0;
        const t = setInterval(() => {
            if ((ensureNav() && ensureScreen()) || ++tries > 60) clearInterval(t);
        }, 400);

        // Tout autre onglet du menu ferme la page Statistiques
        document.addEventListener("click", e => {
            const nav = e.target.closest(".nav-item, .hg-new");
            if (nav && nav.id !== "tab-stats" && nav.id !== "tab-prep" && nav.id !== "hg-settings") closeStats();
        }, true);

        // Rafraîchir quand les données ou les alertes changent
        document.addEventListener("sa:updated", render);
        setInterval(render, 60000);

        window.openOrderStats = () => openStats("stats");
        window.openStylePrep = () => openStats("prep");
    }

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
    else setTimeout(init, 350);

})();
