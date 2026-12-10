// ================================================================
//  AW27 — Mail Alert Reporter
//  Envoie un rapport d'alertes par email avec Excel joint.
//  Charge r après app.js dans index.html.
// ================================================================

(function initMailAlerts() {

    const SETTINGS_KEY = "aw27_mail_alert_settings";

    // ── Paramètres persistants (localStorage) ─────────────────
    function getSettings() {
        try {
            const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}");
            return {
                recipient:   s.recipient   ?? (window.currentUser?.email || ""),
                includeHigh: s.includeHigh ?? true,
                includeMid:  s.includeMid  ?? true,
                includeLow:  s.includeLow  ?? false
            };
        } catch(e) {
            return { recipient: window.currentUser?.email || "", includeHigh: true, includeMid: true, includeLow: false };
        }
    }

    function saveSettings(s) {
        try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch(e) {}
    }

    // ── Collecter et filtrer les alertes ──────────────────────
    function collectFilteredAlerts(settings) {
        if (typeof collectAllAlerts !== "function") return {};
        const all = collectAllAlerts();
        const keep = new Set();
        if (settings.includeHigh) keep.add("high");
        if (settings.includeMid)  keep.add("mid");
        if (settings.includeLow)  keep.add("low");

        const out = {};
        Object.entries(all).forEach(([key, data]) => {
            const items = data.items.filter(i => keep.has(i.urgency));
            if (items.length) out[key] = { ...data, items };
        });
        return out;
    }

    // ── Compter par urgence ────────────────────────────────────
    function countByUrgency(alerts) {
        const all = Object.values(alerts).flatMap(d => d.items);
        return {
            total: all.length,
            high:  all.filter(i => i.urgency === "high").length,
            mid:   all.filter(i => i.urgency === "mid").length,
            low:   all.filter(i => i.urgency === "low").length
        };
    }

    // ── Récupérer le PO depuis state.data au moment de l'envoi ─
    function extractPO(item) {
        if (!item.rowIndex || !item.sheet) return "";
        const rows = window.state?.data?.[item.sheet] || [];
        const row  = rows.find(r => r._rowIndex === item.rowIndex);
        if (!row) return "";
        return String(
            row["PO"]         ||
            row["PO #"]       ||
            row["PO#"]        ||
            row["PI"]         ||
            row["FSR Number"] ||
            row["FSR"]        ||
            row["Num PO"]     ||
            ""
        ).trim();
    }

    // ── Construire le fichier Excel en base64 ─────────────────
    function buildXLSXBase64(alerts) {
        return new Promise((resolve, reject) => {
            if (typeof _waitForXLSX !== "function") {
                reject(new Error("_waitForXLSX non disponible — app.js doit être chargé avant."));
                return;
            }
            _waitForXLSX(function(XL) {
                if (!XL) { reject(new Error("Bibliothèque SheetJS non chargée.")); return; }

                const wb    = XL.utils.book_new();
                const today = new Date().toLocaleDateString("fr-FR");
                const urgLabel = u =>
                    u === "high" ? "🔴 Urgente" : u === "mid" ? "🟡 Moyenne" : "🔵 Info";

                // ── Feuille 1 : Résumé global ─────────────────
                const summaryRows = [];
                Object.entries(alerts).forEach(([, data]) => {
                    data.items.forEach(item => {
                        summaryRows.push({
                            "Date":           today,
                            "Menu":           data.label,
                            "Style":          item.style   || "—",
                            "Client":         item.client  || "—",
                            "PO / Réf":       extractPO(item),
                            "Urgence":        urgLabel(item.urgency),
                            "Alerte":         item.title   || "",
                            "Action requise": item.action  || "",
                            "Détail":         item.meta    || ""
                        });
                    });
                });
                const HEADERS = ["Date","Menu","Style","Client","PO / Réf","Urgence","Alerte","Action requise","Détail"];
                const ws1 = XL.utils.json_to_sheet(summaryRows, { header: HEADERS });
                ws1["!cols"] = [{wch:12},{wch:22},{wch:15},{wch:15},{wch:18},{wch:12},{wch:45},{wch:45},{wch:40}];
                XL.utils.book_append_sheet(wb, ws1, "Alertes du jour");

                // ── Feuille 2+ : Une feuille par menu ─────────
                Object.entries(alerts).forEach(([, data]) => {
                    if (!data.items.length) return;
                    const rows = data.items.map(item => ({
                        "Style":          item.style   || "—",
                        "Client":         item.client  || "—",
                        "PO / Réf":       extractPO(item),
                        "Urgence":        urgLabel(item.urgency),
                        "Alerte":         item.title   || "",
                        "Action requise": item.action  || "",
                        "Détail":         item.meta    || ""
                    }));
                    const ws = XL.utils.json_to_sheet(rows);
                    ws["!cols"] = [{wch:15},{wch:15},{wch:18},{wch:12},{wch:45},{wch:45},{wch:40}];
                    XL.utils.book_append_sheet(wb, ws, data.label.slice(0, 31));
                });

                const b64 = XL.write(wb, { type: "base64", bookType: "xlsx" });
                resolve(b64);
            });
        });
    }

    // ── Construire le corps HTML de l'email (style Google / Gmail) ──
    //  Mise en page en tableaux + styles en ligne : rendu fiable dans
    //  Gmail, Outlook et sur mobile.
    const APP_URL = "https://mahery-andrianandraina.github.io/followUp/";
    const FONT = "'Google Sans',Roboto,'Segoe UI',Arial,sans-serif";
    const escH = v => String(v ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const URG = {
        high: { label: "Urgent", fg: "#b3261e", bg: "#fce8e6", bar: "#d93025", dot: "#d93025" },
        mid:  { label: "À suivre", fg: "#8a4b00", bg: "#fef7e0", bar: "#f9ab00", dot: "#f9ab00" },
        low:  { label: "Info", fg: "#0b57d0", bg: "#e8f0fe", bar: "#1a73e8", dot: "#1a73e8" }
    };
    const descOf = item => item.desc || (typeof _styleDescOf === "function" ? _styleDescOf(item.style) : "") || "";

    function chip(u) {
        const c = URG[u] || URG.low;
        return `<span style="display:inline-block;padding:2px 10px;border-radius:12px;background:${c.bg};color:${c.fg};font:500 11px/18px ${FONT};white-space:nowrap;">${c.label}</span>`;
    }

    // Une alerte = une ligne avec barre de couleur à gauche
    function alertRow(item, showMenu, menuLabel) {
        const c = URG[item.urgency] || URG.low;
        const po = extractPO(item), desc = descOf(item);
        const ref = [desc ? escH(desc) : "", po ? "PO " + escH(po) : "", item.client ? escH(item.client) : ""].filter(Boolean).join(" · ");
        return `
        <tr><td style="padding:0 0 8px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;border:1px solid #e3e3e3;border-radius:12px;">
            <tr>
              <td width="4" style="width:4px;background:${c.bar};border-radius:12px 0 0 12px;font-size:0;line-height:0;">&nbsp;</td>
              <td style="padding:12px 16px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
                  <td style="font:500 14px/20px ${FONT};color:#1f1f1f;">${escH(item.style || "—")}
                    ${ref ? `<span style="font:400 12px/20px ${FONT};color:#5f6368;">&nbsp;·&nbsp;${ref}</span>` : ""}</td>
                  <td align="right" style="white-space:nowrap;vertical-align:top;">${showMenu ? `<span style="font:400 11px/18px ${FONT};color:#5f6368;margin-right:6px;">${escH(menuLabel)}</span>` : ""}${chip(item.urgency)}</td>
                </tr></table>
                <div style="font:400 13px/19px ${FONT};color:#1f1f1f;margin-top:4px;">${escH(item.title || "")}</div>
                ${item.action ? `<div style="font:400 13px/19px ${FONT};color:#0b57d0;margin-top:4px;">&#8594;&nbsp;${escH(item.action)}</div>` : ""}
                ${item.meta ? `<div style="font:400 12px/17px ${FONT};color:#5f6368;margin-top:4px;">${escH(item.meta)}</div>` : ""}
              </td>
            </tr>
          </table>
        </td></tr>`;
    }

    function kpi(n, label, fg, bg) {
        return `<td width="25%" style="padding:0 4px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${bg};border-radius:16px;">
            <tr><td align="center" style="padding:14px 6px 12px;">
              <div style="font:400 28px/32px ${FONT};color:${fg};">${n}</div>
              <div style="font:500 12px/16px ${FONT};color:${fg};margin-top:2px;">${label}</div>
            </td></tr></table></td>`;
    }

    function buildEmailHTML(alerts) {
        const counts = countByUrgency(alerts);
        const now = new Date();
        const todayFR = now.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
        const todayCap = todayFR.charAt(0).toUpperCase() + todayFR.slice(1);
        const hour = now.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
        const first = String(window.currentUser?.displayName || "").split(" ")[0];
        const menus = Object.values(alerts);

        // Phrase de synthèse
        const pl = (n, s, p) => n + " " + (n > 1 ? p : s);
        const intro = counts.high
            ? `Vous avez <b>${pl(counts.total, "alerte", "alertes")}</b> aujourd'hui, dont <b style="color:#b3261e;">${pl(counts.high, "urgente", "urgentes")}</b> à traiter en priorité.`
            : `Vous avez <b>${pl(counts.total, "alerte", "alertes")}</b> aujourd'hui. Aucune n'est urgente.`;

        // Priorités : jusqu'à 5 alertes urgentes, tous menus confondus
        const urgent = [];
        menus.forEach(d => d.items.forEach(i => { if (i.urgency === "high") urgent.push({ item: i, label: d.label }); }));
        const topUrgent = urgent.slice(0, 5);

        // Sommaire par menu
        const summary = menus.map(d => {
            const h = d.items.filter(i => i.urgency === "high").length;
            return `<tr>
              <td style="padding:7px 0;border-bottom:1px solid #f1f3f4;font:400 13px/18px ${FONT};color:#1f1f1f;">${escH(d.label)}</td>
              <td align="right" style="padding:7px 0;border-bottom:1px solid #f1f3f4;font:400 13px/18px ${FONT};color:#5f6368;white-space:nowrap;">
                ${h ? `<span style="color:#b3261e;font-weight:500;">${h} urgente${h > 1 ? "s" : ""}</span> · ` : ""}${d.items.length} alerte${d.items.length > 1 ? "s" : ""}</td></tr>`;
        }).join("");

        // Détail par menu
        const sections = menus.map(d => {
            const order = { high: 0, mid: 1, low: 2 };
            const items = [...d.items].sort((x, y) => (order[x.urgency] ?? 3) - (order[y.urgency] ?? 3));
            return `
            <tr><td style="padding:24px 0 10px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
                <td style="font:500 16px/22px ${FONT};color:#1f1f1f;">${escH(d.label)}</td>
                <td align="right" style="font:400 12px/22px ${FONT};color:#5f6368;">${d.items.length} alerte${d.items.length > 1 ? "s" : ""}</td>
              </tr></table>
            </td></tr>
            ${items.map(i => alertRow(i, false)).join("")}`;
        }).join("");

        return `<!DOCTYPE html>
<html lang="fr">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light">
<title>Rapport d'alertes ORCHESTRA</title></head>
<body style="margin:0;padding:0;background:#f0f4f9;">
<!-- Aperçu affiché dans la liste des e-mails -->
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${counts.total} alerte${counts.total > 1 ? "s" : ""}${counts.high ? `, dont ${counts.high} urgente${counts.high > 1 ? "s" : ""}` : ""} · ${escH(menus.map(d => d.label).join(", "))}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f0f4f9;">
<tr><td align="center" style="padding:24px 12px;">

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:680px;background:#ffffff;border-radius:24px;overflow:hidden;border:1px solid #e3e3e3;">

    <!-- Barre aux couleurs Google -->
    <tr><td style="font-size:0;line-height:0;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        <td height="4" style="background:#4285F4;width:25%;"></td><td height="4" style="background:#EA4335;width:25%;"></td>
        <td height="4" style="background:#FBBC05;width:25%;"></td><td height="4" style="background:#34A853;width:25%;"></td>
      </tr></table>
    </td></tr>

    <!-- En-tête -->
    <tr><td style="padding:24px 32px 8px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        <td style="font:500 20px/28px ${FONT};color:#1f1f1f;letter-spacing:.5px;">
          <span style="color:#4285F4;">O</span><span style="color:#EA4335;">R</span><span style="color:#FBBC05;">C</span><span style="color:#4285F4;">H</span><span style="color:#34A853;">E</span><span style="color:#EA4335;">S</span><span style="color:#4285F4;">T</span><span style="color:#FBBC05;">R</span><span style="color:#34A853;">A</span>
          <span style="font:400 13px/28px ${FONT};color:#5f6368;letter-spacing:0;white-space:nowrap;">&nbsp;Order Follow Up</span></td>
        <td align="right" style="font:400 12px/28px ${FONT};color:#5f6368;white-space:nowrap;">Rapport d'alertes</td>
      </tr></table>
    </td></tr>

    <!-- Titre + synthèse -->
    <tr><td style="padding:16px 32px 4px;">
      <div style="font:400 26px/34px ${FONT};color:#1f1f1f;">Votre point du jour</div>
      <div style="font:400 13px/20px ${FONT};color:#5f6368;margin-top:2px;">${escH(todayCap)} · ${hour}</div>
      <div style="font:400 15px/23px ${FONT};color:#1f1f1f;margin-top:18px;">Bonjour${first ? " " + escH(first) : ""},</div>
      <div style="font:400 15px/23px ${FONT};color:#1f1f1f;margin-top:6px;">${intro}</div>
    </td></tr>

    <!-- Chiffres clés -->
    <tr><td style="padding:20px 28px 4px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        ${kpi(counts.high, "Urgentes", "#b3261e", "#fce8e6")}
        ${kpi(counts.mid, "À suivre", "#8a4b00", "#fef7e0")}
        ${kpi(counts.low, "Infos", "#0b57d0", "#e8f0fe")}
        ${kpi(counts.total, "Total", "#146c2e", "#e6f4ea")}
      </tr></table>
    </td></tr>

    ${topUrgent.length ? `
    <!-- Priorités -->
    <tr><td style="padding:24px 32px 0;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        <tr><td style="padding:0 0 10px;font:500 16px/22px ${FONT};color:#b3261e;">&#9679;&nbsp; À traiter en priorité</td></tr>
        ${topUrgent.map(u => alertRow(u.item, true, u.label)).join("")}
        ${urgent.length > topUrgent.length ? `<tr><td style="font:400 12px/18px ${FONT};color:#5f6368;padding:0 0 4px;">+ ${urgent.length - topUrgent.length} autre${urgent.length - topUrgent.length > 1 ? "s" : ""} alerte${urgent.length - topUrgent.length > 1 ? "s" : ""} urgente${urgent.length - topUrgent.length > 1 ? "s" : ""} dans le détail ci-dessous.</td></tr>` : ""}
      </table>
    </td></tr>` : ""}

    <!-- Bouton -->
    <tr><td align="center" style="padding:24px 32px 8px;">
      <table role="presentation" cellpadding="0" cellspacing="0"><tr>
        <td style="background:#0b57d0;border-radius:20px;">
          <a href="${APP_URL}" target="_blank" style="display:inline-block;padding:11px 28px;font:500 14px/18px ${FONT};color:#ffffff;text-decoration:none;border-radius:20px;">Ouvrir ORCHESTRA</a>
        </td></tr></table>
    </td></tr>

    <!-- Sommaire -->
    <tr><td style="padding:20px 32px 0;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafd;border-radius:16px;">
        <tr><td style="padding:14px 18px 8px;">
          <div style="font:500 13px/18px ${FONT};color:#444746;margin-bottom:4px;">Par menu</div>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${summary}</table>
        </td></tr></table>
    </td></tr>

    <!-- Détail -->
    <tr><td style="padding:4px 32px 8px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${sections}</table>
    </td></tr>

    <!-- Pièce jointe -->
    <tr><td style="padding:12px 32px 28px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e3e3e3;border-radius:12px;">
        <tr>
          <td width="44" style="padding:12px 0 12px 14px;">
            <div style="width:32px;height:32px;border-radius:6px;background:#188038;color:#fff;font:700 14px/32px Arial,sans-serif;text-align:center;">X</div></td>
          <td style="padding:12px 14px;font:400 13px/19px ${FONT};color:#1f1f1f;">
            <b style="font-weight:500;">Fichier Excel joint</b><br>
            <span style="color:#5f6368;">Toutes les alertes du jour, avec une feuille par menu.</span></td>
        </tr></table>
    </td></tr>

    <!-- Pied -->
    <tr><td style="padding:18px 32px 24px;background:#f8fafd;border-top:1px solid #e3e3e3;">
      <div style="font:400 12px/18px ${FONT};color:#5f6368;">
        Généré par l'app <b style="font-weight:500;color:#444746;">ORCHESTRA</b> de <b style="font-weight:500;color:#444746;">Mahery ANDRIANANDRAINA</b>.<br>
        Ce rapport reprend les alertes visibles dans l'app au moment de l'envoi.
        Pour changer les destinataires ou les niveaux d'alerte : menu <b style="font-weight:500;">Actions › Rapport d'alertes</b>.
      </div>
      <div style="font:400 11px/16px ${FONT};color:#80868b;margin-top:10px;">© ${now.getFullYear()} ORCHESTRA · Socota Garments</div>
    </td></tr>

  </table>
</td></tr>
</table>
</body>
</html>`;
    }

    // ── Objet et expéditeur (professionnels) ──────────────────
    const SENDER_NAME = "ORCHESTRA – Rapport d'alertes";
    function buildSubject(counts) {
        const day = new Date().toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
        const n = `${counts.total} alerte${counts.total > 1 ? "s" : ""}`;
        const u = counts.high ? `, dont ${counts.high} urgente${counts.high > 1 ? "s" : ""}` : "";
        return `Rapport d'alertes ORCHESTRA du ${day} – ${n}${u}`;
    }

    // ── Envoyer l'email via GAS ───────────────────────────────
    async function sendAlertEmail(settings) {
        const gasUrl = window.GOOGLE_APPS_SCRIPT_URL;
        if (!gasUrl || gasUrl === "YOUR_WEB_APP_URL_HERE") {
            throw new Error("URL Google Apps Script non configurée.");
        }

        const alerts = collectFilteredAlerts(settings);
        const counts = countByUrgency(alerts);

        if (counts.total === 0) {
            typeof showToast === "function" &&
                showToast("Aucune alerte à envoyer ✓", "success");
            return { sent: false, total: 0 };
        }

        const xlsxBase64 = await buildXLSXBase64(alerts);
        const htmlBody   = buildEmailHTML(alerts);
        const today      = new Date().toISOString().slice(0, 10);
        const subject  = buildSubject(counts);
        const fileName = `ORCHESTRA_Rapport_alertes_${today}.xlsx`;

        const res = await fetch(gasUrl, {
            method:   "POST",
            headers:  { "Content-Type": "text/plain;charset=utf-8" },
            redirect: "follow",
            body: JSON.stringify({
                action:     "SEND_ALERT_EMAIL",
                recipient:  settings.recipient,
                subject,
                htmlBody,
                xlsxBase64,
                fileName,
                senderName: SENDER_NAME     // nom d'expéditeur affiché (à utiliser côté Apps Script)
            })
        });

        const json = await res.json();
        if (json.status !== "ok") throw new Error(json.message || "Erreur GAS");
        return { sent: true, total: counts.total, subject };
    }

    // ══════════════════════════════════════════════════════════
    //  FENÊTRE D'ENVOI — thème Google (même famille que les messages
    //  de l'assistance : bulle qui s'agrandit, voile 4 couleurs,
    //  contour animé)
    // ══════════════════════════════════════════════════════════
    const MAIL_SVG = "M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z";
    const LEVELS = [
        { id: "high", key: "includeHigh", label: "Urgentes",  desc: "Retards, blocages, dates dépassées", dot: "#d93025", bg: "#fce8e6", fg: "#b3261e" },
        { id: "mid",  key: "includeMid",  label: "À suivre",  desc: "À surveiller, envois en attente",    dot: "#f9ab00", bg: "#fef7e0", fg: "#8a4b00" },
        { id: "low",  key: "includeLow",  label: "Infos",     desc: "Suivi normal, prochains rendez-vous", dot: "#1a73e8", bg: "#e8f0fe", fg: "#0b57d0" }
    ];

    function refreshModalPreview() {
        const s = _getModalSettings();
        const c = countByUrgency(collectFilteredAlerts(s));
        LEVELS.forEach(l => document.querySelector(`.ma-lvl[data-l="${l.id}"]`)?.classList.toggle("on", !!s[l.key]));
        const sub = document.querySelector("#mail-alert-modal .modal-subtitle");
        if (sub) sub.textContent = c.total ? `${c.total} alerte${c.total > 1 ? "s" : ""}${c.high ? ` · ${c.high} urgente${c.high > 1 ? "s" : ""}` : ""}` : "Aucune alerte sélectionnée";
        const box = document.getElementById("mail-preview-count");
        if (box) box.innerHTML = c.total === 0
            ? `<div class="ma-sum-empty">Aucune alerte pour ces niveaux. Cochez au moins un niveau.</div>`
            : `<div class="ma-sum-row"><span class="ma-sum-k">Objet</span><span class="ma-sum-v">${escH(buildSubject(c))}</span></div>
               <div class="ma-sum-row"><span class="ma-sum-k">Contenu</span><span class="ma-sum-v"><b>${c.total}</b> alerte${c.total > 1 ? "s" : ""}${c.high ? ` · <b style="color:#b3261e">${c.high} urgente${c.high > 1 ? "s" : ""}</b>` : ""}</span></div>
               <div class="ma-sum-row"><span class="ma-sum-k">Pièce jointe</span><span class="ma-sum-v"><span class="ma-xls">X</span>ORCHESTRA_Rapport_alertes_${new Date().toISOString().slice(0, 10)}.xlsx</span></div>`;
        const send = document.getElementById("mail-send-btn");
        if (send) send.disabled = c.total === 0;
        const prev = document.getElementById("ma-prev");
        if (prev) prev.disabled = c.total === 0;
    }

    function _getModalSettings() {
        return {
            recipient:   (document.getElementById("mail-recipient")?.value || "").trim(),
            includeHigh: document.getElementById("filter-high")?.checked ?? true,
            includeMid:  document.getElementById("filter-mid")?.checked  ?? true,
            includeLow:  document.getElementById("filter-low")?.checked  ?? false
        };
    }

    // ── Aperçu de l'e-mail (nouvel onglet) ─────────────────────
    window._mailAlertPreview = function () {
        const a = collectFilteredAlerts(_getModalSettings());
        if (!countByUrgency(a).total) { typeof showToast === "function" && showToast("Aucune alerte pour ces filtres", "info"); return; }
        const w = window.open("", "_blank");
        if (!w) { typeof showToast === "function" && showToast("Autorisez les pop-ups pour voir l'aperçu", "error"); return; }
        w.document.open(); w.document.write(buildEmailHTML(a)); w.document.close();
    };
    window._mailAlertBuildHTML = s => buildEmailHTML(collectFilteredAlerts(s || getSettings()));

    function closeMailModal() {
        const ov = document.getElementById("mail-alert-modal");
        if (!ov) return;
        ov.classList.add("out"); ov.classList.remove("show");
        setTimeout(() => ov.remove(), 240);
        document.removeEventListener("keydown", _maKey);
    }
    window._mailAlertClose = closeMailModal;
    function _maKey(e) { if (e.key === "Escape" && !document.querySelector("#mail-alert-modal.sending")) closeMailModal(); }

    // ── Envoi ──────────────────────────────────────────────────
    window._mailAlertSend = async function () {
        const settings = _getModalSettings();
        const input = document.getElementById("mail-recipient");
        const emails = settings.recipient.split(/[,;\s]+/).filter(Boolean);
        const bad = emails.filter(e => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
        if (!emails.length || bad.length) {
            input?.classList.add("err");
            const h = document.getElementById("ma-rcpt-help");
            if (h) { h.textContent = !emails.length ? "Saisissez au moins une adresse e-mail." : `Adresse invalide : ${bad.join(", ")}`; h.classList.add("err"); }
            input?.focus();
            return;
        }
        settings.recipient = emails.join(", ");
        saveSettings(settings);

        const ov = document.getElementById("mail-alert-modal");
        const btn = document.getElementById("mail-send-btn");
        ov?.classList.add("sending");
        if (btn) { btn.disabled = true; btn.innerHTML = `<span class="ma-spin"></span>Envoi en cours…`; }
        const step = document.getElementById("ma-step");
        if (step) step.textContent = "Préparation du fichier Excel…";

        try {
            const result = await sendAlertEmail(settings);
            if (!result.sent) { closeMailModal(); return; }
            // État « envoyé »
            const card = ov?.querySelector(".ma-in");
            if (card) {
                card.innerHTML = `
                  <div class="ma-done">
                    <div class="ma-done-ic"><svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24"/><path d="M15 27l7 7 15-16"/></svg></div>
                    <div class="ma-title" style="text-align:center">Rapport envoyé</div>
                    <div class="ma-sub" style="text-align:center;margin-top:6px">${result.total} alerte${result.total > 1 ? "s" : ""} envoyée${result.total > 1 ? "s" : ""} à<br><b>${escH(settings.recipient)}</b></div>
                    <div class="ma-acts" style="justify-content:center"><button class="ma-btn fill" onclick="window._mailAlertClose()">Terminé</button></div>
                  </div>`;
            }
            ov?.classList.remove("sending");
            setTimeout(closeMailModal, 3500);
        } catch (err) {
            ov?.classList.remove("sending");
            if (step) step.textContent = "";
            if (btn) { btn.disabled = false; btn.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/></svg>Réessayer`; }
            const e = document.getElementById("ma-err");
            if (e) { e.textContent = "L'envoi a échoué : " + err.message; e.style.display = "block"; }
        }
    };

    // ── Ouvrir la fenêtre ─────────────────────────────────────
    function openMailModal() {
        document.getElementById("mail-alert-modal")?.remove();
        injectStyles();
        const settings = getSettings();
        const all = countByUrgency(collectFilteredAlerts({ includeHigh: true, includeMid: true, includeLow: true }));
        const gid = "mag" + Date.now();

        const ov = document.createElement("div");
        ov.id = "mail-alert-modal";
        ov.className = "ma-ov";
        ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-label", "Rapport d'alertes par e-mail");
        ov.innerHTML = `
          <div class="ma-box">
            <div class="ma-bg"></div>
            <div class="ma-wash"></div>
            <div class="ma-spark"><svg viewBox="0 0 24 24"><path d="${MAIL_SVG}" fill="#fff"/></svg></div>
            <div class="ma-in">
              <div class="ma-head ma-l" style="animation-delay:.05s">
                <div class="ma-ic"><svg viewBox="0 0 24 24"><defs><linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stop-color="#4285F4"/><stop offset=".4" stop-color="#EA4335"/><stop offset=".7" stop-color="#FBBC05"/><stop offset="1" stop-color="#34A853"/></linearGradient></defs>
                  <path d="${MAIL_SVG}" fill="url(#${gid})"/></svg></div>
                <div style="flex:1;min-width:0">
                  <div class="ma-title">Rapport d'alertes par e-mail</div>
                  <div class="ma-sub modal-subtitle"></div>
                </div>
                <button class="ma-x" onclick="window._mailAlertClose()" aria-label="Fermer"><svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg></button>
              </div>

              <div class="ma-l" style="animation-delay:.12s">
                <label class="ma-lbl" for="mail-recipient">Destinataires</label>
                <input id="mail-recipient" class="ma-in-f" type="text" autocomplete="email" placeholder="prenom.nom@socota.com, autre@socota.com" value="${escH(settings.recipient)}">
                <div class="ma-help" id="ma-rcpt-help">Séparez plusieurs adresses par une virgule.</div>
              </div>

              <div class="ma-l" style="animation-delay:.2s">
                <div class="ma-lbl">Alertes à inclure</div>
                <div class="ma-lvls">
                  ${LEVELS.map(l => `
                  <label class="ma-lvl ${settings[l.key] ? "on" : ""}" data-l="${l.id}" style="--d:${l.dot};--b:${l.bg};--f:${l.fg}">
                    <input type="checkbox" id="filter-${l.id}" ${settings[l.key] ? "checked" : ""} onchange="refreshMailPreview()">
                    <span class="ma-lvl-top"><span class="ma-dot"></span><span class="ma-lvl-n">${all[l.id]}</span><span class="ma-chk"><svg viewBox="0 0 24 24"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg></span></span>
                    <span class="ma-lvl-t">${l.label}</span>
                    <span class="ma-lvl-d">${l.desc}</span>
                  </label>`).join("")}
                </div>
              </div>

              <div class="ma-sum ma-l" id="mail-preview-count" style="animation-delay:.28s"></div>
              <div class="ma-err" id="ma-err"></div>

              <div class="ma-acts ma-l" style="animation-delay:.34s">
                <button class="ma-btn text" id="ma-prev" onclick="window._mailAlertPreview()" title="Voir l'e-mail tel qu'il sera reçu">
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17a5 5 0 110-10 5 5 0 010 10zm0-8a3 3 0 100 6 3 3 0 000-6z"/></svg>Aperçu</button>
                <span style="flex:1"></span>
                <span class="ma-step" id="ma-step"></span>
                <button class="ma-btn text" onclick="window._mailAlertClose()">Annuler</button>
                <button class="ma-btn fill" id="mail-send-btn" onclick="window._mailAlertSend()">
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/></svg>Envoyer</button>
              </div>
            </div>
          </div>`;
        document.body.appendChild(ov);
        refreshModalPreview();
        const inp = ov.querySelector("#mail-recipient");
        inp.addEventListener("input", () => { inp.classList.remove("err"); const h = document.getElementById("ma-rcpt-help"); h.classList.remove("err"); h.textContent = "Séparez plusieurs adresses par une virgule."; });
        inp.addEventListener("keydown", e => { if (e.key === "Enter") window._mailAlertSend(); });
        ov.addEventListener("mousedown", e => { if (e.target === ov && !ov.classList.contains("sending")) closeMailModal(); });
        document.addEventListener("keydown", _maKey);

        // Animation : bulle aux couleurs Google → fenêtre
        const box = ov.querySelector(".ma-box"), inner = ov.querySelector(".ma-in");
        requestAnimationFrame(() => { ov.classList.add("show"); box.classList.add("pop"); });
        setTimeout(() => {
            box.classList.remove("pop"); box.classList.add("open");
            box.style.width = inner.offsetWidth + "px";
            box.style.height = inner.offsetHeight + "px";
            box.style.borderRadius = "28px";
            setTimeout(() => { box.style.height = "auto"; inp.focus(); }, 600);
        }, 750);
    }

    window.refreshMailPreview = refreshModalPreview;

    // ── Injecter le bouton dans le header ─────────────────────
    function injectStyles() {
        if (document.getElementById("mail-alert-styles")) return;
        const s = document.createElement("style");
        s.id = "mail-alert-styles";
        s.textContent = `
        @property --ma-a{syntax:"<angle>";inherits:false;initial-value:0deg;}
        .ma-ov{position:fixed;inset:0;z-index:12500;display:flex;align-items:center;justify-content:center;padding:16px;
            background:rgba(32,33,36,0);transition:background .3s;font-family:'Google Sans',Roboto,Arial,sans-serif;color:#1f1f1f;}
        .ma-ov.show{background:rgba(32,33,36,.42);} .ma-ov.out{background:rgba(32,33,36,0);}
        .ma-box{position:relative;isolation:isolate;width:72px;height:72px;border-radius:36px;overflow:hidden;background:#fff;
            box-shadow:0 12px 40px rgba(66,133,244,.25),0 4px 14px rgba(0,0,0,.18);transform:scale(0);opacity:0;max-height:calc(100vh - 32px);
            transition:width .55s cubic-bezier(.3,1.25,.5,1),height .55s cubic-bezier(.3,1.25,.5,1),border-radius .5s,transform .25s,opacity .25s;}
        .ma-box.pop{animation:maPop .45s cubic-bezier(.2,1.6,.4,1) forwards;}
        @keyframes maPop{0%{transform:scale(0) rotate(-30deg);opacity:0}100%{transform:none;opacity:1}}
        .ma-box.open{transform:none;opacity:1;overflow:auto;}
        .ma-ov.out .ma-box{transform:scale(.92);opacity:0;transition:transform .2s ease-in,opacity .2s ease-in;}
        .ma-bg{position:absolute;left:50%;top:36px;width:160px;height:160px;margin:-80px 0 0 -80px;z-index:-1;border-radius:50%;
            background:conic-gradient(#4285F4,#EA4335,#FBBC05,#34A853,#4285F4);filter:blur(6px);animation:maRot 1.4s linear infinite;transition:opacity .35s;}
        @keyframes maRot{to{transform:rotate(360deg)}}
        .ma-box.open .ma-bg{opacity:0;animation:none;}
        .ma-wash{position:absolute;inset:0;z-index:-1;opacity:0;transition:opacity .5s .15s;background:
            radial-gradient(120% 55% at 0% 0%,rgba(66,133,244,.14),transparent 60%),radial-gradient(90% 45% at 100% 0%,rgba(234,67,53,.08),transparent 60%),
            radial-gradient(90% 55% at 100% 100%,rgba(251,188,5,.11),transparent 60%),radial-gradient(100% 55% at 0% 100%,rgba(52,168,83,.10),transparent 60%),#fff;}
        .ma-box.open .ma-wash{opacity:1;}
        .ma-box::after{content:"";position:absolute;inset:0;border-radius:inherit;padding:2px;pointer-events:none;z-index:3;opacity:0;
            background:conic-gradient(from var(--ma-a),#4285F4,#EA4335,#FBBC05,#34A853,#4285F4);
            -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;
            mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0);animation:maBorder 4s linear infinite;transition:opacity .5s .2s;}
        .ma-box.open::after{opacity:1;}
        @keyframes maBorder{to{--ma-a:360deg}}
        .ma-spark{position:absolute;left:18px;top:18px;width:36px;height:36px;transition:opacity .25s,transform .3s;}
        .ma-spark svg{width:100%;height:100%;filter:drop-shadow(0 1px 2px rgba(0,0,0,.2));animation:maBob 1s ease-in-out infinite;}
        @keyframes maBob{50%{transform:translateY(-3px) rotate(-8deg)}}
        .ma-box.open .ma-spark{opacity:0;transform:scale(.3);}
        .ma-in{width:min(520px,calc(100vw - 32px));padding:22px 24px 20px;box-sizing:border-box;opacity:0;transition:opacity .2s .15s;}
        .ma-box.open .ma-in{opacity:1;}
        .ma-l{opacity:0;transform:translateY(8px);}
        .ma-box.open .ma-l{animation:maLine .4s cubic-bezier(.2,.9,.3,1) forwards;}
        @keyframes maLine{to{opacity:1;transform:none}}
        .ma-head{display:flex;align-items:center;gap:14px;margin-bottom:18px;}
        .ma-ic{width:48px;height:48px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(60,64,67,.22);display:flex;align-items:center;justify-content:center;flex-shrink:0;}
        .ma-ic svg{width:26px;height:26px;}
        .ma-title{font-size:20px;line-height:28px;font-weight:400;}
        .ma-sub{font-size:13px;color:#5f6368;}
        .ma-x{width:40px;height:40px;border-radius:50%;border:none;background:none;color:#444746;cursor:pointer;display:flex;align-items:center;justify-content:center;flex-shrink:0;}
        .ma-x:hover{background:rgba(68,71,70,.08);}
        .ma-lbl{display:block;font-size:12px;font-weight:500;color:#444746;margin:0 0 8px;}
        .ma-in-f{width:100%;box-sizing:border-box;height:44px;border-radius:8px;border:1px solid #c4c7c5;background:rgba(255,255,255,.9);padding:0 14px;font:400 14px Roboto,Arial,sans-serif;color:#1f1f1f;outline:none;}
        .ma-in-f:focus{border-color:#0b57d0;box-shadow:0 0 0 1px #0b57d0;}
        .ma-in-f.err{border-color:#d93025;box-shadow:0 0 0 1px #d93025;}
        .ma-help{font-size:12px;color:#5f6368;margin:6px 0 18px 4px;} .ma-help.err{color:#b3261e;}
        .ma-lvls{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:16px;}
        .ma-lvl{position:relative;display:flex;flex-direction:column;gap:2px;padding:12px;border-radius:16px;border:1px solid #c4c7c5;background:rgba(255,255,255,.85);cursor:pointer;transition:background .15s,border-color .15s,box-shadow .15s;}
        .ma-lvl:hover{box-shadow:0 1px 3px rgba(60,64,67,.2);}
        .ma-lvl input{position:absolute;opacity:0;pointer-events:none;}
        .ma-lvl.on{background:var(--b);border-color:transparent;}
        .ma-lvl-top{display:flex;align-items:center;gap:8px;}
        .ma-dot{width:10px;height:10px;border-radius:50%;background:var(--d);}
        .ma-lvl-n{font-size:22px;line-height:28px;color:var(--f);flex:1;}
        .ma-chk{width:20px;height:20px;border-radius:50%;border:2px solid #747775;display:flex;align-items:center;justify-content:center;box-sizing:border-box;}
        .ma-chk svg{width:14px;height:14px;fill:#fff;opacity:0;}
        .ma-lvl.on .ma-chk{background:var(--f);border-color:var(--f);} .ma-lvl.on .ma-chk svg{opacity:1;}
        .ma-lvl-t{font-size:14px;font-weight:500;color:#1f1f1f;}
        .ma-lvl-d{font-size:11.5px;line-height:15px;color:#5f6368;}
        .ma-sum{background:rgba(255,255,255,.8);border:1px solid rgba(66,133,244,.2);border-radius:16px;padding:10px 14px;display:flex;flex-direction:column;gap:6px;}
        .ma-sum-row{display:flex;gap:12px;font-size:13px;line-height:18px;}
        .ma-sum-k{width:84px;flex-shrink:0;color:#5f6368;} .ma-sum-v{flex:1;min-width:0;color:#1f1f1f;word-break:break-word;}
        .ma-sum-v b{font-weight:500;}
        .ma-sum-empty{font-size:13px;color:#8a4b00;}
        .ma-xls{display:inline-block;width:16px;height:16px;border-radius:3px;background:#188038;color:#fff;font:700 10px/16px Arial;text-align:center;margin-right:6px;vertical-align:-3px;}
        .ma-err{display:none;margin-top:10px;background:#fce8e6;color:#b3261e;border-radius:12px;padding:10px 14px;font-size:13px;}
        .ma-acts{display:flex;align-items:center;gap:8px;margin-top:18px;}
        .ma-step{font-size:12px;color:#5f6368;}
        .ma-btn{display:inline-flex;align-items:center;gap:8px;height:40px;padding:0 22px;border-radius:20px;border:none;cursor:pointer;font:500 14px 'Google Sans',Roboto,Arial,sans-serif;transition:background .15s,box-shadow .15s;}
        .ma-btn.fill{background:#0b57d0;color:#fff;} .ma-btn.fill:hover{box-shadow:0 1px 3px rgba(60,64,67,.3),0 4px 8px 3px rgba(60,64,67,.15);}
        .ma-btn.text{background:none;color:#0b57d0;padding:0 14px;} .ma-btn.text:hover{background:rgba(11,87,208,.08);}
        .ma-btn:disabled{opacity:.45;cursor:default;box-shadow:none!important;}
        .ma-spin{width:16px;height:16px;border-radius:50%;border:2px solid rgba(255,255,255,.4);border-top-color:#fff;animation:ma-spin .7s linear infinite;}
        @keyframes ma-spin { to { transform: rotate(360deg); } }
        .ma-done{padding:10px 0 4px;animation:maLine .4s forwards;}
        .ma-done-ic{width:72px;height:72px;margin:0 auto 14px;}
        .ma-done-ic svg{width:72px;height:72px;fill:none;stroke-width:3;stroke-linecap:round;stroke-linejoin:round;}
        .ma-done-ic circle{stroke:#34A853;stroke-dasharray:151;stroke-dashoffset:151;animation:maDraw .5s ease-out forwards;fill:#e6f4ea;}
        .ma-done-ic path{stroke:#188038;stroke-dasharray:40;stroke-dashoffset:40;animation:maDraw .35s .4s ease-out forwards;}
        @keyframes maDraw{to{stroke-dashoffset:0}}
        @media (max-width:520px){.ma-lvls{grid-template-columns:1fr}.ma-lvl{flex-direction:row;align-items:center;gap:10px}.ma-lvl-d{display:none}}
        @media (prefers-reduced-motion:reduce){.ma-box,.ma-box *,.ma-box::after{animation:none!important;transition:none!important}.ma-l{opacity:1;transform:none}}
        `;
        document.head.appendChild(s);
    }

    // Exposer pour le menu Actions
    window._maOpenMailModal = openMailModal;

    function injectHeaderButton() { /* intégré au menu Actions de style-components.js */ }

    // ── Init ──────────────────────────────────────────────────
    function init() {
        injectStyles();
        const tryInject = () => {
            if (document.querySelector(".header-right")) {
                injectHeaderButton();
            } else {
                setTimeout(tryInject, 300);
            }
        };
        tryInject();
        console.log("[AW27] Mail Alerts ✓");
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        setTimeout(init, 800);
    }

})();
