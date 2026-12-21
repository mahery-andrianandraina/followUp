/* ═══ ORCHESTRA — Style Components : suivi des statuts ═══
   1. Statut automatique depuis Ordering
      Un composant relié à une commande Ordering (même pièce + même fournisseur ou mots du trim en commun)
      passe à « PO Sent » quand la commande a un PO, puis « In House » quand elle est livrée.
      On ne fait que monter (jamais redescendre) ; la Date PO vide est remplie avec la PO Date.
   2. Due Date automatique depuis le PSD
      Composant sans Due Date : Sewing trims → date « Sewing » du PSD, Packing trims → date « Packing ».
      Le tissu / pocketing n'a pas de date (géré par l'équipe tissu).
   3. Barre d'avancement par style (au-dessus du tableau) — clic = composants manquants du style
   4. Puces de filtre : Sans statut · Pending · Waiting Approval · PO Sent · In House · En retard
   8. window.orcScGap(detailsRow) → composants pas encore In House (utilisé par PSD Commitment)
   Écritures silencieuses dans la feuille (UPDATE), 40 lignes au maximum par passage. */
(function () {
    "use strict";
    if (window.__orcScTrackHooked) return;
    window.__orcScTrackHooked = true;

    const KEY = "style_components";
    const SHEET = "Style Components";
    const FONT = `"Google Sans","Google Sans Text",Roboto,"Segoe UI",Arial,sans-serif`;
    const C = v => String(v == null ? "" : v).toUpperCase().replace(/[^A-Z0-9]/g, "");
    const E = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const rowsOf = k => ((window.state && window.state.data && window.state.data[k]) || []);
    const pad = n => String(n).padStart(2, "0");

    function parseD(v) {
        if (v == null || v === "") return null;
        const t = String(v).trim();
        let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
        m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); if (m) return new Date(+m[3], +m[2] - 1, +m[1]);
        if (!/\d/.test(t)) return null;
        const d = new Date(t); if (isNaN(d)) return null;
        return new Date(d.getFullYear(), d.getMonth(), d.getDate());
    }
    const today0 = () => { const t = new Date(); t.setHours(0, 0, 0, 0); return t; };
    const dayN = d => Math.round((d - today0()) / 86400000);
    const iso = d => d ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : "";

    // ── Statuts ──
    const ST = [
        { k: "none", label: "Sans statut", color: "#9AA0A6" },
        { k: "pending", label: "Pending", color: "#F9AB00" },
        { k: "wait", label: "Waiting Approval", color: "#E8710A" },
        { k: "po", label: "PO Sent", color: "#1A73E8" },
        { k: "in", label: "In House", color: "#188038" },
        { k: "late", label: "En retard", color: "#D93025" }
    ];
    function stKey(s) {
        const v = String(s || "").trim().toLowerCase();
        if (!v) return "none";
        if (/in\s*house|deliver|reçu|recu/.test(v)) return "in";
        if (/po\s*sent|confirm|ordered|command/.test(v)) return "po";
        if (/wait|approv/.test(v)) return "wait";
        return "pending";
    }
    const RANK = { none: 0, pending: 1, wait: 1, po: 2, in: 3 };
    const isLate = r => { if (stKey(r.Status) === "in") return false; const d = parseD(r["Due Date"]); return !!d && dayN(d) < 0; };

    // ── Catégorie d'un composant ──
    const RX_FAB = /^(FABRIC|POCKETING|TISSU)\b|\bFABRIC\b/i;
    const RX_PACK = /PACKING|HANG\s*TAG|\bTAG\b|CARTON|POLYBAG|STICKER|HANGER|TISSUE|PRICE\s*TICKET|\bBOX\b|\bCORD\b|BLISTER|HEADER\s*CARD/i;
    function catOf(r) {
        const t = String(r.Composant || "");
        if (RX_FAB.test(t)) return "fab";
        if (RX_PACK.test(t)) return "pack";
        return "sew";
    }

    // ── Même pièce (CTL ; un set …S vaut pour …T et …P) ──
    function samePiece(aCtl, aCust, bCtl, bCust) {
        const a = C(aCtl), b = C(bCtl);
        if (a && b) {
            if (a === b) return true;
            const base = x => x.slice(0, -1);
            return (/S$/.test(a) && /[TP]$/.test(b) && base(a) === base(b)) || (/S$/.test(b) && /[TP]$/.test(a) && base(a) === base(b));
        }
        const x = C(aCust), y = C(bCust);
        return !!x && x === y;
    }

    // ── Détails (PSD) du style d'un composant ──
    function detOf(r) {
        const ctl = r["CTL Style Ref"], cust = r["Cust Style Ref"];
        const list = rowsOf("details");
        return list.find(d => C(d.CTLStyleRef || d["CTL Style Ref"]) && C(d.CTLStyleRef || d["CTL Style Ref"]) === C(ctl))
            || list.find(d => samePiece(d.CTLStyleRef || d["CTL Style Ref"], d["Cust Style Ref"], ctl, cust)) || null;
    }

    // ── 1. Commandes Ordering reliées à un composant ──
    const STOP = new Set(["THE", "AND", "WITH", "FOR", "ONLY", "PCS", "NONE", "ALL", "COLOR", "SIZE", "CONSO", "DEPEND", "TYPE", "STD"]);
    const words = t => new Set(String(t || "").toUpperCase().split(/[^A-Z0-9]+/).filter(w => w.length >= 3 && !STOP.has(w)).map(w => w.replace(/S$/, "")));
    function ordFor(r) {
        if (catOf(r) === "fab") return [];
        const cw = words(r.Composant + " " + (r.Details || ""));
        const det = C(r.Details) + C(r.Composant);
        return rowsOf("ordering").filter(o => {
            if (/cancel/i.test(o.Status || "") || !String(o.Trims || "").trim()) return false;
            if (!samePiece(o.Style || o["CTL Style Ref"], o.Description, r["CTL Style Ref"], r["Cust Style Ref"])) return false;
            const sup = C(o.Supplier);
            const supOk = sup.length >= 3 && det.includes(sup);
            let common = 0; words(o.Trims).forEach(w => { if (cw.has(w)) common++; });
            return (supOk && common >= 1) || common >= 2;
        });
    }
    function ordStatus(o) {
        if (/deliver/i.test(o["Delivery Status"] || "")) return "in";
        if (String(o.PO || o["PO #"] || "").trim() || /confirm/i.test(o.Status || "")) return "po";
        return "pending";
    }
    const LABEL = { in: "In House", po: "PO Sent", pending: "Pending" };

    // Changements à écrire pour une ligne (statut qui monte, Date PO / Due Date vides)
    function plan(r) {
        const ch = {};
        const os = ordFor(r);
        if (os.length) {
            // La commande la moins avancée décide (toutes les couleurs doivent être livrées)
            const s = os.map(ordStatus).sort((a, b) => RANK[a] - RANK[b])[0];
            if (RANK[s] > RANK[stKey(r.Status)]) ch.Status = LABEL[s];
            if (!String(r["Date PO"] || "").trim()) {
                const d = os.map(o => parseD(o["PO Date"])).filter(Boolean).sort((a, b) => a - b)[0];
                if (d) ch["Date PO"] = iso(d);
            }
        }
        if (!String(r["Due Date"] || "").trim()) {
            const cat = catOf(r);
            const det = cat === "fab" ? null : detOf(r);
            const d = det && parseD(det[cat === "pack" ? "Packing_Trims" : "Sewing_Trims"]);
            if (d) ch["Due Date"] = iso(d);
        }
        return ch;
    }

    let busy = false, lastSig = "";
    const tried = new Set();
    async function sync() {
        if (busy) return;
        const send = window.sendRequest || (typeof sendRequest === "function" ? sendRequest : null);
        const list = rowsOf(KEY).filter(r => !r._virtual && r._rowIndex > 0);
        if (!send || !list.length) return;
        const sig = [list.length, rowsOf("ordering").length, rowsOf("details").length,
            list.reduce((s, r) => s + String(r.Status || "").length + String(r["Due Date"] || "").length, 0)].join("|");
        if (sig === lastSig) return;
        lastSig = sig;
        const todo = [];
        list.forEach(r => {
            const ch = plan(r);
            const id = r._rowIndex + "|" + JSON.stringify(ch);
            if (Object.keys(ch).length && !tried.has(id)) { tried.add(id); todo.push({ r, ch }); }
        });
        if (!todo.length) return;
        busy = true;
        let nS = 0, nD = 0;
        try {
            for (const t of todo.slice(0, 40)) {
                try {
                    await send("UPDATE", { data: t.ch, rowIndex: t.r._rowIndex }, SHEET);
                    Object.assign(t.r, t.ch);
                    if (t.ch.Status) nS++; if (t.ch["Due Date"]) nD++;
                } catch (e) { if (/autoris|rôle|role|lecture|maintenance/i.test(String(e && e.message))) break; }
            }
        } finally { busy = false; }
        if (nS || nD) {
            const parts = [nS ? `${nS} statut${nS > 1 ? "s" : ""} (Ordering)` : "", nD ? `${nD} Due Date${nD > 1 ? "s" : ""} (PSD)` : ""].filter(Boolean);
            window.showToast && window.showToast("Style Components : " + parts.join(" · ") + " mis à jour", "success");
            if (active() && typeof window.renderTable === "function") { try { (window.applyFilters || window.renderTable)(); } catch (_) { } }
        }
    }
    window.orcScSync = () => { lastSig = ""; return sync(); };

    // ── 8. Composants pas encore In House d'un style (PSD Commitment) ──
    window.orcScGap = function (det) {
        const ctl = det.CTLStyleRef || det["CTL Style Ref"], cust = det["Cust Style Ref"];
        const out = { sew: 0, pack: 0, total: 0 };
        rowsOf(KEY).forEach(r => {
            if (r._virtual || !samePiece(r["CTL Style Ref"], r["Cust Style Ref"], ctl, cust)) return;
            const cat = catOf(r); if (cat === "fab") return;
            out.total++;
            if (stKey(r.Status) !== "in") out[cat]++;
        });
        return out.total ? out : null;
    };

    // ── 3 & 4. Barre de suivi au-dessus du tableau ──
    const F = { st: "", style: "" };
    const active = () => { const s = window.state; return !!(s && s.activeView === "sheet" && s.activeSheet === KEY); };
    const styleKey = r => C(r["CTL Style Ref"]) || C(r["Cust Style Ref"]);
    function match(r, skip) {
        if (skip !== "st" && F.st) {
            if (F.st === "late") { if (!isLate(r)) return false; }
            else if (stKey(r.Status) !== F.st) return false;
        }
        if (skip !== "style" && F.style) {
            if (styleKey(r) !== F.style) return false;
            if (stKey(r.Status) === "in") return false;          // clic sur un style = ce qui manque
        }
        return true;
    }

    function css() {
        if (document.getElementById("sct-css")) return;
        const st = document.createElement("style");
        st.id = "sct-css";
        st.textContent = `
        #sct-bar { display: flex; flex-direction: column; gap: 10px; padding: 10px 20px 12px; border-bottom: 1px solid #E3E3E3; font-family: ${FONT}; }
        #sct-bar .row1 { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
        #sct-bar .lbl { font-size: 12px; color: #5F6368; font-weight: 500; margin-right: 2px; }
        .sct-chip { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 12px; border-radius: 8px; border: 1px solid #747775; background: #fff;
            color: #444746; font: 500 13px ${FONT}; cursor: pointer; transition: background .15s; }
        .sct-chip:hover { background: rgba(68,71,70,.06); }
        .sct-chip .dot { width: 8px; height: 8px; border-radius: 50%; }
        .sct-chip em { font-style: normal; font-size: 11.5px; background: #E9EEF6; border-radius: 8px; padding: 0 6px; min-width: 18px; text-align: center; }
        .sct-chip.on { background: #C2E7FF; border-color: transparent; color: #001D35; }
        .sct-chip.on em { background: rgba(255,255,255,.65); }
        .sct-chip.zero { opacity: .55; }
        .sct-clear { border: none; background: none; color: #0B57D0; font: 500 13px ${FONT}; cursor: pointer; padding: 0 8px; height: 32px; border-radius: 16px; }
        .sct-clear:hover { background: rgba(11,87,208,.08); }
        #sct-bar .row2 { display: flex; gap: 10px; overflow: hidden; }
        .sct-more { flex: none; width: 118px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; border: 1px dashed #747775;
            border-radius: 14px; background: transparent; cursor: pointer; font-family: ${FONT}; color: #0B57D0; transition: background .15s; }
        .sct-more:hover { background: rgba(11,87,208,.06); }
        .sct-more b { font-size: 13px; font-weight: 500; } .sct-more span { font-size: 11.5px; color: #5F6368; }
        .sct-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 10px; max-height: 56vh; overflow: auto; padding: 2px; }
        .sct-grid .sct-sty { width: auto; }
        .sct-find { width: 100%; height: 36px; margin: 0 0 12px; border: 1px solid #C4C7C5; border-radius: 18px; padding: 0 14px; font: 400 13px ${FONT}; }
        .sct-find:focus { outline: none; border: 2px solid #0B57D0; padding: 0 13px; }
        .sct-none { grid-column: 1 / -1; padding: 24px; text-align: center; color: #5F6368; font-size: 13px; }
        .sct-sty { flex: none; width: 210px; text-align: left; border: 1px solid #E3E3E3; border-radius: 14px; background: #fff; padding: 9px 12px 10px; cursor: pointer;
            font-family: ${FONT}; transition: box-shadow .2s, border-color .2s; }
        .sct-sty:hover { box-shadow: 0 1px 3px rgba(60,64,67,.3), 0 4px 8px 3px rgba(60,64,67,.12); }
        .sct-sty.on { border: 2px solid #0B57D0; padding: 8px 11px 9px; }
        .sct-sty .nm { display: flex; justify-content: space-between; gap: 6px; font-size: 13px; font-weight: 500; color: #1F1F1F; }
        .sct-sty .nm span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .sct-sty .nm b { font-weight: 500; color: #188038; flex: none; }
        .sct-sty .ctl { font-size: 11px; color: #5F6368; margin-top: 1px; }
        .sct-sty .bar { display: flex; height: 8px; border-radius: 4px; overflow: hidden; background: #F1F3F4; margin: 7px 0 5px; gap: 2px; }
        .sct-sty .bar i { display: block; height: 100%; }
        .sct-sty .tx { font-size: 11.5px; color: #444746; }
        .sct-sty .tx .lt { color: #D93025; font-weight: 500; }
        .sct-sty.full .nm b { color: #188038; }`;
        document.head.appendChild(st);
    }

    function bar() {
        let b = document.getElementById("sct-bar");
        if (!active()) { if (b) b.style.display = "none"; return; }
        const wrap = document.querySelector(".table-wrap");
        if (!wrap) return;
        css();
        if (!b) {
            b = document.createElement("div");
            b.id = "sct-bar";
            b.addEventListener("click", e => {
                const c = e.target.closest(".sct-chip");
                if (c) { F.st = F.st === c.dataset.k ? "" : c.dataset.k; apply(); return; }
                const s = e.target.closest(".sct-sty");
                if (s) { F.style = F.style === s.dataset.k ? "" : s.dataset.k; apply(); return; }
                if (e.target.closest(".sct-more")) { openAll(); return; }
                if (e.target.closest(".sct-clear")) { F.st = ""; F.style = ""; apply(); }
            });
        }
        if (b.parentNode !== wrap.parentNode || b.nextSibling !== wrap) wrap.parentNode.insertBefore(b, wrap);
        b.style.display = "flex";

        const all = rowsOf(KEY).filter(r => !r._virtual);
        // Puces (comptées avec le filtre de style)
        const base = all.filter(r => match(r, "st"));
        const cnt = { late: base.filter(isLate).length };
        base.forEach(r => { const k = stKey(r.Status); cnt[k] = (cnt[k] || 0) + 1; });
        const chips = ST.map(s => `<button type="button" class="sct-chip${F.st === s.k ? " on" : ""}${cnt[s.k] ? "" : " zero"}" data-k="${s.k}">
            <span class="dot" style="background:${s.color}"></span>${s.label}<em>${cnt[s.k] || 0}</em></button>`).join("");

        // Un style = une carte avec sa barre d'avancement
        const groups = new Map();
        all.forEach(r => {
            const k = styleKey(r); if (!k) return;
            if (!groups.has(k)) groups.set(k, { k, cust: r["Cust Style Ref"] || "", ctl: r["CTL Style Ref"] || "", n: { none: 0, pending: 0, wait: 0, po: 0, in: 0 }, late: 0, total: 0 });
            const g = groups.get(k);
            g.n[stKey(r.Status)]++; g.total++; if (isLate(r)) g.late++;
        });
        const list = [...groups.values()].sort((a, b) => (b.late - a.late) || ((a.n.in / a.total) - (b.n.in / b.total)) || String(a.cust).localeCompare(b.cust));
        const seg = (n, t, color) => n ? `<i style="width:${n / t * 100}%;background:${color}" title=""></i>` : "";
        const card = g => {
            const pct = Math.round(g.n.in / g.total * 100);
            const parts = [g.n.po ? `${g.n.po} PO Sent` : "", (g.n.pending + g.n.wait) ? `${g.n.pending + g.n.wait} en attente` : "", g.n.none ? `${g.n.none} sans statut` : ""].filter(Boolean);
            return `<button type="button" class="sct-sty${F.style === g.k ? " on" : ""}${pct === 100 ? " full" : ""}" data-k="${E(g.k)}" title="Voir les composants manquants">
                <div class="nm"><span>${E(g.cust || g.ctl)}</span><b>${pct} %</b></div>
                <div class="ctl">${E(g.ctl)}</div>
                <div class="bar">${seg(g.n.in, g.total, "#188038")}${seg(g.n.po, g.total, "#1A73E8")}${seg(g.n.wait, g.total, "#E8710A")}${seg(g.n.pending, g.total, "#F9AB00")}${seg(g.n.none, g.total, "#DADCE0")}</div>
                <div class="tx">${g.n.in} / ${g.total} In House${parts.length ? " · " + parts.join(" · ") : ""}${g.late ? ` · <span class="lt">${g.late} en retard</span>` : ""}</div>
            </button>`;
        };
        _all = list; _card = card;
        // Une seule ligne : les plus urgents (en retard, puis les moins avancés) + « Voir tout »
        const room = Math.max(2, Math.floor(((b.clientWidth || wrap.clientWidth || 900) - 40 - 130) / 220));
        let top = list.slice(0, list.length > room + 1 ? room : room + 1);
        if (F.style && !top.some(g => g.k === F.style)) {
            const sel = list.find(g => g.k === F.style);
            if (sel) top = [sel].concat(top.slice(0, top.length - 1));
        }
        const more = list.length - top.length;
        const cards = top.map(card).join("") + (more > 0
            ? `<button type="button" class="sct-more" title="Voir tous les styles"><b>Voir tout</b><span>${list.length} styles</span></button>` : "");

        b.innerHTML = `<div class="row1"><span class="lbl">Statut</span>${chips}${F.st || F.style ? `<button type="button" class="sct-clear">Effacer les filtres</button>` : ""}</div>
            ${cards ? `<div class="row2">${cards}</div>` : ""}`;
    }

    // « Voir tout » : tous les styles en grille, avec recherche
    let _all = [], _card = null;
    function openAll() {
        if (!_card || typeof window.orcDialog !== "function") return;
        const late = _all.filter(g => g.late).length;
        const ctx = window.orcDialog({
            id: "sct-all", icon: "report", width: 920,
            title: "Avancement des styles",
            subtitle: `${_all.length} styles${late ? ` · ${late} avec des retards` : ""} · cliquez un style pour voir ses composants manquants`,
            body: `<input class="sct-find" type="search" placeholder="Rechercher un style ou un CTL…" autocomplete="off"><div class="sct-grid"></div>`,
            actions: [{ label: "Fermer", kind: "text", onClick: c => c.close() }]
        });
        const root = (ctx && ctx.root) || document.getElementById("sct-all");
        if (!root) return;
        const grid = root.querySelector(".sct-grid"), find = root.querySelector(".sct-find");
        const draw = () => {
            const q = C(find.value);
            const l = _all.filter(g => !q || C(g.cust).includes(q) || C(g.ctl).includes(q));
            grid.innerHTML = l.length ? l.map(_card).join("") : `<div class="sct-none">Aucun style trouvé.</div>`;
        };
        find.addEventListener("input", draw);
        grid.addEventListener("click", e => {
            const s = e.target.closest(".sct-sty"); if (!s) return;
            F.style = F.style === s.dataset.k ? "" : s.dataset.k;
            if (ctx && ctx.close) ctx.close(); else root.remove();
            apply();
        });
        draw();
        setTimeout(() => find.focus(), 350);
    }

    function apply() {
        if (typeof window.applyFilters === "function") window.applyFilters();
        else if (typeof window.renderTable === "function") window.renderTable();
    }
    function hook() {
        if (typeof window.renderTable !== "function" || window.renderTable._sctFilt) return;
        const orig = window.renderTable;
        const w = function () {
            try {
                if (active() && (F.st || F.style) && Array.isArray(window.state.filteredData))
                    window.state.filteredData = window.state.filteredData.filter(r => match(r));
            } catch (e) { console.warn("[SC suivi]", e); }
            const res = orig.apply(this, arguments);
            try { bar(); } catch (_) { }
            return res;
        };
        Object.keys(orig).forEach(k => { w[k] = orig[k]; });
        w._sctFilt = true;
        window.renderTable = w;
    }

    function init() {
        hook();
        setInterval(() => {
            hook();
            try { if (!active()) bar(); } catch (_) { }
            if (window.state && window.state._loadedOnce) sync();
        }, 3000);
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
