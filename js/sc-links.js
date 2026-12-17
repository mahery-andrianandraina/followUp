// ══════════════════════════════════════════════════════════════
//  ORCHESTRA — Style Components reçoit les infos des autres menus
//
//  1. Composants venant d'Ordering (jamais écrits dans la feuille)
//     Pour chaque style présent dans Style Components, chaque trim commandé devient un composant :
//       Composant = Trims · Status = In House (livré) / PO Sent (confirmé) / Pending
//       Date PO = PO Date · Due Date = Ready Date · Details = Fournisseur · PO # · Couleur · Comments
//     Les commandes Cancelled sont ignorées. On les modifie dans Ordering.
//  2. Résumé du style : PSD · Sample · Pre Shipment · Dernier Dispatch
//  Utilisé SEULEMENT dans le rapport Style Components (PDF et mail).
//  La liste à l'écran garde uniquement ce qui est saisi à la main.
// ══════════════════════════════════════════════════════════════
(function () {
    "use strict";

    const SC = "style_components";
    const compact = v => String(v == null ? "" : v).toUpperCase().replace(/[^A-Z0-9]/g, "");
    const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const data = () => (window.state && window.state.data) || {};
    const rows = k => Array.isArray(data()[k]) ? data()[k] : [];

    function parseD(v) {
        if (v == null || v === "") return null;
        const t = String(v).trim();
        let m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
        m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);           // JJ/MM/AAAA (PSD Excel)
        if (m) return new Date(+m[3], +m[2] - 1, +m[1]);
        const d = new Date(t);
        if (isNaN(d)) return null;
        return new Date(d.getFullYear(), d.getMonth(), d.getDate());
    }
    const today0 = () => { const t = new Date(); t.setHours(0, 0, 0, 0); return t; };
    const dayN = d => Math.round((d - today0()) / 86400000);
    const fmt = d => d ? d.toLocaleDateString("fr-FR", { day: "2-digit", month: "short" }) : "";
    const isoDay = d => d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : "";
    const dispatchKey = () => Object.keys(data()).find(k => {
        const c = (window.SHEET_CONFIG || {})[k] || {};
        return Array.isArray(data()[k]) && (/dispatch/i.test(k) || /dispatch/i.test(c.label || "") || /dispatch/i.test(c.sheetName || ""));
    });
    const col = (rs, rx) => { const r = rs[0]; return r ? Object.keys(r).find(k => rx.test(k)) : null; };

    // ── 1. Composants venant d'Ordering ──────────────────────
    function ordStatus(o) {
        if (/cancel/i.test(o.Status || "")) return null;
        if (/deliver/i.test(o["Delivery Status"] || "")) return "In House";
        if (/confirm/i.test(o.Status || "") || String(o.PO || o["PO #"] || "").trim()) return "PO Sent";
        return "Pending";
    }
    // Une pièce = un numéro CTL (un set ORB14261T / ORB14261P = 2 pièces).
    // Ligne d'un autre menu reliée à la pièce : même numéro dans « Style » ;
    // la description ne sert que si l'un des deux n'a pas de numéro.
    function pieceMatch(row, ctl, cust) {
        const st = compact(row.Style || row["CTL Style Ref"] || row.CTLStyleRef), c = compact(ctl), n = compact(cust);
        // Ligne au numéro du set (…S) : vaut pour les deux pièces …T et …P (lecture seule)
        if (c && st) return st === c || (/S$/.test(st) && /[TP]$/.test(c) && st.slice(0, -1) === c.slice(0, -1));
        const d = compact(row.Description || row["Cust Style Ref"]);
        return !!n && (d === n || (!c && st === n));
    }
    window.orcPieceMatch = pieceMatch;
    function orderingRows(scRows) {
        const pieces = [];
        const seen = new Set();
        (scRows || []).forEach(r => {
            const cust = String(r["Cust Style Ref"] || "").trim(), ctl = String(r["CTL Style Ref"] || "").trim();
            const k = compact(ctl) || compact(cust);
            if (!k || seen.has(k)) return; seen.add(k);
            pieces.push({ cust, ctl });
        });
        if (!pieces.length) return [];
        const out = [];
        rows("ordering").forEach((o, i) => {
            const s = pieces.find(p => pieceMatch(o, p.ctl, p.cust));
            if (!s || !String(o.Trims || "").trim()) return;
            const status = ordStatus(o); if (!status) return;
            const po = String(o.PO || o["PO #"] || "").trim();
            out.push({
                "Cust Style Ref": s.cust || o.Description || "", "CTL Style Ref": s.ctl || o.Style || "",
                Composant: String(o.Trims).trim(), Status: status,
                "Date PO": isoDay(parseD(o["PO Date"])), "Due Date": isoDay(parseD(o["Ready Date"])),
                Details: [o.Supplier, po, o.Color, o.Comments].map(x => String(x || "").trim()).filter(Boolean).join(" · "),
                _virtual: true, _src: "ordering", _ordRow: o._rowIndex, _rowIndex: -(1000 + i)
            });
        });
        return out;
    }
    // Lignes réelles + lignes Ordering, chaque groupe de style gardé ensemble
    function withOrdering(scRows) {
        const real = (scRows || []).filter(r => !r._virtual);
        const virt = orderingRows(real);
        if (!virt.length) return real.slice();
        const key = r => compact(r["CTL Style Ref"]) || compact(r["Cust Style Ref"]);
        const res = real.slice();
        virt.forEach(v => {
            let at = -1;
            for (let i = res.length - 1; i >= 0; i--) if (key(res[i]) === key(v)) { at = i; break; }
            if (at < 0) res.push(v); else res.splice(at + 1, 0, v);
        });
        return res;
    }
    window.orcScOrderingRows = orderingRows;
    window.orcScWithOrdering = withOrdering;

    // ── 2. Résumé d'un style ─────────────────────────────────
    const matchStyle = (cust, ctl) => r => pieceMatch(r, ctl, cust);
    function summary(cust, ctl) {
        const out = {};
        // PSD (Details)
        const det = (compact(ctl) && rows("details").find(r => compact(r.CTLStyleRef || r["CTL Style Ref"]) === compact(ctl)))
            || rows("details").find(r => compact(cust) && compact(r["Cust Style Ref"]) === compact(cust) && (!compact(ctl) || !compact(r.CTLStyleRef)));
        const psdRaw = det ? String(det.PSD || "").trim() : "";
        const psd = parseD(psdRaw);
        if (psd) { const n = dayN(psd); out.psd = { cls: n < 0 ? "gr" : n <= 7 ? "rj" : n <= 14 ? "wa" : "gr", label: fmt(psd), sub: n < 0 ? `passée (${-n} j)` : n === 0 ? "Jour J" : "J-" + n, text: `${fmt(psd)} (${n < 0 ? "passée" : "J-" + n})` }; }
        else if (psdRaw) out.psd = { cls: /all\s*ok/i.test(psdRaw) ? "ok" : "gr", label: psdRaw.length > 18 ? psdRaw.slice(0, 17) + "…" : psdRaw, sub: "", text: psdRaw };
        // Sample : le plus récent
        const sm = rows("sample").filter(matchStyle(cust, ctl));
        if (sm.length) {
            const dOf = r => parseD(r["Sending Date"]) || parseD(r["Received Date"]) || parseD(r["Ready Date"]) || parseD(r["SRS Date"]);
            sm.sort((x, y) => (dOf(y) || 0) - (dOf(x) || 0));
            const r = sm[0], ap = String(r.Approval || "").trim();
            const sent = parseD(r["Sending Date"]);
            const st = /^approv/i.test(ap) ? ["ok", "✓ Approved"] : /^reject/i.test(ap) ? ["rj", "✕ Rejected"] : ap ? ["wa", ap] : sent ? ["po", "Envoyé"] : ["gr", "À envoyer"];
            out.sample = { cls: st[0], label: st[1], sub: [r.Type, sent ? fmt(sent) : ""].filter(Boolean).join(" · "), text: `${st[1].replace(/^[✓✕] /, "")}${r.Type ? " (" + r.Type + ")" : ""}${sent ? " " + fmt(sent) : ""}` };
        }
        // Pre Shipment : la ligne la moins avancée
        const ps = rows("preship").filter(matchStyle(cust, ctl));
        if (ps.length) {
            const stage = r => { const a = String(r.Approval || "").toLowerCase(); return a.startsWith("reject") ? 9 : a.startsWith("approv") ? 3 : String(r["PSS Sending"] || "").trim() ? 2 : String(r["PSS Received"] || "").trim() ? 1 : 0; };
            const worst = ps.reduce((m, r) => { const s = stage(r); return s === 9 || (m !== 9 && s < m) ? s : m; }, 3);
            const L = { 0: ["gr", "À recevoir"], 1: ["po", "Reçu · à envoyer"], 2: ["wa", "Envoyé · attente"], 3: ["ok", "✓ Approuvé"], 9: ["rj", "✕ Rejeté"] }[worst];
            const sd = ps.map(r => parseD(r["PSS Sending"])).filter(Boolean).sort((a, b) => b - a)[0];
            out.pss = { cls: L[0], label: L[1], sub: sd ? fmt(sd) : "", text: L[1].replace(/^[✓✕] /, "") + (sd ? " " + fmt(sd) : "") };
        }
        // Dispatch : le dernier envoi du style
        const dk = dispatchKey();
        const dr = dk ? rows(dk) : [];
        if (dr.length) {
            const cRef = col(dr, /^\s*ref\s*co\s*$/i), cDate = col(dr, /^\s*date\s*$/i), cItem = col(dr, /^\s*item\s*$/i), cAwb = col(dr, /tracking|awb/i);
            const cCtl = dr.some(r => "CTL" in r) ? "CTL" : null;
            const a = compact(cust), c = compact(ctl);
            // Colonne CTL remplie → la pièce doit y être ; sinon comparaison par le nom (REF CO)
            const hits = dr.filter(r => {
                const list = cCtl ? String(r[cCtl] || "").split(/[,;\s]+/).map(compact).filter(Boolean) : [];
                if (c && list.length) return list.includes(c) || list.includes(c.replace(/[TP]$/, "S"));
                return a && cRef && compact(r[cRef]).startsWith(a);
            });
            if (hits.length) {
                hits.sort((x, y) => (parseD(y[cDate]) || 0) - (parseD(x[cDate]) || 0));
                const r = hits[0], d = parseD(r[cDate]);
                const awb = String(cAwb ? r[cAwb] || "" : "").replace(/^(AWB|DHL|TNT)\s*[\/:]?\s*/i, "");
                out.dispatch = { cls: "po", label: d ? fmt(d) : "—", sub: [r[cItem], awb].filter(Boolean).join(" · "), text: `${d ? fmt(d) : ""} ${r[cItem] || ""}${awb ? " · AWB " + awb : ""}`.trim() };
            }
        }
        return out;
    }
    window.orcScSummary = summary;

    // La liste Style Components n'affiche que les composants saisis à la main.
    // Les infos des autres menus vont seulement dans le rapport (PDF et mail).
})();
