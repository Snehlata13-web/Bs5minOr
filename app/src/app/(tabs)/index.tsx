import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cancelAlarm, scheduleDailyAlarm } from '@/alarm';
import { FadeIn } from '@/components/FadeIn';
import { formatClock, timeUntil } from '@/components/TimePicker';
import { Avatar, Button, Eyebrow, Tile } from '@/components/ui';
import { member, wakeMode } from '@/family';
import { useSession } from '@/session';
import { colors, fonts, space } from '@/theme';

const CLOCK_REFRESH_MS = 30000;

function greeting(name: string, hour: number) {
  const who = name || 'bestie';
  if (hour < 4) return `It's ${hour || 12} AM. Go to sleep, ${who} 💀`;
  if (hour < 12) return `Morning, ${who} ☀️`;
  if (hour < 17) return `Afternoon nap, ${who}?`;
  return `Set up tomorrow, ${who} 🌙`;
}

export default function Home() {
  const insets = useSafeAreaInsets();
  const { profile, updateProfile, mornings } = useSession();
  const [now, setNow] = useState(() => new Date());
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), CLOCK_REFRESH_MS);
    return () => clearInterval(timer);
  }, []);

  const mode = wakeMode(profile.mode);
  const caller = member(mode.members[0]);
  const { clock, suffix } = formatClock(profile.wakeTime);
  const lastMorning = mornings[0];

  const toggleAlarm = async (on: boolean) => {
    updateProfile({ ...profile, alarmOn: on });
    if (!on) {
      await cancelAlarm().catch(() => {});
      setNote(null);
      return;
    }
    const scheduled = await scheduleDailyAlarm(profile.wakeTime, caller.label).catch(() => false);
    setNote(scheduled ? 'Alarm set. It rings even on silent.' : `Keep the app open. ${caller.label} will ring right here.`);
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{ paddingTop: insets.top + space.lg, paddingBottom: 140, paddingHorizontal: space.lg }}
      showsVerticalScrollIndicator={false}
    >
      <FadeIn>
        <Eyebrow>{now.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}</Eyebrow>
        <Text style={styles.greeting}>{greeting(profile.name, now.getHours())}</Text>
      </FadeIn>

      <FadeIn delay={80} style={styles.hero}>
        <View style={styles.heroTop}>
          <Eyebrow color={profile.alarmOn ? colors.accent : colors.textFaint}>
            {profile.alarmOn ? '● Alarm on' : '○ Alarm off'}
          </Eyebrow>
          <Switch
            value={profile.alarmOn}
            onValueChange={toggleAlarm}
            trackColor={{ false: colors.raised, true: colors.accent }}
            thumbColor={profile.alarmOn ? colors.text : colors.textDim}
            accessibilityLabel="Alarm on or off"
          />
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Change alarm time" onPress={() => router.push('/edit-alarm')}>
          <View style={styles.clockRow}>
            <Text style={[styles.clock, !profile.alarmOn && { color: colors.textFaint }]}>{clock}</Text>
            <Text style={styles.suffix}>{suffix}</Text>
          </View>
          <Text style={styles.countdown}>
            {profile.alarmOn ? `Rings in ${timeUntil(profile.wakeTime, now)}` : 'Tap to set your time'}
          </Text>
        </Pressable>
        {note && <Text style={styles.note}>{note}</Text>}
      </FadeIn>

      <FadeIn delay={160}>
        <Tile onPress={() => router.push('/edit-alarm')} style={styles.row}>
          <View style={styles.iconBubble}>
            <Ionicons name="flag-outline" size={22} color={colors.accent} />
          </View>
          <View style={styles.rowText}>
            <Text style={styles.rowLabel}>Waking up for</Text>
            <Text style={[styles.rowTitle, !profile.purpose && { color: colors.textDim }]}>
              {profile.purpose || 'Add a reason'}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textFaint} />
        </Tile>
      </FadeIn>

      <FadeIn delay={220}>
        <Tile onPress={() => router.push('/edit-alarm')} style={styles.row}>
          <View style={styles.avatars}>
            {mode.members.map((key, index) => (
              <View key={key} style={index > 0 && styles.avatarOverlap}>
                <Avatar memberKey={key} size={index === 0 ? 54 : 34} ring={index === 0} />
              </View>
            ))}
          </View>
          <View style={styles.rowText}>
            <Text style={styles.rowLabel}>Wake-up duty</Text>
            <Text style={styles.rowTitle}>{mode.label}</Text>
            <Text style={styles.rowSub}>{mode.description}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textFaint} />
        </Tile>
      </FadeIn>

      {lastMorning && (
        <FadeIn delay={280}>
          <Tile onPress={() => router.navigate('/history')} style={styles.row}>
            <Text style={styles.grade}>{lastMorning.grade}</Text>
            <View style={styles.rowText}>
              <Text style={styles.rowLabel}>Last morning</Text>
              <Text style={styles.rowTitle}>
                {lastMorning.snoozes} snooze{lastMorning.snoozes === 1 ? '' : 's'}
                {lastMorning.excuses[0] ? ` · “${lastMorning.excuses[0]}”` : ''}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textFaint} />
          </Tile>
        </FadeIn>
      )}

      <FadeIn delay={340} style={{ marginTop: space.lg }}>
        <Button
          label="Try it now"
          icon={<Ionicons name="flash" size={18} color={colors.onAccent} />}
          onPress={() => router.push('/alarm')}
        />
        <Text style={styles.demoHint}>{caller.label} calls right away and the mic turns on. Volume up.</Text>
      </FadeIn>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  greeting: { fontFamily: fonts.displayBold, fontSize: 24, color: colors.text, marginTop: 6, letterSpacing: -0.5 },
  hero: { marginTop: space.xl, marginBottom: space.xl },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  clockRow: { flexDirection: 'row', alignItems: 'flex-end', marginTop: space.sm },
  clock: { fontFamily: fonts.display, fontSize: 112, lineHeight: 116, color: colors.text, letterSpacing: -5 },
  suffix: { fontFamily: fonts.displayBold, fontSize: 26, color: colors.textDim, marginLeft: 8, marginBottom: 18 },
  countdown: { fontFamily: fonts.bodyBold, fontSize: 16, color: colors.accent, marginTop: 2 },
  note: { fontFamily: fonts.body, fontSize: 13, color: colors.textDim, marginTop: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginBottom: space.sm },
  rowText: { flex: 1 },
  rowLabel: { fontFamily: fonts.bodyBold, fontSize: 12, color: colors.textDim, marginBottom: 2 },
  rowTitle: { fontFamily: fonts.bodyHeavy, fontSize: 16, color: colors.text },
  rowSub: { fontFamily: fonts.body, fontSize: 13, color: colors.textDim, marginTop: 3, lineHeight: 18 },
  avatars: { flexDirection: 'row', alignItems: 'flex-end' },
  avatarOverlap: { marginLeft: -14, borderRadius: 20, borderWidth: 2, borderColor: colors.surface },
  iconBubble: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: colors.raised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grade: { fontFamily: fonts.display, fontSize: 34, color: colors.accent, width: 54, textAlign: 'center' },
  demoHint: { fontFamily: fonts.body, fontSize: 12, color: colors.textFaint, textAlign: 'center', marginTop: space.sm },
});
