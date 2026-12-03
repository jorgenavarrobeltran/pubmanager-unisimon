'use client';

import { useState, useEffect, useCallback, useMemo, useRef, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { OFFICIAL_UNISIMON_FACULTIES, normalizeUnisimonFaculty } from '@/lib/unisimonFaculties';
import {
  Handshake, Plus, Search, BarChart3, TrendingUp,
  ChevronLeft, ChevronRight, X, GraduationCap, Building2,
  UserCheck, ClipboardList, Phone, Users, Filter,
  PieChart, BarChart2, Activity, RefreshCw, ExternalLink, CheckCircle2, Eye,
} from 'lucide-react';

/* ---------- types ---------- */
interface MentoringSession {
  id: string; session_date: string; action: string; contact_method: string | null;
  mentor_name: string; researcher_name: string | null; researcher_email: string | null;
  researcher_faculty: string | null; researcher_category: string | null;
  researcher_projected_category: string | null; researcher_link: string | null;
  researcher_role: string | null; researcher_program: string | null;
  group_name: string | null; group_code: string | null; group_category: string | null;
  platform_status: string | null; observations: string | null; created_at: string;
}
interface Researcher {
  id: string; doc_id: string | null; name: string; email: string | null;
  role: string | null; campus: string | null; program: string | null;
  faculty: string | null; category_2024: string | null; projected_category: string | null;
}
interface ResearchGroup {
  id: string; code: string; name: string; category_2024: string | null;
  mentor_name: string | null; member_count: number;
}

/* ---------- constants ---------- */
const ACTIONS = ['Mentoría completada', 'Invitación enviada', 'Mentoría agendada', 'Cierre'];
const CONTACT_METHODS = ['Llamada', 'Correo', 'WhatsApp', 'Teams', 'Presencial'];
const PLATFORM_STATUSES = ['Sí', 'No aplica', 'Pendiente', 'No permitido por el sistema'];
const RESEARCHER_LINKS = ['Grupo asignado', 'Otro grupo', 'Sin grupo'];

const ACTION_COLORS: Record<string, string> = {
  'Mentoría completada': '#43A047', 'Invitación enviada': '#1E88E5',
  'Mentoría agendada': '#FB8C00', 'Cierre': '#8E24AA',
};

const CONTACT_COLORS: Record<string, string> = {
  'Presencial': '#43A047', 'Teams': '#5C6BC0', 'WhatsApp': '#66BB6A',
  'Llamada': '#FB8C00', 'Correo': '#EF5350', '': '#BDBDBD',
};

const LINK_COLORS: Record<string, string> = {
  'Grupo asignado': '#1E88E5', 'Otro grupo': '#EF5350', 'Sin grupo': '#FB8C00', '': '#BDBDBD',
};

const PLATFORM_COLORS: Record<string, string> = {
  'Sí': '#43A047', 'No aplica': '#78909C', 'Pendiente': '#FB8C00',
  'No permitido por el sistema': '#EF5350', '': '#BDBDBD',
};

const PAGE_SIZE = 20;

/* ---------- helpers ---------- */
/* ChipFilter removed — using inline dropdowns instead */

function DonutChart({ data, colors, size = 160 }: { data: [string, number][]; colors: Record<string, string>; size?: number }) {
  const total = data.reduce((a, b) => a + b[1], 0);
  if (total === 0) return null;
  const r = size / 2; const innerR = r * 0.6; const cx = r; const cy = r;
  let cumAngle = -Math.PI / 2;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        {data.map(([label, count]) => {
          const angle = (count / total) * 2 * Math.PI;
          const startAngle = cumAngle;
          cumAngle += angle;
          const endAngle = cumAngle;
          const largeArc = angle > Math.PI ? 1 : 0;
          const x1 = cx + r * Math.cos(startAngle); const y1 = cy + r * Math.sin(startAngle);
          const x2 = cx + r * Math.cos(endAngle); const y2 = cy + r * Math.sin(endAngle);
          const ix1 = cx + innerR * Math.cos(endAngle); const iy1 = cy + innerR * Math.sin(endAngle);
          const ix2 = cx + innerR * Math.cos(startAngle); const iy2 = cy + innerR * Math.sin(startAngle);
          const d = `M${x1},${y1} A${r},${r} 0 ${largeArc},1 ${x2},${y2} L${ix1},${iy1} A${innerR},${innerR} 0 ${largeArc},0 ${ix2},${iy2} Z`;
          return <path key={label} d={d} fill={colors[label] || '#ccc'} stroke="white" strokeWidth="2" />;
        })}
        <text x={cx} y={cy - 6} textAnchor="middle" style={{ fontSize: '22px', fontWeight: 800, fill: 'var(--text-primary)' }}>{total}</text>
        <text x={cx} y={cy + 12} textAnchor="middle" style={{ fontSize: '9px', fill: 'var(--gray-500)' }}>total</text>
      </svg>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        {data.map(([label, count]) => {
          const pct = Math.round((count / total) * 100);
          return (
            <div key={label} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px' }}>
              <span style={{ width: '10px', height: '10px', borderRadius: '3px', background: colors[label] || '#ccc', flexShrink: 0 }} />
              <span style={{ color: 'var(--gray-600)' }}>{label || '(en blanco)'}</span>
              <span style={{ fontWeight: 700, marginLeft: 'auto' }}>{pct}%</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function HBar({ label, value, max, color }: { label: string; value: number; max: number; color: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
      <div style={{ flex: '0 0 180px', fontSize: '11px', fontWeight: 500, color: 'var(--gray-700)', textAlign: 'right', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={label}>
        {label}
      </div>
      <div style={{ flex: 1, height: '16px', borderRadius: '4px', background: 'var(--gray-100)', position: 'relative' }}>
        <div style={{ height: '100%', borderRadius: '4px', width: `${(value / max) * 100}%`, background: color, transition: 'width 0.5s ease', minWidth: value > 0 ? '2px' : '0' }} />
      </div>
      <span style={{ flex: '0 0 28px', fontSize: '11px', fontWeight: 700, color: 'var(--text-primary)', textAlign: 'right' }}>{value}</span>
    </div>
  );
}

function StackedBar({ label, segments, max }: { label: string; segments: { value: number; color: string; label: string }[]; max: number }) {
  const total = segments.reduce((a, s) => a + s.value, 0);
  return (
    <div style={{ marginBottom: '8px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', marginBottom: '3px' }}>
        <span style={{ fontWeight: 500 }}>{label}</span>
        <span style={{ fontWeight: 700, color: 'var(--gray-500)' }}>{total}</span>
      </div>
      <div style={{ display: 'flex', height: '14px', borderRadius: '4px', overflow: 'hidden', background: 'var(--gray-100)' }}>
        {segments.map((seg, i) => (
          seg.value > 0 ? (
            <div key={i} title={`${seg.label}: ${seg.value}`}
              style={{ width: `${(seg.value / max) * 100}%`, background: seg.color, transition: 'width 0.4s' }} />
          ) : null
        ))}
      </div>
    </div>
  );
}

function parseDocenteRequestObservations(obs: string | null): {
  isDocenteRequest: boolean;
  topic: string | null;
  researcherNotes: string;
  mentorNotes: string;
} {
  const raw = (obs || '').trim();
  if (!raw) return { isDocenteRequest: false, topic: null, researcherNotes: '', mentorNotes: '' };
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

/* ========== MAIN PAGE ========== */
export default function MentoriasPage() {
  return (
    <Suspense fallback={<div className="page-container" style={{ padding: '48px', textAlign: 'center', color: 'var(--gray-400)' }}>Cargando Mentorías...</div>}>
      <MentoriasPageContent />
    </Suspense>
  );
}

function MentoriasPageContent() {
  const { profile, hasAccess, isReadOnly } = useAuth();
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState<'dashboard' | 'registro' | 'investigadores' | 'grupos'>('dashboard');
  const [sessions, setSessions] = useState<MentoringSession[]>([]);
  const [researchers, setResearchers] = useState<Researcher[]>([]);
  const [groups, setGroups] = useState<ResearchGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [search, setSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [highlightedSessionId, setHighlightedSessionId] = useState<string | null>(null);
  const lastHandledAlertKey = useRef<string>('');

  // Selected session detail & status management modal
  const [selectedSession, setSelectedSession] = useState<MentoringSession | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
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

  // Filters (simple dropdowns like Books module)
  const [filterAction, setFilterAction] = useState('all');
  const [filterMentor, setFilterMentor] = useState('all');
  const [filterFaculty, setFilterFaculty] = useState('all');
  const [filterPlatform, setFilterPlatform] = useState('all');

  const [syncingScienti, setSyncingScienti] = useState(false);
  const [scientiMsg, setScientiMsg] = useState<string | null>(null);
  const [scientiMeta, setScientiMeta] = useState<Record<string, { leaderName: string; gruplacUrl: string | null }>>({});

  // Form
  const [formData, setFormData] = useState({
    session_date: new Date().toISOString().split('T')[0], action: 'Mentoría completada',
    contact_method: '', mentor_name: profile?.full_name || '', researcher_name: '',
    researcher_faculty: '', researcher_category: '', researcher_link: '',
    group_name: '', group_code: '', platform_status: 'Pendiente', observations: '',
  });

  const openSessionDetail = useCallback((s: MentoringSession) => {
    const parsed = parseDocenteRequestObservations(s.observations);
    setSelectedSession(s);
    setEditForm({
      session_date: s.session_date || new Date().toISOString().split('T')[0],
      action: s.action || 'Mentoría agendada',
      contact_method: s.contact_method || 'Teams',
      mentor_name: s.mentor_name || profile?.full_name || '',
      platform_status: s.platform_status || 'Pendiente',
      researcher_link: s.researcher_link || '',
      group_code: s.group_code || '',
      group_name: s.group_name || '',
      mentor_notes: parsed.mentorNotes,
      raw_observations: parsed.isDocenteRequest ? '' : (s.observations || ''),
    });
  }, [profile?.full_name]);

  const loadData = useCallback(async () => {
    setLoading(true);
    const supabase = createClient();
    const [sR, rR, gR] = await Promise.all([
      supabase.from('mentoring_sessions').select('*').order('session_date', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('researchers').select('*').order('name'),
      supabase.from('research_groups').select('*').order('name'),
    ]);
    if (sR.data) setSessions(sR.data);
    if (rR.data) setResearchers(rR.data);
    if (gR.data) setGroups(gR.data);
    setLoading(false);
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  // React to URL query params (?tab=registro&sessionId=...&q=...) from top Alertas menu!
  useEffect(() => {
    const tabParam = (searchParams.get('tab') || '').toLowerCase();
    const sessionIdParam = searchParams.get('sessionId') || '';
    const qParam = searchParams.get('q') || '';
    const tParam = searchParams.get('t') || '';
    if (tabParam === 'registro' || tabParam === 'registros' || sessionIdParam || qParam) {
      setActiveTab('registro');
    }
    if (sessions.length === 0) return;

    const alertKey = `${tabParam}|${sessionIdParam}|${qParam}|${tParam}`;
    if (!sessionIdParam && !qParam) return;
    if (lastHandledAlertKey.current === alertKey) return;

    if (sessionIdParam) {
      const target = sessions.find((s) => s.id === sessionIdParam);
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
        sessions.find((s) => s.action === 'Mentoría agendada' && s.researcher_name?.toLowerCase().includes(normQ)) ||
        sessions.find((s) => s.researcher_name?.toLowerCase().includes(normQ));
      if (target) {
        lastHandledAlertKey.current = alertKey;
        setHighlightedSessionId(target.id);
        openSessionDetail(target);
      }
    }
  }, [searchParams, sessions, openSessionDetail]);

  /* ---------- derived data ---------- */
  const mentorNames = useMemo(() => [...new Set(sessions.map(s => s.mentor_name))].sort(), [sessions]);
  const faculties = useMemo(() => {
    const present = new Set<string>(OFFICIAL_UNISIMON_FACULTIES);
    sessions.forEach(s => {
      if (s.researcher_faculty) {
        present.add(normalizeUnisimonFaculty(s.researcher_faculty, s.researcher_program, { fallback: s.researcher_faculty }));
      }
    });
    return Array.from(present);
  }, [sessions]);
  const platformValues = useMemo(() => [...new Set(sessions.map(s => s.platform_status || ''))].sort(), [sessions]);

  const filteredSessions = useMemo(() => {
    let r = sessions;
    if (filterAction !== 'all') r = r.filter(s => s.action === filterAction);
    if (filterMentor !== 'all') r = r.filter(s => s.mentor_name === filterMentor);
    if (filterFaculty !== 'all') {
      r = r.filter(s => {
        const canon = s.researcher_faculty
          ? normalizeUnisimonFaculty(s.researcher_faculty, s.researcher_program, { fallback: s.researcher_faculty })
          : '';
        return canon === filterFaculty;
      });
    }
    if (filterPlatform !== 'all') r = r.filter(s => (s.platform_status || '') === filterPlatform);
    if (search) {
      const q = search.toLowerCase();
      r = r.filter(s => s.researcher_name?.toLowerCase().includes(q) || s.mentor_name.toLowerCase().includes(q) || s.group_name?.toLowerCase().includes(q) || s.observations?.toLowerCase().includes(q));
    }
    return r;
  }, [sessions, filterAction, filterMentor, filterFaculty, filterPlatform, search]);

  /* ---------- KPIs ---------- */
  const kpis = useMemo(() => {
    const s = filteredSessions;
    return {
      totalAcciones: s.length,
      totalMentorias: s.filter(x => x.action === 'Mentoría completada').length,
      totalInvitaciones: s.filter(x => x.action === 'Invitación enviada').length,
      totalAgendadas: s.filter(x => x.action === 'Mentoría agendada').length,
      uniqueResearchers: new Set(s.map(x => x.researcher_name).filter(Boolean)).size,
      uniqueGroups: new Set(s.map(x => x.group_code).filter(Boolean)).size,
      uniqueMentors: new Set(s.map(x => x.mentor_name)).size,
    };
  }, [filteredSessions]);

  /* ---------- chart data ---------- */
  // Acciones por mentor
  const mentorActionStats = useMemo(() => {
    const map: Record<string, number> = {};
    filteredSessions.forEach(s => { map[s.mentor_name] = (map[s.mentor_name] || 0) + 1; });
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [filteredSessions]);

  // Mentorías por facultad
  const facultyStats = useMemo(() => {
    const map: Record<string, number> = {};
    filteredSessions.forEach(s => {
      const f = s.researcher_faculty
        ? normalizeUnisimonFaculty(s.researcher_faculty, s.researcher_program, { fallback: s.researcher_faculty })
        : 'Sin facultad';
      map[f] = (map[f] || 0) + 1;
    });
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [filteredSessions]);

  // Preferencias de contacto
  const contactStats = useMemo(() => {
    const map: Record<string, number> = {};
    filteredSessions.forEach(s => {
      const c = s.contact_method || '';
      map[c] = (map[c] || 0) + 1;
    });
    return Object.entries(map).sort((a, b) => b[1] - a[1]) as [string, number][];
  }, [filteredSessions]);

  // Vínculo con mentor
  const linkStats = useMemo(() => {
    const map: Record<string, number> = {};
    filteredSessions.forEach(s => {
      const l = s.researcher_link || '';
      map[l] = (map[l] || 0) + 1;
    });
    return Object.entries(map).sort((a, b) => b[1] - a[1]) as [string, number][];
  }, [filteredSessions]);

  // Adopción plataforma Metrik (stacked per mentor)
  const platformByMentor = useMemo(() => {
    const map: Record<string, Record<string, number>> = {};
    filteredSessions.forEach(s => {
      if (!map[s.mentor_name]) map[s.mentor_name] = {};
      const ps = s.platform_status || '';
      map[s.mentor_name][ps] = (map[s.mentor_name][ps] || 0) + 1;
    });
    return Object.entries(map).sort((a, b) => {
      const ta = Object.values(a[1]).reduce((x, y) => x + y, 0);
      const tb = Object.values(b[1]).reduce((x, y) => x + y, 0);
      return tb - ta;
    });
  }, [filteredSessions]);

  // Mentorías por grupo
  const groupStats = useMemo(() => {
    const map: Record<string, number> = {};
    filteredSessions.forEach(s => {
      if (s.group_name) map[s.group_name] = (map[s.group_name] || 0) + 1;
    });
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [filteredSessions]);

  // Idoneidad grupo asignado
  const idoneidad = useMemo(() => {
    const map: Record<string, number> = {};
    filteredSessions.forEach(s => {
      const l = s.researcher_link || '(en blanco)';
      map[l] = (map[l] || 0) + 1;
    });
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [filteredSessions]);

  // Action breakdown
  const actionStats = useMemo(() => {
    const map: Record<string, number> = {};
    filteredSessions.forEach(s => { map[s.action] = (map[s.action] || 0) + 1; });
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [filteredSessions]);

  // Pagination
  const totalPages = Math.ceil(filteredSessions.length / PAGE_SIZE);
  const paginatedSessions = filteredSessions.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  useEffect(() => { setCurrentPage(1); }, [search, filterAction, filterMentor, filterFaculty, filterPlatform]);

  const clearFilters = () => { setFilterAction('all'); setFilterMentor('all'); setFilterFaculty('all'); setFilterPlatform('all'); setSearch(''); };
  const hasFilters = filterAction !== 'all' || filterMentor !== 'all' || filterFaculty !== 'all' || filterPlatform !== 'all' || search !== '';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/mentorias', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(formData),
    });
    const data = await res.json();
    if (!res.ok) {
      setScientiMsg(`⚠️ ${data.error || 'No se pudo registrar la mentoría'}`);
      return;
    }
    setShowForm(false);
    setScientiMsg('✅ Nueva sesión de mentoría registrada exitosamente.');
    setFormData({
      session_date: new Date().toISOString().split('T')[0], action: 'Mentoría completada',
      contact_method: '', mentor_name: profile?.full_name || '', researcher_name: '',
      researcher_faculty: '', researcher_category: '', researcher_link: '',
      group_name: '', group_code: '', platform_status: 'Pendiente', observations: '',
    });
    await loadData();
  };

  const handleSaveSessionEdit = async (overrideAction?: string) => {
    if (!selectedSession) return;
    setSavingEdit(true);
    try {
      const parsed = parseDocenteRequestObservations(selectedSession.observations);
      let composedObservations = '';
      if (parsed.isDocenteRequest) {
        const header = `[Solicitud Docente — Tema: ${parsed.topic}]${parsed.researcherNotes ? ` ${parsed.researcherNotes}` : ''}`;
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
      const data = await res.json();
      if (!res.ok) {
        setScientiMsg(`⚠️ ${data.error || 'No se pudo actualizar la mentoría'}`);
        return;
      }
      setScientiMsg(
        finalAction === 'Mentoría completada'
          ? `✅ Mentoría de ${selectedSession.researcher_name || 'investigador'} marcada como COMPLETADA.`
          : `✅ Encargo de mentoría actualizado (${finalAction}).`
      );
      setSelectedSession(null);
      await loadData();
    } finally {
      setSavingEdit(false);
    }
  };

  useEffect(() => {
    fetch('/api/live-sync?action=scienti-groups-meta', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : {}))
      .then((m) => setScientiMeta(m || {}))
      .catch(() => {});
  }, [scientiMsg]);

  if (!hasAccess('mentorias')) {
    return <div className="page-container"><h2>Sin acceso</h2></div>;
  }

  const readOnly = isReadOnly('mentorias');

  const handleSyncScienti = async () => {
    try {
      setSyncingScienti(true);
      setScientiMsg(null);
      const res = await fetch('/api/live-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync-scienti-groups' }),
      });
      const data = await res.json();
      if (res.ok) {
        setScientiMsg(
          `✅ Sincronizado con Scienti Minciencias (${data.convocatoria}): ${data.totalScientiGroups} grupos avalados (${data.insertedCount} nuevos, ${data.updatedCount} actualizados con categoría oficial).`
        );
        await loadData();
      } else {
        setScientiMsg(`⚠️ ${data.error || 'No se pudo conectar con Scienti'}`);
      }
    } catch {
      setScientiMsg('⚠️ Error de red conectando con Scienti Minciencias.');
    } finally {
      setSyncingScienti(false);
    }
  };

  return (
    <div className="page-container">
      {/* ─── BANNER HERO INSTITUCIONAL ESMERALDA UNISIMÓN ─── */}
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
          <Handshake size={265} />
        </div>

        <div style={{ zIndex: 1, maxWidth: '650px' }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              background: 'rgba(255,255,255,0.16)',
              backdropFilter: 'blur(8px)',
              padding: '5px 14px',
              borderRadius: '30px',
              fontSize: '11.5px',
              fontWeight: 700,
              letterSpacing: '0.5px',
              marginBottom: '12px',
              border: '1px solid rgba(255,255,255,0.26)',
            }}
          >
            <Handshake size={14} /> ACOMPAÑAMIENTO CIENTÍFICO Y GRUPOS SCIENTI · METRI-K
          </div>
          <h1 style={{ fontSize: '29px', fontWeight: 800, margin: '0 0 8px 0', lineHeight: 1.2, letterSpacing: '-0.4px' }}>
            Mentorías de Investigación y Publicación
          </h1>
          <p style={{ fontSize: '13.5px', color: 'rgba(255,255,255,0.9)', margin: 0, lineHeight: 1.55 }}>
            Asesoría personalizada a docentes investigadores y grupos avalados en Scienti Minciencias en selección de revistas, estructuración de manuscritos y adopción de la plataforma Metri-K.
          </p>
        </div>

        {/* Tarjeta Coordinación Mentorías & Metri-K */}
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
            minWidth: '320px',
          }}
        >
          <div
            style={{
              width: '48px',
              height: '48px',
              borderRadius: '12px',
              background: '#FFFFFF',
              color: '#09843B',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 800,
              fontSize: '17px',
              boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
              flexShrink: 0,
            }}
          >
            DV
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '2px' }}>
              <span
                style={{
                  fontSize: '10px',
                  textTransform: 'uppercase',
                  letterSpacing: '0.8px',
                  background: '#09843B',
                  color: 'white',
                  padding: '2px 8px',
                  borderRadius: '12px',
                  fontWeight: 700,
                }}
              >
                SEGUIMIENTO METRI-K & MENTORÍAS
              </span>
            </div>
            <div style={{ fontSize: '14.5px', fontWeight: 700, color: '#FFFFFF' }}>
              Danilo Valenzuela Luna
            </div>
            <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.86)' }}>
              Gestor Metri-K · Red de {kpis.uniqueMentors || 7} Mentores
            </div>
            <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.72)', marginTop: '2px' }}>
              danilo.valenzuela@unisimon.edu.co
            </div>
          </div>
        </div>
      </div>

      {/* ─── PESTAÑAS SEGMENTADAS + ACCIONES OPERATIVAS ─── */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '14px', marginBottom: '18px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', background: 'var(--gray-100)', padding: '4px', borderRadius: '12px', gap: '4px' }}>
          {([
            { id: 'dashboard' as const, label: 'Analítica & Mentores', icon: BarChart3 },
            { id: 'registro' as const, label: `Registro (${filteredSessions.length})`, icon: ClipboardList },
            { id: 'investigadores' as const, label: `Investigadores (${researchers.length})`, icon: GraduationCap },
            { id: 'grupos' as const, label: `Grupos Scienti (${groups.length})`, icon: Building2 },
          ] as const).map(tab => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                style={{
                  padding: '8.5px 15px',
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
                <Icon size={15} /> {tab.label}
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          {!readOnly && (
            <button
              type="button"
              onClick={handleSyncScienti}
              disabled={syncingScienti}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: '6px',
                padding: '8.5px 13px', borderRadius: '10px', border: '1px solid #CBD5E1',
                background: 'white', color: '#0F172A', fontSize: '12.5px', fontWeight: 700, cursor: 'pointer',
              }}
            >
              <RefreshCw size={15} color="#09843B" className={syncingScienti ? 'spin' : ''} />
              {syncingScienti ? 'Consultando Scienti...' : 'Sincronizar Grupos Scienti'}
            </button>
          )}
          {!readOnly && (
            <button
              type="button"
              onClick={() => setShowForm(true)}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: '6px',
                padding: '9px 15px', borderRadius: '10px', border: 'none',
                background: '#09843B', color: 'white', fontSize: '13px', fontWeight: 700,
                cursor: 'pointer', boxShadow: '0 4px 12px rgba(9,132,59,0.22)',
              }}
            >
              <Plus size={16} /> Nueva Mentoría
            </button>
          )}
        </div>
      </div>

      {/* ─── FRANJA EJECUTIVA DE 5 KPIs DE MENTORÍAS ─── */}
      <div
        style={{
          background: 'white',
          borderRadius: '18px',
          border: '1px solid var(--gray-200)',
          padding: '20px 24px',
          marginBottom: '20px',
          boxShadow: '0 4px 20px rgba(0,0,0,0.035)',
        }}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))', gap: '14px' }}>
          <div style={{ padding: '14px 16px', background: '#F8FAFC', borderRadius: '12px', borderLeft: '4px solid #0F172A' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              Total Acciones
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#0F172A', marginTop: '4px', lineHeight: 1.1 }}>
              {kpis.totalAcciones}
            </div>
            <div style={{ fontSize: '11.5px', color: '#475569', marginTop: '5px', fontWeight: 600 }}>
              {kpis.uniqueMentors} mentores activos del equipo
            </div>
          </div>

          <div style={{ padding: '14px 16px', background: '#F0FDF4', borderRadius: '12px', borderLeft: '4px solid #09843B' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#166534', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              Mentorías Completadas
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#09843B', marginTop: '4px', lineHeight: 1.1 }}>
              {kpis.totalMentorias}
            </div>
            <div style={{ fontSize: '11.5px', color: '#166534', marginTop: '5px', fontWeight: 600 }}>
              Sesiones efectivas registradas
            </div>
          </div>

          <div style={{ padding: '14px 16px', background: '#ECFEFF', borderRadius: '12px', borderLeft: '4px solid #0891B2' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#0E7490', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              Agendadas e Invitaciones
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#0E7490', marginTop: '4px', lineHeight: 1.1 }}>
              {kpis.totalAgendadas + kpis.totalInvitaciones}
            </div>
            <div style={{ fontSize: '11.5px', color: '#155E75', marginTop: '5px', fontWeight: 600 }}>
              {kpis.totalAgendadas} agendadas · {kpis.totalInvitaciones} invitaciones
            </div>
          </div>

          <div style={{ padding: '14px 16px', background: '#EEF2FF', borderRadius: '12px', borderLeft: '4px solid #4F46E5' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#3730A3', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              Investigadores Únicos
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#4338CA', marginTop: '4px', lineHeight: 1.1 }}>
              {kpis.uniqueResearchers}
            </div>
            <div style={{ fontSize: '11.5px', color: '#4338CA', marginTop: '5px', fontWeight: 600 }}>
              Docentes acompañados en ruta
            </div>
          </div>

          <div style={{ padding: '14px 16px', background: '#FFF7ED', borderRadius: '12px', borderLeft: '4px solid #EA580C' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#9A3412', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              Grupos Scienti Atendidos
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#C2410C', marginTop: '4px', lineHeight: 1.1 }}>
              {kpis.uniqueGroups}
            </div>
            <div style={{ fontSize: '11.5px', color: '#9A3412', marginTop: '5px', fontWeight: 600 }}>
              De {groups.length} grupos institucionales
            </div>
          </div>
        </div>
      </div>

      <div>
      {scientiMsg && (
        <div
          style={{
            marginBottom: '16px',
            padding: '12px 16px',
            borderRadius: '12px',
            background: scientiMsg.startsWith('✅') ? '#ECFDF5' : '#FFFBEB',
            border: `1px solid ${scientiMsg.startsWith('✅') ? '#A7F3D0' : '#FDE68A'}`,
            color: scientiMsg.startsWith('✅') ? '#065F46' : '#92400E',
            fontSize: '13px',
            fontWeight: 700,
          }}
        >
          {scientiMsg}
        </div>
      )}
      {loading ? (
        <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--gray-400)' }}>Cargando datos...</div>
      ) : (
        <>
          {/* ==================== DASHBOARD ==================== */}
          {activeTab === 'dashboard' && (
            <div>
              {/* Filter Row */}
              <div
                style={{
                  background: 'white',
                  borderRadius: '16px',
                  border: '1px solid var(--gray-200)',
                  padding: '14px 18px',
                  marginBottom: '20px',
                  boxShadow: '0 2px 10px rgba(0,0,0,0.02)',
                }}
              >
                <div className="flex items-center gap-3" style={{ flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#64748B', fontSize: '12px' }}>
                    <Filter size={14} />
                    <span style={{ fontWeight: 700 }}>Filtros:</span>
                  </div>
                  <select value={filterAction} onChange={e => setFilterAction(e.target.value)}
                    style={{ padding: '6.5px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12.5px', cursor: 'pointer', color: filterAction !== 'all' ? '#065F46' : '#334155', background: filterAction !== 'all' ? '#ECFDF5' : 'white', fontWeight: filterAction !== 'all' ? 700 : 500 }}>
                    <option value="all">Todas las acciones</option>
                    {ACTIONS.map(a => <option key={a} value={a}>{a}</option>)}
                  </select>
                  <select value={filterMentor} onChange={e => setFilterMentor(e.target.value)}
                    style={{ padding: '6.5px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12.5px', cursor: 'pointer', color: filterMentor !== 'all' ? '#065F46' : '#334155', background: filterMentor !== 'all' ? '#ECFDF5' : 'white', fontWeight: filterMentor !== 'all' ? 700 : 500 }}>
                    <option value="all">Todos los mentores</option>
                    {mentorNames.map(n => <option key={n} value={n}>{n}</option>)}
                  </select>
                  <select value={filterFaculty} onChange={e => setFilterFaculty(e.target.value)}
                    style={{ padding: '6.5px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12.5px', cursor: 'pointer', color: filterFaculty !== 'all' ? '#065F46' : '#334155', background: filterFaculty !== 'all' ? '#ECFDF5' : 'white', fontWeight: filterFaculty !== 'all' ? 700 : 500 }}>
                    <option value="all">Todas las facultades</option>
                    {faculties.map(f => <option key={f} value={f}>{f}</option>)}
                  </select>
                  <select value={filterPlatform} onChange={e => setFilterPlatform(e.target.value)}
                    style={{ padding: '6.5px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12.5px', cursor: 'pointer', color: filterPlatform !== 'all' ? '#065F46' : '#334155', background: filterPlatform !== 'all' ? '#ECFDF5' : 'white', fontWeight: filterPlatform !== 'all' ? 700 : 500 }}>
                    <option value="all">Registro Metri-K</option>
                    {platformValues.map(p => <option key={p} value={p}>{p || '(en blanco)'}</option>)}
                  </select>
                  {(filterAction !== 'all' || filterMentor !== 'all' || filterFaculty !== 'all' || filterPlatform !== 'all') && (
                    <button
                      type="button"
                      onClick={() => { setFilterAction('all'); setFilterMentor('all'); setFilterFaculty('all'); setFilterPlatform('all'); }}
                      style={{
                        padding: '5px 12px', borderRadius: '999px', border: '1px solid #FECACA',
                        background: '#FEF2F2', color: '#B91C1C', fontSize: '12px', fontWeight: 800, cursor: 'pointer',
                      }}
                    >
                      ✕ Limpiar filtros
                    </button>
                  )}
                </div>
              </div>

                {/* Row 1: Actions by mentor + Faculty */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', marginBottom: '20px' }}>
                  <div style={{ background: 'white', borderRadius: '12px', padding: '24px', border: '1px solid var(--gray-200)' }}>
                    <div style={{ marginBottom: '20px' }}>
                      <h4 style={{ margin: 0, fontSize: '14px', fontWeight: 700, color: 'var(--gray-800)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <BarChart2 size={16} /> Acciones completadas por Mentor
                      </h4>
                      <p style={{ margin: '4px 0 0', fontSize: '11px', color: 'var(--gray-400)' }}>Distribución de acciones de acompañamiento</p>
                    </div>
                    {mentorActionStats.map(([name, count]) => (
                      <HBar key={name} label={name} value={count} max={mentorActionStats[0]?.[1] || 1} color="#1565C0" />
                    ))}
                  </div>

                  <div style={{ background: 'white', borderRadius: '12px', padding: '24px', border: '1px solid var(--gray-200)' }}>
                    <div style={{ marginBottom: '20px' }}>
                      <h4 style={{ margin: 0, fontSize: '14px', fontWeight: 700, color: 'var(--gray-800)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Building2 size={16} /> Mentorías por Facultad / Dpto
                      </h4>
                      <p style={{ margin: '4px 0 0', fontSize: '11px', color: 'var(--gray-400)' }}>Distribución por unidad académica</p>
                    </div>
                    {facultyStats.slice(0, 10).map(([fac, count]) => (
                      <HBar key={fac} label={fac} value={count} max={facultyStats[0]?.[1] || 1} color="#43A047" />
                    ))}
                  </div>
                </div>

                {/* Row 2: Contact prefs (donut) + Link (donut) */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', marginBottom: '20px' }}>
                  <div style={{ background: 'white', borderRadius: '12px', padding: '24px', border: '1px solid var(--gray-200)' }}>
                    <div style={{ marginBottom: '20px' }}>
                      <h4 style={{ margin: 0, fontSize: '14px', fontWeight: 700, color: 'var(--gray-800)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Phone size={16} /> Preferencias de Contacto
                      </h4>
                      <p style={{ margin: '4px 0 0', fontSize: '11px', color: 'var(--gray-400)' }}>Canal de comunicación preferido</p>
                    </div>
                    <DonutChart data={contactStats} colors={CONTACT_COLORS} />
                  </div>

                  <div style={{ background: 'white', borderRadius: '12px', padding: '24px', border: '1px solid var(--gray-200)' }}>
                    <div style={{ marginBottom: '20px' }}>
                      <h4 style={{ margin: 0, fontSize: '14px', fontWeight: 700, color: 'var(--gray-800)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Users size={16} /> Vínculo con Mentor
                      </h4>
                      <p style={{ margin: '4px 0 0', fontSize: '11px', color: 'var(--gray-400)' }}>Asignación a grupo de investigación</p>
                    </div>
                    <DonutChart data={linkStats} colors={LINK_COLORS} />
                  </div>
                </div>

                {/* Row 3: Platform adoption (stacked) + Idoneidad */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', marginBottom: '20px' }}>
                  <div style={{ background: 'white', borderRadius: '12px', padding: '24px', border: '1px solid var(--gray-200)' }}>
                    <div style={{ marginBottom: '20px' }}>
                      <h4 style={{ margin: 0, fontSize: '14px', fontWeight: 700, color: 'var(--gray-800)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Activity size={16} /> Adopción Plataforma Metrik
                      </h4>
                      <p style={{ margin: '4px 0 0', fontSize: '11px', color: 'var(--gray-400)' }}>Estado de registro por mentor</p>
                    </div>
                    {(() => {
                      const maxTotal = platformByMentor.reduce((max, [, vals]) => Math.max(max, Object.values(vals).reduce((a, b) => a + b, 0)), 0);
                      return platformByMentor.map(([name, vals]) => (
                        <StackedBar key={name} label={name} max={maxTotal}
                          segments={Object.entries(PLATFORM_COLORS).map(([status, color]) => ({
                            value: vals[status] || 0, color, label: status || '(en blanco)',
                          }))} />
                      ));
                    })()}
                    {/* Legend */}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', marginTop: '16px', paddingTop: '12px', borderTop: '1px solid var(--gray-200)' }}>
                      {Object.entries(PLATFORM_COLORS).map(([label, color]) => (
                        <span key={label} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '10px', color: 'var(--gray-500)' }}>
                          <span style={{ width: '10px', height: '10px', borderRadius: '3px', background: color }} />
                          {label || '(en blanco)'}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div style={{ background: 'white', borderRadius: '12px', padding: '24px', border: '1px solid var(--gray-200)' }}>
                    <div style={{ marginBottom: '20px' }}>
                      <h4 style={{ margin: 0, fontSize: '14px', fontWeight: 700, color: 'var(--gray-800)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <PieChart size={16} /> Idoneidad Grupo Asignado
                      </h4>
                      <p style={{ margin: '4px 0 0', fontSize: '11px', color: 'var(--gray-400)' }}>Concordancia mentor-grupo</p>
                    </div>
                    {idoneidad.map(([label, count]) => (
                      <HBar key={label} label={label || '(en blanco)'} value={count} max={idoneidad[0]?.[1] || 1}
                        color={LINK_COLORS[label] || '#78909C'} />
                    ))}
                  </div>
                </div>

                {/* Row 4: Mentoring by Research Group (full width) */}
                <div style={{ background: 'white', borderRadius: '12px', padding: '24px', border: '1px solid var(--gray-200)' }}>
                  <div style={{ marginBottom: '20px' }}>
                    <h4 style={{ margin: 0, fontSize: '14px', fontWeight: 700, color: 'var(--gray-800)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <GraduationCap size={16} /> Mentorías por Grupo de Investigación
                    </h4>
                    <p style={{ margin: '4px 0 0', fontSize: '11px', color: 'var(--gray-400)' }}>Sesiones por grupo de investigación asignado</p>
                  </div>
                  {groupStats.map(([name, count]) => (
                    <HBar key={name} label={name} value={count} max={groupStats[0]?.[1] || 1} color="#1565C0" />
                  ))}
                  {groupStats.length === 0 && (
                    <div style={{ fontSize: '12px', color: 'var(--gray-400)', textAlign: 'center', padding: '20px' }}>
                      No hay datos de grupos
                    </div>
                  )}
                </div>
            </div>
          )}

          {/* ==================== REGISTRO ==================== */}
          {activeTab === 'registro' && (
            <div>
              <div className="flex items-center gap-3" style={{ flexWrap: 'wrap', marginBottom: '16px', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', flex: 1 }}>
                  <div className="search-bar" style={{ flex: '1 1 260px', maxWidth: '360px' }}>
                    <Search size={18} className="search-icon" />
                    <input type="text" placeholder="Buscar por investigador, mentor, grupo..." value={search} onChange={e => setSearch(e.target.value)} />
                  </div>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {[
                      { id: 'all', label: `Todas (${sessions.length})` },
                      { id: 'Mentoría agendada', label: `⏳ Agendadas (${sessions.filter(x => x.action === 'Mentoría agendada').length})` },
                      { id: 'Mentoría completada', label: `✅ Completadas (${sessions.filter(x => x.action === 'Mentoría completada').length})` },
                      { id: 'Invitación enviada', label: `📨 Invitaciones (${sessions.filter(x => x.action === 'Invitación enviada').length})` },
                    ].map((pill) => (
                      <button
                        key={pill.id}
                        type="button"
                        onClick={() => setFilterAction(pill.id)}
                        className={`btn btn-sm ${filterAction === pill.id ? 'btn-primary' : 'btn-secondary'}`}
                      >
                        {pill.label}
                      </button>
                    ))}
                  </div>
                </div>
                <span style={{ fontSize: '12px', color: 'var(--gray-500)', fontWeight: 600 }}>{filteredSessions.length} registros</span>
              </div>
              <div className="card">
                <div style={{ overflowX: 'auto' }}>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Fecha</th>
                        <th>Acción / Estado</th>
                        <th>Medio</th>
                        <th>Mentor</th>
                        <th>Investigador</th>
                        <th>Categoría</th>
                        <th>Facultad</th>
                        <th>Grupo</th>
                        <th>Metrik</th>
                        <th>Observaciones / Solicitud</th>
                        <th style={{ textAlign: 'right' }}>Gestión</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paginatedSessions.map(s => {
                        const isHighlighted = highlightedSessionId === s.id;
                        const isPending = s.action === 'Mentoría agendada' || s.action === 'Invitación enviada';
                        return (
                          <tr
                            key={s.id}
                            onClick={() => openSessionDetail(s)}
                            style={{
                              cursor: 'pointer',
                              background: isHighlighted ? '#ECFDF5' : undefined,
                              transition: 'background 0.2s',
                            }}
                          >
                            <td style={{ whiteSpace: 'nowrap', fontSize: '12px' }}>{s.session_date ? new Date(s.session_date + 'T12:00:00').toLocaleDateString('es-CO') : '—'}</td>
                            <td>
                              <span style={{ padding: '3px 9px', borderRadius: '12px', fontSize: '10.5px', fontWeight: 700, background: `${ACTION_COLORS[s.action] || '#999'}20`, color: ACTION_COLORS[s.action] || '#999', whiteSpace: 'nowrap' }}>
                                {s.action}
                              </span>
                            </td>
                            <td style={{ fontSize: '11px' }}>{s.contact_method || '—'}</td>
                            <td style={{ fontSize: '12px', fontWeight: 600 }}>{s.mentor_name}</td>
                            <td style={{ fontSize: '12px', fontWeight: 600 }}>{s.researcher_name || '—'}</td>
                            <td style={{ fontSize: '11px', color: 'var(--gray-500)' }}>{s.researcher_category || '—'}</td>
                            <td style={{ fontSize: '11px', color: 'var(--gray-500)' }}>{s.researcher_faculty ? normalizeUnisimonFaculty(s.researcher_faculty, s.researcher_program, { fallback: s.researcher_faculty }) : '—'}</td>
                            <td style={{ fontSize: '11px', color: 'var(--gray-500)' }}>{s.group_name || '—'}</td>
                            <td><span style={{ padding: '2px 6px', borderRadius: '10px', fontSize: '9.5px', fontWeight: 700, background: `${PLATFORM_COLORS[s.platform_status || ''] || '#ccc'}20`, color: PLATFORM_COLORS[s.platform_status || ''] || '#999' }}>{s.platform_status || '—'}</span></td>
                            <td style={{ fontSize: '11.5px', color: 'var(--gray-600)', maxWidth: '210px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={s.observations || ''}>
                              {s.observations || '—'}
                            </td>
                            <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                onClick={() => openSessionDetail(s)}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  padding: '5px 10px',
                                  borderRadius: '8px',
                                  border: isPending && !readOnly ? '1px solid #A7F3D0' : '1px solid #CBD5E1',
                                  background: isPending && !readOnly ? '#ECFDF5' : 'white',
                                  color: isPending && !readOnly ? '#065F46' : '#334155',
                                  fontSize: '11.5px',
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                }}
                              >
                                {isPending && !readOnly ? (
                                  <>
                                    <CheckCircle2 size={13} /> Atender / Completar
                                  </>
                                ) : (
                                  <>
                                    <Eye size={13} /> {readOnly ? 'Ver detalle' : 'Gestionar'}
                                  </>
                                )}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {totalPages > 1 && (
                  <div className="flex items-center justify-between" style={{ padding: '12px 16px', borderTop: '1px solid var(--gray-200)' }}>
                    <span style={{ fontSize: '12px', color: 'var(--gray-500)' }}>Página {currentPage} de {totalPages}</span>
                    <div className="flex gap-2">
                      <button className="btn btn-sm btn-secondary" disabled={currentPage === 1} onClick={() => setCurrentPage(p => p - 1)}><ChevronLeft size={14} /></button>
                      <button className="btn btn-sm btn-secondary" disabled={currentPage === totalPages} onClick={() => setCurrentPage(p => p + 1)}><ChevronRight size={14} /></button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ==================== INVESTIGADORES ==================== */}
          {activeTab === 'investigadores' && (
            <div>
              <div className="flex items-center gap-3" style={{ marginBottom: '16px' }}>
                <div className="search-bar" style={{ flex: 1, maxWidth: '400px' }}>
                  <Search size={18} className="search-icon" />
                  <input type="text" placeholder="Buscar investigador..." value={search} onChange={e => setSearch(e.target.value)} />
                </div>
                <span style={{ fontSize: '12px', color: 'var(--gray-500)' }}>
                  {researchers.filter(r => !search || r.name.toLowerCase().includes(search.toLowerCase()) || r.email?.toLowerCase().includes(search.toLowerCase())).length} investigadores
                </span>
              </div>
              <div className="card">
                <div style={{ overflowX: 'auto' }}>
                  <table className="data-table">
                    <thead><tr><th>Nombre</th><th>Correo</th><th>Rol</th><th>Programa</th><th>Facultad</th><th>Sede</th><th>Categoría</th></tr></thead>
                    <tbody>
                      {researchers
                        .filter(r => !search || r.name.toLowerCase().includes(search.toLowerCase()) || r.email?.toLowerCase().includes(search.toLowerCase()))
                        .slice(0, 50)
                        .map(r => (
                          <tr key={r.id}>
                            <td style={{ fontWeight: 500, fontSize: '12px' }}>{r.name}</td>
                            <td style={{ fontSize: '11px', color: 'var(--gray-500)' }}>{r.email || '—'}</td>
                            <td style={{ fontSize: '11px' }}>{r.role || '—'}</td>
                            <td style={{ fontSize: '11px' }}>{r.program || '—'}</td>
                            <td style={{ fontSize: '11px' }}>{r.faculty ? normalizeUnisimonFaculty(r.faculty, r.program, { fallback: r.faculty }) : '—'}</td>
                            <td style={{ fontSize: '11px' }}>{r.campus || '—'}</td>
                            <td><span style={{ padding: '2px 8px', borderRadius: '12px', fontSize: '10px', fontWeight: 600, background: r.category_2024?.includes('Senior') ? '#E8F5E9' : r.category_2024?.includes('Asociado') ? '#E3F2FD' : '#FFF3E0', color: r.category_2024?.includes('Senior') ? '#2E7D32' : r.category_2024?.includes('Asociado') ? '#1565C0' : '#E65100' }}>{r.category_2024 || 'N/A'}</span></td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ==================== GRUPOS ==================== */}
          {activeTab === 'grupos' && (
            <div>
              <div className="flex items-center gap-3" style={{ marginBottom: '16px', flexWrap: 'wrap' }}>
                <div className="search-bar" style={{ flex: 1, maxWidth: '400px' }}>
                  <Search size={18} className="search-icon" />
                  <input type="text" placeholder="Buscar grupo, código COL o líder..." value={search} onChange={e => setSearch(e.target.value)} />
                </div>
                <span style={{ fontSize: '12px', color: 'var(--gray-500)' }}>{groups.length} grupos de investigación avalados</span>
              </div>
              <div className="card">
                <div style={{ overflowX: 'auto' }}>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Código / GrupLAC</th>
                        <th>Grupo de Investigación</th>
                        <th>Categoría</th>
                        <th>Líder del Grupo (Scienti)</th>
                        <th>Mentor Publicaciones</th>
                        <th style={{ textAlign: 'center' }}>Integrantes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {groups
                        .filter(g => {
                          if (!search) return true;
                          const q = search.toLowerCase();
                          const leader = scientiMeta[g.code?.toUpperCase()]?.leaderName || '';
                          return (
                            g.name.toLowerCase().includes(q) ||
                            g.code.toLowerCase().includes(q) ||
                            leader.toLowerCase().includes(q) ||
                            (g.mentor_name || '').toLowerCase().includes(q)
                          );
                        })
                        .map(g => {
                          const meta = scientiMeta[g.code?.toUpperCase()];
                          return (
                            <tr key={g.id}>
                              <td style={{ fontSize: '11px', fontFamily: 'monospace', color: 'var(--gray-600)' }}>
                                <div>{g.code}</div>
                                {meta?.gruplacUrl && (
                                  <a
                                    href={meta.gruplacUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    style={{ fontFamily: 'sans-serif', fontSize: '10.5px', fontWeight: 700, color: '#0369A1', display: 'inline-flex', alignItems: 'center', gap: '3px', marginTop: '2px' }}
                                  >
                                    GrupLAC <ExternalLink size={10} />
                                  </a>
                                )}
                              </td>
                              <td style={{ fontWeight: 600, fontSize: '12.5px' }}>{g.name}</td>
                              <td>
                                <span style={{ padding: '2px 10px', borderRadius: '12px', fontSize: '11px', fontWeight: 700, background: g.category_2024 === 'A1' ? '#E8F5E9' : g.category_2024 === 'A' ? '#E3F2FD' : g.category_2024 === 'B' ? '#FFF3E0' : '#F5F5F5', color: g.category_2024 === 'A1' ? '#1B5E20' : g.category_2024 === 'A' ? '#0D47A1' : g.category_2024 === 'B' ? '#E65100' : '#757575' }}>
                                  {g.category_2024 || '—'}
                                </span>
                              </td>
                              <td style={{ fontSize: '12px', fontWeight: 600, color: 'var(--gray-900)' }}>
                                {meta?.leaderName || '—'}
                              </td>
                              <td style={{ fontSize: '12px', color: 'var(--gray-600)' }}>{g.mentor_name || 'Sin asignar'}</td>
                              <td style={{ fontSize: '12px', textAlign: 'center' }}>{g.member_count || '—'}</td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* ==================== MODAL DETALLE Y GESTIÓN DEL ENCARGO DE MENTORÍA ==================== */}
      {selectedSession && (() => {
        const parsedReq = parseDocenteRequestObservations(selectedSession.observations);
        const isNotCompleted = selectedSession.action !== 'Mentoría completada';
        return (
          <div
            style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.55)', zIndex: 1050, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}
            onClick={() => setSelectedSession(null)}
          >
            <div
              className="card"
              style={{ width: '100%', maxWidth: '680px', maxHeight: '90vh', overflowY: 'auto', padding: '26px' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', marginBottom: '16px' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px', flexWrap: 'wrap' }}>
                    <span
                      style={{
                        padding: '4px 10px',
                        borderRadius: '999px',
                        fontSize: '11.5px',
                        fontWeight: 800,
                        background: `${ACTION_COLORS[selectedSession.action] || '#64748B'}20`,
                        color: ACTION_COLORS[selectedSession.action] || '#334155',
                      }}
                    >
                      {selectedSession.action}
                    </span>
                    <span style={{ fontSize: '12px', color: '#64748B', fontWeight: 600 }}>
                      Fecha: {selectedSession.session_date ? new Date(selectedSession.session_date + 'T12:00:00').toLocaleDateString('es-CO') : '—'} · Medio: {selectedSession.contact_method || 'Por definir'}
                    </span>
                  </div>
                  <h2 style={{ fontSize: '18.5px', fontWeight: 800, margin: 0, color: '#0F172A' }}>
                    Detalle del Encargo de Mentoría
                  </h2>
                </div>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setSelectedSession(null)}>
                  <X size={18} />
                </button>
              </div>

              {/* Resumen del Investigador y Tema Solicitado */}
              <div
                style={{
                  background: '#F8FAFC',
                  border: '1px solid #E2E8F0',
                  borderRadius: '12px',
                  padding: '14px 16px',
                  marginBottom: '16px',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                  gap: '10px',
                  fontSize: '12.5px',
                }}
              >
                <div>
                  <span style={{ color: '#64748B', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', display: 'block' }}>Investigador Solicitante</span>
                  <strong style={{ color: '#0F172A', fontSize: '13.5px' }}>{selectedSession.researcher_name || '—'}</strong>
                  {selectedSession.researcher_email && (
                    <div style={{ color: '#0369A1', fontSize: '11.5px' }}>{selectedSession.researcher_email}</div>
                  )}
                </div>
                <div>
                  <span style={{ color: '#64748B', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', display: 'block' }}>Facultad / Categoría</span>
                  <strong style={{ color: '#0F172A' }}>
                    {selectedSession.researcher_faculty
                      ? normalizeUnisimonFaculty(selectedSession.researcher_faculty, selectedSession.researcher_program, { fallback: selectedSession.researcher_faculty })
                      : '—'}
                  </strong>
                  <div style={{ color: '#64748B', fontSize: '11.5px' }}>{selectedSession.researcher_category || 'Docente Investigador'}</div>
                </div>
                <div>
                  <span style={{ color: '#64748B', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', display: 'block' }}>Grupo Scienti</span>
                  <strong style={{ color: '#0F172A' }}>{selectedSession.group_name || 'Sin grupo registrado'}</strong>
                  {selectedSession.group_code && <div style={{ color: '#64748B', fontSize: '11px', fontFamily: 'monospace' }}>{selectedSession.group_code}</div>}
                </div>
                <div>
                  <span style={{ color: '#64748B', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', display: 'block' }}>Mentor Asignado</span>
                  <strong style={{ color: '#09843B' }}>{selectedSession.mentor_name}</strong>
                </div>
              </div>

              {parsedReq.isDocenteRequest ? (
                <div
                  style={{
                    background: '#FFFBEB',
                    border: '1px solid #FDE68A',
                    borderRadius: '12px',
                    padding: '14px 16px',
                    marginBottom: '16px',
                  }}
                >
                  <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#92400E', textTransform: 'uppercase', marginBottom: '4px' }}>
                    📌 Solicitud Radicada por el Docente desde Mi Panel 360°
                  </div>
                  <div style={{ fontSize: '14px', fontWeight: 800, color: '#78350F', marginBottom: parsedReq.researcherNotes ? '6px' : 0 }}>
                    Tema requerido: {parsedReq.topic}
                  </div>
                  {parsedReq.researcherNotes && (
                    <div style={{ fontSize: '13px', color: '#92400E', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>
                      <strong>Notas del investigador:</strong> {parsedReq.researcherNotes}
                    </div>
                  )}
                </div>
              ) : selectedSession.observations ? (
                <div
                  style={{
                    background: '#F1F5F9',
                    border: '1px solid #CBD5E1',
                    borderRadius: '12px',
                    padding: '12px 14px',
                    marginBottom: '16px',
                    fontSize: '12.5px',
                    color: '#334155',
                    whiteSpace: 'pre-wrap',
                  }}
                >
                  <strong>Observaciones registradas:</strong> {selectedSession.observations}
                </div>
              ) : null}

              {!readOnly ? (
                <>
                  {isNotCompleted && (
                    <div
                      style={{
                        background: '#ECFDF5',
                        border: '1px solid #A7F3D0',
                        borderRadius: '12px',
                        padding: '14px 16px',
                        marginBottom: '16px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '12px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: '13.5px', fontWeight: 800, color: '#065F46' }}>
                          ¿Ya realizaste esta sesión de acompañamiento?
                        </div>
                        <div style={{ fontSize: '12px', color: '#047857' }}>
                          Registra tu bitácora abajo (opcional) y márcala como <strong>Mentoría completada</strong> en 1 clic.
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={savingEdit}
                        onClick={() => handleSaveSessionEdit('Mentoría completada')}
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
                          fontWeight: 800,
                          cursor: 'pointer',
                          boxShadow: '0 4px 12px rgba(9,132,59,0.25)',
                        }}
                      >
                        <CheckCircle2 size={16} />
                        {savingEdit ? 'Guardando...' : 'Marcar como Mentoría completada'}
                      </button>
                    </div>
                  )}

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                    <div>
                      <label style={{ fontSize: '12px', fontWeight: 700, marginBottom: '4px', display: 'block' }}>Estado / Acción *</label>
                      <select
                        value={editForm.action}
                        onChange={(e) => setEditForm({ ...editForm, action: e.target.value })}
                        style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid var(--gray-300)', fontSize: '13px', fontWeight: 600 }}
                      >
                        {ACTIONS.map((a) => (
                          <option key={a} value={a}>{a}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize: '12px', fontWeight: 700, marginBottom: '4px', display: 'block' }}>Fecha de la sesión *</label>
                      <input
                        type="date"
                        value={editForm.session_date}
                        onChange={(e) => setEditForm({ ...editForm, session_date: e.target.value })}
                        style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid var(--gray-300)', fontSize: '13px' }}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: '12px', fontWeight: 700, marginBottom: '4px', display: 'block' }}>Medio efectivo</label>
                      <select
                        value={editForm.contact_method}
                        onChange={(e) => setEditForm({ ...editForm, contact_method: e.target.value })}
                        style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid var(--gray-300)', fontSize: '13px' }}
                      >
                        <option value="">Seleccionar...</option>
                        {CONTACT_METHODS.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize: '12px', fontWeight: 700, marginBottom: '4px', display: 'block' }}>Registro en Plataforma Metri-K</label>
                      <select
                        value={editForm.platform_status}
                        onChange={(e) => setEditForm({ ...editForm, platform_status: e.target.value })}
                        style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid var(--gray-300)', fontSize: '13px' }}
                      >
                        {PLATFORM_STATUSES.map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </div>
                    <div style={{ gridColumn: '1 / -1' }}>
                      <label style={{ fontSize: '12px', fontWeight: 700, marginBottom: '4px', display: 'block' }}>Mentor Responsable</label>
                      <select
                        value={editForm.mentor_name}
                        onChange={(e) => setEditForm({ ...editForm, mentor_name: e.target.value })}
                        style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid var(--gray-300)', fontSize: '13px' }}
                      >
                        {Array.from(new Set([...mentorNames, editForm.mentor_name].filter(Boolean))).map((n) => (
                          <option key={n} value={n}>{n}</option>
                        ))}
                      </select>
                    </div>
                    <div style={{ gridColumn: '1 / -1' }}>
                      <label style={{ fontSize: '12px', fontWeight: 700, marginBottom: '4px', display: 'block' }}>
                        {parsedReq.isDocenteRequest ? 'Bitácora / Compromisos / Acta del Mentor' : 'Observaciones de la sesión'}
                      </label>
                      <textarea
                        rows={3}
                        placeholder="Ej: Se revisó selección de revista Q1 en Scopus, estructura IMRyD y actualización de perfil en Metri-K..."
                        value={parsedReq.isDocenteRequest ? editForm.mentor_notes : editForm.raw_observations}
                        onChange={(e) =>
                          parsedReq.isDocenteRequest
                            ? setEditForm({ ...editForm, mentor_notes: e.target.value })
                            : setEditForm({ ...editForm, raw_observations: e.target.value })
                        }
                        style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--gray-300)', fontSize: '13px', resize: 'vertical' }}
                      />
                    </div>
                  </div>

                  <div className="flex justify-end gap-2" style={{ marginTop: '18px' }}>
                    <button type="button" className="btn btn-secondary" onClick={() => setSelectedSession(null)}>
                      Cerrar
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={savingEdit}
                      onClick={() => handleSaveSessionEdit()}
                    >
                      {savingEdit ? 'Guardando...' : 'Guardar Cambios'}
                    </button>
                  </div>
                </>
              ) : (
                <div className="flex justify-end" style={{ marginTop: '12px' }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setSelectedSession(null)}>
                    Cerrar
                  </button>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* ==================== MODAL ==================== */}
      {showForm && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          onClick={() => setShowForm(false)}>
          <div className="card" style={{ width: '620px', maxHeight: '90vh', overflow: 'auto', padding: '28px' }}
            onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between" style={{ marginBottom: '20px' }}>
              <h2 style={{ fontSize: '18px', fontWeight: 700 }}>Nueva Mentoría</h2>
              <button className="btn btn-sm btn-ghost" onClick={() => setShowForm(false)}><X size={18} /></button>
            </div>
            <form onSubmit={handleSubmit}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '4px', display: 'block' }}>Fecha *</label>
                  <input type="date" required value={formData.session_date} onChange={e => setFormData({ ...formData, session_date: e.target.value })}
                    style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid var(--gray-300)', fontSize: '13px' }} />
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '4px', display: 'block' }}>Acción *</label>
                  <select required value={formData.action} onChange={e => setFormData({ ...formData, action: e.target.value })}
                    style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid var(--gray-300)', fontSize: '13px' }}>
                    {ACTIONS.map(a => <option key={a} value={a}>{a}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '4px', display: 'block' }}>Medio de contacto</label>
                  <select value={formData.contact_method} onChange={e => setFormData({ ...formData, contact_method: e.target.value })}
                    style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid var(--gray-300)', fontSize: '13px' }}>
                    <option value="">Seleccionar...</option>
                    {CONTACT_METHODS.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '4px', display: 'block' }}>Mentor *</label>
                  <select required value={formData.mentor_name} onChange={e => setFormData({ ...formData, mentor_name: e.target.value })}
                    style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid var(--gray-300)', fontSize: '13px' }}>
                    <option value="">Seleccionar...</option>
                    {mentorNames.map(n => <option key={n} value={n}>{n}</option>)}
                  </select>
                </div>
                <div style={{ gridColumn: '1 / -1' }}>
                  <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '4px', display: 'block' }}>Investigador *</label>
                  <input type="text" required list="researchers-list" value={formData.researcher_name}
                    onChange={e => {
                      const val = e.target.value;
                      setFormData(prev => ({ ...prev, researcher_name: val }));
                      const r = researchers.find(x => x.name === val);
                      if (r) setFormData(prev => ({ ...prev, researcher_name: r.name, researcher_faculty: r.faculty || '', researcher_category: r.category_2024 || '' }));
                    }}
                    placeholder="Escribir nombre..."
                    style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid var(--gray-300)', fontSize: '13px' }} />
                  <datalist id="researchers-list">{researchers.map(r => <option key={r.id} value={r.name} />)}</datalist>
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '4px', display: 'block' }}>Vínculo</label>
                  <select value={formData.researcher_link} onChange={e => setFormData({ ...formData, researcher_link: e.target.value })}
                    style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid var(--gray-300)', fontSize: '13px' }}>
                    <option value="">Seleccionar...</option>
                    {RESEARCHER_LINKS.map(l => <option key={l} value={l}>{l}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '4px', display: 'block' }}>Grupo</label>
                  <select value={formData.group_code}
                    onChange={e => { const g = groups.find(x => x.code === e.target.value); setFormData({ ...formData, group_code: e.target.value, group_name: g?.name || '' }); }}
                    style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid var(--gray-300)', fontSize: '13px' }}>
                    <option value="">Seleccionar...</option>
                    {groups.map(g => <option key={g.id} value={g.code}>{g.name}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '4px', display: 'block' }}>Registro en plataforma</label>
                  <select value={formData.platform_status} onChange={e => setFormData({ ...formData, platform_status: e.target.value })}
                    style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid var(--gray-300)', fontSize: '13px' }}>
                    {PLATFORM_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div style={{ gridColumn: '1 / -1' }}>
                  <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '4px', display: 'block' }}>Observaciones</label>
                  <textarea value={formData.observations} onChange={e => setFormData({ ...formData, observations: e.target.value })}
                    rows={3} placeholder="Notas adicionales..."
                    style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid var(--gray-300)', fontSize: '13px', resize: 'vertical' }} />
                </div>
              </div>
              <div className="flex justify-end gap-2" style={{ marginTop: '20px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowForm(false)}>Cancelar</button>
                <button type="submit" className="btn btn-primary"><Plus size={16} /> Registrar</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
    </div>
  );
}
