import type { ReactNode } from 'react';
export function BrokerGrid({ children }: { children: ReactNode }) {
  return <div className="panel-grid grid-cols-1 md:grid-cols-2">{children}</div>;
}
export function PreferenceGrid({ children }: { children: ReactNode }) {
  return <div className="panel-grid grid-cols-12">{children}</div>;
}
export function Preferences({ children }: { children: ReactNode }) {
  return <div className="col-span-12 lg:col-span-8">{children}</div>;
}
export function Freshness({ children }: { children: ReactNode }) {
  return <div className="col-span-12 lg:col-span-4">{children}</div>;
}
export function ToolsGrid({ children }: { children: ReactNode }) {
  return <div className="panel-grid grid-cols-1 lg:grid-cols-2">{children}</div>;
}
