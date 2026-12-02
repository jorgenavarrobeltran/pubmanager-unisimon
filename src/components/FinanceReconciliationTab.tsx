'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import * as XLSX from 'xlsx';
import {
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Link2,
  Unlink,
  Download,
  Search,
  DollarSign,
  ArrowRightLeft,
  Sparkles,
} from 'lucide-react';

interface FinanceReconciliationTabProps {
  canEdit: boolean;
  selectedYearFilter?: string;
}

export default function FinanceReconciliationTab({ canEdit, selectedYearFilter = 'ALL' }: FinanceReconciliationTabProps) {
  const [loading, setLoading] = useState(true);
  const [refreshingTrm, setRefreshingTrm] = useState(false);
  const [data, setData] = useState<any>(null);
  const [subView, setSubView] = useState<'oc_sin_exp' | 'conciliadas' | 'exp_sin_oc' | 'fx_diff'>('oc_sin_exp');
  const [search, setSearch] = useState('');
  const [lineFilter, setLineFilter] = useState<'ALL' | 'APC' | 'ENAGO' | 'LIBROS'>('ALL');
  const [manualSelection, setManualSelection] = useState<Record<string, string>>({});
  const [savingPo, setSavingPo] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const formatCOP = (n: number) =>
    new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(n || 0);

  const loadReconciliation = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/finance-reconciliation', { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        setData(json);
        if ((json.ocSinExpediente || []).length === 0 && (json.conciliadas || []).length > 0) {
          setSubView('conciliadas');
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReconciliation();
  }, [loadReconciliation]);

  const handleRefreshOfficialTrm = async () => {
    setRefreshingTrm(true);
    try {
      const res = await fetch('/api/finance-reconciliation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'refresh_trm' }),
      });
      if (res.ok) {
        const json = await res.json();
        setData((prev: any) => (prev ? { ...prev, trm: json.trm } : prev));
        setBanner(`✅ TRM Oficial Superfinanciera sincronizada en vivo: $${Number(json.trm.usdCop).toLocaleString('es-CO')} COP/USD (Vigencia ${json.trm.vigenciaDesde}).`);
      }
    } finally {
      setRefreshingTrm(false);
    }
  };

  const handleLinkPo = async (
    poNumber: string,
    linkedModule: string,
    linkedEntityId: string,
    linkedEntityLabel: string,
    amountCop: number
  ) => {
    setSavingPo(poNumber);
    try {
      const res = await fetch('/api/finance-reconciliation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'link_po',
          poNumber,
          linkedModule,
          linkedEntityId,
          linkedEntityLabel,
          reconciledAmountCop: amountCop,
        }),
      });
      if (res.ok) {
        setBanner(`✅ Orden de Compra ${poNumber} conciliada y sincronizada en PostgreSQL.`);
        await loadReconciliation();
      }
    } finally {
      setSavingPo(null);
    }
  };

  const handleUnlinkPo = async (poNumber: string) => {
    setSavingPo(poNumber);
    try {
      const res = await fetch('/api/finance-reconciliation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'unlink_po', poNumber }),
      });
      if (res.ok) {
        setBanner(`Vínculo manual liberado para OC ${poNumber}.`);
        await loadReconciliation();
      }
    } finally {
      setSavingPo(null);
    }
  };

  const matchFilter = useCallback(
    (row: any, textFields: string[]) => {
      if (selectedYearFilter !== 'ALL' && String(row.year) !== String(selectedYearFilter)) return false;
      if (lineFilter !== 'ALL') {
        const lt = String(row.lineType || row.linkedModule || row.module || '').toUpperCase();
        if (lt !== lineFilter) return false;
      }
      if (search.trim()) {
        const q = search.toLowerCase().trim();
        const hay = textFields.join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    },
    [selectedYearFilter, lineFilter, search]
  );

  const filteredConciliadas = useMemo(
    () =>
      (data?.conciliadas || []).filter((r: any) =>
        matchFilter(r, [r.poNumber, r.providerName, r.linkedLabel, r.linkedModule])
      ),
    [data, matchFilter]
  );

  const filteredOcSinExp = useMemo(
    () =>
      (data?.ocSinExpediente || []).filter((r: any) =>
        matchFilter(r, [r.poNumber, r.providerName, r.description, r.accountCode])
      ),
    [data, matchFilter]
  );

  const filteredExpSinOc = useMemo(
    () =>
      (data?.expedientesSinOc || []).filter((r: any) =>
        matchFilter(r, [r.code, r.title, r.owner, r.provider, r.faculty])
      ),
    [data, matchFilter]
  );

  const filteredFxDiff = useMemo(
    () =>
      (data?.diferenciasCambiarias || []).filter((r: any) =>
        matchFilter(r, [r.poNumber, r.providerName, r.linkedLabel])
      ),
    [data, matchFilter]
  );

  const exportReconciliationExcel = () => {
    if (!data) return;
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filteredConciliadas), 'OC_Conciliadas');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filteredOcSinExp), 'OC_DataWave_Sin_Expediente');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filteredExpSinOc), 'Pagos_Sin_OC_DataWave');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filteredFxDiff), 'Diferencias_TRM_Retencion');
    XLSX.writeFile(wb, `Conciliacion_DataWave_Publicaciones_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  if (loading && !data) {
    return (
      <div className="card" style={{ padding: '48px', textAlign: 'center', color: '#64748B' }}>
        Cruzando Órdenes de Compra DataWave con APC, Libros, ENAGO y TRM Oficial Superfinanciera...
      </div>
    );
  }

  const trm = data?.trm;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* ─── FRANJA TRM OFICIAL SUPERFINANCIERA EN VIVO ─── */}
      {trm && (
        <div
          style={{
            padding: '16px 20px',
            borderRadius: '14px',
            background: 'linear-gradient(135deg, #ECFDF5 0%, #F0F9FF 100%)',
            border: '1px solid #A7F3D0',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '14px',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '7px', fontSize: '11.5px', fontWeight: 800, color: '#065F46', textTransform: 'uppercase' }}>
              <DollarSign size={14} /> Tasa Representativa del Mercado (Superfinanciera · Datos Abiertos Colombia)
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', alignItems: 'baseline', marginTop: '5px' }}>
              <span style={{ fontSize: '22px', fontWeight: 900, color: '#04391B' }}>
                USD ${Number(trm.usdCop).toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} COP
              </span>
              <span style={{ fontSize: '13px', fontWeight: 700, color: '#0F172A' }}>
                EUR ${Number(trm.eurCop).toLocaleString('es-CO')} · GBP ${Number(trm.gbpCop).toLocaleString('es-CO')} · CHF ${Number(trm.chfCop).toLocaleString('es-CO')}
              </span>
              <span style={{ fontSize: '11.5px', color: '#475569' }}>
                Vigencia oficial: <strong>{trm.vigenciaDesde}</strong> al <strong>{trm.vigenciaHasta}</strong>
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={handleRefreshOfficialTrm}
              disabled={refreshingTrm}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 13px',
                borderRadius: '9px',
                border: '1px solid #09843B',
                background: 'white',
                color: '#065F46',
                fontSize: '12px',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              <RefreshCw size={14} /> {refreshingTrm ? 'Consultando Superfinanciera...' : 'Sincronizar TRM Hoy'}
            </button>
            <button
              type="button"
              onClick={exportReconciliationExcel}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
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
              <Download size={14} /> Exportar Conciliación (.xlsx)
            </button>
          </div>
        </div>
      )}

      {banner && (
        <div
          style={{
            padding: '10px 14px',
            borderRadius: '10px',
            background: '#ECFDF5',
            border: '1px solid #A7F3D0',
            color: '#065F46',
            fontSize: '12.5px',
            fontWeight: 700,
            display: 'flex',
            justifyContent: 'space-between',
          }}
        >
          <span>{banner}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontWeight: 800 }}
          >
            ✕
          </button>
        </div>
      )}

      {/* ─── 4 TARJETAS KPI REACTIVAS DE CONCILIACIÓN ─── */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
        <div
          onClick={() => setSubView('conciliadas')}
          className="card"
          style={{
            padding: '15px 18px',
            cursor: 'pointer',
            borderLeft: '4px solid #09843B',
            outline: subView === 'conciliadas' ? '2px solid #09843B' : 'none',
          }}
        >
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>
            OC Conciliadas con Expediente
          </div>
          <div style={{ fontSize: '25px', fontWeight: 800, color: '#09843B', marginTop: '4px' }}>
            {filteredConciliadas.length}
          </div>
          <div style={{ fontSize: '12px', color: '#475569' }}>
            {formatCOP(filteredConciliadas.reduce((s: number, r: any) => s + Number(r.datawaveCop || 0), 0))} cruzados
          </div>
        </div>

        <div
          onClick={() => setSubView('oc_sin_exp')}
          className="card"
          style={{
            padding: '15px 18px',
            cursor: 'pointer',
            borderLeft: '4px solid #D97706',
            outline: subView === 'oc_sin_exp' ? '2px solid #D97706' : 'none',
          }}
        >
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>
            OC DataWave sin Expediente
          </div>
          <div style={{ fontSize: '25px', fontWeight: 800, color: '#B45309', marginTop: '4px' }}>
            {filteredOcSinExp.length}
          </div>
          <div style={{ fontSize: '12px', color: '#475569' }}>
            {formatCOP(filteredOcSinExp.reduce((s: number, r: any) => s + Number(r.datawaveCop || 0), 0))} por vincular
          </div>
        </div>

        <div
          onClick={() => setSubView('exp_sin_oc')}
          className="card"
          style={{
            padding: '15px 18px',
            cursor: 'pointer',
            borderLeft: '4px solid #2563EB',
            outline: subView === 'exp_sin_oc' ? '2px solid #2563EB' : 'none',
          }}
        >
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>
            Pagos APC sin OC DataWave
          </div>
          <div style={{ fontSize: '25px', fontWeight: 800, color: '#1D4ED8', marginTop: '4px' }}>
            {filteredExpSinOc.length}
          </div>
          <div style={{ fontSize: '12px', color: '#475569' }}>Artículos 2024-2026 pendientes de OC</div>
        </div>

        <div
          onClick={() => setSubView('fx_diff')}
          className="card"
          style={{
            padding: '15px 18px',
            cursor: 'pointer',
            borderLeft: '4px solid #7C3AED',
            outline: subView === 'fx_diff' ? '2px solid #7C3AED' : 'none',
          }}
        >
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>
            Diferencia Cambiaria / Retención
          </div>
          <div style={{ fontSize: '25px', fontWeight: 800, color: '#6D28D9', marginTop: '4px' }}>
            {filteredFxDiff.length}
          </div>
          <div style={{ fontSize: '12px', color: '#475569' }}>Desviación &gt; 3% (TRM giro vs factura)</div>
        </div>
      </div>

      {/* ─── FILTROS RÁPIDOS ─── */}
      <div className="card" style={{ padding: '12px 16px', display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          {(['ALL', 'APC', 'ENAGO', 'LIBROS'] as const).map((lf) => (
            <button
              key={lf}
              type="button"
              onClick={() => setLineFilter(lf)}
              style={{
                padding: '6px 12px',
                borderRadius: '999px',
                border: lineFilter === lf ? '1px solid #09843B' : '1px solid #E2E8F0',
                background: lineFilter === lf ? '#ECFDF5' : '#F8FAFC',
                color: lineFilter === lf ? '#065F46' : '#475569',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {lf === 'ALL' ? 'Todas las Líneas' : `Línea ${lf}`}
            </button>
          ))}
        </div>

        <div style={{ position: 'relative' }}>
          <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#94A3B8' }} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar por N° OC, proveedor, docente o título..."
            style={{
              padding: '7px 12px 7px 30px',
              borderRadius: '9px',
              border: '1px solid #CBD5E1',
              fontSize: '12.5px',
              width: '280px',
            }}
          />
        </div>
      </div>

      {/* ─── TABLA ACTIVA SEGÚN BUCKET SELECCIONADO ─── */}
      {subView === 'oc_sin_exp' && (
        <div className="card" style={{ padding: '18px', overflowX: 'auto' }}>
          <h3 style={{ fontSize: '15px', fontWeight: 800, margin: '0 0 12px 0', color: '#0F172A' }}>
            Órdenes de Compra en DataWave pendientes de vincular a Expediente ({filteredOcSinExp.length})
          </h3>
          {filteredOcSinExp.length === 0 ? (
            <div style={{ padding: '28px', textAlign: 'center', color: '#065F46', fontWeight: 700 }}>
              <CheckCircle2 size={28} style={{ margin: '0 auto 6px' }} /> Todas las órdenes de compra filtradas están conciliadas.
            </div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>N° OC / Año</th>
                  <th>Línea</th>
                  <th>Proveedor / Concepto DataWave</th>
                  <th>Valor DataWave</th>
                  <th>Sugerencia / Vincular Expediente (1-Clic)</th>
                </tr>
              </thead>
              <tbody>
                {filteredOcSinExp.slice(0, 60).map((r: any) => {
                  const selVal = manualSelection[r.poNumber] || '';
                  return (
                    <tr key={r.poNumber}>
                      <td>
                        <div style={{ fontWeight: 800, color: '#0F172A' }}>OC {r.poNumber}</div>
                        <div style={{ fontSize: '11px', color: '#64748B' }}>{r.date || r.year}</div>
                      </td>
                      <td>
                        <span style={{ fontSize: '11px', fontWeight: 800, padding: '2px 8px', borderRadius: '6px', background: '#EFF6FF', color: '#1D4ED8' }}>
                          {r.lineType}
                        </span>
                      </td>
                      <td style={{ maxWidth: '300px' }}>
                        <div style={{ fontWeight: 700, fontSize: '12.5px' }}>{r.providerName}</div>
                        <div style={{ fontSize: '11.5px', color: '#64748B' }}>{(r.description || '').slice(0, 90)}</div>
                      </td>
                      <td style={{ fontWeight: 800, color: '#0F172A' }}>{formatCOP(r.datawaveCop)}</td>
                      <td style={{ minWidth: '300px' }}>
                        {r.suggestion && canEdit ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                            <span style={{ fontSize: '11px', color: '#065F46', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                              <Sparkles size={12} /> Sugerido: {r.suggestion.label}
                            </span>
                            <button
                              type="button"
                              disabled={savingPo === r.poNumber}
                              onClick={() =>
                                handleLinkPo(
                                  r.poNumber,
                                  r.suggestion.module,
                                  r.suggestion.id,
                                  r.suggestion.label,
                                  r.datawaveCop
                                )
                              }
                              style={{
                                alignSelf: 'flex-start',
                                padding: '5px 10px',
                                borderRadius: '7px',
                                border: 'none',
                                background: '#09843B',
                                color: 'white',
                                fontSize: '11.5px',
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              ✓ Confirmar Vínculo Sugerido
                            </button>
                          </div>
                        ) : canEdit ? (
                          <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                            <select
                              value={selVal}
                              onChange={(e) => setManualSelection((prev) => ({ ...prev, [r.poNumber]: e.target.value }))}
                              style={{
                                padding: '5px 8px',
                                borderRadius: '7px',
                                border: '1px solid #CBD5E1',
                                fontSize: '11.5px',
                                maxWidth: '220px',
                              }}
                            >
                              <option value="">Seleccionar APC / Libro / Bolsa...</option>
                              {(data?.linkableEntities || []).map((ent: any) => (
                                <option key={`${ent.module}:${ent.id}`} value={`${ent.module}::${ent.id}::${ent.label}`}>
                                  {ent.label}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={!selVal || savingPo === r.poNumber}
                              onClick={() => {
                                const [mod, id, ...rest] = selVal.split('::');
                                handleLinkPo(r.poNumber, mod, id, rest.join('::'), r.datawaveCop);
                              }}
                              style={{
                                padding: '5px 10px',
                                borderRadius: '7px',
                                border: 'none',
                                background: selVal ? '#09843B' : '#CBD5E1',
                                color: 'white',
                                fontSize: '11.5px',
                                fontWeight: 700,
                                cursor: selVal ? 'pointer' : 'not-allowed',
                              }}
                            >
                              <Link2 size={13} />
                            </button>
                          </div>
                        ) : (
                          <span style={{ fontSize: '11.5px', color: '#94A3B8' }}>Sin vínculo registrado</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {(subView === 'conciliadas' || subView === 'fx_diff') && (
        <div className="card" style={{ padding: '18px', overflowX: 'auto' }}>
          <h3 style={{ fontSize: '15px', fontWeight: 800, margin: '0 0 12px 0', color: '#0F172A' }}>
            {subView === 'conciliadas'
              ? `Órdenes de Compra Conciliadas (${filteredConciliadas.length})`
              : `Diferencias Cambiarias / Retenciones > 3% (${filteredFxDiff.length})`}
          </h3>
          <table className="data-table">
            <thead>
              <tr>
                <th>OC DataWave</th>
                <th>Módulo</th>
                <th>Proveedor</th>
                <th>Expediente / Obra Vinculada</th>
                <th>DataWave (COP)</th>
                <th>Módulo (COP)</th>
                <th>Dif. FX / Ret.</th>
                {canEdit && <th>Acción</th>}
              </tr>
            </thead>
            <tbody>
              {(subView === 'conciliadas' ? filteredConciliadas : filteredFxDiff).slice(0, 80).map((r: any) => (
                <tr key={r.poNumber}>
                  <td>
                    <div style={{ fontWeight: 800 }}>OC {r.poNumber}</div>
                    <div style={{ fontSize: '11px', color: '#64748B' }}>{r.date || r.year}</div>
                  </td>
                  <td>
                    <span style={{ fontSize: '11px', fontWeight: 800, padding: '2px 8px', borderRadius: '6px', background: '#ECFDF5', color: '#065F46' }}>
                      {r.linkedModule}
                    </span>
                  </td>
                  <td style={{ fontSize: '12px', fontWeight: 600 }}>{r.providerName}</td>
                  <td style={{ fontSize: '12px', maxWidth: '300px' }}>{r.linkedLabel}</td>
                  <td style={{ fontWeight: 700 }}>{formatCOP(r.datawaveCop)}</td>
                  <td style={{ fontWeight: 700 }}>{formatCOP(r.moduleCop)}</td>
                  <td>
                    <span
                      style={{
                        fontSize: '11.5px',
                        fontWeight: 800,
                        color: r.diffPct > 3 ? '#B45309' : '#059669',
                      }}
                    >
                      {r.diffCop === 0 ? 'Exacta (0%)' : `${formatCOP(r.diffCop)} (${r.diffPct}%)`}
                    </span>
                  </td>
                  {canEdit && (
                    <td>
                      {r.matchMode === 'verificado' ? (
                        <button
                          type="button"
                          onClick={() => handleUnlinkPo(r.poNumber)}
                          title="Quitar vínculo manual"
                          style={{ border: 'none', background: 'transparent', color: '#EF4444', cursor: 'pointer' }}
                        >
                          <Unlink size={14} />
                        </button>
                      ) : (
                        <span style={{ fontSize: '11px', color: '#059669', fontWeight: 700 }}>Automático</span>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {subView === 'exp_sin_oc' && (
        <div className="card" style={{ padding: '18px', overflowX: 'auto' }}>
          <h3 style={{ fontSize: '15px', fontWeight: 800, margin: '0 0 12px 0', color: '#0F172A' }}>
            Pagos APC 2024–2026 sin Orden de Compra DataWave Cruzada ({filteredExpSinOc.length})
          </h3>
          <table className="data-table">
            <thead>
              <tr>
                <th>Año / Estado OC</th>
                <th>Investigador / Facultad</th>
                <th>Artículo / Editorial</th>
                <th>Divisa Original</th>
                <th>Valor Pagado COP</th>
              </tr>
            </thead>
            <tbody>
              {filteredExpSinOc.slice(0, 80).map((r: any) => (
                <tr key={r.id}>
                  <td>
                    <div style={{ fontWeight: 800 }}>{r.year}</div>
                    <div style={{ fontSize: '11px', color: '#B45309', fontWeight: 700 }}>{r.code}</div>
                  </td>
                  <td>
                    <div style={{ fontWeight: 700, fontSize: '12.5px' }}>{r.owner}</div>
                    <div style={{ fontSize: '11px', color: '#64748B' }}>{r.faculty}</div>
                  </td>
                  <td style={{ maxWidth: '340px', fontSize: '12px' }}>
                    <div style={{ fontWeight: 700 }}>{r.title}</div>
                    <div style={{ color: '#64748B', fontSize: '11px' }}>{r.provider}</div>
                  </td>
                  <td style={{ fontSize: '12px', fontWeight: 700 }}>{r.currencyLabel}</td>
                  <td style={{ fontWeight: 800 }}>{formatCOP(r.amountCop)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
