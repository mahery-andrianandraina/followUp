// ============================================================
//  ORCHESTRA — Ajouter des styles depuis Excel
//  Fichier : js/style-import.js — à charger APRÈS app.js et AVANT dash-cards.js
//
//  • Bouton « Ajouter des styles » en haut du Dashboard
//  • Lit le fichier Excel (mêmes colonnes que Details), montre
//    un aperçu : nouveaux styles, styles déjà présents (avec les
//    changements), lignes en erreur, colonnes non reconnues.
//  • Pour chaque style déjà présent, vous choisissez :
//    « Mettre à jour » ou « Ignorer ».
//  • Le menu Details est caché du menu de gauche. Il reste
//    accessible dans Paramètres › Données de base (Details).
// ============================================================
(function () {
    "use strict";

    const FONT = `"Google Sans","Google Sans Text",Roboto,"Segoe UI",Arial,sans-serif`;
    const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const norm = s => String(s == null ? "" : s).toLowerCase().replace(/\s+/g, " ").replace(/[^a-z0-9$/ ]/g, "").trim();
    const compact = s => String(s == null ? "" : s).toLowerCase().replace(/[^a-z0-9]/g, "");
    const keyOf = (style, client) => compact(style) + "||" + compact(client);
    // Identité d'un style = numéro CTL (une ligne par pièce : un set ORB14261T / ORB14261P = 2 styles)
    // La description (Cust Style Ref) ne sert que si le CTL est vide.
    const ctlOf = d => (d && (d.CTLStyleRef || d["CTL Style Ref"] || d["CTL Style"])) || "";
    const pk = d => compact(ctlOf(d)) || compact(d && d["Cust Style Ref"]);
    const styleLabel = d => String(d["Cust Style Ref"] || "") + (ctlOf(d) ? " · " + ctlOf(d) : "");
    // Set : numéro en S dans le fichier (ex. ORB14261S) → 2 pièces T (haut) et P (bas), mêmes données (tissu compris)
    const SET_RX = /^(.*\d)\s*S$/i;
    const ctlKey = d => ["CTLStyleRef", "CTL Style Ref", "CTL Style"].find(k => d && String(d[k] || "").trim()) || "CTLStyleRef";
    function splitSet(data) {
        const k = ctlKey(data), m = String(data[k] || "").trim().match(SET_RX);
        if (!m) return [data];
        return ["T", "P"].map(x => Object.assign({}, data, { [k]: m[1] + x, _setOf: m[1] + "S" }));
    }
    window.orcSplitSet = splitSet;
    // Colonnes remplies par l'app (en jaune dans le fichier) : jamais importées
    const APP_COLS = new Set(["client", "psd", "image", "tp_url", "bdc_url", "srs_launching", "sewing_trims", "packing_trims",
        "pps_approval", "a4_approval", "pps_sending", "leadtime_production", "psd_comments"].map(x => x.replace(/[^a-z0-9]/g, "")));
    const toast = (m, t, d) => { if (typeof window.showToast === "function") window.showToast(m, t || "info", d || 4000); };
    const pad = n => String(n).padStart(2, "0");

    // ── Colonnes de Details ──────────────────────────────────
    function targetHeaders() {
        const set = new Map();
        const cfg = (window.SHEET_CONFIG || (typeof SHEET_CONFIG !== "undefined" ? SHEET_CONFIG : {})).details;
        // Les vrais noms de colonnes de la feuille d'abord, puis ceux de la configuration
        (window.state?.data?.details || []).slice(0, 50).forEach(r => Object.keys(r).forEach(k => { if (k[0] !== "_" && !set.has(norm(k))) set.set(norm(k), k); }));
        (cfg && cfg.cols || []).forEach(c => { if (!set.has(norm(c.key))) set.set(norm(c.key), c.key); });
        return set; // norm → vrai nom
    }
    const DATE_KEYS = () => {
        const cfg = (window.SHEET_CONFIG || (typeof SHEET_CONFIG !== "undefined" ? SHEET_CONFIG : {})).details;
        return new Set((cfg && cfg.cols || []).filter(c => c.type === "date" || c.type === "psd").map(c => c.key));
    };

    function cellValue(v) {
        if (v == null) return "";
        if (v instanceof Date) {
            if (isNaN(v)) return "";
            // Excel → date sans décalage horaire
            const d = new Date(v.getTime() + 12 * 3600e3);
            return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
        }
        if (typeof v === "number") return Math.round(v * 1e6) / 1e6;
        const t = String(v).trim();
        // « 2026-12-24T21:00:00.000Z » (export de l'app) → date locale « 2026-12-25 »
        if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(t)) {
            const d = new Date(t);
            if (!isNaN(d)) return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
        }
        return t;
    }
    const sameVal = (a, b, isDate) => {
        const A = String(a == null ? "" : a).trim(), B = String(b == null ? "" : b).trim();
        if (isDate) {
            const da = new Date(A), db = new Date(B);
            if (!isNaN(da) && !isNaN(db)) return da.toDateString() === db.toDateString() || A.slice(0, 10) === B.slice(0, 10);
        }
        if (A !== "" && B !== "" && !isNaN(+A) && !isNaN(+B)) return Math.abs(+A - +B) < 1e-6;
        return A.toLowerCase() === B.toLowerCase();
    };
    const showVal = (v, isDate) => {
        if (v == null || v === "") return "vide";
        if (isDate) { const d = new Date(v); if (!isNaN(d)) return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }); }
        return String(v);
    };

    // ── Excel ────────────────────────────────────────────────
    function waitXLSX() {
        return new Promise((res, rej) => {
            let n = 0;
            (function t() { if (typeof window.XLSX !== "undefined") return res(window.XLSX); if (++n > 50) return rej(new Error("La lecture Excel n'est pas encore prête. Réessayez dans quelques secondes.")); setTimeout(t, 200); })();
        });
    }
    function pickFile() {
        return new Promise(res => {
            const inp = document.createElement("input");
            inp.type = "file"; inp.accept = ".xlsx,.xls,.xlsm,.csv";
            inp.onchange = () => res(inp.files && inp.files[0] || null);
            inp.click();
        });
    }
    async function readFile(file) {
        const XLSX = await waitXLSX();
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: "array", cellDates: true, cellStyles: true });
        const targets = targetHeaders();
        const isYellow = c => { const rgb = String(c && c.s && (c.s.fgColor && c.s.fgColor.rgb || c.s.bgColor && c.s.bgColor.rgb) || "").toUpperCase(); return /^(FF)?FFFF00$/.test(rgb); };
        // Toutes les feuilles avec une colonne « Cust Style Ref » (les feuilles masquées sont ignorées)
        const meta = (wb.Workbook && wb.Workbook.Sheets) || [];
        const tables = [];
        wb.SheetNames.forEach((name, si) => {
            const hidden = !!(meta[si] && meta[si].Hidden);
            const ws = wb.Sheets[name];
            if (!ws || !ws["!ref"]) return;
            const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: true });
            const range = XLSX.utils.decode_range(ws["!ref"]);
            for (let h = 0; h < Math.min(aoa.length, 20); h++) {
                const head = (aoa[h] || []).map(x => String(x == null ? "" : x));
                if (!head.some(x => norm(x) === "cust style ref")) continue;
                const map = [], unknown = [], appCols = [];
                head.forEach((x, i) => {
                    if (!x.trim()) return;
                    const cell = ws[XLSX.utils.encode_cell({ r: range.s.r + h, c: range.s.c + i })];
                    if (APP_COLS.has(compact(x)) || isYellow(cell)) { appCols.push(x.trim()); return; }
                    const t = targets.get(norm(x));
                    if (t) map[i] = t; else unknown.push(x.trim());
                });
                const rows = [];
                for (let r = h + 1; r < aoa.length; r++) {
                    const line = aoa[r] || [];
                    const o = {};
                    map.forEach((t, i) => { if (!t) return; const v = cellValue(line[i]); if (v !== "") o[t] = v; });
                    const st = String(o["Cust Style Ref"] || "");
                    if (st && !/^\(vide\)$|^\(blank\)$/i.test(st)) rows.push({ line: r + 1, data: o });
                }
                if (rows.length) tables.push({ sheet: name, hidden, rows, unknown, appCols, known: map.filter(Boolean).length });
                break;
            }
        });
        const visible = tables.filter(t => !t.hidden);
        const list = (visible.length ? visible : tables).sort((a, b) => b.rows.length - a.rows.length);
        if (list.length) return list;
        throw new Error("Aucune feuille avec une colonne « Cust Style Ref » et des styles.");
    }

    // ── Étape 1 : client + styles à importer ─────────────────
    function chooseStep(file, tables) {
        let parsed = tables[0];
        css(); close();
        return new Promise(resolve => {
            const clients = [...new Set((window.state?.data?.details || []).map(r => r.Client).filter(Boolean))].sort();
            const inApp = new Set((window.state?.data?.details || []).map(r => pk(r)));
            // Liste des styles du fichier (dernière ligne gardée en cas de doublon)
            let byKey = new Map(), all = [];
            const load = t => {
                parsed = t; byKey = new Map();
                t.rows.forEach(r => byKey.set(pk(r.data), r));
                all = [...byKey.values()];
            };
            load(parsed);
            const picked = new Map(); // clé → ligne
            const ov = document.createElement("div");
            ov.id = "si-ov";
            ov.innerHTML = `
            <div id="si-box" role="dialog" aria-modal="true" aria-labelledby="si-title" style="width:min(640px,100%)">
                <div class="si-hd"><h2 id="si-title">Ajouter des styles</h2>
                    <p>${esc(file.name)} · <span class="si-count"></span> · <button type="button" class="si-link" data-a="help" style="padding:2px 6px">Instructions</button></p></div>
                <div class="si-body" style="padding-bottom:16px">
                    ${tables.length > 1 ? `
                    <label class="si-lbl" for="si-sheet">Feuille</label>
                    <select id="si-sheet" class="si-in">${tables.map((t, i) => `<option value="${i}">${esc(t.sheet)} · ${t.rows.length} ligne${t.rows.length > 1 ? "s" : ""}</option>`).join("")}</select>
                    <div class="si-help" style="margin-bottom:14px">La feuille avec le plus de styles est choisie d'office.</div>` : ""}
                    <label class="si-lbl" for="si-client">Client</label>
                    <input id="si-client" class="si-in" list="si-clients" placeholder="ORCHESTRA" autocomplete="off">
                    <datalist id="si-clients">${clients.map(c => `<option value="${esc(c)}">`).join("")}</datalist>
                    <div class="si-help">Ce client sera appliqué à tous les styles importés.</div>

                    <label class="si-lbl" for="si-q" style="margin-top:18px">Styles à importer</label>
                    <div class="si-pick">
                        <div class="si-chips"></div>
                        <input id="si-q" class="si-in si-in-flat" placeholder="Tapez un style, un CTL ref ou un thème…" autocomplete="off">
                    </div>
                    <div class="si-help">Entrée pour ajouter · vous pouvez coller plusieurs styles (un par ligne ou séparés par des virgules).
                        <button type="button" class="si-link" data-a="all">Toute la feuille</button></div>
                    <div class="si-sugg" role="listbox"></div>
                </div>
                <div class="si-ft"><span class="si-msg"></span>
                    <button type="button" class="si-btn si-btn-t" data-a="cancel">Annuler</button>
                    <button type="button" class="si-btn si-btn-f" data-a="next">Continuer</button></div>
            </div>`;
            document.body.appendChild(ov);
            const $ = q => ov.querySelector(q);
            const qIn = $("#si-q"), sugg = $(".si-sugg"), chips = $(".si-chips"), msg = $(".si-msg"), cl = $("#si-client");
            if (clients.length === 1) cl.value = clients[0];
            const drawCount = () => {
                $(".si-count").textContent = `${all.length} style${all.length > 1 ? "s" : ""} dans « ${parsed.sheet} »`;
                $('[data-a="all"]').textContent = `Toute la feuille (${all.length})`;
            };
            const sheetSel = $("#si-sheet");
            if (sheetSel) sheetSel.onchange = () => { load(tables[+sheetSel.value]); picked.clear(); qIn.value = ""; drawChips(); drawSugg(); drawCount(); };
            setTimeout(() => (cl.value ? qIn : cl).focus(), 50);

            const label = r => [r.data.CTLStyleRef, r.data.Theme].filter(Boolean).join(" · ");
            const drawChips = () => {
                chips.innerHTML = [...picked.values()].map(r => `<span class="si-chip">${esc(styleLabel(r.data))}<button type="button" aria-label="Retirer" data-k="${esc(pk(r.data))}">×</button></span>`).join("");
                chips.querySelectorAll("button").forEach(b => b.onclick = () => { picked.delete(b.dataset.k); drawChips(); drawSugg(); });
                $('[data-a="next"]').textContent = picked.size ? `Continuer (${picked.size})` : "Continuer";
            };
            let active = 0, list = [];
            const drawSugg = () => {
                const q = compact(qIn.value);
                if (!q) { sugg.innerHTML = ""; list = []; return; }
                list = all.filter(r => !picked.has(pk(r.data)) &&
                    (compact(r.data["Cust Style Ref"]).includes(q) || compact(r.data.CTLStyleRef).includes(q) || compact(r.data.Theme).includes(q))).slice(0, 8);
                active = Math.min(active, Math.max(0, list.length - 1));
                sugg.innerHTML = list.length ? list.map((r, i) => `
                    <div class="si-opt${i === active ? " on" : ""}" data-i="${i}" role="option">
                        <b>${esc(r.data["Cust Style Ref"])}</b><span>${esc(label(r))}</span>
                        ${inApp.has(pk(r.data)) || inApp.has(pk(r.data).replace(/(\d)s$/, "$1t")) ? `<em>déjà dans l'app</em>` : ""}
                    </div>`).join("") : `<div class="si-opt si-none">Aucun style « ${esc(qIn.value)} » dans le fichier</div>`;
                sugg.querySelectorAll(".si-opt[data-i]").forEach(o => o.onmousedown = e => { e.preventDefault(); add(list[+o.dataset.i]); });
            };
            const add = r => { if (!r) return; picked.set(pk(r.data), r); qIn.value = ""; active = 0; drawChips(); drawSugg(); msg.textContent = ""; };
            qIn.oninput = () => { active = 0; drawSugg(); };
            qIn.onkeydown = e => {
                if (e.key === "ArrowDown") { active = Math.min(active + 1, list.length - 1); drawSugg(); e.preventDefault(); }
                else if (e.key === "ArrowUp") { active = Math.max(active - 1, 0); drawSugg(); e.preventDefault(); }
                else if (e.key === "Enter") { e.preventDefault(); add(list[active]); }
                else if (e.key === "Backspace" && !qIn.value && picked.size) { picked.delete([...picked.keys()].pop()); drawChips(); }
            };
            qIn.onpaste = e => {
                const t = (e.clipboardData || window.clipboardData).getData("text");
                const parts = t.split(/[\n,;\t]+/).map(x => x.trim()).filter(Boolean);
                if (parts.length < 2) return;
                e.preventDefault();
                const missing = [];
                // Un nom de style ajoute toutes ses pièces (set T + P) ; un numéro CTL ajoute la pièce
                parts.forEach(p => {
                    const hits = all.filter(r => pk(r.data) === compact(p) || compact(r.data["Cust Style Ref"]) === compact(p));
                    if (hits.length) hits.forEach(r => picked.set(pk(r.data), r)); else missing.push(p);
                });
                drawChips(); drawSugg();
                msg.textContent = missing.length ? `Pas dans le fichier : ${missing.slice(0, 5).join(", ")}${missing.length > 5 ? "…" : ""}` : "";
            };
            $('[data-a="all"]').onclick = () => { all.forEach(r => picked.set(pk(r.data), r)); drawChips(); drawSugg(); };
            $('[data-a="cancel"]').onclick = () => { close(); resolve(null); };
            $('[data-a="help"]').onclick = () => { close(); resolve(null); window.orcImportStylesHelp(); };
            ov.addEventListener("click", e => { if (e.target === ov) { close(); resolve(null); } });
            $('[data-a="next"]').onclick = () => {
                const client = cl.value.trim();
                if (!client) { msg.textContent = "Tapez le client."; cl.focus(); return; }
                if (!picked.size) { msg.textContent = "Choisissez au moins un style."; qIn.focus(); return; }
                resolve({ client, rows: [...picked.values()], table: parsed });
            };
            drawChips(); drawCount();
        });
    }

    // ── Analyse ──────────────────────────────────────────────
    function analyse(parsed, client) {
        const dateKeys = DATE_KEYS();
        const existing = new Map();
        (window.state?.data?.details || []).forEach(r => existing.set(keyOf(pk(r), r.Client || r.Coll), r));
        // Ancienne ligne sans numéro CTL : reconnue par sa description
        const noCtl = new Map();
        (window.state?.data?.details || []).forEach(r => { if (!compact(ctlOf(r))) noCtl.set(keyOf(r["Cust Style Ref"], r.Client || r.Coll), r); });
        const seen = new Map();
        const errors = [], fresh = [], dups = [], same = [];
        const rowsIn = parsed.rows.flatMap(({ line, data }) => splitSet(data).map(d => ({ line, data: d })));
        rowsIn.forEach(({ line, data: raw }) => {
            const data = Object.assign({}, raw, client ? { Client: client } : {});
            const setOf = data._setOf; delete data._setOf;
            const st = data["Cust Style Ref"], cl = data.Client;
            if (!st) { errors.push({ line, why: "Cust Style Ref vide" }); return; }
            if (!cl) { errors.push({ line, why: `Client vide pour ${st}` }); return; }
            const k = keyOf(pk(data), cl);
            if (seen.has(k)) errors.push({ line: seen.get(k), why: `${styleLabel(data)} (${cl}) est en double dans le fichier : la ligne ${line} est gardée` });
            seen.set(k, line);
            // Ancienne ligne du set en S dans Details : la pièce T la reprend (son numéro devient …T)
            const oldSet = setOf && /T$/i.test(ctlOf(data)) ? existing.get(keyOf(compact(setOf), cl)) : null;
            const old = existing.get(k) || noCtl.get(keyOf(st, cl)) || oldSet;
            if (!old) { const i = fresh.findIndex(x => keyOf(pk(x.data), x.data.Client) === k); if (i >= 0) fresh.splice(i, 1); fresh.push({ line, data }); return; }
            const changes = Object.keys(data).filter(f => f !== "Cust Style Ref" && f !== "Client" && !sameVal(old[f], data[f], dateKeys.has(f)))
                .map(f => ({ f, from: showVal(old[f], dateKeys.has(f)), to: showVal(data[f], dateKeys.has(f)) }));
            const i = dups.findIndex(x => x.key === k); if (i >= 0) dups.splice(i, 1);
            const j = same.findIndex(x => x.key === k); if (j >= 0) same.splice(j, 1);
            if (changes.length) dups.push({ key: k, line, data, old, changes, choice: "" });
            else same.push({ key: k, line, data });
        });
        return { errors: errors.filter((e, i, a) => a.findIndex(x => x.why === e.why) === i), fresh, dups, same };
    }

    // ── Fenêtre d'aperçu ─────────────────────────────────────
    function css() {
        if (document.getElementById("si-css")) return;
        const st = document.createElement("style");
        st.id = "si-css";
        st.textContent = `
        #si-ov { position: fixed; inset: 0; z-index: 21000; background: rgba(32,33,36,.45); display: flex; align-items: center; justify-content: center; padding: 16px; font-family: ${FONT}; }
        #si-box { background: #fff; border-radius: 28px; width: min(820px, 100%); max-height: calc(100vh - 32px); display: flex; flex-direction: column; box-shadow: 0 4px 8px 3px rgba(60,64,67,.15), 0 1px 3px rgba(60,64,67,.3); overflow: hidden; }
        .si-hd { padding: 24px 24px 12px; }
        .si-hd h2 { margin: 0; font: 400 22px/28px ${FONT}; color: #1F1F1F; }
        .si-hd p { margin: 4px 0 0; font-size: 14px; color: #444746; }
        .si-sum { display: flex; gap: 8px; flex-wrap: wrap; padding: 4px 24px 12px; }
        .si-pill { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 12px; border-radius: 14px; font: 500 13px ${FONT}; }
        .si-new { background: #E6F4EA; color: #137333; } .si-upd { background: #FEF7E0; color: #B06000; } .si-same { background: #F1F3F4; color: #444746; } .si-err { background: #FCE8E6; color: #C5221F; }
        .si-body { overflow: auto; padding: 0 24px 8px; }
        .si-sec { margin: 12px 0 4px; font: 500 14px ${FONT}; color: #1F1F1F; display: flex; align-items: center; gap: 10px; }
        .si-sec .si-sp { flex: 1; }
        .si-link { border: none; background: none; color: #0B57D0; font: 500 13px ${FONT}; cursor: pointer; padding: 4px 8px; border-radius: 12px; }
        .si-link:hover { background: rgba(11,87,208,.08); }
        .si-list { border: 1px solid #E0E3E7; border-radius: 12px; overflow: hidden; }
        .si-row { display: flex; align-items: flex-start; gap: 12px; padding: 10px 14px; border-bottom: 1px solid #F1F3F4; font-size: 13px; }
        .si-row:last-child { border-bottom: none; }
        .si-row b { font-weight: 500; color: #1F1F1F; }
        .si-row .si-m { color: #5F6368; font-size: 12px; margin-top: 2px; }
        .si-row .si-main { flex: 1; min-width: 0; }
        .si-chg { font-size: 12px; color: #444746; margin-top: 4px; line-height: 1.6; }
        .si-chg s { color: #80868B; } .si-chg span { color: #1F1F1F; font-weight: 500; }
        .si-seg { display: inline-flex; border: 1px solid #747775; border-radius: 16px; overflow: hidden; flex-shrink: 0; }
        .si-seg button { height: 30px; padding: 0 12px; border: none; border-left: 1px solid #747775; background: #fff; color: #444746; font: 500 12.5px ${FONT}; cursor: pointer; }
        .si-seg button:first-child { border-left: none; }
        .si-seg button.on.si-u { background: #FEF7E0; color: #B06000; } .si-seg button.on.si-i { background: #E8EAED; color: #1F1F1F; }
        .si-row.si-need .si-seg { border-color: #D93025; box-shadow: 0 0 0 2px #FCE8E6; }
        .si-note { font-size: 12px; color: #5F6368; margin: 8px 0 0; }
        .si-ft { display: flex; justify-content: flex-end; align-items: center; gap: 8px; padding: 16px 24px 20px; border-top: 1px solid #F1F3F4; }
        .si-ft .si-msg { flex: 1; font-size: 13px; color: #C5221F; }
        .si-btn { height: 40px; padding: 0 24px; border-radius: 20px; border: none; font: 500 14px ${FONT}; cursor: pointer; }
        .si-btn-t { background: transparent; color: #0B57D0; } .si-btn-t:hover { background: rgba(11,87,208,.08); }
        .si-btn-f { background: #0B57D0; color: #fff; } .si-btn-f:hover { background: #0A4DB8; box-shadow: 0 1px 3px rgba(60,64,67,.3); }
        .si-btn:focus { outline: none; } .si-btn:focus-visible { outline: 2px solid #0B57D0; outline-offset: 2px; }
        .si-btn[disabled] { opacity: .5; cursor: default; box-shadow: none; }
        .si-prog { height: 4px; background: #E8EAED; border-radius: 2px; overflow: hidden; margin: 0 24px; display: none; }
        .si-prog i { display: block; height: 100%; width: 0; background: #0B57D0; transition: width .2s; }
        .si-lbl { display: block; font: 500 13px ${FONT}; color: #444746; margin: 4px 0 6px; }
        .si-in { width: 100%; box-sizing: border-box; height: 48px; border: 1px solid #747775; border-radius: 8px; padding: 0 14px; font: 400 15px ${FONT}; color: #1F1F1F; outline: none; background: #fff; }
        .si-in:focus { border: 2px solid #0B57D0; padding: 0 13px; }
        .si-help { font-size: 12px; color: #5F6368; margin-top: 6px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
        .si-pick { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; min-height: 48px; border: 1px solid #747775; border-radius: 8px; padding: 6px 8px; box-sizing: border-box; }
        .si-pick:focus-within { border: 2px solid #0B57D0; padding: 5px 7px; }
        .si-chips { display: contents; }
        .si-chip { display: inline-flex; align-items: center; gap: 4px; height: 30px; padding: 0 4px 0 12px; border-radius: 8px; background: #E8F0FE; color: #041E49; font: 500 13px ${FONT}; }
        .si-chip button { border: none; background: transparent; color: #444746; width: 24px; height: 24px; border-radius: 50%; cursor: pointer; font-size: 16px; line-height: 1; }
        .si-chip button:hover { background: rgba(0,0,0,.08); }
        .si-in-flat { border: none !important; height: 34px; flex: 1; min-width: 180px; padding: 0 6px !important; }
        .si-sugg { margin-top: 6px; border-radius: 12px; overflow: hidden; }
        .si-sugg:not(:empty) { border: 1px solid #E0E3E7; box-shadow: 0 2px 6px rgba(60,64,67,.15); }
        .si-opt { display: flex; align-items: baseline; gap: 10px; padding: 10px 14px; cursor: pointer; font-size: 13px; }
        .si-opt b { font-weight: 500; color: #1F1F1F; } .si-opt span { color: #5F6368; font-size: 12px; flex: 1; }
        .si-opt em { font-style: normal; font-size: 11.5px; color: #B06000; background: #FEF7E0; padding: 1px 8px; border-radius: 10px; }
        .si-opt.on, .si-opt:hover { background: #F1F3F4; }
        .si-opt.si-none { color: #5F6368; cursor: default; }
        .si-hd .si-ico { width: 40px; height: 40px; border-radius: 50%; background: #E8F0FE; color: #0B57D0; display: flex; align-items: center; justify-content: center; margin-bottom: 12px; }
        .si-hd .si-ico svg { width: 22px; height: 22px; fill: currentColor; }
        .si-steps { display: flex; flex-direction: column; gap: 12px; margin: 4px 0 16px; }
        .si-step { display: flex; gap: 14px; align-items: flex-start; font-size: 14px; color: #1F1F1F; }
        .si-step b { font-weight: 500; }
        .si-step .si-m { font-size: 13px; color: #444746; margin-top: 2px; line-height: 1.45; }
        .si-num { width: 26px; height: 26px; border-radius: 50%; background: #D3E3FD; color: #041E49; font: 500 13px ${FONT}; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
        .si-info { background: #FEF7E0; color: #3C4043; border-radius: 12px; padding: 10px 14px; font-size: 12.5px; line-height: 1.5; margin-bottom: 8px; }
        .si-info b { font-weight: 500; color: #B06000; }
        .si-info-b { background: #E8F0FE; }
        .si-chk { display: flex; align-items: center; gap: 10px; font-size: 13px; color: #444746; margin: 12px 0 4px; cursor: pointer; }
        .si-chk input { width: 18px; height: 18px; accent-color: #0B57D0; cursor: pointer; }
        .dbc-import { display: inline-flex; align-items: center; gap: 8px; height: 36px; padding: 0 18px 0 14px; border: none; border-radius: 18px; background: #0B57D0; color: #fff;
            font: 500 14px ${FONT}; cursor: pointer; white-space: nowrap; }
        .dbc-import:hover { background: #0A4DB8; box-shadow: 0 1px 3px rgba(60,64,67,.3); }
        .dbc-import svg { width: 18px; height: 18px; fill: currentColor; }
        /* Menu Details caché du menu de gauche */
        html body .nav-item[data-sheet="details"]:not(.orc-show-details) { display: none !important; }
        `;
        document.head.appendChild(st);
    }

    function close() { const o = document.getElementById("si-ov"); if (o) o.remove(); }
    window.orcImportCss = css;   // réutilisé par l'import Dispatch

    function preview(file, parsed, res) {
        css(); close();
        const qty = d => d["Conf Total"] ? ` · ${(+d["Conf Total"] || d["Conf Total"]).toLocaleString("fr-FR")} u.` : "";
        const ov = document.createElement("div");
        ov.id = "si-ov";
        ov.innerHTML = `
        <div id="si-box" role="dialog" aria-modal="true" aria-labelledby="si-title">
            <div class="si-hd"><h2 id="si-title">Ajouter des styles</h2>
                <p>Client <b style="font-weight:500;color:#1F1F1F">${esc(parsed.client || "")}</b> · ${esc(file.name)} · ${parsed.known} colonne${parsed.known > 1 ? "s" : ""} importée${parsed.known > 1 ? "s" : ""}</p></div>
            <div class="si-sum">
                <span class="si-pill si-new">${res.fresh.length} nouveau${res.fresh.length > 1 ? "x" : ""}</span>
                <span class="si-pill si-upd">${res.dups.length} déjà présent${res.dups.length > 1 ? "s" : ""} avec changements</span>
                ${res.same.length ? `<span class="si-pill si-same">${res.same.length} identique${res.same.length > 1 ? "s" : ""}, ignoré${res.same.length > 1 ? "s" : ""}</span>` : ""}
                ${res.errors.length ? `<span class="si-pill si-err">${res.errors.length} ligne${res.errors.length > 1 ? "s" : ""} en erreur</span>` : ""}
            </div>
            <div class="si-prog"><i></i></div>
            <div class="si-body">
                ${res.dups.length ? `
                <div class="si-sec">Styles déjà présents : que faire ?<span class="si-sp"></span>
                    <button type="button" class="si-link" data-all="update">Tout mettre à jour</button><button type="button" class="si-link" data-all="skip">Tout ignorer</button></div>
                <div class="si-list">${res.dups.map((d, i) => `
                    <div class="si-row" data-i="${i}">
                        <div class="si-main"><b>${esc(d.data["Cust Style Ref"])}</b> <span class="si-m">· ${esc(d.data.Client)} · ligne ${d.line}</span>
                            <div class="si-chg">${d.changes.slice(0, 6).map(c => `${esc(c.f)} : <s>${esc(c.from)}</s> → <span>${esc(c.to)}</span>`).join("<br>")}${d.changes.length > 6 ? `<br>+ ${d.changes.length - 6} autre${d.changes.length - 6 > 1 ? "s" : ""} changement${d.changes.length - 6 > 1 ? "s" : ""}` : ""}</div></div>
                        <div class="si-seg"><button type="button" class="si-u" data-c="update">Mettre à jour</button><button type="button" class="si-i" data-c="skip">Ignorer</button></div>
                    </div>`).join("")}</div>` : ""}
                ${res.fresh.length ? `
                <div class="si-sec">Nouveaux styles</div>
                <div class="si-list">${res.fresh.slice(0, 200).map(d => `
                    <div class="si-row"><div class="si-main"><b>${esc(d.data["Cust Style Ref"])}</b> <span class="si-m">· ${esc(d.data.Client)}${esc(d.data.CTLStyleRef ? " · " + d.data.CTLStyleRef : "")}${esc(qty(d.data))}</span></div></div>`).join("")}
                    ${res.fresh.length > 200 ? `<div class="si-row"><div class="si-m">+ ${res.fresh.length - 200} autres</div></div>` : ""}</div>` : ""}
                ${res.errors.length ? `
                <div class="si-sec">Lignes non importées</div>
                <div class="si-list">${res.errors.map(e => `<div class="si-row"><div class="si-main"><b>Ligne ${e.line}</b> <span class="si-m">· ${esc(e.why)}</span></div></div>`).join("")}</div>` : ""}
                ${parsed.appCols && parsed.appCols.length ? `<p class="si-note">Colonnes remplies par l'app, non importées : ${parsed.appCols.filter(x => compact(x) !== "client").map(esc).join(", ")}</p>` : ""}
                ${parsed.unknown.length ? `<p class="si-note">Colonnes non reconnues, ignorées : ${parsed.unknown.map(esc).join(", ")}</p>` : ""}
                ${!res.fresh.length && !res.dups.length ? `<p class="si-note" style="font-size:14px;margin:16px 0">Rien à ajouter : tous les styles du fichier sont déjà à jour.</p>` : ""}
            </div>
            <div class="si-ft"><span class="si-msg"></span>
                <button type="button" class="si-btn si-btn-t" data-a="cancel">Annuler</button>
                <button type="button" class="si-btn si-btn-f" data-a="go"${!res.fresh.length && !res.dups.length ? " disabled" : ""}>Importer</button></div>
        </div>`;
        document.body.appendChild(ov);

        const msg = ov.querySelector(".si-msg");
        const setChoice = (i, c) => {
            res.dups[i].choice = c;
            const row = ov.querySelector(`.si-row[data-i="${i}"]`);
            row.classList.remove("si-need");
            row.querySelectorAll(".si-seg button").forEach(b => b.classList.toggle("on", b.dataset.c === c));
            refresh();
        };
        const refresh = () => {
            const up = res.dups.filter(d => d.choice === "update").length;
            const n = res.fresh.length + up;
            const go = ov.querySelector('[data-a="go"]');
            go.textContent = n ? `Importer (${res.fresh.length} nouveau${res.fresh.length > 1 ? "x" : ""}${res.dups.length ? `, ${up} mise${up > 1 ? "s" : ""} à jour` : ""})` : "Importer";
            msg.textContent = "";
        };
        ov.querySelectorAll(".si-row[data-i] .si-seg button").forEach(b => b.onclick = () => setChoice(+b.closest(".si-row").dataset.i, b.dataset.c));
        ov.querySelectorAll("[data-all]").forEach(b => b.onclick = () => res.dups.forEach((_, i) => setChoice(i, b.dataset.all)));
        ov.querySelector('[data-a="cancel"]').onclick = close;
        ov.addEventListener("click", e => { if (e.target === ov) close(); });
        refresh();

        ov.querySelector('[data-a="go"]').onclick = async () => {
            const missing = res.dups.map((d, i) => d.choice ? -1 : i).filter(i => i >= 0);
            if (missing.length) {
                missing.forEach(i => ov.querySelector(`.si-row[data-i="${i}"]`).classList.add("si-need"));
                ov.querySelector(`.si-row[data-i="${missing[0]}"]`).scrollIntoView({ block: "center", behavior: "smooth" });
                msg.textContent = `Choisissez « Mettre à jour » ou « Ignorer » pour ${missing.length} style${missing.length > 1 ? "s" : ""}.`;
                return;
            }
            await run(ov, res);
        };
    }

    async function run(ov, res) {
        const btns = ov.querySelectorAll(".si-btn, .si-link, .si-seg button");
        btns.forEach(b => b.disabled = true);
        const bar = ov.querySelector(".si-prog"), fill = bar.querySelector("i"), msg = ov.querySelector(".si-msg");
        bar.style.display = "block"; msg.style.color = "#444746";
        const ups = res.dups.filter(d => d.choice === "update");
        const total = res.fresh.length + ups.length;
        let done = 0, failed = [], added = 0, updated = 0;
        const step = t => { done++; fill.style.width = Math.round(done / total * 100) + "%"; msg.textContent = t; };
        const send = window.sendRequest || (typeof sendRequest === "function" ? sendRequest : null);
        const isBlocked = e => /autoris|rôle|role|lecture/i.test(String(e && e.message || ""));
        try {
            // Nouveaux styles : une ligne à la fois (3 en parallèle), comme un ajout à la main
            const queue = res.fresh.slice();
            const worker = async () => {
                while (queue.length) {
                    const d = queue.shift();
                    try { await send("CREATE", { data: d.data }, "details"); added++; }
                    catch (e) { if (isBlocked(e)) throw e; failed.push(d.data["Cust Style Ref"]); }
                    step(`Ajout des styles… ${done + 1}/${total}`);
                }
            };
            await Promise.all([worker(), worker(), worker()]);
            for (const d of ups) {
                const data = {};
                d.changes.forEach(c => { data[c.f] = d.data[c.f]; });
                try { await send("UPDATE", { data, rowIndex: d.old._rowIndex }, "details"); updated++; }
                catch (e) { if (isBlocked(e)) throw e; failed.push(d.data["Cust Style Ref"]); }
                step(`Mise à jour… ${done + 1}/${total}`);
            }
        } catch (e) {
            if (added || updated) {   // une partie est déjà enregistrée : on recharge pour éviter les doublons
                close();
                toast(`Import interrompu : ${added} ajouté${added > 1 ? "s" : ""}, ${updated} mis à jour. ${e.message}`, "error", 8000);
                if (typeof window.fetchAllData === "function") await window.fetchAllData();
                return;
            }
            msg.style.color = "#C5221F";
            msg.textContent = "Erreur : " + e.message;
            btns.forEach(b => b.disabled = false);
            return;
        }
        close();
        const parts = [];
        if (added) parts.push(`${added} style${added > 1 ? "s" : ""} ajouté${added > 1 ? "s" : ""}`);
        if (updated) parts.push(`${updated} mis à jour`);
        if (!parts.length) parts.push("Aucun style enregistré");
        toast(parts.join(", ") + (failed.length ? ` · échec pour ${failed.join(", ")}` : ""), failed.length ? "warning" : "success", 6000);
        try { if (typeof window.logActivity === "function") window.logActivity("IMPORT", "details", parts.join(", ")); } catch (_) {}
        if (typeof window.fetchAllData === "function") await window.fetchAllData();
    }

    // ── Point d'entrée ───────────────────────────────────────
    // ── Fenêtre d'instructions (avant de choisir le fichier) ──
    const KEY_INTRO = "orc_import_intro_off";
    function importableHeaders() {
        return [...targetHeaders().values()].filter(h => !APP_COLS.has(compact(h)));
    }
    async function downloadTemplate() {
        try {
            const XLSX = await waitXLSX();
            const heads = importableHeaders();
            const ws = XLSX.utils.aoa_to_sheet([heads]);
            ws["!cols"] = heads.map(h => ({ wch: Math.max(12, Math.min(28, h.length + 4)) }));
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, "Styles");
            XLSX.writeFile(wb, "ORCHESTRA_modele_styles.xlsx");
        } catch (e) { toast(e.message || "Modèle indisponible.", "error"); }
    }
    function intro(onGo) {
        css(); close();
        const ov = document.createElement("div");
        ov.id = "si-ov";
        const step = (n, t, d) => `<div class="si-step"><span class="si-num">${n}</span><div><b>${t}</b><div class="si-m">${d}</div></div></div>`;
        ov.innerHTML = `
        <div id="si-box" role="dialog" aria-modal="true" aria-labelledby="si-title" style="width:min(600px,100%)">
            <div class="si-hd">
                <div class="si-ico"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8l-6-6zm-1 7V3.5L18.5 9H13zm-4.5 9.5L7 16l1.5-1.5L10 16l3.5-3.5L15 14l-5 5-1.5-.5z"/></svg></div>
                <h2 id="si-title">Ajouter des styles depuis Excel</h2>
                <p>Les styles du Dashboard viennent de votre fichier Excel des styles. Voici comment faire.</p></div>
            <div class="si-body" style="padding-bottom:8px">
                <div class="si-steps">
                    ${step(1, "Préparez le fichier", "Une ligne par style, avec les mêmes colonnes que Details : Cust Style Ref, CTLStyleRef, Coll, Conf Total, Possible etd…")}
                    ${step(2, "Choisissez le fichier", "L'app lit les feuilles visibles et prend celle qui a le plus de styles. Les feuilles masquées sont ignorées.")}
                    ${step(3, "Tapez le client", "Il s'applique à tous les styles importés.")}
                    ${step(4, "Choisissez les styles", "Tapez quelques lettres puis Entrée, collez une liste, ou prenez toute la feuille.")}
                    ${step(5, "Vérifiez l'aperçu", "Nouveaux styles ajoutés. Styles déjà présents : choisissez Mettre à jour ou Ignorer.")}
                </div>
                <div class="si-info"><b>Colonnes jamais importées</b> (remplies par l'app, en jaune dans le fichier) : Client, PSD, Image, TP_URL, BDC_URL, SRS_Launching, Sewing_Trims, Packing_Trims, PPS_Approval, A4_Approval, PPS_Sending, Leadtime_Production, PSD_Comments.</div>
                <div class="si-info si-info-b">Une mise à jour ne remplace que les cases remplies : une case vide dans l'Excel ne vide pas la valeur de l'app.</div>
                <label class="si-chk"><input type="checkbox" id="si-off"> Ne plus afficher ces instructions</label>
            </div>
            <div class="si-ft">
                <button type="button" class="si-btn si-btn-t" data-a="tpl" style="margin-right:auto">Télécharger un modèle</button>
                <button type="button" class="si-btn si-btn-t" data-a="cancel">Annuler</button>
                <button type="button" class="si-btn si-btn-f" data-a="go">Choisir le fichier</button></div>
        </div>`;
        document.body.appendChild(ov);
        const done = () => { if (ov.querySelector("#si-off").checked) try { localStorage.setItem(KEY_INTRO, "1"); } catch (_) {} close(); };
        ov.querySelector('[data-a="tpl"]').onclick = downloadTemplate;
        ov.querySelector('[data-a="cancel"]').onclick = done;
        ov.addEventListener("click", e => { if (e.target === ov) close(); });
        const onKey = e => { if (e.key === "Escape") { close(); document.removeEventListener("keydown", onKey); } };
        document.addEventListener("keydown", onKey);
        ov.querySelector('[data-a="go"]').onclick = () => { done(); document.removeEventListener("keydown", onKey); onGo(); };
        setTimeout(() => ov.querySelector('[data-a="go"]').focus(), 50);
    }
    window.orcImportStylesHelp = () => intro(start);

    window.orcImportStyles = function () {
        let off = false;
        try { off = localStorage.getItem(KEY_INTRO) === "1"; } catch (_) {}
        if (off) start(); else intro(start);
    };
    async function start() {
        const file = await pickFile();
        if (!file) return;
        try {
            const tables = await readFile(file);
            const pick = await chooseStep(file, tables);
            if (!pick) return;
            const sub = Object.assign({}, pick.table, { rows: pick.rows, client: pick.client });
            preview(file, sub, analyse(sub, pick.client));
        } catch (e) {
            toast(e.message || "Fichier illisible.", "error", 6000);
        }
    };
    window.orcImportStylesButton = function () {
        return `<button type="button" class="dbc-import" onclick="orcImportStyles()" title="Importer des styles depuis un fichier Excel (mêmes colonnes que Details)">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/></svg>Ajouter des styles</button>`;
    };

    // ── Paramètres › Données de base (Details) ───────────────
    window.orcOpenDetails = function () {
        const nav = document.querySelector('.nav-item[data-sheet="details"]');
        if (nav) nav.click();
    };
    function settingsItem() {
        const labels = [...document.querySelectorAll(".sp-section-label")];
        const interfaceLbl = labels.find(l => /interface/i.test(l.textContent));
        if (!interfaceLbl || document.getElementById("sp-item-details")) return !!document.getElementById("sp-item-details");
        const sep = interfaceLbl.previousElementSibling && interfaceLbl.previousElementSibling.classList.contains("sp-sep") ? interfaceLbl.previousElementSibling : interfaceLbl;
        const b = document.createElement("button");
        b.className = "sp-item"; b.id = "sp-item-details";
        b.onclick = () => { if (typeof window.spClose === "function") window.spClose(); setTimeout(window.orcOpenDetails, 150); };
        b.innerHTML = `
            <div class="sp-item-icon sp-ic-purple" style="background:#E8F0FE;color:#0B57D0">
                <svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="9" y1="10" x2="9" y2="20"/></svg>
            </div>
            <div class="sp-item-body">
                <div class="sp-item-title">Données de base (Details)</div>
                <div class="sp-item-sub">Voir ou corriger les styles à la main</div>
            </div>
            <div class="sp-item-arrow"><svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg></div>`;
        sep.parentNode.insertBefore(b, sep);
        return true;
    }

    // ── Paramètres › Diviser les sets (S → T + P) : pour les styles déjà dans Details ──
    //  La ligne en S devient T (toutes ses données gardées, PSD comprise) ; une copie P est créée.
    const oldSets = () => (window.state?.data?.details || []).filter(r => SET_RX.test(String(ctlOf(r)).trim()));
    window.orcSplitOldSets = async function () {
        const list = oldSets();
        if (!list.length) { toast("Aucun style en S dans Details.", "info"); return; }
        const send = window.sendRequest || (typeof sendRequest === "function" ? sendRequest : null);
        const go = async () => {
            const L = window.orcLoader || { show() {}, update() {}, done() {}, fail() {} };
            L.show("Division des sets", `0 / ${list.length}`, 2);
            let n = 0; const failed = [];
            for (const r of list) {
                const k = ctlKey(r), m = String(r[k]).trim().match(SET_RX);
                const copy = {}; Object.keys(r).forEach(f => { if (f[0] !== "_") copy[f] = r[f]; });
                try {
                    await send("UPDATE", { data: { [k]: m[1] + "T" }, rowIndex: r._rowIndex }, "details");
                    await send("CREATE", { data: Object.assign(copy, { [k]: m[1] + "P" }) }, "details");
                } catch (e) { failed.push(String(r[k])); }
                n++; L.update("Division des sets", `${n} / ${list.length} · ${r["Cust Style Ref"] || ""}`, Math.round(n / list.length * 100));
            }
            if (failed.length) L.fail("Sets divisés en partie", "Échec : " + failed.join(", "), 5000);
            else L.done(`${list.length} set${list.length > 1 ? "s" : ""} divisé${list.length > 1 ? "s" : ""}`, "chaque set = une ligne T + une ligne P", 2500);
            try { if (typeof window.logActivity === "function") window.logActivity("SPLIT_SETS", "details", list.map(r => ctlOf(r)).join(", ")); } catch (_) {}
            if (typeof window.fetchAllData === "function") await window.fetchAllData();
            const it = document.getElementById("sp-item-sets"); if (it) it.remove();
        };
        const html = `<div style="font-size:14px;line-height:1.55;color:#444746">
            ${list.length} style${list.length > 1 ? "s" : ""} en <b>S</b> (set) dans Details. Chacun devient <b>2 lignes</b> :
            <ul style="margin:8px 0 8px 18px">${list.slice(0, 8).map(r => `<li><b>${esc(r["Cust Style Ref"] || "")}</b> · ${esc(ctlOf(r))} → ${esc(String(ctlOf(r)).replace(SET_RX, "$1T"))} + ${esc(String(ctlOf(r)).replace(SET_RX, "$1P"))}</li>`).join("")}${list.length > 8 ? `<li>+ ${list.length - 8} autre${list.length - 8 > 1 ? "s" : ""}</li>` : ""}</ul>
            La ligne T garde toutes les données (PSD, commitments…). La ligne P en est une copie : corrigez ensuite son tissu.
            Les lignes Ordering, Sample, Pre Shipment et Dispatch ne sont pas modifiées.</div>`;
        if (typeof window.orcConfirm === "function") {
            if (await window.orcConfirm({ icon: "copy", title: "Diviser les sets en T + P ?", subtitle: "Données de base (Details)", html, okText: "Diviser" })) await go();
        } else if (window.confirm(`Diviser ${list.length} set(s) en T + P ?`)) await go();
    };
    function settingsSetsItem() {
        const det = document.getElementById("sp-item-details");
        if (!det) return false;
        const has = oldSets().length;
        let b = document.getElementById("sp-item-sets");
        if (!has) { if (b) b.remove(); return true; }
        if (b) return true;
        b = document.createElement("button");
        b.className = "sp-item"; b.id = "sp-item-sets";
        b.onclick = () => { if (typeof window.spClose === "function") window.spClose(); setTimeout(window.orcSplitOldSets, 150); };
        b.innerHTML = `
            <div class="sp-item-icon" style="background:#FEF7E0;color:#B06000">
                <svg viewBox="0 0 24 24"><path d="M4 4h7v7H4zM13 13h7v7h-7z"/><path d="M15 4h5v5M9 20H4v-5"/></svg>
            </div>
            <div class="sp-item-body">
                <div class="sp-item-title">Diviser les sets (S → T + P)</div>
                <div class="sp-item-sub">${has} style${has > 1 ? "s" : ""} en S dans Details · une ligne par pièce</div>
            </div>
            <div class="sp-item-arrow"><svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg></div>`;
        det.parentNode.insertBefore(b, det.nextSibling);
        return true;
    }

    function init() {
        css();
        let n = 0;
        const t = setInterval(() => { if (settingsItem() || ++n > 60) clearInterval(t); }, 500);
        setInterval(() => { try { settingsSetsItem(); } catch (_) {} }, 1500);
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
    else init();
})();
