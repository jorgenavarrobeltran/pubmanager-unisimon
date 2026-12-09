'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Globe2,
  GraduationCap,
  FileText,
  FileSpreadsheet,
  RefreshCw,
  ExternalLink,
  BookOpen,
  Users,
  Quote,
  CheckCircle2,
  ListChecks,
} from 'lucide-react';
import { readInstantClientCache, writeInstantClientCache } from '@/lib/clientFastCache';
import { downloadStyledInstitutionalWorkbook } from '@/lib/institutionalExcelStyler';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Label,
  MetrikActiveFilterBar,
  MetrikChipFilterBar,
  type MetrikChipFilterItem,
  MetrikErrorState,
  MetrikKpiStrip,
  type MetrikKpiItem,
  MetrikLoadingState,
  MetrikNativeShareButton,
  MetrikPageHeader,
  MetrikResponsiveSheet,
  MetrikScrollableTabsList,
  MetrikSectionCard,
  Progress,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tabs,
  TabsContent,
  TabsTrigger,
  cn,
  toast,
  type MetrikBadgeTone,
  type ProgressProps,
} from '@/components/ui/metrik-patterns';

type WindowYearsOption = '5' | '7';

interface SdgExampleItem {
  kind: 'ARTICULO' | 'LIBRO';
  year: number | null;
  title: string;
  author: string;
  program: string;
  source: string;
  doi?: string | null;
}

interface SdgSummaryItem {
  sdg: number;
  code: string;
  shortTitle: string;
  fullTitle: string;
  articlesCount: number;
  scopusVerifiedArticlesCount: number;
  booksCount: number;
  totalOutputs: number;
  q1q2Count: number;
  citations: number;
  topExamples: SdgExampleItem[];
}

interface ProgramTopSdg {
  sdg: number;
  code: string;
  title: string;
  count: number;
}

interface ProgramArticle {
  year: number;
  title: string;
  author: string;
  journal: string;
  quartile: string;
  inScopus?: boolean;
  eid?: string | null;
  doi?: string | null;
  citations: number;
  sdgs: number[];
  sdgSource: string;
}

interface ProgramBook {
  year?: number | null;
  code?: string;
  title: string;
  authors: string;
  isbn: string;
  doi?: string | null;
  minciencias4of4: boolean;
  sdgs: number[];
}

interface ProgramDossier {
  program: string;
  faculty: string;
  researchersCount: number;
  categorizedBreakdown: {
    senior: number;
    asociado: number;
    junior: number;
    totalCategorized?: number;
  };
  articlesCount: number;
  scopusIndexedCount: number;
  q1q2Count: number;
  q1q2Pct: number;
  totalCitations: number;
  booksCount: number;
  booksMinciencias4of4Count: number;
  totalOutputs: number;
  studentCoauthoredCount: number;
  topSdgs: ProgramTopSdg[];
  articles: ProgramArticle[];
  books: ProgramBook[];
}

interface CnaSdgPayload {
  error?: string;
  windowYears: number;
  periodLabel: string;
  faculties: string[];
  canSyncSdgs?: boolean;
  provenanceSummary: {
    totalArticlesEvaluated?: number;
    scopusAuroraDoiVerified?: number;
    scopusElsevierAbstractVerified?: number;
    editorialNlpFallback?: number;
    multiSdgArticlesCount?: number;
    totalBooksEvaluated?: number;
  };
  sdgSummary: SdgSummaryItem[];
  programs: ProgramDossier[];
}

interface SdgDrilldownRow {
  id: string;
  kind: 'ARTICULO' | 'LIBRO';
  year: number;
  title: string;
  author: string;
  program: string;
  source: string;
  doi: string | null;
}

function getSdgBadgeTone(sdg: number): MetrikBadgeTone {
  if (sdg === 3 || sdg === 13 || sdg === 15) return 'success';
  if (sdg === 6 || sdg === 14 || sdg === 16 || sdg === 17) return 'info';
  if (sdg === 2 || sdg === 7 || sdg === 8 || sdg === 9 || sdg === 11 || sdg === 12) return 'warning';
  if (sdg === 1 || sdg === 4 || sdg === 5 || sdg === 10) return 'accent';
  return 'primary';
}

function getSdgProgressTone(sdg: number): NonNullable<ProgressProps['tone']> {
  if (sdg === 3 || sdg === 13 || sdg === 15) return 'success';
  if (sdg === 2 || sdg === 7 || sdg === 8 || sdg === 9 || sdg === 11 || sdg === 12) return 'warning';
  if (sdg === 1 || sdg === 4 || sdg === 5 || sdg === 10) return 'danger';
  return 'primary';
}

function formatSdgSourceLabel(source?: string | null): string {
  if (source === 'SCOPUS_AURORA_DOI') return 'Scopus / Aurora DOI';
  if (source === 'SCOPUS_ABSTRACT_ELS') return 'Abstract Scopus';
  return 'Taxonomía Editorial';
}

function cleanDoiUrl(doi?: string | null): string | null {
  if (!doi) return null;
  const trimmed = String(doi).trim();
  if (!trimmed) return null;
  return `https://doi.org/${trimmed.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')}`;
}

export default function CnaAndSdgIntelligencePanel() {
  const [windowYears, setWindowYears] = useState<5 | 7>(7);
  const [selectedFaculty, setSelectedFaculty] = useState<string>('ALL');
  const cnaCacheKey = `cna-sdg:${windowYears}:${selectedFaculty}`;
  const [data, setData] = useState<CnaSdgPayload | null>(() =>
    readInstantClientCache<CnaSdgPayload>(cnaCacheKey),
  );
  const [loading, setLoading] = useState<boolean>(
    () => !readInstantClientCache<CnaSdgPayload>(cnaCacheKey),
  );
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [selectedProgramName, setSelectedProgramName] = useState<string>('');
  const [selectedSdg, setSelectedSdg] = useState<number | null>(3);
  const [exportingWord, setExportingWord] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [programSheetOpen, setProgramSheetOpen] = useState(false);

  const loadData = useCallback(
    async (forceRefresh = false) => {
      const key = `cna-sdg:${windowYears}:${selectedFaculty}`;
      const cached = !forceRefresh ? readInstantClientCache<CnaSdgPayload>(key) : null;
      if (cached) {
        setData(cached);
        setLoading(false);
      } else if (forceRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const res = await fetch(
          `/api/cna-sdg?window=${windowYears}&faculty=${encodeURIComponent(selectedFaculty)}${forceRefresh ? '&refresh=1' : ''}`,
          { cache: 'no-store' },
        );
        const json = (await res.json().catch(() => null)) as CnaSdgPayload | null;
        if (!res.ok || !json || json.error) {
          const msg = json?.error || 'No se pudo consultar la matriz de 17 ODS y programas CNA.';
          setError(msg);
          if (forceRefresh) toast.error(msg);
          return;
        }
        writeInstantClientCache(key, json);
        setData(json);
        if (Array.isArray(json.programs) && json.programs.length > 0) {
          setSelectedProgramName((prev) =>
            json.programs.some((p) => p.program === prev) ? prev : json.programs[0].program,
          );
        }
        if (forceRefresh) {
          toast.success('Indicadores CNA y huella 17 ODS actualizados.');
        }
      } catch {
        const msg = 'Error de red al cargar la inteligencia CNA y 17 ODS.';
        setError(msg);
        if (forceRefresh) toast.error(msg);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [windowYears, selectedFaculty],
  );

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadData(false);
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadData]);

  const handleSyncScopusSdgs = useCallback(async () => {
    setSyncing(true);
    try {
      const res = await fetch('/api/cna-sdg', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ onlyMissing: true }),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => null);
        toast.error(errJson?.error || 'No fue posible sincronizar etiquetas ODS en Scopus.');
        return;
      }
      toast.success('Sincronización de etiquetas ODS oficiales en Scopus completada.');
      await loadData(true);
    } catch {
      toast.error('Error de red durante la sincronización con Scopus.');
    } finally {
      setSyncing(false);
    }
  }, [loadData]);

  const sdgSummary = useMemo<SdgSummaryItem[]>(() => data?.sdgSummary ?? [], [data]);
  const programs = useMemo<ProgramDossier[]>(() => data?.programs ?? [], [data]);

  const activeProgram = useMemo<ProgramDossier | null>(() => {
    if (programs.length === 0) return null;
    return programs.find((p) => p.program === selectedProgramName) ?? programs[0] ?? null;
  }, [programs, selectedProgramName]);

  const effectiveProgramName = activeProgram?.program ?? '';

  const activeSdgObj = useMemo<SdgSummaryItem | null>(
    () => (selectedSdg !== null ? sdgSummary.find((s) => s.sdg === selectedSdg) ?? null : null),
    [sdgSummary, selectedSdg],
  );

  const maxSdgOutputs = useMemo(() => {
    let max = 0;
    for (const s of sdgSummary) {
      if (s.totalOutputs > max) max = s.totalOutputs;
    }
    return max;
  }, [sdgSummary]);

  // Evidencias completas del ODS seleccionado (consolidadas en 1 pasada sobre programas + fallback topExamples)
  const sdgDrilldownRows = useMemo<SdgDrilldownRow[]>(() => {
    if (!activeSdgObj) return [];
    const seen = new Set<string>();
    const rows: SdgDrilldownRow[] = [];

    for (const prog of programs) {
      for (const art of prog.articles) {
        if (!Array.isArray(art.sdgs) || !art.sdgs.includes(activeSdgObj.sdg)) continue;
        const dedupKey = `art:${art.eid || art.doi || art.title}`;
        if (seen.has(dedupKey)) continue;
        seen.add(dedupKey);
        rows.push({
          id: dedupKey,
          kind: 'ARTICULO',
          year: Number(art.year) || 0,
          title: art.title,
          author: art.author,
          program: prog.program,
          source: art.sdgSource,
          doi: art.doi || null,
        });
      }
      for (const bk of prog.books) {
        if (!Array.isArray(bk.sdgs) || !bk.sdgs.includes(activeSdgObj.sdg)) continue;
        const dedupKey = `bk:${bk.code || bk.isbn || bk.title}`;
        if (seen.has(dedupKey)) continue;
        seen.add(dedupKey);
        rows.push({
          id: dedupKey,
          kind: 'LIBRO',
          year: Number(bk.year) || 0,
          title: bk.title,
          author: bk.authors,
          program: prog.program,
          source: 'EDITORIAL_SELLO',
          doi: bk.doi || null,
        });
      }
    }

    if (rows.length === 0 && Array.isArray(activeSdgObj.topExamples)) {
      activeSdgObj.topExamples.forEach((ex, idx) => {
        rows.push({
          id: `ex-${idx}-${ex.title}`,
          kind: ex.kind,
          year: Number(ex.year) || 0,
          title: ex.title,
          author: ex.author,
          program: ex.program,
          source: ex.source,
          doi: ex.doi || null,
        });
      });
    }

    rows.sort((a, b) => b.year - a.year);
    return rows;
  }, [activeSdgObj, programs]);

  const handleExportProgramWord = useCallback(async () => {
    if (!activeProgram || !data) return;
    setExportingWord(true);
    try {
      const { exportReportToWord } = await import('@/lib/reportWordGenerator');

      const topSdgLine =
        activeProgram.topSdgs.length > 0
          ? activeProgram.topSdgs
              .map((s) => `${s.code} (${s.title}: ${s.count} productos)`)
              .join(', ')
          : 'En proceso de clasificación temática';

      const artLines = activeProgram.articles.slice(0, 80).map(
        (a, idx) =>
          `| ${idx + 1} | ${a.year} | ${String(a.title).replace(/\|/g, '/')} | ${a.author} | ${a.journal} | ${a.quartile} | ${a.citations} | ${a.sdgs.map((g) => `ODS ${g}`).join(', ') || 'N/D'} | ${a.sdgSource === 'SCOPUS_AURORA_DOI' ? 'Scopus/Aurora DOI' : a.sdgSource === 'SCOPUS_ABSTRACT_ELS' ? 'Abstract Scopus' : 'Editorial'} |`,
      );

      const bookLines = activeProgram.books.slice(0, 50).map(
        (b, idx) =>
          `| ${idx + 1} | ${b.year || 'S/F'} | ${String(b.title).replace(/\|/g, '/')} | ${String(b.authors).replace(/\|/g, ';')} | ${b.isbn} | ${b.minciencias4of4 ? 'Cumple 4/4' : 'En curaduría'} | ${b.sdgs.map((g) => `ODS ${g}`).join(', ') || 'N/D'} |`,
      );

      const md = [
        `# Dossier Oficial de Producción Científica, Creación Editorial e Impacto ODS`,
        `## Programa Académico: ${activeProgram.program}`,
        `**Unidad Académica Oficial:** ${activeProgram.faculty}`,
        `**Ventana de Evaluación CNA / Registro Calificado:** ${data.periodLabel} (${windowYears} años)`,
        `**Fecha de corte certificada en SIGED Unisimón:** ${new Date().toLocaleDateString('es-CO')}`,
        ``,
        `## 1. Síntesis Ejecutiva para Autoevaluación CNA (Factor Investigación e Impacto Social)`,
        `Durante la ventana de observación **${data.periodLabel}**, el programa académico de **${activeProgram.program}** adscrito a **${activeProgram.faculty}** registra un total consolidado de **${activeProgram.totalOutputs} productos de nuevo conocimiento y divulgación científica**, integrados por **${activeProgram.articlesCount} artículos científicos** (${activeProgram.scopusIndexedCount} indexados en Elsevier Scopus) y **${activeProgram.booksCount} libros/capítulos con sello editorial universitario**.`,
        ``,
        `| Indicador Estratégico CNA / MEN | Valor Certificado (${data.periodLabel}) |`,
        `| --- | --- |`,
        `| Docentes investigadores vinculados al programa | **${activeProgram.researchersCount}** (${activeProgram.categorizedBreakdown.senior} Senior · ${activeProgram.categorizedBreakdown.asociado} Asociados · ${activeProgram.categorizedBreakdown.junior} Junior) |`,
        `| Artículos científicos financiados / trazados | **${activeProgram.articlesCount}** (${activeProgram.scopusIndexedCount} verificados en Scopus) |`,
        `| Proporción de alto impacto internacional (Cuartiles Q1 + Q2) | **${activeProgram.q1q2Count} artículos (${activeProgram.q1q2Pct}%)** |`,
        `| Impacto citacional acumulado en Scopus | **${activeProgram.totalCitations} citaciones** |`,
        `| Libros y capítulos con Sello Editorial Unisimón | **${activeProgram.booksCount}** (${activeProgram.booksMinciencias4of4Count} con blindaje completo 4/4 Minciencias) |`,
        `| Productos en coautoría formativa con estudiantes / semilleros | **${activeProgram.studentCoauthoredCount} manuscritos trazados** |`,
        `| Principales Objetivos de Desarrollo Sostenible (Agenda 2030) | ${topSdgLine} |`,
        ``,
        `## 2. Trazabilidad Metodológica de los ODS (THE Impact Rankings & Scopus)`,
        `Las etiquetas de **Objetivos de Desarrollo Sostenible (ODS 1–17)** reportadas en este dossier priorizan la clasificación multi-etiqueta oficial asignada por DOI/Scopus mediante el modelo **Aurora / Elsevier SDG Classifier (UN Metadata)** sobre cada publicación indexada, complementada con los resúmenes de **Elsevier Scopus** y la taxonomía editorial **Thema / Dewey** para libros de investigación.`,
        ``,
        `## 3. Relación Nominal de Artículos Científicos del Programa (${activeProgram.articlesCount})`,
        artLines.length > 0
          ? [
              `| # | Año | Título del Artículo | Investigador Principal | Revista | Cuartil | Citas | ODS Asignados | Fuente ODS |`,
              `| --- | --- | --- | --- | --- | --- | --- | --- | --- |`,
              ...artLines,
            ].join('\n')
          : `_No se registran artículos en la ventana seleccionada._`,
        ``,
        `## 4. Relación Nominal de Libros y Capítulos con Sello Editorial (${activeProgram.booksCount})`,
        bookLines.length > 0
          ? [
              `| # | Año | Título de la Obra | Autores | ISBN | Blindaje Minciencias | ODS |`,
              `| --- | --- | --- | --- | --- | --- | --- |`,
              ...bookLines,
            ].join('\n')
          : `_No se registran libros asociados directamente al programa en la ventana seleccionada._`,
      ].join('\n');

      await exportReportToWord({
        title: `Dossier Acreditación CNA — ${activeProgram.program}`,
        period: `Ventana ${data.periodLabel} (${windowYears} años)`,
        reportMarkdown: md,
        fileName: `Dossier_CNA_${activeProgram.program.replace(/[^a-zA-Z0-9]+/g, '_')}_${data.periodLabel}.docx`,
      });
      toast.success(`Dossier CNA en Word generado para ${activeProgram.program}.`);
    } catch {
      toast.error('No se pudo generar el documento Word del dossier CNA.');
    } finally {
      setExportingWord(false);
    }
  }, [activeProgram, data, windowYears]);

  const handleExportMasterExcel = useCallback(async () => {
    if (!data) return;
    setExportingExcel(true);
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();

      const sdgRows = sdgSummary.map((s) => ({
        Codigo_ODS: s.code,
        Objetivo_Agenda_2030: s.fullTitle,
        Total_Productos: s.totalOutputs,
        Articulos_Totales: s.articlesCount,
        Articulos_Verificados_Scopus_DOI: s.scopusVerifiedArticlesCount,
        Articulos_Q1_Q2: s.q1q2Count,
        Libros_Sello_Unisimon: s.booksCount,
        Citaciones_Scopus: s.citations,
      }));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sdgRows), 'Matriz 17 ODS');

      const progRows = programs.map((p) => ({
        Programa_Academico: p.program,
        Facultad_Oficial: p.faculty,
        Ventana_CNA: data.periodLabel,
        Docentes_Programa: p.researchersCount,
        Senior: p.categorizedBreakdown.senior,
        Asociados: p.categorizedBreakdown.asociado,
        Junior: p.categorizedBreakdown.junior,
        Total_Productos: p.totalOutputs,
        Articulos_APC_Scopus: p.articlesCount,
        Articulos_Q1_Q2: p.q1q2Count,
        Porcentaje_Q1_Q2: `${p.q1q2Pct}%`,
        Citaciones_Scopus: p.totalCitations,
        Libros_Sello: p.booksCount,
        Libros_4_de_4_Minciencias: p.booksMinciencias4of4Count,
        Coautoria_Estudiantes: p.studentCoauthoredCount,
        Top_ODS: p.topSdgs.map((t) => `${t.code} (${t.count})`).join('; '),
      }));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(progRows), 'Programas CNA');

      if (activeProgram) {
        const pArts = activeProgram.articles.map((a) => ({
          Anio: a.year,
          Programa: activeProgram.program,
          Facultad: activeProgram.faculty,
          Titulo_Articulo: a.title,
          Investigador: a.author,
          Revista: a.journal,
          Cuartil: a.quartile,
          En_Scopus: a.inScopus ? 'SÍ' : 'NO',
          EID_Scopus: a.eid || '',
          DOI: a.doi || '',
          Citaciones: a.citations,
          ODS_Multiples: a.sdgs.map((g) => `ODS ${g}`).join(', '),
          Fuente_Clasificacion_ODS: a.sdgSource,
        }));
        XLSX.utils.book_append_sheet(
          wb,
          XLSX.utils.json_to_sheet(pArts.length ? pArts : [{ Info: 'Sin artículos' }]),
          'Articulos Programa',
        );

        const pBooks = activeProgram.books.map((b) => ({
          Anio: b.year || '',
          Codigo: b.code || '',
          Titulo_Libro: b.title,
          Autores: b.authors,
          ISBN: b.isbn,
          DOI: b.doi || '',
          Blindaje_4_de_4_Minciencias: b.minciencias4of4 ? 'SÍ' : 'PENDIENTE',
          ODS: b.sdgs.map((g) => `ODS ${g}`).join(', '),
        }));
        XLSX.utils.book_append_sheet(
          wb,
          XLSX.utils.json_to_sheet(pBooks.length ? pBooks : [{ Info: 'Sin libros' }]),
          'Libros Programa',
        );
      }

      const safeProg = activeProgram
        ? activeProgram.program.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 28)
        : 'Institucional';
      await downloadStyledInstitutionalWorkbook(
        wb,
        `Dossier_CNA_17_ODS_${safeProg}_${data.periodLabel}.xlsx`,
        {
          reportTitle: 'Radar Institucional de los 17 ODS y Dossier de Acreditación CNA',
          subtitle: `Ventana ${data.periodLabel} (${windowYears} años)${selectedFaculty !== 'ALL' ? ` · ${selectedFaculty}` : ''}${activeProgram ? ` · Programa: ${activeProgram.program}` : ''}`,
          includeBanner: true,
        },
      );
      toast.success('Libro maestro CNA y 17 ODS exportado a Excel.');
    } catch {
      toast.error('No se pudo exportar el archivo Excel maestro.');
    } finally {
      setExportingExcel(false);
    }
  }, [activeProgram, data, programs, sdgSummary, selectedFaculty, windowYears]);

  const windowChips = useMemo<MetrikChipFilterItem<WindowYearsOption>[]>(
    () => [
      { value: '7', label: 'Ventana CNA: 7 años' },
      { value: '5', label: 'Ventana CNA: 5 años' },
    ],
    [],
  );

  const programKpis = useMemo<MetrikKpiItem[]>(() => {
    if (!activeProgram || !data) return [];
    const topSdgCodes =
      activeProgram.topSdgs.length > 0
        ? activeProgram.topSdgs
            .slice(0, 3)
            .map((t) => `${t.code} (${t.count})`)
            .join(' · ')
        : 'Sin productos clasificados';

    return [
      {
        id: 'docentes',
        label: 'Docentes',
        value: activeProgram.researchersCount.toLocaleString('es-CO'),
        hint: `${activeProgram.categorizedBreakdown.senior} IS · ${activeProgram.categorizedBreakdown.asociado} IA · ${activeProgram.categorizedBreakdown.junior} IJ`,
        icon: <Users aria-hidden="true" />,
      },
      {
        id: 'articulos',
        label: 'Artículos',
        value: activeProgram.articlesCount.toLocaleString('es-CO'),
        hint: `${activeProgram.q1q2Count} Q1/Q2 (${activeProgram.q1q2Pct}%) · ${data.periodLabel}`,
        badge:
          activeProgram.articlesCount > 0
            ? { text: `${activeProgram.q1q2Pct}% Q1/Q2`, tone: 'info' }
            : undefined,
        icon: <FileText aria-hidden="true" />,
      },
      {
        id: 'citaciones',
        label: 'Citaciones',
        value: activeProgram.totalCitations.toLocaleString('es-CO'),
        hint: `${activeProgram.scopusIndexedCount} indexados en Scopus`,
        icon: <Quote aria-hidden="true" />,
      },
      {
        id: 'libros',
        label: 'Libros',
        value: activeProgram.booksCount.toLocaleString('es-CO'),
        hint: `${activeProgram.booksMinciencias4of4Count} con blindaje 4/4 · ${activeProgram.studentCoauthoredCount} coaut. est.`,
        icon: <BookOpen aria-hidden="true" />,
      },
      {
        id: 'huella_ods',
        label: 'Huella ODS',
        value:
          activeProgram.topSdgs.length > 0
            ? `${activeProgram.topSdgs.length} ODS`
            : '0 ODS',
        hint: topSdgCodes,
        badge:
          activeProgram.topSdgs.length > 0
            ? {
                text: activeProgram.topSdgs[0].code,
                tone: getSdgBadgeTone(activeProgram.topSdgs[0].sdg),
              }
            : undefined,
        icon: <Globe2 aria-hidden="true" />,
      },
    ];
  }, [activeProgram, data]);

  const sdgDrilldownColumns = useMemo<ColumnDef<SdgDrilldownRow>[]>(
    () => [
      {
        id: 'tipo',
        header: 'Tipología',
        accessorFn: (row) => row.kind,
        cell: ({ row }) => {
          const r = row.original;
          const isArt = r.kind === 'ARTICULO';
          const KindIcon = isArt ? FileText : BookOpen;
          return (
            <Badge
              tone={isArt ? 'info' : 'success'}
              size="sm"
              className="inline-flex items-center gap-1"
            >
              <KindIcon className="size-3 shrink-0" aria-hidden="true" />
              <span>{isArt ? 'Artículo' : 'Libro'}</span>
            </Badge>
          );
        },
      },
      {
        id: 'anio',
        header: 'Año',
        accessorFn: (row) => row.year,
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold tabular-nums text-fg sm:whitespace-nowrap">
            {row.original.year > 0 ? row.original.year : 'S/F'}
          </span>
        ),
      },
      {
        id: 'obra',
        header: 'Publicación / Obra Trazada',
        accessorFn: (row) => row.title,
        cell: ({ row }) => {
          const r = row.original;
          const doiHref = cleanDoiUrl(r.doi);
          return (
            <div className="min-w-0 sm:max-w-md space-y-1">
              <div className="text-sm font-semibold text-fg leading-snug break-words">
                {r.title}
              </div>
              <div className="text-xs text-fg-muted break-words">{r.author}</div>
              {doiHref ? (
                <a
                  href={doiHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-info hover:underline"
                >
                  <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                  <span>Abrir DOI</span>
                </a>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'programa',
        header: 'Programa Académico',
        accessorFn: (row) => row.program,
        cell: ({ row }) => (
          <span className="text-xs font-medium text-fg break-words">{row.original.program}</span>
        ),
      },
      {
        id: 'fuente',
        header: 'Fuente Clasificación',
        accessorFn: (row) => formatSdgSourceLabel(row.source),
        cell: ({ row }) => (
          <Badge tone="neutral" size="sm" className="inline-flex items-center gap-1">
            <CheckCircle2 className="size-3 shrink-0 text-primary" aria-hidden="true" />
            <span>{formatSdgSourceLabel(row.original.source)}</span>
          </Badge>
        ),
      },
    ],
    [],
  );

  const programArticleColumns = useMemo<ColumnDef<ProgramArticle>[]>(
    () => [
      {
        id: 'anio',
        header: 'Año',
        accessorFn: (row) => Number(row.year) || 0,
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold tabular-nums text-fg">
            {row.original.year}
          </span>
        ),
      },
      {
        id: 'articulo',
        header: 'Artículo y Revista',
        accessorFn: (row) => row.title,
        cell: ({ row }) => {
          const a = row.original;
          const doiHref = cleanDoiUrl(a.doi);
          return (
            <div className="min-w-0 space-y-1">
              <div className="text-xs sm:text-sm font-semibold text-fg leading-snug break-words">
                {a.title}
              </div>
              <div className="text-xs text-fg-muted break-words">
                {a.author} · <span className="text-fg-subtle">{a.journal}</span>
              </div>
              {doiHref ? (
                <a
                  href={doiHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-info hover:underline"
                >
                  <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                  <span>DOI</span>
                </a>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'cuartil',
        header: 'Cuartil',
        accessorFn: (row) => row.quartile || 'N/D',
        cell: ({ row }) => (
          <Badge
            tone={
              row.original.quartile === 'Q1' || row.original.quartile === 'Q2'
                ? 'info'
                : 'neutral'
            }
            size="sm"
          >
            {row.original.quartile || 'N/D'}
          </Badge>
        ),
      },
      {
        id: 'citas',
        header: 'Citas',
        accessorFn: (row) => Number(row.citations) || 0,
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold tabular-nums text-fg">
            {row.original.citations.toLocaleString('es-CO')}
          </span>
        ),
      },
    ],
    [],
  );

  const programBookColumns = useMemo<ColumnDef<ProgramBook>[]>(
    () => [
      {
        id: 'anio',
        header: 'Año',
        accessorFn: (row) => Number(row.year) || 0,
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold tabular-nums text-fg">
            {row.original.year || 'S/F'}
          </span>
        ),
      },
      {
        id: 'libro',
        header: 'Obra Editorial',
        accessorFn: (row) => row.title,
        cell: ({ row }) => (
          <div className="min-w-0 space-y-1">
            <div className="text-xs sm:text-sm font-semibold text-fg leading-snug break-words">
              {row.original.title}
            </div>
            <div className="text-xs text-fg-muted break-words">{row.original.authors}</div>
            <div className="font-mono text-[11px] text-primary break-all">{row.original.isbn}</div>
          </div>
        ),
      },
      {
        id: 'blindaje',
        header: 'Minciencias',
        accessorFn: (row) => (row.minciencias4of4 ? 1 : 0),
        cell: ({ row }) => (
          <Badge tone={row.original.minciencias4of4 ? 'success' : 'warning'} size="sm">
            {row.original.minciencias4of4 ? 'Cumple 4/4' : 'En curaduría'}
          </Badge>
        ),
      },
    ],
    [],
  );

  const searchSdgRow = useCallback((r: SdgDrilldownRow, q: string) => {
    const hay = `${r.title} ${r.author} ${r.program} ${r.year} ${r.doi || ''}`.toLowerCase();
    return hay.includes(q);
  }, []);

  if (loading && !data) {
    return (
      <div className="metrik-scope w-full max-w-full min-w-0">
        <MetrikLoadingState kpiCount={5} rows={4} />
      </div>
    );
  }

  if ((error && !data) || data?.error) {
    return (
      <div className="metrik-scope w-full max-w-full min-w-0">
        <MetrikErrorState
          title="No fue posible cargar la inteligencia CNA y 17 ODS"
          message={error || data?.error || 'Error inesperado al consultar la API.'}
          onRetry={() => void loadData(true)}
        />
      </div>
    );
  }

  if (!data) return null;

  const prov = data.provenanceSummary || {};
  const hasScopeFilters = selectedFaculty !== 'ALL' || windowYears !== 7;

  return (
    <div className="metrik-scope w-full max-w-full min-w-0 space-y-4 sm:space-y-6">
      {/* ─── ENCABEZADO Y ALCANCE INSTITUCIONAL ─── */}
      <MetrikPageHeader
        eyebrow="Agenda 2030 (THE Impact Rankings) · Acreditación CNA"
        badgeText={`Ventana ${data.periodLabel} (${windowYears} años)`}
        badgeTone="info"
        title="Radar Institucional de los 17 ODS y Dossier CNA por Programa"
        description={
          <span>
            Prioriza las etiquetas multi-ODS oficiales asignadas por DOI/Scopus (
            <strong className="tabular-nums">{prov.scopusAuroraDoiVerified || 0}</strong> vía
            clasificador Scopus/Aurora +{' '}
            <strong className="tabular-nums">{prov.scopusElsevierAbstractVerified || 0}</strong> vía
            Abstract Scopus;{' '}
            <strong className="tabular-nums">{prov.multiSdgArticlesCount || 0}</strong> artículos
            multi-ODS) más <strong className="tabular-nums">{prov.totalBooksEvaluated || 0}</strong>{' '}
            libros evaluados.
          </span>
        }
        actions={
          <>
            {data.canSyncSdgs ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={syncing}
                leftIcon={<RefreshCw aria-hidden="true" />}
                onClick={() => void handleSyncScopusSdgs()}
              >
                {syncing ? 'Sincronizando DOI/Scopus...' : 'Sincronizar ODS Scopus'}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={refreshing}
              leftIcon={<RefreshCw aria-hidden="true" />}
              onClick={() => void loadData(true)}
            >
              Actualizar corte
            </Button>
            <MetrikNativeShareButton
              title={`Radar 17 ODS & Dossier CNA (${data.periodLabel}) — Unisimón`}
              text={`Inteligencia CNA y Agenda 2030 (${data.periodLabel}): ${programs.length} programas evaluados · ${prov.scopusAuroraDoiVerified || 0} artículos verificados por Scopus/Aurora DOI · ${prov.totalBooksEvaluated || 0} libros evaluados.`}
              label="Compartir radar"
            />
          </>
        }
      />

      {/* ─── FILTROS TRANSVERSALES DE VENTANA Y FACULTAD ─── */}
      <Card className="w-full max-w-full min-w-0 rounded-xl p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4 min-w-0">
          <div className="space-y-1.5 min-w-0">
            <span className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle block">
              Ventana de Observación CNA / Registro Calificado
            </span>
            <MetrikChipFilterBar
              items={windowChips}
              value={String(windowYears) as WindowYearsOption}
              onChange={(val) => setWindowYears(val === '5' ? 5 : 7)}
              ariaLabel="Seleccionar ventana temporal CNA"
            />
          </div>

          <div className="w-full sm:max-w-xs min-w-0 space-y-1.5">
            <Label htmlFor="cna-faculty-filter" className="text-xs text-fg-muted">
              Alcance por facultad oficial
            </Label>
            <Select value={selectedFaculty} onValueChange={setSelectedFaculty}>
              <SelectTrigger id="cna-faculty-filter" className="w-full min-w-0 [&>span]:truncate">
                <SelectValue placeholder="Todas las facultades" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Todas las facultades (6 unidades)</SelectItem>
                {(data.faculties || []).map((f) => (
                  <SelectItem key={f} value={f}>
                    {f}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </Card>

      <MetrikActiveFilterBar
        visible={hasScopeFilters}
        summary={
          <span>
            Corte filtrado: <strong>Ventana {windowYears} años ({data.periodLabel})</strong>
            {selectedFaculty !== 'ALL' ? ` · ${selectedFaculty}` : ''}
          </span>
        }
        onReset={() => {
          setWindowYears(7);
          setSelectedFaculty('ALL');
        }}
      />

      {/* ─── DOSSIER DE ACREDITACIÓN CNA POR PROGRAMA ACADÉMICO (34 PROGRAMAS) ─── */}
      <MetrikSectionCard
        eyebrow="Acreditación CNA y Registro Calificado"
        title="Generador en 1 Clic de Dossier Probatorio por Programa Académico"
        description="Selecciona cualquier programa de pregrado o posgrado para inspeccionar su capacidad docente, impacto Scopus, libros con sello institucional y huella ODS."
      >
        <div className="space-y-4 min-w-0">
          <div className="flex flex-col xl:flex-row xl:items-end xl:justify-between gap-3.5 min-w-0">
            <div className="w-full sm:max-w-md min-w-0 space-y-1.5">
              <Label htmlFor="cna-program-select" className="text-xs text-fg-muted">
                Programa académico ({programs.length} programas evaluados)
              </Label>
              <Select value={effectiveProgramName} onValueChange={setSelectedProgramName}>
                <SelectTrigger
                  id="cna-program-select"
                  className="w-full sm:max-w-md min-w-0 [&>span]:truncate"
                >
                  <SelectValue placeholder="Selecciona un programa académico" />
                </SelectTrigger>
                <SelectContent>
                  {programs.map((p) => (
                    <SelectItem key={p.program} value={p.program}>
                      {`${p.program} (${p.totalOutputs} prod. · ${p.faculty})`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!activeProgram}
                leftIcon={<ListChecks aria-hidden="true" />}
                onClick={() => setProgramSheetOpen(true)}
              >
                Relación nominal ({activeProgram ? activeProgram.totalOutputs : 0})
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={exportingExcel}
                leftIcon={<FileSpreadsheet aria-hidden="true" />}
                onClick={() => void handleExportMasterExcel()}
              >
                Excel Maestro (.xlsx)
              </Button>

              {activeProgram ? (
                <MetrikNativeShareButton
                  title={`Dossier CNA — ${activeProgram.program} (${data.periodLabel})`}
                  text={`Programa ${activeProgram.program} (${activeProgram.faculty}) · Ventana ${data.periodLabel}: ${activeProgram.researchersCount} docentes, ${activeProgram.articlesCount} artículos (${activeProgram.q1q2Pct}% Q1/Q2), ${activeProgram.totalCitations} citas Scopus y ${activeProgram.booksCount} libros Sello Unisimón.`}
                  label="Compartir dossier"
                />
              ) : null}

              <Button
                type="button"
                variant="primary"
                size="sm"
                loading={exportingWord}
                disabled={!activeProgram}
                leftIcon={<FileText aria-hidden="true" />}
                onClick={() => void handleExportProgramWord()}
              >
                Descargar Dossier CNA (.docx)
              </Button>
            </div>
          </div>

          {activeProgram ? (
            <div className="space-y-3 min-w-0">
              <MetrikKpiStrip columns={5} items={programKpis} />

              {activeProgram.topSdgs.length > 0 ? (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface-muted/40 px-3.5 py-2.5 min-w-0">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                    <GraduationCap className="size-3.5 text-primary" aria-hidden="true" />
                    <span>ODS líderes en {activeProgram.program}:</span>
                  </span>
                  {activeProgram.topSdgs.map((t) => {
                    const active = selectedSdg === t.sdg;
                    return (
                      <button
                        key={t.sdg}
                        type="button"
                        onClick={() => setSelectedSdg((prev) => (prev === t.sdg ? null : t.sdg))}
                        aria-pressed={active}
                        className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-full"
                      >
                        <Badge
                          tone={active ? 'primary' : getSdgBadgeTone(t.sdg)}
                          size="sm"
                          className="tabular-nums"
                        >
                          {t.code}: {t.title} ({t.count})
                        </Badge>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          ) : (
            <EmptyState
              icon={<GraduationCap aria-hidden="true" />}
              title="Sin programas disponibles en este alcance"
              description="Selecciona otra facultad o amplía la ventana de observación."
            />
          )}
        </div>
      </MetrikSectionCard>

      {/* ─── MATRIZ INTERACTIVA DE LOS 17 ODS ONU ─── */}
      <MetrikSectionCard
        eyebrow="Agenda 2030 Organización de las Naciones Unidas"
        title="Matriz Interactiva de los 17 Objetivos de Desarrollo Sostenible"
        description="Haz clic sobre cualquier objetivo para filtrar y auditar las publicaciones científicas y libros trazados."
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 min-w-0">
          {sdgSummary.map((s) => {
            const isSelected = selectedSdg === s.sdg;
            const sharePct =
              maxSdgOutputs > 0 ? Math.round((s.totalOutputs / maxSdgOutputs) * 100) : 0;

            return (
              <Card
                key={s.sdg}
                className={cn(
                  'min-w-0 overflow-hidden rounded-xl transition-colors duration-fast',
                  isSelected
                    ? 'border-primary bg-primary-soft/35 ring-1 ring-primary/30'
                    : 'bg-surface hover:bg-surface-muted/60',
                )}
              >
                <button
                  type="button"
                  onClick={() => setSelectedSdg(isSelected ? null : s.sdg)}
                  aria-pressed={isSelected}
                  className="w-full h-full p-3.5 sm:p-4 text-left flex flex-col justify-between gap-2.5 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <Badge tone={getSdgBadgeTone(s.sdg)} size="sm">
                      {s.code}
                    </Badge>
                    <span className="font-display text-xl font-bold tabular-nums text-fg">
                      {s.totalOutputs.toLocaleString('es-CO')}
                    </span>
                  </div>

                  <div className="font-display text-sm font-semibold text-fg leading-snug line-clamp-2 min-h-[2.5rem]">
                    {s.shortTitle}
                  </div>

                  <div className="space-y-1.5 min-w-0">
                    <Progress
                      value={sharePct}
                      tone={getSdgProgressTone(s.sdg)}
                      aria-label={`Participación relativa ${s.code}: ${sharePct}%`}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px] text-fg-muted tabular-nums">
                      <span>
                        {s.articlesCount} art. ({s.scopusVerifiedArticlesCount} DOI)
                      </span>
                      <span>
                        {s.booksCount} lib. · {s.q1q2Count} Q1/Q2
                      </span>
                    </div>
                  </div>
                </button>
              </Card>
            );
          })}
        </div>
      </MetrikSectionCard>

      {/* ─── DRILLDOWN DE EVIDENCIAS DEL ODS SELECCIONADO ─── */}
      {activeSdgObj ? (
        <MetrikSectionCard
          eyebrow={`Evidencia Científica Trazada · ${activeSdgObj.code} (${data.periodLabel})`}
          title={activeSdgObj.fullTitle}
          description={`${activeSdgObj.articlesCount.toLocaleString('es-CO')} artículos (${activeSdgObj.q1q2Count.toLocaleString('es-CO')} en Q1/Q2 · ${activeSdgObj.citations.toLocaleString('es-CO')} citas Scopus) y ${activeSdgObj.booksCount.toLocaleString('es-CO')} libros con Sello Editorial Unisimón.`}
          actions={
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setSelectedSdg(null)}
            >
              Ocultar desglose
            </Button>
          }
        >
          <MetrikDataTable
            columns={sdgDrilldownColumns}
            data={sdgDrilldownRows}
            pageSize={10}
            stackOnMobile
            resetKey={`sdg::${activeSdgObj.sdg}::${windowYears}::${selectedFaculty}`}
            searchFn={searchSdgRow}
            searchPlaceholder={`Buscar en ${activeSdgObj.code} por título, autor o programa...`}
            searchAriaLabel={`Buscar evidencias trazadas en ${activeSdgObj.code}`}
            emptyTitle={`Sin productos registrados en ${activeSdgObj.code}`}
            emptyDescription="No se encontraron publicaciones ni libros clasificados en este objetivo para el filtro actual."
          />
        </MetrikSectionCard>
      ) : null}

      {/* ─── SHEET RESPONSIVE CON RELACIÓN NOMINAL DEL PROGRAMA ACTIVO ─── */}
      <MetrikResponsiveSheet
        open={programSheetOpen && activeProgram !== null}
        onOpenChange={setProgramSheetOpen}
        eyebrow={activeProgram ? `${activeProgram.faculty} · Ventana ${data.periodLabel}` : undefined}
        title={activeProgram ? `Relación Nominal — ${activeProgram.program}` : 'Relación Nominal'}
        description={
          activeProgram
            ? `${activeProgram.articlesCount} artículos científicos y ${activeProgram.booksCount} libros/capítulos trazados.`
            : undefined
        }
        desktopClassName="sm:max-w-2xl"
      >
        {activeProgram ? (
          <Tabs defaultValue="articles" className="w-full min-w-0 space-y-4">
            <MetrikScrollableTabsList>
              <TabsTrigger value="articles">
                Artículos ({activeProgram.articles.length})
              </TabsTrigger>
              <TabsTrigger value="books">
                Libros Sello Unisimón ({activeProgram.books.length})
              </TabsTrigger>
            </MetrikScrollableTabsList>

            <TabsContent value="articles" className="min-w-0">
              <MetrikDataTable
                columns={programArticleColumns}
                data={activeProgram.articles}
                pageSize={8}
                stackOnMobile
                resetKey={`prog-art::${activeProgram.program}::${windowYears}`}
                searchFn={(a, q) =>
                  `${a.title} ${a.author} ${a.journal} ${a.quartile} ${a.doi || ''}`
                    .toLowerCase()
                    .includes(q)
                }
                searchPlaceholder="Filtrar artículos del programa..."
                searchAriaLabel="Filtrar artículos del programa académico"
                emptyTitle="Sin artículos en esta ventana"
                emptyDescription="No se registran artículos asociados a este programa en el período seleccionado."
              />
            </TabsContent>

            <TabsContent value="books" className="min-w-0">
              <MetrikDataTable
                columns={programBookColumns}
                data={activeProgram.books}
                pageSize={8}
                stackOnMobile
                resetKey={`prog-bk::${activeProgram.program}::${windowYears}`}
                searchFn={(b, q) =>
                  `${b.title} ${b.authors} ${b.isbn} ${b.code || ''}`.toLowerCase().includes(q)
                }
                searchPlaceholder="Filtrar libros del programa..."
                searchAriaLabel="Filtrar libros del programa académico"
                emptyTitle="Sin libros en esta ventana"
                emptyDescription="No se registran libros asociados directamente al programa en el período seleccionado."
              />
            </TabsContent>
          </Tabs>
        ) : null}
      </MetrikResponsiveSheet>
    </div>
  );
}
