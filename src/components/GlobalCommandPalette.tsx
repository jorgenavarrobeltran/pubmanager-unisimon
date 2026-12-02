'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { Search, X, ArrowRight, Command } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';

export default function GlobalCommandPalette() {
  const router = useRouter();
  const { profile, hasAccess } = useAuth();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const isNatalyDirector = (profile?.email || '').toLowerCase().trim() === 'nataly.galan@unisimon.edu.co';
  const canModule = (mod: string) => (mod === 'aprobaciones' && isNatalyDirector ? true : hasAccess(mod));

  const enabledHints: string[] = [];
  if (canModule('docentes')) enabledHints.push('cédula o docente');
  if (canModule('articulos')) enabledHints.push('radicado o título de artículo');
  if (canModule('traducciones')) enabledHints.push('código INQ / UNISIL');
  if (canModule('apc')) enabledHints.push('pago APC');
  if (canModule('similitud')) enabledHints.push('similitud Compilatio');
  if (canModule('books')) enabledHints.push('libro o ISBN');
  if (canModule('journals')) enabledHints.push('revista o ISSN');
  if (canModule('scopus')) enabledHints.push('publicación Scopus');
  if (canModule('certificates')) enabledHints.push('certificado');
  if (canModule('finances')) enabledHints.push('OC DataWave');

  const dynamicPlaceholder =
    enabledHints.length > 0
      ? `Buscar por ${enabledHints.slice(0, 4).join(', ')}...`
      : 'Buscar en tus módulos habilitados...';

  const enabledModuleBadges: Array<{ mod: string; label: string; href: string }> = [
    { mod: 'mi-panel', label: '📊 Mi Panel 360°', href: '/mi-panel' },
    { mod: 'aprobaciones', label: '✅ Aprobaciones / VoBo', href: '/aprobaciones' },
    { mod: 'articulos', label: '📑 Expedientes Artículos', href: '/articulos' },
    { mod: 'apc', label: '🧾 Pagos APC', href: '/apc' },
    { mod: 'traducciones', label: '🌐 Traducciones ENAGO', href: '/traducciones' },
    { mod: 'similitud', label: '🔍 Similitud Compilatio', href: '/similitud' },
    { mod: 'books', label: '📚 Libros', href: '/books' },
    { mod: 'journals', label: '📖 Revistas', href: '/journals' },
    { mod: 'scopus', label: '🌍 Producción Scopus', href: '/scopus' },
    { mod: 'docentes', label: '👥 Docentes 360°', href: '/docentes' },
    { mod: 'reports', label: '📈 Informes', href: '/reports' },
    { mod: 'planner', label: '📋 Planificador', href: '/planner' },
  ].filter((m) => canModule(m.mod));

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    const onCustomOpen = () => setOpen(true);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('open-command-palette', onCustomOpen);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('open-command-palette', onCustomOpen);
    };
  }, []);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 40);
    } else {
      setQuery('');
      setResults([]);
    }
  }, [open]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/command-center?q=${encodeURIComponent(q)}`, { cache: 'no-store' });
        if (res.ok) {
          const json = await res.json();
          const filtered = (json.results || []).filter((item: any) =>
            item.module ? canModule(item.module) : true
          );
          setResults(filtered);
        }
      } finally {
        setLoading(false);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [query]);

  return (
    <>
      {open && (
        <div
          onClick={() => setOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.55)',
            backdropFilter: 'blur(3px)',
            zIndex: 1200,
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'center',
            padding: '70px 16px 24px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '640px',
              background: 'white',
              borderRadius: '16px',
              boxShadow: '0 24px 60px rgba(15, 23, 42, 0.3)',
              overflow: 'hidden',
              border: '1px solid #E2E8F0',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '14px 18px', borderBottom: '1px solid #E2E8F0' }}>
              <Command size={18} color="#09843B" />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={dynamicPlaceholder}
                style={{
                  flex: 1,
                  border: 'none',
                  outline: 'none',
                  fontSize: '14px',
                  fontWeight: 600,
                  color: '#0F172A',
                }}
              />
              <button
                type="button"
                onClick={() => setOpen(false)}
                style={{ border: 'none', background: '#F1F5F9', borderRadius: '8px', padding: '5px', cursor: 'pointer' }}
              >
                <X size={16} color="#475569" />
              </button>
            </div>

            <div style={{ maxHeight: '410px', overflowY: 'auto', padding: '8px' }}>
              {query.trim().length < 2 ? (
                <div style={{ padding: '18px 16px', textAlign: 'center', color: '#64748B', fontSize: '12.5px' }}>
                  <div>
                    Busca instantáneamente únicamente dentro de <strong>tus módulos habilitados</strong>
                    {enabledModuleBadges.length > 0
                      ? ` (${enabledModuleBadges.map((m) => m.label.replace(/^[^\s]+\s/, '')).join(', ')})`
                      : ''}
                    .
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'center', gap: '8px', flexWrap: 'wrap', marginTop: '12px' }}>
                    {[
                      ...enabledModuleBadges.slice(0, 6).map((b) => ({ label: b.label, href: b.href })),
                      { label: '📷 Mi Perfil y Foto', href: '/perfil' },
                      { label: '❓ Ayuda y Metodología', href: '/ayuda' },
                    ].map((quick) => (
                      <button
                        key={quick.href}
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          router.push(quick.href);
                        }}
                        style={{
                          padding: '6px 12px',
                          borderRadius: '999px',
                          border: '1px solid #CBD5E1',
                          background: '#F8FAFC',
                          color: '#0F172A',
                          fontSize: '12px',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {quick.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : loading ? (
                <div style={{ padding: '22px', textAlign: 'center', color: '#64748B', fontSize: '13px' }}>
                  Consultando PostgreSQL en vivo...
                </div>
              ) : results.length === 0 ? (
                <div style={{ padding: '22px', textAlign: 'center', color: '#64748B', fontSize: '13px' }}>
                  No se encontraron coincidencias para "{query}".
                </div>
              ) : (
                results.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      router.push(item.href);
                    }}
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '12px',
                      padding: '10px 12px',
                      borderRadius: '10px',
                      border: 'none',
                      background: 'transparent',
                      cursor: 'pointer',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = '#F8FAFC')}
                    onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                        <span style={{ padding: '2px 7px', borderRadius: '6px', background: '#ECFDF5', color: '#065F46', fontSize: '10px', fontWeight: 800 }}>
                          {item.badge || item.category}
                        </span>
                        <span style={{ fontSize: '13px', fontWeight: 800, color: '#0F172A' }}>{item.title}</span>
                      </div>
                      <div style={{ fontSize: '11.5px', color: '#64748B', marginTop: '2px' }}>{item.subtitle}</div>
                    </div>
                    <ArrowRight size={15} color="#94A3B8" style={{ flexShrink: 0 }} />
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
