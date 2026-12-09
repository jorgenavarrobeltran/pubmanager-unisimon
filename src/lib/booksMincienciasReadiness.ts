/**
 * Pre-Validador de Alistamiento Minciencias 2024 (0–100%) para el Catálogo de Libros.
 *
 * Cruza en vivo los metadatos enriquecidos de `public.v_books_catalog` con los
 * certificados oficiales expedidos/atendidos en `public.certificates`, respetando
 * las reglas normativas institucionales de Ediciones Universidad Simón Bolívar.
 */

export type BookMincienciasReadinessTier =
  | 'LISTO_100'
  | 'SUBSANABLE'
  | 'BRECHA_CRITICA'
  | 'NO_APLICA_NO_ESP';

export interface BookMincienciasCheckpoint {
  id: string;
  label: string;
  weight: number;
  passed: boolean;
  detail: string;
}

export interface BookMincienciasReadiness {
  scorePct: number;
  tier: BookMincienciasReadinessTier;
  tierLabel: string;
  checkpoints: BookMincienciasCheckpoint[];
  passedChecks: string[];
  missingChecks: string[];
  issuedCertsCount: number;
  matchedCertTypes: string[];
}

export interface MatchedBookCertificate {
  certificate_type: string;
  status: string;
}

export interface CertificateCatalogRow {
  id?: string | null;
  certificate_type?: string | null;
  status?: string | null;
  title_reference?: string | null;
  generated_data?: Record<string, unknown> | null;
}

export interface BookCertificatesLookupIndex {
  byIsbn: Map<string, IndexedCertificateEntry[]>;
  byTitle: Map<string, IndexedCertificateEntry[]>;
}

interface IndexedCertificateEntry {
  uid: string;
  certificate_type: string;
  status: string;
}

function hasNonEmptyText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function parseOptionalPageCount(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value.trim());
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

/**
 * Normaliza un texto en minúsculas sin tildes ni signos de puntuación para cruces exactos.
 */
export function normalizeTextForMatch(raw: unknown): string {
  if (!hasNonEmptyText(raw)) return '';
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Extrae uno o varios ISBN limpios (sin guiones ni espacios, 10 a 13 caracteres)
 * desde un campo textual que puede contener uno o dos ISBN separados.
 */
export function extractCleanIsbns(raw: unknown): string[] {
  if (!hasNonEmptyText(raw)) return [];
  const results = new Set<string>();

  const segments = raw.split(/[/,;|]+/);
  for (const seg of segments) {
    const cleaned = seg.replace(/[^0-9xX]/g, '').toUpperCase();
    if (cleaned.length >= 10 && cleaned.length <= 13) {
      results.add(cleaned);
    }
  }

  const patternMatches = raw.match(/97[89][0-9\-–\s]{10,17}|[0-9]{9}[0-9xX]/g);
  if (patternMatches) {
    for (const token of patternMatches) {
      const cleaned = token.replace(/[^0-9xX]/g, '').toUpperCase();
      if (cleaned.length >= 10 && cleaned.length <= 13) {
        results.add(cleaned);
      }
    }
  }

  return Array.from(results);
}

/**
 * Construye un índice en memoria O(M) de certificados expedidos/atendidos
 * por ISBN limpio y por título normalizado sin tildes.
 */
export function buildBookCertificatesIndex(
  certificates: CertificateCatalogRow[],
): BookCertificatesLookupIndex {
  const byIsbn = new Map<string, IndexedCertificateEntry[]>();
  const byTitle = new Map<string, IndexedCertificateEntry[]>();

  const pushToMap = (
    map: Map<string, IndexedCertificateEntry[]>,
    key: string,
    entry: IndexedCertificateEntry,
  ) => {
    const existing = map.get(key);
    if (existing) {
      existing.push(entry);
    } else {
      map.set(key, [entry]);
    }
  };

  for (let idx = 0; idx < certificates.length; idx++) {
    const row = certificates[idx];
    const certType = hasNonEmptyText(row.certificate_type)
      ? row.certificate_type.trim()
      : '';
    const certStatus = hasNonEmptyText(row.status) ? row.status.trim() : '';
    if (!certType || !certStatus) continue;

    const entry: IndexedCertificateEntry = {
      uid: hasNonEmptyText(row.id) ? row.id : `cert-${idx}`,
      certificate_type: certType,
      status: certStatus,
    };

    const gen =
      row.generated_data && typeof row.generated_data === 'object'
        ? row.generated_data
        : null;

    const isbnCandidates: unknown[] = gen
      ? [
          gen.isbn_digital,
          gen.isbn_impreso,
          gen.isbn_print,
          gen.codigo_issn_isbn,
          gen.isbn_deposito,
          gen.isbn,
        ]
      : [];

    const seenIsbns = new Set<string>();
    for (const candidate of isbnCandidates) {
      for (const isbn of extractCleanIsbns(candidate)) {
        if (!seenIsbns.has(isbn)) {
          seenIsbns.add(isbn);
          pushToMap(byIsbn, isbn, entry);
        }
      }
    }

    const titleCandidates: unknown[] = [
      row.title_reference,
      gen?.libro_titulo,
      gen?.titulo_publicacion,
      gen?.titulo_obra,
      gen?.titulo_boletin,
    ];

    const seenTitles = new Set<string>();
    for (const candidate of titleCandidates) {
      const normalizedTitle = normalizeTextForMatch(candidate);
      if (normalizedTitle.length >= 4 && !seenTitles.has(normalizedTitle)) {
        seenTitles.add(normalizedTitle);
        pushToMap(byTitle, normalizedTitle, entry);
      }
    }
  }

  return { byIsbn, byTitle };
}

/**
 * Empareja en O(1) los certificados expedidos/atendidos asociados a un libro
 * usando ISBN limpio (digital o impreso) y título normalizado sin tildes.
 */
export function matchCertificatesForBook(
  book: Record<string, unknown>,
  index: BookCertificatesLookupIndex,
): MatchedBookCertificate[] {
  const matchedByUid = new Map<string, MatchedBookCertificate>();

  const bookIsbns = [
    ...extractCleanIsbns(book.isbn_digital),
    ...extractCleanIsbns(book.isbn_print),
  ];

  for (const isbn of bookIsbns) {
    const hits = index.byIsbn.get(isbn);
    if (!hits) continue;
    for (const hit of hits) {
      if (!matchedByUid.has(hit.uid)) {
        matchedByUid.set(hit.uid, {
          certificate_type: hit.certificate_type,
          status: hit.status,
        });
      }
    }
  }

  const titleKeys = new Set<string>();
  const primaryTitle = normalizeTextForMatch(book.title);
  if (primaryTitle.length >= 4) {
    titleKeys.add(primaryTitle);
  }
  if (hasNonEmptyText(book.title) && hasNonEmptyText(book.subtitle)) {
    const fullTitle = normalizeTextForMatch(`${book.title} ${book.subtitle}`);
    if (fullTitle.length >= 4) {
      titleKeys.add(fullTitle);
    }
  }

  for (const tKey of titleKeys) {
    const hits = index.byTitle.get(tKey);
    if (!hits) continue;
    for (const hit of hits) {
      if (!matchedByUid.has(hit.uid)) {
        matchedByUid.set(hit.uid, {
          certificate_type: hit.certificate_type,
          status: hit.status,
        });
      }
    }
  }

  return Array.from(matchedByUid.values());
}

function isNonSpecializedPublication(
  book: Record<string, unknown>,
  pageCount: number | null,
): { isNoEsp: boolean; reason: string } {
  if (pageCount !== null && pageCount > 0 && pageCount < 49) {
    return {
      isNoEsp: true,
      reason: `Extensión registrada de ${pageCount} páginas (< 49 págs. exigidas para Libro de Investigación LIB).`,
    };
  }

  const normBookType = normalizeTextForMatch(book.book_type);
  const normTipo = normalizeTextForMatch(book.tipo_minciencias);
  const normSubtipo = normalizeTextForMatch(book.subtipo_minciencias);
  const combinedMinciencias = `${normTipo} ${normSubtipo}`.trim();

  const isExplicitSpecializedManual =
    combinedMinciencias.includes('especializad') ||
    combinedMinciencias.includes('man gui');

  if (
    combinedMinciencias.includes('no especializad') ||
    combinedMinciencias.includes('pub ne') ||
    combinedMinciencias.includes('no esp') ||
    combinedMinciencias.includes('cartilla') ||
    combinedMinciencias.includes('boletin') ||
    combinedMinciencias.includes('folleto')
  ) {
    return {
      isNoEsp: true,
      reason:
        'Tipología declarada como Publicación No Especializada (Cartilla / Manual no especializado / Boletín).',
    };
  }

  if (
    normBookType === 'cartilla' ||
    normBookType === 'no especializada' ||
    normBookType === 'boletin' ||
    (normBookType === 'cartilla manual' && !isExplicitSpecializedManual)
  ) {
    return {
      isNoEsp: true,
      reason:
        'Clasificada en catálogo como Cartilla / Publicación No Especializada (Tabla XIX Minciencias).',
    };
  }

  return { isNoEsp: false, reason: '' };
}

function isPeerReviewCertificateType(certType: string): boolean {
  const normalized = certType.trim().toLowerCase();
  return (
    normalized.startsWith('evaluacion-pares') ||
    normalized === 'cert-institucional-editorial'
  );
}

function isEndorsementOrCreditCertificateType(certType: string): boolean {
  const normalized = certType.trim().toLowerCase();
  return (
    normalized.startsWith('aval-') ||
    normalized.startsWith('creditos-') ||
    normalized.startsWith('libro-formacion') ||
    normalized.startsWith('manual-guia-especializada') ||
    normalized.startsWith('cert-editorial-') ||
    normalized.startsWith('erl-revista-libro')
  );
}

function isNoEspCertificateType(certType: string): boolean {
  const normalized = certType.trim().toLowerCase();
  return (
    normalized.startsWith('pub-no-especializada') ||
    normalized.startsWith('boletin-divulgativo')
  );
}

/**
 * Evalúa el nivel de alistamiento Minciencias 2024 (0–100%) de una obra del catálogo.
 */
export function evaluateBookMincienciasReadiness(
  book: Record<string, unknown>,
  matchedCerts: Array<{ certificate_type: string; status: string }>,
): BookMincienciasReadiness {
  const pageCount = parseOptionalPageCount(book.page_count);
  const issuedCertsCount = matchedCerts.length;
  const matchedCertTypes = Array.from(
    new Set(
      matchedCerts
        .map((c) => c.certificate_type?.trim())
        .filter((v): v is string => Boolean(v)),
    ),
  );

  const authorNamesCount = Array.isArray(book.author_names)
    ? book.author_names.filter((n) => hasNonEmptyText(n)).length
    : 0;
  const numAuthors = Math.max(
    Number(book.num_authors || 0),
    authorNamesCount,
  );

  const hasDigitalIsbn = extractCleanIsbns(book.isbn_digital).length > 0;
  const hasPrintIsbn = extractCleanIsbns(book.isbn_print).length > 0;
  const hasAnyIsbn =
    hasDigitalIsbn ||
    hasPrintIsbn ||
    hasNonEmptyText(book.isbn_digital) ||
    hasNonEmptyText(book.isbn_print);

  const hasBongaUrl = hasNonEmptyText(book.repository_url);
  const hasDoi = hasNonEmptyText(book.doi);

  // 1. Regla normativa ediciones-unisimon: Cartillas / Boletines / < 49 páginas -> NO_ESP
  const noEspCheck = isNonSpecializedPublication(book, pageCount);
  if (noEspCheck.isNoEsp) {
    const hasNoEspCert =
      matchedCerts.some((c) => isNoEspCertificateType(c.certificate_type)) ||
      book.has_endorsement_cert === true ||
      issuedCertsCount > 0;

    const withinStrictCap =
      pageCount !== null && pageCount > 0 ? pageCount <= 25 : true;

    const noEspCheckpoints: BookMincienciasCheckpoint[] = [
      {
        id: 'no_esp_encuadre',
        label: 'Encuadre normativo NO_ESP (Excluida de LIB)',
        weight: 30,
        passed: true,
        detail: `${noEspCheck.reason} Se certifica por vía de Divulgación Pública (NO_ESP / BOL) sin riesgo de rechazo como LIB.`,
      },
      {
        id: 'no_esp_tope_paginas',
        label: 'Control de extensión Tabla XIX (Cartilla ≤ 25p / Manual ≤ 20p / Boletín ≤ 8p)',
        weight: 15,
        passed: withinStrictCap,
        detail:
          pageCount !== null && pageCount > 0
            ? withinStrictCap
              ? `${pageCount} páginas registradas dentro del rango de publicación no especializada.`
              : `${pageCount} páginas registradas (supera 25 págs. de Cartilla pero es < 49 págs. de LIB; revisar subtipología).`
            : 'Extensión pendiente de precisar en metadatos para validar tope Tabla XIX.',
      },
      {
        id: 'no_esp_autoria',
        label: 'Autoría y créditos institucionales',
        weight: 15,
        passed: numAuthors >= 1,
        detail:
          numAuthors >= 1
            ? `${numAuthors} autor(es) o compilador(es) vinculado(s).`
            : 'Pendiente vincular autor(es) en el expediente del producto.',
      },
      {
        id: 'no_esp_bonga',
        label: 'Circulación abierta en Repositorio Bonga / URI pública',
        weight: 20,
        passed: hasBongaUrl || hasDoi,
        detail: hasBongaUrl
          ? 'URL pública en Repositorio Institucional Bonga verificada.'
          : hasDoi
            ? 'Identificador DOI de consulta pública registrado.'
            : 'Recomendado sincronizar enlace público en Repositorio Bonga.',
      },
      {
        id: 'no_esp_identificador',
        label: 'Identificador editorial o depósito institucional',
        weight: 10,
        passed: hasAnyIsbn || hasNonEmptyText(book.deposit_number) || hasNonEmptyText(book.code),
        detail: hasAnyIsbn
          ? 'ISBN registrado en catálogo.'
          : hasNonEmptyText(book.deposit_number)
            ? `Depósito / registro ${book.deposit_number} asociado.`
            : 'Identificado por código interno del catálogo editorial.',
      },
      {
        id: 'no_esp_constancia',
        label: 'Constancia de Publicación No Especializada (Jefatura)',
        weight: 10,
        passed: hasNoEspCert,
        detail: hasNoEspCert
          ? 'Constancia oficial expedida o validada en SIGED.'
          : 'Puede expedirse bajo demanda en /certificates (Producto 4 · NO_ESP o Producto 8 · BOL).',
      },
    ];

    return {
      scorePct: 100,
      tier: 'NO_APLICA_NO_ESP',
      tierLabel: 'No Especializada (NO_ESP)',
      checkpoints: noEspCheckpoints,
      passedChecks: noEspCheckpoints
        .filter((c) => c.passed)
        .map((c) => c.label),
      missingChecks: noEspCheckpoints
        .filter((c) => !c.passed)
        .map((c) => c.label),
      issuedCertsCount,
      matchedCertTypes,
    };
  }

  // 2. Evaluación ponderada de 6 requisitos (0–100%) para LIB / CAP_LIB / LIB_FOR / LIB_DIV / MAN_GUI
  const hasValidExtension =
    pageCount === null || pageCount === 0 || pageCount >= 49;
  const autoriaExtensionPassed = numAuthors >= 1 && hasValidExtension;

  const hasPeerEvalFlag = book.has_peer_eval === true;
  const hasCommitteeAct = hasNonEmptyText(book.editorial_committee_act);
  const hasPeerEvalCert = matchedCerts.some((c) =>
    isPeerReviewCertificateType(c.certificate_type),
  );
  const paresComitePassed = hasPeerEvalFlag || hasCommitteeAct || hasPeerEvalCert;

  const bongaDoiPassed = hasBongaUrl || hasDoi;

  const hasBothDbCertFlags =
    book.has_endorsement_cert === true && book.has_credit_cert === true;
  const hasIssuedAvalOrCreditCert = matchedCerts.some((c) =>
    isEndorsementOrCreditCertificateType(c.certificate_type),
  );
  const avalesCertificadosPassed =
    hasBothDbCertFlags || hasIssuedAvalOrCreditCert;

  const hasGroupCode = hasNonEmptyText(book.research_group_code);
  const hasDepositNumber = hasNonEmptyText(book.deposit_number);
  const hasDimensions = hasNonEmptyText(book.dimensions_id);
  const trazabilidadPassed = hasGroupCode || hasDepositNumber || hasDimensions;

  const checkpoints: BookMincienciasCheckpoint[] = [
    {
      id: 'isbn',
      label: 'Registro ISBN Oficial (Cámara Colombiana del Libro)',
      weight: 20,
      passed: hasAnyIsbn,
      detail:
        hasDigitalIsbn && hasPrintIsbn
          ? 'ISBN Digital e ISBN Impreso registrados y conciliados.'
          : hasDigitalIsbn
            ? 'ISBN Digital oficial registrado.'
            : hasPrintIsbn
              ? 'ISBN Impreso oficial registrado.'
              : hasAnyIsbn
                ? 'ISBN registrado en metadatos del libro.'
                : 'Falta registrar ISBN Digital o Impreso validado ante la Cámara Colombiana del Libro.',
    },
    {
      id: 'autoria_extension',
      label: 'Autoría Vinculada y Extensión Válida',
      weight: 15,
      passed: autoriaExtensionPassed,
      detail: autoriaExtensionPassed
        ? pageCount !== null && pageCount >= 49
          ? `${numAuthors} autor(es) vinculado(s) · ${pageCount} páginas verificadas (≥ 49 págs.).`
          : `${numAuthors} autor(es) vinculado(s) en expediente editorial.`
        : numAuthors < 1
          ? 'Sin autores vinculados en el expediente relacional del libro.'
          : 'Extensión inválida para libro especializado.',
    },
    {
      id: 'pares_comite',
      label: 'Evaluación por Pares Ciegos / Acta Comité Editorial',
      weight: 20,
      passed: paresComitePassed,
      detail: paresComitePassed
        ? [
            hasPeerEvalFlag ? 'Arbitraje por pares verificado' : null,
            hasCommitteeAct
              ? `Acta Comité Editorial (${String(book.editorial_committee_act).trim()})`
              : null,
            hasPeerEvalCert
              ? 'Constancia de evaluación por pares expedida'
              : null,
          ]
            .filter(Boolean)
            .join(' · ')
        : 'Pendiente marcar evaluación por pares, registrar Acta de Comité Editorial o expedir constancia en Certificados.',
    },
    {
      id: 'bonga_doi',
      label: 'Acceso Abierto Verificable (URI Bonga o DOI)',
      weight: 15,
      passed: bongaDoiPassed,
      detail:
        hasBongaUrl && hasDoi
          ? 'Handle persistente en Repositorio Bonga y DOI Crossref activos.'
          : hasBongaUrl
            ? 'URI oficial activa en Repositorio Institucional Bonga.'
            : hasDoi
              ? 'Identificador persistente DOI registrado.'
              : 'Sin URI en Repositorio Bonga ni DOI registrado (ejecuta Sync Bonga o edita metadatos).',
    },
    {
      id: 'avales_certificados',
      label: 'Aval Institucional y Certificado de Créditos / Financiación',
      weight: 20,
      passed: avalesCertificadosPassed,
      detail: avalesCertificadosPassed
        ? hasIssuedAvalOrCreditCert
          ? `${issuedCertsCount} certificado(s) oficial(es) expedido(s) en SIGED (${matchedCertTypes.join(', ')}).`
          : 'Aval Institucional de Tipología y Certificado de Créditos marcados en expediente.'
        : book.has_endorsement_cert === true && book.has_credit_cert !== true
          ? 'Cuenta con Aval Institucional, pero falta el Certificado de Créditos y Financiación.'
          : book.has_credit_cert === true && book.has_endorsement_cert !== true
            ? 'Cuenta con Certificado de Créditos, pero falta el Aval Institucional de Tipología.'
            : 'Pendiente expedir Aval Institucional / Créditos y Financiación en el módulo Certificados.',
    },
    {
      id: 'trazabilidad_impacto',
      label: 'Trazabilidad Scienti, Depósito Legal o Dimensions AI',
      weight: 10,
      passed: trazabilidadPassed,
      detail: trazabilidadPassed
        ? [
            hasGroupCode
              ? `Grupo ${String(book.research_group_code).trim()}`
              : null,
            hasDepositNumber
              ? `Depósito legal ${String(book.deposit_number).trim()}`
              : null,
            hasDimensions ? 'Indexado en Dimensions AI' : null,
          ]
            .filter(Boolean)
            .join(' · ')
        : 'Pendiente registrar código de grupo Scienti, número de depósito legal o indexación Dimensions AI.',
    },
  ];

  const scorePct = checkpoints.reduce(
    (sum, item) => sum + (item.passed ? item.weight : 0),
    0,
  );

  let tier: BookMincienciasReadinessTier;
  let tierLabel: string;

  if (scorePct === 100) {
    tier = 'LISTO_100';
    tierLabel = 'Listo 100% Minciencias';
  } else if (scorePct >= 65) {
    tier = 'SUBSANABLE';
    tierLabel = 'Brecha Subsanable (65–99%)';
  } else {
    tier = 'BRECHA_CRITICA';
    tierLabel = 'Brecha Crítica (< 65%)';
  }

  return {
    scorePct,
    tier,
    tierLabel,
    checkpoints,
    passedChecks: checkpoints.filter((c) => c.passed).map((c) => c.label),
    missingChecks: checkpoints.filter((c) => !c.passed).map((c) => c.label),
    issuedCertsCount,
    matchedCertTypes,
  };
}
