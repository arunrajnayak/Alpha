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
        if (fixtures.has(id)) return resolve('stories/fixtures/live.tsx');
      },
    }, ...(config.plugins ?? [])];
    return config;
  },
  addons: ['@storybook/addon-docs'],
  typescript: { reactDocgen: false },
};

export default config;
