-- ============================================================================
-- FASE 2 — TUBERÍA ÚNICA "DE BORRADOR A SCOPUS" Y RECUPERACIÓN DE AF-ID
-- Universidad Simón Bolívar · Departamento de Publicaciones
-- Fecha: 2026-11-30
-- ============================================================================

-- 1. Enriquecer manuscript_dossiers para separar bandeja activa ('operativo')
--    del histórico unificado ('historico_consolidado') y medir conversión Scopus
ALTER TABLE public.manuscript_dossiers
  ADD COLUMN IF NOT EXISTS origin_kind text NOT NULL DEFAULT 'operativo',
  ADD COLUMN IF NOT EXISTS has_similarity boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS has_translation boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS has_apc boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS in_scopus boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS has_unisimon_afid boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS scopus_eid text,
  ADD COLUMN IF NOT EXISTS scopus_doi text,
  ADD COLUMN IF NOT EXISTS scopus_citations integer DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pipeline_stage text DEFAULT 'RADICADO';

CREATE INDEX IF NOT EXISTS idx_manuscript_dossiers_origin ON public.manuscript_dossiers(origin_kind);
CREATE INDEX IF NOT EXISTS idx_manuscript_dossiers_year ON public.manuscript_dossiers(year);
CREATE INDEX IF NOT EXISTS idx_manuscript_dossiers_stage ON public.manuscript_dossiers(pipeline_stage);

-- 2. Tabla relacional para Gestión y Recuperación de Afiliación Scopus (AF-ID 60106970 / 60112687)
CREATE TABLE IF NOT EXISTS public.scopus_afid_recoveries (
  id text PRIMARY KEY,
  apc_payment_id text UNIQUE REFERENCES public.apc_payments(id),
  manuscript_id text REFERENCES public.manuscript_dossiers(id),
  researcher_id uuid REFERENCES public.researchers(id),
  faculty_id uuid REFERENCES public.faculties(id),
  assigned_staff_id text REFERENCES public.editorial_staff(id),
  year integer NOT NULL,
  title text NOT NULL,
  journal text,
  quartile text,
  scopus_eid text,
  scopus_doi text,
  author_name text NOT NULL,
  author_email text,
  cedula text,
  faculty_name text,
  campus text DEFAULT 'Barranquilla',
  target_afid text NOT NULL DEFAULT '60106970',
  paid_cop numeric DEFAULT 0,
  citations integer DEFAULT 0,
  recovery_status text NOT NULL DEFAULT 'DETECTADO_SIN_AFID',
  elsevier_ticket_code text,
  contacted_at timestamptz,
  submitted_to_scopus_at timestamptz,
  verified_at timestamptz,
  notes text,
  updated_by text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_afid_rec_status ON public.scopus_afid_recoveries(recovery_status);
CREATE INDEX IF NOT EXISTS idx_afid_rec_faculty ON public.scopus_afid_recoveries(faculty_id);
CREATE INDEX IF NOT EXISTS idx_afid_rec_staff ON public.scopus_afid_recoveries(assigned_staff_id);

ALTER TABLE public.scopus_afid_recoveries ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'scopus_afid_recoveries' AND policyname = 'afid_rec_select_scoped') THEN
    CREATE POLICY "afid_rec_select_scoped" ON public.scopus_afid_recoveries
      FOR SELECT TO authenticated
      USING (
        public.current_app_role() IN ('admin', 'director', 'coord_proyectos', 'editor_libros', 'editor_revista', 'asistente')
        OR (public.current_app_role() = 'decano_facultad' AND faculty_name = public.current_user_faculty())
        OR (cedula IS NOT NULL AND cedula <> '' AND cedula = public.current_user_doc_id())
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'scopus_afid_recoveries' AND policyname = 'afid_rec_write_staff') THEN
    CREATE POLICY "afid_rec_write_staff" ON public.scopus_afid_recoveries
      FOR ALL TO authenticated
      USING (public.current_app_role() IN ('admin', 'coord_proyectos', 'editor_libros', 'editor_revista', 'asistente'))
      WITH CHECK (public.current_app_role() IN ('admin', 'coord_proyectos', 'editor_libros', 'editor_revista', 'asistente'));
  END IF;
END $$;
