import React, { useEffect, useState } from 'react';
import { X, Search, FileSpreadsheet, Loader2, Link2 } from 'lucide-react';
import {
  DriveFileSummary,
  searchDriveSpreadsheets,
  extractSpreadsheetId,
  AuthExpiredError,
} from '../services/bandRosterService';

interface DriveFilePickerModalProps {
  isOpen: boolean;
  accessToken: string;
  currentFileId?: string;
  initialCandidates?: DriveFileSummary[];
  onSelect: (file: DriveFileSummary) => void;
  onSelectById: (spreadsheetId: string) => void;
  onClose: () => void;
  onAuthExpired: () => void;
}

export const DriveFilePickerModal: React.FC<DriveFilePickerModalProps> = ({
  isOpen,
  accessToken,
  currentFileId,
  initialCandidates = [],
  onSelect,
  onSelectById,
  onClose,
  onAuthExpired,
}) => {
  const [sheetLinkInput, setSheetLinkInput] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [query, setQuery] = useState('Master List');
  const [files, setFiles] = useState<DriveFileSummary[]>(initialCandidates);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    const runSearch = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const results = await searchDriveSpreadsheets(accessToken, query);
        if (active) {
          setFiles(results);
        }
      } catch (err) {
        if (!active) return;
        if (err instanceof AuthExpiredError) {
          onAuthExpired();
          return;
        }
        setError(err instanceof Error ? err.message : 'Unable to search Google Drive.');
      } finally {
        if (active) setIsLoading(false);
      }
    };

    const timer = window.setTimeout(runSearch, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [isOpen, query, accessToken, onAuthExpired]);

  const handleOpenByLink = (e: React.FormEvent) => {
    e.preventDefault();
    const id = extractSpreadsheetId(sheetLinkInput);
    if (!id) {
      setLinkError('Enter a valid Google Sheets URL or spreadsheet ID.');
      return;
    }
    setLinkError(null);
    onSelectById(id);
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drive-picker-title"
    >
      <div className="w-full max-w-xl bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 id="drive-picker-title" className="font-display text-base font-semibold text-slate-900">
            Select Google Sheet
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close file selector"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 transition-colors focus-visible:outline-2 focus-visible:outline-blue-900"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Open directly by Google Sheets URL or ID */}
          <form onSubmit={handleOpenByLink} className="space-y-2">
            <label
              htmlFor="sheet-url-input"
              className="block text-xs font-semibold text-slate-700"
            >
              Open by Google Sheets URL or ID
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Link2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="sheet-url-input"
                  type="text"
                  value={sheetLinkInput}
                  onChange={(e) => {
                    setSheetLinkInput(e.target.value);
                    if (linkError) setLinkError(null);
                  }}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  className="w-full pl-9 pr-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-900 focus:ring-1 focus:ring-blue-900"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-900 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
              >
                Load Sheet
              </button>
            </div>
            {linkError && (
              <p className="text-xs text-red-700">{linkError}</p>
            )}
          </form>

          <div className="border-t border-slate-200 pt-4 space-y-3">
            <label
              htmlFor="drive-search-input"
              className="block text-xs font-semibold text-slate-700"
            >
              Or search accessible Drive spreadsheets
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="drive-search-input"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search Google Drive spreadsheets..."
                className="w-full pl-9 pr-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-900 focus:ring-1 focus:ring-blue-900"
              />
            </div>

            {error && (
              <div className="px-3 py-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md">
                {error}
              </div>
            )}

            <div className="max-h-56 overflow-y-auto border border-slate-200 rounded-md divide-y divide-slate-100">
              {isLoading ? (
                <div className="py-8 flex items-center justify-center gap-2 text-sm text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-900" />
                  <span>Searching Google Drive...</span>
                </div>
              ) : files.length === 0 ? (
                <div className="py-8 text-center text-sm text-slate-500">
                  No matching spreadsheets found in Google Drive search.
                </div>
              ) : (
                files.map((file) => {
                  const isSelected = file.id === currentFileId;
                  const modified = file.modifiedTime
                    ? new Date(file.modifiedTime).toLocaleDateString()
                    : null;
                  return (
                    <button
                      key={file.id}
                      type="button"
                      onClick={() => onSelect(file)}
                      className={`w-full text-left px-4 py-3 flex items-center justify-between gap-4 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-blue-900 ${
                        isSelected ? 'bg-blue-50/50' : 'bg-white'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <FileSpreadsheet className="w-4 h-4 text-blue-900 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">
                            {file.name}
                          </p>
                          <p className="text-xs text-slate-500 truncate">
                            {file.mimeType.includes('spreadsheet')
                              ? 'Google Sheet'
                              : 'Spreadsheet File'}
                            {modified ? ` · Modified ${modified}` : ''}
                          </p>
                        </div>
                      </div>
                      {isSelected && (
                        <span className="text-xs font-medium text-blue-900 shrink-0">
                          Current
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
