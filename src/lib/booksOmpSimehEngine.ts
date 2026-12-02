/**
 * Motor Libros 2.0 — Inspirado en PKP Open Monograph Press (OMP), SIMEH (Hipertexto)
 * y ERP Editorial Universitario + Blindaje Minciencias Colombia.
 */

export function escapeXml(raw?: string | number | null): string {
  if (raw === null || raw === undefined) return '';
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function cleanIsbn13(raw?: string | null): string {
  if (!raw) return '';
  return String(raw).replace(/[^0-9Xx]/g, '').toUpperCase();
}

export interface BookMetadataHealthResult {
  score: number; // 0 - 100
  tier: 'optimo_internacional' | 'completo_basico' | 'incompleto';
  doabReady: boolean;
  crossrefReady: boolean;
  missingFields: string[];
  breakdown: Array<{ key: string; label: string; earned: number; max: number; ok: boolean }>;
}

export function computeBookMetadataHealth(
  book: any,
  authorsCount?: number,
  orcidAuthorsCount?: number
): BookMetadataHealthResult {
  const hasIsbn = Boolean(cleanIsbn13(book.isbn_digital) || cleanIsbn13(book.isbn_print));
  const hasDoi = Boolean(book.doi && String(book.doi).trim().length >= 7);
  const effAuthors = authorsCount ?? Number(book.num_authors || (book.author_names?.length ?? 0));
  const hasAuthors = effAuthors > 0;
  const hasBonga = Boolean(book.repository_url && String(book.repository_url).trim());
  const hasSynopsis = Boolean((book.synopsis_es && String(book.synopsis_es).trim().length >= 30) || (book.notes && String(book.notes).trim().length >= 40));
  const hasSubjectCode = Boolean(book.thema || book.materia_dewey);
  const hasFaculty = Boolean(book.faculty_id || book.faculty_name);
  const hasResearchTrace = Boolean(book.project_name || book.research_group_code || book.tipo_minciencias);

  const breakdown = [
    { key: 'isbn', label: 'ISBN-13 Registrado (Cámara del Libro)', earned: hasIsbn ? 18 : 0, max: 18, ok: hasIsbn },
    { key: 'doi', label: 'Identificador Persistente DOI (Crossref)', earned: hasDoi ? 18 : 0, max: 18, ok: hasDoi },
    { key: 'bonga', label: 'Acceso Abierto Repositorio Bonga / URL', earned: hasBonga ? 16 : 0, max: 16, ok: hasBonga },
    {
      key: 'authors',
      label: 'Autoría Normalizada + Identificadores',
      earned: hasAuthors ? (orcidAuthorsCount && orcidAuthorsCount > 0 ? 14 : 11) : 0,
      max: 14,
      ok: hasAuthors,
    },
    { key: 'synopsis', label: 'Sinopsis Académica (ONIX / DOAB)', earned: hasSynopsis ? 12 : 0, max: 12, ok: hasSynopsis },
    { key: 'subject', label: 'Clasificación Temática Thema / Dewey', earned: hasSubjectCode ? 10 : 0, max: 10, ok: hasSubjectCode },
    { key: 'faculty_project', label: 'Trazabilidad Facultad y Proyecto / Minciencias', earned: (hasFaculty ? 6 : 0) + (hasResearchTrace ? 6 : 0), max: 12, ok: hasFaculty && hasResearchTrace },
  ];

  const score = breakdown.reduce((s, b) => s + b.earned, 0);
  const missingFields = breakdown.filter((b) => !b.ok).map((b) => b.label);
  const doabReady = hasIsbn && hasBonga && book.open_access !== false;
  const crossrefReady = hasIsbn && hasAuthors && Boolean(book.year_published);

  const tier =
    score >= 82
      ? 'optimo_internacional'
      : score >= 55
        ? 'completo_basico'
        : 'incompleto';

  return { score, tier, doabReady, crossrefReady, missingFields, breakdown };
}

export interface MincienciasBookShield {
  readyForMinciencias: boolean;
  completedPillars: number;
  totalPillars: number;
  pillars: Array<{
    key: string;
    label: string;
    ok: boolean;
    detail: string;
  }>;
}

export function computeMincienciasBookShield(book: any, peerReviews: any[]): MincienciasBookShield {
  const approvedExternalPeers = (peerReviews || []).filter(
    (r) => r.result === 'aprobado' || r.result === 'aprobado_con_ajustes' || r.result === 'aceptado'
  );
  const p1Ok = Boolean(book.project_name || book.research_group_code);
  const p2Ok = approvedExternalPeers.length >= 2 || Boolean(book.has_peer_eval);
  const p3Ok = Boolean((book.isbn_digital || book.isbn_print) && (book.deposit_number || book.repository_url));
  const p4Ok = Boolean(book.editorial_committee_act || book.has_editorial_cert || book.has_endorsement_cert || book.status === 'publicado');

  const pillars = [
    {
      key: 'research_origin',
      label: '1. Vinculación a Proyecto y Grupo de Investigación (Scienti)',
      ok: p1Ok,
      detail: p1Ok
        ? `${book.project_name || 'Proyecto vinculado'} ${book.research_group_code ? `(${book.research_group_code})` : ''}`
        : 'Pendiente registrar nombre/código de proyecto o grupo de investigación.',
    },
    {
      key: 'double_blind_peers',
      label: '2. Evaluación por Mínimo 2 Pares Externos sin Conflicto de Interés',
      ok: p2Ok,
      detail:
        approvedExternalPeers.length >= 2
          ? `${approvedExternalPeers.length} pares evaluadores externos con concepto positivo registrado.`
          : book.has_peer_eval
            ? 'Marcado con evaluación de pares histórica (se recomienda cargar los 2 soportes nominales).'
            : `Faltan pares externos registrados (${approvedExternalPeers.length}/2).`,
    },
    {
      key: 'isbn_legal_deposit',
      label: '3. ISBN Cámara del Libro + Depósito Legal / Repositorio Bonga',
      ok: p3Ok,
      detail: p3Ok
        ? `ISBN ${book.isbn_digital || book.isbn_print} · ${book.deposit_number ? `Depósito: ${book.deposit_number}` : 'Disponible en Bonga'}`
        : 'Requiere ISBN válido y constancia de Depósito Legal o URL oficial en Bonga.',
    },
    {
      key: 'editorial_governance',
      label: '4. Aval de Comité Editorial y Sello Universitario Reconocido',
      ok: p4Ok,
      detail: book.editorial_committee_act
        ? `Acta Comité Editorial: ${book.editorial_committee_act}`
        : p4Ok
          ? 'Avalado por Ediciones Universidad Simón Bolívar'
          : 'Pendiente registrar acta del Comité Editorial.',
    },
  ];

  const completedPillars = pillars.filter((p) => p.ok).length;
  return {
    readyForMinciencias: completedPillars === 4,
    completedPillars,
    totalPillars: 4,
    pillars,
  };
}

/**
 * Generador Oficial de Metadatos ONIX 3.0 XML (compatible con OMP, SIMEH, DOAB, Google Books y distribuidores).
 */
export function generateOnix30Xml(books: Array<{ book: any; authors: any[] }>): string {
  const sentStamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';

  const productBlocks = books.map(({ book, authors }) => {
    const isbn13 = cleanIsbn13(book.isbn_digital || book.isbn_print) || `USB${String(book.id).slice(0, 10).toUpperCase()}`;
    const pubYear = book.year_published || new Date().getFullYear();
    const pubDateCompact = book.publication_date
      ? String(book.publication_date).replace(/-/g, '')
      : `${pubYear}0101`;
    const isDigital = Boolean(book.isbn_digital || book.format !== 'impreso');
    const synopsisEs = book.synopsis_es || book.notes || `${book.title} — Obra académica publicada por Ediciones Universidad Simón Bolívar.`;
    const license = book.license_cc || 'CC BY-NC-ND 4.0';

    const contributorsXml =
      authors && authors.length > 0
        ? authors
            .map((a, idx) => {
              const roleCode = String(a.role || '').toLowerCase().includes('compilador') || String(a.role || '').toLowerCase().includes('editor')
                ? 'B01'
                : 'A01';
              const orcidClean = a.orcid ? String(a.orcid).replace(/^https?:\/\/orcid\.org\//i, '').replace(/[^0-9Xx-]/g, '') : '';
              return `      <Contributor>
        <SequenceNumber>${idx + 1}</SequenceNumber>
        <ContributorRole>${roleCode}</ContributorRole>${
                orcidClean
                  ? `\n        <NameIdentifier>\n          <NameIDType>21</NameIDType>\n          <IDValue>${escapeXml(orcidClean.replace(/-/g, ''))}</IDValue>\n        </NameIdentifier>`
                  : ''
              }
        <PersonName>${escapeXml(a.full_name || a.name)}</PersonName>${
                a.institution
                  ? `\n        <ProfessionalAffiliation>\n          <Affiliation>${escapeXml(a.institution)}</Affiliation>\n        </ProfessionalAffiliation>`
                  : ''
              }
      </Contributor>`;
            })
            .join('\n')
        : `      <Contributor>
        <SequenceNumber>1</SequenceNumber>
        <ContributorRole>B01</ContributorRole>
        <CorporateName>Universidad Simón Bolívar</CorporateName>
      </Contributor>`;

    return `  <Product>
    <RecordReference>co.edu.unisimon.book.${escapeXml(book.code || book.id)}</RecordReference>
    <NotificationType>03</NotificationType>
    <ProductIdentifier>
      <ProductIDType>15</ProductIDType>
      <IDValue>${escapeXml(isbn13)}</IDValue>
    </ProductIdentifier>${
      book.doi
        ? `\n    <ProductIdentifier>\n      <ProductIDType>06</ProductIDType>\n      <IDValue>${escapeXml(String(book.doi).replace(/^https?:\/\/doi\.org\//i, ''))}</IDValue>\n    </ProductIdentifier>`
        : ''
    }
    <DescriptiveDetail>
      <ProductComposition>00</ProductComposition>
      <ProductForm>${isDigital ? 'EA' : 'BC'}</ProductForm>${
      book.collection_series
        ? `\n      <Collection>\n        <CollectionType>10</CollectionType>\n        <TitleDetail>\n          <TitleType>01</TitleType>\n          <TitleElement>\n            <TitleElementLevel>02</TitleElementLevel>\n            <TitleText>${escapeXml(book.collection_series)}</TitleText>\n          </TitleElement>\n        </TitleDetail>\n      </Collection>`
        : ''
    }
      <TitleDetail>
        <TitleType>01</TitleType>
        <TitleElement>
          <TitleElementLevel>01</TitleElementLevel>
          <TitleText>${escapeXml(book.title)}</TitleText>${
      book.subtitle ? `\n          <Subtitle>${escapeXml(book.subtitle)}</Subtitle>` : ''
    }
        </TitleElement>
      </TitleDetail>
${contributorsXml}
      <EditionNumber>${Number(book.edition_number || 1)}</EditionNumber>
      <Language>
        <LanguageRole>01</LanguageRole>
        <LanguageCode>${book.language?.toLowerCase().startsWith('en') ? 'eng' : 'spa'}</LanguageCode>
      </Language>${
      book.page_count
        ? `\n      <Extent>\n        <ExtentType>00</ExtentType>\n        <ExtentValue>${Number(book.page_count)}</ExtentValue>\n        <ExtentUnit>03</ExtentUnit>\n      </Extent>`
        : ''
    }${
      book.thema
        ? `\n      <Subject>\n        <MainSubject/>\n        <SubjectSchemeIdentifier>93</SubjectSchemeIdentifier>\n        <SubjectCode>${escapeXml(book.thema)}</SubjectCode>\n      </Subject>`
        : ''
    }${
      book.keywords_es
        ? `\n      <Subject>\n        <SubjectSchemeIdentifier>20</SubjectSchemeIdentifier>\n        <SubjectHeadingText>${escapeXml(book.keywords_es)}</SubjectHeadingText>\n      </Subject>`
        : ''
    }
      <EpubLicense>
        <EpubLicenseName>${escapeXml(license)}</EpubLicenseName>
      </EpubLicense>
    </DescriptiveDetail>
    <CollateralDetail>
      <TextContent>
        <TextType>03</TextType>
        <ContentAudience>00</ContentAudience>
        <Text language="spa">${escapeXml(synopsisEs)}</Text>
      </TextContent>${
      book.synopsis_en
        ? `\n      <TextContent>\n        <TextType>03</TextType>\n        <ContentAudience>00</ContentAudience>\n        <Text language="eng">${escapeXml(book.synopsis_en)}</Text>\n      </TextContent>`
        : ''
    }${
      book.cover_url
        ? `\n      <SupportingResource>\n        <ResourceContentType>01</ResourceContentType>\n        <ContentAudience>00</ContentAudience>\n        <ResourceMode>03</ResourceMode>\n        <ResourceVersion>\n          <ResourceForm>02</ResourceForm>\n          <ResourceLink>${escapeXml(book.cover_url)}</ResourceLink>\n        </ResourceVersion>\n      </SupportingResource>`
        : ''
    }
    </CollateralDetail>
    <PublishingDetail>
      <Imprint>
        <ImprintName>${escapeXml(book.editorial || 'Ediciones Universidad Simón Bolívar')}</ImprintName>
      </Imprint>
      <Publisher>
        <PublishingRole>01</PublishingRole>
        <PublisherName>Universidad Simón Bolívar</PublisherName>
      </Publisher>
      <CityOfPublication>Barranquilla</CityOfPublication>
      <CountryOfPublication>CO</CountryOfPublication>
      <PublishingStatus>04</PublishingStatus>
      <PublishingDate>
        <PublishingDateRole>01</PublishingDateRole>
        <Date dateformat="00">${escapeXml(pubDateCompact)}</Date>
      </PublishingDate>
    </PublishingDetail>
    <ProductSupply>
      <SupplyDetail>
        <Supplier>
          <SupplierRole>09</SupplierRole>
          <SupplierName>Ediciones Universidad Simón Bolívar</SupplierName>${
      book.repository_url
        ? `\n          <Website>\n            <WebsiteRole>29</WebsiteRole>\n            <WebsiteLink>${escapeXml(book.repository_url)}</WebsiteLink>\n          </Website>`
        : ''
    }
        </Supplier>
        <ProductAvailability>20</ProductAvailability>${
      Number(book.retail_price_cop || 0) > 0 && book.open_access === false
        ? `\n        <Price>\n          <PriceType>01</PriceType>\n          <PriceAmount>${Number(book.retail_price_cop)}</PriceAmount>\n          <CurrencyCode>COP</CurrencyCode>\n        </Price>`
        : `\n        <UnpricedItemType>01</UnpricedItemType>`
    }
      </SupplyDetail>
    </ProductSupply>
  </Product>`;
  });

  return `<?xml version="1.0" encoding="UTF-8"?>
<ONIXMessage release="3.0" xmlns="http://ns.editeur.org/onix/3.0/reference">
  <Header>
    <Sender>
      <SenderName>Ediciones Universidad Simón Bolívar</SenderName>
      <ContactName>Departamento de Publicaciones</ContactName>
      <EmailAddress>dptopublicaciones@unisimon.edu.co</EmailAddress>
    </Sender>
    <SentDateTime>${sentStamp}</SentDateTime>
    <DefaultLanguageOfText>spa</DefaultLanguageOfText>
  </Header>
${productBlocks.join('\n')}
</ONIXMessage>`;
}

/**
 * Generador Oficial de XML Crossref (Esquema 5.3.1) para Depósito de Libro + Capítulos Individuales.
 */
export function generateCrossrefBookDepositXml(params: {
  book: any;
  authors: any[];
  chapters: any[];
  chapterAuthorsByChapterId: Record<string, any[]>;
}): string {
  const { book, authors, chapters, chapterAuthorsByChapterId } = params;
  const timestamp = Date.now();
  const pubYear = Number(book.year_published || new Date().getFullYear());
  const isEdited = book.book_type === 'libro_compilatorio' || (chapters && chapters.length > 0);
  const bookTypeAttr = isEdited ? 'edited_book' : 'monograph';
  const cleanBookDoi = String(book.doi || `10.17081/lib.${pubYear}.${String(book.id).slice(0, 6)}`).replace(
    /^https?:\/\/doi\.org\//i,
    ''
  );
  const targetResourceUrl =
    book.repository_url || `https://bonga.unisimon.edu.co/search?query=${encodeURIComponent(book.title)}`;
  const isbnVal = cleanIsbn13(book.isbn_digital || book.isbn_print) || '9789585000000';

  const splitPersonName = (fullName: string) => {
    const parts = String(fullName || 'Autor Institucional').trim().split(/\s+/);
    if (parts.length === 1) return { given: 'Investigador', surname: parts[0] };
    const half = Math.ceil(parts.length / 2);
    return {
      given: parts.slice(0, half).join(' '),
      surname: parts.slice(half).join(' '),
    };
  };

  const buildContributorsTag = (personList: any[], defaultRole: 'author' | 'editor') => {
    if (!personList || personList.length === 0) return '';
    const items = personList
      .map((p, idx) => {
        const { given, surname } = splitPersonName(p.full_name || p.name);
        const role =
          String(p.role || '').toLowerCase().includes('compilador') ||
          String(p.role || '').toLowerCase().includes('editor')
            ? 'editor'
            : defaultRole;
        const orcidUrl = p.orcid
          ? `https://orcid.org/${String(p.orcid).replace(/^https?:\/\/orcid\.org\//i, '').trim()}`
          : '';
        return `        <person_name sequence="${idx === 0 ? 'first' : 'additional'}" contributor_role="${role}">
          <given_name>${escapeXml(given)}</given_name>
          <surname>${escapeXml(surname)}</surname>${orcidUrl ? `\n          <ORCID>${escapeXml(orcidUrl)}</ORCID>` : ''}
        </person_name>`;
      })
      .join('\n');
    return `      <contributors>\n${items}\n      </contributors>`;
  };

  const chaptersXml = (chapters || [])
    .map((ch, idx) => {
      const chAuthors = chapterAuthorsByChapterId[ch.id] || authors || [];
      const chDoi = String(ch.doi || `${cleanBookDoi}.c${ch.chapter_number || idx + 1}`).replace(
        /^https?:\/\/doi\.org\//i,
        ''
      );
      return `      <content_item component_type="chapter" publication_type="full_text">
${buildContributorsTag(chAuthors, 'author')}
        <titles>
          <title>${escapeXml(ch.title)}</title>
        </titles>
        <publication_date media_type="online">
          <year>${Number(ch.year || pubYear)}</year>
        </publication_date>${
        ch.start_page && ch.end_page
          ? `\n        <pages>\n          <first_page>${ch.start_page}</first_page>\n          <last_page>${ch.end_page}</last_page>\n        </pages>`
          : ''
      }
        <doi_data>
          <doi>${escapeXml(chDoi)}</doi>
          <resource>${escapeXml(targetResourceUrl)}</resource>
        </doi_data>
      </content_item>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<doi_batch version="5.3.1" xmlns="http://www.crossref.org/schema/5.3.1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <head>
    <doi_batch_id>unisimon-book-${escapeXml(String(book.id).slice(0, 8))}-${timestamp}</doi_batch_id>
    <timestamp>${timestamp}</timestamp>
    <depositor>
      <depositor_name>Ediciones Universidad Simón Bolívar</depositor_name>
      <email_address>dptopublicaciones@unisimon.edu.co</email_address>
    </depositor>
    <registrant>Universidad Simón Bolívar</registrant>
  </head>
  <body>
    <book book_type="${bookTypeAttr}">
      <book_metadata language="es">
${buildContributorsTag(authors, isEdited ? 'editor' : 'author')}
        <titles>
          <title>${escapeXml(book.title)}</title>${
    book.subtitle ? `\n          <subtitle>${escapeXml(book.subtitle)}</subtitle>` : ''
  }
        </titles>
        <publication_date media_type="online">
          <year>${pubYear}</year>
        </publication_date>
        <isbn media_type="${book.isbn_digital ? 'electronic' : 'print'}">${escapeXml(isbnVal)}</isbn>
        <publisher>
          <publisher_name>${escapeXml(book.editorial || 'Ediciones Universidad Simón Bolívar')}</publisher_name>
          <publisher_place>Barranquilla, Colombia</publisher_place>
        </publisher>
        <doi_data>
          <doi>${escapeXml(cleanBookDoi)}</doi>
          <resource>${escapeXml(targetResourceUrl)}</resource>
        </doi_data>
      </book_metadata>
${chaptersXml}
    </book>
  </body>
</doi_batch>`;
}

/**
 * Generador instantáneo de citaciones académicas (APA 7, IEEE, Vancouver y BibTeX) estilo OMP.
 */
export function formatBookAcademicCitations(book: any, authors: any[]) {
  const yr = book.year_published || 's.f.';
  const publisher = book.editorial || 'Ediciones Universidad Simón Bolívar';
  const doiClean = book.doi ? String(book.doi).replace(/^https?:\/\/doi\.org\//i, '') : null;
  const url = doiClean ? `https://doi.org/${doiClean}` : book.repository_url || '';

  const formatApaAuthor = (fullName: string) => {
    const parts = String(fullName || '').trim().split(/\s+/);
    if (parts.length <= 1) return fullName || 'Universidad Simón Bolívar';
    const half = Math.floor(parts.length / 2);
    const given = parts.slice(0, half);
    const surnames = parts.slice(half).join(' ');
    const initials = given.map((g) => `${g[0]?.toUpperCase() || ''}.`).join(' ');
    return `${surnames}, ${initials}`.trim();
  };

  const authorListApa =
    authors && authors.length > 0
      ? authors.map((a) => formatApaAuthor(a.full_name || a.name)).join(', ')
      : 'Universidad Simón Bolívar';

  const authorListPlain =
    authors && authors.length > 0
      ? authors.map((a) => a.full_name || a.name).join(', ')
      : 'Universidad Simón Bolívar';

  const fullTitle = book.subtitle ? `${book.title}: ${book.subtitle}` : book.title;
  const citeKey = `unisimon${yr}_${String(book.title || 'libro')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 12)}`;

  return {
    apa7: `${authorListApa} (${yr}). ${fullTitle}. ${publisher}.${url ? ` ${url}` : ''}`,
    ieee: `${authorListPlain}, "${fullTitle}," Barranquilla, Colombia: ${publisher}, ${yr}.${doiClean ? ` doi: ${doiClean}.` : ''}`,
    vancouver: `${authorListPlain}. ${fullTitle}. Barranquilla: ${publisher}; ${yr}.${book.isbn_digital ? ` ISBN: ${book.isbn_digital}.` : ''}`,
    bibtex: `@book{${citeKey},
  author    = {${authors?.length ? authors.map((a) => a.full_name || a.name).join(' and ') : 'Universidad Simón Bolívar'}},
  title     = {${fullTitle}},
  publisher = {${publisher}},
  address   = {Barranquilla, Colombia},
  year      = {${yr}},${book.isbn_digital || book.isbn_print ? `\n  isbn      = {${book.isbn_digital || book.isbn_print}},` : ''}${doiClean ? `\n  doi       = {${doiClean}},` : ''}${url ? `\n  url       = {${url}}` : ''}
}`,
  };
}
