export const colors = {
  bg: '#0C0B10',
  surface: '#16141D',
  raised: '#211E2B',
  line: 'rgba(255,255,255,0.08)',
  lineStrong: 'rgba(255,255,255,0.16)',
  text: '#F4F1EA',
  textDim: '#A29FB0',
  textFaint: '#6E6A7C',
  accent: '#D7FF3D',
  onAccent: '#0C0B10',
  danger: '#FF5A4E',
};

export const fonts = {
  display: 'BricolageGrotesque_800ExtraBold',
  displayBold: 'BricolageGrotesque_700Bold',
  body: 'Manrope_500Medium',
  bodyBold: 'Manrope_700Bold',
  bodyHeavy: 'Manrope_800ExtraBold',
};

// Web draws its own focus ring on inputs; our inputs already have a styled border.
export const noOutline = { outlineStyle: 'solid' as const, outlineWidth: 0 };

export const space = { xs: 6, sm: 10, md: 16, lg: 24, xl: 32, xxl: 48 };
export const radius = { sm: 12, md: 18, lg: 26, pill: 999 };

export const ANGER_LEVELS = [
  { emoji: '😇', label: 'Sweet', color: '#D7FF3D' },
  { emoji: '🙂', label: 'Coaxing', color: '#6FD3FF' },
  { emoji: '😤', label: 'Taunting', color: '#FFE45C' },
  { emoji: '😠', label: 'Angry', color: '#FFA654' },
  { emoji: '🌋', label: 'Blackmail', color: '#FF7AB6' },
  { emoji: '☢️', label: 'Nuclear', color: '#FF5A4E' },
];
