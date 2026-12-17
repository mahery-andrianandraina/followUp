/* ═══ ORCHESTRA — écran « Vérification de la session / chargement des données » ═══
   - Fond sombre (comme la page de connexion) au lieu du fond blanc
   - Carte en verre au centre (photo, checklist, barre 4 couleurs : inchangées)
   - Les logos 3D des outils flottent autour, chacun avec un mouvement aléatoire
   - Ils s'allument un par un pendant le chargement des données
   Dépend de : js/orc-tools.js (logos) et showAppSpinner() de app.js */
(function () {
    if (window.__orcVerifySceneHooked) return;
    window.__orcVerifySceneHooked = true;

    function css() {
        if (document.getElementById("orc-vs-css")) return;
        const st = document.createElement("style");
        st.id = "orc-vs-css";
        st.textContent = `
        #app-auth-spinner .orc-v, [data-theme="dark"] #app-auth-spinner .orc-v {
            background: #1c1d21; overflow: hidden; color: #e3e3e3;
        }
        #app-auth-spinner .orc-v::before { content: ""; position: absolute; inset: 0; pointer-events: none;
            background: radial-gradient(700px 500px at 18% 25%, rgba(66,133,244,.20), transparent 60%),
                        radial-gradient(600px 500px at 85% 75%, rgba(234,67,53,.12), transparent 60%),
                        radial-gradient(500px 400px at 80% 15%, rgba(147,52,230,.14), transparent 60%),
                        radial-gradient(500px 400px at 20% 85%, rgba(52,168,83,.10), transparent 60%); }

        /* Carte en verre */
        #app-auth-spinner .orc-v-box { position: relative; z-index: 2; padding: 34px 38px 26px; border-radius: 28px;
            background: rgba(40,42,48,.55); border: 1px solid rgba(255,255,255,.10);
            backdrop-filter: blur(18px) saturate(1.2); -webkit-backdrop-filter: blur(18px) saturate(1.2);
            box-shadow: 0 30px 80px rgba(0,0,0,.45), inset 0 1px 0 rgba(255,255,255,.08); animation: orcVsIn .5s cubic-bezier(.2,.8,.2,1); }
        @keyframes orcVsIn { from { opacity: 0; transform: translateY(14px) scale(.97); } to { opacity: 1; transform: none; } }
        #app-auth-spinner .orc-v-brand, #app-auth-spinner .orc-v-brand svg { color: #fff !important; }
        #app-auth-spinner .orc-v-name { color: #f1f3f4 !important; }
        #app-auth-spinner .orc-v-mail { color: #9aa0a6 !important; }
        #app-auth-spinner .orc-v-anon { background: #3c4043; color: #9aa0a6; }
        #app-auth-spinner .orc-v-badge { border-color: #2a2c31 !important; }
        #app-auth-spinner .orc-v-st { color: #80868b; }
        #app-auth-spinner .orc-v-st.cur { color: #8ab4f8 !important; }
        #app-auth-spinner .orc-v-st.ok { color: #e3e3e3 !important; }
        #app-auth-spinner .orc-v-st .sub { color: #9aa0a6; }
        #app-auth-spinner .orc-v-st .ic .i-wait circle { stroke: #5f6368; }
        #app-auth-spinner .orc-v-bar { background: rgba(255,255,255,.12) !important; }
        #app-auth-spinner .orc-v-pct { color: #9aa0a6; }
        #app-auth-spinner .orc-vs-ready { margin-top: 10px; min-height: 18px; font-size: 12.5px; color: #9aa0a6; text-align: center; }
        #app-auth-spinner .orc-vs-ready b { color: #e3e3e3; font-weight: 500; }

        /* Ciel de logos */
        #app-auth-spinner .orc-vs-sky { position: absolute; inset: 0; z-index: 1; perspective: 1100px; pointer-events: none; }
        #app-auth-spinner .orc-vs-it { position: absolute; transform-style: preserve-3d; will-change: transform; }
        #app-auth-spinner .orc-vs-it .tile { position: absolute; width: var(--s); height: var(--s); margin: calc(var(--s) / -2) 0 0 calc(var(--s) / -2);
            transform-style: preserve-3d; will-change: transform; }
        #app-auth-spinner .orc-vs-it .tile > i { position: absolute; inset: 0; border-radius: 26%; background: var(--edge); }
        #app-auth-spinner .orc-vs-it .face { position: absolute; inset: 0; border-radius: 26%; overflow: hidden; display: flex; align-items: center; justify-content: center;
            background: var(--bg); box-shadow: inset 0 2px 0 rgba(255,255,255,.35), inset 0 -3px 0 rgba(0,0,0,.18); }
        #app-auth-spinner .orc-vs-it .face::before { content: ""; position: absolute; inset: 0; background: linear-gradient(155deg, rgba(255,255,255,.38), rgba(255,255,255,0) 42%); }
        #app-auth-spinner .orc-vs-it .face::after { content: ""; position: absolute; inset: 0; background: rgba(28,29,33,.62); transition: opacity .5s ease; }
        #app-auth-spinner .orc-vs-it.lit .face::after { opacity: 0; }
        #app-auth-spinner .orc-vs-it .face svg { position: relative; width: 66%; height: 66%; }
        #app-auth-spinner .orc-vs-it .face.front { transform: translateZ(var(--h)); }
        #app-auth-spinner .orc-vs-it .face.back { transform: rotateY(180deg) translateZ(var(--h)); }
        #app-auth-spinner .orc-vs-it.pop .face.front { box-shadow: inset 0 2px 0 rgba(255,255,255,.35), 0 0 0 3px rgba(255,255,255,.8), 0 0 26px var(--glow); }
        `;
        document.head.appendChild(st);
    }

    // Positions (en %) autour de la carte centrale
    const POS_WIDE = [[10, 22], [22, 64], [9, 84], [30, 12], [71, 13], [90, 30], [79, 70], [91, 88]];
    const POS_NARROW = [[12, 7], [38, 5], [64, 7], [89, 6], [11, 94], [37, 96], [63, 94], [89, 95]];

    function decorate() {
        const root = document.getElementById("app-auth-spinner");
        const tools = window.ORC_TOOLS;
        if (!root || root.dataset.scene || !tools) return;
        root.dataset.scene = "1";
        css();
        const v = root.querySelector(".orc-v");
        const box = root.querySelector(".orc-v-box");
        if (!v || !box) return;

        const load = root.querySelector(".orc-v-load");
        const ready = document.createElement("div");
        ready.className = "orc-vs-ready";
        if (load) load.appendChild(ready);

        const sky = document.createElement("div");
        sky.className = "orc-vs-sky";
        v.insertBefore(sky, v.firstChild);

        const narrow = innerWidth < 700;
        const POS = narrow ? POS_NARROW : POS_WIDE;
        const R = (a, b) => a + Math.random() * (b - a);
        const items = tools.map((o, k) => {
            const size = Math.round((narrow ? 46 : 74) * R(.8, 1.15));
            const el = document.createElement("div");
            el.className = "orc-vs-it";
            el.style.left = POS[k % POS.length][0] + "%";
            el.style.top = POS[k % POS.length][1] + "%";
            el.innerHTML = window.orcToolTile(o, size);
            sky.appendChild(el);
            return { el, tile: el.firstElementChild, o,
                ry: R(-40, 40), vy: 0, ty: R(-30, 30), next: 0,
                ax: R(14, 34), ay: R(12, 30), fx: R(.25, .6), fy: R(.3, .7), ph: R(0, 6.3), ph2: R(0, 6.3),
                tilt: R(8, 20), ft: R(.4, 1) };
        });

        // Ordre d'allumage au hasard pendant le chargement
        const order = items.map((_, k) => k).sort(() => Math.random() - .5);
        let litCount = 0;
        const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
        const pctEl = root.querySelector("#progress-percentage");

        function lightUpTo(n) {
            while (litCount < n && litCount < items.length) {
                const it = items[order[litCount]];
                it.el.classList.add("lit", "pop");
                it.ty = (Math.random() < .5 ? -1 : 1) * 720;   // petit tour de joie
                it.next = performance.now() + 700;
                setTimeout(() => it.el.classList.remove("pop"), 900);
                ready.innerHTML = `<b>${it.o.t}</b> prêt`;
                litCount++;
            }
        }

        let lastCheck = 0, prev = 0;
        function frame(t) {
            if (!document.body.contains(root)) return;          // écran fermé → on arrête
            const dt = Math.min(.05, (t - (prev || t)) / 1000); prev = t;

            if (t - lastCheck > 150) {
                lastCheck = t;
                const pct = parseInt((pctEl && pctEl.textContent) || "0", 10) || 0;
                if (root.classList.contains("loading")) lightUpTo(Math.floor(pct / 100 * items.length));
                else if (root.classList.contains("ok")) lightUpTo(1);
                if (root.classList.contains("out")) lightUpTo(items.length);
            }
            if (!reduce) {
                const sec = t / 1000;
                items.forEach(m => {
                    if (t > m.next) {
                        const r = Math.random();
                        m.ty = r < .2 ? (Math.random() < .5 ? -1 : 1) * R(300, 600)
                             : r < .4 ? 0 : (Math.random() - .5) * 70;
                        m.next = t + (r < .2 ? 900 : R(1500, 5000));
                    }
                    m.vy += (m.ty - m.vy) * Math.min(1, dt * 2);
                    m.ry += m.vy * dt;
                    const x = Math.sin(sec * m.fx + m.ph) * m.ax;
                    const y = Math.cos(sec * m.fy + m.ph2) * m.ay;
                    const rx = Math.sin(sec * m.ft + m.ph) * m.tilt;
                    const rz = Math.sin(sec * m.ft * .7 + m.ph2) * 8;
                    m.tile.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) rotateX(${rx.toFixed(1)}deg) rotateY(${m.ry.toFixed(1)}deg) rotateZ(${rz.toFixed(1)}deg)`;
                });
            }
            requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
    }

    // Brancher sur showAppSpinner (app.js) — une seule fois
    const orig = window.showAppSpinner;
    if (typeof orig === "function") {
        window.showAppSpinner = function () {
            const r = orig.apply(this, arguments);
            try { decorate(); } catch (e) { console.warn("verify-scene", e); }
            return r;
        };
    }
    // Si l'écran est déjà là (script chargé après coup)
    if (document.readyState !== "loading") { try { decorate(); } catch (e) { } }
})();
