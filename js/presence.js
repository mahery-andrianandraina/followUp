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
    let clockOffset = 0;      // heure Google − heure de cet appareil (ms)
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

    // Contexte joint aux tickets d'assistance (support.js)
    window.orcPresenceInfo = () => ({ view: currentView(), device: device().label, mobile: device().mobile, version: appVersion() });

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

    // ── Message de l'admin : « Assistance ORCHESTRA » ────────────
    // Animation : une bulle étincelle (style Gemini) apparaît au centre,
    // tourne puis s'agrandit en fenêtre ; le contenu arrive ligne par ligne.
    const SPARK = "M12 0C12 6.6 17.4 12 24 12C17.4 12 12 17.4 12 24C12 17.4 6.6 12 0 12C6.6 12 12 6.6 12 0Z";
    const HEADSET = "M12 1a9 9 0 00-9 9v7c0 1.66 1.34 3 3 3h3v-8H5v-2a7 7 0 0114 0v2h-4v8h4v1h-7v2h6c1.66 0 3-1.34 3-3V10a9 9 0 00-9-9z";

    function injectMsgCSS() {
        if (document.getElementById("orc-am-css")) return;
        const st = document.createElement("style");
        st.id = "orc-am-css";
        st.textContent = `
        #orc-admin-msg{position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;padding:16px;
            background:rgba(32,33,36,0);transition:background .35s;font-family:'Google Sans',Roboto,Arial,sans-serif;}
        #orc-admin-msg.show{background:rgba(32,33,36,.42);}
        #orc-admin-msg.out{background:rgba(32,33,36,0);}
        .am-box{position:relative;width:72px;height:72px;border-radius:36px;background:#fff;overflow:hidden;isolation:isolate;
            box-shadow:0 8px 28px rgba(0,0,0,.22);transform:scale(0);opacity:0;
            transition:width .55s cubic-bezier(.3,1.25,.5,1),height .55s cubic-bezier(.3,1.25,.5,1),border-radius .55s ease,transform .3s,opacity .3s;}
        .am-box.pop{animation:amPop .5s cubic-bezier(.2,1.6,.4,1) forwards;}
        @keyframes amPop{0%{transform:scale(0) rotate(-40deg);opacity:0}100%{transform:scale(1) rotate(0);opacity:1}}
        .am-box.open{transform:scale(1);opacity:1;}
        /* Fond de la bulle : les 4 couleurs Google qui tournent, puis fondu vers le blanc à l'ouverture */
        .am-bg{position:absolute;left:50%;top:50%;width:160px;height:160px;margin:-80px 0 0 -80px;z-index:-1;border-radius:50%;
            background:conic-gradient(from 0deg,#4285F4,#EA4335,#FBBC05,#34A853,#4285F4);filter:blur(6px);
            animation:amBg 1.4s linear infinite;transition:opacity .35s;}
        @keyframes amBg{to{transform:rotate(360deg)}}
        .am-box.open .am-bg{opacity:0;animation:none;}
        /* Fenêtre ouverte : fond Google (voile léger des 4 couleurs) + contour 4 couleurs qui tourne */
        @property --am-a{syntax:"<angle>";inherits:false;initial-value:0deg;}
        .am-wash{position:absolute;inset:0;z-index:-1;opacity:0;transition:opacity .6s .2s;
            background:
              radial-gradient(120% 70% at 0% 0%, rgba(66,133,244,.16), transparent 60%),
              radial-gradient(90% 60% at 100% 0%, rgba(234,67,53,.11), transparent 60%),
              radial-gradient(90% 70% at 100% 100%, rgba(251,188,5,.13), transparent 60%),
              radial-gradient(100% 70% at 0% 100%, rgba(52,168,83,.12), transparent 60%),
              #fff;}
        .am-box.open .am-wash{opacity:1;}
        .am-box::before{content:"";position:absolute;inset:0;border-radius:inherit;padding:2px;z-index:2;pointer-events:none;opacity:0;
            background:conic-gradient(from var(--am-a),#4285F4,#EA4335,#FBBC05,#34A853,#4285F4);
            -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;
            mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0);
            transition:opacity .5s .25s;animation:amBorder 4s linear infinite;}
        .am-box.open::before{opacity:1;}
        @keyframes amBorder{to{--am-a:360deg}}
        .am-box.open{box-shadow:0 0 0 1px rgba(255,255,255,.6),0 12px 40px rgba(66,133,244,.25),0 4px 14px rgba(0,0,0,.18);}
        .am-spark{position:absolute;left:50%;top:50%;width:40px;height:40px;margin:-20px 0 0 -20px;filter:drop-shadow(0 1px 2px rgba(0,0,0,.18));
            animation:amSpin 1.1s cubic-bezier(.4,0,.2,1) infinite;transition:opacity .25s,transform .35s;}
        .am-spark svg{width:100%;height:100%;display:block;}
        @keyframes amSpin{0%{transform:rotate(0) scale(1)}50%{transform:rotate(180deg) scale(.78)}100%{transform:rotate(360deg) scale(1)}}
        .am-box.open .am-spark{opacity:0;transform:scale(.3);animation:none;}
        .am-in{width:min(420px,calc(100vw - 32px));padding:24px 24px 18px;text-align:center;opacity:0;transition:opacity .2s .15s;}
        .am-box.open .am-in{opacity:1;}
        .am-ic{width:52px;height:52px;margin:0 auto 12px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(60,64,67,.2);display:flex;align-items:center;justify-content:center;position:relative;}
        .am-ic svg{width:26px;height:26px;fill:#0b57d0;}
        .am-ic::after{content:"";position:absolute;inset:-5px;border-radius:50%;border:2px solid #1a73e8;opacity:0;}
        .am-box.open .am-ic::after{animation:amRing 1.6s ease-out .5s 2;}
        @keyframes amRing{0%{transform:scale(.8);opacity:.7}100%{transform:scale(1.35);opacity:0}}
        .am-l{opacity:0;transform:translateY(8px);}
        .am-box.open .am-l{animation:amLine .4s cubic-bezier(.2,.9,.3,1) forwards;}
        @keyframes amLine{to{opacity:1;transform:none}}
        .am-t{font-size:20px;line-height:28px;color:#1f1f1f;}
        .am-s{font-size:12px;color:#5f6368;margin:2px 0 14px;display:inline-flex;align-items:center;gap:6px;}
        .am-s svg{width:12px;height:12px;}
        .am-m{font-size:14px;line-height:21px;color:#1f1f1f;white-space:pre-wrap;text-align:left;background:rgba(255,255,255,.75);
            border:1px solid rgba(66,133,244,.18);border-radius:4px 16px 16px 16px;padding:12px 14px;backdrop-filter:blur(4px);}
        .am-a{display:flex;justify-content:flex-end;margin-top:16px;}
        .am-a button{border:none;background:#0b57d0;color:#fff;font:500 14px 'Google Sans',Roboto,Arial,sans-serif;padding:10px 22px;border-radius:20px;cursor:pointer;outline:none;transition:box-shadow .15s;}
        .am-a button:hover,.am-a button:focus-visible{box-shadow:0 1px 3px rgba(60,64,67,.3),0 4px 8px 3px rgba(60,64,67,.15);}
        .am-box.close{transform:scale(.9);opacity:0;transition:transform .2s ease-in,opacity .2s ease-in;}
        @media (prefers-reduced-motion:reduce){.am-box,.am-box *{animation:none!important;transition:none!important}}`;
        document.head.appendChild(st);
    }

    function showAdminMessage(text, opts) {
        opts = opts || {};
        document.getElementById("orc-admin-msg")?.remove();
        injectMsgCSS();
        const safe = String(text || "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
        const time = new Date(opts.at || Date.now()).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
        const gid = "amg" + Date.now();
        const ov = document.createElement("div");
        ov.id = "orc-admin-msg";
        ov.setAttribute("role", "alertdialog");
        ov.setAttribute("aria-modal", "true");
        ov.setAttribute("aria-label", "Message de l'assistance ORCHESTRA");
        ov.innerHTML = `
          <div class="am-box">
            <div class="am-bg"></div>
            <div class="am-wash"></div>
            <div class="am-spark"><svg viewBox="0 0 24 24" aria-hidden="true">
              <defs><linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stop-color="#4285F4"/><stop offset=".35" stop-color="#EA4335"/><stop offset=".65" stop-color="#FBBC05"/><stop offset="1" stop-color="#34A853"/></linearGradient></defs>
              <path d="${SPARK}" fill="#fff"/></svg></div>
            <div class="am-in">
              <div class="am-ic am-l" style="animation-delay:.05s"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${HEADSET}"/></svg></div>
              <div class="am-t am-l" style="animation-delay:.15s">Un message pour vous</div>
              <div class="am-s am-l" style="animation-delay:.22s">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${SPARK}" fill="url(#${gid})"/></svg>Assistance ORCHESTRA · ${time}</div>
              <div class="am-m am-l" style="animation-delay:.32s">${safe}</div>
              <div class="am-a am-l" style="animation-delay:.45s"><button type="button">Compris</button></div>
            </div>
          </div>`;
        document.body.appendChild(ov);
        const box = ov.querySelector(".am-box"), inner = ov.querySelector(".am-in"), btn = ov.querySelector("button");

        // 1) fond + bulle étincelle
        requestAnimationFrame(() => { ov.classList.add("show"); box.classList.add("pop"); });
        // 2) la bulle s'agrandit jusqu'à la taille du message
        setTimeout(() => {
            const w = inner.offsetWidth, h = inner.offsetHeight;
            box.classList.remove("pop");
            box.classList.add("open");
            box.style.width = w + "px";
            box.style.height = h + "px";
            box.style.borderRadius = "28px";
            setTimeout(() => { box.style.height = "auto"; btn.focus({ preventScroll: true }); }, 650);
        }, 1150);

        // Fermeture animée
        let closed = false;
        const close = () => {
            if (closed) return; closed = true;
            document.removeEventListener("keydown", onKey);
            if (typeof opts.onRead === "function") { try { opts.onRead(); } catch (_) {} }
            box.classList.add("close"); ov.classList.add("out");
            setTimeout(() => { ov.remove(); if (typeof opts.onClosed === "function") opts.onClosed(); }, 260);
        };
        const onKey = e => { if (e.key === "Escape" || (e.key === "Enter" && box.classList.contains("open"))) close(); };
        btn.onclick = close;
        ov.addEventListener("click", e => { if (e.target === ov && box.classList.contains("open")) close(); });
        document.addEventListener("keydown", onKey);
    }

    // ══════════════════════════════════════════════════════════
    //  MESSAGES DE L'ADMIN (collection « messages »)
    //  • ciblés : tout le monde, une liste d'emails…
    //  • programmés : showAt dans le futur → affichés à l'heure prévue
    //  • accusé de lecture : messages/{id}/reads/{email} écrit au clic « Compris »
    // ══════════════════════════════════════════════════════════
    const READ_KEY = "orc_msg_read";
    const msgQueue = [], msgTimers = {};
    let msgShowing = false;
    const localRead = () => { try { return JSON.parse(localStorage.getItem(READ_KEY) || "[]"); } catch (_) { return []; } };
    const markLocalRead = id => { const r = localRead(); if (!r.includes(id)) r.push(id); try { localStorage.setItem(READ_KEY, JSON.stringify(r.slice(-200))); } catch (_) {} };

    function nextMessage() {
        if (msgShowing || !msgQueue.length) return;
        msgShowing = true;
        const m = msgQueue.shift();
        const onRead = () => {
            markLocalRead(m.id);
            const u = window.currentUser || {};
            firebase.firestore().collection("messages").doc(m.id).collection("reads").doc(u.email)
                .set({ readAt: Date.now(), name: u.displayName || "", email: u.email })
                .catch(e => console.warn("[Messages] accusé de lecture :", e.code || e));
        };
        const done = () => { msgShowing = false; setTimeout(nextMessage, 600); };
        const go = () => {
            // Nouveautés envoyées par l'admin → fenêtre « Nouveautés » avec les fonctions choisies
            if (m.type === "whatsnew" && typeof window.orcShowWhatsNew === "function" &&
                window.orcShowWhatsNew(m.release, m.features, { onClose: () => { onRead(); done(); } })) return;
            showAdminMessage(m.text, { at: m.showAt || m.createdAt, onRead, onClosed: done });
        };
        if (typeof window.orcWhenAppReady === "function") window.orcWhenAppReady(go); else go();
    }

    function queueMessage(m) {
        if (msgQueue.some(x => x.id === m.id)) return;
        msgQueue.push(m);
        msgQueue.sort((a, b) => (a.showAt || a.createdAt) - (b.showAt || b.createdAt));
        nextMessage();
    }

    function startMessages(db, email) {
        const seenCheck = {};
        db.collection("messages").where("expiresAt", ">", Date.now() - 864e5).onSnapshot(snap => {
            snap.docChanges().forEach(ch => {
                const id = ch.doc.id;
                if (ch.type === "removed") { clearTimeout(msgTimers[id]); const i = msgQueue.findIndex(x => x.id === id); if (i >= 0) msgQueue.splice(i, 1); return; }
                const m = { id, ...ch.doc.data() };
                const forMe = m.to === "*" || (Array.isArray(m.to) && m.to.includes(email));
                if (!forMe || m.cancelled || localRead().includes(id)) return;
                // Message immédiat → affiché tout de suite, quelle que soit l'heure des appareils.
                // Message programmé → heure prévue corrigée du décalage d'horloge de l'admin et du nôtre.
                const immediate = !m.showAt || !m.createdAt || m.showAt - m.createdAt < 60000;
                const sentMs = m.sentAt && m.sentAt.toMillis ? m.sentAt.toMillis() : 0;
                const adminSkew = sentMs && m.createdAt ? m.createdAt - sentMs : 0;
                const due = (m.showAt || m.createdAt || 0) - adminSkew;
                const schedule = () => {
                    clearTimeout(msgTimers[id]);
                    const wait = immediate ? 0 : due - (Date.now() + clockOffset);
                    if (wait > 0) {
                        if (wait < 2 ** 31 - 1) msgTimers[id] = setTimeout(() => queueMessage(m), wait);
                    } else queueMessage(m);
                };
                if (seenCheck[id]) { schedule(); return; }
                seenCheck[id] = true;
                // Déjà lu sur un autre appareil ?
                db.collection("messages").doc(id).collection("reads").doc(email).get()
                    .then(d => { if (d.exists) markLocalRead(id); else schedule(); })
                    .catch(() => schedule());
            });
        }, e => console.warn("[Messages] écoute :", e.code || e));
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
            // Écart entre notre horloge et celle de Google (pour les messages programmés)
            if (d && !doc.metadata.hasPendingWrites && d.lastSeen && d.lastSeen.toMillis && d.lastSeenMs) {
                const off = d.lastSeen.toMillis() - d.lastSeenMs;
                if (Math.abs(off) < 7 * 864e5) clockOffset = off;
            }
            if (d && d.cmd) runCommand(d.cmd, d.cmdAck);
        }, e => console.warn("[Presence] écoute :", e.code || e));

        startMessages(db, u.email);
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
