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

export interface MetricFormProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  journalId: string;
}

interface MetricFormFieldsProps {
  journalId: string;
  onClose: () => void;
  onSaved: () => void;
}

const METRIC_SOURCES = [
  { value: 'scopus', label: 'Scopus / SCImago' },
  { value: 'google_scholar', label: 'Google Scholar' },
  { value: 'wos', label: 'Web of Science (JCR)' },
] as const;

function parseOptionalFloat(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number.parseFloat(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseOptionalInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

function MetricFormFields({
  journalId,
  onClose,
  onSaved,
}: MetricFormFieldsProps) {
  const [year, setYear] = useState<string>(String(new Date().getFullYear()));
  const [source, setSource] = useState<string>('scopus');
  const [sjr, setSjr] = useState<string>('');
  const [citeScore, setCiteScore] = useState<string>('');
  const [impactFactor, setImpactFactor] = useState<string>('');
  const [hIndex, setHIndex] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string>('');

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    const parsedYear = Number.parseInt(year, 10);
    if (!Number.isFinite(parsedYear) || parsedYear < 1990 || parsedYear > 2035) {
      setError('Ingresa un año válido entre 1990 y 2035.');
      return;
    }

    const sjrVal = parseOptionalFloat(sjr);
    const citeScoreVal = parseOptionalFloat(citeScore);
    const impactFactorVal = parseOptionalFloat(impactFactor);
    const hIndexVal = parseOptionalInt(hIndex);

    if (
      sjrVal === null &&
      citeScoreVal === null &&
      impactFactorVal === null &&
      hIndexVal === null
    ) {
      setError(
        'Registra al menos un indicador numérico (SJR, CiteScore, Impact Factor o Índice h).',
      );
      return;
    }

    setSaving(true);
    setError('');

    try {
      const supabase = createClient();
      const { error: dbError } = await supabase.from('journal_metrics').insert({
        journal_id: journalId,
        year: parsedYear,
        sjr: sjrVal,
        cite_score: citeScoreVal,
        impact_factor: impactFactorVal,
        h_index: hIndexVal,
        source,
      });

      if (dbError) {
        setError(dbError.message);
        toast.error(dbError.message);
        setSaving(false);
        return;
      }

      toast.success('Métricas anuales guardadas correctamente.');
      setSaving(false);
      onSaved();
      onClose();
    } catch {
      const msg = 'No fue posible guardar las métricas anuales.';
      setError(msg);
      toast.error(msg);
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error ? (
        <Alert tone="danger">
          <AlertTitle>Validación de métricas</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="mf-year" required>
            Año de corte
          </Label>
          <Input
            id="mf-year"
            type="number"
            min={1990}
            max={2035}
            value={year}
            onChange={(e) => setYear(e.target.value)}
            className="font-mono tabular-nums"
            required
          />
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="mf-source">Fuente primaria</Label>
          <Select value={source} onValueChange={setSource}>
            <SelectTrigger id="mf-source">
              <SelectValue placeholder="Selecciona fuente" />
            </SelectTrigger>
            <SelectContent>
              {METRIC_SOURCES.map((src) => (
                <SelectItem key={src.value} value={src.value}>
                  {src.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="mf-sjr">SJR (SCImago)</Label>
          <Input
            id="mf-sjr"
            type="number"
            step="0.001"
            min={0}
            value={sjr}
            onChange={(e) => setSjr(e.target.value)}
            placeholder="Ej: 0.296"
            className="font-mono tabular-nums"
          />
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="mf-citescore">CiteScore (Scopus)</Label>
          <Input
            id="mf-citescore"
            type="number"
            step="0.1"
            min={0}
            value={citeScore}
            onChange={(e) => setCiteScore(e.target.value)}
            placeholder="Ej: 1.4"
            className="font-mono tabular-nums"
          />
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="mf-if">Impact Factor (JCR)</Label>
          <Input
            id="mf-if"
            type="number"
            step="0.001"
            min={0}
            value={impactFactor}
            onChange={(e) => setImpactFactor(e.target.value)}
            placeholder="Ej: 0.520"
            className="font-mono tabular-nums"
          />
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="mf-hindex">Índice h anual</Label>
          <Input
            id="mf-hindex"
            type="number"
            step="1"
            min={0}
            value={hIndex}
            onChange={(e) => setHIndex(e.target.value)}
            placeholder="Ej: 12"
            className="font-mono tabular-nums"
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
          Guardar métricas
        </Button>
      </SheetFooter>
    </form>
  );
}

export default function MetricForm({
  isOpen,
  onClose,
  onSaved,
  journalId,
}: MetricFormProps) {
  const resetKey = `${journalId}-${isOpen ? 'open' : 'closed'}`;

  return (
    <MetrikResponsiveSheet
      open={isOpen}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
      eyebrow="INDICADORES BIBLIOMÉTRICOS"
      title="Registrar métricas anuales"
      description="Añade mediciones anuales de SJR, CiteScore, Factor de Impacto o Índice h para actualizar la serie histórica."
      desktopClassName="sm:max-w-md"
    >
      <MetricFormFields
        key={resetKey}
        journalId={journalId}
        onClose={onClose}
        onSaved={onSaved}
      />
    </MetrikResponsiveSheet>
  );
}
