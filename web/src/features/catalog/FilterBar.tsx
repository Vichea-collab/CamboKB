import type { Category } from '../../shared/lib/types';
import { categoryName, t } from '../../shared/lib/strings';
import { PriceFilter } from './PriceFilter';
import { Bone } from '../../shared/ui/Skeleton';

/** Sticks under the header while browsing: categories on the left, price filter on the right. */
export function FilterBar({
  categories,
  category,
  onCategory,
  minPrice = '',
  maxPrice = '',
  onPrice,
}: {
  categories: Category[];
  category: string;
  onCategory: (slug: string) => void;
  /** Price range in dollars, '' when not set. The Price button shows only when `onPrice` is given. */
  minPrice?: string;
  maxPrice?: string;
  onPrice?: (min: string, max: string) => void;
}) {
  const chips = [{ slug: '', name: t.home.all }, ...categories];
  return (
    <div className="sticky top-[var(--hdr,var(--hdr-h,56px))] z-30 -mx-4 border-b border-line/60 bg-bg/90 px-4 py-2.5 backdrop-blur-md transition-[top] duration-200 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 motion-reduce:transition-none">
      <div className="flex items-center gap-3">
        <div
          className="-mx-1 flex min-w-0 flex-1 gap-2 overflow-x-auto px-1 py-0.5 pr-6 [mask-image:linear-gradient(to_right,#000_calc(100%-28px),transparent)] [scrollbar-width:none]"
          role="tablist"
          aria-label={t.home.categories}
        >
          {chips.map((c) => {
            const on = c.slug === category;
            return (
              <button
                key={c.slug || 'all'}
                role="tab"
                aria-selected={on}
                onClick={() => onCategory(c.slug)}
                className="chip"
              >
                {c.slug ? categoryName(c.slug, c.name) : c.name}
              </button>
            );
          })}
        </div>
        {onPrice && <PriceFilter min={minPrice} max={maxPrice} onApply={onPrice} />}
      </div>
    </div>
  );
}

/** The category buttons' place, while the categories load. */
export function FilterBarSkeleton() {
  return (
    <div className="-mx-4 flex gap-2 overflow-hidden border-b border-line/60 px-4 py-2.5 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8" aria-hidden>
      {['w-14', 'w-28', 'w-20', 'w-28', 'w-32'].map((w, i) => (
        <Bone key={i} className={`h-11 shrink-0 rounded-full ${w}`} />
      ))}
    </div>
  );
}
