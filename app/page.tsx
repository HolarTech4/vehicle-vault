'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  XCircle,
  FileText,
  Plus,
  RefreshCw,
  Car,
  X,
  WifiOff,
  Trash2,
  Upload,
} from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase';

type DocStatus = 'valid' | 'expiring' | 'expired';

interface VehicleDoc {
  id: string;
  title: string;
  issuer: string;
  expiryDate: string; // YYYY-MM-DD
  fileUrl?: string;
  fileName?: string;
  fileType?: string;
  storagePath?: string;
}

const DEFAULT_DOCS: VehicleDoc[] = [
  {
    id: 'default-1',
    title: 'Vehicle License',
    issuer: 'Lagos State (AutoReg)',
    expiryDate: '2027-08-14',
  },
  {
    id: 'default-2',
    title: 'Third-Party Insurance',
    issuer: 'NIID Verified',
    expiryDate: '2027-01-10',
  },
  {
    id: 'default-3',
    title: 'Roadworthiness Certificate',
    issuer: 'VIS Lagos',
    expiryDate: '2026-11-20',
  },
];

function getDaysLeft(expiryDate: string, nowMs: number): number {
  const today = new Date(nowMs);
  today.setHours(0, 0, 0, 0);
  const exp = new Date(`${expiryDate}T00:00:00`);
  return Math.ceil((exp.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function getStatus(expiryDate: string, nowMs: number): DocStatus {
  const days = getDaysLeft(expiryDate, nowMs);
  if (days < 0) return 'expired';
  if (days <= 30) return 'expiring';
  return 'valid';
}

function extractStoragePath(fileUrl?: string): string | undefined {
  if (!fileUrl) return undefined;
  const marker = '/object/public/vehicle-docs/';
  const idx = fileUrl.indexOf(marker);
  if (idx === -1) return undefined;
  return decodeURIComponent(fileUrl.slice(idx + marker.length));
}

export default function Home() {
  const [docs, setDocs] = useState<VehicleDoc[]>(DEFAULT_DOCS);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [checkpointMode, setCheckpointMode] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<VehicleDoc | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [newTitle, setNewTitle] = useState('');
  const [newIssuer, setNewIssuer] = useState('');
  const [newExpiry, setNewExpiry] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  }, []);

  const loadDocuments = useCallback(async () => {
    setIsLoading(true);
    try {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('documents')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;

      if (data && data.length > 0) {
        const mapped: VehicleDoc[] = data.map((row: Record<string, any>) => ({
          id: row.id,
          title: row.title,
          issuer: row.issuer || 'Uploaded Paper',
          expiryDate: row.expiry_date,
          fileUrl: row.file_url || undefined,
          fileName: row.file_name || undefined,
          fileType: row.file_type || undefined,
          storagePath: extractStoragePath(row.file_url),
        }));
        setDocs(mapped);
        try {
          localStorage.setItem('autovault_docs_cache_v1', JSON.stringify(mapped));
        } catch {
          // Ignore cache errors
        }
      } else {
        try {
          const cached = localStorage.getItem('autovault_docs_cache_v1');
          if (cached) {
            const parsed = JSON.parse(cached);
            if (Array.isArray(parsed) && parsed.length > 0) {
              setDocs(parsed);
              return;
            }
          }
        } catch {
          // Ignore
        }
        setDocs(DEFAULT_DOCS);
      }
    } catch {
      try {
        const cached = localStorage.getItem('autovault_docs_cache_v1');
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setDocs(parsed);
            showToast('Offline mode: showing cached documents.');
            return;
          }
        }
      } catch {
        // Ignore
      }
      showToast('Could not reach cloud sync. Showing defaults.');
    } finally {
      setIsLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    setNowMs(Date.now());
    loadDocuments();
  }, [loadDocuments]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      setFormError('File is too large. Please pick a photo or PDF under 5 MB.');
      return;
    }

    setFormError(null);
    setSelectedFile(file);
  };

  const handleAddDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newExpiry) {
      setFormError('Please enter a document name and expiry date.');
      return;
    }

    setIsSaving(true);
    setFormError(null);

    try {
      const supabase = getSupabaseClient();
      let uploadedUrl: string | null = null;
      let uploadedName: string | null = null;
      let uploadedType: string | null = null;
      let storagePath: string | undefined;

      if (selectedFile) {
        const safeName = selectedFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        storagePath = `${Date.now()}-${safeName}`;

        const { error: uploadError } = await supabase.storage
          .from('vehicle-docs')
          .upload(storagePath, selectedFile, {
            cacheControl: '3600',
            upsert: false,
          });

        if (uploadError) throw uploadError;

        const { data: publicUrlData } = supabase.storage
          .from('vehicle-docs')
          .getPublicUrl(storagePath);

        uploadedUrl = publicUrlData.publicUrl;
        uploadedName = selectedFile.name;
        uploadedType = selectedFile.type || 'application/octet-stream';
      }

      const { data: inserted, error: insertError } = await supabase
        .from('documents')
        .insert({
          title: newTitle.trim(),
          issuer: newIssuer.trim() || 'Uploaded Paper',
          expiry_date: newExpiry,
          file_url: uploadedUrl,
          file_name: uploadedName,
          file_type: uploadedType,
        })
        .select()
        .single();

      if (insertError) throw insertError;

      const created: VehicleDoc = {
        id: inserted.id,
        title: inserted.title,
        issuer: inserted.issuer || 'Uploaded Paper',
        expiryDate: inserted.expiry_date,
        fileUrl: inserted.file_url || undefined,
        fileName: inserted.file_name || undefined,
        fileType: inserted.file_type || undefined,
        storagePath,
      };

      const nextDocs = [created, ...docs.filter((d) => !d.id.startsWith('default-'))];
      setDocs(nextDocs);
      try {
        localStorage.setItem('autovault_docs_cache_v1', JSON.stringify(nextDocs));
      } catch {
        // Ignore
      }

      setShowAddModal(false);
      setNewTitle('');
      setNewIssuer('');
      setNewExpiry('');
      setSelectedFile(null);
      showToast(`${created.title} synced to cloud!`);
    } catch (err: any) {
  const msg =
    err?.message ||
    err?.error_description ||
    (typeof err === 'object' ? JSON.stringify(err) : String(err));
  setFormError(msg || 'Failed to save document.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteDoc = async (doc: VehicleDoc) => {
    try {
      if (!doc.id.startsWith('default-')) {
        const supabase = getSupabaseClient();
        const { error: dbError } = await supabase.from('documents').delete().eq('id', doc.id);
        if (dbError) throw dbError;

        const pathToRemove = doc.storagePath || extractStoragePath(doc.fileUrl);
        if (pathToRemove) {
          await supabase.storage.from('vehicle-docs').remove([pathToRemove]);
        }
      }

      const updated = docs.filter((d) => d.id !== doc.id);
      setDocs(updated);
      try {
        localStorage.setItem('autovault_docs_cache_v1', JSON.stringify(updated));
      } catch {
        // Ignore
      }

      if (previewDoc?.id === doc.id) setPreviewDoc(null);
      showToast(`Removed ${doc.title}.`);
    } catch {
      showToast(`Could not delete ${doc.title} from cloud.`);
    }
  };

  const validCount =
    nowMs === null ? 0 : docs.filter((d) => getStatus(d.expiryDate, nowMs) === 'valid').length;
  const expiringCount =
    nowMs === null ? 0 : docs.filter((d) => getStatus(d.expiryDate, nowMs) === 'expiring').length;
  const expiredCount =
    nowMs === null ? 0 : docs.filter((d) => getStatus(d.expiryDate, nowMs) === 'expired').length;

  return (
    <main
      className={`min-h-screen transition-colors ${
        checkpointMode ? 'bg-black text-white' : 'bg-slate-50 text-slate-900'
      }`}
    >
      <div className="mx-auto max-w-md px-4 pb-24 pt-6">
        <header className="mb-5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-7 w-7 text-emerald-500" />
            <h1 className="text-xl font-bold tracking-tight">AutoVault</h1>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={loadDocuments}
              aria-label="Sync documents"
              className={`flex items-center justify-center rounded-full p-2 text-xs transition ${
                checkpointMode
                  ? 'bg-zinc-800 text-white hover:bg-zinc-700'
                  : 'bg-slate-200 text-slate-800 hover:bg-slate-300'
              }`}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
            <button
              onClick={() => setCheckpointMode(!checkpointMode)}
              className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                checkpointMode
                  ? 'bg-emerald-500 text-black'
                  : 'bg-slate-900 text-white hover:bg-slate-800'
              }`}
            >
              <WifiOff className="h-3.5 w-3.5" />
              {checkpointMode ? 'Exit Checkpoint' : 'Checkpoint Mode'}
            </button>
          </div>
        </header>

        <section
          className={`mb-5 rounded-2xl p-4 shadow-sm ${
            checkpointMode
              ? 'border border-emerald-500/40 bg-zinc-900'
              : 'border border-slate-200 bg-white'
          }`}
        >
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Lagos • Registered
              </p>
              <h2 className="text-2xl font-extrabold tracking-wide">KJA-482-GX</h2>
              <p className="text-xs text-slate-500">Toyota Corolla • 2016</p>
            </div>
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-500">
              <Car className="h-6 w-6" />
            </div>
          </div>
        </section>

        <section className="mb-5 grid grid-cols-3 gap-2.5">
          <div
            className={`rounded-xl p-3 text-center ${
              checkpointMode ? 'border border-emerald-500/40 bg-emerald-950/60' : 'bg-emerald-50'
            }`}
          >
            <p className="text-2xl font-bold text-emerald-600">{nowMs === null ? '—' : validCount}</p>
            <p className="text-xs font-medium text-emerald-700">Valid</p>
          </div>
          <div
            className={`rounded-xl p-3 text-center ${
              checkpointMode ? 'border border-amber-500/40 bg-amber-950/60' : 'bg-amber-50'
            }`}
          >
            <p className="text-2xl font-bold text-amber-600">{nowMs === null ? '—' : expiringCount}</p>
            <p className="text-xs font-medium text-amber-700">Expiring</p>
          </div>
          <div
            className={`rounded-xl p-3 text-center ${
              checkpointMode ? 'border border-rose-500/40 bg-rose-950/60' : 'bg-rose-50'
            }`}
          >
            <p className="text-2xl font-bold text-rose-600">{nowMs === null ? '—' : expiredCount}</p>
            <p className="text-xs font-medium text-rose-700">Expired</p>
          </div>
        </section>

        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold">Vehicle Documents</h3>
          <span className="text-xs text-slate-400">
            {isLoading ? 'Syncing...' : `${docs.length} items`}
          </span>
        </div>

        <div className="space-y-3">
          {docs.map((doc) => {
            const status: DocStatus = nowMs === null ? 'valid' : getStatus(doc.expiryDate, nowMs);
            const days = nowMs === null ? null : getDaysLeft(doc.expiryDate, nowMs);

            return (
              <div
                key={doc.id}
                className={`rounded-2xl p-4 shadow-sm ${
                  checkpointMode
                    ? 'border border-zinc-800 bg-zinc-900'
                    : 'border border-slate-200 bg-white'
                }`}
              >
                <div className="mb-3 flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5">
                    {status === 'valid' && (
                      <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" />
                    )}
                    {status === 'expiring' && (
                      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
                    )}
                    {status === 'expired' && (
                      <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-500" />
                    )}
                    <div>
                      <h4 className="text-sm font-bold">{doc.title}</h4>
                      <p className="text-xs text-slate-400">{doc.issuer}</p>
                      <p className="mt-1 text-xs text-slate-500">
                        Expires: {doc.expiryDate}{' '}
                        <span className="font-semibold">
                          {days === null
                            ? '(—)'
                            : days >= 0
                            ? `(${days}d left)`
                            : `(${Math.abs(days)}d ago)`}
                        </span>
                      </p>
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      status === 'valid'
                        ? 'bg-emerald-100 text-emerald-700'
                        : status === 'expiring'
                        ? 'bg-amber-100 text-amber-700'
                        : 'bg-rose-100 text-rose-700'
                    }`}
                  >
                    {nowMs === null
                      ? 'Checking'
                      : status === 'valid'
                      ? 'Valid'
                      : status === 'expiring'
                      ? 'Expiring Soon'
                      : 'Expired'}
                  </span>
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={() => setPreviewDoc(doc)}
                    className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                      checkpointMode
                        ? 'bg-zinc-800 text-white hover:bg-zinc-700'
                        : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                    }`}
                  >
                    <FileText className="h-3.5 w-3.5" />
                    {doc.fileUrl ? 'View Paper' : 'Details'}
                  </button>

                  {nowMs !== null && status !== 'valid' && (
                    <button
                      onClick={() => showToast(`Renewal request started for ${doc.title}!`)}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Renew Now
                    </button>
                  )}

                  <button
                    onClick={() => handleDeleteDoc(doc)}
                    aria-label="Delete document"
                    className="flex items-center justify-center rounded-xl bg-rose-50 px-3 py-2 text-rose-600 transition hover:bg-rose-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-5 flex justify-center px-4">
        <button
          onClick={() => setShowAddModal(true)}
          className="flex w-full max-w-md items-center justify-center gap-2 rounded-2xl bg-slate-900 py-3.5 text-sm font-bold text-white shadow-lg transition hover:bg-slate-800"
        >
          <Plus className="h-4 w-4" />
          Add Vehicle Document
        </button>
      </div>

      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 sm:items-center">
          <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white p-5 text-slate-900 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold">Add Vehicle Document</h3>
              <button
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAddDocument} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Document Name *
                </label>
                <input
                  type="text"
                  placeholder="e.g., Hackney Permit or Allocation of Plate"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Issuing Agency (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g., FRSC, VIS Lagos, NIID"
                  value={newIssuer}
                  onChange={(e) => setNewIssuer(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Expiry Date *
                </label>
                <input
                  type="date"
                  value={newExpiry}
                  onChange={(e) => setNewExpiry(e.target.value)}
                  className="block w-full min-w-0 max-w-full appearance-none rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Upload Photo or PDF (Max 5 MB)
                </label>
                <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-200 bg-slate-50 px-4 py-4 text-center transition hover:border-emerald-400">
                  <Upload className="mb-1 h-5 w-5 text-emerald-600" />
                  <span className="text-xs font-semibold text-slate-700">
                    {selectedFile ? selectedFile.name : 'Tap to choose file or take photo'}
                  </span>
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
              </div>

              {formError && <p className="text-xs font-semibold text-rose-600">{formError}</p>}

              <button
                type="submit"
                disabled={isSaving}
                className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:opacity-60"
              >
                {isSaving ? 'Uploading to Cloud...' : 'Save Document to Vault'}
              </button>
            </form>
          </div>
        </div>
      )}

      {previewDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 text-slate-900 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold">{previewDoc.title}</h3>
                <p className="text-xs text-slate-500">{previewDoc.issuer}</p>
              </div>
              <button
                onClick={() => setPreviewDoc(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {previewDoc.fileUrl ? (
              previewDoc.fileType?.startsWith('image/') ? (
                <img
                  src={previewDoc.fileUrl}
                  alt={previewDoc.title}
                  className="mb-3 max-h-80 w-full rounded-xl border border-slate-200 object-contain"
                />
              ) : (
                <div className="mb-3 rounded-xl bg-slate-50 p-4 text-center">
                  <FileText className="mx-auto mb-2 h-8 w-8 text-emerald-600" />
                  <p className="mb-2 text-xs font-semibold text-slate-700">{previewDoc.fileName}</p>
                  <a
                    href={previewDoc.fileUrl}
                    download={previewDoc.fileName || 'document.pdf'}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-block rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Download / Open PDF
                  </a>
                </div>
              )
            ) : (
              <div className="mb-3 rounded-xl bg-slate-50 p-6 text-center text-xs text-slate-500">
                No file uploaded yet for this sample document. Add a new document with a photo or
                PDF to preview it here.
              </div>
            )}

            <p className="text-xs text-slate-500">
              Expiry Date:{' '}
              <span className="font-semibold text-slate-800">{previewDoc.expiryDate}</span>
            </p>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed left-1/2 top-4 z-50 -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-lg">
          {toast}
        </div>
      )}
    </main>
  );
}
