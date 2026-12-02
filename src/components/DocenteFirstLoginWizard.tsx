'use client';

import { useState, useEffect } from 'react';
import {
  KeyRound,
  CheckCircle2,
  XCircle,
  Sparkles,
  Plus,
  RefreshCw,
  ShieldCheck,
  X,
  RotateCcw,
  ExternalLink,
  AlertTriangle,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

interface WizardProps {
  isOpen: boolean;
  mandatoryFirstLogin: boolean;
  initialStep?: 'password' | 'validate' | 'include';
  docId: string;
  docenteName: string;
  googleScholarUrl?: string | null;
  orcid?: string | null;
  scopusPubs: any[];
  preprints: any[];
  nonScopusWorks: any[];
  bookItems: any[];
  excludedItems: Array<{ itemKind: string; itemKey: string; title: string }>;
  onRefreshAll: () => Promise<void>;
  onCompleted: () => void;
  onClose?: () => void;
}

export default function DocenteFirstLoginWizard({
  isOpen,
  mandatoryFirstLogin,
  initialStep,
  docId,
  docenteName,
  googleScholarUrl,
  orcid,
  scopusPubs,
  preprints,
  nonScopusWorks,
  bookItems,
  excludedItems,
  onRefreshAll,
  onCompleted,
  onClose,
}: WizardProps) {
  const [step, setStep] = useState<'password' | 'validate' | 'include'>(
    mandatoryFirstLogin ? 'password' : initialStep || 'include'
  );

  // Step 1: Password
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdError, setPwdError] = useState('');
  const [pwdDone, setPwdDone] = useState(!mandatoryFirstLogin);

  // Step 2: Validate / Exclude
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmingAll, setConfirmingAll] = useState(false);

  // Step 3: Fast Include & Profile Sync
  const [workQuery, setWorkQuery] = useState('');
  const [verifyingWork, setVerifyingWork] = useState(false);
  const [verifyFeedback, setVerifyFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const [scholarInput, setScholarInput] = useState(googleScholarUrl || '');
  const [orcidInput, setOrcidInput] = useState(orcid || '');
  const [syncingScholar, setSyncingScholar] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [finishing, setFinishing] = useState(false);

  useEffect(() => {
    if (mandatoryFirstLogin) {
      setStep('password');
      setPwdDone(false);
    } else if (initialStep) {
      setStep(initialStep);
    }
  }, [mandatoryFirstLogin, initialStep, isOpen]);

  useEffect(() => {
    if (googleScholarUrl) setScholarInput(googleScholarUrl);
    if (orcid) setOrcidInput(orcid);
  }, [googleScholarUrl, orcid]);

  if (!isOpen) return null;

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError('');
    const cleanPwd = newPassword.trim();
    if (cleanPwd.length < 6) {
      setPwdError('La nueva contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (docId && cleanPwd === docId.replace(/\D/g, '')) {
      setPwdError('Por seguridad, tu nueva contraseña debe ser diferente a tu número de cédula.');
      return;
    }
    if (cleanPwd !== confirmPassword.trim()) {
      setPwdError('La confirmación no coincide con la nueva contraseña.');
      return;
    }

    setPwdSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({
        password: cleanPwd,
        data: { custom_password_changed: true },
      });
      if (error) {
        setPwdError(error.message);
        return;
      }
      setPwdDone(true);
      setStep('validate');
    } finally {
      setPwdSaving(false);
    }
  };

  const handleCurateItem = async (
    itemKind: 'scopus' | 'preprint' | 'non_scopus' | 'book',
    itemKey: string,
    itemTitle: string,
    decision: 'CONFIRMED' | 'EXCLUDED' | 'RESTORE'
  ) => {
    setBusyKey(`${itemKind}:${itemKey}`);
    try {
      await fetch('/api/scopus-author', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'curate_item',
          docId,
          itemKind,
          itemKey,
          itemTitle,
          decision,
        }),
      });
      await onRefreshAll();
    } finally {
      setBusyKey(null);
    }
  };

  const handleConfirmAllVisible = async () => {
    setConfirmingAll(true);
    try {
      const items = [
        ...scopusPubs.map((p) => ({ itemKind: 'scopus', itemKey: p.workKey || p.eid, itemTitle: p.title })),
        ...preprints.map((p) => ({ itemKind: 'preprint', itemKey: p.workKey || p.eid, itemTitle: p.title })),
        ...nonScopusWorks.map((p) => ({ itemKind: 'non_scopus', itemKey: p.workKey || p.eid, itemTitle: p.title })),
        ...bookItems.map((b) => ({
          itemKind: 'book',
          itemKey: String(b.bookId || b.isbn || b.title),
          itemTitle: b.title,
        })),
      ];
      await fetch('/api/scopus-author', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'curate_confirm_all', docId, items }),
      });
      await onRefreshAll();
      setStep('include');
    } finally {
      setConfirmingAll(false);
    }
  };

  const handleVerifyAndInclude = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workQuery.trim()) return;
    setVerifyingWork(true);
    setVerifyFeedback(null);
    try {
      const res = await fetch('/api/scopus-author', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'verify_and_include',
          docId,
          queryInput: workQuery.trim(),
        }),
      });
      const json = await res.json();
      setVerifyFeedback({
        ok: Boolean(json.ok),
        text: json.message || (json.ok ? 'Obra verificada e incluida.' : 'No se pudo verificar.'),
      });
      if (json.ok) {
        setWorkQuery('');
        await onRefreshAll();
      }
    } catch {
      setVerifyFeedback({ ok: false, text: 'Error de conexión verificando la publicación.' });
    } finally {
      setVerifyingWork(false);
    }
  };

  const handleSyncScholarAndOrcid = async () => {
    setSyncingScholar(true);
    setSyncFeedback(null);
    try {
      const res = await fetch('/api/scopus-author', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_scholar_and_sync',
          docId,
          googleScholarUrl: scholarInput.trim(),
          orcid: orcidInput.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setSyncFeedback({ ok: false, text: json.error || 'Error sincronizando perfiles externos.' });
      } else {
        const extraIds = (json.newlyDiscoveredScopusIds || []).length;
        setSyncFeedback({
          ok: true,
          text: `✅ Cruce completado: ${json.worksCount || 0} publicaciones verificadas con filiación Unisimón${extraIds > 0 ? ` · Se descubrieron y guardaron ${extraIds} nuevo(s) Scopus AU-ID en tu perfil` : ''}.`,
        });
        await onRefreshAll();
      }
    } catch {
      setSyncFeedback({ ok: false, text: 'Error de conexión durante el cruce bibliográfico.' });
    } finally {
      setSyncingScholar(false);
    }
  };

  const handleFinishWizard = async () => {
    setFinishing(true);
    try {
      await fetch('/api/scopus-author', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'complete_onboarding',
          passwordChanged: pwdDone,
        }),
      });
      onCompleted();
    } finally {
      setFinishing(false);
    }
  };

  const allReviewList = [
    ...scopusPubs.map((p) => ({
      kind: 'scopus' as const,
      badge: 'Scopus Unisimón',
      badgeBg: '#E0F2FE',
      badgeColor: '#0369A1',
      key: String(p.workKey || p.eid),
      title: p.title,
      subtitle: `${p.year || '—'} · ${p.journal || p.journalOrServer}`,
      decision: p.curationDecision,
    })),
    ...preprints.map((p) => ({
      kind: 'preprint' as const,
      badge: 'Preprint Unisimón',
      badgeBg: '#FEF3C7',
      badgeColor: '#92400E',
      key: String(p.workKey || p.eid),
      title: p.title,
      subtitle: `${p.year || '—'} · ${p.journalOrServer || 'Servidor Preprint'}`,
      decision: p.curationDecision,
    })),
    ...nonScopusWorks.map((p) => ({
      kind: 'non_scopus' as const,
      badge: 'OpenAlex / Regional USB',
      badgeBg: '#F3E8FF',
      badgeColor: '#6B21A8',
      key: String(p.workKey || p.eid),
      title: p.title,
      subtitle: `${p.year || '—'} · ${p.journalOrServer || 'Publicación'}`,
      decision: p.curationDecision,
    })),
    ...bookItems.map((b) => ({
      kind: 'book' as const,
      badge: 'Libro / Cap. Unisimón',
      badgeBg: '#DCFCE7',
      badgeColor: '#166534',
      key: String(b.bookId || b.isbn || b.title),
      title: b.title,
      subtitle: `${b.year || '—'} · ISBN ${b.isbn || 'S/N'} · Rol: ${b.role || 'Autor'}`,
      decision: null,
    })),
  ];

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1300,
        background: 'rgba(15, 23, 42, 0.72)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '820px',
          maxHeight: '92vh',
          background: '#FFFFFF',
          borderRadius: '20px',
          boxShadow: '0 25px 65px rgba(15, 23, 42, 0.35)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div
          style={{
            background: 'linear-gradient(135deg, #04391B 0%, #09843B 55%, #0E7490 100%)',
            padding: '20px 26px',
            color: 'white',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: '14px',
          }}
        >
          <div>
            <div style={{ fontSize: '11px', fontWeight: 800, letterSpacing: '0.5px', opacity: 0.9, textTransform: 'uppercase' }}>
              {mandatoryFirstLogin
                ? 'Activación Inicial de Cuenta Docente · Universidad Simón Bolívar'
                : 'Curaduría y Verificación Automática de Producción Científica Unisimón'}
            </div>
            <h2 style={{ margin: '4px 0 0', fontSize: '20px', fontWeight: 900 }}>
              Hola, {docenteName}
            </h2>
          </div>
          {!mandatoryFirstLogin && onClose && (
            <button
              type="button"
              onClick={onClose}
              style={{
                border: '1px solid rgba(255,255,255,0.3)',
                background: 'rgba(255,255,255,0.14)',
                color: 'white',
                borderRadius: '10px',
                padding: '6px',
                cursor: 'pointer',
              }}
            >
              <X size={18} />
            </button>
          )}
        </div>

        {/* Stepper */}
        <div
          style={{
            display: 'flex',
            gap: '8px',
            padding: '12px 24px',
            background: '#F8FAFC',
            borderBottom: '1px solid #E2E8F0',
            flexWrap: 'wrap',
          }}
        >
          {mandatoryFirstLogin && (
            <button
              type="button"
              onClick={() => !pwdDone && setStep('password')}
              style={{
                padding: '7px 14px',
                borderRadius: '999px',
                border: step === 'password' ? '1.5px solid #09843B' : '1px solid #CBD5E1',
                background: step === 'password' ? '#ECFDF5' : 'white',
                color: step === 'password' ? '#065F46' : '#475569',
                fontSize: '12px',
                fontWeight: 800,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <KeyRound size={14} /> 1. Cambiar Contraseña {pwdDone ? '✓' : '*'}
            </button>
          )}
          <button
            type="button"
            disabled={mandatoryFirstLogin && !pwdDone}
            onClick={() => setStep('validate')}
            style={{
              padding: '7px 14px',
              borderRadius: '999px',
              border: step === 'validate' ? '1.5px solid #09843B' : '1px solid #CBD5E1',
              background: step === 'validate' ? '#ECFDF5' : 'white',
              color: step === 'validate' ? '#065F46' : '#475569',
              fontSize: '12px',
              fontWeight: 800,
              cursor: mandatoryFirstLogin && !pwdDone ? 'not-allowed' : 'pointer',
              opacity: mandatoryFirstLogin && !pwdDone ? 0.5 : 1,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <ShieldCheck size={14} /> {mandatoryFirstLogin ? '2.' : '1.'} Confirmar o Excluir Producción ({allReviewList.length})
          </button>
          <button
            type="button"
            disabled={mandatoryFirstLogin && !pwdDone}
            onClick={() => setStep('include')}
            style={{
              padding: '7px 14px',
              borderRadius: '999px',
              border: step === 'include' ? '1.5px solid #09843B' : '1px solid #CBD5E1',
              background: step === 'include' ? '#ECFDF5' : 'white',
              color: step === 'include' ? '#065F46' : '#475569',
              fontSize: '12px',
              fontWeight: 800,
              cursor: mandatoryFirstLogin && !pwdDone ? 'not-allowed' : 'pointer',
              opacity: mandatoryFirstLogin && !pwdDone ? 0.5 : 1,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <Plus size={14} /> {mandatoryFirstLogin ? '3.' : '2.'} Incluir Producción con Filiación Unisimón
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: '22px 26px', overflowY: 'auto', flex: 1 }}>
          {step === 'password' && (
            <form onSubmit={handleSavePassword} style={{ maxWidth: '460px', margin: '8px auto' }}>
              <h3 style={{ margin: '0 0 6px', fontSize: '17px', fontWeight: 900, color: '#0F172A' }}>
                🔐 Crea tu contraseña personal
              </h3>
              <p style={{ margin: '0 0 16px', fontSize: '13px', color: '#475569', lineHeight: 1.55 }}>
                Como es tu primer inicio de sesión institucional, debes reemplazar tu clave inicial (cédula) por una contraseña privada. En el siguiente paso podrás validar o incluir tu producción con filiación Unisimón.
              </p>

              <div style={{ marginBottom: '12px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 800, color: '#334155', marginBottom: '5px' }}>
                  Nueva contraseña (mínimo 6 caracteres, distinta a tu cédula) *
                </label>
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Escribe tu nueva contraseña"
                  style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '13.5px' }}
                />
              </div>

              <div style={{ marginBottom: '14px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 800, color: '#334155', marginBottom: '5px' }}>
                  Confirmar nueva contraseña *
                </label>
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repite tu nueva contraseña"
                  style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '13.5px' }}
                />
              </div>

              {pwdError && (
                <div style={{ marginBottom: '12px', padding: '9px 12px', borderRadius: '9px', background: '#FEF2F2', border: '1px solid #FECACA', color: '#B91C1C', fontSize: '12.5px', fontWeight: 700 }}>
                  {pwdError}
                </div>
              )}

              <button
                type="submit"
                disabled={pwdSaving}
                style={{
                  width: '100%',
                  padding: '11px 16px',
                  borderRadius: '11px',
                  border: 'none',
                  background: '#09843B',
                  color: 'white',
                  fontSize: '13.5px',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {pwdSaving ? 'Actualizando contraseña...' : 'Guardar Contraseña y Continuar →'}
              </button>
            </form>
          )}

          {step === 'validate' && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '14px' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 900, color: '#0F172A' }}>
                    ✅ Verifica si toda esta producción con filiación Unisimón te pertenece
                  </h3>
                  <p style={{ margin: '3px 0 0', fontSize: '12.5px', color: '#475569' }}>
                    Si alguna publicación o libro aparece por homonimia y <strong>no es tuyo</strong>, haz clic en <strong>Excluir</strong> y se retirará inmediatamente de tu expediente.
                  </p>
                </div>
                {allReviewList.length > 0 && (
                  <button
                    type="button"
                    disabled={confirmingAll}
                    onClick={handleConfirmAllVisible}
                    style={{
                      padding: '8px 14px',
                      borderRadius: '9px',
                      border: 'none',
                      background: '#09843B',
                      color: 'white',
                      fontSize: '12px',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {confirmingAll ? 'Confirmando...' : '✓ Confirmar todas y pasar a Incluir →'}
                  </button>
                )}
              </div>

              {allReviewList.length === 0 ? (
                <div style={{ padding: '26px', textAlign: 'center', borderRadius: '12px', background: '#F8FAFC', border: '1px dashed #CBD5E1', color: '#475569', fontSize: '13px' }}>
                  Aún no hay publicaciones cargadas automáticamente. Pasa al siguiente paso para conectar tu Google Scholar / ORCID o incluir tus artículos por DOI.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '360px', overflowY: 'auto', paddingRight: '4px' }}>
                  {allReviewList.map((it) => {
                    const isBusy = busyKey === `${it.kind}:${it.key}`;
                    return (
                      <div
                        key={`${it.kind}:${it.key}`}
                        style={{
                          padding: '10px 12px',
                          borderRadius: '10px',
                          border: it.decision === 'CONFIRMED' ? '1px solid #86EFAC' : '1px solid #E2E8F0',
                          background: it.decision === 'CONFIRMED' ? '#F0FDF4' : '#FFFFFF',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '12px',
                          flexWrap: 'wrap',
                        }}
                      >
                        <div style={{ flex: 1, minWidth: '240px' }}>
                          <div style={{ display: 'flex', gap: '6px', alignItems: 'center', marginBottom: '3px' }}>
                            <span style={{ padding: '1px 7px', borderRadius: '999px', background: it.badgeBg, color: it.badgeColor, fontSize: '10.5px', fontWeight: 800 }}>
                              {it.badge}
                            </span>
                            {it.decision === 'CONFIRMED' && (
                              <span style={{ fontSize: '10.5px', fontWeight: 800, color: '#15803D' }}>✓ Confirmada</span>
                            )}
                          </div>
                          <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#0F172A', lineHeight: 1.35 }}>{it.title}</div>
                          <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px' }}>{it.subtitle}</div>
                        </div>

                        <div style={{ display: 'flex', gap: '6px' }}>
                          {it.decision !== 'CONFIRMED' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleCurateItem(it.kind, it.key, it.title, 'CONFIRMED')}
                              style={{
                                padding: '5px 10px',
                                borderRadius: '7px',
                                border: '1px solid #86EFAC',
                                background: '#F0FDF4',
                                color: '#166534',
                                fontSize: '11.5px',
                                fontWeight: 800,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                              }}
                            >
                              <CheckCircle2 size={13} /> Es mía
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleCurateItem(it.kind, it.key, it.title, 'EXCLUDED')}
                            style={{
                              padding: '5px 10px',
                              borderRadius: '7px',
                              border: '1px solid #FECACA',
                              background: '#FEF2F2',
                              color: '#B91C1C',
                              fontSize: '11.5px',
                              fontWeight: 800,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                            }}
                          >
                            <XCircle size={13} /> No es mía
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {excludedItems.length > 0 && (
                <div style={{ marginTop: '14px', padding: '10px 12px', borderRadius: '10px', background: '#FFFBEB', border: '1px solid #FDE68A' }}>
                  <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#92400E', marginBottom: '6px' }}>
                    Obras excluidas de tu perfil ({excludedItems.length}) — puedes restaurarlas si te equivocaste:
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                    {excludedItems.map((ex) => (
                      <div key={`${ex.itemKind}:${ex.itemKey}`} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11.5px', color: '#78350F' }}>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '580px' }}>{ex.title}</span>
                        <button
                          type="button"
                          onClick={() => handleCurateItem(ex.itemKind as any, ex.itemKey, ex.title, 'RESTORE')}
                          style={{ border: '1px solid #F59E0B', background: 'white', color: '#92400E', borderRadius: '6px', padding: '2px 8px', fontSize: '11px', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                        >
                          <RotateCcw size={11} /> Restaurar
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {step === 'include' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
              {/* Bloque 1: Verificación e inclusión instantánea por DOI / EID / Título */}
              <div style={{ padding: '16px 18px', borderRadius: '14px', border: '1.5px solid #09843B', background: '#F0FDF4' }}>
                <h3 style={{ margin: '0 0 4px', fontSize: '15px', fontWeight: 900, color: '#064E24' }}>
                  ⚡ Incluir Artículo o Preprint con Verificación Automática de Filiación Unisimón
                </h3>
                <p style={{ margin: '0 0 10px', fontSize: '12px', color: '#166534', lineHeight: 1.5 }}>
                  Pega el <strong>DOI</strong> (ej: <code>10.3390/...</code> o <code>10.21203/rs...</code>), el <strong>EID de Scopus</strong> o el <strong>título exacto</strong>. El sistema cruza en tiempo real con <strong>Scopus y OpenAlex</strong>, verifica que figure tu autoría con filiación <strong>Universidad Simón Bolívar</strong> y captura automáticamente cualquier nuevo <code>Scopus AU-ID</code> tuyo.
                </p>

                <form onSubmit={handleVerifyAndInclude} style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <input
                    value={workQuery}
                    onChange={(e) => setWorkQuery(e.target.value)}
                    placeholder="Pega aquí el DOI, enlace https://doi.org/... o título completo de tu publicación Unisimón"
                    style={{
                      flex: 1,
                      minWidth: '260px',
                      padding: '10px 12px',
                      borderRadius: '10px',
                      border: '1px solid #86EFAC',
                      background: 'white',
                      fontSize: '13px',
                    }}
                  />
                  <button
                    type="submit"
                    disabled={verifyingWork || !workQuery.trim()}
                    style={{
                      padding: '10px 16px',
                      borderRadius: '10px',
                      border: 'none',
                      background: '#09843B',
                      color: 'white',
                      fontSize: '12.5px',
                      fontWeight: 800,
                      cursor: verifyingWork ? 'wait' : 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <Sparkles size={14} /> {verifyingWork ? 'Verificando en Scopus / OpenAlex...' : 'Verificar e Incluir'}
                  </button>
                </form>

                {verifyFeedback && (
                  <div
                    style={{
                      marginTop: '10px',
                      padding: '9px 12px',
                      borderRadius: '9px',
                      background: verifyFeedback.ok ? '#DCFCE7' : '#FEF2F2',
                      border: `1px solid ${verifyFeedback.ok ? '#86EFAC' : '#FECACA'}`,
                      color: verifyFeedback.ok ? '#14532D' : '#991B1B',
                      fontSize: '12px',
                      fontWeight: 700,
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '7px',
                    }}
                  >
                    {verifyFeedback.ok ? <CheckCircle2 size={15} style={{ flexShrink: 0, marginTop: '1px' }} /> : <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: '1px' }} />}
                    <span>{verifyFeedback.text}</span>
                  </div>
                )}
              </div>

              {/* Bloque 2: Cruce automático de perfiles Google Scholar y ORCID */}
              <div style={{ padding: '16px 18px', borderRadius: '14px', border: '1px solid #CBD5E1', background: '#F8FAFC' }}>
                <h3 style={{ margin: '0 0 4px', fontSize: '14.5px', fontWeight: 900, color: '#0F172A' }}>
                  🌐 Conectar y Cruzar Perfil de Google Scholar y ORCID (Solo Filiación Unisimón)
                </h3>
                <p style={{ margin: '0 0 12px', fontSize: '12px', color: '#475569', lineHeight: 1.5 }}>
                  Si tienes varios perfiles en Scopus o preprints en Google Scholar/ORCID, pega aquí tus enlaces. El motor cosecha los DOIs y títulos, filtra estrictamente los publicados con filiación <strong>Universidad Simón Bolívar</strong> y unifica todos tus <code>Scopus ID</code>.
                </p>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '10px', marginBottom: '10px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 800, color: '#334155', marginBottom: '4px' }}>
                      URL Perfil Google Scholar
                    </label>
                    <input
                      value={scholarInput}
                      onChange={(e) => setScholarInput(e.target.value)}
                      placeholder="https://scholar.google.com/citations?user=..."
                      style={{ width: '100%', padding: '9px 11px', borderRadius: '9px', border: '1px solid #CBD5E1', fontSize: '12.5px', background: 'white' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 800, color: '#334155', marginBottom: '4px' }}>
                      ORCID Institucional
                    </label>
                    <input
                      value={orcidInput}
                      onChange={(e) => setOrcidInput(e.target.value)}
                      placeholder="https://orcid.org/0000-0000-0000-0000"
                      style={{ width: '100%', padding: '9px 11px', borderRadius: '9px', border: '1px solid #CBD5E1', fontSize: '12.5px', background: 'white' }}
                    />
                  </div>
                </div>

                <button
                  type="button"
                  disabled={syncingScholar}
                  onClick={handleSyncScholarAndOrcid}
                  style={{
                    padding: '9px 15px',
                    borderRadius: '9px',
                    border: '1px solid #0284C7',
                    background: '#E0F2FE',
                    color: '#0369A1',
                    fontSize: '12.5px',
                    fontWeight: 800,
                    cursor: syncingScholar ? 'wait' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <RefreshCw size={14} /> {syncingScholar ? 'Cruzando Google Scholar, ORCID, OpenAlex y Scopus...' : 'Ejecutar Cruce Automático Unisimón'}
                </button>

                {syncFeedback && (
                  <div
                    style={{
                      marginTop: '10px',
                      padding: '9px 12px',
                      borderRadius: '9px',
                      background: syncFeedback.ok ? '#ECFDF5' : '#FEF2F2',
                      border: `1px solid ${syncFeedback.ok ? '#A7F3D0' : '#FECACA'}`,
                      color: syncFeedback.ok ? '#065F46' : '#991B1B',
                      fontSize: '12px',
                      fontWeight: 700,
                    }}
                  >
                    {syncFeedback.text}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '14px 26px',
            background: '#F8FAFC',
            borderTop: '1px solid #E2E8F0',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '10px',
            flexWrap: 'wrap',
          }}
        >
          <span style={{ fontSize: '11.5px', color: '#64748B' }}>
            🏛️ Regla institucional activa: solo se procesa e incorpora producción con filiación verificada <strong>Universidad Simón Bolívar</strong>.
          </span>

          <div style={{ display: 'flex', gap: '8px' }}>
            {step === 'validate' && (
              <button
                type="button"
                onClick={() => setStep('include')}
                style={{
                  padding: '9px 16px',
                  borderRadius: '10px',
                  border: '1px solid #09843B',
                  background: 'white',
                  color: '#09843B',
                  fontSize: '12.5px',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                + Incluir Producción Faltante →
              </button>
            )}
            {(!mandatoryFirstLogin || pwdDone) && (
              <button
                type="button"
                disabled={finishing}
                onClick={handleFinishWizard}
                style={{
                  padding: '9px 18px',
                  borderRadius: '10px',
                  border: 'none',
                  background: '#09843B',
                  color: 'white',
                  fontSize: '12.5px',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {finishing ? 'Guardando...' : mandatoryFirstLogin ? 'Finalizar y Abrir Mi Panel 360°' : 'Listo'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
