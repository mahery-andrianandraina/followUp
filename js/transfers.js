// ══════════════════════════════════════════════════════════════
//  ORCHESTRA — Réception des menus envoyés par l'admin
//
//  L'admin envoie des menus depuis sa base (Admin › Bases). L'utilisateur
//  reçoit une demande : « Mahery vous envoie 2 menus ».
//   • Accepter → réception animée (anneau Google, un menu après l'autre),
//     puis bilan et bouton pour ouvrir le menu reçu.
//   • Refuser  → rien n'est ajouté ; l'admin le voit dans l'admin.
//  Firestore : collection « transfers » (status pending → accepted/refused).
// ══════════════════════════════════════════════════════════════
(function () {
    "use strict";

    const esc = v => String(v ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const ICON_INBOX = "M19 3H4.99c-1.11 0-1.98.89-1.98 2L3 19c0 1.1.88 2 1.99 2H19c1.1 0 2-.9 2-2V5c0-1.11-.9-2-2-2zm0 12h-4c0 1.66-1.35 3-3 3s-3-1.34-3-3H4.99V5H19v10z";
    const ICON_TABLE = "M3 3v18h18V3H3zm8 16H5v-6h6v6zm0-8H5V5h6v6zm8 8h-6v-6h6v6zm0-8h-6V5h6v6z";
    const ICON_OK = "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z";
    const ICON_ERR = "M12 2C6.47 2 2 6.47 2 12s4.47 10 10 10 10-4.47 10-10S17.53 2 12 2zm5 13.59L15.59 17 12 13.41 8.41 17 7 15.59 10.59 12 7 8.41 8.41 7 12 10.59 15.59 7 17 8.41 13.41 12 17 15.59z";
    const svg = (d, c, sz) => `<svg viewBox="0 0 24 24" width="${sz || 20}" height="${sz || 20}"><path d="${d}" fill="${c || "currentColor"}"/></svg>`;
    const ring = sz => `<svg class="tr-ring" width="${sz}" height="${sz}" viewBox="0 0 50 50"><circle cx="25" cy="25" r="20"/></svg>`;

    function css() {
        if (document.getElementById("tr-css")) return;
        const st = document.createElement("style");
        st.id = "tr-css";
        st.textContent = `
        @keyframes trSpin{to{transform:rotate(360deg)}}
        @keyframes trDash{0%{stroke-dasharray:1 150;stroke-dashoffset:0}50%{stroke-dasharray:90 150;stroke-dashoffset:-35}100%{stroke-dasharray:90 150;stroke-dashoffset:-124}}
        @keyframes trCol{0%,100%{stroke:#4285F4}25%{stroke:#EA4335}50%{stroke:#FBBC05}75%{stroke:#34A853}}
        @keyframes trPop{0%{transform:scale(.4);opacity:0}70%{transform:scale(1.12)}100%{transform:scale(1);opacity:1}}
        .tr-ring{animation:trSpin 1.4s linear infinite;display:block}
        .tr-ring circle{fill:none;stroke-width:5;stroke-linecap:round;animation:trDash 1.4s ease-in-out infinite,trCol 5.6s ease-in-out infinite}
        .tr-pop{animation:trPop .4s ease-out both}
        .tr-sub{font-size:14px;color:#444746;line-height:20px;margin:0 0 14px}
        .tr-it{display:flex;align-items:center;gap:12px;padding:10px 14px;border-radius:14px;background:#f8fafd;margin-bottom:8px;font-size:14px;color:#1f1f1f}
        .tr-it .st{width:22px;height:22px;display:flex;align-items:center;justify-content:center;flex-shrink:0;color:#0b57d0}
        .tr-it .n{margin-left:auto;font-size:12.5px;color:#5f6368;white-space:nowrap}
        .tr-wait{width:14px;height:14px;border-radius:50%;border:2px solid #c4c7c5;display:block}
        .tr-note{font-size:12.5px;color:#041e49;background:#e8f0fe;border-radius:12px;padding:10px 12px;margin-top:6px;line-height:18px}
        .tr-bar{height:4px;border-radius:2px;background:#e3e3e3;overflow:hidden;margin:0 0 14px}
        .tr-bar i{display:block;height:100%;width:0;background:linear-gradient(90deg,#4285F4,#EA4335,#FBBC05,#34A853);transition:width .5s}
        .tr-big{display:flex;justify-content:center;margin:4px 0 12px}
        .tr-err{font-size:13px;color:#a50e0e;background:#fce8e6;border-radius:12px;padding:10px 12px;margin-top:6px}`;
        document.head.appendChild(st);
    }

    const me = () => String((window.currentUser && window.currentUser.email) || "").toLowerCase();
    const plural = (n, w) => `${n} ${w}${n > 1 ? "s" : ""}`;
    const fmtWhen = ms => {
        const d = new Date(ms); if (isNaN(d)) return "";
        const t = d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
        return new Date().toDateString() === d.toDateString() ? "aujourd'hui à " + t : "le " + d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) + " à " + t;
    };

    async function step(body) {
        const url = window.GOOGLE_APPS_SCRIPT_URL;
        const r = await fetch(url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, redirect: "follow",
            body: JSON.stringify(Object.assign({ action: "DB_TRANSFER_STEP" }, body)) });
        const j = await r.json();
        if (j.status !== "ok") throw new Error(j.message || "Erreur Apps Script");
        return j;
    }

    // ── File d'attente : une demande à la fois ───────────────────
    const queue = [], handled = new Set();
    let showing = false;
    function next() {
        if (showing || !queue.length) return;
        const t = queue.shift();
        if (handled.has(t.id)) return next();
        showing = true;
        const go = () => openRequest(t, () => { showing = false; setTimeout(next, 500); });
        if (typeof window.orcWhenAppReady === "function") window.orcWhenAppReady(go); else go();
    }

    function openRequest(t, done) {
        if (typeof window.orcDialog !== "function") { done(); return; }
        css();
        handled.add(t.id);
        const sheets = (t.sheets || []).map(s => typeof s === "string" ? { name: s, rows: 0 } : s);
        const total = sheets.reduce((a, s) => a + (s.rows || 0), 0);
        const sender = t.byName || "L'admin";
        let state = "ask", report = [];

        const body = () => {
            if (state === "ask") return `
                <p class="tr-sub">Ces lignes seront ajoutées à votre base. Rien de ce que vous avez déjà ne sera effacé.</p>
                ${sheets.map(s => `<div class="tr-it"><span class="st">${svg(ICON_TABLE, "#0b57d0", 18)}</span>${esc(s.name)}<span class="n">${s.rows ? plural(s.rows, "ligne") : ""}</span></div>`).join("")}
                <div class="tr-note">Envoyé ${esc(fmtWhen(t.createdAt))}${t.skipDuplicates !== false ? " · les lignes déjà présentes chez vous seront ignorées" : ""}.</div>`;
            if (state === "run") return `
                <div class="tr-big">${ring(48)}</div>
                <div class="tr-bar"><i id="tr-pb"></i></div>
                ${sheets.map((s, i) => `<div class="tr-it"><span class="st" id="tr-s${i}"><span class="tr-wait"></span></span>${esc(s.name)}<span class="n" id="tr-n${i}">en attente</span></div>`).join("")}`;
            if (state === "done") {
                const added = report.reduce((a, r) => a + (r.added || 0), 0);
                return `<div class="tr-big tr-pop">${svg(ICON_OK, "#188038", 56)}</div>
                    <p class="tr-sub" style="text-align:center">${report.map(r => `<b>${esc(r.name)}</b> : ${plural(r.added || 0, "ligne")} ajoutée${(r.added || 0) > 1 ? "s" : ""}` +
                        (r.skipped ? `, ${r.skipped} déjà présente${r.skipped > 1 ? "s" : ""}` : "") + (r.created ? " (nouveau menu)" : "")).join("<br>")}</p>
                    ${added ? "" : `<div class="tr-note">Toutes les lignes étaient déjà dans votre base.</div>`}`;
            }
            if (state === "refused") return `<p class="tr-sub">Rien n'a été ajouté à votre base. ${esc(sender)} est prévenu.</p>`;
            return `<div class="tr-big">${svg(ICON_ERR, "#d93025", 48)}</div><div class="tr-err">${esc(t._err || "La réception a échoué.")}</div>
                <p class="tr-sub" style="margin-top:12px">Les menus déjà reçus restent dans votre base. Prévenez ${esc(sender)} si besoin.</p>`;
        };
        const titles = {
            ask: `${esc(sender)} vous envoie ${plural(sheets.length, "menu")}`,
            run: "Réception en cours…",
            done: "",
            refused: "Transfert refusé",
            fail: "Réception interrompue"
        };

        let ctxRef = null;
        const paint = () => {
            if (!ctxRef) return;
            const box = ctxRef.root.querySelector(".tr-body"); if (box) box.innerHTML = body();
            const h = ctxRef.root.querySelector("#tr-title");
            if (h) h.innerHTML = state === "done" ? `${plural(report.reduce((a, r) => a + (r.added || 0), 0), "ligne")} reçue${report.reduce((a, r) => a + (r.added || 0), 0) > 1 ? "s" : ""}` : titles[state];
            const show = (id, on) => { const b = ctxRef.root.querySelector("#" + id); if (b) b.style.display = on ? "" : "none"; };
            show("tr-refuse", state === "ask"); show("tr-accept", state === "ask");
            show("tr-close", state === "done" || state === "refused" || state === "fail");
            show("tr-open", state === "done" && report.length > 0);
        };

        async function accept() {
            state = "run"; paint();
            const pb = () => ctxRef.root.querySelector("#tr-pb");
            for (let i = 0; i < sheets.length; i++) {
                const s = ctxRef.root.querySelector("#tr-s" + i), n = ctxRef.root.querySelector("#tr-n" + i);
                if (s) s.innerHTML = ring(20);
                if (n) n.textContent = "ajout…";
                try {
                    const j = await step({ id: t.id, sheet: sheets[i].name });
                    const it = j.item || { name: sheets[i].name, added: 0 };
                    report.push(it);
                    if (s) s.innerHTML = `<span class="tr-pop" style="display:flex">${svg(ICON_OK, "#188038", 22)}</span>`;
                    if (n) n.textContent = plural(it.added || 0, "ligne");
                    const b = pb(); if (b) b.style.width = ((i + 1) / sheets.length * 100) + "%";
                } catch (e) {
                    t._err = e.message;
                    try { await firebase.firestore().collection("transfers").doc(t.id).update({ status: "failed", error: String(e.message).slice(0, 300), respondedAt: Date.now() }); } catch (_) {}
                    state = "fail"; paint(); return;
                }
            }
            try { await step({ id: t.id, finish: true, report }); } catch (e) { console.warn("[Transfert] clôture :", e.message); }
            await new Promise(r => setTimeout(r, 500));
            state = "done"; paint();
            // Les données (et un éventuel nouveau menu) sont rechargées
            try { if (typeof window.fetchAllData === "function") window.fetchAllData(); } catch (_) {}
            // Statuts DHL des AWB copiés (repris par le serveur depuis la base d'origine)
            try { if (typeof window.orcDhlReload === "function") setTimeout(window.orcDhlReload, 1500); } catch (_) {}
        }
        async function refuse() {
            try { await firebase.firestore().collection("transfers").doc(t.id).update({ status: "refused", respondedAt: Date.now() }); }
            catch (e) { console.warn("[Transfert] refus :", e.code || e); }
            state = "refused"; paint();
        }
        function openMenu() {
            const name = (report.find(r => r.added) || report[0] || {}).name || "";
            ctxRef && ctxRef.close();
            const key = name.toLowerCase();
            const tryOpen = (k = 0) => {
                const nav = document.querySelector(`.nav-item[data-sheet="${key}"]`) ||
                    [...document.querySelectorAll(".nav-item[data-sheet]")].find(b => (b.textContent || "").trim().toLowerCase() === key);
                if (nav) nav.click(); else if (k < 20) setTimeout(() => tryOpen(k + 1), 400);
            };
            tryOpen();
        }

        window.orcDialog({
            id: "tr-dlg", icon: ICON_INBOX, title: titles.ask, subtitle: "", width: 480, dismissable: false,
            body: `<div class="tr-body"></div>`,
            actions: [
                { id: "tr-refuse", label: "Refuser", kind: "text", onClick: () => refuse() },
                { id: "tr-accept", label: "Accepter", kind: "fill", onClick: () => accept() },
                { id: "tr-close", label: "Fermer", kind: "text", onClick: ctx => ctx.close() },
                { id: "tr-open", label: "Ouvrir le menu", kind: "fill", onClick: () => openMenu() }
            ],
            onOpen: ctx => {
                ctxRef = ctx;
                const h = ctx.root.querySelector(".od-title");
                if (h) h.id = "tr-title";
                paint();
            },
            onClose: () => done()
        });
    }

    // ── Écoute des demandes adressées à cet utilisateur ──────────
    let started = false;
    function start() {
        if (started) return;
        const email = me();
        if (!email || typeof firebase === "undefined" || !firebase.firestore) return;
        started = true;
        listen(email);
        console.log("[ORCHESTRA] Réception des transferts ✓");
    }
    // Écoute des demandes ; si Firestore refuse (règles pas encore publiées, réseau…),
    // on réessaie toutes les 30 s au lieu d'abandonner.
    function listen(email) {
        firebase.firestore().collection("transfers").where("to", "==", email).where("status", "==", "pending")
            .onSnapshot(snap => {
                snap.docs.map(d => Object.assign({ id: d.id }, d.data()))
                    .filter(t => !t.expiresAt || t.expiresAt > Date.now() - 6 * 36e5)   // tolérance d'horloge
                    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))
                    .forEach(t => { if (!handled.has(t.id) && !queue.some(q => q.id === t.id)) queue.push(t); });
                next();
            }, e => { console.warn("[Transfert] écoute :", e.code || e, "— nouvel essai dans 30 s"); setTimeout(() => listen(email), 30000); });
    }
    const waitUser = setInterval(() => { if (me()) { clearInterval(waitUser); start(); } }, 1000);
    setTimeout(() => clearInterval(waitUser), 10 * 60 * 1000);
})();
