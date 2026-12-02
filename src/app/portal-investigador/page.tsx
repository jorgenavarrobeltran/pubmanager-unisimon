'use client';

import Link from 'next/link';
import { ShieldCheck, Award, ArrowLeft, BookOpen } from 'lucide-react';
import ResearcherPortalWorkspace from '@/components/ResearcherPortalWorkspace';

export default function PortalInvestigadorPage() {
  return (
    <div style={{ minHeight: '100vh', background: '#F1F5F9', padding: '28px 18px 64px' }}>
      <div style={{ maxWidth: '1160px', margin: '0 auto' }}>
        {/* Hero Institucional */}
        <div
          style={{
            background: 'linear-gradient(135deg, #064E24 0%, #09843B 55%, #0E7490 100%)',
            borderRadius: '22px',
            padding: '28px 32px',
            color: 'white',
            marginBottom: '22px',
            boxShadow: '0 14px 34px rgba(9, 132, 59, 0.25)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px' }}>
            <div style={{ maxWidth: '720px' }}>
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '5px 12px',
                  borderRadius: '99px',
                  background: 'rgba(255,255,255,0.16)',
                  fontSize: '11.5px',
                  fontWeight: 800,
                  letterSpacing: '0.4px',
                  marginBottom: '10px',
                }}
              >
                <BookOpen size={15} /> VENTANILLA ÚNICA DEL INVESTIGADOR · DEPARTAMENTO DE PUBLICACIONES
              </div>
              <h1 style={{ margin: '0 0 8px', fontSize: '26px', fontWeight: 900 }}>
                Portal de Trazabilidad de Artículos, Servicios Editoriales y Reporte de Producción
              </h1>
              <p style={{ margin: 0, fontSize: '13.5px', opacity: 0.92, lineHeight: 1.55 }}>
                Registre su artículo una sola vez y gestione sin datos redundantes: Verificación de Revistas Depredadoras, Revisión de Similitud (Compilatio Magister+), Traducción ENAGO, Pago APC y Notificación de Artículos Indexados para cumplimiento de metas.
              </p>
            </div>

            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <Link
                href="/verificar-revista"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '7px',
                  padding: '10px 15px',
                  borderRadius: '12px',
                  background: 'white',
                  color: '#064E24',
                  fontSize: '12.5px',
                  fontWeight: 800,
                  textDecoration: 'none',
                }}
              >
                <ShieldCheck size={15} /> Test Revistas (15 preguntas)
              </Link>
              <Link
                href="/solicitar-certificado"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '7px',
                  padding: '10px 15px',
                  borderRadius: '12px',
                  background: 'rgba(255,255,255,0.16)',
                  border: '1px solid rgba(255,255,255,0.28)',
                  color: 'white',
                  fontSize: '12.5px',
                  fontWeight: 700,
                  textDecoration: 'none',
                }}
              >
                <Award size={15} /> Certificados y Avales
              </Link>
              <Link
                href="/login"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '7px',
                  padding: '10px 15px',
                  borderRadius: '12px',
                  background: 'rgba(15,23,42,0.32)',
                  color: 'white',
                  fontSize: '12.5px',
                  fontWeight: 700,
                  textDecoration: 'none',
                }}
              >
                <ArrowLeft size={15} /> Acceso Equipo PubManager
              </Link>
            </div>
          </div>
        </div>

        <ResearcherPortalWorkspace />
      </div>
    </div>
  );
}
