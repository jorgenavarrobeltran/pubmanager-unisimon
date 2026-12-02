-- ============================================================================
-- INVENTARIO FÍSICO DE LIBROS EN OFICINA Y BODEGA (EDICIONES UNISIMÓN)
-- Universidad Simón Bolívar · Departamento de Publicaciones
-- Fecha: 2026-11-30
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.book_office_inventory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  book_id uuid REFERENCES public.books(id),
  isbn text,
  title text NOT NULL,
  authors_label text,
  year_published integer,
  faculty_name text,
  campus text NOT NULL DEFAULT 'Barranquilla — Oficina Publicaciones',
  shelf_location text NOT NULL DEFAULT 'Estante 1',
  quantity_available integer NOT NULL DEFAULT 0,
  quantity_reserve integer NOT NULL DEFAULT 2,
  quantity_damaged integer NOT NULL DEFAULT 0,
  unit_cost_cop numeric DEFAULT 0,
  notes text,
  last_counted_by text,
  last_counted_at timestamptz DEFAULT now(),
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_book_office_inv_book ON public.book_office_inventory(book_id);
CREATE INDEX IF NOT EXISTS idx_book_office_inv_isbn ON public.book_office_inventory(isbn);
CREATE INDEX IF NOT EXISTS idx_book_office_inv_campus ON public.book_office_inventory(campus);

ALTER TABLE public.book_office_inventory ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'book_office_inventory' AND policyname = 'staff_read_office_inventory'
  ) THEN
    CREATE POLICY staff_read_office_inventory ON public.book_office_inventory
      FOR SELECT TO authenticated
      USING (
        public.current_app_role() IN ('admin', 'director', 'editor_libros', 'editor_revista', 'asistente', 'coord_proyectos')
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'book_office_inventory' AND policyname = 'staff_write_office_inventory'
  ) THEN
    CREATE POLICY staff_write_office_inventory ON public.book_office_inventory
      FOR ALL TO authenticated
      USING (
        public.current_app_role() IN ('admin', 'editor_libros', 'asistente', 'editor_revista')
      )
      WITH CHECK (
        public.current_app_role() IN ('admin', 'editor_libros', 'asistente', 'editor_revista')
      );
  END IF;
END $$;
