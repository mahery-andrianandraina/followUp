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
        #dsp-import-btn { display: inline-flex; align-items: center; gap: 8px; height: 36px; padding: 0 18px 0 14px; border: none; border-radius: 18px; background: #0B57D0; color: #fff; font: 500 14px ${FONT}; cursor: pointer; white-space: nowrap; margin-right: 8px; }
        #dsp-import-btn:hover { background: #0A4DB8; box-shadow: 0 1px 3px rgba(60,64,67,.3); }
        #dsp-import-btn svg { width: 18px; height: 18px; fill: currentColor; }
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
        let day = maxDay;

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
                <span class="si-lbl" style="margin-top:18px">2. Date du dispatch</span>
                <div class="di-dates"></div>
                <div class="di-other">Autre date : <input type="date" class="di-day"></div>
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
            const days = Object.keys(counts).sort().reverse().slice(0, 8);
            ov.querySelector(".di-dates").innerHTML = days.length
                ? days.map(d => `<button type="button" class="di-date${d === day ? " on" : ""}" data-d="${d}">${esc(fmtDay(d))} <em>${counts[d]}</em></button>`).join("")
                : `<span class="si-note" style="margin:0">Cochez au moins une feuille.</span>`;
            ov.querySelectorAll(".di-date").forEach(b => b.onclick = () => { day = b.dataset.d; paint(); });
            inDay.value = day || "";
            const n = selRows().filter(r => r.day === day).length;
            ov.querySelector(".di-count").innerHTML = day
                ? `<b>${n}</b> ligne${n > 1 ? "s" : ""} envoyée${n > 1 ? "s" : ""} le ${esc(fmtDay(day))} dans ${[...checked].map(esc).join(" + ") || "—"}`
                : "";
            msg.textContent = "";
        };
        ov.querySelectorAll(".di-sh").forEach(l => l.querySelector("input").onchange = e => {
            if (e.target.checked) checked.add(l.dataset.s); else checked.delete(l.dataset.s);
            paint();
        });
        inDay.onchange = () => { day = inDay.value; paint(); };
        ov.querySelector('[data-a="cancel"]').onclick = close;
        ov.addEventListener("click", e => { if (e.target === ov) close(); });
        ov.querySelector('[data-a="next"]').onclick = () => {
            if (!checked.size) { msg.textContent = "Cochez au moins une feuille."; return; }
            if (!day) { msg.textContent = "Choisissez la date du dispatch."; return; }
            const rows = selRows().filter(r => r.day === day).map(r => {
                const data = Object.assign({}, r.data); data[T.date] = day;           // même date pour toutes les lignes
                return Object.assign({}, r, { data });
            });
            if (!rows.length) { msg.textContent = "Aucune ligne à cette date dans les feuilles cochées."; return; }
            preview(file, parsed, key, day, [...checked], analyse(rows, key, T));
        };
        paint();
    }

    // ── Étape 2 : aperçu + doublons ──────────────────────────
    function preview(file, parsed, key, day, sheetNames, res) {
        const { T } = parsed;
        close();
        const unknown = [...new Set(parsed.sheets.filter(s => sheetNames.includes(s.name)).flatMap(s => s.unknown))];
        const line = d => `<b>${esc(d.data[T.ref] || "—")}</b> <span class="si-m">· ${esc(d.data[T.item] || "")}${d.data[T.att] ? " · " + esc(d.data[T.att]) : ""}${d.data["DHL/TNT TRACKING NO."] ? " · " + esc(d.data["DHL/TNT TRACKING NO."]) : ""} · ${esc(d.sheet)} ligne ${d.line}</span>`;
        const ov = document.createElement("div");
        ov.id = "si-ov";
        ov.innerHTML = `
        <div id="si-box" role="dialog" aria-modal="true" aria-labelledby="si-title">
            <div class="si-hd"><h2 id="si-title">Importer le Dispatch</h2>
                <p>Envoi du <b style="font-weight:500;color:#1F1F1F">${esc(fmtDay(day))}</b> · ${sheetNames.map(esc).join(" + ")} · ${esc(file.name)}</p></div>
            <div class="si-sum">
                <span class="si-pill si-new">${res.fresh.length} nouvelle${res.fresh.length > 1 ? "s" : ""} ligne${res.fresh.length > 1 ? "s" : ""}</span>
                ${res.dups.length ? `<span class="si-pill si-upd">${res.dups.length} doublon${res.dups.length > 1 ? "s" : ""}</span>` : ""}
            </div>
            <div class="si-prog"><i></i></div>
            <div class="si-body">
                ${res.dups.length ? `
                <div class="si-sec">Doublons : que faire ?<span class="si-sp"></span>
                    <button type="button" class="si-link" data-all="add">Tout ajouter</button><button type="button" class="si-link" data-all="skip">Tout ignorer</button></div>
                <div class="si-list">${res.dups.map((d, i) => `
                    <div class="si-row" data-i="${i}">
                        <div class="si-main">${line(d)}<div class="si-chg">${esc(d.why)}</div></div>
                        <div class="si-seg di-seg"><button type="button" class="si-a" data-c="add">Ajouter quand même</button><button type="button" class="si-i" data-c="skip">Ignorer</button></div>
                    </div>`).join("")}</div>` : ""}
                ${res.fresh.length ? `
                <div class="si-sec">Nouvelles lignes</div>
                <div class="si-list">${res.fresh.map(d => `<div class="si-row"><div class="si-main">${line(d)}</div></div>`).join("")}</div>` : ""}
                <p class="si-note">La colonne ${esc(T.date)} reçoit la date du dispatch. Non importées (remplies par l'app) : COMMENT PDF, APPROVAL, APPROVAL DATE.</p>
                ${unknown.length ? `<p class="si-note">Colonnes non reconnues, ignorées : ${unknown.map(esc).join(", ")}</p>` : ""}
            </div>
            <div class="si-ft"><span class="si-msg"></span>
                <button type="button" class="si-btn si-btn-t" data-a="back">Retour</button>
                <button type="button" class="si-btn si-btn-f" data-a="go">Importer</button></div>
        </div>`;
        document.body.appendChild(ov);

        const msg = ov.querySelector(".si-msg");
        const refresh = () => {
            const n = res.fresh.length + res.dups.filter(d => d.choice === "add").length;
            const go = ov.querySelector('[data-a="go"]');
            go.textContent = n ? `Importer ${n} ligne${n > 1 ? "s" : ""}` : "Importer";
            msg.textContent = "";
        };
        const setChoice = (i, c) => {
            res.dups[i].choice = c;
            const row = ov.querySelector(`.si-row[data-i="${i}"]`);
            row.classList.remove("si-need");
            row.querySelectorAll(".si-seg button").forEach(b => b.classList.toggle("on", b.dataset.c === c));
            refresh();
        };
        ov.querySelectorAll(".si-row[data-i] .si-seg button").forEach(b => b.onclick = () => setChoice(+b.closest(".si-row").dataset.i, b.dataset.c));
        ov.querySelectorAll("[data-all]").forEach(b => b.onclick = () => res.dups.forEach((_, i) => setChoice(i, b.dataset.all)));
        ov.querySelector('[data-a="back"]').onclick = () => chooseStep(file, parsed, key);
        ov.addEventListener("click", e => { if (e.target === ov) close(); });
        refresh();
        ov.querySelector('[data-a="go"]').onclick = async () => {
            const missing = res.dups.map((d, i) => d.choice ? -1 : i).filter(i => i >= 0);
            if (missing.length) {
                missing.forEach(i => ov.querySelector(`.si-row[data-i="${i}"]`).classList.add("si-need"));
                ov.querySelector(`.si-row[data-i="${missing[0]}"]`).scrollIntoView({ block: "center", behavior: "smooth" });
                msg.textContent = `Choisissez « Ajouter quand même » ou « Ignorer » pour ${missing.length} doublon${missing.length > 1 ? "s" : ""}.`;
                return;
            }
            const list = res.fresh.concat(res.dups.filter(d => d.choice === "add"));
            if (!list.length) { close(); toast("Rien à importer.", "info"); return; }
            await run(ov, list, key, day);
        };
    }

    // ── Enregistrement ───────────────────────────────────────
    async function run(ov, list, key, day) {
        const btns = ov.querySelectorAll(".si-btn, .si-link, .si-seg button");
        btns.forEach(b => b.disabled = true);
        const bar = ov.querySelector(".si-prog"), fill = bar.querySelector("i"), msg = ov.querySelector(".si-msg");
        bar.style.display = "block"; msg.style.color = "#444746";
        const send = window.sendRequest || (typeof sendRequest === "function" ? sendRequest : null);
        const isBlocked = e => /autoris|rôle|role|lecture|maintenance/i.test(String(e && e.message || ""));
        let done = 0, added = 0; const failed = [];
        const queue = list.slice();
        try {
            const worker = async () => {
                while (queue.length) {
                    const d = queue.shift();
                    try { await send("CREATE", { data: d.data }, key); added++; }
                    catch (e) { if (isBlocked(e)) throw e; failed.push(d.data["REF CO"] || ("ligne " + d.line)); }
                    done++; fill.style.width = Math.round(done / list.length * 100) + "%";
                    msg.textContent = `Ajout des lignes… ${done}/${list.length}`;
                }
            };
            await Promise.all([worker(), worker(), worker()]);
        } catch (e) {
            if (added) {
                close(); toast(`Import interrompu : ${added} ligne${added > 1 ? "s" : ""} ajoutée${added > 1 ? "s" : ""}. ${e.message}`, "error", 8000);
                if (typeof window.fetchAllData === "function") await window.fetchAllData();
                return;
            }
            msg.style.color = "#C5221F"; msg.textContent = "Erreur : " + e.message;
            btns.forEach(b => b.disabled = false);
            return;
        }
        close();
        const txt = `${added} ligne${added > 1 ? "s" : ""} ajoutée${added > 1 ? "s" : ""} (envoi du ${fmtDay(day)})`;
        toast(txt + (failed.length ? ` · échec pour ${failed.join(", ")}` : ""), failed.length ? "warning" : "success", 6000);
        try { if (typeof window.logActivity === "function") window.logActivity("IMPORT", key, txt); } catch (_) {}
        if (typeof window.fetchAllData === "function") await window.fetchAllData();
    }

    // ── Point d'entrée ───────────────────────────────────────
    async function start() {
        const key = activeKey();
        if (!isDispatch(key)) return;
        const file = await pickFile();
        if (!file) return;
        try { chooseStep(file, await readFile(file, key), key); }
        catch (e) { toast(e.message || String(e), "error", 6000); }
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
            b.title = "Ajouter les lignes d'un envoi depuis le fichier Excel du Dispatch";
            b.innerHTML = ICON_UP + "Importer Excel";
            b.onclick = start;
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
