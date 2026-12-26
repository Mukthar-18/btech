import { Suspense, lazy, memo, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code2,
  Compass,
  FileText,
  Film,
  Folder,
  Grid2X2,
  Heart,
  Image as ImageIcon,
  LayoutGrid,
  LogOut,
  Menu,
  Music,
  Play,
  Search,
  Shield,
  Sparkles,
  User,
  Users,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { useVaultRealtimeSync } from '../lib/realtimeSync';
import type { CollectionItem, CollectionPreviewItem, MediaItem, VaultStats } from '../types';
import { BrandMark } from './BrandMark';
import { useToast } from './Toast';

const MediaLightbox = lazy(() =>
  import('./MediaLightbox').then((m) => ({ default: m.MediaLightbox }))
);

export type StudentSectionView = 'home' | 'collections' | 'about';

interface StudentVaultPageProps {
  activeView: StudentSectionView;
  onChangeView: (view: StudentSectionView) => void;
  heroBackdropUrl: string;
  passwordProtectionEnabled: boolean;
  onLockedOut: () => Promise<void>;
  onNavigatePortal: (route: '/media-admin' | '/master-admin') => void;
}

function getCollectionIcon(slug: string) {
  if (slug.includes('class')) return BookOpen;
  if (slug.includes('event') && !slug.includes('cultural')) return Users;
  if (slug.includes('trip')) return Compass;
  if (slug.includes('hack')) return Code2;
  if (slug.includes('cultural')) return Music;
  if (slug.includes('farewell')) return Award;
  if (slug.includes('friend')) return Heart;
  if (slug.includes('special')) return Sparkles;
  return Folder;
}

function AnimatedStatNumber({ value }: { value: number }) {
  const prefersReduced = useReducedMotion();
  const [display, setDisplay] = useState(prefersReduced ? value : 0);
  const displayRef = useRef(display);
  displayRef.current = display;

  useEffect(() => {
    if (prefersReduced) {
      setDisplay(value);
      return;
    }
    let frame = 0;
    const totalFrames = 22;
    const startVal = displayRef.current;
    const diff = value - startVal;
    const timer = window.setInterval(() => {
      frame += 1;
      const progress = 1 - Math.pow(1 - frame / totalFrames, 3);
      setDisplay(Math.round(startVal + diff * progress));
      if (frame >= totalFrames) {
        window.clearInterval(timer);
        setDisplay(value);
      }
    }, 18);
    return () => window.clearInterval(timer);
  }, [value, prefersReduced]);

  return <span className="tabular-nums">{display}</span>;
}

function getDocExtLabel(mimeType?: string | null, fileName?: string | null): string {
  const source = fileName || '';
  const dot = source.lastIndexOf('.');
  if (dot !== -1) {
    const ext = source.slice(dot + 1).toUpperCase().slice(0, 6);
    if (ext) return ext;
  }
  if (mimeType === 'application/pdf') return 'PDF';
  if (mimeType?.includes('word')) return 'DOCX';
  if (mimeType?.includes('sheet') || mimeType?.includes('excel')) return 'XLSX';
  if (mimeType?.includes('presentation') || mimeType?.includes('powerpoint')) return 'PPTX';
  if (mimeType === 'text/csv') return 'CSV';
  if (mimeType === 'text/plain') return 'TXT';
  return 'DOC';
}

const MediaThumbnail = memo(function MediaThumbnail({
  item,
  aspectClass = 'aspect-[4/3]',
}: {
  item: MediaItem;
  aspectClass?: string;
}) {
  const [failed, setFailed] = useState(false);
  const isVideo =
    item.mediaType === 'video' ||
    item.mediaType === 'youtube' ||
    item.mediaType === 'external_video';
  const isDocument = item.mediaType === 'document';
  const docBadge = isDocument ? getDocExtLabel(item.mimeType, item.fileName || item.title) : null;
  const src = item.thumbnailSignedUrl || item.signedUrl;

  return (
    <div className={`relative w-full overflow-hidden bg-black/25 ${aspectClass}`}>
      {isDocument ? (
        <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#2B251D]/75 via-[#1C1D1B]/80 to-[#141514]/85 p-5 text-center text-[#F4F0E8] backdrop-blur-md">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#E0BC87]/40 bg-[#E0BC87]/15 text-[#F1D39C]">
            <FileText className="h-7 w-7" />
          </div>
          <span className="mt-3 rounded-md border border-[#F1D39C]/35 bg-[#F1D39C]/12 px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-[#F1D39C]">
            {docBadge}
          </span>
          <span className="mt-2 line-clamp-1 max-w-[90%] text-xs text-[#E5E0D6]">
            {item.fileName || item.title}
          </span>
        </div>
      ) : src && !failed && item.mediaType !== 'video' && item.mediaType !== 'external_video' ? (
        <img
          src={src}
          alt={item.title}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
        />
      ) : (item.mediaType === 'video' || item.mediaType === 'external_video') && item.signedUrl ? (
        <video
          src={item.signedUrl}
          muted
          playsInline
          preload="metadata"
          className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center bg-white/5 p-4 text-center text-[#E5E0D6] backdrop-blur-md">
          {isVideo ? (
            <Film className="h-7 w-7 text-[#E0BC87]" />
          ) : (
            <ImageIcon className="h-7 w-7 text-[#E0BC87]" />
          )}
          <span className="mt-2 line-clamp-1 text-xs">{item.title}</span>
        </div>
      )}

      {isVideo && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/20 transition-colors group-hover:bg-black/10">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/65 text-[#F1D39C] shadow-md">
            <Play className="ml-0.5 h-4 w-4 fill-current" />
          </span>
        </div>
      )}
    </div>
  );
});

const CollectionPreviewTile = memo(function CollectionPreviewTile({
  item,
  extraCount,
  variant,
}: {
  item: CollectionPreviewItem;
  extraCount?: number;
  variant: 'dark' | 'luxe';
}) {
  const [failed, setFailed] = useState(false);
  const isVideo =
    item.mediaType === 'video' ||
    item.mediaType === 'youtube' ||
    item.mediaType === 'external_video';
  const isDocument = item.mediaType === 'document';
  const docBadge = isDocument ? getDocExtLabel(item.mimeType, item.fileName || item.title) : null;
  const hasSeparateThumb = Boolean(
    item.thumbnailSignedUrl && item.thumbnailSignedUrl !== item.signedUrl
  );
  const canRenderImg =
    !isDocument &&
    Boolean(item.thumbnailSignedUrl || item.signedUrl) &&
    !failed &&
    (item.mediaType === 'photo' ||
      item.mediaType === 'external_image' ||
      item.mediaType === 'youtube' ||
      hasSeparateThumb);
  const imgSrc = item.thumbnailSignedUrl || item.signedUrl;

  return (
    <div
      className={`relative h-full w-full overflow-hidden ${
        variant === 'luxe' ? 'bg-[#EADBC0]/45' : 'bg-black/30'
      }`}
    >
      {isDocument ? (
        <div
          className={`flex h-full w-full flex-col items-center justify-center gap-1 p-1.5 ${
            variant === 'luxe'
              ? 'bg-[#EADBC0]/75 text-[#9B7135]'
              : 'bg-[#1D1E1B]/80 text-[#F4D9A0]'
          }`}
        >
          <FileText className="h-4 w-4" />
          <span className="font-mono text-[9px] font-semibold tracking-wider">{docBadge}</span>
        </div>
      ) : canRenderImg && imgSrc ? (
        <img
          src={imgSrc}
          alt={item.title}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.05]"
        />
      ) : (item.mediaType === 'video' || item.mediaType === 'external_video') && item.signedUrl ? (
        <video
          src={item.signedUrl}
          muted
          playsInline
          preload="metadata"
          className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.05]"
        />
      ) : (
        <div
          className={`flex h-full w-full items-center justify-center ${
            variant === 'luxe' ? 'text-[#9B7135]' : 'text-[#F4D9A0]'
          }`}
        >
          {isVideo ? <Film className="h-5 w-5" /> : <ImageIcon className="h-5 w-5" />}
        </div>
      )}

      {isVideo && (!extraCount || extraCount <= 0) && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/20"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-black/65 text-[#F1D39C] shadow-sm">
            <Play className="ml-0.5 h-3 w-3 fill-current" />
          </span>
        </span>
      )}

      {typeof extraCount === 'number' && extraCount > 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/55">
          <span className="font-mono text-sm font-semibold text-[#FAF7F0] tabular-nums">
            +{extraCount}
          </span>
        </div>
      )}
    </div>
  );
});

const CollectionFolderCard = memo(function CollectionFolderCard({
  col,
  index,
  variant,
  animateInView,
  onClick,
}: {
  col: CollectionItem;
  index: number;
  variant: 'dark' | 'luxe';
  animateInView: boolean;
  onClick: () => void;
}) {
  const prefersReduced = useReducedMotion();
  const [fallbackCoverFailed, setFallbackCoverFailed] = useState(false);
  const previews = (col.previewItems || []).slice(0, 4);
  const Icon = getCollectionIcon(col.slug);

  const countLabel =
    col.mediaCount === 0
      ? 'Empty folder'
      : [
          col.photoCount > 0 ? `${col.photoCount} ${col.photoCount === 1 ? 'Photo' : 'Photos'}` : null,
          col.videoCount > 0 ? `${col.videoCount} ${col.videoCount === 1 ? 'Video' : 'Videos'}` : null,
          col.documentCount > 0 ? `${col.documentCount} ${col.documentCount === 1 ? 'Doc' : 'Docs'}` : null,
        ]
          .filter(Boolean)
          .join(' · ');

  const insideTitles = previews.slice(0, 2).map((p) => p.title);
  const remainingTitleCount = Math.max(0, col.mediaCount - insideTitles.length);
  const insideLabel =
    insideTitles.length > 0
      ? `Inside: ${insideTitles.join(' · ')}${remainingTitleCount > 0 ? ` · +${remainingTitleCount} more` : ''}`
      : col.description || 'No photos, videos, or documents inside yet';

  const cardClass =
    variant === 'luxe'
      ? 'glass-luxe-card glass-sheen group flex w-full flex-col overflow-hidden rounded-2xl text-left'
      : 'glass-parchment-card glass-sheen group flex w-full flex-col overflow-hidden rounded-2xl text-left';

  const motionProps = animateInView
    ? {
        initial: prefersReduced ? false : { opacity: 0, y: 24, scale: 0.97 },
        whileInView: { opacity: 1, y: 0, scale: 1 },
        viewport: { once: true, amount: 0.1 },
      }
    : {
        initial: prefersReduced ? false : { opacity: 0, y: 20, scale: 0.97 },
        animate: { opacity: 1, y: 0, scale: 1 },
      };

  return (
    <motion.button
      type="button"
      onClick={onClick}
      {...motionProps}
      transition={{
        duration: 0.45,
        delay: Math.min(index * 0.05, 0.32),
        ease: [0.22, 1, 0.36, 1],
      }}
      whileHover={prefersReduced ? undefined : { y: -6, scale: 1.015 }}
      whileTap={prefersReduced ? undefined : { scale: 0.985 }}
      className={cardClass}
    >
      {/* Folder visual collage showing the real photos/videos inside */}
      <div
        className={`relative aspect-[16/10] w-full overflow-hidden ${
          variant === 'luxe' ? 'bg-[#3B291C]/10' : 'bg-black/25'
        }`}
      >
        {previews.length === 1 && (
          <CollectionPreviewTile item={previews[0]} variant={variant} />
        )}
        {previews.length === 2 && (
          <div className="grid h-full w-full grid-cols-2 gap-0.5">
            <CollectionPreviewTile item={previews[0]} variant={variant} />
            <CollectionPreviewTile item={previews[1]} variant={variant} />
          </div>
        )}
        {previews.length === 3 && (
          <div className="grid h-full w-full grid-cols-12 gap-0.5">
            <div className="col-span-7 h-full">
              <CollectionPreviewTile item={previews[0]} variant={variant} />
            </div>
            <div className="col-span-5 grid h-full grid-rows-2 gap-0.5">
              <CollectionPreviewTile item={previews[1]} variant={variant} />
              <CollectionPreviewTile item={previews[2]} variant={variant} />
            </div>
          </div>
        )}
        {previews.length >= 4 && (
          <div className="grid h-full w-full grid-cols-2 grid-rows-2 gap-0.5">
            <CollectionPreviewTile item={previews[0]} variant={variant} />
            <CollectionPreviewTile item={previews[1]} variant={variant} />
            <CollectionPreviewTile item={previews[2]} variant={variant} />
            <CollectionPreviewTile
              item={previews[3]}
              extraCount={col.mediaCount > 4 ? col.mediaCount - 4 : 0}
              variant={variant}
            />
          </div>
        )}
        {previews.length === 0 && (
          col.coverSignedUrl && !fallbackCoverFailed && col.coverMediaType !== 'video' && col.coverMediaType !== 'external_video' ? (
            <img
              src={col.coverSignedUrl}
              alt={col.name}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setFallbackCoverFailed(true)}
              className="h-full w-full object-cover opacity-85 transition-transform duration-500 ease-out group-hover:scale-[1.05]"
            />
          ) : (
            <div
              className={`flex h-full w-full flex-col items-center justify-center gap-2 ${
                variant === 'luxe' ? 'text-[#9B7135]' : 'text-[#F4D9A0]'
              }`}
            >
              <Icon className="h-7 w-7" />
              <span className="text-xs font-medium opacity-80">Folder ready</span>
            </div>
          )
        )}
      </div>

      {/* Clean docked folder footer showing folder name, counts, and what's inside */}
      <div
        className={`flex flex-1 flex-col justify-between gap-2 border-t p-4 ${
          variant === 'luxe' ? 'border-[#9B7135]/20' : 'border-white/20'
        }`}
      >
        <div className="flex items-start justify-between gap-2.5">
          <div className="min-w-0">
            <h3
              className={`truncate text-base font-semibold transition-colors ${
                variant === 'luxe'
                  ? 'text-[#3B291C] group-hover:text-[#9B7135]'
                  : 'text-[#FAF7F0] group-hover:text-[#F4D9A0]'
              }`}
            >
              {col.name}
            </h3>
            <p
              className={`mt-0.5 text-xs font-medium tabular-nums ${
                variant === 'luxe' ? 'text-[#9B7135]' : 'text-[#F4D9A0]'
              }`}
            >
              {countLabel}
            </p>
          </div>
          <span
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-all ${
              variant === 'luxe'
                ? 'glass-luxe-btn text-[#9B7135] group-hover:border-[#9B7135] group-hover:bg-[#9B7135] group-hover:text-[#FFF9EE]'
                : 'glass-parchment-btn text-[#F4D9A0] group-hover:border-[#E0BC87] group-hover:bg-[#E0BC87] group-hover:text-[#171817]'
            }`}
          >
            <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </div>

        <p
          className={`truncate text-xs ${
            variant === 'luxe' ? 'text-[#3B291C]/75' : 'text-[#E5E0D6]/85'
          }`}
        >
          {insideLabel}
        </p>
      </div>
    </motion.button>
  );
});

export function StudentVaultPage({
  activeView,
  onChangeView,
  heroBackdropUrl: _heroBackdropUrl,
  passwordProtectionEnabled,
  onLockedOut,
  onNavigatePortal,
}: StudentVaultPageProps) {
  const { notify } = useToast();
  const prefersReduced = useReducedMotion();

  const [stats, setStats] = useState<VaultStats | null>(null);
  const [collections, setCollections] = useState<CollectionItem[]>([]);
  const [featured, setFeatured] = useState<MediaItem[]>([]);
  const [galleryItems, setGalleryItems] = useState<MediaItem[]>([]);
  const [totalGallery, setTotalGallery] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [loadingInitial, setLoadingInitial] = useState(true);
  const [loadingGallery, setLoadingGallery] = useState(false);

  // Filters & view state
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedCollectionId, setSelectedCollectionId] = useState<string>('all');
  const [mediaKind, setMediaKind] = useState<'all' | 'photo' | 'video' | 'document'>('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [layoutMode, setLayoutMode] = useState<'grid' | 'masonry'>('grid');
  const [page, setPage] = useState(1);

  // Menus & Lightbox
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [lightboxSource, setLightboxSource] = useState<MediaItem[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const homeBelowFoldRef = useRef<HTMLDivElement>(null);
  const profileMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const loadInitialData = useCallback(
    async (silent = false) => {
      if (!silent) setLoadingInitial(true);
      try {
        const [statsRes, colsRes, featRes] = await Promise.all([
          api.getStats(),
          api.getCollections(),
          api.getMedia({ featured: true, pageSize: 6, sort: 'newest' }),
        ]);
        setStats(statsRes);
        setCollections(colsRes);
        setFeatured(featRes.items);
        setSelectedCollectionId((prev) =>
          prev === 'all' || colsRes.some((c) => c.id === prev) ? prev : 'all'
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to load archive.';
        if (msg.toLowerCase().includes('verification') || msg.toLowerCase().includes('401')) {
          await onLockedOut();
          return;
        }
        if (!silent) notify(msg, 'error');
      } finally {
        if (!silent) setLoadingInitial(false);
      }
    },
    [notify, onLockedOut]
  );

  const loadGallery = useCallback(
    async (silent = false) => {
      if (!silent) setLoadingGallery(true);
      try {
        const res = await api.getMedia({
          search: debouncedSearch,
          collectionId: selectedCollectionId,
          kind: mediaKind,
          sort: sortOrder,
          page,
          pageSize: 9,
        });
        setGalleryItems(res.items);
        setTotalGallery(res.total);
        setTotalPages(res.totalPages);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to load gallery.';
        if (msg.toLowerCase().includes('verification') || msg.toLowerCase().includes('401')) {
          await onLockedOut();
          return;
        }
        if (!silent) notify(msg, 'error');
      } finally {
        if (!silent) setLoadingGallery(false);
      }
    },
    [debouncedSearch, selectedCollectionId, mediaKind, sortOrder, page, notify, onLockedOut]
  );

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);

  useEffect(() => {
    void loadGallery();
  }, [loadGallery]);

  // Keep open lightbox in sync if an admin edits or deletes the currently viewed item live
  useEffect(() => {
    if (lightboxIndex === null) return;
    const activeItem = lightboxSource[lightboxIndex];
    if (!activeItem) return;
    const latestMap = new Map<string, MediaItem>();
    featured.forEach((m) => latestMap.set(m.id, m));
    galleryItems.forEach((m) => latestMap.set(m.id, m));
    const updatedSource = lightboxSource
      .map((m) => latestMap.get(m.id))
      .filter((m): m is MediaItem => Boolean(m));
    if (updatedSource.length === 0) {
      setLightboxIndex(null);
      setLightboxSource([]);
      return;
    }
    const nextIdx = updatedSource.findIndex((m) => m.id === activeItem.id);
    const hasChanges =
      updatedSource.length !== lightboxSource.length ||
      updatedSource.some((m, i) => m.updatedAt !== lightboxSource[i]?.updatedAt);
    if (hasChanges) {
      setLightboxSource(updatedSource);
      setLightboxIndex(nextIdx >= 0 ? nextIdx : Math.min(lightboxIndex, updatedSource.length - 1));
    }
  }, [featured, galleryItems, lightboxIndex, lightboxSource]);

  // Real-time automatic sync across all devices without manual refresh
  useVaultRealtimeSync({
    enabled: true,
    onSync: () => {
      void loadInitialData(true);
      void loadGallery(true);
    },
    onSessionRevoked: () => {
      notify('Your session expired or the archive password was updated.', 'info');
      void onLockedOut();
    },
  });

  const handleOpenCollections = (colId = 'all') => {
    setSelectedCollectionId(colId);
    setPage(1);
    onChangeView('collections');
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    setDebouncedSearch(searchInput.trim());
    setPage(1);
    if (activeView !== 'collections') {
      onChangeView('collections');
    }
  };

  const handleLockSession = async () => {
    setProfileMenuOpen(false);
    try {
      await api.logoutStudent();
      notify('Archive session locked.', 'info');
      await onLockedOut();
    } catch {
      await onLockedOut();
    }
  };

  const openLightbox = (list: MediaItem[], index: number) => {
    setLightboxSource(list);
    setLightboxIndex(index);
  };

  const sortedCollections = useMemo(
    () =>
      [...collections].sort((a, b) =>
        sortOrder === 'oldest'
          ? a.sortOrder - b.sortOrder
          : b.mediaCount - a.mediaCount || a.sortOrder - b.sortOrder
      ),
    [collections, sortOrder]
  );

  const activeCollection = useMemo(
    () =>
      selectedCollectionId === 'all'
        ? null
        : collections.find((c) => c.id === selectedCollectionId) || null,
    [collections, selectedCollectionId]
  );

  const formatShortDate = (dateStr: string) => {
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  };

  const showingMediaInCollections = selectedCollectionId !== 'all' || debouncedSearch.length > 0;
  const isParchmentView = activeView === 'collections' || activeView === 'about';

  return (
    <div
      className={`relative min-h-screen flex flex-col ${
        isParchmentView ? 'text-[#3B291C]' : 'text-[#F4F0E8]'
      }`}
    >
      {/* Top Bar matching reference Panels 2 & 3 */}
      <header
        className={`${
          isParchmentView ? 'glass-luxe-bar' : 'glass-bar'
        } sticky top-0 z-40 border-b transition-colors`}
      >
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-6 px-5 md:px-10">
          {/* Zone 1: BrandMark */}
          <BrandMark
            size="md"
            tone={isParchmentView ? 'espresso' : 'light'}
            onClick={() => {
              onChangeView('home');
              setSelectedCollectionId('all');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />

          {/* Zone 2: Clean centered single-line nav links with gold active underline */}
          <nav className="hidden md:flex items-center gap-8 text-sm font-medium">
            {(
              [
                { id: 'home', label: 'Home' },
                { id: 'collections', label: 'Collections' },
                { id: 'about', label: 'About' },
              ] as const
            ).map((nav) => {
              const active = activeView === nav.id;
              return (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => {
                    if (nav.id === 'collections') {
                      setSelectedCollectionId('all');
                    }
                    onChangeView(nav.id);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className={`relative py-5 transition-colors whitespace-nowrap shrink-0 ${
                    isParchmentView
                      ? active
                        ? 'font-semibold text-[#9B7135]'
                        : 'text-[#3B291C] hover:text-[#9B7135]'
                      : active
                      ? 'text-[#F1D39C]'
                      : 'text-[#EAE5DA] hover:text-[#F4F0E8]'
                  }`}
                >
                  <span>{nav.label}</span>
                  {active && (
                    <motion.span
                      layoutId="student-nav-underline"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className={`absolute inset-x-0 bottom-0 h-0.5 ${
                        isParchmentView ? 'bg-[#9B7135]' : 'bg-[#E0BC87]'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Rounded glass search bar + circular user/session menu */}
          <div className="flex items-center gap-3 shrink-0">
            <form onSubmit={handleSearchSubmit} className="relative hidden sm:block">
              <Search
                className={`pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${
                  isParchmentView ? 'text-[#9B7135]' : 'text-[#EAE5DA]/80'
                }`}
              />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  if (e.target.value.trim() && activeView === 'about') {
                    onChangeView('collections');
                  }
                }}
                placeholder="Search memories..."
                className={`${
                  isParchmentView
                    ? 'glass-luxe-input text-[#3B291C] placeholder:text-[#3B291C]/60'
                    : 'glass-input text-[#F4F0E8] placeholder:text-[#EAE5DA]/75'
                } h-9 w-48 rounded-full pl-9 pr-4 text-xs lg:w-64`}
              />
            </form>

            {/* Profile / Session dropdown */}
            <div ref={profileMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setProfileMenuOpen((v) => !v)}
                aria-label="Account and session menu"
                className={`${
                  isParchmentView
                    ? 'glass-luxe-btn text-[#9B7135]'
                    : 'glass-button text-[#F1D39C]'
                } flex h-9 w-9 items-center justify-center rounded-full`}
              >
                <User className="h-4 w-4" />
              </button>

              <AnimatePresence>
                {profileMenuOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.97 }}
                    transition={{ duration: 0.14 }}
                    className={`${
                      isParchmentView ? 'glass-luxe-panel' : 'glass-panel'
                    } absolute right-0 mt-2 w-52 overflow-hidden rounded-2xl py-1.5`}
                  >
                    <div
                      className={`border-b px-4 py-2.5 ${
                        isParchmentView ? 'border-[#9B7135]/20' : 'border-white/15'
                      }`}
                    >
                      <p
                        className={`text-xs font-semibold ${
                          isParchmentView ? 'text-[#3B291C]' : 'text-[#F4F0E8]'
                        }`}
                      >
                        Student Access
                      </p>
                      <p
                        className={`text-[11px] ${
                          isParchmentView ? 'text-[#3B291C]/75' : 'text-[#E5E0D6]'
                        }`}
                      >
                        Read-only section session
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        onNavigatePortal('/media-admin');
                      }}
                      className={`flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-xs transition-colors ${
                        isParchmentView
                          ? 'text-[#3B291C] hover:bg-[#9B7135]/12'
                          : 'text-[#F4F0E8] hover:bg-white/12'
                      }`}
                    >
                      <ImageIcon
                        className={`h-3.5 w-3.5 ${
                          isParchmentView ? 'text-[#9B7135]' : 'text-[#E0BC87]'
                        }`}
                      />
                      <span>Media Admin Portal</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        onNavigatePortal('/master-admin');
                      }}
                      className={`flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-xs transition-colors ${
                        isParchmentView
                          ? 'text-[#3B291C] hover:bg-[#9B7135]/12'
                          : 'text-[#F4F0E8] hover:bg-white/12'
                      }`}
                    >
                      <Shield
                        className={`h-3.5 w-3.5 ${
                          isParchmentView ? 'text-[#9B7135]' : 'text-[#E0BC87]'
                        }`}
                      />
                      <span>Master Admin Panel</span>
                    </button>
                    {passwordProtectionEnabled && (
                      <button
                        type="button"
                        onClick={handleLockSession}
                        className={`flex w-full items-center gap-2.5 border-t px-4 py-2.5 text-left text-xs transition-colors ${
                          isParchmentView
                            ? 'border-[#9B7135]/20 text-[#9B7135] font-medium hover:bg-[#9B7135]/12'
                            : 'border-white/15 text-[#FFADA8] hover:bg-white/12'
                        }`}
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        <span>Lock Session</span>
                      </button>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle mobile navigation"
              className={`${
                isParchmentView
                  ? 'glass-luxe-btn text-[#3B291C]'
                  : 'glass-button text-[#F4F0E8]'
              } inline-flex h-9 w-9 items-center justify-center rounded-xl md:hidden`}
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Nav Drawer */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className={`${
                isParchmentView
                  ? 'glass-luxe-panel border-t border-[#9B7135]/20'
                  : 'glass-panel border-t border-white/15'
              } px-5 py-4 md:hidden space-y-3`}
            >
              <form onSubmit={handleSearchSubmit} className="relative">
                <Search
                  className={`pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${
                    isParchmentView ? 'text-[#9B7135]' : 'text-[#EAE5DA]/80'
                  }`}
                />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search memories..."
                  className={`${
                    isParchmentView
                      ? 'glass-luxe-input text-[#3B291C] placeholder:text-[#3B291C]/60'
                      : 'glass-input text-[#F4F0E8]'
                  } h-10 w-full rounded-full pl-9 pr-4 text-xs`}
                />
              </form>
              <div className="flex flex-col gap-1 text-sm font-medium">
                <button
                  type="button"
                  onClick={() => {
                    onChangeView('home');
                    setMobileMenuOpen(false);
                  }}
                  className={`rounded-xl px-3 py-2 text-left transition-all ${
                    isParchmentView
                      ? 'text-[#3B291C] hover:bg-[#9B7135]/12'
                      : 'glass-gold-active text-[#F1D39C]'
                  }`}
                >
                  Home
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenCollections('all')}
                  className={`rounded-xl px-3 py-2 text-left transition-all ${
                    activeView === 'collections'
                      ? 'glass-luxe-active font-semibold text-[#9B7135]'
                      : isParchmentView
                      ? 'text-[#3B291C] hover:bg-[#9B7135]/12'
                      : 'text-[#F4F0E8] hover:bg-white/10'
                  }`}
                >
                  Collections
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onChangeView('about');
                    setMobileMenuOpen(false);
                  }}
                  className={`rounded-xl px-3 py-2 text-left transition-all ${
                    activeView === 'about'
                      ? 'glass-luxe-active font-semibold text-[#9B7135]'
                      : isParchmentView
                      ? 'text-[#3B291C] hover:bg-[#9B7135]/12'
                      : 'text-[#F4F0E8] hover:bg-white/10'
                  }`}
                >
                  About
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* ================================================================= */}
      {/* VIEW 1: HOME (Matches Reference Panel 2 + Curated Sections Below) */}
      {/* ================================================================= */}
      {activeView === 'home' && (
        <main className="relative z-10 flex-1">
          {/* Cinematic Hero scrolling cleanly over the fixed campus courtyard photo */}
          <section className="relative">
            {/* Soft radially feathered readability veil behind Hero text that fades seamlessly to 0% before section edges */}
            <div
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_72%_72%_at_18%_38%,rgba(14,16,15,0.52)_0%,rgba(14,16,15,0.20)_48%,rgba(14,16,15,0)_82%)]"
              aria-hidden="true"
            />

            <div className="relative mx-auto flex min-h-[580px] max-w-[1440px] flex-col justify-between px-5 pt-16 pb-10 md:min-h-[650px] md:px-10 md:pt-24">
              <motion.div
                initial={prefersReduced ? false : { opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                className="max-w-2xl"
              >
                <p className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-[#F1D39C] drop-shadow-[0_1px_8px_rgba(0,0,0,0.75)]">
                  {stats?.sectionName || 'CSM · Class of 2029'} · 2nd Year Onwards
                </p>
                <h1 className="font-editorial text-5xl font-semibold leading-[1.06] text-[#F4F0E8] drop-shadow-[0_2px_14px_rgba(0,0,0,0.65)] sm:text-6xl md:text-[68px]">
                  The Moments
                  <br />
                  We Made{' '}
                  <span className="italic font-normal text-[#F1D39C]">Together</span>
                </h1>
                <p className="mt-5 max-w-md text-base leading-relaxed text-[#F4F0E8] drop-shadow-[0_1px_10px_rgba(0,0,0,0.75)] md:text-lg">
                  A journey of friendship, learning, and unforgettable memories from 2nd year to graduation 2029.
                </p>
                <div className="mt-8">
                  <button
                    type="button"
                    onClick={() => handleOpenCollections('all')}
                    className="inline-flex items-center gap-2.5 rounded-full bg-gradient-to-r from-[#D4AF72]/95 to-[#E6C78E]/95 px-6 py-3 text-sm font-semibold text-[#171817] shadow-lg hover:brightness-105 transition-all whitespace-nowrap"
                  >
                    <span>Explore Collections</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </motion.div>

              {/* Center subtle scroll chevron + 4 floating transparent glass KPI cards */}
              <div className="mt-12 space-y-5">
                <div className="flex justify-center">
                  <button
                    type="button"
                    aria-label="Scroll to memories"
                    onClick={() =>
                      homeBelowFoldRef.current?.scrollIntoView({ behavior: 'smooth' })
                    }
                    className="glass-button flex h-10 w-10 items-center justify-center rounded-full text-[#F1D39C]"
                  >
                    <ChevronDown className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4 lg:gap-5">
                  {[
                    {
                      icon: ImageIcon,
                      value: stats?.totalPhotos ?? 0,
                      suffix: '',
                      label: 'Photos',
                    },
                    {
                      icon: Play,
                      value: stats?.totalVideos ?? 0,
                      suffix: '',
                      label: 'Videos',
                    },
                    {
                      icon: Folder,
                      value: stats?.totalCollections ?? 0,
                      suffix: '',
                      label: 'Collections',
                    },
                    {
                      icon: Calendar,
                      value: stats?.yearsOfMemories ?? 1,
                      suffix: (stats?.yearsOfMemories ?? 1) === 1 ? ' Year' : ' Years',
                      label: 'of Memories',
                    },
                  ].map((stat, idx) => {
                    const Icon = stat.icon;
                    return (
                      <motion.div
                        key={stat.label}
                        initial={prefersReduced ? false : { opacity: 0, y: 18 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{
                          duration: 0.45,
                          delay: 0.1 + idx * 0.07,
                          ease: [0.22, 1, 0.36, 1],
                        }}
                        whileHover={prefersReduced ? undefined : { y: -4, scale: 1.015 }}
                        className="glass-panel glass-sheen flex items-center gap-4 rounded-2xl px-5 py-4"
                      >
                        <div className="glass-gold-active flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#F1D39C]">
                          <Icon className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xl font-semibold text-[#F4F0E8] sm:text-2xl tabular-nums leading-tight">
                            {loadingInitial ? (
                              <span className="inline-block h-6 w-12 animate-pulse rounded bg-white/15" />
                            ) : (
                              <>
                                <AnimatedStatNumber value={stat.value} />
                                {stat.suffix && (
                                  <span className="text-base font-medium text-[#F1D39C]">
                                    {stat.suffix}
                                  </span>
                                )}
                              </>
                            )}
                          </div>
                          <p className="mt-0.5 text-xs text-[#E5E0D6]">{stat.label}</p>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          {/* Featured Memories + Quick Collections Showcase + Latest Uploads scrolling over fixed photo */}
          <div ref={homeBelowFoldRef} className="relative">
            {/* Featured Memories */}
            <section className="relative z-10 py-16 md:py-20">
              <div className="mx-auto max-w-[1440px] px-5 md:px-10">
                <motion.div
                  initial={prefersReduced ? false : { opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                  className="glass-parchment-panel glass-sheen flex flex-col justify-between gap-4 rounded-2xl p-5 sm:flex-row sm:items-end md:p-6"
                >
                  <div>
                    <h2 className="font-editorial text-3xl font-semibold text-[#FAF7F0] md:text-4xl">
                      Featured Memories
                    </h2>
                    <p className="mt-1 text-sm text-[#EFEAE0]">
                      Highlighted photographs and films curated from across our semesters.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleOpenCollections('all')}
                    className="glass-parchment-btn inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium text-[#F4D9A0] whitespace-nowrap"
                  >
                    <span>Explore All Collections</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </motion.div>

                {loadingInitial ? (
                  <div className="mt-8 grid gap-5 md:grid-cols-3">
                    {[1, 2, 3].map((k) => (
                      <div key={k} className="glass-parchment-card h-64 animate-pulse rounded-2xl" />
                    ))}
                  </div>
                ) : featured.length === 0 ? (
                  <motion.div
                    initial={prefersReduced ? false : { opacity: 0, y: 16 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: 0.2 }}
                    className="glass-parchment-panel mt-8 rounded-2xl p-10 text-center text-sm text-[#EFEAE0]"
                  >
                    Featured memories will appear here once curated by Media Admins.
                  </motion.div>
                ) : (
                  <div className="mt-8 grid gap-5 md:grid-cols-12">
                    {featured.slice(0, 5).map((item, idx) => {
                      const spanClass =
                        idx === 0
                          ? 'md:col-span-7 md:row-span-2'
                          : idx <= 2
                          ? 'md:col-span-5'
                          : 'md:col-span-6';
                      const aspect =
                        idx === 0 ? 'aspect-[4/3] md:aspect-auto md:h-full' : 'aspect-[16/10]';

                      return (
                        <motion.button
                          key={item.id}
                          type="button"
                          onClick={() => openLightbox(featured, idx)}
                          initial={prefersReduced ? false : { opacity: 0, y: 24, scale: 0.97 }}
                          whileInView={{ opacity: 1, y: 0, scale: 1 }}
                          viewport={{ once: true, amount: 0.12 }}
                          transition={{
                            duration: 0.5,
                            delay: Math.min(idx * 0.07, 0.35),
                            ease: [0.22, 1, 0.36, 1],
                          }}
                          whileHover={prefersReduced ? undefined : { y: -6, scale: 1.012 }}
                          whileTap={prefersReduced ? undefined : { scale: 0.985 }}
                          className={`glass-parchment-card glass-sheen group relative overflow-hidden rounded-2xl text-left ${spanClass}`}
                        >
                          <MediaThumbnail item={item} aspectClass={aspect} />
                          <div className="glass-caption pointer-events-none absolute inset-x-0 bottom-0 p-5">
                            <p className="text-xs font-medium text-[#F4D9A0]">
                              {item.collectionName} · {formatShortDate(item.eventDate)}
                            </p>
                            <h3 className="mt-1 font-editorial text-xl font-semibold text-[#FAF7F0] md:text-2xl">
                              {item.title}
                            </h3>
                          </div>
                        </motion.button>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>

            {/* Collections Preview Grid (Crystal-clear Glass Cards scrolling seamlessly over fixed campus photo) */}
            <section className="relative z-10 py-14 md:py-18">
              <div className="mx-auto max-w-[1440px] px-5 md:px-10">
                <motion.div
                  initial={prefersReduced ? false : { opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                  className="glass-parchment-panel glass-sheen flex flex-col justify-between gap-4 rounded-2xl p-5 sm:flex-row sm:items-end md:p-6"
                >
                  <div>
                    <h2 className="font-editorial text-3xl font-semibold text-[#FAF7F0] md:text-4xl">
                      Our Collections
                    </h2>
                    <p className="mt-1 text-sm text-[#EFEAE0]">
                      Browse through different collections of our memories.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleOpenCollections('all')}
                    className="glass-parchment-btn inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium text-[#F4D9A0] whitespace-nowrap"
                  >
                    <span>Open Collection Explorer</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </motion.div>

                <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {collections.map((col, idx) => (
                    <CollectionFolderCard
                      key={col.id}
                      col={col}
                      index={idx}
                      variant="dark"
                      animateInView
                      onClick={() => handleOpenCollections(col.id)}
                    />
                  ))}
                </div>
              </div>
            </section>

            {/* Latest Uploads Chronological Showcase */}
            <section className="relative z-10 mx-auto max-w-[1440px] px-5 py-16 md:px-10 md:py-20">
              <motion.div
                initial={prefersReduced ? false : { opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                className="glass-parchment-panel glass-sheen flex flex-col justify-between gap-4 rounded-2xl p-5 sm:flex-row sm:items-end md:p-6"
              >
                <div>
                  <h2 className="font-editorial text-3xl font-semibold text-[#FAF7F0] md:text-4xl">
                    Latest Uploads
                  </h2>
                  <p className="mt-1 text-sm text-[#EFEAE0]">
                    Newest photographs and videos added to the section vault.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleOpenCollections('all')}
                  className="glass-parchment-btn inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium text-[#F4D9A0] whitespace-nowrap"
                >
                  <span>Browse Full Archive</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </motion.div>

              <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {galleryItems.slice(0, 6).map((item, idx) => (
                  <motion.button
                    key={item.id}
                    type="button"
                    onClick={() => openLightbox(galleryItems, idx)}
                    initial={prefersReduced ? false : { opacity: 0, y: 24, scale: 0.97 }}
                    whileInView={{ opacity: 1, y: 0, scale: 1 }}
                    viewport={{ once: true, amount: 0.1 }}
                    transition={{
                      duration: 0.48,
                      delay: Math.min(idx * 0.06, 0.3),
                      ease: [0.22, 1, 0.36, 1],
                    }}
                    whileHover={prefersReduced ? undefined : { y: -6, scale: 1.015 }}
                    whileTap={prefersReduced ? undefined : { scale: 0.985 }}
                    className="glass-parchment-card glass-sheen group flex flex-col overflow-hidden rounded-2xl text-left"
                  >
                    <MediaThumbnail item={item} aspectClass="aspect-[4/3]" />
                    <div className="border-t border-white/20 p-4">
                      <p className="text-xs font-medium text-[#F4D9A0]">
                        {item.collectionName} · {formatShortDate(item.eventDate)}
                      </p>
                      <h3 className="mt-1 font-editorial text-xl font-semibold text-[#FAF7F0]">
                        {item.title}
                      </h3>
                      {item.description && (
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#E5E0D6]">
                          {item.description}
                        </p>
                      )}
                    </div>
                  </motion.button>
                ))}
              </div>
            </section>
          </div>
        </main>
      )}

      {/* ================================================================= */}
      {/* VIEW 2: COLLECTIONS EXPLORER (Parchment Backdrop + Luxury Gold Glass) */}
      {/* ================================================================= */}
      {activeView === 'collections' && (
        <div className="relative z-10 flex-1 text-[#3B291C]">
          <motion.div
            initial={prefersReduced ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-5 p-5 lg:flex-row lg:items-start md:p-8"
          >
            {/* Left Floating Luxury Golden Glass Collections Sidebar */}
            <aside className="glass-luxe-panel w-full shrink-0 rounded-2xl p-5 lg:sticky lg:top-24 lg:w-64">
              <h2 className="px-2 text-sm font-semibold tracking-wide text-[#9B7135]">Collections</h2>
              <div className="mt-3 flex gap-2 overflow-x-auto pb-2 lg:flex-col lg:gap-1 lg:overflow-visible lg:pb-0">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCollectionId('all');
                    setSearchInput('');
                    setDebouncedSearch('');
                    setPage(1);
                  }}
                  className={`flex shrink-0 items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-xs font-medium transition-all lg:w-full ${
                    selectedCollectionId === 'all' && !debouncedSearch
                      ? 'bg-gradient-to-r from-[#D4AE6E]/90 to-[#E7CA94]/90 text-[#3B291C] font-semibold shadow-sm border border-[#9B7135]/45'
                      : 'text-[#3B291C] hover:bg-[#9B7135]/12 hover:text-[#3B291C]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5 whitespace-nowrap">
                    <LayoutGrid
                      className={`h-4 w-4 shrink-0 ${
                        selectedCollectionId === 'all' && !debouncedSearch
                          ? 'text-[#3B291C]'
                          : 'text-[#9B7135]'
                      }`}
                    />
                    <span>All Collections</span>
                  </span>
                  <span className="tabular-nums text-[#9B7135] font-semibold">({collections.length})</span>
                </button>

                {collections.map((col) => {
                  const Icon = getCollectionIcon(col.slug);
                  const active = selectedCollectionId === col.id;
                  const firstImgThumb = (col.previewItems || []).find(
                    (p) =>
                      p.mediaType === 'photo' ||
                      p.mediaType === 'external_image' ||
                      p.mediaType === 'youtube' ||
                      (p.thumbnailSignedUrl && p.thumbnailSignedUrl !== p.signedUrl)
                  );
                  const thumbUrl = firstImgThumb?.thumbnailSignedUrl || firstImgThumb?.signedUrl || null;
                  return (
                    <button
                      key={col.id}
                      type="button"
                      onClick={() => {
                        setSelectedCollectionId(col.id);
                        setPage(1);
                      }}
                      className={`flex shrink-0 items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition-all lg:w-full ${
                        active
                          ? 'bg-gradient-to-r from-[#D4AE6E]/90 to-[#E7CA94]/90 text-[#3B291C] font-semibold shadow-sm border border-[#9B7135]/45'
                          : 'text-[#3B291C] hover:bg-[#9B7135]/12 hover:text-[#3B291C]'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2.5 truncate">
                        {thumbUrl ? (
                          <img
                            src={thumbUrl}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            className="h-6 w-6 shrink-0 rounded-md object-cover border border-[#9B7135]/30"
                          />
                        ) : (
                          <Icon
                            className={`h-4 w-4 shrink-0 ${active ? 'text-[#3B291C]' : 'text-[#9B7135]'}`}
                          />
                        )}
                        <span className="truncate">{col.name}</span>
                      </span>
                      <span
                        className={`tabular-nums text-[11px] font-medium ${
                          active ? 'text-[#3B291C]' : 'text-[#9B7135]'
                        }`}
                      >
                        {col.mediaCount}
                      </span>
                    </button>
                  );
                })}
              </div>
            </aside>

            {/* Right Collections Grid or Filtered Media Gallery */}
            <main className="min-w-0 flex-1">
              <div className="glass-luxe-panel glass-sheen flex flex-col justify-between gap-4 rounded-2xl p-5 sm:flex-row sm:items-end md:p-6">
                <div>
                  {activeCollection && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCollectionId('all');
                        setPage(1);
                      }}
                      className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#9B7135] hover:underline"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      <span>All Collections</span>
                    </button>
                  )}
                  <h1 className="font-editorial text-3xl font-semibold text-[#3B291C] md:text-4xl">
                    {debouncedSearch
                      ? `Search: "${debouncedSearch}"`
                      : activeCollection
                      ? activeCollection.name
                      : 'Our Collections'}
                  </h1>
                  <p className="mt-1 text-sm text-[#3B291C]/85">
                    {activeCollection
                      ? activeCollection.description || 'Curated memories in this collection.'
                      : 'Browse through different collections of our memories.'}
                  </p>
                  {activeCollection && !debouncedSearch && (
                    <p className="mt-2 text-xs font-medium text-[#9B7135] tabular-nums">
                      {activeCollection.photoCount}{' '}
                      {activeCollection.photoCount === 1 ? 'Photo' : 'Photos'} ·{' '}
                      {activeCollection.videoCount}{' '}
                      {activeCollection.videoCount === 1 ? 'Video' : 'Videos'} ·{' '}
                      {activeCollection.documentCount}{' '}
                      {activeCollection.documentCount === 1 ? 'Doc' : 'Docs'} ·{' '}
                      {activeCollection.mediaCount}{' '}
                      {activeCollection.mediaCount === 1 ? 'item' : 'items'} inside this folder
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {showingMediaInCollections && (
                    <>
                      <div className="glass-luxe-subtle inline-flex h-9 items-center rounded-xl p-1">
                        {(['all', 'photo', 'video', 'document'] as const).map((kind) => (
                          <button
                            key={kind}
                            type="button"
                            onClick={() => {
                              setMediaKind(kind);
                              setPage(1);
                            }}
                            className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-all ${
                              mediaKind === kind
                                ? 'glass-luxe-active font-semibold text-[#9B7135]'
                                : 'text-[#3B291C]/80 hover:text-[#3B291C]'
                            }`}
                          >
                            {kind === 'all'
                              ? 'All'
                              : kind === 'photo'
                              ? 'Photos'
                              : kind === 'video'
                              ? 'Videos'
                              : 'Docs'}
                          </button>
                        ))}
                      </div>

                      <div className="glass-luxe-subtle inline-flex h-9 items-center rounded-xl p-1">
                        <button
                          type="button"
                          onClick={() => setLayoutMode('grid')}
                          aria-label="Grid layout"
                          className={`rounded-lg p-1.5 transition-all ${
                            layoutMode === 'grid'
                              ? 'glass-luxe-active text-[#9B7135]'
                              : 'text-[#3B291C]/75 hover:text-[#3B291C]'
                          }`}
                        >
                          <Grid2X2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setLayoutMode('masonry')}
                          aria-label="Masonry layout"
                          className={`rounded-lg p-1.5 transition-all ${
                            layoutMode === 'masonry'
                              ? 'glass-luxe-active text-[#9B7135]'
                              : 'text-[#3B291C]/75 hover:text-[#3B291C]'
                          }`}
                        >
                          <LayoutGrid className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </>
                  )}

                  <select
                    aria-label="Sort by"
                    value={sortOrder}
                    onChange={(e) => {
                      setSortOrder(e.target.value as 'newest' | 'oldest');
                      setPage(1);
                    }}
                    className="glass-luxe-input h-9 rounded-xl px-3 text-xs font-medium text-[#3B291C]"
                  >
                    <option value="newest">Sort by: Newest</option>
                    <option value="oldest">Sort by: Oldest</option>
                  </select>
                </div>
              </div>

              {/* When viewing All Collections with no search, display the 4-column photographic cards + Latest Media below */}
              {!showingMediaInCollections ? (
                <div className="mt-7 space-y-10">
                  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    {sortedCollections.map((col, idx) => (
                      <CollectionFolderCard
                        key={col.id}
                        col={col}
                        index={idx}
                        variant="luxe"
                        animateInView={false}
                        onClick={() => {
                          setSelectedCollectionId(col.id);
                          setPage(1);
                        }}
                      />
                    ))}
                  </div>

                  {/* All Memories Feed right below for quick browsing */}
                  <div className="pt-2">
                    <div className="glass-luxe-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-4">
                      <h2 className="font-editorial text-2xl font-semibold text-[#3B291C]">
                        All Memories{' '}
                        <span className="text-[#9B7135] tabular-nums">({totalGallery})</span>
                      </h2>
                      <div className="glass-luxe-subtle inline-flex h-9 items-center rounded-xl p-1">
                        {(['all', 'photo', 'video', 'document'] as const).map((kind) => (
                          <button
                            key={kind}
                            type="button"
                            onClick={() => {
                              setMediaKind(kind);
                              setPage(1);
                            }}
                            className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-all ${
                              mediaKind === kind
                                ? 'glass-luxe-active font-semibold text-[#9B7135]'
                                : 'text-[#3B291C]/80 hover:text-[#3B291C]'
                            }`}
                          >
                            {kind === 'all'
                              ? 'All'
                              : kind === 'photo'
                              ? 'Photos'
                              : kind === 'video'
                              ? 'Videos'
                              : 'Docs'}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="mt-5 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                      {galleryItems.map((item, idx) => (
                        <motion.button
                          key={item.id}
                          type="button"
                          onClick={() => openLightbox(galleryItems, idx)}
                          initial={prefersReduced ? false : { opacity: 0, y: 20, scale: 0.97 }}
                          whileInView={{ opacity: 1, y: 0, scale: 1 }}
                          viewport={{ once: true, amount: 0.08 }}
                          transition={{
                            duration: 0.42,
                            delay: Math.min((idx % 6) * 0.05, 0.25),
                            ease: [0.22, 1, 0.36, 1],
                          }}
                          whileHover={prefersReduced ? undefined : { y: -6, scale: 1.015 }}
                          whileTap={prefersReduced ? undefined : { scale: 0.985 }}
                          className="glass-luxe-card glass-sheen group flex flex-col overflow-hidden rounded-2xl text-left"
                        >
                          <MediaThumbnail item={item} aspectClass="aspect-[4/3]" />
                          <div className="border-t border-[#9B7135]/20 p-4">
                            <p className="text-xs font-semibold text-[#9B7135]">
                              {item.collectionName} · {formatShortDate(item.eventDate)}
                            </p>
                            <h3 className="mt-1 font-editorial text-xl font-semibold text-[#3B291C] group-hover:text-[#9B7135] transition-colors">
                              {item.title}
                            </h3>
                          </div>
                        </motion.button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                /* Inside a Specific Collection or Search Results */
                <div className="mt-7">
                  {loadingGallery ? (
                    <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                      {[1, 2, 3, 4, 5, 6].map((k) => (
                        <div key={k} className="glass-luxe-card h-64 animate-pulse rounded-2xl" />
                      ))}
                    </div>
                  ) : galleryItems.length === 0 ? (
                    <motion.div
                      initial={prefersReduced ? false : { opacity: 0, scale: 0.98 }}
                      animate={{ opacity: 1, scale: 1 }}
                      className="glass-luxe-panel rounded-2xl px-6 py-16 text-center"
                    >
                      <p className="font-editorial text-2xl font-semibold text-[#3B291C]">
                        No memories found
                      </p>
                      <p className="mt-1.5 text-xs text-[#3B291C]/80">
                        Try adjusting your search query or switching to All Collections.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setSearchInput('');
                          setDebouncedSearch('');
                          setSelectedCollectionId('all');
                          setMediaKind('all');
                        }}
                        className="glass-luxe-btn mt-5 rounded-full px-5 py-2 text-xs font-semibold text-[#9B7135]"
                      >
                        Reset Filters
                      </button>
                    </motion.div>
                  ) : layoutMode === 'masonry' ? (
                    <div className="columns-1 gap-5 space-y-5 sm:columns-2 xl:columns-3">
                      {galleryItems.map((item, idx) => (
                        <motion.button
                          key={item.id}
                          type="button"
                          onClick={() => openLightbox(galleryItems, idx)}
                          initial={prefersReduced ? false : { opacity: 0, y: 20 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{
                            duration: 0.4,
                            delay: Math.min(idx * 0.04, 0.25),
                            ease: [0.22, 1, 0.36, 1],
                          }}
                          whileHover={prefersReduced ? undefined : { y: -5, scale: 1.012 }}
                          whileTap={prefersReduced ? undefined : { scale: 0.985 }}
                          className="glass-luxe-card glass-sheen group block w-full break-inside-avoid overflow-hidden rounded-2xl text-left"
                        >
                          <MediaThumbnail
                            item={item}
                            aspectClass={
                              idx % 3 === 0
                                ? 'aspect-[4/5]'
                                : idx % 2 === 0
                                ? 'aspect-[4/3]'
                                : 'aspect-[16/10]'
                            }
                          />
                          <div className="border-t border-[#9B7135]/20 p-4">
                            <p className="text-xs font-semibold text-[#9B7135]">
                              {item.collectionName} · {formatShortDate(item.eventDate)}
                            </p>
                            <h3 className="mt-1 font-editorial text-xl font-semibold text-[#3B291C] group-hover:text-[#9B7135] transition-colors">
                              {item.title}
                            </h3>
                            {item.description && (
                              <p className="mt-1 line-clamp-2 text-xs text-[#3B291C]/80">
                                {item.description}
                              </p>
                            )}
                          </div>
                        </motion.button>
                      ))}
                    </div>
                  ) : (
                    <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                      {galleryItems.map((item, idx) => (
                        <motion.button
                          key={item.id}
                          type="button"
                          onClick={() => openLightbox(galleryItems, idx)}
                          initial={prefersReduced ? false : { opacity: 0, y: 20, scale: 0.97 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          transition={{
                            duration: 0.4,
                            delay: Math.min(idx * 0.04, 0.25),
                            ease: [0.22, 1, 0.36, 1],
                          }}
                          whileHover={prefersReduced ? undefined : { y: -6, scale: 1.015 }}
                          whileTap={prefersReduced ? undefined : { scale: 0.985 }}
                          className="glass-luxe-card glass-sheen group flex flex-col overflow-hidden rounded-2xl text-left"
                        >
                          <MediaThumbnail item={item} aspectClass="aspect-[4/3]" />
                          <div className="border-t border-[#9B7135]/20 p-4">
                            <p className="text-xs font-semibold text-[#9B7135]">
                              {item.collectionName} · {formatShortDate(item.eventDate)}
                            </p>
                            <h3 className="mt-1 font-editorial text-xl font-semibold text-[#3B291C] group-hover:text-[#9B7135] transition-colors">
                              {item.title}
                            </h3>
                            {item.description && (
                              <p className="mt-1 line-clamp-2 text-xs text-[#3B291C]/80">
                                {item.description}
                              </p>
                            )}
                          </div>
                        </motion.button>
                      ))}
                    </div>
                  )}

                  {totalPages > 1 && (
                    <div className="mt-10 flex items-center justify-center gap-4">
                      <button
                        type="button"
                        disabled={page <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        className="glass-luxe-btn inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-medium text-[#3B291C] disabled:opacity-40"
                      >
                        <ChevronLeft className="h-4 w-4 text-[#9B7135]" />
                        <span>Previous</span>
                      </button>
                      <span className="glass-luxe-card rounded-lg px-3 py-1.5 text-xs font-medium text-[#3B291C] tabular-nums">
                        Page <span className="font-semibold text-[#9B7135]">{page}</span> of{' '}
                        {totalPages}
                      </span>
                      <button
                        type="button"
                        disabled={page >= totalPages}
                        onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                        className="glass-luxe-btn inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-medium text-[#3B291C] disabled:opacity-40"
                      >
                        <span>Next</span>
                        <ChevronRight className="h-4 w-4 text-[#9B7135]" />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </main>
          </motion.div>
        </div>
      )}

      {/* ================================================================= */}
      {/* VIEW 3: ABOUT (Parchment Backdrop + Luxury Golden Glassmorphism)  */}
      {/* ================================================================= */}
      {activeView === 'about' && (
        <div className="relative z-10 flex-1 text-[#3B291C]">
          <main className="relative z-10 mx-auto max-w-4xl flex-1 px-5 py-16 md:px-10 md:py-24">
            <motion.div
              initial={prefersReduced ? false : { opacity: 0, y: 24, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
              className="glass-luxe-panel glass-sheen rounded-3xl p-8 md:p-12"
            >
              <p className="text-xs font-semibold uppercase tracking-widest text-[#9B7135]">
                {stats?.sectionName || 'CSM · Class of 2029'}
              </p>
              <h1 className="mt-2 font-editorial text-4xl font-semibold text-[#3B291C] md:text-5xl">
                Our Moments. Our Memories.{' '}
                <span className="italic font-medium text-[#9B7135]">Forever.</span>
              </h1>
              <div className="mt-8 space-y-5 text-sm leading-relaxed text-[#3B291C]/90 md:text-base">
                <p>
                  CSM Memory lane is a privately hosted digital archive created exclusively for our college section. Every photograph, film, PDF, and document collection is safeguarded behind server-side password verification and permanent cloud storage.
                </p>
                <p>
                  Preserving our journey from 2nd year all the way through graduation in 2029 — classrooms, late-night hackathons, industrial visits, cultural evenings, and shared memories without ads, public indexing, or social-media noise.
                </p>
              </div>
              <div className="mt-10 grid gap-4 sm:grid-cols-3">
                {[
                  {
                    value: String(stats?.totalMedia ?? 0),
                    label: 'Photos, Videos & Docs',
                  },
                  {
                    value: String(stats?.totalCollections ?? 0),
                    label: 'Curated Collections',
                  },
                  {
                    value: (() => {
                      const startYear = stats?.archiveStartYear ?? 2026;
                      const currentYear = new Date().getFullYear();
                      return startYear >= currentYear ? String(startYear) : `${startYear}–${currentYear}`;
                    })(),
                    label: 'Years Preserved',
                  },
                ].map((metric, idx) => (
                  <motion.div
                    key={metric.label}
                    initial={prefersReduced ? false : { opacity: 0, y: 18 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: 0.45,
                      delay: 0.14 + idx * 0.08,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                    whileHover={prefersReduced ? undefined : { y: -5, scale: 1.02 }}
                    className="glass-luxe-card glass-sheen rounded-2xl p-5"
                  >
                    <p className="font-editorial text-3xl font-semibold text-[#9B7135] tabular-nums">
                      {metric.value}
                    </p>
                    <p className="mt-1 text-xs font-medium text-[#3B291C]/85">{metric.label}</p>
                  </motion.div>
                ))}
              </div>
            </motion.div>
          </main>
        </div>
      )}

      {/* Quiet Translucent Glass Footer */}
      <footer
        className={`${
          isParchmentView ? 'glass-luxe-bar' : 'glass-bar'
        } relative z-10 border-t py-6 transition-colors`}
      >
        <div
          className={`mx-auto flex max-w-[1440px] flex-col items-start justify-between gap-4 px-5 text-xs sm:flex-row sm:items-center md:px-10 ${
            isParchmentView ? 'text-[#3B291C]/85' : 'text-[#E5E0D6]'
          }`}
        >
          <div className="flex items-center gap-3">
            <BrandMark size="sm" tone={isParchmentView ? 'espresso' : 'light'} />
            <span
              aria-hidden="true"
              className={isParchmentView ? 'text-[#9B7135]/55' : 'text-white/30'}
            >
              ·
            </span>
            <span>Our College · Our Memories</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            {passwordProtectionEnabled && (
              <button
                type="button"
                onClick={handleLockSession}
                className={`transition-colors whitespace-nowrap ${
                  isParchmentView ? 'hover:text-[#9B7135]' : 'hover:text-[#F4F0E8]'
                }`}
              >
                Lock Session
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigatePortal('/media-admin')}
              className={`transition-colors whitespace-nowrap ${
                isParchmentView ? 'font-medium text-[#3B291C] hover:text-[#9B7135]' : 'hover:text-[#F1D39C]'
              }`}
            >
              Media Admin
            </button>
            <button
              type="button"
              onClick={() => onNavigatePortal('/master-admin')}
              className={`transition-colors whitespace-nowrap ${
                isParchmentView ? 'font-medium text-[#3B291C] hover:text-[#9B7135]' : 'hover:text-[#F1D39C]'
              }`}
            >
              Master Admin
            </button>
          </div>
        </div>
      </footer>

      {lightboxIndex !== null && (
        <Suspense fallback={null}>
          <MediaLightbox
            items={lightboxSource}
            currentIndex={lightboxIndex}
            onClose={() => setLightboxIndex(null)}
            onChangeIndex={(next) => setLightboxIndex(next)}
          />
        </Suspense>
      )}
    </div>
  );
}
