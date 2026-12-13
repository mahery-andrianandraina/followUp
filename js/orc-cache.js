// ============================================================
//  ORCHESTRA — Ouverture instantanée (données en cache)
//  Fichier : js/orc-cache.js — à charger JUSTE APRÈS js/db-scope.js
//
//  • Chaque chargement complet réussi est gardé dans le navigateur
//    (IndexedDB, une copie par base : la vôtre, ou celle d'un user
//    que l'admin consulte). 
//  • À l'ouverture suivante, l'app affiche tout de suite cette copie,
//    pendant que le serveur Google Sheets répond. Une bande en haut
//    indique « Mise à jour des données… ».
//  • Dès que les vraies données arrivent, l'app se met à jour seule.
//  • Sécurité : tant que les données ne sont pas à jour, les
//    modifications attendent. Si les données ont changé entre-temps,
//    la modification est annulée et on vous demande de la refaire.
//  • Le cache est effacé à la déconnexion.
// ============================================================
(function () {
    "use strict";

    const DB_NAME = "orc_cache", STORE = "loads", MAX_AGE = 30 * 864e5; // 30 jours max
    const _fetch = window.fetch.bind(window);

    // ── Petit IndexedDB ──────────────────────────────────────
    let _db = null;
    function idb() {
        if (_db) return _db;
        _db = new Promise((res, rej) => {
            try {
                const r = indexedDB.open(DB_NAME, 1);
                r.onupgradeneeded = () => r.result.createObjectStore(STORE);
                r.onsuccess = () => res(r.result);
                r.onerror = () => rej(r.error);
            } catch (e) { rej(e); }
        });
        return _db;
    }
    async function cacheGet(k) {
        try { const db = await idb(); return await new Promise(res => { const q = db.transaction(STORE).objectStore(STORE).get(k); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); }); }
        catch (_) { return null; }
    }
    async function cacheSet(k, v) {
        try { const db = await idb(); await new Promise(res => { const t = db.transaction(STORE, "readwrite"); t.objectStore(STORE).put(v, k); t.oncomplete = res; t.onerror = res; }); }
        catch (_) {}
    }
    async function cacheClear() {
        try { const db = await idb(); await new Promise(res => { const t = db.transaction(STORE, "readwrite"); t.objectStore(STORE).clear(); t.oncomplete = res; t.onerror = res; }); }
        catch (_) {}
    }
    window.orcCacheClear = cacheClear;

    const owner = () => { try { return (window.orcDbOwner && window.orcDbOwner()) || ""; } catch (_) { return ""; } };
    const keyOf = () => "load:" + (owner() || "me");
    const gasUrl = () => window.GOOGLE_APPS_SCRIPT_URL || (typeof GOOGLE_APPS_SCRIPT_URL !== "undefined" ? GOOGLE_APPS_SCRIPT_URL : "");
    const isFullLoad = (url, init) => {
        const g = gasUrl();
        const m = ((init && init.method) || "GET").toUpperCase();
        return !!g && m === "GET" && typeof url === "string" && url === g;
    };
    const isGasPost = (url, init) => {
        const g = gasUrl();
        return !!g && typeof url === "string" && url.split("?")[0] === g.split("?")[0] && init && String(init.method || "").toUpperCase() === "POST";
    };
    const isReadAction = body => {
        try {
            const a = String(JSON.parse(body).action || "");
            return /^(GET|LIST|READ|FETCH|DB_WHOAMI|DB_LIST|DB_SHEETS|DHL_MANUAL_LIST|PING)/i.test(a) || /_(GET|LIST|STATUS|REFRESH)$/i.test(a);
        } catch (_) { return true; }
    };
    const okJson = txt => { try { return JSON.parse(txt).status === "ok"; } catch (_) { return false; } };
    const asResponse = txt => new Response(txt, { status: 200, headers: { "Content-Type": "application/json" } });

    // État du chargement « cache puis réseau »
    let live = null;          // Promise<string|null> : réponse réseau attendue
    let liveText = null;      // texte réseau reçu
    let cacheText = null;     // texte affiché depuis le cache
    let showingCache = false;

    // ── Interception ─────────────────────────────────────────
    window.fetch = async function (input, init) {
        const url = typeof input === "string" ? input : (input && input.url) || "";

        // 1. Chargement complet
        if (isFullLoad(url, init)) {
            // Données réseau déjà arrivées pendant l'affichage du cache → on les sert
            if (liveText) { const t = liveText; liveText = null; return asResponse(t); }

            const first = !(window.state && window.state._loadedOnce);
            if (first && !showingCache) {
                const c = await cacheGet(keyOf());
                if (c && c.text && Date.now() - c.at < MAX_AGE) {
                    cacheText = c.text;
                    showingCache = true;
                    startLive(input, init, c.at);
                    return asResponse(c.text);
                }
            }
            // Cas normal : réseau, puis on garde une copie
            const res = await _fetch(input, init);
            try { const t = await res.clone().text(); if (okJson(t)) cacheSet(keyOf(), { at: Date.now(), text: t }); } catch (_) {}
            return res;
        }

        // 2. Modification pendant l'affichage du cache : on attend les vraies données
        if (showingCache && isGasPost(url, init) && !isReadAction(init.body)) {
            const fresh = await live;
            if (fresh && fresh !== cacheText) {
                if (typeof window.showToast === "function")
                    window.showToast("Les données venaient d'être mises à jour. Refaites votre modification.", "warning", 6000);
                return asResponse(JSON.stringify({ status: "error", message: "Données mises à jour, refaites la modification." }));
            }
        }
        return _fetch(input, init);
    };

    function startLive(input, init, cacheAt) {
        banner("loading", cacheAt);
        live = _fetch(input, init)
            .then(r => r.text())
            .then(t => okJson(t) ? t : null)
            .catch(() => null);
        live.then(async t => {
            if (!t) { banner("offline", cacheAt); return; }
            cacheSet(keyOf(), { at: Date.now(), text: t });
            // Attendre que l'app ait fini d'afficher le cache
            for (let i = 0; i < 100 && !(window.state && window.state._loadedOnce); i++) await new Promise(r => setTimeout(r, 100));
            if (t !== cacheText && typeof window.fetchAllData === "function") {
                liveText = t;
                try { await window.fetchAllData(); } catch (_) {}
            }
            showingCache = false; cacheText = null;
            banner("done");
        });
    }

    // ── Bande d'information ──────────────────────────────────
    function css() {
        if (document.getElementById("orc-cache-css")) return;
        const st = document.createElement("style");
        st.id = "orc-cache-css";
        st.textContent = `
        #orc-cache-band { position: fixed; top: 74px; left: 50%; transform: translateX(-50%) translateY(-8px); z-index: 12600; opacity: 0;
            display: flex; align-items: center; gap: 10px; padding: 8px 10px 8px 14px; border-radius: 20px; max-width: calc(100vw - 32px);
            background: #E8F0FE; color: #174EA6; border: 1px solid #D2E3FC; font: 400 13px "Google Sans",Roboto,Arial,sans-serif;
            box-shadow: 0 1px 3px rgba(60,64,67,.15), 0 4px 12px rgba(60,64,67,.1); transition: opacity .2s, transform .2s; pointer-events: none; }
        #orc-cache-band.on { opacity: 1; transform: translateX(-50%) translateY(0); pointer-events: auto; }
        #orc-cache-band b { font-weight: 500; }
        #orc-cache-band small { color: #3C4043; font-size: 12px; }
        #orc-cache-band.off { background: #FEF7E0; color: #B06000; border-color: #FBE3A6; }
        #orc-cache-band.ok { background: #E6F4EA; color: #137333; border-color: #CEEAD6; }
        #orc-cache-band svg.spin { width: 16px; height: 16px; animation: orc-cb-rot 1s linear infinite; flex-shrink: 0; }
        #orc-cache-band svg.spin circle { fill: none; stroke: currentColor; stroke-width: 3; stroke-dasharray: 40 60; stroke-linecap: round; }
        #orc-cache-band button { border: none; background: transparent; color: inherit; font: 500 13px "Google Sans",Roboto,Arial,sans-serif;
            padding: 4px 10px; border-radius: 14px; cursor: pointer; }
        #orc-cache-band button:hover { background: rgba(0,0,0,.06); }
        @keyframes orc-cb-rot { to { transform: rotate(360deg); } }
        `;
        document.head.appendChild(st);
    }
    function whenText(at) {
        const d = new Date(at), now = new Date();
        const t = d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
        const day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
        const diff = Math.round((day(now) - day(d)) / 864e5);
        if (diff <= 0) return "d'aujourd'hui " + t;
        if (diff === 1) return "d'hier " + t;
        return "du " + d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) + " " + t;
    }
    let _hideT = null;
    function banner(mode, at) {
        const go = () => {
            css();
            let b = document.getElementById("orc-cache-band");
            if (!b) { b = document.createElement("div"); b.id = "orc-cache-band"; b.setAttribute("role", "status"); document.body.appendChild(b); }
            clearTimeout(_hideT);
            b.className = "";
            if (mode === "loading") {
                b.innerHTML = `<svg class="spin" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/></svg>
                    <span><b>Mise à jour des données…</b> <small>Affichage des données ${whenText(at)}</small></span>`;
            } else if (mode === "offline") {
                b.className = "off";
                b.innerHTML = `<span><b>Serveur injoignable</b> <small>Données ${whenText(at)}, modifications impossibles</small></span><button type="button">Réessayer</button>`;
                b.querySelector("button").onclick = () => location.reload();
            } else {
                b.className = "ok";
                b.innerHTML = `<span><b>Données à jour</b></span>`;
                _hideT = setTimeout(() => b.classList.remove("on"), 1800);
            }
            requestAnimationFrame(() => b.classList.add("on"));
        };
        if (document.body) go(); else document.addEventListener("DOMContentLoaded", go);
    }

    // ── Effacer le cache à la déconnexion ────────────────────
    function hookSignOut() {
        try {
            if (window.firebase && firebase.auth) {
                const a = firebase.auth();
                if (a && a.signOut && !a.__orcCache) {
                    const so = a.signOut.bind(a);
                    a.signOut = async function () { await cacheClear(); return so(); };
                    a.__orcCache = true;
                }
            }
        } catch (_) {}
    }
    hookSignOut();
    document.addEventListener("DOMContentLoaded", hookSignOut);
})();
