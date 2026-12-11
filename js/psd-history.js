// ══════════════════════════════════════════════════════════════
//  ORCHESTRA — Historique des PSD + bilan de chaque import PSD
//
//  9.  Historique : chaque changement de PSD (Details) est enregistré
//      — import Excel ou modification à la main — avec l'ancienne et la
//      nouvelle date, qui, quand. On voit ensuite « repoussée 3× ».
//        • puce à côté de la PSD dans le tableau Details
//        • lien « Historique PSD » sous le champ PSD du formulaire
//        • vue d'ensemble : styles les plus repoussés
//  10. Bilan d'import : après chaque import PSD, une fenêtre résume
//      ce qui a changé (repoussées, avancées, nouvelles, gardées) et
//      compare avec l'import précédent.
//
//  Firestore : psd_history/{auto}  { style, ctl, row, old, new, oldISO, newISO,
//                                    delta, kind, source, at, by, byName }
//              psd_imports/{auto}  { at, by, byName, counts, items[] }
//  Règles : voir admin.html (commentaire en bas).
// ══════════════════════════════════════════════════════════════
(function () {
    "use strict";

    let db = null, history = [], byStyle = {}, imports = [], started = false;
    const esc = v => String(v ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const key = s => String(s || "").trim().toUpperCase();
    const me = () => window.currentUser || {};

    // ── Dates ──────────────────────────────────────────────────
    function toISO(v) {
        if (v == null || v === "") return "";
        if (v instanceof Date) return isNaN(v) ? "" : fmt(v);
        const s = String(v).trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
        if (/^\d{4}-\d{2}-\d{2}T/.test(s)) { const d = new Date(s); return isNaN(d) ? "" : fmt(d); }
        let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
        if (m) { const a = +m[1], b = +m[2]; const [mo, da] = a > 12 ? [b, a] : [a, b]; return `${m[3]}-${String(mo).padStart(2, "0")}-${String(da).padStart(2, "0")}`; }
        m = s.match(/^(\d{1,2})[.-](\d{1,2})[.-](\d{4})$/);
        if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
        return "";   // texte (All OK, In House…)
    }
    function fmt(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }
    const show = v => { const iso = toISO(v); if (iso) return new Date(iso + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "2-digit" }); return v ? String(v) : "vide"; };
    const days = (a, b) => Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 864e5);

    // Nature d'un changement
    function classify(oldV, newV) {
        const o = toISO(oldV), n = toISO(newV);
        if (!String(oldV || "").trim()) return { kind: "new", delta: 0, o, n };
        if (o && n) { const d = days(o, n); return { kind: d > 0 ? "late" : d < 0 ? "early" : "same", delta: d, o, n }; }
        if (!o && n) return { kind: "fixed", delta: 0, o, n };          // texte → date
        if (o && !n) return { kind: "text", delta: 0, o, n };           // date → texte
        return { kind: String(oldV).trim() === String(newV).trim() ? "same" : "text", delta: 0, o, n };
    }
    const KIND = {
        late:  { label: "Repoussée", cls: "red" },
        early: { label: "Avancée",   cls: "green" },
        new:   { label: "Nouvelle",  cls: "blue" },
        fixed: { label: "Date fixée", cls: "blue" },
        text:  { label: "Statut",    cls: "grey" },
        same:  { label: "Inchangée", cls: "grey" }
    };

    // ── Styles ─────────────────────────────────────────────────
    function css() {
        if (document.getElementById("psd-hist-css")) return;
        const st = document.createElement("style");
        st.id = "psd-hist-css";
        st.textContent = `
        .ph-chip{display:inline-flex;align-items:center;gap:3px;margin-left:6px;height:18px;padding:0 6px;border-radius:9px;border:none;cursor:pointer;
            font:500 10.5px/18px 'Google Sans',Roboto,Arial,sans-serif;vertical-align:1px;white-space:nowrap;}
        .ph-chip.red{background:#fce8e6;color:#b3261e;} .ph-chip.grey{background:#f0f4f9;color:#444746;} .ph-chip:hover{filter:brightness(.95);}
        .ph-link{display:inline-flex;align-items:center;gap:6px;margin-top:6px;border:none;background:none;color:#0b57d0;font:500 12px 'Google Sans',Roboto,Arial,sans-serif;cursor:pointer;padding:3px 8px;border-radius:12px;}
        .ph-link:hover{background:rgba(11,87,208,.08);}
        .ph-tag{display:inline-flex;align-items:center;height:20px;padding:0 8px;border-radius:6px;font:500 11px/20px 'Google Sans',Roboto,Arial,sans-serif;white-space:nowrap;}
        .ph-tag.red{background:#fce8e6;color:#b3261e}.ph-tag.green{background:#e6f4ea;color:#146c2e}.ph-tag.blue{background:#e8f0fe;color:#0b57d0}.ph-tag.grey{background:#f0f4f9;color:#444746}
        .ph-tl{display:flex;flex-direction:column;gap:0;margin-top:4px;}
        .ph-ev{display:flex;gap:12px;position:relative;padding:0 0 14px 0;}
        .ph-ev:not(:last-child)::before{content:"";position:absolute;left:9px;top:22px;bottom:0;width:2px;background:#e3e3e3;}
        .ph-dot{width:20px;height:20px;border-radius:50%;flex-shrink:0;margin-top:2px;display:flex;align-items:center;justify-content:center;}
        .ph-dot.red{background:#fce8e6;box-shadow:inset 0 0 0 2px #d93025}.ph-dot.green{background:#e6f4ea;box-shadow:inset 0 0 0 2px #1e8e3e}
        .ph-dot.blue{background:#e8f0fe;box-shadow:inset 0 0 0 2px #1a73e8}.ph-dot.grey{background:#f0f4f9;box-shadow:inset 0 0 0 2px #9aa0a6}
        .ph-ev-main{flex:1;min-width:0;font-size:14px;color:#1f1f1f;}
        .ph-ev-main b{font-weight:500;}
        .ph-ev-sub{font-size:12px;color:#5f6368;margin-top:2px;}
        .ph-kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:4px 0 14px;}
        .ph-kpi{border-radius:16px;padding:12px 8px;text-align:center;}
        .ph-kpi b{display:block;font:400 26px/30px 'Google Sans',Roboto,Arial,sans-serif;}
        .ph-kpi span{font:500 12px/16px 'Google Sans',Roboto,Arial,sans-serif;}
        .ph-kpi.red{background:#fce8e6;color:#b3261e}.ph-kpi.green{background:#e6f4ea;color:#146c2e}.ph-kpi.blue{background:#e8f0fe;color:#0b57d0}.ph-kpi.grey{background:#f0f4f9;color:#444746}
        .ph-list{max-height:300px;overflow:auto;border:1px solid #e3e3e3;border-radius:12px;background:rgba(255,255,255,.85);}
        .ph-row{display:flex;align-items:center;gap:10px;padding:9px 14px;border-top:1px solid #f1f3f4;font-size:13px;color:#1f1f1f;cursor:pointer;}
        .ph-row:first-child{border-top:none;} .ph-row:hover{background:rgba(11,87,208,.05);}
        .ph-row .st{font-weight:500;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;}
        .ph-row .ch{color:#5f6368;white-space:nowrap;}
        .ph-row .dl{min-width:58px;text-align:right;font-weight:500;white-space:nowrap;}
        .ph-cmp{margin-top:12px;padding:10px 14px;border-radius:12px;background:#f0f4f9;font-size:13px;color:#1f1f1f;line-height:19px;}
        @media (max-width:520px){.ph-kpis{grid-template-columns:repeat(2,1fr)}}`;
        document.head.appendChild(st);
    }

    // ── Données ────────────────────────────────────────────────
    function rebuild() {
        byStyle = {};
        history.forEach(h => { (byStyle[key(h.style)] = byStyle[key(h.style)] || []).push(h); });
        Object.values(byStyle).forEach(a => a.sort((x, y) => x.at - y.at));
    }
    const pushCount = st => (byStyle[key(st)] || []).filter(h => h.kind === "late").length;

    function log(row, oldV, newV, source) {
        if (!db || !row) return;
        const c = classify(oldV, newV);
        if (c.kind === "same") return;
        const u = me();
        const rec = {
            style: String(row["Cust Style Ref"] || row["Style"] || "").trim(), ctl: String(row["CTLStyleRef"] || row["CTL Style Ref"] || "").trim(),
            client: String(row["Client"] || "").trim(), row: row._rowIndex || null,
            old: String(oldV ?? ""), new: String(newV ?? ""), oldISO: c.o, newISO: c.n, delta: c.delta, kind: c.kind,
            source: source || "manuel", at: Date.now(), by: u.email || "", byName: u.displayName || "",
            base: curBase()            // base (utilisateur) à laquelle appartient ce style
        };
        if (!rec.style) return;
        history.push(rec); rebuild();
        db.collection("psd_history").add(rec).catch(e => console.warn("[PSD historique]", e.code || e));
    }

    // ── 9a. Capture : modification d'une cellule / import (quickUpdate) ──
    function hookQuickUpdate() {
        if (typeof window.quickUpdate !== "function" || window.quickUpdate._ph) return false;
        const orig = window.quickUpdate;
        const w = async function (rowIndex, field, value, sheet) {
            let row = null, oldV;
            if (sheet === "details" && field === "PSD") {
                row = (window.state?.data?.details || []).find(r => r._rowIndex === rowIndex);
                oldV = row ? row.PSD : undefined;
            }
            const res = await orig.apply(this, arguments);
            if (row) log(row, oldV, value, window._orcPsdSource || "manuel");
            return res;
        };
        w._ph = true;
        window.quickUpdate = w;
        try { quickUpdate = w; } catch (_) {}
        return true;
    }

    // ── 9b. Capture : formulaire « Modifier » (Details) ───────
    function hookSaveForm() {
        if (typeof window.saveForm !== "function" || window.saveForm._ph) return false;
        const orig = window.saveForm;
        const w = async function () {
            const st = window.state;
            let row = null, oldV, newV;
            if (st && st.activeSheet === "details" && st.editingRow != null) {
                row = (st.data.details || []).find(r => r._rowIndex === st.editingRow);
                oldV = row ? row.PSD : undefined;
                const f = document.getElementById("field-PSD");
                newV = f ? f.value : undefined;
            }
            const snap = row ? { ...row } : null;
            const res = await orig.apply(this, arguments);
            if (snap && newV !== undefined && toISO(oldV) !== toISO(newV)) {
                // vérifier que l'enregistrement a bien eu lieu (la fenêtre est fermée)
                const closed = !document.getElementById("modal-overlay")?.classList.contains("open");
                if (closed) log(snap, oldV, newV, "manuel");
            }
            return res;
        };
        w._ph = true;
        window.saveForm = w;
        try { saveForm = w; } catch (_) {}
        return true;
    }

    // ── 10. Bilan de l'import PSD ──────────────────────────────
    function hookImport() {
        if (typeof window._psdApplyUpdates !== "function" || window._psdApplyUpdates._ph) return false;
        const orig = window._psdApplyUpdates;
        const w = async function () {
            const modal = document.getElementById("psd-val-modal");
            const enriched = (modal && modal._enriched) || [];
            const checked = [...document.querySelectorAll(".psd-row-check:checked")].map(c => parseInt(c.dataset.idx));
            const items = enriched.filter((_, i) => checked.includes(i) && enriched[i].found);
            // PSD avant / après pour chaque style coché
            const changes = [];
            items.forEach(it => {
                const f = it.fields && it.fields.PSD;
                if (!f || f.newVal === null) return;
                const c = f.locked ? { kind: "kept", delta: 0 } : f.same ? { kind: "same", delta: 0 } : classify(f.oldRaw, f.newVal);
                changes.push({ style: it.ref, old: String(f.oldRaw ?? ""), new: f.locked ? String(f.oldRaw ?? "") : String(f.newVal ?? ""),
                               proposed: String(f.newVal ?? ""), kind: c.kind, delta: c.delta || 0 });
            });
            const otherFields = items.reduce((n, it) => n + Object.entries(it.fields || {}).filter(([k, x]) => k !== "PSD" && x.newVal !== null && !x.same && !x.locked).length, 0);

            window._orcPsdSource = "import";
            let res;
            try { res = await orig.apply(this, arguments); } finally { window._orcPsdSource = null; }
            if (!items.length) return res;

            const counts = {
                late: changes.filter(c => c.kind === "late").length,
                early: changes.filter(c => c.kind === "early").length,
                fresh: changes.filter(c => c.kind === "new" || c.kind === "fixed").length,
                kept: changes.filter(c => c.kind === "kept" || c.kind === "same" || c.kind === "text").length,
                other: otherFields
            };
            const prev = imports[0] || null;
            const rec = { at: Date.now(), by: me().email || "", byName: me().displayName || "", counts, items: changes.slice(0, 400), base: curBase() };
            if (db) db.collection("psd_imports").add(rec).catch(e => console.warn("[PSD imports]", e.code || e));
            imports.unshift(rec);
            setTimeout(() => showImportSummary(rec, prev), 700);
            return res;
        };
        w._ph = true;
        window._psdApplyUpdates = w;
        return true;
    }

    function kpis(c) {
        return `<div class="ph-kpis">
            <div class="ph-kpi red"><b>${c.late}</b><span>Repoussées</span></div>
            <div class="ph-kpi green"><b>${c.early}</b><span>Avancées</span></div>
            <div class="ph-kpi blue"><b>${c.fresh}</b><span>Nouvelles</span></div>
            <div class="ph-kpi grey"><b>${c.kept}</b><span>Inchangées</span></div></div>`;
    }
    function changeRow(c) {
        const k = c.kind === "kept" ? { label: "Gardée", cls: "grey" } : (KIND[c.kind] || KIND.same);
        const dl = c.kind === "late" ? `<span class="dl" style="color:#b3261e">+${c.delta} j</span>` : c.kind === "early" ? `<span class="dl" style="color:#146c2e">${c.delta} j</span>` : `<span class="dl"></span>`;
        const ch = c.kind === "kept" ? `${esc(show(c.old))} <span title="Valeur Excel ignorée">(Excel : ${esc(c.proposed)})</span>` : `${esc(show(c.old))} → <b>${esc(show(c.new))}</b>`;
        return `<div class="ph-row" data-style="${esc(c.style)}"><span class="ph-tag ${k.cls}">${k.label}</span><span class="st">${esc(c.style)}</span><span class="ch">${ch}</span>${dl}</div>`;
    }
    function compareLine(c, prev) {
        if (!prev || !prev.counts) return `<div class="ph-cmp">C'est le premier import enregistré. La comparaison avec la semaine précédente apparaîtra au prochain import.</div>`;
        const p = prev.counts;
        const diff = (a, b) => { const d = a - b; return d === 0 ? "pareil" : (d > 0 ? "+" : "") + d; };
        return `<div class="ph-cmp">Par rapport à l'import du <b>${new Date(prev.at).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}</b> :
            repoussées <b>${c.late}</b> (${diff(c.late, p.late)}), avancées <b>${c.early}</b> (${diff(c.early, p.early)}), nouvelles <b>${c.fresh}</b> (${diff(c.fresh, p.fresh)}).</div>`;
    }

    function showImportSummary(rec, prev) {
        if (typeof window.orcDialog !== "function") return;
        css();
        const order = { late: 0, early: 1, new: 2, fixed: 2, text: 3, kept: 4, same: 5 };
        const list = [...rec.items].sort((a, b) => (order[a.kind] - order[b.kind]) || (b.delta - a.delta));
        const ctx = window.orcDialog({
            id: "psd-import-summary", icon: (window.ORC_ICONS || {}).calendar, width: 600,
            title: "Bilan de l'import PSD",
            subtitle: `${rec.items.length} style${rec.items.length > 1 ? "s" : ""} vérifié${rec.items.length > 1 ? "s" : ""}${rec.counts.other ? ` · ${rec.counts.other} autre${rec.counts.other > 1 ? "s" : ""} date${rec.counts.other > 1 ? "s" : ""} mise${rec.counts.other > 1 ? "s" : ""} à jour (SRS, trims…)` : ""}`,
            body: kpis(rec.counts) + (list.length ? `<div class="ph-list">${list.map(changeRow).join("")}</div>` : "") + compareLine(rec.counts, prev),
            actions: [
                { label: "Styles les plus repoussés", kind: "text", onClick: c => { c.close(); setTimeout(openOverview, 250); } },
                { label: "Fermer", kind: "fill", onClick: c => c.close() }
            ]
        });
        ctx.root.querySelectorAll(".ph-row[data-style]").forEach(r => r.onclick = () => { ctx.close(); setTimeout(() => openStyle(r.dataset.style), 250); });
    }

    // ── Fenêtre : historique d'un style ────────────────────────
    function openStyle(style) {
        if (typeof window.orcDialog !== "function") return;
        css();
        const ev = byStyle[key(style)] || [];
        const row = (window.state?.data?.details || []).find(r => key(r["Cust Style Ref"]) === key(style));
        const late = ev.filter(e => e.kind === "late");
        const total = late.reduce((n, e) => n + (e.delta || 0), 0);
        const first = ev.find(e => e.oldISO) || ev[0];
        const body = !ev.length
            ? `<div class="od-note"><svg viewBox="0 0 24 24"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z"/></svg>
               <span>Aucun changement de PSD enregistré pour ce style. L'historique se remplit à chaque import PSD et à chaque modification.</span></div>`
            : `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">
                 <span class="ph-tag ${late.length ? "red" : "grey"}">Repoussée ${late.length}×</span>
                 ${total ? `<span class="ph-tag red">+${total} jours au total</span>` : ""}
                 ${first && first.oldISO ? `<span class="ph-tag grey">PSD de départ : ${esc(show(first.old))}</span>` : ""}
                 ${row ? `<span class="ph-tag blue">PSD actuelle : ${esc(show(row.PSD))}</span>` : ""}
               </div>
               <div class="ph-tl">${[...ev].reverse().map(e => {
                   const k = KIND[e.kind] || KIND.same;
                   return `<div class="ph-ev"><span class="ph-dot ${k.cls}"></span><div class="ph-ev-main">
                       <span class="ph-tag ${k.cls}">${k.label}${e.kind === "late" ? " +" + e.delta + " j" : e.kind === "early" ? " " + e.delta + " j" : ""}</span>
                       &nbsp;${esc(show(e.old))} → <b>${esc(show(e.new))}</b>
                       <div class="ph-ev-sub">${new Date(e.at).toLocaleString("fr-FR", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                       · ${e.source === "import" ? "Import PSD" : "Modification manuelle"}${e.byName ? " · " + esc(e.byName) : ""}</div></div></div>`;
               }).join("")}</div>`;
        window.orcDialog({
            id: "psd-history-style", icon: (window.ORC_ICONS || {}).calendar, width: 520,
            title: "Historique PSD · " + esc(style),
            subtitle: row ? esc([row["CTLStyleRef"], row["Client"]].filter(Boolean).join(" · ")) : "",
            body,
            actions: [{ label: "Tous les styles", kind: "text", onClick: c => { c.close(); setTimeout(openOverview, 250); } },
                      { label: "Fermer", kind: "fill", onClick: c => c.close() }]
        });
    }

    // ── Fenêtre : styles les plus repoussés + derniers imports ─
    function openOverview() {
        if (typeof window.orcDialog !== "function") return;
        css();
        const stats = Object.entries(byStyle).map(([k, ev]) => {
            const late = ev.filter(e => e.kind === "late");
            return { style: ev[ev.length - 1].style, n: late.length, days: late.reduce((s, e) => s + (e.delta || 0), 0), changes: ev.length, last: ev[ev.length - 1].at };
        }).sort((a, b) => b.n - a.n || b.days - a.days || b.last - a.last);
        const imp = imports.slice(0, 6);
        const body = `
            <div class="od-lbl" style="margin-top:0">Styles les plus repoussés</div>
            ${stats.length ? `<div class="ph-list">${stats.slice(0, 60).map(s => `
                <div class="ph-row" data-style="${esc(s.style)}">
                  <span class="ph-tag ${s.n ? "red" : "grey"}">${s.n ? "Repoussée " + s.n + "×" : s.changes + " changement" + (s.changes > 1 ? "s" : "")}</span>
                  <span class="st">${esc(s.style)}</span>
                  <span class="dl" style="color:${s.days ? "#b3261e" : "#5f6368"}">${s.days ? "+" + s.days + " j" : ""}</span></div>`).join("")}</div>`
              : `<div class="od-note"><svg viewBox="0 0 24 24"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z"/></svg><span>Pas encore d'historique. Il se remplit à chaque import PSD et à chaque modification de PSD.</span></div>`}
            <div class="od-lbl">Derniers imports PSD</div>
            ${imp.length ? `<div class="ph-list">${imp.map((r, i) => `
                <div class="ph-row" data-imp="${i}">
                  <span class="st">${new Date(r.at).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" })} <span style="font-weight:400;color:#5f6368">· ${esc(r.byName || r.by || "")}</span></span>
                  <span class="ph-tag red">${r.counts.late} repoussée${r.counts.late > 1 ? "s" : ""}</span>
                  <span class="ph-tag green">${r.counts.early} avancée${r.counts.early > 1 ? "s" : ""}</span></div>`).join("")}</div>`
              : `<div style="font-size:13px;color:#5f6368">Aucun import enregistré pour le moment.</div>`}`;
        const ctx = window.orcDialog({
            id: "psd-history-all", icon: (window.ORC_ICONS || {}).report, width: 560,
            title: "Historique des PSD", subtitle: `${stats.length} style${stats.length > 1 ? "s" : ""} avec des changements`,
            body, actions: [{ label: "Fermer", kind: "fill", onClick: c => c.close() }]
        });
        ctx.root.querySelectorAll("[data-style]").forEach(r => r.onclick = () => { ctx.close(); setTimeout(() => openStyle(r.dataset.style), 250); });
        ctx.root.querySelectorAll("[data-imp]").forEach(r => r.onclick = () => { const i = +r.dataset.imp; ctx.close(); setTimeout(() => showImportSummary(imp[i], imp[i + 1] || null), 250); });
    }

    // ── Puces dans le tableau Details + lien dans le formulaire ─
    function decorate() {
        const st = window.state;
        if (st && st.activeView === "sheet" && st.activeSheet === "details") {
            const rows = st.data.details || [];
            document.querySelectorAll('#table-body td[data-key="PSD"]').forEach(td => {
                if (td.querySelector(".ph-chip")) return;
                const row = rows.find(r => r._rowIndex === +td.dataset.rowIndex);
                const s = row && row["Cust Style Ref"];
                const ev = s && byStyle[key(s)];
                if (!ev || !ev.length) return;
                const n = pushCount(s);
                const b = document.createElement("button");
                b.type = "button"; b.className = "ph-chip " + (n ? "red" : "grey");
                b.title = n ? `PSD repoussée ${n} fois — voir l'historique` : "Voir l'historique de la PSD";
                b.textContent = n ? `↻ ${n}×` : "↻";
                b.addEventListener("click", e => { e.stopPropagation(); openStyle(s); });
                (td.children.length === 1 ? td.firstElementChild : td).appendChild(b);
            });
        }
        // Formulaire « Modifier » (Details)
        const f = document.getElementById("field-PSD");
        if (f && st && st.activeSheet === "details" && st.editingRow != null && !document.getElementById("ph-form-link")) {
            const row = (st.data.details || []).find(r => r._rowIndex === st.editingRow);
            const s = row && row["Cust Style Ref"];
            if (s) {
                const n = pushCount(s), ev = byStyle[key(s)] || [];
                const b = document.createElement("button");
                b.type = "button"; b.id = "ph-form-link"; b.className = "ph-link";
                b.innerHTML = `<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M13 3a9 9 0 00-9 9H1l3.89 3.89.07.14L9 12H6c0-3.87 3.13-7 7-7s7 3.13 7 7-3.13 7-7 7c-1.93 0-3.68-.79-4.94-2.06l-1.42 1.42A8.954 8.954 0 0013 21a9 9 0 000-18zm-1 5v5l4.28 2.54.72-1.21-3.5-2.08V8H12z"/></svg>
                    Historique PSD${ev.length ? ` · ${n ? "repoussée " + n + "×" : ev.length + " changement" + (ev.length > 1 ? "s" : "")}` : ""}`;
                b.onclick = e => { e.preventDefault(); openStyle(s); };
                f.insertAdjacentElement("afterend", b);
            }
        }
    }

    function hookRender() {
        if (typeof window.renderTable !== "function" || window.renderTable._ph) return false;
        const orig = window.renderTable;
        const w = function () { const r = orig.apply(this, arguments); try { decorate(); } catch (e) { console.warn("[PSD historique]", e); } return r; };
        Object.assign(w, orig);   // garde les marqueurs d'autres modules (_awb…)
        w._ph = true;
        window.renderTable = w;
        try { renderTable = w; } catch (_) {}
        return true;
    }

    // Une base par utilisateur : l'historique ne montre que la base ouverte.
    // Les anciens enregistrements (sans « base ») appartiennent à la base de l'admin.
    const ADMIN = "mcformation1@gmail.com";
    function curBase() {
        if (typeof window.orcDbOwner === "function") return window.orcDbOwner();
        return ((window.currentUser && window.currentUser.email) || "").toLowerCase();
    }
    const mine = d => (d.base || ADMIN) === curBase();
    function start() {
        if (started) return; started = true;
        db = firebase.firestore();
        css();
        const isAdmin = ((window.currentUser && window.currentUser.email) || "").toLowerCase() === ADMIN;
        // Admin : lit tout puis filtre ; utilisateur : seulement sa base (règles Firestore)
        const q = (col, n) => isAdmin ? db.collection(col).orderBy("at", "desc").limit(n) : db.collection(col).where("base", "==", curBase()).limit(n);
        const byAt = (a, b) => (b.at || 0) - (a.at || 0);
        q("psd_history", 3000).onSnapshot(snap => {
            history = snap.docs.map(d => d.data()).filter(mine).sort(byAt);
            rebuild(); decorate();
        }, e => console.warn("[PSD historique] lecture :", e.code || e));
        q("psd_imports", isAdmin ? 60 : 30).onSnapshot(snap => {
            imports = snap.docs.map(d => d.data()).filter(mine).sort(byAt).slice(0, 12);
        }, e => console.warn("[PSD imports] lecture :", e.code || e));
        let pend = false;
        new MutationObserver(() => { if (pend) return; pend = true; requestAnimationFrame(() => { pend = false; decorate(); }); })
            .observe(document.body, { childList: true, subtree: true });
        console.log("[ORCHESTRA] Historique PSD ✓");
    }

    window.orcPsdHistory = openStyle;
    window.orcPsdHistoryAll = openOverview;

    // Accroches (les fonctions de l'app arrivent à des moments différents)
    let tries = 0;
    const t = setInterval(() => {
        hookQuickUpdate(); hookSaveForm(); hookImport(); hookRender();
        if (window.currentUser && window.currentUser.email && window.firebase && window.currentUser.uid !== "mock-uid") start();
        if (++tries > 120 || (started && window.quickUpdate?._ph && window.saveForm?._ph && window._psdApplyUpdates?._ph && window.renderTable?._ph)) clearInterval(t);
    }, 500);
})();
