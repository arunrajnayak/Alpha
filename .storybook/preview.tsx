import type { Preview } from '@storybook/nextjs-vite';
import { MotionConfig } from 'motion/react';
import { colorVariables } from '../src/lib/designTokens';
import '../src/app/globals.css';

document.documentElement.classList.add('dark');
for (const [key, value] of Object.entries(colorVariables)) {
  document.documentElement.style.setProperty(key, String(value));
}

const preview: Preview = {
  parameters: { layout: 'fullscreen', backgrounds: { disable: true } },
  decorators: [Story => (
    <MotionConfig reducedMotion="user">
        <main className="page-frame"><Story /></main>
    </MotionConfig>
  )],
};

export default preview;
