'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  ShieldCheck,
  Globe,
  Download,
  Copy,
  Check,
  Users,
  FileText,
  Package,
  Award,
  Plus,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
} from 'lucide-react';

interface BookOmpWorkspaceProps {
  bookId: string;
  canEdit: boolean;
  onBookUpdated?: () => void;
}

const fmtCOP = (n: number) =>
  new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(n || 0);

export default function BookOmpWorkspace({ bookId, canEdit, onBookUpdated }: BookOmpWorkspaceProps) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'omp_meta' | 'peers_minciencias' | 'stages_docs' | 'erp_kardex'>('omp_meta');
  const [saving, setSaving] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // OMP Metadata form state
  const [metaForm, setMetaForm] = useState({
    synopsis_es: '',
    synopsis_en: '',
    keywords_es: '',
    collection_series: '',
    thema: '',
    license_cc: 'CC BY-NC-ND 4.0',
    deposit_number: '',
    editorial_committee_act: '',
    compilatio_pct: '',
    print_run: '',
    retail_price_cop: '',
    project_name: '',
    research_group_code: '',
    in_doab: false,
    in_scopus_books: false,
  });

  // Peer review form
  const [peerForm, setPeerForm] = useState({
    reviewerName: '',
    reviewerInstitution: '',
    reviewerDegree: 'Doctorado (PhD)',
    reviewerOrcid: '',
    reviewerCountry: 'Colombia',
    result: 'aprobado',
    sentDate: new Date().toISOString().slice(0, 10),
    responseDate: new Date().toISOString().slice(0, 10),
    documentUrl: '',
    comments: '',
  });

  // Stage & document forms
  const [stageForm, setStageForm] = useState({
    stageName: 'evaluacion_pares',
    status: 'completada',
    notes: '',
  });
  const [docForm, setDocForm] = useState({
    documentType: 'galerada_pdf',
    fileName: '',
    fileUrl: '',
    notes: '',
  });

  // ERP Cost & Kardex forms
  const [quoteForm, setQuoteForm] = useState({
    costCategory: 'Diagramación y Armada',
    supplierName: '',
    amount: '',
    purchaseOrderRef: '',
    notes: '',
  });
  const [kardexForm, setKardexForm] = useState({
    movementType: 'deposito_legal_bn',
    direction: 'salida',
    quantity: '5',
    recipientOrEvent: '',
    notes: '',
  });

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/books-20?mode=book-detail&bookId=${encodeURIComponent(bookId)}`, {
        cache: 'no-store',
      });
      if (res.ok) {
        const json = await res.json();
        setData(json);
        const b = json.book || {};
        setMetaForm({
          synopsis_es: b.synopsis_es || b.notes || '',
          synopsis_en: b.synopsis_en || '',
          keywords_es: b.keywords_es || '',
          collection_series: b.collection_series || '',
          thema: b.thema || '',
          license_cc: b.license_cc || 'CC BY-NC-ND 4.0',
          deposit_number: b.deposit_number || '',
          editorial_committee_act: b.editorial_committee_act || '',
          compilatio_pct: b.compilatio_pct != null ? String(b.compilatio_pct) : '',
          print_run: b.print_run != null ? String(b.print_run) : '',
          retail_price_cop: b.retail_price_cop != null ? String(b.retail_price_cop) : '',
          project_name: b.project_name || '',
          research_group_code: b.research_group_code || '',
          in_doab: Boolean(b.in_doab),
          in_scopus_books: Boolean(b.in_scopus_books),
        });
      }
    } finally {
      setLoading(false);
    }
  }, [bookId]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const postAction = async (payload: Record<string, any>, successMsg: string) => {
    setSaving(true);
    try {
      const res = await fetch('/api/books-20', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookId, ...payload }),
      });
      if (res.ok) {
        notify(successMsg);
        await loadWorkspace();
        onBookUpdated?.();
        return true;
      }
      return false;
    } finally {
      setSaving(false);
    }
  };

  const copyText = (key: string, val: string) => {
    navigator.clipboard.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  if (loading) {
    return (
      <div className="card" style={{ padding: '24px', marginTop: '20px', textAlign: 'center', color: '#64748B' }}>
        <RefreshCw size={20} color="#09843B" style={{ margin: '0 auto 6px' }} />
        Cargando expediente avanzado OMP + SIMEH (ONIX 3.0 / Crossref) + ERP Editorial...
      </div>
    );
  }

  if (!data) return null;

  const health = data.metadataHealth;
  const shield = data.mincienciasShield;
  const inv = data.inventory;
  const book = data.book;

  return (
    <div className="card" style={{ padding: '22px 24px', marginTop: '20px', borderTop: '4px solid #09843B' }}>
      {/* Cabecera Ejecutiva: Salud ONIX + Blindaje Minciencias + Descargas XML en 1 Clic */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '14px', flexWrap: 'wrap', marginBottom: '16px' }}>
        <div>
          <span style={{ fontSize: '10.5px', fontWeight: 800, color: '#09843B', textTransform: 'uppercase', letterSpacing: '0.6px' }}>
            Libros 2.0 · Estándar PKP OMP + SIMEH (ONIX 3.0 / Crossref) + ERP Editorial Universitario
          </span>
          <h3 style={{ margin: '3px 0 0', fontSize: '18px', fontWeight: 900, color: '#0F172A' }}>
            Expediente Integral de Metadatos, Evaluación por Pares, Producción y Distribución
          </h3>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '8px' }}>
            <span style={{
              padding: '4px 10px', borderRadius: '999px', fontSize: '11.5px', fontWeight: 800,
              background: health.score >= 82 ? '#DCFCE7' : health.score >= 55 ? '#FEF3C7' : '#FEE2E2',
              color: health.score >= 82 ? '#15803D' : health.score >= 55 ? '#B45309' : '#B91C1C',
            }}>
              🌐 Salud Metadatos SIMEH: {health.score}/100
            </span>
            <span style={{
              padding: '4px 10px', borderRadius: '999px', fontSize: '11.5px', fontWeight: 800,
              background: shield.readyForMinciencias ? '#DCFCE7' : '#EFF6FF',
              color: shield.readyForMinciencias ? '#15803D' : '#1D4ED8',
            }}>
              🛡️ Blindaje Minciencias: {shield.completedPillars}/{shield.totalPillars} pilares
            </span>
            {health.doabReady && (
              <span style={{ padding: '4px 10px', borderRadius: '999px', fontSize: '11.5px', fontWeight: 800, background: '#F0FDFA', color: '#0F766E' }}>
                ✓ Apto DOAB Open Access
              </span>
            )}
          </div>
        </div>

        {/* Botonera XML Internacional + Certificado Minciencias */}
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <a
            href={`/api/books-20?mode=export-onix&bookId=${encodeURIComponent(bookId)}`}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 12px',
              borderRadius: '9px', background: '#0F172A', color: 'white', fontSize: '12px', fontWeight: 800, textDecoration: 'none',
            }}
          >
            <Download size={14} /> Exportar ONIX 3.0 XML
          </a>
          <a
            href={`/api/books-20?mode=export-crossref&bookId=${encodeURIComponent(bookId)}`}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 12px',
              borderRadius: '9px', background: '#1D4ED8', color: 'white', fontSize: '12px', fontWeight: 800, textDecoration: 'none',
            }}
          >
            <Download size={14} /> Crossref XML (Libro + Cap.)
          </a>
          <Link
            href={`/solicitar-certificado?origin=interno&title=${encodeURIComponent(book.title)}&year=${encodeURIComponent(String(book.year_published || ''))}&isbn=${encodeURIComponent(book.isbn_digital || book.isbn_print || '')}`}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 12px',
              borderRadius: '9px', background: '#ECFDF5', border: '1px solid #86EFAC', color: '#065F46', fontSize: '12px', fontWeight: 800, textDecoration: 'none',
            }}
          >
            <Award size={14} /> Emitir Certificado Minciencias
          </Link>
        </div>
      </div>

      {toast && (
        <div style={{ marginBottom: '14px', padding: '10px 14px', borderRadius: '10px', background: '#ECFDF5', border: '1px solid #A7F3D0', color: '#065F46', fontSize: '12.5px', fontWeight: 700 }}>
          ✅ {toast}
        </div>
      )}

      {/* Pestañas OMP + SIMEH + Minciencias + ERP */}
      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', borderBottom: '2px solid #E2E8F0', paddingBottom: '10px', marginBottom: '18px' }}>
        {[
          { id: 'omp_meta' as const, label: '🌐 Ficha OMP, ONIX 3.0 & Citaciones', Icon: Globe },
          { id: 'peers_minciencias' as const, label: `🛡️ Pares Externos (${data.peerReviews.length}) & Minciencias`, Icon: ShieldCheck },
          { id: 'stages_docs' as const, label: `📄 Etapas & Galeradas (${data.documents.length})`, Icon: FileText },
          { id: 'erp_kardex' as const, label: `🏭 ERP: Costos y Kardex Ferias (Stock: ${inv.currentStock})`, Icon: Package },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 14px',
              borderRadius: '9px', border: 'none', cursor: 'pointer', fontSize: '12.5px', fontWeight: 800,
              background: tab === t.id ? '#09843B' : '#F1F5F9',
              color: tab === t.id ? 'white' : '#334155',
            }}
          >
            <t.Icon size={14} /> {t.label}
          </button>
        ))}
      </div>

      {/* ==================================================================== */}
      {/* TAB 1: FICHA OMP, METADATOS ONIX 3.0 Y CITACIÓN AUTOMÁTICA           */}
      {/* ==================================================================== */}
      {tab === 'omp_meta' && (
        <div style={{ display: 'grid', gap: '18px' }}>
          {/* Citación académica instantánea en 4 estilos */}
          <div style={{ padding: '14px 16px', borderRadius: '12px', background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
            <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#0F172A', marginBottom: '10px' }}>
              📚 Citación Bibliográfica Instantánea (Estilo Catálogo PKP OMP)
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '10px' }}>
              {[
                { key: 'apa7', label: 'APA 7.ª Edición', val: data.citations.apa7 },
                { key: 'ieee', label: 'IEEE', val: data.citations.ieee },
                { key: 'vancouver', label: 'Vancouver', val: data.citations.vancouver },
                { key: 'bibtex', label: 'BibTeX (.bib)', val: data.citations.bibtex },
              ].map((c) => (
                <div key={c.key} style={{ padding: '10px 12px', borderRadius: '8px', background: 'white', border: '1px solid #E2E8F0', fontSize: '11.5px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                    <strong style={{ color: '#1E293B' }}>{c.label}</strong>
                    <button
                      type="button"
                      onClick={() => copyText(c.key, c.val)}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '3px 8px', borderRadius: '6px', border: '1px solid #CBD5E1', background: '#F8FAFC', fontSize: '11px', fontWeight: 700, cursor: 'pointer' }}
                    >
                      {copiedKey === c.key ? <Check size={12} color="#09843B" /> : <Copy size={12} />}
                      {copiedKey === c.key ? 'Copiada' : 'Copiar'}
                    </button>
                  </div>
                  <div style={{ color: '#475569', whiteSpace: c.key === 'bibtex' ? 'pre-wrap' : 'normal', fontFamily: c.key === 'bibtex' ? 'monospace' : 'inherit', fontSize: c.key === 'bibtex' ? '10.5px' : '11.5px' }}>
                    {c.val}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Formulario de Metadatos Internacionales ONIX 3.0 / DOAB */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '12px' }}>
            <div>
              <label style={{ fontSize: '11.5px', fontWeight: 800, color: '#334155' }}>Colección / Serie Editorial (OMP)</label>
              <input className="form-input" value={metaForm.collection_series} disabled={!canEdit} onChange={(e) => setMetaForm({ ...metaForm, collection_series: e.target.value })} placeholder="Ej. Colección Ciencias Sociales y Jurídicas" />
            </div>
            <div>
              <label style={{ fontSize: '11.5px', fontWeight: 800, color: '#334155' }}>Código Temático Internacional Thema (ONIX)</label>
              <input className="form-input" value={metaForm.thema} disabled={!canEdit} onChange={(e) => setMetaForm({ ...metaForm, thema: e.target.value })} placeholder="Ej. JBF, LAQ, MK, KJM" />
            </div>
            <div>
              <label style={{ fontSize: '11.5px', fontWeight: 800, color: '#334155' }}>Licencia Acceso Abierto (DOAB / Crossref)</label>
              <select className="form-input" value={metaForm.license_cc} disabled={!canEdit} onChange={(e) => setMetaForm({ ...metaForm, license_cc: e.target.value })}>
                <option value="CC BY-NC-ND 4.0">CC BY-NC-ND 4.0 (Institucional Estándar)</option>
                <option value="CC BY-NC-SA 4.0">CC BY-NC-SA 4.0</option>
                <option value="CC BY 4.0">CC BY 4.0 ( Ciencia Abierta Plena)</option>
                <option value="Todos los derechos reservados">Todos los derechos reservados (Comercial)</option>
              </select>
            </div>
            <div>
              <label style={{ fontSize: '11.5px', fontWeight: 800, color: '#334155' }}>Acta Comité Editorial (Minciencias)</label>
              <input className="form-input" value={metaForm.editorial_committee_act} disabled={!canEdit} onChange={(e) => setMetaForm({ ...metaForm, editorial_committee_act: e.target.value })} placeholder="Ej. Acta N.º 04-2026 Comité Editorial" />
            </div>
            <div>
              <label style={{ fontSize: '11.5px', fontWeight: 800, color: '#334155' }}>N.º Depósito Legal (Biblioteca Nacional)</label>
              <input className="form-input" value={metaForm.deposit_number} disabled={!canEdit} onChange={(e) => setMetaForm({ ...metaForm, deposit_number: e.target.value })} placeholder="Ej. DL-2026-00841" />
            </div>
            <div>
              <label style={{ fontSize: '11.5px', fontWeight: 800, color: '#334155' }}>% Similitud Compilatio Verificado</label>
              <input type="number" className="form-input" value={metaForm.compilatio_pct} disabled={!canEdit} onChange={(e) => setMetaForm({ ...metaForm, compilatio_pct: e.target.value })} placeholder="Ej. 11" />
            </div>
            <div>
              <label style={{ fontSize: '11.5px', fontWeight: 800, color: '#334155' }}>Proyecto de Investigación Origen</label>
              <input className="form-input" value={metaForm.project_name} disabled={!canEdit} onChange={(e) => setMetaForm({ ...metaForm, project_name: e.target.value })} placeholder="Nombre/código del proyecto" />
            </div>
            <div>
              <label style={{ fontSize: '11.5px', fontWeight: 800, color: '#334155' }}>Código Grupo Scienti (COL...)</label>
              <input className="form-input" value={metaForm.research_group_code} disabled={!canEdit} onChange={(e) => setMetaForm({ ...metaForm, research_group_code: e.target.value })} placeholder="Ej. COL0012345" />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '12px' }}>
            <div>
              <label style={{ fontSize: '11.5px', fontWeight: 800, color: '#334155' }}>Sinopsis Académica en Español (ONIX TextType 03)</label>
              <textarea rows={3} className="form-input" value={metaForm.synopsis_es} disabled={!canEdit} onChange={(e) => setMetaForm({ ...metaForm, synopsis_es: e.target.value })} placeholder="Resumen académico completo para ONIX 3.0, DOAB y Bonga..." />
            </div>
            <div>
              <label style={{ fontSize: '11.5px', fontWeight: 800, color: '#334155' }}>Synopsis / Abstract in English (DOAB / Scopus Books)</label>
              <textarea rows={3} className="form-input" value={metaForm.synopsis_en} disabled={!canEdit} onChange={(e) => setMetaForm({ ...metaForm, synopsis_en: e.target.value })} placeholder="English abstract for international indexing (DOAB, Scopus Books, WoS)..." />
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: '16px', fontSize: '12.5px', fontWeight: 700, color: '#334155' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                <input type="checkbox" checked={metaForm.in_doab} disabled={!canEdit} onChange={(e) => setMetaForm({ ...metaForm, in_doab: e.target.checked })} />
                Indexado en DOAB
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                <input type="checkbox" checked={metaForm.in_scopus_books} disabled={!canEdit} onChange={(e) => setMetaForm({ ...metaForm, in_scopus_books: e.target.checked })} />
                Indexado en Scopus Books / WoS BCI
              </label>
            </div>

            {canEdit && (
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  postAction(
                    {
                      action: 'update_book_omp_metadata',
                      patch: {
                        ...metaForm,
                        compilatio_pct: metaForm.compilatio_pct ? Number(metaForm.compilatio_pct) : null,
                        print_run: metaForm.print_run ? Number(metaForm.print_run) : null,
                        retail_price_cop: metaForm.retail_price_cop ? Number(metaForm.retail_price_cop) : 0,
                      },
                    },
                    'Metadatos internacionales ONIX 3.0 / OMP actualizados.'
                  )
                }
                className="btn btn-primary btn-sm"
              >
                {saving ? 'Guardando...' : 'Guardar Ficha ONIX 3.0 & Gobernanza'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 2: EVALUACIÓN DOBLE CIEGO Y BLINDAJE MINCIENCIAS                 */}
      {/* ==================================================================== */}
      {tab === 'peers_minciencias' && (
        <div style={{ display: 'grid', gap: '18px' }}>
          {/* Los 4 pilares Minciencias */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '10px' }}>
            {shield.pillars.map((p: any) => (
              <div
                key={p.key}
                style={{
                  padding: '12px 14px', borderRadius: '10px',
                  background: p.ok ? '#F0FDF4' : '#FFFBEB',
                  border: `1px solid ${p.ok ? '#BBF7D0' : '#FDE68A'}`,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 800, color: p.ok ? '#15803D' : '#92400E' }}>
                  {p.ok ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
                  {p.label}
                </div>
                <div style={{ fontSize: '11px', color: '#475569', marginTop: '4px' }}>{p.detail}</div>
              </div>
            ))}
          </div>

          {/* Tabla de Pares Evaluadores Externos */}
          <div>
            <h4 style={{ margin: '0 0 8px', fontSize: '14px', fontWeight: 800, color: '#0F172A' }}>
               Evaluadores Externos Doble Ciego Registrados ({data.peerReviews.length})
            </h4>
            {data.peerReviews.length === 0 ? (
              <div style={{ padding: '16px', borderRadius: '10px', background: '#F8FAFC', color: '#64748B', fontSize: '12.5px' }}>
                Aún no se han cargado los conceptos nominales de los pares evaluadores externos para este libro.
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                  <thead>
                    <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #E2E8F0', textAlign: 'left', color: '#475569' }}>
                      <th style={{ padding: '8px' }}>Par Evaluador Externo</th>
                      <th style={{ padding: '8px' }}>Institución / País</th>
                      <th style={{ padding: '8px' }}>Formación / ORCID</th>
                      <th style={{ padding: '8px', textAlign: 'center' }}>Fechas (Envío → Concepto)</th>
                      <th style={{ padding: '8px', textAlign: 'center' }}>Dictamen</th>
                      <th style={{ padding: '8px', textAlign: 'right' }}>Soporte</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.peerReviews.map((pr: any) => (
                      <tr key={pr.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                        <td style={{ padding: '8px', fontWeight: 800, color: '#0F172A' }}>{pr.reviewer_name}</td>
                        <td style={{ padding: '8px' }}>{pr.reviewer_institution} ({pr.reviewer_country || 'Colombia'})</td>
                        <td style={{ padding: '8px' }}>
                          {pr.reviewer_degree || 'PhD'} {pr.reviewer_orcid ? `· ORCID: ${pr.reviewer_orcid}` : ''}
                        </td>
                        <td style={{ padding: '8px', textAlign: 'center', fontSize: '11px' }}>
                          {pr.sent_date || '—'} → {pr.response_date || '—'}
                        </td>
                        <td style={{ padding: '8px', textAlign: 'center' }}>
                          <span style={{
                            padding: '2px 8px', borderRadius: '999px', fontSize: '11px', fontWeight: 800,
                            background: String(pr.result).startsWith('aprobado') ? '#DCFCE7' : '#FEF3C7',
                            color: String(pr.result).startsWith('aprobado') ? '#15803D' : '#92400E',
                          }}>
                            {pr.result}
                          </span>
                        </td>
                        <td style={{ padding: '8px', textAlign: 'right' }}>
                          {pr.document_url ? (
                            <a href={pr.document_url} target="_blank" rel="noreferrer" style={{ color: '#1D4ED8', fontWeight: 700 }}>
                              Ver PDF ↗
                            </a>
                          ) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {canEdit && (
            <div style={{ padding: '14px 16px', borderRadius: '12px', background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
              <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#0F172A', marginBottom: '10px' }}>
                + Registrar Par Evaluador Externo (Doble Ciego Minciencias)
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px' }}>
                <input className="form-input" placeholder="Nombre completo del par *" value={peerForm.reviewerName} onChange={(e) => setPeerForm({ ...peerForm, reviewerName: e.target.value })} />
                <input className="form-input" placeholder="Universidad / Institución externa *" value={peerForm.reviewerInstitution} onChange={(e) => setPeerForm({ ...peerForm, reviewerInstitution: e.target.value })} />
                <select className="form-input" value={peerForm.reviewerDegree} onChange={(e) => setPeerForm({ ...peerForm, reviewerDegree: e.target.value })}>
                  <option value="Doctorado (PhD)">Doctorado (PhD)</option>
                  <option value="Posdoctorado">Posdoctorado</option>
                  <option value="Maestría (MSc/MA)">Maestría (MSc/MA)</option>
                </select>
                <input className="form-input" placeholder="ORCID (0000-0002-...)" value={peerForm.reviewerOrcid} onChange={(e) => setPeerForm({ ...peerForm, reviewerOrcid: e.target.value })} />
                <select className="form-input" value={peerForm.result} onChange={(e) => setPeerForm({ ...peerForm, result: e.target.value })}>
                  <option value="aprobado">Aprobado sin modificaciones</option>
                  <option value="aprobado_con_ajustes">Aprobado con ajustes menores</option>
                  <option value="rechazado">No aprobado</option>
                </select>
                <input className="form-input" placeholder="URL instrumento firmado (opcional)" value={peerForm.documentUrl} onChange={(e) => setPeerForm({ ...peerForm, documentUrl: e.target.value })} />
              </div>
              <div style={{ marginTop: '10px', textAlign: 'right' }}>
                <button
                  type="button"
                  disabled={saving || !peerForm.reviewerName.trim()}
                  onClick={async () => {
                    const ok = await postAction(
                      { action: 'add_peer_review', ...peerForm },
                      'Concepto de par evaluador externo registrado en el expediente.'
                    );
                    if (ok) setPeerForm({ ...peerForm, reviewerName: '', reviewerInstitution: '', reviewerOrcid: '', documentUrl: '' });
                  }}
                  className="btn btn-primary btn-sm"
                >
                  <Plus size={14} /> Guardar Evaluación de Par
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 3: TRAZABILIDAD POR ETAPAS Y GALERADAS (OMP)                     */}
      {/* ==================================================================== */}
      {tab === 'stages_docs' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '18px' }}>
          <div>
            <h4 style={{ margin: '0 0 8px', fontSize: '14px', fontWeight: 800 }}>Bitácora Auditable de Etapas Editoriales (`book_stages`)</h4>
            <div style={{ display: 'grid', gap: '8px', marginBottom: '12px' }}>
              {data.stages.length === 0 ? (
                <div style={{ padding: '12px', borderRadius: '8px', background: '#F8FAFC', fontSize: '12px', color: '#64748B' }}>
                  Sin hitos registrados aún en la bitácora detallada.
                </div>
              ) : (
                data.stages.map((st: any) => (
                  <div key={st.id} style={{ padding: '10px 12px', borderRadius: '8px', border: '1px solid #E2E8F0', fontSize: '12px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, color: '#0F172A' }}>
                      <span>{st.stage_name}</span>
                      <span style={{ color: '#09843B' }}>{st.completed_at || st.started_at}</span>
                    </div>
                    <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px' }}>
                      Responsable: {st.responsible_person} {st.notes ? `· ${st.notes}` : ''}
                    </div>
                  </div>
                ))
              )}
            </div>

            {canEdit && (
              <div style={{ display: 'grid', gap: '8px', padding: '12px', borderRadius: '10px', background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                <select className="form-input" value={stageForm.stageName} onChange={(e) => setStageForm({ ...stageForm, stageName: e.target.value })}>
                  <option value="recepcion">1. Recepción y Revisión Similitud Compilatio</option>
                  <option value="evaluacion_pares">2. Evaluación Doble Ciego por Pares Externos</option>
                  <option value="correccion_estilo">3. Corrección de Estilo</option>
                  <option value="diagramacion">4. Diseño de Cubierta y Diagramación</option>
                  <option value="tramite_isbn">5. Trámite ISBN, Catalogación y DOI Crossref</option>
                  <option value="publicado">6. Publicación en Bonga, DOAB y Distribución</option>
                </select>
                <input className="form-input" placeholder="Observación del hito / acta..." value={stageForm.notes} onChange={(e) => setStageForm({ ...stageForm, notes: e.target.value })} />
                <button
                  type="button"
                  disabled={saving}
                  onClick={async () => {
                    const ok = await postAction({ action: 'add_stage_entry', ...stageForm }, 'Hito editorial registrado.');
                    if (ok) setStageForm({ ...stageForm, notes: '' });
                  }}
                  className="btn btn-primary btn-sm"
                >
                  Registrar Hito en Bitácora
                </button>
              </div>
            )}
          </div>

          <div>
            <h4 style={{ margin: '0 0 8px', fontSize: '14px', fontWeight: 800 }}>Archivos y Galeradas OMP (`book_documents`)</h4>
            <div style={{ display: 'grid', gap: '8px', marginBottom: '12px' }}>
              {data.documents.length === 0 ? (
                <div style={{ padding: '12px', borderRadius: '8px', background: '#F8FAFC', fontSize: '12px', color: '#64748B' }}>
                  Sin galeradas o soportes adjuntos registrados.
                </div>
              ) : (
                data.documents.map((d: any) => (
                  <div key={d.id} style={{ padding: '10px 12px', borderRadius: '8px', border: '1px solid #E2E8F0', fontSize: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <div style={{ fontWeight: 800, color: '#0F172A' }}>{d.file_name}</div>
                      <div style={{ fontSize: '11px', color: '#64748B' }}>Tipo: {d.document_type}</div>
                    </div>
                    {d.file_url && (
                      <a href={d.file_url} target="_blank" rel="noreferrer" style={{ fontSize: '11.5px', fontWeight: 800, color: '#1D4ED8' }}>
                        Abrir <ExternalLink size={12} style={{ display: 'inline' }} />
                      </a>
                    )}
                  </div>
                ))
              )}
            </div>

            {canEdit && (
              <div style={{ display: 'grid', gap: '8px', padding: '12px', borderRadius: '10px', background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                <select className="form-input" value={docForm.documentType} onChange={(e) => setDocForm({ ...docForm, documentType: e.target.value })}>
                  <option value="manuscrito_original">Manuscrito Original Postulado</option>
                  <option value="reporte_compilatio">Informe Similitud Compilatio (≤20%)</option>
                  <option value="cesion_derechos">Carta de Cesión Patrimonial y Aval Grupo</option>
                  <option value="correccion_estilo">Versión con Corrección de Estilo</option>
                  <option value="galerada_pdf">Galerada Final PDF (Acceso Abierto)</option>
                  <option value="galerada_epub">Galerada Digital ePub / HTML</option>
                </select>
                <input className="form-input" placeholder="Nombre del archivo / entregable *" value={docForm.fileName} onChange={(e) => setDocForm({ ...docForm, fileName: e.target.value })} />
                <input className="form-input" placeholder="Enlace Drive / Bonga / Storage (opcional)" value={docForm.fileUrl} onChange={(e) => setDocForm({ ...docForm, fileUrl: e.target.value })} />
                <button
                  type="button"
                  disabled={saving || !docForm.fileName.trim()}
                  onClick={async () => {
                    const ok = await postAction({ action: 'add_document', ...docForm }, 'Soporte documental agregado.');
                    if (ok) setDocForm({ ...docForm, fileName: '', fileUrl: '' });
                  }}
                  className="btn btn-primary btn-sm"
                >
                  Vincular Archivo / Galerada
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 4: ERP UNIVERSITARIO — COSTEO DATAWAVE Y KARDEX DE EJEMPLARES    */}
      {/* ==================================================================== */}
      {tab === 'erp_kardex' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: '20px' }}>
          {/* Costeo por Obra + Órdenes de Compra DataWave */}
          <div>
            <h4 style={{ margin: '0 0 8px', fontSize: '14px', fontWeight: 800 }}>
              💰 Costeo de Producción por Rubro (`book_quotes` & DataWave)
            </h4>
            <div style={{ padding: '10px 12px', borderRadius: '10px', background: '#ECFDF5', border: '1px solid #A7F3D0', marginBottom: '10px', fontSize: '12.5px' }}>
              Costo acumulado registrado en esta obra: <strong style={{ color: '#065F46', fontSize: '15px' }}>{fmtCOP(Number(book.final_cost || book.estimated_cost || 0))}</strong>
            </div>

            {data.quotes.length > 0 && (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', marginBottom: '12px' }}>
                <thead>
                  <tr style={{ background: '#F8FAFC', borderBottom: '1px solid #E2E8F0', textAlign: 'left' }}>
                    <th style={{ padding: '6px' }}>Rubro</th>
                    <th style={{ padding: '6px' }}>Proveedor / OC</th>
                    <th style={{ padding: '6px', textAlign: 'right' }}>Valor COP</th>
                  </tr>
                </thead>
                <tbody>
                  {data.quotes.map((q: any) => (
                    <tr key={q.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                      <td style={{ padding: '6px', fontWeight: 700 }}>{q.cost_category}</td>
                      <td style={{ padding: '6px', fontSize: '11px' }}>
                        {q.supplier_name} {q.purchase_order_ref ? `(OC ${q.purchase_order_ref})` : ''}
                      </td>
                      <td style={{ padding: '6px', textAlign: 'right', fontWeight: 800, color: '#09843B' }}>{fmtCOP(q.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {canEdit && (
              <div style={{ display: 'grid', gap: '8px', padding: '12px', borderRadius: '10px', background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                <div style={{ fontSize: '12px', fontWeight: 800 }}>+ Agregar Rubro de Producción / Orden DataWave</div>
                <select className="form-input" value={quoteForm.costCategory} onChange={(e) => setQuoteForm({ ...quoteForm, costCategory: e.target.value })}>
                  <option value="Corrección de Estilo">Corrección de Estilo</option>
                  <option value="Diseño de Cubierta">Diseño de Cubierta</option>
                  <option value="Diagramación y Armada">Diagramación y Armada</option>
                  <option value="Impresión Tiraje / POD">Impresión Tiraje / POD</option>
                  <option value="Registro ISBN y DOI">Registro ISBN (Cámara del Libro) y DOI</option>
                </select>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <input className="form-input" placeholder="Proveedor" value={quoteForm.supplierName} onChange={(e) => setQuoteForm({ ...quoteForm, supplierName: e.target.value })} />
                  <input className="form-input" placeholder="N.º OC DataWave" value={quoteForm.purchaseOrderRef} onChange={(e) => setQuoteForm({ ...quoteForm, purchaseOrderRef: e.target.value })} />
                </div>
                <input type="number" className="form-input" placeholder="Valor en COP *" value={quoteForm.amount} onChange={(e) => setQuoteForm({ ...quoteForm, amount: e.target.value })} />
                <button
                  type="button"
                  disabled={saving || !quoteForm.amount}
                  onClick={async () => {
                    const ok = await postAction({ action: 'add_cost_quote', ...quoteForm }, 'Rubro de costo sumado a la obra.');
                    if (ok) setQuoteForm({ ...quoteForm, amount: '', purchaseOrderRef: '' });
                  }}
                  className="btn btn-primary btn-sm"
                >
                  Registrar Costo en Obra
                </button>
              </div>
            )}
          </div>

          {/* Kardex de Tiraje Impreso, Depósito Legal, Autores y Ferias */}
          <div>
            <h4 style={{ margin: '0 0 8px', fontSize: '14px', fontWeight: 800 }}>
              📦 Kardex de Ejemplares Impresos, Ley y Ferias (`FILSAI` / `FILBo`)
            </h4>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px', marginBottom: '12px', fontSize: '11.5px' }}>
              <div style={{ padding: '8px 10px', borderRadius: '8px', background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                <div style={{ color: '#64748B' }}>Tiraje + Entradas</div>
                <div style={{ fontWeight: 900, fontSize: '15px' }}>{inv.basePrintRun + inv.entriesExtra} ej.</div>
              </div>
              <div style={{ padding: '8px 10px', borderRadius: '8px', background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                <div style={{ color: '#64748B' }}>Entregas / Ferias</div>
                <div style={{ fontWeight: 900, fontSize: '15px', color: '#1D4ED8' }}>{inv.exitsTotal} ej.</div>
              </div>
              <div style={{ padding: '8px 10px', borderRadius: '8px', background: '#ECFDF5', border: '1px solid #A7F3D0' }}>
                <div style={{ color: '#065F46' }}>Saldo en Bodega</div>
                <div style={{ fontWeight: 900, fontSize: '15px', color: '#09843B' }}>{inv.currentStock} ej.</div>
              </div>
            </div>

            {inv.movements.length > 0 && (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11.5px', marginBottom: '12px' }}>
                <thead>
                  <tr style={{ background: '#F8FAFC', borderBottom: '1px solid #E2E8F0', textAlign: 'left' }}>
                    <th style={{ padding: '6px' }}>Fecha</th>
                    <th style={{ padding: '6px' }}>Destino / Evento</th>
                    <th style={{ padding: '6px', textAlign: 'right' }}>Cant.</th>
                  </tr>
                </thead>
                <tbody>
                  {inv.movements.map((m: any) => (
                    <tr key={m.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                      <td style={{ padding: '6px' }}>{m.movement_date}</td>
                      <td style={{ padding: '6px', fontWeight: 700 }}>
                        {m.movement_type} {m.recipient_or_event ? `· ${m.recipient_or_event}` : ''}
                      </td>
                      <td style={{ padding: '6px', textAlign: 'right', fontWeight: 800, color: m.direction === 'entrada' ? '#09843B' : '#B45309' }}>
                        {m.direction === 'entrada' ? `+${m.quantity}` : `-${m.quantity}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {canEdit && (
              <div style={{ display: 'grid', gap: '8px', padding: '12px', borderRadius: '10px', background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                <div style={{ fontSize: '12px', fontWeight: 800 }}>+ Registrar Movimiento de Ejemplares</div>
                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '8px' }}>
                  <select className="form-input" value={kardexForm.movementType} onChange={(e) => {
                    const mt = e.target.value;
                    setKardexForm({
                      ...kardexForm,
                      movementType: mt,
                      direction: mt === 'tiraje_inicial' || mt === 'reimpresion' ? 'entrada' : 'salida',
                    });
                  }}>
                    <option value="deposito_legal_bn">Salida: Depósito Legal (Biblioteca Nacional)</option>
                    <option value="biblioteca_unisimon">Salida: Sistema Bibliotecas Unisimón</option>
                    <option value="entrega_autores">Salida: Ejemplares Reglamentarios Autores</option>
                    <option value="feria_filsai">Salida: Feria FILSAI San Andrés</option>
                    <option value="feria_filbo">Salida: Feria Internacional del Libro FILBo</option>
                    <option value="canje_academico">Salida: Canje Interbibliotecario / Cortesía</option>
                    <option value="tiraje_inicial">Entrada: Recepción Tiraje Impreso</option>
                    <option value="reimpresion">Entrada: Reimpresión Bajo Demanda (POD)</option>
                  </select>
                  <input type="number" className="form-input" placeholder="Cant." value={kardexForm.quantity} onChange={(e) => setKardexForm({ ...kardexForm, quantity: e.target.value })} />
                </div>
                <input className="form-input" placeholder="Destinatario / Acta / Stand de feria" value={kardexForm.recipientOrEvent} onChange={(e) => setKardexForm({ ...kardexForm, recipientOrEvent: e.target.value })} />
                <button
                  type="button"
                  disabled={saving || !kardexForm.quantity}
                  onClick={async () => {
                    const ok = await postAction({ action: 'add_inventory_movement', ...kardexForm }, 'Movimiento registrado en Kardex de ejemplares.');
                    if (ok) setKardexForm({ ...kardexForm, recipientOrEvent: '' });
                  }}
                  className="btn btn-primary btn-sm"
                >
                  Registrar en Kardex
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
