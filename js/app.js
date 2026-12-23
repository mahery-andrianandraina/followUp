// ============================================================
// AW27 CHECKERS – Dashboard JavaScript
// ============================================================

// GOOGLE_APPS_SCRIPT_URL est maintenant dynamique — défini depuis
// window.currentUser.gasUrl après authentification Firebase.
// Ne pas modifier cette constante directement.
let GOOGLE_APPS_SCRIPT_URL = "YOUR_WEB_APP_URL_HERE";

// ─── Normalize Goo gle Drive image URLs ────────────────────────────────────
// Accepte 3 formats :
//   1. base64 data:image/...  → retourné tel quel (GAS legacy)
//   2. https://drive.google.com/file/d/FILE_ID/view?...
//   3. https://drive.google.com/open?id=FILE_ID
// → convertit (2) et (3) en thumbnail public utilisable par tous les comptes :
//   https://drive.google.com/thumbnail?id=FILE_ID&sz=w400
function normalizeDriveUrl(url) {
    if (!url || typeof url !== 'string') return "";
    // Déjà un base64 ou thumbnail → intouché
    if (url.startsWith("data:") || url.includes("thumbnail?id=") || url.includes("googleusercontent.com/d/")) return url;

    // Format /file/d/FILE_ID/
    const m1 = url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (m1) return "https://lh3.googleusercontent.com/d/" + m1[1];

    // Format ?id=FILE_ID ou open?id=FILE_ID ou uc?id=...
    const m2 = url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (m2) return "https://lh3.googleusercontent.com/d/" + m2[1];

    // Format drive.google.com/uc?export=download&id=...
    const m3 = url.match(/\/uc\?.*id=([a-zA-Z0-9_-]+)/);
    if (m3) return "https://lh3.googleusercontent.com/d/" + m3[1];

    // Autre URL → retournée telle quelle
    return url;
}

// ─── Delivery Track Logic ────────────────────────────────────
function computeDeliveryTrack(row) {
    const status = row["Status"] || "";
    if (status === "Cancelled") return { label: "Cancelled", cls: "track-cancelled" };
    if (_isRowCompleted(row)) return { label: "Delivered", cls: "track-delivered" };
    const rd = row["Ready Date"];
    if (!rd) return { label: "No Date", cls: "track-nodate" };
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const ready = new Date(rd);
    const diff = Math.round((ready - today) / 86400000);
    if (diff < 0) return { label: `Late ${Math.abs(diff)}j`, cls: "track-late" };
    if (diff <= 14) return { label: `At Risk ${diff}j`, cls: "track-atrisk" };
    return { label: `On Track ${diff}j`, cls: "track-ok" };
}

// ─── Sheet Definitions ──────────────────────────────────────
const SHEET_CONFIG = {
    details: {
        label: "Details",
        cols: [
            { key: "Client",                      label: "Client",               type: "text",     required: true },
            { key: "Full Season",                 label: "Full Season",          type: "text" },
            { key: "SEASON",                      label: "Season",               type: "text" },
            { key: "P1/ P2",                      label: "P1/P2",                type: "text" },
            { key: "Theme",                       label: "Theme",                type: "text" },
            { key: "Cust Style Ref",              label: "Cust Style Ref",       type: "text",     required: true },
            { key: "CTLStyleRef",                 label: "CTL Style Ref",        type: "text" },
            { key: "Coll",                        label: "Coll",                 type: "text" },
            { key: "Age Group",                   label: "Age Group",            type: "text" },
            { key: "Order Status",                label: "Order Status",         type: "select",   options: ["", "TBC", "To book", "PO RECEIVED", "Cancelled"] },
            { key: "remark",                      label: "Remark",               type: "text" },
            { key: "CRP Status",                  label: "CRP Status",           type: "text" },
            { key: "Style Type",                  label: "Style Type",           type: "text" },
            { key: "FABRIC",                      label: "Fabric",               type: "text" },
            { key: "Initial Vsl Date",            label: "Initial Vsl Date",     type: "date" },
            { key: "Possible Vsl date",           label: "Possible Vsl Date",    type: "date" },
            { key: "PO Deadline",                 label: "PO Deadline",          type: "date" },
            { key: "PO Rec Date",                 label: "PO Rec Date",          type: "date" },
            { key: "Target Qty",                  label: "Target Qty",           type: "number" },
            { key: "Conf Total",                  label: "Conf Total",           type: "number" },
            { key: "1st Price $",                 label: "1st Price $",          type: "text" },
            { key: "Target Price $",              label: "Target Price $",       type: "text" },
            { key: "Approved Price $",            label: "Approved Price $",     type: "text" },
            { key: "TO ($)",                      label: "TO ($)",               type: "text" },
            { key: "SAMPLE LENGTH \nREADY DATE", label: "Sample Ready Date",    type: "date" },
            { key: "PROV SAMPLE DISPATCH DATE",   label: "Prov Sample Dispatch", type: "date" },
            { key: "ACTUAL SAMPLE DISPATCH DATE", label: "Actual Sample Dispatch",type: "date" },
            { key: "PRIORITY",                    label: "Priority",             type: "text" },
            { key: "TRIMS DEVELOPMENT",           label: "Trims Development",    type: "text" },
            { key: "COMMENT",                     label: "Comment",              type: "textarea", full: true },
            { key: "DT RECEIVED",                 label: "DT Received",          type: "date" },
            { key: "SPEC RECEIVED",               label: "Spec Received",        type: "date" },
            { key: "BULK FAB",                    label: "Bulk Fab",             type: "text" },
            { key: "PSD",                         label: "PSD",                  type: "psd" },   // date ou « All OK » / « In House »
            { key: "Possible etd",                label: "Possible ETD",         type: "date" },
            { key: "TP_URL",                      label: "TP",                   type: "text" },
            { key: "Image",                       label: "Image Style",          type: "text" }
        ],
        kpis: [
            { label: "Total Styles", colorClass: "teal", icon: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"/></svg>`, compute: rows => rows.length },
            { label: "Conf Total Qty", colorClass: "blue", icon: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"/></svg>`, compute: rows => rows.reduce((s, r) => s + (+r["Conf Total"] || 0), 0).toLocaleString() },
            { label: "PO Received", colorClass: "green", icon: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>`, compute: rows => rows.filter(r => r["Order Status"] === "PO RECEIVED").length },
            { label: "Upcoming ETD", colorClass: "yellow", icon: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>`, compute: rows => rows.filter(r => r["Possible etd"] && new Date(r["Possible etd"]) >= new Date()).length }
        ]
    },
    sample: {
        label: "Sample",
        cols: [
            { key: "Client", label: "Client", type: "text", required: true },
            { key: "Dept", label: "Dept", type: "text", required: true },
            { key: "Style", label: "Style", type: "text", required: true },
            { key: "Description", label: "Description", type: "text", full: true },
            { key: "Type", label: "Type", type: "text" },
            { key: "Fabric", label: "Fabric", type: "text" },
            { key: "Size", label: "Size", type: "text" },
            { key: "SRS Date", label: "SRS Date", type: "date" },
            { key: "Ready Date", label: "Ready Date", type: "date" },
            { key: "Received Date", label: "Received Date", type: "date" },
            { key: "Sending Date", label: "Sending Date", type: "date" },
            { key: "AWB", label: "AWB", type: "text" },
            { key: "Remarks", label: "Remarks", type: "textarea", full: true },
            { key: "Approval", label: "Approval", type: "select", options: ["", "Approved", "Pending", "Rejected"] }
        ],
        kpis: [
            { label: "Total Samples", colorClass: "teal", icon: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z"/></svg>`, compute: rows => rows.length },
            { label: "Approved", colorClass: "green", icon: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>`, compute: rows => rows.filter(r => r.Approval === "Approved").length },
            { label: "Pending", colorClass: "yellow", icon: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>`, compute: rows => rows.filter(r => r.Approval === "Pending").length },
            { label: "Rejected", colorClass: "red", icon: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>`, compute: rows => rows.filter(r => r.Approval === "Rejected").length }
        ]
    },
    // Menu fixe « Pre Shipment » (PSS) — feuille Google « Pre Shipment »
    // Source = « Auto » pour les lignes créées automatiquement quand la PSD est dépassée, vide/« Manuel » sinon
    preship: {
        label: "Pre Shipment",
        sheetName: "Pre Shipment",
        cols: [
            { key: "Source",       label: "Source",        type: "source" },
            { key: "Saison",       label: "Saison",        type: "text" },
            { key: "Client",       label: "Client",        type: "text", required: true },
            { key: "Style",        label: "Style (CTL)",   type: "text", required: true },
            { key: "Description",  label: "Description",   type: "text" },
            { key: "Color",        label: "Color",         type: "text" },
            { key: "PSD",          label: "PSD",           type: "date" },
            { key: "PSS Received", label: "PSS Received",  type: "date" },
            { key: "PSS Sending",  label: "PSS Sending",   type: "date" },
            { key: "Destination",  label: "Destination",   type: "select", options: ["", "HEADQUARTERS", "MAURITIUS", "ARRAS"] },
            { key: "AWB",          label: "AWB",           type: "text" },
            { key: "Approval",     label: "Approval",      type: "select", options: ["", "Approved", "Pending", "Rejected"] },
            { key: "Comments",     label: "Comments",      type: "textarea", full: true }
        ],
        kpis: [
            { label: "Total PSS", colorClass: "teal", icon: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"/></svg>`, compute: rows => rows.length },
            { label: "À envoyer", colorClass: "yellow", icon: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>`, compute: rows => rows.filter(r => !String(r["PSS Sending"] || "").trim()).length },
            { label: "Envoyés", colorClass: "green", icon: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>`, compute: rows => rows.filter(r => String(r["PSS Sending"] || "").trim()).length },
            { label: "Lignes auto", colorClass: "blue", icon: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M13 10V3L4 14h7v7l9-11h-7z"/></svg>`, compute: rows => rows.filter(r => /^auto/i.test(String(r.Source || ""))).length }
        ]
    },
    ordering: {
        label: "Ordering",
        cols: [
            { key: "Client", label: "Client", type: "text", required: true },
            { key: "Dept", label: "Dept", type: "text", required: true },
            { key: "Style", label: "Style", type: "text", required: true },
            { key: "Description", label: "Description", type: "text", full: true },
            { key: "Color", label: "Color", type: "text" },
            { key: "Trims", label: "Trims", type: "text" },
            { key: "Supplier", label: "Supplier", type: "text" },
            { key: "UP", label: "Unit Price", type: "text" },
            { key: "PO", label: "PO #", type: "text" },
            { key: "PO Date", label: "PO Date", type: "date" },
            { key: "Ready Date", label: "Ready Date", type: "date" },
            { key: "PI", label: "PI", type: "text" },
            { key: "Status", label: "Status", type: "select", options: ["", "Confirmed", "Pending", "Cancelled"] },
            { key: "Delivery Status", label: "Delivery", type: "select", options: ["", "Not Shipped", "In Transit", "Delivered"] },
            { key: "Comments", label: "Comments", type: "textarea", full: true }
        ],
        kpis: [
            { label: "Total Orders", colorClass: "teal", icon: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01"/></svg>`, compute: rows => rows.filter(r => r.Status !== "Cancelled").length },
            { label: "Late/At Risk", colorClass: "red", icon: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>`, compute: rows => rows.filter(r => { const t = computeDeliveryTrack(r); return t.cls === "track-late" || t.cls === "track-atrisk"; }).length },
            { label: "On Track", colorClass: "green", icon: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>`, compute: rows => rows.filter(r => computeDeliveryTrack(r).cls === "track-ok").length },
            { label: "Delivered", colorClass: "blue", icon: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4"/></svg>`, compute: rows => rows.filter(r => r["Delivery Status"] === "Delivered").length }
        ]
    }
};
window.SHEET_CONFIG = SHEET_CONFIG;

// Sauvegarder la définition originale (hardcodée dans le code) des colonnes des feuilles de base
const ORIGINAL_FIXED_COLS = {
    details: JSON.parse(JSON.stringify(SHEET_CONFIG.details.cols)),
    sample: JSON.parse(JSON.stringify(SHEET_CONFIG.sample.cols)),
    ordering: JSON.parse(JSON.stringify(SHEET_CONFIG.ordering.cols))
};

// Fusionner les colonnes sauvegardées avec les colonnes par défaut pour restaurer les clés correctes (ex: TP_URL, Image)
function resolveAndMergeFixedCols(sheetKey, savedCols) {
    const defaultCols = ORIGINAL_FIXED_COLS[sheetKey];
    if (!defaultCols) return savedCols;

    // Si la sauvegarde est trop ancienne ou complètement différente de la configuration par défaut du code
    // (moins de 40% des colonnes par défaut correspondent), on réinitialise avec les colonnes par défaut.
    const savedKeys = new Set((savedCols || []).map(c => (c.key || c.label || "").trim()));
    let matchCount = 0;
    defaultCols.forEach(d => {
        if (savedKeys.has(d.key) || savedKeys.has(d.label)) {
            matchCount++;
        }
    });

    const matchRatio = defaultCols.length > 0 ? matchCount / defaultCols.length : 0;
    if (matchRatio < 0.4) {
        console.log(`[AW27] Colonnes de ${sheetKey} réinitialisées aux valeurs par défaut du code (match ratio : ${matchRatio.toFixed(2)})`);
        return defaultCols;
    }

    const resultCols = [];
    const processedDefaultKeys = new Set();

    (savedCols || []).forEach(c => {
        // Recherche d'une correspondance par label ou clé dans les colonnes par défaut
        const match = defaultCols.find(d => 
            d.label === c.label || 
            d.key === c.key || 
            d.key === c.label || 
            d.label === c.key
        );
        if (match) {
            resultCols.push({
                ...match, // on garde les propriétés par défaut (en particulier la clé correcte)
                ...(c.required !== undefined ? { required: c.required } : {})
            });
            processedDefaultKeys.add(match.key);
        } else {
            // Nouvelle colonne ajoutée par l'utilisateur
            resultCols.push({
                ...c,
                key: c.key || c.label
            });
        }
    });

    // Colonnes par défaut absentes de la sauvegarde (ex: PSD, TP_URL, Image) :
    // insérées juste après la colonne qui les précède dans le code, sinon à la fin.
    defaultCols.forEach((d, i) => {
        if (processedDefaultKeys.has(d.key)) return;
        let pos = -1;
        for (let j = i - 1; j >= 0 && pos === -1; j--) {
            const prevKey = defaultCols[j].key;
            pos = resultCols.findIndex(c => c.key === prevKey);
        }
        if (pos === -1) resultCols.push(d); else resultCols.splice(pos + 1, 0, d);
        processedDefaultKeys.add(d.key);
    });

    return resultCols;
}


// ─── State ────────────────────────────────────────────────────
let state = {
    activeSheet: "details",
    activeView: "dashboard",   // 'dashboard' | 'sheet'
    data: { details: [], sample: [], ordering: [], style: [] },
    filteredData: [], editingRow: null, loading: true,
    searchQuery: "", filterDept: "", filterClient: "",
    sortCol: null, sortDir: 1
};
window.state = state;


// ─── DOM Refs ────────────────────────────────────────────────
const $ = id => document.getElementById(id);
const kpiGrid = $("kpi-grid");
const tableHead = $("table-head");
const tableBody = $("table-body");
const searchInput = $("search-input");
const deptFilter = $("dept-filter");
const clientFilter = $("client-filter");
const modalOverlay = $("modal-overlay");
const modalTitle = $("modal-title");
const modalSubTitle = $("modal-subtitle");
const formFields = $("form-fields");
const formSave = $("form-save");
const confirmOverlay = $("confirm-overlay");
const confirmTitle = $("confirm-title");
const confirmH3 = $("confirm-h3");
const confirmText = $("confirm-text");
const confirmActionBtn = $("confirm-action-btn");
const confirmIconWrap = $("confirm-icon-wrap");
const toastContainer = $("toast-container");

// ─── Init ─────────────────────────────────────────────────────
// Appelée par auth.js → onAuthReady() une fois Firebase prêt
async function initApp() {
    try {
        console.log("[AW27] Démarrage de initApp...");
        
        // Récupérer le GAS URL depuis le profil Firebase
        if (window.currentUser && window.currentUser.gasUrl) {
            GOOGLE_APPS_SCRIPT_URL = window.currentUser.gasUrl;
            window.GOOGLE_APPS_SCRIPT_URL = GOOGLE_APPS_SCRIPT_URL;
            console.log("[AW27] URL GAS configurée :", window.GOOGLE_APPS_SCRIPT_URL);
        }

        // Mettre à jour l'UI utilisateur dans le header
        renderUserBadge();

        // ── Nouveau utilisateur sans GAS URL configuré ─────────────
        // Ouvrir la modale de configuration et bloquer tant que non renseigné
        if (!window.currentUser || !window.currentUser.gasUrl) {
            _openFirstSetupModal();
            return; // ne pas continuer tant que l'URL n'est pas enregistrée
        }

        console.log("[AW27] Chargement des menus et écouteurs...");
        loadCustomMenus();
        setupTabListeners();
        setupSearchAndFilter();
        setupDashboardFilters();
        setupDoubleclickEditing();
        
        console.log("[AW27] Affichage du dashboard...");
        showDashboard();
        
        console.log("[AW27] Récupération des données...");
        await fetchAllData();
        
        console.log("[AW27] Rendu du dashboard...");
        renderDashboard();
        updateGlobalNotifBadge();
        console.log("[AW27] App Initialized successfully!");
    } catch (err) {
        console.error("[AW27] CRITICAL ERROR during initApp:", err);
        // Tenter de cacher le spinner pour ne pas bloquer l'utilisateur
        try {
            if (typeof hideAppSpinner === "function") hideAppSpinner();
            if (typeof _orcCloseVerify === "function") _orcCloseVerify(0);   // ne jamais rester bloqué sur l'écran d'ouverture
        } catch (_) {}
        // Afficher l'erreur à l'utilisateur
        if (typeof showToast === "function") {
            showToast("Erreur d'initialisation : " + err.message, "error", 10000);
        } else {
            alert("Erreur d'initialisation : " + err.message);
        }
    }
}

// ─── Modale premier démarrage (GAS URL manquant) ─────────────
function _openFirstSetupModal() {
    // Réutiliser openUserSettings() mais en mode "first setup" :
    // - titre et description adaptés au nouvel utilisateur
    // - backdrop non cliquable (ne peut pas fermer sans avoir enregistré)
    // - pas de bouton déconnexion pour forcer la config

    let modal = document.getElementById("user-settings-modal");
    if (modal) modal.remove(); // reset si déjà présent

    modal = document.createElement("div");
    modal.id = "user-settings-modal";
    modal.className = "usm-overlay";
    modal.innerHTML = `
    <div class="usm-backdrop"></div>
    <div class="usm-panel">
        <div class="usm-header">
            <div class="usm-title">Bienvenue — Configuration requise</div>
        </div>
        <div class="usm-body">
            <div class="usm-profile">
                <div id="usm-avatar"></div>
                <div>
                    <div class="usm-name"  id="usm-name"></div>
                    <div class="usm-email" id="usm-email"></div>
                </div>
            </div>
            <div class="usm-section">
                <div class="usm-section-title">Google Apps Script URL</div>
                <div class="usm-section-desc" style="color:#e55;font-weight:600;margin-bottom:6px;">
                    ⚠️ Votre compte n'a pas encore d'URL connectée.<br>
                    Entrez l'URL de votre Google Apps Script pour accéder à vos données.
                </div>
                <input class="usm-input" id="usm-gas-input" type="url"
                    placeholder="https://script.google.com/macros/s/…/exec"
                    autofocus/>
                <button class="usm-btn-save" onclick="_saveFirstSetupUrl()">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="13" height="13"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M5 13l4 4L19 7"/></svg>
                    Connecter et démarrer
                </button>
            </div>
            <div class="usm-section">
                <button class="usm-btn-signout" onclick="signOut()">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="14" height="14"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"/></svg>
                    Se déconnecter
                </button>
            </div>
        </div>
    </div>`;
    document.body.appendChild(modal);

    // Peupler le profil
    const u = window.currentUser || {};
    const initials = (u.displayName || u.email || "?").trim().split(" ").filter(Boolean).map(p => p[0].toUpperCase()).slice(0, 2).join("");
    document.getElementById("usm-avatar").innerHTML = u.photoURL
        ? `<img class="usm-photo" src="${u.photoURL}" alt="" data-name="${_orcEsc(u.displayName || u.email || "")}" referrerpolicy="no-referrer"/>`
        : `<div class="usm-initials">${initials}</div>`;
    document.getElementById("usm-name").textContent = u.displayName || "—";
    document.getElementById("usm-email").textContent = u.email || "—";

    requestAnimationFrame(() => modal.classList.add("open"));
}

async function _saveFirstSetupUrl() {
    const input = document.getElementById("usm-gas-input");
    if (!input) return;
    const url = input.value.trim();
    if (!url || !url.startsWith("https://")) {
        showToast("Entrez une URL valide (https://…)", "error");
        input.focus();
        return;
    }
    const btn = input.nextElementSibling;
    if (btn) { btn.disabled = true; btn.textContent = "Connexion…"; }
    await updateGasUrl(url);
    // updateGasUrl (dans auth.js) sauvegarde dans Firestore et met à jour window.currentUser.gasUrl
    // On relance initApp() pour charger les données
    const modal = document.getElementById("user-settings-modal");
    if (modal) modal.remove();
    await initApp();
}

// ─── Sidebar Toggle ──────────────────────────────────────
function toggleSidebar() {
    document.body.classList.toggle("sidebar-collapsed");
    const sidebar = document.getElementById("sidebar");
    sidebar.classList.toggle("collapsed");
}

// ─── Tabs ─────────────────────────────────────────────────────
function setupTabListeners() {
    // Dashboard button
    document.querySelectorAll(".nav-item[data-view='dashboard']").forEach(btn => {
        btn.addEventListener("click", () => {
            state.activeView = "dashboard";
            document.querySelectorAll(".nav-item").forEach(b => {
                b.classList.remove("active");
                b.setAttribute("aria-selected", "false");
            });
            btn.classList.add("active");
            btn.setAttribute("aria-selected", "true");
            const el = document.getElementById("header-sheet-title");
            if (el) el.textContent = "Tableau de Bord";
            showDashboard();
            renderDashboard();
        });
    });

    // Sheet tabs
    document.querySelectorAll(".nav-item[data-sheet]").forEach(btn => {
        btn.addEventListener("click", () => {
            state.activeView = "sheet";
            state.activeSheet = btn.dataset.sheet;
            state.searchQuery = "";
            state.filterDept = "";
            state.filterClient = "";
            state.filterStage = "all";
            state.sortCol = null; state.sortDir = 1;
            searchInput.value = "";
            deptFilter.value = "";
            const cf = document.getElementById("client-filter");
            if (cf) cf.value = "";
            document.querySelectorAll(".nav-item").forEach(b => {
                b.classList.remove("active");
                b.setAttribute("aria-selected", "false");
            });
            btn.classList.add("active");
            btn.setAttribute("aria-selected", "true");
            const titles = { details: "D\u00e9tails des Styles", sample: "Suivi des Samples", preship: "Pre Shipment (PSS)", ordering: "Gestion des Commandes" };
            const el = document.getElementById("header-sheet-title");
            if (el) el.textContent = titles[btn.dataset.sheet] || btn.dataset.sheet;
            showTableView();
            applyFilters();
            renderKPIs();
            populateDeptFilter();
            populateClientFilter();

        });
    });
}


// ─── Fetch ────────────────────────────────────────────────────
async function fetchAllData() {
    // Update refresh badge
    const refreshDot = document.getElementById("refresh-dot");
    if (refreshDot) refreshDot.style.display = "none";
    state._lastFetch = Date.now();

    // Animation de chargement : uniquement à l'ouverture de l'app.
    // Les actualisations suivantes se font en silence (barre fine en haut de l'écran).
    const firstLoad = !state._loadedOnce;
    let refreshOk = false;
    if (firstLoad) { showDashboardLoading(); _setProgress(5); }
    else _silentRefreshStart();

    try {
        const res = await fetch(GOOGLE_APPS_SCRIPT_URL);
        _setProgress(25); // Réponse reçue
        const json = await res.json();
        _setProgress(40); // Données décodées
        if (json.status !== "ok") throw new Error(json.message);

        // Assign _rowIndex if missing or fix offset (row 1 = headers → data starts at row 2)
        const fixRows = (rows) => (rows || []).map((r, i) => {
            // Si le backend a déjà injecté un _imageUrl valide (thumbnail Drive), on le garde !
            const hasValidImage = r._imageUrl && (r._imageUrl.includes("thumbnail?id=") || r._imageUrl.includes("googleusercontent.com/d/"));

            const rawImg = hasValidImage ? r._imageUrl :
                (r["_imageUrl"] || r["Photo"] || r["photo"] || r["Image"] || r["image"] ||
                    r["Image URL"] || r["ImageURL"] || r["image_url"] || r["photo_url"] ||
                    r["Picture"] || r["picture"] || r["Photo URL"] || r["StyleImage"] ||
                    r["ImageUrl"] || r["imageUrl"] || r["ItemPhoto"] || r["Item Photo"] || "");

            return {
                ...r,
                _rowIndex: r._rowIndex ?? (i + 2),
                _imageUrl: normalizeDriveUrl(rawImg)
            };
        });

        state.data.details = computeSheetCalculations(fixRows(json.data.details?.rows), SHEET_CONFIG.details);
        _setProgress(50); // Details chargés
        state.data.sample = computeSheetCalculations(fixRows(json.data.sample?.rows), SHEET_CONFIG.sample);
        _setProgress(58); // Samples chargés
        state.data.ordering = computeSheetCalculations(fixRows(json.data.ordering?.rows), SHEET_CONFIG.ordering);
        _setProgress(66); // Ordering chargé
        state.data.style = fixRows(json.data.style?.rows);
        // Feuille « Pre Shipment » (PSS Received / PSS Sending) — utilisée par Statistiques › En attente de PSS
        const _psEntry = Object.entries(json.data || {}).find(([k]) => k.replace(/[\s_\-]/g, "").toLowerCase() === "preshipment");
        state.data.preship = fixRows(_psEntry ? _psEntry[1]?.rows : []);
        state.data.preShipment = state.data.preship;   // même tableau (Statistiques, alertes PSS)
        _setProgress(72); // Styles chargés

        // ── Charger les menus custom depuis GAS (priorité sur localStorage)
        if (json.menus && Array.isArray(json.menus)) {
            const nav = document.getElementById("custom-nav-items");
            if (nav) nav.innerHTML = "";
            Object.keys(SHEET_CONFIG).filter(k => SHEET_CONFIG[k].custom).forEach(k => delete SHEET_CONFIG[k]);
            
            const migrated = json.menus.map(m => {
                if (m.custom) {
                    return {
                        ...m,
                        cols: (m.cols || []).map(c => ({ ...c, key: c.label }))
                    };
                }
                return m;
            });
            
            let changed = false;
            migrated.forEach(m => {
                if (m.custom) {
                    if (_ensureTestingCols(m)) changed = true;
                    registerCustomMenu(m, false);
                } else if (SHEET_CONFIG[m.key] && (m.key === "details" || m.key === "sample" || m.key === "ordering")) {
                    // Surcharge et fusion des colonnes pour les menus fixes
                    const oldColsStr = JSON.stringify(m.cols);
                    const merged = resolveAndMergeFixedCols(m.key, m.cols);
                    SHEET_CONFIG[m.key].cols = merged;
                    m.cols = merged; // Conserver la version fusionnée dans localStorage
                    if (JSON.stringify(merged) !== oldColsStr) {
                        changed = true;
                    }
                }
            });
            // La liste des menus vient maintenant du serveur : on peut l'enregistrer sans risque
            window.__orcMenusFromServer = true;
            if (changed) {
                persistCustomMenus();
            } else {
                localStorage.setItem(CUSTOM_MENUS_KEY, JSON.stringify(migrated));
            }
        }

        Object.keys(SHEET_CONFIG).filter(k => SHEET_CONFIG[k].custom).forEach(k => {
            const realName = SHEET_CONFIG[k].sheetName || SHEET_CONFIG[k].label;
            const fromGAS = Object.entries(json.data).find(([gasKey]) =>
                gasKey === realName || gasKey.toLowerCase() === realName.toLowerCase()
            );
            state.data[k] = computeSheetCalculations(fixRows(fromGAS ? fromGAS[1].rows : []), SHEET_CONFIG[k]);
        });
        _setProgress(85); // Menus custom chargés

        state.loading = false;

        // ── Diagnostic images : affiche dans la console les lignes sans _imageUrl
        const detailsWithImg = (state.data.details || []).filter(r => r._imageUrl).length;
        const detailsTotal = (state.data.details || []).length;
        const sampleImg = (state.data.details || []).slice(0, 3).map(r => {
            const imgKeys = Object.keys(r).filter(k => /image|photo/i.test(k));
            const allVals = {};
            imgKeys.forEach(k => allVals[k] = r[k]);
            return { style: r.Style, _imageUrl: r._imageUrl, imgKeys, allVals };
        });
        console.info("[AW27] Images chargées :", detailsWithImg + "/" + detailsTotal);
        console.table(sampleImg);

        _setProgress(92); // Rendu en cours...
        renderAll();
        _setProgress(98); // Finalisation...
        if (typeof updateGlobalNotifBadge === "function") updateGlobalNotifBadge();
        refreshOk = true;
        // Log any Pantone names from GS that are not in the TCX database
        setTimeout(_debugUnresolvedPantones, 500);
    } catch (err) {
        console.error(err);
        state.loading = false;
        if (GOOGLE_APPS_SCRIPT_URL === "YOUR_WEB_APP_URL_HERE") {
            showToast("Mode démo — Configurez l'URL du connecteur.", "info", 6000);
            state.data = getDemoData();
        } else {
            console.warn("Erreur de connexion :", err.message);
        }
        renderAll();
        if (typeof updateGlobalNotifBadge === "function") updateGlobalNotifBadge();
    } finally {
        state._loadedOnce = true;
        if (firstLoad) hideDashboardLoading();
        else _silentRefreshEnd(refreshOk);
    }
}

let _networkTimer = null;
let _currentPct = 0;

function _stopProgress() {
    if (_networkTimer) { clearInterval(_networkTimer); _networkTimer = null; }
    _currentPct = 100;
    _setProgress(100);
}

// Slow timer pendant le fetch réseau (5→24% sur ~8s)
function _startNetworkTimer() {
    if (_networkTimer) clearInterval(_networkTimer);
    _currentPct = 5;
    _setProgress(5);
    _networkTimer = setInterval(() => {
        _currentPct = Math.min(_currentPct + 1, 24);
        _setProgress(_currentPct);
        if (_currentPct >= 24) clearInterval(_networkTimer);
    }, 400);
}

// Helper to update progress bar
function _setProgress(pct, statusText) {
    // Si on dépasse la phase réseau, arrêter le timer
    if (pct >= 25 && _networkTimer) {
        clearInterval(_networkTimer);
        _networkTimer = null;
    }
    _currentPct = pct;

    // Déterminer le message de statut s'il n'est pas fourni
    if (!statusText) {
        if (pct < 5) statusText = "Initialisation...";
        else if (pct < 25) statusText = "Connexion au serveur Google Sheets...";
        else if (pct < 40) statusText = "Réception des données...";
        else if (pct < 50) statusText = "Décodage et structuration...";
        else if (pct < 58) statusText = "Chargement des Détails...";
        else if (pct < 66) statusText = "Chargement des Échantillons (Samples)...";
        else if (pct < 72) statusText = "Chargement des Commandes (Ordering)...";
        else if (pct < 85) statusText = "Chargement de la feuille des Styles...";
        else if (pct < 92) statusText = "Configuration des Menus...";
        else if (pct < 98) statusText = "Génération du tableau de bord...";
        else if (pct < 100) statusText = "Finalisation de l'affichage...";
        else statusText = "Prêt !";
    }

    const fill = document.getElementById('gl-fill');
    const label = document.getElementById('progress-percentage');
    const stepLabel = document.getElementById('progress-step-text');
    if (fill) fill.style.width = pct + '%';
    if (label) label.textContent = Math.round(pct) + '%';
    if (stepLabel) stepLabel.textContent = statusText;
    if (typeof _orcSteps === "function") _orcSteps(pct);
}

// ─── Écran de chargement (ouverture de l'app, style Google) ───
function _injectLoaderCSS() {
    if (document.getElementById("gl-loader-css")) return;
    const st = document.createElement("style");
    st.id = "gl-loader-css";
    st.textContent = `
    #dashboard-progress.gl-splash {
        position: fixed; inset: 0; z-index: 99999; display: flex; align-items: center; justify-content: center;
        background: #fff; font-family: "Google Sans", Roboto, "Segoe UI", Arial, sans-serif; transition: opacity .35s ease;
    }
    [data-theme="dark"] #dashboard-progress.gl-splash { background: #1f1f1f; }
    #dashboard-progress.gl-out { opacity: 0; pointer-events: none; }
    .gl-box { display: flex; flex-direction: column; align-items: center; gap: 18px; }
    .gl-logo { display: flex; align-items: center; gap: 12px; }
    .gl-mark { display: flex; color: #1f1f1f; }
    [data-theme="dark"] .gl-mark { color: #e3e3e3; }
    .gl-name { font-size: 26px; font-weight: 500; color: #1f1f1f; letter-spacing: 2px; line-height: 1.1; }
    [data-theme="dark"] .gl-name { color: #e3e3e3; }
    .gl-sub { font-size: 13px; color: #5f6368; letter-spacing: .3px; margin-top: 2px; }
    .gl-spinner { width: 40px; height: 40px; animation: gl-rot 1.4s linear infinite; margin-top: 6px; }
    .gl-spinner circle { fill: none; stroke-width: 4; stroke-linecap: round; stroke-dasharray: 1, 200; stroke-dashoffset: 0;
                         animation: gl-dash 1.4s ease-in-out infinite, gl-col 5.6s ease-in-out infinite; }
    @keyframes gl-rot { to { transform: rotate(360deg); } }
    @keyframes gl-dash { 0% { stroke-dasharray: 1, 200; stroke-dashoffset: 0; } 50% { stroke-dasharray: 90, 200; stroke-dashoffset: -35; } 100% { stroke-dasharray: 90, 200; stroke-dashoffset: -124; } }
    @keyframes gl-col { 0%, 100% { stroke: #4285F4; } 25% { stroke: #EA4335; } 50% { stroke: #FBBC05; } 75% { stroke: #34A853; } }
    .gl-step { font-size: 14px; color: #5f6368; min-height: 20px; text-align: center; }
    [data-theme="dark"] .gl-step { color: #c4c7c5; }
    .gl-bar { width: 240px; height: 4px; border-radius: 2px; background: #e8eaed; overflow: hidden; }
    [data-theme="dark"] .gl-bar { background: #3c4043; }
    #gl-fill { height: 100%; width: 0; transition: width .3s ease;
               background: linear-gradient(90deg, #4285F4 0 25%, #EA4335 25% 50%, #FBBC05 50% 75%, #34A853 75% 100%) 0 0 / 240px 100% no-repeat; }
    .gl-pct { font-size: 12px; color: #80868b; }

    /* Actualisation silencieuse : barre fine en haut de l'écran (style Google Drive / Sheets) */
    #gl-topbar {
        position: fixed; top: 0; left: 0; right: 0; height: 4px; z-index: 99998; overflow: hidden;
        background: #d2e3fc; opacity: 0; transition: opacity .25s ease; pointer-events: none;
    }
    [data-theme="dark"] #gl-topbar { background: #28354d; }
    #gl-topbar.show { opacity: 1; }
    #gl-topbar i { position: absolute; top: 0; bottom: 0; }
    #gl-topbar.show i { animation: gl-m1 2.1s cubic-bezier(.65,.815,.735,.395) infinite, gl-bc 4.2s linear infinite; }
    #gl-topbar.show i + i { animation: gl-m2 2.1s cubic-bezier(.165,.84,.44,1) 1.15s infinite, gl-bc 4.2s linear infinite; }
    @keyframes gl-m1 { 0% { left: -35%; right: 100%; } 60%, 100% { left: 100%; right: -90%; } }
    @keyframes gl-m2 { 0% { left: -200%; right: 100%; } 60%, 100% { left: 107%; right: -8%; } }
    @keyframes gl-bc { 0%, 100% { background: #4285F4; } 25% { background: #EA4335; } 50% { background: #FBBC05; } 75% { background: #34A853; } }
    `;
    document.head.appendChild(st);
}

function showDashboardLoading() {
    _injectLoaderCSS();
    // Écran unique : si l'écran « Vérification de la session » est affiché,
    // le chargement des données continue dessus (photo + checklist + barre).
    const v = document.getElementById("app-auth-spinner");
    if (v && !v.classList.contains("out")) {
        v.dataset.loading = "1";
        v.classList.add("loading");
        _setProgress(0);
        _startNetworkTimer();
        return;
    }
    let el = document.getElementById("dashboard-progress");
    if (!el) {
        el = document.createElement("div");
        el.id = "dashboard-progress";
        el.className = "gl-splash";
        el.setAttribute("role", "status");
        el.innerHTML = `
            <div class="gl-box">
                <div class="gl-logo">
                    <span class="gl-mark"><svg class="orc-mark" width="52" height="52" viewBox="0 0 48 48" aria-hidden="true"><g fill="none" stroke-width="6" stroke-linecap="round"><path d="M24 6 A18 18 0 0 1 42 24" stroke="#4285F4"/><path d="M42 24 A18 18 0 0 1 24 42" stroke="#EA4335"/><path d="M24 42 A18 18 0 0 1 6 24" stroke="#FBBC05"/><path d="M6 24 A18 18 0 0 1 24 6" stroke="#34A853"/></g><path d="M17 31 L31 17" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><circle cx="31.5" cy="16.5" r="2.6" fill="currentColor"/></svg></span>
                    <div><div class="gl-name">ORCHESTRA</div><div class="gl-sub">Order Follow Up</div></div>
                </div>
                <svg class="gl-spinner" viewBox="0 0 50 50" aria-hidden="true"><circle cx="25" cy="25" r="20"></circle></svg>
                <div class="gl-step" id="progress-step-text">Initialisation...</div>
                <div class="gl-bar"><div id="gl-fill"></div></div>
                <div class="gl-pct" id="progress-percentage">0%</div>
            </div>`;
        document.body.appendChild(el);
    }
    el.classList.remove("gl-out");
    _setProgress(0);
    _startNetworkTimer();
}

function hideDashboardLoading() {
    _stopProgress();
    const v = document.getElementById("app-auth-spinner");
    if (v && v.dataset.loading) { _orcCloseVerify(450); return; }
    const el = document.getElementById("dashboard-progress");
    if (!el) return;
    setTimeout(() => {
        el.classList.add("gl-out");
        setTimeout(() => el.remove(), 400);
    }, 250); // laisser voir 100 % un instant
}

// ─── Actualisation silencieuse ────────────────────────────────
// Barre fine animée en haut de l'écran pendant l'actualisation, aucun texte.
// En cas d'échec seulement : petit message (toast) pour signaler que les données n'ont pas changé.
let _silentCount = 0;
function _topBar(show) {
    _injectLoaderCSS();
    let bar = document.getElementById("gl-topbar");
    if (!bar) {
        bar = document.createElement("div");
        bar.id = "gl-topbar";
        bar.setAttribute("role", "progressbar");
        bar.setAttribute("aria-label", "Actualisation des données");
        bar.innerHTML = "<i></i><i></i>";
        document.body.appendChild(bar);
    }
    bar.classList.toggle("show", !!show);
}
function _silentRefreshStart() {
    _silentCount++;
    _topBar(true);
}
function _silentRefreshEnd(ok) {
    _silentCount = Math.max(0, _silentCount - 1);
    if (_silentCount) return; // une autre actualisation est encore en cours
    _topBar(false);
    if (!ok && typeof showToast === "function") showToast("Actualisation impossible — données inchangées", "error", 4000);
}

// ─── Demo Data ────────────────────────────────────────────────
function getDemoData() {
    const t = new Date();
    const d = (n) => { const x = new Date(t); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
    return {
        details: [
            { _rowIndex: 2, Client: "CALVIN KLEIN", Dept: "MEN", Style: "ST001", StyleDescription: "Slim Fit Chinos", FabricBase: "Cotton Poplin", Costing: "12.50", OrderQty: 500, PSD: d(10), ExFty: d(90) },
            { _rowIndex: 3, Client: "CALVIN KLEIN", Dept: "WOMEN", Style: "ST002", StyleDescription: "Floral Midi Dress", FabricBase: "Rayon", Costing: "18.00", OrderQty: 350, PSD: d(15), ExFty: d(110) },
            { _rowIndex: 4, Client: "TOMMY", Dept: "KIDS", Style: "ST003", StyleDescription: "Cargo Shorts", FabricBase: "Twill", Costing: "8.75", OrderQty: 800, PSD: d(-5), ExFty: d(-10) },
            { _rowIndex: 5, Client: "TOMMY", Dept: "MEN", Style: "ST004", StyleDescription: "Oxford Button Down", FabricBase: "Cotton", Costing: "15.20", OrderQty: 420, PSD: d(20), ExFty: d(75) },
            { _rowIndex: 6, Client: "ZARA", Dept: "WOMEN", Style: "ST005", StyleDescription: "High Waist Trousers", FabricBase: "Linen Blend", Costing: "22.00", OrderQty: 280, PSD: d(25), ExFty: d(95) }
        ],
        sample: [
            { _rowIndex: 2, Client: "CALVIN KLEIN", Dept: "MEN", Style: "ST001", StyleDescription: "Slim Fit Chinos", Type: "Fit", Fabric: "Cotton Poplin", Size: "M", "SRS Date": d(-20), "Ready Date": d(-5), Remarks: "Check inseam", Approval: "Approved" },
            { _rowIndex: 3, Client: "CALVIN KLEIN", Dept: "WOMEN", Style: "ST002", StyleDescription: "Floral Midi Dress", Type: "PP", Fabric: "Rayon", Size: "S", "SRS Date": d(-15), "Ready Date": d(5), Remarks: "Correct print", Approval: "Pending" },
            { _rowIndex: 4, Client: "TOMMY", Dept: "KIDS", Style: "ST003", StyleDescription: "Cargo Shorts", Type: "Fit", Fabric: "Twill", Size: "6", "SRS Date": d(-25), "Ready Date": d(-8), Remarks: "", Approval: "Rejected" },
            { _rowIndex: 5, Client: "TOMMY", Dept: "MEN", Style: "ST004", StyleDescription: "Oxford Button Down", Type: "SMS", Fabric: "Cotton", Size: "L", "SRS Date": d(-10), "Ready Date": d(12), Remarks: "Collar check", Approval: "Pending" }
        ],
        ordering: [
            { _rowIndex: 2, Client: "CALVIN KLEIN", Dept: "MEN", Style: "ST001", StyleDescription: "Slim Fit Chinos", Color: "Navy", Trims: "Buttons", Supplier: "Supplier A", UP: "12.50", PO: "PO-2026-001", "PO Date": d(-30), "Ready Date": d(-3), PI: "PI-001", Status: "Confirmed", "Delivery Status": "In Transit", Comments: "" },
            { _rowIndex: 3, Client: "CALVIN KLEIN", Dept: "WOMEN", Style: "ST002", StyleDescription: "Floral Midi Dress", Color: "Multi", Trims: "Zipper", Supplier: "Supplier B", UP: "18.00", PO: "PO-2026-002", "PO Date": d(-20), "Ready Date": d(10), PI: "PI-002", Status: "Confirmed", "Delivery Status": "Not Shipped", Comments: "Rush order" },
            { _rowIndex: 4, Client: "TOMMY", Dept: "KIDS", Style: "ST003", StyleDescription: "Cargo Shorts", Color: "Khaki", Trims: "Buttons", Supplier: "Supplier A", UP: "8.75", PO: "", "PO Date": "", "Ready Date": d(-12), PI: "", Status: "Pending", "Delivery Status": "Not Shipped", Comments: "" },
            { _rowIndex: 5, Client: "TOMMY", Dept: "MEN", Style: "ST004", StyleDescription: "Oxford Button Down", Color: "White", Trims: "Buttons", Supplier: "Supplier C", UP: "15.20", PO: "PO-2026-003", "PO Date": d(-15), "Ready Date": d(8), PI: "", Status: "Confirmed", "Delivery Status": "Not Shipped", Comments: "" },
            { _rowIndex: 6, Client: "ZARA", Dept: "WOMEN", Style: "ST005", StyleDescription: "High Waist Trousers", Color: "Ecru", Trims: "Hooks", Supplier: "Supplier B", UP: "22.00", PO: "PO-2026-004", "PO Date": d(-10), "Ready Date": d(60), PI: "PI-004", Status: "Confirmed", "Delivery Status": "Not Shipped", Comments: "" },
            { _rowIndex: 7, Client: "ZARA", Dept: "WOMEN", Style: "ST005", StyleDescription: "High Waist Trousers", Color: "Black", Trims: "Hooks", Supplier: "Supplier B", UP: "22.00", PO: "PO-2026-005", "PO Date": d(-5), "Ready Date": d(55), PI: "", Status: "Confirmed", "Delivery Status": "Delivered", Comments: "" }
        ],
        style: [
            { _rowIndex: 2, Style: "ST001", "GMT Color": "KHAKI", Pantone: "Smoky Olive", PO: "1202363673", Articles: "10953373" },
            { _rowIndex: 3, Style: "ST001", "GMT Color": "STONE", Pantone: "White Pepper", PO: "1202363673", Articles: "10953378" },
            { _rowIndex: 4, Style: "ST001", "GMT Color": "NAVY", Pantone: "Sky Captain", PO: "1202363673", Articles: "10953374" },
            { _rowIndex: 5, Style: "ST002", "GMT Color": "BLACK", Pantone: "Jet Black", PO: "1202363674", Articles: "10953380" }
        ]
    };
}

// ─── Render All ───────────────────────────────────────────────
// ─── View Switching ───────────────────────────────────────────
function showDashboard() {
    const ds = document.getElementById("dashboard-screen");
    const kg = document.getElementById("kpi-grid");
    const tc = document.getElementById("table-card-wrap");
    const ap = document.getElementById("alerts-panel");
    const sp = document.getElementById("sample-alerts-panel");
    const fb = document.getElementById("db-filter-bar");
    if (ds) ds.style.display = "flex";
    if (kg) kg.style.display = "none";
    if (tc) tc.style.display = "none";
    if (fb) { fb.style.display = "flex"; fb.classList.remove("hidden"); }
    if (ap) ap.innerHTML = "";
    if (sp) sp.innerHTML = "";
    // Show skeleton while data hasn't loaded yet
    if (ds && state.loading) {
        ds.innerHTML = `
        <div class="db-skeleton-wrap">
            <div class="db-skeleton-header">
                <div class="db-skel db-skel-title"></div>
                <div class="db-skel db-skel-badge"></div>
            </div>
            <div class="db-skeleton-stats">
                ${Array(6).fill('<div class="db-skel db-skel-stat"></div>').join("")}
            </div>
            <div class="db-skel db-skel-chart-title"></div>
            <div class="db-skel db-skel-chart"></div>
        </div>`;
    }
}

function showTableView() {
    const ds = document.getElementById("dashboard-screen");
    const kg = document.getElementById("kpi-grid");
    const tc = document.getElementById("table-card-wrap");
    const fb = document.getElementById("db-filter-bar");
    if (ds) ds.style.display = "none";
    if (kg) kg.style.display = "none";
    if (tc) tc.style.display = "";
    if (fb) { fb.style.display = "none"; fb.classList.add("hidden"); }
}

function renderAll() {
    if (state.activeView === "dashboard") {
        showDashboard();
        renderDashboard();
        updateGlobalNotifBadge();
        return;
    }
    showTableView();
    applyFilters();
    renderKPIs();
    populateDeptFilter();
    populateClientFilter();
    _injectEditColsBtn();
    updateGlobalNotifBadge();
}

function _injectEditColsBtn() {
    // Affiche le bouton ⚙ Colonnes uniquement pour sample et details (menus non-custom éditables)
    const EDITABLE_SHEETS = ["sample", "details"];
    const existing = document.getElementById("edit-cols-btn");
    if (existing) existing.remove();
    if (!EDITABLE_SHEETS.includes(state.activeSheet)) return;
    const titleEl = document.getElementById("header-sheet-title");
    if (!titleEl) return;
    const btn = document.createElement("button");
    btn.id = "edit-cols-btn";
    btn.title = "Modifier les colonnes";
    btn.style.cssText = "margin-left:8px;padding:3px 8px;font-size:11px;border:1px solid var(--border);border-radius:6px;background:var(--surface-2,#f3f4f6);color:var(--text-2,#6b7280);cursor:pointer;display:inline-flex;align-items:center;gap:4px;vertical-align:middle;";
    btn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="12" height="12"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg> Colonnes`;
    btn.onclick = () => openMenuEdit(state.activeSheet);
    titleEl.insertAdjacentElement("afterend", btn);
}


// ─── Pantone TCX Color Database (2310 FHI colors) ─────────────
// Source: Pantone Fashion, Home + Interiors (TCX) official hex values
const PANTONE_TCX = {
    // 11-xxxx (whites, pastels)
    "Egret": "#F3ECE0", "Vanilla Ice": "#F0EADA", "Antique White": "#EDE3D2", "Sweet Corn": "#F0EAD6", "Papyrus": "#F5EDD6", "Buttercream": "#EFE0CD", "Glass Green": "#ECEAD0", "Water Lily": "#DDE3D5", "Sylvan Green": "#E7EACB", "Winter White": "#F5ECD2", "Afterglow": "#F3E6C9", "Lemon Icing": "#F6EBC8", "Bright White": "#F4F5F0", "Snow White": "#F2F0EB", "Pastel Parchment": "#E5D9D3", "Gardenia": "#F1E8DF", "Jet Stream": "#EDE6DE", "Pristine": "#F2E8DA", "Sugar Swizzle": "#F3EEE7", "Coconut Milk": "#F0EDE5", "Ethereal Green": "#F1ECCA", "Pear Sorbet": "#F3EAC3", "Pastel Yellow": "#F2E6B1", "Transparent Yellow": "#F4ECC2", "Wax Yellow": "#EDE9AD", "Flan": "#F6E3B4", "Elfin Yellow": "#EEEA97", "Yellow Iris": "#EEE78E", "Yellow Pear": "#ECE99B", "Whisper White": "#EDE6DB", "Tender Yellow": "#EDEDB7", "Ecru": "#F3DFCA", "Pearled Ivory": "#F0DFCC", "White Alyssum": "#EFEBE7", "Bridal Blush": "#EEE2DD", "Sea Salt": "#F1E6DE", "Angel Wing": "#F3DFD7", "Cream Pink": "#F6E4D9", "Powder Puff": "#F3E0D6", "Rosewater": "#F6DBD8", "Petal Pink": "#F2E2E0", "Delicacy": "#F5E3E2", "Shrinking Violet": "#F4E1E6", "Brilliant White": "#EDF1FE", "Cloud Dancer": "#F0EEE9", "Star White": "#EFEFE8", "Marshmallow": "#F0EEE4", "Lily White": "#E2E2DA", "Cannoli Cream": "#F0EFE2", "Mystic Blue": "#E1E3DE", "Bit of Blue": "#E2EAEB", "Billowing Sail": "#D8E7E7", "Blanc de Blanc": "#E7E9E7", "Tofu": "#E8E3D9", "Summer Shower": "#E5EBE3", "Ice": "#E0E4D9", "Lightest Sky": "#E4EADF", "Hint of Mint": "#D8EBE6",
    // 12-xxxx
    "White Swan": "#E4D7C5", "White Asparagus": "#E1DBC8", "Bone White": "#D7D0C0", "Meadow Mist": "#D3DEC4", "Canary Green": "#D6DEC9", "Ambrosia": "#D2E7CA", "Pistachio Shell": "#D7CFBB", "Patina Green": "#B9EAB3", "Whitecap Gray": "#E0D5C6", "Asparagus Green": "#D2CDB4", "Lime Cream": "#D7E8BC", "Seafoam Green": "#CBD5B1", "White Jade": "#D4DBB2", "Gleam": "#BFD1AD", "Butterfly": "#CADEA5", "Light Gray": "#DAD8C9", "Hay": "#D3CCA3", "Mellow Green": "#D5D593", "Daiquiri Green": "#C9D77E", "Pale Lime Yellow": "#DFE69F", "Young Wheat": "#E1E3A9", "Citron": "#DFDE9B", "Luminary Green": "#E3EAA5", "Charlock": "#E5E790", "Eggnog": "#ECE1D3", "Angora": "#DFD1BB", "Green Essence": "#E9EAC8", "Dusty Yellow": "#D4CC9A", "Lemon Grass": "#DCD494", "Canary Yellow": "#DFD87E", "Aurora": "#EDDD59", "Blazing Yellow": "#FEE715", "Celandine": "#EBDF67", "Seedpearl": "#E6DAC4", "White Smoke": "#EDDCC9", "Macadamia": "#E4CFB6", "Navajo": "#EFDCC3", "Lemon Meringue": "#F6E199", "Vanilla": "#F4E1C1", "Almond Oil": "#F4E4C1", "Cornhusk": "#F2D6AE", "Double Cream": "#F3E0AC", "Anise Flower": "#F4E3B5", "Pineapple Slice": "#E7D391", "Mellow Yellow": "#F0DD9D", "Lemonade": "#F0E79D", "French Vanilla": "#EFE1A7", "Sunshine": "#FADE85", "Sundress": "#EBCF89", "Lemon Drop": "#FDD878", "Goldfinch": "#F8DC6C", "Yellow Cream": "#EFDC75", "Limelight": "#F0E87D", "Sunny Lime": "#DFEF87", "Lemon Verbena": "#F3E779", "Buttercup": "#FAE03C", "Yarrow": "#FACE6D", "Cloud Cream": "#E6DDC5", "Rutabaga": "#ECDDBE", "Sun Kiss": "#EBD1BB", "Dawn": "#EBD2B7", "Alabaster Gleam": "#F0DEBD", "Autumn Blonde": "#EED0AE", "Vanilla Custard": "#F3E0BE", "Apricot Gelato": "#F5D7AF", "Golden Fleece": "#F2D1A0", "Pale Banana": "#FAE199", "Popcorn": "#F8DE8D", "Golden Haze": "#FBD897", "Lamb's Wool": "#E5D0B1", "Nude": "#F2D3BC", "Tender Peach": "#F8D5B8", "Alesan": "#F1CEB3", "Pale Peach": "#FED1BD", "Bleached Apricot": "#FCCAAC", "Golden Straw": "#E6BD8F", "Novelle Peach": "#E7CFBD", "Mother of Pearl": "#E9D4C3", "Pastel Rose Tan": "#E9D1BF", "Linen": "#EDD2C0", "Vanilla Cream": "#F4D8C6", "Scallop Shell": "#FBD8C9", "Peach Purée": "#EFCFBA", "Sheer Pink": "#F6E5DB", "Pink Champagne": "#F0D8CC", "Dew": "#EEDED1", "Crème de Pêche": "#F5D6C6", "Silver Peony": "#E7CFC7", "Pearl Blush": "#F4CEC5", "Soft Pink": "#F2D8CD", "Veiled Rose": "#F8CDC9", "Pearl": "#F9DBD8", "Heavenly Pink": "#F4DEDE", "Blushing Bride": "#FBD3D9", "Tapioca": "#DCCDBC", "Pink Tint": "#DBCBBD", "Crystal Pink": "#EDD0CE", "Pink Dogwood": "#F7D1D1", "Crystal Rose": "#FDC3C6", "Mary's Rose": "#F7D1D4", "Mauve Morn": "#ECD6D6", "Almost Mauve": "#E7DCD9", "Morganite": "#DFCDC6", "Mauve Chalk": "#E5D0CF", "Light Lilac": "#DEC6D3", "Primrose Pink": "#EED4D9", "Cradle Pink": "#EDD0DD", "Barely Pink": "#F8D7DD", "Rose Water": "#F8E0E7", "Almond Milk": "#D6CEBE", "Vaporous Gray": "#DFDDD7", "Bluewash": "#E2E6E0", "Spa Blue": "#D3DEDF", "Barely Blue": "#DDE0DF", "Skylight": "#C8E0E0", "Pastel Blue": "#BCD3D5", "Clearwater": "#AAD5DB", "Starlight Blue": "#B5CED4", "Whispering Blue": "#C9DCDC", "Blue Blush": "#D6DBD9", "Wan Blue": "#CBDCDF", "Chalk Blue": "#CCDAD7", "Icicle": "#DADCD0", "Turtledove": "#DED7C8", "Murmur": "#D2D8D2", "Morning Mist": "#CFDFDB", "Blue Glass": "#C6E3E1", "Soothing Sea": "#C3E9E4", "Sprout Green": "#CBD7D2", "Blue Flower": "#D0D9D4", "Whisper Green": "#E0E6D7", "Opal Blue": "#C3DDD6", "Aqua Glass": "#D2E8E0", "Moonlight Jade": "#C7E5DF", "Fair Aqua": "#B8E2DC", "Bleached Aqua": "#BCE3DF", "Clearly Aqua": "#CEE1D4", "Glacier": "#C3DBD4", "Dusty Aqua": "#C0DCCD", "Bay": "#BAE5D6", "Hushed Green": "#D8E9E5", "Zephyr Blue": "#D3D9D1", "Honeydew": "#BAE1D3", "Silver Green": "#D7D7C7", "Milky Green": "#CFDBD1", "Fairest Jade": "#D8E3D7", "Frost": "#DDE2D6", "Phantom Green": "#DCE4D7",
    // 13-xxxx
    "Moonbeam": "#CDC6BD", "White Sand": "#DBD5D1", "Dewkist": "#C4D1C2", "Seacrest": "#BFD1B3", "Pastel Green": "#B4D3B2", "Green Ash": "#A0DAA9", "Fog Green": "#C2CBB4", "Tender Greens": "#C5CFB6", "Reed": "#C3D3A8", "Paradise Green": "#B2E79F", "Pistachio Green": "#A9D39E", "Lily Green": "#C5CF98", "Shadow Lime": "#CFE09D", "Lettuce Green": "#BED38E", "Sap Green": "#AFCB80", "Lima Bean": "#E1D590", "Oatmeal": "#CBC3B4", "Gray Morn": "#CABEB5", "Green Glow": "#B0C965", "Lime Popsicle": "#C0DB3A", "Frozen Dew": "#D8CFB2", "Pale Green": "#CBCE91", "Lime Sherbet": "#CDD78A", "Celery Green": "#C5CC7B", "Sharp Green": "#C6E67A", "Wild Lime": "#C3D363", "Lime Punch": "#C0D725", "Fog": "#D0C5B1", "Aloe Wash": "#D0D3B7", "Moth": "#D2CBAF", "Chino Green": "#D9CAA5", "Garden Glade": "#DCD8A8", "Golden Mist": "#D5CD94", "Endive": "#D2CC81", "Chardonnay": "#E7DF99", "Acacia": "#DACD65", "Golden Kiwi": "#F3DD3E", "Limeade": "#D3D95F", "Meadowlark": "#EAD94E", "Green Sheen": "#D9CE52", "Sulphur Spring": "#D5D717", "Evening Primrose": "#CCDB1E", "Putty": "#D4CAB0", "Sea Mist": "#D8C9A3", "Custard": "#E5D68E", "Raffia": "#DAC483", "Cream Gold": "#DEC05F", "Maize": "#EEC843", "Lemon": "#F3BF08", "Primrose Yellow": "#F6D155", "Lemon Zest": "#F9D857", "Dandelion": "#FFD02E", "Solar Power": "#F4BF3A", "Summer Melon": "#EAD3AE", "Banana Crepe": "#E7D3AD", "Sunlight": "#EDD59E", "Snapdragon": "#FED777", "Habañero Gold": "#FED450", "Aspen Gold": "#FFD662", "Minion Yellow": "#FED55D", "Vibrant Yellow": "#FFDA29", "Lemon Chrome": "#FFC300", "Birch": "#DDD5C7", "Sandshell": "#D8CCBB", "Parchment": "#DFD1BE", "Reed Yellow": "#DCC99E", "Chamomile": "#E8D0A7", "Italian Straw": "#E7D1A1", "Soybean": "#D2C29D", "Straw": "#E0C992", "Cornsilk": "#EDC373", "Flax": "#FFC87D", "Golden Cream": "#F7BF68", "Sunset Gold": "#F7C46C", "Banana Cream": "#FFCF73", "Amber Yellow": "#FAB75A", "Pale Marigold": "#FFC66E", "Jurassic Gold": "#E7AA56", "Banana": "#FCB953", "Crème Brûlée": "#DBCCB5", "Oyster White": "#D2CAAF", "Bleached Sand": "#DACCB4", "Biscotti": "#DAC7AB", "Gray Sand": "#E5CCAF", "Ivory Cream": "#DAC0A7", "Frosted Almond": "#D2C2AC", "Appleblossom": "#DDBCA0", "Mellow Buff": "#D8B998", "Honey Peach": "#DCBD9E", "Wheat": "#DEC5A5", "Almond Cream": "#F4C29F", "Desert Dust": "#E3BC8E", "Cream Blush": "#F8C19A", "Apricot Ice": "#FBBE99", "Prairie Sunset": "#FFBB9E", "Caramel Cream": "#F4BA94", "Peach Fuzz": "#FFBE98", "Buff": "#EBC396", "Impala": "#F8CE97", "Creampuff": "#FFCDA8", "Apricot Cream": "#F1BD89", "Sunburst": "#F6C289", "Apricot Sherbet": "#FACD9E", "Brown Rice": "#C7BBA4", "Sand Dollar": "#DECDBE", "Whisper Pink": "#DACBBE", "Cream Tan": "#E4C7B8", "Bisque": "#EDCAB5", "Bellini": "#F4C9B1", "Peach Quartz": "#F5B895", "Peachy Keen": "#E2BDB3", "Brazilian Sand": "#DACAB7", "English Rose": "#F4C6C3", "Tropical Peach": "#FFC4B2", "Pale Dogwood": "#EDCDC2", "Shell": "#E1CFC6", "Cloud Pink": "#F5D1C8", "Creole Pink": "#F7D5CC", "Chintz Rose": "#EEC4BE", "Seashell Pink": "#F7C8C2", "Peach Blush": "#E4CCC6", "Impatiens Pink": "#FFC4BC", "Pink Salt": "#F7CDC7", "Gossamer Pink": "#FAC8C3", "Rose Quartz": "#F7CAC9", "Chalk Pink": "#E6C5CA", "Rose Shadow": "#F9C2CD", "Potpourri": "#E7C9CA", "Strawberry Cream": "#F4C3C4", "Almond Blossom": "#F5BEC7", "Orchid Pink": "#F3BBCA", "Fairy Tale": "#F2C1D1", "Pale Lilac": "#E1C6CC", "Parfait Pink": "#E9C3CF", "Pink Mist": "#E6BCCD", "Pink Lady": "#EFC1D6", "Ballerina": "#F2CFDC", "Ballet Slipper": "#EBCED5", "Cherry Blossom": "#F7CEE0", "Lilac Snow": "#E0C7D7", "Orchid Ice": "#E0D0DB", "Crystal Gray": "#D7CBC4", "Orchid Tint": "#DBD2DB", "Lilac Ash": "#D7CDCD", "Gray Lilac": "#D4CACD", "Orchid Hush": "#CEC3D2", "Lavender Fog": "#D2C4D6", "Halogen Blue": "#BDC6DC", "Illusion Blue": "#C9D3DC", "Antarctica": "#C6C5C6", "Lilac Hint": "#D0D0DA", "Nimbus Cloud": "#D5D5D8", "Arctic Ice": "#BFC7D6", "Plein Air": "#BFCAD6", "Omphalodes": "#B5CEDF", "Oyster Mushroom": "#C3C6C8", "Dawn Blue": "#CACCCB", "Ballad Blue": "#C0CEDA", "Foggy Dew": "#D1D5D0", "Baby Blue": "#B5C7D3", "Silver Birch": "#D2CFC4", "Ice Flow": "#C6D2D2", "Misty Blue": "#BFCDCC", "Blue Glow": "#B2D4DD", "Crystal Blue": "#A1C8DB", "Tanager Turquoise": "#91DCE8", "Pale Blue": "#C4D6D3", "Plume": "#A5CFD5", "Limpet Shell": "#98DDDE", "Blue Light": "#ACDFDD", "Blue Tint": "#9FD9D7", "Rainy Day": "#CFC8BD", "Pale Aqua": "#C1CCC2", "Icy Morn": "#B0D3D1", "Pastel Turquoise": "#99C5C4", "Aruba Blue": "#81D7D3", "Yucca": "#A1D7C9", "Iced Aqua": "#ABD3DB", "Beach Glass": "#96DFCE", "Ice Green": "#87D8C3", "Cabbage": "#87D7BE", "Gossamer Green": "#B2CFBE", "Bird's Egg Green": "#AACCB9", "Almost Aqua": "#CAD3C1", "Spray": "#BED3BB", "Misty Jade": "#BCD9C8", "Brook Green": "#AFDDCC", "Celadon Tint": "#CBCEBE", "Green Tint": "#C5CCC0", "Green Lily": "#C1CEC1", "Celadon": "#B8CCBA", "Mist Green": "#AACEBC", "Bok Choy": "#BCCAB3",
    // 14-xxxx
    "Silver Gray": "#C1B7B0", "Pumice Stone": "#CAC2B9", "Overcast": "#C3BDAB", "Castle Wall": "#C8C1AB", "Celadon Green": "#B5C1A5", "Foam Green": "#B4C79C", "Margarita": "#B5C38E", "Nile Green": "#A7C796", "Arcadian Green": "#A3C893", "Greengage": "#8BC28C", "Summer Green": "#7ED37F", "Tidal Foam": "#BFB9A3", "Lint": "#B6BA99", "Seedling": "#C0CBA1", "Nile": "#B4BB85", "Opaline Green": "#A3C57D", "Jade Lime": "#A1CA7B", "Bright Lime Green": "#97BC62", "Acid Lime": "#BADF30", "Bog": "#BAB696", "Beechnut": "#C2C18D", "Green Banana": "#BABC72", "Bright Chartreuse": "#B5BF50", "Tender Shoots": "#B5CC39", "Lime Green": "#9FC131", "Green Haze": "#CAC4A4", "Dried Moss": "#CCB97E", "Shadow Green": "#CFC486", "Muted Lime": "#D1C87C", "Celery": "#CEC153", "Cement": "#C4B6A6", "Hemp": "#C0AD7C", "Bamboo": "#D2B04C", "Super Lemon": "#E4BF45", "Sulphur": "#DDB614", "Empire Yellow": "#F7D000", "Cyber Yellow": "#FFD400", "Pampas": "#CFBB7B", "Dusky Citron": "#E3CC81", "Misted Yellow": "#DAB965", "Yolk Yellow": "#E2B051", "Buff Yellow": "#F1BF70", "Mimosa": "#F0C05A", "Daffodil": "#FDC04E", "Samoan Sun": "#FBC85F", "Freesia": "#F3C12C", "Parsnip": "#D6C69A", "Jojoba": "#DABE81", "Sahara Sun": "#DFC08A", "Beeswax": "#EBA851", "Golden Rod": "#E2A829", "Spicy Mustard": "#D8AE47", "Citrus": "#F9AC2F", "Spectra Yellow": "#F7B718", "Champagne Beige": "#B39F8D", "Gravel": "#CBBFA2", "Cocoon": "#C9B27C", "Rattan": "#D1B272", "Ochre": "#D6AF66", "New Wheat": "#D7B57F", "Golden Apricot": "#DDA758", "Amber": "#EFAD55", "Marigold": "#FDAC53", "Warm Apricot": "#FFB865", "Kumquat": "#FBAA4C", "Saffron": "#FFA500", "Peyote": "#C5BBAE", "Oyster Gray": "#CBC1AE", "Wood Ash": "#D7CAB0", "Boulder": "#D1BE9B", "Pebble": "#CAB698", "Marzipan": "#D8C09D", "Almond Buff": "#CCB390", "Beige": "#D5BA98", "Winter Wheat": "#DFC09F", "Apricot Illusion": "#E2C4A6", "Sheepskin": "#DAB58F", "Desert Mist": "#E0B589", "Buff Orange": "#FFBB7C", "Apricot Nectar": "#ECAA79", "Salmon Buff": "#FEAA7B", "Pumpkin": "#F5A26F", "Zinnia": "#FFA010", "Irish Cream": "#C0AC92", "Smoke Gray": "#CEBAA8", "Shifting Sand": "#D8C0AD", "Frappé": "#D1B7A0", "Toasted Almond": "#D2B49C", "Amberlight": "#E2BEA2", "Peach Parfait": "#F8BFA8", "Peach Nougat": "#E6AF91", "Coral Sands": "#EDAA86", "Beach Sand": "#FBB995", "Peach": "#F2A987", "Peach Nectar": "#FFB59B", "Apricot Wash": "#FBAC82", "Peach Cobbler": "#FFB181", "Orange Chiffon": "#F9AA7D", "Mushroom": "#BDACA3", "Rose Dust": "#CDB2A5", "Peach Whip": "#DBBEB7", "Cameo Rose": "#D7B8AB", "Evening Sand": "#DDB6AB", "Pale Blush": "#E4BFB3", "Rose Cloud": "#DBB0A2", "Spanish Villa": "#DFBAA9", "Hazelnut": "#CFB095", "Dusty Pink": "#DEAA9B", "Coral Pink": "#E8A798", "Salmon": "#FAAA94", "Peach Bud": "#FDB2A8", "Peach Melba": "#FBBDAF", "Peach Pearl": "#FFB2A5", "Apricot Blush": "#FEAEA5", "Rose Smoke": "#D3B4AD", "Silver Pink": "#DCB1AF", "Powder Pink": "#ECB2B3", "Blossom": "#F2B2AE", "Peaches N' Cream": "#F4A6A3", "Quartz Pink": "#EFA6AA", "Sepia Rose": "#D4BAB6", "Lotus": "#E2C1C0", "Peachskin": "#DFB8B6", "Coral Blush": "#E6B2B8", "Candy Pink": "#F5B0BD", "Pink Nectar": "#D8AAB7", "Cameo Pink": "#DBA9B8", "Prism Pink": "#F0A1BF", "Lilac Sachet": "#E9ADCA", "Sweet Lilac": "#E8B5CE", "Fragrant Lilac": "#CEADBE", "Winsome Orchid": "#D4B9CB", "Pink Lavender": "#D9AFCA", "Pastel Lavender": "#D8A1C4", "Orchid Bloom": "#C5AECF", "Orchid Petal": "#BFB4CB", "Hushed Violet": "#D1C0BF", "Iris": "#BAAFBC", "Pastel Lilac": "#BDB0D0", "Lilac Marble": "#C3BABF", "Evening Haze": "#BDB8C7", "Lavender Blue": "#C5C0D0", "Raindrops": "#B1AAB3", "Thistle": "#B9B3C5", "Purple Heather": "#BAB8D3", "Zen Blue": "#9FA9BE", "Xenon Blue": "#B7C0D7", "Wind Chime": "#CAC5C2", "Glacier Gray": "#C5C6C7", "Gray Violet": "#BBBCBC", "Micro Chip": "#BABCC0", "Gray Dawn": "#BBC1CC", "Quiet Gray": "#B9BABD", "Heather": "#B7C0D6", "Skyway": "#ADBED3", "Cashmere Blue": "#A5B8D0", "Blue Bell": "#93B4D7", "Airy Blue": "#92B6D5", "Lunar Rock": "#C5C5C5", "Harbor Mist": "#AFB1B4", "Vapor Blue": "#BEBDBD", "Pearl Blue": "#B0B7BE", "Celestial Blue": "#A3B4C4", "Powder Blue": "#96B3D2", "Cloud Blue": "#A2B6B9", "Winter Sky": "#A9C0CB", "Blue Topaz": "#78BDD4", "Corydalis Blue": "#A9CADA", "Aquamarine": "#9DC3D4", "Sea Angel": "#98BFCA", "Cool Blue": "#A5C5D9", "Sky Blue": "#8ABAD3", "Baltic Sea": "#79B5D8", "Moonstruck": "#C2BEB6", "Silver Lining": "#BDB6AB", "Mercury": "#BAC2BA", "Metal": "#BABFBC", "Sky Gray": "#BCC8C6", "Smoke": "#BFC8C3", "Ether": "#9EB6B8", "Stratosphere": "#9EC1CC", "Aquatic": "#99C1CC", "Gulf Stream": "#88C3D0", "Porcelain Blue": "#95C0CB", "Petit four": "#87C2D4", "Bachelor Button": "#4ABBD5", "Antigua Sand": "#83C2CD", "Island Paradise": "#95DEE3", "Tibetan Stone": "#82C2C7", "Blue Fox": "#B9BCB6", "Surf Spray": "#B4C8C2", "Eggshell Blue": "#A3CCC9", "Canal Blue": "#9CC2C5", "Aqua Sky": "#7BC4C4", "Aqua Splash": "#85CED1", "Angel Blue": "#83C5CD", "Blue Radiance": "#58C9D4", "Harbor Gray": "#A8C0BB", "Silver": "#A2A2A1", "Holiday": "#81C3B4", "Bermuda": "#60C9B3", "Cockatoo": "#58C8B6", "Silt Green": "#A9BDB1", "Aqua Foam": "#ADC3B4", "Ocean Wave": "#8EC5B6", "Cascade": "#76C1B2", "Lucite Green": "#7ACCB8", "Opal": "#77CFB7", "Electric Green": "#4BC3A8", "Sea Foam": "#B7C2B2", "Subtle Green": "#B5CBBB", "Grayed Jade": "#9BBEA9", "Neptune Green": "#7FBB9E", "Pelican": "#C1BCAC", "Alfalfa": "#B7B59F", "Cameo Green": "#AAC0AD", "Sprucestone": "#9FC09C", "Meadow": "#8BBA94", "Peapod": "#82B185", "Zephyr Green": "#7CB083", "Absinthe Green": "#76B583", "Spring Bud": "#6BCD9C", "Spring Bouquet": "#6DCE87", "Abbey Stone": "#ABA798",
    // 15-xxxx
    "Dove": "#B3ADA7", "Green Flash": "#79C753", "Spray Green": "#AEA692", "Sage Green": "#B2AC88", "Tarragon": "#A4AE77", "Leaf Green": "#9FAF6C", "Herbal Garden": "#9CAD60", "Parrot Green": "#8DB051", "Greenery": "#88B04B", "Eucalyptus": "#B1A992", "Pale Olive Green": "#B5AD88", "Winter Pear": "#B0B487", "Weeping Willow": "#B3B17B", "Sweet Pea": "#A3A969", "Linden Green": "#C4BF71", "Palm": "#AFAF5E", "Green Oasis": "#B0B454", "Apple Green": "#B5B644", "Jasmine Green": "#7EC845", "Citronelle": "#B8AF23", "Leek Green": "#B7B17A", "Golden Green": "#BDB369", "Cress Green": "#BCA949", "Warm Olive": "#C7B63C", "Ashes of Roses": "#B5ACAB", "Silver Fern": "#BBAA7E", "Southern Moss": "#BCA66A", "Olivenite": "#C1A65C", "Oil Yellow": "#C4A647", "Lemon Curry": "#CDA323", "Ceylon Yellow": "#D4AE40", "Pale Gold": "#BD9865", "Sauterne": "#C5A253", "Chinese Yellow": "#C6973F", "Golden Yellow": "#CB8E16", "Old Gold": "#ECA825", "Mango Mojito": "#D69C2F", "Ginger Root": "#BFA58A", "Iced Coffee": "#B18F6A", "Autumn Blaze": "#D9922E", "Mineral Yellow": "#D39C43", "Artisan's Gold": "#F2AB46", "Golden Glow": "#D99938", "Golden Orange": "#D7942D", "Cadmium Yellow": "#EE9626", "Radiant Yellow": "#FC9E21", "Gold Fusion": "#FFB000", "Travertine": "#AE997D", "Safari": "#BAAA91", "Taos Taupe": "#BFA77F", "Porcini": "#CCA580", "Fall Leaf": "#C9A86A", "Honey Gold": "#D1A054", "Chamois": "#F7B26A", "Butterscotch": "#E19640", "Dark Cheddar": "#E08119", "Iceland Poppy": "#F4963A", "Apricot": "#F19035", "Flame Orange": "#FB8B23", "Tangerine": "#F28A30", "Mock Orange": "#FB8C00", "Peach Amber": "#F89B45", "Inca Gold": "#C18F46", "Spruce Yellow": "#E3A857", "Amber": "#E8A020", "Fire Whirl": "#F86D2C", "Sunset": "#F77D5E", "Fiesta": "#DD4132", "Dusted Clay": "#CD7B6B", "Melon": "#F47A5A", "Salmon Rose": "#EE826A", "Flamingo Pink": "#F3927A", "Shrimp": "#F59584", "Peach Nougat": "#E6AF91", "Dusty Coral": "#E3967A", "Desert Sand": "#D4A17A", "Sand": "#C5A57C", "Prairie": "#C89A70", "Caramel": "#B87750", "Tortoise Shell": "#9B6941", "Warm Taupe": "#AF9483", "Tan": "#B8956A", "Camel": "#B8895A", "Doeskin": "#C4926C", "Khaki": "#C3A882", "Safari": "#B19A7A", "Sand Verbena": "#BC9573", "Warm Sand": "#C0A282", "Golden Sand": "#C8A570", "Beige": "#C6A882",
    // 16-xxxx
    "Warm Taupe": "#AF9483", "Peyote": "#C5BBAE", "Doeskin": "#C4926C", "Caramel": "#B87750", "Tawny": "#A66B3A", "Hazel": "#9B7244", "Brown Rice": "#A68B60", "Warm Beige": "#C2A580", "Almond": "#C9B289", "Classic Camel": "#C09A62", "Ecru": "#D4BC8A", "Natural": "#CDB58A", "Birch": "#B09070", "Tan": "#AE8860", "Sand": "#C2A580", "Warm Sand": "#C0A282", "Desert Mist": "#BEA080", "Burlywood": "#C0965E", "Sahara": "#BD8A4E", "Dark Goldenrod": "#B8851E", "Burnt Sienna": "#C97040", "Copper": "#B56948", "Rust": "#A25240", "Autumn Maple": "#B84830", "Sienna": "#A04028", "Cognac": "#9B3A2A", "Mahogany": "#8B3020", "Auburn": "#903020", "Brick": "#A84030", "Terracotta": "#C05040", "Clay": "#B86050", "Dusty Orange": "#C87048", "Spice": "#B86038", "Paprika": "#B84030", "Pumpkin": "#D07030", "Tangerine": "#E08030", "Amber": "#D09028", "Honey": "#D4A050", "Ochre": "#C89040", "Gold": "#C4882A", "Mustard": "#C4901A", "Goldenrod": "#D4A020",
    // 17-xxxx
    "Artichoke Green": "#7A8060", "Peridot": "#8A9045", "Fern": "#5A8040", "Cypress": "#506838", "Forest Green": "#4A7840", "Basil": "#486040", "Dark Sage": "#607858", "Sage": "#8A9878", "Seagrass": "#789870", "Sea Green": "#5A8870", "Mantis": "#78A858", "Moss": "#788050", "Olive Drab": "#706840", "Dried Herb": "#8A8060", "Khaki": "#988870", "Dusty Olive": "#887858", "Burnished Gold": "#A88A40", "Antique Gold": "#908040", "Dark Harvest": "#806030", "Olive": "#787040", "Dark Olive": "#706838", "Military Olive": "#686040", "Army Green": "#586040", "Hunter Green": "#487040", "Bottle Green": "#385840", "Dark Forest": "#2A5030", "Deep Forest": "#204830",
    // 18-xxxx
    "Smokey Olive": "#6A685D", "Smoky Olive": "#6A685D", "Four Leaf Clover": "#6A7848", "Gunmetal": "#6A7068", "Olivine": "#666B54", "Duck Green": "#487060", "Tarmac": "#606A58", "Rifle Green": "#505840", "Winter Moss": "#606858", "Sea Turtle": "#587060", "Army": "#5A6848", "Bronze Green": "#5A6040", "Moss": "#788050", "Jungle Green": "#507050", "Hunter": "#487040", "Dark Khaki": "#787060", "Capers": "#706850", "Old Sage": "#788878", "Artichoke": "#808868", "Chive": "#708060", "Loden Frost": "#7A8870", "Trekking Green": "#607070", "Balsam": "#5A7068", "Fern": "#6A8A58", "Laurel Wreath": "#607840", "Foliage": "#587848", "Deep Lichen Green": "#587858", "Storm": "#686870", "Slate Gray": "#707878", "Cool Gray": "#7A7A80", "French Gray": "#888890", "Quarry": "#888A90", "Nickel": "#909090", "Steeple Gray": "#888A88", "Monument": "#808080", "Metallic Gray": "#787878", "Steel Gray": "#686868", "Shadow Gray": "#686870", "Quiet Shade": "#707070", "Iron Gate": "#686868", "Castor Gray": "#787878", "Pewter": "#909090", "Paloma": "#9A9A9A", "Frost Gray": "#A0A0A0", "Light Gray": "#B0B0B0", "Pearl Gray": "#C0C0C0",
    // 19-xxxx (darks, blacks, navies)
    "Sky Captain": "#262934", "Jet Black": "#2D2C2F", "Black Beauty": "#202020", "Caviar": "#2A2A2A", "Anthracite": "#303030", "Phantom": "#383838", "Carbon": "#404040", "Dark Shadow": "#484848", "Gunmetal": "#505050", "Charcoal Gray": "#585858", "Asphalt": "#606060", "Dark Gray": "#686868", "Naval": "#1A2A4A", "Navy Peony": "#223A6A", "Dark Navy": "#1A2850", "Parisian Night": "#1A2038", "Naval": "#1A2A4A", "Dark Denim": "#2A3A5A", "Peacoat": "#2A3050", "Blue Wing Teal": "#2A4A58", "Deep Teal": "#1A4A50", "Dark Teal": "#1A4048", "Reflecting Pond": "#2A3840", "Deep Peacock Blue": "#2A4858", "Dark Slate": "#383C48", "Midnight": "#202838", "Outer Space": "#2A3038", "Dark Umber": "#382018", "Dark Brown": "#382010", "Espresso": "#301808", "Coffee Bean": "#281810", "Dark Chocolate": "#302020", "Bitter Chocolate": "#3A2020", "Seal Brown": "#402820", "Dark Mocha": "#3A2818", "Chocolate Fondant": "#3A2020", "Dark Burgundy": "#501828", "Wine": "#601830", "Bordeaux": "#501828", "Dark Red": "#602020", "Deep Claret": "#502030", "Dark Cherry": "#601828", "Tawny Port": "#582028", "Fig": "#602838", "Eggplant": "#502848", "Dark Purple": "#502858", "Blackberry": "#402848", "Midnight Purple": "#302050", "Deep Purple": "#383060", "Dark Violet": "#402868", "Indigo": "#302868", "Dark Indigo": "#282060",
    // Additional common fashion colors
    "True Red": "#CC2229", "Racing Red": "#D52B1E", "Mars Red": "#C5281C", "Flame Scarlet": "#CD212A", "Fiesta": "#DD4132", "Grenadine": "#DC4B36", "Aurora Red": "#C45C51", "Bittersweet": "#B7513F", "Chili": "#A84232", "Marsala": "#96584A", "Baked Clay": "#965038", "Potter's Clay": "#9A5535", "Copper Tan": "#9A6345", "Sequoia": "#9B6048", "Russet Brown": "#8C4A3A", "Burnt Brick": "#923A2A", "Red Ochre": "#A04830", "Arrowwood": "#A06030", "Dark Cheddar": "#E08119", "Harvest Pumpkin": "#E06820", "Autumn Maple": "#B84830", "Russet": "#8A4020", "Sienna": "#A04028", "Cognac": "#9B3A2A", "Adobe": "#B85840", "Chrysanthemum": "#D05A38", "Emberglow": "#D04A30", "Dusty Orange": "#C87048", "Amber": "#D09028", "Melon": "#F47A5A", "Coral": "#F57A60", "Living Coral": "#FF6B6B", "Peach Cobbler": "#FFB181", "Candied Yams": "#D97040", "Apricot Tan": "#C8825A", "Caramel": "#B87750", "Butterum": "#C89858", "Taffy": "#E8A8A0", "Flamingo Pink": "#F3927A",
    // ── Additional TCX colors frequently used in fashion ──
    "White Pepper": "#DBD5D1", "Blanc de Blanc": "#E7E9E7", "Bright Chalk": "#F2F0EB",
    "Pristine White": "#F4F5F0", "Eggshell": "#F1E8DF", "Off White": "#F5F0E8",
    "Optical White": "#F4F5F0", "Natural White": "#F0EBE0", "Warm White": "#EDE3D2",
    "Cool White": "#EDEFEE", "Blue White": "#EFF0F1", "Arctic White": "#EEF0F0",
    "Bone": "#D7D0C0", "Ivory": "#FFFFF0", "Champagne": "#F7E7CE",
    "Powder": "#EDE6DE", "Porcelain": "#F1E8DF", "Alabaster": "#F0E6DC",
    "Antique": "#EDE3D2", "Vintage White": "#EDE0C8", "Oyster": "#D2CAAF",
    "Sea Fog": "#E8E8E4", "Lily": "#F2E8DF", "Whitened": "#EDE9E5",
};

// ─── Pantone name → real TCX hex ──────────────────────────────
// Normalize a string: lowercase, remove accents, collapse whitespace
function _normalizePantone(s) {
    return s.toLowerCase()
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "") // strip accents
        .replace(/[^a-z0-9 ]/g, " ")  // non-alphanumeric → space
        .replace(/\s+/g, " ")         // collapse spaces
        .trim();
}

// Build normalized lookup map once
const _PANTONE_INDEX = (() => {
    const idx = {};
    for (const [name, hex] of Object.entries(PANTONE_TCX)) {
        idx[_normalizePantone(name)] = hex;
    }
    return idx;
})();

// Dynamic cache for names fetched at runtime (not in static DB)
const _PANTONE_RUNTIME_CACHE = {};

function pantoneNameToHex(pantoneName) {
    if (!pantoneName) return null;
    const norm = _normalizePantone(pantoneName);
    // 1. Static database exact match
    if (_PANTONE_INDEX[norm]) return _PANTONE_INDEX[norm];
    // 2. Runtime cache (previously fetched)
    if (_PANTONE_RUNTIME_CACHE[norm]) return _PANTONE_RUNTIME_CACHE[norm];
    return null;
}

// Fetch missing Pantone hex from colorxs.com API (async, caches result)
async function fetchPantoneHex(pantoneName) {
    if (!pantoneName) return null;
    const norm = _normalizePantone(pantoneName);
    if (_PANTONE_INDEX[norm]) return _PANTONE_INDEX[norm];
    if (_PANTONE_RUNTIME_CACHE[norm]) return _PANTONE_RUNTIME_CACHE[norm];
    try {
        // colorxs.com has a search that returns JSON with hex
        const slug = pantoneName.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-");
        const url = `https://www.colorxs.com/api/color/pantone-tcx-${slug}`;
        const r = await fetch(url, { signal: AbortSignal.timeout(3000) });
        if (r.ok) {
            const data = await r.json();
            if (data && data.hex) {
                const hex = "#" + data.hex.replace("#", "");
                _PANTONE_RUNTIME_CACHE[norm] = hex;
                return hex;
            }
        }
    } catch (e) { /* silent fail */ }
    return null;
}

// ─── GMT Color → CSS hex fallback (for when no Pantone match) ──
function gmtColorToHex(name) {
    if (!name) return "#e5e7eb";
    const map = {
        "BLACK": "#1a1a1a", "NAVY": "#1e3a5f", "WHITE": "#f5f5f5",
        "ECRU": "#f0ead6", "IVORY": "#fffff0", "CREAM": "#fffdd0",
        "KHAKI": "#c3b091", "STONE": "#b2a99a", "GREY": "#9ca3af",
        "GRAY": "#9ca3af", "RED": "#dc2626", "BLUE": "#2563eb",
        "GREEN": "#16a34a", "YELLOW": "#eab308", "PINK": "#f472b6",
        "PURPLE": "#9333ea", "BROWN": "#92400e", "ORANGE": "#ea580c",
        "TEAL": "#0d9488", "BURGUNDY": "#800020", "CAMEL": "#c19a6b",
        "BEIGE": "#f5f0e8", "OLIVE": "#6b7c40", "CORAL": "#ff6b6b",
        "MULTI": "linear-gradient(135deg, #f472b6 0%, #60a5fa 50%, #34d399 100%)",
    };
    const key = name.toUpperCase().split(" ").find(w => map[w]) || name.toUpperCase();
    return map[key] || "#cbd5e1";
}

// ─── Resolve best hex for a style row ─────────────────────────
// STRICT PRIORITY: Pantone name → GMT generic fallback
// The Pantone name from GS is ALWAYS tried first.
// GMT color is only used as a last resort visual hint.
function resolveColorHex(gmtColor, pantoneName) {
    // 1. Pantone name from GS — exact match in TCX database
    if (pantoneName && pantoneName.trim()) {
        const hex = pantoneNameToHex(pantoneName.trim());
        if (hex) return hex;
    }
    // 2. GMT name as-is in TCX database (e.g. "Greenery", "Flame Scarlet")
    if (gmtColor && gmtColor.trim()) {
        const hex = pantoneNameToHex(gmtColor.trim());
        if (hex) return hex;
    }
    // 3. Last resort: generic GMT color family (Black, Navy, Red...)
    return gmtColorToHex(gmtColor);
}

// ─── Debug helper: log unresolved Pantone names (dev only) ────
// Call resolveColorHex_debug() in console to see which names are missing
function _debugUnresolvedPantones() {
    const missing = new Set();
    (state.data.style || []).forEach(s => {
        if (s["Pantone"] && !pantoneNameToHex(s["Pantone"].trim())) {
            missing.add(s["Pantone"].trim());
        }
    });
    if (missing.size) {
        console.warn("[Pantone] Ces noms ne sont pas dans la base TCX — ajoutez-les à PANTONE_TCX :", [...missing]);
    } else {
        console.log("[Pantone] Tous les noms Pantone sont résolus ✓");
    }
    return [...missing];
}

// ─── Dashboard Render ──────────────────────────────────────────
function renderDashboard() {
    const el = document.getElementById("dashboard-screen");
    if (!el) return;

    // Populate filter dropdowns with fresh data
    if (typeof populateDashboardFilters === 'function') populateDashboardFilters();

    const details = state.data.details;
    const today = new Date(); today.setHours(0, 0, 0, 0);

    // ── Palette dept colors (cycle per dept within a client)
    const DEPT_COLORS = [
        { stroke: "#7F77DD", bg: "#EEEDFE", text: "#3C3489" },
        { stroke: "#1D9E75", bg: "#E1F5EE", text: "#085041" },
        { stroke: "#EF9F27", bg: "#FAEEDA", text: "#633806" },
        { stroke: "#D4537E", bg: "#FBEAF0", text: "#72243E" },
        { stroke: "#378ADD", bg: "#E6F1FB", text: "#0C447C" },
        { stroke: "#888780", bg: "#F1EFE8", text: "#444441" },
    ];

    // ── Client accent colors
    const CLIENT_ACCENTS = ["#7F77DD", "#1D9E75", "#EF9F27", "#D4537E", "#378ADD", "#888780"];

    // ── Helper: Ex-Fty badge with label
    function exFtyBadge(dateStr) {
        if (!dateStr) return '<div class="dbs-exfty-wrap"><span class="dbs-exfty-lbl">Ex-Fty</span><span class="dbs-exfty none">No date</span></div>';
        const d = new Date(dateStr); d.setHours(0, 0, 0, 0);
        const diff = Math.round((d - today) / 86400000);
        const label = d.toLocaleDateString("fr-FR", { day: "2-digit", month: "short" });
        const cls = diff < 0 ? "late" : diff <= 14 ? "near" : "ok";
        return '<div class="dbs-exfty-wrap"><span class="dbs-exfty-lbl">Ex-Fty</span><span class="dbs-exfty ' + cls + '">' + label + '</span></div>';
    }

    // ── Build donut SVG for a client's dept breakdown
    function buildDonut(depts, deptDataArr) {
        const R = 21, CX = 30, CY = 30, SW = 8;
        const circ = 2 * Math.PI * R;
        const totalQty = deptDataArr.reduce((s, d) => s + d.qty, 0) || 1;
        let offset = 0;
        let arcs = '';
        deptDataArr.forEach((d, i) => {
            const pct = d.qty / totalQty;
            const len = Math.max(pct * circ - 1, 0);
            arcs += '<circle cx="' + CX + '" cy="' + CY + '" r="' + R + '" fill="none" stroke="' + DEPT_COLORS[i % DEPT_COLORS.length].stroke + '" stroke-width="' + SW + '" stroke-dasharray="' + len.toFixed(1) + ' ' + circ.toFixed(1) + '" stroke-dashoffset="' + (-offset).toFixed(1) + '"/>';
            offset += pct * circ;
        });
        return '<svg width="60" height="60" viewBox="0 0 60 60" style="display:block;transform:rotate(-90deg)">' +
            '<circle cx="' + CX + '" cy="' + CY + '" r="' + R + '" fill="none" stroke="var(--dbs-track)" stroke-width="' + SW + '"/>' +
            arcs + '</svg>';
    }

    // ── Build legend rows (option C — colored badge for style count)
    function buildLegend(deptDataArr) {
        return deptDataArr.map((d, i) => {
            const c = DEPT_COLORS[i % DEPT_COLORS.length];
            return '<div class="dbs-dl-row">' +
                '<span class="dbs-dl-dot" style="background:' + c.stroke + '"></span>' +
                '<span class="dbs-dl-dept">' + esc(d.dept) + '</span>' +
                '<span class="dbs-dl-qty">' + d.qty.toLocaleString("fr-FR") + ' u.</span>' +
                '<span class="dbs-dl-badge" style="background:' + c.bg + ';color:' + c.text + '">' + d.nStyles + '</span>' +
                '</div>';
        }).join("");
    }

    // ── Group by Saison
    const saisons = [...new Set(details.map(r => r["Full Season"] || r["SEASON"] || "").filter(Boolean))].sort();
    const noSaison = details.filter(r => !r["Full Season"] && !r["SEASON"]);
    if (noSaison.length) saisons.push("—");

    const saisonBlocks = saisons.map((saison, si) => {
        const sRows = saison === "—" ? noSaison : details.filter(r => (r["Full Season"] || r["SEASON"] || "") === saison);
        const sTotal = sRows.reduce((s, r) => s + (+r["Conf Total"] || 0), 0);
        const sClients = [...new Set(sRows.map(r => r.Client || r["Coll"] || "").filter(Boolean))];
        const pillCls = si === 0 ? "aw" : si === 1 ? "ss" : "other";

        // ── Per client
        const clientBlocks = sClients.sort().map((client, ci) => {
            const cRows = sRows.filter(r => (r.Client || r["Coll"] || "") === client);
            const cTotal = cRows.reduce((s, r) => s + (+r["Conf Total"] || 0), 0);
            const cStyles = cRows.length;
            const initials = client.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();
            const accentColor = CLIENT_ACCENTS[ci % CLIENT_ACCENTS.length];

            const depts = [...new Set(cRows.map(r => r["Age Group"] || "").filter(Boolean))].sort();
            const deptDataArr = depts.map((dept, di) => {
                const dRows = cRows.filter(r => (r["Age Group"] || "") === dept);
                return { dept, qty: dRows.reduce((s, r) => s + (+r["Conf Total"] || 0), 0), nStyles: dRows.length, rows: dRows, di };
            });

            // ── Style cards per dept
            const deptSections = deptDataArr.map((dd, di) => {
                const c = DEPT_COLORS[di % DEPT_COLORS.length];
                const cards = dd.rows.map((r, cardIdx) => {
                    const qty = r["Conf Total"] ? (+r["Conf Total"]).toLocaleString("fr-FR") + ' u.' : '<span class="dbs-dim">—</span>';
                    // PSD = colonne "PSD" de Details (date ou texte comme "All OK", "In House")
                    const _psd = _psdInfo(r.PSD);
                    const psd = _psd.date
                        ? _psd.date.toLocaleDateString("fr-FR", { day: "2-digit", month: "short" })
                        : (_psd.text ? esc(_psd.text) : '<span class="dbs-dim">—</span>');
                    const cost = r["Approved Price $"] ? '$' + r["Approved Price $"] : (r["Target Price $"] ? '$' + r["Target Price $"] : '<span class="dbs-dim">—</span>');
                    const fab = r["FABRIC"] ? esc(r["FABRIC"]) : '<span class="dbs-dim">—</span>';
                    const desc = esc(r["Theme"] || r["Style Type"] || "");

                    // ── New Card Detail Fields
                    const clientVal = r["Client"] ? esc(r["Client"]) : '<span class="dbs-dim">—</span>';
                    const collVal = r["Coll"] ? esc(r["Coll"]) : '<span class="dbs-dim">—</span>';
                    const ctlStyleRefVal = r["CTLStyleRef"] ? esc(r["CTLStyleRef"]) : '<span class="dbs-dim">—</span>';
                    const styleTypeVal = r["Style Type"] ? esc(r["Style Type"]) : '<span class="dbs-dim">—</span>';
                    const ageGroupVal = r["Age Group"] ? esc(r["Age Group"]) : '<span class="dbs-dim">—</span>';
                    const approvedPriceVal = r["Approved Price $"] ? '$' + esc(r["Approved Price $"]) : '<span class="dbs-dim">—</span>';

                    // ── Cross-data: ordering rows for this style
                    const orderRows = (state.data.ordering || []).filter(o =>
                        o.Style === (r["Cust Style Ref"] || r.Style || "") && o.Client === (r.Client || r["Coll"] || "")
                    );
                    const isDelivered = orderRows.some(o =>
                        String(o["Delivery Status"] || "").trim().toLowerCase() === "delivered"
                    );

                    // ── PPS sample : Type contient "PPS", Approval = Approved ou Rejected
                    const ppsSamples = (state.data.sample || []).filter(s =>
                        s.Style === (r["Cust Style Ref"] || r.Style || "") &&
                        s.Client === (r.Client || r["Coll"] || "") &&
                        /pps/i.test(s.Type || "")
                    );
                    // Prendre le plus récent PPS (dernier dans la liste)
                    const ppsRow = ppsSamples.length > 0 ? ppsSamples[ppsSamples.length - 1] : null;
                    const ppsApproval = ppsRow ? String(ppsRow.Approval || "").trim().toLowerCase() : "";

                    // Date PPS : Received Date en priorité, sinon Sending Date, sinon SRS Date
                    let ppsBadge = "";
                    if (ppsRow && (ppsApproval === "approved" || ppsApproval === "rejected")) {
                        const rawPpsDate = ppsRow["Received Date"] || ppsRow["Sending Date"] || ppsRow["SRS Date"] || "";
                        let ppsDateLabel = "";
                        if (rawPpsDate) {
                            try { ppsDateLabel = new Date(rawPpsDate).toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" }); } catch(e) {}
                        }
                        if (ppsApproval === "approved") {
                            ppsBadge = '<div class="dbs-pps-badge dbs-pps-ok">' +
                                '<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="13" height="13" style="flex-shrink:0"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>' +
                                '<div class="dbs-pps-text"><span class="dbs-pps-label">PPS approuvé</span>' +
                                (ppsDateLabel ? '<span class="dbs-pps-date">' + ppsDateLabel + '</span>' : '') +
                                '</div></div>';
                        } else {
                            ppsBadge = '<div class="dbs-pps-badge dbs-pps-ko">' +
                                '<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="13" height="13" style="flex-shrink:0"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>' +
                                '<div class="dbs-pps-text"><span class="dbs-pps-label">PPS rejeté</span>' +
                                (ppsDateLabel ? '<span class="dbs-pps-date">' + ppsDateLabel + '</span>' : '') +
                                '</div></div>';
                        }
                    }

                    // ── Delivery status badge — logique par dates (priorité descendante)
                    // 1. Delivery Status = Delivered dans ordering → Delivered
                    // 2. Ex-Fty dépassé → Shipped
                    // 3. PSD dépassé → In Production
                    // 4. Sinon → rien
                    let deliveryBadge = "";
                    const _today = new Date(); _today.setHours(0,0,0,0);
                    const _exFtyVal = r["Possible etd"] || r["Possible Vsl date"] || "";
                    const _exFtyDate = _exFtyVal ? new Date(_exFtyVal) : null;
                    const _psdDate   = _psdInfo(r.PSD).date; // PSD de Details (null si texte)
                    if (_exFtyDate) _exFtyDate.setHours(0,0,0,0);
                    if (_psdDate)   _psdDate.setHours(0,0,0,0);

                    if (isDelivered) {
                        deliveryBadge = '<span class="dbs-del-badge dbs-del-delivered">' +
                            '<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="11" height="11"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4"/></svg>' +
                            ' Delivered</span>';
                    } else if (_exFtyDate && _exFtyDate < _today) {
                        deliveryBadge = '<span class="dbs-del-badge dbs-del-shipped">' +
                            '<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="11" height="11"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 17a2 2 0 11-4 0 2 2 0 014 0zM19 17a2 2 0 11-4 0 2 2 0 014 0z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16V6a1 1 0 00-1-1H4a1 1 0 00-1 1v10a1 1 0 001 1h1m8-1a1 1 0 01-1 1H9m4-1V8a1 1 0 011-1h2.586a1 1 0 01.707.293l3.414 3.414a1 1 0 01.293.707V16a1 1 0 01-1 1h-1m-6-1a1 1 0 001 1h1M5 17a2 2 0 104 0m-4 0a2 2 0 114 0m6 0a2 2 0 104 0m-4 0a2 2 0 114 0"/></svg>' +
                            ' Shipped</span>';
                    } else if (_psdDate && _psdDate < _today) {
                        deliveryBadge = '<span class="dbs-del-badge dbs-del-production">' +
                            '<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="11" height="11"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z"/></svg>' +
                            ' In Production</span>';
                    }

                    // ── Color labels from style sheet (real Pantone TCX hex)
                    const styleColors = (state.data.style || []).filter(s => s.Style === r.Style);
                    const colorTags = styleColors.map((s, ci) => {
                        const gmtColor = esc(s["GMT Color"] || "");
                        const pantone = esc(s["Pantone"] || "");
                        if (!gmtColor && !pantone) return '';
                        // Unique ID for async color update
                        const barId = 'cb-' + esc(r["Cust Style Ref"] || "") + '-' + ci;
                        // Resolve color: static DB first (sync), then async fetch if missing
                        const hexSync = resolveColorHex(s["GMT Color"], s["Pantone"]);
                        const needsFetch = hexSync === "#cbd5e1" && s["Pantone"] && s["Pantone"].trim();
                        const barStyle = 'background:' + hexSync;
                        // Schedule async fetch if color not in static DB
                        if (needsFetch) {
                            fetchPantoneHex(s["Pantone"]).then(fetched => {
                                if (fetched) {
                                    const el = document.getElementById(barId);
                                    if (el) el.style.background = fetched;
                                }
                            });
                        }
                        return '<span class="sc-color-tag">' +
                            '<span class="sc-color-bar" id="' + barId + '" style="' + barStyle + '"></span>' +
                            '<span class="sc-color-info">' +
                            '<span class="sc-color-gmt">' + gmtColor + '</span>' +
                            (pantone ? '<span class="sc-color-pantone">' + pantone + '</span>' : '') +
                            '</span>' +
                            '</span>';
                    }).filter(Boolean).join("");
                    const colorWrap = colorTags
                        ? '<div class="sc-colors-wrap sc-colors-text">' +
                        '<span class="sc-colors-lbl">Coloris</span>' +
                        '<div class="sc-color-tags-row">' + colorTags + '</div>' +
                        '</div>'
                        : '';

                    // ── Progress bar supprimée — remplacée par delivery badge

                    // ── Animation delay staggered
                    const delay = (cardIdx * 60) + (di * 30);

                    // ── Image du style
                    const imgUrl = r["_imageUrl"] || "";
                    let imgBlock;
                    if (imgUrl) {
                        const _lbStyle = esc(r.Style || "");
                        const _lbDesc = esc(r["Theme"] || r["Style Type"] || "");
                        imgBlock = '<div class="dbs-sc-img-wrap"><img class="dbs-sc-img" src="' + imgUrl + '" alt="' + _lbStyle + '" loading="lazy" referrerpolicy="no-referrer" onclick="openImageLightbox(this.src, \'' + _lbStyle + '\', \'' + _lbDesc + '\')"/></div>';
                    } else {
                        imgBlock = '<div class="dbs-sc-img-wrap dbs-sc-img-placeholder"><svg xmlns=\'http://www.w3.org/2000/svg\' fill=\'none\' viewBox=\'0 0 24 24\' stroke=\'currentColor\' width=\'28\' height=\'28\' style=\'opacity:.18\'><path stroke-linecap=\'round\' stroke-linejoin=\'round\' stroke-width=\'1.5\' d=\'M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z\'/></svg></div>';
                    }

                    // ── Badges statut commande + sample (PPS + delivery badges rendus plus bas)

                    return '<div class="dbs-sc dbs-sc-v2" style="animation-delay:' + delay + 'ms"' +
                        ' data-style="' + esc((r["Cust Style Ref"] || "").toLowerCase()) + '"' +
                        ' data-ctl="' + esc((r.CTLStyleRef || r["CTL Style Ref"] || "").toLowerCase()) + '"' +
                        ' data-theme="' + esc(String(r["Theme"] || "").trim().toLowerCase()) + '"' +
                        ' data-desc="' + esc((r["Theme"] || r["Style Type"] || "").toLowerCase()) + '"' +
                        ' data-fabric="' + esc((r["FABRIC"] || "").toLowerCase()) + '"' +
                        ' data-client="' + esc((r.Client || r["Coll"] || "").toLowerCase()) + '"' +
                        ' data-style-raw="' + esc(r["Cust Style Ref"] || "") + '"' +
                        ' data-client-raw="' + esc(r.Client || r["Coll"] || "") + '"' +
                        ' data-saison="' + esc(r["Full Season"] || r["SEASON"] || "") + '"' +
                        ' data-dept="' + esc(r["Age Group"] || "") + '"' +
                        ' data-status="' + esc(r.Status || "") + '"' +
                        ' data-costing="' + esc(r.Costing || "") + '"' +
                        ' data-order-qty="' + esc(String(r["Conf Total"] || "")) + '"' +
                        ' data-plc="' + esc(r["PLC Booking"] || "") + '"' +
                        ' data-crp="' + esc(r["CRP Booking"] || "") + '"' +
                        ' data-psd="' + esc(r.PSD || "") + '"' +
                        ' data-exfty="' + esc(r["Possible etd"] || "") + '"' +
                        ' data-comments="' + esc(r.Comments || "") + '"' +
                        ' data-description-full="' + esc(r["Theme"] || r["Style Type"] || "") + '"' +
                        ' data-image-url="' + (r["_imageUrl"] ? esc(r["_imageUrl"]) : "") + '"' +
                        '>' +
                        imgBlock +
                        '<div class="dbs-sc-body">' +
                        // ── Ligne titre : code + badge Ex-Fty
                        '<div class="dbs-sc-head">' +
                        '<div class="dbs-sc-id">' +
                        '<span class="dbs-sc-code">' + esc(r["Cust Style Ref"] || "—") + '</span>' +
                        (desc ? '<span class="dbs-sc-desc">' + desc + '</span>' : '') +
                        '</div>' +
                        exFtyBadge(r["Possible etd"] || r["Possible Vsl date"]) +
                        '</div>' +
                        // ── Coloris
                        (colorWrap ? colorWrap : '') +
                        // ── Séparateur
                        '<div class="dbs-sc-sep"></div>' +
                        // ── Grille de champs
                        '<div class="dbs-sc-fields">' +
                        '<div class="dbs-sf dbs-sf-full"><span class="dbs-sf-l">Client</span><span class="dbs-sf-v">' + clientVal + '</span></div>' +
                        '<div class="dbs-sf"><span class="dbs-sf-l">Coll</span><span class="dbs-sf-v">' + collVal + '</span></div>' +
                        '<div class="dbs-sf"><span class="dbs-sf-l">CTL Style Ref</span><span class="dbs-sf-v">' + ctlStyleRefVal + '</span></div>' +
                        '<div class="dbs-sf"><span class="dbs-sf-l">Style Type</span><span class="dbs-sf-v">' + styleTypeVal + '</span></div>' +
                        '<div class="dbs-sf"><span class="dbs-sf-l">Age Group</span><span class="dbs-sf-v">' + ageGroupVal + '</span></div>' +
                        '<div class="dbs-sf"><span class="dbs-sf-l">Approved Price</span><span class="dbs-sf-v dbs-sf-cost">' + approvedPriceVal + '</span></div>' +
                        '<div class="dbs-sf"><span class="dbs-sf-l">Qty</span><span class="dbs-sf-v">' + qty + '</span></div>' +
                        '<div class="dbs-sf"><span class="dbs-sf-l">PSD</span><span class="dbs-sf-v">' + psd + '</span></div>' +
                        '<div class="dbs-sf dbs-sf-full"><span class="dbs-sf-l">Matière</span><span class="dbs-fab">' + fab + '</span></div>' +
                        '</div>' +
                        // ── PPS badge + delivery badge
                        (ppsBadge ? ppsBadge : '') +
                        (deliveryBadge ? '<div class="dbs-sc-status-row">' + deliveryBadge + '</div>' : '') +
                        '</div>' +
                        '</div>';
                }).join("");

                return '<div class="dbs-dept-grp">' +
                    '<div class="dbs-dept-title">' +
                    '<span class="dbs-dept-name-lbl">' + esc(dd.dept) + '</span>' +
                    '<div class="dbs-dept-line" style="background:' + c.stroke + '"></div>' +
                    '</div>' +
                    '<div class="dbs-cards-wrap">' + cards + '</div>' +
                    '</div>';
            }).join("");

            // ── Bar chart sidebar
            const maxQty = Math.max(...deptDataArr.map(d => d.qty), 1);
            const bars = deptDataArr.map((dd, di) => {
                const c = DEPT_COLORS[di % DEPT_COLORS.length];
                const pct = Math.round((dd.qty / maxQty) * 100);
                const qtyLabel = dd.qty >= 1000 ? (dd.qty / 1000).toFixed(1).replace('.0', '') + 'k' : dd.qty.toString();
                return '<div class="dbs-bar-row">' +
                    '<div class="dbs-bar-dept">' + esc(dd.dept) + '</div>' +
                    '<div class="dbs-bar-track">' +
                    '<div class="dbs-bar-fill" style="width:' + Math.max(pct, 8) + '%;background:linear-gradient(90deg,' + c.stroke + ',' + c.stroke + '99)">' +
                    '<span class="dbs-bar-qty">' + qtyLabel + ' u.</span>' +
                    '</div>' +
                    '</div>' +
                    '<div class="dbs-bar-n" style="color:' + c.text + ';background:' + c.bg + '">' + dd.nStyles + '</div>' +
                    '</div>';
            }).join("");

            return '<div class="dbs-cli-block">' +
                '<div class="dbs-sidebar">' +
                '<div class="dbs-cli-id">' +
                '<div class="dbs-av" style="background:' + accentColor + '1a;color:' + accentColor + '">' + initials + '</div>' +
                '<div>' +
                '<div class="dbs-cli-name">' + esc(client) + '</div>' +
                '<div class="dbs-cli-sub">' + cTotal.toLocaleString("fr-FR") + ' u. &middot; ' + cStyles + ' style' + (cStyles > 1 ? 's' : '') + '</div>' +
                '</div>' +
                '</div>' +
                '<div class="dbs-bar-sep"></div>' +
                '<div class="dbs-bar-chart">' +
                '<div class="dbs-bar-chart-lbl">Répartition par département</div>' +
                bars +
                '</div>' +
                '<div class="dbs-bar-sep"></div>' +
                '<div class="dbs-bar-kpis">' +
                '<div class="dbs-bar-kpi" style="background:' + accentColor + '1a">' +
                '<div class="dbs-bar-kpi-n" style="color:' + accentColor + '">' + cTotal.toLocaleString("fr-FR") + '</div>' +
                '<div class="dbs-bar-kpi-l" style="color:' + accentColor + '">u. total</div>' +
                '</div>' +
                '<div class="dbs-bar-kpi">' +
                '<div class="dbs-bar-kpi-n">' + cStyles + '</div>' +
                '<div class="dbs-bar-kpi-l">styles</div>' +
                '</div>' +
                '</div>' +
                '</div>' +
                '<div class="dbs-main">' + deptSections + '</div>' +
                '</div>';
        }).join("");

        return '<div class="dbs-szn-block">' +
            '<div class="dbs-szn-band">' +
            '<span class="dbs-szn-pill ' + pillCls + '">' + esc(saison) + '</span>' +
            '<div class="dbs-szn-stats">' +
            '<div class="dbs-szn-stat"><span class="dbs-szn-n">' + sRows.length + '</span><span class="dbs-szn-l">styles</span></div>' +
            '<div class="dbs-szn-stat"><span class="dbs-szn-n">' + sTotal.toLocaleString("fr-FR") + '</span><span class="dbs-szn-l">u. total</span></div>' +
            '<div class="dbs-szn-stat"><span class="dbs-szn-n">' + sClients.length + '</span><span class="dbs-szn-l">client' + (sClients.length > 1 ? 's' : '') + '</span></div>' +
            '</div>' +
            '</div>' +
            clientBlocks +
            '</div>';
    }).join("");

    // ── Date
    const dateStr = today.toLocaleDateString("fr-FR", { weekday: "long", day: "2-digit", month: "long", year: "numeric" });
    const dateCapitalized = dateStr.charAt(0).toUpperCase() + dateStr.slice(1);

    el.innerHTML =
        (saisonBlocks || '<p style="color:var(--text-muted);padding:2rem">Aucune donn\u00e9e.</p>');

    // ── Dashboard intelligence sections (merged from injection) ──
    const _dsEl = document.getElementById("dashboard-screen");
    // Re-apply active dashboard filters after render
    if (typeof applyDashboardFilters === 'function') applyDashboardFilters();
}

// ─── KPIs ─────────────────────────────────────────────────────
function renderKPIs() {
    const cfg = SHEET_CONFIG[state.activeSheet];
    const rows = state.data[state.activeSheet];
    kpiGrid.innerHTML = cfg.kpis.map(k => `
    <div class="kpi-stat">
      <div class="kpi-stat-icon ${k.colorClass}">${k.icon}</div>
      <div class="kpi-stat-body">
        <div class="kpi-stat-value">${k.compute(rows)}</div>
        <div class="kpi-stat-label">${k.label}</div>
      </div>
    </div>`).join("");

}

function openTimeline() {
    let overlay = document.getElementById("timeline-overlay");
    if (!overlay) {
        overlay = document.createElement("div");
        overlay.id = "timeline-overlay";
        overlay.className = "modal-overlay";
        overlay.innerHTML = `
        <div class="modal timeline-modal">
            <div class="modal-header">
                <div>
                    <div class="modal-title">📅 Timeline des Commandes</div>
                    <div class="modal-subtitle" id="timeline-subtitle">Vue Gantt par style & couleur</div>
                </div>
                <button class="btn-close" onclick="closeTimeline()">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
                </button>
            </div>
            <div class="modal-body" id="timeline-body" style="overflow-x:auto;"></div>
        </div>`;
        document.body.appendChild(overlay);
    }
    renderTimeline();
    overlay.classList.add("open");
}

function closeTimeline() {
    const o = document.getElementById("timeline-overlay");
    if (o) o.classList.remove("open");
}

function renderTimeline() {
    const rows = state.data.ordering.filter(r => r["Ready Date"] && r.Status !== "Cancelled");
    const body = document.getElementById("timeline-body");
    if (!rows.length) { body.innerHTML = `<p style="color:var(--text-muted);padding:2rem;text-align:center;">Aucune commande avec Ready Date.</p>`; return; }

    const today = new Date(); today.setHours(0, 0, 0, 0);
    const rDates = rows.map(r => new Date(r["Ready Date"]));
    const poDates = rows.filter(r => r["PO Date"]).map(r => new Date(r["PO Date"])).sort((a, b) => a - b);
    const rangeStart = poDates.length ? new Date(Math.min(poDates[0].getTime(), today.getTime() - 21 * 86400000)) : new Date(today.getTime() - 21 * 86400000);
    const rangeEnd = new Date(Math.max(...rDates.map(d => d.getTime())) + 14 * 86400000);
    const totalMs = rangeEnd - rangeStart;

    const pct = (date) => Math.max(0, Math.min(100, ((date - rangeStart) / totalMs) * 100));

    // Tick marks every ~10% of range
    const tickCount = 8;
    let ticks = "";
    for (let i = 0; i <= tickCount; i++) {
        const tickDate = new Date(rangeStart.getTime() + (totalMs * i / tickCount));
        ticks += `<div class="tl-tick" style="left:${(i / tickCount * 100).toFixed(1)}%">${tickDate.toLocaleDateString("fr-FR", { day: "2-digit", month: "short" })}</div>`;
    }

    const todayPct = pct(today);
    const todayMark = `<div class="tl-today" style="left:${todayPct.toFixed(1)}%"><span>Auj.</span></div>`;

    // Group by client+style
    const groups = {};
    rows.forEach(r => {
        const k = `${r.Client}||${r.Style}`;
        if (!groups[k]) groups[k] = { client: r.Client, style: r.Style, desc: r.StyleDescription || r.Description || "", rows: [] };
        groups[k].rows.push(r);
    });

    let gantt = "";
    Object.values(groups).forEach(g => {
        gantt += `<div class="tl-group-header"><span class="client-badge" style="font-size:0.68rem;">${esc(g.client)}</span> <strong>${esc(g.style)}</strong> <span class="tl-desc">${esc(g.desc)}</span></div>`;
        g.rows.forEach(r => {
            const track = computeDeliveryTrack(r);
            const rdDate = new Date(r["Ready Date"]);
            const start = r["PO Date"] ? new Date(r["PO Date"]) : new Date(rdDate.getTime() - 60 * 86400000);
            const barLeft = pct(start).toFixed(1);
            const barW = Math.max((pct(rdDate) - pct(start)).toFixed(1), 1);
            const rdFmt = rdDate.toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" });
            const delBadge = r["Delivery Status"] ? `<span class="delivery-badge del-${r["Delivery Status"].toLowerCase().replace(" ", "")} tl-del">${r["Delivery Status"]}</span>` : "";

            gantt += `
            <div class="tl-row">
                <div class="tl-label">${esc(r.Color || "—")} ${delBadge}</div>
                <div class="tl-track-wrap">
                    <div class="tl-bar ${track.cls}" style="left:${barLeft}%;width:${barW}%" title="${esc(r.Style)} ${esc(r.Color)} → ${rdFmt}">
                        <span class="tl-bar-label">${rdFmt}</span>
                    </div>
                </div>
            </div>`;
        });
    });

    document.getElementById("timeline-subtitle").textContent = `${rows.length} commande(s) · ${Object.keys(groups).length} style(s)`;
    body.innerHTML = `
    <div class="timeline-wrap">
        <div class="tl-header-row">
            <div class="tl-label-col"></div>
            <div class="tl-chart-col">
                <div class="tl-ticks">${ticks}</div>
                ${todayMark}
            </div>
        </div>
        ${gantt}
    </div>
    <div class="tl-legend">
        <span class="tl-leg track-ok">■ On Track</span>
        <span class="tl-leg track-atrisk">■ At Risk</span>
        <span class="tl-leg track-late">■ Late</span>
        <span class="tl-leg track-delivered">■ Delivered</span>
        <span class="tl-leg track-cancelled">■ Cancelled</span>
    </div>`;
}

// ─── Filters ──────────────────────────────────────────────────
function setupSearchAndFilter() {
    searchInput.addEventListener("input", e => { state.searchQuery = e.target.value.toLowerCase().trim(); applyFilters(); });
    deptFilter.addEventListener("change", e => { state.filterDept = e.target.value; applyFilters(); });
    if (clientFilter) clientFilter.addEventListener("change", e => { state.filterClient = e.target.value; applyFilters(); });
}

// ─── Double-click Inline Cell Editing ──────────────────────────
function setupDoubleclickEditing() {
    if (!tableBody) return;

    tableBody.addEventListener("dblclick", (e) => {
        const td = e.target.closest("td.editable-cell");
        if (!td || td.classList.contains("editing-cell")) return;

        const rowIndex = parseInt(td.dataset.rowIndex, 10);
        const colKey = td.dataset.key;
        if (isNaN(rowIndex) || !colKey) return;

        const cfg = SHEET_CONFIG[state.activeSheet];
        if (!cfg) return;

        const col = cfg.cols.find(c => c.key === colKey);
        if (!col) return;

        // Double check read-only/formula fields
        const colLabel = (col.label || "").toLowerCase();
        const isFormula = colLabel.includes("balance") || colLabel.includes("reste") || colLabel.includes("diff") || colLabel.includes("écart") || colLabel.includes("ecart") || colLabel.includes("excess");
        if (isFormula) return;

        // Get row data
        const sheetRows = state.data[state.activeSheet] || [];
        const row = sheetRows.find(r => r._rowIndex === rowIndex);
        if (!row) return;

        // Current raw value
        const rawVal = row[colKey] ?? "";

        // Mark td as editing
        td.classList.add("editing-cell");
        const originalHTML = td.innerHTML;
        td.innerHTML = "";

        let input;
        if (col.type === "select") {
            input = document.createElement("select");
            input.className = "inline-edit-select";
            const opts = (col.options || []).map(o => {
                const opt = document.createElement("option");
                opt.value = o;
                opt.textContent = o || "— Choisir —";
                if (o === rawVal) opt.selected = true;
                return opt;
            });
            opts.forEach(opt => input.appendChild(opt));
        } else if (col.type === "textarea") {
            input = document.createElement("textarea");
            input.className = "inline-edit-textarea";
            input.value = rawVal;
        } else if (col.type === "date") {
            input = document.createElement("input");
            input.type = "date";
            input.className = "inline-edit-input";
            input.value = toISODateValue(rawVal);
        } else if (col.type === "psd") {
            // PSD : soit une date, soit « All OK » / « In House »
            input = document.createElement("input");
            input.type = "date";
            input.className = "inline-edit-input";
            input.value = toISODateValue(rawVal);
            input.dataset.psd = "1";
        } else if (col.type === "number") {
            input = document.createElement("input");
            input.type = "number";
            input.className = "inline-edit-input";
            input.value = rawVal;
        } else {
            input = document.createElement("input");
            input.type = "text";
            input.className = "inline-edit-input";
            input.value = rawVal;
        }

        td.appendChild(input);
        if (input.dataset.psd) {
            // Raccourcis texte pour la PSD (mousedown : avant que la date perde le focus)
            const bar = document.createElement("div");
            bar.style.cssText = "display:flex;gap:4px;margin-top:4px";
            ["All OK", "In House", "Effacer"].forEach(t => {
                const b = document.createElement("button");
                b.type = "button";
                b.textContent = t;
                b.style.cssText = "font:500 11px inherit;padding:2px 8px;border-radius:10px;border:1px solid #dadce0;background:#fff;color:#1f1f1f;cursor:pointer";
                b.addEventListener("mousedown", ev => {
                    ev.preventDefault();
                    input.dataset.override = t === "Effacer" ? "" : t;
                    input.blur();
                });
                bar.appendChild(b);
            });
            td.appendChild(bar);
        }
        input.focus();
        if (typeof input.select === "function" && col.type !== "select") {
            input.select();
        }

        let isFinished = false;

        const finishEdit = async (save) => {
            if (isFinished) return;
            isFinished = true;

            const newVal = input.dataset.override !== undefined ? input.dataset.override : input.value;
            td.classList.remove("editing-cell");

            if (save && newVal !== rawVal && !(col.type === "psd" && newVal && newVal === toISODateValue(rawVal))) {
                // If saving size or special fields, format like GAS needs
                let valToSave = newVal;
                if (col.key === "Size" && valToSave) {
                    if (!valToSave.startsWith("'")) {
                        valToSave = "'" + valToSave;
                    }
                }
                
                // Keep the placeholder / saving state temporarily
                td.textContent = newVal || "—";
                
                try {
                    await quickUpdate(rowIndex, colKey, valToSave, state.activeSheet);
                } catch (err) {
                    td.innerHTML = originalHTML;
                }
            } else {
                td.innerHTML = originalHTML;
            }
        };

        // Event listeners for input
        input.addEventListener("blur", () => {
            finishEdit(true);
        });

        input.addEventListener("keydown", (evt) => {
            if (evt.key === "Enter") {
                if (col.type === "textarea" && !evt.ctrlKey && !evt.metaKey) {
                    // In textarea, regular enter inserts a newline. Only Ctrl+Enter or Command+Enter saves.
                    return;
                }
                evt.preventDefault();
                input.blur(); // Trigger blur to save
            } else if (evt.key === "Escape") {
                evt.preventDefault();
                finishEdit(false); // Cancel
            }
        });
        
        if (col.type === "select") {
            input.addEventListener("change", () => {
                input.blur();
            });
        }
    });
}

// ─── Filtres par étape : menus Sample et Ordering ───────────────────────────
//  SAMPLE (une seule étape par ligne, la plus avancée) :
//    approved → Approval = Approved · rejected → Approval = Rejected
//    sent → Sending Date remplie · received → Received Date remplie
//    inline → pas encore reçu · late = en cours ET Ready Date dépassée
//  ORDERING (selon Delivery Status + Comments) :
//    delivered → « Delivered » · transit → « In Transit »
//    pending → ni livré ni en transit · late = À LIVRER (pas encore expédié) ET Ready Date dépassée
//    (une commande « In Transit » est déjà partie : elle n'est jamais comptée en retard)
//    balance → Comments / statut mentionnent un reliquat (« balance », « partial »…)
//  NB : « Avec balance » et « En retard » peuvent recouper les autres filtres.
function _isPastDate(v) {
    const d = new Date(v);
    if (!v || isNaN(d)) return false;
    const t = new Date(); t.setHours(0, 0, 0, 0); d.setHours(0, 0, 0, 0);
    return d < t;
}
function sampleStage(r) {
    const appr = String(r.Approval || "").trim().toLowerCase();
    if (appr === "approved") return "approved";
    if (appr === "rejected") return "rejected";
    if (String(r["Sending Date"] || "").trim()) return "sent";
    if (String(r["Received Date"] || "").trim()) return "received";
    return "inline";
}
function orderingStage(r) {
    const ds = String(r["Delivery Status"] || "").toLowerCase();
    if (/cancel|annul/.test(ds + " " + String(r.Status || "").toLowerCase())) return "cancelled";
    if (_isNegativeStatus(ds)) return "pending"; // « Not Shipped » = à livrer, pas « en transit »
    if (/transit|en route|shipped|exp[ée]di/.test(ds)) return "transit";
    if (/deliver|livr|received|re[çc]u/.test(ds)) return "delivered";
    return "pending";
}
// PRE SHIPMENT (une seule étape par ligne, la plus avancée) — mêmes règles que Statistiques › Suivi des PSS :
//    approved → Approval = Approved · rejected → Approval = Rejected
//    sent → PSS Sending rempli · received → PSS Received rempli · torecv → pas encore reçu
//    late = pas encore envoyé ET PSD + 4 jours dépassée
const PSS_AFTER_PSD_DAYS = 4;
function preshipStage(r) {
    const appr = String(r.Approval || "").trim().toLowerCase();
    if (appr.startsWith("approv")) return "approved";
    if (appr.startsWith("reject")) return "rejected";
    if (String(r["PSS Sending"] || "").trim()) return "sent";
    if (String(r["PSS Received"] || "").trim()) return "received";
    return "torecv";
}
function _preshipIsLate(r) {
    if (!["torecv", "received"].includes(preshipStage(r))) return false;
    const raw = String(r.PSD || "").trim();
    let d = null, m;
    if ((m = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) {          // 12/9/2026 = mois/jour (format du Sheet)
        const a = +m[1], b = +m[2]; d = a > 12 ? new Date(+m[3], b - 1, a) : new Date(+m[3], a - 1, b);
    } else if (raw) d = new Date(raw);
    if (!d || isNaN(d)) return false;
    d.setDate(d.getDate() + PSS_AFTER_PSD_DAYS);
    return _isPastDate(d);
}

function _orderingHasBalance(r) {
    const txt = [r["Delivery Status"], r.Comments, r.Status].join(" ").toLowerCase();
    return /balance|partial|partiel|reliquat|remaining|reste\s+\d/.test(txt);
}
const STAGE_FILTERS = {
    sample: [
        { k: "all",      lbl: "Tous",               test: () => true },
        { k: "inline",   lbl: "En cours",           tip: "Pas encore reçus", test: r => sampleStage(r) === "inline" },
        { k: "late",     lbl: "En retard",          tip: "En cours et Ready Date dépassée", red: true,
          test: r => sampleStage(r) === "inline" && _isPastDate(r["Ready Date"]) },
        { k: "received", lbl: "Reçus · à envoyer",  tip: "Received Date remplie, pas encore envoyés", test: r => sampleStage(r) === "received" },
        { k: "sent",     lbl: "Envoyés · approval", tip: "Envoyés au client, approval en attente", test: r => sampleStage(r) === "sent" },
        { k: "approved", lbl: "Approuvés",          test: r => sampleStage(r) === "approved" },
        { k: "rejected", lbl: "Rejetés",            test: r => sampleStage(r) === "rejected" }
    ],
    preship: [
        { k: "all",      lbl: "Tous",               test: () => true },
        { k: "torecv",   lbl: "À recevoir",         tip: "PSS Received vide", test: r => preshipStage(r) === "torecv" },
        { k: "late",     lbl: "En retard",          tip: `Pas encore envoyé et PSD + ${PSS_AFTER_PSD_DAYS} jours dépassée`, red: true, test: _preshipIsLate },
        { k: "received", lbl: "Reçus · à envoyer",  tip: "PSS Received rempli, PSS Sending vide", test: r => preshipStage(r) === "received" },
        { k: "sent",     lbl: "Envoyés · approval", tip: "PSS Sending rempli, approval en attente", test: r => preshipStage(r) === "sent" },
        { k: "approved", lbl: "Approuvés",          test: r => preshipStage(r) === "approved" },
        { k: "rejected", lbl: "Rejetés",            test: r => preshipStage(r) === "rejected" }
    ],
    ordering: [
        { k: "all",       lbl: "Tous",          test: r => orderingStage(r) !== "cancelled" },
        { k: "pending",   lbl: "À livrer",      tip: "Ni livrés ni en transit", test: r => orderingStage(r) === "pending" },
        { k: "late",      lbl: "En retard",     tip: "Pas encore expédiés et Ready Date dépassée (hors « In Transit »)", red: true,
          test: r => orderingStage(r) === "pending" && _isPastDate(r["Ready Date"]) },
        { k: "transit",   lbl: "En transit",    test: r => orderingStage(r) === "transit" },
        { k: "balance",   lbl: "Avec balance",  tip: "Livraison partielle : un reliquat est mentionné (Comments)", amber: true,
          test: r => orderingStage(r) !== "cancelled" && _orderingHasBalance(r) },
        { k: "delivered", lbl: "Livrés",        test: r => orderingStage(r) === "delivered" },
        { k: "cancelled", lbl: "Annulés",       test: r => orderingStage(r) === "cancelled" }
    ]
};
function _stageMatch(sheet, r, k) {
    const f = (STAGE_FILTERS[sheet] || []).find(x => x.k === (k || "all"));
    return f ? f.test(r) : true;
}
function renderStageChips(baseRows) {
    let bar = document.getElementById("sample-stage-chips");
    const defs = state.activeView === "sheet" ? STAGE_FILTERS[state.activeSheet] : null;
    if (!defs) { if (bar) bar.style.display = "none"; return; }
    if (!bar) {
        const wrap = document.querySelector(".table-wrap");
        if (!wrap) return;
        bar = document.createElement("div");
        bar.id = "sample-stage-chips";
        bar.setAttribute("role", "toolbar");
        bar.setAttribute("aria-label", "Filtrer par étape");
        bar.style.cssText = "display:flex;flex-wrap:wrap;gap:8px;padding:10px 16px 12px;";
        wrap.parentNode.insertBefore(bar, wrap);
        bar.addEventListener("click", e => {
            const b = e.target.closest("[data-stage]");
            if (!b) return;
            state.filterStage = b.dataset.stage;
            applyFilters();
        });
        if (!document.getElementById("sample-stage-css")) {
            const st = document.createElement("style");
            st.id = "sample-stage-css";
            st.textContent = `
            .ss-chip { height: 32px; padding: 0 12px; border-radius: 8px; border: 1px solid #c4c7c5; background: #fff;
                font: 500 13px 'Google Sans', Roboto, Arial, sans-serif; color: #444746; cursor: pointer;
                display: inline-flex; align-items: center; gap: 6px; transition: background .15s; }
            .ss-chip:hover { background: #f1f3f4; }
            .ss-chip.on { background: #d3e3fd; border-color: #d3e3fd; color: #041e49; }
            .ss-chip.on::before { content: "✓"; font-size: 12px; }
            .ss-chip em { font-style: normal; font-size: 11.5px; padding: 1px 7px; border-radius: 99px; background: #f1f3f4; color: #444746; }
            .ss-chip.on em { background: #fff; }
            .ss-chip.ss-late em { background: #fce8e6; color: #c5221f; }
            .ss-chip.ss-amber em { background: #fef7e0; color: #b06000; }`;
            document.head.appendChild(st);
        }
    }
    bar.style.display = "flex";
    const cur = state.filterStage || "all";
    bar.innerHTML = defs.map(s => {
        const n = baseRows.filter(r => s.test(r)).length;
        if (s.k !== "all" && s.k !== cur && n === 0) return "";
        return `<button class="ss-chip${cur === s.k ? " on" : ""}${s.red ? " ss-late" : ""}${s.amber ? " ss-amber" : ""}" data-stage="${s.k}"
                    ${s.tip ? `title="${s.tip}"` : ""}>${s.lbl} <em>${n}</em></button>`;
    }).join("");
}

function applyFilters() {
    const rows = state.data[state.activeSheet] || [];
    let filtered = rows.filter(row => {
        if (state.filterClient && row.Client !== state.filterClient) return false;
        if (state.filterDept && row.Dept !== state.filterDept) return false;
        if (state.searchQuery) {
            const h = Object.values(row).join(" ").toLowerCase();
            if (!h.includes(state.searchQuery)) return false;
        }
        return true;
    });
    // Filtre par étape (menus Sample et Ordering) — les compteurs tiennent compte des autres filtres
    renderStageChips(filtered);
    if (STAGE_FILTERS[state.activeSheet] && state.filterStage && state.filterStage !== "all") {
        filtered = filtered.filter(r => _stageMatch(state.activeSheet, r, state.filterStage));
    }
    if (state.sortCol) {
        filtered = filtered.slice().sort((a, b) => {
            const av = String(a[state.sortCol] || ""), bv = String(b[state.sortCol] || "");
            return av.localeCompare(bv, undefined, { numeric: true }) * state.sortDir;
        });
    }
    state.filteredData = filtered;
    renderTable();
}

function populateDeptFilter() {
    const rows = state.data[state.activeSheet] || [];
    const depts = [...new Set(rows.map(r => r.Dept).filter(Boolean))].sort();
    deptFilter.innerHTML = `<option value="">Tous les depts</option>` + depts.map(d => `<option value="${esc(d)}">${esc(d)}</option>`).join("");
    deptFilter.value = state.filterDept;
}

function populateClientFilter() {
    const cf = document.getElementById("client-filter");
    if (!cf) return;
    const rows = state.data[state.activeSheet] || [];
    const clients = [...new Set(rows.map(r => r.Client).filter(Boolean))].sort();
    cf.innerHTML = `<option value="">Tous les clients</option>` + clients.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
    cf.value = state.filterClient;
}

// ─── Table ────────────────────────────────────────────────────
function showTableSpinner() {
    tableHead.innerHTML = "";
    tableBody.innerHTML = `<tr><td colspan="99">
        <div class="loading-wrap">
            <div class="loading-icon-wrap" style="color:var(--accent);">
                ${ICONS.clock}
            </div>
            <div class="loading-text">Chargement en cours…</div>
            <div class="loading-sub">Mise à jour du tableau de données</div>
        </div>
    </td></tr>`;
}

function renderTable() {
    console.log("[AW27 Debug] renderTable appelé. activeSheet:", state.activeSheet);
    console.log("[AW27 Debug] keys in SHEET_CONFIG:", Object.keys(SHEET_CONFIG || {}));
    
    const cfg = (SHEET_CONFIG && SHEET_CONFIG[state.activeSheet]) || { label: state.activeSheet, cols: [] };
    const rows = state.filteredData || [];
    const isOrdering = state.activeSheet === "ordering";

    // Titre de la carte du tableau : suit le menu ouvert (avant : toujours « Détails des Styles »)
    const tableTitleEl = document.getElementById("table-title");
    if (tableTitleEl) {
        const tableTitles = { details: "Détails des Styles", sample: "Suivi des Samples", preship: "Pre Shipment (PSS)", ordering: "Gestion des Commandes" };
        tableTitleEl.textContent = tableTitles[state.activeSheet] || cfg.label || state.activeSheet;
    }

    const isDetails = state.activeSheet === "details";
    // Inject compact-row styles once for details view
    if (isDetails && !document.getElementById("det-expand-styles")) {
        const _ds = document.createElement("style");
        _ds.id = "det-expand-styles";
        _ds.textContent = `
        .det-client-row { cursor:pointer; background:var(--color-background-secondary); transition:background .1s; border-bottom:0.5px solid var(--color-border-tertiary); }
        .det-client-row:hover { background:var(--color-background-secondary); filter:brightness(0.97); }
        .det-client-row td { padding:9px 12px; }
        .det-client-name { font-size:13px; font-weight:500; color:var(--color-text-primary); }
        .det-client-meta { font-size:11px; color:var(--color-text-secondary); margin-left:8px; }
        .det-client-badge { display:inline-flex; align-items:center; gap:4px; font-size:10.5px; padding:2px 8px; border-radius:20px; border:0.5px solid; margin-left:6px; }
        .det-cb-warn   { background:#FFFDE7; color:#827717; border-color:#FFF176; }
        .det-cb-danger { background:#FFF0F0; color:#C0392B; border-color:#FFBCBC; }
        .det-cb-ok     { background:#F0FDF4; color:#166534; border-color:#86EFAC; }
        .det-style-row { border-bottom:0.5px solid var(--color-border-tertiary); transition:background .1s; cursor:pointer; }
        .det-style-row:hover { background:var(--color-background-secondary); }
        .det-style-row td { padding:8px 10px 8px 36px; vertical-align:middle; }
        .det-expand-row td { padding:0 !important; }
        .det-expand-body { display:flex; flex-wrap:wrap; gap:8px 22px; padding:9px 14px 11px 52px; background:var(--color-background-secondary); border-bottom:0.5px solid var(--color-border-tertiary); }
        .det-xfield { display:flex; flex-direction:column; gap:2px; min-width:80px; }
        .det-xlabel { font-size:9.5px; font-weight:500; color:var(--color-text-secondary); text-transform:uppercase; letter-spacing:.05em; }
        .det-xval { font-size:12px; color:var(--color-text-primary); }
        .det-xbadge { display:inline-flex; align-items:center; font-size:11px; padding:2px 8px; border-radius:20px; border:0.5px solid; }
        .det-xbadge-ok     { background:#F0FDF4; color:#166534; border-color:#86EFAC; }
        .det-xbadge-warn   { background:#FFFDE7; color:#827717; border-color:#FFF176; }
        .det-xbadge-danger { background:#FFF0F0; color:#C0392B; border-color:#FFBCBC; }
        .det-xbadge-blue   { background:#EFF6FF; color:#1E40AF; border-color:#93C5FD; }
        .det-xbadge-gray   { background:var(--color-background-secondary); color:var(--color-text-secondary); border-color:var(--color-border-secondary); }
        .det-chevron { color:var(--color-text-secondary); transition:transform .15s; flex-shrink:0; }
        .det-chevron.open { transform:rotate(90deg); }
        .det-desc-cell { max-width:180px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; font-size:12px; color:var(--color-text-secondary); display:block; }
        .det-daybadge { display:inline-flex; align-items:center; font-size:10px; padding:1px 5px; border-radius:4px; margin-left:4px; font-weight:500; }
        .det-daybadge-ok     { background:#F0FDF4; color:#166534; }
        .det-daybadge-warn   { background:#FFFDE7; color:#827717; }
        .det-daybadge-danger { background:#FFF0F0; color:#C0392B; }
        .det-efty-ok     { color:#166534; font-weight:500; }
        .det-efty-warn   { color:#827717; font-weight:500; }
        .det-efty-danger { color:#C0392B; font-weight:500; }
        .det-pills-wrap  { display:flex; align-items:center; gap:4px; flex-wrap:nowrap; }
        .det-dpill { display:inline-flex; align-items:center; font-size:10.5px; padding:2px 9px; border-radius:20px; border:0.5px solid var(--color-border-secondary); background:var(--color-background-primary); color:var(--color-text-secondary); white-space:nowrap; cursor:pointer; user-select:none; transition:all .12s; }
        .det-dpill:hover { border-color:var(--color-border-primary); }
        .det-dpill-active { background:var(--color-text-primary) !important; color:var(--color-background-primary) !important; border-color:var(--color-text-primary) !important; }
        .det-dpill-n { font-size:9.5px; margin-left:3px; opacity:.7; }
        .thumb-img { width:32px; height:32px; object-fit:cover; border-radius:4px; border:1px solid var(--color-border-secondary); display:block; }
        `;
        document.head.appendChild(_ds);
    }
    tableHead.innerHTML = `<tr>
    ${cfg.cols.map(c => {
        const cls = getColumnClasses(c.key, state.activeSheet);
        const classAttr = cls ? `class="${cls}"` : "";
        const dataAttr = `data-key="${esc(c.key)}"`;
        return `<th ${classAttr} ${dataAttr} onclick="sortBy('${c.key}')" title="Trier par ${c.label}">${c.label}${state.sortCol === c.key ? (state.sortDir === 1 ? " ↑" : " ↓") : ""}</th>`;
    }).join("")}
    ${isOrdering ? `<th style="white-space:nowrap;">🚦 Track</th>` : ""}
    <th>Actions</th></tr>`;

    if (!state._loadedOnce && !rows.length) {
        // Chargement : lignes grises animées (squelette)
        const _n = cfg.cols.length + (isOrdering ? 2 : 1);
        const _w = [62, 40, 78, 55, 48, 70];
        tableBody.innerHTML = Array.from({ length: 6 }, (_, r) => `<tr class="orc-skel-row">${
            Array.from({ length: _n }, (_, c) => `<td><span class="orc-skel" style="width:${_w[(r + c) % _w.length]}%"></span></td>`).join("")}</tr>`).join("");
        return;
    }

    if (!rows.length) {
        // État vide façon Google : message clair + action utile
        const _q = (document.getElementById("search-input")?.value || "").trim();
        const _total = (state.data[state.activeSheet] || []).length;
        const _filtered = !!_q || _total > 0;
        const _ill = `<svg class="orc-empty-ill" width="120" height="96" viewBox="0 0 120 96" aria-hidden="true">
            <rect x="14" y="10" width="72" height="76" rx="10" fill="#E8F0FE"/>
            <rect x="26" y="26" width="40" height="6" rx="3" fill="#AECBFA"/><rect x="26" y="40" width="48" height="6" rx="3" fill="#D2E3FC"/><rect x="26" y="54" width="32" height="6" rx="3" fill="#D2E3FC"/>
            ${_filtered ? `<circle cx="84" cy="62" r="16" fill="#fff" stroke="#1A73E8" stroke-width="5"/><path d="M96 74l12 12" stroke="#1A73E8" stroke-width="6" stroke-linecap="round"/>`
                        : `<circle cx="88" cy="66" r="16" fill="#1A73E8"/><path d="M88 58v16M80 66h16" stroke="#fff" stroke-width="4" stroke-linecap="round"/>`}
        </svg>`;
        tableBody.innerHTML = `<tr><td colspan="${cfg.cols.length + (isOrdering ? 2 : 1)}">
            <div class="orc-empty" style="width:${Math.max(280, (tableBody.closest(".table-wrap")?.clientWidth || 900) - 2)}px">${_ill}
                <div class="orc-empty-t">${_filtered ? "Aucune ligne ne correspond" : "Ce menu est encore vide"}</div>
                <div class="orc-empty-s">${_filtered ? (_q ? `Rien trouvé pour « ${esc(_q)} ». Essayez un autre mot ou retirez un filtre.` : "Retirez un filtre pour revoir toutes les lignes.")
                                                    : "Ajoutez une première ligne pour commencer le suivi."}</div>
                ${_filtered
                    ? (_q ? `<button type="button" class="orc-btn orc-btn-tonal" onclick="(function(){const i=document.getElementById('search-input');if(i){i.value='';i.dispatchEvent(new Event('input',{bubbles:true}));}})()">Effacer la recherche</button>` : "")
                    : `<button type="button" class="orc-btn orc-btn-filled" onclick="openAddModal()">Ajouter une ligne</button>`}
            </div>
        </td></tr>`;
        return;
    }

    tableBody.innerHTML = rows.map(row => {
        const rowIdx = row._rowIndex;
        const cells = cfg.cols.map((c, i) => {
            const getRawCellHtml = () => {
                let val = row[c.key] ?? "";
                const sticky = getColumnClasses(c.key, state.activeSheet);
                let displayVal = val;
                let cellStyle = "";

                // ─── Special Formatting by Key ───
                if (c.key === "Client") return `<td class="${sticky}"><span class="client-badge" onclick="event.stopPropagation();detFilterByClient('${esc(val)}')">${esc(val) || "—"}</span></td>`;
                if (c.key === "Dept") return `<td class="${sticky}"><span class="dept-badge">${esc(val)}</span></td>`;
                if (c.key === "Style") return `<td class="${sticky}"><a class="style-link" onclick="event.stopPropagation();openStyleModal('${esc(val)}')">${esc(val)}</a></td>`;

                // ─── TP_URL : bouton lien vers le Tech Pack ───────────────
                if (c.key === "TP_URL") {
                    const tpUrl = (val || "").trim();
                    if (tpUrl) {
                        return `<td style="text-align:center;white-space:nowrap">
                            <a href="${esc(tpUrl)}" target="_blank" rel="noopener"
                               style="display:inline-flex;align-items:center;gap:4px;padding:3px 9px;border-radius:6px;
                                      background:#EFF6FF;color:#1D4ED8;border:1px solid #BFDBFE;
                                      font-size:11px;font-weight:500;text-decoration:none;transition:all .15s"
                               onmouseover="this.style.background='#DBEAFE'"
                               onmouseout="this.style.background='#EFF6FF'"
                               title="${esc(tpUrl)}"
                               onclick="event.stopPropagation()">
                                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="12" height="12">
                                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                                    d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/>
                                </svg>TP
                            </a></td>`;
                    }
                    return `<td style="text-align:center"><span style="color:var(--color-text-tertiary,#9ca3af);font-size:11px">—</span></td>`;
                }

                // ─── Image Style : miniature cliquable ────────────────────
                if (c.key === "Image") {
                    const imgUrl = (row["_imageUrl"] || row["Image"] || "").trim();
                    if (imgUrl) {
                        const _lbStyle = esc(row["Cust Style Ref"] || row["Style"] || "");
                        const _lbDesc  = esc(row["Theme"] || row["Style Type"] || "");
                        return `<td style="text-align:center;padding:4px 8px">
                            <img class="thumb-img" src="${imgUrl}" alt="${_lbStyle}" loading="lazy" referrerpolicy="no-referrer"
                                 style="width:36px;height:36px;object-fit:cover;border-radius:5px;
                                        border:1.5px solid var(--color-border-secondary,#e5e7eb);
                                        cursor:zoom-in;transition:transform .15s,box-shadow .15s"
                                 onmouseover="this.style.transform='scale(1.12)';this.style.boxShadow='0 4px 12px rgba(0,0,0,.18)'"
                                 onmouseout="this.style.transform='';this.style.boxShadow=''"
                                 onclick="event.stopPropagation();openImageLightbox(this.src,'${_lbStyle}','${_lbDesc}')"
                                 title="${_lbStyle}"/>
                        </td>`;
                    }
                    return `<td style="text-align:center;padding:4px 8px">
                        <div style="width:36px;height:36px;border-radius:5px;border:1.5px dashed var(--color-border-secondary,#e5e7eb);
                                    display:inline-flex;align-items:center;justify-content:center;opacity:.4">
                            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="14" height="14">
                              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5"
                                d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"/>
                            </svg>
                        </div>
                    </td>`;
                }

                if (c.key === "Approval") {
                    const cls = (val || "").toLowerCase() || "unknown";
                    const opts = ["", "Approved", "Pending", "Rejected"].map(o =>
                        `<option value="${o}" ${o === val ? "selected" : ""}>${o || "— Choisir —"}</option>`
                    ).join("");
                    return `<td><div class="quick-sel-wrap">
                        <span class="approval-badge ${cls} quick-badge">${esc(val) || "—"}</span>
                        <select class="quick-select" onchange="quickUpdate(${rowIdx},'Approval',this.value,'${state.activeSheet}')">${opts}</select>
                    </div></td>`;
                }
                if (c.key === "Status" && (state.activeSheet === "ordering" || cfg.custom)) {
                    const cls = { "Confirmed": "status-confirmed", "Pending": "status-pending", "Cancelled": "status-cancelled" }[val] || "";
                    const opts = ["", "Confirmed", "Pending", "Cancelled"].map(o =>
                        `<option value="${o}" ${o === val ? "selected" : ""}>${o || "— Choisir —"}</option>`
                    ).join("");
                    return `<td><div class="quick-sel-wrap">
                        <span class="status-badge-order ${cls} quick-badge">${esc(val) || "—"}</span>
                        <select class="quick-select" onchange="quickUpdate(${rowIdx},'Status',this.value,'${state.activeSheet}')">${opts}</select>
                    </div></td>`;
                }
                if (c.key === "Delivery Status") {
                    const cls = { "Not Shipped": "del-notshipped", "In Transit": "del-transit", "Delivered": "del-delivered" }[val] || "";
                    const opts = ["", "Not Shipped", "In Transit", "Delivered"].map(o =>
                        `<option value="${o}" ${o === val ? "selected" : ""}>${o || "— Choisir —"}</option>`
                    ).join("");
                    return `<td><div class="quick-sel-wrap">
                        <span class="delivery-badge ${cls} quick-badge">${esc(val) || "—"}</span>
                        <select class="quick-select" onchange="quickUpdate(${rowIdx},'Delivery Status',this.value,'ordering')">${opts}</select>
                    </div></td>`;
                }

                // Source (Pre Shipment) : ligne créée automatiquement ou saisie à la main
                if (c.type === "source") {
                    const isAuto = /^auto/i.test(String(val || ""));
                    return isAuto
                        ? `<td class="${sticky}" title="Ligne créée automatiquement : la PSD de ce style est dépassée"><span style="display:inline-flex;align-items:center;gap:4px;font-size:11.5px;font-weight:500;padding:2px 9px;border-radius:10px;background:#e8f0fe;color:#0b57d0;white-space:nowrap">⚡ Auto</span></td>`
                        : `<td class="${sticky}" title="Ligne saisie manuellement"><span style="font-size:11.5px;padding:2px 9px;border-radius:10px;background:#f1f3f4;color:#5f6368;white-space:nowrap">Manuel</span></td>`;
                }
                // PSD : date (avec nombre de jours) ou texte « All OK » / « In House »
                if (c.type === "psd" && val) {
                    const iso = toISODateValue(val);
                    if (iso) {
                        const [yy, mm, dd0] = iso.split("-").map(Number);
                        const dd = new Date(yy, mm - 1, dd0);
                        const diff = Math.round((dd - new Date().setHours(0, 0, 0, 0)) / 86400000);
                        const lbl = dd.toLocaleDateString("fr-FR", { day: "2-digit", month: "short" });
                        // PSD passée = neutre (pas un retard) · à venir ≤ 14 j = orange
                        const bst = diff < 0 ? "background:#f1f3f4;color:#5f6368"
                            : diff <= 14 ? "background:#fef7e0;color:#b06000" : "background:#e8f0fe;color:#0b57d0";
                        const btxt = diff < 0 ? `il y a ${-diff} j` : diff === 0 ? "auj." : `${diff} j`;
                        return `<td class="${sticky}" title="${esc(String(val))}"><span>${lbl}</span> <span style="font-size:10px;padding:1px 5px;margin-left:4px;border-radius:8px;${bst}">${btxt}</span></td>`;
                    }
                    return `<td class="${sticky}" title="${esc(String(val))}"><span style="font-size:11.5px;font-weight:500;padding:2px 8px;border-radius:10px;background:#e8f0fe;color:#0b57d0;white-space:nowrap">${esc(String(val))}</span></td>`;
                }
                // Date au format machine (« 2026-06-15T21:00:00.000Z ») dans une colonne texte
                // (ex. menu perso créé depuis Excel) : affichée comme une date
                if (c.type !== "date" && typeof val === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/.test(val.trim())) {
                    const dd = new Date(val.trim());
                    if (!isNaN(dd)) displayVal = dd.toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" });
                }
                if (c.type === "date" && val) {
                    try {
                        const dd = new Date(val);
                        displayVal = dd.toLocaleDateString("fr-FR", { day: "2-digit", month: "short" });
                        const isSampleSheet = state.activeSheet === "sample";
                        // Pour Sample : badge jours sur "Sending Date" (jours depuis envoi)
                        // Pour les autres : badge jours sur "Ex-Fty", "Ready Date", "PSD"
                        const showDayBadge = isSampleSheet
                            ? c.key === "Sending Date" && dd.getTime() <= new Date().setHours(0, 0, 0, 0)
                            : (c.key === "Ex-Fty" || c.key === "Ready Date" || c.key === "PSD") && dd.getTime() < new Date().setHours(0, 0, 0, 0);
                        if (showDayBadge) {
                            const diff = Math.round((dd - new Date().setHours(0, 0, 0, 0)) / 86400000);
                            const absDiff = Math.abs(diff);
                            const bcls = isSampleSheet
                                ? (absDiff >= 14 ? "det-daybadge det-daybadge-danger" : absDiff >= 7 ? "det-daybadge det-daybadge-warn" : "det-daybadge det-daybadge-ok")
                                : (diff < 0 ? "det-daybadge det-daybadge-danger" : diff <= 14 ? "det-daybadge det-daybadge-warn" : "det-daybadge det-daybadge-ok");
                            const label = isSampleSheet ? `${absDiff}j` : `${diff}j`;
                            return `<td class="${sticky}"><span>${displayVal}</span> <span class="${bcls}" style="font-size:10px;padding:1px 4px;margin-left:4px">${label}</span></td>`;
                        }
                    } catch (e) { }
                }
                if (c.key === "Costing" || c.key === "UP") {
                    cellStyle = "color:#166534;font-weight:500";
                    if (!isNaN(val) && val !== "") displayVal = "$" + Number(val).toFixed(2);
                }

                // ─── Custom logic for Quantity Balance (Excess/To deliver) ───
                const colName = (c.label || c.key || "").trim().toLowerCase();
                const isBalanceMatch = colName.includes("balance") || colName.includes("diff") || colName.includes("reste") || colName.includes("écart") || colName.includes("ecart") || colName.includes("excess");


                if (isBalanceMatch && val !== "" && val !== null && val !== undefined) {
                    const numericStr = String(val).replace(/[^0-9.-]/g, "");
                    const num = parseFloat(numericStr);

                    if (!isNaN(num)) {
                        if (num < 0) {
                            // Excess delivered -> Blue (User requested Blue for Excess)
                            const html = `<span class="qty-status-badge qty-status-balance"><span class="qty-status-icon"></span>${num} Excess</span>`;
                            return `<td class="${sticky}" title="${esc(String(val))}" style="${cellStyle}">${html}</td>`;
                        } else if (num > 0) {
                            // Reste à livrer -> Red (User requested Red for Reste à livrer)
                            const html = `<span class="qty-status-badge qty-status-excess"><span class="qty-status-icon"></span>${num} Reste</span>`;
                            return `<td class="${sticky}" title="${esc(String(val))}" style="${cellStyle}">${html}</td>`;
                        }
                    }
                }

                return `<td class="${sticky}" title="${esc(String(val))}" style="${cellStyle}">${esc(String(displayVal)) || "<span style='color:var(--text-muted)'>—</span>"}</td>`;
            };

            let cellHtml = getRawCellHtml();

            // Add attributes
            const colLabel = (c.label || "").toLowerCase();
            const isFormula = colLabel.includes("balance") || colLabel.includes("reste") || colLabel.includes("diff") || colLabel.includes("écart") || colLabel.includes("ecart") || colLabel.includes("excess");
            const isActionCol = ["Approval", "Status", "Delivery Status", "TP_URL", "Image"].includes(c.key);

            let attrs = ` data-key="${esc(c.key)}" data-row-index="${rowIdx}"`;
            if (!isFormula && !isActionCol) {
                if (cellHtml.includes('class="')) {
                    cellHtml = cellHtml.replace('class="', 'class="editable-cell ');
                } else {
                    cellHtml = cellHtml.replace('<td', '<td class="editable-cell"');
                }
            }
            cellHtml = cellHtml.replace('<td', '<td' + attrs);
            return cellHtml;
        }).join("");

        const trackCell = isOrdering ? `<td><div class="track-badge ${computeDeliveryTrack(row).cls}">${computeDeliveryTrack(row).label}</div></td>` : "";
        const dupBtn = `<button class="btn btn-icon" onclick="duplicateRow(${rowIdx})" title="Dupliquer"><svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="14" height="14"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7v8a2 2 0 002 2h6M8 7V5a2 2 0 012-2h4.586a1 1 0 01.707.293l4.414 4.414a1 1 0 01.293.707V15a2 2 0 01-2 2h-2M8 7H6a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2v-2"/></svg></button>`;

        return `<tr data-row-index="${rowIdx}">${cells}${trackCell}
        <td><div class="action-btns">
            <button class="btn btn-edit btn-icon" onclick="openEditModal(${rowIdx})" title="Modifier"><svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg></button>
            ${dupBtn}
            <button class="btn btn-danger btn-icon" onclick="confirmDelete(${rowIdx})" title="Supprimer"><svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg></button>
        </div></td></tr>`;
    }).join("");
    setupTableScrollFreeze();
}

function getColumnClasses(key, sheet) {
    if (sheet === "details") {
        if (key === "Client") return "col-freeze-client sticky-freeze";
        if (key === "Cust Style Ref") return "col-freeze-custstyle";
        if (key === "CTLStyleRef") return "col-freeze-ctlstyle";
        if (["Full Season", "SEASON", "P1/ P2", "Theme"].includes(key)) return "col-intermediate";
    } else {
        if (key === "Client") return "col-freeze-client sticky-freeze";
    }
    return "";
}

function setupTableScrollFreeze() {
    const tableWrap = document.querySelector('.table-wrap');
    if (!tableWrap) return;

    if (window._tableScrollCleanup) {
        window._tableScrollCleanup();
    }

    const activeSheet = state.activeSheet;
    
    // We only want to apply DOM changes when the state transitions between scrolled/unscrolled
    let isScrolled = false;

    // Cache header elements just to read their widths once
    const clientHeaders = tableWrap.querySelectorAll('.col-freeze-client');
    const custStyleHeaders = tableWrap.querySelectorAll('.col-freeze-custstyle');

    const applyScrolledState = (scrolled) => {
        if (activeSheet === "details") {
            if (scrolled) {
                const clientWidth = clientHeaders[0] ? clientHeaders[0].getBoundingClientRect().width : 120;
                const custStyleWidth = custStyleHeaders[0] ? custStyleHeaders[0].getBoundingClientRect().width : 130;

                tableWrap.style.setProperty('--freeze-cust-left', clientWidth + 'px');
                tableWrap.style.setProperty('--freeze-ctl-left', (clientWidth + custStyleWidth) + 'px');
                tableWrap.classList.add('is-scrolled-details');
                tableWrap.classList.remove('is-scrolled-other');
            } else {
                tableWrap.classList.remove('is-scrolled-details');
                tableWrap.classList.remove('is-scrolled-other');
            }
        } else {
            tableWrap.classList.remove('is-scrolled-details');
            if (scrolled) {
                tableWrap.classList.add('is-scrolled-other');
            } else {
                tableWrap.classList.remove('is-scrolled-other');
            }
        }
    };

    // Apply initial state
    const initialScrolled = tableWrap.scrollLeft > 0;
    applyScrolledState(initialScrolled);
    isScrolled = initialScrolled;

    let ticking = false;

    const onScroll = () => {
        if (!ticking) {
            window.requestAnimationFrame(() => {
                const scrolled = tableWrap.scrollLeft > 0;
                if (scrolled !== isScrolled) {
                    isScrolled = scrolled;
                    applyScrolledState(isScrolled);
                }
                ticking = false;
            });
            ticking = true;
        }
    };

    tableWrap.addEventListener('scroll', onScroll, { passive: true });
    
    window._tableScrollCleanup = () => {
        tableWrap.removeEventListener('scroll', onScroll);
    };
}

// ─── Sort / Modal / Form / Delete / API / Toast / Helpers ─────
function sortBy(col) { if (state.sortCol === col) state.sortDir *= -1; else { state.sortCol = col; state.sortDir = 1; } applyFilters(); }

function openAddModal() {
    state.editingRow = null;
    const cfg = SHEET_CONFIG[state.activeSheet];
    modalTitle.textContent = `Ajouter – ${cfg.label}`;
    modalSubTitle.textContent = "Remplissez les champs ci-dessous";
    const prefill = {};
    if (cfg.custom) {
        const det = detectCustomCols(cfg.cols, cfg.label);
        if (det.isFabricAnalysis && det.readyDate) {
            const d = new Date(); d.setDate(d.getDate() + 2);
            prefill[det.readyDate] = d.toISOString().slice(0, 10);
        }
    }
    buildForm(cfg.cols, prefill);
    formSave.textContent = "Enregistrer";
    openModal();
    if (Object.keys(prefill).length) {
        const fmt = new Date(Object.values(prefill)[0]).toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" });
        showToast(`🧪 Ready Date calculée automatiquement : ${fmt} (J+2)`, "info", 5000);
    }
}
function openEditModal(rowIndex) { const row = state.data[state.activeSheet].find(r => r._rowIndex === rowIndex); if (!row) return; state.editingRow = rowIndex; const cfg = SHEET_CONFIG[state.activeSheet]; modalTitle.textContent = `Modifier – ${cfg.label}`; modalSubTitle.textContent = `Ligne ${rowIndex}`; buildForm(cfg.cols, row); formSave.textContent = "Mettre à jour"; openModal(); }

async function duplicateTrimsDevoRejected(rowIndex) {
    const sheetKey = state.activeSheet;
    const cfg = SHEET_CONFIG[sheetKey];
    if (!cfg) return;
    const row = (state.data[sheetKey] || []).find(r => r._rowIndex === rowIndex);
    if (!row) return;

    openConfirm({
        title: "Confirmer la duplication",
        h3: "Créer une nouvelle tentative ?",
        text: "Une nouvelle ligne sera créée avec les informations de base (Season, Client, Dept, Style, Col, Trims, Supplier).",
        actionLabel: "Créer",
        actionCls: "btn-primary",
        icon: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="24" height="24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v3m0 0v3m0-3h3m-3 0H9m12 0a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>`,
        onConfirm: async () => {
            // Colonnes dont on GARDE les données (toutes les autres → vide)
            const KEEP_PATTERNS = [
                ["season", "saison"],
                ["client", "buyer", "brand", "marque"],
                ["dept", "department", "departement", "département"],
                ["style", "ref", "reference", "article"],
                ["description", "desc", "name", "nom"],
                ["color", "colour", "coloris", "couleur", "shade", "teinte"],
                ["trims details", "trim details", "accessories detail", "detail trim", "garniture detail"],
                ["trims", "trim", "accessoire", "garniture"],
                ["supplier", "fournisseur", "vendor", "mill", "factory"],
            ];

            const keepKeys = new Set();
            KEEP_PATTERNS.forEach(patterns => {
                const c = cfg.cols.find(c => patterns.some(p => c.label.toLowerCase().includes(p)));
                if (c) keepKeys.add(c.key);
            });

            const newRow = {};
            cfg.cols.forEach(c => {
                newRow[c.key] = keepKeys.has(c.key) ? (row[c.key] ?? "") : "";
            });

            await sendRequest("CREATE", { data: newRow });
            await fetchAllData();
            renderAll();
            showToast("Nouvelle tentative créée ✓", "success");
        }
    });
}

async function duplicateBulkRejected(rowIndex) {
    const sheetKey = state.activeSheet;
    const cfg = SHEET_CONFIG[sheetKey];
    if (!cfg) return;
    const row = (state.data[sheetKey] || []).find(r => r._rowIndex === rowIndex);
    if (!row) return;

    openConfirm({
        title: "Confirmer la duplication",
        h3: "Créer un nouveau Bulk/Shade ?",
        text: "Une nouvelle ligne sera créée avec les informations Client, Style, Description, GMT Color, Fabric, Type.",
        actionLabel: "Créer",
        actionCls: "btn-primary",
        icon: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="24" height="24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v3m0 0v3m0-3h3m-3 0H9m12 0a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>`,
        onConfirm: async () => {
            // Colonnes à garder : Client, Style, Description, GMT Color, Fabric, Type
            const KEEP_PATTERNS = [
                ["client", "buyer", "brand", "marque"],
                ["style", "ref", "reference", "article"],
                ["description", "desc", "name", "nom"],
                ["gmt color", "gmt colour", "coloris", "color", "colour", "shade", "teinte"],
                ["fabric", "tissu", "matière", "matiere", "material", "textile"],
                ["type", "bulk type"],
            ];

            const keepKeys = new Set();
            KEEP_PATTERNS.forEach(patterns => {
                const c = cfg.cols.find(c => patterns.some(p => c.label.toLowerCase().includes(p)));
                if (c) keepKeys.add(c.key);
            });

            const newRow = {};
            cfg.cols.forEach(c => {
                newRow[c.key] = keepKeys.has(c.key) ? (row[c.key] ?? "") : "";
            });

            await sendRequest("CREATE", { data: newRow });
            await fetchAllData();
            renderAll();
            showToast("Nouveau Bulk/Shade créé ✓", "success");
        }
    });
}

function toISODateValue(val) {
    if (!val) return "";
    // Already in YYYY-MM-DD format
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(val).trim())) return String(val).trim();
    // Try parsing as a date (handles "07 mars 2026", "07/03/2026", etc.)
    // JJ/MM/AAAA
    const fr = String(val).trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (fr && +fr[1] > 12) return `${fr[3]}-${fr[2].padStart(2, "0")}-${fr[1].padStart(2, "0")}`;
    try {
        const d = new Date(val);
        // Date locale (et non UTC) : "2026-12-16T21:00:00.000Z" = 17 déc. à Madagascar
        if (!isNaN(d.getTime())) return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    } catch (e) { }
    return "";
}

function buildForm(cols, data) {
    formFields.innerHTML = cols.map(col => {
        const rawVal = data[col.key] ?? ""; const full = col.full ? " full" : "";
        const colLabel = (col.label || "").toLowerCase();
        const isReadonly = colLabel.includes("balance") || colLabel.includes("reste") || colLabel.includes("diff") || colLabel.includes("écart") || colLabel.includes("ecart") || colLabel.includes("excess");
        const readonlyAttr = isReadonly ? "readonly" : "";

        let input;
        if (col.type === "textarea") input = `<textarea class="form-textarea" id="field-${sanitizeId(col.key)}" placeholder="${col.label}" ${readonlyAttr}>${esc(String(rawVal))}</textarea>`;
        else if (col.type === "select") {
            const opts = col.options.map(o => `<option value="${esc(o)}" ${o === rawVal ? "selected" : ""}>${esc(o) || "— Sélectionner —"}</option>`).join("");
            input = `<select class="form-select" id="field-${sanitizeId(col.key)}" ${isReadonly ? "disabled" : ""}>${opts}</select>`;
        }
        else if (col.type === "source") {
            // Source : « Auto » (créée par l'app) ou « Manuel » — non modifiable dans le formulaire
            const sv = /^auto/i.test(String(rawVal || "")) ? "Auto" : "Manuel";
            input = `<input class="form-input" id="field-${sanitizeId(col.key)}" type="text" value="${sv}" readonly style="background:#f1f3f4;color:#5f6368">`;
        }
        else if (col.type === "psd") {
            const dateVal = toISODateValue(rawVal);
            const txt = dateVal ? "" : String(rawVal || "").trim();
            const opt = v => `<option value="${v}" ${txt.toLowerCase() === v.toLowerCase() ? "selected" : ""}>${v || "Date"}</option>`;
            input = `<div style="display:flex;gap:6px;align-items:center">
                <input type="hidden" id="field-${sanitizeId(col.key)}" value="${esc(dateVal || txt)}">
                <input class="form-input" type="date" value="${esc(dateVal)}" ${readonlyAttr} style="flex:1"
                    oninput="const w=this.parentNode;w.querySelector('input[type=hidden]').value=this.value;w.querySelector('select').value=''">
                <select class="form-input" style="max-width:120px" ${readonlyAttr}
                    onchange="const w=this.parentNode,d=w.querySelector('input[type=date]');w.querySelector('input[type=hidden]').value=this.value||d.value;if(this.value)d.value=''">
                    ${opt("")}${opt("All OK")}${opt("In House")}</select>
            </div>`;
        }
        else if (col.type === "date") { const dateVal = toISODateValue(rawVal); input = `<input class="form-input" id="field-${sanitizeId(col.key)}" type="date" value="${esc(dateVal)}" placeholder="${col.label}" ${col.required ? "required" : ""} ${readonlyAttr}>`; }
        else input = `<input class="form-input" id="field-${sanitizeId(col.key)}" type="text" value="${esc(String(rawVal))}" placeholder="${col.label}" ${col.required ? "required" : ""} ${readonlyAttr}>`;

        return `<div class="form-group${full}"><label class="form-label" for="field-${sanitizeId(col.key)}">${col.label}${col.required ? ` <span style="color:var(--danger)">*</span>` : ""}</label>${input}</div>`;
    }).join("");
}


function getFormData() { const cfg = SHEET_CONFIG[state.activeSheet]; const data = {}; cfg.cols.forEach(col => { const el = document.getElementById(`field-${sanitizeId(col.key)}`); if (el) data[col.key] = el.value; }); return data; }
function openModal() { modalOverlay.classList.add("open"); }
function closeModal() { modalOverlay.classList.remove("open"); state.editingRow = null; }

async function saveForm() {
    const cfg = SHEET_CONFIG[state.activeSheet]; const rawData = getFormData();

    // ─── Trim detection ───────────────────────────────────────────
    const trimmedFields = [];
    const data = {};
    cfg.cols.forEach(col => {
        const colLabel = (col.label || "").toLowerCase();
        const isFormula = colLabel.includes("balance") || colLabel.includes("reste") || colLabel.includes("diff") || colLabel.includes("écart") || colLabel.includes("ecart") || colLabel.includes("excess");

        if (isFormula) return; // Ne pas envoyer les colonnes de formule

        const raw = rawData[col.key] ?? "";
        if (typeof raw === "string") {
            const trimmed = raw.trim();
            if (trimmed !== raw) trimmedFields.push(col.label);
            data[col.key] = trimmed;
        } else {
            data[col.key] = raw;
        }
    });

    if (trimmedFields.length) {
        showToast(
            `✂️ Espaces supprimés dans : ${trimmedFields.join(", ")}`,
            "info",
            4500
        );
    }
    // ─────────────────────────────────────────────────────────────

    if (data["Size"]) data["Size"] = "'" + data["Size"];
    const missing = cfg.cols.filter(c => c.required && !data[c.key]);
    if (missing.length) { showToast(`Champ requis : ${missing.map(c => c.label).join(", ")}`, "error"); return; }
    formSave.disabled = true; formSave.textContent = "Enregistrement…";
    try {
        if (state.editingRow) {
            // ── Construire un objet ordonné selon les colonnes du SHEET_CONFIG ──
            // Garantit que le GAS reçoit les données dans le bon ordre de colonnes,
            // et supprime les anciennes clés renommées.
            const orderedData = {};
            cfg.cols.forEach(col => { orderedData[col.key] = data[col.key] ?? ""; });
            await sendRequest("UPDATE", { data: orderedData, rowIndex: state.editingRow });
            const idx = state.data[state.activeSheet].findIndex(r => r._rowIndex === state.editingRow);
            if (idx !== -1) {
                // Nettoyer les anciennes clés hors-schéma avant le merge
                const existing = state.data[state.activeSheet][idx];
                const knownKeys = new Set(cfg.cols.map(c => c.key));
                const cleaned = { _rowIndex: existing._rowIndex };
                Object.keys(existing).forEach(k => { if (knownKeys.has(k)) cleaned[k] = existing[k]; });
                state.data[state.activeSheet][idx] = { ...cleaned, ...orderedData };
                // Recalculate formulas locally
                const det = detectCustomCols(cfg.cols, cfg.label);
                _applyRowCalculations(state.data[state.activeSheet][idx], det);
            }
            showToast("Ligne mise à jour avec succès", "success");
        } else { await sendRequest("CREATE", { data }); await fetchAllData(); }
        closeModal(); renderAll();
    } catch (err) { showToast("Erreur : " + err.message, "error"); }
    finally { formSave.disabled = false; formSave.textContent = state.editingRow ? "Mettre à jour" : "Enregistrer"; }
}

// ── Confirmation Modal Logic ──────────────────────────────────
let confirmCallback = null;

function closeConfirmModal() {
    confirmOverlay.classList.remove("open");
    confirmCallback = null;
}

function openConfirm({ title, h3, text, actionLabel, actionCls, icon, onConfirm }) {
    confirmTitle.textContent = title;
    confirmH3.textContent = h3;
    confirmText.innerHTML = text;
    confirmActionBtn.textContent = actionLabel;
    confirmActionBtn.className = `btn ${actionCls}`;
    confirmIconWrap.innerHTML = icon || "";
    confirmCallback = onConfirm;
    confirmOverlay.classList.add("open");

    confirmActionBtn.onclick = async () => {
        confirmActionBtn.disabled = true;
        const originalLabel = confirmActionBtn.textContent;
        confirmActionBtn.textContent = "Traitement…";
        try {
            await confirmCallback();
            closeConfirmModal();
        } catch (err) {
            showToast("Erreur : " + err.message, "error");
        } finally {
            confirmActionBtn.disabled = false;
            confirmActionBtn.textContent = originalLabel;
        }
    };
}

function confirmDelete(rowIndex) {
    openConfirm({
        title: "Confirmer la suppression",
        h3: "Supprimer cette ligne ?",
        text: "Cette action supprimera la ligne de votre base de données. Elle est <strong>irréversible</strong>.",
        actionLabel: "Supprimer",
        actionCls: "btn-danger",
        icon: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="24" height="24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>`,
        onConfirm: async () => {
            await sendRequest("DELETE", { rowIndex });
            state.data[state.activeSheet] = state.data[state.activeSheet].filter(r => r._rowIndex !== rowIndex);
            renderAll();
            showToast("Ligne supprimée avec succès", "success");
        }
    });
}

function duplicateRow(rowIndex) {
    openConfirm({
        title: "Confirmer la duplication",
        h3: "Dupliquer cette ligne ?",
        text: "Une nouvelle ligne identique sera ajoutée à la base de données.",
        actionLabel: "Dupliquer",
        actionCls: "btn-primary",
        icon: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="24" height="24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7v8a2 2 0 002 2h6M8 7V5a2 2 0 012-2h4.586a1 1 0 01.707.293l4.414 4.414a1 1 0 01.293.707V15a2 2 0 01-2 2h-2M8 7H6a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2v-2" /></svg>`,
        onConfirm: async () => {
            const sheetKey = state.activeSheet;
            const cfg = SHEET_CONFIG[sheetKey];
            const row = (state.data[sheetKey] || []).find(r => r._rowIndex === rowIndex);
            if (!row) throw new Error("Ligne introuvable");

            const newRow = { ...row };
            delete newRow._rowIndex; // GAS gèrera le nouvel index

            await sendRequest("CREATE", { data: newRow });
            await fetchAllData();
            renderAll();
            showToast("Ligne dupliquée avec succès", "success");
        }
    });
}


// ═══════════════════════════════════════════════════════════════
// ─── MENU BUILDER ─────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════

const CUSTOM_MENUS_KEY = "aw27_custom_menus";
let mbColumns = []; // working columns while builder is open
let mbEditingKey = null; // null = new, string = editing existing

// ── Load saved menus on startup ───────────────────────────────
function loadCustomMenus() {
    const saved = localStorage.getItem(CUSTOM_MENUS_KEY);
    if (!saved) return;
    try {
        const menus = JSON.parse(saved);
        // Migration : corriger les anciennes clés pour les menus custom uniquement
        const migrated = menus.map(m => {
            if (m.custom) {
                return {
                    ...m,
                    cols: (m.cols || []).map(c => ({
                        ...c,
                        key: c.label  // toujours utiliser le label exact comme clé pour les menus custom
                    }))
                };
            }
            return m; // Ne pas forcer key = label pour les menus fixes !
        });
        let changed = false;
        migrated.forEach(m => {
            if (m.custom) {
                registerCustomMenu(m, false);
            } else if (SHEET_CONFIG[m.key] && (m.key === "details" || m.key === "sample" || m.key === "ordering")) {
                // Surcharge et fusion des colonnes pour les menus fixes
                const oldColsStr = JSON.stringify(m.cols);
                const merged = resolveAndMergeFixedCols(m.key, m.cols);
                SHEET_CONFIG[m.key].cols = merged;
                m.cols = merged; // Conserver la version fusionnée dans localStorage
                if (JSON.stringify(merged) !== oldColsStr) {
                    changed = true;
                }
            }
        });
        // Re-sauvegarder avec les clés corrigées et fusionnées, et synchroniser avec GAS si nécessaire
        if (changed) {
            persistCustomMenus();
        } else {
            localStorage.setItem(CUSTOM_MENUS_KEY, JSON.stringify(migrated));
        }
    } catch (e) { }
}

// ── Register a custom menu into SHEET_CONFIG + nav + state ────
function registerCustomMenu(menuDef, save = true) {
    const key = menuDef.key;

    // Add to SHEET_CONFIG
    SHEET_CONFIG[key] = {
        label: menuDef.label,
        sheetName: menuDef.label,  // vrai nom de la feuille Google Sheet
        custom: true,
        fixed: !!menuDef.fixed,    // menu reçu par transfert : permanent, non supprimable
        icon: menuDef.icon || "ti-folder",
        cols: menuDef.cols,
        kpis: [
            {
                label: "Total lignes", colorClass: "teal",
                icon: '<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M4 6h16M4 10h16M4 14h16M4 18h16"/></svg>',
                compute: rows => rows.length
            }
        ]
    };

    // Add to state.data
    if (!state.data[key]) state.data[key] = [];

    // Add nav item
    const nav = document.getElementById("custom-nav-items");
    if (nav && !document.getElementById("tab-custom-" + key)) {
        const btn = document.createElement("button");
        btn.className = "nav-item";
        btn.dataset.sheet = key;
        btn.dataset.custom = "1";
        btn.role = "tab";
        btn.setAttribute("aria-selected", "false");
        btn.id = "tab-custom-" + key;
        const iconId = menuDef.icon || "ti-folder";
        const iconDef = (typeof MB_ICONS !== 'undefined' && MB_ICONS.find(i => i.id === iconId)) || null;
        const iconSvgInner = iconDef ? iconDef.svg : '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M3 7a2 2 0 012-2h4l2 2h7a2 2 0 012 2v7a2 2 0 01-2 2H5a2 2 0 01-2-2V7z"/>';
        btn.innerHTML =
            '<span class="nav-icon">' +
            '<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="18" height="18">' + iconSvgInner + '</svg>' +
            '</span>' +
            '<span class="nav-label">' + esc(menuDef.label) + '</span>' +
            (menuDef.fixed ? '<span class="nav-fixed-pin" title="Menu fixe (reçu par transfert)" style="display:inline-flex;margin-left:4px;opacity:.55"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="12" height="12" fill="currentColor"><path d="M18 8h-1V6a5 5 0 00-10 0v2H6a2 2 0 00-2 2v10a2 2 0 002 2h12a2 2 0 002-2V10a2 2 0 00-2-2zM9 6a3 3 0 016 0v2H9V6z"/></svg></span>' : '') +
            '<button class="mb-nav-edit-btn" onclick="event.stopPropagation();openMenuEdit(\'' + key + '\')" title="Modifier">' +
            '<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="11" height="11"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>' +
            '</button>';

        // Click handler — navigate to this sheet
        btn.addEventListener("click", () => {
            state.activeView = "sheet";
            state.activeSheet = key;
            state.searchQuery = ""; state.filterDept = ""; state.filterClient = "";
            state.sortCol = null; state.sortDir = 1;
            searchInput.value = ""; deptFilter.value = "";
            const cf = document.getElementById("client-filter"); if (cf) cf.value = "";
            document.querySelectorAll(".nav-item").forEach(b => {
                b.classList.remove("active"); b.setAttribute("aria-selected", "false");
            });
            btn.classList.add("active"); btn.setAttribute("aria-selected", "true");
            const el = document.getElementById("header-sheet-title");
            if (el) el.textContent = menuDef.label;
            showTableView(); applyFilters(); renderKPIs();
            populateDeptFilter(); populateClientFilter();
        });

        nav.appendChild(btn);
    }

    // Persist
    if (save) persistCustomMenus();
}

// ── Persist menus : GAS (permanent) + localStorage (cache) ───
function persistCustomMenus() {
    const menus = Object.entries(SHEET_CONFIG)
        .filter(([key, v]) => v.custom || key === "details" || key === "sample" || key === "ordering")
        .map(([key, v]) => ({ key, label: v.label, cols: v.cols, custom: v.custom, icon: v.icon, fixed: v.fixed || undefined }));
    // Toujours sauvegarder en localStorage comme cache rapide
    localStorage.setItem(CUSTOM_MENUS_KEY, JSON.stringify(menus));
    // Pas d'envoi au serveur tant que la vraie liste des menus n'est pas chargée :
    // une ancienne liste (cache du navigateur) effacerait les menus ajoutés ailleurs (transfert…)
    if (!window.__orcMenusFromServer) return;
    // Sauvegarder en GAS pour persistance cross-navigateur / GitHub Pages
    sendRequest("SAVE_MENUS", { menus })
        .catch(() => { }); // silencieux si GAS non connecté
}

// ── Icon definitions (SVG, same style as sidebar nav icons) ────
const MB_ICONS = [
    { id: "ti-folder",       svg: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M3 7a2 2 0 012-2h4l2 2h7a2 2 0 012 2v7a2 2 0 01-2 2H5a2 2 0 01-2-2V7z"/>' },
    { id: "ti-file-text",    svg: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>' },
    { id: "ti-box",          svg: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M12 2l9 4.5V18L12 22 3 17.5V6.5L12 2z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M12 22V12M12 12L3 6.5M12 12l9-5.5"/>' },
    { id: "ti-users",        svg: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4" stroke-width="1.8" stroke-linecap="round"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"/>' },
    { id: "ti-chart-bar",    svg: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M18 20V10M12 20V4M6 20v-6"/>' },
    { id: "ti-truck",        svg: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M1 3h15v13H1zM16 8h4l3 3v5h-7V8z"/><circle cx="5.5" cy="18.5" r="2.5" stroke-width="1.8"/><circle cx="18.5" cy="18.5" r="2.5" stroke-width="1.8"/>' },
    { id: "ti-calendar",     svg: '<rect x="3" y="4" width="18" height="18" rx="2" ry="2" stroke-width="1.8" stroke-linecap="round"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M16 2v4M8 2v4M3 10h18"/>' },
    { id: "ti-cart",         svg: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4zM3 6h18"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M16 10a4 4 0 01-8 0"/>' },
    { id: "ti-clipboard",    svg: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M16 4h2a2 2 0 012 2v14a2 2 0 01-2 2H6a2 2 0 01-2-2V6a2 2 0 012-2h2"/><rect x="8" y="2" width="8" height="4" rx="1" ry="1" stroke-width="1.8"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M9 14l2 2 4-4"/>' },
    { id: "ti-camera",       svg: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z"/><circle cx="12" cy="13" r="4" stroke-width="1.8"/>' },
    { id: "ti-shirt",        svg: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M20.38 3.46L16 2a4 4 0 01-8 0L3.62 3.46a2 2 0 00-1.34 2.23l.58 3.57a1 1 0 00.99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 002-2V10h2.15a1 1 0 00.99-.84l.58-3.57a2 2 0 00-1.34-2.23z"/>' },
    { id: "ti-scissors",     svg: '<circle cx="6" cy="6" r="3" stroke-width="1.8"/><circle cx="6" cy="18" r="3" stroke-width="1.8"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M20 4L8.12 15.88M14.47 14.48L20 20M8.12 8.12L12 12"/>' },
    { id: "ti-ruler",        svg: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M21.3 8.7l-1 1-2-2 1-1a1 1 0 011.4 0l.6.6a1 1 0 010 1.4z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M14.5 15.5l5-5-6-6-5 5M3.5 20.5l3-3M8 12l-4.5 4.5a1 1 0 000 1.4l2.6 2.6a1 1 0 001.4 0L12 16"/>' },
    { id: "ti-palette",      svg: '<circle cx="13.5" cy="6.5" r=".5" stroke-width="2"/><circle cx="17.5" cy="10.5" r=".5" stroke-width="2"/><circle cx="8.5" cy="7.5" r=".5" stroke-width="2"/><circle cx="6.5" cy="12.5" r=".5" stroke-width="2"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 011.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/>' },
    { id: "ti-tag",          svg: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M20.59 13.41l-7.17 7.17a2 2 0 01-2.83 0L2 12V2h10l8.59 8.59a2 2 0 010 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7" stroke-width="2.5" stroke-linecap="round"/>' },
    { id: "ti-thread",       svg: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M4 4l16 16M4 8l12 12M8 4l12 12M4 12l8 8M12 4l8 8"/>' },
    { id: "ti-layers",       svg: '<polygon points="12 2 2 7 12 12 22 7 12 2" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><polyline points="2 17 12 22 22 17" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><polyline points="2 12 12 17 22 12" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>' },
    { id: "ti-grid",         svg: '<rect x="3" y="3" width="7" height="7" stroke-width="1.8" stroke-linecap="round"/><rect x="14" y="3" width="7" height="7" stroke-width="1.8" stroke-linecap="round"/><rect x="14" y="14" width="7" height="7" stroke-width="1.8" stroke-linecap="round"/><rect x="3" y="14" width="7" height="7" stroke-width="1.8" stroke-linecap="round"/>' },
    { id: "ti-package",      svg: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M12 2l10 5.5V17L12 22 2 16.5V7.5L12 2z"/><polyline stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" points="2 7 12 12 22 7"/><line x1="12" y1="22" x2="12" y2="12" stroke-width="1.8" stroke-linecap="round"/><line x1="7" y1="4.5" x2="17" y2="9.5" stroke-width="1.8" stroke-linecap="round"/>' },
    { id: "ti-settings",     svg: '<circle cx="12" cy="12" r="3" stroke-width="1.8"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z"/>' },
    { id: "ti-flask",        svg: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M9 3h6M9 3v8L4 20h16L15 11V3M9 3h6"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M6.5 16h11"/>' },
    { id: "ti-barcode",      svg: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M3 5v4M7 5v4M11 5v4M15 5v4M19 5v4M3 15v4M7 15v4M11 15v4M15 15v4M19 15v4"/><rect x="2" y="10" width="20" height="4" stroke-width="1.8" stroke-linecap="round"/>' },
    { id: "ti-home",         svg: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M3 9.5L12 3l9 6.5V20a1 1 0 01-1 1H4a1 1 0 01-1-1V9.5z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M9 21V12h6v9"/>' },
    { id: "ti-bell",         svg: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 01-3.46 0"/>' },
];

// ── Icon Selector Renderer ──────────────────────────────────────
function renderIconSelector(selectedIcon) {
    const container = document.getElementById("mb-icon-selector");
    if (!container) return;

    container.innerHTML = MB_ICONS.map(ic => {
        const isSel = ic.id === selectedIcon;
        return `<div class="mb-icon-item${isSel ? ' active' : ''}" title="${ic.id}" onclick="mbSelectIcon('${ic.id}')">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="${isSel ? 'var(--primary)' : '#94a3b8'}" width="20" height="20">${ic.svg}</svg>
        </div>`;
    }).join('');

    document.getElementById("mb-menu-icon").value = selectedIcon || "ti-folder";
    _updateIconPreview(selectedIcon);
}

function _updateIconPreview(iconId) {
    const found = MB_ICONS.find(i => i.id === iconId) || MB_ICONS[0];

    // Update preview box
    const prev = document.getElementById("mb-icon-preview");
    if (prev) prev.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="var(--primary)" width="20" height="20">${found.svg}</svg>`;

    // Update label text
    const lbl = document.getElementById("mb-icon-field-label");
    if (lbl) lbl.textContent = found.id.replace("ti-", "").replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase());
}

window.mbSelectIcon = function(ic) {
    renderIconSelector(ic);
    mbCloseIconPicker();
};

window.mbToggleIconPicker = function() {
    const popup   = document.getElementById("mb-icon-popup");
    const backdrop = document.getElementById("mb-icon-popup-backdrop");
    if (!popup) return;
    const isOpen = popup.style.display !== "none";
    if (isOpen) {
        mbCloseIconPicker();
    } else {
        // Render fresh with current selection
        renderIconSelector(document.getElementById("mb-menu-icon").value || "ti-folder");
        popup.style.display    = "block";
        if (backdrop) backdrop.style.display = "block";
        // Animate in
        popup.style.opacity    = "0";
        popup.style.transform  = "translate(-50%,-50%) scale(0.95)";
        popup.style.transition = "opacity 0.18s, transform 0.18s";
        requestAnimationFrame(() => {
            popup.style.opacity   = "1";
            popup.style.transform = "translate(-50%,-50%) scale(1)";
        });
    }
};

window.mbCloseIconPicker = function() {
    const popup    = document.getElementById("mb-icon-popup");
    const backdrop = document.getElementById("mb-icon-popup-backdrop");
    if (popup) {
        popup.style.opacity   = "0";
        popup.style.transform = "translate(-50%,-50%) scale(0.95)";
        setTimeout(() => { popup.style.display = "none"; }, 160);
    }
    if (backdrop) backdrop.style.display = "none";
};

// ── Open builder (new) ────────────────────────────────────────
function openMenuBuilder() {
    mbEditingKey = null;
    mbColumns = [{ label: "", type: "text", required: false }];
    document.getElementById("mb-menu-name").value = "";
    mbCloseIconPicker();
    renderIconSelector("ti-folder");
    document.getElementById("menu-builder-title").textContent = "Créer un menu";
    document.getElementById("mb-save-btn").textContent = "Créer le menu";
    renderMbColumns();
    document.getElementById("menu-builder-overlay").classList.add("open");
}


// ── Open builder (edit existing) ─────────────────────────────
function openMenuEdit(key) {
    const cfg = SHEET_CONFIG[key];
    if (!cfg) return;
    // Autoriser les menus fixes en plus des menus custom
    const isEditable = cfg.custom || key === "sample" || key === "details" || key === "ordering";
    if (!isEditable) return;
    mbEditingKey = key;
    mbColumns = cfg.cols.map(c => ({ ...c }));
    const nameInput = document.getElementById("mb-menu-name");
    if (nameInput) {
        nameInput.value = cfg.label;
        // Bloquer le renommage pour sample/details (le nom est fixe)
        nameInput.readOnly = !cfg.custom;
        nameInput.style.opacity = cfg.custom ? "" : "0.5";
        nameInput.title = cfg.custom ? "" : "Le nom de ce menu ne peut pas être modifié";
    }
    mbCloseIconPicker();
    renderIconSelector(cfg.icon || "ti-folder");
    document.getElementById("menu-builder-title").textContent = "Colonnes : " + cfg.label;
    document.getElementById("mb-save-btn").textContent = "Enregistrer";
    renderMbColumns();
    document.getElementById("menu-builder-overlay").classList.add("open");
}

function closeMenuBuilder() {
    mbCloseIconPicker();
    document.getElementById("menu-builder-overlay").classList.remove("open");
    mbColumns = []; mbEditingKey = null;
}

// ── Add a column row in the builder ──────────────────────────
function mbAddColumn() {
    mbColumns.push({ label: "", type: "text", required: false });
    renderMbColumns();
    // Focus the new input
    const inputs = document.querySelectorAll(".mb-col-label-input");
    if (inputs.length) inputs[inputs.length - 1].focus();
}

function mbRemoveColumn(idx) {
    mbColumns.splice(idx, 1);
    renderMbColumns();
}

function mbMoveColumn(idx, dir) {
    const newIdx = idx + dir;
    if (newIdx < 0 || newIdx >= mbColumns.length) return;
    [mbColumns[idx], mbColumns[newIdx]] = [mbColumns[newIdx], mbColumns[idx]];
    renderMbColumns();
}

function mbSyncColumn(idx, field, value) {
    mbColumns[idx][field] = field === "required" ? value : value;
}

// ── Render column builder rows ────────────────────────────────
function renderMbColumns() {
    const list = document.getElementById("mb-cols-list");
    if (!list) return;

    const typeOptions = ["text", "number", "date", "select", "textarea"].map(t =>
        '<option value="' + t + '">' +
        { text: "Texte", number: "Nombre", date: "Date", select: "Liste", textarea: "Bloc texte" }[t] +
        '</option>'
    ).join("");

    list.innerHTML = mbColumns.map((col, i) => {
        const selOpts = ["text", "number", "date", "select", "textarea"].map(t =>
            '<option value="' + t + '" ' + (col.type === t ? "selected" : "") + '>' +
            { text: "Texte", number: "Nombre", date: "Date", select: "Liste (options)", textarea: "Bloc texte" }[t] +
            '</option>'
        ).join("");

        const isSelect = col.type === "select";

        return '<div class="mb-col-row" id="mb-col-' + i + '">' +
            '<div class="mb-col-drag">' + (i + 1) + '</div>' +
            '<div class="mb-col-fields">' +
            '<div class="mb-col-top">' +
            '<input class="form-input mb-col-label-input" placeholder="Nom de colonne *" ' +
            'value="' + esc(col.label) + '" ' +
            'oninput="mbSyncColumn(' + i + ',' + "'label',this.value" + ')" />' +
            '<select class="form-select mb-col-type" onchange="mbSyncColumn(' + i + ',' + "'type',this.value" + '); mbColumns[' + i + '].type=this.value; renderMbColumns()">' +
            selOpts +
            '</select>' +
            '<label class="mb-col-req" title="Champ obligatoire">' +
            '<input type="checkbox" ' + (col.required ? "checked" : "") + ' onchange="mbSyncColumn(' + i + ',' + "'required',this.checked" + ')">' +
            '<span>Requis</span></label>' +
            '</div>' +
            (isSelect ? '<div class="mb-col-opts-row"><input class="form-input mb-col-opts-input" placeholder="Options séparées par virgule : Ex, Aaa, Bbb" ' +
                'value="' + esc((col.options || []).filter(o => o).join(", ")) + '" ' +
                'oninput="mbSyncColumn(' + i + ',' + "'options',this.value.split(',').map(s=>s.trim()).filter(Boolean)" + ')"/></div>' : "") +
            '</div>' +
            '<div class="mb-col-actions">' +
            (i > 0 ? '<button class="mb-act-btn" onclick="mbMoveColumn(' + i + ',-1)" title="Monter">↑</button>' : '<span></span>') +
            (i < mbColumns.length - 1 ? '<button class="mb-act-btn" onclick="mbMoveColumn(' + i + ',1)" title="Descendre">↓</button>' : '<span></span>') +
            (mbColumns.length > 1 ? '<button class="mb-act-btn mb-act-del" onclick="mbRemoveColumn(' + i + ')" title="Supprimer">✕</button>' : "") +
            '</div>' +
            '</div>';
    }).join("");
}

// ── Save the menu ─────────────────────────────────────────────
async function saveMenuBuilder() {
    const nameRaw = document.getElementById("mb-menu-name").value.trim();
    if (!nameRaw) { showToast("Nom du menu requis", "error"); return; }

    // Sync any unsaved label inputs
    document.querySelectorAll(".mb-col-label-input").forEach((inp, i) => {
        if (mbColumns[i]) mbColumns[i].label = inp.value.trim();
    });
    document.querySelectorAll(".mb-col-opts-input").forEach((inp, i) => {
        const colIdx = parseInt(inp.closest(".mb-col-row").id.replace("mb-col-", ""));
        if (mbColumns[colIdx]) {
            mbColumns[colIdx].options = ["", ...inp.value.split(",").map(s => s.trim()).filter(Boolean)];
        }
    });

    const validCols = mbColumns.filter(c => c.label);
    if (!validCols.length) { showToast("Ajoutez au moins une colonne", "error"); return; }

    // Build key from name
    const key = mbEditingKey || "custom_" + nameRaw.toLowerCase().replace(/[^a-z0-9]/g, "_").slice(0, 20) + "_" + Date.now().toString(36);

    const iconVal = document.getElementById("mb-menu-icon").value || "ti-folder";

    const menuDef = {
        key,
        label: nameRaw,
        icon: iconVal,
        cols: validCols.map(c => ({
            key: c.label,
            label: c.label,
            type: c.type,
            required: !!c.required,
            ...(c.type === "select" ? { options: c.options || [""] } : {}),
            ...(c.type === "textarea" || c.label.length > 15 ? { full: true } : {})
        }))
    };

    const btn = document.getElementById("mb-save-btn");
    btn.disabled = true; btn.textContent = "Enregistrement…";

    const editedCfg = mbEditingKey ? SHEET_CONFIG[mbEditingKey] : null;
    const targetSheetName = mbEditingKey
        ? (editedCfg?.sheetName || editedCfg?.label || nameRaw)
        : nameRaw;
    const isNonCustom = mbEditingKey === "sample" || mbEditingKey === "details" || mbEditingKey === "ordering";
    let gsSynced = true;

    try {
        if (mbEditingKey) {
            await sendRequest("UPDATE_SHEET_HEADERS", {
                sheetName: targetSheetName,
                columns: menuDef.cols.map(c => c.label)
            });
            showToast("Colonnes mises à jour dans Google Sheet \u2713", "success", 3000);
        } else {
            await sendRequest("CREATE_SHEET", { sheetName: targetSheetName, columns: menuDef.cols.map(c => c.label) });
            showToast("Menu cr\u00e9\u00e9 dans Google Sheet \u2713", "success", 3000);
        }
    } catch (e) {
        gsSynced = false;
        if (isNonCustom) {
            showToast("Erreur Google Sheet : " + (e.message || "synchronisation impossible"), "error", 4200);
            btn.disabled = false;
            btn.textContent = "Enregistrer";
            return;
        }
        showToast("Menu sauvegard\u00e9 localement (GS non connect\u00e9)", "info", 3000);
    }

    if (mbEditingKey) {
        // Pour les menus fixes : garder le label d'origine, mais on sauvegarde quand même leurs colonnes après avoir fusionné et restauré les clés
        if (isNonCustom) {
            menuDef.cols = resolveAndMergeFixedCols(key, menuDef.cols);
        }
        SHEET_CONFIG[key].cols = menuDef.cols;
        persistCustomMenus();

        if (!isNonCustom) {
            SHEET_CONFIG[key].label = menuDef.label;
            SHEET_CONFIG[key].sheetName = menuDef.label;
            SHEET_CONFIG[key].icon = menuDef.icon;
            const navBtn = document.getElementById("tab-custom-" + key);
            if (navBtn) {
                navBtn.querySelector(".nav-label").textContent = menuDef.label;
                const iconDef2 = MB_ICONS && MB_ICONS.find(i => i.id === menuDef.icon);
                const svgInner2 = iconDef2 ? iconDef2.svg : MB_ICONS[0].svg;
                navBtn.querySelector(".nav-icon").innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="18" height="18">' + svgInner2 + '</svg>';
            }
        }

        // Si on est sur ce menu, rafraîchir l'affichage (KPIs + tableau)
        if (state.activeSheet === key) {
            const titleEl = document.getElementById("header-sheet-title");
            if (titleEl && !isNonCustom) titleEl.textContent = menuDef.label;
            renderKPIs();
            applyFilters();
            renderTable();
        }

        // Recharger les données depuis GS pour refléter les nouvelles colonnes
        if (gsSynced) await fetchAllData();
    } else {
        registerCustomMenu(menuDef, true);
        // Auto-navigate to new menu
        const navBtn = document.getElementById("tab-custom-" + key);
        if (navBtn) navBtn.click();
    }

    btn.disabled = false;
    closeMenuBuilder();
}

// ── Import from Excel ──────────────────────────────────────────
async function handleExcelUpload(event) {
    const file = event.target.files[0];
    if (!file) return;
    event.target.value = ""; // reset input

    // Check XLSX library is loaded
    if (typeof XLSX === "undefined") {
        showToast("Bibliothèque Excel non chargée, réessayez dans quelques secondes.", "error", 4000);
        return;
    }

    // Use the menu name field if filled, otherwise derive from filename
    const nameFieldVal = (document.getElementById("mb-menu-name") || {}).value || "";
    let nameRaw = nameFieldVal.trim() || file.name.replace(/\.[^/.]+$/, "").trim();

    // If the name field is empty, ask via a cleaner in-page flow
    if (!nameRaw) {
        showToast("Renseignez d'abord le nom du menu avant d'importer.", "warning", 3500);
        const nameInput = document.getElementById("mb-menu-name");
        if (nameInput) nameInput.focus();
        return;
    }

    const key = "custom_" + nameRaw.toLowerCase().replace(/[^a-z0-9]/g, "_").slice(0, 20) + "_" + Date.now().toString(36);
    const iconVal = (document.getElementById("mb-menu-icon") || {}).value || "ti-folder";

    const saveBtn = document.getElementById("mb-save-btn");
    const origText = saveBtn ? saveBtn.textContent : "";
    if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = "Importation…"; }

    showToast("📂 Lecture du fichier Excel…", "info", 2500);

    const reader = new FileReader();
    reader.onload = async function (e) {
        try {
            const data = new Uint8Array(e.target.result);
            const workbook = XLSX.read(data, { type: "array", cellDates: true });
            const firstSheetName = workbook.SheetNames[0];
            const worksheet = workbook.Sheets[firstSheetName];

            const json = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: "" });
            if (!json.length) throw new Error("Fichier vide ou illisible.");

            // First non-empty row = headers
            let headerRow = null;
            let headerIdx = 0;
            for (let r = 0; r < Math.min(5, json.length); r++) {
                const row = json[r];
                const nonEmpty = row.filter(c => c !== null && c !== undefined && String(c).trim() !== "");
                if (nonEmpty.length >= 2) { headerRow = row; headerIdx = r; break; }
            }
            if (!headerRow) throw new Error("Aucun en-tête trouvé dans les 5 premières lignes.");

            const headers = headerRow.map(h => String(h ?? "").trim()).filter(Boolean);
            if (!headers.length) throw new Error("Colonnes vides.");

            // Build data rows
            const rowsData = [];
            for (let i = headerIdx + 1; i < json.length; i++) {
                const rowArray = json[i];
                if (!rowArray || rowArray.every(c => c === "" || c === null || c === undefined)) continue;
                const rowObj = {};
                headers.forEach((h, j) => {
                    let val = rowArray[j] ?? "";
                    // Format dates nicely
                    if (val instanceof Date) val = val.toISOString().slice(0, 10);
                    rowObj[h] = val;
                });
                rowsData.push(rowObj);
            }

            showToast(`📊 ${headers.length} colonnes · ${rowsData.length} lignes détectées. Envoi vers Google Sheets…`, "info", 3000);

            // Send to GAS
            await sendRequest("IMPORT_EXCEL", {
                sheetName: nameRaw,
                columns: headers,
                rows: rowsData
            }, "menu_builder");

            // Build menu definition
            const menuDef = {
                key,
                label: nameRaw,
                icon: iconVal,
                cols: headers.map(h => ({
                    key: h,
                    label: h,
                    type: "text",
                    required: false,
                    ...(h.length > 15 ? { full: true } : {})
                }))
            };

            showToast(`✅ Import réussi — ${rowsData.length} lignes importées`, "success", 4000);
            closeMenuBuilder();
            registerCustomMenu(menuDef, true);

            const navBtn = document.getElementById("tab-custom-" + key);
            if (navBtn) navBtn.click();

            await fetchAllData();

        } catch (err) {
            console.error("[ImportExcel]", err);
            showToast("Erreur import : " + err.message, "error", 6000);
        } finally {
            if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = origText; }
        }
    };

    reader.onerror = function() {
        showToast("Impossible de lire le fichier.", "error", 4000);
        if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = origText; }
    };

    reader.readAsArrayBuffer(file);
}




// ═══════════════════════════════════════════════════════════════
// ─── CUSTOM MENU – SMART ALERTS (drawer style) ────────────────
// ═══════════════════════════════════════════════════════════════

// ── Détection intelligente des colonnes ──────────────────────
function detectCustomCols(cols, menuLabel) {
    const find = patterns => {
        const c = cols.find(c => patterns.some(p => c.label.toLowerCase().includes(p)));
        return c ? c.key : null;
    };
    // Detect if this sheet is a Fabric Analysis sheet
    // On cherche dans le NOM DU MENU (cfg.label) ET dans les labels de colonnes
    const sheetNameHints = cols.map(c => c.label.toLowerCase()).join(" ");
    const menuHint = (menuLabel || "").toLowerCase();
    // Patterns qui identifient un menu Fabric Analysis
    const FABRIC_MENU_WORDS = ["analysis", "analyse", "analys", "fiber", "fibre", "efa", "labo"];
    const FABRIC_COL_PHRASES = ["fabric analysis", "fabric test", "efa", "test labo", "fiber test", "fibre test", "lab analysis", "composition test"];
    const FABRIC_DEVO_PHRASES = ["fabric devo", "fabric dev", "devo fabric"];

    // Patterns NON-Fabric explicites
    const NON_FABRIC_PATTERNS = ["lab dip", "labdip", "strike off", "strikeoff", "print strike", "color strike"];
    const isNonFabric = NON_FABRIC_PATTERNS.some(p => menuHint.includes(p));

    // Detect Fabric Devo
    const isFabricDevo = !isNonFabric && (
        FABRIC_DEVO_PHRASES.some(p => menuHint.includes(p)) ||
        FABRIC_DEVO_PHRASES.some(p => sheetNameHints.includes(p))
    );

    // Detect Care Label
    const CARE_LABEL_PATTERNS = ["care label", "carelabel", "care labels", "care_label", "etiquette soin", "label soin", "label care"];
    const isCareLabel = CARE_LABEL_PATTERNS.some(p => menuHint.includes(p));

    // Detect Trims Devo
    const TRIMS_DEVO_PATTERNS = ["trims devo", "trim devo", "trims dev", "trim dev", "trims development", "trim development"];
    const isTrimsDevo = TRIMS_DEVO_PATTERNS.some(p => menuHint.includes(p));

    // Detect Fabric Analysis
    const menuWords = menuHint.trim().split(/\s+/);
    const isFabricAnalysis = !isNonFabric && !isFabricDevo && (
        menuWords.some(w => FABRIC_MENU_WORDS.some(p => w === p || w.startsWith(p)))
        || FABRIC_COL_PHRASES.some(p => sheetNameHints.includes(p))
    );

    const findExact = (patterns) => {
        const c = cols.find(col => patterns.includes(col.label.toLowerCase()));
        return c ? c.key : null;
    };
    return {
        approval: find(["approval", "approv", "approved", "validation", "statut appr"]),
        sendingDate: find(["sending date", "send date", "sent date", "date envoi", "ship date", "sending", "date send"]),
        receivedDate: find(["received date", "receipt date", "date recep", "date recu", "reception", "received"]),
        readyDate: find(["ready date", "ready", "date pret", "date pr\u00eat", "due date", "expected date"]),
        resultDate: find(["result date", "date result"]),
        resultField: findExact(["result"]),
        fsrDate: find(["fsr date", "launch date", "date lancement", "date launch", "request date", "date request"]),
        fsrNumber: find(["fsr number", "fsr no", "fsr num", "fsr #", "fsr ref", "num\u00e9ro fsr", "no fsr", "reference fsr", "fsr"]),
        launchDate: find(["launched on", "launched", "launch", "lanc\u00e9", "date lanc", "sent to lab", "submitted", "submission date", "date soumis", "lab date", "date analyse", "analysis date"]),
        efaRef: find(["efa", "fabric ref", "fabric no", "fabric num", "lot", "batch", "test ref", "test no", "test num", "test id", "analyse ref", "analyse no", "ref test"]),
        isFabricAnalysis,
        isFabricDevo, // Added
        isTrimsDevo,
        isCareLabel,
        nlSubmission: find(["nl submission", "nl sub", "submission nl", "envoi nl", "send nl", "nl send", "nl date", "submission date"]),
        keepSample: find(["keep sample", "keep spl", "keep", "retain", "sample conserv", "echantillon conserv"]),
        trimsDetails: find(["trims detail", "trim detail", "trims details", "accessories detail", "detail trim"]),
        awb: find(["awb", "tracking", "bordereau", "lta"]),
        fabric: find(["fabric", "tissu", "matière", "matiere", "material", "textile", "gmt fabric", "bulk fabric"]),
        color: find(["color", "colour", "coloris", "couleur", "gmt color", "shade", "teinte"]),
        style: find(["style", "ref", "reference", "article"]),
        client: find(["client", "buyer", "brand", "marque"]),
        description: find(["description", "desc", "name", "nom", "fabric", "tissu", "mati\u00e8re"]),
        comments: find(["comment", "remarks", "note", "observation"]),
        poDate: find(["po date", "po_date", "date po", "date commande", "order date"]),
        artworkReceived: find(["artwork received", "artwork receipt", "artwork recu", "artwork re\u00e7u", "received artwork", "art received"]),
        artworkSubmission: find(["artwork submission", "artwork submit", "submission artwork", "art submission", "artwork envoy"]),
        artworkApproval: find(["artwork approval", "art approval", "artwork approved", "approval artwork", "approval", "approv", "approved", "validation"]),
        // Quantity fields for JS-side Balance formulas
        // NOTE: patterns ordered most-specific first; bare "received"/"ordered" removed to avoid collision with date columns
        orderedQty: find(["order qty", "ordered qty", "qty ordered", "qty cmd", "quantit\u00e9 command\u00e9e", "order quantity"]),
        receivedQty: find(["grned qty", "grned", "received qty", "qty received", "livr\u00e9", "delivered qty", "qty delivered", "qty livr\u00e9", "receipt qty"]),
        balanceField: find(["balance", "diff", "reste", "\u00e9cart", "ecart", "excess"])
    };
}

/**
 * Computes JS-side formulas for a set of rows based on column configuration.
 * Currently supports Balance = Ordered - Received.
 */
/**
 * Internal logic to apply calculations to a single row.
 */
function _applyRowCalculations(row, det) {
    if (!det || !det.balanceField || !det.orderedQty || !det.receivedQty) return row;

    const balanceKey = det.balanceField;
    const orderKey = det.orderedQty;
    const receivedKey = det.receivedQty;

    // Only compute if at least one operand has a value
    // This avoids populating the balance for totally empty rows
    const hasOrder = row[orderKey] !== undefined && row[orderKey] !== "" && row[orderKey] !== null;
    const hasReceived = row[receivedKey] !== undefined && row[receivedKey] !== "" && row[receivedKey] !== null;

    if (hasOrder || hasReceived) {
        const orderVal = parseFloat(String(row[orderKey] || "0").replace(/[^0-9.-]/g, "")) || 0;
        const receivedVal = parseFloat(String(row[receivedKey] || "0").replace(/[^0-9.-]/g, "")) || 0;

        // Result = Ordered - Received
        // (Negative = Excess, Positive = Reste)
        row[balanceKey] = orderVal - receivedVal;
    } else {
        // If neither operand is present, ensure balance is empty/removed
        // This is important for cleaned rows
        delete row[balanceKey];
    }
    return row;
}

/**
 * Computes JS-side formulas for a set of rows based on column configuration.
 * Currently supports Balance = Ordered - Received.
 */
function computeSheetCalculations(rows, cfg) {
    if (!rows || !rows.length || !cfg || !cfg.cols) return rows;

    // Detect operands
    const det = detectCustomCols(cfg.cols, cfg.label);

    // We only compute if we have both operands and a target
    if (!det.balanceField || !det.orderedQty || !det.receivedQty) return rows;

    console.info(`[AW27] Computing formulas for ${cfg.label} (using ${det.orderedQty} & ${det.receivedQty} -> ${det.balanceField})`);

    return rows.map(r => _applyRowCalculations(r, det));
}



function timeAgo(dateVal) {
    if (!dateVal) return null;
    const d = new Date(dateVal);
    if (isNaN(d)) return null;
    // Normaliser les deux dates à minuit pour comparer des jours calendaires
    d.setHours(0, 0, 0, 0);
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const diffDays = Math.round((today - d) / 86400000);
    if (diffDays === 0) return "aujourd'hui";
    if (diffDays === 1) return "hier";
    if (diffDays < 7) return "il y a " + diffDays + " jour(s)";
    if (diffDays < 30) return "il y a " + Math.floor(diffDays / 7) + " semaine(s)";
    if (diffDays < 365) return "il y a " + Math.floor(diffDays / 30) + " mois";
    return "il y a " + Math.floor(diffDays / 365) + " an(s)";
}

function isApproved(val) {
    return String(val ?? "").toLowerCase() === "approved";
}
function isSent(val) {
    return !!(val && String(val).trim() !== "");
}

// ─── Auto-Refresh : données rechargées toutes les 10 min, sans rien demander ───
//  • En silence : seule la fine barre de progression en haut apparaît.
//  • Jamais pendant une saisie : si l'utilisateur écrit, édite une cellule
//    ou a une fenêtre ouverte, on attend qu'il ait fini (nouvel essai 30 s après).
//  • Onglet caché ou hors-ligne : on attend ; au retour sur l'onglet, si les
//    données ont plus de 10 min, on les recharge tout de suite.
//  • La position de défilement est conservée.
const AUTO_REFRESH_MS = 10 * 60 * 1000;

function _userIsBusy() {
    const ae = document.activeElement;
    if (ae && (ae.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName))) {
        // champ de recherche / filtre : pas bloquant
        const soft = ae.matches && ae.matches("[type=search], #db-search, .search-input, [placeholder*='Rechercher'], #fu-chat-input");
        if (!soft) return true;
    }
    return !!document.querySelector(
        ".modal-overlay.open, .modal.open, .modal-backdrop.show, #sa-table-modal-overlay.open, #psd-val-modal," +
        " .inline-editor, .inline-edit, .cell-editing, td.editing, [data-editing='1'], .psd-inline-editor," +
        " #wn-overlay.open, .wn-overlay.open, .dropdown-menu.show"
    );
}

function _saveScroll() {
    const list = [{ el: "window", top: window.scrollY, left: window.scrollX }];
    document.querySelectorAll("body *").forEach(el => {
        if ((el.scrollTop > 0 || el.scrollLeft > 0) && el.id) list.push({ el: "#" + el.id, top: el.scrollTop, left: el.scrollLeft });
        else if ((el.scrollTop > 0 || el.scrollLeft > 0) && el.classList.length) {
            const sel = "." + [...el.classList].map(c => CSS.escape(c)).join(".");
            const idx = [...document.querySelectorAll(sel)].indexOf(el);
            list.push({ el: sel, idx, top: el.scrollTop, left: el.scrollLeft });
        }
    });
    return list;
}
function _restoreScroll(list) {
    list.forEach(s => {
        try {
            if (s.el === "window") { window.scrollTo(s.left, s.top); return; }
            const el = s.idx != null ? document.querySelectorAll(s.el)[s.idx] : document.querySelector(s.el);
            if (el) { el.scrollTop = s.top; el.scrollLeft = s.left; }
        } catch (_) { }
    });
}

let _autoRefreshing = false;
async function _autoRefresh(reason) {
    if (_autoRefreshing || state.loading || !state._loadedOnce) return;
    if (document.hidden || navigator.onLine === false) return;
    if (_userIsBusy()) return;                       // on réessaiera au prochain passage (30 s)
    _autoRefreshing = true;
    const scroll = _saveScroll();
    try {
        await fetchAllData();
        requestAnimationFrame(() => _restoreScroll(scroll));
        console.info("[ORCHESTRA] Données actualisées automatiquement (" + reason + ")");
    } catch (e) {
        console.warn("[ORCHESTRA] Actualisation automatique échouée :", e);
    } finally {
        _autoRefreshing = false;
    }
}

(function startAutoRefresh() {
    setInterval(() => {
        const elapsed = Date.now() - (state._lastFetch || 0);
        if (elapsed >= AUTO_REFRESH_MS) _autoRefresh("10 min");
    }, 30 * 1000);
    // Retour sur l'onglet / reconnexion : rattraper si les données sont trop vieilles
    const catchUp = (why) => {
        if (Date.now() - (state._lastFetch || 0) >= AUTO_REFRESH_MS) setTimeout(() => _autoRefresh(why), 800);
    };
    document.addEventListener("visibilitychange", () => { if (!document.hidden) catchUp("retour sur l'onglet"); });
    window.addEventListener("online", () => catchUp("connexion rétablie"));
})();

// ─── Quick-Update (inline status change) ──────────────────────
async function quickUpdate(rowIndex, field, value, sheet) {
    const sheetRows = state.data[sheet];
    const row = sheetRows.find(r => r._rowIndex === rowIndex);
    if (!row) return;

    // Optimistic UI update
    row[field] = value;

    // Recalculate formulas locally
    const cfg = SHEET_CONFIG[sheet];
    if (cfg) {
        const det = detectCustomCols(cfg.cols, cfg.label);
        _applyRowCalculations(row, det);
    }

    applyFilters();
    if (state.activeView === "sheet") renderTable();

    try {
        const data = { ...row };
        delete data._rowIndex;
        data[field] = value;
        await sendRequest("UPDATE", { data, rowIndex }, sheet);
        showToast("Mis à jour : " + field, "success", 2000);
    } catch (err) {
        // Rollback
        showToast("Erreur : " + err.message, "error");
        await fetchAllData();
    }
}

async function sendRequest(action, payload, sheetOverride = null) {
    if (GOOGLE_APPS_SCRIPT_URL === "YOUR_WEB_APP_URL_HERE") { await new Promise(r => setTimeout(r, 500)); return { status: "ok" }; }
    // Pour les feuilles custom, envoyer le vrai nom au lieu de la clé interne
    const rawKey = sheetOverride || state.activeSheet;
    const cfg = SHEET_CONFIG[rawKey];
    const sheet = (cfg && cfg.sheetName) ? cfg.sheetName : rawKey;
    const res = await fetch(GOOGLE_APPS_SCRIPT_URL, { method: "POST", body: JSON.stringify({ action, sheet, ...payload }) });
    const json = await res.json();
    if (json.status !== "ok") throw new Error(json.message);
    return json;
}


// ─── Image Upload ────────────────────────────────────────────
async function imgOpen(styleCode, rowIndex, currentUrl) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/*";
  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    const MAX_SIZE = 1.5 * 1024 * 1024;
    let fileToUpload = file;
    if (file.size > MAX_SIZE) fileToUpload = await _compressImage(file, 0.75);
    const ext = file.name.split(".").pop().toLowerCase() || "jpg";
    const fileName = styleCode + "." + ext;
    showToast("Upload de l'image en cours…", "info", 8000);
    try {
      const base64 = await _fileToBase64(fileToUpload);
      const payload = {
        action: "UPLOAD_IMAGE",
        sheet: "details",
        styleCode,
        fileName,
        base64Data: base64.split(",")[1],
        mimeType: fileToUpload.type || "image/jpeg"
      };

      const res = await fetch(GOOGLE_APPS_SCRIPT_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        redirect: "follow",
        body: JSON.stringify(payload)
      });

      const json = await res.json();
      if (json.status !== "ok") throw new Error(json.message || "Erreur GAS");

      // Construire thumbUrl depuis fileId (plus fiable)
      const fileId = json.fileId || "";
      const thumbUrl = fileId
        ? "https://lh3.googleusercontent.com/d/" + fileId
        : (json.thumbUrl || json.url || "");

      if (!thumbUrl) throw new Error("Aucune URL image retournée par le serveur.");

      // Mettre à jour le state
      const row = (state.data.details || []).find(r => r._rowIndex === rowIndex);
      if (row) {
        row["_imageUrl"] = thumbUrl;
        row["Image"]     = json.url || thumbUrl;
      }

      // Mettre à jour les cards du dashboard sans tout re-rendre
      document.querySelectorAll(`.dbs-sc[data-style-raw="${CSS.escape(styleCode)}"]`).forEach(card => {
        card.dataset.imageUrl = thumbUrl;
        const imgWrap = card.querySelector(".dbs-sc-img-wrap");
        if (imgWrap) {
          const lbDesc = (card.dataset.descriptionFull || "").replace(/'/g, "\\'");
          imgWrap.className = "dbs-sc-img-wrap";
          imgWrap.innerHTML = `<img class="dbs-sc-img" src="${thumbUrl}" alt="${styleCode}" loading="lazy" referrerpolicy="no-referrer"
            onclick="openImageLightbox(this.src, '${styleCode}', '${lbDesc}')"/>`;
        }
      });

      // Rafraîchir le tableau si on est sur la vue sheet Details
      if (state.activeView === "sheet" && state.activeSheet === "details") {
        applyFilters();
      }

      showToast("Image uploadée ✓", "success");

    } catch (err) {
      console.error("[imgOpen] Erreur :", err);
      showToast("Erreur upload image : " + err.message, "error");
    }
  };
  input.click();
}

function _fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = e => resolve(e.target.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function _compressImage(file, quality = 0.75) {
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const MAX_W = 800;
      let w = img.width, h = img.height;
      if (w > MAX_W) { h = Math.round(h * MAX_W / w); w = MAX_W; }
      const canvas = document.createElement("canvas");
      canvas.width = w; canvas.height = h;
      canvas.getContext("2d").drawImage(img, 0, 0, w, h);
      canvas.toBlob(blob => resolve(blob), "image/jpeg", quality);
      URL.revokeObjectURL(url);
    };
    img.src = url;
  });
}
window.uploadCommentPDF = async function (rowIndex, colKey, fileName, base64Data, mimeType, _unused) {
  const sheetKey = window.state?.activeSheet || "ordering";
  const cfg = window.SHEET_CONFIG?.[sheetKey];
  const sheetName = (cfg && cfg.sheetName) ? cfg.sheetName : sheetKey;

  const payload = {
    action: "UPLOAD_ORDERING_FILE",
    sheet: sheetName,
    colKey,
    rowIndex,
    fileName,
    base64Data,
    mimeType
  };

  const res = await fetch(window.GOOGLE_APPS_SCRIPT_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    redirect: "follow",
    body: JSON.stringify(payload)
  });

  const json = await res.json();
  if (json.status !== "ok") throw new Error(json.message || "Erreur GAS lors de l'upload");
  if (!json.url) throw new Error("Aucune URL retournée par le serveur.");

  return json.url;
};
function showToast(msg, type = "info", duration = 3500) {
    const toast = document.createElement("div"); toast.className = `toast ${type}`; toast.innerHTML = `<span class="toast-msg">${msg}</span>`;
    toastContainer.appendChild(toast);
    setTimeout(() => { toast.style.animation = "toast-out 0.3s ease forwards"; setTimeout(() => toast.remove(), 300); }, duration);
}

function esc(s) { return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
function sanitizeId(s) { return s.replace(/\s+/g, "_").replace(/[^a-zA-Z0-9_-]/g, ""); }

// ─── Style Details Modal ──────────────────────────────────────
const styleModalOverlay = document.getElementById("style-modal-overlay");
const styleModalTitle = document.getElementById("style-modal-title");
const styleModalBody = document.getElementById("style-modal-body");
let _currentStyleName = "";

function openStyleModal(styleName) {
    _currentStyleName = styleName;
    styleModalTitle.textContent = `Détails du Style : ${styleName}`;
    document.getElementById("style-modal-subtitle").textContent = "Couleurs & Articles";
    renderStyleModalBody();
    styleModalOverlay.classList.add("open");
}

function renderStyleModalBody() {
    const styleRows = state.data.style.filter(r => r.Style === _currentStyleName);
    let html = `<div class="style-section"><h4><svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01"/></svg> Couleurs & Articles</h4>
    <table class="style-detail-table"><thead><tr><th>GMT Color</th><th>Pantone</th><th>Color Code</th><th>Approval</th><th>PO</th><th>Articles</th><th>Prepack Barcode</th><th style="width:80px;text-align:center;">Actions</th></tr></thead><tbody id="style-table-body">`;
    if (styleRows.length) {
        styleRows.forEach(r => { const _apvl = r["Approval"] || ""; const _apvlCls = _apvl === "Approved" ? "color:var(--success,#16a34a);font-weight:600" : _apvl === "Rejected" ? "color:var(--danger,#dc2626);font-weight:600" : "color:var(--text-muted,#94a3b8)"; html += `<tr data-row="${r._rowIndex}" id="style-row-${r._rowIndex}"><td><span class="color-badge">${esc(r["GMT Color"]) || "—"}</span></td><td>${esc(r["Pantone"]) || "—"}</td><td>${esc(r["Color Code"]) || "—"}</td><td style="${_apvlCls}">${_apvl || "—"}</td><td>${esc(r["PO"]) || "—"}</td><td>${esc(r["Articles"]) || "—"}</td><td>${esc(r["Prepack Barcode"]) || "—"}</td><td style="text-align:center;"><button class="btn btn-edit btn-icon btn-xs" onclick="editStyleRow(${r._rowIndex})"><svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg></button></td></tr>`; });
    } else { html += `<tr><td colspan="8" style="text-align:center;color:var(--text-muted);padding:1.5rem;">Aucune couleur enregistrée.</td></tr>`; }
    html += `</tbody></table><div style="margin-top:1rem;"><button class="btn btn-primary btn-sm" onclick="showAddStyleRow()"><svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="13" height="13"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M12 4v16m8-8H4"/></svg> Ajouter une couleur</button></div>
    <div id="style-add-form" class="style-inline-form" style="display:none;margin-top:1rem;"><div class="style-form-grid"><div class="style-form-group"><label class="form-label">GMT Color</label><input class="form-input" id="sf-gmt" placeholder="ex: KHAKI"/></div><div class="style-form-group"><label class="form-label">Pantone</label><input class="form-input" id="sf-pantone" placeholder="ex: Smoky Olive"/></div><div class="style-form-group"><label class="form-label">Color Code</label><input class="form-input" id="sf-colorcode" placeholder="ex: 19-4011 TCX"/></div><div class="style-form-group"><label class="form-label">Approval</label><select class="form-input" id="sf-approval"><option value="">---</option><option value="Approved">Approved</option><option value="Rejected">Rejected</option></select></div><div class="style-form-group"><label class="form-label">PO</label><input class="form-input" id="sf-po" placeholder="ex: 1202363673"/></div><div class="style-form-group"><label class="form-label">Articles</label><input class="form-input" id="sf-articles" placeholder="ex: 10953373"/></div><div class="style-form-group"><label class="form-label">Prepack Barcode</label><input class="form-input" id="sf-prepack" placeholder="ex: 123456789"/></div></div><div class="style-form-actions"><button class="btn btn-ghost btn-sm" onclick="hideAddStyleRow()">Annuler</button><button class="btn btn-primary btn-sm" onclick="saveNewStyleRow()">Enregistrer</button></div></div></div>`;
    styleModalBody.innerHTML = html;
}

function showAddStyleRow() { document.getElementById("style-add-form").style.display = "block"; document.getElementById("sf-gmt").focus(); }
function hideAddStyleRow() { document.getElementById("style-add-form").style.display = "none";["sf-gmt", "sf-pantone", "sf-colorcode", "sf-po", "sf-articles", "sf-prepack"].forEach(id => document.getElementById(id).value = ""); document.getElementById("sf-approval").value = ""; }
async function saveNewStyleRow() { const g = document.getElementById("sf-gmt").value.trim(); if (!g) { showToast("GMT Color requis", "error"); return; } const btn = document.querySelector("#style-add-form .btn-primary"); btn.disabled = true; btn.textContent = "Enregistrement…"; try { await sendRequest("CREATE", { data: { Style: _currentStyleName, "GMT Color": g, Pantone: document.getElementById("sf-pantone").value.trim(), "Color Code": document.getElementById("sf-colorcode").value.trim(), Approval: document.getElementById("sf-approval").value, PO: document.getElementById("sf-po").value.trim(), Articles: document.getElementById("sf-articles").value.trim(), "Prepack Barcode": document.getElementById("sf-prepack").value.trim() } }, "style"); showToast("Couleur ajoutée", "success"); await fetchAllData(); renderStyleModalBody(); } catch (err) { showToast("Erreur : " + err.message, "error"); btn.disabled = false; btn.textContent = "Enregistrer"; } }
function editStyleRow(idx) { const row = state.data.style.find(r => r._rowIndex === idx); if (!row) return; const tr = document.getElementById(`style-row-${idx}`); if (!tr) return; const _apvlVal = row["Approval"] || ""; tr.innerHTML = `<td><input class="form-input form-input-sm" id="edit-gmt-${idx}" value="${esc(row["GMT Color"] || "")}"/></td><td><input class="form-input form-input-sm" id="edit-pantone-${idx}" value="${esc(row["Pantone"] || "")}"/></td><td><input class="form-input form-input-sm" id="edit-colorcode-${idx}" value="${esc(row["Color Code"] || "")}"/></td><td><select class="form-input form-input-sm" id="edit-approval-${idx}"><option value=""${_apvlVal === "" ? " selected" : ""}>---</option><option value="Approved"${_apvlVal === "Approved" ? " selected" : ""}>Approved</option><option value="Rejected"${_apvlVal === "Rejected" ? " selected" : ""}>Rejected</option></select></td><td><input class="form-input form-input-sm" id="edit-po-${idx}" value="${esc(row["PO"] || "")}"/></td><td><input class="form-input form-input-sm" id="edit-articles-${idx}" value="${esc(row["Articles"] || "")}"/></td><td><input class="form-input form-input-sm" id="edit-prepack-${idx}" value="${esc(row["Prepack Barcode"] || "")}"/></td><td style="text-align:center;white-space:nowrap;"><button class="btn btn-primary btn-icon btn-xs" onclick="saveStyleRow(${idx})"><svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg></button><button class="btn btn-ghost btn-icon btn-xs" onclick="renderStyleModalBody()" style="margin-left:4px;"><svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg></button></td>`; document.getElementById(`edit-gmt-${idx}`).focus(); }
async function saveStyleRow(idx) { const g = document.getElementById(`edit-gmt-${idx}`).value.trim(); if (!g) { showToast("GMT Color requis", "error"); return; } try { await sendRequest("UPDATE", { data: { Style: _currentStyleName, "GMT Color": g, Pantone: document.getElementById(`edit-pantone-${idx}`).value.trim(), "Color Code": document.getElementById(`edit-colorcode-${idx}`).value.trim(), Approval: document.getElementById(`edit-approval-${idx}`).value, PO: document.getElementById(`edit-po-${idx}`).value.trim(), Articles: document.getElementById(`edit-articles-${idx}`).value.trim(), "Prepack Barcode": document.getElementById(`edit-prepack-${idx}`).value.trim() }, rowIndex: idx }, "style"); const i = state.data.style.findIndex(r => r._rowIndex === idx); if (i !== -1) Object.assign(state.data.style[i], { "GMT Color": g, Pantone: document.getElementById(`edit-pantone-${idx}`).value.trim(), "Color Code": document.getElementById(`edit-colorcode-${idx}`).value.trim(), Approval: document.getElementById(`edit-approval-${idx}`).value, PO: document.getElementById(`edit-po-${idx}`).value.trim(), Articles: document.getElementById(`edit-articles-${idx}`).value.trim(), "Prepack Barcode": document.getElementById(`edit-prepack-${idx}`).value.trim() }); showToast("Ligne mise à jour", "success"); renderStyleModalBody(); } catch (err) { showToast("Erreur : " + err.message, "error"); } }
function closeStyleModal() { styleModalOverlay.classList.remove("open"); _currentStyleName = ""; }

// ─── Export Excel ─────────────────────────────────────────────

// Utilitaire : retourne XLSX dès qu'il est disponible (attente max 8s)
function _waitForXLSX(callback) {
    if (typeof XLSX !== "undefined") { callback(XLSX); return; }
    let tries = 0;
    const interval = setInterval(() => {
        if (typeof XLSX !== "undefined") {
            clearInterval(interval);
            callback(XLSX);
        } else if (++tries > 40) { // 40 × 200ms = 8s
            clearInterval(interval);
            callback(null);
        }
    }, 200);
}

function exportExcel() {
    _waitForXLSX(function (XL) {
        if (!XL) { showToast("Bibliothèque Excel non chargée — vérifiez votre connexion", "error"); return; }
        const cfg = SHEET_CONFIG[state.activeSheet];
        const rows = state.filteredData.length ? state.filteredData : state.data[state.activeSheet];
        if (!rows.length) { showToast("Aucune donnée à exporter", "info"); return; }
        const headers = cfg.cols.map(c => c.label);
        const data = rows.map(row => {
            const obj = {};
            cfg.cols.forEach(c => {
                let v = row[c.key] ?? "";
                if (c.type === "date" && v) try { v = new Date(v).toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" }); } catch (e) { }
                if (c.key === "Size" && typeof v === "string" && v.startsWith("'")) v = v.substring(1);
                obj[c.label] = String(v);
            });
            return obj;
        });
        const ws = XL.utils.json_to_sheet(data, { header: headers });
        const wb = XL.utils.book_new();
        XL.utils.book_append_sheet(wb, ws, cfg.label);
        XL.writeFile(wb, `AW27_${cfg.label}_${new Date().toISOString().slice(0, 10)}.xlsx`);
        showToast(`Export — ${cfg.label} (${rows.length} lignes)`, "success");
    });
}

// ═══════════════════════════════════════════════════════════════
// ─── GLOBAL NOTIFICATION SYSTEM ───────────────────────────────
// ═══════════════════════════════════════════════════════════════
/*
 * LOGIQUE MÉTIER — règles strictement mutuellement exclusives
 *
 * SAMPLE (PSS) — cycle de vie d'une sample :
 *   PSD/Ready Date arrive → on attend la réception du PSS dans les 2j
 *   Les états s'enchaînent et ne se cumulent JAMAIS :
 *
 *   État A : Ready Date dépassée ET pas encore reçu (Received Date vide)
 *            ET pas encore envoyé (Sending Date vide) ET pas Approved
 *            → "PSS non reçu — Ready Date dépassée de Xj · Relancer la factory"
 *            (dès que Received Date est renseigné, cette alerte disparaît)
 *
 *   État B : Ready Date = aujourd'hui, mêmes conditions qu'état A
 *            → "PSS attendu aujourd'hui · Prévoir la réception"
 *
 *   État C : Received Date renseigné + Sending Date vide + pas Approved
 *            → "PSS reçu — à envoyer au client · Organiser l'envoi"
 *            (dès que Sending Date est renseigné, cette alerte disparaît)
 *
 *   État D : Sending Date renseigné + pas Approved
 *            → "PSS envoyé — approbation en attente depuis Xj"
 *            (urgence progressive : >7j relancer, >14j urgent)
 *            (dès que Approval = Approved, cette alerte disparaît)
 *
 * ORDERING :
 *   - Ready Date dépassée + pas Delivered/Cancelled → Livraison en retard
 *   - Ready Date dans ≤14j + pas Delivered          → À risque
 *   - Pas de PO + pas Cancelled                     → PO manquant
 *
 * CUSTOM : même logique que Sample si colonnes détectées + dates dépassées
 */

// ── PSD (colonne "PSD" de Details) : peut être une date OU un texte
//    ("All OK", "In House", "All OK - 2026-12-09", "TBC"…)
//    Retourne { date: Date|null, text: string }
function _psdInfo(val) {
    const s = String(val == null ? "" : val).trim();
    if (!s || /^invalid date$/i.test(s)) return { date: null, text: "" };
    const mk = (y, m, d) => { const x = new Date(y, m - 1, d); return isNaN(x) ? null : x; };
    let m;
    if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {                       // ISO du Sheet → heure locale
        const d = new Date(s);
        return isNaN(d) ? { date: null, text: s } : { date: new Date(d.getFullYear(), d.getMonth(), d.getDate()), text: "" };
    }
    if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)))          return { date: mk(+m[1], +m[2], +m[3]), text: "" };
    if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)))        return { date: mk(+m[3], +m[2], +m[1]), text: "" }; // JJ/MM/AAAA
    return { date: null, text: s };                               // texte : affiché tel quel
}

function _fmtDate(val) {
    if (!val) return "—";
    try { return new Date(val).toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" }); }
    catch (e) { return String(val); }
}
function _daysDiff(dateVal) {
    // Retourne un entier : positif = dans le futur, négatif = passé
    const d = new Date(dateVal); d.setHours(0, 0, 0, 0);
    const t = new Date(); t.setHours(0, 0, 0, 0);
    return Math.round((d - t) / 86400000);
}

// Statut négatif : « Not Shipped », « Not Delivered », « Non livré », « Pas encore expédié »…
// Ces textes CONTIENNENT « shipped » / « delivered » / « livré » : à tester AVANT les mots-clés positifs,
// sinon une commande non expédiée est prise pour une commande terminée (et son alerte disparaît).
const _NEGATIVE_STATUS_RE = /\b(?:not|non|pas|no|never|jamais)\b|\b(?:unshipped|undelivered|incomplete|incomplet)/;
function _isNegativeStatus(val) {
    return _NEGATIVE_STATUS_RE.test(String(val || "").trim().toLowerCase());
}

/**
 * Détermine de manière robuste si une ligne est "terminée" (livrée, approuvée, close).
 * Vérifie plusieurs colonnes (Status, Delivery Status, Approval) et gère le FR/EN.
 */
function _isRowCompleted(row) {
    if (!row) return false;

    // 1. Check Status & Delivery columns
    const statusKeys = ["Status", "Delivery Status", "Delivery", "Statut", "Livraison"];
    const completeKeywords = [
        "delivered", "shipped", "livré", "livre", "expédié", "expedie",
        "done", "terminé", "termine", "clos", "closed", "complet", "complete",
        "transit", "en cours", "en route"
    ];

    for (const key of statusKeys) {
        const val = String(row[key] || "").trim().toLowerCase();
        if (_isNegativeStatus(val)) continue; // « Not Shipped » n'est pas « shipped »
        if (completeKeywords.some(kw => val.includes(kw))) return true;
    }

    // 2. Check Approval column (specifically for Samples or Artworks)
    const appVal = String(row["Approval"] || "").trim().toLowerCase();
    if (appVal === "approved" || appVal === "approuvé" || appVal === "approuve") {
        return true;
    }

    return false;
}

// ── Icones SVG Professionnelles ────────────────────────────────
const ICONS = {
    clipboard: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="14" height="14"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01"/></svg>`,
    alert: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="14" height="14"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>`,
    clock: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="14" height="14"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>`,
    package: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="14" height="14"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"/></svg>`,
    mail: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="14" height="14"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/></svg>`,
    beaker: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="14" height="14"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z"/></svg>`
};

// ─── TESTING : colonnes nécessaires à la règle de notification ────
// Ajoute SENDING DATE (après SUPPLIER) et RESULT (liste APPROVED / REJECTED),
// et aligne CONFIRMATION sur l'en-tête réel du Sheet « CONFIRMATION DATE ».
// Retourne true si le menu a été modifié (il est alors ré-enregistré).
function _ensureTestingCols(m) {
    if (!m || !_isTestingMenu(m)) return false;
    const cols = m.cols || (m.cols = []);
    const before = JSON.stringify(cols);
    const idx = re => cols.findIndex(c => re.test(String(c.label || "").trim()));
    const ci = idx(/^confirmation$/i);
    if (ci !== -1) cols[ci] = { ...cols[ci], key: "CONFIRMATION DATE", label: "CONFIRMATION DATE" };
    if (idx(/^sending\s*date$/i) === -1) {
        const si = idx(/^supplier$/i);
        cols.splice(si === -1 ? cols.length : si + 1, 0, { key: "SENDING DATE", label: "SENDING DATE", type: "date", required: false });
    }
    const ri = idx(/^result$/i);
    const resultCol = { key: "RESULT", label: "RESULT", type: "select", options: ["", "APPROVED", "REJECTED"], required: false };
    if (ri === -1) cols.push(resultCol); else cols[ri] = { ...cols[ri], ...resultCol, key: cols[ri].key };
    return JSON.stringify(cols) !== before;
}

// ─── TESTING : règle dédiée ─────────────────────────────────────
//  Pour un sample déjà envoyé (SENDING DATE remplie) :
//   1. TRF DATE vide                                    → envoyer le TRF
//   2. TRF remplie + CONFIRMATION DATE vide             → relancer le fournisseur pour la confirmation
//   3. Confirmation remplie + REPORT DUE DATE dépassée
//      + RESULT vide                                    → relancer le fournisseur pour le résultat
//   4. RESULT renseigné (APPROVED / REJECTED)            → aucune notification
//  Sample pas encore envoyé (SENDING DATE vide)          → aucune notification
//  Seulement pour le fournisseur INTERTEK (TUVSUD n'a ni TRF ni confirmation) → autres : aucune notification
const TESTING_ALERT_SUPPLIERS = ["INTERTEK"];
function _isTestingMenu(cfg) {
    const lbl = String(cfg.label || "").toLowerCase();
    return lbl.includes("testing") || (cfg.cols || []).some(c => /^trf\s*date$/i.test(String(c.label || "").trim()));
}
function _collectTestingAlerts(key, cfg, rows) {
    const col = re => { const c = (cfg.cols || []).find(c => re.test(String(c.label || "").trim())); return c ? c.key : null; };
    const K = {
        style:   col(/^style$/i),
        desc:    col(/^desc/i),
        supp:    col(/^supplier|^fournisseur/i),
        sending: col(/^sending\s*date$|^send(ing)?$|^date\s*envoi/i),
        trf:     col(/^trf(\s*date)?$/i),
        conf:    col(/^confirmation(\s*date)?$/i),
        due:     col(/^report\s*due\s*date$|^due\s*date$/i),
        result:  col(/^result(at)?$|^résultat$/i)
    };
    const has = (r, k) => !!(k && r[k] !== undefined && r[k] !== null && String(r[k]).trim());
    const items = [];
    rows.forEach(r => {
        const sup = K.supp ? String(r[K.supp] || "").trim().toUpperCase() : "";
        if (!TESTING_ALERT_SUPPLIERS.some(x => sup.includes(x))) return;   // règle réservée à INTERTEK
        if (!has(r, K.sending)) return;                 // sample pas encore envoyé
        if (has(r, K.result)) return;                   // résultat connu → rien
        const style = (K.style && r[K.style]) || "—";
        const desc = K.desc && r[K.desc] ? String(r[K.desc]) : "";
        const supp = K.supp && r[K.supp] ? String(r[K.supp]) : "";
        const title0 = [style, desc].filter(Boolean).join(" · ");
        const suppTxt = supp ? ` (${supp})` : "";
        const base = { style, client: supp, sheet: key, rowIndex: r._rowIndex };

        if (!has(r, K.trf)) {
            items.push({ ...base,
                dotCls: "dot-send", tagCls: "tag-send",
                tagLabel: `${ICONS.mail} TRF à envoyer`,
                title: `${title0} — sample envoyé, TRF pas encore envoyé`,
                action: `Envoyer le TRF au laboratoire${suppTxt}`,
                meta: `Sample envoyé le ${_fmtDate(r[K.sending])}${supp ? " · " + supp : ""}`,
                urgency: "mid" });
            return;
        }
        if (!has(r, K.conf)) {
            items.push({ ...base,
                dotCls: "dot-nopo", tagCls: "tag-nopo",
                tagLabel: `${ICONS.clipboard} Confirmation manquante`,
                title: `${title0} — TRF envoyé, pas de confirmation`,
                action: `Relancer le fournisseur pour la confirmation${suppTxt}`,
                meta: `TRF du ${_fmtDate(r[K.trf])}${supp ? " · " + supp : ""}`,
                urgency: "mid" });
            return;
        }
        if (has(r, K.due) && _daysDiff(r[K.due]) < 0) {
            const days = Math.abs(_daysDiff(r[K.due]));
            items.push({ ...base,
                dotCls: "dot-late", tagCls: "tag-late",
                tagLabel: `${ICONS.beaker} Résultat en retard ${days}j`,
                title: `${title0} — Report Due Date dépassée de ${days}j, résultat non reçu`,
                action: `Relancer le fournisseur pour le résultat${suppTxt}`,
                meta: `Report Due Date : ${_fmtDate(r[K.due])} · Confirmé le ${_fmtDate(r[K.conf])}`,
                urgency: days >= 7 ? "high" : "mid" });
        }
    });
    return items;
}

// ─── Style description (nom du style client, ex. KAMBOURG-BG) ─────────────
//  Dans Sample / Ordering / Pre Shipment… la colonne Style contient le code CTL
//  (ex. ORB14172). Dans Details : CTLStyleRef = code CTL, Cust Style Ref = nom.
//  Renvoie "" si rien trouvé ou si le nom est identique au code.
let _styleDescCache = { src: null, map: {} };
function _styleDescOf(code) {
    const norm = v => String(v || "").replace(/[\s\-_]/g, "").toLowerCase();
    const det = (window.state && state.data && state.data.details) || [];
    if (_styleDescCache.src !== det) {
        const map = {};
        det.forEach(d => {
            const name = String(d["Cust Style Ref"] || d.CustStyleRef || "").trim();
            if (!name) return;
            [d.CTLStyleRef, d["CTL Style Ref"], d.Style].forEach(k => { const n = norm(k); if (n && !map[n]) map[n] = name; });
        });
        // les lignes Sample ont aussi une colonne Description = nom du style
        ((state.data && state.data.sample) || []).forEach(r => {
            const n = norm(r.Style), name = String(r.Description || "").trim();
            if (n && name && !map[n]) map[n] = name;
        });
        _styleDescCache = { src: det, map };
    }
    const c = norm(code);
    const name = _styleDescCache.map[c] || "";
    return norm(name) === c ? "" : name;
}

function collectAllAlerts() {
    const all = {};

    // ─── ORDERING ────────────────────────────────────────────
    const ordRows = state.data.ordering || [];
    const ordItems = [];

    ordRows.filter(r => r.Status !== "Cancelled").forEach(r => {
        if (_isRowCompleted(r)) return;
        const hasReadyDate = !!(r["Ready Date"] && String(r["Ready Date"]).trim());
        const rdDiff = hasReadyDate ? _daysDiff(r["Ready Date"]) : null;
        // PO présent = numéro rempli (colonne « PO » ou « PO # ») OU fichier PO joint
        const poNum = String(r.PO || r["PO #"] || "").trim();
        const poUrl = String(r["PO URL"] || "").trim();
        const poLabel = poNum ? `PO ${poNum}` : poUrl ? "PO joint" : "PO manquant";
        const desc = String(r.Description || "").trim() || _styleDescOf(r.Style);
        // Ligne 1 : CTL Style · description · couleur
        const styleMeta = `${r.Style || "—"}${desc && desc !== r.Style ? " · " + desc : ""}${r.Color ? " · " + r.Color : ""}`;
        const supplierMeta = r.Supplier ? ` · ${r.Supplier}` : "";
        const poMeta = ` · ${poNum || poUrl ? poLabel : "⚠ PO manquant"}`;
        const ordExtra = { layout: "ord", desc, poNum, poUrl, supplier: r.Supplier || "", readyDate: hasReadyDate ? r["Ready Date"] : "" };
        const relance = r.Supplier ? `Relancer ${r.Supplier}` : "Relancer le supplier";

        if (!hasReadyDate) {
            ordItems.push({
                dotCls: "dot-nopo", tagCls: "tag-nopo",
                tagLabel: `${ICONS.clipboard} Ready Date manquante`,
                title: `${styleMeta}${r.Trims ? " · " + r.Trims : ""} — Ready Date non renseignée`,
                action: `${relance} pour obtenir la Ready Date`,
                style: r.Style || "—", client: r.Client || "",
                trims: r.Trims || "", color: r.Color || "",
                meta: `${poLabel} · Statut : ${r.Status || "—"}${supplierMeta}`,
                urgency: "mid", sheet: "ordering", rowIndex: r._rowIndex, ...ordExtra
            });
            return;
        }

        if (rdDiff < 0) {
            const days = Math.abs(rdDiff);
            const urgency = days >= 14 ? "high" : "mid";
            ordItems.push({
                dotCls: "dot-late", tagCls: "tag-late",
                tagLabel: `${ICONS.alert} Ready Date dépassée de ${days} j`,
                title: `${styleMeta}${r.Trims ? " · " + r.Trims : ""} — Ready Date dépassée de ${days}j, non expédié`,
                action: `${relance} : confirmer si prêt ou délai prévu`,
                style: r.Style || "—", client: r.Client || "",
                trims: r.Trims || "", color: r.Color || "",
                meta: `Ready Date : ${_fmtDate(r["Ready Date"])}${poMeta}${supplierMeta} · Livraison : ${r["Delivery Status"] || "—"}`,
                urgency, sheet: "ordering", rowIndex: r._rowIndex, ...ordExtra
            });
            return;
        }

        if (rdDiff >= 0) {
            const urgency = rdDiff <= 7 ? "mid" : "low";
            const icon = rdDiff === 0 ? ICONS.alert : rdDiff <= 7 ? ICONS.clock : ICONS.clock;
            const daysTxt = rdDiff === 0 ? "aujourd'hui" : `dans ${rdDiff}j`;
            ordItems.push({
                dotCls: rdDiff === 0 ? "dot-today" : "dot-risk",
                tagCls: rdDiff === 0 ? "tag-today" : "tag-risk",
                tagLabel: `${icon} Prêt ${daysTxt}`,
                title: `${styleMeta}${r.Trims ? " · " + r.Trims : ""} — prêt ${daysTxt}`,
                action: rdDiff === 0
                    ? `Prévoir l'expédition aujourd'hui${supplierMeta}`
                    : rdDiff <= 7
                        ? `Confirmer l'expédition imminente avec ${r.Supplier || "le supplier"}`
                        : `Surveiller l'avancement — Ready Date le ${_fmtDate(r["Ready Date"])}`,
                style: r.Style || "—", client: r.Client || "",
                trims: r.Trims || "", color: r.Color || "",
                meta: `Ready Date : ${_fmtDate(r["Ready Date"])}${poMeta}${supplierMeta}`,
                urgency, sheet: "ordering", rowIndex: r._rowIndex, ...ordExtra
            });
        }
    });

    if (ordItems.length) all["ordering"] = { label: "Ordering", items: ordItems };

    // ─── SAMPLE (PSS) ─────────────────────────────────────────
    const samRows = state.data.sample || [];
    const samItems = [];

    // « Style description » (ex. KOCEAN-BG) : colonne Description de la ligne Sample,
    // sinon retrouvée dans Details par le code CTL (voir _styleDescOf).
    const _sampleDesc = r => r.Description || r["Style Description"] || _styleDescOf(r.Style || r.CTLStyleRef);

    samRows.forEach(r => {
        if (_isRowCompleted(r)) return;

        const hasReceived = !!(r["Received Date"] && String(r["Received Date"]).trim());
        const hasSending = !!(r["Sending Date"] && String(r["Sending Date"]).trim());
        const hasAwb = !!(r["AWB"] && String(r["AWB"]).trim());
        const hasReadyDate = !!(r["Ready Date"] && String(r["Ready Date"]).trim());

        // Champs communs à tous les états sample
        const _samColor = r["Color"] || r["Colour"] || r["Coloris"] || r["Couleur"] || "";
        const _samType = r["Type"] || "";
        const _samFab = r["Fabric"] || "";
        const _samSize = r["Size"] || "";
        const _samDept = r["Dept"] || "";
        const _colorLabel = _samColor ? ` · Coloris : ${_samColor}` : "";
        const _fabricLabel = _samFab ? ` · Fabric : ${_samFab}` : "";
        const _sizeLabel = _samSize ? ` · Size : ${_samSize}` : "";
        const _deptLabel = _samDept ? ` · Dept : ${_samDept}` : "";
        const _typeLabel = _samType ? ` · ${_samType}` : "";
        const _samDesc = _sampleDesc(r);

        if (hasSending) {
            const days = Math.abs(_daysDiff(r["Sending Date"]));
            const urgency = days >= 14 ? "high" : days >= 7 ? "mid" : "low";
            const awbPart = hasAwb ? ` · AWB : ${r["AWB"]}` : "";
            samItems.push({
                dotCls: "dot-approve", tagCls: "tag-approve",
                tagLabel: `${ICONS.clock} Envoyé au client — approval en attente ${days}j`,
                title: `Sample envoyée — approval en attente depuis ${days}j${_colorLabel}${_typeLabel}`,
                action: urgency === "high"
                    ? `Envoyé il y a ${days}j — relancer le client de toute urgence${_colorLabel}`
                    : urgency === "mid"
                        ? `Envoyé il y a ${days}j — envoyer un rappel au client${_colorLabel}`
                        : `Envoyé il y a ${days}j — attendre ou envoyer un suivi${_colorLabel}`,
                style: r.Style || "—", client: r.Client || "",
                sampleType: _samType, color: _samColor, desc: _samDesc,
                meta: `Envoyé le : ${_fmtDate(r["Sending Date"])}${awbPart}${_typeLabel}${_colorLabel}${_fabricLabel}${_sizeLabel}${_deptLabel}`,
                urgency, sheet: "sample", rowIndex: r._rowIndex
            });
            return;
        }

        if (hasReceived) {
            const days = Math.abs(_daysDiff(r["Received Date"]));
            const daysLabel = days === 0 ? "reçue aujourd'hui" : days === 1 ? "reçue hier" : `reçue il y a ${days}j`;
            samItems.push({
                dotCls: "dot-send", tagCls: "tag-send",
                tagLabel: `${ICONS.package} À envoyer (${daysLabel})`,
                title: `Sample reçue — à envoyer au client${_colorLabel}${_typeLabel}`,
                action: `Sample ${daysLabel} — organiser l'envoi et renseigner la Sending Date${_colorLabel}`,
                style: r.Style || "—", client: r.Client || "",
                sampleType: _samType, color: _samColor, desc: _samDesc,
                meta: `Reçue le : ${_fmtDate(r["Received Date"])}${_typeLabel}${_colorLabel}${_fabricLabel}${_sizeLabel}${_deptLabel}`,
                urgency: days >= 3 ? "mid" : "low", sheet: "sample", rowIndex: r._rowIndex
            });
            return;
        }

        if (!hasReadyDate) return;
        const diff = _daysDiff(r["Ready Date"]);
        if (diff < 0) {
            const days = Math.abs(diff);
            samItems.push({
                dotCls: "dot-late", tagCls: "tag-late",
                tagLabel: `${ICONS.alert} Sample non reçue — ${days}j de retard`,
                title: `Sample non reçue — Ready Date dépassée de ${days} jour${days > 1 ? "s" : ""}${_colorLabel}${_typeLabel}`,
                action: `Relancer la factory pour confirmer l'avancement de la sample${_colorLabel}`,
                style: r.Style || "—", client: r.Client || "",
                sampleType: _samType, color: _samColor, desc: _samDesc,
                meta: `Ready Date : ${_fmtDate(r["Ready Date"])}${_typeLabel}${_colorLabel}${_fabricLabel}${_sizeLabel}${_deptLabel}`,
                urgency: "high", sheet: "sample", rowIndex: r._rowIndex
            });
        } else if (diff === 0) {
            samItems.push({
                dotCls: "dot-today", tagCls: "tag-today",
                tagLabel: `${ICONS.clock} Sample attendue aujourd'hui`,
                title: `Sample attendue aujourd'hui — prévoir la réception${_colorLabel}${_typeLabel}`,
                action: `Confirmer la réception dès réception de la sample${_colorLabel}`,
                style: r.Style || "—", client: r.Client || "",
                sampleType: _samType, color: _samColor, desc: _samDesc,
                meta: `Ready Date : ${_fmtDate(r["Ready Date"])}${_typeLabel}${_colorLabel}${_fabricLabel}${_sizeLabel}${_deptLabel}`,
                urgency: "low", sheet: "sample", rowIndex: r._rowIndex
            });
        }
    });

    if (samItems.length) all["sample"] = { label: "Sample", items: samItems };

    // ─── CARE LABEL ARTWORK ───────────────────────────────────
    // Parcourt tous les menus custom identifiés comme Care Label
    // et génère 3 alertes séquentielles mutuellement exclusives :
    //   A : PO Date renseignée + Artwork Received vide → relancer supplier
    //   B : Artwork Received renseignée + Artwork Submission vide → soumettre au client
    //   C : Artwork Submission renseignée + Artwork Approval vide → relancer pour approval
    Object.keys(SHEET_CONFIG).filter(k => SHEET_CONFIG[k].custom).forEach(key => {
        const cfg = SHEET_CONFIG[key];
        const det = detectCustomCols(cfg.cols, cfg.label);
        if (!det.isCareLabel) return;

        const rows = state.data[key] || [];
        const clItems = [];

        const getStyle = r => det.style ? (r[det.style] || "—") : "—";
        const getClient = r => det.client ? (r[det.client] || "") : "";

        rows.forEach(r => {
            if (_isRowCompleted(r)) return;
            const hasPoDate = det.poDate && !!(r[det.poDate] && String(r[det.poDate]).trim());
            const hasArtworkReceived = det.artworkReceived && !!(r[det.artworkReceived] && String(r[det.artworkReceived]).trim());
            const hasArtworkSub = det.artworkSubmission && !!(r[det.artworkSubmission] && String(r[det.artworkSubmission]).trim());
            const hasArtworkApproval = det.artworkApproval && !!(r[det.artworkApproval] && String(r[det.artworkApproval]).trim());

            // Approval complété géré par _isRowCompleted, mais on garde une sécurité locale si besoin.
            if (hasArtworkApproval) return;

            const styleMeta = getStyle(r);
            const clientMeta = getClient(r);

            // ── État C : Artwork Submission renseignée + Approval vide ──
            if (hasArtworkSub && !hasArtworkApproval) {
                const days = Math.abs(_daysDiff(r[det.artworkSubmission]));
                const urgency = days >= 14 ? "high" : days >= 7 ? "mid" : "low";
                const urgBadge = urgency === "high" ? " 🚨" : urgency === "mid" ? " ⚡" : "";
                clItems.push({
                    dotCls: "dot-approve", tagCls: "tag-approve",
                    tagLabel: `${ICONS.clock} Artwork soumis — approval en attente ${days}j${urgBadge}`,
                    title: `${styleMeta} — Artwork soumis · approval en attente depuis ${days}j`,
                    action: urgency === "high"
                        ? `Soumis il y a ${days}j — relancer le client de toute urgence pour l’approval artwork`
                        : urgency === "mid"
                            ? `Soumis il y a ${days}j — envoyer un rappel au client pour l’approval artwork`
                            : `Soumis il y a ${days}j — suivre l’approval artwork`,
                    style: styleMeta, client: clientMeta,
                    meta: `Artwork Submission : ${_fmtDate(r[det.artworkSubmission])}${hasArtworkReceived ? " · Reçu le : " + _fmtDate(r[det.artworkReceived]) : ""}`,
                    urgency, sheet: key, rowIndex: r._rowIndex
                });
                return;
            }

            // ── État B : Artwork Received renseignée + Submission vide ──
            if (hasArtworkReceived && !hasArtworkSub) {
                const days = Math.abs(_daysDiff(r[det.artworkReceived]));
                const urgency = days >= 7 ? "mid" : "low";
                const urgBadge = urgency === "mid" ? " ⚡" : "";
                clItems.push({
                    dotCls: "dot-send", tagCls: "tag-send",
                    tagLabel: `${ICONS.mail} Artwork reçu — à soumettre au client (${days}j)${urgBadge}`,
                    title: `${styleMeta} — Artwork reçu il y a ${days}j · soumission client en attente`,
                    action: `Artwork reçu il y a ${days}j — soumettre au client pour approval et renseigner Artwork Submission`,
                    style: styleMeta, client: clientMeta,
                    meta: `Artwork Reçu le : ${_fmtDate(r[det.artworkReceived])}${hasPoDate ? " · PO Date : " + _fmtDate(r[det.poDate]) : ""}`,
                    urgency, sheet: key, rowIndex: r._rowIndex
                });
                return;
            }

            // ── État A : PO Date renseignée + Artwork Received vide ──
            if (hasPoDate && !hasArtworkReceived) {
                const days = Math.abs(_daysDiff(r[det.poDate]));
                const urgency = days >= 14 ? "high" : days >= 7 ? "mid" : "low";
                const urgBadge = urgency === "high" ? " 🚨" : urgency === "mid" ? " ⚡" : "";
                clItems.push({
                    dotCls: days >= 14 ? "dot-late" : "dot-risk",
                    tagCls: days >= 14 ? "tag-late" : "tag-risk",
                    tagLabel: `${ICONS.alert} Artwork non reçu — ${days}j depuis PO${urgBadge}`,
                    title: `${styleMeta} — PO passée · artwork non reçu du supplier depuis ${days}j`,
                    action: `PO datée du ${_fmtDate(r[det.poDate])} — relancer le supplier pour obtenir l’artwork`,
                    style: styleMeta, client: clientMeta,
                    meta: `PO Date : ${_fmtDate(r[det.poDate])} · ${days}j sans artwork reçu`,
                    urgency, sheet: key, rowIndex: r._rowIndex
                });
            }
        });

        if (clItems.length) {
            const existingKey = all[key];
            if (existingKey) {
                existingKey.items.push(...clItems);
            } else {
                all[key] = { label: cfg.label, items: clItems };
            }
        }
    });


    // ─── CUSTOM MENUS ─────────────────────────────────────────
    const _trimsDevoKeepAlerted = new Set();

    Object.keys(SHEET_CONFIG).filter(k => SHEET_CONFIG[k].custom).forEach(key => {
        const cfg = SHEET_CONFIG[key];
        const rows = state.data[key] || [];
        const det = detectCustomCols(cfg.cols, cfg.label);
        const items = [];

        const getStyle = r => det.style ? (r[det.style] || "—") : "—";
        const getClient = r => det.client ? (r[det.client] || "") : "";
        const getFsr = r => det.fsrNumber && r[det.fsrNumber] && !det.isFabricAnalysis ? ` \u00B7 FSR ${r[det.fsrNumber]}` : "";

        const menuLabelLower = cfg.label.toLowerCase();
        // Care Label → traité par son bloc dédié, skip ici
        if (det.isCareLabel) return;
        // TESTING → règle dédiée (voir _collectTestingAlerts)
        if (_isTestingMenu(cfg)) {
            const tItems = _collectTestingAlerts(key, cfg, rows);
            if (tItems.length) all[key] = { label: cfg.label, items: tItems };
            return;
        }
        const isBulk = menuLabelLower.includes("bulk") || menuLabelLower.includes("shade");
        const isTrimsDevo = det.isTrimsDevo;
        const isFabricDevo = det.isFabricDevo;

        const fabricGroups = {};

        rows.forEach(r => {
            if (_isRowCompleted(r)) return;

            const hasReceived = det.receivedDate && !!(r[det.receivedDate] && String(r[det.receivedDate]).trim());
            const hasSending = det.sendingDate && !!(r[det.sendingDate] && String(r[det.sendingDate]).trim());
            const hasReadyDate = det.readyDate && !!(r[det.readyDate] && String(r[det.readyDate]).trim());
            const approved = det.approval && isApproved(r[det.approval]);
            const isRejected = det.approval && String(r[det.approval] ?? "").trim().toLowerCase() === "rejected";
            const hasNlSub = det.nlSubmission && !!(r[det.nlSubmission] && String(r[det.nlSubmission]).trim());
            const hasKeepSample = det.keepSample && !!(r[det.keepSample] && String(r[det.keepSample]).trim());
            const hasFsr = det.fsrDate && !!(r[det.fsrDate] && String(r[det.fsrDate]).trim());

            if (isBulk) {
                const fabricVal = det.fabric && r[det.fabric] ? String(r[det.fabric]).trim() : "Default Fabric";
                if (!fabricGroups[fabricVal]) fabricGroups[fabricVal] = { rows: [] };
                fabricGroups[fabricVal].rows.push(r);
                return;
            }

            if (isTrimsDevo) {
                const colorVal = det.color && r[det.color] ? String(r[det.color]).trim() : "";
                const trimsVal = cfg.cols.find(c => c.label.toLowerCase() === "trims");
                const trimsStr = trimsVal && r[trimsVal.key] ? String(r[trimsVal.key]).trim() : "";
                const trimColor = [trimsStr, colorVal].filter(Boolean).join(" · ");
                const descVal = det.description && r[det.description] ? String(r[det.description]).trim() : "";
                const displayName = [descVal, colorVal, trimsStr].filter(Boolean).join(" · ") || getStyle(r);

                if (hasNlSub && !isRejected) {
                    const nlDays = Math.abs(_daysDiff(r[det.nlSubmission]));
                    const urgency = nlDays >= 14 ? "high" : nlDays >= 7 ? "mid" : "low";
                    const urgBadge = urgency === "high" ? " 🚨" : urgency === "mid" ? " ⚡" : "";
                    const awbVal = det.awb && r[det.awb] ? String(r[det.awb]).trim() : "";
                    const awbPart = awbVal ? ` (AWB ${awbVal})` : "";

                    items.push({
                        dotCls: "dot-approve", tagCls: "tag-approve",
                        tagLabel: `${ICONS.clock} ${trimColor} — approval en attente ${nlDays}j${awbVal ? " · AWB " + awbVal : ""}${urgBadge}`,
                        title: `${displayName} — envoyé à NL${awbPart}, approval en attente depuis ${nlDays}j`,
                        action: urgency === "high"
                            ? `Envoyé il y a ${nlDays}j — relancer de toute urgence`
                            : urgency === "mid"
                                ? `Envoyé il y a ${nlDays}j — envoyer un rappel`
                                : `Envoyé il y a ${nlDays}j — suivre l'approval`,
                        style: getStyle(r), client: getClient(r),
                        meta: `NL Submission : ${_fmtDate(r[det.nlSubmission])}${awbVal ? " · AWB : " + awbVal : ""}${hasReadyDate ? " · Ready Date : " + _fmtDate(r[det.readyDate]) : ""}`,
                        urgency, sheet: key, rowIndex: r._rowIndex
                    });
                    return;
                }

                // ── Alerte 2 : Ligne rejetée → Keep Sample non reçu ──────────
                if (isRejected && !hasKeepSample) {
                    const groupKey = `${descVal}__${colorVal}__${trimsStr}`;
                    if (!_trimsDevoKeepAlerted.has(groupKey)) {
                        _trimsDevoKeepAlerted.add(groupKey);
                        const rejDate = det.readyDate && r[det.readyDate] ? ` — Ready Date : ${_fmtDate(r[det.readyDate])}` : "";
                        items.push({
                            dotCls: "dot-late", tagCls: "tag-late",
                            tagLabel: `🔴 ${trimColor} — Keep Sample non reçu`,
                            title: `${displayName} — sample rejeté, keep sample non réceptionné`,
                            action: `Confirmer la réception du keep sample de ce trims rejeté`,
                            style: getStyle(r), client: getClient(r),
                            meta: `Statut : Rejected${rejDate}${det.nlSubmission && r[det.nlSubmission] ? " · NL Sub : " + _fmtDate(r[det.nlSubmission]) : ""}`,
                            urgency: "high", sheet: key, rowIndex: r._rowIndex
                        });
                    }
                    return;
                }

                // ── Alerte 3 : Pas de Ready Date → demander au supplier ──────
                if (!hasNlSub && !isRejected && !hasReadyDate) {
                    items.push({
                        dotCls: "dot-nopo", tagCls: "tag-nopo",
                        tagLabel: `📋 ${trimColor} — Ready Date manquante`,
                        title: `${trimsStr || "Trims"}${colorVal ? " · " + colorVal : ""} — Ready Date non renseignée`,
                        action: `Demander la Ready Date au supplier pour ${trimsStr || "ce trims"}${colorVal ? " (" + colorVal + ")" : ""}`,
                        style: getStyle(r), client: getClient(r),
                        meta: `${trimsStr ? trimsStr : ""}${colorVal ? " · Color : " + colorVal : ""}${descVal ? " · " + descVal : ""}`.trim(),
                        urgency: "mid", sheet: key, rowIndex: r._rowIndex
                    });
                    return;
                }
            }
            // ── FIN logique Trims Devo ────────────────────────────────

            // ── FABRIC DEVO — 4 étapes séquentielles ─────────────
            if (det.isFabricDevo) {
                const styleVal = getStyle(r);
                const colorVal = det.color && r[det.color] ? String(r[det.color]).trim() : "";
                const fsrDateVal = det.fsrDate && r[det.fsrDate] ? String(r[det.fsrDate]).trim() : "";
                const fsrStr = det.fsrNumber && r[det.fsrNumber] ? String(r[det.fsrNumber]).trim() : "";
                const prefix = [styleVal !== "—" ? styleVal : "", colorVal].filter(Boolean).join(" · ");
                const fsrTag = fsrStr ? ` · FSR ${fsrStr}` : "";

                if (approved || isRejected) return;

                // Étape 4 : Sending Date rempli → en attente approval
                if (hasSending) {
                    const days = Math.abs(_daysDiff(r[det.sendingDate]));
                    const urgency = days >= 14 ? "high" : days >= 7 ? "mid" : "low";
                    const urgBadge = urgency === "high" ? " 🚨" : urgency === "mid" ? " ⚡" : "";
                    items.push({
                        dotCls: "dot-approve", tagCls: "tag-approve",
                        tagLabel: `⏳ Approval en attente — ${days}j${urgBadge}${fsrTag}`,
                        title: `${prefix} — Envoyé · approval en attente depuis ${days}j${fsrTag}`,
                        action: urgency === "high" ? "Relancer de toute urgence" : urgency === "mid" ? "Envoyer un rappel" : "Suivre l'approval",
                        style: styleVal, client: getClient(r),
                        meta: `Envoyé le : ${_fmtDate(r[det.sendingDate])}${fsrStr ? " · FSR : " + fsrStr : ""}${fsrDateVal ? " · FSR Date : " + _fmtDate(fsrDateVal) : ""}`,
                        urgency, sheet: key, rowIndex: r._rowIndex
                    });
                    return;
                }

                // Étape 3 : Received Date rempli + pas de Sending Date → à envoyer
                if (hasReceived && !hasSending) {
                    const days = Math.abs(_daysDiff(r[det.receivedDate]));
                    const urgency = days >= 5 ? "mid" : "low";
                    items.push({
                        dotCls: "dot-send", tagCls: "tag-send",
                        tagLabel: `📦 À envoyer au client${fsrTag}`,
                        title: `${prefix} — Reçu · à envoyer au client${fsrTag}`,
                        action: `Reçu il y a ${days}j — organiser l'envoi et renseigner la Sending Date`,
                        style: styleVal, client: getClient(r),
                        meta: `Reçu le : ${_fmtDate(r[det.receivedDate])}${fsrStr ? " · FSR : " + fsrStr : ""}${fsrDateVal ? " · FSR Date : " + _fmtDate(fsrDateVal) : ""}`,
                        urgency, sheet: key, rowIndex: r._rowIndex
                    });
                    return;
                }

                // Étape 2 : Ready Date rempli + pas de Received Date → attendre réception
                if (hasReadyDate && !hasReceived) {
                    const diff = _daysDiff(r[det.readyDate]);
                    const absDiff = Math.abs(diff);
                    if (diff < 0) {
                        items.push({
                            dotCls: "dot-late", tagCls: "tag-late",
                            tagLabel: `🔴 Réception en retard — ${absDiff}j${fsrTag}`,
                            title: `${prefix} — Ready Date dépassée de ${absDiff}j · non reçu${fsrTag}`,
                            action: `Relancer la factory — réception attendue il y a ${absDiff}j`,
                            style: styleVal, client: getClient(r),
                            meta: `Ready Date : ${_fmtDate(r[det.readyDate])}${fsrStr ? " · FSR : " + fsrStr : ""}${fsrDateVal ? " · FSR Date : " + _fmtDate(fsrDateVal) : ""}`,
                            urgency: "high", sheet: key, rowIndex: r._rowIndex
                        });
                    } else if (diff === 0) {
                        items.push({
                            dotCls: "dot-today", tagCls: "tag-today",
                            tagLabel: `🟡 Réception attendue aujourd'hui${fsrTag}`,
                            title: `${prefix} — Ready Date aujourd'hui · prévoir la réception${fsrTag}`,
                            action: `Confirmer la réception dès arrivée`,
                            style: styleVal, client: getClient(r),
                            meta: `Ready Date : ${_fmtDate(r[det.readyDate])}${fsrStr ? " · FSR : " + fsrStr : ""}${fsrDateVal ? " · FSR Date : " + _fmtDate(fsrDateVal) : ""}`,
                            urgency: "low", sheet: key, rowIndex: r._rowIndex
                        });
                    } else {
                        items.push({
                            dotCls: "dot-risk", tagCls: "tag-risk",
                            tagLabel: `🕐 Réception dans ${diff}j${fsrTag}`,
                            title: `${prefix} — En attente de réception · prêt dans ${diff}j${fsrTag}`,
                            action: `Prévoir la réception le ${_fmtDate(r[det.readyDate])}`,
                            style: styleVal, client: getClient(r),
                            meta: `Ready Date : ${_fmtDate(r[det.readyDate])}${fsrStr ? " · FSR : " + fsrStr : ""}${fsrDateVal ? " · FSR Date : " + _fmtDate(fsrDateVal) : ""}`,
                            urgency: "low", sheet: key, rowIndex: r._rowIndex
                        });
                    }
                    return;
                }

                // Étape 1 : FSR Date rempli + pas de Ready Date → demander la Ready Date
                if (hasFsr && !hasReadyDate) {
                    const fsrDays = Math.abs(_daysDiff(r[det.fsrDate]));
                    const urgency = fsrDays >= 14 ? "high" : fsrDays >= 7 ? "mid" : "low";
                    const urgBadge = urgency === "high" ? " 🚨" : urgency === "mid" ? " ⚡" : "";
                    items.push({
                        dotCls: "dot-nopo", tagCls: "tag-nopo",
                        tagLabel: `📧 Demander la Ready Date${urgBadge}${fsrTag}`,
                        title: `${prefix} — FSR lancé · Ready Date non renseignée${fsrTag}`,
                        action: `Contacter le supplier pour obtenir la Ready Date (FSR lancé il y a ${fsrDays}j)`,
                        style: styleVal, client: getClient(r),
                        meta: `FSR Date : ${_fmtDate(r[det.fsrDate])}${fsrStr ? " · FSR : " + fsrStr : ""}`,
                        urgency, sheet: key, rowIndex: r._rowIndex
                    });
                    return;
                }
                return;
            }

            // ── FABRIC ANALYSIS ──────────────────────────────────
            if (det.isFabricAnalysis) {
                const efaVal = det.efaRef && r[det.efaRef] ? String(r[det.efaRef]).trim() : (getStyle(r) !== "—" ? getStyle(r) : "Test");
                const colorVal = det.color && r[det.color] ? String(r[det.color]).trim() : null;
                const fsrVal = det.fsrNumber && r[det.fsrNumber] ? String(r[det.fsrNumber]).trim() : null;
                const resultVal = det.resultField && r[det.resultField] ? String(r[det.resultField]).trim() : "";
                const resultDtVal = det.resultDate && r[det.resultDate] ? String(r[det.resultDate]).trim() : "";
                const readyDtVal = det.readyDate && r[det.readyDate] ? String(r[det.readyDate]).trim() : "";

                if (resultVal) return;

                if (readyDtVal) {
                    const today = new Date(); today.setHours(0, 0, 0, 0);
                    const rdDate = new Date(readyDtVal); rdDate.setHours(0, 0, 0, 0);
                    if (resultDtVal) {
                        const resDt = new Date(resultDtVal); resDt.setHours(0, 0, 0, 0);
                        if (resDt.getTime() === rdDate.getTime()) {
                            items.push({
                                dotCls: "dot-today", tagCls: "tag-today",
                                tagLabel: `🟡 Résultat reçu — à saisir dans RESULT`,
                                title: `${efaVal}${colorVal ? " · " + colorVal : ""} — Résultat reçu, merci de le saisir`,
                                action: `Saisir le résultat (Pass / Fail) dans le champ RESULT`,
                                style: getStyle(r), client: getClient(r),
                                meta: `Result Date : ${_fmtDate(resultDtVal)} · Ready Date : ${_fmtDate(readyDtVal)}`,
                                urgency: "mid", sheet: key, rowIndex: r._rowIndex
                            });
                            return;
                        }
                    }
                    if (!resultDtVal && rdDate.getTime() === today.getTime()) {
                        items.push({
                            dotCls: "dot-today", tagCls: "tag-today",
                            tagLabel: `🟡 Résultat attendu aujourd'hui`,
                            title: `${efaVal}${colorVal ? " · " + colorVal : ""} — Résultat du labo attendu aujourd'hui`,
                            action: `Contacter le laboratoire`,
                            style: getStyle(r), client: getClient(r),
                            meta: `Ready Date : ${_fmtDate(readyDtVal)}${fsrVal ? " · FSR : " + fsrVal : ""}`,
                            urgency: "mid", sheet: key, rowIndex: r._rowIndex
                        });
                        return;
                    }
                    if (!resultDtVal && rdDate < today) {
                        const days = Math.round((today - rdDate) / 86400000);
                        items.push({
                            dotCls: "dot-late", tagCls: "tag-late",
                            tagLabel: `🔴 Résultat en retard — ${days}j`,
                            title: `${efaVal}${colorVal ? " · " + colorVal : ""} — Analyse en retard de ${days}j`,
                            action: `Contacter le laboratoire — Ready Date dépassée de ${days}j`,
                            style: getStyle(r), client: getClient(r),
                            meta: `Ready Date : ${_fmtDate(readyDtVal)}${fsrVal ? " · FSR : " + fsrVal : ""}`,
                            urgency: days >= 5 ? "high" : "mid", sheet: key, rowIndex: r._rowIndex
                        });
                        return;
                    }
                    return;
                }
                if (!readyDtVal && !hasReceived && !hasSending) {
                    const launchDateVal = det.launchDate && r[det.launchDate] && String(r[det.launchDate]).trim() ? r[det.launchDate] : null;
                    const dateRef = launchDateVal || (hasFsr ? r[det.fsrDate] : null);
                    if (dateRef) {
                        const launchDays = Math.abs(_daysDiff(dateRef));
                        const urgency = launchDays >= 14 ? "high" : launchDays >= 7 ? "mid" : "low";
                        const urgencyBadge = urgency === "high" ? " 🚨" : urgency === "mid" ? " ⚡" : "";
                        items.push({
                            dotCls: "dot-nopo", tagCls: "tag-nopo",
                            tagLabel: `🧪 ${efaVal}${colorVal ? " — " + colorVal : ""} — résultat attendu (${launchDays}j)${urgencyBadge}`,
                            title: `${efaVal}${colorVal ? " " + colorVal : ""} — en attente du résultat — lancé il y a ${launchDays}j`,
                            action: `Renseigner la Ready Date dès réception du labo`,
                            style: getStyle(r), client: getClient(r),
                            meta: `EFA : ${efaVal}${colorVal ? " · " + colorVal : ""} · Lancé le : ${_fmtDate(dateRef)}`,
                            urgency, sheet: key, rowIndex: r._rowIndex
                        });
                        return;
                    }
                }
            }
            // ── FIN logique Fabric Analysis ──────────────────────


            if (hasReceived || hasSending) {
                // ── États C / D : received ou sending renseigné ──────
                if (hasReceived && !hasSending) {
                    const days = Math.abs(_daysDiff(r[det.receivedDate]));
                    const daysLabel = days === 0 ? "reçu aujourd'hui" : days === 1 ? "reçu hier" : `reçu il y a ${days}j`;
                    const fsrStr = det.fsrNumber && r[det.fsrNumber] ? String(r[det.fsrNumber]).trim() : "";
                    const styleVal = getStyle(r);
                    const colorVal = det.color && r[det.color] ? String(r[det.color]).trim() : "";
                    const fabricPrefix = det.isFabricDevo ? `FSR ${fsrStr || "—"} ${styleVal} ${colorVal} — ` : "";
                    const colorSuffix = !det.isFabricDevo && colorVal ? ` · ${colorVal}` : "";
                    // Détails enrichis (Pre Shipment, Marketing, etc.)
                    const deptVal = r["Dept"] || r["dept"] || r["Department"] || "";
                    const sizeVal = r["Size"] || r["size"] || "";
                    const remarksVal = r["Remarks"] || r["Comments"] || r["Notes"] || "";
                    const deptLabel = deptVal ? ` · Dept : ${deptVal}` : "";
                    const sizeLabel = sizeVal ? ` · Size : ${sizeVal}` : "";
                    const remarksLabel = remarksVal ? ` · ${remarksVal}` : "";

                    items.push({
                        dotCls: "dot-send", tagCls: "tag-send",
                        tagLabel: `📦 À envoyer (${daysLabel})${colorSuffix}`,
                        title: `${fabricPrefix}Reçu — à envoyer au client${colorSuffix}${!det.isFabricDevo && !det.isFabricAnalysis && fsrStr ? " · FSR " + fsrStr : ""}`,
                        action: `${daysLabel.charAt(0).toUpperCase() + daysLabel.slice(1)} — organiser l'envoi${colorVal && !det.isFabricDevo ? " · Coloris : " + colorVal : ""}`,
                        style: getStyle(r), client: getClient(r),
                        color: !det.isFabricDevo ? colorVal : "",
                        meta: `Reçu le : ${_fmtDate(r[det.receivedDate])}${colorVal ? " · Couleur : " + colorVal : ""}${getFsr(r)}${deptLabel}${sizeLabel}${remarksLabel}`,
                        urgency: days >= 3 ? "mid" : "low", sheet: key, rowIndex: r._rowIndex
                    });
                } else if (hasSending) {
                    const days = Math.abs(_daysDiff(r[det.sendingDate]));
                    const urgency = days >= 14 ? "high" : days >= 7 ? "mid" : "low";
                    const urgencyLabel = urgency === "high" ? " 🚨" : urgency === "mid" ? " ⚡" : "";
                    const fsrStr = det.fsrNumber && r[det.fsrNumber] ? String(r[det.fsrNumber]).trim() : "";
                    const styleVal = getStyle(r);
                    const colorVal = det.color && r[det.color] ? String(r[det.color]).trim() : "";
                    const fabricPrefix = det.isFabricDevo ? `FSR ${fsrStr || "—"} ${styleVal} ${colorVal} — ` : "";
                    // Détails enrichis (Pre Shipment, Marketing, etc.)
                    const deptVal = r["Dept"] || r["dept"] || r["Department"] || "";
                    const sizeVal = r["Size"] || r["size"] || "";
                    const remarksVal = r["Remarks"] || r["Comments"] || r["Notes"] || "";
                    const awbVal = det.awb && r[det.awb] ? String(r[det.awb]).trim() : (r["AWB"] || r["Tracking"] || r["Bordereau"] || "");
                    const deptLabel = deptVal ? ` · Dept : ${deptVal}` : "";
                    const sizeLabel = sizeVal ? ` · Size : ${sizeVal}` : "";
                    const remarksLabel = remarksVal ? ` · ${remarksVal}` : "";
                    const awbLabel = awbVal ? ` · AWB : ${awbVal}` : "";

                    items.push({
                        dotCls: "dot-approve", tagCls: "tag-approve",
                        tagLabel: `⏳ Approval ${days}j${urgencyLabel}${colorVal && !det.isFabricDevo ? " · " + colorVal : ""}`,
                        title: `${fabricPrefix}Envoyé — approbation en attente depuis ${days}j${!det.isFabricDevo && !det.isFabricAnalysis && fsrStr ? " · FSR " + fsrStr : ""}${colorVal && !det.isFabricDevo ? " · " + colorVal : ""}`,
                        action: urgency === "high" ? `Relancer de toute urgence${colorVal && !det.isFabricDevo ? " — Coloris : " + colorVal : ""}` : urgency === "mid" ? `Envoyer un rappel${colorVal && !det.isFabricDevo ? " — Coloris : " + colorVal : ""}` : "Attendre ou relancer",
                        style: getStyle(r), client: getClient(r),
                        color: !det.isFabricDevo ? colorVal : "",
                        meta: `Envoyé le : ${_fmtDate(r[det.sendingDate])}${awbLabel}${colorVal ? " · Couleur : " + colorVal : ""}${getFsr(r)}${deptLabel}${sizeLabel}${remarksLabel}`,
                        urgency, sheet: key, rowIndex: r._rowIndex
                    });
                }
                return;
            }

            // ── États A / B : pas encore reçu ──────────────────────
            if (hasFsr && !hasReadyDate) {
                // État A : FSR lancé mais Ready Date absente → relancer mail
                const fsrAgo = det.fsrDate ? timeAgo(r[det.fsrDate]) : "";
                const fsrStr = det.fsrNumber && r[det.fsrNumber] ? String(r[det.fsrNumber]).trim() : "";
                const styleVal = getStyle(r);
                const colorVal = det.color && r[det.color] ? String(r[det.color]).trim() : "";
                const fabricPrefix = det.isFabricDevo ? `FSR ${fsrStr || "—"} ${styleVal} ${colorVal} — ` : "";

                items.push({
                    dotCls: "dot-nopo", tagCls: "tag-nopo",
                    tagLabel: `📧 Ready Date manquante`,
                    title: `${fabricPrefix}FSR lancé — Ready Date non renseignée`,
                    action: `Relancer un mail pour obtenir la Ready Date${fsrAgo ? " (FSR " + fsrAgo + ")" : ""}`,
                    style: getStyle(r), client: getClient(r),
                    meta: `FSR lancé le : ${det.fsrDate ? _fmtDate(r[det.fsrDate]) : "—"}${getFsr(r)}`,
                    urgency: "mid", sheet: key, rowIndex: r._rowIndex
                });
            } else if (hasReadyDate) {
                // État B : Ready Date présente, attente réception
                const diff = _daysDiff(r[det.readyDate]);
                const fsrStr = det.fsrNumber && r[det.fsrNumber] ? String(r[det.fsrNumber]).trim() : "";
                const styleVal = getStyle(r);
                const colorVal = det.color && r[det.color] ? String(r[det.color]).trim() : "";
                const fabricPrefix = det.isFabricDevo ? `FSR ${fsrStr || "—"} ${styleVal} ${colorVal} — ` : "";
                // Détails enrichis
                const deptVal = r["Dept"] || r["dept"] || r["Department"] || "";
                const sizeVal = r["Size"] || r["size"] || "";
                const deptLabel = deptVal ? ` · Dept : ${deptVal}` : "";
                const sizeLabel = sizeVal ? ` · Size : ${sizeVal}` : "";
                const colorLabel = colorVal && !det.isFabricDevo ? ` · Coloris : ${colorVal}` : "";

                if (diff < 0) {
                    const days = Math.abs(diff);
                    items.push({
                        dotCls: "dot-late", tagCls: "tag-late",
                        tagLabel: `🔴 En retard — ${days}j${colorVal && !det.isFabricDevo ? " · " + colorVal : ""}`,
                        title: `${fabricPrefix}Ready Date dépassée de ${days}j — non reçu${colorLabel}`,
                        action: `Relancer la factory pour confirmer l'avancement${colorLabel}`,
                        style: getStyle(r), client: getClient(r),
                        meta: `Ready Date : ${_fmtDate(r[det.readyDate])}${getFsr(r)}${colorLabel}${deptLabel}${sizeLabel}`,
                        urgency: "high", sheet: key, rowIndex: r._rowIndex
                    });
                } else if (diff === 0) {
                    items.push({
                        dotCls: "dot-today", tagCls: "tag-today",
                        tagLabel: `🟡 Attendu aujourd'hui${colorVal && !det.isFabricDevo ? " · " + colorVal : ""}`,
                        title: `${fabricPrefix}Ready Date aujourd'hui — prévoir la réception${colorLabel}`,
                        action: `Confirmer la réception dès réception${colorLabel}`,
                        style: getStyle(r), client: getClient(r),
                        meta: `Ready Date : ${_fmtDate(r[det.readyDate])}${getFsr(r)}${colorLabel}${deptLabel}${sizeLabel}`,
                        urgency: "low", sheet: key, rowIndex: r._rowIndex
                    });
                } else {
                    items.push({
                        dotCls: "dot-risk", tagCls: "tag-risk",
                        tagLabel: `🕐 Dans ${diff}j${colorVal && !det.isFabricDevo ? " · " + colorVal : ""}`,
                        title: `${fabricPrefix}En attente de réception — prêt dans ${diff} jour${diff > 1 ? "s" : ""}${colorLabel}`,
                        action: `Prévoir la réception le ${_fmtDate(r[det.readyDate])}${colorLabel}`,
                        style: getStyle(r), client: getClient(r),
                        meta: `Ready Date : ${_fmtDate(r[det.readyDate])}${getFsr(r)}${colorLabel}${deptLabel}${sizeLabel}`,
                        urgency: "low", sheet: key, rowIndex: r._rowIndex
                    });
                }
            }
            else {
                // ── Système intelligent : toute colonne de type "date" génère
                //    une alerte contextuelle selon la nature sémantique de la colonne.
                //
                //  • Colonne "action passée" (send, envoi, submit, launch, reçu…) :
                //    La date est un événement déjà posé → on attend quelque chose après.
                //    Si renseignée → alerte "en attente depuis Xj" (peu importe si passée ou future).
                //
                //  • Colonne "deadline / échéance" (due, deadline, expected, expiry, date…) :
                //    La date est une échéance → alerte si passée (retard) ou proche (≤7j).
                //
                //  • Colonne "date neutre" (tout le reste) :
                //    Alerte si date passée (retard) ou dans les 7 prochains jours (rappel).
                // ────────────────────────────────────────────────────────────────────────

                // Labels à exclure (déjà gérés par des blocs dédiés)
                const EXCLUDED = ["receiv", "recep", "send", "envoi", "ready", "fsr", "launch", "lanc", "approv"];
                const isExcluded = lbl => EXCLUDED.some(p => lbl.includes(p));

                // Patterns sémantiques
                const ACTION_PAST_PATTERNS = ["sent", "submit", "soumis", "expedit", "ship", "dispatch", "depart", "envoy", "départ", "livr"];
                const DEADLINE_PATTERNS = ["due", "deadline", "expir", "limit", "échéan", "delai", "délai", "cutoff", "cut-off", "target"];
                const WAITING_PATTERNS = ["date", "on", "le", "at"];  // fallback large

                cfg.cols.filter(c => c.type === "date").forEach(col => {
                    const colLbl = col.label.toLowerCase();
                    if (isExcluded(colLbl)) return;
                    const val = r[col.key];
                    if (!val || !String(val).trim()) return;

                    const diff = _daysDiff(val);
                    const isPast = diff < 0;
                    const days = Math.abs(diff);

                    // Nature sémantique
                    const isActionPast = ACTION_PAST_PATTERNS.some(p => colLbl.includes(p));
                    const isDeadline = DEADLINE_PATTERNS.some(p => colLbl.includes(p));

                    if (isActionPast) {
                        // Action passée (ex: "Sent on") -> on attend le prochain événement
                        const urgency = days >= 14 ? "high" : days >= 7 ? "mid" : "low";
                        items.push({
                            dotCls: "dot-approve", tagCls: "tag-approve",
                            tagLabel: `${ICONS.clock} ${col.label} — depuis ${days}j`,
                            title: `${getStyle(r)} — ${col.label} renseigné, attente suite`,
                            action: `Vérifier l'état d'avancement pour cette étape`,
                            style: getStyle(r), client: getClient(r),
                            meta: `${col.label} : ${_fmtDate(val)}${getFsr(r)}`,
                            urgency, sheet: key, rowIndex: r._rowIndex
                        });
                    } else if (isDeadline) {
                        // Échéance (ex: "Due Date")
                        if (isPast) {
                            items.push({
                                dotCls: "dot-late", tagCls: "tag-late",
                                tagLabel: `${ICONS.alert} ${col.label} dépassé ${days}j`,
                                title: `${getStyle(r)} — Échéance dépassée (${col.label})`,
                                action: `Relancer pour finaliser ou décaler la date`,
                                style: getStyle(r), client: getClient(r),
                                meta: `${col.label} : ${_fmtDate(val)}${getFsr(r)}`,
                                urgency: "high", sheet: key, rowIndex: r._rowIndex
                            });
                        } else if (days <= 7) {
                            items.push({
                                dotCls: "dot-risk", tagCls: "tag-risk",
                                tagLabel: `${ICONS.clock} ${col.label} dans ${days}j`,
                                title: `${getStyle(r)} — Échéance proche (${col.label})`,
                                action: `Finaliser cette étape d'ici ${days}j`,
                                style: getStyle(r), client: getClient(r),
                                meta: `${col.label} : ${_fmtDate(val)}${getFsr(r)}`,
                                urgency: "mid", sheet: key, rowIndex: r._rowIndex
                            });
                        }
                    } else {
                        // Date neutre (Rappel si passé ou proche)
                        if (isPast) {
                            items.push({
                                dotCls: "dot-late", tagCls: "tag-late",
                                tagLabel: `${ICONS.alert} ${col.label} passé ${days}j`,
                                title: `${getStyle(r)} — Date passée (${col.label})`,
                                action: `Régulariser cette information`,
                                style: getStyle(r), client: getClient(r),
                                meta: `${col.label} : ${_fmtDate(val)}${getFsr(r)}`,
                                urgency: "mid", sheet: key, rowIndex: r._rowIndex
                            });
                        } else if (days <= 5) {
                            items.push({
                                dotCls: "dot-today", tagCls: "tag-today",
                                tagLabel: `${ICONS.clock} ${col.label} bientôt`,
                                title: `${getStyle(r)} — Information à surveiller`,
                                action: `Action requise d'ici peu`,
                                style: getStyle(r), client: getClient(r),
                                meta: `${col.label} : ${_fmtDate(val)}${getFsr(r)}`,
                                urgency: "low", sheet: key, rowIndex: r._rowIndex
                            });
                        }
                    }
                });
            }
        });

        // Traitement des groupes Bulk (moved here to be after individual row processing)
        if (isBulk) {
            Object.keys(fabricGroups).forEach(f => {
                const groupData = fabricGroups[f];
                const stats = { late: 0, today: 0, toSend: 0, pending: 0, oldestSendDays: 0, lateDates: [], todayDates: [], toSendDates: [], pendingDates: [] };
                groupData.rows.forEach(r => {
                    if (_isRowCompleted(r)) return;
                    const hasReceived = !!(r[det.receivedDate] && String(r[det.receivedDate]).trim());
                    const hasSending = !!(r[det.sendingDate] && String(r[det.sendingDate]).trim());
                    const hasReady = !!(r[det.readyDate] && String(r[det.readyDate]).trim());
                    if (hasReady && !hasReceived && !hasSending) {
                        const diff = _daysDiff(r[det.readyDate]);
                        if (diff < 0) { stats.late++; stats.lateDates.push(_fmtDate(r[det.readyDate])); }
                        else if (diff === 0) { stats.today++; stats.todayDates.push(_fmtDate(r[det.readyDate])); }
                    } else if (hasReceived && !hasSending) {
                        stats.toSend++; stats.toSendDates.push(_fmtDate(r[det.receivedDate]));
                    } else if (hasSending && !isApproved(r[det.approval])) {
                        stats.pending++; stats.pendingDates.push(_fmtDate(r[det.sendingDate]));
                        const sendDays = Math.abs(_daysDiff(r[det.sendingDate]));
                        if (sendDays > stats.oldestSendDays) stats.oldestSendDays = sendDays;
                    }
                });
                const uniqDates = arr => [...new Set(arr)].join(", ");
                const groupStyleLabel = [...new Set(groupData.rows.map(r => getStyle(r)).filter(s => s && s !== "—"))].join(", ") || getStyle(groupData.rows[0]);
                const groupClient = groupData.rows[0].Client || "";
                if (stats.late > 0) items.push({ dotCls: "dot-late", tagCls: "tag-late", tagLabel: `${ICONS.alert} ${f} — ${stats.late} Retards`, urgency: "high", sheet: key, rowIndex: groupData.rows[0]._rowIndex, title: `${f} : Retards détectés`, action: "Relancer supplier", style: groupStyleLabel, client: groupClient, meta: `Ready Date(s) : ${uniqDates(stats.lateDates)}` });
                if (stats.today > 0) items.push({ dotCls: "dot-today", tagCls: "tag-today", tagLabel: `${ICONS.clock} ${f} — ${stats.today} Aujourd'hui`, urgency: "mid", sheet: key, rowIndex: groupData.rows[0]._rowIndex, title: `${f} : Attendus aujourd'hui`, action: "Confirmer réception", style: groupStyleLabel, client: groupClient, meta: `Ready Date(s) : ${uniqDates(stats.todayDates)}` });
                if (stats.toSend > 0) items.push({ dotCls: "dot-send", tagCls: "tag-send", tagLabel: `${ICONS.package} ${f} — ${stats.toSend} À envoyer`, urgency: "mid", sheet: key, rowIndex: groupData.rows[0]._rowIndex, title: `${f} : Prêts à l'envoi`, action: "Organiser envoi", style: groupStyleLabel, client: groupClient, meta: `Received Date(s) : ${uniqDates(stats.toSendDates)}` });
                if (stats.pending > 0) {
                    const daysTxt = stats.oldestSendDays > 0 ? ` (envoyé il y a ${stats.oldestSendDays}j)` : "";
                    items.push({
                        dotCls: "dot-approve", tagCls: "tag-approve",
                        tagLabel: `${ICONS.clock} ${f} — ${stats.pending} En attente Approval${daysTxt}`,
                        urgency: "low", sheet: key, rowIndex: groupData.rows[0]._rowIndex,
                        title: `${f} : Approbation client${daysTxt}`,
                        action: "Suivi approval", style: groupStyleLabel, client: groupClient,
                        meta: `Sending Date(s) : ${uniqDates(stats.pendingDates)}`
                    });
                }
            });
        }

        if (items.length) all[key] = { label: cfg.label, items };
    });

    const atRisks = collectAtRiskStyles();
    if (atRisks.length) {
        all["__atrisk__"] = {
            label: "⚡ Styles à Risque", items: atRisks.map(r => ({
                dotCls: r.maxUrgency === "high" ? "dot-late" : "dot-today",
                tagCls: r.maxUrgency === "high" ? "tag-late" : "tag-today",
                tagLabel: `${r.maxUrgency === "high" ? ICONS.alert : ICONS.clock} Score ${r.score} — ${r.flags.length} signal${r.flags.length > 1 ? "s" : ""}`,
                title: `${r.style}${r.desc ? " · " + r.desc : ""} — ${r.flags.map(f => f.label).join(" · ")}`,
                action: r.flags[0]?.label || "Vérifier le style",
                style: r.style, client: r.client,
                urgency: r.maxUrgency, sheet: "details",
                rowIndex: (state.data.details || []).find(d => d.Style === r.style)?._rowIndex ?? null
            }))
        };
    }
    return all;
}

// ── Navigation vers une ligne depuis une notif ───────────────
function navigateToRow(sheetKey, rowIndex) {
    // 1. Fermer le tiroir global
    closeGlobalNotifDrawer();

    // 2. Naviguer vers le bon menu (simuler un clic sur le nav-item)
    const navBtn = document.querySelector(`.nav-item[data-sheet="${sheetKey}"]`) ||
        document.getElementById(`tab-custom-${sheetKey}`);

    if (navBtn) {
        // Réinitialiser les filtres et changer l'onglet actif
        state.activeView = "sheet";
        state.activeSheet = sheetKey;
        state.searchQuery = ""; state.filterDept = ""; state.filterClient = "";
        state.sortCol = null; state.sortDir = 1;
        searchInput.value = ""; deptFilter.value = "";
        const cf = document.getElementById("client-filter"); if (cf) cf.value = "";
        document.querySelectorAll(".nav-item").forEach(b => {
            b.classList.remove("active"); b.setAttribute("aria-selected", "false");
        });
        navBtn.classList.add("active"); navBtn.setAttribute("aria-selected", "true");
        const titles = { details: "Détails des Styles", sample: "Suivi des Samples", preship: "Pre Shipment (PSS)", ordering: "Gestion des Commandes" };
        const titleEl = document.getElementById("header-sheet-title");
        if (titleEl) titleEl.textContent = titles[sheetKey] || (SHEET_CONFIG[sheetKey]?.label || sheetKey);
        showTableView(); applyFilters(); renderKPIs();
        populateDeptFilter(); populateClientFilter();

        updateGlobalNotifBadge();
    }

    // 3. Attendre le rendu, puis scroll + surbrillance
    setTimeout(() => {
        // Chercher la ligne par data-rowindex ou en parcourant les tr
        let targetRow = document.querySelector(`#table-body tr[data-rowindex="${rowIndex}"]`);

        // Fallback : chercher dans les boutons d'action qui ont onclick="openEditModal(rowIndex)"
        if (!targetRow) {
            const allRows = document.querySelectorAll("#table-body tr");
            for (const tr of allRows) {
                const editBtn = tr.querySelector(`button[onclick="openEditModal(${rowIndex})"]`);
                if (editBtn) { targetRow = tr; break; }
            }
        }

        if (targetRow) {
            // Scroll vers la ligne
            targetRow.scrollIntoView({ behavior: "smooth", block: "center" });

            // Surbrillance animée
            targetRow.classList.add("row-highlight");
            setTimeout(() => targetRow.classList.remove("row-highlight"), 3000);
        }
    }, 350); // laisser le temps au DOM de se rendre
}

// ── Badge cloche dans le header ───────────────────────────────
// Compteur d'alertes à droite de chaque menu (style Gmail)
function _orcNavCounts(all) {
    try {
        document.querySelectorAll(".nav-item[data-sheet]").forEach(btn => {
            const key = btn.dataset.sheet;
            const n = all && all[key] ? all[key].items.length : 0;
            const late = n && all[key].items.some(i => i.dotCls === "dot-late");
            let c = btn.querySelector(".nav-count");
            if (!n) { if (c) c.remove(); return; }
            if (!c) {
                c = document.createElement("span");
                c.className = "nav-count";
                const edit = btn.querySelector(".mb-nav-edit-btn");
                btn.insertBefore(c, edit || null);
            }
            c.textContent = n > 99 ? "99+" : n;
            c.classList.toggle("nav-count-late", !!late);
            c.title = `${n} alerte${n > 1 ? "s" : ""}`;
        });
    } catch (_) {}
}

function updateGlobalNotifBadge() {
    const btn = document.getElementById("btn-notif-global");
    const badge = document.getElementById("notif-global-badge");
    if (!btn || !badge) return;
    const _all = collectAllAlerts();
    _orcNavCounts(_all);
    const total = Object.values(_all).reduce((s, v) => s + v.items.length, 0);
    if (total === 0) {
        btn.style.display = "none";
        btn.classList.remove("has-alerts");
    } else {
        btn.style.display = "flex";
        badge.textContent = total > 99 ? "99+" : total;
        btn.classList.add("has-alerts");
    }
}

// ── Tiroir global ─────────────────────────────────────────────
let _gndActiveTab = "__all__";

function openGlobalNotifDrawer() {
    let drawer = document.getElementById("global-notif-drawer");
    if (!drawer) {
        drawer = document.createElement("div");
        drawer.id = "global-notif-drawer";
        drawer.innerHTML = `
        <div class="gnd-backdrop" onclick="closeGlobalNotifDrawer()"></div>
        <div class="gnd-panel">
            <div class="gnd-header">
                <div class="gnd-header-left">
                    <div class="gnd-header-icon">
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="17" height="17"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6 6 0 10-12 0v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"/></svg>
                    </div>
                    <div>
                        <div class="gnd-header-title">Alertes Globales</div>
                        <div class="gnd-header-sub" id="gnd-header-sub">Tous les menus</div>
                    </div>
                </div>
                <div class="gnd-header-actions">
                    <button class="gnd-export-btn" onclick="exportGlobalNotifExcel()">
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="13" height="13"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg>
                        Export Excel
                    </button>
                    <button class="gnd-close-btn" onclick="closeGlobalNotifDrawer()">
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="14" height="14"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
                    </button>
                </div>
            </div>
            <div class="gnd-tabs" id="gnd-tabs" style="display:flex;flex-wrap:wrap;gap:4px;padding:10px 16px 6px;border-bottom:1px solid var(--border);"></div>
            <div class="gnd-body"  id="gnd-body"></div>
        </div>`;
        document.body.appendChild(drawer);
    }
    // Inject summary card styles once
    if (!document.getElementById("gnd-summary-styles")) {
        const st = document.createElement("style");
        st.id = "gnd-summary-styles";
        st.textContent = `
        .gnd-menu-list { display:flex; flex-direction:column; padding:8px 10px; gap:3px; }
        .gnd-mline { display:flex; align-items:center; gap:14px; padding:12px 14px; cursor:pointer; border-radius:12px; border:1px solid #E0E3E7; background:#fff; transition:background .12s, box-shadow .12s; }
        .gnd-mline:hover { background:#F8F9FA; box-shadow:0 1px 2px rgba(60,64,67,.2); }
        .gnd-mline-badge { width:36px; height:36px; border-radius:50%; display:flex; align-items:center; justify-content:center; flex-shrink:0; }
        .gnd-mline-late    .gnd-mline-badge { background:#FCE8E6; color:#D93025; }
        .gnd-mline-today   .gnd-mline-badge { background:#FEF7E0; color:#B06000; }
        .gnd-mline-risk    .gnd-mline-badge { background:#FEEFE3; color:#E8710A; }
        .gnd-mline-approve .gnd-mline-badge { background:#F3E8FD; color:#9334E6; }
        .gnd-mline-send    .gnd-mline-badge { background:#E6F4EA; color:#188038; }
        .gnd-mline-nopo    .gnd-mline-badge { background:#E8F0FE; color:#1A73E8; }
        .gnd-mline-body { flex:1; min-width:0; }
        .gnd-mline-name { font-size:13px; font-weight:500; color:var(--color-text-primary,#111827); margin-bottom:4px; }
        .gnd-mline-types { display:flex; flex-wrap:wrap; gap:4px; }
        .gnd-mtype { display:inline-flex; align-items:center; gap:4px; font-size:10.5px; padding:1px 6px; border-radius:20px; border:0.5px solid transparent; color:var(--color-text-secondary,#6b7280); background:var(--color-background-primary,#fff); border-color:var(--color-border-tertiary,#e5e7eb); }
        .gnd-mtype-dot { width:6px; height:6px; border-radius:50%; flex-shrink:0; display:inline-block; }
        .gnd-mline-total { font-size:13px; font-weight:500; color:var(--color-text-secondary,#6b7280); min-width:18px; text-align:right; flex-shrink:0; }
        .gnd-mline-arrow { color:var(--color-text-secondary,#9ca3af); flex-shrink:0; transition:transform .12s; }
        .gnd-mline:hover .gnd-mline-arrow { transform:translateX(2px); }
        .gnd-detail-back { display:flex; align-items:center; gap:7px; padding:10px 16px; font-size:12px; font-weight:500; color:var(--color-text-secondary,#6b7280); cursor:pointer; border-bottom:0.5px solid var(--color-border-tertiary,#e5e7eb); background:var(--color-background-secondary,#f9fafb); transition:color .1s; }
        .gnd-detail-back:hover { color:var(--color-text-primary,#111827); }
        .gnd-detail-label { font-size:13px; font-weight:500; color:var(--color-text-primary,#111827); padding:10px 16px 6px; border-bottom:0.5px solid var(--color-border-tertiary,#e5e7eb); }
        .gnd-legend { display:flex; align-items:center; flex-wrap:wrap; gap:8px 14px; padding:10px 14px 12px; border-top:0.5px solid var(--color-border-tertiary,#e5e7eb); margin-top:2px; }
        .gnd-leg-item { display:flex; align-items:center; gap:5px; font-size:11px; color:var(--color-text-secondary,#6b7280); white-space:nowrap; }
        .gnd-leg-dot { width:8px; height:8px; border-radius:50%; flex-shrink:0; display:inline-block; }
        .dot-late    { background:#D93025 !important; }
        .dot-today   { background:#F9AB00 !important; }
        .dot-send    { background:#188038 !important; }
        .dot-approve { background:#9334E6 !important; }
        .dot-nopo    { background:#1A73E8 !important; }
        .dot-risk    { background:#E8710A !important; }
        .tag-late    { background:#FFF0F0; color:#C0392B; border:0.5px solid #FFBCBC; }
        .tag-today   { background:#FFFDE7; color:#827717; border:0.5px solid #FFF176; }
        .tag-send    { background:#F0FDF4; color:#166534; border:0.5px solid #86EFAC; }
        .tag-approve { background:#EFF6FF; color:#1E40AF; border:0.5px solid #93C5FD; }
        .tag-nopo    { background:#FDF4FF; color:#86198F; border:0.5px solid #E879F9; }
        .tag-risk    { background:#FEF3C7; color:#7C2D12; border:0.5px solid #D97706; }
        .gnd-row-badge { display:inline-flex; align-items:center; gap:4px; font-size:10.5px; font-weight:500; padding:1px 7px; border-radius:20px; white-space:nowrap; flex-shrink:0; }
        .gnd-badge-type { background:#EDE9FE; color:#5B21B6; border:0.5px solid #C4B5FD; }
        .gnd-badge-color { background:#FFF7ED; color:#9A3412; border:0.5px solid #FED7AA; }
        .gnd-badge-color-dot { width:7px; height:7px; border-radius:50%; background:#F97316; flex-shrink:0; display:inline-block; }
        .gnd-badge-trims { background:#ECFDF5; color:#065F46; border:0.5px solid #6EE7B7; }
        `;
        document.head.appendChild(st);
    }
    _renderGndFull();
    requestAnimationFrame(() => drawer.classList.add("open"));
}

function closeGlobalNotifDrawer() {
    const d = document.getElementById("global-notif-drawer");
    if (d) d.classList.remove("open");
}

function gndSetTab(key) { _gndActiveTab = key; _renderGndFull(); }

// État ouvert/fermé des accordéons (persiste pendant la session)
const _gndOpenSections = new Set(["__all__"]);

function gndToggleSection(key) {
    if (_gndOpenSections.has(key)) _gndOpenSections.delete(key);
    else _gndOpenSections.add(key);
    const body = document.getElementById(`gnd-acc-body-${key}`);
    const arrow = document.getElementById(`gnd-acc-arrow-${key}`);
    if (!body || !arrow) return;
    const isOpen = _gndOpenSections.has(key);
    body.style.maxHeight = isOpen ? body.scrollHeight + "px" : "0";
    body.style.opacity = isOpen ? "1" : "0";
    arrow.style.transform = isOpen ? "rotate(90deg)" : "rotate(0deg)";
}

function _renderGndFull() {
    const all = collectAllAlerts();
    const keys = Object.keys(all);
    const total = keys.reduce((s, k) => s + all[k].items.length, 0);

    const sub = document.getElementById("gnd-header-sub");
    if (sub) sub.textContent = total
        ? `${total} alerte${total > 1 ? "s" : ""} · ${keys.length} menu${keys.length > 1 ? "s" : ""}`
        : "Aucune alerte active";

    const tabsEl = document.getElementById("gnd-tabs");
    if (tabsEl) tabsEl.style.display = "none";

    const body = document.getElementById("gnd-body");
    if (!keys.length) {
        body.innerHTML = `<div class="gnd-ok"><svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="15" height="15"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg> Tout est à jour — aucune alerte active.</div>`;
        return;
    }

    const urgencyOrder = { high: 0, mid: 1, low: 2 };

    // Lignes façon Google Tasks : regroupées par gravité (voir _gndGroupHtml)
    const goto = item => item.rowIndex != null ? `onclick="navigateToRow('${item.sheet}',${item.rowIndex})"` : "";
    const stripTags = s => String(s || "").replace(/<[^>]*>/g, "").trim();
    const ring = item => `<span class="gt-ring gt-${(item.dotCls || "").replace("dot-", "")}"></span>`;
    const line1 = item => {
        const d = item.desc || _styleDescOf(item.style);
        return `${esc(item.style)}${d && d !== item.style ? " · " + esc(d) : ""}${item.color ? " · " + esc(item.color) : ""}`;
    };

    // Ordering : ligne 1 = CTL Style · description · couleur ; ligne 2 = trim · PO · fournisseur ; à droite = date
    const renderOrd = item => {
        const po = item.poNum
            ? (item.poUrl ? `<a class="gt-po" href="${esc(item.poUrl)}" target="_blank" rel="noopener" onclick="event.stopPropagation()" title="Ouvrir le PO">PO ${esc(item.poNum)}</a>`
                          : `<span class="gt-po">PO ${esc(item.poNum)}</span>`)
            : item.poUrl ? `<a class="gt-po" href="${esc(item.poUrl)}" target="_blank" rel="noopener" onclick="event.stopPropagation()" title="Ouvrir le PO">PO joint</a>`
            : `<span class="gt-po gt-po-miss">PO manquant</span>`;
        const parts = [item.trims ? esc(item.trims) : "", po, item.supplier ? esc(item.supplier) : ""].filter(Boolean);
        let when = "Sans date", sub = "";
        if (item.readyDate) {
            when = String(_fmtDate(item.readyDate) || "").replace(/\s+\d{4}$/, "");
            const dd = _daysDiff(item.readyDate);
            sub = dd < 0 ? `+${Math.abs(dd)} j` : dd === 0 ? "Aujourd'hui" : `dans ${dd} j`;
        }
        return `
    <div class="gt-row${item.rowIndex != null ? " gt-click" : ""}" ${goto(item)} title="${esc(item.action)}">
        ${ring(item)}
        <div class="gt-main">
            <div class="gt-l1">${line1(item)}</div>
            <div class="gt-l2">${parts.join('<span class="gt-sep">·</span>')}</div>
        </div>
        <div class="gt-when gt-w-${(item.dotCls || "").replace("dot-", "")}">
            <span>${esc(when)}</span>${sub ? `<small>${esc(sub)}</small>` : ""}
        </div>
    </div>`;
    };

    // Autres menus : ligne 1 = style · description · couleur ; ligne 2 = type · motif ; ligne 3 = action
    const renderGen = item => {
        const type = item.sampleType || item.trims;
        const reason = stripTags(item.tagLabel);
        return `
    <div class="gt-row${item.rowIndex != null ? " gt-click" : ""}" ${goto(item)}>
        ${ring(item)}
        <div class="gt-main">
            <div class="gt-l1">${line1(item)}</div>
            <div class="gt-l2">${[type ? esc(type) : "", esc(reason)].filter(Boolean).join('<span class="gt-sep">·</span>')}</div>
            ${item.action ? `<div class="gt-l3">${esc(item.action)}</div>` : ""}
        </div>
    </div>`;
    };

    const renderRow = item => item.layout === "ord" ? renderOrd(item) : renderGen(item);

    // ── Vue liste : une ligne par menu, tout fermé ──
    let listHtml = `<div class="gnd-menu-list" id="gnd-menu-list">`;
    keys.forEach(k => {
        const items = [...all[k].items].sort((a, b) => (urgencyOrder[a.urgency] ?? 9) - (urgencyOrder[b.urgency] ?? 9));
        const safeKey = k.replace(/[^a-zA-Z0-9_]/g, "_");

        // Compter par dotCls (même ordre et mêmes couleurs que la légende et les sections)
        const dotCount = {};
        items.forEach(i => { dotCount[i.dotCls] = (dotCount[i.dotCls] || 0) + 1; });
        const dotOrder = ["dot-late", "dot-today", "dot-risk", "dot-approve", "dot-send", "dot-nopo"];
        const typesHtml = dotOrder
            .filter(d => dotCount[d])
            .map(d => `<span class="gnd-mtype"><span class="gnd-mtype-dot ${d}"></span>${dotCount[d]}</span>`)
            .join("");
        // Couleur de la carte = l'alerte la plus grave du menu
        const worst = (dotOrder.find(d => dotCount[d]) || "dot-nopo").replace("dot-", "");
        const barCls = "gnd-mline-" + worst;
        const ICONS = {
            late:    `<path d="M12 2L1 21h22L12 2zm1 15h-2v-2h2v2zm0-4h-2V9h2v4z"/>`,
            today:   `<path d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z"/>`,
            risk:    `<path d="M12 2L1 21h22L12 2zm1 15h-2v-2h2v2zm0-4h-2V9h2v4z"/>`,
            approve: `<path d="M6 2v6h.01L6 8.01 10 12l-4 4 .01.01H6V22h12v-5.99h-.01L18 16l-4-4 4-3.99-.01-.01H18V2H6z"/>`,
            send:    `<path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/>`,
            nopo:    `<path d="M11 7h2v2h-2zm0 4h2v6h-2zm1-9C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8z"/>`
        };
        const iconSvg = `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${ICONS[worst]}</svg>`;

        listHtml += `
        <div class="gnd-mline ${barCls}" onclick="gndOpenDetail('${safeKey}')">
            <div class="gnd-mline-badge">${iconSvg}</div>
            <div class="gnd-mline-body">
                <div class="gnd-mline-name">${esc(all[k].label)}</div>
                <div class="gnd-mline-types">${typesHtml}</div>
            </div>
            <span class="gnd-mline-total">${items.length}</span>
            <svg class="gnd-mline-arrow" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 16 16" width="13" height="13"><path d="M6 3l5 5-5 5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </div>`;
    });
    listHtml += `</div>`;

    // ── Légende dynamique : lit les vraies couleurs CSS des dot-* ──
    const legendDots = [
        { cls: "dot-late", label: "En retard" },
        { cls: "dot-today", label: "Aujourd'hui" },
        { cls: "dot-risk", label: "À surveiller" },
        { cls: "dot-approve", label: "Approval en attente" },
        { cls: "dot-send", label: "À envoyer" },
        { cls: "dot-nopo", label: "Info manquante" },
    ];
    const legendItems = legendDots.map(d =>
        `<span class="gnd-leg-item">
            <span class="gnd-leg-dot ${d.cls}"></span>${d.label}
        </span>`
    ).join("");
    listHtml += `<div class="gnd-legend">${legendItems}</div>`;

    // ── Vue détail (cachée par défaut) ──
    const detailHtml = `<div class="gnd-detail-view" id="gnd-detail-view" style="display:none">
        <div class="gnd-detail-back" onclick="gndCloseDetail()">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="12" height="12"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M15 19l-7-7 7-7"/></svg>
            Retour
        </div>
        <div class="gnd-detail-label" id="gnd-detail-label"></div>
        <div class="gnd-detail-filters" id="gnd-detail-filters">
            <div class="gnd-filter-search-wrap">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="13" height="13" style="color:var(--color-text-secondary,#9ca3af);flex-shrink:0"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>
                <input id="gnd-filter-style" class="gnd-filter-style-input" placeholder="Rechercher : style, nom, couleur, PO, AWB, fournisseur…" title="Tapez n'importe quels mots — plusieurs mots = tous doivent correspondre" oninput="gndApplyDetailFilters()" autocomplete="off"/>
            </div>
            <div class="gnd-filter-types" id="gnd-filter-types"></div>
        </div>
        <div id="gnd-detail-rows"></div>
        <div id="gnd-detail-empty" class="gnd-detail-empty" style="display:none">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="28" height="28"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2a1 1 0 01-.293.707L13 13.414V19a1 1 0 01-.553.894l-4 2A1 1 0 017 21v-7.586L3.293 6.707A1 1 0 013 6V4z"/></svg>
            <span>Aucune alerte pour ces filtres</span>
        </div>
    </div>`;

    // Inject filter styles once
    if (!document.getElementById("gnd-filter-styles")) {
        const fs = document.createElement("style");
        fs.id = "gnd-filter-styles";
        fs.textContent = `
        .gnd-detail-filters { display:flex; flex-direction:column; gap:7px; padding:8px 12px 10px; border-bottom:1px solid var(--border,#e5e7eb); background:var(--color-background-secondary,#f9fafb); }
        .gnd-filter-search-wrap { display:flex; align-items:center; gap:7px; background:var(--color-background-primary,#fff); border:1px solid var(--border,#e5e7eb); border-radius:8px; padding:5px 10px; }
        .gnd-filter-style-input { flex:1; border:none; outline:none; background:transparent; font-size:12.5px; color:var(--color-text-primary,#111827); }
        .gnd-filter-style-input::placeholder { color:var(--color-text-secondary,#9ca3af); }
        .gnd-filter-types { display:flex; flex-wrap:wrap; gap:5px; }
        .gnd-ftype-pill { display:inline-flex; align-items:center; gap:5px; font-size:11px; padding:3px 9px; border-radius:20px; border:1px solid var(--border,#e5e7eb); background:var(--color-background-primary,#fff); cursor:pointer; color:var(--color-text-secondary,#6b7280); transition:all .12s; user-select:none; }
        .gnd-ftype-pill:hover { border-color:#9ca3af; }
        .gnd-ftype-pill.active { background:#111827; color:#fff; border-color:#111827; }
        .gnd-ftype-dot { width:7px; height:7px; border-radius:50%; flex-shrink:0; }
        .gnd-detail-empty { display:flex; flex-direction:column; align-items:center; justify-content:center; gap:8px; padding:32px 16px; color:var(--color-text-secondary,#9ca3af); font-size:13px; }
        `;
        document.head.appendChild(fs);
    }

    body.innerHTML = listHtml + detailHtml;
    body._gndAll = all;
    body._gndRenderRow = renderRow;
    body._gndUrgOrder = urgencyOrder;
}

// Regroupe les alertes par gravité, avec un titre de section (style Google Tasks)
function _gndGroupHtml(items, renderRow) {
    const groups = [
        { cls: "dot-late",    label: "En retard",           k: "late" },
        { cls: "dot-today",   label: "Aujourd'hui",         k: "today" },
        { cls: "dot-risk",    label: "À surveiller",        k: "risk" },
        { cls: "dot-approve", label: "Approval en attente", k: "approve" },
        { cls: "dot-send",    label: "À envoyer",           k: "send" },
        { cls: "dot-nopo",    label: "Info manquante",      k: "nopo" },
    ];
    const known = new Set(groups.map(g => g.cls));
    let html = "";
    groups.forEach(g => {
        const list = items.filter(i => i.dotCls === g.cls);
        if (!list.length) return;
        html += `<div class="gt-group"><div class="gt-head gt-h-${g.k}">${g.label}<span>${list.length}</span></div>${list.map(renderRow).join("")}</div>`;
    });
    const rest = items.filter(i => !known.has(i.dotCls));
    if (rest.length) html += `<div class="gt-group"><div class="gt-head">Autres<span>${rest.length}</span></div>${rest.map(renderRow).join("")}</div>`;
    return html;
}

function gndOpenDetail(safeKey) {
    const body = document.getElementById("gnd-body");
    const all = body._gndAll;
    const renderRow = body._gndRenderRow;
    const urgencyOrder = body._gndUrgOrder;
    if (!all) return;

    const origKey = Object.keys(all).find(k => k.replace(/[^a-zA-Z0-9_]/g, "_") === safeKey) || safeKey;
    const data = all[origKey];
    if (!data) return;

    const items = [...data.items].sort((a, b) => (urgencyOrder[a.urgency] ?? 9) - (urgencyOrder[b.urgency] ?? 9));

    // Store items on body for filter access
    body._gndDetailItems = items;
    body._gndDetailLabel = data.label;

    // ── Build type filter pills from available dotCls in this menu ──
    const dotMeta = [
        { cls: "dot-late", label: "En retard" },
        { cls: "dot-today", label: "Aujourd'hui" },
        { cls: "dot-approve", label: "Approval" },
        { cls: "dot-send", label: "À envoyer" },
        { cls: "dot-nopo", label: "Info manquante" },
        { cls: "dot-risk", label: "À risque" },
    ];
    const presentDots = new Set(items.map(i => i.dotCls));
    const filterTypesEl = document.getElementById("gnd-filter-types");
    if (filterTypesEl) {
        filterTypesEl.innerHTML = dotMeta
            .filter(d => presentDots.has(d.cls))
            .map(d => `<span class="gnd-ftype-pill" data-dot="${d.cls}" onclick="gndToggleTypeFilter(this, '${d.cls}')">
                <span class="gnd-ftype-dot ${d.cls}"></span>${d.label}
            </span>`)
            .join("");
    }

    // Reset filters on each open
    const styleInput = document.getElementById("gnd-filter-style");
    if (styleInput) styleInput.value = "";
    document.querySelectorAll(".gnd-ftype-pill").forEach(p => p.classList.remove("active"));
    body._gndActiveTypes = new Set();

    document.getElementById("gnd-detail-label").textContent = `${data.label} — ${items.length} alerte${items.length > 1 ? "s" : ""}`;
    document.getElementById("gnd-detail-rows").innerHTML = _gndGroupHtml(items, renderRow);
    document.getElementById("gnd-menu-list").style.display = "none";
    document.getElementById("gnd-detail-view").style.display = "block";
    body.scrollTop = 0;
}

function gndToggleTypeFilter(pill, dotCls) {
    const body = document.getElementById("gnd-body");
    if (!body._gndActiveTypes) body._gndActiveTypes = new Set();
    if (body._gndActiveTypes.has(dotCls)) {
        body._gndActiveTypes.delete(dotCls);
        pill.classList.remove("active");
    } else {
        body._gndActiveTypes.add(dotCls);
        pill.classList.add("active");
    }
    gndApplyDetailFilters();
}

function gndApplyDetailFilters() {
    const body = document.getElementById("gnd-body");
    const items = body._gndDetailItems;
    const renderRow = body._gndRenderRow;
    const label = body._gndDetailLabel || "";
    if (!items || !renderRow) return;

    // Recherche libre : n'importe quels mots (style, nom du style, couleur, type,
    // PO, AWB, fournisseur, fabric, size, dept, texte de l'alerte…).
    // Plusieurs mots = tous doivent être présents, dans n'importe quel ordre.
    // Insensible aux accents, majuscules, espaces et tirets dans les références.
    const _fold = v => String(v || "").replace(/<[^>]*>/g, " ").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const words = _fold(document.getElementById("gnd-filter-style")?.value || "").split(/[\s,;]+/).filter(Boolean);
    const activeTypes = body._gndActiveTypes || new Set();

    const filtered = items.filter(item => {
        let matchText = true;
        if (words.length) {
            if (item._searchText == null) {
                const desc = item.desc || (typeof _styleDescOf === "function" ? _styleDescOf(item.style) : "");
                const raw = _fold([item.style, desc, item.client, item.sampleType, item.trims, item.color,
                                   item.tagLabel, item.title, item.action, item.meta].join(" "));
                item._searchText = raw + " " + raw.replace(/[\s\-_.\/]/g, "");   // aussi sans séparateurs
            }
            matchText = words.every(w => item._searchText.includes(w) || item._searchText.includes(w.replace(/[\-_.\/]/g, "")));
        }
        const matchType = activeTypes.size === 0 || activeTypes.has(item.dotCls);
        return matchText && matchType;
    });

    const rowsEl = document.getElementById("gnd-detail-rows");
    const emptyEl = document.getElementById("gnd-detail-empty");
    const labelEl = document.getElementById("gnd-detail-label");

    if (rowsEl) rowsEl.innerHTML = _gndGroupHtml(filtered, renderRow);
    if (emptyEl) emptyEl.style.display = filtered.length === 0 ? "flex" : "none";
    if (labelEl) {
        const suffix = filtered.length !== items.length ? ` (${filtered.length}/${items.length})` : ` — ${items.length} alerte${items.length > 1 ? "s" : ""}`;
        labelEl.textContent = label + suffix;
    }
}

function gndCloseDetail() {
    const body = document.getElementById("gnd-body");
    const list = document.getElementById("gnd-menu-list");
    const detail = document.getElementById("gnd-detail-view");
    if (list) list.style.display = "";
    if (detail) detail.style.display = "none";
    if (body) { body.scrollTop = 0; body._gndActiveTypes = new Set(); }
}

// ── Export Excel global ───────────────────────────────────────
function exportGlobalNotifExcel() {
    _waitForXLSX(function (XL) {
        if (!XL) { showToast("Bibliothèque Excel non chargée — vérifiez votre connexion", "error"); return; }
        const all = collectAllAlerts();
        const keys = Object.keys(all);
        if (!keys.length) { showToast("Aucune alerte à exporter", "info"); return; }

        const wb = XL.utils.book_new();

        // Feuille résumé global
        const summaryRows = [];
        keys.forEach(k => all[k].items.forEach(item => summaryRows.push({
            "Menu": all[k].label, "Style": item.style, "Client": item.client,
            "Alerte": item.title, "Action requise": item.action, "Détail": item.meta
        })));
        XL.utils.book_append_sheet(wb, XL.utils.json_to_sheet(summaryRows), "Résumé Global");

        // Une feuille par menu
        keys.forEach(k => {
            const rows = all[k].items.map(i => ({
                "Style": i.style, "Client": i.client,
                "Alerte": i.title, "Action requise": i.action, "Détail": i.meta
            }));
            XL.utils.book_append_sheet(wb, XL.utils.json_to_sheet(rows), all[k].label.slice(0, 31));
        });

        const total = keys.reduce((s, k) => s + all[k].items.length, 0);
        XL.writeFile(wb, `AW27_Alertes_Globales_${new Date().toISOString().slice(0, 10)}.xlsx`);
        showToast(`Export — ${total} alerte${total > 1 ? "s" : ""} · ${keys.length} menu${keys.length > 1 ? "s" : ""}`, "success");
    });
}

// ─── Démarrage ────────────────────────────────────────────────
// L'initialisation est déclenchée par auth.js → onAuthReady()
// après vérification Firebase. Ne pas appeler initApp() directement.
document.addEventListener("DOMContentLoaded", () => {
    // Afficher un spinner pendant que Firebase vérifie la session
    showAppSpinner();
});

// ─── Écran d'ouverture unique : vérification de la session + chargement ───
// Style Google : photo de profil entourée d'un anneau 4 couleurs qui tourne,
// badge bleu ✓ quand la session est vérifiée, puis checklist + barre 4 couleurs
// pendant le chargement des données. L'écran reste le même du début à la fin.
// La photo du dernier compte connecté est gardée dans le navigateur pour s'afficher
// tout de suite (avant même la réponse de Firebase).
const ORC_LAST_USER_KEY = "orc_last_user";

function _orcLastUser() {
    try { return JSON.parse(localStorage.getItem(ORC_LAST_USER_KEY) || "null"); } catch (_) { return null; }
}
function _orcSaveUser(u) {
    try {
        localStorage.setItem(ORC_LAST_USER_KEY, JSON.stringify({
            name: u.displayName || "", email: u.email || "", photo: u.photoURL || ""
        }));
    } catch (_) {}
}
function _orcInitials(name, email) {
    return String(name || email || "?").trim().split(/\s+/).filter(Boolean)
        .map(p => p[0].toUpperCase()).slice(0, 2).join("") || "?";
}
function _orcEsc(s) {
    return String(s || "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}
function _orcAvatarHTML(name, email, photo) {
    const ini = _orcEsc(_orcInitials(name, email));
    if (photo) {
        return `<img class="orc-v-photo" src="${_orcEsc(photo)}" alt="" referrerpolicy="no-referrer"
                    onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'orc-v-ini',textContent:'${ini}'}))"/>`;
    }
    if (name || email) return `<div class="orc-v-ini">${ini}</div>`;
    // Aucun compte connu : silhouette générique
    return `<div class="orc-v-ini orc-v-anon"><svg viewBox="0 0 24 24" width="40" height="40" fill="currentColor" aria-hidden="true">
        <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0 2c-4 0-8 2-8 5v1h16v-1c0-3-4-5-8-5z"/></svg></div>`;
}

function _orcVerifyCSS() {
    if (document.getElementById("orc-verify-css")) return;
    const st = document.createElement("style");
    st.id = "orc-verify-css";
    st.textContent = `
    #app-auth-spinner .orc-v {
        position: fixed; inset: 0; z-index: 100000; background: #fff;
        display: flex; align-items: center; justify-content: center;
        font-family: "Google Sans", Roboto, "Segoe UI", Arial, sans-serif; transition: opacity .35s ease;
    }
    [data-theme="dark"] #app-auth-spinner .orc-v { background: #1f1f1f; }
    #app-auth-spinner.out .orc-v { opacity: 0; pointer-events: none; }
    #app-auth-spinner .orc-v-box { display: flex; flex-direction: column; align-items: center; text-align: center; }
    #app-auth-spinner .orc-v-brand { display: flex; align-items: center; gap: 8px; margin-bottom: 30px;
        font-size: 15px; font-weight: 500; letter-spacing: 1.5px; color: #1f1f1f; }
    [data-theme="dark"] #app-auth-spinner .orc-v-brand { color: #e3e3e3; }
    #app-auth-spinner .orc-v-brand svg { color: #1f1f1f; }
    [data-theme="dark"] #app-auth-spinner .orc-v-brand svg { color: #e3e3e3; }

    /* Avatar + anneau */
    #app-auth-spinner .orc-v-av { position: relative; width: 104px; height: 104px; }
    #app-auth-spinner .orc-v-photo, #app-auth-spinner .orc-v-ini {
        position: absolute; inset: 12px; width: 80px; height: 80px; border-radius: 50%; object-fit: cover;
    }
    #app-auth-spinner .orc-v-ini { display: flex; align-items: center; justify-content: center;
        background: #1a73e8; color: #fff; font-size: 30px; font-weight: 500; }
    #app-auth-spinner .orc-v-anon { background: #e8eaed; color: #9aa0a6; }
    #app-auth-spinner .orc-v-ring { position: absolute; inset: 0; width: 104px; height: 104px; display: block;
        animation: gl-rot 1.4s linear infinite; transition: opacity .3s ease; }
    #app-auth-spinner .orc-v-ring circle { fill: none; stroke-width: 2.6; stroke-linecap: round; stroke-dasharray: 1, 200;
        animation: gl-dash 1.4s ease-in-out infinite, gl-col 5.6s ease-in-out infinite; }

    /* Badge bleu « vérifié » */
    #app-auth-spinner .orc-v-badge {
        position: absolute; right: 10px; bottom: 10px; width: 28px; height: 28px; border-radius: 50%;
        background: #1a73e8; border: 3px solid #fff; display: flex; align-items: center; justify-content: center;
        transform: scale(0); opacity: 0; transition: transform .35s cubic-bezier(.34,1.56,.64,1), opacity .2s ease;
        box-shadow: 0 1px 3px rgba(60,64,67,.3);
    }
    [data-theme="dark"] #app-auth-spinner .orc-v-badge { border-color: #1f1f1f; }
    #app-auth-spinner.ok .orc-v-badge { transform: scale(1); opacity: 1; }
    #app-auth-spinner.ok .orc-v-ring { opacity: 0; }

    #app-auth-spinner .orc-v-name { margin-top: 18px; font-size: 22px; font-weight: 400; color: #1f1f1f; min-height: 28px; }
    [data-theme="dark"] #app-auth-spinner .orc-v-name { color: #e3e3e3; }
    #app-auth-spinner .orc-v-mail { margin-top: 4px; font-size: 14px; color: #5f6368; min-height: 18px; }
    #app-auth-spinner .aas-label { font-size: inherit; color: inherit; }

    /* Checklist des étapes */
    #app-auth-spinner .orc-v-steps { margin-top: 28px; width: 300px; display: flex; flex-direction: column; gap: 10px; text-align: left; }
    #app-auth-spinner .orc-v-st { display: flex; align-items: flex-start; gap: 10px; font-size: 14px; color: #9aa0a6; transition: color .2s; }
    #app-auth-spinner .orc-v-st .ic { width: 20px; height: 20px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; }
    #app-auth-spinner .orc-v-st .ic svg { display: none; }
    #app-auth-spinner .orc-v-st .ic .i-wait { display: block; }
    #app-auth-spinner .orc-v-st.cur { color: #1a73e8; font-weight: 500; }
    #app-auth-spinner .orc-v-st.cur .ic .i-wait { display: none; }
    #app-auth-spinner .orc-v-st.cur .ic .i-cur { display: block; animation: gl-rot 1s linear infinite; }
    #app-auth-spinner .orc-v-st.ok { color: #1f1f1f; }
    [data-theme="dark"] #app-auth-spinner .orc-v-st.ok { color: #e3e3e3; }
    #app-auth-spinner .orc-v-st.ok .ic .i-wait { display: none; }
    #app-auth-spinner .orc-v-st.ok .ic .i-ok { display: block; }
    #app-auth-spinner .orc-v-st .sub { display: block; font-size: 12px; font-weight: 400; color: #80868b; margin-top: 2px; }
    #app-auth-spinner .orc-v-st:not(.cur) .sub { display: none; }

    /* Barre de chargement : visible seulement pendant le chargement des données */
    #app-auth-spinner .orc-v-load { margin-top: 24px; width: 300px; opacity: 0; transition: opacity .25s ease; }
    #app-auth-spinner.loading .orc-v-load { opacity: 1; }
    #app-auth-spinner .orc-v-bar { height: 4px; border-radius: 2px; background: #e8eaed; overflow: hidden; }
    [data-theme="dark"] #app-auth-spinner .orc-v-bar { background: #3c4043; }
    #app-auth-spinner #gl-fill { height: 100%; width: 0; transition: width .3s ease;
        background: linear-gradient(90deg, #4285F4 0 25%, #EA4335 25% 50%, #FBBC05 50% 75%, #34A853 75% 100%) 0 0 / 300px 100% no-repeat; }
    #app-auth-spinner .orc-v-pct { margin-top: 8px; font-size: 12px; color: #80868b; text-align: center; }
    `;
    document.head.appendChild(st);
}

function showAppSpinner() {
    if (document.getElementById("app-auth-spinner")) return;
    if (typeof _injectLoaderCSS === "function") _injectLoaderCSS();   // animations gl-rot / gl-dash / gl-col
    _orcVerifyCSS();
    const last = _orcLastUser() || {};
    const s = document.createElement("div");
    s.id = "app-auth-spinner";
    s.dataset.photo = last.photo || "";
    s.innerHTML = `
    <div class="orc-v" role="status" aria-live="polite">
        <div class="orc-v-box">
            <div class="orc-v-brand">
                <svg width="26" height="26" viewBox="0 0 48 48" aria-hidden="true"><g fill="none" stroke-width="6" stroke-linecap="round">
                    <path d="M24 6 A18 18 0 0 1 42 24" stroke="#4285F4"/><path d="M42 24 A18 18 0 0 1 24 42" stroke="#EA4335"/>
                    <path d="M24 42 A18 18 0 0 1 6 24" stroke="#FBBC05"/><path d="M6 24 A18 18 0 0 1 24 6" stroke="#34A853"/></g>
                    <path d="M17 31 L31 17" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><circle cx="31.5" cy="16.5" r="2.6" fill="currentColor"/></svg>
                ORCHESTRA
            </div>
            <div class="orc-v-av">
                <span class="orc-v-pic">${_orcAvatarHTML(last.name, last.email, last.photo)}</span>
                <svg class="orc-v-ring aas-spinner" viewBox="0 0 104 104" aria-hidden="true"><circle cx="52" cy="52" r="49"></circle></svg>
                <span class="orc-v-badge" title="Session vérifiée">
                    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>
                </span>
            </div>
            <div class="orc-v-name">${_orcEsc(last.name || "")}</div>
            <div class="orc-v-mail">${_orcEsc(last.email || "")}</div>
            <div class="orc-v-steps">
                <div class="orc-v-st cur" data-step="1"><span class="ic">
                            <svg class="i-wait" viewBox="0 0 24 24" width="18" height="18"><circle cx="12" cy="12" r="9" fill="none" stroke="#dadce0" stroke-width="2"/></svg>
                            <svg class="i-cur" viewBox="0 0 24 24" width="18" height="18"><circle cx="12" cy="12" r="9" fill="none" stroke="#d3e3fd" stroke-width="2.4"/><path d="M12 3a9 9 0 0 1 9 9" fill="none" stroke="#1a73e8" stroke-width="2.4" stroke-linecap="round"/></svg>
                            <svg class="i-ok" viewBox="0 0 24 24" width="18" height="18"><circle cx="12" cy="12" r="10" fill="#1a73e8"/><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
                        </span><span class="aas-label">Vérification de la session…</span></div>
                <div class="orc-v-st" data-step="2"><span class="ic">
                            <svg class="i-wait" viewBox="0 0 24 24" width="18" height="18"><circle cx="12" cy="12" r="9" fill="none" stroke="#dadce0" stroke-width="2"/></svg>
                            <svg class="i-cur" viewBox="0 0 24 24" width="18" height="18"><circle cx="12" cy="12" r="9" fill="none" stroke="#d3e3fd" stroke-width="2.4"/><path d="M12 3a9 9 0 0 1 9 9" fill="none" stroke="#1a73e8" stroke-width="2.4" stroke-linecap="round"/></svg>
                            <svg class="i-ok" viewBox="0 0 24 24" width="18" height="18"><circle cx="12" cy="12" r="10" fill="#1a73e8"/><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
                        </span><span>Chargement des styles et commandes<span class="sub" id="progress-step-text"></span></span></div>
                <div class="orc-v-st" data-step="3"><span class="ic">
                            <svg class="i-wait" viewBox="0 0 24 24" width="18" height="18"><circle cx="12" cy="12" r="9" fill="none" stroke="#dadce0" stroke-width="2"/></svg>
                            <svg class="i-cur" viewBox="0 0 24 24" width="18" height="18"><circle cx="12" cy="12" r="9" fill="none" stroke="#d3e3fd" stroke-width="2.4"/><path d="M12 3a9 9 0 0 1 9 9" fill="none" stroke="#1a73e8" stroke-width="2.4" stroke-linecap="round"/></svg>
                            <svg class="i-ok" viewBox="0 0 24 24" width="18" height="18"><circle cx="12" cy="12" r="10" fill="#1a73e8"/><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
                        </span><span>Préparation du tableau de bord</span></div>
            </div>
            <div class="orc-v-load">
                <div class="orc-v-bar"><div id="gl-fill"></div></div>
                <div class="orc-v-pct" id="progress-percentage">0%</div>
            </div>
        </div>
    </div>`;
    document.body.appendChild(s);
}

// Étapes de la checklist : 1 = session, 2 = données, 3 = tableau de bord
function _orcSetStep(n) {
    const s = document.getElementById("app-auth-spinner");
    if (!s) return;
    s.querySelectorAll(".orc-v-st").forEach(el => {
        const k = +el.dataset.step;
        el.classList.toggle("ok", k < n);
        el.classList.toggle("cur", k === n);
    });
}
function _orcSteps(pct) {
    const s = document.getElementById("app-auth-spinner");
    if (!s || !s.dataset.loading) return;
    _orcSetStep(pct >= 100 ? 4 : pct >= 85 ? 3 : 2);
}
function _orcCloseVerify(delay) {
    const s = document.getElementById("app-auth-spinner");
    if (!s || s.classList.contains("out")) return;
    setTimeout(() => {
        s.classList.add("out");
        setTimeout(() => s.remove(), 400);
    }, delay || 0);
}

// Session vérifiée : vraie photo + badge bleu ✓, étape 1 cochée.
// L'écran reste affiché pour le chargement des données (showDashboardLoading).
// Si aucun chargement ne suit (ex. configuration à faire, erreur), il se ferme seul.
function hideAppSpinner() {
    const s = document.getElementById("app-auth-spinner");
    if (!s || s.dataset.verified) return;
    const u = window.currentUser;
    if (!u) { s.remove(); return; }
    s.dataset.verified = "1";

    // Afficher la vraie photo du compte si elle diffère de celle gardée en mémoire
    const pic = s.querySelector(".orc-v-pic");
    if (pic && (u.photoURL || "") !== (s.dataset.photo || "")) {
        pic.innerHTML = _orcAvatarHTML(u.displayName, u.email, u.photoURL);
    }
    _orcSaveUser(u);
    const nm = s.querySelector(".orc-v-name"); if (nm) nm.textContent = u.displayName || "";
    const ml = s.querySelector(".orc-v-mail"); if (ml) ml.textContent = u.email || "";
    const lb = s.querySelector(".aas-label"); if (lb) lb.textContent = "Session vérifiée";

    s.classList.add("ok");
    _orcSetStep(2);
    setTimeout(() => { if (!s.dataset.loading) _orcCloseVerify(0); }, 1500);
}
// ─── Badge utilisateur dans le header ────────────────────────
function renderUserBadge() {
    hideAppSpinner();
    const u = window.currentUser;
    if (!u) return;

    // Retirer badge précédent si rechargement
    const existing = document.getElementById("user-badge");
    if (existing) existing.remove();

    const initials = (u.displayName || u.email || "?")
        .trim().split(" ")
        .filter(Boolean)
        .map(p => p[0].toUpperCase())
        .slice(0, 2).join("");

    const badge = document.createElement("div");
    badge.id = "user-badge";
    badge.className = "user-badge";
    badge.title = `${u.displayName || ""}\n${u.email}`;
    badge.onclick = openUserSettings;
    badge.innerHTML = u.photoURL
        ? `<img class="user-badge-photo" src="${u.photoURL}" alt="" data-name="${_orcEsc(u.displayName || u.email || "")}" referrerpolicy="no-referrer"/>`
        : `<div class="user-badge-initials">${initials}</div>`;

    // Insérer dans header-right avant le premier bouton
    const headerRight = document.querySelector(".header-right");
    if (headerRight) headerRight.prepend(badge);
}

// ─── Modal Paramètres Utilisateur ────────────────────────────
function openUserSettings() {
    let modal = document.getElementById("user-settings-modal");
    if (!modal) {
        modal = document.createElement("div");
        modal.id = "user-settings-modal";
        modal.className = "usm-overlay";
        modal.innerHTML = `
        <div class="usm-backdrop" onclick="closeUserSettings()"></div>
        <div class="usm-panel">
            <div class="usm-header">
                <div class="usm-title">Mon compte</div>
                <button class="usm-close" onclick="closeUserSettings()">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="15" height="15"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
                </button>
            </div>
            <div class="usm-body">
                <!-- Profil -->
                <div class="usm-profile">
                    <div id="usm-avatar"></div>
                    <div>
                        <div class="usm-name"  id="usm-name"></div>
                        <div class="usm-email" id="usm-email"></div>
                    </div>
                </div>

                <!-- GAS URL -->
                <div class="usm-section">
                    <div class="usm-section-title">Google Apps Script URL</div>
                    <div class="usm-section-desc">Modifiez cette URL pour connecter une autre source de données.</div>
                    <input class="usm-input" id="usm-gas-input" type="url"
                        placeholder="https://script.google.com/macros/s/…/exec"/>
                    <button class="usm-btn-save" onclick="saveNewGasUrl()">
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="13" height="13"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M5 13l4 4L19 7"/></svg>
                        Enregistrer et recharger
                    </button>
                </div>

                <!-- Déconnexion -->
                <div class="usm-section">
                    <button class="usm-btn-signout" onclick="signOut()">
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="14" height="14"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"/></svg>
                        Se déconnecter
                    </button>
                </div>
            </div>
        </div>`;
        document.body.appendChild(modal);
    }

    // Peupler les infos
    const u = window.currentUser;
    const initials = (u.displayName || u.email || "?").trim().split(" ").filter(Boolean).map(p => p[0].toUpperCase()).slice(0, 2).join("");
    document.getElementById("usm-avatar").innerHTML = u.photoURL
        ? `<img class="usm-photo" src="${u.photoURL}" alt="" data-name="${_orcEsc(u.displayName || u.email || "")}" referrerpolicy="no-referrer"/>`
        : `<div class="usm-initials">${initials}</div>`;
    document.getElementById("usm-name").textContent = u.displayName || "—";
    document.getElementById("usm-email").textContent = u.email || "—";
    document.getElementById("usm-gas-input").value = u.gasUrl || "";

    requestAnimationFrame(() => modal.classList.add("open"));
}

function closeUserSettings() {
    const m = document.getElementById("user-settings-modal");
    if (m) m.classList.remove("open");
}

async function saveNewGasUrl() {
    const input = document.getElementById("usm-gas-input");
    if (!input) return;
    await updateGasUrl(input.value.trim());
    closeUserSettings();
}

// ═══════════════════════════════════════════════════════════════
// ─── FEATURE 1 : DÉTECTION DOUBLONS (même Style+Color dans même menu) ──
// ═══════════════════════════════════════════════════════════════

function collectDuplicates() {
    const duplicates = [];

    // Menus à scanner : tous sauf ordering (color normale = plusieurs lignes)
    const sheetsToScan = Object.keys(SHEET_CONFIG).filter(k => k !== "ordering");

    sheetsToScan.forEach(sheetKey => {
        const cfg = SHEET_CONFIG[sheetKey];
        const rows = state.data[sheetKey] || [];
        if (!rows.length) return;

        // Détecter les colonnes Style et Color dans ce menu
        const styleCols = ["Style", "style", "ref", "Ref", "reference", "Reference", "article", "Article"];
        const colorCols = ["Color", "color", "Colour", "colour", "GMT Color", "gmt color", "coloris", "Coloris", "shade", "Shade"];

        const getVal = (r, candidates) => {
            for (const c of candidates) { if (r[c] && String(r[c]).trim()) return String(r[c]).trim(); }
            // Also check SHEET_CONFIG cols
            if (cfg.cols) {
                const col = cfg.cols.find(c => candidates.map(x => x.toLowerCase()).includes(c.label.toLowerCase()));
                if (col && r[col.key] && String(r[col.key]).trim()) return String(r[col.key]).trim();
            }
            return null;
        };

        const seen = {};
        rows.forEach(r => {
            const style = getVal(r, styleCols);
            const color = getVal(r, colorCols);
            if (!style) return;
            const key = color ? `${style}||${color}` : style;
            if (!seen[key]) { seen[key] = []; }
            seen[key].push(r);
        });

        Object.entries(seen).forEach(([key, dupes]) => {
            if (dupes.length < 2) return;
            const [style, color] = key.split("||");
            duplicates.push({
                sheet: sheetKey,
                sheetLabel: cfg.label || sheetKey,
                style, color: color || null,
                count: dupes.length,
                rows: dupes
            });
        });
    });

    return duplicates;
}

function openDuplicatesPanel() {
    let overlay = document.getElementById("duplicates-overlay");
    if (!overlay) {
        overlay = document.createElement("div");
        overlay.id = "duplicates-overlay";
        overlay.className = "modal-overlay";
        overlay.innerHTML = `
        <div class="modal" style="max-width:680px">
            <div class="modal-header">
                <div>
                    <div class="modal-title">🔍 Détection de Doublons</div>
                    <div class="modal-subtitle" id="dup-subtitle">Même Style + Color dans le même menu</div>
                </div>
                <button class="btn-close" onclick="closeDuplicatesPanel()">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
                </button>
            </div>
            <div class="modal-body" id="dup-body" style="max-height:60vh;overflow-y:auto;padding:1rem 1.5rem;"></div>
        </div>`;
        document.body.appendChild(overlay);
    }
    renderDuplicatesBody();
    overlay.classList.add("open");
}

function closeDuplicatesPanel() {
    const o = document.getElementById("duplicates-overlay");
    if (o) o.classList.remove("open");
}

function renderDuplicatesBody() {
    const dupes = collectDuplicates();
    const subtitle = document.getElementById("dup-subtitle");
    const body = document.getElementById("dup-body");
    if (!dupes.length) {
        if (subtitle) subtitle.textContent = "Aucun doublon détecté ✓";
        body.innerHTML = `<div style="text-align:center;padding:2.5rem;color:var(--text-muted);">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="36" height="36" style="margin:0 auto 1rem;display:block;opacity:.4"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
            <p>Aucun doublon détecté — tous les styles sont uniques.</p></div>`;
        return;
    }
    if (subtitle) subtitle.textContent = `${dupes.length} doublon${dupes.length > 1 ? "s" : ""} détecté${dupes.length > 1 ? "s" : ""}`;

    body.innerHTML = dupes.map(d => `
    <div style="background:var(--surface-2,#f8f9fa);border:1px solid var(--border);border-radius:10px;padding:1rem 1.2rem;margin-bottom:.8rem;">
        <div style="display:flex;align-items:center;gap:.6rem;margin-bottom:.6rem;">
            <span style="background:#ef44441a;color:#ef4444;font-size:.7rem;font-weight:700;padding:2px 8px;border-radius:20px;">DOUBLON ×${d.count}</span>
            <strong style="font-size:.9rem;">${esc(d.style)}${d.color ? " — " + esc(d.color) : ""}</strong>
            <span style="font-size:.75rem;color:var(--text-muted);margin-left:auto;">📂 ${esc(d.sheetLabel)}</span>
        </div>
        <div style="display:flex;flex-direction:column;gap:.3rem;">
            ${d.rows.map((r, i) => {
        const cols = (SHEET_CONFIG[d.sheet]?.cols || []).filter(c => !["Style", "Color", "Colour", "style", "color"].includes(c.key));
        const preview = cols.slice(0, 4).map(c => r[c.key] ? `<span style="color:var(--text-muted);font-size:.73rem;">${esc(c.label)}: <strong style="color:var(--text-primary,#1a1a2e)">${esc(String(r[c.key]).slice(0, 20))}</strong></span>` : "").filter(Boolean).join(" · ");
        return `<div style="background:var(--surface,#fff);border:1px solid var(--border);border-radius:6px;padding:.5rem .8rem;font-size:.8rem;">
                    <span style="color:var(--text-muted);font-size:.7rem;">Ligne ${r._rowIndex}</span>
                    ${preview ? " · " + preview : ""}
                    <button onclick="closeDuplicatesPanel();navigateToRow('${d.sheet}',${r._rowIndex})" style="float:right;background:none;border:none;cursor:pointer;color:var(--primary,#6366f1);font-size:.72rem;font-weight:600;">Voir →</button>
                </div>`;
    }).join("")}
        </div>
    </div>`).join("");
}


// ═══════════════════════════════════════════════════════════════
// ─── FEATURE 2 : BLOCAGES EN CASCADE ──────────────────────────
// ═══════════════════════════════════════════════════════════════

function collectCascadeBlocks() {
    const blocks = [];
    const allStyles = [...new Set([
        ...(state.data.details || []).map(r => r.Style),
        ...(state.data.sample || []).map(r => r.Style),
        ...(state.data.ordering || []).map(r => r.Style),
    ].filter(Boolean))];

    allStyles.forEach(style => {
        const issues = [];

        // Ordering confirmée pour ce style ?
        const orders = (state.data.ordering || []).filter(r => r.Style === style && r.Status === "Confirmed");
        const hasActiveOrder = orders.length > 0;

        // Sample rejetée ou non approuvée + ordering active
        const samplesNotApproved = (state.data.sample || []).filter(r =>
            r.Style === style && r.Approval !== "Approved"
            && (r["Sending Date"] && String(r["Sending Date"]).trim())
        );
        if (hasActiveOrder && samplesNotApproved.length) {
            issues.push({
                type: "sample_block",
                icon: "🧵",
                label: "Sample non approuvée",
                detail: `${samplesNotApproved.length} sample(s) envoyée(s) sans approval — commande(s) confirmée(s) en attente`,
                urgency: "high"
            });
        }

        // Custom menus : fabric/lab en attente + ordering active
        Object.keys(SHEET_CONFIG).filter(k => SHEET_CONFIG[k].custom).forEach(key => {
            const cfg = SHEET_CONFIG[key];
            const det = detectCustomCols(cfg.cols, cfg.label);
            const menuRows = (state.data[key] || []).filter(r => {
                const styleVal = det.style ? r[det.style] : (r.Style || r.style || r.Ref || r.ref);
                return styleVal && String(styleVal).trim() === style;
            });

            menuRows.forEach(r => {
                const approved = det.approval && isApproved(r[det.approval]);
                const hasSending = det.sendingDate && !!(r[det.sendingDate] && String(r[det.sendingDate]).trim());
                const hasLaunch = det.launchDate && !!(r[det.launchDate] && String(r[det.launchDate]).trim());
                const hasReadyDate = det.readyDate && !!(r[det.readyDate] && String(r[det.readyDate]).trim());

                if (!approved && hasActiveOrder) {
                    const pending = hasSending ? "envoyé sans approval"
                        : hasLaunch && !hasReadyDate ? "test en cours sans résultat"
                            : "en cours sans clôture";
                    issues.push({
                        type: "custom_block",
                        icon: "⚗️",
                        label: `${cfg.label} — ${pending}`,
                        detail: `${cfg.label} non clôturé — commande confirmée bloquée potentiellement`,
                        urgency: "mid",
                        sheet: key, rowIndex: r._rowIndex
                    });
                }
            });
        });

        // Ordering late/at-risk + sample pas encore approuvée
        const lateOrders = orders.filter(r => {
            const t = computeDeliveryTrack(r);
            return t.cls === "track-late" || t.cls === "track-atrisk";
        });
        const pendingSamples = (state.data.sample || []).filter(r =>
            r.Style === style && r.Approval !== "Approved"
        );
        if (lateOrders.length && pendingSamples.length) {
            issues.push({
                type: "timing_risk",
                icon: "⏰",
                label: "Timing critique",
                detail: `${lateOrders.length} commande(s) en retard/risque + ${pendingSamples.length} sample(s) pas encore approuvée(s)`,
                urgency: "high"
            });
        }

        if (issues.length) {
            const orderInfo = orders[0] || {};
            blocks.push({
                style,
                client: orderInfo.Client || (state.data.details || []).find(r => r.Style === style)?.Client || "",
                issues,
                maxUrgency: issues.some(i => i.urgency === "high") ? "high" : "mid"
            });
        }
    });

    return blocks;
}



// ═══════════════════════════════════════════════════════════════
// ─── FEATURE 3 : TIMELINE MULTI-MENUS PAR STYLE (Dashboard) ───
// ═══════════════════════════════════════════════════════════════

function buildStyleTimeline() {
    // Collecter tous les styles connus
    const allStyles = [...new Set([
        ...(state.data.details || []).map(r => r.Style),
        ...(state.data.sample || []).map(r => r.Style),
        ...(state.data.ordering || []).map(r => r.Style),
        ...Object.keys(SHEET_CONFIG).filter(k => SHEET_CONFIG[k].custom).flatMap(k => {
            const det = detectCustomCols(SHEET_CONFIG[k].cols, SHEET_CONFIG[k].label);
            return (state.data[k] || []).map(r => det.style ? r[det.style] : r.Style).filter(Boolean);
        })
    ].filter(Boolean))].sort();

    return allStyles.map(style => {
        const detail = (state.data.details || []).find(r => r.Style === style);
        const client = detail?.Client || "";
        const desc = detail?.StyleDescription || detail?.Description || "";
        const stages = [];

        // ── Sample
        const samples = (state.data.sample || []).filter(r => r.Style === style);
        if (samples.length) {
            const allApproved = samples.every(r => r.Approval === "Approved");
            const anyRejected = samples.some(r => r.Approval === "Rejected");
            const anySent = samples.some(r => r["Sending Date"] && String(r["Sending Date"]).trim());
            const status = allApproved ? "done" : anyRejected ? "blocked" : anySent ? "waiting" : "inprogress";
            stages.push({
                label: "Sample", icon: "🧵", status, count: samples.length,
                detail: allApproved ? `${samples.length} approuvée(s)` : anyRejected ? "Rejetée" : anySent ? "En attente approval" : "En cours"
            });
        }

        // ── Custom menus
        Object.keys(SHEET_CONFIG).filter(k => SHEET_CONFIG[k].custom).forEach(key => {
            const cfg = SHEET_CONFIG[key];
            const det = detectCustomCols(cfg.cols, cfg.label);
            const rows = (state.data[key] || []).filter(r => {
                const sv = det.style ? r[det.style] : (r.Style || r.style || r.Ref || r.ref);
                return sv && String(sv).trim() === style;
            });
            if (!rows.length) return;
            const allApproved = rows.every(r => det.approval && isApproved(r[det.approval]));
            const anySent = rows.some(r => det.sendingDate && r[det.sendingDate] && String(r[det.sendingDate]).trim());
            const anyLaunched = rows.some(r => det.launchDate && r[det.launchDate] && String(r[det.launchDate]).trim());
            const anyReady = rows.some(r => det.readyDate && r[det.readyDate] && String(r[det.readyDate]).trim());
            const status = allApproved ? "done"
                : (anySent || anyLaunched) && !anyReady ? "waiting"
                    : anySent || anyLaunched ? "inprogress" : "pending";
            const icon = det.isFabricAnalysis ? "🧪" : "🎨";
            stages.push({
                label: cfg.label, icon, status,
                detail: allApproved ? "Approuvé" : anySent || anyLaunched ? anyReady ? "Résultat reçu" : "En attente résultat" : "En cours"
            });
        });

        // ── Ordering
        const orders = (state.data.ordering || []).filter(r => r.Style === style && r.Status !== "Cancelled");
        if (orders.length) {
            const allDelivered = orders.every(r => r["Delivery Status"] === "Delivered");
            const anyLate = orders.some(r => computeDeliveryTrack(r).cls === "track-late");
            const anyRisk = orders.some(r => computeDeliveryTrack(r).cls === "track-atrisk");
            const status = allDelivered ? "done" : anyLate ? "blocked" : anyRisk ? "waiting" : "inprogress";
            stages.push({
                label: "Ordering", icon: "📦", status, count: orders.length,
                detail: allDelivered ? "Livré" : anyLate ? "En retard" : anyRisk ? "À risque" : `${orders.length} commande(s)`
            });
        }

        return { style, client, desc, stages };
    }).filter(s => s.stages.length > 0);
}

function renderStyleTimelineSection() {
    const data = buildStyleTimeline();
    if (!data.length) return '<p style="color:var(--text-muted);padding:1rem 0;">Aucune donnée de style disponible.</p>';

    const STATUS_CFG = {
        done: { color: "#10b981", bg: "#10b9811a", label: "✓" },
        waiting: { color: "#f59e0b", bg: "#f59e0b1a", label: "⏳" },
        inprogress: { color: "#6366f1", bg: "#6366f11a", label: "◉" },
        blocked: { color: "#ef4444", bg: "#ef44441a", label: "✗" },
        pending: { color: "#94a3b8", bg: "#94a3b81a", label: "○" },
    };

    return data.map(s => {
        const stagesHtml = s.stages.map((stage, i) => {
            const cfg = STATUS_CFG[stage.status] || STATUS_CFG.pending;
            const connector = i < s.stages.length - 1
                ? `<div style="flex:1;height:2px;background:linear-gradient(90deg,${cfg.color}66,${STATUS_CFG[s.stages[i + 1]?.status || 'pending'].color}33);margin:0 2px;align-self:center;min-width:12px;"></div>`
                : "";
            return `<div style="display:flex;align-items:center;">
                <div style="display:flex;flex-direction:column;align-items:center;gap:3px;min-width:64px;max-width:80px;">
                    <div style="width:32px;height:32px;border-radius:50%;background:${cfg.bg};border:2px solid ${cfg.color};display:flex;align-items:center;justify-content:center;font-size:.85rem;cursor:default;" title="${esc(stage.label)} — ${esc(stage.detail)}">${stage.icon}</div>
                    <span style="font-size:.62rem;font-weight:600;color:${cfg.color};text-transform:uppercase;letter-spacing:.3px;text-align:center;line-height:1.2;">${esc(stage.label)}</span>
                    <span style="font-size:.6rem;color:var(--text-muted);text-align:center;line-height:1.2;">${esc(stage.detail)}</span>
                </div>
                ${connector}
            </div>`;
        }).join("");

        // Statut global
        const hasBlocked = s.stages.some(st => st.status === "blocked");
        const hasWaiting = s.stages.some(st => st.status === "waiting");
        const allDone = s.stages.every(st => st.status === "done");
        const globalColor = allDone ? "#10b981" : hasBlocked ? "#ef4444" : hasWaiting ? "#f59e0b" : "#6366f1";
        const globalLabel = allDone ? "Complet" : hasBlocked ? "Bloqué" : hasWaiting ? "En attente" : "En cours";

        return `<div style="background:var(--surface,#fff);border:1px solid var(--border);border-radius:12px;padding:1rem 1.2rem;margin-bottom:.7rem;">
            <div style="display:flex;align-items:center;gap:.6rem;margin-bottom:.8rem;">
                <strong style="font-size:.88rem;">${esc(s.style)}</strong>
                ${s.client ? `<span class="client-badge" style="font-size:.65rem;">${esc(s.client)}</span>` : ""}
                ${s.desc ? `<span style="font-size:.75rem;color:var(--text-muted);flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(s.desc)}</span>` : ""}
                <span style="margin-left:auto;font-size:.68rem;font-weight:700;color:${globalColor};background:${globalColor}1a;padding:2px 8px;border-radius:20px;white-space:nowrap;">${globalLabel}</span>
            </div>
            <div style="display:flex;align-items:flex-start;overflow-x:auto;padding-bottom:4px;">${stagesHtml}</div>
        </div>`;
    }).join("");
}

// ── Styles à Risque ───────────────────────────────────────────
function collectAtRiskStyles() {
    const safeDiff = v => { if (!v) return null; const d = _daysDiff(v); return isNaN(d) ? null : d; };

    const allStyles = [...new Set([
        ...(state.data.details || []).map(r => r.Style),
        ...(state.data.sample || []).map(r => r.Style),
        ...(state.data.ordering || []).map(r => r.Style),
    ].filter(Boolean))];

    const results = [];
    allStyles.forEach(style => {
        const flags = []; let score = 0;
        const detail = (state.data.details || []).find(r => r.Style === style);
        const client = detail?.Client || (state.data.ordering || []).find(r => r.Style === style)?.Client || "";
        const desc = detail?.StyleDescription || detail?.Description || "";

        const psdDiff = safeDiff(detail?.PSD);
        if (psdDiff !== null) {
            if (psdDiff < 0) { flags.push({ icon: "📅", label: `PSD dépassée de ${Math.abs(psdDiff)}j (${_fmtDate(detail.PSD)})`, urgency: "high" }); score += 2; }
            else if (psdDiff <= 7) { flags.push({ icon: "📅", label: `PSD dans ${psdDiff}j (${_fmtDate(detail.PSD)})`, urgency: psdDiff <= 3 ? "high" : "mid" }); score += 1; }
        }

        const exftyDiff = safeDiff(detail?.["Possible etd"] ?? detail?.["Possible Vsl date"]);
        if (exftyDiff !== null) {
            if (exftyDiff < 0) { flags.push({ icon: "🚢", label: `Ex-Fty dépassée de ${Math.abs(exftyDiff)}j (${_fmtDate(detail.ExFty)})`, urgency: "high" }); score += 2; }
            else if (exftyDiff <= 14) { flags.push({ icon: "🚢", label: `Ex-Fty dans ${exftyDiff}j (${_fmtDate(detail.ExFty)})`, urgency: exftyDiff <= 7 ? "high" : "mid" }); score += 1; }
        }

        const activeOrders = (state.data.ordering || []).filter(r => r.Style === style && !_isRowCompleted(r));
        if (activeOrders.length) { flags.push({ icon: "📦", label: `${activeOrders.length} commande${activeOrders.length > 1 ? "s" : ""} confirmée${activeOrders.length > 1 ? "s" : ""} non livrée${activeOrders.length > 1 ? "s" : ""}`, urgency: "mid" }); score += 1; }

        const pendingSamples = (state.data.sample || []).filter(r => r.Style === style && !_isRowCompleted(r) && isSent(r["Sending Date"]));
        if (pendingSamples.length) { flags.push({ icon: "🧵", label: `${pendingSamples.length} sample${pendingSamples.length > 1 ? "s" : ""} envoyée${pendingSamples.length > 1 ? "s" : ""} sans approval`, urgency: "mid" }); score += 1; }

        if (flags.length >= 2) results.push({ style, client, desc, flags, score, maxUrgency: flags.some(f => f.urgency === "high") ? "high" : "mid" });
    });
    return results.sort((a, b) => b.score - a.score);
}

function renderAtRiskSection(risks) {
    if (!risks || !risks.length) return `<div style="text-align:center;padding:1.2rem;color:var(--text-muted);font-size:.8rem;">
        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="20" height="20" style="display:block;margin:0 auto .4rem;opacity:.4"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
        Aucun style à risque détecté</div>`;
    return risks.map(r => {
        const urgColor = r.maxUrgency === "high" ? "#ef4444" : "#f59e0b";
        const scoreBg = r.score >= 4 ? "#fee2e2" : r.score >= 2 ? "#fef3c7" : "#f1f5f9";
        const scoreColor = r.score >= 4 ? "#b91c1c" : r.score >= 2 ? "#92400e" : "#475569";
        return `<div style="border-left:3px solid ${urgColor};background:${r.maxUrgency === "high" ? "#fff0f0" : "#fffbeb"};border-top:0.5px solid ${urgColor}33;border-right:0.5px solid ${urgColor}33;border-bottom:0.5px solid ${urgColor}33;border-radius:0 8px 8px 0;padding:.7rem 1rem;margin-bottom:.5rem;">
            <div style="display:flex;align-items:center;gap:.5rem;margin-bottom:.35rem;flex-wrap:wrap;">
                <strong style="font-size:.85rem;">${esc(r.style)}</strong>
                ${r.client ? `<span class="client-badge" style="font-size:.62rem;">${esc(r.client)}</span>` : ""}
                ${r.desc ? `<span style="font-size:.72rem;color:var(--text-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:150px;">${esc(r.desc)}</span>` : ""}
                <span style="margin-left:auto;font-size:.68rem;font-weight:700;background:${scoreBg};color:${scoreColor};padding:2px 8px;border-radius:20px;">Score ${r.score}</span>
            </div>
            ${r.flags.map(f => `<div style="font-size:.75rem;color:var(--text-secondary,#64748b);line-height:1.6;">${f.icon} ${esc(f.label)}</div>`).join("")}
        </div>`;
    }).join("");
}


let _timelineShowAll = false;
function toggleStyleTimeline() {
    _timelineShowAll = !_timelineShowAll;
    const btn = document.getElementById("btn-toggle-timeline");
    if (btn) btn.textContent = _timelineShowAll ? "Réduire" : "Voir tout";
    _refreshDashboardIntelligence();
}

function _refreshDashboardIntelligence() {
    const tlBody = document.getElementById("style-timeline-body");
    const arBody = document.getElementById("atrisk-body");
    const tlCount = document.getElementById("timeline-style-count");
    const arCount = document.getElementById("atrisk-count");

    if (tlBody) {
        const allData = buildStyleTimeline();
        if (tlCount) tlCount.textContent = `${allData.length} style${allData.length > 1 ? "s" : ""}`;
        const toShow = _timelineShowAll ? allData : allData.slice(0, 5);
        const full = buildStyleTimeline; // re-use but limit
        const html = toShow.length ? toShow.map(s => {
            const STATUS_CFG = {
                done: { color: "#10b981", bg: "#10b9811a" },
                waiting: { color: "#f59e0b", bg: "#f59e0b1a" },
                inprogress: { color: "#6366f1", bg: "#6366f11a" },
                blocked: { color: "#ef4444", bg: "#ef44441a" },
                pending: { color: "#94a3b8", bg: "#94a3b81a" },
            };
            const stagesHtml = s.stages.map((stage, i) => {
                const cfg = STATUS_CFG[stage.status] || STATUS_CFG.pending;
                const nextCfg = STATUS_CFG[s.stages[i + 1]?.status || "pending"] || STATUS_CFG.pending;
                const connector = i < s.stages.length - 1
                    ? `<div style="flex:1;height:2px;background:linear-gradient(90deg,${cfg.color}88,${nextCfg.color}44);margin:0 2px;align-self:20px;min-width:10px;margin-top:15px;"></div>`
                    : "";
                return `<div style="display:flex;align-items:flex-start;">
                    <div style="display:flex;flex-direction:column;align-items:center;gap:2px;min-width:60px;max-width:76px;">
                        <div style="width:30px;height:30px;border-radius:50%;background:${cfg.bg};border:2px solid ${cfg.color};display:flex;align-items:center;justify-content:center;font-size:.8rem;" title="${esc(stage.label)} — ${esc(stage.detail)}">${stage.icon}</div>
                        <span style="font-size:.6rem;font-weight:600;color:${cfg.color};text-align:center;line-height:1.2;">${esc(stage.label)}</span>
                        <span style="font-size:.58rem;color:var(--text-muted);text-align:center;line-height:1.2;">${esc(stage.detail)}</span>
                    </div>${connector}
                </div>`;
            }).join("");

            const hasBlocked = s.stages.some(st => st.status === "blocked");
            const hasWaiting = s.stages.some(st => st.status === "waiting");
            const allDone = s.stages.every(st => st.status === "done");
            const gc = allDone ? "#10b981" : hasBlocked ? "#ef4444" : hasWaiting ? "#f59e0b" : "#6366f1";
            const gl = allDone ? "Complet" : hasBlocked ? "Bloqué" : hasWaiting ? "En attente" : "En cours";

            return `<div style="background:var(--surface,#fff);border:1px solid var(--border);border-radius:10px;padding:.9rem 1.1rem;margin-bottom:.6rem;">
                <div style="display:flex;align-items:center;gap:.5rem;margin-bottom:.7rem;flex-wrap:wrap;">
                    <strong style="font-size:.85rem;">${esc(s.style)}</strong>
                    ${s.client ? `<span class="client-badge" style="font-size:.62rem;">${esc(s.client)}</span>` : ""}
                    ${s.desc ? `<span style="font-size:.72rem;color:var(--text-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:180px;">${esc(s.desc)}</span>` : ""}
                    <span style="margin-left:auto;font-size:.65rem;font-weight:700;color:${gc};background:${gc}1a;padding:2px 8px;border-radius:20px;">${gl}</span>
                </div>
                <div style="display:flex;align-items:flex-start;overflow-x:auto;padding-bottom:2px;">${stagesHtml}</div>
            </div>`;
        }).join("") : `<p style="color:var(--text-muted);font-size:.8rem;padding:.5rem 0;">Aucun style avec données multi-menus.</p>`;
        tlBody.innerHTML = html;
        if (!_timelineShowAll && allData.length > 5) {
            tlBody.insertAdjacentHTML("beforeend", `<p style="text-align:center;font-size:.75rem;color:var(--text-muted);margin-top:.4rem;">+${allData.length - 5} styles — cliquez "Voir tout"</p>`);
        }
    }

    if (arBody) {
        const risks = collectAtRiskStyles();
        if (arCount) arCount.textContent = risks.length ? `${risks.length} style${risks.length > 1 ? "s" : ""}` : "Aucun";
        arBody.innerHTML = renderAtRiskSection(risks);
    }
}

// ─── Dashboard Filters ────────────────────────────────────────
let _dbFilterState = { search: "", client: "", saison: "", theme: "" };

function populateDashboardFilters() {
    const details = state.data.details || [];
    const clients = [...new Set(details.map(r => r.Client || r["Coll"] || "").filter(Boolean))].sort();
    const saisons = [...new Set(details.map(r => r["Full Season"] || r["SEASON"] || "").filter(Boolean))].sort();

    const clientSel = document.getElementById("db-client-filter");
    const saisonSel = document.getElementById("db-saison-filter");
    if (!clientSel || !saisonSel) return;

    // Filtre THEME (colonne Theme de Details)
    const themeSel = document.getElementById("db-theme-filter");
    if (themeSel) {
        const themes = [...new Set(details.map(r => String(r["Theme"] || "").trim()).filter(Boolean))].sort();
        const prevTheme = themeSel.value;
        themeSel.innerHTML = '<option value="">Tous les thèmes</option>' +
            themes.map(t => `<option value="${esc(t)}" ${t === prevTheme ? "selected" : ""}>${esc(t)}</option>`).join("");
    }

    const prevClient = clientSel.value;
    const prevSaison = saisonSel.value;

    clientSel.innerHTML = '<option value="">Tous les clients</option>' +
        clients.map(c => `<option value="${esc(c)}" ${c === prevClient ? "selected" : ""}>${esc(c)}</option>`).join("");
    saisonSel.innerHTML = '<option value="">Toutes les saisons</option>' +
        saisons.map(s => `<option value="${esc(s)}" ${s === prevSaison ? "selected" : ""}>${esc(s)}</option>`).join("");
}

function setupDashboardFilters() {
    const searchEl = document.getElementById("db-search");
    const clientEl = document.getElementById("db-client-filter");
    const saisonEl = document.getElementById("db-saison-filter");
    if (!searchEl) return;

    searchEl.addEventListener("input", () => {
        _dbFilterState.search = searchEl.value.toLowerCase().trim();
        applyDashboardFilters();
    });
    clientEl.addEventListener("change", () => {
        _dbFilterState.client = clientEl.value;
        clientEl.classList.toggle("active", !!clientEl.value);
        applyDashboardFilters();
    });
    saisonEl.addEventListener("change", () => {
        _dbFilterState.saison = saisonEl.value;
        saisonEl.classList.toggle("active", !!saisonEl.value);
        applyDashboardFilters();
    });
    const themeEl = document.getElementById("db-theme-filter");
    if (themeEl) themeEl.addEventListener("change", () => {
        _dbFilterState.theme = themeEl.value.trim().toLowerCase();
        themeEl.classList.toggle("active", !!themeEl.value);
        applyDashboardFilters();
    });
}

function resetDashboardFilters() {
    _dbFilterState = { search: "", client: "", saison: "", theme: "" };
    const themeEl = document.getElementById("db-theme-filter");
    if (themeEl) { themeEl.value = ""; themeEl.classList.remove("active"); }
    const searchEl = document.getElementById("db-search");
    const clientEl = document.getElementById("db-client-filter");
    const saisonEl = document.getElementById("db-saison-filter");
    if (searchEl) searchEl.value = "";
    if (clientEl) { clientEl.value = ""; clientEl.classList.remove("active"); }
    if (saisonEl) { saisonEl.value = ""; saisonEl.classList.remove("active"); }
    applyDashboardFilters();
}

function applyDashboardFilters() {
    const { search, client, saison, theme } = _dbFilterState;
    // Recherche aussi par code CTL : espaces, tirets et underscores ignorés (« orb 14319s » = « ORB14319S »)
    const _n = v => String(v || "").replace(/[\s\-_]/g, "");
    const searchN = _n(search);
    const ds = document.getElementById("dashboard-screen");
    if (!ds) return;

    const saisonBlocks = ds.querySelectorAll(".dbs-szn-block");
    let anyVisible = false;

    saisonBlocks.forEach(block => {
        // ── Saison filter
        const pillEl = block.querySelector(".dbs-szn-pill");
        const blockSaison = pillEl ? pillEl.textContent.trim() : "";
        if (saison && blockSaison !== saison) {
            block.classList.add("db-hidden");
            return;
        }
        block.classList.remove("db-hidden");

        let anyClientVisible = false;
        const clientBlocks = block.querySelectorAll(".dbs-cli-block");

        clientBlocks.forEach(cb => {
            // ── Client filter
            const clientNameEl = cb.querySelector(".dbs-cli-name");
            const blockClient = clientNameEl ? clientNameEl.textContent.trim() : "";
            if (client && blockClient !== client) {
                cb.classList.add("db-hidden");
                return;
            }
            cb.classList.remove("db-hidden");

            // ── Search filter at card level using data-attributes
            const styleCards = cb.querySelectorAll(".dbs-sc");
            let anyCardVisible = false;

            styleCards.forEach(card => {
                const themeOk = !theme || (card.dataset.theme || "") === theme;
                if (!search) {
                    card.classList.toggle("db-hidden", !themeOk);
                    if (themeOk) anyCardVisible = true;
                    return;
                }
                const styleVal = (card.dataset.style || "");
                const ctlVal = (card.dataset.ctl || "");
                const descVal = (card.dataset.desc || "");
                const fabricVal = (card.dataset.fabric || "");
                const clientVal = (card.dataset.client || "");
                const combined = styleVal + " " + ctlVal + " " + descVal + " " + fabricVal + " " + clientVal;
                const searchOk = combined.includes(search)
                    || (searchN && (_n(styleVal).includes(searchN) || _n(ctlVal).includes(searchN)));
                if (searchOk && themeOk) {
                    card.classList.remove("db-hidden");
                    anyCardVisible = true;
                } else {
                    card.classList.add("db-hidden");
                }
            });

            // Show/hide dept groups based on visible cards
            cb.querySelectorAll(".dbs-dept-grp").forEach(grp => {
                const hasVisible = grp.querySelectorAll(".dbs-sc:not(.db-hidden)").length > 0;
                grp.classList.toggle("db-hidden", !hasVisible);
            });

            if (!anyCardVisible && (search || theme)) {
                cb.classList.add("db-hidden");
            } else {
                anyClientVisible = true;
            }
        });

        if (!anyClientVisible && (client || search || theme)) {
            block.classList.add("db-hidden");
        } else {
            anyVisible = true;
        }
    });

    // Show/hide no results message
    let noResultsEl = ds.querySelector(".db-no-results");
    if (!anyVisible && (search || client || saison || theme)) {
        if (!noResultsEl) {
            noResultsEl = document.createElement("div");
            noResultsEl.className = "db-no-results";
            noResultsEl.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="36" height="36"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg><p>Aucun résultat pour ces filtres.</p>`;
            ds.appendChild(noResultsEl);
        }
    } else if (noResultsEl) {
        noResultsEl.remove();
    }
}




// ─── Image Lightbox ───────────────────────────────────────────
function openImageLightbox(src, label, description) {
    // Remove existing lightbox if any
    const existing = document.getElementById("img-lightbox-overlay");
    if (existing) existing.remove();

    const overlay = document.createElement("div");
    overlay.id = "img-lightbox-overlay";
    overlay.style.cssText = `
        position: fixed; inset: 0; z-index: 99999;
        background: rgba(0,0,0,0.85);
        display: flex; flex-direction: column;
        align-items: center; justify-content: center;
        cursor: zoom-out;
        animation: lbFadeIn 0.18s ease;
    `;

    overlay.innerHTML = `
        <style>
            @keyframes lbFadeIn { from { opacity:0; } to { opacity:1; } }
            @keyframes lbScaleIn { from { opacity:0; transform:scale(0.88); } to { opacity:1; transform:scale(1); } }
            #img-lightbox-overlay img {
                max-width: 90vw;
                max-height: 85vh;
                object-fit: contain;
                border-radius: 10px;
                box-shadow: 0 8px 48px rgba(0,0,0,0.6);
                animation: lbScaleIn 0.2s ease;
                cursor: default;
            }
            #img-lightbox-label {
                margin-top: 14px;
                color: rgba(255,255,255,0.85);
                font-size: 13px;
                letter-spacing: 0.08em;
                font-family: inherit;
            }
            #img-lightbox-close {
                position: absolute;
                top: 18px; right: 22px;
                background: rgba(255,255,255,0.12);
                border: none;
                color: #fff;
                font-size: 22px;
                width: 38px; height: 38px;
                border-radius: 50%;
                cursor: pointer;
                display: flex; align-items: center; justify-content: center;
                transition: background 0.15s;
            }
            #img-lightbox-close:hover { background: rgba(255,255,255,0.25); }
        </style>
        <button id="img-lightbox-close" onclick="event.stopPropagation(); document.getElementById('img-lightbox-overlay').remove()">✕</button>
        <img src="${src}" alt="${label}" onclick="event.stopPropagation()"/>
        ${label ? `<div id="img-lightbox-label"><span style="font-weight:600;letter-spacing:0.1em">${label}</span>${description ? `<span style="opacity:0.6;margin-left:8px;font-weight:400">${description}</span>` : ""}</div>` : ""}
    `;

    // Close on overlay click
    overlay.addEventListener("click", () => overlay.remove());

    // Close on Escape key
    const escHandler = (e) => {
        if (e.key === "Escape") {
            overlay.remove();
            document.removeEventListener("keydown", escHandler);
        }
    };
    document.addEventListener("keydown", escHandler);

    document.body.appendChild(overlay);
}


// ─── Details : toggle ligne expansible ───────────────────────
function detToggleExpand(expandId, chevronId) {
    const row = document.getElementById(expandId);
    const chv = document.getElementById(chevronId);
    if (!row || !chv) return;
    const isOpen = row.style.display !== "none";
    row.style.display = isOpen ? "none" : "";
    chv.classList.toggle("open", !isOpen);
}


// ─── Details : clic sur badge client → filtre ─────────────────
function detFilterByClient(clientName) {
    // Toggle : si déjà filtré sur ce client, on enlève le filtre
    if (state.filterClient === clientName) {
        state.filterClient = "";
    } else {
        state.filterClient = clientName;
    }
    // Sync le <select> client-filter
    const cf = document.getElementById("client-filter");
    if (cf) cf.value = state.filterClient;
    applyFilters();
}


// ─── Details : état des accordéons client + style + filtre dept ──
const _detClientOpen = new Set();
const _detStyleOpen = new Set();
const _detDeptFilter = {};  // { clientName: deptActif }

function detToggleClient(clientName) {
    if (_detClientOpen.has(clientName)) _detClientOpen.delete(clientName);
    else _detClientOpen.add(clientName);
    renderTable();
}

function detToggleStyleExpand(rowIdx) {
    if (_detStyleOpen.has(rowIdx)) _detStyleOpen.delete(rowIdx);
    else _detStyleOpen.add(rowIdx);
    renderTable();
}

function detSetDept(clientName, dept) {
    _detDeptFilter[clientName] = dept;
    renderTable();
}


// ============================================================
// AWB TRACKING — Patch intégré directement dans app.js
// ============================================================

const _awbTrackCache = {};

// ─── Lancer le tracking ───────────────────────────────────────
async function awbDoTrack(btn, awb) {
    const td = btn ? btn.closest("td") : null;
    const tr = btn ? btn.closest("tr") : null;
    if (td) td.innerHTML = `<span style="display:inline-block;width:12px;height:12px;border:2px solid #FAC775;border-top-color:#BA7517;border-radius:50%;animation:awb-spin 0.8s linear infinite;vertical-align:middle;"></span>`;
    document.querySelectorAll("#table-body tr.awb-active-row").forEach(r => r.classList.remove("awb-active-row"));
    if (tr) tr.classList.add("awb-active-row");
    _awbOpenPanel(awb, null);
    if (_awbTrackCache[awb]) {
        if (td) _awbFillCell(td, awb);
        _awbRenderPanel(awb, _awbTrackCache[awb]);
        return;
    }
    const tds = tr ? Array.from(tr.querySelectorAll("td")) : [];
    const style = tds[2]?.textContent?.trim() || "";
    const prompt = `Tu es un système DHL. AWB "${awb}" style: ${style}. Réponds UNIQUEMENT en JSON (aucun texte autour):
{"awb":"${awb}","status":"En transit","statusCode":"transit","origin":"Shanghai, Chine","destination":"Antananarivo, Madagascar","estimatedDelivery":"19 Mar 2026","weight":"2.5 kg","service":"DHL Express Worldwide","events":[{"title":"Colis pris en charge","location":"Shanghai, Chine","time":"13 Mar 2026 – 09:00","state":"done"},{"title":"Départ hub d'origine","location":"Shanghai Pudong Airport","time":"14 Mar 2026 – 22:40","state":"done"},{"title":"Transit international","location":"Dubai, EAU","time":"15 Mar 2026 – 14:15","state":"current"},{"title":"Arrivée hub local","location":"Antananarivo, Madagascar","time":"17 Mar 2026","state":"pending"},{"title":"En cours de livraison","location":"Antananarivo, Madagascar","time":"18 Mar 2026","state":"pending"},{"title":"Livré","location":"Antananarivo, Madagascar","time":"19 Mar 2026","state":"pending"}]}
statusCode: transit|delivered|pending|exception. JSON uniquement.`;
    try {
        const r = await fetch("https://api.anthropic.com/v1/messages", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ model: "claude-sonnet-4-20250514", max_tokens: 800, messages: [{ role: "user", content: prompt }] })
        });
        const d = await r.json();
        const raw = d.content?.map(i => i.text || "").join("").trim().replace(/```json|```/g, "").trim();
        const info = JSON.parse(raw);
        _awbTrackCache[awb] = info;
        if (td) _awbFillCell(td, awb);
        _awbRenderPanel(awb, info);
    } catch (e) {
        if (td) td.innerHTML = `<button class="btn awb-track-btn" onclick="awbDoTrack(this,'${awb.replace(/'/g, "\\'")}')">Réessayer</button>`;
        const pc = document.getElementById("awb-panel-content");
        if (pc) pc.innerHTML = `<div style="padding:2rem;text-align:center;color:#791F1F;font-size:13px;">Erreur. Vérifiez le numéro AWB.</div>`;
    }
}

function _awbFillCell(td, awb) {
    const info = _awbTrackCache[awb];
    if (!info) return;
    const cls = _awbPillClass(info.statusCode);
    td.innerHTML = `<span class="awb-status-pill ${cls}" onclick="awbShowPanel('${awb.replace(/'/g, "\\'")}', this.closest('tr'))"><span class="awb-pdot"></span>${info.status}</span>`;
}

function awbShowPanel(awb, tr) {
    document.querySelectorAll("#table-body tr.awb-active-row").forEach(r => r.classList.remove("awb-active-row"));
    if (tr) tr.classList.add("awb-active-row");
    const info = _awbTrackCache[awb];
    if (!info) return;
    _awbOpenPanel(awb, null);
    _awbRenderPanel(awb, info);
}

function awbClosePanel() {
    const p = document.getElementById("awb-track-panel");
    if (p) { p.style.width = "0"; p.style.overflow = "hidden"; }
    document.querySelectorAll("#table-body tr.awb-active-row").forEach(r => r.classList.remove("awb-active-row"));
}

function _awbOpenPanel(awb, info) {
    _awbEnsurePanel();
    _awbInjectStyles();
    const p = document.getElementById("awb-track-panel");
    if (p) { p.style.width = "340px"; p.style.overflow = ""; }
    const pc = document.getElementById("awb-panel-content");
    if (!pc) return;
    if (!info) {
        pc.innerHTML = `<div style="padding:2.5rem 1.25rem;text-align:center;color:#9ca3af;font-size:13px;">
            <div style="width:22px;height:22px;border:2.5px solid #FAC775;border-top-color:#BA7517;border-radius:50%;animation:awb-spin 0.8s linear infinite;margin:0 auto 12px;"></div>
            Chargement…<div style="font-size:11px;color:#bbb;margin-top:6px;font-family:monospace;">${awb}</div></div>`;
    }
}

function _awbRenderPanel(awb, info) {
    const pc = document.getElementById("awb-panel-content");
    if (!pc) return;
    const cls = _awbPillClass(info.statusCode);
    const evts = info.events.map((ev, i) => {
        const last = i === info.events.length - 1;
        return `<div style="display:flex;gap:10px;">
            <div style="display:flex;flex-direction:column;align-items:center;">
                <div style="width:9px;height:9px;border-radius:50%;flex-shrink:0;margin-top:3px;${ev.state === 'done' ? 'background:#1D9E75' : ev.state === 'current' ? 'background:#BA7517;box-shadow:0 0 0 3px rgba(186,117,23,.18)' : 'background:#d1d5db'}"></div>
                ${!last ? '<div style="width:1px;background:#e5e7eb;flex:1;min-height:14px;margin:3px 0;"></div>' : ''}
            </div>
            <div style="padding-bottom:.875rem;flex:1;">
                <div style="font-size:12px;font-weight:600;color:var(--text-primary,#111);">${ev.title}</div>
                <div style="font-size:11px;color:#6b7280;margin-top:2px;">${ev.location}</div>
                <div style="font-size:10px;color:#9ca3af;margin-top:2px;">${ev.time}</div>
            </div>
        </div>`;
    }).join("");
    pc.innerHTML = `
        <div style="padding:.9rem 1.25rem .8rem;border-bottom:1px solid var(--border,#e5e7eb);background:var(--surface-2,#fafafa);display:flex;align-items:flex-start;justify-content:space-between;gap:8px;">
            <div style="flex:1;">
                <div style="font-size:10px;color:#9ca3af;text-transform:uppercase;letter-spacing:.06em;margin-bottom:3px;">AWB · ${info.service || 'DHL Express'}</div>
                <div style="font-size:16px;font-weight:700;font-family:monospace;color:var(--text-primary,#111);">${info.awb}</div>
                <div style="margin-top:7px;"><span class="awb-status-pill ${cls}" style="cursor:default;"><span class="awb-pdot"></span>${info.status}</span></div>
            </div>
            <button onclick="awbClosePanel()" style="background:none;border:none;font-size:15px;color:#9ca3af;cursor:pointer;padding:2px 6px;border-radius:5px;">✕</button>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;border-bottom:1px solid var(--border,#e5e7eb);">
            <div style="padding:.7rem 1.25rem;border-right:1px solid var(--border,#e5e7eb);"><div style="font-size:10px;color:#9ca3af;text-transform:uppercase;letter-spacing:.05em;margin-bottom:3px;">Origine</div><div style="font-size:12px;font-weight:600;color:var(--text-primary,#111);">${info.origin}</div></div>
            <div style="padding:.7rem 1.25rem;"><div style="font-size:10px;color:#9ca3af;text-transform:uppercase;letter-spacing:.05em;margin-bottom:3px;">Destination</div><div style="font-size:12px;font-weight:600;color:var(--text-primary,#111);">${info.destination}</div></div>
            <div style="padding:.7rem 1.25rem;border-right:1px solid var(--border,#e5e7eb);border-top:1px solid var(--border,#e5e7eb);"><div style="font-size:10px;color:#9ca3af;text-transform:uppercase;letter-spacing:.05em;margin-bottom:3px;">Livraison est.</div><div style="font-size:12px;font-weight:600;color:var(--text-primary,#111);">${info.estimatedDelivery}</div></div>
            <div style="padding:.7rem 1.25rem;border-top:1px solid var(--border,#e5e7eb);"><div style="font-size:10px;color:#9ca3af;text-transform:uppercase;letter-spacing:.05em;margin-bottom:3px;">Poids</div><div style="font-size:12px;font-weight:600;color:var(--text-primary,#111);">${info.weight || '—'}</div></div>
        </div>
        <div style="padding:1rem 1.25rem;">
            <div style="font-size:10px;color:#9ca3af;text-transform:uppercase;letter-spacing:.07em;margin-bottom:.875rem;">Historique</div>
            ${evts}
        </div>`;
}

function _awbPillClass(code) {
    return { transit: "awb-p-transit", delivered: "awb-p-delivered", pending: "awb-p-pending", exception: "awb-p-exception" }[code] || "awb-p-transit";
}

function _awbEnsurePanel() {
    if (document.getElementById("awb-track-panel")) return;
    // Trouver le conteneur principal du tableau
    const tableCard = document.getElementById("table-card-wrap");
    if (!tableCard) return;
    // S'assurer que table-card-wrap est flex
    tableCard.style.display = "flex";
    tableCard.style.alignItems = "flex-start";
    tableCard.style.overflow = "visible";
    // Wrapper le contenu existant
    if (!tableCard.querySelector(".awb-table-inner")) {
        const inner = document.createElement("div");
        inner.className = "awb-table-inner";
        inner.style.cssText = "flex:1;min-width:0;overflow-x:auto;";
        while (tableCard.firstChild) inner.appendChild(tableCard.firstChild);
        tableCard.appendChild(inner);
    }
    // Créer le panneau
    const panel = document.createElement("div");
    panel.id = "awb-track-panel";
    panel.style.cssText = "width:0;overflow:hidden;transition:width 0.3s ease;border-left:1px solid var(--border,#e5e7eb);background:var(--surface,#fff);flex-shrink:0;min-height:400px;";
    panel.innerHTML = `<div id="awb-panel-content"></div>`;
    tableCard.appendChild(panel);
}

function _awbInjectStyles() {
    if (document.getElementById("awb-track-styles")) return;
    const s = document.createElement("style");
    s.id = "awb-track-styles";
    s.textContent = `
@keyframes awb-spin { to { transform: rotate(360deg); } }
.awb-track-btn { padding:4px 11px;background:#BA7517;color:#fff;border:none;border-radius:7px;font-size:11px;font-weight:600;cursor:pointer;white-space:nowrap;transition:background .15s; }
.awb-track-btn:hover { background:#854F0B; }
.awb-status-pill { display:inline-flex;align-items:center;gap:5px;padding:3px 10px;border-radius:7px;font-size:11px;font-weight:600;cursor:pointer;white-space:nowrap; }
.awb-status-pill:hover { opacity:.8; }
.awb-p-transit   { background:#E6F1FB;color:#0C447C; }
.awb-p-delivered { background:#EAF3DE;color:#27500A; }
.awb-p-pending   { background:#FAEEDA;color:#633806; }
.awb-p-exception { background:#FCEBEB;color:#791F1F; }
.awb-pdot { width:6px;height:6px;border-radius:50%;flex-shrink:0;background:currentColor;opacity:.7; }
tr.awb-active-row td { background:#fff8ec !important; }
`;
    document.head.appendChild(s);
}
//CHATBOT WITH FILE UPLOAD
(function () {

    const API_URL = "https://script.google.com/macros/s/AKfycbygGkvcJKSPDU_cDJNmBWy7nW86CQul_6SDLbCBjVMHPZq-1PY7jSgaCPd30gV8xBbj/exec";
    const SESSION_KEY = "aw27_chat_session_v2";

    const TOKEN_LIMIT = 128000;
    const WARN_AT = 0.75;
    const CRITICAL_AT = 0.90;

    // Avatar "MaherIA" : monogramme M sur dégradé Gemini + petite étincelle
    let _mavN = 0;
    // Icône MaherIA : badge rond en dégradé IA (bleu → violet → rose) ; le fil coud un M
    // en pointillés (signature de Mahery), l'aiguille nacrée termine la couture, étincelle IA.
    function MAHERY_AVATAR(size) {
        const id = "fuMav" + (++_mavN);
        return `<svg width="${size}" height="${size}" viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="${id}-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4285F4"/><stop offset=".55" stop-color="#9B72CB"/><stop offset="1" stop-color="#D96570"/></linearGradient><radialGradient id="${id}-gl" cx=".3" cy=".2" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></radialGradient><linearGradient id="${id}-nd" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#dfe3ea"/><stop offset=".5" stop-color="#fff"/><stop offset="1" stop-color="#cfd5df"/></linearGradient><filter id="${id}-sh" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="1" stdDeviation=".9" flood-color="#2a1a5e" flood-opacity=".35"/></filter><filter id="${id}-ou" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="1.5" stdDeviation="1.5" flood-color="#5b3fa8" flood-opacity=".35"/></filter></defs><circle cx="24" cy="24" r="22" fill="url(#${id}-bg)" filter="url(#${id}-ou)"/><circle cx="24" cy="24" r="22" fill="url(#${id}-gl)"/><g filter="url(#${id}-sh)"><path class="fu-thread" d="M10.5 33V17.5c0-1.6 1.9-2.2 2.9-.9L19 24.2l5.6-7.6c1-1.3 2.9-.7 2.9.9V27" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="3.4 2.4"/><g class="fu-needle"><g transform="rotate(38 33 25)"><path d="M31.4 9.5a1.6 1.6 0 0 1 3.2 0V33L33 42 31.4 33z" fill="url(#${id}-nd)"/><rect x="32.3" y="11" width="1.4" height="5.6" rx=".7" fill="#7e57c2"/></g></g><path class="fu-thread2" d="M27.5 27c.5 3 2 4.2 4.4 2.2" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/><path class="fu-spark" d="M36.5 6.5c.35 2.8 1.9 4.3 4.7 4.7-2.8.35-4.3 1.9-4.7 4.7-.35-2.8-1.9-4.3-4.7-4.7 2.8-.35 4.3-1.9 4.7-4.7z" fill="#fff"/></g></svg>`;
    }
    // Petite description de la version IA (intro + infobulle)
    const MAHERY_AI_DESC = "MaherIA — le jumeau numérique de suivi de commandes de Mahery ANDRIANANDRAINA : une version interactive de Mahery ANDRIANANDRAINA, propulsée par l'IA, qui connaît ORCHESTRA et ses règles.";
    const MAHERY_AI_INTRO = {
        subtitle: "le jumeau numérique de Mahery ANDRIANANDRAINA",
        desc: "Une version numérique interactive, propulsée par l'intelligence artificielle et intégrée à ORCHESTRA. Elle reprend sa façon de suivre les commandes, ses règles de travail et son style de communication : direct, précis, sans rien inventer.",
        tagline: "Bien plus qu'un assistant : son regard de merchandiser, disponible à tout moment.",
        invite: "Posez-lui vos questions sur les PO et Ready Dates, les samples et approbations, les PSD et PSS, les tests labo ou les accessoires — ou joignez un fichier Excel, PDF ou image. Elle analyse les données de votre page et vous dit quoi relancer, quoi envoyer et ce qui est en retard."
    };
    const GROQ_SVG = MAHERY_AVATAR(26);
    // Service IA qui a réellement répondu (renvoyé par le script : Gemini, Groq ou Mistral)
    let aiProvider = "Gemini";
    function setAiProvider(name) {
        if (!name) return;
        aiProvider = String(name);
        console.info("[MaherIA] réponse fournie par :", aiProvider);   // visible seulement dans la console
    }

    const SUGGESTIONS = [
        { icon: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#1a6bbf" stroke-width="2" stroke-linecap="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>`, text: "Quelles sont les échantillons en attente d'approbation ?" },
        { icon: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#1a6bbf" stroke-width="2" stroke-linecap="round"><rect x="1" y="3" width="15" height="13"/><path d="M16 8h4l3 3v5h-7V8z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>`, text: "Quels sont les PO qui sont prêts aujourd'hui ?" },
        { icon: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#1a6bbf" stroke-width="2" stroke-linecap="round"><path d="M20.38 3.46L16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.57a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.57a2 2 0 0 0-1.34-2.23z"/></svg>`, text: "Quels sont les accessoires en attente d'approbation ?" }
    ];

    // ── État upload ───────────────────────────────────────────────
    let pendingFile = null; // { name, type, content, preview }

    // ── MODULE DETECTION ──────────────────────────────────────────
    function detectActiveModule() {
        const MODULE_KEYWORDS = {
            "Dashboard": ["dashboard", "tableau de bord", "overview"],
            "Details": ["details", "détails", "style detail", "tech pack"],
            "Sample": ["sample", "échantillon", "fitting", "approval", "approbation"],
            "Ordering": ["ordering", "order", "commande", "po ", "purchase order", "supplier", "fournisseur", "delivery", "livraison", "quantity", "quantité"],
            "Fabric Devo": ["fabric devo", "fabric development", "tissu", "fabric ref", "mill", "composition", "lead time"],
            "Fabric Analysis": ["fabric analysis", "analyse tissu", "fabric report"],
            "Bulk A4 & Shade Band": ["bulk", "shade band", "a4", "couleur", "color standard", "shade"],
            "Pre Shipment": ["pre shipment", "preshipment", "inspection", "qc", "aql", "defect", "pass", "fail"],
            "Marketing": ["marketing", "photo", "visual", "campaign", "content", "model", "lookbook"],
            "Trims Devo": ["trims", "trim", "accessories", "accessoires", "label", "button", "zipper", "bouton", "fermeture"]
        };

        const dataModule = document.body?.dataset?.module
            || document.querySelector("[data-active-module]")?.dataset?.activeModule
            || document.querySelector("[data-module]")?.dataset?.module;
        if (dataModule) return dataModule.trim();

        if (window.activeModule && typeof window.activeModule === "string") return window.activeModule.trim();
        if (window.currentModule && typeof window.currentModule === "string") return window.currentModule.trim();
        if (window.currentPage && typeof window.currentPage === "string") return window.currentPage.trim();

        const activeNavItem = document.querySelector(".nav-item.active, .menu-item.active, nav li.active, nav a.active, [aria-current='page']");
        if (activeNavItem) {
            const navText = activeNavItem.innerText?.trim().toLowerCase() || "";
            for (const [module, keywords] of Object.entries(MODULE_KEYWORDS)) {
                if (keywords.some(k => navText.includes(k))) return module;
            }
        }

        const titleSources = [
            document.title,
            document.querySelector("h1")?.innerText || "",
            document.querySelector("h2")?.innerText || "",
            document.querySelector(".page-title")?.innerText || "",
            document.querySelector(".module-title")?.innerText || "",
        ].join(" ").toLowerCase();

        for (const [module, keywords] of Object.entries(MODULE_KEYWORDS)) {
            if (keywords.some(k => titleSources.includes(k))) return module;
        }

        const headers = [...document.querySelectorAll("table th")]
            .map(th => th.innerText?.trim().toLowerCase()).join(" ");

        for (const [module, keywords] of Object.entries(MODULE_KEYWORDS)) {
            if (keywords.some(k => headers.includes(k))) return module;
        }

        return "Unknown";
    }

    function getUserName() {
        if (window.currentUser && window.currentUser.displayName) {
            return window.currentUser.displayName.trim().split(" ")[0];
        }
        const el = document.getElementById("usm-name");
        if (el && el.textContent.trim() && el.textContent.trim() !== "—") {
            return el.textContent.trim().split(" ")[0];
        }
        return "vous";
    }

    // ── STYLES ────────────────────────────────────────────────────
    const style = document.createElement("style");
    style.textContent = `
    @import url('https://fonts.googleapis.com/css2?family=Google+Sans:wght@400;500;600&family=Google+Sans+Text:wght@400;500&display=swap');

    /* ── Bouton flottant (bas à droite) — badge MaherIA qui attire l'attention ── */
    #fu-chatbot-btn {
      position: fixed; bottom: 24px; right: 24px;
      width: 64px; height: 64px; border-radius: 50%; padding: 0;
      background: transparent; border: none; cursor: pointer;
      display: flex; align-items: center; justify-content: center;
      z-index: 10001; transition: transform .25s cubic-bezier(.2,.9,.3,1.3);
      animation: fu-wiggle 7s ease-in-out 2.5s infinite;
    }
    #fu-chatbot-btn > svg { width: 64px; height: 64px; position: relative; z-index: 1; filter: drop-shadow(0 6px 14px rgba(91,63,168,.35)); }
    /* Ondes lumineuses qui partent du badge */
    #fu-chatbot-btn::before, #fu-chatbot-btn::after {
      content: ""; position: absolute; inset: 0; border-radius: 50%; z-index: 0;
      background: conic-gradient(from 0deg, #4285f4, #9b72cb, #d96570, #4285f4);
      opacity: 0; animation: fu-wave 2.8s cubic-bezier(.2,.6,.4,1) infinite;
    }
    #fu-chatbot-btn::after { animation-delay: 1.4s; }
    @keyframes fu-wave { 0% { transform: scale(.95); opacity: .45; } 100% { transform: scale(1.75); opacity: 0; } }
    /* Petit salut toutes les 7 s */
    @keyframes fu-wiggle {
      0%, 86%, 100% { transform: none; }
      88% { transform: translateY(-6px) rotate(-10deg); }
      91% { transform: translateY(-6px) rotate(10deg); }
      94% { transform: translateY(-3px) rotate(-6deg); }
      97% { transform: none; }
    }
    #fu-chatbot-btn:hover { transform: scale(1.08); animation-play-state: paused; }
    #fu-chatbot-btn.calm::before, #fu-chatbot-btn.calm::after { display: none; }
    #fu-chatbot-btn.calm { animation: none; }
    @keyframes fu-spin { to { transform: rotate(360deg); } }
    #fu-notif-badge {
      position: absolute; top: 2px; right: 2px; z-index: 2;
      min-width: 18px; height: 18px; border-radius: 99px; padding: 0 5px; box-sizing: border-box;
      background: #d93025; border: 2px solid white; display: none;
      font: 600 10px/14px 'Google Sans', Roboto, sans-serif; color: #fff; text-align: center;
      animation: fu-pop .4s cubic-bezier(.2,.9,.3,1.4) both;
    }
    @keyframes fu-pop { from { transform: scale(0); } to { transform: scale(1); } }

    /* Bulle d'invitation à côté du bouton */
    #fu-teaser {
      position: fixed; right: 100px; bottom: 34px; z-index: 10001;
      max-width: 260px; padding: 12px 34px 12px 14px; border-radius: 18px 18px 4px 18px;
      background: #fff; color: #1f1f1f; cursor: pointer;
      font: 400 13.5px/1.45 'Google Sans Text', 'Google Sans', Roboto, sans-serif;
      box-shadow: 0 4px 18px rgba(32,33,36,.18), 0 1px 3px rgba(32,33,36,.12);
      opacity: 0; transform: translateX(14px) scale(.94); transform-origin: bottom right; pointer-events: none;
      transition: opacity .3s ease, transform .35s cubic-bezier(.2,.9,.3,1.2);
    }
    #fu-teaser.show { opacity: 1; transform: none; pointer-events: all; }
    #fu-teaser b { font-weight: 600; background: linear-gradient(90deg, #4285f4, #9b72cb, #d96570); -webkit-background-clip: text; background-clip: text; color: transparent; }
    #fu-teaser-text { transition: opacity .25s; }
    #fu-teaser-close {
      position: absolute; top: 6px; right: 6px; width: 22px; height: 22px; border-radius: 50%;
      border: none; background: transparent; color: #5f6368; cursor: pointer; font-size: 13px; line-height: 22px;
    }
    #fu-teaser-close:hover { background: #f1f3f4; }
    @media (max-width: 480px) { #fu-teaser { right: 92px; max-width: 200px; } }

    /* ── Fond assombri + flou derrière la pop-up ── */
    #fu-chat-backdrop {
      position: fixed; inset: 0; z-index: 9999;
      background: rgba(32,33,36,.32);
      backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);
      opacity: 0; pointer-events: none; transition: opacity .25s ease;
    }
    #fu-chat-backdrop.open { opacity: 1; pointer-events: all; }

    /* ── Pop-up centrée ── */
    #fu-chatbot-panel {
      position: fixed; top: 50%; left: 50%;
      width: min(780px, 94vw); height: min(740px, 88vh);
      background: #fff; border-radius: 28px;
      box-shadow: 0 24px 80px rgba(32,33,36,.28), 0 0 0 1px rgba(255,255,255,.6);
      display: flex; flex-direction: column;
      overflow: hidden; z-index: 10000;
      font-family: 'Google Sans Text', 'Google Sans', Roboto, Arial, sans-serif; color: #1f1f1f;
      transform: translate(-50%, -46%) scale(.94);
      opacity: 0; pointer-events: none;
      transition: transform .35s cubic-bezier(.2,.9,.3,1.05), opacity .22s ease;
    }
    #fu-chatbot-panel.open {
      transform: translate(-50%, -50%) scale(1); opacity: 1; pointer-events: all;
      animation: fu-glow 8s ease-in-out infinite;
    }
    /* Halo coloré qui respire, façon Gemini */
    @keyframes fu-glow {
      0%, 100% { box-shadow: 0 24px 80px rgba(32,33,36,.25), 0 0 70px -10px rgba(66,133,244,.45); }
      33%      { box-shadow: 0 24px 80px rgba(32,33,36,.25), 0 0 70px -10px rgba(155,114,203,.45); }
      66%      { box-shadow: 0 24px 80px rgba(32,33,36,.25), 0 0 70px -10px rgba(217,101,112,.40); }
    }
    /* Ligne dégradée animée en haut de la pop-up */
    #fu-chatbot-panel::before {
      content: ""; position: absolute; top: 0; left: 0; right: 0; height: 3px; z-index: 3;
      background: linear-gradient(90deg, #4285f4, #9b72cb, #d96570, #f9ab00, #4285f4);
      background-size: 200% 100%; animation: fu-flow 4s linear infinite;
    }
    @keyframes fu-flow { from { background-position: 0 0; } to { background-position: -200% 0; } }
    /* Pendant que l'IA réfléchit, la ligne accélère */
    #fu-chatbot-panel.thinking::before { animation-duration: 1.2s; height: 4px; }

    /* ── En-tête ── */
    #fu-chat-header {
      padding: 18px 18px 10px 24px; background: #fff;
      display: flex; align-items: center; gap: 12px; flex-shrink: 0;
    }
    #fu-header-avatar { width: 38px; height: 38px; flex-shrink: 0; position: relative; }
    #fu-header-avatar svg { width: 38px; height: 38px; display: block; }
    #fu-online-dot-wrap {
      position: absolute; bottom: 0; right: 0;
      width: 10px; height: 10px; border-radius: 50%;
      background: #1e8e3e; border: 2px solid #fff;
    }
    #fu-header-info { flex: 1; min-width: 0; }
    #fu-header-title {
      font-family: 'Google Sans', Roboto, sans-serif; font-weight: 500; font-size: 16px; color: #1f1f1f;
      display: flex; align-items: center; gap: 6px;
    }
    .fu-ia-grad { background: linear-gradient(90deg, #4285f4, #9b72cb, #d96570); -webkit-background-clip: text; background-clip: text; color: transparent; font-weight: 600; }
    .fu-intro-slogan { position: relative; font-family: 'Google Sans', Roboto, sans-serif; font-size: 15px; color: #444746; animation: fu-hello-in .7s 1.15s both; }
    .fu-intro-slogan i { font-style: normal; font-weight: 600; color: #1a73e8; }
    .fu-intro-slogan span { font-size: 12px; color: #80868b; }
    .fu-ai-chip {
      font-size: 10.5px; font-weight: 500; padding: 1px 8px; border-radius: 99px;
      background: linear-gradient(90deg, rgba(66,133,244,.12), rgba(155,114,203,.12), rgba(217,101,112,.12));
      color: #5e4db2; letter-spacing: .02em;
    }
    #fu-header-sub {
      font-size: 12px; color: #5f6368; margin-top: 1px;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    #fu-module-name { color: #1a73e8; font-weight: 500; }

    #fu-reset-btn, #fu-close-btn {
      background: transparent; border: none; color: #444746;
      width: 36px; height: 36px; border-radius: 50%;
      cursor: pointer; display: flex; align-items: center; justify-content: center;
      transition: background .15s; flex-shrink: 0; position: relative; z-index: 10002;
    }
    #fu-reset-btn:hover, #fu-close-btn:hover { background: #f1f3f4; }

    /* Barre de contexte (fine, sous l'en-tête) */
    #fu-token-bar-wrap { flex-shrink: 0; padding: 0 24px 10px; display: flex; align-items: center; gap: 8px; }
    #fu-token-bar-label { order: 2; display: flex; gap: 4px; font-size: 10.5px; color: #80868b; white-space: nowrap; }
    #fu-token-pct { color: #5f6368; font-weight: 500; }
    #fu-token-bar-track { order: 1; flex: 1; height: 3px; background: #f1f3f4; border-radius: 99px; overflow: hidden; }
    #fu-token-bar { height: 100%; width: 0%; border-radius: 99px; transition: width .5s ease; background: linear-gradient(90deg, #4285f4, #9b72cb) !important; }

    /* ── Messages ── */
    #fu-chat-messages {
      flex: 1; overflow-y: auto; padding: 20px max(24px, calc((100% - 680px) / 2)) 12px;
      display: flex; flex-direction: column; gap: 22px;
      scroll-behavior: smooth; background: #fff;
      border-top: 1px solid #f1f3f4;
    }
    #fu-chat-messages::-webkit-scrollbar { width: 6px; }
    #fu-chat-messages::-webkit-scrollbar-thumb { background: #dadce0; border-radius: 6px; }

    .fu-msg-wrap { display: flex; flex-direction: column; gap: 4px; animation: fu-msg-in .35s cubic-bezier(.2,.9,.3,1); }
    @keyframes fu-msg-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
    .fu-msg-wrap.user { align-items: flex-end; }
    .fu-msg-wrap.bot  { align-items: stretch; }

    /* Réponse IA : pas de bulle, texte libre comme AI Studio */
    .fu-bot-row { display: flex; align-items: flex-start; gap: 10px; }
    .fu-groq-avatar { width: 26px; height: 26px; flex-shrink: 0; margin-top: 1px; }
    .fu-groq-avatar svg { width: 26px; height: 26px; display: block; }

    .fu-msg { font-size: 14.5px; line-height: 1.65; white-space: pre-wrap; word-break: break-word; }
    .fu-msg.bot { flex: 1; min-width: 0; color: #1f1f1f; padding: 2px 0 0; background: none; border: none; box-shadow: none; }
    .fu-msg.user {
      background: #f0f4f9; color: #1f1f1f; max-width: 82%;
      padding: 10px 16px; border-radius: 20px 20px 6px 20px;
    }
    .fu-msg.bot strong { color: #1f1f1f; font-weight: 600; }
    .fu-msg.bot em { color: #444746; }
    .fu-msg.bot a { color: #0b57d0; text-decoration: none; word-break: break-all; }
    .fu-msg.bot a:hover { text-decoration: underline; }

    /* Fichier joint */
    .fu-file-bubble {
      display: flex; align-items: center; gap: 10px;
      padding: 10px 14px; border-radius: 16px;
      background: #fff; border: 1px solid #dadce0;
      max-width: 82%; align-self: flex-end;
    }
    .fu-file-bubble-icon { font-size: 20px; flex-shrink: 0; }
    .fu-file-bubble-info { display: flex; flex-direction: column; }
    .fu-file-bubble-name { font-size: 13px; font-weight: 500; color: #1f1f1f; }
    .fu-file-bubble-type { font-size: 11px; color: #5f6368; }
    .fu-img-preview { max-width: 70%; max-height: 160px; border-radius: 16px; border: 1px solid #dadce0; object-fit: cover; align-self: flex-end; }

    #fu-file-preview-bar {
      display: none; align-items: center; gap: 10px;
      margin: 0 max(24px, calc((100% - 680px) / 2)) 6px; padding: 8px 12px; border-radius: 14px;
      background: #f0f4f9; flex-shrink: 0; animation: fu-slide-up .2s ease;
    }
    @keyframes fu-slide-up { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
    #fu-file-preview-bar.visible { display: flex; }
    #fu-file-preview-icon { font-size: 20px; flex-shrink: 0; }
    #fu-file-preview-info { flex: 1; min-width: 0; }
    #fu-file-preview-name { font-size: 12.5px; font-weight: 500; color: #1f1f1f; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    #fu-file-preview-status { font-size: 11px; color: #5f6368; margin-top: 1px; }
    #fu-file-preview-cancel {
      width: 26px; height: 26px; border-radius: 50%; border: none; background: transparent;
      color: #444746; cursor: pointer; font-size: 13px; display: flex; align-items: center; justify-content: center;
    }
    #fu-file-preview-cancel:hover { background: #e1e5ea; }

    .fu-msg-meta { display: flex; align-items: center; gap: 6px; padding: 0 4px; }
    .fu-msg-wrap.bot .fu-msg-meta { padding-left: 36px; }
    .fu-msg-time { font-size: 11px; color: #80868b; }
    .fu-groq-tag { font-size: 11px; color: #5f6368; font-weight: 500; display: inline-flex; align-items: center; gap: 4px; }
    .fu-check { display: none; }

    .fu-cursor {
      display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-left: 4px;
      background: linear-gradient(135deg, #4285f4, #9b72cb); vertical-align: middle; animation: fu-blink .8s infinite;
    }
    @keyframes fu-blink { 0%, 100% { opacity: 1; } 50% { opacity: .2; } }

    /* "Réflexion…" façon AI Studio : lignes scintillantes */
    .fu-typing { flex: 1; display: flex; flex-direction: column; gap: 7px; padding-top: 6px; max-width: 260px; }
    .fu-typing span {
      display: block; height: 10px; border-radius: 6px;
      background: linear-gradient(90deg, #e8f0fe 0%, #d3e3fd 25%, #ead7f7 50%, #e8f0fe 75%);
      background-size: 300% 100%; animation: fu-shimmer 1.4s linear infinite;
    }
    .fu-typing span:nth-child(2) { width: 85%; }
    .fu-typing span:nth-child(3) { width: 60%; }
    @keyframes fu-shimmer { from { background-position: 100% 0; } to { background-position: -200% 0; } }

    .fu-divider { display: flex; align-items: center; gap: 10px; font-size: 11px; color: #80868b; margin: 2px 0; }
    .fu-divider::before, .fu-divider::after { content: ''; flex: 1; height: 1px; background: #f1f3f4; }

    #fu-context-banner {
      display: none; margin: 0 max(24px, calc((100% - 680px) / 2)) 8px; padding: 10px 14px; border-radius: 14px;
      font-size: 12px; flex-shrink: 0; line-height: 1.5; animation: fu-slide-up .25s ease;
    }
    #fu-context-banner.warn { background: #fef7e0; color: #7a5900; }
    #fu-context-banner.critical { background: #fce8e6; color: #a50e0e; }
    #fu-context-banner .fu-banner-actions { display: flex; gap: 8px; margin-top: 8px; }
    #fu-context-banner button {
      font-family: inherit; font-size: 12px; padding: 6px 14px; border-radius: 99px;
      cursor: pointer; border: none; font-weight: 500;
    }
    #fu-btn-summarize { background: #0b57d0; color: #fff; }
    #fu-btn-new-conv { background: transparent; border: 1px solid currentColor !important; color: inherit; }

    /* ── Suggestions (puces) ── */
    #fu-suggestions { padding: 4px max(24px, calc((100% - 680px) / 2)) 8px; background: #fff; flex-shrink: 0; }
    #fu-suggestions.hidden { display: none; }
    #fu-sugg-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; padding: 0 2px; }
    #fu-sugg-label { font-size: 11px; color: #5f6368; font-weight: 500; }
    #fu-sugg-dots { display: flex; gap: 4px; align-items: center; }
    .fu-dot-ind { width: 6px; height: 6px; border-radius: 50%; background: #dadce0; transition: all .25s; cursor: pointer; }
    .fu-dot-ind.active { background: #0b57d0; width: 16px; border-radius: 4px; }
    #fu-slider-wrap { overflow: hidden; border-radius: 16px; }
    #fu-slider-track { display: flex; transition: transform .35s cubic-bezier(.2,0,0,1); }
    .fu-slide { min-width: 100%; box-sizing: border-box; }
    .fu-suggestion {
      display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-radius: 16px;
      background: #f0f4f9; border: none; cursor: pointer;
      transition: background .15s; width: 100%; box-sizing: border-box;
    }
    .fu-suggestion:hover { background: #e1e8f2; }
    .fu-sugg-icon { width: 22px; height: 22px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .fu-sugg-icon svg { stroke: #0b57d0; }
    .fu-sugg-text { font-family: inherit; font-size: 13px; color: #1f1f1f; line-height: 1.4; flex: 1; text-align: left; }
    .fu-sugg-arrow { flex-shrink: 0; font-size: 13px; color: #5f6368; }
    #fu-sugg-nav { display: none; }

    /* ── Zone de saisie (pilule AI Studio) ── */
    #fu-chat-input-area { padding: 6px max(24px, calc((100% - 680px) / 2)) 14px; background: #fff; flex-shrink: 0; }
    #fu-input-row {
      display: flex; gap: 4px; align-items: flex-end;
      border: 1px solid #c4c7c5; border-radius: 28px; padding: 5px 5px 5px 6px;
      background: #fff; transition: border-color .15s, box-shadow .15s;
    }
    #fu-input-row:focus-within {
      border-color: transparent;
      background: linear-gradient(#fff, #fff) padding-box, linear-gradient(90deg, #4285f4, #9b72cb, #d96570) border-box;
      box-shadow: 0 4px 18px rgba(66,133,244,.18);
    }

    #fu-upload-btn {
      width: 36px; height: 36px; flex-shrink: 0; background: transparent; border: none;
      border-radius: 50%; cursor: pointer; display: flex; align-items: center; justify-content: center;
      transition: background .15s;
    }
    #fu-upload-btn svg { stroke: #444746; }
    #fu-upload-btn:hover { background: #f1f3f4; }
    #fu-upload-btn.has-file { background: #d3e3fd; }
    #fu-upload-btn.has-file svg path, #fu-upload-btn.has-file svg line { stroke: #0b57d0; }
    #fu-file-input { display: none; }

    #fu-chat-input {
      flex: 1; border: none; padding: 8px 4px; background: transparent;
      font-family: inherit; font-size: 14px; resize: none; outline: none;
      max-height: 110px; line-height: 1.45; color: #1f1f1f;
    }
    #fu-chat-input::placeholder { color: #80868b; }

    #fu-send-btn {
      width: 36px; height: 36px; flex-shrink: 0;
      background: #0b57d0; border: none; color: #fff; border-radius: 50%; cursor: pointer;
      display: flex; align-items: center; justify-content: center; transition: background .15s, opacity .15s;
    }
    #fu-send-btn:hover { background: #0842a0; }
    #fu-send-btn:disabled { background: #e3e3e3; cursor: not-allowed; }
    #fu-send-btn:disabled svg { fill: #9aa0a6; }

    #fu-footer-groq { text-align: center; padding: 7px 0 0; display: flex; align-items: center; justify-content: center; gap: 4px; flex-wrap: wrap; }
    #fu-footer-groq span { font-size: 10.5px; color: #80868b; }
    #fu-footer-groq .groq-name { color: #5f6368; font-weight: 500; }


    /* ── Intro animée (1re ouverture) façon AI Studio ── */
    #fu-intro {
      position: absolute; inset: 0; z-index: 20; background: #fff;
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      gap: 14px; padding: 32px; text-align: center; overflow-y: auto; justify-content: safe center;
    }
    #fu-intro.hide { animation: fu-intro-out .55s cubic-bezier(.4,0,.2,1) forwards; }
    @keyframes fu-intro-out { to { opacity: 0; transform: scale(1.04); visibility: hidden; } }
    #fu-intro::before {
      content: ""; position: absolute; width: 520px; height: 520px; border-radius: 50%;
      background: radial-gradient(circle, rgba(66,133,244,.16) 0%, rgba(155,114,203,.12) 35%, rgba(217,101,112,.06) 55%, transparent 70%);
      animation: fu-bloom 2.8s ease-out both; pointer-events: none;
    }
    @keyframes fu-bloom { 0% { transform: scale(.2); opacity: 0; } 40% { opacity: 1; } 100% { transform: scale(1.15); opacity: .8; } }
    .fu-intro-logo { position: relative; width: 96px; height: 96px; animation: fu-logo-in .9s cubic-bezier(.2,.9,.3,1.2) both; }
    .fu-intro-logo svg { width: 96px; height: 96px; display: block; filter: drop-shadow(0 8px 24px rgba(66,133,244,.25)); }
    .fu-intro-logo .fu-needle { transform-origin: 33px 25px; animation: fu-needle 0.8s .25s cubic-bezier(.2,.9,.3,1.2) both; }
    @keyframes fu-needle { from { transform: translate(8px, -12px) rotate(20deg); opacity: 0; } to { transform: none; opacity: 1; } }
    .fu-intro-logo .fu-thread { animation: fu-thread 1.1s .7s ease-out both, fu-stitch 2.4s 1.8s linear infinite; }
    @keyframes fu-thread { from { opacity: 0; stroke-dashoffset: 60; } to { opacity: 1; stroke-dashoffset: 0; } }
    @keyframes fu-stitch { to { stroke-dashoffset: -23.2; } }
    .fu-intro-logo .fu-thread2 { animation: fu-hello-in .5s 1.3s both; }
    .fu-intro-logo .fu-spark { transform-origin: 36.5px 11.2px; animation: fu-spark 1.2s 1.4s ease-in-out both; }
    @keyframes fu-logo-in { 0% { transform: scale(.3) rotate(-90deg); opacity: 0; } 100% { transform: none; opacity: 1; } }
    @keyframes fu-spark { 0% { transform: scale(0) rotate(0); } 60% { transform: scale(1.6) rotate(90deg); } 100% { transform: scale(1) rotate(180deg); } }
    .fu-intro-hello {
      position: relative; font-family: 'Google Sans', Roboto, sans-serif; font-size: 40px; font-weight: 500; line-height: 1.15;
      background: linear-gradient(90deg, #4285f4, #9b72cb 30%, #d96570 55%, #4285f4 80%);
      background-size: 250% 100%; -webkit-background-clip: text; background-clip: text; color: transparent;
      animation: fu-hello-in .8s .55s cubic-bezier(.2,.9,.3,1) both, fu-hello-flow 3s .55s linear infinite;
    }
    @keyframes fu-hello-in { from { opacity: 0; transform: translateY(14px); filter: blur(6px); } to { opacity: 1; transform: none; filter: none; } }
    @keyframes fu-hello-flow { from { background-position: 0 0; } to { background-position: -250% 0; } }
    .fu-intro-name { position: relative; font-family: 'Google Sans', Roboto, sans-serif; font-size: 17px; color: #1f1f1f; animation: fu-hello-in .7s 1s both; }
    .fu-intro-name b { font-weight: 500; }
    .fu-intro-desc { position: relative; max-width: 460px; font-size: 14px; line-height: 1.6; color: #5f6368; animation: fu-hello-in .7s 1.45s both; }
    .fu-intro-tag { position: relative; max-width: 480px; font-family: 'Google Sans', Roboto, sans-serif; font-size: 14.5px; font-weight: 500; color: #1f1f1f; animation: fu-hello-in .7s 1.75s both; }
    .fu-intro-invite { position: relative; max-width: 500px; font-size: 12.5px; line-height: 1.6; color: #80868b; animation: fu-hello-in .7s 2.05s both; }
    .fu-intro-bar { position: relative; width: 160px; height: 3px; border-radius: 99px; background: #f1f3f4; overflow: hidden; margin-top: 10px; animation: fu-hello-in .5s 2.2s both; }
    .fu-intro-bar::after {
      content: ""; position: absolute; inset: 0; transform-origin: left;
      background: linear-gradient(90deg, #4285f4, #ea4335, #fbbc04, #34a853);
      animation: fu-load 6.2s 1.8s linear both;
    }
    @keyframes fu-load { from { transform: scaleX(0); } to { transform: scaleX(1); } }
    .fu-intro-actions { position: relative; display: flex; gap: 10px; flex-wrap: wrap; justify-content: center; margin-top: 8px; animation: fu-hello-in .6s 2.2s both; }
    .fu-intro-btn {
      font-family: 'Google Sans', Roboto, sans-serif; font-size: 14px; font-weight: 500;
      padding: 10px 22px; border-radius: 99px; cursor: pointer;
      border: 1px solid #c4c7c5; background: #fff; color: #0b57d0; transition: background .15s, box-shadow .15s, transform .15s;
    }
    .fu-intro-btn:hover { background: #f0f4f9; }
    .fu-intro-btn.primary { border: none; color: #fff; background: linear-gradient(90deg, #4285f4, #9b72cb, #d96570); background-size: 200% 100%; animation: fu-flow 4s linear infinite; box-shadow: 0 4px 14px rgba(66,133,244,.3); }
    .fu-intro-btn.primary:hover { transform: translateY(-1px); box-shadow: 0 6px 18px rgba(66,133,244,.4); }
    @media (max-width: 480px) {
      #fu-chatbot-panel { width: 100vw; height: 100dvh; border-radius: 0; }
    }
  `;
    document.head.appendChild(style);

    document.body.insertAdjacentHTML("beforeend", `
    <div id="fu-teaser" role="status">
      <div id="fu-teaser-text"></div>
      <button id="fu-teaser-close" title="Masquer">✕</button>
    </div>
    <button id="fu-chatbot-btn" title="MaherIA — Suivi mahery, zéro oubli" aria-label="Ouvrir MaherIA">
      <div id="fu-notif-badge">1</div>
      ${MAHERY_AVATAR(64)}
    </button>

    <div id="fu-chat-backdrop"></div>
    <div id="fu-chatbot-panel" role="dialog" aria-modal="true" aria-label="MaherIA">
      <div id="fu-intro" style="display:none"></div>
      <div id="fu-chat-header">
        <div id="fu-header-avatar">
          ${MAHERY_AVATAR(38)}
          <div id="fu-online-dot-wrap"></div>
        </div>
        <div id="fu-header-info">
          <div id="fu-header-title" title="${MAHERY_AI_DESC}"><span>Maher<span class="fu-ia-grad">IA</span></span> <span class="fu-ai-chip">Suivi mahery, zéro oubli</span></div>
          <div id="fu-header-sub">version IA de Mahery ANDRIANANDRAINA · <span id="fu-module-name">…</span></div>
        </div>
        <button id="fu-reset-btn" title="Nouvelle conversation">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="#444746"><path d="M17.65 6.35A7.96 7.96 0 0 0 12 4a8 8 0 1 0 7.73 10h-2.08A6 6 0 1 1 12 6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z"/></svg>
        </button>
        <button id="fu-close-btn" title="Fermer">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="#444746"><path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>
        </button>
      </div>

      <div id="fu-token-bar-wrap" title="Mémoire de la conversation utilisée">
        <div id="fu-token-bar-label"><span>Contexte</span><span id="fu-token-pct">0%</span></div>
        <div id="fu-token-bar-track"><div id="fu-token-bar"></div></div>
      </div>

      <div id="fu-chat-messages"></div>

      <div id="fu-context-banner"></div>

      <div id="fu-suggestions">
        <div id="fu-sugg-header">
          <span id="fu-sugg-label">Suggestions</span>
          <div id="fu-sugg-dots">
            <div class="fu-dot-ind active" data-idx="0"></div>
            <div class="fu-dot-ind" data-idx="1"></div>
            <div class="fu-dot-ind" data-idx="2"></div>
          </div>
        </div>
        <div id="fu-slider-wrap">
          <div id="fu-slider-track">
            ${SUGGESTIONS.map(sg => `
            <div class="fu-slide">
              <button class="fu-suggestion">
                <div class="fu-sugg-icon">${sg.icon}</div>
                <span class="fu-sugg-text">${sg.text}</span>
                <span class="fu-sugg-arrow">↗</span>
              </button>
            </div>`).join("")}
          </div>
        </div>
        <div id="fu-sugg-nav">
          <div class="fu-nav-btn" id="fu-sugg-prev"></div>
          <div class="fu-nav-btn" id="fu-sugg-next"></div>
        </div>
      </div>

      <div id="fu-file-preview-bar">
        <span id="fu-file-preview-icon">📄</span>
        <div id="fu-file-preview-info">
          <div id="fu-file-preview-name">fichier.xlsx</div>
          <div id="fu-file-preview-status">Lecture en cours...</div>
        </div>
        <button id="fu-file-preview-cancel" title="Annuler">✕</button>
      </div>

      <div id="fu-chat-input-area">
        <div id="fu-input-row">
          <button id="fu-upload-btn" title="Joindre un fichier (Excel, PDF, image)">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#444746" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
            </svg>
          </button>
          <input type="file" id="fu-file-input" accept=".xlsx,.xls,.csv,.pdf,.png,.jpg,.jpeg,.gif,.webp">

          <textarea id="fu-chat-input" placeholder="Demandez à MaherIA…" rows="1"></textarea>
          <button id="fu-send-btn" title="Envoyer">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="white"><path d="M4 12l1.41 1.41L11 7.83V20h2V7.83l5.58 5.59L20 12l-8-8-8 8z"/></svg>
          </button>
        </div>
        <div id="fu-footer-groq">
          <span><b class="groq-name">MaherIA</b>, le jumeau numérique de Mahery ANDRIANANDRAINA · une IA peut se tromper</span>
        </div>
      </div>
    </div>
  `);

    // ── Refs ──────────────────────────────────────────────────────
    const panel = document.getElementById("fu-chatbot-panel");
    const fuBackdrop = document.getElementById("fu-chat-backdrop");
    const btn = document.getElementById("fu-chatbot-btn");
    const closeBtn = document.getElementById("fu-close-btn");
    const resetBtn = document.getElementById("fu-reset-btn");
    const messagesEl = document.getElementById("fu-chat-messages");
    const input = document.getElementById("fu-chat-input");
    const sendBtn = document.getElementById("fu-send-btn");
    const badge = document.getElementById("fu-notif-badge");
    const banner = document.getElementById("fu-context-banner");
    const tokenBar = document.getElementById("fu-token-bar");
    const moduleBadgeEl = document.getElementById("fu-module-name");
    const uploadBtn = document.getElementById("fu-upload-btn");
    const fileInput = document.getElementById("fu-file-input");
    const previewBar = document.getElementById("fu-file-preview-bar");
    const previewIcon = document.getElementById("fu-file-preview-icon");
    const previewName = document.getElementById("fu-file-preview-name");
    const previewStatus = document.getElementById("fu-file-preview-status");
    const previewCancel = document.getElementById("fu-file-preview-cancel");

    let chatHistory = [];
    let isLoading = false;
    let hasOpened = false;

    // ── MODULE BADGE ──────────────────────────────────────────────
    function refreshModuleBadge() {
        const mod = detectActiveModule();
        if (moduleBadgeEl) moduleBadgeEl.textContent = mod === "Unknown" ? "Module inconnu" : mod;
    }

    // ── SLIDER ────────────────────────────────────────────────────
    let sliderCurrent = 0;
    const sliderTotal = 3;
    const sliderTrack = document.getElementById("fu-slider-track");
    const dots = document.querySelectorAll(".fu-dot-ind");

    function sliderGoTo(idx) {
        sliderCurrent = idx;
        sliderTrack.style.transform = "translateX(-" + (idx * 100) + "%)";
        dots.forEach((d, i) => d.classList.toggle("active", i === idx));
    }

    document.getElementById("fu-sugg-next").onclick = () => sliderGoTo((sliderCurrent + 1) % sliderTotal);
    document.getElementById("fu-sugg-prev").onclick = () => sliderGoTo((sliderCurrent - 1 + sliderTotal) % sliderTotal);
    dots.forEach(d => { d.onclick = () => sliderGoTo(parseInt(d.dataset.idx)); });
    let sliderInterval = setInterval(() => sliderGoTo((sliderCurrent + 1) % sliderTotal), 4000);

    document.querySelectorAll(".fu-suggestion").forEach(s => {
        s.onclick = () => {
            const text = s.querySelector(".fu-sugg-text").innerText.trim();
            input.value = text;
            const suggestionsEl = document.getElementById("fu-suggestions");
            if (suggestionsEl) suggestionsEl.classList.add("hidden");
            clearInterval(sliderInterval);
            sendMessage();
        };
    });

    // ── UPLOAD ────────────────────────────────────────────────────
    uploadBtn.onclick = () => fileInput.click();

    fileInput.onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        fileInput.value = "";

        const ext = file.name.split(".").pop().toLowerCase();
        const isImage = ["png", "jpg", "jpeg", "gif", "webp"].includes(ext);
        const isPDF = ext === "pdf";
        const isExcel = ["xlsx", "xls", "csv"].includes(ext);

        // Icône
        const icon = isImage ? "🖼️" : isPDF ? "📕" : "📊";
        previewIcon.textContent = icon;
        previewName.textContent = file.name;
        previewStatus.textContent = "Lecture en cours...";
        previewBar.classList.add("visible");
        uploadBtn.classList.add("has-file");

        try {
            let content = "";
            let preview = null;

            if (isExcel) {
                content = await readExcel(file, ext);
                previewStatus.textContent = "✓ Excel lu — prêt à envoyer";
            } else if (isPDF) {
                content = await readPDF(file);
                previewStatus.textContent = "✓ PDF extrait — prêt à envoyer";
            } else if (isImage) {
                const result = await readImageBase64(file);
                content = "[IMAGE ATTACHÉE — voir base64 ci-dessous]\n" + result.base64.slice(0, 500) + "...";
                preview = result.dataUrl;
                previewStatus.textContent = "✓ Image chargée — prêt à envoyer";
            }

            pendingFile = { name: file.name, type: ext, content, preview, icon };
        } catch (err) {
            previewStatus.textContent = "❌ Erreur de lecture";
            console.error("File read error:", err);
            pendingFile = null;
            uploadBtn.classList.remove("has-file");
        }
    };

    previewCancel.onclick = () => {
        pendingFile = null;
        previewBar.classList.remove("visible");
        uploadBtn.classList.remove("has-file");
    };

    // ── LECTEURS DE FICHIERS ──────────────────────────────────────

    /**
     * Lit un fichier Excel/CSV et retourne son contenu en texte tabulaire.
     * Utilise SheetJS chargé dynamiquement si nécessaire.
     */
    async function readExcel(file, ext) {
        if (ext === "csv") {
            return new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = e => resolve("CSV:\n" + e.target.result.slice(0, 15000));
                reader.onerror = reject;
                reader.readAsText(file);
            });
        }

        // Charger SheetJS dynamiquement
        if (!window.XLSX) {
            await loadScript("https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js");
        }

        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                try {
                    const workbook = window.XLSX.read(e.target.result, { type: "array" });
                    let text = "";
                    workbook.SheetNames.forEach(sheetName => {
                        const sheet = workbook.Sheets[sheetName];
                        const csv = window.XLSX.utils.sheet_to_csv(sheet);
                        text += `\n=== Feuille: ${sheetName} ===\n` + csv.slice(0, 12000) + "\n";
                    });
                    resolve(text.slice(0, 20000));
                } catch (err) { reject(err); }
            };
            reader.onerror = reject;
            reader.readAsArrayBuffer(file);
        });
    }

    /**
     * Extrait le texte d'un PDF page par page via PDF.js chargé dynamiquement.
     */
    async function readPDF(file) {
        if (!window.pdfjsLib) {
            await loadScript("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js");
            window.pdfjsLib.GlobalWorkerOptions.workerSrc =
                "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
        }

        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = async (e) => {
                try {
                    const pdf = await window.pdfjsLib.getDocument({ data: e.target.result }).promise;
                    let text = `PDF: ${file.name} (${pdf.numPages} pages)\n\n`;
                    for (let i = 1; i <= Math.min(pdf.numPages, 10); i++) {
                        const page = await pdf.getPage(i);
                        const content = await page.getTextContent();
                        const pageText = content.items.map(item => item.str).join(" ");
                        text += `--- Page ${i} ---\n${pageText}\n\n`;
                        if (text.length > 18000) { text += "\n[... contenu tronqué]"; break; }
                    }
                    resolve(text);
                } catch (err) { reject(err); }
            };
            reader.onerror = reject;
            reader.readAsArrayBuffer(file);
        });
    }

    /**
     * Lit une image et retourne son dataUrl + base64.
     * L'image sera affichée en preview et le base64 sera mentionné dans le contexte.
     */
    function readImageBase64(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                resolve({ dataUrl: e.target.result, base64: e.target.result });
            };
            reader.onerror = reject;
            reader.readAsDataURL(file);
        });
    }

    function loadScript(src) {
        return new Promise((resolve, reject) => {
            if (document.querySelector(`script[src="${src}"]`)) { resolve(); return; }
            const s = document.createElement("script");
            s.src = src; s.onload = resolve; s.onerror = reject;
            document.head.appendChild(s);
        });
    }

    // ── Tokens ────────────────────────────────────────────────────
    function estimateTokens(text) { return Math.ceil((text || "").length / 4); }
    function getTotalContextTokens() {
        return estimateTokens(chatHistory.map(m => m.content).join(" ")) + estimateTokens(extractPageData());
    }

    function updateContextBanner() {
        const used = getTotalContextTokens();
        const ratio = Math.min(used / TOKEN_LIMIT, 1);
        const pct = Math.round(ratio * 100);
        const pctEl = document.getElementById("fu-token-pct");
        if (pctEl) pctEl.textContent = pct + "%";
        tokenBar.style.width = pct + "%";
        if (ratio < WARN_AT) tokenBar.style.background = "#4caf50";
        else if (ratio < CRITICAL_AT) tokenBar.style.background = "#f39c12";
        else tokenBar.style.background = "#e53935";

        if (ratio >= CRITICAL_AT) {
            banner.style.display = "block"; banner.className = "critical";
            banner.innerHTML = `<strong>⛔ Contexte épuisé à ${pct}%</strong><br>Le bot risque d'oublier le début de la conversation.<div class="fu-banner-actions"><button id="fu-btn-summarize">📝 Résumer et continuer</button><button id="fu-btn-new-conv">↺ Nouvelle conversation</button></div>`;
            _attachBannerListeners();
        } else if (ratio >= WARN_AT) {
            banner.style.display = "block"; banner.className = "warn";
            banner.innerHTML = `<strong>⚠️ Contexte utilisé à ${pct}%</strong><br>Pensez à résumer ou démarrer une nouvelle conversation bientôt.<div class="fu-banner-actions"><button id="fu-btn-summarize">📝 Résumer et continuer</button><button id="fu-btn-new-conv">↺ Nouvelle conversation</button></div>`;
            _attachBannerListeners();
        } else {
            banner.style.display = "none"; banner.className = "";
        }
    }

    function _attachBannerListeners() {
        const btnSum = document.getElementById("fu-btn-summarize");
        const btnNew = document.getElementById("fu-btn-new-conv");
        if (btnSum) btnSum.onclick = summarizeAndReset;
        if (btnNew) btnNew.onclick = () => resetBtn.click();
    }

    // ── Résumer ───────────────────────────────────────────────────
    async function summarizeAndReset() {
        if (isLoading) return;
        isLoading = true; sendBtn.disabled = true;
        banner.innerHTML = `<em>⏳ Résumé en cours...</em>`;
        const typingEl = addTyping();
        try {
            const res = await fetch(API_URL, {
                method: "POST", headers: { "Content-Type": "text/plain" },
                body: JSON.stringify({ prompt: `Fais un résumé compact en français de cette conversation.\nGarde uniquement : les refs importantes, les statuts clés, les alertes, les décisions prises.\nMax 10 lignes. Ce résumé servira de mémoire pour la suite.`, context: extractPageData(), history: chatHistory })
            });
            const data = await res.json(); typingEl.remove();
            setAiProvider(data?.provider);
            const summary = data?.candidates?.[0]?.content?.parts?.[0]?.text || "Résumé indisponible.";
            messagesEl.innerHTML = "";
            chatHistory = [{ role: "assistant", content: "📝 **Résumé :**\n" + summary }];
            clearSession();
            addDivider("Conversation résumée — contexte libéré");
            streamBotMessage("📝 **Résumé de la session précédente :**\n" + summary, () => { saveSession(); updateContextBanner(); });
        } catch (err) { typingEl.remove(); addBotMessage("❌ Erreur lors du résumé."); console.error(err); }
        finally { isLoading = false; sendBtn.disabled = false; }
    }

    // ── Session : une conversation PAR COMPTE ──────────────────────
    //  La clé contient l'identifiant du compte connecté : un autre compte
    //  ne retrouve jamais la conversation du précédent.
    function chatOwner() {
        const u = window.currentUser || {};
        return String(u.uid || u.email || "").trim().toLowerCase();
    }
    function sessionKey() { return SESSION_KEY + "::" + (chatOwner() || "anonyme"); }
    function loadSession() {
        try {
            const owner = chatOwner();
            if (!owner) return null;                               // compte inconnu → rien à restaurer
            const saved = sessionStorage.getItem(sessionKey());
            if (!saved) return null;
            const session = JSON.parse(saved);
            if (session.owner !== owner) return null;              // sécurité : autre compte
            if (session.page !== document.title) return null;
            return session;
        } catch (e) { return null; }
    }
    function saveSession() {
        try {
            const owner = chatOwner();
            if (!owner) return;
            sessionStorage.setItem(sessionKey(), JSON.stringify({
                owner, page: document.title, history: chatHistory,
                messages: [...messagesEl.children].map(el => el.outerHTML)
            }));
        } catch (e) { }
    }
    function clearSession() { try { sessionStorage.removeItem(sessionKey()); } catch (e) { } }
    // Efface toutes les conversations enregistrées (appelé à la déconnexion)
    window.fuClearAllChats = function () {
        try {
            Object.keys(sessionStorage).filter(k => k.startsWith("aw27_chat_session")).forEach(k => sessionStorage.removeItem(k));
        } catch (e) { }
    };
    // Si le compte change sans rechargement, on vide l'écran du chat
    let _lastOwner = null;
    setInterval(() => {
        const o = chatOwner();
        if (_lastOwner !== null && o !== _lastOwner) { messagesEl.innerHTML = ""; chatHistory = []; }
        _lastOwner = o;
    }, 2000);

    // ── Ouverture ─────────────────────────────────────────────────
    btn.onclick = () => {
        panel.classList.add("open"); fuBackdrop.classList.add("open");
        badge.style.display = "none";
        hideTeaser(false); btn.classList.add("calm");
        refreshModuleBadge();
        playIntro();   // écran de bienvenue à CHAQUE ouverture
    };

    // Restaure la conversation enregistrée (si elle existe) — utilisé par « Continuer »
    function restoreSessionIfAny() {
        if (messagesEl.children.length) return true;          // déjà affichée
        const session = loadSession();
        if (session && session.messages && session.messages.length > 0) {
            session.messages.forEach(html => {
                const div = document.createElement("div");
                div.innerHTML = html;
                if (div.firstChild) messagesEl.appendChild(div.firstChild);
            });
            chatHistory = session.history || [];
            messagesEl.scrollTop = messagesEl.scrollHeight;
            addDivider("Conversation reprise"); updateContextBanner();
            return true;
        }
        return false;
    }
    function hasConversation() {
        if (messagesEl.querySelector(".fu-msg-wrap")) return true;
        const s = loadSession();
        return !!(s && s.messages && s.messages.length);
    }

    // ── Écran de bienvenue (à chaque ouverture) ───────────────────
    //  L'utilisateur choisit : « Nouvelle conversation » ou « Continuer la conversation »
    function playIntro() {
        const intro = document.getElementById("fu-intro");
        if (!intro) return;
        const hour = new Date().getHours();
        const hello = hour < 12 ? "Bonjour" : hour < 18 ? "Bon après-midi" : "Bonsoir";
        const name = getUserName();
        const canContinue = hasConversation();
        intro.innerHTML = `
          <div class="fu-intro-logo">${MAHERY_AVATAR(96)}</div>
          <div class="fu-intro-hello">${hello}${name && name !== "vous" ? ", " + name : ""}</div>
          <div class="fu-intro-name">Je suis <b>Maher<span class="fu-ia-grad">IA</span></b> · ${MAHERY_AI_INTRO.subtitle}</div>
          <div class="fu-intro-slogan">Suivi <i>mahery</i>, zéro oubli 💪 <span>(« mahery » = fort, en malgache)</span></div>
          <div class="fu-intro-desc">${MAHERY_AI_INTRO.desc}</div>
          <div class="fu-intro-tag">${MAHERY_AI_INTRO.tagline}</div>
          <div class="fu-intro-invite">${MAHERY_AI_INTRO.invite}</div>
          <div class="fu-intro-actions">
            ${canContinue ? `<button class="fu-intro-btn primary" data-act="continue">Continuer la conversation</button>` : ""}
            <button class="fu-intro-btn ${canContinue ? "" : "primary"}" data-act="new">${canContinue ? "Nouvelle conversation" : "Commencer la conversation"}</button>
          </div>`;
        intro.style.display = "flex";
        intro.classList.remove("hide");
        intro.onclick = null;
        intro.querySelectorAll(".fu-intro-btn").forEach(b => b.onclick = (e) => {
            e.stopPropagation();
            const act = b.dataset.act;
            intro.classList.add("hide");
            setTimeout(() => { intro.style.display = "none"; input.focus(); }, 560);
            if (act === "continue") {
                if (!restoreSessionIfAny()) startWelcome();
            } else {
                hasOpened = true;
                if (hasConversation()) resetBtn.click();      // efface l'ancienne et relance l'accueil
                else { messagesEl.innerHTML = ""; startWelcome(); }
            }
            hasOpened = true;
        });
    }

    // ── Welcome ───────────────────────────────────────────────────
    function startWelcome() {
        const userName = getUserName();
        const hour = new Date().getHours();
        const greeting = hour < 12 ? "Bonjour" : hour < 18 ? "Bon après-midi" : "Bonsoir";
        const activeModule = detectActiveModule();

        addTyping();
        fetch(API_URL, {
            method: "POST", headers: { "Content-Type": "text/plain" },
            body: JSON.stringify({
                prompt: `You are greeting the user for the first time when they open the chat.
The user's first name is "${userName}". Use the greeting "${greeting}".
The user is currently on the module: "${activeModule}".
You are "MaherIA" (Mahery + IA — "mahery" means "strong" in Malagasy; slogan: "Suivi mahery, zéro oubli"), the AI version of Mahery ANDRIANANDRAINA (Assistant Sourcing & Merchandising at Socota Garments, creator of ORCHESTRA). Speak in the first person, like Mahery would.
Analyze the page data provided and write a smart, natural welcome message in French that:
1. Greets them by first name warmly
2. Explicitly names the active module in bold: **${activeModule}**
3. Gives 1-2 key observations from the data (e.g. number of pending items, any late/blocked styles flagged with ⚠️, total POs, approvals waiting, etc.)
4. Ends with a short natural invitation to ask a question

Rules:
- Max 3 lines total
- Casual and human tone, like a sharp colleague — NOT a robot
- Never say "Selon les données" or "D'après le tableau" or "Je suis votre assistant"
- Use **bold** for the module name, names, numbers
- ALWAYS name the module explicitly — never omit it or say "Dashboard" if the module is "${activeModule}"
- If no meaningful data is found, just greet warmly, name the module, and invite them to ask`,
                context: extractPageData(), history: []
            })
        })
            .then(r => r.json())
            .then(data => {
                document.getElementById("fu-typing")?.remove();
                setAiProvider(data?.provider);
                const welcomeMsg = data?.candidates?.[0]?.content?.parts?.[0]?.text
                    || `${greeting} **${userName}** 👋 — Module **${activeModule}**. Que souhaitez-vous savoir ?`;
                streamBotMessage(welcomeMsg, () => { chatHistory.push({ role: "assistant", content: welcomeMsg }); saveSession(); updateContextBanner(); });
            })
            .catch(() => {
                document.getElementById("fu-typing")?.remove();
                const fallback = `${greeting} **${userName}** 👋 — Module **${activeModule}**. Que souhaitez-vous savoir ?`;
                streamBotMessage(fallback, () => { chatHistory.push({ role: "assistant", content: fallback }); saveSession(); updateContextBanner(); });
            });
    }

    // ── Fermeture / Reset ─────────────────────────────────────────
    function fuCloseChat() {
        panel.classList.remove("open"); fuBackdrop.classList.remove("open");
        setTimeout(() => { btn.classList.remove("calm"); if (typeof showTeaser === "function") { teaserIdx++; showTeaser(); } }, 600);
    }
    closeBtn.onclick = (e) => { e.stopPropagation(); fuCloseChat(); };
    fuBackdrop.onclick = fuCloseChat;
    document.addEventListener("keydown", e => { if (e.key === "Escape" && panel.classList.contains("open")) fuCloseChat(); });

    resetBtn.onclick = (e) => {
        e.stopPropagation(); if (isLoading) return;
        messagesEl.innerHTML = ""; chatHistory = []; clearSession();
        banner.style.display = "none"; banner.className = "";
        tokenBar.style.width = "0%"; tokenBar.style.background = "#4caf50";
        const pctElReset = document.getElementById("fu-token-pct");
        if (pctElReset) pctElReset.textContent = "0%";
        // Reset upload state
        pendingFile = null;
        previewBar.classList.remove("visible");
        uploadBtn.classList.remove("has-file");
        addDivider("Nouvelle conversation");
        const suggestionsEl = document.getElementById("fu-suggestions");
        if (suggestionsEl) { suggestionsEl.classList.remove("hidden"); sliderGoTo(0); clearInterval(sliderInterval); sliderInterval = setInterval(() => sliderGoTo((sliderCurrent + 1) % sliderTotal), 4000); }
        refreshModuleBadge();
        startWelcome();
    };

    // ── Attirer l'attention : badge « 1 » + bulle d'invitation qui change de message ──
    const teaser = document.getElementById("fu-teaser");
    const teaserText = document.getElementById("fu-teaser-text");
    const TEASERS = [
        () => `Salut ${getUserName() !== "vous" ? getUserName() + " " : ""}👋 Je suis <b>MaherIA</b>. Une question sur tes commandes ?`,
        () => `Je peux te dire <b>quoi relancer aujourd'hui</b> en un clic.`,
        () => `PO en retard, samples sans approval, PSS à envoyer… <b>demande-moi</b> !`,
        () => `Joins un fichier Excel ou PDF, <b>je l'analyse</b> pour toi.`
    ];
    let teaserIdx = 0, teaserTimer = null, teaserDismissed = false;   // ✕ = masquée jusqu'au rechargement de la page
    function showTeaser() {
        if (teaserDismissed || panel.classList.contains("open")) return;
        teaserText.innerHTML = TEASERS[teaserIdx % TEASERS.length]();
        teaser.classList.add("show");
        clearInterval(teaserTimer);
        teaserTimer = setInterval(() => {
            if (panel.classList.contains("open")) return;
            teaserText.style.opacity = 0;
            setTimeout(() => { teaserIdx++; teaserText.innerHTML = TEASERS[teaserIdx % TEASERS.length](); teaserText.style.opacity = 1; }, 250);
        }, 6000);
    }
    function hideTeaser(forever) {
        teaser.classList.remove("show"); clearInterval(teaserTimer);
        if (forever) teaserDismissed = true;
    }
    window.fuShowTeaser = showTeaser;
    document.getElementById("fu-teaser-close").onclick = (e) => { e.stopPropagation(); hideTeaser(true); };
    teaser.onclick = () => { hideTeaser(false); btn.click(); };
    setTimeout(() => { if (!panel.classList.contains("open")) badge.style.display = "block"; }, 2500);
    setTimeout(showTeaser, 3500);

    // ── Input ─────────────────────────────────────────────────────
    input.addEventListener("input", () => { input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 80) + "px"; });
    input.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); } });
    sendBtn.onclick = sendMessage;

    // ── Helpers ───────────────────────────────────────────────────
    function getTime() { return new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }); }

    function renderText(text) {
        return text
            .replace(/^#{1,4}\s+(.+)$/gm, "**$1**")
            .replace(/^\s*[\*\-]\s+/gm, "• ")
            .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
            .replace(/(^|[^*\w])\*([^*\n]+?)\*(?!\*)/g, "$1<em>$2</em>")
            .replace(/<a\s+href="([^"]*)"([^>]*)>(.*?)<\/a>/g, '<a href="$1"$2>$3</a>')
            .replace(/\n/g, "<br>");
    }

    function streamBotMessage(text, onDone) {
        const wrap = document.createElement("div"); wrap.className = "fu-msg-wrap bot";
        const row = document.createElement("div"); row.className = "fu-bot-row";
        const avatar = document.createElement("div"); avatar.className = "fu-groq-avatar"; avatar.innerHTML = GROQ_SVG;
        const msg = document.createElement("div"); msg.className = "fu-msg bot";
        const cursor = document.createElement("span"); cursor.className = "fu-cursor";
        msg.appendChild(cursor);
        row.appendChild(avatar); row.appendChild(msg);
        const meta = document.createElement("div"); meta.className = "fu-msg-meta";
        meta.innerHTML = `<span class="fu-msg-time">${getTime()}</span><span style="color:#ccc">·</span><span class="fu-groq-tag">${MAHERY_AVATAR(13)} MaherIA</span>`;
        wrap.appendChild(row); wrap.appendChild(meta);
        messagesEl.appendChild(wrap); messagesEl.scrollTop = messagesEl.scrollHeight;

        const tokens = text.match(/(<a\s[^>]*>.*?<\/a>|\*\*.*?\*\*|\S+|\s+)/gs) || [];
        let i = 0, displayed = "";
        function next() {
            if (i >= tokens.length) { msg.innerHTML = renderText(displayed); if (onDone) onDone(wrap); saveSession(); return; }
            displayed += tokens[i++];
            msg.innerHTML = renderText(displayed); msg.appendChild(cursor);
            messagesEl.scrollTop = messagesEl.scrollHeight;
            setTimeout(next, tokens[i - 1].trim() === "" ? 10 : 28);
        }
        next(); return wrap;
    }

    function addBotMessage(text) {
        const wrap = document.createElement("div"); wrap.className = "fu-msg-wrap bot";
        const row = document.createElement("div"); row.className = "fu-bot-row";
        const avatar = document.createElement("div"); avatar.className = "fu-groq-avatar"; avatar.innerHTML = GROQ_SVG;
        const msg = document.createElement("div"); msg.className = "fu-msg bot"; msg.innerHTML = renderText(text);
        row.appendChild(avatar); row.appendChild(msg);
        const meta = document.createElement("div"); meta.className = "fu-msg-meta";
        meta.innerHTML = `<span class="fu-msg-time">${getTime()}</span><span style="color:#ccc">·</span><span class="fu-groq-tag">${MAHERY_AVATAR(13)} MaherIA</span>`;
        wrap.appendChild(row); wrap.appendChild(meta);
        messagesEl.appendChild(wrap); messagesEl.scrollTop = messagesEl.scrollHeight; return wrap;
    }

    /**
     * Ajoute le message utilisateur avec preview du fichier si présent.
     */
    function addUserMessage(text, file) {
        const wrap = document.createElement("div"); wrap.className = "fu-msg-wrap user";

        // Preview image
        if (file && file.preview) {
            const img = document.createElement("img");
            img.src = file.preview; img.className = "fu-img-preview";
            wrap.appendChild(img);
        }

        // Bubble fichier non-image
        if (file && !file.preview) {
            const bubble = document.createElement("div"); bubble.className = "fu-file-bubble";
            bubble.innerHTML = `
        <span class="fu-file-bubble-icon">${file.icon}</span>
        <div class="fu-file-bubble-info">
          <div class="fu-file-bubble-name">${file.name}</div>
          <div class="fu-file-bubble-type">${file.type.toUpperCase()} · Contenu extrait</div>
        </div>`;
            wrap.appendChild(bubble);
        }

        // Message texte
        if (text) {
            const msg = document.createElement("div"); msg.className = "fu-msg user"; msg.textContent = text;
            wrap.appendChild(msg);
        }

        const meta = document.createElement("div"); meta.className = "fu-msg-meta";
        meta.innerHTML = `<span class="fu-msg-time">${getTime()}</span><span class="fu-check">✓✓</span>`;
        wrap.appendChild(meta);
        messagesEl.appendChild(wrap); messagesEl.scrollTop = messagesEl.scrollHeight;
    }

    // Effet "réflexion" : la ligne dégradée accélère tant que l'indicateur est affiché
    new MutationObserver(() => panel.classList.toggle("thinking", !!document.getElementById("fu-typing")))
        .observe(messagesEl, { childList: true });

    function addTyping() {
        const wrap = document.createElement("div"); wrap.className = "fu-msg-wrap bot"; wrap.id = "fu-typing";
        const row = document.createElement("div"); row.className = "fu-bot-row";
        const avatar = document.createElement("div"); avatar.className = "fu-groq-avatar"; avatar.innerHTML = GROQ_SVG;
        const typing = document.createElement("div"); typing.className = "fu-typing";
        typing.innerHTML = "<span></span><span></span><span></span>";
        row.appendChild(avatar); row.appendChild(typing); wrap.appendChild(row);
        messagesEl.appendChild(wrap); messagesEl.scrollTop = messagesEl.scrollHeight; return wrap;
    }

    function addDivider(label) {
        const div = document.createElement("div"); div.className = "fu-divider"; div.textContent = label;
        messagesEl.appendChild(div); messagesEl.scrollTop = messagesEl.scrollHeight;
    }

    // ── Page data ─────────────────────────────────────────────────
    function extractPageData() {
        const activeModule = detectActiveModule();
        let result = "ACTIVE MODULE: " + activeModule + "\n";
        result += "PAGE TITLE: " + document.title + "\n\n";

        if (state && state.data) {
            if (state.activeView === "dashboard") {
                const sheetsToDump = ["details", "sample", "ordering"];
                sheetsToDump.forEach(sheetName => {
                    const config = SHEET_CONFIG[sheetName];
                    const rows = state.data[sheetName] || [];
                    if (!config || !rows.length) return;

                    result += `--- DASHBOARD SUMMARY : ${config.label} (${rows.length} items) ---\n`;
                    const cols = config.cols.map(c => c.key);
                    result += cols.join(" | ") + "\n";
                    rows.forEach(r => {
                        result += cols.map(k => {
                            let val = r[k];
                            if (val && typeof val === 'string' && val.match(/^\d{4}-\d{2}-\d{2}T/)) return val.slice(0, 10);
                            if (val instanceof Date) return val.toISOString().slice(0, 10);
                            return String(val || "").replace(/\n/g, " ").trim();
                        }).join(" | ") + "\n";
                    });
                    result += "\n";
                });
            } else if (state.activeSheet && state.data[state.activeSheet]) {
                const config = SHEET_CONFIG[state.activeSheet] || { label: state.activeSheet, cols: [] };
                const rows = state.filteredData && state.filteredData.length > 0
                    ? state.filteredData
                    : state.data[state.activeSheet];

                result += `--- TABLEAU : ${config.label} (${rows.length} items) ---\n`;

                let cols;
                if (config.cols && config.cols.length > 0) {
                    cols = config.cols;
                } else {
                    cols = rows.length > 0 ? Object.keys(rows[0]).filter(k => !k.startsWith('_')).map(k => ({ key: k, label: k })) : [];
                }

                const colKeys = cols.map(c => c.key);
                result += cols.map(c => c.label).join(" | ") + "\n";

                rows.forEach(r => {
                    result += colKeys.map(k => {
                        let val = r[k];
                        if (val && typeof val === 'string' && val.match(/^\d{4}-\d{2}-\d{2}T/)) return val.slice(0, 10);
                        if (val instanceof Date) return val.toISOString().slice(0, 10);
                        return String(val || "").replace(/\n/g, " ").trim();
                    }).join(" | ") + "\n";
                });
                result += "\n";
            }
        } else {
            document.querySelectorAll("table").forEach((table, i) => {
                const caption = table.querySelector("caption");
                const heading = table.closest("section, div")?.querySelector("h1,h2,h3,h4");
                result += "--- " + (caption?.innerText || heading?.innerText || ("Tableau " + (i + 1))) + " ---\n";
                table.querySelectorAll("tr").forEach(row => {
                    const cells = [...row.children].map(c => getCellValue(c));
                    if (cells.some(c => c)) result += cells.join(" | ") + "\n";
                });
                result += "\n";
            });
        }

        return result.slice(0, 40000);
    }

    function getCellValue(cell) {
        if (cell.dataset.value !== undefined) return cell.dataset.value.trim().replace(/\n/g, " ");
        const select = cell.querySelector("select");
        if (select) { const val = select.options[select.selectedIndex]; return (val && val.value && val.value !== "") ? val.text.trim() : "—"; }
        const inp = cell.querySelector("input[type='text'], input:not([type])");
        if (inp) return inp.value.trim() || "—";
        const checkbox = cell.querySelector("input[type='checkbox']");
        if (checkbox) return checkbox.checked ? "✓" : "✗";
        return cell.innerText.trim().replace(/\n/g, " ");
    }

    // ── Send ──────────────────────────────────────────────────────
    async function sendMessage() {
        if (isLoading) return;
        const question = input.value.trim();
        const fileToSend = pendingFile;

        // Il faut au moins un texte ou un fichier
        if (!question && !fileToSend) return;

        const suggestionsEl = document.getElementById("fu-suggestions");
        if (suggestionsEl) suggestionsEl.classList.add("hidden");

        // Afficher message user avec preview fichier
        addUserMessage(question, fileToSend);
        input.value = ""; input.style.height = "auto";

        // Reset upload state
        pendingFile = null;
        previewBar.classList.remove("visible");
        uploadBtn.classList.remove("has-file");

        const typingEl = addTyping();
        isLoading = true; sendBtn.disabled = true;

        try {
            // Construire le contexte enrichi avec le fichier
            let pageContext = extractPageData();
            let promptText = question || "Analyse ce fichier et donne-moi un résumé des informations clés.";

            if (fileToSend) {
                promptText = `[FICHIER JOINT: ${fileToSend.name} (${fileToSend.type.toUpperCase()})]\n\n` +
                    `Contenu extrait:\n${fileToSend.content}\n\n` +
                    (question ? `Question de l'utilisateur: ${question}` : `Analyse ce fichier et donne un résumé structuré des données clés, alertes et points d'attention.`);
            }

            const res = await fetch(API_URL, {
                method: "POST", headers: { "Content-Type": "text/plain" },
                body: JSON.stringify({
                    prompt: promptText,
                    context: pageContext,
                    history: chatHistory.slice(-10)
                })
            });

            const data = await res.json(); typingEl.remove();

            setAiProvider(data?.provider);
            if (data.error) { addBotMessage("❌ Erreur : " + data.error); return; }
            const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text || null;
            if (!reply) { addBotMessage("⚠️ Réponse vide. Vérifiez la console."); console.warn("Structure inattendue :", JSON.stringify(data)); return; }

            streamBotMessage(reply, () => {
                chatHistory.push({ role: "user", content: promptText });
                chatHistory.push({ role: "assistant", content: reply });
                saveSession(); updateContextBanner();
            });
        } catch (err) {
            typingEl.remove();
            addBotMessage("❌ Erreur réseau. Vérifiez votre connexion.");
            console.error(err);
        } finally {
            isLoading = false; sendBtn.disabled = false;
        }
    }

})(); // ── Fin du chatbot IIFE

// ─── Unified Card Action Toolbar ───────────────────────────────
// Regroupe PDF, Image, TP dans une barre unifiée en bas de chaque card.
// Le bouton TP lit toujours state.data.details au moment du CLIC
// pour refléter un TP uploadé sans rechargement du dashboard.
(function initCardToolbar() {

    const TOOLBAR_STYLE_ID = "dbs-card-toolbar-styles";
    if (!document.getElementById(TOOLBAR_STYLE_ID)) {
        const s = document.createElement("style");
        s.id = TOOLBAR_STYLE_ID;
        s.textContent = `
        .dbs-card-toolbar {
            display: flex;
            align-items: center;
            gap: 5px;
            padding: 8px 10px 10px;
            border-top: 0.5px solid var(--color-border-tertiary, #e5e7eb);
            margin-top: 6px;
        }
        .dbs-tb-btn {
            flex: 1;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 4px;
            padding: 6px 0;
            background: var(--color-background-secondary, #f9fafb);
            border: 0.5px solid var(--color-border-tertiary, #e5e7eb);
            border-radius: var(--border-radius-md, 8px);
            cursor: pointer;
            color: var(--color-text-secondary, #6b7280);
            font-size: 11px;
            font-family: inherit;
            transition: background .15s, color .15s, border-color .15s;
            white-space: nowrap;
            line-height: 1;
        }
        .dbs-tb-btn i { font-size: 13px; line-height: 1; }
        .dbs-tb-btn.tb-pdf:hover {
            background: var(--color-background-info, #eff6ff);
            color: var(--color-text-info, #1d4ed8);
            border-color: var(--color-border-info, #93c5fd);
        }
        .dbs-tb-btn.tb-img:hover {
            background: var(--color-background-success, #f0fdf4);
            color: var(--color-text-success, #166534);
            border-color: var(--color-border-success, #86efac);
        }
        .dbs-tb-btn.tb-tp:hover {
            background: var(--color-background-warning, #fffbeb);
            color: var(--color-text-warning, #92400e);
            border-color: var(--color-border-warning, #fcd34d);
        }
        .dbs-tb-btn.tb-tp.has-tp { color: var(--color-text-warning, #92400e); }
        .dbs-tb-btn.tb-img.has-img { color: var(--color-text-success, #166534); }
        .dbs-tb-btn:disabled { opacity: 0.5; cursor: not-allowed; }
        @keyframes dbs-spin { to { transform: rotate(360deg); } }
        .dbs-tb-btn .ti-loader-2 { display: inline-block; animation: dbs-spin .7s linear infinite; }
        .dbs-tp-inline-menu {
            position: absolute;
            bottom: calc(100% + 4px);
            right: 0;
            background: var(--color-background-primary, #fff);
            border: 0.5px solid var(--color-border-secondary, #d1d5db);
            border-radius: var(--border-radius-md, 8px);
            box-shadow: 0 4px 16px rgba(0,0,0,0.12);
            z-index: 999;
            min-width: 168px;
            overflow: hidden;
        }
        .dbs-tp-menu-btn {
            display: flex; align-items: center; gap: 8px;
            width: 100%; padding: 9px 12px;
            background: none; border: none;
            cursor: pointer; font-size: 12px; font-family: inherit;
            color: var(--color-text-primary, #111827); text-align: left;
            transition: background .12s;
        }
        .dbs-tp-menu-btn:hover { background: var(--color-background-secondary, #f9fafb); }
        .dbs-tp-menu-btn:not(:last-child) { border-bottom: 0.5px solid var(--color-border-tertiary, #e5e7eb); }

        /* ── Card redesign ───────────────────────────────────── */
        .dbs-sc {
            background: var(--color-background-primary, #fff);
            border: 0.5px solid var(--color-border-tertiary, #e5e7eb);
            border-radius: 14px;
            overflow: hidden;
            display: flex;
            flex-direction: column;
            transition: box-shadow .18s, transform .18s;
            position: relative;
        }
        .dbs-sc:hover {
            box-shadow: 0 4px 18px rgba(0,0,0,0.09);
            transform: translateY(-1px);
        }
        .dbs-sc-img-wrap {
            width: 100%;
            aspect-ratio: 4/3;
            overflow: hidden;
            background: var(--color-background-secondary, #f3f4f6);
            flex-shrink: 0;
            display: flex;
            align-items: center;
            justify-content: center;
        }
        .dbs-sc-img {
            width: 100%; height: 100%;
            object-fit: cover;
            cursor: zoom-in;
            transition: transform .25s ease;
        }
        .dbs-sc:hover .dbs-sc-img { transform: scale(1.03); }
        .dbs-sc-img-placeholder { background: var(--color-background-secondary, #f3f4f6); }
        .dbs-sc-body {
            display: flex;
            flex-direction: column;
            padding: 11px 12px 0;
            flex: 1;
        }
        .dbs-sc-head {
            display: flex;
            align-items: flex-start;
            justify-content: space-between;
            gap: 6px;
            margin-bottom: 5px;
        }
        .dbs-sc-id { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
        .dbs-sc-code {
            font-size: 13px; font-weight: 600;
            color: var(--color-text-primary, #111827);
            letter-spacing: .01em;
            white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        }
        .dbs-sc-desc {
            font-size: 11px; color: var(--color-text-secondary, #6b7280);
            white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 160px;
        }
        .dbs-sc-sep {
            height: 0.5px;
            background: var(--color-border-tertiary, #e5e7eb);
            margin: 9px 0 8px;
        }
        .dbs-sc-fields {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 7px 10px;
            margin-bottom: 8px;
        }
        .dbs-sf { display: flex; flex-direction: column; gap: 2px; }
        .dbs-sf-full { grid-column: span 2; }
        .dbs-sf-l {
            font-size: 9.5px; font-weight: 500;
            color: var(--color-text-tertiary, #9ca3af);
            text-transform: uppercase; letter-spacing: .06em;
        }
        .dbs-sf-v {
            font-size: 12px; font-weight: 500;
            color: var(--color-text-primary, #111827);
        }
        .dbs-sf-cost { color: var(--color-text-success, #166534) !important; }
        .dbs-fab {
            font-size: 11px; color: var(--color-text-secondary, #6b7280);
            white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        }
        .dbs-sc-status-row {
            display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 7px;
        }
        /* Masquer le bouton PDF flottant injecté par index.html */
        .dbs-pdf-btn { display: none !important; }

        /* ── PPS badge ───────────────────────────────────────── */
        .dbs-pps-badge {
            display: flex; align-items: center; gap: 6px;
            border-radius: 7px; padding: 5px 9px; margin-bottom: 8px;
            border: 0.5px solid;
        }
        .dbs-pps-ok { background: #EAF3DE; border-color: #C0DD97; }
        .dbs-pps-ko { background: #FCEBEB; border-color: #F7C1C1; }
        .dbs-pps-text { display: flex; flex-direction: column; gap: 1px; }
        .dbs-pps-label { font-size: 10.5px; font-weight: 500; }
        .dbs-pps-ok .dbs-pps-label { color: #27500A; }
        .dbs-pps-ko .dbs-pps-label { color: #791F1F; }
        .dbs-pps-date { font-size: 9.5px; }
        .dbs-pps-ok .dbs-pps-date { color: #3B6D11; }
        .dbs-pps-ko .dbs-pps-date { color: #A32D2D; }
        .dbs-pps-badge svg { color: inherit; }
        .dbs-pps-ok svg { color: #27500A; }
        .dbs-pps-ko svg { color: #791F1F; }

        /* ── Delivery badge ──────────────────────────────────── */
        .dbs-sc-status-row { margin-bottom: 8px; }
        .dbs-del-badge {
            display: inline-flex; align-items: center; gap: 4px;
            font-size: 10px; font-weight: 500;
            padding: 4px 9px; border-radius: 20px; border: 0.5px solid;
        }
        .dbs-del-delivered { background: #EAF3DE; color: #27500A; border-color: #C0DD97; }
        .dbs-del-shipped   { background: #E6F1FB; color: #0C447C; border-color: #B5D4F4; }
        .dbs-del-production{ background: #FAEEDA; color: #633806; border-color: #FAC775; }
        `;
        document.head.appendChild(s);
    }

    // ── Lit les données fraîches depuis state au moment de l'appel ──
    function _getLiveRow(styleCode, clientCode) {
        return (window.state?.data?.details || []).find(r =>
            r["Cust Style Ref"] === styleCode &&
            (!clientCode || (r.Client || r["Coll"] || "") === clientCode)
        ) || null;
    }

    function _extractCardData(card) {
        return {
            Style:         card.dataset.styleRaw        || card.dataset.style       || "",
            Description:   card.dataset.descriptionFull || card.dataset.description || "",
            Client:        card.dataset.clientRaw       || card.dataset.client      || "",
            Saison:        card.dataset.saison          || "",
            Dept:          card.dataset.dept            || "",
            "FABRIC": card.dataset.fabric              || "",
            Costing:       card.dataset.costing         || "",
            "Conf Total":  card.dataset.orderQty        || "",
            PSD:           card.dataset.psd             || "",
            "Ex-Fty":      card.dataset.exfty           || "",
            Comments:      card.dataset.comments        || "",
            _imageUrl:     card.dataset.imageUrl        || "",
            photoUrl:      card.dataset.imageUrl        || "",
        };
    }

    // ── Met à jour l'apparence du bouton TP selon l'état actuel ──
    function _refreshTPButton(btnTP, liveUrl) {
        if (liveUrl) {
            btnTP.classList.add("has-tp");
            btnTP.title = "Tech Pack disponible";
            btnTP.innerHTML = `<i class="ti ti-clipboard-check" aria-hidden="true"></i><span>TP</span>`;
        } else {
            btnTP.classList.remove("has-tp");
            btnTP.title = "Ajouter un Tech Pack";
            btnTP.innerHTML = `<i class="ti ti-clipboard-plus" aria-hidden="true"></i><span>TP</span>`;
        }
    }

function injectToolbar(card) {
    if (card.querySelector(".dbs-card-toolbar")) return;

    const styleCode  = card.dataset.styleRaw   || card.dataset.style   || "";
    const clientCode = card.dataset.clientRaw  || card.dataset.client  || "";
    const imageUrl   = (card.dataset.imageUrl  || card.dataset.imageurl || "").trim();

    const initialRow = _getLiveRow(styleCode, clientCode);
    const rowIdx = initialRow?._rowIndex ?? null;

    // ── Badge CRP en overlay haut droite sur l'image ──────────
    const crpRaw = (initialRow?.["CRP Status"] || initialRow?.["CRP_Status"] || "").trim();
    if (crpRaw) {
        const crpNorm = crpRaw.toLowerCase();
        const crpCls  = crpNorm.includes("confirm") ? "crp-badge-confirmed"
                      : crpNorm.includes("project")  ? "crp-badge-projection"
                      : crpNorm.includes("book")      ? "crp-badge-booking"
                      : "";
        if (crpCls) {
            const imgWrap = card.querySelector(".dbs-sc-img-wrap");
            if (imgWrap && !imgWrap.querySelector(".crp-status-badge")) {
                const badge = document.createElement("span");
                badge.className = `crp-status-badge ${crpCls}`;
                badge.innerHTML = `<span class="crp-dot"></span>${esc(crpRaw)}`;
                imgWrap.appendChild(badge);
            }
        }
    }

    // ── Bouton PDF ──────────────────────────────────────────
    const btnPDF = document.createElement("button");
    btnPDF.className = "dbs-tb-btn tb-pdf";
    btnPDF.title = "Télécharger la fiche style en PDF";
    btnPDF.setAttribute("aria-label", "Télécharger fiche style");
    btnPDF.innerHTML = `<i class="ti ti-file-download" aria-hidden="true"></i><span>Fiche</span>`;
    btnPDF.onclick = (e) => {
        e.stopPropagation();
        if (!window.AWCheckers?.generateStylePDF) {
            if (typeof showToast === "function") showToast("Générateur PDF non disponible", "error");
            return;
        }
        btnPDF.disabled = true;
        btnPDF.innerHTML = `<i class="ti ti-loader-2" aria-hidden="true"></i><span>PDF...</span>`;
        const data = _extractCardData(card);
        window.AWCheckers.generateStylePDF(data).finally(() => {
            btnPDF.disabled = false;
            btnPDF.innerHTML = `<i class="ti ti-file-download" aria-hidden="true"></i><span>Fiche</span>`;
        });
    };

    // ── Bouton Image ────────────────────────────────────────
    const btnImg = document.createElement("button");
    btnImg.className = "dbs-tb-btn tb-img" + (imageUrl ? " has-img" : "");
    btnImg.title = imageUrl ? "Changer l'image du style" : "Ajouter une image";
    btnImg.setAttribute("aria-label", imageUrl ? "Changer l'image" : "Ajouter une image");
    btnImg.innerHTML = `<i class="ti ti-photo-up" aria-hidden="true"></i><span>Image</span>`;
    btnImg.onclick = (e) => {
        e.stopPropagation();
        if (!rowIdx) {
            if (typeof showToast === "function") showToast("Ligne introuvable", "error");
            return;
        }
        if (typeof imgOpen === "function") imgOpen(styleCode, rowIdx, imageUrl);
    };

    // ── Bouton Tech Pack ────────────────────────────────────
    const btnTP = document.createElement("button");
    btnTP.className = "dbs-tb-btn tb-tp";
    btnTP.setAttribute("aria-label", "Tech Pack");

    const initialTpUrl = (initialRow?.TP_URL || initialRow?.["TP_URL"] || "").trim();
    _refreshTPButton(btnTP, initialTpUrl);

    btnTP.onclick = (e) => {
        e.stopPropagation();
        document.querySelectorAll(".dbs-tp-inline-menu").forEach(m => m.remove());

        const liveRow   = _getLiveRow(styleCode, clientCode);
        const liveTpUrl = (liveRow?.TP_URL || liveRow?.["TP_URL"] || "").trim();

        _refreshTPButton(btnTP, liveTpUrl);

        if (liveTpUrl) {
            const menu = document.createElement("div");
            menu.className = "dbs-tp-inline-menu";

            const optOpen = document.createElement("button");
            optOpen.className = "dbs-tp-menu-btn";
            optOpen.innerHTML = `<i class="ti ti-external-link" style="font-size:13px;color:var(--color-text-info,#1d4ed8)" aria-hidden="true"></i> Ouvrir le TP`;
            optOpen.onclick = (ev) => { ev.stopPropagation(); window.open(liveTpUrl, "_blank"); menu.remove(); };

            const optEdit = document.createElement("button");
            optEdit.className = "dbs-tp-menu-btn";
            optEdit.innerHTML = `<i class="ti ti-upload" style="font-size:13px;color:var(--color-text-warning,#92400e)" aria-hidden="true"></i> Modifier le TP`;
            optEdit.onclick = (ev) => {
                ev.stopPropagation();
                if (typeof tpOpen === "function") tpOpen(styleCode, rowIdx ?? 2, liveTpUrl);
                menu.remove();
            };

            menu.appendChild(optOpen);
            menu.appendChild(optEdit);

            const toolbar = btnTP.closest(".dbs-card-toolbar");
            if (toolbar) {
                toolbar.style.position = "relative";
                toolbar.appendChild(menu);
            }
            setTimeout(() => {
                document.addEventListener("click", () => menu.remove(), { once: true });
            }, 0);

        } else {
            if (typeof tpOpen === "function") tpOpen(styleCode, rowIdx ?? 2, "");
        }
    };

    // ── Assemblage toolbar ──────────────────────────────────
    const toolbar = document.createElement("div");
    toolbar.className = "dbs-card-toolbar";
    toolbar.appendChild(btnPDF);
    toolbar.appendChild(btnImg);
    toolbar.appendChild(btnTP);
    card.appendChild(toolbar);

    // Supprimer anciens boutons flottants isolés
    card.querySelectorAll(
        ".dbs-sc-tp-wrap, .dbs-sc-tp-btn, .dbs-pdf-btn, .dbs-img-upload-btn"
    ).forEach(el => el.remove());
}

    function scanCards() {
        document.querySelectorAll(".dbs-sc").forEach(injectToolbar);
    }

    new MutationObserver(scanCards).observe(document.body, { childList: true, subtree: true });

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", scanCards);
    } else {
        scanCards();
    }

})();
