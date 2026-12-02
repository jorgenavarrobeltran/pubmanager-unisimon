'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { OFFICIAL_UNISIMON_FACULTIES, normalizeUnisimonFaculty } from '@/lib/unisimonFaculties';
import { generateAPCWordReport } from '@/lib/apcWordGenerator';
import { exportAPCToExcel } from '@/lib/apcExcelGenerator';
import PipelineAfidWorkspace from '@/components/PipelineAfidWorkspace';
import ReadAndPublishAdvisor from '@/components/ReadAndPublishAdvisor';
import {
  BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  Legend, Line, ComposedChart, Area
} from 'recharts';
import {
  Receipt, Plus, Search, Filter, Download, FileText,
  DollarSign, Award, BookOpen, Users, Building2,
  TrendingUp, CheckCircle2, Clock, AlertTriangle,
  ExternalLink, ChevronLeft, ChevronRight, X, Edit,
  ShieldCheck, Info, Sparkles, Layers, SlidersHorizontal,
  RefreshCw
} from 'lucide-react';

/* ---------- Types ---------- */
interface APCPayment {
  id: string;
  year: number;
  consecutive?: number;
  investigador: string;
  investigador_principal?: string | null;
  investigador_original?: string | null;
  cedula?: string | null;
  orcid?: string | null;
  scopus_author_id?: string | null;
  scopus_author_ids?: string[];
  fecha_autorizacion?: string | null;
  autorizado_por?: string | null;
  articulo: string;
  revista: string;
  issn?: string | null;
  beneficiario: string;
  valor_factura_divisa?: string | null;
  moneda?: string | null;
  monto_divisa?: number | null;
  consecutivo_factura?: string | null;
  codigo_interno?: string | null;
  orden_compra?: string | null;
  fecha_pago?: string | null;
  cuartil: string;
  estado_solicitud?: string;
  estado_final: string;
  valor_pagado_pesos: number;
  valor_retenido_pesos?: number;
  fuente_cop?: 'TESORERIA_REAL' | 'TRM_FECHA_PAGO' | 'TRM_PROYECTADA' | 'NO_APLICA' | string;
  es_proyectado?: boolean;
  trm_aplicada?: number | null;
  tasa_divisa_usd?: number | null;
  tasa_divisa_cop?: number | null;
  monto_usd_equivalente?: number | null;
  en_scopus?: boolean;
  en_scopus_afid_unisimon?: boolean;
  scopus_eid?: string | null;
  scopus_doi?: string | null;
  scopus_cover_date?: string | null;
  scopus_cited_by?: number;
  estado_publicacion?: 'EN_SCOPUS_UNISIMON' | 'EN_SCOPUS_OTRO_AFID' | 'PUBLICADO_AUN_NO_SCOPUS' | 'EN_PRENSA_O_PROCESO' | 'NO_APLICA' | string;
  pais_origen?: string | null;
  link_publicacion?: string | null;
  programa_academico?: string | null;
  facultad: string;
  centro_investigacion?: string | null;
  autor_correspondencia?: string | null;
  afiliacion_institucional?: string | null;
  grupo_investigacion?: string | null;
  vinculado_grupo?: string | null;
  observaciones?: string | null;
  sdg_goals?: number[];
  sdg_source?: string | null;
  sdg_details?: Array<{ sdg: number; score?: number; label?: string }>;
}

function isExcludedApcStatus(status?: string | null): boolean {
  if (!status) return false;
  const s = status.toUpperCase().trim();
  return (
    s.includes('NO AVALAD') ||
    s.includes('NO APROBAD') ||
    s.includes('ANULAD') ||
    s.includes('NO PROCEDER') ||
    s === 'DEVUELTA'
  );
}

interface APCAnnualBudget {
  year: number;
  allocated_budget: number;
  notes?: string;
}

const QUARTILE_COLORS: Record<string, string> = {
  Q1: '#10B981', // Emerald
  Q2: '#3B82F6', // Blue
  Q3: '#F59E0B', // Amber
  Q4: '#8B5CF6', // Purple
  'S/C': '#94A3B8', // Slate
};

const STATUS_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  PAGADA: { bg: '#ECFDF5', text: '#065F46', border: '#A7F3D0' },
  'EN PROCESO': { bg: '#EFF6FF', text: '#1E40AF', border: '#BFDBFE' },
  ATENDIDA: { bg: '#F0FDF4', text: '#166534', border: '#BBF7D0' },
  PENDIENTE: { bg: '#FFFBEB', text: '#B45309', border: '#FCD34D' },
  REEMBOLSO: { bg: '#FAF5FF', text: '#6B21A8', border: '#E9D5FF' },
  DEVUELTA: { bg: '#FEF2F2', text: '#991B1B', border: '#FECACA' },
  'NO AVALADA': { bg: '#FEF2F2', text: '#991B1B', border: '#FECACA' },
  'NO APROBADO': { bg: '#FEF2F2', text: '#991B1B', border: '#FECACA' },
  ANULADA: { bg: '#F1F5F9', text: '#475569', border: '#CBD5E1' },
};

const PAGE_SIZE = 15;

function normalizeFacultyName(rawFaculty?: string | null, rawProgram?: string | null): string {
  return normalizeUnisimonFaculty(rawFaculty, rawProgram, { fallback: 'Sin Facultad Asignada' });
}

function normalizeSearchText(str?: string | null): string {
  if (!str) return '';
  return String(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeResearcherName(name: string, cedula?: string | null, precomputed?: string | null): string {
  if (precomputed && precomputed.trim()) return precomputed.trim();
  if (!name) return 'Desconocido';

  let base = name
    .replace(/^\d+\s+/, '')
    .replace(/\(.*?\)/g, ' ')
    .replace(/-REVISAR\s+AUTOR.*/i, '')
    .replace(/\bproyecto\b/gi, '')
    .replace(/\b(y\s+equipo|y\s+quipo|y\s+otros|equipo)\b.*/i, '')
    .replace(/^dr\.?\s+/i, '')
    .replace(/^dra\.?\s+/i, '');

  if (base.includes(',') || base.includes('&')) {
    base = base.split(/,|&/)[0];
  }
  base = base.replace(/([a-záéíóúñ])y$/i, '$1').replace(/\s+/g, ' ').trim();

  const s = base
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/-/g, ' ')
    .replace(/\./g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const words = new Set(s.split(' ').filter(Boolean));
  const has = (...ws: string[]) => ws.every(w => words.has(w));
  const hasAny = (...ws: string[]) => ws.some(w => words.has(w));
  const cedDigits = String(cedula || '').replace(/\D/g, '');

  if (has('VALMORE', 'BERMUDEZ') || cedDigits === '668776') return 'Valmore Bermúdez Pirela';
  if (has('EDUARDO', 'NAVARRO')) return 'Eduardo Ignacio Navarro Jiménez';
  if (has('INDIANA', 'ROJAS')) return 'Indiana Luz Rojas Torres';
  if (has('HERNAN', 'GUILLEN')) return 'Hernán Felipe Guillén Burgos';
  if (has('ELKIN', 'NAVARRO')) return 'Elkin Navarro Quiroz';
  if (hasAny('ROOSVEL', 'ROOSVELT') && has('SOTO')) return 'Roosvel Soto Díaz';
  if (has('HENRY', 'GONZALEZ')) return 'Henry Joseth González Torres';
  if (has('LEONARDO', 'PACHECO')) return 'Leonardo Pacheco Londoño';
  if (has('HERNAN', 'HERNANDEZ')) return 'Hernán Hernández Herrera';
  if (has('MIGUEL', 'URINA')) return 'Miguel Urina Triana';
  if (has('ANDERSON') && hasAny('DIAZ', 'DIAS')) return 'Anderson Díaz Pérez';
  if (has('JUAN', 'GABRIEL', 'RIVERA')) return 'Juan Gabriel Rivera Alvarado';
  if (hasAny('GLORIA', 'GLORA') && has('LASTRE')) return 'Gloria Helena Lastre Amell';
  if (has('JUAN', 'DIEGO', 'ALBARRACIN')) return 'Juan Diego Hernández Albarracín';
  if (has('JUAN', 'DIEGO', 'HERNANDEZ')) return 'Juan Diego Hernández Lalinde';
  if (has('LISANDRO', 'PACHECO')) return 'Lisandro Pacheco Lugo';
  if (has('MARICARMEN', 'CHACIN')) return 'Maricarmen Chacín González';
  if (has('VIRGINIA', 'PAREDES')) return 'Virginia Nathaly Paredes Méndez';
  if (has('ADOLFO', 'PIMIENTA')) return 'Adolfo Javier Pimienta Acosta';
  if (has('CARMEN', 'CARRERO')) return 'Carmen Carrero González';
  if (has('NEIDA', 'ALBORNOZ')) return 'Neida Coromoto Albornoz Arias';
  if (has('ALEXANDER', 'PULIDO')) return 'Alexander D. Pulido Rojano';
  if (has('ANTONIO', 'ACOSTA')) return 'Antonio J. Acosta Hoyos';
  if (has('ANTONIO', 'BRAVO')) return 'Antonio José Bravo Valero';
  if (has('DIEGO', 'RIVERA')) return 'Diego Andrés Rivera Porras';
  if (hasAny('JUDITH', 'JUDIH') && has('MARTINEZ')) return 'Judith Cristina Martínez Royert';
  if (has('LIZETH', 'REYES')) return 'Lizeth Reyes Ruiz';
  if (has('CUBEROS')) return 'María Antonia Cuberos de Quintero';
  if (has('MIGUEL', 'VERA')) return 'Miguel Ángel Vera';
  if (hasAny('MYRIAM', 'MIRIAM') && has('ORTIZ')) return 'Myriam Esther Ortiz Padilla';
  if (has('SANDRA', 'CARRILLO')) return 'Sandra Milena Carrillo Sierra';
  if (has('ANA', 'COAVAS')) return 'Ana Leonidas Coavas Martínez';
  if (has('CAMILO', 'GONZALEZ')) return 'Camilo Andrés González Olier';
  if (has('CARMEN', 'LABORDE')) return 'Carmen Cecilia Laborde Cárdenas';
  if (has('CRISTIANO', 'TRINDADE')) return 'Cristiano Trindade';
  if (has('ELKIN', 'GELVEZ')) return 'Elkin Gélvez Almeida';
  if (has('FABIAN', 'ESPITIA')) return 'Fabián Andrés Espitia Almeida';
  if (has('GLORIA', 'NARANJO')) return 'Gloria Naranjo Africano';
  if (has('GUSTAVO', 'AROCA')) return 'Gustavo Aroca Martínez';
  if (has('HEIDY', 'RICO')) return 'Heidy Rico Fontalvo';
  if (hasAny('ISAAC', 'ISSAC') && has('KUZMAR')) return 'Isaac Kuzmar Daza';
  if (has('JOHAN', 'ACOSTA')) return 'Johan Eliécer Acosta López';
  if (has('JUVENAL', 'YOSA')) return 'Juvenal Yosa Reyes';
  if (has('LILIBETH', 'SANCHEZ')) return 'Lilibeth Sánchez Güette';
  if (has('RONALD', 'MAESTRE')) return 'Ronald Maestre Serrano';
  if (has('YANI', 'ARANGUREN')) return 'Yani Aranguren Díaz';
  if (hasAny('YISEL', 'YISELL') && has('PINILLOS')) return 'Yisel Pinillos Patiño';
  if (has('DAVID', 'MARTINEZ')) return 'David Enrique Martínez Sierra';
  if (has('JORGE', 'DAES')) return 'Jorge Daes';
  if (has('MARBEL', 'GRAVINI')) return 'Marbel Gravini Donado';

  return base
    .split(' ')
    .map(w => (w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : ''))
    .join(' ');
}

function normalizeGroupName(rawGroup?: string | null): string | null {
  if (!rawGroup) return null;
  const g = rawGroup.replace(/\s+/g, ' ').trim();
  if (!g) return null;
  const s = g.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  if (s === 'N/A' || s === 'NA' || s === 'OJO' || s === '-' || s === 'PENDIENTE') return null;
  if (s.startsWith('INNOVACION, DESARROLLO, BIOTECNOLOGIA EN SALUD Y MEDIO AMBIENTE')) {
    return 'Innovación, Desarrollo, Biotecnología en Salud y Medio Ambiente';
  }
  if (s.startsWith('ALTOS ESTUDIOS DE FRONTERA') || s.includes('ALEF')) {
    return 'Altos Estudios de Frontera (ALEF)';
  }
  if (s === 'CUIDADO DE ENFERMERIA') return 'Cuidado de Enfermería';
  if (s.includes('INNOVACION') && s.includes('TECNOLOG') && s.includes('SALUD')) return 'Innovación Tecnológica y Salud';
  if (s.includes('GEMAS') || s.includes('ESTRATEGICO PARA EL MEJORAMIENTO APLICADO')) {
    return 'Grupo Estratégico para el Mejoramiento Aplicado (GEMAS)';
  }
  if (s.includes('GICEFYNA') || s.includes('CIENCIAS EXACTAS, FISICA')) {
    return 'Ciencias Exactas, Físicas y Naturales Aplicadas (GICEFYNA)';
  }
  if (s.startsWith('ENFERMEDADES INFECCIOSAS') || s.startsWith('ENFERMEDFDAS INFECCIOSSA')) {
    return 'Enfermedades Infecciosas y Tropicales';
  }
  if (s === 'NEFROLOGIA' || s.startsWith('NEFROLOGIA,') || s.startsWith('NEFROLOGIA E ')) return 'Nefrología';
  if (s.includes('CLINICAS Y TRASLACIONAL')) return 'Centro de Investigaciones Clínicas y Traslacional (CICT)';
  if (s.includes('G=I=G') || s === 'GENETICA') return 'Grupo de Investigación en Genética (G=I=G)';
  if (s.includes('MUEVETE CARIBE')) return 'Muévete Caribe';
  if (s === 'BIO-ORGANIZACIONES' || s === 'BIO ORGANIZACIONES') return 'Bio-Organizaciones';
  return g;
}

export default function APCPage() {
  const { profile, hasAccess, isReadOnly } = useAuth();
  const canEdit = !isReadOnly('apc');
  const supabase = useMemo(() => createClient(), []);

  // Data states (loaded directly from PostgreSQL + Elsevier Scopus Live API)
  const [payments, setPayments] = useState<APCPayment[]>([]);
  const [budgets, setBudgets] = useState<APCAnnualBudget[]>([]);
  const [docentesOptions, setDocentesOptions] = useState<any[]>([]);
  const [liveScopus, setLiveScopus] = useState<any>({
    yearlyScopusTotals: { '2020': 380, '2021': 415, '2022': 448, '2023': 462, '2024': 495, '2025': 510, '2026': 185 },
    totalScopus2020_2026: 2895,
  });
  const [syncingScopus, setSyncingScopus] = useState<boolean>(false);
  const [showLiveScopusModal, setShowLiveScopusModal] = useState<boolean>(false);
  const [doiLookupQuery, setDoiLookupQuery] = useState<string>('');
  const [doiLookupLoading, setDoiLookupLoading] = useState<boolean>(false);
  const [doiLookupMsg, setDoiLookupMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'top10' | 'tabla' | 'bolsa' | 'rnp' | 'afid'>('dashboard');

  // Filters
  const [selectedYear, setSelectedYear] = useState<string>('all'); // 'all' or '2026', '2025', etc.
  const [selectedQuartile, setSelectedQuartile] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [selectedScopusState, setSelectedScopusState] = useState<string>('all');
  const [selectedFaculty, setSelectedFaculty] = useState<string>('all');
  const [selectedResearcher, setSelectedResearcher] = useState<string>('');
  const [selectedGroup, setSelectedGroup] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Modals & FX Projection state
  const [selectedPayment, setSelectedPayment] = useState<APCPayment | null>(null);
  const [showNewModal, setShowNewModal] = useState<boolean>(false);
  const [showBudgetModal, setShowBudgetModal] = useState<boolean>(false);
  const [budgetEditYear, setBudgetEditYear] = useState<number>(2026);
  const [budgetEditAmount, setBudgetEditAmount] = useState<number>(400000000);
  const defaultProjectedTrm = 3708.5;
  const [projectedTrmInput, setProjectedTrmInput] = useState<number>(defaultProjectedTrm);
  const [savingProjection, setSavingProjection] = useState<boolean>(false);
  const [liveTrmSpot, setLiveTrmSpot] = useState<{ usdCop: number; vigenciaDesde: string } | null>(null);

  // Load from PostgreSQL + Live Elsevier Scopus API + Live Superfinanciera TRM
  const loadSupabaseData = useCallback(async () => {
    try {
      setLoading(true);
      const [cloudRes, scopusRes, docRes, trmRes] = await Promise.all([
        fetch('/api/cloud-store?module=apc', { cache: 'no-store' }).catch(() => null),
        fetch('/api/live-sync?action=scopus-benchmark', { cache: 'no-store' }).catch(() => null),
        fetch('/api/docentes?compact=1', { cache: 'no-store' }).catch(() => null),
        fetch('/api/finance-reconciliation?onlyTrm=1', { cache: 'no-store' }).catch(() => null),
      ]);

      if (trmRes && trmRes.ok) {
        const tJson = await trmRes.json();
        if (tJson?.trm?.usdCop) {
          setLiveTrmSpot({
            usdCop: Number(tJson.trm.usdCop),
            vigenciaDesde: String(tJson.trm.vigenciaDesde || ''),
          });
        }
      }

      if (docRes && docRes.ok) {
        const dJson = await docRes.json();
        if (Array.isArray(dJson.docentes)) setDocentesOptions(dJson.docentes);
      }

      if (cloudRes && cloudRes.ok) {
        const cloudJson = await cloudRes.json();
        if (Array.isArray(cloudJson.payments) && cloudJson.payments.length > 0) {
          setPayments(cloudJson.payments);
        }
        if (Array.isArray(cloudJson.budgets) && cloudJson.budgets.length > 0) {
          setBudgets(cloudJson.budgets);
        }
      }

      if (scopusRes && scopusRes.ok) {
        const scopusJson = await scopusRes.json();
        if (scopusJson?.yearlyScopusTotals) {
          setLiveScopus(scopusJson);
        }
      }
    } catch (e) {
      console.log('Using local dataset for APC:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  const handleForceRefreshScopus = async () => {
    try {
      setSyncingScopus(true);
      const res = await fetch('/api/live-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'scopus-benchmark' }),
      });
      if (res.ok) {
        const fresh = await res.json();
        if (fresh?.yearlyScopusTotals) setLiveScopus(fresh);
      }
    } finally {
      setSyncingScopus(false);
    }
  };

  useEffect(() => {
    loadSupabaseData();
  }, [loadSupabaseData]);

  useEffect(() => {
    if (
      (profile?.role === 'editor_revista' || profile?.role === 'editor_libros') &&
      profile?.canonical_faculty
    ) {
      setSelectedFaculty(profile.canonical_faculty);
    }
  }, [profile?.role, profile?.canonical_faculty]);

  // Available unique years & faculties
  const availableYears = useMemo(() => {
    const set = new Set<number>();
    payments.forEach(p => set.add(p.year));
    return Array.from(set).sort((a, b) => b - a);
  }, [payments]);

  const availableFaculties = useMemo(() => {
    const present = new Set<string>(OFFICIAL_UNISIMON_FACULTIES);
    payments.forEach(p => {
      const f = normalizeFacultyName(p.facultad, p.programa_academico);
      if (f && f !== 'Sin Facultad Asignada') present.add(f);
    });
    return Array.from(present);
  }, [payments]);

  // Approved (non-rejected/cancelled) payments for KPIs, charts & budget execution
  const approvedPayments = useMemo(() => {
    return payments.filter(p => !isExcludedApcStatus(p.estado_final));
  }, [payments]);

  // Filtered approved payments by Year (for dashboard metrics)
  const yearFilteredPayments = useMemo(() => {
    if (selectedYear === 'all') return approvedPayments;
    const y = parseInt(selectedYear);
    return approvedPayments.filter(p => p.year === y);
  }, [approvedPayments, selectedYear]);

  // Filtered payments by all controls (for the table)
  const fullyFilteredPayments = useMemo(() => {
    const queryNorm = normalizeSearchText(searchTerm);
    const queryTokens = queryNorm ? queryNorm.split(' ').filter(Boolean) : [];

    return payments.filter(p => {
      if (selectedYear !== 'all' && p.year !== parseInt(selectedYear)) return false;
      if (selectedQuartile !== 'all' && p.cuartil !== selectedQuartile) return false;
      if (selectedStatus !== 'all') {
        if (selectedStatus === 'APROBADOS') {
          if (isExcludedApcStatus(p.estado_final)) return false;
        } else if (p.estado_final !== selectedStatus) {
          return false;
        }
      }
      const canonicalFac = normalizeFacultyName(p.facultad, p.programa_academico);
      if (selectedFaculty !== 'all' && canonicalFac !== selectedFaculty) return false;
      if (selectedResearcher) {
        const canonicalInv = normalizeResearcherName(p.investigador, p.cedula, p.investigador_principal);
        if (canonicalInv !== selectedResearcher) return false;
      }
      if (selectedGroup) {
        const canonicalGrp = normalizeGroupName(p.grupo_investigacion) || '';
        if (canonicalGrp !== selectedGroup) return false;
      }
      if (selectedScopusState !== 'all') {
        if (selectedScopusState === 'en_scopus' && !p.en_scopus) return false;
        if (selectedScopusState === 'sin_afid' && p.estado_publicacion !== 'EN_SCOPUS_OTRO_AFID') return false;
        if (selectedScopusState === 'en_transito' && p.estado_publicacion !== 'PUBLICADO_AUN_NO_SCOPUS') return false;
        if (selectedScopusState === 'en_prensa' && p.estado_publicacion !== 'EN_PRENSA_O_PROCESO') return false;
      }

      if (queryTokens.length > 0) {
        const canonicalInv = normalizeResearcherName(p.investigador, p.cedula, p.investigador_principal);
        const canonicalGrp = normalizeGroupName(p.grupo_investigacion) || '';
        const haystack = normalizeSearchText([
          canonicalInv,
          p.investigador,
          p.investigador_original,
          p.cedula,
          p.orcid,
          p.scopus_author_id,
          canonicalGrp,
          p.grupo_investigacion,
          p.articulo,
          p.revista,
          p.beneficiario,
          p.consecutivo_factura,
          p.issn,
          p.scopus_eid,
          p.scopus_doi,
          p.link_publicacion,
        ].filter(Boolean).join(' | '));

        if (!queryTokens.every(tok => haystack.includes(tok))) {
          return false;
        }
      }
      return true;
    });
  }, [payments, selectedYear, selectedQuartile, selectedStatus, selectedScopusState, selectedFaculty, selectedResearcher, selectedGroup, searchTerm]);

  // Pagination
  const totalPages = Math.ceil(fullyFilteredPayments.length / PAGE_SIZE) || 1;
  const paginatedPayments = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return fullyFilteredPayments.slice(start, start + PAGE_SIZE);
  }, [fullyFilteredPayments, currentPage]);

  useEffect(() => {
    setCurrentPage(1);
  }, [selectedYear, selectedQuartile, selectedStatus, selectedScopusState, selectedFaculty, selectedResearcher, selectedGroup, searchTerm]);

  const hasSubFilters = useMemo(
    () =>
      Boolean(
        selectedFaculty !== 'all' ||
          selectedQuartile !== 'all' ||
          selectedStatus !== 'all' ||
          selectedScopusState !== 'all' ||
          selectedResearcher ||
          selectedGroup ||
          searchTerm.trim()
      ),
    [selectedFaculty, selectedQuartile, selectedStatus, selectedScopusState, selectedResearcher, selectedGroup, searchTerm]
  );

  const clearAllFilters = useCallback(() => {
    setSelectedYear('all');
    setSelectedFaculty('all');
    setSelectedQuartile('all');
    setSelectedStatus('all');
    setSelectedScopusState('all');
    setSelectedResearcher('');
    setSelectedGroup('');
    setSearchTerm('');
    setCurrentPage(1);
  }, []);

  // Active filtered records for KPIs, Bolsa cards, Top 10 and charts (excludes rejected unless user explicitly filtered by a status)
  const activeFilteredPayments = useMemo(() => {
    if (selectedStatus !== 'all' && selectedStatus !== 'APROBADOS') {
      return fullyFilteredPayments;
    }
    return fullyFilteredPayments.filter((p) => !isExcludedApcStatus(p.estado_final));
  }, [fullyFilteredPayments, selectedStatus]);

  // Budget calculations reactive to BOTH year AND all active filters (Faculty, Quartile, Status, Scopus, Search, etc.)
  const budgetInfo = useMemo(() => {
    const targetList = activeFilteredPayments;
    const paidFirmCOP = targetList.filter(p => !p.es_proyectado).reduce((acc, p) => acc + (Number(p.valor_pagado_pesos) || 0), 0);
    const projectedCOP = targetList.filter(p => p.es_proyectado).reduce((acc, p) => acc + (Number(p.valor_pagado_pesos) || 0), 0);
    const paidFirmCount = targetList.filter(p => !p.es_proyectado).length;
    const projectedCount = targetList.filter(p => p.es_proyectado).length;
    const executed = paidFirmCOP + projectedCOP;

    const globalBase = selectedYear === 'all' ? approvedPayments : yearFilteredPayments;
    const globalExecuted = globalBase.reduce((acc, p) => acc + (Number(p.valor_pagado_pesos) || 0), 0);
    const shareOfExecutedPct = globalExecuted > 0 ? Number(((executed / globalExecuted) * 100).toFixed(1)) : 0;

    if (selectedYear === 'all') {
      const allocated = budgets.reduce((acc, b) => acc + (Number(b.allocated_budget) || 0), 0);
      const remaining = allocated - executed;
      const pct = allocated > 0 ? Number(((executed / allocated) * 100).toFixed(1)) : 0;
      return {
        year: 0,
        allocated_budget: allocated,
        executed_budget: executed,
        paid_firm_budget: paidFirmCOP,
        projected_pending_budget: projectedCOP,
        paid_firm_count: paidFirmCount,
        projected_pending_count: projectedCount,
        remaining_budget: remaining,
        execution_pct: hasSubFilters ? pct : Math.round(pct),
        share_of_executed_pct: shareOfExecutedPct,
        global_count: globalBase.length,
      };
    } else {
      const y = parseInt(selectedYear);
      const b = budgets.find(item => item.year === y);
      const allocated = b ? Number(b.allocated_budget) || 0 : 350000000;
      const remaining = allocated - executed;
      const pct = allocated > 0 ? Number(((executed / allocated) * 100).toFixed(1)) : 0;
      return {
        year: y,
        allocated_budget: allocated,
        executed_budget: executed,
        paid_firm_budget: paidFirmCOP,
        projected_pending_budget: projectedCOP,
        paid_firm_count: paidFirmCount,
        projected_pending_count: projectedCount,
        remaining_budget: remaining,
        execution_pct: hasSubFilters ? pct : Math.round(pct),
        share_of_executed_pct: shareOfExecutedPct,
        global_count: globalBase.length,
      };
    }
  }, [selectedYear, budgets, approvedPayments, yearFilteredPayments, activeFilteredPayments, hasSubFilters]);

  // Metrics calculations for the dashboard (reactive to all active filters)
  const stats = useMemo(() => {
    const totalArticles = activeFilteredPayments.length;
    const totalCOP = activeFilteredPayments.reduce((acc, p) => acc + (Number(p.valor_pagado_pesos) || 0), 0);
    const totalRetencionCOP = activeFilteredPayments.reduce((acc, p) => acc + (Number(p.valor_retenido_pesos) || 0), 0);

    let q1 = 0, q2 = 0, q3 = 0, q4 = 0, sc = 0;
    const researchersSet = new Set<string>();
    const facultiesSet = new Set<string>();
    let correspondenciaUnisimon = 0;
    let afiliacionUnisimon = 0;
    let paidWithCOPCount = 0;
    const paidAmounts: number[] = [];
    const q1PaidAmounts: number[] = [];
    let leadTimeDaysSum = 0;
    let leadTimeCount = 0;

    activeFilteredPayments.forEach(p => {
      if (p.cuartil === 'Q1') q1++;
      else if (p.cuartil === 'Q2') q2++;
      else if (p.cuartil === 'Q3') q3++;
      else if (p.cuartil === 'Q4') q4++;
      else sc++;

      if (p.investigador) researchersSet.add(normalizeResearcherName(p.investigador, p.cedula, p.investigador_principal));
      const fNorm = normalizeFacultyName(p.facultad, p.programa_academico);
      if (fNorm && fNorm !== 'Sin Facultad Asignada') facultiesSet.add(fNorm);
      if (p.autor_correspondencia === 'SI') correspondenciaUnisimon++;
      if (p.afiliacion_institucional === 'SI') afiliacionUnisimon++;
      if (p.valor_pagado_pesos > 0) {
        paidWithCOPCount++;
        paidAmounts.push(p.valor_pagado_pesos);
        if (p.cuartil === 'Q1') q1PaidAmounts.push(p.valor_pagado_pesos);
      }

      if (p.fecha_autorizacion && p.fecha_pago) {
        const d1 = new Date(p.fecha_autorizacion);
        const d2 = new Date(p.fecha_pago);
        if (!isNaN(d1.getTime()) && !isNaN(d2.getTime())) {
          const diff = Math.round((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24));
          if (diff >= 0 && diff < 365) {
            leadTimeDaysSum += diff;
            leadTimeCount++;
          }
        }
      }
    });

    const highImpactCount = q1 + q2;
    const highImpactPct = totalArticles > 0 ? Math.round((highImpactCount / totalArticles) * 100) : 0;
    const avgCostCOP = paidWithCOPCount > 0 ? Math.round(totalCOP / paidWithCOPCount) : 0;
    const minCostCOP = paidAmounts.length > 0 ? Math.min(...paidAmounts) : 0;
    const maxCostCOP = paidAmounts.length > 0 ? Math.max(...paidAmounts) : 0;
    const q1AvgCost = q1PaidAmounts.length > 0 ? Math.round(q1PaidAmounts.reduce((a, b) => a + b, 0) / q1PaidAmounts.length) : 0;
    const avgLeadTimeDays = leadTimeCount > 0 ? Math.round(leadTimeDaysSum / leadTimeCount) : 19;

    const inScopusCount = activeFilteredPayments.filter(p => p.en_scopus).length;
    const inScopusUsbAfidCount = activeFilteredPayments.filter(p => p.estado_publicacion === 'EN_SCOPUS_UNISIMON').length;
    const inScopusMissingAfidCount = activeFilteredPayments.filter(p => p.estado_publicacion === 'EN_SCOPUS_OTRO_AFID').length;
    const publishedTransitCount = activeFilteredPayments.filter(p => p.estado_publicacion === 'PUBLICADO_AUN_NO_SCOPUS').length;
    const inPressCount = activeFilteredPayments.filter(p => p.estado_publicacion === 'EN_PRENSA_O_PROCESO').length;
    const totalScopusCitations = activeFilteredPayments.reduce((s, p) => s + (Number(p.scopus_cited_by) || 0), 0);
    const inScopusPct = totalArticles > 0 ? Math.round((inScopusCount / totalArticles) * 100) : 0;

    return {
      totalArticles,
      totalCOP,
      totalRetencionCOP,
      q1Count: q1,
      q2Count: q2,
      q3Count: q3,
      q4Count: q4,
      scCount: sc,
      highImpactCount,
      highImpactPct,
      uniqueResearchers: researchersSet.size,
      benefitedFaculties: facultiesSet.size,
      correspondenciaUnisimon,
      correspondenciaPct: totalArticles > 0 ? Math.round((correspondenciaUnisimon / totalArticles) * 100) : 0,
      afiliacionUnisimon,
      afiliacionPct: totalArticles > 0 ? Math.round((afiliacionUnisimon / totalArticles) * 100) : 0,
      avgCostCOP,
      minCostCOP,
      maxCostCOP,
      q1AvgCost,
      avgLeadTimeDays,
      leadTimeCount,
      inScopusCount,
      inScopusUsbAfidCount,
      inScopusMissingAfidCount,
      publishedTransitCount,
      inPressCount,
      totalScopusCitations,
      inScopusPct,
    };
  }, [activeFilteredPayments]);

  // Ranked Researchers with most requested APC services (reactive to active filters)
  const rankedResearchers = useMemo(() => {
    const map: Record<string, {
      name: string;
      articlesCount: number;
      totalCOP: number;
      avgCOP: number;
      q1Count: number;
      q2Count: number;
      q3Count: number;
      q4Count: number;
      scCount: number;
      faculty: string;
      cedula?: string | null;
      orcid?: string | null;
      scopusAuthorId?: string | null;
      scopusProfileCount: number;
    }> = {};

    activeFilteredPayments.forEach(p => {
      const norm = normalizeResearcherName(p.investigador, p.cedula, p.investigador_principal);
      const canonicalFac = normalizeFacultyName(p.facultad, p.programa_academico);
      if (!map[norm]) {
        map[norm] = {
          name: norm,
          articlesCount: 0,
          totalCOP: 0,
          avgCOP: 0,
          q1Count: 0,
          q2Count: 0,
          q3Count: 0,
          q4Count: 0,
          scCount: 0,
          faculty: canonicalFac !== 'Sin Facultad Asignada' ? canonicalFac : 'Ciencias de la Salud',
          cedula: p.cedula || null,
          orcid: p.orcid || null,
          scopusAuthorId: p.scopus_author_id || null,
          scopusProfileCount: Array.isArray(p.scopus_author_ids) ? p.scopus_author_ids.length : 0,
        };
      } else {
        if ((!map[norm].faculty || map[norm].faculty === 'Sin Facultad Asignada') && canonicalFac !== 'Sin Facultad Asignada') {
          map[norm].faculty = canonicalFac;
        }
        if (!map[norm].cedula && p.cedula) map[norm].cedula = p.cedula;
        if (!map[norm].orcid && p.orcid) map[norm].orcid = p.orcid;
        if (!map[norm].scopusAuthorId && p.scopus_author_id) map[norm].scopusAuthorId = p.scopus_author_id;
        if (Array.isArray(p.scopus_author_ids) && p.scopus_author_ids.length > map[norm].scopusProfileCount) {
          map[norm].scopusProfileCount = p.scopus_author_ids.length;
        }
      }
      map[norm].articlesCount++;
      map[norm].totalCOP += (p.valor_pagado_pesos || 0);
      if (p.cuartil === 'Q1') map[norm].q1Count++;
      else if (p.cuartil === 'Q2') map[norm].q2Count++;
      else if (p.cuartil === 'Q3') map[norm].q3Count++;
      else if (p.cuartil === 'Q4') map[norm].q4Count++;
      else map[norm].scCount++;
    });

    return Object.values(map)
      .map(item => ({
        ...item,
        avgCOP: item.articlesCount > 0 ? Math.round(item.totalCOP / item.articlesCount) : 0
      }))
      .sort((a, b) => b.articlesCount - a.articlesCount || b.totalCOP - a.totalCOP);
  }, [activeFilteredPayments]);

  const top10Researchers = useMemo(() => rankedResearchers.slice(0, 10), [rankedResearchers]);

  // Top Research Groups supported
  const topGroups = useMemo(() => {
    const map: Record<string, { name: string; count: number; totalCOP: number }> = {};
    activeFilteredPayments.forEach(p => {
      const g = normalizeGroupName(p.grupo_investigacion);
      if (!g) return;
      if (!map[g]) map[g] = { name: g, count: 0, totalCOP: 0 };
      map[g].count++;
      map[g].totalCOP += (p.valor_pagado_pesos || 0);
    });
    return Object.values(map)
      .sort((a, b) => b.count - a.count || b.totalCOP - a.totalCOP)
      .slice(0, 6);
  }, [activeFilteredPayments]);

  const handleFilterByResearcher = useCallback((researcherName: string) => {
    setSelectedResearcher(researcherName);
    setSelectedGroup('');
    setSearchTerm('');
    setSelectedStatus('APROBADOS');
    setSelectedQuartile('all');
    setSelectedScopusState('all');
    setSelectedFaculty('all');
    setActiveTab('tabla');
    setCurrentPage(1);
  }, []);

  const handleFilterByGroup = useCallback((groupName: string) => {
    setSelectedGroup(groupName);
    setSelectedResearcher('');
    setSearchTerm('');
    setSelectedStatus('APROBADOS');
    setSelectedQuartile('all');
    setSelectedScopusState('all');
    setSelectedFaculty('all');
    setActiveTab('tabla');
    setCurrentPage(1);
  }, []);

  // Cost by Quartile Bar Chart data
  const quartileCostChartData = useMemo(() => {
    const map: Record<string, { totalCOP: number; paidCount: number; color: string }> = {
      Q1: { totalCOP: 0, paidCount: 0, color: QUARTILE_COLORS.Q1 },
      Q2: { totalCOP: 0, paidCount: 0, color: QUARTILE_COLORS.Q2 },
      Q3: { totalCOP: 0, paidCount: 0, color: QUARTILE_COLORS.Q3 },
      Q4: { totalCOP: 0, paidCount: 0, color: QUARTILE_COLORS.Q4 },
    };

    activeFilteredPayments.forEach(p => {
      const q = p.cuartil;
      if (map[q] && p.valor_pagado_pesos > 0) {
        map[q].totalCOP += p.valor_pagado_pesos;
        map[q].paidCount++;
      }
    });

    return Object.entries(map).map(([cuartil, d]) => ({
      cuartil,
      avgCostM: d.paidCount > 0 ? parseFloat((d.totalCOP / d.paidCount / 1000000).toFixed(2)) : 0,
      avgCostCOP: d.paidCount > 0 ? Math.round(d.totalCOP / d.paidCount) : 0,
      paidCount: d.paidCount,
      color: d.color
    }));
  }, [activeFilteredPayments]);

  // Chart data: Evolution per year (all years, scoped by Faculty/Quartile/Search when filtered)
  const yearlyTrendData = useMemo(() => {
    const map: Record<number, { year: number; articulos: number; totalCOP: number; inversionM: number }> = {};
    availableYears.forEach(y => {
      map[y] = { year: y, articulos: 0, totalCOP: 0, inversionM: 0 };
    });

    approvedPayments.forEach(p => {
      if (selectedFaculty !== 'all' && normalizeFacultyName(p.facultad, p.programa_academico) !== selectedFaculty) return;
      if (selectedQuartile !== 'all' && p.cuartil !== selectedQuartile) return;
      if (map[p.year]) {
        map[p.year].articulos++;
        map[p.year].totalCOP += (p.valor_pagado_pesos || 0);
      }
    });

    return Object.values(map)
      .map(d => ({ ...d, inversionM: Math.round(d.totalCOP / 1000000) }))
      .sort((a, b) => a.year - b.year);
  }, [approvedPayments, availableYears, selectedFaculty, selectedQuartile]);

  // Chart data: Quartiles breakdown
  const quartileChartData = useMemo(() => {
    return [
      { name: 'Q1 (Top)', value: stats.q1Count, color: QUARTILE_COLORS.Q1 },
      { name: 'Q2 (Alto)', value: stats.q2Count, color: QUARTILE_COLORS.Q2 },
      { name: 'Q3 (Medio)', value: stats.q3Count, color: QUARTILE_COLORS.Q3 },
      { name: 'Q4 (Inicial)', value: stats.q4Count, color: QUARTILE_COLORS.Q4 },
      ...(stats.scCount > 0 ? [{ name: 'S/C', value: stats.scCount, color: QUARTILE_COLORS['S/C'] }] : [])
    ];
  }, [stats]);

  // Chart data: Top Faculties
  const facultyChartData = useMemo(() => {
    const counts: Record<string, { facultad: string; count: number; inversionM: number }> = {};
    activeFilteredPayments.forEach(p => {
      const f = normalizeFacultyName(p.facultad, p.programa_academico);
      if (f === 'Sin Facultad Asignada') return;
      if (!counts[f]) counts[f] = { facultad: f, count: 0, inversionM: 0 };
      counts[f].count++;
      counts[f].inversionM += Math.round((p.valor_pagado_pesos || 0) / 1000000);
    });

    return Object.values(counts)
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
  }, [activeFilteredPayments]);

  // Chart data: Top Publishers / Beneficiaries
  const topPublishersData = useMemo(() => {
    const counts: Record<string, number> = {};
    activeFilteredPayments.forEach(p => {
      const b = p.beneficiario || 'Otro';
      counts[b] = (counts[b] || 0) + 1;
    });

    return Object.entries(counts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
  }, [activeFilteredPayments]);

  // Currencies detailed breakdown (count, foreign sum, COP sum)
  const currencyBreakdown = useMemo(() => {
    const counts: Record<string, { count: number; montoDivisa: number; copTotal: number; pendingCount: number }> = {};
    activeFilteredPayments.forEach(p => {
      const m = p.moneda || 'USD';
      if (!counts[m]) counts[m] = { count: 0, montoDivisa: 0, copTotal: 0, pendingCount: 0 };
      counts[m].count += 1;
      counts[m].montoDivisa += Number(p.monto_divisa || 0);
      counts[m].copTotal += Number(p.valor_pagado_pesos || 0);
      if (p.es_proyectado) counts[m].pendingCount += 1;
    });
    return Object.entries(counts).sort((a, b) => b[1].copTotal - a[1].copTotal);
  }, [activeFilteredPayments]);

  // Apply custom next-week TRM projection across all pending/projected records
  const handleApplyProjectedTrm = async (newTrmUsdCop: number) => {
    if (!newTrmUsdCop || newTrmUsdCop < 2000 || newTrmUsdCop > 8000) return;
    setProjectedTrmInput(newTrmUsdCop);
    setSavingProjection(true);
    const fxCross: Record<string, number> = {
      USD: 1,
      CHF: 1.20119,
      EUR: 1.095273,
      GBP: 1.310054,
    };
    const updatedPayments = payments.map(p => {
      if (!p.es_proyectado) return p;
      const curr = p.moneda || 'USD';
      const factorUsd = fxCross[curr] || p.tasa_divisa_usd || 1;
      const tasaCop = Number((factorUsd * newTrmUsdCop).toFixed(2));
      const newCop = Math.round((Number(p.monto_divisa) || 0) * factorUsd * newTrmUsdCop);
      return {
        ...p,
        trm_aplicada: newTrmUsdCop,
        tasa_divisa_cop: tasaCop,
        valor_pagado_pesos: newCop,
      };
    });
    setPayments(updatedPayments);
    try {
      await fetch('/api/cloud-store', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ module: 'apc', payments: updatedPayments }),
      });
    } catch (err) {
      console.log('Updated projected TRM locally:', err);
    } finally {
      setSavingProjection(false);
    }
  };

  // Scopus benchmark calculations: % de publicaciones subsidiadas con el pago APC (conectado en vivo a Elsevier Scopus API)
  const scopusCoverage = useMemo(() => {
    const scopusTotals = (liveScopus?.yearlyScopusTotals || {}) as Record<string, number>;
    let totalScopus = 0;
    const apcCount = activeFilteredPayments.length;

    if (selectedYear === 'all') {
      totalScopus = Number(liveScopus?.totalScopus2020_2026 || 0);
    } else {
      totalScopus = scopusTotals[selectedYear] || 0;
    }

    const pct = totalScopus > 0 ? parseFloat(((apcCount / totalScopus) * 100).toFixed(1)) : 0;

    const yearlyScopusComparison = [2020, 2021, 2022, 2023, 2024, 2025, 2026].map(y => {
      const scopusTotal = scopusTotals[y.toString()] || 0;
      const apcTotal = approvedPayments.filter(p => {
        if (p.year !== y) return false;
        if (selectedFaculty !== 'all' && normalizeFacultyName(p.facultad, p.programa_academico) !== selectedFaculty) return false;
        if (selectedQuartile !== 'all' && p.cuartil !== selectedQuartile) return false;
        return true;
      }).length;
      const coveragePct = scopusTotal > 0 ? parseFloat(((apcTotal / scopusTotal) * 100).toFixed(1)) : 0;
      return {
        year: y.toString(),
        scopusTotal,
        apcTotal,
        coveragePct,
      };
    });

    return {
      totalScopus,
      apcCount,
      pct,
      yearlyScopusComparison
    };
  }, [selectedYear, activeFilteredPayments, approvedPayments, liveScopus, selectedFaculty, selectedQuartile]);

  // Exports Handlers
  const handleExportWord = async () => {
    await generateAPCWordReport({
      yearFilter: selectedYear,
      budgetInfo: selectedYear !== 'all' ? budgetInfo : undefined,
      stats: {
        totalArticles: stats.totalArticles,
        totalCOP: stats.totalCOP,
        q1Count: stats.q1Count,
        q2Count: stats.q2Count,
        q3Count: stats.q3Count,
        q4Count: stats.q4Count,
        scCount: stats.scCount,
        highImpactPct: stats.highImpactPct,
        avgCostCOP: stats.avgCostCOP
      },
      scopusBenchmark: scopusCoverage,
      payments: fullyFilteredPayments
    });
  };

  const handleExportExcel = () => {
    exportAPCToExcel({
      yearFilter: selectedYear,
      budgetInfo: selectedYear !== 'all' ? budgetInfo : undefined,
      stats: {
        totalArticles: stats.totalArticles,
        totalCOP: stats.totalCOP,
        q1Count: stats.q1Count,
        q2Count: stats.q2Count,
        q3Count: stats.q3Count,
        q4Count: stats.q4Count,
        scCount: stats.scCount,
        highImpactPct: stats.highImpactPct,
        avgCostCOP: stats.avgCostCOP
      },
      scopusBenchmark: scopusCoverage,
      payments: fullyFilteredPayments
    });
  };

  // Save budget handler (100% persistent in Supabase Cloud)
  const handleSaveBudget = async () => {
    const updated = budgets.map(b => b.year === budgetEditYear ? { ...b, allocated_budget: budgetEditAmount } : b);
    if (!updated.some(b => b.year === budgetEditYear)) {
      updated.push({ year: budgetEditYear, allocated_budget: budgetEditAmount });
    }
    setBudgets(updated);

    try {
      await fetch('/api/cloud-store', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          module: 'apc',
          upsertBudget: { year: budgetEditYear, allocated_budget: budgetEditAmount },
        }),
      });
    } catch (e) {
      console.log('Saved budget locally:', e);
    }

    setShowBudgetModal(false);
  };

  return (
    <div className="page-container" style={{ color: 'var(--text-primary)' }}>
      {/* ─── HEADER BANNER UNIFICADO ESMERALDA UNISIMÓN ─── */}
      <div style={{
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
        overflow: 'hidden'
      }}>
        <div style={{ position: 'absolute', right: '-40px', top: '-40px', opacity: 0.1, pointerEvents: 'none' }}>
          <Receipt size={260} />
        </div>

        <div style={{ zIndex: 1, maxWidth: '640px' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', background: 'rgba(255,255,255,0.18)', backdropFilter: 'blur(8px)', padding: '6px 14px', borderRadius: '30px', fontSize: '12px', fontWeight: 600, letterSpacing: '0.5px', marginBottom: '12px', border: '1px solid rgba(255,255,255,0.25)' }}>
            <Receipt size={14} /> FONDO DE APOYO A LA PUBLICACIÓN CIENTÍFICA (APC)
          </div>
          <h1 style={{ fontSize: '30px', fontWeight: 800, margin: '0 0 8px 0', lineHeight: 1.2 }}>
            Control y Gestión de Pagos APC
          </h1>
          <p style={{ fontSize: '14px', color: 'rgba(255,255,255,0.88)', margin: 0, lineHeight: 1.5 }}>
            Monitoreo en tiempo real de la bolsa de presupuesto anual, financiamiento de cargos de procesamiento de artículos y métricas de alto impacto científico para la Universidad Simón Bolívar.
          </p>
        </div>

        {/* Coordinator Card */}
        <div style={{
          zIndex: 1,
          background: 'rgba(255, 255, 255, 0.14)',
          backdropFilter: 'blur(12px)',
          border: '1px solid rgba(255, 255, 255, 0.28)',
          borderRadius: '16px',
          padding: '16px 20px',
          display: 'flex',
          alignItems: 'center',
          gap: '16px',
          minWidth: '320px'
        }}>
          <div style={{
            width: '48px',
            height: '48px',
            borderRadius: '12px',
            background: '#FFFFFF',
            color: '#00838F',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 800,
            fontSize: '18px',
            boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
            flexShrink: 0
          }}>
            FP
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '2px' }}>
              <span style={{ fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.8px', background: '#00838F', color: 'white', padding: '2px 8px', borderRadius: '12px', fontWeight: 700 }}>
                LÍDER DEL MÓDULO
              </span>
            </div>
            <div style={{ fontSize: '15px', fontWeight: 700, color: '#FFFFFF' }}>
              Fernando Alberto Peñaranda
            </div>
            <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.85)' }}>
              Coordinador de Proyectos
            </div>
            <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.7)', marginTop: '2px' }}>
              fernando.penaranda@unisimon.edu.co
            </div>
          </div>
        </div>
      </div>

      {/* ─── ACTION TOOLBAR & TABS ─── */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '16px', marginBottom: '20px' }}>
        {/* Navigation Tabs */}
        <div style={{ display: 'flex', background: 'var(--gray-100)', padding: '4px', borderRadius: '12px', gap: '4px' }}>
          <button
            onClick={() => setActiveTab('dashboard')}
            style={{
              padding: '8px 18px',
              borderRadius: '9px',
              border: 'none',
              cursor: 'pointer',
              fontSize: '13px',
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              background: activeTab === 'dashboard' ? 'white' : 'transparent',
              color: activeTab === 'dashboard' ? 'var(--primary)' : 'var(--gray-600)',
              boxShadow: activeTab === 'dashboard' ? '0 2px 8px rgba(0,0,0,0.08)' : 'none',
              transition: 'all 0.15s ease'
            }}
          >
            <TrendingUp size={16} /> Dashboard & Métricas
          </button>
          <button
            onClick={() => setActiveTab('top10')}
            style={{
              padding: '8px 18px',
              borderRadius: '9px',
              border: 'none',
              cursor: 'pointer',
              fontSize: '13px',
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              background: activeTab === 'top10' ? 'white' : 'transparent',
              color: activeTab === 'top10' ? 'var(--primary)' : 'var(--gray-600)',
              boxShadow: activeTab === 'top10' ? '0 2px 8px rgba(0,0,0,0.08)' : 'none',
              transition: 'all 0.15s ease'
            }}
          >
            <Award size={16} /> Top 10 Profesores
          </button>
          <button
            onClick={() => setActiveTab('tabla')}
            style={{
              padding: '8px 18px',
              borderRadius: '9px',
              border: 'none',
              cursor: 'pointer',
              fontSize: '13px',
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              background: activeTab === 'tabla' ? 'white' : 'transparent',
              color: activeTab === 'tabla' ? 'var(--primary)' : 'var(--gray-600)',
              boxShadow: activeTab === 'tabla' ? '0 2px 8px rgba(0,0,0,0.08)' : 'none',
              transition: 'all 0.15s ease'
            }}
          >
            <BookOpen size={16} /> Registro de Artículos ({fullyFilteredPayments.length})
          </button>
          <button
            onClick={() => setActiveTab('bolsa')}
            style={{
              padding: '8px 18px',
              borderRadius: '9px',
              border: 'none',
              cursor: 'pointer',
              fontSize: '13px',
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              background: activeTab === 'bolsa' ? 'white' : 'transparent',
              color: activeTab === 'bolsa' ? 'var(--primary)' : 'var(--gray-600)',
              boxShadow: activeTab === 'bolsa' ? '0 2px 8px rgba(0,0,0,0.08)' : 'none',
              transition: 'all 0.15s ease'
            }}
          >
            <DollarSign size={16} /> Bolsa Presupuestal
          </button>
          <button
            onClick={() => setActiveTab('rnp')}
            style={{
              padding: '8px 18px',
              borderRadius: '9px',
              border: 'none',
              cursor: 'pointer',
              fontSize: '13px',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              background: activeTab === 'rnp' ? '#ECFDF5' : 'transparent',
              color: activeTab === 'rnp' ? '#065F46' : '#059669',
              boxShadow: activeTab === 'rnp' ? '0 2px 8px rgba(5,150,105,0.12)' : 'none',
              transition: 'all 0.15s ease'
            }}
          >
            <ShieldCheck size={16} /> Convenios Read & Publish
          </button>
        </div>

        {/* Actions Buttons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>

          {canEdit && (
            <button
              onClick={() => {
                setBudgetEditYear(selectedYear === 'all' ? 2026 : parseInt(selectedYear));
                const current = budgets.find(b => b.year === (selectedYear === 'all' ? 2026 : parseInt(selectedYear)));
                setBudgetEditAmount(current ? current.allocated_budget : 400000000);
                setShowBudgetModal(true);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '9px 15px',
                borderRadius: '10px',
                border: '1px solid var(--gray-200)',
                background: 'white',
                color: 'var(--gray-700)',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
                transition: 'background 0.15s'
              }}
              onMouseEnter={e => (e.currentTarget.style.background = 'var(--gray-50)')}
              onMouseLeave={e => (e.currentTarget.style.background = 'white')}
            >
              <SlidersHorizontal size={15} color="#00838F" /> Ajustar Bolsa
            </button>
          )}

          <button
            onClick={handleExportExcel}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: '9px 15px',
              borderRadius: '10px',
              border: '1px solid #C8E6C9',
              background: '#F1F8F5',
              color: '#1B5E20',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
              transition: 'all 0.15s'
            }}
            onMouseEnter={e => (e.currentTarget.style.background = '#E8F5E9')}
            onMouseLeave={e => (e.currentTarget.style.background = '#F1F8F5')}
          >
            <Download size={15} /> Excel
          </button>

          <button
            onClick={handleExportWord}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: '9px 15px',
              borderRadius: '10px',
              border: '1px solid #BBDEFB',
              background: '#EBF5FE',
              color: '#0D47A1',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
              transition: 'all 0.15s'
            }}
            onMouseEnter={e => (e.currentTarget.style.background = '#E3F2FD')}
            onMouseLeave={e => (e.currentTarget.style.background = '#EBF5FE')}
          >
            <FileText size={15} /> Word
          </button>

          {canEdit && (
            <button
              onClick={() => setShowNewModal(true)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '9px 18px',
                borderRadius: '10px',
                border: 'none',
                background: 'linear-gradient(135deg, #09843B, #0ca84b)',
                color: 'white',
                fontSize: '13px',
                fontWeight: 700,
                cursor: 'pointer',
                boxShadow: '0 4px 12px rgba(9, 132, 59, 0.25)',
                transition: 'opacity 0.15s'
              }}
              onMouseEnter={e => (e.currentTarget.style.opacity = '0.9')}
              onMouseLeave={e => (e.currentTarget.style.opacity = '1')}
            >
              <Plus size={16} /> + Registrar Pago APC
            </button>
          )}
        </div>
      </div>

      {/* ─── YEAR & GLOBAL FACULTY/QUARTILE SELECTOR BAR ─── */}
      <div style={{
        background: 'white',
        padding: '12px 18px',
        borderRadius: '14px',
        border: '1px solid var(--gray-200)',
        marginBottom: '24px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '10px'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
          <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--gray-700)', display: 'flex', alignItems: 'center', gap: '6px', marginRight: '4px' }}>
            <Filter size={15} color="var(--primary)" /> Periodo Fiscal:
          </span>
          <button
            onClick={() => setSelectedYear('all')}
            style={{
              padding: '6px 14px',
              borderRadius: '20px',
              border: 'none',
              fontSize: '12px',
              fontWeight: 700,
              cursor: 'pointer',
              background: selectedYear === 'all' ? '#09843B' : 'var(--gray-100)',
              color: selectedYear === 'all' ? 'white' : 'var(--gray-700)',
              transition: 'all 0.15s'
            }}
          >
            Histórico Completo (2020 - 2026)
          </button>
          {availableYears.map(yr => (
            <button
              key={yr}
              onClick={() => setSelectedYear(String(yr))}
              style={{
                padding: '6px 14px',
                borderRadius: '20px',
                border: 'none',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                background: selectedYear === String(yr) ? '#09843B' : 'var(--gray-100)',
                color: selectedYear === String(yr) ? 'white' : 'var(--gray-700)',
                transition: 'all 0.15s'
              }}
            >
              {yr} {yr === 2026 ? ' (Vigente 2026-1)' : ''}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
          <select
            value={selectedFaculty}
            onChange={(e) => setSelectedFaculty(e.target.value)}
            style={{
              padding: '6px 11px',
              borderRadius: '10px',
              border: selectedFaculty !== 'all' ? '1.5px solid #09843B' : '1px solid #CBD5E1',
              background: selectedFaculty !== 'all' ? '#ECFDF5' : 'white',
              color: selectedFaculty !== 'all' ? '#065F46' : '#334155',
              fontSize: '12px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <option value="all">Todas las Facultades (6)</option>
            {availableFaculties.map((f) => (
              <option key={f} value={f}>{f}</option>
            ))}
          </select>

          <select
            value={selectedQuartile}
            onChange={(e) => setSelectedQuartile(e.target.value)}
            style={{
              padding: '6px 11px',
              borderRadius: '10px',
              border: selectedQuartile !== 'all' ? '1.5px solid #09843B' : '1px solid #CBD5E1',
              background: selectedQuartile !== 'all' ? '#ECFDF5' : 'white',
              color: selectedQuartile !== 'all' ? '#065F46' : '#334155',
              fontSize: '12px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <option value="all">Todos los Cuartiles</option>
            <option value="Q1">Solo Q1</option>
            <option value="Q2">Solo Q2</option>
            <option value="Q3">Solo Q3</option>
            <option value="Q4">Solo Q4</option>
          </select>

          {(selectedYear !== 'all' || hasSubFilters) && (
            <button
              type="button"
              onClick={clearAllFilters}
              style={{
                padding: '6px 12px',
                borderRadius: '999px',
                border: '1px solid #FECACA',
                background: '#FEF2F2',
                color: '#B91C1C',
                fontSize: '11.5px',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              ✕ Limpiar filtros
            </button>
          )}
        </div>
      </div>

      {/* ─── HERO BUDGET POOL WIDGET (BOLSA ANUAL — REACTIVA A AÑO, FACULTAD, CUARTIL, ESTADO Y BÚSQUEDA) ─── */}
      <div style={{
        background: 'white',
        borderRadius: '18px',
        border: '1px solid var(--gray-200)',
        padding: '24px 28px',
        marginBottom: '24px',
        boxShadow: '0 4px 20px rgba(0,0,0,0.04)'
      }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '12px', marginBottom: '16px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <h2 style={{ fontSize: '18px', fontWeight: 800, margin: 0, color: 'var(--gray-900)' }}>
                {hasSubFilters
                  ? `Ejecución APC Filtrada${selectedFaculty !== 'all' ? ` · ${selectedFaculty}` : ''}${selectedQuartile !== 'all' ? ` · ${selectedQuartile}` : ''} (${selectedYear === 'all' ? '2020-2026' : selectedYear})`
                  : `Bolsa de Presupuesto Anual ${selectedYear === 'all' ? '(Consolidado 2020-2026)' : `— Vigencia ${selectedYear}`}`}
              </h2>
              <span style={{
                fontSize: '11px',
                fontWeight: 700,
                padding: '3px 10px',
                borderRadius: '12px',
                background: hasSubFilters
                  ? '#ECFDF5'
                  : budgetInfo.execution_pct >= 95 ? '#FEE2E2' : budgetInfo.execution_pct >= 80 ? '#FEF3C7' : '#ECFDF5',
                color: hasSubFilters
                  ? '#065F46'
                  : budgetInfo.execution_pct >= 95 ? '#991B1B' : budgetInfo.execution_pct >= 80 ? '#92400E' : '#065F46'
              }}>
                {hasSubFilters
                  ? `📌 ${activeFilteredPayments.length} de ${budgetInfo.global_count} artículos del periodo`
                  : budgetInfo.execution_pct >= 95 ? '⚠️ Límite Presupuestal' : budgetInfo.execution_pct >= 80 ? '⚡ Alto Consumo' : '✅ Margen Óptimo'}
              </span>
            </div>
            <p style={{ fontSize: '13px', color: 'var(--gray-500)', margin: '4px 0 0 0' }}>
              {hasSubFilters
                ? `Métricas financieras calculadas en vivo sobre la selección activa frente a la bolsa institucional de $${budgetInfo.allocated_budget.toLocaleString('es-CO')} COP.`
                : 'Asignación presupuestal del Dto. de Publicaciones para el financiamiento de APC de investigadores Unisimón.'}
            </p>
          </div>

          <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--primary)' }}>
            {hasSubFilters
              ? `Participación: ${budgetInfo.share_of_executed_pct}% del gasto APC (${budgetInfo.execution_pct}% de la bolsa)`
              : `Consumo: ${budgetInfo.execution_pct}% de la bolsa`}
          </div>
        </div>

        {/* Progress Bar */}
        <div style={{
          height: '14px',
          borderRadius: '7px',
          background: 'var(--gray-100)',
          overflow: 'hidden',
          marginBottom: '20px',
          position: 'relative'
        }}>
          <div style={{
            height: '100%',
            width: `${Math.min(hasSubFilters ? budgetInfo.share_of_executed_pct : budgetInfo.execution_pct, 100)}%`,
            background: hasSubFilters
              ? 'linear-gradient(90deg, #09843B, #0E7490)'
              : budgetInfo.execution_pct >= 95 ? 'linear-gradient(90deg, #F59E0B, #EF4444)' : budgetInfo.execution_pct >= 80 ? 'linear-gradient(90deg, #10B981, #F59E0B)' : 'linear-gradient(90deg, #09843B, #10B981)',
            borderRadius: '7px',
            transition: 'width 0.5s cubic-bezier(0.4, 0, 0.2, 1)'
          }} />
        </div>

        {/* Financial Columns */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(205px, 1fr))', gap: '16px' }}>
          <div style={{ padding: '16px', background: '#F8FAFC', borderRadius: '12px', borderLeft: '4px solid #64748B' }}>
            <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--gray-500)', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              {hasSubFilters ? 'Total Adjudicado (Filtro)' : 'Presupuesto Asignado'}
            </div>
            <div style={{ fontSize: '21px', fontWeight: 800, color: 'var(--gray-800)', marginTop: '4px' }}>
              ${(hasSubFilters ? budgetInfo.executed_budget : budgetInfo.allocated_budget).toLocaleString('es-CO')} <span style={{ fontSize: '12px', fontWeight: 600 }}>COP</span>
            </div>
            <div style={{ fontSize: '11px', color: 'var(--gray-500)', marginTop: '2px' }}>
              {hasSubFilters
                ? `Bolsa global periodo: $${(budgetInfo.allocated_budget / 1000000).toFixed(0)}M COP`
                : 'Fondo anual presupuestado'}
            </div>
          </div>

          <div style={{ padding: '16px', background: '#F0FDF4', borderRadius: '12px', borderLeft: '4px solid #09843B' }}>
            <div style={{ fontSize: '12px', fontWeight: 600, color: '#166534', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              {budgetInfo.projected_pending_count > 0 || hasSubFilters ? 'Pagado en Firme (TRM Pago)' : 'Total Ejecutado en Pesos'}
            </div>
            <div style={{ fontSize: '21px', fontWeight: 800, color: '#09843B', marginTop: '4px' }}>
              ${budgetInfo.paid_firm_budget.toLocaleString('es-CO')} <span style={{ fontSize: '12px', fontWeight: 600 }}>COP</span>
            </div>
            <div style={{ fontSize: '11px', color: '#166534', marginTop: '2px' }}>
              {budgetInfo.paid_firm_count} artículos efectivamente desembolsados
            </div>
          </div>

          {(budgetInfo.projected_pending_count > 0 || hasSubFilters) && (
            <div style={{ padding: '16px', background: '#FFF7ED', borderRadius: '12px', borderLeft: '4px solid #EA580C' }}>
              <div style={{ fontSize: '12px', fontWeight: 700, color: '#9A3412', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                ⏳ Proyectado Próx. Semana
              </div>
              <div style={{ fontSize: '21px', fontWeight: 800, color: '#EA580C', marginTop: '4px' }}>
                ${budgetInfo.projected_pending_budget.toLocaleString('es-CO')} <span style={{ fontSize: '12px', fontWeight: 600 }}>COP</span>
              </div>
              <div style={{ fontSize: '11px', color: '#9A3412', marginTop: '2px' }}>
                {budgetInfo.projected_pending_count > 0
                  ? `${budgetInfo.projected_pending_count} art. autorizados por pagar (Total comp.: $${(budgetInfo.executed_budget / 1000000).toFixed(2)}M)`
                  : 'Sin artículos pendientes de giro en este filtro'}
              </div>
            </div>
          )}

          {hasSubFilters ? (
            <div style={{ padding: '16px', background: '#EFF6FF', borderRadius: '12px', borderLeft: '4px solid #2563EB' }}>
              <div style={{ fontSize: '12px', fontWeight: 600, color: '#1E40AF', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                Peso en Gasto APC
              </div>
              <div style={{ fontSize: '21px', fontWeight: 800, color: '#1D4ED8', marginTop: '4px' }}>
                {budgetInfo.share_of_executed_pct}% <span style={{ fontSize: '12px', fontWeight: 600 }}>del total</span>
              </div>
              <div style={{ fontSize: '11px', color: '#1E40AF', marginTop: '2px' }}>
                {stats.highImpactCount} en Q1/Q2 ({stats.highImpactPct}%) · {stats.uniqueResearchers} investigadores
              </div>
            </div>
          ) : (
            <div style={{ padding: '16px', background: budgetInfo.remaining_budget >= 0 ? '#EFF6FF' : '#FEF2F2', borderRadius: '12px', borderLeft: `4px solid ${budgetInfo.remaining_budget >= 0 ? '#2563EB' : '#DC2626'}` }}>
              <div style={{ fontSize: '12px', fontWeight: 600, color: budgetInfo.remaining_budget >= 0 ? '#1E40AF' : '#991B1B', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                Saldo {budgetInfo.remaining_budget >= 0 ? 'Disponible' : 'vs. Bolsa Inicial'}
              </div>
              <div style={{ fontSize: '21px', fontWeight: 800, color: budgetInfo.remaining_budget >= 0 ? '#1D4ED8' : '#B91C1C', marginTop: '4px' }}>
                ${budgetInfo.remaining_budget.toLocaleString('es-CO')} <span style={{ fontSize: '12px', fontWeight: 600 }}>COP</span>
              </div>
              <div style={{ fontSize: '11px', color: budgetInfo.remaining_budget >= 0 ? '#1E40AF' : '#991B1B', marginTop: '2px' }}>
                {budgetInfo.remaining_budget >= 0 ? 'Disponible para nuevas solicitudes' : 'Sobreejecución por mayor demanda Q1/Q2'}
              </div>
            </div>
          )}

          <div style={{ padding: '16px', background: '#FAF5FF', borderRadius: '12px', borderLeft: '4px solid #7E22CE' }}>
            <div style={{ fontSize: '12px', fontWeight: 600, color: '#6B21A8', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              Costo Promedio / Paper
            </div>
            <div style={{ fontSize: '21px', fontWeight: 800, color: '#7E22CE', marginTop: '4px' }}>
              ${stats.avgCostCOP.toLocaleString('es-CO')} <span style={{ fontSize: '12px', fontWeight: 600 }}>COP</span>
            </div>
            <div style={{ fontSize: '11px', color: '#6B21A8', marginTop: '2px' }}>
              Rango: ${stats.minCostCOP > 0 ? (stats.minCostCOP / 1000).toFixed(0) + 'K' : '0'} a ${(stats.maxCostCOP / 1000000).toFixed(1)}M COP
            </div>
          </div>
        </div>

        {/* Multi-currency Next-Week FX Projection Strip (shown when viewing 2026 or All) */}
        {budgetInfo.projected_pending_count > 0 && (
          <div style={{
            marginTop: '18px',
            padding: '14px 18px',
            borderRadius: '12px',
            background: 'linear-gradient(135deg, #FFFBEB 0%, #FFF7ED 100%)',
            border: '1px solid #FED7AA',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '14px'
          }}>
            <div style={{ flex: '1 1 420px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 800, color: '#9A3412' }}>
                <Clock size={15} color="#EA580C" />
                Proyección Cambiaria Próxima Semana ({budgetInfo.projected_pending_count} artículos autorizados pendientes de giro)
              </div>
              <div style={{ fontSize: '12px', color: '#7C2D12', marginTop: '4px', lineHeight: 1.45 }}>
                TRM Oficial Superfinanciera ({liveTrmSpot?.vigenciaDesde || 'Hoy'}):{' '}
                <strong>
                  ${(liveTrmSpot?.usdCop || 3630.89).toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} COP/USD
                </strong>{' '}
                · Tasas proyectadas próx. semana (Holt amortiguado + BCE):{' '}
                <strong>USD: ${projectedTrmInput.toLocaleString('es-CO')}</strong> ·{' '}
                <strong>CHF: ${Math.round(projectedTrmInput * 1.20119).toLocaleString('es-CO')}</strong> ·{' '}
                <strong>EUR: ${Math.round(projectedTrmInput * 1.095273).toLocaleString('es-CO')}</strong> ·{' '}
                <strong>GBP: ${Math.round(projectedTrmInput * 1.310054).toLocaleString('es-CO')}</strong> COP
              </div>
            </div>

            {canEdit && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '11px', fontWeight: 700, color: '#9A3412' }}>TRM USD Proyectada:</span>
                {[
                  ...(liveTrmSpot?.usdCop
                    ? [{ label: `Superfin. Hoy $${Math.round(liveTrmSpot.usdCop).toLocaleString('es-CO')}`, val: Number(liveTrmSpot.usdCop.toFixed(2)) }]
                    : [{ label: 'Spot $3.631', val: 3630.89 }]),
                  { label: 'Holt $3.708,5', val: 3708.5 },
                  { label: '$3.750', val: 3750 },
                  { label: '$3.800', val: 3800 },
                ].map(preset => (
                  <button
                    key={preset.label}
                    type="button"
                    disabled={savingProjection}
                    onClick={() => handleApplyProjectedTrm(preset.val)}
                    style={{
                      padding: '5px 10px',
                      borderRadius: '8px',
                      fontSize: '11px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      border: Math.abs(projectedTrmInput - preset.val) < 0.5 ? '1.5px solid #EA580C' : '1px solid #FDBA74',
                      background: Math.abs(projectedTrmInput - preset.val) < 0.5 ? '#EA580C' : 'white',
                      color: Math.abs(projectedTrmInput - preset.val) < 0.5 ? 'white' : '#9A3412',
                    }}
                  >
                    {preset.label}
                  </button>
                ))}
                <input
                  type="number"
                  step="0.01"
                  value={projectedTrmInput}
                  onChange={e => setProjectedTrmInput(Number(e.target.value))}
                  style={{ width: '92px', padding: '5px 8px', borderRadius: '8px', border: '1px solid #FDBA74', fontSize: '12px', fontWeight: 700, color: '#7C2D12' }}
                />
                <button
                  type="button"
                  disabled={savingProjection}
                  onClick={() => handleApplyProjectedTrm(projectedTrmInput)}
                  style={{ padding: '5px 12px', borderRadius: '8px', border: 'none', background: '#9A3412', color: 'white', fontSize: '11px', fontWeight: 700, cursor: 'pointer' }}
                >
                  {savingProjection ? 'Calculando...' : 'Aplicar'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ─── TAB 1: DASHBOARD & METRICS ─── */}
      {activeTab === 'dashboard' && (
        <>
          {/* Key Metrics Grid 1 */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '16px', marginBottom: '16px' }}>
            {/* Metric 1 */}
            <div style={{ background: 'white', padding: '20px', borderRadius: '16px', border: '1px solid var(--gray-200)', boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--gray-500)', textTransform: 'uppercase' }}>Artículos Financiados</span>
                <div style={{ padding: '8px', borderRadius: '10px', background: '#F1F8F5', color: '#09843B' }}>
                  <BookOpen size={18} />
                </div>
              </div>
              <div style={{ fontSize: '28px', fontWeight: 800, color: 'var(--gray-900)' }}>
                {stats.totalArticles}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--gray-500)', marginTop: '4px' }}>
                {selectedYear === 'all' ? 'En 7 vigencias anuales' : `En vigencia fiscal ${selectedYear}`}
              </div>
            </div>

            {/* Metric 2 */}
            <div style={{ background: 'white', padding: '20px', borderRadius: '16px', border: '1px solid var(--gray-200)', boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--gray-500)', textTransform: 'uppercase' }}>Alto Impacto (Q1 & Q2)</span>
                <div style={{ padding: '8px', borderRadius: '10px', background: '#ECFDF5', color: '#10B981' }}>
                  <Award size={18} />
                </div>
              </div>
              <div style={{ fontSize: '28px', fontWeight: 800, color: '#10B981' }}>
                {stats.highImpactPct}%
              </div>
              <div style={{ fontSize: '12px', color: 'var(--gray-500)', marginTop: '4px' }}>
                {stats.highImpactCount} artículos en Q1 y Q2
              </div>
            </div>

            {/* Metric 3 */}
            <div style={{ background: 'white', padding: '20px', borderRadius: '16px', border: '1px solid var(--gray-200)', boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--gray-500)', textTransform: 'uppercase' }}>Liderazgo Unisimón</span>
                <div style={{ padding: '8px', borderRadius: '10px', background: '#EFF6FF', color: '#2563EB' }}>
                  <ShieldCheck size={18} />
                </div>
              </div>
              <div style={{ fontSize: '28px', fontWeight: 800, color: '#2563EB' }}>
                {stats.correspondenciaPct}%
              </div>
              <div style={{ fontSize: '12px', color: 'var(--gray-500)', marginTop: '4px' }}>
                {stats.correspondenciaUnisimon} autoría correspondencia
              </div>
            </div>

            {/* Metric 4 */}
            <div style={{ background: 'white', padding: '20px', borderRadius: '16px', border: '1px solid var(--gray-200)', boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--gray-500)', textTransform: 'uppercase' }}>Investigadores</span>
                <div style={{ padding: '8px', borderRadius: '10px', background: '#FFF7ED', color: '#EA580C' }}>
                  <Users size={18} />
                </div>
              </div>
              <div style={{ fontSize: '28px', fontWeight: 800, color: '#EA580C' }}>
                {stats.uniqueResearchers}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--gray-500)', marginTop: '4px' }}>
                Autores principales beneficiados
              </div>
            </div>

            {/* Metric 5 */}
            <div style={{ background: 'white', padding: '20px', borderRadius: '16px', border: '1px solid var(--gray-200)', boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--gray-500)', textTransform: 'uppercase' }}>Facultades Activas</span>
                <div style={{ padding: '8px', borderRadius: '10px', background: '#F5F3FF', color: '#7C3AED' }}>
                  <Building2 size={18} />
                </div>
              </div>
              <div style={{ fontSize: '28px', fontWeight: 800, color: '#7C3AED' }}>
                {stats.benefitedFaculties}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--gray-500)', marginTop: '4px' }}>
                Unidades académicas apoyadas
              </div>
            </div>

            {/* Metric 6: Subsidio en Scopus */}
            <div style={{ background: 'white', padding: '20px', borderRadius: '16px', border: '1px solid var(--gray-200)', boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--gray-500)', textTransform: 'uppercase' }}>Subsidio en Scopus</span>
                <div style={{ padding: '8px', borderRadius: '10px', background: '#F0F9FF', color: '#0284C7' }}>
                  <TrendingUp size={18} />
                </div>
              </div>
              <div style={{ fontSize: '28px', fontWeight: 800, color: '#0284C7' }}>
                {scopusCoverage.pct}%
              </div>
              <div style={{ fontSize: '12px', color: 'var(--gray-500)', marginTop: '4px' }}>
                {scopusCoverage.apcCount} de {scopusCoverage.totalScopus} papers Scopus
              </div>
            </div>
          </div>

          {/* Strategic Efficiency KPIs Row */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '16px', marginBottom: '24px' }}>
            <div style={{ background: '#F8FAFC', padding: '16px 20px', borderRadius: '14px', border: '1px solid #E2E8F0', display: 'flex', alignItems: 'center', gap: '14px' }}>
              <div style={{ width: '42px', height: '42px', borderRadius: '10px', background: '#ECFDF5', color: '#059669', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <Sparkles size={20} />
              </div>
              <div>
                <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--gray-500)', textTransform: 'uppercase' }}>Costo Medio Q1 (Top)</div>
                <div style={{ fontSize: '18px', fontWeight: 800, color: '#059669', marginTop: '2px' }}>
                  ${(stats.q1AvgCost / 1000000).toFixed(2)}M <span style={{ fontSize: '11px', fontWeight: 600 }}>COP</span>
                </div>
                <div style={{ fontSize: '11px', color: 'var(--gray-500)' }}>Impacto mundial Scopus/WoS</div>
              </div>
            </div>

            <div style={{ background: '#F8FAFC', padding: '16px 20px', borderRadius: '14px', border: '1px solid #E2E8F0', display: 'flex', alignItems: 'center', gap: '14px' }}>
              <div style={{ width: '42px', height: '42px', borderRadius: '10px', background: '#EFF6FF', color: '#2563EB', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <Clock size={20} />
              </div>
              <div>
                <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--gray-500)', textTransform: 'uppercase' }}>Ciclo Medio de Pago</div>
                <div style={{ fontSize: '18px', fontWeight: 800, color: '#2563EB', marginTop: '2px' }}>
                  {stats.avgLeadTimeDays} <span style={{ fontSize: '12px', fontWeight: 600 }}>días</span>
                </div>
                <div style={{ fontSize: '11px', color: 'var(--gray-500)' }}>Autorización ➔ Giro Tesorería</div>
              </div>
            </div>

            <div style={{ background: '#F8FAFC', padding: '16px 20px', borderRadius: '14px', border: '1px solid #E2E8F0', display: 'flex', alignItems: 'center', gap: '14px' }}>
              <div style={{ width: '42px', height: '42px', borderRadius: '10px', background: '#FEF3C7', color: '#D97706', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <DollarSign size={20} />
              </div>
              <div>
                <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--gray-500)', textTransform: 'uppercase' }}>Retenciones Fiscales</div>
                <div style={{ fontSize: '18px', fontWeight: 800, color: '#D97706', marginTop: '2px' }}>
                  ${(stats.totalRetencionCOP / 1000000).toFixed(2)}M <span style={{ fontSize: '11px', fontWeight: 600 }}>COP</span>
                </div>
                <div style={{ fontSize: '11px', color: 'var(--gray-500)' }}>Retención en origen a editoriales</div>
              </div>
            </div>

            <div style={{ background: '#F8FAFC', padding: '16px 20px', borderRadius: '14px', border: '1px solid #E2E8F0', display: 'flex', alignItems: 'center', gap: '14px' }}>
              <div style={{ width: '42px', height: '42px', borderRadius: '10px', background: '#ECFDF5', color: '#09843B', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <CheckCircle2 size={20} />
              </div>
              <div>
                <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--gray-500)', textTransform: 'uppercase' }}>Verificados en Scopus</div>
                <div style={{ fontSize: '18px', fontWeight: 800, color: '#09843B', marginTop: '2px' }}>
                  {stats.inScopusCount} / {stats.totalArticles} <span style={{ fontSize: '11px', fontWeight: 700 }}>({stats.inScopusPct}%)</span>
                </div>
                <div style={{ fontSize: '11px', color: 'var(--gray-500)' }}>
                  {stats.totalScopusCitations.toLocaleString('es-CO')} citas • {stats.inPressCount} en prensa
                </div>
              </div>
            </div>
          </div>

          {/* Live Scopus Verification Audit Strip */}
          <div style={{
            background: 'white',
            borderRadius: '16px',
            border: '1px solid #BBF7D0',
            padding: '16px 22px',
            marginBottom: '24px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '14px',
            boxShadow: '0 2px 10px rgba(9, 132, 59, 0.05)'
          }}>
            <div>
              <div style={{ fontSize: '13px', fontWeight: 800, color: '#064E24', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <CheckCircle2 size={16} color="#09843B" />
                Cruce de Publicación Efectiva contra Base Oficial Elsevier Scopus ({selectedYear === 'all' ? '2020–2026' : `Vigencia ${selectedYear}`})
              </div>
              <div style={{ fontSize: '12px', color: 'var(--gray-600)', marginTop: '3px' }}>
                Validación automática por EID, DOI y similitud de título frente al perfil institucional Unisimón (AF-ID 60106970 / 60112687).
              </div>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              <button
                type="button"
                onClick={() => { setSelectedScopusState('en_scopus'); setActiveTab('tabla'); }}
                style={{ padding: '6px 12px', borderRadius: '10px', border: '1px solid #A7F3D0', background: '#ECFDF5', color: '#065F46', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
              >
                🟢 En Scopus Unisimón: {stats.inScopusUsbAfidCount}
              </button>
              {stats.inScopusMissingAfidCount > 0 && (
                <button
                  type="button"
                  onClick={() => { setSelectedScopusState('sin_afid'); setActiveTab('tabla'); }}
                  title="Artículos ya indexados en Scopus pero sin AF-ID Unisimón vinculado (revisar en Scopus Affiliation Wizard)"
                  style={{ padding: '6px 12px', borderRadius: '10px', border: '1px solid #FDBA74', background: '#FFF7ED', color: '#C2410C', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
                >
                  🟠 En Scopus sin AF-ID USB: {stats.inScopusMissingAfidCount}
                </button>
              )}
              <button
                type="button"
                onClick={() => { setSelectedScopusState('en_transito'); setActiveTab('tabla'); }}
                style={{ padding: '6px 12px', borderRadius: '10px', border: '1px solid #BAE6FD', background: '#F0F9FF', color: '#0369A1', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
              >
                🔵 Publicados (En tránsito / otra base): {stats.publishedTransitCount}
              </button>
              <button
                type="button"
                onClick={() => { setSelectedScopusState('en_prensa'); setActiveTab('tabla'); }}
                style={{ padding: '6px 12px', borderRadius: '10px', border: '1px solid #E2E8F0', background: '#F8FAFC', color: '#475569', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
              >
                ⏳ En prensa / proceso: {stats.inPressCount}
              </button>
            </div>
          </div>

          {/* ─── TOP 10 PROFESORES & COSTO POR CUARTIL ─── */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(460px, 1fr))', gap: '24px', marginBottom: '24px' }}>
            {/* Panel Top 10 Investigadores */}
            <div style={{ background: 'white', padding: '24px', borderRadius: '18px', border: '1px solid var(--gray-200)', boxShadow: '0 4px 16px rgba(0,0,0,0.03)', minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
                <div>
                  <h3 style={{ fontSize: '16px', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span>🏆</span> Top 10 Profesores con Más Solicitudes APC
                  </h3>
                  <span style={{ fontSize: '12px', color: 'var(--gray-500)' }}>
                    Docentes e investigadores líderes en publicación financiada
                  </span>
                </div>
                <button
                  onClick={() => setActiveTab('top10')}
                  style={{
                    background: '#F1F8F5',
                    color: '#09843B',
                    border: 'none',
                    padding: '6px 12px',
                    borderRadius: '8px',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  Ver Todo el Ranking ↗
                </button>
              </div>

              {/* Top 3 Podium Highlights */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px', marginBottom: '16px' }}>
                {top10Researchers.slice(0, 3).map((prof, idx) => {
                  const medals = ['🥇', '🥈', '🥉'];
                  const borderColors = ['#F59E0B', '#94A3B8', '#D97706'];
                  const bgColors = ['#FEF3C7', '#F1F5F9', '#FFEDD5'];
                  return (
                    <div
                      key={prof.name}
                      onClick={() => handleFilterByResearcher(prof.name)}
                      title={`Ver los ${prof.articlesCount} artículos de ${prof.name}`}
                      style={{
                        background: bgColors[idx],
                        border: `1px solid ${borderColors[idx]}`,
                        borderRadius: '12px',
                        padding: '12px',
                        textAlign: 'center',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ fontSize: '20px' }}>{medals[idx]}</div>
                      <div style={{ fontSize: '13px', fontWeight: 800, color: 'var(--gray-900)', marginTop: '2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={prof.name}>
                        {prof.name}
                      </div>
                      <div style={{ fontSize: '16px', fontWeight: 800, color: '#09843B', marginTop: '2px' }}>
                        {prof.articlesCount} <span style={{ fontSize: '10px', fontWeight: 600 }}>artículos</span>
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--gray-600)', marginTop: '2px' }}>
                        ${(prof.totalCOP / 1000000).toFixed(1)}M COP
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Ranking rows 4 to 10 */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {top10Researchers.slice(3, 10).map((prof, idx) => (
                  <div
                    key={prof.name}
                    onClick={() => handleFilterByResearcher(prof.name)}
                    title={`Ver los ${prof.articlesCount} artículos de ${prof.name}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '8px 12px',
                      background: '#F8FAFC',
                      borderRadius: '10px',
                      border: '1px solid #E2E8F0',
                      fontSize: '12px',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1 }}>
                      <span style={{ width: '20px', fontWeight: 800, color: 'var(--gray-400)' }}>#{idx + 4}</span>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontWeight: 700, color: 'var(--gray-800)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {prof.name}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--gray-500)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {prof.faculty}
                        </div>
                      </div>
                    </div>
                    <div style={{ textAlign: 'right', marginLeft: '12px', flexShrink: 0 }}>
                      <div style={{ fontWeight: 800, color: '#09843B' }}>
                        {prof.articlesCount} papers
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--gray-500)' }}>
                        ${(prof.totalCOP / 1000000).toFixed(1)}M COP
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Gráfico Costo Promedio por Cuartil */}
            <div style={{ background: 'white', padding: '24px', borderRadius: '18px', border: '1px solid var(--gray-200)', boxShadow: '0 4px 16px rgba(0,0,0,0.03)', minWidth: 0 }}>
              <div style={{ marginBottom: '16px' }}>
                <h3 style={{ fontSize: '16px', fontWeight: 800, margin: 0 }}>Costo Promedio de APC por Cuartil ($M COP)</h3>
                <span style={{ fontSize: '12px', color: 'var(--gray-500)' }}>Relación entre el factor de impacto internacional y el costo del APC</span>
              </div>
              <div style={{ height: '280px', width: '100%', minWidth: 0 }}>
                <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 520, height: 260 }}>
                  <BarChart data={quartileCostChartData} margin={{ top: 10, right: 20, left: -10, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
                    <XAxis dataKey="cuartil" tickLine={false} stroke="#64748B" fontSize={12} />
                    <YAxis tickLine={false} stroke="#64748B" fontSize={11} unit="M" />
                    <Tooltip
                      contentStyle={{ background: 'white', borderRadius: '10px', boxShadow: '0 6px 20px rgba(0,0,0,0.1)', border: '1px solid #E2E8F0', fontSize: '12px' }}
                      formatter={(val: any, name: any, item: any) => [`$${item.payload.avgCostCOP.toLocaleString('es-CO')} COP (${item.payload.paidCount} papers)`, 'Costo Promedio']}
                    />
                    <Bar dataKey="avgCostM" name="Costo Promedio ($M COP)" radius={[6, 6, 0, 0]} barSize={42}>
                      {quartileCostChartData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Cuartil cost callout */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px', borderTop: '1px solid var(--gray-100)', paddingTop: '14px', marginTop: '10px', textAlign: 'center' }}>
                {quartileCostChartData.map(c => (
                  <div key={c.cuartil} style={{ background: '#F8FAFC', padding: '8px 4px', borderRadius: '8px', border: '1px solid #E2E8F0' }}>
                    <div style={{ fontSize: '11px', fontWeight: 800, color: c.color }}>{c.cuartil}</div>
                    <div style={{ fontSize: '12px', fontWeight: 800, color: 'var(--gray-900)', marginTop: '2px' }}>
                      ${(c.avgCostCOP / 1000000).toFixed(1)}M
                    </div>
                    <div style={{ fontSize: '10px', color: 'var(--gray-500)' }}>
                      {c.paidCount} papers
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* ─── SCOPUS BENCHMARK: APALANCAMIENTO Y SUBSIDIO APC ─── */}
          <div style={{ background: 'white', padding: '24px 28px', borderRadius: '18px', border: '1px solid var(--gray-200)', boxShadow: '0 4px 16px rgba(0,0,0,0.03)', marginBottom: '24px', minWidth: 0 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '16px', marginBottom: '20px' }}>
              <div>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: '#E0F2FE', color: '#0369A1', padding: '4px 12px', borderRadius: '20px', fontSize: '11px', fontWeight: 700, marginBottom: '6px' }}>
                  <Sparkles size={13} /> BENCHMARK OFICIAL SCOPUS (AF-ID 60106970 / 60112687)
                </div>
                <h3 style={{ fontSize: '18px', fontWeight: 800, margin: 0, color: 'var(--gray-900)' }}>
                  Apalancamiento de APC en la Producción Científica Scopus Unisimón
                </h3>
                <p style={{ fontSize: '13px', color: 'var(--gray-500)', margin: '4px 0 0 0' }}>
                  Porcentaje de artículos y revisiones indexados en Scopus que fueron subsidiados y financiados con la Bolsa de Presupuesto APC.
                </p>
              </div>

              <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                <div style={{ padding: '10px 18px', background: '#F0FDF4', borderRadius: '12px', border: '1px solid #BBF7D0', textAlign: 'center' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: '#166534', textTransform: 'uppercase' }}>Subsidio Global Unisimón</div>
                  <div style={{ fontSize: '24px', fontWeight: 800, color: '#09843B' }}>{scopusCoverage.pct}%</div>
                  <div style={{ fontSize: '11px', color: '#166534' }}>{scopusCoverage.apcCount} de {scopusCoverage.totalScopus} publicaciones</div>
                </div>
              </div>
            </div>

            {/* Chart comparing Scopus Total vs APC Funded */}
            <div style={{ height: '300px', width: '100%', minWidth: 0 }}>
              <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 520, height: 260 }}>
                <ComposedChart data={scopusCoverage.yearlyScopusComparison} margin={{ top: 10, right: 20, left: -10, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
                  <XAxis dataKey="year" tickLine={false} stroke="#64748B" fontSize={12} />
                  <YAxis yAxisId="left" tickLine={false} stroke="#64748B" fontSize={12} />
                  <YAxis yAxisId="right" orientation="right" tickLine={false} stroke="#7C3AED" fontSize={12} unit="%" />
                  <Tooltip
                    contentStyle={{ background: 'white', borderRadius: '10px', boxShadow: '0 6px 20px rgba(0,0,0,0.1)', border: '1px solid #E2E8F0', fontSize: '12px' }}
                    formatter={(val: any, name: any) => [
                      name === 'coveragePct' ? `${val}%` : `${val} papers`,
                      name === 'coveragePct' ? '% Subsidiado con APC' : name === 'scopusTotal' ? 'Total Scopus Unisimón' : 'Artículos Financiados APC'
                    ]}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar yAxisId="left" dataKey="scopusTotal" name="Total Scopus Unisimón" fill="#94A3B8" radius={[6, 6, 0, 0]} barSize={26} />
                  <Bar yAxisId="left" dataKey="apcTotal" name="Artículos Financiados APC" fill="#09843B" radius={[6, 6, 0, 0]} barSize={26} />
                  <Line yAxisId="right" type="monotone" dataKey="coveragePct" name="% Subsidiado con APC" stroke="#7C3AED" strokeWidth={3} dot={{ r: 5, fill: '#7C3AED' }} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>

            {/* Yearly Badges Summary */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '10px', borderTop: '1px solid var(--gray-100)', paddingTop: '16px', marginTop: '16px' }}>
              {scopusCoverage.yearlyScopusComparison.map(item => (
                <div key={item.year} style={{ background: '#F8FAFC', padding: '10px', borderRadius: '10px', border: '1px solid #E2E8F0', textAlign: 'center' }}>
                  <div style={{ fontSize: '12px', fontWeight: 800, color: 'var(--gray-700)' }}>Vigencia {item.year}</div>
                  <div style={{ fontSize: '18px', fontWeight: 800, color: item.coveragePct >= 30 ? '#09843B' : '#0369A1', marginTop: '2px' }}>
                    {item.coveragePct}%
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--gray-500)', marginTop: '2px' }}>
                    {item.apcTotal} / {item.scopusTotal} papers
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* ─── CHARTS ROW 1 ─── */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(460px, 1fr))', gap: '24px', marginBottom: '24px' }}>
            {/* Chart 1: Historical Evolution (Articles vs Millions COP) */}
            <div style={{ background: 'white', padding: '24px', borderRadius: '18px', border: '1px solid var(--gray-200)', boxShadow: '0 4px 16px rgba(0,0,0,0.03)', minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
                <div>
                  <h3 style={{ fontSize: '16px', fontWeight: 800, margin: 0 }}>Evolución Interanual de Apoyos APC</h3>
                  <span style={{ fontSize: '12px', color: 'var(--gray-500)' }}>Artículos financiados vs Inversión en Millones COP</span>
                </div>
              </div>
              <div style={{ height: '300px', width: '100%', minWidth: 0 }}>
                <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 520, height: 260 }}>
                  <ComposedChart data={yearlyTrendData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
                    <XAxis dataKey="year" tickLine={false} stroke="#64748B" fontSize={12} />
                    <YAxis yAxisId="left" tickLine={false} stroke="#64748B" fontSize={12} />
                    <YAxis yAxisId="right" orientation="right" tickLine={false} stroke="#09843B" fontSize={12} />
                    <Tooltip
                      contentStyle={{ background: 'white', borderRadius: '10px', boxShadow: '0 6px 20px rgba(0,0,0,0.1)', border: '1px solid #E2E8F0', fontSize: '12px' }}
                      formatter={(val: any, name: any) => [name === 'inversionM' ? `$${val}M COP` : `${val} papers`, name === 'inversionM' ? 'Inversión' : 'Artículos']}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar yAxisId="left" dataKey="articulos" name="Artículos" fill="#3B82F6" radius={[6, 6, 0, 0]} barSize={28} />
                    <Line yAxisId="right" type="monotone" dataKey="inversionM" name="Inversión ($M COP)" stroke="#09843B" strokeWidth={3} dot={{ r: 5, fill: '#09843B' }} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Chart 2: Quartile Distribution (Donut) */}
            <div style={{ background: 'white', padding: '24px', borderRadius: '18px', border: '1px solid var(--gray-200)', boxShadow: '0 4px 16px rgba(0,0,0,0.03)', minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
                <div>
                  <h3 style={{ fontSize: '16px', fontWeight: 800, margin: 0 }}>Distribución por Cuartil de Impacto</h3>
                  <span style={{ fontSize: '12px', color: 'var(--gray-500)' }}>Clasificación indexada (Q1, Q2, Q3, Q4)</span>
                </div>
                <span style={{ fontSize: '12px', fontWeight: 700, color: '#10B981', background: '#ECFDF5', padding: '4px 10px', borderRadius: '20px' }}>
                  {stats.highImpactPct}% Q1/Q2
                </span>
              </div>
              <div style={{ height: '300px', width: '100%', minWidth: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 520, height: 260 }}>
                  <PieChart>
                    <Pie
                      data={quartileChartData}
                      cx="50%"
                      cy="50%"
                      innerRadius={65}
                      outerRadius={105}
                      paddingAngle={4}
                      dataKey="value"
                    >
                      {quartileChartData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{ background: 'white', borderRadius: '10px', boxShadow: '0 6px 20px rgba(0,0,0,0.1)', border: '1px solid #E2E8F0', fontSize: '12px' }}
                      formatter={(val: any) => [`${val} artículos (${Math.round((Number(val) / (stats.totalArticles || 1)) * 100)}%)`, 'Cantidad']}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* ─── CHARTS ROW 2 ─── */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(460px, 1fr))', gap: '24px', marginBottom: '24px' }}>
            {/* Chart 3: Top Faculties */}
            <div style={{ background: 'white', padding: '24px', borderRadius: '18px', border: '1px solid var(--gray-200)', boxShadow: '0 4px 16px rgba(0,0,0,0.03)', minWidth: 0 }}>
              <div style={{ marginBottom: '16px' }}>
                <h3 style={{ fontSize: '16px', fontWeight: 800, margin: 0 }}>Publicaciones por Facultad Beneficiada</h3>
                <span style={{ fontSize: '12px', color: 'var(--gray-500)' }}>Unidades académicas con mayor adjudicación de recursos APC</span>
              </div>
              <div style={{ height: '295px', width: '100%', minWidth: 0 }}>
                <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 520, height: 260 }}>
                  <BarChart data={facultyChartData} layout="vertical" margin={{ top: 5, right: 30, left: 10, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#F1F5F9" />
                    <XAxis type="number" tickLine={false} stroke="#64748B" fontSize={11} />
                    <YAxis dataKey="facultad" type="category" tickLine={false} stroke="#64748B" fontSize={11} width={230} />
                    <Tooltip
                      contentStyle={{ background: 'white', borderRadius: '10px', boxShadow: '0 6px 20px rgba(0,0,0,0.1)', border: '1px solid #E2E8F0', fontSize: '12px' }}
                      formatter={(val: any, name: any) => [name === 'count' ? `${val} artículos` : `$${val}M COP`, name === 'count' ? 'Artículos' : 'Inversión']}
                    />
                    <Bar dataKey="count" name="Artículos" fill="#00838F" radius={[0, 6, 6, 0]} barSize={20} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Chart 4: Top Publishers & Foreign Currencies */}
            <div style={{ background: 'white', padding: '24px', borderRadius: '18px', border: '1px solid var(--gray-200)', boxShadow: '0 4px 16px rgba(0,0,0,0.03)', minWidth: 0 }}>
              <div style={{ marginBottom: '16px' }}>
                <h3 style={{ fontSize: '16px', fontWeight: 800, margin: 0 }}>Principales Casas Editoriales y Divisas</h3>
                <span style={{ fontSize: '12px', color: 'var(--gray-500)' }}>Distribución de proveedores editoriales internacionales</span>
              </div>

              {/* Publisher list with progress bars */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '20px' }}>
                {topPublishersData.map((item, idx) => {
                  const maxCount = topPublishersData[0]?.count || 1;
                  const pct = Math.round((item.count / maxCount) * 100);
                  return (
                    <div key={item.name}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                        <span style={{ color: 'var(--gray-800)' }}>{idx + 1}. {item.name}</span>
                        <span style={{ color: 'var(--primary)' }}>{item.count} artículos</span>
                      </div>
                      <div style={{ height: '8px', background: 'var(--gray-100)', borderRadius: '4px', overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: `${pct}%`, background: '#09843B', borderRadius: '4px' }} />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Currencies Pills */}
              <div style={{ borderTop: '1px solid var(--gray-100)', paddingTop: '14px' }}>
                <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--gray-500)', textTransform: 'uppercase' }}>
                  Liquidación Multi-Divisa a Pesos Colombianos (TRM Fecha de Pago + BCE):
                </span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '8px' }}>
                  {currencyBreakdown.map(([curr, info]) => (
                    <div key={curr} style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', padding: '6px 10px', borderRadius: '8px', fontSize: '12px', fontWeight: 600, color: 'var(--gray-700)' }}>
                      <div>
                        <span style={{ color: '#00838F', fontWeight: 800 }}>{curr}</span>: {info.count} fact. ({info.montoDivisa.toLocaleString('es-CO', { maximumFractionDigits: 2 })} {curr})
                      </div>
                      <div style={{ fontSize: '11px', color: '#09843B', fontWeight: 700, marginTop: '2px' }}>
                        ≈ ${(info.copTotal / 1000000).toFixed(2)}M COP {info.pendingCount > 0 ? `• ⏳ ${info.pendingCount} por pagar` : ''}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {/* ─── TAB: TOP 10 PROFESORES & DEMANDA INSTITUCIONAL ─── */}
      {activeTab === 'top10' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          {/* Header Card */}
          <div style={{
            background: 'white',
            borderRadius: '18px',
            padding: '24px 28px',
            border: '1px solid var(--gray-200)',
            boxShadow: '0 4px 16px rgba(0,0,0,0.03)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '16px'
          }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                <span style={{ background: '#ECFDF5', color: '#09843B', padding: '4px 10px', borderRadius: '12px', fontSize: '11px', fontWeight: 700, letterSpacing: '0.5px' }}>
                  DEMANDA INSTITUCIONAL APC
                </span>
                <span style={{ fontSize: '12px', color: 'var(--gray-500)' }}>
                  Período: {selectedYear === 'all' ? 'Histórico Consolidado 2020 - 2026' : `Vigencia ${selectedYear}`}
                </span>
              </div>
              <h2 style={{ fontSize: '22px', fontWeight: 800, margin: 0, color: 'var(--gray-900)' }}>
                Top Investigadores con Mayor Solicitud de Pagos APC
              </h2>
              <p style={{ fontSize: '13px', color: 'var(--gray-500)', margin: '4px 0 0 0' }}>
                Identificación de líderes de publicación científica, índice de adjudicación presupuestal y calidad por cuartiles Scopus / Web of Science.
              </p>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '11px', color: 'var(--gray-500)', textTransform: 'uppercase', fontWeight: 700 }}>Total Investigadores</div>
                <div style={{ fontSize: '22px', fontWeight: 800, color: '#09843B' }}>{rankedResearchers.length}</div>
              </div>
              <div style={{ height: '36px', width: '1px', background: 'var(--gray-200)' }} />
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '11px', color: 'var(--gray-500)', textTransform: 'uppercase', fontWeight: 700 }}>Concentración Top 10</div>
                <div style={{ fontSize: '22px', fontWeight: 800, color: '#00838F' }}>
                  {Math.round((top10Researchers.reduce((acc, r) => acc + r.articlesCount, 0) / (activeFilteredPayments.length || 1)) * 100)}%
                </div>
              </div>
            </div>
          </div>

          {/* Podium (Top 3) */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '20px' }}>
            {top10Researchers.slice(0, 3).map((prof, idx) => {
              const medals = ['🥇', '🥈', '🥉'];
              const titles = ['1er Lugar Institucional', '2do Lugar Institucional', '3er Lugar Institucional'];
              const accents = ['#B45309', '#475569', '#B45309'];
              const bgs = [
                'linear-gradient(145deg, #FEFCE8 0%, #FFFFFF 100%)',
                'linear-gradient(145deg, #F8FAFC 0%, #FFFFFF 100%)',
                'linear-gradient(145deg, #FFFBEB 0%, #FFFFFF 100%)'
              ];
              const borders = ['#FDE047', '#CBD5E1', '#FCD34D'];

              return (
                <div key={prof.name} style={{
                  background: bgs[idx],
                  border: `2px solid ${borders[idx]}`,
                  borderRadius: '18px',
                  padding: '24px',
                  boxShadow: '0 6px 20px rgba(0,0,0,0.04)',
                  position: 'relative',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between'
                }}>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                      <span style={{ fontSize: '28px' }}>{medals[idx]}</span>
                      <span style={{ fontSize: '11px', fontWeight: 800, color: accents[idx], background: 'white', padding: '4px 10px', borderRadius: '20px', border: `1px solid ${borders[idx]}` }}>
                        {titles[idx]}
                      </span>
                    </div>

                    <h3 style={{ fontSize: '17px', fontWeight: 800, color: 'var(--gray-900)', margin: '0 0 4px 0', lineHeight: 1.3 }}>
                      {prof.name}
                    </h3>
                    <p style={{ fontSize: '12px', color: 'var(--gray-500)', margin: '0 0 8px 0' }}>
                      {prof.faculty}
                    </p>
                    {(prof.scopusAuthorId || prof.orcid) && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '12px' }}>
                        {prof.scopusAuthorId && (
                          <a
                            href={`https://www.scopus.com/authid/detail.uri?authorId=${prof.scopusAuthorId}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ fontSize: '10.5px', fontWeight: 700, background: '#FFF7ED', color: '#C2410C', border: '1px solid #FED7AA', padding: '2px 7px', borderRadius: '6px', textDecoration: 'none' }}
                          >
                            AU-ID: {prof.scopusAuthorId} ↗
                          </a>
                        )}
                        {prof.orcid && (
                          <a
                            href={prof.orcid}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ fontSize: '10.5px', fontWeight: 700, background: '#ECFDF5', color: '#065F46', border: '1px solid #A7F3D0', padding: '2px 7px', borderRadius: '6px', textDecoration: 'none' }}
                          >
                            ORCID ↗
                          </a>
                        )}
                      </div>
                    )}

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '16px' }}>
                      <div style={{ background: 'white', padding: '10px', borderRadius: '10px', border: '1px solid #E2E8F0' }}>
                        <div style={{ fontSize: '10px', color: 'var(--gray-500)', textTransform: 'uppercase', fontWeight: 700 }}>Artículos</div>
                        <div style={{ fontSize: '20px', fontWeight: 800, color: '#09843B' }}>{prof.articlesCount}</div>
                        <div style={{ fontSize: '10px', color: 'var(--gray-500)' }}>{prof.q1Count} en Q1 / {prof.q2Count} en Q2</div>
                      </div>
                      <div style={{ background: 'white', padding: '10px', borderRadius: '10px', border: '1px solid #E2E8F0' }}>
                        <div style={{ fontSize: '10px', color: 'var(--gray-500)', textTransform: 'uppercase', fontWeight: 700 }}>Inversión Total</div>
                        <div style={{ fontSize: '16px', fontWeight: 800, color: '#00838F', marginTop: '2px' }}>
                          ${(prof.totalCOP / 1000000).toFixed(1)}M
                        </div>
                        <div style={{ fontSize: '10px', color: 'var(--gray-500)' }}>COP Total</div>
                      </div>
                    </div>

                    <div style={{ background: 'rgba(255,255,255,0.7)', padding: '10px 12px', borderRadius: '10px', border: '1px solid #E2E8F0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                      <span style={{ fontSize: '11px', color: 'var(--gray-600)' }}>Promedio por paper:</span>
                      <span style={{ fontSize: '12px', fontWeight: 800, color: 'var(--gray-800)' }}>
                        ${prof.avgCOP.toLocaleString('es-CO')} COP
                      </span>
                    </div>
                  </div>

                  <button
                    onClick={() => handleFilterByResearcher(prof.name)}
                    style={{
                      width: '100%',
                      padding: '10px',
                      borderRadius: '10px',
                      background: 'white',
                      border: '1px solid var(--gray-300)',
                      color: 'var(--gray-800)',
                      fontSize: '12px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                      boxShadow: '0 2px 6px rgba(0,0,0,0.04)',
                      transition: 'all 0.15s ease'
                    }}
                    onMouseEnter={e => {
                      e.currentTarget.style.background = '#09843B';
                      e.currentTarget.style.color = 'white';
                      e.currentTarget.style.borderColor = '#09843B';
                    }}
                    onMouseLeave={e => {
                      e.currentTarget.style.background = 'white';
                      e.currentTarget.style.color = 'var(--gray-800)';
                      e.currentTarget.style.borderColor = 'var(--gray-300)';
                    }}
                  >
                    Ver sus {prof.articlesCount} artículos <ExternalLink size={13} />
                  </button>
                </div>
              );
            })}
          </div>

          {/* Ranking Table & Research Groups Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(460px, 1fr))', gap: '24px' }}>
            {/* Full Top 10 Table */}
            <div style={{ background: 'white', borderRadius: '18px', border: '1px solid var(--gray-200)', boxShadow: '0 4px 16px rgba(0,0,0,0.03)', overflow: 'hidden' }}>
              <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--gray-100)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <h3 style={{ fontSize: '16px', fontWeight: 800, margin: 0 }}>Tabla Detallada de Investigadores Líderes</h3>
                  <span style={{ fontSize: '12px', color: 'var(--gray-500)' }}>Desglose de artículos, impacto indexado e inversión asignada</span>
                </div>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px' }}>
                  <thead>
                    <tr style={{ background: '#F8FAFC', borderBottom: '2px solid var(--gray-200)', color: 'var(--gray-600)', fontSize: '11px', textTransform: 'uppercase' }}>
                      <th style={{ padding: '12px 16px', width: '50px' }}>Rank</th>
                      <th style={{ padding: '12px 16px' }}>Investigador</th>
                      <th style={{ padding: '12px 16px', textAlign: 'center' }}>Papers</th>
                      <th style={{ padding: '12px 16px', textAlign: 'center' }}>Cuartiles</th>
                      <th style={{ padding: '12px 16px', textAlign: 'right' }}>Total Invertido</th>
                      <th style={{ padding: '12px 16px', textAlign: 'right' }}>Promedio / Paper</th>
                      <th style={{ padding: '12px 16px', textAlign: 'center' }}>Acción</th>
                    </tr>
                  </thead>
                  <tbody>
                    {top10Researchers.map((prof, idx) => (
                      <tr key={prof.name} style={{ borderBottom: '1px solid var(--gray-100)', transition: 'background 0.15s' }}>
                        <td style={{ padding: '14px 16px', fontWeight: 800, color: idx < 3 ? '#09843B' : 'var(--gray-500)' }}>
                          #{idx + 1}
                        </td>
                        <td style={{ padding: '14px 16px' }}>
                          <div style={{ fontWeight: 700, color: 'var(--gray-900)' }}>{prof.name}</div>
                          <div style={{ fontSize: '11px', color: 'var(--gray-500)' }}>{prof.faculty}</div>
                          {(prof.scopusAuthorId || prof.orcid) && (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', marginTop: '3px' }}>
                              {prof.scopusAuthorId && (
                                <a
                                  href={`https://www.scopus.com/authid/detail.uri?authorId=${prof.scopusAuthorId}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={{ fontSize: '10px', fontWeight: 700, color: '#C2410C', background: '#FFF7ED', padding: '1px 6px', borderRadius: '4px', textDecoration: 'none' }}
                                >
                                  Scopus ID: {prof.scopusAuthorId} ↗
                                </a>
                              )}
                              {prof.scopusProfileCount > 1 && (
                                <span
                                  title="El investigador registra múltiples códigos AU-ID en el directorio Metri-K"
                                  style={{ fontSize: '10px', fontWeight: 700, color: '#92400E', background: '#FEF3C7', padding: '1px 6px', borderRadius: '4px' }}
                                >
                                  {prof.scopusProfileCount} AU-IDs
                                </span>
                              )}
                              {prof.orcid && (
                                <a
                                  href={prof.orcid}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={{ fontSize: '10px', fontWeight: 700, color: '#065F46', background: '#ECFDF5', padding: '1px 6px', borderRadius: '4px', textDecoration: 'none' }}
                                >
                                  ORCID ↗
                                </a>
                              )}
                            </div>
                          )}
                        </td>
                        <td style={{ padding: '14px 16px', textAlign: 'center' }}>
                          <span style={{ background: '#ECFDF5', color: '#09843B', fontWeight: 800, padding: '3px 9px', borderRadius: '12px', fontSize: '12px' }}>
                            {prof.articlesCount}
                          </span>
                        </td>
                        <td style={{ padding: '14px 16px', textAlign: 'center' }}>
                          <div style={{ display: 'inline-flex', gap: '4px' }}>
                            {prof.q1Count > 0 && (
                              <span style={{ background: '#DCFCE7', color: '#166534', padding: '2px 6px', borderRadius: '6px', fontSize: '10px', fontWeight: 700 }}>
                                {prof.q1Count} Q1
                              </span>
                            )}
                            {prof.q2Count > 0 && (
                              <span style={{ background: '#DBEAFE', color: '#1E40AF', padding: '2px 6px', borderRadius: '6px', fontSize: '10px', fontWeight: 700 }}>
                                {prof.q2Count} Q2
                              </span>
                            )}
                            {(prof.articlesCount - prof.q1Count - prof.q2Count) > 0 && (
                              <span style={{ background: '#F1F5F9', color: '#475569', padding: '2px 6px', borderRadius: '6px', fontSize: '10px', fontWeight: 700 }}>
                                {prof.articlesCount - prof.q1Count - prof.q2Count} Otros
                              </span>
                            )}
                          </div>
                        </td>
                        <td style={{ padding: '14px 16px', textAlign: 'right', fontWeight: 700, color: 'var(--gray-800)' }}>
                          ${prof.totalCOP.toLocaleString('es-CO')} COP
                        </td>
                        <td style={{ padding: '14px 16px', textAlign: 'right', color: 'var(--gray-600)', fontSize: '12px' }}>
                          ${prof.avgCOP.toLocaleString('es-CO')}
                        </td>
                        <td style={{ padding: '14px 16px', textAlign: 'center' }}>
                          <button
                            onClick={() => handleFilterByResearcher(prof.name)}
                            title="Filtrar en el registro de artículos"
                            style={{
                              background: '#F1F8F5',
                              color: '#09843B',
                              border: 'none',
                              padding: '5px 10px',
                              borderRadius: '8px',
                              cursor: 'pointer',
                              fontWeight: 600,
                              fontSize: '11px'
                            }}
                          >
                            Ver artículos ↗
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Research Groups & Strategic Takeaways */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
              {/* Top Research Groups */}
              <div style={{ background: 'white', padding: '24px', borderRadius: '18px', border: '1px solid var(--gray-200)', boxShadow: '0 4px 16px rgba(0,0,0,0.03)' }}>
                <div style={{ marginBottom: '16px' }}>
                  <h3 style={{ fontSize: '16px', fontWeight: 800, margin: 0 }}>Top Grupos de Investigación Financiados</h3>
                  <span style={{ fontSize: '12px', color: 'var(--gray-500)' }}>Colectivos de investigación con mayor absorción de fondos APC</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {topGroups.map((g, idx) => (
                    <div
                      key={g.name}
                      onClick={() => handleFilterByGroup(g.name)}
                      title="Clic para ver los artículos financiados de este grupo"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '12px 14px',
                        background: '#F8FAFC',
                        borderRadius: '12px',
                        border: '1px solid #E2E8F0',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
                        <span style={{ width: '24px', height: '24px', borderRadius: '50%', background: '#E2E8F0', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', fontWeight: 800, color: 'var(--gray-700)' }}>
                          {idx + 1}
                        </span>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontWeight: 700, fontSize: '12px', color: 'var(--gray-900)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={g.name}>
                            {g.name}
                          </div>
                          <div style={{ fontSize: '11px', color: 'var(--gray-500)' }}>
                            Inversión: ${(g.totalCOP / 1000000).toFixed(1)}M COP
                          </div>
                        </div>
                      </div>
                      <div style={{ textAlign: 'right', marginLeft: '12px', flexShrink: 0 }}>
                        <span style={{ background: '#ECFDF5', color: '#09843B', fontWeight: 800, padding: '4px 10px', borderRadius: '12px', fontSize: '12px' }}>
                          {g.count} artículos
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Strategic Insights */}
              <div style={{ background: 'linear-gradient(135deg, #F0FDF4 0%, #E8F5E9 100%)', padding: '24px', borderRadius: '18px', border: '1px solid #C8E6C9' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
                  <Sparkles size={18} color="#09843B" />
                  <h4 style={{ fontSize: '14px', fontWeight: 800, margin: 0, color: '#1B5E20' }}>
                    Conclusiones de Demanda e Impacto
                  </h4>
                </div>
                <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '12px', color: '#2E7D32', lineHeight: 1.6 }}>
                  {top10Researchers[0] && (
                    <li>
                      <strong>Liderazgo Productivo:</strong> {top10Researchers[0].name} y su equipo lideran la demanda institucional con {top10Researchers[0].articlesCount} artículos apoyados ({top10Researchers[0].q1Count} en Q1), con una inversión acumulada de ${(top10Researchers[0].totalCOP / 1000000).toFixed(1)}M COP.
                    </li>
                  )}
                  <li>
                    <strong>Rendimiento de Cuartiles:</strong> El {stats.highImpactPct}% de las solicitudes financiadas ({stats.highImpactCount} de {stats.totalArticles}) se concentran en revistas de alto impacto (Q1 y Q2), fortaleciendo la visibilidad internacional en Scopus y Web of Science.
                  </li>
                  <li>
                    <strong>Costo Medio Multi-Divisa:</strong> El ticket promedio liquidado en pesos es de ${(stats.avgCostCOP / 1000000).toFixed(2)}M COP por artículo (con papers Q1 promediando ${(stats.q1AvgCost / 1000000).toFixed(2)}M COP), convirtiendo facturas en CHF, USD, EUR y GBP con la TRM oficial de la fecha de pago.
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── TAB 2: DATA TABLE & DETAILED SEARCH ─── */}
      {activeTab === 'tabla' && (
        <div style={{ background: 'white', borderRadius: '18px', border: '1px solid var(--gray-200)', boxShadow: '0 4px 16px rgba(0,0,0,0.03)', overflow: 'hidden' }}>
          {/* Filters Bar */}
          <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--gray-100)', display: 'flex', flexWrap: 'wrap', gap: '14px', alignItems: 'center', justifyContent: 'space-between' }}>
            {/* Search Box */}
            <div style={{ position: 'relative', minWidth: '280px', flex: 1 }}>
              <Search size={16} color="var(--gray-400)" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }} />
              <input
                type="text"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                placeholder="Buscar por autor, título, revista, editorial, factura o ISSN..."
                style={{
                  width: '100%',
                  padding: '9px 12px 9px 36px',
                  borderRadius: '10px',
                  border: '1px solid var(--gray-300)',
                  fontSize: '13px',
                  outline: 'none'
                }}
              />
              {searchTerm && (
                <button
                  onClick={() => setSearchTerm('')}
                  style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--gray-400)' }}
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {/* Dropdown Filters */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
              {/* Cuartil filter */}
              <select
                value={selectedQuartile}
                onChange={e => setSelectedQuartile(e.target.value)}
                style={{ padding: '8px 12px', borderRadius: '10px', border: '1px solid var(--gray-300)', fontSize: '13px', background: 'white' }}
              >
                <option value="all">Todos los Cuartiles</option>
                <option value="Q1">Q1 (Primer Cuartil)</option>
                <option value="Q2">Q2 (Segundo Cuartil)</option>
                <option value="Q3">Q3 (Tercer Cuartil)</option>
                <option value="Q4">Q4 (Cuarto Cuartil)</option>
                <option value="S/C">Sin Clasificar</option>
              </select>

              {/* Status filter */}
              <select
                value={selectedStatus}
                onChange={e => setSelectedStatus(e.target.value)}
                style={{ padding: '8px 12px', borderRadius: '10px', border: '1px solid var(--gray-300)', fontSize: '13px', background: 'white' }}
              >
                <option value="all">Todos los Estados</option>
                <option value="APROBADOS">✅ Todos los Aprobados (Pagados + Por girar)</option>
                <option value="PAGADA">PAGADA (Liquidada)</option>
                <option value="PENDIENTE">⏳ PENDIENTE (Proyectada próx. semana)</option>
                <option value="NO AVALADA">NO AVALADA</option>
                <option value="NO APROBADO">NO APROBADO</option>
                <option value="ANULADA">ANULADA</option>
              </select>

              {/* Scopus Publication Status filter */}
              <select
                value={selectedScopusState}
                onChange={e => setSelectedScopusState(e.target.value)}
                style={{ padding: '8px 12px', borderRadius: '10px', border: '1px solid var(--gray-300)', fontSize: '13px', background: 'white' }}
              >
                <option value="all">Scopus: Todos</option>
                <option value="en_scopus">🟢 Ya publicados en Scopus</option>
                <option value="sin_afid">🟠 En Scopus (Vincular AF-ID USB)</option>
                <option value="en_transito">🔵 Publicado con link (No Scopus)</option>
                <option value="en_prensa">⏳ En prensa / Sin publicar aún</option>
              </select>

              {/* Faculty filter */}
              <select
                value={selectedFaculty}
                onChange={e => setSelectedFaculty(e.target.value)}
                style={{ padding: '8px 12px', borderRadius: '10px', border: '1px solid var(--gray-300)', fontSize: '13px', background: 'white', maxWidth: '200px' }}
              >
                <option value="all">Todas las Facultades</option>
                {availableFaculties.map(f => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Active Entity Filter Banner (Researcher or Research Group) */}
          {(selectedResearcher || selectedGroup) && (
            <div style={{
              padding: '12px 24px',
              background: '#F0FDF4',
              borderBottom: '1px solid #BBF7D0',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', fontSize: '13px', color: '#166534', fontWeight: 700 }}>
                {selectedResearcher && (
                  <span>
                    👤 Investigador estandarizado: <strong>{selectedResearcher}</strong> ({fullyFilteredPayments.length} artículos)
                  </span>
                )}
                {selectedGroup && (
                  <span>
                    🏛️ Grupo de investigación: <strong>{selectedGroup}</strong> ({fullyFilteredPayments.length} artículos)
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedResearcher('');
                  setSelectedGroup('');
                  setSelectedStatus('all');
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '5px 12px',
                  borderRadius: '8px',
                  border: '1px solid #86EFAC',
                  background: 'white',
                  color: '#166534',
                  fontSize: '12px',
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                <X size={13} /> Limpiar filtro ({payments.length} totales)
              </button>
            </div>
          )}

          {/* Table */}
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px' }}>
              <thead>
                <tr style={{ background: '#F8FAFC', borderBottom: '2px solid var(--gray-200)', color: 'var(--gray-600)', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  <th style={{ padding: '14px 16px', width: '70px' }}>Año / #</th>
                  <th style={{ padding: '14px 16px' }}>Investigador</th>
                  <th style={{ padding: '14px 16px' }}>Título del Artículo / Revista</th>
                  <th style={{ padding: '14px 16px', width: '90px' }}>Cuartil</th>
                  <th style={{ padding: '14px 16px', width: '140px' }}>Editorial / Factura</th>
                  <th style={{ padding: '14px 16px', width: '130px', textAlign: 'right' }}>Valor COP</th>
                  <th style={{ padding: '14px 16px', width: '100px', textAlign: 'center' }}>Estado</th>
                  <th style={{ padding: '14px 16px', width: '80px', textAlign: 'center' }}>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {paginatedPayments.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ padding: '48px', textAlign: 'center', color: 'var(--gray-400)' }}>
                      No se encontraron artículos con los filtros seleccionados.
                    </td>
                  </tr>
                ) : (
                  paginatedPayments.map((p, idx) => {
                    const statusStyle = STATUS_COLORS[p.estado_final] || { bg: '#F1F5F9', text: '#475569', border: '#CBD5E1' };
                    const rowBg = p.es_proyectado ? '#FFFBEB' : isExcludedApcStatus(p.estado_final) ? '#FEF2F2' : 'white';
                    return (
                      <tr
                        key={p.id || idx}
                        style={{ borderBottom: '1px solid var(--gray-100)', background: rowBg, transition: 'background 0.15s' }}
                        onMouseEnter={e => (e.currentTarget.style.background = p.es_proyectado ? '#FEF3C7' : '#F8FAFC')}
                        onMouseLeave={e => (e.currentTarget.style.background = rowBg)}
                      >
                        <td style={{ padding: '14px 16px', color: 'var(--gray-500)', fontWeight: 600 }}>
                          <span style={{ background: '#F1F5F9', padding: '2px 6px', borderRadius: '6px', fontSize: '11px' }}>
                            {p.year}
                          </span>
                          <div style={{ fontSize: '11px', color: 'var(--gray-400)', marginTop: '2px' }}>
                            #{p.consecutive || idx + 1}
                          </div>
                        </td>
                        <td style={{ padding: '14px 16px' }}>
                          <div style={{ fontWeight: 700, color: 'var(--gray-900)' }}>
                            {p.investigador}
                          </div>
                          <div style={{ fontSize: '11px', color: 'var(--gray-500)', marginTop: '2px' }}>
                            {normalizeFacultyName(p.facultad, p.programa_academico)}
                          </div>
                        </td>
                        <td style={{ padding: '14px 16px', maxWidth: '400px' }}>
                          <div style={{ fontWeight: 700, color: 'var(--gray-900)', lineHeight: 1.35 }}>
                            {p.articulo}
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px', marginTop: '5px' }}>
                            <span style={{ fontSize: '11.5px', background: '#ECFEFF', color: '#0E7490', border: '1px solid #A5F3FC', padding: '1px 7px', borderRadius: '6px', fontWeight: 700 }}>
                              📖 Revista: {p.revista}
                            </span>
                            {p.issn && (
                              <span style={{ fontSize: '11px', color: 'var(--gray-500)', fontWeight: 600 }}>
                                {/^e?-?issn/i.test(p.issn.trim()) ? p.issn.replace(/^issn:\s*issn:/i, 'ISSN:') : `ISSN: ${p.issn}`}
                              </span>
                            )}
                            {p.estado_publicacion === 'EN_SCOPUS_UNISIMON' && (
                              <span style={{ fontSize: '10.5px', background: '#DCFCE7', color: '#166534', border: '1px solid #86EFAC', padding: '1px 7px', borderRadius: '6px', fontWeight: 800 }}>
                                🟢 En Scopus{p.scopus_cited_by ? ` • ${p.scopus_cited_by} citas` : ''}
                              </span>
                            )}
                            {p.estado_publicacion === 'EN_SCOPUS_OTRO_AFID' && (
                              <span title="Publicado en Scopus pero falta vincular AF-ID Unisimón en Affiliation Wizard" style={{ fontSize: '10.5px', background: '#FFEDD5', color: '#C2410C', border: '1px solid #FDBA74', padding: '1px 7px', borderRadius: '6px', fontWeight: 800 }}>
                                🟠 En Scopus (Vincular AF-ID)
                              </span>
                            )}
                            {p.estado_publicacion === 'PUBLICADO_AUN_NO_SCOPUS' && (
                              <span style={{ fontSize: '10.5px', background: '#E0F2FE', color: '#0369A1', border: '1px solid #7DD3FC', padding: '1px 7px', borderRadius: '6px', fontWeight: 700 }}>
                                🔵 Publicado (En tránsito Scopus)
                              </span>
                            )}
                            {p.estado_publicacion === 'EN_PRENSA_O_PROCESO' && (
                              <span style={{ fontSize: '10.5px', background: '#F1F5F9', color: '#64748B', border: '1px solid #CBD5E1', padding: '1px 7px', borderRadius: '6px', fontWeight: 600 }}>
                                ⏳ En prensa
                              </span>
                            )}
                            {Array.isArray(p.sdg_goals) && p.sdg_goals.length > 0 && (
                              <span
                                title={
                                  p.sdg_source === 'SCOPUS_AURORA_DOI'
                                    ? 'ODS asignados por clasificador oficial Scopus/Aurora vía DOI'
                                    : p.sdg_source === 'SCOPUS_ABSTRACT_ELS'
                                      ? 'ODS detectados desde Abstract/Keywords de Elsevier Scopus'
                                      : 'ODS clasificados por metadatos editoriales'
                                }
                                style={{
                                  fontSize: '10.5px',
                                  background: p.sdg_source === 'SCOPUS_AURORA_DOI' ? '#EEF2FF' : '#F8FAFC',
                                  color: p.sdg_source === 'SCOPUS_AURORA_DOI' ? '#3730A3' : '#475569',
                                  border: `1px solid ${p.sdg_source === 'SCOPUS_AURORA_DOI' ? '#C7D2FE' : '#CBD5E1'}`,
                                  padding: '1px 7px',
                                  borderRadius: '6px',
                                  fontWeight: 800,
                                }}
                              >
                                🌍 {p.sdg_goals.map((g) => `ODS ${g}`).join(' · ')}
                              </span>
                            )}
                          </div>
                        </td>
                        <td style={{ padding: '14px 16px' }}>
                          <span style={{
                            display: 'inline-block',
                            padding: '3px 8px',
                            borderRadius: '6px',
                            fontSize: '11px',
                            fontWeight: 800,
                            color: 'white',
                            background: QUARTILE_COLORS[p.cuartil] || '#94A3B8'
                          }}>
                            {p.cuartil || 'S/C'}
                          </span>
                        </td>
                        <td style={{ padding: '14px 16px' }}>
                          <div style={{ fontWeight: 600, color: 'var(--gray-700)' }}>{p.beneficiario}</div>
                          {p.valor_factura_divisa && (
                            <div style={{ fontSize: '11px', color: '#B45309', fontWeight: 600 }}>
                              {p.valor_factura_divisa}
                            </div>
                          )}
                        </td>
                        <td style={{ padding: '14px 16px', textAlign: 'right' }}>
                          <div style={{ fontWeight: 700, color: p.es_proyectado ? '#EA580C' : p.valor_pagado_pesos > 0 ? '#09843B' : 'var(--gray-400)' }}>
                            {p.valor_pagado_pesos > 0 ? `$${p.valor_pagado_pesos.toLocaleString('es-CO')}` : isExcludedApcStatus(p.estado_final) ? '$0 (No avalada)' : 'En trámite'}
                          </div>
                          {p.valor_pagado_pesos > 0 && (
                            <div style={{ fontSize: '10px', color: p.es_proyectado ? '#B45309' : 'var(--gray-500)', marginTop: '2px', fontWeight: 600 }}>
                              {p.es_proyectado
                                ? `⏳ Proy. $${(p.tasa_divisa_cop || p.trm_aplicada || 0).toLocaleString('es-CO', { maximumFractionDigits: 0 })}/${p.moneda || 'USD'}`
                                : p.fuente_cop === 'TRM_FECHA_PAGO'
                                  ? `💱 $${(p.tasa_divisa_cop || p.trm_aplicada || 0).toLocaleString('es-CO', { maximumFractionDigits: 0 })}/${p.moneda || 'USD'} (${p.fecha_pago || ''})`
                                  : '🏦 Tesorería real'}
                            </div>
                          )}
                        </td>
                        <td style={{ padding: '14px 16px', textAlign: 'center' }}>
                          <span style={{
                            fontSize: '11px',
                            fontWeight: 700,
                            padding: '3px 8px',
                            borderRadius: '12px',
                            background: statusStyle.bg,
                            color: statusStyle.text,
                            border: `1px solid ${statusStyle.border}`
                          }}>
                            {p.estado_final || 'PAGADA'}
                          </span>
                        </td>
                        <td style={{ padding: '14px 16px', textAlign: 'center' }}>
                          <button
                            onClick={() => setSelectedPayment(p)}
                            title="Ver detalles completos"
                            style={{
                              background: '#F1F8F5',
                              color: '#09843B',
                              border: 'none',
                              padding: '6px 10px',
                              borderRadius: '8px',
                              cursor: 'pointer',
                              fontWeight: 600,
                              fontSize: '12px'
                            }}
                          >
                            Detalle
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div style={{ padding: '16px 24px', borderTop: '1px solid var(--gray-100)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '13px', color: 'var(--gray-600)' }}>
            <div>
              Mostrando {Math.min(paginatedPayments.length, 1 + (currentPage - 1) * PAGE_SIZE)} - {Math.min(currentPage * PAGE_SIZE, fullyFilteredPayments.length)} de {fullyFilteredPayments.length} registros
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <button
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage(p => p - 1)}
                style={{ padding: '6px 12px', borderRadius: '8px', border: '1px solid var(--gray-300)', background: 'white', cursor: currentPage <= 1 ? 'not-allowed' : 'pointer', opacity: currentPage <= 1 ? 0.4 : 1 }}
              >
                <ChevronLeft size={16} />
              </button>
              <span style={{ fontWeight: 700 }}>
                {currentPage} / {totalPages}
              </span>
              <button
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage(p => p + 1)}
                style={{ padding: '6px 12px', borderRadius: '8px', border: '1px solid var(--gray-300)', background: 'white', cursor: currentPage >= totalPages ? 'not-allowed' : 'pointer', opacity: currentPage >= totalPages ? 0.4 : 1 }}
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── TAB 3: ANNUAL BUDGETS POOL MANAGEMENT ─── */}
      {activeTab === 'rnp' && (
        <ReadAndPublishAdvisor mode="manager" canEdit={canEdit} />
      )}

      {activeTab === 'bolsa' && (
        <>
        <ReadAndPublishAdvisor mode="manager" canEdit={canEdit} />
        <div style={{ background: 'white', padding: '28px', borderRadius: '18px', border: '1px solid var(--gray-200)', boxShadow: '0 4px 16px rgba(0,0,0,0.03)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
            <div>
              <h3 style={{ fontSize: '18px', fontWeight: 800, margin: 0 }}>Histórico y Configuración de Bolsas Presupuestales Anuales</h3>
              <p style={{ fontSize: '13px', color: 'var(--gray-500)', margin: '4px 0 0 0' }}>
                Relación de bolsas anuales asignadas por la Vicerrectoría / Dto. de Publicaciones vs. Total efectivamente liquidado.
              </p>
            </div>
          </div>

          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px' }}>
            <thead>
              <tr style={{ background: '#F8FAFC', borderBottom: '2px solid var(--gray-200)', color: 'var(--gray-600)', fontSize: '11px', textTransform: 'uppercase' }}>
                <th style={{ padding: '12px 16px' }}>Vigencia Fiscal (Año)</th>
                <th style={{ padding: '12px 16px' }}>Bolsa Presupuestal Asignada</th>
                <th style={{ padding: '12px 16px' }}>Total Invertido / Liquidado</th>
                <th style={{ padding: '12px 16px' }}>Saldo Disponible</th>
                <th style={{ padding: '12px 16px' }}>% Consumo</th>
                <th style={{ padding: '12px 16px', textAlign: 'center' }}>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {availableYears.map(yr => {
                const b = budgets.find(item => item.year === yr);
                const allocated = b ? b.allocated_budget : 350000000;
                const yrRows = approvedPayments.filter(p => p.year === yr);
                const paidFirm = yrRows.filter(p => !p.es_proyectado).reduce((acc, p) => acc + (p.valor_pagado_pesos || 0), 0);
                const projPending = yrRows.filter(p => p.es_proyectado).reduce((acc, p) => acc + (p.valor_pagado_pesos || 0), 0);
                const executed = paidFirm + projPending;
                const remaining = allocated - executed;
                const pct = allocated > 0 ? Math.round((executed / allocated) * 100) : 0;
                return (
                  <tr key={yr} style={{ borderBottom: '1px solid var(--gray-100)' }}>
                    <td style={{ padding: '14px 16px', fontWeight: 700, fontSize: '14px' }}>
                      {yr} {yr === 2026 ? <span style={{ color: '#09843B', fontSize: '11px', background: '#ECFDF5', padding: '2px 8px', borderRadius: '10px' }}>Vigente</span> : ''}
                    </td>
                    <td style={{ padding: '14px 16px', fontWeight: 700, color: 'var(--gray-800)' }}>
                      ${allocated.toLocaleString('es-CO')} COP
                    </td>
                    <td style={{ padding: '14px 16px', fontWeight: 700, color: '#09843B' }}>
                      <div>${executed.toLocaleString('es-CO')} COP</div>
                      {projPending > 0 && (
                        <div style={{ fontSize: '11px', color: '#B45309', fontWeight: 600, marginTop: '2px' }}>
                          Pagado: ${(paidFirm / 1000000).toFixed(1)}M + Proy. (15): ${(projPending / 1000000).toFixed(1)}M
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '14px 16px', fontWeight: 700, color: remaining >= 0 ? '#1D4ED8' : '#B91C1C' }}>
                      ${remaining.toLocaleString('es-CO')} COP
                    </td>
                    <td style={{ padding: '14px 16px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <div style={{ flex: 1, height: '8px', background: '#F1F5F9', borderRadius: '4px', overflow: 'hidden' }}>
                          <div style={{ height: '100%', width: `${Math.min(pct, 100)}%`, background: pct >= 95 ? '#EF4444' : pct >= 80 ? '#F59E0B' : '#09843B' }} />
                        </div>
                        <span style={{ fontSize: '12px', fontWeight: 700 }}>{pct}%</span>
                      </div>
                    </td>
                    <td style={{ padding: '14px 16px', textAlign: 'center' }}>
                      {canEdit ? (
                        <button
                          onClick={() => {
                            setBudgetEditYear(yr);
                            setBudgetEditAmount(allocated);
                            setShowBudgetModal(true);
                          }}
                          style={{
                            background: '#F1F8F5',
                            border: 'none',
                            color: '#09843B',
                            padding: '6px 12px',
                            borderRadius: '8px',
                            cursor: 'pointer',
                            fontWeight: 600,
                            fontSize: '12px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px'
                          }}
                        >
                          <Edit size={13} /> Modificar
                        </button>
                      ) : (
                        <span style={{ fontSize: '12px', color: 'var(--gray-400)' }}>Solo consulta</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        </>
      )}

      {/* ─── PESTAÑA: RECUPERACIÓN AF-ID SCOPUS & EMBUDO ─── */}
      {activeTab === 'afid' && (
        <PipelineAfidWorkspace initialSubTab="afid" onDataMutated={loadSupabaseData} />
      )}

      {/* ─── MODAL: DETALLE DE ARTÍCULO ─── */}
      {selectedPayment && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <div style={{ background: 'white', borderRadius: '20px', maxWidth: '780px', width: '100%', maxHeight: '90vh', overflowY: 'auto', padding: '28px', position: 'relative', boxShadow: '0 20px 50px rgba(0,0,0,0.2)' }}>
            <button
              onClick={() => setSelectedPayment(null)}
              style={{ position: 'absolute', right: '20px', top: '20px', background: '#F1F5F9', border: 'none', borderRadius: '50%', width: '32px', height: '32px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
            >
              <X size={16} />
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
              <span style={{ background: '#E8F5E9', color: '#1B5E20', fontSize: '11px', fontWeight: 800, padding: '3px 8px', borderRadius: '6px' }}>
                VIGENCIA {selectedPayment.year}
              </span>
              <span style={{ background: QUARTILE_COLORS[selectedPayment.cuartil] || '#94A3B8', color: 'white', fontSize: '11px', fontWeight: 800, padding: '3px 8px', borderRadius: '6px' }}>
                CUARTIL {selectedPayment.cuartil || 'S/C'}
              </span>
              <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: '6px', background: '#F1F5F9', color: 'var(--gray-600)' }}>
                {selectedPayment.estado_final}
              </span>
            </div>

            <h2 style={{ fontSize: '20px', fontWeight: 800, color: 'var(--gray-900)', margin: '0 0 16px 0', lineHeight: 1.3 }}>
              {selectedPayment.articulo}
            </h2>

            {/* Grid of info */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px', marginBottom: '20px' }}>
              <div style={{ background: '#F8FAFC', padding: '12px', borderRadius: '10px' }}>
                <div style={{ fontSize: '11px', color: 'var(--gray-500)', fontWeight: 600 }}>INVESTIGADOR / EQUIPO</div>
                <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--gray-900)', marginTop: '2px' }}>{selectedPayment.investigador}</div>
                {selectedPayment.cedula && <div style={{ fontSize: '11px', color: 'var(--gray-500)' }}>ID / Cédula: {selectedPayment.cedula}</div>}
                {(selectedPayment.scopus_author_id || selectedPayment.orcid) && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '6px' }}>
                    {selectedPayment.scopus_author_id && (
                      <a
                        href={`https://www.scopus.com/authid/detail.uri?authorId=${selectedPayment.scopus_author_id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ fontSize: '10.5px', fontWeight: 700, background: '#FFF7ED', color: '#C2410C', border: '1px solid #FED7AA', padding: '2px 7px', borderRadius: '6px', textDecoration: 'none' }}
                      >
                        Perfil Scopus: {selectedPayment.scopus_author_id} ↗
                      </a>
                    )}
                    {selectedPayment.orcid && (
                      <a
                        href={selectedPayment.orcid}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ fontSize: '10.5px', fontWeight: 700, background: '#ECFDF5', color: '#065F46', border: '1px solid #A7F3D0', padding: '2px 7px', borderRadius: '6px', textDecoration: 'none' }}
                      >
                        ORCID ↗
                      </a>
                    )}
                  </div>
                )}
              </div>

              <div style={{ background: '#F8FAFC', padding: '12px', borderRadius: '10px' }}>
                <div style={{ fontSize: '11px', color: 'var(--gray-500)', fontWeight: 600 }}>REVISTA & ISSN</div>
                <div style={{ fontSize: '13px', fontWeight: 700, color: '#00838F', marginTop: '2px' }}>{selectedPayment.revista}</div>
                <div style={{ fontSize: '11px', color: 'var(--gray-500)' }}>ISSN: {selectedPayment.issn || 'N/D'}</div>
              </div>

              <div style={{ background: '#F8FAFC', padding: '12px', borderRadius: '10px' }}>
                <div style={{ fontSize: '11px', color: 'var(--gray-500)', fontWeight: 600 }}>EDITORIAL / BENEFICIARIO</div>
                <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--gray-900)', marginTop: '2px' }}>{selectedPayment.beneficiario}</div>
                {selectedPayment.pais_origen && <div style={{ fontSize: '11px', color: 'var(--gray-500)' }}>País: {selectedPayment.pais_origen}</div>}
              </div>

              <div style={{ background: selectedPayment.es_proyectado ? '#FFFBEB' : '#F0FDF4', padding: '12px', borderRadius: '10px', border: `1px solid ${selectedPayment.es_proyectado ? '#FCD34D' : '#BBF7D0'}` }}>
                <div style={{ fontSize: '11px', color: selectedPayment.es_proyectado ? '#92400E' : '#166534', fontWeight: 700 }}>
                  {selectedPayment.es_proyectado ? '⏳ VALOR PROYECTADO PRÓXIMA SEMANA' : 'VALOR LIQUIDADO EN PESOS (COP)'}
                </div>
                <div style={{ fontSize: '16px', fontWeight: 800, color: selectedPayment.es_proyectado ? '#EA580C' : '#09843B', marginTop: '2px' }}>
                  {selectedPayment.valor_pagado_pesos > 0 ? `$${selectedPayment.valor_pagado_pesos.toLocaleString('es-CO')} COP` : 'Sin desembolso ($0 COP)'}
                </div>
                {selectedPayment.valor_factura_divisa && (
                  <div style={{ fontSize: '11px', color: '#B45309', fontWeight: 600 }}>
                    Factura divisa: {selectedPayment.valor_factura_divisa}
                    {selectedPayment.monto_usd_equivalente ? ` (≈ $${selectedPayment.monto_usd_equivalente.toLocaleString('es-CO')} USD)` : ''}
                  </div>
                )}
                {selectedPayment.trm_aplicada && (
                  <div style={{ fontSize: '11px', color: 'var(--gray-600)', marginTop: '3px' }}>
                    TRM USD/COP: <strong>${selectedPayment.trm_aplicada.toLocaleString('es-CO')}</strong>
                    {selectedPayment.moneda && selectedPayment.moneda !== 'USD' && selectedPayment.tasa_divisa_cop
                      ? ` • Tasa ${selectedPayment.moneda}/COP: $${selectedPayment.tasa_divisa_cop.toLocaleString('es-CO')}`
                      : ''}
                  </div>
                )}
              </div>
            </div>

            {/* Academic details */}
            <div style={{ borderTop: '1px solid var(--gray-100)', paddingTop: '16px', marginBottom: '16px' }}>
              <h4 style={{ fontSize: '13px', fontWeight: 700, color: 'var(--gray-700)', marginBottom: '10px' }}>Detalles Académicos e Institucionales</h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px', fontSize: '12px' }}>
                <div><span style={{ color: 'var(--gray-500)' }}>Facultad:</span> <strong>{selectedPayment.facultad ? normalizeFacultyName(selectedPayment.facultad, selectedPayment.programa_academico) : 'Sin asignar'}</strong></div>
                <div><span style={{ color: 'var(--gray-500)' }}>Programa Académico:</span> <strong>{selectedPayment.programa_academico || 'N/D'}</strong></div>
                <div><span style={{ color: 'var(--gray-500)' }}>Centro de Investigación:</span> <strong>{selectedPayment.centro_investigacion || 'N/D'}</strong></div>
                <div><span style={{ color: 'var(--gray-500)' }}>Grupo de Investigación:</span> <strong>{selectedPayment.grupo_investigacion || 'N/D'}</strong></div>
                <div><span style={{ color: 'var(--gray-500)' }}>Autor Correspondencia UNISIMON:</span> <strong>{selectedPayment.autor_correspondencia || 'N/D'}</strong></div>
                <div><span style={{ color: 'var(--gray-500)' }}>Afiliación Institucional:</span> <strong>{selectedPayment.afiliacion_institucional || 'N/D'}</strong></div>
                <div><span style={{ color: 'var(--gray-500)' }}>Autorizado por:</span> <strong>{selectedPayment.autorizado_por || 'N/D'}</strong></div>
                <div><span style={{ color: 'var(--gray-500)' }}>Fecha Autorización:</span> <strong>{selectedPayment.fecha_autorizacion || 'N/D'}</strong></div>
                <div><span style={{ color: 'var(--gray-500)' }}>Fecha Pago:</span> <strong>{selectedPayment.fecha_pago || 'N/D'}</strong></div>
                <div><span style={{ color: 'var(--gray-500)' }}>Consecutivo Factura:</span> <strong>{selectedPayment.consecutivo_factura || 'N/D'}</strong></div>
                <div>
                  <span style={{ color: 'var(--gray-500)' }}>Estado en Scopus:</span>{' '}
                  <strong style={{ color: selectedPayment.en_scopus ? (selectedPayment.en_scopus_afid_unisimon ? '#09843B' : '#EA580C') : '#64748B' }}>
                    {selectedPayment.en_scopus
                      ? selectedPayment.en_scopus_afid_unisimon
                        ? `Indexado en Scopus Unisimón (${selectedPayment.scopus_eid})`
                        : `Indexado en Scopus sin AF-ID USB (${selectedPayment.scopus_eid})`
                      : selectedPayment.estado_publicacion === 'PUBLICADO_AUN_NO_SCOPUS'
                        ? 'Publicado con DOI (pendiente ingesta Scopus)'
                        : 'En prensa / proceso editorial'}
                  </strong>
                </div>
                {selectedPayment.en_scopus && (
                  <div>
                    <span style={{ color: 'var(--gray-500)' }}>Citas / Portada Scopus:</span>{' '}
                    <strong>{selectedPayment.scopus_cited_by || 0} citas • {selectedPayment.scopus_cover_date || 'N/D'}</strong>
                  </div>
                )}
              </div>
              {Array.isArray(selectedPayment.sdg_goals) && selectedPayment.sdg_goals.length > 0 && (
                <div style={{ marginTop: '12px', padding: '10px 12px', borderRadius: '10px', background: '#F5F3FF', border: '1px solid #DDD6FE' }}>
                  <div style={{ fontSize: '11px', fontWeight: 800, color: '#4C1D95', marginBottom: '6px', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px' }}>
                    <span>🌍 Objetivos de Desarrollo Sostenible (Agenda 2030 / THE Impact)</span>
                    <span style={{ fontSize: '10.5px', fontWeight: 700, color: '#6D28D9' }}>
                      Fuente:{' '}
                      {selectedPayment.sdg_source === 'SCOPUS_AURORA_DOI'
                        ? 'Clasificador Oficial Scopus / Aurora vía DOI'
                        : selectedPayment.sdg_source === 'SCOPUS_ABSTRACT_ELS'
                          ? 'Abstract & Keywords Elsevier Scopus'
                          : 'Clasificación Editorial'}
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {(selectedPayment.sdg_details && selectedPayment.sdg_details.length > 0
                      ? selectedPayment.sdg_details
                      : selectedPayment.sdg_goals.map((g) => ({ sdg: g }))
                    ).map((d: any) => (
                      <span
                        key={d.sdg}
                        style={{
                          fontSize: '11.5px',
                          fontWeight: 800,
                          padding: '3px 9px',
                          borderRadius: '999px',
                          background: 'white',
                          color: '#5B21B6',
                          border: '1px solid #C4B5FD',
                        }}
                      >
                        ODS {d.sdg}
                        {d.label ? ` · ${d.label}` : ''}
                        {d.score ? ` (${Math.round(d.score * 100)}%)` : ''}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Link to article */}
            {selectedPayment.link_publicacion && (
              <div style={{ background: '#EFF6FF', padding: '12px 16px', borderRadius: '10px', border: '1px solid #BFDBFE', display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: '#1E40AF', fontWeight: 600 }}>
                  <ExternalLink size={16} /> Enlace de Publicación / DOI:
                </div>
                <a
                  href={selectedPayment.link_publicacion.startsWith('http') ? selectedPayment.link_publicacion : `https://doi.org/${selectedPayment.link_publicacion}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: '#2563EB', fontWeight: 700, fontSize: '12px', textDecoration: 'underline' }}
                >
                  Abrir Artículo ↗
                </a>
              </div>
            )}

            {/* Observaciones */}
            {selectedPayment.observaciones && (
              <div style={{ background: '#FFFBEB', padding: '12px 16px', borderRadius: '10px', border: '1px solid #FDE68A', fontSize: '12px', color: '#92400E', marginBottom: '14px' }}>
                <strong>Observaciones:</strong> {selectedPayment.observaciones}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <a
                href={`/articulos?q=${encodeURIComponent(selectedPayment.scopus_doi || selectedPayment.articulo || '')}`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '9px 15px',
                  borderRadius: '10px',
                  background: '#09843B',
                  color: 'white',
                  fontSize: '12.5px',
                  fontWeight: 800,
                  textDecoration: 'none',
                }}
              >
                Ver Historia 360° del Artículo (Similitud · ENAGO · APC · Scopus) →
              </a>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL: AJUSTAR BOLSA PRESUPUESTAL ─── */}
      {showBudgetModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <div style={{ background: 'white', borderRadius: '18px', maxWidth: '440px', width: '100%', padding: '24px', boxShadow: '0 20px 40px rgba(0,0,0,0.2)' }}>
            <h3 style={{ fontSize: '17px', fontWeight: 800, margin: '0 0 14px 0', color: 'var(--gray-900)' }}>
              Ajustar Bolsa de Presupuesto Anual
            </h3>
            <p style={{ fontSize: '13px', color: 'var(--gray-600)', marginBottom: '18px' }}>
              Modifica la asignación presupuestal del fondo de apoyos APC para el año seleccionado.
            </p>

            <div style={{ marginBottom: '14px' }}>
              <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--gray-700)', display: 'block', marginBottom: '6px' }}>
                Vigencia Fiscal (Año)
              </label>
              <select
                value={budgetEditYear}
                onChange={e => setBudgetEditYear(parseInt(e.target.value))}
                style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', border: '1px solid var(--gray-300)', fontSize: '13px' }}
              >
                {availableYears.map(yr => (
                  <option key={yr} value={yr}>{yr}</option>
                ))}
              </select>
            </div>

            <div style={{ marginBottom: '20px' }}>
              <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--gray-700)', display: 'block', marginBottom: '6px' }}>
                Monto de la Bolsa Asignada (COP)
              </label>
              <input
                type="number"
                value={budgetEditAmount}
                onChange={e => setBudgetEditAmount(Number(e.target.value))}
                style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', border: '1px solid var(--gray-300)', fontSize: '15px', fontWeight: 700 }}
              />
              <span style={{ fontSize: '12px', color: 'var(--primary)', fontWeight: 600, display: 'block', marginTop: '4px' }}>
                ${budgetEditAmount.toLocaleString('es-CO')} COP
              </span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                onClick={() => setShowBudgetModal(false)}
                style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid var(--gray-300)', background: 'white', cursor: 'pointer', fontSize: '13px', fontWeight: 600 }}
              >
                Cancelar
              </button>
              <button
                onClick={handleSaveBudget}
                style={{ padding: '8px 18px', borderRadius: '8px', border: 'none', background: '#09843B', color: 'white', cursor: 'pointer', fontSize: '13px', fontWeight: 700 }}
              >
                Guardar Ajuste
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL: PRODUCCIÓN SCOPUS EN VIVO (API ELSEVIER) ─── */}
      {showLiveScopusModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <div style={{ background: 'white', borderRadius: '20px', maxWidth: '860px', width: '100%', maxHeight: '88vh', overflowY: 'auto', padding: '28px', position: 'relative', boxShadow: '0 20px 50px rgba(0,0,0,0.2)' }}>
            <button
              onClick={() => setShowLiveScopusModal(false)}
              style={{ position: 'absolute', right: '20px', top: '20px', background: '#F1F5F9', border: 'none', borderRadius: '50%', width: '32px', height: '32px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
            >
              <X size={16} />
            </button>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', marginBottom: '16px', paddingRight: '36px' }}>
              <div>
                <span style={{ fontSize: '11px', fontWeight: 800, background: '#FFF7ED', color: '#C2410C', padding: '4px 10px', borderRadius: '20px', border: '1px solid #FED7AA' }}>
                  {liveScopus?.isLive ? '🟢 CONECTADO A ELSEVIER SCOPUS API' : '🟡 CACHÉ SCOPUS'}
                </span>
                <h3 style={{ fontSize: '20px', fontWeight: 800, margin: '8px 0 4px 0' }}>
                  Producción Científica Unisimón en Vivo (Scopus)
                </h3>
                <p style={{ fontSize: '12px', color: 'var(--gray-500)', margin: 0 }}>
                  AF-ID 60106970 (Barranquilla) + AF-ID 60112687 (Cúcuta) · Tipos: Articles & Reviews · Última sincronización:{' '}
                  {liveScopus?.syncedAt ? new Date(liveScopus.syncedAt).toLocaleString('es-CO') : 'Hoy'}
                </p>
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <a
                  href="/scopus"
                  style={{ padding: '9px 16px', borderRadius: '10px', border: '1.5px solid #0284C7', background: '#F0F9FF', color: '#0369A1', fontWeight: 800, fontSize: '13px', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  Abrir Explorador Completo Scopus (2.412) →
                </a>
                <button
                  onClick={handleForceRefreshScopus}
                  disabled={syncingScopus}
                  style={{ padding: '9px 16px', borderRadius: '10px', border: 'none', background: '#EA580C', color: 'white', fontWeight: 700, fontSize: '13px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <RefreshCw size={14} /> {syncingScopus ? 'Consultando Scopus...' : 'Sincronizar Ahora'}
                </button>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(95px, 1fr))', gap: '10px', marginBottom: '20px' }}>
              {[2020, 2021, 2022, 2023, 2024, 2025, 2026].map((yr) => (
                <div key={yr} style={{ background: yr === 2026 ? '#FFF7ED' : '#F8FAFC', border: `1px solid ${yr === 2026 ? '#FDBA74' : '#E2E8F0'}`, borderRadius: '12px', padding: '10px', textAlign: 'center' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--gray-500)' }}>{yr}</div>
                  <div style={{ fontSize: '20px', fontWeight: 800, color: yr === 2026 ? '#C2410C' : 'var(--gray-900)' }}>
                    {liveScopus?.yearlyScopusTotals?.[String(yr)] || 0}
                  </div>
                  <div style={{ fontSize: '10px', color: 'var(--gray-400)' }}>papers</div>
                </div>
              ))}
            </div>

            {Array.isArray(liveScopus?.latestArticles) && liveScopus.latestArticles.length > 0 && (
              <div>
                <h4 style={{ fontSize: '14px', fontWeight: 800, marginBottom: '10px' }}>
                  Últimos {liveScopus.latestArticles.length} Artículos Indexados en Scopus (Universidad Simón Bolívar)
                </h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '340px', overflowY: 'auto' }}>
                  {liveScopus.latestArticles.map((art: any) => (
                    <div key={art.eid || art.title} style={{ padding: '12px 14px', borderRadius: '10px', border: '1px solid var(--gray-200)', background: '#FAFAFA' }}>
                      <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--gray-900)', marginBottom: '4px' }}>{art.title}</div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', fontSize: '11px', color: 'var(--gray-600)' }}>
                        <span style={{ fontWeight: 700, color: '#00838F' }}>📖 {art.journal}</span>
                        {art.coverDate && <span>📅 {art.coverDate}</span>}
                        {art.creator && <span>👤 {art.creator}</span>}
                        <span>📈 Citas: <strong>{art.citedByCount}</strong></span>
                        {art.eid && <span>EID: {art.eid}</span>}
                        {art.doi && (
                          <a href={`https://doi.org/${art.doi}`} target="_blank" rel="noopener noreferrer" style={{ color: '#2563EB', fontWeight: 700 }}>
                            DOI: {art.doi} ↗
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─── MODAL: NUEVO PAGO APC ─── */}
      {showNewModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <div style={{ background: 'white', borderRadius: '20px', maxWidth: '640px', width: '100%', maxHeight: '90vh', overflowY: 'auto', padding: '28px', boxShadow: '0 20px 50px rgba(0,0,0,0.2)' }}>
            <h3 style={{ fontSize: '18px', fontWeight: 800, margin: '0 0 12px 0', color: 'var(--gray-900)' }}>
              Registrar Nuevo Apoyo APC
            </h3>

            {/* Live Scopus DOI / EID Auto-fill */}
            <div style={{ background: '#FFF7ED', border: '1px solid #FED7AA', borderRadius: '12px', padding: '12px', marginBottom: '14px' }}>
              <div style={{ fontSize: '12px', fontWeight: 700, color: '#9A3412', marginBottom: '6px' }}>
                🔬 Autocompletar con API Oficial de Scopus / Crossref (Ingresa DOI o EID)
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <input
                  value={doiLookupQuery}
                  onChange={(e) => setDoiLookupQuery(e.target.value)}
                  placeholder="Ej: 10.1038/s41598-026-43638-x o 2-s2.0-85185721685"
                  style={{ flex: 1, padding: '8px 10px', borderRadius: '8px', border: '1px solid #FDBA74', fontSize: '12px' }}
                />
                <button
                  type="button"
                  disabled={doiLookupLoading || !doiLookupQuery.trim()}
                  onClick={async () => {
                    setDoiLookupLoading(true);
                    setDoiLookupMsg(null);
                    try {
                      const res = await fetch(`/api/live-sync?action=lookup-article&query=${encodeURIComponent(doiLookupQuery.trim())}`);
                      const meta = await res.json();
                      if (!res.ok || !meta.found) {
                        setDoiLookupMsg('No se encontró ese DOI/EID en Scopus ni Crossref.');
                      } else {
                        const formEl = document.getElementById('apc-new-payment-form') as HTMLFormElement | null;
                        if (formEl) {
                          const setField = (name: string, val: string) => {
                            const el = formEl.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null;
                            if (el && val) el.value = val;
                          };
                          setField('articulo', meta.title || '');
                          setField('revista', meta.journalName || '');
                          setField('beneficiario', meta.publisher || '');
                          if (meta.quartile && meta.quartile !== 'S/C') setField('cuartil', meta.quartile);
                          if (meta.year) setField('year', String(meta.year));
                          if (meta.doi) setField('link_publicacion', `https://doi.org/${meta.doi}`);
                          const unisimonLead = meta.unisimonAuthors?.[0]?.fullName || meta.authors?.[0]?.fullName || '';
                          if (unisimonLead) {
                            setField('investigador', meta.authors?.length > 1 ? `${unisimonLead} y equipo` : unisimonLead);
                          }
                        }
                        setDoiLookupMsg(
                          `✅ Cargado desde ${meta.source}: Cuartil ${meta.quartile} · ${meta.authors?.length || 0} autores (${meta.unisimonAuthors?.length || 0} Unisimón)`
                        );
                      }
                    } catch {
                      setDoiLookupMsg('Error de red consultando metadatos.');
                    } finally {
                      setDoiLookupLoading(false);
                    }
                  }}
                  style={{ padding: '8px 14px', borderRadius: '8px', border: 'none', background: '#EA580C', color: 'white', fontWeight: 700, fontSize: '12px', cursor: 'pointer' }}
                >
                  {doiLookupLoading ? 'Consultando...' : 'Autocompletar'}
                </button>
              </div>
              {doiLookupMsg && (
                <div style={{ fontSize: '11px', marginTop: '6px', color: '#7C2D12', fontWeight: 600 }}>{doiLookupMsg}</div>
              )}
            </div>

            <form
              id="apc-new-payment-form"
              onSubmit={async e => {
                e.preventDefault();
                const form = e.currentTarget;
                const fd = new FormData(form);

                const rawInvInput = (fd.get('investigador') as string) || 'Sin Investigador';
                const catalogHit = docentesOptions.find((a: any) =>
                  normalizeSearchText(rawInvInput).includes(normalizeSearchText(a.name)) ||
                  (a.docId && rawInvInput.includes(a.docId))
                );

                const newRecord: APCPayment = {
                  id: `apc-${Date.now()}`,
                  year: parseInt(fd.get('year') as string) || 2026,
                  investigador: rawInvInput,
                  investigador_principal: catalogHit?.name || normalizeResearcherName(rawInvInput),
                  cedula: (fd.get('cedula') as string) || catalogHit?.docId || null,
                  orcid: catalogHit?.orcid || null,
                  scopus_author_id: catalogHit?.scopusAuthorId || null,
                  scopus_author_ids: catalogHit?.scopusAuthorIds || [],
                  articulo: (fd.get('articulo') as string) || 'Sin Título',
                  revista: (fd.get('revista') as string) || 'Sin Revista',
                  cuartil: (fd.get('cuartil') as string) || 'Q1',
                  beneficiario: (fd.get('beneficiario') as string) || 'Editorial',
                  valor_factura_divisa: (fd.get('valor_factura_divisa') as string) || null,
                  valor_pagado_pesos: Number(fd.get('valor_pagado_pesos')) || 0,
                  estado_final: (fd.get('estado_final') as string) || 'PAGADA',
                  facultad: (fd.get('facultad') as string) || 'Ciencias de la Salud',
                  link_publicacion: (fd.get('link_publicacion') as string) || null,
                  autor_correspondencia: (fd.get('autor_correspondencia') as string) || 'SI',
                  afiliacion_institucional: (fd.get('afiliacion_institucional') as string) || 'SI',
                };

                setPayments([newRecord, ...payments]);

                // Persist permanently in Supabase Cloud Store
                try {
                  await fetch('/api/cloud-store', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ module: 'apc', newPayment: newRecord }),
                  });
                } catch (err) {
                  console.log('Saved payment locally:', err);
                }

                setShowNewModal(false);
              }}
              style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
            >
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Año / Vigencia</label>
                  <select name="year" defaultValue={2026} style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--gray-300)', fontSize: '13px' }}>
                    <option value={2026}>2026</option>
                    <option value={2025}>2025</option>
                    <option value={2024}>2024</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Cuartil de la Revista</label>
                  <select name="cuartil" defaultValue="Q1" style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--gray-300)', fontSize: '13px' }}>
                    <option value="Q1">Q1 (Primer Cuartil)</option>
                    <option value="Q2">Q2 (Segundo Cuartil)</option>
                    <option value="Q3">Q3 (Tercer Cuartil)</option>
                    <option value="Q4">Q4 (Cuarto Cuartil)</option>
                    <option value="S/C">Sin Clasificar</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 0.6fr', gap: '12px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, display: 'block', marginBottom: '4px' }}>
                    Investigador y Equipo * <span style={{ fontWeight: 500, color: 'var(--gray-500)' }}>(Directorio PostgreSQL: {docentesOptions.length || 763})</span>
                  </label>
                  <input
                    required
                    name="investigador"
                    list="unisimon-authors-datalist"
                    placeholder="Escribe nombre o cédula para autocompletar..."
                    onChange={(e) => {
                      const val = e.target.value;
                      const match = docentesOptions.find(
                        (a: any) => `${a.name} y equipo` === val || a.name === val || a.legalName === val
                      );
                      if (match) {
                        const formEl = document.getElementById('apc-new-payment-form') as HTMLFormElement | null;
                        if (formEl) {
                          const cedEl = formEl.elements.namedItem('cedula') as HTMLInputElement | null;
                          if (cedEl && match.docId) cedEl.value = match.docId;
                          const facEl = formEl.elements.namedItem('facultad') as HTMLSelectElement | null;
                          if (facEl && match.faculty) facEl.value = match.faculty;
                        }
                      }
                    }}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--gray-300)', fontSize: '13px' }}
                  />
                  <datalist id="unisimon-authors-datalist">
                    {docentesOptions.map((a: any) => (
                      <option
                        key={`${a.id}`}
                        value={`${a.name} y equipo`}
                        label={`CC ${a.docId || 'S/D'}${a.scopusAuthorId ? ` • AU-ID ${a.scopusAuthorId}` : ''} • ${a.faculty || ''}`}
                      />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Cédula / ID</label>
                  <input name="cedula" placeholder="Autocompletado..." style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--gray-300)', fontSize: '13px' }} />
                </div>
              </div>

              <div>
                <label style={{ fontSize: '12px', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Título del Artículo *</label>
                <textarea required name="articulo" rows={2} placeholder="Título completo del paper..." style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--gray-300)', fontSize: '13px' }} />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Revista *</label>
                  <input required name="revista" placeholder="Ej: Scientific Reports" style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--gray-300)', fontSize: '13px' }} />
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Editorial / Beneficiario *</label>
                  <input required name="beneficiario" placeholder="Ej: MDPI AG, Springer Nature" style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--gray-300)', fontSize: '13px' }} />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Valor Factura (Divisa)</label>
                  <input name="valor_factura_divisa" placeholder="Ej: 2400 CHF o 2500 USD" style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--gray-300)', fontSize: '13px' }} />
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Valor Pagado en Pesos (COP)</label>
                  <input type="number" name="valor_pagado_pesos" placeholder="Ej: 10500000" style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--gray-300)', fontSize: '13px' }} />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Facultad / Departamento</label>
                  <select name="facultad" style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--gray-300)', fontSize: '13px' }}>
                    {OFFICIAL_UNISIMON_FACULTIES.map(fac => (
                      <option key={fac} value={fac}>{fac}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Estado Final</label>
                  <select name="estado_final" defaultValue="PAGADA" style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--gray-300)', fontSize: '13px' }}>
                    <option value="PAGADA">PAGADA</option>
                    <option value="EN PROCESO">EN PROCESO</option>
                    <option value="ATENDIDA">ATENDIDA</option>
                    <option value="REEMBOLSO">REEMBOLSO</option>
                  </select>
                </div>
              </div>

              <div>
                <label style={{ fontSize: '12px', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Enlace / DOI de la Publicación</label>
                <input name="link_publicacion" placeholder="https://doi.org/10.xxxx/..." style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--gray-300)', fontSize: '13px' }} />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '10px' }}>
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid var(--gray-300)', background: 'white', cursor: 'pointer', fontSize: '13px', fontWeight: 600 }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  style={{ padding: '8px 18px', borderRadius: '8px', border: 'none', background: '#09843B', color: 'white', cursor: 'pointer', fontSize: '13px', fontWeight: 700 }}
                >
                  Guardar Pago
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
