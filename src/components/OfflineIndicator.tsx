import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 right-4 z-40 mx-auto flex max-w-md items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 py-2.5 text-xs font-bold text-white shadow-lg"
    >
      <WifiOff size={15} className="shrink-0" />
      <span>Mode Offline — Data tersimpan lokal dan tetap bisa digunakan.</span>
    </div>
  );
};
