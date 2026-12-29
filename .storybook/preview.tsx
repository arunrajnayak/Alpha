import type { Preview } from '@storybook/nextjs-vite';
import { ThemeProvider } from '@mui/material/styles';
import CssBaseline from '@mui/material/CssBaseline';
import { MotionConfig } from 'motion/react';
import { colorVariables } from '../src/lib/designTokens';
import theme from '../src/lib/theme';
import '../src/app/globals.css';

document.documentElement.classList.add('dark');
for (const [key, value] of Object.entries(colorVariables)) {
  document.documentElement.style.setProperty(key, String(value));
}

const preview: Preview = {
  parameters: { layout: 'fullscreen', backgrounds: { disable: true } },
  decorators: [Story => (
    <MotionConfig reducedMotion="user">
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <main className="page-frame"><Story /></main>
      </ThemeProvider>
    </MotionConfig>
  )],
};

export default preview;
