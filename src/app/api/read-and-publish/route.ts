import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { loadApcCloudStore } from '@/lib/liveDataEngine';
import { lookupJournalInScimago } from '@/lib/scimagoEngine';

function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function matchAgreementByText(agreements: any[], publisherOrJournal: string) {
  const clean = String(publisherOrJournal || '').toLowerCase().trim();
  if (!clean) return null;
  for (const ag of agreements) {
    if (!ag.active) continue;
    const aliases: string[] = [ag.publisher_name, ...(ag.publisher_aliases || [])].map((x: string) =>
      String(x || '').toLowerCase()
    );
    if (aliases.some((al) => al && clean.includes(al))) {
      return ag;
    }
  }
  return null;
}

export async function GET(req: NextRequest) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const admin = getAdminClient();
    const url = new URL(req.url);
    const query = (url.searchParams.get('query') || '').trim();
    const publisherHint = (url.searchParams.get('publisher') || '').trim();

    const { data: agreements } = await admin
      .from('read_and_publish_agreements')
      .select('*')
      .order('discount_pct', { ascending: false });

    const list = agreements || [];

    // Instant check for /solicitar or /apc live verifier
    if (query || publisherHint) {
      let detectedPublisher = publisherHint;
      let detectedJournalTitle = query;
      let scimagoQuartile: string | null = null;
      let openAccess = false;

      if (query.length >= 4) {
        const scMatch = await lookupJournalInScimago({
          issns: [query],
          title: query,
        }).catch(() => null);
        if (scMatch?.record) {
          detectedPublisher = scMatch.record.p || detectedPublisher;
          detectedJournalTitle = scMatch.record.t || detectedJournalTitle;
          scimagoQuartile = scMatch.record.q;
          openAccess = scMatch.record.oa;
        }
      }

      const matched =
        matchAgreementByText(list, detectedPublisher) ||
        matchAgreementByText(list, detectedJournalTitle);

      return NextResponse.json({
        matched: Boolean(matched),
        agreement: matched || null,
        journalInfo: {
          title: detectedJournalTitle || null,
          publisher: detectedPublisher || null,
          quartile: scimagoQuartile,
          isPureOpenAccess: openAccess,
        },
      });
    }

    // Full audit against 2026 APC payments for /apc manager
    const apcStore = await loadApcCloudStore().catch(() => ({ payments: [] }));
    const payments2026 = (apcStore.payments || []).filter((p: any) => Number(p.year) === 2026);

    let coveredCount2026 = 0;
    let coveredAmountCOP2026 = 0;
    const byPublisherAudit = new Map<string, { publisher: string; count: number; cop: number; discountPct: number }>();

    for (const p of payments2026) {
      const targetStr = `${p.beneficiario || ''} ${p.revista || ''}`;
      const ag = matchAgreementByText(list, targetStr);
      if (!ag) continue;
      coveredCount2026++;
      const cop = Number(p.valor_pagado_pesos || 0);
      coveredAmountCOP2026 += cop;
      const cur = byPublisherAudit.get(ag.id) || {
        publisher: ag.publisher_name,
        count: 0,
        cop: 0,
        discountPct: Number(ag.discount_pct || 0),
      };
      cur.count += 1;
      cur.cop += cop;
      byPublisherAudit.set(ag.id, cur);
    }

    return NextResponse.json({
      agreements: list,
      audit2026: {
        totalPayments2026: payments2026.length,
        publisherMatchedCount: coveredCount2026,
        publisherMatchedCOP: coveredAmountCOP2026,
        estimatedHybridSavingsPotentialCOP: Math.round(coveredAmountCOP2026 * 0.35),
        byPublisher: Array.from(byPublisherAudit.values()).sort((a, b) => b.cop - a.cop),
      },
    });
  } catch (err: any) {
    console.error('[GET /api/read-and-publish] Error:', err);
    return NextResponse.json({ error: err?.message || 'Error consultando convenios Read & Publish' }, { status: 500 });
  }
}

import { resolveServerCaller } from '@/lib/serverCallerAuth';

export async function POST(req: NextRequest) {
  try {
    const caller = await resolveServerCaller();
    if (!caller) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const admin = caller.admin;
    const role = caller.role;
    if (role !== 'admin' && role !== 'coord_proyectos') {
      return NextResponse.json({ error: 'Sin permisos para modificar convenios Read & Publish.' }, { status: 403 });
    }

    const body = await req.json();
    if (body.action === 'toggle_agreement' && body.id) {
      const { error } = await admin
        .from('read_and_publish_agreements')
        .update({ active: Boolean(body.active), updated_at: new Date().toISOString() })
        .eq('id', body.id);
      if (error) throw error;
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'Acción no válida' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Error actualizando convenio' }, { status: 500 });
  }
}
