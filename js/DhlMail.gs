// ============================================================
// ORCHESTRA – Suivi DHL par lecture des e-mails (sans API DHL)
// ============================================================
//
// Principe :
//   1. On lit tous les numéros AWB de l'app (colonne « AWB » de chaque feuille).
//   2. On cherche dans Gmail les e-mails DHL des 60 derniers jours.
//   3. Si un e-mail cite un de ces AWB, on en déduit le statut
//      (Expédié, En transit, Douane, En cours de livraison, Livré, Problème…).
//   4. Le résultat est rangé dans la feuille cachée « _dhl_tracking »
//      (le « _ » au début = elle n'apparaît pas comme menu dans l'app).
//
// Installation (une seule fois) :
//   a. Ajouter ce fichier au projet Apps Script (Fichier + > Script > « DhlMail »).
//   b. Dans Code.gs, dans doPost, juste après la ligne
//        const action = payload.action || "";
//      ajouter :
//        const dhl = handleDhlAction_(action, payload); if (dhl) return dhl;
//   c. Choisir la fonction « dhlInstall » en haut et cliquer « Exécuter ».
//      Google demande l'accès à Gmail : accepter. (Crée la mise à jour
//      automatique toutes les heures et fait une première lecture.)
//   d. Déployer > Gérer les déploiements > crayon > Version : « Nouvelle version »
//      > Déployer. (L'URL de l'app ne change pas.)
//
// Les e-mails DHL doivent arriver dans le Gmail du compte qui possède ce
// script. S'ils arrivent dans Outlook, créer une règle Outlook qui les
// transfère (ou les redirige) vers ce Gmail.
// ============================================================

const DHL_CFG = {
  SHEET: "_dhl_tracking",
  // Quels e-mails lire : tout e-mail qui parle de DHL (y compris ceux
  // transférés depuis Outlook, dont l'expéditeur n'est plus DHL).
  // Seuls ceux qui citent un AWB de l'app sont pris en compte.
  QUERY: "dhl newer_than:60d",
  MAX_THREADS: 300,
  MAX_EVENTS: 10
};

// ── Point d'entrée appelé par doPost ───────────────────────────
function handleDhlAction_(action, payload) {
  if (action === "GET_DHL_STATUS") return dhlJson_({ status: "ok", data: dhlReadAll_(), syncedAt: dhlLastSync_() });
  if (action === "GET_DHL_REFRESH") {
    // Actualisation demandée depuis l'app — au plus une fois toutes les 5 minutes
    const last = dhlLastSync_();
    if (!last || Date.now() - new Date(last).getTime() > 5 * 60 * 1000) dhlMailSync();
    return dhlJson_({ status: "ok", data: dhlReadAll_(), syncedAt: dhlLastSync_() });
  }
  return null;
}
function dhlJson_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

// ── Installation : déclencheur toutes les heures + 1re lecture ─
function dhlInstall() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === "dhlMailSync") ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger("dhlMailSync").timeBased().everyHours(1).create();
  dhlMailSync();
  Logger.log("Suivi DHL installé. " + dhlReadAll_().length + " AWB avec un statut trouvé.");
}

// ── Lecture des e-mails ────────────────────────────────────────
function dhlMailSync() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return;
  try {
    const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    const known = dhlKnownAwbs_(ss);            // { "4512398760": true, ... }
    if (!Object.keys(known).length) { dhlSetLastSync_(); return; }

    const store = {};                            // awb -> objet statut
    dhlReadAll_().forEach(function (r) { store[r.awb] = r; });

    const threads = GmailApp.search(DHL_CFG.QUERY, 0, DHL_CFG.MAX_THREADS);
    const msgsByThread = GmailApp.getMessagesForThreads(threads);

    msgsByThread.forEach(function (msgs, ti) {
      msgs.forEach(function (m) {
        const subject = m.getSubject() || "";
        const body = (m.getPlainBody() || "").slice(0, 20000);
        const text = subject + "\n" + body;
        const found = dhlAwbsIn_(text, known);
        if (!found.length) return;

        const cls = dhlClassify_(text);
        const at = m.getDate().toISOString();
        const eta = dhlFindEta_(text);
        const ev = { at: at, code: cls.code, label: cls.label, subject: subject.slice(0, 140) };

        found.forEach(function (awb) {
          const r = store[awb] || { awb: awb, code: "", label: "", at: "", eta: "", events: [], thread: "" };
          if (!r.events.some(function (e) { return e.at === ev.at && e.subject === ev.subject; })) r.events.push(ev);
          r.events.sort(function (a, b) { return a.at < b.at ? 1 : -1; });
          r.events = r.events.slice(0, DHL_CFG.MAX_EVENTS);
          // Statut actuel = e-mail le plus récent ; « Livré » reste définitif
          const delivered = r.events.filter(function (e) { return e.code === "delivered"; })[0];
          const cur = delivered || r.events[0];
          r.code = cur.code; r.label = cur.label; r.at = cur.at;
          if (eta && (!r.eta || at >= (r.etaFrom || ""))) { r.eta = eta; r.etaFrom = at; }
          if (ev.at === cur.at) r.thread = threads[ti].getId();
          store[awb] = r;
        });
      });
    });

    dhlWriteAll_(ss, Object.keys(store).map(function (k) { return store[k]; }));
    dhlSetLastSync_();
  } finally {
    lock.releaseLock();
  }
}

// Tous les AWB présents dans les feuilles de l'app (colonne « AWB »)
function dhlKnownAwbs_(ss) {
  const set = {};
  ss.getSheets().forEach(function (sh) {
    if (sh.getName().charAt(0) === "_" || sh.getLastRow() < 2) return;
    const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    head.forEach(function (h, i) {
      if (!/^\s*awb\b/i.test(String(h))) return;
      sh.getRange(2, i + 1, sh.getLastRow() - 1, 1).getDisplayValues().forEach(function (row) {
        (String(row[0]).match(/[A-Z]{0,4}\d[\dA-Z]{7,24}/gi) || []).forEach(function (n) {
          if ((n.match(/\d/g) || []).length >= 8) set[n.toUpperCase()] = true;
        });
      });
    });
  });
  return set;
}

// AWB connus cités dans le texte (aussi écrits avec des espaces : « 45 1239 8760 »)
function dhlAwbsIn_(text, known) {
  const out = {};
  const up = text.toUpperCase();
  const compact = up.replace(/(\d)[  -](?=\d)/g, "$1");
  Object.keys(known).forEach(function (awb) {
    if (up.indexOf(awb) >= 0 || compact.indexOf(awb) >= 0) out[awb] = true;
  });
  return Object.keys(out);
}

// Statut d'après le texte de l'e-mail (français + anglais)
function dhlClassify_(t) {
  const s = t.toLowerCase();
  if (/(a été|ont été|est) livr|has been delivered|was delivered|delivery (is )?complete|livraison effectuée|signed for by|remis au destinataire/.test(s))
    return { code: "delivered", label: "Livré" };
  if (/(droits|taxes|duties|duty).{0,60}(payer|paiement|pay|payment)|pay(er)? (les )?(droits|taxes)|documents? (requis|manquant|required|missing)|action (requise|required)|adresse (incorrecte|incomplète)|incorrect address|delivery (attempt )?failed|échec de (la )?livraison|tentative de livraison|retenu|on hold|held at/.test(s))
    return { code: "issue", label: "Action requise" };
  if (/out for delivery|en cours de livraison|en tournée de livraison|with (our )?courier for delivery|sera livré aujourd'hui|arrive today|arrives today/.test(s))
    return { code: "out", label: "En cours de livraison" };
  if (/dédouan|douane|customs|clearance/.test(s))
    return { code: "customs", label: "En douane" };
  if (/retard|delay|exception/.test(s))
    return { code: "issue", label: "Retard signalé" };
  if (/livraison prévue|date de livraison|scheduled (for )?delivery|estimated delivery|expected delivery|is on (its|the) way|en route|en transit|in transit|arrived at|arrivé à|departed|a quitté/.test(s))
    return { code: "transit", label: "En transit" };
  if (/expédi|shipped|picked up|collecté|pris en charge|enlèvement|is coming|arrive bientôt|on demand delivery/.test(s))
    return { code: "shipped", label: "Expédié" };
  return { code: "info", label: "Notification DHL" };
}

// Date de livraison prévue citée dans l'e-mail (si on la trouve)
function dhlFindEta_(t) {
  const MOIS = { janvier: 1, "février": 2, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, "août": 8, aout: 8, septembre: 9, octobre: 10, novembre: 11, "décembre": 12, decembre: 12,
                 january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
                 jan: 1, feb: 2, "févr": 2, mar: 3, apr: 4, avr: 4, jun: 6, jul: 7, juil: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12, "déc": 12 };
  const m = t.match(/(livraison prévue|date de livraison( prévue| estimée)?|livré le|scheduled delivery|estimated delivery|expected delivery|delivery date|will be delivered)[^\n]{0,120}/i);
  if (!m) return "";
  const z = m[0].toLowerCase();
  let d, mo, y;
  let r = z.match(/(\d{1,2})[\/.](\d{1,2})[\/.](\d{2,4})/);
  if (r) { d = +r[1]; mo = +r[2]; y = +r[3]; }
  if (!r) { r = z.match(/(\d{4})-(\d{2})-(\d{2})/); if (r) { y = +r[1]; mo = +r[2]; d = +r[3]; } }
  if (!r) { r = z.match(/(\d{1,2})(?:er)?\s+([a-zéû]{3,9})\.?\s*(\d{4})?/); if (r && MOIS[r[2]]) { d = +r[1]; mo = MOIS[r[2]]; y = r[3] ? +r[3] : 0; } else r = null; }
  if (!r) { r = z.match(/([a-z]{3,9})\.?\s+(\d{1,2}),?\s*(\d{4})?/); if (r && MOIS[r[1]]) { mo = MOIS[r[1]]; d = +r[2]; y = r[3] ? +r[3] : 0; } else r = null; }
  if (!r || !d || !mo || mo > 12 || d > 31) return "";
  if (!y) y = new Date().getFullYear();
  if (y < 100) y += 2000;
  return y + "-" + ("0" + mo).slice(-2) + "-" + ("0" + d).slice(-2);
}

// ── Stockage dans la feuille cachée ────────────────────────────
function dhlSheet_(ss) {
  let sh = ss.getSheetByName(DHL_CFG.SHEET);
  if (!sh) {
    sh = ss.insertSheet(DHL_CFG.SHEET);
    sh.getRange(1, 1, 1, 8).setValues([["AWB", "Code", "Statut", "Date statut", "Livraison prévue", "Historique (JSON)", "Fil Gmail", "Lu de"]]);
    sh.setFrozenRows(1);
    sh.hideSheet();
  }
  return sh;
}
function dhlReadAll_() {
  const sh = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(DHL_CFG.SHEET);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, 8).getValues().map(function (v) {
    let ev = []; try { ev = JSON.parse(v[5] || "[]"); } catch (e) {}
    return { awb: String(v[0]), code: v[1], label: v[2], at: v[3] instanceof Date ? v[3].toISOString() : String(v[3] || ""),
             eta: v[4] instanceof Date ? Utilities.formatDate(v[4], "GMT", "yyyy-MM-dd") : String(v[4] || ""),
             events: ev, thread: String(v[6] || ""), etaFrom: String(v[7] || "") };
  }).filter(function (r) { return r.awb; });
}
function dhlWriteAll_(ss, rows) {
  const sh = dhlSheet_(ss);
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 8).clearContent();
  if (!rows.length) return;
  sh.getRange(2, 1, rows.length, 8).setNumberFormat("@").setValues(rows.map(function (r) {
    return [r.awb, r.code, r.label, r.at, r.eta || "", JSON.stringify(r.events || []), r.thread || "", r.etaFrom || ""];
  }));
}
function dhlLastSync_() { return PropertiesService.getScriptProperties().getProperty("DHL_LAST_SYNC") || ""; }
function dhlSetLastSync_() { PropertiesService.getScriptProperties().setProperty("DHL_LAST_SYNC", new Date().toISOString()); }
