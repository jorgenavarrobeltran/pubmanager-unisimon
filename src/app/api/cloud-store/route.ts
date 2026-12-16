import { NextRequest, NextResponse } from 'next/server';
import { resolveServerCaller, type ServerRole } from '@/lib/serverCallerAuth';
import {
  canViewProfessorFinancialInvestment,
  roleHasModuleAccess,
  scrubMonetaryMentions,
} from '@/lib/roleAccessMatrix';
import { resolveCanonicalTeamMember } from '@/lib/unisimonTeamMaster';
import {
  loadApcCloudStore,
  saveApcCloudStore,
  loadTranslationsCloudStore,
  saveTranslationsCloudStore,
  loadEditorsSchoolStore,
  saveEditorsSchoolStore,
  loadCompilatioStore,
  saveCompilatioStore,
  loadFinancesDatawaveStore,
  saveFinancesDatawaveStore,
} from '@/lib/liveDataEngine';

const CLOUD_STORE_TO_MATRIX_MODULE: Record<string, string> = {
  apc: 'apc',
  traducciones: 'traducciones',
  'editors-school': 'editors-school',
  compilatio: 'similitud',
  'finances-datawave': 'finances',
};

const READ_ROLES_BY_MODULE: Record<string, Set<ServerRole>> = {
  apc: new Set([
    'admin',
    'vicerrector',
    'director',
    'coord_proyectos',
    'gestor_mentoria',
    'editor_libros',
    'editor_revista',
    'admin_ojs',
    'asistente',
  ]),
  traducciones: new Set([
    'admin',
    'vicerrector',
    'director',
    'coord_proyectos',
    'gestor_mentoria',
    'editor_libros',
    'editor_revista',
    'admin_ojs',
    'asistente',
  ]),
  'editors-school': new Set([
    'admin',
    'vicerrector',
    'director',
    'editor_libros',
    'editor_revista',
    'admin_ojs',
    'editor_jefe',
    'asistente',
  ]),
  compilatio: new Set([
    'admin',
    'vicerrector',
    'director',
    'coord_proyectos',
    'gestor_mentoria',
    'editor_libros',
    'editor_revista',
    'admin_ojs',
    'asistente',
  ]),
  'finances-datawave': new Set(['admin', 'vicerrector', 'director']),
};

const WRITE_ROLES_BY_MODULE: Record<string, Set<ServerRole>> = {
  apc: new Set(['admin', 'coord_proyectos']),
  traducciones: new Set(['admin', 'coord_proyectos']),
  'editors-school': new Set([
    'admin',
    'editor_libros',
    'editor_revista',
    'admin_ojs',
    'asistente',
  ]),
  compilatio: new Set([
    'admin',
    'coord_proyectos',
    'gestor_mentoria',
    'editor_libros',
    'editor_revista',
    'admin_ojs',
    'asistente',
  ]),
  'finances-datawave': new Set(['admin']),
};

export async function GET(req: NextRequest) {
  try {
    const caller = await resolveServerCaller();
    if (!caller) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }

    const moduleName = new URL(req.url).searchParams.get('module') || 'apc';
    const allowedRead = READ_ROLES_BY_MODULE[moduleName];
    if (!allowedRead) {
      return NextResponse.json({ error: `Módulo desconocido: ${moduleName}` }, { status: 400 });
    }
    const matrixMod = CLOUD_STORE_TO_MATRIX_MODULE[moduleName];
    if (matrixMod && !roleHasModuleAccess(caller.role, matrixMod)) {
      return NextResponse.json({ error: 'Acceso no habilitado para este perfil.' }, { status: 403 });
    }
    if (!allowedRead.has(caller.role)) {
      return NextResponse.json({ error: 'No tienes permisos para consultar este módulo.' }, { status: 403 });
    }
    if (
      caller.role === 'director' &&
      (moduleName === 'apc' ||
        moduleName === 'traducciones' ||
        moduleName === 'compilatio' ||
        moduleName === 'finances-datawave') &&
      !canViewProfessorFinancialInvestment(caller.role)
    ) {
      return NextResponse.json({ error: 'Acceso no habilitado para este perfil.' }, { status: 403 });
    }

    const canSeeMoney = canViewProfessorFinancialInvestment(caller.role);

    if (moduleName === 'apc') {
      const store = await loadApcCloudStore();
      if (canSeeMoney) {
        return NextResponse.json(store);
      }
      const sanitizedPayments = (store.payments || []).map((p: Record<string, unknown>) => ({
        ...p,
        valor_pagado_pesos: 0,
        valor_retenido_pesos: 0,
        monto_divisa: null,
        valor_factura_divisa: null,
        monto_usd_equivalente: 0,
        trm_aplicada: null,
        tasa_divisa_usd: null,
        tasa_divisa_cop: null,
        observaciones:
          typeof p.observaciones === 'string'
            ? scrubMonetaryMentions(p.observaciones)
            : p.observaciones,
      }));
      return NextResponse.json({
        ...store,
        budgets: [],
        payments: sanitizedPayments,
      });
    }
    if (moduleName === 'traducciones') {
      const store = await loadTranslationsCloudStore();
      if (canSeeMoney) {
        return NextResponse.json(store);
      }
      const callerFullName = String(
        caller.profile?.full_name || caller.user.user_metadata?.full_name || '',
      ).trim();
      const callerMember =
        resolveCanonicalTeamMember(caller.email) ||
        resolveCanonicalTeamMember(callerFullName);
      const normCallerName = callerFullName
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();

      // Datos retrospectivos: cada gestor operativo visualiza únicamente los encargos UNISIL gestionados por él mismo
      const personalOrders = (store.orders || []).filter((o: Record<string, unknown>) => {
        const rawReq = typeof o.requested_by === 'string' ? o.requested_by.trim() : '';
        if (!rawReq) return false;
        const reqMember = resolveCanonicalTeamMember(rawReq);
        if (callerMember && reqMember) {
          return callerMember.id === reqMember.id;
        }
        if (callerMember) {
          return false;
        }
        const normReq = rawReq
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase();
        return Boolean(normCallerName && normReq === normCallerName);
      });

      const sanitizedOrders = personalOrders.map((o: Record<string, unknown>) => ({
        ...o,
        fee_usd: 0,
        fee_cop_estimado: 0,
        quoted_off_deposit_usd: 0,
        notes: typeof o.notes === 'string' ? scrubMonetaryMentions(o.notes) : o.notes,
      }));
      return NextResponse.json({
        ...store,
        deposits: [],
        orders: sanitizedOrders,
      });
    }
    if (moduleName === 'editors-school') {
      const store = await loadEditorsSchoolStore();
      return NextResponse.json(store);
    }
    if (moduleName === 'compilatio') {
      const store = await loadCompilatioStore();
      return NextResponse.json(store);
    }
    if (moduleName === 'finances-datawave') {
      const store = await loadFinancesDatawaveStore();
      return NextResponse.json(store);
    }

    return NextResponse.json({ error: `Módulo desconocido: ${moduleName}` }, { status: 400 });
  } catch (err: unknown) {
    console.error('[GET /api/cloud-store] Error:', err);
    const message = err instanceof Error ? err.message : 'Error consultando base en la nube';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const caller = await resolveServerCaller();
    if (!caller) {
      return NextResponse.json({ error: 'Sesión requerida para guardar cambios en la nube.' }, { status: 401 });
    }

    const body = await req.json();
    const moduleName = body.module;
    const allowedWrite = WRITE_ROLES_BY_MODULE[moduleName];
    if (!allowedWrite) {
      return NextResponse.json({ error: `Módulo desconocido: ${moduleName}` }, { status: 400 });
    }
    const matrixWriteMod = CLOUD_STORE_TO_MATRIX_MODULE[moduleName];
    if (
      matrixWriteMod &&
      !roleHasModuleAccess(caller.role, matrixWriteMod)
    ) {
      return NextResponse.json({ error: 'Acceso no habilitado para este perfil.' }, { status: 403 });
    }
    if (!allowedWrite.has(caller.role)) {
      return NextResponse.json({ error: 'No tienes permisos de escritura en este módulo.' }, { status: 403 });
    }
    const updatedBy = caller.email || caller.user.id;

    if (moduleName === 'apc') {
      const current = await loadApcCloudStore();
      const hasPaymentMutation =
        Boolean(body.newPayment) || Array.isArray(body.payments);
      const hasBudgetMutation =
        Boolean(body.upsertBudget) || Array.isArray(body.budgets);

      let payments = current.payments;
      let budgets = current.budgets;

      if (body.newPayment) {
        payments = [body.newPayment, ...payments.filter((p) => p.id !== body.newPayment.id)];
      } else if (Array.isArray(body.payments)) {
        payments = body.payments;
      }

      if (body.upsertBudget) {
        const b = body.upsertBudget;
        budgets = budgets.some((x) => x.year === b.year)
          ? budgets.map((x) =>
              x.year === b.year
                ? {
                    ...x,
                    allocated_budget: b.allocated_budget,
                    notes: b.notes !== undefined ? b.notes : x.notes,
                  }
                : x,
            )
          : [...budgets, b];
      } else if (Array.isArray(body.budgets)) {
        budgets = body.budgets;
      }

      const saved = await saveApcCloudStore({
        payments: hasPaymentMutation ? payments : undefined,
        budgets: hasBudgetMutation ? budgets : undefined,
        updatedBy,
      });
      return NextResponse.json(saved);
    }

    if (moduleName === 'traducciones') {
      const current = await loadTranslationsCloudStore();
      let orders = current.orders;
      let deposits = current.deposits;

      if (body.newOrder) {
        orders = [body.newOrder, ...orders.filter((o) => o.id !== body.newOrder.id)];
      } else if (Array.isArray(body.orders)) {
        orders = body.orders;
      }

      if (body.upsertDeposit) {
        const d = body.upsertDeposit;
        deposits = [...deposits.filter((x) => x.id !== d.id), d].sort((a, b) =>
          String(a.deposit_date || '').localeCompare(String(b.deposit_date || ''))
        );
      } else if (Array.isArray(body.deposits)) {
        deposits = body.deposits;
      }

      const saved = await saveTranslationsCloudStore({ orders, deposits, updatedBy });
      return NextResponse.json(saved);
    }

    if (moduleName === 'editors-school') {
      const current = await loadEditorsSchoolStore();
      let sessions = current.sessions;
      if (Array.isArray(body.editions)) {
        const saved = await saveEditorsSchoolStore(
          {
            editions: body.editions,
            facultyTeam: body.facultyTeam ?? current.facultyTeam,
            programMetadata: body.programMetadata ?? current.programMetadata,
            sessions: body.sessions ?? current.sessions,
          },
          updatedBy
        );
        return NextResponse.json(saved);
      }
      if (body.upsertSession) {
        const s = body.upsertSession;
        sessions = [s, ...sessions.filter((x) => x.id !== s.id)].sort((a, b) =>
          String(b.sessionDate || '').localeCompare(String(a.sessionDate || ''))
        );
      } else if (body.deleteId) {
        sessions = sessions.filter((x) => x.id !== body.deleteId);
      } else if (Array.isArray(body.sessions)) {
        sessions = body.sessions;
      }
      const saved = await saveEditorsSchoolStore(sessions, updatedBy);
      return NextResponse.json(saved);
    }

    if (moduleName === 'compilatio') {
      const current = await loadCompilatioStore();
      let records = current.records;
      let collections = current.collections;

      if (Array.isArray(body.newRecords) && body.newRecords.length > 0) {
        const byHash = new Map<string, (typeof records)[number]>();
        for (const r of records) {
          byHash.set(r.docHash || r.id, r);
        }
        for (const nr of body.newRecords) {
          byHash.set(nr.docHash || nr.id, nr);
        }
        records = Array.from(byHash.values());
      } else if (Array.isArray(body.records)) {
        records = body.records;
      }

      if (Array.isArray(body.collections)) {
        collections = body.collections;
      }

      const saved = await saveCompilatioStore(
        {
          records,
          collections,
          improvementCases: body.improvementCases ?? current.improvementCases,
        },
        updatedBy
      );
      return NextResponse.json(saved);
    }

    if (moduleName === 'finances-datawave') {
      const current = await loadFinancesDatawaveStore();
      let purchaseOrders = current.purchaseOrders;
      if (Array.isArray(body.upsertPurchaseOrders) && body.upsertPurchaseOrders.length > 0) {
        const byKey = new Map<string, (typeof purchaseOrders)[number]>();
        for (const p of purchaseOrders) {
          byKey.set(`${p.poNumber}|${p.orderDescription}|${p.amount}`, p);
        }
        for (const np of body.upsertPurchaseOrders) {
          byKey.set(`${np.poNumber}|${np.orderDescription}|${np.amount}`, np);
        }
        purchaseOrders = Array.from(byKey.values()).sort((a, b) => String(b.date).localeCompare(String(a.date)));
      } else if (Array.isArray(body.purchaseOrders)) {
        purchaseOrders = body.purchaseOrders;
      }

      const saved = await saveFinancesDatawaveStore(
        {
          purchaseOrders,
          budgetExecution2026: body.budgetExecution2026 ?? current.budgetExecution2026,
          monthlyExecution2026: body.monthlyExecution2026 ?? current.monthlyExecution2026,
          providersSummary: body.providersSummary ?? current.providersSummary,
          exportedAt: body.exportedAt,
        },
        updatedBy
      );
      return NextResponse.json(saved);
    }

    return NextResponse.json({ error: `Módulo desconocido: ${moduleName}` }, { status: 400 });
  } catch (err: unknown) {
    console.error('[POST /api/cloud-store] Error:', err);
    const message = err instanceof Error ? err.message : 'Error guardando en la nube';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
