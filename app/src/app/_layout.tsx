import { BricolageGrotesque_700Bold, BricolageGrotesque_800ExtraBold } from '@expo-google-fonts/bricolage-grotesque';
import { Manrope_500Medium, Manrope_700Bold, Manrope_800ExtraBold, useFonts } from '@expo-google-fonts/manrope';
import { setAudioModeAsync } from 'expo-audio';
import { router, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { onAlarmOpened } from '@/alarm';
import { SessionProvider, useSession } from '@/session';
import { colors } from '@/theme';

const ALARM_CHECK_INTERVAL_MS = 15000;

const currentHHMM = () => {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
};

const openAlarm = () => router.navigate('/alarm');

function AlarmWatcher() {
  const { profile } = useSession();
  const lastFired = useRef<string | null>(null);

  useEffect(() => onAlarmOpened(openAlarm), []);

  // In-app ring for when the app is open at alarm time (and on web, where notifications are unavailable).
  useEffect(() => {
    if (!profile.alarmOn) return;
    const timer = setInterval(() => {
      const key = `${new Date().toDateString()} ${profile.wakeTime}`;
      if (currentHHMM() === profile.wakeTime && lastFired.current !== key) {
        lastFired.current = key;
        openAlarm();
      }
    }, ALARM_CHECK_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [profile.alarmOn, profile.wakeTime]);

  return null;
}

function Shell() {
  const { ready } = useSession();
  const [fontsLoaded] = useFonts({
    BricolageGrotesque_700Bold,
    BricolageGrotesque_800ExtraBold,
    Manrope_500Medium,
    Manrope_700Bold,
    Manrope_800ExtraBold,
  });

  if (!fontsLoaded || !ready) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center' }}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center' }}>
      <View style={{ flex: 1, width: '100%', maxWidth: 440 }}>
        <AlarmWatcher />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'fade' }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="onboarding" options={{ gestureEnabled: false }} />
          <Stack.Screen name="edit-alarm" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
          <Stack.Screen name="alarm" options={{ gestureEnabled: false }} />
          <Stack.Screen name="report" options={{ gestureEnabled: false }} />
        </Stack>
      </View>
    </View>
  );
}

export default function RootLayout() {
  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true }).catch(() => {});
  }, []);

  return (
    <SessionProvider>
      <StatusBar style="light" />
      <Shell />
    </SessionProvider>
  );
}
