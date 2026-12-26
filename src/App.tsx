import { Suspense, lazy, useCallback, useEffect, useState, type ReactNode } from 'react';
import { api, getStudentToken, logoutStudentKeepalive } from './lib/api';
import type { VaultStatusResponse } from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PersistentBackdrop, type BackdropMode } from './components/PersistentBackdrop';
import type { StudentSectionView } from './components/StudentVaultPage';
import { ToastProvider } from './components/Toast';

const loadEntryGatePage = () =>
  import('./components/EntryGatePage').then((m) => ({ default: m.EntryGatePage }));
const loadStudentVaultPage = () =>
  import('./components/StudentVaultPage').then((m) => ({ default: m.StudentVaultPage }));
const loadAdminLoginPage = () =>
  import('./components/AdminLoginPage').then((m) => ({ default: m.AdminLoginPage }));
const loadMediaAdminPortal = () =>
  import('./components/MediaAdminPortal').then((m) => ({ default: m.MediaAdminPortal }));
const loadMasterAdminPortal = () =>
  import('./components/MasterAdminPortal').then((m) => ({ default: m.MasterAdminPortal }));

const EntryGatePage = lazy(loadEntryGatePage);
const StudentVaultPage = lazy(loadStudentVaultPage);
const AdminLoginPage = lazy(loadAdminLoginPage);
const MediaAdminPortal = lazy(loadMediaAdminPortal);
const MasterAdminPortal = lazy(loadMasterAdminPortal);

type AppRoute = '/' | '/media-admin' | '/master-admin';

function resolveRoute(pathname: string): AppRoute {
  if (pathname.startsWith('/master-admin')) return '/master-admin';
  if (pathname.startsWith('/media-admin')) return '/media-admin';
  return '/';
}

function RouteFallback() {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-x-clip">
      <div className="glass-panel relative z-10 flex h-16 w-16 items-center justify-center rounded-2xl">
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-white/20 border-t-[#E0BC87]" />
      </div>
    </div>
  );
}

function CampusVaultShell() {
  const [route, setRoute] = useState<AppRoute>(() => resolveRoute(window.location.pathname));
  const [studentView, setStudentView] = useState<StudentSectionView>('home');
  const [status, setStatus] = useState<VaultStatusResponse | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const [autoLockedNotice, setAutoLockedNotice] = useState(false);

  const navigate = useCallback((next: AppRoute) => {
    if (window.location.pathname !== next) {
      window.history.pushState({}, '', next);
    }
    if (next === '/') {
      setStudentView('home');
    }
    setRoute(next);
    window.scrollTo({ top: 0 });
  }, []);

  useEffect(() => {
    const onPop = () => {
      const next = resolveRoute(window.location.pathname);
      if (next === '/') {
        setStudentView('home');
      }
      setRoute(next);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const refreshStatus = useCallback(async () => {
    try {
      setBootError(null);
      const data = await api.getStatus();
      if (
        data.initialized &&
        data.passwordProtectionEnabled &&
        !data.adminAuthenticated &&
        data.studentAuthenticated &&
        !getStudentToken()
      ) {
        logoutStudentKeepalive();
        setStatus({
          ...data,
          studentAuthenticated: false,
        });
        return;
      }
      if (data.studentAuthenticated && getStudentToken()) {
        setAutoLockedNotice(false);
      }
      setStatus(data);
    } catch (err) {
      setBootError(err instanceof Error ? err.message : 'Unable to reach CSM Memory lane server.');
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  const autoLockWebsite = useCallback(() => {
    if (!getStudentToken()) return;
    logoutStudentKeepalive();
    setStatus((prev) =>
      prev
        ? {
            ...prev,
            studentAuthenticated: false,
          }
        : prev
    );
    setStudentView('home');
    setAutoLockedNotice(true);
  }, []);

  // Auto-lock the protected student website when leaving/returning (tab switch, minimize, pagehide, bfcache)
  useEffect(() => {
    if (
      !status?.initialized ||
      !status.passwordProtectionEnabled ||
      status.adminAuthenticated ||
      !status.studentAuthenticated ||
      route !== '/'
    ) {
      return;
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        autoLockWebsite();
      }
    };

    const handlePageHide = () => {
      autoLockWebsite();
    };

    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        autoLockWebsite();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('pageshow', handlePageShow);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, [status, route, autoLockWebsite]);

  const canViewStudentVault = Boolean(
    status &&
      status.initialized &&
      (!status.passwordProtectionEnabled || status.studentAuthenticated || status.adminAuthenticated)
  );

  // Quietly prefetch the Student Vault bundle while the visitor is typing the entry password
  useEffect(() => {
    if (!status || !status.initialized || route !== '/' || canViewStudentVault) return;
    const timer = window.setTimeout(() => {
      void loadStudentVaultPage();
    }, 600);
    return () => window.clearTimeout(timer);
  }, [status, route, canViewStudentVault]);

  let backdropMode: BackdropMode = 'gate';
  let content: ReactNode;

  if (bootError) {
    backdropMode = 'gate';
    content = (
      <div className="relative flex min-h-screen items-center justify-center overflow-x-clip p-6 text-center">
        <div className="glass-panel relative z-10 max-w-md rounded-2xl p-8">
          <h1 className="font-editorial text-3xl font-semibold text-[#F4F0E8]">
            Connection Unavailable
          </h1>
          <p className="mt-2 text-sm text-[#E5E0D6]">{bootError}</p>
          <button
            type="button"
            onClick={() => void refreshStatus()}
            className="mt-6 rounded-xl bg-gradient-to-r from-[#D4AF72]/95 to-[#E5C68D]/95 px-5 py-2.5 text-sm font-semibold text-[#171817] hover:brightness-105 transition-all"
          >
            Retry Connection
          </button>
        </div>
      </div>
    );
  } else if (!status) {
    backdropMode = 'gate';
    content = <RouteFallback />;
  } else if (!status.initialized) {
    backdropMode = 'gate';
    content = (
      <EntryGatePage
        status={status}
        onUnlocked={refreshStatus}
        onInitialized={refreshStatus}
        onNavigatePortal={navigate}
      />
    );
  } else if (route === '/master-admin') {
    if (status.adminAuthenticated && status.adminRole === 'master_admin' && status.adminProfile) {
      backdropMode = 'master_admin';
      content = (
        <MasterAdminPortal
          profile={status.adminProfile}
          onLoggedOut={async () => {
            await refreshStatus();
            navigate('/master-admin');
          }}
          onNavigateRoute={navigate}
          onSettingsChanged={refreshStatus}
        />
      );
    } else {
      backdropMode = 'gate';
      content = (
        <AdminLoginPage
          portalType="master_admin"
          heroBackdropUrl={status.heroBackdropUrl}
          onSuccess={async () => {
            await refreshStatus();
          }}
          onBackToVault={() => navigate('/')}
          onSwitchPortal={navigate}
        />
      );
    }
  } else if (route === '/media-admin') {
    if (
      status.adminAuthenticated &&
      (status.adminRole === 'media_admin' || status.adminRole === 'master_admin') &&
      status.adminProfile
    ) {
      backdropMode = 'media_admin';
      content = (
        <MediaAdminPortal
          profile={status.adminProfile}
          onLoggedOut={async () => {
            await refreshStatus();
            navigate('/media-admin');
          }}
          onNavigateRoute={navigate}
        />
      );
    } else {
      backdropMode = 'gate';
      content = (
        <AdminLoginPage
          portalType="media_admin"
          heroBackdropUrl={status.heroBackdropUrl}
          onSuccess={async () => {
            await refreshStatus();
          }}
          onBackToVault={() => navigate('/')}
          onSwitchPortal={navigate}
        />
      );
    }
  } else if (!canViewStudentVault) {
    backdropMode = 'gate';
    content = (
      <EntryGatePage
        status={status}
        autoLockedNotice={autoLockedNotice}
        onUnlocked={refreshStatus}
        onInitialized={refreshStatus}
        onNavigatePortal={navigate}
      />
    );
  } else {
    backdropMode = studentView === 'home' ? 'home' : 'parchment';
    content = (
      <StudentVaultPage
        activeView={studentView}
        onChangeView={setStudentView}
        heroBackdropUrl={status.heroBackdropUrl}
        passwordProtectionEnabled={status.passwordProtectionEnabled}
        onLockedOut={refreshStatus}
        onNavigatePortal={navigate}
      />
    );
  }

  return (
    <div className="relative min-h-screen w-full">
      <PersistentBackdrop mode={backdropMode} />

      <div className="relative z-10 min-h-screen w-full">
        <Suspense fallback={<RouteFallback />}>{content}</Suspense>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <CampusVaultShell />
      </ToastProvider>
    </ErrorBoundary>
  );
}
