
import { signInWithEmailAndPassword, signOut } from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js';
import { doc, getDoc } from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js';
import { auth, db, firebaseReady } from './app-firebase.js';
import { roleHome } from './app-auth.js';

const form = document.querySelector('#login-form');
const msg = document.querySelector('#login-message');
const progress = document.querySelector('#login-progress');
const progressTitle = document.querySelector('#progress-title');
const progressCopy = document.querySelector('#progress-copy');
const submitButton = form.querySelector('button[type="submit"]');

const MIN_ANIMATION_TIME = 2500;

function setLoginLoading(loading, title = 'Preparing your workspace', copy = 'Polishing things up. Just a moment.') {
  progress.hidden = !loading;
  progress.setAttribute('aria-hidden', String(!loading));
  form.setAttribute('aria-busy', String(loading));
  submitButton.disabled = loading;

  if (loading) {
    progressTitle.textContent = title;
    progressCopy.textContent = copy;
  }
}

function waitForAnimation(startTime) {
  const elapsed = Date.now() - startTime;
  const remaining = Math.max(0, MIN_ANIMATION_TIME - elapsed);

  return new Promise(resolve => setTimeout(resolve, remaining));
}

if (!firebaseReady) {
  msg.textContent = 'Setup required: add your Firebase Web App configuration in assets/js/app-firebase.js.';
  submitButton.disabled = true;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();

  if (!firebaseReady || submitButton.disabled) return;

  const email = document.querySelector('#email').value.trim();
  const password = document.querySelector('#password').value;

  msg.textContent = '';

  const animationStart = Date.now();

  setLoginLoading(
    true,
    'Making everything shine...',
    'Cleaning your workspace and preparing your account.'
  );

  try {
    const credential = await signInWithEmailAndPassword(auth, email, password);

    progressTitle.textContent = 'Almost spotless!';
    progressCopy.textContent = 'Finishing your workspace setup.';

    const profileSnapshot = await getDoc(
      doc(db, 'users', credential.user.uid)
    );

    if (!profileSnapshot.exists()) {
      await signOut(auth);
      throw new Error('Your account profile was not found. Contact your KLEENSURE administrator.');
    }

    const profile = profileSnapshot.data();

    if (
      profile.status === 'disabled' ||
      !['admin', 'office', 'leadman', 'client'].includes(profile.role)
    ) {
      await signOut(auth);
      throw new Error('Your account is not active or does not have a valid role. Contact the administrator.');
    }

    progressTitle.textContent = 'Your workspace is ready!';
    progressCopy.textContent = 'Welcome to a cleaner way to work.';

    // Keep the cleaning animation visible before opening the dashboard.
    await waitForAnimation(animationStart);

    location.replace(roleHome(profile.role));

  } catch (error) {
    setLoginLoading(false);

    msg.textContent = error.code === 'auth/invalid-credential'
      ? 'Email or password is incorrect.'
      : (error.message || 'Unable to sign in. Please try again.');
  }
});
