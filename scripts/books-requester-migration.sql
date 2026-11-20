-- Datos del solicitante en libros (quién hizo la solicitud al Dpto. de Publicaciones)
-- Ejecutar una vez en Supabase > SQL Editor. Seguro: solo agrega columnas si no existen.
ALTER TABLE books ADD COLUMN IF NOT EXISTS requester_name  text;
ALTER TABLE books ADD COLUMN IF NOT EXISTS requester_email text;

-- Refresca el caché de la API para que la app vea las columnas de inmediato
NOTIFY pgrst, 'reload schema';
