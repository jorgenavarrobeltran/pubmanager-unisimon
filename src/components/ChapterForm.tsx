'use client';

import {
  useState,
  type Dispatch,
  type FormEvent,
  type SetStateAction,
} from 'react';
import { createClient } from '@/lib/supabase/client';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  Input,
  Label,
  MetrikResponsiveSheet,
  Textarea,
  toast,
} from '@/components/ui/metrik-patterns';

export interface ChapterData {
  id: string;
  title: string;
  chapter_number: number | null;
  isbn_digital: string | null;
  isbn_print: string | null;
  doi: string | null;
  start_page: number | null;
  end_page: number | null;
  year: number | null;
  notes?: string | null;
  dimensions_id?: string | null;
  dimensions_citations?: number | null;
  dimensions_altmetric?: number | null;
  dimensions_fcr?: number | null;
  dimensions_synced_at?: string | null;
}

export interface ChapterFormProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  bookId: string;
  chapter?: ChapterData | null;
}

interface ChapterFormFieldsProps {
  bookId: string;
  chapter?: ChapterData | null;
  saving: boolean;
  setSaving: Dispatch<SetStateAction<boolean>>;
  onClose: () => void;
  onSaved: () => void;
}

function ChapterFormFields({
  bookId,
  chapter,
  saving,
  setSaving,
  onClose,
  onSaved,
}: ChapterFormFieldsProps) {
  const isEditing = Boolean(chapter);

  const [title, setTitle] = useState<string>(() => chapter?.title || '');
  const [chapterNumber, setChapterNumber] = useState<number | null>(
    () => chapter?.chapter_number ?? null,
  );
  const [isbnDigital, setIsbnDigital] = useState<string>(
    () => chapter?.isbn_digital || '',
  );
  const [isbnPrint, setIsbnPrint] = useState<string>(
    () => chapter?.isbn_print || '',
  );
  const [doi, setDoi] = useState<string>(() => chapter?.doi || '');
  const [startPage, setStartPage] = useState<number | null>(
    () => chapter?.start_page ?? null,
  );
  const [endPage, setEndPage] = useState<number | null>(
    () => chapter?.end_page ?? null,
  );
  const [year, setYear] = useState<number | null>(
    () => chapter?.year ?? new Date().getFullYear(),
  );
  const [notes, setNotes] = useState<string>(() => chapter?.notes || '');
  const [error, setError] = useState<string>('');

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('El título del capítulo es obligatorio.');
      return;
    }

    setSaving(true);
    setError('');

    const supabase = createClient();
    const payload = {
      title: title.trim(),
      chapter_number: chapterNumber,
      isbn_digital: isbnDigital.trim() || null,
      isbn_print: isbnPrint.trim() || null,
      doi: doi.trim() || null,
      start_page: startPage,
      end_page: endPage,
      year,
      notes: notes.trim() || null,
    };

    let errMessage: string | null = null;
    if (isEditing && chapter) {
      const result = await supabase
        .from('book_chapters')
        .update(payload)
        .eq('id', chapter.id);
      errMessage = result.error?.message ?? null;
    } else {
      const result = await supabase
        .from('book_chapters')
        .insert({ ...payload, book_id: bookId });
      errMessage = result.error?.message ?? null;
    }

    if (errMessage) {
      setError(errMessage);
      setSaving(false);
      return;
    }

    if (!isEditing) {
      const { count } = await supabase
        .from('book_chapters')
        .select('id', { count: 'exact', head: true })
        .eq('book_id', bookId);
      await supabase
        .from('books')
        .update({ num_chapters: count })
        .eq('id', bookId);
    }

    setSaving(false);
    toast.success(
      isEditing
        ? 'Capítulo actualizado correctamente.'
        : 'Capítulo registrado en el libro.',
    );
    onSaved();
    onClose();
  };

  return (
    <form
      id="book-chapter-editorial-form"
      onSubmit={handleSubmit}
      className="space-y-4 min-w-0"
    >
      {error ? (
        <Alert tone="danger">
          <AlertTitle>No fue posible guardar el capítulo</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
        <div className="sm:col-span-2 space-y-1.5 min-w-0">
          <Label htmlFor="chapter-title" required>
            Título del capítulo
          </Label>
          <Input
            id="chapter-title"
            value={title}
            onChange={(e) => {
              if (error) setError('');
              setTitle(e.target.value);
            }}
            placeholder="Título oficial del capítulo"
            state={error && !title.trim() ? 'error' : 'default'}
            disabled={saving}
          />
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="chapter-number">N.° de capítulo</Label>
          <Input
            id="chapter-number"
            type="number"
            min={1}
            value={chapterNumber ?? ''}
            onChange={(e) =>
              setChapterNumber(
                e.target.value ? Number.parseInt(e.target.value, 10) : null,
              )
            }
            placeholder="Ej. 1"
            className="tabular-nums"
            disabled={saving}
          />
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="chapter-year">Año</Label>
          <Input
            id="chapter-year"
            type="number"
            value={year ?? ''}
            onChange={(e) =>
              setYear(
                e.target.value ? Number.parseInt(e.target.value, 10) : null,
              )
            }
            placeholder="Ej. 2026"
            className="tabular-nums"
            disabled={saving}
          />
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="chapter-isbn-digital">ISBN digital</Label>
          <Input
            id="chapter-isbn-digital"
            value={isbnDigital}
            onChange={(e) => setIsbnDigital(e.target.value)}
            placeholder="978-..."
            className="font-mono tabular-nums"
            disabled={saving}
          />
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="chapter-isbn-print">ISBN impreso</Label>
          <Input
            id="chapter-isbn-print"
            value={isbnPrint}
            onChange={(e) => setIsbnPrint(e.target.value)}
            placeholder="978-..."
            className="font-mono tabular-nums"
            disabled={saving}
          />
        </div>

        <div className="sm:col-span-2 space-y-1.5 min-w-0">
          <Label htmlFor="chapter-doi">DOI Crossref del capítulo</Label>
          <Input
            id="chapter-doi"
            value={doi}
            onChange={(e) => setDoi(e.target.value)}
            placeholder="10.17081/..."
            className="font-mono tabular-nums"
            disabled={saving}
          />
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="chapter-start-page">Página inicial</Label>
          <Input
            id="chapter-start-page"
            type="number"
            min={1}
            value={startPage ?? ''}
            onChange={(e) =>
              setStartPage(
                e.target.value ? Number.parseInt(e.target.value, 10) : null,
              )
            }
            placeholder="Ej. 15"
            className="tabular-nums"
            disabled={saving}
          />
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="chapter-end-page">Página final</Label>
          <Input
            id="chapter-end-page"
            type="number"
            min={1}
            value={endPage ?? ''}
            onChange={(e) =>
              setEndPage(
                e.target.value ? Number.parseInt(e.target.value, 10) : null,
              )
            }
            placeholder="Ej. 42"
            className="tabular-nums"
            disabled={saving}
          />
        </div>

        <div className="sm:col-span-2 space-y-1.5 min-w-0">
          <Label htmlFor="chapter-notes">Notas editoriales</Label>
          <Textarea
            id="chapter-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            placeholder="Observaciones sobre paginación, estructura autónoma o pares del capítulo..."
            disabled={saving}
          />
        </div>
      </div>
    </form>
  );
}

export default function ChapterForm({
  isOpen,
  onClose,
  onSaved,
  bookId,
  chapter,
}: ChapterFormProps) {
  const [saving, setSaving] = useState(false);
  const isEditing = Boolean(chapter);
  const formKey = chapter
    ? `edit-${chapter.id}-${chapter.chapter_number ?? ''}-${chapter.title}`
    : 'new-chapter';

  return (
    <MetrikResponsiveSheet
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
      eyebrow="Estructura Editorial · Capítulos"
      title={isEditing ? 'Editar capítulo' : 'Agregar capítulo'}
      description={
        isEditing
          ? 'Actualiza la numeración, identificadores ISBN/DOI y paginación del capítulo.'
          : 'Registra un capítulo con estructura autónoma para libros compilatorios o memorias.'
      }
      desktopClassName="sm:max-w-xl metrik-scope"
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
            form="book-chapter-editorial-form"
            variant="primary"
            loading={saving}
          >
            {isEditing ? 'Guardar cambios' : 'Agregar capítulo'}
          </Button>
        </div>
      }
    >
      {isOpen ? (
        <ChapterFormFields
          key={formKey}
          bookId={bookId}
          chapter={chapter}
          saving={saving}
          setSaving={setSaving}
          onClose={onClose}
          onSaved={onSaved}
        />
      ) : null}
    </MetrikResponsiveSheet>
  );
}
