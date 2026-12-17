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
    function init() {
        var n = 0;
        var t = setInterval(function () { if (settingsItem() || ++n > 60) clearInterval(t); }, 500);
        // Le panneau peut être reconstruit : on vérifie de temps en temps
        setInterval(function () { try { settingsItem(); } catch (e) { } }, 2000);
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
    else init();
})();
