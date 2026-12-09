// ══════════════════════════════════════════════════════════════
//  ORCHESTRA — Présence en temps réel (côté utilisateur)
//
//  Chaque utilisateur connecté écrit son état dans Firestore :
//      presence/{email} = { état, menu ouvert, appareil, dernière activité… }
//  • Signal toutes les 30 s (« heartbeat ») + à chaque changement de menu.
//  • Onglet caché → « absent » ; fermeture de l'onglet → « hors ligne ».
//  • Écoute les commandes de l'admin sur ce même document :
//      message      → affiche le message à l'utilisateur
//      reload       → rafraîchit l'app
//      logout       → déconnecte l'utilisateur
//
//  Règles Firestore nécessaires : voir le commentaire en bas de admin.html.
// ══════════════════════════════════════════════════════════════
(function () {
    "use strict";

    const HEARTBEAT_MS = 30 * 1000;
    const COLL = "presence";
    const SESSION_START = Date.now();
    const HANDLED_KEY = "orc_presence_cmds";

    let ref = null, timer = null, lastView = "", started = false, unsub = null;

    const fs = () => (window.firebase && firebase.firestore) ? firebase.firestore() : null;
    const ts = () => firebase.firestore.FieldValue.serverTimestamp();

    // ── Appareil / navigateur (lisible) ──────────────────────────
    function device() {
        const ua = navigator.userAgent;
        const os = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android"
                 : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS/.test(ua) ? "Mac"
                 : /Linux/.test(ua) ? "Linux" : "Autre";
        const br = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera"
                 : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome"
                 : /Safari\//.test(ua) ? "Safari" : "Navigateur";
        const mobile = /Mobi|Android|iPhone/.test(ua);
        return { os, browser: br, mobile, label: `${os} · ${br}` };
    }

    // ── Menu ouvert ──────────────────────────────────────────────
    function currentView() {
        try {
            if (document.getElementById("stats-screen")?.offsetParent) return "Statistiques";
            const st = window.state || (typeof state !== "undefined" ? state : null);
            if (!st) return "Accueil";
            if (st.activeView === "dashboard") return "Dashboard";
            const key = st.activeSheet;
            const cfg = (window.SHEET_CONFIG || {})[key];
            return (cfg && (cfg.label || cfg.title || cfg.name)) || key || "Accueil";
        } catch (_) { return "Accueil"; }
    }

    // Empreinte de version (même calcul que whats-new.js et admin.html)
    function buildPrint() {
        const out = [];
        document.querySelectorAll("script[src], link[rel='stylesheet'][href]").forEach(el => {
            const u = el.getAttribute("src") || el.getAttribute("href") || "";
            const m = u.match(/([\w.-]+\.(?:js|css))\?v=([^&"']+)/);
            if (m) out.push(m[1] + "=" + m[2]);
        });
        return out.sort().join("|");
    }

    function appVersion() {
        const s = document.querySelector('script[src*="js/app.js"]');
        const m = s && s.getAttribute("src").match(/[?&]v=([^&]+)/);
        return m ? m[1] : "";
    }

    // ── Écriture de l'état ───────────────────────────────────────
    function write(state, extra) {
        if (!ref) return Promise.resolve();
        const u = window.currentUser || {};
        const view = currentView();
        lastView = view;
        return ref.set(Object.assign({
            email:        u.email || "",
            name:         u.displayName || "",
            photo:        u.photoURL || "",
            uid:          u.uid || "",
            state,                                   // online | away | offline
            view,
            device:       device(),
            version:      appVersion(),
            build:        buildPrint(),
            role:         (typeof window.orcRole === "function") ? window.orcRole() : "",
            online:       navigator.onLine,
            lastSeen:     ts(),
            lastSeenMs:   Date.now(),
            sessionStart: SESSION_START
        }, extra || {}), { merge: true }).catch(e => console.warn("[Presence]", e.code || e));
    }

    const visibleState = () => document.visibilityState === "hidden" ? "away" : "online";

    function beat() { write(visibleState()); }

    // ── Commandes envoyées par l'admin ───────────────────────────
    function handled() {
        try { return JSON.parse(sessionStorage.getItem(HANDLED_KEY) || "[]"); } catch (_) { return []; }
    }
    function markHandled(id) {
        const h = handled(); h.push(id);
        try { sessionStorage.setItem(HANDLED_KEY, JSON.stringify(h.slice(-30))); } catch (_) {}
    }

    function showAdminMessage(text) {
        document.getElementById("orc-admin-msg")?.remove();
        const box = document.createElement("div");
        box.id = "orc-admin-msg";
        box.style.cssText = "position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;background:rgba(32,33,36,.45);font-family:'Google Sans',Roboto,Arial,sans-serif;";
        const safe = String(text || "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
        box.innerHTML = `
          <div style="background:#fff;border-radius:16px;max-width:420px;width:90vw;padding:22px 24px;box-shadow:0 8px 28px rgba(0,0,0,.28);">
            <div style="display:flex;align-items:center;gap:10px;margin-bottom:12px;">
              <span style="width:36px;height:36px;border-radius:50%;background:#e8f0fe;color:#1a73e8;display:flex;align-items:center;justify-content:center;font-size:18px;">📣</span>
              <div>
                <div style="font-size:16px;font-weight:500;color:#202124;">Message de l'administrateur</div>
                <div style="font-size:12px;color:#5f6368;">${new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</div>
              </div>
            </div>
            <div style="font-size:14px;color:#3c4043;line-height:1.5;white-space:pre-wrap;">${safe}</div>
            <div style="text-align:right;margin-top:18px;">
              <button style="background:#1a73e8;color:#fff;border:none;border-radius:18px;padding:8px 20px;font-size:14px;cursor:pointer;">OK, compris</button>
            </div>
          </div>`;
        box.querySelector("button").onclick = () => box.remove();
        document.body.appendChild(box);
    }

    function runCommand(cmd, ack) {
        if (!cmd || !cmd.id) return;
        if (handled().includes(cmd.id) || (ack && ack.id === cmd.id)) return;
        // Rafraîchir / déconnecter envoyés avant cette session : périmés, ignorés.
        // Un message, lui, s'affiche même s'il a été envoyé pendant l'absence.
        if (cmd.type !== "message" && cmd.at && cmd.at < SESSION_START - 5000) { markHandled(cmd.id); return; }
        markHandled(cmd.id);
        ref.set({ cmdAck: { id: cmd.id, at: Date.now() } }, { merge: true }).catch(() => {});

        if (cmd.type === "message") {
            // Attendre la fin de l'écran de chargement avant d'afficher le message
            if (typeof window.orcWhenAppReady === "function") window.orcWhenAppReady(() => showAdminMessage(cmd.text));
            else showAdminMessage(cmd.text);
        } else if (cmd.type === "reload") {
            if (typeof window.showToast === "function") window.showToast("L'administrateur a rafraîchi l'app…", "info", 2500);
            setTimeout(() => location.reload(), 1500);
        } else if (cmd.type === "logout") {
            write("offline").finally(() => {
                if (typeof window.signOut === "function") window.signOut();
                else if (window.firebase) firebase.auth().signOut().then(() => location.href = "login.html");
            });
        }
    }

    // ── Démarrage (dès que l'utilisateur est connu) ──────────────
    function start() {
        if (started) return;
        const u = window.currentUser;
        const db = fs();
        if (!u || !u.email || !db || u.uid === "mock-uid") return;
        started = true;
        ref = db.collection(COLL).doc(u.email);

        write("online");
        // firstSeen uniquement à la 1re connexion
        ref.get().then(d => { if (!d.exists || !d.data().firstSeen) ref.set({ firstSeen: ts() }, { merge: true }); }).catch(() => {});
        ref.set({ sessions: firebase.firestore.FieldValue.increment(1) }, { merge: true }).catch(() => {});

        timer = setInterval(beat, HEARTBEAT_MS);

        // Changement de menu → signal immédiat (vérifié toutes les 3 s, très léger)
        setInterval(() => { if (currentView() !== lastView) beat(); }, 3000);

        document.addEventListener("visibilitychange", beat);
        window.addEventListener("online", beat);
        window.addEventListener("focus", beat);
        window.addEventListener("pagehide", () => write("offline"));

        unsub = ref.onSnapshot(doc => {
            const d = doc.data();
            if (d && d.cmd) runCommand(d.cmd, d.cmdAck);
        }, e => console.warn("[Presence] écoute :", e.code || e));

        console.log("[ORCHESTRA] Présence temps réel ✓", u.email);
    }

    // Attendre la session (auth.js remplit window.currentUser)
    const wait = setInterval(() => {
        if (window.currentUser && window.currentUser.email) { clearInterval(wait); start(); }
    }, 1000);
    setTimeout(() => clearInterval(wait), 10 * 60 * 1000);

    // À la déconnexion volontaire : passer « hors ligne » d'abord
    const _origSignOut = window.signOut;
    if (typeof _origSignOut === "function") {
        window.signOut = async function () {
            try { await write("offline"); } catch (_) {}
            if (unsub) unsub();
            clearInterval(timer);
            return _origSignOut.apply(this, arguments);
        };
    }
})();
