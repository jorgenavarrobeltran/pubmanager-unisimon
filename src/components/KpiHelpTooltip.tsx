'use client';

import { useRef, useState } from 'react';
import { HelpCircle, X } from 'lucide-react';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
  cn,
} from '@/components/ui/metrik-patterns';

export interface KpiHelpTooltipProps {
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
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const isOpen = hovered || pinned;

  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip
        open={isOpen}
        onOpenChange={(nextOpen) => {
          setHovered(nextOpen);
        }}
      >
        <span className="inline-flex items-center align-middle ml-1.5">
          <TooltipTrigger asChild>
            <button
              ref={triggerRef}
              type="button"
              aria-label={`Ver explicación de ${title}`}
              aria-expanded={isOpen}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setPinned((prev) => {
                  const next = !prev;
                  if (!next) {
                    setHovered(false);
                  }
                  return next;
                });
              }}
              className={cn(
                'inline-flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors duration-fast',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                isOpen
                  ? 'border-info bg-info text-surface'
                  : 'border-border-strong bg-info-soft text-info hover:border-info',
              )}
            >
              <HelpCircle className="size-3.5" aria-hidden="true" />
            </button>
          </TooltipTrigger>
        </span>

        <TooltipContent
          sideOffset={8}
          collisionPadding={12}
          onEscapeKeyDown={() => {
            setPinned(false);
            setHovered(false);
          }}
          onPointerDownOutside={(e) => {
            if (triggerRef.current && triggerRef.current.contains(e.target as Node)) {
              return;
            }
            setPinned(false);
            setHovered(false);
          }}
          onClick={(e) => e.stopPropagation()}
          className="z-modal w-[min(21rem,calc(100vw-1.5rem))] max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-xl border border-border bg-surface-elev p-3.5 text-left font-sans text-xs leading-relaxed text-fg shadow-lg whitespace-normal"
        >
          <div className="flex items-start justify-between gap-2 pb-2 border-b border-border">
            <div className="font-display text-xs font-semibold text-primary leading-snug">
              {title}
            </div>
            {pinned ? (
              <button
                type="button"
                aria-label="Cerrar explicación"
                onClick={() => {
                  setPinned(false);
                  setHovered(false);
                }}
                className="inline-flex size-5 shrink-0 items-center justify-center rounded-sm text-fg-subtle transition-colors duration-fast hover:bg-surface-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <div className="mt-2 space-y-1.5">
            <div>
              <strong className="font-semibold text-info">¿De dónde sale el ejecutado?</strong>{' '}
              <span className="text-fg-muted">{sourceText}</span>
            </div>

            {targetText ? (
              <div>
                <strong className="font-semibold text-fg">¿Qué significa la meta?</strong>{' '}
                <span className="text-fg-muted">{targetText}</span>
              </div>
            ) : null}

            {formulaText ? (
              <div className="pt-1.5 border-t border-border font-mono text-[11px] text-fg-muted">
                <strong className="font-sans font-semibold text-primary">Cálculo:</strong>{' '}
                {formulaText}
              </div>
            ) : null}
          </div>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
