'use client';

import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Activity,
  Archive,
  ArrowUpRight,
  BarChart3,
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Download,
  ExternalLink,
  Eye,
  GraduationCap,
  Handshake,
  Lock,
  Phone,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { isOwnMentoringOnlyRole } from '@/lib/roleAccessMatrix';
import {
  PUBLICACIONES_TEAM_MASTER,
  resolveCanonicalTeamMember,
  type CanonicalTeamMember,
} from '@/lib/unisimonTeamMaster';
import {
  OFFICIAL_UNISIMON_FACULTIES,
  normalizeUnisimonFaculty,
} from '@/lib/unisimonFaculties';
import { readInitialUrlParam, syncParamsToUrl } from '@/lib/useUrlSyncedState';
import { logExportDownload } from '@/lib/exportAuditClient';
import { downloadStyledInstitutionalWorkbook } from '@/lib/institutionalExcelStyler';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  Input,
  Label,
  METRIK_CHART_AXIS_TICK,
  METRIK_CHART_COLORS,
  METRIK_CHART_TOOLTIP_STYLE,
  MetrikActiveFilterBar,
  MetrikChipFilterBar,
  MetrikCrossFilterCard,
  MetrikErrorState,
  MetrikKpiStrip,
  MetrikLoadingState,
  MetrikNativeShareButton,
  MetrikPageHeader,
  MetrikPageShell,
  MetrikResponsiveSheet,
  MetrikScrollableTabsList,
  MetrikSectionCard,
  MetrikSegmentedBar,
  MetrikShareViewButton,
  Progress,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tabs,
  TabsContent,
  TabsTrigger,
  Textarea,
  cn,
  toast,
  type MetrikBadgeTone,
  type MetrikChipFilterItem,
  type MetrikCrossFilterRow,
  type MetrikKpiItem,
  type MetrikSegmentItem,
  type MetrikSegmentTone,
} from '@/components/ui/metrik-patterns';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';

/* ─── Tipos de dominio ───────────────────────────────────────────────────── */

interface MentoringSession {
  id: string;
  session_date: string;
  action: string;
  contact_method: string | null;
  mentor_name: string;
  mentor_staff_id?: string | null;
  created_by?: string | null;
  researcher_name: string | null;
  researcher_email: string | null;
  researcher_faculty: string | null;
  researcher_category: string | null;
  researcher_projected_category: string | null;
  researcher_link: string | null;
  researcher_role: string | null;
  researcher_program: string | null;
  group_name: string | null;
  group_code: string | null;
  group_category: string | null;
  platform_status: string | null;
  observations: string | null;
  created_at: string;
}

interface Researcher {
  id: string;
  doc_id: string | null;
  name: string;
  email: string | null;
  role: string | null;
  campus: string | null;
  program: string | null;
  faculty: string | null;
  category_2024: string | null;
  projected_category: string | null;
}

interface ResearchGroup {
  id: string;
  code: string;
  name: string;
  category_2024: string | null;
  mentor_name: string | null;
  member_count: number;
}

interface ScientiGroupMeta {
  leaderName: string;
  gruplacUrl: string | null;
}

interface StatusBannerMessage {
  tone: 'info' | 'success' | 'warning' | 'danger';
  title: string;
  description: string;
}

type MentoriasTab = 'dashboard' | 'registro' | 'investigadores' | 'grupos';

/* ─── Constantes de dominio (CERO colores quemados) ──────────────────────── */

const ALLOWED_TABS: readonly MentoriasTab[] = [
  'dashboard',
  'registro',
  'investigadores',
  'grupos',
];

const ACTIONS = [
  'Mentoría completada',
  'Invitación enviada',
  'Mentoría agendada',
  'Cierre',
] as const;

const CONTACT_METHODS = [
  'Llamada',
  'Correo',
  'WhatsApp',
  'Teams',
  'Presencial',
] as const;

const PLATFORM_STATUSES = [
  'Sí',
  'No aplica',
  'Pendiente',
  'No permitido por el sistema',
] as const;

const RESEARCHER_LINKS = [
  'Grupo asignado',
  'Otro grupo',
  'Sin grupo',
] as const;

const EMPTY_SENTINEL = '__EMPTY__';
const NONE_SENTINEL = '__NONE__';
const TABLE_PAGE_SIZE = 20;

function normMentorText(raw?: string | null): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function doesSessionBelongToOwnMentor(
  session: MentoringSession,
  member: CanonicalTeamMember | null,
  fallbackFullName?: string | null,
): boolean {
  if (member?.id && session.mentor_staff_id && session.mentor_staff_id === member.id) {
    return true;
  }
  const rawSessionMentor = String(session.mentor_name || '').trim();
  if (!rawSessionMentor) return false;

  if (member) {
    const resolvedSessionMember = resolveCanonicalTeamMember(rawSessionMentor);
    if (resolvedSessionMember && resolvedSessionMember.id === member.id) {
      return true;
    }
  }

  const normSession = normMentorText(rawSessionMentor);
  const candidates = new Set<string>();
  if (member) {
    candidates.add(normMentorText(member.canonicalName));
    candidates.add(normMentorText(member.shortName));
    for (const alias of member.aliases) {
      candidates.add(normMentorText(alias));
    }
  }
  if (fallbackFullName) {
    candidates.add(normMentorText(fallbackFullName));
  }
  candidates.delete('');

  for (const cand of candidates) {
    if (normSession === cand || (cand.length >= 6 && normSession.includes(cand))) {
      return true;
    }
  }
  return false;
}

/* ─── Funciones auxiliares puras ─────────────────────────────────────────── */

function parseDocenteRequestObservations(obs: string | null): {
  isDocenteRequest: boolean;
  topic: string | null;
  researcherNotes: string;
  mentorNotes: string;
} {
  const raw = (obs || '').trim();
  if (!raw) {
    return { isDocenteRequest: false, topic: null, researcherNotes: '', mentorNotes: '' };
  }
  const parts = raw.split(/\n*\[Bitácora Mentor\]:\s*/i);
  const head = parts[0] || '';
  const mentorNotes = parts.slice(1).join('\n').trim();
  const m = head.match(/^\[Solicitud Docente\s*[—-]\s*Tema:\s*([^\]]+)\]\s*([\s\S]*)$/i);
  if (m) {
    return {
      isDocenteRequest: true,
      topic: m[1].trim(),
      researcherNotes: (m[2] || '').trim(),
      mentorNotes,
    };
  }
  return { isDocenteRequest: false, topic: null, researcherNotes: head, mentorNotes };
}

function resolveSessionFaculty(s: MentoringSession): string {
  if (!s.researcher_faculty) return 'Sin facultad';
  return normalizeUnisimonFaculty(s.researcher_faculty, s.researcher_program, {
    fallback: s.researcher_faculty,
  });
}

function resolvePlatformKey(s: MentoringSession): string {
  const val = (s.platform_status || '').trim();
  return val ? val : EMPTY_SENTINEL;
}

function formatPlatformLabel(key: string): string {
  return key === EMPTY_SENTINEL || !key ? 'Sin registro' : key;
}

function resolveContactKey(s: MentoringSession): string {
  const val = (s.contact_method || '').trim();
  return val ? val : EMPTY_SENTINEL;
}

function formatContactLabel(key: string): string {
  return key === EMPTY_SENTINEL || !key ? 'Sin medio registrado' : key;
}

function resolveLinkKey(s: MentoringSession): string {
  const val = (s.researcher_link || '').trim();
  return val ? val : EMPTY_SENTINEL;
}

function formatLinkLabel(key: string): string {
  return key === EMPTY_SENTINEL || !key ? 'Sin vínculo especificado' : key;
}

function formatSessionDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const parsed = new Date(`${dateStr}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('es-CO');
}

function shortenLabel(text: string, maxLen = 16): string {
  const clean = text.trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

function resolveActionBadgeTone(action: string): MetrikBadgeTone {
  if (action === 'Mentoría completada') return 'success';
  if (action === 'Mentoría agendada') return 'warning';
  if (action === 'Invitación enviada') return 'info';
  if (action === 'Cierre') return 'neutral';
  return 'neutral';
}

function resolveActionSegmentTone(action: string): MetrikSegmentTone {
  if (action === 'Mentoría completada') return 'success';
  if (action === 'Mentoría agendada') return 'warning';
  if (action === 'Invitación enviada') return 'info';
  if (action === 'Cierre') return 'neutral';
  return 'primary';
}

function resolvePlatformBadgeTone(status: string | null | undefined): MetrikBadgeTone {
  const clean = (status || '').trim();
  if (clean === 'Sí') return 'success';
  if (clean === 'Pendiente') return 'warning';
  if (clean === 'No permitido por el sistema') return 'danger';
  if (clean === 'No aplica') return 'neutral';
  return 'neutral';
}

function resolvePlatformSegmentTone(key: string): MetrikSegmentTone {
  if (key === 'Sí') return 'primary';
  if (key === 'Pendiente') return 'warning';
  if (key === 'No permitido por el sistema') return 'danger';
  if (key === 'No aplica') return 'neutral';
  return 'info';
}

function resolveContactSegmentTone(key: string): MetrikSegmentTone {
  if (key === 'Presencial') return 'success';
  if (key === 'Teams') return 'info';
  if (key === 'WhatsApp') return 'primary';
  if (key === 'Llamada') return 'warning';
  if (key === 'Correo') return 'danger';
  return 'neutral';
}

function resolveLinkSegmentTone(key: string): MetrikSegmentTone {
  if (key === 'Grupo asignado') return 'primary';
  if (key === 'Sin grupo') return 'warning';
  if (key === 'Otro grupo') return 'danger';
  return 'neutral';
}

function resolveResearcherCategoryTone(category: string | null | undefined): MetrikBadgeTone {
  const clean = (category || '').toLowerCase();
  if (clean.includes('emérito') || clean.includes('emerito') || clean.includes('senior')) {
    return 'success';
  }
  if (clean.includes('asociado')) return 'info';
  if (clean.includes('junior')) return 'warning';
  return 'neutral';
}

function resolveGroupCategoryTone(category: string | null | undefined): MetrikBadgeTone {
  const clean = (category || '').trim().toUpperCase();
  if (clean === 'A1') return 'success';
  if (clean === 'A') return 'info';
  if (clean === 'B') return 'primary';
  if (clean === 'C') return 'warning';
  if (clean === 'RECONOCIDO') return 'accent';
  return 'neutral';
}

/* ─── Página Raíz con Suspense ───────────────────────────────────────────── */

export default function MentoriasPage() {
  return (
    <Suspense
      fallback={
        <MetrikPageShell>
          <MetrikLoadingState kpiCount={5} rows={6} />
        </MetrikPageShell>
      }
    >
      <MentoriasPageContent />
    </Suspense>
  );
}

/* ─── Contenido Principal ────────────────────────────────────────────────── */

function MentoriasPageContent() {
  const { profile, hasAccess, isReadOnly } = useAuth();
  const searchParams = useSearchParams();

  /* Estado sincronizado con URL (?tab=...&fac=...&mentor=...&action=...&platform=...&contact=...&link=...&group=...) */
  const [activeTab, setActiveTab] = useState<MentoriasTab>(() => {
    const rawTab = readInitialUrlParam<string>('tab', 'dashboard').toLowerCase();
    if (rawTab === 'registros') return 'registro';
    if ((ALLOWED_TABS as readonly string[]).includes(rawTab)) {
      return rawTab as MentoriasTab;
    }
    const sid = readInitialUrlParam<string>('sessionId', '');
    const q = readInitialUrlParam<string>('q', '');
    if (sid || q) return 'registro';
    return 'dashboard';
  });

  const [filterAction, setFilterAction] = useState<string>(() =>
    readInitialUrlParam('action', 'all'),
  );
  const [filterMentor, setFilterMentor] = useState<string>(() =>
    readInitialUrlParam('mentor', 'all'),
  );
  const [filterFaculty, setFilterFaculty] = useState<string>(() =>
    readInitialUrlParam('fac', 'all'),
  );
  const [filterPlatform, setFilterPlatform] = useState<string>(() =>
    readInitialUrlParam('platform', 'all'),
  );
  const [filterContact, setFilterContact] = useState<string>(() =>
    readInitialUrlParam('contact', 'all'),
  );
  const [filterLink, setFilterLink] = useState<string>(() =>
    readInitialUrlParam('link', 'all'),
  );
  const [filterGroup, setFilterGroup] = useState<string>(() =>
    readInitialUrlParam('group', 'all'),
  );

  /* Datos operativos */
  const [sessions, setSessions] = useState<MentoringSession[]>([]);
  const [researchers, setResearchers] = useState<Researcher[]>([]);
  const [groups, setGroups] = useState<ResearchGroup[]>([]);
  const [scientiMeta, setScientiMeta] = useState<Record<string, ScientiGroupMeta>>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  /* Acciones asíncronas y banners */
  const [syncingScienti, setSyncingScienti] = useState<boolean>(false);
  const [exportingExcel, setExportingExcel] = useState<boolean>(false);
  const [statusBanner, setStatusBanner] = useState<StatusBannerMessage | null>(null);
  const [showAllGroupsCard, setShowAllGroupsCard] = useState<boolean>(false);

  /* Selección desde alertas / detalle de encargo */
  const [highlightedSessionId, setHighlightedSessionId] = useState<string | null>(null);
  const lastHandledAlertKey = useRef<string>('');
  const [selectedSession, setSelectedSession] = useState<MentoringSession | null>(null);
  const [savingEdit, setSavingEdit] = useState<boolean>(false);
  const [editForm, setEditForm] = useState({
    session_date: '',
    action: 'Mentoría agendada',
    contact_method: 'Teams',
    mentor_name: '',
    platform_status: 'Pendiente',
    researcher_link: '',
    group_code: '',
    group_name: '',
    mentor_notes: '',
    raw_observations: '',
  });

  /* Formulario de Nueva Mentoría */
  const [showForm, setShowForm] = useState<boolean>(false);
  const [submittingForm, setSubmittingForm] = useState<boolean>(false);
  const [formData, setFormData] = useState({
    session_date: new Date().toISOString().split('T')[0],
    action: 'Mentoría completada',
    contact_method: '',
    mentor_name: '',
    researcher_name: '',
    researcher_faculty: '',
    researcher_category: '',
    researcher_link: '',
    group_name: '',
    group_code: '',
    platform_status: 'Pendiente',
    observations: '',
  });

  const canAccess = hasAccess('mentorias');
  const readOnly = isReadOnly('mentorias');
  const isOwnMentoringOnly = isOwnMentoringOnlyRole(profile?.role);
  const ownTeamMember = useMemo(
    () =>
      resolveCanonicalTeamMember(profile?.email) ||
      resolveCanonicalTeamMember(profile?.full_name),
    [profile?.email, profile?.full_name],
  );
  const lockedOwnMentorName =
    ownTeamMember?.canonicalName ||
    (profile?.full_name || '').trim() ||
    (profile?.email || '').trim();
  const mentoringCoordMember = useMemo(
    () =>
      PUBLICACIONES_TEAM_MASTER.find(
        (m) => m.active && m.appRole === 'gestor_mentoria',
      ) || null,
    [],
  );

  const scopedSessions = useMemo(
    () =>
      isOwnMentoringOnly
        ? sessions.filter((s) =>
            doesSessionBelongToOwnMentor(s, ownTeamMember, profile?.full_name),
          )
        : sessions,
    [sessions, isOwnMentoringOnly, ownTeamMember, profile?.full_name],
  );

  const openSessionDetail = useCallback(
    (s: MentoringSession) => {
      const parsed = parseDocenteRequestObservations(s.observations);
      setSelectedSession(s);
      setEditForm({
        session_date: s.session_date || new Date().toISOString().split('T')[0],
        action: s.action || 'Mentoría agendada',
        contact_method: s.contact_method || 'Teams',
        mentor_name: isOwnMentoringOnly
          ? lockedOwnMentorName
          : s.mentor_name || profile?.full_name || '',
        platform_status: s.platform_status || 'Pendiente',
        researcher_link: s.researcher_link || '',
        group_code: s.group_code || '',
        group_name: s.group_name || '',
        mentor_notes: parsed.mentorNotes,
        raw_observations: parsed.isDocenteRequest ? '' : s.observations || '',
      });
    },
    [isOwnMentoringOnly, lockedOwnMentorName, profile?.full_name],
  );

  const handleOpenNewMentoria = useCallback(
    (prefill?: Partial<typeof formData>) => {
      setFormData((prev) => {
        const next = {
          session_date: new Date().toISOString().split('T')[0],
          action: 'Mentoría completada',
          contact_method: '',
          mentor_name: isOwnMentoringOnly
            ? lockedOwnMentorName
            : prev.mentor_name || profile?.full_name || '',
          researcher_name: '',
          researcher_faculty: '',
          researcher_category: '',
          researcher_link: '',
          group_name: '',
          group_code: '',
          platform_status: 'Pendiente',
          observations: '',
          ...prefill,
        };
        if (isOwnMentoringOnly) {
          next.mentor_name = lockedOwnMentorName;
        }
        return next;
      });
      setShowForm(true);
    },
    [isOwnMentoringOnly, lockedOwnMentorName, profile?.full_name],
  );

  const loadScientiMeta = useCallback(async () => {
    try {
      const res = await fetch('/api/live-sync?action=scienti-groups-meta', {
        cache: 'no-store',
      });
      if (res.ok) {
        const meta = (await res.json()) as Record<string, ScientiGroupMeta>;
        setScientiMeta(meta || {});
      }
    } catch {
      // Enriquecimiento opcional no bloqueante
    }
  }, []);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
    }
    setLoadError(null);

    try {
      const supabase = createClient();
      const [sR, rR, gR] = await Promise.all([
        supabase
          .from('mentoring_sessions')
          .select('*')
          .order('session_date', { ascending: false })
          .order('created_at', { ascending: false }),
        supabase.from('researchers').select('*').order('name'),
        supabase.from('research_groups').select('*').order('name'),
      ]);

      if (sR.error) throw new Error(sR.error.message);
      if (rR.error) throw new Error(rR.error.message);
      if (gR.error) throw new Error(gR.error.message);

      setSessions((sR.data as MentoringSession[]) || []);
      setResearchers((rR.data as Researcher[]) || []);
      setGroups((gR.data as ResearchGroup[]) || []);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo cargar la información del módulo de Mentorías.';
      setLoadError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  /* Carga inicial asíncrona diferida (cumple react-hooks/set-state-in-effect) */
  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadData(false);
      void loadScientiMeta();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadData, loadScientiMeta]);

  /* Sincronización limpia con la barra de direcciones (sin setState) */
  useEffect(() => {
    syncParamsToUrl(
      {
        tab: activeTab,
        fac: filterFaculty,
        mentor: filterMentor,
        action: filterAction,
        platform: filterPlatform,
        contact: filterContact,
        link: filterLink,
        group: filterGroup,
      },
      {
        tab: 'dashboard',
        fac: 'all',
        mentor: 'all',
        action: 'all',
        platform: 'all',
        contact: 'all',
        link: 'all',
        group: 'all',
      },
    );
  }, [
    activeTab,
    filterFaculty,
    filterMentor,
    filterAction,
    filterPlatform,
    filterContact,
    filterLink,
    filterGroup,
  ]);

  /* Apertura reactiva desde el menú superior de Alertas (?tab=registro&sessionId=...&q=...) */
  useEffect(() => {
    const id = window.setTimeout(() => {
      const tabParam = (searchParams.get('tab') || '').toLowerCase();
      const sessionIdParam = searchParams.get('sessionId') || '';
      const qParam = searchParams.get('q') || '';
      const tParam = searchParams.get('t') || '';

      if (tabParam === 'registro' || tabParam === 'registros' || sessionIdParam || qParam) {
        setActiveTab('registro');
      } else if ((ALLOWED_TABS as readonly string[]).includes(tabParam)) {
        setActiveTab(tabParam as MentoriasTab);
      }

      if (scopedSessions.length === 0) return;
      if (!sessionIdParam && !qParam) return;

      const alertKey = `${tabParam}|${sessionIdParam}|${qParam}|${tParam}`;
      if (lastHandledAlertKey.current === alertKey) return;

      if (sessionIdParam) {
        const target = scopedSessions.find((s) => s.id === sessionIdParam);
        if (target) {
          lastHandledAlertKey.current = alertKey;
          setHighlightedSessionId(target.id);
          openSessionDetail(target);
        }
        return;
      }

      if (qParam) {
        const normQ = qParam.toLowerCase().trim();
        const target =
          scopedSessions.find(
            (s) =>
              s.action === 'Mentoría agendada' &&
              s.researcher_name?.toLowerCase().includes(normQ),
          ) || scopedSessions.find((s) => s.researcher_name?.toLowerCase().includes(normQ));
        if (target) {
          lastHandledAlertKey.current = alertKey;
          setHighlightedSessionId(target.id);
          openSessionDetail(target);
        }
      }
    }, 0);

    return () => window.clearTimeout(id);
  }, [searchParams, scopedSessions, openSessionDetail]);

  /* ─── Catálogos e índices base en una pasada ───────────────────────────── */

  const baseIndices = useMemo(() => {
    const mentorSet = new Set<string>();
    const facultySet = new Set<string>(OFFICIAL_UNISIMON_FACULTIES);
    const platformSet = new Set<string>(PLATFORM_STATUSES);
    const sessionsByResearcher = new Map<string, number>();
    const sessionsByGroupCode = new Map<string, number>();
    const sessionsByGroupName = new Map<string, number>();
    const actionGlobalCounts = new Map<string, number>();
    let hasBlankFaculty = false;

    for (const s of scopedSessions) {
      const mName = (s.mentor_name || '').trim();
      if (mName) mentorSet.add(mName);

      if (s.researcher_faculty) {
        facultySet.add(resolveSessionFaculty(s));
      } else {
        hasBlankFaculty = true;
      }

      platformSet.add(resolvePlatformKey(s));
      actionGlobalCounts.set(s.action, (actionGlobalCounts.get(s.action) ?? 0) + 1);

      if (s.researcher_name) {
        const rKey = s.researcher_name.trim().toLowerCase();
        sessionsByResearcher.set(rKey, (sessionsByResearcher.get(rKey) ?? 0) + 1);
      }
      if (s.group_code) {
        sessionsByGroupCode.set(
          s.group_code,
          (sessionsByGroupCode.get(s.group_code) ?? 0) + 1,
        );
      }
      if (s.group_name) {
        sessionsByGroupName.set(
          s.group_name,
          (sessionsByGroupName.get(s.group_name) ?? 0) + 1,
        );
      }
    }

    const mentorNames = Array.from(mentorSet).sort((a, b) => a.localeCompare(b, 'es'));
    const faculties = Array.from(facultySet);
    if (hasBlankFaculty && !faculties.includes('Sin facultad')) {
      faculties.push('Sin facultad');
    }
    const platformOptions = Array.from(platformSet);

    const groupMentorByCode = new Map<string, string>();
    const groupMentorByName = new Map<string, string>();
    const uniqueGroupsForSelect: ResearchGroup[] = [];
    const seenCodes = new Set<string>();

    for (const g of groups) {
      if (g.code && g.mentor_name) {
        groupMentorByCode.set(g.code, g.mentor_name);
      }
      if (g.name && g.mentor_name) {
        groupMentorByName.set(g.name, g.mentor_name);
      }
      const trimmedCode = (g.code || '').trim();
      if (trimmedCode && !seenCodes.has(trimmedCode)) {
        seenCodes.add(trimmedCode);
        uniqueGroupsForSelect.push(g);
      }
    }

    return {
      mentorNames,
      faculties,
      platformOptions,
      sessionsByResearcher,
      sessionsByGroupCode,
      sessionsByGroupName,
      actionGlobalCounts,
      groupMentorByCode,
      groupMentorByName,
      uniqueGroupsForSelect,
    };
  }, [scopedSessions, groups]);

  const formMentorOptions = useMemo(() => {
    if (isOwnMentoringOnly) {
      return lockedOwnMentorName ? [lockedOwnMentorName] : [];
    }
    const merged = new Set<string>(baseIndices.mentorNames);
    if (profile?.full_name?.trim()) merged.add(profile.full_name.trim());
    if (editForm.mentor_name.trim()) merged.add(editForm.mentor_name.trim());
    if (formData.mentor_name.trim()) merged.add(formData.mentor_name.trim());
    return Array.from(merged).sort((a, b) => a.localeCompare(b, 'es'));
  }, [
    isOwnMentoringOnly,
    lockedOwnMentorName,
    baseIndices.mentorNames,
    profile,
    editForm.mentor_name,
    formData.mentor_name,
  ]);

  /* ─── Filtrado cruzado en vivo ─────────────────────────────────────────── */

  const filteredSessions = useMemo(() => {
    return scopedSessions.filter((s) => {
      if (filterAction !== 'all' && s.action !== filterAction) return false;
      if (!isOwnMentoringOnly && filterMentor !== 'all' && s.mentor_name !== filterMentor) {
        return false;
      }
      if (filterFaculty !== 'all' && resolveSessionFaculty(s) !== filterFaculty) {
        return false;
      }
      if (filterPlatform !== 'all' && resolvePlatformKey(s) !== filterPlatform) {
        return false;
      }
      if (filterContact !== 'all' && resolveContactKey(s) !== filterContact) return false;
      if (filterLink !== 'all' && resolveLinkKey(s) !== filterLink) return false;
      if (filterGroup !== 'all' && (s.group_name || '') !== filterGroup) return false;
      return true;
    });
  }, [
    scopedSessions,
    isOwnMentoringOnly,
    filterAction,
    filterMentor,
    filterFaculty,
    filterPlatform,
    filterContact,
    filterLink,
    filterGroup,
  ]);

  const hasActiveFilters =
    filterAction !== 'all' ||
    (!isOwnMentoringOnly && filterMentor !== 'all') ||
    filterFaculty !== 'all' ||
    filterPlatform !== 'all' ||
    filterContact !== 'all' ||
    filterLink !== 'all' ||
    filterGroup !== 'all';

  const resetAllFilters = useCallback(() => {
    setFilterAction('all');
    setFilterMentor('all');
    setFilterFaculty('all');
    setFilterPlatform('all');
    setFilterContact('all');
    setFilterLink('all');
    setFilterGroup('all');
  }, []);

  const tableResetKey = `${filterAction}|${filterMentor}|${filterFaculty}|${filterPlatform}|${filterContact}|${filterLink}|${filterGroup}`;

  /* ─── Analítica y KPIs en una sola pasada (js-combine-iterations) ─────── */

  const analytics = useMemo(() => {
    let totalMentorias = 0;
    let totalInvitaciones = 0;
    let totalAgendadas = 0;
    let totalCierres = 0;
    let platformYesCount = 0;
    let assignedGroupLinkCount = 0;
    let concordantMentorGroupCount = 0;
    let evaluatedMentorGroupCount = 0;

    const researcherSet = new Set<string>();
    const groupCodeSet = new Set<string>();
    const mentorSet = new Set<string>();

    const actionMap = new Map<string, number>();
    const mentorMap = new Map<
      string,
      {
        total: number;
        completed: number;
        pending: number;
        registrado: number;
        pendiente: number;
        noAplica: number;
        bloqueado: number;
      }
    >();
    const facultyMap = new Map<
      string,
      { total: number; completed: number; pending: number }
    >();
    const contactMap = new Map<string, { total: number; completed: number }>();
    const linkMap = new Map<string, { total: number; completed: number }>();
    const platformMap = new Map<string, { total: number; completed: number }>();
    const groupMap = new Map<
      string,
      { total: number; completed: number; code: string | null }
    >();

    for (const s of filteredSessions) {
      const isCompleted = s.action === 'Mentoría completada';
      const isPending =
        s.action === 'Mentoría agendada' || s.action === 'Invitación enviada';

      if (isCompleted) totalMentorias += 1;
      else if (s.action === 'Invitación enviada') totalInvitaciones += 1;
      else if (s.action === 'Mentoría agendada') totalAgendadas += 1;
      else if (s.action === 'Cierre') totalCierres += 1;

      if (s.researcher_name) researcherSet.add(s.researcher_name);
      if (s.group_code) groupCodeSet.add(s.group_code);
      if (s.mentor_name) mentorSet.add(s.mentor_name);

      actionMap.set(s.action, (actionMap.get(s.action) ?? 0) + 1);

      const mName = s.mentor_name || 'Sin mentor';
      const mAcc = mentorMap.get(mName) ?? {
        total: 0,
        completed: 0,
        pending: 0,
        registrado: 0,
        pendiente: 0,
        noAplica: 0,
        bloqueado: 0,
      };
      mAcc.total += 1;
      if (isCompleted) mAcc.completed += 1;
      if (isPending) mAcc.pending += 1;

      const pKey = resolvePlatformKey(s);
      if (pKey === 'Sí') {
        mAcc.registrado += 1;
        platformYesCount += 1;
      } else if (pKey === 'Pendiente') {
        mAcc.pendiente += 1;
      } else if (pKey === 'No aplica') {
        mAcc.noAplica += 1;
      } else {
        mAcc.bloqueado += 1;
      }
      mentorMap.set(mName, mAcc);

      const fac = resolveSessionFaculty(s);
      const fAcc = facultyMap.get(fac) ?? { total: 0, completed: 0, pending: 0 };
      fAcc.total += 1;
      if (isCompleted) fAcc.completed += 1;
      if (isPending) fAcc.pending += 1;
      facultyMap.set(fac, fAcc);

      const cKey = resolveContactKey(s);
      const cAcc = contactMap.get(cKey) ?? { total: 0, completed: 0 };
      cAcc.total += 1;
      if (isCompleted) cAcc.completed += 1;
      contactMap.set(cKey, cAcc);

      const lKey = resolveLinkKey(s);
      if (lKey === 'Grupo asignado') assignedGroupLinkCount += 1;
      const lAcc = linkMap.get(lKey) ?? { total: 0, completed: 0 };
      lAcc.total += 1;
      if (isCompleted) lAcc.completed += 1;
      linkMap.set(lKey, lAcc);

      const pAcc = platformMap.get(pKey) ?? { total: 0, completed: 0 };
      pAcc.total += 1;
      if (isCompleted) pAcc.completed += 1;
      platformMap.set(pKey, pAcc);

      if (s.group_name) {
        const gAcc = groupMap.get(s.group_name) ?? {
          total: 0,
          completed: 0,
          code: s.group_code,
        };
        gAcc.total += 1;
        if (isCompleted) gAcc.completed += 1;
        groupMap.set(s.group_name, gAcc);
      }

      const officialGroupMentor =
        (s.group_code ? baseIndices.groupMentorByCode.get(s.group_code) : undefined) ||
        (s.group_name ? baseIndices.groupMentorByName.get(s.group_name) : undefined);
      if (officialGroupMentor) {
        evaluatedMentorGroupCount += 1;
        if (
          officialGroupMentor.trim().toLowerCase() ===
          (s.mentor_name || '').trim().toLowerCase()
        ) {
          concordantMentorGroupCount += 1;
        }
      }
    }

    const totalAcciones = filteredSessions.length;
    const safeTotal = Math.max(totalAcciones, 1);

    /*Filas interactivas para MetrikCrossFilterCard */
    const mentorEntries = Array.from(mentorMap.entries()).sort(
      (a, b) => b[1].total - a[1].total,
    );
    const maxMentor = Math.max(mentorEntries[0]?.[1].total ?? 0, 1);
    const mentorRows: MetrikCrossFilterRow[] = mentorEntries.map(([name, m]) => ({
      id: name,
      label: name,
      primaryMetric: `${m.total} (${Math.round((m.total / safeTotal) * 100)}%)`,
      secondaryLeft: `${m.completed} completadas`,
      secondaryRight: `${m.registrado} en Metri-K`,
      sharePct: (m.completed / maxMentor) * 100,
      secondarySharePct: ((m.total - m.completed) / maxMentor) * 100,
      tone: 'primary',
      secondaryTone: 'info',
    }));

    const facultyEntries = Array.from(facultyMap.entries()).sort(
      (a, b) => b[1].total - a[1].total,
    );
    const maxFaculty = Math.max(facultyEntries[0]?.[1].total ?? 0, 1);
    const facultyRows: MetrikCrossFilterRow[] = facultyEntries.map(([fac, f]) => ({
      id: fac,
      label: fac,
      primaryMetric: `${f.total} (${Math.round((f.total / safeTotal) * 100)}%)`,
      secondaryLeft: `${f.completed} completadas`,
      secondaryRight: `${f.pending} en curso`,
      sharePct: (f.completed / maxFaculty) * 100,
      secondarySharePct: ((f.total - f.completed) / maxFaculty) * 100,
      tone: 'success',
      secondaryTone: 'warning',
    }));

    const contactEntries = Array.from(contactMap.entries()).sort(
      (a, b) => b[1].total - a[1].total,
    );
    const maxContact = Math.max(contactEntries[0]?.[1].total ?? 0, 1);
    const contactRows: MetrikCrossFilterRow[] = contactEntries.map(([key, c]) => ({
      id: key,
      label: formatContactLabel(key),
      primaryMetric: `${c.total} (${Math.round((c.total / safeTotal) * 100)}%)`,
      secondaryLeft: `${c.completed} completadas`,
      secondaryRight: `${c.total - c.completed} gestiones previas`,
      sharePct: (c.total / maxContact) * 100,
      tone: resolveContactSegmentTone(key),
    }));

    const contactSegments: MetrikSegmentItem[] = contactEntries.map(([key, c]) => ({
      id: key,
      label: formatContactLabel(key),
      value: c.total,
      tone: resolveContactSegmentTone(key),
      detail: `${c.total} (${Math.round((c.total / safeTotal) * 100)}%)`,
    }));

    const linkEntries = Array.from(linkMap.entries()).sort(
      (a, b) => b[1].total - a[1].total,
    );
    const maxLink = Math.max(linkEntries[0]?.[1].total ?? 0, 1);
    const linkRows: MetrikCrossFilterRow[] = linkEntries.map(([key, l]) => ({
      id: key,
      label: formatLinkLabel(key),
      primaryMetric: `${l.total} (${Math.round((l.total / safeTotal) * 100)}%)`,
      secondaryLeft: `${l.completed} sesiones efectivas`,
      secondaryRight:
        key === 'Grupo asignado' ? 'Ruta directa de grupo' : 'Cobertura transversal',
      sharePct: (l.total / maxLink) * 100,
      tone: resolveLinkSegmentTone(key),
    }));

    const linkSegments: MetrikSegmentItem[] = linkEntries.map(([key, l]) => ({
      id: key,
      label: formatLinkLabel(key),
      value: l.total,
      tone: resolveLinkSegmentTone(key),
      detail: `${l.total} (${Math.round((l.total / safeTotal) * 100)}%)`,
    }));

    const platformEntries = Array.from(platformMap.entries()).sort(
      (a, b) => b[1].total - a[1].total,
    );
    const maxPlatform = Math.max(platformEntries[0]?.[1].total ?? 0, 1);
    const platformRows: MetrikCrossFilterRow[] = platformEntries.map(([key, p]) => ({
      id: key,
      label: formatPlatformLabel(key),
      primaryMetric: `${p.total} (${Math.round((p.total / safeTotal) * 100)}%)`,
      secondaryLeft: `${p.completed} sesiones completadas`,
      secondaryRight: `${Math.round((p.total / safeTotal) * 100)}% del corte`,
      sharePct: (p.total / maxPlatform) * 100,
      tone: resolvePlatformSegmentTone(key),
    }));

    const platformSegments: MetrikSegmentItem[] = platformEntries.map(([key, p]) => ({
      id: key,
      label: formatPlatformLabel(key),
      value: p.total,
      tone: resolvePlatformSegmentTone(key),
      detail: `${p.total} (${Math.round((p.total / safeTotal) * 100)}%)`,
    }));

    const groupEntries = Array.from(groupMap.entries()).sort(
      (a, b) => b[1].total - a[1].total,
    );
    const maxGroup = Math.max(groupEntries[0]?.[1].total ?? 0, 1);
    const groupRows: MetrikCrossFilterRow[] = groupEntries.map(([gName, g]) => ({
      id: gName,
      label: gName,
      primaryMetric: `${g.total} (${Math.round((g.total / safeTotal) * 100)}%)`,
      secondaryLeft: g.code ? `Código ${g.code}` : 'Grupo institucional',
      secondaryRight: `${g.completed} completadas`,
      sharePct: (g.completed / maxGroup) * 100,
      secondarySharePct: ((g.total - g.completed) / maxGroup) * 100,
      tone: 'primary',
      secondaryTone: 'info',
    }));

    const actionSegments: MetrikSegmentItem[] = ACTIONS.map((act) => {
      const val = actionMap.get(act) ?? 0;
      return {
        id: act,
        label: act,
        value: val,
        tone: resolveActionSegmentTone(act),
        detail: `${val} (${Math.round((val / safeTotal) * 100)}%)`,
      };
    });

    const mentorPlatformChartData = mentorEntries.map(([name, m]) => ({
      mentorName: name,
      shortName: shortenLabel(name, 15),
      registrado: m.registrado,
      pendiente: m.pendiente,
      noAplica: m.noAplica,
      bloqueado: m.bloqueado,
      total: m.total,
    }));

    const adoptionPct =
      totalAcciones > 0 ? Math.round((platformYesCount / totalAcciones) * 100) : 0;
    const idoneidadGrupoPct =
      totalAcciones > 0
        ? Math.round((assignedGroupLinkCount / totalAcciones) * 100)
        : 0;
    const mentorGroupConcordancePct =
      evaluatedMentorGroupCount > 0
        ? Math.round((concordantMentorGroupCount / evaluatedMentorGroupCount) * 100)
        : idoneidadGrupoPct;

    return {
      kpis: {
        totalAcciones,
        totalMentorias,
        totalInvitaciones,
        totalAgendadas,
        totalCierres,
        uniqueResearchers: researcherSet.size,
        uniqueGroups: groupCodeSet.size,
        uniqueMentors: mentorSet.size,
      },
      adoptionPct,
      idoneidadGrupoPct,
      mentorGroupConcordancePct,
      evaluatedMentorGroupCount,
      concordantMentorGroupCount,
      actionSegments,
      platformSegments,
      contactSegments,
      linkSegments,
      mentorRows,
      facultyRows,
      contactRows,
      linkRows,
      platformRows,
      groupRows,
      mentorPlatformChartData,
    };
  }, [filteredSessions, baseIndices.groupMentorByCode, baseIndices.groupMentorByName]);

  /* ─── Tira Ejecutiva de 5 KPIs Interactivos ────────────────────────────── */

  const kpiItems = useMemo<MetrikKpiItem[]>(() => {
    const { kpis } = analytics;
    const completionPct =
      kpis.totalAcciones > 0
        ? Math.round((kpis.totalMentorias / kpis.totalAcciones) * 100)
        : 0;

    return [
      {
        id: 'total-acciones',
        label: isOwnMentoringOnly ? 'Mis Mentorías / Acciones' : 'Total Acciones',
        value: kpis.totalAcciones.toLocaleString('es-CO'),
        hint: isOwnMentoringOnly
          ? 'Sesiones y gestiones realizadas por ti'
          : `${kpis.uniqueMentors} mentores activos en el corte`,
        icon: <Handshake aria-hidden="true" />,
        active: filterAction === 'all' && activeTab === 'dashboard',
        onClick: () => {
          setFilterAction('all');
          setActiveTab('dashboard');
        },
      },
      {
        id: 'mentorias-completadas',
        label: 'Mentorías Completadas',
        value: kpis.totalMentorias.toLocaleString('es-CO'),
        badge: { text: `${completionPct}%`, tone: 'success' },
        hint: 'Sesiones efectivas registradas',
        icon: <CheckCircle2 aria-hidden="true" />,
        active: filterAction === 'Mentoría completada',
        onClick: () =>
          setFilterAction((prev) =>
            prev === 'Mentoría completada' ? 'all' : 'Mentoría completada',
          ),
      },
      {
        id: 'agendadas-invitaciones',
        label: 'Agendadas e Invitaciones',
        value: (kpis.totalAgendadas + kpis.totalInvitaciones).toLocaleString('es-CO'),
        badge:
          kpis.totalAgendadas > 0
            ? { text: `${kpis.totalAgendadas} agend.`, tone: 'warning' }
            : undefined,
        hint: `${kpis.totalAgendadas} agendadas · ${kpis.totalInvitaciones} invitaciones`,
        icon: <CalendarClock aria-hidden="true" />,
        active: filterAction === 'Mentoría agendada',
        onClick: () =>
          setFilterAction((prev) =>
            prev === 'Mentoría agendada' ? 'all' : 'Mentoría agendada',
          ),
      },
      {
        id: 'investigadores-unicos',
        label: 'Investigadores Únicos',
        value: kpis.uniqueResearchers.toLocaleString('es-CO'),
        hint: `De ${researchers.length.toLocaleString('es-CO')} docentes en directorio`,
        icon: <GraduationCap aria-hidden="true" />,
        active: activeTab === 'investigadores',
        onClick: () => setActiveTab('investigadores'),
      },
      {
        id: 'grupos-scienti',
        label: 'Grupos Scienti Atendidos',
        value: kpis.uniqueGroups.toLocaleString('es-CO'),
        hint: `De ${groups.length.toLocaleString('es-CO')} grupos institucionales`,
        icon: <Building2 aria-hidden="true" />,
        active: activeTab === 'grupos',
        onClick: () => setActiveTab('grupos'),
      },
    ];
  }, [
    analytics,
    filterAction,
    activeTab,
    researchers.length,
    groups.length,
    isOwnMentoringOnly,
  ]);

  /* ─── Chips rápidos en pestaña Registro ────────────────────────────────── */

  const registroChipItems = useMemo<MetrikChipFilterItem[]>(() => {
    const counts = baseIndices.actionGlobalCounts;
    return [
      {
        value: 'all',
        label: 'Todas',
        count: scopedSessions.length,
      },
      {
        value: 'Mentoría agendada',
        label: 'Agendadas',
        count: counts.get('Mentoría agendada') ?? 0,
        icon: <CalendarClock className="size-3.5" aria-hidden="true" />,
      },
      {
        value: 'Mentoría completada',
        label: 'Completadas',
        count: counts.get('Mentoría completada') ?? 0,
        icon: <CheckCircle2 className="size-3.5" aria-hidden="true" />,
      },
      {
        value: 'Invitación enviada',
        label: 'Invitaciones',
        count: counts.get('Invitación enviada') ?? 0,
        icon: <Send className="size-3.5" aria-hidden="true" />,
      },
      {
        value: 'Cierre',
        label: 'Cierres',
        count: counts.get('Cierre') ?? 0,
        icon: <Archive className="size-3.5" aria-hidden="true" />,
      },
    ];
  }, [baseIndices.actionGlobalCounts, scopedSessions.length]);

  /* ─── Acciones de negocio (POST/PATCH mentorias, Scienti Sync, Excel) ──── */

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!formData.mentor_name.trim()) {
      toast.error('Selecciona el mentor responsable de la sesión.');
      return;
    }
    if (!formData.researcher_name.trim()) {
      toast.error('Ingresa el nombre del investigador acompañado.');
      return;
    }

    setSubmittingForm(true);
    try {
      const res = await fetch('/api/mentorias', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        const errMsg = data.error || 'No se pudo registrar la mentoría.';
        setStatusBanner({
          tone: 'danger',
          title: 'Error al registrar mentoría',
          description: errMsg,
        });
        toast.error(errMsg);
        return;
      }

      setShowForm(false);
      setStatusBanner({
        tone: 'success',
        title: 'Sesión registrada',
        description: 'Nueva sesión de mentoría científica registrada exitosamente.',
      });
      toast.success('Nueva sesión de mentoría registrada exitosamente.');
      setFormData({
        session_date: new Date().toISOString().split('T')[0],
        action: 'Mentoría completada',
        contact_method: '',
        mentor_name: isOwnMentoringOnly
          ? lockedOwnMentorName
          : profile?.full_name || '',
        researcher_name: '',
        researcher_faculty: '',
        researcher_category: '',
        researcher_link: '',
        group_name: '',
        group_code: '',
        platform_status: 'Pendiente',
        observations: '',
      });
      await loadData(true);
    } catch {
      toast.error('Error de red al guardar la sesión de mentoría.');
    } finally {
      setSubmittingForm(false);
    }
  };

  const handleSaveSessionEdit = async (overrideAction?: string) => {
    if (!selectedSession) return;
    setSavingEdit(true);
    try {
      const parsed = parseDocenteRequestObservations(selectedSession.observations);
      let composedObservations = '';
      if (parsed.isDocenteRequest) {
        const header = `[Solicitud Docente — Tema: ${parsed.topic}]${
          parsed.researcherNotes ? ` ${parsed.researcherNotes}` : ''
        }`;
        composedObservations = editForm.mentor_notes.trim()
          ? `${header}\n[Bitácora Mentor]: ${editForm.mentor_notes.trim()}`
          : header;
      } else {
        composedObservations = editForm.raw_observations.trim();
      }

      const finalAction = overrideAction || editForm.action;
      const res = await fetch('/api/mentorias', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: selectedSession.id,
          action: finalAction,
          session_date: editForm.session_date,
          contact_method: editForm.contact_method,
          mentor_name: editForm.mentor_name,
          platform_status: editForm.platform_status,
          researcher_link: editForm.researcher_link,
          group_code: editForm.group_code,
          group_name: editForm.group_name,
          observations: composedObservations || null,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        const errMsg = data.error || 'No se pudo actualizar la mentoría.';
        setStatusBanner({
          tone: 'danger',
          title: 'No se pudo actualizar el encargo',
          description: errMsg,
        });
        toast.error(errMsg);
        return;
      }

      const successText =
        finalAction === 'Mentoría completada'
          ? `Mentoría de ${
              selectedSession.researcher_name || 'investigador'
            } marcada como completada.`
          : `Encargo de mentoría actualizado (${finalAction}).`;

      setStatusBanner({
        tone: 'success',
        title: 'Encargo actualizado',
        description: successText,
      });
      toast.success(successText);
      setSelectedSession(null);
      await loadData(true);
    } catch {
      toast.error('Error de conexión al actualizar el encargo.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSyncScienti = async () => {
    try {
      setSyncingScienti(true);
      setStatusBanner(null);
      const res = await fetch('/api/live-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync-scienti-groups' }),
      });
      const data = (await res.json()) as {
        convocatoria?: string;
        totalScientiGroups?: number;
        insertedCount?: number;
        updatedCount?: number;
        error?: string;
      };
      if (res.ok) {
        const msg = `Sincronizado con Scienti Minciencias (${
          data.convocatoria || 'Vigente'
        }): ${data.totalScientiGroups ?? 0} grupos avalados (${
          data.insertedCount ?? 0
        } nuevos, ${data.updatedCount ?? 0} actualizados con categoría oficial).`;
        setStatusBanner({
          tone: 'success',
          title: 'Sincronización Scienti completada',
          description: msg,
        });
        toast.success('Grupos Scienti sincronizados correctamente.');
        await Promise.all([loadData(true), loadScientiMeta()]);
      } else {
        const errMsg = data.error || 'No se pudo conectar con Scienti.';
        setStatusBanner({
          tone: 'warning',
          title: 'Advertencia de sincronización Scienti',
          description: errMsg,
        });
        toast.error(errMsg);
      }
    } catch {
      const netErr = 'Error de red conectando con Scienti Minciencias.';
      setStatusBanner({
        tone: 'danger',
        title: 'Fallo de red',
        description: netErr,
      });
      toast.error(netErr);
    } finally {
      setSyncingScienti(false);
    }
  };

  const handleExportExcel = async () => {
    try {
      setExportingExcel(true);
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();

      const sessionRows = filteredSessions.map((s) => ({
        Fecha: s.session_date || '',
        Accion_Estado: s.action || '',
        Medio_Contacto: s.contact_method || '',
        Mentor: s.mentor_name || '',
        Investigador: s.researcher_name || '',
        Correo_Investigador: s.researcher_email || '',
        Facultad: resolveSessionFaculty(s),
        Categoria_Investigador: s.researcher_category || '',
        Vinculo_Grupo: s.researcher_link || '',
        Grupo_Investigacion: s.group_name || '',
        Codigo_Grupo: s.group_code || '',
        Estado_MetriK: s.platform_status || '',
        Observaciones: s.observations || '',
      }));
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(sessionRows),
        'Sesiones_Mentoria',
      );

      const researcherRows = researchers.map((r) => ({
        Documento: r.doc_id || '',
        Investigador: r.name,
        Correo: r.email || '',
        Rol: r.role || '',
        Programa: r.program || '',
        Facultad: r.faculty
          ? normalizeUnisimonFaculty(r.faculty, r.program, { fallback: r.faculty })
          : '',
        Sede: r.campus || '',
        Categoria_2024: r.category_2024 || '',
        Categoria_Proyectada: r.projected_category || '',
        Sesiones_Registradas:
          baseIndices.sessionsByResearcher.get(r.name.trim().toLowerCase()) ?? 0,
      }));
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(researcherRows),
        'Investigadores',
      );

      const groupRows = groups.map((g) => {
        const meta = scientiMeta[(g.code || '').toUpperCase()];
        return {
          Codigo_COL: g.code || '',
          Grupo_Investigacion: g.name || '',
          Categoria_2024: g.category_2024 || '',
          Lider_Scienti: meta?.leaderName || '',
          Mentor_Publicaciones: g.mentor_name || '',
          Integrantes: g.member_count ?? 0,
          Sesiones_Registradas: baseIndices.sessionsByGroupName.get(g.name) ?? 0,
          URL_GrupLAC: meta?.gruplacUrl || '',
        };
      });
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(groupRows),
        'Grupos_Scienti',
      );

      const stamp = new Date().toISOString().slice(0, 10);
      const fileName = `Mentorias_Scienti_Unisimon_${stamp}.xlsx`;
      await downloadStyledInstitutionalWorkbook(wb, fileName, {
        reportTitle:
          'Mentorías de Investigación, Directorio Docente y Grupos Scienti',
        subtitle: hasActiveFilters
          ? `Sesiones filtradas: ${sessionRows.length} · Grupos Scienti: ${groupRows.length}`
          : `Consolidado institucional · ${sessionRows.length} sesiones · ${groupRows.length} grupos Scienti`,
        includeBanner: true,
      });
      logExportDownload({
        moduleKey: 'mentorias',
        fileName,
        rowCount: sessionRows.length + researcherRows.length + groupRows.length,
        exportFormat: 'xlsx',
        filterSummary: `Acción: ${filterAction} | Mentor: ${filterMentor} | Facultad: ${filterFaculty} | Metri-K: ${filterPlatform}`,
      });
      toast.success('Libro Excel exportado correctamente.');
    } catch {
      toast.error('No fue posible generar el archivo Excel.');
    } finally {
      setExportingExcel(false);
    }
  };

  /* ─── Definición de Columnas MetrikDataTable (headers en string plano) ─── */

  const sessionColumns = useMemo<ColumnDef<MentoringSession>[]>(
    () => [
      {
        id: 'fecha',
        header: 'Fecha',
        accessorFn: (row) => row.session_date || '',
        cell: ({ row }) => {
          const isHighlighted = highlightedSessionId === row.original.id;
          return (
            <div className="flex flex-wrap items-center gap-1.5 sm:whitespace-nowrap">
              <span className="font-mono text-xs tabular-nums text-fg">
                {formatSessionDate(row.original.session_date)}
              </span>
              {isHighlighted ? (
                <Badge tone="primary" size="sm" dot>
                  Activa
                </Badge>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'estado',
        header: 'Acción / Estado',
        accessorFn: (row) => row.action || '',
        cell: ({ row }) => (
          <Badge tone={resolveActionBadgeTone(row.original.action)} size="sm" dot>
            {row.original.action}
          </Badge>
        ),
      },
      {
        id: 'investigador',
        header: 'Investigador',
        accessorFn: (row) => row.researcher_name || '',
        cell: ({ row }) => (
          <div className="min-w-0 space-y-0.5">
            <div className="font-semibold text-xs sm:text-sm text-fg break-words">
              {row.original.researcher_name || '—'}
            </div>
            {row.original.researcher_category ? (
              <div className="text-[11px] text-fg-muted">
                {row.original.researcher_category}
              </div>
            ) : null}
          </div>
        ),
      },
      {
        id: 'mentor',
        header: 'Mentor y Medio',
        accessorFn: (row) => row.mentor_name || '',
        cell: ({ row }) => (
          <div className="min-w-0 space-y-0.5">
            <div className="font-medium text-xs text-fg break-words">
              {row.original.mentor_name}
            </div>
            <div className="text-[11px] text-fg-muted">
              {row.original.contact_method || 'Medio por definir'}
            </div>
          </div>
        ),
      },
      {
        id: 'facultad',
        header: 'Facultad',
        accessorFn: (row) => resolveSessionFaculty(row),
        cell: ({ row }) => (
          <span className="text-xs text-fg-muted break-words">
            {resolveSessionFaculty(row.original)}
          </span>
        ),
      },
      {
        id: 'grupo',
        header: 'Grupo Scienti',
        accessorFn: (row) => row.group_name || '',
        cell: ({ row }) => (
          <div className="min-w-0 space-y-0.5">
            <div className="text-xs text-fg break-words line-clamp-2">
              {row.original.group_name || '—'}
            </div>
            {row.original.group_code ? (
              <div className="font-mono text-[10.5px] text-fg-subtle">
                {row.original.group_code}
              </div>
            ) : null}
          </div>
        ),
      },
      {
        id: 'metrik',
        header: 'Metri-K',
        accessorFn: (row) => row.platform_status || '',
        cell: ({ row }) => (
          <Badge
            tone={resolvePlatformBadgeTone(row.original.platform_status)}
            size="sm"
          >
            {row.original.platform_status || 'Sin registro'}
          </Badge>
        ),
      },
      {
        id: 'observaciones',
        header: 'Solicitud / Bitácora',
        accessorFn: (row) => row.observations || '',
        cell: ({ row }) => {
          const parsed = parseDocenteRequestObservations(row.original.observations);
          if (parsed.isDocenteRequest) {
            return (
              <div className="min-w-0 max-w-xs space-y-0.5">
                <Badge tone="warning" size="sm">
                  Solicitud 360°
                </Badge>
                <p className="text-xs text-fg line-clamp-2 break-words">
                  {parsed.topic}
                </p>
              </div>
            );
          }
          return (
            <p className="text-xs text-fg-muted max-w-xs line-clamp-2 break-words">
              {row.original.observations || '—'}
            </p>
          );
        },
      },
      {
        id: 'gestion',
        header: 'Gestión',
        enableSorting: false,
        cell: ({ row }) => {
          const s = row.original;
          const isPending =
            s.action === 'Mentoría agendada' || s.action === 'Invitación enviada';
          return (
            <div
              data-stack-full="true"
              className="w-full flex flex-wrap sm:justify-end gap-2"
            >
              <Button
                type="button"
                size="sm"
                variant={isPending && !readOnly ? 'secondary' : 'outline'}
                leftIcon={
                  isPending && !readOnly ? (
                    <CheckCircle2 className="size-3.5 text-success" aria-hidden="true" />
                  ) : (
                    <Eye className="size-3.5" aria-hidden="true" />
                  )
                }
                onClick={() => openSessionDetail(s)}
              >
                {isPending && !readOnly
                  ? 'Atender'
                  : readOnly
                    ? 'Ver detalle'
                    : 'Gestionar'}
              </Button>
            </div>
          );
        },
      },
    ],
    [highlightedSessionId, openSessionDetail, readOnly],
  );

  const researcherColumns = useMemo<ColumnDef<Researcher>[]>(
    () => [
      {
        id: 'investigador',
        header: 'Investigador',
        accessorFn: (row) => row.name || '',
        cell: ({ row }) => (
          <div className="min-w-0 space-y-0.5">
            <div className="font-semibold text-xs sm:text-sm text-fg break-words">
              {row.original.name}
            </div>
            <div className="text-[11px] text-fg-muted break-all">
              {row.original.email || 'Sin correo institucional'}
            </div>
          </div>
        ),
      },
      {
        id: 'rol',
        header: 'Rol Académico',
        accessorFn: (row) => row.role || '',
        cell: ({ row }) => (
          <span className="text-xs text-fg">{row.original.role || '—'}</span>
        ),
      },
      {
        id: 'programa',
        header: 'Programa',
        accessorFn: (row) => row.program || '',
        cell: ({ row }) => (
          <span className="text-xs text-fg-muted break-words">
            {row.original.program || '—'}
          </span>
        ),
      },
      {
        id: 'facultad',
        header: 'Facultad',
        accessorFn: (row) =>
          row.faculty
            ? normalizeUnisimonFaculty(row.faculty, row.program, {
                fallback: row.faculty,
              })
            : '',
        cell: ({ row }) => (
          <span className="text-xs text-fg-muted break-words">
            {row.original.faculty
              ? normalizeUnisimonFaculty(row.original.faculty, row.original.program, {
                  fallback: row.original.faculty,
                })
              : '—'}
          </span>
        ),
      },
      {
        id: 'sede',
        header: 'Sede',
        accessorFn: (row) => row.campus || '',
        cell: ({ row }) => (
          <span className="text-xs text-fg">{row.original.campus || '—'}</span>
        ),
      },
      {
        id: 'categoria',
        header: 'Categoría Minciencias',
        accessorFn: (row) => row.category_2024 || '',
        cell: ({ row }) => (
          <Badge
            tone={resolveResearcherCategoryTone(row.original.category_2024)}
            size="sm"
          >
            {row.original.category_2024 || 'Sin categoría'}
          </Badge>
        ),
      },
      {
        id: 'mentorias',
        header: 'Sesiones',
        accessorFn: (row) =>
          baseIndices.sessionsByResearcher.get(row.name.trim().toLowerCase()) ?? 0,
        cell: ({ row }) => {
          const count =
            baseIndices.sessionsByResearcher.get(
              row.original.name.trim().toLowerCase(),
            ) ?? 0;
          return (
            <div
              data-stack-full="true"
              className="w-full flex flex-wrap items-center sm:justify-end gap-2"
            >
              <Badge
                tone={count > 0 ? 'primary' : 'neutral'}
                size="sm"
                className="tabular-nums"
              >
                {count}
              </Badge>
              {!readOnly ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  leftIcon={<Plus className="size-3.5" aria-hidden="true" />}
                  onClick={() =>
                    handleOpenNewMentoria({
                      researcher_name: row.original.name,
                      researcher_faculty: row.original.faculty || '',
                      researcher_category: row.original.category_2024 || '',
                    })
                  }
                >
                  Acompañar
                </Button>
              ) : null}
            </div>
          );
        },
      },
    ],
    [baseIndices.sessionsByResearcher, handleOpenNewMentoria, readOnly],
  );

  const groupColumns = useMemo<ColumnDef<ResearchGroup>[]>(
    () => [
      {
        id: 'codigo',
        header: 'Código / GrupLAC',
        accessorFn: (row) => row.code || '',
        cell: ({ row }) => {
          const meta = scientiMeta[(row.original.code || '').toUpperCase()];
          return (
            <div className="min-w-0 space-y-0.5 sm:whitespace-nowrap">
              <div className="font-mono text-xs font-semibold text-fg">
                {row.original.code || '—'}
              </div>
              {meta?.gruplacUrl ? (
                <a
                  href={meta.gruplacUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-info hover:underline"
                >
                  <span>GrupLAC</span>
                  <ExternalLink className="size-3" aria-hidden="true" />
                </a>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'grupo',
        header: 'Grupo de Investigación',
        accessorFn: (row) => row.name || '',
        cell: ({ row }) => (
          <span className="font-semibold text-xs sm:text-sm text-fg break-words">
            {row.original.name}
          </span>
        ),
      },
      {
        id: 'categoria',
        header: 'Categoría',
        accessorFn: (row) => row.category_2024 || 'Z',
        cell: ({ row }) => (
          <Badge tone={resolveGroupCategoryTone(row.original.category_2024)} size="sm">
            {row.original.category_2024 || '—'}
          </Badge>
        ),
      },
      {
        id: 'lider',
        header: 'Líder Scienti',
        accessorFn: (row) =>
          scientiMeta[(row.code || '').toUpperCase()]?.leaderName || '',
        cell: ({ row }) => {
          const leader =
            scientiMeta[(row.original.code || '').toUpperCase()]?.leaderName;
          return (
            <span className="text-xs font-medium text-fg break-words">
              {leader || '—'}
            </span>
          );
        },
      },
      {
        id: 'mentor',
        header: 'Mentor Publicaciones',
        accessorFn: (row) => row.mentor_name || '',
        cell: ({ row }) => (
          <span className="text-xs text-fg-muted break-words">
            {row.original.mentor_name || 'Sin asignar'}
          </span>
        ),
      },
      {
        id: 'integrantes',
        header: 'Integrantes',
        accessorFn: (row) => Number(row.member_count || 0),
        cell: ({ row }) => (
          <span className="font-mono text-xs tabular-nums text-fg">
            {row.original.member_count
              ? row.original.member_count.toLocaleString('es-CO')
              : '—'}
          </span>
        ),
      },
      {
        id: 'sesiones',
        header: 'Mentorías',
        accessorFn: (row) => baseIndices.sessionsByGroupName.get(row.name) ?? 0,
        cell: ({ row }) => {
          const count = baseIndices.sessionsByGroupName.get(row.original.name) ?? 0;
          return (
            <div
              data-stack-full="true"
              className="w-full flex flex-wrap items-center sm:justify-end gap-2"
            >
              {count > 0 ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="tabular-nums"
                  onClick={() => {
                    setFilterGroup(row.original.name);
                    setActiveTab('registro');
                  }}
                >
                  Ver {count}
                </Button>
              ) : (
                <span className="font-mono text-xs tabular-nums text-fg-subtle">0</span>
              )}
            </div>
          );
        },
      },
    ],
    [scientiMeta, baseIndices.sessionsByGroupName],
  );

  /* ─── Funciones de búsqueda diferida para MetrikDataTable ──────────────── */

  const searchSessionsFn = useCallback((row: MentoringSession, q: string): boolean => {
    const fac = resolveSessionFaculty(row).toLowerCase();
    return Boolean(
      row.researcher_name?.toLowerCase().includes(q) ||
        row.researcher_email?.toLowerCase().includes(q) ||
        row.mentor_name.toLowerCase().includes(q) ||
        row.group_name?.toLowerCase().includes(q) ||
        row.group_code?.toLowerCase().includes(q) ||
        row.contact_method?.toLowerCase().includes(q) ||
        row.observations?.toLowerCase().includes(q) ||
        fac.includes(q),
    );
  }, []);

  const searchResearchersFn = useCallback((row: Researcher, q: string): boolean => {
    const fac = row.faculty
      ? normalizeUnisimonFaculty(row.faculty, row.program, {
          fallback: row.faculty,
        }).toLowerCase()
      : '';
    return Boolean(
      row.name.toLowerCase().includes(q) ||
        row.email?.toLowerCase().includes(q) ||
        row.doc_id?.toLowerCase().includes(q) ||
        row.program?.toLowerCase().includes(q) ||
        row.role?.toLowerCase().includes(q) ||
        row.campus?.toLowerCase().includes(q) ||
        row.category_2024?.toLowerCase().includes(q) ||
        fac.includes(q),
    );
  }, []);

  const searchGroupsFn = useCallback(
    (row: ResearchGroup, q: string): boolean => {
      const leader =
        scientiMeta[(row.code || '').toUpperCase()]?.leaderName?.toLowerCase() || '';
      return Boolean(
        row.name.toLowerCase().includes(q) ||
          row.code?.toLowerCase().includes(q) ||
          leader.includes(q) ||
          row.mentor_name?.toLowerCase().includes(q) ||
          row.category_2024?.toLowerCase().includes(q),
      );
    },
    [scientiMeta],
  );

  /* ─── Guardias RBAC y Carga Inicial ────────────────────────────────────── */

  if (!canAccess) {
    return (
      <MetrikPageShell>
        <EmptyState
          icon={<Lock aria-hidden="true" />}
          title="Acceso restringido"
          description="Tu perfil actual no cuenta con permisos para consultar el módulo de Mentorías de Investigación."
        />
      </MetrikPageShell>
    );
  }

  if (loading && sessions.length === 0) {
    return (
      <MetrikPageShell>
        <MetrikLoadingState kpiCount={5} rows={6} />
      </MetrikPageShell>
    );
  }

  const activeFilterSummaryParts: string[] = [];
  if (filterAction !== 'all') activeFilterSummaryParts.push(`Estado: ${filterAction}`);
  if (!isOwnMentoringOnly && filterMentor !== 'all') {
    activeFilterSummaryParts.push(`Mentor: ${filterMentor}`);
  }
  if (filterFaculty !== 'all') activeFilterSummaryParts.push(`Facultad: ${filterFaculty}`);
  if (filterPlatform !== 'all') {
    activeFilterSummaryParts.push(`Metri-K: ${formatPlatformLabel(filterPlatform)}`);
  }
  if (filterContact !== 'all') {
    activeFilterSummaryParts.push(`Medio: ${formatContactLabel(filterContact)}`);
  }
  if (filterLink !== 'all') {
    activeFilterSummaryParts.push(`Vínculo: ${formatLinkLabel(filterLink)}`);
  }
  if (filterGroup !== 'all') activeFilterSummaryParts.push(`Grupo: ${filterGroup}`);

  const shareSummaryText = `Mentorías Científicas y Grupos Scienti Unisimón: ${analytics.kpis.totalAcciones} acciones (${analytics.kpis.totalMentorias} completadas, ${analytics.kpis.uniqueResearchers} investigadores acompañados).`;

  const parsedSelectedReq = selectedSession
    ? parseDocenteRequestObservations(selectedSession.observations)
    : null;

  const visibleGroupRows = showAllGroupsCard
    ? analytics.groupRows
    : analytics.groupRows.slice(0, 10);

  return (
    <MetrikPageShell>
      {/* 1. Cabecera Ejecutiva Institucional */}
      <MetrikPageHeader
        eyebrow="ACOMPAÑAMIENTO CIENTÍFICO · SCIENTI & METRI-K"
        badgeText={
          readOnly
            ? 'Modo consulta'
            : isOwnMentoringOnly
              ? 'Mis Mentorías · Gestión Propia'
              : `Red de ${analytics.kpis.uniqueMentors || baseIndices.mentorNames.length || 7} mentores`
        }
        badgeTone={readOnly ? 'neutral' : 'primary'}
        title={
          isOwnMentoringOnly
            ? 'Mis Mentorías de Investigación y Publicación'
            : 'Mentorías de Investigación y Publicación'
        }
        description="Asesoría personalizada a docentes investigadores y grupos avalados en Scienti Minciencias en selección de revistas, estructuración de manuscritos y adopción de la plataforma Metri-K."
        metadata={
          mentoringCoordMember ? (
            <span className="inline-flex flex-wrap items-center gap-1.5 text-xs text-fg-muted">
              <UserCheck className="size-3.5 text-primary shrink-0" aria-hidden="true" />
              <span>
                Coordinación:{' '}
                <strong className="font-semibold text-fg">
                  {mentoringCoordMember.canonicalName}
                </strong>
              </span>
              <span className="hidden sm:inline text-fg-subtle">·</span>
              <span className="font-mono text-[11px] text-fg-subtle">
                {mentoringCoordMember.email}
              </span>
            </span>
          ) : undefined
        }
        actions={
          <>
            <MetrikShareViewButton
              title="Mentorías de Investigación y Publicación — SIGED Unisimón"
              summaryText={shareSummaryText}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={exportingExcel}
              leftIcon={<Download className="size-4" aria-hidden="true" />}
              onClick={() => void handleExportExcel()}
            >
              Exportar Excel
            </Button>
            {!readOnly ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={syncingScienti}
                leftIcon={<RefreshCw className="size-4" aria-hidden="true" />}
                onClick={() => void handleSyncScienti()}
              >
                Sync Grupos Scienti
              </Button>
            ) : null}
            {!readOnly ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                leftIcon={<Plus className="size-4" aria-hidden="true" />}
                onClick={() => handleOpenNewMentoria()}
              >
                Nueva Mentoría
              </Button>
            ) : null}
          </>
        }
      />

      {/* Alertas de estado / error */}
      {loadError ? (
        <MetrikErrorState
          message={loadError}
          onRetry={() => void loadData(false)}
        />
      ) : null}

      {statusBanner ? (
        <Alert tone={statusBanner.tone} className="items-start">
          <div className="flex items-start justify-between gap-3 w-full">
            <div className="min-w-0">
              <AlertTitle>{statusBanner.title}</AlertTitle>
              <AlertDescription>{statusBanner.description}</AlertDescription>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Cerrar notificación"
              onClick={() => setStatusBanner(null)}
            >
              <X className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </Alert>
      ) : null}

      {/* 2. Franja Ejecutiva de 5 KPIs Interactivos */}
      <MetrikKpiStrip items={kpiItems} columns={5} />

      {/* 3. Cinta de Filtro Cruzado Activo */}
      <MetrikActiveFilterBar
        visible={hasActiveFilters}
        summary={
          <div className="flex flex-wrap items-center gap-2">
            <span>
              Mostrando <strong>{filteredSessions.length}</strong> de{' '}
              <strong>{scopedSessions.length}</strong> sesiones ({activeFilterSummaryParts.join(' · ')})
            </span>
            {activeTab !== 'registro' ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                rightIcon={<ArrowUpRight className="size-3.5" aria-hidden="true" />}
                onClick={() => setActiveTab('registro')}
                className="h-6 px-2 text-primary"
              >
                Ver en Registro
              </Button>
            ) : null}
          </div>
        }
        onReset={resetAllFilters}
      />

      {/* 4. Navegación por Pestañas Deslizables */}
      <Tabs
        value={activeTab}
        onValueChange={(val) => setActiveTab(val as MentoriasTab)}
        className="w-full min-w-0 space-y-4"
      >
        <MetrikScrollableTabsList>
          <TabsTrigger value="dashboard" className="gap-1.5">
            <BarChart3 className="size-4" aria-hidden="true" />
            <span>
              {isOwnMentoringOnly ? 'Resumen de Mis Mentorías' : 'Analítica y Mentores'}
            </span>
          </TabsTrigger>
          <TabsTrigger value="registro" className="gap-1.5">
            <ClipboardList className="size-4" aria-hidden="true" />
            <span>{isOwnMentoringOnly ? 'Mis Mentorías' : 'Registro'}</span>
            <Badge
              tone={activeTab === 'registro' ? 'primary' : 'neutral'}
              size="sm"
              className="tabular-nums"
            >
              {filteredSessions.length}
            </Badge>
          </TabsTrigger>
          <TabsTrigger value="investigadores" className="gap-1.5">
            <GraduationCap className="size-4" aria-hidden="true" />
            <span>Investigadores</span>
            <Badge
              tone={activeTab === 'investigadores' ? 'primary' : 'neutral'}
              size="sm"
              className="tabular-nums"
            >
              {researchers.length}
            </Badge>
          </TabsTrigger>
          <TabsTrigger value="grupos" className="gap-1.5">
            <Building2 className="size-4" aria-hidden="true" />
            <span>Grupos Scienti</span>
            <Badge
              tone={activeTab === 'grupos' ? 'primary' : 'neutral'}
              size="sm"
              className="tabular-nums"
            >
              {groups.length}
            </Badge>
          </TabsTrigger>
        </MetrikScrollableTabsList>

        {/* ==================== PESTAÑA 1: ANALÍTICA & MENTORES ==================== */}
        <TabsContent value="dashboard" className="space-y-4 mt-0">
          {/* Controles rápidos de segmentación */}
          <Card className="w-full max-w-full min-w-0 rounded-xl">
            <CardContent
              className={cn(
                'p-4 grid grid-cols-1 sm:grid-cols-2 gap-3',
                isOwnMentoringOnly ? 'xl:grid-cols-3' : 'xl:grid-cols-4',
              )}
            >
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="dash-filter-action" className="text-xs text-fg-muted">
                  Acción / Estado
                </Label>
                <Select value={filterAction} onValueChange={setFilterAction}>
                  <SelectTrigger id="dash-filter-action">
                    <SelectValue placeholder="Todas las acciones" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todas las acciones</SelectItem>
                    {ACTIONS.map((a) => (
                      <SelectItem key={a} value={a}>
                        {a}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {!isOwnMentoringOnly ? (
                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="dash-filter-mentor" className="text-xs text-fg-muted">
                    Mentor responsable
                  </Label>
                  <Select value={filterMentor} onValueChange={setFilterMentor}>
                    <SelectTrigger id="dash-filter-mentor">
                      <SelectValue placeholder="Todos los mentores" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todos los mentores</SelectItem>
                      {baseIndices.mentorNames.map((n) => (
                        <SelectItem key={n} value={n}>
                          {n}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : null}

              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="dash-filter-faculty" className="text-xs text-fg-muted">
                  Facultad / Unidad académica
                </Label>
                <Select value={filterFaculty} onValueChange={setFilterFaculty}>
                  <SelectTrigger id="dash-filter-faculty">
                    <SelectValue placeholder="Todas las facultades" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todas las facultades</SelectItem>
                    {baseIndices.faculties.map((f) => (
                      <SelectItem key={f} value={f}>
                        {f}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="dash-filter-platform" className="text-xs text-fg-muted">
                  Registro en Metri-K
                </Label>
                <Select value={filterPlatform} onValueChange={setFilterPlatform}>
                  <SelectTrigger id="dash-filter-platform">
                    <SelectValue placeholder="Todos los estados" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos los estados</SelectItem>
                    {baseIndices.platformOptions.map((p) => (
                      <SelectItem key={p} value={p}>
                        {formatPlatformLabel(p)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>

          {/* Conciliación Proporcional del Portafolio de Acompañamiento */}
          <MetrikSectionCard
            eyebrow="BALANCE OPERATIVO DEL CORTE"
            title="Distribución de Estados de Mentoría y Adopción Metri-K"
            description="Haz clic sobre cualquier tarjeta inferior para filtrar el corte analítico en vivo o saltar al listado detallado."
            actions={
              <Button
                type="button"
                variant="outline"
                size="sm"
                rightIcon={<ArrowUpRight className="size-3.5" aria-hidden="true" />}
                onClick={() => setActiveTab('registro')}
              >
                Auditar {filteredSessions.length} sesiones
              </Button>
            }
          >
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="min-w-0 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-fg">
                    Por estado de la acción de acompañamiento
                  </span>
                  <span className="font-mono tabular-nums text-fg-subtle">
                    {analytics.kpis.totalAcciones} acciones
                  </span>
                </div>
                <MetrikSegmentedBar
                  segments={analytics.actionSegments}
                  ariaLabel="Distribución por estado de la mentoría"
                />
              </div>

              <div className="min-w-0 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-fg">
                    Adopción efectiva en plataforma Metri-K
                  </span>
                  <span className="font-mono tabular-nums text-primary font-semibold">
                    {analytics.adoptionPct}% registrado (Sí)
                  </span>
                </div>
                <MetrikSegmentedBar
                  segments={analytics.platformSegments}
                  ariaLabel="Distribución de adopción en plataforma Metri-K"
                />
              </div>
            </div>
          </MetrikSectionCard>

          {/* Grilla Interactiva Cross-Filtering (cero 1fr 1fr fijo en móvil) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* 1. Mentor (oculto en vista individual de Gestor de Mentoría) */}
            {!isOwnMentoringOnly ? (
              <MetrikCrossFilterCard
                eyebrow="EQUIPO EDITORIAL Y CIENTÍFICO"
                title="Acciones por Mentor"
                icon={<UserCheck aria-hidden="true" />}
                rows={analytics.mentorRows}
                selectedId={filterMentor !== 'all' ? filterMentor : null}
                onSelect={(id) =>
                  setFilterMentor((prev) => (prev === id ? 'all' : id))
                }
                footer={
                  <div className="flex items-center justify-between gap-2 text-xs text-fg-muted">
                    <span>Clic en un mentor para aislar su gestión</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      rightIcon={<ArrowUpRight className="size-3.5" aria-hidden="true" />}
                      onClick={() => setActiveTab('registro')}
                    >
                      Ir a Registro
                    </Button>
                  </div>
                }
              />
            ) : null}

            {/* 2. Facultad */}
            <MetrikCrossFilterCard
              eyebrow="COBERTURA ACADÉMICA UNISIMÓN"
              title="Mentorías por Facultad / Unidad"
              icon={<Building2 aria-hidden="true" />}
              rows={analytics.facultyRows}
              selectedId={filterFaculty !== 'all' ? filterFaculty : null}
              onSelect={(id) =>
                setFilterFaculty((prev) => (prev === id ? 'all' : id))
              }
              footer={
                <div className="flex items-center justify-between gap-2 text-xs text-fg-muted">
                  <span>Facultades homologadas al catálogo institucional</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    rightIcon={<ArrowUpRight className="size-3.5" aria-hidden="true" />}
                    onClick={() => setActiveTab('registro')}
                  >
                    Ir a Registro
                  </Button>
                </div>
              }
            />

            {/* 3. Medio de Contacto */}
            <MetrikCrossFilterCard
              eyebrow="CANAL DE ATENCIÓN"
              title="Preferencias de Contacto"
              icon={<Phone aria-hidden="true" />}
              rows={analytics.contactRows}
              selectedId={filterContact !== 'all' ? filterContact : null}
              onSelect={(id) =>
                setFilterContact((prev) => (prev === id ? 'all' : id))
              }
              footer={
                <MetrikSegmentedBar
                  segments={analytics.contactSegments}
                  showLegend={false}
                  ariaLabel="Proporción por canal de atención"
                />
              }
            />

            {/* 4. Vínculo Investigador - Grupo */}
            <MetrikCrossFilterCard
              eyebrow="ASIGNACIÓN DE RUTA"
              title="Vínculo con Grupo del Mentor"
              icon={<Users aria-hidden="true" />}
              rows={analytics.linkRows}
              selectedId={filterLink !== 'all' ? filterLink : null}
              onSelect={(id) =>
                setFilterLink((prev) => (prev === id ? 'all' : id))
              }
              footer={
                <MetrikSegmentedBar
                  segments={analytics.linkSegments}
                  showLegend={false}
                  ariaLabel="Proporción por vínculo con el grupo"
                />
              }
            />

            {/* 5. Estado de Adopción Metri-K */}
            <MetrikCrossFilterCard
              eyebrow="TRAZABILIDAD EN PLATAFORMA"
              title="Estado de Registro en Metri-K"
              icon={<Activity aria-hidden="true" />}
              rows={analytics.platformRows}
              selectedId={filterPlatform !== 'all' ? filterPlatform : null}
              onSelect={(id) =>
                setFilterPlatform((prev) => (prev === id ? 'all' : id))
              }
              footer={
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-fg-muted">Índice de registro efectivo</span>
                    <span className="font-mono font-semibold tabular-nums text-fg">
                      {analytics.adoptionPct}%
                    </span>
                  </div>
                  <Progress value={analytics.adoptionPct} tone="primary" />
                </div>
              }
            />

            {/* 6. Idoneidad y Concordancia Grupo Asignado */}
            <MetrikSectionCard
              eyebrow="GOBERNANZA DE GRUPOS SCIENTI"
              title="Idoneidad y Concordancia Mentor — Grupo"
              description="Evaluación de sesiones atendidas dentro del grupo asignado y correspondencia frente al mentor titular en Scienti."
              actions={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setFilterLink((prev) =>
                      prev === 'Grupo asignado' ? 'all' : 'Grupo asignado',
                    )
                  }
                >
                  {filterLink === 'Grupo asignado'
                    ? 'Quitar filtro Grupo asignado'
                    : 'Filtrar Grupo asignado'}
                </Button>
              }
            >
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-fg inline-flex items-center gap-1.5">
                      <ShieldCheck className="size-4 text-success" aria-hidden="true" />
                      <span>Atención en grupo asignado declarado</span>
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-fg">
                      {analytics.idoneidadGrupoPct}%
                    </span>
                  </div>
                  <Progress value={analytics.idoneidadGrupoPct} tone="success" />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-fg">
                      Concordancia directa con mentor titular del grupo Scienti
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-fg">
                      {analytics.mentorGroupConcordancePct}%
                    </span>
                  </div>
                  <Progress value={analytics.mentorGroupConcordancePct} tone="primary" />
                  <p className="text-[11px] text-fg-muted tabular-nums">
                    {analytics.evaluatedMentorGroupCount > 0
                      ? `${analytics.concordantMentorGroupCount} de ${analytics.evaluatedMentorGroupCount} sesiones con grupo vinculado coinciden con el mentor titular asignado.`
                      : 'Selecciona un grupo con mentor titular para auditar su concordancia.'}
                  </p>
                </div>

                <MetrikSegmentedBar
                  segments={analytics.linkSegments}
                  ariaLabel="Idoneidad de vínculo con el grupo asignado"
                />
              </div>
            </MetrikSectionCard>
          </div>

          {/* Grilla Inferior: Gráfico Recharts Apilado por Mentor (solo vista transversal) + Ranking Interactivo por Grupo */}
          <div
            className={cn(
              'grid grid-cols-1 gap-4',
              isOwnMentoringOnly ? 'lg:grid-cols-1' : 'lg:grid-cols-2',
            )}
          >
            {!isOwnMentoringOnly ? (
              <MetrikSectionCard
                eyebrow="DESEMPEÑO POR MENTOR"
                title="Adopción Plataforma Metri-K por Mentor"
                description="Comparativo apilado de registros efectivos, pendientes y casos no aplicables por mentor."
              >
                {analytics.mentorPlatformChartData.length > 0 ? (
                  <div className="space-y-3">
                    <div className="h-64 sm:h-72 w-full min-w-0">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={analytics.mentorPlatformChartData}
                          layout="vertical"
                          margin={{ top: 4, right: 16, left: 0, bottom: 4 }}
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            stroke={METRIK_CHART_COLORS.border}
                            horizontal={false}
                          />
                          <XAxis
                            type="number"
                            allowDecimals={false}
                            tick={METRIK_CHART_AXIS_TICK}
                            axisLine={{ stroke: METRIK_CHART_COLORS.border }}
                            tickLine={false}
                          />
                          <YAxis
                            type="category"
                            dataKey="shortName"
                            width={108}
                            tick={METRIK_CHART_AXIS_TICK}
                            axisLine={false}
                            tickLine={false}
                          />
                          <RechartsTooltip contentStyle={METRIK_CHART_TOOLTIP_STYLE} />
                          <Bar
                            dataKey="registrado"
                            name="Registrado (Sí)"
                            stackId="metrik"
                            fill={METRIK_CHART_COLORS.teal}
                          />
                          <Bar
                            dataKey="pendiente"
                            name="Pendiente"
                            stackId="metrik"
                            fill={METRIK_CHART_COLORS.amber}
                          />
                          <Bar
                            dataKey="noAplica"
                            name="No aplica"
                            stackId="metrik"
                            fill={METRIK_CHART_COLORS.slate}
                          />
                          <Bar
                            dataKey="bloqueado"
                            name="Restringido / Sin reg."
                            stackId="metrik"
                            fill={METRIK_CHART_COLORS.coral}
                            radius={[0, 4, 4, 0]}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2 border-t border-border text-xs text-fg-muted">
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className="size-2.5 rounded-full bg-primary"
                        />
                        <span>Registrado (Sí)</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className="size-2.5 rounded-full bg-warning"
                        />
                        <span>Pendiente</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className="size-2.5 rounded-full bg-border-strong"
                        />
                        <span>No aplica</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className="size-2.5 rounded-full bg-danger"
                        />
                        <span>Restringido / Sin reg.</span>
                      </span>
                    </div>
                  </div>
                ) : (
                  <EmptyState
                    title="Sin sesiones en el corte actual"
                    description="Restablece los filtros activos para visualizar el comparativo por mentor."
                  />
                )}
              </MetrikSectionCard>
            ) : null}

            {/* 7. Grupo de Investigación */}
            <MetrikCrossFilterCard
              eyebrow="GRUPOS AVALADOS EN RUTA"
              title="Mentorías por Grupo de Investigación"
              icon={<GraduationCap aria-hidden="true" />}
              rows={visibleGroupRows}
              selectedId={filterGroup !== 'all' ? filterGroup : null}
              onSelect={(id) =>
                setFilterGroup((prev) => (prev === id ? 'all' : id))
              }
              footer={
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  {analytics.groupRows.length > 10 ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setShowAllGroupsCard((prev) => !prev)}
                    >
                      {showAllGroupsCard
                        ? 'Mostrar top 10 grupos'
                        : `Ver los ${analytics.groupRows.length} grupos`}
                    </Button>
                  ) : (
                    <span className="text-xs text-fg-muted tabular-nums">
                      {analytics.groupRows.length} grupos con sesiones registradas
                    </span>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    rightIcon={<ArrowUpRight className="size-3.5" aria-hidden="true" />}
                    onClick={() => setActiveTab('registro')}
                  >
                    Ver sesiones filtradas
                  </Button>
                </div>
              }
            />
          </div>
        </TabsContent>

        {/* ==================== PESTAÑA 2: REGISTRO DE SESIONES ==================== */}
        <TabsContent value="registro" className="space-y-4 mt-0">
          <MetrikChipFilterBar
            items={registroChipItems}
            value={filterAction}
            onChange={setFilterAction}
            ariaLabel="Filtrar sesiones por estado"
          />

          <MetrikSectionCard
            eyebrow="BITÁCORA OPERATIVA DE ACOMPAÑAMIENTO"
            title="Registro de Sesiones y Solicitudes Docentes"
            description="Consulta, filtra y gestiona las sesiones de mentoría científica, solicitudes radicadas desde Mi Panel 360° y estado en Metri-K."
          >
            <MetrikDataTable
              columns={sessionColumns}
              data={filteredSessions}
              resetKey={tableResetKey}
              searchFn={searchSessionsFn}
              searchPlaceholder="Buscar por investigador, mentor, facultad, grupo u observación..."
              searchAriaLabel="Buscar sesiones de mentoría"
              pageSize={TABLE_PAGE_SIZE}
              stackOnMobile
              emptyTitle="No se encontraron sesiones de mentoría"
              emptyDescription="Ajusta la búsqueda o restablece los filtros cruzados activos."
              onClearFilters={hasActiveFilters ? resetAllFilters : undefined}
            />
          </MetrikSectionCard>
        </TabsContent>

        {/* ==================== PESTAÑA 3: INVESTIGADORES ==================== */}
        <TabsContent value="investigadores" className="space-y-4 mt-0">
          <MetrikSectionCard
            eyebrow="DIRECTORIO INSTITUCIONAL DE INVESTIGACIÓN"
            title="Investigadores Unisimón"
            description={`Listado completo paginado de ${researchers.length.toLocaleString(
              'es-CO',
            )} docentes investigadores con categoría Minciencias y trazabilidad de sesiones.`}
          >
            <MetrikDataTable
              columns={researcherColumns}
              data={researchers}
              searchFn={searchResearchersFn}
              searchPlaceholder="Buscar por nombre, correo, documento, programa, sede o facultad..."
              searchAriaLabel="Buscar investigadores"
              pageSize={TABLE_PAGE_SIZE}
              stackOnMobile
              emptyTitle="No se encontraron investigadores"
              emptyDescription="Verifica el término de búsqueda ingresado."
            />
          </MetrikSectionCard>
        </TabsContent>

        {/* ==================== PESTAÑA 4: GRUPOS SCIENTI ==================== */}
        <TabsContent value="grupos" className="space-y-4 mt-0">
          <MetrikSectionCard
            eyebrow="CONVOCATORIA NACIONAL MINCIENCIAS · SCIENTI"
            title="Grupos de Investigación Avalados"
            description={`Portafolio institucional de ${groups.length.toLocaleString(
              'es-CO',
            )} grupos avalados con enlace directo a GrupLAC, líder Scienti y mentor asignado.`}
          >
            <MetrikDataTable
              columns={groupColumns}
              data={groups}
              searchFn={searchGroupsFn}
              searchPlaceholder="Buscar por nombre del grupo, código COL, categoría, líder o mentor..."
              searchAriaLabel="Buscar grupos de investigación Scienti"
              pageSize={TABLE_PAGE_SIZE}
              stackOnMobile
              emptyTitle="No se encontraron grupos de investigación"
              emptyDescription="Intenta con otro código COL, nombre de grupo o sincroniza con Scienti."
            />
          </MetrikSectionCard>
        </TabsContent>
      </Tabs>

      {/* ==================== SHEET 1: DETALLE / GESTIÓN DE ENCARGO ==================== */}
      <MetrikResponsiveSheet
        open={Boolean(selectedSession)}
        onOpenChange={(open) => {
          if (!open) setSelectedSession(null);
        }}
        eyebrow={
          selectedSession
            ? `ENCARGO DE MENTORÍA · ${formatSessionDate(selectedSession.session_date)}`
            : 'ENCARGO DE MENTORÍA'
        }
        title="Detalle y Gestión del Encargo"
        description={
          selectedSession
            ? `Investigador: ${
                selectedSession.researcher_name || 'Sin especificar'
              } · Medio: ${selectedSession.contact_method || 'Por definir'}`
            : undefined
        }
        desktopClassName="sm:max-w-2xl"
        footer={
          selectedSession ? (
            <div className="w-full flex flex-wrap items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setSelectedSession(null)}
              >
                Cerrar
              </Button>
              {!readOnly ? (
                <Button
                  type="button"
                  variant="primary"
                  loading={savingEdit}
                  onClick={() => void handleSaveSessionEdit()}
                >
                  Guardar cambios
                </Button>
              ) : null}
            </div>
          ) : undefined
        }
      >
        {selectedSession ? (
          <div className="space-y-4">
            {/* Cinta de estado + botón nativo de compartir ficha */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={resolveActionBadgeTone(selectedSession.action)} dot>
                  {selectedSession.action}
                </Badge>
                <Badge tone={resolvePlatformBadgeTone(selectedSession.platform_status)}>
                  Metri-K: {selectedSession.platform_status || 'Sin registro'}
                </Badge>
              </div>
              <MetrikNativeShareButton
                title={`Mentoría Científica — ${
                  selectedSession.researcher_name || 'Investigador Unisimón'
                }`}
                text={`Encargo de Mentoría (${selectedSession.action}) · Fecha: ${formatSessionDate(
                  selectedSession.session_date,
                )} · Investigador: ${
                  selectedSession.researcher_name || '—'
                } (${resolveSessionFaculty(selectedSession)}) · Mentor: ${
                  selectedSession.mentor_name
                }${
                  selectedSession.group_name
                    ? ` · Grupo: ${selectedSession.group_name}`
                    : ''
                }`}
                url={
                  typeof window !== 'undefined'
                    ? `${window.location.origin}/mentorias?tab=registro&sessionId=${selectedSession.id}`
                    : undefined
                }
                label="Compartir ficha"
              />
            </div>

            {/* Ficha resumen del investigador y grupo */}
            <div className="rounded-xl border border-border bg-surface-muted/50 p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="min-w-0 space-y-0.5">
                <span className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle block">
                  Investigador solicitante
                </span>
                <div className="font-semibold text-sm text-fg break-words">
                  {selectedSession.researcher_name || '—'}
                </div>
                {selectedSession.researcher_email ? (
                  <div className="text-info break-all">
                    {selectedSession.researcher_email}
                  </div>
                ) : null}
              </div>

              <div className="min-w-0 space-y-0.5">
                <span className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle block">
                  Facultad / Categoría
                </span>
                <div className="font-semibold text-fg break-words">
                  {resolveSessionFaculty(selectedSession)}
                </div>
                <div className="text-fg-muted">
                  {selectedSession.researcher_category || 'Docente Investigador'}
                </div>
              </div>

              <div className="min-w-0 space-y-0.5">
                <span className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle block">
                  Grupo Scienti
                </span>
                <div className="font-semibold text-fg break-words">
                  {selectedSession.group_name || 'Sin grupo registrado'}
                </div>
                {selectedSession.group_code ? (
                  <div className="font-mono text-[11px] text-fg-subtle">
                    {selectedSession.group_code}
                  </div>
                ) : null}
              </div>

              <div className="min-w-0 space-y-0.5">
                <span className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle block">
                  Mentor asignado
                </span>
                <div className="font-semibold text-primary break-words">
                  {selectedSession.mentor_name}
                </div>
                {selectedSession.researcher_link ? (
                  <div className="text-fg-muted">{selectedSession.researcher_link}</div>
                ) : null}
              </div>
            </div>

            {/* Solicitud radicada desde Mi Panel 360° u observaciones */}
            {parsedSelectedReq?.isDocenteRequest ? (
              <Alert tone="warning">
                <AlertTitle>
                  Solicitud radicada por el docente desde Mi Panel 360°
                </AlertTitle>
                <AlertDescription className="space-y-1.5 mt-1">
                  <p className="font-semibold text-fg">
                    Tema requerido: {parsedSelectedReq.topic}
                  </p>
                  {parsedSelectedReq.researcherNotes ? (
                    <p className="whitespace-pre-wrap">
                      <strong>Notas del investigador:</strong>{' '}
                      {parsedSelectedReq.researcherNotes}
                    </p>
                  ) : null}
                </AlertDescription>
              </Alert>
            ) : selectedSession.observations ? (
              <Alert tone="info">
                <AlertTitle>Observaciones registradas</AlertTitle>
                <AlertDescription className="whitespace-pre-wrap mt-1">
                  {selectedSession.observations}
                </AlertDescription>
              </Alert>
            ) : null}

            {/* Gestión operativa y bitácora (si no es solo lectura) */}
            {!readOnly ? (
              <div className="space-y-4">
                {selectedSession.action !== 'Mentoría completada' ? (
                  <Alert tone="success" className="items-start">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 w-full">
                      <div className="min-w-0">
                        <AlertTitle>
                          ¿Ya realizaste esta sesión de acompañamiento?
                        </AlertTitle>
                        <AlertDescription>
                          Registra tu bitácora abajo (opcional) y márcala como Mentoría
                          completada en 1 clic.
                        </AlertDescription>
                      </div>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        loading={savingEdit}
                        leftIcon={
                          <CheckCircle2
                            className="size-4 text-success"
                            aria-hidden="true"
                          />
                        }
                        onClick={() =>
                          void handleSaveSessionEdit('Mentoría completada')
                        }
                        className="shrink-0"
                      >
                        Marcar como completada
                      </Button>
                    </div>
                  </Alert>
                ) : null}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="min-w-0 space-y-1.5">
                    <Label htmlFor="edit-action" required>
                      Estado / Acción
                    </Label>
                    <Select
                      value={editForm.action}
                      onValueChange={(val) =>
                        setEditForm((prev) => ({ ...prev, action: val }))
                      }
                    >
                      <SelectTrigger id="edit-action">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ACTIONS.map((a) => (
                          <SelectItem key={a} value={a}>
                            {a}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="min-w-0 space-y-1.5">
                    <Label htmlFor="edit-session-date" required>
                      Fecha de la sesión
                    </Label>
                    <Input
                      id="edit-session-date"
                      type="date"
                      value={editForm.session_date}
                      onChange={(e) =>
                        setEditForm((prev) => ({
                          ...prev,
                          session_date: e.target.value,
                        }))
                      }
                    />
                  </div>

                  <div className="min-w-0 space-y-1.5">
                    <Label htmlFor="edit-contact-method">Medio efectivo</Label>
                    <Select
                      value={editForm.contact_method || NONE_SENTINEL}
                      onValueChange={(val) =>
                        setEditForm((prev) => ({
                          ...prev,
                          contact_method: val === NONE_SENTINEL ? '' : val,
                        }))
                      }
                    >
                      <SelectTrigger id="edit-contact-method">
                        <SelectValue placeholder="Seleccionar medio..." />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NONE_SENTINEL}>Sin especificar</SelectItem>
                        {CONTACT_METHODS.map((c) => (
                          <SelectItem key={c} value={c}>
                            {c}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="min-w-0 space-y-1.5">
                    <Label htmlFor="edit-platform-status">
                      Registro en Plataforma Metri-K
                    </Label>
                    <Select
                      value={editForm.platform_status}
                      onValueChange={(val) =>
                        setEditForm((prev) => ({ ...prev, platform_status: val }))
                      }
                    >
                      <SelectTrigger id="edit-platform-status">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PLATFORM_STATUSES.map((s) => (
                          <SelectItem key={s} value={s}>
                            {s}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="min-w-0 space-y-1.5">
                    <Label htmlFor="edit-researcher-link">Vínculo con grupo</Label>
                    <Select
                      value={editForm.researcher_link || NONE_SENTINEL}
                      onValueChange={(val) =>
                        setEditForm((prev) => ({
                          ...prev,
                          researcher_link: val === NONE_SENTINEL ? '' : val,
                        }))
                      }
                    >
                      <SelectTrigger id="edit-researcher-link">
                        <SelectValue placeholder="Seleccionar vínculo..." />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NONE_SENTINEL}>Sin especificar</SelectItem>
                        {RESEARCHER_LINKS.map((l) => (
                          <SelectItem key={l} value={l}>
                            {l}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="min-w-0 space-y-1.5">
                    <Label htmlFor="edit-group-code">Grupo Scienti</Label>
                    <Select
                      value={editForm.group_code || NONE_SENTINEL}
                      onValueChange={(val) => {
                        if (val === NONE_SENTINEL) {
                          setEditForm((prev) => ({
                            ...prev,
                            group_code: '',
                            group_name: '',
                          }));
                        } else {
                          const found = baseIndices.uniqueGroupsForSelect.find(
                            (g) => g.code === val,
                          );
                          setEditForm((prev) => ({
                            ...prev,
                            group_code: val,
                            group_name: found?.name || prev.group_name,
                          }));
                        }
                      }}
                    >
                      <SelectTrigger id="edit-group-code">
                        <SelectValue placeholder="Seleccionar grupo..." />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NONE_SENTINEL}>Sin grupo asignado</SelectItem>
                        {baseIndices.uniqueGroupsForSelect.map((g) => (
                          <SelectItem key={g.id} value={g.code}>
                            {g.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="min-w-0 space-y-1.5 sm:col-span-2">
                    <Label htmlFor="edit-mentor-name">Mentor responsable</Label>
                    <Select
                      disabled={isOwnMentoringOnly}
                      value={
                        (isOwnMentoringOnly
                          ? lockedOwnMentorName
                          : editForm.mentor_name) || NONE_SENTINEL
                      }
                      onValueChange={(val) => {
                        if (isOwnMentoringOnly) return;
                        setEditForm((prev) => ({
                          ...prev,
                          mentor_name: val === NONE_SENTINEL ? '' : val,
                        }));
                      }}
                    >
                      <SelectTrigger id="edit-mentor-name">
                        <SelectValue placeholder="Seleccionar mentor..." />
                      </SelectTrigger>
                      <SelectContent>
                        {formMentorOptions.map((n) => (
                          <SelectItem key={n} value={n}>
                            {n}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="min-w-0 space-y-1.5 sm:col-span-2">
                    <Label htmlFor="edit-mentor-notes">
                      {parsedSelectedReq?.isDocenteRequest
                        ? 'Bitácora / Compromisos / Acta del Mentor'
                        : 'Observaciones de la sesión'}
                    </Label>
                    <Textarea
                      id="edit-mentor-notes"
                      rows={3}
                      placeholder="Ej: Se revisó selección de revista Q1 en Scopus, estructura IMRyD y actualización de perfil en Metri-K..."
                      value={
                        parsedSelectedReq?.isDocenteRequest
                          ? editForm.mentor_notes
                          : editForm.raw_observations
                      }
                      onChange={(e) =>
                        parsedSelectedReq?.isDocenteRequest
                          ? setEditForm((prev) => ({
                              ...prev,
                              mentor_notes: e.target.value,
                            }))
                          : setEditForm((prev) => ({
                              ...prev,
                              raw_observations: e.target.value,
                            }))
                      }
                    />
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </MetrikResponsiveSheet>

      {/* ==================== SHEET 2: NUEVA MENTORÍA ==================== */}
      <MetrikResponsiveSheet
        open={showForm}
        onOpenChange={setShowForm}
        eyebrow="REGISTRO DE ACOMPAÑAMIENTO"
        title="Nueva Mentoría Científica"
        description="Registra una sesión completada, agendada o invitación enviada a un docente investigador o grupo Scienti."
        desktopClassName="sm:max-w-xl"
        footer={
          <div className="w-full flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowForm(false)}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              form="new-mentoria-form"
              variant="primary"
              loading={submittingForm}
              leftIcon={<Plus className="size-4" aria-hidden="true" />}
            >
              Registrar mentoría
            </Button>
          </div>
        }
      >
        <form
          id="new-mentoria-form"
          onSubmit={(e) => void handleSubmit(e)}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="new-session-date" required>
                Fecha
              </Label>
              <Input
                id="new-session-date"
                type="date"
                required
                value={formData.session_date}
                onChange={(e) =>
                  setFormData((prev) => ({ ...prev, session_date: e.target.value }))
                }
              />
            </div>

            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="new-action" required>
                Acción
              </Label>
              <Select
                value={formData.action}
                onValueChange={(val) =>
                  setFormData((prev) => ({ ...prev, action: val }))
                }
              >
                <SelectTrigger id="new-action">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ACTIONS.map((a) => (
                    <SelectItem key={a} value={a}>
                      {a}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="new-contact-method">Medio de contacto</Label>
              <Select
                value={formData.contact_method || NONE_SENTINEL}
                onValueChange={(val) =>
                  setFormData((prev) => ({
                    ...prev,
                    contact_method: val === NONE_SENTINEL ? '' : val,
                  }))
                }
              >
                <SelectTrigger id="new-contact-method">
                  <SelectValue placeholder="Seleccionar medio..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE_SENTINEL}>Seleccionar...</SelectItem>
                  {CONTACT_METHODS.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="new-mentor-name" required>
                Mentor
              </Label>
              <Select
                disabled={isOwnMentoringOnly}
                value={
                  (isOwnMentoringOnly
                    ? lockedOwnMentorName
                    : formData.mentor_name) || NONE_SENTINEL
                }
                onValueChange={(val) => {
                  if (isOwnMentoringOnly) return;
                  setFormData((prev) => ({
                    ...prev,
                    mentor_name: val === NONE_SENTINEL ? '' : val,
                  }));
                }}
              >
                <SelectTrigger id="new-mentor-name">
                  <SelectValue placeholder="Seleccionar mentor..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE_SENTINEL}>Seleccionar...</SelectItem>
                  {formMentorOptions.map((n) => (
                    <SelectItem key={n} value={n}>
                      {n}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="min-w-0 space-y-1.5 sm:col-span-2">
              <Label htmlFor="new-researcher-name" required>
                Investigador
              </Label>
              <Input
                id="new-researcher-name"
                type="text"
                required
                list="mentorias-researchers-datalist"
                value={formData.researcher_name}
                onChange={(e) => {
                  const val = e.target.value;
                  const matched = researchers.find((x) => x.name === val);
                  if (matched) {
                    setFormData((prev) => ({
                      ...prev,
                      researcher_name: matched.name,
                      researcher_faculty: matched.faculty || '',
                      researcher_category: matched.category_2024 || '',
                    }));
                  } else {
                    setFormData((prev) => ({ ...prev, researcher_name: val }));
                  }
                }}
                placeholder="Escribe o busca el nombre del investigador..."
              />
              <datalist id="mentorias-researchers-datalist">
                {researchers.map((r) => (
                  <option key={r.id} value={r.name} />
                ))}
              </datalist>
              {formData.researcher_faculty || formData.researcher_category ? (
                <div className="text-[11px] text-fg-muted">
                  Detectado:{' '}
                  {formData.researcher_faculty
                    ? normalizeUnisimonFaculty(formData.researcher_faculty, null, {
                        fallback: formData.researcher_faculty,
                      })
                    : 'Facultad por definir'}
                  {formData.researcher_category
                    ? ` · ${formData.researcher_category}`
                    : ''}
                </div>
              ) : null}
            </div>

            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="new-researcher-link">Vínculo con grupo</Label>
              <Select
                value={formData.researcher_link || NONE_SENTINEL}
                onValueChange={(val) =>
                  setFormData((prev) => ({
                    ...prev,
                    researcher_link: val === NONE_SENTINEL ? '' : val,
                  }))
                }
              >
                <SelectTrigger id="new-researcher-link">
                  <SelectValue placeholder="Seleccionar vínculo..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE_SENTINEL}>Seleccionar...</SelectItem>
                  {RESEARCHER_LINKS.map((l) => (
                    <SelectItem key={l} value={l}>
                      {l}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="new-group-code">Grupo Scienti</Label>
              <Select
                value={formData.group_code || NONE_SENTINEL}
                onValueChange={(val) => {
                  if (val === NONE_SENTINEL) {
                    setFormData((prev) => ({
                      ...prev,
                      group_code: '',
                      group_name: '',
                    }));
                  } else {
                    const g = baseIndices.uniqueGroupsForSelect.find(
                      (x) => x.code === val,
                    );
                    setFormData((prev) => ({
                      ...prev,
                      group_code: val,
                      group_name: g?.name || '',
                    }));
                  }
                }}
              >
                <SelectTrigger id="new-group-code">
                  <SelectValue placeholder="Seleccionar grupo..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE_SENTINEL}>Seleccionar...</SelectItem>
                  {baseIndices.uniqueGroupsForSelect.map((g) => (
                    <SelectItem key={g.id} value={g.code}>
                      {g.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="min-w-0 space-y-1.5 sm:col-span-2">
              <Label htmlFor="new-platform-status">
                Registro en plataforma Metri-K
              </Label>
              <Select
                value={formData.platform_status}
                onValueChange={(val) =>
                  setFormData((prev) => ({ ...prev, platform_status: val }))
                }
              >
                <SelectTrigger id="new-platform-status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PLATFORM_STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="min-w-0 space-y-1.5 sm:col-span-2">
              <Label htmlFor="new-observations">Observaciones / Compromisos</Label>
              <Textarea
                id="new-observations"
                rows={3}
                value={formData.observations}
                onChange={(e) =>
                  setFormData((prev) => ({ ...prev, observations: e.target.value }))
                }
                placeholder="Notas adicionales, acuerdos y revista objetivo..."
              />
            </div>
          </div>
        </form>
      </MetrikResponsiveSheet>
    </MetrikPageShell>
  );
}
