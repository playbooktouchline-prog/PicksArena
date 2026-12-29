import { useId, type ReactNode } from 'react';
import type { SportId } from '../types';

/**
 * Original PicksArena artwork, drawn as SVG so it stays sharp at any size and
 * takes team colours. No real teams, players, leagues or third-party brands.
 * Everything here is decorative (aria-hidden); the text beside it carries the meaning.
 */

/** Gradient ids must be unique per drawing on the page, and safe inside url(#…). */
function useArtId() {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (name: string) => `art${id}${name}`;
}

function Svg({ box, className = '', children }: { box: string; className?: string; children: ReactNode }) {
  return (
    <svg viewBox={box} className={`art ${className}`} aria-hidden focusable="false">
      {children}
    </svg>
  );
}

/* ---------------------------------------------------------------- jerseys */

const TANK = 'M58 8H76C80 36 120 36 124 8H142C142 46 152 66 172 78V230H28V78C48 66 58 46 58 8Z';
const SHIRT = 'M66 14C80 30 120 30 134 14L160 24 196 68 168 94 154 80V230H46V80L32 94 4 68 40 24Z';

/** A jersey cut for the sport, in the team colour set by --team on a parent. */
export function JerseyArt({ sport, number }: { sport: SportId; number?: number }) {
  const id = useArtId();
  const tank = sport === 'NBA';
  const shape = tank ? TANK : SHIRT;
  return (
    <Svg box="0 0 200 220" className="art-jersey">
      <defs>
        <linearGradient id={id('l')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.34" />
          <stop offset="0.45" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.4" />
        </linearGradient>
        <clipPath id={id('c')}>
          <path d={shape} />
        </clipPath>
      </defs>
      <path d={shape} fill="var(--team)" />
      <g clipPath={`url(#${id('c')})`} fill="none" stroke="#fff">
        {tank && (
          <>
            <path d="M22 112 44 130V230M178 112 156 130V230" strokeWidth="9" strokeOpacity="0.85" />
            <path d="M58 8C58 46 48 66 28 78M142 8C142 46 152 66 172 78" strokeWidth="11" strokeOpacity="0.9" />
          </>
        )}
        {(sport === 'NFL' || sport === 'CFB') && (
          <>
            <path d="M0 50 38 86M10 40 48 76M200 50 162 86M190 40 152 76" strokeWidth="7" strokeOpacity="0.9" />
            <path d="M46 78C70 62 130 62 154 78" strokeWidth="3" strokeOpacity="0.35" />
          </>
        )}
        {sport === 'NHL' && (
          <>
            <path d="M0 184H200" strokeWidth="16" strokeOpacity="0.9" />
            <path d="M0 58 40 96M200 58 160 96" strokeWidth="13" strokeOpacity="0.9" />
          </>
        )}
        {sport === 'MLB' && (
          <>
            <path d="M100 24V230" strokeWidth="3" strokeOpacity="0.75" />
            <path d="M2 62 36 94M198 62 164 94" strokeWidth="7" strokeOpacity="0.9" />
          </>
        )}
        {sport === 'SOCCER' && (
          <path d="M64 0V230M136 0V230" strokeWidth="15" strokeOpacity="0.22" />
        )}
        <path d={tank ? 'M76 8C80 36 120 36 124 8' : 'M66 14C80 30 120 30 134 14'} strokeWidth="10" strokeOpacity="0.95" />
      </g>
      {/* cloth folds and light */}
      <g clipPath={`url(#${id('c')})`}>
        <path d="M60 96C70 140 58 184 66 230H52C48 180 58 140 60 96ZM140 100C132 146 146 186 138 230H150C156 184 144 146 140 100Z" fill="#000" opacity="0.13" />
        <rect width="200" height="230" fill={`url(#${id('l')})`} />
      </g>
      {number !== undefined && (
        <text x="100" y="146" textAnchor="middle" className="art-num">
          {number}
        </text>
      )}
    </Svg>
  );
}

/* ------------------------------------------------------------------ balls */

type BallKind = 'basketball' | 'football' | 'baseball' | 'soccer' | 'puck';

/** One ball (or puck). `color` applies to the basketball. */
export function BallArt({ kind, color = '#f0813a', className = '' }: { kind: BallKind; color?: string; className?: string }) {
  const id = useArtId();
  const shade = (
    <radialGradient id={id('s')} cx="0.34" cy="0.26" r="0.82">
      <stop offset="0" stopColor="#fff" stopOpacity="0.5" />
      <stop offset="0.42" stopColor="#fff" stopOpacity="0" />
      <stop offset="1" stopColor="#000" stopOpacity="0.58" />
    </radialGradient>
  );
  if (kind === 'football')
    return (
      <Svg box="0 0 200 200" className={className}>
        <defs>
          {shade}
          <clipPath id={id('c')}>
            <path d="M8 100C40 38 160 38 192 100 160 162 40 162 8 100Z" />
          </clipPath>
        </defs>
        <g transform="rotate(-32 100 100)">
          <path d="M8 100C40 38 160 38 192 100 160 162 40 162 8 100Z" fill="#8a4a24" />
          <g clipPath={`url(#${id('c')})`} fill="none" stroke="#fff">
            <path d="M46 40C36 80 36 120 46 160M154 40C164 80 164 120 154 160" strokeWidth="10" />
          </g>
          <path d="M8 100C40 38 160 38 192 100 160 162 40 162 8 100Z" fill={`url(#${id('s')})`} />
          <path d="M66 82H134M76 73V91M90 73V91M104 73V91M118 73V91" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
        </g>
      </Svg>
    );
  if (kind === 'puck')
    return (
      <Svg box="0 0 200 200" className={className}>
        <path d="M14 88V122C14 150 52 168 100 168S186 150 186 122V88Z" fill="#101714" />
        <path d="M14 104C24 134 62 146 100 146S176 134 186 104" fill="none" stroke="#fff" strokeOpacity="0.12" strokeWidth="4" strokeDasharray="3 7" />
        <ellipse cx="100" cy="86" rx="86" ry="42" fill="#28322d" />
        <ellipse cx="100" cy="86" rx="62" ry="29" fill="none" stroke="#22d36b" strokeWidth="5" />
        <path d="M80 91 100 76 120 91" fill="none" stroke="#fff" strokeWidth="9" strokeLinecap="square" />
      </Svg>
    );
  return (
    <Svg box="0 0 200 200" className={className}>
      <defs>
        {shade}
        <clipPath id={id('c')}>
          <circle cx="100" cy="100" r="92" />
        </clipPath>
      </defs>
      <circle cx="100" cy="100" r="92" fill={kind === 'basketball' ? color : '#f4f7f3'} />
      <g clipPath={`url(#${id('c')})`} fill="none">
        {kind === 'basketball' && (
          <path d="M100 4V196M4 100H196M30 24C78 66 78 134 30 176M170 24C122 66 122 134 170 176" stroke="#10160f" strokeWidth="6" transform="rotate(18 100 100)" />
        )}
        {kind === 'baseball' && (
          <g transform="rotate(24 100 100)">
            <path d="M38 0C82 56 82 144 38 200M162 0C118 56 118 144 162 200" stroke="#d13b3b" strokeWidth="4" />
            <path d="M38 0C82 56 82 144 38 200M162 0C118 56 118 144 162 200" stroke="#d13b3b" strokeWidth="18" strokeDasharray="4 11" />
          </g>
        )}
        {kind === 'soccer' && (
          <>
            <path d="M100 62 136 88 122 130H78L64 88ZM100 -6 128 12 100 32 72 12ZM204 74 192 108 168 92 176 60ZM166 192 130 192 136 164 164 158ZM34 192 70 192 64 164 36 158ZM-4 74 8 108 32 92 24 60Z" fill="#16241b" />
            <path d="M100 62V32M136 88 168 92M122 130 136 164M78 130 64 164M64 88 32 92M128 12 176 60M192 108 164 158M130 192H70M36 158 8 108M24 60 72 12" stroke="#16241b" strokeWidth="4" />
          </>
        )}
      </g>
      <circle cx="100" cy="100" r="92" fill={`url(#${id('s')})`} />
    </Svg>
  );
}

/* ---------------------------------------------------------------- helmets */

function Helmet({ color, trim, shade }: { color: string; trim: string; shade: string }) {
  const shell = 'M20 104C14 48 58 14 108 14 160 14 192 48 194 90L150 95C140 97 136 107 138 121L142 151C120 165 88 169 62 161 58 147 42 141 28 138 22 128 20 116 20 104Z';
  return (
    <>
      <path d="M150 100C172 100 188 98 194 92L198 112 142 126Z" fill="#07130c" opacity="0.8" />
      <path d={shell} fill={color} />
      <path d="M36 52C74 10 150 6 188 66" fill="none" stroke={trim} strokeWidth="12" />
      <path d="M50 104 78 76 106 104" fill="none" stroke={trim} strokeWidth="15" strokeLinecap="square" />
      <path d={shell} fill={`url(#${shade})`} />
      <circle cx="112" cy="128" r="8" fill="#07130c" />
      <g fill="none" stroke="#eef7f0" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M140 108 206 112C214 130 210 152 198 168L146 150" />
        <path d="M141 129 210 136M180 111 178 161" />
      </g>
    </>
  );
}

/** Two helmets facing each other. */
export function HelmetsArt() {
  const id = useArtId();
  return (
    <Svg box="0 0 420 220" className="art-duel">
      <defs>
        <radialGradient id={id('s')} cx="0.36" cy="0.18" r="0.9">
          <stop offset="0" stopColor="#fff" stopOpacity="0.55" />
          <stop offset="0.4" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.55" />
        </radialGradient>
      </defs>
      <g transform="translate(-22 22)">
        <Helmet color="#16a34a" trim="#eef7f0" shade={id('s')} />
      </g>
      <g transform="translate(442 22) scale(-1 1)">
        <Helmet color="#e2a514" trim="#0a2416" shade={id('s')} />
      </g>
    </Svg>
  );
}

/** Two basketballs squaring up. */
export function HoopsArt() {
  return (
    <div className="art-pair">
      <BallArt kind="basketball" color="#1fb45f" />
      <BallArt kind="basketball" />
    </div>
  );
}

/* --------------------------------------------------------------- athletes */

type Pt = [number, number];
type Limb = [Pt, Pt, Pt];
interface Pose {
  ball: 'basketball' | 'football';
  head: Pt;
  shoulders: [Pt, Pt]; // back, front
  hips: [Pt, Pt];
  arms: [Limb, Limb]; // back, front: shoulder, elbow, hand
  legs: [Limb, Limb]; // back, front: hip, knee, ankle
  feet: [Pt, Pt];
  ballAt: Pt;
  ballSize: number;
}

/** Four invented poses, as joints. Box is 240 × 280, facing right. */
const POSES: Record<'dunk' | 'shot' | 'run' | 'throw', Pose> = {
  dunk: {
    ball: 'basketball', head: [128, 90], shoulders: [[100, 122], [142, 118]], hips: [[106, 178], [130, 178]],
    arms: [[[100, 124], [66, 142], [50, 112]], [[142, 120], [168, 90], [178, 50]]],
    legs: [[[106, 180], [88, 224], [50, 250]], [[130, 180], [174, 198], [162, 244]]],
    feet: [[34, 266], [184, 252]], ballAt: [186, 26], ballSize: 52,
  },
  shot: {
    ball: 'basketball', head: [116, 92], shoulders: [[98, 124], [138, 124]], hips: [[106, 182], [130, 182]],
    arms: [[[98, 126], [88, 92], [116, 62]], [[138, 126], [164, 94], [146, 56]]],
    legs: [[[106, 184], [90, 222], [66, 254]], [[130, 184], [148, 224], [132, 264]]],
    feet: [[60, 274], [150, 274]], ballAt: [130, 34], ballSize: 52,
  },
  run: {
    ball: 'football', head: [152, 82], shoulders: [[108, 116], [152, 122]], hips: [[92, 176], [116, 180]],
    arms: [[[108, 118], [72, 132], [54, 100]], [[152, 124], [168, 160], [134, 162]]],
    legs: [[[92, 180], [72, 222], [28, 224]], [[116, 182], [162, 192], [156, 240]]],
    feet: [[14, 242], [180, 248]], ballAt: [146, 150], ballSize: 56,
  },
  throw: {
    ball: 'football', head: [124, 84], shoulders: [[96, 120], [142, 118]], hips: [[104, 178], [130, 178]],
    arms: [[[96, 120], [62, 108], [66, 66]], [[142, 120], [176, 116], [204, 94]]],
    legs: [[[104, 182], [86, 224], [58, 256]], [[130, 182], [160, 218], [176, 260]]],
    feet: [[42, 266], [200, 264]], ballAt: [68, 46], ballSize: 56,
  },
};

/** A tapered limb segment: two circles joined by their outer tangents. */
function capsule([x1, y1]: Pt, r1: number, [x2, y2]: Pt, r2: number): string {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const o = Math.acos((r1 - r2) / Math.hypot(x2 - x1, y2 - y1));
  const at = (x: number, y: number, r: number, t: number) => `${(x + r * Math.cos(t)).toFixed(1)} ${(y + r * Math.sin(t)).toFixed(1)}`;
  const big = o > Math.PI / 2 ? 1 : 0;
  return `M${at(x1, y1, r1, a + o)}L${at(x2, y2, r2, a + o)}A${r2} ${r2} 0 ${big} 0 ${at(x2, y2, r2, a - o)}L${at(x1, y1, r1, a - o)}A${r1} ${r1} 0 ${1 - big} 0 ${at(x1, y1, r1, a + o)}Z`;
}
const along = ([x1, y1]: Pt, [x2, y2]: Pt, t: number): Pt => [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t];

/**
 * A faceless athlete mid-play, tinted with --team from a parent so it never stands for a real person.
 * `variant` picks between the sport's two poses. Sports without a pose fall back to the jersey.
 */
export function AthleteArt({ sport, number, variant = 0 }: { sport: SportId; number?: number; variant?: number }) {
  const id = useArtId();
  const grid = sport === 'NFL' || sport === 'CFB';
  if (!grid && sport !== 'NBA') return <JerseyArt sport={sport} number={number} />;
  const p = POSES[grid ? (variant % 2 ? 'throw' : 'run') : variant % 2 ? 'shot' : 'dunk'];
  const [bs, fs] = p.shoulders;
  const [bh, fh] = p.hips;
  const pad = grid ? 15 : 9;
  const torso = `${capsule(bs, pad, bh, 13)}${capsule(fs, pad, fh, 13)}M${bs[0]} ${bs[1] - pad}L${bh[0]} ${bh[1] + 13}L${fh[0]} ${fh[1] + 13}L${fs[0]} ${fs[1] - pad}Z`;
  const chest: Pt = [(bs[0] + fs[0] + bh[0] + fh[0]) / 4, (bs[1] + fs[1] + bh[1] + fh[1]) / 4];
  const arm = ([s, e, h]: Limb, back: boolean) => (
    <g className={back ? 'ath-back' : 'ath-front'}>
      <path d={capsule(s, 10, e, 7.5) + capsule(e, 8, h, 5.5)} />
      <circle cx={h[0]} cy={h[1]} r="7.5" />
      <path className="ath-kit" d={grid ? capsule(s, 13.5, along(s, e, 0.62), 11.5) : capsule(along(e, h, 0.62), 7.6, along(e, h, 0.8), 7.2)} />
    </g>
  );
  const leg = ([h, k, a]: Limb, foot: Pt, back: boolean) => (
    <g className={back ? 'ath-back' : 'ath-front'}>
      <path d={capsule(h, 14, k, 10) + capsule(k, 10.5, a, 6)} />
      {grid ? (
        <>
          <path className="ath-pants" d={capsule(h, 16, k, 12) + capsule(k, 12, along(k, a, 0.25), 10.5)} />
          <path className="ath-kit" d={capsule(along(k, a, 0.42), 10, a, 7)} />
        </>
      ) : (
        <>
          <path className="ath-kit" d={capsule(h, 17, along(h, k, 0.72), 17.5)} />
          <path className="ath-white" d={capsule(along(k, a, 0.7), 8, a, 6.8)} />
        </>
      )}
      <path className="ath-shoe" d={capsule(a, 8, foot, 5.5)} />
    </g>
  );
  const ball = (
    <svg x={p.ballAt[0] - p.ballSize / 2} y={p.ballAt[1] - p.ballSize / 2} width={p.ballSize} height={p.ballSize} viewBox="0 0 200 200">
      <BallArt kind={p.ball} />
    </svg>
  );
  return (
    <Svg box="0 0 240 280" className="art-athlete">
      <defs>
        <radialGradient id={id('h')} cx="0.36" cy="0.18" r="0.9">
          <stop offset="0" stopColor="#fff" stopOpacity="0.55" />
          <stop offset="0.4" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.5" />
        </radialGradient>
        <linearGradient id={id('t')} x1="0" y1="0" x2="1" y2="0.4">
          <stop offset="0" stopColor="#000" stopOpacity="0.32" />
          <stop offset="0.6" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#fff" stopOpacity="0.28" />
        </linearGradient>
      </defs>
      {arm(p.arms[0], true)}
      {leg(p.legs[0], p.feet[0], true)}
      {leg(p.legs[1], p.feet[1], false)}
      <path className="ath-front" d={capsule(along(bs, fs, 0.5), 9, p.head, 8)} />
      <path className="ath-kit" d={torso} />
      <path d={torso} fill={`url(#${id('t')})`} />
      {!grid && <path className="ath-trim" d={`M${bs[0] + 8} ${bs[1] - 8}Q${(bs[0] + fs[0]) / 2} ${bs[1] + 16} ${fs[0] - 8} ${fs[1] - 8}`} />}
      {number !== undefined && (
        <text x={chest[0]} y={chest[1] + 12} textAnchor="middle" className="ath-num">
          {number}
        </text>
      )}
      {grid ? (
        <g transform={`translate(${p.head[0] - 29} ${p.head[1] - 26}) scale(0.27)`}>
          <Helmet color="var(--kit)" trim="#fff" shade={id('h')} />
        </g>
      ) : (
        <>
          <ellipse className="ath-front" cx={p.head[0]} cy={p.head[1]} rx="14.5" ry="18" />
          <path className="ath-white" d={`M${p.head[0] - 15} ${p.head[1] - 9}Q${p.head[0]} ${p.head[1] - 14} ${p.head[0] + 15} ${p.head[1] - 9}V${p.head[1] - 3}Q${p.head[0]} ${p.head[1] - 8} ${p.head[0] - 15} ${p.head[1] - 3}Z`} />
        </>
      )}
      {p === POSES.run ? (
        <>
          {ball}
          {arm(p.arms[1], false)}
        </>
      ) : (
        <>
          {arm(p.arms[1], false)}
          {ball}
        </>
      )}
    </Svg>
  );
}

/* --------------------------------------------------------- venom & shield */

export function VenomArt({ className = '' }: { className?: string }) {
  const id = useArtId();
  const left = 'M26 18C62 62 86 122 100 184V116C92 92 86 68 78 42 60 40 42 32 26 18Z';
  const right = 'M174 18C138 62 114 122 100 184V116C108 92 114 68 122 42 140 40 158 32 174 18Z';
  return (
    <Svg box="0 0 200 230" className={className}>
      <defs>
        <linearGradient id={id('a')} x1="0" y1="0" x2="0.5" y2="1">
          <stop offset="0" stopColor="#e4d8ff" />
          <stop offset="0.4" stopColor="#a78bfa" />
          <stop offset="1" stopColor="#6d28d9" />
        </linearGradient>
        <linearGradient id={id('b')} x1="1" y1="0" x2="0.3" y2="1">
          <stop offset="0" stopColor="#a78bfa" />
          <stop offset="1" stopColor="#4c1d95" />
        </linearGradient>
      </defs>
      <path d={left} fill={`url(#${id('a')})`} />
      <path d={right} fill={`url(#${id('b')})`} />
      <path d="M44 34C66 74 84 116 95 158" fill="none" stroke="#fff" strokeOpacity="0.55" strokeWidth="4" strokeLinecap="round" />
      <path d="M100 192C90 206 88 212 88 216A12 12 0 0 0 112 216C112 212 110 206 100 192Z" fill="#22d36b" />
    </Svg>
  );
}

export function ShieldArt({ className = '' }: { className?: string }) {
  const id = useArtId();
  const shield = 'M100 10C130 30 158 37 184 38 188 112 160 172 100 210 40 172 12 112 16 38 42 37 70 30 100 10Z';
  return (
    <Svg box="0 0 200 220" className={className}>
      <defs>
        <linearGradient id={id('rim')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#d3fbff" />
          <stop offset="0.45" stopColor="#22d3ee" />
          <stop offset="1" stopColor="#0b7285" />
        </linearGradient>
        <linearGradient id={id('in')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#17a2b8" />
          <stop offset="1" stopColor="#083f4d" />
        </linearGradient>
      </defs>
      <path d={shield} fill={`url(#${id('rim')})`} />
      <g transform="translate(100 108) scale(0.8) translate(-100 -108)">
        <path d={shield} fill={`url(#${id('in')})`} />
        <path d="M100 10C70 30 42 37 16 38 12 112 40 172 100 210Z" fill="#fff" opacity="0.16" />
      </g>
      <path d="M62 106 90 134 142 78" fill="none" stroke="#042f3a" strokeOpacity="0.5" strokeWidth="20" transform="translate(0 5)" />
      <path d="M62 106 90 134 142 78" fill="none" stroke="#fff" strokeWidth="18" />
    </Svg>
  );
}

/* ------------------------------------------------------------ badge, arena */

/** Points of a starburst, so the badge has even teeth. */
function burstPoints(teeth: number, outer: number, inner: number): string {
  return Array.from({ length: teeth * 2 }, (_, i) => {
    const a = (Math.PI * i) / teeth - Math.PI / 2;
    const r = i % 2 ? inner : outer;
    return `${(100 + r * Math.cos(a)).toFixed(1)},${(100 + r * Math.sin(a)).toFixed(1)}`;
  }).join(' ');
}

export function NewBadge() {
  const id = useArtId();
  return (
    <Svg box="0 0 200 200" className="art-new">
      <defs>
        <linearGradient id={id('g')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff3a8" />
          <stop offset="0.5" stopColor="#ffd21f" />
          <stop offset="1" stopColor="#f59f0a" />
        </linearGradient>
      </defs>
      <polygon points={burstPoints(14, 98, 78)} fill="#0a2416" />
      <polygon points={burstPoints(14, 91, 72)} fill={`url(#${id('g')})`} />
      <text x="100" y="122" textAnchor="middle">
        NEW
      </text>
    </Svg>
  );
}

/** Floodlit arena at night: stands, beams and a centre circle. Fills its box. */
export function ArenaArt() {
  const id = useArtId();
  const lamps = [70, 210, 350, 490];
  return (
    <svg viewBox="0 0 560 600" preserveAspectRatio="xMidYMid slice" className="art art-arena" aria-hidden focusable="false">
      <defs>
        <linearGradient id={id('sky')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#06331c" />
          <stop offset="0.6" stopColor="#0f7a43" />
          <stop offset="1" stopColor="#0a2416" />
        </linearGradient>
        <linearGradient id={id('beam')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#d9ffe8" stopOpacity="0.5" />
          <stop offset="1" stopColor="#d9ffe8" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={id('floor')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#22b862" />
          <stop offset="1" stopColor="#0b4a29" />
        </linearGradient>
        <pattern id={id('crowd')} width="14" height="12" patternUnits="userSpaceOnUse">
          <circle cx="4" cy="5" r="2.6" fill="#eaf6ee" opacity="0.2" />
          <circle cx="11" cy="10" r="2.6" fill="#22d36b" opacity="0.32" />
        </pattern>
      </defs>
      <rect width="560" height="600" fill={`url(#${id('sky')})`} />
      <path d="M0 200C160 270 400 270 560 200V420H0Z" fill="#05200f" />
      <path d="M0 200C160 270 400 270 560 200V420H0Z" fill={`url(#${id('crowd')})`} />
      <path d="M0 290C160 340 400 340 560 290" fill="none" stroke="#22d36b" strokeOpacity="0.55" strokeWidth="5" />
      <path d="M0 400C160 366 400 366 560 400V600H0Z" fill={`url(#${id('floor')})`} />
      <g fill="none" stroke="#eaf6ee" strokeOpacity="0.6" strokeWidth="4">
        <ellipse cx="280" cy="490" rx="120" ry="42" />
        <path d="M280 376V600" />
      </g>
      {lamps.map((x) => (
        <g key={x}>
          <path d={`M${x - 26} 56 ${x + (280 - x) * 0.5 - 90} 520H${x + (280 - x) * 0.5 + 90}L${x + 26} 56Z`} fill={`url(#${id('beam')})`} opacity="0.55" />
          <rect x={x - 34} y="34" width="68" height="24" rx="6" fill="#04150b" />
          {[-20, 0, 20].map((d) => (
            <circle key={d} cx={x + d} cy="46" r="7" fill="#f3fff7" />
          ))}
        </g>
      ))}
    </svg>
  );
}
