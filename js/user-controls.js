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
        viewer: { label: "Lecture seule", icon: "👁", bg: "#fef7e0", fg: "#b06000" },
        editor: { label: "Éditeur",       icon: "✏️", bg: "#e8f0fe", fg: "#1967d2" },
        admin:  { label: "Admin",         icon: "★",  bg: "#e6f4ea", fg: "#137333" }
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
        chip.style.cssText = `display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 11px;margin-right:6px;
            border-radius:14px;background:${r.bg};color:${r.fg};font:500 12px 'Google Sans',Roboto,Arial,sans-serif;white-space:nowrap;`;
        chip.textContent = `${r.icon} ${r.label}`;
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
        chip.style.cssText = "display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 11px;margin-right:6px;border-radius:14px;" +
            "background:#fce8e6;color:#c5221f;font:500 12px 'Google Sans',Roboto,Arial,sans-serif;text-decoration:none;white-space:nowrap;";
        chip.title = pending.map(r => r.name || r.email).join(", ");
        chip.textContent = `🔔 ${pending.length} demande${pending.length > 1 ? "s" : ""} d'accès`;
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
