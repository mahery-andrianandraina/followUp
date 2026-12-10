// ══════════════════════════════════════════════════════════════
//  ORCHESTRA — AWB cliquables (DHL) + arrivée estimée
//
//  • Sample et Pre Shipment : chaque numéro AWB de la colonne « AWB »
//    devient un lien qui ouvre son suivi DHL (nouvel onglet).
//  • Pre Shipment : pour un PSS envoyé et pas encore approuvé/refusé,
//    une puce « ≈ arrivée … » donne une ESTIMATION (DHL Express,
//    jours ouvrés selon la destination). Ce n'est pas le suivi réel.
// ══════════════════════════════════════════════════════════════
(function () {
    "use strict";

    const DHL_URL = n => `https://www.dhl.com/mg-fr/home/tracking.html?tracking-id=${encodeURIComponent(n)}&submit=1`;
    const SHEETS = ["sample", "preship"];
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
        .awb-eta.wait{background:#e8f0fe;color:#0b57d0;} .awb-eta.late{background:#fef7e0;color:#8a4b00;}`;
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

    function enhance() {
        const st = window.state;
        if (!st || st.activeView !== "sheet" || !SHEETS.includes(st.activeSheet)) return;
        const rows = (st.data && st.data[st.activeSheet]) || [];
        css();
        document.querySelectorAll('#table-body td[data-key="AWB"]').forEach(td => {
            if (td.dataset.awbDone) return;
            const ri = +td.dataset.rowIndex;
            const row = rows.find(r => r._rowIndex === ri);
            const val = row ? String(row["AWB"] || "").trim() : td.textContent.trim();
            if (!val) return;
            td.dataset.awbDone = "1";
            const inner = td.firstElementChild && td.children.length === 1 && !td.firstElementChild.matches("a") ? td.firstElementChild : td;
            inner.innerHTML = linkify(val) + (st.activeSheet === "preship" && row ? etaChip(row) : "");
        });
    }

    // Un clic sur le lien ne doit pas ouvrir l'édition de la cellule
    document.addEventListener("click", e => { if (e.target.closest("a.awb-link")) e.stopPropagation(); }, true);
    document.addEventListener("dblclick", e => { if (e.target.closest("a.awb-link")) e.stopPropagation(); }, true);

    // Ancien suivi simulé (désactivé) → ouvre le vrai suivi DHL
    window.awbDoTrack = function (btn, awb) { if (awb) window.open(DHL_URL(awb), "_blank", "noopener"); };
    window.orcAwbUrl = DHL_URL;
    window.orcAwbLinkify = linkify;

    // Après chaque affichage du tableau
    function hook() {
        if (typeof window.renderTable !== "function" || window.renderTable._awb) return false;
        const orig = window.renderTable;
        const w = function () { const r = orig.apply(this, arguments); try { enhance(); } catch (e) { console.warn("[AWB]", e); } return r; };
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
