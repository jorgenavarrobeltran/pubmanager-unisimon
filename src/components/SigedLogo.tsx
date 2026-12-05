import React from 'react';
import { cn } from '@juanarenas31/metrik-ui';

export interface SigedLogoProps {
  className?: string;
  title?: string;
}

/**
 * Isotipo oficial de SIGED — Sistema de Gestión Editorial de Libros y Revistas Científicas
 * Departamento de Publicaciones · Universidad Simón Bolívar.
 * Geometría: Libro Maestro abierto (Ediciones Unisimón) + Corona simétrica de 5 hojas
 * (Psicogente, Educación y Humanismo, Desarrollo Gerencial, Ingenierías y Justicia).
 */
export default function SigedLogo({ className, title }: SigedLogoProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      fill="none"
      role={title ? 'img' : undefined}
      aria-label={title || undefined}
      aria-hidden={title ? undefined : true}
      className={cn('shrink-0 select-none', className)}
    >
      {title ? <title>{title}</title> : null}
      <rect width="48" height="48" rx="11" fill="#063B27" />
      <g transform="translate(24,27.2)">
        <g transform="rotate(-38)">
          <path d="M0 -15.2C2.2 -11 2.2 -5 0 -1C-2.2 -5 -2.2 -11 0 -15.2Z" fill="#7FD5B8" />
        </g>
        <g transform="rotate(-19)">
          <path d="M0 -17.8C2.4 -13 2.4 -5.8 0 -1C-2.4 -5.8 -2.4 -13 0 -17.8Z" fill="#009F97" />
        </g>
        <path d="M0 -19.8C2.6 -14.4 2.6 -6.2 0 -1C-2.6 -6.2 -2.6 -14.4 0 -19.8Z" fill="#FFFFFF" />
        <g transform="rotate(19)">
          <path d="M0 -17.8C2.4 -13 2.4 -5.8 0 -1C-2.4 -5.8 -2.4 -13 0 -17.8Z" fill="#009F97" />
        </g>
        <g transform="rotate(38)">
          <path d="M0 -15.2C2.2 -11 2.2 -5 0 -1C-2.2 -5 -2.2 -11 0 -15.2Z" fill="#7FD5B8" />
        </g>
      </g>
      <path
        d="M9.5 27.8C14.8 26.2 19.8 27.8 24 31.2C28.2 27.8 33.2 26.2 38.5 27.8V36.8C33.2 35.2 28.2 36.5 24 39.8C19.8 36.5 14.8 35.2 9.5 36.8V27.8Z"
        fill="#FFFFFF"
      />
      <path d="M24 31.2V39.8" stroke="#063B27" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
