import { Activity, BriefcaseBusiness, Camera, ChartLine, LogOut, Settings, Signal, SlidersHorizontal, Zap } from 'lucide-react';

export const menuItems = [
  { text: 'Live', path: '/live/full', icon: Signal, bottom: true },
  { text: 'Markets', path: '/market', icon: Activity, bottom: true },
  { text: 'Dashboard', path: '/dashboard', icon: ChartLine, bottom: true },
  { text: 'Screener', path: '/screener', icon: SlidersHorizontal, bottom: true },
  { text: 'Portfolio', path: '/portfolio', icon: BriefcaseBusiness, bottom: true },
  { text: 'Snapshots', path: '/snapshots', icon: Camera },
  { text: 'Trades', path: '/trades', icon: Zap },
  { text: 'Exits', path: '/exits', icon: LogOut },
  { text: 'Settings', path: '/settings', icon: Settings },
];

export const bottomTabs = menuItems.filter(item => item.bottom);

export function isDestination(pathname: string, path: string) {
  return pathname === path || (path !== '/' && pathname.startsWith(`${path}/`));
}
