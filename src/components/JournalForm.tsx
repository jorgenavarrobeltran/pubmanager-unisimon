'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { journalService } from '@/services/journalService';
import { journalValidator } from '@/utils/validators';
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

interface Faculty {
  id: string;
  name: string;
}

interface JournalFormData {
  name: string;
  type: 'cientifica' | 'academica';
  issn_print: string;
  issn_online: string;
  area: string;
  specialty: string;
  grand_area: string;
  ojs_url: string;
  google_scholar_url: string;
  editor_name: string;
  editor_email: string;
  faculty_id: string;
  description: string;
  h_index: number | null;
}

export interface EditableJournalInput {
  id?: string;
  name?: string | null;
  type?: string | null;
  issn_print?: string | null;
  issn_online?: string | null;
  area?: string | null;
  specialty?: string | null;
  grand_area?: string | null;
  ojs_url?: string | null;
  google_scholar_url?: string | null;
  editor_name?: string | null;
  editor_email?: string | null;
  faculty_id?: string | null;
  description?: string | null;
  h_index?: number | null;
  status?: string | null;
}

export interface JournalFormProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  journal?: EditableJournalInput | null;
}

const NONE_FACULTY_VALUE = '__none__';

function buildInitialForm(journal?: EditableJournalInput | null): JournalFormData {
  if (!journal) {
    return {
      name: '',
      type: 'cientifica',
      issn_print: '',
      issn_online: '',
      area: '',
      specialty: '',
      grand_area: '',
      ojs_url: '',
      google_scholar_url: '',
      editor_name: '',
      editor_email: '',
      faculty_id: '',
      description: '',
      h_index: null,
    };
  }

  return {
    name: journal.name || '',
    type: journal.type === 'academica' ? 'academica' : 'cientifica',
    issn_print: journal.issn_print || '',
    issn_online: journal.issn_online || '',
    area: journal.area || '',
    specialty: journal.specialty || '',
    grand_area: journal.grand_area || '',
    ojs_url: journal.ojs_url || '',
    google_scholar_url: journal.google_scholar_url || '',
    editor_name: journal.editor_name || '',
    editor_email: journal.editor_email || '',
    faculty_id: journal.faculty_id || '',
    description: journal.description || '',
    h_index: typeof journal.h_index === 'number' ? journal.h_index : null,
  };
}

interface JournalFormFieldsProps {
  journal?: EditableJournalInput | null;
  faculties: Faculty[];
  onClose: () => void;
  onSaved: () => void;
}

function JournalFormFields({
  journal,
  faculties,
  onClose,
  onSaved,
}: JournalFormFieldsProps) {
  const isEditing = Boolean(journal?.id);
  const [form, setForm] = useState<JournalFormData>(() => buildInitialForm(journal));
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const handleInputChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    const { name, value } = e.target;
    setForm((prev) => ({
      ...prev,
      [name]:
        name === 'h_index'
          ? value.trim() === ''
            ? null
            : Number.parseInt(value, 10)
          : value,
    }));
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    const validation = journalValidator.validate(form);
    if (!validation.isValid) {
      setErrors(validation.errors);
      return;
    }

    setSaving(true);
    setErrors({});

    const payload = {
      ...form,
      faculty_id: form.faculty_id || null,
      h_index: form.h_index ?? null,
      status: (journal?.status as string | undefined) || 'activa',
    };

    try {
      const result = isEditing && journal?.id
        ? await journalService.updateJournal(String(journal.id), payload)
        : await journalService.createJournal(payload);

      if (!result.success) {
        const msg = result.message || 'Error al guardar la revista';
        setErrors({ api: msg });
        toast.error(msg);
        setSaving(false);
        return;
      }

      toast.success(
        isEditing
          ? 'Revista actualizada correctamente.'
          : 'Revista creada correctamente.',
      );
      setSaving(false);
      onSaved();
      onClose();
    } catch {
      const msg = 'Error inesperado al guardar la revista.';
      setErrors({ api: msg });
      toast.error(msg);
      setSaving(false);
    }
  };

  const errorMessages = Object.values(errors);

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {errorMessages.length > 0 ? (
        <Alert tone="danger">
          <AlertTitle>Revisa los datos del formulario</AlertTitle>
          <AlertDescription>
            <ul className="list-disc pl-4 space-y-0.5 text-xs">
              {errorMessages.map((errMsg, idx) => (
                <li key={idx}>{errMsg}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="sm:col-span-2 space-y-1.5 min-w-0">
          <Label htmlFor="jf-name" required>
            Nombre de la revista
          </Label>
          <Input
            id="jf-name"
            name="name"
            value={form.name}
            onChange={handleInputChange}
            placeholder="Ej: Psicogente"
            state={errors.name ? 'error' : 'default'}
            required
          />
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="jf-type" required>
            Tipo de publicación
          </Label>
          <Select
            value={form.type}
            onValueChange={(val) =>
              setForm((prev) => ({
                ...prev,
                type: val === 'academica' ? 'academica' : 'cientifica',
              }))
            }
          >
            <SelectTrigger id="jf-type">
              <SelectValue placeholder="Selecciona tipo" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="cientifica">Científica (OJS)</SelectItem>
              <SelectItem value="academica">Académica / Divulgación</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="jf-faculty">Facultad adscrita</Label>
          <Select
            value={form.faculty_id || NONE_FACULTY_VALUE}
            onValueChange={(val) =>
              setForm((prev) => ({
                ...prev,
                faculty_id: val === NONE_FACULTY_VALUE ? '' : val,
              }))
            }
          >
            <SelectTrigger id="jf-faculty">
              <SelectValue placeholder="Sin asignar" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE_FACULTY_VALUE}>— Sin asignar —</SelectItem>
              {faculties.map((f) => (
                <SelectItem key={f.id} value={f.id}>
                  {f.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="jf-issn-print">ISSN impreso</Label>
          <Input
            id="jf-issn-print"
            name="issn_print"
            value={form.issn_print}
            onChange={handleInputChange}
            placeholder="Ej: 0124-0137"
            className="font-mono"
          />
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="jf-issn-online">eISSN (en línea)</Label>
          <Input
            id="jf-issn-online"
            name="issn_online"
            value={form.issn_online}
            onChange={handleInputChange}
            placeholder="Ej: 2027-212X"
            className="font-mono"
          />
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="jf-area">Área temática</Label>
          <Input
            id="jf-area"
            name="area"
            value={form.area}
            onChange={handleInputChange}
            placeholder="Ej: Psicología"
          />
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="jf-specialty">Especialidad (Subject Category)</Label>
          <Input
            id="jf-specialty"
            name="specialty"
            value={form.specialty}
            onChange={handleInputChange}
            placeholder="Ej: Applied Psychology"
          />
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="jf-grand-area">Gran área OCDE / Minciencias</Label>
          <Input
            id="jf-grand-area"
            name="grand_area"
            value={form.grand_area}
            onChange={handleInputChange}
            placeholder="Ej: Ciencias Sociales"
          />
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="jf-h-index">Índice H base</Label>
          <Input
            id="jf-h-index"
            name="h_index"
            type="number"
            min={0}
            value={form.h_index ?? ''}
            onChange={handleInputChange}
            placeholder="Ej: 15"
            state={errors.h_index ? 'error' : 'default'}
            className="font-mono tabular-nums"
          />
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="jf-editor-name">Editor(a) en jefe</Label>
          <Input
            id="jf-editor-name"
            name="editor_name"
            value={form.editor_name}
            onChange={handleInputChange}
            placeholder="Nombre completo del editor(a)"
          />
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="jf-editor-email">Correo del editor(a)</Label>
          <Input
            id="jf-editor-email"
            name="editor_email"
            type="email"
            value={form.editor_email}
            onChange={handleInputChange}
            placeholder="editor@unisimon.edu.co"
            state={errors.editor_email ? 'error' : 'default'}
          />
        </div>

        <div className="sm:col-span-2 space-y-1.5 min-w-0">
          <Label htmlFor="jf-ojs-url">URL portal OJS</Label>
          <Input
            id="jf-ojs-url"
            name="ojs_url"
            type="url"
            value={form.ojs_url}
            onChange={handleInputChange}
            placeholder="https://revistas.unisimon.edu.co/index.php/..."
          />
        </div>

        <div className="sm:col-span-2 space-y-1.5 min-w-0">
          <Label htmlFor="jf-scholar-url">URL perfil Google Scholar</Label>
          <Input
            id="jf-scholar-url"
            name="google_scholar_url"
            type="url"
            value={form.google_scholar_url}
            onChange={handleInputChange}
            placeholder="https://scholar.google.com/citations?user=..."
          />
        </div>

        <div className="sm:col-span-2 space-y-1.5 min-w-0">
          <Label htmlFor="jf-description">Enfoque y alcance editorial</Label>
          <Textarea
            id="jf-description"
            name="description"
            value={form.description}
            onChange={handleInputChange}
            placeholder="Breve descripción del enfoque disciplinar, periodicidad y público objetivo..."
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
          {isEditing ? 'Guardar cambios' : 'Crear revista'}
        </Button>
      </SheetFooter>
    </form>
  );
}

export default function JournalForm({
  isOpen,
  onClose,
  onSaved,
  journal,
}: JournalFormProps) {
  const [faculties, setFaculties] = useState<Faculty[]>([]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const supabase = createClient();
          const { data } = await supabase
            .from('faculties')
            .select('id, name')
            .order('name');
          if (active && data) {
            setFaculties(data);
          }
        } catch {
          // Ignore non-critical faculty catalog error
        }
      })();
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, []);

  const isEditing = Boolean(journal?.id);
  const resetKey = `${journal?.id ?? 'new'}-${isOpen ? 'open' : 'closed'}`;

  return (
    <MetrikResponsiveSheet
      open={isOpen}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
      eyebrow="PUBLICACIONES SERIADAS OJS"
      title={isEditing ? 'Editar revista científica' : 'Nueva revista científica'}
      description="Configura los metadatos bibliográficos ISSN, adscripción académica, dirección editorial y enlaces oficiales."
      desktopClassName="sm:max-w-2xl"
    >
      <JournalFormFields
        key={resetKey}
        journal={journal}
        faculties={faculties}
        onClose={onClose}
        onSaved={onSaved}
      />
    </MetrikResponsiveSheet>
  );
}
