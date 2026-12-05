'use client';

import { useEffect, useMemo, useState, type ComponentType } from 'react';
import dynamic from 'next/dynamic';
import {
  Award,
  BarChart3,
  BookOpen,
  Calendar,
  Download,
  FileSearch,
  FileText,
  Globe,
  GraduationCap,
  Languages,
  Library,
  MessageSquare,
  Presentation,
  Receipt,
  ShieldCheck,
  Sparkles,
  Users,
  Wallet,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { readInitialUrlParam, syncParamsToUrl } from '@/lib/useUrlSyncedState';
import {
  Badge,
  Button,
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  EmptyState,
  MetrikLoadingState,
  MetrikPageHeader,
  MetrikPageShell,
  MetrikScrollableTabsList,
  MetrikShareViewButton,
  Tabs,
  TabsContent,
  TabsTrigger,
  type MetrikBadgeTone,
} from '@/components/ui/metrik-patterns';

const AIReportGenerator = dynamic(
  () => import('@/components/AIReportGenerator'),
  { ssr: false },
);
const ExecutiveIntelligenceCenter = dynamic(
  () => import('@/components/ExecutiveIntelligenceCenter'),
  {
    ssr: false,
    loading: () => <MetrikLoadingState kpiCount={4} rows={4} />,
  },
);
const CnaAndSdgIntelligencePanel = dynamic(
  () => import('@/components/CnaAndSdgIntelligencePanel'),
  {
    ssr: false,
    loading: () => <MetrikLoadingState kpiCount={4} rows={4} />,
  },
);
const BoletinEditorial2026 = dynamic(
  () => import('@/components/BoletinEditorial2026'),
  {
    ssr: false,
    loading: () => <MetrikLoadingState kpiCount={3} rows={5} />,
  },
);
const MincienciasPreventiveAuditor = dynamic(
  () => import('@/components/MincienciasPreventiveAuditor'),
  {
    ssr: false,
    loading: () => <MetrikLoadingState kpiCount={4} rows={5} />,
  },
);

type ReportsTab =
  | 'ejecutivo'
  | 'minciencias_audit'
  | 'boletin_vice'
  | 'cna_ods'
  | 'ia';

const REPORT_TABS: readonly ReportsTab[] = [
  'ejecutivo',
  'minciencias_audit',
  'boletin_vice',
  'cna_ods',
  'ia',
];

interface AiReportCatalogItem {
  aiType: string;
  category: string;
  tone: MetrikBadgeTone;
  Icon: ComponentType<{ className?: string }>;
  title: string;
  desc: string;
}

const REPORTS: AiReportCatalogItem[] = [
  {
    aiType: 'articulos',
    category: 'Integridad y Trazabilidad',
    tone: 'primary',
    Icon: FileSearch,
    title: 'Informe de Similitud (Compilatio), Artículos y Metri-K',
    desc: 'Consolidado anual de revisiones en Compilatio Magister+ (similitud <= 20%, detección de IA y textos sospechosos), evaluación anti-depredadoras, cotizaciones ENAGO, pagos APC y trazabilidad.',
  },
  {
    aiType: 'apc',
    category: 'Financiación Q1/Q2',
    tone: 'success',
    Icon: Receipt,
    title: 'Informe de Pagos APC',
    desc: 'Monitoreo de la bolsa de presupuesto anual, financiamiento de cargos de procesamiento de artículos, métricas de alto impacto (Q1/Q2), costos promedio y ranking de autores beneficiarios.',
  },
  {
    aiType: 'translations',
    category: 'Bolsa ENAGO (USD)',
    tone: 'info',
    Icon: Languages,
    title: 'Informe de Traducciones ENAGO',
    desc: 'Control del depósito prepagado con ENAGO: saldo del paquete vigente, cierre anual, servicios descontados, costo por palabra, investigadores, facultades y cuartiles (USD).',
  },
  {
    aiType: 'books',
    category: 'Sello Editorial',
    tone: 'primary',
    Icon: Library,
    title: 'Informe de Libros y Sello Editorial',
    desc: 'Producción de libros y capítulos por año, tipo y formato, cobertura en acceso abierto Bonga, ediciones impresas y recomendaciones editoriales.',
  },
  {
    aiType: 'journals',
    category: 'Scopus y Publindex',
    tone: 'info',
    Icon: BookOpen,
    title: 'Informe de Revistas Científicas OJS',
    desc: 'Estado de indexación de las 5 revistas científicas, cuartiles Scopus, categorías Publindex, índice h en Google Scholar y visibilidad.',
  },
  {
    aiType: 'mentoring',
    category: 'Grupos Scienti',
    tone: 'primary',
    Icon: GraduationCap,
    title: 'Informe de Mentorías y Grupos Scienti',
    desc: 'Acompañamiento a investigadores: sesiones completadas por mentor, cobertura por facultad, adopción de Metri-K y grupos atendidos.',
  },
  {
    aiType: 'jornadas',
    category: 'Formación Docente',
    tone: 'info',
    Icon: Presentation,
    title: 'Informe de Jornadas de Capacitación',
    desc: 'Balance integral de las Jornadas Docentes: asistencia por sesión, tasa de certificación (>= 80%), cobertura por facultades/sedes y satisfacción.',
  },
  {
    aiType: 'finances',
    category: 'DataWave CC 340201008',
    tone: 'warning',
    Icon: Wallet,
    title: 'Informe Financiero y Compras (DataWave)',
    desc: 'Ejecución presupuestal oficial del Centro de Costo 340201008 (Publicaciones, Funcionamiento y Personal), curva mensual, 200 órdenes de compra y proveedores.',
  },
  {
    aiType: 'certificates',
    category: 'Avales Minciencias',
    tone: 'success',
    Icon: Award,
    title: 'Informe de Certificados y Avales Minciencias',
    desc: 'Certificados y avales expedidos por tipología Minciencias, origen editorial (Sello Unisimón vs. Externa), firmas en Vicerrectoría y verificación QR.',
  },
  {
    aiType: 'team',
    category: 'Desempeño y SLA',
    tone: 'neutral',
    Icon: Users,
    title: 'Informe de Equipo y Cumplimiento SLA',
    desc: 'Evaluación ponderada del equipo editorial frente a la media grupal, cumplimiento SLA, comparativo interanual y desempeño por facultad asignada.',
  },
  {
    aiType: 'editors_school',
    category: 'Semilleros PEC — SI2',
    tone: 'info',
    Icon: GraduationCap,
    title: 'Informe Escuela de Editores (PEC — SI2)',
    desc: 'Balance de las 3 cohortes de formación editorial (2024–2026), semilleros certificados, pasantía PEC en revistas USB y diversidad disciplinar.',
  },
  {
    aiType: 'executive',
    category: 'Vicerrectoría y Rectoría',
    tone: 'primary',
    Icon: BarChart3,
    title: 'Informe Ejecutivo Integral 360°',
    desc: 'Síntesis ejecutiva holística de toda la gestión del Departamento de Publicaciones para Rectoría, Vicerrectoría de Investigación y Consejo Académico.',
  },
  {
    aiType: 'custom',
    category: 'Consulta Abierta',
    tone: 'neutral',
    Icon: MessageSquare,
    title: 'Análisis Estratégico Personalizado',
    desc: 'Formula tu propia consulta o cruce analítico y genera un informe ejecutivo a medida con datos institucionales en tiempo real.',
  },
];

export default function ReportsPage() {
  const { profile, allowedReportTypes } = useAuth();
  const isAiOnlyReports = profile?.role === 'coord_proyectos';

  const visibleReports = useMemo(
    () => REPORTS.filter((r) => allowedReportTypes.includes(r.aiType)),
    [allowedReportTypes],
  );
  const canGenerateExecutive =
    !isAiOnlyReports && allowedReportTypes.includes('executive');

  const [activeTab, setActiveTab] = useState<ReportsTab>(() =>
    readInitialUrlParam<ReportsTab>('tab', 'ejecutivo', REPORT_TABS),
  );
  const effectiveTab: ReportsTab = isAiOnlyReports ? 'ia' : activeTab;

  const [aiOpen, setAiOpen] = useState(false);
  const [selectedType, setSelectedType] = useState('apc');
  const [selectedPeriod, setSelectedPeriod] = useState<number>(1);

  useEffect(() => {
    syncParamsToUrl({ tab: effectiveTab }, { tab: 'ejecutivo' });
  }, [effectiveTab]);

  const openAI = (type: string, periodYears: number = 1) => {
    setSelectedType(type);
    setSelectedPeriod(periodYears);
    setAiOpen(true);
  };

  const handleTabChange = (next: string) => {
    if ((REPORT_TABS as readonly string[]).includes(next)) {
      setActiveTab(next as ReportsTab);
    }
  };

  return (
    <MetrikPageShell>
      <MetrikPageHeader
        eyebrow={
          isAiOnlyReports
            ? 'INFORMES CON IA · APC, SIMILITUD Y TRADUCCIONES'
            : 'INTELIGENCIA INSTITUCIONAL · VICERRECTORÍA, CNA Y AGENDA 2030'
        }
        badgeText={
          isAiOnlyReports
            ? `${visibleReports.length} módulos IA`
            : 'Boletín 2026 · 8 págs.'
        }
        badgeTone="primary"
        title={
          isAiOnlyReports
            ? 'Informes con IA: Pagos APC, Similitud y Traducciones'
            : 'Centro de Informes Ejecutivos, Vicerrectoría y CNA'
        }
        description={
          isAiOnlyReports
            ? 'Generador de informes ejecutivos asistidos por IA para el seguimiento de Pagos APC, revisiones de Similitud Compilatio y Traducciones ENAGO.'
            : 'Informes oficiales para Vicerrectoría de Investigación (consolidado Word/Excel y Boletín Ejecutivo diagramado de 8 páginas), dossiers CNA para los 34 programas académicos, radar de los 17 ODS e informes asistidos por IA.'
        }
        actions={
          <>
            <MetrikShareViewButton
              title="Centro de Informes Ejecutivos — PubManager Unisimón"
              summaryText="Centro de Informes Ejecutivos, Vicerrectoría, Auditor Minciencias, CNA y Generador IA — Universidad Simón Bolívar."
            />
            {!isAiOnlyReports ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  leftIcon={<BookOpen aria-hidden="true" />}
                  onClick={() => setActiveTab('boletin_vice')}
                >
                  Boletín 2026
                </Button>
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  leftIcon={<Download aria-hidden="true" />}
                >
                  <a
                    href="/boletin/Boletin_Gestion_Editorial_Unisimon_2026.pdf"
                    download="Informe_Boletin_Editorial_Vicerrectoria_2026.pdf"
                  >
                    PDF Boletín 2026
                  </a>
                </Button>
              </>
            ) : null}
            {canGenerateExecutive ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  leftIcon={<Calendar aria-hidden="true" />}
                  onClick={() => openAI('executive', 0)}
                >
                  Ejecutivo Histórico IA
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  leftIcon={<Sparkles aria-hidden="true" />}
                  onClick={() => openAI('executive', 1)}
                >
                  Informe Ejecutivo IA (2026)
                </Button>
              </>
            ) : null}
          </>
        }
      />

      <Tabs value={effectiveTab} onValueChange={handleTabChange}>
        <MetrikScrollableTabsList>
          {!isAiOnlyReports ? (
            <>
              <TabsTrigger value="ejecutivo" className="gap-1.5">
                <FileText className="size-4 shrink-0" aria-hidden="true" />
                <span>Informes Vicerrectoría y Simulador</span>
              </TabsTrigger>
              <TabsTrigger value="minciencias_audit" className="gap-1.5">
                <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
                <span>Auditor Preventivo Minciencias y Metri-K</span>
              </TabsTrigger>
              <TabsTrigger value="boletin_vice" className="gap-1.5">
                <BookOpen className="size-4 shrink-0" aria-hidden="true" />
                <span>Boletín Ejecutivo Vicerrectoría (8 Págs.)</span>
              </TabsTrigger>
              <TabsTrigger value="cna_ods" className="gap-1.5">
                <Globe className="size-4 shrink-0" aria-hidden="true" />
                <span>Dossiers CNA (34 Prog.) y 17 ODS</span>
              </TabsTrigger>
            </>
          ) : null}
          <TabsTrigger value="ia" className="gap-1.5 tabular-nums">
            <Sparkles className="size-4 shrink-0" aria-hidden="true" />
            <span>Informes con IA ({visibleReports.length})</span>
          </TabsTrigger>
        </MetrikScrollableTabsList>

        {!isAiOnlyReports ? (
          <>
            <TabsContent value="ejecutivo" className="min-w-0">
              <ExecutiveIntelligenceCenter
                onOpenBoletinVicerrectoria={() => setActiveTab('boletin_vice')}
              />
            </TabsContent>

            <TabsContent value="minciencias_audit" className="min-w-0">
              <MincienciasPreventiveAuditor defaultKind="ALL" />
            </TabsContent>

            <TabsContent value="boletin_vice" className="min-w-0">
              <BoletinEditorial2026 />
            </TabsContent>

            <TabsContent value="cna_ods" className="min-w-0">
              <CnaAndSdgIntelligencePanel />
            </TabsContent>
          </>
        ) : null}

        <TabsContent value="ia" className="min-w-0">
          {visibleReports.length === 0 ? (
            <EmptyState
              icon={<Sparkles aria-hidden="true" />}
              title="Sin informes asistidos por IA disponibles"
              description="Tu perfil actual no cuenta con módulos habilitados en el generador de informes con IA."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 min-w-0">
              {visibleReports.map((report) => {
                const Icon = report.Icon;
                return (
                  <Card
                    key={report.aiType}
                    className="flex flex-col justify-between rounded-xl border border-border bg-surface shadow-xs hover:border-border-strong transition-colors duration-fast min-w-0"
                  >
                    <CardHeader className="px-4 pt-4 pb-2 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          aria-hidden="true"
                          className="inline-flex size-9 items-center justify-center rounded-lg bg-surface-muted text-primary shrink-0"
                        >
                          <Icon className="size-4" />
                        </span>
                        <Badge tone={report.tone} size="sm">
                          {report.category}
                        </Badge>
                      </div>
                      <CardTitle className="font-display text-base font-semibold text-fg leading-snug">
                        {report.title}
                      </CardTitle>
                      <CardDescription className="text-xs sm:text-sm text-fg-muted leading-relaxed">
                        {report.desc}
                      </CardDescription>
                    </CardHeader>

                    <CardFooter className="px-4 pb-4 pt-3 mt-2 border-t border-border flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        leftIcon={<Sparkles aria-hidden="true" />}
                        onClick={() => openAI(report.aiType, 1)}
                        className="flex-1 min-w-0"
                      >
                        Vigencia 2026
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        leftIcon={<Calendar aria-hidden="true" />}
                        onClick={() => openAI(report.aiType, 0)}
                      >
                        Histórico
                      </Button>
                    </CardFooter>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>

      <AIReportGenerator
        isOpen={aiOpen}
        onClose={() => setAiOpen(false)}
        initialType={selectedType}
        initialPeriodYears={selectedPeriod}
      />
    </MetrikPageShell>
  );
}
