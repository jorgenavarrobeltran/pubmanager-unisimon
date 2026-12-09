import { NextRequest, NextResponse } from 'next/server';
import { resolveServerCaller } from '@/lib/serverCallerAuth';
import { evaluateJournalLossShield } from '@/lib/journalLossShield';

const NO_STORE_HEADERS = {
  'Cache-Control': 'private, no-store',
};

export async function GET(req: NextRequest) {
  try {
    const caller = await resolveServerCaller();
    if (!caller) {
      return NextResponse.json(
        { error: 'No autenticado' },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    const searchParams = req.nextUrl.searchParams;
    const issn = (searchParams.get('issn') || '').trim();
    const journal = (searchParams.get('journal') || '').trim();
    const journalUrl = (searchParams.get('url') || '').trim();
    const faculty =
      (searchParams.get('faculty') || '').trim() ||
      caller.canonicalFaculty ||
      null;
    const service = (searchParams.get('service') || 'apc').trim();

    const verdict = await evaluateJournalLossShield({
      issn: issn || null,
      journalName: journal || null,
      journalUrl: journalUrl || null,
      faculty,
      service,
    });

    return NextResponse.json(verdict, { headers: NO_STORE_HEADERS });
  } catch (err: unknown) {
    const message =
      err instanceof Error
        ? err.message
        : 'Error evaluando el Escudo Preventivo Anti-Pérdida';
    console.error('[GET /api/journal-shield] Error:', err);
    return NextResponse.json(
      { error: message },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
