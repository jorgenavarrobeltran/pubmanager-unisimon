'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useRouter } from 'next/navigation';
import { Lock, User, Eye, EyeOff, AlertCircle, GraduationCap, Users, Building2 } from 'lucide-react';

type ProfileTab = 'docente' | 'equipo' | 'facultad';

export default function LoginPage() {
  const [profileTab, setProfileTab] = useState<ProfileTab>('docente');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const res = await fetch('/api/public/unified-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: identifier.trim(),
          password: password.trim(),
        }),
      });

      const payload = await res.json();
      if (!res.ok || !payload?.ok) {
        setLoading(false);
        setError(payload?.error || 'Usuario/cédula o contraseña incorrectos');
        return;
      }

      const supabase = createClient();
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: payload.resolvedEmail,
        password: payload.authPassword,
      });

      if (authError) {
        setLoading(false);
        setError('No se pudo establecer la sesión. Verifica tus credenciales.');
        return;
      }

      router.push(payload.redirectTo || '/mi-panel');
      router.refresh();
    } catch {
      setLoading(false);
      setError('Error de conexión al iniciar sesión.');
    }
  };

  const tabHints: Record<ProfileTab, { label: string; placeholder: string; pwdHint: string; helpText: string }> = {
    docente: {
      label: 'Número de Cédula o Correo Institucional',
      placeholder: 'Ej: 32754662 o tu.correo@unisimon.edu.co',
      pwdHint: 'Tu cédula (sin puntos) o tu clave personal',
      helpText: 'Ingresa con tu número de cédula como usuario y contraseña inicial para consultar tus publicaciones, APC, traducciones, libros, mentorías y certificados.',
    },
    equipo: {
      label: 'Cédula, Usuario o Correo del Equipo Editorial',
      placeholder: 'Ej: juan.pinerez, 1140838199 o correo@unisimon.edu.co',
      pwdHint: 'Tu cédula o contraseña asignada',
      helpText: 'Acceso para Jefatura, Coordinación, Coeditores de Revistas, Gestores por Facultad, Apoyo Editorial y Editores en Jefe.',
    },
    facultad: {
      label: 'Usuario o Código de Facultad / Departamento',
      placeholder: 'Ej: salud, ingenierias, juridicas, basicas, administracion, humanas',
      pwdHint: 'Código institucional de facultad (ej: 340204)',
      helpText: 'Panel ejecutivo consolidado por Decanatura / Dirección con métricas de todos sus docentes, inversión APC, traducciones, Scopus y comparativo interanual.',
    },
  };

  const hint = tabHints[profileTab];

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'linear-gradient(135deg, #0a1628 0%, #1a2a4a 40%, #09843B 100%)',
      padding: '20px',
    }}>
      <div style={{
        position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, pointerEvents: 'none',
        background: 'radial-gradient(circle at 20% 80%, rgba(9,132,59,0.15) 0%, transparent 50%), radial-gradient(circle at 80% 20%, rgba(9,132,59,0.1) 0%, transparent 50%)',
      }} />

      <div style={{
        width: '100%', maxWidth: '460px', position: 'relative', zIndex: 1,
      }}>
        {/* Logo */}
        <div style={{ textAlign: 'center', marginBottom: '26px' }}>
          <div style={{
            width: '68px', height: '68px', borderRadius: '18px', margin: '0 auto 14px',
            background: 'linear-gradient(135deg, #09843B, #0aa64d)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: '26px', fontWeight: 800, color: 'white', letterSpacing: '-1px',
            boxShadow: '0 8px 32px rgba(9,132,59,0.4)',
          }}>
            PM
          </div>
          <h1 style={{
            fontSize: '27px', fontWeight: 800, color: 'white', margin: 0, letterSpacing: '-0.5px',
          }}>
            PubManager 360°
          </h1>
          <p style={{
            fontSize: '13px', color: 'rgba(255,255,255,0.6)', marginTop: '4px',
            fontWeight: 500,
          }}>
            Universidad Simón Bolívar — Docentes · Equipo Editorial · Facultades
          </p>
        </div>

        {/* Login Card */}
        <div style={{
          background: 'rgba(255,255,255,0.08)',
          backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)',
          borderRadius: '20px',
          border: '1px solid rgba(255,255,255,0.14)',
          padding: '30px 32px',
          boxShadow: '0 20px 60px rgba(0,0,0,0.32)',
        }}>
          {/* Profile Selector Pills */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: '6px',
            padding: '5px',
            background: 'rgba(0,0,0,0.25)',
            borderRadius: '12px',
            marginBottom: '18px',
          }}>
            {[
              { id: 'docente' as const, label: 'Docente', icon: <GraduationCap size={14} /> },
              { id: 'equipo' as const, label: 'Equipo Pub.', icon: <Users size={14} /> },
              { id: 'facultad' as const, label: 'Facultad', icon: <Building2 size={14} /> },
            ].map(t => {
              const active = profileTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => { setProfileTab(t.id); setError(''); }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px',
                    padding: '9px 8px',
                    borderRadius: '9px',
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: '12px',
                    fontWeight: 700,
                    background: active ? 'linear-gradient(135deg, #09843B, #0aa64d)' : 'transparent',
                    color: active ? 'white' : 'rgba(255,255,255,0.65)',
                    transition: 'all 0.15s',
                  }}
                >
                  {t.icon}
                  {t.label}
                </button>
              );
            })}
          </div>

          <p style={{
            fontSize: '12px',
            lineHeight: 1.45,
            color: 'rgba(255,255,255,0.7)',
            background: 'rgba(255,255,255,0.05)',
            border: '1px solid rgba(255,255,255,0.09)',
            padding: '10px 12px',
            borderRadius: '10px',
            marginBottom: '18px',
          }}>
            {hint.helpText}
          </p>

          {error && (
            <div style={{
              display: 'flex', alignItems: 'center', gap: '8px',
              padding: '10px 14px', borderRadius: '10px',
              background: 'rgba(229,57,53,0.18)', border: '1px solid rgba(229,57,53,0.35)',
              marginBottom: '18px',
            }}>
              <AlertCircle size={16} color="#FCA5A5" style={{ flexShrink: 0 }} />
              <span style={{ fontSize: '12.5px', color: '#FECACA', fontWeight: 500 }}>{error}</span>
            </div>
          )}

          <form onSubmit={handleLogin}>
            <div style={{ marginBottom: '15px' }}>
              <label style={{ fontSize: '11.5px', fontWeight: 700, color: 'rgba(255,255,255,0.75)', display: 'block', marginBottom: '6px', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                {hint.label}
              </label>
              <div style={{ position: 'relative' }}>
                <User size={16} style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: 'rgba(255,255,255,0.4)' }} />
                <input
                  type="text"
                  value={identifier}
                  onChange={e => setIdentifier(e.target.value)}
                  placeholder={hint.placeholder}
                  required
                  autoFocus
                  style={{
                    width: '100%', padding: '12px 14px 12px 42px',
                    background: 'rgba(255,255,255,0.09)', border: '1px solid rgba(255,255,255,0.18)',
                    borderRadius: '12px', color: 'white', fontSize: '14px',
                    outline: 'none', transition: 'all 0.2s',
                    boxSizing: 'border-box',
                  }}
                />
              </div>
            </div>

            <div style={{ marginBottom: '22px' }}>
              <label style={{ fontSize: '11.5px', fontWeight: 700, color: 'rgba(255,255,255,0.75)', display: 'block', marginBottom: '6px', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                Contraseña
              </label>
              <div style={{ position: 'relative' }}>
                <Lock size={16} style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: 'rgba(255,255,255,0.4)' }} />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder={hint.pwdHint}
                  required
                  style={{
                    width: '100%', padding: '12px 42px 12px 42px',
                    background: 'rgba(255,255,255,0.09)', border: '1px solid rgba(255,255,255,0.18)',
                    borderRadius: '12px', color: 'white', fontSize: '14px',
                    outline: 'none', transition: 'all 0.2s',
                    boxSizing: 'border-box',
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  style={{
                    position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)',
                    background: 'none', border: 'none', cursor: 'pointer', padding: '4px',
                    color: 'rgba(255,255,255,0.45)',
                  }}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || !identifier || !password}
              style={{
                width: '100%', padding: '13px',
                background: loading ? 'rgba(9,132,59,0.5)' : 'linear-gradient(135deg, #09843B, #0aa64d)',
                color: 'white', border: 'none', borderRadius: '12px',
                fontSize: '15px', fontWeight: 700, cursor: loading ? 'wait' : 'pointer',
                boxShadow: loading ? 'none' : '0 4px 16px rgba(9,132,59,0.35)',
                transition: 'all 0.2s',
                opacity: !identifier || !password ? 0.6 : 1,
              }}
            >
              {loading ? 'Verificando acceso...' : 'Ingresar a Mi Panel 360°'}
            </button>
          </form>

          {/* Aviso de autenticación obligatoria */}
          <div style={{ marginTop: '20px', paddingTop: '16px', borderTop: '1px solid rgba(255,255,255,0.12)', textAlign: 'center' }}>
            <div style={{ fontSize: '11.5px', lineHeight: 1.5, color: 'rgba(255,255,255,0.65)' }}>
              🔒 <strong>Inicio de sesión obligatorio para todo trámite:</strong> Similitud, Traducción ENAGO, Pago APC, Evaluación de Revista y Solicitud de Certificados Minciencias se gestionan autenticándote con tu cédula o usuario institucional.
            </div>
          </div>
        </div>

        <p style={{
          textAlign: 'center', marginTop: '20px',
          fontSize: '11px', color: 'rgba(255,255,255,0.35)',
        }}>
          © {new Date().getFullYear()} Universidad Simón Bolívar — Departamento de Publicaciones
        </p>
      </div>

      <style jsx>{`
        input::placeholder {
          color: rgba(255,255,255,0.32);
        }
      `}</style>
    </div>
  );
}
