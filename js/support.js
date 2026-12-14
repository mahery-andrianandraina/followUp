// ══════════════════════════════════════════════════════════════
//  ORCHESTRA — Assistance (tickets) côté utilisateur
//
//  • « Contacter l'assistance » : l'utilisateur ouvre un ticket
//    (catégorie, sujet, message + contexte joint automatiquement).
//  • « Mes demandes » : la liste de ses tickets et la conversation.
//  • Quand l'admin répond : une fenêtre s'ouvre toute seule (après le
//    chargement de l'app) avec la conversation et une zone pour répondre.
//
//  Firestore :
//    tickets/{id}       = { ref, email, name, photo, category, subject, status,
//                           createdAt, updatedAt, lastFrom, lastText,
//                           unreadAdmin, unreadUser, context, createdBy }
//    tickets/{id}/msgs  = { from: "user"|"admin", text, at, name }
//  Règles : voir le commentaire en bas de admin.html.
// ══════════════════════════════════════════════════════════════
(function () {
    "use strict";

    const CATS = {
        bug:      { label: "Problème",    ic: "ti-bug" },
        question: { label: "Question",    ic: "ti-help-circle" },
        access:   { label: "Accès / droits", ic: "ti-lock-open" },
        idea:     { label: "Suggestion",  ic: "ti-bulb" },
        row:      { label: "Question sur une ligne", ic: "ti-table" },
        admin:    { label: "Conversation", ic: "ti-message-circle" }
    };
    const STATUS = {
        open:     { label: "En attente de réponse", cls: "amber" },
        answered: { label: "Répondu",               cls: "blue" },
        closed:   { label: "Résolu",                cls: "green" }
    };
    const HEADSET = "M12 1c-4.97 0-9 4.03-9 9v7c0 1.66 1.34 3 3 3h3v-8H5v-2c0-3.87 3.13-7 7-7s7 3.13 7 7v2h-4v8h4v1h-7v2h6c1.66 0 3-1.34 3-3V10c0-4.97-4.03-9-9-9z";
    const SPARK = "M12 0C12 6.6 17.4 12 24 12C17.4 12 12 17.4 12 24C12 17.4 6.6 12 0 12C6.6 12 12 6.6 12 0Z";

    let db = null, me = null, tickets = [], started = false;
    const autoShown = {};                // tickets déjà ouverts automatiquement pour cette réponse
    let openThreadId = null, threadUnsub = null;

    const esc = t => String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const ms = t => !t ? 0 : t.toMillis ? t.toMillis() : +t || 0;
    const when = t => {
        const d = new Date(ms(t)), now = new Date();
        const sameDay = d.toDateString() === now.toDateString();
        return sameDay ? d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })
                       : d.toLocaleDateString("fr-FR", { day: "2-digit", month: "short" }) + " " + d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    };
    const toast = (m, t) => typeof window.showToast === "function" ? window.showToast(m, t || "success", 3500) : console.log(m);

    // ── Styles (thème Google, même famille que les messages de l'assistance) ──
    function css() {
        if (document.getElementById("orc-sup-css")) return;
        const st = document.createElement("style");
        st.id = "orc-sup-css";
        st.textContent = `
        @property --sp-a{syntax:"<angle>";inherits:false;initial-value:0deg;}
        .sp-ov{position:fixed;inset:0;z-index:100003;display:flex;align-items:center;justify-content:center;padding:16px;
            background:rgba(32,33,36,0);transition:background .3s;font-family:'Google Sans',Roboto,Arial,sans-serif;}
        .sp-ov.show{background:rgba(32,33,36,.42);}
        .sp-box{position:relative;isolation:isolate;width:min(560px,100%);max-height:min(720px,calc(100vh - 32px));display:flex;flex-direction:column;
            border-radius:28px;overflow:hidden;background:#fff;box-shadow:0 12px 40px rgba(66,133,244,.22),0 4px 14px rgba(0,0,0,.18);
            transform:scale(.92) translateY(10px);opacity:0;transition:transform .35s cubic-bezier(.2,.9,.3,1.2),opacity .25s;}
        .sp-ov.show .sp-box{transform:none;opacity:1;}
        .sp-ov.out .sp-box{transform:scale(.94);opacity:0;transition:transform .2s ease-in,opacity .2s ease-in;}
        .sp-box::after{content:"";position:absolute;inset:0;border-radius:inherit;padding:2px;pointer-events:none;z-index:3;
            background:conic-gradient(from var(--sp-a),#4285F4,#EA4335,#FBBC05,#34A853,#4285F4);
            -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;
            mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0);animation:spBorder 4s linear infinite;}
        @keyframes spBorder{to{--sp-a:360deg}}
        .sp-wash{position:absolute;inset:0;z-index:-1;background:
            radial-gradient(120% 60% at 0% 0%,rgba(66,133,244,.13),transparent 60%),radial-gradient(90% 50% at 100% 0%,rgba(234,67,53,.08),transparent 60%),
            radial-gradient(90% 60% at 100% 100%,rgba(251,188,5,.10),transparent 60%),radial-gradient(100% 60% at 0% 100%,rgba(52,168,83,.09),transparent 60%),#fff;}
        .sp-head{display:flex;align-items:center;gap:12px;padding:20px 20px 12px 24px;}
        .sp-hic{width:44px;height:44px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(60,64,67,.2);display:flex;align-items:center;justify-content:center;color:#0b57d0;font-size:22px;flex-shrink:0;}
        .sp-ht{flex:1;min-width:0;}
        .sp-ht b{display:block;font-size:18px;font-weight:400;color:#1f1f1f;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
        .sp-ht span{font-size:12px;color:#5f6368;display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;}
        .sp-x{width:40px;height:40px;border-radius:50%;border:none;background:none;cursor:pointer;color:#444746;font-size:20px;display:flex;align-items:center;justify-content:center;}
        .sp-x:hover{background:rgba(68,71,70,.08);}
        .sp-body{padding:4px 24px 8px;overflow:auto;flex:1;min-height:0;}
        .sp-foot{padding:12px 20px 18px;}
        .sp-tag{display:inline-flex;align-items:center;height:20px;padding:0 8px;border-radius:6px;font-size:11px;font-weight:500;}
        .sp-tag.amber{background:#fef7e0;color:#8a4b00}.sp-tag.blue{background:#e8f0fe;color:#0b57d0}.sp-tag.green{background:#e6f4ea;color:#146c2e}.sp-tag.grey{background:#f0f4f9;color:#444746}
        .sp-lbl{font-size:12px;font-weight:500;color:#444746;margin:14px 0 8px;}
        .sp-chips{display:flex;flex-wrap:wrap;gap:8px;}
        .sp-chip{display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 14px;border-radius:8px;border:1px solid #c4c7c5;background:#fff;color:#444746;
            font:500 13px 'Google Sans',Roboto,Arial,sans-serif;cursor:pointer;transition:background .15s;}
        .sp-chip:hover{background:#f0f4f9;} .sp-chip i{font-size:17px;}
        .sp-chip.on{background:#d3e3fd;border-color:transparent;color:#041e49;}
        .sp-in,.sp-ta{width:100%;border:1px solid #c4c7c5;border-radius:8px;background:rgba(255,255,255,.9);font:400 14px Roboto,Arial,sans-serif;color:#1f1f1f;outline:none;box-sizing:border-box;}
        .sp-in{height:42px;padding:0 12px;} .sp-ta{min-height:110px;padding:10px 12px;resize:vertical;line-height:20px;}
        .sp-in:focus,.sp-ta:focus{border-color:#0b57d0;box-shadow:0 0 0 1px #0b57d0;}
        .sp-in.err,.sp-ta.err{border-color:#d93025;box-shadow:0 0 0 1px #d93025;}
        .sp-rowc{display:flex;align-items:center;gap:12px;margin:0 20px 4px;padding:10px 10px 10px 14px;border-radius:14px;background:#e8f0fe;}
        .sp-rowc > i{font-size:20px;color:#0b57d0;}
        .sp-rowt{flex:1;min-width:0;display:flex;flex-direction:column;}
        .sp-rowt b{font:500 14px 'Google Sans',Roboto,Arial,sans-serif;color:#041e49;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
        .sp-rowt span{font-size:12px;color:#444746;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
        .sp-rowb{border:none;background:#0b57d0;color:#fff;font:500 13px 'Google Sans',Roboto,Arial,sans-serif;height:34px;padding:0 14px;border-radius:17px;cursor:pointer;white-space:nowrap;}
        .sp-rowb:hover{background:#0842a0;}
        tr.sp-hit > td{animation:spHit 2.6s ease-out;}
        @property --spp-a{syntax:"<angle>";inherits:false;initial-value:0deg;}
        @keyframes sppSpin{to{--spp-a:360deg}}
        #sp-pill{position:fixed;left:50%;bottom:22px;transform:translate(-50%,20px);opacity:0;transition:opacity .2s,transform .25s cubic-bezier(.2,1.2,.4,1);z-index:12600;
            display:flex;align-items:center;gap:12px;padding:6px 6px 6px 8px;border-radius:28px;border:2px solid transparent;max-width:calc(100vw - 32px);
            background:linear-gradient(#fff,#fff) padding-box,conic-gradient(from var(--spp-a),#4285F4,#EA4335,#FBBC05,#34A853,#4285F4) border-box;
            box-shadow:0 6px 20px rgba(66,133,244,.22),0 2px 6px rgba(60,64,67,.18);font:400 14px Roboto,Arial,sans-serif;color:#1f1f1f;animation:sppSpin 4s linear infinite;}
        #sp-pill.on{opacity:1;transform:translate(-50%,0);}
        #sp-pill .spp-ic{width:36px;height:36px;border-radius:50%;background:#e8f0fe;display:flex;align-items:center;justify-content:center;flex-shrink:0;}
        #sp-pill .spp-ic svg{width:20px;height:20px;}
        #sp-pill span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#444746;}
        #sp-pill b{font-weight:500;color:#1f1f1f;}
        #sp-pill button{border:none;background:transparent;font:500 14px 'Google Sans',Roboto,Arial,sans-serif;height:36px;padding:0 16px;border-radius:18px;cursor:pointer;white-space:nowrap;}
        #sp-pill button[data-a="reply"]{background:#0b57d0;color:#fff;}
        #sp-pill button[data-a="reply"]:hover{background:#0842a0;box-shadow:0 1px 3px rgba(60,64,67,.3);}
        #sp-pill button[data-a="x"]{width:36px;padding:0;display:flex;align-items:center;justify-content:center;color:#444746;}
        #sp-pill button[data-a="x"]:hover{background:rgba(68,71,70,.08);}
        #sp-pill button[data-a="x"] svg{width:18px;height:18px;fill:currentColor;}
        @keyframes spHit{0%,35%{background:#fde293}100%{background:transparent}}
                .sp-ctx{margin-top:12px;font-size:12px;color:#5f6368;display:flex;align-items:center;gap:6px;flex-wrap:wrap;}
        .sp-acts{display:flex;justify-content:flex-end;gap:8px;margin-top:16px;}
        .sp-btn{display:inline-flex;align-items:center;gap:8px;height:40px;padding:0 22px;border-radius:20px;border:none;cursor:pointer;
            font:500 14px 'Google Sans',Roboto,Arial,sans-serif;transition:background .15s,box-shadow .15s;}
        .sp-btn i{font-size:18px;}
        .sp-btn.fill{background:#0b57d0;color:#fff;} .sp-btn.fill:hover{box-shadow:0 1px 3px rgba(60,64,67,.3),0 4px 8px 3px rgba(60,64,67,.15);}
        .sp-btn.text{background:none;color:#0b57d0;padding:0 14px;} .sp-btn.text:hover{background:rgba(11,87,208,.08);}
        .sp-btn:disabled{opacity:.45;cursor:progress;}
        /* Liste des tickets */
        .sp-list{display:flex;flex-direction:column;}
        .sp-item{display:flex;gap:12px;align-items:center;padding:12px 10px;border-radius:14px;cursor:pointer;border:none;background:none;text-align:left;width:100%;font-family:inherit;}
        .sp-item:hover{background:rgba(11,87,208,.06);}
        .sp-item .ic{width:38px;height:38px;border-radius:50%;background:#e8f0fe;color:#0b57d0;display:flex;align-items:center;justify-content:center;font-size:19px;flex-shrink:0;}
        .sp-item .tx{flex:1;min-width:0;} .sp-item .t1{font-size:14px;color:#1f1f1f;display:flex;gap:8px;align-items:center;}
        .sp-item .t1 b{font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
        .sp-item .t2{font-size:12.5px;color:#5f6368;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:2px;}
        .sp-item .dot{width:9px;height:9px;border-radius:50%;background:#1a73e8;flex-shrink:0;}
        .sp-empty{text-align:center;color:#5f6368;padding:30px 10px;font-size:14px;}
        .sp-empty i{font-size:40px;color:#9aa0a6;display:block;margin-bottom:8px;}
        /* Conversation */
        .sp-thread{display:flex;flex-direction:column;gap:10px;padding:6px 0 4px;}
        .sp-msg{display:flex;gap:8px;align-items:flex-end;max-width:88%;animation:spIn .3s cubic-bezier(.2,.9,.3,1);}
        @keyframes spIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
        .sp-msg.me{align-self:flex-end;flex-direction:row-reverse;}
        .sp-av{width:28px;height:28px;border-radius:50%;flex-shrink:0;display:flex;align-items:center;justify-content:center;background:#fff;box-shadow:0 1px 2px rgba(60,64,67,.25);}
        .sp-av svg{width:16px;height:16px;}
        .sp-bub{padding:10px 14px;border-radius:18px 18px 18px 4px;background:#fff;border:1px solid rgba(66,133,244,.18);font-size:14px;line-height:20px;color:#1f1f1f;white-space:pre-wrap;word-break:break-word;}
        .sp-msg.me .sp-bub{background:#0b57d0;color:#fff;border-color:#0b57d0;border-radius:18px 18px 4px 18px;}
        .sp-time{font-size:11px;color:#80868b;margin:2px 6px 0;}
        .sp-msg.me + .sp-time{text-align:right;}
        .sp-sys{align-self:center;font-size:12px;color:#5f6368;background:#f0f4f9;border-radius:12px;padding:4px 12px;}
        .sp-reply{display:flex;gap:8px;align-items:flex-end;background:#fff;border:1px solid #c4c7c5;border-radius:24px;padding:6px 6px 6px 16px;}
        .sp-reply:focus-within{border-color:#0b57d0;box-shadow:0 0 0 1px #0b57d0;}
        .sp-reply textarea{flex:1;border:none;outline:none;resize:none;font:400 14px Roboto,Arial,sans-serif;line-height:20px;max-height:120px;padding:8px 0;background:none;}
        .sp-send{width:40px;height:40px;border-radius:50%;border:none;background:#0b57d0;color:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center;font-size:19px;flex-shrink:0;}
        .sp-send:disabled{background:#c4c7c5;cursor:default;}
        .sp-hint{font-size:11px;color:#80868b;margin:6px 0 0 16px;}
        /* Ouverture : bulle aux 4 couleurs Google avec l'icône → fenêtre (même effet que les autres fenêtres) */
        .sp-box.sp-anim{width:72px;height:72px;border-radius:36px;max-height:none;transform:scale(0);opacity:0;
            transition:width .55s cubic-bezier(.3,1.25,.5,1),height .55s cubic-bezier(.3,1.25,.5,1),border-radius .5s,transform .25s,opacity .25s;}
        .sp-ov.show .sp-box.sp-anim{transform:scale(0);opacity:0;}
        .sp-ov.show .sp-box.sp-anim.pop{animation:spPop .45s cubic-bezier(.2,1.6,.4,1) forwards;}
        .sp-ov.show .sp-box.sp-anim.open{transform:none;opacity:1;}
        .sp-ov.out .sp-box.sp-anim{transform:scale(.92);opacity:0;}
        @keyframes spPop{0%{transform:scale(0) rotate(-30deg);opacity:0}100%{transform:none;opacity:1}}
        .sp-bg{position:absolute;left:50%;top:36px;width:160px;height:160px;margin:-80px 0 0 -80px;z-index:-1;border-radius:50%;
            background:conic-gradient(#4285F4,#EA4335,#FBBC05,#34A853,#4285F4);filter:blur(6px);animation:spRot 1.4s linear infinite;transition:opacity .35s;}
        @keyframes spRot{to{transform:rotate(360deg)}}
        .sp-box.open .sp-bg{opacity:0;animation:none;}
        .sp-spark{position:absolute;left:18px;top:18px;width:36px;height:36px;transition:opacity .25s,transform .3s;z-index:2;}
        .sp-spark svg{width:100%;height:100%;fill:#fff;filter:drop-shadow(0 1px 2px rgba(0,0,0,.2));animation:spBob 1s ease-in-out infinite;}
        @keyframes spBob{50%{transform:translateY(-3px) rotate(-8deg)}}
        .sp-box.open .sp-spark{opacity:0;transform:scale(.3);pointer-events:none;}
        .sp-box.sp-anim .sp-wash{opacity:0;transition:opacity .5s .15s;} .sp-box.sp-anim.open .sp-wash{opacity:1;}
        .sp-box.sp-anim::after{opacity:0;transition:opacity .5s .2s;} .sp-box.sp-anim.open::after{opacity:1;}
        .sp-wrap{width:min(560px,calc(100vw - 32px));max-height:min(720px,calc(100vh - 32px));display:flex;flex-direction:column;min-height:0;opacity:0;transition:opacity .2s .15s;}
        .sp-box.sp-anim .sp-wrap{flex-shrink:0;}
        .sp-box.open .sp-wrap{opacity:1;}
        .sp-box.open .sp-wrap > *{animation:spLine .4s cubic-bezier(.2,.9,.3,1) both;}
        .sp-box.open .sp-wrap > *:nth-child(1){animation-delay:.05s} .sp-box.open .sp-wrap > *:nth-child(2){animation-delay:.12s}
        .sp-box.open .sp-wrap > *:nth-child(3){animation-delay:.19s} .sp-box.open .sp-wrap > *:nth-child(n+4){animation-delay:.26s}
        @keyframes spLine{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
        @media (prefers-reduced-motion:reduce){.sp-box,.sp-box::after,.sp-msg,.sp-wrap > *,.sp-bg,.sp-spark svg{animation:none!important;transition:none!important}}`;
        document.head.appendChild(st);
    }

    // ── Fenêtre générique ──────────────────────────────────────────
    function modal(html, onClose) {
        css();
        const ov = document.createElement("div");
        ov.className = "sp-ov";
        ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true");
        const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        ov.innerHTML = `<div class="sp-box${reduce ? "" : " sp-anim"}"><div class="sp-bg"></div><div class="sp-wash"></div>
            <div class="sp-spark"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${HEADSET}"/></svg></div>
            <div class="sp-wrap">${html}</div></div>`;
        document.body.appendChild(ov);
        const box = ov.querySelector(".sp-box"), inner = ov.querySelector(".sp-wrap");
        let closed = false;
        if (reduce) {
            box.classList.add("open");
            requestAnimationFrame(() => ov.classList.add("show"));
        } else {
            // Bulle → fenêtre
            requestAnimationFrame(() => { ov.classList.add("show"); box.classList.add("pop"); });
            setTimeout(() => {
                if (closed) return;
                box.classList.remove("pop"); box.classList.add("open");
                box.style.width = inner.offsetWidth + "px";
                box.style.height = inner.offsetHeight + "px";
                box.style.borderRadius = "28px";
                setTimeout(() => {
                    if (closed) return;
                    box.style.height = "auto"; box.style.width = "";
                    box.classList.remove("sp-anim");
                    box.style.transform = "none"; box.style.opacity = "1";
                    const f = ov.querySelector("[autofocus]"); f && f.focus({ preventScroll: true });
                }, 600);
            }, 700);
        }
        const close = () => {
            if (closed) return; closed = true;
            document.removeEventListener("keydown", key);
            ov.classList.add("out"); ov.classList.remove("show");
            setTimeout(() => ov.remove(), 220);
            if (onClose) onClose();
        };
        const key = e => { if (e.key === "Escape") close(); };
        document.addEventListener("keydown", key);
        ov.addEventListener("mousedown", e => { if (e.target === ov) close(); });
        ov.querySelectorAll("[data-close]").forEach(b => b.onclick = close);
        return { ov, close };
    }
    const sparkAv = id => `<span class="sp-av"><svg viewBox="0 0 24 24"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4285F4"/><stop offset=".35" stop-color="#EA4335"/><stop offset=".65" stop-color="#FBBC05"/><stop offset="1" stop-color="#34A853"/></linearGradient></defs><path d="${SPARK}" fill="url(#${id})"/></svg></span>`;

    function context() {
        const info = typeof window.orcPresenceInfo === "function" ? window.orcPresenceInfo() : {};
        return { view: info.view || "", device: info.device || "", version: info.version || "", url: location.href.split("#")[0] };
    }

    // ══════════════════════════════════════════════════════════
    //  NOUVEAU TICKET
    // ══════════════════════════════════════════════════════════
    function openNew(prefill) {
        if (!db) { toast("Connexion en cours, réessayez dans un instant", "error"); return; }
        let cat = (prefill && prefill.category) || "question";
        const ctx = context();
        const m = modal(`
          <div class="sp-head">
            <div class="sp-hic"><i class="ti ti-headset"></i></div>
            <div class="sp-ht"><b>Contacter l'assistance</b><span>Votre demande arrive directement chez Mahery.</span></div>
            <button class="sp-x" data-close aria-label="Fermer"><i class="ti ti-x"></i></button>
          </div>
          <div class="sp-body">
            <div class="sp-lbl" style="margin-top:4px">Type de demande</div>
            <div class="sp-chips">${Object.entries(CATS).map(([k, c]) => `<button type="button" class="sp-chip ${k === cat ? "on" : ""}" data-cat="${k}"><i class="ti ${c.ic}"></i>${c.label}</button>`).join("")}</div>
            <div class="sp-lbl">Sujet</div>
            <input class="sp-in" id="sp-subj" maxlength="120" placeholder="L'import PSD ne fonctionne pas" value="${esc(prefill && prefill.subject || "")}">
            <div class="sp-lbl">Message</div>
            <textarea class="sp-ta" id="sp-text" placeholder="Décrivez ce qui se passe : ce que vous faisiez, ce que vous attendiez, ce qui s'est affiché."></textarea>
            <div class="sp-ctx"><i class="ti ti-paperclip"></i>Joint automatiquement : ${esc(ctx.view || "menu actuel")} · ${esc(ctx.device || "appareil")}${ctx.version ? " · v" + esc(ctx.version) : ""}</div>
          </div>
          <div class="sp-foot"><div class="sp-acts" style="margin-top:0">
            <button class="sp-btn text" data-close>Annuler</button>
            <button class="sp-btn fill" id="sp-go"><i class="ti ti-send"></i>Envoyer</button>
          </div></div>`);
        const box = m.ov;
        box.querySelectorAll("[data-cat]").forEach(c => c.onclick = () => { cat = c.dataset.cat; box.querySelectorAll("[data-cat]").forEach(x => x.classList.toggle("on", x === c)); });
        const subj = box.querySelector("#sp-subj"), text = box.querySelector("#sp-text"), go = box.querySelector("#sp-go");
        [subj, text].forEach(el => el.oninput = () => el.classList.remove("err"));
        setTimeout(() => subj.focus(), 250);
        go.onclick = async () => {
            const s = subj.value.trim(), t = text.value.trim();
            if (!s) { subj.classList.add("err"); subj.focus(); return; }
            if (!t) { text.classList.add("err"); text.focus(); return; }
            go.disabled = true;
            try {
                const now = Date.now();
                const ref = "T-" + now.toString(36).slice(-5).toUpperCase();
                const tRef = db.collection("tickets").doc();
                const batch = db.batch();
                batch.set(tRef, {
                    ref, email: me.email, name: me.displayName || me.email.split("@")[0], photo: me.photoURL || "",
                    category: cat, subject: s, status: "open", createdAt: now, updatedAt: now,
                    lastFrom: "user", lastText: t.slice(0, 200), unreadAdmin: true, unreadUser: false, context: ctx, createdBy: "user"
                });
                batch.set(tRef.collection("msgs").doc(), { from: "user", text: t, at: now, name: me.displayName || "" });
                await batch.commit();
                m.close();
                toast(`Demande ${ref} envoyée. Vous serez prévenu de la réponse.`, "success");
            } catch (e) {
                console.error("[Assistance]", e);
                go.disabled = false;
                toast(e.code === "permission-denied" ? "Envoi refusé (règles Firestore « tickets » manquantes)" : "Envoi impossible, réessayez", "error");
            }
        };
    }

    // ══════════════════════════════════════════════════════════
    //  MES DEMANDES
    // ══════════════════════════════════════════════════════════
    function openList() {
        if (!db) { toast("Connexion en cours, réessayez dans un instant", "error"); return; }
        const m = modal(`
          <div class="sp-head">
            <div class="sp-hic"><i class="ti ti-messages"></i></div>
            <div class="sp-ht"><b>Mes demandes</b><span>Vos échanges avec l'assistance ORCHESTRA</span></div>
            <button class="sp-x" data-close aria-label="Fermer"><i class="ti ti-x"></i></button>
          </div>
          <div class="sp-body"><div class="sp-list" id="sp-list"></div></div>
          <div class="sp-foot"><div class="sp-acts" style="margin-top:0">
            <button class="sp-btn fill" id="sp-new"><i class="ti ti-plus"></i>Nouvelle demande</button>
          </div></div>`, () => { listRender = null; });
        const list = m.ov.querySelector("#sp-list");
        m.ov.querySelector("#sp-new").onclick = () => { m.close(); setTimeout(() => openNew(), 230); };
        listRender = () => {
            if (!tickets.length) { list.innerHTML = `<div class="sp-empty"><i class="ti ti-message-circle-question"></i>Aucune demande pour le moment.<br>Une question, un problème ? Écrivez-nous.</div>`; return; }
            list.innerHTML = tickets.map(t => {
                const st = STATUS[t.status] || STATUS.open;
                const c = CATS[t.category] || CATS.question;
                return `<button class="sp-item" data-id="${t.id}">
                    <span class="ic"><i class="ti ${c.ic}"></i></span>
                    <span class="tx"><span class="t1"><b>${esc(t.subject)}</b><span class="sp-tag ${st.cls}">${st.label}</span></span>
                    <span class="t2">${t.lastFrom === "admin" ? "Assistance : " : ""}${esc(t.lastText || "")}</span></span>
                    <span style="display:flex;flex-direction:column;align-items:flex-end;gap:6px"><span class="sp-time" style="margin:0">${when(t.updatedAt)}</span>${t.unreadUser ? `<span class="dot"></span>` : ""}</span>
                </button>`;
            }).join("");
            list.querySelectorAll("[data-id]").forEach(b => b.onclick = () => { m.close(); setTimeout(() => openThread(b.dataset.id), 230); });
        };
        listRender();
    }
    let listRender = null;

    // ══════════════════════════════════════════════════════════
    //  CONVERSATION (ouverte par l'utilisateur ou à la réponse de l'admin)
    // ══════════════════════════════════════════════════════════
    let threadRefresh = null;          // met à jour la conversation ouverte quand le ticket change

    // ── Question de l'admin sur une ligne précise ──────────────
    function rowCard(t) {
        const c = t && t.context;
        if (!c || c.kind !== "row") return "";
        return `<div class="sp-rowc"><i class="ti ti-table"></i><div class="sp-rowt"><b>${esc(c.style || "Ligne " + c.rowIndex)}</b>
            <span>${esc(c.sheetLabel || c.sheet || "")}${c.desc && c.desc !== c.style ? " · " + esc(c.desc) : ""}</span></div>
            <button type="button" class="sp-rowb" data-go-row>Voir la ligne</button></div>`;
    }
    // Titre de la fenêtre ouverte automatiquement
    function autoTitle(t) {
        if (t.status === "closed") return "Votre demande est résolue";
        const startedByAdmin = t.createdBy === "admin" && ms(t.createdAt) === ms(t.updatedAt);   // pas encore de réponse
        if (startedByAdmin) return t.category === "row" ? "L'assistance vous pose une question" : "Nouveau message de l'assistance";
        return "L'assistance vous a répondu";
    }
    // Pastille « Répondre » affichée pendant qu'on regarde la ligne
    function replyPill(id, c) {
        let p = document.getElementById("sp-pill");
        if (p) p.remove();
        p = document.createElement("div");
        p.id = "sp-pill";
        p.innerHTML = `<span class="spp-ic"><svg viewBox="0 0 24 24"><defs><linearGradient id="sppg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4285F4"/><stop offset=".45" stop-color="#EA4335"/><stop offset=".7" stop-color="#FBBC05"/><stop offset="1" stop-color="#34A853"/></linearGradient></defs><path fill="url(#sppg)" d="M20 2H4c-1.1 0-1.99.9-1.99 2L2 22l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-7 12h-2v-2h2v2zm0-4h-2V6h2v4z"/></svg></span>
            <span>Question sur <b>${esc(c.style || "cette ligne")}</b></span>
            <button type="button" data-a="reply">Répondre</button>
            <button type="button" data-a="x" aria-label="Fermer"><svg viewBox="0 0 24 24"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg></button>`;
        document.body.appendChild(p);
        requestAnimationFrame(() => p.classList.add("on"));
        const close = () => { p.classList.remove("on"); setTimeout(() => p.remove(), 200); };
        p.querySelector('[data-a="reply"]').onclick = () => { close(); setTimeout(() => openThread(id, false), 150); };
        p.querySelector('[data-a="x"]').onclick = close;
    }
    function goToRow(c, id) {
        if (!c) return;
        if (id) replyPill(id, c);
        const nav = document.querySelector(`.nav-item[data-sheet="${c.sheet}"]`);
        if (nav) nav.click();
        let tries = 0;
        const find = () => {
            const st = window.state;
            const rows = (st && st.data && st.data[c.sheet]) || [];
            // même ligne, sinon la ligne du même style (si des lignes ont bougé)
            let ri = c.rowIndex;
            const r = rows.find(x => x._rowIndex === ri);
            const norm = v => String(v || "").trim().toLowerCase();
            if (!r || (c.style && ![r["Cust Style Ref"], r["Style"], r["CTLStyleRef"], r["Description"]].some(v => norm(v) === norm(c.style)))) {
                const alt = rows.find(x => [x["Cust Style Ref"], x["Style"], x["CTLStyleRef"], x["Description"]].some(v => norm(v) === norm(c.style)));
                if (alt) ri = alt._rowIndex;
            }
            const tr = document.querySelector(`#table-body tr[data-row-index="${ri}"]`);
            if (tr) {
                tr.scrollIntoView({ behavior: "smooth", block: "center" });
                tr.classList.remove("sp-hit"); void tr.offsetWidth; tr.classList.add("sp-hit");
            } else if (++tries < 25) setTimeout(find, 300);
        };
        setTimeout(find, 300);
    }

    function openThread(id, auto) {
        const t0 = tickets.find(x => x.id === id);
        if (!t0) return;
        if (openThreadId) return;            // une seule conversation à la fois
        openThreadId = id;
        const gid = "spg" + Date.now();
        const cur = () => tickets.find(x => x.id === id) || t0;
        const m = modal(`
          <div class="sp-head">
            <div class="sp-hic">${auto ? `<i class="ti ti-headset"></i>` : `<i class="ti ${(CATS[t0.category] || CATS.question).ic}"></i>`}</div>
            <div class="sp-ht"><b id="sp-title">${auto ? autoTitle(t0) : esc(t0.subject)}</b>
              <span>${auto ? esc(t0.subject) + " · " : ""}${esc(t0.ref || "")} <span class="sp-tag" id="sp-st"></span></span></div>
            <button class="sp-x" data-close aria-label="Fermer"><i class="ti ti-x"></i></button>
          </div>
          ${rowCard(t0)}
          <div class="sp-body" id="sp-scroll"><div class="sp-thread" id="sp-thread"><div class="sp-sys">Chargement…</div></div></div>
          <div class="sp-foot" id="sp-foot"></div>`, () => { openThreadId = null; threadRefresh = null; if (threadUnsub) { threadUnsub(); threadUnsub = null; } });
        const thread = m.ov.querySelector("#sp-thread"), scroll = m.ov.querySelector("#sp-scroll"), foot = m.ov.querySelector("#sp-foot");
        const goBtn = m.ov.querySelector("[data-go-row]");
        if (goBtn) goBtn.addEventListener("click", () => { m.close(); goToRow(t0.context, id); });
        let msgs = [], lastStatus = null, draft = "";

        // Lu par l'utilisateur
        if (t0.unreadUser) db.collection("tickets").doc(id).update({ unreadUser: false }).catch(() => {});

        function drawThread() {
            const t = cur();
            thread.innerHTML = `<div class="sp-sys">Demande ouverte le ${new Date(ms(t.createdAt)).toLocaleDateString("fr-FR", { day: "2-digit", month: "long" })}</div>` +
                msgs.map((x, i) => {
                    if (x.from === "system") return `<div class="sp-sys">${esc(x.text)} · ${when(x.at)}</div>`;
                    const mine = x.from === "user";
                    return `<div class="sp-msg ${mine ? "me" : ""}">${mine ? "" : sparkAv(gid + i)}<div class="sp-bub">${esc(x.text)}</div></div>
                            <div class="sp-time">${mine ? "Vous" : "Assistance ORCHESTRA"} · ${when(x.at)}</div>`;
                }).join("");
            scroll.scrollTop = scroll.scrollHeight;
        }

        // Pied : zone de réponse, ou « demande résolue » (plus de réponse possible sauf réouverture)
        function drawFoot() {
            const t = cur();
            const st = STATUS[t.status] || STATUS.open;
            const tag = m.ov.querySelector("#sp-st"); tag.className = "sp-tag " + st.cls; tag.textContent = st.label;
            if (t.status === lastStatus) return;
            if (lastStatus !== null) { const ti = m.ov.querySelector("#sp-title"); if (ti) ti.textContent = t.subject; }   // statut changé : on affiche le sujet
            const prev = foot.querySelector("#sp-rep"); if (prev) draft = prev.value;
            lastStatus = t.status;
            if (t.status === "closed") {
                foot.innerHTML = `
                  <div style="display:flex;align-items:center;gap:12px;background:#e6f4ea;border-radius:16px;padding:12px 14px;">
                    <i class="ti ti-circle-check" style="font-size:24px;color:#188038"></i>
                    <div style="flex:1;font-size:13.5px;color:#0d652d;line-height:19px"><b style="font-weight:500">Demande résolue</b><br>La conversation est fermée.</div>
                    <button class="sp-btn text" id="sp-reopen" style="white-space:nowrap"><i class="ti ti-arrow-back-up"></i>Ce n'est pas résolu</button>
                  </div>`;
                foot.querySelector("#sp-reopen").onclick = reopen;
                return;
            }
            foot.innerHTML = `
              <div class="sp-reply"><textarea id="sp-rep" rows="1" placeholder="Votre réponse…"></textarea>
                <button class="sp-send" id="sp-send" disabled aria-label="Envoyer"><i class="ti ti-send"></i></button></div>
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:6px">
                <div class="sp-hint" style="margin:0 0 0 16px">Entrée pour envoyer · Maj + Entrée pour aller à la ligne</div>
                <button class="sp-btn text" id="sp-solve" style="height:32px;font-size:13px;white-space:nowrap"><i class="ti ti-circle-check"></i>Marquer comme résolu</button>
              </div>`;
            const ta = foot.querySelector("#sp-rep"), send = foot.querySelector("#sp-send");
            const grow = () => { ta.style.height = "auto"; ta.style.height = Math.min(120, ta.scrollHeight) + "px"; send.disabled = !ta.value.trim(); };
            ta.value = draft; grow();
            ta.oninput = grow;
            ta.onkeydown = e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (!send.disabled) send.click(); } };
            setTimeout(() => ta.focus(), 250);
            send.onclick = async () => {
                const text = ta.value.trim(); if (!text) return;
                send.disabled = true; ta.value = ""; draft = ""; grow();
                try {
                    const now = Date.now(), tRef = db.collection("tickets").doc(id), batch = db.batch();
                    batch.set(tRef.collection("msgs").doc(), { from: "user", text, at: now, name: me.displayName || "" });
                    batch.update(tRef, { updatedAt: now, lastFrom: "user", lastText: text.slice(0, 200), unreadAdmin: true, unreadUser: false, status: "open" });
                    await batch.commit();
                } catch (e) {
                    console.error("[Assistance]", e);
                    ta.value = text; grow();
                    toast("Réponse non envoyée, réessayez", "error");
                }
            };
            foot.querySelector("#sp-solve").onclick = solve;
        }

        async function setStatus(status, sysText, lastText) {
            const now = Date.now(), tRef = db.collection("tickets").doc(id), batch = db.batch();
            batch.set(tRef.collection("msgs").doc(), { from: "system", text: sysText, at: now, name: me.displayName || "" });
            batch.update(tRef, { status, updatedAt: now, lastFrom: "user", lastText, unreadAdmin: true, unreadUser: false });
            await batch.commit();
        }
        async function solve() {
            try { await setStatus("closed", "Vous avez marqué la demande comme résolue", "✓ A marqué la demande comme résolue"); toast("Demande marquée comme résolue. Merci !", "success"); }
            catch (e) { console.error(e); toast("Action impossible, réessayez", "error"); }
        }
        async function reopen() {
            try { await setStatus("open", "Vous avez rouvert la demande : pas encore résolue", "↺ A rouvert la demande (pas résolu)"); }
            catch (e) { console.error(e); toast("Action impossible, réessayez", "error"); }
        }

        threadRefresh = () => { drawFoot(); drawThread(); };
        drawFoot();
        threadUnsub = db.collection("tickets").doc(id).collection("msgs").orderBy("at").onSnapshot(snap => {
            msgs = snap.docs.map(d => d.data());
            drawThread();
            if (cur().unreadUser) db.collection("tickets").doc(id).update({ unreadUser: false }).catch(() => {});
        }, e => { thread.innerHTML = `<div class="sp-sys">Conversation indisponible (${esc(e.code || "erreur")})</div>`; });
    }

    // ── Bouton « Assistance » dans l'en-tête (à côté de Mes outils) ──
    function ensureHeaderButton() {
        if (document.getElementById("sp-btn")) return true;
        const hr = document.querySelector(".header-right");
        const anchor = document.getElementById("mt-btn") || document.getElementById("hg-bell");
        if (!hr || !anchor) return false;
        const b = document.createElement("button");
        b.id = "sp-btn"; b.className = "hg-ib";
        b.dataset.tip = "Assistance"; b.setAttribute("aria-label", "Assistance : mes demandes");
        b.style.position = "relative";
        b.innerHTML = `<i class="ti ti-headset" aria-hidden="true"></i><span id="sp-badge" style="display:none;position:absolute;top:4px;right:4px;min-width:16px;height:16px;padding:0 4px;border-radius:8px;background:#0b57d0;color:#fff;font:500 10px/16px Roboto,Arial,sans-serif;text-align:center;box-shadow:0 0 0 2px #fff"></span>`;
        b.onclick = e => { e.stopPropagation(); openList(); };
        hr.insertBefore(b, anchor);
        updateBadge();
        return true;
    }
    function updateBadge() {
        const el = document.getElementById("sp-badge"); if (!el) return;
        const n = unreadCount();
        el.textContent = n; el.style.display = n ? "inline-block" : "none";
    }

    // ══════════════════════════════════════════════════════════
    //  ÉCOUTE DE MES TICKETS
    // ══════════════════════════════════════════════════════════
    function unreadCount() { return tickets.filter(t => t.unreadUser).length; }
    window.orcSupportUnread = unreadCount;

    function start() {
        if (started) return; started = true;
        db = firebase.firestore();
        me = window.currentUser;
        db.collection("tickets").where("email", "==", me.email).onSnapshot(snap => {
            tickets = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => ms(b.updatedAt) - ms(a.updatedAt));
            if (listRender) listRender();
            if (threadRefresh) threadRefresh();
            updateBadge();
            // Réponse de l'admin non lue → ouvrir la conversation (une fois par réponse)
            tickets.filter(t => t.unreadUser && t.lastFrom === "admin").forEach(t => {
                const key = t.id + ":" + ms(t.updatedAt);
                if (autoShown[key]) return;
                autoShown[key] = true;
                const go = () => { if (!openThreadId && !document.getElementById("orc-admin-msg")) openThread(t.id, true); else setTimeout(go, 1500); };
                if (typeof window.orcWhenAppReady === "function") window.orcWhenAppReady(go); else go();
            });
        }, e => console.warn("[Assistance] écoute :", e.code || e));
        let tries = 0;
        const hb = setInterval(() => { if (ensureHeaderButton() || ++tries > 80) clearInterval(hb); }, 500);
        setInterval(() => { if (!document.getElementById("sp-btn")) ensureHeaderButton(); }, 5000);   // en-tête reconstruit
        console.log("[ORCHESTRA] Assistance ✓");
    }

    window.orcSupportNew = openNew;
    window.orcSupportList = openList;

    const wait = setInterval(() => {
        if (window.currentUser && window.currentUser.email && window.firebase && firebase.firestore) {
            clearInterval(wait);
            if (window.currentUser.uid === "mock-uid") return;
            start();
        }
    }, 800);
    setTimeout(() => clearInterval(wait), 10 * 60 * 1000);
})();
