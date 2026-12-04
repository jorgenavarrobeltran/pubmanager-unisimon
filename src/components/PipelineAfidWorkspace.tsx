'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import * as XLSX from 'xlsx';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import {
  ShieldAlert,
  CheckCircle2,
  RefreshCw,
  ExternalLink,
  Copy,
  Clock,
  TrendingUp,
  Layers,
  Award,
  Search,
  Save,
  X,
  Mail,
  Building2,
  AlertTriangle,
  FileSpreadsheet,
} from 'lucide-react';
import { OFFICIAL_UNISIMON_FACULTIES } from '@/lib/unisimonFaculties';

interface Props {
  initialSubTab?: 'funnel' | 'afid' | 'watchlist';
  onDataMutated?: () => void;
}

const RECOVERY_STATUS_META: Record<
  string,
  { label: string; bg: string; color: string; border: string }
> = {
  DETECTADO_SIN_AFID: {
    label: 'Detectado sin AF-ID',
    bg: '#FEF2F2',
    color: '#991B1B',
    border: '#FECACA',
  },
  NOTIFICADO_AUTOR: {
    label: 'Notificado al Autor',
    bg: '#FFFBEB',
    color: '#92400E',
    border: '#FDE68A',
  },
  RADICADO_ELSEVIER: {
    label: 'Radicado en Elsevier',
    bg: '#EFF6FF',
    color: '#1E40AF',
    border: '#BFDBFE',
  },
  RECUPERADO_VERIFICADO: {
    label: 'AF-ID Recuperado ✓',
    bg: '#ECFDF5',
    color: '#065F46',
    border: '#A7F3D0',
  },
  DESCARTADO_EXTERNO: {
    label: 'No aplica / Externo',
    bg: '#F1F5F9',
    color: '#475569',
    border: '#CBD5E1',
  },
};

const fmtCOP = (n: number) =>
  new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(n || 0);

const fmtCompactCOP = (n: number) => {
  const val = Number(n || 0);
  if (val >= 1_000_000_000) return `$ ${(val / 1_000_000_000).toFixed(2)} mil M`;
  if (val >= 1_000_000) return `$ ${(val / 1_000_000).toFixed(2)} M`;
  return fmtCOP(val);
};

const pctStr = (part: number, total: number) =>
  total > 0 ? `${((part / total) * 100).toFixed(1)}%` : '0.0%';

export default function PipelineAfidWorkspace({ initialSubTab = 'funnel', onDataMutated }: Props) {
  const [subTab, setSubTab] = useState<'funnel' | 'afid' | 'watchlist'>(initialSubTab);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  // Filters (Shared & Sub-Tab Specific)
  const [facFilter, setFacFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [afidDiagFilter, setAfidDiagFilter] = useState<
    'all' | 'HOMONIMIA_CARACAS' | 'AFID_TEMPORAL' | 'MDPI_XML' | 'PERFIL_DESVIADO' | 'PERFIL_OK'
  >('all');
  const [afidCampusFilter, setAfidCampusFilter] = useState<'all' | 'Barranquilla' | 'Cúcuta'>('all');
  const [afidQuartileFilter, setAfidQuartileFilter] = useState<string>('all');
  const [afidAuthorFilter, setAfidAuthorFilter] = useState<string>('all');

  const [watchJournalStatusFilter, setWatchJournalStatusFilter] = useState<
    'all' | 'DESCONTINUADA_SCOPUS' | 'VIGENTE_SCOPUS' | 'OTRAS'
  >('all');
  const [watchForensicFilter, setWatchForensicFilter] = useState<string>('all');
  const [watchYearFilter, setWatchYearFilter] = useState<string>('all');
  const [watchJournalKeyFilter, setWatchJournalKeyFilter] = useState<string>('all');
  const [watchViewMode, setWatchViewMode] = useState<'articles' | 'journals'>('articles');
  const [search, setSearch] = useState('');

  // Editing state per recovery row
  const [drafts, setDrafts] = useState<Record<string, { status: string; ticket: string; notes: string }>>({});
  const [busyRowId, setBusyRowId] = useState<string | null>(null);
  const [templateModalItem, setTemplateModalItem] = useState<any | null>(null);

  const loadPipeline = useCallback(async (forceRefresh = false) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/pipeline-afid${forceRefresh ? '?refresh=1' : ''}`, { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        setData(json);
        const initDrafts: Record<string, { status: string; ticket: string; notes: string }> = {};
        for (const r of json.afidRecoveries || []) {
          initDrafts[r.id] = {
            status: r.recovery_status || 'DETECTADO_SIN_AFID',
            ticket: r.elsevier_ticket_code || '',
            notes: r.notes || '',
          };
        }
        setDrafts(initDrafts);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPipeline(false);
  }, [loadPipeline]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(t);
  }, [toast]);

  const afidAnalytics = useMemo(() => {
    const all: any[] = data?.afidRecoveries || [];
    const totalCOP = all.reduce((s, r) => s + Number(r.paid_cop || 0), 0);
    const totalCites = all.reduce((s, r) => s + Number(r.citations || 0), 0);

    const sumSlice = (items: any[]) => ({
      count: items.length,
      cop: items.reduce((s, r) => s + Number(r.paid_cop || 0), 0),
      cites: items.reduce((s, r) => s + Number(r.citations || 0), 0),
    });

    const homonimia = all.filter((r) => r.scopus_afid_audit?.issueType === 'HOMONIMIA_USB_VENEZUELA');
    const temporal = all.filter((r) => r.scopus_afid_audit?.issueType !== 'HOMONIMIA_USB_VENEZUELA');
    const mdpi = all.filter(
      (r) =>
        Boolean(r.isMdpi) ||
        String(r.scopus_doi || '')
          .replace(/^https?:\/\/doi\.org\//i, '')
          .toLowerCase()
          .startsWith('10.3390/')
    );
    const isProfOk = (r: any) => {
      const p = String(r.scopus_afid_audit?.authorCurrentProfileAffiliation || '');
      return p.includes('60106970') || p.includes('60112687');
    };
    const perfilOk = all.filter(isProfOk);
    const perfilDesviado = all.filter((r) => !isProfOk(r));

    const bq = all.filter((r) => r.campus !== 'Cúcuta');
    const cuc = all.filter((r) => r.campus === 'Cúcuta');

    const q1 = all.filter((r) => r.quartile === 'Q1');
    const q2 = all.filter((r) => r.quartile === 'Q2');
    const qOther = all.filter((r) => r.quartile !== 'Q1' && r.quartile !== 'Q2');

    const byFacMap = new Map<string, { faculty: string; count: number; cop: number; cites: number }>();
    const byAuthMap = new Map<
      string,
      { author: string; count: number; cop: number; cites: number; profileDeviated: boolean; auid: string | null }
    >();

    for (const r of all) {
      const fn = r.faculty_name || 'Sin facultad';
      const curF = byFacMap.get(fn) || { faculty: fn, count: 0, cop: 0, cites: 0 };
      curF.count += 1;
      curF.cop += Number(r.paid_cop || 0);
      curF.cites += Number(r.citations || 0);
      byFacMap.set(fn, curF);

      const an = r.author_name || 'Sin autor';
      const curA = byAuthMap.get(an) || {
        author: an,
        count: 0,
        cop: 0,
        cites: 0,
        profileDeviated: !isProfOk(r),
        auid: r.scopus_afid_audit?.scopusAuthorId || r.scopus_author_id || null,
      };
      curA.count += 1;
      curA.cop += Number(r.paid_cop || 0);
      curA.cites += Number(r.citations || 0);
      if (!isProfOk(r)) curA.profileDeviated = true;
      byAuthMap.set(an, curA);
    }

    return {
      totalCount: all.length,
      totalCOP,
      totalCites,
      avgCOP: all.length > 0 ? Math.round(totalCOP / all.length) : 0,
      q1q2Pct: pctStr(q1.length + q2.length, all.length),
      homonimia: sumSlice(homonimia),
      temporal: sumSlice(temporal),
      mdpi: sumSlice(mdpi),
      perfilOk: sumSlice(perfilOk),
      perfilDesviado: sumSlice(perfilDesviado),
      bq: sumSlice(bq),
      cuc: sumSlice(cuc),
      q1: sumSlice(q1),
      q2: sumSlice(q2),
      qOther: sumSlice(qOther),
      byFaculty: Array.from(byFacMap.values()).sort((a, b) => b.cop - a.cop),
      topAuthors: Array.from(byAuthMap.values()).sort((a, b) => b.cop - a.cop || b.cites - a.cites),
    };
  }, [data]);

  const watchAnalytics = useMemo(() => {
    const all: any[] = data?.pendingScopusWatchlist || [];
    const journals: any[] = data?.pendingJournalSummary || [];
    const totalCOP = all.reduce((s, p) => s + Number(p.paidCOP || 0), 0);

    const sumW = (items: any[]) => ({
      count: items.length,
      cop: items.reduce((s, p) => s + Number(p.paidCOP || 0), 0),
    });

    const buckets: Record<string, { count: number; cop: number }> = {
      TRANSITO_RECIENTE: sumW(all.filter((p) => p.forensicBucket === 'TRANSITO_RECIENTE')),
      OPEN_PEER_REVIEW: sumW(all.filter((p) => p.forensicBucket === 'OPEN_PEER_REVIEW')),
      REZAGADO_VIGENTE: sumW(all.filter((p) => p.forensicBucket === 'REZAGADO_VIGENTE')),
      ALERTA_CLONACION: sumW(all.filter((p) => p.forensicBucket === 'ALERTA_CLONACION')),
      DESCONTINUADA_ANTES_CORTE: sumW(all.filter((p) => p.forensicBucket === 'DESCONTINUADA_ANTES_CORTE')),
      DESCONTINUADA_TRAS_CORTE: sumW(all.filter((p) => p.forensicBucket === 'DESCONTINUADA_TRAS_CORTE')),
      NO_SCOPUS_O_LIBRO: sumW(all.filter((p) => p.forensicBucket === 'NO_SCOPUS_O_LIBRO')),
    };

    const facMap = new Map<
      string,
      { faculty: string; total: number; cop: number; vigCount: number; vigCOP: number; discCount: number; discCOP: number }
    >();
    const yrMap = new Map<
      number,
      { year: number; total: number; cop: number; vigCount: number; vigCOP: number; discCount: number; discCOP: number }
    >();

    for (const p of all) {
      const fn = p.faculty || 'Sin facultad';
      const cf = facMap.get(fn) || { faculty: fn, total: 0, cop: 0, vigCount: 0, vigCOP: 0, discCount: 0, discCOP: 0 };
      cf.total += 1;
      cf.cop += Number(p.paidCOP || 0);
      if (p.journalAudit?.status === 'VIGENTE_SCOPUS') {
        cf.vigCount += 1;
        cf.vigCOP += Number(p.paidCOP || 0);
      } else if (p.journalAudit?.status === 'DESCONTINUADA_SCOPUS') {
        cf.discCount += 1;
        cf.discCOP += Number(p.paidCOP || 0);
      }
      facMap.set(fn, cf);

      const yr = Number(p.year || 0);
      if (yr > 0) {
        const cy = yrMap.get(yr) || { year: yr, total: 0, cop: 0, vigCount: 0, vigCOP: 0, discCount: 0, discCOP: 0 };
        cy.total += 1;
        cy.cop += Number(p.paidCOP || 0);
        if (p.journalAudit?.status === 'VIGENTE_SCOPUS') {
          cy.vigCount += 1;
          cy.vigCOP += Number(p.paidCOP || 0);
        } else if (p.journalAudit?.status === 'DESCONTINUADA_SCOPUS') {
          cy.discCount += 1;
          cy.discCOP += Number(p.paidCOP || 0);
        }
        yrMap.set(yr, cy);
      }
    }

    const topJournalsByCOP = [...journals].sort((a, b) => b.totalCOP - a.totalCOP).slice(0, 7);

    return {
      totalCount: all.length,
      totalCOP,
      totalSources: journals.length,
      buckets,
      byFaculty: Array.from(facMap.values()).sort((a, b) => b.cop - a.cop),
      byYear: Array.from(yrMap.values()).sort((a, b) => b.year - a.year),
      topJournalsByCOP,
    };
  }, [data]);

  const filteredRecoveries = useMemo(() => {
    const list: any[] = data?.afidRecoveries || [];
    const q = search.toLowerCase().trim();
    return list.filter((r) => {
      if (facFilter !== 'all' && r.faculty_name !== facFilter) return false;
      if (statusFilter !== 'all' && r.recovery_status !== statusFilter) return false;
      if (afidCampusFilter !== 'all') {
        const rCampus = r.campus === 'Cúcuta' ? 'Cúcuta' : 'Barranquilla';
        if (rCampus !== afidCampusFilter) return false;
      }
      if (afidQuartileFilter !== 'all') {
        if (afidQuartileFilter === 'OTROS') {
          if (r.quartile === 'Q1' || r.quartile === 'Q2') return false;
        } else if (r.quartile !== afidQuartileFilter) {
          return false;
        }
      }
      if (afidAuthorFilter !== 'all' && r.author_name !== afidAuthorFilter) return false;
      if (afidDiagFilter !== 'all') {
        const isHom = r.scopus_afid_audit?.issueType === 'HOMONIMIA_USB_VENEZUELA';
        const isMdpi =
          Boolean(r.isMdpi) ||
          String(r.scopus_doi || '')
            .replace(/^https?:\/\/doi\.org\//i, '')
            .toLowerCase()
            .startsWith('10.3390/');
        const profStr = String(r.scopus_afid_audit?.authorCurrentProfileAffiliation || '');
        const profOk = profStr.includes('60106970') || profStr.includes('60112687');

        if (afidDiagFilter === 'HOMONIMIA_CARACAS' && !isHom) return false;
        if (afidDiagFilter === 'AFID_TEMPORAL' && isHom) return false;
        if (afidDiagFilter === 'MDPI_XML' && !isMdpi) return false;
        if (afidDiagFilter === 'PERFIL_OK' && !profOk) return false;
        if (afidDiagFilter === 'PERFIL_DESVIADO' && profOk) return false;
      }
      if (q) {
        const audit = r.scopus_afid_audit || {};
        const hay = `${r.title} ${r.author_name} ${r.journal || ''} ${r.scopus_eid || ''} ${r.scopus_doi || ''} ${audit.articleIndexedAffiliation || ''} ${audit.authorCurrentProfileAffiliation || ''} ${audit.scopusAuthorId || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, facFilter, statusFilter, afidCampusFilter, afidQuartileFilter, afidAuthorFilter, afidDiagFilter, search]);

  const filteredWatchlist = useMemo(() => {
    const list: any[] = data?.pendingScopusWatchlist || [];
    const q = search.toLowerCase().trim();
    return list.filter((p) => {
      if (facFilter !== 'all' && p.faculty !== facFilter) return false;
      if (watchYearFilter !== 'all' && String(p.year) !== watchYearFilter) return false;
      if (watchForensicFilter !== 'all' && p.forensicBucket !== watchForensicFilter) return false;
      if (watchJournalKeyFilter !== 'all') {
        const pKey = p.journalAudit?.sourceId || p.journalAudit?.officialTitle || String(p.journal || 'Sin revista').trim();
        if (pKey !== watchJournalKeyFilter) return false;
      }
      const jStatus = p.journalAudit?.status || 'SIN_VERIFICAR';
      if (watchJournalStatusFilter === 'DESCONTINUADA_SCOPUS' && jStatus !== 'DESCONTINUADA_SCOPUS') return false;
      if (watchJournalStatusFilter === 'VIGENTE_SCOPUS' && jStatus !== 'VIGENTE_SCOPUS') return false;
      if (watchJournalStatusFilter === 'OTRAS' && (jStatus === 'DESCONTINUADA_SCOPUS' || jStatus === 'VIGENTE_SCOPUS')) return false;
      if (q) {
        const hay = `${p.title} ${p.authorName} ${p.journal || ''} ${p.issn || ''} ${p.journalAudit?.officialTitle || ''} ${p.journalAudit?.discontinuedDateLabel || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, facFilter, watchYearFilter, watchForensicFilter, watchJournalKeyFilter, watchJournalStatusFilter, search]);

  const filteredJournalSummary = useMemo(() => {
    const list: any[] = data?.pendingJournalSummary || [];
    const q = search.toLowerCase().trim();
    return list.filter((j) => {
      if (watchJournalKeyFilter !== 'all' && j.key !== watchJournalKeyFilter) return false;
      if (facFilter !== 'all' && Array.isArray(j.faculties) && !j.faculties.includes(facFilter)) return false;
      if (watchYearFilter !== 'all' && Array.isArray(j.years) && !j.years.includes(Number(watchYearFilter))) return false;
      if (watchForensicFilter !== 'all' && Array.isArray(j.forensicBuckets) && !j.forensicBuckets.includes(watchForensicFilter)) return false;
      if (watchJournalStatusFilter === 'DESCONTINUADA_SCOPUS' && j.status !== 'DESCONTINUADA_SCOPUS') return false;
      if (watchJournalStatusFilter === 'VIGENTE_SCOPUS' && j.status !== 'VIGENTE_SCOPUS') return false;
      if (watchJournalStatusFilter === 'OTRAS' && (j.status === 'DESCONTINUADA_SCOPUS' || j.status === 'VIGENTE_SCOPUS')) return false;
      if (q) {
        const hay = `${j.officialTitle} ${(j.issns || []).join(' ')} ${j.publisher || ''} ${j.discontinuedDateLabel || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, watchJournalKeyFilter, facFilter, watchYearFilter, watchForensicFilter, watchJournalStatusFilter, search]);

  const handleExportAfidExcel = () => {
    const wb = XLSX.utils.book_new();
    const rows = filteredRecoveries.map((r: any, i: number) => ({
      N: i + 1,
      Anio: r.year,
      Docente: r.author_name,
      AU_ID_Scopus: r.scopus_afid_audit?.scopusAuthorId || r.scopus_author_id || '',
      Facultad: r.faculty_name,
      Sede_Objetivo: r.campus,
      AFID_Objetivo_Unisimon: r.target_afid,
      Titulo_Articulo: r.title,
      Revista: r.journal || '',
      Cuartil: r.quartile || '',
      EID_Scopus: r.scopus_eid || '',
      DOI: r.scopus_doi || '',
      Causa_Raiz:
        r.scopus_afid_audit?.issueType === 'HOMONIMIA_USB_VENEZUELA'
          ? 'Homonimia Elsevier -> USB Caracas (60026438)'
          : 'AF-ID Temporal / Variante en Manuscrito',
      Filiacion_Indexada_En_Articulo_Scopus: r.scopus_afid_audit?.articleIndexedAffiliation || '',
      Texto_Literal_PDF_Scopus: r.scopus_afid_audit?.articleRawAffiliationText || '',
      Filiacion_Actual_Perfil_AUID: r.scopus_afid_audit?.authorCurrentProfileAffiliation || '',
      APC_Pagado_COP: r.paid_cop,
      Citaciones_Scopus: r.citations,
      Estado_Gestion: RECOVERY_STATUS_META[r.recovery_status]?.label || r.recovery_status,
      Ticket_Elsevier: r.elsevier_ticket_code || '',
      Notas: r.notes || '',
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Recuperacion_AFID_Scopus');
    XLSX.writeFile(wb, `Auditoria_Recuperacion_AFID_Scopus_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const handleExportWatchlistExcel = () => {
    const wb = XLSX.utils.book_new();
    const journalRows = (data?.pendingJournalSummary || []).map((j: any, i: number) => ({
      N: i + 1,
      Revista_Oficial_Scopus: j.officialTitle,
      Editorial: j.publisher || 'N/D',
      ISSN: (j.issns || []).join(', '),
      Estado_Scopus:
        j.status === 'DESCONTINUADA_SCOPUS'
          ? 'DESCONTINUADA EN SCOPUS'
          : j.status === 'VIGENTE_SCOPUS'
            ? 'VIGENTE EN SCOPUS'
            : j.status === 'CAPITULO_LIBRO'
              ? 'CAPÍTULO DE LIBRO'
              : 'NO INDEXADA EN SCOPUS',
      Fecha_Corte_o_Ultima_Indexacion: j.discontinuedDateLabel || j.latestScopusDocDate || 'Vigente',
      CiteScore_Actual: j.citeScoreCurrent || '—',
      CiteScore_Tracker_2026: j.citeScoreTracker || 'Sin Tracker (cerrada)',
      Articulos_APC_Pendientes: j.articlesCount,
      Valor_Pagado_COP: j.totalCOP,
      Anios_Pago: (j.years || []).join(', '),
      Observacion_Editorial: j.hijackAlert || j.statusReason || '',
      URL_Fuente_Scopus: j.scopusSourceUrl || '',
    }));

    const articleRows = filteredWatchlist.map((p: any, i: number) => ({
      N: i + 1,
      Anio_Pago: p.year,
      Fecha_Pago: p.paidDate || '',
      Investigador: p.authorName,
      Facultad: p.faculty,
      Articulo: p.title,
      Revista_Registrada: p.journal || '',
      Revista_Oficial_Scopus: p.journalAudit?.officialTitle || p.journal || '',
      ISSN: (p.journalAudit?.issns || []).join(', ') || p.issn || '',
      Estado_Scopus:
        p.journalAudit?.status === 'DESCONTINUADA_SCOPUS'
          ? 'DESCONTINUADA EN SCOPUS'
          : p.journalAudit?.status === 'VIGENTE_SCOPUS'
            ? 'VIGENTE EN SCOPUS'
            : p.journalAudit?.status === 'CAPITULO_LIBRO'
              ? 'CAPÍTULO DE LIBRO'
              : 'NO INDEXADA EN SCOPUS',
      Fecha_Corte_o_Vigencia:
        p.journalAudit?.status === 'DESCONTINUADA_SCOPUS'
          ? p.journalAudit?.discontinuedDateLabel || ''
          : p.journalAudit?.status === 'VIGENTE_SCOPUS'
            ? `CiteScore Tracker ${p.journalAudit?.citeScoreTrackerYear || 2026}: ${p.journalAudit?.citeScoreTracker}`
            : p.journalAudit?.statusReason || '',
      Diagnostico_Forense:
        p.forensicBucket === 'TRANSITO_RECIENTE'
          ? 'En tránsito reciente (2025-2026 en fuente activa)'
          : p.forensicBucket === 'OPEN_PEER_REVIEW'
            ? 'En revisión abierta (F1000Research)'
            : p.forensicBucket === 'REZAGADO_VIGENTE'
              ? 'Rezagado <=2024 en revista activa (validar DOI/título)'
              : p.forensicBucket === 'ALERTA_CLONACION'
                ? 'Alerta de portal clonado histórico'
                : p.forensicBucket === 'DESCONTINUADA_ANTES_CORTE'
                  ? 'Pagado ANTES del corte Scopus (reclamable si salió publicado)'
                  : p.forensicBucket === 'DESCONTINUADA_TRAS_CORTE'
                    ? 'Pagado DESPUÉS del corte Scopus (cerrada al pagar)'
                    : 'No indexada / Capítulo de libro',
      Alerta_Clonacion: p.journalAudit?.hijackAlert || '',
      Cuartil_Pago: p.quartile,
      Valor_Pagado_COP: p.paidCOP,
    }));

    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(journalRows), 'Resumen_Revistas_Scopus');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(articleRows), 'Articulos_Pendientes_APC');
    XLSX.writeFile(wb, `Auditoria_APC_Pendientes_Scopus_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const handleSaveRow = async (id: string) => {
    const d = drafts[id];
    if (!d) return;
    setBusyRowId(id);
    try {
      const res = await fetch('/api/pipeline-afid', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_recovery',
          id,
          recovery_status: d.status,
          elsevier_ticket_code: d.ticket,
          notes: d.notes,
        }),
      });
      if (res.ok) {
        setToast('Gestión de recuperación AF-ID actualizada en PostgreSQL.');
        await loadPipeline();
        onDataMutated?.();
      }
    } finally {
      setBusyRowId(null);
    }
  };

  const handleVerifyLiveScopus = async (id: string) => {
    setBusyRowId(id);
    try {
      const res = await fetch('/api/pipeline-afid', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify_live_scopus', id }),
      });
      const json = await res.json();
      setToast(json.message || 'Verificación completada.');
      if (json.verifiedInScopus) {
        await loadPipeline();
        onDataMutated?.();
      }
    } finally {
      setBusyRowId(null);
    }
  };

  const buildElsevierTicketText = (item: any) => {
    const city = item.campus === 'Cúcuta' ? 'Cúcuta' : 'Barranquilla';
    const audit = item.scopus_afid_audit || {};
    const wrongAffLine = audit.articleIndexedAffiliation
      ? `\n- Currently Assigned Incorrect Affiliation in Scopus: ${audit.articleIndexedAffiliation}`
      : '';
    const auIdLine = audit.scopusAuthorId || item.scopus_author_id
      ? `\n- Scopus Author ID (AU-ID): ${audit.scopusAuthorId || item.scopus_author_id}`
      : '';
    return `Subject: Affiliation Correction Request — Reassign Institutional AF-ID to ${item.target_afid} (Colombia)

Dear Scopus Author & Affiliation Support Team,

We kindly request correcting the institutional affiliation of the following indexed publication, which was authored by a faculty member of Universidad Simón Bolívar (${city}, Colombia) and funded by our institutional APC program:${wrongAffLine}

- Article Title: ${item.title}
- Journal: ${item.journal || 'N/A'}
- Publication Year: ${item.year}
- Scopus EID: ${item.scopus_eid || 'N/A'}
- DOI: ${item.scopus_doi || 'N/A'}
- Unisimón Author: ${item.author_name}${auIdLine}
- Correct Official Institution Name: Universidad Simón Bolívar, ${city}, Colombia
- Target Scopus Affiliation ID (AF-ID): ${item.target_afid}

Thank you very much for your support in updating the institutional affiliation metadata.

Sincerely,
Departamento de Publicaciones — Universidad Simón Bolívar (Colombia)`;
  };

  const buildAuthorEmailText = (item: any) => {
    const city = item.campus === 'Cúcuta' ? 'Cúcuta' : 'Barranquilla';
    return `Asunto: Solicitud prioritaria de vinculación de afiliación institucional en Scopus (${item.scopus_eid || item.journal})

Estimado(a) profesor(a) ${item.author_name}:

Desde el Departamento de Publicaciones identificamos que su artículo financiado institucionalmente con apoyo APC ya se encuentra indexado en Scopus, pero aún no registra el identificador de afiliación institucional (AF-ID) de la Universidad Simón Bolívar:

• Título: ${item.title}
• Revista: ${item.journal || 'N/D'} (${item.year})
• EID Scopus: ${item.scopus_eid || 'N/D'} ${item.scopus_doi ? `· DOI: ${item.scopus_doi}` : ''}
• Afiliación oficial requerida: Universidad Simón Bolívar, ${city}, Colombia (Scopus AF-ID: ${item.target_afid})

Le agradecemos gestionar la vinculación desde su perfil en el Scopus Author Feedback Wizard (https://service.elsevier.com/app/contact/supporthub/scopuscontent/) o responder a este mensaje con el número de caso asignado por Elsevier para nuestro seguimiento institucional.

Cordialmente,
Departamento de Publicaciones
Universidad Simón Bolívar`;
  };

  if (loading && !data) {
    return (
      <div style={{ background: 'white', borderRadius: '18px', border: '1px solid #E2E8F0', padding: '44px', textAlign: 'center', color: '#64748B' }}>
        Cargando Tubería Relacional De Borrador a Scopus y Centro AF-ID...
      </div>
    );
  }

  const f = data?.funnel || {};
  const apcPort = data?.apcPortfolio || {};
  const canEdit = Boolean(data?.canEdit);

  const hasActiveAfidFilters =
    facFilter !== 'all' ||
    statusFilter !== 'all' ||
    afidDiagFilter !== 'all' ||
    afidCampusFilter !== 'all' ||
    afidQuartileFilter !== 'all' ||
    afidAuthorFilter !== 'all' ||
    Boolean(search.trim());

  const resetAfidFilters = () => {
    setFacFilter('all');
    setStatusFilter('all');
    setAfidDiagFilter('all');
    setAfidCampusFilter('all');
    setAfidQuartileFilter('all');
    setAfidAuthorFilter('all');
    setSearch('');
  };

  const hasActiveWatchFilters =
    facFilter !== 'all' ||
    watchJournalStatusFilter !== 'all' ||
    watchForensicFilter !== 'all' ||
    watchYearFilter !== 'all' ||
    watchJournalKeyFilter !== 'all' ||
    Boolean(search.trim());

  const resetWatchFilters = () => {
    setFacFilter('all');
    setWatchJournalStatusFilter('all');
    setWatchForensicFilter('all');
    setWatchYearFilter('all');
    setWatchJournalKeyFilter('all');
    setSearch('');
  };

  const filteredRecoveriesCOP = filteredRecoveries.reduce((s: number, r: any) => s + Number(r.paid_cop || 0), 0);
  const filteredRecoveriesCites = filteredRecoveries.reduce((s: number, r: any) => s + Number(r.citations || 0), 0);
  const filteredWatchlistCOP = filteredWatchlist.reduce((s: number, p: any) => s + Number(p.paidCOP || 0), 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      {toast && (
        <div
          style={{
            position: 'fixed',
            bottom: '24px',
            right: '24px',
            zIndex: 1300,
            padding: '13px 18px',
            borderRadius: '12px',
            background: '#064E24',
            color: 'white',
            fontSize: '13px',
            fontWeight: 800,
            boxShadow: '0 10px 28px rgba(6,78,36,0.35)',
          }}
        >
          ✓ {toast}
        </div>
      )}

      {/* Sub-navigation bar */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '10px',
          background: 'white',
          padding: '12px 16px',
          borderRadius: '16px',
          border: '1px solid #E2E8F0',
        }}
      >
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setSubTab('funnel')}
            style={{
              padding: '9px 15px',
              borderRadius: '10px',
              border: subTab === 'funnel' ? '2px solid #09843B' : '1px solid #E2E8F0',
              background: subTab === 'funnel' ? '#ECFDF5' : '#F8FAFC',
              color: subTab === 'funnel' ? '#064E24' : '#475569',
              fontSize: '12.5px',
              fontWeight: 800,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <Layers size={15} /> 1. Embudo Borrador → Scopus ({f.totalUnifiedDossiers || 0})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('afid')}
            style={{
              padding: '9px 15px',
              borderRadius: '10px',
              border: subTab === 'afid' ? '2px solid #DC2626' : '1px solid #FECACA',
              background: subTab === 'afid' ? '#FEF2F2' : '#FFF5F5',
              color: '#991B1B',
              fontSize: '12.5px',
              fontWeight: 800,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <ShieldAlert size={15} /> 2. Recuperación AF-ID Scopus ({f.missingAfidActiveCount || 0} activos · {fmtCOP(f.atRiskCOP || 0)})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('watchlist')}
            style={{
              padding: '9px 15px',
              borderRadius: '10px',
              border: subTab === 'watchlist' ? '2px solid #D97706' : '1px solid #FDE68A',
              background: subTab === 'watchlist' ? '#FFFBEB' : '#FEFCE8',
              color: '#92400E',
              fontSize: '12.5px',
              fontWeight: 800,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <Clock size={15} /> 3. Financiados APC Pendientes de Scopus ({f.pendingScopusCount || 0})
          </button>
        </div>

        <button
          type="button"
          onClick={() => void loadPipeline(true)}
          style={{
            padding: '8px 13px',
            borderRadius: '10px',
            border: '1px solid #CBD5E1',
            background: 'white',
            color: '#334155',
            fontSize: '12px',
            fontWeight: 700,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
          }}
        >
          <RefreshCw size={14} /> Actualizar en Vivo
        </button>
      </div>

      {/* ==================== CONCILIACIÓN FINANCIERA INTEGRAL BOLSA APC (PESTAÑAS 2 Y 3) ==================== */}
      {(subTab === 'afid' || subTab === 'watchlist') && (apcPort.totalExecutedCount || 0) > 0 && (
        <div
          style={{
            background: 'white',
            borderRadius: '16px',
            border: '1px solid #E2E8F0',
            padding: '16px 18px',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '8px',
              marginBottom: '12px',
            }}
          >
            <div>
              <div style={{ fontSize: '11px', fontWeight: 800, color: '#64748B', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                Conciliación Integral Bolsa APC Ejecutada (2020–2026) · Conjuntos 100% Excluyentes
              </div>
              <div style={{ fontSize: '14.5px', fontWeight: 900, color: '#0F172A', marginTop: '2px' }}>
                {apcPort.totalExecutedCount} pagos ejecutados por {fmtCOP(apcPort.totalExecutedCOP || 0)}
              </div>
            </div>
            <div
              style={{
                padding: '5px 11px',
                borderRadius: '999px',
                background: '#ECFDF5',
                border: '1px solid #A7F3D0',
                color: '#065F46',
                fontSize: '11.5px',
                fontWeight: 800,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
              }}
            >
              <TrendingUp size={13} />
              Al recuperar los {apcPort.missingAfidCount} casos sin AF-ID, la efectividad financiera en Scopus sube de{' '}
              {pctStr(apcPort.consolidatedAfidCOP || 0, apcPort.totalExecutedCOP || 0)} a{' '}
              {pctStr(
                (apcPort.consolidatedAfidCOP || 0) + (apcPort.missingAfidCOP || 0),
                apcPort.totalExecutedCOP || 0
              )}
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(215px, 1fr))',
              gap: '10px',
              marginBottom: '12px',
            }}
          >
            <div
              style={{
                padding: '12px 14px',
                borderRadius: '12px',
                background: '#F0FDF4',
                border: '1px solid #BBF7D0',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '10.5px', fontWeight: 800, color: '#166534', textTransform: 'uppercase' }}>
                  1. Consolidados con AF-ID Unisimón
                </span>
                <CheckCircle2 size={14} color="#16A34A" />
              </div>
              <div style={{ fontSize: '18px', fontWeight: 900, color: '#14532D', marginTop: '4px' }}>
                {apcPort.consolidatedAfidCount}{' '}
                <span style={{ fontSize: '12px', fontWeight: 700 }}>
                  ({pctStr(apcPort.consolidatedAfidCount || 0, apcPort.totalExecutedCount || 0)})
                </span>
              </div>
              <div style={{ fontSize: '11.5px', color: '#166534', fontWeight: 700, marginTop: '2px' }}>
                {fmtCOP(apcPort.consolidatedAfidCOP || 0)} · {pctStr(apcPort.consolidatedAfidCOP || 0, apcPort.totalExecutedCOP || 0)} del capital
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setSubTab('afid');
                resetAfidFilters();
              }}
              style={{
                textAlign: 'left',
                padding: '12px 14px',
                borderRadius: '12px',
                background: subTab === 'afid' ? '#FEF2F2' : '#FFFBFB',
                border: subTab === 'afid' ? '2px solid #DC2626' : '1px solid #FECACA',
                cursor: 'pointer',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '10.5px', fontWeight: 800, color: '#991B1B', textTransform: 'uppercase' }}>
                  2. En Scopus sin AF-ID (Recuperables)
                </span>
                <ShieldAlert size={14} color="#DC2626" />
              </div>
              <div style={{ fontSize: '18px', fontWeight: 900, color: '#7F1D1D', marginTop: '4px' }}>
                {apcPort.missingAfidCount}{' '}
                <span style={{ fontSize: '12px', fontWeight: 700 }}>
                  ({pctStr(apcPort.missingAfidCount || 0, apcPort.totalExecutedCount || 0)}) · {apcPort.missingAfidCitations || 0} citas
                </span>
              </div>
              <div style={{ fontSize: '11.5px', color: '#991B1B', fontWeight: 700, marginTop: '2px' }}>
                {fmtCOP(apcPort.missingAfidCOP || 0)} · {pctStr(apcPort.missingAfidCOP || 0, apcPort.totalExecutedCOP || 0)} del capital
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setSubTab('watchlist');
                resetWatchFilters();
                setWatchJournalStatusFilter('VIGENTE_SCOPUS');
              }}
              style={{
                textAlign: 'left',
                padding: '12px 14px',
                borderRadius: '12px',
                background:
                  subTab === 'watchlist' && watchJournalStatusFilter === 'VIGENTE_SCOPUS' ? '#EFF6FF' : '#F8FAFC',
                border:
                  subTab === 'watchlist' && watchJournalStatusFilter === 'VIGENTE_SCOPUS'
                    ? '2px solid #0284C7'
                    : '1px solid #BAE6FD',
                cursor: 'pointer',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '10.5px', fontWeight: 800, color: '#0369A1', textTransform: 'uppercase' }}>
                  3. Pendientes en Revistas Vigentes
                </span>
                <Clock size={14} color="#0284C7" />
              </div>
              <div style={{ fontSize: '18px', fontWeight: 900, color: '#0C4A6E', marginTop: '4px' }}>
                {apcPort.pendingActiveCount}{' '}
                <span style={{ fontSize: '12px', fontWeight: 700 }}>
                  ({pctStr(apcPort.pendingActiveCount || 0, apcPort.totalExecutedCount || 0)}) · {f.pendingActiveJournalsCount || 0} revistas
                </span>
              </div>
              <div style={{ fontSize: '11.5px', color: '#0369A1', fontWeight: 700, marginTop: '2px' }}>
                {fmtCOP(apcPort.pendingActiveCOP || 0)} · {pctStr(apcPort.pendingActiveCOP || 0, apcPort.totalExecutedCOP || 0)} del capital
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setSubTab('watchlist');
                resetWatchFilters();
                setWatchJournalStatusFilter('DESCONTINUADA_SCOPUS');
              }}
              style={{
                textAlign: 'left',
                padding: '12px 14px',
                borderRadius: '12px',
                background:
                  subTab === 'watchlist' && watchJournalStatusFilter === 'DESCONTINUADA_SCOPUS' ? '#FFF7ED' : '#FAFAFA',
                border:
                  subTab === 'watchlist' && watchJournalStatusFilter === 'DESCONTINUADA_SCOPUS'
                    ? '2px solid #C2410C'
                    : '1px solid #FED7AA',
                cursor: 'pointer',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '10.5px', fontWeight: 800, color: '#9A3412', textTransform: 'uppercase' }}>
                  4. Fuentes Cerradas / No Scopus
                </span>
                <AlertTriangle size={14} color="#EA580C" />
              </div>
              <div style={{ fontSize: '18px', fontWeight: 900, color: '#7C2D12', marginTop: '4px' }}>
                {apcPort.pendingClosedOrNonScopusCount}{' '}
                <span style={{ fontSize: '12px', fontWeight: 700 }}>
                  ({pctStr(apcPort.pendingClosedOrNonScopusCount || 0, apcPort.totalExecutedCount || 0)}) · {f.pendingDiscontinuedJournalsCount || 0} cerradas
                </span>
              </div>
              <div style={{ fontSize: '11.5px', color: '#9A3412', fontWeight: 700, marginTop: '2px' }}>
                {fmtCOP(apcPort.pendingClosedOrNonScopusCOP || 0)} ·{' '}
                {pctStr(apcPort.pendingClosedOrNonScopusCOP || 0, apcPort.totalExecutedCOP || 0)} del capital
              </div>
            </button>
          </div>

          {/* Barra proporcional del capital APC ejecutado */}
          <div
            style={{
              height: '9px',
              borderRadius: '999px',
              overflow: 'hidden',
              display: 'flex',
              background: '#E2E8F0',
            }}
          >
            <div
              style={{
                width: pctStr(apcPort.consolidatedAfidCOP || 0, apcPort.totalExecutedCOP || 1),
                background: '#16A34A',
              }}
              title="Consolidados en Scopus con AF-ID Unisimón"
            />
            <div
              style={{
                width: pctStr(apcPort.missingAfidCOP || 0, apcPort.totalExecutedCOP || 1),
                background: '#DC2626',
              }}
              title="En Scopus sin AF-ID Unisimón (recuperables)"
            />
            <div
              style={{
                width: pctStr(apcPort.pendingActiveCOP || 0, apcPort.totalExecutedCOP || 1),
                background: '#0284C7',
              }}
              title="Pendientes en revistas vigentes Scopus"
            />
            <div
              style={{
                width: pctStr(apcPort.pendingClosedOrNonScopusCOP || 0, apcPort.totalExecutedCOP || 1),
                background: '#EA580C',
              }}
              title="Revistas descontinuadas o no indexadas"
            />
          </div>
        </div>
      )}

      {/* ==================== SUB-TAB 1: EMBUDO DE BORRADOR A SCOPUS ==================== */}
      {subTab === 'funnel' && (
        <>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
              gap: '12px',
            }}
          >
            {[
              {
                step: 'Etapa 1 · Integridad',
                label: 'Similitud Compilatio',
                value: String(f.withSimilarity || 0),
                sub: 'Manuscritos evaluados (meta ≤20%)',
                color: '#2563EB',
              },
              {
                step: 'Etapa 2 · Bilingüismo',
                label: 'Traducción ENAGO',
                value: String(f.withTranslation || 0),
                sub: `${f.multiServiceCount || 0} con ruta multiservicio`,
                color: '#4F46E5',
              },
              {
                step: 'Etapa 3 · Financiación',
                label: 'Apoyo Pago APC',
                value: String(f.withApc || 0),
                sub: `Conversión a Scopus: ${f.apcToScopusConversionPct || 0}%`,
                color: '#09843B',
              },
              {
                step: 'Etapa 4 · Indexación',
                label: 'Publicados en Scopus',
                value: String(f.inScopusCount || 0),
                sub: `${f.q1q2PublishedCount || 0} en Q1/Q2 (${f.q1q2SharePct || 0}%)`,
                color: '#0D9488',
              },
              {
                step: 'Etapa 5 · Visibilidad USB',
                label: 'Scopus con AF-ID Unisimón',
                value: `${f.inScopusWithAfidCount || 0}/${f.inScopusCount || 0}`,
                sub: `${f.missingAfidActiveCount || 0} por recuperar AF-ID (${f.atRiskCitations || 0} citas)`,
                color: '#DC2626',
              },
            ].map((c, idx) => (
              <div
                key={idx}
                style={{
                  background: 'white',
                  borderRadius: '14px',
                  border: '1px solid #E2E8F0',
                  borderTop: `4px solid ${c.color}`,
                  padding: '15px 16px',
                }}
              >
                <div style={{ fontSize: '10.5px', fontWeight: 800, color: c.color, textTransform: 'uppercase' }}>{c.step}</div>
                <div style={{ fontSize: '12px', fontWeight: 700, color: '#475569', marginTop: '2px' }}>{c.label}</div>
                <div style={{ fontSize: '24px', fontWeight: 900, color: '#0F172A', margin: '4px 0' }}>{c.value}</div>
                <div style={{ fontSize: '11px', color: '#64748B' }}>{c.sub}</div>
              </div>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.15fr', gap: '16px' }}>
            {/* Evolución Anual del Embudo */}
            <div style={{ background: 'white', borderRadius: '16px', border: '1px solid #E2E8F0', padding: '18px 20px' }}>
              <h3 style={{ margin: '0 0 4px', fontSize: '15px', fontWeight: 900, color: '#0F172A' }}>
                Evolución Histórica de la Tubería (2020–2026)
              </h3>
              <p style={{ margin: '0 0 14px', fontSize: '12px', color: '#64748B' }}>
                Articulación interanual entre Traducciones ENAGO, Pagos APC e Indexación Efectiva en Scopus.
              </p>
              <div style={{ width: '100%', height: 270 }}>
                <ResponsiveContainer initialDimension={{ width: 520, height: 260 }} minWidth={0}>
                  <BarChart data={data?.byYear || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                    <XAxis dataKey="year" tick={{ fontSize: 12 }} />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="translations" name="Traducciones ENAGO" fill="#6366F1" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="apc" name="Financiados APC" fill="#09843B" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="scopusWithAfid" name="Scopus con AF-ID USB" fill="#0EA5E9" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Matriz por las 6 Facultades Oficiales */}
            <div style={{ background: 'white', borderRadius: '16px', border: '1px solid #E2E8F0', padding: '18px 20px', overflowX: 'auto' }}>
              <h3 style={{ margin: '0 0 4px', fontSize: '15px', fontWeight: 900, color: '#0F172A' }}>
                Conversión a Scopus y Brechas AF-ID por Facultad Oficial
              </h3>
              <p style={{ margin: '0 0 12px', fontSize: '12px', color: '#64748B' }}>
                Efectividad de impacto Q1/Q2 y alertas activas por unidad académica.
              </p>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                <thead>
                  <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #E2E8F0', textAlign: 'left' }}>
                    <th style={{ padding: '9px 10px' }}>Facultad / Departamento</th>
                    <th style={{ padding: '9px 8px', textAlign: 'center' }}>ENAGO</th>
                    <th style={{ padding: '9px 8px', textAlign: 'center' }}>APC</th>
                    <th style={{ padding: '9px 8px', textAlign: 'center' }}>Scopus</th>
                    <th style={{ padding: '9px 8px', textAlign: 'center' }}>% Q1/Q2</th>
                    <th style={{ padding: '9px 8px', textAlign: 'center' }}>Pend. Scopus</th>
                    <th style={{ padding: '9px 8px', textAlign: 'center' }}>Sin AF-ID</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.byFaculty || []).map((row: any) => (
                    <tr key={row.faculty} style={{ borderBottom: '1px solid #F1F5F9' }}>
                      <td style={{ padding: '9px 10px', fontWeight: 700, color: '#0F172A' }}>{row.faculty}</td>
                      <td style={{ padding: '9px 8px', textAlign: 'center' }}>{row.translations}</td>
                      <td style={{ padding: '9px 8px', textAlign: 'center', fontWeight: 700 }}>{row.apc}</td>
                      <td style={{ padding: '9px 8px', textAlign: 'center', fontWeight: 800, color: '#09843B' }}>{row.scopusPublished}</td>
                      <td style={{ padding: '9px 8px', textAlign: 'center', fontWeight: 700, color: '#0369A1' }}>{row.q1q2Pct}%</td>
                      <td style={{ padding: '9px 8px', textAlign: 'center' }}>
                        {row.pendingScopus > 0 ? (
                          <span style={{ padding: '2px 8px', borderRadius: '999px', background: '#FFFBEB', color: '#92400E', fontWeight: 800 }}>
                            {row.pendingScopus}
                          </span>
                        ) : (
                          '0'
                        )}
                      </td>
                      <td style={{ padding: '9px 8px', textAlign: 'center' }}>
                        {row.missingAfid > 0 ? (
                          <button
                            type="button"
                            onClick={() => {
                              setFacFilter(row.faculty);
                              setSubTab('afid');
                            }}
                            style={{
                              padding: '2px 9px',
                              borderRadius: '999px',
                              background: '#FEF2F2',
                              border: '1px solid #FECACA',
                              color: '#991B1B',
                              fontWeight: 800,
                              cursor: 'pointer',
                              fontSize: '11.5px',
                            }}
                          >
                            {row.missingAfid} alerta(s) →
                          </button>
                        ) : (
                          <span style={{ color: '#10B981', fontWeight: 800 }}>✓ 0</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Artículos con Ruta Multiservicio Cruzada (ENAGO + APC / Similitud) */}
          <div style={{ background: 'white', borderRadius: '16px', border: '1px solid #E2E8F0', padding: '18px 20px' }}>
            <h3 style={{ margin: '0 0 4px', fontSize: '15px', fontWeight: 900, color: '#0F172A' }}>
              🔗 Expedientes con Ruta Multiservicio Integrada ({data?.multiServiceItems?.length || 0})
            </h3>
            <p style={{ margin: '0 0 12px', fontSize: '12px', color: '#64748B' }}>
              Manuscritos enlazados automáticamente en PostgreSQL que combinaron Revisión de Similitud, Traducción ENAGO y/o Financiación APC hasta su publicación.
            </p>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                <thead>
                  <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #E2E8F0', textAlign: 'left' }}>
                    <th style={{ padding: '9px 10px' }}>Código</th>
                    <th style={{ padding: '9px 10px' }}>Investigador / Facultad</th>
                    <th style={{ padding: '9px 10px' }}>Manuscrito / Revista</th>
                    <th style={{ padding: '9px 10px' }}>Servicios Cruzados</th>
                    <th style={{ padding: '9px 10px' }}>Inversión Total</th>
                    <th style={{ padding: '9px 10px' }}>Estado Scopus</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.multiServiceItems || []).slice(0, 20).map((m: any) => (
                    <tr key={m.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                      <td style={{ padding: '9px 10px', fontWeight: 800, fontFamily: 'monospace', fontSize: '11.5px' }}>
                        {m.article_code}
                      </td>
                      <td style={{ padding: '9px 10px' }}>
                        <div style={{ fontWeight: 700, color: '#0F172A' }}>{m.author_name}</div>
                        <div style={{ fontSize: '11px', color: '#09843B', fontWeight: 600 }}>{m.faculty_name}</div>
                      </td>
                      <td style={{ padding: '9px 10px', maxWidth: '360px' }}>
                        <div style={{ fontWeight: 700, color: '#1E293B' }}>{m.title}</div>
                        <div style={{ fontSize: '11px', color: '#64748B' }}>
                          {m.journal_name || 'Revista en definición'} {m.quartile ? `· ${m.quartile}` : ''} ({m.year})
                        </div>
                      </td>
                      <td style={{ padding: '9px 10px' }}>
                        <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                          {m.has_similarity && (
                            <span style={{ padding: '2px 7px', borderRadius: '6px', background: '#EFF6FF', color: '#1D4ED8', fontSize: '11px', fontWeight: 700 }}>
                              Similitud
                            </span>
                          )}
                          {m.has_translation && (
                            <span style={{ padding: '2px 7px', borderRadius: '6px', background: '#EEF2FF', color: '#4338CA', fontSize: '11px', fontWeight: 700 }}>
                              ENAGO
                            </span>
                          )}
                          {m.has_apc && (
                            <span style={{ padding: '2px 7px', borderRadius: '6px', background: '#ECFDF5', color: '#065F46', fontSize: '11px', fontWeight: 700 }}>
                              APC
                            </span>
                          )}
                        </div>
                      </td>
                      <td style={{ padding: '9px 10px', fontWeight: 700 }}>
                        {Number(m.translation_cost_usd) > 0 && <div>USD ${Number(m.translation_cost_usd).toFixed(2)}</div>}
                        {Number(m.apc_cost_cop) > 0 && <div style={{ color: '#09843B' }}>{fmtCOP(Number(m.apc_cost_cop))}</div>}
                      </td>
                      <td style={{ padding: '9px 10px' }}>
                        {m.in_scopus ? (
                          <span
                            style={{
                              padding: '3px 8px',
                              borderRadius: '999px',
                              background: m.has_unisimon_afid ? '#ECFDF5' : '#FEF2F2',
                              color: m.has_unisimon_afid ? '#065F46' : '#991B1B',
                              fontSize: '11px',
                              fontWeight: 800,
                            }}
                          >
                            {m.has_unisimon_afid ? `Scopus AF-ID ✓ (${m.scopus_citations || 0} citas)` : 'En Scopus SIN AF-ID'}
                          </span>
                        ) : (
                          <span style={{ fontSize: '11px', color: '#92400E', fontWeight: 700 }}>En tránsito / evaluación</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* ==================== SUB-TAB 2: CENTRO DE RECUPERACIÓN AF-ID SCOPUS ==================== */}
      {subTab === 'afid' && (
        <div style={{ background: 'white', borderRadius: '18px', border: '1px solid #FECACA', padding: '20px' }}>
          <div
            style={{
              background: 'linear-gradient(135deg, #7F1D1D 0%, #991B1B 60%, #B91C1C 100%)',
              borderRadius: '14px',
              padding: '18px 22px',
              color: 'white',
              marginBottom: '18px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '14px',
            }}
          >
            <div>
              <div style={{ fontSize: '11px', fontWeight: 800, letterSpacing: '0.06em', opacity: 0.9 }}>
                RECUPERACIÓN DE INDICADORES INSTITUCIONALES SCOPUS · AF-ID 60106970 (BARRANQUILLA) / 60112687 (CÚCUTA)
              </div>
              <h3 style={{ margin: '4px 0', fontSize: '18px', fontWeight: 900 }}>
                Artículos Financiados con APC que Figuran en Scopus sin Afiliación Unisimón
              </h3>
              <p style={{ margin: 0, fontSize: '12.5px', opacity: 0.92 }}>
                Cada artículo corregido ante Elsevier incorpora inmediatamente la publicación y sus citaciones al ranking institucional SCImago/Scopus de la Universidad Simón Bolívar.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
              <div style={{ background: 'rgba(255,255,255,0.14)', padding: '10px 14px', borderRadius: '10px', textAlign: 'right' }}>
                <div style={{ fontSize: '11px', opacity: 0.85 }}>Inversión APC por recuperar</div>
                <div style={{ fontSize: '18px', fontWeight: 900 }}>{fmtCOP(f.atRiskCOP || 0)}</div>
              </div>
              <div style={{ background: 'rgba(255,255,255,0.14)', padding: '10px 14px', borderRadius: '10px', textAlign: 'right' }}>
                <div style={{ fontSize: '11px', opacity: 0.85 }}>Citas Scopus recuperables</div>
                <div style={{ fontSize: '18px', fontWeight: 900 }}>{f.atRiskCitations || 0} citas</div>
              </div>
              <button
                type="button"
                onClick={handleExportAfidExcel}
                style={{
                  padding: '10px 14px',
                  borderRadius: '10px',
                  border: '1px solid rgba(255,255,255,0.35)',
                  background: 'white',
                  color: '#0F172A',
                  fontSize: '12px',
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <FileSpreadsheet size={14} color="#059669" /> Exportar Excel ({filteredRecoveries.length})
              </button>
            </div>
          </div>

          {/* ==================== CAPA 2A: 6 TARJETAS INTERACTIVAS DE DIAGNÓSTICO CAUSA RAÍZ Y PERFIL AU-ID ==================== */}
          <div style={{ marginBottom: '14px', fontVariantNumeric: 'tabular-nums' }}>
            <div style={{ fontSize: '11px', fontWeight: 800, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '8px' }}>
              Diagnóstico Forense de Causa Raíz y Salud de Perfil AU-ID (Clic en cualquier tarjeta para filtrar)
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))',
                gap: '10px',
              }}
            >
              {[
                {
                  key: 'all' as const,
                  title: 'Universo Recuperable',
                  metric: `${afidAnalytics.totalCount} artículos`,
                  sub1: `${fmtCOP(afidAnalytics.totalCOP)} · ${afidAnalytics.totalCites} citas`,
                  sub2: `${afidAnalytics.q1q2Pct} en Q1/Q2 · Prom. ${fmtCompactCOP(afidAnalytics.avgCOP)}`,
                  color: '#0F172A',
                  border: '#CBD5E1',
                  activeBg: '#F8FAFC',
                },
                {
                  key: 'HOMONIMIA_CARACAS' as const,
                  title: 'Homonimia -> USB Caracas',
                  metric: `${afidAnalytics.homonimia.count} arts (${pctStr(afidAnalytics.homonimia.count, afidAnalytics.totalCount)})`,
                  sub1: `${fmtCOP(afidAnalytics.homonimia.cop)} · ${afidAnalytics.homonimia.cites} citas`,
                  sub2: 'Indexados en AF-ID 60026438 (Venezuela)',
                  color: '#9A3412',
                  border: '#FED7AA',
                  activeBg: '#FFF7ED',
                },
                {
                  key: 'AFID_TEMPORAL' as const,
                  title: 'AF-ID Temporal / Manuscrito',
                  metric: `${afidAnalytics.temporal.count} arts (${pctStr(afidAnalytics.temporal.count, afidAnalytics.totalCount)})`,
                  sub1: `${fmtCOP(afidAnalytics.temporal.cop)} · ${afidAnalytics.temporal.cites} citas`,
                  sub2: 'Omisión USB, errata o nombre en inglés',
                  color: '#334155',
                  border: '#CBD5E1',
                  activeBg: '#F1F5F9',
                },
                {
                  key: 'MDPI_XML' as const,
                  title: 'Concentración Editorial MDPI',
                  metric: `${afidAnalytics.mdpi.count} arts (${pctStr(afidAnalytics.mdpi.count, afidAnalytics.totalCount)})`,
                  sub1: `${fmtCOP(afidAnalytics.mdpi.cop)} · ${afidAnalytics.mdpi.cites} citas`,
                  sub2: 'Feed XML 10.3390/* acopló país Venezuela',
                  color: '#7C2D12',
                  border: '#FDBA74',
                  activeBg: '#FFEDD5',
                },
                {
                  key: 'PERFIL_DESVIADO' as const,
                  title: 'Alerta Doble: Perfil AU-ID Desviado',
                  metric: `${afidAnalytics.perfilDesviado.count} arts (${pctStr(afidAnalytics.perfilDesviado.count, afidAnalytics.totalCount)})`,
                  sub1: `${fmtCOP(afidAnalytics.perfilDesviado.cop)} · ${afidAnalytics.perfilDesviado.cites} citas`,
                  sub2: 'AU-ID en Caracas/externo: corregir perfil + EID',
                  color: '#991B1B',
                  border: '#FECACA',
                  activeBg: '#FEF2F2',
                },
                {
                  key: 'PERFIL_OK' as const,
                  title: 'Reenlace Directo (AU-ID Unisimón)',
                  metric: `${afidAnalytics.perfilOk.count} arts (${pctStr(afidAnalytics.perfilOk.count, afidAnalytics.totalCount)})`,
                  sub1: `${fmtCOP(afidAnalytics.perfilOk.cop)} · ${afidAnalytics.perfilOk.cites} citas`,
                  sub2: 'AU-ID ya en 60106970 / 60112687; solo mover EID',
                  color: '#065F46',
                  border: '#A7F3D0',
                  activeBg: '#ECFDF5',
                },
              ].map((c) => {
                const active = afidDiagFilter === c.key;
                return (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => setAfidDiagFilter(active && c.key !== 'all' ? 'all' : c.key)}
                    style={{
                      textAlign: 'left',
                      padding: '12px 14px',
                      borderRadius: '12px',
                      border: active ? `2px solid ${c.color}` : `1px solid ${c.border}`,
                      background: active ? c.activeBg : 'white',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ fontSize: '10.5px', fontWeight: 800, color: c.color, textTransform: 'uppercase' }}>
                      {c.title}
                    </div>
                    <div style={{ fontSize: '16.5px', fontWeight: 900, color: '#0F172A', marginTop: '3px' }}>
                      {c.metric}
                    </div>
                    <div style={{ fontSize: '11.5px', fontWeight: 700, color: '#334155', marginTop: '2px' }}>{c.sub1}</div>
                    <div style={{ fontSize: '10.5px', color: '#64748B', marginTop: '2px' }}>{c.sub2}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* ==================== CAPA 2B: 3 TARJETAS ANALÍTICAS CRUZADAS (SEDE+CUARTIL · FACULTAD · TOP DOCENTES) ==================== */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(275px, 1fr))',
              gap: '12px',
              marginBottom: '16px',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {/* Tarjeta 1: Sede AF-ID Destino + Cuartil */}
            <div style={{ border: '1px solid #E2E8F0', borderRadius: '13px', padding: '13px 15px', background: '#F8FAFC' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '9px' }}>
                <span style={{ fontSize: '11px', fontWeight: 800, color: '#334155', textTransform: 'uppercase' }}>
                  Sede Destino (AF-ID) y Cuartiles
                </span>
                <Award size={14} color="#09843B" />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '7px', marginBottom: '10px' }}>
                {[
                  {
                    campus: 'Barranquilla' as const,
                    label: 'Barranquilla · AF-ID 60106970',
                    stat: afidAnalytics.bq,
                    accent: '#09843B',
                  },
                  {
                    campus: 'Cúcuta' as const,
                    label: 'Cúcuta · AF-ID 60112687',
                    stat: afidAnalytics.cuc,
                    accent: '#0284C7',
                  },
                ].map((row) => {
                  const active = afidCampusFilter === row.campus;
                  return (
                    <button
                      key={row.campus}
                      type="button"
                      onClick={() => setAfidCampusFilter(active ? 'all' : row.campus)}
                      style={{
                        textAlign: 'left',
                        padding: '8px 10px',
                        borderRadius: '9px',
                        border: active ? `2px solid ${row.accent}` : '1px solid #E2E8F0',
                        background: 'white',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontWeight: 800, color: '#0F172A' }}>
                        <span>{row.label}</span>
                        <span>{row.stat.count} arts · {row.stat.cites} citas</span>
                      </div>
                      <div style={{ fontSize: '11.5px', color: '#475569', fontWeight: 700, marginTop: '2px' }}>
                        {fmtCOP(row.stat.cop)} ({pctStr(row.stat.cop, afidAnalytics.totalCOP)} del monto)
                      </div>
                    </button>
                  );
                })}
              </div>

              <div style={{ fontSize: '10.5px', fontWeight: 800, color: '#64748B', textTransform: 'uppercase', marginBottom: '5px' }}>
                Impacto Bibliométrico SCImago
              </div>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                {[
                  { key: 'Q1', label: `Q1: ${afidAnalytics.q1.count} (${afidAnalytics.q1.cites} citas)`, bg: '#ECFDF5', color: '#065F46', border: '#A7F3D0' },
                  { key: 'Q2', label: `Q2: ${afidAnalytics.q2.count} (${afidAnalytics.q2.cites} citas)`, bg: '#EFF6FF', color: '#1E40AF', border: '#BFDBFE' },
                  ...(afidAnalytics.qOther.count > 0
                    ? [{ key: 'OTROS', label: `Q3/Q4: ${afidAnalytics.qOther.count} (${afidAnalytics.qOther.cites} citas)`, bg: '#F1F5F9', color: '#334155', border: '#CBD5E1' }]
                    : []),
                ].map((q) => {
                  const active = afidQuartileFilter === q.key;
                  return (
                    <button
                      key={q.key}
                      type="button"
                      onClick={() => setAfidQuartileFilter(active ? 'all' : q.key)}
                      style={{
                        padding: '4px 9px',
                        borderRadius: '999px',
                        border: active ? `2px solid ${q.color}` : `1px solid ${q.border}`,
                        background: q.bg,
                        color: q.color,
                        fontSize: '11px',
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      {q.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Tarjeta 2: Exposición por Facultad */}
            <div style={{ border: '1px solid #E2E8F0', borderRadius: '13px', padding: '13px 15px', background: '#F8FAFC' }}>
              <div style={{ fontSize: '11px', fontWeight: 800, color: '#334155', textTransform: 'uppercase', marginBottom: '9px' }}>
                Inversión por Recuperar según Facultad (Clic filtra)
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {afidAnalytics.byFaculty.map((fc) => {
                  const active = facFilter === fc.faculty;
                  const barW = pctStr(fc.cop, afidAnalytics.totalCOP || 1);
                  return (
                    <button
                      key={fc.faculty}
                      type="button"
                      onClick={() => setFacFilter(active ? 'all' : fc.faculty)}
                      style={{
                        textAlign: 'left',
                        padding: '6px 9px',
                        borderRadius: '8px',
                        border: active ? '2px solid #991B1B' : '1px solid #E2E8F0',
                        background: active ? '#FEF2F2' : 'white',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '6px', fontSize: '11.5px', fontWeight: 800, color: '#0F172A' }}>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{fc.faculty}</span>
                        <span style={{ whiteSpace: 'nowrap', color: '#991B1B' }}>{fmtCompactCOP(fc.cop)}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10.5px', color: '#64748B', marginTop: '2px' }}>
                        <span>{fc.count} art{fc.count === 1 ? '' : 's'} · {fc.cites} citas</span>
                        <span>{barW}</span>
                      </div>
                      <div style={{ height: '4px', borderRadius: '999px', background: '#E2E8F0', marginTop: '4px', overflow: 'hidden' }}>
                        <div style={{ width: barW, height: '100%', background: '#DC2626' }} />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Tarjeta 3: Concentración por Docente Investigador */}
            <div style={{ border: '1px solid #E2E8F0', borderRadius: '13px', padding: '13px 15px', background: '#F8FAFC' }}>
              <div style={{ fontSize: '11px', fontWeight: 800, color: '#334155', textTransform: 'uppercase', marginBottom: '9px' }}>
                Principales Docentes Concentradores (Clic filtra)
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                {afidAnalytics.topAuthors.slice(0, 6).map((au) => {
                  const active = afidAuthorFilter === au.author;
                  return (
                    <button
                      key={au.author}
                      type="button"
                      onClick={() => setAfidAuthorFilter(active ? 'all' : au.author)}
                      style={{
                        textAlign: 'left',
                        padding: '6px 9px',
                        borderRadius: '8px',
                        border: active ? '2px solid #1E40AF' : '1px solid #E2E8F0',
                        background: active ? '#EFF6FF' : 'white',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '6px', fontSize: '11.5px', fontWeight: 800, color: '#0F172A' }}>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{au.author}</span>
                        <span style={{ whiteSpace: 'nowrap', color: '#991B1B' }}>{fmtCompactCOP(au.cop)}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10.5px', color: '#64748B', marginTop: '1px' }}>
                        <span>
                          {au.count} art{au.count === 1 ? '' : 's'} · <strong style={{ color: '#1D4ED8' }}>{au.cites} citas</strong>
                        </span>
                        {au.profileDeviated ? (
                          <span style={{ color: '#B45309', fontWeight: 700 }}>AU-ID desviado</span>
                        ) : (
                          <span style={{ color: '#065F46', fontWeight: 700 }}>AU-ID Unisimón</span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {hasActiveAfidFilters && (
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '8px',
                padding: '9px 13px',
                borderRadius: '10px',
                background: '#FEF2F2',
                border: '1px solid #FECACA',
                marginBottom: '12px',
                fontSize: '12px',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <span style={{ color: '#7F1D1D', fontWeight: 700 }}>
                Selección activa: <strong>{filteredRecoveries.length}</strong> de {afidAnalytics.totalCount} artículos ·{' '}
                <strong>{fmtCOP(filteredRecoveriesCOP)}</strong> · <strong>{filteredRecoveriesCites} citas</strong>
              </span>
              <button
                type="button"
                onClick={resetAfidFilters}
                style={{
                  padding: '4px 10px',
                  borderRadius: '7px',
                  border: '1px solid #FCA5A5',
                  background: 'white',
                  color: '#991B1B',
                  fontSize: '11.5px',
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                <X size={12} /> Restablecer filtros
              </button>
            </div>
          )}

          {/* Filter bar */}
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '16px', alignItems: 'center' }}>
            <div style={{ position: 'relative', flex: 1, minWidth: '240px' }}>
              <Search size={15} style={{ position: 'absolute', left: '11px', top: '10px', color: '#94A3B8' }} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por título, autor, revista, EID o DOI..."
                style={{ width: '100%', padding: '8px 12px 8px 34px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '12.5px' }}
              />
            </div>
            <select
              value={facFilter}
              onChange={(e) => setFacFilter(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '12.5px' }}
            >
              <option value="all">Todas las facultades</option>
              {OFFICIAL_UNISIMON_FACULTIES.map((fac) => (
                <option key={fac} value={fac}>{fac}</option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '12.5px' }}
            >
              <option value="all">Todos los estados ({data?.afidRecoveries?.length || 0})</option>
              {Object.entries(RECOVERY_STATUS_META).map(([k, v]) => (
                <option key={k} value={k}>{v.label}</option>
              ))}
            </select>
          </div>

          {/* Recovery Cards */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {filteredRecoveries.map((item: any) => {
              const stMeta = RECOVERY_STATUS_META[item.recovery_status] || RECOVERY_STATUS_META.DETECTADO_SIN_AFID;
              const draft = drafts[item.id] || { status: item.recovery_status, ticket: item.elsevier_ticket_code || '', notes: item.notes || '' };
              const isBusy = busyRowId === item.id;

              return (
                <div
                  key={item.id}
                  style={{
                    border: `1px solid ${stMeta.border}`,
                    borderRadius: '14px',
                    padding: '16px 18px',
                    background: item.recovery_status === 'RECUPERADO_VERIFICADO' ? '#F0FDF4' : '#FFFFFF',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap' }}>
                    <div style={{ flex: 1, minWidth: '280px' }}>
                      <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '6px' }}>
                        <span
                          style={{
                            padding: '3px 9px',
                            borderRadius: '999px',
                            background: stMeta.bg,
                            color: stMeta.color,
                            border: `1px solid ${stMeta.border}`,
                            fontSize: '11px',
                            fontWeight: 800,
                          }}
                        >
                          {stMeta.label}
                        </span>
                        <span style={{ fontSize: '11.5px', fontWeight: 800, color: '#0F172A' }}>Vigencia {item.year}</span>
                        {item.quartile && (
                          <span style={{ padding: '2px 7px', borderRadius: '6px', background: '#09843B', color: 'white', fontSize: '11px', fontWeight: 800 }}>
                            {item.quartile}
                          </span>
                        )}
                        <span style={{ fontSize: '11.5px', fontWeight: 700, color: '#09843B' }}>{item.faculty_name}</span>
                        <span style={{ fontSize: '11px', color: '#64748B' }}>
                          · Gestor asignado: <strong>{item.assigned_staff_name}</strong>
                        </span>
                      </div>

                      <div style={{ fontSize: '14.5px', fontWeight: 800, color: '#0F172A', lineHeight: 1.35 }}>
                        {item.title}
                      </div>
                      <div style={{ fontSize: '12.5px', color: '#334155', marginTop: '4px' }}>
                        <strong>Autor(a):</strong> {item.author_name} · <strong>Revista:</strong> {item.journal || 'N/D'} ·{' '}
                        <strong>AF-ID objetivo:</strong> <code>{item.target_afid}</code> ({item.campus})
                      </div>

                      {/* Filiación actual del docente en el artículo y en su perfil Scopus */}
                      {item.scopus_afid_audit && (
                        <div
                          style={{
                            marginTop: '8px',
                            padding: '10px 12px',
                            borderRadius: '10px',
                            background:
                              item.scopus_afid_audit.issueType === 'HOMONIMIA_USB_VENEZUELA'
                                ? '#FFF7ED'
                                : '#F8FAFC',
                            border:
                              item.scopus_afid_audit.issueType === 'HOMONIMIA_USB_VENEZUELA'
                                ? '1px solid #FED7AA'
                                : '1px solid #CBD5E1',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '5px',
                            fontSize: '12px',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                padding: '2px 8px',
                                borderRadius: '999px',
                                fontSize: '10.5px',
                                fontWeight: 800,
                                background:
                                  item.scopus_afid_audit.issueType === 'HOMONIMIA_USB_VENEZUELA'
                                    ? '#FFEDD5'
                                    : '#E2E8F0',
                                color:
                                  item.scopus_afid_audit.issueType === 'HOMONIMIA_USB_VENEZUELA'
                                    ? '#9A3412'
                                    : '#334155',
                              }}
                            >
                              <Building2 size={11} />
                              {item.scopus_afid_audit.issueType === 'HOMONIMIA_USB_VENEZUELA'
                                ? 'Error homonimia Elsevier → Asignado a USB Caracas (Venezuela)'
                                : 'AF-ID temporal / no institucional en Scopus'}
                            </span>
                            <span style={{ color: '#0F172A' }}>
                              <strong>Filiación del docente en este artículo (Scopus):</strong>{' '}
                              <span style={{ color: '#B91C1C', fontWeight: 800 }}>
                                {item.scopus_afid_audit.articleIndexedAffiliation}
                              </span>
                            </span>
                          </div>

                          {item.scopus_afid_audit.articleRawAffiliationText && (
                            <div style={{ fontSize: '11.5px', color: '#475569' }}>
                              <strong>Texto literal indexado en Scopus:</strong>{' '}
                              <em>“{item.scopus_afid_audit.articleRawAffiliationText}”</em>
                            </div>
                          )}

                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', fontSize: '11.5px', color: '#334155' }}>
                            <span>
                              <strong>Perfil actual del docente en Scopus:</strong>{' '}
                              <span
                                style={{
                                  fontWeight: 700,
                                  color:
                                    String(item.scopus_afid_audit.authorCurrentProfileAffiliation || '').includes('60106970') ||
                                    String(item.scopus_afid_audit.authorCurrentProfileAffiliation || '').includes('60112687')
                                      ? '#065F46'
                                      : '#B45309',
                                }}
                              >
                                {item.scopus_afid_audit.authorCurrentProfileAffiliation || 'Sin perfil consolidado'}
                              </span>
                            </span>
                            {(item.scopus_afid_audit.scopusAuthorId || item.scopus_author_id) && (
                              <a
                                href={`https://www.scopus.com/authid/detail.uri?authorId=${encodeURIComponent(
                                  item.scopus_afid_audit.scopusAuthorId || item.scopus_author_id
                                )}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{
                                  color: '#1D4ED8',
                                  fontWeight: 700,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '3px',
                                }}
                              >
                                AU-ID: {item.scopus_afid_audit.scopusAuthorId || item.scopus_author_id}{' '}
                                <ExternalLink size={11} />
                              </a>
                            )}
                          </div>
                        </div>
                      )}

                      <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginTop: '6px', fontSize: '12px' }}>
                        <span style={{ fontWeight: 800, color: '#991B1B' }}>APC Pagado: {fmtCOP(item.paid_cop)}</span>
                        <span style={{ fontWeight: 800, color: '#1D4ED8' }}>Citaciones Scopus: {item.citations}</span>
                        {item.scopus_eid && (
                          <a
                            href={`https://www.scopus.com/record/display.uri?eid=${encodeURIComponent(item.scopus_eid)}&origin=resultslist`}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ color: '#C2410C', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '3px' }}
                          >
                            EID: {item.scopus_eid} <ExternalLink size={11} />
                          </a>
                        )}
                        {item.scopus_doi && (
                          <a
                            href={`https://doi.org/${String(item.scopus_doi).replace(/^https?:\/\/doi\.org\//i, '')}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ color: '#0369A1', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '3px' }}
                          >
                            DOI: {item.scopus_doi} <ExternalLink size={11} />
                          </a>
                        )}
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => setTemplateModalItem(item)}
                        style={{
                          padding: '8px 12px',
                          borderRadius: '9px',
                          border: '1px solid #BFDBFE',
                          background: '#EFF6FF',
                          color: '#1E40AF',
                          fontSize: '12px',
                          fontWeight: 800,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                        }}
                      >
                        <Mail size={13} /> Carta Elsevier / Autor
                      </button>
                      {canEdit && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleVerifyLiveScopus(item.id)}
                          style={{
                            padding: '8px 12px',
                            borderRadius: '9px',
                            border: '1px solid #FED7AA',
                            background: '#FFF7ED',
                            color: '#C2410C',
                            fontSize: '12px',
                            fontWeight: 800,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                          }}
                        >
                          <RefreshCw size={13} /> Verificar API Scopus
                        </button>
                      )}
                    </div>
                  </div>

                  {canEdit && (
                    <div
                      style={{
                        marginTop: '12px',
                        paddingTop: '12px',
                        borderTop: '1px dashed #E2E8F0',
                        display: 'grid',
                        gridTemplateColumns: '210px 190px 1fr auto',
                        gap: '8px',
                        alignItems: 'center',
                      }}
                    >
                      <select
                        value={draft.status}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [item.id]: { ...draft, status: e.target.value },
                          }))
                        }
                        style={{ padding: '7px 10px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12px', fontWeight: 700 }}
                      >
                        {Object.entries(RECOVERY_STATUS_META).map(([k, v]) => (
                          <option key={k} value={k}>{v.label}</option>
                        ))}
                      </select>

                      <input
                        value={draft.ticket}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [item.id]: { ...draft, ticket: e.target.value },
                          }))
                        }
                        placeholder="N° Caso Elsevier (ej. 260914-001)"
                        style={{ padding: '7px 10px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12px' }}
                      />

                      <input
                        value={draft.notes}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [item.id]: { ...draft, notes: e.target.value },
                          }))
                        }
                        placeholder="Observación de seguimiento (respuesta del autor o soporte Scopus)..."
                        style={{ padding: '7px 10px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12px' }}
                      />

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleSaveRow(item.id)}
                        style={{
                          padding: '7px 14px',
                          borderRadius: '8px',
                          border: 'none',
                          background: '#09843B',
                          color: 'white',
                          fontSize: '12px',
                          fontWeight: 800,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                        }}
                      >
                        <Save size={13} /> Guardar
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== SUB-TAB 3: VIGILANCIA POST-APC PENDIENTES DE SCOPUS ==================== */}
      {subTab === 'watchlist' && (
        <div style={{ background: 'white', borderRadius: '18px', border: '1px solid #FDE68A', padding: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px', marginBottom: '14px' }}>
            <div style={{ maxWidth: '760px' }}>
              <h3 style={{ margin: '0 0 4px', fontSize: '16px', fontWeight: 900, color: '#0F172A', display: 'flex', alignItems: 'center', gap: '7px' }}>
                <Clock size={17} color="#B45309" />
                <span>Seguimiento Post-Pago APC: Artículos Financiados Pendientes de Indexación en Scopus ({filteredWatchlist.length})</span>
              </h3>
              <p style={{ margin: 0, fontSize: '12.5px', color: '#475569', lineHeight: 1.5 }}>
                Inversión ejecutada aún fuera de Scopus: <strong>{fmtCOP(f.pendingScopusCOP || 0)}</strong> ({f.pendingScopusCount || 0} artículos con{' '}
                <code>en_scopus = false</code>).{' '}
                <span style={{ color: '#0F766E', fontWeight: 700 }}>
                  Conjunto 100% excluyente ({f.overlapAfidVsPendingCount ?? 0} artículos repetidos) frente a los {fmtCOP(f.atRiskCOP || 0)} de Recuperación AF-ID.
                </span>
              </p>
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
              <div style={{ display: 'inline-flex', background: '#F1F5F9', padding: '3px', borderRadius: '10px', gap: '3px' }}>
                <button
                  type="button"
                  onClick={() => setWatchViewMode('articles')}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '8px',
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: '12px',
                    fontWeight: 800,
                    background: watchViewMode === 'articles' ? 'white' : 'transparent',
                    color: watchViewMode === 'articles' ? '#0F172A' : '#64748B',
                    boxShadow: watchViewMode === 'articles' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                  }}
                >
                  Por Artículo ({filteredWatchlist.length})
                </button>
                <button
                  type="button"
                  onClick={() => setWatchViewMode('journals')}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '8px',
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: '12px',
                    fontWeight: 800,
                    background: watchViewMode === 'journals' ? 'white' : 'transparent',
                    color: watchViewMode === 'journals' ? '#0F172A' : '#64748B',
                    boxShadow: watchViewMode === 'journals' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                  }}
                >
                  Resumen por Revista ({filteredJournalSummary.length})
                </button>
              </div>

              <button
                type="button"
                onClick={handleExportWatchlistExcel}
                style={{
                  padding: '7px 12px',
                  borderRadius: '10px',
                  border: '1px solid #CBD5E1',
                  background: 'white',
                  color: '#0F172A',
                  fontSize: '12px',
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <FileSpreadsheet size={14} color="#059669" /> Exportar Excel
              </button>
            </div>
          </div>

          {/* ==================== CAPA 3A: 4 TARJETAS PRIMARIAS DE COBERTURA SCOPUS ==================== */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
              gap: '10px',
              marginBottom: '14px',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {[
              {
                key: 'all' as const,
                title: 'Total Pendientes de Scopus',
                count: `${f.pendingScopusCount || 0} arts · ${watchAnalytics.totalSources} fuentes`,
                sub: `${fmtCOP(f.pendingScopusCOP || 0)} (100% cartera pendiente)`,
                border: '#CBD5E1',
                activeBg: '#F8FAFC',
                color: '#0F172A',
              },
              {
                key: 'DESCONTINUADA_SCOPUS' as const,
                title: 'Revistas Descontinuadas en Scopus',
                count: `${f.pendingDiscontinuedArticlesCount || 0} arts (${pctStr(f.pendingDiscontinuedArticlesCount || 0, f.pendingScopusCount || 1)}) · ${f.pendingDiscontinuedJournalsCount || 0} revistas`,
                sub: `${fmtCOP(f.pendingDiscontinuedCOP || 0)} (${pctStr(f.pendingDiscontinuedCOP || 0, f.pendingScopusCOP || 1)} del monto)`,
                border: '#FECACA',
                activeBg: '#FEF2F2',
                color: '#991B1B',
              },
              {
                key: 'VIGENTE_SCOPUS' as const,
                title: 'Revistas Vigentes en Scopus',
                count: `${f.pendingActiveArticlesCount || 0} arts (${pctStr(f.pendingActiveArticlesCount || 0, f.pendingScopusCount || 1)}) · ${f.pendingActiveJournalsCount || 0} revistas`,
                sub: `${fmtCOP(f.pendingActiveCOP || 0)} (${pctStr(f.pendingActiveCOP || 0, f.pendingScopusCOP || 1)} del monto)`,
                border: '#A7F3D0',
                activeBg: '#ECFDF5',
                color: '#065F46',
              },
              {
                key: 'OTRAS' as const,
                title: 'No Indexadas / Capítulo Libro',
                count: `${f.pendingNonScopusArticlesCount || 0} registros (${pctStr(f.pendingNonScopusArticlesCount || 0, f.pendingScopusCount || 1)})`,
                sub: `${fmtCOP(f.pendingNonScopusCOP || 0)} (${pctStr(f.pendingNonScopusCOP || 0, f.pendingScopusCOP || 1)} del monto)`,
                border: '#E2E8F0',
                activeBg: '#F1F5F9',
                color: '#475569',
              },
            ].map((card) => {
              const active = watchJournalStatusFilter === card.key;
              return (
                <button
                  key={card.key}
                  type="button"
                  onClick={() => {
                    setWatchJournalStatusFilter(active && card.key !== 'all' ? 'all' : card.key);
                    if (card.key === 'all') setWatchForensicFilter('all');
                  }}
                  style={{
                    textAlign: 'left',
                    padding: '11px 14px',
                    borderRadius: '12px',
                    border: active ? `2px solid ${card.color}` : `1px solid ${card.border}`,
                    background: active ? card.activeBg : 'white',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ fontSize: '10.5px', fontWeight: 800, color: card.color, textTransform: 'uppercase' }}>
                    {card.title}
                  </div>
                  <div style={{ fontSize: '15.5px', fontWeight: 900, color: '#0F172A', marginTop: '3px' }}>
                    {card.count}
                  </div>
                  <div style={{ fontSize: '11.5px', color: '#475569', fontWeight: 700, marginTop: '2px' }}>{card.sub}</div>
                </button>
              );
            })}
          </div>

          {/* ==================== CAPA 3B: 6 TARJETAS FORENSES DE PLAN DE ACCIÓN (PAGO VS CORTE SCOPUS) ==================== */}
          <div style={{ marginBottom: '14px', fontVariantNumeric: 'tabular-nums' }}>
            <div style={{ fontSize: '11px', fontWeight: 800, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '8px' }}>
              Diagnóstico Forense de Recuperabilidad (Cruce Fecha de Pago APC vs. Fecha de Corte Scopus · Clic para filtrar)
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))',
                gap: '9px',
              }}
            >
              {[
                {
                  key: 'TRANSITO_RECIENTE',
                  title: 'En Tránsito Normal (2025–2026)',
                  stat: watchAnalytics.buckets.TRANSITO_RECIENTE,
                  note: 'Revista vigente hoy; indexación esperada en curso',
                  color: '#065F46',
                  border: '#A7F3D0',
                  activeBg: '#ECFDF5',
                },
                {
                  key: 'OPEN_PEER_REVIEW',
                  title: 'Revisión Abierta (F1000Research)',
                  stat: watchAnalytics.buckets.OPEN_PEER_REVIEW,
                  note: 'Vigente: requiere aprobar pares evaluadores',
                  color: '#0369A1',
                  border: '#BAE6FD',
                  activeBg: '#F0F9FF',
                },
                {
                  key: 'REZAGADO_VIGENTE',
                  title: 'Rezagados Recuperables (≤2024)',
                  stat: watchAnalytics.buckets.REZAGADO_VIGENTE,
                  note: 'Fuente activa: validar DOI final / cambio de título',
                  color: '#1E40AF',
                  border: '#BFDBFE',
                  activeBg: '#EFF6FF',
                },
                {
                  key: 'ALERTA_CLONACION',
                  title: 'Alerta Portal Clonado / Espejo',
                  stat: watchAnalytics.buckets.ALERTA_CLONACION,
                  note: 'Fuente activa con ola histórica de dominios espejo',
                  color: '#B45309',
                  border: '#FDE68A',
                  activeBg: '#FFFBEB',
                },
                {
                  key: 'DESCONTINUADA_ANTES_CORTE',
                  title: 'Pagados ANTES del Corte Scopus',
                  stat: watchAnalytics.buckets.DESCONTINUADA_ANTES_CORTE,
                  note: 'Pago <= corte: reclamables si salieron publicados',
                  color: '#9A3412',
                  border: '#FED7AA',
                  activeBg: '#FFF7ED',
                },
                {
                  key: 'DESCONTINUADA_TRAS_CORTE',
                  title: 'Pagados DESPUÉS del Corte Scopus',
                  stat: watchAnalytics.buckets.DESCONTINUADA_TRAS_CORTE,
                  note: 'Pago > última fecha indexada (pérdida por cierre)',
                  color: '#991B1B',
                  border: '#FECACA',
                  activeBg: '#FEF2F2',
                },
              ].map((b) => {
                const active = watchForensicFilter === b.key;
                const st = b.stat || { count: 0, cop: 0 };
                return (
                  <button
                    key={b.key}
                    type="button"
                    onClick={() => {
                      setWatchForensicFilter(active ? 'all' : b.key);
                      setWatchJournalStatusFilter('all');
                    }}
                    style={{
                      textAlign: 'left',
                      padding: '10px 12px',
                      borderRadius: '11px',
                      border: active ? `2px solid ${b.color}` : `1px solid ${b.border}`,
                      background: active ? b.activeBg : 'white',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ fontSize: '10.5px', fontWeight: 800, color: b.color, textTransform: 'uppercase' }}>
                      {b.title}
                    </div>
                    <div style={{ fontSize: '16px', fontWeight: 900, color: '#0F172A', marginTop: '3px' }}>
                      {st.count} arts{' '}
                      <span style={{ fontSize: '11.5px', fontWeight: 700, color: '#475569' }}>
                        ({pctStr(st.cop, watchAnalytics.totalCOP || 1)})
                      </span>
                    </div>
                    <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#334155', marginTop: '1px' }}>
                      {fmtCOP(st.cop)}
                    </div>
                    <div style={{ fontSize: '10.5px', color: '#64748B', marginTop: '2px' }}>{b.note}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* ==================== CAPA 3C: 3 TARJETAS ANALÍTICAS CRUZADAS (FACULTAD · VIGENCIA · TOP REVISTAS) ==================== */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(275px, 1fr))',
              gap: '12px',
              marginBottom: '14px',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {/* Tarjeta Analítica 1: Facultad (Vigentes vs Descontinuadas) */}
            <div style={{ border: '1px solid #E2E8F0', borderRadius: '13px', padding: '13px 15px', background: '#F8FAFC' }}>
              <div style={{ fontSize: '11px', fontWeight: 800, color: '#334155', textTransform: 'uppercase', marginBottom: '8px' }}>
                Exposición por Facultad (Vigentes vs. Cerradas)
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {watchAnalytics.byFaculty.map((fc) => {
                  const active = facFilter === fc.faculty;
                  const vigPct = pctStr(fc.vigCOP, fc.cop || 1);
                  const discPct = pctStr(fc.discCOP, fc.cop || 1);
                  return (
                    <button
                      key={fc.faculty}
                      type="button"
                      onClick={() => setFacFilter(active ? 'all' : fc.faculty)}
                      style={{
                        textAlign: 'left',
                        padding: '6px 9px',
                        borderRadius: '8px',
                        border: active ? '2px solid #0F172A' : '1px solid #E2E8F0',
                        background: active ? '#FFFFFF' : 'white',
                        boxShadow: active ? '0 1px 4px rgba(15,23,42,0.12)' : 'none',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '6px', fontSize: '11.5px', fontWeight: 800, color: '#0F172A' }}>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{fc.faculty}</span>
                        <span style={{ whiteSpace: 'nowrap' }}>{fmtCompactCOP(fc.cop)}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10.5px', color: '#64748B', marginTop: '1px' }}>
                        <span>{fc.total} arts totales</span>
                        <span>
                          <strong style={{ color: '#065F46' }}>{fc.vigCount} vig.</strong> ·{' '}
                          <strong style={{ color: '#991B1B' }}>{fc.discCount} desc.</strong>
                        </span>
                      </div>
                      <div style={{ height: '5px', borderRadius: '999px', background: '#E2E8F0', marginTop: '4px', display: 'flex', overflow: 'hidden' }}>
                        <div style={{ width: vigPct, background: '#10B981' }} />
                        <div style={{ width: discPct, background: '#EF4444' }} />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Tarjeta Analítica 2: Cohorte Anual de Pago 2020-2026 */}
            <div style={{ border: '1px solid #E2E8F0', borderRadius: '13px', padding: '13px 15px', background: '#F8FAFC' }}>
              <div style={{ fontSize: '11px', fontWeight: 800, color: '#334155', textTransform: 'uppercase', marginBottom: '8px' }}>
                Evolución por Vigencia de Pago APC (Clic filtra año)
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                {watchAnalytics.byYear.map((yr) => {
                  const active = watchYearFilter === String(yr.year);
                  const vigPct = pctStr(yr.vigCOP, yr.cop || 1);
                  const discPct = pctStr(yr.discCOP, yr.cop || 1);
                  return (
                    <button
                      key={yr.year}
                      type="button"
                      onClick={() => setWatchYearFilter(active ? 'all' : String(yr.year))}
                      style={{
                        textAlign: 'left',
                        padding: '5px 9px',
                        borderRadius: '8px',
                        border: active ? '2px solid #B45309' : '1px solid #E2E8F0',
                        background: active ? '#FFFBEB' : 'white',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11.5px', fontWeight: 800, color: '#0F172A' }}>
                        <span>
                          Vigencia {yr.year}{' '}
                          <span style={{ fontWeight: 600, color: '#64748B' }}>({yr.total} arts)</span>
                        </span>
                        <span>{fmtCompactCOP(yr.cop)}</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '3px' }}>
                        <div style={{ flex: 1, height: '5px', borderRadius: '999px', background: '#E2E8F0', display: 'flex', overflow: 'hidden' }}>
                          <div style={{ width: vigPct, background: '#10B981' }} />
                          <div style={{ width: discPct, background: '#EF4444' }} />
                        </div>
                        <span style={{ fontSize: '10px', color: '#64748B', whiteSpace: 'nowrap' }}>
                          <strong style={{ color: '#065F46' }}>{yr.vigCount}V</strong> /{' '}
                          <strong style={{ color: '#991B1B' }}>{yr.discCount}D</strong>
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Tarjeta Analítica 3: Top Revistas con Mayor Exposición COP */}
            <div style={{ border: '1px solid #E2E8F0', borderRadius: '13px', padding: '13px 15px', background: '#F8FAFC' }}>
              <div style={{ fontSize: '11px', fontWeight: 800, color: '#334155', textTransform: 'uppercase', marginBottom: '8px' }}>
                Top Fuentes por Exposición Financiera (Clic filtra)
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                {watchAnalytics.topJournalsByCOP.map((jr: any) => {
                  const active = watchJournalKeyFilter === jr.key;
                  const isDisc = jr.status === 'DESCONTINUADA_SCOPUS';
                  return (
                    <button
                      key={jr.key}
                      type="button"
                      onClick={() => setWatchJournalKeyFilter(active ? 'all' : jr.key)}
                      style={{
                        textAlign: 'left',
                        padding: '5px 9px',
                        borderRadius: '8px',
                        border: active ? '2px solid #0284C7' : '1px solid #E2E8F0',
                        background: active ? '#F0F9FF' : 'white',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '6px', fontSize: '11.5px', fontWeight: 800, color: '#0F172A' }}>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{jr.officialTitle}</span>
                        <span style={{ whiteSpace: 'nowrap', color: '#92400E' }}>{fmtCompactCOP(jr.totalCOP)}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', marginTop: '1px' }}>
                        <span style={{ color: '#64748B' }}>{jr.articlesCount} art{jr.articlesCount === 1 ? '' : 's'} ({(jr.years || []).join(', ')})</span>
                        <span style={{ fontWeight: 800, color: isDisc ? '#991B1B' : jr.hijackAlert ? '#B45309' : '#065F46' }}>
                          {isDisc
                            ? `Cerrada (${jr.latestScopusDocDate?.slice(0, 7) || 'Scopus'})`
                            : jr.hijackAlert
                              ? 'Vigente · Alerta clon'
                              : `Vigente · CS ${jr.citeScoreTracker || '—'}`}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {hasActiveWatchFilters && (
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '8px',
                padding: '9px 13px',
                borderRadius: '10px',
                background: '#FFFBEB',
                border: '1px solid #FDE68A',
                marginBottom: '12px',
                fontSize: '12px',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <span style={{ color: '#78350F', fontWeight: 700 }}>
                Filtro activo: <strong>{filteredWatchlist.length}</strong> de {watchAnalytics.totalCount} artículos ·{' '}
                <strong>{filteredJournalSummary.length}</strong> revistas · Monto filtrado:{' '}
                <strong>{fmtCOP(filteredWatchlistCOP)}</strong>
              </span>
              <button
                type="button"
                onClick={resetWatchFilters}
                style={{
                  padding: '4px 10px',
                  borderRadius: '7px',
                  border: '1px solid #FCD34D',
                  background: 'white',
                  color: '#92400E',
                  fontSize: '11.5px',
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                <X size={12} /> Restablecer filtros
              </button>
            </div>
          )}

          {/* Barra de búsqueda y facultad */}
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '14px' }}>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filtrar por revista, ISSN, fecha de corte, autor o artículo..."
              style={{ flex: 1, minWidth: '240px', padding: '8px 12px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '12.5px' }}
            />
            {watchViewMode === 'articles' && (
              <select
                value={facFilter}
                onChange={(e) => setFacFilter(e.target.value)}
                style={{ padding: '8px 12px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '12.5px' }}
              >
                <option value="all">Todas las facultades</option>
                {OFFICIAL_UNISIMON_FACULTIES.map((fac) => (
                  <option key={fac} value={fac}>{fac}</option>
                ))}
              </select>
            )}
          </div>

          {watchViewMode === 'journals' ? (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                <thead>
                  <tr style={{ background: '#FFFBEB', borderBottom: '2px solid #FDE68A', textAlign: 'left' }}>
                    <th style={{ padding: '9px 10px' }}>Revista Destino / Editorial</th>
                    <th style={{ padding: '9px 10px' }}>ISSN</th>
                    <th style={{ padding: '9px 10px' }}>Estado en Scopus</th>
                    <th style={{ padding: '9px 10px' }}>Fecha de Corte / Vigencia Scopus</th>
                    <th style={{ padding: '9px 10px', textAlign: 'center' }}>Artículos</th>
                    <th style={{ padding: '9px 10px', textAlign: 'right' }}>Total Pagado</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredJournalSummary.map((j: any) => {
                    const isDisc = j.status === 'DESCONTINUADA_SCOPUS';
                    const isVig = j.status === 'VIGENTE_SCOPUS';
                    return (
                      <tr key={j.key} style={{ borderBottom: '1px solid #F1F5F9' }}>
                        <td style={{ padding: '9px 10px', maxWidth: '300px' }}>
                          <div style={{ fontWeight: 800, color: '#0F172A', display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
                            <span>{j.officialTitle}</span>
                            {j.scopusSourceUrl && (
                              <a
                                href={j.scopusSourceUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{ color: '#0369A1', display: 'inline-flex', alignItems: 'center' }}
                                title="Abrir ficha oficial de la revista en Scopus"
                              >
                                <ExternalLink size={12} />
                              </a>
                            )}
                          </div>
                          {j.publisher && <div style={{ fontSize: '11px', color: '#64748B' }}>{j.publisher}</div>}
                        </td>
                        <td style={{ padding: '9px 10px', fontFamily: 'monospace', fontSize: '11.5px', color: '#334155' }}>
                          {(j.issns || []).join(', ') || '—'}
                        </td>
                        <td style={{ padding: '9px 10px' }}>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              padding: '3px 9px',
                              borderRadius: '999px',
                              fontSize: '11px',
                              fontWeight: 800,
                              background: isDisc ? '#FEF2F2' : isVig ? '#ECFDF5' : '#F1F5F9',
                              color: isDisc ? '#991B1B' : isVig ? '#065F46' : '#475569',
                              border: `1px solid ${isDisc ? '#FECACA' : isVig ? '#A7F3D0' : '#CBD5E1'}`,
                            }}
                          >
                            {isDisc
                              ? 'Descontinuada en Scopus'
                              : isVig
                                ? 'Vigente en Scopus'
                                : j.status === 'CAPITULO_LIBRO'
                                  ? 'Capítulo de libro'
                                  : 'No indexada en Scopus'}
                          </span>
                        </td>
                        <td style={{ padding: '9px 10px', maxWidth: '320px' }}>
                          {isDisc ? (
                            <div>
                              <div style={{ fontWeight: 800, color: '#B91C1C', fontSize: '12px' }}>
                                Corte: {j.discontinuedDateLabel}
                              </div>
                              {j.statusReason && (
                                <div style={{ fontSize: '11px', color: '#64748B' }}>{j.statusReason}</div>
                              )}
                            </div>
                          ) : isVig ? (
                            <div>
                              <div style={{ fontWeight: 700, color: '#065F46', fontSize: '12px' }}>
                                Activa · CiteScore Tracker {j.citeScoreTrackerYear || 2026}: {j.citeScoreTracker}
                              </div>
                              <div style={{ fontSize: '11px', color: '#64748B' }}>
                                Cobertura {j.coverageStartYear || '—'}–Presente · Últ. doc indexado: {j.latestScopusDocDate || '2026'}
                              </div>
                              {j.hijackAlert && (
                                <div style={{ marginTop: '3px', fontSize: '11px', color: '#B45309', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px' }}>
                                  <AlertTriangle size={11} />
                                  <span>{j.hijackAlert}</span>
                                </div>
                              )}
                            </div>
                          ) : (
                            <span style={{ fontSize: '11.5px', color: '#64748B' }}>{j.statusReason || 'Sin cobertura en Scopus'}</span>
                          )}
                        </td>
                        <td style={{ padding: '9px 10px', textAlign: 'center', fontWeight: 800 }}>
                          <div>{j.articlesCount}</div>
                          <div style={{ fontSize: '10.5px', color: '#64748B', fontWeight: 600 }}>
                            ({(j.years || []).join(', ')})
                          </div>
                        </td>
                        <td style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 800, color: '#92400E' }}>
                          {fmtCOP(j.totalCOP)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                <thead>
                  <tr style={{ background: '#FFFBEB', borderBottom: '2px solid #FDE68A', textAlign: 'left' }}>
                    <th style={{ padding: '9px 10px' }}>Año / Pago</th>
                    <th style={{ padding: '9px 10px' }}>Investigador / Facultad</th>
                    <th style={{ padding: '9px 10px' }}>Artículo Financiado</th>
                    <th style={{ padding: '9px 10px' }}>Revista Destino</th>
                    <th style={{ padding: '9px 10px' }}>Estado en Scopus y Fecha</th>
                    <th style={{ padding: '9px 10px' }}>Cuartil</th>
                    <th style={{ padding: '9px 10px', textAlign: 'right' }}>Valor Pagado</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredWatchlist.map((p: any) => {
                    const ja = p.journalAudit;
                    const isDisc = ja?.status === 'DESCONTINUADA_SCOPUS';
                    const isVig = ja?.status === 'VIGENTE_SCOPUS';
                    return (
                      <tr key={p.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                        <td style={{ padding: '9px 10px', fontWeight: 700, whiteSpace: 'nowrap' }}>
                          <div>{p.year}</div>
                          <div style={{ fontSize: '11px', color: '#64748B' }}>{p.paidDate || '—'}</div>
                        </td>
                        <td style={{ padding: '9px 10px' }}>
                          <div style={{ fontWeight: 700, color: '#0F172A' }}>{p.authorName}</div>
                          <div style={{ fontSize: '11px', color: '#09843B', fontWeight: 600 }}>{p.faculty}</div>
                        </td>
                        <td style={{ padding: '9px 10px', maxWidth: '330px', fontWeight: 600, color: '#1E293B' }}>
                          {p.title}
                        </td>
                        <td style={{ padding: '9px 10px', color: '#334155', maxWidth: '230px' }}>
                          <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                            <span>{ja?.officialTitle || p.journal || '—'}</span>
                            {ja?.scopusSourceUrl && (
                              <a
                                href={ja.scopusSourceUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{ color: '#0369A1', display: 'inline-flex', alignItems: 'center' }}
                                title="Ver fuente en Scopus"
                              >
                                <ExternalLink size={11} />
                              </a>
                            )}
                          </div>
                          {(ja?.issns?.length > 0 || p.issn) && (
                            <div style={{ fontSize: '11px', color: '#64748B', fontFamily: 'monospace' }}>
                              ISSN {ja?.issns?.length > 0 ? ja.issns.join(', ') : p.issn}
                            </div>
                          )}
                        </td>
                        <td style={{ padding: '9px 10px', maxWidth: '285px' }}>
                          {isDisc ? (
                            <div>
                              <span
                                style={{
                                  display: 'inline-block',
                                  padding: '2px 8px',
                                  borderRadius: '999px',
                                  background: '#FEF2F2',
                                  color: '#991B1B',
                                  border: '1px solid #FECACA',
                                  fontSize: '10.5px',
                                  fontWeight: 800,
                                }}
                              >
                                Descontinuada en Scopus
                              </span>
                              <div style={{ fontSize: '11px', fontWeight: 700, color: '#B91C1C', marginTop: '3px' }}>
                                Corte: {ja?.discontinuedDateLabel}
                              </div>
                              <div
                                style={{
                                  fontSize: '10.5px',
                                  fontWeight: 800,
                                  marginTop: '2px',
                                  color: p.paidAfterCutoff ? '#991B1B' : '#9A3412',
                                }}
                              >
                                {p.paidAfterCutoff
                                  ? `Pagado tras el corte (${p.paidDate || p.year})`
                                  : `Pagado antes del corte (${p.paidDate || p.year}) · Reclamable`}
                              </div>
                            </div>
                          ) : isVig ? (
                            <div>
                              <span
                                style={{
                                  display: 'inline-block',
                                  padding: '2px 8px',
                                  borderRadius: '999px',
                                  background: '#ECFDF5',
                                  color: '#065F46',
                                  border: '1px solid #A7F3D0',
                                  fontSize: '10.5px',
                                  fontWeight: 800,
                                }}
                              >
                                Vigente en Scopus
                              </span>
                              <div style={{ fontSize: '11px', color: '#047857', fontWeight: 600, marginTop: '3px' }}>
                                CiteScore Tracker {ja?.citeScoreTrackerYear || 2026}: {ja?.citeScoreTracker}
                              </div>
                              {ja?.hijackAlert ? (
                                <div style={{ fontSize: '10.5px', color: '#B45309', fontWeight: 700, marginTop: '2px' }}>
                                  <AlertTriangle size={10} style={{ display: 'inline', marginRight: '3px' }} />
                                  Alerta clonación histórica
                                </div>
                              ) : p.forensicBucket === 'OPEN_PEER_REVIEW' ? (
                                <div style={{ fontSize: '10.5px', color: '#0369A1', fontWeight: 700, marginTop: '2px' }}>
                                  Pendiente aprobar Open Peer Review
                                </div>
                              ) : p.forensicBucket === 'TRANSITO_RECIENTE' ? (
                                <div style={{ fontSize: '10.5px', color: '#065F46', fontWeight: 700, marginTop: '2px' }}>
                                  En tránsito reciente (2025–2026)
                                </div>
                              ) : (
                                <div style={{ fontSize: '10.5px', color: '#1E40AF', fontWeight: 700, marginTop: '2px' }}>
                                  Rezagado ≤2024 · Validar DOI final
                                </div>
                              )}
                            </div>
                          ) : (
                            <div>
                              <span
                                style={{
                                  display: 'inline-block',
                                  padding: '2px 8px',
                                  borderRadius: '999px',
                                  background: '#F1F5F9',
                                  color: '#475569',
                                  border: '1px solid #CBD5E1',
                                  fontSize: '10.5px',
                                  fontWeight: 800,
                                }}
                              >
                                {ja?.status === 'CAPITULO_LIBRO' ? 'Capítulo de libro' : 'No indexada en Scopus'}
                              </span>
                              {ja?.statusReason && (
                                <div style={{ fontSize: '11px', color: '#64748B', marginTop: '3px' }}>{ja.statusReason}</div>
                              )}
                            </div>
                          )}
                        </td>
                        <td style={{ padding: '9px 10px', fontWeight: 800 }}>{p.quartile}</td>
                        <td style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 800, color: '#92400E', whiteSpace: 'nowrap' }}>
                          {fmtCOP(p.paidCOP)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* MODAL DE PLANTILLAS OFICIALES ELSEVIER / AUTOR */}
      {templateModalItem && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.65)',
            zIndex: 1250,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
        >
          <div
            style={{
              background: 'white',
              borderRadius: '20px',
              maxWidth: '780px',
              width: '100%',
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: '24px 28px',
              boxShadow: '0 24px 60px rgba(0,0,0,0.3)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 900, color: '#0F172A' }}>
                  Solicitud Oficial de Vinculación AF-ID ({templateModalItem.target_afid})
                </h3>
                <p style={{ margin: '3px 0 0', fontSize: '12px', color: '#64748B' }}>
                  Textos prellenados listos para radicar en Scopus Support Hub o remitir al autor de correspondencia.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTemplateModalItem(null)}
                style={{ background: '#F1F5F9', border: 'none', borderRadius: '50%', width: '32px', height: '32px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ marginBottom: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <span style={{ fontSize: '12.5px', fontWeight: 800, color: '#1E40AF' }}>
                  1. Ticket en Inglés para Elsevier Scopus Affiliation Support Hub
                </span>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <a
                    href="https://service.elsevier.com/app/contact/supporthub/scopuscontent/"
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ fontSize: '12px', fontWeight: 700, color: '#0369A1', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                  >
                    Abrir Portal Elsevier <ExternalLink size={12} />
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(buildElsevierTicketText(templateModalItem));
                      setToast('Texto en inglés copiado al portapapeles.');
                    }}
                    style={{ padding: '5px 10px', borderRadius: '8px', border: '1px solid #BFDBFE', background: '#EFF6FF', color: '#1E40AF', fontSize: '11.5px', fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                  >
                    <Copy size={12} /> Copiar Ticket Inglés
                  </button>
                </div>
              </div>
              <textarea
                readOnly
                value={buildElsevierTicketText(templateModalItem)}
                rows={10}
                style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '12px', fontFamily: 'monospace', background: '#F8FAFC' }}
              />
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <span style={{ fontSize: '12.5px', fontWeight: 800, color: '#065F46' }}>
                  2. Correo Institucional para el Docente Investigador ({templateModalItem.author_name})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(buildAuthorEmailText(templateModalItem));
                    setToast('Correo para el docente copiado al portapapeles.');
                  }}
                  style={{ padding: '5px 10px', borderRadius: '8px', border: '1px solid #A7F3D0', background: '#ECFDF5', color: '#065F46', fontSize: '11.5px', fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                >
                  <Copy size={12} /> Copiar Correo Docente
                </button>
              </div>
              <textarea
                readOnly
                value={buildAuthorEmailText(templateModalItem)}
                rows={9}
                style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '12px', fontFamily: 'monospace', background: '#F8FAFC' }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
