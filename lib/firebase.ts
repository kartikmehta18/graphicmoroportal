import { getApp, getApps, initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth } from "firebase/auth";
import { connectFirestoreEmulator, initializeFirestore } from "firebase/firestore";

export const usingEmulators = process.env.NEXT_PUBLIC_USE_EMULATORS === "1";

// A Firebase web config identifies the project; it is not a secret.
// Access is controlled by firestore.rules.
const config = {
  apiKey: "AIzaSyD2Cmr8ZFGoJKWHpiGmNlulevN69hbsH4U",
  authDomain: "gmupdates.firebaseapp.com",
  projectId: usingEmulators ? "demo-gmupdates" : "gmupdates",
  storageBucket: "gmupdates.firebasestorage.app",
  messagingSenderId: "843633821504",
  appId: "1:843633821504:web:e859dd35e2c82143365ca5",
  measurementId: "G-YEEC9S21TF",
};

const fresh = getApps().length === 0;
export const app = fresh ? initializeApp(config) : getApp();
export const auth = getAuth(app);
export const db = initializeFirestore(app, { ignoreUndefinedProperties: true });

if (fresh && usingEmulators) {
  const [host, port] = (process.env.NEXT_PUBLIC_TEST_DB_ADDRESS || "127.0.0.1:8080").split(":");
  connectAuthEmulator(auth, `http://${process.env.NEXT_PUBLIC_TEST_LOGIN_ADDRESS || "127.0.0.1:9099"}`, { disableWarnings: true });
  connectFirestoreEmulator(db, host, Number(port));
}

export async function startAnalytics() {
  if (usingEmulators || process.env.NODE_ENV !== "production") return;
  const { getAnalytics, isSupported } = await import("firebase/analytics");
  if (await isSupported()) getAnalytics(app);
}
