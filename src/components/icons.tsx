import Svg, { Circle, Path } from 'react-native-svg';

interface IconProps {
  size?: number;
  color: string;
}

const stroke = { fill: 'none', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

export function CloseIcon({ size = 22, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M6 6 L18 18 M18 6 L6 18" stroke={color} {...stroke} />
    </Svg>
  );
}

export function BackspaceIcon({ size = 22, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M9 5 H20 a1.5 1.5 0 0 1 1.5 1.5 v11 A1.5 1.5 0 0 1 20 19 H9 L2.5 12 Z" stroke={color} {...stroke} />
      <Path d="M12 9.5 l5 5 M17 9.5 l-5 5" stroke={color} {...stroke} />
    </Svg>
  );
}

export function ReturnIcon({ size = 22, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M19 5 v6 a3 3 0 0 1 -3 3 H5 M9 10 l-4 4 4 4" stroke={color} {...stroke} />
    </Svg>
  );
}

export function PlayIcon({ size = 18, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M7 4.5 v15 a1 1 0 0 0 1.5 .86 l12 -7.5 a1 1 0 0 0 0 -1.72 l-12 -7.5 A1 1 0 0 0 7 4.5Z" fill={color} />
    </Svg>
  );
}

export function OptionsIcon({ size = 22, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M4 7 H14 M18 7 H20 M4 17 H6 M10 17 H20" stroke={color} {...stroke} />
      <Path d="M16 5 a2 2 0 1 0 0.01 0 Z M8 15 a2 2 0 1 0 0.01 0 Z" stroke={color} {...stroke} />
    </Svg>
  );
}

interface ToggleIconProps extends IconProps {
  /** Filled variant for the selected tab. */
  filled?: boolean;
  /** Fill colour of the filled variant's inner details. */
  inner?: string;
}

/** Play tab: a letter tile carrying a play mark. */
export function PlayTabIcon({ size = 24, color, filled, inner = '#FFFFFF' }: ToggleIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M6 3.5 H18 a2.5 2.5 0 0 1 2.5 2.5 V18 a2.5 2.5 0 0 1 -2.5 2.5 H6 A2.5 2.5 0 0 1 3.5 18 V6 A2.5 2.5 0 0 1 6 3.5Z" stroke={color} fill={filled ? color : 'none'} strokeWidth={2.2} strokeLinejoin="round" />
      <Path d="M10 8.6 v6.8 a.6 .6 0 0 0 .9 .5 l5.2 -3.4 a.6 .6 0 0 0 0 -1 l-5.2 -3.4 a.6 .6 0 0 0 -.9 .5Z" fill={filled ? inner : color} />
    </Svg>
  );
}

export function StatsTabIcon({ size = 24, color, filled, inner = '#FFFFFF' }: ToggleIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {filled ? (
        <>
          <Path d="M6 3.5 H18 a2.5 2.5 0 0 1 2.5 2.5 V18 a2.5 2.5 0 0 1 -2.5 2.5 H6 A2.5 2.5 0 0 1 3.5 18 V6 A2.5 2.5 0 0 1 6 3.5Z" fill={color} stroke={color} strokeWidth={2.2} strokeLinejoin="round" />
          <Path d="M8.5 16 V12.5 M12 16 V8 M15.5 16 V10.5" stroke={inner} {...stroke} />
        </>
      ) : (
        <Path d="M5 20 V13 M12 20 V5 M19 20 V9.5" stroke={color} {...stroke} strokeWidth={2.6} />
      )}
    </Svg>
  );
}

export function SettingsTabIcon({ size = 24, color, filled, inner = '#FFFFFF' }: ToggleIconProps) {
  const cog =
    'M12 2.8 l1.7 .3 .6 2.2 a7.3 7.3 0 0 1 1.9 1.1 l2.2 -.6 1.2 1.3 .9 1.5 -1.6 1.6 a7.3 7.3 0 0 1 0 2.2 l1.6 1.6 -.9 1.5 -1.2 1.3 -2.2 -.6 a7.3 7.3 0 0 1 -1.9 1.1 l-.6 2.2 -1.7 .3 -1.7 -.3 -.6 -2.2 a7.3 7.3 0 0 1 -1.9 -1.1 l-2.2 .6 -1.2 -1.3 -.9 -1.5 1.6 -1.6 a7.3 7.3 0 0 1 0 -2.2 L3.6 8.6 l.9 -1.5 1.2 -1.3 2.2 .6 a7.3 7.3 0 0 1 1.9 -1.1 l.6 -2.2Z';
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={cog} stroke={color} fill={filled ? color : 'none'} strokeWidth={1.9} strokeLinejoin="round" />
      <Circle cx={12} cy={12} r={3} fill={filled ? inner : 'none'} stroke={filled ? inner : color} strokeWidth={2} />
    </Svg>
  );
}

/** Streak flame: an outer flame and an inner tongue (two tones when `inner` is given). */
export function FlameIcon({ size = 20, color, inner }: IconProps & { inner?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M12 2.5 c.6 3 3 4.6 4.6 6.6 A7.4 7.4 0 0 1 12 21.5 a7.2 7.2 0 0 1 -7.2 -7.3 c0 -2.4 1 -4.2 2.5 -5.6 .3 1.8 1.2 2.9 2.4 3.4 C9.3 8.6 10.3 5.3 12 2.5Z" fill={color} />
      {inner && <Path d="M12.2 12 c.3 1.4 1.8 2.2 1.8 4 a2.1 2.1 0 0 1 -4.2 0 c0 -1.6 1.3 -2.5 2.4 -4Z" fill={inner} />}
    </Svg>
  );
}

/** Outline flame for "no streak yet": neutral, not a warning. */
export function FlameOutlineIcon({ size = 20, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M12 3.2 c.6 2.8 2.9 4.4 4.4 6.3 A7 7 0 0 1 12 20.8 a6.8 6.8 0 0 1 -6.8 -6.9 c0 -2.2 .9 -3.9 2.3 -5.2 .3 1.7 1.2 2.7 2.3 3.2 C9.5 8.5 10.4 5.7 12 3.2Z" stroke={color} {...stroke} strokeWidth={2} />
    </Svg>
  );
}

export function TrophyIcon({ size = 20, color, inner }: IconProps & { inner?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M7 3.5 H17 V10 a5 5 0 0 1 -10 0Z" fill={color} />
      <Path d="M7 5.5 H4.5 V7.5 a3 3 0 0 0 3 3 M17 5.5 H19.5 V7.5 a3 3 0 0 1 -3 3" stroke={color} {...stroke} strokeWidth={2} />
      <Path d="M12 15 V18 M8 20.5 H16" stroke={color} {...stroke} strokeWidth={2.4} />
      {inner && <Path d="M12 6.2 l.8 1.6 1.7 .25 -1.25 1.2 .3 1.7 -1.55 -.8 -1.55 .8 .3 -1.7 -1.25 -1.2 1.7 -.25Z" fill={inner} />}
    </Svg>
  );
}

export function ChevronRightIcon({ size = 18, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M9 5 l7 7 -7 7" stroke={color} {...stroke} />
    </Svg>
  );
}

export function BackIcon({ size = 22, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M15 5 l-7 7 7 7" stroke={color} {...stroke} strokeWidth={2.4} />
    </Svg>
  );
}

export function ClockIcon({ size = 16, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Circle cx={12} cy={12} r={8.5} stroke={color} fill="none" strokeWidth={2.2} />
      <Path d="M12 7.5 V12 l3 2" stroke={color} {...stroke} />
    </Svg>
  );
}

export function CalendarIcon({ size = 16, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M5.5 5 H18.5 a2 2 0 0 1 2 2 V18.5 a2 2 0 0 1 -2 2 H5.5 a2 2 0 0 1 -2 -2 V7 a2 2 0 0 1 2 -2Z M3.5 10 H20.5 M8 3 V6.5 M16 3 V6.5" stroke={color} {...stroke} />
    </Svg>
  );
}

export function HistoryIcon({ size = 20, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M4 12 a8 8 0 1 0 2.4 -5.7 M4 4.5 V8 H7.5" stroke={color} {...stroke} />
      <Path d="M12 8 V12 l2.8 1.8" stroke={color} {...stroke} />
    </Svg>
  );
}

export function SunMoonIcon({ size = 20, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Circle cx={12} cy={12} r={8.5} stroke={color} fill="none" strokeWidth={2.2} />
      <Path d="M12 3.5 A8.5 8.5 0 0 1 12 20.5Z" fill={color} />
    </Svg>
  );
}

/** A globe: language. */
export function GlobeIcon({ size = 20, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Circle cx={12} cy={12} r={8.5} stroke={color} fill="none" strokeWidth={2.2} />
      <Path d="M3.5 12 H20.5 M12 3.5 C8.8 6.6 8.8 17.4 12 20.5 C15.2 17.4 15.2 6.6 12 3.5Z" stroke={color} {...stroke} />
    </Svg>
  );
}

export function VibrateIcon({ size = 20, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M9 4 H15 a1.5 1.5 0 0 1 1.5 1.5 V18.5 A1.5 1.5 0 0 1 15 20 H9 a1.5 1.5 0 0 1 -1.5 -1.5 V5.5 A1.5 1.5 0 0 1 9 4Z M4 9 V15 M20 9 V15" stroke={color} {...stroke} />
    </Svg>
  );
}

export function EyeIcon({ size = 20, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M2.5 12 C5 7.5 8.3 5.5 12 5.5 S19 7.5 21.5 12 C19 16.5 15.7 18.5 12 18.5 S5 16.5 2.5 12Z" stroke={color} {...stroke} />
      <Circle cx={12} cy={12} r={3} stroke={color} fill="none" strokeWidth={2.2} />
    </Svg>
  );
}

export function MotionIcon({ size = 20, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Circle cx={15} cy={12} r={5} stroke={color} fill="none" strokeWidth={2.2} />
      <Path d="M3 9 H7.5 M2.5 12 H7 M3 15 H7.5" stroke={color} {...stroke} />
    </Svg>
  );
}

export function HelpIcon({ size = 20, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Circle cx={12} cy={12} r={8.5} stroke={color} fill="none" strokeWidth={2.2} />
      <Path d="M9.6 9.6 a2.5 2.5 0 1 1 3.4 2.3 c-.7 .3 -1 .8 -1 1.5 V14" stroke={color} {...stroke} />
      <Circle cx={12} cy={17} r={1.2} fill={color} />
    </Svg>
  );
}

export function TilesIcon({ size = 20, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M4 5 H10 V11 H4Z M14 5 H20 V11 H14Z M4 14 H10 V20 H4Z" stroke={color} {...stroke} strokeWidth={2} />
      <Path d="M14 14 H20 V20 H14Z" {...stroke} fill={color} stroke={color} strokeWidth={2} />
    </Svg>
  );
}

export function InfoIcon({ size = 20, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Circle cx={12} cy={12} r={8.5} stroke={color} fill="none" strokeWidth={2.2} />
      <Path d="M12 11 V16.5" stroke={color} {...stroke} />
      <Circle cx={12} cy={7.8} r={1.2} fill={color} />
    </Svg>
  );
}

export function BookIcon({ size = 20, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M12 6.5 C10 5 7.5 4.5 4 4.8 V18.3 C7.5 18 10 18.5 12 20 C14 18.5 16.5 18 20 18.3 V4.8 C16.5 4.5 14 5 12 6.5Z M12 6.5 V20" stroke={color} {...stroke} strokeWidth={2} />
    </Svg>
  );
}

export function HeartIcon({ size = 20, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M12 19.5 C6 15.6 3.5 12.6 3.5 9.3 A4.3 4.3 0 0 1 12 7.6 A4.3 4.3 0 0 1 20.5 9.3 C20.5 12.6 18 15.6 12 19.5Z" stroke={color} {...stroke} strokeWidth={2} />
    </Svg>
  );
}

export function RefreshIcon({ size = 18, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M19.5 12 a7.5 7.5 0 1 1 -2.2 -5.3 M19.5 4.5 V8 H16" stroke={color} {...stroke} />
    </Svg>
  );
}

/** Words tab: a book with a bookmark ribbon (filled when selected). */
export function WordsTabIcon({ size = 24, color, filled, inner = '#FFFFFF' }: ToggleIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M6.5 3.5 H18 a1.5 1.5 0 0 1 1.5 1.5 V19 a1.5 1.5 0 0 1 -1.5 1.5 H6.5 A2 2 0 0 1 4.5 18.5 V5.5 A2 2 0 0 1 6.5 3.5Z" stroke={color} fill={filled ? color : 'none'} strokeWidth={2.2} strokeLinejoin="round" />
      <Path d="M10 3.5 V11 l2.2 -1.6 L14.4 11 V3.5" fill={filled ? inner : 'none'} stroke={filled ? inner : color} strokeWidth={1.9} strokeLinejoin="round" />
    </Svg>
  );
}

export function SpeakerIcon({ size = 22, color, active }: IconProps & { active?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M4 9.5 H7.5 L12 5.5 V18.5 L7.5 14.5 H4 Z" fill={color} stroke={color} strokeWidth={1.6} strokeLinejoin="round" />
      <Path d="M15.5 9 a4 4 0 0 1 0 6" stroke={color} {...stroke} />
      {active && <Path d="M18.2 6.4 a7.6 7.6 0 0 1 0 11.2" stroke={color} {...stroke} />}
    </Svg>
  );
}

export function BookmarkIcon({ size = 22, color, filled }: IconProps & { filled?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M7 3.5 H17 a1.5 1.5 0 0 1 1.5 1.5 V20.5 L12 16.3 L5.5 20.5 V5 A1.5 1.5 0 0 1 7 3.5Z" stroke={color} fill={filled ? color : 'none'} strokeWidth={2.2} strokeLinejoin="round" />
    </Svg>
  );
}

export function ShareIcon({ size = 20, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M12 3.5 V15 M7.5 8 L12 3.5 L16.5 8 M5 12.5 V18.5 a2 2 0 0 0 2 2 H17 a2 2 0 0 0 2 -2 V12.5" stroke={color} {...stroke} />
    </Svg>
  );
}

export function SearchIcon({ size = 20, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Circle cx={10.5} cy={10.5} r={6.5} stroke={color} {...stroke} />
      <Path d="M15.5 15.5 L20.5 20.5" stroke={color} {...stroke} />
    </Svg>
  );
}

/** Flashcards: two stacked cards. */
export function CardsIcon({ size = 20, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M8 3.5 H19 a1.5 1.5 0 0 1 1.5 1.5 V15" stroke={color} {...stroke} />
      <Path d="M5 7 H15.5 a1.5 1.5 0 0 1 1.5 1.5 V19 a1.5 1.5 0 0 1 -1.5 1.5 H5 A1.5 1.5 0 0 1 3.5 19 V8.5 A1.5 1.5 0 0 1 5 7Z" stroke={color} {...stroke} />
    </Svg>
  );
}

export function TrashIcon({ size = 20, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M4.5 6.5 H19.5 M9.5 6.5 V4.5 H14.5 V6.5 M6.5 6.5 L7.5 20 H16.5 L17.5 6.5 M10.3 10.5 V16 M13.7 10.5 V16" stroke={color} {...stroke} />
    </Svg>
  );
}

export function SortIcon({ size = 18, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M7 4.5 V19.5 M3.5 16 L7 19.5 L10.5 16 M14 6.5 H20.5 M14 12 H19 M14 17.5 H17.5" stroke={color} {...stroke} />
    </Svg>
  );
}

/** A light bulb: hints. */
export function BulbIcon({ size = 18, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M12 3 a6 6 0 0 0 -3.6 10.8 c.7 .6 1.1 1.3 1.1 2.2 V17 h5 v-1 c0 -.9 .4 -1.6 1.1 -2.2 A6 6 0 0 0 12 3 Z" stroke={color} {...stroke} />
      <Path d="M9.8 20.5 h4.4" stroke={color} {...stroke} />
    </Svg>
  );
}

/** "Remove letters" hint: a key with a corner cross (matches the removed-key mark). */
export function KeyOffIcon({ size = 20, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M6 5 H15 A3 3 0 0 1 18 8 V17 A3 3 0 0 1 15 20 H6 A3 3 0 0 1 3 17 V8 A3 3 0 0 1 6 5 Z" stroke={color} {...stroke} strokeWidth={2} />
      <Path d="M15.5 2.5 L21.5 8.5 M21.5 2.5 L15.5 8.5" stroke={color} {...stroke} strokeWidth={2} />
    </Svg>
  );
}

/** "First letter" hint: a tile with a letter bar at its start. */
export function FirstLetterIcon({ size = 20, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M4 7 H20 A2 2 0 0 1 22 9 V15 A2 2 0 0 1 20 17 H4 A2 2 0 0 1 2 15 V9 A2 2 0 0 1 4 7 Z" stroke={color} {...stroke} strokeWidth={2} />
      <Path d="M8 7 V17" stroke={color} {...stroke} strokeWidth={2} />
      <Path d="M5 13.5 L5 10.5" stroke={color} {...stroke} strokeWidth={2.4} />
    </Svg>
  );
}
