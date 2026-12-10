import React from 'react';
import { cn } from '@juanarenas31/metrik-ui';

export interface SigedLogoProps {
  className?: string;
  title?: string;
}

/**
 * Isotipo oficial de SIGED — Sistema de Gestión Editorial de Libros y Revistas Científicas
 * Departamento de Publicaciones · Universidad Simón Bolívar.
 * Geometría: Portal E-Book / Tablet Editorial (#009F97) + Libro/Revista Abierta (#FFFFFF y #7FD5B8)
 * + Píxeles de Ciencia Abierta y Publicación 100% Digital sobre escudo verde institucional (#063B27).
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
      <path
        d="M11.4 21.6H10.6C9.38 21.6 8.4 22.58 8.4 23.8V35.6C8.4 37.04 9.56 38.2 11.0 38.2H37.0C38.44 38.2 39.6 37.04 39.6 35.6V23.8C39.6 22.58 38.62 21.6 37.4 21.6H36.6V24.2H36.8V34.4C36.8 34.84 36.44 35.2 36.0 35.2H26.6C26.1 35.95 25.25 36.35 24.0 36.35C22.75 36.35 21.9 35.95 21.4 35.2H12.0C11.56 35.2 11.2 34.84 11.2 34.4V24.2H11.4V21.6Z"
        fill="#009F97"
      />
      <path
        d="M12.8 19.6C13.3 19.5 13.8 19.45 14.3 19.4V31.3C17.4 31.4 20.1 32.3 22.3 33.9C19.5 33.1 16.2 32.9 12.8 33.4V19.6Z"
        fill="#FFFFFF"
      />
      <path
        d="M35.2 19.6C34.7 19.5 34.2 19.45 33.7 19.4V31.3C30.6 31.4 27.9 32.3 25.7 33.9C28.5 33.1 31.8 32.9 35.2 33.4V19.6Z"
        fill="#FFFFFF"
      />
      <path
        d="M15.7 16.2C18.9 16.3 21.4 17.6 23.1 19.8V33.0C21.3 31.0 18.8 29.9 15.7 29.8V16.2Z"
        fill="#FFFFFF"
      />
      <path
        d="M32.3 14.8C29.1 15.1 26.6 17.0 24.9 19.8V33.0C26.7 30.7 29.2 29.3 32.3 29.0V14.8Z"
        fill="#7FD5B8"
      />
      <rect x="31.6" y="10.4" width="2.7" height="2.7" rx="0.45" fill="#7FD5B8" />
      <rect x="34.9" y="13.8" width="2.8" height="2.8" rx="0.45" fill="#FFFFFF" />
      <rect x="35.9" y="9.0" width="2.1" height="2.1" rx="0.4" fill="#7FD5B8" />
    </svg>
  );
}
