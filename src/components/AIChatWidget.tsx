'use client';

import {
  useState,
  useRef,
  useEffect,
  useCallback,
  type ChangeEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import Image from 'next/image';
import {
  BarChart3,
  BookOpen,
  Check,
  DollarSign,
  FileText,
  Globe,
  Image as ImageIcon,
  Mic,
  MicOff,
  Paperclip,
  PlusCircle,
  Search,
  Send,
  Sparkles,
  Trash2,
  Users,
  X,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import { Badge, Button, Spinner, cn } from '@/components/ui/metrik-patterns';

type AuthorEntry = string | { name?: string; role?: string };

interface PendingActionArgs {
  title?: string;
  subtitle?: string;
  authors?: AuthorEntry[];
  isbn_print?: string;
  isbn_digital?: string;
  editorial?: string;
  year_published?: string | number;
  page_count?: string | number;
  book_type?: string;
  doi?: string;
  format?: string;
  notes?: string;
  book_title?: string;
  page_start?: string | number;
  page_end?: string | number;
  description?: string;
  amount?: number;
  category?: string;
  date?: string;
  vendor?: string;
  [key: string]: unknown;
}

interface Attachment {
  type: 'image' | 'audio';
  mimeType: string;
  data: string;
  preview?: string;
  name?: string;
}

interface PendingAction {
  action: string;
  args: PendingActionArgs;
  status: 'pending' | 'confirmed' | 'rejected';
}

interface ActionResult {
  success: boolean;
  message?: string;
  error?: string;
  book_id?: string;
  title?: string;
  autores_registrados?: string[];
  url?: string;
}

interface WebSource {
  title: string;
  url: string;
}

interface Message {
  role: 'user' | 'assistant';
  content: string;
  attachments?: Attachment[];
  sources?: WebSource[];
  pendingAction?: PendingAction | null;
  actionResult?: ActionResult | null;
  timestamp: Date;
}

interface SavedMessage extends Omit<Message, 'timestamp'> {
  timestamp: string;
}

interface AiChatApiResponse {
  error?: string;
  response?: string;
  sources?: WebSource[];
  pendingAction?: {
    action: string;
    args: PendingActionArgs;
  } | null;
  actionResult?: ActionResult | null;
}

interface QuickPromptItem {
  icon: LucideIcon;
  label: string;
  prompt: string;
}

const QUICK_PROMPTS: QuickPromptItem[] = [
  {
    icon: FileText,
    label: 'Certificados en firma',
    prompt: '¿Cuántos certificados tenemos pendientes o en bandeja de firma y cuáles son los más recientes?',
  },
  {
    icon: BarChart3,
    label: 'Revistas + Dimensions',
    prompt: 'Muéstrame el estado de nuestras 5 revistas en Scopus, Publindex, Google Scholar y su FCR/Altmetric en Dimensions AI.',
  },
  {
    icon: Globe,
    label: 'Scopus y Top ODS',
    prompt: '¿Cuántos artículos Scopus tenemos en 2026 por cuartil y cuáles son los principales ODS?',
  },
  {
    icon: Search,
    label: 'Auditoría APC y AF-ID',
    prompt: 'Dame el resumen de pagos APC ejecutados, Watchlist en Dimensions AI y casos pendientes de recuperación AF-ID Scopus.',
  },
  {
    icon: DollarSign,
    label: 'Ejecución DataWave',
    prompt: '¿Cómo va la ejecución presupuestal 2026 y las últimas órdenes de compra en DataWave?',
  },
  {
    icon: Users,
    label: 'Pulso general 360°',
    prompt: 'Dame un pulso ejecutivo general de libros, capítulos, revistas, Scopus, certificados y tareas pendientes.',
  },
];

const ACTION_META: Record<
  string,
  { icon: LucideIcon; label: string; borderClass: string; iconClass: string }
> = {
  create_book: {
    icon: BookOpen,
    label: 'Registrar Libro',
    borderClass: 'border-l-primary',
    iconClass: 'text-primary',
  },
  create_chapter: {
    icon: FileText,
    label: 'Registrar Capítulo',
    borderClass: 'border-l-info',
    iconClass: 'text-info',
  },
};

function formatAuthors(authors: AuthorEntry[] | undefined): string {
  if (!Array.isArray(authors) || authors.length === 0) return '';
  return authors
    .map((entry) => {
      if (typeof entry === 'string') return entry;
      if (entry && typeof entry === 'object') {
        const name = entry.name || '';
        return entry.role ? `${name} (${entry.role})` : name;
      }
      return '';
    })
    .filter(Boolean)
    .join(', ');
}

function renderMarkdown(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.*?)\*/g, '<em>$1</em>')
    .replace(/`(.*?)`/g, '<code>$1</code>')
    .replace(/\n/g, '<br/>');
}

function formatMessageTime(date: Date): string {
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' });
}

function ActionFieldRow({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string | number;
  mono?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1 text-xs border-b border-border/60 last:border-b-0">
      <span className="font-mono text-[10.5px] uppercase tracking-wider text-fg-subtle shrink-0">
        {label}
      </span>
      <span
        className={cn(
          'font-medium text-fg text-right break-words min-w-0',
          mono && 'font-mono tabular-nums',
        )}
      >
        {value}
      </span>
    </div>
  );
}

export default function AIChatWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [pendingAttachments, setPendingAttachments] = useState<Attachment[]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [showPulse, setShowPulse] = useState(true);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingSecondsRef = useRef<number>(0);

  const handleOpenChat = useCallback(() => {
    setIsOpen(true);
    setShowPulse(false);
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  // Load saved history asynchronously after mount
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = localStorage.getItem('pubmanager-chat-history');
        if (!saved) return;
        const parsed = JSON.parse(saved) as SavedMessage[];
        if (!Array.isArray(parsed)) return;
        setMessages(
          parsed.map((m) => ({
            ...m,
            timestamp: new Date(m.timestamp),
            pendingAction: m.pendingAction
              ? {
                  ...m.pendingAction,
                  status:
                    m.pendingAction.status === 'pending'
                      ? 'rejected'
                      : m.pendingAction.status,
                }
              : null,
          })),
        );
      } catch {
        // ignore invalid storage payload
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  // Persist history
  useEffect(() => {
    if (messages.length === 0) return;
    try {
      const toSave = messages.slice(-50).map((m) => ({
        ...m,
        attachments: m.attachments?.map((a) => ({
          ...a,
          data: '',
          preview: a.type === 'image' ? a.preview : '',
        })),
      }));
      localStorage.setItem('pubmanager-chat-history', JSON.stringify(toSave));
    } catch {
      // ignore storage quota limits
    }
  }, [messages]);

  // Cleanup active recorder on unmount
  useEffect(() => {
    return () => {
      if (recordingIntervalRef.current) {
        clearInterval(recordingIntervalRef.current);
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const sendMessage = useCallback(
    async (overrideContent?: string) => {
      const content = overrideContent || input.trim();
      if (!content && pendingAttachments.length === 0) return;

      const userMessage: Message = {
        role: 'user',
        content: content || (pendingAttachments.length > 0 ? '(archivo adjunto)' : ''),
        attachments: pendingAttachments.length > 0 ? [...pendingAttachments] : undefined,
        timestamp: new Date(),
      };

      setMessages((prev) => [...prev, userMessage]);
      setInput('');
      setPendingAttachments([]);
      setLoading(true);

      try {
        const history = [...messages.slice(-10), userMessage].map((m) => ({
          role: m.role,
          content: m.content,
        }));

        const res = await fetch('/api/ai-chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messages: history,
            attachments: userMessage.attachments?.map((a) => ({
              type: a.type,
              mimeType: a.mimeType,
              data: a.data,
            })),
          }),
        });

        const data = (await res.json()) as AiChatApiResponse;

        if (data.error) {
          setMessages((prev) => [
            ...prev,
            {
              role: 'assistant',
              content: `**Error:** ${data.error}`,
              timestamp: new Date(),
            },
          ]);
        } else {
          setMessages((prev) => [
            ...prev,
            {
              role: 'assistant',
              content: data.response || '',
              sources: data.sources,
              pendingAction: data.pendingAction
                ? { ...data.pendingAction, status: 'pending' }
                : null,
              timestamp: new Date(),
            },
          ]);
        }
      } catch (err: unknown) {
        const errMessage = err instanceof Error ? err.message : 'Fallo de red';
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: `**Error de conexión:** ${errMessage}`,
            timestamp: new Date(),
          },
        ]);
      }

      setLoading(false);
    },
    [input, messages, pendingAttachments],
  );

  const handleActionConfirm = useCallback(
    async (msgIndex: number) => {
      const msg = messages[msgIndex];
      if (!msg?.pendingAction) return;

      const targetAction = msg.pendingAction;
      setMessages((prev) =>
        prev.map((m, i) =>
          i === msgIndex && m.pendingAction
            ? { ...m, pendingAction: { ...m.pendingAction, status: 'confirmed' } }
            : m,
        ),
      );
      setLoading(true);

      try {
        const res = await fetch('/api/ai-chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messages: [{ role: 'user', content: 'confirm' }],
            confirmAction: targetAction,
          }),
        });

        const data = (await res.json()) as AiChatApiResponse;

        setMessages((prev) => {
          const updated = [...prev];
          const current = updated[msgIndex];
          if (current?.pendingAction) {
            updated[msgIndex] = {
              ...current,
              pendingAction: { ...current.pendingAction, status: 'confirmed' },
            };
          }
          updated.push({
            role: 'assistant',
            content: data.actionResult?.success
              ? `**Registro completado.** ${data.actionResult.message || 'Registro creado exitosamente.'}${
                  data.actionResult.autores_registrados?.length
                    ? '\n\n**Autores registrados:**\n' +
                      data.actionResult.autores_registrados.join('\n')
                    : ''
                }`
              : `**Error:** ${data.actionResult?.error || 'No se pudo crear el registro.'}`,
            actionResult: data.actionResult ?? null,
            timestamp: new Date(),
          });
          return updated;
        });
      } catch (err: unknown) {
        const errMessage = err instanceof Error ? err.message : 'Fallo de red';
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: `**Error al confirmar:** ${errMessage}`,
            timestamp: new Date(),
          },
        ]);
      }

      setLoading(false);
    },
    [messages],
  );

  const handleActionReject = useCallback((msgIndex: number) => {
    setMessages((prev) => [
      ...prev.map((m, i) =>
        i === msgIndex && m.pendingAction
          ? { ...m, pendingAction: { ...m.pendingAction, status: 'rejected' as const } }
          : m,
      ),
      {
        role: 'assistant',
        content:
          'Operación cancelada. Los datos **no** fueron guardados. ¿Deseas hacer alguna corrección?',
        timestamp: new Date(),
      },
    ]);
  }, []);

  const handleFileSelect = useCallback((e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    Array.from(files).forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        const rawResult = typeof reader.result === 'string' ? reader.result : '';
        const base64 = rawResult.split(',')[1] || '';
        const isImage = file.type.startsWith('image/');
        if (base64 && (isImage || file.type.startsWith('audio/'))) {
          setPendingAttachments((prev) => [
            ...prev,
            {
              type: isImage ? 'image' : 'audio',
              mimeType: file.type,
              data: base64,
              preview: isImage ? rawResult : undefined,
              name: file.name,
            },
          ]);
        }
      };
      reader.readAsDataURL(file);
    });
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, []);

  const startRecording = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream, { mimeType: 'audio/webm' });
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];
      recordingSecondsRef.current = 0;

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      mediaRecorder.onstop = () => {
        const recordedDuration = recordingSecondsRef.current;
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.onload = () => {
          const rawResult = typeof reader.result === 'string' ? reader.result : '';
          const base64 = rawResult.split(',')[1] || '';
          if (base64) {
            setPendingAttachments((prev) => [
              ...prev,
              {
                type: 'audio',
                mimeType: 'audio/webm',
                data: base64,
                name: `Nota de voz (${recordedDuration}s)`,
              },
            ]);
          }
        };
        reader.readAsDataURL(audioBlob);
        stream.getTracks().forEach((t) => t.stop());
      };

      mediaRecorder.start();
      setIsRecording(true);
      setRecordingTime(0);
      recordingIntervalRef.current = setInterval(() => {
        recordingSecondsRef.current += 1;
        setRecordingTime(recordingSecondsRef.current);
      }, 1000);
    } catch (err: unknown) {
      console.error('Mic error:', err);
    }
  }, []);

  const stopRecording = useCallback(() => {
    mediaRecorderRef.current?.stop();
    setIsRecording(false);
    if (recordingIntervalRef.current) {
      clearInterval(recordingIntervalRef.current);
      recordingIntervalRef.current = null;
    }
  }, []);

  const clearHistory = useCallback(() => {
    setMessages([]);
    localStorage.removeItem('pubmanager-chat-history');
  }, []);

  const removeAttachment = useCallback((idx: number) => {
    setPendingAttachments((prev) => prev.filter((_, i) => i !== idx));
  }, []);

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  };

  const renderActionCard = (action: PendingAction, msgIndex: number) => {
    const meta = ACTION_META[action.action] ?? {
      icon: FileText,
      label: action.action,
      borderClass: 'border-l-border-strong',
      iconClass: 'text-fg-muted',
    };
    const IconComponent = meta.icon;
    const args = action.args || {};
    const formattedAuthors = formatAuthors(args.authors);

    return (
      <div
        className={cn(
          'mt-1.5 rounded-lg border border-border border-l-4 bg-surface p-3 shadow-xs space-y-2.5',
          meta.borderClass,
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 min-w-0">
            <IconComponent
              className={cn('size-4 shrink-0', meta.iconClass)}
              aria-hidden="true"
            />
            <span className="font-display text-xs font-semibold text-fg truncate">
              {meta.label}
            </span>
          </div>
          {action.status === 'confirmed' ? (
            <Badge tone="success" size="sm">
              Confirmado
            </Badge>
          ) : null}
          {action.status === 'rejected' ? (
            <Badge tone="danger" size="sm">
              Cancelado
            </Badge>
          ) : null}
        </div>

        <div className="rounded-md bg-bg/70 px-2.5 py-1.5">
          {action.action === 'create_book' ? (
            <>
              {args.title ? <ActionFieldRow label="Título" value={args.title} /> : null}
              {args.subtitle ? (
                <ActionFieldRow label="Subtítulo" value={args.subtitle} />
              ) : null}
              {formattedAuthors ? (
                <ActionFieldRow label="Autores" value={formattedAuthors} />
              ) : null}
              {args.isbn_print ? (
                <ActionFieldRow label="ISBN impreso" value={args.isbn_print} mono />
              ) : null}
              {args.isbn_digital ? (
                <ActionFieldRow label="ISBN digital" value={args.isbn_digital} mono />
              ) : null}
              {args.editorial ? (
                <ActionFieldRow label="Editorial" value={args.editorial} />
              ) : null}
              {args.year_published !== undefined && args.year_published !== '' ? (
                <ActionFieldRow label="Año" value={args.year_published} mono />
              ) : null}
              {args.page_count !== undefined && args.page_count !== '' ? (
                <ActionFieldRow label="Páginas" value={args.page_count} mono />
              ) : null}
              {args.book_type ? (
                <ActionFieldRow label="Tipo" value={args.book_type} />
              ) : null}
              {args.doi ? <ActionFieldRow label="DOI" value={args.doi} mono /> : null}
              {args.format ? (
                <ActionFieldRow label="Formato" value={args.format} />
              ) : null}
              {args.notes ? <ActionFieldRow label="Notas" value={args.notes} /> : null}
            </>
          ) : null}

          {action.action === 'create_chapter' ? (
            <>
              {args.title ? <ActionFieldRow label="Capítulo" value={args.title} /> : null}
              {args.book_title ? (
                <ActionFieldRow label="Libro" value={args.book_title} />
              ) : null}
              {formattedAuthors ? (
                <ActionFieldRow label="Autores" value={formattedAuthors} />
              ) : null}
              {args.page_start !== undefined && args.page_start !== '' ? (
                <ActionFieldRow
                  label="Páginas"
                  value={`${args.page_start}–${args.page_end ?? ''}`}
                  mono
                />
              ) : null}
            </>
          ) : null}

          {action.action === 'create_expense' ? (
            <>
              {args.description ? (
                <ActionFieldRow label="Descripción" value={args.description} />
              ) : null}
              {typeof args.amount === 'number' ? (
                <ActionFieldRow
                  label="Monto"
                  value={`$${args.amount.toLocaleString('es-CO')}`}
                  mono
                />
              ) : null}
              {args.category ? (
                <ActionFieldRow label="Categoría" value={args.category} />
              ) : null}
              {args.date ? <ActionFieldRow label="Fecha" value={args.date} mono /> : null}
              {args.vendor ? (
                <ActionFieldRow label="Proveedor" value={args.vendor} />
              ) : null}
            </>
          ) : null}
        </div>

        {action.status === 'pending' ? (
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => void handleActionConfirm(msgIndex)}
              disabled={loading}
              leftIcon={<Check className="size-3.5" aria-hidden="true" />}
              className="flex-1"
            >
              Confirmar y guardar
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleActionReject(msgIndex)}
              disabled={loading}
              leftIcon={<XCircle className="size-3.5" aria-hidden="true" />}
            >
              Cancelar
            </Button>
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <div className="metrik-scope print:hidden">
      {!isOpen ? (
        <button
          type="button"
          onClick={handleOpenChat}
          aria-label="Abrir asistente IA"
          title="Asistente IA SIGED"
          className="fixed right-4 sm:right-6 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] sm:bottom-6 z-40 bg-primary hover:bg-primary-hover text-primary-fg rounded-full size-12 sm:size-13 shadow-md flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <Sparkles className="size-5 sm:size-6" aria-hidden="true" />
          {showPulse ? (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -inset-1 rounded-full border-2 border-primary/50 animate-ping opacity-40"
            />
          ) : null}
        </button>
      ) : null}

      {isOpen ? (
        <section
          aria-label="Asistente IA SIGED"
          className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] sm:inset-x-auto sm:right-6 sm:bottom-6 z-50 sm:w-[26rem] h-[min(35rem,calc(100dvh-6.5rem))] sm:h-[min(38rem,calc(100dvh-3rem))] bg-surface border border-border rounded-xl shadow-lg flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="px-4 py-3 border-b border-border bg-surface flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="size-9 rounded-lg bg-primary-soft text-primary flex items-center justify-center shrink-0">
                <Sparkles className="size-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-sm font-semibold text-fg truncate">
                  Copiloto SIGED · Jefatura
                </h2>
                <div className="flex items-center gap-1.5 text-[11px] text-fg-muted">
                  <span
                    aria-hidden="true"
                    className="size-1.5 rounded-full bg-success shrink-0"
                  />
                  <span className="truncate">Gemini 2.5 · Datos 360° en vivo</span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={clearHistory}
                aria-label="Limpiar historial"
                title="Limpiar historial"
                className="size-8 text-fg-muted hover:text-danger"
              >
                <Trash2 className="size-4" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setIsOpen(false)}
                aria-label="Cerrar asistente IA"
                className="size-8 text-fg-muted hover:text-fg"
              >
                <X className="size-4" aria-hidden="true" />
              </Button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3 bg-bg/60">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-2 py-4">
                <div className="size-11 rounded-xl bg-primary-soft text-primary flex items-center justify-center mb-3">
                  <Sparkles className="size-5" aria-hidden="true" />
                </div>
                <h3 className="font-display text-base font-semibold text-fg">
                  Copiloto Ejecutivo 360°
                </h3>
                <p className="text-xs text-fg-muted leading-relaxed mt-1 max-w-xs">
                  Exclusivo para Jefatura de Publicaciones: consulta en vivo certificados,
                  Scopus/ODS, Dimensions AI, ficha 360° de docentes, auditoría APC/AF-ID y
                  presupuesto DataWave.
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-1.5">
                  {QUICK_PROMPTS.map((p) => {
                    const PromptIcon = p.icon;
                    return (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => void sendMessage(p.prompt)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface hover:border-primary/50 hover:bg-primary-soft/35 px-3 py-1.5 text-xs font-medium text-fg transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <PromptIcon
                          className="size-3.5 text-primary shrink-0"
                          aria-hidden="true"
                        />
                        <span>{p.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {messages.map((msg, i) => {
              const isUser = msg.role === 'user';
              const imageAttachments =
                msg.attachments?.filter((a) => a.type === 'image' && Boolean(a.preview)) ??
                [];
              const audioAttachments =
                msg.attachments?.filter((a) => a.type === 'audio') ?? [];

              return (
                <div
                  key={i}
                  className={cn(
                    'flex gap-2 max-w-[90%]',
                    isUser ? 'ml-auto flex-row-reverse' : 'mr-auto',
                  )}
                >
                  {!isUser ? (
                    <div className="size-7 rounded-lg bg-primary-soft text-primary flex items-center justify-center shrink-0 mt-0.5">
                      <Sparkles className="size-3.5" aria-hidden="true" />
                    </div>
                  ) : null}

                  <div
                    className={cn(
                      'min-w-0 flex flex-col gap-1.5',
                      isUser ? 'items-end' : 'items-start',
                    )}
                  >
                    {imageAttachments.map((att, j) => (
                      <Image
                        key={j}
                        src={att.preview || ''}
                        alt={att.name || 'Imagen adjunta'}
                        width={192}
                        height={144}
                        unoptimized
                        className="max-w-48 max-h-36 w-auto h-auto rounded-lg object-cover border border-border"
                      />
                    ))}

                    {audioAttachments.map((att, j) => (
                      <div
                        key={j}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-fg-muted"
                      >
                        <Mic
                          className="size-3.5 text-primary shrink-0"
                          aria-hidden="true"
                        />
                        <span>{att.name || 'Nota de voz'}</span>
                      </div>
                    ))}

                    {msg.content ? (
                      <div
                        className={cn(
                          'rounded-2xl px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed break-words',
                          isUser
                            ? 'bg-primary text-primary-fg rounded-br-sm'
                            : 'bg-surface border border-border text-fg rounded-bl-sm shadow-xs [&_strong]:font-semibold [&_code]:font-mono [&_code]:text-[11.5px] [&_code]:bg-surface-muted [&_code]:px-1 [&_code]:py-0.5 [&_code]:rounded-sm',
                        )}
                        dangerouslySetInnerHTML={{ __html: renderMarkdown(msg.content) }}
                      />
                    ) : null}

                    {msg.pendingAction ? renderActionCard(msg.pendingAction, i) : null}

                    {msg.sources && msg.sources.length > 0 ? (
                      <div className="w-full rounded-lg border border-info/30 bg-info-soft/40 px-3 py-2 space-y-1">
                        <div className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-info-fg">
                          <Globe className="size-3 shrink-0" aria-hidden="true" />
                          <span>Fuentes web</span>
                        </div>
                        <div className="space-y-0.5">
                          {msg.sources.map((s, j) => (
                            <a
                              key={j}
                              href={s.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="block text-[11px] text-info hover:underline truncate"
                            >
                              {s.title || s.url}
                            </a>
                          ))}
                        </div>
                      </div>
                    ) : null}

                    <span className="px-1 font-mono text-[10px] text-fg-subtle tabular-nums">
                      {formatMessageTime(msg.timestamp)}
                    </span>
                  </div>
                </div>
              );
            })}

            {loading ? (
              <div className="flex gap-2 max-w-[90%] mr-auto">
                <div className="size-7 rounded-lg bg-primary-soft text-primary flex items-center justify-center shrink-0 mt-0.5">
                  <Sparkles className="size-3.5" aria-hidden="true" />
                </div>
                <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-sm border border-border bg-surface px-3.5 py-2.5 shadow-xs">
                  <Spinner size="sm" label="Generando respuesta" />
                  <span className="text-xs text-fg-muted">Analizando...</span>
                </div>
              </div>
            ) : null}

            <div ref={messagesEndRef} />
          </div>

          {/* Pending Attachments */}
          {pendingAttachments.length > 0 ? (
            <div className="px-3 py-2 border-t border-border bg-surface-muted/40 flex items-center gap-2 overflow-x-auto shrink-0">
              {pendingAttachments.map((att, i) => (
                <div
                  key={i}
                  className="relative size-13 rounded-lg border border-primary/60 bg-surface overflow-hidden shrink-0"
                >
                  {att.type === 'image' && att.preview ? (
                    <Image
                      src={att.preview}
                      alt={att.name || 'Vista previa'}
                      width={52}
                      height={52}
                      unoptimized
                      className="size-full object-cover"
                    />
                  ) : (
                    <div className="size-full flex items-center justify-center bg-surface-muted text-primary">
                      <Mic className="size-4" aria-hidden="true" />
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => removeAttachment(i)}
                    aria-label="Quitar adjunto"
                    className="absolute top-0.5 right-0.5 size-4 rounded-full bg-danger text-primary-fg flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <X className="size-2.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          ) : null}

          {/* Input */}
          <div className="p-3 border-t border-border bg-surface shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,audio/*"
              multiple
              onChange={handleFileSelect}
              className="hidden"
            />
            <div className="flex items-end gap-1.5 rounded-xl border border-border bg-bg px-2 py-1.5 focus-within:border-primary focus-within:ring-2 focus-within:ring-ring/20 transition-colors duration-fast">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => fileInputRef.current?.click()}
                aria-label="Adjuntar imagen o audio"
                title="Adjuntar imagen o audio"
                className="size-8 text-fg-muted hover:text-fg shrink-0"
              >
                <Paperclip className="size-4" aria-hidden="true" />
              </Button>

              <button
                type="button"
                onClick={isRecording ? stopRecording : () => void startRecording()}
                aria-label={isRecording ? 'Detener grabación' : 'Grabar nota de voz'}
                title={isRecording ? 'Detener grabación' : 'Grabar nota de voz'}
                className={cn(
                  'inline-flex h-8 items-center justify-center gap-1 rounded-md px-2 text-xs font-medium transition-colors duration-fast shrink-0',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  isRecording
                    ? 'bg-danger-soft text-danger font-semibold'
                    : 'text-fg-muted hover:bg-surface-muted hover:text-fg',
                )}
              >
                {isRecording ? (
                  <>
                    <MicOff className="size-4 shrink-0" aria-hidden="true" />
                    <span className="font-mono tabular-nums">{recordingTime}s</span>
                  </>
                ) : (
                  <Mic className="size-4 shrink-0" aria-hidden="true" />
                )}
              </button>

              <textarea
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={
                  isRecording ? 'Grabando nota de voz...' : 'Pregunta algo o adjunta una imagen...'
                }
                aria-label="Mensaje para el asistente IA"
                rows={1}
                disabled={loading || isRecording}
                className="flex-1 min-w-0 max-h-24 bg-transparent border-0 outline-none resize-none py-1.5 px-1 text-sm text-fg placeholder:text-fg-subtle disabled:opacity-60"
              />

              <Button
                type="button"
                variant="primary"
                size="icon"
                onClick={() => void sendMessage()}
                disabled={loading || (!input.trim() && pendingAttachments.length === 0)}
                aria-label="Enviar mensaje"
                className="size-8 shrink-0"
              >
                <Send className="size-4" aria-hidden="true" />
              </Button>
            </div>

            <div className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[10.5px] text-fg-subtle">
              <span className="inline-flex items-center gap-1">
                <BarChart3 className="size-3" aria-hidden="true" />
                <span>Datos</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <ImageIcon className="size-3" aria-hidden="true" />
                <span>Imágenes</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <Mic className="size-3" aria-hidden="true" />
                <span>Audio</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <Globe className="size-3" aria-hidden="true" />
                <span>Google</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <PlusCircle className="size-3" aria-hidden="true" />
                <span>Crear registros</span>
              </span>
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
