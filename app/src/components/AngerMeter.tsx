import { StyleSheet, Text, View } from 'react-native';
import { ANGER_LEVELS, colors, fonts } from '../theme';

export function AngerMeter({ level }: { level: number }) {
  const current = ANGER_LEVELS[level] ?? ANGER_LEVELS[0];
  return (
    <View accessibilityLabel={`Mood ${level} out of 5, ${current.label}`}>
      <View style={styles.header}>
        <Text style={styles.title}>Mood meter</Text>
        <Text style={[styles.value, { color: current.color }]}>
          {current.emoji} {current.label}
        </Text>
      </View>
      <View style={styles.track}>
        {ANGER_LEVELS.map((step, index) => (
          <View key={step.label} style={[styles.segment, { backgroundColor: index <= level ? current.color : colors.raised }]} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  title: { fontFamily: fonts.bodyHeavy, fontSize: 11, color: colors.textFaint, textTransform: 'uppercase', letterSpacing: 1.6 },
  value: { fontFamily: fonts.bodyHeavy, fontSize: 13 },
  track: { flexDirection: 'row', gap: 4 },
  segment: { flex: 1, height: 6, borderRadius: 3 },
});
