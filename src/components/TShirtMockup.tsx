import React from 'react';
import type { PrintSizeOption } from '../types/pos';

export type MockupSide = 'front' | 'back' | 'side';

interface TShirtMockupProps {
  colorHex: string;
  colorName: string;
  isCustomSablon: boolean;
  view?: MockupSide;
  areaCode?: PrintSizeOption['areaCode'];
  previewDataUrl?: string;
  designText?: string;
  sablonLabel?: string;
  isActiveSide?: boolean;
  onSelect?: () => void;
  compact?: boolean;
}

function isLightHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 180;
}

const SIDE_TITLES: Record<MockupSide, string> = {
  front: 'Depan',
  back: 'Belakang',
  side: 'Samping (Lengan)',
};

export const TShirtMockup: React.FC<TShirtMockupProps> = ({
  colorHex,
  colorName,
  isCustomSablon,
  view = 'front',
  areaCode = 'a4',
  previewDataUrl,
  designText,
  sablonLabel,
  isActiveSide = false,
  onSelect,
  compact = false,
}) => {
  const light = isLightHex(colorHex);
  const strokeColor = light ? '#cbd5e1' : 'rgba(255,255,255,0.18)';
  const seamColor = light ? 'rgba(15,23,42,0.10)' : 'rgba(255,255,255,0.12)';
  const accentText = light ? '#1e293b' : 'rgba(255,255,255,0.9)';
  const zoneBorder = light ? '#1d4ed8' : '#93c5fd';
  const zoneFill = light ? 'rgba(29,78,216,0.09)' : 'rgba(147,197,253,0.15)';
  const gradId = `shirtShade-${view}`;

  const showPrintZone = isCustomSablon && isActiveSide;

  const renderZone = (x: number, y: number, w: number, h: number, label: string, smallFont = false) => (
    <g>
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={3}
        fill={previewDataUrl ? 'transparent' : zoneFill}
        stroke={zoneBorder}
        strokeWidth={1.3}
        strokeDasharray="4 3"
      />
      {previewDataUrl ? (
        <image
          href={previewDataUrl}
          x={x + 2}
          y={y + 2}
          width={w - 4}
          height={h - 4}
          preserveAspectRatio="xMidYMid meet"
        />
      ) : (
        <text
          x={x + w / 2}
          y={y + h / 2 + (designText && !smallFont ? -3 : 3)}
          textAnchor="middle"
          fontSize={smallFont ? '7.5' : '9.5'}
          fontWeight="600"
          fill={accentText}
          fontFamily="IBM Plex Mono, monospace"
        >
          {label}
        </text>
      )}
      {!previewDataUrl && designText && !smallFont && (
        <text
          x={x + w / 2}
          y={y + h / 2 + 9}
          textAnchor="middle"
          fontSize="6.5"
          fill={accentText}
          fontFamily="Plus Jakarta Sans, sans-serif"
        >
          {designText.slice(0, 12)}
        </text>
      )}
    </g>
  );

  const svgGraphic =
    view === 'side' ? (
      <svg
        viewBox="0 0 180 185"
        className={compact ? 'w-24 h-auto shrink-0 select-none' : 'w-full max-w-[140px] h-auto select-none'}
        role="img"
        aria-label={`Preview kaos samping lengan warna ${colorName}`}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="rgba(0,0,0,0.06)" />
            <stop offset="50%" stopColor="rgba(255,255,255,0.04)" />
            <stop offset="100%" stopColor="rgba(0,0,0,0.12)" />
          </linearGradient>
        </defs>
        {/* Side torso silhouette */}
        <path
          d="M72 20 C84 15, 102 15, 114 22 L126 30 L132 172 L52 172 L56 36 Z"
          fill={colorHex}
          stroke={strokeColor}
          strokeWidth={1.6}
          strokeLinejoin="round"
        />
        <path
          d="M72 20 C84 15, 102 15, 114 22 L126 30 L132 172 L52 172 L56 36 Z"
          fill={`url(#${gradId})`}
        />
        {/* Collar side curve */}
        <path
          d="M72 20 C80 28, 104 28, 114 22"
          fill="none"
          stroke={strokeColor}
          strokeWidth={1.6}
        />
        {/* Side-facing Sleeve */}
        <path
          d="M74 34 C92 31, 112 36, 122 50 L132 94 L72 98 L66 56 C65 44, 68 37, 74 34 Z"
          fill={colorHex}
          stroke={strokeColor}
          strokeWidth={1.6}
          strokeLinejoin="round"
        />
        <path
          d="M74 34 C92 31, 112 36, 122 50 L132 94 L72 98 L66 56 C65 44, 68 37, 74 34 Z"
          fill={`url(#${gradId})`}
        />
        {/* Sleeve hem stitch */}
        <path
          d="M72 91 L130 88"
          fill="none"
          stroke={seamColor}
          strokeWidth={1.2}
          strokeDasharray="3 2"
        />
        {/* Bottom hem stitch */}
        <path
          d="M53 164 L131 164"
          fill="none"
          stroke={seamColor}
          strokeWidth={1.2}
          strokeDasharray="3 2"
        />

        {/* Sleeve Logo Placement Guide */}
        {showPrintZone && renderZone(83, 50, 32, 32, 'LOGO', true)}
        {isCustomSablon && !isActiveSide && (
          <rect
            x={85}
            y={52}
            width={28}
            height={28}
            rx={3}
            fill="none"
            stroke={seamColor}
            strokeWidth={1}
            strokeDasharray="2 3"
          />
        )}
      </svg>
    ) : (
      <svg
        viewBox="0 0 220 205"
        className="w-full max-w-[155px] h-auto select-none"
        role="img"
        aria-label={`Preview kaos ${view === 'back' ? 'belakang' : 'depan'} warna ${colorName}`}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="rgba(0,0,0,0.08)" />
            <stop offset="22%" stopColor="rgba(255,255,255,0.04)" />
            <stop offset="78%" stopColor="rgba(255,255,255,0.02)" />
            <stop offset="100%" stopColor="rgba(0,0,0,0.12)" />
          </linearGradient>
        </defs>

        {/* T-Shirt Silhouette */}
        <path
          d={
            view === 'back'
              ? 'M74 22 C88 29, 132 29, 146 22 L174 30 L208 66 L184 94 L164 78 L164 188 L56 188 L56 78 L36 94 L12 66 L46 30 Z'
              : 'M74 22 C84 36, 136 36, 146 22 L174 30 L208 66 L184 94 L164 78 L164 188 L56 188 L56 78 L36 94 L12 66 L46 30 Z'
          }
          fill={colorHex}
          stroke={strokeColor}
          strokeWidth={1.6}
          strokeLinejoin="round"
        />
        <path
          d={
            view === 'back'
              ? 'M74 22 C88 29, 132 29, 146 22 L174 30 L208 66 L184 94 L164 78 L164 188 L56 188 L56 78 L36 94 L12 66 L46 30 Z'
              : 'M74 22 C84 36, 136 36, 146 22 L174 30 L208 66 L184 94 L164 78 L164 188 L56 188 L56 78 L36 94 L12 66 L46 30 Z'
          }
          fill={`url(#${gradId})`}
        />

        {view === 'front' ? (
          <>
            <path
              d="M74 22 C84 39, 136 39, 146 22"
              fill="none"
              stroke={strokeColor}
              strokeWidth={2}
            />
            <path
              d="M80 23 C90 32, 130 32, 140 23"
              fill="none"
              stroke="rgba(0,0,0,0.16)"
              strokeWidth={1.4}
            />
          </>
        ) : (
          <>
            {/* Higher back neckline + rib */}
            <path
              d="M74 22 C88 31, 132 31, 146 22"
              fill="none"
              stroke={strokeColor}
              strokeWidth={2}
            />
            {/* Back shoulder seam */}
            <path
              d="M52 38 C88 45, 132 45, 168 38"
              fill="none"
              stroke={seamColor}
              strokeWidth={1.2}
              strokeDasharray="3 3"
            />
          </>
        )}

        {/* Bottom hem stitch */}
        <path
          d="M57 180 L163 180"
          fill="none"
          stroke={seamColor}
          strokeWidth={1.2}
          strokeDasharray="3 2"
        />

        {/* Print placement guides for DTF: Logo, A5, A4, A3, A2 */}
        {showPrintZone && areaCode === 'logo' &&
          (view === 'back'
            ? renderZone(97, 39, 26, 26, 'LOGO', true)
            : renderZone(120, 62, 26, 26, 'LOGO', true))}
        {showPrintZone && areaCode === 'a5' && renderZone(92, view === 'back' ? 54 : 60, 36, 46, 'A5')}
        {showPrintZone && areaCode === 'a4' && renderZone(82, view === 'back' ? 50 : 56, 56, 68, 'A4')}
        {showPrintZone && areaCode === 'a3' && renderZone(72, view === 'back' ? 46 : 50, 76, 98, 'A3')}
        {showPrintZone && areaCode === 'a2' && renderZone(62, view === 'back' ? 44 : 46, 96, 128, 'A2')}
      </svg>
    );

  const Wrapper = onSelect ? 'button' : 'div';
  const baseClass = `w-full rounded-xl border transition-colors text-left ${
    isCustomSablon && isActiveSide
      ? 'border-blue-700 bg-blue-50/40'
      : 'border-slate-200 bg-[#f8fafc] hover:border-slate-300'
  }`;

  if (compact && view === 'side') {
    return (
      <Wrapper
        type={onSelect ? 'button' : undefined}
        onClick={onSelect}
        className={`${baseClass} px-3 py-2 flex items-center gap-3`}
      >
        {svgGraphic}
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-900">
              {SIDE_TITLES[view]}
            </span>
            {isCustomSablon && isActiveSide && (
              <span className="text-[10px] font-semibold text-blue-700">Aktif</span>
            )}
          </div>
          <p className="text-[11px] text-slate-500 leading-snug">
            Posisi logo di lengan kanan / kiri
          </p>
          {showPrintZone && sablonLabel && (
            <p className="text-[10px] font-mono text-blue-800 truncate">{sablonLabel}</p>
          )}
        </div>
      </Wrapper>
    );
  }

  return (
    <Wrapper
      type={onSelect ? 'button' : undefined}
      onClick={onSelect}
      className={`${baseClass} p-3 flex flex-col items-center`}
    >
      <div className="w-full flex items-center justify-between gap-1 mb-1">
        <span className="text-[11px] font-semibold text-slate-800">{SIDE_TITLES[view]}</span>
        {isCustomSablon && isActiveSide && (
          <span className="text-[10px] font-semibold text-blue-700">Aktif</span>
        )}
      </div>
      {svgGraphic}
      {showPrintZone && sablonLabel && (
        <span className="mt-1 text-[10px] font-mono text-blue-800 truncate max-w-full">
          {sablonLabel}
        </span>
      )}
    </Wrapper>
  );
};
