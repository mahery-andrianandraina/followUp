// ══════════════════════════════════════════════════════════════
//  ORCHESTRA — Dispatch : import depuis le fichier Excel
//  (UPDATED DISPATCH NOTIFICATION : une feuille par saison, E27, H27…)
//
//  1. Bouton « Importer Excel » en haut du menu Dispatch
//  2. On coche une ou plusieurs feuilles (les feuilles masquées sont ignorées)
//  3. On choisit la date du dispatch : seules les lignes de cette date sont importées
//  4. Aperçu : nouvelles lignes + doublons (« Ajouter quand même » ou « Ignorer », à chaque fois)
//  5. Enregistrement ligne par ligne (CREATE, 3 en parallèle)
//  Jamais importées (remplies par l'app) : COMMENT PDF, ATTACH, APPROVAL, APPROVAL DATE
// ══════════════════════════════════════════════════════════════
(function () {
    "use strict";

    const MENU_RX = /dispatch/i;
    const FONT = `"Google Sans","Google Sans Text",Roboto,"Segoe UI",Arial,sans-serif`;
    const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const norm = s => String(s == null ? "" : s).toLowerCase().replace(/\s+/g, " ").replace(/[^a-z0-9/ ]/g, "").trim();
    const compact = s => String(s == null ? "" : s).toLowerCase().replace(/[^a-z0-9]/g, "");
    const pad = n => String(n).padStart(2, "0");
    const toast = (m, t, d) => { if (typeof window.showToast === "function") window.showToast(m, t || "info", d || 4000); };
    const APP_COLS = new Set(["commentpdf", "attach", "attachment", "approval", "approvaldate", "piecejointe"]);
    // Noms différents dans le fichier → nom de la colonne Dispatch
    const ALIAS = { "attention of": "attention", "style": "ref co", "cust style ref": "ref co", "nr of pieces": "nr of pcs", "item sent": "item sent for" };
    const fmtDay = iso => { const d = new Date(iso + "T12:00:00"); return isNaN(d) ? iso : d.toLocaleDateString("fr-FR", { weekday: "short", day: "2-digit", month: "short", year: "numeric" }); };

    const cfgAll = () => window.SHEET_CONFIG || {};
    const isDispatch = key => { const c = cfgAll()[key] || {}; return MENU_RX.test(key || "") || MENU_RX.test(c.label || "") || MENU_RX.test(c.sheetName || ""); };
    const activeKey = () => (window.state && window.state.activeSheet) || "";

    // ── Colonnes de la feuille Dispatch ──────────────────────
    function targetHeaders(key) {
        const map = new Map();
        ((window.state && window.state.data && window.state.data[key]) || []).slice(0, 50)
            .forEach(r => Object.keys(r).forEach(k => { if (k[0] !== "_" && !map.has(norm(k))) map.set(norm(k), k); }));
        ((cfgAll()[key] || {}).cols || []).forEach(c => { if (c && c.key && !map.has(norm(c.key))) map.set(norm(c.key), c.key); });
        return map;
    }
    const findCol = (targets, rx) => { for (const [n, k] of targets) if (rx.test(n)) return k; return null; };

    function dayOf(v) {
        if (v == null || v === "") return "";
        if (v instanceof Date) {
            if (isNaN(v)) return "";
            const d = new Date(v.getTime() + 12 * 3600e3);
            return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
        }
        const t = String(v).trim();
        if (/^\d{4}-\d{2}-\d{2}T/.test(t)) { const d = new Date(t); if (!isNaN(d)) return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
        if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
        return "";
    }
    function cellText(v) {
        if (v == null) return "";
        if (v instanceof Date) return dayOf(v);
        if (typeof v === "number") return String(Math.round(v * 1e6) / 1e6);
        return String(v).trim();
    }

    // ── Lecture du fichier ───────────────────────────────────
    function waitXLSX() {
        return new Promise((res, rej) => {
            let n = 0;
            (function t() { if (typeof window.XLSX !== "undefined") return res(window.XLSX); if (++n > 50) return rej(new Error("La lecture Excel n'est pas encore prête. Réessayez dans quelques secondes.")); setTimeout(t, 200); })();
        });
    }
    function pickFile() {
        return new Promise(res => {
            const inp = document.createElement("input");
            inp.type = "file"; inp.accept = ".xlsx,.xls,.xlsm";
            inp.onchange = () => res(inp.files && inp.files[0] || null);
            inp.click();
        });
    }

    async function readFile(file, key) {
        const XLSX = await waitXLSX();
        const wb = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
        const targets = targetHeaders(key);
        const T = {
            date: findCol(targets, /^date$/) || "DATE",
            ref: findCol(targets, /^ref co$/) || findCol(targets, /^style$/) || "REF CO",
            item: findCol(targets, /^item$/) || "ITEM",
            att: findCol(targets, /^attention/) || "ATTENTION",
            color: findCol(targets, /^colou?r$/)
        };
        const meta = (wb.Workbook && wb.Workbook.Sheets) || [];
        const sheets = [];
        wb.SheetNames.forEach((name, si) => {
            if (meta[si] && meta[si].Hidden) return;                     // feuilles masquées : ignorées
            const ws = wb.Sheets[name];
            if (!ws || !ws["!ref"]) return;
            const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: false });
            for (let h = 0; h < Math.min(aoa.length, 15); h++) {
                const head = (aoa[h] || []).map(x => String(x == null ? "" : x));
                const ns = head.map(norm);
                if (!ns.includes("date") || !ns.some(x => x === "ref co" || x === "style")) continue;
                const map = [], unknown = [];
                let colorIdx = -1;
                head.forEach((x, i) => {
                    if (!x.trim()) return;
                    if (APP_COLS.has(compact(x))) return;
                    let n = norm(x); n = ALIAS[n] || n;
                    const t = targets.get(n) || (n === "ref co" ? T.ref : n === "attention" ? T.att : null);
                    if (t) map[i] = t;
                    else if (/^colou?r$/.test(n)) colorIdx = i;             // pas de colonne COLOR : ajoutée à REF CO
                    else unknown.push(x.trim());
                });
                const rows = [];
                for (let r = h + 1; r < aoa.length; r++) {
                    const line = aoa[r] || [];
                    const o = {};
                    map.forEach((t, i) => { if (!t) return; const v = t === T.date ? dayOf(line[i]) : cellText(line[i]); if (v !== "") o[t] = v; });
                    if (colorIdx >= 0 && !T.color) {
                        const c = cellText(line[colorIdx]);
                        if (c && o[T.ref] && !compact(o[T.ref]).endsWith(compact(c))) o[T.ref] = o[T.ref] + "-" + c;
                    }
                    if (!o[T.ref] && !o[T.item]) continue;
                    rows.push({ sheet: name, line: r + 1, day: o[T.date] || "", data: o });
                }
                if (rows.length) sheets.push({ name, rows, unknown, known: map.filter(Boolean).length });
                break;
            }
        });
        if (!sheets.length) throw new Error("Aucune feuille visible avec les colonnes DATE et REF CO (ou STYLE).");
        return { sheets, T };
    }

    // ── Doublons ─────────────────────────────────────────────
    function analyse(rows, key, T) {
        const keyOf = d => [compact(d[T.ref]), compact(d[T.item]), dayOf(d[T.date]) || "", compact(d[T.att])].join("|");
        const existing = new Map();
        ((window.state && window.state.data && window.state.data[key]) || []).forEach(r => {
            const k = keyOf(r); if (!existing.has(k)) existing.set(k, r);
        });
        const fresh = [], dups = [], seen = new Set();
        rows.forEach(r => {
            const k = keyOf(r.data);
            if (existing.has(k)) dups.push(Object.assign({}, r, { why: "déjà dans Dispatch", old: existing.get(k) }));
            else if (seen.has(k)) dups.push(Object.assign({}, r, { why: "en double dans le fichier" }));
            else { seen.add(k); fresh.push(r); }
        });
        return { fresh, dups };
    }

    // ── Styles propres à cet import ──────────────────────────
    function css() {
        if (typeof window.orcImportCss === "function") window.orcImportCss();
        if (document.getElementById("di-css")) return;
        const st = document.createElement("style");
        st.id = "di-css";
        st.textContent = `
        .di-sheets { display: flex; flex-wrap: wrap; gap: 8px; }
        .di-sh { display: inline-flex; align-items: center; gap: 8px; height: 40px; padding: 0 16px 0 10px; border: 1px solid #747775; border-radius: 8px; cursor: pointer; font: 500 14px ${FONT}; color: #444746; background: #fff; user-select: none; }
        .di-sh input { width: 18px; height: 18px; accent-color: #0B57D0; cursor: pointer; margin: 0; }
        .di-sh.on { background: #E8F0FE; border-color: #E8F0FE; color: #041E49; }
        .di-sh small { font: 400 12px ${FONT}; color: #5F6368; }
        .di-dates { display: flex; flex-wrap: wrap; gap: 8px; }
        .di-date { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 14px; border: 1px solid #747775; border-radius: 8px; background: #fff; cursor: pointer; font: 500 13px ${FONT}; color: #444746; }
        .di-date em { font-style: normal; font-size: 11.5px; background: #F1F3F4; color: #444746; border-radius: 10px; padding: 1px 8px; }
        .di-date.on { background: #D3E3FD; border-color: #D3E3FD; color: #041E49; }
        .di-date.on em { background: #fff; color: #0B57D0; }
        .di-other { display: flex; align-items: center; gap: 10px; margin-top: 10px; font-size: 13px; color: #444746; }
        .di-other input { height: 36px; border: 1px solid #747775; border-radius: 8px; padding: 0 10px; font: 400 14px ${FONT}; color: #1F1F1F; }
        .di-other input:focus { outline: none; border: 2px solid #0B57D0; padding: 0 9px; }
        .di-count { font-size: 13px; color: #444746; margin: 14px 0 4px; }
        .di-count b { font-weight: 500; color: #0B57D0; }
        .di-seg button.on.si-a { background: #E6F4EA; color: #137333; }
        .di-pmine { background: #E8F0FE; color: #0B57D0; }
        .di-tools { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding: 0 24px 10px; }
        .di-search { flex: 1; min-width: 220px; display: flex; align-items: center; gap: 8px; height: 40px; padding: 0 14px; border-radius: 20px; background: #F1F3F4; }
        .di-search:focus-within { background: #fff; box-shadow: 0 1px 3px rgba(60,64,67,.3); }
        .di-search svg { width: 20px; height: 20px; fill: #5F6368; flex-shrink: 0; }
        .di-search input { flex: 1; border: none !important; box-shadow: none !important; background: transparent !important; outline: none; height: 38px; padding: 0 !important; font: 400 14px ${FONT}; color: #1F1F1F; }
        .di-quick { display: flex; gap: 6px; }
        .di-qb { height: 32px; padding: 0 14px; border: 1px solid #747775; border-radius: 8px; background: #fff; color: #444746; font: 500 13px ${FONT}; cursor: pointer; }
        .di-qb:hover { background: #F1F3F4; } .di-qb[disabled] { opacity: .4; cursor: default; }
        .di-row { align-items: center; }
        .di-row .si-main { cursor: pointer; }
        .di-ck { width: 18px; height: 18px; accent-color: #0B57D0; cursor: pointer; margin: 0; flex-shrink: 0; }
        .di-row.di-off .si-main { opacity: .45; }
        .di-row.di-off .si-seg { opacity: .45; }
        .di-tag { display: inline-flex; align-items: center; height: 20px; padding: 0 8px; border-radius: 10px; background: #E6F4EA; color: #137333; font: 500 11.5px ${FONT}; margin-left: 4px; }
        #dsp-import-btn { position: relative; display: inline-flex; align-items: center; justify-content: center; width: 40px; height: 40px; padding: 0; border: none;
            border-radius: 12px; background: #107C41; cursor: pointer; flex-shrink: 0; margin-right: 8px; transition: box-shadow .15s, transform .1s; }
        #dsp-import-btn:hover { box-shadow: 0 1px 3px rgba(60,64,67,.3), 0 4px 8px 3px rgba(60,64,67,.15); }
        #dsp-import-btn:active { transform: scale(.95); }
        #dsp-import-btn:focus-visible { outline: 2px solid #0B57D0; outline-offset: 2px; }
        #dsp-import-btn svg { width: 26px; height: 26px; display: block; }
        #dsp-import-btn .up { transition: transform .2s; }
        #dsp-import-btn:hover .up { transform: translateY(-2px); }
        `;
        document.head.appendChild(st);
    }
    function close() { const o = document.getElementById("si-ov"); if (o) o.remove(); }
    const ICON_UP = '<svg viewBox="0 0 24 24"><path d="M19.35 10.04A7.49 7.49 0 0012 4C9.11 4 6.6 5.64 5.35 8.04A5.994 5.994 0 000 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96zM14 13v4h-4v-4H7l5-5 5 5h-3z"/></svg>';

    // ── Étape 1 : feuilles + date du dispatch ────────────────
    function chooseStep(file, parsed, key) {
        css(); close();
        const { sheets, T } = parsed;
        const lastDay = s => s.rows.reduce((m, r) => r.day > m ? r.day : m, "");
        const maxDay = sheets.reduce((m, s) => lastDay(s) > m ? lastDay(s) : m, "");
        const checked = new Set(sheets.filter(s => lastDay(s) === maxDay).map(s => s.name));
        const picked = new Set(maxDay ? [maxDay] : []);   // dates choisies (plusieurs possibles)
        const extra = new Set();                          // dates ajoutées avec « Autre date »

        const ov = document.createElement("div");
        ov.id = "si-ov";
        ov.innerHTML = `
        <div id="si-box" role="dialog" aria-modal="true" aria-labelledby="si-title" style="width:min(680px,100%)">
            <div class="si-hd"><div class="si-ico">${ICON_UP.replace("<svg", '<svg')}</div>
                <h2 id="si-title">Importer le Dispatch</h2><p>${esc(file.name)}</p></div>
            <div class="si-body">
                <span class="si-lbl">1. Feuilles à importer</span>
                <div class="di-sheets">${sheets.map(s => `
                    <label class="di-sh" data-s="${esc(s.name)}"><input type="checkbox"> ${esc(s.name)} <small>· dernier envoi ${lastDay(s) ? esc(fmtDay(lastDay(s))) : "—"}</small></label>`).join("")}</div>
                <span class="si-lbl" style="margin-top:18px">2. Dates du dispatch <span style="font-weight:400;color:#5F6368">· plusieurs possibles</span></span>
                <div class="di-dates"></div>
                <div class="di-other">Ajouter une autre date : <input type="date" class="di-day"></div>
                <div class="di-count"></div>
            </div>
            <div class="si-ft"><span class="si-msg"></span>
                <button type="button" class="si-btn si-btn-t" data-a="cancel">Annuler</button>
                <button type="button" class="si-btn si-btn-f" data-a="next">Suivant</button></div>
        </div>`;
        document.body.appendChild(ov);
        const msg = ov.querySelector(".si-msg"), inDay = ov.querySelector(".di-day");

        const selRows = () => sheets.filter(s => checked.has(s.name)).flatMap(s => s.rows);
        const paint = () => {
            ov.querySelectorAll(".di-sh").forEach(l => { const on = checked.has(l.dataset.s); l.classList.toggle("on", on); l.querySelector("input").checked = on; });
            const counts = {};
            selRows().forEach(r => { if (r.day) counts[r.day] = (counts[r.day] || 0) + 1; });
            const days = [...new Set(Object.keys(counts).sort().reverse().slice(0, 8).concat([...extra], [...picked]))].sort().reverse();
            ov.querySelector(".di-dates").innerHTML = days.length
                ? days.map(d => `<button type="button" class="di-date${picked.has(d) ? " on" : ""}" data-d="${d}" aria-pressed="${picked.has(d)}">${picked.has(d) ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M9 16.2L4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg>' : ""}${esc(fmtDay(d))} <em>${counts[d] || 0}</em></button>`).join("")
                : `<span class="si-note" style="margin:0">Cochez au moins une feuille.</span>`;
            ov.querySelectorAll(".di-date").forEach(b => b.onclick = () => { const d = b.dataset.d; if (picked.has(d)) picked.delete(d); else picked.add(d); paint(); });
            inDay.value = "";
            const n = selRows().filter(r => picked.has(r.day)).length;
            ov.querySelector(".di-count").innerHTML = picked.size
                ? `<b>${n}</b> ligne${n > 1 ? "s" : ""} sur ${picked.size} date${picked.size > 1 ? "s" : ""} dans ${[...checked].map(esc).join(" + ") || "—"}`
                : "Choisissez une ou plusieurs dates.";
            msg.textContent = "";
        };
        ov.querySelectorAll(".di-sh").forEach(l => l.querySelector("input").onchange = e => {
            if (e.target.checked) checked.add(l.dataset.s); else checked.delete(l.dataset.s);
            paint();
        });
        inDay.onchange = () => { if (inDay.value) { extra.add(inDay.value); picked.add(inDay.value); } paint(); };
        ov.querySelector('[data-a="cancel"]').onclick = close;
        ov.addEventListener("click", e => { if (e.target === ov) close(); });
        ov.querySelector('[data-a="next"]').onclick = () => {
            if (!checked.size) { msg.textContent = "Cochez au moins une feuille."; return; }
            if (!picked.size) { msg.textContent = "Choisissez au moins une date."; return; }
            const days = [...picked].sort();
            const rows = selRows().filter(r => picked.has(r.day)).map(r => {
                const data = Object.assign({}, r.data); data[T.date] = r.day;         // chaque ligne garde sa date d'envoi
                return Object.assign({}, r, { data });
            });
            if (!rows.length) { msg.textContent = "Aucune ligne à ces dates dans les feuilles cochées."; return; }
            preview(file, parsed, key, days, [...checked], analyse(rows, key, T));
        };
        paint();
    }

    // ── Mes styles : ceux de la base (Details, Sample, Ordering…) ──
    function myStyles() {
        const set = new Set();
        const data = (window.state && window.state.data) || {};
        Object.keys(data).forEach(k => {
            if (isDispatch(k) || !Array.isArray(data[k])) return;
            data[k].forEach(r => ["Cust Style Ref", "CTLStyleRef", "CTL Style Ref", "Style"].forEach(f => {
                const v = compact(r && r[f]);
                if (v.length >= 4) set.add(v);
            }));
        });
        return [...set];
    }
    function isMine(ref, mine) {
        const r = compact(ref);
        if (r.length < 4) return false;
        return mine.some(s => r.startsWith(s) || s.startsWith(r));
    }

    // ── Étape 2 : choix des styles + doublons ────────────────
    function preview(file, parsed, key, days, sheetNames, res) {
        const daysTxt = days.map(fmtDay).join(", ");
        const { T } = parsed;
        close();
        const unknown = [...new Set(parsed.sheets.filter(s => sheetNames.includes(s.name)).flatMap(s => s.unknown))];
        const mine = myStyles();
        const all = res.fresh.map(d => Object.assign(d, { dup: false })).concat(res.dups.map(d => Object.assign(d, { dup: true })));
        all.forEach(d => { d.mine = isMine(d.data[T.ref], mine); });
        const nMine = all.filter(d => d.mine).length;
        all.forEach(d => { d.on = nMine ? d.mine : true; });       // mes styles cochés ; si aucun reconnu, tout coché

        const ov = document.createElement("div");
        ov.id = "si-ov";
        ov.innerHTML = `
        <div id="si-box" role="dialog" aria-modal="true" aria-labelledby="si-title">
            <div class="si-hd"><h2 id="si-title">Choisir les styles à importer</h2>
                <p>Envoi${days.length > 1 ? "s" : ""} du <b style="font-weight:500;color:#1F1F1F">${esc(daysTxt)}</b> · ${sheetNames.map(esc).join(" + ")} · ${esc(file.name)}</p></div>
            <div class="si-sum">
                <span class="si-pill si-new">${all.length} ligne${all.length > 1 ? "s" : ""} ${days.length > 1 ? "à ces dates" : "ce jour-là"}</span>
                <span class="si-pill di-pmine">${nMine} de mes styles</span>
                ${res.dups.length ? `<span class="si-pill si-upd">${res.dups.length} doublon${res.dups.length > 1 ? "s" : ""}</span>` : ""}
            </div>
            <div class="si-prog"><i></i></div>
            <div class="di-tools">
                <div class="di-search"><svg viewBox="0 0 24 24"><path d="M15.5 14h-.79l-.28-.27A6.47 6.47 0 0016 9.5 6.5 6.5 0 109.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/></svg>
                    <input type="text" class="di-q" placeholder="Rechercher un style, un item, un AWB…"></div>
                <div class="di-quick">
                    <button type="button" class="di-qb" data-q="mine"${nMine ? "" : " disabled"}>Mes styles</button>
                    <button type="button" class="di-qb" data-q="all">Tout cocher</button>
                    <button type="button" class="di-qb" data-q="none">Tout décocher</button>
                </div>
            </div>
            <div class="si-body">
                ${!nMine ? `<div class="si-info si-info-b" style="margin-top:4px">Aucun style de ce jour n'est dans votre base : tout est coché. Décochez ceux qui ne sont pas à vous.</div>` : ""}
                <div class="si-list">${all.map((d, i) => `
                    <div class="si-row di-row${d.dup ? " di-dup" : ""}" data-i="${i}" data-txt="${esc((d.data[T.ref] || "") + " " + (d.data[T.item] || "") + " " + (d.data[T.att] || "") + " " + (d.data["DHL/TNT TRACKING NO."] || "") + " " + (d.data["THEME"] || "")).toLowerCase()}">
                        <input type="checkbox" class="di-ck" aria-label="Importer ${esc(d.data[T.ref] || "")}">
                        <div class="si-main"><b>${esc(d.data[T.ref] || "—")}</b>${d.mine ? ` <span class="di-tag">Mon style</span>` : ""}
                            <span class="si-m">· ${esc(d.data[T.item] || "")}${d.data[T.att] ? " · " + esc(d.data[T.att]) : ""}${d.data["THEME"] ? " · " + esc(d.data["THEME"]) : ""} ${days.length > 1 ? " · " + esc(fmtDay(d.day)) : ""} · ${esc(d.sheet)} ligne ${d.line}</span>
                            ${d.dup ? `<div class="si-chg">Doublon : ${esc(d.why)}</div>` : ""}</div>
                        ${d.dup ? `<div class="si-seg di-seg"><button type="button" class="si-a" data-c="add">Ajouter quand même</button><button type="button" class="si-i" data-c="skip">Ignorer</button></div>` : ""}
                    </div>`).join("")}</div>
                <p class="si-note">« Mon style » = style déjà présent dans votre base (Details, Sample, Ordering…). La colonne ${esc(T.date)} reçoit la date du dispatch. Non importées (remplies par l'app) : COMMENT PDF, APPROVAL, APPROVAL DATE.</p>
                ${unknown.length ? `<p class="si-note">Colonnes non reconnues, ignorées : ${unknown.map(esc).join(", ")}</p>` : ""}
            </div>
            <div class="si-ft"><span class="si-msg"></span>
                <button type="button" class="si-btn si-btn-t" data-a="back">Retour</button>
                <button type="button" class="si-btn si-btn-f" data-a="go">Importer</button></div>
        </div>`;
        document.body.appendChild(ov);

        const msg = ov.querySelector(".si-msg");
        const rowEl = i => ov.querySelector(`.di-row[data-i="${i}"]`);
        const paintRow = i => {
            const d = all[i], el = rowEl(i);
            el.classList.toggle("di-off", !d.on);
            el.querySelector(".di-ck").checked = d.on;
            if (d.dup) el.querySelectorAll(".si-seg button").forEach(b => b.classList.toggle("on", b.dataset.c === d.choice));
            if (!d.on) el.classList.remove("si-need");
        };
        const refresh = () => {
            const n = all.filter(d => d.on && (!d.dup || d.choice === "add")).length;
            const sel = all.filter(d => d.on).length;
            ov.querySelector('[data-a="go"]').textContent = n ? `Importer ${n} ligne${n > 1 ? "s" : ""}` : "Importer";
            ov.querySelector(".di-pmine").textContent = `${sel} sélectionnée${sel > 1 ? "s" : ""} · ${nMine} de mes styles`;
            msg.textContent = "";
        };
        all.forEach((d, i) => {
            paintRow(i);
            const el = rowEl(i);
            el.querySelector(".di-ck").onchange = e => { d.on = e.target.checked; paintRow(i); refresh(); };
            el.querySelector(".si-main").onclick = () => { d.on = !d.on; paintRow(i); refresh(); };
            el.querySelectorAll(".si-seg button").forEach(b => b.onclick = () => { d.choice = b.dataset.c; d.on = true; el.classList.remove("si-need"); paintRow(i); refresh(); });
        });
        const visible = () => all.map((d, i) => i).filter(i => rowEl(i).style.display !== "none");
        ov.querySelectorAll(".di-qb").forEach(b => b.onclick = () => {
            const q = b.dataset.q;
            visible().forEach(i => { all[i].on = q === "all" ? true : q === "none" ? false : all[i].mine; paintRow(i); });
            refresh();
        });
        ov.querySelector(".di-q").oninput = e => {
            const q = e.target.value.trim().toLowerCase();
            all.forEach((d, i) => { rowEl(i).style.display = !q || rowEl(i).dataset.txt.includes(q) ? "" : "none"; });
        };
        ov.querySelector('[data-a="back"]').onclick = () => chooseStep(file, parsed, key);
        ov.addEventListener("click", e => { if (e.target === ov) close(); });
        refresh();
        ov.querySelector('[data-a="go"]').onclick = async () => {
            const missing = all.map((d, i) => d.on && d.dup && !d.choice ? i : -1).filter(i => i >= 0);
            if (missing.length) {
                missing.forEach(i => { rowEl(i).style.display = ""; rowEl(i).classList.add("si-need"); });
                rowEl(missing[0]).scrollIntoView({ block: "center", behavior: "smooth" });
                msg.textContent = `Doublon${missing.length > 1 ? "s" : ""} coché${missing.length > 1 ? "s" : ""} : choisissez « Ajouter quand même » ou « Ignorer » (${missing.length}).`;
                return;
            }
            const list = all.filter(d => d.on && (!d.dup || d.choice === "add"));
            if (!list.length) { msg.textContent = "Cochez au moins un style à importer."; return; }
            // Confirmation (fenêtre Google habituelle)
            ov.style.display = "none";
            const ok = await confirmImport(list, key, days, sheetNames, T);
            if (!ok) { ov.style.display = ""; return; }
            close();
            await run(list, key, days);
        };
    }

    // ── Confirmation avant l'import ──────────────────────────
    function confirmImport(list, key, days, sheetNames, T) {
        const n = list.length;
        const mineN = list.filter(d => d.mine).length;
        const dupN = list.filter(d => d.dup).length;
        const label = (cfgAll()[key] || {}).label || key;
        const refs = [...new Set(list.map(d => d.data[T.ref]).filter(Boolean))];
        const html = `
            <div style="font-size:14px;line-height:1.6;color:#444746">
                <div style="display:grid;grid-template-columns:auto 1fr;gap:6px 14px;margin-bottom:12px">
                    <span style="color:#5F6368">Menu</span><b style="font-weight:500;color:#1F1F1F">${esc(label)}</b>
                    <span style="color:#5F6368">Date${days.length > 1 ? "s" : ""}</span><b style="font-weight:500;color:#1F1F1F">${esc(days.map(fmtDay).join(", "))}</b>
                    <span style="color:#5F6368">Feuille${sheetNames.length > 1 ? "s" : ""}</span><b style="font-weight:500;color:#1F1F1F">${esc(sheetNames.join(" + "))}</b>
                    <span style="color:#5F6368">Lignes</span><b style="font-weight:500;color:#1F1F1F">${n}${mineN ? ` · dont ${mineN} de mes styles` : ""}${dupN ? ` · ${dupN} doublon${dupN > 1 ? "s" : ""} ajouté${dupN > 1 ? "s" : ""} quand même` : ""}</b>
                </div>
                <div style="font-size:12.5px;color:#5F6368">${refs.slice(0, 8).map(esc).join(", ")}${refs.length > 8 ? ` + ${refs.length - 8} autre${refs.length - 8 > 1 ? "s" : ""}` : ""}</div>
            </div>`;
        if (typeof window.orcConfirm === "function") {
            return window.orcConfirm({ icon: "addCircle", title: `Importer ${n} ligne${n > 1 ? "s" : ""} ?`,
                subtitle: esc(label + " · Excel"), html, okText: "Importer", okIcon: "check", width: 500 });
        }
        return Promise.resolve(window.confirm(`Importer ${n} ligne(s) dans ${label} ?`));
    }

    // ── Enregistrement (carte de l'opération : anneau Google + barre + coche) ──
    async function run(list, key, days) {
        const L = window.orcLoader || { show() {}, update() {}, done() {}, fail() {}, hide() {} };
        const send = window.sendRequest || (typeof sendRequest === "function" ? sendRequest : null);
        const isBlocked = e => /autoris|rôle|role|lecture|maintenance/i.test(String(e && e.message || ""));
        const total = list.length;
        let done = 0, added = 0; const failed = [];
        L.show("Import du Dispatch", `0 / ${total} ligne${total > 1 ? "s" : ""}`, 2);
        const queue = list.slice();
        try {
            const worker = async () => {
                while (queue.length) {
                    const d = queue.shift();
                    try { await send("CREATE", { data: d.data }, key); added++; }
                    catch (e) { if (isBlocked(e)) throw e; failed.push(d.data["REF CO"] || ("ligne " + d.line)); }
                    done++;
                    L.update("Import du Dispatch", `${done} / ${total} ligne${total > 1 ? "s" : ""} · ${d.data["REF CO"] || ""}`, Math.round(done / total * 100));
                }
            };
            await Promise.all([worker(), worker(), worker()]);
        } catch (e) {
            if (added) {
                L.fail("Import interrompu", `${added} ligne${added > 1 ? "s" : ""} ajoutée${added > 1 ? "s" : ""} · ${e.message}`, 4000);
                if (typeof window.fetchAllData === "function") await window.fetchAllData();
            } else {
                L.fail("Import impossible", e.message || String(e), 4000);
            }
            return;
        }
        const dTxt = `envoi${days.length > 1 ? "s" : ""} du ${days.map(fmtDay).join(", ")}`;
        const txt = `${added} ligne${added > 1 ? "s" : ""} ajoutée${added > 1 ? "s" : ""}`;
        if (failed.length && !added) L.fail("Aucune ligne ajoutée", `Échec pour ${failed.join(", ")}`, 5000);
        else if (failed.length) L.done(txt, `Échec pour ${failed.slice(0, 4).join(", ")}${failed.length > 4 ? "…" : ""}`, 3500);
        else L.done(txt, dTxt, 1800);
        try { if (typeof window.logActivity === "function") window.logActivity("IMPORT", key, `${txt} (${dTxt})`); } catch (_) {}
        if (typeof window.fetchAllData === "function") await window.fetchAllData();
    }

    // ── Point d'entrée ───────────────────────────────────────
    // ── Point d'entrée : fenêtre de confirmation au clic sur le bouton ──
    const XLS_PATH = "M19 3H5a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2V5a2 2 0 00-2-2zm-9 14H6v-2h4v2zm0-4H6v-2h4v2zm0-4H6V7h4v2zm8 8h-6v-2h6v2zm0-4h-6v-2h6v2zm0-4h-6V7h6v2z";
    async function openFile(key) {
        const file = await pickFile();
        if (!file) return;
        try { chooseStep(file, await readFile(file, key), key); }
        catch (e) { toast(e.message || String(e), "error", 6000); }
    }
    function start() {
        const key = activeKey();
        if (!isDispatch(key)) return;
        if (typeof window.orcDialog !== "function") { openFile(key); return; }
        const label = (cfgAll()[key] || {}).label || key;
        const step = (n, t, d) => `<div style="display:flex;gap:12px;align-items:flex-start;margin:0 0 10px">
            <span style="flex-shrink:0;width:24px;height:24px;border-radius:50%;background:#E8F0FE;color:#0B57D0;font:500 12px/24px 'Google Sans',Roboto,Arial,sans-serif;text-align:center">${n}</span>
            <div><div style="font-weight:500;color:#1F1F1F">${t}</div><div style="font-size:13px;color:#5F6368">${d}</div></div></div>`;
        window.orcDialog({
            id: "dsp-imp-intro",
            icon: XLS_PATH,
            title: "Importer un fichier Excel ?",
            subtitle: esc(label) + " · ajout de lignes",
            width: 480,
            body: `<div style="font-size:14px;line-height:1.5;color:#444746">
                ${step(1, "Choisir le fichier", "Le fichier Excel du Dispatch (UPDATED DISPATCH NOTIFICATION)")}
                ${step(2, "Cocher les feuilles et les dates", "Une ou plusieurs feuilles, une ou plusieurs dates d'envoi")}
                ${step(3, "Choisir les styles", "Vos styles sont cochés d'office ; les doublons vous sont demandés")}
                ${step(4, "Confirmer l'import", "Rien n'est enregistré avant votre confirmation finale")}
            </div>`,
            actions: [
                { label: "Annuler", kind: "text", onClick: ctx => ctx.close() },
                { label: "Choisir le fichier", kind: "fill", icon: "arrow", onClick: ctx => { ctx.close(); openFile(key); } }
            ]
        });
    }
    window.orcImportDispatch = start;

    // ── Bouton en haut du menu Dispatch ──────────────────────
    function button() {
        const st = window.state;
        const show = !!(st && st.activeView === "sheet" && isDispatch(st.activeSheet));
        let b = document.getElementById("dsp-import-btn");
        if (!show) { if (b) b.style.display = "none"; return; }
        if (!b) {
            const bar = document.querySelector(".table-controls");
            if (!bar) return;
            css();
            b = document.createElement("button");
            b.id = "dsp-import-btn"; b.type = "button";
            b.setAttribute("aria-label", "Importer Excel");
            b.dataset.tip = "Importer Excel";
            // Feuille Excel (grille blanche) + flèche d'envoi
            b.innerHTML = `<svg viewBox="0 0 26 26" aria-hidden="true">
                <rect x="3" y="5" width="15" height="17" rx="2" fill="#fff"/>
                <g stroke="#107C41" stroke-width="1.3"><path d="M3 10.5h15M3 16h15M9 5v17"/></g>
                <g class="up"><circle cx="19.5" cy="7" r="5.5" fill="#fff"/><path d="M19.5 10V4.2M17 6.5l2.5-2.5 2.5 2.5" fill="none" stroke="#107C41" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></g>
            </svg>`;
            b.onclick = start;
            if (typeof window.orcIconTip === "function") window.orcIconTip(b);
            const scan = document.getElementById("awb-scan-btn");
            if (scan && scan.parentNode === bar) bar.insertBefore(b, scan.nextSibling); else bar.insertBefore(b, bar.firstChild);
        }
        b.style.display = "";
    }
    function hook() {
        if (typeof window.renderTable !== "function" || window.renderTable._dspImp) return;
        const orig = window.renderTable;
        const w = function () { const r = orig.apply(this, arguments); try { button(); } catch (_) {} return r; };
        Object.keys(orig).forEach(k => { w[k] = orig[k]; });
        w._dspImp = true;
        window.renderTable = w;
    }
    function init() { hook(); button(); setInterval(() => { hook(); button(); }, 1500); }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
