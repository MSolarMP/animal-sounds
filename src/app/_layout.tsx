import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';

export default function RootLayout() {
  const base = useColorScheme() === 'dark' ? DarkTheme : DefaultTheme;
  const theme = useTheme();
  const colors = { ...base.colors, background: theme.background, card: theme.background, text: theme.text, primary: theme.accent };

  return (
    <ThemeProvider value={{ ...base, colors }}>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShadowVisible: false, headerBackButtonDisplayMode: 'minimal' }}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="history" options={{ title: 'Heard before' }} />
        <Stack.Screen name="result/[id]" options={{ title: '' }} />
      </Stack>
    </ThemeProvider>
  );
}
