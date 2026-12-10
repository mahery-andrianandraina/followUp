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
        const urgStr     = counts.high > 0
            ? `${counts.high} urgente${counts.high > 1 ? "s" : ""} sur `
            : "";
        const dayFR    = new Date().toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" });
        const subject  = `ORCHESTRA · ${counts.high ? urgStr : ""}${counts.total} alerte${counts.total > 1 ? "s" : ""} · Point du ${dayFR}`;
        const fileName = `AW27_Alertes_${today}.xlsx`;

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
                fileName
            })
        });

        const json = await res.json();
        if (json.status !== "ok") throw new Error(json.message || "Erreur GAS");
        return { sent: true, total: counts.total, subject };
    }

    // ── Mettre à jour le compteur live dans la modal ──────────
    function refreshModalPreview() {
        const s = _getModalSettings();
        const a = collectFilteredAlerts(s);
        const c = countByUrgency(a);
        const previewEl  = document.getElementById("mail-preview-count");
        const subtitleEl = document.querySelector("#mail-alert-modal .modal-subtitle");
        if (previewEl) {
            previewEl.innerHTML = c.total === 0
                ? `<em>Aucune alerte pour les filtres sélectionnés.</em>`
                : `📊 <strong>${c.total}</strong> alerte${c.total > 1 ? "s" : ""} dans le rapport` +
                  (c.high > 0 ? ` · <span style="color:#991b1b;font-weight:600;">${c.high} urgente${c.high > 1 ? "s" : ""}</span>` : "") +
                  ` · fichier Excel joint automatiquement`;
        }
        if (subtitleEl) {
            subtitleEl.textContent = c.total === 0
                ? "Aucune alerte sélectionnée"
                : `${c.total} alerte${c.total > 1 ? "s" : ""}` +
                  (c.high > 0 ? ` · ${c.high} urgente${c.high > 1 ? "s" : ""}` : "");
        }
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

    // ── Exposé globalement pour les onclick inline ────────────
    window._mailAlertSend = async function() {
        const settings = _getModalSettings();
        if (!settings.recipient) {
            typeof showToast === "function" &&
                showToast("Entrez au moins un destinataire.", "error");
            document.getElementById("mail-recipient")?.focus();
            return;
        }

        saveSettings(settings);

        const btn = document.getElementById("mail-send-btn");
        if (btn) {
            btn.disabled = true;
            btn.innerHTML =
                `<span style="display:inline-block;animation:ma-spin .7s linear infinite">⏳</span>` +
                ` Envoi en cours…`;
        }
        typeof showToast === "function" &&
            showToast("Génération du rapport Excel…", "info", 15000);

        try {
            const result = await sendAlertEmail(settings);
            document.getElementById("mail-alert-modal")?.remove();
            if (result.sent) {
                typeof showToast === "function" &&
                    showToast(
                        `✅ Rapport envoyé à ${settings.recipient} (${result.total} alertes)`,
                        "success", 6000
                    );
            }
        } catch(err) {
            if (btn) {
                btn.disabled = false;
                btn.innerHTML =
                    `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="13" height="13">` +
                    `<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/></svg>` +
                    ` Réessayer`;
            }
            typeof showToast === "function" &&
                showToast("Erreur envoi : " + err.message, "error");
        }
    };

    // ── Ouvrir la modal ───────────────────────────────────────
    function openMailModal() {
        document.getElementById("mail-alert-modal")?.remove();

        const settings = getSettings();
        const alerts   = collectFilteredAlerts(settings);
        const counts   = countByUrgency(alerts);

        const modal = document.createElement("div");
        modal.id = "mail-alert-modal";
        modal.className = "modal-overlay";
        modal.innerHTML = `
        <div class="modal" style="max-width:480px;">
            <div class="modal-header">
                <div>
                    <div class="modal-title">
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"
                            stroke="currentColor" width="17" height="17"
                            style="vertical-align:middle;margin-right:6px;">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                                d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/>
                        </svg>
                        Rapport d'alertes par email
                    </div>
                    <div class="modal-subtitle">
                        ${counts.total} alerte${counts.total > 1 ? "s" : ""}
                        ${counts.high > 0 ? `· ${counts.high} urgente${counts.high > 1 ? "s" : ""}` : ""}
                    </div>
                </div>
                <button class="btn-close"
                    onclick="document.getElementById('mail-alert-modal').remove()">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"
                        stroke="currentColor">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                            d="M6 18L18 6M6 6l12 12"/>
                    </svg>
                </button>
            </div>
            <div class="modal-body" style="padding:1.25rem 1.5rem;display:flex;flex-direction:column;gap:16px;">

                <div>
                    <label class="form-label" style="margin-bottom:5px;">
                        Destinataire(s) <span style="color:var(--danger,#dc2626)">*</span>
                    </label>
                    <input id="mail-recipient" class="form-input" type="email"
                        placeholder="email@example.com, autre@example.com"
                        value="${settings.recipient}"
                        style="width:100%;box-sizing:border-box;"/>
                    <div style="font-size:11px;color:#9ca3af;margin-top:4px;">
                        Séparer plusieurs destinataires par une virgule.
                    </div>
                </div>

                <div>
                    <label class="form-label" style="margin-bottom:8px;">
                        Alertes à inclure dans le rapport
                    </label>
                    <div style="display:flex;flex-direction:column;gap:8px;">
                        <label style="display:flex;align-items:center;gap:9px;cursor:pointer;font-size:13px;">
                            <input type="checkbox" id="filter-high"
                                ${settings.includeHigh ? "checked" : ""}
                                onchange="refreshMailPreview()"/>
                            <span style="display:inline-flex;align-items:center;gap:6px;">
                                <span style="width:9px;height:9px;border-radius:50%;
                                    background:#ef4444;display:inline-block;flex-shrink:0;"></span>
                                <strong>Urgentes</strong> — retards, bloqués, dépassements
                            </span>
                        </label>
                        <label style="display:flex;align-items:center;gap:9px;cursor:pointer;font-size:13px;">
                            <input type="checkbox" id="filter-mid"
                                ${settings.includeMid ? "checked" : ""}
                                onchange="refreshMailPreview()"/>
                            <span style="display:inline-flex;align-items:center;gap:6px;">
                                <span style="width:9px;height:9px;border-radius:50%;
                                    background:#f59e0b;display:inline-block;flex-shrink:0;"></span>
                                <strong>Moyennes</strong> — à surveiller, envois en attente
                            </span>
                        </label>
                        <label style="display:flex;align-items:center;gap:9px;cursor:pointer;font-size:13px;">
                            <input type="checkbox" id="filter-low"
                                ${settings.includeLow ? "checked" : ""}
                                onchange="refreshMailPreview()"/>
                            <span style="display:inline-flex;align-items:center;gap:6px;">
                                <span style="width:9px;height:9px;border-radius:50%;
                                    background:#3b82f6;display:inline-block;flex-shrink:0;"></span>
                                <strong>Informations</strong> — suivi normal, prochains RDV
                            </span>
                        </label>
                    </div>
                </div>

                <div id="mail-preview-count"
                    style="background:#f0f6ff;border:1px solid #cce0f5;
                    border-radius:8px;padding:11px 14px;font-size:12px;color:#1a5296;
                    line-height:1.5;">
                    📊 <strong>${counts.total}</strong> alerte${counts.total > 1 ? "s" : ""} dans le rapport
                    ${counts.high > 0 ? `· <span style="color:#991b1b;font-weight:600;">${counts.high} urgente${counts.high > 1 ? "s" : ""}</span>` : ""}
                    · fichier Excel joint automatiquement
                </div>

                <div style="display:flex;gap:8px;justify-content:flex-end;padding-top:4px;">
                    <button class="btn btn-ghost" onclick="window._mailAlertPreview()" title="Voir l'e-mail tel qu'il sera reçu">
                        Aperçu
                    </button>
                    <button class="btn btn-ghost"
                        onclick="document.getElementById('mail-alert-modal').remove()">
                        Annuler
                    </button>
                    <button class="btn btn-primary" id="mail-send-btn"
                        onclick="window._mailAlertSend()">
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"
                            stroke="currentColor" width="13" height="13">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                                d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/>
                        </svg>
                        Envoyer le rapport
                    </button>
                </div>
            </div>
        </div>`;

        document.body.appendChild(modal);
        requestAnimationFrame(() => modal.classList.add("open"));
    }

    window.refreshMailPreview = refreshModalPreview;

    // ── Injecter le bouton dans le header ─────────────────────
    function injectStyles() {
        if (document.getElementById("mail-alert-styles")) return;
        const s = document.createElement("style");
        s.id = "mail-alert-styles";
        s.textContent = `
        @keyframes ma-spin { to { transform: rotate(360deg); } }
        #btn-mail-alerts {
            display: flex; align-items: center; justify-content: center;
            width: 34px; height: 34px; border-radius: 50%; padding: 0;
            background: var(--surface-1, #f3f4f6);
            border: 1px solid var(--border, #e5e7eb);
            cursor: pointer;
            transition: background .15s;
        }
        #btn-mail-alerts:hover {
            background: var(--surface-0, #e8f0fe);
        }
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
