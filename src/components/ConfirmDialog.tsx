import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, X } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-dialog-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={busy ? undefined : onCancel}
            className="fixed inset-0 bg-black/50 backdrop-blur-md"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="glass-panel relative z-10 w-full max-w-md rounded-2xl p-6"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                {destructive && (
                  <AlertTriangle className="mt-1 h-5 w-5 shrink-0 text-[#E36B65]" />
                )}
                <div>
                  <h3
                    id="confirm-dialog-title"
                    className="font-editorial text-2xl font-semibold text-[#F4F0E8]"
                  >
                    {title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#E2DDD4]">
                    {description}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onCancel}
                disabled={busy}
                aria-label="Close dialog"
                className="text-[#E2DDD4]/75 hover:text-[#F4F0E8] transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onCancel}
                disabled={busy}
                className="glass-button rounded-xl px-4 py-2 text-sm font-medium text-[#F4F0E8] whitespace-nowrap"
              >
                {cancelLabel}
              </button>
              <button
                type="button"
                onClick={onConfirm}
                disabled={busy}
                className={`rounded-xl px-4 py-2 text-sm font-semibold transition-all whitespace-nowrap disabled:opacity-50 ${
                  destructive
                    ? 'bg-[#E36B65]/90 text-[#171817] hover:bg-[#ec827c]'
                    : 'bg-gradient-to-r from-[#D4AF72]/95 to-[#E5C68D]/95 text-[#171817] hover:brightness-105'
                }`}
              >
                {busy ? 'Processing…' : confirmLabel}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
