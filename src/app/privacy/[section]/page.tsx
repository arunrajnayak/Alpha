import 'server-only';

import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/db';
import { todayISTYmd } from '@/lib/tz';
import { getPortfolioExits } from '@/lib/exits';
import { getLiveDashboardData } from '@/app/actions/live';
import { getScreenerData } from '@/app/actions/screener';
import { fetchAllIndexSummaries } from '@/app/actions/market-overview';
import PortfolioHeatmap from '@/components/portfolio/PortfolioHeatmap';
import PrivacyShell from '../PrivacyShell';
import PrivacyTable from '../PrivacyTable';

export const dynamic = 'force-dynamic';
const mask = '••••';
const percent = (n: number) => Number(n.toFixed(2));
const ratio = (n: number | null) => n == null ? null : percent(n*100);

// Allowlist what crosses the server/client boundary. Never pass the original
// portfolio, account records or broker responses to a guest component.
function Cards({ items }: { items: [string, string | number][] }) {
  return <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
    {items.map(([label,value]) => <div key={label} className="glass-card panel-body">
      <div className="text-xs text-subtle uppercase tracking-wide">{label}</div>
      <div className="text-xl font-semibold mt-2 tabular-nums">{value}</div>
    </div>)}
  </div>;
}

function Tabs({ path, options, active }: {path: string; options: string[]; active: string}) {
  return <nav className="flex gap-2">{options.map(view =>
    <Link key={view} href={path+'?view='+view} prefetch={false} aria-current={active === view ? 'page' : undefined}
      className={'capitalize rounded-lg px-3 py-2 text-sm '+(active === view ? 'bg-brand-highlight/20 text-brand-highlight-text' : 'text-subtle')}>{view}</Link>)}</nav>;
}

function Trend({ values, label }: { values: number[]; label: string }) {
  if (values.length < 2 || !values[0]) return null;
  const series = values.map(n => (n/values[0]-1)*100);
  const low = Math.min(...series), high = Math.max(...series);
  const line = series.map((n,i) => [i*800/(series.length-1), 156-(n-low)*148/(high-low || 1)].join(',')).join(' ');
  return <section className="glass-card panel-body">
    <h2 className="panel-title">{label} · {series[series.length-1].toFixed(2)}%</h2>
    <svg className="w-full h-44 mt-3 text-brand-highlight-text" viewBox="0 0 800 164" preserveAspectRatio="none" aria-label={label}>
      <polyline points={line} stroke="currentColor" fill="none" vectorEffect="non-scaling-stroke" strokeWidth="2.5" />
    </svg>
  </section>;
}

async function Holdings({ live }: { live: boolean }) {
  const data = await getLiveDashboardData(false);
  const positions = data.allHoldings;
  return <>
    <Cards items={[[live ? 'Total equity' : 'Current value', mask], ['Today’s P&L', mask+' · '+data.dayGainPercent.toFixed(2)+'%'],
      ['Total return',data.totalPnlPercent.toFixed(2)+'%'], ['Portfolio breadth',data.advances+' ↑  '+data.declines+' ↓']]} />
    {live && data.indices.length > 0 && <Cards items={data.indices.slice(0,4).map(i => [i.name, i.percentChange.toFixed(2)+'%'])} />}
    <PortfolioHeatmap privacyMode isMobile={false} data={{ allHoldings: positions.map(h => ({
      symbol: h.symbol, dayChangePercent: percent(h.dayChangePercent), formattedValue: mask,
      currentValue: Math.round(h.currentValue / (data.totalEquity || 1) * 10000),
    })) }} />
    <PrivacyTable symbolColumn={0} columns={['Stock','Sector','Qty','Current value','Day %','Return %']}
      rows={positions.map(h => [h.symbol,h.sector ?? null,mask,mask,percent(h.dayChangePercent),percent(h.totalPnlPercent)])} />
  </>;
}

async function History({ dashboard, view }: { dashboard: boolean; view: string }) {
  const orderBy = { date: 'desc' as const };
  const rows = view === 'monthly'
    ? (await prisma.monthlyPortfolioSnapshot.findMany({orderBy, select:{date:true,nav:true,monthlyReturn:true}}))
      .map(r => [todayISTYmd(r.date),r.nav,r.monthlyReturn] as const)
    : view === 'weekly'
    ? (await prisma.weeklyPortfolioSnapshot.findMany({orderBy,select:{date:true,nav:true,weeklyReturn:true}}))
      .map(r => [todayISTYmd(r.date),r.nav,r.weeklyReturn] as const)
    : (await prisma.dailyPortfolioSnapshot.findMany({orderBy,select:{date:true,portfolioNAV:true,dailyReturn:true}}))
      .map(r => [todayISTYmd(r.date),r.portfolioNAV,r.dailyReturn] as const);
  return <>
    {dashboard && <Cards items={[['Current value',mask],['Invested',mask],['Total P&L',mask],['NAV',rows[0]?.[1].toFixed(2) ?? '—']]} />}
    <Tabs path={dashboard ? '/dashboard' : '/snapshots'} options={['daily','weekly','monthly']} active={view} />
    <Trend values={rows.map(r=>r[1]).reverse()} label="Equity curve · cumulative return" />
    <PrivacyTable columns={['Date','NAV','Return %','P&L','Equity']} rows={rows.map(([date,nav,change]) => [date,nav.toFixed(2),ratio(change),mask,mask])} />
  </>;
}

async function Content({ section, view, symbol }: { section: string; view: string; symbol: string }) {
  switch (section) {
    case 'live': case 'portfolio': return <Holdings live={section === 'live'} />;
    case 'dashboard': case 'snapshots': case 'weekly': case 'daily':
      return <History dashboard={section === 'dashboard'} view={section === 'weekly' ? 'weekly' : ['weekly','monthly'].includes(view) ? view : 'daily'} />;
    case 'trades': {
      const trades = await prisma.transaction.findMany({ where: {type: {in: ['BUY','SELL']}},
        select: { date:true, symbol:true, type:true }, orderBy:{date:'desc'} });
      return <PrivacyTable symbolColumn={1} columns={['Date','Stock','Side','Qty','Price','Value']}
        rows={trades.map(t=>[todayISTYmd(t.date),t.symbol,t.type,mask,mask,mask])} />;
    }
    case 'exits': {
      const exits = await getPortfolioExits();
      return <PrivacyTable symbolColumn={0} columns={['Stock','Entry','Exit','Days','Return %','P&L']}
        rows={exits.map(e=>[e.symbol,todayISTYmd(e.buyDate),todayISTYmd(e.sellDate),e.timeHeld,percent(e.changePercent),mask])} />;
    }
    case 'screener': {
      const tab = view === 'prefiltered' || view === 'all' ? view : 'portfolio';
      const { rows } = await getScreenerData(tab);
      return <>
        <Tabs path="/screener" options={['portfolio','prefiltered','all']} active={tab} />
        <PrivacyTable symbolColumn={1} columns={['Rank','Stock','Company','Market cap','Score','Above 200 DMA %','Signal']}
          rows={rows.map(r=>[r.rank,r.symbol,r.companyName,r.marketCapCategory,percent(r.compositeScore),percent(r.aboveDma200Pct),r.exitSignal?.signalType ?? null])} />
      </>;
    }
    case 'market': {
      const { summaries } = await fetchAllIndexSummaries();
      return <PrivacyTable columns={['Index','Category','Level','Day %']}
        rows={summaries.map(i=>[i.name,i.category,i.value.toFixed(2),percent(i.changePercent)])} />;
    }
    case 'stock': {
      const prices = await prisma.stockHistory.findMany({ where:{symbol}, select:{date:true,close:true}, orderBy:{date:'desc'},take:252 });
      return <>
        <Trend values={prices.map(p=>p.close).reverse()} label="Price change" />
        <PrivacyTable columns={['Date','Market close']} rows={prices.map(p=>[todayISTYmd(p.date),p.close.toFixed(2)])} />
      </>;
    }
    case 'settings': return <section className="glass-card panel-body"><h2 className="panel-title">Portfolio lock</h2>
      <p className="text-sm text-subtle mt-2">Unlock to manage passkeys, broker connections and imports.</p></section>;
    default: notFound();
  }
}

export default async function PrivacyPage({params,searchParams}: {
  params: Promise<{section:string}>; searchParams: Promise<{view?:string;symbol?:string}>;
}) {
  const {section} = await params;
  const query = await searchParams;
  const symbol = typeof query.symbol === 'string' ? query.symbol.toUpperCase() : '';
  const view = typeof query.view === 'string' ? query.view : '';
  const title = section === 'stock' ? symbol : section === 'screener' ? 'Momentum Screener' : section[0].toUpperCase()+section.slice(1);
  return <PrivacyShell path={section === 'live' ? '/' : '/'+section}>
    <h1 className="page-title gradient-text">{title}</h1>
    <Content section={section} view={view} symbol={symbol} />
  </PrivacyShell>;
}
