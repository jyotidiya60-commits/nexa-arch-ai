import { useId } from 'react';

interface NexaLogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_MAP = {
  sm: 30,
  md: 38,
  lg: 76,
};

export function NexaLogo({ size = 'sm', className = '' }: NexaLogoProps) {
  const uid = useId().replace(/:/g, '');
  const px = SIZE_MAP[size];
  const mainGradId = `nexa-cyan-purple-${uid}`;
  const glowId = `nexa-wire-glow-${uid}`;

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 bg-transparent ${className}`}
      style={{ width: px, height: px }}
      aria-hidden="true"
    >
      <svg
        width={px}
        height={px}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="overflow-visible"
      >
        <defs>
          <linearGradient id={mainGradId} x1="32" y1="4" x2="32" y2="60" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#22D3EE" />
            <stop offset="50%" stopColor="#6366F1" />
            <stop offset="100%" stopColor="#A855F7" />
          </linearGradient>

          <filter id={glowId} x="-35%" y="-35%" width="170%" height="170%">
            <feGaussianBlur stdDeviation="1.25" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <g filter={`url(#${glowId})`}>
          {/* Outer Double-Lined Hexagonal Wireframe Frame */}
          <polygon
            points="32,4 56.25,18 56.25,46 32,60 7.75,46 7.75,18"
            fill="none"
            stroke={`url(#${mainGradId})`}
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <polygon
            points="32,7.2 53.48,19.6 53.48,44.4 32,56.8 10.52,44.4 10.52,19.6"
            fill="none"
            stroke={`url(#${mainGradId})`}
            strokeWidth="1"
            strokeOpacity="0.82"
            strokeLinejoin="round"
          />

          {/* Sharp 3D Isometric Cube Structure */}
          <polygon
            points="32,12 49.32,22 49.32,42 32,52 14.68,42 14.68,22"
            fill="none"
            stroke={`url(#${mainGradId})`}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path
            d="M14.68 22L32 32L49.32 22M32 32V52"
            fill="none"
            stroke={`url(#${mainGradId})`}
            strokeWidth="1.35"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Small Geometric Diamond / Cube Accent at Top Center */}
          <polygon
            points="32,16 38.9,20 32,24 25.1,20"
            fill="none"
            stroke={`url(#${mainGradId})`}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path
            d="M25.1 20V23.2L32 27.2L38.9 23.2V20M32 24V27.2"
            fill="none"
            stroke={`url(#${mainGradId})`}
            strokeWidth="1"
            strokeOpacity="0.85"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Left Lower Face Architectural Arched Doorway Cutout */}
          <path
            d="M19.6 44.84V33.8C19.6 27.5 27.0 31.8 27.0 38.1V49.1"
            fill="none"
            stroke={`url(#${mainGradId})`}
            strokeWidth="1.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M21.6 46V35.4"
            fill="none"
            stroke={`url(#${mainGradId})`}
            strokeWidth="0.9"
            strokeOpacity="0.55"
            strokeLinecap="round"
          />

          {/* Right Lower Face Architectural Arched Doorway Cutout */}
          <path
            d="M37.0 49.1V38.1C37.0 31.8 44.4 27.5 44.4 33.8V44.84"
            fill="none"
            stroke={`url(#${mainGradId})`}
            strokeWidth="1.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M42.4 46V35.4"
            fill="none"
            stroke={`url(#${mainGradId})`}
            strokeWidth="0.9"
            strokeOpacity="0.55"
            strokeLinecap="round"
          />
        </g>
      </svg>
    </div>
  );
}
