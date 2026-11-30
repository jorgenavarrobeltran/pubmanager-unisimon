-- ============================================================================
-- FASE 1B — ENDURECIMIENTO RLS SIN USER_METADATA (PUBMANAGER 360°)
-- Reemplaza lecturas de user_metadata (editable por cliente) por columnas
-- protegidas en public.user_profiles + app_metadata del servidor, y usa
-- SECURITY INVOKER para eliminar exposición RPC innecesaria.
-- ============================================================================

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS app_role text,
  ADD COLUMN IF NOT EXISTS doc_id text,
  ADD COLUMN IF NOT EXISTS canonical_faculty text;

-- Sincronizar metadatos existentes de cuentas provisionadas hacia user_profiles
UPDATE public.user_profiles up
SET
  app_role = COALESCE(up.app_role, au.raw_user_meta_data ->> 'app_role', up.role),
  doc_id = COALESCE(up.doc_id, au.raw_user_meta_data ->> 'doc_id'),
  canonical_faculty = COALESCE(up.canonical_faculty, au.raw_user_meta_data ->> 'canonical_faculty')
FROM auth.users au
WHERE up.id = au.id;

CREATE OR REPLACE FUNCTION public.current_app_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT COALESCE(
    auth.jwt() -> 'app_metadata' ->> 'app_role',
    (SELECT COALESCE(app_role, role) FROM public.user_profiles WHERE id = auth.uid()),
    ''
  );
$$;

CREATE OR REPLACE FUNCTION public.current_user_doc_id()
RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT COALESCE(
    auth.jwt() -> 'app_metadata' ->> 'doc_id',
    (SELECT doc_id FROM public.user_profiles WHERE id = auth.uid()),
    ''
  );
$$;

CREATE OR REPLACE FUNCTION public.current_user_faculty()
RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT COALESCE(
    auth.jwt() -> 'app_metadata' ->> 'canonical_faculty',
    (SELECT canonical_faculty FROM public.user_profiles WHERE id = auth.uid()),
    ''
  );
$$;

ALTER POLICY "dossiers_select_scoped" ON public.manuscript_dossiers
  USING (
    public.current_app_role() IN ('admin', 'director', 'coord_proyectos', 'gestor_firmas', 'editor_libros', 'editor_revista', 'asistente', 'mentor')
    OR (public.current_app_role() = 'decano_facultad' AND faculty_name = public.current_user_faculty())
    OR (doc_id IS NOT NULL AND doc_id <> '' AND doc_id = public.current_user_doc_id())
    OR (lower(coalesce(author_email, '')) = lower(coalesce(auth.jwt() ->> 'email', '')))
  );

ALTER POLICY "apc_payments_select_scoped" ON public.apc_payments
  USING (
    public.current_app_role() IN ('admin', 'director', 'coord_proyectos')
    OR (public.current_app_role() = 'decano_facultad' AND facultad = public.current_user_faculty())
    OR (cedula IS NOT NULL AND cedula <> '' AND cedula = public.current_user_doc_id())
  );

ALTER POLICY "trans_orders_select_scoped" ON public.translation_orders
  USING (
    public.current_app_role() IN ('admin', 'director', 'coord_proyectos')
    OR (public.current_app_role() = 'decano_facultad' AND facultad = public.current_user_faculty())
    OR (cedula IS NOT NULL AND cedula <> '' AND cedula = public.current_user_doc_id())
  );

ALTER POLICY "jornada_part_select" ON public.jornada_participants
  USING (
    public.current_app_role() IN ('admin', 'director', 'editor_libros', 'editor_revista', 'asistente', 'coord_libros')
    OR (documento IS NOT NULL AND documento <> '' AND documento = public.current_user_doc_id())
  );
