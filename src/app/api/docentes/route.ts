import { NextRequest, NextResponse } from 'next/server';
import { loadDocentes360FromPg, loadDocentesCompactFromPg } from '@/lib/docentesRelationalEngine';
import { canViewProfessorFinancialInvestment } from '@/lib/roleAccessMatrix';
import { resolveServerCaller } from '@/lib/serverCallerAuth';

const COMPACT_ALLOWED_ROLES = new Set([
  'admin',
  'vicerrector',
  'director',
  'directora_metrik',
  'coord_proyectos',
  'gestor_firmas',
  'dir_biblioteca',
  'gestor_mentoria',
  'editor_libros',
  'editor_revista',
  'admin_ojs',
  'asistente',
  'apoyo_metrik',
]);

export async function GET(req: NextRequest) {
  try {
    const caller = await resolveServerCaller();
    if (!caller) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }
    if (!caller.active) {
      return NextResponse.json({ error: 'Cuenta inactiva' }, { status: 403 });
    }

    const url = new URL(req.url);
    if (url.searchParams.get('compact') === '1') {
      if (
        !canViewProfessorFinancialInvestment(caller.role) &&
        !COMPACT_ALLOWED_ROLES.has(caller.role)
      ) {
        return NextResponse.json(
          { error: 'Sin permisos para consultar el directorio interno de investigadores.' },
          { status: 403 }
        );
      }
      const compact = await loadDocentesCompactFromPg();
      return NextResponse.json({
        updatedAt: new Date().toISOString(),
        source: 'postgresql_compact',
        totalDocentes: compact.length,
        docentes: compact,
      });
    }

    if (!canViewProfessorFinancialInvestment(caller.role)) {
      return NextResponse.json(
        { error: 'Acceso a Docentes 360° (Gastos) restringido exclusivamente a Vicerrectoría, Dirección de Investigación, Coordinación de Proyectos y Jefatura de Publicaciones.' },
        { status: 403 }
      );
    }

    const full = await loadDocentes360FromPg();
    return NextResponse.json(full);
  } catch (err: any) {
    console.error('[GET /api/docentes] Error PostgreSQL:', err);
    return NextResponse.json(
      { error: err?.message || 'Error cargando directorio relacional de docentes' },
      { status: 500 }
    );
  }
}
