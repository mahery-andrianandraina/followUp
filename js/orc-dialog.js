// ══════════════════════════════════════════════════════════════
//  ORCHESTRA — Fenêtres « thème Google » communes
//
//  Même style partout (comme les messages de l'assistance et
//  l'envoi du rapport d'alertes) :
//   • ouverture : bulle aux 4 couleurs Google avec l'icône → fenêtre
//   • fond : voile léger des 4 couleurs, contour 4 couleurs animé
//   • titres Google Sans, boutons en pilule, apparition ligne par ligne
//
//  API :
//   orcDialog({ id, icon, title, subtitle, subtitleId, body, width,
//               actions:[{ id, label, kind:"fill"|"tonal"|"text", icon, onClick(ctx) }],
//               onOpen(ctx), onClose(), dismissable })  → ctx { root, box, close() }
//   orcConfirm({ icon, title, html, okText, cancelText, danger }) → Promise<boolean>
//   ORC_ICONS : quelques icônes Material (chemins SVG)
//
//  Les anciennes fenêtres de l'app (.modal-overlay > .modal) reçoivent
//  aussi le même habillage (coins arrondis, voile, contour, boutons).
// ══════════════════════════════════════════════════════════════
(function () {
    "use strict";

    const ICONS = {
        report:   "M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zM9 17H7v-7h2v7zm4 0h-2V7h2v10zm4 0h-2v-4h2v4z",
        calendar: "M19 4h-1V2h-2v2H8V2H6v2H5c-1.11 0-1.99.9-1.99 2L3 20a2 2 0 002 2h14c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 16H5V9h14v11zm-7-9l-4 4h3v3h2v-3h3l-4-4z",
        bolt:     "M11 21h-1l1-7H7.5c-.58 0-.57-.32-.38-.66.19-.34.05-.08.07-.12C8.48 10.94 10.42 7.54 13 3h1l-1 7h3.5c.49 0 .56.33.47.51l-.07.15C12.96 17.55 11 21 11 21z",
        palette:  "M12 3a9 9 0 000 18c.83 0 1.5-.67 1.5-1.5 0-.39-.15-.74-.39-1.01-.23-.26-.38-.61-.38-.99 0-.83.67-1.5 1.5-1.5H16c2.76 0 5-2.24 5-5 0-4.42-4.03-8-9-8zm-5.5 9c-.83 0-1.5-.67-1.5-1.5S5.67 9 6.5 9 8 9.67 8 10.5 7.33 12 6.5 12zm3-4C8.67 8 8 7.33 8 6.5S8.67 5 9.5 5s1.5.67 1.5 1.5S10.33 8 9.5 8zm5 0c-.83 0-1.5-.67-1.5-1.5S13.67 5 14.5 5s1.5.67 1.5 1.5S15.33 8 14.5 8zm3 4c-.83 0-1.5-.67-1.5-1.5S16.67 9 17.5 9s1.5.67 1.5 1.5-.67 1.5-1.5 1.5z",
        scan:     "M9.5 6.5v3h-3v-3h3M11 5H5v6h6V5zm-1.5 9.5v3h-3v-3h3M11 13H5v6h6v-6zm6.5-6.5v3h-3v-3h3M19 5h-6v6h6V5zm-6 8h1.5v1.5H13V13zm1.5 1.5H16V16h-1.5v-1.5zM16 13h1.5v1.5H16V13zm-3 3h1.5v1.5H13V16zm1.5 1.5H16V19h-1.5v-1.5zM16 16h1.5v1.5H16V16zm1.5-1.5H19V16h-1.5v-1.5zm0 3H19V19h-1.5v-1.5z",
        mail:     "M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z",
        pdf:      "M20 2H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-8.5 7.5c0 .83-.67 1.5-1.5 1.5H9v2H7.5V7H10c.83 0 1.5.67 1.5 1.5v1zm5 2c0 .83-.67 1.5-1.5 1.5h-2.5V7H15c.83 0 1.5.67 1.5 1.5v3zm4-3H19v1h1.5V11H19v2h-1.5V7h3v1.5zM9 9.5h1v-1H9v1zM4 6H2v14c0 1.1.9 2 2 2h14v-2H4V6zm10 5.5h1v-3h-1v3z",
        download: "M5 20h14v-2H5v2zM19 9h-4V3H9v6H5l7 7 7-7z",
        send:     "M2.01 21L23 12 2.01 3 2 10l15 2-15 2z",
        info:     "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z",
        check:    "M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z",
        close:    "M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z",
        arrow:    "M12 4l-1.41 1.41L16.17 11H4v2h12.17l-5.58 5.59L12 20l8-8z",
        add:      "M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z",
        warning:  "M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z",
        trash:    "M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z",
        copy:     "M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z",
        linkOff:  "M17 7h-4v2h4c1.65 0 3 1.35 3 3 0 1.43-1 2.63-2.34 2.93l1.46 1.46C20.88 15.61 22 13.95 22 12c0-2.76-2.24-5-5-5zm-1 4h-2.19l2 2H16v-2zM2 4.27l3.11 3.11A4.991 4.991 0 002 12c0 2.76 2.24 5 5 5h4v-2H7c-1.65 0-3-1.35-3-3 0-1.59 1.24-2.89 2.81-2.98l2.07 2.07H8v2h2.73L13 15.36V17h1.64l4.01 4L20 19.73 3.27 3 2 4.27z",
        addCircle:"M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm5 11h-4v4h-2v-4H7v-2h4V7h2v4h4v2z"
    };
    window.ORC_ICONS = ICONS;

    // ── Styles ─────────────────────────────────────────────────
    function css() {
        if (document.getElementById("orc-dialog-css")) return;
        const st = document.createElement("style");
        st.id = "orc-dialog-css";
        const WASH = `radial-gradient(120% 55% at 0% 0%,rgba(66,133,244,.13),transparent 60%),radial-gradient(90% 45% at 100% 0%,rgba(234,67,53,.07),transparent 60%),
            radial-gradient(90% 55% at 100% 100%,rgba(251,188,5,.10),transparent 60%),radial-gradient(100% 55% at 0% 100%,rgba(52,168,83,.09),transparent 60%)`;
        const BORDER = `content:"";position:absolute;inset:0;border-radius:inherit;padding:2px;pointer-events:none;z-index:3;
            background:conic-gradient(from var(--od-a),#4285F4,#EA4335,#FBBC05,#34A853,#4285F4);
            -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;
            mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0);animation:odBorder 4s linear infinite;`;
        st.textContent = `
        @property --od-a{syntax:"<angle>";inherits:false;initial-value:0deg;}
        @keyframes odBorder{to{--od-a:360deg}}
        .od-ov{position:fixed;inset:0;z-index:12600;display:flex;align-items:center;justify-content:center;padding:16px;
            background:rgba(32,33,36,0);transition:background .3s;font-family:'Google Sans',Roboto,Arial,sans-serif;color:#1f1f1f;}
        .od-ov.show{background:rgba(32,33,36,.42);} .od-ov.out{background:rgba(32,33,36,0);}
        .od-box{position:relative;isolation:isolate;width:72px;height:72px;border-radius:36px;overflow:hidden;background:#fff;
            box-shadow:0 12px 40px rgba(66,133,244,.25),0 4px 14px rgba(0,0,0,.18);transform:scale(0);opacity:0;max-height:calc(100vh - 32px);
            transition:width .55s cubic-bezier(.3,1.25,.5,1),height .55s cubic-bezier(.3,1.25,.5,1),border-radius .5s,transform .25s,opacity .25s;}
        .od-box.pop{animation:odPop .45s cubic-bezier(.2,1.6,.4,1) forwards;}
        @keyframes odPop{0%{transform:scale(0) rotate(-30deg);opacity:0}100%{transform:none;opacity:1}}
        .od-box.open{transform:none;opacity:1;}
        .od-ov.out .od-box{transform:scale(.92);opacity:0;transition:transform .2s ease-in,opacity .2s ease-in;}
        .od-bg{position:absolute;left:50%;top:36px;width:160px;height:160px;margin:-80px 0 0 -80px;z-index:-1;border-radius:50%;
            background:conic-gradient(#4285F4,#EA4335,#FBBC05,#34A853,#4285F4);filter:blur(6px);animation:odRot 1.4s linear infinite;transition:opacity .35s;}
        @keyframes odRot{to{transform:rotate(360deg)}}
        .od-box.open .od-bg{opacity:0;animation:none;}
        .od-wash{position:absolute;inset:0;z-index:-1;opacity:0;transition:opacity .5s .15s;background:${WASH},#fff;}
        .od-box.open .od-wash{opacity:1;}
        .od-box::after{${BORDER}opacity:0;transition:opacity .5s .2s;}
        .od-box.open::after{opacity:1;}
        .od-spark{position:absolute;left:18px;top:18px;width:36px;height:36px;transition:opacity .25s,transform .3s;}
        .od-spark svg{width:100%;height:100%;fill:#fff;filter:drop-shadow(0 1px 2px rgba(0,0,0,.2));animation:odBob 1s ease-in-out infinite;}
        @keyframes odBob{50%{transform:translateY(-3px) rotate(-8deg)}}
        .od-box.open .od-spark{opacity:0;transform:scale(.3);}
        .od-in{width:min(var(--od-w,480px),calc(100vw - 32px));max-height:calc(100vh - 32px);overflow:auto;padding:22px 24px 20px;box-sizing:border-box;opacity:0;transition:opacity .2s .15s;}
        .od-box.open .od-in{opacity:1;}
        .od-l{opacity:0;transform:translateY(8px);}
        .od-box.open .od-l{animation:odLine .4s cubic-bezier(.2,.9,.3,1) forwards;}
        @keyframes odLine{to{opacity:1;transform:none}}
        .od-head{display:flex;align-items:center;gap:14px;margin-bottom:16px;}
        .od-ic{width:48px;height:48px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(60,64,67,.22);display:flex;align-items:center;justify-content:center;flex-shrink:0;}
        .od-ic svg{width:26px;height:26px;}
        .od-title{font-size:20px;line-height:28px;font-weight:400;color:#1f1f1f;}
        .od-sub{font-size:13px;color:#5f6368;}
        .od-x{width:40px;height:40px;border-radius:50%;border:none;background:none;color:#444746;cursor:pointer;display:flex;align-items:center;justify-content:center;flex-shrink:0;}
        .od-x:hover{background:rgba(68,71,70,.08);} .od-x svg{width:20px;height:20px;fill:currentColor;}
        .od-body{font-size:14px;line-height:21px;color:#444746;}
        .od-body strong,.od-body b{color:#1f1f1f;font-weight:500;}
        .od-body ul{list-style:none;margin:10px 0;padding:0;display:flex;flex-direction:column;gap:6px;}
        .od-body ul li{position:relative;padding:8px 12px 8px 40px;background:rgba(255,255,255,.8);border:1px solid rgba(66,133,244,.16);border-radius:12px;line-height:19px;}
        .od-body ul li::before{content:"";position:absolute;left:12px;top:9px;width:18px;height:18px;border-radius:50%;background:#e8f0fe url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath fill='%230b57d0' d='M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z'/%3E%3C/svg%3E") center/13px no-repeat;}
        .od-note{display:flex;gap:10px;align-items:flex-start;margin-top:12px;padding:10px 14px;border-radius:12px;background:#e8f0fe;color:#041e49;font-size:13px;line-height:19px;}
        .od-note svg{width:18px;height:18px;fill:#0b57d0;flex-shrink:0;margin-top:1px;}
        .od-lbl{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;font-weight:500;color:#444746;margin:16px 0 8px;}
        .od-lbl:first-child{margin-top:0;}
        .od-link{border:none;background:none;color:#0b57d0;font:500 12px 'Google Sans',Roboto,Arial,sans-serif;cursor:pointer;padding:2px 6px;border-radius:10px;}
        .od-link:hover{background:rgba(11,87,208,.08);}
        .od-field{width:100%;box-sizing:border-box;height:42px;border-radius:8px;border:1px solid #c4c7c5;background:rgba(255,255,255,.9);padding:0 14px;font:400 14px Roboto,Arial,sans-serif;color:#1f1f1f;outline:none;}
        textarea.od-field{height:auto;min-height:84px;padding:10px 14px;line-height:20px;resize:vertical;}
        .od-field:focus{border-color:#0b57d0;box-shadow:0 0 0 1px #0b57d0;}
        .od-field.err{border-color:#d93025;box-shadow:0 0 0 1px #d93025;}
        .od-box-list{max-height:200px;overflow:auto;border:1px solid #e3e3e3;border-radius:12px;background:rgba(255,255,255,.85);}
        .od-check{display:flex;align-items:center;gap:12px;padding:9px 14px;cursor:pointer;font-size:14px;color:#1f1f1f;border-top:1px solid #f1f3f4;}
        .od-check:first-child{border-top:none;} .od-check:hover{background:rgba(11,87,208,.05);}
        .od-check input{width:18px;height:18px;accent-color:#0b57d0;cursor:pointer;margin:0;flex-shrink:0;}
        .od-check small{margin-left:auto;color:#5f6368;font-size:12px;white-space:nowrap;}
        .od-chips{display:flex;flex-wrap:wrap;gap:8px;}
        .od-chip{position:relative;display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border-radius:8px;border:1px solid #c4c7c5;background:rgba(255,255,255,.9);
            font:500 13px 'Google Sans',Roboto,Arial,sans-serif;color:#444746;cursor:pointer;user-select:none;transition:background .15s,border-color .15s;}
        .od-chip input{position:absolute;opacity:0;pointer-events:none;}
        .od-chip .d{width:8px;height:8px;border-radius:50%;background:var(--c,#5f6368);}
        .od-chip:has(input:checked){background:var(--b,#d3e3fd);border-color:transparent;color:var(--f,#041e49);}
        .od-chip:has(input:checked)::before{content:"";width:16px;height:16px;margin-left:-4px;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath fill='%23041e49' d='M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z'/%3E%3C/svg%3E") center/contain no-repeat;}
        .od-row{display:flex;gap:8px;align-items:center;}
        .od-rm{width:32px;height:32px;border-radius:50%;border:none;background:none;color:#5f6368;cursor:pointer;flex-shrink:0;display:flex;align-items:center;justify-content:center;}
        .od-rm:hover{background:rgba(179,38,30,.08);color:#b3261e;} .od-rm svg{width:18px;height:18px;fill:currentColor;}
        .od-acts{display:flex;align-items:center;justify-content:flex-end;gap:8px;margin-top:20px;flex-wrap:wrap;}
        .od-btn{display:inline-flex;align-items:center;gap:8px;height:40px;padding:0 22px;border-radius:20px;border:none;cursor:pointer;
            font:500 14px 'Google Sans',Roboto,Arial,sans-serif;transition:background .15s,box-shadow .15s;white-space:nowrap;}
        .od-btn svg{width:18px;height:18px;fill:currentColor;}
        .od-btn{outline:none;} .od-btn:focus-visible{outline:2px solid #0b57d0;outline-offset:2px;}
        .od-btn.fill{background:#0b57d0;color:#fff;} .od-btn.fill:hover{box-shadow:0 1px 3px rgba(60,64,67,.3),0 4px 8px 3px rgba(60,64,67,.15);}
        .od-btn.tonal{background:#d3e3fd;color:#041e49;} .od-btn.tonal:hover{box-shadow:0 1px 3px rgba(60,64,67,.3);}
        .od-btn.text{background:none;color:#0b57d0;padding:0 14px;} .od-btn.text:hover{background:rgba(11,87,208,.08);}
        .od-btn.danger{background:#b3261e;color:#fff;} .od-btn.danger:hover{box-shadow:0 1px 3px rgba(60,64,67,.3),0 4px 8px 3px rgba(60,64,67,.15);}
        .od-btn:disabled{opacity:.45;cursor:default;box-shadow:none!important;}
        .od-spin{width:16px;height:16px;border-radius:50%;border:2px solid rgba(255,255,255,.4);border-top-color:#fff;animation:odRot .7s linear infinite;}
        .od-btn.tonal .od-spin,.od-btn.text .od-spin{border-color:rgba(11,87,208,.25);border-top-color:#0b57d0;}
        @media (prefers-reduced-motion:reduce){.od-box,.od-box *,.od-box::after{animation:none!important;transition:none!important}.od-l{opacity:1;transform:none}}

        /* ── Anciennes fenêtres de l'app (.modal-overlay > .modal) : même habillage ── */
        .modal-overlay{background:rgba(32,33,36,.42)!important;backdrop-filter:none!important;}
        /* contour 4 couleurs dessiné par le fond (reste en place quand la fenêtre défile) */
        .modal-overlay .modal{border:2px solid transparent!important;border-radius:28px!important;
            background:${WASH} padding-box,linear-gradient(#fff,#fff) padding-box,conic-gradient(from var(--od-a),#4285F4,#EA4335,#FBBC05,#34A853,#4285F4) border-box!important;
            background-attachment:local,local,scroll!important;
            box-shadow:0 12px 40px rgba(66,133,244,.22),0 4px 14px rgba(0,0,0,.18)!important;
            font-family:'Google Sans',Roboto,Arial,sans-serif;color:#1f1f1f;animation:odBorder 4s linear infinite;}
        .modal-overlay.open .modal{animation:odModalIn .45s cubic-bezier(.2,1.25,.4,1),odBorder 4s linear infinite;}
        @keyframes odModalIn{0%{transform:scale(.6);opacity:0;border-radius:60px}60%{opacity:1}100%{transform:none;opacity:1}}
        .modal-overlay .modal-header{background:transparent!important;border-bottom:none!important;padding:22px 24px 10px!important;}
        .modal-overlay .modal-title{font-family:'Google Sans',Roboto,Arial,sans-serif;font-size:20px!important;font-weight:400!important;color:#1f1f1f!important;display:flex;align-items:center;gap:10px;}
        .modal-overlay .modal-subtitle{font-size:13px!important;color:#5f6368!important;}
        .modal-overlay .btn-close{width:40px!important;height:40px!important;border-radius:50%!important;border:none!important;background:none!important;color:#444746!important;}
        .modal-overlay .btn-close:hover{background:rgba(68,71,70,.08)!important;color:#1f1f1f!important;}
        .modal-overlay .btn-close svg{width:18px!important;height:18px!important;}
        .modal-overlay .modal-body{padding:10px 24px 20px!important;}
        .modal-overlay .modal-footer{border-top:none!important;background:transparent!important;padding:8px 24px 20px!important;}
        .modal-overlay .btn{border-radius:20px!important;font-family:'Google Sans',Roboto,Arial,sans-serif!important;font-weight:500!important;}
        .modal-overlay .btn-primary{background:#0b57d0!important;color:#fff!important;border:none!important;}
        .modal-overlay .btn-primary:hover{box-shadow:0 1px 3px rgba(60,64,67,.3),0 4px 8px 3px rgba(60,64,67,.15)!important;}
        .modal-overlay .btn-ghost{background:transparent!important;color:#0b57d0!important;border:none!important;}
        .modal-overlay .btn-ghost:hover{background:rgba(11,87,208,.08)!important;}
        .modal-overlay .form-input,.modal-overlay .form-select,.modal-overlay .form-textarea{border-radius:8px!important;}
        .modal-overlay .form-input:focus,.modal-overlay .form-select:focus,.modal-overlay .form-textarea:focus{border-color:#0b57d0!important;box-shadow:0 0 0 1px #0b57d0!important;}
        /* Artwork Checker (fenêtre à part) */
        #aw-modal-overlay{background:rgba(32,33,36,.42)!important;font-family:'Google Sans',Roboto,Arial,sans-serif;}
        #aw-modal-overlay > div{border:2px solid transparent!important;border-radius:28px!important;
            background:linear-gradient(#fff,#fff) padding-box,conic-gradient(from var(--od-a),#4285F4,#EA4335,#FBBC05,#34A853,#4285F4) border-box!important;
            box-shadow:0 12px 40px rgba(66,133,244,.22),0 4px 14px rgba(0,0,0,.18)!important;animation:odModalIn .45s cubic-bezier(.2,1.25,.4,1),odBorder 4s linear infinite;}
        #aw-modal-overlay > div > div:first-child{border-bottom:none!important;border-radius:26px 26px 0 0;}
        @media (prefers-reduced-motion:reduce){.modal-overlay .modal,.modal-overlay .modal::after{animation:none!important}}
        `;
        document.head.appendChild(st);
    }

    const svg = (d, fill) => `<svg viewBox="0 0 24 24" aria-hidden="true"${fill ? ` style="fill:${fill}"` : ""}><path d="${d}"/></svg>`;

    // ── Fenêtre générique ──────────────────────────────────────
    function orcDialog(o) {
        css();
        o = o || {};
        const icon = ICONS[o.icon] || o.icon || ICONS.info;
        if (o.id) document.getElementById(o.id)?.remove();
        const gid = "odg" + Date.now() + Math.floor(Math.random() * 1e4);
        const ov = document.createElement("div");
        if (o.id) ov.id = o.id;
        ov.className = "od-ov";
        ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true");
        if (o.title) ov.setAttribute("aria-label", String(o.title).replace(/<[^>]+>/g, ""));
        const acts = (o.actions || []).map((a, i) =>
            `<button type="button" class="od-btn ${a.kind || "text"}" ${a.id ? `id="${a.id}"` : ""} data-i="${i}">${a.icon ? svg(ICONS[a.icon] || a.icon) : ""}${a.label}</button>`
        ).join("");
        ov.innerHTML = `
          <div class="od-box" style="--od-w:${o.width || 480}px">
            <div class="od-bg"></div><div class="od-wash"></div>
            <div class="od-spark">${svg(icon)}</div>
            <div class="od-in">
              <div class="od-head od-l" style="animation-delay:.05s">
                <div class="od-ic"><svg viewBox="0 0 24 24"><defs><linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stop-color="#4285F4"/><stop offset=".4" stop-color="#EA4335"/><stop offset=".7" stop-color="#FBBC05"/><stop offset="1" stop-color="#34A853"/></linearGradient></defs>
                  <path d="${icon}" fill="url(#${gid})"/></svg></div>
                <div style="flex:1;min-width:0"><div class="od-title">${o.title || ""}</div>
                  ${o.subtitle != null || o.subtitleId ? `<div class="od-sub" ${o.subtitleId ? `id="${o.subtitleId}"` : ""}>${o.subtitle || ""}</div>` : ""}</div>
                ${o.dismissable === false ? "" : `<button type="button" class="od-x" aria-label="Fermer">${svg(ICONS.close)}</button>`}
              </div>
              <div class="od-body od-l" style="animation-delay:.14s">${o.body || ""}</div>
              ${acts ? `<div class="od-acts od-l" style="animation-delay:.24s">${acts}</div>` : ""}
            </div>
          </div>`;
        document.body.appendChild(ov);

        let closed = false;
        const ctx = { root: ov, box: ov.querySelector(".od-box") };
        const onKey = e => { if (e.key === "Escape" && o.dismissable !== false && !ov.classList.contains("busy")) ctx.close(); };
        ctx.close = () => {
            if (closed) return; closed = true;
            document.removeEventListener("keydown", onKey);
            ov.classList.add("out"); ov.classList.remove("show");
            setTimeout(() => ov.remove(), 230);
            if (typeof o.onClose === "function") o.onClose();
        };
        ov.querySelector(".od-x")?.addEventListener("click", () => ctx.close());
        ov.addEventListener("mousedown", e => { if (e.target === ov && o.dismissable !== false && !ov.classList.contains("busy")) ctx.close(); });
        document.addEventListener("keydown", onKey);
        (o.actions || []).forEach((a, i) => {
            const b = ov.querySelector(`.od-acts [data-i="${i}"]`);
            if (b) b.addEventListener("click", () => (a.onClick ? a.onClick(ctx, b) : ctx.close()));
        });

        // Animation : bulle → fenêtre
        const box = ctx.box, inner = ov.querySelector(".od-in");
        requestAnimationFrame(() => { ov.classList.add("show"); box.classList.add("pop"); });
        setTimeout(() => {
            if (closed) return;
            box.classList.remove("pop"); box.classList.add("open");
            box.style.width = inner.offsetWidth + "px";
            box.style.height = inner.offsetHeight + "px";
            box.style.borderRadius = "28px";
            setTimeout(() => {
                box.style.height = "auto";
                const f = ov.querySelector("[autofocus]") || ov.querySelector(".od-acts .od-btn.fill");
                f && f.focus({ preventScroll: true });
            }, 600);
        }, 700);
        if (typeof o.onOpen === "function") o.onOpen(ctx);
        return ctx;
    }

    // ── Confirmation « Continuer / Annuler » ───────────────────
    function orcConfirm(o) {
        return new Promise(resolve => {
            let done = false;
            const fin = v => { if (!done) { done = true; resolve(v); } };
            orcDialog({
                icon: o.icon, title: o.title, subtitle: o.subtitle, width: o.width || 460,
                body: o.html || "",
                onClose: () => fin(false),
                actions: [
                    { label: o.cancelText || "Annuler", kind: "text", onClick: ctx => ctx.close() },
                    { label: o.okText || "Continuer", kind: o.danger ? "danger" : "fill", icon: o.okIcon || (o.danger ? "" : "arrow"), onClick: ctx => { fin(true); ctx.close(); } }
                ]
            });
        });
    }

    window.orcDialog = orcDialog;
    window.orcConfirm = orcConfirm;
    // Habillage des anciennes fenêtres dès le chargement
    if (document.head) css(); else document.addEventListener("DOMContentLoaded", css);
})();
