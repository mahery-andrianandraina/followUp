// ============================================================
// AW27 CHECKERS – Authentication & User Config (Firebase)
// ============================================================

const firebaseConfig = {
    apiKey: "AIzaSyDYJbYbux0k8yY5OknmxOpw_DwrP7VKVp8",
    authDomain: "aw27-checkers.firebaseapp.com",
    projectId: "aw27-checkers",
    storageBucket: "aw27-checkers.firebasestorage.app",
    messagingSenderId: "122592404616",
    appId: "1:122592404616:web:499d21cd64baf6bdea6b3d",
    measurementId: "G-4MT37M3HGK"
};

// ─── Initialisation Firebase ──────────────────────────────────
firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();
const db = firebase.firestore();

// Activer la persistance hors ligne pour Firestore (pour supporter les connexions lentes)
db.enablePersistence().catch((err) => {
    if (err.code === 'failed-precondition') {
        console.warn("[AW27 Auth] Persistance Firestore impossible (plusieurs onglets ouverts)");
    } else if (err.code === 'unimplemented') {
        console.warn("[AW27 Auth] Le navigateur ne supporte pas la persistance");
    }
});

const provider = new firebase.auth.GoogleAuthProvider();
provider.setCustomParameters({ prompt: "select_account" });

// ─── État auth global ─────────────────────────────────────────
window.currentUser = null;

// ─── Helper : page courante ───────────────────────────────────
function isPage(name) {
    return window.location.pathname.endsWith(name);
}

// ─── Connexion Google via POPUP ───────────────────────────────
// signInWithPopup est la méthode correcte pour GitHub Pages
// (signInWithRedirect nécessite Firebase Hosting)
async function signInWithGoogle() {
    const btn = document.getElementById("btn-google-signin");
    if (btn) { btn.disabled = true; btn.classList.add("loading"); }

    try {
        const result = await auth.signInWithPopup(provider);
        // Popup réussie → traiter l'utilisateur immédiatement
        await handleUser(result.user);
    } catch (err) {
        console.error("Auth error:", err);
        if (err.code === "auth/popup-closed-by-user" || err.code === "auth/cancelled-popup-request") {
            showAuthError("Connexion annulée. Réessayez.");
        } else if (err.code === "auth/popup-blocked") {
            showAuthError("Popup bloquée par le navigateur. Autorisez les popups pour ce site.");
        } else {
            showAuthError("Erreur de connexion. Réessayez.");
        }
        if (btn) { btn.disabled = false; btn.classList.remove("loading"); }
    }
}

// ─── Déconnexion ──────────────────────────────────────────────
async function signOut() {
    // Oublier la photo / le nom affichés sur l'écran « Vérification de la session »
    try { localStorage.removeItem("orc_last_user"); } catch (_) {}
    // Effacer les conversations de MaherIA : le compte suivant ne doit pas les voir
    try { if (typeof window.fuClearAllChats === "function") window.fuClearAllChats();
          Object.keys(sessionStorage).filter(k => k.startsWith("aw27_chat_session")).forEach(k => sessionStorage.removeItem(k)); } catch (_) {}
    await auth.signOut();
    window.currentUser = null;
    window.location.href = "login.html";
}

// ─── Protection des pages autres que login ────────────────────
// Sur index.html : vérifier que la session est active
let _whitelistUnsubscribe = null;

if (!isPage("login.html") && !isPage("access-request.html")) {
    if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' || window.location.protocol === 'file:' || !window.location.hostname) {
        const mockUser = {
            uid: "mock-uid",
            email: "mcformation1@gmail.com",
            displayName: "Utilisateur Test",
            photoURL: "",
            gasUrl: "https://script.google.com/macros/s/mock-gas-url/exec"
        };
        db.collection("users").doc("mock-uid").get().then((doc) => {
            if (doc.exists && doc.data().gasUrl) {
                mockUser.gasUrl = doc.data().gasUrl;
                console.log("[AW27 Auth] URL GAS récupérée depuis Firestore pour mock-uid :", mockUser.gasUrl);
            }
            window.currentUser = mockUser;
            window.GOOGLE_APPS_SCRIPT_URL = mockUser.gasUrl;
            if (typeof onAuthReady === "function") onAuthReady();
        }).catch((err) => {
            console.warn("[AW27 Auth] Erreur lors de la récupération de mock-uid Firestore, utilisation des valeurs par défaut:", err);
            window.currentUser = mockUser;
            window.GOOGLE_APPS_SCRIPT_URL = mockUser.gasUrl;
            if (typeof onAuthReady === "function") onAuthReady();
        });
    } else {
        console.log("[AW27 Auth] Configuration de l'écouteur onAuthStateChanged...");
        auth.onAuthStateChanged(async (firebaseUser) => {
            console.log("[AW27 Auth] onAuthStateChanged déclenché. Utilisateur :", firebaseUser ? firebaseUser.email : "non connecté");
            if (!firebaseUser) {
                if (_whitelistUnsubscribe) { _whitelistUnsubscribe(); _whitelistUnsubscribe = null; }
                console.log("[AW27 Auth] Aucun utilisateur connecté. Redirection vers login.html.");
                window.location.href = "login.html";
                return;
            }

            console.log("[AW27 Auth] Utilisateur connecté trouvé. Lancement de handleUser...");
            await handleUser(firebaseUser);

            // ── Listener temps réel whitelist ─────────────────────
            // Déconnecte l'user immédiatement si l'admin révoque son accès
            if (_whitelistUnsubscribe) _whitelistUnsubscribe();
            console.log("[AW27 Auth] Configuration du listener de whitelist temps réel...");
            _whitelistUnsubscribe = db.collection("whitelist")
                .doc(firebaseUser.email)
                .onSnapshot((doc) => {
                    const isApproved = doc.exists && doc.data().status === "approved";
                    console.log("[AW27 Auth Whitelist] Listener déclenché. Approuvé :", isApproved);
                    if (!isApproved) {
                        console.warn("[AW27 Auth Whitelist] Accès révoqué par l'administrateur ! Déconnexion...");
                        auth.signOut().then(() => {
                            window.location.href = "login.html";
                        });
                    }
                }, (err) => {
                    console.error("[AW27 Auth Whitelist] Erreur listener whitelist:", err);
                    auth.signOut().then(() => { window.location.href = "login.html"; });
                });
        });
    }
}


// ══════════════════════════════════════════════════════════════
// HELPERS / UTILS
// ══════════════════════════════════════════════════════════════
function timeoutPromise(promise, ms, errorMsg) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            reject(new Error(errorMsg || "Délai d'attente dépassé"));
        }, ms);
        promise.then(
            (res) => {
                clearTimeout(timer);
                resolve(res);
            },
            (err) => {
                clearTimeout(timer);
                reject(err);
            }
        );
    });
}

// ══════════════════════════════════════════════════════════════
// LOGIQUE CENTRALE : handleUser
// ══════════════════════════════════════════════════════════════
async function handleUser(firebaseUser) {
    const email = firebaseUser.email;
    console.log("[AW27 Auth] handleUser démarré pour l'email :", email);

    try {
        // ── Étape 1 : Vérifier whitelist ──────────────────────
        console.log("[AW27 Auth] handleUser - Étape 1 : Récupération du document whitelist pour", email);
        const whitelistDoc = await timeoutPromise(
            db.collection("whitelist").doc(email).get(),
            10000,
            "Impossible de contacter la base de données (connexion trop lente)."
        );
        console.log("[AW27 Auth] handleUser - Whitelist récupéré. Existe :", whitelistDoc.exists);
        const isApproved = whitelistDoc.exists && whitelistDoc.data().status === "approved";

        if (!isApproved) {
            console.warn("[AW27 Auth] handleUser - L'utilisateur n'est pas approuvé dans la whitelist. Redirection...");
            // Non autorisé → déconnecter puis rediriger
            const url = "access-request.html"
                + "?email=" + encodeURIComponent(email)
                + "&name=" + encodeURIComponent(firebaseUser.displayName || "")
                + "&photo=" + encodeURIComponent(firebaseUser.photoURL || "");

            await auth.signOut();
            window.location.replace(url);
            return;
        }

        // ── Étape 2 : Charger URL GAS ─────────────────────────
        console.log("[AW27 Auth] handleUser - Étape 2 : Récupération du profil utilisateur Firestore pour UID :", firebaseUser.uid);
        const userDoc = await timeoutPromise(
            db.collection("users").doc(firebaseUser.uid).get(),
            10000,
            "Impossible de charger le profil utilisateur (connexion trop lente)."
        );
        console.log("[AW27 Auth] handleUser - Profil utilisateur récupéré. Existe :", userDoc.exists);
        let gasUrl = null;

        if (userDoc.exists && userDoc.data().gasUrl) {
            // Priorité au choix de l'utilisateur (mis à jour via les paramètres)
            gasUrl = userDoc.data().gasUrl;
            console.log("[AW27 Auth] handleUser - URL GAS récupérée depuis le profil utilisateur :", gasUrl);
        } else if (whitelistDoc.data().gasUrl) {
            // Fallback : URL par défaut injectée par l'admin dans la whitelist
            gasUrl = whitelistDoc.data().gasUrl;
            console.log("[AW27 Auth] handleUser - URL GAS récupérée depuis le document whitelist :", gasUrl);
        }

        if (gasUrl) {
            window.currentUser = {
                uid: firebaseUser.uid,
                email: firebaseUser.email,
                displayName: firebaseUser.displayName,
                photoURL: firebaseUser.photoURL,
                gasUrl: gasUrl
            };

            // Sauvegarde dans le profil utilisateur pour consistance
            if (!userDoc.exists || userDoc.data().gasUrl !== gasUrl) {
                console.log("[AW27 Auth] handleUser - Synchronisation du profil utilisateur Firestore...");
                await db.collection("users").doc(firebaseUser.uid).set({
                    email: firebaseUser.email,
                    displayName: firebaseUser.displayName,
                    photoURL: firebaseUser.photoURL || "",
                    gasUrl: gasUrl,
                    createdAt: firebase.firestore.FieldValue.serverTimestamp(),
                    updatedAt: firebase.firestore.FieldValue.serverTimestamp()
                }, { merge: true }).catch(err => console.warn("Could not sync user doc", err));
            }

            if (isPage("login.html")) {
                console.log("[AW27 Auth] handleUser - Redirection vers index.html.");
                window.location.href = "index.html";
            } else {
                console.log("[AW27 Auth] handleUser - Session prête ! Lancement du callback onAuthReady().");
                onAuthReady();
            }

        } else {
            console.warn("[AW27 Auth] handleUser - Aucune URL GAS configurée pour cet utilisateur.");
            // Pas de gasUrl -> Etape de configuration
            if (isPage("login.html")) {
                showGasSetupStep(firebaseUser);
            } else {
                window.location.href = "login.html?setup=1";
            }
        }

    } catch (err) {
        console.error("Firestore error in handleUser:", err);
        try {
            const label = document.querySelector("#app-auth-spinner .aas-label");
            if (label) {
                label.innerHTML = `<span style="color:#ef4444; font-weight: 600; display:block; margin-bottom:8px;">Erreur de connexion</span><span style="font-size:11.5px; color:#5f6368; display:block; line-height:1.4;">${err.message}</span><br><button onclick="window.location.reload()" style="background:#0284c7; color:white; border:none; padding:7px 14px; border-radius:6px; cursor:pointer; font-size:11.5px; font-weight:600; font-family:inherit; transition: background .15s;" onmouseover="this.style.background='#0369a1'" onmouseout="this.style.background='#0284c7'">Actualiser la page</button>`;
                const dots = document.querySelector("#app-auth-spinner .aas-spinner");
                if (dots) dots.style.display = "none";
            } else {
                if (typeof hideAppSpinner === "function") hideAppSpinner();
                alert("Erreur de chargement du profil Firebase: " + err.message);
            }
        } catch (_) {
            if (typeof hideAppSpinner === "function") hideAppSpinner();
            alert("Erreur de chargement du profil Firebase: " + err.message);
        }
        showAuthError("Erreur de chargement du profil : " + err.message);
    }
}

// ─── Sauvegarder le GAS URL dans Firestore ────────────────────
async function saveGasUrl(firebaseUser, gasUrl) {
    const btn = document.getElementById("btn-save-gas");
    if (btn) { btn.disabled = true; btn.textContent = "Enregistrement…"; }

    if (!gasUrl || !gasUrl.startsWith("https://script.google.com/")) {
        showGasError("URL invalide. Elle doit commencer par https://script.google.com/");
        if (btn) { btn.disabled = false; btn.textContent = "Accéder au Dashboard"; }
        return;
    }

    try {
        await db.collection("users").doc(firebaseUser.uid).set({
            email: firebaseUser.email,
            displayName: firebaseUser.displayName,
            photoURL: firebaseUser.photoURL || "",
            gasUrl: gasUrl,
            createdAt: firebase.firestore.FieldValue.serverTimestamp(),
            updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true });

        window.currentUser = {
            uid: firebaseUser.uid,
            email: firebaseUser.email,
            displayName: firebaseUser.displayName,
            photoURL: firebaseUser.photoURL,
            gasUrl: gasUrl
        };

        window.location.href = "index.html";

    } catch (err) {
        console.error("Firestore save error:", err);
        showGasError("Erreur d'enregistrement. Vérifiez vos droits Firestore.");
        if (btn) { btn.disabled = false; btn.textContent = "Accéder au Dashboard"; }
    }
}

// ─── Mettre à jour le GAS URL ─────────────────────────────────
async function updateGasUrl(newUrl) {
    if (!window.currentUser) return;
    if (!newUrl || !newUrl.startsWith("https://script.google.com/")) {
        showToast("URL Google Apps Script invalide", "error");
        return;
    }
    try {
        await db.collection("users").doc(window.currentUser.uid).update({
            gasUrl: newUrl,
            updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        window.currentUser.gasUrl = newUrl;
        window.GOOGLE_APPS_SCRIPT_URL = newUrl; // FIX: Mise à jour de la variable globale
        showToast("URL Google Sheet mise à jour ✓", "success");
        await fetchAllData();
    } catch (err) {
        console.error(err);
        showToast("Erreur lors de la mise à jour", "error");
    }
}

// ─── Callback app prête (index.html) ──────────────────────────
function onAuthReady() {
    if (typeof initApp === "function") initApp();
}

// ─── Helpers UI ───────────────────────────────────────────────
function showAuthError(msg) {
    const el = document.getElementById("auth-error");
    if (el) { el.textContent = msg; el.style.display = "block"; }
}
function showGasError(msg) {
    const el = document.getElementById("gas-error");
    if (el) { el.textContent = msg; el.style.display = "block"; }
}

let _pendingFirebaseUser = null;

function showGasSetupStep(firebaseUser) {
    _pendingFirebaseUser = firebaseUser;
    const stepLogin = document.getElementById("step-login");
    const stepGas = document.getElementById("step-gas");
    const userName = document.getElementById("setup-user-name");
    const userEmail = document.getElementById("setup-user-email");
    const userPhoto = document.getElementById("setup-user-photo");

    if (stepLogin) stepLogin.style.display = "none";
    if (stepGas) stepGas.style.display = "flex";
    if (userName) userName.textContent = firebaseUser.displayName || firebaseUser.email;
    if (userEmail) userEmail.textContent = firebaseUser.email;
    if (userPhoto && firebaseUser.photoURL) {
        userPhoto.src = firebaseUser.photoURL;
        userPhoto.style.display = "block";
    }
}

function submitGasUrl() {
    const input = document.getElementById("gas-url-input");
    if (!input || !_pendingFirebaseUser) return;
    saveGasUrl(_pendingFirebaseUser, input.value.trim());
}
