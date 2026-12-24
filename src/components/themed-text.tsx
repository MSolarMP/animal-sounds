import { StyleSheet, Text, type TextProps } from 'react-native';

import type { ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type Props = TextProps & {
  type?: 'body' | 'title' | 'heading' | 'label' | 'small' | 'latin';
  color?: ThemeColor;
};

export function ThemedText({ style, type = 'body', color = 'text', ...rest }: Props) {
  const theme = useTheme();
  return <Text style={[{ color: theme[color] }, styles[type], style]} {...rest} />;
}

const styles = StyleSheet.create({
  body: { fontSize: 16, lineHeight: 24 },
  title: { fontSize: 32, lineHeight: 38, fontWeight: 700 },
  heading: { fontSize: 20, lineHeight: 26, fontWeight: 700 },
  label: { fontSize: 16, lineHeight: 22, fontWeight: 600 },
  small: { fontSize: 14, lineHeight: 20 },
  latin: { fontSize: 16, lineHeight: 22, fontStyle: 'italic' },
});
