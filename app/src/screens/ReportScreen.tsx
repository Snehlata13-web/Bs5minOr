import { Ionicons } from '@expo/vector-icons';
import { createAudioPlayer } from 'expo-audio';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect } from 'react';
import { ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Report } from '../api';
import { FadeIn } from '../components/FadeIn';
import { Button, Eyebrow } from '../components/ui';
import { tint } from '../family';
import { ANGER_LEVELS, colors, fonts, radius, space } from '../theme';

const GRADE_COLORS: Record<string, string> = {
  'A+': '#D7FF3D', A: '#D7FF3D', B: '#6FD3FF', C: '#FFE45C', D: '#FFA654', F: '#FF5A4E',
};

const GRADE_VERDICT: Record<string, string> = {
  'A+': 'Main character energy. Everyone is proud 🥹',
  A: 'One snooze is fine. Legend.',
  B: "Not bad. Sharma ji's son still beat you.",
  C: 'The blanket almost won.',
  D: 'Dad is already changing the WiFi password.',
  F: 'Certified Kumbhkaran 💀',
};

type Props = { report: Report; name: string; onHome: () => void };

export function ReportScreen({ report, name, onHome }: Props) {
  const insets = useSafeAreaInsets();
  useEffect(() => {
    const jingle = createAudioPlayer(require('../../assets/sounds/win.mp3'));
    jingle.play();
    return () => jingle.remove();
  }, []);
  const gradeColor = GRADE_COLORS[report.grade] ?? colors.accent;
  const peak = ANGER_LEVELS[report.maxAnger] ?? ANGER_LEVELS[0];

  const share = () =>
    Share.share({
      message:
        `🛌 Wake-up report · ${name || 'me'}\n` +
        `Grade ${report.grade} · ${report.snoozes} snoozes · ${report.minutesToWake} min in bed\n` +
        `Peak mood: ${peak.emoji} ${peak.label}\n` +
        (report.excuses[0] ? `Excuse of the day: “${report.excuses[0]}”\n` : '') +
        `${report.review}\n\n#Bs5MinuteOr`,
    });

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{ paddingTop: insets.top + space.lg, paddingBottom: insets.bottom + space.xl, paddingHorizontal: space.lg }}
    >
      <FadeIn>
        <Eyebrow color={gradeColor}>Wake-up report</Eyebrow>
        <Text style={styles.title}>You’re up, {name || 'champ'} 🎉</Text>
      </FadeIn>

      <FadeIn delay={100}>
        <LinearGradient colors={[tint(gradeColor, 0.28), tint(gradeColor, 0.06)]} style={styles.poster}>
          <View style={styles.posterTop}>
            <Text style={styles.posterDate}>
              {new Date(report.startedAt).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' })}
            </Text>
            <Text style={styles.posterBrand}>bs5minuteor</Text>
          </View>
          <Text style={[styles.grade, { color: gradeColor }]}>{report.grade}</Text>
          <Text style={styles.verdict}>{GRADE_VERDICT[report.grade]}</Text>

          <View style={styles.stats}>
            <Stat value={String(report.snoozes)} label="snoozes" />
            <View style={styles.divider} />
            <Stat value={`${report.minutesToWake}m`} label="in bed" />
            <View style={styles.divider} />
            <Stat value={peak.emoji} label={peak.label} />
          </View>
        </LinearGradient>
      </FadeIn>

      <FadeIn delay={180} style={styles.section}>
        <Eyebrow>Excuse of the day 🏆</Eyebrow>
        <Text style={styles.quote}>{report.excuses[0] ? `“${report.excuses[0]}”` : 'No excuses. Respect 🫡'}</Text>
        {report.excuses.length > 1 && <Text style={styles.more}>Also tried: {report.excuses.slice(1).join(', ')}</Text>}
      </FadeIn>

      <FadeIn delay={240} style={styles.section}>
        <Eyebrow>Family review</Eyebrow>
        <Text style={styles.review}>{report.review || 'Now go brush your teeth.'}</Text>
      </FadeIn>

      <FadeIn delay={300} style={styles.actions}>
        <Button label="Share" icon={<Ionicons name="share-social" size={18} color={colors.onAccent} />} onPress={share} />
        <Button label="Back home" variant="ghost" onPress={onHome} />
      </FadeIn>
    </ScrollView>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  title: { fontFamily: fonts.display, fontSize: 36, lineHeight: 40, color: colors.text, letterSpacing: -1.2, marginTop: 6, marginBottom: space.lg },
  poster: { borderRadius: radius.lg + 4, borderWidth: 1, borderColor: colors.line, padding: space.lg },
  posterTop: { flexDirection: 'row', justifyContent: 'space-between' },
  posterDate: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.textDim },
  posterBrand: { fontFamily: fonts.displayBold, fontSize: 13, color: colors.textDim },
  grade: { fontFamily: fonts.display, fontSize: 150, lineHeight: 160, letterSpacing: -8, marginTop: space.sm },
  verdict: { fontFamily: fonts.displayBold, fontSize: 20, lineHeight: 26, color: colors.text },
  stats: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: space.lg,
    paddingTop: space.md,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  stat: { flex: 1, alignItems: 'center' },
  statValue: { fontFamily: fonts.display, fontSize: 28, color: colors.text },
  statLabel: { fontFamily: fonts.bodyBold, fontSize: 12, color: colors.textDim, marginTop: 2 },
  divider: { width: 1, height: 36, backgroundColor: colors.line },
  section: { marginTop: space.xl },
  quote: { fontFamily: fonts.displayBold, fontSize: 26, lineHeight: 32, color: colors.text, marginTop: space.sm },
  more: { fontFamily: fonts.body, fontSize: 13, color: colors.textDim, marginTop: space.sm },
  review: { fontFamily: fonts.bodyBold, fontSize: 18, lineHeight: 27, color: colors.text, marginTop: space.sm },
  actions: { marginTop: space.xl, gap: space.sm },
});
