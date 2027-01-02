// Offline browser checks. Render the route fallbacks with real CSS and synthetic data.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { build } = require('esbuild');
const puppeteer = require('puppeteer');

async function run() {
  const routes = (await Array.fromAsync(fs.glob('**/loading.tsx', {cwd:'src/app'})))
    .map(file => path.dirname(file).split(path.sep).join('/')).sort();
  const from = path.resolve('src/app/globals.css');
  const css = await require('postcss')([require('@tailwindcss/postcss')()])
    .process(await fs.readFile(from, 'utf8'), { from });
  const { outputFiles } = await build({
    stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `
      import {createRoot} from 'react-dom/client';
      import { DashboardLayout, chartHeights } from '@/app/dashboard/DashboardLayout';
      import MonthlySnapshotTable, { MonthlySnapshotPending } from '@/components/snapshots/MonthlySnapshotTable';
      import {MainChartCards} from '@/components/portfolio/SummaryCards';
      import {AvgGainLossCard} from '@/components/portfolio/PortfolioStatsCards';
      import RankingCard from '@/components/live/RankingCard';
      import {PendingRankings} from '@/components/live/RankingFrame';
      import {DynamicsFrame} from '@/components/live/DynamicsFrame';
      import EquityCurve from '@/components/portfolio/EquityCurve';
      ${routes.map((route,i) => "import Page"+i+" from '@/app/"+route+"/loading';").join('\n')}
      const items = Array.from({length:5}, (_,i) => ({
        symbol:'STARCEMENT'+i, name:'STARCEMENT'+i, percentChange:12.85, dayPnl:123456.78,
      }));
      const root = createRoot(document.querySelector('main'));
      window.renderPages = (privacyMode) => {
        window.privacyMode = privacyMode;
        root.render(<div key={String(privacyMode)} data-private={String(privacyMode)}>
          ${routes.map((route,i) => '<section data-route="'+route+'"><Page'+i+' /></section>').join('\n')}
          <section id="summary">
            <DashboardLayout privacyMode={privacyMode} slots={{summary: <MainChartCards privacyMode={privacyMode} totalCurrentValue={123456789} totalInvested={100000000}
              currentNAV={1234.56} currentDD={-12.34} fourthCard={<AvgGainLossCard avgWinnerGain={31} avgLoserLoss={-12} />} />}} />
          </section>
          <section id="monthly-loading"><MonthlySnapshotPending privacyMode={privacyMode}/></section>
          <section id="monthly-ready">
            <MonthlySnapshotTable privacyMode={privacyMode} snapshots={[{
              date:'2025-03-01',totalEquity:123456789.25,nav:1234.5,monthlyReturn:0.15,exitCount:7,
            }]} />
          </section>
          <section id="rank-pending"><PendingRankings /></section>
          <section id="rank-ready">{['gainers','losers','performance'].map(kind =>
            <RankingCard key={kind} kind={kind} items={items} downloading />)}</section>
          <section id="dynamics"><DynamicsFrame sort={{column:'symbol',direction:'asc'}} onSort={()=>{}} /></section>
          <section id="curve" className="glass-card panel-body">
            <div style={{minHeight:chartHeights.EquityCurve}}>
              <EquityCurve data={items.map((_, i)=>({date:'2025-01-0'+(i+1),portfolioNAV:100+i,niftyNAV:102+i}))}/>
            </div>
          </section>
        </div>);
      };
    ` },
    plugins: [{
      name: 'offline',
      setup(builder) {
        builder.onResolve({filter: /^(next\/(navigation|link)|@\/context\/LiveDataContext|@\/app\/actions(\/.*)?)$/},
          ({path}) => path.endsWith('/loading') ? undefined : ({path,namespace:'fixture'}));
        builder.onLoad({filter: /.*/,namespace:'fixture'}, ({path}) => {
          if (path === 'next/link') return {contents:'export default "a";'};
          if (path === 'next/navigation') return {contents:'export const useSearchParams=()=>new URLSearchParams();'};
          if (path.includes('LiveDataContext')) return {contents:
            'export const usePrivacy=()=>({privacyMode:window.privacyMode}), useLiveData=usePrivacy;'};
          return {contents:'module.exports = {};'};
        });
      },
    }],
    loader:{'.css':'local-css'}, outdir:'out', write:false, bundle:true, jsx:'automatic',
    define:{'process.env.NODE_ENV':'"production"'},
  });
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/chromium', args:['--no-sandbox'],
  });
  try {
    for (const hasTouch of [true, false]) {
      const page = await browser.newPage();
      page.on('pageerror', error => {throw error;});
      await page.setViewport({width:390,height:840,hasTouch});
      await page.setContent('<!doctype html><main class="page-frame"></main>');
      await page.addStyleTag({content:css.css});
      for (const file of outputFiles.filter(f=>f.path.endsWith('.css'))) await page.addStyleTag({content:file.text});
      await page.addScriptTag({content:outputFiles.find(f=>f.path.endsWith('.js')).text});
      for (const privacy of [false,true]) {
        await page.evaluate(privacy=>window.renderPages(privacy),privacy);
        await page.waitForSelector(`[data-private="${privacy}"] #monthly-ready tbody th`);
        for (const width of [320, 360, 384, 412, 430, 600, 640, 767, 768, 915, 1280, 1440, 1536, 1920, 2560]) {
          await page.setViewport({width,height:840,hasTouch});
          const result = await page.evaluate(async () => {
            await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
            const el = selector => document.querySelector(selector);
            const sections = [...document.querySelectorAll('section[data-route]')];
            const boxes = selector => [...el(selector).children].map(e => [e.offsetWidth, e.offsetHeight]);
            return {
              monthColumns: ['#monthly-loading', '#monthly-ready'].map(selector =>
                [...el(selector).querySelectorAll('thead th')].map(cell => cell.textContent)),
              monthRow: ['#monthly-loading', '#monthly-ready'].map(selector =>
                el(selector + ' tbody tr:not([aria-hidden="true"])')?.offsetHeight),
              pages: sections.map(s=>s.offsetHeight),
              overflow: sections.filter(s=>s.scrollWidth>s.clientWidth+1).map(s=>s.dataset.route),
              summary: boxes('#summary .panel-grid'),
              pending: boxes('[data-route=dashboard] .panel-grid'),
              ranks: boxes('#rank-ready'), skeletons: boxes('#rank-pending'),
              dynamics:el('#dynamics th').offsetHeight,
              dynamicsPending:el('[data-route=live] .live-dynamics th').offsetHeight,
              linkHeight:el('#rank-ready a').offsetHeight,
              curve:el('#curve').offsetHeight,
              curvePending:el('[data-route=dashboard] .equity-legend')?.closest('.glass-card').offsetHeight,
            };
          });
          const label = `${width}px, touch=${hasTouch}, private=${privacy}`;
          if (process.env.MEASURE) console.log(label, JSON.stringify(result));
          assert.deepEqual(result.overflow,[],label);
          assert.equal(result.pages.length,routes.length);
          assert.ok(result.pages.every(height=>height>0),label);
          assert.deepEqual(result.ranks,result.skeletons,label);
          assert.equal(result.summary.length,privacy?3:4);
          assert.deepEqual(result.summary,result.pending,label);
          assert.deepEqual(result.monthColumns[0], result.monthColumns[1], label);
          assert.equal(result.monthColumns[0].includes('Closing Value'), !privacy, label);
          if (width < 768) {
            const [nav, drawdown, gainLoss] = result.summary.slice(-3);
            assert.equal(nav[0], drawdown[0], label);
            assert.ok(gainLoss[0] > nav[0], label);
            assert.ok(result.linkHeight >= 44, label);
            assert.ok(Math.abs(result.curve - result.curvePending) <= 4, label + ' equity chart');
            assert.ok(Math.abs(result.monthRow[0] - result.monthRow[1]) <= 4, label + ' monthly rows');
            assert.ok(Math.abs(result.dynamicsPending - result.dynamics) <= 4, label + ' dynamics header');
            assert.ok(result.dynamics >= 44 && result.dynamics <= 48, label);
          }
        }
      }
      await page.close();
    }
    console.log(`Page skeletons passed for ${routes.length} routes, touch and non-touch, privacy on and off.`);
  } finally { await browser.close(); }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
