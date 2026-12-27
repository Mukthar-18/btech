import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  ArrowRight,
  Check,
  CloudUpload,
  ExternalLink,
  Eye,
  EyeOff,
  Image as ImageIcon,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  RefreshCw,
  Settings,
  Shield,
  ShieldCheck,
  Sliders,
  Trash2,
  User,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  AUTHORIZED_CLOUD_ADMIN_EMAILS,
  auth,
  checkCloudStorageStatus,
  computeArchiveSyncSignature,
  downloadFileFromFreeFirestoreChunks,
  fetchCloudArchiveSnapshot,
  getFirestoreSyncCounts,
  getPreferredSyncEmail,
  isAuthorizedCloudSyncAdmin,
  mapAuthErrorMessage,
  signInWithGoogleForSync,
  signOutFirebase,
  subscribeFirebaseAuth,
  subscribeFirestoreArchiveData,
  syncArchiveToFirestore,
  waitForAuthReady,
  type CloudArchiveMediaRecord,
  type CloudStorageStatus,
} from '../lib/firebase';
import { useVaultRealtimeSync } from '../lib/realtimeSync';
import type { User as FirebaseUser } from 'firebase/auth';
import type {
  ActiveSessionPublic,
  ActivityLogItem,
  AdminProfilePublic,
  FailedAttemptItem,
  SecuritySettingsPublic,
  VaultStats,
} from '../types';
import { BrandMark } from './BrandMark';
import { ConfirmDialog } from './ConfirmDialog';
import { PasswordStrengthBar } from './PasswordStrengthBar';
import { useToast } from './Toast';

type MasterTab =
  | 'dashboard'
  | 'admins'
  | 'website-settings'
  | 'security'
  | 'activity'
  | 'account';

interface MasterAdminPortalProps {
  profile: AdminProfilePublic;
  onLoggedOut: () => Promise<void>;
  onNavigateRoute: (route: '/' | '/media-admin') => void;
  onSettingsChanged: () => Promise<void>;
}

export function MasterAdminPortal({
  profile,
  onLoggedOut,
  onNavigateRoute,
  onSettingsChanged,
}: MasterAdminPortalProps) {
  const { notify } = useToast();

  const [tab, setTab] = useState<MasterTab>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [stats, setStats] = useState<VaultStats | null>(null);
  const [overviewMeta, setOverviewMeta] = useState<{
    totalMediaAdmins: number;
    activeMediaAdmins: number;
    passwordProtectionEnabled: boolean;
    entryPasswordVersion: number;
    activeStudentSessions: number;
    recentFailedAttempts: number;
  } | null>(null);
  const [admins, setAdmins] = useState<AdminProfilePublic[]>([]);
  const [settings, setSettings] = useState<SecuritySettingsPublic | null>(null);
  const [sessions, setSessions] = useState<ActiveSessionPublic[]>([]);
  const [failedAttempts, setFailedAttempts] = useState<FailedAttemptItem[]>([]);
  const [logs, setLogs] = useState<ActivityLogItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Firebase Cloud Archive Sync & Storage Status
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [fbCounts, setFbCounts] = useState<{ collectionsCount: number; mediaCount: number } | null>(null);
  const [storageStatus, setStorageStatus] = useState<CloudStorageStatus>('checking');
  const [syncingCloud, setSyncingCloud] = useState(false);

  // Create Media Admin form (password-only login, label for audit identification)
  const [newAdminDisplay, setNewAdminDisplay] = useState('');
  const [newAdminPass, setNewAdminPass] = useState('');
  const [showNewAdminPass, setShowNewAdminPass] = useState(false);
  const [creatingAdmin, setCreatingAdmin] = useState(false);

  // Reset Media Admin password modal
  const [resetAdminTarget, setResetAdminTarget] = useState<AdminProfilePublic | null>(null);
  const [resetNewPass, setResetNewPass] = useState('');
  const [resetConfirmPass, setResetConfirmPass] = useState('');
  const [resettingPass, setResettingPass] = useState(false);
  const [removeAdminTarget, setRemoveAdminTarget] = useState<AdminProfilePublic | null>(null);

  // Website Entry Password change
  const [newEntryPass, setNewEntryPass] = useState('');
  const [confirmEntryPass, setConfirmEntryPass] = useState('');
  const [showEntryPass, setShowEntryPass] = useState(false);
  const [invalidateStudentsOnChange, setInvalidateStudentsOnChange] = useState(true);
  const [confirmEntryPassModal, setConfirmEntryPassModal] = useState(false);
  const [updatingEntryPass, setUpdatingEntryPass] = useState(false);

  // Security settings
  const [sectionName, setSectionName] = useState('');
  const [archiveStartYear, setArchiveStartYear] = useState(2022);
  const [protectionEnabled, setProtectionEnabled] = useState(true);
  const [studentSessionHours, setStudentSessionHours] = useState(24);
  const [adminSessionHours, setAdminSessionHours] = useState(8);
  const [maxLoginAttempts, setMaxLoginAttempts] = useState(5);
  const [lockoutMinutes, setLockoutMinutes] = useState(15);
  const [savingSettings, setSavingSettings] = useState(false);
  const [confirmRevokeStudents, setConfirmRevokeStudents] = useState(false);

  // Activity log filters
  const [logSearch, setLogSearch] = useState('');
  const [logActorFilter, setLogActorFilter] = useState('all');

  // Master password change
  const [masterCurrPass, setMasterCurrPass] = useState('');
  const [masterNewPass, setMasterNewPass] = useState('');
  const [masterConfirmPass, setMasterConfirmPass] = useState('');
  const [showMasterPass, setShowMasterPass] = useState(false);
  const [changingMasterPass, setChangingMasterPass] = useState(false);

  useEffect(() => {
    void checkCloudStorageStatus().then(setStorageStatus);
  }, []);

  const restoreMissingFirestoreFiles = useCallback(
    async (missingIds: string[], cloudMedia: CloudArchiveMediaRecord[]): Promise<number> => {
      let restoredCount = 0;
      for (const mediaId of missingIds) {
        const meta = cloudMedia.find((m) => m.id === mediaId);
        if (!meta) continue;
        try {
          const blob = await downloadFileFromFreeFirestoreChunks(
            mediaId,
            meta.storageObjectPath,
            meta.mimeType || 'application/octet-stream'
          );
          const safeName = meta.fileName || `${mediaId}.bin`;
          const fd = new FormData();
          fd.append('file', new File([blob], safeName, { type: blob.type || meta.mimeType || 'application/octet-stream' }));
          fd.append('fileName', safeName);
          if (meta.storageObjectPath) {
            fd.append('storageObjectPath', meta.storageObjectPath);
          }
          await api.restoreFirestoreMedia(mediaId, fd);
          restoredCount += 1;
        } catch {
          // Will retry on next sync
        }
      }
      return restoredCount;
    },
    []
  );

  useEffect(() => {
    let unsubSnapshots: (() => void) | null = null;
    let lastSig = '';
    const unsubAuth = subscribeFirebaseAuth((u) => {
      setFbUser(u);
      if (unsubSnapshots) {
        unsubSnapshots();
        unsubSnapshots = null;
      }
      if (isAuthorizedCloudSyncAdmin(u)) {
        unsubSnapshots = subscribeFirestoreArchiveData(
          (snap) => {
            setFbCounts({
              collectionsCount: snap.collections.length,
              mediaCount: snap.media.length,
            });
            const sig = computeArchiveSyncSignature(snap.collections, snap.media);
            if (sig !== lastSig && (snap.collections.length > 0 || snap.media.length > 0)) {
              lastSig = sig;
              void api
                .hydrateFromCloud(snap)
                .then((res) => {
                  if (res.missingChunkMediaIds && res.missingChunkMediaIds.length > 0) {
                    void restoreMissingFirestoreFiles(res.missingChunkMediaIds, snap.media);
                  }
                })
                .catch(() => {});
            }
          },
          (errInfo) => {
            notify(`Cloud sync listener warning: ${errInfo.error}`, 'error');
          }
        );
      } else {
        setFbCounts(null);
      }
    });
    return () => {
      if (unsubSnapshots) unsubSnapshots();
      unsubAuth();
    };
  }, [notify, restoreMissingFirestoreFiles]);

  const loadAll = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const [ov, admList, secSet, sessList, failList, actLogs] = await Promise.all([
          api.getMasterOverview(),
          api.getAdmins(),
          api.getSecuritySettings(),
          api.getActiveSessions(),
          api.getFailedAttempts(),
          api.getMasterActivity(),
        ]);

        setStats(ov.stats);
        setOverviewMeta({
          totalMediaAdmins: ov.totalMediaAdmins,
          activeMediaAdmins: ov.activeMediaAdmins,
          passwordProtectionEnabled: ov.passwordProtectionEnabled,
          entryPasswordVersion: ov.entryPasswordVersion,
          activeStudentSessions: ov.activeStudentSessions,
          recentFailedAttempts: ov.recentFailedAttempts,
        });
        setAdmins(admList);
        setSettings(secSet);
        if (!silent) {
          setSectionName(secSet.sectionName);
          setArchiveStartYear(secSet.archiveStartYear);
          setProtectionEnabled(secSet.passwordProtectionEnabled);
          setStudentSessionHours(secSet.studentSessionHours);
          setAdminSessionHours(secSet.adminSessionHours);
          setMaxLoginAttempts(secSet.maxLoginAttempts);
          setLockoutMinutes(secSet.lockoutMinutes);
        }
        setSessions(sessList);
        setFailedAttempts(failList);
        setLogs(actLogs);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to load Master Console.';
        const lower = msg.toLowerCase();
        if (
          lower.includes('401') ||
          lower.includes('403') ||
          lower.includes('authentication required') ||
          lower.includes('privileges required') ||
          lower.includes('restricted to master') ||
          lower.includes('expired')
        ) {
          notify('Your Master Admin session expired or was revoked.', 'info');
          await onLoggedOut();
          return;
        }
        if (!silent) {
          notify(msg, 'error');
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [notify, onLoggedOut]
  );

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useVaultRealtimeSync({
    enabled: true,
    onSync: () => {
      void loadAll(true);
    },
    onSessionRevoked: () => {
      notify('Your Master Admin session expired or was revoked.', 'info');
      void onLoggedOut();
    },
  });

  const handleCreateMediaAdmin = async (e: FormEvent) => {
    e.preventDefault();
    setCreatingAdmin(true);
    try {
      await api.createMediaAdmin({
        displayName: newAdminDisplay.trim(),
        password: newAdminPass,
      });
      notify(`Media Admin "${newAdminDisplay.trim()}" created.`, 'success');
      setNewAdminDisplay('');
      setNewAdminPass('');
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not create Media Admin.', 'error');
    } finally {
      setCreatingAdmin(false);
    }
  };

  const handleToggleAdminActive = async (adm: AdminProfilePublic) => {
    try {
      await api.updateMediaAdmin(adm.id, { isActive: !adm.isActive });
      notify(
        `${adm.displayName} ${!adm.isActive ? 'activated' : 'deactivated and sessions revoked'}.`,
        'success'
      );
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  };

  const handleResetMediaAdminPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetAdminTarget) return;
    if (resetNewPass !== resetConfirmPass) {
      notify('New password and confirmation do not match.', 'error');
      return;
    }
    setResettingPass(true);
    try {
      await api.resetMediaAdminPassword(resetAdminTarget.id, resetNewPass);
      notify(
        `Password reset for ${resetAdminTarget.displayName}. Their active sessions were invalidated.`,
        'success'
      );
      setResetAdminTarget(null);
      setResetNewPass('');
      setResetConfirmPass('');
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Password reset failed.', 'error');
    } finally {
      setResettingPass(false);
    }
  };

  const handleRemoveAdmin = async () => {
    if (!removeAdminTarget) return;
    try {
      await api.deleteMediaAdmin(removeAdminTarget.id);
      notify(`Removed Media Admin ${removeAdminTarget.displayName}.`, 'success');
      setRemoveAdminTarget(null);
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to remove admin.', 'error');
    }
  };

  const handleRequestEntryPassUpdate = (e: FormEvent) => {
    e.preventDefault();
    if (newEntryPass !== confirmEntryPass) {
      notify('New entry password and confirmation do not match.', 'error');
      return;
    }
    if (newEntryPass.length < 8) {
      notify('Entry password must be at least 8 characters with uppercase, lowercase, and a number.', 'error');
      return;
    }
    setConfirmEntryPassModal(true);
  };

  const handleConfirmEntryPassUpdate = async () => {
    setUpdatingEntryPass(true);
    try {
      const res = await api.updateEntryPassword(newEntryPass, invalidateStudentsOnChange);
      notify(
        `Website Entry Password updated (v${res.entryPasswordVersion}). ${res.revokedStudentSessions} student session(s) invalidated.`,
        'success'
      );
      setNewEntryPass('');
      setConfirmEntryPass('');
      setConfirmEntryPassModal(false);
      await loadAll();
      await onSettingsChanged();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update entry password.', 'error');
    } finally {
      setUpdatingEntryPass(false);
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await api.updateSecuritySettings({
        sectionName: sectionName.trim(),
        archiveStartYear: Number(archiveStartYear),
        passwordProtectionEnabled: protectionEnabled,
        studentSessionHours: Number(studentSessionHours),
        adminSessionHours: Number(adminSessionHours),
        maxLoginAttempts: Number(maxLoginAttempts),
        lockoutMinutes: Number(lockoutMinutes),
      });
      notify('Website & security settings saved.', 'success');
      await loadAll();
      await onSettingsChanged();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save settings.', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    try {
      await api.revokeSession(sessionId);
      notify('Session revoked.', 'success');
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not revoke session.', 'error');
    }
  };

  const handleRevokeAllStudents = async () => {
    try {
      const res = await api.revokeAllStudentSessions();
      notify(`Expired ${res.revokedCount} active student session(s).`, 'success');
      setConfirmRevokeStudents(false);
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not revoke sessions.', 'error');
    }
  };

  const handleChangeMasterPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (masterNewPass !== masterConfirmPass) {
      notify('New Master password and confirmation do not match.', 'error');
      return;
    }
    setChangingMasterPass(true);
    try {
      await api.changeMasterPassword(masterCurrPass, masterNewPass);
      notify('Master Administrator password updated securely.', 'success');
      setMasterCurrPass('');
      setMasterNewPass('');
      setMasterConfirmPass('');
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Master password update failed.', 'error');
    } finally {
      setChangingMasterPass(false);
    }
  };

  const handleCloudSync = async () => {
    setSyncingCloud(true);
    try {
      const readyUser = (await waitForAuthReady()) || auth.currentUser;
      if (!isAuthorizedCloudSyncAdmin(readyUser)) {
        const user = await signInWithGoogleForSync({
          forceAccountPicker: Boolean(readyUser),
        });
        const signedInEmail = user.email || 'unknown account';
        if (!isAuthorizedCloudSyncAdmin(user)) {
          throw new Error(
            `Signed in as ${signedInEmail}, which is not authorized (${AUTHORIZED_CLOUD_ADMIN_EMAILS.join(', ')}). Please connect ${getPreferredSyncEmail()}.`
          );
        }
        setFbUser(user);
      }
      const nextBucketStatus = await checkCloudStorageStatus();
      setStorageStatus(nextBucketStatus);
      // 1. Pull and merge any existing Firestore records back into server state first
      const cloudSnap = await fetchCloudArchiveSnapshot();
      let hydrated: { addedCollections: number; addedMedia: number; missingChunkMediaIds?: string[] } = {
        addedCollections: 0,
        addedMedia: 0,
      };
      let restoredFiles = 0;
      if (cloudSnap.collections.length > 0 || cloudSnap.media.length > 0) {
        hydrated = await api.hydrateFromCloud(cloudSnap);
        if (hydrated.missingChunkMediaIds && hydrated.missingChunkMediaIds.length > 0) {
          restoredFiles = await restoreMissingFirestoreFiles(
            hydrated.missingChunkMediaIds,
            cloudSnap.media
          );
        }
      }
      // 2. Non-destructively push merged archive back to Firestore
      const [cols, allMedia] = await Promise.all([
        api.getCollections(),
        api.getAllMedia('newest'),
      ]);
      const result = await syncArchiveToFirestore(cols, allMedia);
      const counts = await getFirestoreSyncCounts();
      setFbCounts(counts);
      await loadAll(true);
      notify(
        `Cloud sync complete (${result.syncedCollections} collections, ${result.syncedMedia} media${
          restoredFiles > 0
            ? `, restored ${restoredFiles} file(s) from free cloud`
            : hydrated.addedMedia > 0
            ? `, restored ${hydrated.addedMedia} item(s) from cloud`
            : ''
        }).`,
        'success'
      );
    } catch (err) {
      notify(mapAuthErrorMessage(err), 'error');
    } finally {
      setSyncingCloud(false);
    }
  };

  const handleLogout = async () => {
    await api.logoutAdmin();
    notify('Signed out of Master Admin console.', 'info');
    await onLoggedOut();
  };

  const navItems: Array<{ id: MasterTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'admins', label: 'Manage Admins', icon: Users },
    { id: 'website-settings', label: 'Website Settings', icon: Settings },
    { id: 'security', label: 'Security Settings', icon: Sliders },
    { id: 'activity', label: 'Activity Logs', icon: Activity },
    { id: 'account', label: 'Account Settings', icon: Shield },
  ];

  const formatDateTime = (iso: string | null) => {
    if (!iso) return 'Never';
    return new Date(iso).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const filteredLogs = logs.filter((l) => {
    if (logActorFilter !== 'all' && l.actorId !== logActorFilter) return false;
    if (logSearch.trim()) {
      const q = logSearch.trim().toLowerCase();
      return (
        l.action.toLowerCase().includes(q) ||
        l.details.toLowerCase().includes(q) ||
        l.actorUsername.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="relative flex min-h-screen flex-col text-[#F4F0E8]">
      {/* Full-width top glass header */}
      <header className="glass-bar sticky top-0 z-30 flex h-16 items-center justify-between border-b px-5 md:px-8">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open menu"
            className="glass-button inline-flex h-9 w-9 items-center justify-center rounded-xl text-[#F4F0E8] lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>
          <BrandMark size="md" onClick={() => onNavigateRoute('/')} />
        </div>

        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => onNavigateRoute('/media-admin')}
            className="glass-button hidden sm:inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium text-[#EFEAE0] hover:text-[#F4F0E8] whitespace-nowrap"
          >
            <ExternalLink className="h-3 w-3 text-[#F1D39C]" />
            <span>Media Portal</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigateRoute('/')}
            className="glass-button hidden sm:inline-flex items-center rounded-xl px-3 py-1.5 text-xs font-medium text-[#EFEAE0] hover:text-[#F4F0E8] whitespace-nowrap"
          >
            Student Archive
          </button>
          <div className="flex items-center gap-2.5">
            <span className="hidden md:inline text-xs font-medium text-[#EFEAE0]">
              Master Admin
            </span>
            <span className="glass-button flex h-8 w-8 items-center justify-center rounded-full text-[#F1D39C]">
              <User className="h-4 w-4" />
            </span>
          </div>
        </div>
      </header>

      <div className="flex flex-1">
        {/* Desktop Transparent Glass Sidebar */}
        <aside className="glass-bar hidden w-60 shrink-0 flex-col border-r p-3 lg:flex">
          <nav className="flex-1 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all whitespace-nowrap ${
                    active
                      ? 'glass-gold-active text-[#F4F0E8]'
                      : 'border border-transparent text-[#E5E0D6] hover:bg-white/10 hover:text-[#F4F0E8]'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${active ? 'text-[#F1D39C]' : 'text-[#E5E0D6]/75'}`}
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={handleLogout}
              className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-[#E5E0D6] hover:bg-white/10 hover:text-[#FFADA8] transition-colors whitespace-nowrap"
            >
              <LogOut className="h-4 w-4 shrink-0 text-[#E5E0D6]/75" />
              <span>Logout</span>
            </button>
          </nav>

          <div className="mt-auto border-t border-white/15 px-3 pt-4 pb-1">
            <p className="truncate text-xs font-medium text-[#F4F0E8]">{profile.displayName}</p>
            <p className="truncate text-[11px] text-[#F1D39C]">Master Administrator</p>
          </div>
        </aside>

        {/* Mobile Sidebar */}
        <AnimatePresence>
          {sidebarOpen && (
            <div className="fixed inset-0 z-50 lg:hidden">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setSidebarOpen(false)}
                className="fixed inset-0 bg-black/50 backdrop-blur-sm"
              />
              <motion.aside
                initial={{ x: -260 }}
                animate={{ x: 0 }}
                exit={{ x: -260 }}
                transition={{ duration: 0.2 }}
                className="glass-panel relative z-10 flex h-full w-64 flex-col border-r"
              >
                <div className="flex items-center justify-between border-b border-white/15 px-5 py-4">
                  <BrandMark size="sm" />
                  <button type="button" onClick={() => setSidebarOpen(false)} className="text-[#E5E0D6]">
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <nav className="flex-1 space-y-1 p-3">
                  {navItems.map((item) => {
                    const Icon = item.icon;
                    const active = tab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setTab(item.id);
                          setSidebarOpen(false);
                        }}
                        className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium ${
                          active
                            ? 'glass-gold-active text-[#F4F0E8]'
                            : 'text-[#E5E0D6] hover:bg-white/10'
                        }`}
                      >
                        <Icon className={`h-4 w-4 ${active ? 'text-[#F1D39C]' : ''}`} />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-[#FFADA8]"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>Logout</span>
                  </button>
                </nav>
              </motion.aside>
            </div>
          )}
        </AnimatePresence>

        {/* Main Workspace */}
        <main className="flex-1 min-w-0 p-5 md:p-8">
          {/* =============================================================== */}
          {/* 1. MASTER DASHBOARD */}
          {tab === 'dashboard' && (
            <div className="max-w-6xl space-y-7">
              <div>
                <h1 className="font-editorial text-3xl font-semibold text-[#F4F0E8] md:text-4xl">
                  Master Admin Panel
                </h1>
                <p className="mt-1 text-sm text-[#EFEAE0]">Full control over CSM Memory lane</p>
              </div>

              {/* Top Row: 3 Icon-Box Glass Stat Cards */}
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="glass-card flex items-center gap-4 rounded-2xl p-5">
                  <div
                    className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border backdrop-blur-md ${
                      overviewMeta?.passwordProtectionEnabled
                        ? 'border-[#4CAF78]/45 bg-[#4CAF78]/18 text-[#7BE2A7]'
                        : 'border-[#E36B65]/45 bg-[#E36B65]/18 text-[#FFADA8]'
                    }`}
                  >
                    <ShieldCheck className="h-6 w-6" />
                  </div>
                  <div>
                    <p className="text-xs text-[#E5E0D6]">Website Protection</p>
                    <p
                      className={`mt-1 text-lg font-semibold ${
                        overviewMeta?.passwordProtectionEnabled
                          ? 'text-[#7BE2A7]'
                          : 'text-[#FFADA8]'
                      }`}
                    >
                      {overviewMeta?.passwordProtectionEnabled ? 'Enabled' : 'Disabled'}
                    </p>
                  </div>
                </div>

                <div className="glass-card flex items-center gap-4 rounded-2xl p-5">
                  <div className="glass-gold-active flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-[#F1D39C]">
                    <Users className="h-6 w-6" />
                  </div>
                  <div>
                    <p className="text-xs text-[#E5E0D6]">Media Admins</p>
                    <p className="mt-0.5 text-3xl font-semibold tabular-nums text-[#F4F0E8]">
                      {loading ? '—' : overviewMeta?.totalMediaAdmins ?? 0}
                    </p>
                  </div>
                </div>

                <div className="glass-card flex items-center gap-4 rounded-2xl p-5">
                  <div className="glass-gold-active flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-[#F1D39C]">
                    <ImageIcon className="h-6 w-6" />
                  </div>
                  <div>
                    <p className="text-xs text-[#E5E0D6]">Total Media</p>
                    <p className="mt-0.5 text-3xl font-semibold tabular-nums text-[#F4F0E8]">
                      {loading ? '—' : stats?.totalMedia ?? 0}
                    </p>
                  </div>
                </div>
              </div>

              {/* Middle Row: 3 Governance Action Glass Cards */}
              <div className="grid gap-5 md:grid-cols-3">
                <section className="glass-card flex flex-col justify-between rounded-2xl p-6">
                  <div>
                    <div className="glass-gold-active flex h-10 w-10 items-center justify-center rounded-xl text-[#F1D39C]">
                      <Lock className="h-5 w-5" />
                    </div>
                    <h2 className="mt-4 text-base font-semibold text-[#F4F0E8]">
                      Website Entry Password
                    </h2>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#E5E0D6]">
                      Change the website access password and manage protection.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('website-settings')}
                    className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#D4AF72]/95 to-[#E5C68D]/95 px-4 py-2.5 text-xs font-semibold text-[#171817] hover:brightness-105 transition-all"
                  >
                    <span>Change Password</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </section>

                <section className="glass-card flex flex-col justify-between rounded-2xl p-6">
                  <div>
                    <div className="glass-gold-active flex h-10 w-10 items-center justify-center rounded-xl text-[#F1D39C]">
                      <Users className="h-5 w-5" />
                    </div>
                    <h2 className="mt-4 text-base font-semibold text-[#F4F0E8]">
                      Media Admin Management
                    </h2>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#E5E0D6]">
                      Add, remove or reset media administrator accounts.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('admins')}
                    className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#D4AF72]/95 to-[#E5C68D]/95 px-4 py-2.5 text-xs font-semibold text-[#171817] hover:brightness-105 transition-all"
                  >
                    <span>Manage Admins</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </section>

                <section className="glass-card flex flex-col justify-between rounded-2xl p-6">
                  <div>
                    <div className="glass-gold-active flex h-10 w-10 items-center justify-center rounded-xl text-[#F1D39C]">
                      <Shield className="h-5 w-5" />
                    </div>
                    <h2 className="mt-4 text-base font-semibold text-[#F4F0E8]">
                      Security Settings
                    </h2>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#E5E0D6]">
                      Configure additional security options, session lifetimes and attempt limits.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('security')}
                    className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#D4AF72]/95 to-[#E5C68D]/95 px-4 py-2.5 text-xs font-semibold text-[#171817] hover:brightness-105 transition-all"
                  >
                    <span>Open Settings</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </section>
              </div>

              {/* Lower Split: Activity Audit + Master Status & Cloud Backup */}
              <div className="grid gap-6 xl:grid-cols-12">
                <section className="glass-card rounded-2xl p-6 xl:col-span-7">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-semibold text-[#F4F0E8]">
                      Recent Administrative Activity
                    </h2>
                    <button
                      type="button"
                      onClick={() => setTab('activity')}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#F1D39C] hover:underline"
                    >
                      <span>View Full Log</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="mt-4 divide-y divide-white/12">
                    {logs.slice(0, 6).map((log) => (
                      <div key={log.id} className="py-3">
                        <div className="flex items-center justify-between gap-3">
                          <span className="font-mono text-xs text-[#F1D39C]">{log.action}</span>
                          <span className="text-[11px] text-[#E5E0D6]/80 tabular-nums">
                            {formatDateTime(log.createdAt)}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-[#F4F0E8]">{log.details}</p>
                        <p className="mt-0.5 text-[11px] text-[#E5E0D6]">
                          {log.actorUsername} · {log.actorRole}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>

                <div className="space-y-5 xl:col-span-5">
                  <section className="glass-card rounded-2xl p-6">
                    <h2 className="text-base font-semibold text-[#F4F0E8]">
                      Master Session &amp; Status
                    </h2>
                    <dl className="mt-4 space-y-2.5 text-xs">
                      <div className="flex justify-between border-b border-white/12 pb-2">
                        <dt className="text-[#E5E0D6]">Role</dt>
                        <dd className="text-[#F4F0E8]">{profile.displayName}</dd>
                      </div>
                      <div className="flex justify-between border-b border-white/12 pb-2">
                        <dt className="text-[#E5E0D6]">Last Login</dt>
                        <dd className="tabular-nums text-[#F4F0E8]">
                          {formatDateTime(profile.lastLoginAt)}
                        </dd>
                      </div>
                      <div className="flex justify-between border-b border-white/12 pb-2">
                        <dt className="text-[#E5E0D6]">Active Student Sessions</dt>
                        <dd className="tabular-nums text-[#F4F0E8]">
                          {overviewMeta?.activeStudentSessions ?? 0}
                        </dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-[#E5E0D6]">Failed Logins (24h)</dt>
                        <dd className="tabular-nums text-[#F4F0E8]">
                          {overviewMeta?.recentFailedAttempts ?? 0}
                        </dd>
                      </div>
                    </dl>
                  </section>

                  <section className="glass-card rounded-2xl p-6">
                    <div className="flex items-center gap-2 text-xs font-medium text-[#F1D39C]">
                      <CloudUpload className="h-4 w-4" />
                      <span>Firebase Cloud Storage &amp; Firestore Sync</span>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-[#E5E0D6]">
                      Auto-syncs with <span className="text-[#F4F0E8]">{getPreferredSyncEmail()}</span> so every upload, PDF, document, edit, and deletion persists permanently in Firebase and syncs across all devices.
                    </p>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium">
                      <p>
                        Cloud Mode:{' '}
                        <span
                          className={
                            storageStatus === 'available' || storageStatus === 'bucket-not-configured'
                              ? 'text-[#7BE2A7]'
                              : storageStatus === 'checking'
                              ? 'text-[#E5E0D6]'
                              : 'text-[#F1D39C]'
                          }
                        >
                          {storageStatus === 'available'
                            ? 'Active (Firebase Cloud Storage)'
                            : storageStatus === 'checking'
                            ? 'Checking…'
                            : storageStatus === 'network-error'
                            ? 'Unreachable (Network Error)'
                            : 'Free Cloud Mode (Firestore · No Billing Required)'}
                        </span>
                      </p>
                      {storageStatus === 'network-error' && (
                        <button
                          type="button"
                          onClick={() => {
                            setStorageStatus('checking');
                            void checkCloudStorageStatus().then((next) => {
                              setStorageStatus(next);
                              notify(
                                next === 'network-error'
                                  ? 'Could not reach Firebase right now.'
                                  : 'Connected to Firebase!',
                                next === 'network-error' ? 'error' : 'success'
                              );
                            });
                          }}
                          className="glass-button inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] text-[#F4F0E8]"
                        >
                          <RefreshCw className="h-2.5 w-2.5" />
                          <span>Retry</span>
                        </button>
                      )}
                    </div>
                    {fbUser && (
                      <p className="mt-1.5 text-xs text-[#F4F0E8]">
                        {fbUser.email}
                        {fbCounts
                          ? ` · ${fbCounts.collectionsCount} collections / ${fbCounts.mediaCount} media synced`
                          : ''}
                      </p>
                    )}
                    <div className="mt-4 flex flex-wrap gap-2.5">
                      <button
                        type="button"
                        disabled={syncingCloud}
                        onClick={handleCloudSync}
                        className="glass-gold-active inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold text-[#F1D39C] hover:brightness-110 disabled:opacity-50"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${syncingCloud ? 'animate-spin' : ''}`} />
                        <span>
                          {syncingCloud
                            ? 'Syncing…'
                            : fbUser
                            ? 'Pull & Sync Cloud Archive'
                            : 'Connect Google & Sync'}
                        </span>
                      </button>
                      {fbUser && (
                        <button
                          type="button"
                          onClick={() => void signOutFirebase()}
                          className="glass-button rounded-xl px-3 py-2 text-xs text-[#EFEAE0]"
                        >
                          Disconnect
                        </button>
                      )}
                    </div>
                  </section>
                </div>
              </div>
            </div>
          )}

          {/* 2. MEDIA ADMIN MANAGEMENT */}
          {tab === 'admins' && (
            <div className="grid max-w-6xl gap-6 xl:grid-cols-12">
              <form
                onSubmit={handleCreateMediaAdmin}
                className="glass-card space-y-4 rounded-2xl p-6 xl:col-span-4 h-fit"
              >
                <div className="flex items-center gap-2 text-xs font-medium text-[#F1D39C]">
                  <UserPlus className="h-4 w-4" />
                  <span>Media Admin Management</span>
                </div>
                <h1 className="font-editorial text-2xl font-semibold">Add Media Admin</h1>
                <p className="text-xs leading-relaxed text-[#E5E0D6]">
                  Admins sign in with their unique access password only—no username required.
                </p>
                <div>
                  <label className="block text-xs text-[#EFEAE0]">Admin Label / Name</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={newAdminDisplay}
                    onChange={(e) => setNewAdminDisplay(e.target.value)}
                    placeholder="e.g., Ananya Sharma"
                    className="glass-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm text-[#F4F0E8] placeholder:text-[#EAE5DA]/60"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#EFEAE0]">Access Password</label>
                  <div className="relative mt-1.5">
                    <input
                      type={showNewAdminPass ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      minLength={8}
                      value={newAdminPass}
                      onChange={(e) => setNewAdminPass(e.target.value)}
                      placeholder="Unique strong password"
                      className="glass-input w-full rounded-xl px-3.5 py-2.5 pr-10 text-sm text-[#F4F0E8] placeholder:text-[#EAE5DA]/60"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewAdminPass((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#EAE5DA]/80"
                    >
                      {showNewAdminPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <PasswordStrengthBar password={newAdminPass} />
                </div>
                <button
                  type="submit"
                  disabled={creatingAdmin}
                  className="w-full rounded-xl bg-gradient-to-r from-[#D4AF72]/95 to-[#E5C68D]/95 px-4 py-2.5 text-sm font-semibold text-[#171817] disabled:opacity-50"
                >
                  {creatingAdmin ? 'Adding Admin…' : 'Create Media Admin'}
                </button>
              </form>

              <div className="xl:col-span-8">
                <div className="glass-card overflow-x-auto rounded-2xl">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-white/15 text-xs text-[#E5E0D6]">
                      <tr>
                        <th className="px-5 py-3.5">Administrator</th>
                        <th className="px-5 py-3.5">Role</th>
                        <th className="px-5 py-3.5">Status</th>
                        <th className="px-5 py-3.5">Last Login</th>
                        <th className="px-5 py-3.5 text-right">Controls</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10">
                      {admins.map((adm) => (
                        <tr key={adm.id} className="hover:bg-white/6 transition-colors">
                          <td className="px-5 py-3.5">
                            <p className="font-medium text-[#F4F0E8]">{adm.displayName}</p>
                            <p className="text-[11px] text-[#E5E0D6]">Password-only access</p>
                          </td>
                          <td className="px-5 py-3.5 text-xs text-[#F1D39C]">
                            {adm.role === 'master_admin' ? 'Master Admin' : 'Media Admin'}
                          </td>
                          <td className="px-5 py-3.5 text-xs">
                            <span className={adm.isActive ? 'text-[#7BE2A7]' : 'text-[#FFADA8]'}>
                              {adm.isActive ? 'Active' : 'Deactivated'}
                            </span>
                          </td>
                          <td className="px-5 py-3.5 text-xs text-[#E5E0D6] tabular-nums">
                            {formatDateTime(adm.lastLoginAt)}
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            {adm.role === 'media_admin' ? (
                              <div className="inline-flex flex-wrap items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setResetAdminTarget(adm);
                                    setResetNewPass('');
                                    setResetConfirmPass('');
                                  }}
                                  className="glass-button inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs text-[#F1D39C]"
                                >
                                  <KeyRound className="h-3 w-3" />
                                  <span>Reset Password</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleAdminActive(adm)}
                                  className="glass-button rounded-xl px-2.5 py-1.5 text-xs text-[#F4F0E8]"
                                >
                                  {adm.isActive ? 'Deactivate' : 'Activate'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setLogActorFilter(adm.id);
                                    setTab('activity');
                                  }}
                                  className="glass-button rounded-xl px-2.5 py-1.5 text-xs text-[#EFEAE0]"
                                >
                                  Activity
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setRemoveAdminTarget(adm)}
                                  aria-label={`Remove ${adm.displayName}`}
                                  className="glass-button rounded-xl p-1.5 text-[#FFADA8] hover:border-[#E36B65]"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            ) : (
                              <span className="text-xs text-[#E5E0D6]">Primary Authority</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 3. WEBSITE SETTINGS & ENTRY PASSWORD */}
          {tab === 'website-settings' && (
            <div className="grid max-w-6xl gap-6 xl:grid-cols-12">
              <form
                onSubmit={handleRequestEntryPassUpdate}
                className="glass-card space-y-5 rounded-2xl p-6 md:p-8 xl:col-span-6"
              >
                <div>
                  <p className="text-xs font-medium text-[#F1D39C]">Shared Student Gate</p>
                  <h1 className="mt-1 font-editorial text-3xl font-semibold">
                    Website Entry Password
                  </h1>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#E5E0D6]">
                    Change the shared password required to unlock CSM Memory lane. Current password version: v{settings?.entryPasswordVersion ?? 1}.
                  </p>
                </div>

                <div>
                  <label className="block text-xs text-[#EFEAE0]">New Entry Password</label>
                  <div className="relative mt-1.5">
                    <input
                      type={showEntryPass ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      minLength={8}
                      value={newEntryPass}
                      onChange={(e) => setNewEntryPass(e.target.value)}
                      placeholder="Enter strong new section password"
                      className="glass-input w-full rounded-xl px-3.5 py-2.5 pr-10 text-sm text-[#F4F0E8] placeholder:text-[#EAE5DA]/60"
                    />
                    <button
                      type="button"
                      onClick={() => setShowEntryPass((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#EAE5DA]/80"
                    >
                      {showEntryPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <PasswordStrengthBar password={newEntryPass} />
                </div>

                <div>
                  <label className="block text-xs text-[#EFEAE0]">Confirm New Entry Password</label>
                  <input
                    type={showEntryPass ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={8}
                    value={confirmEntryPass}
                    onChange={(e) => setConfirmEntryPass(e.target.value)}
                    className="glass-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm text-[#F4F0E8]"
                  />
                </div>

                <label className="flex items-start gap-3 text-xs leading-relaxed text-[#F4F0E8] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={invalidateStudentsOnChange}
                    onChange={(e) => setInvalidateStudentsOnChange(e.target.checked)}
                    className="mt-0.5 accent-[#C9AA72]"
                  />
                  <span>
                    Immediately invalidate all active student sessions so visitors must enter the updated password.
                  </span>
                </label>

                <button
                  type="submit"
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#D4AF72]/95 to-[#E5C68D]/95 px-5 py-2.5 text-sm font-semibold text-[#171817]"
                >
                  <Lock className="h-4 w-4" />
                  <span>Update Entry Password</span>
                </button>
              </form>

              <form
                onSubmit={handleSaveSettings}
                className="glass-card space-y-5 rounded-2xl p-6 md:p-8 xl:col-span-6 h-fit"
              >
                <h2 className="font-editorial text-3xl font-semibold">
                  Archive Protection &amp; Identity
                </h2>

                <div className="glass-subtle flex items-center justify-between rounded-xl p-4">
                  <div>
                    <p className="text-sm font-medium text-[#F4F0E8]">
                      Website Password Protection
                    </p>
                    <p className="mt-0.5 text-xs text-[#E5E0D6]">
                      Require entry password verification before displaying the gallery.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={protectionEnabled}
                    onClick={() => setProtectionEnabled((v) => !v)}
                    className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors ${
                      protectionEnabled ? 'bg-[#4CAF78]' : 'bg-white/25'
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 translate-y-0.5 rounded-full bg-[#171817] transition-transform ${
                        protectionEnabled ? 'translate-x-5' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                </div>

                <div>
                  <label className="block text-xs text-[#EFEAE0]">Section / Cohort Label</label>
                  <input
                    type="text"
                    required
                    value={sectionName}
                    onChange={(e) => setSectionName(e.target.value)}
                    className="glass-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm text-[#F4F0E8]"
                  />
                </div>

                <div>
                  <label className="block text-xs text-[#EFEAE0]">Archive Start Year</label>
                  <input
                    type="number"
                    min={1980}
                    max={2035}
                    value={archiveStartYear}
                    onChange={(e) => setArchiveStartYear(Number(e.target.value))}
                    className="glass-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm tabular-nums text-[#F4F0E8]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={savingSettings}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#D4AF72]/95 to-[#E5C68D]/95 px-5 py-2.5 text-sm font-semibold text-[#171817] disabled:opacity-50"
                >
                  <Check className="h-4 w-4" />
                  <span>{savingSettings ? 'Saving…' : 'Save Website Settings'}</span>
                </button>
              </form>
            </div>
          )}

          {/* 4. SECURITY SETTINGS */}
          {tab === 'security' && (
            <div className="max-w-6xl space-y-6">
              <form
                onSubmit={handleSaveSettings}
                className="glass-card rounded-2xl p-6"
              >
                <h1 className="font-editorial text-2xl font-semibold">
                  Session Expiration &amp; Rate Limiting Policy
                </h1>
                <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label className="block text-xs text-[#EFEAE0]">
                      Student Session Duration (Hours)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={720}
                      value={studentSessionHours}
                      onChange={(e) => setStudentSessionHours(Number(e.target.value))}
                      className="glass-input mt-1.5 w-full rounded-xl px-3.5 py-2 text-sm tabular-nums text-[#F4F0E8]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#EFEAE0]">
                      Admin Session Duration (Hours)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={72}
                      value={adminSessionHours}
                      onChange={(e) => setAdminSessionHours(Number(e.target.value))}
                      className="glass-input mt-1.5 w-full rounded-xl px-3.5 py-2 text-sm tabular-nums text-[#F4F0E8]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#EFEAE0]">Max Failed Attempts</label>
                    <input
                      type="number"
                      min={3}
                      max={20}
                      value={maxLoginAttempts}
                      onChange={(e) => setMaxLoginAttempts(Number(e.target.value))}
                      className="glass-input mt-1.5 w-full rounded-xl px-3.5 py-2 text-sm tabular-nums text-[#F4F0E8]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#EFEAE0]">Lockout Window (Minutes)</label>
                    <input
                      type="number"
                      min={1}
                      max={120}
                      value={lockoutMinutes}
                      onChange={(e) => setLockoutMinutes(Number(e.target.value))}
                      className="glass-input mt-1.5 w-full rounded-xl px-3.5 py-2 text-sm tabular-nums text-[#F4F0E8]"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="mt-5 rounded-xl bg-gradient-to-r from-[#D4AF72]/95 to-[#E5C68D]/95 px-5 py-2.5 text-xs font-semibold text-[#171817] disabled:opacity-50"
                >
                  {savingSettings ? 'Saving Policy…' : 'Save Security Policy'}
                </button>
              </form>

              <div className="grid gap-6 xl:grid-cols-12">
                <section className="glass-card rounded-2xl p-6 xl:col-span-7">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="font-editorial text-2xl font-semibold">Active Sessions</h2>
                    <button
                      type="button"
                      onClick={() => setConfirmRevokeStudents(true)}
                      className="rounded-xl border border-[#E36B65]/55 bg-[#E36B65]/15 px-3 py-1.5 text-xs font-medium text-[#FFADA8] backdrop-blur-md hover:bg-[#E36B65]/25"
                    >
                      Expire All Student Sessions
                    </button>
                  </div>

                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-white/15 text-[#E5E0D6]">
                        <tr>
                          <th className="py-2.5 pr-4">Role / Account</th>
                          <th className="py-2.5 pr-4">IP Address</th>
                          <th className="py-2.5 pr-4">Expires</th>
                          <th className="py-2.5 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/10">
                        {sessions.map((s) => (
                          <tr key={s.id}>
                            <td className="py-3 pr-4">
                              <span className="font-medium text-[#F4F0E8]">
                                {s.username || 'Student Visitor'}
                              </span>
                              <span className="ml-2 text-[#F1D39C]">{s.sessionType}</span>
                            </td>
                            <td className="py-3 pr-4 font-mono text-[#E5E0D6]">{s.ipAddress}</td>
                            <td className="py-3 pr-4 tabular-nums text-[#E5E0D6]">
                              {formatDateTime(s.expiresAt)}
                            </td>
                            <td className="py-3 text-right">
                              {s.isCurrent ? (
                                <span className="text-[#7BE2A7]">Current</span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleRevokeSession(s.id)}
                                  className="text-[#FFADA8] hover:underline"
                                >
                                  Revoke
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className="glass-card rounded-2xl p-6 xl:col-span-5">
                  <h2 className="font-editorial text-2xl font-semibold">Failed Login Monitoring</h2>
                  <div className="mt-4 space-y-3 max-h-80 overflow-y-auto">
                    {failedAttempts.length === 0 ? (
                      <p className="text-xs text-[#E5E0D6]">
                        No failed login attempts recorded in the past 24 hours.
                      </p>
                    ) : (
                      failedAttempts.map((a) => (
                        <div
                          key={a.id}
                          className="flex items-center justify-between border-b border-white/12 pb-2.5 text-xs"
                        >
                          <div>
                            <p className="font-mono text-[#FFADA8]">
                              {a.scope} · {a.identifier || 'gate'}
                            </p>
                            <p className="text-[11px] text-[#E5E0D6]">IP: {a.ipAddress}</p>
                          </div>
                          <span className="text-[11px] text-[#E5E0D6] tabular-nums">
                            {formatDateTime(a.createdAt)}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              </div>
            </div>
          )}

          {/* 5. ACTIVITY LOGS */}
          {tab === 'activity' && (
            <div className="max-w-6xl space-y-4">
              <h1 className="font-editorial text-3xl font-semibold text-[#F4F0E8]">
                Security Activity Logs
              </h1>
              <div className="glass-card flex flex-wrap items-center gap-3 rounded-2xl p-4">
                <input
                  type="search"
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                  placeholder="Search audit actions, administrators, or details..."
                  className="glass-input flex-1 min-w-[220px] rounded-xl px-3.5 py-2 text-sm text-[#F4F0E8] placeholder:text-[#EAE5DA]/65"
                />
                <select
                  value={logActorFilter}
                  onChange={(e) => setLogActorFilter(e.target.value)}
                  className="glass-input h-10 rounded-xl px-3 text-xs text-[#F4F0E8]"
                >
                  <option value="all">All Administrators</option>
                  {admins.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.displayName}
                    </option>
                  ))}
                </select>
              </div>

              <div className="glass-card overflow-x-auto rounded-2xl">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/15 text-[#E5E0D6]">
                    <tr>
                      <th className="px-5 py-3.5">Timestamp</th>
                      <th className="px-5 py-3.5">Actor</th>
                      <th className="px-5 py-3.5">Action</th>
                      <th className="px-5 py-3.5">Details</th>
                      <th className="px-5 py-3.5">IP</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {filteredLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-white/6 transition-colors">
                        <td className="px-5 py-3 font-mono tabular-nums text-[#E5E0D6] whitespace-nowrap">
                          {formatDateTime(log.createdAt)}
                        </td>
                        <td className="px-5 py-3 text-[#F4F0E8] whitespace-nowrap">
                          {log.actorUsername}
                        </td>
                        <td className="px-5 py-3 font-mono text-[#F1D39C] whitespace-nowrap">
                          {log.action}
                        </td>
                        <td className="px-5 py-3 text-[#EFEAE0]">{log.details}</td>
                        <td className="px-5 py-3 font-mono text-[#E5E0D6] whitespace-nowrap">
                          {log.ipAddress}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 6. MASTER ACCOUNT SETTINGS */}
          {tab === 'account' && (
            <div className="glass-panel mx-auto max-w-lg rounded-2xl p-6 md:p-8">
              <p className="text-xs font-medium text-[#F1D39C]">Highest Privilege Credentials</p>
              <h1 className="mt-1 font-editorial text-3xl font-semibold">
                Change Master Admin Password
              </h1>
              <p className="mt-1.5 text-xs text-[#E5E0D6]">
                Current password verification is required before updating Master Administrator credentials.
              </p>

              <form onSubmit={handleChangeMasterPassword} className="mt-6 space-y-4">
                <div>
                  <label className="block text-xs text-[#EFEAE0]">Current Master Password</label>
                  <div className="relative mt-1.5">
                    <input
                      type={showMasterPass ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      value={masterCurrPass}
                      onChange={(e) => setMasterCurrPass(e.target.value)}
                      className="glass-input w-full rounded-xl px-3.5 py-2.5 pr-10 text-sm text-[#F4F0E8]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowMasterPass((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#EAE5DA]/80"
                    >
                      {showMasterPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-xs text-[#EFEAE0]">New Master Password</label>
                  <input
                    type={showMasterPass ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={8}
                    value={masterNewPass}
                    onChange={(e) => setMasterNewPass(e.target.value)}
                    className="glass-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm text-[#F4F0E8]"
                  />
                  <PasswordStrengthBar password={masterNewPass} />
                </div>
                <div>
                  <label className="block text-xs text-[#EFEAE0]">Confirm New Master Password</label>
                  <input
                    type={showMasterPass ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={8}
                    value={masterConfirmPass}
                    onChange={(e) => setMasterConfirmPass(e.target.value)}
                    className="glass-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm text-[#F4F0E8]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={changingMasterPass}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#D4AF72]/95 to-[#E5C68D]/95 px-5 py-2.5 text-sm font-semibold text-[#171817] disabled:opacity-50"
                >
                  <Shield className="h-4 w-4" />
                  <span>{changingMasterPass ? 'Updating…' : 'Update Master Password'}</span>
                </button>
              </form>
            </div>
          )}
        </main>
      </div>

      {/* Reset Media Admin Password Modal */}
      <AnimatePresence>
        {resetAdminTarget && (
          <div className="fixed inset-0 z-[85] flex items-center justify-center p-4">
            <div
              onClick={() => setResetAdminTarget(null)}
              className="fixed inset-0 bg-black/50 backdrop-blur-md"
            />
            <motion.form
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              onSubmit={handleResetMediaAdminPassword}
              className="glass-panel relative z-10 w-full max-w-md space-y-4 rounded-2xl p-6"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-editorial text-2xl font-semibold">
                  Reset Password · {resetAdminTarget.displayName}
                </h3>
                <button
                  type="button"
                  onClick={() => setResetAdminTarget(null)}
                  className="text-[#E5E0D6]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="text-xs leading-relaxed text-[#E5E0D6]">
                Assign a new password directly without requiring their previous password. Active sessions for this Media Admin will be invalidated immediately.
              </p>
              <div>
                <label className="block text-xs text-[#EFEAE0]">New Password</label>
                <input
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={resetNewPass}
                  onChange={(e) => setResetNewPass(e.target.value)}
                  className="glass-input mt-1 w-full rounded-xl px-3.5 py-2 text-sm text-[#F4F0E8]"
                />
                <PasswordStrengthBar password={resetNewPass} />
              </div>
              <div>
                <label className="block text-xs text-[#EFEAE0]">Confirm New Password</label>
                <input
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={resetConfirmPass}
                  onChange={(e) => setResetConfirmPass(e.target.value)}
                  className="glass-input mt-1 w-full rounded-xl px-3.5 py-2 text-sm text-[#F4F0E8]"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setResetAdminTarget(null)}
                  className="glass-button rounded-xl px-4 py-2 text-xs text-[#F4F0E8]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={resettingPass}
                  className="rounded-xl bg-gradient-to-r from-[#D4AF72]/95 to-[#E5C68D]/95 px-4 py-2 text-xs font-semibold text-[#171817] disabled:opacity-50"
                >
                  {resettingPass ? 'Resetting…' : 'Set New Password'}
                </button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>

      <ConfirmDialog
        open={confirmEntryPassModal}
        title="Confirm Website Entry Password Change"
        description={
          invalidateStudentsOnChange
            ? 'Updating the Website Entry Password will immediately expire all active student sessions.'
            : 'New visitors will be required to enter the updated password.'
        }
        confirmLabel="Update Entry Password"
        busy={updatingEntryPass}
        onConfirm={handleConfirmEntryPassUpdate}
        onCancel={() => setConfirmEntryPassModal(false)}
      />

      <ConfirmDialog
        open={Boolean(removeAdminTarget)}
        title="Remove Media Admin Account"
        description={`Permanently delete ${removeAdminTarget?.displayName || ''}? Their active sessions will be terminated immediately.`}
        confirmLabel="Remove Account"
        destructive
        onConfirm={handleRemoveAdmin}
        onCancel={() => setRemoveAdminTarget(null)}
      />

      <ConfirmDialog
        open={confirmRevokeStudents}
        title="Expire All Student Sessions"
        description="Every currently unlocked student browser will immediately be returned to the Website Entry Password screen."
        confirmLabel="Expire All Sessions"
        destructive
        onConfirm={handleRevokeAllStudents}
        onCancel={() => setConfirmRevokeStudents(false)}
      />
    </div>
  );
}
