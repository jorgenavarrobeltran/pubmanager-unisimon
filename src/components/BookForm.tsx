'use client';

import { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import Modal from '@/components/Modal';
import { BOOK_TYPES, EDITION_TYPES, BOOK_STAGES, BOOK_STATUSES, PRODUCT_TYPOLOGIES, findTypology } from '@/lib/constants';

const TYPOLOGY_GROUPS = ['Nuevo Conocimiento', 'Divulgación Pública de la Ciencia', 'Formación'] as const;

interface Faculty { id: string; name: string; }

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

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  book?: any;
}

const emptyForm: BookFormData = {
  title: '', subtitle: '', book_type: 'libro_completo', edition_type: 'propio',
  tipo_minciencias: '', subtipo_minciencias: '', requester_name: '', requester_email: '', received_date: '',
  faculty_id: '', isbn_digital: '', isbn_print: '', doi: '', issn: '', repository_url: '',
  editorial: 'Ediciones Universidad Simón Bolívar', current_stage: 'propuesta',
  status: 'en_proceso', year_published: null, page_count: null, print_run: null,
  format: 'digital', project_name: '', research_group_code: '', notes: '',
};

export default function BookForm({ isOpen, onClose, onSaved, book }: Props) {
  const [form, setForm] = useState<BookFormData>(emptyForm);
  const [faculties, setFaculties] = useState<Faculty[]>([]);
  const [docentesOptions, setDocentesOptions] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen || faculties.length > 0) return;
    async function load() {
      const supabase = createClient();
      const [{ data }, docRes] = await Promise.all([
        supabase.from('faculties').select('id, name').order('name'),
        fetch('/api/docentes?compact=1', { cache: 'no-store' }).catch(() => null),
      ]);
      setFaculties(data || []);
      if (docRes && docRes.ok) {
        const dJson = await docRes.json();
        if (Array.isArray(dJson.docentes)) setDocentesOptions(dJson.docentes);
      }
    }
    load();
  }, [isOpen, faculties.length]);

  useEffect(() => {
    if (book) {
      setForm({
        title: book.title || '', subtitle: book.subtitle || '',
        book_type: book.book_type || 'libro_completo', edition_type: book.edition_type || 'propio',
        tipo_minciencias: book.tipo_minciencias || '', subtipo_minciencias: book.subtipo_minciencias || '',
        requester_name: book.requester_name || '', requester_email: book.requester_email || '',
        received_date: book.received_date ? String(book.received_date).slice(0, 10) : '',
        faculty_id: book.faculty_id || '', isbn_digital: book.isbn_digital || '',
        isbn_print: book.isbn_print || '', doi: book.doi || '', issn: book.issn || '',
        repository_url: book.repository_url || '',
        editorial: book.editorial || 'Ediciones Universidad Simón Bolívar',
        current_stage: book.current_stage || 'propuesta', status: book.status || 'en_proceso',
        year_published: book.year_published || null, page_count: book.page_count || null,
        print_run: book.print_run || null, format: book.format || 'digital',
        project_name: book.project_name || '', research_group_code: book.research_group_code || '',
        notes: book.notes || '',
      });
    } else {
      setForm(emptyForm);
    }
  }, [book, isOpen]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    const numFields = ['year_published', 'page_count', 'print_run'];
    setForm(prev => ({ ...prev, [name]: numFields.includes(name) ? (value ? parseInt(value) : null) : value }));
  };

  const typology = findTypology(form.tipo_minciencias, form.subtipo_minciencias, form.book_type);
  const typologyValue = typology ? typology.key : (form.subtipo_minciencias ? '__actual__' : '');

  const handleTypology = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const t = PRODUCT_TYPOLOGIES.find(x => x.key === e.target.value);
    if (!t) {
      if (e.target.value === '') setForm(prev => ({ ...prev, tipo_minciencias: '', subtipo_minciencias: '' }));
      return;
    }
    setForm(prev => ({ ...prev, tipo_minciencias: t.tipo, subtipo_minciencias: t.subtipo, book_type: t.bookType }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) { setError('El título es obligatorio'); return; }
    if (form.requester_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.requester_email.trim())) {
      setError('El correo del solicitante no es válido'); return;
    }
    setSaving(true); setError('');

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

    const result = book
      ? await supabase.from('books').update(payload).eq('id', book.id)
      : await supabase.from('books').insert(payload);

    if (result.error) { setError(result.error.message); setSaving(false); return; }
    setSaving(false); onSaved(); onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={book ? 'Editar Libro' : 'Nuevo Libro'} size="lg"
      footer={<>
        <button className="btn btn-secondary" onClick={onClose}>Cancelar</button>
        <button className="btn btn-primary" onClick={handleSubmit} disabled={saving}>
          {saving ? 'Guardando...' : book ? 'Guardar Cambios' : 'Crear Libro'}
        </button>
      </>}
    >
      {error && <div style={{ background: '#FFEBEE', color: '#C62828', padding: '10px 14px', borderRadius: 'var(--radius-md)', marginBottom: '16px', fontSize: '13px' }}>{error}</div>}

      <form onSubmit={handleSubmit} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
        <div className="form-group" style={{ gridColumn: '1 / -1' }}>
          <label className="form-label">Título *</label>
          <input className="form-input" name="title" value={form.title} onChange={handleChange} placeholder="Título del libro" required />
        </div>

        <div className="form-group" style={{ gridColumn: '1 / -1' }}>
          <label className="form-label">Subtítulo</label>
          <input className="form-input" name="subtitle" value={form.subtitle} onChange={handleChange} placeholder="Subtítulo (opcional)" />
        </div>

        <div className="form-group">
          <label className="form-label">👤 Docente Solicitante (Directorio Maestro)</label>
          <input
            className="form-input"
            name="requester_name"
            list="docentes-master-books"
            value={form.requester_name}
            onChange={(e) => {
              const val = e.target.value;
              const hit = docentesOptions.find((d: any) => d.name === val);
              const matchedFac = hit?.faculty
                ? faculties.find(f => f.name.toLowerCase().includes(hit.faculty.toLowerCase()) || hit.faculty.toLowerCase().includes(f.name.toLowerCase()))
                : null;
              setForm(prev => ({
                ...prev,
                requester_name: val,
                requester_email: hit?.email || prev.requester_email,
                faculty_id: matchedFac?.id || prev.faculty_id,
                research_group_code: hit?.groupCode || prev.research_group_code,
              }));
            }}
            placeholder="Escribe nombre o cédula del docente Unisimón..."
          />
          <datalist id="docentes-master-books">
            {docentesOptions.map((d: any) => (
              <option key={d.id} value={d.name} label={`CC ${d.docId || 'S/D'} • ${d.faculty || ''}`} />
            ))}
          </datalist>
        </div>

        <div className="form-group">
          <label className="form-label">✉️ Correo del solicitante</label>
          <input className="form-input" name="requester_email" type="email" value={form.requester_email} onChange={handleChange} placeholder="correo@unisimon.edu.co" />
        </div>

        <div className="form-group">
          <label className="form-label">📅 Fecha de solicitud</label>
          <input className="form-input" name="received_date" type="date" value={form.received_date} onChange={handleChange} />
        </div>
        <div />

        <div className="form-group" style={{ gridColumn: '1 / -1' }}>
          <label className="form-label">Tipología del producto (Minciencias)</label>
          <select className="form-select" value={typologyValue} onChange={handleTypology}>
            <option value="">— Seleccione la tipología —</option>
            {TYPOLOGY_GROUPS.map(g => (
              <optgroup key={g} label={g}>
                {PRODUCT_TYPOLOGIES.filter(t => t.group === g).map(t => (
                  <option key={t.key} value={t.key}>{t.label} ({t.code}){t.maxPages ? ` · máx. ${t.maxPages} pág.` : ''}</option>
                ))}
              </optgroup>
            ))}
            {typologyValue === '__actual__' && (
              <option value="__actual__">Valor actual: {form.tipo_minciencias || '—'} / {form.subtipo_minciencias}</option>
            )}
          </select>
          {typology && (
            <div style={{ marginTop: '8px', padding: '10px 12px', background: typology.group === 'Nuevo Conocimiento' ? '#E8F5E9' : '#E3F2FD', borderRadius: 'var(--radius-md)', fontSize: '12px', lineHeight: 1.5 }}>
              <div style={{ fontWeight: 600, marginBottom: '2px' }}>{typology.group} · {typology.code} · {typology.ref}</div>
              <div><strong>Requisitos:</strong> {typology.requisitos}</div>
              {!!typology.maxPages && !!form.page_count && form.page_count > typology.maxPages && (
                <div style={{ color: '#C62828', marginTop: '4px' }}>⚠️ Supera el máximo de {typology.maxPages} páginas para esta tipología.</div>
              )}
            </div>
          )}
        </div>

        <div className="form-group">
          <label className="form-label">Tipo de libro</label>
          <select className="form-select" name="book_type" value={form.book_type} onChange={handleChange}>
            {BOOK_TYPES.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
          </select>
        </div>

        <div className="form-group">
          <label className="form-label">Tipo de edición</label>
          <select className="form-select" name="edition_type" value={form.edition_type} onChange={handleChange}>
            {EDITION_TYPES.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
          </select>
        </div>

        <div className="form-group">
          <label className="form-label">Facultad</label>
          <select className="form-select" name="faculty_id" value={form.faculty_id} onChange={handleChange}>
            <option value="">— Sin asignar —</option>
            {faculties.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        </div>

        <div className="form-group">
          <label className="form-label">Editorial</label>
          <input className="form-input" name="editorial" value={form.editorial} onChange={handleChange} />
        </div>

        <div className="form-group">
          <label className="form-label">ISBN Digital</label>
          <input className="form-input" name="isbn_digital" value={form.isbn_digital} onChange={handleChange} placeholder="978-..." />
        </div>

        <div className="form-group">
          <label className="form-label">ISBN Impreso</label>
          <input className="form-input" name="isbn_print" value={form.isbn_print} onChange={handleChange} placeholder="978-..." />
        </div>

        <div className="form-group">
          <label className="form-label">DOI</label>
          <input className="form-input" name="doi" value={form.doi} onChange={handleChange} placeholder="10.17081/..." />
        </div>

        <div className="form-group">
          <label className="form-label">ISSN (si aplica)</label>
          <input className="form-input" name="issn" value={form.issn} onChange={handleChange} />
        </div>

        <div className="form-group" style={{ gridColumn: '1 / -1' }}>
          <label className="form-label">🔗 Enlace Repositorio / Bonga</label>
          <input className="form-input" name="repository_url" value={form.repository_url} onChange={handleChange} placeholder="https://bonga.unisimon.edu.co/handle/..." />
        </div>

        <div className="form-group">
          <label className="form-label">Etapa actual</label>
          <select className="form-select" name="current_stage" value={form.current_stage} onChange={handleChange}>
            {BOOK_STAGES.map(s => <option key={s.key} value={s.key}>{s.icon} {s.label}</option>)}
          </select>
        </div>

        <div className="form-group">
          <label className="form-label">Estado</label>
          <select className="form-select" name="status" value={form.status} onChange={handleChange}>
            {BOOK_STATUSES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
        </div>

        <div className="form-group">
          <label className="form-label">Año publicación</label>
          <input className="form-input" name="year_published" type="number" value={form.year_published ?? ''} onChange={handleChange} placeholder="2026" />
        </div>

        <div className="form-group">
          <label className="form-label">Formato</label>
          <select className="form-select" name="format" value={form.format} onChange={handleChange}>
            <option value="digital">Digital</option>
            <option value="impreso">Impreso</option>
            <option value="ambos">Digital + Impreso</option>
          </select>
        </div>

        <div className="form-group">
          <label className="form-label">Páginas</label>
          <input className="form-input" name="page_count" type="number" value={form.page_count ?? ''} onChange={handleChange} />
        </div>

        <div className="form-group">
          <label className="form-label">Tiraje</label>
          <input className="form-input" name="print_run" type="number" value={form.print_run ?? ''} onChange={handleChange} />
        </div>

        <div className="form-group" style={{ gridColumn: '1 / -1' }}>
          <label className="form-label">Proyecto / Convocatoria</label>
          <input className="form-input" name="project_name" value={form.project_name} onChange={handleChange} placeholder="Nombre del proyecto de investigación" />
        </div>

        <div className="form-group" style={{ gridColumn: '1 / -1' }}>
          <label className="form-label">Notas</label>
          <textarea className="form-textarea" name="notes" value={form.notes} onChange={handleChange} rows={2} />
        </div>
      </form>
    </Modal>
  );
}
