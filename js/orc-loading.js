// ══════════════════════════════════════════════════════════════
//  ORCHESTRA — Chargements « style Google » partout
//
//  1. orcLoader : fenêtre de chargement commune (enregistrement,
//     upload, envoi…) — anneau Google 4 couleurs, barre de
//     progression Material, coche animée à la fin.
//        orcLoader.show("Upload du TP…", "Envoi vers Google Drive")
//        orcLoader.update("Analyse…", "Étape 2/3", 60)   // % optionnel
//        orcLoader.done("TP enregistré")  /  orcLoader.fail("Erreur…")
//        orcLoader.hide()
//
//  2. Habillage automatique de TOUS les chargements existants :
//     • fenêtre « Enregistrement… » des formulaires (#aw27-save-overlay)
//     • petits sablier / anneaux / icônes ti-loader-2 dans les boutons
//       (Analyser TP, Import PSD, Scanner, Artwork, PDF, photos, PI…)
//     • barre d'upload du Tech Pack, chargement du tableau, journaux
//     • notifications « … en cours… » → snackbar Google avec anneau
// ══════════════════════════════════════════════════════════════
(function () {
    "use strict";

    const G = ["#4285F4", "#EA4335", "#FBBC05", "#34A853"];
    const RING_SVG = `<svg class="orc-mspin" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="20"/></svg>`;

    function css() {
        if (document.getElementById("orc-loading-css")) return;
        const st = document.createElement("style");
        st.id = "orc-loading-css";
        st.textContent = `
        /* ── Anneau Material (arc qui grandit, couleurs Google) ── */
        @keyframes orcRot{to{transform:rotate(360deg)}}
        @keyframes orcDash{0%{stroke-dasharray:1 200;stroke-dashoffset:0}50%{stroke-dasharray:90 200;stroke-dashoffset:-35}100%{stroke-dasharray:90 200;stroke-dashoffset:-124}}
        @keyframes orcColors{0%,100%{stroke:${G[0]}}25%{stroke:${G[1]}}50%{stroke:${G[2]}}75%{stroke:${G[3]}}}
        @keyframes orcColorsB{0%,100%{border-top-color:${G[0]}}25%{border-top-color:${G[1]}}50%{border-top-color:${G[2]}}75%{border-top-color:${G[3]}}}
        @keyframes orcColorsC{0%,100%{color:${G[0]}}25%{color:${G[1]}}50%{color:${G[2]}}75%{color:${G[3]}}}
        .orc-mspin{width:48px;height:48px;animation:orcRot 1.6s linear infinite;}
        .orc-mspin circle{fill:none;stroke-width:4.5;stroke-linecap:round;animation:orcDash 1.4s ease-in-out infinite,orcColors 5.6s linear infinite;}

        /* Petit anneau (boutons, listes, notifications) */
        .orc-ring{display:inline-block;width:16px;height:16px;border-radius:50%;box-sizing:border-box;vertical-align:-3px;flex-shrink:0;
            border:2.5px solid rgba(127,127,127,.22);border-top-color:${G[0]};animation:orcRot .8s linear infinite,orcColorsB 3.2s linear infinite;}

        /* ── Sabliers / anneaux existants → anneau Google ── */
        .tpa-spin,.psd-spin,.ocn-spin,.aw-spin,.sc-spin{display:inline-block!important;width:16px!important;height:16px!important;font-size:0!important;
            line-height:0!important;color:transparent!important;border-radius:50%;box-sizing:border-box;vertical-align:middle;margin:0 4px 0 0;flex-shrink:0;
            border:2.5px solid rgba(127,127,127,.25)!important;border-top-color:${G[0]}!important;
            animation:orcRot .8s linear infinite,orcColorsB 3.2s linear infinite!important;}
        i.tpa-spin,i.psd-spin,i.ocn-spin,i.aw-spin{font-size:0!important;}
        .btn-primary .tpa-spin,.btn-primary .psd-spin,.btn-primary .ocn-spin,.btn-primary .aw-spin,.od-btn.fill .tpa-spin,.od-btn.fill .psd-spin{border-color:rgba(255,255,255,.35)!important;border-top-color:#fff!important;animation:orcRot .8s linear infinite!important;}
        .log-spinner,.pdf-spinner,.spinner{border-color:rgba(127,127,127,.22)!important;border-top-color:${G[0]}!important;
            animation:orcRot .8s linear infinite,orcColorsB 3.2s linear infinite!important;}
        /* Icônes ti-loader-2 (Tabler) : rotation + couleurs Google */
        .ti-loader-2,.ti-loader,.ti-refresh.spin{display:inline-block!important;animation:orcRot .8s linear infinite,orcColorsC 3.2s linear infinite!important;}

        /* ── Chargement du tableau ── */
        .loading-wrap .loading-icon-wrap{width:48px!important;height:48px!important;background:none!important;box-shadow:none!important;border:none!important;}
        .loading-wrap .loading-icon-wrap > svg:not(.orc-mspin){display:none!important;}
        .loading-wrap .loading-text{font-family:'Google Sans',Roboto,Arial,sans-serif!important;font-weight:400!important;color:#1f1f1f!important;}
        .loading-wrap .loading-sub{color:#5f6368!important;}

        /* ── Barre d'upload du Tech Pack ── */
        #tp-progress-track{height:4px!important;border-radius:2px!important;background:#d3e3fd!important;overflow:hidden;}
        #tp-progress-fill{background:#0b57d0!important;border-radius:2px!important;transition:width .3s!important;}
        #tp-progress-label{font-family:'Google Sans',Roboto,Arial,sans-serif;display:flex;align-items:center;gap:8px;}

        /* ── Snackbar « en cours » ── */
        .toast.orc-progress .toast-msg{display:inline-flex;align-items:center;gap:10px;}

        /* ══ Fenêtre de chargement commune (orcLoader + « Enregistrement… ») ══ */
        @property --ol-a{syntax:"<angle>";inherits:false;initial-value:0deg;}
        @keyframes olBorder{to{--ol-a:360deg}}
        @keyframes olIn{from{opacity:0;transform:scale(.85) translateY(8px)}to{opacity:1;transform:none}}
        @keyframes olIndet{0%{left:-35%;width:35%}50%{width:50%}100%{left:100%;width:35%}}
        .orc-load-ov,#aw27-save-overlay{position:fixed;inset:0;z-index:12800;display:flex;align-items:center;justify-content:center;
            background:rgba(32,33,36,.38)!important;opacity:0;visibility:hidden;transition:opacity .2s,visibility .2s;pointer-events:none;}
        .orc-load-ov.show,#aw27-save-overlay.visible{opacity:1;visibility:visible;pointer-events:all;}
        .orc-load-card,#aw27-save-overlay .aw27-loader-card{position:relative;display:flex;flex-direction:column;align-items:center;gap:10px;
            width:min(340px,calc(100vw - 48px));box-sizing:border-box;padding:28px 28px 24px!important;border-radius:28px!important;
            border:2px solid transparent!important;font-family:'Google Sans',Roboto,Arial,sans-serif;
            background:radial-gradient(120% 60% at 0% 0%,rgba(66,133,244,.13),transparent 60%) padding-box,
                       radial-gradient(90% 60% at 100% 100%,rgba(251,188,5,.11),transparent 60%) padding-box,
                       radial-gradient(90% 50% at 100% 0%,rgba(234,67,53,.07),transparent 60%) padding-box,
                       radial-gradient(100% 60% at 0% 100%,rgba(52,168,83,.09),transparent 60%) padding-box,
                       linear-gradient(#fff,#fff) padding-box,
                       conic-gradient(from var(--ol-a),#4285F4,#EA4335,#FBBC05,#34A853,#4285F4) border-box!important;
            box-shadow:0 12px 40px rgba(66,133,244,.22),0 4px 14px rgba(0,0,0,.16)!important;
            animation:olIn .3s cubic-bezier(.2,1.3,.4,1) both,olBorder 4s linear infinite!important;}
        .orc-load-spin{position:relative;width:56px;height:56px;display:flex;align-items:center;justify-content:center;margin-bottom:4px;}
        .orc-load-spin .orc-mspin{width:56px;height:56px;}
        .orc-load-title,#aw27-save-overlay .aw27-loader-label{font-size:18px!important;line-height:24px;font-weight:400!important;color:#1f1f1f!important;text-align:center;font-family:'Google Sans',Roboto,Arial,sans-serif!important;}
        .orc-load-sub,#aw27-save-overlay .aw27-loader-sub{font-size:13px!important;line-height:18px;color:#5f6368!important;text-align:center;min-height:18px;font-family:Roboto,Arial,sans-serif!important;}
        .orc-load-track,#aw27-save-overlay .aw27-progress-track{position:relative;width:100%!important;height:4px!important;border-radius:2px!important;background:#d3e3fd!important;overflow:hidden;margin-top:6px;}
        .orc-load-bar{position:absolute;left:0;top:0;bottom:0;background:#0b57d0;border-radius:2px;transition:width .35s;}
        .orc-load-bar.indet,#aw27-save-overlay .aw27-progress-bar{position:absolute!important;top:0;bottom:0;height:100%!important;background:#0b57d0!important;border-radius:2px!important;
            animation:olIndet 1.3s cubic-bezier(.45,.05,.55,.95) infinite!important;}
        /* Coche finale */
        .orc-load-check{position:absolute;inset:0;display:none;}
        .orc-load-check svg{width:56px;height:56px;fill:none;stroke-width:3.5;stroke-linecap:round;stroke-linejoin:round;}
        .orc-load-check circle{stroke:#34A853;fill:#e6f4ea;stroke-dasharray:151;stroke-dashoffset:151;animation:olDraw .45s ease-out forwards;}
        .orc-load-check path{stroke:#188038;stroke-dasharray:40;stroke-dashoffset:40;animation:olDraw .3s .35s ease-out forwards;}
        .orc-load-card.ok .orc-load-check,#aw27-save-overlay .success .orc-load-check{display:block;}
        .orc-load-card.ok .orc-mspin,#aw27-save-overlay .success .orc-mspin{display:none;}
        .orc-load-card.ok .orc-load-bar,#aw27-save-overlay .success .aw27-progress-bar{animation:none!important;left:0!important;width:100%!important;background:#1e8e3e!important;}
        .orc-load-card.ok .orc-load-sub,#aw27-save-overlay .success .aw27-loader-sub{color:#146c2e!important;}
        .orc-load-card.ko .orc-mspin{display:none;}
        .orc-load-card.ko .orc-load-x{display:flex;}
        .orc-load-x{position:absolute;inset:0;display:none;align-items:center;justify-content:center;border-radius:50%;background:#fce8e6;}
        .orc-load-x svg{width:28px;height:28px;fill:#d93025;}
        .orc-load-card.ko .orc-load-bar{animation:none!important;left:0!important;width:100%!important;background:#d93025!important;}
        .orc-load-card.ko .orc-load-sub{color:#b3261e!important;}
        @keyframes olDraw{to{stroke-dashoffset:0}}
        /* « Enregistrement… » : on remplace le double anneau par l'anneau Google */
        #aw27-save-overlay .aw27-spinner{position:relative;width:56px!important;height:56px!important;display:flex;align-items:center;justify-content:center;}
        #aw27-save-overlay .aw27-spinner-ring,#aw27-save-overlay .aw27-spinner-dot{display:none!important;}
        #aw27-save-overlay .aw27-loader-card.success .aw27-spinner-dot{display:none!important;}
        @media (prefers-reduced-motion:reduce){.orc-mspin,.orc-mspin circle,.orc-ring{animation-duration:3s!important}}
        `;
        document.head.appendChild(st);
    }

    const CHECK = `<div class="orc-load-check"><svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="23"/><path d="M15 27l7 7 15-16"/></svg></div>`;
    const XMARK = `<div class="orc-load-x"><svg viewBox="0 0 24 24"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg></div>`;

    // ── 1. Fenêtre de chargement commune ──────────────────────
    let _hideT = null;
    const orcLoader = {
        show(title, sub, pct) {
            css(); clearTimeout(_hideT);
            let ov = document.getElementById("orc-load-ov");
            if (!ov) {
                ov = document.createElement("div");
                ov.id = "orc-load-ov"; ov.className = "orc-load-ov";
                ov.setAttribute("role", "status"); ov.setAttribute("aria-live", "polite");
                ov.innerHTML = `<div class="orc-load-card"><div class="orc-load-spin">${RING_SVG}${CHECK}${XMARK}</div>
                    <div class="orc-load-title"></div><div class="orc-load-sub"></div>
                    <div class="orc-load-track"><div class="orc-load-bar indet"></div></div></div>`;
                document.body.appendChild(ov);
            }
            const card = ov.querySelector(".orc-load-card");
            card.classList.remove("ok", "ko");
            // relancer l'animation d'entrée
            card.style.animation = "none"; void card.offsetWidth; card.style.animation = "";
            this.update(title, sub, pct);
            requestAnimationFrame(() => ov.classList.add("show"));
        },
        update(title, sub, pct) {
            const ov = document.getElementById("orc-load-ov"); if (!ov) return;
            if (title != null) ov.querySelector(".orc-load-title").textContent = title;
            if (sub != null) ov.querySelector(".orc-load-sub").textContent = sub;
            const bar = ov.querySelector(".orc-load-bar");
            if (typeof pct === "number") { bar.classList.remove("indet"); bar.style.width = Math.max(2, Math.min(100, pct)) + "%"; }
            else if (pct === null) { bar.classList.add("indet"); bar.style.width = ""; }
        },
        done(title, sub, delay) {
            const ov = document.getElementById("orc-load-ov"); if (!ov) return;
            ov.querySelector(".orc-load-card").classList.add("ok");
            this.update(title || "Terminé", sub ?? "");
            _hideT = setTimeout(() => this.hide(), delay ?? 1100);
        },
        fail(title, sub, delay) {
            const ov = document.getElementById("orc-load-ov"); if (!ov) return;
            ov.querySelector(".orc-load-card").classList.add("ko");
            this.update(title || "Échec", sub ?? "");
            _hideT = setTimeout(() => this.hide(), delay ?? 2600);
        },
        hide() {
            const ov = document.getElementById("orc-load-ov"); if (!ov) return;
            ov.classList.remove("show");
            setTimeout(() => { if (!ov.classList.contains("show")) ov.remove(); }, 250);
        }
    };
    window.orcLoader = orcLoader;

    // ── 2a. « Enregistrement… » : anneau Google + coche ───────
    function patchSaveOverlay() {
        const sp = document.querySelector("#aw27-save-overlay .aw27-spinner");
        if (sp && !sp.querySelector(".orc-mspin")) sp.insertAdjacentHTML("beforeend", RING_SVG + CHECK);
    }

    // ── 2b. Chargement du tableau : anneau Google ─────────────
    function patchTableSpinner() {
        document.querySelectorAll(".loading-wrap .loading-icon-wrap").forEach(w => {
            if (!w.querySelector(".orc-mspin")) w.insertAdjacentHTML("afterbegin", RING_SVG);
        });
    }

    // ── 2c. Notifications « … en cours… » → snackbar avec anneau ─
    function wrapToast() {
        if (typeof window.showToast !== "function" || window.showToast._orc) return false;
        const orig = window.showToast;
        const isProgress = (m, t) => t !== "error" && t !== "success" &&
            /(en cours|upload|envoi|chargement|enregistrement|analyse|récupération|extraction|génération|préparation)[^.!]*(…|\.\.\.)\s*$/i.test(String(m).replace(/<[^>]+>/g, ""));
        const wrapped = function (msg, type, duration) {
            const prog = isProgress(msg, type);
            // un message de fin remplace le message « en cours »
            if (!prog) document.querySelectorAll(".toast.orc-progress").forEach(t => { t.style.animation = "toast-out .25s ease forwards"; setTimeout(() => t.remove(), 250); });
            const r = orig.call(this, prog ? `<span class="orc-ring"></span>${msg}` : msg, type, duration);
            if (prog) { const all = document.querySelectorAll(".toast"); const last = all[all.length - 1]; if (last) last.classList.add("orc-progress"); }
            return r;
        };
        wrapped._orc = true;
        window.showToast = wrapped;
        try { showToast = wrapped; } catch (_) {}
        return true;
    }

    // ── Démarrage ──────────────────────────────────────────────
    function start() {
        css();
        patchSaveOverlay(); patchTableSpinner();
        if (!wrapToast()) { let n = 0; const t = setInterval(() => { if (wrapToast() || ++n > 40) clearInterval(t); }, 250); }
        // Les chargements sont créés à la volée : on habille au fil de l'eau
        new MutationObserver(() => { patchSaveOverlay(); patchTableSpinner(); })
            .observe(document.body, { childList: true, subtree: true });
    }
    if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
})();
