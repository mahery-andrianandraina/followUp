// ══════════════════════════════════════════════════════════════
//  ORCHESTRA — Contrôles utilisateur (côté app)
//
//  1. RÔLES  (whitelist/{email}.role, réglé dans admin.html)
//     • viewer  = Lecture seule : aucune modification envoyée au Sheet
//     • editor  = Éditeur : modifie les lignes, mais pas d'import Excel,
//                 pas de suppression, pas de création/suppression de menu
//     • admin   = Tous les droits dans l'app
//     Sans rôle → editor (comportement d'avant). Le compte admin = toujours admin.
//     Le blocage se fait sur les envois vers Apps Script (fetch POST) :
//     aucun bouton n'est oublié. Changement de rôle appliqué en direct.
//
//  2. MAINTENANCE  (settings/app.maintenance, activée dans admin.html)
//     → écran « App en maintenance » pour tout le monde sauf les admins.
//     → à la fin de la maintenance, l'app se recharge toute seule.
//
//  3. DEMANDES D'ACCÈS  (pour l'admin seulement)
//     → pastille dans l'en-tête + notification à chaque nouvelle demande.
// ══════════════════════════════════════════════════════════════
(function () {
    "use strict";

    const ADMIN_EMAIL = "mcformation1@gmail.com";

    const ROLE_INFO = {
        // Puces Google (Material 3 « assist chip ») : fond blanc, contour gris, icône colorée
        viewer: { label: "Lecture seule", icon: "👁", ic: "#e37400",
                  svg: "M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17a5 5 0 110-10 5 5 0 010 10zm0-8a3 3 0 100 6 3 3 0 000-6z" },
        editor: { label: "Éditeur",       icon: "✏️", ic: "#1a73e8",
                  svg: "M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 000-1.41l-2.34-2.34a1 1 0 00-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" },
        admin:  { label: "Admin",         icon: "★",  ic: "#188038",
                  svg: "M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm-2 16l-4-4 1.41-1.41L10 14.17l6.59-6.59L18 9l-8 8z" }
    };

    // Actions Apps Script
    const READ_ONLY_OK = /^(GET_|LOG_ACTIVITY$|SEND_ALERT_EMAIL$|ARTWORK_ANALYZE$)/;
    const EDITOR_BLOCKED = new Set([
        "IMPORT_EXCEL", "IMPORT_ROWS", "FORCE_IMPORT_V2",          // imports
        "DELETE", "DELETE_SHEET",                                 // suppressions
        "CREATE_SHEET", "UPDATE_SHEET_HEADERS", "SAVE_MENUS"      // structure des menus
    ]);

    let role = "editor";
    let maintenance = null;
    const me = () => (window.currentUser && window.currentUser.email) || "";
    const isOwner = () => me() === ADMIN_EMAIL;
    window.orcRole = () => role;

    // ── Pop-up « action impossible » (centré, style Google) ─────
    // Une seule fenêtre à la fois : plusieurs envois bloqués d'affilée = 1 pop-up.
    function deny(msg) {
        if (document.getElementById("orc-deny")) return;
        const text = String(msg || "").replace(/^[^\p{L}\p{N}]+/u, "");   // retire l'emoji de tête
        const maint = /maintenance/i.test(text);
        const kind = maint ? "maint" : role === "viewer" ? "viewer" : "editor";
        const K = {
            viewer: { title: "Lecture seule", ic: "#e37400", bg: "#fef7e0",
                      svg: ROLE_INFO.viewer.svg },
            editor: { title: "Action non autorisée", ic: "#1a73e8", bg: "#e8f0fe",
                      svg: "M12 1a5 5 0 00-5 5v3H6a2 2 0 00-2 2v9a2 2 0 002 2h12a2 2 0 002-2v-9a2 2 0 00-2-2h-1V6a5 5 0 00-5-5zm-3 8V6a3 3 0 016 0v3H9zm3 4a2 2 0 011 3.73V19h-2v-2.27A2 2 0 0112 13z" },
            maint:  { title: "App en maintenance", ic: "#e37400", bg: "#fef7e0",
                      svg: "M22.7 19l-9.1-9.1c.9-2.3.4-5-1.5-6.9-2-2-5-2.4-7.4-1.3L9 6 6 9 1.6 4.7C.4 7.1.9 10.1 2.9 12.1c1.9 1.9 4.6 2.4 6.9 1.5l9.1 9.1c.4.4 1 .4 1.4 0l2.3-2.3c.5-.4.5-1.1.1-1.4z" }
        }[kind];
        const esc = t => t.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

        const ov = document.createElement("div");
        ov.id = "orc-deny";
        ov.setAttribute("role", "alertdialog");
        ov.setAttribute("aria-modal", "true");
        ov.style.cssText = "position:fixed;inset:0;z-index:100002;display:flex;align-items:center;justify-content:center;" +
            "background:rgba(32,33,36,.4);opacity:0;transition:opacity .18s;font-family:'Google Sans',Roboto,Arial,sans-serif;";
        ov.innerHTML = `
          <div style="background:#fff;border-radius:28px;width:min(380px,90vw);padding:24px 24px 20px;text-align:center;
               box-shadow:0 8px 28px rgba(0,0,0,.28);transform:scale(.92);transition:transform .2s cubic-bezier(.2,.9,.3,1.2);">
            <div style="width:48px;height:48px;margin:0 auto 14px;border-radius:50%;background:${K.bg};display:flex;align-items:center;justify-content:center;">
              <svg viewBox="0 0 24 24" width="24" height="24" style="fill:${K.ic}"><path d="${K.svg}"/></svg>
            </div>
            <div style="font-size:22px;line-height:28px;color:#1f1f1f;margin-bottom:10px;">${K.title}</div>
            <div style="font-size:14px;line-height:20px;color:#444746;">${esc(text)}</div>
            <div style="display:flex;justify-content:flex-end;margin-top:22px;">
              <button type="button" style="border:none;background:transparent;color:#0b57d0;font:500 14px 'Google Sans',Roboto,Arial,sans-serif;
                   padding:10px 14px;border-radius:20px;cursor:pointer;outline:none;">Compris</button>
            </div>
          </div>`;
        const close = () => { ov.style.opacity = "0"; setTimeout(() => ov.remove(), 180); document.removeEventListener("keydown", onKey); };
        const onKey = e => { if (e.key === "Escape" || e.key === "Enter") close(); };
        const btn = ov.querySelector("button");
        btn.onmouseenter = () => btn.style.background = "#eef3fd";
        btn.onmouseleave = () => btn.style.background = document.activeElement === btn ? "#eef3fd" : "transparent";
        btn.onfocus = () => btn.style.background = "#eef3fd";
        btn.onclick = close;
        ov.addEventListener("click", e => { if (e.target === ov) close(); });
        document.addEventListener("keydown", onKey);
        document.body.appendChild(ov);
        requestAnimationFrame(() => { ov.style.opacity = "1"; ov.firstElementChild.style.transform = "scale(1)"; btn.focus(); });
    }

    function blockReason(action) {
        if (!action || role === "admin") return "";
        if (role === "viewer" && !READ_ONLY_OK.test(action))
            return "Vous pouvez consulter l'app, mais pas la modifier : votre changement n'a pas été enregistré. Demandez l'accès Éditeur à Mahery.";
        if (role === "editor" && EDITOR_BLOCKED.has(action))
            return "Avec le rôle Éditeur, vous pouvez modifier les lignes, mais pas importer de fichier Excel, supprimer ni gérer les menus. Demandez à Mahery si vous en avez besoin.";
        return "";
    }

    // ── 1. Filtre des envois vers Apps Script ────────────────────
    const _fetch = window.fetch.bind(window);
    window.fetch = function (input, init) {
        try {
            const url = typeof input === "string" ? input : (input && input.url) || "";
            const method = ((init && init.method) || (input && input.method) || "GET").toUpperCase();
            if (method === "POST" && /script\.google(usercontent)?\.com/.test(url) && init && typeof init.body === "string") {
                let action = "";
                try { action = (JSON.parse(init.body) || {}).action || ""; } catch (_) {}
                const why = maintenanceBlocks() ? "L'app est en maintenance : votre modification n'a pas été enregistrée. Réessayez à la fin de la maintenance." : blockReason(action);
                if (why) {
                    deny(why);
                    console.warn("[Rôle]", role, "→ action bloquée :", action);
                    return Promise.resolve(new Response(JSON.stringify({ status: "error", message: why }),
                        { status: 200, headers: { "Content-Type": "application/json" } }));
                }
            }
        } catch (e) { console.warn("[Rôle] filtre :", e); }
        return _fetch(input, init);
    };

    // Import PSD : bloqué dès l'ouverture (avant de choisir le fichier)
    let _psdFn = window._psdTriggerUpload;
    Object.defineProperty(window, "_psdTriggerUpload", {
        configurable: true,
        get() {
            if (!_psdFn) return _psdFn;
            return function () {
                if (role !== "admin") { deny(role === "viewer" ? blockReason("UPDATE") : blockReason("IMPORT_EXCEL")); return; }
                return _psdFn.apply(this, arguments);
            };
        },
        set(v) { _psdFn = v; }
    });

    // ── Pastille de rôle dans l'en-tête ─────────────────────────
    // Styles en !important : le thème de l'en-tête force sinon la couleur du texte.
    function injectChipCSS() {
        if (document.getElementById("orc-role-chip-css")) return;
        const st = document.createElement("style");
        st.id = "orc-role-chip-css";
        const base = "display:inline-flex !important;align-items:center !important;gap:6px !important;height:32px !important;" +
            "padding:0 14px 0 10px !important;margin-right:6px !important;border-radius:8px !important;box-sizing:border-box !important;" +
            "background:#fff !important;color:#444746 !important;border:1px solid #c4c7c5 !important;" +
            "font:500 13px/1 'Google Sans',Roboto,Arial,sans-serif !important;letter-spacing:.1px !important;" +
            "white-space:nowrap !important;opacity:1 !important;filter:none !important;text-shadow:none !important;" +
            "flex-shrink:0 !important;text-decoration:none !important;transition:background .15s !important;";
        st.textContent =
            ".orc-role-pill *,#orc-req-chip *{opacity:1 !important;filter:none !important;text-shadow:none !important;}" +
            ".orc-role-box{display:flex;flex-direction:column;align-items:center;gap:6px;margin:-4px 0 14px;}" +
            ".orc-role-pill{" + base + "margin-right:0 !important;cursor:default !important;}" +
            ".orc-role-pill .orc-chip-txt{color:#444746 !important;}" +
            ".orc-role-desc{font:400 12px/16px Roboto,Arial,sans-serif;color:#444746;}" +
            ".orc-role-pill svg,#orc-req-chip svg{width:18px !important;height:18px !important;flex-shrink:0 !important;display:block !important;}" +
            Object.entries(ROLE_INFO).map(([k, r]) => `.orc-role-pill.orc-role-${k} svg{fill:${r.ic} !important;}`).join("") +
            "#orc-req-chip{" + base + "cursor:pointer !important;}" +
            "#orc-req-chip:hover{background:#f1f3f4 !important;}" +
            "#orc-req-chip svg{fill:#d93025 !important;}" +
            "#orc-req-chip .orc-chip-txt{color:#444746 !important;}" +
            "#orc-req-chip .orc-chip-n{display:inline-flex !important;align-items:center;justify-content:center;min-width:18px;height:18px;" +
            "padding:0 5px;border-radius:9px;background:#d93025 !important;color:#fff !important;font:500 11px/1 Roboto,Arial,sans-serif !important;}";
        document.head.appendChild(st);
    }

    // Le rôle s'affiche dans la carte du profil (clic sur l'avatar), pas dans l'en-tête.
    const ROLE_DESC = {
        viewer: "Vous pouvez consulter, pas modifier",
        editor: "Modifier les lignes · pas d'import ni de suppression",
        admin:  "Tous les droits dans l'app"
    };
    function roleChipHTML() {
        injectChipCSS();
        const r = ROLE_INFO[role];
        return `<div class="orc-role-box" data-role="${role}">
            <span class="orc-role-pill orc-role-${role}" title="${ROLE_DESC[role]}">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${r.svg}"/></svg>
                <span class="orc-chip-txt">${r.label}</span>
            </span>
            <div class="orc-role-desc">${ROLE_DESC[role]}</div>
        </div>`;
    }
    window.orcRoleChipHTML = roleChipHTML;

    function renderRoleChip() {
        document.body.classList.remove("orc-role-viewer", "orc-role-editor", "orc-role-admin");
        document.body.classList.add("orc-role-" + role);
        document.getElementById("orc-role-chip")?.remove();          // ancien badge d'en-tête
        // Carte du profil ouverte → mise à jour immédiate
        document.querySelectorAll(".orc-role-box").forEach(el => el.outerHTML = roleChipHTML());
    }

    // ── 2. Maintenance ───────────────────────────────────────────
    function maintenanceBlocks() {
        return !!(maintenance && maintenance.on && role !== "admin" && !isOwner());
    }

    function renderMaintenance(prevOn) {
        const on = !!(maintenance && maintenance.on);
        let ov = document.getElementById("orc-maint");
        let bar = document.getElementById("orc-maint-bar");

        if (!on) {
            ov && ov.remove(); bar && bar.remove();
            if (prevOn && !(role === "admin" || isOwner())) {
                // fin de maintenance → recharger pour prendre la nouvelle version
                if (typeof window.showToast === "function") window.showToast("✅ L'app est de nouveau disponible. Rechargement…", "success", 2500);
                setTimeout(() => location.reload(), 1800);
            }
            return;
        }
        const until = maintenance.until ? new Date(maintenance.until) : null;
        const untilTxt = until && !isNaN(until)
            ? `Retour prévu vers <b>${until.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</b>.` : "";
        const esc = t => String(t || "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

        if (role === "admin" || isOwner()) {
            ov && ov.remove();
            if (!bar) {
                bar = document.createElement("div");
                bar.id = "orc-maint-bar";
                bar.style.cssText = "position:fixed;top:0;left:50%;transform:translateX(-50%);z-index:10060;background:#e37400;color:#fff;" +
                    "font:500 12px 'Google Sans',Roboto,Arial,sans-serif;padding:4px 14px;border-radius:0 0 10px 10px;box-shadow:0 2px 6px rgba(0,0,0,.2);";
                document.body.appendChild(bar);
            }
            bar.innerHTML = `🛠 Maintenance active — les autres utilisateurs sont bloqués. <a href="admin.html" target="_blank" style="color:#fff;text-decoration:underline;margin-left:6px">Gérer</a>`;
            return;
        }
        if (!ov) {
            ov = document.createElement("div");
            ov.id = "orc-maint";
            ov.style.cssText = "position:fixed;inset:0;z-index:100001;display:flex;align-items:center;justify-content:center;" +
                "background:rgba(248,249,250,.97);backdrop-filter:blur(4px);font-family:'Google Sans',Roboto,Arial,sans-serif;";
            document.body.appendChild(ov);
        }
        ov.innerHTML = `
          <div style="text-align:center;max-width:440px;padding:28px;">
            <div style="width:72px;height:72px;margin:0 auto 18px;border-radius:50%;background:#fef7e0;display:flex;align-items:center;justify-content:center;font-size:34px;
                 animation:orcMaintSpin 3s ease-in-out infinite;">🛠</div>
            <div style="font-size:22px;color:#202124;margin-bottom:8px;">App en maintenance</div>
            <div style="font-size:14px;color:#5f6368;line-height:1.55;">${esc(maintenance.message) || "Une mise à jour est en cours."}<br>${untilTxt}</div>
            <div style="font-size:12px;color:#80868b;margin-top:18px;">Cette page se rouvrira toute seule à la fin de la maintenance.</div>
          </div>
          <style>@keyframes orcMaintSpin{0%,100%{transform:rotate(0)}50%{transform:rotate(-18deg)}}</style>`;
    }

    // ── 3. Demandes d'accès (admin) ─────────────────────────────
    let _reqSeen = null;
    function renderReqChip(pending) {
        let chip = document.getElementById("orc-req-chip");
        if (!pending.length) { chip && chip.remove(); return; }
        const host = document.querySelector(".header-right");
        if (!host) return;
        if (!chip) {
            chip = document.createElement("a");
            chip.id = "orc-req-chip";
            chip.href = "admin.html"; chip.target = "_blank";
            host.insertBefore(chip, host.firstChild);
        }
        injectChipCSS();
        chip.title = pending.map(r => r.name || r.email).join(", ");
        chip.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm-9-2V7H4v3H1v2h3v3h2v-3h3v-2H6zm9 4c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/></svg><span class="orc-chip-txt">Demande${pending.length > 1 ? "s" : ""} d'accès</span><span class="orc-chip-n">${pending.length}</span>`;
    }
    function notifyNew(req) {
        const who = req.name ? `${req.name} (${req.email})` : req.email;
        if (typeof window.showToast === "function") window.showToast(`🔔 Nouvelle demande d'accès : ${who}`, "info", 8000);
        try {
            if ("Notification" in window && Notification.permission === "granted") {
                const n = new Notification("ORCHESTRA — demande d'accès", { body: who, icon: "assets/orchestra-favicon.png" });
                n.onclick = () => { window.open("admin.html", "_blank"); n.close(); };
            }
        } catch (_) {}
    }

    // ── Démarrage ────────────────────────────────────────────────
    function start() {
        const db = firebase.firestore();
        const email = me();

        // Rôle (temps réel)
        if (isOwner()) { role = "admin"; renderRoleChip(); }
        else {
            db.collection("whitelist").doc(email).onSnapshot(doc => {
                const r = (doc.exists && doc.data().role) || "editor";
                const prev = role;
                role = ROLE_INFO[r] ? r : "editor";
                renderRoleChip();
                if (prev !== role && _started) {
                    if (typeof window.showToast === "function")
                        window.showToast(`Votre rôle a changé : ${ROLE_INFO[role].icon} ${ROLE_INFO[role].label}`, "info", 6000);
                    renderMaintenance(false);
                }
                _started = true;
            }, e => console.warn("[Rôle]", e.code || e));
        }

        // Maintenance (temps réel)
        db.collection("settings").doc("app").onSnapshot(doc => {
            const prevOn = !!(maintenance && maintenance.on);
            maintenance = (doc.exists && doc.data().maintenance) || null;
            renderMaintenance(prevOn);
        }, e => console.warn("[Maintenance]", e.code || e));

        // Demandes d'accès (admin seulement)
        if (isOwner()) {
            try { if ("Notification" in window && Notification.permission === "default") Notification.requestPermission(); } catch (_) {}
            db.collection("access_requests").where("status", "==", "pending").onSnapshot(snap => {
                const pending = snap.docs.map(d => ({ email: d.id, ...d.data() }));
                if (_reqSeen) pending.filter(r => !_reqSeen.has(r.email)).forEach(notifyNew);
                _reqSeen = new Set(pending.map(r => r.email));
                renderReqChip(pending);
            }, e => console.warn("[Demandes]", e.code || e));
        }

        console.log("[ORCHESTRA] Contrôles utilisateur ✓ rôle =", role);
    }
    let _started = false;

    const wait = setInterval(() => {
        if (window.currentUser && window.currentUser.email && window.firebase) {
            clearInterval(wait);
            if (window.currentUser.uid === "mock-uid") return;
            start();
        }
    }, 800);
    setTimeout(() => clearInterval(wait), 10 * 60 * 1000);
})();
