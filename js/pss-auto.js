// ══════════════════════════════════════════════════════════════
//  ORCHESTRA — Lignes PSS automatiques (feuille « Pre Shipment »)
//
//  Règle : dès que la PSD d'un style (Details › PSD) est dépassée,
//  une ligne est ajoutée automatiquement dans Pre Shipment si ce style
//  n'en a pas encore. Elle est marquée Source = « Auto » pour la
//  distinguer des lignes saisies à la main (Source vide / « Manuel »).
//
//  • « All OK » / « In House » dans PSD ne sont pas des dates → ignorés.
//  • Couleurs : Details n'a pas de colonne couleur. Elles sont prises dans
//    Sample et Ordering (lignes du même style, code CTL) → une ligne par couleur.
//    Aucune couleur trouvée → une seule ligne, couleur vide à compléter.
//  • Destinations : chaque couleur est créée 3 fois (HEADQUARTERS, MAURITIUS, ARRAS).
//    Les lignes Auto déjà existantes sans destination sont complétées :
//    la ligne reçoit HEADQUARTERS et les 2 autres destinations sont ajoutées.
//  • Si le style a déjà au moins une ligne dans Pre Shipment (Style = CTL ref
//    ou Description = Cust Style Ref), rien n'est ajouté.
//  • Déclenché après chaque chargement / actualisation des données.
// ══════════════════════════════════════════════════════════════
(function () {
    "use strict";

    const SHEET_KEY = "preship";
    // Une ligne PSS par destination (pour chaque couleur)
    const DESTINATIONS = ["HEADQUARTERS", "MAURITIUS", "ARRAS"];
    let _running = false;
    const _created = new Set();   // évite les doublons pendant la session

    const norm = v => String(v || "").replace(/[\s\-_]/g, "").toLowerCase();
    const pad = n => String(n).padStart(2, "0");
    const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

    function parseD(v) {
        if (!v) return null;
        if (v instanceof Date) return isNaN(v) ? null : v;
        const s = String(v).trim();
        if (/^(all\s*ok|in\s*house)/i.test(s)) return null;
        let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
        if (/^\d{4}-\d{2}-\d{2}T/.test(s)) { const d = new Date(s); return isNaN(d) ? null : d; }
        m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
        if (m) {
            const a = +m[1], b = +m[2];
            // J/M/AAAA si le jour > 12, sinon M/J/AAAA (format du Sheet)
            return a > 12 ? new Date(+m[3], b - 1, a) : new Date(+m[3], a - 1, b);
        }
        return null;
    }

    // Couleurs connues d'un style, d'après Sample et Ordering (sans doublon)
    function colorsOf(ctl, cust) {
        const st = window.state;
        const keys = [ctl, cust].filter(Boolean).map(norm);
        const seen = new Map();
        [...(st?.data?.sample || []), ...(st?.data?.ordering || [])].forEach(x => {
            const sty = norm(x.Style), desc = norm(x.Description);
            if (!keys.includes(sty) && !keys.includes(desc)) return;
            String(x.Color || "").split(/[\/,;]+/).map(c => c.trim()).filter(Boolean).forEach(c => {
                const k = c.toUpperCase();
                if (!seen.has(k)) seen.set(k, c.toUpperCase());
            });
        });
        return [...seen.values()];
    }

    const _filled = new Set();
    // Copie propre d'une ligne (sans champs internes de l'app, dates au format AAAA-MM-JJ)
    function cleanRow(r) {
        const o = {};
        Object.keys(r).forEach(k => {
            if (k.startsWith("_")) return;
            const v = r[k];
            o[k] = v instanceof Date ? iso(v) : (/^\d{4}-\d{2}-\d{2}T/.test(String(v || "")) ? iso(new Date(v)) : v);
        });
        return o;
    }
    // Lignes Auto (créées avant l'ajout des destinations) dont la Destination est vide
    function autoRowsWithoutDestination() {
        const ps = window.state?.data?.[SHEET_KEY] || [];
        const out = [];
        ps.forEach(row => {
            if (!/^auto/i.test(String(row.Source || "")) || String(row.Destination || "").trim() || !row._rowIndex) return;
            const id = norm(row.Style) + "|" + norm(row.Color) + "|" + row._rowIndex;
            if (_filled.has(id)) return;
            const sameDest = ps.filter(x => norm(x.Style) === norm(row.Style) && norm(x.Color) === norm(row.Color))
                .map(x => String(x.Destination || "").trim().toUpperCase()).filter(Boolean);
            out.push({ id, row, missing: DESTINATIONS.slice(1).filter(d => !sameDest.includes(d)) });
        });
        return out;
    }

    function stylesToCreate() {
        const st = window.state;
        const details = st?.data?.details || [];
        const ps = st?.data?.[SHEET_KEY] || st?.data?.preShipment || [];
        const today = new Date(); today.setHours(0, 0, 0, 0);

        const existing = new Set();
        ps.forEach(x => { if (x.Style) existing.add(norm(x.Style)); if (x.Description) existing.add(norm(x.Description)); });

        return details.map(r => {
            const psd = parseD(r.PSD);
            if (!psd) return null;
            const p0 = new Date(psd); p0.setHours(0, 0, 0, 0);
            if (p0 > today) return null;                        // PSD pas encore passée
            const ctl = String(r.CTLStyleRef || "").trim();
            const cust = String(r["Cust Style Ref"] || "").trim();
            const id = norm(ctl || cust);
            if (!id || _created.has(id)) return null;
            // Sets (ORB14261T / ORB14261P) : chaque pièce a sa ligne PSS → on compare le numéro CTL ;
            // le nom ne sert que si le style n'a pas de numéro
            // Une ligne PSS au numéro du set (…S) couvre déjà les pièces …T et …P
            const setNo = ctl ? norm(ctl).replace(/(\d)[tp]$/, "$1s") : "";
            if (ctl ? (existing.has(norm(ctl)) || existing.has(setNo)) : (cust && existing.has(norm(cust)))) return null;
            return { r, psd: p0, id, ctl, cust };
        }).filter(Boolean);
    }

    async function run() {
        if (_running) return;
        const st = window.state;
        if (!st?._loadedOnce || !st?.data?.details?.length) return;
        if (typeof window.sendRequest !== "function") return;
        if (!window.GOOGLE_APPS_SCRIPT_URL || window.GOOGLE_APPS_SCRIPT_URL === "YOUR_WEB_APP_URL_HERE") return;

        const todo = stylesToCreate();
        const fill = autoRowsWithoutDestination();
        if (!todo.length && !fill.length) return;

        _running = true;
        let ok = 0;
        try {
            // 1. Lignes Auto existantes sans destination → HEADQUARTERS + copies MAURITIUS / ARRAS
            for (const f of fill) {
                try {
                    const { _rowIndex, ...rest } = f.row;
                    await window.sendRequest("UPDATE", { rowIndex: _rowIndex, data: { Destination: DESTINATIONS[0] } }, SHEET_KEY);
                    ok++;
                    for (const dest of f.missing) {
                        await window.sendRequest("CREATE", { data: { ...cleanRow(rest), Destination: dest } }, SHEET_KEY);
                        ok++;
                    }
                } catch (e) {
                    console.warn("[PSS auto] Complétion des destinations impossible pour", f.row.Style, e);
                }
                _filled.add(f.id);
            }

            for (const t of todo) {
                const fr = t.psd.toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" });
                const colors = colorsOf(t.ctl, t.cust);
                _created.add(t.id);   // ne pas réessayer en boucle pendant cette session
                for (const color of (colors.length ? colors : [""])) {
                    for (const dest of DESTINATIONS) {
                        const data = {
                            Source:      "Auto",
                            Saison:      t.r.SEASON || t.r["Full Season"] || "",
                            Client:      t.r.Client || "",
                            Style:       t.ctl || t.cust,
                            Description: t.cust,
                            Color:       color,
                            PSD:         iso(t.psd),
                            Destination: dest,
                            Comments:    `Créée automatiquement : PSD dépassée (${fr})` + (color ? "" : " · couleur à compléter")
                        };
                        try {
                            await window.sendRequest("CREATE", { data }, SHEET_KEY);
                            ok++;
                        } catch (e) {
                            console.warn("[PSS auto] Création impossible pour", data.Style, color, dest, e);
                        }
                    }
                }
            }
        } finally {
            _running = false;
        }

        if (ok) {
            if (typeof window.showToast === "function") {
                window.showToast(`⚡ Pre Shipment : ${ok} ligne${ok > 1 ? "s" : ""} PSS créée${ok > 1 ? "s" : ""} ou complétée${ok > 1 ? "s" : ""} automatiquement (PSD dépassée · 3 destinations)`, "info", 5000);
            }
            // Recharger en silence pour récupérer les nouvelles lignes (avec leur numéro de ligne)
            if (typeof window.fetchAllData === "function") setTimeout(() => window.fetchAllData(), 800);
        }
    }

    // Après chaque recalcul des alertes (= après chaque chargement / actualisation)
    document.addEventListener("sa:updated", () => setTimeout(run, 1200));
    window.runPssAuto = run;
})();
