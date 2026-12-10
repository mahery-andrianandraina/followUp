// ══════════════════════════════════════════════════════════════
//  ORCHESTRA — Recherche globale (style Google)
//
//  Bouton loupe dans l'en-tête, ou Ctrl + K, ou la touche « / ».
//  On tape un style, un PO, un AWB, une couleur, un fournisseur…
//  → résultats de TOUS les menus d'un coup, groupés par menu.
//  Entrée / clic : ouvre le menu, filtre et surligne la ligne.
//  Bouton crayon : ouvre directement la fiche « Modifier ».
//  Sans texte : raccourcis (historique PSD, rapport d'alertes…).
// ══════════════════════════════════════════════════════════════
(function () {
    "use strict";

    const TITLE_KEYS = ["Cust Style Ref", "Style", "CTLStyleRef", "CTL Style Ref", "Item", "Article", "Description"];
    const META_KEYS = ["Description", "CTLStyleRef", "Color", "Colour", "PO", "PO No", "PO Number", "N° PO", "AWB", "Supplier", "Fournisseur",
                       "Client", "PSD", "Possible etd", "Ex-Fty", "Ready Date", "Type", "Status", "Approval", "Destination"];
    const MAX_PER_SHEET = 6;
    const esc = v => String(v ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const norm = s => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

    function css() {
        if (document.getElementById("gs-css")) return;
        const st = document.createElement("style");
        st.id = "gs-css";
        st.textContent = `
        @property --gs-a{syntax:"<angle>";inherits:false;initial-value:0deg;}
        @keyframes gsBorder{to{--gs-a:360deg}}
        @keyframes gsIn{from{opacity:0;transform:translateY(-12px) scale(.98)}to{opacity:1;transform:none}}
        .gs-ov{position:fixed;inset:0;z-index:12700;display:flex;justify-content:center;align-items:flex-start;padding:9vh 16px 16px;
            background:rgba(32,33,36,0);transition:background .25s;font-family:'Google Sans',Roboto,Arial,sans-serif;}
        .gs-ov.show{background:rgba(32,33,36,.42);}
        .gs-box{width:min(720px,100%);max-height:78vh;display:flex;flex-direction:column;border-radius:28px;overflow:hidden;border:2px solid transparent;
            background:radial-gradient(120% 50% at 0% 0%,rgba(66,133,244,.12),transparent 60%) padding-box,radial-gradient(90% 50% at 100% 100%,rgba(251,188,5,.10),transparent 60%) padding-box,
              radial-gradient(90% 40% at 100% 0%,rgba(234,67,53,.06),transparent 60%) padding-box,radial-gradient(100% 50% at 0% 100%,rgba(52,168,83,.08),transparent 60%) padding-box,
              linear-gradient(#fff,#fff) padding-box,conic-gradient(from var(--gs-a),#4285F4,#EA4335,#FBBC05,#34A853,#4285F4) border-box;
            box-shadow:0 12px 40px rgba(66,133,244,.25),0 4px 14px rgba(0,0,0,.18);animation:gsIn .28s cubic-bezier(.2,1.2,.4,1),gsBorder 4s linear infinite;}
        .gs-top{display:flex;align-items:center;gap:12px;padding:10px 12px 10px 22px;border-bottom:1px solid rgba(0,0,0,.06);}
        .gs-top svg.lo{width:22px;height:22px;flex-shrink:0;}
        .gs-in{flex:1;border:none;outline:none;background:none;font:400 18px/28px 'Google Sans',Roboto,Arial,sans-serif;color:#1f1f1f;padding:8px 0;min-width:0;}
        .gs-in::placeholder{color:#80868b;}
        .gs-in::-webkit-search-cancel-button{display:none;}
        .gs-kbd{font:500 11px Roboto,Arial,sans-serif;color:#5f6368;border:1px solid #dadce0;border-radius:6px;padding:2px 6px;white-space:nowrap;}
        .gs-x{width:40px;height:40px;border:none;background:none;border-radius:50%;cursor:pointer;color:#444746;display:flex;align-items:center;justify-content:center;}
        .gs-x:hover{background:rgba(68,71,70,.08);} .gs-x svg{width:20px;height:20px;fill:currentColor;}
        .gs-res{overflow:auto;padding:6px 10px 12px;}
        .gs-grp{display:flex;align-items:center;gap:8px;font:500 12px/16px 'Google Sans',Roboto,Arial,sans-serif;color:#444746;padding:12px 12px 6px;}
        .gs-grp .n{color:#80868b;font-weight:400;}
        .gs-grp .more{margin-left:auto;border:none;background:none;color:#0b57d0;font:500 12px 'Google Sans',Roboto,Arial,sans-serif;cursor:pointer;padding:2px 8px;border-radius:10px;}
        .gs-grp .more:hover{background:rgba(11,87,208,.08);}
        .gs-it{display:flex;align-items:center;gap:12px;padding:9px 12px;border-radius:14px;cursor:pointer;}
        .gs-it.on,.gs-it:hover{background:rgba(11,87,208,.07);}
        .gs-ic{width:36px;height:36px;border-radius:50%;display:flex;align-items:center;justify-content:center;flex-shrink:0;background:#fff;box-shadow:0 1px 2px rgba(60,64,67,.2);}
        .gs-ic svg{width:18px;height:18px;}
        .gs-tx{flex:1;min-width:0;}
        .gs-t1{font-size:14.5px;color:#1f1f1f;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
        .gs-t2{font-size:12.5px;color:#5f6368;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:1px;}
        .gs-it mark{background:#fde293;color:inherit;border-radius:3px;padding:0 1px;}
        .gs-ed{width:34px;height:34px;border-radius:50%;border:none;background:none;cursor:pointer;color:#444746;display:flex;align-items:center;justify-content:center;flex-shrink:0;opacity:0;}
        .gs-it:hover .gs-ed,.gs-it.on .gs-ed{opacity:1;} .gs-ed:hover{background:rgba(68,71,70,.1);} .gs-ed svg{width:18px;height:18px;fill:currentColor;}
        .gs-empty{text-align:center;color:#5f6368;padding:34px 16px;font-size:14px;}
        .gs-foot{display:flex;gap:16px;justify-content:flex-end;padding:8px 18px;border-top:1px solid rgba(0,0,0,.06);font-size:11.5px;color:#5f6368;}
        tr.gs-hit > td{animation:gsHit 2.4s ease-out;}
        @keyframes gsHit{0%,30%{background:#fde293}100%{background:transparent}}
        @media (max-width:600px){.gs-ov{padding-top:12px}.gs-kbd{display:none}}`;
        document.head.appendChild(st);
    }

    const SVG = {
        search: "M15.5 14h-.79l-.28-.27C15.41 12.59 16 11.11 16 9.5 16 5.91 13.09 3 9.5 3S3 5.91 3 9.5 5.91 16 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z",
        close: "M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z",
        edit: "M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 000-1.41l-2.34-2.34a1 1 0 00-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z",
        row: "M3 5v14h18V5H3zm16 4h-6V7h6v2zm-8 0H5V7h6v2zm-6 2h6v2H5v-2zm0 4h6v2H5v-2zm8 2v-2h6v2h-6zm6-4h-6v-2h6v2z",
        hist: "M13 3a9 9 0 00-9 9H1l3.89 3.89.07.14L9 12H6c0-3.87 3.13-7 7-7s7 3.13 7 7-3.13 7-7 7c-1.93 0-3.68-.79-4.94-2.06l-1.42 1.42A8.954 8.954 0 0013 21a9 9 0 000-18zm-1 5v5l4.28 2.54.72-1.21-3.5-2.08V8H12z",
        mail: "M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z",
        help: "M12 1a9 9 0 00-9 9v7c0 1.66 1.34 3 3 3h3v-8H5v-2a7 7 0 0114 0v2h-4v8h4v1h-7v2h6c1.66 0 3-1.34 3-3V10a9 9 0 00-9-9z"
    };
    const COLORS = ["#4285F4", "#EA4335", "#FBBC05", "#34A853", "#9334e6", "#007b83", "#e37400", "#c5221f"];
    const svgI = (d, c) => `<svg viewBox="0 0 24 24"><path d="${d}" fill="${c || "currentColor"}"/></svg>`;

    // ── Recherche ──────────────────────────────────────────────
    function sheets() {
        const cfg = window.SHEET_CONFIG || {};
        const data = (window.state && window.state.data) || {};
        return Object.keys(cfg).filter(k => Array.isArray(data[k]) && data[k].length)
            .map((k, i) => ({ key: k, label: cfg[k].label || k, rows: data[k], color: COLORS[i % COLORS.length] }));
    }
    function rowText(r) {
        if (r._gsText && r._gsTextAt === r._rowIndex + ":" + Object.keys(r).length) return r._gsText;
        const t = norm(Object.entries(r).filter(([k]) => !k.startsWith("_")).map(([, v]) => v).join("  "));
        Object.defineProperty(r, "_gsText", { value: t, writable: true, configurable: true, enumerable: false });
        Object.defineProperty(r, "_gsTextAt", { value: r._rowIndex + ":" + Object.keys(r).length, writable: true, configurable: true, enumerable: false });
        return t;
    }
    function titleOf(r) { for (const k of TITLE_KEYS) if (r[k] != null && String(r[k]).trim()) return String(r[k]).trim(); return "Ligne " + (r._rowIndex || ""); }
    function fmtVal(k, v) {
        if (/psd|date|etd|ex-fty/i.test(k)) {
            const s = String(v); const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
            if (m) return new Date(s.length > 10 ? s : s + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
        }
        return String(v);
    }
    function hl(text, words) {
        let h = esc(text);
        words.forEach(w => {
            if (!w) return;
            const src = norm(text); const idx = src.indexOf(w);
            if (idx < 0) return;
            // surligner la 1re occurrence (sans accents) sur le texte d'origine
            const raw = String(text); const part = raw.substr(idx, w.length);
            h = h.replace(esc(part), `<mark>${esc(part)}</mark>`);
        });
        return h;
    }
    function search(q) {
        const words = norm(q).split(/\s+/).filter(Boolean);
        if (!words.length) return [];
        return sheets().map(s => {
            const hits = s.rows.filter(r => { const t = rowText(r); return words.every(w => t.includes(w)); });
            return { ...s, hits, words };
        }).filter(g => g.hits.length);
    }
    function metaOf(r, words) {
        const parts = [];
        // le champ qui correspond (s'il n'est pas déjà dans le titre)
        const title = norm(titleOf(r));
        for (const [k, v] of Object.entries(r)) {
            if (k.startsWith("_") || v == null || v === "") continue;
            const nv = norm(v);
            if (words.some(w => nv.includes(w) && !title.includes(w))) { parts.push(`${k} : ${fmtVal(k, v)}`); break; }
        }
        for (const k of META_KEYS) {
            if (parts.length >= 4) break;
            const v = r[k]; if (v == null || String(v).trim() === "" || String(titleOf(r)) === String(v)) continue;
            if (parts.some(p => p.startsWith(k + " :"))) continue;
            parts.push(`${k} : ${fmtVal(k, v)}`);
        }
        return parts;
    }

    // ── Aller à la ligne ───────────────────────────────────────
    function goTo(sheetKey, row, q, edit) {
        close();
        const nav = document.querySelector(`.nav-item[data-sheet="${sheetKey}"]`);
        if (nav) nav.click();
        setTimeout(() => {
            const st = window.state;
            const term = String(titleOf(row));
            const si = document.getElementById("search-input");
            if (si && st) {
                si.value = term;
                si.dispatchEvent(new Event("input", { bubbles: true }));   // l'app filtre le tableau
            }
            if (edit && typeof window.openEditModal === "function") { window.openEditModal(row._rowIndex); return; }
            setTimeout(() => {
                const tr = document.querySelector(`#table-body tr[data-row-index="${row._rowIndex}"]`) ||
                           document.querySelector(`#table-body td[data-row-index="${row._rowIndex}"]`)?.closest("tr");
                if (tr) { tr.scrollIntoView({ behavior: "smooth", block: "center" }); tr.classList.remove("gs-hit"); void tr.offsetWidth; tr.classList.add("gs-hit"); }
            }, 250);
        }, 250);
    }

    // ── Raccourcis (sans texte) ────────────────────────────────
    function quickActions() {
        const a = [];
        if (typeof window.orcPsdHistoryAll === "function") a.push({ t: "Historique des PSD", s: "Styles les plus repoussés et derniers imports", i: SVG.hist, c: "#d93025", run: () => window.orcPsdHistoryAll() });
        if (typeof window._maOpenMailModal === "function") a.push({ t: "Rapport d'alertes par e-mail", s: "Envoyer le point du jour", i: SVG.mail, c: "#1a73e8", run: () => window._maOpenMailModal() });
        if (typeof window.orcSupportNew === "function") a.push({ t: "Contacter l'assistance", s: "Une question, un problème", i: SVG.help, c: "#188038", run: () => window.orcSupportNew() });
        return a;
    }

    // ── Fenêtre ────────────────────────────────────────────────
    let ov = null, sel = 0, flat = [], expanded = {};
    function close() {
        if (!ov) return;
        const o = ov; ov = null;
        o.classList.remove("show");
        setTimeout(() => o.remove(), 200);
        document.removeEventListener("keydown", onKey, true);
    }
    function render() {
        const inp = ov.querySelector(".gs-in"), res = ov.querySelector(".gs-res");
        const q = inp.value.trim();
        flat = [];
        if (!q) {
            const qa = quickActions();
            res.innerHTML = `<div class="gs-grp">Raccourcis</div>` + qa.map((x, i) => {
                flat.push({ run: x.run });
                return `<div class="gs-it" data-i="${i}"><span class="gs-ic">${svgI(x.i, x.c)}</span><span class="gs-tx"><div class="gs-t1">${x.t}</div><div class="gs-t2">${x.s}</div></span></div>`;
            }).join("") + `<div class="gs-empty" style="padding:18px 16px 8px">Tapez un style, un PO, un AWB, une couleur, un fournisseur…<br>la recherche couvre tous les menus.</div>`;
        } else {
            const groups = search(q);
            const total = groups.reduce((n, g) => n + g.hits.length, 0);
            if (!groups.length) res.innerHTML = `<div class="gs-empty">Aucun résultat pour « ${esc(q)} » dans les menus.</div>`;
            else res.innerHTML = groups.map(g => {
                const show = expanded[g.key] ? g.hits.slice(0, 60) : g.hits.slice(0, MAX_PER_SHEET);
                return `<div class="gs-grp"><span style="width:8px;height:8px;border-radius:50%;background:${g.color}"></span>${esc(g.label)} <span class="n">${g.hits.length}</span>
                    ${g.hits.length > show.length ? `<button class="more" data-more="${g.key}">Voir les ${g.hits.length}</button>` : ""}</div>` +
                    show.map(r => {
                        const i = flat.length;
                        flat.push({ sheet: g.key, row: r });
                        return `<div class="gs-it" data-i="${i}"><span class="gs-ic">${svgI(SVG.row, g.color)}</span>
                            <span class="gs-tx"><div class="gs-t1">${hl(titleOf(r), g.words)}</div><div class="gs-t2">${metaOf(r, g.words).map(p => hl(p, g.words)).join(" · ")}</div></span>
                            <button class="gs-ed" data-edit="${i}" title="Ouvrir la fiche">${svgI(SVG.edit)}</button></div>`;
                    }).join("");
            }).join("");
            ov.querySelector(".gs-count").textContent = total ? `${total} résultat${total > 1 ? "s" : ""}` : "";
        }
        if (!q) ov.querySelector(".gs-count").textContent = "";
        sel = Math.min(sel, Math.max(0, flat.length - 1));
        mark();
        res.querySelectorAll(".gs-it").forEach(el => el.addEventListener("click", e => {
            if (e.target.closest(".gs-ed")) return;
            pick(+el.dataset.i, false);
        }));
        res.querySelectorAll(".gs-ed").forEach(b => b.addEventListener("click", e => { e.stopPropagation(); pick(+b.dataset.edit, true); }));
        res.querySelectorAll("[data-more]").forEach(b => b.addEventListener("click", () => { expanded[b.dataset.more] = true; render(); }));
    }
    function mark() {
        ov.querySelectorAll(".gs-it").forEach(el => el.classList.toggle("on", +el.dataset.i === sel));
        ov.querySelector(`.gs-it[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" });
    }
    function pick(i, edit) {
        const it = flat[i]; if (!it) return;
        if (it.run) { close(); setTimeout(it.run, 220); return; }
        goTo(it.sheet, it.row, ov.querySelector(".gs-in").value, edit);
    }
    function onKey(e) {
        if (!ov) return;
        if (e.key === "Escape") { e.preventDefault(); close(); }
        else if (e.key === "ArrowDown") { e.preventDefault(); sel = Math.min(flat.length - 1, sel + 1); mark(); }
        else if (e.key === "ArrowUp") { e.preventDefault(); sel = Math.max(0, sel - 1); mark(); }
        else if (e.key === "Enter") { e.preventDefault(); pick(sel, e.ctrlKey || e.metaKey); }
    }
    function open(initial) {
        css();
        if (ov) { ov.querySelector(".gs-in").focus(); return; }
        expanded = {}; sel = 0;
        ov = document.createElement("div");
        ov.className = "gs-ov";
        ov.setAttribute("role", "dialog"); ov.setAttribute("aria-label", "Recherche dans ORCHESTRA");
        ov.innerHTML = `
          <div class="gs-box">
            <div class="gs-top">
              <svg class="lo" viewBox="0 0 24 24"><defs><linearGradient id="gsg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4285F4"/><stop offset=".4" stop-color="#EA4335"/><stop offset=".7" stop-color="#FBBC05"/><stop offset="1" stop-color="#34A853"/></linearGradient></defs><path d="${SVG.search}" fill="url(#gsg)"/></svg>
              <input class="gs-in" type="search" placeholder="Rechercher dans ORCHESTRA : style, PO, AWB, couleur…" autocomplete="off" spellcheck="false" aria-label="Rechercher">
              <span class="gs-count" style="font-size:12px;color:#5f6368;white-space:nowrap"></span>
              <span class="gs-kbd">Échap</span>
              <button class="gs-x" aria-label="Fermer">${svgI(SVG.close)}</button>
            </div>
            <div class="gs-res"></div>
            <div class="gs-foot"><span>↑ ↓ naviguer</span><span>Entrée ouvrir</span><span>Ctrl + Entrée modifier</span></div>
          </div>`;
        document.body.appendChild(ov);
        requestAnimationFrame(() => ov && ov.classList.add("show"));
        const inp = ov.querySelector(".gs-in");
        if (initial) inp.value = initial;
        let t = null;
        inp.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { sel = 0; expanded = {}; render(); }, 120); });
        ov.querySelector(".gs-x").onclick = close;
        ov.addEventListener("mousedown", e => { if (e.target === ov) close(); });
        document.addEventListener("keydown", onKey, true);
        render();
        setTimeout(() => inp.focus(), 30);
    }
    window.orcGlobalSearch = open;

    // ── Raccourcis clavier : Ctrl + K, « / » ───────────────────
    document.addEventListener("keydown", e => {
        if (ov) return;
        const typing = /input|textarea|select/i.test(e.target.tagName) || e.target.isContentEditable;
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); open(); }
        else if (e.key === "/" && !typing && !e.ctrlKey && !e.altKey) { e.preventDefault(); open(); }
    });

    // ── Bouton loupe dans l'en-tête ────────────────────────────
    function headerButton() {
        if (document.getElementById("gs-btn")) return true;
        const hr = document.querySelector(".header-right");
        const anchor = document.getElementById("sp-btn") || document.getElementById("mt-btn") || document.getElementById("hg-bell");
        if (!hr || !anchor) return false;
        const b = document.createElement("button");
        b.id = "gs-btn"; b.className = "hg-ib";
        b.dataset.tip = "Rechercher partout (Ctrl + K)"; b.setAttribute("aria-label", "Rechercher dans tous les menus");
        b.innerHTML = `<i class="ti ti-search" aria-hidden="true"></i>`;
        b.onclick = e => { e.stopPropagation(); open(); };
        hr.insertBefore(b, anchor);
        return true;
    }
    let n = 0;
    const t = setInterval(() => { if (headerButton() || ++n > 80) clearInterval(t); }, 500);
    setInterval(() => { if (!document.getElementById("gs-btn")) headerButton(); }, 5000);
})();
