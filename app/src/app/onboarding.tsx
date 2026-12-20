import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Animated, Easing, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FadeIn } from '@/components/FadeIn';
import { Avatar, Button, Eyebrow } from '@/components/ui';
import { useSession } from '@/session';
import { colors, fonts, noOutline, radius, space } from '@/theme';

const STEPS = 2;

function SleepyMummy() {
  const [float] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(float, { toValue: 1, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(float, { toValue: 0, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [float]);

  return (
    <View style={styles.hero}>
      <Animated.View style={{ transform: [{ translateY: float.interpolate({ inputRange: [0, 1], outputRange: [0, -10] }) }] }}>
        <Avatar memberKey="mummy" size={150} />
      </Animated.View>
      <View style={[styles.bubble, { top: 6, right: '10%' }]}>
        <Text style={styles.bubbleText}>Utho beta ☕</Text>
      </View>
      <View style={[styles.bubble, styles.bubbleYou, { bottom: 18, left: '6%' }]}>
        <Text style={[styles.bubbleText, { color: colors.onAccent }]}>5 more mins… 😴</Text>
      </View>
    </View>
  );
}

export default function Onboarding() {
  const insets = useSafeAreaInsets();
  const { profile, updateProfile } = useSession();
  const [step, setStep] = useState(0);
  const [name, setName] = useState(profile.name);

  const finish = () => {
    updateProfile({ ...profile, name: name.trim(), onboarded: true });
    router.replace('/');
  };

  const next = () => (step < STEPS - 1 ? setStep(step + 1) : finish());

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[styles.top, { paddingTop: insets.top + space.md }]}>
        {step > 0 ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => setStep(step - 1)} hitSlop={12}>
            <Ionicons name="arrow-back" size={24} color={colors.text} />
          </Pressable>
        ) : (
          <View style={{ width: 24 }} />
        )}
        <View style={styles.dots}>
          {Array.from({ length: STEPS }, (_, index) => (
            <View key={index} style={[styles.dot, index === step && styles.dotActive]} />
          ))}
        </View>
        <View style={{ width: 24 }} />
      </View>

      <View style={styles.body}>
        {step === 0 && (
          <FadeIn key="welcome">
            <SleepyMummy />
            <Text style={styles.title}>
              Just 5 more{'\n'}
              <Text style={{ color: colors.accent }}>minutes?</Text>
            </Text>
            <Text style={styles.lead}>
              Not on Mummy’s watch. She calls when your alarm rings, listens to every excuse and talks you out of bed.
            </Text>
          </FadeIn>
        )}

        {step === 1 && (
          <FadeIn key="name">
            <Eyebrow>Almost done</Eyebrow>
            <Text style={styles.question}>What does Mummy call you?</Text>
            <TextInput
              autoFocus
              value={name}
              onChangeText={setName}
              onSubmitEditing={() => name.trim() && finish()}
              placeholder="Your name"
              placeholderTextColor={colors.textFaint}
              style={[styles.nameInput, noOutline]}
              returnKeyType="done"
            />
            <Text style={styles.lead}>She’ll shout this from the kitchen. Choose wisely.</Text>
          </FadeIn>
        )}
      </View>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, space.lg) }]}>
        <Button
          label={step === 0 ? 'Get started' : "Let's go"}
          onPress={next}
          disabled={step === 1 && !name.trim()}
          icon={step === STEPS - 1 ? <Ionicons name="arrow-forward" size={20} color={colors.onAccent} /> : undefined}
        />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.lg },
  dots: { flexDirection: 'row', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.raised },
  dotActive: { width: 26, backgroundColor: colors.accent },
  body: { flex: 1, paddingHorizontal: space.lg, justifyContent: 'center' },
  hero: { height: 230, alignItems: 'center', justifyContent: 'center', marginBottom: space.lg },
  bubble: {
    position: 'absolute',
    backgroundColor: colors.raised,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  bubbleYou: { backgroundColor: colors.accent },
  bubbleText: { fontFamily: fonts.bodyHeavy, fontSize: 14, color: colors.text },
  title: { fontFamily: fonts.display, fontSize: 60, lineHeight: 62, color: colors.text, letterSpacing: -2.5 },
  lead: { fontFamily: fonts.body, fontSize: 17, lineHeight: 25, color: colors.textDim, marginTop: space.md },
  question: { fontFamily: fonts.display, fontSize: 38, lineHeight: 42, color: colors.text, letterSpacing: -1.5, marginTop: space.sm, marginBottom: space.lg },
  nameInput: {
    fontFamily: fonts.display,
    fontSize: 40,
    color: colors.text,
    borderBottomWidth: 2,
    borderBottomColor: colors.accent,
    paddingVertical: space.sm,
  },
  footer: { paddingHorizontal: space.lg },
});
