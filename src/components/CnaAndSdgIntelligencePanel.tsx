'use client';

import { useState, useEffect, useCallback } from 'react';
import * as XLSX from 'xlsx';
import { exportReportToWord } from '@/lib/reportWordGenerator';
import { readInstantClientCache, writeInstantClientCache } from '@/lib/clientFastCache';
import { Globe2, GraduationCap, FileText, FileSpreadsheet, RefreshCw, Sparkles, CheckCircle2, ExternalLink } from 'lucide-react';

export default function CnaAndSdgIntelligencePanel() {
  const [windowYears, setWindowYears] = useState<5 | 7>(7);
  const [selectedFaculty, setSelectedFaculty] = useState<string>('ALL');
  const cnaCacheKey = `cna-sdg:${windowYears}:${selectedFaculty}`;
  const [data, setData] = useState<any | null>(() => readInstantClientCache(cnaCacheKey));
  const [loading, setLoading] = useState<boolean>(() => !readInstantClientCache(cnaCacheKey));
  const [syncing, setSyncing] = useState(false);
  const [selectedProgramName, setSelectedProgramName] = useState<string>('');
  const [selectedSdg, setSelectedSdg] = useState<number | null>(3);
  const [exportingWord, setExportingWord] = useState(false);

  const loadData = useCallback(async (forceRefresh = false) => {
    const key = `cna-sdg:${windowYears}:${selectedFaculty}`;
    const cached = !forceRefresh ? readInstantClientCache(key) : null;
    if (cached) {
      setData(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    try {
      const res = await fetch(
        `/api/cna-sdg?window=${windowYears}&faculty=${encodeURIComponent(selectedFaculty)}${forceRefresh ? '&refresh=1' : ''}`,
        { cache: 'no-store' }
      );
      if (res.ok) {
        const json = await res.json();
        writeInstantClientCache(key, json);
        setData(json);
        if (Array.isArray(json.programs) && json.programs.length > 0) {
          setSelectedProgramName((prev) =>
            json.programs.some((p: any) => p.program === prev) ? prev : json.programs[0].program
          );
        }
      }
    } finally {
      setLoading(false);
    }
  }, [windowYears, selectedFaculty]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSyncScopusSdgs = async () => {
    setSyncing(true);
    try {
      const res = await fetch('/api/cna-sdg', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ onlyMissing: true }),
      });
      if (res.ok) {
        await loadData();
      }
    } finally {
      setSyncing(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="card" style={{ padding: '22px', marginBottom: '20px' }}>
        Cargando Radar de los 17 ODS (Scopus / Aurora) y Dossiers de Acreditación CNA por Programa...
      </div>
    );
  }

  if (!data || data.error) return null;

  const prov = data.provenanceSummary || {};
  const sdgSummary: any[] = data.sdgSummary || [];
  const programs: any[] = data.programs || [];
  const activeProgram = programs.find((p) => p.program === selectedProgramName) || programs[0] || null;
  const activeSdgObj = sdgSummary.find((s) => s.sdg === selectedSdg) || null;

  const handleExportProgramWord = async () => {
    if (!activeProgram) return;
    setExportingWord(true);
    try {
      const topSdgLine =
        activeProgram.topSdgs.length > 0
          ? activeProgram.topSdgs.map((s: any) => `${s.code} (${s.title}: ${s.count} productos)`).join(', ')
          : 'En proceso de clasificación temática';

      const artLines = activeProgram.articles.slice(0, 80).map(
        (a: any, idx: number) =>
          `| ${idx + 1} | ${a.year} | ${String(a.title).replace(/\|/g, '/')} | ${a.author} | ${a.journal} | ${a.quartile} | ${a.citations} | ${a.sdgs.map((g: number) => `ODS ${g}`).join(', ') || 'N/D'} | ${a.sdgSource === 'SCOPUS_AURORA_DOI' ? 'Scopus/Aurora DOI' : a.sdgSource === 'SCOPUS_ABSTRACT_ELS' ? 'Abstract Scopus' : 'Editorial'} |`
      );

      const bookLines = activeProgram.books.slice(0, 50).map(
        (b: any, idx: number) =>
          `| ${idx + 1} | ${b.year || 'S/F'} | ${String(b.title).replace(/\|/g, '/')} | ${String(b.authors).replace(/\|/g, ';')} | ${b.isbn} | ${b.minciencias4of4 ? 'Cumple 4/4' : 'En curaduría'} | ${b.sdgs.map((g: number) => `ODS ${g}`).join(', ') || 'N/D'} |`
      );

      const md = [
        `# Dossier Oficial de Producción Científica, Creación Editorial e Impacto ODS`,
        `## Programa Académico: ${activeProgram.program}`,
        `**Unidad Académica Oficial:** ${activeProgram.faculty}`,
        `**Ventana de Evaluación CNA / Registro Calificado:** ${data.periodLabel} (${windowYears} años)`,
        `**Fecha de corte certificada en PubManager 360°:** ${new Date().toLocaleDateString('es-CO')}`,
        ``,
        `## 1. Síntesis Ejecutiva para Autoevaluación CNA (Factor Investigación e Impacto Social)`,
        `Durante la ventana de observación **${data.periodLabel}**, el programa académico de **${activeProgram.program}** adscrito a **${activeProgram.faculty}** registra un total consolidado de **${activeProgram.totalOutputs} productos de nuevo conocimiento y divulgación científica**, integrados por **${activeProgram.articlesCount} artículos científicos** (${activeProgram.scopusIndexedCount} indexados en Elsevier Scopus) y **${activeProgram.booksCount} libros/capítulos con sello editorial universitario**.`,
        ``,
        `| Indicador Estratégico CNA / MEN | Valor Certificado (${data.periodLabel}) |`,
        `| --- | --- |`,
        `| Docentes investigadores vinculados al programa | **${activeProgram.researchersCount}** (${activeProgram.categorizedBreakdown.senior} Senior · ${activeProgram.categorizedBreakdown.asociado} Asociados · ${activeProgram.categorizedBreakdown.junior} Junior) |`,
        `| Artículos científicos financiados / trazados | **${activeProgram.articlesCount}** (${activeProgram.scopusIndexedCount} verificados en Scopus) |`,
        `| Proporción de alto impacto internacional (Cuartiles Q1 + Q2) | **${activeProgram.q1q2Count} artículos (${activeProgram.q1q2Pct}%)** |`,
        `| Impacto citacional acumulado en Scopus | **${activeProgram.totalCitations} citaciones** |`,
        `| Libros y capítulos con Sello Editorial Unisimón | **${activeProgram.booksCount}** (${activeProgram.booksMinciencias4of4Count} con blindaje completo 4/4 Minciencias) |`,
        `| Productos en coautoría formativa con estudiantes / semilleros | **${activeProgram.studentCoauthoredCount} manuscritos trazados** |`,
        `| Principales Objetivos de Desarrollo Sostenible (Agenda 2030) | ${topSdgLine} |`,
        ``,
        `## 2. Trazabilidad Metodológica de los ODS (THE Impact Rankings & Scopus)`,
        `Las etiquetas de **Objetivos de Desarrollo Sostenible (ODS 1–17)** reportadas en este dossier priorizan la clasificación multi-etiqueta oficial asignada por DOI/Scopus mediante el modelo **Aurora / Elsevier SDG Classifier (UN Metadata)** sobre cada publicación indexada, complementada con los resúmenes de **Elsevier Scopus** y la taxonomía editorial **Thema / Dewey** para libros de investigación.`,
        ``,
        `## 3. Relación Nominal de Artículos Científicos del Programa (${activeProgram.articlesCount})`,
        artLines.length > 0
          ? [
              `| # | Año | Título del Artículo | Investigador Principal | Revista | Cuartil | Citas | ODS Asignados | Fuente ODS |`,
              `| --- | --- | --- | --- | --- | --- | --- | --- | --- |`,
              ...artLines,
            ].join('\n')
          : `_No se registran artículos en la ventana seleccionada._`,
        ``,
        `## 4. Relación Nominal de Libros y Capítulos con Sello Editorial (${activeProgram.booksCount})`,
        bookLines.length > 0
          ? [
              `| # | Año | Título de la Obra | Autores | ISBN | Blindaje Minciencias | ODS |`,
              `| --- | --- | --- | --- | --- | --- | --- |`,
              ...bookLines,
            ].join('\n')
          : `_No se registran libros asociados directamente al programa en la ventana seleccionada._`,
      ].join('\n');

      await exportReportToWord({
        title: `Dossier Acreditación CNA — ${activeProgram.program}`,
        period: `Ventana ${data.periodLabel} (${windowYears} años)`,
        reportMarkdown: md,
        fileName: `Dossier_CNA_${activeProgram.program.replace(/[^a-zA-Z0-9]+/g, '_')}_${data.periodLabel}.docx`,
      });
    } finally {
      setExportingWord(false);
    }
  };

  const handleExportMasterExcel = () => {
    const wb = XLSX.utils.book_new();

    // Hoja 1: Matriz 17 ODS Institucional
    const sdgRows = sdgSummary.map((s) => ({
      Codigo_ODS: s.code,
      Objetivo_Agenda_2030: s.fullTitle,
      Total_Productos: s.totalOutputs,
      Articulos_Totales: s.articlesCount,
      Articulos_Verificados_Scopus_DOI: s.scopusVerifiedArticlesCount,
      Articulos_Q1_Q2: s.q1q2Count,
      Libros_Sello_Unisimon: s.booksCount,
      Citaciones_Scopus: s.citations,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sdgRows), 'Matriz 17 ODS');

    // Hoja 2: Comparativo Programas CNA
    const progRows = programs.map((p) => ({
      Programa_Academico: p.program,
      Facultad_Oficial: p.faculty,
      Ventana_CNA: data.periodLabel,
      Docentes_Programa: p.researchersCount,
      Senior: p.categorizedBreakdown.senior,
      Asociados: p.categorizedBreakdown.asociado,
      Junior: p.categorizedBreakdown.junior,
      Total_Productos: p.totalOutputs,
      Articulos_APC_Scopus: p.articlesCount,
      Articulos_Q1_Q2: p.q1q2Count,
      Porcentaje_Q1_Q2: `${p.q1q2Pct}%`,
      Citaciones_Scopus: p.totalCitations,
      Libros_Sello: p.booksCount,
      Libros_4_de_4_Minciencias: p.booksMinciencias4of4Count,
      Coautoria_Estudiantes: p.studentCoauthoredCount,
      Top_ODS: p.topSdgs.map((t: any) => `${t.code} (${t.count})`).join('; '),
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(progRows), 'Programas CNA');

    // Hoja 3 & 4: Detalle del Programa Activo
    if (activeProgram) {
      const pArts = activeProgram.articles.map((a: any) => ({
        Anio: a.year,
        Programa: activeProgram.program,
        Facultad: activeProgram.faculty,
        Titulo_Articulo: a.title,
        Investigador: a.author,
        Revista: a.journal,
        Cuartil: a.quartile,
        En_Scopus: a.inScopus ? 'SÍ' : 'NO',
        EID_Scopus: a.eid || '',
        DOI: a.doi || '',
        Citaciones: a.citations,
        ODS_Multiples: a.sdgs.map((g: number) => `ODS ${g}`).join(', '),
        Fuente_Clasificacion_ODS: a.sdgSource,
      }));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(pArts.length ? pArts : [{ Info: 'Sin artículos' }]), 'Articulos Programa');

      const pBooks = activeProgram.books.map((b: any) => ({
        Anio: b.year || '',
        Codigo: b.code,
        Titulo_Libro: b.title,
        Autores: b.authors,
        ISBN: b.isbn,
        DOI: b.doi || '',
        Blindaje_4_de_4_Minciencias: b.minciencias4of4 ? 'SÍ' : 'PENDIENTE',
        ODS: b.sdgs.map((g: number) => `ODS ${g}`).join(', '),
      }));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(pBooks.length ? pBooks : [{ Info: 'Sin libros' }]), 'Libros Programa');
    }

    const safeProg = activeProgram ? activeProgram.program.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 28) : 'Institucional';
    XLSX.writeFile(wb, `Dossier_CNA_17_ODS_${safeProg}_${data.periodLabel}.xlsx`);
  };

  return (
    <div
      className="card"
      style={{
        padding: '24px 26px',
        marginBottom: '22px',
        borderTop: '4px solid #0284C7',
        background: 'linear-gradient(180deg, #FFFFFF 0%, #F8FAFC 100%)',
      }}
    >
      {/* HEADER & FILTERS */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px', flexWrap: 'wrap', marginBottom: '16px' }}>
        <div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '3px 10px', borderRadius: '999px', background: '#E0F2FE', color: '#0369A1', fontSize: '11px', fontWeight: 800, marginBottom: '6px' }}>
            <Globe2 size={13} /> AGENDA 2030 (THE IMPACT RANKINGS) · ACREDITACIÓN CNA / REGISTRO CALIFICADO
          </div>
          <h3 style={{ margin: 0, fontSize: '19px', fontWeight: 900, color: '#0F172A' }}>
            Radar Institucional de los 17 ODS (Scopus / Aurora) y Dossier CNA por Programa Académico
          </h3>
          <p style={{ margin: '4px 0 0', fontSize: '12.5px', color: '#475569' }}>
            Prioriza las etiquetas multi-ODS oficiales asignadas por DOI/Scopus (<strong>{prov.scopusAuroraDoiVerified || 0}</strong> vía clasificador Scopus/Aurora + <strong>{prov.scopusElsevierAbstractVerified || 0}</strong> vía Abstract Scopus; <strong>{prov.multiSdgArticlesCount || 0}</strong> artículos multi-ODS) más <strong>{prov.totalBooksEvaluated || 0}</strong> libros evaluados.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <select
            value={windowYears}
            onChange={(e) => setWindowYears(Number(e.target.value) === 5 ? 5 : 7)}
            style={{ padding: '8px 12px', borderRadius: '9px', border: '1px solid #CBD5E1', fontSize: '12.5px', fontWeight: 800, background: 'white' }}
          >
            <option value={5}>Ventana CNA: 5 años</option>
            <option value={7}>Ventana CNA: 7 años ({data.periodLabel})</option>
          </select>

          <select
            value={selectedFaculty}
            onChange={(e) => setSelectedFaculty(e.target.value)}
            style={{ padding: '8px 12px', borderRadius: '9px', border: '1px solid #CBD5E1', fontSize: '12.5px', fontWeight: 700, background: 'white', maxWidth: '250px' }}
          >
            <option value="ALL">Todas las Facultades (6 unidades)</option>
            {(data.faculties || []).map((f: string) => (
              <option key={f} value={f}>{f}</option>
            ))}
          </select>

          {data.canSyncSdgs && (
            <button
              onClick={handleSyncScopusSdgs}
              disabled={syncing}
              title="Sincronizar etiquetas ODS oficiales para nuevos DOIs o EIDs en Scopus"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 13px',
                borderRadius: '9px',
                border: '1px solid #BAE6FD',
                background: '#F0F9FF',
                color: '#0369A1',
                fontSize: '12px',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              <RefreshCw size={13} className={syncing ? 'spin' : ''} />
              {syncing ? 'Sincronizando DOI/Scopus...' : 'Sincronizar ODS Scopus'}
            </button>
          )}
        </div>
      </div>

      {/* 17 UN SDGs INTERACTIVE MATRIX */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(152px, 1fr))', gap: '8px', marginBottom: '16px' }}>
        {sdgSummary.map((s) => {
          const isSelected = selectedSdg === s.sdg;
          return (
            <button
              key={s.sdg}
              onClick={() => setSelectedSdg(isSelected ? null : s.sdg)}
              style={{
                textAlign: 'left',
                padding: '10px 11px',
                borderRadius: '11px',
                border: isSelected ? `2px solid ${s.color}` : '1px solid #E2E8F0',
                background: isSelected ? `${s.color}12` : 'white',
                cursor: 'pointer',
                transition: 'all 0.12s ease',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                <span style={{ fontSize: '10.5px', fontWeight: 900, padding: '2px 7px', borderRadius: '6px', background: s.color, color: 'white' }}>
                  {s.code}
                </span>
                <span style={{ fontSize: '16px', fontWeight: 900, color: '#0F172A' }}>{s.totalOutputs}</span>
              </div>
              <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#1E293B', lineHeight: 1.25, minHeight: '28px' }}>
                {s.shortTitle}
              </div>
              <div style={{ fontSize: '10.5px', color: '#64748B', marginTop: '4px', fontWeight: 600 }}>
                {s.articlesCount} art. ({s.scopusVerifiedArticlesCount} DOI) · {s.booksCount} lib.
              </div>
            </button>
          );
        })}
      </div>

      {/* SELECTED SDG DRILLDOWN */}
      {activeSdgObj && (
        <div style={{ padding: '12px 16px', borderRadius: '12px', background: 'white', border: `1.5px solid ${activeSdgObj.color}55`, marginBottom: '18px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '8px' }}>
            <div style={{ fontSize: '13px', fontWeight: 900, color: '#0F172A' }}>
              <span style={{ color: activeSdgObj.color }}>{activeSdgObj.fullTitle}</span> — {activeSdgObj.articlesCount} artículos ({activeSdgObj.q1q2Count} Q1/Q2 · {activeSdgObj.citations} citas Scopus) y {activeSdgObj.booksCount} libros
            </div>
            <span style={{ fontSize: '11px', color: '#64748B', fontWeight: 700 }}>
              Ejemplos trazados en Unisimón ({data.periodLabel})
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '8px' }}>
            {(activeSdgObj.topExamples || []).map((ex: any, idx: number) => (
              <div key={idx} style={{ padding: '8px 10px', borderRadius: '8px', background: '#F8FAFC', border: '1px solid #E2E8F0', fontSize: '11.5px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '6px', marginBottom: '2px' }}>
                  <span style={{ fontWeight: 800, color: ex.kind === 'ARTICULO' ? '#0369A1' : '#047857' }}>
                    {ex.kind === 'ARTICULO' ? '📄 Artículo' : '📚 Libro'} ({ex.year || 'S/F'})
                  </span>
                  <span style={{ fontSize: '10px', fontWeight: 700, color: '#6D28D9' }}>
                    {ex.source === 'SCOPUS_AURORA_DOI' ? '✓ Scopus/Aurora DOI' : ex.source === 'SCOPUS_ABSTRACT_ELS' ? '✓ Abstract Scopus' : '✓ Editorial'}
                  </span>
                </div>
                <div style={{ fontWeight: 700, color: '#1E293B', lineHeight: 1.3 }}>
                  {String(ex.title).slice(0, 95)}{String(ex.title).length > 95 ? '…' : ''}
                </div>
                <div style={{ color: '#64748B', marginTop: '2px', display: 'flex', justifyContent: 'space-between' }}>
                  <span>{ex.program}</span>
                  {ex.doi && (
                    <a href={`https://doi.org/${ex.doi.replace(/^https?:\/\/doi\.org\//i, '')}`} target="_blank" rel="noreferrer" style={{ color: '#0284C7', fontWeight: 700 }}>
                      DOI <ExternalLink size={10} style={{ display: 'inline' }} />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* CNA ACCREDITATION DOSSIER BY ACADEMIC PROGRAM */}
      <div style={{ padding: '18px 20px', borderRadius: '14px', background: 'linear-gradient(135deg, #F0FDF4 0%, #EFF6FF 100%)', border: '1px solid #BFDBFE' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '14px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '7px', fontSize: '15px', fontWeight: 900, color: '#0F172A' }}>
              <GraduationCap size={18} color="#065F46" />
              Generador en 1 Clic de Dossier CNA / Registro Calificado por Programa Académico
            </div>
            <div style={{ fontSize: '12px', color: '#475569', marginTop: '2px' }}>
              Selecciona cualquier programa de pregrado o posgrado para descargar su paquete probatorio de producción científica, cuartiles, libros Minciencias e impacto ODS.
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            <select
              value={selectedProgramName}
              onChange={(e) => setSelectedProgramName(e.target.value)}
              style={{ padding: '9px 13px', borderRadius: '10px', border: '1.5px solid #059669', fontSize: '13px', fontWeight: 800, background: 'white', minWidth: '250px' }}
            >
              {programs.map((p) => (
                <option key={p.program} value={p.program}>
                  {p.program} ({p.totalOutputs} prod. · {p.faculty})
                </option>
              ))}
            </select>

            <button
              onClick={handleExportProgramWord}
              disabled={!activeProgram || exportingWord}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '9px 14px',
                borderRadius: '10px',
                border: 'none',
                background: '#065F46',
                color: 'white',
                fontWeight: 800,
                fontSize: '12.5px',
                cursor: 'pointer',
              }}
            >
              <FileText size={15} />
              {exportingWord ? 'Generando Word...' : 'Descargar Dossier CNA (.docx)'}
            </button>

            <button
              onClick={handleExportMasterExcel}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '9px 14px',
                borderRadius: '10px',
                border: '1px solid #0284C7',
                background: 'white',
                color: '#0369A1',
                fontWeight: 800,
                fontSize: '12.5px',
                cursor: 'pointer',
              }}
            >
              <FileSpreadsheet size={15} />
              Excel Maestro CNA & 17 ODS (.xlsx)
            </button>
          </div>
        </div>

        {activeProgram && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))', gap: '10px' }}>
            <div style={{ padding: '11px 13px', borderRadius: '10px', background: 'white', border: '1px solid #E2E8F0' }}>
              <div style={{ fontSize: '10.5px', fontWeight: 800, color: '#64748B', textTransform: 'uppercase' }}>Docentes Programa</div>
              <div style={{ fontSize: '20px', fontWeight: 900, color: '#0F172A' }}>{activeProgram.researchersCount}</div>
              <div style={{ fontSize: '11px', color: '#059669', fontWeight: 700 }}>
                {activeProgram.categorizedBreakdown.senior} IS · {activeProgram.categorizedBreakdown.asociado} IA · {activeProgram.categorizedBreakdown.junior} IJ
              </div>
            </div>

            <div style={{ padding: '11px 13px', borderRadius: '10px', background: 'white', border: '1px solid #E2E8F0' }}>
              <div style={{ fontSize: '10.5px', fontWeight: 800, color: '#64748B', textTransform: 'uppercase' }}>Artículos ({data.periodLabel})</div>
              <div style={{ fontSize: '20px', fontWeight: 900, color: '#0369A1' }}>{activeProgram.articlesCount}</div>
              <div style={{ fontSize: '11px', color: '#475569', fontWeight: 700 }}>
                {activeProgram.q1q2Count} Q1/Q2 ({activeProgram.q1q2Pct}%)
              </div>
            </div>

            <div style={{ padding: '11px 13px', borderRadius: '10px', background: 'white', border: '1px solid #E2E8F0' }}>
              <div style={{ fontSize: '10.5px', fontWeight: 800, color: '#64748B', textTransform: 'uppercase' }}>Citaciones Scopus</div>
              <div style={{ fontSize: '20px', fontWeight: 900, color: '#6D28D9' }}>{activeProgram.totalCitations}</div>
              <div style={{ fontSize: '11px', color: '#475569', fontWeight: 700 }}>
                {activeProgram.scopusIndexedCount} indexados Scopus
              </div>
            </div>

            <div style={{ padding: '11px 13px', borderRadius: '10px', background: 'white', border: '1px solid #E2E8F0' }}>
              <div style={{ fontSize: '10.5px', fontWeight: 800, color: '#64748B', textTransform: 'uppercase' }}>Libros Sello USB</div>
              <div style={{ fontSize: '20px', fontWeight: 900, color: '#047857' }}>{activeProgram.booksCount}</div>
              <div style={{ fontSize: '11px', color: '#065F46', fontWeight: 700 }}>
                {activeProgram.booksMinciencias4of4Count} con blindaje 4/4
              </div>
            </div>

            <div style={{ padding: '11px 13px', borderRadius: '10px', background: 'white', border: '1px solid #E2E8F0' }}>
              <div style={{ fontSize: '10.5px', fontWeight: 800, color: '#64748B', textTransform: 'uppercase' }}>Huella ODS del Programa</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '5px' }}>
                {activeProgram.topSdgs.length > 0 ? (
                  activeProgram.topSdgs.slice(0, 4).map((t: any) => (
                    <span key={t.sdg} style={{ fontSize: '10.5px', fontWeight: 800, padding: '2px 6px', borderRadius: '5px', background: t.color, color: 'white' }}>
                      {t.code} ({t.count})
                    </span>
                  ))
                ) : (
                  <span style={{ fontSize: '11px', color: '#94A3B8' }}>Sin productos aún</span>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
