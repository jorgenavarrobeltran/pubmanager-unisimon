-- ============================================================================
-- FASE 3 — EVALUACIÓN PONDERADA DEL EQUIPO, METAS POR ROL Y POLÍTICAS SLA
-- Universidad Simón Bolívar · Departamento de Publicaciones
-- Fecha: 2026-11-30
-- ============================================================================

-- 1. Políticas Oficiales de Tiempos de Respuesta (SLA) aprobadas por Jefatura
CREATE TABLE IF NOT EXISTS public.editorial_sla_policies (
  service_key text PRIMARY KEY,
  service_label text NOT NULL,
  max_days integer NOT NULL,
  day_counting_mode text NOT NULL DEFAULT 'business_days', -- 'business_days' | 'calendar_days'
  target_compliance_pct numeric NOT NULL DEFAULT 90,
  responsible_roles text[] DEFAULT '{}'::text[],
  description text,
  updated_by text,
  updated_at timestamptz DEFAULT now()
);

INSERT INTO public.editorial_sla_policies (service_key, service_label, max_days, day_counting_mode, target_compliance_pct, responsible_roles, description)
VALUES
  ('similitud_compilatio', 'Revisión de Similitud Compilatio', 3, 'business_days', 90, ARRAY['asistente', 'editor_revista', 'editor_libros'], 'Tiempo máximo desde la solicitud del docente hasta el dictamen Compilatio Magister+ (≤ 3 días hábiles).'),
  ('traduccion_interna', 'Cotización y Gestión Interna Traducción ENAGO', 3, 'business_days', 90, ARRAY['coord_proyectos', 'editor_revista', 'editor_libros'], 'Tiempo máximo de revisión editorial y radicación/cotización ante ENAGO (≤ 3 días hábiles).'),
  ('traduccion_entrega_total', 'Entrega Total Traducción / Edición ENAGO', 15, 'calendar_days', 90, ARRAY['coord_proyectos', 'editor_revista', 'editor_libros'], 'Tiempo total desde confirmación de orden UNISIL hasta entrega final al investigador (≤ 15 días).'),
  ('apc_elegibilidad', 'Validación de Elegibilidad APC', 5, 'business_days', 90, ARRAY['coord_proyectos', 'editor_revista', 'editor_libros', 'director'], 'Validación de cuartil SCImago/Scopus, checklist normativo y trámite de autorización APC (≤ 5 días hábiles).'),
  ('certificados_minciencias', 'Expedición de Certificados y Avales Minciencias', 5, 'business_days', 90, ARRAY['editor_libros', 'gestor_firmas', 'admin'], 'Revisión documental, proyección y firma de certificados editoriales y avales institucionales (≤ 5 días hábiles).')
ON CONFLICT (service_key) DO UPDATE SET
  max_days = EXCLUDED.max_days,
  day_counting_mode = EXCLUDED.day_counting_mode,
  service_label = EXCLUDED.service_label,
  description = EXCLUDED.description,
  updated_at = now();

-- 2. Perfiles de Evaluación Ponderada por Rol Operativo (Suma de pesos = 100%)
CREATE TABLE IF NOT EXISTS public.editorial_role_profiles (
  profile_key text PRIMARY KEY,
  profile_name text NOT NULL,
  applies_to_description text NOT NULL,
  kpis jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_by text,
  updated_at timestamptz DEFAULT now()
);

INSERT INTO public.editorial_role_profiles (profile_key, profile_name, applies_to_description, kpis)
VALUES
  (
    'coeditor_gestor',
    'Coeditor(a) de Revista Científica y Gestor(a) Editorial de Facultad',
    'Yessica Muñoz, Alejandro Corrales, Heidy Borja, Jair Padilla, Wendy Almendrales y Danilo Valenzuela',
    '[
      {"key": "journal_books", "label": "Gestión Editorial Revista OJS / Sello Libros", "weight": 30, "annualTarget": 24, "unit": "artículos/obras"},
      {"key": "mentoring", "label": "Mentorías Investigativas y Metri-K", "weight": 20, "annualTarget": 18, "unit": "sesiones"},
      {"key": "apc_translations", "label": "Apoyos Publicación Facultad (APC + ENAGO + Expedientes)", "weight": 20, "annualTarget": 20, "unit": "apoyos"},
      {"key": "compilatio", "label": "Revisiones de Similitud Compilatio", "weight": 15, "annualTarget": 15, "unit": "revisiones"},
      {"key": "sla_compliance", "label": "Cumplimiento de Tiempos de Respuesta (SLA)", "weight": 15, "annualTarget": 90, "unit": "% SLA"}
    ]'::jsonb
  ),
  (
    'lider_similitud_divulgacion',
    'Líder Transversal de Similitud (Compilatio) y Divulgación Científica',
    'Juan Fernando Piñerez Pérez',
    '[
      {"key": "compilatio", "label": "Revisión Transversal Similitud Compilatio (Posgrados y Artículos)", "weight": 50, "annualTarget": 70, "unit": "revisiones"},
      {"key": "sla_compliance", "label": "Cumplimiento SLA Similitud (≤ 3 días hábiles)", "weight": 25, "annualTarget": 90, "unit": "% SLA"},
      {"key": "tasks_training", "label": "Divulgación Científica, Planificador y Capacitación", "weight": 25, "annualTarget": 12, "unit": "entregables"}
    ]'::jsonb
  ),
  (
    'admin_ojs_mentoria',
    'Administración Técnica OJS (5 Revistas) y Mentoría Transversal',
    'Sharon Andrea Benítez Ayala',
    '[
      {"key": "ojs_all_journals", "label": "Administración OJS, DOI y Metadatos (5 Revistas)", "weight": 45, "annualTarget": 110, "unit": "artículos OJS"},
      {"key": "mentoring", "label": "Mentorías a Investigadores y Seguimiento Metri-K", "weight": 30, "annualTarget": 20, "unit": "sesiones"},
      {"key": "tasks_training", "label": "Ejecución en Planificador y Escuela de Editores", "weight": 25, "annualTarget": 15, "unit": "tareas"}
    ]'::jsonb
  ),
  (
    'coord_proyectos_apc_enago',
    'Coordinación de Proyectos Especiales (Fondo APC y Paquete ENAGO)',
    'Fernando Alberto Peñaranda',
    '[
      {"key": "apc_global", "label": "Gestión Fondo Institucional APC y Recuperación AF-ID", "weight": 40, "annualTarget": 75, "unit": "pagos APC"},
      {"key": "enago_global", "label": "Control Paquete Prepagado y Órdenes ENAGO UNISIL", "weight": 35, "annualTarget": 45, "unit": "encargos"},
      {"key": "sla_compliance", "label": "Cumplimiento SLA ENAGO (≤3d / ≤15d) y APC (≤5d)", "weight": 25, "annualTarget": 90, "unit": "% SLA"}
    ]'::jsonb
  ),
  (
    'gestor_firmas_avales',
    'Gestión Documental de Firmas y Avales Minciencias — Vicerrectoría',
    'Lizyany Coronado Martínez',
    '[
      {"key": "certificates", "label": "Revisión de Soportes y Trámite de Firma de Avales", "weight": 65, "annualTarget": 45, "unit": "certificados"},
      {"key": "sla_compliance", "label": "Cumplimiento SLA Certificados Minciencias (≤ 5 días hábiles)", "weight": 35, "annualTarget": 90, "unit": "% SLA"}
    ]'::jsonb
  )
ON CONFLICT (profile_key) DO UPDATE SET
  profile_name = EXCLUDED.profile_name,
  applies_to_description = EXCLUDED.applies_to_description,
  kpis = EXCLUDED.kpis,
  updated_at = now();

-- 3. Línea Base Histórica 2025 Complementaria por Integrante (editable por Admin)
CREATE TABLE IF NOT EXISTS public.team_historical_baselines (
  staff_id text PRIMARY KEY REFERENCES public.editorial_staff(id),
  year integer NOT NULL DEFAULT 2025,
  mentoring_baseline integer DEFAULT 0,
  compilatio_baseline integer DEFAULT 0,
  certificates_baseline integer DEFAULT 0,
  notes text,
  updated_by text,
  updated_at timestamptz DEFAULT now()
);

-- 4. Seguridad RLS estricta en las nuevas tablas de Fase 3
ALTER TABLE public.editorial_sla_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.editorial_role_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_historical_baselines ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'editorial_sla_policies' AND policyname = 'sla_policies_read_auth') THEN
    CREATE POLICY "sla_policies_read_auth" ON public.editorial_sla_policies FOR SELECT TO authenticated USING (true);
    CREATE POLICY "sla_policies_write_admin" ON public.editorial_sla_policies FOR ALL TO authenticated
      USING (public.current_app_role() = 'admin') WITH CHECK (public.current_app_role() = 'admin');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'editorial_role_profiles' AND policyname = 'role_profiles_read_staff') THEN
    CREATE POLICY "role_profiles_read_staff" ON public.editorial_role_profiles FOR SELECT TO authenticated
      USING (public.current_app_role() NOT IN ('investigador', 'decano_facultad'));
    CREATE POLICY "role_profiles_write_admin" ON public.editorial_role_profiles FOR ALL TO authenticated
      USING (public.current_app_role() = 'admin') WITH CHECK (public.current_app_role() = 'admin');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'team_historical_baselines' AND policyname = 'baselines_staff') THEN
    CREATE POLICY "baselines_staff" ON public.team_historical_baselines FOR SELECT TO authenticated
      USING (public.current_app_role() IN ('admin', 'director'));
    CREATE POLICY "baselines_write_admin" ON public.team_historical_baselines FOR ALL TO authenticated
      USING (public.current_app_role() = 'admin') WITH CHECK (public.current_app_role() = 'admin');
  END IF;
END $$;
