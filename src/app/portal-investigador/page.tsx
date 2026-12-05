'use client';

import Link from 'next/link';
import { ArrowLeft, Award, ShieldCheck } from 'lucide-react';
import ResearcherPortalWorkspace from '@/components/ResearcherPortalWorkspace';
import {
  Button,
  MetrikPageHeader,
  MetrikPageShell,
  MetrikShareViewButton,
} from '@/components/ui/metrik-patterns';

export default function PortalInvestigadorPage() {
  return (
    <MetrikPageShell>
      <div className="mx-auto w-full max-w-6xl min-w-0 space-y-4 sm:space-y-6">
        <MetrikPageHeader
          eyebrow="VENTANILLA ÚNICA DEL INVESTIGADOR · DEPARTAMENTO DE PUBLICACIONES"
          badgeText="Portal Público"
          badgeTone="primary"
          title="Portal de Trazabilidad de Artículos y Servicios Editoriales"
          description="Registre su artículo una sola vez y gestione sin datos redundantes: verificación de revistas, revisión de similitud (Compilatio Magister+), traducción ENAGO, pago APC y reporte de producción indexada."
          actions={
            <>
              <MetrikShareViewButton
                title="Portal del Investigador — PubManager Unisimón"
                summaryText="Ventanilla única para trazabilidad de artículos científicos, servicios editoriales y reporte de producción — Universidad Simón Bolívar."
                label="Compartir portal"
              />
              <Button
                asChild
                variant="secondary"
                size="sm"
                leftIcon={<ShieldCheck aria-hidden="true" />}
              >
                <Link href="/verificar-revista">Test Revistas (15 preguntas)</Link>
              </Button>
              <Button
                asChild
                variant="outline"
                size="sm"
                leftIcon={<Award aria-hidden="true" />}
              >
                <Link href="/solicitar-certificado">Certificados y Avales</Link>
              </Button>
              <Button
                asChild
                variant="ghost"
                size="sm"
                leftIcon={<ArrowLeft aria-hidden="true" />}
              >
                <Link href="/login">Acceso Equipo PubManager</Link>
              </Button>
            </>
          }
        />

        <ResearcherPortalWorkspace />
      </div>
    </MetrikPageShell>
  );
}
