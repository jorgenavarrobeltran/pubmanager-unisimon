import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getArticlesServiceClient } from '@/lib/articlesCloudStore';
import {
  ALL_METRIK_API_SCOPES,
  generatePlaintextMetrikApiKey,
  METRIK_TO_SIGED_RECOMMENDED_APIS,
  queryMetrikResearchersQualityDiff,
  type MetrikApiScope,
} from '@/lib/metrikInteropEngine';

async function requireAdminSession(allowExecutiveRead = false) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const role = user.user_metadata?.app_role;
  const mail = user.email?.toLowerCase();
  const isAdmin =
    role === 'admin' ||
    mail === 'jorge.navarro@unisimon.edu.co' ||
    (allowExecutiveRead && (role === 'vicerrector' || mail === 'luis.ortizo@unisimon.edu.co'));
  return isAdmin ? user : null;
}

export async function GET() {
  const user = await requireAdminSession(true);
  if (!user) {
    return NextResponse.json({ error: 'Acceso restringido a Jefatura / Administración.' }, { status: 403 });
  }

  const admin = getArticlesServiceClient();
  const [keysRes, logsRes, batchesRes, qualitySnap] = await Promise.all([
    admin
      .from('external_api_keys')
      .select('id, label, partner_name, key_prefix, scopes, rate_limit_per_minute, active, expires_at, last_used_at, total_calls, created_by_email, revoked_at, created_at')
      .order('created_at', { ascending: false })
      .limit(30),
    admin
      .from('external_api_audit_logs')
      .select('id, partner_name, method, endpoint, query_summary, status_code, records_count, duration_ms, created_at')
      .order('created_at', { ascending: false })
      .limit(40),
    admin
      .from('metrik_inbound_sync_batches')
      .select('id, partner_name, dataset_kind, dry_run, received_count, applied_count, skipped_count, diff_summary, created_at')
      .order('created_at', { ascending: false })
      .limit(20),
    queryMetrikResearchersQualityDiff(admin, { limit: 1, offset: 0 }),
  ]);

  return NextResponse.json({
    ok: true,
    keys: keysRes.data || [],
    auditLogs: logsRes.data || [],
    inboundBatches: batchesRes.data || [],
    completenessSummary: qualitySnap.completeness_summary,
    recommendedInboundApis: METRIK_TO_SIGED_RECOMMENDED_APIS,
  });
}

export async function POST(req: NextRequest) {
  const user = await requireAdminSession();
  if (!user) {
    return NextResponse.json({ error: 'Acceso restringido a Jefatura / Administración.' }, { status: 403 });
  }

  const body = (await req.json()) as {
    label?: string;
    partnerName?: string;
    scopes?: string[];
    rateLimitPerMinute?: number;
    expiresInDays?: number | null;
  };

  const label = String(body?.label || 'Conector Oficial Producción Metri-K').trim();
  const partnerName = String(body?.partnerName || 'Metri-K Unisimón').trim();
  const requestedScopes = Array.isArray(body?.scopes)
    ? (body.scopes.filter((s): s is MetrikApiScope => ALL_METRIK_API_SCOPES.includes(s as MetrikApiScope)))
    : ALL_METRIK_API_SCOPES;
  const scopes = requestedScopes.length > 0 ? requestedScopes : ALL_METRIK_API_SCOPES;
  const rateLimit = Math.min(600, Math.max(20, Number(body?.rateLimitPerMinute || 120)));
  const expiresAt =
    body?.expiresInDays && Number(body.expiresInDays) > 0
      ? new Date(Date.now() + Number(body.expiresInDays) * 86_400_000).toISOString()
      : null;

  const { plaintextKey, keyPrefix, keyHash } = generatePlaintextMetrikApiKey();
  const admin = getArticlesServiceClient();

  const { data: created, error } = await admin
    .from('external_api_keys')
    .insert({
      label,
      partner_name: partnerName,
      key_prefix: keyPrefix,
      key_hash: keyHash,
      scopes,
      rate_limit_per_minute: rateLimit,
      active: true,
      expires_at: expiresAt,
      created_by_email: user.email || null,
    })
    .select('id, label, partner_name, key_prefix, scopes, rate_limit_per_minute, active, expires_at, created_at')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    plaintextKey,
    keyRecord: created,
  });
}

export async function DELETE(req: NextRequest) {
  const user = await requireAdminSession();
  if (!user) {
    return NextResponse.json({ error: 'Acceso restringido a Jefatura / Administración.' }, { status: 403 });
  }

  const id = req.nextUrl.searchParams.get('id')?.trim();
  if (!id) {
    return NextResponse.json({ error: 'ID de llave requerido.' }, { status: 400 });
  }

  const admin = getArticlesServiceClient();
  const { error } = await admin
    .from('external_api_keys')
    .update({ active: false, revoked_at: new Date().toISOString() })
    .eq('id', id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
