'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
  Globe,
  Download,
  ShieldCheck,
  Search,
  RefreshCw,
  CheckCircle2,
  Inbox,
  ExternalLink,
} from 'lucide-react';

interface BooksSimehProps {
  canEdit: boolean;
  onCatalogChanged?: () => void;
}

export default function BooksSimehIntelligenceTab({ canEdit, onCatalogChanged }: BooksSimehProps) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [filterMode, setFilterMode] = useState<'all' | 'doab' | 'missing_doi' | 'missing_bonga' | 'minciencias_ok'>('all');
  const [q, setQ] = useState('');
  const [actingId, setActingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/books-20?mode=catalog-intelligence', { cache: 'no-store' });
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredAudit = useMemo(() => {
    const list = (data?.booksAudit || []) as any[];
    const qClean = q.toLowerCase().trim();
    return list
      .filter((b) => {
        if (filterMode === 'doab' && !b.doabReady) return false;
        if (filterMode === 'missing_doi' && (b.doi || b.status !== 'publicado')) return false;
        if (filterMode === 'missing_bonga' && (b.repository_url || b.status !== 'publicado')) return false;
        if (filterMode === 'minciencias_ok' && !b.mincienciasReady) return false;
        if (qClean) {
          return (
            String(b.title || '').toLowerCase().includes(qClean) ||
            String(b.isbn || '').toLowerCase().includes(qClean) ||
            String(b.faculty_name || '').toLowerCase().includes(qClean)
          );
        }
        return true;
      })
      .slice(0, 80);
  }, [data, filterMode, q]);

  const handleSubmissionAction = async (submissionId: string, status: string, promoteToCatalog = false) => {
    setActingId(submissionId);
    try {
      const res = await fetch('/api/books-20', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_submission_status',
          submissionId,
          status,
          promoteToCatalog,
        }),
      });
      if (res.ok) {
        await loadData();
        if (promoteToCatalog) onCatalogChanged?.();
      }
    } finally {
      setActingId(null);
    }
  };

  if (loading) {
    return (
      <div className="card" style={{ padding: '36px', textAlign: 'center', color: '#64748B' }}>
        <RefreshCw size={24} color="#09843B" style={{ margin: '0 auto 8px' }} />
        Auditando completitud de metadatos ONIX 3.0, Crossref, DOAB y blindaje Minciencias en todo el catálogo...
      </div>
    );
  }

  if (!data) return null;
  const s = data.summary;
  const submissions = (data.submissions || []) as any[];

  return (
    <div style={{ display: 'grid', gap: '20px' }}>
      {/* Banner Ejecutivo SIMEH + Exportación Masiva ONIX 3.0 */}
      <div className="card" style={{ padding: '20px 24px', borderTop: '4px solid #09843B' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
          <div>
            <span style={{ fontSize: '10.5px', fontWeight: 800, color: '#09843B', textTransform: 'uppercase', letterSpacing: '0.6px' }}>
              Inteligencia Editorial · Estándar SIMEH (ONIX 3.0 / Crossref / DOAB) + PKP OMP
            </span>
            <h3 style={{ margin: '3px 0 0', fontSize: '18.5px', fontWeight: 900, color: '#0F172A' }}>
              Auditoría Internacional de Metadatos, Visibilidad DOAB/Crossref y Bandeja OMP
            </h3>
          </div>

          <a
            href="/api/books-20?mode=export-onix&bookId=all"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '7px',
              padding: '10px 16px',
              borderRadius: '10px',
              background: '#0F172A',
              color: 'white',
              fontSize: '12.5px',
              fontWeight: 800,
              textDecoration: 'none',
            }}
          >
            <Download size={15} /> Descargar Catálogo Completo en ONIX 3.0 XML
          </a>
        </div>

        <div className="stats-grid" style={{ marginTop: '16px' }}>
          <div className="stat-card">
            <div className="stat-info">
              <h4>Salud Media Metadatos</h4>
              <div className="stat-value" style={{ color: '#09843B' }}>{s.avgMetadataScore}/100</div>
              <div className="stat-subtitle">{s.optimoCount} obras en nivel óptimo internacional</div>
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-info">
              <h4>Aptos DOAB Open Access</h4>
              <div className="stat-value" style={{ color: '#0F766E' }}>{s.doabReadyCount}</div>
              <div className="stat-subtitle">Con ISBN + Repositorio Bonga + Licencia CC</div>
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-info">
              <h4>Listos Crossref XML</h4>
              <div className="stat-value" style={{ color: '#1D4ED8' }}>{s.crossrefReadyCount}</div>
              <div className="stat-subtitle">{s.missingDoiCount} publicados aún sin DOI registrado</div>
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-info">
              <h4>Blindaje Minciencias 4/4</h4>
              <div className="stat-value" style={{ color: '#7C3AED' }}>{s.minciencias4of4Count}</div>
              <div className="stat-subtitle">Proyecto + Pares + ISBN/Bonga + Comité</div>
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-info">
              <h4>Postulaciones OMP Activas</h4>
              <div className="stat-value" style={{ color: '#B45309' }}>{s.activeSubmissionsCount}</div>
              <div className="stat-subtitle">Radicadas por docentes desde /solicitar</div>
            </div>
          </div>
        </div>
      </div>

      {/* Bandeja OMP de Postulaciones de Libros y Capítulos desde /solicitar */}
      <div className="card" style={{ padding: '18px 22px', borderLeft: '4px solid #1D4ED8' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
          <h4 style={{ margin: 0, fontSize: '15px', fontWeight: 900, color: '#0F172A', display: 'flex', alignItems: 'center', gap: '7px' }}>
            <Inbox size={17} color="#1D4ED8" /> Bandeja OMP de Postulaciones Docentes ({submissions.length})
          </h4>
          <span style={{ fontSize: '11.5px', color: '#64748B' }}>
            Conectada en vivo con la Ventanilla Única Docente (`/solicitar?servicio=libro`)
          </span>
        </div>

        {submissions.length === 0 ? (
          <div style={{ padding: '14px', borderRadius: '10px', background: '#F8FAFC', fontSize: '12.5px', color: '#64748B' }}>
            No hay nuevas postulaciones pendientes en bandeja. Cuando un docente radique un libro o capítulo en `/solicitar`, aparecerá aquí automáticamente.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
              <thead>
                <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #E2E8F0', textAlign: 'left', color: '#475569' }}>
                  <th style={{ padding: '8px' }}>Código</th>
                  <th style={{ padding: '8px' }}>Obra Propuesta / Modalidad</th>
                  <th style={{ padding: '8px' }}>Investigador / Facultad</th>
                  <th style={{ padding: '8px', textAlign: 'center' }}>Estado OMP</th>
                  <th style={{ padding: '8px', textAlign: 'right' }}>Gestión Editorial</th>
                </tr>
              </thead>
              <tbody>
                {submissions.map((sub: any) => (
                  <tr key={sub.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                    <td style={{ padding: '8px', fontWeight: 800 }}><code>{sub.submission_code}</code></td>
                    <td style={{ padding: '8px' }}>
                      <div style={{ fontWeight: 800, color: '#0F172A' }}>{sub.proposed_title}</div>
                      <div style={{ fontSize: '11px', color: '#64748B' }}>
                        {sub.submission_type} {sub.project_name ? `· Proy: ${sub.project_name}` : ''} {sub.compilatio_pct != null ? `· Compilatio: ${sub.compilatio_pct}%` : ''}
                      </div>
                    </td>
                    <td style={{ padding: '8px' }}>
                      <div style={{ fontWeight: 700 }}>{sub.researcher_name}</div>
                      <div style={{ fontSize: '11px', color: '#64748B' }}>{sub.faculty_name}</div>
                    </td>
                    <td style={{ padding: '8px', textAlign: 'center' }}>
                      <span style={{
                        padding: '3px 9px', borderRadius: '999px', fontSize: '11px', fontWeight: 800,
                        background: sub.status === 'aprobado_produccion' ? '#DCFCE7' : '#EFF6FF',
                        color: sub.status === 'aprobado_produccion' ? '#15803D' : '#1D4ED8',
                      }}>
                        {sub.status}
                      </span>
                    </td>
                    <td style={{ padding: '8px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {sub.linked_book_id ? (
                        <Link href={`/books/${sub.linked_book_id}`} style={{ fontSize: '11.5px', fontWeight: 800, color: '#09843B', textDecoration: 'none' }}>
                          Abrir Expediente Libro →
                        </Link>
                      ) : canEdit ? (
                        <div style={{ display: 'inline-flex', gap: '6px' }}>
                          <button
                            type="button"
                            disabled={actingId === sub.id}
                            onClick={() => handleSubmissionAction(sub.id, 'en_pares_externos', false)}
                            style={{ padding: '4px 8px', borderRadius: '6px', border: '1px solid #CBD5E1', background: 'white', fontSize: '11px', fontWeight: 700, cursor: 'pointer' }}
                          >
                            Enviar a Pares
                          </button>
                          <button
                            type="button"
                            disabled={actingId === sub.id}
                            onClick={() => handleSubmissionAction(sub.id, 'aprobado_produccion', true)}
                            style={{ padding: '4px 9px', borderRadius: '6px', border: 'none', background: '#09843B', color: 'white', fontSize: '11px', fontWeight: 800, cursor: 'pointer' }}
                          >
                            ✓ Aprobar y Crear en Libros
                          </button>
                        </div>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Matriz SIMEH de Salud de Metadatos y Descarga Individual ONIX / Crossref */}
      <div className="card" style={{ padding: '18px 22px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '12px' }}>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {[
              { id: 'all' as const, label: `Todas (${s.totalBooks})` },
              { id: 'doab' as const, label: `✓ Aptas DOAB (${s.doabReadyCount})` },
              { id: 'missing_doi' as const, label: `Sin DOI (${s.missingDoiCount})` },
              { id: 'missing_bonga' as const, label: `Sin Bonga (${s.missingBongaCount})` },
              { id: 'minciencias_ok' as const, label: `Blindaje Minciencias 4/4 (${s.minciencias4of4Count})` },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilterMode(f.id)}
                style={{
                  padding: '6px 11px', borderRadius: '999px', border: 'none', cursor: 'pointer',
                  fontSize: '11.5px', fontWeight: 800,
                  background: filterMode === f.id ? '#09843B' : '#F1F5F9',
                  color: filterMode === f.id ? 'white' : '#334155',
                }}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div style={{ position: 'relative' }}>
            <Search size={14} style={{ position: 'absolute', left: '10px', top: '9px', color: '#94A3B8' }} />
            <input
              className="form-input"
              style={{ paddingLeft: '30px', width: '240px', fontSize: '12px' }}
              placeholder="Filtrar título, ISBN o facultad..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
            <thead>
              <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #E2E8F0', textAlign: 'left', color: '#475569' }}>
                <th style={{ padding: '8px' }}>Año</th>
                <th style={{ padding: '8px' }}>Título de la Obra / Facultad</th>
                <th style={{ padding: '8px', textAlign: 'center' }}>Score ONIX</th>
                <th style={{ padding: '8px', textAlign: 'center' }}>Minciencias</th>
                <th style={{ padding: '8px' }}>Brechas Detectadas</th>
                <th style={{ padding: '8px', textAlign: 'right' }}>Exportar XML / Abrir</th>
              </tr>
            </thead>
            <tbody>
              {filteredAudit.map((b: any) => (
                <tr key={b.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                  <td style={{ padding: '8px', fontWeight: 700 }}>{b.year_published || '—'}</td>
                  <td style={{ padding: '8px' }}>
                    <Link href={`/books/${b.id}`} style={{ fontWeight: 800, color: '#0F172A', textDecoration: 'none' }}>
                      {b.title}
                    </Link>
                    <div style={{ fontSize: '11px', color: '#64748B' }}>
                      {b.isbn ? `ISBN: ${b.isbn}` : 'Sin ISBN'} {b.faculty_name ? `· ${b.faculty_name}` : ''}
                    </div>
                  </td>
                  <td style={{ padding: '8px', textAlign: 'center' }}>
                    <span style={{
                      padding: '2px 8px', borderRadius: '999px', fontWeight: 800, fontSize: '11px',
                      background: b.healthScore >= 82 ? '#DCFCE7' : b.healthScore >= 55 ? '#FEF3C7' : '#FEE2E2',
                      color: b.healthScore >= 82 ? '#15803D' : b.healthScore >= 55 ? '#B45309' : '#B91C1C',
                    }}>
                      {b.healthScore}%
                    </span>
                  </td>
                  <td style={{ padding: '8px', textAlign: 'center', fontWeight: 800, color: b.mincienciasReady ? '#15803D' : '#64748B' }}>
                    {b.mincienciasPillars}/4 {b.mincienciasReady && <CheckCircle2 size={12} style={{ display: 'inline' }} />}
                  </td>
                  <td style={{ padding: '8px', fontSize: '11px', color: '#64748B' }}>
                    {b.missingFields.length === 0 ? (
                      <span style={{ color: '#09843B', fontWeight: 700 }}>Metadatos completos</span>
                    ) : (
                      b.missingFields.slice(0, 2).join(' · ')
                    )}
                  </td>
                  <td style={{ padding: '8px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <div style={{ display: 'inline-flex', gap: '6px' }}>
                      <a
                        href={`/api/books-20?mode=export-onix&bookId=${b.id}`}
                        style={{ padding: '3px 7px', borderRadius: '6px', background: '#F1F5F9', color: '#0F172A', fontSize: '10.5px', fontWeight: 800, textDecoration: 'none' }}
                      >
                        ONIX 3.0
                      </a>
                      <a
                        href={`/api/books-20?mode=export-crossref&bookId=${b.id}`}
                        style={{ padding: '3px 7px', borderRadius: '6px', background: '#EFF6FF', color: '#1D4ED8', fontSize: '10.5px', fontWeight: 800, textDecoration: 'none' }}
                      >
                        Crossref
                      </a>
                      <Link
                        href={`/books/${b.id}`}
                        style={{ padding: '3px 7px', borderRadius: '6px', background: '#ECFDF5', color: '#065F46', fontSize: '10.5px', fontWeight: 800, textDecoration: 'none' }}
                      >
                        Ficha <ExternalLink size={10} style={{ display: 'inline' }} />
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
