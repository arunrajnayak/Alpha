import type { LucideIcon } from 'lucide-react';
import {
  Briefcase,
  Camera,
  ChartLine,
  Filter,
  HeartPulse,
  LogOut,
  Settings,
  Signal,
  Zap,
} from 'lucide-react';

export interface NavigationProps {
  activePath: string;
  onNavigate: (path: string) => void;
}

export const menuItems: { text: string; path: string; icon: LucideIcon; bottom?: boolean }[] = [
  { text: 'Live', path: '/', icon: Signal, bottom: true },
  { text: 'Markets', path: '/market', icon: HeartPulse, bottom: true },
  { text: 'Dashboard', path: '/dashboard', icon: ChartLine, bottom: true },
  { text: 'Screener', path: '/screener', icon: Filter, bottom: true },
  { text: 'Portfolio', path: '/portfolio', icon: Briefcase, bottom: true },
  { text: 'Snapshots', path: '/snapshots', icon: Camera },
  { text: 'Trades', path: '/trades', icon: Zap },
  { text: 'Exits', path: '/exits', icon: LogOut },
  { text: 'Settings', path: '/settings', icon: Settings },
];

export const navTabs = menuItems.filter(item => item.bottom);
export function matchesRoute(pathname: string, path: string) {
  return pathname === path || (path !== '/' && pathname.startsWith(path + '/'));
}
