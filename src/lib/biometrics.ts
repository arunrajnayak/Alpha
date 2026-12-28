import { startAuthentication, startRegistration } from '@simplewebauthn/browser';

export async function access(op: string, data: object = {}) {
  const res = await fetch('/api/access', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ op, ...data }),
  });
  if (!res.ok) {
    if (res.status === 429) throw Error('Too many attempts. Try again in 15 minutes.');
    if (res.status === 503) throw Error('Set PORTFOLIO_PIN_HASH on the server to enable login.');
    if (res.status === 403) throw Error('Turn privacy on, then unlock with your passcode first.');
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
      return access('verify', { response });
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'Error') throw error;
    throw Error('Passkey cancelled or unavailable. You can use your passcode.');
  }
}

// The local marker is only a UI preference. Verification always runs on the server.
const enrolledKey = 'alpha_passkey_enrolled';
const enabledKey = 'alpha_biometric_enabled';
export const tabKey = 'alpha_verified_view';
export const lockKey = 'alpha-lock';

export async function isBiometricSupported() {
  try {
    return !!window.PublicKeyCredential &&
      await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch { return false; }
}

export function isBiometricEnrolled() {
  try { return localStorage.getItem(enrolledKey) === 'true'; } catch { return false; }
}

export function isBiometricRequirementEnabled() {
  try { return localStorage.getItem(enabledKey) !== 'false'; } catch { return true; }
}

export function setBiometricRequirementEnabled(enabled: boolean) {
  try { localStorage.setItem(enabledKey, String(enabled)); } catch {}
}

async function biometricAction(action: 'register' | 'test' | 'remove') {
  try {
    if (action === 'remove') await access('remove');
    else if (action === 'test') {
      const response = await startAuthentication({ optionsJSON: await access('login') });
      await access('test', { response });
    } else await passkey(true);
    try { localStorage.setItem(enrolledKey, String(action !== 'remove')); } catch {}
    if (action === 'register') setBiometricRequirementEnabled(true);
    return { success: true, cancelled: false, error: '' };
  } catch (e) {
    return { success: false, cancelled: false, error: e instanceof Error ? e.message : 'Verification failed.' };
  }
}

export const registerBiometric = () => biometricAction('register');
export const testBiometric = () => biometricAction('test');
export const removeBiometric = () => biometricAction('remove');
