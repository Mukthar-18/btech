import { useState, type FormEvent } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, ArrowRight, Eye, EyeOff, KeyRound, Lock, Shield } from 'lucide-react';
import { api } from '../lib/api';
import type { AdminProfilePublic } from '../types';
import { BrandMark } from './BrandMark';

interface AdminLoginPageProps {
  portalType: 'media_admin' | 'master_admin';
  heroBackdropUrl: string;
  onSuccess: (profile: AdminProfilePublic) => Promise<void>;
  onBackToVault: () => void;
  onSwitchPortal: (target: '/media-admin' | '/master-admin') => void;
}

export function AdminLoginPage({
  portalType,
  heroBackdropUrl: _heroBackdropUrl,
  onSuccess,
  onBackToVault,
  onSwitchPortal,
}: AdminLoginPageProps) {
  const prefersReduced = useReducedMotion();

  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showResetHelp, setShowResetHelp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isMaster = portalType === 'master_admin';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!password) {
      setErrorMsg('Enter your administrator password.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = isMaster
        ? await api.loginMasterAdmin(password)
        : await api.loginMediaAdmin(password);
      await onSuccess(res.profile);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen w-full flex-col justify-between overflow-x-clip">
      <header className="glass-bar relative z-10 flex items-center justify-between border-b px-6 py-4 md:px-12">
        <BrandMark size="md" onClick={onBackToVault} />
        <button
          type="button"
          onClick={onBackToVault}
          className="glass-button inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium text-[#F4F0E8] whitespace-nowrap"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Return to Archive</span>
        </button>
      </header>

      <main className="relative z-10 flex flex-1 items-center justify-center px-5 py-10">
        <motion.div
          initial={prefersReduced ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-[440px]"
        >
          <section className="glass-panel w-full rounded-2xl px-8 py-10 sm:px-10">
          <div className="flex flex-col items-center text-center">
            <div className="glass-gold-active mb-4 flex h-12 w-12 items-center justify-center rounded-xl text-[#F1D39C]">
              {isMaster ? <Shield className="h-6 w-6" /> : <KeyRound className="h-6 w-6" />}
            </div>
            <p className="text-xs font-medium text-[#F1D39C]">
              {isMaster ? 'Highest Privilege Console' : 'Authorized Archivist Portal'}
            </p>
            <h1 className="mt-1.5 font-editorial text-3xl font-semibold text-[#F4F0E8] drop-shadow-[0_2px_10px_rgba(0,0,0,0.45)] md:text-4xl">
              {isMaster ? 'Master Admin Login' : 'Media Admin Login'}
            </h1>
            <p className="mt-2 text-sm text-[#EFEAE0]">
              {isMaster
                ? 'Enter the Master Admin password to manage security controls and administrators.'
                : 'Enter your Media Admin password to upload, organize, and curate college memories.'}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="mt-7 space-y-4">
            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="admin-password"
                  className="block text-xs font-medium text-[#EFEAE0]"
                >
                  Administrator Password
                </label>
                {!isMaster && (
                  <button
                    type="button"
                    onClick={() => setShowResetHelp((v) => !v)}
                    className="text-xs text-[#F1D39C] hover:underline"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#EAE5DA]/80" />
                <input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  autoFocus
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder={isMaster ? 'Enter Master Admin password' : 'Enter Media Admin password'}
                  className="glass-input w-full rounded-xl py-3.5 pl-11 pr-12 text-sm text-[#F4F0E8] placeholder:text-[#EAE5DA]/65"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1 text-[#EAE5DA]/80 hover:text-[#F4F0E8]"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {showResetHelp && !isMaster && (
              <div className="glass-subtle rounded-xl p-3.5 text-xs leading-relaxed text-[#EFEAE0]">
                Password resets for Media Admins are controlled exclusively by the Master Administrator. Contact your section Master Admin to assign a new access password.
              </div>
            )}

            {errorMsg && (
              <p
                role="alert"
                className="rounded-xl border border-[#E36B65]/50 bg-[#E36B65]/20 px-4 py-2.5 text-center text-xs text-[#FFD2CF]"
              >
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#D4AF72]/92 to-[#E5C68D]/92 px-5 py-3.5 text-sm font-semibold text-[#171817] shadow-lg hover:brightness-105 transition-all disabled:opacity-50"
            >
              <span>
                {submitting
                  ? 'Authenticating…'
                  : isMaster
                  ? 'Enter Master Console'
                  : 'Enter Media Portal'}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="mt-6 border-t border-white/15 pt-4 text-center text-xs text-[#E5E0D6]">
            {isMaster ? (
              <button
                type="button"
                onClick={() => onSwitchPortal('/media-admin')}
                className="hover:text-[#F1D39C] transition-colors"
              >
                Switch to Media Admin Login
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onSwitchPortal('/master-admin')}
                className="hover:text-[#F1D39C] transition-colors"
              >
                Switch to Master Admin Login
              </button>
            )}
          </div>
          </section>
        </motion.div>
      </main>

      <footer className="glass-bar relative z-10 border-t px-6 py-3.5 text-center text-xs text-[#E5E0D6]">
        CSM Memory lane Security · All login attempts and privileged actions are audited.
      </footer>
    </div>
  );
}
