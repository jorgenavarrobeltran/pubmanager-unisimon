-- ============================================================================
-- ACTIVACIÓN SEGURA DE RLS EN LAS 20 TABLAS LEGADAS PREEXISTENTES + HARDENING
-- Referencia: https://supabase.com/docs/guides/database/database-linter?lint=0013_rls_disabled_in_public
-- ============================================================================

ALTER FUNCTION public.update_updated_at() SET search_path = public;

-- 1. Habilitar RLS en las 20 tablas legadas
ALTER TABLE public.faculties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.journals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.journal_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.journal_indexations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.journal_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.editorial_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chapter_authors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.book_stages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.book_peer_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.book_quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.book_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.editor_school_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.editor_school_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.session_attendees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.certificates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  -- Catálogos autenticados
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'faculties' AND policyname = 'faculties_read_auth') THEN
    CREATE POLICY "faculties_read_auth" ON public.faculties FOR SELECT TO authenticated USING (true);
    CREATE POLICY "faculties_write_admin" ON public.faculties FOR ALL TO authenticated USING (public.current_app_role() = 'admin') WITH CHECK (public.current_app_role() = 'admin');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'journals' AND policyname = 'journals_read_auth') THEN
    CREATE POLICY "journals_read_auth" ON public.journals FOR SELECT TO authenticated USING (true);
    CREATE POLICY "journals_write_staff" ON public.journals FOR ALL TO authenticated
      USING (public.current_app_role() IN ('admin', 'editor_revista', 'editor_libros', 'editor_jefe'))
      WITH CHECK (public.current_app_role() IN ('admin', 'editor_revista', 'editor_libros', 'editor_jefe'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'journal_links' AND policyname = 'jlinks_read_auth') THEN
    CREATE POLICY "jlinks_read_auth" ON public.journal_links FOR SELECT TO authenticated USING (true);
    CREATE POLICY "jlinks_write_staff" ON public.journal_links FOR ALL TO authenticated
      USING (public.current_app_role() IN ('admin', 'editor_revista', 'editor_libros', 'editor_jefe'))
      WITH CHECK (public.current_app_role() IN ('admin', 'editor_revista', 'editor_libros', 'editor_jefe'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'journal_indexations' AND policyname = 'jidx_read_auth') THEN
    CREATE POLICY "jidx_read_auth" ON public.journal_indexations FOR SELECT TO authenticated USING (true);
    CREATE POLICY "jidx_write_staff" ON public.journal_indexations FOR ALL TO authenticated
      USING (public.current_app_role() IN ('admin', 'editor_revista', 'editor_libros', 'editor_jefe'))
      WITH CHECK (public.current_app_role() IN ('admin', 'editor_revista', 'editor_libros', 'editor_jefe'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'journal_metrics' AND policyname = 'jmetrics_read_auth') THEN
    CREATE POLICY "jmetrics_read_auth" ON public.journal_metrics FOR SELECT TO authenticated USING (true);
    CREATE POLICY "jmetrics_write_staff" ON public.journal_metrics FOR ALL TO authenticated
      USING (public.current_app_role() IN ('admin', 'editor_revista', 'editor_libros', 'editor_jefe'))
      WITH CHECK (public.current_app_role() IN ('admin', 'editor_revista', 'editor_libros', 'editor_jefe'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'editorial_policies' AND policyname = 'epolicies_read_staff') THEN
    CREATE POLICY "epolicies_read_staff" ON public.editorial_policies FOR SELECT TO authenticated
      USING (public.current_app_role() NOT IN ('investigador'));
    CREATE POLICY "epolicies_write_admin" ON public.editorial_policies FOR ALL TO authenticated
      USING (public.current_app_role() = 'admin') WITH CHECK (public.current_app_role() = 'admin');
  END IF;

  -- chapter_authors (ya posee "Allow read chapter_authors"; agregamos escritura para gestión editorial)
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'chapter_authors' AND policyname = 'chapter_authors_write_staff') THEN
    CREATE POLICY "chapter_authors_write_staff" ON public.chapter_authors FOR ALL TO authenticated
      USING (public.current_app_role() IN ('admin', 'editor_libros', 'coord_libros'))
      WITH CHECK (public.current_app_role() IN ('admin', 'editor_libros', 'coord_libros'));
  END IF;

  -- Tablas operativas de Libros
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'book_stages' AND policyname = 'bstages_staff') THEN
    CREATE POLICY "bstages_staff" ON public.book_stages FOR ALL TO authenticated
      USING (public.current_app_role() IN ('admin', 'director', 'editor_libros', 'coord_libros', 'editor_revista', 'asistente'))
      WITH CHECK (public.current_app_role() IN ('admin', 'editor_libros', 'coord_libros'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'book_peer_reviews' AND policyname = 'bpeers_staff') THEN
    CREATE POLICY "bpeers_staff" ON public.book_peer_reviews FOR ALL TO authenticated
      USING (public.current_app_role() IN ('admin', 'director', 'editor_libros', 'coord_libros'))
      WITH CHECK (public.current_app_role() IN ('admin', 'editor_libros', 'coord_libros'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'book_quotes' AND policyname = 'bquotes_staff') THEN
    CREATE POLICY "bquotes_staff" ON public.book_quotes FOR ALL TO authenticated
      USING (public.current_app_role() IN ('admin', 'director', 'editor_libros'))
      WITH CHECK (public.current_app_role() IN ('admin', 'editor_libros'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'book_documents' AND policyname = 'bdocs_staff') THEN
    CREATE POLICY "bdocs_staff" ON public.book_documents FOR ALL TO authenticated
      USING (public.current_app_role() IN ('admin', 'director', 'editor_libros', 'coord_libros', 'gestor_firmas'))
      WITH CHECK (public.current_app_role() IN ('admin', 'editor_libros', 'coord_libros'));
  END IF;

  -- Certificados: docente ve/radica los suyos; equipo de libros/firmas/admin gestiona
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'certificates' AND policyname = 'certs_select_scoped') THEN
    CREATE POLICY "certs_select_scoped" ON public.certificates FOR SELECT TO authenticated
      USING (
        public.current_app_role() IN ('admin', 'director', 'editor_libros', 'coord_libros', 'gestor_firmas')
        OR (recipient_cedula IS NOT NULL AND recipient_cedula <> '' AND recipient_cedula = public.current_user_doc_id())
        OR (lower(coalesce(requester_email, '')) = lower(coalesce(auth.jwt() ->> 'email', '')))
      );
    CREATE POLICY "certs_insert_authenticated" ON public.certificates FOR INSERT TO authenticated
      WITH CHECK (true);
    CREATE POLICY "certs_manage_staff" ON public.certificates FOR ALL TO authenticated
      USING (public.current_app_role() IN ('admin', 'director', 'editor_libros', 'coord_libros', 'gestor_firmas'))
      WITH CHECK (public.current_app_role() IN ('admin', 'director', 'editor_libros', 'coord_libros', 'gestor_firmas'));
  END IF;

  -- Escuela de Editores
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'editor_school_sessions' AND policyname = 'eschool_sessions_staff') THEN
    CREATE POLICY "eschool_sessions_staff" ON public.editor_school_sessions FOR ALL TO authenticated
      USING (public.current_app_role() IN ('admin', 'director', 'editor_libros', 'editor_revista', 'asistente'))
      WITH CHECK (public.current_app_role() IN ('admin', 'editor_libros', 'editor_revista', 'asistente'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'editor_school_participants' AND policyname = 'eschool_part_staff') THEN
    CREATE POLICY "eschool_part_staff" ON public.editor_school_participants FOR ALL TO authenticated
      USING (public.current_app_role() IN ('admin', 'director', 'editor_libros', 'editor_revista', 'asistente'))
      WITH CHECK (public.current_app_role() IN ('admin', 'editor_libros', 'editor_revista', 'asistente'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'session_attendees' AND policyname = 'sattendees_staff') THEN
    CREATE POLICY "sattendees_staff" ON public.session_attendees FOR ALL TO authenticated
      USING (public.current_app_role() IN ('admin', 'director', 'editor_libros', 'editor_revista', 'asistente'))
      WITH CHECK (public.current_app_role() IN ('admin', 'editor_libros', 'editor_revista', 'asistente'));
  END IF;

  -- Finanzas legadas, Usuarios y Auditoría
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'suppliers' AND policyname = 'suppliers_admin') THEN
    CREATE POLICY "suppliers_admin" ON public.suppliers FOR ALL TO authenticated
      USING (public.current_app_role() IN ('admin', 'director')) WITH CHECK (public.current_app_role() = 'admin');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'service_documents' AND policyname = 'sdocs_admin') THEN
    CREATE POLICY "sdocs_admin" ON public.service_documents FOR ALL TO authenticated
      USING (public.current_app_role() IN ('admin', 'director')) WITH CHECK (public.current_app_role() = 'admin');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'expenses' AND policyname = 'expenses_admin') THEN
    CREATE POLICY "expenses_admin" ON public.expenses FOR ALL TO authenticated
      USING (public.current_app_role() IN ('admin', 'director', 'editor_libros'))
      WITH CHECK (public.current_app_role() IN ('admin', 'editor_libros'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'users' AND policyname = 'legacy_users_admin') THEN
    CREATE POLICY "legacy_users_admin" ON public.users FOR ALL TO authenticated
      USING (public.current_app_role() = 'admin') WITH CHECK (public.current_app_role() = 'admin');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'audit_log' AND policyname = 'audit_log_admin') THEN
    CREATE POLICY "audit_log_admin" ON public.audit_log FOR SELECT TO authenticated
      USING (public.current_app_role() IN ('admin', 'director'));
    CREATE POLICY "audit_log_insert_auth" ON public.audit_log FOR INSERT TO authenticated
      WITH CHECK (true);
  END IF;
END $$;
