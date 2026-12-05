'use client';

import {
  useEffect,
  useState,
  type ChangeEvent,
  type Dispatch,
  type FormEvent,
  type SetStateAction,
} from 'react';
import { AlertTriangle } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import {
  BOOK_STAGES,
  BOOK_STATUSES,
  BOOK_TYPES,
  EDITION_TYPES,
  PRODUCT_TYPOLOGIES,
  findTypology,
} from '@/lib/constants';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  Input,
  Label,
  MetrikResponsiveSheet,
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
  Textarea,
  toast,
} from '@/components/ui/metrik-patterns';

const TYPOLOGY_GROUPS = [
  'Nuevo Conocimiento',
  'Divulgación Pública de la Ciencia',
  'Formación',
] as const;

const NONE_SENTINEL = '__none__';
const ACTUAL_SENTINEL = '__actual__';

interface FacultyOption {
  id: string;
  name: string;
}

interface DocenteCompactOption {
  id: string;
  name: string;
  docId?: string | null;
  email?: string | null;
  faculty?: string | null;
  groupCode?: string | null;
}

export interface BookFormRecord {
  id?: string;
  title?: string | null;
  subtitle?: string | null;
  book_type?: string | null;
  edition_type?: string | null;
  tipo_minciencias?: string | null;
  subtipo_minciencias?: string | null;
  requester_name?: string | null;
  requester_email?: string | null;
  received_date?: string | null;
  faculty_id?: string | null;
  isbn_digital?: string | null;
  isbn_print?: string | null;
  doi?: string | null;
  issn?: string | null;
  repository_url?: string | null;
  editorial?: string | null;
  current_stage?: string | null;
  status?: string | null;
  year_published?: number | null;
  page_count?: number | null;
  print_run?: number | null;
  format?: string | null;
  project_name?: string | null;
  research_group_code?: string | null;
  notes?: string | null;
  updated_at?: string | null;
}

interface BookFormData {
  title: string;
  subtitle: string;
  book_type: string;
  edition_type: string;
  tipo_minciencias: string;
  subtipo_minciencias: string;
  requester_name: string;
  requester_email: string;
  received_date: string;
  faculty_id: string;
  isbn_digital: string;
  isbn_print: string;
  doi: string;
  issn: string;
  repository_url: string;
  editorial: string;
  current_stage: string;
  status: string;
  year_published: number | null;
  page_count: number | null;
  print_run: number | null;
  format: string;
  project_name: string;
  research_group_code: string;
  notes: string;
}

export interface BookFormProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  book?: BookFormRecord | null;
}

function buildInitialBookForm(book?: BookFormRecord | null): BookFormData {
  if (!book) {
    return {
      title: '',
      subtitle: '',
      book_type: 'libro_completo',
      edition_type: 'propio',
      tipo_minciencias: '',
      subtipo_minciencias: '',
      requester_name: '',
      requester_email: '',
      received_date: '',
      faculty_id: '',
      isbn_digital: '',
      isbn_print: '',
      doi: '',
      issn: '',
      repository_url: '',
      editorial: 'Ediciones Universidad Simón Bolívar',
      current_stage: 'propuesta',
      status: 'en_proceso',
      year_published: null,
      page_count: null,
      print_run: null,
      format: 'digital',
      project_name: '',
      research_group_code: '',
      notes: '',
    };
  }

  return {
    title: book.title || '',
    subtitle: book.subtitle || '',
    book_type: book.book_type || 'libro_completo',
    edition_type: book.edition_type || 'propio',
    tipo_minciencias: book.tipo_minciencias || '',
    subtipo_minciencias: book.subtipo_minciencias || '',
    requester_name: book.requester_name || '',
    requester_email: book.requester_email || '',
    received_date: book.received_date ? String(book.received_date).slice(0, 10) : '',
    faculty_id: book.faculty_id || '',
    isbn_digital: book.isbn_digital || '',
    isbn_print: book.isbn_print || '',
    doi: book.doi || '',
    issn: book.issn || '',
    repository_url: book.repository_url || '',
    editorial: book.editorial || 'Ediciones Universidad Simón Bolívar',
    current_stage: book.current_stage || 'propuesta',
    status: book.status || 'en_proceso',
    year_published: book.year_published ?? null,
    page_count: book.page_count ?? null,
    print_run: book.print_run ?? null,
    format: book.format || 'digital',
    project_name: book.project_name || '',
    research_group_code: book.research_group_code || '',
    notes: book.notes || '',
  };
}

interface BookFormFieldsProps {
  book?: BookFormRecord | null;
  faculties: FacultyOption[];
  docentesOptions: DocenteCompactOption[];
  saving: boolean;
  setSaving: Dispatch<SetStateAction<boolean>>;
  onClose: () => void;
  onSaved: () => void;
}

function BookFormFields({
  book,
  faculties,
  docentesOptions,
  saving,
  setSaving,
  onClose,
  onSaved,
}: BookFormFieldsProps) {
  const [form, setForm] = useState<BookFormData>(() => buildInitialBookForm(book));
  const [error, setError] = useState<string>('');

  const handleInputChange = (
    e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    const { name, value } = e.target;
    const numFields = ['year_published', 'page_count', 'print_run'];
    if (error) setError('');
    setForm((prev) => ({
      ...prev,
      [name]: numFields.includes(name)
        ? value
          ? Number.parseInt(value, 10)
          : null
        : value,
    }));
  };

  const typology = findTypology(
    form.tipo_minciencias,
    form.subtipo_minciencias,
    form.book_type,
  );
  const typologySelectValue = typology
    ? typology.key
    : form.subtipo_minciencias
      ? ACTUAL_SENTINEL
      : NONE_SENTINEL;

  const handleTypologyChange = (selectedKey: string) => {
    if (selectedKey === NONE_SENTINEL) {
      setForm((prev) => ({
        ...prev,
        tipo_minciencias: '',
        subtipo_minciencias: '',
      }));
      return;
    }
    const found = PRODUCT_TYPOLOGIES.find((item) => item.key === selectedKey);
    if (!found) return;
    setForm((prev) => ({
      ...prev,
      tipo_minciencias: found.tipo,
      subtipo_minciencias: found.subtipo,
      book_type: found.bookType,
    }));
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (saving) return;

    if (!form.title.trim()) {
      setError('El título del libro es obligatorio.');
      return;
    }
    if (
      form.requester_email &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.requester_email.trim())
    ) {
      setError('El correo institucional del solicitante no tiene un formato válido.');
      return;
    }

    setSaving(true);
    setError('');

    try {
      const supabase = createClient();
      const payload = {
        ...form,
        faculty_id: form.faculty_id || null,
        tipo_minciencias: form.tipo_minciencias || null,
        subtipo_minciencias: form.subtipo_minciencias || null,
        requester_name: form.requester_name.trim() || null,
        requester_email: form.requester_email.trim().toLowerCase() || null,
        received_date: form.received_date || null,
      };

      const result = book?.id
        ? await supabase.from('books').update(payload).eq('id', book.id)
        : await supabase.from('books').insert(payload);

      if (result.error) {
        setError(result.error.message);
        return;
      }

      toast.success(
        book?.id
          ? 'Metadatos del libro actualizados correctamente.'
          : 'Libro registrado en el catálogo editorial.',
      );
      onSaved();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No fue posible guardar el libro. Intenta nuevamente.',
      );
    } finally {
      setSaving(false);
    }
  };

  const exceedsMaxPages = Boolean(
    typology?.maxPages &&
      form.page_count &&
      form.page_count > typology.maxPages,
  );

  return (
    <form
      id="book-editorial-form"
      onSubmit={handleSubmit}
      noValidate
      className="space-y-4 min-w-0"
    >
      {error ? (
        <Alert tone="danger">
          <AlertTitle>Validación del formulario</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
        <div className="sm:col-span-2 space-y-1.5 min-w-0">
          <Label htmlFor="book-title" required>
            Título
          </Label>
          <Input
            id="book-title"
            name="title"
            value={form.title}
            onChange={handleInputChange}
            placeholder="Título principal de la obra"
            required
            disabled={saving}
            state={error && !form.title.trim() ? 'error' : 'default'}
          />
        </div>

        <div className="sm:col-span-2 space-y-1.5 min-w-0">
          <Label htmlFor="book-subtitle">Subtítulo</Label>
          <Input
            id="book-subtitle"
            name="subtitle"
            value={form.subtitle}
            onChange={handleInputChange}
            placeholder="Subtítulo complementario (opcional)"
            disabled={saving}
          />
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="book-requester-name">
            Docente solicitante (Directorio Maestro)
          </Label>
          <Input
            id="book-requester-name"
            name="requester_name"
            list="docentes-master-books"
            value={form.requester_name}
            disabled={saving}
            onChange={(e) => {
              const val = e.target.value;
              const hit = docentesOptions.find((d) => d.name === val);
              const matchedFac = hit?.faculty
                ? faculties.find(
                    (f) =>
                      f.name.toLowerCase().includes(hit.faculty!.toLowerCase()) ||
                      hit.faculty!.toLowerCase().includes(f.name.toLowerCase()),
                  )
                : null;
              setForm((prev) => ({
                ...prev,
                requester_name: val,
                requester_email: hit?.email || prev.requester_email,
                faculty_id: matchedFac?.id || prev.faculty_id,
                research_group_code: hit?.groupCode || prev.research_group_code,
              }));
            }}
            placeholder="Nombre o cédula del docente Unisimón..."
          />
          <datalist id="docentes-master-books">
            {docentesOptions.map((d) => (
              <option
                key={d.id}
                value={d.name}
                label={`CC ${d.docId || 'S/D'} · ${d.faculty || ''}`}
              />
            ))}
          </datalist>
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="book-requester-email">Correo del solicitante</Label>
          <Input
            id="book-requester-email"
            name="requester_email"
            type="email"
            value={form.requester_email}
            onChange={handleInputChange}
            placeholder="correo@unisimon.edu.co"
            disabled={saving}
          />
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="book-received-date">Fecha de solicitud</Label>
          <Input
            id="book-received-date"
            name="received_date"
            type="date"
            value={form.received_date}
            onChange={handleInputChange}
            disabled={saving}
            className="tabular-nums"
          />
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="book-faculty-select">Facultad / Unidad académica</Label>
          <Select
            value={form.faculty_id || NONE_SENTINEL}
            onValueChange={(val) =>
              setForm((prev) => ({
                ...prev,
                faculty_id: val === NONE_SENTINEL ? '' : val,
              }))
            }
            disabled={saving}
          >
            <SelectTrigger
              id="book-faculty-select"
              className="w-full min-w-0 [&>span]:truncate"
            >
              <SelectValue placeholder="Sin asignar" />
            </SelectTrigger>
            <SelectContent className="z-toast metrik-scope">
              <SelectItem value={NONE_SENTINEL}>Sin asignar</SelectItem>
              {faculties.map((f) => (
                <SelectItem key={f.id} value={f.id}>
                  {f.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="sm:col-span-2 space-y-1.5 min-w-0">
          <Label htmlFor="book-typology-select">
            Tipología del producto (Minciencias)
          </Label>
          <Select
            value={typologySelectValue}
            onValueChange={handleTypologyChange}
            disabled={saving}
          >
            <SelectTrigger
              id="book-typology-select"
              className="w-full min-w-0 [&>span]:truncate"
            >
              <SelectValue placeholder="Seleccione la tipología" />
            </SelectTrigger>
            <SelectContent className="z-toast metrik-scope">
              <SelectItem value={NONE_SENTINEL}>
                Sin tipología asignada
              </SelectItem>
              {TYPOLOGY_GROUPS.map((groupName) => (
                <SelectGroup key={groupName}>
                  <SelectLabel>{groupName}</SelectLabel>
                  {PRODUCT_TYPOLOGIES.filter((t) => t.group === groupName).map(
                    (t) => (
                      <SelectItem key={t.key} value={t.key}>
                        {t.label} ({t.code})
                        {t.maxPages ? ` · máx. ${t.maxPages} pág.` : ''}
                      </SelectItem>
                    ),
                  )}
                </SelectGroup>
              ))}
              {typologySelectValue === ACTUAL_SENTINEL ? (
                <SelectItem value={ACTUAL_SENTINEL}>
                  Valor actual: {form.tipo_minciencias || '—'} /{' '}
                  {form.subtipo_minciencias}
                </SelectItem>
              ) : null}
            </SelectContent>
          </Select>

          {typology ? (
            <Alert
              tone={
                exceedsMaxPages
                  ? 'warning'
                  : typology.group === 'Nuevo Conocimiento'
                    ? 'success'
                    : 'info'
              }
              className="mt-2"
            >
              <AlertTitle>
                {typology.group} · {typology.code} · {typology.ref}
              </AlertTitle>
              <AlertDescription className="space-y-1">
                <div>
                  <strong>Requisitos:</strong> {typology.requisitos}
                </div>
                {exceedsMaxPages ? (
                  <div className="flex items-center gap-1.5 font-medium text-danger">
                    <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      Supera el máximo de {typology.maxPages} páginas permitido para esta tipología.
                    </span>
                  </div>
                ) : null}
              </AlertDescription>
            </Alert>
          ) : null}
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="book-type-select">Tipo de libro</Label>
          <Select
            value={form.book_type}
            onValueChange={(val) =>
              setForm((prev) => ({ ...prev, book_type: val }))
            }
            disabled={saving}
          >
            <SelectTrigger
              id="book-type-select"
              className="w-full min-w-0 [&>span]:truncate"
            >
              <SelectValue placeholder="Seleccione tipo" />
            </SelectTrigger>
            <SelectContent className="z-toast metrik-scope">
              {BOOK_TYPES.map((t) => (
                <SelectItem key={t.key} value={t.key}>
                  {t.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="book-edition-select">Tipo de edición</Label>
          <Select
            value={form.edition_type}
            onValueChange={(val) =>
              setForm((prev) => ({ ...prev, edition_type: val }))
            }
            disabled={saving}
          >
            <SelectTrigger
              id="book-edition-select"
              className="w-full min-w-0 [&>span]:truncate"
            >
              <SelectValue placeholder="Seleccione edición" />
            </SelectTrigger>
            <SelectContent className="z-toast metrik-scope">
              {EDITION_TYPES.map((t) => (
                <SelectItem key={t.key} value={t.key}>
                  {t.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="sm:col-span-2 space-y-1.5 min-w-0">
          <Label htmlFor="book-editorial">Editorial</Label>
          <Input
            id="book-editorial"
            name="editorial"
            value={form.editorial}
            onChange={handleInputChange}
            disabled={saving}
          />
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="book-isbn-digital">ISBN Digital</Label>
          <Input
            id="book-isbn-digital"
            name="isbn_digital"
            value={form.isbn_digital}
            onChange={handleInputChange}
            placeholder="978-..."
            disabled={saving}
            className="font-mono tabular-nums"
          />
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="book-isbn-print">ISBN Impreso</Label>
          <Input
            id="book-isbn-print"
            name="isbn_print"
            value={form.isbn_print}
            onChange={handleInputChange}
            placeholder="978-..."
            disabled={saving}
            className="font-mono tabular-nums"
          />
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="book-doi">DOI</Label>
          <Input
            id="book-doi"
            name="doi"
            value={form.doi}
            onChange={handleInputChange}
            placeholder="10.17081/..."
            disabled={saving}
            className="font-mono"
          />
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="book-issn">ISSN (si aplica)</Label>
          <Input
            id="book-issn"
            name="issn"
            value={form.issn}
            onChange={handleInputChange}
            disabled={saving}
            className="font-mono tabular-nums"
          />
        </div>

        <div className="sm:col-span-2 space-y-1.5 min-w-0">
          <Label htmlFor="book-repository-url">Enlace Repositorio Bonga</Label>
          <Input
            id="book-repository-url"
            name="repository_url"
            value={form.repository_url}
            onChange={handleInputChange}
            placeholder="https://bonga.unisimon.edu.co/handle/..."
            disabled={saving}
          />
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="book-stage-select">Etapa editorial actual</Label>
          <Select
            value={form.current_stage}
            onValueChange={(val) =>
              setForm((prev) => ({ ...prev, current_stage: val }))
            }
            disabled={saving}
          >
            <SelectTrigger
              id="book-stage-select"
              className="w-full min-w-0 [&>span]:truncate"
            >
              <SelectValue placeholder="Seleccione etapa" />
            </SelectTrigger>
            <SelectContent className="z-toast metrik-scope">
              {BOOK_STAGES.map((s) => (
                <SelectItem key={s.key} value={s.key}>
                  {s.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="book-status-select">Estado editorial</Label>
          <Select
            value={form.status}
            onValueChange={(val) =>
              setForm((prev) => ({ ...prev, status: val }))
            }
            disabled={saving}
          >
            <SelectTrigger
              id="book-status-select"
              className="w-full min-w-0 [&>span]:truncate"
            >
              <SelectValue placeholder="Seleccione estado" />
            </SelectTrigger>
            <SelectContent className="z-toast metrik-scope">
              {BOOK_STATUSES.map((s) => (
                <SelectItem key={s.key} value={s.key}>
                  {s.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="book-year-published">Año de publicación</Label>
          <Input
            id="book-year-published"
            name="year_published"
            type="number"
            inputMode="numeric"
            value={form.year_published ?? ''}
            onChange={handleInputChange}
            placeholder="2026"
            disabled={saving}
            className="tabular-nums"
          />
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="book-format-select">Formato</Label>
          <Select
            value={form.format}
            onValueChange={(val) =>
              setForm((prev) => ({ ...prev, format: val }))
            }
            disabled={saving}
          >
            <SelectTrigger
              id="book-format-select"
              className="w-full min-w-0 [&>span]:truncate"
            >
              <SelectValue placeholder="Seleccione formato" />
            </SelectTrigger>
            <SelectContent className="z-toast metrik-scope">
              <SelectItem value="digital">Digital</SelectItem>
              <SelectItem value="impreso">Impreso</SelectItem>
              <SelectItem value="ambos">Digital + Impreso</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="book-page-count">Número de páginas</Label>
          <Input
            id="book-page-count"
            name="page_count"
            type="number"
            inputMode="numeric"
            value={form.page_count ?? ''}
            onChange={handleInputChange}
            disabled={saving}
            className="tabular-nums"
          />
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="book-print-run">Tiraje impreso</Label>
          <Input
            id="book-print-run"
            name="print_run"
            type="number"
            inputMode="numeric"
            value={form.print_run ?? ''}
            onChange={handleInputChange}
            disabled={saving}
            className="tabular-nums"
          />
        </div>

        <div className="sm:col-span-2 space-y-1.5 min-w-0">
          <Label htmlFor="book-project-name">Proyecto / Convocatoria</Label>
          <Input
            id="book-project-name"
            name="project_name"
            value={form.project_name}
            onChange={handleInputChange}
            placeholder="Nombre del proyecto de investigación vinculado"
            disabled={saving}
          />
        </div>

        <div className="sm:col-span-2 space-y-1.5 min-w-0">
          <Label htmlFor="book-notes">Notas editoriales</Label>
          <Textarea
            id="book-notes"
            name="notes"
            value={form.notes}
            onChange={handleInputChange}
            rows={3}
            placeholder="Observaciones internas de curaduría, comité editorial o producción..."
            disabled={saving}
          />
        </div>
      </div>
    </form>
  );
}

export default function BookForm({
  isOpen,
  onClose,
  onSaved,
  book,
}: BookFormProps) {
  const [faculties, setFaculties] = useState<FacultyOption[]>([]);
  const [docentesOptions, setDocentesOptions] = useState<DocenteCompactOption[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen || faculties.length > 0) return;
    let cancelled = false;
    const timerId = window.setTimeout(() => {
      async function loadAuxCatalogs() {
        try {
          const supabase = createClient();
          const [{ data }, docRes] = await Promise.all([
            supabase.from('faculties').select('id, name').order('name'),
            fetch('/api/docentes?compact=1', { cache: 'no-store' }).catch(
              () => null,
            ),
          ]);
          if (cancelled) return;
          setFaculties((data as FacultyOption[] | null) || []);
          if (docRes && docRes.ok) {
            const dJson = await docRes.json();
            if (!cancelled && Array.isArray(dJson.docentes)) {
              setDocentesOptions(dJson.docentes as DocenteCompactOption[]);
            }
          }
        } catch {
          // Non-blocking catalog lookup failure
        }
      }
      void loadAuxCatalogs();
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, [isOpen, faculties.length]);

  const formKey = `${book?.id ?? 'new'}-${book?.updated_at ?? ''}`;

  return (
    <MetrikResponsiveSheet
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
      eyebrow="Sello Editorial · Ediciones Unisimón"
      title={book?.id ? 'Editar Libro' : 'Nuevo Libro'}
      description={
        book?.id
          ? 'Actualiza la clasificación Minciencias, identificadores ISBN/DOI y etapa OMP de la obra.'
          : 'Registra una nueva obra en el flujo editorial PKP OMP con vinculación al directorio docente.'
      }
      desktopClassName="sm:max-w-2xl metrik-scope"
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2 w-full">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={saving}
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            form="book-editorial-form"
            variant="primary"
            loading={saving}
          >
            {book?.id ? 'Guardar cambios' : 'Crear libro'}
          </Button>
        </div>
      }
    >
      {isOpen ? (
        <BookFormFields
          key={formKey}
          book={book}
          faculties={faculties}
          docentesOptions={docentesOptions}
          saving={saving}
          setSaving={setSaving}
          onClose={onClose}
          onSaved={onSaved}
        />
      ) : null}
    </MetrikResponsiveSheet>
  );
}
