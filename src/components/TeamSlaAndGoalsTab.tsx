'use client';

import { useState } from 'react';
import { Clock, Save, Target, AlertTriangle, History } from 'lucide-react';

interface Props {
  data: any;
  isAdmin: boolean;
  onSaved: (msg: string) => void;
}

export default function TeamSlaAndGoalsTab({ data, isAdmin, onSaved }: Props) {
  const slaSummary = data?.slaSummary || null;
  const policies: any[] = data?.slaPolicies || [];
  const roleProfiles: any[] = data?.roleProfiles || [];
  const members: any[] = (data?.teamMembers || []).filter((m: any) => m.active && m.groupKind !== 'directivo_institucional');

  const [slaDrafts, setSlaDrafts] = useState<Record<string, { max_days: number; day_counting_mode: string; target_compliance_pct: number }>>(() => {
    const map: Record<string, any> = {};
    for (const p of policies) {
      map[p.service_key] = {
        max_days: Number(p.max_days || 3),
        day_counting_mode: p.day_counting_mode || 'business_days',
        target_compliance_pct: Number(p.target_compliance_pct || 90),
      };
    }
    return map;
  });

  const [profileDrafts, setProfileDrafts] = useState<Record<string, any[]>>(() => {
    const map: Record<string, any[]> = {};
    for (const rp of roleProfiles) {
      map[rp.profile_key] = Array.isArray(rp.kpis) ? rp.kpis.map((k: any) => ({ ...k })) : [];
    }
    return map;
  });

  const [baselineDrafts, setBaselineDrafts] = useState<Record<string, { mentoring: number; compilatio: number; certificates: number }>>(() => {
    const map: Record<string, any> = {};
    for (const m of members) {
      map[m.id] = {
        mentoring: Number(m.historicalBaseline2025?.mentoring_baseline ?? m.mentoring?.y2025 ?? 0),
        compilatio: Number(m.historicalBaseline2025?.compilatio_baseline ?? m.compilatio?.y2025 ?? 0),
        certificates: Number(m.historicalBaseline2025?.certificates_baseline ?? 0),
      };
    }
    return map;
  });

  const [busyKey, setBusyKey] = useState<string | null>(null);

  const saveSlaPolicy = async (serviceKey: string) => {
    const d = slaDrafts[serviceKey];
    if (!d) return;
    setBusyKey(serviceKey);
    try {
      const res = await fetch('/api/team-360', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_sla_policy',
          service_key: serviceKey,
          max_days: d.max_days,
          day_counting_mode: d.day_counting_mode,
          target_compliance_pct: d.target_compliance_pct,
        }),
      });
      if (res.ok) onSaved('Política oficial SLA actualizada en PostgreSQL.');
    } finally {
      setBusyKey(null);
    }
  };

  const saveRoleProfile = async (profileKey: string) => {
    const kpis = profileDrafts[profileKey];
    if (!kpis) return;
    setBusyKey(profileKey);
    try {
      const res = await fetch('/api/team-360', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_role_profile',
          profile_key: profileKey,
          kpis,
        }),
      });
      if (res.ok) onSaved('Pesos y metas anuales por rol guardados en PostgreSQL.');
    } finally {
      setBusyKey(null);
    }
  };

  const saveBaseline = async (staffId: string) => {
    const b = baselineDrafts[staffId];
    if (!b) return;
    setBusyKey(staffId);
    try {
      const res = await fetch('/api/team-360', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_historical_baseline',
          staff_id: staffId,
          mentoring_baseline: b.mentoring,
          compilatio_baseline: b.compilatio,
          certificates_baseline: b.certificates,
        }),
      });
      if (res.ok) onSaved('Línea base histórica 2025 guardada para comparativo interanual.');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* 1. TABLERO EJECUTIVO DE TIEMPOS DE RESPUESTA (SLA) */}
      <div className="card" style={{ padding: '20px 22px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '16.5px', fontWeight: 900, color: '#0F172A', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Clock size={19} color="#09843B" /> 1. Tablero Institucional de Tiempos de Respuesta (SLA Oficiales)
            </h3>
            <p style={{ margin: '3px 0 0', fontSize: '12.5px', color: '#64748B' }}>
              Cálculo automático excluyendo fines de semana y festivos oficiales de Colombia en trámites en días hábiles.
            </p>
          </div>
          {slaSummary && (
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <div style={{ padding: '8px 14px', borderRadius: '10px', background: '#ECFDF5', border: '1px solid #A7F3D0' }}>
                <div style={{ fontSize: '10.5px', fontWeight: 800, color: '#065F46' }}>CUMPLIMIENTO GLOBAL SLA</div>
                <div style={{ fontSize: '18px', fontWeight: 900, color: '#09843B' }}>
                  {slaSummary.compliancePct ?? 100}% <span style={{ fontSize: '11.5px', fontWeight: 600 }}>({slaSummary.withinSlaCount}/{slaSummary.evaluatedCount})</span>
                </div>
              </div>
              <div style={{ padding: '8px 14px', borderRadius: '10px', background: slaSummary.overdueOpenCount > 0 ? '#FEF2F2' : '#F8FAFC', border: `1px solid ${slaSummary.overdueOpenCount > 0 ? '#FECACA' : '#E2E8F0'}` }}>
                <div style={{ fontSize: '10.5px', fontWeight: 800, color: slaSummary.overdueOpenCount > 0 ? '#991B1B' : '#475569' }}>ALERTAS ABIERTAS VENCIDAS</div>
                <div style={{ fontSize: '18px', fontWeight: 900, color: slaSummary.overdueOpenCount > 0 ? '#DC2626' : '#0F172A' }}>
                  {slaSummary.overdueOpenCount} solicitudes
                </div>
              </div>
            </div>
          )}
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
            <thead>
              <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #E2E8F0', textAlign: 'left', fontSize: '11px', color: '#475569', textTransform: 'uppercase' }}>
                <th style={{ padding: '10px' }}>Servicio Editorial</th>
                <th style={{ padding: '10px', textAlign: 'center' }}>Tope Máximo SLA</th>
                <th style={{ padding: '10px', textAlign: 'center' }}>Modalidad Conteo</th>
                <th style={{ padding: '10px', textAlign: 'center' }}>Casos Evaluados</th>
                <th style={{ padding: '10px', textAlign: 'center' }}>Promedio Real</th>
                <th style={{ padding: '10px', textAlign: 'center' }}>% Cumplimiento</th>
                {isAdmin && <th style={{ padding: '10px', textAlign: 'right' }}>Guardar Regla</th>}
              </tr>
            </thead>
            <tbody>
              {policies.map((pol: any) => {
                const stat = slaSummary?.byService?.find((s: any) => s.serviceKey === pol.service_key);
                const draft = slaDrafts[pol.service_key] || {
                  max_days: pol.max_days,
                  day_counting_mode: pol.day_counting_mode,
                  target_compliance_pct: pol.target_compliance_pct,
                };
                const pct = stat?.compliancePct;

                return (
                  <tr key={pol.service_key} style={{ borderBottom: '1px solid #F1F5F9' }}>
                    <td style={{ padding: '10px' }}>
                      <div style={{ fontWeight: 800, color: '#0F172A' }}>{pol.service_label}</div>
                      <div style={{ fontSize: '11px', color: '#64748B' }}>{pol.description}</div>
                    </td>
                    <td style={{ padding: '10px', textAlign: 'center' }}>
                      {isAdmin ? (
                        <input
                          type="number"
                          min={1}
                          max={45}
                          value={draft.max_days}
                          onChange={(e) =>
                            setSlaDrafts((prev) => ({
                              ...prev,
                              [pol.service_key]: { ...draft, max_days: Number(e.target.value) },
                            }))
                          }
                          style={{ width: '68px', padding: '6px 8px', borderRadius: '8px', border: '1px solid #CBD5E1', textAlign: 'center', fontWeight: 800 }}
                        />
                      ) : (
                        <strong>≤ {pol.max_days}</strong>
                      )}
                    </td>
                    <td style={{ padding: '10px', textAlign: 'center' }}>
                      {isAdmin ? (
                        <select
                          value={draft.day_counting_mode}
                          onChange={(e) =>
                            setSlaDrafts((prev) => ({
                              ...prev,
                              [pol.service_key]: { ...draft, day_counting_mode: e.target.value },
                            }))
                          }
                          style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12px', fontWeight: 700 }}
                        >
                          <option value="business_days">Días hábiles</option>
                          <option value="calendar_days">Días calendario</option>
                        </select>
                      ) : (
                        <span>{pol.day_counting_mode === 'calendar_days' ? 'Días calendario' : 'Días hábiles'}</span>
                      )}
                    </td>
                    <td style={{ padding: '10px', textAlign: 'center', fontWeight: 700 }}>
                      {stat?.evaluatedCount ?? 0}
                    </td>
                    <td style={{ padding: '10px', textAlign: 'center', fontWeight: 800, color: '#1E293B' }}>
                      {stat?.avgDays != null ? `${stat.avgDays} ${stat.unitLabel}` : '—'}
                    </td>
                    <td style={{ padding: '10px', textAlign: 'center' }}>
                      {pct != null ? (
                        <span
                          style={{
                            padding: '3px 9px',
                            borderRadius: '999px',
                            fontSize: '11.5px',
                            fontWeight: 800,
                            background: pct >= 90 ? '#DCFCE7' : pct >= 75 ? '#FEF3C7' : '#FEE2E2',
                            color: pct >= 90 ? '#15803D' : pct >= 75 ? '#B45309' : '#991B1B',
                          }}
                        >
                          {pct}% ({stat.withinSlaCount}/{stat.evaluatedCount})
                        </span>
                      ) : (
                        <span style={{ color: '#94A3B8' }}>Sin trámites</span>
                      )}
                    </td>
                    {isAdmin && (
                      <td style={{ padding: '10px', textAlign: 'right' }}>
                        <button
                          type="button"
                          disabled={busyKey === pol.service_key}
                          onClick={() => saveSlaPolicy(pol.service_key)}
                          style={{
                            padding: '6px 12px',
                            borderRadius: '8px',
                            border: 'none',
                            background: '#09843B',
                            color: 'white',
                            fontSize: '11.5px',
                            fontWeight: 800,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                          }}
                        >
                          <Save size={13} /> Guardar
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Alertas Abiertas Vencidas */}
        {slaSummary?.overdueAlerts?.length > 0 && (
          <div style={{ marginTop: '16px', padding: '14px 16px', borderRadius: '12px', background: '#FEF2F2', border: '1px solid #FECACA' }}>
            <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#991B1B', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <AlertTriangle size={15} /> Solicitudes Abiertas que Superan el SLA Máximo ({slaSummary.overdueAlerts.length})
            </div>
            <div style={{ display: 'grid', gap: '6px' }}>
              {slaSummary.overdueAlerts.slice(0, 10).map((al: any, idx: number) => (
                <div key={idx} style={{ fontSize: '12px', color: '#7F1D1D', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', background: 'white', padding: '7px 10px', borderRadius: '8px', border: '1px solid #FECACA' }}>
                  <span>
                    <strong>[{al.serviceLabel}]</strong> <code>{al.referenceCode}</code> · {al.title} ({al.requesterName})
                  </span>
                  <span>
                    Responsable: <strong>{al.assignedStaffName}</strong> · <strong style={{ color: '#DC2626' }}>{al.elapsedDays} {al.unitLabel}</strong> (Tope: ≤{al.maxDays})
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 2. PERFILES DE EVALUACIÓN PONDERADA POR ROL (PESOS Y METAS ANUALES) */}
      <div className="card" style={{ padding: '20px 22px' }}>
        <div style={{ marginBottom: '14px' }}>
          <h3 style={{ margin: 0, fontSize: '16.5px', fontWeight: 900, color: '#0F172A', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Target size={19} color="#2563EB" /> 2. Matriz de Pesos y Metas Anuales Diferenciadas por Rol Operativo (Base 100%)
          </h3>
          <p style={{ margin: '3px 0 0', fontSize: '12.5px', color: '#64748B' }}>
            Cada rol se mide según su misión real dentro del Departamento de Publicaciones (evitando penalizar roles especializados con indicadores ajenos a su función).
          </p>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))', gap: '14px' }}>
          {roleProfiles.map((rp: any) => {
            const kpis = profileDrafts[rp.profile_key] || rp.kpis || [];
            const weightSum = kpis.reduce((s: number, k: any) => s + Number(k.weight || 0), 0);

            return (
              <div key={rp.profile_key} style={{ border: '1px solid #E2E8F0', borderRadius: '14px', padding: '16px', background: '#F8FAFC' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px', marginBottom: '10px' }}>
                  <div>
                    <div style={{ fontSize: '13.5px', fontWeight: 900, color: '#0F172A' }}>{rp.profile_name}</div>
                    <div style={{ fontSize: '11.5px', color: '#09843B', fontWeight: 700 }}>{rp.applies_to_description}</div>
                  </div>
                  <span
                    style={{
                      padding: '3px 8px',
                      borderRadius: '999px',
                      fontSize: '11px',
                      fontWeight: 800,
                      background: weightSum === 100 ? '#DCFCE7' : '#FEF3C7',
                      color: weightSum === 100 ? '#15803D' : '#B45309',
                    }}
                  >
                    Σ Pesos: {weightSum}%
                  </span>
                </div>

                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', background: 'white', borderRadius: '10px', overflow: 'hidden' }}>
                  <thead>
                    <tr style={{ background: '#F1F5F9', textAlign: 'left', fontSize: '10.5px', color: '#475569' }}>
                      <th style={{ padding: '7px 9px' }}>Indicador / Dimensión</th>
                      <th style={{ padding: '7px 6px', textAlign: 'center' }}>Peso (%)</th>
                      <th style={{ padding: '7px 6px', textAlign: 'center' }}>Meta 2026</th>
                    </tr>
                  </thead>
                  <tbody>
                    {kpis.map((k: any, idx: number) => (
                      <tr key={k.key} style={{ borderBottom: '1px solid #F1F5F9' }}>
                        <td style={{ padding: '7px 9px', fontWeight: 600, color: '#1E293B' }}>{k.label}</td>
                        <td style={{ padding: '7px 6px', textAlign: 'center' }}>
                          {isAdmin ? (
                            <input
                              type="number"
                              min={0}
                              max={100}
                              value={k.weight}
                              onChange={(e) => {
                                const next = kpis.map((item: any, i: number) =>
                                  i === idx ? { ...item, weight: Number(e.target.value) } : item
                                );
                                setProfileDrafts((prev) => ({ ...prev, [rp.profile_key]: next }));
                              }}
                              style={{ width: '56px', padding: '4px 6px', borderRadius: '6px', border: '1px solid #CBD5E1', textAlign: 'center', fontWeight: 700 }}
                            />
                          ) : (
                            <strong>{k.weight}%</strong>
                          )}
                        </td>
                        <td style={{ padding: '7px 6px', textAlign: 'center' }}>
                          {isAdmin ? (
                            <input
                              type="number"
                              min={1}
                              value={k.annualTarget}
                              onChange={(e) => {
                                const next = kpis.map((item: any, i: number) =>
                                  i === idx ? { ...item, annualTarget: Number(e.target.value) } : item
                                );
                                setProfileDrafts((prev) => ({ ...prev, [rp.profile_key]: next }));
                              }}
                              style={{ width: '64px', padding: '4px 6px', borderRadius: '6px', border: '1px solid #CBD5E1', textAlign: 'center', fontWeight: 700 }}
                            />
                          ) : (
                            <span>{k.annualTarget} {k.unit}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {isAdmin && (
                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '10px' }}>
                    <button
                      type="button"
                      disabled={busyKey === rp.profile_key}
                      onClick={() => saveRoleProfile(rp.profile_key)}
                      style={{
                        padding: '6px 12px',
                        borderRadius: '8px',
                        border: 'none',
                        background: '#2563EB',
                        color: 'white',
                        fontSize: '11.5px',
                        fontWeight: 800,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                      }}
                    >
                      <Save size={13} /> Guardar Metas de Rol
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. LÍNEA BASE HISTÓRICA 2025 COMPLEMENTARIA */}
      {isAdmin && (
        <div className="card" style={{ padding: '20px 22px' }}>
          <div style={{ marginBottom: '12px' }}>
            <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 900, color: '#0F172A', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <History size={18} color="#7C3AED" /> 3. Registro de Línea Base 2025 Complementaria (Mentorías, Compilatio y Certificados)
            </h3>
            <p style={{ margin: '3px 0 0', fontSize: '12px', color: '#64748B' }}>
              APC y Traducciones ENAGO ya cuentan con serie histórica completa 2021–2026 en PostgreSQL. Si dispones de consolidados manuales 2025 de Mentorías o Similitud por profesional, regístralos aquí para simetría interanual exacta 2026 vs. 2025.
            </p>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
              <thead>
                <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #E2E8F0', textAlign: 'left', fontSize: '11px', color: '#475569' }}>
                  <th style={{ padding: '8px 10px' }}>Integrante del Equipo</th>
                  <th style={{ padding: '8px 10px', textAlign: 'center' }}>Mentorías 2025</th>
                  <th style={{ padding: '8px 10px', textAlign: 'center' }}>Compilatio 2025</th>
                  <th style={{ padding: '8px 10px', textAlign: 'center' }}>Certificados 2025</th>
                  <th style={{ padding: '8px 10px', textAlign: 'right' }}>Acción</th>
                </tr>
              </thead>
              <tbody>
                {members
                  .filter((m: any) => m.groupKind === 'equipo_operativo' || m.groupKind === 'liderazgo_publicaciones')
                  .map((m: any) => {
                    const b = baselineDrafts[m.id] || { mentoring: 0, compilatio: 0, certificates: 0 };
                    return (
                      <tr key={m.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                        <td style={{ padding: '8px 10px', fontWeight: 700 }}>{m.canonicalName}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                          <input
                            type="number"
                            min={0}
                            value={b.mentoring}
                            onChange={(e) =>
                              setBaselineDrafts((prev) => ({
                                ...prev,
                                [m.id]: { ...b, mentoring: Number(e.target.value) },
                              }))
                            }
                            style={{ width: '70px', padding: '5px 8px', borderRadius: '6px', border: '1px solid #CBD5E1', textAlign: 'center' }}
                          />
                        </td>
                        <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                          <input
                            type="number"
                            min={0}
                            value={b.compilatio}
                            onChange={(e) =>
                              setBaselineDrafts((prev) => ({
                                ...prev,
                                [m.id]: { ...b, compilatio: Number(e.target.value) },
                              }))
                            }
                            style={{ width: '70px', padding: '5px 8px', borderRadius: '6px', border: '1px solid #CBD5E1', textAlign: 'center' }}
                          />
                        </td>
                        <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                          <input
                            type="number"
                            min={0}
                            value={b.certificates}
                            onChange={(e) =>
                              setBaselineDrafts((prev) => ({
                                ...prev,
                                [m.id]: { ...b, certificates: Number(e.target.value) },
                              }))
                            }
                            style={{ width: '70px', padding: '5px 8px', borderRadius: '6px', border: '1px solid #CBD5E1', textAlign: 'center' }}
                          />
                        </td>
                        <td style={{ padding: '8px 10px', textAlign: 'right' }}>
                          <button
                            type="button"
                            disabled={busyKey === m.id}
                            onClick={() => saveBaseline(m.id)}
                            style={{
                              padding: '5px 11px',
                              borderRadius: '7px',
                              border: '1px solid #CBD5E1',
                              background: 'white',
                              fontWeight: 700,
                              fontSize: '11.5px',
                              cursor: 'pointer',
                            }}
                          >
                            Guardar 2025
                          </button>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
