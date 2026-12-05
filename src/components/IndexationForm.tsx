'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { INDEXERS, PUBLINDEX_CATEGORIES, SCOPUS_QUARTILES } from '@/lib/constants';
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
  SelectItem,
  SelectTrigger,
  SelectValue,
  SheetFooter,
  Textarea,
  toast,
} from '@/components/ui/metrik-patterns';

export interface IndexationFormProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  journalId: string;
}

interface IndexationFormFieldsProps {
  journalId: string;
  onClose: () => void;
  onSaved: () => void;
}

const INDEXATION_STATUS_OPTIONS = [
  { value: 'vigente', label: 'Vigente' },
  { value: 'vencida', label: 'Vencida' },
  { value: 'en_tramite', label: 'En trámite' },
  { value: 'preliminar', label: 'Preliminar' },
] as const;

function getPresetCategories(indexer: string): readonly string[] | null {
  if (indexer === 'scopus' || indexer === 'wos') {
    return SCOPUS_QUARTILES;
  }
  if (indexer === 'publindex') {
    return PUBLINDEX_CATEGORIES;
  }
  return null;
}

function IndexationFormFields({
  journalId,
  onClose,
  onSaved,
}: IndexationFormFieldsProps) {
  const [indexer, setIndexer] = useState<string>('publindex');
  const [category, setCategory] = useState<string>('B');
  const [subjectCategory, setSubjectCategory] = useState<string>('');
  const [year, setYear] = useState<string>(String(new Date().getFullYear()));
  const [status, setStatus] = useState<string>('vigente');
  const [notes, setNotes] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string>('');

  const presetCategories = getPresetCategories(indexer);
  const showSubjectCategory = indexer === 'scopus' || indexer === 'wos';

  const handleIndexerChange = (nextIndexer: string) => {
    setIndexer(nextIndexer);
    const nextPresets = getPresetCategories(nextIndexer);
    if (nextPresets) {
      setCategory(nextPresets[0] ?? '');
    } else {
      setCategory('Indexada');
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    const trimmedCategory = category.trim();
    const parsedYear = Number.parseInt(year, 10);

    if (!trimmedCategory) {
      setError('La categoría o cuartil es obligatorio.');
      return;
    }
    if (!Number.isFinite(parsedYear) || parsedYear < 1990 || parsedYear > 2035) {
      setError('Ingresa un año válido entre 1990 y 2035.');
      return;
    }

    setSaving(true);
    setError('');

    try {
      const supabase = createClient();
      const { error: dbError } = await supabase.from('journal_indexations').insert({
        journal_id: journalId,
        indexer,
        category: trimmedCategory,
        subject_category:
          showSubjectCategory && subjectCategory.trim()
            ? subjectCategory.trim()
            : null,
        year: parsedYear,
        status,
        notes: notes.trim() || null,
      });

      if (dbError) {
        setError(dbError.message);
        toast.error(dbError.message);
        setSaving(false);
        return;
      }

      toast.success('Indexación registrada correctamente.');
      setSaving(false);
      onSaved();
      onClose();
    } catch {
      const msg = 'No fue posible guardar la indexación.';
      setError(msg);
      toast.error(msg);
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error ? (
        <Alert tone="danger">
          <AlertTitle>Validación del registro</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="sm:col-span-2 space-y-1.5 min-w-0">
          <Label htmlFor="idx-indexer" required>
            Sistema o base de indexación
          </Label>
          <Select value={indexer} onValueChange={handleIndexerChange}>
            <SelectTrigger id="idx-indexer">
              <SelectValue placeholder="Selecciona indexador" />
            </SelectTrigger>
            <SelectContent>
              {INDEXERS.map((idx) => (
                <SelectItem key={idx.key} value={idx.key}>
                  {idx.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="idx-category" required>
            Categoría / Cuartil
          </Label>
          {presetCategories ? (
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger id="idx-category">
                <SelectValue placeholder="Selecciona categoría" />
              </SelectTrigger>
              <SelectContent>
                {presetCategories.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <Input
              id="idx-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Ej: Indexada, Catálogo 2.0"
              required
            />
          )}
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="idx-year" required>
            Año de vigencia
          </Label>
          <Input
            id="idx-year"
            type="number"
            min={1990}
            max={2035}
            value={year}
            onChange={(e) => setYear(e.target.value)}
            className="font-mono tabular-nums"
            required
          />
        </div>

        {showSubjectCategory ? (
          <div className="sm:col-span-2 space-y-1.5 min-w-0">
            <Label htmlFor="idx-subject">Subject Category</Label>
            <Input
              id="idx-subject"
              value={subjectCategory}
              onChange={(e) => setSubjectCategory(e.target.value)}
              placeholder="Ej: Applied Psychology, Education, Law..."
            />
          </div>
        ) : null}

        <div className="sm:col-span-2 space-y-1.5 min-w-0">
          <Label htmlFor="idx-status">Estado de vigencia</Label>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger id="idx-status">
              <SelectValue placeholder="Selecciona estado" />
            </SelectTrigger>
            <SelectContent>
              {INDEXATION_STATUS_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="sm:col-span-2 space-y-1.5 min-w-0">
          <Label htmlFor="idx-notes">Observaciones</Label>
          <Textarea
            id="idx-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Resolución, convocatoria o notas de homologación..."
            rows={3}
          />
        </div>
      </div>

      <SheetFooter className="pt-4 border-t border-border">
        <Button
          type="button"
          variant="outline"
          onClick={onClose}
          disabled={saving}
        >
          Cancelar
        </Button>
        <Button type="submit" variant="primary" loading={saving}>
          Guardar indexación
        </Button>
      </SheetFooter>
    </form>
  );
}

export default function IndexationForm({
  isOpen,
  onClose,
  onSaved,
  journalId,
}: IndexationFormProps) {
  const resetKey = `${journalId}-${isOpen ? 'open' : 'closed'}`;

  return (
    <MetrikResponsiveSheet
      open={isOpen}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
      eyebrow="INDEXACIÓN Y HOMOLOGACIÓN"
      title="Agregar indexación"
      description="Registra el cuartil o categoría obtenida en Scopus, Publindex, Web of Science o directorios internacionales."
      desktopClassName="sm:max-w-lg"
    >
      <IndexationFormFields
        key={resetKey}
        journalId={journalId}
        onClose={onClose}
        onSaved={onSaved}
      />
    </MetrikResponsiveSheet>
  );
}
