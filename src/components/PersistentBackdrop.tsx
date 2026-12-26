import { memo, useEffect, useRef, useState } from 'react';

export type BackdropMode = 'home' | 'parchment' | 'gate' | 'media_admin' | 'master_admin';

const COURTYARD_BG_URL = '/assets/optimized/courtyard.webp';
const COURTYARD_FALLBACK_URL = '/assets/aistudio/image_9e61c2d8.png';
const CAMPUS_FRONT_BG_URL = '/assets/optimized/campus-front.webp';
const CAMPUS_FRONT_FALLBACK_URL = '/assets/aistudio/h11_1dcb4d6e.png';
const PARCHMENT_BG_URL = '/assets/optimized/parchment.webp';
const PARCHMENT_FALLBACK_URL = '/assets/aistudio/image_755cfe80.png';

interface PersistentBackdropProps {
  mode: BackdropMode;
}

/**
 * Single root-level fixed backdrop that stays permanently mounted across all routes
 * and sections (Home, Collections, About, Entry Gate, Admin Login, Media Admin, Master Admin).
 * Uses lightweight WebP backdrops (with automatic PNG fallback) and GPU-isolated layers so
 * transitions are instant without buffering flashes or unnecessary offscreen blur compositing.
 */
export const PersistentBackdrop = memo(function PersistentBackdrop({
  mode,
}: PersistentBackdropProps) {
  const campusFrontRef = useRef<HTMLImageElement>(null);
  const parchmentRef = useRef<HTMLImageElement>(null);

  const [courtyardSrc, setCourtyardSrc] = useState(COURTYARD_BG_URL);
  const [campusFrontSrc, setCampusFrontSrc] = useState(CAMPUS_FRONT_BG_URL);
  const [parchmentSrc, setParchmentSrc] = useState(PARCHMENT_BG_URL);

  const [campusFrontReady, setCampusFrontReady] = useState(false);
  const [parchmentReady, setParchmentReady] = useState(false);

  useEffect(() => {
    if (campusFrontRef.current?.complete && campusFrontRef.current.naturalWidth > 0) {
      setCampusFrontReady(true);
    }
    if (parchmentRef.current?.complete && parchmentRef.current.naturalWidth > 0) {
      setParchmentReady(true);
    }
  }, []);

  const showCampusFront = (mode === 'gate' || mode === 'master_admin') && campusFrontReady;
  const showParchment = mode === 'parchment' && parchmentReady;
  const isAdminBlurred = mode === 'media_admin' || mode === 'master_admin';

  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 overflow-clip bg-[#0F1215]"
      aria-hidden="true"
    >
      {/* Layer 1: Permanent base campus courtyard photo (always visible underneath so transitions never expose an empty color) */}
      <img
        src={courtyardSrc}
        alt=""
        loading="eager"
        decoding="async"
        fetchPriority="high"
        onError={() => {
          if (courtyardSrc !== COURTYARD_FALLBACK_URL) setCourtyardSrc(COURTYARD_FALLBACK_URL);
        }}
        className="absolute inset-0 h-full w-full object-cover object-center"
      />

      {/* Layer 2: Campus front photo for Entry Gate, Admin Login, and Master Admin */}
      <img
        ref={campusFrontRef}
        src={campusFrontSrc}
        alt=""
        loading="eager"
        decoding="async"
        onLoad={() => setCampusFrontReady(true)}
        onError={() => {
          if (campusFrontSrc !== CAMPUS_FRONT_FALLBACK_URL) {
            setCampusFrontSrc(CAMPUS_FRONT_FALLBACK_URL);
          }
        }}
        className={`absolute inset-0 h-full w-full object-cover object-center transition-[opacity,visibility] duration-300 ease-out ${
          showCampusFront ? 'visible opacity-100' : 'invisible opacity-0'
        }`}
      />

      {/* Layer 3: Parchment backdrop for Collections & About (stays decoded & hidden until active and ready) */}
      <div
        className={`absolute inset-0 overflow-hidden transition-[opacity,visibility] duration-300 ease-out ${
          showParchment ? 'visible opacity-100' : 'invisible opacity-0'
        }`}
      >
        <img
          ref={parchmentRef}
          src={parchmentSrc}
          alt=""
          loading="lazy"
          decoding="async"
          onLoad={() => setParchmentReady(true)}
          onError={() => {
            if (parchmentSrc !== PARCHMENT_FALLBACK_URL) {
              setParchmentSrc(PARCHMENT_FALLBACK_URL);
            }
          }}
          className="h-full w-full origin-top scale-[1.16] object-cover object-top"
        />
        {showParchment && (
          <>
            <div className="animate-orb-a absolute -top-24 left-[8%] h-[420px] w-[420px] rounded-full bg-[radial-gradient(circle,rgba(201,150,74,0.28)_0%,rgba(201,150,74,0)_70%)] blur-2xl" />
            <div className="animate-orb-b absolute top-[35%] right-[6%] h-[460px] w-[460px] rounded-full bg-[radial-gradient(circle,rgba(92,58,24,0.18)_0%,rgba(92,58,24,0)_72%)] blur-3xl" />
            <div className="animate-orb-a absolute -bottom-24 left-[38%] h-[400px] w-[400px] rounded-full bg-[radial-gradient(circle,rgba(255,244,218,0.40)_0%,rgba(255,244,218,0)_70%)] blur-2xl" />
          </>
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-[#2A1D10]/14 via-transparent to-[#2A1D10]/18" />
      </div>

      {/* Layer 4a: Subtle Home readability tint */}
      <div
        className={`absolute inset-0 bg-gradient-to-b from-[#0E100F]/32 via-[#0E100F]/20 to-[#0E100F]/42 transition-[opacity,visibility] duration-300 ease-out ${
          mode === 'home' ? 'visible opacity-100' : 'invisible opacity-0'
        }`}
      />

      {/* Layer 4b: Entry Gate / Admin Login readability tint */}
      <div
        className={`absolute inset-0 bg-gradient-to-b from-[#0F1215]/46 via-[#0F1215]/22 to-[#0F1215]/64 transition-[opacity,visibility] duration-300 ease-out ${
          mode === 'gate' ? 'visible opacity-100' : 'invisible opacity-0'
        }`}
      />

      {/* Layer 4c: Soft frosted ambient veil for Media Admin & Master Admin portals */}
      <div
        className={`absolute inset-0 bg-gradient-to-b from-[#0F1215]/56 via-[#0F1215]/50 to-[#0F1215]/70 backdrop-blur-[4px] transition-[opacity,visibility] duration-300 ease-out ${
          isAdminBlurred ? 'visible opacity-100' : 'invisible opacity-0'
        }`}
      />
    </div>
  );
});
