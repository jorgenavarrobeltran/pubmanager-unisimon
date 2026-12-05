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

export interface ServiceFormRecord {
  id?: string;
  service_type?: string | null;
  client_name?: string | null;
  description?: string | null;
  amount?: number | string | null;
  invoice_number?: string | null;
  date?: string | null;
  status?: string | null;
  notes?: string | null;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  service?: ServiceFormRecord | null;
}

const SERVICE_TYPES = [
  { value: 'diagramacion', label: 'Diagramación' },
  { value: 'edicion', label: 'Edición / Corrección' },
  { value: 'formacion', label: 'Formación / Capacitación' },
  { value: 'asesoria', label: 'Asesoría Editorial' },
  { value: 'otro', label: 'Otro' },
];

const STATUS_OPTIONS = [
  { value: 'cotizado', label: 'Cotizado' },
  { value: 'en_proceso', label: 'En proceso' },
  { value: 'facturado', label: 'Facturado' },
  { value: 'pagado', label: 'Pagado' },
];

interface ServiceFormFieldsProps {
  service?: ServiceFormRecord | null;
  saving: boolean;
  setSaving: Dispatch<SetStateAction<boolean>>;
  onClose: () => void;
  onSaved: () => void;
}

function ServiceFormFields({
  service,
  saving,
  setSaving,
  onClose,
  onSaved,
}: ServiceFormFieldsProps) {
  const [serviceType, setServiceType] = useState(
    service?.service_type || 'diagramacion',
  );
  const [clientName, setClientName] = useState(service?.client_name || '');
  const [description, setDescription] = useState(service?.description || '');
  const [amount, setAmount] = useState(
    service?.amount != null ? String(service.amount) : '',
  );
  const [invoiceNumber, setInvoiceNumber] = useState(
    service?.invoice_number || '',
  );
  const [date, setDate] = useState(
    service?.date || new Date().toISOString().substring(0, 10),
  );
  const [status, setStatus] = useState(service?.status || 'cotizado');
  const [notes, setNotes] = useState(service?.notes || '');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (saving) return;

    const trimmedClient = clientName.trim();
    if (!trimmedClient) {
      setError('El nombre del cliente o institución es obligatorio.');
      return;
    }

    const rawAmount = amount.trim();
    if (!rawAmount) {
      setError('El monto en COP es obligatorio.');
      return;
    }

    const parsedAmount = Number(rawAmount);
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
      setError('El monto debe ser un valor numérico mayor o igual a 0.');
      return;
    }

    if (!date) {
      setError('La fecha del servicio es obligatoria.');
      return;
    }

    setError(null);
    setSaving(true);

    try {
      const supabase = createClient();
      const data = {
        service_type: serviceType,
        client_name: trimmedClient,
        description: description.trim() || null,
        amount: parsedAmount,
        invoice_number: invoiceNumber.trim() || null,
        date,
        status,
        notes: notes.trim() || null,
      };

      if (service?.id) {
        const { error: dbError } = await supabase
          .from('external_services')
          .update(data)
          .eq('id', service.id);
        if (dbError) throw dbError;
      } else {
        const { error: dbError } = await supabase
          .from('external_services')
          .insert(data);
        if (dbError) throw dbError;
      }

      toast.success(
        service
          ? 'Servicio externo actualizado correctamente'
          : 'Servicio externo registrado correctamente',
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
          : 'No se pudo guardar el servicio externo. Intenta nuevamente.';
      setError(message);
    } finally {
      setSaving(false);
    }
  };

  const amountHasError =
    Boolean(error) &&
    (!amount.trim() || !Number.isFinite(Number(amount)) || Number(amount) < 0);

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {error && (
        <Alert tone="danger">
          <AlertTitle>No se pudo guardar</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label htmlFor="service-type" required>
            Tipo de servicio
          </Label>
          <Select
            value={serviceType}
            onValueChange={setServiceType}
            disabled={saving}
          >
            <SelectTrigger id="service-type">
              <SelectValue placeholder="Selecciona tipo" />
            </SelectTrigger>
            <SelectContent className="z-toast metrik-scope">
              {SERVICE_TYPES.map((t) => (
                <SelectItem key={t.value} value={t.value}>
                  {t.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="service-status">Estado</Label>
          <Select value={status} onValueChange={setStatus} disabled={saving}>
            <SelectTrigger id="service-status">
              <SelectValue placeholder="Selecciona estado" />
            </SelectTrigger>
            <SelectContent className="z-toast metrik-scope">
              {STATUS_OPTIONS.map((s) => (
                <SelectItem key={s.value} value={s.value}>
                  {s.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="service-client-name" required>
          Cliente / Institución
        </Label>
        <Input
          id="service-client-name"
          type="text"
          value={clientName}
          onChange={(e) => {
            setClientName(e.target.value);
            if (error) setError(null);
          }}
          placeholder="Ej: Universidad del Norte"
          required
          disabled={saving}
          state={error && !clientName.trim() ? 'error' : 'default'}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="service-description">Descripción del servicio</Label>
        <Textarea
          id="service-description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={2}
          placeholder="Detalle del servicio prestado..."
          disabled={saving}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label htmlFor="service-amount" required>
            Monto (COP)
          </Label>
          <Input
            id="service-amount"
            type="number"
            min={0}
            step="any"
            inputMode="decimal"
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              if (error) setError(null);
            }}
            placeholder="5000000"
            required
            disabled={saving}
            state={amountHasError ? 'error' : 'default'}
            className="tabular-nums"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="service-invoice-number">N° Factura</Label>
          <Input
            id="service-invoice-number"
            type="text"
            value={invoiceNumber}
            onChange={(e) => setInvoiceNumber(e.target.value)}
            placeholder="FAC-001"
            disabled={saving}
            className="font-mono"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="service-date">Fecha</Label>
        <Input
          id="service-date"
          type="date"
          value={date}
          onChange={(e) => {
            setDate(e.target.value);
            if (error) setError(null);
          }}
          disabled={saving}
          className="tabular-nums"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="service-notes">Notas</Label>
        <Textarea
          id="service-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          placeholder="Observaciones adicionales del convenio..."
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
          {service ? 'Actualizar servicio' : 'Registrar servicio'}
        </Button>
      </DialogFooter>
    </form>
  );
}

export default function ServiceForm({ isOpen, onClose, onSaved, service }: Props) {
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
            {service ? 'Editar servicio externo' : 'Nuevo servicio externo'}
          </DialogTitle>
          <DialogDescription>
            {service
              ? 'Actualiza el estado de facturación, monto o detalles del convenio.'
              : 'Registra un convenio o servicio editorial prestado a terceros.'}
          </DialogDescription>
        </DialogHeader>

        {isOpen && (
          <ServiceFormFields
            key={service?.id ?? 'new'}
            service={service}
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
