import * as Haptics from 'expo-haptics';
import { ReactNode, useState } from 'react';
import { Animated, Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { member, tint } from '../family';
import { colors, fonts, radius, space } from '../theme';

const tap = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

function usePressScale() {
  const [scale] = useState(() => new Animated.Value(1));
  const animate = (toValue: number) =>
    Animated.spring(scale, { toValue, useNativeDriver: true, speed: 40, bounciness: 6 }).start();
  return { scale, pressIn: () => animate(0.96), pressOut: () => animate(1) };
}

type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'ghost';
  icon?: ReactNode;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function Button({ label, onPress, variant = 'primary', icon, disabled, style }: ButtonProps) {
  const { scale, pressIn, pressOut } = usePressScale();
  const primary = variant === 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPressIn={pressIn}
      onPressOut={pressOut}
      onPress={() => {
        tap();
        onPress();
      }}
      style={style}
    >
      <Animated.View
        style={[
          styles.button,
          primary ? styles.buttonPrimary : styles.buttonGhost,
          { transform: [{ scale }], opacity: disabled ? 0.4 : 1 },
        ]}
      >
        {icon}
        <Text style={[styles.buttonLabel, { color: primary ? colors.onAccent : colors.text }]}>{label}</Text>
      </Animated.View>
    </Pressable>
  );
}

type PressableCardProps = { children: ReactNode; onPress?: () => void; style?: StyleProp<ViewStyle>; selected?: boolean };

export function Tile({ children, onPress, style, selected }: PressableCardProps) {
  const { scale, pressIn, pressOut } = usePressScale();
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      onPressIn={onPress ? pressIn : undefined}
      onPressOut={onPress ? pressOut : undefined}
      onPress={
        onPress &&
        (() => {
          tap();
          onPress();
        })
      }
    >
      <Animated.View style={[styles.tile, selected && styles.tileSelected, { transform: [{ scale }] }, style]}>
        {children}
      </Animated.View>
    </Pressable>
  );
}

export function Avatar({ memberKey, size = 56, ring }: { memberKey: string; size?: number; ring?: boolean }) {
  const person = member(memberKey);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: tint(person.color, 0.18),
        borderWidth: ring ? 2 : 0,
        borderColor: person.color,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ fontSize: size * 0.5 }}>{person.emoji}</Text>
    </View>
  );
}

export function Eyebrow({ children, color = colors.textDim }: { children: ReactNode; color?: string }) {
  return <Text style={[styles.eyebrow, { color }]}>{children}</Text>;
}

export function Pill({ label, active, color = colors.accent, onPress }: { label: string; active?: boolean; color?: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      style={[styles.pill, active ? { backgroundColor: color, borderColor: color } : null]}
    >
      <Text style={[styles.pillLabel, { color: active ? colors.onAccent : colors.text }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    height: 58,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
  },
  buttonPrimary: { backgroundColor: colors.accent },
  buttonGhost: { backgroundColor: colors.raised, borderWidth: 1, borderColor: colors.lineStrong },
  buttonLabel: { fontFamily: fonts.bodyHeavy, fontSize: 17, letterSpacing: -0.2 },
  tile: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: space.md,
  },
  tileSelected: { borderColor: colors.accent, backgroundColor: colors.raised },
  eyebrow: { fontFamily: fonts.bodyHeavy, fontSize: 12, letterSpacing: 1.6, textTransform: 'uppercase' },
  pill: {
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  pillLabel: { fontFamily: fonts.bodyBold, fontSize: 14 },
});
