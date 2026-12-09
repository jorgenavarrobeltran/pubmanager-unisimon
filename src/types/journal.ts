export interface Journal {
  id: string; // UUID in Supabase
  name: string;
  type: 'cientifica' | 'academica';
  issn_print: string;
  issn_online: string;
  area: string;
  specialty: string;
  grand_area: string;
  ojs_url: string;
  google_scholar_url: string | null;
  editor_name: string;
  editor_email: string;
  faculty_id: string | null;
  description: string | null;
  h_index: number | null;
  status: string;
  scopus_quartile?: string;
  publindex_category?: string;
  dimensions_source_id?: string | null;
  dimensions_docs_count?: number | null;
  dimensions_citations?: number | null;
  dimensions_fcr_avg?: number | null;
  dimensions_altmetric_sum?: number | null;
  dimensions_altmetric_docs?: number | null;
  dimensions_metrics?: {
    sourceId?: string | null;
    officialTitle?: string | null;
    yearlySeries?: Array<{ year: number; docs: number; citations: number }>;
    topCitedArticles?: Array<{
      id: string;
      doi: string | null;
      title: string;
      year: number | null;
      citations: number;
      fcr: number | null;
      altmetric: number;
    }>;
    topAltmetricArticles?: Array<{
      id: string;
      doi: string | null;
      title: string;
      year: number | null;
      citations: number;
      fcr: number | null;
      altmetric: number;
    }>;
    sdgBreakdown?: Array<{ id: string; name: string; count: number }>;
  } | null;
  dimensions_synced_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface JournalContextType {
  searchTerm: string;
  setSearchTerm: (term: string) => void;
}
