// ============================================================
//  ORCHESTRA — Dashboard : cartes compactes, étapes et vues
//  Fichier : js/dash-cards.js — à charger APRÈS app.js,
//            sip-patch.js, bdc-upload.js et smartAlerts.js
//
//  • 3 vues : Cartes (compactes, 4-5 par ligne) · Grandes photos
//    (l'affichage d'avant) · Liste (tableau triable)
//  • Sur chaque carte : statut, CTL · collection · type,
//    quantité · prix, Ex-Fty, et une barre en 4 étapes
//    Artwork · Trims · Sample · Shipment
//  • Pastilles par client (synchronisées avec « Tous les clients »)
//    et tri par Ex-Fty / quantité / style
//  • Les boutons de chaque carte (Fiche, Image, TP, Infos, BDC)
//    restent les mêmes, en barre en bas de la carte.
// ============================================================
(function () {
    "use strict";

    const KEY_VIEW = "orc_dash_view", KEY_SORT = "orc_dash_sort";
    const FONT = `"Google Sans","Google Sans Text",Roboto,"Segoe UI",Arial,sans-serif`;
    const get = (k, d) => { try { return localStorage.getItem(k) || d; } catch (_) { return d; } };
    const set = (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} };
    const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const view = () => get(KEY_VIEW, "cards");
    const sortBy = () => get(KEY_SORT, "exfty");
    const ds = () => document.getElementById("dashboard-screen");
    const today0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
    const toDate = v => { if (!v) return null; const d = new Date(v); if (isNaN(d)) return null; d.setHours(0, 0, 0, 0); return d; };
    const fmtD = d => d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) + (Math.abs(d - new Date()) > 200 * 864e5 ? " " + d.getFullYear() : "");
    const low = v => String(v || "").trim().toLowerCase();

    // ── Données du style ─────────────────────────────────────
    function rowOf(card) {
        const st = card.dataset.styleRaw || "", cl = card.dataset.clientRaw || "";
        return (window.state?.data?.details || []).find(r => (r["Cust Style Ref"] || "") === st && (r.Client || r.Coll || "") === cl) || null;
    }
    const sameStyle = (x, st, cl) => (x.Style || "") === st && (!x.Client || !cl || x.Client === cl);

    // Étapes : "done" fait · "prog" en cours · "bad" bloqué · "" pas commencé
    function steps(r, st, cl) {
        const t = today0();
        const ord = (window.state?.data?.ordering || []).filter(o => sameStyle(o, st, cl) && !/cancel/i.test(o.Status || ""));
        const smp = (window.state?.data?.sample || []).filter(s => sameStyle(s, st, cl));

        // Artwork (colonne Artwork Approval de Ordering)
        const aw = ord.map(o => low(o["Artwork Approval"])).filter(Boolean);
        let a = "", aTip = "Artwork : rien de suivi";
        if (aw.length) {
            const ok = aw.filter(v => /approv/.test(v)).length;
            if (aw.some(v => /reject/.test(v))) { a = "bad"; aTip = "Artwork : rejeté"; }
            else if (ok === aw.length) { a = "done"; aTip = `Artwork : ${ok}/${aw.length} approuvé${ok > 1 ? "s" : ""}`; }
            else { a = "prog"; aTip = `Artwork : ${ok}/${aw.length} approuvé${ok > 1 ? "s" : ""}`; }
        }

        // Trims (Ordering : livré / en retard)
        let tr = "", tTip = "Trims : aucune commande";
        if (ord.length) {
            const del = ord.filter(o => /deliver|livr/i.test(o["Delivery Status"] || "")).length;
            const late = ord.filter(o => { const d = toDate(o["Ready Date"]); return d && d < t && !/deliver|livr/i.test(o["Delivery Status"] || ""); }).length;
            if (del === ord.length) { tr = "done"; tTip = `Trims : ${del}/${ord.length} livrés`; }
            else if (late) { tr = "bad"; tTip = `Trims : ${late} en retard · ${del}/${ord.length} livrés`; }
            else { tr = "prog"; tTip = `Trims : ${del}/${ord.length} livrés`; }
        }

        // Sample (dernier PPS en priorité)
        let s = "", sTip = "Sample : aucun";
        if (smp.length) {
            const pps = smp.filter(x => /pps|pp sample|pre.?prod/i.test(x.Type || ""));
            const last = (pps.length ? pps : smp)[(pps.length ? pps : smp).length - 1];
            const ap = low(last.Approval);
            const lbl = last.Type || "Sample";
            if (/approv/.test(ap) && pps.length) { s = "done"; sTip = `${lbl} : approuvé`; }
            else if (/reject/.test(ap)) { s = "bad"; sTip = `${lbl} : rejeté`; }
            else { s = "prog"; sTip = `${lbl} : ${/approv/.test(ap) ? "approuvé (PPS à venir)" : "en attente"}`; }
        }

        // Shipment (Ex-Fty passé = parti ; PSD passé = en production)
        let sh = "", shTip = "Shipment : pas encore en production";
        const ex = toDate(r && (r["Possible etd"] || r["Possible Vsl date"]));
        const psdRaw = r && r.PSD;
        const psd = typeof window._psdInfo === "function" ? (window._psdInfo(psdRaw) || {}).date : toDate(psdRaw);
        if (ex && ex < t) { sh = "done"; shTip = `Shipment : parti (Ex-Fty ${fmtD(ex)})`; }
        else if (psd && psd < t) { sh = "prog"; shTip = "Shipment : en production"; }

        return [[a, aTip], [tr, tTip], [s, sTip], [sh, shTip]];
    }

    function statusCls(v) {
        const s = low(v);
        if (/confirm|ok|approv/.test(s)) return "ok";
        if (/pend|wait|attente/.test(s)) return "wait";
        if (/cancel|annul|drop/.test(s)) return "off";
        return "neutral";
    }

    // ── Habillage des cartes ─────────────────────────────────
    function enhanceCard(card) {
        const r = rowOf(card);
        const st = card.dataset.styleRaw || "", cl = card.dataset.clientRaw || "";
        card.querySelectorAll(".dbc-x").forEach(e => e.remove());

        // Pastille de statut sur la photo
        const img = card.querySelector(".dbs-sc-img-wrap");
        if (card.dataset.status) {
            const p = document.createElement("span");
            p.className = "dbc-x dbc-status dbc-s-" + statusCls(card.dataset.status);
            p.textContent = card.dataset.status;
            card.appendChild(p);
        }

        // Infos compactes
        const head = card.querySelector(".dbs-sc-head");
        if (head && r) {
            const ctl = r.CTLStyleRef || r["CTL Style Ref"] || "";
            const meta = [ctl, r.Coll, r["Style Type"]].filter(Boolean).map(esc).join(" · ");
            const qty = +r["Conf Total"] ? (+r["Conf Total"]).toLocaleString("fr-FR") + " u." : "";
            const pr = r["Approved Price $"] ? "$" + esc(r["Approved Price $"]) : (r["Target Price $"] ? "$" + esc(r["Target Price $"]) + " (cible)" : "");
            const ex = toDate(r["Possible etd"] || r["Possible Vsl date"]);
            let exHtml = `<span class="dbc-ex dbc-ex-none">Pas d'Ex-Fty</span>`;
            if (ex) {
                const diff = Math.round((ex - today0()) / 864e5);
                const cls = diff < 0 ? "past" : diff <= 14 ? "near" : "far";
                exHtml = `<span class="dbc-ex dbc-ex-${cls}" title="${diff < 0 ? "Ex-Fty passée" : diff === 0 ? "Ex-Fty aujourd'hui" : "Ex-Fty dans " + diff + " j"}">Ex-Fty ${esc(fmtD(ex))}</span>`;
            }
            const box = document.createElement("div");
            box.className = "dbc-x dbc-info";
            const stp = steps(r, st, cl);
            box.innerHTML = `
                ${meta ? `<div class="dbc-meta">${meta}</div>` : ""}
                <div class="dbc-foot"><span class="dbc-qty">${[qty, pr].filter(Boolean).join(" · ") || "&nbsp;"}</span>${exHtml}</div>
                <div class="dbc-steps" role="img" aria-label="${esc(stp.map(x => x[1]).join(". "))}">
                    ${stp.map(([c, tip]) => `<i class="${c ? "dbc-" + c : ""}" title="${esc(tip)}"></i>`).join("")}
                </div>`;
            head.insertAdjacentElement("afterend", box);
        }

        // Ordre de tri
        card.style.order = String(orderOf(card, r));
    }

    function orderOf(card, r) {
        const s = sortBy();
        if (s === "qty") return -Math.round(+(r && r["Conf Total"]) || 0);
        if (s === "style") return 0; // ordre alphabétique géré à part
        const ex = toDate(r && (r["Possible etd"] || r["Possible Vsl date"]));
        if (!ex) return 999999;
        const diff = Math.round((ex - today0()) / 864e5);
        // À venir d'abord (la plus proche en premier), puis les Ex-Fty passées (la plus récente en premier)
        return diff >= 0 ? diff : 500000 - diff;
    }

    function sortWraps() {
        const el = ds(); if (!el) return;
        if (sortBy() !== "style") return;
        el.querySelectorAll(".dbs-cards-wrap").forEach(w => {
            [...w.querySelectorAll(":scope > .dbs-sc")]
                .sort((a, b) => (a.dataset.styleRaw || "").localeCompare(b.dataset.styleRaw || ""))
                .forEach((c, i) => { c.style.order = String(i); });
        });
    }

    function enhanceAll() {
        const el = ds(); if (!el) return;
        el.classList.remove("dbv-cards", "dbv-photos", "dbv-list");
        el.classList.add("dbv-" + view());
        el.querySelectorAll(".dbs-sc").forEach(c => { try { enhanceCard(c); } catch (e) { console.warn("[dash-cards]", e); } });
        sortWraps();
        bar();
        if (view() === "list") renderList();
        else { const l = document.getElementById("dbc-list"); if (l) l.style.display = "none"; }
    }

    // ── Barre : clients · tri · vues ─────────────────────────
    function bar() {
        const el = ds(); if (!el || !el.parentNode) return;
        let b = document.getElementById("dbc-bar");
        if (!b) {
            b = document.createElement("div");
            b.id = "dbc-bar";
            el.parentNode.insertBefore(b, el);
        }
        const details = window.state?.data?.details || [];
        const counts = {};
        details.forEach(r => { const c = r.Client || r.Coll || ""; if (c) counts[c] = (counts[c] || 0) + 1; });
        const sel = document.getElementById("db-client-filter");
        const cur = sel ? sel.value : "";
        const chips = [`<button type="button" class="dbc-chip${!cur ? " on" : ""}" data-client="">Tous · ${details.length}</button>`]
            .concat(Object.keys(counts).sort().map(c => `<button type="button" class="dbc-chip${cur === c ? " on" : ""}" data-client="${esc(c)}">${esc(c)} · ${counts[c]}</button>`));
        const v = view(), s = sortBy();
        b.innerHTML = `
            <div class="dbc-chips">${Object.keys(counts).length > 1 ? chips.join("") : ""}</div>
            ${typeof window.orcImportStylesButton === "function" ? window.orcImportStylesButton() : ""}
            <label class="dbc-sort"><span>Trier</span>
                <select aria-label="Trier les styles">
                    <option value="exfty"${s === "exfty" ? " selected" : ""}>Ex-Fty la plus proche</option>
                    <option value="qty"${s === "qty" ? " selected" : ""}>Quantité</option>
                    <option value="style"${s === "style" ? " selected" : ""}>Style (A → Z)</option>
                </select></label>
            <div class="dbc-seg" role="group" aria-label="Affichage">
                <button type="button" data-v="cards" class="${v === "cards" ? "on" : ""}" title="Cartes compactes">Cartes</button>
                <button type="button" data-v="photos" class="${v === "photos" ? "on" : ""}" title="Grandes cartes avec tous les champs">Grandes photos</button>
                <button type="button" data-v="list" class="${v === "list" ? "on" : ""}" title="Tableau">Liste</button>
            </div>
            <div class="dbc-legend${v === "photos" ? " hide" : ""}">Étapes : Artwork · Trims · Sample · Shipment
                <span><i class="dbc-done"></i>fait</span><span><i class="dbc-prog"></i>en cours</span><span><i class="dbc-bad"></i>bloqué</span><span><i></i>pas commencé</span></div>`;
        b.querySelectorAll(".dbc-chip").forEach(btn => btn.onclick = () => {
            if (!sel) return;
            sel.value = btn.dataset.client;
            sel.dispatchEvent(new Event("change", { bubbles: true }));
            bar();
        });
        b.querySelector("select").onchange = e => { set(KEY_SORT, e.target.value); enhanceAll(); };
        b.querySelectorAll(".dbc-seg button").forEach(btn => btn.onclick = () => { set(KEY_VIEW, btn.dataset.v); enhanceAll(); });
        syncVisible();
    }

    function syncVisible() {
        const el = ds(), b = document.getElementById("dbc-bar"), l = document.getElementById("dbc-list");
        if (!el) return;
        const visible = el.style.display !== "none";
        if (b) b.style.display = visible ? "" : "none";
        if (l) l.style.display = visible && view() === "list" ? "" : "none";
    }

    // ── Vue Liste ────────────────────────────────────────────
    function hiddenUp(n) { while (n && n !== document.body) { if (n.classList && n.classList.contains("db-hidden")) return true; n = n.parentNode; } return false; }
    function renderList() {
        const el = ds(); if (!el) return;
        let l = document.getElementById("dbc-list");
        if (!l) { l = document.createElement("div"); l.id = "dbc-list"; el.parentNode.insertBefore(l, el.nextSibling); }
        const cards = [...el.querySelectorAll(".dbs-sc")].filter(c => !hiddenUp(c));
        const items = cards.map(c => ({ c, r: rowOf(c) })).filter(x => x.r);
        const s = sortBy();
        items.sort((a, b) => s === "qty" ? (+b.r["Conf Total"] || 0) - (+a.r["Conf Total"] || 0)
            : s === "style" ? (a.c.dataset.styleRaw || "").localeCompare(b.c.dataset.styleRaw || "")
            : orderOf(a.c, a.r) - orderOf(b.c, b.r));
        const rows = items.map(({ c, r }, i) => {
            const st = c.dataset.styleRaw || "", cl = c.dataset.clientRaw || "";
            const ex = toDate(r["Possible etd"] || r["Possible Vsl date"]);
            const diff = ex ? Math.round((ex - today0()) / 864e5) : null;
            const exCls = diff == null ? "none" : diff < 0 ? "past" : diff <= 14 ? "near" : "far";
            const img = r._imageUrl ? `<img src="${esc(r._imageUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="dbc-noimg"></span>`;
            const stp = steps(r, st, cl);
            return `<tr data-i="${i}">
                <td class="dbc-l-img">${img}</td>
                <td><div class="dbc-l-st">${esc(st)}</div><div class="dbc-l-sub">${esc([r.Theme, r["Age Group"]].filter(Boolean).join(" · "))}</div></td>
                <td>${esc(r.CTLStyleRef || r["CTL Style Ref"] || "—")}</td>
                <td>${esc(cl || "—")}</td>
                <td>${esc(r["Style Type"] || "—")}</td>
                <td class="dbc-num">${+r["Conf Total"] ? (+r["Conf Total"]).toLocaleString("fr-FR") : "—"}</td>
                <td class="dbc-num">${r["Approved Price $"] ? "$" + esc(r["Approved Price $"]) : "—"}</td>
                <td><span class="dbc-ex dbc-ex-${exCls}">${ex ? esc(fmtD(ex)) : "—"}</span></td>
                <td>${r.Status ? `<span class="dbc-status dbc-inline dbc-s-${statusCls(r.Status)}">${esc(r.Status)}</span>` : "—"}</td>
                <td><div class="dbc-steps dbc-steps-sm">${stp.map(([k, tip]) => `<i class="${k ? "dbc-" + k : ""}" title="${esc(tip)}"></i>`).join("")}</div></td>
            </tr>`;
        }).join("");
        l.innerHTML = items.length ? `
            <div class="dbc-l-wrap"><table class="dbc-l">
                <thead><tr><th></th><th>Style</th><th>CTL Style Ref</th><th>Client</th><th>Type</th><th class="dbc-num">Qty</th><th class="dbc-num">Prix</th><th>Ex-Fty</th><th>Statut</th><th>Étapes</th></tr></thead>
                <tbody>${rows}</tbody></table></div>
            <div class="dbc-l-hint">Cliquez sur une ligne pour ouvrir la carte du style (Fiche, Image, TP, Infos, BDC).</div>`
            : `<div class="dbc-l-empty">Aucun style pour ces filtres.</div>`;
        l.querySelectorAll("tbody tr").forEach(tr => tr.onclick = e => {
            if (e.target.tagName === "IMG" && typeof window.openImageLightbox === "function") {
                const it = items[+tr.dataset.i]; window.openImageLightbox(e.target.src, it.c.dataset.styleRaw || "", ""); return;
            }
            const it = items[+tr.dataset.i]; if (!it) return;
            set(KEY_VIEW, "cards"); enhanceAll();
            setTimeout(() => {
                it.c.scrollIntoView({ behavior: "smooth", block: "center" });
                it.c.classList.add("dbc-flash"); setTimeout(() => it.c.classList.remove("dbc-flash"), 1800);
            }, 60);
        });
        syncVisible();
    }

    // ── Styles ───────────────────────────────────────────────
    function css() {
        if (document.getElementById("dbc-css")) return;
        const st = document.createElement("style");
        st.id = "dbc-css";
        st.textContent = `
        #dbc-bar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin: 4px 0 14px; font-family: ${FONT}; }
        #dbc-bar .dbc-chips { display: flex; gap: 8px; flex-wrap: wrap; flex: 1; min-width: 0; }
        .dbc-chip { height: 32px; padding: 0 14px; border-radius: 8px; border: 1px solid #747775; background: #fff; color: #444746;
            font: 500 13px ${FONT}; cursor: pointer; white-space: nowrap; }
        .dbc-chip:hover { background: #F1F3F4; }
        .dbc-chip.on { background: #D3E3FD; border-color: #D3E3FD; color: #041E49; }
        .dbc-sort { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: #444746; }
        .dbc-sort select { height: 32px; border: 1px solid #747775; border-radius: 8px; padding: 0 8px; background: #fff; font: 400 13px ${FONT}; color: #1F1F1F; cursor: pointer; }
        .dbc-seg { display: inline-flex; border: 1px solid #747775; border-radius: 18px; overflow: hidden; }
        .dbc-seg button { height: 32px; padding: 0 14px; border: none; border-left: 1px solid #747775; background: #fff; color: #444746; font: 500 13px ${FONT}; cursor: pointer; }
        .dbc-seg button:first-child { border-left: none; }
        .dbc-seg button:hover { background: #F1F3F4; }
        .dbc-seg button.on { background: #C2E7FF; color: #001D35; }
        .dbc-legend { flex-basis: 100%; display: flex; gap: 14px; flex-wrap: wrap; font-size: 12px; color: #5F6368; }
        .dbc-legend.hide { display: none; }
        .dbc-legend i { display: inline-block; width: 14px; height: 5px; border-radius: 3px; background: #E8EAED; margin-right: 5px; vertical-align: middle; }

        .dbc-steps { display: flex; gap: 3px; margin-top: 8px; }
        .dbc-steps i { flex: 1; height: 5px; border-radius: 3px; background: #E8EAED; }
        .dbc-steps-sm { width: 96px; margin: 0; }
        i.dbc-done { background: #34A853 !important; } i.dbc-prog { background: #F9AB00 !important; } i.dbc-bad { background: #EA4335 !important; }

        .dbc-status { position: absolute; top: 8px; left: 8px; z-index: 2; display: inline-flex; align-items: center; gap: 5px; height: 22px; padding: 0 9px;
            border-radius: 11px; font: 500 11.5px ${FONT}; background: #F1F3F4; color: #444746; }
        .dbc-status::before { content: ""; width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
        .dbc-status.dbc-inline { position: static; }
        .dbc-s-ok { background: #E6F4EA; color: #137333; } .dbc-s-wait { background: #FEF7E0; color: #B06000; } .dbc-s-off { background: #F1F3F4; color: #5F6368; }
        .dbc-ex { display: inline-flex; align-items: center; height: 22px; padding: 0 8px; border-radius: 11px; font: 500 11.5px ${FONT}; white-space: nowrap; background: #F1F3F4; color: #444746; }
        .dbc-ex-near { background: #FEF7E0; color: #B06000; } .dbc-ex-past { background: #E8F0FE; color: #1967D2; } .dbc-ex-none { color: #80868B; background: transparent; padding: 0; }

        /* Les éléments ajoutés n'apparaissent qu'en vue Cartes */
        html body #dashboard-screen:not(.dbv-cards) .dbc-x { display: none !important; }

        /* ── Vue Cartes ── */
        html body #dashboard-screen.dbv-cards .dbs-cards-wrap { display: grid !important; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)) !important; gap: 12px !important; }
        html body #dashboard-screen.dbv-cards .dbs-sc { width: auto !important; max-width: none !important; min-width: 0 !important; margin: 0 !important; display: flex !important; flex-direction: column;
            border-radius: 14px !important; overflow: hidden; transition: box-shadow .15s; }
        html body #dashboard-screen.dbv-cards .dbs-sc:hover { box-shadow: 0 1px 3px rgba(60,64,67,.3), 0 4px 8px 3px rgba(60,64,67,.15) !important; }
        html body #dashboard-screen.dbv-cards .dbs-sc-img-wrap { height: 136px !important; min-height: 0 !important; position: relative; background: #F8F9FA; }
        html body #dashboard-screen.dbv-cards .dbs-sc-img { width: 100% !important; height: 100% !important; object-fit: contain !important; padding: 8px; box-sizing: border-box; }
        html body #dashboard-screen.dbv-cards .dbs-sc-body { padding: 10px 12px 0 !important; flex: 1; display: flex; flex-direction: column; }
        html body #dashboard-screen.dbv-cards .dbs-sc { position: relative !important; }
        html body #dashboard-screen.dbv-cards .dbs-sc-head { display: block !important; margin: 0 !important; padding: 0 !important; }
        html body #dashboard-screen.dbv-cards .dbs-sc-id { padding: 0 !important; margin: 0 !important; }
        html body #dashboard-screen.dbv-cards .dbs-sc-code { font: 500 14px ${FONT} !important; color: #1F1F1F !important; }
        html body #dashboard-screen.dbv-cards .dbs-sc-desc { display: block; font-size: 11.5px !important; color: #5F6368 !important; font-style: normal !important; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        html body #dashboard-screen.dbv-cards .dbs-exfty-wrap,
        html body #dashboard-screen.dbv-cards .dbs-sc-sep,
        html body #dashboard-screen.dbv-cards .dbs-sc-fields,
        html body #dashboard-screen.dbv-cards .sc-colors-wrap,
        html body #dashboard-screen.dbv-cards .dbs-pps-badge,
        html body #dashboard-screen.dbv-cards .dbs-sc-status-row { display: none !important; }
        .dbc-info { margin-top: 4px; }
        .dbc-meta { font-size: 12px; color: #5F6368; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .dbc-foot { display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-top: 6px; }
        .dbc-qty { font-size: 12px; color: #444746; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        html body #dashboard-screen.dbv-cards .dbs-card-toolbar { margin-top: auto !important; padding: 4px 6px 6px !important; gap: 2px !important; border-top: 1px solid #F1F3F4 !important; }
        html body #dashboard-screen.dbv-cards .dbs-sc-body + .dbs-card-toolbar, html body #dashboard-screen.dbv-cards .dbs-card-toolbar { margin-top: 10px !important; }
        html body #dashboard-screen.dbv-cards .dbs-tb-btn { flex-direction: column !important; gap: 3px !important; padding: 6px 0 5px !important; border: none !important; background: transparent !important;
            border-radius: 8px !important; font: 500 10.5px ${FONT} !important; color: #444746 !important; min-width: 0; }
        html body #dashboard-screen.dbv-cards .dbs-tb-btn i { font-size: 17px !important; }
        html body #dashboard-screen.dbv-cards .dbs-tb-btn:hover { background: #F1F3F4 !important; color: #0B57D0 !important; }
        html body #dashboard-screen.dbv-cards .dbs-tb-btn.has-tp, html body #dashboard-screen.dbv-cards .dbs-tb-btn.has-img, html body #dashboard-screen.dbv-cards .dbs-tb-btn.has-bdc { color: #0B57D0 !important; }
        html body #dashboard-screen.dbv-cards .sa-card-badge { z-index: 2; }

        /* Client : bandeau fin au-dessus des cartes */
        html body #dashboard-screen.dbv-cards .dbs-cli-block { display: block !important; }
        html body #dashboard-screen.dbv-cards .dbs-sidebar { display: flex !important; flex-direction: row !important; align-items: center !important; gap: 16px !important; width: auto !important;
            min-width: 0 !important; max-width: none !important; border: none !important; border-bottom: 1px solid #E0E3E7 !important; padding: 10px 16px !important; background: transparent !important; position: static !important; }
        html body #dashboard-screen.dbv-cards .dbs-bar-chart, html body #dashboard-screen.dbv-cards .dbs-bar-sep { display: none !important; }
        html body #dashboard-screen.dbv-cards .dbs-bar-kpis { display: flex !important; flex-direction: row !important; gap: 8px !important; margin-left: auto !important; }
        html body #dashboard-screen.dbv-cards .dbs-bar-kpi { padding: 4px 12px !important; border-radius: 12px !important; display: flex !important; align-items: baseline; gap: 5px; }
        html body #dashboard-screen.dbv-cards .dbs-main { padding: 12px 16px 16px !important; }

        html body #dashboard-screen .dbs-sc.dbc-flash { box-shadow: 0 0 0 3px #A8C7FA !important; }

        /* ── Vue Liste ── */
        html body #dashboard-screen.dbv-list { display: none !important; }
        #dbc-list { font-family: ${FONT}; }
        .dbc-l-wrap { background: #fff; border: 1px solid #E0E3E7; border-radius: 16px; overflow: auto; }
        .dbc-l { width: 100%; border-collapse: collapse; font-size: 13px; }
        .dbc-l th { text-transform: none !important; letter-spacing: 0 !important; text-align: left; font: 500 12.5px ${FONT}; color: #5F6368; background: #F8F9FA; padding: 0 10px; height: 44px; border-bottom: 1px solid #E0E3E7; white-space: nowrap; position: sticky; top: 0; }
        .dbc-l td { padding: 8px 10px; border-bottom: 1px solid #F1F3F4; white-space: nowrap; color: #1F1F1F; }
        .dbc-l tbody tr { cursor: pointer; } .dbc-l tbody tr:hover td { background: #F8FAFD; }
        .dbc-l tbody tr:last-child td { border-bottom: none; }
        .dbc-num { text-align: right !important; }
        .dbc-l-img { width: 52px; }
        .dbc-l-img img, .dbc-noimg { width: 40px; height: 48px; border-radius: 8px; object-fit: contain; background: #F1F3F4; display: block; }
        .dbc-l-st { font-weight: 500; } .dbc-l-sub { font-size: 11.5px; color: #5F6368; }
        .dbc-l-hint { font-size: 12px; color: #5F6368; margin: 8px 4px; }
        .dbc-l-empty { padding: 40px; text-align: center; color: #5F6368; background: #fff; border: 1px solid #E0E3E7; border-radius: 16px; }
        @media (max-width: 700px) { .dbc-legend { display: none; } #dbc-bar .dbc-chips { flex-basis: 100%; } }
        `;
        document.head.appendChild(st);
    }

    // ── Branchements ─────────────────────────────────────────
    function wrap(name, after) {
        const f = window[name];
        if (typeof f !== "function" || f.__dbc) return;
        const w = function () { const r = f.apply(this, arguments); try { after(); } catch (e) { console.warn("[dash-cards]", e); } return r; };
        w.__dbc = true;
        window[name] = w;
    }

    let _t = null;
    const soon = () => { clearTimeout(_t); _t = setTimeout(enhanceAll, 60); };

    function init() {
        css();
        wrap("renderDashboard", soon);
        wrap("applyDashboardFilters", () => { if (view() === "list") renderList(); bar(); });
        // Les boutons (Fiche, Image…) et badges d'alerte sont ajoutés par d'autres scripts : on suit les changements
        const el = ds();
        if (el) {
            enhanceAll();
            new MutationObserver(ms => {
                if (ms.some(m => [...m.addedNodes].some(n => n.nodeType === 1 && (n.classList.contains("dbs-szn-block") || n.classList.contains("dbs-sc"))))) soon();
            }).observe(el, { childList: true, subtree: false });
        }
        setInterval(syncVisible, 600);
        console.log("[ORCHESTRA] Dashboard cartes ✓");
    }

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
    else init();
})();
