import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import LivePageClient from '@/app/LivePageClient';
import { ScenarioContext, type Scenario } from './fixtures/live';

function LiveFixture({ scenario }: { scenario: Scenario }) {
  const [client] = useState(() => new QueryClient());
  return (
    <QueryClientProvider client={client}>
      <ScenarioContext.Provider value={scenario}>
        <LivePageClient />
      </ScenarioContext.Provider>
    </QueryClientProvider>
  );
}

const meta = {
  title: 'Alpha/Market session',
  component: LiveFixture,
  parameters: { nextjs: { appDirectory: true } },
} satisfies Meta<typeof LiveFixture>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Open: Story = { args: { scenario: 'open' } };
export const Preopen: Story = { args: { scenario: 'preopen' } };
export const Closed: Story = { args: { scenario: 'closed' } };
export const Locked: Story = { args: { scenario: 'locked' } };
export const Offline: Story = { args: { scenario: 'offline' } };
