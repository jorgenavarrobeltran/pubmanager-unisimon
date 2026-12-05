'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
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
  toast,
} from '@/components/ui/metrik-patterns';

export interface LinkFormProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  journalId: string;
}

interface LinkFormFieldsProps {
  journalId: string;
  onClose: () => void;
  onSaved: () => void;
}

const LINK_TYPES = [
  { key: 'scimago', label: 'SCImago Journal Rank' },
  { key: 'scopus', label: 'Scopus' },
  { key: 'google_scholar', label: 'Google Scholar' },
  { key: 'publindex', label: 'Publindex (Minciencias)' },
  { key: 'latindex', label: 'Latindex' },
  { key: 'doaj', label: 'DOAJ' },
  { key: 'redalyc', label: 'Redalyc' },
  { key: 'scielo', label: 'SciELO' },
  { key: 'wos', label: 'Web of Science' },
  { key: 'otro', label: 'Otro directorio / portal' },
] as const;

function LinkFormFields({ journalId, onClose, onSaved }: LinkFormFieldsProps) {
  const [linkType, setLinkType] = useState<string>('scimago');
  const [url, setUrl] = useState<string>('');
  const [label, setLabel] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string>('');

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    const trimmedUrl = url.trim();
    if (!trimmedUrl) {
      setError('La URL del enlace externo es obligatoria.');
      return;
    }
    if (!/^https?:\/\//i.test(trimmedUrl)) {
      setError('Ingresa una dirección URL completa que inicie con https:// o http://.');
      return;
    }

    setSaving(true);
    setError('');

    try {
      const supabase = createClient();
      const { error: dbError } = await supabase.from('journal_links').insert({
        journal_id: journalId,
        link_type: linkType,
        url: trimmedUrl,
        label: label.trim() || null,
      });

      if (dbError) {
        setError(dbError.message);
        toast.error(dbError.message);
        setSaving(false);
        return;
      }

      toast.success('Enlace externo agregado correctamente.');
      setSaving(false);
      onSaved();
      onClose();
    } catch {
      const msg = 'No fue posible guardar el enlace externo.';
      setError(msg);
      toast.error(msg);
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error ? (
        <Alert tone="danger">
          <AlertTitle>Revisa el enlace</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <div className="space-y-3">
        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="lf-type" required>
            Plataforma o tipo de enlace
          </Label>
          <Select value={linkType} onValueChange={setLinkType}>
            <SelectTrigger id="lf-type">
              <SelectValue placeholder="Selecciona plataforma" />
            </SelectTrigger>
            <SelectContent>
              {LINK_TYPES.map((lt) => (
                <SelectItem key={lt.key} value={lt.key}>
                  {lt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="lf-url" required>
            Dirección URL oficial
          </Label>
          <Input
            id="lf-url"
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://..."
            required
          />
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="lf-label">Etiqueta visible (opcional)</Label>
          <Input
            id="lf-label"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Ej: Perfil oficial en SCImago"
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
          Guardar enlace
        </Button>
      </SheetFooter>
    </form>
  );
}

export default function LinkForm({
  isOpen,
  onClose,
  onSaved,
  journalId,
}: LinkFormProps) {
  const resetKey = `${journalId}-${isOpen ? 'open' : 'closed'}`;

  return (
    <MetrikResponsiveSheet
      open={isOpen}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
      eyebrow="DIRECTORIOS Y REPOSITORIOS"
      title="Agregar enlace externo"
      description="Vincula perfiles verificados de la revista en bases bibliográficas, catálogos de indexación o portales externos."
      desktopClassName="sm:max-w-md"
    >
      <LinkFormFields
        key={resetKey}
        journalId={journalId}
        onClose={onClose}
        onSaved={onSaved}
      />
    </MetrikResponsiveSheet>
  );
}
