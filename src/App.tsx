import { useCallback, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import { Loader2 } from 'lucide-react';
import {
  clearAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from './services/googleAuth';
import {
  AuthExpiredError,
  DriveFileSummary,
  ResolvedRosterResult,
  loadBandRosterFromFile,
  loadMasterListBandRoster,
  loadSpreadsheetById,
} from './services/bandRosterService';
import { SignedOutScreen } from './components/SignedOutScreen';
import { BandRosterWorkspace } from './components/BandRosterWorkspace';

export default function App() {
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [roster, setRoster] = useState<ResolvedRosterResult | null>(null);
  const [isLoadingRoster, setIsLoadingRoster] = useState(false);
  const [rosterError, setRosterError] = useState<string | null>(null);

  const handleSessionExpired = useCallback(() => {
    clearAccessToken();
    setToken(null);
    setNeedsAuth(true);
    setRoster(null);
    setRosterError(null);
    setAuthNotice('Your Google Drive session expired. Please sign in again to continue.');
  }, []);

  const fetchMasterRoster = useCallback(
    async (accessToken: string) => {
      setIsLoadingRoster(true);
      setRosterError(null);
      try {
        const result = await loadMasterListBandRoster(accessToken);
        setRoster(result);
      } catch (err) {
        if (err instanceof AuthExpiredError) {
          handleSessionExpired();
          return;
        }
        setRosterError(
          err instanceof Error
            ? err.message
            : 'Unable to load Master List 2027 from Google Drive.'
        );
      } finally {
        setIsLoadingRoster(false);
      }
    },
    [handleSessionExpired]
  );

  const fetchSpecificFileRoster = useCallback(
    async (file: DriveFileSummary, accessToken: string) => {
      setIsLoadingRoster(true);
      setRosterError(null);
      try {
        const result = await loadBandRosterFromFile(
          file,
          ['Google Drive', file.name],
          accessToken,
          roster?.candidateFiles
        );
        setRoster(result);
      } catch (err) {
        if (err instanceof AuthExpiredError) {
          handleSessionExpired();
          return;
        }
        setRosterError(
          err instanceof Error
            ? err.message
            : `Unable to read "${file.name}" from Google Drive.`
        );
      } finally {
        setIsLoadingRoster(false);
      }
    },
    [handleSessionExpired, roster?.candidateFiles]
  );

  const fetchSpreadsheetById = useCallback(
    async (spreadsheetId: string, accessToken: string) => {
      setIsLoadingRoster(true);
      setRosterError(null);
      try {
        const result = await loadSpreadsheetById(spreadsheetId, accessToken);
        setRoster(result);
      } catch (err) {
        if (err instanceof AuthExpiredError) {
          handleSessionExpired();
          return;
        }
        setRosterError(
          err instanceof Error
            ? err.message
            : 'Unable to load the selected spreadsheet.'
        );
      } finally {
        setIsLoadingRoster(false);
      }
    },
    [handleSessionExpired]
  );

  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, accessToken) => {
        setUser(signedInUser);
        setToken(accessToken);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      () => {
        setUser(null);
        setToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, []);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      const result = await googleSignIn();
      setToken(result.accessToken);
      setUser(result.user);
      setNeedsAuth(false);
      await fetchMasterRoster(result.accessToken);
    } catch (err) {
      const message =
        err instanceof Error && err.message.includes('popup')
          ? 'Sign-in pop-up was closed or blocked. Please allow pop-ups and try again.'
          : 'Sign-in was cancelled or failed. Please try again.';
      setAuthNotice(message);
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    setUser(null);
    setToken(null);
    setRoster(null);
    setRosterError(null);
    setAuthNotice(null);
    setNeedsAuth(true);
  };

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex items-center gap-2.5 text-sm text-slate-600">
          <Loader2 className="w-4 h-4 animate-spin text-blue-900" />
          <span>Checking session...</span>
        </div>
      </div>
    );
  }

  if (needsAuth || !token) {
    return (
      <SignedOutScreen
        onSignIn={handleLogin}
        isSigningIn={isLoggingIn}
        notice={authNotice}
      />
    );
  }

  return (
    <BandRosterWorkspace
      user={user}
      accessToken={token}
      roster={roster}
      isLoading={isLoadingRoster}
      error={rosterError}
      onRefresh={() => {
        if (roster?.file?.id) {
          fetchSpreadsheetById(roster.file.id, token);
        } else {
          fetchMasterRoster(token);
        }
      }}
      onSelectFile={(file) => fetchSpecificFileRoster(file, token)}
      onSelectById={(spreadsheetId) => fetchSpreadsheetById(spreadsheetId, token)}
      onSignOut={handleSignOut}
      onAuthExpired={handleSessionExpired}
    />
  );
}
