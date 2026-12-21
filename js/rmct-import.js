/* ═══ ORCHESTRA — Import RMCT → Style Components ═══
   Fichier RMCT d'un style (Excel) : « RMCT FOR : <CTL> » + « Cust Ref : <style> »,
   puis le tableau CAT 1 · CAT 2 · CAT 3 · CAT 4 · Item Desc · Width · Position · Supplier · Conso · Item.
   1. On lit le fichier et on affiche tous les composants, groupés :
        Tissu & pocketing · Sewing trims · Fusing, fil, élastique · Packing trims
   2. Vous cochez ce qui doit être ajouté (les composants déjà présents sont décochés)
   3. Confirmation, puis création des lignes dans Style Components
      Composant = CAT 2 + CAT 3 + CAT 4   ·   Details = réf. · dimension · position · fournisseur · conso
   Bouton : menu « Actions » de Style Components › Importer RMCT. */
(function () {
    "use strict";
    if (window.__orcRmctHooked) return;
    window.__orcRmctHooked = true;

    const SHEET = "Style Components";
    const DATA_KEY = "style_components";
    const GROUPS = [
        { id: "fab", label: "Tissu & pocketing" },
        { id: "sew", label: "Sewing trims" },
        { id: "fil", label: "Fusing, fil, élastique" },
        { id: "pack", label: "Packing trims" }
    ];
    const FIL = /^(FUSING|THREAD|ELASTIC|INTERLINING)/i;

    const E = v => String(v == null ? "" : v).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const K = v => String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    const val = v => {
        if (v == null) return "";
        if (typeof v === "number") return v === 0 ? "" : String(Math.round(v * 10000) / 10000);
        const t = String(v).trim();
        return (t === "0" || /^#N\/A$/i.test(t) || /^none$/i.test(t)) ? "" : t;
    };

    // ── Lecture du fichier ───────────────────────────────────
    function waitXLSX() {
        return new Promise((res, rej) => {
            let n = 0;
            (function t() { if (typeof window.XLSX !== "undefined") return res(window.XLSX); if (++n > 50) return rej(new Error("La lecture Excel n'est pas encore prête. Réessayez dans quelques secondes.")); setTimeout(t, 200); })();
        });
    }
    function pickFiles() {
        return new Promise(res => {
            const inp = document.createElement("input");
            inp.type = "file"; inp.accept = ".xlsx,.xls,.xlsm"; inp.multiple = true;
            inp.onchange = () => res([...(inp.files || [])]);
            inp.click();
        });
    }

    // Une feuille → { cust, ctl, items[] } ou null
    function parseSheet(XLSX, ws) {
        const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: true });
        let cust = "", ctl = "", hRow = -1;
        for (let i = 0; i < Math.min(aoa.length, 40); i++) {
            const r = aoa[i] || [];
            for (let j = 0; j < r.length; j++) {
                const t = String(r[j] == null ? "" : r[j]).trim();
                if (/^RMCT\s*FOR\s*:?$/i.test(t)) { for (let k = j + 1; k < r.length; k++) if (val(r[k])) { ctl = val(r[k]); break; } }
                if (/^Cust\s*Ref\s*:?$/i.test(t)) { for (let k = j + 1; k < r.length; k++) if (val(r[k])) { cust = val(r[k]); break; } }
                if (/^CAT\s*1$/i.test(t) && hRow < 0) hRow = i;
            }
        }
        if (hRow < 0) return null;
        const H = aoa[hRow].map(h => String(h == null ? "" : h).trim().toLowerCase());
        const col = re => H.findIndex(h => re.test(h));
        const C = {
            c1: col(/^cat\s*1$/), c2: col(/^cat\s*2$/), c3: col(/^cat\s*3$/), c4: col(/^cat\s*4$/),
            desc: col(/item\s*desc/), dim: col(/width|dim/), pos: col(/position/), sup: col(/supplier/),
            conso: col(/^conso$/), dep: col(/^item$/), pack: col(/type of packing/)
        };
        if (C.c2 < 0 || C.sup < 0) return null;
        const g = (r, i) => i >= 0 ? val(r[i]) : "";

        let section = "", cat2 = "";
        const items = [];
        for (let i = hRow + 1; i < aoa.length; i++) {
            const r = aoa[i] || [];
            const s = g(r, C.c1);
            if (s) {
                if (/PACK\s*CONSUM/i.test(s)) break;               // fin du tableau
                section = s; cat2 = "";
            }
            const c2 = g(r, C.c2);
            if (c2) cat2 = c2;
            const c3 = g(r, C.c3), c4 = g(r, C.c4), desc = g(r, C.desc), dim = g(r, C.dim), pos = g(r, C.pos),
                sup = g(r, C.sup), conso = g(r, C.conso), dep = g(r, C.dep);
            if (!(c3 || c4 || desc || sup)) continue;              // ligne vide ou catégorie sans détail
            const isFab = /FABRIC|POCKET/i.test(section);
            const isPack = /PACKING/i.test(section);
            const grp = isFab ? "fab" : isPack ? "pack" : FIL.test(cat2) ? "fil" : "sew";
            const name = [isFab ? section.replace(/\s*import$/i, "").toUpperCase() : "", cat2, c3, c4]
                .filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
            const details = [desc, dim ? (isFab || /^\d+([.,]\d+)?$/.test(dim) ? `${dim}${isFab ? " cm" : ""}` : dim) : "", pos, sup,
                conso ? "conso " + conso : "", dep ? "dépend : " + dep : ""].filter(Boolean).join(" · ");
            items.push({ grp, name: name || desc || "—", details, sup, desc, dim, line: i + 1 });
        }
        // Même nom plusieurs fois (ex. 3 fils, 4 stickers carton) : on ajoute la réf. ou la dimension
        const cnt = {};
        items.forEach(it => { cnt[it.name] = (cnt[it.name] || 0) + 1; });
        items.forEach(it => { if (cnt[it.name] > 1 && (it.desc || it.dim)) it.name += " " + (it.desc || it.dim); });
        return items.length ? { cust, ctl, items } : null;
    }

    async function readFile(file) {
        const XLSX = await waitXLSX();
        const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
        const out = [];
        wb.SheetNames.forEach((n, i) => {
            const hidden = wb.Workbook && wb.Workbook.Sheets && wb.Workbook.Sheets[i] && wb.Workbook.Sheets[i].Hidden;
            if (hidden) return;
            const p = parseSheet(XLSX, wb.Sheets[n]);
            if (p) out.push({ ...p, file: file.name, sheet: n });
        });
        return out;
    }

    // ── Composants déjà présents ──
    function existingKeys() {
        const rows = (window.state && window.state.data && window.state.data[DATA_KEY]) || [];
        const set = new Set();
        rows.forEach(r => {
            const n = K(r.Composant);
            if (!n) return;
            [K(r["CTL Style Ref"]), K(r["Cust Style Ref"])].filter(Boolean).forEach(s => set.add(s + "|" + n));
        });
        return set;
    }

    // ── Styles CSS ──
    function css() {
        if (document.getElementById("rmi-css")) return;
        const st = document.createElement("style");
        st.id = "rmi-css";
        st.textContent = `
        .rmi-sty { display: flex; gap: 10px; margin: 0 0 12px; }
        .rmi-sty label { flex: 1; font-size: 12px; color: #444746; font-weight: 500; }
        .rmi-sty input { display: block; width: 100%; margin-top: 4px; height: 38px; border: 1px solid #c4c7c5; border-radius: 10px; padding: 0 12px; font: 500 14px "Google Sans", Roboto, Arial, sans-serif; color: #1f1f1f; background: #fff; }
        .rmi-sty input:focus { outline: none; border: 2px solid #0b57d0; padding: 0 11px; }
        .rmi-bar { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; margin: 0 0 8px; }
        .rmi-chip { height: 30px; padding: 0 12px; border-radius: 8px; border: 1px solid #747775; background: #fff; color: #444746; font: 500 12.5px "Google Sans", Roboto, Arial, sans-serif; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; }
        .rmi-chip b { font-weight: 500; background: #e9eef6; border-radius: 8px; padding: 0 6px; font-size: 11px; }
        .rmi-chip.on { background: #c2e7ff; border-color: transparent; color: #001d35; }
        .rmi-chip.on b { background: rgba(255,255,255,.6); }
        .rmi-tools { display: flex; gap: 8px; align-items: center; margin: 0 0 8px; }
        .rmi-tools input { flex: 1; height: 34px; border: 1px solid #c4c7c5; border-radius: 17px; padding: 0 14px; font: 400 13px "Google Sans", Roboto, Arial, sans-serif; }
        .rmi-tools button { height: 30px; padding: 0 10px; border: none; background: none; color: #0b57d0; font: 500 12.5px "Google Sans", Roboto, Arial, sans-serif; cursor: pointer; border-radius: 15px; }
        .rmi-tools button:hover { background: rgba(11,87,208,.08); }
        .rmi-list { max-height: 46vh; overflow: auto; border: 1px solid #e3e3e3; border-radius: 14px; }
        .rmi-sec { position: sticky; top: 0; z-index: 1; background: #f0f4f9; padding: 6px 14px; font: 500 11.5px "Google Sans", Roboto, Arial, sans-serif; color: #444746; text-transform: uppercase; letter-spacing: .05em; }
        .rmi-it { display: flex; gap: 12px; align-items: flex-start; padding: 9px 14px; border-top: 1px solid #f1f3f4; cursor: pointer; }
        .rmi-it:hover { background: #f8fafd; }
        .rmi-it input { width: 18px; height: 18px; margin-top: 2px; accent-color: #0b57d0; flex: none; cursor: pointer; }
        .rmi-it .n { font: 500 13px "Google Sans", Roboto, Arial, sans-serif; color: #1f1f1f; }
        .rmi-it .d { font-size: 12px; color: #5f6368; margin-top: 2px; line-height: 1.4; }
        .rmi-it .dup { display: inline-block; margin-left: 6px; padding: 0 7px; border-radius: 8px; background: #fef7e0; color: #7a4f01; font-size: 10.5px; font-weight: 500; vertical-align: 1px; }
        .rmi-it.off .n, .rmi-it.off .d { opacity: .55; }
        .rmi-empty { padding: 26px; text-align: center; color: #5f6368; font-size: 13px; }
        .rmi-count { font-size: 12.5px; color: #444746; margin-top: 8px; }
        .rmi-tabs { display: flex; gap: 6px; flex-wrap: wrap; margin: 0 0 12px; }
        .rmi-tab { height: 32px; padding: 0 14px; border-radius: 16px; border: 1px solid #c4c7c5; background: #fff; font: 500 12.5px "Google Sans", Roboto, Arial, sans-serif; color: #444746; cursor: pointer; }
        .rmi-tab.on { background: #0b57d0; color: #fff; border-color: transparent; }
        `;
        document.head.appendChild(st);
    }

    // ── Fenêtre de sélection ──
    function openPicker(styles) {
        css();
        const have = existingKeys();
        // État par style
        styles.forEach(s => {
            s.items.forEach((it, i) => {
                it.id = i;
                const dup = [K(s.ctl), K(s.cust)].filter(Boolean).some(k => have.has(k + "|" + K(it.name)));
                it.dup = dup; it.on = !dup;
            });
            s.groups = new Set(GROUPS.map(g => g.id));
        });
        let cur = 0, q = "", wired = false;

        const body = `
            ${styles.length > 1 ? `<div class="rmi-tabs" id="rmi-tabs"></div>` : ""}
            <div class="rmi-sty">
                <label>Cust Style Ref<input id="rmi-cust" autocomplete="off"></label>
                <label>CTL Style Ref<input id="rmi-ctl" autocomplete="off"></label>
            </div>
            <div class="rmi-bar" id="rmi-groups"></div>
            <div class="rmi-tools">
                <input id="rmi-q" type="search" placeholder="Rechercher un composant, un fournisseur…" autocomplete="off">
                <button type="button" id="rmi-all">Tout cocher</button>
                <button type="button" id="rmi-none">Tout décocher</button>
            </div>
            <div class="rmi-list" id="rmi-list"></div>
            <div class="rmi-count" id="rmi-count"></div>`;

        window.orcDialog({
            id: "rmi-dialog", icon: "addCircle", width: 720,
            title: "Importer le RMCT",
            subtitle: styles.map(s => E(s.cust || s.ctl)).join(" · ") + " · cochez les composants à ajouter",
            body,
            actions: [
                { label: "Annuler", kind: "text", onClick: ctx => ctx.close() },
                { id: "rmi-ok", label: "Ajouter", kind: "fill", icon: "check", onClick: (ctx) => submit(ctx) }
            ],
            onOpen: ctx => wire(ctx)
        });
        // orcDialog n'appelle pas toujours onOpen : on branche nous-mêmes
        setTimeout(() => wire(), 30);

        function wire() {
            if (wired) return; const root = document.getElementById("rmi-dialog"); if (!root) return; wired = true;
            root.querySelector("#rmi-q").addEventListener("input", e => { q = e.target.value.trim().toLowerCase(); draw(); });
            root.querySelector("#rmi-all").onclick = () => { visible().forEach(it => it.on = true); draw(); };
            root.querySelector("#rmi-none").onclick = () => { visible().forEach(it => it.on = false); draw(); };
            root.querySelector("#rmi-cust").addEventListener("input", e => { styles[cur].cust = e.target.value.trim(); });
            root.querySelector("#rmi-ctl").addEventListener("input", e => { styles[cur].ctl = e.target.value.trim(); });
            draw();
        }
        function visible() {
            const s = styles[cur];
            return s.items.filter(it => s.groups.has(it.grp) && (!q || (it.name + " " + it.details).toLowerCase().includes(q)));
        }
        function total() { return styles.reduce((n, s) => n + s.items.filter(it => it.on && s.groups.has(it.grp)).length, 0); }
        function draw() {
            const root = document.getElementById("rmi-dialog"); if (!root) return;
            const s = styles[cur];
            const tabs = root.querySelector("#rmi-tabs");
            if (tabs) {
                tabs.innerHTML = styles.map((x, i) => `<button type="button" class="rmi-tab ${i === cur ? "on" : ""}" data-i="${i}">${E(x.cust || x.ctl || x.file)}</button>`).join("");
                tabs.querySelectorAll(".rmi-tab").forEach(b => b.onclick = () => { cur = +b.dataset.i; draw(); });
            }
            const ci = root.querySelector("#rmi-cust"), ct = root.querySelector("#rmi-ctl");
            if (document.activeElement !== ci) ci.value = s.cust || "";
            if (document.activeElement !== ct) ct.value = s.ctl || "";
            const gb = root.querySelector("#rmi-groups");
            gb.innerHTML = GROUPS.map(g => {
                const n = s.items.filter(it => it.grp === g.id).length;
                return n ? `<button type="button" class="rmi-chip ${s.groups.has(g.id) ? "on" : ""}" data-g="${g.id}">${g.label} <b>${n}</b></button>` : "";
            }).join("");
            gb.querySelectorAll(".rmi-chip").forEach(b => b.onclick = () => {
                const g = b.dataset.g; s.groups.has(g) ? s.groups.delete(g) : s.groups.add(g); draw();
            });
            const vis = visible();
            const list = root.querySelector("#rmi-list");
            list.innerHTML = vis.length ? GROUPS.map(g => {
                const its = vis.filter(it => it.grp === g.id); if (!its.length) return "";
                return `<div class="rmi-sec">${g.label}</div>` + its.map(it => `
                    <label class="rmi-it ${it.on ? "" : "off"}">
                        <input type="checkbox" data-id="${it.id}" ${it.on ? "checked" : ""}>
                        <div><div class="n">${E(it.name)}${it.dup ? `<span class="dup">déjà dans Style Components</span>` : ""}</div>
                        ${it.details ? `<div class="d">${E(it.details)}</div>` : ""}</div>
                    </label>`).join("");
            }).join("") : `<div class="rmi-empty">Aucun composant pour ces filtres.</div>`;
            list.querySelectorAll("input[type=checkbox]").forEach(c => c.onchange = () => {
                const it = s.items[+c.dataset.id]; it.on = c.checked; c.closest(".rmi-it").classList.toggle("off", !c.checked); count();
            });
            count();
        }
        function count() {
            const root = document.getElementById("rmi-dialog"); if (!root) return;
            const n = total();
            root.querySelector("#rmi-count").textContent = `${n} composant${n > 1 ? "s" : ""} sélectionné${n > 1 ? "s" : ""}` +
                (styles.length > 1 ? ` sur ${styles.length} styles` : "");
            const ok = root.querySelector("#rmi-ok");
            if (ok) { ok.lastChild.textContent = n ? `Ajouter ${n}` : "Ajouter"; ok.disabled = !n; }
        }
        async function submit(ctx) {
            const bad = styles.find(s => s.items.some(it => it.on && s.groups.has(it.grp)) && !s.cust && !s.ctl);
            if (bad) { window.showToast && window.showToast("Indiquez le style (Cust Style Ref ou CTL)", "error"); return; }
            const list = [];
            styles.forEach(s => s.items.forEach(it => {
                if (!it.on || !s.groups.has(it.grp)) return;
                list.push({ "Cust Style Ref": s.cust || "", "CTL Style Ref": s.ctl || "", "Composant": it.name, "Status": "", "Details": it.details });
            }));
            if (!list.length) return;
            const names = [...new Set(list.map(r => r["Cust Style Ref"] || r["CTL Style Ref"]))];
            const ok = await window.orcConfirm({
                icon: "addCircle", title: `Ajouter ${list.length} composant${list.length > 1 ? "s" : ""} ?`,
                subtitle: E(names.join(" · ")) + " · Style Components",
                html: `<p>Une ligne sera créée par composant, sans statut. Le fournisseur, la référence et la conso vont dans <b>Details</b>.</p>`,
                okText: "Ajouter", okIcon: "check"
            });
            if (!ok) return;
            ctx.close();
            run(list);
        }
    }

    // ── Enregistrement ──
    async function run(list) {
        const L = window.orcLoader || { show() {}, update() {}, done() {}, fail() {} };
        const send = window.sendRequest || (typeof sendRequest === "function" ? sendRequest : null);
        const total = list.length; let done = 0, added = 0; const failed = [];
        L.show("Import du RMCT", `0 / ${total} composant${total > 1 ? "s" : ""}`, 2);
        const queue = list.slice();
        const isBlocked = e => /autoris|rôle|role|lecture|maintenance/i.test(String(e && e.message || ""));
        try {
            const worker = async () => {
                while (queue.length) {
                    const d = queue.shift();
                    try { await send("CREATE", { data: d }, SHEET); added++; }
                    catch (e) { if (isBlocked(e)) throw e; failed.push(d.Composant); }
                    done++;
                    L.update("Import du RMCT", `${done} / ${total} · ${d.Composant}`, Math.round(done / total * 100));
                }
            };
            await Promise.all([worker(), worker(), worker()]);
        } catch (e) {
            L.fail(added ? "Import interrompu" : "Import impossible", (added ? `${added} ajouté${added > 1 ? "s" : ""} · ` : "") + (e.message || e), 4500);
            if (added && typeof window.fetchAllData === "function") await window.fetchAllData();
            return;
        }
        const txt = `${added} composant${added > 1 ? "s" : ""} ajouté${added > 1 ? "s" : ""}`;
        if (failed.length && !added) L.fail("Aucun composant ajouté", `Échec : ${failed.slice(0, 4).join(", ")}`, 5000);
        else if (failed.length) L.done(txt, `Échec : ${failed.slice(0, 4).join(", ")}${failed.length > 4 ? "…" : ""}`, 3500);
        else L.done(txt, "Style Components est à jour", 2500);
        try { window.logActivity && window.logActivity("RMCT_IMPORT", { count: added }); } catch (_) { }
        if (typeof window.fetchAllData === "function") await window.fetchAllData();
    }

    // ── Point d'entrée ──
    async function start() {
        const files = await pickFiles();
        if (!files.length) return;
        let styles = [];
        try {
            for (const f of files) styles = styles.concat(await readFile(f));
        } catch (e) {
            window.showToast && window.showToast("Lecture impossible : " + (e.message || e), "error");
            return;
        }
        if (!styles.length) {
            window.orcDialog({
                icon: "warning", title: "Aucun RMCT trouvé",
                body: `<p>Le fichier ne contient pas de tableau RMCT (ligne « CAT 1 · CAT 2 · … · Supplier »).</p>`,
                actions: [{ label: "OK", kind: "fill" }]
            });
            return;
        }
        openPicker(styles);
    }
    window.orcRmctImport = start;

    // ── Bouton dans le menu « Actions » de Style Components ──
    function addMenuItem() {
        const drop = document.getElementById("sc-actions-dropdown");
        if (!drop || drop.querySelector("#sc-am-rmct")) return;
        const ref = drop.querySelector("#sc-am-psd");
        const b = document.createElement("button");
        b.className = "sc-am-item"; b.id = "sc-am-rmct";
        b.innerHTML = `<div class="sc-am-icon" style="background:#e6f4ea;">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="#188038"><path d="M19 3H5a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2V5a2 2 0 00-2-2zM10 17H6v-2h4v2zm0-4H6v-2h4v2zm0-4H6V7h4v2zm8 8h-6v-2h6v2zm0-4h-6v-2h6v2zm0-4h-6V7h6v2z"/></svg>
            </div>
            <div><div class="sc-am-lbl">Importer RMCT</div>
                 <div class="sc-am-sub">Composants d'un style depuis Excel</div></div>`;
        b.onclick = () => { drop.classList.remove("open"); intro(); };
        if (ref && ref.nextSibling) ref.parentNode.insertBefore(b, ref.nextSibling);
        else (ref ? ref.parentNode : drop.firstElementChild || drop).appendChild(b);
    }

    // Fenêtre d'explication avant le choix du fichier
    function intro() {
            window.orcDialog({
                icon: "addCircle", title: "Importer un RMCT",
                subtitle: "Composants d'un style depuis le fichier Excel",
                body: `<ol style="margin:0;padding-left:18px;line-height:1.7;font-size:14px">
                        <li>Choisissez un ou plusieurs fichiers RMCT (.xlsx)</li>
                        <li>L'app lit le style (CTL, Cust Ref) et tous les composants</li>
                        <li>Vous cochez ce qui doit être ajouté — les composants déjà présents sont décochés</li>
                        <li>Une ligne est créée par composant dans Style Components</li></ol>`,
                actions: [
                    { label: "Annuler", kind: "text", onClick: ctx => ctx.close() },
                    { label: "Choisir le fichier", kind: "fill", icon: "arrow", onClick: ctx => { ctx.close(); start(); } }
                ]
            });
    }
    window.orcRmctOpen = intro;

    // ── Bouton visible dans la barre du menu Style Components (à côté des filtres) ──
    function barCss() {
        if (document.getElementById("rmct-btn-css")) return;
        const st = document.createElement("style");
        st.id = "rmct-btn-css";
        st.textContent = `
        #rmct-import-btn { position: relative; display: inline-flex; align-items: center; justify-content: center; width: 40px; height: 40px; padding: 0; border: none;
            border-radius: 12px; background: #188038; cursor: pointer; box-shadow: 0 1px 2px rgba(60,64,67,.3), 0 1px 3px 1px rgba(60,64,67,.15); transition: box-shadow .2s, transform .1s; flex: none; }
        #rmct-import-btn:hover { box-shadow: 0 1px 3px rgba(60,64,67,.3), 0 4px 8px 3px rgba(60,64,67,.15); }
        #rmct-import-btn:active { transform: scale(.95); }
        #rmct-import-btn:focus-visible { outline: 2px solid #0B57D0; outline-offset: 2px; }
        #rmct-import-btn svg { width: 26px; height: 26px; display: block; }
        #rmct-import-btn .tg { transition: transform .25s; transform-origin: 19px 19px; }
        #rmct-import-btn:hover .tg { transform: scale(1.12); }`;
        document.head.appendChild(st);
    }
    function barButton() {
        const st = window.state;
        const show = !!(st && st.activeView === "sheet" && st.activeSheet === DATA_KEY);
        let b = document.getElementById("rmct-import-btn");
        if (!show) { if (b) b.style.display = "none"; return; }
        if (!b) {
            const bar = document.querySelector(".table-controls");
            if (!bar) return;
            barCss();
            b = document.createElement("button");
            b.id = "rmct-import-btn"; b.type = "button";
            b.setAttribute("aria-label", "Importer RMCT");
            b.dataset.tip = "Importer RMCT";
            // Liste de composants (fiche RMCT) + pastille « + »
            b.innerHTML = `<svg viewBox="0 0 26 26" aria-hidden="true">
                <rect x="3" y="4" width="15" height="18" rx="2" fill="#fff"/>
                <g fill="#188038"><circle cx="6.5" cy="9" r="1.2"/><circle cx="6.5" cy="13" r="1.2"/><circle cx="6.5" cy="17" r="1.2"/></g>
                <g stroke="#188038" stroke-width="1.4" stroke-linecap="round"><path d="M9.5 9h5.5M9.5 13h5.5M9.5 17h3.5"/></g>
                <g class="tg"><circle cx="19" cy="19" r="5.5" fill="#fff"/><path d="M19 16.2v5.6M16.2 19h5.6" stroke="#188038" stroke-width="1.7" stroke-linecap="round"/></g>
            </svg>`;
            b.onclick = intro;
            if (typeof window.orcIconTip === "function") window.orcIconTip(b);
            const act = document.getElementById("sc-actions-menu-wrapper");
            if (act && act.parentNode === bar) bar.insertBefore(b, act); else bar.insertBefore(b, bar.firstChild);
        }
        b.style.display = "";
    }

    setInterval(() => { addMenuItem(); barButton(); }, 1200);
    if (document.readyState !== "loading") { addMenuItem(); barButton(); }
    else document.addEventListener("DOMContentLoaded", () => { addMenuItem(); barButton(); });
})();
