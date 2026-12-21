import { memo, type ReactNode } from 'react';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';

import { useT } from '@/i18n';
import type { ColorScheme } from '@/theme/tokens';

/**
 * Mino, the Kelmino mascot: a living letter tile with a folded page corner and a
 * saved-word ribbon. Original artwork, ported 1:1 from the approved mascot drawing.
 */
export type MinoExpression = 'idle' | 'happy' | 'thinking' | 'curious' | 'celebrating' | 'encouraging' | 'surprised';

interface MinoPalette {
  top: string;
  body: string;
  edge: string;
  fold: string;
  ribbon: string;
  ink: string;
  tongue: string;
  blush: string;
  shadow: string;
  accent: string;
  spark1: string;
  spark2: string;
  rim?: string;
}

const PALETTE: Record<ColorScheme, MinoPalette> = {
  light: {
    top: '#8E77FF', body: '#6A4DF4', edge: '#4A2FD0', fold: '#C9BCFF', ribbon: '#FFC83D', ink: '#1C1240',
    tongue: '#FF7F8E', blush: 'rgba(255,128,160,0.55)', shadow: 'rgba(28,18,64,0.16)', accent: '#6A4DF4',
    spark1: '#FFC83D', spark2: '#FF7A6B',
  },
  dark: {
    top: '#9C88FF', body: '#7559FF', edge: '#4B33C9', fold: '#D3C8FF', ribbon: '#FFD25E', ink: '#160E36',
    tongue: '#FF8E9B', blush: 'rgba(255,140,170,0.5)', shadow: 'rgba(0,0,0,0.35)', accent: '#B9A8FF',
    spark1: '#FFD25E', spark2: '#FF8A7C', rim: '#CFC3FF',
  },
};

const BODY_PATH = 'M46 24 H80 L98 42 V78 a22 22 0 0 1 -22 22 H44 a22 22 0 0 1 -22 -22 V46 a22 22 0 0 1 22 -22z';
/** Point between the eyes and face scale used by the source artwork. */
const FACE = { cx: 60, cy: 62, s: 1.12 } as const;

function EyeClosed({ x, y, s, o }: { x: number; y: number; s: number; o: MinoPalette }) {
  return <Path d={`M${x - 5 * s} ${y + s} Q${x} ${y + 3.5 * s} ${x + 5 * s} ${y + s}`} stroke={o.ink} strokeWidth={2.6 * s} fill="none" strokeLinecap="round" />;
}

function EyeOpen({ x, y, s, o, look = [0, 0], big = false, closed = false }: { x: number; y: number; s: number; o: MinoPalette; look?: [number, number]; big?: boolean; closed?: boolean }) {
  if (closed) return <EyeClosed x={x} y={y} s={s} o={o} />;
  const k = big ? 1.18 : 1;
  const lx = look[0] * s;
  const ly = look[1] * s;
  return (
    <G>
      <Ellipse cx={x} cy={y} rx={5.6 * s * k} ry={6.6 * s * k} fill="#FFFFFF" />
      <Ellipse cx={x + lx} cy={y + 0.6 * s + ly} rx={3.7 * s * k} ry={4.5 * s * k} fill={o.ink} />
      <Circle cx={x + lx + 1.4 * s} cy={y - 1.4 * s + ly} r={1.45 * s} fill="#FFFFFF" />
    </G>
  );
}

function EyeArc({ x, y, s, o }: { x: number; y: number; s: number; o: MinoPalette }) {
  return (
    <Path
      d={`M${x - 5 * s} ${y + 1.5 * s} Q${x} ${y - 6 * s} ${x + 5 * s} ${y + 1.5 * s}`}
      stroke={o.ink}
      strokeWidth={2.6 * s}
      fill="none"
      strokeLinecap="round"
    />
  );
}

function EyeWide({ x, y, s, o, closed = false }: { x: number; y: number; s: number; o: MinoPalette; closed?: boolean }) {
  if (closed) return <EyeClosed x={x} y={y} s={s} o={o} />;
  return (
    <G>
      <Circle cx={x} cy={y} r={6.6 * s} fill="#FFFFFF" />
      <Circle cx={x} cy={y + 0.4 * s} r={2.6 * s} fill={o.ink} />
      <Circle cx={x + s} cy={y - 0.8 * s} r={0.9 * s} fill="#FFFFFF" />
    </G>
  );
}

function sparkle(x: number, y: number, r: number): string {
  const q = r * 0.18;
  return `M${x} ${y - r} Q${x + q} ${y - q} ${x + r} ${y} Q${x + q} ${y + q} ${x} ${y + r} Q${x - q} ${y + q} ${x - r} ${y} Q${x - q} ${y - q} ${x} ${y - r}Z`;
}

/** Returns the face (drawn inside the tilted body group) and extras drawn outside it. */
function face(expr: MinoExpression, o: MinoPalette, blink: boolean): { face: ReactNode; extras: ReactNode } {
  const { cx, cy, s } = FACE;
  const dx = 13 * s;
  const L = cx - dx;
  const R = cx + dx;
  const my = cy + 13 * s;
  const stroke = { stroke: o.ink, strokeWidth: 2.6 * s, fill: 'none', strokeLinecap: 'round' as const };
  let features: ReactNode;
  let extras: ReactNode = null;

  switch (expr) {
    case 'happy':
    case 'celebrating': {
      // mouth half-width, mouth top, mouth depth, tongue half-width, tongue y, tongue top, tongue bottom
      const m = expr === 'happy'
        ? { w: 7, top: 2, drop: 9, t: 3.5, ty: 3, tTop: 1, tBottom: 6 }
        : { w: 9, top: 3, drop: 13, t: 4.5, ty: 4, tTop: 1.5, tBottom: 8.5 };
      features = (
        <>
          <EyeArc x={L} y={cy} s={s} o={o} />
          <EyeArc x={R} y={cy} s={s} o={o} />
          <Path d={`M${cx - m.w * s} ${my - m.top * s} Q${cx} ${my + m.drop * s} ${cx + m.w * s} ${my - m.top * s} Z`} fill={o.ink} />
          <Path
            d={`M${cx - m.t * s} ${my + m.ty * s} Q${cx} ${my + m.tTop * s} ${cx + m.t * s} ${my + m.ty * s} Q${cx} ${my + m.tBottom * s} ${cx - m.t * s} ${my + m.ty * s}Z`}
            fill={o.tongue}
          />
        </>
      );
      if (expr === 'celebrating') {
        extras = (
          <G>
            <Path d={sparkle(cx - 36 * s, cy - 26 * s, 6 * s)} fill={o.spark1} />
            <Path d={sparkle(cx + 38 * s, cy - 30 * s, 7 * s)} fill={o.spark2} />
            <Path d={sparkle(cx + 44 * s, cy + 4 * s, 4 * s)} fill={o.spark1} />
            <Path d={sparkle(cx - 42 * s, cy + 2 * s, 3.5 * s)} fill={o.spark2} />
          </G>
        );
      }
      break;
    }
    case 'thinking':
      features = (
        <>
          <EyeOpen closed={blink} x={L} y={cy} s={s} o={o} look={[1.3, -1.6]} />
          <EyeOpen closed={blink} x={R} y={cy} s={s} o={o} look={[1.3, -1.6]} />
          <Path d={`M${L - 5 * s} ${cy - 10 * s} L${L + 4 * s} ${cy - 10 * s}`} {...stroke} />
          <Path d={`M${R - 4 * s} ${cy - 11 * s} Q${R} ${cy - 15 * s} ${R + 5 * s} ${cy - 12 * s}`} {...stroke} />
          <Path d={`M${cx - 3 * s} ${my + s} Q${cx + 2 * s} ${my - s} ${cx + 6 * s} ${my + s}`} {...stroke} />
        </>
      );
      extras = (
        <G>
          <Circle cx={cx + 30 * s} cy={cy - 22 * s} r={2 * s} fill={o.accent} />
          <Circle cx={cx + 36 * s} cy={cy - 30 * s} r={2.8 * s} fill={o.accent} />
          <Circle cx={cx + 44 * s} cy={cy - 39 * s} r={3.8 * s} fill={o.accent} />
        </G>
      );
      break;
    case 'curious':
      features = (
        <>
          <EyeOpen closed={blink} x={L} y={cy} s={s} o={o} look={[-1.4, -0.6]} />
          <EyeOpen closed={blink} x={R} y={cy - s} s={s} o={o} look={[-1.4, -0.6]} big />
          <Path d={`M${R - 4 * s} ${cy - 12.5 * s} Q${R} ${cy - 16 * s} ${R + 5 * s} ${cy - 13 * s}`} {...stroke} />
          <Ellipse cx={cx - s} cy={my + s} rx={2.4 * s} ry={2.8 * s} fill={o.ink} />
        </>
      );
      extras = (
        <SvgText
          x={cx + 31 * s}
          y={cy - 18 * s}
          fontWeight="800"
          fontSize={15 * s}
          fill={o.accent}
          transform={`rotate(14 ${cx + 31 * s} ${cy - 18 * s})`}
        >
          ?
        </SvgText>
      );
      break;
    case 'encouraging':
      features = (
        <>
          <EyeOpen closed={blink} x={L} y={cy} s={s} o={o} />
          <EyeArc x={R} y={cy} s={s} o={o} />
          <Path d={`M${cx - 7 * s} ${my - s} Q${cx} ${my + 7 * s} ${cx + 7 * s} ${my - s}`} {...stroke} />
        </>
      );
      extras = (
        <Path
          transform={`translate(${cx + 32 * s} ${cy - 26 * s}) scale(${s * 0.9})`}
          d="M0 4 C-6 -4 -12 2 0 11 C12 2 6 -4 0 4Z"
          fill={o.spark2}
        />
      );
      break;
    case 'surprised':
      features = (
        <>
          <EyeWide closed={blink} x={L} y={cy} s={s} o={o} />
          <EyeWide closed={blink} x={R} y={cy} s={s} o={o} />
          <Path d={`M${L - 5 * s} ${cy - 12 * s} Q${L} ${cy - 16 * s} ${L + 5 * s} ${cy - 12 * s}`} {...stroke} />
          <Path d={`M${R - 5 * s} ${cy - 12 * s} Q${R} ${cy - 16 * s} ${R + 5 * s} ${cy - 12 * s}`} {...stroke} />
          <Ellipse cx={cx} cy={my + 2 * s} rx={3.6 * s} ry={4.6 * s} fill={o.ink} />
        </>
      );
      extras = (
        <G stroke={o.accent} strokeWidth={2.4 * s} strokeLinecap="round">
          <Path d={`M${cx + 30 * s} ${cy - 20 * s} l${6 * s} ${-6 * s}`} />
          <Path d={`M${cx + 34 * s} ${cy - 10 * s} l${8 * s} ${-1 * s}`} />
          <Path d={`M${cx + 24 * s} ${cy - 26 * s} l${1 * s} ${-8 * s}`} />
        </G>
      );
      break;
    default:
      features = (
        <>
          <EyeOpen closed={blink} x={L} y={cy} s={s} o={o} />
          <EyeOpen closed={blink} x={R} y={cy} s={s} o={o} />
          <Path d={`M${cx - 5.5 * s} ${my - s} Q${cx} ${my + 5 * s} ${cx + 5.5 * s} ${my - s}`} {...stroke} />
        </>
      );
  }

  return {
    face: (
      <G>
        <Ellipse cx={L - 6 * s} cy={cy + 9 * s} rx={4.5 * s} ry={2.8 * s} fill={o.blush} />
        <Ellipse cx={R + 6 * s} cy={cy + 9 * s} rx={4.5 * s} ry={2.8 * s} fill={o.blush} />
        {features}
      </G>
    ),
    extras,
  };
}

interface MinoProps {
  expression?: MinoExpression;
  size: number;
  scheme: ColorScheme;
  /** Crops to the body (for small inline uses such as the game helper row). */
  icon?: boolean;
  /** Eyes closed for one blink frame (driven by MinoAnimated). */
  blink?: boolean;
}

function MinoComponent({ expression = 'idle', size, scheme, icon = false, blink = false }: MinoProps) {
  const o = PALETTE[scheme];
  const m = useT();
  const up = expression === 'celebrating';
  const arm = { stroke: o.edge, strokeWidth: 8, fill: 'none', strokeLinecap: 'round' as const };
  const { face: faceNode, extras } = face(expression, o, blink);
  const gradientId = `mino-${scheme}`;

  return (
    <Svg
      width={size}
      height={size}
      viewBox={icon ? '14 16 92 92' : '0 0 120 120'}
      accessibilityRole="image"
      accessibilityLabel={`${m.brand.mascot}, ${m.moods[expression]}`}
    >
      <Defs>
        <LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={o.top} />
          <Stop offset="1" stopColor={o.body} />
        </LinearGradient>
      </Defs>
      <Ellipse cx={60} cy={112} rx={30} ry={4.5} fill={o.shadow} />
      <G transform={expression === 'curious' ? 'rotate(-7 60 64)' : undefined}>
        {up ? (
          <>
            <Path d="M24 66 Q10 52 14 36" {...arm} />
            <Path d="M96 66 Q110 52 106 36" {...arm} />
          </>
        ) : (
          <>
            <Path d="M23 70 Q15 76 17 84" {...arm} />
            <Path d="M97 70 Q105 76 103 84" {...arm} />
          </>
        )}
        <Rect x={38} y={96} width={14} height={12} rx={6} fill={o.edge} />
        <Rect x={68} y={96} width={14} height={12} rx={6} fill={o.edge} />
        <Rect x={22} y={30} width={76} height={74} rx={24} fill={o.edge} />
        <Path d={BODY_PATH} fill={`url(#${gradientId})`} />
        <Path d="M80 24 V36 a6 6 0 0 0 6 6 H98 z" fill={o.fold} />
        <Ellipse cx={40} cy={38} rx={11} ry={5} fill="#FFFFFF" opacity={0.22} transform="rotate(-24 40 38)" />
        <Path d="M32 24 h10 v14 l-5 -4 l-5 4z" fill={o.ribbon} />
        {o.rim ? <Path d={BODY_PATH} fill="none" stroke={o.rim} strokeWidth={1.5} opacity={0.7} /> : null}
        {faceNode}
      </G>
      {extras}
    </Svg>
  );
}

export const Mino = memo(MinoComponent);
