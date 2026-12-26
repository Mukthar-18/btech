import { motion, useReducedMotion } from 'motion/react';

interface BrandMarkProps {
  size?: 'sm' | 'md' | 'lg';
  tone?: 'light' | 'espresso';
  onClick?: () => void;
}

export function BrandMark({ size = 'md', tone = 'light', onClick }: BrandMarkProps) {
  const prefersReduced = useReducedMotion();
  const isEspresso = tone === 'espresso';
  const gradId = isEspresso ? 'cv-cap-gold-espresso' : 'cv-cap-gold';

  const iconSize =
    size === 'lg' ? 'h-9 w-9' : size === 'sm' ? 'h-6 w-6' : 'h-7 w-7';
  const textClass =
    size === 'lg'
      ? 'text-3xl tracking-tight'
      : size === 'sm'
      ? 'text-lg tracking-tight'
      : 'text-2xl tracking-tight';

  const content = (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none">
      <motion.span
        initial={prefersReduced ? false : { opacity: 0.9, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
        className="inline-flex items-center justify-center shrink-0"
        aria-hidden="true"
      >
        <svg viewBox="0 0 36 32" className={iconSize} fill="none">
          <defs>
            {isEspresso ? (
              <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#C89B53" />
                <stop offset="55%" stopColor="#9B7135" />
                <stop offset="100%" stopColor="#724F1F" />
              </linearGradient>
            ) : (
              <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#F0D199" />
                <stop offset="55%" stopColor="#D4B072" />
                <stop offset="100%" stopColor="#A98448" />
              </linearGradient>
            )}
          </defs>
          {/* Cap mortarboard top */}
          <path
            d="M18 3L2 11.2L18 19.4L34 11.2L18 3Z"
            fill={`url(#${gradId})`}
          />
          {/* Cap base crown */}
          <path
            d="M8.5 16.5V22.8C8.5 24.4 12.8 27.2 18 27.2C23.2 27.2 27.5 24.4 27.5 22.8V16.5L18 21.4L8.5 16.5Z"
            fill={`url(#${gradId})`}
            fillOpacity="0.92"
          />
          {/* Subtle inner ridge */}
          <path
            d="M18 6.4L7.2 11.2L18 16L28.8 11.2L18 6.4Z"
            fill="#FFF2D6"
            fillOpacity={isEspresso ? '0.26' : '0.18'}
          />
          {/* Right tassel */}
          <path
            d="M31.5 12.6V21.5"
            stroke={isEspresso ? '#9B7135' : '#E5C58B'}
            strokeWidth="1.9"
            strokeLinecap="round"
          />
          <circle cx="31.5" cy="22.8" r="2" fill={isEspresso ? '#9B7135' : '#E5C58B'} />
        </svg>
      </motion.span>
      <span
        className={`font-editorial font-semibold ${
          isEspresso ? 'text-[#3B291C]' : 'text-[#F4F0E8]'
        } ${textClass}`}
      >
        CSM Memory lane
      </span>
    </span>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`inline-flex items-center text-left focus-visible:outline-none focus-visible:ring-2 rounded-md ${
          isEspresso ? 'focus-visible:ring-[#9B7135]' : 'focus-visible:ring-[#C9AA72]'
        }`}
      >
        {content}
      </button>
    );
  }

  return content;
}
