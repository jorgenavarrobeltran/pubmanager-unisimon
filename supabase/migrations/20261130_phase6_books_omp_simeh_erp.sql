-- ============================================================================
-- FASE 6 — LIBROS 2.0: ESTÁNDAR OMP + SIMEH (ONIX 3.0 / CROSSREF / DOAB) + ERP
-- Universidad Simón Bolívar · Ediciones Universidad Simón Bolívar
-- Fecha: 2026-11-30
-- ============================================================================

-- 1. Ampliación de metadatos internacionales ONIX 3.0, DOAB y Comité Editorial en `public.books`
ALTER TABLE public.books ADD COLUMN IF NOT EXISTS synopsis_es text;
ALTER TABLE public.books ADD COLUMN IF NOT EXISTS synopsis_en text;
ALTER TABLE public.books ADD COLUMN IF NOT EXISTS keywords_es text;
ALTER TABLE public.books ADD COLUMN IF NOT EXISTS keywords_en text;
ALTER TABLE public.books ADD COLUMN IF NOT EXISTS collection_series text;
ALTER TABLE public.books ADD COLUMN IF NOT EXISTS license_cc text DEFAULT 'CC BY-NC-ND 4.0';
ALTER TABLE public.books ADD COLUMN IF NOT EXISTS open_access boolean DEFAULT true;
ALTER TABLE public.books ADD COLUMN IF NOT EXISTS in_doab boolean DEFAULT false;
ALTER TABLE public.books ADD COLUMN IF NOT EXISTS in_scopus_books boolean DEFAULT false;
ALTER TABLE public.books ADD COLUMN IF NOT EXISTS cover_url text;
ALTER TABLE public.books ADD COLUMN IF NOT EXISTS compilatio_pct numeric;
ALTER TABLE public.books ADD COLUMN IF NOT EXISTS editorial_committee_act text;
ALTER TABLE public.books ADD COLUMN IF NOT EXISTS retail_price_cop numeric DEFAULT 0;

-- 2. Ampliación de metadatos por capítulo para depósito granular Crossref Book Chapters
ALTER TABLE public.book_chapters ADD COLUMN IF NOT EXISTS abstract_es text;
ALTER TABLE public.book_chapters ADD COLUMN IF NOT EXISTS abstract_en text;
ALTER TABLE public.book_chapters ADD COLUMN IF NOT EXISTS keywords text;

-- 3. Ampliación de Evaluación Doble Ciego (`book_peer_reviews`) para Blindaje Minciencias
ALTER TABLE public.book_peer_reviews ADD COLUMN IF NOT EXISTS reviewer_degree text DEFAULT 'Doctorado (PhD)';
ALTER TABLE public.book_peer_reviews ADD COLUMN IF NOT EXISTS reviewer_orcid text;
ALTER TABLE public.book_peer_reviews ADD COLUMN IF NOT EXISTS reviewer_country text DEFAULT 'Colombia';
ALTER TABLE public.book_peer_reviews ADD COLUMN IF NOT EXISTS review_round integer DEFAULT 1;
ALTER TABLE public.book_peer_reviews ADD COLUMN IF NOT EXISTS conflict_of_interest_declared boolean DEFAULT true;

-- 4. Ampliación de Costeo Editorial por Rubro y Vínculo DataWave (`book_quotes`)
ALTER TABLE public.book_quotes ADD COLUMN IF NOT EXISTS cost_category text DEFAULT 'Diagramación e Impresión';
ALTER TABLE public.book_quotes ADD COLUMN IF NOT EXISTS supplier_name text;
ALTER TABLE public.book_quotes ADD COLUMN IF NOT EXISTS purchase_order_ref text;

-- 5. Kardex ERP Universitario de Tiraje Impreso, Depósito Legal, Autores y Ferias (FILSAI / FILBo)
CREATE TABLE IF NOT EXISTS public.book_inventory_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  book_id uuid NOT NULL REFERENCES public.books(id),
  movement_type text NOT NULL,
  direction text NOT NULL DEFAULT 'salida',
  quantity integer NOT NULL,
  unit_value_cop numeric DEFAULT 0,
  recipient_or_event text,
  movement_date date DEFAULT CURRENT_DATE,
  notes text,
  created_by text,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_book_inv_movements_book ON public.book_inventory_movements(book_id);

-- 6. Ventanilla Docente de Postulación de Libros y Capítulos (`book_submissions` tipo OMP)
CREATE TABLE IF NOT EXISTS public.book_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_code text UNIQUE NOT NULL,
  researcher_doc_id text,
  researcher_name text NOT NULL,
  researcher_email text,
  faculty_name text NOT NULL,
  research_group text,
  project_name text,
  submission_type text NOT NULL DEFAULT 'libro_investigacion',
  proposed_title text NOT NULL,
  synopsis text,
  coauthors text,
  estimated_pages integer,
  manuscript_url text,
  endorsement_letter_url text,
  compilatio_pct numeric,
  status text NOT NULL DEFAULT 'radicado',
  linked_book_id uuid REFERENCES public.books(id),
  assigned_editor_email text DEFAULT 'yessica.munoz@unisimon.edu.co',
  editorial_notes text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_book_submissions_doc_id ON public.book_submissions(researcher_doc_id);
CREATE INDEX IF NOT EXISTS idx_book_submissions_status ON public.book_submissions(status);

-- 7. Seguridad RLS estricta sin referencias a user_metadata
ALTER TABLE public.book_inventory_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.book_submissions ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'book_inventory_movements' AND policyname = 'staff_read_book_inventory'
  ) THEN
    CREATE POLICY staff_read_book_inventory ON public.book_inventory_movements
      FOR SELECT TO authenticated
      USING (public.current_app_role() IN ('admin', 'director', 'editor_libros', 'editor_revista', 'coord_proyectos', 'asistente'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'book_inventory_movements' AND policyname = 'books_editors_write_book_inventory'
  ) THEN
    CREATE POLICY books_editors_write_book_inventory ON public.book_inventory_movements
      FOR ALL TO authenticated
      USING (public.current_app_role() IN ('admin', 'editor_libros'))
      WITH CHECK (public.current_app_role() IN ('admin', 'editor_libros'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'book_submissions' AND policyname = 'read_own_or_staff_book_submissions'
  ) THEN
    CREATE POLICY read_own_or_staff_book_submissions ON public.book_submissions
      FOR SELECT TO authenticated
      USING (
        public.current_app_role() IN ('admin', 'director', 'editor_libros', 'editor_revista', 'asistente')
        OR (researcher_doc_id IS NOT NULL AND researcher_doc_id = public.current_user_doc_id())
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'book_submissions' AND policyname = 'insert_authenticated_book_submissions'
  ) THEN
    CREATE POLICY insert_authenticated_book_submissions ON public.book_submissions
      FOR INSERT TO authenticated
      WITH CHECK (
        public.current_app_role() IN ('admin', 'editor_libros', 'investigador', 'editor_revista', 'editor_jefe')
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'book_submissions' AND policyname = 'staff_update_book_submissions'
  ) THEN
    CREATE POLICY staff_update_book_submissions ON public.book_submissions
      FOR UPDATE TO authenticated
      USING (public.current_app_role() IN ('admin', 'director', 'editor_libros'))
      WITH CHECK (public.current_app_role() IN ('admin', 'director', 'editor_libros'));
  END IF;
END $$;
