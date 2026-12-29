/** Şifre sağlığı / güvenlik denetimi ekranı (sağ panelde). */

import { useMemo } from 'react';
import { analyzeVaultHealth } from '@core/health';
import type { UUID, VaultEntry } from '@core/types';
import type { LastUsed } from '@core/usage';
import { strengthLabel, t } from '../../shared/i18n';
import { Avatar } from '../../ui/brand';
import { Button } from '../../ui/ui';
import { DuplicatesPanel, mergeSuggestions } from '../components/DuplicatesPanel';

export function HealthScreen({
  entries,
  entryVault,
  lastUsed,
  onSelect,
  onMerged,
  onClose,
}: {
  entries: readonly VaultEntry[];
  /** With several vaults open: entry id → vault id (duplicates are only merged within a vault). */
  entryVault?: Readonly<Record<string, string>> | undefined;
  lastUsed: LastUsed;
  onSelect: (id: UUID) => void;
  onMerged: (id: UUID) => void;
  onClose: () => void;
}): JSX.Element {
  const report = useMemo(() => analyzeVaultHealth(entries), [entries]);
  const suggestions = useMemo(() => mergeSuggestions(entries, entryVault), [entries, entryVault]);
  const tone = report.score >= 80 ? 'text-ok' : report.score >= 50 ? 'text-warn' : 'text-danger';

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b hairline px-5 py-4">
        <div>
          <h2 className="text-[18px] font-display leading-tight">{t('healthTitle')}</h2>
          <p className="text-[12px] text-muted">{t('healthAnalyzedCount', report.totalWithPassword)}</p>
        </div>
        <div className="flex items-center gap-3">
          <div className={`font-display text-[26px] leading-none tabular-nums ${tone}`}>{report.score}/100</div>
          <Button variant="secondary" onClick={onClose}>
            {t('close')}
          </Button>
        </div>
      </div>

      <div className="scrollbar-thin flex-1 space-y-5 overflow-y-auto px-5 py-4">
        <section className="space-y-2">
          <h3 className="text-[13px] font-medium text-muted">{t('dupTitle', suggestions.sure.length)}</h3>
          {suggestions.sure.length > 0 && <p className="px-1 text-[12px] leading-snug text-muted">{t('dupDescription')}</p>}
          <DuplicatesPanel suggestions={suggestions} lastUsed={lastUsed} onSelect={onSelect} onMerged={onMerged} />
        </section>

        <section className="space-y-2 border-t hairline pt-4">
          <h3 className="text-[13px] font-medium text-muted">{t('healthWeakTitle', report.weak.length)}</h3>
          {report.weak.length === 0 ? (
            <p className="rounded-xl bg-line/[0.04] px-3 py-2.5 text-[13px] text-ok">{t('healthNoWeak')}</p>
          ) : (
            <div className="space-y-1">
              {report.weak.map(({ entry, score }) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => onSelect(entry.id)}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition hover:bg-line/[0.05]"
                >
                  <Avatar name={entry.title} url={entry.urls[0]} icon={entry.icon} size={28} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14px] font-medium">{entry.title}</div>
                    <div className="truncate text-[12px] text-muted">{entry.username || '—'}</div>
                  </div>
                  <span className="rounded-full bg-danger/15 px-2 py-0.5 text-[11px] font-medium text-danger">{strengthLabel(score)}</span>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-2 border-t hairline pt-4">
          <h3 className="text-[13px] font-medium text-muted">{t('healthReusedTitle', report.reused.length)}</h3>
          {report.reused.length === 0 ? (
            <p className="rounded-xl bg-line/[0.04] px-3 py-2.5 text-[13px] text-ok">{t('healthNoReused')}</p>
          ) : (
            <div className="space-y-2">
              {report.reused.map((g, gi) => (
                <div key={gi} className="rounded-xl border hairline bg-line/[0.02] p-2">
                  <div className="px-2 pb-1 text-[12px] text-muted">{t('healthReusedGroupCount', g.entries.length)}</div>
                  {g.entries.map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => onSelect(entry.id)}
                      className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left transition hover:bg-line/[0.05]"
                    >
                      <Avatar name={entry.title} url={entry.urls[0]} icon={entry.icon} size={24} />
                      <div className="min-w-0 flex-1 truncate text-[13px] font-medium">{entry.title}</div>
                      <div className="truncate text-[12px] text-muted">{entry.username}</div>
                    </button>
                  ))}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-2 border-t hairline pt-4">
          <h3 className="text-[13px] font-medium text-muted">{t('healthMissing2faTitle', report.missingTotp.length)}</h3>
          {report.missingTotp.length === 0 ? (
            <p className="rounded-xl bg-line/[0.04] px-3 py-2.5 text-[13px] text-ok">{t('healthNoMissing2fa')}</p>
          ) : (
            <div className="space-y-1">
              {report.missingTotp.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => onSelect(entry.id)}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition hover:bg-line/[0.05]"
                >
                  <Avatar name={entry.title} url={entry.urls[0]} icon={entry.icon} size={28} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14px] font-medium">{entry.title}</div>
                    <div className="truncate text-[12px] text-muted">{entry.username || '—'}</div>
                  </div>
                  <span className="text-[12px] text-muted">{t('healthEditArrow')}</span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
