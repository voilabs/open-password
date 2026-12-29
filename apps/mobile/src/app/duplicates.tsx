import React from 'react';
import { Card, Muted, Screen } from '../ui/kit';
import { MergeSuggestions, useMergeSuggestions } from '../ui/MergeSuggestions';
import { useT } from '../lib/i18n';

/** Settings → merge suggestions */
export default function Duplicates() {
  const t = useT();
  const { sure, maybe } = useMergeSuggestions();
  return <Screen>{sure.length + maybe.length ? <MergeSuggestions /> : <Card><Muted>{t('dupNone')}</Muted></Card>}</Screen>;
}
