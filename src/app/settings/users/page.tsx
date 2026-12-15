'use client';

import { useEffect, useState, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
  Plus,
  Pencil,
  Shield,
  ShieldAlert,
  UserCheck,
  UserX,
  ArrowLeft,
  Camera,
  Sparkles,
  Copy,
  Check,
  KeyRound,
  Users,
  Clock,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { normalizeAppRole, type Role } from '@/lib/roleAccessMatrix';
import { PUBLICACIONES_TEAM_MASTER } from '@/lib/unisimonTeamMaster';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardHeader,
  Checkbox,
  EmptyState,
  Input,
  Label,
  MetrikActiveFilterBar,
  MetrikChipFilterBar,
  MetrikKpiStrip,
  MetrikLoadingState,
  MetrikPageHeader,
  MetrikPageShell,
  MetrikResponsiveSheet,
  MetrikSectionCard,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  cn,
  toast,
  type MetrikBadgeTone,
  type MetrikChipFilterItem,
  type MetrikKpiItem,
} from '@/components/ui/metrik-patterns';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';

interface RoleOptionItem {
  value: Role;
  label: string;
  desc: string;
  tone: MetrikBadgeTone;
}

const ROLE_OPTIONS: RoleOptionItem[] = [
  {
    value: 'admin',
    label: 'Administrador (Jefatura)',
    desc: 'Control total de módulos operativos, Finanzas DataWave, Equipo SLA y Configuración',
    tone: 'danger',
  },
  {
    value: 'vicerrector',
    label: 'Vicerrectoría de Investigación',
    desc: 'Supervisión ejecutiva de los 24 módulos + acción activa en Firmas/VoBo, Certificados y Panel Docente',
    tone: 'accent',
  },
  {
    value: 'director',
    label: 'Dirección de Investigación (Vista Ejecutiva)',
    desc: 'Menú ejecutivo limpio + Bandeja de Firmas/VoBo, Planificador y Panel Docente (sin Finanzas ni evaluación interna del equipo)',
    tone: 'accent',
  },
  {
    value: 'directora_metrik',
    label: 'Dirección Metri-K (Auditoría sin Precios)',
    desc: 'Seguimiento analítico transversal, Planificador, Expedientes, Scopus y Auditoría AF-ID / Watchlist sin montos financieros',
    tone: 'info',
  },
  {
    value: 'coord_proyectos',
    label: 'Coordinador de Proyectos',
    desc: 'Acceso completo a Expedientes Artículos, Verificador de Revistas, Similitud Compilatio, Traducciones ENAGO, Pagos APC y Auditoría y Retorno (sin Ventanilla de Servicios ni Producción Scopus)',
    tone: 'primary',
  },
  {
    value: 'gestor_firmas',
    label: 'Gestión de Firmas (Vicerrectoría)',
    desc: 'Bandeja 1-Clic, carga masiva de certificados firmados y consulta de Libros/Expedientes',
    tone: 'warning',
  },
  {
    value: 'dir_biblioteca',
    label: 'Dirección de Biblioteca · Admin Scopus',
    desc: 'Portal Docente + Auditoría Scopus (Recuperación AF-ID con gestión de radicados y APC No Indexados sin montos)',
    tone: 'primary',
  },
  {
    value: 'gestor_mentoria',
    label: 'Gestor de Mentoría y Servicios de Unidad',
    desc: 'Acompañamiento acotado a su unidad académica, mentorías propias y radicación de servicios sin visibilidad de precios',
    tone: 'info',
  },
  {
    value: 'editor_libros',
    label: 'Gestora Editorial',
    desc: 'Libros, Certificados, su revista asignada, Expedientes y lectura en APC/Traducciones prefiltrados a su Facultad',
    tone: 'primary',
  },
  {
    value: 'editor_revista',
    label: 'Coeditor(a) / Gestor(a) de Facultad',
    desc: 'Su revista asignada, Expedientes, Mentorías y lectura en APC/Traducciones prefiltrados a su Facultad',
    tone: 'info',
  },
  {
    value: 'admin_ojs',
    label: 'Administradora OJS (5 Revistas)',
    desc: 'Edición técnica transversal de las 5 Revistas Científicas, Planificador, Similitud y Mentorías',
    tone: 'info',
  },
  {
    value: 'asistente',
    label: 'Apoyo Editorial',
    desc: 'Edición en Planificador, Similitud, Mentorías y Escuela; consulta en Revistas y Libros',
    tone: 'neutral',
  },
  {
    value: 'editor_jefe',
    label: 'Editor(a) en Jefe de Revista',
    desc: 'Vista dual: gestión exclusiva de su propia revista + su panel y ventanilla como Docente Investigador',
    tone: 'success',
  },
  {
    value: 'decano_facultad',
    label: 'Decanatura / Dirección de Facultad',
    desc: 'Panel 360° exclusivo de su propia facultad o departamento asignado',
    tone: 'info',
  },
  {
    value: 'apoyo_metrik',
    label: 'Equipo Metri-K',
    desc: 'Producción Scopus, Verificador de Revistas Científicas / Radar CSAB y seguimiento de tareas en Planificador',
    tone: 'info',
  },
  {
    value: 'investigador',
    label: 'Investigador(a) Docente',
    desc: 'Acceso personal por Cédula a Mi Producción 360° y Ventanilla Docente de servicios',
    tone: 'success',
  },
];

function getRoleLabel(role: string): string {
  const normalized = normalizeAppRole(role);
  return ROLE_OPTIONS.find((r) => r.value === normalized)?.label ?? normalized;
}

function getRoleTone(role: string): MetrikBadgeTone {
  const normalized = normalizeAppRole(role);
  return ROLE_OPTIONS.find((r) => r.value === normalized)?.tone ?? 'neutral';
}

const SCOPED_JOURNAL_ROLES: readonly Role[] = ['editor_revista', 'editor_libros', 'editor_jefe'];

interface PendingRosterMember {
  email: string;
  full_name: string;
  role: string;
  journal_name: string | null;
}

const OFFICIAL_ROSTER_PREVIEW: PendingRosterMember[] = PUBLICACIONES_TEAM_MASTER.filter(
  (m) => m.active && m.appRole !== 'admin',
).map((m) => ({
  email: m.email,
  full_name: m.canonicalName,
  role: m.appRole,
  journal_name: m.journalName,
}));

interface UserProfileRow {
  id: string;
  email: string;
  full_name: string | null;
  role: Role;
  app_role?: string | null;
  journal_id: string | null;
  avatar_url: string | null;
  active: boolean;
  created_at?: string | null;
}

interface JournalOption {
  id: string;
  name: string;
}

interface ProvisionResultRow {
  email: string;
  full_name?: string;
  role: string;
  journal_name?: string | null;
  success: boolean;
  createdNew?: boolean;
  passwordApplied?: boolean;
  note?: string;
  error?: string;
}

type StatusFilter = 'all' | 'active' | 'pending' | 'inactive';

interface UnifiedUserRow {
  rowKey: string;
  kind: 'existing' | 'pending';
  id: string | null;
  full_name: string;
  email: string;
  role: string;
  roleLabel: string;
  journal_name: string;
  avatar_url: string | null;
  active: boolean;
  statusKey: 'active' | 'inactive' | 'pending';
  created_at: string | null;
  createdTs: number;
  rawUser?: UserProfileRow;
  rawPending?: PendingRosterMember;
}

export default function UsersPage() {
  const { profile, loading: authLoading } = useAuth();
  const [users, setUsers] = useState<UserProfileRow[]>([]);
  const [journals, setJournals] = useState<JournalOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasServiceKey, setHasServiceKey] = useState<boolean | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  // Create / Edit Sheet
  const [showModal, setShowModal] = useState(false);
  const [editUser, setEditUser] = useState<UserProfileRow | null>(null);
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>('asistente');
  const [journalId, setJournalId] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState('');

  // Batch Provisioning Sheet
  const [showProvisionModal, setShowProvisionModal] = useState(false);
  const [defaultPassword, setDefaultPassword] = useState('Unisimon2026*');
  const [resetExistingPasswords, setResetExistingPasswords] = useState(true);
  const [provisioning, setProvisioning] = useState(false);
  const [provisionResults, setProvisionResults] = useState<ProvisionResultRow[] | null>(null);
  const [provisionError, setProvisionError] = useState('');
  const [copiedCredentials, setCopiedCredentials] = useState(false);

  const loadData = useCallback(async () => {
    const supabase = createClient();
    const [uRes, jRes, cfgRes] = await Promise.all([
      supabase.from('user_profiles').select('*').order('full_name', { ascending: true }),
      supabase.from('journals').select('id, name').order('name'),
      fetch('/api/admin/users')
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]);
    const roleOverrides: Record<string, string> = cfgRes?.roleOverrides || {};
    const mergedUsers: UserProfileRow[] = (uRes.data || []).map(
      (p: Omit<UserProfileRow, 'role'> & { role?: string | null }) => ({
        ...p,
        role: normalizeAppRole(roleOverrides[p.id] || p.app_role || p.role),
      }),
    );
    setUsers(mergedUsers);
    setJournals((jRes.data || []) as JournalOption[]);
    if (cfgRes && typeof cfgRes.hasServiceRoleKey === 'boolean') {
      setHasServiceKey(cfgRes.hasServiceRoleKey);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (profile && profile.role !== 'admin' && profile.role !== 'vicerrector') return;
    const timer = window.setTimeout(() => {
      void loadData();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [profile, loadData]);

  const openCreateFromPending = useCallback(
    (pending: PendingRosterMember) => {
      setEditUser(null);
      setEmail(pending.email);
      setFullName(pending.full_name);
      setPassword('Unisimon2026*');
      setRole(normalizeAppRole(pending.role));
      const matchedJournal = pending.journal_name
        ? journals.find(
            (j) => j.name?.toLowerCase()?.trim() === pending.journal_name?.toLowerCase()?.trim(),
          )
        : null;
      setJournalId(matchedJournal ? matchedJournal.id : '');
      setFormError('');
      setAvatarFile(null);
      setAvatarPreview('');
      setShowModal(true);
    },
    [journals],
  );

  const openCreate = useCallback(() => {
    setEditUser(null);
    setEmail('');
    setFullName('');
    setPassword('');
    setRole('asistente');
    setJournalId('');
    setFormError('');
    setAvatarFile(null);
    setAvatarPreview('');
    setShowModal(true);
  }, []);

  const openEdit = useCallback((u: UserProfileRow) => {
    setEditUser(u);
    setEmail(u.email || '');
    setFullName(u.full_name || '');
    setPassword('');
    setRole(normalizeAppRole(u.role));
    setJournalId(u.journal_id || '');
    setFormError('');
    setAvatarFile(null);
    setAvatarPreview(u.avatar_url || '');
    setShowModal(true);
  }, []);

  const uploadAvatar = async (userId: string): Promise<string | null> => {
    if (!avatarFile) return null;
    const supabase = createClient();
    const ext = avatarFile.name.split('.').pop();
    const path = `${userId}.${ext}`;
    const { error } = await supabase.storage
      .from('avatars')
      .upload(path, avatarFile, { upsert: true });
    if (error) {
      console.error('Avatar upload error:', error);
      return null;
    }
    const { data: urlData } = supabase.storage.from('avatars').getPublicUrl(path);
    return urlData.publicUrl;
  };

  const handleSave = async () => {
    setFormError('');
    if (!editUser && (!email.trim() || !password)) {
      setFormError('Email y contraseña son obligatorios');
      return;
    }
    if (SCOPED_JOURNAL_ROLES.includes(role) && !journalId) {
      setFormError('Selecciona la revista asignada para este perfil');
      return;
    }

    setSaving(true);
    try {
      if (editUser) {
        const avatarUrl = await uploadAvatar(editUser.id);
        const res = await fetch('/api/admin/users', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: editUser.id,
            full_name: fullName.trim() || null,
            role,
            journal_id: SCOPED_JOURNAL_ROLES.includes(role) ? journalId || null : null,
            avatar_url: avatarUrl,
            password: password.trim() || undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setSaving(false);
          setFormError(data.error || 'Error al actualizar el usuario');
          return;
        }
        toast.success('Usuario y permisos actualizados.');
      } else {
        const res = await fetch('/api/admin/users', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: email.trim(),
            password,
            full_name: fullName.trim() || null,
            role,
            journal_id: SCOPED_JOURNAL_ROLES.includes(role) ? journalId || null : null,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setSaving(false);
          setFormError(data.error || 'Error al crear el usuario');
          return;
        }
        if (avatarFile && data.id) {
          const avatarUrl = await uploadAvatar(data.id);
          if (avatarUrl) {
            await fetch('/api/admin/users', {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: data.id, avatar_url: avatarUrl }),
            });
          }
        }
        toast.success('Cuenta institucional creada correctamente.');
      }

      setSaving(false);
      setShowModal(false);
      await loadData();
    } catch (err: unknown) {
      setSaving(false);
      const msg = err instanceof Error ? err.message : 'Error de conexión';
      setFormError(msg);
    }
  };

  const toggleActive = useCallback(
    async (u: UserProfileRow) => {
      if (u.id === profile?.id || u.role === 'admin') return;
      const nextActive = !u.active;
      const res = await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: u.id, active: nextActive }),
      });
      if (res.ok) {
        toast.success(
          nextActive
            ? `Acceso activado para ${u.full_name || u.email}.`
            : `Acceso desactivado para ${u.full_name || u.email}.`,
        );
      } else {
        toast.error('No se pudo actualizar el estado del usuario.');
      }
      await loadData();
    },
    [profile?.id, loadData],
  );

  const handleProvisionTeam = async () => {
    setProvisionError('');
    setProvisionResults(null);
    if (!defaultPassword.trim() || defaultPassword.trim().length < 6) {
      setProvisionError('Ingresa una contraseña inicial de mínimo 6 caracteres.');
      return;
    }
    setProvisioning(true);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'provision_team',
          defaultPassword: defaultPassword.trim(),
          resetExistingPasswords,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setProvisionError(data.error || 'Error al sincronizar el equipo');
      } else {
        const list = (data.results || []) as ProvisionResultRow[];
        setProvisionResults(list);
        toast.success('Sincronización del equipo oficial completada.');
        await loadData();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error de red';
      setProvisionError(msg);
    } finally {
      setProvisioning(false);
    }
  };

  const copyCredentialsList = async () => {
    if (!provisionResults) return;
    const lines = [
      'ACCESOS SIGED — UNIVERSIDAD SIMÓN BOLÍVAR',
      '====================================================',
      ...provisionResults
        .filter((r) => r.success)
        .map((r) => {
          const roleLabel = getRoleLabel(r.role);
          const pwdInfo = r.passwordApplied
            ? defaultPassword.trim()
            : '(conserva su clave actual)';
          return `• ${r.full_name || r.email} (${roleLabel}${r.journal_name ? ` - ${r.journal_name}` : ''})\n  Usuario: ${r.email}\n  Clave: ${pwdInfo}`;
        }),
    ];
    await navigator.clipboard.writeText(lines.join('\n\n'));
    setCopiedCredentials(true);
    toast.success('Listado de accesos copiado al portapapeles.');
    window.setTimeout(() => setCopiedCredentials(false), 2500);
  };

  // Unify DB users + pending official roster in a single pass
  const { unifiedRows, activeCount, inactiveCount, pendingCount } = useMemo(() => {
    const journalById = new Map<string, string>();
    for (const j of journals) {
      journalById.set(j.id, j.name);
    }

    const existingEmails = new Set<string>();
    const rows: UnifiedUserRow[] = [];
    let act = 0;
    let inact = 0;

    for (const u of users) {
      const cleanEmail = (u.email || '').toLowerCase().trim();
      if (cleanEmail) existingEmails.add(cleanEmail);
      if (u.active) act += 1;
      else inact += 1;

      const resolvedJournal =
        SCOPED_JOURNAL_ROLES.includes(u.role) && u.journal_id
          ? (journalById.get(u.journal_id) ?? '—')
          : '—';

      rows.push({
        rowKey: `user:${u.id}`,
        kind: 'existing',
        id: u.id,
        full_name: u.full_name || '—',
        email: u.email || '—',
        role: u.role,
        roleLabel: getRoleLabel(u.role),
        journal_name: resolvedJournal,
        avatar_url: u.avatar_url || null,
        active: Boolean(u.active),
        statusKey: u.active ? 'active' : 'inactive',
        created_at: u.created_at || null,
        createdTs: u.created_at ? new Date(u.created_at).getTime() || 0 : 0,
        rawUser: u,
      });
    }

    let pend = 0;
    for (const m of OFFICIAL_ROSTER_PREVIEW) {
      if (existingEmails.has(m.email.toLowerCase().trim())) continue;
      pend += 1;
      rows.push({
        rowKey: `pending:${m.email}`,
        kind: 'pending',
        id: null,
        full_name: m.full_name,
        email: m.email,
        role: m.role,
        roleLabel: getRoleLabel(m.role),
        journal_name: m.journal_name || '—',
        avatar_url: null,
        active: false,
        statusKey: 'pending',
        created_at: null,
        createdTs: 0,
        rawPending: m,
      });
    }

    return {
      unifiedRows: rows,
      activeCount: act,
      inactiveCount: inact,
      pendingCount: pend,
    };
  }, [users, journals]);

  const filteredRows = useMemo(() => {
    if (statusFilter === 'all') return unifiedRows;
    return unifiedRows.filter((r) => r.statusKey === statusFilter);
  }, [unifiedRows, statusFilter]);

  const kpiItems = useMemo<MetrikKpiItem[]>(
    () => [
      {
        id: 'total-db',
        label: 'Cuentas Registradas',
        value: users.length,
        hint: `${unifiedRows.length} registros totales en matriz`,
        icon: <Users />,
        active: statusFilter === 'all',
        onClick: () => setStatusFilter('all'),
      },
      {
        id: 'activos',
        label: 'Usuarios Activos',
        value: activeCount,
        hint: inactiveCount > 0 ? `${inactiveCount} desactivados` : '100% habilitados',
        badge: { text: 'Habilitados', tone: 'success' },
        icon: <UserCheck />,
        active: statusFilter === 'active',
        onClick: () => setStatusFilter((prev) => (prev === 'active' ? 'all' : 'active')),
      },
      {
        id: 'pendientes',
        label: 'Pendientes Activar',
        value: pendingCount,
        hint:
          pendingCount > 0
            ? 'Integrantes oficiales sin clave'
            : 'Equipo oficial completo en Auth',
        badge:
          pendingCount > 0
            ? { text: 'Por activar', tone: 'warning' }
            : { text: 'Completo', tone: 'primary' },
        icon: <Clock />,
        active: statusFilter === 'pending',
        onClick: () => setStatusFilter((prev) => (prev === 'pending' ? 'all' : 'pending')),
      },
      {
        id: 'roles',
        label: 'Perfiles RBAC',
        value: ROLE_OPTIONS.length,
        hint: `${OFFICIAL_ROSTER_PREVIEW.length} cargos en plantilla oficial`,
        icon: <Shield />,
      },
    ],
    [users.length, unifiedRows.length, activeCount, inactiveCount, pendingCount, statusFilter],
  );

  const chipItems = useMemo<MetrikChipFilterItem<StatusFilter>[]>(
    () => [
      { value: 'all', label: 'Todos', count: unifiedRows.length },
      { value: 'active', label: 'Activos', count: activeCount },
      { value: 'pending', label: 'Pendientes activar', count: pendingCount },
      { value: 'inactive', label: 'Inactivos', count: inactiveCount },
    ],
    [unifiedRows.length, activeCount, pendingCount, inactiveCount],
  );

  const columns = useMemo<ColumnDef<UnifiedUserRow>[]>(
    () => [
      {
        id: 'usuario',
        header: 'Usuario',
        accessorFn: (r) => r.full_name || r.email,
        cell: ({ row }) => {
          const r = row.original;
          const initials = (r.full_name !== '—' ? r.full_name : r.email)
            .substring(0, 2)
            .toUpperCase();
          return (
            <div
              className={cn(
                'flex items-center gap-2.5 min-w-0',
                r.statusKey === 'inactive' && 'opacity-60',
              )}
            >
              {r.avatar_url ? (
                <img
                  src={r.avatar_url}
                  alt={r.full_name}
                  className="size-8 rounded-full object-cover border border-border shrink-0"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className={cn(
                    'size-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0',
                    r.kind === 'pending'
                      ? 'border border-dashed border-border-strong bg-surface-muted text-fg-muted'
                      : 'bg-primary-soft text-teal-800',
                  )}
                >
                  {initials}
                </div>
              )}
              <span className="font-medium text-sm text-fg truncate">{r.full_name}</span>
            </div>
          );
        },
      },
      {
        id: 'correo',
        header: 'Correo Institucional',
        accessorFn: (r) => r.email,
        cell: ({ row }) => (
          <span className="font-mono text-xs text-fg-muted break-all">{row.original.email}</span>
        ),
      },
      {
        id: 'rol',
        header: 'Perfil / Rol',
        accessorFn: (r) => r.roleLabel,
        cell: ({ row }) => (
          <Badge tone={getRoleTone(row.original.role)} size="sm">
            {row.original.roleLabel}
          </Badge>
        ),
      },
      {
        id: 'revista',
        header: 'Revista Asignada',
        accessorFn: (r) => r.journal_name,
        cell: ({ row }) => (
          <span className="text-xs text-fg-muted">{row.original.journal_name}</span>
        ),
      },
      {
        id: 'estado',
        header: 'Estado',
        accessorFn: (r) => r.statusKey,
        cell: ({ row }) => {
          const st = row.original.statusKey;
          if (st === 'pending') {
            return (
              <Badge tone="warning" size="sm" dot>
                Pendiente activar
              </Badge>
            );
          }
          if (st === 'active') {
            return (
              <Badge tone="success" size="sm" dot>
                Activo
              </Badge>
            );
          }
          return (
            <Badge tone="neutral" size="sm">
              Inactivo
            </Badge>
          );
        },
      },
      {
        id: 'creado',
        header: 'Creado',
        accessorFn: (r) => r.createdTs,
        cell: ({ row }) => (
          <span className="font-mono text-xs text-fg-muted tabular-nums sm:whitespace-nowrap">
            {row.original.created_at
              ? new Date(row.original.created_at).toLocaleDateString('es-CO')
              : '—'}
          </span>
        ),
      },
      {
        id: 'acciones',
        header: 'Acciones',
        enableSorting: false,
        cell: ({ row }) => {
          const r = row.original;
          if (r.kind === 'pending' && r.rawPending) {
            const pendingTarget = r.rawPending;
            return (
              <div
                data-stack-full="true"
                className="flex flex-wrap items-center justify-end gap-1.5"
              >
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  leftIcon={<KeyRound aria-hidden="true" />}
                  onClick={() => openCreateFromPending(pendingTarget)}
                >
                  Activar clave
                </Button>
              </div>
            );
          }

          if (r.kind === 'existing' && r.rawUser) {
            const userTarget = r.rawUser;
            return (
              <div className="flex items-center justify-end gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Editar perfil o clave de ${r.full_name !== '—' ? r.full_name : r.email}`}
                  onClick={() => openEdit(userTarget)}
                >
                  <Pencil className="size-4" aria-hidden="true" />
                </Button>
                {r.id !== profile?.id && r.role !== 'admin' ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={
                      r.active
                        ? `Desactivar acceso de ${r.full_name !== '—' ? r.full_name : r.email}`
                        : `Activar acceso de ${r.full_name !== '—' ? r.full_name : r.email}`
                    }
                    onClick={() => void toggleActive(userTarget)}
                  >
                    {r.active ? (
                      <UserX className="size-4 text-warning" aria-hidden="true" />
                    ) : (
                      <UserCheck className="size-4 text-success" aria-hidden="true" />
                    )}
                  </Button>
                ) : null}
              </div>
            );
          }

          return null;
        },
      },
    ],
    [openCreateFromPending, openEdit, toggleActive, profile?.id],
  );

  const searchUserFn = useCallback((row: UnifiedUserRow, q: string) => {
    const haystack = [
      row.full_name,
      row.email,
      row.roleLabel,
      row.role,
      row.journal_name,
      row.statusKey === 'pending'
        ? 'pendiente activar'
        : row.statusKey === 'active'
          ? 'activo'
          : 'inactivo',
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  }, []);

  if (authLoading) {
    return (
      <MetrikPageShell>
        <MetrikLoadingState kpiCount={4} rows={6} />
      </MetrikPageShell>
    );
  }

  if (profile && profile.role !== 'admin' && profile.role !== 'vicerrector') {
    return (
      <MetrikPageShell>
        <Card className="rounded-xl">
          <CardHeader>
            <EmptyState
              icon={<ShieldAlert aria-hidden="true" />}
              title="Sin permisos"
              description="Solo los administradores pueden gestionar usuarios, roles y permisos RBAC."
              action={
                <Button asChild variant="primary" size="sm">
                  <Link href="/">Ir al Dashboard</Link>
                </Button>
              }
            />
          </CardHeader>
        </Card>
      </MetrikPageShell>
    );
  }

  if (loading) {
    return (
      <MetrikPageShell>
        <MetrikLoadingState kpiCount={4} rows={6} />
      </MetrikPageShell>
    );
  }

  const readyProvisionCount =
    provisionResults !== null ? provisionResults.filter((r) => r.success).length : 0;

  return (
    <MetrikPageShell>
      <MetrikPageHeader
        eyebrow="Configuración · Control de acceso RBAC"
        badgeText={`${ROLE_OPTIONS.length} roles institucionales`}
        badgeTone="primary"
        title="Gestión de Usuarios, Roles y Perfiles RBAC"
        description={
          pendingCount > 0
            ? `${users.length} cuentas activas en base de datos · ${pendingCount} pendientes por activar clave.`
            : `${users.length} cuentas activas en base de datos · Equipo oficial completo.`
        }
        actions={
          <>
            <Button
              asChild
              variant="outline"
              size="sm"
              leftIcon={<ArrowLeft aria-hidden="true" />}
            >
              <Link href="/settings">Configuración general</Link>
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              leftIcon={<Sparkles aria-hidden="true" />}
              onClick={() => {
                setProvisionError('');
                setProvisionResults(null);
                setShowProvisionModal(true);
              }}
            >
              Configurar Equipo Oficial ({OFFICIAL_ROSTER_PREVIEW.length})
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              leftIcon={<Plus aria-hidden="true" />}
              onClick={openCreate}
            >
              Nuevo Usuario
            </Button>
          </>
        }
      />

      {hasServiceKey === false ? (
        <Alert tone="warning">
          <AlertTitle>
            Modo sin llave administrativa (<code className="font-mono text-xs">SUPABASE_SERVICE_ROLE_KEY</code>)
          </AlertTitle>
          <AlertDescription>
            Puedes crear usuarios nuevos y actualizar todos los roles, pero para cambiar o
            sobrescribir contraseñas de usuarios ya existentes desde aquí, agrega{' '}
            <code className="font-mono text-xs">SUPABASE_SERVICE_ROLE_KEY</code> en{' '}
            <code className="font-mono text-xs">.env.local</code> y reinicia el servidor.
          </AlertDescription>
        </Alert>
      ) : null}

      <MetrikKpiStrip columns={4} items={kpiItems} />

      <MetrikActiveFilterBar
        visible={statusFilter !== 'all'}
        summary={
          <span>
            Mostrando <strong>{filteredRows.length}</strong> de{' '}
            <strong>{unifiedRows.length}</strong> cuentas para estado:{' '}
            <strong>
              {statusFilter === 'active'
                ? 'Activos'
                : statusFilter === 'pending'
                  ? 'Pendientes activar'
                  : 'Inactivos'}
            </strong>
          </span>
        }
        onReset={() => setStatusFilter('all')}
      />

      <MetrikSectionCard
        eyebrow="Directorio de accesos y aprovisionamiento"
        title="Cuentas Institucionales y Plantilla Oficial"
        description="Consulta, edita permisos, actualiza contraseñas o activa integrantes pendientes del equipo editorial."
      >
        <div className="space-y-4">
          <MetrikChipFilterBar
            items={chipItems}
            value={statusFilter}
            onChange={setStatusFilter}
            ariaLabel="Filtrar cuentas por estado"
          />

          <MetrikDataTable
            columns={columns}
            data={filteredRows}
            resetKey={statusFilter}
            searchFn={searchUserFn}
            searchPlaceholder="Buscar por nombre, correo, rol o revista..."
            searchAriaLabel="Buscar usuarios institucionales"
            pageSize={20}
            stackOnMobile
            onClearFilters={statusFilter !== 'all' ? () => setStatusFilter('all') : undefined}
            emptyTitle="No se encontraron usuarios"
            emptyDescription="Ajusta la búsqueda o restablece el filtro de estado."
          />
        </div>
      </MetrikSectionCard>

      {/* Sheet 1: Crear / Editar Usuario (16 roles RBAC) */}
      <MetrikResponsiveSheet
        open={showModal}
        onOpenChange={(next) => {
          if (!saving) setShowModal(next);
        }}
        eyebrow={editUser ? 'Edición de cuenta RBAC' : 'Alta institucional'}
        title={editUser ? 'Editar Usuario y Permisos' : 'Nuevo Usuario'}
        description="Configura datos de identificación, fotografía de perfil, clave de acceso y rol dentro de los 16 roles RBAC institucionales."
        desktopClassName="sm:max-w-xl"
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => setShowModal(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="primary"
              loading={saving}
              onClick={() => void handleSave()}
            >
              {editUser ? 'Guardar cambios' : 'Crear usuario'}
            </Button>
          </>
        }
      >
        {formError ? (
          <Alert tone="danger">
            <AlertDescription>{formError}</AlertDescription>
          </Alert>
        ) : null}

        {/* Avatar Upload */}
        <div className="flex justify-center">
          <label
            htmlFor="user-avatar-file"
            className="group flex flex-col items-center gap-1.5 cursor-pointer"
          >
            <input
              id="user-avatar-file"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  setAvatarFile(file);
                  setAvatarPreview(URL.createObjectURL(file));
                }
              }}
            />
            {avatarPreview ? (
              <img
                src={avatarPreview}
                alt="Vista previa de fotografía de perfil"
                className="size-20 rounded-full object-cover border-2 border-border transition-colors duration-fast group-hover:border-primary"
              />
            ) : (
              <div className="size-20 rounded-full bg-surface-muted border-2 border-dashed border-border-strong flex flex-col items-center justify-center gap-1 text-fg-muted transition-colors duration-fast group-hover:border-primary group-hover:text-primary">
                <Camera className="size-5" aria-hidden="true" />
                <span className="text-[11px] font-medium">Foto</span>
              </div>
            )}
          </label>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="user-email-input" required>
            Correo institucional
          </Label>
          <Input
            id="user-email-input"
            type="email"
            value={email}
            disabled={Boolean(editUser)}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="usuario@unisimon.edu.co"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="user-fullname-input">Nombre completo</Label>
          <Input
            id="user-fullname-input"
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Nombre y apellidos"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="user-password-input" required={!editUser}>
            {editUser ? 'Asignar nueva contraseña (opcional)' : 'Contraseña inicial'}
          </Label>
          <Input
            id="user-password-input"
            type="text"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={
              editUser
                ? 'Dejar vacío para conservar su clave actual'
                : 'Mínimo 6 caracteres (ej. Unisimon2026*)'
            }
          />
        </div>

        {SCOPED_JOURNAL_ROLES.includes(role) ? (
          <div className="space-y-1.5">
            <Label htmlFor="user-journal-select" required>
              Revista asignada
            </Label>
            <Select
              value={journalId || '__none__'}
              onValueChange={(val) => setJournalId(val === '__none__' ? '' : val)}
            >
              <SelectTrigger id="user-journal-select">
                <SelectValue placeholder="Seleccionar revista..." />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">Seleccionar revista...</SelectItem>
                {journals.map((j) => (
                  <SelectItem key={j.id} value={j.id}>
                    {j.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}

        <div className="space-y-2">
          <Label required>Perfil de acceso (16 roles RBAC)</Label>
          <div role="radiogroup" aria-label="Perfil de acceso RBAC" className="space-y-2">
            {ROLE_OPTIONS.map((r) => {
              const selected = role === r.value;
              return (
                <button
                  key={r.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setRole(r.value)}
                  className={cn(
                    'w-full text-left flex items-start gap-3 rounded-lg border p-3 transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    selected
                      ? 'border-primary bg-primary-soft/35'
                      : 'border-border bg-surface hover:bg-surface-muted/60',
                  )}
                >
                  <Shield
                    className={cn(
                      'size-4 mt-0.5 shrink-0',
                      selected ? 'text-primary' : 'text-fg-subtle',
                    )}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs sm:text-sm font-semibold text-fg">{r.label}</span>
                      <Badge tone={r.tone} size="sm">
                        {r.value}
                      </Badge>
                    </div>
                    <p className="text-xs text-fg-muted leading-relaxed">{r.desc}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </MetrikResponsiveSheet>

      {/* Sheet 2: Aprovisionamiento Masivo del Equipo Oficial */}
      <MetrikResponsiveSheet
        open={showProvisionModal}
        onOpenChange={(next) => {
          if (!provisioning) setShowProvisionModal(next);
        }}
        eyebrow="Aprovisionamiento masivo RBAC"
        title={`Configurar Equipo Oficial (${OFFICIAL_ROSTER_PREVIEW.length} Perfiles)`}
        description="Crea automáticamente las cuentas institucionales faltantes y sincroniza los 16 roles RBAC y revistas asignadas de todo el equipo según la matriz oficial aprobada, sin modificar las cuentas de Administrador."
        desktopClassName="sm:max-w-2xl"
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              disabled={provisioning}
              onClick={() => setShowProvisionModal(false)}
            >
              Cerrar
            </Button>
            <Button
              type="button"
              variant="primary"
              loading={provisioning}
              leftIcon={<Sparkles aria-hidden="true" />}
              onClick={() => void handleProvisionTeam()}
            >
              {provisioning
                ? 'Sincronizando cuentas...'
                : `Sincronizar los ${OFFICIAL_ROSTER_PREVIEW.length} Usuarios`}
            </Button>
          </>
        }
      >
        {provisionError ? (
          <Alert tone="danger">
            <AlertDescription>{provisionError}</AlertDescription>
          </Alert>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="provision-default-pwd" required>
            Contraseña inicial para entregar al equipo
          </Label>
          <Input
            id="provision-default-pwd"
            type="text"
            value={defaultPassword}
            onChange={(e) => setDefaultPassword(e.target.value)}
            placeholder="Ej. Unisimon2026*"
          />
          <p className="text-xs text-fg-muted">
            Cada usuario podrá cambiarla luego desde el menú inferior izquierdo (
            <em>Cambiar contraseña</em>).
          </p>
        </div>

        <div className="flex items-start gap-3 rounded-lg border border-border bg-surface-muted/50 p-3">
          <Checkbox
            id="provision-reset-existing"
            checked={resetExistingPasswords}
            onCheckedChange={(checked) => setResetExistingPasswords(checked === true)}
            className="mt-0.5"
          />
          <Label
            htmlFor="provision-reset-existing"
            className="text-xs sm:text-sm font-normal leading-relaxed cursor-pointer"
          >
            Aplicar también esta contraseña a los integrantes que ya tenían cuenta creada{' '}
            <span className="text-fg-muted">
              (requiere <code className="font-mono text-[11px]">SUPABASE_SERVICE_ROLE_KEY</code>)
            </span>
          </Label>
        </div>

        {provisionResults !== null ? (
          <div className="space-y-3 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs sm:text-sm font-semibold text-fg tabular-nums">
                Resultado ({readyProvisionCount}/{provisionResults.length} listos)
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                leftIcon={
                  copiedCredentials ? (
                    <Check aria-hidden="true" />
                  ) : (
                    <Copy aria-hidden="true" />
                  )
                }
                onClick={() => void copyCredentialsList()}
              >
                {copiedCredentials ? 'Copiado' : 'Copiar accesos'}
              </Button>
            </div>

            <div className="rounded-lg border border-border overflow-hidden">
              <Table stackable>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nombre</TableHead>
                    <TableHead>Usuario</TableHead>
                    <TableHead>Estado</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {provisionResults.map((r, idx) => (
                    <TableRow key={`${r.email}-${idx}`}>
                      <TableCell label="Nombre" className="font-medium text-xs text-fg">
                        {r.full_name || r.email}
                      </TableCell>
                      <TableCell
                        label="Usuario"
                        className="font-mono text-[11px] text-fg-muted break-all"
                      >
                        {r.email}
                      </TableCell>
                      <TableCell label="Estado">
                        {r.success ? (
                          <Badge tone="success" size="sm" dot>
                            {r.createdNew
                              ? 'Cuenta creada + clave asignada'
                              : r.passwordApplied
                                ? 'Perfil + clave actualizados'
                                : `Perfil actualizado${r.note ? ` (${r.note})` : ''}`}
                          </Badge>
                        ) : (
                          <Badge tone="danger" size="sm">
                            {r.error || 'Error'}
                          </Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        ) : null}
      </MetrikResponsiveSheet>
    </MetrikPageShell>
  );
}
