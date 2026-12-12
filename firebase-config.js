import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

/**
 * Configuración pública del proyecto web en Firebase Console
 * (Configuración del proyecto -> Tus apps -> App web).
 * No incluir storageBucket porque esta aplicación no utiliza Firebase Storage.
 */
const firebaseConfig = {
  apiKey: "AIzaSyA3OsSDQs11xCuc1b01prZBrIJUywkMZXE",
  authDomain: "ruta-nocturna-f9c4b.firebaseapp.com",
  projectId: "ruta-nocturna-f9c4b",
  messagingSenderId: "811818395974",
  appId: "1:811818395974:web:6134272646ca56bc30dd47"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
