'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Bell,
  CheckCheck,
  MailCheck,
  Inbox,
  FileSignature,
  DollarSign,
  Sparkles,
  Clock,
  HelpCircle,
  Camera,
  User,
  UserCheck,
  LogOut,
  ChevronDown,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';

interface NotificationItem {
  id: string;
  category: string;
  severity: 'info' | 'success' | 'warning' | 'critical';
  title: string;
  message: string;
  action_url: string | null;
  entity_code: string | null;
  actor_name: string | null;
  is_read: boolean;
  email_status: string;
  created_at: string;
}

const APPROVAL_ROLES = new Set(['admin', 'gestor_firmas', 'editor_libros']);

export default function NotificationBellBar() {
  const { profile, user, hasAccess, signOut } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [filter, setFilter] = useState<'all' | 'unread' | 'sla'>('all');
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [pendingApprovalsCount, setPendingApprovalsCount] = useState<number>(0);
  const [trmToday, setTrmToday] = useState<{ usdCop: number; vigenciaDesde?: string } | null>(null);
  const [sendingTest, setSendingTest] = useState(false);
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);

  const isNatalyDirector = (profile?.email || '').toLowerCase().trim() === 'nataly.galan@unisimon.edu.co';
  const canUseApprovalsInbox = Boolean((profile?.role && APPROVAL_ROLES.has(profile.role)) || isNatalyDirector);
  const canSeeTrm = Boolean(
    profile?.role && ['admin', 'director', 'coord_proyectos'].includes(profile.role)
  );

  const loadNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const res = await fetch('/api/notifications', { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        setNotifications(json.notifications || []);
        setUnreadCount(Number(json.unreadCount || 0));
      }
    } catch {
      // ignore transient network errors
    }
  }, [user]);

  const loadAuxCounters = useCallback(async () => {
    if (!user || !profile) return;
    if (canUseApprovalsInbox) {
      fetch('/api/approvals-inbox?summary=1', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (j && typeof j.totalMyPending === 'number') {
            setPendingApprovalsCount(j.totalMyPending);
          }
        })
        .catch(() => {});
    }
    if (canSeeTrm) {
      fetch('/api/finance-reconciliation?onlyTrm=1', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (j?.trm?.usdCop) {
            setTrmToday({ usdCop: j.trm.usdCop, vigenciaDesde: j.trm.vigenciaDesde });
          }
        })
        .catch(() => {});
    }
  }, [user, profile, canUseApprovalsInbox, canSeeTrm]);

  useEffect(() => {
    loadNotifications();
    loadAuxCounters();

    // Trigger SLA breach check once silently after mount for staff
    if (profile?.role && !['investigador', 'decano_facultad'].includes(profile.role)) {
      const tSla = setTimeout(() => {
        fetch('/api/notifications', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'sync_sla_alerts' }),
        })
          .then(() => loadNotifications())
          .catch(() => {});
      }, 2800);
      return () => clearTimeout(tSla);
    }
  }, [loadNotifications, loadAuxCounters, profile?.role]);

  // Supabase Realtime channel + 45s lightweight fallback poll
  useEffect(() => {
    if (!user) return;
    const supabase = createClient();
    const channel = supabase
      .channel('pubmanager-live-bell')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'app_notifications' },
        () => {
          loadNotifications();
          loadAuxCounters();
        }
      )
      .subscribe();

    const interval = setInterval(() => {
      loadNotifications();
    }, 45_000);

    return () => {
      clearInterval(interval);
      supabase.removeChannel(channel);
    };
  }, [user, loadNotifications, loadAuxCounters]);

  useEffect(() => {
    const onDocClick = (ev: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
      if (profileMenuRef.current && !profileMenuRef.current.contains(ev.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    if (open || profileMenuOpen) document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open, profileMenuOpen]);

  const markRead = async (id: string) => {
    await fetch('/api/notifications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'mark_read', id }),
    });
    if (id === 'all') {
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadCount(0);
    } else {
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
    }
  };

  const handleOpenNotification = async (n: NotificationItem) => {
    if (!n.is_read) {
      await markRead(n.id);
    }
    setOpen(false);
    if (n.action_url) {
      let targetUrl = n.action_url;
      // Ensure mentoring alerts always land directly in Mentorías -> Registro (and highlight/open the notified request)
      if (targetUrl === '/mentorias' || (n.category === 'mentorias' && targetUrl.startsWith('/mentorias') && !targetUrl.includes('tab='))) {
        const qPart = n.actor_name ? `&q=${encodeURIComponent(n.actor_name)}` : '';
        targetUrl = `/mentorias?tab=registro${qPart}&t=${Date.now()}`;
      } else if (n.category === 'mentorias' && targetUrl.startsWith('/mentorias')) {
        targetUrl = `${targetUrl}${targetUrl.includes('?') ? '&' : '?'}t=${Date.now()}`;
      }
      router.push(targetUrl);
    }
  };

  const handleSendTest = async () => {
    setSendingTest(true);
    try {
      await fetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send_test' }),
      });
      await loadNotifications();
    } finally {
      setSendingTest(false);
    }
  };

  if (!user || !profile) return null;

  const filteredList = notifications.filter((n) => {
    if (filter === 'unread') return !n.is_read;
    if (filter === 'sla') return n.category === 'sla';
    return true;
  });

  const severityColors: Record<string, { bg: string; border: string; dot: string }> = {
    critical: { bg: '#FEF2F2', border: '#FECACA', dot: '#DC2626' },
    warning: { bg: '#FFFBEB', border: '#FDE68A', dot: '#D97706' },
    success: { bg: '#F0FDF4', border: '#BBF7D0', dot: '#16A34A' },
    info: { bg: '#F8FAFC', border: '#E2E8F0', dot: '#0284C7' },
  };

  return (
    <div
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 45,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'flex-end',
        gap: '10px',
        padding: '10px 24px',
        background: 'rgba(248, 250, 252, 0.88)',
        backdropFilter: 'blur(10px)',
        borderBottom: '1px solid #E2E8F0',
      }}
    >
      {canSeeTrm && trmToday && (
        <Link
          href={profile.role === 'admin' ? '/finances?tab=conciliacion' : '/apc'}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '6px 12px',
            borderRadius: '999px',
            background: '#ECFDF5',
            border: '1px solid #A7F3D0',
            color: '#065F46',
            fontSize: '12px',
            fontWeight: 700,
            textDecoration: 'none',
          }}
          title={
            profile.role === 'admin'
              ? 'TRM Oficial Superfinanciera · Clic para Conciliación Contable DataWave'
              : 'TRM Oficial Superfinanciera · Clic para Simulador Cambiario APC'
          }
        >
          <DollarSign size={13} />
          TRM Hoy: ${Math.round(trmToday.usdCop).toLocaleString('es-CO')} COP
        </Link>
      )}

      {canUseApprovalsInbox && (
        <Link
          href="/aprobaciones"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '7px',
            padding: '6px 13px',
            borderRadius: '999px',
            background: pendingApprovalsCount > 0 ? '#FFF7ED' : '#FFFFFF',
            border: `1px solid ${pendingApprovalsCount > 0 ? '#FDBA74' : '#CBD5E1'}`,
            color: pendingApprovalsCount > 0 ? '#9A3412' : '#334155',
            fontSize: '12px',
            fontWeight: 800,
            textDecoration: 'none',
            boxShadow: '0 1px 2px rgba(15, 23, 42, 0.04)',
          }}
        >
          <FileSignature size={14} />
          {isNatalyDirector ? 'Aprobar APC y Traducciones' : 'Firmas y VoBo en Lote'}
          {pendingApprovalsCount > 0 && (
            <span
              style={{
                background: '#EA580C',
                color: 'white',
                borderRadius: '999px',
                padding: '1px 7px',
                fontSize: '11px',
                fontWeight: 900,
              }}
            >
              {pendingApprovalsCount}
            </span>
          )}
        </Link>
      )}

      <Link
        href="/ayuda"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          padding: '6px 12px',
          borderRadius: '999px',
          background: '#FFFFFF',
          border: '1px solid #CBD5E1',
          color: '#0F172A',
          fontSize: '12px',
          fontWeight: 700,
          textDecoration: 'none',
          boxShadow: '0 1px 2px rgba(15, 23, 42, 0.04)',
        }}
        title="Centro de Ayuda, Metodología de Medición, Preguntas Frecuentes y Buzón de Retroalimentación"
      >
        <HelpCircle size={14} color="#09843B" />
        Ayuda & FAQ
      </Link>

      <div ref={dropdownRef} style={{ position: 'relative' }}>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label="Campana de notificaciones"
          style={{
            position: 'relative',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '7px 12px',
            borderRadius: '999px',
            border: '1px solid #CBD5E1',
            background: open ? '#0F172A' : '#FFFFFF',
            color: open ? '#FFFFFF' : '#0F172A',
            fontSize: '12.5px',
            fontWeight: 700,
            cursor: 'pointer',
            boxShadow: '0 1px 3px rgba(15, 23, 42, 0.06)',
          }}
        >
          <Bell size={15} />
          <span>Alertas</span>
          {unreadCount > 0 && (
            <span
              style={{
                background: '#DC2626',
                color: '#FFFFFF',
                borderRadius: '999px',
                padding: '1px 6px',
                fontSize: '10.5px',
                fontWeight: 900,
                lineHeight: 1.3,
              }}
            >
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>

        {open && (
          <div
            style={{
              position: 'absolute',
              right: 0,
              top: 'calc(100% + 8px)',
              width: '410px',
              maxWidth: '92vw',
              background: '#FFFFFF',
              borderRadius: '16px',
              border: '1px solid #CBD5E1',
              boxShadow: '0 20px 45px -12px rgba(15, 23, 42, 0.25)',
              overflow: 'hidden',
              zIndex: 80,
            }}
          >
            <div
              style={{
                padding: '14px 16px',
                background: 'linear-gradient(135deg, #04391B 0%, #09843B 60%, #0E7490 100%)',
                color: 'white',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div>
                <div style={{ fontWeight: 800, fontSize: '14px' }}>Centro de Notificaciones en Vivo</div>
                <div style={{ fontSize: '11px', opacity: 0.88 }}>
                  {unreadCount} sin leer · PostgreSQL Realtime + Correo Institucional
                </div>
              </div>
              <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() => markRead('all')}
                    title="Marcar todas como leídas"
                    style={{
                      border: '1px solid rgba(255,255,255,0.35)',
                      background: 'rgba(255,255,255,0.15)',
                      color: 'white',
                      borderRadius: '8px',
                      padding: '4px 8px',
                      fontSize: '11px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                    }}
                  >
                    <CheckCheck size={13} /> Leídas
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  style={{ background: 'transparent', border: 'none', color: 'white', cursor: 'pointer', padding: '2px' }}
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <div
              style={{
                padding: '8px 12px',
                background: '#F8FAFC',
                borderBottom: '1px solid #E2E8F0',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <div style={{ display: 'flex', gap: '4px' }}>
                {[
                  { key: 'all', label: `Todas (${notifications.length})` },
                  { key: 'unread', label: `No leídas (${unreadCount})` },
                  { key: 'sla', label: 'SLA' },
                ].map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setFilter(t.key as any)}
                    style={{
                      padding: '4px 10px',
                      borderRadius: '999px',
                      border: 'none',
                      fontSize: '11.5px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      background: filter === t.key ? '#09843B' : '#E2E8F0',
                      color: filter === t.key ? '#FFFFFF' : '#475569',
                    }}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {profile.role === 'admin' && (
                <button
                  type="button"
                  disabled={sendingTest}
                  onClick={handleSendTest}
                  style={{
                    border: '1px solid #CBD5E1',
                    background: 'white',
                    color: '#0F172A',
                    borderRadius: '7px',
                    padding: '3px 8px',
                    fontSize: '11px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  <Sparkles size={11} /> {sendingTest ? '...' : 'Probar'}
                </button>
              )}
            </div>

            <div style={{ maxHeight: '390px', overflowY: 'auto' }}>
              {filteredList.length === 0 ? (
                <div style={{ padding: '36px 20px', textAlign: 'center', color: '#64748B', fontSize: '13px' }}>
                  <Inbox size={28} color="#94A3B8" style={{ margin: '0 auto 8px' }} />
                  No tienes notificaciones en esta vista.
                </div>
              ) : (
                filteredList.map((n) => {
                  const st = severityColors[n.severity] || severityColors.info;
                  return (
                    <div
                      key={n.id}
                      onClick={() => handleOpenNotification(n)}
                      style={{
                        padding: '12px 15px',
                        borderBottom: '1px solid #F1F5F9',
                        background: n.is_read ? '#FFFFFF' : st.bg,
                        cursor: 'pointer',
                        transition: 'background 0.15s',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', fontWeight: n.is_read ? 700 : 800, color: '#0F172A' }}>
                          {!n.is_read && (
                            <span
                              style={{
                                width: '8px',
                                height: '8px',
                                borderRadius: '50%',
                                background: st.dot,
                                flexShrink: 0,
                              }}
                            />
                          )}
                          <span>{n.title}</span>
                        </div>
                        <span style={{ fontSize: '10.5px', color: '#64748B', whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                          <Clock size={10} />
                          {new Date(n.created_at).toLocaleDateString('es-CO', { day: '2-digit', month: 'short' })}
                        </span>
                      </div>
                      <div style={{ fontSize: '12px', color: '#475569', marginTop: '4px', lineHeight: 1.45 }}>
                        {n.message}
                      </div>
                      <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginTop: '6px', fontSize: '10.5px', color: '#64748B' }}>
                        {n.entity_code && (
                          <span style={{ background: '#F1F5F9', padding: '1px 6px', borderRadius: '5px', fontWeight: 700, color: '#334155' }}>
                            {n.entity_code}
                          </span>
                        )}
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                          <MailCheck size={11} color={n.email_status === 'sent' ? '#16A34A' : '#64748B'} />
                          {n.email_status === 'sent' ? 'Correo enviado' : 'Registrada en bandeja'}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {/* Avatar y acceso directo a Mi Perfil / Subir Foto */}
      <div ref={profileMenuRef} style={{ position: 'relative' }}>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            setProfileMenuOpen((v) => !v);
          }}
          aria-label="Abrir menú de mi perfil"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            padding: '4px 10px 4px 4px',
            borderRadius: '999px',
            border: '1px solid #CBD5E1',
            background: profileMenuOpen ? '#ECFDF5' : '#FFFFFF',
            color: '#0F172A',
            cursor: 'pointer',
            boxShadow: '0 1px 3px rgba(15, 23, 42, 0.06)',
          }}
        >
          {profile.avatar_url ? (
            <img
              src={profile.avatar_url}
              alt={profile.full_name || 'Mi perfil'}
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '50%',
                objectFit: 'cover',
                border: '1.5px solid #09843B',
              }}
            />
          ) : (
            <span
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '50%',
                background: 'linear-gradient(135deg, #04391B 0%, #09843B 100%)',
                color: '#FFFFFF',
                fontSize: '11.5px',
                fontWeight: 800,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {(profile.full_name || profile.email || 'US')
                .split(/\s+/)
                .filter(Boolean)
                .slice(0, 2)
                .map((w) => w[0]?.toUpperCase() || '')
                .join('')}
            </span>
          )}
          <span style={{ fontSize: '12px', fontWeight: 800, maxWidth: '120px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {(profile.full_name || 'Mi Perfil').split(' ')[0]}
          </span>
          <ChevronDown size={13} color="#64748B" />
        </button>

        {profileMenuOpen && (
          <div
            style={{
              position: 'absolute',
              right: 0,
              top: 'calc(100% + 8px)',
              width: '275px',
              background: '#FFFFFF',
              borderRadius: '16px',
              border: '1px solid #CBD5E1',
              boxShadow: '0 20px 45px -12px rgba(15, 23, 42, 0.25)',
              overflow: 'hidden',
              zIndex: 85,
            }}
          >
            <div style={{ padding: '14px 15px', background: '#F8FAFC', borderBottom: '1px solid #E2E8F0', display: 'flex', alignItems: 'center', gap: '10px' }}>
              {profile.avatar_url ? (
                <img
                  src={profile.avatar_url}
                  alt={profile.full_name || 'Mi foto'}
                  style={{ width: '42px', height: '42px', borderRadius: '12px', objectFit: 'cover', border: '1.5px solid #09843B', flexShrink: 0 }}
                />
              ) : (
                <div
                  style={{
                    width: '42px',
                    height: '42px',
                    borderRadius: '12px',
                    background: 'linear-gradient(135deg, #04391B 0%, #09843B 100%)',
                    color: 'white',
                    fontWeight: 800,
                    fontSize: '14px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {(profile.full_name || profile.email || 'US').slice(0, 2).toUpperCase()}
                </div>
              )}
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: '13px', fontWeight: 800, color: '#0F172A', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {profile.full_name || 'Usuario Institucional'}
                </div>
                <div style={{ fontSize: '11px', color: '#64748B', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {profile.email?.endsWith('@docentes.unisimon.local') ? `Doc: ${profile.doc_id || ''}` : profile.email}
                </div>
              </div>
            </div>

            <div style={{ padding: '6px' }}>
              <Link
                href="/perfil"
                onClick={() => setProfileMenuOpen(false)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '9px',
                  padding: '9px 11px',
                  borderRadius: '10px',
                  color: '#0F172A',
                  fontSize: '12.5px',
                  fontWeight: 800,
                  textDecoration: 'none',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = '#ECFDF5')}
                onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
              >
                <Camera size={15} color="#09843B" />
                <span>Mi Perfil y Subir Foto</span>
              </Link>

              {hasAccess('mi-panel') && (
                <Link
                  href="/mi-panel"
                  onClick={() => setProfileMenuOpen(false)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '9px',
                    padding: '9px 11px',
                    borderRadius: '10px',
                    color: '#334155',
                    fontSize: '12.5px',
                    fontWeight: 700,
                    textDecoration: 'none',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = '#F8FAFC')}
                  onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                >
                  <UserCheck size={15} color="#0284C7" />
                  <span>Mi Panel 360°</span>
                </Link>
              )}

              <Link
                href="/ayuda"
                onClick={() => setProfileMenuOpen(false)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '9px',
                  padding: '9px 11px',
                  borderRadius: '10px',
                  color: '#334155',
                  fontSize: '12.5px',
                  fontWeight: 700,
                  textDecoration: 'none',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = '#F8FAFC')}
                onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
              >
                <HelpCircle size={15} color="#7C3AED" />
                <span>Ayuda, Metodología y FAQ</span>
              </Link>

              <div style={{ height: '1px', background: '#E2E8F0', margin: '5px 4px' }} />

              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen(false);
                  signOut();
                }}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '9px',
                  padding: '9px 11px',
                  borderRadius: '10px',
                  border: 'none',
                  background: 'transparent',
                  color: '#DC2626',
                  fontSize: '12.5px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = '#FEF2F2')}
                onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
              >
                <LogOut size={15} />
                <span>Cerrar sesión</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
