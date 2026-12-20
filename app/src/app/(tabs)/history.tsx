import { router } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Report } from '@/api';
import { FadeIn } from '@/components/FadeIn';
import { Button, Eyebrow, Tile } from '@/components/ui';
import { useSession } from '@/session';
import { colors, fonts, space } from '@/theme';

const GRADE_ORDER = ['A+', 'A', 'B', 'C', 'D', 'F'];

function summarize(mornings: Report[]) {
  const total = mornings.length;
  const averageSnoozes = total ? mornings.reduce((sum, m) => sum + m.snoozes, 0) / total : 0;
  const best = [...mornings].sort((a, b) => GRADE_ORDER.indexOf(a.grade) - GRADE_ORDER.indexOf(b.grade))[0]?.grade ?? '–';
  const counts = new Map<string, number>();
  mornings.flatMap((m) => m.excuses).forEach((excuse) => counts.set(excuse, (counts.get(excuse) ?? 0) + 1));
  const topExcuse = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  return { total, averageSnoozes, best, topExcuse };
}

export default function History() {
  const insets = useSafeAreaInsets();
  const { mornings } = useSession();
  const stats = summarize(mornings);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{ paddingTop: insets.top + space.lg, paddingBottom: 140, paddingHorizontal: space.lg }}
      showsVerticalScrollIndicator={false}
    >
      <FadeIn>
        <Eyebrow>History</Eyebrow>
        <Text style={styles.title}>Your mornings</Text>
      </FadeIn>

      {mornings.length === 0 ? (
        <FadeIn delay={100} style={styles.empty}>
          <Text style={styles.emptyEmoji}>🛌</Text>
          <Text style={styles.emptyTitle}>No mornings yet</Text>
          <Text style={styles.emptyText}>After your first alarm you’ll see your grade, snoozes and best excuse here.</Text>
          <Button label="Try a demo alarm" onPress={() => router.push('/alarm')} style={{ alignSelf: 'stretch' }} />
        </FadeIn>
      ) : (
        <>
          <FadeIn delay={80} style={styles.stats}>
            <Stat value={String(stats.total)} label="mornings" />
            <Stat value={stats.averageSnoozes.toFixed(1)} label="avg snooze" />
            <Stat value={stats.best} label="best grade" accent />
          </FadeIn>

          {stats.topExcuse && (
            <FadeIn delay={140}>
              <Tile style={styles.excuse}>
                <Eyebrow>Favourite excuse 🏆</Eyebrow>
                <Text style={styles.excuseText}>“{stats.topExcuse}”</Text>
              </Tile>
            </FadeIn>
          )}

          <Text style={styles.section}>Recent</Text>
          {mornings.map((morning, index) => (
            <FadeIn key={morning.startedAt} delay={180 + index * 40}>
              <View style={styles.item}>
                <Text style={styles.itemGrade}>{morning.grade}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemDate}>
                    {new Date(morning.startedAt).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' })}
                  </Text>
                  <Text style={styles.itemMeta}>
                    {morning.snoozes} snooze{morning.snoozes === 1 ? '' : 's'} · {morning.minutesToWake} min{morning.excuses[0] ? ` · ${morning.excuses[0]}` : ''}
                  </Text>
                </View>
              </View>
            </FadeIn>
          ))}
        </>
      )}
    </ScrollView>
  );
}

function Stat({ value, label, accent }: { value: string; label: string; accent?: boolean }) {
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, accent && { color: colors.accent }]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  title: { fontFamily: fonts.display, fontSize: 40, color: colors.text, letterSpacing: -1.5, marginTop: 6, marginBottom: space.lg },
  empty: { alignItems: 'center', paddingTop: space.xxl, gap: space.sm },
  emptyEmoji: { fontSize: 64 },
  emptyTitle: { fontFamily: fonts.displayBold, fontSize: 22, color: colors.text, marginTop: space.sm },
  emptyText: { fontFamily: fonts.body, fontSize: 15, color: colors.textDim, textAlign: 'center', lineHeight: 22, marginBottom: space.lg },
  stats: { flexDirection: 'row', gap: space.sm, marginBottom: space.md },
  stat: { flex: 1, backgroundColor: colors.surface, borderRadius: 22, borderWidth: 1, borderColor: colors.line, paddingVertical: space.md, alignItems: 'center' },
  statValue: { fontFamily: fonts.display, fontSize: 32, color: colors.text, letterSpacing: -1 },
  statLabel: { fontFamily: fonts.bodyBold, fontSize: 12, color: colors.textDim, marginTop: 2 },
  excuse: { marginBottom: space.lg },
  excuseText: { fontFamily: fonts.displayBold, fontSize: 22, color: colors.text, marginTop: space.sm },
  section: { fontFamily: fonts.displayBold, fontSize: 20, color: colors.text, marginBottom: space.sm },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  itemGrade: { fontFamily: fonts.display, fontSize: 28, color: colors.accent, width: 46 },
  itemDate: { fontFamily: fonts.bodyHeavy, fontSize: 15, color: colors.text },
  itemMeta: { fontFamily: fonts.body, fontSize: 13, color: colors.textDim, marginTop: 2 },
});
