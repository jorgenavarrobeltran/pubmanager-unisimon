'use client';

import { useState, useRef, useEffect } from 'react';
import { HelpCircle } from 'lucide-react';

interface KpiHelpTooltipProps {
  title: string;
  sourceText: string;
  targetText?: string;
  formulaText?: string;
}

export default function KpiHelpTooltip({
  title,
  sourceText,
  targetText,
  formulaText,
}: KpiHelpTooltipProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const btnRef = useRef<HTMLButtonElement | null>(null);

  const computePosition = () => {
    if (!btnRef.current || typeof window === 'undefined') return;
    const rect = btnRef.current.getBoundingClientRect();
    const tooltipWidth = 330;
    let left = rect.left + rect.width / 2 - tooltipWidth / 2;
    if (left < 12) left = 12;
    if (left + tooltipWidth > window.innerWidth - 12) {
      left = window.innerWidth - tooltipWidth - 12;
    }
    const showAbove = rect.bottom + 210 > window.innerHeight && rect.top > 210;
    const top = showAbove ? Math.max(12, rect.top - 10) : rect.bottom + 8;
    setCoords({ top, left });
    setPlacementAbove(showAbove);
  };

  const [placementAbove, setPlacementAbove] = useState(false);

  useEffect(() => {
    if (!open) return;
    const closeOnScroll = () => setOpen(false);
    window.addEventListener('scroll', closeOnScroll, true);
    window.addEventListener('resize', closeOnScroll);
    return () => {
      window.removeEventListener('scroll', closeOnScroll, true);
      window.removeEventListener('resize', closeOnScroll);
    };
  }, [open]);

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', verticalAlign: 'middle', marginLeft: '5px' }}>
      <button
        ref={btnRef}
        type="button"
        aria-label={`Explicación de ${title}`}
        onMouseEnter={() => {
          computePosition();
          setOpen(true);
        }}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => {
          computePosition();
          setOpen(true);
        }}
        onBlur={() => setOpen(false)}
        onClick={(e) => {
          e.stopPropagation();
          computePosition();
          setOpen((v) => !v);
        }}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: '17px',
          height: '17px',
          borderRadius: '999px',
          border: '1px solid #93C5FD',
          background: open ? '#1D4ED8' : '#EFF6FF',
          color: open ? '#FFFFFF' : '#1D4ED8',
          cursor: 'help',
          padding: 0,
          lineHeight: 1,
          transition: 'all 0.15s ease',
        }}
      >
        <HelpCircle size={12} />
      </button>

      {open && (
        <div
          role="tooltip"
          style={{
            position: 'fixed',
            top: coords.top,
            left: coords.left,
            transform: placementAbove ? 'translateY(-100%)' : 'none',
            width: '330px',
            maxWidth: 'calc(100vw - 24px)',
            zIndex: 9999,
            background: '#0F172A',
            color: '#F8FAFC',
            borderRadius: '12px',
            padding: '12px 14px',
            boxShadow: '0 18px 38px -8px rgba(15, 23, 42, 0.45)',
            border: '1px solid #334155',
            fontSize: '11.5px',
            lineHeight: 1.5,
            fontWeight: 500,
            textAlign: 'left',
            whiteSpace: 'normal',
            pointerEvents: 'none',
          }}
        >
          <div style={{ fontSize: '12px', fontWeight: 800, color: '#6EE7B7', marginBottom: '6px' }}>
            {title}
          </div>

          <div style={{ marginBottom: targetText || formulaText ? '6px' : 0 }}>
            <strong style={{ color: '#93C5FD' }}>¿De dónde sale el ejecutado?</strong>{' '}
            <span>{sourceText}</span>
          </div>

          {targetText && (
            <div style={{ marginBottom: formulaText ? '6px' : 0 }}>
              <strong style={{ color: '#FDE68A' }}>¿Qué significa la meta?</strong>{' '}
              <span>{targetText}</span>
            </div>
          )}

          {formulaText && (
            <div style={{ paddingTop: '6px', borderTop: '1px solid #1E293B', color: '#CBD5E1', fontSize: '11px' }}>
              <strong style={{ color: '#A7F3D0' }}>Cálculo:</strong> {formulaText}
            </div>
          )}
        </div>
      )}
    </span>
  );
}
