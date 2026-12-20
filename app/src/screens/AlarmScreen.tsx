import { Ionicons } from '@expo/vector-icons';
import { AudioPlayer, createAudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { ComponentProps, useCallback, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dismissAlarmNotification } from '../alarm';
import { FamilyReply, Profile, Report, startAlarm, talkToFamily } from '../api';
import { AngerMeter } from '../components/AngerMeter';
import { SpeakerOrb } from '../components/SpeakerOrb';
import { member, tint, wakeMode } from '../family';
import { useListener } from '../listener';
import { colors, fonts, noOutline, radius, space } from '../theme';
import { speakLines, stopSpeaking } from '../voice';

type Phase = 'ringing' | 'speaking' | 'thinking' | 'listening' | 'waiting' | 'snoozing' | 'offline';
type IconName = ComponentProps<typeof Ionicons>['name'];

// Background music level per phase. Silent while listening so the mic only hears the kid.
const MUSIC_VOLUME: Record<Phase, number> = {
  ringing: 0,
  speaking: 0.1,
  thinking: 0.16,
  listening: 0,
  waiting: 0.08,
  snoozing: 0,
  offline: 0.08,
};
const COMPACT_HEIGHT = 760;
// The caller keeps nagging through silence; after this many silent turns we stop auto-listening and wait for a tap.
const MAX_SILENT_TURNS = 8;
const LISTEN_LANG = { hi: 'hi-IN', mr: 'mr-IN', en: 'en-IN' } as const;
const status = (phase: Phase, name: string) =>
  ({
    ringing: 'Calling…',
    speaking: `${name} is talking`,
    thinking: `${name} is thinking…`,
    listening: 'Listening',
    waiting: 'Your turn',
    snoozing: 'Snooze deal',
    offline: 'No connection',
  })[phase];

const MIC: Record<Phase, { icon: IconName; hint: string }> = {
  ringing: { icon: 'call', hint: 'Connecting…' },
  speaking: { icon: 'hand-left', hint: 'Tap to interrupt' },
  thinking: { icon: 'ellipsis-horizontal', hint: 'Hold on…' },
  listening: { icon: 'mic', hint: 'Mic is on. Just talk' },
  waiting: { icon: 'mic-outline', hint: 'Tap to talk' },
  snoozing: { icon: 'sunny', hint: "I'm up, end the deal" },
  offline: { icon: 'refresh', hint: 'Tap to retry' },
};

type Props = { userId: string; profile: Profile; onDone: (report: Report) => void; onExit: () => void };

export function AlarmScreen({ userId, profile, onDone, onExit }: Props) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [phase, setPhase] = useState<Phase>('ringing');
  const [speaker, setSpeaker] = useState<string>(wakeMode(profile.mode).members[0]);
  const [anger, setAnger] = useState(0);
  const [familyLine, setFamilyLine] = useState('');
  const [yourLine, setYourLine] = useState('');
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState('');
  const latest = useRef<FamilyReply | null>(null);
  const music = useRef<AudioPlayer | null>(null);
  const ring = useRef<AudioPlayer | null>(null);
  const snoozeTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const [snoozeLeft, setSnoozeLeft] = useState(0);
  const speakerRef = useRef(speaker);
  const micWorks = useRef(true);
  const silentTurns = useRef(0);
  const mounted = useRef(true);

  const { partial, listen, cancel, prepare } = useListener((heard) => {
    if (heard !== null) {
      send(heard);
      return;
    }
    micWorks.current = false;
    setPhase('waiting');
  });

  const startListening = useCallback(async () => {
    if (!mounted.current) return;
    if (!micWorks.current || silentTurns.current >= MAX_SILENT_TURNS) {
      setPhase('waiting');
      return;
    }
    setPhase('listening');
    const lang = LISTEN_LANG[latest.current?.lang ?? 'hi'];
    const started = await listen(lang).catch(() => false);
    if (!started) {
      micWorks.current = false;
      setPhase('waiting');
    }
  }, [listen]);

  // One ringtone at a time, stopped the moment anyone speaks, the screen closes or a retry starts.
  const stopRing = useCallback(() => {
    dismissAlarmNotification();
    const player = ring.current;
    ring.current = null;
    if (!player) return;
    player.pause();
    player.remove();
  }, []);

  const perform = useCallback(
    async (reply: FamilyReply) => {
      stopRing();
      latest.current = reply;
      setAnger(reply.state.anger);
      setPhase('speaking');
      if (reply.state.anger >= 3) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      await speakLines(reply.lines, reply.lang, (line) => {
        speakerRef.current = line.speaker;
        setSpeaker(line.speaker);
        setFamilyLine(line.text);
      });
      if (!mounted.current) return;
      if (reply.endAlarm && reply.report) {
        onDone(reply.report);
        return;
      }
      if (reply.pauseSeconds) {
        snooze(reply.pauseSeconds);
        return;
      }
      startListening();
    },
    // snooze only uses refs and setters, so it is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [onDone, startListening, stopRing],
  );

  const stopSnooze = () => {
    if (snoozeTimer.current) clearInterval(snoozeTimer.current);
    snoozeTimer.current = null;
    setSnoozeLeft(0);
  };

  // The family granted a snooze deal: stay quiet for that long, then ring and let them wake the kid again.
  function snooze(seconds: number) {
    stopSnooze();
    setPhase('snoozing');
    const endsAt = Date.now() + seconds * 1000;
    setSnoozeLeft(seconds);
    snoozeTimer.current = setInterval(() => {
      const left = Math.max(0, Math.round((endsAt - Date.now()) / 1000));
      setSnoozeLeft(left);
      if (left > 0 || !mounted.current) return;
      stopSnooze();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      send('');
    }, 1000);
  }

  async function send(text: string) {
    if (!latest.current) return;
    cancel();
    stopSpeaking();
    const said = text.trim();
    silentTurns.current = said ? 0 : silentTurns.current + 1;
    setYourLine(said || '…(silence)');
    setTyped('');
    setTyping(false);
    setPhase('thinking');
    try {
      const reply = await talkToFamily(userId, profile, latest.current, said);
      if (said && reply.heard) setYourLine(reply.heard);
      stopSpeaking();
      if (mounted.current) await perform(reply);
    } catch {
      if (mounted.current) setPhase('offline');
    }
  }

  const begin = useCallback(() => {
    // Keeps ringing until the first reply is ready, however long the connection takes.
    stopRing();
    const player = createAudioPlayer(require('../../assets/sounds/ring.wav'));
    player.loop = true;
    player.play();
    ring.current = player;
    return startAlarm(userId, profile)
      .then((reply) => {
        stopRing();
        startMusic();
        if (mounted.current) return perform(reply);
      })
      .catch(() => {
        stopRing();
        if (mounted.current) setPhase('offline');
      });
  }, [perform, profile, stopRing, userId]);

  const startMusic = () => {
    if (music.current) return;
    const player = createAudioPlayer(require('../../assets/sounds/morning.mp3'));
    player.loop = true;
    player.volume = 0;
    player.play();
    music.current = player;
  };

  useEffect(() => {
    if (music.current) music.current.volume = MUSIC_VOLUME[phase];
  }, [phase]);

  useEffect(() => {
    mounted.current = true;
    prepare();
    begin();
    return () => {
      mounted.current = false;
      stopSnooze();
      stopRing();
      stopSpeaking();
      cancel();
      music.current?.remove();
      music.current = null;
    };
    // One conversation per alarm screen: never restart it when props re-render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onMicPress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    if (phase === 'speaking') stopSpeaking();
    else if (phase === 'snoozing') {
      stopSnooze();
      silentTurns.current = 0;
      micWorks.current = true;
      startListening();
    } else if (phase === 'listening') {
      cancel();
      setPhase('waiting');
    } else if (phase === 'waiting') {
      silentTurns.current = 0;
      micWorks.current = true;
      startListening();
    } else if (phase === 'offline') {
      if (latest.current) send('');
      else begin();
    }
  };

  const person = member(speaker);
  const busy = phase === 'thinking' || phase === 'ringing';
  const heardNow = phase === 'listening' && partial.length > 0;
  const compact = height < COMPACT_HEIGHT;
  const now = new Date();

  return (
    <LinearGradient colors={[tint(person.color, 0.32), colors.bg, colors.bg]} locations={[0, 0.55, 1]} style={styles.screen}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[styles.top, { paddingTop: insets.top + space.sm }]}>
          <View style={styles.statusPill}>
            <View style={[styles.statusDot, { backgroundColor: phase === 'offline' ? colors.danger : phase === 'listening' ? colors.accent : person.color }]} />
            <Text style={styles.statusText}>{status(phase, person.label)}</Text>
          </View>
          <Text style={styles.clock}>{now.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Stop alarm" onPress={onExit} hitSlop={12} style={styles.close}>
            <Ionicons name="close" size={20} color={colors.text} />
          </Pressable>
        </View>

        <View style={styles.stage}>
          <Text style={[styles.caller, compact && { fontSize: 28 }]}>{person.label}</Text>
          <SpeakerOrb size={compact ? 116 : 160} speaker={speaker} speaking={phase === 'speaking'} listening={phase === 'listening'} onPress={onMicPress} />

          <View style={[styles.lines, compact && { minHeight: 110 }]}>
            {(yourLine.length > 0 || heardNow) && (
              <Text style={[styles.yourLine, heardNow ? { color: colors.accent } : null]} numberOfLines={2}>
                {heardNow ? `🎙️ ${partial}…` : `You: “${yourLine}”`}
              </Text>
            )}
            <Text style={[styles.familyLine, compact && { fontSize: 21, lineHeight: 29 }]} numberOfLines={4}>
              {busy && !familyLine ? '…' : familyLine}
            </Text>
            {phase === 'thinking' && <Text style={styles.thinking}>{person.label} is replying…</Text>}
            {phase === 'snoozing' && (
              <Text style={styles.snooze}>
                {`😴 ${Math.floor(snoozeLeft / 60)}:${String(snoozeLeft % 60).padStart(2, '0')} left on your deal`}
              </Text>
            )}
          </View>
        </View>

        <View style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, space.md) }]}>
          <View style={styles.meter}>
            <AngerMeter level={anger} />
          </View>

          {typing && (
            <TextInput
              autoFocus
              value={typed}
              onChangeText={setTyped}
              onSubmitEditing={() => typed.trim() && !busy && send(typed)}
              placeholder="Type your excuse…"
              placeholderTextColor={colors.textFaint}
              style={[styles.input, noOutline]}
              returnKeyType="send"
            />
          )}

          <View style={styles.controls}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={MIC[phase].hint}
              disabled={busy}
              onPress={onMicPress}
              style={[styles.mic, phase === 'listening' && styles.micLive, busy && { opacity: 0.5 }]}
            >
              <Ionicons name={MIC[phase].icon} size={34} color={colors.onAccent} />
            </Pressable>
            <Text style={styles.micHint}>{MIC[phase].hint}</Text>
          </View>
          <Pressable accessibilityRole="button" onPress={() => setTyping(!typing)} hitSlop={10} style={styles.typeToggle}>
            <Ionicons name={typing ? 'close' : 'keypad-outline'} size={15} color={colors.textDim} />
            <Text style={styles.typeToggleLabel}>{typing ? 'Close keyboard' : "Can't talk? Type instead"}</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </LinearGradient>
  );
}


const styles = StyleSheet.create({
  screen: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.lg },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(0,0,0,0.35)',
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { fontFamily: fonts.bodyHeavy, fontSize: 12, color: colors.text, letterSpacing: 0.4 },
  clock: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.textDim },
  close: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center' },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.lg, paddingTop: space.md },
  caller: { fontFamily: fonts.display, fontSize: 36, color: colors.text, letterSpacing: -1 },
  lines: { alignItems: 'center', minHeight: 150, width: '100%' },
  yourLine: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.textDim, textAlign: 'center', marginBottom: space.sm },
  familyLine: { fontFamily: fonts.displayBold, fontSize: 25, lineHeight: 34, color: colors.text, textAlign: 'center' },
  thinking: { fontFamily: fonts.body, fontSize: 13, color: colors.textFaint, marginTop: space.sm },
  snooze: { fontFamily: fonts.bodyHeavy, fontSize: 16, color: colors.accent, marginTop: space.md },
  bottom: { paddingHorizontal: space.lg, gap: space.md },
  meter: { paddingHorizontal: 2 },
  input: {
    fontFamily: fonts.bodyBold,
    fontSize: 16,
    color: colors.text,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    paddingHorizontal: space.md,
    paddingVertical: 13,
  },
  controls: { alignItems: 'center', gap: 10 },
  typeToggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 4 },
  typeToggleLabel: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.textDim },
  mic: { width: 88, height: 88, borderRadius: 44, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  micLive: { transform: [{ scale: 1.08 }] },
  micHint: { fontFamily: fonts.bodyBold, fontSize: 12, color: colors.textDim },
});
