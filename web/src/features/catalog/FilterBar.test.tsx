import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useLang } from '../../shared/lib/i18n';
import { FilterBar } from './FilterBar';

const categories = [{ id: 'c1', slug: 'mice', name: 'Mice' }];

describe('filter bar', () => {
  beforeEach(() => {
    localStorage.clear();
    useLang.getState().setLang('en');
  });

  it('lists category tabs without a sort control and switches categories', async () => {
    const onCategory = vi.fn();
    render(<FilterBar categories={categories as never} category="" onCategory={onCategory} />);
    expect(screen.queryByRole('button', { name: 'Sort' })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Sort' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: 'Mice' }));
    expect(onCategory).toHaveBeenCalledWith('mice');
  });
});
