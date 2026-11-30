import { startPage } from './app-pages.js';
startPage('office-stock-monitoring').catch(error => {
  console.error(error);
  const app = document.querySelector('#app');
  if (app) app.innerHTML = `<main class="fatal-error"><h1>Unable to open page</h1><p>${String(error.message || error)}</p><a href="../auth/auth-login.html">Return to sign in</a></main>`;
});
