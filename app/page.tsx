'use client';

import React, { useState } from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  XCircle,
  Car,
  Plus,
  QrCode,
  FileText,
  RefreshCw,
  CheckCircle2,
  X,
} from 'lucide-react';

type DocStatus = 'valid' | 'expiring' | 'expired';

interface VehicleDoc {
  id: string;
  type: string;
  issuer: string;
  expiryDate: string;
  daysLeft: number;
  status: DocStatus;
  refNumber: string;
}

const MOCK_DOCS: VehicleDoc[] = [
  {
    id: '1',
    type: 'Vehicle License',
    issuer: 'Lagos State (AutoReg)',
    expiryDate: '2027-08-14',
    daysLeft: 234,
    status: 'valid',
    refNumber: 'VL-LAG-884920',
  },
  {
    id: '2',
    type: 'Third-Party Insurance',
    issuer: 'NIID Verified',
    expiryDate: '2027-01-10',
    daysLeft: 18,
    status: 'expiring',
    refNumber: 'INS-992104-NG',
  },
  {
    id: '3',
    type: 'Roadworthiness Certificate',
    issuer: 'LACVIS / VIS',
    expiryDate: '2026-12-01',
    daysLeft: -22,
    status: 'expired',
    refNumber: 'RW-2025-4410',
  },
  {
    id: '4',
    type: 'Proof of Ownership',
    issuer: 'MVAA Lagos',
    expiryDate: '2027-08-14',
    daysLeft: 234,
    status: 'valid',
    refNumber: 'POC-331098',
  },
];

const STATUS_STYLES: Record<
  DocStatus,
  { badge: string; label: string; icon: React.ReactNode }
> = {
  valid: {
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    label: 'Valid',
    icon: <CheckCircle2 className="w-4 h-4 text-emerald-600" />,
  },
  expiring: {
    badge: 'bg-amber-50 text-amber-700 border-amber-200',
    label: 'Expiring Soon',
    icon: <AlertTriangle className="w-4 h-4 text-amber-600" />,
  },
  expired: {
    badge: 'bg-rose-50 text-rose-700 border-rose-200',
    label: 'Expired',
    icon: <XCircle className="w-4 h-4 text-rose-600" />,
  },
};

export default function VehicleVaultPage() {
  const [checkpointMode, setCheckpointMode] = useState(false);
  const [selectedDoc, setSelectedDoc] = useState<VehicleDoc | null>(null);
  const [renewalToast, setRenewalToast] = useState<string | null>(null);

  const handleRequestRenewal = (docType: string) => {
    setRenewalToast(`Renewal request queued for ${docType}. Agent quote coming shortly.`);
    setTimeout(() => setRenewalToast(null), 3500);
  };

  return (
    <div className="min-h-screen bg-slate-100 flex justify-center">
      {/* Mobile-first app shell */}
      <main
        className={`w-full max-w-md min-h-screen shadow-xl transition-colors duration-200 ${
          checkpointMode ? 'bg-slate-950 text-white' : 'bg-white text-slate-900'
        }`}
      >
        {/* Top Header */}
        <header
          className={`px-5 pt-6 pb-5 sticky top-0 z-10 border-b ${
            checkpointMode
              ? 'bg-slate-950 border-slate-800'
              : 'bg-white/95 backdrop-blur border-slate-100'
          }`}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldCheck
                className={`w-6 h-6 ${
                  checkpointMode ? 'text-emerald-400' : 'text-emerald-600'
                }`}
              />
              <span className="font-bold text-lg tracking-tight">AutoVault</span>
            </div>

            <button
              onClick={() => setCheckpointMode((prev) => !prev)}
              className={`flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full transition ${
                checkpointMode
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-slate-900 text-white'
              }`}
            >
              <QrCode className="w-3.5 h-3.5" />
              {checkpointMode ? 'Exit Checkpoint' : 'Checkpoint Mode'}
            </button>
          </div>

          {/* Active Vehicle Card */}
          <div
            className={`mt-4 p-4 rounded-2xl border flex items-center justify-between ${
              checkpointMode
                ? 'bg-slate-900 border-slate-800'
                : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div>
              <p
                className={`text-xs font-medium uppercase tracking-wider ${
                  checkpointMode ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                Lagos • Registered
              </p>
              <h1 className="text-xl font-extrabold tracking-wide mt-0.5">
                KJA-482-GX
              </h1>
              <p
                className={`text-xs mt-0.5 ${
                  checkpointMode ? 'text-slate-300' : 'text-slate-600'
                }`}
              >
                Toyota Corolla • 2016
              </p>
            </div>
            <div
              className={`w-12 h-12 rounded-xl flex items-center justify-center ${
                checkpointMode ? 'bg-slate-800' : 'bg-white border border-slate-200'
              }`}
            >
              <Car className="w-6 h-6 text-emerald-500" />
            </div>
          </div>
        </header>

        {/* Checkpoint Mode View (High Contrast, Instant Inspection) */}
        {checkpointMode ? (
          <section className="p-5 space-y-3">
            <p className="text-xs text-emerald-400 font-medium uppercase tracking-wider">
              Offline Ready • Verified Digital Papers
            </p>
            {MOCK_DOCS.map((doc) => (
              <div
                key={doc.id}
                onClick={() => setSelectedDoc(doc)}
                className="p-4 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-between active:scale-[0.98] transition cursor-pointer"
              >
                <div>
                  <h2 className="font-semibold text-base text-white">{doc.type}</h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Ref: {doc.refNumber} • Exp: {doc.expiryDate}
                  </p>
                </div>
                <span
                  className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                    doc.status === 'valid'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : doc.status === 'expiring'
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-rose-500/20 text-rose-300'
                  }`}
                >
                  {doc.status.toUpperCase()}
                </span>
              </div>
            ))}
          </section>
        ) : (
          /* Standard Vault Dashboard */
          <section className="p-5 space-y-5 pb-24">
            {/* Summary Strip */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-100 text-center">
                <p className="text-lg font-bold text-emerald-700">2</p>
                <p className="text-[11px] font-medium text-emerald-600">Valid</p>
              </div>
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-100 text-center">
                <p className="text-lg font-bold text-amber-700">1</p>
                <p className="text-[11px] font-medium text-amber-600">Expiring</p>
              </div>
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-100 text-center">
                <p className="text-lg font-bold text-rose-700">1</p>
                <p className="text-[11px] font-medium text-rose-600">Expired</p>
              </div>
            </div>

            {/* Document List */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-bold text-sm text-slate-800">
                  Vehicle Documents
                </h2>
                <span className="text-xs text-slate-500">4 items</span>
              </div>

              <div className="space-y-3">
                {MOCK_DOCS.map((doc) => {
                  const style = STATUS_STYLES[doc.status];
                  return (
                    <div
                      key={doc.id}
                      className="p-4 rounded-2xl border border-slate-200 bg-white shadow-sm"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <div className="mt-0.5">{style.icon}</div>
                          <div>
                            <h3 className="font-semibold text-sm text-slate-900">
                              {doc.type}
                            </h3>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {doc.issuer}
                            </p>
                            <p className="text-xs font-medium text-slate-700 mt-1.5">
                              Expires: {doc.expiryDate}{' '}
                              <span
                                className={
                                  doc.daysLeft < 0
                                    ? 'text-rose-600'
                                    : doc.daysLeft <= 30
                                    ? 'text-amber-600'
                                    : 'text-emerald-600'
                                }
                              >
                                (
                                {doc.daysLeft < 0
                                  ? `${Math.abs(doc.daysLeft)}d overdue`
                                  : `${doc.daysLeft}d left`}
                                )
                              </span>
                            </p>
                          </div>
                        </div>

                        <span
                          className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border whitespace-nowrap ${style.badge}`}
                        >
                          {style.label}
                        </span>
                      </div>

                      <div className="mt-3 pt-3 border-t border-slate-100 flex items-center gap-2">
                        <button
                          onClick={() => setSelectedDoc(doc)}
                          className="flex-1 flex items-center justify-center gap-1.5 text-xs font-semibold py-2 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 transition"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          View Paper
                        </button>
                        {doc.status !== 'valid' && (
                          <button
                            onClick={() => handleRequestRenewal(doc.type)}
                            className="flex-1 flex items-center justify-center gap-1.5 text-xs font-semibold py-2 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 transition"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            Renew Now
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* Bottom Floating Add Button */}
        {!checkpointMode && (
          <div className="fixed bottom-5 left-1/2 -translate-x-1/2 w-full max-w-md px-5">
            <button
              onClick={() =>
                setRenewalToast('Upload modal connects to Supabase Storage next!')
              }
              className="w-full py-3.5 rounded-2xl bg-slate-900 text-white font-semibold text-sm shadow-lg flex items-center justify-center gap-2 hover:bg-slate-800 transition"
            >
              <Plus className="w-4 h-4" />
              Add Vehicle Document
            </button>
          </div>
        )}

        {/* Toast Notification */}
        {renewalToast && (
          <div className="fixed top-4 left-1/2 -translate-x-1/2 w-[90%] max-w-sm bg-slate-900 text-white text-xs font-medium px-4 py-3 rounded-xl shadow-xl z-50 text-center">
            {renewalToast}
          </div>
        )}

        {/* Quick Document Preview Modal */}
        {selectedDoc && (
          <div className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4">
            <div className="w-full max-w-sm bg-white text-slate-900 rounded-2xl p-5 shadow-2xl">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-bold text-base">{selectedDoc.type}</h3>
                <button
                  onClick={() => setSelectedDoc(null)}
                  className="p-1 rounded-full hover:bg-slate-100"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="h-48 rounded-xl bg-slate-100 border-2 border-dashed border-slate-300 flex flex-col items-center justify-center text-slate-500 text-xs">
                <FileText className="w-8 h-8 mb-2 text-slate-400" />
                <p>PDF / Image preview renders here</p>
                <p className="font-mono text-[11px] mt-1">{selectedDoc.refNumber}</p>
              </div>
              <button
                onClick={() => setSelectedDoc(null)}
                className="w-full mt-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold"
              >
                Close Preview
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
