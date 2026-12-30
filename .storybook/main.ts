import { resolve } from 'node:path';
import type { StorybookConfig } from '@storybook/nextjs-vite';

const config: StorybookConfig = {
  framework: '@storybook/nextjs-vite',
  stories: ['../stories/**/*.stories.tsx'],
  // Resolve before the generic @ alias. Fixtures never enter the Next.js build.
  viteFinal(config) {
    const fixtures = new Set(['@/context/LiveDataContext', '@/app/actions/market-breadth', '@/components/live/sparklines']);
    config.plugins = [{
      name: 'alpha-offline-live',
      enforce: 'pre',
      resolveId(id) {
        if (id === "@/app/actions" || id === "@/app/actions/db") return resolve("stories/fixtures/operations.ts");
        if (['@/app/actions/chart', '@/app/actions/stock-details', '@/app/actions/screener'].includes(id)) {
          return resolve('stories/fixtures/analytics.ts');
        }
        if (['@/app/actions/stocks', '@/app/actions/market-status', '@/context/RecomputeContext', '@/components/market/MarketMood'].includes(id)) {
          return resolve('stories/fixtures/navigation.tsx');
        }
        if (fixtures.has(id)) return resolve('stories/fixtures/live.tsx');
      },
    }, ...(config.plugins ?? [])];
    return config;
  },
  addons: ['@storybook/addon-docs'],
  typescript: { reactDocgen: false },
};

export default config;
