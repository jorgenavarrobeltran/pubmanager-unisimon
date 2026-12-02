'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { HelpCircle, X } from 'lucide-react';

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
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const [placementAbove, setPlacementAbove] = useState(false);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);

  const isVisible = hovered || pinned;

  useEffect(() => {
    setMounted(true);
  }, []);

  const computePosition = useCallback(() => {
    if (!btnRef.current || typeof window === 'undefined') return;
    const rect = btnRef.current.getBoundingClientRect();
    const tooltipWidth = Math.min(340, window.innerWidth - 24);
    let left = rect.left + rect.width / 2 - tooltipWidth / 2;
    if (left < 12) left = 12;
    if (left + tooltipWidth > window.innerWidth - 12) {
      left = window.innerWidth - tooltipWidth - 12;
    }
    const showAbove = rect.bottom + 280 > window.innerHeight && rect.top > 250;
    const top = showAbove ? Math.max(12, rect.top - 10) : rect.bottom + 8;
    setCoords({ top, left });
    setPlacementAbove(showAbove);
  }, []);

  useEffect(() => {
    if (!isVisible) return;
    computePosition();
    const onViewportChange = () => computePosition();
    const onDocPointerDown = (ev: PointerEvent | MouseEvent) => {
      const target = ev.target as Node;
      if (
        btnRef.current &&
        !btnRef.current.contains(target) &&
        (!popRef.current || !popRef.current.contains(target))
      ) {
        setPinned(false);
        setHovered(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setPinned(false);
        setHovered(false);
      }
    };
    window.addEventListener('scroll', onViewportChange, true);
    window.addEventListener('resize', onViewportChange);
    document.addEventListener('pointerdown', onDocPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('scroll', onViewportChange, true);
      window.removeEventListener('resize', onViewportChange);
      document.removeEventListener('pointerdown', onDocPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isVisible, computePosition]);

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', verticalAlign: 'middle', marginLeft: '6px' }}>
      <button
        ref={btnRef}
        type="button"
        aria-label={`Ver explicación de ${title}`}
        aria-expanded={isVisible}
        onMouseEnter={() => {
          computePosition();
          setHovered(true);
        }}
        onMouseLeave={() => {
          setHovered(false);
        }}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          computePosition();
          setPinned((prev) => {
            const next = !prev;
            if (!next) setHovered(false);
            return next;
          });
        }}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: '22px',
          height: '22px',
          borderRadius: '999px',
          border: isVisible ? '1.5px solid #1D4ED8' : '1px solid #93C5FD',
          background: isVisible ? '#1D4ED8' : '#EFF6FF',
          color: isVisible ? '#FFFFFF' : '#1D4ED8',
          cursor: 'pointer',
          padding: 0,
          lineHeight: 1,
          transition: 'all 0.15s ease',
          flexShrink: 0,
          position: 'relative',
          zIndex: 2,
        }}
      >
        <HelpCircle size={14} />
      </button>

      {mounted &&
        isVisible &&
        createPortal(
          <div
            ref={popRef}
            role="dialog"
            aria-label={title}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              transform: placementAbove ? 'translateY(-100%)' : 'none',
              width: '350px',
              maxWidth: 'calc(100vw - 24px)',
              maxHeight: 'calc(100vh - 24px)',
              overflowY: 'auto',
              zIndex: 99999,
              background: '#0F172A',
              color: '#F8FAFC',
              borderRadius: '13px',
              padding: '13px 15px',
              boxShadow: '0 20px 42px -8px rgba(15, 23, 42, 0.55)',
              border: '1px solid #334155',
              fontSize: '12px',
              lineHeight: 1.55,
              fontWeight: 500,
              textAlign: 'left',
              whiteSpace: 'normal',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px', marginBottom: '7px' }}>
              <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#6EE7B7', lineHeight: 1.35 }}>
                {title}
              </div>
              {pinned && (
                <button
                  type="button"
                  onClick={() => {
                    setPinned(false);
                    setHovered(false);
                  }}
                  style={{
                    border: 'none',
                    background: 'rgba(255,255,255,0.1)',
                    color: '#CBD5E1',
                    borderRadius: '6px',
                    width: '20px',
                    height: '20px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                  aria-label="Cerrar explicación"
                >
                  <X size={12} />
                </button>
              )}
            </div>

            <div style={{ marginBottom: targetText || formulaText ? '7px' : 0 }}>
              <strong style={{ color: '#93C5FD' }}>¿De dónde sale el ejecutado?</strong>{' '}
              <span>{sourceText}</span>
            </div>

            {targetText && (
              <div style={{ marginBottom: formulaText ? '7px' : 0 }}>
                <strong style={{ color: '#FDE68A' }}>¿Qué significa la meta?</strong>{' '}
                <span>{targetText}</span>
              </div>
            )}

            {formulaText && (
              <div style={{ paddingTop: '7px', borderTop: '1px solid #1E293B', color: '#CBD5E1', fontSize: '11.5px' }}>
                <strong style={{ color: '#A7F3D0' }}>Cálculo:</strong> {formulaText}
              </div>
            )}
          </div>,
          document.body
        )}
    </span>
  );
}
