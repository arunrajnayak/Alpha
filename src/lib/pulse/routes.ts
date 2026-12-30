export const paths = ['/pulse', '/pulse/market', '/pulse/dashboard'];
export const tabHeader = 'x-alpha-tab';
export const idleSeconds = 300;

export function destination(raw: string | null) {
  if (!raw || !raw.startsWith('/') || /[\\#\s]/.test(raw)) return null;
  const path = raw.split('?')[0];
  return /^\/(live\/full|market|dashboard|daily|weekly|db|exits|portfolio|screener|settings|snapshots|trades|stock\/[\w%&.-]+)$/.test(
    path
  ) &&
    !path.includes('..') &&
    !/%(2e|2f|5c)/i.test(path)
    ? raw
    : null;
}
