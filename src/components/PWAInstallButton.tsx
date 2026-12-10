import React, { useState } from 'react';
import { Smartphone, Share, PlusSquare, X, Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuideModal(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2 text-xs font-bold text-white shadow-sm transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
      >
        {isInstallable ? <Download size={15} /> : <Smartphone size={15} />}
        <span>{isIOS ? 'Install di iPhone' : 'Install di HP'}</span>
      </button>

      {showGuideModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 pt-[max(1rem,var(--safe-area-inset-top))] backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
        >
          <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-xl ring-1 ring-slate-200">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="pwa-install-title" className="text-lg font-extrabold text-slate-900">
                  {isIOS ? 'Install di iPhone / iPad' : 'Install Aplikasi di HP'}
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Pasang ke layar utama agar bisa dibuka seperti aplikasi native dan tetap jalan saat offline.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label="Tutup panduan install"
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X size={18} />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-3 text-sm text-slate-700">
                <li className="flex items-start gap-3 rounded-xl bg-slate-50 p-3">
                  <span className="num flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-xs font-bold text-white">
                    1
                  </span>
                  <span>
                    Buka halaman ini di <strong>Safari</strong>, lalu ketuk tombol{' '}
                    <strong className="inline-flex items-center gap-1">
                      <Share size={14} /> Bagikan (Share)
                    </strong>{' '}
                    di bilah bawah.
                  </span>
                </li>
                <li className="flex items-start gap-3 rounded-xl bg-slate-50 p-3">
                  <span className="num flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-xs font-bold text-white">
                    2
                  </span>
                  <span>
                    Gulir ke bawah lalu pilih{' '}
                    <strong className="inline-flex items-center gap-1">
                      <PlusSquare size={14} /> Tambah ke Layar Utama
                    </strong>{' '}
                    (Add to Home Screen).
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-3 text-sm text-slate-700">
                <li className="flex items-start gap-3 rounded-xl bg-slate-50 p-3">
                  <span className="num flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-xs font-bold text-white">
                    1
                  </span>
                  <span>
                    Buka link aplikasi ini di <strong>Google Chrome</strong> (Android) atau browser utama Anda.
                  </span>
                </li>
                <li className="flex items-start gap-3 rounded-xl bg-slate-50 p-3">
                  <span className="num flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-xs font-bold text-white">
                    2
                  </span>
                  <span>
                    Ketuk menu <strong>⋮ (titik tiga)</strong> di pojok kanan atas, lalu pilih{' '}
                    <strong>Install aplikasi</strong> atau <strong>Tambahkan ke layar utama</strong>.
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="mt-5 min-h-[44px] w-full rounded-xl bg-slate-900 py-3 text-sm font-bold text-white transition-colors hover:bg-slate-800"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </>
  );
};
