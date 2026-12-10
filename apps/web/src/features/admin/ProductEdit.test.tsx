import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../shared/lib/api', async (orig) => ({
  ...(await orig<typeof import('../../shared/lib/api')>()),
  api: vi.fn(),
}));
import { api } from '../../shared/lib/api';
import ProductEdit from './ProductEdit';

const product = (over: Record<string, unknown> = {}) => ({
  id: 'p1',
  slug: 'x11',
  name: 'X11',
  categoryId: 'c1',
  specsLine: '',
  description: '',
  priceCents: 2100,
  compareAtCents: null,
  stock: 10,
  isSoldOut: false,
  isActive: true,
  specs: [],
  images: [],
  orderCount: 0,
  ...over,
});

function show() {
  vi.mocked(api).mockImplementation(async (path: string, init?: { method?: string }) => {
    if (path === '/categories') return { items: [{ id: 'c1', name: 'Mice', slug: 'mice' }] };
    // The photo upload answers with the product as the server has it now: two have sold since the page opened.
    if (init?.method === 'POST') return product({ stock: 8 });
    return product();
  });
  const router = createMemoryRouter([{ path: '/admin/products/:id', element: <ProductEdit /> }], {
    initialEntries: ['/admin/products/p1'],
  });
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}
const saved = async () => {
  await userEvent.click(screen.getAllByRole('button', { name: /^Save/ })[0]!);
  return await waitFor(() => {
    const call = vi.mocked(api).mock.calls.find(([, init]) => (init as { method?: string })?.method === 'PATCH');
    expect(call).toBeDefined();
    return (call![1] as { body: Record<string, unknown> }).body;
  });
};

describe('Admin product edit', () => {
  beforeEach(() => vi.mocked(api).mockReset());

  it('leaves the stock alone when only the text was edited, so sales made meanwhile are kept', async () => {
    show();
    await userEvent.type(await screen.findByLabelText('Name'), ' White');
    const body = await saved();
    expect(body.name).toBe('X11 White');
    expect(body).not.toHaveProperty('stock');
  });

  it('sends the stock when it was changed', async () => {
    show();
    const stock = await screen.findByLabelText(/^Stock/);
    await userEvent.clear(stock);
    await userEvent.type(stock, '25');
    expect((await saved()).stock).toBe(25);
  });

  it('keeps unsaved edits when a photo is uploaded', async () => {
    const { container } = show();
    await userEvent.type(await screen.findByLabelText('Name'), ' White');
    await userEvent.upload(container.querySelector<HTMLInputElement>('input[type="file"]')!, new File(['x'], 'a.png', { type: 'image/png' }));
    await waitFor(() => expect(api).toHaveBeenCalledWith('/admin/products/p1/images', expect.anything()));
    expect(screen.getByLabelText('Name')).toHaveValue('X11 White');
    expect(await saved()).not.toHaveProperty('stock');
  });
});
