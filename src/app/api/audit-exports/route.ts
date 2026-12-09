import { NextRequest, NextResponse } from 'next/server';
import {
  CURRENT_PRIVACY_POLICY_VERSION,
  isPrivacyPilotAdminEmail,
} from '@/lib/privacyPolicyMaster';
import { resolveServerCaller } from '@/lib/serverCallerAuth';

const PRIVATE_NO_STORE_HEADERS = {
  'Cache-Control': 'private, no-store, no-cache, must-revalidate',
  Pragma: 'no-cache',
  'X-Content-Type-Options': 'nosniff',
};

const ALLOWED_FORMATS = new Set(['xlsx', 'csv', 'pdf', 'docx', 'xml']);

function extractClientIp(req: NextRequest): string | null {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first.slice(0, 120);
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp.slice(0, 120);
  return null;
}

export async function POST(req: NextRequest) {
  try {
    const caller = await resolveServerCaller();
    if (!caller) {
      return NextResponse.json(
        { error: 'No autenticado' },
        { status: 401, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }
    if (!caller.active) {
      return NextResponse.json(
        { error: 'Cuenta inactiva' },
        { status: 403, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    const body = (await req.json().catch(() => ({}))) as {
      moduleKey?: unknown;
      fileName?: unknown;
      rowCount?: unknown;
      exportFormat?: unknown;
      filterSummary?: unknown;
    };

    const moduleKey =
      typeof body.moduleKey === 'string'
        ? body.moduleKey.trim().slice(0, 80)
        : '';
    const fileName =
      typeof body.fileName === 'string'
        ? body.fileName.trim().slice(0, 260)
        : '';

    if (!moduleKey || !fileName) {
      return NextResponse.json(
        { error: 'Los campos moduleKey y fileName son obligatorios.' },
        { status: 400, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    const rawFormat =
      typeof body.exportFormat === 'string'
        ? body.exportFormat.trim().toLowerCase()
        : 'xlsx';
    const exportFormat = ALLOWED_FORMATS.has(rawFormat) ? rawFormat : 'xlsx';

    const parsedRowCount = Number(body.rowCount);
    const rowCount = Number.isFinite(parsedRowCount)
      ? Math.max(0, Math.trunc(parsedRowCount))
      : 0;

    const filterSummary =
      typeof body.filterSummary === 'string' && body.filterSummary.trim()
        ? body.filterSummary.trim().slice(0, 600)
        : null;

    const ipAddress = extractClientIp(req);
    const userAgent =
      (req.headers.get('user-agent') || '').trim().slice(0, 500) || null;
    const fullName =
      typeof caller.profile?.full_name === 'string' &&
      caller.profile.full_name.trim()
        ? caller.profile.full_name.trim()
        : typeof caller.user.user_metadata?.full_name === 'string' &&
            caller.user.user_metadata.full_name.trim()
          ? caller.user.user_metadata.full_name.trim()
          : null;
    const docId =
      caller.docId ||
      (typeof caller.profile?.doc_id === 'string' &&
      caller.profile.doc_id.trim()
        ? caller.profile.doc_id.trim()
        : null);

    const { error: insertErr } = await caller.admin
      .from('audit_export_logs')
      .insert({
        user_id: caller.user.id,
        email: caller.email,
        full_name: fullName,
        doc_id: docId,
        role: caller.role,
        module_key: moduleKey,
        export_format: exportFormat,
        file_name: fileName,
        row_count: rowCount,
        filter_summary: filterSummary,
        ip_address: ipAddress,
        user_agent: userAgent,
        exported_at: new Date().toISOString(),
      });

    if (insertErr) {
      console.error('[POST /api/audit-exports insert]', insertErr);
      return NextResponse.json(
        { error: 'No fue posible registrar el evento de exportación.' },
        { status: 500, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    return NextResponse.json(
      { ok: true },
      { headers: PRIVATE_NO_STORE_HEADERS },
    );
  } catch (err) {
    console.error('[POST /api/audit-exports]', err);
    return NextResponse.json(
      { error: 'Error interno al auditar la descarga.' },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }
}

export async function GET() {
  try {
    const caller = await resolveServerCaller();
    if (!caller) {
      return NextResponse.json(
        { error: 'No autenticado' },
        { status: 401, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    if (
      !caller.active ||
      caller.role !== 'admin' ||
      !isPrivacyPilotAdminEmail(caller.email)
    ) {
      return NextResponse.json(
        {
          error:
            'Acceso restringido exclusivamente al custodio de Jefatura de Publicaciones.',
        },
        { status: 403, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    const [
      consentsRes,
      exportsRes,
      acceptedProfilesRes,
      confidentialityCountRes,
      researcherCountRes,
    ] = await Promise.all([
      caller.admin
        .from('data_privacy_consents')
        .select(
          'id, user_id, email, full_name, doc_id, role, consent_scope, policy_version, policy_sha256, ip_address, user_agent, accepted_at',
          { count: 'exact' },
        )
        .order('accepted_at', { ascending: false })
        .limit(500),
      caller.admin
        .from('audit_export_logs')
        .select(
          'id, user_id, email, full_name, doc_id, role, module_key, export_format, file_name, row_count, filter_summary, ip_address, user_agent, exported_at',
          { count: 'exact' },
        )
        .order('exported_at', { ascending: false })
        .limit(500),
      caller.admin
        .from('user_profiles')
        .select('id', { count: 'exact', head: true })
        .eq('privacy_policy_version', CURRENT_PRIVACY_POLICY_VERSION),
      caller.admin
        .from('data_privacy_consents')
        .select('id', { count: 'exact', head: true })
        .eq('policy_version', CURRENT_PRIVACY_POLICY_VERSION)
        .eq('consent_scope', 'titular_y_encargado_confidencialidad'),
      caller.admin
        .from('data_privacy_consents')
        .select('id', { count: 'exact', head: true })
        .eq('policy_version', CURRENT_PRIVACY_POLICY_VERSION)
        .eq('consent_scope', 'titular_docente'),
    ]);

    if (consentsRes.error) {
      console.error('[GET /api/audit-exports consents]', consentsRes.error);
    }
    if (exportsRes.error) {
      console.error('[GET /api/audit-exports exports]', exportsRes.error);
    }

    const privacyConsents = consentsRes.data ?? [];
    const exportLogs = exportsRes.data ?? [];

    let totalExportedRows = 0;
    const exporterEmails = new Set<string>();
    for (const item of exportLogs) {
      totalExportedRows += Number(item.row_count ?? 0);
      if (typeof item.email === 'string' && item.email.trim()) {
        exporterEmails.add(item.email.toLowerCase().trim());
      }
    }

    return NextResponse.json(
      {
        summary: {
          policyVersion: CURRENT_PRIVACY_POLICY_VERSION,
          acceptedProfilesCount: acceptedProfilesRes.count ?? 0,
          totalConsentsCount: consentsRes.count ?? privacyConsents.length,
          confidentialityConsentsCount: confidentialityCountRes.count ?? 0,
          researcherConsentsCount: researcherCountRes.count ?? 0,
          totalExportsCount: exportsRes.count ?? exportLogs.length,
          totalExportedRows,
          uniqueExportersCount: exporterEmails.size,
          generatedAt: new Date().toISOString(),
        },
        privacyConsents,
        exportLogs,
      },
      { headers: PRIVATE_NO_STORE_HEADERS },
    );
  } catch (err) {
    console.error('[GET /api/audit-exports]', err);
    return NextResponse.json(
      { error: 'Error consultando la bóveda de evidencias legales.' },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }
}
