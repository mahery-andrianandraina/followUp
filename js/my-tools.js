// ============================================================
//  ORCHESTRA — « Mes outils » dans l'en-tête
//  Fichier : js/my-tools.js  (charger après header-google.js)
//
//  Une icône 🛠 à côté de la cloche ouvre une grille de tuiles (avec le logo original de chaque site)
//  (comme le lanceur d'applications Google). Chaque outil s'ouvre
//  dans un nouvel onglet du navigateur.
//
//  POUR AJOUTER / MODIFIER UN OUTIL : éditer la liste TOOLS ci-dessous.
//    icon  : nom d'icône Tabler (https://tabler.io/icons), ex. "ti-file"
//    bg / fg : couleurs de la tuile (fond / icône)
//    internal : true si le lien ne marche que sur le réseau Socota
// ============================================================

(function initMyTools() {

    // logos : adresses essayées dans l'ordre pour afficher le LOGO ORIGINAL du site
    // (favicon du site, puis service d'icônes de Google). Si aucune ne marche,
    // l'icône Tabler (icon / bg / fg) est affichée à la place.
    const fav = d => `https://www.google.com/s2/favicons?domain=${d}&sz=128`;
    // Logos créés pour ORCHESTRA (les sites n'en publient pas d'utilisable).
    // Copies modifiables dans assets/tools/*.svg
    const LOGO = {
        sig:      "data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 48 48%22 width=%2248%22 height=%2248%22%3E%3Cpath d=%22M11 4h19l9 9v29a3 3 0 0 1-3 3H11a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z%22 fill=%22%23f3e8fd%22/%3E%3Cpath d=%22M30 4v7a2 2 0 0 0 2 2h7z%22 fill=%22%23d7aefb%22/%3E%3Cpath d=%22M13 16h12M13 21h18M13 26h14%22 stroke=%22%23c58af9%22 stroke-width=%222%22 stroke-linecap=%22round%22/%3E%3Cpath d=%22M12 37c3-5 5-7 6.5-6s-2 6 .5 6 3.5-5 5.5-4 .5 4 2.5 4 3-2 4-3%22 fill=%22none%22 stroke=%22%237b1fa2%22 stroke-width=%222.2%22 stroke-linecap=%22round%22 stroke-linejoin=%22round%22/%3E%3Ccircle cx=%2235.5%22 cy=%2235.5%22 r=%227.5%22 fill=%22%23fff%22 stroke=%22%23d93025%22 stroke-width=%222%22/%3E%3Ctext x=%2235.5%22 y=%2238.6%22 text-anchor=%22middle%22 font-family=%22Arial,sans-serif%22 font-size=%228.5%22 font-weight=%22700%22 fill=%22%23d93025%22%3EPI%3C/text%3E%3C/svg%3E",
        it:       "data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 48 48%22 width=%2248%22 height=%2248%22%3E%3Cpath d=%22M9 9h30a3 3 0 0 1 3 3v6.5a5.5 5.5 0 0 0 0 11V36a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3v-6.5a5.5 5.5 0 0 0 0-11V12a3 3 0 0 1 3-3z%22 fill=%22%231a73e8%22/%3E%3Cpath d=%22M31 11v26%22 stroke=%22%23d3e3fd%22 stroke-width=%221.6%22 stroke-dasharray=%222.4 2.4%22/%3E%3Ctext x=%2219%22 y=%2228.6%22 text-anchor=%22middle%22 font-family=%22Arial,sans-serif%22 font-size=%2213%22 font-weight=%22700%22 fill=%22%23fff%22%3EIT%3C/text%3E%3C/svg%3E",
        training: "data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 48 48%22 width=%2248%22 height=%2248%22%3E%3Crect x=%222%22 y=%222%22 width=%2244%22 height=%2244%22 rx=%2212%22 fill=%22%23188038%22/%3E%3Cpath d=%22M24 11 6 19l18 8 18-8z%22 fill=%22%23fff%22/%3E%3Cpath d=%22M13 23v8c0 3 5 6 11 6s11-3 11-6v-8l-11 5z%22 fill=%22%23c4eed0%22/%3E%3Cpath d=%22M38 20v9%22 stroke=%22%23fff%22 stroke-width=%222%22 stroke-linecap=%22round%22/%3E%3Ccircle cx=%2238%22 cy=%2231%22 r=%222.2%22 fill=%22%23fbbc04%22/%3E%3C/svg%3E",
        moe:      "data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 48 48%22 width=%2248%22 height=%2248%22%3E%3Crect x=%222%22 y=%222%22 width=%2244%22 height=%2244%22 rx=%2212%22 fill=%22%230b57d0%22/%3E%3Crect x=%222%22 y=%222%22 width=%2244%22 height=%2244%22 rx=%2212%22 fill=%22none%22/%3E%3Cpath d=%22M2 30h44v4a12 12 0 0 1-12 12H14A12 12 0 0 1 2 34z%22 fill=%22%230842a0%22/%3E%3Ctext x=%2224%22 y=%2226%22 text-anchor=%22middle%22 font-family=%22Arial,sans-serif%22 font-size=%2214.5%22 font-weight=%22700%22 fill=%22%23fff%22 letter-spacing=%22.5%22%3EMOE%3C/text%3E%3Cpath d=%22M12 38h24%22 stroke=%22%238ab4f8%22 stroke-width=%222.4%22 stroke-linecap=%22round%22/%3E%3Ccircle cx=%2236%22 cy=%2238%22 r=%222.4%22 fill=%22%23fbbc04%22/%3E%3C/svg%3E"
    };
    const TOOLS = [
        { name: "iLovePDF",     desc: "Fusionner, compresser, convertir des PDF",
          url: "https://www.ilovepdf.com/fr",
          logos: ["https://www.ilovepdf.com/img/favicons-ilovepdf/apple-touch-icon.png", fav("ilovepdf.com"), "https://www.ilovepdf.com/favicon.ico"],
          icon: "ti-file-type-pdf", bg: "#fce8e6", fg: "#c5221f" },
        { name: "Signature PI", desc: "Signer les PI avec ma signature et mon tampon",
          url: "https://mahery-andrianandraina.github.io/signature-PI/",
          logos: [LOGO.sig],
          icon: "ti-signature", bg: "#f3e8fd", fg: "#7b1fa2" },
        { name: "Tickets IT",   desc: "SOCOTA IT Portal — créer et suivre mes tickets",
          url: "http://socota-sw:9675/portal",
          // Logo intégré : rien n'est chargé depuis le serveur interne (sinon le navigateur
          // demande l'autorisation « Accéder aux appareils du réseau local »).
          logos: [LOGO.it],
          icon: "ti-ticket", bg: "#d3e3fd", fg: "#0b57d0", internal: true },
        { name: "Training",     desc: "Training Platform — formations Socota",
          url: "https://training.socota.com/",
          logos: [LOGO.training],
          icon: "ti-school", bg: "#c4eed0", fg: "#0d652d" },
        { name: "DHL Expédition", desc: "MyDHL+ — créer une expédition (AWB)",
          url: "https://mydhl.express.dhl/mg/fr/home.html",
          logos: ["https://www.dhl.com/content/dam/dhl/global/core/images/favicons/apple-touch-icon.png", fav("dhl.com"), fav("mydhl.express.dhl")],
          icon: "ti-truck-delivery", bg: "#ffcc00", fg: "#d40511" },
        { name: "DHL Tracking",   desc: "Suivre un colis avec son AWB",
          url: "https://www.dhl.com/mg-fr/home/tracking.html",
          logos: ["https://www.dhl.com/content/dam/dhl/global/core/images/favicons/apple-touch-icon.png", fav("dhl.com")],
          icon: "ti-map-pin", bg: "#ffcc00", fg: "#d40511" },
        // ── Assistants IA ──
        { name: "Claude",       desc: "Assistant IA d'Anthropic",
          url: "https://claude.ai/new",
          logos: [fav("claude.ai"), fav("anthropic.com")],
          icon: "ti-message-chatbot", bg: "#f5ede6", fg: "#c96442" },
        { name: "ChatGPT",      desc: "Assistant IA d'OpenAI",
          url: "https://chatgpt.com/",
          logos: [fav("chatgpt.com"), fav("openai.com")],
          icon: "ti-brand-openai", bg: "#e8eaed", fg: "#10a37f" },
        { name: "Gemini",       desc: "Assistant IA de Google",
          url: "https://gemini.google.com/app",
          logos: [fav("gemini.google.com")],
          icon: "ti-sparkles", bg: "#e8f0fe", fg: "#1a73e8" },
        { name: "Grok",         desc: "Assistant IA de xAI",
          url: "https://grok.com/",
          logos: [fav("grok.com"), fav("x.ai")],
          icon: "ti-brand-x", bg: "#e8eaed", fg: "#000000" },
        { name: "GitHub",       desc: "Mes dépôts : ORCHESTRA, portfolio, outils",
          url: "https://github.com/mahery-andrianandraina",
          logos: ["https://github.githubassets.com/favicons/favicon.svg", fav("github.com")],
          icon: "ti-brand-github", bg: "#e8eaed", fg: "#1f2328" },
        { name: "MOE",          desc: "MOE web app — Jaza Soft",
          url: "https://moe.jaza-soft.com/login",
          logos: [LOGO.moe],
          icon: "ti-world", bg: "#e6f4ea", fg: "#137333" }
    ];

    const esc = s => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

    // ══════════════════════════════════════════════════════════
    //  STYLES (même look que le lanceur ⋮⋮⋮)
    // ══════════════════════════════════════════════════════════
    function injectCSS() {
        if (document.getElementById("mt-styles")) return;
        const s = document.createElement("style");
        s.id = "mt-styles";
        s.textContent = `
        #mt-pop {
            position: fixed; z-index: 10960; width: 400px; max-width: calc(100vw - 16px);
            background: #e9eef6; border-radius: 28px; padding: 8px;
            box-shadow: 0 4px 8px 3px rgba(0,0,0,.15), 0 1px 3px rgba(0,0,0,.3);
            font-family: "Google Sans", Roboto, "Segoe UI", Arial, sans-serif; color: #1f1f1f;
            opacity: 0; transform: scale(.96); transform-origin: top right; pointer-events: none;
            transition: opacity .15s, transform .18s cubic-bezier(.2,0,0,1);
        }
        #mt-pop.open { opacity: 1; transform: none; pointer-events: auto; }
        .mt-box { background: #f8fafd; border-radius: 22px; padding: 16px 12px 12px; max-height: calc(100vh - 140px); overflow-y: auto; }
        .mt-h { margin: 0 8px 12px; font-size: 18px; font-weight: 500; }
        .mt-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 2px; }
        .mt-tile {
            position: relative; display: flex; flex-direction: column; align-items: center; gap: 8px;
            padding: 14px 6px 12px; border-radius: 16px; text-decoration: none; color: inherit; text-align: center;
        }
        .mt-tile:hover { background: #e1e8f2; }
        .mt-tile:focus-visible { outline: 2px solid #0b57d0; outline-offset: -2px; }
        .mt-lo { width: 52px; height: 52px; border-radius: 16px; display: flex; align-items: center; justify-content: center; font-size: 28px; }
        .mt-lo.has-img { background: #fff !important; box-shadow: inset 0 0 0 1px #e3e3e3; }
        .mt-lo img { width: 32px; height: 32px; object-fit: contain; border-radius: 6px; }
        .mt-nm { font-size: 13.5px; font-weight: 500; line-height: 17px; }
        .mt-ds { font-size: 11.5px; color: #5f6368; line-height: 15px; }
        .mt-net { position: absolute; top: 8px; right: 8px; font-size: 10px; font-weight: 500; padding: 1px 6px; border-radius: 99px; background: #fef7e0; color: #7a5900; }
        .mt-foot { font-size: 11.5px; color: #5f6368; text-align: center; padding: 8px 8px 4px; }
        `;
        document.head.appendChild(s);
    }

    // ══════════════════════════════════════════════════════════
    //  BOUTON DANS L'EN-TÊTE (à gauche de la cloche)
    // ══════════════════════════════════════════════════════════
    function ensureButton() {
        if (document.getElementById("mt-btn")) return true;
        const hr = document.querySelector(".header-right");
        const bell = document.getElementById("hg-bell");
        if (!hr || !bell) return false;
        const b = document.createElement("button");
        b.id = "mt-btn"; b.className = "hg-ib";
        b.dataset.tip = "Mes outils"; b.setAttribute("aria-label", "Mes outils");
        b.setAttribute("aria-haspopup", "true"); b.setAttribute("aria-expanded", "false");
        b.innerHTML = `<i class="ti ti-tools" aria-hidden="true"></i>`;
        b.onclick = e => { e.stopPropagation(); toggle(); };
        hr.insertBefore(b, bell);
        return true;
    }

    function ensurePopup() {
        let p = document.getElementById("mt-pop");
        if (p) return p;
        p = document.createElement("div");
        p.id = "mt-pop"; p.setAttribute("role", "dialog"); p.setAttribute("aria-label", "Mes outils");
        p.innerHTML = `
          <div class="mt-box">
            <h4 class="mt-h">Mes outils</h4>
            <div class="mt-grid">
              ${TOOLS.map(t => `
                <a class="mt-tile" href="${esc(t.url)}" target="_blank" rel="noopener noreferrer" title="${esc(t.desc)}">
                  ${t.internal ? `<span class="mt-net" title="Accessible uniquement depuis le réseau Socota">Réseau</span>` : ""}
                  <span class="mt-lo${t.logos && t.logos.length ? " has-img" : ""}" style="background:${t.bg};color:${t.fg}">${
                      t.logos && t.logos.length
                        ? `<img src="${esc(t.logos[0])}" alt="" referrerpolicy="no-referrer" data-next="${esc(t.logos.slice(1).join("|"))}" data-icon="${esc(t.icon)}">`
                        : `<i class="ti ${esc(t.icon)}" aria-hidden="true"></i>`}</span>
                  <span class="mt-nm">${esc(t.name)}</span>
                  <span class="mt-ds">${esc(t.desc)}</span>
                </a>`).join("")}
            </div>
          </div>
          <div class="mt-foot">S'ouvre dans un nouvel onglet</div>`;
        p.addEventListener("click", e => { if (e.target.closest(".mt-tile")) setTimeout(close, 150); });
        // Logo original : si une adresse échoue (ou image vide), on essaie la suivante,
        // puis on affiche l'icône de secours.
        p.querySelectorAll(".mt-lo img").forEach(img => {
            const next = () => {
                const rest = (img.dataset.next || "").split("|").filter(Boolean);
                if (rest.length) { img.dataset.next = rest.slice(1).join("|"); img.src = rest[0]; return; }
                const box = img.parentElement;
                box.classList.remove("has-img");
                box.innerHTML = `<i class="ti ${img.dataset.icon}" aria-hidden="true"></i>`;
            };
            img.addEventListener("error", next);
            img.addEventListener("load", () => { if (!img.src.startsWith("data:") && img.naturalWidth > 0 && img.naturalWidth < 8) next(); });   // favicon vide
        });
        document.body.appendChild(p);
        return p;
    }

    function position() {
        const p = document.getElementById("mt-pop"), b = document.getElementById("mt-btn");
        if (!p || !b) return;
        const r = b.getBoundingClientRect();
        p.style.top = Math.round(r.bottom + 8) + "px";
        p.style.right = Math.max(8, Math.round(window.innerWidth - r.right)) + "px";
    }

    function open() {
        // fermer le lanceur ⋮⋮⋮ et les notifications s'ils sont ouverts
        document.getElementById("hg-lch")?.classList.remove("open");
        document.getElementById("hg-apps")?.classList.remove("on");
        const p = ensurePopup();
        position();
        p.classList.add("open");
        const b = document.getElementById("mt-btn");
        if (b) { b.classList.add("on"); b.setAttribute("aria-expanded", "true"); }
    }
    function close() {
        document.getElementById("mt-pop")?.classList.remove("open");
        const b = document.getElementById("mt-btn");
        if (b) { b.classList.remove("on"); b.setAttribute("aria-expanded", "false"); }
    }
    function toggle() {
        const p = document.getElementById("mt-pop");
        if (p && p.classList.contains("open")) close(); else open();
    }

    // ══════════════════════════════════════════════════════════
    //  INIT
    // ══════════════════════════════════════════════════════════
    function init() {
        injectCSS();
        // l'ancien onglet du menu de gauche (version précédente) est retiré s'il existe
        document.getElementById("tab-tools")?.remove();
        document.getElementById("tools-screen")?.remove();

        let tries = 0;
        const t = setInterval(() => { if (ensureButton() || ++tries > 80) clearInterval(t); }, 400);

        document.addEventListener("click", e => {
            if (!e.target.closest("#mt-pop") && !e.target.closest("#mt-btn")) close();
            if (e.target.closest("#hg-apps, #hg-bell, #hg-avatar")) close();
        });
        document.addEventListener("keydown", e => { if (e.key === "Escape") close(); });
        window.addEventListener("resize", position);
        window.openMyTools = open;
    }

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
    else setTimeout(init, 400);

})();
