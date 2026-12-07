import { initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyAf6SPZ1YKlh3jZaREzWIa3IEWby4FEzkk",
  authDomain: "expensetracker-6d4d3.firebaseapp.com",
  projectId: "expensetracker-6d4d3",
  storageBucket: "expensetracker-6d4d3.firebasestorage.app",
  messagingSenderId: "562456408774",
  appId: "1:562456408774:web:daefd00c70253e18ce5dc7",
  measurementId: "G-1JYYXSSC3F"
};

const local = import.meta.env?.DEV && import.meta.env.VITE_USE_EMULATORS === "true";
const app = initializeApp(local ? { ...firebaseConfig, projectId: "demo-expense-tracker" } : firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

if (local) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099");
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
}

export { app, auth, db };
