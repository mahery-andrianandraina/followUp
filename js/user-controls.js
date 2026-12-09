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

    // ── Toast (limité : pas de rafale) ───────────────────────────
    let _lastToast = 0;
    function deny(msg) {
        if (Date.now() - _lastToast < 2500) return;
        _lastToast = Date.now();
        if (typeof window.showToast === "function") window.showToast(msg, "error", 4500);
        else alert(msg);
    }

    function blockReason(action) {
        if (!action || role === "admin") return "";
        if (role === "viewer" && !READ_ONLY_OK.test(action))
            return "👁 Vous êtes en lecture seule : modification non enregistrée. Demandez l'accès éditeur à Mahery.";
        if (role === "editor" && EDITOR_BLOCKED.has(action))
            return "✏️ Votre rôle Éditeur ne permet pas cette action (import, suppression ou gestion des menus).";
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
                const why = maintenanceBlocks() ? "🛠 L'app est en maintenance : modification non enregistrée." : blockReason(action);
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
            "#orc-role-chip *,#orc-req-chip *{opacity:1 !important;filter:none !important;text-shadow:none !important;}" +
            "#orc-role-chip{" + base + "cursor:default !important;}" +
            "#orc-role-chip .orc-chip-txt{color:#444746 !important;}" +
            "#orc-role-chip svg,#orc-req-chip svg{width:18px !important;height:18px !important;flex-shrink:0 !important;display:block !important;}" +
            Object.entries(ROLE_INFO).map(([k, r]) => `#orc-role-chip.orc-role-chip-${k} svg{fill:${r.ic} !important;}`).join("") +
            "#orc-req-chip{" + base + "cursor:pointer !important;}" +
            "#orc-req-chip:hover{background:#f1f3f4 !important;}" +
            "#orc-req-chip svg{fill:#d93025 !important;}" +
            "#orc-req-chip .orc-chip-txt{color:#444746 !important;}" +
            "#orc-req-chip .orc-chip-n{display:inline-flex !important;align-items:center;justify-content:center;min-width:18px;height:18px;" +
            "padding:0 5px;border-radius:9px;background:#d93025 !important;color:#fff !important;font:500 11px/1 Roboto,Arial,sans-serif !important;}";
        document.head.appendChild(st);
    }

    function renderRoleChip() {
        document.body.classList.remove("orc-role-viewer", "orc-role-editor", "orc-role-admin");
        document.body.classList.add("orc-role-" + role);
        let chip = document.getElementById("orc-role-chip");
        if (role === "admin" && isOwner()) { chip && chip.remove(); return; }
        const host = document.querySelector(".header-right");
        if (!host) return;
        if (!chip) {
            chip = document.createElement("span");
            chip.id = "orc-role-chip";
            host.insertBefore(chip, host.firstChild);
        }
        const r = ROLE_INFO[role];
        chip.title = role === "viewer" ? "Vous pouvez consulter, pas modifier"
                   : role === "editor" ? "Vous pouvez modifier, mais pas importer ni supprimer"
                   : "Tous les droits dans l'app";
        chip.className = "orc-role-chip-" + role;
        injectChipCSS();
        chip.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${r.svg}"/></svg><span class="orc-chip-txt">${r.label}</span>`;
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

        // Le header peut être reconstruit : remettre les pastilles
        setInterval(() => {
            if (!document.getElementById("orc-role-chip") && !(role === "admin" && isOwner())) renderRoleChip();
        }, 4000);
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
