/* ═══ ORCHESTRA — logos des outils (partagés : page de connexion + écran de chargement) ═══
   Logos originaux dessinés pour l'app (pas de logos de marque). */
(function () {
            const W = "#fff";
            window.ORC_TOOLS = [
                { t: "PSD Commitment", d: "Commitments, risques et compte à rebours J- pour chaque style.", bg: "linear-gradient(145deg,#5b9bff,#1a5fd6)", edge: "#123f91", c: "#4285F4",
                  svg: `<svg viewBox="0 0 64 64"><rect x="8" y="12" width="48" height="44" rx="9" fill="${W}"/><rect x="8" y="12" width="48" height="14" rx="7" fill="#d2e3fc"/><rect x="8" y="20" width="48" height="6" fill="#d2e3fc"/>
                        <rect x="18" y="6" width="6" height="12" rx="3" fill="#0b3d91"/><rect x="40" y="6" width="6" height="12" rx="3" fill="#0b3d91"/>
                        <text x="32" y="44" text-anchor="middle" font-family="Google Sans,Arial" font-weight="700" font-size="15" fill="#1a5fd6">J-7</text>
                        <circle cx="49" cy="49" r="10" fill="#34A853" stroke="${W}" stroke-width="3"/><path d="M44.5 49l3 3 6-6" stroke="${W}" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>` },
                { t: "Scan AWB · DHL", d: "Statut des AWB DHL lu dans vos mails et mis à jour tout seul.", bg: "linear-gradient(145deg,#ffd54a,#f2a900)", edge: "#a86f00", c: "#F9AB00",
                  svg: `<svg viewBox="0 0 64 64"><path d="M32 6l22 11v26L32 56 10 43V17z" fill="#c98a12"/><path d="M32 6l22 11-22 11-22-11z" fill="#f6d28a"/><path d="M32 28v28L10 43V17z" fill="#e3a73a"/>
                        <rect x="35" y="31" width="15" height="17" rx="2" fill="${W}" transform="skewY(-26) translate(0 18)"/>
                        <g transform="skewY(-26) translate(0 18)" fill="#202124"><rect x="37" y="33" width="1.6" height="11"/><rect x="39.6" y="33" width="1" height="11"/><rect x="41.6" y="33" width="2.2" height="11"/><rect x="44.8" y="33" width="1" height="11"/><rect x="46.6" y="33" width="1.8" height="11"/></g>
                        <rect x="4" y="34" width="56" height="3" rx="1.5" fill="#ea4335" opacity=".9"/></svg>` },
                { t: "Dispatch", d: "Envois, approvals client, PDF joints et relances automatiques.", bg: "linear-gradient(145deg,#b06bff,#7b2fe0)", edge: "#4d1b96", c: "#9334E6",
                  svg: `<svg viewBox="0 0 64 64"><path d="M6 30L58 8 46 56 32 40z" fill="${W}"/><path d="M32 40l26-32-36 28z" fill="#e1c8ff"/><path d="M32 40l-4 14 8-9z" fill="#c9a6ff"/>
                        <circle cx="50" cy="48" r="9" fill="#34A853" stroke="${W}" stroke-width="3"/><path d="M46 48l3 3 5-5" stroke="${W}" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>` },
                { t: "Ordering", d: "Commandes d'accessoires, PI, Ready Date et livraisons.", bg: "linear-gradient(145deg,#3ccf6e,#138a3e)", edge: "#0b5b28", c: "#34A853",
                  svg: `<svg viewBox="0 0 64 64"><path d="M6 12h8l6 28h30l6-20H17" stroke="${W}" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
                        <rect x="24" y="22" width="11" height="12" rx="2.5" fill="#fdd663"/><rect x="37" y="18" width="12" height="16" rx="2.5" fill="#f28b82"/>
                        <circle cx="25" cy="50" r="5" fill="${W}"/><circle cx="45" cy="50" r="5" fill="${W}"/></svg>` },
                { t: "Sample & PSS", d: "Envois des samples et pre-shipments, reliés au Dispatch.", bg: "linear-gradient(145deg,#ff7a6b,#d93025)", edge: "#8f1d16", c: "#EA4335",
                  svg: `<svg viewBox="0 0 64 64"><path d="M22 8l-14 8 5 12 6-3v31h26V25l6 3 5-12-14-8c-1 5-5 8-10 8s-9-3-10-8z" fill="${W}"/>
                        <path d="M22 8c1 5 5 8 10 8s9-3 10-8" stroke="#f6aea9" stroke-width="2.5" fill="none"/>
                        <path d="M40 36h12l4 4-4 4H40z" fill="#fdd663"/><circle cx="43.5" cy="40" r="1.6" fill="#b06000"/></svg>` },
                { t: "Style Components", d: "Trims de chaque style (boutons, zips, étiquettes) et rapport PDF.", bg: "linear-gradient(145deg,#4b8dff,#1b3fa8)", edge: "#0f2665", c: "#1A73E8",
                  svg: `<svg viewBox="0 0 64 64"><circle cx="21" cy="21" r="13" fill="${W}"/><g fill="#1b3fa8"><circle cx="17" cy="17" r="2.4"/><circle cx="25" cy="17" r="2.4"/><circle cx="17" cy="25" r="2.4"/><circle cx="25" cy="25" r="2.4"/></g>
                        <rect x="38" y="8" width="16" height="22" rx="3" fill="#fdd663"/><rect x="38" y="13" width="16" height="3" fill="#e8a400"/><rect x="38" y="22" width="16" height="3" fill="#e8a400"/>
                        <path d="M10 42l22 0" stroke="${W}" stroke-width="0"/><rect x="10" y="38" width="44" height="18" rx="4" fill="#d2e3fc"/>
                        <path d="M14 47h36" stroke="#1b3fa8" stroke-width="3" stroke-dasharray="3 3"/><rect x="44" y="42" width="8" height="10" rx="2" fill="#1b3fa8"/></svg>` },
                { t: "Alertes", d: "La cloche regroupe retards, relances et approvals à suivre.", bg: "linear-gradient(145deg,#ffa24a,#e8640a)", edge: "#9a3f00", c: "#E8710A",
                  svg: `<svg viewBox="0 0 64 64"><path d="M32 8c-10 0-16 8-16 17v12l-6 7v3h44v-3l-6-7V25c0-9-6-17-16-17z" fill="${W}"/><path d="M25 50a7 7 0 0014 0z" fill="${W}"/>
                        <circle cx="47" cy="14" r="9" fill="#d93025" stroke="${W}" stroke-width="3"/><text x="47" y="18.5" text-anchor="middle" font-family="Google Sans,Arial" font-weight="700" font-size="12" fill="${W}">3</text></svg>` },
                { t: "Import Excel", d: "Styles, Dispatch et PSD importés depuis vos fichiers .xlsx.", bg: "linear-gradient(145deg,#27b36a,#0b6b3a)", edge: "#06401f", c: "#188038",
                  svg: `<svg viewBox="0 0 64 64"><rect x="10" y="8" width="38" height="48" rx="6" fill="${W}"/><g fill="#b7e1c6"><rect x="15" y="16" width="12" height="7" rx="1.5"/><rect x="30" y="16" width="13" height="7" rx="1.5"/><rect x="15" y="26" width="12" height="7" rx="1.5"/><rect x="30" y="26" width="13" height="7" rx="1.5"/><rect x="15" y="36" width="12" height="7" rx="1.5"/></g>
                        <circle cx="46" cy="46" r="12" fill="#1e8e3e" stroke="${W}" stroke-width="3"/><path d="M46 39v13M40.5 46.5L46 52l5.5-5.5" stroke="${W}" stroke-width="3.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>` }
            ];

    /* Une icône 3D : couches d'épaisseur + face avant + face arrière */
    window.orcToolTile = function (o, size, depth, delay) {
        const h = depth || Math.round(size / 11);
        let layers = "";
        for (let z = -h + 2; z < h - 1; z += (2 * h - 4) / 3) layers += `<i style="transform:translateZ(${z}px)"></i>`;
        return `<div class="tile" style="--s:${size}px;--h:${h}px;--bg:${o.bg};--edge:${o.edge};--glow:${o.c}88;--delay:-${delay || 0}s">
            ${layers}<div class="face back">${o.svg}</div><div class="face front">${o.svg}</div></div>`;
    };
})();
