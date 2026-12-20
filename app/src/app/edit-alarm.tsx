import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleDailyAlarm } from '@/alarm';
import { TimePicker } from '@/components/TimePicker';
import { Button, Eyebrow, Pill } from '@/components/ui';
import { member, WAKE_MODES, wakeMode } from '@/family';
import { useSession } from '@/session';
import { colors, fonts, noOutline, radius, space } from '@/theme';

const PURPOSE_PRESETS = ['College', 'Exam', 'Office', 'Gym', 'Flight', 'Morning walk'];

export default function EditAlarm() {
  const insets = useSafeAreaInsets();
  const { profile, updateProfile } = useSession();
  const [draft, setDraft] = useState(profile);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const save = async () => {
    const next = { ...draft, purpose: draft.purpose.trim(), city: draft.city.trim(), alarmOn: true };
    updateProfile(next);
    await scheduleDailyAlarm(next.wakeTime, member(wakeMode(next.mode).members[0]).label).catch(() => false);
    close();
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + space.md, paddingBottom: space.xl, paddingHorizontal: space.lg }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={close} hitSlop={12} style={styles.close}>
            <Ionicons name="close" size={22} color={colors.text} />
          </Pressable>
          <Text style={styles.headerTitle}>Alarm</Text>
          <View style={{ width: 40 }} />
        </View>

        <Eyebrow>Wake up at</Eyebrow>
        <View style={styles.pickerHero}>
          <TimePicker value={draft.wakeTime} onChange={(wakeTime) => setDraft({ ...draft, wakeTime })} />
        </View>

        <Eyebrow>Who wakes you up</Eyebrow>
        <View style={styles.presets}>
          {WAKE_MODES.map((mode) => (
            <Pill
              key={mode.key}
              label={mode.label}
              active={wakeMode(draft.mode).key === mode.key}
              onPress={() => setDraft({ ...draft, mode: mode.key })}
            />
          ))}
        </View>
        <Text style={[styles.help, styles.modeHelp]}>{wakeMode(draft.mode).description}</Text>

        <Eyebrow>Waking up for</Eyebrow>
        <View style={styles.presets}>
          {PURPOSE_PRESETS.map((preset) => (
            <Pill
              key={preset}
              label={preset}
              active={draft.purpose.trim().toLowerCase() === preset.toLowerCase()}
              onPress={() => setDraft({ ...draft, purpose: preset })}
            />
          ))}
        </View>
        <TextInput
          value={draft.purpose}
          onChangeText={(purpose) => setDraft({ ...draft, purpose })}
          placeholder="Or type your own, e.g. 9 AM lecture"
          placeholderTextColor={colors.textFaint}
          style={[styles.input, noOutline]}
          returnKeyType="done"
        />
        <Text style={styles.help}>Whoever wakes you uses this to get you out of bed. And to roast you.</Text>

        <View style={styles.section}>
          <Eyebrow>Your city (optional)</Eyebrow>
        </View>
        <TextInput
          value={draft.city}
          onChangeText={(city) => setDraft({ ...draft, city })}
          placeholder="e.g. Pune"
          placeholderTextColor={colors.textFaint}
          style={[styles.input, styles.inputSpaced, noOutline]}
          autoCapitalize="words"
          returnKeyType="done"
        />
        <Text style={styles.help}>So &quot;bahut thand hai&quot; gets an answer with the real temperature outside.</Text>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, space.md) }]}>
        <Button label="Save alarm" onPress={save} />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.xl },
  close: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontFamily: fonts.bodyHeavy, fontSize: 16, color: colors.text },
  pickerHero: { paddingVertical: space.lg, marginBottom: space.xl, borderBottomWidth: 1, borderBottomColor: colors.line },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.md, marginBottom: space.md },
  input: {
    fontFamily: fonts.bodyBold,
    fontSize: 16,
    color: colors.text,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: space.md,
    paddingVertical: 14,
  },
  modeHelp: { marginTop: 0, marginBottom: space.xl },
  section: { marginTop: space.xl },
  inputSpaced: { marginTop: space.md },
  help: { fontFamily: fonts.body, fontSize: 13, color: colors.textDim, marginTop: space.md, lineHeight: 19 },
  footer: { paddingHorizontal: space.lg, paddingTop: space.sm, backgroundColor: colors.bg },
});
