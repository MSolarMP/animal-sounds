export const Colors = {
  light: {
    text: '#14211A',
    textSecondary: '#55645B',
    background: '#F1F5F1',
    card: '#FFFFFF',
    border: '#D9E2DB',
    accent: '#14532F',
    onAccent: '#FFFFFF',
    ring: '#5FAE80',
    warning: '#8A4B00',
  },
  dark: {
    text: '#EDF4EF',
    textSecondary: '#A3B3A9',
    background: '#0B120E',
    card: '#16201A',
    border: '#27352C',
    accent: '#8FD9AC',
    onAccent: '#08200F',
    ring: '#2F7A4D',
    warning: '#F2B266',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light;

export const Spacing = { half: 4, one: 8, two: 12, three: 16, four: 24, five: 32, six: 48 } as const;

export const MaxContentWidth = 640;
