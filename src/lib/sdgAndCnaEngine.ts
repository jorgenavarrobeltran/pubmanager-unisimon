import { fetchAllPgRows, getRelationalAdminClient, loadDocentes360FromPg, cleanDigits, normKey } from './docentesRelationalEngine';
import { OFFICIAL_UNISIMON_FACULTIES, normalizeUnisimonFaculty } from './unisimonFaculties';
import { elsevierFetchJson } from './liveDataEngine';

export interface SdgDefinition {
  sdg: number;
  code: string;
  shortTitle: string;
  fullTitle: string;
  color: string;
}

export const OFFICIAL_17_SDGS: SdgDefinition[] = [
  { sdg: 1, code: 'ODS 1', shortTitle: 'Fin de la Pobreza', fullTitle: 'ODS 1: Fin de la pobreza', color: '#E5243B' },
  { sdg: 2, code: 'ODS 2', shortTitle: 'Hambre Cero', fullTitle: 'ODS 2: Hambre cero y seguridad alimentaria', color: '#DDA63A' },
  { sdg: 3, code: 'ODS 3', shortTitle: 'Salud y Bienestar', fullTitle: 'ODS 3: Salud y bienestar', color: '#4C9F38' },
  { sdg: 4, code: 'ODS 4', shortTitle: 'Educación de Calidad', fullTitle: 'ODS 4: Educación de calidad', color: '#C5192D' },
  { sdg: 5, code: 'ODS 5', shortTitle: 'Igualdad de Género', fullTitle: 'ODS 5: Igualdad de género', color: '#FF3A21' },
  { sdg: 6, code: 'ODS 6', shortTitle: 'Agua Limpia y Saneamiento', fullTitle: 'ODS 6: Agua limpia y saneamiento', color: '#26BDE2' },
  { sdg: 7, code: 'ODS 7', shortTitle: 'Energía Asequible y No Contaminante', fullTitle: 'ODS 7: Energía asequible y no contaminante', color: '#FCC30B' },
  { sdg: 8, code: 'ODS 8', shortTitle: 'Trabajo Decente y Crecimiento', fullTitle: 'ODS 8: Trabajo decente y crecimiento económico', color: '#A21942' },
  { sdg: 9, code: 'ODS 9', shortTitle: 'Industria, Innovación e Infraestructura', fullTitle: 'ODS 9: Industria, innovación e infraestructura', color: '#FD6925' },
  { sdg: 10, code: 'ODS 10', shortTitle: 'Reducción de las Desigualdades', fullTitle: 'ODS 10: Reducción de las desigualdades', color: '#DD1367' },
  { sdg: 11, code: 'ODS 11', shortTitle: 'Ciudades y Comunidades Sostenibles', fullTitle: 'ODS 11: Ciudades y comunidades sostenibles', color: '#FD9D24' },
  { sdg: 12, code: 'ODS 12', shortTitle: 'Producción y Consumo Responsables', fullTitle: 'ODS 12: Producción y consumo responsables', color: '#BF8B2E' },
  { sdg: 13, code: 'ODS 13', shortTitle: 'Acción por el Clima', fullTitle: 'ODS 13: Acción por el clima', color: '#3F7E44' },
  { sdg: 14, code: 'ODS 14', shortTitle: 'Vida Submarina', fullTitle: 'ODS 14: Vida submarina y ecosistemas costeros', color: '#0A97D9' },
  { sdg: 15, code: 'ODS 15', shortTitle: 'Vida de Ecosistemas Terrestres', fullTitle: 'ODS 15: Vida de ecosistemas terrestres', color: '#56C02B' },
  { sdg: 16, code: 'ODS 16', shortTitle: 'Paz, Justicia e Instituciones Sólidas', fullTitle: 'ODS 16: Paz, justicia e instituciones sólidas', color: '#00689D' },
  { sdg: 17, code: 'ODS 17', shortTitle: 'Alianzas para Lograr los Objetivos', fullTitle: 'ODS 17: Alianzas para lograr los objetivos', color: '#19486A' },
];

const SDG_RULES: Array<{ sdg: number; re: RegExp }> = [
  { sdg: 1, re: /\b(pobreza|poverty|vulnerabilidad econ[oó]mica|low-income|microfinanzas|microfinance|protecci[oó]n social|subsidios|indigencia)\b/i },
  { sdg: 2, re: /\b(seguridad alimentaria|food security|desnutrici[oó]n|malnutrition|nutrici[oó]n infantil|agricultura|agriculture|agricultural|agroindustria|agronom|cultivo|crop|hambre|hunger|ganader[ií]a|livestock)\b/i },
  { sdg: 3, re: /\b(salud|health|cl[ií]nic|clinical|enfermedad|disease|paciente|patient|mortalidad|mortality|epidemiolog|c[aá]ncer|cancer|diabetes|obesidad|obesity|salud mental|mental health|infecci[oó]n|infection|vacuna|vaccine|biom[eé]dic|biomedical|medicina|medical|enfermer[ií]a|nursing|fisioterapia|psicolog[ií]a|psychology|psychological|bienestar|well-being|wellbeing|ansiedad|anxiety|depresi[oó]n|depression|estr[eé]s|suicid|terapia|therapy|gen[eé]tic|genetic|genomic|hospital|cardiovascular|dengue|leishmania|covid|sars-cov|neuropsicolog|neurolog|farmac|pharmac|inmunolog|immunolog|oncolog|pediatr|virus|bacteria|antimicrob|parasit|rehabilitaci[oó]n)\b/i },
  { sdg: 4, re: /\b(educaci[oó]n|education|educational|pedagog|did[aá]ctica|estudiante|student|aprendizaje|learning|ense[ñn]anza|teaching|curr[ií]culo|curriculum|universidad|higher education|docente|teacher|formaci[oó]n|aula|classroom|alfabetizaci[oó]n|literacy|competencias acad[eé]micas|escuela|school|lectura|escritura)\b/i },
  { sdg: 5, re: /\b(g[eé]nero|gender|mujeres|women|female|feminicidio|femicide|violencia contra la mujer|equidad de g[eé]nero|empoderamiento femenino|maternidad|brecha salarial|feminism)\b/i },
  { sdg: 6, re: /\b(agua potable|clean water|drinking water|aguas residuales|wastewater|saneamiento|sanitation|calidad del agua|water quality|water treatment|recursos h[ií]dricos|acueducto|hidrol[oó]gic)\b/i },
  { sdg: 7, re: /\b(energ[ií]a renovable|renewable energy|energ[ií]a solar|solar energy|fotovoltaic|photovoltaic|transici[oó]n energ[eé]tica|eficiencia energ[eé]tica|energy efficiency|biocombustible|biofuel|hidr[oó]geno|hydrogen|e[oó]lic|wind energy|smart grid)\b/i },
  { sdg: 8, re: /\b(crecimiento econ[oó]mico|economic growth|trabajo decente|decent work|emprendimiento|entrepreneurship|empleo|employment|laboral|labor market|pymes|smes|mipymes|productividad|productivity|competitividad|competitiveness|empresarial|business|gerencia|management|organizacional|organizational|liderazgo|leadership|finanzas|financial|contabilidad|accounting|marketing|mercadeo|turismo|tourism|comercio|trade|banking)\b/i },
  { sdg: 9, re: /\b(innovaci[oó]n|innovation|industria 4\.0|industry 4\.0|infraestructura|infrastructure|manufactura|manufacturing|inteligencia artificial|artificial intelligence|machine learning|deep learning|neural network|algoritm|algorithm|software|computing|computaci[oó]n|iot|log[ií]stica|logistics|supply chain|ingenier[ií]a|engineering|transformaci[oó]n digital|digital transformation|automatizaci[oó]n|automation|telecomunic|simulaci[oó]n|simulation|optimizaci[oó]n|optimization|rob[oó]tica|robotics|nanotecnolog|nanopart|pol[ií]mer|polymer|materiales|materials|cybersecurity|ciberseguridad|blockchain)\b/i },
  { sdg: 10, re: /\b(desigualdad|inequalit|migraci[oó]n|migration|migrante|migrant|refugiado|refugee|inclusi[oó]n social|social inclusion|discriminaci[oó]n|discrimination|estigma|stigma|discapacidad|disability|poblaci[oó]n vulnerable|vulnerable population|intercultural|equidad social)\b/i },
  { sdg: 11, re: /\b(ciudad sostenible|sustainable cit|planificaci[oó]n urbana|urban planning|urbanismo|urban|espacio p[uú]blico|transporte urbano|vivienda|housing|patrimonio cultural|cultural heritage|territorio|desarrollo urbano|barranquilla|c[uú]cuta|caribe colombiano)\b/i },
  { sdg: 12, re: /\b(econom[ií]a circular|circular economy|consumo responsable|gesti[oó]n de residuos|waste management|reciclaje|recycling|producci[oó]n limpia|cleaner production|sostenibilidad empresarial|corporate sustainability|cadena verde|life cycle assessment)\b/i },
  { sdg: 13, re: /\b(cambio clim[aá]tico|climate change|calentamiento global|global warming|huella de carbono|carbon footprint|gases de efecto invernadero|greenhouse gas|descarbonizaci[oó]n|decarbonization|adaptaci[oó]n clim[aá]tica|emissions)\b/i },
  { sdg: 14, re: /\b(marino|marine|oc[eé]ano|ocean|costero|coastal|pesca|fisheries|micropl[aá]sticos|microplastics|manglar|mangrove|arrecife|coral reef|mar caribe|acuicultura|aquaculture)\b/i },
  { sdg: 15, re: /\b(biodiversidad|biodiversity|ecosistema|ecosystem|conservaci[oó]n ambiental|conservation|deforestaci[oó]n|deforestation|flora|fauna|bosque|forest|suelo|soil|biotecnolog[ií]a ambiental|especies|species)\b/i },
  { sdg: 16, re: /\b(paz|peace|justicia|justice|derechos humanos|human rights|conflicto armado|armed conflict|posconflicto|gobernanza|governance|corrupci[oó]n|corruption|estado de derecho|rule of law|v[ií]ctimas|victims|constitucional|constitutional|penal|criminal|procesal|jur[ií]dic|legal|law|court|judicial|derecho|democracia|democracy|[eé]tica|ethics|ciudadan[ií]a|citizenship|violencia|violence|pol[ií]tica p[uú]blica|public policy)\b/i },
  { sdg: 17, re: /\b(alianzas|partnerships|cooperaci[oó]n internacional|international cooperation|transferencia tecnol[oó]gica|technology transfer|ciencia abierta|open science|integraci[oó]n fronteriza|desarrollo sostenible|sustainable development|agenda 2030)\b/i },
];

export function classifyTextIntoSdgs(text: string, maxGoals = 3): number[] {
  if (!text || !text.trim()) return [];
  const hits: Array<{ sdg: number; count: number }> = [];
  for (const r of SDG_RULES) {
    const m = text.match(new RegExp(r.re.source, 'gi'));
    if (m && m.length > 0) {
      hits.push({ sdg: r.sdg, count: m.length });
    }
  }
  hits.sort((a, b) => b.count - a.count);
  return hits.slice(0, maxGoals).map((h) => h.sdg);
}

function isExcludedApc(status?: string | null): boolean {
  if (!status) return false;
  const s = status.toUpperCase().trim();
  return (
    s.includes('NO AVALAD') ||
    s.includes('NO APROBAD') ||
    s.includes('ANULAD') ||
    s.includes('NO PROCEDER') ||
    s === 'DEVUELTA' ||
    s === 'REVISAR'
  );
}

export function normalizeAcademicProgram(raw?: string | null, facultyHint?: string | null): string {
  const s = String(raw || '').trim();
  if (!s || /^(n\/a|n\/d|sin programa|no registra|general|-)$/i.test(s)) {
    return facultyHint ? `Programa Transversal — ${facultyHint}` : 'Programa Transversal Institucional';
  }
  const low = normKey(s);
  if (low.includes('medicina') && !low.includes('veterinaria')) return 'Medicina';
  if (low.includes('derecho')) return 'Derecho';
  if (low.includes('psicolog')) return 'Psicología';
  if (low.includes('enfermer')) return 'Enfermería';
  if (low.includes('fisioterap')) return 'Fisioterapia';
  if (low.includes('instrumentacion quirurgica')) return 'Instrumentación Quirúrgica';
  if (low.includes('microbiolog')) return 'Microbiología';
  if (low.includes('trabajo social')) return 'Trabajo Social';
  if (low.includes('administracion de empresas')) return 'Administración de Empresas';
  if (low.includes('comercio y negocios') || low.includes('negocios internacionales')) return 'Comercio y Negocios Internacionales';
  if (low.includes('contaduria')) return 'Contaduría Pública';
  if (low.includes('ingenieria de sistemas')) return 'Ingeniería de Sistemas';
  if (low.includes('ingenieria industrial')) return 'Ingeniería Industrial';
  if (low.includes('ingenieria multimedia')) return 'Ingeniería Multimedia';
  if (low.includes('ingenieria mecanica')) return 'Ingeniería Mecánica';
  if (low.includes('ingenieria biomedica')) return 'Ingeniería Biomédica';
  if (low.includes('ingenieria civil')) return 'Ingeniería Civil';
  // Title-case clean fallback
  return s
    .toLowerCase()
    .replace(/(^|\s)\S/g, (t) => t.toUpperCase())
    .replace(/\b(De|Del|La|Las|Los|Y|En)\b/g, (w) => w.toLowerCase());
}

function normalizeDoi(raw?: string | null): string | null {
  if (!raw) return null;
  const s = String(raw)
    .trim()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
    .replace(/^doi:\s*/i, '')
    .replace(/[.,;\s]+$/, '')
    .toLowerCase();
  return /^10\.\d{4,9}\/\S+$/.test(s) ? s : null;
}

export async function syncApcScopusSdgsLive(onlyMissing = true): Promise<{
  processed: number;
  updatedAuroraDoi: number;
  updatedScopusAbs: number;
  updatedEditorial: number;
}> {
  const admin = getRelationalAdminClient();
  const rows = await fetchAllPgRows<any>(
    admin,
    'apc_payments',
    'id, articulo, revista, scopus_eid, scopus_doi, sdg_goals, sdg_source, payload'
  );
  const targets = onlyMissing
    ? rows.filter((r) => !Array.isArray(r.sdg_goals) || r.sdg_goals.length === 0 || (!r.sdg_source && r.scopus_doi))
    : rows;

  if (targets.length === 0) {
    return { processed: 0, updatedAuroraDoi: 0, updatedScopusAbs: 0, updatedEditorial: 0 };
  }

  const doiMap = new Map<string, any[]>();
  for (const r of targets) {
    const d = normalizeDoi(r.scopus_doi) || normalizeDoi(r.payload?.link_publicacion);
    if (d) {
      r._normDoi = d;
      if (!doiMap.has(d)) doiMap.set(d, []);
      doiMap.get(d)!.push(r);
    }
  }

  const allDois = Array.from(doiMap.keys());
  const oaByDoi = new Map<string, Array<{ sdg: number; score: number; label: string }>>();
  for (let i = 0; i < allDois.length; i += 35) {
    const chunk = allDois.slice(i, i + 35);
    const filter = chunk.map((d) => `https://doi.org/${d}`).join('|');
    const url = `https://api.openalex.org/works?filter=doi:${encodeURIComponent(filter)}&per-page=50&select=doi,sustainable_development_goals`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'PubManagerUnisimon/2.0 (mailto:dptopublicaciones@unisimon.edu.co)' },
      cache: 'no-store',
    }).catch(() => null);
    if (res && res.ok) {
      const json = await res.json();
      for (const w of json.results || []) {
        const wd = normalizeDoi(w.doi);
        if (!wd) continue;
        const sdgs = Array.isArray(w.sustainable_development_goals)
          ? w.sustainable_development_goals
              .map((g: any) => {
                const m = String(g.id || '').match(/\/sdg\/(\d+)$/);
                return m ? { sdg: Number(m[1]), score: Number(g.score || 0), label: g.display_name || '' } : null;
              })
              .filter((g: any): g is { sdg: number; score: number; label: string } => Boolean(g && g.sdg >= 1 && g.sdg <= 17 && g.score >= 0.3))
              .sort((a: any, b: any) => b.score - a.score)
          : [];
        if (sdgs.length > 0) oaByDoi.set(wd, sdgs);
      }
    }
  }

  let updatedAuroraDoi = 0;
  let updatedScopusAbs = 0;
  let updatedEditorial = 0;
  const nowIso = new Date().toISOString();

  for (const r of targets) {
    let details: Array<{ sdg: number; score: number; label: string }> = [];
    let source: string | null = null;

    if (r._normDoi && oaByDoi.has(r._normDoi)) {
      details = oaByDoi.get(r._normDoi)!;
      source = 'SCOPUS_AURORA_DOI';
      updatedAuroraDoi++;
    } else if (r.scopus_eid) {
      const els = await elsevierFetchJson(
        `https://api.elsevier.com/content/search/scopus?query=${encodeURIComponent(`EID(${r.scopus_eid})`)}&count=1&view=COMPLETE`
      );
      const entry = els.ok ? els.data?.['search-results']?.entry?.[0] : null;
      if (entry) {
        const blob = [entry['dc:title'], entry['dc:description'], entry.authkeywords, r.articulo, r.revista]
          .filter(Boolean)
          .join(' ');
        const goals = classifyTextIntoSdgs(blob, 3);
        if (goals.length > 0) {
          details = goals.map((g) => ({
            sdg: g,
            score: 0.7,
            label: OFFICIAL_17_SDGS.find((s) => s.sdg === g)?.shortTitle || `ODS ${g}`,
          }));
          source = 'SCOPUS_ABSTRACT_ELS';
          updatedScopusAbs++;
        }
      }
    }

    if (details.length === 0) {
      const goals = classifyTextIntoSdgs(`${r.articulo || ''} ${r.revista || ''}`, 2);
      if (goals.length > 0) {
        details = goals.map((g) => ({
          sdg: g,
          score: 0.55,
          label: OFFICIAL_17_SDGS.find((s) => s.sdg === g)?.shortTitle || `ODS ${g}`,
        }));
        source = 'EDITORIAL_NLP';
        updatedEditorial++;
      }
    }

    const sdgGoals = details.map((d) => d.sdg);
    if (sdgGoals.length > 0) {
      await admin
        .from('apc_payments')
        .update({
          sdg_goals: sdgGoals,
          sdg_source: source,
          sdg_details: details,
          sdg_updated_at: nowIso,
          payload: {
            ...(r.payload || {}),
            sdg_goals: sdgGoals,
            sdg_source: source,
            sdg_details: details,
          },
        })
        .eq('id', r.id);
    }
  }

  return {
    processed: targets.length,
    updatedAuroraDoi,
    updatedScopusAbs,
    updatedEditorial,
  };
}

export async function buildCnaAndSdgIntelligence(options?: {
  windowYears?: number;
  facultyScope?: string | null;
}) {
  const admin = getRelationalAdminClient();
  const windowYears = options?.windowYears === 5 ? 5 : 7;
  const currentYear = new Date().getFullYear();
  const minYear = currentYear - windowYears + 1; // e.g., 2020..2026 for 7y, 2022..2026 for 5y
  const facultyScope = options?.facultyScope || null;

  const [docentesPack, apcRows, bookRows, bookCatalogRows, facultiesRows, dossierRows] = await Promise.all([
    loadDocentes360FromPg(admin),
    fetchAllPgRows<any>(
      admin,
      'apc_payments',
      'id, year, investigador, cedula, facultad, programa_academico, grupo_investigacion, articulo, revista, issn, cuartil, valor_pagado_pesos, estado_final, estado_solicitud, en_scopus, en_scopus_afid_unisimon, scopus_eid, scopus_doi, scopus_cited_by, sdg_goals, sdg_source, sdg_details, payload'
    ),
    fetchAllPgRows<any>(
      admin,
      'books',
      'id, code, title, subtitle, book_type, faculty_id, isbn_digital, isbn_print, doi, year_published, status, current_stage, thema, materia_dewey, synopsis_es, keywords_es, has_credit_cert, has_endorsement_cert, has_peer_eval, sdg_goals'
    ),
    fetchAllPgRows<any>(admin, 'v_books_catalog', 'id, author_names, faculty_name'),
    fetchAllPgRows<any>(admin, 'faculties', 'id, name'),
    fetchAllPgRows<any>(
      admin,
      'manuscript_dossiers',
      'id, article_code, year, author_name, doc_id, faculty_name, title, journal_name, quartile, in_scopus, payload'
    ),
  ]);

  const facIdToName = new Map<string, string>(facultiesRows.map((f: any) => [f.id, f.name]));
  const catalogByBookId = new Map<string, any>(bookCatalogRows.map((c: any) => [c.id, c]));
  const docentes = docentesPack.docentes || [];

  // Lookup researcher -> { program, faculty }
  const resByCedula = new Map<string, any>();
  const resById = new Map<string, any>();
  const resByName = new Map<string, any>();
  for (const d of docentes) {
    if (d.researcherDbId) resById.set(d.researcherDbId, d);
    if (d.id) resById.set(d.id, d);
    const ced = cleanDigits(d.docId || d.docIdAlt);
    if (ced) resByCedula.set(ced, d);
    const nk = normKey(d.name || d.legalName);
    if (nk) resByName.set(nk, d);
  }

  // Filter valid APC articles inside window
  const validApc = apcRows.filter((p) => {
    if (isExcludedApc(p.estado_final) || isExcludedApc(p.estado_solicitud)) return false;
    const yr = Number(p.year || 0);
    if (yr < minYear) return false;
    const canonFac = normalizeUnisimonFaculty(p.facultad, p.programa_academico || '', {
      fallback: p.facultad || 'Ciencias de la Salud',
    });
    p._canonFaculty = canonFac;
    if (facultyScope && canonFac !== facultyScope) return false;
    return true;
  });

  // Enrich APC SDG array (respecting Scopus/Aurora DOI tags first!)
  const enrichedArticles = validApc.map((p) => {
    const res =
      (cleanDigits(p.cedula) ? resByCedula.get(cleanDigits(p.cedula)!) : null) ||
      resByName.get(normKey(p.investigador));
    const program = normalizeAcademicProgram(p.programa_academico || res?.program, p._canonFaculty);

    let sdgs: number[] = Array.isArray(p.sdg_goals) && p.sdg_goals.length > 0 ? p.sdg_goals : [];
    let sdgSource: string = p.sdg_source || 'EDITORIAL_NLP';
    if (sdgs.length === 0) {
      sdgs = classifyTextIntoSdgs(`${p.articulo || ''} ${p.revista || ''} ${program}`, 2);
      sdgSource = 'EDITORIAL_NLP';
    }

    return {
      id: p.id,
      year: Number(p.year || currentYear),
      title: p.articulo || 'Sin título',
      author: p.investigador || 'Investigador Unisimón',
      cedula: p.cedula || null,
      faculty: p._canonFaculty,
      program,
      group: p.grupo_investigacion || res?.groupName || null,
      journal: p.revista || 'N/D',
      quartile: p.cuartil || 'S/C',
      inScopus: Boolean(p.en_scopus),
      hasUnisimonAfid: Boolean(p.en_scopus_afid_unisimon),
      eid: p.scopus_eid || null,
      doi: p.scopus_doi || null,
      citations: Number(p.scopus_cited_by || 0),
      sdgs,
      sdgSource,
      sdgDetails: Array.isArray(p.sdg_details) ? p.sdg_details : [],
    };
  });

  // Filter Books inside window
  const validBooks = bookRows
    .map((b) => {
      const catRec = catalogByBookId.get(b.id);
      const rawFac = catRec?.faculty_name || (b.faculty_id ? facIdToName.get(b.faculty_id) || '' : '');
      const canonFac = rawFac
        ? normalizeUnisimonFaculty(rawFac, '', { fallback: rawFac })
        : 'Ciencias Jurídicas y Sociales';
      const authorNamesStr = String(catRec?.author_names || '').trim();
      const splitAuthors = authorNamesStr
        ? authorNamesStr.split(/[;,]/).map((s) => s.trim()).filter(Boolean)
        : [];
      let detectedProgram: string | null = null;
      for (const aName of splitAuthors) {
        const rm = resByName.get(normKey(aName));
        if (rm && rm.program) {
          detectedProgram = rm.program;
          break;
        }
      }
      const program = normalizeAcademicProgram(detectedProgram, canonFac);
      const sdgs =
        Array.isArray(b.sdg_goals) && b.sdg_goals.length > 0
          ? b.sdg_goals
          : classifyTextIntoSdgs(
              [b.title, b.subtitle, b.synopsis_es, b.keywords_es, b.thema, b.materia_dewey, program]
                .filter(Boolean)
                .join(' '),
              2
            );
      const minciencias4of4 = Boolean(
        (b.isbn_digital || b.isbn_print) && b.has_peer_eval && b.has_endorsement_cert && b.has_credit_cert
      );
      return {
        id: b.id,
        code: b.code,
        year: Number(b.year_published || 0),
        title: b.title || 'Sin título',
        bookType: b.book_type || 'Libro resultado de investigación',
        authors: authorNamesStr || 'Autor Institucional Unisimón',
        faculty: canonFac,
        program,
        isbn: b.isbn_digital || b.isbn_print || 'En trámite',
        doi: b.doi || null,
        minciencias4of4,
        sdgs,
      };
    })
    .filter((b) => {
      if (b.year > 0 && b.year < minYear) return false;
      if (facultyScope && b.faculty !== facultyScope) return false;
      return true;
    });

  // Student formative co-authorship from manuscript_dossiers
  const studentCoauthored = dossierRows.filter((d) => {
    const yr = Number(d.year || 0);
    if (yr > 0 && yr < minYear) return false;
    if (facultyScope && d.faculty_name !== facultyScope) return false;
    const p = d.payload || {};
    return Boolean(p.hasStudents || (Array.isArray(p.studentAuthors) && p.studentAuthors.length > 0));
  });

  // 1. Build 17-SDG Institutional Matrix
  const sdgSummary = OFFICIAL_17_SDGS.map((def) => {
    const arts = enrichedArticles.filter((a) => a.sdgs.includes(def.sdg));
    const bks = validBooks.filter((b) => b.sdgs.includes(def.sdg));
    const scopusVerifiedArts = arts.filter(
      (a) =>
        a.sdgSource === 'DIMENSIONS_AI_SDG' ||
        a.sdgSource === 'SCOPUS_AURORA_DOI' ||
        a.sdgSource === 'SCOPUS_ABSTRACT_ELS'
    );
    const q1q2Arts = arts.filter((a) => a.quartile === 'Q1' || a.quartile === 'Q2');
    const citations = arts.reduce((acc, a) => acc + a.citations, 0);
    return {
      ...def,
      articlesCount: arts.length,
      scopusVerifiedArticlesCount: scopusVerifiedArts.length,
      booksCount: bks.length,
      totalOutputs: arts.length + bks.length,
      q1q2Count: q1q2Arts.length,
      citations,
      topExamples: [
        ...arts.slice(0, 3).map((a) => ({
          kind: 'ARTICULO' as const,
          year: a.year,
          title: a.title,
          author: a.author,
          program: a.program,
          source: a.sdgSource,
          doi: a.doi,
        })),
        ...bks.slice(0, 2).map((b) => ({
          kind: 'LIBRO' as const,
          year: b.year,
          title: b.title,
          author: b.authors,
          program: b.program,
          source: 'EDITORIAL_SELLO',
          doi: b.doi,
        })),
      ],
    };
  });

  // 2. Build CNA Accreditation Dossiers per Academic Program
  const programMap = new Map<
    string,
    {
      program: string;
      faculty: string;
      researchers: any[];
      articles: typeof enrichedArticles;
      books: typeof validBooks;
      studentWorksCount: number;
    }
  >();

  const ensureProg = (prog: string, fac: string) => {
    if (!programMap.has(prog)) {
      programMap.set(prog, {
        program: prog,
        faculty: fac,
        researchers: [],
        articles: [],
        books: [],
        studentWorksCount: 0,
      });
    }
    return programMap.get(prog)!;
  };

  for (const d of docentes) {
    const fac = normalizeUnisimonFaculty(d.faculty, d.program || '', {
      fallback: d.faculty || 'Ciencias de la Salud',
    });
    if (facultyScope && fac !== facultyScope) continue;
    const prog = normalizeAcademicProgram(d.program, fac);
    ensureProg(prog, fac).researchers.push(d);
  }

  for (const a of enrichedArticles) {
    ensureProg(a.program, a.faculty).articles.push(a);
  }
  for (const b of validBooks) {
    ensureProg(b.program, b.faculty).books.push(b);
  }
  for (const sw of studentCoauthored) {
    const res =
      (cleanDigits(sw.doc_id) ? resByCedula.get(cleanDigits(sw.doc_id)!) : null) ||
      resByName.get(normKey(sw.author_name));
    const fac = sw.faculty_name || 'Ciencias de la Salud';
    const prog = normalizeAcademicProgram(res?.program, fac);
    ensureProg(prog, fac).studentWorksCount++;
  }

  const programs = Array.from(programMap.values())
    .map((entry) => {
      const q1q2 = entry.articles.filter((a) => a.quartile === 'Q1' || a.quartile === 'Q2').length;
      const scopusIndexed = entry.articles.filter((a) => a.inScopus).length;
      const citations = entry.articles.reduce((s, a) => s + a.citations, 0);
      const mincBooks = entry.books.filter((b) => b.minciencias4of4).length;

      let senior = 0;
      let asociado = 0;
      let junior = 0;
      for (const r of entry.researchers) {
        const cat = String(r.categoryMinciencias || '').toUpperCase();
        if (cat.includes('SENIOR') || cat === 'IS') senior++;
        else if (cat.includes('ASOCIAD') || cat === 'IA') asociado++;
        else if (cat.includes('JUNIOR') || cat === 'IJ') junior++;
      }

      const sdgCounts = new Map<number, number>();
      for (const a of entry.articles) {
        for (const g of a.sdgs) sdgCounts.set(g, (sdgCounts.get(g) || 0) + 1);
      }
      for (const b of entry.books) {
        for (const g of b.sdgs) sdgCounts.set(g, (sdgCounts.get(g) || 0) + 1);
      }
      const topSdgs = Array.from(sdgCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([sdg, count]) => ({
          sdg,
          code: `ODS ${sdg}`,
          title: OFFICIAL_17_SDGS.find((s) => s.sdg === sdg)?.shortTitle || `ODS ${sdg}`,
          color: OFFICIAL_17_SDGS.find((s) => s.sdg === sdg)?.color || '#0F766E',
          count,
        }));

      return {
        program: entry.program,
        faculty: entry.faculty,
        researchersCount: entry.researchers.length,
        categorizedBreakdown: { senior, asociado, junior, totalCategorized: senior + asociado + junior },
        articlesCount: entry.articles.length,
        scopusIndexedCount: scopusIndexed,
        q1q2Count: q1q2,
        q1q2Pct: entry.articles.length > 0 ? Math.round((q1q2 / entry.articles.length) * 1000) / 10 : 0,
        totalCitations: citations,
        booksCount: entry.books.length,
        booksMinciencias4of4Count: mincBooks,
        totalOutputs: entry.articles.length + entry.books.length,
        studentCoauthoredCount: entry.studentWorksCount,
        topSdgs,
        articles: entry.articles.sort((a, b) => b.year - a.year || b.citations - a.citations),
        books: entry.books.sort((a, b) => b.year - a.year),
      };
    })
    .filter((p) => p.totalOutputs > 0 || p.researchersCount >= 3)
    .sort((a, b) => b.totalOutputs - a.totalOutputs || b.researchersCount - a.researchersCount);

  const scopusAuroraVerifiedCount = enrichedArticles.filter(
    (a) => a.sdgSource === 'SCOPUS_AURORA_DOI' || a.sdgSource === 'DIMENSIONS_AI_SDG'
  ).length;
  const scopusAbstractVerifiedCount = enrichedArticles.filter((a) => a.sdgSource === 'SCOPUS_ABSTRACT_ELS').length;
  const multiSdgArticlesCount = enrichedArticles.filter((a) => a.sdgs.length >= 2).length;

  return {
    generatedAt: new Date().toISOString(),
    windowYears,
    periodLabel: `${minYear}–${currentYear}`,
    facultyScope,
    faculties: OFFICIAL_UNISIMON_FACULTIES,
    provenanceSummary: {
      totalArticlesEvaluated: enrichedArticles.length,
      scopusAuroraDoiVerified: scopusAuroraVerifiedCount,
      scopusElsevierAbstractVerified: scopusAbstractVerifiedCount,
      editorialNlpFallback:
        enrichedArticles.length - scopusAuroraVerifiedCount - scopusAbstractVerifiedCount,
      multiSdgArticlesCount,
      totalBooksEvaluated: validBooks.length,
    },
    sdgSummary,
    programs,
  };
}
