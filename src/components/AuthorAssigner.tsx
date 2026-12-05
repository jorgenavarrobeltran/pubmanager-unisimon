'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Check, Search, UserPlus, Users } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  EmptyState,
  Input,
  Label,
  MetrikResponsiveSheet,
  MetrikSearchInput,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Spinner,
  cn,
  toast,
} from '@/components/ui/metrik-patterns';

interface Person {
  id: string;
  full_name: string;
  cedula: string | null;
  institution: string | null;
  email: string | null;
}

export interface BookAuthor {
  person_id: string;
  full_name: string;
  cedula: string | null;
  role: string | null;
  institution: string | null;
}

export interface AuthorAssignerProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  targetType: 'book' | 'chapter';
  targetId: string;
  /** When targetType is 'chapter', pass the bookId to pre-load book authors */
  bookId?: string;
  /** Pre-loaded book authors for quick chapter assignment */
  bookAuthors?: BookAuthor[];
}

const ROLE_OPTIONS = [
  { value: 'autor', label: 'Autor' },
  { value: 'compilador', label: 'Compilador' },
  { value: 'editor', label: 'Editor' },
  { value: 'par_evaluador', label: 'Par Evaluador' },
  { value: 'coordinador', label: 'Coordinador' },
] as const;

interface AuthorAssignerContentProps {
  targetType: 'book' | 'chapter';
  targetId: string;
  bookAuthors?: BookAuthor[];
  onClose: () => void;
  onSaved: () => void;
}

function AuthorAssignerContent({
  targetType,
  targetId,
  bookAuthors,
  onClose,
  onSaved,
}: AuthorAssignerContentProps) {
  const hasBookAuthors = Boolean(bookAuthors && bookAuthors.length > 0);
  const [mode, setMode] = useState<'book_authors' | 'search'>(() =>
    targetType === 'chapter' && hasBookAuthors ? 'book_authors' : 'search',
  );
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<Person[]>([]);
  const [searching, setSearching] = useState(false);
  const [role, setRole] = useState<string>('autor');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Chapter mode: multi-select from book authors
  const [selectedBookAuthors, setSelectedBookAuthors] = useState<Set<string>>(
    () => new Set(),
  );
  const [existingChapterAuthorIds, setExistingChapterAuthorIds] = useState<
    Set<string>
  >(() => new Set());

  // New person form state
  const [showNewPerson, setShowNewPerson] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCedula, setNewCedula] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newInstitution, setNewInstitution] = useState(
    'Universidad Simón Bolívar',
  );

  // Load existing chapter authors asynchronously (zero sync setState in effect)
  useEffect(() => {
    if (targetType !== 'chapter') return;
    let cancelled = false;
    const timerId = window.setTimeout(() => {
      async function loadExisting() {
        const supabase = createClient();
        const { data } = await supabase
          .from('chapter_authors')
          .select('person_id')
          .eq('chapter_id', targetId);
        if (cancelled) return;
        const rows = (data as Array<{ person_id: string }> | null) || [];
        setExistingChapterAuthorIds(new Set(rows.map((a) => a.person_id)));
      }
      void loadExisting();
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, [targetType, targetId]);

  // Debounced people lookup (zero sync setState in effect)
  useEffect(() => {
    const trimmed = search.trim();
    if (mode !== 'search' || showNewPerson || trimmed.length < 2) return;

    let cancelled = false;
    const timerId = window.setTimeout(() => {
      async function runLookup() {
        setSearching(true);
        const supabase = createClient();
        const { data } = await supabase
          .from('people')
          .select('id, full_name, cedula, institution, email')
          .or(`full_name.ilike.%${trimmed}%,cedula.ilike.%${trimmed}%`)
          .limit(10);
        if (cancelled) return;
        setResults((data as Person[] | null) || []);
        setSearching(false);
      }
      void runLookup();
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, [search, mode, showNewPerson]);

  const handleSearchChange = (nextVal: string) => {
    setSearch(nextVal);
    if (error) setError('');
    if (nextVal.trim().length < 2) {
      setResults([]);
      setSearching(false);
    }
  };

  const toggleBookAuthor = (personId: string) => {
    setSelectedBookAuthors((prev) => {
      const next = new Set(prev);
      if (next.has(personId)) next.delete(personId);
      else next.add(personId);
      return next;
    });
  };

  const assignSelectedBookAuthors = async () => {
    if (selectedBookAuthors.size === 0) return;
    setSaving(true);
    setError('');
    const supabase = createClient();

    for (const personId of selectedBookAuthors) {
      const bookAuthor = bookAuthors?.find((a) => a.person_id === personId);
      const { error: err } = await supabase.from('chapter_authors').insert({
        chapter_id: targetId,
        person_id: personId,
        role: bookAuthor?.role || role,
      });
      if (
        err &&
        !err.message.includes('duplicate') &&
        !err.message.includes('unique')
      ) {
        setError(err.message);
        setSaving(false);
        return;
      }
    }

    setSaving(false);
    toast.success('Autores vinculados al capítulo correctamente.');
    onSaved();
    onClose();
  };

  const assignPerson = async (personId: string) => {
    setSaving(true);
    setError('');
    const supabase = createClient();
    const table = targetType === 'book' ? 'book_authors' : 'chapter_authors';
    const idField = targetType === 'book' ? 'book_id' : 'chapter_id';

    const { error: err } = await supabase.from(table).insert({
      [idField]: targetId,
      person_id: personId,
      role,
    });

    if (err) {
      if (
        err.message.includes('duplicate') ||
        err.message.includes('unique')
      ) {
        setError('Esta persona ya se encuentra asignada en este registro.');
      } else {
        setError(err.message);
      }
      setSaving(false);
      return;
    }

    if (targetType === 'book') {
      const { count } = await supabase
        .from('book_authors')
        .select('id', { count: 'exact', head: true })
        .eq('book_id', targetId);
      await supabase
        .from('books')
        .update({ num_authors: count })
        .eq('id', targetId);
    }

    setSaving(false);
    toast.success(
      targetType === 'book'
        ? 'Autor asignado al libro correctamente.'
        : 'Autor asignado al capítulo correctamente.',
    );
    onSaved();
    onClose();
  };

  const handleCreateAndAssign = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!newName.trim()) {
      setError('El nombre completo es obligatorio.');
      return;
    }

    setSaving(true);
    setError('');
    const supabase = createClient();

    const trimmedCedula = newCedula.trim();
    if (trimmedCedula) {
      const { data: existing } = await supabase
        .from('people')
        .select('id, full_name')
        .eq('cedula', trimmedCedula)
        .maybeSingle();
      if (existing) {
        setError(
          `Ya existe "${existing.full_name}" con la cédula ${trimmedCedula}. Búscala directamente en el directorio.`,
        );
        setSaving(false);
        return;
      }
    }

    const { data: newPerson, error: err } = await supabase
      .from('people')
      .insert({
        full_name: newName.trim(),
        cedula: trimmedCedula || null,
        email: newEmail.trim() || null,
        institution: newInstitution.trim() || null,
      })
      .select('id')
      .single();

    if (err) {
      setError(err.message);
      setSaving(false);
      return;
    }

    if (newPerson) {
      await assignPerson(newPerson.id);
    }
  };

  const isChapterMode =
    targetType === 'chapter' && mode === 'book_authors' && hasBookAuthors;
  const availableBookAuthors = (bookAuthors || []).filter(
    (a) => !existingChapterAuthorIds.has(a.person_id),
  );

  return (
    <div className="space-y-4 min-w-0">
      {error ? (
        <Alert tone="danger">
          <AlertTitle>Atención en la asignación</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {/* ─── MODO 1: Selección rápida de autores del libro para el capítulo ─── */}
      {isChapterMode && !showNewPerson ? (
        <div className="space-y-4 min-w-0">
          <Alert tone="info" icon={<Users className="size-4" aria-hidden="true" />}>
            <AlertTitle>Autores registrados en el libro</AlertTitle>
            <AlertDescription>
              Selecciona uno o varios autores de la obra para vincularlos directamente a este capítulo.
            </AlertDescription>
          </Alert>

          {availableBookAuthors.length === 0 ? (
            <EmptyState
              icon={<Users aria-hidden="true" />}
              title="Todos los autores del libro ya están asignados"
              description="Puedes buscar en el directorio general o registrar un autor externo adicional."
              action={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  leftIcon={<Search aria-hidden="true" />}
                  onClick={() => setMode('search')}
                >
                  Buscar otra persona
                </Button>
              }
            />
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1 min-w-0">
              {availableBookAuthors.map((author) => {
                const isSelected = selectedBookAuthors.has(author.person_id);
                return (
                  <button
                    key={author.person_id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => toggleBookAuthor(author.person_id)}
                    className={cn(
                      'w-full flex items-center gap-3 rounded-xl border p-3 text-left transition-colors duration-fast min-w-0',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      isSelected
                        ? 'border-primary bg-primary-soft/35'
                        : 'border-border bg-surface hover:bg-surface-muted/60',
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        'inline-flex size-6 shrink-0 items-center justify-center rounded-md border transition-colors duration-fast',
                        isSelected
                          ? 'border-primary bg-primary text-white'
                          : 'border-border-strong bg-surface-muted text-transparent',
                      )}
                    >
                      <Check className="size-3.5" aria-hidden="true" />
                    </span>

                    <div className="flex-1 min-w-0">
                      <div className="font-sans text-sm font-semibold text-fg truncate">
                        {author.full_name}
                      </div>
                      <div className="text-xs text-fg-muted mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                        {author.cedula ? (
                          <span className="font-mono">CC: {author.cedula}</span>
                        ) : null}
                        {author.role ? <span>{author.role}</span> : null}
                        {author.institution ? (
                          <span className="truncate">{author.institution}</span>
                        ) : null}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {existingChapterAuthorIds.size > 0 ? (
            <div className="text-xs text-fg-muted tabular-nums">
              {existingChapterAuthorIds.size} autor(es) del libro ya figuran asignados en este capítulo.
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              leftIcon={<Search aria-hidden="true" />}
              onClick={() => setMode('search')}
              disabled={saving}
            >
              Buscar otra persona
            </Button>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onClose}
                disabled={saving}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                loading={saving}
                disabled={selectedBookAuthors.size === 0}
                onClick={() => {
                  void assignSelectedBookAuthors();
                }}
              >
                {selectedBookAuthors.size > 0
                  ? `Asignar (${selectedBookAuthors.size})`
                  : 'Asignar seleccionados'}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {/* ─── MODO 2: Búsqueda en directorio de investigadores ─── */}
      {!isChapterMode && !showNewPerson ? (
        <div className="space-y-4 min-w-0">
          {targetType === 'chapter' && hasBookAuthors ? (
            <div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                leftIcon={<ArrowLeft aria-hidden="true" />}
                onClick={() => setMode('book_authors')}
              >
                Volver a autores del libro
              </Button>
            </div>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
            <div className="sm:col-span-2 space-y-1.5 min-w-0">
              <Label htmlFor="author-role-select">Rol editorial</Label>
              <Select value={role} onValueChange={setRole} disabled={saving}>
                <SelectTrigger id="author-role-select">
                  <SelectValue placeholder="Selecciona rol" />
                </SelectTrigger>
                <SelectContent>
                  {ROLE_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="sm:col-span-2 space-y-1.5 min-w-0">
              <Label htmlFor="author-person-search">
                Buscar persona por nombre o cédula
              </Label>
              <MetrikSearchInput
                value={search}
                onChange={handleSearchChange}
                placeholder="Escribe al menos 2 caracteres (nombre o documento)..."
                ariaLabel="Buscar persona por nombre o cédula"
              />
            </div>
          </div>

          {searching ? (
            <div className="flex items-center gap-2 text-xs text-fg-muted py-2">
              <Spinner size="sm" />
              <span>Consultando directorio de personas...</span>
            </div>
          ) : null}

          {results.length > 0 ? (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1 min-w-0">
              {results.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface px-3.5 py-2.5 hover:bg-surface-muted/60 transition-colors duration-fast min-w-0"
                >
                  <div className="min-w-0">
                    <div className="font-sans text-sm font-semibold text-fg truncate">
                      {p.full_name}
                    </div>
                    <div className="text-xs text-fg-muted flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                      {p.cedula ? (
                        <span className="font-mono">CC: {p.cedula}</span>
                      ) : null}
                      {p.institution ? (
                        <span className="truncate">{p.institution}</span>
                      ) : null}
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    loading={saving}
                    onClick={() => {
                      void assignPerson(p.id);
                    }}
                    className="shrink-0"
                  >
                    Asignar
                  </Button>
                </div>
              ))}
            </div>
          ) : null}

          {search.trim().length >= 2 && results.length === 0 && !searching ? (
            <div className="rounded-xl border border-border bg-surface-muted/50 p-4 text-center space-y-2.5">
              <p className="text-xs sm:text-sm text-fg-muted">
                No se encontraron personas registradas para{' '}
                <strong className="font-semibold text-fg">
                  &ldquo;{search.trim()}&rdquo;
                </strong>
                .
              </p>
              <Button
                type="button"
                variant="primary"
                size="sm"
                leftIcon={<UserPlus aria-hidden="true" />}
                onClick={() => {
                  setNewName(search.trim());
                  setShowNewPerson(true);
                }}
              >
                Crear nueva persona
              </Button>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              leftIcon={<UserPlus aria-hidden="true" />}
              onClick={() => setShowNewPerson(true)}
              disabled={saving}
            >
              Registrar persona nueva
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={saving}
            >
              Cerrar
            </Button>
          </div>
        </div>
      ) : null}

      {/* ─── MODO 3: Formulario de alta rápida de persona nueva ─── */}
      {showNewPerson ? (
        <form
          onSubmit={handleCreateAndAssign}
          className="space-y-4 min-w-0"
        >
          <div className="flex items-center justify-between gap-2">
            <Badge tone="info" size="sm">
              Nuevo registro en directorio
            </Badge>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              leftIcon={<ArrowLeft aria-hidden="true" />}
              onClick={() => {
                setShowNewPerson(false);
                setError('');
              }}
              disabled={saving}
            >
              Volver a búsqueda
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
            <div className="sm:col-span-2 space-y-1.5 min-w-0">
              <Label htmlFor="new-person-name" required>
                Nombre completo
              </Label>
              <Input
                id="new-person-name"
                value={newName}
                onChange={(e) => {
                  if (error) setError('');
                  setNewName(e.target.value);
                }}
                placeholder="Nombres y apellidos completos"
                disabled={saving}
              />
            </div>

            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="new-person-cedula">Cédula / Documento</Label>
              <Input
                id="new-person-cedula"
                value={newCedula}
                onChange={(e) => setNewCedula(e.target.value)}
                placeholder="Ej. 1140812345"
                className="font-mono tabular-nums"
                disabled={saving}
              />
            </div>

            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="new-person-email">Correo institucional</Label>
              <Input
                id="new-person-email"
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="investigador@unisimon.edu.co"
                disabled={saving}
              />
            </div>

            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="new-person-institution">Institución</Label>
              <Input
                id="new-person-institution"
                value={newInstitution}
                onChange={(e) => setNewInstitution(e.target.value)}
                placeholder="Universidad Simón Bolívar"
                disabled={saving}
              />
            </div>

            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="new-person-role">Rol editorial</Label>
              <Select value={role} onValueChange={setRole} disabled={saving}>
                <SelectTrigger id="new-person-role">
                  <SelectValue placeholder="Selecciona rol" />
                </SelectTrigger>
                <SelectContent>
                  {ROLE_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-border">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowNewPerson(false)}
              disabled={saving}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              loading={saving}
            >
              Crear y asignar
            </Button>
          </div>
        </form>
      ) : null}
    </div>
  );
}

export default function AuthorAssigner({
  isOpen,
  onClose,
  onSaved,
  targetType,
  targetId,
  bookAuthors,
}: AuthorAssignerProps) {
  const sheetTitle =
    targetType === 'chapter'
      ? 'Asignar autores al capítulo'
      : 'Agregar autor o colaborador';

  const sheetDescription =
    targetType === 'chapter'
      ? 'Vincula investigadores de la obra o del directorio institucional al capítulo seleccionado.'
      : 'Busca por nombre o documento en el directorio institucional, o crea un nuevo registro.';

  return (
    <MetrikResponsiveSheet
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      eyebrow="Autoría y Créditos · Ediciones Unisimón"
      title={sheetTitle}
      description={sheetDescription}
      desktopClassName="sm:max-w-xl metrik-scope"
    >
      {isOpen ? (
        <AuthorAssignerContent
          key={`${targetType}-${targetId}`}
          targetType={targetType}
          targetId={targetId}
          bookAuthors={bookAuthors}
          onClose={onClose}
          onSaved={onSaved}
        />
      ) : null}
    </MetrikResponsiveSheet>
  );
}
