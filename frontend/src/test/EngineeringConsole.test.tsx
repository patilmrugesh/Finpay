import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import EngineeringConsolePage from '@/pages/EngineeringConsolePage';
import { finpayApi } from '@/lib/api';
import { ThemeProvider } from '@/lib/theme-context';

vi.mock('@xyflow/react', () => ({
  ReactFlow: ({ children }: { children?: React.ReactNode }) => (
    <div data-testid="react-flow-mock">{children}</div>
  ),
  Background: () => null,
  Controls: () => null,
}));

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  BarChart: () => <div data-testid="benchmark-chart" />,
  Bar: () => null,
  CartesianGrid: () => null,
  XAxis: () => null,
  YAxis: () => null,
  Tooltip: () => null,
}));

describe('EngineeringConsolePage', () => {
  it('displays Unavailable when telemetry API is unreachable rather than inventing data', async () => {
    vi.spyOn(finpayApi, 'getTelemetryOverview').mockRejectedValue(new Error('Network down'));

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <ThemeProvider>
        <QueryClientProvider client={qc}>
          <MemoryRouter>
            <EngineeringConsolePage />
          </MemoryRouter>
        </QueryClientProvider>
      </ThemeProvider>
    );

    await waitFor(() => {
      expect(screen.getAllByText('Unavailable').length).toBeGreaterThanOrEqual(3);
    });
    expect(screen.getByText('HISTORICAL BENCHMARK')).toBeInTheDocument();
    expect(screen.getByText('SIMULATED')).toBeInTheDocument();
  });
});
