'use client';

import { useState } from 'react';
import { Search, Building2, Globe2, CheckCircle2, BookOpen } from 'lucide-react';
import { OFFICIAL_MINCIENCIAS_PRODUCTS } from '@/lib/certificateTemplateMap';

export default function MincienciasGuideTab({
  onStartProduct,
}: {
  onStartProduct?: (code: string, origin: 'interno' | 'externo') => void;
}) {
  const [search, setSearch] = useState('');
  const [blockFilter, setBlockFilter] = useState<string>('todos');

  const filtered = OFFICIAL_MINCIENCIAS_PRODUCTS.filter(p => {
    const matchBlock = blockFilter === 'todos' || p.block === blockFilter;
    const q = search.toLowerCase();
    const matchText =
      !q ||
      p.title.toLowerCase().includes(q) ||
      p.code.toLowerCase().includes(q) ||
      p.definition.toLowerCase().includes(q) ||
      p.internalChecklist.some(c => c.label.toLowerCase().includes(q)) ||
      p.externalChecklist.some(c => c.label.toLowerCase().includes(q));
    return matchBlock && matchText;
  });

  return (
    <div style={{ display: 'grid', gap: '18px' }}>
      <div className="card" style={{ padding: '20px 24px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '14px' }}>
          <div>
            <h3 style={{ margin: '0 0 4px', fontSize: '17px', fontWeight: 800, color: 'var(--gray-900)', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <BookOpen size={19} color="var(--primary)" /> Guía Normativa de Certificación — 8 Productos Oficiales Minciencias 2024
            </h3>
            <p style={{ margin: 0, fontSize: '13px', color: 'var(--gray-500)' }}>
              Comparativo oficial de requisitos de auditoría para publicaciones Internas (Ediciones Unisimón) vs. Externas (Editorial Externa).
            </p>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {['todos', 'Nuevo Conocimiento', 'Divulgación Pública', 'Formación del Recurso Humano'].map(b => (
              <button
                key={b}
                type="button"
                onClick={() => setBlockFilter(b)}
                style={{
                  padding: '6px 13px', borderRadius: '999px', fontSize: '12px', fontWeight: 700, cursor: 'pointer',
                  border: blockFilter === b ? 'none' : '1px solid #CBD5E1',
                  background: blockFilter === b ? 'var(--primary)' : 'white',
                  color: blockFilter === b ? 'white' : '#475569',
                }}
              >
                {b === 'todos' ? 'Todos los bloques (8)' : b}
              </button>
            ))}
          </div>
        </div>

        <div style={{ position: 'relative', marginTop: '14px' }}>
          <Search size={16} color="#64748B" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }} />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Buscar producto, código (LIB, CAP_LIB, ERL, LIB_FOR...), requisito de ISBN, pares o páginas..."
            style={{
              width: '100%', padding: '10px 14px 10px 38px', borderRadius: '10px',
              border: '1.5px solid #CBD5E1', fontSize: '13.5px', outline: 'none',
            }}
          />
        </div>
      </div>

      <div style={{ display: 'grid', gap: '16px' }}>
        {filtered.map(prod => (
          <div key={prod.code} className="card" style={{ padding: '22px 24px', borderLeft: prod.certificatesCount === 2 ? '5px solid #7C3AED' : '5px solid var(--primary)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px', marginBottom: '10px' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '4px' }}>
                  <span style={{ fontSize: '22px' }}>{prod.icon}</span>
                  <h4 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: '#0F172A' }}>
                    {prod.number}. {prod.title}
                  </h4>
                  <span style={{
                    padding: '3px 10px', borderRadius: '999px', fontSize: '11px', fontWeight: 800,
                    background: prod.certificatesCount === 2 ? '#EDE9FE' : '#DCFCE7',
                    color: prod.certificatesCount === 2 ? '#6D28D9' : '#15803D',
                  }}>
                    {prod.certificatesCount === 2 ? 'Requiere 2 Certificados (Aval + Créditos)' : 'Requiere 1 Certificado'}
                  </span>
                  <span style={{
                    padding: '3px 9px', borderRadius: '999px', fontSize: '11px', fontWeight: 700,
                    background: '#F1F5F9', color: '#475569',
                  }}>
                    {prod.block}
                  </span>
                </div>
                <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#475569', lineHeight: 1.55 }}>
                  {prod.definition}
                </p>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '14px', marginTop: '14px' }}>
              {/* Interno Column */}
              <div style={{ padding: '14px 16px', borderRadius: '12px', background: '#F0FDF4', border: '1px solid #BBF7D0' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#14532D', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Building2 size={15} /> Modalidad INTERNA (Editorial Unisimón)
                  </div>
                  {onStartProduct && (
                    <button
                      type="button"
                      onClick={() => onStartProduct(prod.code, 'interno')}
                      style={{
                        padding: '4px 10px', borderRadius: '7px', border: 'none',
                        background: '#09843B', color: 'white', fontSize: '11px', fontWeight: 700, cursor: 'pointer',
                      }}
                    >
                      Proyectar Interno
                    </button>
                  )}
                </div>
                <ul style={{ margin: 0, paddingLeft: '0', listStyle: 'none', display: 'grid', gap: '6px' }}>
                  {prod.internalChecklist.map(item => (
                    <li key={item.id} style={{ fontSize: '12px', color: '#166534', display: 'flex', alignItems: 'flex-start', gap: '6px' }}>
                      <CheckCircle2 size={14} style={{ marginTop: '2px', flexShrink: 0 }} />
                      <span>{item.label}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Externo Column */}
              <div style={{ padding: '14px 16px', borderRadius: '12px', background: '#FFF7ED', border: '1px solid #FED7AA' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#9A3412', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Globe2 size={15} /> Modalidad EXTERNA (Editorial Externa)
                  </div>
                  {onStartProduct && (
                    <button
                      type="button"
                      onClick={() => onStartProduct(prod.code, 'externo')}
                      style={{
                        padding: '4px 10px', borderRadius: '7px', border: 'none',
                        background: '#EA580C', color: 'white', fontSize: '11px', fontWeight: 700, cursor: 'pointer',
                      }}
                    >
                      Proyectar Externo
                    </button>
                  )}
                </div>
                <ul style={{ margin: 0, paddingLeft: '0', listStyle: 'none', display: 'grid', gap: '6px' }}>
                  {prod.externalChecklist.map(item => (
                    <li key={item.id} style={{ fontSize: '12px', color: '#7C2D12', display: 'flex', alignItems: 'flex-start', gap: '6px' }}>
                      <CheckCircle2 size={14} style={{ marginTop: '2px', flexShrink: 0 }} />
                      <span>{item.label}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div style={{ marginTop: '12px', fontSize: '12px', color: '#64748B' }}>
              <strong>Autoridad firmante:</strong> {prod.signerLabel}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
