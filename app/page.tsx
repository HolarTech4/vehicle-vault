'use client';

import React, { useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { getSupabaseClient } from '@/lib/supabase';
import { CacheAllPapersButton } from '@/components/CacheAllPapersButton';

interface Vehicle {
  id: string;
  user_id: string;
  plate_number: string;
  make: string;
  model: string;
  year: number;
  state_label: string;
}

interface VehicleDoc {
  id: string;
  user_id?: string;
  vehicle_id?: string | null;
  title: string;
  issuer: string;
  expiry_date: string;
  file_url: string;
  file_name?: string;
  file_type?: string;
  created_at?: string;
}

interface UserProfile {
  full_name: string;
  phone_number: string;
  email_reminders: boolean;
  sms_reminders: boolean;
  reminder_days: number;
}

const DEFAULT_PROFILE: UserProfile = {
  full_name: '',
  phone_number: '',
  email_reminders: true,
  sms_reminders: false,
  reminder_days: 30,
};

const DB_NAME = 'autovault-offline-db';
const STORE_NAME = 'papers';
const THEME_KEY = 'autovault:theme';

function openPaperDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveCachedPaper(key: string, blob: Blob, mimeType: string) {
  try {
    const db = await openPaperDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({ blob, mimeType, savedAt: Date.now() }, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore storage quota errors
  }
}

async function getCachedPaper(key: string): Promise<{ blob: Blob; mimeType: string } | null> {
  try {
    const db = await openPaperDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function clearAllCachedPapers() {
  try {
    const db = await openPaperDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore errors
  }
}

export default function AutoVaultPage() {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authMessage, setAuthMessage] = useState('');
  const [submittingAuth, setSubmittingAuth] = useState(false);

  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [profile, setProfile] = useState<UserProfile>(DEFAULT_PROFILE);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState('');

  const [isOnline, setIsOnline] = useState(true);
  const [usingCache, setUsingCache] = useState(false);
  const [todayMs, setTodayMs] = useState<number | null>(null);

  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('');
  const [showAddVehicleModal, setShowAddVehicleModal] = useState(false);
  const [plateNumber, setPlateNumber] = useState('');
  const [make, setMake] = useState('');
  const [model, setModel] = useState('');
  const [year, setYear] = useState('2020');
  const [stateLabel, setStateLabel] = useState('Lagos • Registered');
  const [vehicleError, setVehicleError] = useState('');
  const [savingVehicle, setSavingVehicle] = useState(false);

  const [docs, setDocs] = useState<VehicleDoc[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [checkpointMode, setCheckpointMode] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingDoc, setEditingDoc] = useState<VehicleDoc | null>(null);

  const [newTitle, setNewTitle] = useState('');
  const [newIssuer, setNewIssuer] = useState('');
  const [newExpiry, setNewExpiry] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [toast, setToast] = useState('');

  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerTitle, setViewerTitle] = useState('');
  const [viewerUrl, setViewerUrl] = useState('');
  const [viewerObjectUrl, setViewerObjectUrl] = useState('');
  const [viewerType, setViewerType] = useState('');
  const [viewerFromCache, setViewerFromCache] = useState(false);
  const [viewerLoading, setViewerLoading] = useState(false);

  const isDark = theme === 'dark' || checkpointMode;

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const openAuthModal = (mode: 'signin' | 'signup') => {
    setAuthMode(mode);
    setAuthError('');
    setAuthMessage('');
    setAuthModalOpen(true);
  };

  const toggleTheme = (nextTheme: 'light' | 'dark') => {
    setTheme(nextTheme);
    try {
      localStorage.setItem(THEME_KEY, nextTheme);
    } catch {
      // Ignore storage errors
    }
  };

  useEffect(() => {
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    setTodayMs(now.getTime());

    try {
      const savedTheme = localStorage.getItem(THEME_KEY);
      if (savedTheme === 'dark' || savedTheme === 'light') {
        setTheme(savedTheme);
      }
    } catch {
      // Ignore storage errors
    }

    setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    const supabase = getSupabaseClient();

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setUser(data.session?.user ?? null);
      setAuthLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      const nextUser = session?.user ?? null;
      setUser(nextUser);
      if (nextUser) {
        setAuthModalOpen(false);
        setAuthError('');
        setAuthMessage('');
      }
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const vehiclesCacheKey = (userId: string) => `autovault:vehicles:${userId}`;
  const docsCacheKey = (userId: string, vehicleId: string) => `autovault:docs:${userId}:${vehicleId}`;
  const profileCacheKey = (userId: string) => `autovault:profile:${userId}`;

  const fetchProfile = async () => {
    if (!user) return;
    const cacheKey = profileCacheKey(user.id);

    if (!navigator.onLine) {
      const saved = localStorage.getItem(cacheKey);
      if (saved) setProfile({ ...DEFAULT_PROFILE, ...JSON.parse(saved) });
      return;
    }

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('profiles')
      .select('full_name, phone_number, email_reminders, sms_reminders, reminder_days')
      .eq('id', user.id)
      .maybeSingle();

    if (error) {
      const saved = localStorage.getItem(cacheKey);
      if (saved) setProfile({ ...DEFAULT_PROFILE, ...JSON.parse(saved) });
      return;
    }

    if (data) {
      const loaded: UserProfile = {
        full_name: data.full_name ?? '',
        phone_number: data.phone_number ?? '',
        email_reminders: Boolean(data.email_reminders),
        sms_reminders: Boolean(data.sms_reminders),
        reminder_days: Number(data.reminder_days ?? 30),
      };
      setProfile(loaded);
      localStorage.setItem(cacheKey, JSON.stringify(loaded));
    } else {
      setProfile(DEFAULT_PROFILE);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!navigator.onLine) {
      setProfileError('Reconnect to save profile changes.');
      return;
    }

    setProfileError('');
    setSavingProfile(true);
    try {
      const supabase = getSupabaseClient();
      const payload = {
        id: user.id,
        full_name: profile.full_name.trim(),
        phone_number: profile.phone_number.trim(),
        email_reminders: profile.email_reminders,
        sms_reminders: profile.sms_reminders,
        reminder_days: Number(profile.reminder_days) || 30,
        updated_at: new Date().toISOString(),
      };

      const { error } = await supabase.from('profiles').upsert(payload);
      if (error) throw error;

      localStorage.setItem(profileCacheKey(user.id), JSON.stringify(profile));
      showToast('Profile & preferences saved!');
    } catch (err: any) {
      setProfileError(err?.message || 'Could not save profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleClearCache = async () => {
    await clearAllCachedPapers();
    showToast('Offline paper cache cleared.');
  };

  const fetchVehicles = async () => {
    if (!user) return;
    const cacheKey = vehiclesCacheKey(user.id);

    if (!navigator.onLine) {
      const saved = localStorage.getItem(cacheKey);
      if (saved) {
        const list: Vehicle[] = JSON.parse(saved);
        setVehicles(list);
        setUsingCache(true);
        if (list.length && !list.some((v) => v.id === selectedVehicleId)) {
          setSelectedVehicleId(list[0].id);
        }
      }
      return;
    }

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('vehicles')
      .select('*')
      .order('created_at', { ascending: true });

    if (error) {
      const saved = localStorage.getItem(cacheKey);
      if (saved) {
        const list: Vehicle[] = JSON.parse(saved);
        setVehicles(list);
        setUsingCache(true);
        if (list.length && !list.some((v) => v.id === selectedVehicleId)) {
          setSelectedVehicleId(list[0].id);
        }
      } else {
        showToast(error.message || 'Could not load vehicles.');
      }
      return;
    }

    const list = data ?? [];
    setVehicles(list);
    setUsingCache(false);
    localStorage.setItem(cacheKey, JSON.stringify(list));

    if (list.length === 0) {
      setSelectedVehicleId('');
    } else if (!list.some((v) => v.id === selectedVehicleId)) {
      setSelectedVehicleId(list[0].id);
    }
  };

  const fetchDocs = async (vehicleId?: string) => {
    const targetVehicleId = vehicleId ?? selectedVehicleId;
    if (!user || !targetVehicleId) {
      setDocs([]);
      return;
    }
    const cacheKey = docsCacheKey(user.id, targetVehicleId);
    setLoadingDocs(true);

    try {
      if (!navigator.onLine) {
        const saved = localStorage.getItem(cacheKey);
        setDocs(saved ? JSON.parse(saved) : []);
        setUsingCache(true);
        return;
      }

      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('documents')
        .select('*')
        .eq('vehicle_id', targetVehicleId)
        .order('expiry_date', { ascending: true });

      if (error) throw error;
      const list = data ?? [];
      setDocs(list);
      setUsingCache(false);
      localStorage.setItem(cacheKey, JSON.stringify(list));
    } catch {
      const saved = localStorage.getItem(cacheKey);
      if (saved) {
        setDocs(JSON.parse(saved));
        setUsingCache(true);
      } else {
        showToast('Could not load documents.');
      }
    } finally {
      setLoadingDocs(false);
    }
  };

  useEffect(() => {
    if (user) {
      fetchVehicles();
      fetchProfile();
    } else {
      setVehicles([]);
      setSelectedVehicleId('');
      setDocs([]);
      setProfile(DEFAULT_PROFILE);
      setUsingCache(false);
    }
  }, [user]);

  useEffect(() => {
    if (user && selectedVehicleId) {
      fetchDocs(selectedVehicleId);
    } else {
      setDocs([]);
    }
  }, [user, selectedVehicleId]);

  const activeVehicle = vehicles.find((v) => v.id === selectedVehicleId) ?? null;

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
    setVehicles([]);
    setSelectedVehicleId('');
    setDocs([]);
    setCheckpointMode(false);
    setSettingsOpen(false);
  };

  const handleAddVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!navigator.onLine) {
      setVehicleError('Reconnect to add a new vehicle.');
      return;
    }
    setVehicleError('');

    const parsedYear = Number(year);
    if (!plateNumber.trim() || !make.trim() || !model.trim() || Number.isNaN(parsedYear)) {
      setVehicleError('Plate number, make, model, and valid year are required.');
      return;
    }

    setSavingVehicle(true);
    try {
      const supabase = getSupabaseClient();
      const { data: created, error } = await supabase
        .from('vehicles')
        .insert({
          user_id: user.id,
          plate_number: plateNumber.trim().toUpperCase(),
          make: make.trim(),
          model: model.trim(),
          year: parsedYear,
          state_label: stateLabel.trim() || 'Nigeria • Registered',
        })
        .select()
        .single();

      if (error) throw error;

      const updatedVehicles = [...vehicles, created];
      setVehicles(updatedVehicles);
      localStorage.setItem(vehiclesCacheKey(user.id), JSON.stringify(updatedVehicles));
      setSelectedVehicleId(created.id);
      setShowAddVehicleModal(false);
      setPlateNumber('');
      setMake('');
      setModel('');
      setYear('2020');
      setStateLabel('Lagos • Registered');
      showToast(`${created.plate_number} added!`);
    } catch (err: any) {
      setVehicleError(err?.message || 'Could not add vehicle.');
    } finally {
      setSavingVehicle(false);
    }
  };

  const extractStoragePath = (fileUrl: string) => {
    if (!fileUrl) return '';
    if (!fileUrl.startsWith('http')) return fileUrl;
    const marker = '/vehicle-docs/';
    const idx = fileUrl.indexOf(marker);
    if (idx === -1) return '';
    return decodeURIComponent(fileUrl.slice(idx + marker.length).split('?')[0]);
  };

  const resolveFileUrl = async (fileUrl: string) => {
    if (!fileUrl) return '';
    const path = extractStoragePath(fileUrl);
    if (!path) return fileUrl.startsWith('http') ? fileUrl : '';
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.storage
      .from('vehicle-docs')
      .createSignedUrl(path, 300);
    if (error) throw error;
    return data.signedUrl;
  };

  const cacheableDocs = docs
    .filter((d) => Boolean(d.file_url))
    .map((d) => ({
      id: user ? `paper:${user.id}:${d.id}` : d.id,
      title: d.title,
      file_name: d.file_name,
      file_url: d.file_url,
      resolveUrl: () => resolveFileUrl(d.file_url),
    }));

  const closeViewer = () => {
    if (viewerObjectUrl) {
      URL.revokeObjectURL(viewerObjectUrl);
    }
    setViewerObjectUrl('');
    setViewerUrl('');
    setViewerFromCache(false);
    setViewerOpen(false);
  };

  const openAddModal = () => {
    setEditingDoc(null);
    setNewTitle('');
    setNewIssuer('');
    setNewExpiry('');
    setSelectedFile(null);
    setFormError('');
    setShowAddModal(true);
  };

  const openEditModal = (doc: VehicleDoc) => {
    setEditingDoc(doc);
    setNewTitle(doc.title);
    setNewIssuer(doc.issuer === 'Unspecified' ? '' : doc.issuer);
    setNewExpiry(doc.expiry_date);
    setSelectedFile(null);
    setFormError('');
    setShowAddModal(true);
  };

  const handleViewPaper = async (doc: VehicleDoc) => {
    if (!user) return;
    if (viewerObjectUrl) {
      URL.revokeObjectURL(viewerObjectUrl);
      setViewerObjectUrl('');
    }
    setViewerTitle(doc.title);
    setViewerType(doc.file_type || '');
    setViewerUrl('');
    setViewerFromCache(false);
    setViewerLoading(true);
    setViewerOpen(true);

    const cacheKey = `paper:${user.id}:${doc.id}`;
    const cached = await getCachedPaper(cacheKey);

    try {
      const path = extractStoragePath(doc.file_url);
      if (!navigator.onLine && cached) {
        const objUrl = URL.createObjectURL(cached.blob);
        setViewerObjectUrl(objUrl);
        setViewerUrl(objUrl);
        setViewerType(cached.mimeType || doc.file_type || '');
        setViewerFromCache(true);
        return;
      }

      let signedUrl = '';
      if (!path) {
        if (doc.file_url.startsWith('http')) signedUrl = doc.file_url;
      } else {
        const supabase = getSupabaseClient();
        const { data, error } = await supabase.storage
          .from('vehicle-docs')
          .createSignedUrl(path, 300);
        if (error) throw error;
        signedUrl = data.signedUrl;
      }

      if (!signedUrl) {
        if (cached) {
          const objUrl = URL.createObjectURL(cached.blob);
          setViewerObjectUrl(objUrl);
          setViewerUrl(objUrl);
          setViewerFromCache(true);
        }
        return;
      }

      const res = await fetch(signedUrl);
      if (res.ok) {
        const blob = await res.blob();
        const mimeType = blob.type || doc.file_type || 'application/octet-stream';
        await saveCachedPaper(cacheKey, blob, mimeType);
        const objUrl = URL.createObjectURL(blob);
        setViewerObjectUrl(objUrl);
        setViewerUrl(objUrl);
        setViewerType(mimeType);
        setViewerFromCache(false);
      } else {
        setViewerUrl(signedUrl);
      }
    } catch {
      if (cached) {
        const objUrl = URL.createObjectURL(cached.blob);
        setViewerObjectUrl(objUrl);
        setViewerUrl(objUrl);
        setViewerType(cached.mimeType || doc.file_type || '');
        setViewerFromCache(true);
      } else {
        showToast('Offline and no cached copy for this paper yet.');
        setViewerOpen(false);
      }
    } finally {
      setViewerLoading(false);
    }
  };

  const handleSaveDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !selectedVehicleId) {
      setFormError('Select or add a vehicle first.');
      return;
    }
    if (!navigator.onLine) {
      setFormError('Reconnect to upload or renew documents.');
      return;
    }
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

      if (editingDoc) {
        let updatedPath = editingDoc.file_url || '';
        let updatedFileName = editingDoc.file_name || '';
        let updatedFileType = editingDoc.file_type || '';
        const oldPath = extractStoragePath(editingDoc.file_url);

        if (selectedFile) {
          const cleanName = selectedFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
          updatedPath = `${user.id}/${selectedVehicleId}/${Date.now()}-${cleanName}`;
          updatedFileName = selectedFile.name;
          updatedFileType = selectedFile.type;

          const { error: uploadError } = await supabase.storage
            .from('vehicle-docs')
            .upload(updatedPath, selectedFile, { upsert: false });

          if (uploadError) throw uploadError;
          await saveCachedPaper(
            `paper:${user.id}:${editingDoc.id}`,
            selectedFile,
            selectedFile.type || 'application/octet-stream'
          );
        }

        const { data: updated, error: updateError } = await supabase
          .from('documents')
          .update({
            title: newTitle.trim(),
            issuer: newIssuer.trim() || 'Unspecified',
            expiry_date: newExpiry,
            file_url: updatedPath,
            file_name: updatedFileName,
            file_type: updatedFileType,
          })
          .eq('id', editingDoc.id)
          .select()
          .single();

        if (updateError) throw updateError;

        if (selectedFile && oldPath && oldPath !== updatedPath) {
          await supabase.storage.from('vehicle-docs').remove([oldPath]);
        }

        const nextDocs = docs
          .map((d) => (d.id === updated.id ? updated : d))
          .sort((a, b) => a.expiry_date.localeCompare(b.expiry_date));
        setDocs(nextDocs);
        localStorage.setItem(docsCacheKey(user.id, selectedVehicleId), JSON.stringify(nextDocs));

        setShowAddModal(false);
        setEditingDoc(null);
        setNewTitle('');
        setNewIssuer('');
        setNewExpiry('');
        setSelectedFile(null);
        showToast(`${updated.title} updated!`);
        return;
      }

      let storedPath = '';
      let fileName = '';
      let fileType = '';

      if (selectedFile) {
        const cleanName = selectedFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        storedPath = `${user.id}/${selectedVehicleId}/${Date.now()}-${cleanName}`;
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
          vehicle_id: selectedVehicleId,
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

      if (selectedFile) {
        await saveCachedPaper(
          `paper:${user.id}:${created.id}`,
          selectedFile,
          selectedFile.type || 'application/octet-stream'
        );
      }

      const nextDocs = [...docs, created].sort((a, b) =>
        a.expiry_date.localeCompare(b.expiry_date)
      );
      setDocs(nextDocs);
      localStorage.setItem(docsCacheKey(user.id, selectedVehicleId), JSON.stringify(nextDocs));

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
    if (!navigator.onLine) {
      showToast('Reconnect to delete documents.');
      return;
    }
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

      const nextDocs = docs.filter((d) => d.id !== doc.id);
      setDocs(nextDocs);
      if (user && selectedVehicleId) {
        localStorage.setItem(docsCacheKey(user.id, selectedVehicleId), JSON.stringify(nextDocs));
      }
      showToast(`${doc.title} removed.`);
    } catch (err: any) {
      showToast(err?.message || 'Failed to delete document.');
    }
  };

  const getStatus = (expiryDate: string) => {
    const baseMs = todayMs ?? 0;
    const exp = new Date(`${expiryDate}T00:00:00`);
    const expMs = Number.isNaN(exp.getTime()) ? baseMs : exp.getTime();
    const diffDays =
      todayMs === null ? 0 : Math.ceil((expMs - baseMs) / (1000 * 60 * 60 * 24));
    if (todayMs !== null && diffDays < 0) {
      return { label: 'Expired', days: diffDays, color: 'bg-red-100 text-red-700' };
    }
    if (todayMs !== null && diffDays <= 30) {
      return { label: 'Expiring', days: diffDays, color: 'bg-amber-100 text-amber-700' };
    }
    return { label: 'Valid', days: diffDays, color: 'bg-emerald-100 text-emerald-700' };
  };

  const validCount = docs.filter((d) => getStatus(d.expiry_date).label === 'Valid').length;
  const expiringCount = docs.filter((d) => getStatus(d.expiry_date).label === 'Expiring').length;
  const expiredCount = docs.filter((d) => getStatus(d.expiry_date).label === 'Expired').length;

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-slate-600 text-sm">
        Loading AutoVault...
      </div>
    );
  }

  // Signed-out Minimalist Landing Page
  if (!user) {
    return (
      <div className={`min-h-screen ${theme === 'dark' ? 'bg-slate-950 text-white' : 'bg-slate-50 text-slate-900'}`}>
        <div className="max-w-md mx-auto px-5 pt-[max(1.5rem,env(safe-area-inset-top))] pb-16 flex flex-col min-h-screen">
          <header className="flex items-center justify-between mb-10">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-xl bg-slate-900 text-emerald-400 flex items-center justify-center font-bold text-base shadow-sm border border-slate-800">
                ✓
              </div>
              <span className="font-bold text-lg tracking-tight">AutoVault</span>
            </div>
            <button
              onClick={() => toggleTheme(theme === 'dark' ? 'light' : 'dark')}
              aria-label="Toggle dark mode"
              className={`h-9 w-9 rounded-full border flex items-center justify-center text-sm transition ${
                theme === 'dark'
                  ? 'bg-slate-900 border-slate-700 text-amber-300'
                  : 'bg-white border-slate-200 text-slate-700'
              }`}
            >
              {theme === 'dark' ? '☀' : '☾'}
            </button>
          </header>

          <section className="mb-8">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-semibold mb-4">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
              Private & Offline-Ready
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight leading-tight mb-3">
              Your vehicle papers, ready at every checkpoint.
            </h1>
            <p className={`text-sm leading-relaxed mb-6 ${theme === 'dark' ? 'text-slate-300' : 'text-slate-600'}`}>
              Store your vehicle licenses, insurance, and permits in one secure vault. Track expiry dates effortlessly and pull up papers even with zero signal.
            </p>

            <div className="flex flex-col sm:flex-row gap-3">
              <button
                onClick={() => openAuthModal('signup')}
                className="flex-1 py-3.5 px-5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm shadow-sm transition"
              >
                Get Started
              </button>
              <button
                onClick={() => openAuthModal('signin')}
                className={`flex-1 py-3.5 px-5 rounded-2xl font-semibold text-sm border transition ${
                  theme === 'dark'
                    ? 'bg-slate-900 hover:bg-slate-800 text-white border-slate-700'
                    : 'bg-white hover:bg-slate-100 text-slate-900 border-slate-200'
                }`}
              >
                Sign In
              </button>
            </div>
          </section>

          <section className="space-y-3 mb-8">
            {[
              {
                icon: '⚡',
                iconClass: 'bg-slate-900 text-emerald-400',
                title: 'Offline Checkpoint Mode',
                body: 'Papers you view are cached securely on your phone so you can open them even when there’s no network.',
              },
              {
                icon: '📅',
                iconClass: 'bg-emerald-50 text-emerald-700',
                title: 'Smart Expiry Tracking',
                body: 'See what’s Valid, Expiring soon, or Expired at a glance—and renew documents with automatic old-file cleanup.',
              },
              {
                icon: '🚗',
                iconClass: 'bg-blue-50 text-blue-700',
                title: 'Multi-Vehicle Vault',
                body: 'Keep every car, plate number, and PDF or photo neatly separated inside your own private cloud account.',
              },
            ].map((item) => (
              <div
                key={item.title}
                className={`rounded-2xl border p-4 shadow-sm flex items-start gap-3.5 ${
                  theme === 'dark' ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
                }`}
              >
                <div className={`h-10 w-10 rounded-xl flex items-center justify-center text-lg shrink-0 ${item.iconClass}`}>
                  {item.icon}
                </div>
                <div>
                  <h2 className="font-bold text-sm mb-0.5">{item.title}</h2>
                  <p className={`text-xs leading-relaxed ${theme === 'dark' ? 'text-slate-400' : 'text-slate-600'}`}>
                    {item.body}
                  </p>
                </div>
              </div>
            ))}
          </section>

          <section className="rounded-2xl bg-slate-900 text-white p-4 mb-6 border border-slate-800">
            <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold mb-3">
              How it works
            </p>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div>
                <div className="text-emerald-400 font-bold text-sm mb-0.5">1. Upload</div>
                <p className="text-[11px] text-slate-300">Add papers once</p>
              </div>
              <div className="border-x border-slate-800 px-1">
                <div className="text-emerald-400 font-bold text-sm mb-0.5">2. Cache</div>
                <p className="text-[11px] text-slate-300">Saved on device</p>
              </div>
              <div>
                <div className="text-emerald-400 font-bold text-sm mb-0.5">3. Flash</div>
                <p className="text-[11px] text-slate-300">Ready offline</p>
              </div>
            </div>
          </section>

          <footer className="mt-auto text-center text-[11px] text-slate-400 pb-2">
            AutoVault • Private Vehicle Compliance
          </footer>
        </div>

        {authModalOpen && (
          <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
            <div className="w-full max-w-sm bg-white text-slate-900 rounded-2xl shadow-xl border border-slate-200 p-6">
              <div className="flex items-center justify-between mb-5">
                <div className="flex items-center gap-2">
                  <div className="h-9 w-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold">
                    ✓
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">
                      {authMode === 'signin' ? 'Sign in to AutoVault' : 'Create your account'}
                    </h2>
                    <p className="text-xs text-slate-500">Private Vehicle Paper Vault</p>
                  </div>
                </div>
                <button
                  onClick={() => setAuthModalOpen(false)}
                  className="text-slate-400 hover:text-slate-700 text-xl leading-none px-1"
                >
                  ×
                </button>
              </div>

              {authMessage && (
                <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 mb-4">
                  {authMessage}
                </p>
              )}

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
        )}

        {toast && (
          <div className="fixed top-4 left-1/2 -translate-x-1/2 bg-slate-900 text-white text-xs font-medium px-4 py-2.5 rounded-full shadow-lg z-50">
            {toast}
          </div>
        )}
      </div>
    );
  }

  // Signed-in Dashboard
  return (
    <div className={`min-h-screen transition-colors ${isDark ? 'bg-slate-950 text-white' : 'bg-slate-50 text-slate-900'}`}>
      <div className="max-w-md mx-auto px-4 pt-[max(1.25rem,env(safe-area-inset-top))] pb-28">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-sm">
              ✓
            </div>
            <span className="font-bold text-lg">AutoVault</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                fetchVehicles();
                fetchDocs();
              }}
              title="Refresh"
              className={`h-9 w-9 rounded-full flex items-center justify-center text-sm ${
                isDark ? 'bg-slate-800 text-slate-200' : 'bg-slate-200/70 text-slate-700'
              }`}
            >
              ↻
            </button>
            <button
              onClick={() => setCheckpointMode(!checkpointMode)}
              className={`px-3 py-2 rounded-full text-xs font-semibold border ${
                checkpointMode
                  ? 'bg-emerald-600 text-white border-emerald-500'
                  : 'bg-slate-900 text-white border-slate-700'
              }`}
            >
              {checkpointMode ? 'Exit Checkpoint' : 'Checkpoint'}
            </button>
            <button
              onClick={() => {
                setProfileError('');
                setSettingsOpen(true);
              }}
              title="Profile & Settings"
              className={`h-9 w-9 rounded-full flex items-center justify-center text-sm ${
                isDark ? 'bg-slate-800 text-slate-200' : 'bg-slate-200/80 text-slate-700'
              }`}
            >
              ⚙
            </button>
          </div>
        </div>

        {(!isOnline || usingCache) && (
          <div className="mb-3 rounded-xl bg-amber-500/15 border border-amber-500/40 px-3 py-2 text-xs font-medium flex items-center justify-between">
            <span>
              {!isOnline
                ? 'Offline — showing cached vault & saved papers'
                : 'Showing cached snapshot'}
            </span>
            <span className="opacity-75">Read-only</span>
          </div>
        )}

        {/* Vehicle Switcher */}
        <div className="flex items-center gap-2 overflow-x-auto pb-2 mb-3">
          {vehicles.map((v) => {
            const active = v.id === selectedVehicleId;
            return (
              <button
                key={v.id}
                onClick={() => setSelectedVehicleId(v.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition ${
                  active
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : isDark
                    ? 'bg-slate-900 text-slate-200 border-slate-700'
                    : 'bg-white text-slate-700 border-slate-200'
                }`}
              >
                {v.plate_number}
              </button>
            );
          })}
          <button
            disabled={!isOnline}
            onClick={() => {
              setVehicleError('');
              setShowAddVehicleModal(true);
            }}
            className="px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap bg-slate-900 border border-slate-700 text-white disabled:opacity-40"
          >
            + Vehicle
          </button>
        </div>

        {activeVehicle ? (
          <div
            className={`rounded-2xl p-4 mb-4 border shadow-sm flex items-center justify-between ${
              isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div>
              <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                {activeVehicle.state_label}
              </p>
              <h2 className="text-2xl font-extrabold tracking-tight">{activeVehicle.plate_number}</h2>
              <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                {activeVehicle.make} {activeVehicle.model} • {activeVehicle.year}
              </p>
            </div>
            <div className="h-11 w-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center text-xl">
              🚗
            </div>
          </div>
        ) : (
          <div
            className={`rounded-2xl p-5 mb-4 border border-dashed text-center ${
              isDark ? 'bg-slate-900 border-slate-700 text-slate-200' : 'bg-white border-slate-300 text-slate-900'
            }`}
          >
            <p className="text-sm font-semibold mb-1">No vehicle added yet</p>
            <p className="text-xs text-slate-500 mb-3">
              Tap <strong>+ Vehicle</strong> above to register your first car.
            </p>
          </div>
        )}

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
          <span className="text-xs text-slate-400">{docs.length} items</span>
        </div>

        {cacheableDocs.length > 0 && (
          <div className="mb-3">
            <CacheAllPapersButton
              documents={cacheableDocs}
              isOnline={isOnline}
              onComplete={() => showToast('Offline paper cache updated.')}
            />
          </div>
        )}

        {loadingDocs ? (
          <p className="text-sm text-slate-500 py-8 text-center">Syncing documents...</p>
        ) : docs.length === 0 ? (
          <div className={`rounded-2xl border border-dashed p-8 text-center text-sm ${isDark ? 'border-slate-700 text-slate-400' : 'border-slate-300 text-slate-500'}`}>
            No documents uploaded for this vehicle yet. Tap below to add one.
          </div>
        ) : (
          <div className="space-y-3">
            {docs.map((doc) => {
              const status = getStatus(doc.expiry_date);
              return (
                <div
                  key={doc.id}
                  className={`rounded-2xl border p-4 shadow-sm ${
                    isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
                  }`}
                >
                  <div className="flex items-start justify-between mb-2">
                    <div>
                      <h4 className="font-bold text-sm">{doc.title}</h4>
                      <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{doc.issuer}</p>
                      <p className={`text-xs mt-1 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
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
                      className={`flex-1 py-2 rounded-xl disabled:opacity-40 text-xs font-semibold ${
                        isDark ? 'bg-slate-800 hover:bg-slate-700 text-white' : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                      }`}
                    >
                      {doc.file_url ? 'View Paper' : 'No File'}
                    </button>
                    <button
                      disabled={!isOnline}
                      onClick={() => openEditModal(doc)}
                      className="px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 disabled:opacity-40 text-emerald-700 text-xs font-semibold"
                    >
                      Edit / Renew
                    </button>
                    <button
                      disabled={!isOnline}
                      onClick={() => handleDeleteDoc(doc)}
                      className="h-9 w-9 rounded-xl bg-red-50 hover:bg-red-100 disabled:opacity-40 text-red-600 flex items-center justify-center text-sm"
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

      <div
        className={`fixed bottom-0 left-0 right-0 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] bg-gradient-to-t ${
          isDark ? 'from-slate-950 via-slate-950 to-transparent' : 'from-slate-50 via-slate-50 to-transparent'
        }`}
      >
        <div className="max-w-md mx-auto">
          <button
            disabled={!selectedVehicleId || !isOnline}
            onClick={openAddModal}
            className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-semibold text-sm shadow-lg"
          >
            {isOnline ? '+ Add Vehicle Document' : 'Offline — Add Disabled'}
          </button>
        </div>
      </div>

      {/* Profile & Settings Modal */}
      {settingsOpen && (
        <div className="fixed inset-0 bg-black/60 flex items-end sm:items-center justify-center p-4 z-50">
          <div
            className={`w-full max-w-md rounded-3xl p-5 shadow-xl max-h-[88vh] overflow-y-auto ${
              theme === 'dark' ? 'bg-slate-900 text-white border border-slate-800' : 'bg-white text-slate-900'
            }`}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-base">Profile & Settings</h3>
              <button
                onClick={() => setSettingsOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-xl leading-none px-1"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold mb-2">
                  Contact Info (for reminders)
                </p>
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium mb-1">Full Name</label>
                    <input
                      type="text"
                      value={profile.full_name}
                      onChange={(e) => setProfile({ ...profile, full_name: e.target.value })}
                      placeholder="Your name"
                      className={`w-full rounded-xl border px-3 py-2.5 text-sm ${
                        theme === 'dark' ? 'bg-slate-800 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                      }`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Phone Number</label>
                    <input
                      type="tel"
                      value={profile.phone_number}
                      onChange={(e) => setProfile({ ...profile, phone_number: e.target.value })}
                      placeholder="e.g. +234 801 234 5678"
                      className={`w-full rounded-xl border px-3 py-2.5 text-sm ${
                        theme === 'dark' ? 'bg-slate-800 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                      }`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Email</label>
                    <input
                      type="email"
                      readOnly
                      value={user.email ?? ''}
                      className={`w-full rounded-xl border px-3 py-2.5 text-sm opacity-70 ${
                        theme === 'dark' ? 'bg-slate-800 border-slate-700 text-slate-300' : 'bg-slate-100 border-slate-200 text-slate-600'
                      }`}
                    />
                  </div>
                </div>
              </div>

              <div className={`border-t pt-4 ${theme === 'dark' ? 'border-slate-800' : 'border-slate-200'}`}>
                <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold mb-2">
                  Reminder Preferences
                </p>
                <div className="space-y-2.5">
                  <label className="flex items-center justify-between text-xs font-medium">
                    <span>Email expiry reminders</span>
                    <input
                      type="checkbox"
                      checked={profile.email_reminders}
                      onChange={(e) => setProfile({ ...profile, email_reminders: e.target.checked })}
                      className="h-4 w-4 accent-emerald-600"
                    />
                  </label>
                  <label className="flex items-center justify-between text-xs font-medium">
                    <span>SMS / WhatsApp reminders</span>
                    <input
                      type="checkbox"
                      checked={profile.sms_reminders}
                      onChange={(e) => setProfile({ ...profile, sms_reminders: e.target.checked })}
                      className="h-4 w-4 accent-emerald-600"
                    />
                  </label>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-xs font-medium">Remind me before expiry</span>
                    <select
                      value={profile.reminder_days}
                      onChange={(e) => setProfile({ ...profile, reminder_days: Number(e.target.value) })}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs ${
                        theme === 'dark' ? 'bg-slate-800 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                      }`}
                    >
                      <option value={7}>7 days</option>
                      <option value={14}>14 days</option>
                      <option value={30}>30 days</option>
                    </select>
                  </div>
                </div>
              </div>

              {profileError && <p className="text-xs text-red-500 font-medium">{profileError}</p>}

              <button
                type="submit"
                disabled={savingProfile || !isOnline}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold text-sm"
              >
                {savingProfile ? 'Saving...' : 'Save Profile & Reminders'}
              </button>
            </form>

            <div className={`border-t mt-5 pt-4 space-y-3 ${theme === 'dark' ? 'border-slate-800' : 'border-slate-200'}`}>
              <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                General Settings
              </p>

              <div className="flex items-center justify-between">
                <span className="text-xs font-medium">Appearance</span>
                <div className={`inline-flex rounded-xl p-1 ${theme === 'dark' ? 'bg-slate-800' : 'bg-slate-100'}`}>
                  <button
                    type="button"
                    onClick={() => toggleTheme('light')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                      theme === 'light' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-400'
                    }`}
                  >
                    Light
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleTheme('dark')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                      theme === 'dark' ? 'bg-slate-950 text-white shadow-sm' : 'text-slate-500'
                    }`}
                  >
                    Dark
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={handleClearCache}
                className={`w-full py-2.5 rounded-xl text-xs font-semibold border ${
                  theme === 'dark'
                    ? 'bg-slate-800 border-slate-700 text-slate-200'
                    : 'bg-slate-100 border-slate-200 text-slate-700'
                }`}
              >
                Clear Offline Paper Cache
              </button>

              <button
                type="button"
                onClick={handleSignOut}
                className="w-full py-2.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold"
              >
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {showAddVehicleModal && (
        <div className="fixed inset-0 bg-black/50 flex items-end sm:items-center justify-center p-4 z-50">
          <div className="w-full max-w-md bg-white text-slate-900 rounded-3xl p-5 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-base">Add Vehicle</h3>
              <button
                onClick={() => setShowAddVehicleModal(false)}
                className="text-slate-400 hover:text-slate-700 text-xl leading-none"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleAddVehicle} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Plate Number *</label>
                <input
                  type="text"
                  required
                  value={plateNumber}
                  onChange={(e) => setPlateNumber(e.target.value)}
                  placeholder="e.g. ABC-123-DE"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm uppercase"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Make *</label>
                  <input
                    type="text"
                    required
                    value={make}
                    onChange={(e) => setMake(e.target.value)}
                    placeholder="e.g. Toyota"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Model *</label>
                  <input
                    type="text"
                    required
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    placeholder="e.g. Camry"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Year *</label>
                  <input
                    type="number"
                    required
                    min={1980}
                    max={2030}
                    value={year}
                    onChange={(e) => setYear(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Registration Label</label>
                  <input
                    type="text"
                    value={stateLabel}
                    onChange={(e) => setStateLabel(e.target.value)}
                    placeholder="Lagos • Registered"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                  />
                </div>
              </div>

              {vehicleError && <p className="text-xs text-red-600 font-medium">{vehicleError}</p>}

              <button
                type="submit"
                disabled={savingVehicle}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold text-sm"
              >
                {savingVehicle ? 'Saving...' : 'Save Vehicle'}
              </button>
            </form>
          </div>
        </div>
      )}

      {showAddModal && (
        <div className="fixed inset-0 bg-black/50 flex items-end sm:items-center justify-center p-4 z-50">
          <div className="w-full max-w-md bg-white text-slate-900 rounded-3xl p-5 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-base">
                {editingDoc
                  ? `Edit / Renew (${activeVehicle?.plate_number})`
                  : `Add Document (${activeVehicle?.plate_number})`}
              </h3>
              <button
                onClick={() => {
                  setShowAddModal(false);
                  setEditingDoc(null);
                }}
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
                  {editingDoc
                    ? 'Replace Photo or PDF (Optional, Max 5 MB)'
                    : 'Upload Photo or PDF (Max 5 MB)'}
                </label>
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                  className="w-full rounded-xl border border-dashed border-slate-300 px-3 py-3 text-xs"
                />
                {editingDoc?.file_name && !selectedFile && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    Current file: {editingDoc.file_name}
                  </p>
                )}
              </div>

              {formError && <p className="text-xs text-red-600 font-medium">{formError}</p>}

              <button
                type="submit"
                disabled={saving}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold text-sm"
              >
                {saving
                  ? 'Saving...'
                  : editingDoc
                  ? 'Save Changes'
                  : 'Save Document to Vault'}
              </button>
            </form>
          </div>
        </div>
      )}

      {viewerOpen && (
        <div className="fixed inset-0 bg-black/75 flex items-center justify-center p-4 z-50">
          <div className="w-full max-w-lg bg-white text-slate-900 rounded-3xl p-4 shadow-2xl max-h-[88vh] flex flex-col">
            <div className="flex items-center justify-between mb-3">
              <div className="min-w-0 pr-3">
                <h3 className="font-bold text-sm truncate">{viewerTitle}</h3>
                {viewerFromCache && (
                  <p className="text-[11px] text-amber-700 font-medium">Offline cached copy</p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {viewerUrl && isOnline && (
                  <a
                    href={viewerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-semibold text-emerald-700 hover:underline"
                  >
                    Open Raw
                  </a>
                )}
                <button
                  onClick={closeViewer}
                  className="text-slate-500 hover:text-slate-900 text-xl leading-none px-1"
                >
                  ×
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-[260px] bg-slate-100 rounded-2xl overflow-hidden flex items-center justify-center">
              {viewerLoading ? (
                <p className="text-xs text-slate-500">Loading private paper...</p>
              ) : !viewerUrl ? (
                <p className="text-xs text-slate-500">No preview available.</p>
              ) : viewerType.includes('pdf') || viewerUrl.toLowerCase().includes('.pdf') ? (
                <iframe
                  src={viewerUrl}
                  title={viewerTitle}
                  className="w-full h-[65vh] border-0"
                />
              ) : (
                <img
                  src={viewerUrl}
                  alt={viewerTitle}
                  className="max-h-[65vh] w-auto object-contain"
                />
              )}
            </div>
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
