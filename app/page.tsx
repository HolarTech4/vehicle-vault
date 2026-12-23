'use client';

import React, { useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { getSupabaseClient } from '@/lib/supabase';

interface VehicleDoc {
  id: string;
  user_id?: string;
  title: string;
  issuer: string;
  expiry_date: string;
  file_url: string;
  file_name?: string;
  file_type?: string;
  created_at?: string;
}

export default function AutoVaultPage() {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authMessage, setAuthMessage] = useState('');
  const [submittingAuth, setSubmittingAuth] = useState(false);

  const [docs, setDocs] = useState<VehicleDoc[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [checkpointMode, setCheckpointMode] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);

  const [newTitle, setNewTitle] = useState('');
  const [newIssuer, setNewIssuer] = useState('');
  const [newExpiry, setNewExpiry] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [toast, setToast] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  useEffect(() => {
    let mounted = true;
    const supabase = getSupabaseClient();

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setUser(data.session?.user ?? null);
      setAuthLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const fetchDocs = async () => {
    if (!user) return;
    setLoadingDocs(true);
    try {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('documents')
        .select('*')
        .order('expiry_date', { ascending: true });

      if (error) throw error;
      setDocs(data ?? []);
    } catch (err: any) {
      showToast(err?.message || 'Could not load documents.');
    } finally {
      setLoadingDocs(false);
    }
  };

  useEffect(() => {
    if (user) {
      fetchDocs();
    } else {
      setDocs([]);
    }
  }, [user]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthMessage('');
    setSubmittingAuth(true);

    try {
      const supabase = getSupabaseClient();
      if (authMode === 'signup') {
        const { data, error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        if (!data.session) {
          setAuthMessage('Account created! Check your email to confirm, then sign in.');
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
    } catch (err: any) {
      setAuthError(err?.message || 'Authentication failed.');
    } finally {
      setSubmittingAuth(false);
    }
  };

  const handleSignOut = async () => {
    const supabase = getSupabaseClient();
    await supabase.auth.signOut();
    setDocs([]);
    setCheckpointMode(false);
  };

  const extractStoragePath = (fileUrl: string) => {
    if (!fileUrl) return '';
    if (!fileUrl.startsWith('http')) return fileUrl;
    const marker = '/vehicle-docs/';
    const idx = fileUrl.indexOf(marker);
    if (idx === -1) return '';
    return decodeURIComponent(fileUrl.slice(idx + marker.length).split('?')[0]);
  };

  const handleViewPaper = async (doc: VehicleDoc) => {
    try {
      const path = extractStoragePath(doc.file_url);
      if (!path) {
        if (doc.file_url.startsWith('http')) {
          window.open(doc.file_url, '_blank', 'noopener,noreferrer');
        }
        return;
      }
      const supabase = getSupabaseClient();
      const { data, error } = await supabase.storage
        .from('vehicle-docs')
        .createSignedUrl(path, 300);

      if (error) throw error;
      window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
    } catch (err: any) {
      showToast(err?.message || 'Could not open document file.');
    }
  };

  const handleSaveDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setFormError('');

    if (!newTitle.trim() || !newExpiry) {
      setFormError('Document name and expiry date are required.');
      return;
    }

    if (selectedFile && selectedFile.size > 5 * 1024 * 1024) {
      setFormError('File must be 5 MB or smaller.');
      return;
    }

    setSaving(true);
    try {
      const supabase = getSupabaseClient();
      let storedPath = '';
      let fileName = '';
      let fileType = '';

      if (selectedFile) {
        const cleanName = selectedFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        storedPath = `${user.id}/${Date.now()}-${cleanName}`;
        fileName = selectedFile.name;
        fileType = selectedFile.type;

        const { error: uploadError } = await supabase.storage
          .from('vehicle-docs')
          .upload(storedPath, selectedFile, { upsert: false });

        if (uploadError) throw uploadError;
      }

      const { data: created, error: insertError } = await supabase
        .from('documents')
        .insert({
          user_id: user.id,
          title: newTitle.trim(),
          issuer: newIssuer.trim() || 'Unspecified',
          expiry_date: newExpiry,
          file_url: storedPath,
          file_name: fileName,
          file_type: fileType,
        })
        .select()
        .single();

      if (insertError) throw insertError;

      setDocs((prev) => [...prev, created]);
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
      setSaving(false);
    }
  };

  const handleDeleteDoc = async (doc: VehicleDoc) => {
    if (!confirm(`Delete "${doc.title}"?`)) return;
    try {
      const supabase = getSupabaseClient();
      const { error: dbError } = await supabase
        .from('documents')
        .delete()
        .eq('id', doc.id);

      if (dbError) throw dbError;

      const path = extractStoragePath(doc.file_url);
      if (path) {
        await supabase.storage.from('vehicle-docs').remove([path]);
      }

      setDocs((prev) => prev.filter((d) => d.id !== doc.id));
      showToast(`${doc.title} removed.`);
    } catch (err: any) {
      showToast(err?.message || 'Failed to delete document.');
    }
  };

  const getStatus = (expiryDate: string) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const exp = new Date(expiryDate);
    const diffDays = Math.ceil((exp.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays < 0) return { label: 'Expired', days: diffDays, color: 'bg-red-100 text-red-700' };
    if (diffDays <= 30) return { label: 'Expiring', days: diffDays, color: 'bg-amber-100 text-amber-700' };
    return { label: 'Valid', days: diffDays, color: 'bg-emerald-100 text-emerald-700' };
  };

  const validCount = docs.filter((d) => getStatus(d.expiry_date).label === 'Valid').length;
  const expiringCount = docs.filter((d) => getStatus(d.expiry_date).label === 'Expiring').length;
  const expiredCount = docs.filter((d) => getStatus(d.expiry_date).label === 'Expired').length;

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-slate-600">
        Loading AutoVault...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="w-full max-w-sm bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
          <div className="flex items-center gap-2 mb-6">
            <div className="h-9 w-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold">
              ✓
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">AutoVault</h1>
              <p className="text-xs text-slate-500">Private Vehicle Paper Vault</p>
            </div>
          </div>

          <h2 className="text-base font-semibold text-slate-900 mb-4">
            {authMode === 'signin' ? 'Sign in to your vault' : 'Create your account'}
          </h2>

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            {authError && <p className="text-xs text-red-600 font-medium">{authError}</p>}
            {authMessage && <p className="text-xs text-emerald-700 font-medium">{authMessage}</p>}

            <button
              type="submit"
              disabled={submittingAuth}
              className="w-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold py-2.5 rounded-xl text-sm transition"
            >
              {submittingAuth
                ? 'Please wait...'
                : authMode === 'signin'
                ? 'Sign In'
                : 'Create Account'}
            </button>
          </form>

          <button
            type="button"
            onClick={() => {
              setAuthMode(authMode === 'signin' ? 'signup' : 'signin');
              setAuthError('');
              setAuthMessage('');
            }}
            className="w-full mt-4 text-xs text-slate-600 hover:text-slate-900"
          >
            {authMode === 'signin'
              ? "Don't have an account? Sign up"
              : 'Already have an account? Sign in'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={`min-h-screen ${checkpointMode ? 'bg-slate-950 text-white' : 'bg-slate-50 text-slate-900'}`}>
      <div className="max-w-md mx-auto px-4 py-5 pb-28">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-sm">
              ✓
            </div>
            <span className="font-bold text-lg">AutoVault</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={fetchDocs}
              title="Refresh"
              className="h-9 w-9 rounded-full bg-slate-200/70 text-slate-700 flex items-center justify-center text-sm"
            >
              ↻
            </button>
            <button
              onClick={() => setCheckpointMode(!checkpointMode)}
              className="px-3 py-2 rounded-full bg-slate-900 text-white text-xs font-semibold"
            >
              {checkpointMode ? 'Exit Checkpoint' : 'Checkpoint Mode'}
            </button>
            <button
              onClick={handleSignOut}
              className="px-2.5 py-2 rounded-full bg-slate-200/80 text-slate-700 text-xs font-medium"
            >
              Out
            </button>
          </div>
        </div>

        <div className="rounded-2xl p-4 mb-4 bg-white text-slate-900 border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
              Lagos • Registered
            </p>
            <h2 className="text-2xl font-extrabold tracking-tight">KJA-482-GX</h2>
            <p className="text-xs text-slate-500">Toyota Corolla • 2016</p>
          </div>
          <div className="h-11 w-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center text-xl">
            🚗
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 mb-5">
          <div className="rounded-2xl bg-emerald-50 border border-emerald-100 p-3 text-center">
            <div className="text-xl font-bold text-emerald-700">{validCount}</div>
            <div className="text-xs text-emerald-700">Valid</div>
          </div>
          <div className="rounded-2xl bg-amber-50 border border-amber-100 p-3 text-center">
            <div className="text-xl font-bold text-amber-700">{expiringCount}</div>
            <div className="text-xs text-amber-700">Expiring</div>
          </div>
          <div className="rounded-2xl bg-red-50 border border-red-100 p-3 text-center">
            <div className="text-xl font-bold text-red-700">{expiredCount}</div>
            <div className="text-xs text-red-700">Expired</div>
          </div>
        </div>

        <div className="flex items-center justify-between mb-3">
          <h3 className="font-semibold text-sm">Vehicle Documents</h3>
          <span className="text-xs text-slate-500">{docs.length} items</span>
        </div>

        {loadingDocs ? (
          <p className="text-sm text-slate-500 py-8 text-center">Syncing documents...</p>
        ) : docs.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
            No documents uploaded yet. Tap below to add your first vehicle paper.
          </div>
        ) : (
          <div className="space-y-3">
            {docs.map((doc) => {
              const status = getStatus(doc.expiry_date);
              return (
                <div
                  key={doc.id}
                  className="rounded-2xl bg-white text-slate-900 border border-slate-200 p-4 shadow-sm"
                >
                  <div className="flex items-start justify-between mb-2">
                    <div>
                      <h4 className="font-bold text-sm">{doc.title}</h4>
                      <p className="text-xs text-slate-500">{doc.issuer}</p>
                      <p className="text-xs text-slate-600 mt-1">
                        Expires: {doc.expiry_date} ({status.days}d left)
                      </p>
                    </div>
                    <span className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${status.color}`}>
                      {status.label}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 mt-3">
                    <button
                      onClick={() => handleViewPaper(doc)}
                      disabled={!doc.file_url}
                      className="flex-1 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-xs font-semibold text-slate-800"
                    >
                      {doc.file_url ? 'View Paper' : 'No File Attached'}
                    </button>
                    <button
                      onClick={() => handleDeleteDoc(doc)}
                      className="h-9 w-9 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 flex items-center justify-center text-sm"
                      title="Delete"
                    >
                      🗑
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="fixed bottom-0 left-0 right-0 p-4 bg-gradient-to-t from-slate-50 via-slate-50 to-transparent">
        <div className="max-w-md mx-auto">
          <button
            onClick={() => {
              setFormError('');
              setShowAddModal(true);
            }}
            className="w-full py-3.5 rounded-2xl bg-slate-900 text-white font-semibold text-sm shadow-lg"
          >
            + Add Vehicle Document
          </button>
        </div>
      </div>

      {showAddModal && (
        <div className="fixed inset-0 bg-black/50 flex items-end sm:items-center justify-center p-4 z-50">
          <div className="w-full max-w-md bg-white text-slate-900 rounded-3xl p-5 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-base">Add Vehicle Document</h3>
              <button
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-slate-700 text-xl leading-none"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleSaveDoc} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Document Name *
                </label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Vehicle License"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Issuing Agency (Optional)
                </label>
                <input
                  type="text"
                  value={newIssuer}
                  onChange={(e) => setNewIssuer(e.target.value)}
                  placeholder="e.g. VIS Lagos / FRSC"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Expiry Date *
                </label>
                <input
                  type="date"
                  required
                  value={newExpiry}
                  onChange={(e) => setNewExpiry(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Upload Photo or PDF (Max 5 MB)
                </label>
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                  className="w-full rounded-xl border border-dashed border-slate-300 px-3 py-3 text-xs"
                />
              </div>

              {formError && <p className="text-xs text-red-600 font-medium">{formError}</p>}

              <button
                type="submit"
                disabled={saving}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold text-sm"
              >
                {saving ? 'Saving...' : 'Save Document to Vault'}
              </button>
            </form>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 bg-slate-900 text-white text-xs font-medium px-4 py-2.5 rounded-full shadow-lg z-50">
          {toast}
        </div>
      )}
    </div>
  );
}
