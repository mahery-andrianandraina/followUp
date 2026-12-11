// ══════════════════════════════════════════════════════════════
//  ORCHESTRA — Poser une question sur une ligne (admin)
//
//  Quand l'admin a ouvert la base d'un utilisateur (bouton « Bases de
//  l'équipe »), chaque ligne du tableau affiche au survol une bulle
//  « Poser une question ». La question part dans l'assistance de
//  l'utilisateur (Mes demandes) avec le lien vers la ligne : il la voit
//  s'ouvrir dans l'app, clique « Voir la ligne » et peut répondre.
//  Firestore : un ticket { category: "row", context: { sheet, rowIndex, style… } }.
// ══════════════════════════════════════════════════════════════
(function () {
    "use strict";

    const ADMIN = "mcformation1@gmail.com";
    const esc = v => String(v ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const ICON_Q = "M20 2H4c-1.1 0-1.99.9-1.99 2L2 22l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-7 12h-2v-2h2v2zm0-4h-2V6h2v4z";
    const me = () => String((window.currentUser && window.currentUser.email) || "").toLowerCase();
    const owner = () => (typeof window.orcDbOwner === "function" ? window.orcDbOwner() : me());
    // Actif seulement pour l'admin, dans la base d'un AUTRE utilisateur
    const active = () => me() === ADMIN && owner() && owner() !== ADMIN;

    function css() {
        if (document.getElementById("rq-css")) return;
        const st = document.createElement("style");
        st.id = "rq-css";
        st.textContent = `
        .rq-btn{position:absolute;left:4px;top:50%;transform:translateY(-50%);z-index:3;width:30px;height:30px;border-radius:50%;border:none;
            background:#fff;color:#0b57d0;box-shadow:0 1px 3px rgba(60,64,67,.35);display:flex;align-items:center;justify-content:center;
            cursor:pointer;opacity:0;transition:opacity .15s,transform .15s;}
        #table-body tr:hover .rq-btn,.rq-btn:focus{opacity:1;}
        .rq-btn:hover{background:#e8f0fe;transform:translateY(-50%) scale(1.08);}
        .rq-btn svg{width:16px;height:16px;fill:currentColor;}
        .rq-row{display:flex;flex-direction:column;gap:4px;padding:12px 14px;border-radius:14px;background:#f8fafd;margin-bottom:14px;}
        .rq-row b{font:500 15px 'Google Sans',Roboto,Arial,sans-serif;color:#1f1f1f;}
        .rq-row span{font-size:12.5px;color:#5f6368;}
        .rq-kv{display:flex;flex-wrap:wrap;gap:6px;margin-top:4px;}
        .rq-kv i{font-style:normal;font-size:12px;background:#fff;border:1px solid #e3e3e3;border-radius:8px;padding:2px 8px;color:#444746;}
        .rq-ta{width:100%;min-height:110px;box-sizing:border-box;border:1px solid #747775;border-radius:12px;padding:12px 14px;resize:vertical;
            font:400 14px/20px Roboto,Arial,sans-serif;color:#1f1f1f;outline:none;}
        .rq-ta:focus{border:2px solid #0b57d0;padding:11px 13px;}
        .rq-help{font-size:12px;color:#5f6368;margin-top:6px;}
        .rq-err{font-size:12.5px;color:#c5221f;margin-top:6px;}`;
        document.head.appendChild(st);
    }

    const TITLE_KEYS = ["Cust Style Ref", "Style", "CTLStyleRef", "Description"];
    const INFO_KEYS = ["Description", "Color", "PO", "AWB", "PSD", "Supplier", "Type", "Destination", "Status", "Approval"];
    function rowOf(ri) {
        const st = window.state;
        return ((st && st.data && st.data[st.activeSheet]) || []).find(r => r._rowIndex === ri) || null;
    }
    const titleOf = r => { for (const k of TITLE_KEYS) if (r[k] && String(r[k]).trim()) return String(r[k]).trim(); return "Ligne " + r._rowIndex; };
    const fmtV = (k, v) => {
        const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
        return m ? new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) : String(v);
    };

    function ask(ri) {
        const r = rowOf(ri);
        if (!r || typeof window.orcDialog !== "function") return;
        const st = window.state, sheet = st.activeSheet;
        const label = ((window.SHEET_CONFIG || {})[sheet] || {}).label || sheet;
        const title = titleOf(r);
        const info = INFO_KEYS.filter(k => r[k] != null && String(r[k]).trim() !== "" && String(r[k]) !== title).slice(0, 5);
        const who = owner();
        window.orcDialog({
            id: "rq-dlg", icon: ICON_Q, title: "Poser une question", subtitle: `À ${esc(who)} · arrive dans son assistance`, width: 520,
            body: `
              <div class="rq-row"><b>${esc(title)}</b><span>${esc(label)} · ligne ${ri}</span>
                ${info.length ? `<div class="rq-kv">${info.map(k => `<i>${esc(k)} : ${esc(fmtV(k, r[k]))}</i>`).join("")}</div>` : ""}</div>
              <textarea class="rq-ta" id="rq-text" maxlength="2000" placeholder="Peux-tu confirmer la date PSD de ce style ?"></textarea>
              <div class="rq-help">La personne verra la ligne avec un bouton « Voir la ligne », et pourra vous répondre.</div>
              <div class="rq-err" id="rq-err" hidden></div>`,
            actions: [
                { id: "rq-cancel", label: "Annuler", kind: "text", onClick: ctx => ctx.close() },
                { id: "rq-send", label: "Envoyer la question", kind: "fill", onClick: async (ctx, b) => {
                    const ta = ctx.root.querySelector("#rq-text"), err = ctx.root.querySelector("#rq-err");
                    const text = ta.value.trim();
                    if (!text) { err.hidden = false; err.textContent = "Écrivez d'abord votre question."; ta.focus(); return; }
                    err.hidden = true;
                    if (b) { b.disabled = true; b.textContent = "Envoi…"; }
                    try {
                        const db = firebase.firestore(), now = Date.now();
                        const ref = db.collection("tickets").doc(), batch = db.batch();
                        const ctxRow = { kind: "row", sheet, sheetLabel: label, rowIndex: ri, style: title,
                                         desc: String(r["Description"] || ""), base: who, view: label };
                        batch.set(ref, {
                            ref: "T-" + now.toString(36).slice(-5).toUpperCase(), email: who, name: who.split("@")[0], photo: "",
                            category: "row", subject: `Question sur ${title} (${label})`, status: "answered",
                            createdAt: now, updatedAt: now, lastFrom: "admin", lastText: text.slice(0, 200),
                            unreadAdmin: false, unreadUser: true, context: ctxRow, createdBy: "admin"
                        });
                        batch.set(ref.collection("msgs").doc(), { from: "admin", text, at: now, name: "Assistance ORCHESTRA" });
                        await batch.commit();
                        ctx.close();
                        if (typeof window.showToast === "function") window.showToast("Question envoyée à " + who, "success");
                    } catch (e) {
                        err.hidden = false; err.textContent = e.code === "permission-denied" ? "Refusé par les règles Firestore (tickets)." : e.message;
                        if (b) { b.disabled = false; b.textContent = "Envoyer la question"; }
                    }
                } }
            ],
            onOpen: ctx => setTimeout(() => { const ta = ctx.root.querySelector("#rq-text"); if (ta) ta.focus(); }, 250)
        });
    }
    window.orcRowQuestion = ask;

    // ── Bulle sur chaque ligne (admin dans la base d'un utilisateur) ──
    function decorate() {
        const on = active();
        document.querySelectorAll("#table-body .rq-btn").forEach(b => { if (!on) b.remove(); });
        if (!on) return;
        css();
        document.querySelectorAll("#table-body tr[data-row-index]").forEach(tr => {
            if (tr.querySelector(".rq-btn")) return;
            const td = tr.querySelector("td"); if (!td) return;
            const b = document.createElement("button");
            b.type = "button"; b.className = "rq-btn";
            b.title = "Poser une question sur cette ligne"; b.setAttribute("aria-label", "Poser une question sur cette ligne");
            b.innerHTML = `<svg viewBox="0 0 24 24"><path d="${ICON_Q}"/></svg>`;
            b.addEventListener("click", e => { e.stopPropagation(); e.preventDefault(); ask(+tr.dataset.rowIndex); }, true);
            b.addEventListener("dblclick", e => e.stopPropagation(), true);
            if (getComputedStyle(td).position === "static") td.style.position = "relative";   // ne pas casser une colonne figée
            td.appendChild(b);
        });
    }
    let pend = false;
    new MutationObserver(() => { if (pend) return; pend = true; requestAnimationFrame(() => { pend = false; decorate(); }); })
        .observe(document.documentElement, { childList: true, subtree: true });
})();
