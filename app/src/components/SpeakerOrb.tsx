import { useEffect, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text } from 'react-native';
import { member, tint } from '../family';
import { colors } from '../theme';

type Props = { speaker: string; speaking: boolean; listening: boolean; onPress: () => void; size?: number };

const RING_ROOM = 1.4;

export function SpeakerOrb({ speaker, speaking, listening, onPress, size = 160 }: Props) {
  const person = member(speaker);
  const [pulse] = useState(() => new Animated.Value(0));
  const [pop] = useState(() => new Animated.Value(1));
  const active = speaking || listening;

  useEffect(() => {
    if (!active) {
      pulse.stopAnimation();
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(pulse, { toValue: 1, duration: speaking ? 900 : 1600, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [active, speaking, pulse]);

  useEffect(() => {
    pop.setValue(0.7);
    Animated.spring(pop, { toValue: 1, friction: 5, useNativeDriver: true }).start();
  }, [speaker, pop]);

  const ring = listening ? colors.accent : person.color;
  const circle = { width: size, height: size, borderRadius: size / 2 };
  const ringStyle = (from: number, to: number) => ({
    borderColor: ring,
    opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.7, 0] }),
    transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [from, to] }) }],
  });

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${person.label}. Tap to talk`}
      onPress={onPress}
      style={[styles.wrap, { width: size * RING_ROOM, height: size * RING_ROOM }]}
    >
      <Animated.View style={[styles.ring, circle, ringStyle(1, 1.38)]} />
      <Animated.View style={[styles.ring, circle, ringStyle(1, 1.18)]} />
      <Animated.View
        style={[styles.orb, circle, { backgroundColor: tint(person.color, 0.22), borderColor: tint(person.color, 0.6), transform: [{ scale: pop }] }]}
      >
        <Text style={{ fontSize: size * 0.48 }}>{person.emoji}</Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
  ring: { position: 'absolute', borderWidth: 2 },
  orb: { borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});
