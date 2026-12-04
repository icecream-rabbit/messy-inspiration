import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CloudOff,
  HardDrive,
  RefreshCw,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import { SyncState } from '../../types/models';

interface SyncStatusBadgeProps {
  state: SyncState;
  pendingCount: number;
  conflictCount?: number;
  compact?: boolean;
  onClick?: () => void;
}

export const SyncStatusBadge: React.FC<SyncStatusBadgeProps> = ({
  state,
  pendingCount,
  conflictCount = 0,
  compact = false,
  onClick,
}) => {
  const { t } = useI18n();

  const label =
    state === 'syncing'
      ? t.sync.syncing
      : state === 'synced'
        ? t.sync.synced
        : state === 'sync_failed'
          ? t.sync.syncFailed
          : state === 'offline'
            ? t.sync.offline
            : t.sync.savedLocally;

  const Icon =
    state === 'syncing'
      ? RefreshCw
      : state === 'synced'
        ? CheckCircle2
        : state === 'sync_failed'
          ? AlertCircle
          : state === 'offline'
            ? CloudOff
            : HardDrive;

  const toneClass =
    state === 'sync_failed' || conflictCount > 0
      ? 'text-amber-800 dark:text-amber-300 bg-amber-50/90 dark:bg-amber-950/40 border-amber-300/60 dark:border-amber-800/60'
      : state === 'offline'
        ? 'text-[#5D5B55] dark:text-[#C2BEB5] bg-[#E8E4DA]/90 dark:bg-[#272926] border-[#1E1F1C]/12 dark:border-white/12'
        : state === 'synced'
          ? 'text-[#2F5E4E] dark:text-[#78C4A8] bg-[#EBF2EF]/80 dark:bg-[#1E2B25] border-[#2F5E4E]/20'
          : 'text-[#4F4D47] dark:text-[#B8B4AB] bg-white/75 dark:bg-[#232421] border-[#1E1F1C]/10 dark:border-white/12';

  const titleText =
    pendingCount > 0 ? `${label} · ${t.sync.pendingCount(pendingCount)}` : label;

  return (
    <button
      type="button"
      onClick={onClick}
      title={titleText}
      aria-label={titleText}
      className={`flex items-center gap-1.5 rounded-md border text-[11px] font-medium transition-colors cursor-pointer ${toneClass} ${
        compact ? 'justify-center p-1.5 w-full' : 'px-2.5 py-1.5 w-full justify-between'
      }`}
    >
      <span className="flex items-center gap-1.5 min-w-0">
        <Icon
          className={`w-3.5 h-3.5 shrink-0 ${state === 'syncing' ? 'animate-spin' : ''}`}
        />
        {!compact && <span className="truncate">{label}</span>}
      </span>
      {!compact && (pendingCount > 0 || conflictCount > 0) && (
        <span className="text-[10px] font-tabular opacity-85 shrink-0">
          {conflictCount > 0 ? `${conflictCount}!` : t.sync.pendingCount(pendingCount)}
        </span>
      )}
    </button>
  );
};
