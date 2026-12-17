// ══════════════════════════════════════════════════════════════
//  ORCHESTRA — Lien Sample / Pre Shipment ⇄ Dispatch
//
//  1. Sample ou Pre Shipment : dès qu'un AWB est saisi, une ligne Dispatch est créée
//     (ou mise à jour si l'AWB / la date change ensuite : pas de doublon).
//       REF CO = Description + Couleur · DATE = Sending Date / PSS Sending (sinon aujourd'hui)
//       ITEM = Type du sample / « PSS » · SIZE · SEASON · THEME (Details) · AWB
//       DESTINATION = Destination (Pre Shipment) ou déduite des Remarks (Sample : Mauritius par défaut)
//       ATTENTION   = Mauritius → SWASTI · Arras → BRIGITTE · Headquarters → MELISSA
//  2. Dispatch → Sample / Pre Shipment :
//       • APPROVAL du client recopié dans la colonne Approval de la ligne liée (même AWB + même style)
//       • Ligne ajoutée dans Dispatch (import Excel ou à la main) : l'AWB et la date remplissent
//         la ligne Sample / Pre Shipment correspondante si son AWB est encore vide.
//  3. Sets (même nom, numéros CTL différents, ex. ORB14261T / ORB14261P) :
//     colonne CTL dans Dispatch, remplie par l'app (« ORB14261T, ORB14261P » si même colis).
//     Les liens se font par numéro CTL ; le nom (REF CO) ne sert que si le CTL manque.
//  Les écritures faites ici ne relancent pas la synchronisation (pas de boucle).
// ══════════════════════════════════════════════════════════════
(function () {
    "use strict";

    const SRC = ["sample", "preship"];
    const ATTN = { MAURITIUS: "SWASTI", ARRAS: "BRIGITTE", HEADQUARTERS: "MELISSA" };
    const compact = v => String(v == null ? "" : v).toUpperCase().replace(/[^A-Z0-9]/g, "");
    const digits = v => (String(v == null ? "" : v).match(/\d{8,}/g) || []).join(",");
    const pad = n => String(n).padStart(2, "0");
    const toast = (m, t) => { if (typeof window.showToast === "function") window.showToast(m, t || "info", 3500); };

    const st = () => window.state || {};
    const cfgAll = () => window.SHEET_CONFIG || {};
    const rowsOf = k => (st().data && Array.isArray(st().data[k])) ? st().data[k] : [];
    function dispatchKey() {
        return Object.keys(st().data || {}).find(k => {
            const c = cfgAll()[k] || {};
            return Array.isArray(st().data[k]) && (/dispatch/i.test(k) || /dispatch/i.test(c.label || "") || /dispatch/i.test(c.sheetName || ""));
        }) || null;
    }
    const srcKeyOf = k => {
        if (!k) return null;
        if (k === "sample") return "sample";
        if (k === "preship" || k === "preShipment" || /^pre\s*shipment$/i.test(k)) return "preship";
        const c = cfgAll()[k] || {};
        if (/^pre\s*shipment$/i.test(c.label || c.sheetName || "")) return "preship";
        return null;
    };

    // ── Colonnes (trouvées par leur nom) ─────────────────────
    function keysOf(k) {
        const set = new Set();
        ((cfgAll()[k] || {}).cols || []).forEach(c => c && c.key && set.add(c.key));
        rowsOf(k).slice(0, 30).forEach(r => Object.keys(r).forEach(x => { if (x[0] !== "_") set.add(x); }));
        return [...set];
    }
    const find = (keys, rx) => keys.find(x => rx.test(String(x).trim())) || null;
    function srcCols(k) {
        const K = keysOf(k), kind = srcKeyOf(k);
        return {
            awb: find(K, /^awb$/i) || find(K, /awb|tracking/i),
            date: kind === "preship" ? (find(K, /^pss\s*sending$/i) || find(K, /sending/i)) : (find(K, /^sending\s*date$/i) || find(K, /sending/i)),
            name: find(K, /^description$/i), style: find(K, /^style$/i), color: find(K, /^colou?r$/i),
            type: find(K, /^type$/i), size: find(K, /^size$/i), season: find(K, /^saison$|^season$/i),
            dest: find(K, /^destination$/i), remarks: find(K, /^remarks?$|^comments?$/i), ap: find(K, /^approval$/i)
        };
    }
    function dspCols(k) {
        const K = keysOf(k);
        return {
            att: find(K, /^attention/i), dest: find(K, /^destination$/i), date: find(K, /^date$/i), season: find(K, /^season$/i),
            theme: find(K, /^theme$/i), ref: find(K, /^ref\s*co$/i), pcs: find(K, /^nr\.?\s*of\s*pcs/i), size: find(K, /^size$/i),
            awb: find(K, /tracking|awb/i), sentFor: find(K, /^item\s*sent\s*for$/i), item: find(K, /^item$/i),
            ap: K.find(x => /approv/i.test(x) && !/date|file|pdf|attach|comment/i.test(x)) || null,
            apDate: K.find(x => /approv/i.test(x) && /date/i.test(x)) || null,
            ctl: find(K, /^ctl$/i)
        };
    }
    const ctlList = v => String(v == null ? "" : v).split(/[,;\s]+/).map(compact).filter(Boolean);

    // Colonne CTL : ajoutée au menu Dispatch (affichage) et créée dans la feuille au besoin
    function ensureCtlCol(dk) {
        const cfg = cfgAll()[dk];
        if (cfg && Array.isArray(cfg.cols) && !cfg.cols.some(c => /^ctl$/i.test(c.key))) {
            const i = cfg.cols.findIndex(c => /^ref\s*co$/i.test(c.key));
            cfg.cols.splice(i >= 0 ? i + 1 : cfg.cols.length, 0, { key: "CTL", label: "CTL", type: "text" });
        }
    }
    let _hdrDone = false;
    async function ensureCtlHeader(dk) {
        if (_hdrDone) return true;
        const rs = rowsOf(dk);
        if (rs.some(r => Object.prototype.hasOwnProperty.call(r, "CTL"))) { _hdrDone = true; return true; }
        const first = rs.find(r => r._rowIndex >= 2);
        if (!first) return false;
        try {
            await raw("CREATE_OR_UPDATE_FIELD", { colKey: "CTL", rowIndex: first._rowIndex, value: "" }, dk);
            rs.forEach(r => { if (!("CTL" in r)) r.CTL = ""; });
            _hdrDone = true; return true;
        } catch (e) { console.warn("[Dispatch sync] colonne CTL", e); return false; }
    }

    function dayOf(v) {
        if (v == null || v === "") return "";
        const t = String(v).trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
        const d = new Date(t);
        if (isNaN(d)) return "";
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    }
    const today = () => dayOf(new Date().toISOString());

    // ── Instantané des valeurs (pour voir ce qui a changé : l'app modifie la ligne avant l'envoi) ──
    const SNAP = new WeakMap();
    function snapRow(k, r) {
        const kind = srcKeyOf(k);
        if (kind) { const c = srcCols(k); SNAP.set(r, { awb: String(r[c.awb] || ""), date: String(r[c.date] || "") }); }
        else { const c = dspCols(k); SNAP.set(r, { ap: String(c.ap ? r[c.ap] || "" : "") }); }
    }
    function snapAll() {
        const keys = SRC.filter(k => rowsOf(k).length).concat(dispatchKey() || []);
        keys.forEach(k => rowsOf(k).forEach(r => { if (!SNAP.has(r)) snapRow(k, r); }));
    }

    // ── Envoi direct (sans repasser par la synchronisation) ──
    let ORIG = null;
    const raw = (action, payload, sheet) => (ORIG || window.sendRequest)(action, payload, sheet);

    // ── 1. Sample / Pre Shipment → Dispatch ──────────────────
    function destOf(kind, r, c) {
        let d = c.dest ? String(r[c.dest] || "").trim().toUpperCase() : "";
        if (!d) {
            const txt = String(c.remarks ? r[c.remarks] || "" : "").toUpperCase();
            d = /ARRAS/.test(txt) ? "ARRAS" : /HEAD\s*QUARTER|\bHQ\b|SIEGE|SIÈGE/.test(txt) ? "HEADQUARTERS" : "MAURITIUS";
        }
        if (/^HEAD/.test(d)) d = "HEADQUARTERS";
        return d;
    }
    function themeOf(name) {
        const det = rowsOf("details").find(x => compact(x["Cust Style Ref"]) === compact(name));
        return det ? (det.Theme || det.THEME || "") : "";
    }
    function dispatchData(kind, r, c, D) {
        const name = String(r[c.name] || r[c.style] || "").trim();
        const color = c.color ? String(r[c.color] || "").trim() : "";
        const ref = name + (color && !compact(name).endsWith(compact(color)) ? "-" + color : "");
        const dest = destOf(kind, r, c);
        const item = kind === "preship" ? "PSS" : String(r[c.type] || "SAMPLE").trim().toUpperCase();
        const o = {};
        const put = (col, v) => { if (col) o[col] = v; };
        put(D.att, ATTN[dest] || "");
        put(D.dest, dest);
        put(D.date, dayOf(r[c.date]) || today());
        put(D.season, c.season ? String(r[c.season] || "") : "");
        put(D.theme, themeOf(name));
        put(D.ref, ref);
        put(D.size, c.size ? String(r[c.size] || "") : "");
        put(D.awb, String(r[c.awb] || "").trim());
        put(D.sentFor, /test/i.test(item) ? "FOR TESTING" : "FOR APPROVAL");
        put(D.item, item);
        o.CTL = String(r[c.style] || "").trim();
        return o;
    }
    // Ligne Dispatch liée : même AWB (chiffres) + REF CO qui commence par le style (+ même ITEM pour PSS)
    function findDispatch(dk, D, awbDigits, name, kind, ctl) {
        if (!awbDigits) return null;
        const n = compact(name), c = compact(ctl);
        return rowsOf(dk).find(x => {
            if (!digits(x[D.awb]).split(",").some(a => a && awbDigits.split(",").includes(a))) return false;
            const list = ctlList(x.CTL);
            if (c && list.length && !list.includes(c)) {
                // même colis, autre pièce du même set : on rattache (la CTL sera complétée)
                if (!(n && compact(x[D.ref]).startsWith(n))) return false;
            } else if (n && !compact(x[D.ref]).startsWith(n)) return false;
            if (kind === "preship" && D.item && !/PSS/i.test(String(x[D.item] || ""))) return false;
            return true;
        }) || null;
    }
    async function pushToDispatch(k, r, prev) {
        const dk = dispatchKey();
        if (!dk) return;
        const kind = srcKeyOf(k), c = srcCols(k), D = dspCols(dk);
        if (!c.awb || !D.ref) return;
        const awb = String(r[c.awb] || "").trim();
        const date = String(r[c.date] || "");
        if (!awb) return;                                                   // déclencheur : AWB rempli
        if (prev && prev.awb === awb && prev.date === date) return;         // rien de changé pour Dispatch
        const name = String(r[c.name] || r[c.style] || "").trim();
        const ctl = String(r[c.style] || "").trim();
        ensureCtlCol(dk);
        const hasHdr = await ensureCtlHeader(dk);
        const target = findDispatch(dk, D, digits(prev && prev.awb) || digits(awb), name, kind, ctl) ||
                       findDispatch(dk, D, digits(awb), name, kind, ctl);
        const data = dispatchData(kind, r, c, D);
        if (!hasHdr) delete data.CTL;
        try {
            if (target) {
                const upd = {};
                [D.awb, D.date].forEach(col => { if (col && String(target[col] || "") !== String(data[col] || "")) upd[col] = data[col]; });
                if (hasHdr && ctl && !ctlList(target.CTL).includes(compact(ctl)))
                    upd.CTL = [String(target.CTL || "").trim(), ctl].filter(Boolean).join(", ");
                if (!Object.keys(upd).length) return;
                await raw("UPDATE", { data: upd, rowIndex: target._rowIndex }, dk);
                Object.assign(target, upd);
                toast(`Dispatch mis à jour : ${data[D.ref] || name}`, "success");
            } else {
                await raw("CREATE", { data }, dk);
                const rows = rowsOf(dk);
                const next = rows.reduce((m, x) => Math.max(m, x._rowIndex || 0), 1) + 1;
                const nr = Object.assign({ _rowIndex: next }, data);
                rows.push(nr); snapRow(dk, nr);
                toast(`Ajouté dans Dispatch : ${data[D.ref] || name} · ${data[D.item] || ""}`, "success");
            }
            if (st().activeSheet === dk && typeof window.applyFilters === "function") window.applyFilters();
        } catch (e) { console.warn("[Dispatch sync]", e); toast("Dispatch non mis à jour : " + (e.message || e), "error"); }
    }

    // ── 2. Dispatch → Sample / Pre Shipment ──────────────────
    function linkedSource(dk, D, d) {
        const out = [];
        const a = digits(d[D.awb]); if (!a) return out;
        const ref = compact(d[D.ref]);
        const list = ctlList(d.CTL);
        SRC.forEach(k => {
            const c = srcCols(k); if (!c.awb) return;
            rowsOf(k).forEach(r => {
                const ra = digits(r[c.awb]);
                if (!ra || !ra.split(",").some(x => a.split(",").includes(x))) return;
                const st = compact(r[c.style]);
                if (list.length && st) { if (!list.includes(st) && !list.includes(st.replace(/[TP]$/, "S"))) return; }
                else { const n = compact(r[c.name] || r[c.style]); if (n && ref && !ref.startsWith(n)) return; }
                out.push({ k, r, c });
            });
        });
        return out;
    }
    async function approvalToSource(dk, d) {
        const D = dspCols(dk); if (!D.ap) return;
        const v = String(d[D.ap] || "").trim(); if (!v) return;
        for (const t of linkedSource(dk, D, d)) {
            if (!t.c.ap || String(t.r[t.c.ap] || "").trim() === v) continue;
            try {
                await raw("UPDATE", { data: { [t.c.ap]: v }, rowIndex: t.r._rowIndex }, t.k);
                t.r[t.c.ap] = v;
                toast(`Approval recopié dans ${t.k === "sample" ? "Sample" : "Pre Shipment"} : ${v}`, "success");
            } catch (e) { console.warn("[Dispatch sync] approval", e); }
        }
    }
    // Nouvelle ligne Dispatch → remplit l'AWB (et la date) de la ligne Sample / PSS correspondante si vide
    async function fillSourceFrom(dk, d) {
        const D = dspCols(dk);
        const awb = String(d[D.awb] || "").trim(); if (!awb || !D.ref) return;
        const ref = compact(d[D.ref]), item = compact(d[D.item]);
        const kind = /PSS/.test(item) ? "preship" : "sample";
        const c = srcCols(kind); if (!c.awb) return;
        let cand = rowsOf(kind).filter(r => {
            if (String(r[c.awb] || "").trim()) return false;
            const lst = ctlList(d.CTL);
            if (lst.length && compact(r[c.style])) { if (!lst.includes(compact(r[c.style]))) return false; }
            else { const n = compact(r[c.name] || r[c.style]); if (!n || !ref.startsWith(n)) return false; }
            if (kind === "sample" && c.type && item && compact(r[c.type]) !== item) return false;
            return true;
        });
        const withColor = cand.filter(r => c.color && compact(r[c.color]) && ref.endsWith(compact(r[c.color])));
        if (withColor.length) cand = withColor;
        if (!cand.length) return;
        const date = dayOf(d[D.date]);
        for (const r of cand) {
            const upd = { [c.awb]: awb };
            if (c.date && date && !String(r[c.date] || "").trim()) upd[c.date] = date;
            try {
                await raw("UPDATE", { data: upd, rowIndex: r._rowIndex }, kind);
                Object.assign(r, upd); snapRow(kind, r);
            } catch (e) { console.warn("[Dispatch sync] fill", e); }
        }
        toast(`AWB recopié dans ${kind === "sample" ? "Sample" : "Pre Shipment"} : ${d[D.ref]} (${cand.length})`, "success");
    }

    // ── Colonne CTL des lignes Dispatch déjà là (import Excel, historique) ──
    //  Même AWB qu'une ligne Sample / Pre Shipment du même style → on écrit son numéro CTL.
    let _recDone = null;
    async function reconcileCtl() {
        const dk = dispatchKey(); if (!dk) return;
        const rs = rowsOf(dk);
        if (_recDone === rs) return; _recDone = rs;
        ensureCtlCol(dk);
        const D = dspCols(dk); if (!D.awb || !D.ref) return;
        const todo = [];
        rs.forEach(d => {
            if (ctlList(d.CTL).length) return;
            const a = digits(d[D.awb]); if (!a) return;
            const ref = compact(d[D.ref]), found = new Set();
            SRC.forEach(k => {
                const c = srcCols(k); if (!c.awb || !c.style) return;
                rowsOf(k).forEach(r => {
                    const ra = digits(r[c.awb]);
                    if (!ra || !ra.split(",").some(x => a.split(",").includes(x))) return;
                    const n = compact(r[c.name]);
                    if (n && !ref.startsWith(n)) return;
                    const st = String(r[c.style] || "").trim(); if (st) found.add(st);
                });
            });
            if (found.size) todo.push({ d, v: [...found].join(", ") });
        });
        if (!todo.length) return;
        if (!(await ensureCtlHeader(dk))) return;
        for (const t of todo.slice(0, 40)) {                   // par lots, sans message
            try { await raw("UPDATE", { data: { CTL: t.v }, rowIndex: t.d._rowIndex }, dk); t.d.CTL = t.v; }
            catch (e) { console.warn("[Dispatch sync] CTL", e); break; }
        }
        if (st().activeSheet === dk && typeof window.applyFilters === "function") window.applyFilters();
    }

    // ── Branchement sur les enregistrements de l'app ─────────
    function onSaved(action, payload, sheetKey) {
        const key = sheetKey || st().activeSheet;
        const dk = dispatchKey();
        const kind = srcKeyOf(key);
        payload = payload || {};
        if (kind && (action === "UPDATE" || action === "CREATE_OR_UPDATE_FIELD")) {
            const r = rowsOf(key).find(x => x._rowIndex === payload.rowIndex);
            if (!r) return;
            const prev = SNAP.get(r);
            pushToDispatch(key, r, prev).finally(() => snapRow(key, r));
        } else if (kind && action === "CREATE" && payload.data) {
            const r = Object.assign({}, payload.data);
            pushToDispatch(key, r, null);
        } else if (dk && key === dk) {
            const D = dspCols(dk);
            if (action === "CREATE" && payload.data) {
                fillSourceFrom(dk, payload.data);
                approvalToSource(dk, payload.data);
            } else if (action === "UPDATE" || action === "CREATE_OR_UPDATE_FIELD") {
                const r = rowsOf(dk).find(x => x._rowIndex === payload.rowIndex);
                if (!r) return;
                const prev = SNAP.get(r) || {};
                const now = String(D.ap ? r[D.ap] || "" : "");
                if (now !== (prev.ap || "")) approvalToSource(dk, r);
                snapRow(dk, r);
            }
        }
    }
    function hook() {
        // Une seule fois : un autre module peut envelopper sendRequest ensuite, notre étape reste dans la chaîne
        if (window.__orcDspSyncHooked || typeof window.sendRequest !== "function" || window.sendRequest._dspSync) return;
        window.__orcDspSyncHooked = true;
        const orig = window.sendRequest;
        ORIG = orig;
        const w = async function (action, payload, sheetOverride) {
            const res = await orig.apply(this, arguments);
            try { onSaved(action, payload, sheetOverride); } catch (e) { console.warn("[Dispatch sync]", e); }
            return res;
        };
        Object.keys(orig).forEach(k => { w[k] = orig[k]; });
        w._dspSync = true;
        window.sendRequest = w;
    }
    function init() {
        hook();
        setInterval(() => {
            if (!window.__orcDspSyncHooked) hook();
            try { if (st()._loadedOnce) { snapAll(); const dk = dispatchKey(); if (dk) ensureCtlCol(dk); reconcileCtl(); } } catch (_) {}
        }, 1500);
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
