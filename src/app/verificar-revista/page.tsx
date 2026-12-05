'use client';

import Link from 'next/link';
import dynamic from 'next/dynamic';
import { ArrowLeft, BookOpen, FileText } from 'lucide-react';
import {
  Button,
  MetrikLoadingState,
  MetrikPageHeader,
  MetrikPageShell,
  MetrikShareViewButton,
} from '@/components/ui/metrik-patterns';

const JournalPredatoryChecker = dynamic(
  () => import('@/components/JournalPredatoryChecker'),
  { loading: () => <MetrikLoadingState kpiCount={4} rows={5} /> },
);

export default function VerificarRevistaPublicPage() {
  return (
    <MetrikPageShell>
      <div className="mx-auto w-full max-w-6xl min-w-0 space-y-4 sm:space-y-6">
        <MetrikPageHeader
          eyebrow="EVALUADOR DE REVISTAS CIENTÍFICAS · UNISIMÓN"
          badgeText="Scopus · SCImago · DOAJ"
          badgeTone="primary"
          title="Evaluador de Idoneidad de Revistas y Prevención Anti-Depredadoras"
          description="Consulta cobertura activa en Scopus, cuartil SCImago, registro DOAJ y autoevaluación de 15 criterios dicotómicos para prevenir revistas depredadoras o secuestradas antes de someter o pagar APC."
          actions={
            <>
              <MetrikShareViewButton
                title="Evaluador de Revistas Científicas — PubManager Unisimón"
                summaryText="Consulta de cobertura activa en Scopus, SCImago, DOAJ y protocolo de 15 criterios anti-depredadoras — Universidad Simón Bolívar."
                label="Compartir evaluador"
              />
              <Button
                asChild
                variant="secondary"
                size="sm"
                leftIcon={<FileText aria-hidden="true" />}
              >
                <Link href="/solicitar">Ir a Ventanilla Docente</Link>
              </Button>
              <Button
                asChild
                variant="outline"
                size="sm"
                leftIcon={<BookOpen aria-hidden="true" />}
              >
                <Link href="/portal-investigador">Portal Investigador</Link>
              </Button>
              <Button
                asChild
                variant="ghost"
                size="sm"
                leftIcon={<ArrowLeft aria-hidden="true" />}
              >
                <Link href="/mi-panel">Mi Panel 360°</Link>
              </Button>
            </>
          }
        />

        <JournalPredatoryChecker />
      </div>
    </MetrikPageShell>
  );
}
