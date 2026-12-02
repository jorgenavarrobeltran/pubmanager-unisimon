-- ============================================================================
-- Migración: Soporte nativo multi-ODS (1..17) en apc_payments y manuscript_dossiers
-- Respeta los ODS asignados por clasificador Scopus/Aurora/OpenAlex vía DOI/EID
-- ============================================================================

ALTER TABLE public.apc_payments
  ADD COLUMN IF NOT EXISTS sdg_goals integer[] DEFAULT '{}'::integer[],
  ADD COLUMN IF NOT EXISTS sdg_source text,
  ADD COLUMN IF NOT EXISTS sdg_details jsonb DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS sdg_updated_at timestamptz;

ALTER TABLE public.manuscript_dossiers
  ADD COLUMN IF NOT EXISTS sdg_goals integer[] DEFAULT '{}'::integer[],
  ADD COLUMN IF NOT EXISTS sdg_source text;
