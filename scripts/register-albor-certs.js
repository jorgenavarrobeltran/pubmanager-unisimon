// Registro de productos certificados (escalafón docente – Lourdes Isabel Albor Chadid)
// Idempotente: no duplica libros, capítulos ni relaciones de autor.
const { createClient } = require('@supabase/supabase-js');
const sb = createClient('https://yonklzparwtjdwzltivr.supabase.co', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlvbmtsenBhcnd0amR3emx0aXZyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODExMjA1MTksImV4cCI6MjA5NjY5NjUxOX0.Q8qQwV-LXd262RfibOTiggSB0YjwpZH1vmxwOtyItZM');

const P = {
  lourdes: '803d095b-95bf-4b4e-ab00-34bc13c1d47f',
  lourdesDup: 'c37a0dde-e763-48f5-a2f9-91f3de85d34f',
  brenda: '02839db2-e5de-416c-9cee-64122d4203e9',
  guadalupe: '7f03d282-c2c4-4a7f-b2ee-2d8052f4d8c9',
  patricia: 'ad69f554-860b-4974-be50-c21c734fe0c2',
  jennifer: 'c29853ca-04fc-44d5-907b-58ae4b468243',
  brayan: '008d5553-c78a-45e2-a378-9ba641efb529',
  jairo: '9b694141-59b4-4a6a-8127-792c2ce15e8b',
  ines: 'dabd6840-d42b-4676-8ca4-35c62f54877b',
  mariaAle: 'a3fc2344-e1bd-48bb-9b53-36c032cc9fec',
  gabriela: '0ce8e280-d147-49c9-9c77-c75edf3a04c5',
};
const BOOK249 = '0545f3c4-ed4f-403b-9f70-29bb2a8c0d9b';
const BOOK408 = '6a5eba17-d560-4e15-9c4c-bf74dc288fd7';
const log = [];
const must = (res, what) => { if (res.error) throw new Error(`${what}: ${res.error.message}`); return res.data; };

async function linkChapterAuthors(chapterId, persons) {
  const existing = must(await sb.from('chapter_authors').select('person_id').eq('chapter_id', chapterId), 'read ca');
  const have = new Set(existing.map(x => x.person_id));
  let order = 1;
  for (const pid of persons) {
    if (!have.has(pid)) {
      must(await sb.from('chapter_authors').insert({ chapter_id: chapterId, person_id: pid, role: 'Autor', author_order: order }), 'insert ca');
      log.push(`  + autor ${pid} -> capítulo ${chapterId}`);
    }
    order++;
  }
}

async function chapterByCode(code) {
  return must(await sb.from('book_chapters').select('*').eq('code', code).single(), 'chapter ' + code);
}

async function internal() {
  // --- Libro 249: Educación socio-ambiental (editora Lourdes) ---
  const dup = must(await sb.from('book_authors').select('*').eq('book_id', BOOK249).eq('person_id', P.lourdesDup), 'ba dup');
  const main = must(await sb.from('book_authors').select('*').eq('book_id', BOOK249).eq('person_id', P.lourdes), 'ba main');
  if (main.length === 0 && dup.length) {
    must(await sb.from('book_authors').update({ person_id: P.lourdes, role: 'Editor' }).eq('id', dup[0].id), 'repoint 249');
    log.push('249: relación de Lourdes apuntada al registro con cédula y rol Editor');
  } else if (main.length) {
    must(await sb.from('book_authors').update({ role: 'Editor' }).eq('id', main[0].id), 'role 249');
  }
  const c249 = {
    '249_2': { authors: [P.lourdes], notes: 'Proyecto: P-03030040718. III (2017) Convocatoria Publicación de Libros.' },
    '249_11': { authors: [P.brenda], notes: 'Proyecto: P-03030030314. III (2017) Convocatoria Publicación de Libros.' },
    '249_3': { authors: [P.guadalupe, P.patricia, P.jennifer], notes: 'III (2017) Convocatoria Publicación de Libros.' },
  };
  for (const [code, d] of Object.entries(c249)) {
    const ch = await chapterByCode(code);
    must(await sb.from('book_chapters').update({ year: ch.year || 2018, notes: ch.notes || d.notes }).eq('id', ch.id), 'upd ' + code);
    await linkChapterAuthors(ch.id, d.authors);
    log.push(`${code}: verificado/actualizado`);
  }

  // --- Libro 408: Crisis ambiental (compiladora Lourdes) ---
  const m408 = must(await sb.from('book_authors').select('*').eq('book_id', BOOK408).eq('person_id', P.lourdes), 'ba 408');
  if (m408.length) must(await sb.from('book_authors').update({ role: 'Compilador' }).eq('id', m408[0].id), 'role 408');
  else must(await sb.from('book_authors').insert({ book_id: BOOK408, person_id: P.lourdes, role: 'Compilador' }), 'ins 408');
  log.push('408: Lourdes con rol Compilador');
  const c408 = {
    '408_1': { authors: [P.brenda, P.lourdes], s: 15, e: 44, notes: 'Proyectos: P-03030040718 y P-03030030314. V (2019) Convocatoria Publicación de Libros.' },
    '408_4': { authors: [P.brayan, P.jairo, P.lourdes, P.ines, P.mariaAle, P.gabriela], s: 97, e: 122, notes: 'Proyecto: P-03030040718. V (2019) Convocatoria Publicación de Libros.' },
    '408_5': { authors: [P.guadalupe, P.patricia], s: 123, e: 148, notes: 'V (2019) Convocatoria Publicación de Libros.' },
  };
  for (const [code, d] of Object.entries(c408)) {
    const ch = await chapterByCode(code);
    must(await sb.from('book_chapters').update({ start_page: d.s, end_page: d.e, year: ch.year || 2020, notes: ch.notes || d.notes }).eq('id', ch.id), 'upd ' + code);
    await linkChapterAuthors(ch.id, d.authors);
    log.push(`${code}: páginas ${d.s}-${d.e} y autores`);
  }
}

async function nextCode() {
  const rows = must(await sb.from('books').select('code').not('code', 'is', null), 'codes');
  return Math.max(...rows.map(x => parseInt(x.code)).filter(n => !isNaN(n))) + 1;
}

async function externalBook(b, chapter) {
  let book = must(await sb.from('books').select('*').eq('isbn_digital', b.isbn_digital), 'find ext')[0];
  if (!book) {
    const code = String(await nextCode());
    const row = {
      code, title: b.title, book_type: 'libro_compilatorio', edition_type: 'participacion_externa',
      isbn_digital: b.isbn_digital, editorial: b.editorial, current_stage: 'publicacion', status: 'publicado',
      format: 'digital', year_published: b.year, month_published: b.month, url_doi: b.url, repository_url: b.url,
      language: 'Español / Castellano', num_chapters: 1, num_authors: 1, notes: b.notes,
    };
    let res = await sb.from('books').insert(row).select().single();
    if (res.error && /edition_type|check/i.test(res.error.message)) {
      row.edition_type = null;
      res = await sb.from('books').insert(row).select().single();
    }
    book = must(res, 'insert ext book');
    log.push(`+ Libro externo ${code}: ${b.title} (edition_type=${book.edition_type})`);
  } else log.push(`= Libro externo ya existía: ${book.code}`);

  let ch = must(await sb.from('book_chapters').select('*').eq('book_id', book.id).ilike('title', chapter.title.slice(0, 40) + '%'), 'find ch')[0];
  if (!ch) {
    ch = must(await sb.from('book_chapters').insert({
      book_id: book.id, code: `${book.code}_1`, title: chapter.title, chapter_number: 1,
      isbn_digital: b.isbn_digital, start_page: chapter.s, end_page: chapter.e, year: b.year,
      tipo_minciencias: 'Nuevo Conocimiento', subtipo_minciencias: 'Capítulo en libro de resultado de investigación',
      notes: chapter.notes,
    }).select().single(), 'insert ext ch');
    log.push(`  + Capítulo ${ch.code}: ${chapter.title}`);
  }
  await linkChapterAuthors(ch.id, [P.lourdes]);
}

(async () => {
  await internal();
  await externalBook({
    title: 'Fines y Confines de la Modernidad: Una mirada desde la comunicación, la cultura y el pensamiento crítico',
    isbn_digital: '978-607-555-152-4', editorial: 'Universidad Autónoma de Zacatecas "Francisco García Salinas"',
    year: 2023, month: 'Marzo', url: 'http://ricaxcan.uaz.edu.mx/jspui/handle/20.500.11845/3244',
    notes: 'Editorial externa extranjera (Zacatecas, México). Registrado a partir del aval de capítulo de Lourdes Isabel Albor Chadid (escalafón docente).',
  }, {
    title: 'El pensamiento crítico y su influencia para la resolución de conflictos en las escuelas públicas', s: 319, e: 332,
    notes: 'Editorial externa. Aval Unisimón 02/10/2024. Créditos: proyecto "Familias, sociedad y cuidado: cambios y permanencias en distintos escenarios" (P-03030030123), 2023.',
  });
  await externalBook({
    title: 'Ciencia, género y multidisciplinariedad',
    isbn_digital: '978-84-19588-08-1', editorial: 'Tirant Lo Blanch',
    year: 2023, month: 'Noviembre', url: 'https://editorial.tirant.com/mex/libro/ciencia-genero-y-multidisciplinariedad-elda-margarita-hernandez-rejon-9788419588081',
    notes: 'Editorial externa extranjera (Ciudad de México). Registrado a partir del aval de capítulo de Lourdes Isabel Albor Chadid (escalafón docente).',
  }, {
    title: 'Influencia de las habilidades blandas en la creatividad e innovación social para la resolución de conflictos en niños y niñas de escuelas públicas', s: 119, e: 142,
    notes: 'Editorial externa. Aval Unisimón 05/09/2024. Créditos: proyecto PRO-CEI-USB-0427-00 (2022).',
  });
  console.log(log.join('\n'));
})().catch(e => { console.log(log.join('\n')); console.error('ERROR', e.message); process.exit(1); });
