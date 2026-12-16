import { NextRequest, NextResponse } from 'next/server';
import { resolveServerCaller } from '@/lib/serverCallerAuth';
import { fetchAllPgRows } from '@/lib/docentesRelationalEngine';
import { invalidateServerCache } from '@/lib/fastModuleCache';
import { syncOfficialSuperfinancieraTrm } from '@/lib/trmEngine';

function canonPo(raw?: string | null): string {
  if (!raw) return '';
  const cleaned = String(raw).trim().toUpperCase();
  if (!cleaned || cleaned === 'N/A' || cleaned === 'NA' || cleaned === 'PENDIENTE' || cleaned === '-') return '';
  const digits = cleaned.replace(/\D/g, '');
  if (digits.length >= 3) return String(parseInt(digits, 10));
  return cleaned;
}

function isApcCancelled(status?: string | null): boolean {
  const s = String(status || '').toUpperCase();
  return (
    s.includes('NO AVALAD') ||
    s.includes('NO APROBAD') ||
    s.includes('ANULAD') ||
    s.includes('NO PROCEDER') ||
    s === 'DEVUELTA' ||
    s === 'REVISAR'
  );
}

function classifyPoLine(desc: string, accCode: string, accName: string, provider: string): 'APC' | 'ENAGO' | 'LIBROS' | 'REVISTAS' | 'OTROS' {
  const txt = `${desc} ${accName} ${provider}`.toLowerCase();
  if (txt.includes('crimson') || txt.includes('enago') || txt.includes('traduccion') || txt.includes('traducción')) {
    return 'ENAGO';
  }
  if (
    accCode === '52111901' ||
    txt.includes('mdpi') ||
    txt.includes('frontiers') ||
    txt.includes('springer') ||
    txt.includes('elsevier') ||
    txt.includes('wiley') ||
    txt.includes('taylor') ||
    txt.includes('sage') ||
    txt.includes('ieee') ||
    txt.includes('f1000') ||
    txt.includes('publicacion de articulo') ||
    txt.includes('publicación de articulo') ||
    txt.includes('apc')
  ) {
    return 'APC';
  }
  if (txt.includes('libro') || txt.includes('impres') || txt.includes('isbn') || txt.includes('diagramacion') || txt.includes('diagramación')) {
    return 'LIBROS';
  }
  if (txt.includes('revista') || txt.includes('ojs') || txt.includes('psicogente') || txt.includes('desarrollo gerencial')) {
    return 'REVISTAS';
  }
  return 'OTROS';
}

export async function GET(req: NextRequest) {
  try {
    const caller = await resolveServerCaller();
    if (!caller) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }
    if (!['admin', 'vicerrector', 'director', 'coord_proyectos'].includes(caller.role)) {
      return NextResponse.json({ error: 'Sin acceso al motor financiero.' }, { status: 403 });
    }

    const url = new URL(req.url);
    const onlyTrm = url.searchParams.get('onlyTrm') === '1';
    const forceTrm = url.searchParams.get('forceTrm') === '1';

    const trm = await syncOfficialSuperfinancieraTrm(caller.admin, forceTrm);
    if (onlyTrm) {
      return NextResponse.json({ trm });
    }

    const [poRows, apcRows, bookRows, depositRows, manualLinks] = await Promise.all([
      fetchAllPgRows<any>(
        caller.admin,
        'finance_purchase_orders',
        'id, po_number, po_date, year, provider_nit, provider_name, account_code, account_name, order_description, amount, status, payload'
      ),
      fetchAllPgRows<any>(
        caller.admin,
        'apc_payments',
        'id, year, investigador, facultad, articulo, revista, beneficiario, moneda, monto_divisa, valor_pagado_pesos, valor_retenido_pesos, es_proyectado, estado_final, fecha_pago, orden_compra'
      ),
      fetchAllPgRows<any>(
        caller.admin,
        'books',
        'id, code, title, editorial, purchase_order_number, estimated_cost, final_cost, year_published, current_stage'
      ),
      fetchAllPgRows<any>(
        caller.admin,
        'translation_deposits',
        'id, deposit_date, amount_usd, received_usd, notes'
      ),
      fetchAllPgRows<any>(
        caller.admin,
        'finance_po_reconciliations',
        'po_number, linked_module, linked_entity_id, linked_entity_label, match_mode, reconciled_amount_cop, notes, verified_by, updated_at'
      ),
    ]);

    // 1. Consolidar Órdenes de Compra únicas en DataWave (agrupando líneas por po_number)
    const poMap = new Map<
      string,
      {
        poNumber: string;
        canonKey: string;
        date: string;
        year: number;
        providerName: string;
        providerNit: string;
        accountCode: string;
        accountName: string;
        description: string;
        status: string;
        lineType: 'APC' | 'ENAGO' | 'LIBROS' | 'REVISTAS' | 'OTROS';
        totalAmountCop: number;
        linesCount: number;
      }
    >();

    for (const r of poRows) {
      const poNum = String(r.po_number || '').trim();
      if (!poNum) continue;
      const key = canonPo(poNum) || poNum;
      const amt = Number(r.amount || 0);
      const lineType = classifyPoLine(
        r.order_description || r.payload?.productName || '',
        r.account_code || '',
        r.account_name || '',
        r.provider_name || ''
      );

      const cur = poMap.get(key);
      if (!cur) {
        poMap.set(key, {
          poNumber: poNum,
          canonKey: key,
          date: r.po_date || '',
          year: Number(r.year || 2026),
          providerName: r.provider_name || 'Proveedor no especificado',
          providerNit: r.provider_nit || '',
          accountCode: r.account_code || '',
          accountName: r.account_name || '',
          description: r.order_description || r.payload?.productName || '',
          status: r.status || r.payload?.orderStatus || 'Activa',
          lineType,
          totalAmountCop: amt,
          linesCount: 1,
        });
      } else {
        cur.totalAmountCop += amt;
        cur.linesCount += 1;
        if (cur.lineType === 'OTROS' && lineType !== 'OTROS') cur.lineType = lineType;
      }
    }

    const activeApc = apcRows.filter((a) => !isApcCancelled(a.estado_final));
    const manualByCanon = new Map<string, any>();
    for (const m of manualLinks) {
      manualByCanon.set(canonPo(m.po_number) || m.po_number, m);
    }

    // Índices por OC en módulos operativos
    const apcByCanonPo = new Map<string, any[]>();
    for (const a of activeApc) {
      const k = canonPo(a.orden_compra);
      if (!k) continue;
      const list = apcByCanonPo.get(k) || [];
      list.push(a);
      apcByCanonPo.set(k, list);
    }

    const booksByCanonPo = new Map<string, any[]>();
    for (const b of bookRows) {
      const k = canonPo(b.purchase_order_number);
      if (!k) continue;
      const list = booksByCanonPo.get(k) || [];
      list.push(b);
      booksByCanonPo.set(k, list);
    }

    const conciliadas: any[] = [];
    const ocSinExpediente: any[] = [];
    const diferenciasCambiarias: any[] = [];
    const matchedApcIds = new Set<string>();
    const matchedBookIds = new Set<string>();

    for (const po of poMap.values()) {
      const manual = manualByCanon.get(po.canonKey);
      const apcMatches = apcByCanonPo.get(po.canonKey) || [];
      const bookMatches = booksByCanonPo.get(po.canonKey) || [];

      if (manual) {
        let modAmount = Number(manual.reconciled_amount_cop || po.totalAmountCop);
        if (manual.linked_module === 'apc') {
          const found = activeApc.find((x) => x.id === manual.linked_entity_id);
          if (found) {
            matchedApcIds.add(found.id);
            modAmount = Number(found.valor_pagado_pesos || 0) + Number(found.valor_retenido_pesos || 0);
          }
        } else if (manual.linked_module === 'books') {
          const found = bookRows.find((x) => x.id === manual.linked_entity_id);
          if (found) {
            matchedBookIds.add(found.id);
            modAmount = Number(found.final_cost || found.estimated_cost || po.totalAmountCop);
          }
        }

        const diffCop = Math.round(po.totalAmountCop - modAmount);
        const diffPct = po.totalAmountCop > 0 ? Number(((Math.abs(diffCop) / po.totalAmountCop) * 100).toFixed(1)) : 0;
        const item = {
          poNumber: po.poNumber,
          year: po.year,
          date: po.date,
          providerName: po.providerName,
          lineType: po.lineType,
          datawaveCop: Math.round(po.totalAmountCop),
          moduleCop: Math.round(modAmount),
          diffCop,
          diffPct,
          linkedModule: manual.linked_module.toUpperCase(),
          linkedEntityId: manual.linked_entity_id,
          linkedLabel: manual.linked_entity_label,
          matchMode: manual.match_mode || 'verificado',
          notes: manual.notes || '',
          verifiedBy: manual.verified_by,
        };
        conciliadas.push(item);
        if (diffPct > 3 && Math.abs(diffCop) > 150000) diferenciasCambiarias.push(item);
        continue;
      }

      if (apcMatches.length > 0) {
        apcMatches.forEach((a) => matchedApcIds.add(a.id));
        const modAmount = apcMatches.reduce(
          (acc, a) => acc + Number(a.valor_pagado_pesos || 0) + Number(a.valor_retenido_pesos || 0),
          0
        );
        const diffCop = Math.round(po.totalAmountCop - modAmount);
        const diffPct = po.totalAmountCop > 0 ? Number(((Math.abs(diffCop) / po.totalAmountCop) * 100).toFixed(1)) : 0;
        const first = apcMatches[0];
        const item = {
          poNumber: po.poNumber,
          year: po.year,
          date: po.date,
          providerName: po.providerName,
          lineType: 'APC',
          datawaveCop: Math.round(po.totalAmountCop),
          moduleCop: Math.round(modAmount),
          diffCop,
          diffPct,
          linkedModule: 'APC',
          linkedEntityId: first.id,
          linkedLabel:
            apcMatches.length === 1
              ? `${first.investigador} — ${first.articulo}`
              : `${apcMatches.length} artículos APC agrupados (${first.investigador}...)`,
          matchMode: 'auto_oc',
          notes: '',
        };
        conciliadas.push(item);
        if (diffPct > 3 && Math.abs(diffCop) > 150000) diferenciasCambiarias.push(item);
        continue;
      }

      if (bookMatches.length > 0) {
        bookMatches.forEach((b) => matchedBookIds.add(b.id));
        const modAmount = bookMatches.reduce(
          (acc, b) => acc + Number(b.final_cost || b.estimated_cost || 0),
          0
        ) || po.totalAmountCop;
        const diffCop = Math.round(po.totalAmountCop - modAmount);
        const diffPct = po.totalAmountCop > 0 ? Number(((Math.abs(diffCop) / po.totalAmountCop) * 100).toFixed(1)) : 0;
        const first = bookMatches[0];
        const item = {
          poNumber: po.poNumber,
          year: po.year,
          date: po.date,
          providerName: po.providerName,
          lineType: 'LIBROS',
          datawaveCop: Math.round(po.totalAmountCop),
          moduleCop: Math.round(modAmount),
          diffCop,
          diffPct,
          linkedModule: 'LIBROS',
          linkedEntityId: first.id,
          linkedLabel:
            bookMatches.length === 1
              ? `[${first.code || 'Libro'}] ${first.title}`
              : `${bookMatches.length} obras editoriales (${first.title}...)`,
          matchMode: 'auto_oc',
          notes: '',
        };
        conciliadas.push(item);
        if (diffPct > 3 && Math.abs(diffCop) > 150000) diferenciasCambiarias.push(item);
        continue;
      }

      // Conciliación automática de bolsas ENAGO / Crimson Interactive por año y monto aproximado USD*TRM
      if (po.lineType === 'ENAGO' && depositRows.length > 0) {
        const depMatch = depositRows.find((d) => {
          const depYear = Number(String(d.deposit_date || '').slice(0, 4));
          return depYear === po.year;
        });
        if (depMatch) {
          const estCop = Math.round(Number(depMatch.amount_usd || 0) * trm.usdCop);
          conciliadas.push({
            poNumber: po.poNumber,
            year: po.year,
            date: po.date,
            providerName: po.providerName,
            lineType: 'ENAGO',
            datawaveCop: Math.round(po.totalAmountCop),
            moduleCop: po.totalAmountCop,
            diffCop: 0,
            diffPct: 0,
            linkedModule: 'ENAGO',
            linkedEntityId: depMatch.id,
            linkedLabel: `Bolsa Prepago ENAGO (${depMatch.deposit_date} · USD $${Number(depMatch.amount_usd).toLocaleString('en-US')} / equiv. ref $${estCop.toLocaleString('es-CO')})`,
            matchMode: 'auto_bolsa_enago',
            notes: depMatch.notes || '',
          });
          continue;
        }
      }

      // Si pertenece a APC, ENAGO o LIBROS y no tiene expediente vinculado, sugerir candidatos inteligentes
      if (['APC', 'ENAGO', 'LIBROS'].includes(po.lineType)) {
        let suggestion: { module: 'apc' | 'books'; id: string; label: string } | null = null;
        if (po.lineType === 'APC') {
          const provLower = po.providerName.toLowerCase();
          const cand = activeApc.find((a) => {
            if (canonPo(a.orden_compra)) return false;
            if (Number(a.year) !== po.year) return false;
            const ben = String(a.beneficiario || '').toLowerCase();
            const samePub =
              (provLower.includes('mdpi') && ben.includes('mdpi')) ||
              (provLower.includes('frontiers') && ben.includes('frontiers')) ||
              (provLower.includes('springer') && ben.includes('springer')) ||
              (provLower.includes('elsevier') && ben.includes('elsevier')) ||
              (provLower.includes('wiley') && ben.includes('wiley'));
            const amtDiff = Math.abs(Number(a.valor_pagado_pesos || 0) - po.totalAmountCop);
            return samePub && amtDiff < Math.max(850000, po.totalAmountCop * 0.12);
          });
          if (cand) {
            suggestion = {
              module: 'apc',
              id: cand.id,
              label: `${cand.investigador} — ${cand.articulo} ($${Number(cand.valor_pagado_pesos || 0).toLocaleString('es-CO')})`,
            };
          }
        }

        ocSinExpediente.push({
          poNumber: po.poNumber,
          year: po.year,
          date: po.date,
          providerName: po.providerName,
          accountCode: po.accountCode,
          accountName: po.accountName,
          lineType: po.lineType,
          description: po.description,
          datawaveCop: Math.round(po.totalAmountCop),
          suggestion,
        });
      }
    }

    // Expedientes APC pagados (o con OC digitada inexistente en DataWave) sin cruce contable
    const expedientesSinOc: any[] = [];
    for (const a of activeApc) {
      if (matchedApcIds.has(a.id)) continue;
      if (a.es_proyectado) continue;
      const st = String(a.estado_final || '').toUpperCase();
      if (!st.includes('PAGAD') && !st.includes('ATENDID') && !canonPo(a.orden_compra)) continue;
      // Priorizar vigencias con DataWave cargado (2024-2026) o con OC registrada que no cruzó
      if (Number(a.year) < 2024 && !canonPo(a.orden_compra)) continue;

      expedientesSinOc.push({
        module: 'APC',
        id: a.id,
        year: a.year,
        code: a.orden_compra ? `OC digitada: ${a.orden_compra}` : 'Sin OC registrada',
        title: a.articulo,
        owner: a.investigador,
        faculty: a.facultad,
        provider: a.beneficiario || a.revista,
        amountCop: Math.round(Number(a.valor_pagado_pesos || 0)),
        currencyLabel: a.monto_divisa ? `${a.monto_divisa} ${a.moneda || 'USD'}` : 'COP',
      });
    }

    // Opciones compactas para vinculación manual en 1 clic
    const linkableEntities = [
      ...activeApc
        .filter((a) => Number(a.year) >= 2024)
        .slice(0, 250)
        .map((a) => ({
          module: 'apc',
          id: a.id,
          label: `[APC ${a.year}] ${a.investigador} — ${(a.articulo || '').slice(0, 55)} ($${Number(a.valor_pagado_pesos || 0).toLocaleString('es-CO')})`,
          amountCop: Number(a.valor_pagado_pesos || 0),
        })),
      ...bookRows
        .filter((b) => Number(b.year_published || 2026) >= 2024)
        .slice(0, 200)
        .map((b) => ({
          module: 'books',
          id: b.id,
          label: `[Libro ${b.year_published || ''}] ${b.code || ''} ${(b.title || '').slice(0, 60)}`,
          amountCop: Number(b.final_cost || b.estimated_cost || 0),
        })),
      ...depositRows.map((d) => ({
        module: 'enago',
        id: d.id,
        label: `[Bolsa ENAGO ${d.deposit_date}] USD $${Number(d.amount_usd || 0).toLocaleString('en-US')}`,
        amountCop: Math.round(Number(d.amount_usd || 0) * trm.usdCop),
      })),
    ];

    const totalConciliadoCop = conciliadas.reduce((s, i) => s + Number(i.datawaveCop || 0), 0);
    const totalSinExpedienteCop = ocSinExpediente.reduce((s, i) => s + Number(i.datawaveCop || 0), 0);

    return NextResponse.json({
      trm,
      summary: {
        conciliadasCount: conciliadas.length,
        totalConciliadoCop,
        ocSinExpedienteCount: ocSinExpediente.length,
        totalSinExpedienteCop,
        expedientesSinOcCount: expedientesSinOc.length,
        diferenciasCambiariasCount: diferenciasCambiarias.length,
      },
      conciliadas: conciliadas.sort((a, b) => b.year - a.year || b.datawaveCop - a.datawaveCop),
      ocSinExpediente: ocSinExpediente.sort((a, b) => b.year - a.year || b.datawaveCop - a.datawaveCop),
      expedientesSinOc: expedientesSinOc.sort((a, b) => b.year - a.year || b.amountCop - a.amountCop),
      diferenciasCambiarias,
      linkableEntities,
    });
  } catch (err: any) {
    console.error('[GET /api/finance-reconciliation] Error:', err);
    return NextResponse.json({ error: err?.message || 'Error en conciliación contable' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const caller = await resolveServerCaller();
    if (!caller) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }
    if (!['admin', 'coord_proyectos'].includes(caller.role)) {
      return NextResponse.json({ error: 'Sin permisos de edición contable.' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const admin = caller.admin;

    if (body.action === 'refresh_trm') {
      const trm = await syncOfficialSuperfinancieraTrm(admin, true);
      return NextResponse.json({ ok: true, trm });
    }

    if (body.action === 'link_po') {
      const poNumber = String(body.poNumber || '').trim();
      const linkedModule = String(body.linkedModule || 'apc').toLowerCase();
      const linkedEntityId = String(body.linkedEntityId || '').trim();
      const linkedEntityLabel = String(body.linkedEntityLabel || '').trim();
      const reconciledAmountCop = Number(body.reconciledAmountCop || 0);
      const notes = String(body.notes || '').trim();

      if (!poNumber || !linkedEntityId) {
        return NextResponse.json({ error: 'Falta número de OC o entidad destino.' }, { status: 400 });
      }

      const { error } = await admin.from('finance_po_reconciliations').upsert(
        {
          po_number: poNumber,
          linked_module: linkedModule,
          linked_entity_id: linkedEntityId,
          linked_entity_label: linkedEntityLabel,
          match_mode: 'verificado',
          reconciled_amount_cop: reconciledAmountCop,
          notes,
          verified_by: caller.email,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'po_number' }
      );

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }

      // Sincronizar también el campo orden_compra en la tabla relacional destino para trazabilidad bidireccional
      if (linkedModule === 'apc') {
        await admin.from('apc_payments').update({ orden_compra: poNumber }).eq('id', linkedEntityId);
      } else if (linkedModule === 'books') {
        await admin.from('books').update({ purchase_order_number: poNumber }).eq('id', linkedEntityId);
      }

      invalidateServerCache();
      return NextResponse.json({ ok: true });
    }

    if (body.action === 'unlink_po') {
      const poNumber = String(body.poNumber || '').trim();
      await admin.from('finance_po_reconciliations').delete().eq('po_number', poNumber);
      invalidateServerCache();
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'Acción inválida.' }, { status: 400 });
  } catch (err: any) {
    console.error('[POST /api/finance-reconciliation] Error:', err);
    return NextResponse.json({ error: err?.message || 'Error guardando conciliación' }, { status: 500 });
  }
}
