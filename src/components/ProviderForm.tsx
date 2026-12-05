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
  ChipSelector,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
  toast,
} from '@/components/ui/metrik-patterns';

export interface ProviderFormRecord {
  id?: string;
  name?: string;
  nit?: string | null;
  contact_name?: string | null;
  phone?: string | null;
  email?: string | null;
  service_types?: string[] | null;
  status?: string | null;
  notes?: string | null;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  provider?: ProviderFormRecord | null;
}

const SERVICE_TYPE_OPTIONS = [
  { value: 'imprenta', label: 'Imprenta' },
  { value: 'diseno', label: 'Diseño' },
  { value: 'correccion', label: 'Corrección de estilo' },
  { value: 'diagramacion', label: 'Diagramación' },
  { value: 'traduccion', label: 'Traducción' },
  { value: 'isbn', label: 'Gestión ISBN' },
  { value: 'doi', label: 'DOI / Crossref' },
  { value: 'hosting', label: 'Hosting OJS' },
  { value: 'otro', label: 'Otro' },
];

interface ProviderFormFieldsProps {
  provider?: ProviderFormRecord | null;
  saving: boolean;
  setSaving: Dispatch<SetStateAction<boolean>>;
  onClose: () => void;
  onSaved: () => void;
}

function ProviderFormFields({
  provider,
  saving,
  setSaving,
  onClose,
  onSaved,
}: ProviderFormFieldsProps) {
  const [name, setName] = useState(provider?.name || '');
  const [nit, setNit] = useState(provider?.nit || '');
  const [contactName, setContactName] = useState(provider?.contact_name || '');
  const [phone, setPhone] = useState(provider?.phone || '');
  const [email, setEmail] = useState(provider?.email || '');
  const [serviceTypes, setServiceTypes] = useState<string[]>(
    Array.isArray(provider?.service_types) ? provider.service_types : [],
  );
  const [status, setStatus] = useState(provider?.status || 'activo');
  const [notes, setNotes] = useState(provider?.notes || '');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (saving) return;

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('El nombre o razón social del proveedor es obligatorio.');
      return;
    }

    const trimmedEmail = email.trim();
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Ingresa un correo electrónico válido.');
      return;
    }

    setError(null);
    setSaving(true);

    try {
      const supabase = createClient();
      const data = {
        name: trimmedName,
        nit: nit.trim() || null,
        contact_name: contactName.trim() || null,
        phone: phone.trim() || null,
        email: trimmedEmail || null,
        service_types: serviceTypes,
        status,
        notes: notes.trim() || null,
      };

      if (provider?.id) {
        const { error: dbError } = await supabase
          .from('providers')
          .update(data)
          .eq('id', provider.id);
        if (dbError) throw dbError;
      } else {
        const { error: dbError } = await supabase
          .from('providers')
          .insert(data);
        if (dbError) throw dbError;
      }

      toast.success(
        provider
          ? 'Proveedor actualizado correctamente'
          : 'Proveedor creado correctamente',
      );
      onSaved();
      onClose();
    } catch (err: unknown) {
      const message =
        err &&
        typeof err === 'object' &&
        'message' in err &&
        typeof (err as { message: unknown }).message === 'string'
          ? (err as { message: string }).message
          : 'No se pudo guardar el proveedor. Intenta nuevamente.';
      setError(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {error && (
        <Alert tone="danger">
          <AlertTitle>No se pudo guardar</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="provider-name" required>
          Nombre / Razón social
        </Label>
        <Input
          id="provider-name"
          type="text"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (error) setError(null);
          }}
          placeholder="Ej: Imprenta Nacional S.A."
          required
          disabled={saving}
          state={error && !name.trim() ? 'error' : 'default'}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label htmlFor="provider-nit">NIT / Cédula</Label>
          <Input
            id="provider-nit"
            type="text"
            value={nit}
            onChange={(e) => setNit(e.target.value)}
            placeholder="900.123.456-7"
            disabled={saving}
            className="font-mono tabular-nums"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="provider-status">Estado</Label>
          <Select value={status} onValueChange={setStatus} disabled={saving}>
            <SelectTrigger id="provider-status">
              <SelectValue placeholder="Selecciona estado" />
            </SelectTrigger>
            <SelectContent className="z-toast metrik-scope">
              <SelectItem value="activo">Activo</SelectItem>
              <SelectItem value="inactivo">Inactivo</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="provider-contact-name">Persona de contacto</Label>
        <Input
          id="provider-contact-name"
          type="text"
          value={contactName}
          onChange={(e) => setContactName(e.target.value)}
          placeholder="Nombre del contacto comercial"
          disabled={saving}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label htmlFor="provider-phone">Teléfono</Label>
          <Input
            id="provider-phone"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+57 300 000 0000"
            disabled={saving}
            className="tabular-nums"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="provider-email">Correo electrónico</Label>
          <Input
            id="provider-email"
            type="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (error) setError(null);
            }}
            placeholder="contacto@proveedor.com"
            disabled={saving}
          />
        </div>
      </div>

      <div className="space-y-2">
        <Label id="provider-service-types-label">Tipos de servicio</Label>
        <ChipSelector
          id="provider-service-types"
          aria-labelledby="provider-service-types-label"
          options={SERVICE_TYPE_OPTIONS}
          value={serviceTypes}
          onValueChange={setServiceTypes}
          allowEmpty
          className={saving ? 'pointer-events-none opacity-60' : undefined}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="provider-notes">Notas</Label>
        <Textarea
          id="provider-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          placeholder="Observaciones contractuales o condiciones comerciales..."
          disabled={saving}
        />
      </div>

      <DialogFooter className="border-t border-border pt-4 mt-2">
        <Button
          type="button"
          variant="outline"
          onClick={onClose}
          disabled={saving}
        >
          Cancelar
        </Button>
        <Button type="submit" variant="primary" loading={saving}>
          {provider ? 'Actualizar proveedor' : 'Crear proveedor'}
        </Button>
      </DialogFooter>
    </form>
  );
}

export default function ProviderForm({ isOpen, onClose, onSaved, provider }: Props) {
  const [saving, setSaving] = useState(false);

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
    >
      <DialogContent
        className="sm:max-w-lg max-h-[90vh] overflow-y-auto metrik-scope"
        onInteractOutside={(e) => {
          if (saving) e.preventDefault();
        }}
        onEscapeKeyDown={(e) => {
          if (saving) e.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle className="font-display text-lg font-semibold text-fg">
            {provider ? 'Editar proveedor' : 'Nuevo proveedor'}
          </DialogTitle>
          <DialogDescription>
            {provider
              ? 'Actualiza los datos de identificación, contacto y servicios homologados.'
              : 'Registra un proveedor editorial y los tipos de servicio que presta.'}
          </DialogDescription>
        </DialogHeader>

        {isOpen && (
          <ProviderFormFields
            key={provider?.id ?? 'new'}
            provider={provider}
            saving={saving}
            setSaving={setSaving}
            onClose={onClose}
            onSaved={onSaved}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
