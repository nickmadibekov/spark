// Firebase web-app config for spark's own Firebase project.
//
// Project: spark-21cf4, web app "spark-web". From: Firebase console -> Project settings (gear)
// -> General -> Your apps -> Web app -> "Config".
//
// This file is public by design: the apiKey identifies the project, it is not a password.
// What protects the data is firebase/firestore.rules (participants can only add their own data,
// nobody can read from the browser).
//
// Test runs (?emulator=1) ignore this file and use the local emulator instead.

window.FIREBASE_CONFIG = {
  apiKey: "AIzaSyBDjOU9p7bLHig1TGm6s29H4tmoqjYUrUY",
  authDomain: "spark-21cf4.firebaseapp.com",
  projectId: "spark-21cf4",
  storageBucket: "spark-21cf4.firebasestorage.app",
  messagingSenderId: "580619020873",
  appId: "1:580619020873:web:bea87979927251e2e66d98",
};
