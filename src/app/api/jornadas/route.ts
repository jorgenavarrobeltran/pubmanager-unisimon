import { NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import {
  buildRelationalLookupMaps,
  cleanDigits,
  fetchAllPgRows,
  getRelationalAdminClient,
} from '@/lib/docentesRelationalEngine';
import { normalizeUnisimonFaculty } from '@/lib/unisimonFaculties';

const BUCKET = 'jornadas_files';
const EDIT_ROLES = new Set(['admin', 'editor_libros', 'editor_revista', 'asistente']);

export async function GET() {
  const serverSupabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await serverSupabase.auth.getUser();
  if (!user) {
    return Response.json({ error: 'No autenticado' }, { status: 401 });
  }

  const admin = getRelationalAdminClient();
  const [editionRows, partRows] = await Promise.all([
    fetchAllPgRows<any>(admin, 'jornada_editions', '*', { column: 'edition_number', ascending: false }),
    fetchAllPgRows<any>(admin, 'jornada_participants', '*', { column: 'nombre', ascending: true }),
  ]);

  const partsByEdition = new Map<string, any[]>();
  for (const p of partRows) {
    const base = p.payload && typeof p.payload === 'object' ? p.payload : {};
    const hydrated = {
      ...base,
      id: p.id,
      documento: p.documento || base.documento || '',
      nombre: p.nombre || base.nombre,
      correo: p.correo || base.correo || '',
      rol: p.rol || base.rol || 'Profesor',
      sede: p.sede || base.sede || 'Barranquilla',
      facultad: p.facultad || base.facultad || 'Ciencias de la Salud',
      grupo: p.grupo || base.grupo || 'Sin grupo adscrito',
      asistenciaDia1: Boolean(p.asistencia_dia1),
      asistenciaDia2: Boolean(p.asistencia_dia2),
      evaluacionCompletada: Boolean(p.evaluacion_completada),
      puntajeEvaluacion: p.puntaje_evaluacion != null ? Number(p.puntaje_evaluacion) : null,
      horasAcumuladas: Number(p.horas_acumuladas || 0),
      cumpleCertificacion: Boolean(p.cumple_certificacion),
    };
    if (!partsByEdition.has(p.edition_id)) partsByEdition.set(p.edition_id, []);
    partsByEdition.get(p.edition_id)!.push(hydrated);
  }

  let latestUpdated = new Date(0).toISOString();
  const editions = editionRows.map((ed) => {
    if (ed.updated_at && ed.updated_at > latestUpdated) latestUpdated = ed.updated_at;
    const meta = ed.metadata && typeof ed.metadata === 'object' ? ed.metadata : {};
    return {
      ...meta,
      id: ed.id,
      editionNumber: ed.edition_number,
      editionLabel: ed.edition_label,
      year: ed.year,
      title: ed.title,
      status: ed.status,
      totalHours: Number(ed.total_hours || 9),
      minHoursRequired: Number(ed.min_hours_required || 6),
      posterUrl: ed.poster_url || meta.posterUrl || null,
      agendaPdfUrl: ed.agenda_pdf_url || meta.agendaPdfUrl || null,
      summaryCounts: ed.summary_counts || meta.summaryCounts || {},
      sessions: Array.isArray(ed.sessions) ? ed.sessions : [],
      surveyMetrics: Array.isArray(ed.survey_metrics) ? ed.survey_metrics : [],
      topicClusters: Array.isArray(ed.topic_clusters) ? ed.topic_clusters : [],
      participants: partsByEdition.get(ed.id) || [],
    };
  });

  return Response.json({
    updatedAt: latestUpdated > '1971' ? latestUpdated : new Date().toISOString(),
    source: 'postgresql',
    editions,
  });
}

export async function POST(request: NextRequest) {
  const serverSupabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await serverSupabase.auth.getUser();
  if (!user) {
    return Response.json({ error: 'No autenticado' }, { status: 401 });
  }

  const admin = getRelationalAdminClient();
  const { data: profile } = await admin
    .from('user_profiles')
    .select('role, active')
    .eq('id', user.id)
    .single();

  const effectiveRole = (user.user_metadata?.app_role as string) || profile?.role || '';
  if (!profile || profile.active === false || !EDIT_ROLES.has(effectiveRole)) {
    return Response.json({ error: 'Tu perfil tiene acceso de solo lectura en este módulo.' }, { status: 403 });
  }

  const contentType = request.headers.get('content-type') || '';

  // Case A: Multipart file upload (Poster PNG/JPG or Agenda PDF for an edition)
  if (contentType.includes('multipart/form-data')) {
    const form = await request.formData();
    const editionId = String(form.get('edition_id') || 'general');
    const kind = String(form.get('kind') || 'asset');
    const file = form.get('file');

    if (!file || !(file instanceof File)) {
      return Response.json({ error: 'Archivo inválido' }, { status: 400 });
    }

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `assets/${editionId}/${kind}_${Date.now()}_${safeName}`;
    const buf = Buffer.from(await file.arrayBuffer());

    const { error: upErr } = await admin.storage.from(BUCKET).upload(storagePath, buf, {
      contentType: file.type || 'application/octet-stream',
      upsert: true,
    });

    if (upErr) {
      return Response.json({ error: upErr.message }, { status: 500 });
    }

    const { data: pub } = admin.storage.from(BUCKET).getPublicUrl(storagePath);
    return Response.json({ ok: true, url: pub.publicUrl });
  }

  // Case B: Relational PostgreSQL persistence for editions + participants
  const body = await request.json();
  if (!body || !Array.isArray(body.editions)) {
    return Response.json({ error: 'Estructura de ediciones inválida' }, { status: 400 });
  }

  const maps = await buildRelationalLookupMaps(admin);
  const nowIso = new Date().toISOString();

  for (const ed of body.editions) {
    const {
      participants = [],
      sessions = [],
      surveyMetrics = [],
      topicClusters = [],
      summaryCounts = {},
      ...edMeta
    } = ed;

    const { error: edErr } = await admin.from('jornada_editions').upsert(
      {
        id: ed.id,
        edition_number: Number(ed.editionNumber || 1),
        edition_label: ed.editionLabel || `${ed.editionNumber || 1}.ª Edición`,
        year: Number(ed.year || new Date().getFullYear()),
        title: ed.title || 'Jornada Institucional',
        status: ed.status || 'En planeación',
        total_hours: Number(ed.totalHours || 9),
        min_hours_required: Number(ed.minHoursRequired || 6),
        summary_counts: summaryCounts,
        sessions,
        survey_metrics: surveyMetrics,
        topic_clusters: topicClusters,
        poster_url: ed.posterUrl || null,
        agenda_pdf_url: ed.agendaPdfUrl || null,
        metadata: edMeta,
        updated_by: user.email || 'system',
        updated_at: nowIso,
      },
      { onConflict: 'id' }
    );
    if (edErr) {
      return Response.json({ error: edErr.message }, { status: 500 });
    }

    const existingParts = await fetchAllPgRows<any>(admin, 'jornada_participants', 'id, edition_id');
    const currentEdIds = existingParts.filter((r) => r.edition_id === ed.id).map((r) => r.id);
    const incomingIds = new Set(participants.map((p: any, idx: number) => String(p.id || `${ed.id}-p-${idx + 1}`)));
    const removedIds = currentEdIds.filter((id) => !incomingIds.has(id));
    if (removedIds.length > 0) {
      await admin.from('jornada_participants').delete().in('id', removedIds);
    }

    const partRows = participants.map((p: any, idx: number) => {
      const resMatch = maps.findResearcher({
        cedula: p.documento || p.docente_id,
        email: p.correo,
        name: p.nombre,
      });
      const defaultFallback = String(p.rol || '').toLowerCase().includes('admin')
        ? 'Vicerrectoría de Investigación, Extensión e Innovación'
        : resMatch?.faculty || 'Ciencias de la Salud';
      const canonFac = normalizeUnisimonFaculty(p.facultad, '', {
        allowTransversal: true,
        fallback: defaultFallback,
      });
      const facId = maps.facultyNameToId.get(canonFac) || null;
      const cleanPayload = { ...p, facultad: canonFac };

      return {
        id: String(p.id || `${ed.id}-p-${idx + 1}`),
        edition_id: ed.id,
        researcher_id: resMatch?.id || null,
        faculty_id: facId,
        documento: cleanDigits(p.documento) || p.documento || null,
        nombre: p.nombre || 'Participante',
        correo: p.correo || null,
        rol: p.rol || null,
        sede: p.sede || 'Barranquilla',
        facultad: canonFac,
        grupo: p.grupo || null,
        asistencia_dia1: Boolean(p.asistenciaDia1),
        asistencia_dia2: Boolean(p.asistenciaDia2),
        evaluacion_completada: Boolean(p.evaluacionCompletada),
        puntaje_evaluacion: p.puntajeEvaluacion != null ? Number(p.puntajeEvaluacion) : null,
        horas_acumuladas: Number(p.horasAcumuladas || 0),
        cumple_certificacion: Boolean(p.cumpleCertificacion),
        payload: cleanPayload,
      };
    });

    for (let i = 0; i < partRows.length; i += 200) {
      const { error: pErr } = await admin
        .from('jornada_participants')
        .upsert(partRows.slice(i, i + 200), { onConflict: 'id' });
      if (pErr) {
        return Response.json({ error: pErr.message }, { status: 500 });
      }
    }
  }

  return Response.json({ ok: true });
}
