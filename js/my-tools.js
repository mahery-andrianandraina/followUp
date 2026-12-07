// ============================================================
//  ORCHESTRA — Onglet « Mes outils »
//  Fichier : js/my-tools.js  (charger après order-stats.js)
//
//  Regroupe les outils externes de Mahery. Chaque outil s'ouvre
//  dans un nouvel onglet du navigateur.
//
//  POUR AJOUTER / MODIFIER UN OUTIL : éditer la liste TOOLS ci-dessous.
//    icon  : nom d'icône Tabler (https://tabler.io/icons), ex. "ti-file"
//    color : couleur de la pastille
//    internal : true si le lien ne marche que sur le réseau Socota
// ============================================================

(function initMyTools() {

    const TOOLS = [
        {
            name: "iLovePDF",
            desc: "Fusionner, compresser, convertir et découper des PDF.",
            url: "https://www.ilovepdf.com/fr",
            icon: "ti-file-type-pdf",
            color: "#e5322d"
        },
        {
            name: "Coin Signature — PI",
            desc: "Signer les PI en PDF avec ma signature et mon tampon.",
            url: "https://mahery-andrianandraina.github.io/signature-PI/",
            icon: "ti-signature",
            color: "#9b72cb"
        },
        {
            name: "SOCOTA IT Portal",
            desc: "Créer et suivre mes tickets informatiques.",
            url: "http://socota-sw:9675/portal",
            icon: "ti-ticket",
            color: "#1a73e8",
            internal: true
        },
        {
            name: "Training Platform",
            desc: "Formations Socota en ligne.",
            url: "https://training.socota.com/",
            icon: "ti-school",
            color: "#188038"
        }
    ];

    const esc = s => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const host = u => { try { return new URL(u).host; } catch (_) { return u; } };

    // ══════════════════════════════════════════════════════════
    //  STYLES
    // ══════════════════════════════════════════════════════════
    function injectCSS() {
        if (document.getElementById("mt-styles")) return;
        const s = document.createElement("style");
        s.id = "mt-styles";
        s.textContent = `
        #tools-screen { display: none; padding: 8px 24px 40px; font-family: "Google Sans", Roboto, "Segoe UI", Arial, sans-serif; color: #1f1f1f; }
        #tools-screen.show { display: block; overflow-y: auto; }
        .mt-head { margin: 6px 0 20px; }
        .mt-head h2 { margin: 0; font-size: 22px; font-weight: 400; }
        .mt-head p { margin: 4px 0 0; font-size: 14px; color: #5f6368; }
        .mt-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 16px; max-width: 1200px; }
        .mt-card {
            position: relative; display: flex; flex-direction: column; gap: 14px;
            padding: 20px; border-radius: 16px; background: #fff; border: 1px solid #e3e3e3;
            text-decoration: none; color: inherit; cursor: pointer;
            transition: box-shadow .2s, transform .2s, border-color .2s;
        }
        .mt-card:hover { box-shadow: 0 1px 3px rgba(60,64,67,.3), 0 4px 12px rgba(60,64,67,.15); transform: translateY(-2px); border-color: transparent; }
        .mt-card:focus-visible { outline: 2px solid #0b57d0; outline-offset: 2px; }
        .mt-ic {
            width: 48px; height: 48px; border-radius: 14px; display: flex; align-items: center; justify-content: center;
            color: #fff; font-size: 26px;
        }
        .mt-name { font-size: 16px; font-weight: 500; }
        .mt-desc { font-size: 13.5px; line-height: 1.5; color: #5f6368; flex: 1; }
        .mt-foot { display: flex; align-items: center; gap: 8px; font-size: 12px; color: #80868b; }
        .mt-host { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; }
        .mt-open { display: inline-flex; align-items: center; gap: 4px; color: #0b57d0; font-weight: 500; font-size: 13px; white-space: nowrap; }
        .mt-badge {
            position: absolute; top: 14px; right: 14px; font-size: 11px; font-weight: 500;
            padding: 2px 8px; border-radius: 99px; background: #fef7e0; color: #7a5900;
        }
        `;
        document.head.appendChild(s);
    }

    // ══════════════════════════════════════════════════════════
    //  ONGLET (menu de gauche) + ÉCRAN
    // ══════════════════════════════════════════════════════════
    function ensureNav() {
        if (document.getElementById("tab-tools")) return true;
        const after = document.getElementById("tab-prep") || document.getElementById("tab-stats") || document.getElementById("tab-dashboard");
        if (!after) return false;
        const b = document.createElement("button");
        b.className = "nav-item"; b.id = "tab-tools";
        b.setAttribute("role", "tab"); b.setAttribute("aria-selected", "false");
        b.innerHTML = `<span class="nav-icon"><i class="ti ti-tools" style="font-size:18px" aria-hidden="true"></i></span>
                       <span class="nav-label">Mes outils</span>`;
        b.addEventListener("click", openTools);
        after.insertAdjacentElement("afterend", b);
        return true;
    }

    function ensureScreen() {
        let sc = document.getElementById("tools-screen");
        if (sc) return sc;
        const ds = document.getElementById("dashboard-screen");
        if (!ds) return null;
        sc = document.createElement("div");
        sc.id = "tools-screen";
        sc.setAttribute("role", "region"); sc.setAttribute("aria-label", "Mes outils");
        ds.insertAdjacentElement("afterend", sc);
        return sc;
    }

    function render() {
        const sc = ensureScreen();
        if (!sc) return;
        sc.innerHTML = `
          <div class="mt-head">
            <p>Mes outils du quotidien, à portée de clic. Chacun s'ouvre dans un nouvel onglet.</p>
          </div>
          <div class="mt-grid">
            ${TOOLS.map(t => `
              <a class="mt-card" href="${esc(t.url)}" target="_blank" rel="noopener noreferrer" title="Ouvrir ${esc(t.name)} dans un nouvel onglet">
                ${t.internal ? `<span class="mt-badge" title="Accessible uniquement depuis le réseau Socota">Réseau Socota</span>` : ""}
                <div class="mt-ic" style="background:${esc(t.color)}"><i class="ti ${esc(t.icon)}" aria-hidden="true"></i></div>
                <div>
                  <div class="mt-name">${esc(t.name)}</div>
                </div>
                <div class="mt-desc">${esc(t.desc)}</div>
                <div class="mt-foot">
                  <span class="mt-host">${esc(host(t.url))}</span>
                  <span class="mt-open">Ouvrir <i class="ti ti-external-link" aria-hidden="true"></i></span>
                </div>
              </a>`).join("")}
          </div>`;
    }

    function fitHeight() {
        const sc = document.getElementById("tools-screen");
        if (!sc || !sc.classList.contains("show")) return;
        const top = Math.max(0, sc.getBoundingClientRect().top);
        sc.style.height = Math.max(300, window.innerHeight - top) + "px";
    }

    function openTools() {
        if (window.state) window.state.activeView = "tools";
        document.querySelectorAll(".nav-item").forEach(x => { x.classList.remove("active"); x.setAttribute("aria-selected", "false"); });
        const tab = document.getElementById("tab-tools");
        if (tab) { tab.classList.add("active"); tab.setAttribute("aria-selected", "true"); }

        // Masquer les autres écrans (comme Statistiques / PSD Commitment)
        ["dashboard-screen", "kpi-grid", "table-card-wrap", "db-filter-bar", "sample-alerts-panel"].forEach(id => {
            const el = document.getElementById(id); if (el) el.style.display = "none";
        });
        const st = document.getElementById("stats-screen");
        if (st) { st.classList.remove("show"); st.style.height = ""; }

        const t = document.getElementById("header-sheet-title");
        if (t) t.textContent = "Mes outils";

        const sc = ensureScreen();
        if (sc) { render(); sc.classList.add("show"); sc.scrollTop = 0; fitHeight(); }
    }

    function closeTools() {
        const sc = document.getElementById("tools-screen");
        if (sc) { sc.classList.remove("show"); sc.style.height = ""; }
        document.getElementById("tab-tools")?.classList.remove("active");
    }

    // ══════════════════════════════════════════════════════════
    //  INIT
    // ══════════════════════════════════════════════════════════
    function init() {
        injectCSS();
        let tries = 0;
        const t = setInterval(() => {
            if ((ensureNav() && ensureScreen()) || ++tries > 60) clearInterval(t);
        }, 450);

        // Tout autre onglet du menu ferme « Mes outils »
        document.addEventListener("click", e => {
            const nav = e.target.closest(".nav-item, .hg-new");
            if (nav && nav.id !== "tab-tools" && nav.id !== "hg-settings") closeTools();
        }, true);

        window.addEventListener("resize", fitHeight);
        window.openMyTools = openTools;
    }

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
    else setTimeout(init, 400);

})();
