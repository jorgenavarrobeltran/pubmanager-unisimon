-- =====================================================================
-- Escalafón docente – Lourdes Isabel Albor Chadid
-- Productos certificados (carpeta RV__Solicitud_de_inclusión_de_productos...)
-- Ejecutar en Supabase > SQL Editor. Es idempotente (no duplica).
-- Las relaciones capítulo-autor de los libros internos YA se insertaron.
-- =====================================================================

-- ---------- 1. LIBROS INTERNOS (Ediciones Universidad Simón Bolívar) ----------
-- 249 "Educación socio-ambiental. Acción - Presente": Lourdes es EDITORA.
-- Se reemplaza el registro duplicado sin cédula ("Lourdes Albor Chadid") por el que tiene cédula.
UPDATE book_authors SET person_id = '803d095b-95bf-4b4e-ab00-34bc13c1d47f', role = 'Editor'
WHERE book_id = '0545f3c4-ed4f-403b-9f70-29bb2a8c0d9b'
  AND person_id = 'c37a0dde-e763-48f5-a2f9-91f3de85d34f'
  AND NOT EXISTS (SELECT 1 FROM book_authors WHERE book_id = '0545f3c4-ed4f-403b-9f70-29bb2a8c0d9b'
                  AND person_id = '803d095b-95bf-4b4e-ab00-34bc13c1d47f');

-- 408 "Crisis ambiental...": Lourdes es COMPILADORA.
UPDATE book_authors SET role = 'Compilador'
WHERE book_id = '6a5eba17-d560-4e15-9c4c-bf74dc288fd7'
  AND person_id = '803d095b-95bf-4b4e-ab00-34bc13c1d47f';

-- Capítulos internos: año, páginas y proyectos según certificados
UPDATE book_chapters SET year = 2018, notes = COALESCE(notes, 'Proyecto: P-03030040718. III (2017) Convocatoria Publicación de Libros.') WHERE code = '249_2';
UPDATE book_chapters SET year = 2018, notes = COALESCE(notes, 'Proyecto: P-03030030314. III (2017) Convocatoria Publicación de Libros.') WHERE code = '249_11';
UPDATE book_chapters SET year = 2018, notes = COALESCE(notes, 'III (2017) Convocatoria Publicación de Libros.') WHERE code = '249_3';
UPDATE book_chapters SET year = 2020, start_page = 15,  end_page = 44,  notes = COALESCE(notes, 'Proyectos: P-03030040718 y P-03030030314. V (2019) Convocatoria Publicación de Libros.') WHERE code = '408_1';
UPDATE book_chapters SET year = 2020, start_page = 97,  end_page = 122, notes = COALESCE(notes, 'Proyecto: P-03030040718. V (2019) Convocatoria Publicación de Libros.') WHERE code = '408_4';
UPDATE book_chapters SET year = 2020, start_page = 123, end_page = 148, notes = COALESCE(notes, 'V (2019) Convocatoria Publicación de Libros.') WHERE code = '408_5';

-- ---------- 2. LIBROS EXTERNOS (editorial extranjera) + capítulo ----------
DO $$
DECLARE
  v_book uuid; v_code text; v_ch uuid;
  lourdes constant uuid := '803d095b-95bf-4b4e-ab00-34bc13c1d47f';
  r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('Fines y Confines de la Modernidad: Una mirada desde la comunicación, la cultura y el pensamiento crítico',
     '978-607-555-152-4', 'Universidad Autónoma de Zacatecas "Francisco García Salinas"', 2023, 'Marzo',
     'http://ricaxcan.uaz.edu.mx/jspui/handle/20.500.11845/3244',
     'Editorial externa extranjera (Zacatecas, México). Registrado a partir del aval de capítulo de Lourdes Isabel Albor Chadid (escalafón docente).',
     'El pensamiento crítico y su influencia para la resolución de conflictos en las escuelas públicas', 319, 332,
     'Editorial externa. Aval Unisimón 02/10/2024. Créditos: proyecto "Familias, sociedad y cuidado: cambios y permanencias en distintos escenarios" (P-03030030123), 2023.'),
    ('Ciencia, género y multidisciplinariedad',
     '978-84-19588-08-1', 'Tirant Lo Blanch', 2023, 'Noviembre',
     'https://editorial.tirant.com/mex/libro/ciencia-genero-y-multidisciplinariedad-elda-margarita-hernandez-rejon-9788419588081',
     'Editorial externa extranjera (Ciudad de México). Registrado a partir del aval de capítulo de Lourdes Isabel Albor Chadid (escalafón docente).',
     'Influencia de las habilidades blandas en la creatividad e innovación social para la resolución de conflictos en niños y niñas de escuelas públicas', 119, 142,
     'Editorial externa. Aval Unisimón 05/09/2024. Créditos: proyecto PRO-CEI-USB-0427-00 (2022).')
  ) AS t(title, isbn, editorial, yr, mon, url, bnotes, ctitle, sp, ep, cnotes)
  LOOP
    SELECT id, code INTO v_book, v_code FROM books
     WHERE regexp_replace(coalesce(isbn_digital,'') || coalesce(isbn_print,''), '[^0-9]', '', 'g') LIKE '%' || regexp_replace(r.isbn, '[^0-9]', '', 'g') || '%'
     LIMIT 1;
    IF v_book IS NULL THEN
      SELECT (MAX(code::int) + 1)::text INTO v_code FROM books WHERE code ~ '^\d+$';
      INSERT INTO books (code, title, book_type, edition_type, isbn_digital, editorial, current_stage, status,
                         format, year_published, month_published, url_doi, repository_url, language,
                         num_chapters, num_authors, notes)
      VALUES (v_code, r.title, 'libro_compilatorio', NULL, r.isbn, r.editorial, 'publicacion', 'publicado',
              'digital', r.yr, r.mon, r.url, r.url, 'Español / Castellano', 1, 1, r.bnotes)
      RETURNING id INTO v_book;
      RAISE NOTICE 'Libro externo creado: % - %', v_code, r.title;
    END IF;

    SELECT id INTO v_ch FROM book_chapters WHERE book_id = v_book AND lower(title) = lower(r.ctitle) LIMIT 1;
    IF v_ch IS NULL THEN
      INSERT INTO book_chapters (book_id, code, title, chapter_number, isbn_digital, start_page, end_page, year,
                                 tipo_minciencias, subtipo_minciencias, notes)
      VALUES (v_book, v_code || '_1', r.ctitle, 1, r.isbn, r.sp, r.ep, r.yr,
              'Nuevo Conocimiento', 'Capítulo en libro de resultado de investigación', r.cnotes)
      RETURNING id INTO v_ch;
    END IF;

    INSERT INTO chapter_authors (chapter_id, person_id, role, author_order)
    SELECT v_ch, lourdes, 'Autor', 1
    WHERE NOT EXISTS (SELECT 1 FROM chapter_authors WHERE chapter_id = v_ch AND person_id = lourdes);

    v_book := NULL; v_ch := NULL;
  END LOOP;
END $$;

-- ---------- 3. Verificación ----------
SELECT b.code, b.title, b.editorial, c.code AS cap, c.title AS capitulo, c.start_page, c.end_page,
       string_agg(p.full_name, '; ' ORDER BY ca.author_order) AS autores
FROM books b
JOIN book_chapters c ON c.book_id = b.id
LEFT JOIN chapter_authors ca ON ca.chapter_id = c.id
LEFT JOIN people p ON p.id = ca.person_id
WHERE c.code IN ('249_2','249_3','249_11','408_1','408_4','408_5')
   OR b.isbn_digital IN ('978-607-555-152-4','978-84-19588-08-1')
GROUP BY b.code, b.title, b.editorial, c.code, c.title, c.start_page, c.end_page
ORDER BY b.code, c.code;
