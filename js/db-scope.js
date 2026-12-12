// ══════════════════════════════════════════════════════════════
//  ORCHESTRA — Une base par utilisateur (côté app)
//
//  • Chaque appel à Apps Script part avec la preuve de connexion
//    Firebase (idToken). Le script vérifie qui appelle et ouvre
//    uniquement le Google Sheet de cette personne (Bases.gs).
//  • L'admin peut basculer sur la base d'un utilisateur : bouton
//    « base » dans l'en-tête. Un bandeau rappelle quelle base est
//    ouverte, avec « Revenir à ma base ».
// ══════════════════════════════════════════════════════════════
(function () {
    "use strict";

    const ADMIN = "mcformation1@gmail.com";
    const KEY = "orc_as_user";
    const GAS_RE = /script\.google(usercontent)?\.com\/macros\//;
    const esc = v => String(v ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

    const me = () => {
        let e = (window.currentUser && window.currentUser.email) || "";
        if (!e) { try { e = (firebase.auth().currentUser || {}).email || ""; } catch (_) {} }
        return String(e).toLowerCase();
    };
    const isAdmin = () => me() === ADMIN;
    const asUser = () => { if (!isAdmin()) return ""; try { return localStorage.getItem(KEY) || ""; } catch (_) { return ""; } };
    // Base ouverte (e-mail de son propriétaire) — utilisée aussi par l'historique PSD
    window.orcDbOwner = () => asUser() || me();

    async function idToken() {
        try { const u = firebase.auth().currentUser; return u ? await u.getIdToken() : ""; } catch (_) { return ""; }
    }

    // ── Jeton ajouté à chaque appel Apps Script ─────────────────
    const _fetch = window.fetch.bind(window);
    window.fetch = async function (input, init) {
        const url = typeof input === "string" ? input : (input && input.url) || "";
        if (!GAS_RE.test(url)) return _fetch(input, init);
        const t = await idToken();
        if (!t) return _fetch(input, init);
        const as = asUser();
        const method = ((init && init.method) || "GET").toUpperCase();
        if (method === "POST" && init && typeof init.body === "string") {
            try {
                const b = JSON.parse(init.body);
                if (b && typeof b === "object" && !Array.isArray(b)) {
                    b.idToken = t;
                    if (as) b.asUser = as;
                    init = Object.assign({}, init, { body: JSON.stringify(b) });
                }
            } catch (_) { /* corps non JSON : envoyé tel quel */ }
            return _fetch(input, init);
        }
        if (method === "GET" && typeof input === "string") {
            const sep = input.includes("?") ? "&" : "?";
            return _fetch(input + sep + "idToken=" + encodeURIComponent(t) + (as ? "&asUser=" + encodeURIComponent(as) : ""), init);
        }
        return _fetch(input, init);
    };

    async function gas(action, extra) {
        const url = window.GOOGLE_APPS_SCRIPT_URL;
        const r = await fetch(url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, redirect: "follow",
            body: JSON.stringify(Object.assign({ action }, extra || {})) });
        const j = await r.json();
        if (j.status !== "ok") throw new Error(j.message || "Erreur Apps Script");
        return j;
    }

    function css() {
        if (document.getElementById("db-scope-css")) return;
        const st = document.createElement("style");
        st.id = "db-scope-css";
        st.textContent = `
        #db-banner{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:12500;display:flex;align-items:center;gap:12px;
            padding:8px 8px 8px 10px;border-radius:28px;background:#E8F0FE;color:#174EA6;border:1px solid #D2E3FC;font:400 13px Roboto,Arial,sans-serif;
            box-shadow:0 1px 3px rgba(60,64,67,.15),0 4px 12px rgba(60,64,67,.12);max-width:calc(100vw - 32px);}
        #db-banner .dbb-av{width:32px;height:32px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#fff;font:500 14px 'Google Sans',Roboto,sans-serif;flex-shrink:0;}
        #db-banner .dbb-tx{display:flex;flex-direction:column;min-width:0;line-height:1.3;}
        #db-banner .dbb-t1{font:500 14px 'Google Sans',Roboto,Arial,sans-serif;color:#0B57D0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:46vw;}
        #db-banner .dbb-t2{font-size:12px;color:#3C4043;white-space:nowrap;}
        #db-banner button{border:none;background:transparent;color:#0B57D0;font:500 14px 'Google Sans',Roboto,Arial,sans-serif;padding:8px 14px;border-radius:20px;cursor:pointer;white-space:nowrap;}
        #db-banner button:hover{background:rgba(11,87,208,.08);}
        #db-banner button.dbb-main{background:#0B57D0;color:#fff;}
        #db-banner button.dbb-main:hover{background:#0A4DB8;box-shadow:0 1px 3px rgba(60,64,67,.3);}
        [data-theme="dark"] #db-banner{background:#1F3760;border-color:#2C4A7C;color:#D3E3FD;}
        [data-theme="dark"] #db-banner .dbb-t1{color:#A8C7FA;} [data-theme="dark"] #db-banner .dbb-t2{color:#C4C7C5;}
        [data-theme="dark"] #db-banner button{color:#A8C7FA;} [data-theme="dark"] #db-banner button.dbb-main{background:#A8C7FA;color:#062E6F;}
        @media (max-width:600px){#db-banner .dbb-t2{display:none;} #db-banner button[data-a="pick"]{display:none;}}
        .db-list{display:flex;flex-direction:column;border:1px solid #e3e3e3;border-radius:16px;overflow:hidden;}
        .db-row{display:flex;align-items:center;gap:12px;padding:10px 14px;border-top:1px solid #f1f3f4;cursor:pointer;}
        .db-row:first-child{border-top:none;} .db-row:hover{background:#f8fafd;} .db-row.on{background:#e8f0fe;}
        .db-av{width:36px;height:36px;border-radius:50%;display:flex;align-items:center;justify-content:center;font:500 15px 'Google Sans',Roboto,sans-serif;color:#fff;flex-shrink:0;}
        .db-tx{flex:1;min-width:0;} .db-t1{font-size:14px;color:#1f1f1f;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
        .db-t2{font-size:12px;color:#5f6368;margin-top:1px;}
        .db-tag{font:500 11.5px Roboto,Arial,sans-serif;padding:3px 10px;border-radius:10px;background:#e6f4ea;color:#137333;white-space:nowrap;}
        .db-sheet{width:34px;height:34px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#444746;}
        .db-sheet:hover{background:rgba(68,71,70,.1);} .db-sheet svg{width:18px;height:18px;fill:currentColor;}
        .db-empty{padding:24px;text-align:center;color:#5f6368;font-size:13px;}`;
        document.head.appendChild(st);
    }
    const ICON_DB = "M12 3C7.58 3 4 4.79 4 7v10c0 2.21 3.59 4 8 4s8-1.79 8-4V7c0-2.21-3.58-4-8-4zm6 14c0 .5-2.13 2-6 2s-6-1.5-6-2v-2.23c1.61.78 3.72 1.23 6 1.23s4.39-.45 6-1.23V17zm0-4.55c-1.3.95-3.58 1.55-6 1.55s-4.7-.6-6-1.55V9.64c1.47.83 3.61 1.36 6 1.36s4.53-.53 6-1.36v2.81zM12 9C8.13 9 6 7.5 6 7s2.13-2 6-2 6 1.5 6 2-2.13 2-6 2z";
    const ICON_SHEET = "M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 2v3H5V5h14zm-9 14H5v-9h5v9zm2 0v-9h7v9h-7z";
    const COLORS = ["#1a73e8", "#d93025", "#188038", "#e37400", "#9334e6", "#007b83", "#c5221f", "#5f6368"];
    const colorOf = s => COLORS[[...String(s)].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];

    function switchTo(owner) {
        try {
            if (!owner || owner === ADMIN) localStorage.removeItem(KEY); else localStorage.setItem(KEY, owner);
        } catch (_) {}
        location.reload();
    }
    window.orcDbSwitch = switchTo;

    // ── Bandeau « base de X » (admin qui a basculé) ─────────────
    function banner() {
        const as = asUser();
        let b = document.getElementById("db-banner");
        if (!as) { if (b) b.remove(); return; }
        css();
        if (!b) {
            b = document.createElement("div");
            b.id = "db-banner";
            b.setAttribute("role", "status");
            document.body.appendChild(b);
        }
        const ini = (String(as).trim()[0] || "?").toUpperCase();
        b.innerHTML = `<span class="dbb-av" style="background:${colorOf(as)}">${esc(ini)}</span>
            <span class="dbb-tx"><span class="dbb-t1">Vous consultez la base de ${esc(as)}</span><span class="dbb-t2">Vos modifications sont enregistrées dans sa base</span></span>
            <button type="button" data-a="pick">Changer</button><button type="button" class="dbb-main" data-a="back">Revenir à ma base</button>`;
        b.querySelector('[data-a="back"]').onclick = () => switchTo("");
        b.querySelector('[data-a="pick"]').onclick = openPicker;
    }

    // ── Choix de la base (admin) ────────────────────────────────
    function openPicker() {
        if (typeof window.orcDialog !== "function") return;
        css();
        const cur = asUser() || ADMIN;
        window.orcDialog({
            id: "db-pick", icon: ICON_DB,
            title: "Bases de l'équipe", subtitle: "Chargement…", subtitleId: "db-pick-sub", width: 560,
            body: `<div class="db-list" id="db-pick-list"><div class="db-empty"><span class="orc-ring"></span> Chargement des bases…</div></div>`,
            actions: [{ id: "db-close", label: "Fermer", kind: "text", onClick: ctx => ctx.close() }],
            onOpen: async ctx => {
                const list = ctx.root.querySelector("#db-pick-list"), sub = ctx.root.querySelector("#db-pick-sub");
                try {
                    const j = await gas("DB_LIST");
                    const bases = j.bases || [];
                    if (sub) sub.textContent = `${bases.length} base(s). Cliquez une base pour l'ouvrir dans l'app.`;
                    list.innerHTML = bases.map(b => {
                        const owner = b.master ? ADMIN : b.owner;
                        return `<div class="db-row${owner === cur ? " on" : ""}" data-owner="${esc(owner)}">
                            <div class="db-av" style="background:${colorOf(owner)}">${esc(owner.charAt(0).toUpperCase())}</div>
                            <div class="db-tx"><div class="db-t1">${b.master ? "Ma base" : esc(owner)}</div>
                                <div class="db-t2">${b.master ? "Base d'origine" : b.createdAt ? "Créée le " + esc(new Date(b.createdAt).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" })) : ""}</div></div>
                            ${owner === cur ? `<span class="db-tag">Ouverte</span>` : ""}
                            <a class="db-sheet" href="${esc(b.url)}" target="_blank" rel="noopener" title="Ouvrir le Google Sheet"><svg viewBox="0 0 24 24"><path d="${ICON_SHEET}"/></svg></a>
                        </div>`;
                    }).join("") || `<div class="db-empty">Aucune base pour l'instant.</div>`;
                    list.querySelectorAll(".db-row").forEach(r => r.addEventListener("click", e => {
                        if (e.target.closest(".db-sheet")) return;
                        if (r.dataset.owner !== cur) switchTo(r.dataset.owner); else ctx.close();
                    }));
                } catch (e) {
                    if (sub) sub.textContent = "Lecture impossible";
                    list.innerHTML = `<div class="db-empty">${esc(e.message)}</div>`;
                }
            }
        });
    }
    window.orcDbPicker = openPicker;

    // ── Bouton dans l'en-tête (admin seulement) ─────────────────
    function headerButton() {
        if (!isAdmin()) return !!me();          // pas admin : rien à ajouter
        if (document.getElementById("db-btn")) return true;
        const hr = document.querySelector(".header-right");
        const anchor = document.getElementById("gs-btn") || document.getElementById("sp-btn") || document.getElementById("mt-btn");
        if (!hr || !anchor) return false;
        const b = document.createElement("button");
        b.id = "db-btn"; b.className = "hg-ib";
        b.dataset.tip = "Bases de l'équipe"; b.setAttribute("aria-label", "Changer de base");
        b.innerHTML = `<i class="ti ti-database" aria-hidden="true"></i>`;
        b.onclick = e => { e.stopPropagation(); openPicker(); };
        hr.insertBefore(b, anchor);
        return true;
    }

    let n = 0;
    const t = setInterval(() => {
        const ok = headerButton();
        if (me()) banner();
        if ((ok && me()) || ++n > 120) clearInterval(t);
    }, 500);
})();
