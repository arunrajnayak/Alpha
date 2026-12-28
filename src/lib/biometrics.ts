import { startAuthentication, startRegistration } from '@simplewebauthn/browser';

export async function access(op: string, data: object = {}) {
  const res = await fetch('/api/access', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ op, ...data }),
  });
  if (!res.ok) {
    if (res.status === 429) throw Error('Too many attempts. Try again in 15 minutes.');
    if (res.status === 503) throw Error('Set PORTFOLIO_PIN_HASH on the server to enable login.');
    if (res.status === 403) throw Error('Lock Alpha and unlock with your passcode first.');
    if (res.status === 401 && op === 'pin') throw Error('Incorrect passcode.');
    throw Error('Could not complete verification. Please try again.');
  }
  return res.json();
}

export async function passkey(register: boolean) {
  if (!window.PublicKeyCredential) throw Error('Passkeys require a supported browser and HTTPS.');
  try {
    if (register) {
      const response = await startRegistration({ optionsJSON: await access('register') });
      await access('enroll', { response });
    } else {
      const response = await startAuthentication({ optionsJSON: await access('login') });
      await access('verify', { response });
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'Error') throw error;
    throw Error('Passkey cancelled or unavailable. You can use your passcode.');
  }
}

export function clearPrivateData() {
  try {
    for (const key of ['alpha-query-cache','rebalance-draft-v1','rebalance-draft-v2','alpha_biometric_credential_id']) {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
    }
  } catch { /* Browser storage may be unavailable. */ }
}

export async function lockPortfolio() {

  document.title = 'Alpha';
  clearPrivateData();
  try {
    await access('lock');
    try { localStorage.setItem('alpha-lock', String(Date.now())); } catch {}
    location.replace('/unlock');
  } catch (error) {
    window.alert('Could not lock your session. Check your connection and try again.');
    throw error;
  }
}
