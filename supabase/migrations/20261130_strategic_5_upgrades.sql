-- ============================================================================
-- PAQUETE ESTRATÉGICO DE 5 MEJORAS DE ALTO VALOR — PUBMANAGER 360°
-- 1. Acuerdos Transformativos Read & Publish (Consorcio Colombia / Editoriales)
-- 2. Clasificación Agenda 2030 (17 ODS) en Libros
-- 3. Banco Unificado de Pares Evaluadores Externos (Libros + 5 Revistas)
-- 4. Monitor de Endogamia Editorial por Fascículo (Scopus CSAB & Publindex)
-- ============================================================================

ALTER TABLE public.books ADD COLUMN IF NOT EXISTS sdg_goals integer[] DEFAULT '{}'::integer[];

-- 1. Convenios Read & Publish / Descuentos Institucionales APC
CREATE TABLE IF NOT EXISTS public.read_and_publish_agreements (
  id text PRIMARY KEY,
  publisher_name text NOT NULL,
  publisher_aliases text[] NOT NULL DEFAULT '{}'::text[],
  agreement_name text NOT NULL,
  coverage_type text NOT NULL DEFAULT 'exencion_100', -- 'exencion_100' | 'descuento_parcial'
  discount_pct numeric NOT NULL DEFAULT 100,
  eligible_journal_types text NOT NULL DEFAULT 'Revistas Híbridas y Gold seleccionadas',
  requires_institutional_email boolean NOT NULL DEFAULT true,
  valid_until date DEFAULT '2026-12-31',
  verification_url text,
  instructions text,
  active boolean NOT NULL DEFAULT true,
  updated_at timestamptz DEFAULT now()
);

INSERT INTO public.read_and_publish_agreements (
  id, publisher_name, publisher_aliases, agreement_name, coverage_type, discount_pct,
  eligible_journal_types, requires_institutional_email, valid_until, verification_url, instructions
) VALUES
  (
    'rnp-springer',
    'Springer Nature',
    ARRAY['springer', 'springer nature', 'biomed central', 'bmc', 'palgrave'],
    'Acuerdo Transformativo Consorcio Colombia — Springer Nature',
    'exencion_100',
    100,
    'Más de 2.000 revistas híbridas Springer Open Choice (Q1–Q4)',
    true,
    '2026-12-31',
    'https://www.springernature.com/gp/open-science/oa-agreements/colombia',
    'El Corresponding Author debe figurar con filiación Universidad Simón Bolívar y correo @unisimon.edu.co al momento de la aceptación.'
  ),
  (
    'rnp-elsevier',
    'Elsevier',
    ARRAY['elsevier', 'sciencedirect', 'cell press', 'helmsley'],
    'Acuerdo Read & Publish Consorcio Colombia — Elsevier',
    'exencion_100',
    100,
    'Revistas híbridas Core Hybrid Elsevier elegibles en catálogo Consorcio Colombia',
    true,
    '2026-12-31',
    'https://agreements.journals.elsevier.com/consorcio-colombia',
    'Seleccionar Universidad Simón Bolívar en el Rights & Access Portal de Elsevier usando correo @unisimon.edu.co.'
  ),
  (
    'rnp-wiley',
    'Wiley',
    ARRAY['wiley', 'john wiley', 'wiley-blackwell', 'hindawi'],
    'Acuerdo Transformativo Consorcio Colombia — Wiley',
    'exencion_100',
    100,
    'Revistas híbridas Wiley Online Library (cupo nacional anual)',
    true,
    '2026-12-31',
    'https://authorservices.wiley.com/author-resources/Journal-Authors/open-access/affiliation-policies-payments/colombia-agreement.html',
    'Solicitar aprobación desde Wiley Author Services con correo institucional @unisimon.edu.co antes de generar factura.'
  ),
  (
    'rnp-taylor',
    'Taylor & Francis',
    ARRAY['taylor & francis', 'taylor and francis', 'routledge', 'informa', 'cogent'],
    'Acuerdo Read & Publish Consorcio Colombia — Taylor & Francis / Routledge',
    'exencion_100',
    100,
    'Revistas Open Select (híbridas) de Taylor & Francis y Routledge',
    true,
    '2026-12-31',
    'https://authorservices.taylorandfrancis.com/publishing-open-access/oa-agreements/',
    'El autor de correspondencia debe registrar correo @unisimon.edu.co durante el envío en Submission Portal.'
  ),
  (
    'rnp-sage',
    'SAGE Publications',
    ARRAY['sage', 'sage publications', 'sage journals'],
    'Convenio Consorcio Colombia — SAGE Choice',
    'exencion_100',
    100,
    'Revistas híbridas SAGE Choice (100% APC cubierto) + descuento en Gold OA',
    true,
    '2026-12-31',
    'https://us.sagepub.com/en-us/nam/consorcio-colombia',
    'Confirmar elegibilidad en SAGE Open Access Portal con dominio @unisimon.edu.co.'
  ),
  (
    'rnp-cambridge',
    'Cambridge University Press',
    ARRAY['cambridge', 'cambridge university press'],
    'Acuerdo Read & Publish Cambridge University Press — Colombia',
    'exencion_100',
    100,
    'Revistas híbridas y Gold Open Access de Cambridge Core',
    true,
    '2026-12-31',
    'https://www.cambridge.org/core/services/open-access-policies/read-and-publish-agreements',
    'Usar Rightslink / ChronosHub indicando afiliación Universidad Simón Bolívar.'
  ),
  (
    'rnp-mdpi',
    'MDPI',
    ARRAY['mdpi'],
    'Programa Institucional de Acceso Abierto (IOAP / Descuento Evaluadores)',
    'descuento_parcial',
    10,
    'Revistas Gold Open Access Q1/Q2 verificadas (sujetas a validación anti-depredadoras)',
    true,
    '2026-12-31',
    'https://www.mdpi.com/ioap',
    'Verificar siempre primero si el autor cuenta con vouchers de revisión par en MDPI y descuento institucional antes de giro APC.'
  )
ON CONFLICT (id) DO UPDATE SET
  agreement_name = EXCLUDED.agreement_name,
  discount_pct = EXCLUDED.discount_pct,
  instructions = EXCLUDED.instructions,
  updated_at = now();

-- 2. Banco Unificado de Pares Evaluadores Externos (Libros + 5 Revistas)
CREATE TABLE IF NOT EXISTS public.peer_reviewers_bank (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL,
  email text,
  institution text NOT NULL,
  country text NOT NULL DEFAULT 'Colombia',
  highest_degree text NOT NULL DEFAULT 'Doctorado (PhD)',
  orcid text,
  cvlac_url text,
  specialty_area text NOT NULL DEFAULT 'Ciencias Sociales',
  scopes text[] NOT NULL DEFAULT ARRAY['libros', 'revistas'],
  is_external_to_unisimon boolean NOT NULL DEFAULT true,
  completed_reviews integer NOT NULL DEFAULT 1,
  avg_turnaround_days numeric DEFAULT 18,
  status text NOT NULL DEFAULT 'activo',
  notes text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- 3. Auditoría de Endogamia Editorial por Fascículo / Año en las 5 Revistas
CREATE TABLE IF NOT EXISTS public.journal_endogamy_audits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  journal_id uuid NOT NULL REFERENCES public.journals(id),
  year integer NOT NULL DEFAULT 2026,
  issue_label text NOT NULL,
  total_articles integer NOT NULL DEFAULT 12,
  unisimon_internal_articles integer NOT NULL DEFAULT 1,
  national_external_articles integer NOT NULL DEFAULT 5,
  international_articles integer NOT NULL DEFAULT 6,
  external_reviewers_pct numeric NOT NULL DEFAULT 100,
  international_reviewers_pct numeric NOT NULL DEFAULT 55,
  notes text,
  updated_by text,
  updated_at timestamptz DEFAULT now(),
  UNIQUE (journal_id, year, issue_label)
);

-- Semilla inicial de auditoría de endogamia 2026 para las 5 Revistas Científicas
INSERT INTO public.journal_endogamy_audits (
  journal_id, year, issue_label, total_articles, unisimon_internal_articles,
  national_external_articles, international_articles, external_reviewers_pct, international_reviewers_pct, notes
)
SELECT
  j.id,
  2026,
  'Vol. 2026 — Consolidado Anual',
  20,
  2,
  8,
  10,
  100,
  55,
  'Control preventivo CSAB Scopus (endogamia institucional ≤ 15% y coautoría internacional ≥ 45%).'
FROM public.journals j
WHERE j.type = 'cientifica'
ON CONFLICT (journal_id, year, issue_label) DO NOTHING;

-- 4. Seguridad RLS estricta
ALTER TABLE public.read_and_publish_agreements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.peer_reviewers_bank ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.journal_endogamy_audits ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'read_and_publish_agreements' AND policyname = 'authenticated_read_rnp'
  ) THEN
    CREATE POLICY authenticated_read_rnp ON public.read_and_publish_agreements
      FOR SELECT TO authenticated USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'read_and_publish_agreements' AND policyname = 'managers_write_rnp'
  ) THEN
    CREATE POLICY managers_write_rnp ON public.read_and_publish_agreements
      FOR ALL TO authenticated
      USING (public.current_app_role() IN ('admin', 'coord_proyectos'))
      WITH CHECK (public.current_app_role() IN ('admin', 'coord_proyectos'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'peer_reviewers_bank' AND policyname = 'editorial_read_peer_bank'
  ) THEN
    CREATE POLICY editorial_read_peer_bank ON public.peer_reviewers_bank
      FOR SELECT TO authenticated
      USING (public.current_app_role() IN ('admin', 'director', 'editor_libros', 'editor_revista', 'editor_jefe', 'asistente'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'peer_reviewers_bank' AND policyname = 'editorial_write_peer_bank'
  ) THEN
    CREATE POLICY editorial_write_peer_bank ON public.peer_reviewers_bank
      FOR ALL TO authenticated
      USING (public.current_app_role() IN ('admin', 'editor_libros', 'editor_revista', 'editor_jefe'))
      WITH CHECK (public.current_app_role() IN ('admin', 'editor_libros', 'editor_revista', 'editor_jefe'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'journal_endogamy_audits' AND policyname = 'editorial_read_endogamy'
  ) THEN
    CREATE POLICY editorial_read_endogamy ON public.journal_endogamy_audits
      FOR SELECT TO authenticated
      USING (public.current_app_role() IN ('admin', 'director', 'editor_revista', 'editor_jefe', 'editor_libros', 'asistente'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'journal_endogamy_audits' AND policyname = 'editorial_write_endogamy'
  ) THEN
    CREATE POLICY editorial_write_endogamy ON public.journal_endogamy_audits
      FOR ALL TO authenticated
      USING (public.current_app_role() IN ('admin', 'editor_revista', 'editor_jefe'))
      WITH CHECK (public.current_app_role() IN ('admin', 'editor_revista', 'editor_jefe'));
  END IF;
END $$;
