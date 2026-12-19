import React from 'react';
import { FolderSearch, Table2, ShieldCheck } from 'lucide-react';

interface SignedOutScreenProps {
  onSignIn: () => void;
  isSigningIn: boolean;
  notice: string | null;
}

export const SignedOutScreen: React.FC<SignedOutScreenProps> = ({
  onSignIn,
  isSigningIn,
  notice,
}) => {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            EWPS Band 2027
          </span>
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-500">
            <span className="whitespace-nowrap shrink-0">TB27</span>
            <span className="whitespace-nowrap shrink-0">IB27</span>
            <span className="whitespace-nowrap shrink-0">SB27</span>
          </nav>
          <div className="shrink-0">
            <button
              type="button"
              onClick={onSignIn}
              disabled={isSigningIn}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-900 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-900"
            >
              {isSigningIn ? 'Signing in...' : 'Sign In'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Connect Workspace */}
      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-4xl bg-white border border-slate-200 rounded-lg overflow-hidden grid grid-cols-1 md:grid-cols-12">
          {/* Left Column: Context & Action */}
          <div className="md:col-span-7 p-8 md:p-10 flex flex-col justify-between gap-8">
            <div>
              <p className="text-xs font-medium text-blue-900 tracking-wide mb-3">
                EWPS Band · 2027 Ensemble Directory
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight text-balance mb-4">
                Connect Google Drive to view the 2027 band roster
              </h1>
              <p className="text-sm sm:text-base text-slate-600 leading-relaxed mb-6">
                Sign in with your Google account to read the shared{' '}
                <span className="font-medium text-slate-900">
                  EWPS Band \ EWPS Band 2027 \ Master List 2027
                </span>{' '}
                spreadsheet and display the member table for TB27, IB27, and SB27.
              </p>

              {notice && (
                <div
                  role="alert"
                  className="mb-6 px-4 py-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-md"
                >
                  {notice}
                </div>
              )}

              <button
                type="button"
                onClick={onSignIn}
                disabled={isSigningIn}
                className="gsi-material-button"
              >
                <div className="gsi-material-button-state" />
                <div className="gsi-material-button-content-wrapper">
                  <div className="gsi-material-button-icon">
                    <svg
                      version="1.1"
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 48 48"
                      className="block w-5 h-5"
                      aria-hidden="true"
                    >
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                      <path fill="none" d="M0 0h48v48H0z" />
                    </svg>
                  </div>
                  <span className="gsi-material-button-contents">
                    {isSigningIn ? 'Signing in with Google...' : 'Sign in with Google'}
                  </span>
                  <span className="sr-only">Sign in with Google</span>
                </div>
              </button>
            </div>

            <div className="pt-6 border-t border-slate-100 text-xs text-slate-500">
              Access is strictly read-only · Requires permission to view the shared EWPS Band folder
            </div>
          </div>

          {/* Right Column: What Connecting Unlocks */}
          <div className="md:col-span-5 bg-slate-50 border-t md:border-t-0 md:border-l border-slate-200 p-8 flex flex-col justify-center gap-6">
            <h2 className="text-xs font-semibold text-slate-700 tracking-wide">
              What this workspace accesses
            </h2>

            <div className="space-y-5">
              <div className="flex items-start gap-3">
                <FolderSearch className="w-4 h-4 text-blue-900 mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-slate-900">
                    Direct Master List Access
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    Connects directly to the shared <span className="font-mono-tabular">Master List 2027</span> spreadsheet.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Table2 className="w-4 h-4 text-blue-900 mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-slate-900">
                    TB27, IB27 &amp; SB27 Roster Table
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    Reads Google Sheets or Excel tabs and formats all three ensemble lists into one searchable table.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <ShieldCheck className="w-4 h-4 text-blue-900 mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-slate-900">
                    Read-Only Session
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    Never modifies spreadsheets or stores access tokens in browser storage.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
