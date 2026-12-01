import { createUserWithEmailAndPassword, deleteUser } from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js';
import { doc, setDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js';
import { auth, db, firebaseReady } from './app-firebase.js';

const form = document.querySelector('#client-register-form');
const button = document.querySelector('#client-register-submit');
const message = document.querySelector('#client-register-message');

if (!firebaseReady) {
  message.textContent = 'KLEENSURE registration is temporarily unavailable. Please try again later.';
  button.disabled = true;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!firebaseReady || button.disabled) return;
  message.textContent = '';
  const data = new FormData(form);
  const companyName = String(data.get('companyName') || '').trim();
  const contactPerson = String(data.get('contactPerson') || '').trim();
  const email = String(data.get('email') || '').trim().toLowerCase();
  const phone = String(data.get('phone') || '').trim();
  const alternatePhone = String(data.get('alternatePhone') || '').trim();
  const accountType = String(data.get('accountType') || '');
  const address = String(data.get('address') || '').trim();
  const password = String(data.get('password') || '');
  const confirmPassword = String(data.get('confirmPassword') || '');

  if (password.length < 8) { message.textContent = 'Use a password with at least 8 characters.'; return; }
  if (password !== confirmPassword) { message.textContent = 'The passwords do not match.'; return; }
  if (!data.get('consent')) { message.textContent = 'Please confirm the information and privacy consent.'; return; }

  button.disabled = true;
  button.textContent = 'Creating account…';
  let credential = null;
  try {
    credential = await createUserWithEmailAndPassword(auth, email, password);
    const uid = credential.user.uid;
    const profile = {
      displayName: companyName,
      companyName,
      contactPerson,
      email,
      phone,
      alternatePhone,
      address,
      accountType,
      role: 'client',
      status: 'active',
      locationConsent: false,
      createdAt: serverTimestamp()
    };
    await setDoc(doc(db, 'users', uid), profile);
    await setDoc(doc(db, 'clients', uid), {
      clientUid: uid,
      clientName: companyName,
      companyName,
      contactPerson,
      email,
      phone,
      alternatePhone,
      address,
      accountType,
      createdAt: serverTimestamp()
    });
    message.style.color = '#067647';
    message.textContent = 'Your client account is ready. Opening your portal…';
    form.reset();
    location.replace('../client/client-dashboard.html');
  } catch (error) {
    if (credential?.user) {
      try { await deleteUser(credential.user); } catch (cleanupError) { console.error('Account cleanup failed:', cleanupError); }
    }
    const code = error?.code || '';
    message.style.color = '#b42318';
    message.textContent = code === 'auth/email-already-in-use'
      ? 'An account already exists for this email. Please sign in instead.'
      : code === 'auth/weak-password'
        ? 'Please choose a stronger password.'
        : (error?.message || 'Unable to create your account. Please try again.');
    button.disabled = false;
    button.textContent = 'Create client account →';
  }
});
