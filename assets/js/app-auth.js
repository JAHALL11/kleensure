import { onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js';
import { doc, getDoc } from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js';
import { auth, db, firebaseReady } from './app-firebase.js';

export function waitForSession() {
  return new Promise((resolve, reject) => {
    if (!firebaseReady) { reject(new Error('Firebase is not configured. Update assets/js/app-firebase.js first.')); return; }
    const unsub = onAuthStateChanged(auth, async user => {
      unsub();
      if (!user) { resolve(null); return; }
      try {
        const snap = await getDoc(doc(db, 'users', user.uid));
        if (!snap.exists()) { await signOut(auth); resolve(null); return; }
        const profile = snap.data();
        if (profile.status === 'disabled') { await signOut(auth); resolve(null); return; }
        resolve({ user, profile });
      } catch (error) { reject(error); }
    }, reject);
  });
}

export async function requireRole(allowedRoles) {
  const session = await waitForSession();
  if (!session) { location.href = '../auth/auth-login.html'; throw new Error('Authentication required.'); }
  if (!allowedRoles.includes(session.profile.role)) {
    const target = roleHome(session.profile.role);
    location.href = target;
    throw new Error('You do not have permission to open this page.');
  }
  return session;
}

export function roleHome(role) {
  const routes = {
    admin: '../admin/admin-dashboard.html',
    office: '../office/office-dashboard.html',
    leadman: '../leadman/leadman-dashboard.html',
    crew: '../crew/crew-dashboard.html',
    client: '../client/client-dashboard.html'
  };
  return routes[role] || '../auth/auth-login.html';
}

export async function logout() {
  await signOut(auth);
  location.href = '../auth/auth-login.html';
}
