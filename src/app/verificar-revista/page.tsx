'use client';

import Link from 'next/link';
import { ShieldCheck, ArrowLeft, FileText } from 'lucide-react';
import JournalPredatoryChecker from '@/components/JournalPredatoryChecker';

export default function VerificarRevistaPublicPage() {
  return (
    <div style={{ minHeight: '100vh', background: '#F1F5F9', padding: '28px 18px 60px' }}>
      <div style={{ maxWidth: '1080px', margin: '0 auto' }}>
        <div
          style={{
            background: 'linear-gradient(135deg, #064E24 0%, #09843B 58%, #0F766E 100%)',
            borderRadius: '22px',
            padding: '28px 32px',
            color: 'white',
            marginBottom: '22px',
            boxShadow: '0 14px 32px rgba(9, 132, 59, 0.25)',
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
                <ShieldCheck size={15} /> PROTOCOLO INSTITUCIONAL DE REPUTACIÓN EDITORIAL · UNISIMÓN
              </div>
              <h1 style={{ margin: '0 0 8px', fontSize: '26px', fontWeight: 900 }}>
                Verificador de Idoneidad de Revistas Científicas (Anti-Depredadoras)
              </h1>
              <p style={{ margin: 0, fontSize: '13.5px', opacity: 0.92, lineHeight: 1.55 }}>
                Herramienta oficial de autoevaluación de 15 criterios dicotómicos para prevenir la postulación en revistas depredadoras, secuestradas (hijacked) o sin vigencia activa en Scopus / Web of Science.
              </p>
            </div>

            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <Link
                href="/portal-investigador"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '7px',
                  padding: '10px 16px',
                  borderRadius: '12px',
                  background: 'white',
                  color: '#064E24',
                  fontSize: '13px',
                  fontWeight: 800,
                  textDecoration: 'none',
                }}
              >
                <FileText size={15} /> Ir al Portal del Investigador
              </Link>
              <Link
                href="/login"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '7px',
                  padding: '10px 16px',
                  borderRadius: '12px',
                  background: 'rgba(255,255,255,0.15)',
                  border: '1px solid rgba(255,255,255,0.3)',
                  color: 'white',
                  fontSize: '13px',
                  fontWeight: 700,
                  textDecoration: 'none',
                }}
              >
                <ArrowLeft size={15} /> PubManager Interno
              </Link>
            </div>
          </div>
        </div>

        <JournalPredatoryChecker />
      </div>
    </div>
  );
}
