export async function syncOfficialSuperfinancieraTrm(admin: any, forceRefresh = false) {
  const todayIso = new Date().toISOString().slice(0, 10);

  if (!forceRefresh) {
    const { data: recentRows } = await admin
      .from('currency_trm_rates')
      .select('*')
      .order('rate_date', { ascending: false })
      .limit(7);

    if (Array.isArray(recentRows) && recentRows.length > 0) {
      const latest = recentRows[0];
      const ageMs = Date.now() - new Date(latest.synced_at || 0).getTime();
      if (ageMs < 6 * 60 * 60 * 1000) {
        return {
          usdCop: Number(latest.usd_cop),
          eurCop: Number(latest.eur_cop || Math.round(Number(latest.usd_cop) * 1.095)),
          gbpCop: Number(latest.gbp_cop || Math.round(Number(latest.usd_cop) * 1.31)),
          chfCop: Number(latest.chf_cop || Math.round(Number(latest.usd_cop) * 1.201)),
          rateDate: latest.rate_date,
          vigenciaDesde: latest.vigencia_desde,
          vigenciaHasta: latest.vigencia_hasta,
          source: latest.source,
          syncedAt: latest.synced_at,
          history: recentRows.map((r: any) => ({
            rateDate: r.rate_date,
            usdCop: Number(r.usd_cop),
            vigenciaDesde: r.vigencia_desde,
          })),
        };
      }
    }
  }

  let trmRowsFromGov: Array<{ valor: string; vigenciadesde: string; vigenciahasta: string }> = [];
  let eurUsd = 1.0952;
  let gbpUsd = 1.31;
  let chfUsd = 1.2012;

  try {
    const [govRes, fxRes] = await Promise.all([
      fetch('https://www.datos.gov.co/resource/32sa-8pi3.json?$order=vigenciadesde%20DESC&$limit=10', {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      }),
      fetch('https://open.er-api.com/v6/latest/USD', { cache: 'no-store' }).catch(() => null),
    ]);

    if (govRes.ok) {
      const json = await govRes.json();
      if (Array.isArray(json)) trmRowsFromGov = json;
    }
    if (fxRes && fxRes.ok) {
      const fxJson = await fxRes.json();
      if (fxJson?.rates?.EUR) eurUsd = Number((1 / Number(fxJson.rates.EUR)).toFixed(5));
      if (fxJson?.rates?.GBP) gbpUsd = Number((1 / Number(fxJson.rates.GBP)).toFixed(5));
      if (fxJson?.rates?.CHF) chfUsd = Number((1 / Number(fxJson.rates.CHF)).toFixed(5));
    }
  } catch (err) {
    console.warn('[TRM Sync] Fallback to cached PostgreSQL TRM:', err);
  }

  if (trmRowsFromGov.length > 0) {
    const nowIso = new Date().toISOString();
    const upserts = trmRowsFromGov
      .map((r) => {
        const usdCop = Number(r.valor);
        const rateDate = String(r.vigenciadesde || todayIso).slice(0, 10);
        if (!usdCop || Number.isNaN(usdCop)) return null;
        return {
          rate_date: rateDate,
          usd_cop: usdCop,
          eur_cop: Number((usdCop * eurUsd).toFixed(2)),
          gbp_cop: Number((usdCop * gbpUsd).toFixed(2)),
          chf_cop: Number((usdCop * chfUsd).toFixed(2)),
          source: 'SUPERFINANCIERA_DATOS_ABIERTOS',
          vigencia_desde: String(r.vigenciadesde || rateDate).slice(0, 10),
          vigencia_hasta: String(r.vigenciahasta || rateDate).slice(0, 10),
          synced_at: nowIso,
        };
      })
      .filter(Boolean);

    if (upserts.length > 0) {
      await admin.from('currency_trm_rates').upsert(upserts, { onConflict: 'rate_date' });
    }
  }

  const { data: savedRows } = await admin
    .from('currency_trm_rates')
    .select('*')
    .order('rate_date', { ascending: false })
    .limit(10);

  if (Array.isArray(savedRows) && savedRows.length > 0) {
    const latest = savedRows[0];
    return {
      usdCop: Number(latest.usd_cop),
      eurCop: Number(latest.eur_cop || Math.round(Number(latest.usd_cop) * eurUsd)),
      gbpCop: Number(latest.gbp_cop || Math.round(Number(latest.usd_cop) * gbpUsd)),
      chfCop: Number(latest.chf_cop || Math.round(Number(latest.usd_cop) * chfUsd)),
      rateDate: latest.rate_date,
      vigenciaDesde: latest.vigencia_desde,
      vigenciaHasta: latest.vigencia_hasta,
      source: latest.source,
      syncedAt: latest.synced_at,
      history: savedRows.map((r: any) => ({
        rateDate: r.rate_date,
        usdCop: Number(r.usd_cop),
        vigenciaDesde: r.vigencia_desde,
      })),
    };
  }

  return {
    usdCop: 4180,
    eurCop: 4578,
    gbpCop: 5475,
    chfCop: 5020,
    rateDate: todayIso,
    vigenciaDesde: todayIso,
    vigenciaHasta: todayIso,
    source: 'FALLBACK_REFERENCIA',
    syncedAt: new Date().toISOString(),
    history: [],
  };
}
