-- ============================================================================
-- FASE 1 — MODELO RELACIONAL ESTRELLA Y SEGURIDAD RLS (PUBMANAGER 360°)
-- Universidad Simón Bolívar · Departamento de Publicaciones
-- Fecha: 2026-11-30
-- ============================================================================

-- 1. Enriquecimiento de tabla maestra public.researchers (Docentes Unisimón)
ALTER TABLE public.researchers
  ADD COLUMN IF NOT EXISTS faculty_id uuid REFERENCES public.faculties(id),
  ADD COLUMN IF NOT EXISTS doc_id_alt text,
  ADD COLUMN IF NOT EXISTS legal_name text,
  ADD COLUMN IF NOT EXISTS orcid text,
  ADD COLUMN IF NOT EXISTS scopus_author_id text,
  ADD COLUMN IF NOT EXISTS scopus_author_ids text[] DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS group_name text,
  ADD COLUMN IF NOT EXISTS group_code text,
  ADD COLUMN IF NOT EXISTS sources text[] DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS books_snapshot jsonb DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_researchers_doc_id ON public.researchers(doc_id);
CREATE INDEX IF NOT EXISTS idx_researchers_email ON public.researchers(email);
CREATE INDEX IF NOT EXISTS idx_researchers_faculty_id ON public.researchers(faculty_id);
CREATE INDEX IF NOT EXISTS idx_researchers_scopus_id ON public.researchers(scopus_author_id);

-- 2. Catálogo Maestro en BD del Equipo de Publicaciones y Editores
CREATE TABLE IF NOT EXISTS public.editorial_staff (
  id text PRIMARY KEY,
  user_profile_id uuid REFERENCES public.user_profiles(id),
  canonical_name text NOT NULL,
  short_name text NOT NULL,
  email text UNIQUE NOT NULL,
  username text UNIQUE NOT NULL,
  cedula text,
  app_role text NOT NULL,
  position_title text NOT NULL,
  group_kind text NOT NULL,
  benchmark_cohort text NOT NULL,
  assigned_faculty_id uuid REFERENCES public.faculties(id),
  assigned_faculty_name text,
  campus text DEFAULT 'Barranquilla',
  journal_id uuid REFERENCES public.journals(id),
  journal_name text,
  journal_role text,
  responsibilities jsonb DEFAULT '[]'::jsonb,
  aliases text[] DEFAULT '{}'::text[],
  active boolean DEFAULT true,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Enlace opcional de mentoring_sessions al catálogo editorial_staff y faculties
ALTER TABLE public.mentoring_sessions
  ADD COLUMN IF NOT EXISTS faculty_id uuid REFERENCES public.faculties(id),
  ADD COLUMN IF NOT EXISTS mentor_staff_id text REFERENCES public.editorial_staff(id);

CREATE INDEX IF NOT EXISTS idx_mentoring_sessions_researcher ON public.mentoring_sessions(researcher_id);
CREATE INDEX IF NOT EXISTS idx_mentoring_sessions_staff ON public.mentoring_sessions(mentor_staff_id);

-- 3. Expedientes Únicos de Artículos Científicos (reemplaza articles_store.json)
CREATE TABLE IF NOT EXISTS public.manuscript_dossiers (
  id text PRIMARY KEY,
  article_code text UNIQUE NOT NULL,
  year integer NOT NULL,
  researcher_id uuid REFERENCES public.researchers(id),
  faculty_id uuid REFERENCES public.faculties(id),
  assigned_staff_id text REFERENCES public.editorial_staff(id),
  doc_id text,
  author_name text NOT NULL,
  author_email text,
  faculty_name text,
  campus text DEFAULT 'Barranquilla',
  title text NOT NULL,
  journal_name text,
  issn text,
  quartile text,
  apc_cost_cop numeric DEFAULT 0,
  translation_cost_usd numeric DEFAULT 0,
  payload jsonb NOT NULL,
  updated_by text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_manuscript_dossiers_researcher ON public.manuscript_dossiers(researcher_id);
CREATE INDEX IF NOT EXISTS idx_manuscript_dossiers_faculty ON public.manuscript_dossiers(faculty_id);
CREATE INDEX IF NOT EXISTS idx_manuscript_dossiers_doc_id ON public.manuscript_dossiers(doc_id);

-- 4. Presupuesto y Pagos APC (reemplaza apc_full_store.json y apc-initial-data.json)
CREATE TABLE IF NOT EXISTS public.apc_budgets (
  year integer PRIMARY KEY,
  allocated_budget numeric NOT NULL DEFAULT 0,
  notes text,
  updated_by text,
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.apc_payments (
  id text PRIMARY KEY,
  year integer NOT NULL,
  consecutive integer,
  researcher_id uuid REFERENCES public.researchers(id),
  faculty_id uuid REFERENCES public.faculties(id),
  manuscript_id text REFERENCES public.manuscript_dossiers(id),
  investigador text NOT NULL,
  cedula text,
  facultad text,
  programa_academico text,
  grupo_investigacion text,
  articulo text NOT NULL,
  revista text,
  issn text,
  cuartil text,
  beneficiario text,
  moneda text,
  monto_divisa numeric,
  valor_pagado_pesos numeric DEFAULT 0,
  valor_retenido_pesos numeric DEFAULT 0,
  es_proyectado boolean DEFAULT false,
  estado_solicitud text,
  estado_final text,
  fecha_autorizacion text,
  fecha_pago text,
  autorizado_por text,
  orden_compra text,
  en_scopus boolean DEFAULT false,
  en_scopus_afid_unisimon boolean DEFAULT false,
  scopus_eid text,
  scopus_doi text,
  scopus_cited_by integer DEFAULT 0,
  payload jsonb NOT NULL,
  updated_by text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_apc_payments_year ON public.apc_payments(year);
CREATE INDEX IF NOT EXISTS idx_apc_payments_researcher ON public.apc_payments(researcher_id);
CREATE INDEX IF NOT EXISTS idx_apc_payments_faculty ON public.apc_payments(faculty_id);
CREATE INDEX IF NOT EXISTS idx_apc_payments_cedula ON public.apc_payments(cedula);

-- 5. Depósitos y Encargos de Traducción ENAGO (reemplaza translations_full_store.json)
CREATE TABLE IF NOT EXISTS public.translation_deposits (
  id text PRIMARY KEY,
  deposit_date date NOT NULL,
  amount_usd numeric NOT NULL DEFAULT 0,
  withholding_tax_usd numeric DEFAULT 0,
  received_usd numeric NOT NULL DEFAULT 0,
  notes text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.translation_orders (
  id text PRIMARY KEY,
  assignment_number text UNIQUE NOT NULL,
  year integer,
  researcher_id uuid REFERENCES public.researchers(id),
  faculty_id uuid REFERENCES public.faculties(id),
  requested_by_staff_id text REFERENCES public.editorial_staff(id),
  manuscript_id text REFERENCES public.manuscript_dossiers(id),
  requested_by text,
  researcher_team text,
  investigador_estandarizado text,
  cedula text,
  researcher_email text,
  facultad text,
  manuscript_title text,
  journal text,
  quartile text,
  service text,
  status text,
  word_count integer,
  fee_usd numeric DEFAULT 0,
  fee_cop_estimado numeric DEFAULT 0,
  charged_to_deposit boolean DEFAULT true,
  confirmed_on text,
  delivered_on text,
  turnaround_days integer,
  inquiry_number text,
  notes text,
  payload jsonb NOT NULL,
  updated_by text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_translation_orders_year ON public.translation_orders(year);
CREATE INDEX IF NOT EXISTS idx_translation_orders_researcher ON public.translation_orders(researcher_id);
CREATE INDEX IF NOT EXISTS idx_translation_orders_faculty ON public.translation_orders(faculty_id);
CREATE INDEX IF NOT EXISTS idx_translation_orders_staff ON public.translation_orders(requested_by_staff_id);

-- 6. Revisiones de Similitud Compilatio Magister+ (reemplaza compilatio_store.json)
CREATE TABLE IF NOT EXISTS public.similarity_reviews (
  id text PRIMARY KEY,
  doc_hash text,
  year integer DEFAULT 2026,
  faculty_id uuid REFERENCES public.faculties(id),
  reviewer_staff_id text REFERENCES public.editorial_staff(id),
  researcher_id uuid REFERENCES public.researchers(id),
  manuscript_id text REFERENCES public.manuscript_dossiers(id),
  faculty text,
  reviewer_name text,
  depositor_raw text,
  collection_id text,
  collection_label text,
  doc_type text,
  file_name text,
  inferred_author text,
  suspicious_pct numeric,
  similarity_pct numeric,
  ai_pct numeric,
  unrecognized_lang_pct numeric,
  status text,
  payload jsonb NOT NULL,
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_similarity_reviews_staff ON public.similarity_reviews(reviewer_staff_id);
CREATE INDEX IF NOT EXISTS idx_similarity_reviews_faculty ON public.similarity_reviews(faculty_id);
CREATE INDEX IF NOT EXISTS idx_similarity_reviews_researcher ON public.similarity_reviews(researcher_id);

CREATE TABLE IF NOT EXISTS public.similarity_metadata (
  id text PRIMARY KEY DEFAULT 'default',
  software text DEFAULT 'Compilatio Magister+',
  threshold_similarity_pct numeric DEFAULT 20,
  collections jsonb DEFAULT '[]'::jsonb,
  improvement_cases jsonb DEFAULT '[]'::jsonb,
  updated_by text,
  updated_at timestamptz DEFAULT now()
);

-- 7. Jornadas de Capacitación Docente (reemplaza jornadas_files/state/jornadas_store.json)
CREATE TABLE IF NOT EXISTS public.jornada_editions (
  id text PRIMARY KEY,
  edition_number integer NOT NULL,
  edition_label text NOT NULL,
  year integer NOT NULL,
  title text NOT NULL,
  status text,
  total_hours numeric DEFAULT 9,
  min_hours_required numeric DEFAULT 6,
  summary_counts jsonb DEFAULT '{}'::jsonb,
  sessions jsonb DEFAULT '[]'::jsonb,
  survey_metrics jsonb DEFAULT '[]'::jsonb,
  topic_clusters jsonb DEFAULT '[]'::jsonb,
  poster_url text,
  agenda_pdf_url text,
  metadata jsonb NOT NULL,
  updated_by text,
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.jornada_participants (
  id text PRIMARY KEY,
  edition_id text NOT NULL REFERENCES public.jornada_editions(id),
  researcher_id uuid REFERENCES public.researchers(id),
  faculty_id uuid REFERENCES public.faculties(id),
  documento text,
  nombre text NOT NULL,
  correo text,
  rol text,
  sede text,
  facultad text,
  grupo text,
  asistencia_dia1 boolean DEFAULT false,
  asistencia_dia2 boolean DEFAULT false,
  evaluacion_completada boolean DEFAULT false,
  puntaje_evaluacion numeric,
  horas_acumuladas numeric DEFAULT 0,
  cumple_certificacion boolean DEFAULT false,
  payload jsonb NOT NULL,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_jornada_participants_edition ON public.jornada_participants(edition_id);
CREATE INDEX IF NOT EXISTS idx_jornada_participants_researcher ON public.jornada_participants(researcher_id);
CREATE INDEX IF NOT EXISTS idx_jornada_participants_faculty ON public.jornada_participants(faculty_id);

-- 8. Finanzas DataWave — Órdenes de Compra y Ejecución Presupuestal (reemplaza finances_datawave_store.json)
CREATE TABLE IF NOT EXISTS public.finance_purchase_orders (
  id text PRIMARY KEY,
  po_number text NOT NULL,
  po_date text,
  year integer,
  provider_nit text,
  provider_name text,
  account_code text,
  account_name text,
  order_description text,
  amount numeric DEFAULT 0,
  status text,
  researcher_id uuid REFERENCES public.researchers(id),
  book_id uuid REFERENCES public.books(id),
  payload jsonb NOT NULL,
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_finance_po_year ON public.finance_purchase_orders(year);
CREATE INDEX IF NOT EXISTS idx_finance_po_researcher ON public.finance_purchase_orders(researcher_id);

CREATE TABLE IF NOT EXISTS public.finance_datawave_snapshots (
  id text PRIMARY KEY DEFAULT 'current',
  source text DEFAULT 'DataWave — Bodega Financiera Universidad Simón Bolívar',
  cost_center jsonb DEFAULT '{}'::jsonb,
  budget_execution_2026 jsonb DEFAULT '[]'::jsonb,
  monthly_execution_2026 jsonb DEFAULT '[]'::jsonb,
  providers_summary jsonb DEFAULT '[]'::jsonb,
  exported_at text,
  updated_by text,
  updated_at timestamptz DEFAULT now()
);

-- 9. ROW LEVEL SECURITY (RLS) ESTRICTA EN TODAS LAS NUEVAS TABLAS DE FASE 1
ALTER TABLE public.editorial_staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.manuscript_dossiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.apc_budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.apc_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.translation_deposits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.translation_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.similarity_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.similarity_metadata ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jornada_editions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jornada_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_datawave_snapshots ENABLE ROW LEVEL SECURITY;

-- Función auxiliar segura para consultar el rol efectivo de la sesión autenticada
CREATE OR REPLACE FUNCTION public.current_app_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    auth.jwt() -> 'user_metadata' ->> 'app_role',
    (SELECT role FROM public.user_profiles WHERE id = auth.uid()),
    ''
  );
$$;

-- Políticas de acceso por rol (idempotentes mediante verificación en pg_policies):
DO $$
BEGIN
  -- 9.1. editorial_staff
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'editorial_staff' AND policyname = 'staff_read_authenticated') THEN
    CREATE POLICY "staff_read_authenticated" ON public.editorial_staff
      FOR SELECT TO authenticated
      USING (public.current_app_role() NOT IN ('investigador', 'decano_facultad'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'editorial_staff' AND policyname = 'staff_admin_all') THEN
    CREATE POLICY "staff_admin_all" ON public.editorial_staff
      FOR ALL TO authenticated
      USING (public.current_app_role() = 'admin')
      WITH CHECK (public.current_app_role() = 'admin');
  END IF;

  -- 9.2. manuscript_dossiers
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'manuscript_dossiers' AND policyname = 'dossiers_select_scoped') THEN
    CREATE POLICY "dossiers_select_scoped" ON public.manuscript_dossiers
      FOR SELECT TO authenticated
      USING (
        public.current_app_role() IN ('admin', 'director', 'coord_proyectos', 'gestor_firmas', 'editor_libros', 'editor_revista', 'asistente', 'mentor')
        OR (public.current_app_role() = 'decano_facultad' AND faculty_name = (auth.jwt() -> 'user_metadata' ->> 'canonical_faculty'))
        OR (doc_id IS NOT NULL AND doc_id = (auth.jwt() -> 'user_metadata' ->> 'doc_id'))
        OR (lower(coalesce(author_email, '')) = lower(coalesce(auth.jwt() ->> 'email', '')))
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'manuscript_dossiers' AND policyname = 'dossiers_write_staff') THEN
    CREATE POLICY "dossiers_write_staff" ON public.manuscript_dossiers
      FOR ALL TO authenticated
      USING (public.current_app_role() IN ('admin', 'director', 'coord_proyectos', 'editor_libros', 'editor_revista', 'asistente'))
      WITH CHECK (public.current_app_role() IN ('admin', 'director', 'coord_proyectos', 'editor_libros', 'editor_revista', 'asistente'));
  END IF;

  -- 9.3. apc_budgets & apc_payments
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'apc_budgets' AND policyname = 'apc_budgets_staff_select') THEN
    CREATE POLICY "apc_budgets_staff_select" ON public.apc_budgets
      FOR SELECT TO authenticated
      USING (public.current_app_role() IN ('admin', 'director', 'coord_proyectos'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'apc_budgets' AND policyname = 'apc_budgets_staff_write') THEN
    CREATE POLICY "apc_budgets_staff_write" ON public.apc_budgets
      FOR ALL TO authenticated
      USING (public.current_app_role() IN ('admin', 'coord_proyectos'))
      WITH CHECK (public.current_app_role() IN ('admin', 'coord_proyectos'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'apc_payments' AND policyname = 'apc_payments_select_scoped') THEN
    CREATE POLICY "apc_payments_select_scoped" ON public.apc_payments
      FOR SELECT TO authenticated
      USING (
        public.current_app_role() IN ('admin', 'director', 'coord_proyectos')
        OR (public.current_app_role() = 'decano_facultad' AND facultad = (auth.jwt() -> 'user_metadata' ->> 'canonical_faculty'))
        OR (cedula IS NOT NULL AND cedula = (auth.jwt() -> 'user_metadata' ->> 'doc_id'))
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'apc_payments' AND policyname = 'apc_payments_write_staff') THEN
    CREATE POLICY "apc_payments_write_staff" ON public.apc_payments
      FOR ALL TO authenticated
      USING (public.current_app_role() IN ('admin', 'coord_proyectos'))
      WITH CHECK (public.current_app_role() IN ('admin', 'coord_proyectos'));
  END IF;

  -- 9.4. translation_deposits & translation_orders
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'translation_deposits' AND policyname = 'trans_deposits_staff_select') THEN
    CREATE POLICY "trans_deposits_staff_select" ON public.translation_deposits
      FOR SELECT TO authenticated
      USING (public.current_app_role() IN ('admin', 'director', 'coord_proyectos'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'translation_deposits' AND policyname = 'trans_deposits_staff_write') THEN
    CREATE POLICY "trans_deposits_staff_write" ON public.translation_deposits
      FOR ALL TO authenticated
      USING (public.current_app_role() IN ('admin', 'coord_proyectos'))
      WITH CHECK (public.current_app_role() IN ('admin', 'coord_proyectos'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'translation_orders' AND policyname = 'trans_orders_select_scoped') THEN
    CREATE POLICY "trans_orders_select_scoped" ON public.translation_orders
      FOR SELECT TO authenticated
      USING (
        public.current_app_role() IN ('admin', 'director', 'coord_proyectos')
        OR (public.current_app_role() = 'decano_facultad' AND facultad = (auth.jwt() -> 'user_metadata' ->> 'canonical_faculty'))
        OR (cedula IS NOT NULL AND cedula = (auth.jwt() -> 'user_metadata' ->> 'doc_id'))
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'translation_orders' AND policyname = 'trans_orders_write_staff') THEN
    CREATE POLICY "trans_orders_write_staff" ON public.translation_orders
      FOR ALL TO authenticated
      USING (public.current_app_role() IN ('admin', 'coord_proyectos'))
      WITH CHECK (public.current_app_role() IN ('admin', 'coord_proyectos'));
  END IF;

  -- 9.5. similarity_reviews & similarity_metadata
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'similarity_reviews' AND policyname = 'sim_reviews_staff') THEN
    CREATE POLICY "sim_reviews_staff" ON public.similarity_reviews
      FOR ALL TO authenticated
      USING (public.current_app_role() IN ('admin', 'director', 'coord_proyectos', 'editor_libros', 'editor_revista', 'asistente'))
      WITH CHECK (public.current_app_role() IN ('admin', 'editor_libros', 'editor_revista', 'asistente'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'similarity_metadata' AND policyname = 'sim_meta_staff') THEN
    CREATE POLICY "sim_meta_staff" ON public.similarity_metadata
      FOR ALL TO authenticated
      USING (public.current_app_role() IN ('admin', 'director', 'coord_proyectos', 'editor_libros', 'editor_revista', 'asistente'))
      WITH CHECK (public.current_app_role() IN ('admin', 'editor_libros', 'editor_revista', 'asistente'));
  END IF;

  -- 9.6. jornada_editions & jornada_participants
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'jornada_editions' AND policyname = 'jornada_editions_select') THEN
    CREATE POLICY "jornada_editions_select" ON public.jornada_editions
      FOR SELECT TO authenticated
      USING (public.current_app_role() IN ('admin', 'director', 'editor_libros', 'editor_revista', 'asistente', 'coord_libros'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'jornada_editions' AND policyname = 'jornada_editions_write') THEN
    CREATE POLICY "jornada_editions_write" ON public.jornada_editions
      FOR ALL TO authenticated
      USING (public.current_app_role() IN ('admin', 'editor_libros', 'editor_revista', 'asistente'))
      WITH CHECK (public.current_app_role() IN ('admin', 'editor_libros', 'editor_revista', 'asistente'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'jornada_participants' AND policyname = 'jornada_part_select') THEN
    CREATE POLICY "jornada_part_select" ON public.jornada_participants
      FOR SELECT TO authenticated
      USING (
        public.current_app_role() IN ('admin', 'director', 'editor_libros', 'editor_revista', 'asistente', 'coord_libros')
        OR (documento IS NOT NULL AND documento = (auth.jwt() -> 'user_metadata' ->> 'doc_id'))
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'jornada_participants' AND policyname = 'jornada_part_write') THEN
    CREATE POLICY "jornada_part_write" ON public.jornada_participants
      FOR ALL TO authenticated
      USING (public.current_app_role() IN ('admin', 'editor_libros', 'editor_revista', 'asistente'))
      WITH CHECK (public.current_app_role() IN ('admin', 'editor_libros', 'editor_revista', 'asistente'));
  END IF;

  -- 9.7. finance_purchase_orders & finance_datawave_snapshots
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'finance_purchase_orders' AND policyname = 'finance_po_admin') THEN
    CREATE POLICY "finance_po_admin" ON public.finance_purchase_orders
      FOR ALL TO authenticated
      USING (public.current_app_role() = 'admin')
      WITH CHECK (public.current_app_role() = 'admin');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'finance_datawave_snapshots' AND policyname = 'finance_snap_admin') THEN
    CREATE POLICY "finance_snap_admin" ON public.finance_datawave_snapshots
      FOR ALL TO authenticated
      USING (public.current_app_role() = 'admin')
      WITH CHECK (public.current_app_role() = 'admin');
  END IF;
END $$;
