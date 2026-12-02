-- ============================================================================
-- CATÁLOGO INSTITUCIONAL COMPLETO SCOPUS UNISIMÓN (AF-ID 60106970 + 60112687)
-- Almacena el 100% nominal de publicaciones indexadas en Elsevier Scopus
-- cruzadas con Docentes, 6 Facultades, SCImago Q1-Q4, APC/ENAGO y 17 ODS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.scopus_institutional_publications (
  eid text PRIMARY KEY,
  doi text,
  title text NOT NULL,
  journal_name text,
  issn text,
  e_issn text,
  volume text,
  page_range text,
  cover_date text,
  pub_year integer NOT NULL,
  subtype text,
  subtype_description text DEFAULT 'Article',
  cited_by_count integer NOT NULL DEFAULT 0,
  open_access boolean NOT NULL DEFAULT false,
  creator text,
  authors_summary text,
  unisimon_author_ids text[] NOT NULL DEFAULT '{}'::text[],
  unisimon_author_names text[] NOT NULL DEFAULT '{}'::text[],
  campuses text[] NOT NULL DEFAULT '{}'::text[],
  countries text[] NOT NULL DEFAULT '{}'::text[],
  is_international_collab boolean NOT NULL DEFAULT false,
  faculty_name text,
  program_name text,
  scimago_quartile text,
  has_apc_support boolean NOT NULL DEFAULT false,
  apc_payment_id text,
  apc_paid_cop numeric NOT NULL DEFAULT 0,
  has_enago_support boolean NOT NULL DEFAULT false,
  sdg_goals integer[] NOT NULL DEFAULT '{}'::integer[],
  sdg_source text,
  auth_keywords text,
  abstract_text text,
  synced_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_scopus_inst_pubs_year ON public.scopus_institutional_publications(pub_year DESC);
CREATE INDEX IF NOT EXISTS idx_scopus_inst_pubs_faculty ON public.scopus_institutional_publications(faculty_name);
CREATE INDEX IF NOT EXISTS idx_scopus_inst_pubs_quartile ON public.scopus_institutional_publications(scimago_quartile);
CREATE INDEX IF NOT EXISTS idx_scopus_inst_pubs_doi ON public.scopus_institutional_publications(doi);

ALTER TABLE public.scopus_institutional_publications ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'scopus_institutional_publications'
      AND policyname = 'staff_read_scopus_inst_pubs'
  ) THEN
    CREATE POLICY staff_read_scopus_inst_pubs ON public.scopus_institutional_publications
      FOR SELECT TO authenticated
      USING (
        public.current_app_role() IN (
          'admin',
          'director',
          'coord_proyectos',
          'editor_libros',
          'editor_revista',
          'editor_jefe',
          'asistente',
          'decano_facultad'
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'scopus_institutional_publications'
      AND policyname = 'admin_write_scopus_inst_pubs'
  ) THEN
    CREATE POLICY admin_write_scopus_inst_pubs ON public.scopus_institutional_publications
      FOR ALL TO authenticated
      USING (public.current_app_role() IN ('admin', 'coord_proyectos'))
      WITH CHECK (public.current_app_role() IN ('admin', 'coord_proyectos'));
  END IF;
END $$;
