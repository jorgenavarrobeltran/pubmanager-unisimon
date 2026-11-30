'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Download,
  Printer,
  Palette,
  ZoomIn,
  ZoomOut,
  ArrowLeft,
  BookOpen,
  Sparkles,
  ExternalLink,
  CheckCircle2,
  Award,
  Globe,
  ShieldCheck,
  GraduationCap,
  Users,
  TrendingUp,
  Layers,
} from 'lucide-react';

export type BulletinThemeKey = 'esmeralda' | 'marfil' | 'caribe';

interface BulletinProps {
  standalonePrint?: boolean;
  initialTheme?: BulletinThemeKey;
}

const THEMES: Record<
  BulletinThemeKey,
  {
    name: string;
    badge: string;
    coverBg: string;
    coverText: string;
    coverSubtext: string;
    coverCardBg: string;
    coverCardBorder: string;
    accent: string;
    accentGold: string;
    primary: string;
    primaryDark: string;
    pillBg: string;
    pillText: string;
  }
> = {
  esmeralda: {
    name: 'Estilo A · Institucional Esmeralda & Oro',
    badge: 'Recomendado',
    coverBg: 'linear-gradient(155deg, #032912 0%, #064E24 48%, #09843B 100%)',
    coverText: '#FFFFFF',
    coverSubtext: 'rgba(255,255,255,0.86)',
    coverCardBg: 'rgba(255,255,255,0.09)',
    coverCardBorder: 'rgba(212,175,55,0.38)',
    accent: '#09843B',
    accentGold: '#C59B27',
    primary: '#064E24',
    primaryDark: '#032912',
    pillBg: '#ECFDF5',
    pillText: '#065F46',
  },
  marfil: {
    name: 'Estilo B · Revista Suiza Papel Marfil',
    badge: 'Clásico Editorial',
    coverBg: 'linear-gradient(180deg, #FAF8F2 0%, #F3EFE4 100%)',
    coverText: '#0F172A',
    coverSubtext: '#334155',
    coverCardBg: '#FFFFFF',
    coverCardBorder: '#D6D0C0',
    accent: '#09843B',
    accentGold: '#9A7418',
    primary: '#0F172A',
    primaryDark: '#064E24',
    pillBg: '#F1F5F9',
    pillText: '#0F172A',
  },
  caribe: {
    name: 'Estilo C · Caribe Abierto & Ciencia',
    badge: 'Inspiración FILSAI / Escuela',
    coverBg: 'linear-gradient(150deg, #07192F 0%, #0B2545 48%, #006D77 100%)',
    coverText: '#FFFFFF',
    coverSubtext: 'rgba(255,255,255,0.88)',
    coverCardBg: 'rgba(255,255,255,0.10)',
    coverCardBorder: 'rgba(0,174,199,0.45)',
    accent: '#00838F',
    accentGold: '#F1B42F',
    primary: '#0B2545',
    primaryDark: '#07192F',
    pillBg: '#ECFEFF',
    pillText: '#0E7490',
  },
};

const BRAND_RAINBOW = ['#5BB65C', '#F7E625', '#F1B42F', '#EC7330', '#00AEC7'];

const SCOPUS_SERIES = [
  { year: '2020', total: 226, apc: 18 },
  { year: '2021', total: 165, apc: 49 },
  { year: '2022', total: 161, apc: 61 },
  { year: '2023', total: 169, apc: 40 },
  { year: '2024', total: 204, apc: 62 },
  { year: '2025', total: 259, apc: 84 },
  { year: '2026', total: 269, apc: 87 },
];

const APC_COP_SERIES = [
  { year: '2020', articles: 18, copM: 64.1 },
  { year: '2021', articles: 49, copM: 265.6 },
  { year: '2022', articles: 61, copM: 377.4 },
  { year: '2023', articles: 40, copM: 337.0 },
  { year: '2024', articles: 62, copM: 502.1 },
  { year: '2025', articles: 84, copM: 752.9 },
  { year: '2026*', articles: 87, copM: 684.3 },
];

const BOOKS_2026 = [
  {
    title: 'Puentes de conocimiento: hacia una nueva cooperación binacional Colombia–Ecuador',
    authors: 'L. F. Echeverría-King, T. Lafont Castillo, L. Ortiz Torregroza, H. Hurtatis & S. Fajardo',
    isbn: '978-628-7852-18-1 (Digital) · 978-628-7852-17-4 (Impreso)',
    type: 'Libro resultado de investigación',
    handle: 'hdl.handle.net/20.500.12442/18817',
    color: '#064E24',
  },
  {
    title: 'Gobierno y gobernanza de la educación superior en Iberoamérica: teorías, prácticas',
    authors: 'A. Pardo García, L. Vásquez Ruiz, E. Mojica Acevedo, D. Lago & P. Martínez Barrios (Comps.)',
    isbn: '978-628-7852-13-6 · Obra compilatoria (17 capítulos)',
    type: 'Obra colectiva iberoamericana',
    handle: 'hdl.handle.net/20.500.12442/17324',
    color: '#006D77',
  },
  {
    title: 'Salud Renal Poblacional. Estrategia cardio-reno-metabólica como política de Estado',
    authors: 'G. J. Aroca Martínez, S. Á. Depine, M. P. Aroca & P. Amair',
    isbn: '978-628-7852-20-4 (Digital) · 978-628-7852-19-8 (Impreso)',
    type: 'Ciencias de la Salud · Política Pública',
    handle: 'Repositorio Institucional Bonga',
    color: '#1E3A8A',
  },
  {
    title: 'Del conflicto armado hacia la paz en el nor-oriente colombiano: el patrimonio sensible y las memorias vivas',
    authors: 'S. M. Serrano Mora, L. F. Jaimes Alvarado & L. M. Castellón Valdez',
    isbn: '978-628-7852-15-0 (Digital) · 978-628-7852-14-3 (Impreso)',
    type: 'Paz, Memoria y Territorio · Sede Cúcuta',
    handle: 'Acceso abierto Ediciones Unisimón',
    color: '#7C2D12',
  },
  {
    title: 'Modelos filosóficos y éticos: una mirada crítica',
    authors: 'Cristóbal Elpidio Arteta Ripoll',
    isbn: '978-628-7852-16-7 · DOI: 10.17081/r.book.2026.09.19013',
    type: 'Humanidades y Pensamiento Crítico',
    handle: 'doi.org/10.17081/r.book.2026.09.19013',
    color: '#581C87',
  },
];

const JOURNALS_DATA = [
  {
    name: 'Psicogente',
    hIndex: 60,
    scopus: 'Scopus Q4',
    publindex: 'Publindex C',
    area: 'Psicología y Ciencias Sociales',
    editor: 'Wilmar Pineda · Coed. Heidy Borja Vargas',
    accent: '#09843B',
  },
  {
    name: 'Educación y Humanismo',
    hIndex: 47,
    scopus: 'Scopus Q3',
    publindex: 'Publindex B',
    area: 'Educación, Pedagogía y Humanidades',
    editor: 'Yurley Hernández · Coed. Jair Padilla García',
    accent: '#0284C7',
  },
  {
    name: 'Desarrollo Gerencial',
    hIndex: 32,
    scopus: 'DOAJ / Redalyc / SciELO',
    publindex: 'Publindex B',
    area: 'Administración, Economía y Negocios',
    editor: 'Ronald Prieto · Coed. Yessica Muñoz Reyes',
    accent: '#D97706',
  },
  {
    name: 'Justicia',
    hIndex: 31,
    scopus: 'Scopus Q2',
    publindex: 'Publindex B',
    area: 'Derecho, Ciencia Política y Sociojurídica',
    editor: 'Sandra Viviana Díaz Rincón',
    accent: '#7C3AED',
  },
  {
    name: 'Investigación e Innovación en Ingenierías',
    hIndex: 25,
    scopus: 'DOAJ / Redalyc / Latindex',
    publindex: 'Publindex B',
    area: 'Ingeniería, Tecnología y Ciencias Aplicadas',
    editor: 'Paola Sánchez · Coed. Alejandro Corrales',
    accent: '#0F766E',
  },
];

const TEAM_PORTRAITS = [
  { name: 'Jorge Navarro Beltrán', role: 'Jefe Dpto. Publicaciones', photo: '/editors-school/team/team_p9_img9.jpeg' },
  { name: 'Yessica Muñoz Reyes', role: 'Gestora Editorial · FAN', photo: '/editors-school/team/team_p9_img11.jpeg' },
  { name: 'Juan Fernando Piñeres', role: 'Edición Libros & Compilatio', photo: '/editors-school/team/team_p9_img12.jpeg' },
  { name: 'Jair Padilla García', role: 'Coeditor Educación y Hum.', photo: '/editors-school/team/team_p9_img13.jpeg' },
  { name: 'Heidy Borja Vargas', role: 'Coeditora Psicogente · IA', photo: '/editors-school/team/team_p10_img13.jpeg' },
  { name: 'Sharon Benítez Ayala', role: 'Administradora OJS & XML', photo: '/editors-school/team/team_p10_img15.jpeg' },
  { name: 'Alejandro Corrales B.', role: 'Coeditor Ingenierías · OJS', photo: '/editors-school/team/team_p10_img16.jpeg' },
  { name: 'Juan Manuel Arenas P.', role: 'Gestor Analítica Metri-K', photo: '/editors-school/team/team_p10_img17.jpeg' },
  { name: 'Danilo Valenzuela Luna', role: 'Gestor Minciencias Metri-K', photo: '/editors-school/team/team_p10_img18.jpeg' },
];

function RainbowStrip({ height = 4 }: { height?: number }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', height: `${height}px`, width: '100%', flexShrink: 0 }}>
      {BRAND_RAINBOW.map((c, idx) => (
        <div key={idx} style={{ background: c }} />
      ))}
    </div>
  );
}

function RunningHeader({ sectionNum, sectionTitle, theme }: { sectionNum: string; sectionTitle: string; theme: (typeof THEMES)['esmeralda'] }) {
  return (
    <header
      style={{
        height: '46px',
        padding: '0 40px',
        borderBottom: '1px solid #E2E8F0',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexShrink: 0,
        background: '#FFFFFF',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
        <span
          style={{
            fontSize: '10px',
            fontWeight: 800,
            color: '#FFFFFF',
            background: theme.primary,
            padding: '2px 7px',
            borderRadius: '4px',
            letterSpacing: '0.8px',
          }}
        >
          SECCIÓN {sectionNum}
        </span>
        <span style={{ fontSize: '10px', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.9px' }}>
          {sectionTitle}
        </span>
      </div>
      <div style={{ fontSize: '9.5px', fontWeight: 700, color: '#64748B', letterSpacing: '0.5px' }}>
        BOLETÍN DE GESTIÓN EDITORIAL Y CIENCIA AL ALCANCE DE TODOS · EDICIONES UNISIMÓN
      </div>
    </header>
  );
}

function RunningFooter({ pageNum, theme }: { pageNum: number; theme: (typeof THEMES)['esmeralda'] }) {
  return (
    <footer
      style={{
        height: '40px',
        padding: '0 40px',
        borderTop: '1px solid #E2E8F0',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexShrink: 0,
        background: '#FAFAFA',
        fontSize: '9.5px',
        color: '#64748B',
      }}
    >
      <div style={{ fontWeight: 600 }}>
        Universidad Simón Bolívar · Barranquilla y Cúcuta · Vigilada Mineducación · <strong style={{ color: theme.primary }}>bonga.unisimon.edu.co</strong>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
        <span>Año 1 · N.º 1 · Balance 2026</span>
        <span
          style={{
            fontWeight: 800,
            color: theme.primary,
            background: '#ECFDF5',
            border: '1px solid #BBF7D0',
            padding: '2px 8px',
            borderRadius: '10px',
            fontSize: '10px',
          }}
        >
          {String(pageNum).padStart(2, '0')} / 08
        </span>
      </div>
    </footer>
  );
}

export default function BoletinEditorial2026({ standalonePrint = false, initialTheme = 'esmeralda' }: BulletinProps) {
  const [themeKey, setThemeKey] = useState<BulletinThemeKey>(initialTheme);
  const [zoom, setZoom] = useState<number>(standalonePrint ? 1 : 0.92);
  const theme = THEMES[themeKey];

  const scrollToPage = (n: number) => {
    const el = document.getElementById(`boletin-page-${n}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const pageShellStyle: React.CSSProperties = {
    width: '816px',
    height: '1056px',
    background: '#FFFFFF',
    position: 'relative',
    overflow: 'hidden',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
    boxShadow: standalonePrint ? 'none' : '0 18px 45px -12px rgba(15, 23, 42, 0.22)',
    borderRadius: standalonePrint ? '0px' : '4px',
    boxSizing: 'border-box',
    fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
    color: '#0F172A',
  };

  return (
    <div className="boletin-root" style={{ background: standalonePrint ? '#FFFFFF' : '#E2E8F0', minHeight: '100vh', paddingBottom: standalonePrint ? 0 : '48px' }}>
      {/* Editorial Display Font + Exact US Letter Print Rules */}
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,600;0,700;0,800;1,600&display=swap');

        @media print {
          @page {
            size: 8.5in 11in;
            margin: 0;
          }
          html, body {
            margin: 0 !important;
            padding: 0 !important;
            width: 8.5in !important;
            background: #FFFFFF !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .sidebar, .boletin-no-print {
            display: none !important;
          }
          .app-layout, .main-content, .boletin-root, .boletin-pages-wrapper {
            display: block !important;
            margin: 0 !important;
            padding: 0 !important;
            width: 8.5in !important;
            background: #FFFFFF !important;
            transform: none !important;
          }
          .boletin-zoom-stage {
            transform: none !important;
            gap: 0 !important;
            padding: 0 !important;
            display: block !important;
          }
          .boletin-page {
            width: 8.5in !important;
            height: 11in !important;
            max-height: 11in !important;
            margin: 0 !important;
            border-radius: 0 !important;
            box-shadow: none !important;
            overflow: hidden !important;
            page-break-after: always !important;
            break-after: page !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
          }
          .boletin-page:last-child {
            page-break-after: auto !important;
            break-after: auto !important;
          }
        }
      `}</style>

      {/* ─── INTERACTIVE VIEWER TOOLBAR (HIDDEN IN PRINT / PDF) ─── */}
      {!standalonePrint && (
        <div
          className="boletin-no-print"
          style={{
            position: 'sticky',
            top: 0,
            zIndex: 50,
            background: 'rgba(15, 23, 42, 0.94)',
            backdropFilter: 'blur(12px)',
            borderBottom: '1px solid rgba(255,255,255,0.12)',
            padding: '12px 28px',
            color: '#FFFFFF',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '14px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <Link
              href="/reports"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                color: '#CBD5E1',
                textDecoration: 'none',
                fontSize: '12px',
                fontWeight: 600,
                padding: '6px 10px',
                borderRadius: '8px',
                background: 'rgba(255,255,255,0.08)',
              }}
            >
              <ArrowLeft size={14} /> Informes
            </Link>
            <div>
              <div style={{ fontSize: '14px', fontWeight: 800, letterSpacing: '0.2px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <BookOpen size={16} color="#4ADE80" />
                Boletín de Gestión Editorial y Ciencia al Alcance de Todos
                <span style={{ fontSize: '10px', background: '#09843B', color: '#FFFFFF', padding: '2px 8px', borderRadius: '10px', fontWeight: 700 }}>
                  Año 1 · N.º 1 · 8 Págs.
                </span>
              </div>
              <div style={{ fontSize: '11px', color: '#94A3B8' }}>
                Ediciones Universidad Simón Bolívar · Formato US Letter (8.5 × 11 in) · Cifras consolidadas en vivo 2026
              </div>
            </div>
          </div>

          {/* Style Switcher + Page Jump + Actions */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', background: 'rgba(255,255,255,0.08)', padding: '4px 8px', borderRadius: '10px' }}>
              <Palette size={14} color="#FBBF24" />
              <select
                value={themeKey}
                onChange={(e) => setThemeKey(e.target.value as BulletinThemeKey)}
                style={{
                  background: 'transparent',
                  color: '#FFFFFF',
                  border: 'none',
                  fontSize: '12px',
                  fontWeight: 700,
                  outline: 'none',
                  cursor: 'pointer',
                }}
              >
                <option value="esmeralda" style={{ color: '#0F172A' }}>Estilo A · Institucional Esmeralda & Oro</option>
                <option value="marfil" style={{ color: '#0F172A' }}>Estilo B · Revista Suiza Papel Marfil</option>
                <option value="caribe" style={{ color: '#0F172A' }}>Estilo C · Caribe Contemporáneo & FILSAI</option>
              </select>
            </div>

            {/* Quick Page Jump */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '3px', background: 'rgba(255,255,255,0.06)', padding: '3px', borderRadius: '8px' }}>
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => scrollToPage(n)}
                  title={`Ir a página ${n}`}
                  style={{
                    width: '24px',
                    height: '24px',
                    borderRadius: '6px',
                    border: 'none',
                    background: 'transparent',
                    color: '#E2E8F0',
                    fontSize: '11px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {n}
                </button>
              ))}
            </div>

            {/* Zoom */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', background: 'rgba(255,255,255,0.08)', padding: '3px 6px', borderRadius: '8px' }}>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.65, Number((z - 0.1).toFixed(2))))}
                style={{ background: 'none', border: 'none', color: '#FFFFFF', cursor: 'pointer', display: 'flex' }}
              >
                <ZoomOut size={14} />
              </button>
              <span style={{ fontSize: '11px', fontWeight: 700, minWidth: '38px', textAlign: 'center' }}>{Math.round(zoom * 100)}%</span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(1.2, Number((z + 0.1).toFixed(2))))}
                style={{ background: 'none', border: 'none', color: '#FFFFFF', cursor: 'pointer', display: 'flex' }}
              >
                <ZoomIn size={14} />
              </button>
            </div>

            <a
              href={
                themeKey === 'marfil'
                  ? '/boletin/Boletin_Gestion_Editorial_Unisimon_2026_Estilo_Marfil.pdf'
                  : themeKey === 'caribe'
                    ? '/boletin/Boletin_Gestion_Editorial_Unisimon_2026_Estilo_Caribe.pdf'
                    : '/boletin/Boletin_Gestion_Editorial_Unisimon_2026.pdf'
              }
              download={`Boletin_Gestion_Editorial_Unisimon_2026_${themeKey}.pdf`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 14px',
                borderRadius: '9px',
                background: 'linear-gradient(135deg, #09843B, #10B981)',
                color: '#FFFFFF',
                fontSize: '12px',
                fontWeight: 800,
                textDecoration: 'none',
                boxShadow: '0 4px 14px rgba(16, 185, 129, 0.35)',
              }}
            >
              <Download size={14} /> Descargar PDF Oficial (8 Págs.)
            </a>

            <button
              type="button"
              onClick={() => window.print()}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 13px',
                borderRadius: '9px',
                background: 'rgba(255,255,255,0.12)',
                border: '1px solid rgba(255,255,255,0.22)',
                color: '#FFFFFF',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <Printer size={14} /> Imprimir Estilo Actual
            </button>
          </div>
        </div>
      )}

      {/* ─── 8 MAGAZINE PAGES STAGE ─── */}
      <div className="boletin-pages-wrapper" style={{ display: 'flex', justifyContent: 'center', padding: standalonePrint ? 0 : '28px 16px' }}>
        <div
          className="boletin-zoom-stage"
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: standalonePrint ? '0px' : '32px',
            transform: standalonePrint ? 'none' : `scale(${zoom})`,
            transformOrigin: 'top center',
          }}
        >
          {/* =====================================================================
              PÁGINA 01 — PORTADA EDITORIAL INSIGNIA
             ===================================================================== */}
          <section id="boletin-page-1" className="boletin-page" style={{ ...pageShellStyle, background: theme.coverBg, color: theme.coverText }}>
            {/* Watermark Monogram */}
            <img
              src="/boletin/monograma-unisimon.png"
              alt=""
              style={{
                position: 'absolute',
                right: '-65px',
                top: '210px',
                width: '470px',
                opacity: themeKey === 'marfil' ? 0.04 : 0.08,
                pointerEvents: 'none',
                filter: themeKey === 'marfil' ? 'none' : 'invert(1)',
              }}
            />

            {/* Top Institutional White Strip with Official Header + Alta Calidad */}
            <div>
              <div
                style={{
                  background: '#FFFFFF',
                  padding: '16px 38px 14px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  borderBottom: `3px solid ${theme.accentGold}`,
                }}
              >
                <img
                  src="/boletin/header-unisimon-alta-calidad.png"
                  alt="Universidad Simón Bolívar — Acreditación Institucional en Alta Calidad 2021-2029"
                  style={{ height: '56px', width: 'auto', objectFit: 'contain' }}
                />
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '9.5px', fontWeight: 800, color: '#064E24', letterSpacing: '1.2px', textTransform: 'uppercase' }}>
                    Vicerrectoría de Investigación, Extensión e Innovación
                  </div>
                  <div style={{ fontSize: '12px', fontWeight: 800, color: '#0F172A', marginTop: '2px' }}>
                    DEPARTAMENTO DE PUBLICACIONES
                  </div>
                  <div style={{ fontSize: '9.5px', fontWeight: 600, color: '#64748B' }}>
                    Sello Editorial · Ediciones Universidad Simón Bolívar
                  </div>
                </div>
              </div>
              <RainbowStrip height={5} />
            </div>

            {/* Center Masthead & Editorial Statement */}
            <div style={{ padding: '32px 46px 18px', position: 'relative', zIndex: 2, flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div>
                {/* Issue Metadata Pill */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '18px' }}>
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '5px 14px',
                      borderRadius: '20px',
                      background: theme.coverCardBg,
                      border: `1px solid ${theme.coverCardBorder}`,
                      fontSize: '10.5px',
                      fontWeight: 800,
                      letterSpacing: '1.1px',
                      textTransform: 'uppercase',
                      color: themeKey === 'marfil' ? '#064E24' : '#FDE68A',
                    }}
                  >
                    <Sparkles size={12} /> AÑO 1 · N.º 1 · EDICIÓN ESPECIAL BALANCE 2026 · SEMESTRAL
                  </div>
                  <span style={{ fontSize: '10.5px', fontWeight: 700, opacity: 0.82, letterSpacing: '0.6px' }}>
                    BARRANQUILLA & CÚCUTA · NOVIEMBRE 2026
                  </span>
                </div>

                {/* Grand Editorial Title */}
                <div
                  style={{
                    fontSize: '12px',
                    fontWeight: 800,
                    letterSpacing: '2.5px',
                    textTransform: 'uppercase',
                    color: themeKey === 'marfil' ? '#09843B' : '#86EFAC',
                    marginBottom: '8px',
                  }}
                >
                  EDICIONES UNIVERSIDAD SIMÓN BOLÍVAR · PÁGINA ABIERTA
                </div>
                <h1
                  style={{
                    fontFamily: "'Playfair Display', Georgia, serif",
                    fontSize: '42px',
                    fontWeight: 800,
                    lineHeight: 1.08,
                    margin: '0 0 16px 0',
                    letterSpacing: '-0.5px',
                  }}
                >
                  Boletín de Gestión Editorial y Ciencia al Alcance de Todos
                </h1>
                <p
                  style={{
                    fontSize: '14.5px',
                    lineHeight: 1.55,
                    color: theme.coverSubtext,
                    maxWidth: '670px',
                    margin: 0,
                    fontWeight: 400,
                  }}
                >
                  Memoria ejecutiva de impacto científico, producción bibliográfica 100 % en acceso abierto gratuito,
                  integridad académica, formación de nuevos editores y proyección internacional en el Gran Caribe.
                </p>
              </div>

              {/* 4 Grand Cover Impact Cards */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', margin: '22px 0' }}>
                {[
                  {
                    num: '269',
                    unit: 'PAPERS SCOPUS',
                    desc: 'Máximo histórico institucional en 2026 (+31,9 % vs. 2024)',
                    accentColor: themeKey === 'marfil' ? '#064E24' : '#4ADE80',
                  },
                  {
                    num: '87',
                    unit: 'APOYOS APC 2026',
                    desc: '95,4 % en revistas Q1 y Q2 · 32,3 % del total Scopus USB',
                    accentColor: themeKey === 'marfil' ? '#0284C7' : '#38BDF8',
                  },
                  {
                    num: '551',
                    unit: 'LIBROS SELLO USB',
                    desc: '473 obras libres en Bonga · 0 barreras comerciales',
                    accentColor: themeKey === 'marfil' ? '#B45309' : '#FBBF24',
                  },
                  {
                    num: '126',
                    unit: 'AUDITORÍAS ÉTICAS',
                    desc: '97,6 % similitud ≤ 20 % en Compilatio Magister+ (media 5,9 %)',
                    accentColor: themeKey === 'marfil' ? '#7C3AED' : '#C084FC',
                  },
                ].map((kpi, idx) => (
                  <div
                    key={idx}
                    style={{
                      background: theme.coverCardBg,
                      border: `1px solid ${theme.coverCardBorder}`,
                      borderRadius: '14px',
                      padding: '16px 14px',
                      backdropFilter: 'blur(8px)',
                    }}
                  >
                    <div style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: '34px', fontWeight: 800, lineHeight: 1, color: kpi.accentColor }}>
                      {kpi.num}
                    </div>
                    <div style={{ fontSize: '9.5px', fontWeight: 800, letterSpacing: '0.8px', marginTop: '6px', textTransform: 'uppercase' }}>
                      {kpi.unit}
                    </div>
                    <div style={{ fontSize: '10.5px', lineHeight: 1.35, marginTop: '5px', color: theme.coverSubtext }}>
                      {kpi.desc}
                    </div>
                  </div>
                ))}
              </div>

              {/* Cover Feature Highlights Split (FILSAI + Escuela de Editores) */}
              <div style={{ display: 'grid', gridTemplateColumns: '1.25fr 1fr', gap: '14px' }}>
                <div
                  style={{
                    background: themeKey === 'marfil' ? '#064E24' : 'rgba(0,0,0,0.26)',
                    color: '#FFFFFF',
                    borderRadius: '14px',
                    padding: '18px 20px',
                    border: `1px solid ${theme.coverCardBorder}`,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                  }}
                >
                  <div>
                    <span style={{ fontSize: '9.5px', fontWeight: 800, letterSpacing: '1px', color: '#FDE68A', textTransform: 'uppercase' }}>
                      ★ HITO INSULAR Y CARIBEÑO · FILSAI 2026
                    </span>
                    <h3 style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: '19px', fontWeight: 700, margin: '6px 0 6px', lineHeight: 1.25 }}>
                      Única universidad del Caribe con stand propio en la Feria Internacional del Libro de San Andrés
                    </h3>
                    <p style={{ fontSize: '11px', lineHeight: 1.45, color: 'rgba(255,255,255,0.85)', margin: 0 }}>
                      Bajo el lema <em>«Sii Ina Wii – Mar adentro, mirar dentro»</em>, Ediciones Unisimón llevó su catálogo abierto sin venta comercial: cada visitante descargó libros completos gratis vía código QR desde Bonga.
                    </p>
                  </div>
                  <div style={{ fontSize: '10px', fontWeight: 700, color: '#86EFAC', marginTop: '10px' }}>
                    16 al 20 de septiembre de 2026 · Proyecto de Interés Nacional MinCulturas → Pág. 03
                  </div>
                </div>

                <div
                  style={{
                    background: theme.coverCardBg,
                    borderRadius: '14px',
                    padding: '18px 20px',
                    border: `1px solid ${theme.coverCardBorder}`,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                  }}
                >
                  <div>
                    <span style={{ fontSize: '9.5px', fontWeight: 800, letterSpacing: '1px', color: themeKey === 'marfil' ? '#09843B' : '#7DD3FC', textTransform: 'uppercase' }}>
                      SEMILLEROS SI2 · FORMACIÓN EDITORIAL
                    </span>
                    <h3 style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: '18px', fontWeight: 700, margin: '6px 0 6px', lineHeight: 1.25 }}>
                      Escuela de Editoras y Editores: 3.ª Cohorte y Pasantía PEC
                    </h3>
                    <p style={{ fontSize: '11px', lineHeight: 1.45, color: theme.coverSubtext, margin: 0 }}>
                      51 participantes acumulados (2024–2026), 58 horas de formación teórico-práctica en XML JATS, IA, ética y OJS junto a nuestras 5 revistas científicas.
                    </p>
                  </div>
                  <div style={{ fontSize: '10px', fontWeight: 700, color: themeKey === 'marfil' ? '#064E24' : '#FDE68A', marginTop: '10px' }}>
                    204 asistentes en 3.ª Jornada + 137 Mentorías → Pág. 07
                  </div>
                </div>
              </div>

              {/* Bottom Table of Contents Strip */}
              <div
                style={{
                  marginTop: '18px',
                  paddingTop: '14px',
                  borderTop: `1px solid ${themeKey === 'marfil' ? '#CBD5E1' : 'rgba(255,255,255,0.2)'}`,
                  display: 'grid',
                  gridTemplateColumns: 'repeat(7, 1fr)',
                  gap: '6px',
                  fontSize: '9.2px',
                }}
              >
                {[
                  ['02', 'Editorial & KPIs'],
                  ['03', 'Libros & FILSAI'],
                  ['04', 'Revistas & Scopus'],
                  ['05', 'APC & Traducción'],
                  ['06', 'Compilatio & Avales'],
                  ['07', 'Escuela & Jornadas'],
                  ['08', 'Finanzas & Equipo'],
                ].map(([pg, label]) => (
                  <div key={pg} style={{ lineHeight: 1.25 }}>
                    <div style={{ fontWeight: 800, color: themeKey === 'marfil' ? '#09843B' : '#FDE68A' }}>PÁG. {pg}</div>
                    <div style={{ color: theme.coverSubtext, fontWeight: 600 }}>{label}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Cover Bottom Signature Bar */}
            <div
              style={{
                background: 'rgba(0,0,0,0.28)',
                padding: '10px 46px',
                fontSize: '10px',
                color: '#FFFFFF',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <span>
                <strong>Filosofía Institucional:</strong> Democratizar la ciencia poniéndola al alcance gratuito de todos · Acceso Abierto Diamante
              </span>
              <span style={{ fontWeight: 700, color: '#86EFAC', whiteSpace: 'nowrap', flexShrink: 0 }}>ediciones@unisimon.edu.co · Pág. 01 / 08</span>
            </div>
          </section>

          {/* =====================================================================
              PÁGINA 02 — CARTA EDITORIAL Y RADIOGRAFÍA EJECUTIVA 2026
             ===================================================================== */}
          <section id="boletin-page-2" className="boletin-page" style={pageShellStyle}>
            <RunningHeader sectionNum="01" sectionTitle="Carta del Editor y Radiografía Ejecutiva 2026" theme={theme} />

            <div style={{ padding: '26px 40px 20px', flex: 1, display: 'grid', gridTemplateColumns: '1.08fr 0.92fr', gap: '28px' }}>
              {/* Left Column: Editorial Letter */}
              <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                <div>
                  <div style={{ fontSize: '10px', fontWeight: 800, color: '#09843B', letterSpacing: '1.2px', textTransform: 'uppercase', marginBottom: '4px' }}>
                    PRESENTACIÓN INSTITUCIONAL
                  </div>
                  <h2
                    style={{
                      fontFamily: "'Playfair Display', Georgia, serif",
                      fontSize: '25px',
                      fontWeight: 800,
                      lineHeight: 1.18,
                      color: '#0F172A',
                      margin: '0 0 14px 0',
                    }}
                  >
                    Ciencia abierta, rigurosa y sin barreras comerciales desde las regiones
                  </h2>

                  <div style={{ fontSize: '11.2px', lineHeight: 1.62, color: '#334155', textAlign: 'justify', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <p style={{ margin: 0 }}>
                      El cierre de la vigencia 2026 marca un punto de inflexión para el ecosistema editorial y científico de la{' '}
                      <strong>Universidad Simón Bolívar</strong> en sus sedes de Barranquilla y Cúcuta. Por primera vez en nuestra serie histórica,
                      la institución alcanzó <strong>269 artículos y revisiones indexados en Scopus</strong> en un solo año, consolidando un crecimiento
                      del <strong>31,9 %</strong> en el último bienio y demostrando que la excelencia investigativa florece cuando se articula el talento
                      de nuestros profesores con servicios editoriales ágiles, transparentes y basados en datos.
                    </p>
                    <p style={{ margin: 0 }}>
                      Este boletín nace con una convicción ética que nos distingue en el panorama universitario latinoamericano:{' '}
                      <strong>Ediciones Universidad Simón Bolívar no comercializa ni vende libros</strong>. Nuestra razón de ser es democratizar la ciencia
                      poniéndola al alcance gratuito de estudiantes, comunidades, tomadores de decisiones y lectores de cualquier latitud a través del{' '}
                      <strong>Repositorio Institucional Bonga</strong>, donde <strong>473 de nuestras 551 obras históricas (85,8 %)</strong> se descargan libremente.
                    </p>
                    <p style={{ margin: 0 }}>
                      En 2026 llevamos esa filosofía hasta el archipiélago con presencia institucional propia en <strong>FILSAI 2026</strong>, fortalecimos
                      la integridad académica auditando <strong>126 obras en Compilatio Magister+</strong> (con 97,6 % de cumplimiento), financiamos{' '}
                      <strong>87 publicaciones APC</strong> (95,4 % en cuartiles Q1 y Q2), acompañamos <strong>22 manuscritos con traducción especializada Enago</strong>{' '}
                      y formamos a la nueva generación de gestores editoriales en la <strong>3.ª Cohorte de la Escuela de Editoras y Editores</strong>.
                    </p>
                  </div>

                  {/* Pull Quote */}
                  <div
                    style={{
                      margin: '14px 0',
                      padding: '12px 16px',
                      background: '#F0FDF4',
                      borderLeft: '4px solid #09843B',
                      borderRadius: '0 10px 10px 0',
                    }}
                  >
                    <p
                      style={{
                        fontFamily: "'Playfair Display', Georgia, serif",
                        fontStyle: 'italic',
                        fontSize: '12.8px',
                        lineHeight: 1.45,
                        color: '#064E24',
                        margin: 0,
                        fontWeight: 600,
                      }}
                    >
                      «Cada libro descargado sin costo en Bonga y cada artículo publicado en acceso abierto es un acto concreto de equidad cognitiva desde el Caribe y la frontera hacia el mundo».
                    </p>
                  </div>
                </div>

                {/* Author Signature Card + Authorities */}
                <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '12px', padding: '12px 14px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', paddingBottom: '10px', borderBottom: '1px solid #E2E8F0' }}>
                    <img
                      src="/editors-school/team/team_p9_img9.jpeg"
                      alt="Jorge Armando Navarro Beltrán"
                      style={{ width: '50px', height: '50px', borderRadius: '50%', objectFit: 'cover', border: '2px solid #09843B', flexShrink: 0 }}
                    />
                    <div>
                      <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#0F172A' }}>Jorge Armando Navarro Beltrán</div>
                      <div style={{ fontSize: '10.5px', fontWeight: 700, color: '#09843B' }}>Jefe del Departamento de Publicaciones · Editor General</div>
                      <div style={{ fontSize: '9.5px', color: '#64748B' }}>Ingeniero Industrial · MSc. en Salud Pública · Investigador Asociado Minciencias</div>
                    </div>
                  </div>
                  <div style={{ paddingTop: '8px', fontSize: '9.8px', color: '#475569', lineHeight: 1.4 }}>
                    <strong>Dirección Científica e Institucional:</strong> Dr. José Consuegra Bolívar (Rector) · Dr. Luis Eduardo Ortiz Ospino (Vicerrector de Investigación, Extensión e Innovación) · Dra. Nataly Julieth Galán Freyle (Directora de Investigación).
                  </div>
                </div>
              </div>

              {/* Right Column: Executive Scorecard 2026 */}
              <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                <div
                  style={{
                    background: '#0F172A',
                    color: '#FFFFFF',
                    borderRadius: '14px',
                    padding: '18px 20px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                    <span style={{ fontSize: '10px', fontWeight: 800, color: '#4ADE80', letterSpacing: '1px', textTransform: 'uppercase' }}>
                      TABLERO CONSOLIDADO DE GESTIÓN 2026
                    </span>
                    <span style={{ fontSize: '9.5px', color: '#94A3B8' }}>Corte: 27 nov. 2026</span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                    {[
                      { label: 'Producción Scopus 2026', val: '269 art.', sub: '1.453 acumulados 2020–2026', c: '#4ADE80' },
                      { label: 'Fondo Pagos APC 2026', val: '$684,3M', sub: '87 aprobados (72 pag. + 15 giro)', c: '#38BDF8' },
                      { label: 'Calidad APC Q1 + Q2', val: '95,4 %', sub: '47 en Q1 · 36 en Q2 · 4 en Q3', c: '#FBBF24' },
                      { label: 'Traducciones ENAGO', val: '158.031 pal.', sub: '22 papers (100 % Q1/Q2) · $15,99k USD', c: '#A78BFA' },
                      { label: 'Auditorías Compilatio', val: '126 docs', sub: '97,6 % aprobados ≤ 20 % (media 5,9 %)', c: '#34D399' },
                      { label: 'Revistas Institucionales', val: '5 OJS', sub: '3 en Scopus (Q2, Q3, Q4) · h hasta 60', c: '#F472B6' },
                      { label: 'Mentorías Científicas', val: '137 ses.', sub: '119 completadas · 87 investigadores', c: '#2DD4BF' },
                      { label: 'Avales Minciencias 2024', val: '48 cert.', sub: '32 Sello Propio · 16 Ed. Externa', c: '#FDBA74' },
                    ].map((it, i) => (
                      <div key={i} style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '10px', padding: '10px 12px' }}>
                        <div style={{ fontSize: '9.5px', color: '#CBD5E1', fontWeight: 600 }}>{it.label}</div>
                        <div style={{ fontSize: '18px', fontWeight: 800, color: it.c, marginTop: '2px', lineHeight: 1.15 }}>{it.val}</div>
                        <div style={{ fontSize: '9px', color: '#94A3B8', marginTop: '2px' }}>{it.sub}</div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Strategic Pillars Architecture Box */}
                <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '14px', padding: '16px 18px', marginTop: '14px', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                  <div>
                    <div style={{ fontSize: '10.5px', fontWeight: 800, color: '#064E24', textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: '10px' }}>
                      Modelo Integral de Gobernanza Editorial (PubManager 2.0)
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {[
                        {
                          step: '01',
                          title: 'Sello Abierto y Patrimonio Bibliográfico',
                          desc: 'Emparejamiento ISBN Cámara Colombiana del Libro, cosecha DSpace Bonga y presencia cultural en FILSAI.',
                        },
                        {
                          step: '02',
                          title: 'Ruta de Alto Impacto para Artículos (3 Apoyos)',
                          desc: 'Filtro ético Compilatio (≤20 %) + Traducción Q1/Q2 Enago + Financiación APC multi-divisa auditada con TRM.',
                        },
                        {
                          step: '03',
                          title: 'Ecosistema Formativo e Integración con Semilleros',
                          desc: 'Escuela de Editoras y Editores (PEC 58 h), 3.ª Jornada Científica (204 asistentes) y Mentorías personalizadas.',
                        },
                        {
                          step: '04',
                          title: 'Trazabilidad Normativa y Financiera en la Nube',
                          desc: 'Certificados Minciencias 2024 con QR verificable y control presupuestal DataWave (CC 340201008).',
                        },
                      ].map((p) => (
                        <div key={p.step} style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
                          <span
                            style={{
                              width: '22px',
                              height: '22px',
                              borderRadius: '6px',
                              background: '#09843B',
                              color: '#FFFFFF',
                              fontSize: '10px',
                              fontWeight: 800,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                              marginTop: '1px',
                            }}
                          >
                            {p.step}
                          </span>
                          <div>
                            <div style={{ fontSize: '11px', fontWeight: 800, color: '#0F172A' }}>{p.title}</div>
                            <div style={{ fontSize: '10px', color: '#475569', lineHeight: 1.38 }}>{p.desc}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div style={{ borderTop: '1px solid #E2E8F0', paddingTop: '8px', marginTop: '8px', display: 'flex', justifyContent: 'space-between', fontSize: '9.5px', color: '#64748B', fontWeight: 600 }}>
                    <span>Sedes Barranquilla & Cúcuta</span>
                    <span style={{ color: '#09843B', fontWeight: 800 }}>100 % Datos Verificados en Vivo</span>
                  </div>
                </div>
              </div>
            </div>

            <RunningFooter pageNum={2} theme={theme} />
          </section>

          {/* =====================================================================
              PÁGINA 03 — SELLO EDITORIAL, ACCESO ABIERTO EN BONGA Y FILSAI 2026
             ===================================================================== */}
          <section id="boletin-page-3" className="boletin-page" style={pageShellStyle}>
            <RunningHeader sectionNum="02" sectionTitle="Sello Editorial, Repositorio Bonga y Feria Internacional FILSAI 2026" theme={theme} />

            <div style={{ padding: '22px 40px 18px', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '14px' }}>
              {/* Top Section Header + 4 KPIs */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: '20px' }}>
                <div style={{ maxWidth: '450px' }}>
                  <div style={{ fontSize: '10px', fontWeight: 800, color: '#09843B', letterSpacing: '1.1px', textTransform: 'uppercase' }}>
                    LIBROS DE INVESTIGACIÓN Y ACCESO ABIERTO
                  </div>
                  <h2 style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: '24px', fontWeight: 800, margin: '2px 0 4px', color: '#0F172A' }}>
                    Conocimiento sin precio de portada: 551 obras al servicio de la sociedad
                  </h2>
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  {[
                    { v: '551', l: 'Obras catálogo' },
                    { v: '85,8%', l: 'En Bonga (473)' },
                    { v: '5 + 5', l: '2026 pub. / proc.' },
                    { v: '62', l: 'Autores 2026' },
                  ].map((k, i) => (
                    <div key={i} style={{ background: '#F0FDF4', border: '1px solid #BBF7D0', borderRadius: '10px', padding: '7px 11px', textAlign: 'center' }}>
                      <div style={{ fontSize: '16px', fontWeight: 800, color: '#064E24', lineHeight: 1.1 }}>{k.v}</div>
                      <div style={{ fontSize: '8.8px', fontWeight: 700, color: '#166534', textTransform: 'uppercase' }}>{k.l}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* 5 New 2026 Books Showcase */}
              <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '14px', padding: '14px 16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                  <span style={{ fontSize: '11px', fontWeight: 800, color: '#0F172A', textTransform: 'uppercase', letterSpacing: '0.6px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <BookOpen size={14} color="#09843B" /> Novedades Editoriales Publicadas 2026 (Cámara Colombiana del Libro)
                  </span>
                  <span style={{ fontSize: '9.5px', fontWeight: 700, color: '#09843B' }}>+ 17 capítulos de investigación arbitrados</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
                  {BOOKS_2026.map((b, idx) => (
                    <div
                      key={idx}
                      style={{
                        background: '#FFFFFF',
                        border: '1px solid #E2E8F0',
                        borderLeft: `5px solid ${b.color}`,
                        borderRadius: '8px',
                        padding: '8px 12px',
                        display: 'grid',
                        gridTemplateColumns: '1fr auto',
                        gap: '12px',
                        alignItems: 'center',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: '11.2px', fontWeight: 800, color: '#0F172A', lineHeight: 1.25 }}>{b.title}</div>
                        <div style={{ fontSize: '9.8px', color: '#475569', marginTop: '2px' }}>
                          <strong>Autores:</strong> {b.authors}
                        </div>
                        <div style={{ fontSize: '9.2px', color: '#64748B', marginTop: '1px' }}>ISBN: {b.isbn}</div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <span style={{ display: 'inline-block', fontSize: '9px', fontWeight: 700, background: '#F1F5F9', color: b.color, padding: '2px 7px', borderRadius: '6px' }}>
                          {b.type}
                        </span>
                        <div style={{ fontSize: '9px', color: '#09843B', fontWeight: 700, marginTop: '3px', display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '4px' }}>
                          <ExternalLink size={10} /> {b.handle}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* FILSAI 2026 Special Chronicle Feature */}
              <div
                style={{
                  background: 'linear-gradient(135deg, #07192F 0%, #0B2545 55%, #006D77 100%)',
                  color: '#FFFFFF',
                  borderRadius: '16px',
                  padding: '20px 24px',
                  display: 'grid',
                  gridTemplateColumns: '1.45fr 0.55fr',
                  gap: '20px',
                  alignItems: 'center',
                }}
              >
                <div>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'rgba(255,255,255,0.14)', padding: '3px 10px', borderRadius: '14px', fontSize: '9.5px', fontWeight: 800, color: '#FDE68A', marginBottom: '8px' }}>
                    <Globe size={12} /> CRÓNICA ESPECIAL · PROYECTO DE INTERÉS NACIONAL (MINCULTURAS)
                  </div>
                  <h3 style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: '20px', fontWeight: 800, margin: '0 0 8px', lineHeight: 1.2 }}>
                    FILSAI 2026: Ediciones Unisimón en San Andrés, Providencia y Santa Catalina
                  </h3>
                  <p style={{ fontSize: '10.8px', lineHeight: 1.52, color: 'rgba(255,255,255,0.9)', margin: '0 0 10px' }}>
                    Del <strong>16 al 20 de septiembre de 2026</strong>, bajo el lema insular <em>«Sii Ina Wii – Mar adentro, mirar dentro»</em> y con{' '}
                    <strong>Barbados</strong> como país invitado de honor, la Universidad Simón Bolívar marcó un hito regional al consolidarse como la{' '}
                    <strong>única universidad del Caribe colombiano con stand institucional propio</strong> en la Feria Internacional del Libro del Archipiélago.
                  </p>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', fontSize: '10px' }}>
                    <div style={{ background: 'rgba(255,255,255,0.09)', padding: '8px 10px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.16)' }}>
                      <div style={{ fontWeight: 800, color: '#7DD3FC' }}>Delegación Oficial Unisimón</div>
                      <div style={{ marginTop: '2px', color: 'rgba(255,255,255,0.88)' }}>
                        • <strong>Jorge Armando Navarro Beltrán</strong> (Jefe de Publicaciones)<br />
                        • <strong>Jair Antonio Padilla García</strong> (Editor Ejecutivo)
                      </div>
                    </div>
                    <div style={{ background: 'rgba(255,255,255,0.09)', padding: '8px 10px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.16)' }}>
                      <div style={{ fontWeight: 800, color: '#86EFAC' }}>Stand de Descarga Abierta por QR</div>
                      <div style={{ marginTop: '2px', color: 'rgba(255,255,255,0.88)' }}>
                        En lugar de vender ejemplares físicos, entregamos acceso directo e inmediato por QR al catálogo digital en Bonga para docentes, jóvenes e investigadores raizales.
                      </div>
                    </div>
                  </div>
                </div>

                {/* Bonga QR Card inside FILSAI */}
                <div style={{ background: '#FFFFFF', color: '#0F172A', borderRadius: '12px', padding: '14px', textAlign: 'center' }}>
                  <img src="/boletin/qr-bonga.svg" alt="QR Repositorio Bonga" style={{ width: '112px', height: '112px', margin: '0 auto' }} />
                  <div style={{ fontSize: '10.5px', fontWeight: 800, color: '#064E24', marginTop: '6px' }}>
                    ESCANEABLE · ACCESO GRATUITO
                  </div>
                  <div style={{ fontSize: '9.2px', color: '#475569', marginTop: '2px', lineHeight: 1.3 }}>
                    Repositorio Institucional <strong>Bonga</strong><br />473 libros completos en PDF libre
                  </div>
                </div>
              </div>
            </div>

            <RunningFooter pageNum={3} theme={theme} />
          </section>

          {/* =====================================================================
              PÁGINA 04 — REVISTAS CIENTÍFICAS INSTITUCIONALES Y RÉCORD SCOPUS 2026
             ===================================================================== */}
          <section id="boletin-page-4" className="boletin-page" style={pageShellStyle}>
            <RunningHeader sectionNum="03" sectionTitle="Revistas Científicas Institucionales y Visibilidad Global Scopus" theme={theme} />

            <div style={{ padding: '16px 40px 12px', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '10px' }}>
              <div>
                <div style={{ fontSize: '10px', fontWeight: 800, color: '#09843B', letterSpacing: '1.1px', textTransform: 'uppercase' }}>
                  IMPACTO BIBLIOMÉTRICO INTERNACIONAL (AF-ID 60106970 & 60112687)
                </div>
                <h2 style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: '23px', fontWeight: 800, margin: '2px 0 2px', color: '#0F172A' }}>
                  Récord histórico en Scopus (269 obras) y 5 revistas Diamante de impacto regional
                </h2>
              </div>

              {/* Vector SVG Chart: Scopus Total vs APC Funded (2020–2026) */}
              <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '14px', padding: '12px 18px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                  <div>
                    <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#0F172A' }}>
                      Curva Histórica de Producción Científica Unisimón en Scopus vs. Artículos Apalancados con Fondo APC (2020–2026)
                    </div>
                    <div style={{ fontSize: '9.5px', color: '#64748B' }}>
                      Fuente oficial: API Elsevier Scopus en vivo (Barranquilla + Cúcuta · Tipologías Article & Review) · Total septenio: <strong>1.453 publicaciones</strong>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '12px', fontSize: '9.5px', fontWeight: 700, flexShrink: 0 }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', color: '#334155' }}>
                      <span style={{ width: '10px', height: '10px', borderRadius: '2px', background: '#0B2545', display: 'inline-block' }} /> Total Scopus USB
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', color: '#09843B' }}>
                      <span style={{ width: '10px', height: '10px', borderRadius: '2px', background: '#10B981', display: 'inline-block' }} /> Financiados APC
                    </span>
                  </div>
                </div>

                <svg viewBox="0 0 700 175" style={{ width: '100%', height: '150px', overflow: 'visible' }}>
                  {[0, 75, 150, 225, 300].map((tick) => {
                    const y = 152 - (tick / 300) * 130;
                    return (
                      <g key={tick}>
                        <line x1="38" y1={y} x2="685" y2={y} stroke="#E2E8F0" strokeDasharray="3 3" />
                        <text x="30" y={y + 3} textAnchor="end" fontSize="9" fill="#64748B" fontWeight="600">
                          {tick}
                        </text>
                      </g>
                    );
                  })}
                  {SCOPUS_SERIES.map((d, idx) => {
                    const groupX = 68 + idx * 88;
                    const hScopus = (d.total / 300) * 130;
                    const hApc = (d.apc / 300) * 130;
                    const pct = ((d.apc / d.total) * 100).toFixed(1);
                    const is2026 = d.year === '2026';
                    return (
                      <g key={d.year}>
                        <rect
                          x={groupX}
                          y={152 - hScopus}
                          width="28"
                          height={hScopus}
                          rx="4"
                          fill={is2026 ? '#064E24' : '#1E293B'}
                        />
                        <text x={groupX + 14} y={152 - hScopus - 5} textAnchor="middle" fontSize="10" fontWeight="800" fill={is2026 ? '#064E24' : '#0F172A'}>
                          {d.total}
                        </text>

                        <rect x={groupX + 32} y={152 - hApc} width="24" height={hApc} rx="4" fill="#10B981" />
                        <text x={groupX + 44} y={152 - hApc - 5} textAnchor="middle" fontSize="9.5" fontWeight="800" fill="#059669">
                          {d.apc}
                        </text>

                        <text x={groupX + 28} y="168" textAnchor="middle" fontSize="10.5" fontWeight={is2026 ? '800' : '700'} fill={is2026 ? '#09843B' : '#334155'}>
                          {d.year}
                        </text>
                        <text x={groupX + 28} y="180" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#64748B">
                          ({pct}% APC)
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              {/* 5 Institutional Journals Table/Cards */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '7px' }}>
                  <span style={{ fontSize: '10.5px', fontWeight: 800, color: '#0F172A', textTransform: 'uppercase', letterSpacing: '0.5px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <Layers size={13} color="#09843B" /> Portafolio Oficial Revistas Científicas Unisimón (Diamante · $0 APC)
                  </span>
                  <span style={{ fontSize: '9.5px', color: '#00838F', fontWeight: 700, flexShrink: 0 }}>Fuente Índice h: Google Scholar Oficial</span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
                  {JOURNALS_DATA.map((j, i) => (
                    <div
                      key={i}
                      style={{
                        background: '#FFFFFF',
                        border: '1px solid #E2E8F0',
                        borderLeft: `5px solid ${j.accent}`,
                        borderRadius: '10px',
                        padding: '9px 14px',
                        display: 'grid',
                        gridTemplateColumns: '1.5fr 0.75fr 0.75fr 72px',
                        alignItems: 'center',
                        gap: '10px',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: '12px', fontWeight: 800, color: '#0F172A' }}>{j.name}</div>
                        <div style={{ fontSize: '9.5px', color: '#64748B', marginTop: '1px' }}>
                          {j.area} · <strong>Eq. Editorial:</strong> {j.editor}
                        </div>
                      </div>
                      <div>
                        <span
                          style={{
                            fontSize: '9.8px',
                            fontWeight: 800,
                            padding: '3px 8px',
                            borderRadius: '12px',
                            background: j.scopus.includes('Scopus') ? '#ECFDF5' : '#F1F5F9',
                            color: j.scopus.includes('Scopus') ? '#065F46' : '#475569',
                            border: `1px solid ${j.scopus.includes('Scopus') ? '#A7F3D0' : '#CBD5E1'}`,
                          }}
                        >
                          {j.scopus}
                        </span>
                      </div>
                      <div>
                        <span style={{ fontSize: '9.8px', fontWeight: 700, padding: '3px 8px', borderRadius: '12px', background: '#EFF6FF', color: '#1E40AF' }}>
                          {j.publindex}
                        </span>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: '9px', color: '#64748B', fontWeight: 700, textTransform: 'uppercase' }}>Índice h</div>
                        <div style={{ fontSize: '17px', fontWeight: 800, color: j.accent, lineHeight: 1 }}>{j.hIndex}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* OJS + XML JATS Tech Strip + QR */}
              <div
                style={{
                  background: '#F0F9FF',
                  border: '1px solid #BAE6FD',
                  borderRadius: '12px',
                  padding: '12px 16px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '16px',
                }}
              >
                <div style={{ fontSize: '10.3px', color: '#0C4A6E', lineHeight: 1.48 }}>
                  <strong>Modernización Tecnológica OJS & Ciencia Abierta 2026:</strong> Nuestras 5 revistas operan sobre{' '}
                  <strong>Open Journal Systems (OJS)</strong> con marcación integral en <strong>XML JATS</strong>, asignación automatizada de{' '}
                  <strong>DOI Crossref</strong>, verificación anti-depredadoras con matriz SCImago en vivo e interoperabilidad directa con OpenAlex, DOAJ y SciELO.
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexShrink: 0, background: '#FFFFFF', padding: '6px 10px', borderRadius: '8px', border: '1px solid #BAE6FD' }}>
                  <img src="/boletin/qr-revistas.svg" alt="QR Portal OJS Revistas" style={{ width: '48px', height: '48px' }} />
                  <div style={{ fontSize: '9px', lineHeight: 1.3, color: '#0F172A' }}>
                    <strong>Portal OJS</strong><br />revistas.unisimon<br />.edu.co
                  </div>
                </div>
              </div>
            </div>

            <RunningFooter pageNum={4} theme={theme} />
          </section>

          {/* =====================================================================
              PÁGINA 05 — FONDO INSTITUCIONAL APC Y TRADUCCIONES CIENTÍFICAS ENAGO
             ===================================================================== */}
          <section id="boletin-page-5" className="boletin-page" style={pageShellStyle}>
            <RunningHeader sectionNum="04" sectionTitle="Fondo de Apoyo APC Multi-Divisa y Traducción Científica (ENAGO)" theme={theme} />

            <div style={{ padding: '22px 40px 18px', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '14px' }}>
              {/* Header */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
                <div>
                  <div style={{ fontSize: '10px', fontWeight: 800, color: '#09843B', letterSpacing: '1.1px', textTransform: 'uppercase' }}>
                    ESTÍMULO DIRECTO A PUBLICACIONES DE ÉLITE MUNDIAL · LÍDER OPERATIVO: FERNANDO PEÑARANDA
                  </div>
                  <h2 style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: '23.5px', fontWeight: 800, margin: '2px 0 0', color: '#0F172A' }}>
                    95,4 % de inversión APC 2026 en cuartiles Q1/Q2 y 100 % en traducciones ENAGO
                  </h2>
                </div>
              </div>

              {/* APC 2026 Financial & Multi-currency Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: '1.15fr 0.85fr', gap: '16px' }}>
                {/* Left: APC 2026 Execution + Historical COP Chart */}
                <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '14px', padding: '14px 16px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                      <span style={{ fontSize: '11px', fontWeight: 800, color: '#064E24', textTransform: 'uppercase' }}>
                        Fondo Institucional APC 2026 (Bolsa: $700,0M COP · Ejecución: 97,8 %)
                      </span>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px', marginBottom: '12px' }}>
                      <div style={{ background: '#ECFDF5', border: '1px solid #A7F3D0', borderRadius: '8px', padding: '8px 10px' }}>
                        <div style={{ fontSize: '9px', fontWeight: 700, color: '#065F46' }}>PAGADO EN FIRME (72)</div>
                        <div style={{ fontSize: '15px', fontWeight: 800, color: '#09843B', marginTop: '2px' }}>$553,09M</div>
                        <div style={{ fontSize: '8.5px', color: '#047857' }}>TRM oficial fecha de giro</div>
                      </div>
                      <div style={{ background: '#FFF7ED', border: '1px solid #FED7AA', borderRadius: '8px', padding: '8px 10px' }}>
                        <div style={{ fontSize: '9px', fontWeight: 700, color: '#9A3412' }}>EN GIRO PRÓX. SEM. (15)</div>
                        <div style={{ fontSize: '15px', fontWeight: 800, color: '#EA580C', marginTop: '2px' }}>$131,23M</div>
                        <div style={{ fontSize: '8.5px', color: '#9A3412' }}>Proy. Holt $3.708,5/USD</div>
                      </div>
                      <div style={{ background: '#0F172A', borderRadius: '8px', padding: '8px 10px', color: '#FFFFFF' }}>
                        <div style={{ fontSize: '9px', fontWeight: 700, color: '#94A3B8' }}>COMPROMETIDO (87)</div>
                        <div style={{ fontSize: '15px', fontWeight: 800, color: '#4ADE80', marginTop: '2px' }}>$684,32M</div>
                        <div style={{ fontSize: '8.5px', color: '#CBD5E1' }}>Saldo disp.: $15,68M COP</div>
                      </div>
                    </div>

                    {/* Historical COP Evolution Mini-SVG */}
                    <div style={{ fontSize: '10px', fontWeight: 800, color: '#334155', marginBottom: '6px' }}>
                      Inversión Histórica Consolidada APC 2020–2026: <strong>$2.983,52M COP</strong> (401 artículos aprobados)
                    </div>
                    <svg viewBox="0 0 400 115" style={{ width: '100%', height: '110px' }}>
                      {APC_COP_SERIES.map((item, idx) => {
                        const x = 14 + idx * 55;
                        const h = (item.copM / 800) * 78;
                        const isCurr = item.year.startsWith('2026');
                        return (
                          <g key={item.year}>
                            <rect x={x} y={90 - h} width="34" height={h} rx="4" fill={isCurr ? '#09843B' : '#0284C7'} opacity={isCurr ? 1 : 0.82} />
                            <text x={x + 17} y={90 - h - 4} textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#0F172A">
                              ${item.copM.toFixed(0)}M
                            </text>
                            <text x={x + 17} y="103" textAnchor="middle" fontSize="9" fontWeight="700" fill="#334155">
                              {item.year}
                            </text>
                            <text x={x + 17} y="113" textAnchor="middle" fontSize="8" fill="#64748B">
                              {item.articles} art.
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                </div>

                {/* Right: Quartile Quality + Multi-Currency Conversion */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div style={{ background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: '14px', padding: '14px 16px' }}>
                    <div style={{ fontSize: '10.5px', fontWeight: 800, color: '#0F172A', textTransform: 'uppercase', marginBottom: '8px' }}>
                      Distribución por Cuartil SCImago en 2026 (87 Papers)
                    </div>
                    {[
                      { q: 'Q1 · Élite Mundial', c: 47, pct: 54.0, color: '#10B981' },
                      { q: 'Q2 · Alto Impacto', c: 36, pct: 41.4, color: '#3B82F6' },
                      { q: 'Q3 · Impacto Medio', c: 4, pct: 4.6, color: '#F59E0B' },
                      { q: 'Q4 · Inicial', c: 0, pct: 0, color: '#94A3B8' },
                    ].map((row) => (
                      <div key={row.q} style={{ marginBottom: '7px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', fontWeight: 700, marginBottom: '2px' }}>
                          <span>{row.q}</span>
                          <span style={{ color: row.color }}>{row.c} art. ({row.pct}%)</span>
                        </div>
                        <div style={{ height: '7px', background: '#F1F5F9', borderRadius: '4px', overflow: 'hidden' }}>
                          <div style={{ width: `${row.pct}%`, height: '100%', background: row.color, borderRadius: '4px' }} />
                        </div>
                      </div>
                    ))}
                  </div>

                  <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '14px', padding: '12px 16px', flex: 1 }}>
                    <div style={{ fontSize: '10px', fontWeight: 800, color: '#0F172A', textTransform: 'uppercase', marginBottom: '7px' }}>
                      Liquidación Multi-Divisa 2026 (TRM Superfinanciera + BCE)
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', fontSize: '9.6px' }}>
                      {[
                        { code: 'CHF', bg: '#DCFCE7', col: '#166534', text: '43 fact. · 95.405 CHF (MDPI / Frontiers)', cop: '$418,92M' },
                        { code: 'USD', bg: '#DBEAFE', col: '#1E40AF', text: '37 fact. · 66.417 USD (Springer / Elsevier)', cop: '$233,46M' },
                        { code: 'GBP/EUR', bg: '#FEF3C7', col: '#92400E', text: '1 GBP (3.000) + 5 EUR (2.910)', cop: '$27,29M' },
                        { code: 'COP', bg: '#F1F5F9', col: '#334155', text: '1 cofinanciación nacional (50 %)', cop: '$4,65M' },
                      ].map((c) => (
                        <div key={c.code} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                            <span style={{ background: c.bg, color: c.col, fontWeight: 800, fontSize: '8.5px', padding: '1px 5px', borderRadius: '4px' }}>
                              {c.code}
                            </span>
                            <span>{c.text}</span>
                          </span>
                          <strong style={{ color: '#064E24', flexShrink: 0 }}>{c.cop}</strong>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Bottom Feature: ENAGO Scientific Translation & Editing */}
              <div
                style={{
                  background: 'linear-gradient(135deg, #1E1B4B 0%, #312E81 55%, #0E7490 100%)',
                  color: '#FFFFFF',
                  borderRadius: '15px',
                  padding: '16px 22px',
                  display: 'grid',
                  gridTemplateColumns: '1.2fr 0.8fr',
                  gap: '20px',
                  alignItems: 'center',
                }}
              >
                <div>
                  <div style={{ fontSize: '9.5px', fontWeight: 800, color: '#67E8F9', letterSpacing: '1px', textTransform: 'uppercase' }}>
                    CONVENIO INTERNACIONAL ENAGO (UNISIL) · PREPARACIÓN LINGÜÍSTICA DE ALTO IMPACTO
                  </div>
                  <h3 style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: '19px', fontWeight: 700, margin: '4px 0 6px' }}>
                    158.031 palabras científicas traducidas y editadas hacia revistas Q1 y Q2
                  </h3>
                  <p style={{ fontSize: '10.5px', lineHeight: 1.48, color: 'rgba(255,255,255,0.88)', margin: 0 }}>
                    Durante 2026 se gestionaron <strong>22 manuscritos de investigación</strong> mediante bolsa prepagada auditada por palabra (código <code>UNISIL-*</code>),
                    con una inversión ejecutada de <strong>USD 15.990,17</strong>. El <strong>100 % de los manuscritos apoyados</strong> tuvo como destino revistas ubicadas
                    en los dos cuartiles superiores de impacto mundial (<strong>14 en Q1</strong> y <strong>8 en Q2</strong>).
                  </p>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px', textAlign: 'center' }}>
                  {[
                    { n: '11', l: 'Traducción + Edición', s: 'Integral ES → EN' },
                    { n: '8', l: 'Edición Sustantiva', s: 'Revisión nativa Q1' },
                    { n: '3', l: 'Copyediting', s: 'Estilo científico' },
                  ].map((s, idx) => (
                    <div key={idx} style={{ background: 'rgba(255,255,255,0.11)', border: '1px solid rgba(255,255,255,0.2)', borderRadius: '10px', padding: '10px 8px' }}>
                      <div style={{ fontSize: '22px', fontWeight: 800, color: '#FDE68A', lineHeight: 1 }}>{s.n}</div>
                      <div style={{ fontSize: '9.5px', fontWeight: 800, marginTop: '4px' }}>{s.l}</div>
                      <div style={{ fontSize: '8.5px', color: '#BAE6FD', marginTop: '2px' }}>{s.s}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Top APC Researchers Note */}
              <div style={{ background: '#F0FDF4', border: '1px solid #BBF7D0', borderRadius: '10px', padding: '9px 14px', fontSize: '9.8px', color: '#14532D', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>
                  <strong>Cobertura Académica APC 2026:</strong> Ciencias de la Salud, Ciencias Básicas y Biomédicas, Ingenierías, Ciencias Jurídicas y Sociales, y Administración y Negocios.
                </span>
                <strong style={{ color: '#09843B' }}>Ticket medio 2026: $7,87M COP</strong>
              </div>
            </div>

            <RunningFooter pageNum={5} theme={theme} />
          </section>

          {/* =====================================================================
              PÁGINA 06 — INTEGRIDAD CIENTÍFICA (COMPILATIO) Y CERTIFICADOS MINCIENCIAS
             ===================================================================== */}
          <section id="boletin-page-6" className="boletin-page" style={pageShellStyle}>
            <RunningHeader sectionNum="05" sectionTitle="Integridad Científica (Compilatio Magister+) y Avales Minciencias 2024" theme={theme} />

            <div style={{ padding: '22px 40px 18px', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '14px' }}>
              <div>
                <div style={{ fontSize: '10px', fontWeight: 800, color: '#09843B', letterSpacing: '1.1px', textTransform: 'uppercase' }}>
                  ÉTICA EDITORIAL, ORIGINALIDAD TEXTUAL Y USO RESPONSABLE DE INTELIGENCIA ARTIFICIAL
                </div>
                <h2 style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: '23.5px', fontWeight: 800, margin: '2px 0 0', color: '#0F172A' }}>
                  126 obras auditadas en Compilatio Magister+ con media de similitud del 5,92 %
                </h2>
              </div>

              {/* Compilatio Top KPIs + Reviewer Breakdown */}
              <div style={{ display: 'grid', gridTemplateColumns: '1.05fr 0.95fr', gap: '16px' }}>
                <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '14px', padding: '14px 16px' }}>
                  <div style={{ fontSize: '10.5px', fontWeight: 800, color: '#064E24', textTransform: 'uppercase', marginBottom: '10px' }}>
                    Balance Anual de Similitud y Detección IA (12 Colecciones Institucionales)
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '10px' }}>
                    <div style={{ background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: '8px', padding: '8px 10px' }}>
                      <div style={{ fontSize: '9px', color: '#64748B', fontWeight: 700 }}>CUMPLIMIENTO META ≤ 20 %</div>
                      <div style={{ fontSize: '20px', fontWeight: 800, color: '#09843B' }}>97,6 %</div>
                      <div style={{ fontSize: '9px', color: '#475569' }}>122 de 125 obras aprobadas</div>
                    </div>
                    <div style={{ background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: '8px', padding: '8px 10px' }}>
                      <div style={{ fontSize: '9px', color: '#64748B', fontWeight: 700 }}>SIMILITUD MEDIA GLOBAL</div>
                      <div style={{ fontSize: '20px', fontWeight: 800, color: '#0284C7' }}>5,92 %</div>
                      <div style={{ fontSize: '9px', color: '#475569' }}>100 docs con monitoreo IA</div>
                    </div>
                  </div>
                  <div style={{ fontSize: '9.8px', color: '#334155', lineHeight: 1.45 }}>
                    <strong>Cobertura por tipología documental:</strong> <strong>90</strong> artículos científicos, <strong>29</strong> tesis doctorales y de maestría
                    (Doctorados en Educación, Psicología y Maestría en Talento Humano), <strong>6</strong> trabajos de investigación y <strong>1</strong> capítulo de libro.
                  </div>

                  {/* Reviewer bars */}
                  <div style={{ marginTop: '10px', borderTop: '1px solid #E2E8F0', paddingTop: '8px' }}>
                    <div style={{ fontSize: '9.5px', fontWeight: 800, color: '#475569', textTransform: 'uppercase', marginBottom: '5px' }}>
                      Revisiones Ejecutadas por Profesional del Equipo Editorial
                    </div>
                    {[
                      { name: 'Juan Fernando Piñerez Pérez (Posgrados y Multifacultad)', n: 54 },
                      { name: 'Alejandro Corrales Barrera (Facultad de Ingenierías)', n: 35 },
                      { name: 'Yessica del Carmen Muñoz Reyes (Administración y Negocios)', n: 23 },
                      { name: 'Heidy Milena Borja Vargas (Ciencias Jurídicas y Sociales)', n: 8 },
                      { name: 'Jair Antonio Padilla García (Ciencias Básicas y Biomédicas)', n: 6 },
                    ].map((r) => (
                      <div key={r.name} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '9.5px', marginBottom: '3px' }}>
                        <span style={{ color: '#1E293B', fontWeight: 600 }}>{r.name}</span>
                        <strong style={{ color: '#09843B' }}>{r.n} docs</strong>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Pedagogical Before / After Cases */}
                <div style={{ background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: '14px', padding: '14px 16px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                  <div>
                    <div style={{ fontSize: '10.5px', fontWeight: 800, color: '#0F172A', textTransform: 'uppercase', marginBottom: '4px' }}>
                      Impacto Formativo: Casos Reales de Mejora Antes vs. Después
                    </div>
                    <p style={{ fontSize: '9.6px', color: '#64748B', margin: '0 0 10px', lineHeight: 1.38 }}>
                      Más que un filtro punitivo, el protocolo de hasta 3 revisiones acompaña al autor para perfeccionar citación, paráfrasis y escritura propia:
                    </p>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {[
                        {
                          title: 'Artículo Biomédico (Chagas Disease in Pregnancy)',
                          metric: 'Similitud textual',
                          before: 41.1,
                          after: 8.2,
                        },
                        {
                          title: 'Tesis Doctoral Educación (Narrativas en Matemáticas)',
                          metric: 'Índice sospechoso',
                          before: 58.7,
                          after: 6.4,
                        },
                        {
                          title: 'Tesis Doctoral Educación (Ecosistema Ambiental)',
                          metric: 'Índice sospechoso',
                          before: 52.9,
                          after: 6.5,
                        },
                        {
                          title: 'Tesis Doctoral Psicología (Balance Trabajo–Familia)',
                          metric: 'Índice sospechoso',
                          before: 32.1,
                          after: 10.8,
                        },
                      ].map((c, idx) => (
                        <div key={idx} style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '8px', padding: '7px 10px' }}>
                          <div style={{ fontSize: '9.8px', fontWeight: 700, color: '#0F172A' }}>{c.title}</div>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '3px', fontSize: '9.2px' }}>
                            <span style={{ color: '#64748B' }}>{c.metric}</span>
                            <div>
                              <span style={{ color: '#DC2626', fontWeight: 800, textDecoration: 'line-through' }}>{c.before}%</span>
                              <span style={{ margin: '0 5px', color: '#94A3B8' }}>➔</span>
                              <span style={{ background: '#DCFCE7', color: '#166534', fontWeight: 800, padding: '1px 6px', borderRadius: '6px' }}>{c.after}% ✓</span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Collection / Faculty Breakdown Strip on Page 6 */}
              <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '12px', padding: '11px 16px' }}>
                <div style={{ fontSize: '9.5px', fontWeight: 800, color: '#0F172A', textTransform: 'uppercase', letterSpacing: '0.6px', marginBottom: '7px' }}>
                  Desglose por Colección Académica Auditada en Compilatio Magister+ (126 Documentos Únicos SHA-1)
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: '8px', textAlign: 'center' }}>
                  {[
                    { f: 'Ingenierías (3 col.)', n: '35 docs', s: 'Media 5,5 %' },
                    { f: 'Salud y Multifac.', n: '33 docs', s: 'Media 6,2 %' },
                    { f: 'Admón. y Negocios', n: '24 docs', s: 'Media 7,0 %' },
                    { f: 'Doct. Educación', n: '11 tesis', s: 'Media 3,8 %' },
                    { f: 'Doct. Psicología', n: '9 tesis', s: 'Media 3,4 %' },
                    { f: 'Jurídicas / Bioméd.', n: '14 docs', s: 'Media 7,9 %' },
                  ].map((col, idx) => (
                    <div key={idx} style={{ background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: '8px', padding: '6px 4px' }}>
                      <div style={{ fontSize: '8.5px', fontWeight: 700, color: '#64748B' }}>{col.f}</div>
                      <div style={{ fontSize: '12px', fontWeight: 800, color: '#09843B', marginTop: '1px' }}>{col.n}</div>
                      <div style={{ fontSize: '8.2px', color: '#0284C7', fontWeight: 700 }}>{col.s}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Certificates & Minciencias 2024 Endorsements */}
              <div
                style={{
                  background: 'linear-gradient(135deg, #F8FAFC 0%, #F0FDF4 100%)',
                  border: '1px solid #BBF7D0',
                  borderRadius: '14px',
                  padding: '16px 20px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                  <div>
                    <div style={{ fontSize: '10px', fontWeight: 800, color: '#09843B', textTransform: 'uppercase', letterSpacing: '0.8px' }}>
                      VENTANILLA DIGITAL Y VERIFICACIÓN PÚBLICA QR · CONVOCATORIA MINCIENCIAS 2024
                    </div>
                    <h3 style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: '18.5px', fontWeight: 800, margin: '2px 0 0', color: '#0F172A' }}>
                      48 Certificados y Avales Institucionales expedidos con trazabilidad criptográfica
                    </h3>
                  </div>
                  <div style={{ background: '#064E24', color: '#FFFFFF', padding: '8px 14px', borderRadius: '10px', textAlign: 'center' }}>
                    <div style={{ fontSize: '18px', fontWeight: 800, lineHeight: 1 }}>32</div>
                    <div style={{ fontSize: '8.5px', fontWeight: 700, color: '#86EFAC' }}>INVESTIGADORES</div>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '10px' }}>
                  {[
                    { t: '16 Avales Tipología', d: 'Libros (LIB) y Capítulos (CAP_LIB) con firma de Vicerrectoría' },
                    { t: '14 Cert. Editoriales', d: 'Validación de proceso editorial, arbitraje doble ciego y Bonga' },
                    { t: '11 Cert. Créditos', d: 'Financiación institucional de proyectos de investigación' },
                    { t: '7 Otros Productos', d: 'Libros de Formación (4), Pares Evaluadores (2) y Guías (1)' },
                  ].map((b, i) => (
                    <div key={i} style={{ background: '#FFFFFF', border: '1px solid #DCFCE7', borderRadius: '8px', padding: '9px 10px' }}>
                      <div style={{ fontSize: '10.5px', fontWeight: 800, color: '#064E24' }}>{b.t}</div>
                      <div style={{ fontSize: '9.2px', color: '#475569', marginTop: '3px', lineHeight: 1.35 }}>{b.d}</div>
                    </div>
                  ))}
                </div>
                <div style={{ fontSize: '9.5px', color: '#334155', marginTop: '8px' }}>
                  <strong>Articulación institucional:</strong> Flujo digital entre Jefatura de Publicaciones, bandeja de revisión de Vicerrectoría (<em>Lizyany Coronado Martínez</em>) y firma del Vicerrector (<em>Dr. Luis Eduardo Ortiz Ospino</em>), con código único verificable en línea <code>USB-2026-XXXXXX</code>.
                </div>
              </div>
            </div>

            <RunningFooter pageNum={6} theme={theme} />
          </section>

          {/* =====================================================================
              PÁGINA 07 — ESCUELA DE EDITORES, 3.ª JORNADA CIENTÍFICA Y MENTORÍAS
             ===================================================================== */}
          <section id="boletin-page-7" className="boletin-page" style={pageShellStyle}>
            <RunningHeader sectionNum="06" sectionTitle="Formación Editorial, Jornadas de Capacitación y Mentorías Científicas" theme={theme} />

            <div style={{ padding: '22px 40px 18px', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '14px' }}>
              <div>
                <div style={{ fontSize: '10px', fontWeight: 800, color: '#09843B', letterSpacing: '1.1px', textTransform: 'uppercase' }}>
                  APROPIACIÓN SOCIAL Y RELEVO GENERACIONAL CIENTÍFICO
                </div>
                <h2 style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: '23.5px', fontWeight: 800, margin: '2px 0 0', color: '#0F172A' }}>
                  Semilleros editores, 204 asistentes en Jornadas y 137 mentorías a investigadores
                </h2>
              </div>

              {/* Feature 1: Escuela de Editoras y Editores */}
              <div
                style={{
                  background: '#F8FAFC',
                  border: '1px solid #E2E8F0',
                  borderRadius: '14px',
                  padding: '14px 16px',
                  display: 'grid',
                  gridTemplateColumns: '118px 1fr',
                  gap: '16px',
                  alignItems: 'center',
                }}
              >
                <img
                  src="/editors-school/brochure_cover.png"
                  alt="Brochure Escuela de Editoras y Editores"
                  style={{ width: '118px', height: '154px', objectFit: 'cover', borderRadius: '8px', border: '1px solid #CBD5E1', boxShadow: '0 4px 10px rgba(0,0,0,0.08)' }}
                />
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '9.5px', fontWeight: 800, color: '#00838F', textTransform: 'uppercase', letterSpacing: '0.8px' }}>
                      ESCUELA DE EDITORAS Y EDITORES · «DONDE EL SABER TAMBIÉN SE EDITA»
                    </span>
                    <span style={{ fontSize: '9.5px', fontWeight: 800, background: '#ECFDF5', color: '#065F46', padding: '2px 8px', borderRadius: '10px' }}>
                      58 h por cohorte · 30 pts Semillero Élite
                    </span>
                  </div>
                  <h3 style={{ fontSize: '14.5px', fontWeight: 800, color: '#0F172A', margin: '4px 0 6px' }}>
                    Articulación oficial con Semilleros SI2 mediante la Pasantía Editorial Científica (PEC)
                  </h3>
                  <p style={{ fontSize: '10px', color: '#334155', lineHeight: 1.45, margin: '0 0 8px' }}>
                    Programa pionero impartido por <strong>9 profesionales del Departamento de Publicaciones</strong> + Sistema de Bibliotecas USB (28 h teóricas en 14 sesiones sobre escritura IMRyD, ética, IA, bibliometría, XML JATS, OJS y Minciencias + 30 h prácticas en revistas institucionales). Otorga hasta <strong>50 % de beca institucional</strong> al certificarse como Semillero Élite.
                  </p>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' }}>
                    {[
                      { c: '1.ª Cohorte (2024-1)', v: '7 inscr. · 5 cert.', s: 'Piloto Minciencias' },
                      { c: '2.ª Cohorte (2024-2)', v: '26 inscr. · 16 cert.', s: 'Expansión CIISO/Fac.' },
                      { c: '3.ª Cohorte (2026-2)', v: '15 SI2 + 3 doc.', s: '14/14 sesiones · PPA 4,40' },
                      { c: 'Total Histórico', v: '48 + 3 part.', s: '21 cert. + 15 en PEC' },
                    ].map((ch, idx) => (
                      <div key={idx} style={{ background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: '8px', padding: '6px 8px' }}>
                        <div style={{ fontSize: '8.8px', fontWeight: 700, color: '#64748B' }}>{ch.c}</div>
                        <div style={{ fontSize: '11px', fontWeight: 800, color: '#09843B', marginTop: '1px' }}>{ch.v}</div>
                        <div style={{ fontSize: '8.5px', color: '#475569' }}>{ch.s}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Feature 2 & 3 Split: 3.ª Jornada Científica + Programa de Mentorías */}
              <div style={{ display: 'grid', gridTemplateColumns: '1.06fr 0.94fr', gap: '16px' }}>
                {/* 3.ª Jornada */}
                <div style={{ background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: '14px', padding: '14px 16px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '10px' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '94px 1fr', gap: '12px', alignItems: 'center' }}>
                    <img
                      src="/jornadas/edicion-3/invitacion-oficial.png"
                      alt="3.ª Jornada de Fortalecimiento de la Investigación"
                      style={{ width: '94px', height: '128px', objectFit: 'cover', borderRadius: '8px', border: '1px solid #E2E8F0' }}
                    />
                    <div>
                      <div style={{ fontSize: '9.2px', fontWeight: 800, color: '#5B21B6', textTransform: 'uppercase' }}>
                        18 Y 19 DE JUNIO DE 2026 · 9 HORAS ACADÉMICAS
                      </div>
                      <div style={{ fontSize: '13px', fontWeight: 800, color: '#0F172A', margin: '2px 0 5px', lineHeight: 1.25 }}>
                        3.ª Jornada de Fortalecimiento de la Investigación y Divulgación Científica
                      </div>
                      <p style={{ fontSize: '9.6px', color: '#475569', lineHeight: 1.4, margin: '0 0 8px' }}>
                        Espacio intersedes sobre integridad científica, desarrollo tecnológico, IA responsable y apropiación social del conocimiento.
                      </p>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px', textAlign: 'center' }}>
                        <div style={{ background: '#F5F3FF', borderRadius: '6px', padding: '5px' }}>
                          <div style={{ fontSize: '14px', fontWeight: 800, color: '#5B21B6' }}>204</div>
                          <div style={{ fontSize: '8px', fontWeight: 700, color: '#4C1D95' }}>PARTICIPANTES</div>
                        </div>
                        <div style={{ background: '#ECFDF5', borderRadius: '6px', padding: '5px' }}>
                          <div style={{ fontSize: '14px', fontWeight: 800, color: '#09843B' }}>169</div>
                          <div style={{ fontSize: '8px', fontWeight: 700, color: '#065F46' }}>CERTIFICADOS</div>
                        </div>
                        <div style={{ background: '#FFFBEB', borderRadius: '6px', padding: '5px' }}>
                          <div style={{ fontSize: '14px', fontWeight: 800, color: '#B45309' }}>91,8%</div>
                          <div style={{ fontSize: '8px', fontWeight: 700, color: '#92400E' }}>SATISFACCIÓN</div>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '8px', padding: '8px 10px', fontSize: '9.2px', color: '#334155', lineHeight: 1.42 }}>
                    <strong>Alcance regional y evaluación:</strong> Participación activa de <strong>161 asistentes en Barranquilla</strong> y <strong>43 en Cúcuta</strong>, calificación promedio de ponentes de <strong>19,41 / 20,0</strong> y certificación con requisito estricto de asistencia ≥ 80 %.
                  </div>
                </div>

                {/* Mentorías */}
                <div style={{ background: '#F0FDFA', border: '1px solid #99F6E4', borderRadius: '14px', padding: '14px 16px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '8px' }}>
                  <div>
                    <div style={{ fontSize: '9.5px', fontWeight: 800, color: '#0F766E', textTransform: 'uppercase', letterSpacing: '0.6px' }}>
                      ACOMPAÑAMIENTO PERSONALIZADO A AUTORES Y GRUPOS
                    </div>
                    <div style={{ fontSize: '13.5px', fontWeight: 800, color: '#0F172A', margin: '3px 0 8px' }}>
                      137 Acciones de Mentoría Editorial y Científica en 2026
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px', marginBottom: '10px', textAlign: 'center' }}>
                      <div style={{ background: '#FFFFFF', borderRadius: '8px', padding: '6px', border: '1px solid #CCFBF1' }}>
                        <div style={{ fontSize: '15px', fontWeight: 800, color: '#0F766E' }}>119</div>
                        <div style={{ fontSize: '8px', fontWeight: 700, color: '#115E59' }}>COMPLETADAS</div>
                      </div>
                      <div style={{ background: '#FFFFFF', borderRadius: '8px', padding: '6px', border: '1px solid #CCFBF1' }}>
                        <div style={{ fontSize: '15px', fontWeight: 800, color: '#0284C7' }}>87</div>
                        <div style={{ fontSize: '8px', fontWeight: 700, color: '#0369A1' }}>INVESTIGADORES</div>
                      </div>
                      <div style={{ background: '#FFFFFF', borderRadius: '8px', padding: '6px', border: '1px solid #CCFBF1' }}>
                        <div style={{ fontSize: '15px', fontWeight: 800, color: '#09843B' }}>24</div>
                        <div style={{ fontSize: '8px', fontWeight: 700, color: '#166534' }}>GRUPOS INV.</div>
                      </div>
                    </div>
                    <div style={{ fontSize: '9.3px', color: '#134E4A', lineHeight: 1.45 }}>
                      <strong>Mentores líderes:</strong> Alejandro Corrales (38), Sharon Benítez (21), Jair Padilla (19), Yessica Muñoz (18), Danilo Valenzuela (15), Wendy Almendrales (14), Heidy Borja (9) y Fanny Ortega (3).
                    </div>
                  </div>
                  <div style={{ background: '#FFFFFF', border: '1px solid #CCFBF1', borderRadius: '8px', padding: '8px 10px', fontSize: '9px', color: '#0F766E', lineHeight: 1.38 }}>
                    <strong>Focos de asesoría:</strong> Selección de revistas SCImago Q1–Q4, prevención de editoriales depredadoras, normalización CvLAC/GrupLAC, ORCID y postulación a apoyos Enago/APC.
                  </div>
                </div>
              </div>

              {/* Bottom Strip on Page 7: 9 Academic Programs in 3rd Cohort */}
              <div style={{ background: '#0F172A', color: '#FFFFFF', borderRadius: '11px', padding: '10px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', fontSize: '9.4px' }}>
                <div>
                  <strong style={{ color: '#4ADE80' }}>9 Programas en 3.ª Cohorte Escuela de Editores (2026-2):</strong> Psicología (3), Enfermería (3), Derecho (2), Comercio y Negocios Int. (2), Microbiología, Inst. Quirúrgica, Ing. Mecatrónica, Ing. de Sistemas e Ing. Industrial + 3 profesores invitados.
                </div>
                <span style={{ background: '#09843B', padding: '3px 9px', borderRadius: '8px', fontWeight: 800, whiteSpace: 'nowrap', flexShrink: 0 }}>
                  Pasantía PEC: Feb.–May. 2027
                </span>
              </div>
            </div>

            <RunningFooter pageNum={7} theme={theme} />
          </section>

          {/* =====================================================================
              PÁGINA 08 — FINANZAS DATAWAVE, TALENTO HUMANO Y CONTRAPORTADA
             ===================================================================== */}
          <section id="boletin-page-8" className="boletin-page" style={pageShellStyle}>
            <RunningHeader sectionNum="07" sectionTitle="Ejecución Presupuestal (DataWave), Talento Humano y Hoja de Ruta 2027" theme={theme} />

            <div style={{ padding: '20px 40px 16px', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '12px' }}>
              {/* Financial Execution Block (DataWave CC 340201008) */}
              <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '14px', padding: '14px 18px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <div>
                    <div style={{ fontSize: '9.5px', fontWeight: 800, color: '#09843B', textTransform: 'uppercase', letterSpacing: '0.8px' }}>
                      GESTIÓN FINANCIERA TRANSPARENTE · BODEGA OFICIAL DATAWAVE (CC 340201008)
                    </div>
                    <h3 style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: '18px', fontWeight: 800, margin: '1px 0 0', color: '#0F172A' }}>
                      Presupuesto 2026: $1.995,76M aprobados y 64,4 % ejecutado (Enero – Noviembre)
                    </h3>
                  </div>
                  <span style={{ fontSize: '9.5px', fontWeight: 800, background: '#ECFDF5', color: '#065F46', padding: '3px 9px', borderRadius: '10px', border: '1px solid #A7F3D0' }}>
                    45 Proveedores Auditados · 25 OC en 2026
                  </span>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '10px' }}>
                  {[
                    { title: 'Presupuesto Total CC', val: '$1.995,76M', sub: 'Ejecutado: $1.285,99M (64,4 %)', c: '#0F172A' },
                    { title: 'Rubro Publicaciones', val: '$576,89M', sub: 'De $1.115,62M aprob. (51,7 %)', c: '#09843B' },
                    { title: 'Funcionamiento Total', val: '$619,32M', sub: 'Edición, afiliaciones y movilidad', c: '#0284C7' },
                    { title: 'Talento Humano', val: '$666,67M', sub: 'De $804,94M aprob. (82,8 %)', c: '#7C3AED' },
                  ].map((f, i) => (
                    <div key={i} style={{ background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: '8px', padding: '8px 10px' }}>
                      <div style={{ fontSize: '9px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>{f.title}</div>
                      <div style={{ fontSize: '15.5px', fontWeight: 800, color: f.c, marginTop: '2px' }}>{f.val}</div>
                      <div style={{ fontSize: '8.8px', color: '#475569', marginTop: '1px' }}>{f.sub}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Team Gallery: People Behind Ediciones Unisimón */}
              <div style={{ background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: '14px', padding: '14px 18px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                  <span style={{ fontSize: '10.5px', fontWeight: 800, color: '#0F172A', textTransform: 'uppercase', letterSpacing: '0.6px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <Users size={13} color="#09843B" /> Equipo Humano del Departamento de Publicaciones y Gestión Editorial
                  </span>
                  <span style={{ fontSize: '9.2px', color: '#64748B', fontWeight: 600 }}>Barranquilla & Cúcuta</span>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '9px', marginBottom: '10px' }}>
                  {TEAM_PORTRAITS.map((m) => (
                    <div
                      key={m.name}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '9px',
                        background: '#F8FAFC',
                        border: '1px solid #E2E8F0',
                        borderRadius: '9px',
                        padding: '6px 9px',
                      }}
                    >
                      <img
                        src={m.photo}
                        alt={m.name}
                        style={{ width: '36px', height: '36px', borderRadius: '50%', objectFit: 'cover', border: '1.5px solid #09843B', flexShrink: 0 }}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: '10px', fontWeight: 800, color: '#0F172A', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {m.name}
                        </div>
                        <div style={{ fontSize: '8.8px', color: '#475569', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {m.role}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div style={{ fontSize: '9.3px', color: '#334155', lineHeight: 1.45, borderTop: '1px solid #F1F5F9', paddingTop: '8px' }}>
                  <strong>Articulación Transversal y Sede Cúcuta:</strong> Fernando Alberto Peñaranda (<em>Coordinador de Proyectos APC & ENAGO</em>) · Wendy Johana Almendrales Escobar & Fanny Pierina Ortega Leal (<em>Coordinación Editorial e Investigación Sede Cúcuta</em>) · Lizyany Coronado Martínez (<em>Gestión de Firmas Vicerrectoría</em>) · <strong>Editores en Jefe de Revistas:</strong> Wilmar Pineda, Yurley Hernández Peña, Ronald Prieto Pulido, Sandra Díaz Rincón y Paola Sánchez Sánchez.
                </div>
              </div>

              {/* Back Cover Colophon & 2027-I Horizon */}
              <div
                style={{
                  background: theme.coverBg,
                  color: theme.coverText,
                  borderRadius: '16px',
                  overflow: 'hidden',
                  border: themeKey === 'marfil' ? '1px solid #D6D0C0' : 'none',
                }}
              >
                <RainbowStrip height={4} />
                <div style={{ padding: '16px 22px', display: 'grid', gridTemplateColumns: '1.35fr 0.65fr', gap: '18px', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontSize: '9.5px', fontWeight: 800, letterSpacing: '1px', color: themeKey === 'marfil' ? '#09843B' : '#86EFAC', textTransform: 'uppercase' }}>
                      PRÓXIMA EDICIÓN SEMESTRAL: AÑO 2 · N.º 2 · JUNIO 2027
                    </div>
                    <h3 style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: '18px', fontWeight: 800, margin: '4px 0 6px' }}>
                      Desafíos 2027: Pasantía PEC en revistas, registro ISSN del Boletín y ciencia abierta 100 % conectada
                    </h3>
                    <p style={{ fontSize: '9.8px', lineHeight: 1.45, color: theme.coverSubtext, margin: '0 0 8px' }}>
                      En el primer semestre de 2027 culminará la fase práctica de 30 horas de la 3.ª Cohorte de la Escuela de Editoras y Editores,
                      avanzaremos en el escalamiento cuartílico SCImago/Publindex de nuestras revistas institucionales y consolidaremos PubManager
                      como plataforma integral de inteligencia editorial universitaria.
                    </p>
                    <div style={{ fontSize: '9px', opacity: 0.85 }}>
                      <strong>Departamento de Publicaciones · Universidad Simón Bolívar</strong> · Cra. 54 N.º 59-102, Barranquilla · Av. 3 N.º 13-34 La Playa, Cúcuta · Colombia
                    </div>
                  </div>

                  <div
                    style={{
                      background: '#FFFFFF',
                      color: '#0F172A',
                      borderRadius: '12px',
                      padding: '10px 12px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                    }}
                  >
                    <img src="/boletin/qr-bonga.svg" alt="QR Bonga" style={{ width: '68px', height: '68px', flexShrink: 0 }} />
                    <div style={{ fontSize: '9px', lineHeight: 1.35 }}>
                      <div style={{ fontWeight: 800, color: '#064E24', fontSize: '10px' }}>Ediciones Unisimón</div>
                      <div style={{ color: '#475569', marginTop: '2px' }}>
                        Escanea para consultar y descargar gratis nuestras obras en <strong>Bonga</strong>.
                      </div>
                      <div style={{ fontWeight: 700, color: '#09843B', marginTop: '3px' }}>Acceso Abierto Gratuito</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <RunningFooter pageNum={8} theme={theme} />
          </section>
        </div>
      </div>
    </div>
  );
}
