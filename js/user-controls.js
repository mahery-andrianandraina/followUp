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
    const READ_ONLY_OK = /^(GET_|DB_TRANSFER_STEP$|DB_WHOAMI$|LOG_ACTIVITY$|SEND_ALERT_EMAIL$|ARTWORK_ANALYZE$)/;
    const EDITOR_BLOCKED = new Set([
        "IMPORT_EXCEL", "IMPORT_ROWS", "FORCE_IMPORT_V2",          // imports
        "DELETE", "DELETE_SHEET",                                 // suppressions
        "CREATE_SHEET", "UPDATE_SHEET_HEADERS", "SAVE_MENUS"      // structure des menus
    ]);

    // ── Attendre que l'app soit prête (écran de chargement terminé) ──
    // Les pop-ups (message de l'admin, renvoi du travail hors ligne…) ne doivent
    // pas s'afficher par-dessus l'écran « Vérification de la session… ».
    function appIsReady() {
        if (document.readyState !== "complete") return false;
        const sp = document.getElementById("app-auth-spinner");
        if (sp && !sp.classList.contains("out") && sp.offsetParent !== null) return false;
        const st = window.state;
        // données pas encore là (une base neuve peut être vide : on se fie au 1er chargement terminé)
        if (st && !st._loadedOnce && st.data && !Object.keys(st.data).some(k => (st.data[k] || []).length)) return false;
        return true;
    }
    function whenAppReady(cb) {
        let stable = 0, waited = 0;
        const t = setInterval(() => {
            waited += 400;
            stable = appIsReady() ? stable + 1 : 0;
            // prête depuis ~1,2 s (fin des animations) — ou au plus tard après 60 s
            if (stable >= 3 || waited >= 60000) { clearInterval(t); try { cb(); } catch (e) { console.warn(e); } }
        }, 400);
    }
    window.orcWhenAppReady = whenAppReady;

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

    // ── Action de l'utilisateur ou envoi automatique ? ───────────
    // Au chargement, l'app envoie seule certaines requêtes (synchronisation des
    // menus, lignes automatiques…). Elles sont bloquées en silence : le pop-up
    // « Action non autorisée » ne s'affiche que si l'utilisateur vient lui-même
    // de cliquer / taper / valider, et une fois l'app chargée.
    let _lastGesture = 0;
    ["pointerdown", "keydown", "change", "drop", "submit"].forEach(ev =>
        document.addEventListener(ev, e => { if (e.isTrusted) _lastGesture = Date.now(); }, true));
    const byUser = () => Date.now() - _lastGesture < 5000 && appIsReady();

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
                    if (byUser()) deny(why);
                    console.warn("[Rôle]", role, "→ action bloquée", byUser() ? "(utilisateur) :" : "(automatique, sans pop-up) :", action);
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

    // Page de maintenance : compte à rebours + options pour patienter utilement
    //  • Télécharger les données en Excel (travail hors ligne, module offlineSync)
    //  • Consulter l'app en lecture seule (la page se réduit en bandeau)
    //  • Être prévenu à la fin (notification du navigateur)
    //  • Accès rapide à quelques outils
    const OFFLINE_KEY = "orc_offline_dl";
    let _maintMin = false, _maintNotify = false, _maintTick = null;
    const MI = {   // icônes Material (24px)
        tool: "M22.7 19l-9.1-9.1c.9-2.3.4-5-1.5-6.9-2-2-5-2.4-7.4-1.3L9 6 6 9 1.6 4.7C.4 7.1.9 10.1 2.9 12.1c1.9 1.9 4.6 2.4 6.9 1.5l9.1 9.1c.4.4 1 .4 1.4 0l2.3-2.3c.5-.4.5-1.1.1-1.4z",
        dl:   "M5 20h14v-2H5v2zM19 9h-4V3H9v6H5l7 7 7-7z",
        eye:  ROLE_INFO.viewer.svg,
        bell: "M12 22c1.1 0 2-.9 2-2h-4c0 1.1.9 2 2 2zm6-6v-5c0-3.07-1.63-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.64 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z",
        check:"M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z",
        chev: "M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z",
        up:   "M7.41 15.41L12 10.83l4.59 4.58L18 14l-6-6-6 6z"
    };
    const ico = (d, c, sz) => `<svg viewBox="0 0 24 24" width="${sz || 24}" height="${sz || 24}" style="fill:${c};flex-shrink:0;display:block"><path d="${d}"/></svg>`;
    const escH = t => String(t || "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const hm = d => d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

    function maintTiming() {
        const until = maintenance && maintenance.until ? new Date(maintenance.until) : null;
        const since = maintenance && maintenance.since ? maintenance.since : null;
        if (!until || isNaN(until)) return { txt: "Retour dès que possible", pct: null };
        const left = Math.round((until - Date.now()) / 60000);
        const pct = since ? Math.min(100, Math.max(3, ((Date.now() - since) / (until - since)) * 100)) : null;
        if (left <= 0) return { txt: `Presque terminé… (prévu vers ${hm(until)})`, pct: null, late: true };
        const l = left < 60 ? `${left} min` : `${Math.floor(left / 60)} h ${String(left % 60).padStart(2, "0")}`;
        return { txt: `Retour dans <b>${l}</b> · vers ${hm(until)}`, pct };
    }

    function injectMaintCSS() {
        if (document.getElementById("orc-maint-css")) return;
        const st = document.createElement("style");
        st.id = "orc-maint-css";
        st.textContent = `
        #orc-maint{position:fixed;inset:0;z-index:100001;display:flex;align-items:center;justify-content:center;padding:16px;
            background:linear-gradient(180deg,#f8fafd 0%,#eef3fc 100%);font-family:'Google Sans',Roboto,Arial,sans-serif;overflow:auto;}
        #orc-maint *{box-sizing:border-box;}
        .om-card{width:min(560px,100%);background:#fff;border-radius:28px;padding:32px 28px 22px;box-shadow:0 1px 3px rgba(60,64,67,.15),0 4px 16px rgba(60,64,67,.12);
            animation:omIn .35s cubic-bezier(.2,.9,.3,1.1);}
        @keyframes omIn{from{opacity:0;transform:translateY(14px) scale(.98)}to{opacity:1;transform:none}}
        .om-hero{width:72px;height:72px;margin:0 auto 16px;border-radius:50%;background:#fef7e0;display:flex;align-items:center;justify-content:center;}
        .om-hero svg{animation:omWrench 2.6s ease-in-out infinite;transform-origin:50% 50%;}
        @keyframes omWrench{0%,100%{transform:rotate(0)}40%{transform:rotate(-22deg)}60%{transform:rotate(8deg)}}
        .om-title{font-size:28px;line-height:36px;color:#1f1f1f;text-align:center;margin-bottom:8px;}
        .om-msg{font-size:15px;line-height:22px;color:#444746;text-align:center;}
        .om-time{display:flex;align-items:center;justify-content:center;gap:8px;margin:18px 0 8px;font-size:14px;color:#1f1f1f;}
        .om-dot{width:8px;height:8px;border-radius:50%;background:#e37400;animation:omPulse 1.6s infinite;}
        @keyframes omPulse{0%{box-shadow:0 0 0 0 rgba(227,116,0,.5)}70%{box-shadow:0 0 0 8px rgba(227,116,0,0)}100%{box-shadow:0 0 0 0 rgba(227,116,0,0)}}
        .om-bar{height:4px;border-radius:2px;background:#e8eaed;overflow:hidden;margin:0 6px 22px;position:relative;}
        .om-bar i{position:absolute;left:0;top:0;bottom:0;background:#1a73e8;border-radius:2px;transition:width .6s;}
        .om-bar.indet i{width:35% !important;animation:omIndet 1.4s ease-in-out infinite;}
        @keyframes omIndet{0%{left:-35%}100%{left:100%}}
        .om-sub{font-size:14px;font-weight:500;color:#1f1f1f;margin:0 4px 8px;}
        .om-list{border:1px solid #e3e3e3;border-radius:16px;overflow:hidden;}
        .om-row{display:flex;align-items:center;gap:16px;width:100%;padding:14px 16px;border:none;background:#fff;cursor:pointer;text-align:left;
            font-family:inherit;transition:background .15s;}
        .om-row + .om-row{border-top:1px solid #e3e3e3;}
        .om-row:hover{background:#f0f4f9;} .om-row:focus-visible{outline:2px solid #0b57d0;outline-offset:-2px;}
        .om-ic{width:40px;height:40px;border-radius:50%;display:flex;align-items:center;justify-content:center;flex-shrink:0;}
        .om-tx{flex:1;min-width:0;} .om-t1{font-size:15px;color:#1f1f1f;} .om-t2{font-size:13px;line-height:18px;color:#444746;margin-top:2px;}
        .om-row.done .om-t1{color:#137333;}
        .om-tools{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin-top:18px;}
        .om-chip{display:inline-flex;align-items:center;height:32px;padding:0 14px;border-radius:8px;border:1px solid #c4c7c5;background:#fff;
            color:#444746;font:500 13px 'Google Sans',Roboto,Arial,sans-serif;text-decoration:none;}
        .om-chip:hover{background:#f0f4f9;}
        .om-foot{font-size:12px;color:#5f6368;text-align:center;margin-top:16px;}
        #orc-maint-bar.om-mini{position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:100001;display:flex;align-items:center;gap:10px;
            padding:6px 6px 6px 14px;border-radius:24px;background:#fef7e0;border:1px solid #f9ab00;color:#5f3b00;
            font:500 13px 'Google Sans',Roboto,Arial,sans-serif;box-shadow:0 2px 8px rgba(60,64,67,.25);white-space:nowrap;}
        #orc-maint-bar.om-mini button{border:none;background:#fff;color:#0b57d0;border-radius:16px;height:28px;padding:0 12px;
            font:500 13px 'Google Sans',Roboto,Arial,sans-serif;cursor:pointer;display:inline-flex;align-items:center;gap:4px;}
        #orc-maint-bar.om-mini button:hover{background:#eef3fd;}
        @media (max-width:520px){.om-card{padding:24px 16px 16px}.om-title{font-size:24px}}`;
        document.head.appendChild(st);
    }

    function minimizeMaint() {
        _maintMin = true;
        renderMaintenance(true);
    }
    window.orcMaintReopen = () => { _maintMin = false; renderMaintenance(true); };

    function maintDownload() {
        try { localStorage.setItem(OFFLINE_KEY, String(Date.now())); } catch (_) {}
        minimizeMaint();
        if (typeof window.openSyncDownload === "function") window.openSyncDownload();
        else deny("Le module de téléchargement n'est pas disponible. Rafraîchissez la page puis réessayez.");
    }

    function maintNotify(btn) {
        const ok = () => {
            _maintNotify = true;
            btn.classList.add("done");
            btn.querySelector(".om-ic").innerHTML = ico(MI.check, "#137333");
            btn.querySelector(".om-t1").textContent = "Vous serez prévenu";
            btn.querySelector(".om-t2").textContent = "Une notification s'affichera dès que l'app sera de nouveau disponible.";
        };
        try {
            if (!("Notification" in window)) { _maintNotify = true; ok(); return; }
            if (Notification.permission === "granted") ok();
            else Notification.requestPermission().then(p => { if (p === "granted") ok(); else { _maintNotify = true; ok();
                btn.querySelector(".om-t2").textContent = "Notifications refusées par le navigateur : l'app se rouvrira quand même toute seule."; } });
        } catch (_) { ok(); }
    }

    function tickMaint() {
        const t = maintTiming();
        const time = document.getElementById("om-time-txt");
        if (time) time.innerHTML = t.txt;
        const bar = document.getElementById("om-bar");
        if (bar) { bar.classList.toggle("indet", t.pct === null); bar.firstElementChild.style.width = (t.pct || 0) + "%"; }
        const mini = document.getElementById("om-mini-time");
        if (mini) mini.innerHTML = t.txt.replace(/<\/?b>/g, "");
    }

    function renderMaintenance(prevOn) {
        const on = !!(maintenance && maintenance.on);
        let ov = document.getElementById("orc-maint");
        let bar = document.getElementById("orc-maint-bar");

        if (!on) {
            ov && ov.remove(); bar && bar.remove();
            clearInterval(_maintTick); _maintTick = null; _maintMin = false;
            if (prevOn && !(role === "admin" || isOwner())) {
                try {
                    if (_maintNotify && "Notification" in window && Notification.permission === "granted")
                        new Notification("ORCHESTRA est de nouveau disponible", { body: "La maintenance est terminée.", icon: "assets/orchestra-favicon.png" });
                } catch (_) {}
                if (typeof window.showToast === "function") window.showToast("✅ L'app est de nouveau disponible. Rechargement…", "success", 2500);
                setTimeout(() => location.reload(), 1800);
            }
            return;
        }
        injectMaintCSS();
        if (!_maintTick) _maintTick = setInterval(tickMaint, 20000);

        // Admins : simple bandeau, ils continuent à travailler
        if (role === "admin" || isOwner()) {
            ov && ov.remove();
            if (!bar) { bar = document.createElement("div"); bar.id = "orc-maint-bar"; document.body.appendChild(bar); }
            bar.className = "";
            bar.style.cssText = "position:fixed;top:0;left:50%;transform:translateX(-50%);z-index:10060;background:#e37400;color:#fff;" +
                "font:500 12px 'Google Sans',Roboto,Arial,sans-serif;padding:4px 14px;border-radius:0 0 10px 10px;box-shadow:0 2px 6px rgba(0,0,0,.2);";
            bar.innerHTML = `🛠 Maintenance active — les autres utilisateurs sont bloqués. <a href="admin.html" target="_blank" style="color:#fff;text-decoration:underline;margin-left:6px">Gérer</a>`;
            return;
        }

        // Réduit en bandeau (lecture seule / téléchargement en cours)
        if (_maintMin) {
            ov && ov.remove();
            if (!bar) { bar = document.createElement("div"); bar.id = "orc-maint-bar"; document.body.appendChild(bar); }
            bar.style.cssText = "";
            bar.className = "om-mini";
            bar.innerHTML = `${ico(MI.tool, "#e37400", 18)}<span>Maintenance · lecture seule · <span id="om-mini-time"></span></span>
                <button type="button" onclick="orcMaintReopen()">${ico(MI.up, "#0b57d0", 18)}Afficher</button>`;
            tickMaint();
            return;
        }

        bar && bar.remove();
        if (!ov) { ov = document.createElement("div"); ov.id = "orc-maint"; document.body.appendChild(ov); }
        const hasSync = typeof window.openSyncDownload === "function";
        ov.innerHTML = `
          <div class="om-card" role="dialog" aria-labelledby="om-title">
            <div class="om-hero">${ico(MI.tool, "#e37400", 34)}</div>
            <div class="om-title" id="om-title">App en maintenance</div>
            <div class="om-msg">${escH(maintenance.message) || "Une mise à jour est en cours pour améliorer ORCHESTRA."}</div>
            <div class="om-time"><span class="om-dot"></span><span id="om-time-txt"></span></div>
            <div class="om-bar" id="om-bar"><i></i></div>

            <div class="om-sub">En attendant, vous pouvez :</div>
            <div class="om-list">
              ${hasSync ? `<button type="button" class="om-row" data-om="dl">
                <span class="om-ic" style="background:#e6f4ea">${ico(MI.dl, "#188038")}</span>
                <span class="om-tx"><div class="om-t1">Télécharger les données en Excel</div>
                  <div class="om-t2">Travaillez hors ligne. À la fin de la maintenance, l'app vous proposera de renvoyer vos modifications.</div></span>
                ${ico(MI.chev, "#444746")}</button>` : ""}
              <button type="button" class="om-row" data-om="view">
                <span class="om-ic" style="background:#e8f0fe">${ico(MI.eye, "#1a73e8")}</span>
                <span class="om-tx"><div class="om-t1">Consulter l'app en lecture seule</div>
                  <div class="om-t2">Voir les styles, PSD, commandes… sans pouvoir modifier.</div></span>
                ${ico(MI.chev, "#444746")}</button>
              <button type="button" class="om-row${_maintNotify ? " done" : ""}" data-om="notify">
                <span class="om-ic" style="background:#fce8e6">${ico(_maintNotify ? MI.check : MI.bell, _maintNotify ? "#137333" : "#d93025")}</span>
                <span class="om-tx"><div class="om-t1">${_maintNotify ? "Vous serez prévenu" : "Me prévenir à la fin"}</div>
                  <div class="om-t2">${_maintNotify ? "Une notification s'affichera dès que l'app sera de nouveau disponible." : "Une notification s'affiche quand l'app rouvre, même si l'onglet est en arrière-plan."}</div></span>
                ${_maintNotify ? "" : ico(MI.chev, "#444746")}</button>
            </div>

            <div class="om-tools">
              <a class="om-chip" href="https://www.dhl.com/mg-fr/home/tracking.html" target="_blank" rel="noopener">DHL Tracking</a>
              <a class="om-chip" href="https://www.ilovepdf.com/fr" target="_blank" rel="noopener">iLovePDF</a>
              <a class="om-chip" href="https://mahery-andrianandraina.github.io/signature-PI/" target="_blank" rel="noopener">Signature PI</a>
            </div>
            <div class="om-foot">Cette page se rouvrira toute seule à la fin de la maintenance.</div>
          </div>`;
        ov.querySelectorAll("[data-om]").forEach(b => b.addEventListener("click", () => {
            const k = b.dataset.om;
            if (k === "dl") maintDownload();
            else if (k === "view") minimizeMaint();
            else if (k === "notify" && !_maintNotify) maintNotify(b);
        }));
        tickMaint();
    }

    // Après la maintenance : proposer de renvoyer le travail fait hors ligne
    function offerOfflineUpload() {
        let t = 0;
        try { t = +localStorage.getItem(OFFLINE_KEY) || 0; } catch (_) {}
        if (!t) return;
        if (Date.now() - t > 3 * 86400000) { try { localStorage.removeItem(OFFLINE_KEY); } catch (_) {} return; }
        if (role === "viewer" || typeof window.openSyncUpload !== "function") return;
        if (document.getElementById("orc-offline-ask")) return;
        const ov = document.createElement("div");
        ov.id = "orc-offline-ask";
        ov.style.cssText = "position:fixed;inset:0;z-index:100002;display:flex;align-items:center;justify-content:center;background:rgba(32,33,36,.4);font-family:'Google Sans',Roboto,Arial,sans-serif;";
        ov.innerHTML = `
          <div style="background:#fff;border-radius:28px;width:min(400px,90vw);padding:24px;text-align:center;box-shadow:0 8px 28px rgba(0,0,0,.28);">
            <div style="width:48px;height:48px;margin:0 auto 14px;border-radius:50%;background:#e6f4ea;display:flex;align-items:center;justify-content:center;">
              ${ico("M19.35 10.04C18.67 6.59 15.64 4 12 4 9.11 4 6.6 5.64 5.35 8.04 2.34 8.36 0 10.91 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96zM14 13v4h-4v-4H7l5-5 5 5h-3z", "#188038")}
            </div>
            <div style="font-size:22px;line-height:28px;color:#1f1f1f;margin-bottom:10px;">Renvoyer votre travail hors ligne ?</div>
            <div style="font-size:14px;line-height:20px;color:#444746;">Vous avez téléchargé les données le ${new Date(t).toLocaleDateString("fr-FR")} à ${hm(new Date(t))}.
              Si vous avez modifié le fichier Excel, importez-le maintenant pour mettre l'app à jour.</div>
            <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:22px;">
              <button data-a="later" style="border:none;background:transparent;color:#0b57d0;font:500 14px 'Google Sans',Roboto,Arial,sans-serif;padding:10px 14px;border-radius:20px;cursor:pointer;">Pas de modification</button>
              <button data-a="up" style="border:none;background:#0b57d0;color:#fff;font:500 14px 'Google Sans',Roboto,Arial,sans-serif;padding:10px 20px;border-radius:20px;cursor:pointer;">Importer mon fichier</button>
            </div>
          </div>`;
        const done = () => { try { localStorage.removeItem(OFFLINE_KEY); } catch (_) {} ov.remove(); };
        ov.querySelector('[data-a="later"]').onclick = done;
        ov.querySelector('[data-a="up"]').onclick = () => { done(); window.openSyncUpload(); };
        document.body.appendChild(ov);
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
            if (!(maintenance && maintenance.on)) whenAppReady(offerOfflineUpload);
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
