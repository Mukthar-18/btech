import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Film,
  ImageIcon,
  Loader2,
  X,
} from 'lucide-react';
import type { MediaItem } from '../types';

interface MediaLightboxProps {
  items: MediaItem[];
  currentIndex: number | null;
  onClose: () => void;
  onChangeIndex: (nextIndex: number) => void;
}

function getDocumentExtension(item: MediaItem): string {
  const source = item.fileName || item.signedUrl || '';
  const clean = source.split('?')[0];
  const dot = clean.lastIndexOf('.');
  if (dot !== -1) {
    const ext = clean.slice(dot + 1).toUpperCase().slice(0, 6);
    if (ext) return ext;
  }
  if (item.mimeType === 'application/pdf') return 'PDF';
  return 'DOC';
}

function formatFileSize(bytes: number | null): string | null {
  if (!bytes || bytes <= 0) return null;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function MediaLightbox({
  items,
  currentIndex,
  onClose,
  onChangeIndex,
}: MediaLightboxProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const item = currentIndex !== null ? items[currentIndex] ?? null : null;

  useEffect(() => {
    setImgFailed(false);
    setDownloading(false);
  }, [item?.id]);

  const handleDownloadItem = async (target: MediaItem) => {
    const rawUrl = target.signedUrl;
    if (!rawUrl || downloading) return;
    setDownloading(true);
    const preferredName =
      target.fileName ||
      `${target.title.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 80) || 'memory'}`;

    try {
      const isSameOriginApi = rawUrl.startsWith('/api/media/file/');
      if (isSameOriginApi) {
        const sep = rawUrl.includes('?') ? '&' : '?';
        const downloadUrl = `${rawUrl}${sep}download=1`;
        const a = document.createElement('a');
        a.href = downloadUrl;
        a.download = preferredName;
        a.rel = 'noopener noreferrer';
        document.body.appendChild(a);
        a.click();
        a.remove();
        return;
      }

      // Cross-origin HTTPS (Firebase Cloud Storage): fetch into a short-lived local object URL
      // so the browser honors the original filename instead of opening inline.
      const resp = await fetch(rawUrl, { mode: 'cors' });
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      const blob = await resp.blob();
      const objUrl = URL.createObjectURL(blob);
      try {
        const a = document.createElement('a');
        a.href = objUrl;
        a.download = preferredName;
        document.body.appendChild(a);
        a.click();
        a.remove();
      } finally {
        window.setTimeout(() => URL.revokeObjectURL(objUrl), 5000);
      }
    } catch {
      // Fallback when CORS blocks direct fetch: open permanent HTTPS link directly in a new tab.
      const a = document.createElement('a');
      a.href = rawUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      a.remove();
    } finally {
      setDownloading(false);
    }
  };

  useEffect(() => {
    if (currentIndex === null) return;

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowLeft' && items.length > 1) {
        onChangeIndex((currentIndex - 1 + items.length) % items.length);
      } else if (e.key === 'ArrowRight' && items.length > 1) {
        onChangeIndex((currentIndex + 1) % items.length);
      }
    };

    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', handleKey);
    };
  }, [currentIndex, items.length, onClose, onChangeIndex]);

  const formatDate = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  };

  const isVideo =
    item?.mediaType === 'video' ||
    item?.mediaType === 'youtube' ||
    item?.mediaType === 'external_video';
  const isDocument = item?.mediaType === 'document';
  const isPdf = Boolean(
    item &&
      isDocument &&
      (item.mimeType === 'application/pdf' ||
        /\.pdf($|\?)/i.test(item.fileName || item.signedUrl || ''))
  );
  const docExt = item ? getDocumentExtension(item) : 'DOC';
  const formattedSize = item ? formatFileSize(item.fileSizeBytes) : null;

  return (
    <AnimatePresence>
      {item && currentIndex !== null && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-[80] flex flex-col bg-[#0D0E0D]/72 backdrop-blur-2xl"
          role="dialog"
          aria-modal="true"
          aria-label={item.title}
        >
          {/* Top bar */}
          <div className="glass-bar flex items-center justify-between border-b px-5 py-3.5">
            <div className="flex items-center gap-3 text-xs text-[#E5E0D6] min-w-0">
              <span className="font-mono tabular-nums text-[#F1D39C]">
                {String(currentIndex + 1).padStart(2, '0')} / {String(items.length).padStart(2, '0')}
              </span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{item.collectionName}</span>
            </div>
            <div className="flex items-center gap-2">
              {item.signedUrl && item.mediaType !== 'youtube' && (
                <button
                  type="button"
                  disabled={downloading}
                  onClick={() => void handleDownloadItem(item)}
                  className="glass-button inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-[#F4F0E8] hover:text-[#F1D39C] disabled:opacity-60"
                >
                  {downloading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  <span className="hidden sm:inline">{downloading ? 'Downloading…' : 'Download'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close viewer"
                className="glass-button inline-flex h-10 w-10 items-center justify-center rounded-xl text-[#F4F0E8] hover:text-[#F1D39C]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Main media viewport */}
          <div className="relative flex flex-1 items-center justify-center overflow-hidden px-4 py-6 md:px-16">
            {items.length > 1 && (
              <button
                type="button"
                onClick={() => onChangeIndex((currentIndex - 1 + items.length) % items.length)}
                aria-label="Previous memory"
                className="glass-button absolute left-3 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full text-[#F4F0E8] hover:text-[#F1D39C] md:left-6"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            )}

            <motion.div
              key={item.id}
              initial={{ opacity: 0, scale: 0.985 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="flex max-h-[68vh] w-full max-w-5xl items-center justify-center"
            >
              {item.mediaType === 'youtube' && item.youtubeId ? (
                <div className="aspect-video w-full max-w-4xl overflow-hidden rounded-2xl border border-white/20 bg-black/70 shadow-2xl">
                  <iframe
                    src={`https://www.youtube-nocookie.com/embed/${item.youtubeId}?rel=0`}
                    title={item.title}
                    className="h-full w-full"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                    allowFullScreen
                  />
                </div>
              ) : isVideo && item.signedUrl ? (
                <video
                  src={item.signedUrl}
                  controls
                  playsInline
                  className="max-h-[68vh] max-w-full rounded-2xl border border-white/20 bg-black/70 shadow-2xl"
                />
              ) : isPdf && item.signedUrl ? (
                <div className="flex h-[65vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/20 bg-black/50 shadow-2xl">
                  <iframe
                    src={item.signedUrl}
                    title={item.title}
                    className="h-full w-full flex-1 bg-white"
                  />
                  <div className="flex items-center justify-between border-t border-white/15 bg-black/65 px-4 py-2.5 text-xs text-[#E5E0D6]">
                    <span className="truncate">{item.fileName || item.title}</span>
                    <a
                      href={item.signedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 font-medium text-[#F1D39C] hover:underline shrink-0"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Open Full PDF</span>
                    </a>
                  </div>
                </div>
              ) : isDocument ? (
                <div className="glass-card flex w-full max-w-2xl flex-col items-center justify-center rounded-2xl p-8 text-center text-[#E5E0D6]">
                  <div className="glass-gold-active flex h-16 w-16 items-center justify-center rounded-2xl text-[#F1D39C]">
                    <FileText className="h-8 w-8" />
                  </div>
                  <span className="mt-4 rounded-lg border border-[#F1D39C]/35 bg-[#F1D39C]/12 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#F1D39C]">
                    {docExt} DOCUMENT{formattedSize ? ` · ${formattedSize}` : ''}
                  </span>
                  <p className="mt-3 font-editorial text-2xl font-semibold text-[#F4F0E8]">
                    {item.fileName || item.title}
                  </p>
                  <p className="mt-1.5 text-xs text-[#E5E0D6]/85">
                    Stored in archive. Open or download the document to view it on your device.
                  </p>
                  {item.signedUrl && (
                    <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                      <a
                        href={item.signedUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#D4AF72]/95 to-[#E5C68D]/95 px-5 py-2.5 text-xs font-semibold text-[#171817] hover:brightness-105"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Open Document</span>
                      </a>
                      <button
                        type="button"
                        disabled={downloading}
                        onClick={() => void handleDownloadItem(item)}
                        className="glass-button inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-medium text-[#F4F0E8] disabled:opacity-60"
                      >
                        {downloading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#F1D39C]" />
                        ) : (
                          <Download className="h-3.5 w-3.5 text-[#F1D39C]" />
                        )}
                        <span>{downloading ? 'Downloading…' : 'Download'}</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : item.signedUrl && !imgFailed ? (
                <img
                  src={item.signedUrl}
                  alt={item.title}
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="max-h-[68vh] max-w-full rounded-2xl border border-white/20 object-contain shadow-2xl"
                />
              ) : (
                <div className="glass-card flex aspect-video w-full max-w-3xl flex-col items-center justify-center rounded-2xl p-8 text-center text-[#E5E0D6]">
                  {isVideo ? (
                    <Film className="mb-3 h-10 w-10 text-[#E0BC87]" />
                  ) : (
                    <ImageIcon className="mb-3 h-10 w-10 text-[#E0BC87]" />
                  )}
                  <p className="font-editorial text-xl text-[#F4F0E8]">{item.title}</p>
                  <p className="mt-1 text-xs">Preview unavailable for this media source.</p>
                </div>
              )}
            </motion.div>

            {items.length > 1 && (
              <button
                type="button"
                onClick={() => onChangeIndex((currentIndex + 1) % items.length)}
                aria-label="Next memory"
                className="glass-button absolute right-3 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full text-[#F4F0E8] hover:text-[#F1D39C] md:right-6"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            )}
          </div>

          {/* Editorial metadata footer */}
          <div className="glass-bar border-t px-6 py-4">
            <div className="mx-auto flex max-w-5xl flex-col justify-between gap-3 md:flex-row md:items-end">
              <div className="max-w-2xl">
                <h2 className="font-editorial text-2xl font-semibold text-[#F4F0E8] md:text-3xl">
                  {item.title}
                </h2>
                {item.description && (
                  <p className="mt-1.5 text-sm leading-relaxed text-[#E2DDD4]">
                    {item.description}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#E2DDD4] shrink-0">
                <span>Event {formatDate(item.eventDate)}</span>
                <span aria-hidden="true">·</span>
                <span>Uploaded {formatDate(item.createdAt)}</span>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
