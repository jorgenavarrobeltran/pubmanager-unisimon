'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import * as XLSX from 'xlsx';
import {
  FileSearch,
  Plus,
  Search,
  Download,
  CheckCircle2,
  Upload,
  ExternalLink,
  RefreshCw,
  BarChart3,
  List,
  X,
  FileText,
  UserCheck,
  ShieldCheck,
  Cpu,
  FolderOpen,
  Award,
  TrendingDown,
  Users,
  AlertTriangle,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { useAuth } from '@/contexts/AuthContext';
import {
  CANONICAL_FACULTIES,
  OFFICIAL_FACULTY_ASSIGNMENTS,
  normalizeCanonicalFaculty,
  type ScientificArticle,
  type SimilarityStatus,
} from '@/lib/articlesTypesAndConstants';
import { normalizeUnisimonFaculty } from '@/lib/unisimonFaculties';

interface CompilatioRecord {
  id: string;
  docHash: string;
  year: number;
  sourceFile: string;
  collectionId: string;
  collectionLabel: string;
  faculty: string;
  docType: 'Artículo Científico' | 'Capítulo de Libro' | 'Tesis Posgrado / Doctoral' | 'Trabajo de Grado / Proyecto' | string;
  fileName: string;
  inferredAuthor?: string | null;
  depositorRaw: string;
  reviewerName: string;
  suspiciousPct: number | null;
  similarityPct: number | null;
  aiPct: number | null;
  unrecognizedLangPct: number | null;
  status: 'APROBADO_SIMILITUD' | 'REQUIERE_AJUSTES' | 'EN_PROCESO' | string;
  software: string;
}

interface CompilatioImprovementCase {
  work: string;
  docType: string;
  beforeLabel: string;
  afterLabel: string;
  beforeVal: number;
  afterVal: number;
  metric: string;
  reviewer: string;
}

const STATUS_META: Record<
  SimilarityStatus,
  { label: string; bg: string; color: string; border: string }
> = {
  NO_SOLICITADO: { label: 'Sin activar', bg: '#F8FAFC', color: '#475569', border: '#E2E8F0' },
  SOLICITADO: { label: 'Solicitado (Pendiente)', bg: '#EFF6FF', color: '#1D4ED8', border: '#BFDBFE' },
  EN_REVISION: { label: 'En revisión Compilatio', bg: '#E0F2FE', color: '#0369A1', border: '#7DD3FC' },
  REQUIERE_AJUSTES: { label: 'Requiere ajustes (> 20%)', bg: '#FFFBEB', color: '#B45309', border: '#FDE68A' },
  APROBADO: { label: 'Aprobado (≤ 20%)', bg: '#ECFDF5', color: '#065F46', border: '#A7F3D0' },
  RECHAZADO_MAX_INTENTOS: { label: 'Cerrado (Tope 3 intentos)', bg: '#FEF2F2', color: '#991B1B', border: '#FECACA' },
};

const COMP_PAGE_SIZE = 18;

const shortFaculty = (f: string) =>
  normalizeUnisimonFaculty(f, '', { allowTransversal: true, fallback: (f || '').replace(/\s*\(Todas las Facultades\)/, '') });

function parseCompilatioCsvText(raw: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let inQuotes = false;
  const clean = raw.replace(/^\uFEFF/, '');
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cur);
      cur = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      row.push(cur);
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur !== '' || row.length > 0) {
    row.push(cur);
    if (row.some((c) => c.trim() !== '')) rows.push(row);
  }
  return rows;
}

function parseCompilatioNum(v: string | undefined): number | null {
  if (!v) return null;
  const s = v.trim().replace(',', '.');
  if (!s || s === '-' || s === '—') return null;
  const n = parseFloat(s);
  return isNaN(n) ? null : n;
}

function inferCollectionFromFile(fileName: string) {
  const f = fileName.toLowerCase();
  if (f.includes('apc_ingenierias')) return { id: 'apc_ingenierias_2026', label: 'APC Ingenierías 2026', faculty: 'Facultad de Ingenierías' };
  if (f.includes('similitud_ingenierias')) return { id: 'similitud_ingenierias_2026', label: 'Similitud Ingenierías 2026', faculty: 'Facultad de Ingenierías' };
  if (f.includes('papers')) return { id: 'papers_ingenierias_2026', label: 'Papers Investigación (Ingenierías)', faculty: 'Facultad de Ingenierías' };
  if (f.includes('fan')) return { id: 'solicitudes_fan_2026', label: 'Solicitudes FAN (Administración y Negocios)', faculty: 'Administración y Negocios' };
  if (f.includes('ciencias_sociales')) return { id: 'ciencias_sociales_2026', label: 'Ciencias Sociales', faculty: 'Ciencias Jurídicas y Sociales' };
  if (f.includes('basica') || f.includes('biomedica')) return { id: 'ciencias_basicas_biomedicas_2026_2', label: 'Ciencias Básicas y Biomédicas (2026-2)', faculty: 'Ciencias Básicas y Biomédicas' };
  if (f.includes('doctorado_en_ciencias_de_la_educacion')) return { id: 'doctorado_educacion_2026', label: 'Doctorado en Ciencias de la Educación', faculty: 'Departamento de Ciencias Sociales y Humanas' };
  if (f.includes('doctorado_de_psicologia')) return { id: 'doctorado_psicologia_2026', label: 'Doctorado en Psicología', faculty: 'Ciencias Jurídicas y Sociales' };
  if (f.includes('doctorados')) return { id: 'doctorados_general_2026', label: 'Doctorados — General', faculty: 'Posgrados — Doctorados Institucionales' };
  if (f.includes('maestria')) return { id: 'maestria_talento_humano_2026', label: 'Maestría en Gerencia del Talento Humano', faculty: 'Administración y Negocios' };
  if (f.includes('sin_ia')) return { id: 'otros_trabajos_sin_ia_2026', label: 'Otros Trabajos (Revisión Similitud Clásica)', faculty: 'Multifacultad (Salud, Jurídicas y Educación)' };
  const cleanLabel = fileName.replace(/_results\.csv$/i, '').replace(/\.csv$/i, '').replace(/_/g, ' ');
  return {
    id: cleanLabel.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
    label: cleanLabel.charAt(0).toUpperCase() + cleanLabel.slice(1),
    faculty: 'Multifacultad USB',
  };
}

function normalizeReviewerName(raw: string): string {
  const s = (raw || '').trim();
  const u = s
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (u.includes('ALEJANDRO') && u.includes('CORRALES')) return 'Alejandro Corrales Barrera';
  if (u.includes('JUAN FERNANDO') || u.includes('PINERES')) return 'Juan Fernando Piñerez Pérez';
  if (u.includes('YESSICA') && u.includes('MUNOZ')) return 'Yessica del Carmen Muñoz Reyes';
  if (u.includes('PSICOGENTE') || (u.includes('HEIDY') && u.includes('BORJA'))) return 'Heidy Milena Borja Vargas';
  if (u.includes('EDUCACION Y HUMANISMO') || (u.includes('JAIR') && u.includes('PADILLA'))) return 'Jair Antonio Padilla García';
  if (u.includes('WENDY') && u.includes('ALMENDRALES')) return 'Wendy Johana Almendrales Escobar';
  if (u.includes('DANILO') && u.includes('VALENZUELA')) return 'Danilo Valenzuela Luna';
  if (u.includes('SHARON') && u.includes('BENITEZ')) return 'Sharon Andrea Benítez Ayala';
  if (u.includes('FERNANDO') && u.includes('PENARANDA')) return 'Fernando Alberto Peñaranda';
  if (u.includes('JORGE') && u.includes('NAVARRO')) return 'Jorge Armando Navarro Beltrán';
  if (!s) return 'Equipo Editorial Unisimón';
  return s
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function classifyDocType(docTitle: string, sourceFile: string): string {
  const fn = docTitle.toLowerCase();
  const sf = sourceFile.toLowerCase();
  if (sf.includes('doctorado') || fn.includes('tesis doctoral') || fn.startsWith('tesis ') || fn.startsWith('documento tesis')) {
    return 'Tesis Posgrado / Doctoral';
  }
  if (sf.includes('maestria') || fn.includes('trabajo de grado') || fn.startsWith('trabajo -') || fn.startsWith('proyecto -') || fn.includes('formacion para la investigacion') || fn.includes('formación para la investigación')) {
    return 'Trabajo de Grado / Proyecto';
  }
  if (fn.includes('capitulo') || fn.includes('capítulo')) {
    return 'Capítulo de Libro';
  }
  return 'Artículo Científico';
}

export default function SimilitudModulePage() {
  const { profile, accessLevel } = useAuth();
  const canEdit = accessLevel('similitud') === 'full';
  const canCreateEncargo = canEdit || profile?.role === 'coord_proyectos';
  const myEmail = (profile?.email || '').toLowerCase().trim();

  // Tabs: Compilatio Analytics (default), Compilatio Directory, Trazabilidad ART Inbox, Indicadores ART
  const [activeTab, setActiveTab] = useState<'compilatio_dashboard' | 'compilatio_list' | 'bandeja' | 'indicadores'>('compilatio_dashboard');
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams(window.location.search);
    const t = (sp.get('tab') || '').toLowerCase();
    if (t === 'bandeja' || t === 'encargos' || t === 'solicitudes') setActiveTab('bandeja');
    else if (t === 'registro' || t === 'list') setActiveTab('compilatio_list');
  }, []);

  // Compilatio Store State (loaded directly from PostgreSQL via /api/cloud-store?module=compilatio)
  const [compRecords, setCompRecords] = useState<CompilatioRecord[]>([]);
  const [improvementCases, setImprovementCases] = useState<CompilatioImprovementCase[]>([]);
  const [importingCsv, setImportingCsv] = useState(false);

  // Compilatio Filters
  const [compScope, setCompScope] = useState<'ALL' | 'ARTICLES' | 'THESES'>('ALL');
  const [compCollectionFilter, setCompCollectionFilter] = useState<string>('all');
  const [compReviewerFilter, setCompReviewerFilter] = useState<string>('all');
  const [compStatusFilter, setCompStatusFilter] = useState<'all' | 'aprobado' | 'ajustes' | 'alerta_ia'>('all');
  const [compSearch, setCompSearch] = useState('');
  const [compPage, setCompPage] = useState(1);

  // Articles Trazabilidad State (existing bidirectional workflow)
  const [articles, setArticles] = useState<ScientificArticle[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters for Bandeja ART
  const [onlyMyAssigned, setOnlyMyAssigned] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [facultyFilter, setFacultyFilter] = useState<string>('all');
  const [campusFilter, setCampusFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');

  // Selected request modal (review / attempts)
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pctInput, setPctInput] = useState('');
  const [obsInput, setObsInput] = useState('');
  const [reportFile, setReportFile] = useState<{ url: string; fileName: string } | null>(null);
  const [newAttemptNotes, setNewAttemptNotes] = useState('');
  const [newAttemptFile, setNewAttemptFile] = useState<{ url: string; fileName: string } | null>(null);
  const [uploadingKind, setUploadingKind] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Create modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createMode, setCreateMode] = useState<'new_article' | 'existing_article' | 'direct_compilatio'>('new_article');
  const [existingTargetId, setExistingTargetId] = useState('');
  const [lookupInput, setLookupInput] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [directDocType, setDirectDocType] = useState<string>('Tesis Posgrado / Doctoral');
  const [directAiPct, setDirectAiPct] = useState<string>('');
  const [directSuspiciousPct, setDirectSuspiciousPct] = useState<string>('');
  const [form, setForm] = useState({
    docId: '',
    authorName: '',
    authorEmail: '',
    campus: 'Barranquilla' as 'Barranquilla' | 'Cúcuta',
    faculty: 'Ciencias de la Salud',
    program: '',
    groupCode: '',
    groupName: '',
    title: '',
    journalName: '',
    issn: '',
    quartile: 'Q1',
    language: 'Inglés',
    authorNotes: '',
    similarityPct: '',
    observations: '',
  });
  const [createManuscriptFile, setCreateManuscriptFile] = useState<{ url: string; fileName: string } | null>(null);
  const [createReportFile, setCreateReportFile] = useState<{ url: string; fileName: string } | null>(null);

  const myAssignment = useMemo(
    () => OFFICIAL_FACULTY_ASSIGNMENTS.find((f) => f.professionalEmail.toLowerCase() === myEmail) || null,
    [myEmail]
  );

  useEffect(() => {
    if (myAssignment && (profile?.role === 'editor_revista' || profile?.role === 'editor_libros')) {
      setOnlyMyAssigned(true);
    }
  }, [myAssignment, profile?.role]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [artRes, compRes] = await Promise.all([
        fetch('/api/articles', { cache: 'no-store' }).catch(() => null),
        fetch('/api/cloud-store?module=compilatio', { cache: 'no-store' }).catch(() => null),
      ]);
      if (artRes && artRes.ok) {
        const data = await artRes.json();
        if (Array.isArray(data.articles)) setArticles(data.articles);
      }
      if (compRes && compRes.ok) {
        const cData = await compRes.json();
        if (Array.isArray(cData.records) && cData.records.length > 0) {
          setCompRecords(cData.records);
        }
        if (Array.isArray(cData.improvementCases) && cData.improvementCases.length > 0) {
          setImprovementCases(cData.improvementCases);
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    setCompPage(1);
  }, [compScope, compCollectionFilter, compReviewerFilter, compStatusFilter, compSearch]);

  /* ============================================================================
   * COMPILATIO ANALYTICS & FILTERING (126 Official Reviews across 12 Collections)
   * ============================================================================ */
  const compScopeCounts = useMemo(() => {
    const articlesAndChapters = compRecords.filter(
      (r) => r.docType === 'Artículo Científico' || r.docType === 'Capítulo de Libro'
    ).length;
    const thesesAndProjects = compRecords.length - articlesAndChapters;
    return { total: compRecords.length, articlesAndChapters, thesesAndProjects };
  }, [compRecords]);

  const scopedCompRecords = useMemo(() => {
    return compRecords.filter((r) => {
      if (compScope === 'ARTICLES') {
        if (r.docType !== 'Artículo Científico' && r.docType !== 'Capítulo de Libro') return false;
      } else if (compScope === 'THESES') {
        if (r.docType === 'Artículo Científico' || r.docType === 'Capítulo de Libro') return false;
      }
      return true;
    });
  }, [compRecords, compScope]);

  const compFilteredRecords = useMemo(() => {
    const q = compSearch.trim().toLowerCase();
    return scopedCompRecords.filter((r) => {
      if (compCollectionFilter !== 'all' && r.collectionId !== compCollectionFilter) return false;
      if (compReviewerFilter !== 'all' && r.reviewerName !== compReviewerFilter) return false;
      if (compStatusFilter === 'aprobado' && !(r.similarityPct != null && r.similarityPct <= 20)) return false;
      if (compStatusFilter === 'ajustes' && !(r.similarityPct != null && r.similarityPct > 20)) return false;
      if (compStatusFilter === 'alerta_ia' && !(r.aiPct != null && r.aiPct > 30)) return false;
      if (q) {
        const hit =
          r.fileName.toLowerCase().includes(q) ||
          (r.inferredAuthor || '').toLowerCase().includes(q) ||
          r.collectionLabel.toLowerCase().includes(q) ||
          r.reviewerName.toLowerCase().includes(q) ||
          (r.docHash || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [scopedCompRecords, compCollectionFilter, compReviewerFilter, compStatusFilter, compSearch]);

  const compAnalytics = useMemo(() => {
    const base = compFilteredRecords;
    const withSim = base.filter((r) => r.similarityPct != null);
    const withSusp = base.filter((r) => r.suspiciousPct != null);
    const withAi = base.filter((r) => r.aiPct != null);

    const approvedLe20 = withSim.filter((r) => (r.similarityPct ?? 0) <= 20).length;
    const exceededGt20 = withSim.filter((r) => (r.similarityPct ?? 0) > 20).length;
    const inProcess = base.length - withSim.length;
    const approvalRate = withSim.length > 0 ? Number(((approvedLe20 / withSim.length) * 100).toFixed(1)) : 0;

    const avgSim =
      withSim.length > 0
        ? Number((withSim.reduce((s, r) => s + Number(r.similarityPct || 0), 0) / withSim.length).toFixed(2))
        : 0;
    const avgSusp =
      withSusp.length > 0
        ? Number((withSusp.reduce((s, r) => s + Number(r.suspiciousPct || 0), 0) / withSusp.length).toFixed(2))
        : 0;
    const avgAi =
      withAi.length > 0
        ? Number((withAi.reduce((s, r) => s + Number(r.aiPct || 0), 0) / withAi.length).toFixed(2))
        : 0;

    // Collections breakdown
    const colMap = new Map<
      string,
      {
        collectionId: string;
        collectionLabel: string;
        faculty: string;
        reviewerName: string;
        total: number;
        evaluated: number;
        aprobados: number;
        ajustes: number;
        sumSim: number;
        cntAi: number;
        sumAi: number;
        cntSusp: number;
        sumSusp: number;
      }
    >();
    for (const r of base) {
      const row = colMap.get(r.collectionId) || {
        collectionId: r.collectionId,
        collectionLabel: r.collectionLabel,
        faculty: r.faculty,
        reviewerName: r.reviewerName,
        total: 0,
        evaluated: 0,
        aprobados: 0,
        ajustes: 0,
        sumSim: 0,
        cntAi: 0,
        sumAi: 0,
        cntSusp: 0,
        sumSusp: 0,
      };
      row.total++;
      if (r.similarityPct != null) {
        row.evaluated++;
        row.sumSim += r.similarityPct;
        if (r.similarityPct <= 20) row.aprobados++;
        else row.ajustes++;
      }
      if (r.aiPct != null) {
        row.cntAi++;
        row.sumAi += r.aiPct;
      }
      if (r.suspiciousPct != null) {
        row.cntSusp++;
        row.sumSusp += r.suspiciousPct;
      }
      colMap.set(r.collectionId, row);
    }
    const byCollection = Array.from(colMap.values())
      .map((c) => ({
        ...c,
        shortLabel: c.collectionLabel.length > 30 ? c.collectionLabel.slice(0, 28) + '…' : c.collectionLabel,
        avgSim: c.evaluated ? Number((c.sumSim / c.evaluated).toFixed(2)) : null,
        avgAi: c.cntAi ? Number((c.sumAi / c.cntAi).toFixed(2)) : null,
        avgSusp: c.cntSusp ? Number((c.sumSusp / c.cntSusp).toFixed(2)) : null,
      }))
      .sort((a, b) => b.total - a.total);

    // By Reviewer / Depositor account
    const revMap = new Map<string, { reviewer: string; shortName: string; articulos: number; tesisYProyectos: number; total: number }>();
    for (const r of base) {
      const k = r.reviewerName || 'Equipo Editorial';
      const shortName = k
        .replace('Juan Fernando Piñerez Pérez', 'Juan F. Piñerez')
        .replace('Alejandro Corrales Barrera', 'Alejandro Corrales')
        .replace('Yessica del Carmen Muñoz Reyes', 'Yessica Muñoz')
        .replace('Heidy Milena Borja Vargas', 'Heidy Borja')
        .replace('Jair Antonio Padilla García', 'Jair Padilla');
      const row = revMap.get(k) || { reviewer: k, shortName, articulos: 0, tesisYProyectos: 0, total: 0 };
      row.total++;
      if (r.docType === 'Artículo Científico' || r.docType === 'Capítulo de Libro') row.articulos++;
      else row.tesisYProyectos++;
      revMap.set(k, row);
    }
    const byReviewer = Array.from(revMap.values()).sort((a, b) => b.total - a.total);

    // Similarity % buckets
    const simBuckets = [
      { range: '0% – 5% (Óptimo)', count: 0, color: '#059669' },
      { range: '5.1% – 10% (Bajo)', count: 0, color: '#10B981' },
      { range: '10.1% – 20% (Apto ≤20%)', count: 0, color: '#0DB5CD' },
      { range: '> 20% (Requiere ajuste)', count: 0, color: '#DC2626' },
    ];
    for (const r of withSim) {
      const p = r.similarityPct || 0;
      if (p <= 5) simBuckets[0].count++;
      else if (p <= 10) simBuckets[1].count++;
      else if (p <= 20) simBuckets[2].count++;
      else simBuckets[3].count++;
    }

    // AI writing detection buckets
    const aiBuckets = [
      { range: '0% – 10% (Bajo)', count: 0, color: '#09843B' },
      { range: '10.1% – 25% (Moderado)', count: 0, color: '#0DB5CD' },
      { range: '25.1% – 50% (Seguimiento)', count: 0, color: '#F59E0B' },
      { range: '> 50% (Alerta ética IA)', count: 0, color: '#DC2626' },
      { range: 'Sin detector IA activo', count: base.length - withAi.length, color: '#94A3B8' },
    ];
    for (const r of withAi) {
      const a = r.aiPct || 0;
      if (a <= 10) aiBuckets[0].count++;
      else if (a <= 25) aiBuckets[1].count++;
      else if (a <= 50) aiBuckets[2].count++;
      else aiBuckets[3].count++;
    }

    return {
      total: base.length,
      evaluatedCount: withSim.length,
      inProcess,
      approvedLe20,
      exceededGt20,
      approvalRate,
      avgSim,
      avgSusp,
      withAiCount: withAi.length,
      avgAi,
      byCollection,
      byReviewer,
      simBuckets,
      aiBuckets,
    };
  }, [compFilteredRecords]);

  const uniqueCollections = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of compRecords) m.set(r.collectionId, r.collectionLabel);
    return Array.from(m.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [compRecords]);

  const uniqueReviewers = useMemo(
    () => Array.from(new Set(compRecords.map((r) => r.reviewerName))).sort(),
    [compRecords]
  );

  const compTotalPages = Math.max(1, Math.ceil(compFilteredRecords.length / COMP_PAGE_SIZE));
  const pagedCompRecords = compFilteredRecords.slice((compPage - 1) * COMP_PAGE_SIZE, compPage * COMP_PAGE_SIZE);

  // Import new Compilatio *_results.csv files directly from UI
  const handleImportCompilatioCsv = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setImportingCsv(true);
    try {
      const imported: CompilatioRecord[] = [];
      for (const file of Array.from(files)) {
        const raw = await file.text();
        const rows = parseCompilatioCsvText(raw);
        if (rows.length < 2) continue;
        const colMeta = inferCollectionFromFile(file.name);
        for (const r of rows.slice(1)) {
          const docHash = (r[0] || '').trim();
          const fileName = (r[1] || '').replace(/\s+/g, ' ').trim();
          if (!docHash && !fileName) continue;
          const depositorRaw = (r[3] || r[2] || '').trim();
          const reviewerName = normalizeReviewerName(depositorRaw);
          const suspiciousPct = parseCompilatioNum(r[4]);
          const similarityPct = parseCompilatioNum(r[5]);
          const aiPct = parseCompilatioNum(r[6]);
          const unrecognizedLangPct = parseCompilatioNum(r[7]);
          const docType = classifyDocType(fileName, file.name);
          const status =
            similarityPct == null
              ? 'EN_PROCESO'
              : similarityPct <= 20
                ? 'APROBADO_SIMILITUD'
                : 'REQUIERE_AJUSTES';
          imported.push({
            id: docHash || `comp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            docHash,
            year: new Date().getFullYear(),
            sourceFile: file.name,
            collectionId: colMeta.id,
            collectionLabel: colMeta.label,
            faculty: colMeta.faculty,
            docType,
            fileName,
            inferredAuthor: null,
            depositorRaw: depositorRaw || reviewerName,
            reviewerName,
            suspiciousPct,
            similarityPct,
            aiPct,
            unrecognizedLangPct,
            status,
            software: 'Compilatio Magister+',
          });
        }
      }

      if (imported.length === 0) {
        setToast('⚠️ No se encontraron filas válidas de Compilatio en el archivo seleccionado.');
        return;
      }

      const res = await fetch('/api/cloud-store', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          module: 'compilatio',
          newRecords: imported,
        }),
      });
      if (res.ok) {
        const saved = await res.json();
        if (Array.isArray(saved.records)) setCompRecords(saved.records);
        setToast(`✅ ${imported.length} registros de Compilatio procesados y sincronizados (deduplicados por ID SHA-1).`);
      } else {
        setToast('⚠️ Error guardando los registros de Compilatio en la nube.');
      }
    } finally {
      setImportingCsv(false);
    }
  };

  const handleExportCompilatioExcel = () => {
    const wb = XLSX.utils.book_new();

    const summaryRows = compAnalytics.byCollection.map((c, idx) => ({
      'N°': idx + 1,
      'Carpeta / Colección Compilatio': c.collectionLabel,
      'Facultad / Unidad': c.faculty,
      'Profesional Responsable': c.reviewerName,
      'Total Documentos': c.total,
      'Evaluados': c.evaluated,
      'Aprobados (≤ 20%)': c.aprobados,
      'Superaron 20%': c.ajustes,
      '% Similitud Promedio': c.avgSim != null ? `${c.avgSim}%` : '—',
      '% IA Promedio': c.avgAi != null ? `${c.avgAi}%` : '—',
      '% Textos Sospechosos Promedio': c.avgSusp != null ? `${c.avgSusp}%` : '—',
    }));
    const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Resumen_Colecciones');

    const detailRows = compFilteredRecords.map((r, idx) => ({
      'N°': idx + 1,
      'ID Documento (SHA-1)': r.docHash,
      'Carpeta / Colección': r.collectionLabel,
      'Facultad / Programa': r.faculty,
      'Tipo de Documento': r.docType,
      'Nombre del Fichero / Obra': r.fileName,
      'Autor Identificado': r.inferredAuthor || '—',
      'Profesional Responsable (Publicaciones)': r.reviewerName,
      '% Similitudes': r.similarityPct != null ? r.similarityPct : 'En proceso',
      '% Textos Potencialmente IA': r.aiPct != null ? r.aiPct : 'No evaluado',
      '% Textos Sospechosos': r.suspiciousPct != null ? r.suspiciousPct : '—',
      '% Idiomas No Reconocidos': r.unrecognizedLangPct != null ? r.unrecognizedLangPct : '—',
      'Dictamen Institucional (≤ 20%)':
        r.similarityPct == null ? 'En proceso' : r.similarityPct <= 20 ? 'Cumple (≤ 20%)' : 'Requiere ajustes (> 20%)',
      'Archivo Fuente': r.sourceFile,
    }));
    const wsDetail = XLSX.utils.json_to_sheet(detailRows);
    XLSX.utils.book_append_sheet(wb, wsDetail, 'Consolidado_Compilatio');

    XLSX.writeFile(wb, `Consolidado_Similitud_Compilatio_Unisimon_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  /* ============================================================================
   * EXISTING ARTICLES TRAZABILIDAD LOGIC (Preserved 100%)
   * ============================================================================ */
  const similarityRequests = useMemo(
    () =>
      articles.filter(
        (a) =>
          a.similarityService?.active ||
          a.similarityService?.latestPercentage != null ||
          (a.similarityService?.attempts?.length || 0) > 0
      ),
    [articles]
  );

  const articlesWithoutSimilarity = useMemo(
    () =>
      articles.filter(
        (a) =>
          !a.similarityService?.active &&
          a.similarityService?.latestPercentage == null &&
          (a.similarityService?.attempts?.length || 0) === 0
      ),
    [articles]
  );

  const selectedArticle = useMemo(
    () => similarityRequests.find((a) => a.id === selectedId) || null,
    [similarityRequests, selectedId]
  );

  useEffect(() => {
    if (!selectedArticle) return;
    setPctInput(
      selectedArticle.similarityService?.latestPercentage != null
        ? String(selectedArticle.similarityService.latestPercentage)
        : ''
    );
    setObsInput('');
    setReportFile(null);
    setNewAttemptNotes('');
    setNewAttemptFile(null);
  }, [selectedArticle]);

  const filteredRequests = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return similarityRequests.filter((a) => {
      if (onlyMyAssigned && a.assignedProfessionalEmail?.toLowerCase() !== myEmail) return false;
      const st = a.similarityService?.status || 'SOLICITADO';
      if (statusFilter === 'pending' && st !== 'SOLICITADO' && st !== 'EN_REVISION') return false;
      if (statusFilter !== 'all' && statusFilter !== 'pending' && st !== statusFilter) return false;
      if (facultyFilter !== 'all' && normalizeCanonicalFaculty(a.faculty) !== facultyFilter) return false;
      if (campusFilter !== 'all' && a.campus !== campusFilter) return false;
      if (q) {
        const hit =
          a.articleCode.toLowerCase().includes(q) ||
          a.title.toLowerCase().includes(q) ||
          a.authorName.toLowerCase().includes(q) ||
          (a.docId || '').toLowerCase().includes(q) ||
          (a.journalName || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [similarityRequests, onlyMyAssigned, myEmail, statusFilter, facultyFilter, campusFilter, searchTerm]);

  const stats = useMemo(() => {
    const src = filteredRequests;
    const total = src.length;
    const pending = src.filter(
      (a) => a.similarityService.status === 'SOLICITADO' || a.similarityService.status === 'EN_REVISION'
    ).length;
    const approved = src.filter((a) => a.similarityService.status === 'APROBADO').length;
    const needsFixes = src.filter((a) => a.similarityService.status === 'REQUIERE_AJUSTES').length;
    const rejectedMax = src.filter((a) => a.similarityService.status === 'RECHAZADO_MAX_INTENTOS').length;

    const withPct = src.filter((a) => a.similarityService.latestPercentage != null);
    const avgPct =
      withPct.length > 0
        ? (
          withPct.reduce((sum, a) => sum + Number(a.similarityService.latestPercentage || 0), 0) / withPct.length
        ).toFixed(1)
        : '—';

    const firstAttemptApproved = src.filter(
      (a) => a.similarityService.status === 'APROBADO' && (a.similarityService.attempts?.length || 1) === 1
    ).length;

    const byFacultyMap = new Map<string, { name: string; total: number; aprobados: number; pendientes: number }>();
    for (const a of src) {
      const f = shortFaculty(a.faculty);
      if (!byFacultyMap.has(f)) byFacultyMap.set(f, { name: f, total: 0, aprobados: 0, pendientes: 0 });
      const row = byFacultyMap.get(f)!;
      row.total++;
      if (a.similarityService.status === 'APROBADO') row.aprobados++;
      if (a.similarityService.status === 'SOLICITADO' || a.similarityService.status === 'EN_REVISION') row.pendientes++;
    }

    const pctBuckets = [
      { range: '0% – 10%', count: 0, color: '#059669' },
      { range: '11% – 20% (Apto)', count: 0, color: '#10B981' },
      { range: '21% – 30% (Ajustar)', count: 0, color: '#F59E0B' },
      { range: '> 30% (Crítico)', count: 0, color: '#DC2626' },
    ];
    for (const a of withPct) {
      const p = Number(a.similarityService.latestPercentage || 0);
      if (p <= 10) pctBuckets[0].count++;
      else if (p <= 20) pctBuckets[1].count++;
      else if (p <= 30) pctBuckets[2].count++;
      else pctBuckets[3].count++;
    }

    const byProfessionalMap = new Map<string, { name: string; atendidos: number; enCola: number }>();
    for (const a of src) {
      const pName = a.assignedProfessionalName || 'Sin asignar';
      if (!byProfessionalMap.has(pName)) byProfessionalMap.set(pName, { name: pName, atendidos: 0, enCola: 0 });
      const rec = byProfessionalMap.get(pName)!;
      if (a.similarityService.status === 'SOLICITADO' || a.similarityService.status === 'EN_REVISION') rec.enCola++;
      else rec.atendidos++;
    }

    return {
      total,
      pending,
      approved,
      needsFixes,
      rejectedMax,
      avgPct,
      firstAttemptApproved,
      byFaculty: Array.from(byFacultyMap.values()).sort((a, b) => b.total - a.total),
      pctBuckets,
      byProfessional: Array.from(byProfessionalMap.values()).sort((a, b) => b.atendidos + b.enCola - (a.atendidos + a.enCola)),
    };
  }, [filteredRequests]);

  const uploadAttachment = async (articleCode: string, kind: string, file: File) => {
    setUploadingKind(kind);
    try {
      const fd = new FormData();
      fd.append('article_code', articleCode);
      fd.append('kind', kind);
      fd.append('file', file);
      const res = await fetch('/api/articles', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error subiendo archivo');
      return { url: data.url as string, fileName: data.fileName as string };
    } finally {
      setUploadingKind(null);
    }
  };

  const handleSaveSimilarityReview = async () => {
    if (!selectedArticle) return;
    const pct = Number(pctInput);
    if (pctInput === '' || isNaN(pct) || pct < 0 || pct > 100) {
      setToast('⚠️ Ingrese un porcentaje de similitud válido entre 0 y 100.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/articles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'review_similarity',
          articleId: selectedArticle.id,
          similarityPct: pct,
          observations: obsInput,
          reportPdfUrl: reportFile?.url,
          reportPdfName: reportFile?.fileName,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        const mirrorRec: CompilatioRecord = {
          id: selectedArticle.articleCode,
          docHash: selectedArticle.articleCode,
          year: new Date().getFullYear(),
          sourceFile: 'Bandeja PubManager ART',
          collectionId: `art_${selectedArticle.faculty.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_2026`,
          collectionLabel: `${shortFaculty(selectedArticle.faculty)} — Solicitudes ART`,
          faculty: selectedArticle.faculty,
          docType: 'Artículo Científico',
          fileName: `${selectedArticle.articleCode} — ${selectedArticle.title}`,
          inferredAuthor: selectedArticle.authorName,
          depositorRaw: profile?.full_name || selectedArticle.assignedProfessionalName || 'Equipo Editorial',
          reviewerName: normalizeReviewerName(profile?.full_name || selectedArticle.assignedProfessionalName || ''),
          suspiciousPct: null,
          similarityPct: pct,
          aiPct: null,
          unrecognizedLangPct: null,
          status: pct <= 20 ? 'APROBADO_SIMILITUD' : 'REQUIERE_AJUSTES',
          software: 'Compilatio Magister+',
        };
        await fetch('/api/cloud-store', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ module: 'compilatio', newRecords: [mirrorRec] }),
        }).catch(() => {});

        setToast(
          pct <= 20
            ? `✅ Similitud aprobada (${pct}% ≤ 20%) para ${selectedArticle.articleCode}.`
            : `✅ Revisión registrada (${pct}% > 20%) — marcado para ajustes del autor.`
        );
        await loadData();
      } else {
        setToast(`⚠️ ${data.error || 'No se pudo guardar la revisión'}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitNewAttempt = async () => {
    if (!selectedArticle) return;
    setBusy(true);
    try {
      const res = await fetch('/api/articles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'submit_similarity_attempt',
          articleId: selectedArticle.id,
          manuscriptUrl: newAttemptFile?.url,
          manuscriptName: newAttemptFile?.fileName,
          authorNotes: newAttemptNotes,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setToast(`✅ Nueva ronda de revisión radicada para ${selectedArticle.articleCode}.`);
        setNewAttemptNotes('');
        setNewAttemptFile(null);
        await loadData();
      } else {
        setToast(`⚠️ ${data.error || 'Error al abrir nuevo intento'}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleLookupResearcher = async () => {
    const q = lookupInput.trim();
    if (!q) return;
    setLookingUp(true);
    try {
      const isEmail = q.includes('@');
      const param = isEmail ? `email=${encodeURIComponent(q)}` : `doc_id=${encodeURIComponent(q)}`;
      const res = await fetch(`/api/public/researcher-portal?${param}`);
      const data = await res.json();
      if (res.ok && data.researcher?.foundInDb) {
        const r = data.researcher;
        setForm((prev) => ({
          ...prev,
          docId: r.docId || prev.docId,
          authorName: r.name || prev.authorName,
          authorEmail: r.email || prev.authorEmail,
          campus: r.campus || 'Barranquilla',
          faculty: r.faculty || prev.faculty,
          program: r.program || '',
          groupCode: r.groupCode || '',
          groupName: r.groupName || '',
        }));
        setToast(`✅ Investigador autocompletado: ${r.name} (${shortFaculty(r.faculty)})`);
      } else {
        setToast('ℹ️ No se encontró en la base de 334 investigadores; puedes completar los datos manualmente.');
      }
    } finally {
      setLookingUp(false);
    }
  };

  const handleCreateRequest = async () => {
    setBusy(true);
    try {
      if (createMode === 'direct_compilatio') {
        if (!form.title.trim()) {
          setToast('⚠️ Ingresa el título o nombre del documento / tesis.');
          setBusy(false);
          return;
        }
        const simVal = form.similarityPct !== '' ? Number(form.similarityPct) : null;
        const aiVal = directAiPct !== '' ? Number(directAiPct) : null;
        const suspVal = directSuspiciousPct !== '' ? Number(directSuspiciousPct) : null;
        const assignedProf =
          OFFICIAL_FACULTY_ASSIGNMENTS.find((f) => f.canonicalFaculty === form.faculty)?.professionalName ||
          profile?.full_name ||
          'Juan Fernando Piñerez Pérez';
        const newRec: CompilatioRecord = {
          id: `comp-manual-${Date.now()}`,
          docHash: `MANUAL-${Date.now().toString(36).toUpperCase()}`,
          year: new Date().getFullYear(),
          sourceFile: 'Registro Manual PubManager',
          collectionId: `manual_${form.faculty.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_2026`,
          collectionLabel: `${shortFaculty(form.faculty)} — Encargos Directos`,
          faculty: form.faculty,
          docType: directDocType,
          fileName: form.title.trim(),
          inferredAuthor: form.authorName.trim() || null,
          depositorRaw: assignedProf,
          reviewerName: normalizeReviewerName(assignedProf),
          suspiciousPct: suspVal != null && !isNaN(suspVal) ? suspVal : null,
          similarityPct: simVal != null && !isNaN(simVal) ? simVal : null,
          aiPct: aiVal != null && !isNaN(aiVal) ? aiVal : null,
          unrecognizedLangPct: null,
          status:
            simVal == null
              ? 'EN_PROCESO'
              : simVal <= 20
                ? 'APROBADO_SIMILITUD'
                : 'REQUIERE_AJUSTES',
          software: 'Compilatio Magister+',
        };
        const res = await fetch('/api/cloud-store', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ module: 'compilatio', newRecords: [newRec] }),
        });
        const saved = await res.json();
        if (!res.ok) {
          setToast(`⚠️ ${saved.error || 'No se pudo guardar el encargo directo en Compilatio'}`);
          return;
        }
        if (Array.isArray(saved.records)) setCompRecords(saved.records);
        setShowCreateModal(false);
        setActiveTab('compilatio_list');
        setToast(`✅ Encargo directo "${newRec.fileName}" registrado en el Registro Maestro de Compilatio.`);
        setForm((prev) => ({ ...prev, title: '', similarityPct: '', observations: '' }));
        setDirectAiPct('');
        setDirectSuspiciousPct('');
        return;
      }

      if (createMode === 'existing_article') {
        if (!existingTargetId) {
          setToast('⚠️ Selecciona el expediente ART existente.');
          setBusy(false);
          return;
        }
        const res = await fetch('/api/articles', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'submit_similarity_attempt',
            articleId: existingTargetId,
            manuscriptUrl: createManuscriptFile?.url,
            manuscriptName: createManuscriptFile?.fileName,
            authorNotes: form.authorNotes,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setToast(`⚠️ ${data.error || 'Error activando similitud'}`);
          return;
        }
        setShowCreateModal(false);
        setActiveTab('bandeja');
        setToast(`✅ Solicitud de Similitud activada en ${data.article.articleCode}.`);
        await loadData();
        setSelectedId(data.article.id);
        return;
      }

      if (!form.authorName.trim() || !form.title.trim()) {
        setToast('⚠️ Ingresa el nombre del investigador y el título del manuscrito.');
        setBusy(false);
        return;
      }

      const res = await fetch('/api/articles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_internal_similarity_request',
          ...form,
          manuscriptUrl: createManuscriptFile?.url,
          manuscriptName: createManuscriptFile?.fileName,
          reportPdfUrl: createReportFile?.url,
          reportPdfName: createReportFile?.fileName,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        // Also mirror into Compilatio Master Store so Analytics & Master Directory stay in sync
        const simVal = form.similarityPct !== '' ? Number(form.similarityPct) : null;
        const mirrorRec: CompilatioRecord = {
          id: data.article.articleCode,
          docHash: data.article.articleCode,
          year: new Date().getFullYear(),
          sourceFile: 'Bandeja PubManager ART',
          collectionId: `art_${form.faculty.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_2026`,
          collectionLabel: `${shortFaculty(form.faculty)} — Solicitudes ART`,
          faculty: form.faculty,
          docType: 'Artículo Científico',
          fileName: `${data.article.articleCode} — ${form.title.trim()}`,
          inferredAuthor: form.authorName.trim(),
          depositorRaw: data.article.assignedProfessionalName || 'Equipo Editorial',
          reviewerName: normalizeReviewerName(data.article.assignedProfessionalName || ''),
          suspiciousPct: null,
          similarityPct: simVal != null && !isNaN(simVal) ? simVal : null,
          aiPct: null,
          unrecognizedLangPct: null,
          status: simVal == null ? 'EN_PROCESO' : simVal <= 20 ? 'APROBADO_SIMILITUD' : 'REQUIERE_AJUSTES',
          software: 'Compilatio Magister+',
        };
        await fetch('/api/cloud-store', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ module: 'compilatio', newRecords: [mirrorRec] }),
        }).catch(() => {});

        setShowCreateModal(false);
        setActiveTab('bandeja');
        setToast(`✅ Encargo ${data.article.articleCode} creado y asignado a ${data.article.assignedProfessionalName}.`);
        setForm({
          docId: '',
          authorName: '',
          authorEmail: '',
          campus: 'Barranquilla',
          faculty: 'Ciencias de la Salud',
          program: '',
          groupCode: '',
          groupName: '',
          title: '',
          journalName: '',
          issn: '',
          quartile: 'Q1',
          language: 'Inglés',
          authorNotes: '',
          similarityPct: '',
          observations: '',
        });
        setCreateManuscriptFile(null);
        setCreateReportFile(null);
        await loadData();
      } else {
        setToast(`⚠️ ${data.error || 'Error al crear solicitud'}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleExportArticlesExcel = () => {
    const rows = filteredRequests.map((a, idx) => {
      const sim = a.similarityService;
      const lastAtt = sim?.attempts?.[sim.attempts.length - 1];
      return {
        'N°': idx + 1,
        'Código Expediente': a.articleCode,
        'Fecha Solicitud': (sim?.requestedAt || a.createdAt || '').slice(0, 10),
        'Investigador Principal': a.authorName,
        'Cédula': a.docId || '',
        'Correo': a.authorEmail || '',
        'Sede': a.campus,
        'Facultad': a.faculty,
        'Programa': a.program || '',
        'Grupo Investigación': a.groupName || '',
        'Profesional Asignado': a.assignedProfessionalName,
        'Título del Manuscrito': a.title,
        'Idioma': a.language,
        'Revista Destino': a.journalName,
        'Cuartil': a.quartile,
        'Intento Actual (máx. 3)': sim?.currentAttempt || sim?.attempts?.length || 1,
        '% Similitud Vigente': sim?.latestPercentage != null ? `${sim.latestPercentage}%` : 'Pendiente',
        'Estado Similitud': STATUS_META[sim?.status || 'SOLICITADO']?.label || sim?.status,
        'Evaluado Por': lastAtt?.reviewedBy || '',
        'Fecha Evaluación': lastAtt?.reviewedAt ? lastAtt.reviewedAt.slice(0, 10) : '',
        'Observaciones': lastAtt?.observations || '',
        'URL Reporte PDF': lastAtt?.reportPdfUrl || '',
      };
    });

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, 'Solicitudes Similitud');
    XLSX.writeFile(wb, `Solicitudes_Similitud_Trazabilidad_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const isCompilatioTab = activeTab === 'compilatio_dashboard' || activeTab === 'compilatio_list';

  return (
    <div className="page-container">
      {/* ─── BANNER INSTITUCIONAL UNIFICADO ESMERALDA UNISIMÓN ─── */}
      <div
        style={{
          background: 'linear-gradient(135deg, #04391B 0%, #09843B 48%, #0E7490 100%)',
          borderRadius: '20px',
          padding: '28px 32px',
          color: 'white',
          marginBottom: '22px',
          boxShadow: '0 14px 34px -10px rgba(6, 78, 36, 0.38)',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '24px',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <div style={{ position: 'absolute', right: '-35px', top: '-40px', opacity: 0.09, pointerEvents: 'none' }}>
          <FileSearch size={260} />
        </div>

        <div style={{ zIndex: 1, maxWidth: '650px' }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              background: 'rgba(255,255,255,0.16)',
              border: '1px solid rgba(255,255,255,0.26)',
              padding: '5px 14px',
              borderRadius: '30px',
              fontSize: '11.5px',
              fontWeight: 700,
              letterSpacing: '0.5px',
              marginBottom: '12px',
            }}
          >
            <FileSearch size={14} /> INTEGRIDAD CIENTÍFICA · COMPILATIO MAGISTER+
          </div>
          <h1 style={{ fontSize: '29px', fontWeight: 800, margin: '0 0 8px 0', lineHeight: 1.2, letterSpacing: '-0.4px' }}>
            Revisión de Similitud e Integridad Científica
          </h1>
          <p style={{ fontSize: '13.5px', color: 'rgba(255,255,255,0.9)', margin: 0, lineHeight: 1.55 }}>
            Auditoría preventiva de originalidad textual (meta institucional ≤ 20%), acompañamiento ético en escritura asistida por IA y control de calidad para manuscritos científicos y tesis de posgrado.
          </p>
        </div>

        {/* Glass Card Equipo Revisor */}
        <div
          style={{
            zIndex: 1,
            background: 'rgba(255, 255, 255, 0.14)',
            backdropFilter: 'blur(12px)',
            border: '1px solid rgba(255, 255, 255, 0.28)',
            borderRadius: '16px',
            padding: '16px 20px',
            display: 'flex',
            alignItems: 'center',
            gap: '15px',
            minWidth: '310px',
          }}
        >
          <div
            style={{
              width: '46px',
              height: '46px',
              borderRadius: '12px',
              background: '#FFFFFF',
              color: '#09843B',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 800,
              fontSize: '17px',
              flexShrink: 0,
            }}
          >
            JP
          </div>
          <div>
            <span style={{ fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.8px', background: '#0E7490', color: 'white', padding: '2px 8px', borderRadius: '12px', fontWeight: 700 }}>
              OPERACIÓN COMPILATIO
            </span>
            <div style={{ fontSize: '14.5px', fontWeight: 700, color: '#FFFFFF', marginTop: '3px' }}>
              Juan Fernando Piñerez & Gestores
            </div>
            <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.85)' }}>
              {compAnalytics.byReviewer.length} profesionales revisores activos
            </div>
          </div>
        </div>
      </div>

      {/* ─── BARRA DE PESTAÑAS SEGMENTADAS + ACCIONES OPERATIVAS (+ NUEVO ENCARGO) ─── */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '14px', marginBottom: '16px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', background: 'var(--gray-100)', padding: '4px', borderRadius: '12px', gap: '4px' }}>
          {[
            { id: 'compilatio_dashboard', label: 'Analítica & Métricas', icon: BarChart3 },
            { id: 'bandeja', label: `Solicitudes / Encargos (${similarityRequests.length})`, icon: List },
            { id: 'compilatio_list', label: `Registro Maestro (${compFilteredRecords.length})`, icon: FolderOpen },
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id as any)}
                style={{
                  padding: '8.5px 16px',
                  borderRadius: '9px',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '13px',
                  fontWeight: active ? 700 : 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '7px',
                  background: active ? 'white' : 'transparent',
                  color: active ? '#09843B' : 'var(--gray-600)',
                  boxShadow: active ? '0 2px 8px rgba(0,0,0,0.08)' : 'none',
                  transition: 'all 0.15s ease',
                }}
              >
                <Icon size={15} /> {t.label}
                {t.id === 'bandeja' && stats.pending > 0 && (
                  <span
                    style={{
                      padding: '1px 7px',
                      borderRadius: '999px',
                      fontSize: '10.5px',
                      fontWeight: 800,
                      background: '#DBEAFE',
                      color: '#1D4ED8',
                    }}
                  >
                    {stats.pending} en cola
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '9px 14px',
              borderRadius: '10px',
              border: '1px solid #CBD5E1',
              background: 'white',
              color: '#0F172A',
              fontSize: '13px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <RefreshCw size={15} /> Actualizar
          </button>

          <button
            type="button"
            onClick={activeTab === 'bandeja' ? handleExportArticlesExcel : handleExportCompilatioExcel}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '9px 14px',
              borderRadius: '10px',
              border: '1px solid #CBD5E1',
              background: 'white',
              color: '#0F172A',
              fontSize: '13px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <Download size={15} color="#059669" /> Excel ({activeTab === 'bandeja' ? filteredRequests.length : compFilteredRecords.length})
          </button>

          {canEdit && (
            <label
              style={{
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '7px',
                padding: '9px 14px',
                borderRadius: '10px',
                border: '1px solid #CBD5E1',
                background: 'white',
                color: '#0F172A',
                fontSize: '13px',
                fontWeight: 700,
              }}
            >
              <Upload size={15} color="#0E7490" /> {importingCsv ? 'Importando...' : 'Importar CSV'}
              <input
                type="file"
                accept=".csv"
                multiple
                style={{ display: 'none' }}
                disabled={importingCsv}
                onChange={(e) => {
                  handleImportCompilatioCsv(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>
          )}

          {canCreateEncargo && (
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '9px 16px',
                borderRadius: '10px',
                border: 'none',
                background: '#09843B',
                color: 'white',
                fontSize: '13px',
                fontWeight: 700,
                cursor: 'pointer',
                boxShadow: '0 4px 12px rgba(9,132,59,0.24)',
              }}
            >
              <Plus size={16} /> Nuevo encargo
            </button>
          )}
        </div>
      </div>

      <div>
        {toast && (
          <div
            style={{
              marginBottom: '16px',
              padding: '12px 16px',
              borderRadius: '12px',
              background: toast.startsWith('✅') ? '#ECFDF5' : '#FFFBEB',
              border: `1px solid ${toast.startsWith('✅') ? '#A7F3D0' : '#FDE68A'}`,
              color: toast.startsWith('✅') ? '#065F46' : '#92400E',
              fontSize: '13px',
              fontWeight: 700,
            }}
          >
            {toast}
          </div>
        )}

        {/* ==================================================================== */}
        {/* SHARED COMPILATIO SCOPE PILLS (Tabs 1 & 2)                           */}
        {/* ==================================================================== */}
        {isCompilatioTab && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap', marginBottom: '18px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '12px', fontWeight: 800, color: '#64748B', textTransform: 'uppercase' }}>
                Alcance del reporte:
              </span>
              {[
                { id: 'ALL', label: '🌎 Consolidado Anual (Todo)', count: compScopeCounts.total },
                { id: 'ARTICLES', label: '📄 Artículos y Capítulos Científicos', count: compScopeCounts.articlesAndChapters },
                { id: 'THESES', label: '🎓 Tesis Doctorales, Maestría y Proyectos', count: compScopeCounts.thesesAndProjects },
              ].map((pill) => {
                const active = compScope === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setCompScope(pill.id as any)}
                    style={{
                      padding: '8px 15px',
                      borderRadius: '999px',
                      cursor: 'pointer',
                      border: active ? '2px solid #09843B' : '1.5px solid #CBD5E1',
                      background: active ? '#09843B' : 'white',
                      color: active ? 'white' : '#1E293B',
                      fontWeight: 800,
                      fontSize: '12.5px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '7px',
                    }}
                  >
                    <span>{pill.label}</span>
                    <span
                      style={{
                        padding: '1px 8px',
                        borderRadius: '999px',
                        fontSize: '10.5px',
                        background: active ? 'rgba(255,255,255,0.22)' : '#F1F5F9',
                        color: active ? 'white' : '#475569',
                      }}
                    >
                      {pill.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {(compCollectionFilter !== 'all' || compReviewerFilter !== 'all') && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setCompCollectionFilter('all');
                  setCompReviewerFilter('all');
                }}
              >
                <X size={14} /> Limpiar filtro activo
              </button>
            )}
          </div>
        )}

        {/* ==================================================================== */}
        {/* TAB 1: CONSOLIDADO Y ANALÍTICA COMPILATIO 2026                       */}
        {/* ==================================================================== */}
        {activeTab === 'compilatio_dashboard' && (
          <div style={{ display: 'grid', gap: '20px' }}>
            {/* 5 Executive KPIs Unificados (Estilo Pagos APC / Scopus) */}
            <div
              style={{
                background: 'white',
                borderRadius: '18px',
                border: '1px solid var(--gray-200)',
                padding: '22px 24px',
                boxShadow: '0 4px 20px rgba(0,0,0,0.035)',
              }}
            >
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: '14px' }}>
                <div style={{ padding: '15px 16px', background: '#F8FAFC', borderRadius: '12px', borderLeft: '4px solid #0F172A' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>Documentos Auditados</div>
                  <div style={{ fontSize: '26px', fontWeight: 900, color: '#0F172A', marginTop: '4px', lineHeight: 1.1 }}>{compAnalytics.total}</div>
                  <div style={{ fontSize: '11.5px', color: '#475569', marginTop: '5px', fontWeight: 600 }}>
                    {compAnalytics.evaluatedCount} calificados en {compAnalytics.byCollection.length} carpetas
                  </div>
                </div>

                <div style={{ padding: '15px 16px', background: '#F0FDF4', borderRadius: '12px', borderLeft: '4px solid #09843B' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: '#166534', textTransform: 'uppercase' }}>Cumplimiento Meta (≤ 20%)</div>
                  <div style={{ fontSize: '26px', fontWeight: 900, color: '#09843B', marginTop: '4px', lineHeight: 1.1 }}>{compAnalytics.approvalRate}%</div>
                  <div style={{ fontSize: '11.5px', color: '#166534', marginTop: '5px', fontWeight: 600 }}>
                    {compAnalytics.approvedLe20} de {compAnalytics.evaluatedCount} cumplen · {compAnalytics.exceededGt20} ajustes
                  </div>
                </div>

                <div style={{ padding: '15px 16px', background: '#ECFEFF', borderRadius: '12px', borderLeft: '4px solid #0891B2' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: '#0E7490', textTransform: 'uppercase' }}>Promedio Similitud</div>
                  <div style={{ fontSize: '26px', fontWeight: 900, color: '#0E7490', marginTop: '4px', lineHeight: 1.1 }}>{compAnalytics.avgSim}%</div>
                  <div style={{ fontSize: '11.5px', color: '#155E75', marginTop: '5px', fontWeight: 600 }}>
                    Por debajo del tope institucional (20%)
                  </div>
                </div>

                <div style={{ padding: '15px 16px', background: '#EEF2FF', borderRadius: '12px', borderLeft: '4px solid #4F46E5' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: '#3730A3', textTransform: 'uppercase' }}>Auditoría Escritura IA</div>
                  <div style={{ fontSize: '26px', fontWeight: 900, color: '#4338CA', marginTop: '4px', lineHeight: 1.1 }}>{compAnalytics.withAiCount} docs</div>
                  <div style={{ fontSize: '11.5px', color: '#4338CA', marginTop: '5px', fontWeight: 600 }}>
                    Media potencial IA: {compAnalytics.avgAi}%
                  </div>
                </div>

                <div style={{ padding: '15px 16px', background: '#FFF7ED', borderRadius: '12px', borderLeft: '4px solid #EA580C' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: '#9A3412', textTransform: 'uppercase' }}>Textos Sospechosos</div>
                  <div style={{ fontSize: '26px', fontWeight: 900, color: '#C2410C', marginTop: '4px', lineHeight: 1.1 }}>{compAnalytics.avgSusp}%</div>
                  <div style={{ fontSize: '11.5px', color: '#9A3412', marginTop: '5px', fontWeight: 600 }}>
                    {compAnalytics.byReviewer.length} revisores del equipo activos
                  </div>
                </div>
              </div>
            </div>

            {/* Row 1 Charts: By Collection + By Reviewer */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(400px, 1fr))', gap: '18px' }}>
              <div className="card" style={{ padding: '20px 22px' }}>
                <h4 style={{ margin: '0 0 4px', fontSize: '15px', fontWeight: 800, color: '#0F172A' }}>
                  📂 Revisiones por Carpeta / Colección Compilatio (2026)
                </h4>
                <p style={{ margin: '0 0 14px', fontSize: '12px', color: '#64748B' }}>
                  Distribución entre las carpetas reportadas por el equipo editorial (similitud ≤ 20% vs ajustes)
                </p>
                <div style={{ width: '100%', height: Math.max(290, compAnalytics.byCollection.length * 26) }}>
                  <ResponsiveContainer initialDimension={{ width: 520, height: 260 }} minWidth={0}>
                    <BarChart data={compAnalytics.byCollection} layout="vertical" margin={{ left: 14, right: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                      <XAxis type="number" allowDecimals={false} fontSize={11} />
                      <YAxis type="category" dataKey="shortLabel" width={195} fontSize={11} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Bar dataKey="aprobados" name="Cumple similitud (≤ 20%)" stackId="a" fill="#09843B" radius={[0, 4, 4, 0]} />
                      <Bar dataKey="ajustes" name="Superó 20% (ajustar)" stackId="a" fill="#EF4444" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="card" style={{ padding: '20px 22px' }}>
                <h4 style={{ margin: '0 0 4px', fontSize: '15px', fontWeight: 800, color: '#0F172A' }}>
                  👩‍💼 Gestión Anual por Profesional del Equipo de Publicaciones
                </h4>
                <p style={{ margin: '0 0 14px', fontSize: '12px', color: '#64748B' }}>
                  Volumen de manuscritos científicos y tesis de posgrado auditados por cada integrante del equipo
                </p>
                <div style={{ width: '100%', height: 290 }}>
                  <ResponsiveContainer initialDimension={{ width: 520, height: 260 }} minWidth={0}>
                    <BarChart data={compAnalytics.byReviewer} margin={{ top: 10, right: 16, left: 0, bottom: 10 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                      <XAxis dataKey="shortName" fontSize={11} />
                      <YAxis allowDecimals={false} fontSize={11} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Bar dataKey="articulos" name="Artículos y Capítulos" stackId="a" fill="#0DB5CD" radius={[0, 0, 0, 0]} />
                      <Bar dataKey="tesisYProyectos" name="Tesis Doctorales / Grado" stackId="a" fill="#F6B221" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Row 2 Charts: Similarity Donut + AI Detection + Editorial Accompaniment Cases */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: '18px' }}>
              <div className="card" style={{ padding: '20px 22px' }}>
                <h4 style={{ margin: '0 0 4px', fontSize: '15px', fontWeight: 800, color: '#0F172A' }}>
                  🎯 Rangos de Similitud Textual
                </h4>
                <p style={{ margin: '0 0 10px', fontSize: '12px', color: '#64748B' }}>
                  Columna oficial <em>Similitudes</em> de Compilatio (meta ≤ 20%)
                </p>
                <div style={{ width: '100%', height: 215 }}>
                  <ResponsiveContainer initialDimension={{ width: 520, height: 260 }} minWidth={0}>
                    <PieChart>
                      <Pie
                        data={compAnalytics.simBuckets.filter((b) => b.count > 0)}
                        dataKey="count"
                        nameKey="range"
                        cx="50%"
                        cy="50%"
                        innerRadius={48}
                        outerRadius={78}
                        label={(e: any) => `${e.count}`}
                      >
                        {compAnalytics.simBuckets
                          .filter((b) => b.count > 0)
                          .map((entry, idx) => (
                            <Cell key={idx} fill={entry.color} />
                          ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div style={{ display: 'grid', gap: '6px', marginTop: '6px', borderTop: '1px solid #F1F5F9', paddingTop: '10px' }}>
                  {compAnalytics.simBuckets.map((b) => (
                    <div key={b.range} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
                        <span style={{ width: '9px', height: '9px', borderRadius: '50%', background: b.color }} />
                        {b.range}
                      </span>
                      <strong>{b.count} docs</strong>
                    </div>
                  ))}
                </div>
              </div>

              <div className="card" style={{ padding: '20px 22px' }}>
                <h4 style={{ margin: '0 0 4px', fontSize: '15px', fontWeight: 800, color: '#0F172A' }}>
                  🤖 Detección de Escritura Potencial con IA
                </h4>
                <p style={{ margin: '0 0 12px', fontSize: '12px', color: '#64748B' }}>
                  Diagnóstico orientativo de integridad científica ({compAnalytics.withAiCount} documentos evaluados con IA)
                </p>
                <div style={{ display: 'grid', gap: '11px', marginTop: '12px' }}>
                  {compAnalytics.aiBuckets.map((b) => {
                    const pct = Math.round((b.count / Math.max(1, compAnalytics.total)) * 100);
                    return (
                      <div key={b.range} style={{ fontSize: '12.5px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                          <span style={{ fontWeight: 700, color: '#1E293B' }}>{b.range}</span>
                          <span style={{ fontWeight: 800, color: b.color }}>{b.count} ({pct}%)</span>
                        </div>
                        <div style={{ height: '8px', background: '#F1F5F9', borderRadius: '999px', overflow: 'hidden' }}>
                          <div style={{ width: `${pct}%`, height: '100%', background: b.color, borderRadius: '999px' }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="card" style={{ padding: '20px 22px', borderLeft: '4px solid #09843B' }}>
                <h4 style={{ margin: '0 0 4px', fontSize: '15px', fontWeight: 800, color: '#064E24', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <TrendingDown size={17} /> Impacto del Acompañamiento (Antes → Después)
                </h4>
                <p style={{ margin: '0 0 12px', fontSize: '12px', color: '#64748B' }}>
                  Evidencia real en Compilatio de reducción de similitud y textos sospechosos tras retroalimentación editorial
                </p>
                <div style={{ display: 'grid', gap: '10px' }}>
                  {improvementCases.map((c, idx) => (
                    <div
                      key={idx}
                      style={{
                        padding: '10px 12px',
                        borderRadius: '10px',
                        background: '#F8FAFC',
                        border: '1px solid #E2E8F0',
                        fontSize: '12px',
                      }}
                    >
                      <div style={{ fontWeight: 800, color: '#0F172A', marginBottom: '4px', lineHeight: 1.3 }}>
                        {c.work}
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span style={{ color: '#DC2626', fontWeight: 700 }}>Antes: {c.beforeVal}%</span>
                        <span style={{ color: '#64748B' }}>→</span>
                        <span style={{ color: '#059669', fontWeight: 800, background: '#DCFCE7', padding: '2px 8px', borderRadius: '999px' }}>
                          Ajustado: {c.afterVal}% ({c.metric})
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Table of 12 Collections */}
            <div className="card" style={{ padding: '20px 24px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '15.5px', fontWeight: 800, color: '#0F172A' }}>
                    📑 Desglose Oficial por Carpeta / Colección Compilatio ({compAnalytics.byCollection.length})
                  </h3>
                  <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#64748B' }}>
                    Haz clic en cualquier carpeta para inspeccionar sus manuscritos o tesis en el Registro Maestro
                  </p>
                </div>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Carpeta / Colección</th>
                      <th>Facultad / Programa</th>
                      <th>Profesional Responsable</th>
                      <th style={{ textAlign: 'center' }}>Docs</th>
                      <th style={{ textAlign: 'center' }}>Cumplen ≤ 20%</th>
                      <th style={{ textAlign: 'center' }}>% Similitud Medio</th>
                      <th style={{ textAlign: 'center' }}>% IA Medio</th>
                      <th style={{ textAlign: 'center' }}>% Sospechoso Medio</th>
                    </tr>
                  </thead>
                  <tbody>
                    {compAnalytics.byCollection.map((col) => (
                      <tr
                        key={col.collectionId}
                        style={{ cursor: 'pointer' }}
                        onClick={() => {
                          setCompCollectionFilter(col.collectionId);
                          setActiveTab('compilatio_list');
                        }}
                      >
                        <td style={{ fontWeight: 800, color: '#0F172A' }}>{col.collectionLabel}</td>
                        <td style={{ fontSize: '12.5px', color: '#475569' }}>{col.faculty}</td>
                        <td style={{ fontSize: '12.5px', fontWeight: 600 }}>{col.reviewerName}</td>
                        <td style={{ textAlign: 'center', fontWeight: 800 }}>{col.total}</td>
                        <td style={{ textAlign: 'center', fontWeight: 800, color: '#09843B' }}>
                          {col.aprobados} / {col.evaluated}
                        </td>
                        <td style={{ textAlign: 'center', fontFamily: 'monospace', fontWeight: 800, color: '#0369A1' }}>
                          {col.avgSim != null ? `${col.avgSim}%` : '—'}
                        </td>
                        <td style={{ textAlign: 'center', fontFamily: 'monospace', fontWeight: 700, color: '#6D28D9' }}>
                          {col.avgAi != null ? `${col.avgAi}%` : '—'}
                        </td>
                        <td style={{ textAlign: 'center', fontFamily: 'monospace', color: '#B45309', fontWeight: 700 }}>
                          {col.avgSusp != null ? `${col.avgSusp}%` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ==================================================================== */}
        {/* TAB 2: REGISTRO MAESTRO COMPILATIO (126 DOCUMENTOS)                  */}
        {/* ==================================================================== */}
        {activeTab === 'compilatio_list' && (
          <div className="card" style={{ padding: '20px 24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '14px' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>
                  🗂️ Directorio Auditado en Compilatio Magister+ ({compFilteredRecords.length} de {compRecords.length} registros)
                </h3>
                <p style={{ margin: '2px 0 0', fontSize: '12.5px', color: '#64748B' }}>
                  Trazabilidad nominal por hash SHA-1 de Compilatio, carpeta, revisor, similitud textual, escritura IA y textos sospechosos
                </p>
              </div>
            </div>

            {/* Filter Bar */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(240px, 2fr) repeat(auto-fit, minmax(165px, 1fr))',
                gap: '10px',
                marginBottom: '16px',
              }}
            >
              <div className="search-bar" style={{ maxWidth: 'none' }}>
                <Search size={16} className="search-icon" />
                <input
                  type="text"
                  placeholder="Buscar por título del documento, autor, carpeta o ID SHA-1..."
                  value={compSearch}
                  onChange={(e) => setCompSearch(e.target.value)}
                />
              </div>

              <select
                className="form-select"
                value={compCollectionFilter}
                onChange={(e) => setCompCollectionFilter(e.target.value)}
              >
                <option value="all">Todas las carpetas ({uniqueCollections.length})</option>
                {uniqueCollections.map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>

              <select
                className="form-select"
                value={compReviewerFilter}
                onChange={(e) => setCompReviewerFilter(e.target.value)}
              >
                <option value="all">Todos los revisores ({uniqueReviewers.length})</option>
                {uniqueReviewers.map((rev) => (
                  <option key={rev} value={rev}>
                    {rev}
                  </option>
                ))}
              </select>

              <select
                className="form-select"
                value={compStatusFilter}
                onChange={(e) => setCompStatusFilter(e.target.value as any)}
              >
                <option value="all">Todos los dictámenes</option>
                <option value="aprobado">✅ Cumplen similitud (≤ 20%)</option>
                <option value="ajustes">⚠️ Superaron 20% similitud</option>
                <option value="alerta_ia">🤖 Escritura IA &gt; 30%</option>
              </select>
            </div>

            <div style={{ overflowX: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Carpeta / Tipo</th>
                    <th>Nombre del Documento / Obra</th>
                    <th>Profesional Revisor</th>
                    <th style={{ textAlign: 'center' }}>% Similitudes</th>
                    <th style={{ textAlign: 'center' }}>% IA Potencial</th>
                    <th style={{ textAlign: 'center' }}>% Sospechosos</th>
                    <th>Dictamen Similitud</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedCompRecords.map((r) => {
                    const simOk = r.similarityPct != null && r.similarityPct <= 20;
                    return (
                      <tr key={r.id}>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <div style={{ fontWeight: 700, fontSize: '12px', color: '#0F172A' }}>{r.collectionLabel}</div>
                          <div style={{ fontSize: '11px', color: '#64748B' }}>{r.docType}</div>
                        </td>
                        <td style={{ maxWidth: '390px' }}>
                          <div style={{ fontWeight: 700, fontSize: '13px', color: '#0F172A', lineHeight: 1.35 }}>
                            {r.fileName}
                          </div>
                          <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px', fontFamily: 'monospace' }}>
                            ID: {(r.docHash || '').slice(0, 12)}…
                            {r.inferredAuthor ? ` · Autor/Tesista: ${r.inferredAuthor}` : ''}
                          </div>
                        </td>
                        <td style={{ fontSize: '12.5px', color: '#334155', fontWeight: 600 }}>{r.reviewerName}</td>
                        <td style={{ textAlign: 'center' }}>
                          {r.similarityPct != null ? (
                            <span
                              style={{
                                fontFamily: 'monospace',
                                fontWeight: 800,
                                fontSize: '14px',
                                color: simOk ? '#059669' : '#DC2626',
                              }}
                            >
                              {r.similarityPct}%
                            </span>
                          ) : (
                            <span style={{ fontSize: '11.5px', color: '#94A3B8' }}>En proceso</span>
                          )}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          {r.aiPct != null ? (
                            <span
                              style={{
                                fontFamily: 'monospace',
                                fontWeight: 700,
                                fontSize: '13px',
                                color: r.aiPct > 30 ? '#D97706' : '#6D28D9',
                              }}
                            >
                              {r.aiPct}%
                            </span>
                          ) : (
                            <span style={{ fontSize: '11.5px', color: '#94A3B8' }}>—</span>
                          )}
                        </td>
                        <td style={{ textAlign: 'center', fontFamily: 'monospace', fontSize: '13px', color: '#475569' }}>
                          {r.suspiciousPct != null ? `${r.suspiciousPct}%` : '—'}
                        </td>
                        <td>
                          {r.similarityPct == null ? (
                            <span
                              style={{
                                padding: '3px 9px',
                                borderRadius: '999px',
                                fontSize: '11px',
                                fontWeight: 700,
                                background: '#F1F5F9',
                                color: '#475569',
                              }}
                            >
                              En proceso
                            </span>
                          ) : (
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                padding: '4px 10px',
                                borderRadius: '999px',
                                fontSize: '11px',
                                fontWeight: 800,
                                background: simOk ? '#ECFDF5' : '#FEF2F2',
                                color: simOk ? '#065F46' : '#991B1B',
                                border: `1px solid ${simOk ? '#A7F3D0' : '#FECACA'}`,
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {simOk ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}
                              {simOk ? 'Aprobado (≤ 20%)' : 'Ajustar (> 20%)'}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {compTotalPages > 1 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '14px', fontSize: '12.5px' }}>
                <span style={{ color: '#64748B' }}>
                  Página {compPage} de {compTotalPages}
                </span>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button
                    type="button"
                    disabled={compPage <= 1}
                    onClick={() => setCompPage((p) => p - 1)}
                    className="btn btn-secondary btn-sm"
                  >
                    Anterior
                  </button>
                  <button
                    type="button"
                    disabled={compPage >= compTotalPages}
                    onClick={() => setCompPage((p) => p + 1)}
                    className="btn btn-secondary btn-sm"
                  >
                    Siguiente
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ==================================================================== */}
        {/* TAB 3 & 4: BANDEJA DE SOLICITUDES EN TRAZABILIDAD ART + LINEAMIENTO  */}
        {/* ==================================================================== */}
        {(activeTab === 'bandeja' || activeTab === 'indicadores') && (
          <>
            <div className="stats-grid mb-6">
              <div className="stat-card" style={{ cursor: 'pointer' }} onClick={() => setStatusFilter('all')}>
                <div className="stat-info">
                  <h4>Solicitudes en Portal ART</h4>
                  <div className="stat-value">{stats.total}</div>
                  <div className="stat-subtitle">Sincronizadas con Trazabilidad</div>
                </div>
              </div>
              <div className="stat-card" style={{ cursor: 'pointer' }} onClick={() => setStatusFilter('pending')}>
                <div className="stat-info">
                  <h4>Pendientes en Cola</h4>
                  <div className="stat-value" style={{ color: '#1D4ED8' }}>
                    {stats.pending}
                  </div>
                  <div className="stat-subtitle">{stats.needsFixes} esperando ajustes del autor</div>
                </div>
              </div>
              <div className="stat-card" style={{ cursor: 'pointer' }} onClick={() => setStatusFilter('APROBADO')}>
                <div className="stat-info">
                  <h4>Aprobados (≤ 20%)</h4>
                  <div className="stat-value" style={{ color: 'var(--primary)' }}>
                    {stats.approved}
                  </div>
                  <div className="stat-subtitle">{stats.firstAttemptApproved} aprobados en 1er intento</div>
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-info">
                  <h4>Promedio Bandeja ART</h4>
                  <div className="stat-value" style={{ color: '#0F766E' }}>
                    {stats.avgPct === '—' ? `${compAnalytics.avgSim}%` : `${stats.avgPct}%`}
                  </div>
                  <div className="stat-subtitle">Tope Lineamiento 2026: 20%</div>
                </div>
              </div>
            </div>

            {loading ? (
              <p style={{ padding: '32px', textAlign: 'center', color: 'var(--gray-500)' }}>
                Cargando solicitudes de similitud...
              </p>
            ) : activeTab === 'indicadores' ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: '20px' }}>
                <div className="card" style={{ gridColumn: '1 / -1' }}>
                  <div className="card-header">
                    <h3>👩‍💼 Asignación Oficial por Facultad y Sede (Lineamiento de Publicación 2026)</h3>
                  </div>
                  <div className="card-body" style={{ padding: 0 }}>
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Profesional Responsable</th>
                          <th>Facultad / Sede Asignada</th>
                          <th>Revisiones Compilatio 2026</th>
                          <th>Expedientes ART Atendidos</th>
                          <th>En Cola ART</th>
                        </tr>
                      </thead>
                      <tbody>
                        {OFFICIAL_FACULTY_ASSIGNMENTS.map((fa) => {
                          const row = stats.byProfessional.find((p) => p.name === fa.professionalName) || {
                            atendidos: 0,
                            enCola: 0,
                          };
                          const compCnt = compRecords.filter(
                            (r) => r.reviewerName.toLowerCase() === fa.professionalName.toLowerCase()
                          ).length;
                          return (
                            <tr key={fa.key}>
                              <td style={{ fontWeight: 700 }}>{fa.professionalName}</td>
                              <td style={{ fontSize: '12.5px', color: 'var(--gray-600)' }}>{fa.canonicalFaculty}</td>
                              <td style={{ fontWeight: 800, color: '#0369A1' }}>{compCnt || '—'}</td>
                              <td style={{ fontWeight: 700, color: 'var(--primary)' }}>{row.atendidos}</td>
                              <td style={{ fontWeight: 700, color: row.enCola > 0 ? '#1D4ED8' : 'var(--gray-400)' }}>
                                {row.enCola}
                              </td>
                            </tr>
                          );
                        })}
                        {(() => {
                          const jfCnt = compRecords.filter(
                            (r) => r.reviewerName === 'Juan Fernando Piñerez Pérez'
                          ).length;
                          if (!jfCnt) return null;
                          return (
                            <tr style={{ background: '#F8FAFC' }}>
                              <td style={{ fontWeight: 700 }}>Juan Fernando Piñerez Pérez</td>
                              <td style={{ fontSize: '12.5px', color: 'var(--gray-600)' }}>
                                Apoyo Editorial Transversal (Doctorados, Maestrías y Multifacultad / Salud)
                              </td>
                              <td style={{ fontWeight: 800, color: '#0369A1' }}>{jfCnt}</td>
                              <td style={{ fontWeight: 700, color: 'var(--primary)' }}>0</td>
                              <td style={{ fontWeight: 700, color: 'var(--gray-400)' }}>0</td>
                            </tr>
                          );
                        })()}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            ) : (
              <>
                <div className="card mb-6">
                  <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                      <div className="flex gap-2" style={{ flexWrap: 'wrap' }}>
                        {[
                          { key: 'all', label: `Todas (${similarityRequests.length})` },
                          { key: 'pending', label: `⏳ En cola (${stats.pending})` },
                          { key: 'REQUIERE_AJUSTES', label: `⚠️ Requiere ajustes (${stats.needsFixes})` },
                          { key: 'APROBADO', label: `✅ Aprobados ≤20% (${stats.approved})` },
                          { key: 'RECHAZADO_MAX_INTENTOS', label: `🛑 Tope 3 intentos (${stats.rejectedMax})` },
                        ].map((b) => (
                          <button
                            key={b.key}
                            type="button"
                            className={`btn btn-sm ${statusFilter === b.key ? 'btn-primary' : 'btn-secondary'}`}
                            onClick={() => setStatusFilter(b.key)}
                          >
                            {b.label}
                          </button>
                        ))}
                      </div>

                      {myAssignment && (
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', fontWeight: 600, cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={onlyMyAssigned}
                            onChange={(e) => setOnlyMyAssigned(e.target.checked)}
                          />
                          Solo mi bandeja ({shortFaculty(myAssignment.canonicalFaculty)})
                        </label>
                      )}
                    </div>

                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                      <div className="search-bar" style={{ flex: '1 1 280px', maxWidth: '420px' }}>
                        <Search size={17} className="search-icon" />
                        <input
                          type="text"
                          placeholder="Buscar por código ART, investigador, cédula, manuscrito o revista..."
                          value={searchTerm}
                          onChange={(e) => setSearchTerm(e.target.value)}
                        />
                      </div>
                      <select
                        className="form-select"
                        style={{ width: 'auto', fontSize: '13px' }}
                        value={facultyFilter}
                        onChange={(e) => setFacultyFilter(e.target.value)}
                      >
                        <option value="all">Todas las Facultades</option>
                        {CANONICAL_FACULTIES.map((f) => (
                          <option key={f} value={f}>
                            {shortFaculty(f)}
                          </option>
                        ))}
                      </select>
                      <select
                        className="form-select"
                        style={{ width: 'auto', fontSize: '13px' }}
                        value={campusFilter}
                        onChange={(e) => setCampusFilter(e.target.value)}
                      >
                        <option value="all">Ambas Sedes</option>
                        <option value="Barranquilla">Barranquilla</option>
                        <option value="Cúcuta">Cúcuta</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div className="card">
                  <div className="card-body" style={{ padding: 0, overflowX: 'auto' }}>
                    {filteredRequests.length === 0 ? (
                      <div className="empty-state" style={{ padding: '48px 24px' }}>
                        <div className="empty-icon">🔍</div>
                        <h3>No hay solicitudes activas en la Bandeja ART para este filtro</h3>
                        <p>
                          Consulta las <strong>{compRecords.length} revisiones anuales ejecutadas en Compilatio</strong> en las dos primeras pestañas, o registra una nueva solicitud vinculada a Trazabilidad de Artículos.
                        </p>
                      </div>
                    ) : (
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Expediente</th>
                            <th>Manuscrito y Revista Destino</th>
                            <th>Investigador / Facultad</th>
                            <th>Profesional Asignado</th>
                            <th>Intento</th>
                            <th>% Similitud</th>
                            <th>Estado</th>
                            <th>Acción</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredRequests.map((art) => {
                            const sim = art.similarityService;
                            const st = STATUS_META[sim?.status || 'SOLICITADO'] || STATUS_META.SOLICITADO;
                            const pct = sim?.latestPercentage;
                            return (
                              <tr key={art.id}>
                                <td style={{ whiteSpace: 'nowrap' }}>
                                  <div style={{ fontFamily: 'monospace', fontWeight: 800, fontSize: '12.5px', color: 'var(--primary)' }}>
                                    {art.articleCode}
                                  </div>
                                  <div style={{ fontSize: '11px', color: 'var(--gray-400)' }}>
                                    {(sim?.requestedAt || art.createdAt || '').slice(0, 10)}
                                  </div>
                                </td>
                                <td style={{ maxWidth: '320px' }}>
                                  <div style={{ fontWeight: 700, fontSize: '13px', color: 'var(--gray-900)', lineHeight: 1.35 }}>
                                    {art.title}
                                  </div>
                                  <div style={{ fontSize: '11.5px', color: 'var(--gray-500)', marginTop: '2px' }}>
                                    {art.journalName} · <strong>{art.quartile}</strong> · {art.language}
                                  </div>
                                </td>
                                <td>
                                  <div style={{ fontWeight: 600, fontSize: '13px' }}>{art.authorName}</div>
                                  <div style={{ fontSize: '11.5px', color: 'var(--gray-500)' }}>
                                    {shortFaculty(art.faculty)} · {art.campus}
                                  </div>
                                </td>
                                <td style={{ fontSize: '12.5px', color: 'var(--gray-700)' }}>
                                  {art.assignedProfessionalName}
                                </td>
                                <td style={{ textAlign: 'center', fontFamily: 'monospace', fontWeight: 700 }}>
                                  {sim?.currentAttempt || sim?.attempts?.length || 1} / 3
                                </td>
                                <td style={{ textAlign: 'center' }}>
                                  {pct != null ? (
                                    <span
                                      style={{
                                        fontFamily: 'monospace',
                                        fontWeight: 800,
                                        fontSize: '14px',
                                        color: pct <= 20 ? '#059669' : '#DC2626',
                                      }}
                                    >
                                      {pct}%
                                    </span>
                                  ) : (
                                    <span style={{ fontSize: '12px', color: 'var(--gray-400)' }}>Pendiente</span>
                                  )}
                                </td>
                                <td>
                                  <span
                                    style={{
                                      display: 'inline-block',
                                      padding: '4px 9px',
                                      borderRadius: '999px',
                                      fontSize: '11.5px',
                                      fontWeight: 700,
                                      background: st.bg,
                                      color: st.color,
                                      border: `1px solid ${st.border}`,
                                      whiteSpace: 'nowrap',
                                    }}
                                  >
                                    {st.label}
                                  </span>
                                </td>
                                <td>
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => setSelectedId(art.id)}
                                  >
                                    {canEdit ? 'Gestionar' : 'Ver detalle'}
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>
              </>
            )}
          </>
        )}
      </div>

      {/* ===================== MODAL GESTIÓN DE SIMILITUD (HISTORIAL DE INTENTOS + CALIFICACIÓN) ===================== */}
      {selectedArticle && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.55)',
            zIndex: 200,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
          onClick={() => setSelectedId(null)}
        >
          <div
            className="card"
            style={{ width: '100%', maxWidth: '760px', maxHeight: '90vh', overflowY: 'auto' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                  <span style={{ fontFamily: 'monospace', fontWeight: 800, color: 'var(--primary)', fontSize: '13px' }}>
                    {selectedArticle.articleCode}
                  </span>
                  <span className="badge badge-neutral">{selectedArticle.campus}</span>
                  <span className="badge badge-info">{selectedArticle.quartile}</span>
                </div>
                <h3 style={{ fontSize: '16px', margin: 0 }}>{selectedArticle.title}</h3>
                <div style={{ fontSize: '12.5px', color: 'var(--gray-500)', marginTop: '4px' }}>
                  Investigador: <strong>{selectedArticle.authorName}</strong> ({selectedArticle.docId || 'Sin CC'}) ·{' '}
                  {shortFaculty(selectedArticle.faculty)} · Profesional: <strong>{selectedArticle.assignedProfessionalName}</strong>
                </div>
              </div>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setSelectedId(null)}>
                <X size={18} />
              </button>
            </div>

            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
              <div>
                <h4 style={{ fontSize: '13.5px', fontWeight: 700, marginBottom: '10px', color: 'var(--gray-800)' }}>
                  📂 Historial de Intentos de Similitud ({selectedArticle.similarityService.attempts.length} de 3 permitidos)
                </h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {selectedArticle.similarityService.attempts.length === 0 ? (
                    <div style={{ fontSize: '12.5px', color: 'var(--gray-500)', fontStyle: 'italic' }}>
                      Sin rondas previas registradas; califique abajo el Intento 1/3.
                    </div>
                  ) : (
                    selectedArticle.similarityService.attempts.map((att) => (
                      <div
                        key={att.attemptNumber}
                        style={{
                          padding: '12px 14px',
                          borderRadius: '10px',
                          background: 'var(--gray-50)',
                          border: '1px solid var(--gray-200)',
                          fontSize: '12.5px',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                          <strong>
                            Intento {att.attemptNumber}/3 · Radicado: {att.submittedAt?.slice(0, 10)}
                          </strong>
                          {att.similarityPct != null ? (
                            <span
                              style={{
                                fontWeight: 800,
                                color: att.passed ? '#059669' : '#DC2626',
                              }}
                            >
                              Resultado: {att.similarityPct}% ({att.passed ? 'APROBADO ≤ 20%' : 'SUPERÓ 20%'})
                            </span>
                          ) : (
                            <span style={{ color: '#1D4ED8', fontWeight: 700 }}>Pendiente de evaluar</span>
                          )}
                        </div>
                        {att.authorNotes && (
                          <div style={{ marginTop: '4px', color: 'var(--gray-600)' }}>
                            Nota del autor: {att.authorNotes}
                          </div>
                        )}
                        {att.observations && (
                          <div style={{ marginTop: '4px', color: 'var(--gray-700)' }}>
                            Observación Publicaciones ({att.reviewedBy}): <em>{att.observations}</em>
                          </div>
                        )}
                        <div style={{ display: 'flex', gap: '10px', marginTop: '8px', flexWrap: 'wrap' }}>
                          {att.manuscriptUrl && (
                            <a
                              href={att.manuscriptUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn btn-secondary btn-sm"
                            >
                              <FileText size={13} /> Manuscrito ({att.manuscriptName || 'Ver archivo'})
                            </a>
                          )}
                          {att.reportPdfUrl && (
                            <a
                              href={att.reportPdfUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn btn-secondary btn-sm"
                              style={{ color: 'var(--primary)', fontWeight: 700 }}
                            >
                              <ShieldCheck size={13} /> Reporte PDF Compilatio ({att.reportPdfName || 'Descargar'})
                            </a>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {canEdit && (
                <div
                  style={{
                    padding: '16px',
                    borderRadius: '12px',
                    background: '#F8FAFC',
                    border: '1px solid var(--gray-200)',
                  }}
                >
                  <h4 style={{ fontSize: '14px', fontWeight: 800, marginBottom: '12px', color: 'var(--gray-900)' }}>
                    ✅ Registrar Resultado Compilatio (Intento actual:{' '}
                    {Math.max(1, selectedArticle.similarityService.attempts.length)}/3)
                  </h4>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
                    <div>
                      <label className="form-label">% de Similitud obtenido *</label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="0.1"
                        className="form-input"
                        placeholder="Ej: 6.4"
                        value={pctInput}
                        onChange={(e) => setPctInput(e.target.value)}
                      />
                      <span style={{ fontSize: '11px', color: 'var(--gray-500)' }}>
                        ≤ 20% aprueba automáticamente el Lineamiento L5.
                      </span>
                    </div>

                    <div>
                      <label className="form-label">Adjuntar Certificado / Reporte PDF Compilatio</label>
                      <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer', width: '100%', justifyContent: 'center' }}>
                        <Upload size={14} />{' '}
                        {uploadingKind === 'similitud_pdf'
                          ? 'Subiendo PDF...'
                          : reportFile
                            ? `Adjunto: ${reportFile.fileName}`
                            : 'Seleccionar PDF de similitud'}
                        <input
                          type="file"
                          accept=".pdf"
                          style={{ display: 'none' }}
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const up = await uploadAttachment(selectedArticle.articleCode, 'similitud_pdf', f);
                            setReportFile(up);
                          }}
                        />
                      </label>
                    </div>
                  </div>

                  <div style={{ marginTop: '10px' }}>
                    <label className="form-label">Observaciones / Recomendaciones al investigador</label>
                    <textarea
                      className="form-input"
                      rows={2}
                      placeholder="Ej: Excluidas referencias y citas textuales menores a 1%; cumple criterios institucionales."
                      value={obsInput}
                      onChange={(e) => setObsInput(e.target.value)}
                    />
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '14px', flexWrap: 'wrap', gap: '8px' }}>
                    <Link href="/articulos" className="btn btn-secondary btn-sm">
                      Ver en Trazabilidad de Artículos <ExternalLink size={13} />
                    </Link>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={busy}
                      onClick={handleSaveSimilarityReview}
                    >
                      {busy ? 'Guardando...' : 'Guardar Dictamen de Similitud'}
                    </button>
                  </div>
                </div>
              )}

              {canEdit &&
                selectedArticle.similarityService.status === 'REQUIERE_AJUSTES' &&
                selectedArticle.similarityService.attempts.length < 3 && (
                  <div
                    style={{
                      padding: '14px 16px',
                      borderRadius: '12px',
                      background: '#FFFBEB',
                      border: '1px solid #FDE68A',
                    }}
                  >
                    <h4 style={{ fontSize: '13.5px', fontWeight: 800, color: '#92400E', marginBottom: '8px' }}>
                      🔄 Radicar Manuscrito Corregido (Abrir Intento {selectedArticle.similarityService.attempts.length + 1}/3)
                    </h4>
                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                      <input
                        type="text"
                        className="form-input"
                        style={{ flex: '1 1 240px' }}
                        placeholder="Nota sobre la nueva versión corregida por el autor..."
                        value={newAttemptNotes}
                        onChange={(e) => setNewAttemptNotes(e.target.value)}
                      />
                      <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
                        <Upload size={13} />{' '}
                        {newAttemptFile ? newAttemptFile.fileName : 'Adjuntar manuscrito v' + (selectedArticle.similarityService.attempts.length + 1)}
                        <input
                          type="file"
                          accept=".doc,.docx,.pdf"
                          style={{ display: 'none' }}
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const up = await uploadAttachment(selectedArticle.articleCode, 'manuscrito_corregido', f);
                            setNewAttemptFile(up);
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={busy}
                        onClick={handleSubmitNewAttempt}
                      >
                        Abrir Intento {selectedArticle.similarityService.attempts.length + 1}/3
                      </button>
                    </div>
                  </div>
                )}
            </div>
          </div>
        </div>
      )}

      {/* ===================== MODAL NUEVA SOLICITUD DE SIMILITUD ===================== */}
      {showCreateModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.55)',
            zIndex: 200,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
          onClick={() => setShowCreateModal(false)}
        >
          <div
            className="card"
            style={{ width: '100%', maxWidth: '720px', maxHeight: '90vh', overflowY: 'auto' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0 }}>🔍 Nuevo Encargo de Similitud (Compilatio Magister+)</h3>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setShowCreateModal(false)}>
                <X size={18} />
              </button>
            </div>

            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div className="flex gap-2" style={{ flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`btn btn-sm ${createMode === 'new_article' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setCreateMode('new_article')}
                >
                  📄 Nuevo manuscrito científico (crea expediente ART)
                </button>
                {articlesWithoutSimilarity.length > 0 && (
                  <button
                    type="button"
                    className={`btn btn-sm ${createMode === 'existing_article' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setCreateMode('existing_article')}
                  >
                    🔗 Activar sobre expediente ART existente ({articlesWithoutSimilarity.length})
                  </button>
                )}
                <button
                  type="button"
                  className={`btn btn-sm ${createMode === 'direct_compilatio' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setCreateMode('direct_compilatio')}
                >
                  🎓 Tesis / Capítulo / Registro directo
                </button>
              </div>

              {createMode === 'direct_compilatio' && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', padding: '12px 14px', borderRadius: '10px', background: '#EFF6FF', border: '1px solid #BFDBFE' }}>
                  <div>
                    <label className="form-label">Tipo de Obra *</label>
                    <select className="form-select" value={directDocType} onChange={(e) => setDirectDocType(e.target.value)}>
                      <option value="Tesis Posgrado / Doctoral">Tesis Posgrado / Doctoral</option>
                      <option value="Trabajo de Grado / Proyecto">Trabajo de Grado / Proyecto</option>
                      <option value="Capítulo de Libro">Capítulo de Libro</option>
                      <option value="Artículo Científico">Artículo Científico</option>
                    </select>
                  </div>
                  <div>
                    <label className="form-label">% Textos IA (opcional)</label>
                    <input type="number" min={0} max={100} step="0.1" className="form-input" placeholder="Ej: 14.2" value={directAiPct} onChange={(e) => setDirectAiPct(e.target.value)} />
                  </div>
                  <div>
                    <label className="form-label">% Textos Sospechosos (opcional)</label>
                    <input type="number" min={0} max={100} step="0.1" className="form-input" placeholder="Ej: 4.5" value={directSuspiciousPct} onChange={(e) => setDirectSuspiciousPct(e.target.value)} />
                  </div>
                </div>
              )}

              {createMode === 'existing_article' ? (
                <div>
                  <label className="form-label">Selecciona el expediente existente en Trazabilidad *</label>
                  <select
                    className="form-select"
                    value={existingTargetId}
                    onChange={(e) => setExistingTargetId(e.target.value)}
                  >
                    <option value="">-- Seleccionar artículo --</option>
                    {articlesWithoutSimilarity.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.articleCode} · {a.authorName} — {a.title.slice(0, 75)}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <>
                  <div
                    style={{
                      padding: '12px 14px',
                      borderRadius: '10px',
                      background: '#F0FDF4',
                      border: '1px solid #BBF7D0',
                    }}
                  >
                    <label className="form-label" style={{ color: '#166534' }}>
                      Autocompletar docente desde Directorio de Investigadores (Cédula o Correo @unisimon.edu.co)
                    </label>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="Ej: 72272582 o nombre@unisimon.edu.co"
                        value={lookupInput}
                        onChange={(e) => setLookupInput(e.target.value)}
                      />
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={handleLookupResearcher}
                        disabled={lookingUp}
                      >
                        <UserCheck size={14} /> {lookingUp ? 'Buscando...' : 'Buscar'}
                      </button>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
                    <div>
                      <label className="form-label">Investigador Principal *</label>
                      <input
                        type="text"
                        className="form-input"
                        value={form.authorName}
                        onChange={(e) => setForm({ ...form, authorName: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="form-label">Cédula</label>
                      <input
                        type="text"
                        className="form-input"
                        value={form.docId}
                        onChange={(e) => setForm({ ...form, docId: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="form-label">Correo Institucional</label>
                      <input
                        type="email"
                        className="form-input"
                        value={form.authorEmail}
                        onChange={(e) => setForm({ ...form, authorEmail: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="form-label">Sede</label>
                      <select
                        className="form-select"
                        value={form.campus}
                        onChange={(e) => setForm({ ...form, campus: e.target.value as 'Barranquilla' | 'Cúcuta' })}
                      >
                        <option value="Barranquilla">Barranquilla</option>
                        <option value="Cúcuta">Cúcuta</option>
                      </select>
                    </div>
                    <div style={{ gridColumn: 'span 2' }}>
                      <label className="form-label">Facultad (asigna automáticamente profesional responsable)</label>
                      <select
                        className="form-select"
                        value={form.faculty}
                        onChange={(e) => setForm({ ...form, faculty: e.target.value })}
                      >
                        {CANONICAL_FACULTIES.map((f) => (
                          <option key={f} value={f}>
                            {f}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="form-label">Título del Manuscrito *</label>
                    <input
                      type="text"
                      className="form-input"
                      value={form.title}
                      onChange={(e) => setForm({ ...form, title: e.target.value })}
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
                    <div>
                      <label className="form-label">Revista Destino</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="Ej: Heliyon / Sustainability"
                        value={form.journalName}
                        onChange={(e) => setForm({ ...form, journalName: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="form-label">Cuartil Estimado</label>
                      <select
                        className="form-select"
                        value={form.quartile}
                        onChange={(e) => setForm({ ...form, quartile: e.target.value })}
                      >
                        <option value="Q1">Q1</option>
                        <option value="Q2">Q2</option>
                        <option value="Q3">Q3</option>
                        <option value="Q4">Q4</option>
                        <option value="S/C">S/C</option>
                      </select>
                    </div>
                    <div>
                      <label className="form-label">Idioma</label>
                      <select
                        className="form-select"
                        value={form.language}
                        onChange={(e) => setForm({ ...form, language: e.target.value })}
                      >
                        <option value="Inglés">Inglés</option>
                        <option value="Español">Español</option>
                        <option value="Portugués">Portugués</option>
                      </select>
                    </div>
                  </div>

                  <div
                    style={{
                      padding: '12px 14px',
                      borderRadius: '10px',
                      background: 'var(--gray-50)',
                      border: '1px solid var(--gray-200)',
                    }}
                  >
                    <div style={{ fontSize: '12.5px', fontWeight: 700, marginBottom: '8px' }}>
                      Opcional: Si ya corriste Compilatio, puedes dejar calificado el % y reporte PDF de una vez
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px' }}>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="0.1"
                        className="form-input"
                        placeholder="% Similitud (dejar vacío si queda en cola)"
                        value={form.similarityPct}
                        onChange={(e) => setForm({ ...form, similarityPct: e.target.value })}
                      />
                      <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer', justifyContent: 'center' }}>
                        <Upload size={14} />{' '}
                        {createReportFile ? createReportFile.fileName : 'Subir PDF Reporte Compilatio'}
                        <input
                          type="file"
                          accept=".pdf"
                          style={{ display: 'none' }}
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const up = await uploadAttachment('nuevo_similitud', 'similitud_pdf', f);
                            setCreateReportFile(up);
                          }}
                        />
                      </label>
                    </div>
                  </div>
                </>
              )}

              <div>
                <label className="form-label">Adjuntar Manuscrito Word/PDF (opcional)</label>
                <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
                  <Upload size={14} />{' '}
                  {createManuscriptFile ? createManuscriptFile.fileName : 'Seleccionar archivo del manuscrito'}
                  <input
                    type="file"
                    accept=".doc,.docx,.pdf"
                    style={{ display: 'none' }}
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const up = await uploadAttachment('manuscrito', 'manuscrito_similitud', f);
                      setCreateManuscriptFile(up);
                    }}
                  />
                </label>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '8px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowCreateModal(false)}>
                  Cancelar
                </button>
                <button type="button" className="btn btn-primary" disabled={busy} onClick={handleCreateRequest}>
                  {busy ? 'Guardando...' : 'Registrar Solicitud de Similitud'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
