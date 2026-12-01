import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js';
import { getFirestore } from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js';
import { getStorage } from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-storage.js';
import { getAnalytics, isSupported } from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-analytics.js';

// Firebase Web App configuration supplied for the KLEENSURE project.
// These browser configuration values identify the Firebase project. Do not add
// Firebase Admin SDK service-account keys or other private credentials here.
export const firebaseConfig = {
  apiKey: 'AIzaSyDseoYo8ZkajBRmzM2YtHTI3IT1BA0nQMA',
  authDomain: 'kleensure-e25f0.firebaseapp.com',
  projectId: 'kleensure-e25f0',
  storageBucket: 'kleensure-e25f0.firebasestorage.app',
  messagingSenderId: '445532579527',
  appId: '1:445532579527:web:e2b7b9ff5a24b45f59c0e2',
  measurementId: 'G-Z2G46PSV1B'
};

const requiredConfigKeys = ['apiKey', 'authDomain', 'projectId', 'appId'];
export const firebaseReady = requiredConfigKeys.every((key) => {
  const value = firebaseConfig[key];
  return typeof value === 'string' && value.length > 0 && !value.startsWith('REPLACE_');
});

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);

// Analytics is optional. Authentication and Firestore must continue working
// in browsers/environments where Firebase Analytics is not supported.
export const analyticsReady = isSupported()
  .then((supported) => (supported ? getAnalytics(app) : null))
  .catch((error) => {
    console.info('Firebase Analytics is unavailable in this browser:', error?.message || error);
    return null;
  });
