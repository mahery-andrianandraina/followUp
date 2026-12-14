// ══════════════════════════════════════════════════════════════
//  ORCHESTRA — Dispatch : règle « ne rater aucun approval »
//
//  Pour chaque ligne du menu Dispatch dont la colonne APPROVAL est vide
//  (ou « En attente / Pending ») :
//    • colis DHL livré depuis moins de 5 jours  → « Approval en attente »
//    • colis DHL livré depuis 5 jours ou plus   → « En retard » (relancer)
//    • colis encore en route                    → pas d'alerte (rien à faire)
//    • AWB sans statut DHL                      → « Info manquante » (scanner)
//    • pas d'AWB du tout                        → « Info manquante »
//  Les alertes vont dans la cloche (Alertes Globales).
//  Dès que la colonne APPROVAL est remplie, l'alerte disparaît.
// ══════════════════════════════════════════════════════════════
(function () {
    "use strict";

    const LATE_DAYS = 5;                                   // délai après livraison
    const MENU_RX = /dispatch/i;                           // menus concernés
    const APPROVAL_RX = /approv/i;                         // colonne statut approval
    const NOT_STATUS_RX = /file|fichier|attach|pdf|png|pi[eè]ce|joint|date|comment|remark|url|link/i;
    const PENDING_RX = /^\s*$|pending|attente|wait|tbc|to be confirmed|^\s*[-–—?]+\s*$/i;

    const ICON_CLOCK = '<svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" style="vertical-align:-1px"><path d="M12 2a10 10 0 100 20 10 10 0 000-20zm.5 5H11v6l5.2 3.2.8-1.3-4.5-2.7V7z"/></svg>';
    const ICON_ALERT = '<svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" style="vertical-align:-1px"><path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"/></svg>';
    const ICON_INFO  = '<svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" style="vertical-align:-1px"><path d="M12 2a10 10 0 100 20 10 10 0 000-20zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z"/></svg>';

    const cfgAll = () => window.SHEET_CONFIG || {};
    const data = () => (window.state && window.state.data) || {};

    function dispatchSheets() {
        const cfg = cfgAll();
        return Object.keys(data()).filter(k => {
            if (!Array.isArray(data()[k])) return false;
            const c = cfg[k] || {};
            return MENU_RX.test(k) || MENU_RX.test(c.label || "") || MENU_RX.test(c.sheetName || "");
        });
    }

    function colsOf(sheet) {
        const keys = new Set();
        ((cfgAll()[sheet] || {}).cols || []).forEach(c => c && c.key && keys.add(c.key));
        (data()[sheet] || []).slice(0, 30).forEach(r => Object.keys(r).forEach(k => { if (k.charAt(0) !== "_") keys.add(k); }));
        return [...keys];
    }

    function approvalCol(sheet) {
        const cols = colsOf(sheet);
        return cols.find(k => APPROVAL_RX.test(k) && !NOT_STATUS_RX.test(k))
            || cols.find(k => /^\s*(statut|status)\s*(approval)?\s*$/i.test(k))
            || null;
    }

    const pick = (r, rx) => { const k = Object.keys(r).find(x => rx.test(x)); return k ? String(r[k] || "").trim() : ""; };

    function dayStart(v) {
        const d = new Date(v);
        if (isNaN(d)) return null;
        d.setHours(0, 0, 0, 0);
        return d;
    }
    function daysSince(v) {
        const d = dayStart(v); if (!d) return null;
        const t = new Date(); t.setHours(0, 0, 0, 0);
        return Math.round((t - d) / 86400000);
    }
    const fmt = v => { const d = new Date(v); return isNaN(d) ? "" : d.toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" }); };

    function clientOf(style) {
        if (!style) return "";
        const det = (data().details || []).find(r => String(r.Style || "").trim().toUpperCase() === style.toUpperCase());
        return det ? (det.Client || "") : "";
    }

    function buildItems(sheet) {
        const apCol = approvalCol(sheet);
        if (!apCol) return [];
        const rows = data()[sheet] || [];
        const rowAwbs = typeof window.orcRowAwbs === "function" ? window.orcRowAwbs : () => [];
        const dhl = typeof window.orcDhlStatus === "function" ? window.orcDhlStatus : () => null;
        const items = [];

        rows.forEach(r => {
            const ap = String(r[apCol] == null ? "" : r[apCol]);
            if (!PENDING_RX.test(ap)) return;                     // approval déjà renseigné

            const style = pick(r, /^\s*(ref\s*co|style|cust\s*style|ctl\s*style)/i) || "—";
            const item = pick(r, /^\s*(item|trims?|article|type)\s*$/i);
            const sent = pick(r, /^\s*(date|sending\s*date|date\s*d'?envoi|dispatch\s*date)\s*$/i);
            const awbs = rowAwbs(sheet, r);
            const base = {
                style, desc: "", trims: item, client: clientOf(style),
                sheet, rowIndex: r._rowIndex, layout: "gen", _rule: "dispatch-approval"
            };
            const sentTxt = sent ? `Envoyé le ${fmt(sent)}` : "";

            if (!awbs.length) {
                items.push(Object.assign(base, {
                    dotCls: "dot-nopo", tagCls: "tag-nopo", urgency: "low",
                    tagLabel: `${ICON_INFO} Approval vide · AWB manquant`,
                    title: `${style}${item ? " · " + item : ""} — approval vide, pas d'AWB`,
                    action: "Ajouter l'AWB pour suivre la livraison, ou remplir APPROVAL",
                    meta: [sentTxt, `${apCol} : vide`].filter(Boolean).join(" · ")
                }));
                return;
            }

            const st = awbs.map(a => dhl(a));
            if (st.some(x => !x)) {
                items.push(Object.assign(base, {
                    dotCls: "dot-nopo", tagCls: "tag-nopo", urgency: "low",
                    tagLabel: `${ICON_INFO} Approval vide · statut DHL inconnu`,
                    title: `${style}${item ? " · " + item : ""} — statut DHL inconnu (${awbs.join(", ")})`,
                    action: "Scanner l'AWB pour savoir si le client a reçu le colis",
                    meta: [sentTxt, `AWB : ${awbs.join(", ")}`].filter(Boolean).join(" · ")
                }));
                return;
            }
            if (!st.every(x => x.code === "delivered")) return;   // encore en route : rien à faire

            const dates = st.map(x => x.at).filter(Boolean).map(a => new Date(a)).filter(d => !isNaN(d));
            const deliveredAt = dates.length ? new Date(Math.max(...dates)) : null;
            const d = deliveredAt ? daysSince(deliveredAt) : LATE_DAYS;
            const late = d >= LATE_DAYS;
            const livTxt = deliveredAt ? `Livré le ${fmt(deliveredAt)}` : "Livré";
            const ago = d === 0 ? "aujourd'hui" : d === 1 ? "hier" : `il y a ${d} j`;

            items.push(Object.assign(base, late ? {
                dotCls: "dot-late", tagCls: "tag-late", urgency: "high",
                tagLabel: `${ICON_ALERT} Approval en retard · livré ${ago}`,
                title: `${style}${item ? " · " + item : ""} — livré ${ago}, toujours pas d'approval`,
                action: "Relancer le client pour l'approval",
                meta: [livTxt, `AWB : ${awbs.join(", ")}`, sentTxt].filter(Boolean).join(" · ")
            } : {
                dotCls: "dot-approve", tagCls: "tag-approve", urgency: "mid",
                tagLabel: `${ICON_CLOCK} Approval en attente · livré ${ago}`,
                title: `${style}${item ? " · " + item : ""} — livré ${ago}, approval en attente`,
                action: `Relance prévue dans ${LATE_DAYS - d} j si pas de réponse`,
                meta: [livTxt, `AWB : ${awbs.join(", ")}`, sentTxt].filter(Boolean).join(" · ")
            }));
        });
        return items;
    }

    function addTo(all) {
        try {
            const filter = typeof window._notifFilter === "function" ? window._notifFilter : null;
            dispatchSheets().forEach(sheet => {
                let items = buildItems(sheet);
                if (filter) items = items.filter(filter);
                if (!items.length) return;
                const label = (cfgAll()[sheet] || {}).label || sheet;
                const prev = all[sheet] && all[sheet].items ? all[sheet].items.filter(i => i._rule !== "dispatch-approval") : [];
                all[sheet] = { label, items: prev.concat(items) };
            });
        } catch (e) { console.warn("[Dispatch approval]", e); }
        return all;
    }

    function patch() {
        const cur = window.collectAllAlerts;
        if (typeof cur !== "function") { setTimeout(patch, 400); return; }
        if (cur._dispatchApproval) return;
        const wrapped = function () { return addTo(cur.apply(this, arguments) || {}); };
        wrapped._dispatchApproval = true;
        window.collectAllAlerts = wrapped;
        try { if (typeof window.updateGlobalNotifBadge === "function") window.updateGlobalNotifBadge(); } catch (_) {}
    }
    patch();

    window.orcDispatchApprovalItems = () => dispatchSheets().reduce((a, s) => a.concat(buildItems(s)), []);
})();
