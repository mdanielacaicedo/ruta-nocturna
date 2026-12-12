import {
  GoogleAuthProvider,
  browserLocalPersistence,
  getRedirectResult,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  signOut
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  collection,
  getDocsFromServer,
  limit,
  query
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { auth, db } from "./firebase-config.js";

const elements = {
  authGate: document.getElementById("auth-gate"),
  authLoading: document.getElementById("auth-loading"),
  authLoadingText: document.getElementById("auth-loading-text"),
  authMessage: document.getElementById("auth-message"),
  authActions: document.getElementById("auth-actions"),
  btnLogin: document.getElementById("btn-google-login"),
  btnRedirect: document.getElementById("btn-google-redirect"),
  btnRetry: document.getElementById("btn-retry-access"),
  btnGateLogout: document.getElementById("btn-gate-logout"),
  appHeader: document.getElementById("app-header"),
  appRoot: document.getElementById("app-root")
};

let authorizedUser = null;
let verificationSeq = 0;
let pendingMessage = null;
let isInitialized = false;

function createGoogleProvider() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  return provider;
}

function isNetworkError(error) {
  if (!navigator.onLine) {
    return true;
  }
  const code = error?.code ?? "";
  return (
    code === "auth/network-request-failed" ||
    code === "unavailable" ||
    code === "deadline-exceeded"
  );
}

function showMessage(text, variant = "error") {
  elements.authMessage.textContent = text;
  elements.authMessage.dataset.variant = variant;
  elements.authMessage.hidden = false;
}

function clearMessage() {
  elements.authMessage.textContent = "";
  delete elements.authMessage.dataset.variant;
  elements.authMessage.hidden = true;
}

function setLoading(isLoading, label = "Verificando sesión...") {
  elements.authLoadingText.textContent = label;
  elements.authLoading.hidden = !isLoading;
  elements.authActions.hidden = isLoading;
  elements.btnLogin.disabled = isLoading;
  elements.btnRedirect.disabled = isLoading;
  elements.btnRetry.disabled = isLoading;
  elements.btnGateLogout.disabled = isLoading;
}

function resetGateButtons() {
  elements.btnLogin.hidden = false;
  elements.btnRedirect.hidden = true;
  elements.btnRetry.hidden = true;
  elements.btnGateLogout.hidden = true;
}

function deactivateAppRoot() {
  const wasAuthorized = authorizedUser !== null;
  authorizedUser = null;

  elements.appHeader.replaceChildren();
  elements.appHeader.hidden = true;
  elements.appHeader.setAttribute("aria-hidden", "true");

  elements.appRoot.replaceChildren();
  elements.appRoot.hidden = true;
  elements.appRoot.setAttribute("aria-hidden", "true");

  elements.authGate.hidden = false;

  if (wasAuthorized) {
    window.dispatchEvent(new CustomEvent("ruta:signedout"));
  }
}

function renderAuthorizedHeader(user) {
  const brand = document.createElement("div");
  brand.className = "app-header-brand";

  const title = document.createElement("p");
  title.className = "app-header-title";
  title.textContent = "Ruta Nocturna — Nuestro Mapa";

  const userLabel = document.createElement("p");
  userLabel.className = "app-header-user";
  userLabel.textContent = user.displayName || "Sesión autorizada";

  brand.append(title, userLabel);

  const logoutBtn = document.createElement("button");
  logoutBtn.type = "button";
  logoutBtn.className = "btn btn-ghost btn-logout";
  logoutBtn.textContent = "Cerrar sesión";
  logoutBtn.addEventListener("click", () => {
    void logout();
  });

  elements.appHeader.replaceChildren(brand, logoutBtn);
}

function activateAppRoot(user) {
  authorizedUser = user;
  clearMessage();
  setLoading(false);

  renderAuthorizedHeader(user);
  elements.authGate.hidden = true;

  elements.appHeader.hidden = false;
  elements.appHeader.setAttribute("aria-hidden", "false");

  elements.appRoot.hidden = false;
  elements.appRoot.setAttribute("aria-hidden", "false");

  window.dispatchEvent(
    new CustomEvent("ruta:authorized", {
      detail: { user }
    })
  );
}

async function verifyFirestoreAccess() {
  const accessQuery = query(collection(db, "paradas"), limit(1));
  await getDocsFromServer(accessQuery);
}

async function denyAndSignOut(messageText = "Esta cuenta no tiene acceso.") {
  pendingMessage = { text: messageText, variant: "error" };
  deactivateAppRoot();

  try {
    if (auth.currentUser) {
      await signOut(auth);
    }
  } catch {
    // Si falla el cierre de sesión remoto, igual se bloquea la vista local.
  }

  if (!auth.currentUser) {
    setLoading(false);
    resetGateButtons();
    if (pendingMessage) {
      showMessage(pendingMessage.text, pendingMessage.variant);
      pendingMessage = null;
    }
  }
}

function showNetworkRetryState() {
  deactivateAppRoot();
  setLoading(false);
  elements.btnLogin.hidden = true;
  elements.btnRedirect.hidden = true;
  elements.btnRetry.hidden = false;
  elements.btnGateLogout.hidden = false;
  showMessage(
    "Sin conexión a internet. No se pudo comprobar el acceso. Verifica tu red e inténtalo de nuevo.",
    "error"
  );
}

async function handleAuthState(user) {
  const currentSeq = ++verificationSeq;

  if (!user) {
    deactivateAppRoot();
    setLoading(false);
    resetGateButtons();

    if (pendingMessage) {
      showMessage(pendingMessage.text, pendingMessage.variant);
      pendingMessage = null;
    }
    return;
  }

  deactivateAppRoot();
  setLoading(true, "Verificando acceso...");

  try {
    await verifyFirestoreAccess();

    if (currentSeq !== verificationSeq) {
      return;
    }

    activateAppRoot(user);
  } catch (error) {
    if (currentSeq !== verificationSeq) {
      return;
    }

    if (isNetworkError(error)) {
      showNetworkRetryState();
      return;
    }

    if (error?.code === "permission-denied") {
      await denyAndSignOut("Esta cuenta no tiene acceso.");
      return;
    }

    console.error("Error al verificar acceso:", error?.code ?? error);
    await denyAndSignOut("No se pudo iniciar sesión. Inténtalo de nuevo.");
  }
}

async function handleLoginError(error) {
  const code = error?.code ?? "";

  if (code === "auth/popup-blocked" || code === "auth/operation-not-supported-in-this-environment") {
    setLoading(false);
    resetGateButtons();
    elements.btnRedirect.hidden = false;
    showMessage(
      "El navegador bloqueó la ventana emergente. Puedes usar el inicio de sesión por redirección.",
      "info"
    );
    return;
  }

  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
    setLoading(false);
    resetGateButtons();
    showMessage("Inicio de sesión cancelado por el usuario.", "info");
    return;
  }

  if (isNetworkError(error)) {
    setLoading(false);
    resetGateButtons();
    showMessage("Sin conexión a internet. Comprueba tu red e inténtalo de nuevo.", "error");
    return;
  }

  console.error("Error de inicio de sesión:", code || error);
  await denyAndSignOut("No se pudo iniciar sesión. Inténtalo de nuevo.");
}

async function handlePopupSignIn() {
  clearMessage();
  resetGateButtons();

  if (!navigator.onLine) {
    showMessage("Sin conexión a internet. Comprueba tu red e inténtalo de nuevo.", "error");
    return;
  }

  setLoading(true, "Abriendo Google...");

  try {
    await signInWithPopup(auth, createGoogleProvider());
  } catch (error) {
    await handleLoginError(error);
  }
}

async function handleRedirectSignIn() {
  clearMessage();

  if (!navigator.onLine) {
    showMessage("Sin conexión a internet. Comprueba tu red e inténtalo de nuevo.", "error");
    return;
  }

  setLoading(true, "Redirigiendo a Google...");

  try {
    await signInWithRedirect(auth, createGoogleProvider());
  } catch (error) {
    await handleLoginError(error);
  }
}

export async function logout() {
  clearMessage();
  pendingMessage = null;
  deactivateAppRoot();
  setLoading(true, "Cerrando sesión...");

  try {
    await signOut(auth);
  } catch (error) {
    if (isNetworkError(error)) {
      setLoading(false);
      resetGateButtons();
      showMessage("No hay conexión para cerrar sesión en el servidor.", "error");
      return;
    }
    setLoading(false);
    resetGateButtons();
  }
}

export function getAuthorizedUser() {
  return authorizedUser;
}

export async function initAuth() {
  if (isInitialized) {
    return;
  }
  isInitialized = true;

  deactivateAppRoot();
  setLoading(true, "Verificando sesión...");

  elements.btnLogin.addEventListener("click", () => {
    void handlePopupSignIn();
  });

  elements.btnRedirect.addEventListener("click", () => {
    void handleRedirectSignIn();
  });

  elements.btnRetry.addEventListener("click", () => {
    void handleAuthState(auth.currentUser);
  });

  elements.btnGateLogout.addEventListener("click", () => {
    void logout();
  });

  try {
    await setPersistence(auth, browserLocalPersistence);
  } catch {
    // Si el navegador restringe el almacenamiento local, Firebase usa persistencia en memoria.
  }

  try {
    await getRedirectResult(auth);
  } catch (error) {
    if (isNetworkError(error)) {
      pendingMessage = {
        text: "Sin conexión a internet al completar el inicio de sesión.",
        variant: "error"
      };
    } else if (
      error?.code === "auth/popup-closed-by-user" ||
      error?.code === "auth/cancelled-popup-request"
    ) {
      pendingMessage = {
        text: "Inicio de sesión cancelado por el usuario.",
        variant: "info"
      };
    } else {
      console.error("Error de redirección al iniciar sesión:", error?.code ?? error);
      pendingMessage = {
        text: "No se pudo iniciar sesión. Inténtalo de nuevo.",
        variant: "error"
      };
      if (auth.currentUser) {
        try {
          await signOut(auth);
        } catch {
          // Bloqueo mantenido en cliente.
        }
      }
    }
  }

  onAuthStateChanged(auth, (user) => {
    void handleAuthState(user);
  });
}

void initAuth();
