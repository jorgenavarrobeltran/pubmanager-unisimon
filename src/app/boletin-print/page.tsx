'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import BoletinEditorial2026, { type BulletinThemeKey } from '@/components/BoletinEditorial2026';

function PrintContent() {
  const params = useSearchParams();
  const rawTheme = params.get('theme') as BulletinThemeKey | null;
  const theme: BulletinThemeKey =
    rawTheme === 'marfil' || rawTheme === 'caribe' || rawTheme === 'esmeralda' ? rawTheme : 'esmeralda';
  return <BoletinEditorial2026 standalonePrint initialTheme={theme} />;
}

export default function BoletinPrintPage() {
  return (
    <Suspense fallback={<BoletinEditorial2026 standalonePrint />}>
      <PrintContent />
    </Suspense>
  );
}
