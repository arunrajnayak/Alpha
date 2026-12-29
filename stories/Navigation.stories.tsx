import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import Header from '@/components/layout/Header';
import MobileBottomNav from '@/components/layout/MobileBottomNav';

function Shell() {
  return <><Header /><MobileBottomNav /></>;
}

const meta = {
  title: 'Alpha/Navigation',
  component: Shell,
  parameters: { nextjs: { appDirectory: true, navigation: { pathname: '/portfolio' } } },
} satisfies Meta<typeof Shell>;
export default meta;
export const Portfolio: StoryObj<typeof meta> = {};
