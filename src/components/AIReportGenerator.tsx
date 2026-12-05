'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  Calendar,
  Check,
  Copy,
  DollarSign,
  Download,
  FileText,
  GraduationCap,
  Languages,
  Library,
  MessageSquare,
  Presentation,
  Receipt,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  EmptyState,
  Label,
  MetrikNativeShareButton,
  MetrikResponsiveSheet,
  Spinner,
  Textarea,
  cn,
  toast,
} from '@/components/ui/metrik-patterns';

interface ReportTypeConfig {
  key: string;
  label: string;
  Icon: ComponentType<{ className?: string }>;
  description: string;
}

const REPORT_TYPES: ReportTypeConfig[] = [
  {
    key: 'articulos',
    label: 'Trazabilidad de Artículos y Metas',
    Icon: FileText,
    description:
      'Similitud <= 20%, evaluación de revistas, cotizaciones ENAGO, APC, coautoría estudiantil y consolidado Metri-K',
  },
  {
    key: 'apc',
    label: 'Informe de Pagos APC',
    Icon: Receipt,
    description:
      'Bolsa presupuestal anual, artículos APC financiados, cuartiles e investigadores líderes',
  },
  {
    key: 'translations',
    label: 'Informe de Traducciones',
    Icon: Languages,
    description:
      'Depósito prepagado ENAGO: saldo, cierre anual, servicios, investigadores y cuartiles (USD)',
  },
  {
    key: 'books',
    label: 'Informe de Libros',
    Icon: Library,
    description:
      'Producción de libros, capítulos, autores, tipologías y tendencias editoriales',
  },
  {
    key: 'journals',
    label: 'Informe de Revistas',
    Icon: BookOpen,
    description:
      'Estado de indexación, cuartiles Scopus, categorías Publindex y visibilidad OJS',
  },
  {
    key: 'mentoring',
    label: 'Informe de Mentorías',
    Icon: GraduationCap,
    description:
      'Sesiones de acompañamiento por mentor, facultad y grupo de investigación',
  },
  {
    key: 'jornadas',
    label: 'Informe de Jornadas Académicas',
    Icon: Presentation,
    description:
      'Ediciones anuales, embudo de asistencia, certificación (>= 80%), evaluación de ponencias y radar temático',
  },
  {
    key: 'finances',
    label: 'Informe Financiero',
    Icon: DollarSign,
    description:
      'Balance de ejecución presupuestal DataWave por categoría y período',
  },
  {
    key: 'certificates',
    label: 'Informe de Certificados',
    Icon: Award,
    description:
      'Certificados y avales emitidos por tipología, destinatario y período',
  },
  {
    key: 'team',
    label: 'Equipo Editorial',
    Icon: Users,
    description:
      'Composición de roles, editores de revistas, SLA y personal activo',
  },
  {
    key: 'editors_school',
    label: 'Escuela de Editores',
    Icon: GraduationCap,
    description:
      'Formación editorial PEC — SI2: cohortes, asistencia y pasantías',
  },
  {
    key: 'executive',
    label: 'Informe Ejecutivo',
    Icon: BarChart3,
    description: 'Resumen holístico integral de toda la gestión editorial',
  },
  {
    key: 'custom',
    label: 'Análisis Personalizado',
    Icon: MessageSquare,
    description: 'Formula tu propia consulta estratégica sobre los datos',
  },
];

const PERIOD_PRESETS = [
  { label: 'Año en curso (2026)', years: 1 },
  { label: '3 años', years: 3 },
  { label: '5 años', years: 5 },
  { label: '10 años', years: 10 },
  { label: 'Todo el histórico', years: 0 },
] as const;

const LENGTH_PRESETS = [
  {
    key: 'brief',
    label: 'Breve',
    desc: '~300 palabras, solo cifras clave',
  },
  {
    key: 'executive',
    label: 'Ejecutivo',
    desc: '~600 palabras, hallazgos y recomendaciones',
  },
  {
    key: 'detailed',
    label: 'Detallado',
    desc: '~1500 palabras, análisis profundo',
  },
] as const;

function inlineFormat(text: string): string {
  return text
    .replace(
      /\*\*(.+?)\*\*/g,
      '<strong class="font-semibold text-fg">$1</strong>',
    )
    .replace(/\*(.+?)\*/g, '<em class="italic">$1</em>')
    .replace(
      /`(.+?)`/g,
      '<code class="rounded bg-surface-muted px-1.5 py-0.5 font-mono text-xs text-fg">$1</code>',
    );
}

function renderMarkdown(md: string): ReactNode[] {
  const lines = md.split('\n');
  const elements: ReactNode[] = [];
  let inTable = false;
  let tableRows: string[] = [];
  let inList = false;
  let listItems: ReactNode[] = [];
  let inCodeBlock = false;
  let codeLines: string[] = [];

  function flushTable() {
    if (tableRows.length < 2) {
      tableRows = [];
      inTable = false;
      return;
    }
    const headerCells = tableRows[0]
      .split('|')
      .map((c) => c.trim())
      .filter(Boolean);
    const bodyRows = tableRows.slice(2);
    elements.push(
      <div
        key={`t${elements.length}`}
        className="my-4 w-full max-w-full overflow-x-auto rounded-lg border border-border"
      >
        <table className="w-full border-collapse text-xs sm:text-sm tabular-nums">
          <thead>
            <tr className="bg-surface-muted border-b border-border">
              {headerCells.map((cell, idx) => (
                <th
                  key={idx}
                  className="px-3 py-2 text-left font-semibold text-fg sm:whitespace-nowrap"
                >
                  {cell}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {bodyRows.map((row, ri) => {
              const cells = row
                .split('|')
                .map((c) => c.trim())
                .filter(Boolean);
              return (
                <tr
                  key={ri}
                  className={
                    ri % 2 === 1 ? 'bg-surface-muted/35' : 'bg-surface'
                  }
                >
                  {cells.map((cell, ci) => (
                    <td
                      key={ci}
                      className="px-3 py-2 text-fg-muted align-top"
                      dangerouslySetInnerHTML={{ __html: inlineFormat(cell) }}
                    />
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>,
    );
    tableRows = [];
    inTable = false;
  }

  function flushList() {
    if (listItems.length === 0) return;
    elements.push(
      <ul
        key={`ul${elements.length}`}
        className="my-2 list-disc pl-5 space-y-1"
      >
        {listItems}
      </ul>,
    );
    listItems = [];
    inList = false;
  }

  function flushCode() {
    elements.push(
      <pre
        key={`code${elements.length}`}
        className="my-3 overflow-x-auto rounded-lg border border-border bg-surface-muted p-3.5 font-mono text-xs leading-relaxed text-fg"
      >
        <code>{codeLines.join('\n')}</code>
      </pre>,
    );
    codeLines = [];
    inCodeBlock = false;
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (line.trim().startsWith('```')) {
      if (inCodeBlock) {
        flushCode();
        continue;
      }
      if (inTable) flushTable();
      if (inList) flushList();
      inCodeBlock = true;
      continue;
    }
    if (inCodeBlock) {
      codeLines.push(line);
      continue;
    }

    if (line.trim().startsWith('|') && line.trim().endsWith('|')) {
      if (!inTable) {
        if (inList) flushList();
        inTable = true;
      }
      tableRows.push(line);
      continue;
    } else if (inTable) {
      flushTable();
    }

    if (/^(\s*[-*•]\s|^\s*\d+\.\s)/.test(line)) {
      if (!inList) inList = true;
      const text = line.replace(/^\s*[-*•]\s+|^\s*\d+\.\s+/, '');
      listItems.push(
        <li
          key={`li${elements.length}-${listItems.length}`}
          className="text-sm text-fg-muted leading-relaxed"
          dangerouslySetInnerHTML={{ __html: inlineFormat(text) }}
        />,
      );
      continue;
    } else if (inList) {
      flushList();
    }

    if (line.trim() === '') {
      elements.push(<div key={`br${i}`} className="h-2" />);
      continue;
    }

    if (line.startsWith('#### ')) {
      elements.push(
        <h5
          key={`h4${i}`}
          className="font-display text-sm font-semibold text-fg mt-4 mb-1.5"
          dangerouslySetInnerHTML={{ __html: inlineFormat(line.slice(5)) }}
        />,
      );
      continue;
    }
    if (line.startsWith('### ')) {
      elements.push(
        <h4
          key={`h3${i}`}
          className="font-display text-base font-semibold text-fg mt-5 mb-2"
          dangerouslySetInnerHTML={{ __html: inlineFormat(line.slice(4)) }}
        />,
      );
      continue;
    }
    if (line.startsWith('## ')) {
      elements.push(
        <h3
          key={`h2${i}`}
          className="font-display text-lg font-bold text-primary mt-6 mb-2.5 pb-1.5 border-b border-border"
          dangerouslySetInnerHTML={{ __html: inlineFormat(line.slice(3)) }}
        />,
      );
      continue;
    }
    if (line.startsWith('# ')) {
      elements.push(
        <h2
          key={`h1${i}`}
          className="font-display text-xl font-bold text-fg mb-3"
          dangerouslySetInnerHTML={{ __html: inlineFormat(line.slice(2)) }}
        />,
      );
      continue;
    }

    if (/^---+$/.test(line.trim())) {
      elements.push(
        <hr key={`hr${i}`} className="my-4 border-0 border-t border-border" />,
      );
      continue;
    }

    elements.push(
      <p
        key={`p${i}`}
        className="text-sm text-fg-muted leading-relaxed my-1"
        dangerouslySetInnerHTML={{ __html: inlineFormat(line) }}
      />,
    );
  }

  if (inTable) flushTable();
  if (inList) flushList();
  if (inCodeBlock) flushCode();

  return elements;
}

function markdownToHtml(md: string): string {
  return md
    .replace(/^#### (.+)$/gm, '<h4>$1</h4>')
    .replace(/^### (.+)$/gm, '<h3>$1</h3>')
    .replace(/^## (.+)$/gm, '<h2>$1</h2>')
    .replace(/^# (.+)$/gm, '<h1>$1</h1>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/`(.+?)`/g, '<code>$1</code>')
    .replace(/^[-*] (.+)$/gm, '<li>$1</li>')
    .replace(/(<li>.*<\/li>\n?)+/g, '<ul>$&</ul>')
    .replace(/^---+$/gm, '<hr/>')
    .replace(/\n{2,}/g, '</p><p>')
    .replace(/\|(.+)\|/g, (match) => {
      if (/^[\s|:-]+$/.test(match)) return '';
      const cells = match
        .split('|')
        .filter(Boolean)
        .map((c) => c.trim());
      return '<tr>' + cells.map((c) => `<td>${c}</td>`).join('') + '</tr>';
    })
    .replace(/(<tr>.*<\/tr>\n?)+/g, '<table>$&</table>')
    .replace(/^(?!<[hluot])/gm, '<p>')
    .replace(/<p>\s*$/gm, '');
}

export interface AIReportGeneratorProps {
  isOpen: boolean;
  onClose: () => void;
  initialType?: string;
  initialPeriodYears?: number;
}

export default function AIReportGenerator({
  isOpen,
  onClose,
  initialType = 'books',
  initialPeriodYears = 1,
}: AIReportGeneratorProps) {
  const { allowedReportTypes } = useAuth();
  const currentYear = new Date().getFullYear();

  const sessionKey = `${isOpen ? 'open' : 'closed'}:${initialType}:${initialPeriodYears}`;
  const [sessionOverrides, setSessionOverrides] = useState<{
    key: string;
    selectedTypes: Set<string>;
    periodYears: number;
  }>(() => ({
    key: sessionKey,
    selectedTypes: new Set([initialType]),
    periodYears: initialPeriodYears,
  }));

  const selectedTypes = useMemo(
    () =>
      sessionOverrides.key === sessionKey
        ? sessionOverrides.selectedTypes
        : new Set([initialType]),
    [sessionOverrides, sessionKey, initialType],
  );

  const periodYears =
    sessionOverrides.key === sessionKey
      ? sessionOverrides.periodYears
      : initialPeriodYears;

  const [customPrompt, setCustomPrompt] = useState('');
  const [reportLength, setReportLength] = useState<string>('executive');
  const [generating, setGenerating] = useState(false);
  const [report, setReport] = useState('');
  const [copied, setCopied] = useState(false);
  const [exportingWord, setExportingWord] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const allowedTypesList = useMemo(
    () => REPORT_TYPES.filter((type) => allowedReportTypes.includes(type.key)),
    [allowedReportTypes],
  );

  const yearFrom = periodYears === 0 ? 1997 : currentYear - periodYears + 1;
  const yearTo = currentYear;

  const toggleType = (key: string) => {
    const next = new Set(selectedTypes);
    if (next.has(key)) {
      if (next.size > 1) next.delete(key);
    } else if (key === 'executive' || key === 'custom') {
      setSessionOverrides({
        key: sessionKey,
        selectedTypes: new Set([key]),
        periodYears,
      });
      return;
    } else {
      next.delete('executive');
      next.delete('custom');
      next.add(key);
    }
    setSessionOverrides({
      key: sessionKey,
      selectedTypes: next,
      periodYears,
    });
  };

  const handlePeriodChange = (years: number) => {
    setSessionOverrides({
      key: sessionKey,
      selectedTypes: new Set(selectedTypes),
      periodYears: years,
    });
  };

  useEffect(() => {
    if (contentRef.current && generating) {
      contentRef.current.scrollTop = contentRef.current.scrollHeight;
    }
  }, [report, generating]);

  const handleGenerate = useCallback(async () => {
    setGenerating(true);
    setReport('');
    setError(null);
    abortRef.current = new AbortController();

    try {
      const res = await fetch('/api/ai-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reportTypes: Array.from(selectedTypes),
          yearFrom,
          yearTo,
          reportLength,
          customPrompt: customPrompt.trim() || undefined,
        }),
        signal: abortRef.current.signal,
      });

      if (!res.ok) {
        const errData = (await res
          .json()
          .catch(() => ({ error: 'Error desconocido' }))) as {
          error?: string;
        };
        throw new Error(errData.error || `HTTP ${res.status}`);
      }

      const reader = res.body?.getReader();
      const decoder = new TextDecoder();
      let fullText = '';

      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = decoder.decode(value, { stream: true });
          fullText += chunk;
          setReport(fullText);
        }
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setError(
        err instanceof Error ? err.message : 'Error al generar el informe',
      );
    } finally {
      setGenerating(false);
    }
  }, [selectedTypes, yearFrom, yearTo, customPrompt, reportLength]);

  const handleStop = () => {
    abortRef.current?.abort();
    setGenerating(false);
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      if (generating) {
        abortRef.current?.abort();
        setGenerating(false);
      }
      onClose();
    }
  };

  const reportTitle = useMemo(() => {
    const selectedList = REPORT_TYPES.filter((t) => selectedTypes.has(t.key));
    if (selectedList.length === 1) return selectedList[0].label;
    if (selectedTypes.has('executive')) return 'Informe Ejecutivo General';
    return 'Informe Editorial Integrado';
  }, [selectedTypes]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(report);
      setCopied(true);
      toast.success('Informe copiado al portapapeles.');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('No se pudo copiar el texto al portapapeles.');
    }
  };

  const handleExportPDF = () => {
    const win = window.open('', '_blank');
    if (!win) return;
    win.document.write(`
      <!DOCTYPE html>
      <html lang="es"><head>
        <meta charset="utf-8" />
        <title>${reportTitle} - PubManager</title>
        <style>
          body { font-family: 'Segoe UI', system-ui, sans-serif; max-width: 800px; margin: 40px auto; padding: 0 24px; color: rgb(30, 41, 59); line-height: 1.7; font-size: 14px; }
          h1 { color: rgb(10, 72, 56); border-bottom: 2px solid rgb(0, 159, 151); padding-bottom: 8px; }
          h2 { color: rgb(0, 159, 151); border-bottom: 1px solid rgb(226, 232, 240); padding-bottom: 6px; margin-top: 28px; }
          h3 { color: rgb(30, 41, 59); margin-top: 20px; }
          table { width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 13px; font-variant-numeric: tabular-nums; }
          th { background: rgb(241, 245, 249); padding: 8px 12px; text-align: left; border-bottom: 2px solid rgb(203, 213, 225); font-weight: 700; }
          td { padding: 7px 12px; border-bottom: 1px solid rgb(226, 232, 240); }
          tr:nth-child(even) { background: rgb(248, 250, 252); }
          ul { padding-left: 24px; }
          li { margin-bottom: 4px; }
          strong { color: rgb(15, 23, 42); }
          code { background: rgb(241, 245, 249); padding: 2px 5px; border-radius: 3px; font-size: 12px; }
          .print-bar { margin-bottom: 20px; text-align: right; }
          .print-btn { padding: 8px 20px; background: rgb(0, 159, 151); color: white; border: none; border-radius: 6px; cursor: pointer; font-weight: 600; }
          .footer { margin-top: 40px; padding-top: 16px; border-top: 1px solid rgb(226, 232, 240); font-size: 11px; color: rgb(100, 116, 139); text-align: center; }
          @media print { body { margin: 20px; } .no-print { display: none; } }
        </style>
      </head><body>
        <div class="no-print print-bar">
          <button onclick="window.print()" class="print-btn">Imprimir / Guardar PDF</button>
        </div>
        ${markdownToHtml(report)}
        <div class="footer">
          Generado por PubManager AI · Universidad Simón Bolívar · ${new Date().toLocaleDateString('es-CO', { year: 'numeric', month: 'long', day: 'numeric' })}
        </div>
      </body></html>
    `);
    win.document.close();
  };

  const handleExportWord = async () => {
    if (!report) return;
    setExportingWord(true);
    try {
      const { exportReportToWord } = await import('@/lib/reportWordGenerator');
      await exportReportToWord({
        title: reportTitle,
        reportMarkdown: report,
        period:
          yearFrom === yearTo
            ? `Año ${yearTo} (en curso)`
            : `${yearFrom}–${yearTo}`,
        fileName: `${reportTitle.replace(/\s+/g, '_')}_${yearFrom === yearTo ? yearTo : `${yearFrom}-${yearTo}`}.docx`,
      });
      toast.success('Documento Word (.docx) descargado.');
    } catch (err: unknown) {
      toast.error(
        'Error al generar el archivo de Word: ' +
          (err instanceof Error ? err.message : String(err)),
      );
    } finally {
      setExportingWord(false);
    }
  };

  const hasOutputPanel = Boolean(report || generating);

  return (
    <MetrikResponsiveSheet
      open={isOpen}
      onOpenChange={handleOpenChange}
      eyebrow="GENERADOR ASISTIDO POR IA · GEMINI"
      title="Informes Ejecutivos con Inteligencia Artificial"
      description="Selecciona uno o varios módulos institucionales, define el horizonte temporal y genera un informe estructurado con cifras reales de PubManager."
      desktopClassName={
        hasOutputPanel
          ? 'max-w-6xl sm:max-w-6xl'
          : 'max-w-2xl sm:max-w-2xl'
      }
    >
      <div className="flex flex-col lg:flex-row gap-5 min-w-0">
        {/* Panel izquierdo / superior: Configuración */}
        <div
          className={cn(
            'w-full min-w-0 space-y-5',
            hasOutputPanel && 'lg:w-80 lg:shrink-0',
          )}
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                Tipo de informe
              </span>
              <span className="text-[11px] text-fg-muted">
                Selección múltiple activa
              </span>
            </div>

            {allowedTypesList.length === 0 ? (
              <EmptyState
                icon={<Sparkles aria-hidden="true" />}
                title="Sin módulos habilitados"
                description="Tu rol actual no tiene tipos de informe IA disponibles."
              />
            ) : (
              <div className="space-y-2 max-h-72 lg:max-h-80 overflow-y-auto pr-0.5">
                {allowedTypesList.map((type) => {
                  const isSelected = selectedTypes.has(type.key);
                  const isMulti =
                    type.key !== 'executive' && type.key !== 'custom';
                  const Icon = type.Icon;
                  return (
                    <button
                      key={type.key}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => toggleType(type.key)}
                      className={cn(
                        'w-full flex items-start gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors duration-fast',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        isSelected
                          ? 'border-primary bg-primary-soft/35'
                          : 'border-border bg-surface hover:bg-surface-muted/60',
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          'mt-0.5 inline-flex size-4 shrink-0 items-center justify-center border transition-colors duration-fast',
                          isMulti ? 'rounded-sm' : 'rounded-full',
                          isSelected
                            ? 'border-primary bg-primary text-white'
                            : 'border-border-strong bg-surface',
                        )}
                      >
                        {isSelected ? <Check className="size-3" /> : null}
                      </span>

                      <span
                        aria-hidden="true"
                        className={cn(
                          'mt-0.5 shrink-0',
                          isSelected ? 'text-primary' : 'text-fg-subtle',
                        )}
                      >
                        <Icon className="size-4" />
                      </span>

                      <span className="min-w-0 flex-1">
                        <span
                          className={cn(
                            'block text-xs sm:text-sm font-semibold leading-snug',
                            isSelected ? 'text-fg' : 'text-fg',
                          )}
                        >
                          {type.label}
                        </span>
                        {!hasOutputPanel ? (
                          <span className="block text-xs text-fg-muted mt-0.5 leading-relaxed">
                            {type.description}
                          </span>
                        ) : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Período */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
              <Calendar className="size-3.5" aria-hidden="true" />
              <span>Período de análisis</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PERIOD_PRESETS.map((p) => {
                const active = periodYears === p.years;
                return (
                  <Button
                    key={p.years}
                    type="button"
                    size="sm"
                    variant={active ? 'secondary' : 'outline'}
                    aria-pressed={active}
                    onClick={() => handlePeriodChange(p.years)}
                    className={cn(
                      active && 'border-primary bg-primary-soft text-fg',
                    )}
                  >
                    {p.label}
                  </Button>
                );
              })}
            </div>
            <div className="text-xs text-fg-muted tabular-nums">
              Cobertura:{' '}
              <strong className="font-semibold text-fg">
                {yearFrom === yearTo
                  ? `Año ${yearTo} (Vigencia en curso)`
                  : `${yearFrom}–${yearTo}`}
              </strong>
            </div>
          </div>

          {/* Extensión */}
          <div className="space-y-2">
            <div className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
              Extensión del informe
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {LENGTH_PRESETS.map((l) => {
                const active = reportLength === l.key;
                return (
                  <Button
                    key={l.key}
                    type="button"
                    size="sm"
                    variant={active ? 'secondary' : 'outline'}
                    aria-pressed={active}
                    title={l.desc}
                    onClick={() => setReportLength(l.key)}
                    className={cn(
                      'w-full',
                      active && 'border-primary bg-primary-soft text-fg',
                    )}
                  >
                    {l.label}
                  </Button>
                );
              })}
            </div>
            <div className="text-xs text-fg-muted">
              {LENGTH_PRESETS.find((l) => l.key === reportLength)?.desc}
            </div>
          </div>

          {/* Enfoque especial */}
          <div className="space-y-2">
            <Label
              htmlFor="ai-report-custom-prompt"
              required={selectedTypes.has('custom')}
            >
              {selectedTypes.has('custom')
                ? '¿Qué deseas analizar?'
                : 'Enfoque especial (opcional)'}
            </Label>
            <Textarea
              id="ai-report-custom-prompt"
              value={customPrompt}
              onChange={(e) => setCustomPrompt(e.target.value)}
              rows={3}
              placeholder={
                selectedTypes.has('custom')
                  ? 'Ej.: ¿Cuáles son las revistas con mayor brecha hacia Q2 y qué acciones priorizar?'
                  : 'Ej.: Comparar 2026 vs. 2025 o enfatizar coautoría y cuartiles Q1/Q2'
              }
            />
          </div>

          <Button
            type="button"
            variant={generating ? 'danger' : 'primary'}
            size="md"
            fullWidth
            disabled={
              !generating &&
              selectedTypes.has('custom') &&
              !customPrompt.trim()
            }
            leftIcon={
              generating ? (
                <X aria-hidden="true" />
              ) : (
                <Sparkles aria-hidden="true" />
              )
            }
            onClick={generating ? handleStop : handleGenerate}
          >
            {generating ? 'Detener generación' : 'Generar Informe con IA'}
          </Button>

          {error ? (
            <Alert tone="danger">
              <div>
                <AlertTitle>Error en la generación</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </div>
            </Alert>
          ) : null}
        </div>

        {/* Panel derecho / inferior: Visor streaming y acciones */}
        {hasOutputPanel ? (
          <Card className="flex-1 min-w-0 flex flex-col rounded-xl border border-border bg-surface overflow-hidden shadow-xs">
            <div className="px-4 py-3 border-b border-border bg-surface-muted/50 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <FileText
                  className="size-4 text-primary shrink-0"
                  aria-hidden="true"
                />
                <span className="text-xs sm:text-sm font-semibold text-fg truncate">
                  {REPORT_TYPES.filter((t) => selectedTypes.has(t.key))
                    .map((t) => t.label)
                    .join(' + ')}
                </span>
                {generating ? (
                  <Badge tone="primary" size="sm" dot>
                    Redactando en vivo...
                  </Badge>
                ) : null}
              </div>

              {report ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    leftIcon={
                      copied ? (
                        <Check aria-hidden="true" />
                      ) : (
                        <Copy aria-hidden="true" />
                      )
                    }
                    onClick={handleCopy}
                  >
                    {copied ? 'Copiado' : 'Copiar'}
                  </Button>
                  <MetrikNativeShareButton
                    title={`${reportTitle} — PubManager Unisimón`}
                    text={report.slice(0, 600)}
                    label="Compartir"
                    variant="outline"
                    size="sm"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    loading={exportingWord}
                    leftIcon={<FileText aria-hidden="true" />}
                    onClick={handleExportWord}
                    title="Exportar informe editable en formato Microsoft Word (.docx)"
                  >
                    {exportingWord ? 'Word...' : 'Word (.docx)'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    leftIcon={<Download aria-hidden="true" />}
                    onClick={handleExportPDF}
                  >
                    PDF
                  </Button>
                </div>
              ) : null}
            </div>

            <div
              ref={contentRef}
              className="p-4 sm:p-6 max-h-[62dvh] lg:max-h-[72dvh] overflow-y-auto min-w-0"
            >
              {generating && !report ? (
                <div className="py-12 flex flex-col items-center justify-center gap-3 text-center text-sm text-fg-muted">
                  <Spinner size="md" />
                  <span>
                    Consolidando cifras institucionales en tiempo real y
                    redactando informe ejecutivo...
                  </span>
                </div>
              ) : null}

              {report ? renderMarkdown(report) : null}

              {generating && report ? (
                <span
                  aria-hidden="true"
                  className="inline-block w-2 h-4 ml-1 align-text-bottom rounded-xs bg-primary animate-pulse"
                />
              ) : null}
            </div>
          </Card>
        ) : null}
      </div>
    </MetrikResponsiveSheet>
  );
}
