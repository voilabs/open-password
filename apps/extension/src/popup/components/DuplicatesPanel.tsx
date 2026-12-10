/**
 * Duplicate logins (Security pane): entries of one vault that hold the same account. The user picks
 * which entry to keep and confirms; the others are merged into it and moved to the trash.
 */

import { useMemo, useState } from 'react';
import { findDuplicateGroups } from '@core/duplicates';
import type { UUID, VaultEntry } from '@core/types';
import { t } from '../../shared/i18n';
import { send } from '../../shared/messages';
import { Avatar } from '../../ui/brand';
import { useConfirm } from '../../ui/confirm';
import { IconCheck } from '../../ui/icons';
import { Button, Spinner } from '../../ui/ui';

/** Duplicate groups, computed per vault (entries of different vaults are never merged). */
export function duplicateGroupsByVault(entries: readonly VaultEntry[], entryVault?: Readonly<Record<string, string>>): VaultEntry[][] {
  const byVault = new Map<string, VaultEntry[]>();
  for (const e of entries) {
    const v = entryVault?.[e.id] ?? '';
    byVault.set(v, [...(byVault.get(v) ?? []), e]);
  }
  return [...byVault.values()].flatMap((list) => findDuplicateGroups(list));
}

function what(group: readonly VaultEntry[]): string {
  const passwords = new Set(group.map((e) => e.password).filter(Boolean)).size;
  const passkeys = group.reduce((n, e) => n + (e.passkeys?.length ?? 0), 0);
  const totp = group.some((e) => e.totp);
  return [
    passwords > 0 ? t('dupPasswords', passwords) : '',
    passkeys > 0 ? t('inlinePasskeyCount', passkeys) : '',
    totp ? t('dupHasTotp') : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

function Group({ group, onMerged, onSelect }: { group: VaultEntry[]; onMerged: (id: UUID) => void; onSelect: (id: UUID) => void }): JSX.Element {
  const confirm = useConfirm();
  const [keep, setKeep] = useState<UUID>(group[0]!.id);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const kept = group.find((e) => e.id === keep) ?? group[0]!;
  const account = [kept, ...group].map((e) => e.username || e.email).find(Boolean) ?? '—';

  const merge = async (): Promise<void> => {
    const others = group.filter((e) => e.id !== kept.id);
    const ok = await confirm({
      title: t('dupConfirmTitle', group.length),
      message: t('dupConfirmMessage', kept.title),
      confirmLabel: t('dupMerge'),
    });
    if (!ok) return;
    setBusy(true);
    setErr('');
    try {
      const merged = await send('mergeEntries', { keepId: kept.id, mergeIds: others.map((e) => e.id) });
      onMerged(merged.id);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border hairline bg-line/[0.02] p-2">
      <div className="flex items-center gap-2 px-2 pb-1.5">
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-medium">{account}</div>
          <div className="truncate text-[12px] text-muted">{what(group)}</div>
        </div>
        <Button variant="secondary" className="shrink-0" disabled={busy} onClick={() => void merge()}>
          {busy ? <Spinner /> : t('dupMerge')}
        </Button>
      </div>
      <div role="radiogroup" aria-label={t('dupKeepLabel')} className="space-y-0.5">
        <div className="px-2 text-[11px] text-muted">{t('dupKeepLabel')}</div>
        {group.map((e) => {
          const sel = e.id === kept.id;
          return (
            <div key={e.id} className={`flex items-center gap-1 rounded-lg transition ${sel ? 'bg-accentMuted/50' : 'hover:bg-line/[0.05]'}`}>
              <button
                type="button"
                role="radio"
                aria-checked={sel}
                disabled={busy}
                onClick={() => setKeep(e.id)}
                className="flex min-w-0 flex-1 items-center gap-3 px-2 py-1.5 text-left"
              >
                <Avatar name={e.title} url={e.urls[0]} icon={e.icon} size={24} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-medium">{e.title}</div>
                  <div className="truncate text-[11px] text-muted">
                    {[e.username || e.email, e.urls[0]?.replace(/^https?:\/\//, ''), new Date(e.updatedAt).toLocaleDateString()].filter(Boolean).join(' · ')}
                  </div>
                </div>
                {sel && <IconCheck size={14} className="shrink-0 text-accent" />}
              </button>
              <button type="button" onClick={() => onSelect(e.id)} className="shrink-0 px-2 text-[12px] text-muted hover:text-fg">
                {t('healthEditArrow')}
              </button>
            </div>
          );
        })}
      </div>
      {err && <p className="px-2 pt-1.5 text-[12px] text-danger">{err}</p>}
    </div>
  );
}

export function DuplicatesPanel({
  entries,
  entryVault,
  onSelect,
  onMerged,
}: {
  entries: readonly VaultEntry[];
  entryVault?: Readonly<Record<string, string>> | undefined;
  onSelect: (id: UUID) => void;
  onMerged: (id: UUID) => void;
}): JSX.Element {
  const groups = useMemo(() => duplicateGroupsByVault(entries, entryVault), [entries, entryVault]);
  return (
    <section className="space-y-2">
      <h3 className="text-[13px] font-medium text-muted">{t('dupTitle', groups.length)}</h3>
      {groups.length === 0 ? (
        <p className="rounded-xl bg-line/[0.04] px-3 py-2.5 text-[13px] text-ok">{t('dupNone')}</p>
      ) : (
        <>
          <p className="px-1 text-[12px] leading-snug text-muted">{t('dupDescription')}</p>
          <div className="space-y-2">
            {groups.map((g) => (
              <Group key={g.map((e) => e.id).join(':')} group={g} onMerged={onMerged} onSelect={onSelect} />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
