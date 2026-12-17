/* ═══ ORCHESTRA — thème clair / sombre ═══
   Par défaut : clair. Le sombre est en construction (Paramètres › Thème).
   Chargé dans <head> pour éviter un flash de couleur au démarrage. */
(function () {
    var KEY = "orc_theme";
    function get() { try { return localStorage.getItem(KEY) === "dark" ? "dark" : "light"; } catch (e) { return "light"; } }
    function apply(t) {
        if (t === "dark") document.documentElement.setAttribute("data-theme", "dark");
        else document.documentElement.removeAttribute("data-theme");
    }
    apply(get());

    window.orcSetTheme = function (t) {
        try { localStorage.setItem(KEY, t); } catch (e) { }
        apply(t);
        var sub = document.getElementById("sp-theme-sub");
        if (sub) sub.textContent = label(t);
    };
    function label(t) { return t === "dark" ? "Sombre (en construction)" : "Clair"; }

    /* Bouton dans Paramètres, juste après « Google Apps Script URL » */
    function settingsItem() {
        var gas = document.getElementById("sp-item-gas");
        if (!gas) return false;
        if (document.getElementById("sp-item-theme")) return true;
        var b = document.createElement("button");
        b.className = "sp-item"; b.id = "sp-item-theme";
        b.onclick = function () { window.orcSetTheme(get() === "dark" ? "light" : "dark"); };
        b.innerHTML =
            '<div class="sp-item-icon" style="background:#E8F0FE;color:#1A73E8">' +
            '<svg viewBox="0 0 24 24"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg></div>' +
            '<div class="sp-item-body"><div class="sp-item-title">Thème</div>' +
            '<div class="sp-item-sub" id="sp-theme-sub">' + label(get()) + '</div></div>' +
            '<div class="sp-item-arrow"><svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg></div>';
        gas.parentNode.insertBefore(b, gas.nextSibling);
        return true;
    }

    /* ═══ Mode sombre : fenêtres pop-up ═══
       Les fenêtres (confirmations, imports, détails, panneaux…) viennent de beaucoup de fichiers
       avec des couleurs claires écrites en dur. En mode sombre, dès qu'une fenêtre claire s'ouvre,
       on lui ajoute la classe « orc-inv » : elle est convertie en sombre (voir css/orc-dark.css). */
    function lum(c) {
        var m = (c || "").match(/[\d.]+/g); if (!m) return 0;
        var a = m[3] === undefined ? 1 : +m[3]; if (a < .85) return 0;
        return (0.3 * m[0] + 0.59 * m[1] + 0.11 * m[2]) / 255;
    }
    var SKIP = { "layout-body": 1, "app-auth-spinner": 1 };
    function isLightCard(el) {
        var r = el.getBoundingClientRect();
        if (r.width < 120 || r.height < 40) return false;
        var cs = getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden") return false;
        return lum(cs.backgroundColor) > .82;
    }
    function scanPopups() {
        if (get() !== "dark") return;
        var kids = document.body ? document.body.children : [];
        for (var i = 0; i < kids.length; i++) {
            var top = kids[i];
            if (SKIP[top.id] || top.tagName === "SCRIPT" || top.tagName === "STYLE") continue;
            if (top.classList.contains("orc-inv")) continue;
            var pos = getComputedStyle(top).position;
            if (pos !== "fixed" && pos !== "absolute") continue;
            if (isLightCard(top)) { top.classList.add("orc-inv"); continue; }
            // Chercher la carte claire à l'intérieur du fond assombri (3 niveaux)
            var found = null, lvl = [top];
            for (var d = 0; d < 3 && !found; d++) {
                var next = [];
                for (var j = 0; j < lvl.length && !found; j++) {
                    var ch = lvl[j].children;
                    for (var k = 0; k < ch.length; k++) {
                        if (ch[k].closest(".orc-inv")) continue;
                        if (isLightCard(ch[k])) { found = ch[k]; break; }
                        next.push(ch[k]);
                    }
                }
                lvl = next;
            }
            if (found) found.classList.add("orc-inv");
        }
    }
    var scanT = null;
    function queueScan() { if (scanT) return; scanT = setTimeout(function () { scanT = null; try { scanPopups(); } catch (e) { } }, 60); }
    function startPopupWatch() {
        if (!document.body) return;
        new MutationObserver(queueScan).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style", "open"] });
        setInterval(queueScan, 1200);
        queueScan();
    }
    window.orcScanPopups = scanPopups;
    function init() {
        startPopupWatch();
        var n = 0;
        var t = setInterval(function () { if (settingsItem() || ++n > 60) clearInterval(t); }, 500);
        // Le panneau peut être reconstruit : on vérifie de temps en temps
        setInterval(function () { try { settingsItem(); } catch (e) { } }, 2000);
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
    else init();
})();
