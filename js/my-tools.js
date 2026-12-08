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
    const TOOLS = [
        { name: "iLovePDF",     desc: "Fusionner, compresser, convertir des PDF",
          url: "https://www.ilovepdf.com/fr",
          logos: ["https://www.ilovepdf.com/img/favicons-ilovepdf/apple-touch-icon.png", fav("ilovepdf.com"), "https://www.ilovepdf.com/favicon.ico"],
          icon: "ti-file-type-pdf", bg: "#fce8e6", fg: "#c5221f" },
        { name: "Signature PI", desc: "Signer les PI avec ma signature et mon tampon",
          url: "https://mahery-andrianandraina.github.io/signature-PI/",
          logos: ["https://mahery-andrianandraina.github.io/signature-PI/favicon.ico", fav("mahery-andrianandraina.github.io")],
          icon: "ti-signature", bg: "#f3e8fd", fg: "#7b1fa2" },
        { name: "Tickets IT",   desc: "SOCOTA IT Portal — créer et suivre mes tickets",
          url: "http://socota-sw:9675/portal",
          logos: ["http://socota-sw:9675/favicon.ico", "http://socota-sw:9675/portal/favicon.ico"],
          icon: "ti-ticket", bg: "#d3e3fd", fg: "#0b57d0", internal: true },
        { name: "Training",     desc: "Training Platform — formations Socota",
          url: "https://training.socota.com/",
          logos: ["https://training.socota.com/favicon.ico", fav("training.socota.com"), fav("socota.com")],
          icon: "ti-school", bg: "#c4eed0", fg: "#0d652d" },
        { name: "GitHub",       desc: "Mes dépôts : ORCHESTRA, portfolio, outils",
          url: "https://github.com/mahery-andrianandraina",
          logos: ["https://github.githubassets.com/favicons/favicon.svg", fav("github.com")],
          icon: "ti-brand-github", bg: "#e8eaed", fg: "#1f2328" },
        { name: "MOE",          desc: "MOE web app — Jaza Soft",
          url: "https://moe.jaza-soft.com/login",
          logos: ["https://moe.jaza-soft.com/favicon.ico", fav("moe.jaza-soft.com"), fav("jaza-soft.com")],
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
        .mt-box { background: #f8fafd; border-radius: 22px; padding: 16px 12px 12px; }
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
            img.addEventListener("load", () => { if (img.naturalWidth < 8) next(); });   // favicon vide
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
