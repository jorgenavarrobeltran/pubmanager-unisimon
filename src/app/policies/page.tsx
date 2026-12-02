'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { FileText, Search, Plus, X, Download, Trash2, FileSpreadsheet, File, User } from 'lucide-react';

interface Policy {
  id: string;
  title: string;
  description: string | null;
  category: string;
  file_url: string;
  file_name: string;
  version: string | null;
  uploaded_by: string | null;
  created_at: string;
  updated_at: string;
}

interface UserProfile {
  id: string;
  full_name: string | null;
  email: string;
}

const CATEGORIES = [
  { value: 'general', label: 'General' },
  { value: 'revistas', label: 'Revistas' },
  { value: 'libros', label: 'Libros' },
  { value: 'administrativo', label: 'Administrativo' },
  { value: 'formatos', label: 'Formatos / Plantillas' },
];

export default function PoliciesPage() {
  const { profile, isReadOnly: checkReadOnly } = useAuth();
  const [policies, setPolicies] = useState<Policy[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterCategory, setFilterCategory] = useState('');

  // Modal
  const [showModal, setShowModal] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('general');
  const [version, setVersion] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  const isReadOnly = checkReadOnly('policies');

  const loadData = async () => {
    setLoading(true);
    const supabase = createClient();
    
    const [pRes, uRes] = await Promise.all([
      supabase.from('policies').select('*').order('created_at', { ascending: false }),
      supabase.from('user_profiles').select('id, full_name, email')
    ]);
    
    setPolicies(pRes.data || []);
    setUsers(uRes.data || []);
    setLoading(false);
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      setFile(e.target.files[0]);
    }
  };

  const openNew = () => {
    setTitle('');
    setDescription('');
    setCategory('general');
    setVersion('');
    setFile(null);
    setShowModal(true);
  };

  const handleSave = async () => {
    if (!title.trim() || !file) return;
    setSaving(true);
    const supabase = createClient();

    try {
      // 1. Upload file
      const fileExt = file.name.split('.').pop();
      const fileName = `${Math.random().toString(36).substring(2, 15)}_${Date.now()}.${fileExt}`;
      const filePath = `policies/${fileName}`;

      const { error: uploadError } = await supabase.storage
        .from('policies_files')
        .upload(filePath, file);

      if (uploadError) throw uploadError;

      // 2. Get public URL
      const { data: publicUrlData } = supabase.storage
        .from('policies_files')
        .getPublicUrl(filePath);

      // 3. Save to DB
      const { error: dbError } = await supabase.from('policies').insert({
        title: title.trim(),
        description: description.trim() || null,
        category,
        file_url: publicUrlData.publicUrl,
        file_name: file.name,
        version: version.trim() || null,
        uploaded_by: profile?.id
      });

      if (dbError) throw dbError;

      setShowModal(false);
      loadData();
    } catch (err: any) {
      alert('Error al guardar: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (policy: Policy) => {
    if (!confirm(`¿Eliminar permanentemente "${policy.title}"?`)) return;
    
    const supabase = createClient();
    
    // Attempt to delete file from storage (extract path from URL)
    try {
      const pathMatch = policy.file_url.match(/policies_files\/(.*)$/);
      if (pathMatch && pathMatch[1]) {
        await supabase.storage.from('policies_files').remove([pathMatch[1]]);
      }
    } catch (e) {
      console.error('Error deleting file', e);
    }

    // Delete from DB
    await supabase.from('policies').delete().eq('id', policy.id);
    loadData();
  };

  const getFileIcon = (fileName: string) => {
    const ext = fileName.split('.').pop()?.toLowerCase();
    if (ext === 'pdf') return <FileText size={24} color="#E53935" />;
    if (['doc', 'docx'].includes(ext || '')) return <FileText size={24} color="#1E88E5" />;
    if (['xls', 'xlsx'].includes(ext || '')) return <FileSpreadsheet size={24} color="#43A047" />;
    return <File size={24} color="var(--gray-500)" />;
  };

  const getUploaderName = (id: string | null) => {
    if (!id) return 'Sistema';
    const u = users.find(u => u.id === id);
    return u?.full_name || u?.email || 'Desconocido';
  };

  const filteredPolicies = policies.filter(p => {
    if (filterCategory && p.category !== filterCategory) return false;
    if (search && !p.title.toLowerCase().includes(search.toLowerCase()) && 
        !(p.description || '').toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  if (loading) return (
    <div className="page-container" style={{ display: 'flex', justifyContent: 'center', padding: '100px' }}>
      <div className="spinner" />
    </div>
  );

  const generalCount = filteredPolicies.filter(p => p.category === 'general' || p.category === 'administrativo').length;
  const editorialCount = filteredPolicies.filter(p => p.category === 'revistas' || p.category === 'libros').length;
  const templatesCount = filteredPolicies.filter(p => p.category === 'formatos').length;
  const hasPolicyFilters = Boolean(filterCategory || search.trim());

  return (
    <div className="page-container">
      {/* ─── BANNER HERO INSTITUCIONAL ESMERALDA UNISIMÓN ─── */}
      <div
        style={{
          background: 'linear-gradient(135deg, #04391B 0%, #09843B 48%, #0E7490 100%)',
          borderRadius: '20px',
          padding: '28px 32px',
          color: 'white',
          marginBottom: '22px',
          boxShadow: '0 14px 34px -10px rgba(6, 78, 36, 0.38)',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '24px',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <div style={{ position: 'absolute', right: '-35px', top: '-40px', opacity: 0.09, pointerEvents: 'none' }}>
          <FileText size={265} />
        </div>

        <div style={{ zIndex: 1, maxWidth: '650px' }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              background: 'rgba(255,255,255,0.16)',
              backdropFilter: 'blur(8px)',
              padding: '5px 14px',
              borderRadius: '30px',
              fontSize: '11.5px',
              fontWeight: 700,
              letterSpacing: '0.5px',
              marginBottom: '12px',
              border: '1px solid rgba(255,255,255,0.26)',
            }}
          >
            <FileText size={14} /> GOBERNANZA EDITORIAL Y NORMATIVIDAD · SELLO Y REVISTAS
          </div>
          <h1 style={{ fontSize: '29px', fontWeight: 800, margin: '0 0 8px 0', lineHeight: 1.2, letterSpacing: '-0.4px' }}>
            Políticas, Lineamientos y Documentos Oficiales
          </h1>
          <p style={{ fontSize: '13.5px', color: 'rgba(255,255,255,0.9)', margin: 0, lineHeight: 1.55 }}>
            Repositorio normativo central del Departamento de Publicaciones: políticas editoriales, reglamento del Comité Editorial, lineamientos vigentes de apoyo a la publicación y formatos institucionales.
          </p>
        </div>

        {/* Tarjeta Gobernanza */}
        <div
          style={{
            zIndex: 1,
            background: 'rgba(255, 255, 255, 0.14)',
            backdropFilter: 'blur(12px)',
            border: '1px solid rgba(255, 255, 255, 0.28)',
            borderRadius: '16px',
            padding: '16px 20px',
            minWidth: '300px',
          }}
        >
          <div style={{ fontSize: '10.5px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.8px', color: '#A7F3D0', marginBottom: '6px' }}>
            MARCO NORMATIVO VIGENTE
          </div>
          <div style={{ fontSize: '15px', fontWeight: 800, color: '#FFFFFF' }}>
            Comité y Sello Editorial Unisimón
          </div>
          <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.85)', marginTop: '3px' }}>
            Lineamiento de Publicación 2026 activo
          </div>
          <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.75)', marginTop: '8px', paddingTop: '8px', borderTop: '1px solid rgba(255,255,255,0.18)' }}>
            {policies.length} documentos verificados en nube
          </div>
        </div>
      </div>

      {/* ─── PESTAÑAS SEGMENTADAS POR CATEGORÍA + SUBIR DOCUMENTO ─── */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '14px', marginBottom: '18px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', background: 'var(--gray-100)', padding: '4px', borderRadius: '12px', gap: '4px' }}>
          {[
            { value: '', label: `Todos (${policies.length})` },
            ...CATEGORIES.map(c => ({
              value: c.value,
              label: `${c.label} (${policies.filter(p => p.category === c.value).length})`,
            })),
          ].map((tab) => {
            const active = filterCategory === tab.value;
            return (
              <button
                key={tab.value || 'all'}
                type="button"
                onClick={() => setFilterCategory(tab.value)}
                style={{
                  padding: '8.5px 14px',
                  borderRadius: '9px',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '13px',
                  fontWeight: active ? 700 : 600,
                  background: active ? 'white' : 'transparent',
                  color: active ? '#09843B' : 'var(--gray-600)',
                  boxShadow: active ? '0 2px 8px rgba(0,0,0,0.08)' : 'none',
                  transition: 'all 0.15s ease',
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <div className="search-bar" style={{ minWidth: '240px' }}>
            <Search size={16} className="search-icon" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Buscar documento o lineamiento..."
            />
          </div>
          {!isReadOnly && (
            <button
              type="button"
              onClick={openNew}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '9px 15px',
                borderRadius: '10px',
                border: 'none',
                background: '#09843B',
                color: 'white',
                fontSize: '13px',
                fontWeight: 700,
                cursor: 'pointer',
                boxShadow: '0 4px 12px rgba(9,132,59,0.22)',
              }}
            >
              <Plus size={16} /> Subir Documento
            </button>
          )}
        </div>
      </div>

      {/* ─── FRANJA EJECUTIVA DE 4 KPIs NORMATIVOS ─── */}
      <div
        style={{
          background: 'white',
          borderRadius: '18px',
          border: '1px solid var(--gray-200)',
          padding: '20px 24px',
          marginBottom: '20px',
          boxShadow: '0 4px 20px rgba(0,0,0,0.035)',
        }}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '14px' }}>
          <div style={{ padding: '14px 16px', background: '#F8FAFC', borderRadius: '12px', borderLeft: '4px solid #0F172A' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              {hasPolicyFilters ? 'Documentos Filtrados' : 'Documentos Oficiales'}
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#0F172A', marginTop: '4px', lineHeight: 1.1 }}>
              {filteredPolicies.length}
            </div>
            <div style={{ fontSize: '11.5px', color: '#475569', marginTop: '5px', fontWeight: 600 }}>
              {hasPolicyFilters ? `de ${policies.length} en repositorio` : 'Repositorio institucional activo'}
            </div>
          </div>

          <div style={{ padding: '14px 16px', background: '#F0FDF4', borderRadius: '12px', borderLeft: '4px solid #09843B' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#166534', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              Políticas Generales
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#09843B', marginTop: '4px', lineHeight: 1.1 }}>
              {generalCount}
            </div>
            <div style={{ fontSize: '11.5px', color: '#166534', marginTop: '5px', fontWeight: 600 }}>
              Comité Editorial y lineamientos
            </div>
          </div>

          <div style={{ padding: '14px 16px', background: '#ECFEFF', borderRadius: '12px', borderLeft: '4px solid #0891B2' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#0E7490', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              Libros y Revistas
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#0E7490', marginTop: '4px', lineHeight: 1.1 }}>
              {editorialCount}
            </div>
            <div style={{ fontSize: '11.5px', color: '#155E75', marginTop: '5px', fontWeight: 600 }}>
              Guías específicas Sello y OJS
            </div>
          </div>

          <div style={{ padding: '14px 16px', background: '#EEF2FF', borderRadius: '12px', borderLeft: '4px solid #4F46E5' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#3730A3', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              Formatos y Plantillas
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#4338CA', marginTop: '4px', lineHeight: 1.1 }}>
              {templatesCount}
            </div>
            <div style={{ fontSize: '11.5px', color: '#4338CA', marginTop: '5px', fontWeight: 600 }}>
              Descarga inmediata autorizada
            </div>
          </div>
        </div>
      </div>

      <div>
      {/* Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(285px, 1fr))', gap: '18px' }}>
        {filteredPolicies.map(p => (
          <div
            key={p.id}
            className="card"
            style={{
              display: 'flex',
              flexDirection: 'column',
              padding: '0',
              overflow: 'hidden',
              borderRadius: '16px',
              border: '1px solid var(--gray-200)',
              boxShadow: '0 4px 16px rgba(0,0,0,0.03)',
            }}
          >
            <div style={{ padding: '20px', display: 'flex', gap: '15px', flex: 1 }}>
              <div style={{ 
                width: '48px', height: '48px', borderRadius: '12px', 
                background: '#ECFDF5', border: '1px solid #A7F3D0',
                display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 
              }}>
                {getFileIcon(p.file_name)}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <h4 style={{ margin: '0 0 5px', fontSize: '14.5px', fontWeight: 800, color: '#0F172A' }}>
                  {p.title}
                </h4>
                {p.version && (
                  <span style={{ display: 'inline-block', fontSize: '11px', fontWeight: 700, padding: '2px 8px', background: '#ECFDF5', color: '#065F46', borderRadius: '999px', marginBottom: '6px' }}>
                    Versión {p.version}
                  </span>
                )}
                {p.description && (
                  <p style={{ margin: 0, fontSize: '12px', color: '#64748B', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                    {p.description}
                  </p>
                )}
              </div>
            </div>
            
            <div style={{ padding: '12px 20px', background: '#F8FAFC', borderTop: '1px solid #E2E8F0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontSize: '11.5px', color: '#475569', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '5px' }}>
                <User size={13} color="#09843B" /> {getUploaderName(p.uploaded_by)}
              </div>
              <div style={{ display: 'flex', gap: '4px' }}>
                <a 
                  href={p.file_url} 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="btn btn-ghost btn-icon" 
                  title="Descargar/Ver"
                >
                  <Download size={15} color="#09843B" />
                </a>
                {!isReadOnly && (
                  <button className="btn btn-ghost btn-icon" title="Eliminar" onClick={() => handleDelete(p)}>
                    <Trash2 size={15} color="#E53935" />
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
        {filteredPolicies.length === 0 && (
          <div style={{ gridColumn: '1 / -1', padding: '60px 20px', textAlign: 'center', color: 'var(--gray-500)', background: 'white', borderRadius: '16px', border: '1px solid var(--gray-200)' }}>
            No se encontraron documentos.
          </div>
        )}
      </div>

      {/* Modal */}
      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: '500px' }}>
            <div className="modal-header">
              <h3>Subir Documento</h3>
              <button className="btn btn-ghost btn-icon" onClick={() => setShowModal(false)}><X size={18} /></button>
            </div>
            <div className="modal-body">
              <div className="form-group">
                <label>Título *</label>
                <input value={title} onChange={e => setTitle(e.target.value)} placeholder="Ej. Lineamiento de Publicación" />
              </div>
              <div className="form-group">
                <label>Descripción</label>
                <textarea value={description} onChange={e => setDescription(e.target.value)} rows={2} placeholder="Breve descripción del documento..." />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div className="form-group">
                  <label>Categoría</label>
                  <select value={category} onChange={e => setCategory(e.target.value)}>
                    {CATEGORIES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label>Versión (Opcional)</label>
                  <input value={version} onChange={e => setVersion(e.target.value)} placeholder="Ej. 2026, v1.2" />
                </div>
              </div>
              <div className="form-group">
                <label>Archivo * (PDF, Word, Excel)</label>
                <input 
                  type="file" 
                  accept=".pdf,.doc,.docx,.xls,.xlsx" 
                  onChange={handleFileChange} 
                  style={{ border: '1px dashed var(--gray-300)', padding: '16px', borderRadius: 'var(--radius-md)', width: '100%', background: 'var(--gray-50)' }}
                />
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={() => setShowModal(false)}>Cancelar</button>
              <button className="btn btn-primary" onClick={handleSave} disabled={saving || !title.trim() || !file}>
                {saving ? 'Subiendo...' : 'Guardar Documento'}
              </button>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
