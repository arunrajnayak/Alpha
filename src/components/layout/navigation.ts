import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import { faSignal, faHeartPulse, faChartLine, faFilter, faBriefcase, faCamera, faBolt, faRightFromBracket, faGear } from '@fortawesome/free-solid-svg-icons';

export const menuItems: { text: string; path: string; icon: IconDefinition; bottom?: boolean }[] = [
  { text: 'Live', path: '/', icon: faSignal, bottom: true },
  { text: 'Markets', path: '/market', icon: faHeartPulse, bottom: true },
  { text: 'Dashboard', path: '/dashboard', icon: faChartLine, bottom: true },
  { text: 'Screener', path: '/screener', icon: faFilter, bottom: true },
  { text: 'Portfolio', path: '/portfolio', icon: faBriefcase, bottom: true },
  { text: 'Snapshots', path: '/snapshots', icon: faCamera },
  { text: 'Trades', path: '/trades', icon: faBolt },
  { text: 'Exits', path: '/exits', icon: faRightFromBracket },
  { text: 'Settings', path: '/settings', icon: faGear },
];

export const navTabs = menuItems.filter(item => item.bottom);
export function matchesRoute(pathname: string, path: string) {
  return pathname === path || (path !== '/' && pathname.startsWith(path + '/'));
}
