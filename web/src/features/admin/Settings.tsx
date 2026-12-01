import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { FormError } from '../../shared/ui/FormCard';
import { api } from '../../shared/lib/api';
import { useUi } from '../../shared/lib/ui-store';
import { SaveBar, useUnsavedGuard } from './components/SaveBar';
import { TelegramStatus } from './components/TelegramStatus';
import { Plus, Trash2 } from 'lucide-react';
import { Section } from '../../shared/ui/Page';
import { Bone } from '../../shared/ui/Skeleton';
import { dollars, Loading, PageHeader, toCents, Toggle } from './components/ui';

const MapPicker = lazy(() => import('../../shared/ui/MapPicker'));

type Info = {
  phone: string;
  telegram: string;
  facebook: string;
  address: string;
  hours: string;
  warranty: string;
};
type Settings = {
  storeName: string;
  telegramNotify: boolean;
  info: Info;
  delivery: {
    store: { lat: number; lng: number };
    provinceFeeCents: number;
    phnomPenhStandardFeeCents: number;
    grabTiers: { maxKm: number; feeCents: number }[];
    grabBeyondFeeCents: number;
  };
};

export default function SettingsPage() {
  const qc = useQueryClient();
  const settings = useQuery({
    queryKey: ['admin', 'settings'],
    queryFn: () => api<Settings>('/admin/settings'),
  });
  const [s, setS] = useState<Settings | null>(null);
  const showToast = useUi((st) => st.showToast);
  const [dirty, setDirty] = useState(false);
  useUnsavedGuard(dirty);
  useEffect(() => {
    if (settings.data) setS(settings.data);
  }, [settings.data]);
  // Every edit goes through setS below; wrap it so we know when there is something to save.
  const edit = (next: Settings) => {
    setDirty(true);
    setS(next);
  };
  const save = useMutation({
    mutationFn: (body: Settings) => api<Settings>('/admin/settings', { method: 'PUT', body }),
    onSuccess: (r) => {
      qc.setQueryData(['admin', 'settings'], r);
      setDirty(false);
      showToast('Settings saved. New rates apply to the next checkout.');
    },
  });

  if (!s) return <Loading shape="form" />;
  const d = s.delivery;
  const setD = (patch: Partial<Settings['delivery']>) =>
    edit({ ...s, delivery: { ...d, ...patch } });
  const setInfo = (patch: Partial<Info>) => edit({ ...s, info: { ...s.info, ...patch } });
  const fee = (cents: number, onChange: (c: number) => void, label: string) => (
    <label className="flex flex-col justify-between">
      <span className="label">{label}</span>
      <NumericInput value={cents} format={dollars} parse={parseCents} onValue={onChange} />
    </label>
  );
  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(s);
      }}
    >
      <PageHeader title="Settings" />
      <FormError>{save.error ? (save.error as Error).message : undefined}</FormError>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <div className="space-y-5">
          <Section title="Store">
            <div className="space-y-4">
              <label className="block">
                <span className="label">Store name</span>
                <input
                  className="field"
                  value={s.storeName}
                  onChange={(e) => edit({ ...s, storeName: e.target.value })}
                  maxLength={60}
                />
              </label>
              <div className="flex items-center justify-between gap-3">
                <span>
                  <span className="block font-semibold">New-order alerts on Telegram</span>
                  <span className="text-xs text-muted">
                    Sent to your shop's Telegram alert chat
                  </span>
                </span>
                <Toggle
                  checked={s.telegramNotify}
                  onChange={(v) => edit({ ...s, telegramNotify: v })}
                  label="Telegram alerts"
                />
              </div>
              <TelegramStatus />
            </div>
          </Section>
          <Section
            title="Contact and policies"
            description="Shown in the shop footer and on the Contact and Warranty pages. Leave a field empty to hide it."
          >
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <InfoField
                  label="Phone"
                  value={s.info.phone}
                  onChange={(v) => setInfo({ phone: v })}
                  placeholder="087 522 210"
                />
                <InfoField
                  label="Telegram username"
                  value={s.info.telegram}
                  onChange={(v) => setInfo({ telegram: v })}
                  placeholder="Cambo_KB_Bot"
                />
                <InfoField
                  label="Facebook page link"
                  value={s.info.facebook}
                  onChange={(v) => setInfo({ facebook: v })}
                  placeholder="https://facebook.com/…"
                />
                <InfoField
                  label="Opening hours"
                  value={s.info.hours}
                  onChange={(v) => setInfo({ hours: v })}
                  placeholder="Daily 8:00–20:00"
                />
              </div>
              <label className="block">
                <span className="label">Address</span>
                <textarea
                  className="field resize-none"
                  rows={2}
                  value={s.info.address}
                  onChange={(e) => setInfo({ address: e.target.value })}
                  maxLength={300}
                />
              </label>
              <label className="block">
                <span className="label">Warranty and returns</span>
                <textarea
                  className="field"
                  rows={6}
                  value={s.info.warranty}
                  onChange={(e) => setInfo({ warranty: e.target.value })}
                  maxLength={4000}
                  placeholder="Leave empty to show a short general message. Separate paragraphs with a blank line."
                />
              </label>
            </div>
          </Section>
        </div>
        <Section
          title="Delivery fees"
          description="Customers see these at checkout before they pay."
        >
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              {fee(
                d.phnomPenhStandardFeeCents,
                (c) => setD({ phnomPenhStandardFeeCents: c }),
                'Phnom Penh, standard ($)',
              )}
              {fee(d.provinceFeeCents, (c) => setD({ provinceFeeCents: c }), 'Province ($)')}
              {fee(
                d.grabBeyondFeeCents,
                (c) => setD({ grabBeyondFeeCents: c }),
                'Grab, beyond last tier ($)',
              )}
            </div>
            <div>
              <p className="label">Grab by distance from the store</p>
              <div className="space-y-2">
                {d.grabTiers.map((tier, i) => (
                  <div key={i} className="grid grid-cols-[1fr_1fr_auto] items-end gap-3">
                    <label className="block">
                      <span className="mb-1 block text-xs text-muted">Up to (km)</span>
                      <NumericInput
                        value={tier.maxKm}
                        format={formatKm}
                        parse={parseKm}
                        onValue={(maxKm) =>
                          setD({
                            grabTiers: d.grabTiers.map((x, j) => (j === i ? { ...x, maxKm } : x)),
                          })
                        }
                        aria-label={`Tier ${i + 1} km`}
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs text-muted">Fee ($)</span>
                      <NumericInput
                        value={tier.feeCents}
                        format={dollars}
                        parse={parseCents}
                        onValue={(feeCents) =>
                          setD({
                            grabTiers: d.grabTiers.map((x, j) => (j === i ? { ...x, feeCents } : x)),
                          })
                        }
                        aria-label={`Tier ${i + 1} fee`}
                      />
                    </label>
                    <button
                      type="button"
                      className="icon-btn-danger size-12"
                      onClick={() => setD({ grabTiers: d.grabTiers.filter((_, j) => j !== i) })}
                      aria-label={`Remove tier ${i + 1}`}
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  className="btn-ghost btn-sm"
                  disabled={d.grabTiers.length >= 10}
                  onClick={() =>
                    setD({
                      grabTiers: [
                        ...d.grabTiers,
                        {
                          maxKm: (d.grabTiers.at(-1)?.maxKm ?? 0) + 2,
                          feeCents: d.grabBeyondFeeCents,
                        },
                      ],
                    })
                  }
                >
                  <Plus className="size-4" aria-hidden /> Add tier
                </button>
              </div>
            </div>
            <div>
              <p className="label">Store location (distances are measured from here)</p>
              <Suspense fallback={<Bone className="h-56 w-full rounded-xl" />}>
                <MapPicker
                  value={d.store}
                  fallback={d.store}
                  onChange={(p) => setD({ store: p })}
                />
              </Suspense>
            </div>
          </div>
        </Section>
      </div>
      <SaveBar dirty={dirty} saving={save.isPending} label="Save settings" />
    </form>
  );
}

const formatKm = (km: number) => String(km);

function parseCents(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  const n = Number(trimmed);
  return Number.isFinite(n) && n >= 0 ? toCents(trimmed) : null;
}

function parseKm(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) && n > 0 && n <= 100 ? n : null;
}

/** Controlled decimal field that preserves in-progress typing (like "3.") and syncs when external values shift. */
function NumericInput({
  value,
  format,
  parse,
  onValue,
  'aria-label': ariaLabel,
}: {
  value: number;
  format: (n: number) => string;
  parse: (s: string) => number | null;
  onValue: (n: number) => void;
  'aria-label'?: string;
}) {
  const [draft, setDraft] = useState(() => format(value));
  const [focused, setFocused] = useState(false);
  const sync = useCallback(() => setDraft(format(value)), [format, value]);

  useEffect(() => {
    if (!focused) sync();
  }, [focused, sync]);

  return (
    <input
      className="field tabular-nums"
      inputMode="decimal"
      aria-label={ariaLabel}
      value={draft}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        sync();
      }}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        const parsed = parse(raw);
        if (parsed !== null) onValue(parsed);
      }}
    />
  );
}

function InfoField({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <input
        className="field"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        maxLength={200}
      />
    </label>
  );
}
