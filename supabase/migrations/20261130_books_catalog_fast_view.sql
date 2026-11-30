-- ============================================================================
-- OPTIMIZACIÓN DE CARGA ULTRA-RÁPIDA PARA MÓDULO DE LIBROS (/books)
-- Reemplaza 14 viajes de red secuenciales en cliente (12.500+ filas) por una
-- única vista indexada en PostgreSQL con security_invoker = true.
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_books_created_at ON public.books (created_at DESC NULLS LAST);

CREATE OR REPLACE VIEW public.v_books_catalog
WITH (security_invoker = true)
AS
SELECT
  b.id,
  b.code,
  b.title,
  b.isbn_digital,
  b.isbn_print,
  b.doi,
  b.repository_url,
  b.current_stage,
  b.status,
  b.year_published,
  b.book_type,
  b.edition_type,
  b.editorial,
  b.format,
  b.tipo_minciencias,
  b.subtipo_minciencias,
  b.faculty_id,
  f.name AS faculty_name,
  COALESCE(au.author_names, '{}'::text[]) AS author_names,
  GREATEST(COALESCE(au.authors_count, 0), COALESCE(b.num_authors, 0))::integer AS num_authors,
  GREATEST(COALESCE(ch.chapters_count, 0), COALESCE(b.num_chapters, 0))::integer AS num_chapters,
  b.created_at,
  b.updated_at
FROM public.books b
LEFT JOIN public.faculties f ON f.id = b.faculty_id
LEFT JOIN (
  SELECT
    sub.book_id,
    array_agg(sub.full_name ORDER BY sub.min_order, sub.full_name) AS author_names,
    count(*)::integer AS authors_count
  FROM (
    SELECT
      ba.book_id,
      ba.person_id,
      p.full_name,
      MIN(COALESCE(ba.author_order, 999)) AS min_order
    FROM public.book_authors ba
    JOIN public.people p ON p.id = ba.person_id
    WHERE p.full_name IS NOT NULL
    GROUP BY ba.book_id, ba.person_id, p.full_name
  ) sub
  GROUP BY sub.book_id
) au ON au.book_id = b.id
LEFT JOIN (
  SELECT
    bc.book_id,
    count(*)::integer AS chapters_count
  FROM public.book_chapters bc
  GROUP BY bc.book_id
) ch ON ch.book_id = b.id;
