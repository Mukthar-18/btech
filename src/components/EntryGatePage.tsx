import { useState, type FormEvent } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowRight, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api';
import type { VaultStatusResponse } from '../types';
import { BrandMark } from './BrandMark';
import { PasswordStrengthBar } from './PasswordStrengthBar';
import { useToast } from './Toast';

interface EntryGatePageProps {
  status: VaultStatusResponse;
  autoLockedNotice?: boolean;
  onUnlocked: () => Promise<void>;
  onInitialized: () => Promise<void>;
  onNavigatePortal: (route: '/media-admin' | '/master-admin') => void;
}

export function EntryGatePage({
  status,
  autoLockedNotice = false,
  onUnlocked,
  onInitialized,
  onNavigatePortal,
}: EntryGatePageProps) {
  const prefersReduced = useReducedMotion();
  const { notify } = useToast();

  const [entryPassword, setEntryPassword] = useState('');
  const [showEntryPassword, setShowEntryPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // One-time first-run initialization state
  const [sectionName, setSectionName] = useState('CSM · Class of 2029');
  const [archiveStartYear, setArchiveStartYear] = useState(2026);
  const [initEntryPass, setInitEntryPass] = useState('');
  const [masterPassword, setMasterPassword] = useState('');
  const [mediaPassword, setMediaPassword] = useState('');
  const [showInitPasswords, setShowInitPasswords] = useState(false);

  const handleUnlock = async (e: FormEvent) => {
    e.preventDefault();
    if (!entryPassword.trim()) {
      setErrorMsg('Please enter the section entry password.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await api.unlockWithEntryPassword(entryPassword);
      setEntryPassword('');
      await onUnlocked();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to verify password.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleInitialize = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await api.initializeVault({
        sectionName,
        archiveStartYear: Number(archiveStartYear) || 2026,
        entryPassword: initEntryPass,
        masterDisplayName: 'Master Administrator',
        masterPassword,
        mediaDisplayName: mediaPassword ? 'Media Administrator' : undefined,
        mediaPassword: mediaPassword || undefined,
      });
      notify('CSM Memory lane passwords configured securely. You may now unlock the archive.', 'success');
      await onInitialized();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Initialization failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen w-full flex-col justify-between overflow-x-clip">
      {/* Top header matching reference Panel 1 */}
      <header className="glass-bar relative z-10 flex items-center justify-between border-b px-6 py-4 md:px-12">
        <BrandMark size="md" />
        <p className="hidden sm:block font-editorial italic text-base tracking-wide text-[#F4E1B9] drop-shadow-[0_1px_6px_rgba(0,0,0,0.8)]">
          Our Moments . Our Memories. Forever.
        </p>
      </header>

      {/* Center transparent frosted glass card */}
      <main className="relative z-10 flex flex-1 items-center justify-center px-5 py-8">
        {!status.initialized ? (
          <motion.div
            initial={prefersReduced ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-xl"
          >
            <section className="glass-panel w-full rounded-2xl p-7 md:p-9">
            <div className="flex items-center gap-2.5 text-xs font-medium text-[#E0BC87]">
              <ShieldCheck className="h-4 w-4" />
              <span>One-Time First-Run Setup</span>
            </div>
            <h1 className="mt-2 font-editorial text-3xl font-semibold text-[#F4F0E8] md:text-4xl">
              Initialize CSM Memory lane
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#CFCAC0]">
              Set your shared student entry password and administrator accounts before opening the archive. Credentials are hashed with scrypt on the server and this form locks permanently once saved.
            </p>

            <form onSubmit={handleInitialize} className="mt-6 space-y-5">
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#CFCAC0]">
                    Section / Cohort Name
                  </label>
                  <input
                    type="text"
                    value={sectionName}
                    onChange={(e) => setSectionName(e.target.value)}
                    required
                    className="glass-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm text-[#F4F0E8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#EFEAE0]">Start Year</label>
                  <input
                    type="number"
                    min={1980}
                    max={2035}
                    value={archiveStartYear}
                    onChange={(e) => setArchiveStartYear(Number(e.target.value))}
                    required
                    className="glass-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm tabular-nums text-[#F4F0E8]"
                  />
                </div>
              </div>

              <div className="border-t border-white/15 pt-4">
                <label className="block text-xs font-medium text-[#F4F0E8]">
                  Shared Website Entry Password (Read-Only Student Access)
                </label>
                <div className="relative mt-1.5">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#E0BC87]" />
                  <input
                    type={showInitPasswords ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={initEntryPass}
                    onChange={(e) => setInitEntryPass(e.target.value)}
                    placeholder="Minimum 6 characters"
                    required
                    minLength={6}
                    className="glass-input w-full rounded-xl py-2.5 pl-10 pr-11 text-sm text-[#F4F0E8] placeholder:text-[#EAE5DA]/60"
                  />
                  <button
                    type="button"
                    onClick={() => setShowInitPasswords((v) => !v)}
                    aria-label={showInitPasswords ? 'Hide passwords' : 'Show passwords'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#EAE5DA]/75 hover:text-[#F4F0E8]"
                  >
                    {showInitPasswords ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="border-t border-white/15 pt-4 space-y-2">
                <label className="block text-xs font-medium text-[#E0BC87]">
                  Master Admin Password (No Username Needed)
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#E0BC87]" />
                  <input
                    type={showInitPasswords ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={masterPassword}
                    onChange={(e) => setMasterPassword(e.target.value)}
                    placeholder="At least 8 chars with uppercase, lowercase, and number"
                    required
                    minLength={8}
                    className="glass-input w-full rounded-xl py-2.5 pl-10 pr-4 text-sm text-[#F4F0E8] placeholder:text-[#EAE5DA]/60"
                  />
                </div>
                <PasswordStrengthBar password={masterPassword} />
              </div>

              <div className="border-t border-white/15 pt-4 space-y-2">
                <label className="block text-xs font-medium text-[#EFEAE0]">
                  Initial Media Admin Password (Optional · Must differ from Master)
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#EAE5DA]/75" />
                  <input
                    type={showInitPasswords ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={mediaPassword}
                    onChange={(e) => setMediaPassword(e.target.value)}
                    placeholder="Optional Media Admin password"
                    className="glass-input w-full rounded-xl py-2.5 pl-10 pr-4 text-sm text-[#F4F0E8] placeholder:text-[#EAE5DA]/60"
                  />
                </div>
              </div>

              {errorMsg && (
                <p
                  role="alert"
                  className="rounded-xl border border-[#E36B65]/50 bg-[#E36B65]/18 px-4 py-2.5 text-sm text-[#FFD2CF]"
                >
                  {errorMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#D4AF72] to-[#E5C58B] px-5 py-3 text-sm font-semibold text-[#171817] hover:brightness-105 transition-all disabled:opacity-50"
              >
                <span>{submitting ? 'Configuring Vault…' : 'Complete Vault Initialization'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
            </section>
          </motion.div>
        ) : (
          <motion.div
            initial={prefersReduced ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-[440px]"
          >
            <section className="glass-panel w-full rounded-2xl px-8 py-10 sm:px-10">
            {/* Large centered champagne-gold padlock */}
            <div className="flex flex-col items-center text-center">
              <div className="mb-4 text-[#E0BC87] drop-shadow-[0_4px_14px_rgba(0,0,0,0.4)]" aria-hidden="true">
                <svg viewBox="0 0 48 56" className="h-12 w-12" fill="none">
                  <defs>
                    <linearGradient id="cv-lock-gold" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#F1D39C" />
                      <stop offset="60%" stopColor="#CFA96C" />
                      <stop offset="100%" stopColor="#A98448" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M14 23V16C14 10.4772 18.4772 6 24 6C29.5228 6 34 10.4772 34 16V23"
                    stroke="url(#cv-lock-gold)"
                    strokeWidth="4.2"
                    strokeLinecap="round"
                  />
                  <rect
                    x="7"
                    y="22"
                    width="34"
                    height="27"
                    rx="6"
                    fill="url(#cv-lock-gold)"
                  />
                  <circle cx="24" cy="33.5" r="3" fill="#1D1C1A" />
                  <path
                    d="M24 35.5V41"
                    stroke="#1D1C1A"
                    strokeWidth="2.6"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
              <h1 className="font-editorial text-[34px] font-semibold leading-tight text-[#F4F0E8] drop-shadow-[0_2px_10px_rgba(0,0,0,0.45)]">
                Welcome to CSM Memory lane
              </h1>
              <p className="mt-2 text-sm text-[#EFEAE0]">
                A private space for our section.
              </p>
            </div>

            <form onSubmit={handleUnlock} className="mt-7 space-y-4">
              <div className="relative">
                <label htmlFor="vault-entry-password" className="sr-only">
                  Enter website password
                </label>
                <Lock className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#EAE5DA]/80" />
                <input
                  id="vault-entry-password"
                  type={showEntryPassword ? 'text' : 'password'}
                  value={entryPassword}
                  onChange={(e) => {
                    setEntryPassword(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  autoComplete="current-password"
                  autoFocus
                  placeholder="Enter website password"
                  className="glass-input w-full rounded-xl py-3.5 pl-11 pr-12 text-sm text-[#F4F0E8] placeholder:text-[#EAE5DA]/70"
                />
                <button
                  type="button"
                  onClick={() => setShowEntryPassword((v) => !v)}
                  aria-label={showEntryPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1 text-[#EAE5DA]/80 hover:text-[#F4F0E8] transition-colors"
                >
                  {showEntryPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>

              {autoLockedNotice && !errorMsg && (
                <p
                  role="status"
                  className="rounded-xl border border-[#E0BC87]/40 bg-[#E0BC87]/12 px-4 py-2 text-center text-xs text-[#F4E1B9]"
                >
                  Website auto-locked for privacy when you left. Enter password to continue.
                </p>
              )}

              {errorMsg && (
                <motion.p
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  role="alert"
                  className="rounded-xl border border-[#E36B65]/50 bg-[#E36B65]/20 px-4 py-2.5 text-center text-xs text-[#FFD2CF]"
                >
                  {errorMsg}
                </motion.p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#D4AF72]/92 to-[#E5C68D]/92 px-5 py-3.5 text-sm font-semibold text-[#171817] shadow-lg hover:brightness-105 transition-all disabled:opacity-50"
              >
                <span>{submitting ? 'Verifying…' : 'Unlock Website'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>

            {/* Hairline divider signature matching Panel 1 */}
            <div className="mt-7 flex items-center justify-center gap-3 text-[11px] tracking-wide text-[#F1D39C]">
              <span className="h-px w-10 bg-gradient-to-r from-transparent to-[#E0BC87]/60" />
              <span>Our College · Our Memories</span>
              <span className="h-px w-10 bg-gradient-to-l from-transparent to-[#E0BC87]/60" />
            </div>
            </section>
          </motion.div>
        )}
      </main>

      {/* Discreet translucent glass footer with separate admin portal entry */}
      <footer className="glass-bar relative z-10 flex flex-wrap items-center justify-between gap-4 border-t px-6 py-3.5 text-xs text-[#E5E0D6] md:px-12">
        <span>{status.sectionName} · Private Archive</span>
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => onNavigatePortal('/media-admin')}
            className="hover:text-[#E0BC87] transition-colors whitespace-nowrap"
          >
            Media Admin
          </button>
          <span aria-hidden="true" className="text-white/30">
            ·
          </span>
          <button
            type="button"
            onClick={() => onNavigatePortal('/master-admin')}
            className="hover:text-[#E0BC87] transition-colors whitespace-nowrap"
          >
            Master Admin
          </button>
        </div>
      </footer>
    </div>
  );
}
