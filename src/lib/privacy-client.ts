export const lockKey = 'alpha-lock';

export async function access(op: 'status' | 'lock' | 'pin', data: { pin?: string } = {}) {
  const res = await fetch('/api/access', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ op, ...data }),
  });
  if (!res.ok) {
    if (res.status === 429) throw Error('Too many attempts. Try again in 15 minutes.');
    if (res.status === 503) throw Error('Set PORTFOLIO_PIN (4 digits) on the server to unlock.');
    if (res.status === 401 && op === 'pin') throw Error('Incorrect PIN. Please try again.');
    throw Error('Could not complete verification. Please try again.');
  }
  return res.json();
}
