// ============================================================
//  ORCHESTRA — Finitions Google (Material 3)
//  Fichier : js/orc-polish.js  — à charger EN DERNIER dans index.html
//
//  1. (bandeau « base de … » : voir db-scope.js)
//  2. Barre de recherche façon Gmail dans l'en-tête (ouvre la recherche globale)
//  3. Tableaux aérés + pastilles de statut Google
//  4. États vides et lignes de chargement (squelette)
//  5. Compteur d'alertes à droite de chaque menu
//  6. Boutons et notifications (snackbar) uniformes
//
//  Tout passe par du CSS et de petits ajouts : rien n'est réécrit.
// ============================================================
(function () {
    "use strict";

    const FONT = `"Google Sans","Google Sans Text",Roboto,"Segoe UI",Arial,sans-serif`;

    function css() {
        if (document.getElementById("orc-polish-css")) return;
        const st = document.createElement("style");
        st.id = "orc-polish-css";
        st.textContent = `
        /* ── 2. Recherche façon Gmail ── */
        html body #header-sheet-title { white-space: nowrap !important; }
        #orc-search-pill { flex: 1 1 auto; max-width: 600px; min-width: 220px; margin: 0 20px; height: 46px; border-radius: 24px;
            display: flex; align-items: center; gap: 12px; padding: 0 8px 0 16px; background: #E9EEF6; border: none; cursor: text;
            font: 400 15px ${FONT}; color: #444746; text-align: left; transition: background .15s, box-shadow .15s; }
        #orc-search-pill:hover { background: #E1E7F0; }
        #orc-search-pill:focus-visible { outline: none; background: #fff; box-shadow: 0 1px 1px rgba(0,0,0,.1), 0 1px 3px 1px rgba(0,0,0,.08); }
        #orc-search-pill svg { width: 20px; height: 20px; fill: #444746; flex-shrink: 0; }
        #orc-search-pill .osp-t { flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        #orc-search-pill kbd { font: 500 11.5px ${FONT}; color: #5F6368; background: rgba(255,255,255,.7); border: 1px solid #DADCE0;
            border-radius: 6px; padding: 2px 7px; white-space: nowrap; }
        html body .header #orc-search-pill, html body .header #orc-search-pill * { color: #444746 !important; }
        body.orc-pill-on #gs-btn { display: none !important; }
        @media (max-width: 1180px) { #orc-search-pill { display: none !important; } body.orc-pill-on #gs-btn { display: inline-flex !important; } }

        /* ── 3. Tableaux ── */
        html body .table-card thead th { background: #F8F9FA !important; color: #5F6368 !important; font: 500 12.5px ${FONT} !important;
            height: 44px !important; padding-top: 0 !important; padding-bottom: 0 !important; border-bottom: 1px solid #E0E3E7 !important;
            position: sticky; top: 0; z-index: 3; white-space: nowrap; }
        html body .table-card thead th:hover { color: #1F1F1F !important; background: #F1F3F4 !important; }
        html body .table-card tbody td { height: 52px; padding-top: 8px !important; padding-bottom: 8px !important;
            border-bottom: 1px solid #F1F3F4 !important; font-size: 13.5px; vertical-align: middle; }
        /* Colonnes figées : reprennent la couleur de la ligne (retard, livré…) */
        html body .table-card tbody tr { background-color: #fff; }
        html body .table-card tbody td.ord-sticky, html body .table-card tbody td[class*="sticky"] { background-color: inherit !important; }
        html body .table-card tbody tr:hover td.ord-sticky, html body .table-card tbody tr:hover td[class*="sticky"] { background-color: #F0F4F9 !important; }
        html body .table-card tbody tr:last-child td { border-bottom: none !important; }
        html body body.gt-compact .table-card tbody td { height: 40px; padding-top: 4px !important; padding-bottom: 4px !important; }

        /* Pastilles de statut */
        html body .quick-badge, html body .status-badge-order, html body .delivery-badge, html body .approval-badge {
            display: inline-flex !important; align-items: center !important; gap: 6px !important; height: 24px !important;
            padding: 0 10px !important; border-radius: 12px !important; border: none !important;
            font: 500 12px ${FONT} !important; letter-spacing: .1px !important; text-decoration: none !important;
            box-shadow: none !important; white-space: nowrap !important; background: #F1F3F4 !important; color: #444746 !important; }
        html body .delivery-badge:not(.del-delivered):not(.del-transit):not(.del-notshipped)::before,
        html body .status-badge-order:not(.status-confirmed):not(.status-pending):not(.status-cancelled)::before,
        html body .approval-badge.unknown::before { display: none !important; }
        html body .quick-badge::before { content: ""; width: 6px; height: 6px; border-radius: 50%; background: currentColor; opacity: .9; flex-shrink: 0; }
        html body .status-confirmed, html body .approval-badge.approved, html body .del-delivered { background: #E6F4EA !important; color: #137333 !important; }
        html body .status-pending, html body .approval-badge.pending { background: #FEF7E0 !important; color: #B06000 !important; }
        html body .status-cancelled { background: #F1F3F4 !important; color: #5F6368 !important; }
        html body .approval-badge.rejected { background: #FCE8E6 !important; color: #C5221F !important; }
        html body .del-transit { background: #E8F0FE !important; color: #1967D2 !important; }
        html body .del-notshipped { background: #F1F3F4 !important; color: #5F6368 !important; }
        html body .delivery-badge:not(.del-delivered):not(.del-transit):not(.del-notshipped),
        html body .status-badge-order:not(.status-confirmed):not(.status-pending):not(.status-cancelled),
        html body .approval-badge.unknown, html body .quick-badge:empty { background: transparent !important; color: #9AA0A6 !important; }

        /* ── 4. État vide + squelette ── */
        .orc-empty { position: sticky; left: 0; box-sizing: border-box; display: flex; flex-direction: column; align-items: center; text-align: center; padding: 48px 16px 56px; }
        .orc-empty-ill { margin-bottom: 16px; }
        .orc-empty-t { font: 400 20px/28px ${FONT}; color: #1F1F1F; margin-bottom: 6px; }
        .orc-empty-s { font: 400 14px/20px ${FONT}; color: #5F6368; max-width: 420px; margin-bottom: 20px; }
        @keyframes orc-shimmer { 0% { background-position: 100% 0 } 100% { background-position: -100% 0 } }
        .orc-skel { display: block; height: 12px; border-radius: 6px; background: linear-gradient(90deg,#E9EEF6 25%,#F4F7FB 50%,#E9EEF6 75%);
            background-size: 200% 100%; animation: orc-shimmer 1.4s ease-in-out infinite; }
        html body .table-card tbody tr.orc-skel-row:hover td { background: transparent !important; }

        /* ── 5. Compteurs dans le menu ── */
        html body aside.sidebar .nav-item .nav-label { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
        .nav-count { margin-left: auto; padding-left: 8px; font: 500 12.5px ${FONT}; color: #444746; min-width: 18px; text-align: right; }
        html body aside.sidebar .nav-count.nav-count-late { color: #C5221F !important; }
        html body aside.sidebar .nav-item.active .nav-count { color: #041E49 !important; }
        html body aside.sidebar .nav-item.active .nav-count.nav-count-late { color: #C5221F !important; }
        .nav-item:hover .nav-count:not(:last-child) { visibility: hidden; }
        html body aside.sidebar:not(.collapsed) .nav-item .mb-nav-edit-btn { position: absolute; right: 12px; top: 50%; transform: translateY(-50%); margin: 0; }
        html body aside.sidebar:not(.collapsed) .nav-item .nav-count { margin-right: 4px; }
        html body aside.sidebar.collapsed .nav-count { position: absolute; top: 7px; right: 10px; width: 9px; height: 9px; min-width: 0; padding: 0;
            border-radius: 50%; background: #5F6368; border: 2px solid #F8FAFD; font-size: 0 !important; box-sizing: content-box; }
        html body aside.sidebar.collapsed .nav-count.nav-count-late { background: #B3261E; }

        /* ── 6. Boutons ── */
        html body .btn, html body .orc-btn { font: 500 14px ${FONT} !important; letter-spacing: .1px !important; border-radius: 20px !important;
            min-height: 36px; padding: 0 18px !important; transform: none !important; }
        html body .btn.btn-xs, html body .btn.btn-icon { min-height: 0; padding: 6px !important; border-radius: 50% !important; }
        html body .btn.btn-sm { min-height: 32px; padding: 0 14px !important; font-size: 13px !important; }
        html body .btn-primary, .orc-btn-filled { background: #0B57D0 !important; color: #fff !important; border: none !important; }
        html body .btn-primary:hover, .orc-btn-filled:hover { background: #0A4DB8 !important; box-shadow: 0 1px 2px rgba(60,64,67,.3), 0 1px 3px 1px rgba(60,64,67,.15) !important; }
        html body .btn-ghost { background: transparent !important; color: #0B57D0 !important; border: 1px solid #747775 !important; }
        html body .btn-ghost:hover { background: rgba(11,87,208,.06) !important; }
        html body .btn-danger { background: #B3261E !important; color: #fff !important; border: none !important; }
        html body .btn-danger:hover { background: #9C1F18 !important; box-shadow: 0 1px 2px rgba(60,64,67,.3) !important; }
        .orc-btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; height: 40px; border: none; cursor: pointer; }
        .orc-btn-tonal { background: #D3E3FD !important; color: #041E49 !important; }
        .orc-btn-tonal:hover { box-shadow: 0 1px 2px rgba(60,64,67,.3), 0 1px 3px 1px rgba(60,64,67,.15); }

        /* Formulaires : libellés en minuscules, comme Google */
        html body .form-label { text-transform: none !important; letter-spacing: 0 !important; font: 500 13px ${FONT} !important; color: #444746 !important; }

        /* ── 6. Notifications : snackbar Google en bas à gauche ── */
        html body .toast-container { left: 24px !important; right: auto !important; bottom: 24px !important; align-items: flex-start !important; z-index: 20000 !important; }
        html body .toast { background: #303030 !important; border: none !important; border-radius: 8px !important; min-width: 288px; max-width: 520px;
            padding: 14px 16px !important; gap: 12px !important; box-shadow: 0 3px 5px -1px rgba(0,0,0,.2), 0 6px 10px rgba(0,0,0,.14), 0 1px 18px rgba(0,0,0,.12) !important;
            animation: orc-snack-in .2s cubic-bezier(0,0,.2,1) forwards !important; }
        html body .toast *:not(.orc-snack-x) { color: #E3E3E3 !important; }
        html body .toast .toast-msg { color: #F2F2F2 !important; font: 400 14px/20px ${FONT} !important; flex: 1; }
        html body .toast::before { content: ""; width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; background: #A8C7FA; }
        html body .toast.success::before { background: #81C995; }
        html body .toast.error::before { background: #F28B82; }
        html body .toast.warning::before, html body .toast.warn::before { background: #FDD663; }
        html body .toast .orc-snack-x { background: transparent; border: none; color: #A8C7FA; font: 500 14px ${FONT}; cursor: pointer;
            padding: 6px 8px; margin: -6px -8px -6px 0; border-radius: 4px; flex-shrink: 0; }
        html body .toast .orc-snack-x:hover { background: rgba(168,199,250,.12); }
        @keyframes orc-snack-in { from { opacity: 0; transform: scale(.9); } to { opacity: 1; transform: scale(1); } }
        @keyframes toast-out { from { opacity: 1; } to { opacity: 0; } }
        `;
        document.head.appendChild(st);
    }

    // ── 2. Barre de recherche dans l'en-tête ────────────────────
    const ICON_SEARCH = "M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z";
    function searchPill() {
        const header = document.querySelector("header.header");
        const right = header && header.querySelector(".header-right");
        if (!header || !right) return;
        let pill = document.getElementById("orc-search-pill");
        if (!pill) {
            pill = document.createElement("button");
            pill.type = "button";
            pill.id = "orc-search-pill";
            pill.setAttribute("aria-label", "Rechercher dans tous les menus");
            pill.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON_SEARCH}"/></svg>
                <span class="osp-t">Rechercher un style, un PO, un AWB, un fournisseur…</span><kbd>Ctrl K</kbd>`;
            pill.onclick = e => { e.stopPropagation(); if (typeof window.orcGlobalSearch === "function") window.orcGlobalSearch(); };
            header.insertBefore(pill, right);
        }
        // Sur le Dashboard, la barre de filtres a déjà sa propre recherche
        const dbBar = document.getElementById("db-filter-bar");
        const onDash = !!(dbBar && dbBar.offsetParent !== null);
        const show = !onDash && typeof window.orcGlobalSearch === "function";
        pill.style.display = show ? "" : "none";
        document.body.classList.toggle("orc-pill-on", show);
    }

    // ── 6. Snackbar : bouton « Fermer » ─────────────────────────
    function snackClose(node) {
        if (!node || node.nodeType !== 1 || !node.classList.contains("toast") || node.querySelector(".orc-snack-x")) return;
        const x = document.createElement("button");
        x.type = "button"; x.className = "orc-snack-x"; x.textContent = "Fermer";
        x.onclick = () => node.remove();
        node.appendChild(x);
    }

    // ── Toutes les confirmations (Supprimer, Dupliquer, Créer…) : fenêtre animée Google ──
    function patchConfirm() {
        const orig = window.openConfirm;
        if (typeof orig !== "function" || orig.__orc || typeof window.orcDialog !== "function") return !!(orig && orig.__orc);
        const w = function (o) {
            o = o || {};
            const label = o.actionLabel || "Continuer";
            const txt = `${label} ${o.title || ""} ${o.h3 || ""}`;
            const danger = /danger/.test(o.actionCls || "");
            const icon = /supprim|delete|effac|retir/i.test(txt) ? "trash"
                : /dupliq|copi/i.test(txt) ? "copy"
                : /cr[ée]er|ajout|nouve/i.test(txt) ? "addCircle"
                : danger ? "warning" : "info";
            window.orcDialog({
                icon,
                title: o.h3 || o.title || "Confirmer",
                subtitle: o.h3 && o.title ? o.title : undefined,
                body: o.text || "",
                width: 460,
                actions: [
                    { label: "Annuler", kind: "text", onClick: ctx => ctx.close() },
                    { label, kind: danger ? "danger" : "fill", icon: danger ? "" : "arrow", onClick: async (ctx, b) => {
                        const html = b.innerHTML;
                        b.disabled = true; ctx.root.classList.add("busy");
                        b.innerHTML = `<span class="od-spin"></span>Traitement…`;
                        try { await o.onConfirm(); ctx.close(); }
                        catch (e) {
                            if (typeof window.showToast === "function") window.showToast("Erreur : " + (e && e.message || e), "error");
                            b.disabled = false; ctx.root.classList.remove("busy"); b.innerHTML = html;
                        }
                    } }
                ]
            });
        };
        w.__orc = true;
        w.__orig = orig;
        window.openConfirm = w;
        return true;
    }

    // ── Panneau « Infos » (Détails du style : Samples & POs) : effet Google ──
    function infoCss() {
        if (document.getElementById("orc-info-css")) return;
        const st = document.createElement("style");
        st.id = "orc-info-css";
        st.textContent = `
        @property --oi-a{syntax:"<angle>";inherits:false;initial-value:0deg;}
        @keyframes oiBorder{to{--oi-a:360deg}}
        @keyframes oiPop{0%{transform:scale(0) rotate(-40deg);opacity:0}70%{transform:scale(1.12)}100%{transform:none;opacity:1}}
        @keyframes oiLine{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
        html body #sip-panel{border-left:none!important;border-radius:28px 0 0 28px!important;
            background:radial-gradient(120% 40% at 0% 0%,rgba(66,133,244,.12),transparent 60%),radial-gradient(90% 35% at 100% 0%,rgba(234,67,53,.06),transparent 60%),
                       radial-gradient(90% 40% at 100% 100%,rgba(251,188,5,.08),transparent 60%),radial-gradient(100% 40% at 0% 100%,rgba(52,168,83,.08),transparent 60%),#fff!important;
            position:relative;font-family:"Google Sans",Roboto,Arial,sans-serif;}
        html body #sip-panel::before{content:"";position:absolute;inset:0;border-radius:inherit;padding:2px 0 2px 2px;pointer-events:none;z-index:5;
            background:conic-gradient(from var(--oi-a),#4285F4,#EA4335,#FBBC05,#34A853,#4285F4);
            -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;
            mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0);animation:oiBorder 4s linear infinite;}
        html body #sip-header{background:transparent!important;border-bottom:none!important;padding:20px 22px 12px!important;}
        html body #sip-header-icon{width:48px!important;height:48px!important;border-radius:50%!important;background:#fff!important;border:none!important;
            box-shadow:0 1px 3px rgba(60,64,67,.22)!important;display:flex!important;align-items:center;justify-content:center;flex-shrink:0;}
        html body #sip-header-icon i{display:none!important;}
        html body #sip-header-icon .oi-g{width:26px;height:26px;}
        html body #sip-overlay.open #sip-header-icon{animation:oiPop .55s cubic-bezier(.2,1.6,.4,1) .15s both;}
        html body #sip-title{font-size:20px!important;font-weight:400!important;color:#1f1f1f!important;}
        html body #sip-sub{font-size:13px!important;color:#5f6368!important;}
        html body #sip-overlay.open #sip-header > div:nth-child(2){animation:oiLine .4s cubic-bezier(.2,.9,.3,1) .25s both;}
        html body #sip-overlay.open .sip-tabs{animation:oiLine .4s cubic-bezier(.2,.9,.3,1) .32s both;}
        html body #sip-overlay.open #sip-body{animation:oiLine .45s cubic-bezier(.2,.9,.3,1) .4s both;}
        html body #sip-close{border-radius:50%!important;width:40px!important;height:40px!important;}
        @media (prefers-reduced-motion:reduce){html body #sip-panel::before,html body #sip-overlay.open *{animation:none!important}}
        `;
        document.head.appendChild(st);
    }
    function infoIcon() {
        const ic = document.getElementById("sip-header-icon");
        if (!ic || ic.querySelector(".oi-g")) return;
        ic.insertAdjacentHTML("beforeend", `<svg class="oi-g" viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="oiGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stop-color="#4285F4"/><stop offset=".4" stop-color="#EA4335"/><stop offset=".7" stop-color="#FBBC05"/><stop offset="1" stop-color="#34A853"/></linearGradient></defs>
            <path fill="url(#oiGrad)" d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z"/></svg>`);
    }

    function init() {
        css();
        infoCss();
        setInterval(infoIcon, 1000);                     // le panneau Infos peut être recréé
        const t = setInterval(() => { if (patchConfirm()) clearInterval(t); }, 500);
        searchPill();
        setInterval(searchPill, 800);
        const tc = document.getElementById("toast-container");
        if (tc) new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(snackClose))).observe(tc, { childList: true });
        console.log("[ORCHESTRA] Finitions Google ✓");
    }

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
    else init();
})();
