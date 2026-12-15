// ============================================================
//  ORCHESTRA — Pièce jointe dans une cellule (ex. Dispatch › ATTACH)
//  Fichier : js/attach-cell.js — à charger après app.js
//
//  Toute colonne nommée « ATTACH », « Attachment », « Pièce jointe »
//  ou « Approval file » (dans n'importe quel menu) devient une case
//  pour joindre l'approval du client : PDF, PNG ou JPG (10 Mo max).
//  • Case vide : bouton « Joindre » (ou glisser-déposer le fichier)
//  • Fichier joint : nom du fichier (miniature pour une image),
//    clic = ouvrir ; boutons Remplacer et Retirer.
//  Le fichier est rangé dans Google Drive (dossier à côté du Sheet),
//  le lien est écrit dans la cellule.
// ============================================================
(function () {
    "use strict";

    // Colonnes « fichier » : ATTACH, Pièce jointe, Approval file, COMMENT PDF, Comment file, PDF…
    const ATTACH_COL = /^\s*(attach(ment|ments|e?d)?|pi[eè]ces?\s*jointes?|(client\s*)?approval\s*(file|pdf|doc|png)|comments?\s*(pdf|file|png)|commentaires?\s*(pdf|fichier)|pdf|fichier)\s*$/i;
    const MAX = 10 * 1024 * 1024;
    const ACCEPT = ".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg";
    const FONT = `"Google Sans",Roboto,Arial,sans-serif`;
    const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const toast = (m, t, d) => { if (typeof window.showToast === "function") window.showToast(m, t || "info", d || 4000); };

    const ICON_PDF = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#D93025" d="M20 2H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-8.5 7.5c0 .83-.67 1.5-1.5 1.5H9v2H7.5V7H10c.83 0 1.5.67 1.5 1.5v1zm5 2c0 .83-.67 1.5-1.5 1.5h-2.5V7H15c.83 0 1.5.67 1.5 1.5v3zm4-3H19v1h1.5V11H19v2h-1.5V7h3v1.5zM9 9.5h1v-1H9v1zM4 6H2v14c0 1.1.9 2 2 2h14v-2H4V6zm10 5.5h1v-3h-1v3z"/></svg>`;
    const ICON_FILE = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#1A73E8" d="M14 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8l-6-6zM6 20V4h7v5h5v11H6z"/></svg>`;
    const ICON_IMG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#188038" d="M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z"/></svg>`;
    const ICON_CLIP = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16.5 6v11.5c0 2.21-1.79 4-4 4s-4-1.79-4-4V5a2.5 2.5 0 015 0v10.5c0 .55-.45 1-1 1s-1-.45-1-1V6H10v9.5a2.5 2.5 0 005 0V5c0-2.21-1.79-4-4-4S7 2.79 7 5v12.5c0 3.04 2.46 5.5 5.5 5.5s5.5-2.46 5.5-5.5V6h-1.5z"/></svg>`;
    const ICON_SWAP = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17.65 6.35A7.958 7.958 0 0012 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08A5.99 5.99 0 0112 18c-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z"/></svg>`;
    const ICON_X = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>`;

    function css() {
        if (document.getElementById("att-css")) return;
        const st = document.createElement("style");
        st.id = "att-css";
        st.textContent = `
        .att-cell { display: flex; align-items: center; gap: 4px; min-width: 150px; font-family: ${FONT}; }
        .att-add { display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 12px 0 10px; border-radius: 15px; border: 1px dashed #747775;
            background: transparent; color: #444746; font: 500 12.5px ${FONT}; cursor: pointer; white-space: nowrap; }
        .att-add svg { width: 16px; height: 16px; fill: currentColor; }
        .att-add:hover, .att-cell.att-drop .att-add { border-style: solid; border-color: #0B57D0; background: #E8F0FE; color: #0B57D0; }
        .att-chip { display: inline-flex; align-items: center; gap: 8px; height: 32px; max-width: 220px; padding: 0 10px 0 4px; border-radius: 8px; border: 1px solid #E0E3E7;
            background: #fff; color: #1F1F1F; text-decoration: none; font: 500 12.5px ${FONT}; }
        .att-chip:hover { background: #F8F9FA; border-color: #C4C7C5; }
        .att-chip .att-ic { position: relative; width: 24px; height: 24px; border-radius: 4px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; overflow: hidden; background: #F1F3F4; }
        .att-chip .att-ic svg { width: 18px; height: 18px; }
        .att-chip .att-ic img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; background: #F1F3F4; color: transparent; font-size: 0; }
        .att-chip .att-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .att-ib { width: 28px; height: 28px; border-radius: 50%; border: none; background: transparent; color: #444746; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
        .att-ib svg { width: 16px; height: 16px; fill: currentColor; }
        .att-ib:hover { background: #F1F3F4; color: #0B57D0; }
        .att-ib.att-del:hover { color: #C5221F; background: #FCE8E6; }
        .att-cell .att-ib { opacity: 0; transition: opacity .12s; }
        tr:hover .att-cell .att-ib, .att-cell:focus-within .att-ib { opacity: 1; }
        .att-busy { display: inline-flex; align-items: center; gap: 8px; font: 400 12.5px ${FONT}; color: #0B57D0; }
        .att-busy i { width: 14px; height: 14px; border: 2px solid #D3E3FD; border-top-color: #0B57D0; border-radius: 50%; animation: att-rot .8s linear infinite; }
        @keyframes att-rot { to { transform: rotate(360deg); } }
        @media (hover: none) { .att-cell .att-ib { opacity: 1; } }
        `;
        document.head.appendChild(st);
    }

    const isAttachCol = k => ATTACH_COL.test(String(k || ""));
    const driveId = url => { const m = String(url || "").match(/\/d\/([\w-]{10,})|[?&]id=([\w-]{10,})/); return m ? (m[1] || m[2]) : ""; };
    const nameOf = url => { const i = String(url).indexOf("#"); if (i < 0) return ""; try { return decodeURIComponent(String(url).slice(i + 1)); } catch (_) { return ""; } };
    const cleanUrl = url => String(url || "").split("#")[0].trim();

    function rowOf(td) {
        const st = window.state;
        const rows = (st && st.data && st.data[st.activeSheet]) || [];
        return rows.find(r => r._rowIndex === +td.dataset.rowIndex) || null;
    }

    function paint(td) {
        const key = td.dataset.key, row = rowOf(td);
        const val = String(row ? row[key] || "" : td.textContent || "").trim();
        td.dataset.attDone = "1";
        if (val && /^https?:\/\//i.test(val)) {
            const name = nameOf(val) || "Approval";
            const isImg = /\.(png|jpe?g)$/i.test(name);
            const id = driveId(val);
            // Image : icône dessous, miniature Drive par-dessus (retirée si elle ne charge pas)
            const ic = isImg
                ? ICON_IMG + (id ? `<img src="https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w80" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : "")
                : ICON_PDF;
            td.innerHTML = `<div class="att-cell">
                <a class="att-chip" href="${esc(cleanUrl(val))}" target="_blank" rel="noopener" title="Ouvrir ${esc(name)}"><span class="att-ic">${ic}</span><span class="att-name">${esc(name)}</span></a>
                <button type="button" class="att-ib" data-att="swap" title="Remplacer le fichier">${ICON_SWAP}</button>
                <button type="button" class="att-ib att-del" data-att="del" title="Retirer le fichier">${ICON_X}</button></div>`;
        } else if (val) {
            // Texte existant (pas un lien) : on le garde et on propose de joindre
            td.innerHTML = `<div class="att-cell"><span>${esc(val)}</span><button type="button" class="att-ib" data-att="add" title="Joindre l'approval (PDF, PNG, JPG)" style="opacity:1">${ICON_CLIP}</button></div>`;
        } else {
            td.innerHTML = `<div class="att-cell"><button type="button" class="att-add" data-att="add" title="Joindre l'approval du client (PDF, PNG, JPG · 10 Mo max) — ou glissez le fichier ici">${ICON_CLIP}Joindre</button></div>`;
        }
    }

    function enhance() {
        const st = window.state;
        if (!st || st.activeView !== "sheet") return;
        try { ensureDispatchCols(st.activeSheet); } catch (_) {}
        const tds = [...document.querySelectorAll("#table-body td[data-key]")].filter(td => !td.dataset.attDone && isAttachCol(td.dataset.key));
        if (!tds.length) return;
        css();
        tds.forEach(paint);
    }

    // ── Dispatch : colonnes APPROVAL + APPROVAL DATE remplies par l'app ──
    const AP_COL = "APPROVAL", AP_DATE = "APPROVAL DATE";
    const AP_OPTIONS = ["", "Approved", "Rejected", "Comments"];
    function isDispatch(key) {
        const c = (window.SHEET_CONFIG || {})[key] || {};
        return /dispatch/i.test(key || "") || /dispatch/i.test(c.label || "") || /dispatch/i.test(c.sheetName || "");
    }
    const sameKey = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();

    // Ajoute les 2 colonnes au menu Dispatch si elles manquent
    function ensureDispatchCols(key) {
        const cfg = (window.SHEET_CONFIG || {})[key];
        if (!cfg || !Array.isArray(cfg.cols) || !isDispatch(key)) return;
        if (!window.__orcMenusFromServer) return;                  // attendre la vraie liste des menus
        let changed = false;
        if (!cfg.cols.some(c => sameKey(c.key, AP_COL))) {
            cfg.cols.push({ key: AP_COL, label: AP_COL, type: "select", options: AP_OPTIONS.slice() });
            changed = true;
        }
        if (!cfg.cols.some(c => sameKey(c.key, AP_DATE))) {
            cfg.cols.push({ key: AP_DATE, label: AP_DATE, type: "date" });
            changed = true;
        }
        // Ajout en mémoire seulement (à chaque ouverture) : pas d'enregistrement de la structure,
        // qui est réservé à l'admin. La colonne est créée dans la feuille au 1er statut enregistré.
        if (changed && typeof window.renderTable === "function") setTimeout(() => { try { window.renderTable(); } catch (_) {} }, 0);
    }

    // Écrit une case (la colonne est créée dans la feuille si elle n'existe pas)
    function saveField(sheetKey, rowIndex, colKey, value) {
        return window.sendRequest("CREATE_OR_UPDATE_FIELD", { colKey, rowIndex, value }, sheetKey);
    }
    function todayIso() {
        const d = new Date();
        return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    }

    // Fenêtre Google : choisir le statut de l'approval après avoir joint le fichier
    function askApproval(row, fileName, ref) {
        if (typeof window.orcDialog !== "function") return;
        const sheetKey = window.state.activeSheet;
        const set = async (ctx, b, status) => {
            ctx.root.classList.add("busy");
            if (b) b.textContent = "Enregistrement…";
            const date = todayIso();
            const oldS = row[AP_COL], oldD = row[AP_DATE];
            row[AP_COL] = status; row[AP_DATE] = date;
            try {
                await saveField(sheetKey, row._rowIndex, AP_COL, status);
                await saveField(sheetKey, row._rowIndex, AP_DATE, date);
                ctx.root.classList.remove("busy"); ctx.close();
                if (typeof window.renderTable === "function") window.renderTable();
                try { if (typeof window.updateGlobalNotifBadge === "function") window.updateGlobalNotifBadge(); } catch (_) {}
                toast(`Approval : ${status} · ${new Date().toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" })}`, "success");
            } catch (e) {
                row[AP_COL] = oldS; row[AP_DATE] = oldD;
                ctx.root.classList.remove("busy"); ctx.close();
                toast("Statut non enregistré : " + (e.message || e), "error", 6000);
            }
        };
        window.orcDialog({
            icon: "check",
            title: "Statut de l'approval",
            subtitle: esc(ref || ""),
            width: 440,
            body: `<div style="font-size:14px;line-height:1.55;color:#444746">
                     Fichier joint : <strong>${esc(fileName)}</strong><br>
                     Quel est le retour du client ? L'app remplit <strong>${AP_COL}</strong> et <strong>${AP_DATE}</strong> (date du jour).
                   </div>`,
            actions: [
                { label: "Plus tard", kind: "text", onClick: ctx => ctx.close() },
                { label: "Comments", kind: "tonal", onClick: (ctx, b) => set(ctx, b, "Comments") },
                { label: "Rejected", kind: "danger", onClick: (ctx, b) => set(ctx, b, "Rejected") },
                { label: "Approved", kind: "fill", icon: "check", onClick: (ctx, b) => set(ctx, b, "Approved") }
            ]
        });
    }

    // ── Envoi du fichier ─────────────────────────────────────
    function pick() {
        return new Promise(res => {
            const inp = document.createElement("input");
            inp.type = "file"; inp.accept = ACCEPT;
            inp.onchange = () => res(inp.files && inp.files[0] || null);
            inp.click();
        });
    }
    const toB64 = file => new Promise((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(String(r.result).split(",")[1] || "");
        r.onerror = () => rej(new Error("Lecture du fichier impossible."));
        r.readAsDataURL(file);
    });

    async function upload(td, file) {
        if (!file) return;
        if (!/\.(pdf|png|jpe?g)$/i.test(file.name) && !/^(application\/pdf|image\/(png|jpe?g))$/i.test(file.type)) { toast("Choisissez un fichier PDF, PNG ou JPG.", "warning"); return; }
        if (file.size > MAX) { toast("Fichier trop lourd (10 Mo maximum).", "warning"); return; }
        const row = rowOf(td), key = td.dataset.key;
        if (!row) { toast("Ligne introuvable : actualisez la page.", "error"); return; }
        const before = td.innerHTML;
        td.innerHTML = `<div class="att-cell"><span class="att-busy"><i></i>Envoi…</span></div>`;
        try {
            const st = window.state;
            const cfg = (window.SHEET_CONFIG || {})[st.activeSheet] || {};
            const ext = (file.name.match(/\.(pdf|png|jpe?g)$/i) || ["", "pdf"])[1].toLowerCase();
            const ref = [row["REF CO"], row.Style, row["Cust Style Ref"], row.ITEM, row.Item].filter(Boolean)[0] || "ligne" + row._rowIndex;
            const safe = String((cfg.label || st.activeSheet) + "_" + ref).replace(/[^\w\-]+/g, "_").slice(0, 60);
            const driveName = `${safe}_${Date.now().toString(36)}.${ext}`;
            const mime = file.type || (ext === "pdf" ? "application/pdf" : "image/" + (ext === "jpg" ? "jpeg" : ext));
            const b64 = await toB64(file);
            const url = await window.uploadCommentPDF(row._rowIndex, key, driveName, b64, mime);
            // On garde le nom d'origine du fichier dans le lien (après #) pour l'afficher
            const val = url + "#" + encodeURIComponent(file.name);
            row[key] = val;
            try { await window.sendRequest("UPDATE", { data: { [key]: val }, rowIndex: row._rowIndex }, cfg.sheetName || st.activeSheet); } catch (_) { row[key] = url; }
            paint(td);
            toast(`Fichier joint : ${file.name}`, "success");
            if (isDispatch(st.activeSheet)) askApproval(row, file.name, ref);
        } catch (e) {
            td.innerHTML = before;
            delete td.dataset.attDone; paint(td);
            toast("Envoi impossible : " + (e.message || e), "error", 6000);
        }
    }

    // Fenêtre animée Google (bulle → fenêtre), icône « lien retiré »
    async function remove(td) {
        const row = rowOf(td), key = td.dataset.key;
        if (!row) return;
        const name = nameOf(row[key]) || "ce fichier";
        const ok = typeof window.orcConfirm === "function"
            ? await window.orcConfirm({ icon: "linkOff", title: "Retirer le fichier ?", subtitle: esc(name),
                html: "Le lien sera retiré de cette ligne. Le fichier reste dans <strong>Google Drive</strong>.", okText: "Retirer", danger: true })
            : confirm("Retirer le fichier de cette ligne ?");
        if (!ok) return;
        const st = window.state, cfg = (window.SHEET_CONFIG || {})[st.activeSheet] || {};
        const old = row[key];
        row[key] = "";
        paint(td);
        try { await window.sendRequest("UPDATE", { data: { [key]: "" }, rowIndex: row._rowIndex }, cfg.sheetName || st.activeSheet); toast("Fichier retiré de la ligne.", "success"); }
        catch (e) { row[key] = old; paint(td); toast("Impossible de retirer : " + e.message, "error"); }
    }

    // ── Événements ───────────────────────────────────────────
    document.addEventListener("click", e => {
        const b = e.target.closest(".att-cell [data-att]");
        if (b) {
            e.stopPropagation(); e.preventDefault();
            const td = b.closest("td[data-key]");
            if (b.dataset.att === "del") remove(td);
            else pick().then(f => upload(td, f));
            return;
        }
        if (e.target.closest(".att-chip")) e.stopPropagation();
    }, true);
    document.addEventListener("dblclick", e => { if (e.target.closest(".att-cell")) { e.stopPropagation(); e.preventDefault(); } }, true);
    // Glisser-déposer un fichier sur la case
    document.addEventListener("dragover", e => {
        const c = e.target.closest && e.target.closest("td[data-key] .att-cell");
        if (!c) return;
        e.preventDefault(); c.classList.add("att-drop");
    });
    document.addEventListener("dragleave", e => { const c = e.target.closest && e.target.closest(".att-cell"); if (c) c.classList.remove("att-drop"); });
    document.addEventListener("drop", e => {
        const c = e.target.closest && e.target.closest("td[data-key] .att-cell");
        if (!c) return;
        e.preventDefault(); c.classList.remove("att-drop");
        const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (f) upload(c.closest("td[data-key]"), f);
    });

    // ── Branchement sur le rendu des tableaux ────────────────
    function hook() {
        if (typeof window.renderTable !== "function" || window.renderTable._att) return false;
        const orig = window.renderTable;
        const w = function () { const r = orig.apply(this, arguments); try { enhance(); } catch (e) { console.warn("[ATTACH]", e); } return r; };
        Object.keys(orig).forEach(k => { w[k] = orig[k]; });
        w._att = true;
        window.renderTable = w;
        return true;
    }
    function init() {
        hook();
        const tb = document.getElementById("table-body");
        if (tb) new MutationObserver(() => { try { enhance(); } catch (_) {} }).observe(tb, { childList: true });
        setInterval(() => { hook(); }, 2000);
        enhance();
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
    else init();
})();
