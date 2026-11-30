import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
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

export async function GET(req: NextRequest) {
  try {
    const moduleName = new URL(req.url).searchParams.get('module') || 'apc';

    if (moduleName === 'apc') {
      const store = await loadApcCloudStore();
      return NextResponse.json(store);
    }
    if (moduleName === 'traducciones') {
      const store = await loadTranslationsCloudStore();
      return NextResponse.json(store);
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
  } catch (err: any) {
    console.error('[GET /api/cloud-store] Error:', err);
    return NextResponse.json({ error: err?.message || 'Error consultando base en la nube' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Sesión requerida para guardar cambios en la nube.' }, { status: 401 });
    }

    const body = await req.json();
    const moduleName = body.module;
    const updatedBy = user.email || user.id;

    if (moduleName === 'apc') {
      const current = await loadApcCloudStore();
      let payments = current.payments;
      let budgets = current.budgets;

      if (body.newPayment) {
        payments = [body.newPayment, ...payments.filter((p: any) => p.id !== body.newPayment.id)];
      } else if (Array.isArray(body.payments)) {
        payments = body.payments;
      }

      if (body.upsertBudget) {
        const b = body.upsertBudget;
        budgets = budgets.some((x: any) => x.year === b.year)
          ? budgets.map((x: any) => (x.year === b.year ? { ...x, allocated_budget: b.allocated_budget, notes: b.notes } : x))
          : [...budgets, b];
      } else if (Array.isArray(body.budgets)) {
        budgets = body.budgets;
      }

      const saved = await saveApcCloudStore({ payments, budgets, updatedBy });
      return NextResponse.json(saved);
    }

    if (moduleName === 'traducciones') {
      const current = await loadTranslationsCloudStore();
      let orders = current.orders;
      let deposits = current.deposits;

      if (body.newOrder) {
        orders = [body.newOrder, ...orders.filter((o: any) => o.id !== body.newOrder.id)];
      } else if (Array.isArray(body.orders)) {
        orders = body.orders;
      }

      if (body.upsertDeposit) {
        const d = body.upsertDeposit;
        deposits = [...deposits.filter((x: any) => x.id !== d.id), d].sort((a: any, b: any) =>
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
        const byHash = new Map<string, any>();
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
        const byKey = new Map<string, any>();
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
  } catch (err: any) {
    console.error('[POST /api/cloud-store] Error:', err);
    return NextResponse.json({ error: err?.message || 'Error guardando en la nube' }, { status: 500 });
  }
}
