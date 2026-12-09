import { createHash } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  buildCanonicalPolicyPlainText,
  CURRENT_PRIVACY_POLICY_VERSION,
  isPrivacyPilotAdminEmail,
  resolvePrivacyConsentScope,
} from '@/lib/privacyPolicyMaster';
import { resolveServerCaller } from '@/lib/serverCallerAuth';

const PRIVATE_NO_STORE_HEADERS = {
  'Cache-Control': 'private, no-store, no-cache, must-revalidate',
  Pragma: 'no-cache',
  'X-Content-Type-Options': 'nosniff',
};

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

export async function GET() {
  try {
    const caller = await resolveServerCaller();
    if (!caller) {
      return NextResponse.json(
        { error: 'No autenticado' },
        { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    const { data: latestConsent } = await caller.admin
      .from('data_privacy_consents')
      .select(
        'id, consent_scope, policy_version, policy_sha256, ip_address, accepted_at'
      )
      .eq('user_id', caller.user.id)
      .order('accepted_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    return NextResponse.json(
      {
        currentPolicyVersion: CURRENT_PRIVACY_POLICY_VERSION,
        acceptedPolicyVersion:
          (caller.profile?.privacy_policy_version as string | null) || null,
        acceptedAt:
          (caller.profile?.privacy_accepted_at as string | null) || null,
        latestConsent: latestConsent || null,
      },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error('[GET /api/privacy-consent]', err);
    return NextResponse.json(
      { error: 'Error consultando constancia de Habeas Data' },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const caller = await resolveServerCaller();
    if (!caller) {
      return NextResponse.json(
        { error: 'No autenticado' },
        { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }
    if (!caller.active) {
      return NextResponse.json(
        { error: 'Cuenta inactiva' },
        { status: 403, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    const body = (await req.json().catch(() => ({}))) as {
      action?: string;
      accepted?: boolean;
      policyVersion?: string;
    };

    if (body.action === 'reset_pilot_preview') {
      if (!isPrivacyPilotAdminEmail(caller.email)) {
        return NextResponse.json(
          { error: 'Acción exclusiva del modo piloto de Jefatura.' },
          { status: 403, headers: PRIVATE_NO_STORE_HEADERS }
        );
      }

      const { error: resetErr } = await caller.admin
        .from('user_profiles')
        .update({
          privacy_policy_version: null,
          privacy_accepted_at: null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', caller.user.id);

      if (resetErr) {
        console.error('[POST /api/privacy-consent reset_pilot_preview]', resetErr);
        return NextResponse.json(
          { error: 'No fue posible reactivar la vista piloto.' },
          { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
        );
      }

      return NextResponse.json(
        { ok: true, reset: true },
        { headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    if (body.accepted !== true) {
      return NextResponse.json(
        {
          error:
            'Se requiere conducta inequívoca de aceptación (casilla marcada explícitamente) conforme a la Ley 1581 de 2012.',
        },
        { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    if (body.policyVersion !== CURRENT_PRIVACY_POLICY_VERSION) {
      return NextResponse.json(
        {
          error: `La versión enviada (${body.policyVersion || 'N/A'}) no coincide con la política vigente (${CURRENT_PRIVACY_POLICY_VERSION}).`,
        },
        { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    const consentScope = resolvePrivacyConsentScope(caller.role);
    const canonicalText = buildCanonicalPolicyPlainText(consentScope);
    const policySha256 = createHash('sha256')
      .update(canonicalText, 'utf8')
      .digest('hex');

    const acceptedAt = new Date().toISOString();
    const ipAddress = extractClientIp(req);
    const userAgent = (req.headers.get('user-agent') || '').slice(0, 500) || null;
    const fullName =
      (typeof caller.profile?.full_name === 'string' && caller.profile.full_name.trim()) ||
      (typeof caller.user.user_metadata?.full_name === 'string' &&
        caller.user.user_metadata.full_name.trim()) ||
      null;
    const docId =
      caller.docId ||
      (typeof caller.profile?.doc_id === 'string' ? caller.profile.doc_id : null) ||
      null;

    const { data: insertedRow, error: insertErr } = await caller.admin
      .from('data_privacy_consents')
      .insert({
        user_id: caller.user.id,
        email: caller.email,
        full_name: fullName,
        doc_id: docId,
        role: caller.role,
        consent_scope: consentScope,
        policy_version: CURRENT_PRIVACY_POLICY_VERSION,
        policy_sha256: policySha256,
        ip_address: ipAddress,
        user_agent: userAgent,
        accepted_at: acceptedAt,
      })
      .select('id, accepted_at, policy_version, policy_sha256, consent_scope')
      .single();

    if (insertErr) {
      console.error('[POST /api/privacy-consent insert]', insertErr);
      return NextResponse.json(
        { error: 'No fue posible registrar la constancia auditable de Habeas Data.' },
        { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    const { error: updateErr } = await caller.admin
      .from('user_profiles')
      .update({
        privacy_policy_version: CURRENT_PRIVACY_POLICY_VERSION,
        privacy_accepted_at: acceptedAt,
        updated_at: acceptedAt,
      })
      .eq('id', caller.user.id);

    if (updateErr) {
      console.error('[POST /api/privacy-consent update profile]', updateErr);
      return NextResponse.json(
        { error: 'La constancia se creó, pero falló la actualización del perfil.' },
        { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        consentId: insertedRow.id,
        acceptedAt: insertedRow.accepted_at,
        policyVersion: insertedRow.policy_version,
        policySha256: insertedRow.policy_sha256,
        consentScope: insertedRow.consent_scope,
      },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error('[POST /api/privacy-consent]', err);
    return NextResponse.json(
      { error: 'Error interno registrando autorización de tratamiento de datos.' },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
}
