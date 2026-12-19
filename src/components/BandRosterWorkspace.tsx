import React, { useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Search,
  RefreshCw,
  Download,
  Copy,
  Check,
  FolderOpen,
  AlertCircle,
  ExternalLink,
  X,
} from 'lucide-react';
import {
  BAND_CODES,
  BandCode,
  BandMember,
  DriveFileSummary,
  ResolvedRosterResult,
} from '../services/bandRosterService';
import { DriveFilePickerModal } from './DriveFilePickerModal';

type BandFilter = 'ALL' | BandCode;
type ViewMode = 'columns' | 'unified';
type SortOrder = 'sheet' | 'asc' | 'desc';

interface BandRosterWorkspaceProps {
  user: User | null;
  accessToken: string;
  roster: ResolvedRosterResult | null;
  isLoading: boolean;
  error: string | null;
  onRefresh: () => void;
  onSelectFile: (file: DriveFileSummary) => void;
  onSelectById: (spreadsheetId: string) => void;
  onSignOut: () => void;
  onAuthExpired: () => void;
}

export const BandRosterWorkspace: React.FC<BandRosterWorkspaceProps> = ({
  user,
  accessToken,
  roster,
  isLoading,
  error,
  onRefresh,
  onSelectFile,
  onSelectById,
  onSignOut,
  onAuthExpired,
}) => {
  const [activeBand, setActiveBand] = useState<BandFilter>('ALL');
  const [viewMode, setViewMode] = useState<ViewMode>('columns');
  const [sortOrder, setSortOrder] = useState<SortOrder>('sheet');
  const [searchQuery, setSearchQuery] = useState('');
  const [copied, setCopied] = useState(false);
  const [isPickerOpen, setIsPickerOpen] = useState(false);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const sortMembers = (list: BandMember[]): BandMember[] => {
    if (sortOrder === 'sheet') return list;
    return [...list].sort((a, b) => {
      const cmp = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      return sortOrder === 'asc' ? cmp : -cmp;
    });
  };

  const filterMembers = (list: BandMember[]): BandMember[] => {
    if (!normalizedQuery) return list;
    return list.filter((m) => {
      return (
        m.name.toLowerCase().includes(normalizedQuery) ||
        m.band.toLowerCase().includes(normalizedQuery) ||
        (m.instrument && m.instrument.toLowerCase().includes(normalizedQuery)) ||
        (m.className && m.className.toLowerCase().includes(normalizedQuery))
      );
    });
  };

  const filteredByBand = useMemo(() => {
    if (!roster) {
      return { TB27: [], IB27: [], SB27: [] } as Record<BandCode, BandMember[]>;
    }
    return {
      TB27: sortMembers(filterMembers(roster.membersByBand.TB27)),
      IB27: sortMembers(filterMembers(roster.membersByBand.IB27)),
      SB27: sortMembers(filterMembers(roster.membersByBand.SB27)),
    };
  }, [roster, normalizedQuery, sortOrder]);

  const unifiedList = useMemo(() => {
    if (activeBand === 'ALL') {
      const combined = [
        ...filteredByBand.TB27,
        ...filteredByBand.IB27,
        ...filteredByBand.SB27,
      ];
      return sortOrder === 'sheet' ? combined : sortMembers(combined);
    }
    return filteredByBand[activeBand];
  }, [activeBand, filteredByBand, sortOrder]);

  const hasInstrumentColumn = useMemo(
    () => unifiedList.some((m) => Boolean(m.instrument)),
    [unifiedList]
  );
  const hasClassColumn = useMemo(
    () => unifiedList.some((m) => Boolean(m.className)),
    [unifiedList]
  );

  const maxColumnRows = useMemo(
    () =>
      Math.max(
        filteredByBand.TB27.length,
        filteredByBand.IB27.length,
        filteredByBand.SB27.length
      ),
    [filteredByBand]
  );

  const handleCopyNames = async () => {
    if (!roster) return;
    let text = '';
    if (activeBand === 'ALL' && viewMode === 'columns') {
      text = BAND_CODES.map((band) => {
        const names = filteredByBand[band].map((m) => m.name).join('\n');
        return `${band} (${filteredByBand[band].length})\n${names}`;
      }).join('\n\n');
    } else {
      text = unifiedList.map((m) => `${m.name}\t${m.band}`).join('\n');
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleExportCsv = () => {
    if (!roster) return;
    const escapeCsv = (val: string) => `"${val.replace(/"/g, '""')}"`;

    let csvContent = '';
    if (activeBand === 'ALL' && viewMode === 'columns') {
      const rows: string[] = ['#,TB27,IB27,SB27'];
      for (let i = 0; i < maxColumnRows; i++) {
        const tb = filteredByBand.TB27[i]?.name ?? '';
        const ib = filteredByBand.IB27[i]?.name ?? '';
        const sb = filteredByBand.SB27[i]?.name ?? '';
        rows.push([String(i + 1), escapeCsv(tb), escapeCsv(ib), escapeCsv(sb)].join(','));
      }
      csvContent = rows.join('\n');
    } else {
      const headers = ['#', 'Name', 'Ensemble'];
      if (hasInstrumentColumn) headers.push('Instrument');
      if (hasClassColumn) headers.push('Class');
      const rows: string[] = [headers.join(',')];
      unifiedList.forEach((m, idx) => {
        const cols = [String(idx + 1), escapeCsv(m.name), escapeCsv(m.band)];
        if (hasInstrumentColumn) cols.push(escapeCsv(m.instrument ?? ''));
        if (hasClassColumn) cols.push(escapeCsv(m.className ?? ''));
        rows.push(cols.join(','));
      });
      csvContent = rows.join('\n');
    }

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download =
      activeBand === 'ALL'
        ? 'ewps-band-2027-roster.csv'
        : `ewps-band-2027-${activeBand.toLowerCase()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const navItems: Array<{ key: BandFilter; label: string }> = [
    { key: 'ALL', label: 'All Ensembles' },
    { key: 'TB27', label: 'TB27' },
    { key: 'IB27', label: 'IB27' },
    { key: 'SB27', label: 'SB27' },
  ];

  const isSideBySideView = activeBand === 'ALL' && viewMode === 'columns';
  const totalVisible =
    activeBand === 'ALL'
      ? filteredByBand.TB27.length +
        filteredByBand.IB27.length +
        filteredByBand.SB27.length
      : filteredByBand[activeBand].length;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar (Strict 3-Zone Contract) */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            EWPS Band 2027
          </span>

          <nav aria-label="Ensemble Filter" className="hidden md:flex items-center gap-6">
            {navItems.map((item) => {
              const isActive = activeBand === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveBand(item.key)}
                  className={`py-1 text-sm font-medium transition-colors border-b-2 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-900 ${
                    isActive
                      ? 'text-blue-900 border-blue-900'
                      : 'text-slate-600 border-transparent hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={onSignOut}
              title={user?.email ?? 'Sign out'}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-900"
            >
              Sign Out
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-8 space-y-6">
        {/* Source Path & File Controls */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>
                {roster?.resolvedPath.join(' / ') ??
                  'EWPS Band / EWPS Band 2027 / Master List 2027'}
              </span>
              {user?.email && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{user.email}</span>
                </>
              )}
              {roster?.file.modifiedTime && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    Updated{' '}
                    {new Date(roster.file.modifiedTime).toLocaleDateString()}
                  </span>
                </>
              )}
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight text-balance">
              Band Member Roster
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {roster?.file.webViewLink && (
              <a
                href={roster.file.webViewLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                <span>Open Sheet</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
            <button
              type="button"
              onClick={() => setIsPickerOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Select File</span>
            </button>
            <button
              type="button"
              onClick={onRefresh}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-900 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`}
              />
              <span>{isLoading ? 'Syncing...' : 'Refresh'}</span>
            </button>
          </div>
        </div>

        {/* Mobile Ensemble Filter Row */}
        <div className="flex md:hidden items-center gap-1 p-1 bg-slate-100 rounded-md border border-slate-200 overflow-x-auto">
          {navItems.map((item) => {
            const isActive = activeBand === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveBand(item.key)}
                className={`flex-1 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {/* 4-Column Summary Strip (Single Elevation, Zero Pills) */}
        <section
          aria-label="Ensemble Counts"
          className="bg-white border border-slate-200 rounded-lg grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200"
        >
          <div className="px-5 py-4">
            <p className="text-xs font-medium text-slate-500">Total Members</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900 font-mono-tabular">
              {isLoading ? '—' : roster?.allMembers.length ?? 0}
            </p>
          </div>
          {BAND_CODES.map((band) => {
            const count = roster?.membersByBand[band].length ?? 0;
            const isSelected = activeBand === band;
            return (
              <button
                key={band}
                type="button"
                onClick={() =>
                  setActiveBand((prev) => (prev === band ? 'ALL' : band))
                }
                className={`px-5 py-4 text-left transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-blue-900 ${
                  isSelected ? 'bg-blue-50/40' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-500">
                    {band}
                  </span>
                  {isSelected && (
                    <span className="text-xs font-medium text-blue-900">
                      Filtered
                    </span>
                  )}
                </div>
                <p className="mt-1 text-2xl font-semibold text-slate-900 font-mono-tabular">
                  {isLoading ? '—' : count}
                </p>
              </button>
            );
          })}
        </section>

        {/* Error Alert */}
        {error && (
          <div
            role="alert"
            className="bg-white border border-red-200 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-900">
                  Unable to load Master List 2027
                </p>
                <p className="text-sm text-slate-600">{error}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsPickerOpen(true)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
              >
                Browse Drive
              </button>
              <button
                type="button"
                onClick={onRefresh}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-900 rounded-md hover:bg-blue-800 whitespace-nowrap"
              >
                Retry
              </button>
            </div>
          </div>
        )}

        {/* Table Toolbar */}
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Search */}
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search names, instruments, or class..."
                aria-label="Search band members"
                className="w-full pl-9 pr-8 py-1.5 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:bg-white focus:border-blue-900 focus:ring-1 focus:ring-blue-900"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Controls */}
            <div className="flex flex-wrap items-center gap-2">
              {activeBand === 'ALL' && (
                <div
                  role="group"
                  aria-label="Table Layout"
                  className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-md"
                >
                  <button
                    type="button"
                    onClick={() => setViewMode('columns')}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                      viewMode === 'columns'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    3-Column Table
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('unified')}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                      viewMode === 'unified'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Unified List
                  </button>
                </div>
              )}

              <select
                aria-label="Sort order"
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value as SortOrder)}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md focus:outline-none focus:border-blue-900"
              >
                <option value="sheet">Sheet Order</option>
                <option value="asc">Name A–Z</option>
                <option value="desc">Name Z–A</option>
              </select>

              <button
                type="button"
                onClick={handleCopyNames}
                disabled={!roster || totalVisible === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Names</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleExportCsv}
                disabled={!roster || totalVisible === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          {/* Table Content */}
          {isLoading ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 px-4 w-14 text-right font-mono-tabular">#</th>
                    <th className="py-2.5 px-4">TB27</th>
                    <th className="py-2.5 px-4">IB27</th>
                    <th className="py-2.5 px-4">SB27</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {Array.from({ length: 8 }).map((_, idx) => (
                    <tr key={idx} className="h-10">
                      <td className="py-2.5 px-4 text-right">
                        <div className="h-3.5 w-5 bg-slate-100 rounded ml-auto animate-pulse" />
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="h-3.5 w-36 bg-slate-100 rounded animate-pulse" />
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="h-3.5 w-40 bg-slate-100 rounded animate-pulse" />
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="h-3.5 w-32 bg-slate-100 rounded animate-pulse" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : !roster ? (
            <div className="py-16 px-6 text-center space-y-3">
              <p className="text-sm font-medium text-slate-900">
                No spreadsheet loaded yet
              </p>
              <p className="text-xs text-slate-500">
                Click Refresh to search Google Drive or select a spreadsheet manually.
              </p>
            </div>
          ) : roster.allMembers.length === 0 ? (
            <div className="py-16 px-6 text-center space-y-3">
              <p className="text-sm font-semibold text-slate-900">
                No names found for TB27, IB27, or SB27 in “{roster.file.name}”
              </p>
              <p className="text-xs text-slate-500 max-w-lg mx-auto leading-relaxed">
                {roster.tabsInspected.length > 0
                  ? `Inspected sheet tabs: ${roster.tabsInspected.join(', ')}. Make sure tabs or columns are labeled TB27, IB27, or SB27.`
                  : 'The selected spreadsheet appears to be empty.'}
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setIsPickerOpen(true)}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-900 rounded-md hover:bg-blue-800 transition-colors"
                >
                  Select Another File
                </button>
              </div>
            </div>
          ) : totalVisible === 0 ? (
            <div className="py-14 px-6 text-center space-y-3">
              <p className="text-sm font-medium text-slate-900">
                No members match “{searchQuery}”
              </p>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="px-3.5 py-1.5 text-xs font-medium text-blue-900 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors"
              >
                Clear Search
              </button>
            </div>
          ) : isSideBySideView ? (
            /* 3-Column Side-by-Side Table: TB27 | IB27 | SB27 */
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse table-fixed min-w-[680px]">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200">
                    <th className="py-3 px-4 w-14 text-right text-xs font-semibold text-slate-500 font-mono-tabular">
                      #
                    </th>
                    {BAND_CODES.map((band) => (
                      <th
                        key={band}
                        className="py-3 px-4 text-xs font-semibold text-slate-900 border-l border-slate-200"
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <span>{band}</span>
                          <span className="text-xs font-normal text-slate-500 font-mono-tabular">
                            {filteredByBand[band].length} names
                          </span>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {Array.from({ length: maxColumnRows }).map((_, idx) => {
                    const tb = filteredByBand.TB27[idx];
                    const ib = filteredByBand.IB27[idx];
                    const sb = filteredByBand.SB27[idx];
                    return (
                      <tr
                        key={idx}
                        className="hover:bg-slate-50/80 transition-colors"
                      >
                        <td className="py-2.5 px-4 text-right text-xs text-slate-400 font-mono-tabular align-top">
                          {idx + 1}
                        </td>
                        {[tb, ib, sb].map((member, colIdx) => (
                          <td
                            key={colIdx}
                            className="py-2.5 px-4 border-l border-slate-100 align-top"
                          >
                            {member ? (
                              <div className="flex items-baseline justify-between gap-2">
                                <span className="font-medium text-slate-900">
                                  {member.name}
                                </span>
                                {(member.instrument || member.className) && (
                                  <span className="text-xs text-slate-500 shrink-0">
                                    {[member.instrument, member.className]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-300" aria-hidden="true">
                                —
                              </span>
                            )}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            /* Unified or Single-Band Table */
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4 w-14 text-right font-mono-tabular">
                      #
                    </th>
                    <th className="py-3 px-4">Name</th>
                    <th className="py-3 px-4 w-28">Ensemble</th>
                    {hasInstrumentColumn && (
                      <th className="py-3 px-4">Instrument</th>
                    )}
                    {hasClassColumn && <th className="py-3 px-4">Class</th>}
                    <th className="py-3 px-4 text-right">Source Tab</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {unifiedList.map((member, idx) => (
                    <tr
                      key={member.id}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="py-2.5 px-4 text-right text-xs text-slate-400 font-mono-tabular">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-900">
                        {member.name}
                      </td>
                      <td className="py-2.5 px-4 font-mono-tabular text-xs font-medium text-blue-900">
                        {member.band}
                      </td>
                      {hasInstrumentColumn && (
                        <td className="py-2.5 px-4 text-slate-600">
                          {member.instrument ?? '—'}
                        </td>
                      )}
                      {hasClassColumn && (
                        <td className="py-2.5 px-4 text-slate-600">
                          {member.className ?? '—'}
                        </td>
                      )}
                      <td className="py-2.5 px-4 text-right text-xs text-slate-500">
                        {member.sourceTab}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Table Footer Metadata */}
          {roster && roster.allMembers.length > 0 && (
            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>
                Showing{' '}
                <span className="font-mono-tabular font-medium text-slate-700">
                  {totalVisible}
                </span>{' '}
                of{' '}
                <span className="font-mono-tabular font-medium text-slate-700">
                  {roster.allMembers.length}
                </span>{' '}
                members
              </span>
              <span>
                Source: {roster.file.name}
                {roster.tabsInspected.length > 0
                  ? ` · Tabs: ${roster.tabsInspected.join(', ')}`
                  : ''}
              </span>
            </div>
          )}
        </div>
      </main>

      <DriveFilePickerModal
        isOpen={isPickerOpen}
        accessToken={accessToken}
        currentFileId={roster?.file.id}
        initialCandidates={roster?.candidateFiles}
        onSelect={(file) => {
          setIsPickerOpen(false);
          onSelectFile(file);
        }}
        onSelectById={(spreadsheetId) => {
          setIsPickerOpen(false);
          onSelectById(spreadsheetId);
        }}
        onClose={() => setIsPickerOpen(false)}
        onAuthExpired={onAuthExpired}
      />
    </div>
  );
};
