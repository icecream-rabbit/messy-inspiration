import React, { useEffect, useState } from 'react';
import {
  Archive,
  BookOpen,
  BookOpenCheck,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  History,
  Image as ImageIcon,
  LayoutGrid,
  Library,
  Link2,
  MessageSquare,
  NotebookPen,
  PenTool,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  StickyNote,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import {
  CanvasItemType,
  NavigationView,
  RecentActivityItem,
  SearchHit,
  SyncState,
  WorkspaceMode,
} from '../../types/models';
import { formatRelativeOrDate } from '../../utils/formatters';
import { PWAInstallButton } from './PWAInstallButton';
import { SyncStatusBadge } from './SyncStatusBadge';

interface LeftSidebarProps {
  workspaceMode: WorkspaceMode;
  activeView: NavigationView;
  onSelectView: (view: NavigationView) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  searchResults: SearchHit[];
  onSelectSearchResult: (hit: SearchHit) => void;
  recentItems: RecentActivityItem[];
  onSelectRecentItem: (item: RecentActivityItem) => void;
  onQuickCreateInspiration: (type: CanvasItemType) => void;
  syncState: SyncState;
  syncPendingCount: number;
  syncConflictCount: number;
  onOpenSyncSettings: () => void;
  onOpenNotices: () => void;
}

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  workspaceMode,
  activeView,
  onSelectView,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  searchQuery,
  onSearchChange,
  searchResults,
  onSelectSearchResult,
  recentItems,
  onSelectRecentItem,
  onQuickCreateInspiration,
  syncState,
  syncPendingCount,
  syncConflictCount,
  onOpenSyncSettings,
  onOpenNotices,
}) => {
  const { language, t } = useI18n();
  const [quickMenuOpen, setQuickMenuOpen] = useState(false);
  const [viewportStyle, setViewportStyle] = useState<React.CSSProperties>({});

  // Keep mobile drawer fitted inside the currently visible viewport when
  // Samsung Internet / Chrome toolbars expand, collapse, or keyboard opens.
  useEffect(() => {
    if (!mobileOpen) {
      setViewportStyle({});
      return;
    }
    const updateViewport = () => {
      if (window.innerWidth >= 768) {
        setViewportStyle({});
        return;
      }
      const vv = window.visualViewport;
      if (!vv) {
        setViewportStyle({});
        return;
      }
      setViewportStyle({
        height: `${Math.round(vv.height)}px`,
        top: `${Math.round(vv.offsetTop)}px`,
      });
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseMobile();
      }
    };
    updateViewport();
    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener('resize', updateViewport);
      vv.addEventListener('scroll', updateViewport);
    }
    window.addEventListener('resize', updateViewport);
    window.addEventListener('orientationchange', updateViewport);
    window.addEventListener('keydown', onKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      if (vv) {
        vv.removeEventListener('resize', updateViewport);
        vv.removeEventListener('scroll', updateViewport);
      }
      window.removeEventListener('resize', updateViewport);
      window.removeEventListener('orientationchange', updateViewport);
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [mobileOpen, onCloseMobile]);

  const navItems: Array<{
    id: NavigationView;
    label: string;
    sublabel?: string;
    icon: React.ComponentType<{ className?: string }>;
  }> =
    workspaceMode === 'ai'
      ? [
          { id: 'messy_space', label: t.nav.messySpace, icon: LayoutGrid },
          { id: 'creative_canvas', label: t.nav.creativeCanvas, icon: PenTool },
          {
            id: 'chat',
            label: t.nav.chatWithBuddies,
            sublabel: t.nav.chatWithBuddiesSub,
            icon: MessageSquare,
          },
          { id: 'archive', label: t.nav.archive, icon: Archive },
          { id: 'research_library', label: t.nav.researchLibrary, icon: BookOpenCheck },
          { id: 'preview', label: t.nav.creativePreview, icon: BookOpen },
          { id: 'settings', label: t.nav.settings, icon: Settings },
        ]
      : [
          { id: 'messy_space', label: t.nav.messySpace, icon: LayoutGrid },
          { id: 'creative_canvas', label: t.nav.creativeCanvas, icon: PenTool },
          { id: 'preview', label: t.nav.creativePreview, icon: BookOpen },
          { id: 'versions', label: t.nav.versions, icon: History },
          { id: 'references', label: t.nav.references, icon: Library },
          { id: 'journal', label: t.nav.journal, icon: NotebookPen },
          { id: 'settings', label: t.nav.settings, icon: Settings },
        ];

  // Inside the mobile drawer we always render the expanded navigation layout
  const isCompactDesktop = collapsed && !mobileOpen;

  const handleQuickAdd = (type: CanvasItemType) => {
    setQuickMenuOpen(false);
    onQuickCreateInspiration(type);
    onCloseMobile();
  };

  return (
    <>
      {mobileOpen && (
        <div
          style={viewportStyle}
          className="md:hidden fixed inset-x-0 top-0 h-[100dvh] z-40 bg-black/40 backdrop-blur-[1px]"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label={t.nav.mainNavAria}
        style={mobileOpen ? viewportStyle : undefined}
        className={`${
          mobileOpen
            ? 'fixed left-0 top-0 h-[100dvh] z-50 w-[85vw] max-w-[300px] flex overflow-hidden shadow-xl'
            : 'hidden md:flex md:relative'
        } ${
          isCompactDesktop ? 'md:w-[68px]' : 'md:w-[264px]'
        } md:static md:inset-auto md:z-auto md:h-full md:shadow-none md:overflow-visible flex-col shrink-0 bg-[#EFECE5] dark:bg-[#191A18] border-r border-[#1E1F1C]/10 dark:border-white/10 transition-[width] duration-200 select-none`}
      >
        {/* Top Brand Header + Collapse / Close Controls */}
        <div
          className={`shrink-0 flex items-center gap-2 border-b border-[#1E1F1C]/8 dark:border-white/10 ${
            isCompactDesktop
              ? 'justify-center px-3 pt-3.5 pb-3'
              : 'justify-between px-3.5 md:px-4 pt-[max(0.625rem,env(safe-area-inset-top))] md:pt-4 pb-2.5 md:pb-3'
          }`}
        >
          {!isCompactDesktop ? (
            <div className="min-w-0">
              <h1 className="text-[15px] font-bold tracking-tight text-[#1E1F1C] dark:text-[#ECEAE4] truncate">
                {t.app.name}
              </h1>
              <p className="text-[11px] text-[#66645E] dark:text-[#9D9A93] truncate mt-0.5">
                {t.app.tagline}
              </p>
            </div>
          ) : (
            <img
              src="/assets/aistudio/Icon_85969062.png"
              alt={t.app.name}
              title={`${t.app.name} — ${t.app.tagline}`}
              className="w-9 h-9 object-contain shrink-0 block"
            />
          )}

          {mobileOpen && (
            <button
              type="button"
              onClick={onCloseMobile}
              title={t.nav.closeNavDrawer}
              aria-label={t.nav.closeNavDrawer}
              className="md:hidden min-w-[40px] min-h-[40px] flex items-center justify-center rounded-md text-[#5D5B55] dark:text-[#A8A49B] hover:text-[#1E1F1C] dark:hover:text-white hover:bg-[#1E1F1C]/6 dark:hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          {!isCompactDesktop && (
            <button
              type="button"
              onClick={onToggleCollapse}
              title={t.nav.collapseSidebar}
              aria-label={t.nav.collapseSidebar}
              className="hidden md:flex p-1.5 rounded-md text-[#5D5B55] dark:text-[#A8A49B] hover:text-[#1E1F1C] dark:hover:text-white hover:bg-[#1E1F1C]/6 dark:hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}
        </div>

        {isCompactDesktop && (
          <div className="shrink-0 hidden md:flex justify-center py-2 border-b border-[#1E1F1C]/8 dark:border-white/10">
            <button
              type="button"
              onClick={onToggleCollapse}
              title={t.nav.expandSidebar}
              aria-label={t.nav.expandSidebar}
              className="p-2 rounded-md text-[#5D5B55] dark:text-[#A8A49B] hover:text-[#1E1F1C] dark:hover:text-white hover:bg-[#1E1F1C]/6 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Unified scrollable body on mobile (< md); fixed structure with scrollable recents on md+ */}
        <div className="flex-1 min-h-0 flex flex-col overflow-y-auto overscroll-contain md:overflow-visible">
        {/* Primary Action: Add Inspiration */}
        <div className="shrink-0 px-3 pt-2.5 pb-1.5 md:pt-3 md:pb-2 relative">
          <button
            type="button"
            onClick={() => {
              if (isCompactDesktop) {
                onQuickCreateInspiration('note');
              } else {
                setQuickMenuOpen((prev) => !prev);
              }
            }}
            title={t.nav.addInspiration}
            className={`w-full flex items-center justify-center gap-2 rounded-lg bg-[#2F5E4E] hover:bg-[#264D40] text-white font-medium text-sm transition-colors cursor-pointer ${
              isCompactDesktop ? 'h-10 px-0' : 'py-2 px-3'
            }`}
          >
            <Plus className="w-4 h-4 shrink-0" />
            {!isCompactDesktop && (
              <span className="whitespace-nowrap">{t.nav.addInspiration}</span>
            )}
          </button>

          {quickMenuOpen && !isCompactDesktop && (
            <div className="absolute left-3 right-3 top-[54px] z-30 rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 shadow-lg py-1.5 text-sm">
              <button
                type="button"
                onClick={() => handleQuickAdd('note')}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#F6F5F0] dark:hover:bg-white/8 transition-colors cursor-pointer"
              >
                <StickyNote className="w-4 h-4 text-[#8C6D3F]" />
                <span>{t.nav.quickNote}</span>
              </button>
              <button
                type="button"
                onClick={() => handleQuickAdd('long_note')}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#F6F5F0] dark:hover:bg-white/8 transition-colors cursor-pointer"
              >
                <FileText className="w-4 h-4 text-[#2F5E4E] dark:text-[#6BAF96]" />
                <span>{t.nav.quickLongNote}</span>
              </button>
              <button
                type="button"
                onClick={() => handleQuickAdd('image')}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#F6F5F0] dark:hover:bg-white/8 transition-colors cursor-pointer"
              >
                <ImageIcon className="w-4 h-4 text-[#4C6473] dark:text-[#7DA4B8]" />
                <span>{t.nav.quickImage}</span>
              </button>
              <button
                type="button"
                onClick={() => handleQuickAdd('document')}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#F6F5F0] dark:hover:bg-white/8 transition-colors cursor-pointer"
              >
                <FileText className="w-4 h-4 text-[#6B5B53] dark:text-[#A8948A]" />
                <span>{t.nav.quickDocument}</span>
              </button>
              <button
                type="button"
                onClick={() => handleQuickAdd('url')}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#F6F5F0] dark:hover:bg-white/8 transition-colors cursor-pointer"
              >
                <Link2 className="w-4 h-4 text-[#5D5B55] dark:text-[#A8A49B]" />
                <span>{t.nav.quickUrl}</span>
              </button>
            </div>
          )}
        </div>

        {/* Search Input */}
        {!isCompactDesktop ? (
          <div className="shrink-0 px-3 pb-1.5 md:pb-2 relative">
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-[#6E6C66] dark:text-[#9D9A93] absolute left-2.5 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={
                  workspaceMode === 'anti_ai'
                    ? t.nav.searchPlaceholderAntiAi
                    : t.nav.searchPlaceholder
                }
                aria-label={
                  workspaceMode === 'anti_ai'
                    ? t.nav.searchAriaAntiAi
                    : t.nav.searchAria
                }
                className="w-full pl-8 pr-7 py-1.5 text-xs rounded-md bg-white/80 dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] placeholder:text-[#8A8780] focus:outline-none focus:border-[#2F5E4E] focus:bg-white dark:focus:bg-[#2A2C29] transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label={t.nav.clearSearchAria}
                  className="absolute right-2 text-[#6E6C66] dark:text-[#9D9A93] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {searchQuery.trim().length > 0 && (
              <div className="mt-1.5 max-h-56 overflow-y-auto overscroll-contain rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 shadow-md divide-y divide-[#1E1F1C]/6 dark:divide-white/8">
                {searchResults.length === 0 ? (
                  <div className="px-3 py-3 text-xs text-[#6E6C66] dark:text-[#9D9A93]">
                    {t.nav.noSearchMatches(searchQuery)}
                  </div>
                ) : (
                  searchResults.map((hit) => (
                    <button
                      key={hit.id}
                      type="button"
                      onClick={() => {
                        onSelectSearchResult(hit);
                        onCloseMobile();
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-[#F6F5F0] dark:hover:bg-white/6 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4] truncate">
                          {hit.title}
                        </span>
                        <span className="text-[10px] text-[#6E6C66] dark:text-[#9D9A93] shrink-0">
                          {hit.viewLabel}
                        </span>
                      </div>
                      {hit.snippet && (
                        <p className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] truncate mt-0.5">
                          {hit.snippet}
                        </p>
                      )}
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="shrink-0 px-3 pb-2 flex justify-center">
            <button
              type="button"
              onClick={onToggleCollapse}
              title={t.nav.expandToSearch}
              aria-label={t.nav.expandToSearch}
              className="p-2 rounded-md text-[#5D5B55] dark:text-[#A8A49B] hover:text-[#1E1F1C] dark:hover:text-white hover:bg-[#1E1F1C]/6 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Search className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Primary Navigation */}
        <nav aria-label={t.nav.viewSwitchAria} className="shrink-0 px-2.5 py-1 md:py-2 space-y-0.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectView(item.id);
                  onCloseMobile();
                }}
                title={item.sublabel ? `${item.label} (${item.sublabel})` : item.label}
                className={`w-full flex items-center gap-2.5 rounded-lg text-left transition-colors cursor-pointer ${
                  isCompactDesktop ? 'justify-center px-0 py-2.5' : 'px-3 py-2.5 md:py-2 min-h-[44px] md:min-h-0'
                } ${
                  isActive
                    ? 'bg-white dark:bg-[#272926] text-[#1E1F1C] dark:text-[#ECEAE4] font-semibold shadow-xs border border-[#1E1F1C]/8 dark:border-white/10'
                    : 'text-[#4F4D47] dark:text-[#B8B4AB] hover:bg-[#1E1F1C]/5 dark:hover:bg-white/6 hover:text-[#1E1F1C] dark:hover:text-white'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive
                      ? 'text-[#2F5E4E] dark:text-[#6BAF96]'
                      : 'text-[#6E6C66] dark:text-[#9D9A93]'
                  }`}
                />
                {!isCompactDesktop && (
                  <div className="min-w-0 flex-1">
                    <div className="text-[13.5px] leading-tight truncate">{item.label}</div>
                    {item.sublabel && (
                      <div className="text-[11px] text-[#75726B] dark:text-[#9D9A93] truncate mt-0.5">
                        {item.sublabel}
                      </div>
                    )}
                  </div>
                )}
              </button>
            );
          })}
        </nav>

        {/* Recently Used Section (natural flow on mobile to avoid nested scroll traps; independent scroll on md+) */}
        {!isCompactDesktop && (
          <div className="mt-1.5 md:mt-2 shrink-0 md:shrink md:flex-1 md:min-h-0 flex flex-col border-t border-[#1E1F1C]/8 dark:border-white/10 pt-2.5 md:pt-3 px-3 pb-2.5 md:pb-3">
            <div className="shrink-0 flex items-center gap-1.5 text-[11px] font-medium text-[#6E6C66] dark:text-[#9D9A93] px-1 mb-1.5 md:mb-2">
              <Clock className="w-3.5 h-3.5" />
              <span>{t.nav.recentlyUsed}</span>
            </div>
            <div className="md:flex-1 md:min-h-0 md:overflow-y-auto md:overscroll-contain space-y-1 pr-0.5">
              {recentItems.length === 0 ? (
                <p className="text-xs text-[#8A8780] dark:text-[#78756E] px-1 py-2">
                  {t.nav.noRecentItems}
                </p>
              ) : (
                recentItems.map((recent) => (
                  <button
                    key={`${recent.view}_${recent.targetId}`}
                    type="button"
                    onClick={() => {
                      onSelectRecentItem(recent);
                      onCloseMobile();
                    }}
                    className="w-full text-left px-2 py-1.5 rounded-md hover:bg-white/75 dark:hover:bg-white/6 transition-colors group cursor-pointer"
                  >
                    <div className="text-xs font-medium text-[#2A2B27] dark:text-[#ECEAE4] truncate group-hover:text-[#2F5E4E] dark:group-hover:text-[#78C4A8]">
                      {recent.title || t.app.unnamedFragment}
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-[#7A7770] dark:text-[#9D9A93] mt-0.5">
                      <span className="truncate">{recent.subtitle}</span>
                      <span aria-hidden="true">·</span>
                      <span className="shrink-0 font-tabular">
                        {formatRelativeOrDate(recent.updatedAt, language)}
                      </span>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        )}

        {/* Quiet Sync Status, Notices Link & Optional PWA Install Footer */}
        <div className="mt-auto shrink-0 px-2.5 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:py-2.5 border-t border-[#1E1F1C]/8 dark:border-white/10 space-y-1 md:space-y-1.5">
          <SyncStatusBadge
            state={syncState}
            pendingCount={syncPendingCount}
            conflictCount={syncConflictCount}
            compact={isCompactDesktop}
            onClick={() => {
              onOpenSyncSettings();
              onCloseMobile();
            }}
          />
          <button
            type="button"
            onClick={() => {
              onOpenNotices();
              onCloseMobile();
            }}
            title={t.nav.noticesBtn}
            aria-label={t.nav.noticesBtn}
            className={`w-full flex items-center gap-2 rounded-lg text-[11.5px] text-[#5D5B55] dark:text-[#A8A49B] hover:text-[#1E1F1C] dark:hover:text-white hover:bg-[#1E1F1C]/5 dark:hover:bg-white/6 transition-colors cursor-pointer ${
              isCompactDesktop ? 'justify-center px-0 py-1.5' : 'px-2.5 py-2 md:py-1.5 min-h-[40px] md:min-h-0'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-[#2F5E4E] dark:text-[#78C4A8]" />
            {!isCompactDesktop && <span className="truncate">{t.nav.noticesBtn}</span>}
          </button>
          <PWAInstallButton compact={isCompactDesktop} />
        </div>
        </div>
      </aside>
    </>
  );
};
