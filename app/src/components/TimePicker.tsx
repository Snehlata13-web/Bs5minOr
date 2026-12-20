import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import { NativeScrollEvent, NativeSyntheticEvent, Pressable, ScrollView, ScrollViewInstance, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius } from '../theme';

const MINUTES_IN_DAY = 24 * 60;

const toMinutes = (time: string) => {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
};

const fromMinutes = (total: number) => {
  const wrapped = ((total % MINUTES_IN_DAY) + MINUTES_IN_DAY) % MINUTES_IN_DAY;
  return `${String(Math.floor(wrapped / 60)).padStart(2, '0')}:${String(wrapped % 60).padStart(2, '0')}`;
};

export const formatClock = (time: string) => {
  const [hours, minutes] = time.split(':').map(Number);
  return { clock: `${hours % 12 || 12}:${String(minutes).padStart(2, '0')}`, suffix: hours < 12 ? 'AM' : 'PM' };
};

export function timeUntil(time: string, now = new Date()) {
  const current = now.getHours() * 60 + now.getMinutes();
  const minutes = (toMinutes(time) - current + MINUTES_IN_DAY) % MINUTES_IN_DAY || MINUTES_IN_DAY;
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
}

// Compact like the system alarm: the selected value with one neighbour above and below.
const ITEM_HEIGHT = 54;
const VISIBLE_ITEMS = 3;
const WHEEL_HEIGHT = ITEM_HEIGHT * VISIBLE_ITEMS;
// Web fires no momentum-end event, so a wheel counts as settled once scrolling has paused this long.
const SETTLE_MS = 120;

const HOURS = Array.from({ length: 12 }, (_, index) => String(index + 1));
const MINUTES = Array.from({ length: 60 }, (_, index) => String(index).padStart(2, '0'));
const MERIDIEMS = ['AM', 'PM'];

type Props = { value: string; onChange: (value: string) => void };

/** The standard alarm-clock picker: scroll (or tap) the hour, minute and AM/PM wheels. */
export function TimePicker({ value, onChange }: Props) {
  const [hours, minutes] = value.split(':').map(Number);
  const pm = hours >= 12;
  const set = (hour12: number, minute: number, isPm: boolean) => onChange(fromMinutes(((hour12 % 12) + (isPm ? 12 : 0)) * 60 + minute));

  return (
    <View style={styles.picker}>
      <View pointerEvents="none" style={styles.band} />
      <Wheel label="Hour" items={HOURS} index={(hours % 12 || 12) - 1} width={84} onSelect={(index) => set(index + 1, minutes, pm)} />
      <Text style={styles.colon}>:</Text>
      <Wheel label="Minute" items={MINUTES} index={minutes} width={84} onSelect={(index) => set(hours % 12 || 12, index, pm)} />
      <Wheel label="AM or PM" items={MERIDIEMS} index={pm ? 1 : 0} width={76} small onSelect={(index) => set(hours % 12 || 12, minutes, index === 1)} />
      <LinearGradient pointerEvents="none" colors={[colors.bg, 'transparent']} style={[styles.fade, styles.fadeTop]} />
      <LinearGradient pointerEvents="none" colors={['transparent', colors.bg]} style={[styles.fade, styles.fadeBottom]} />
    </View>
  );
}

type WheelProps = { label: string; items: string[]; index: number; width: number; small?: boolean; onSelect: (index: number) => void };

function Wheel({ label, items, index, width, small, onSelect }: WheelProps) {
  const scroll = useRef<ScrollViewInstance>(null);
  const [centered, setCentered] = useState(index);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const dragging = useRef(false);
  const clamp = (value: number) => Math.max(0, Math.min(items.length - 1, value));

  // Follow outside changes (first render, AM/PM flips) without fighting the user's own scroll.
  useEffect(() => {
    if (dragging.current) return;
    setCentered(index);
    scroll.current?.scrollTo({ y: index * ITEM_HEIGHT, animated: false });
  }, [index]);
  useEffect(() => () => clearTimeout(settleTimer.current), []);

  const settle = (offsetY: number) => {
    const next = clamp(Math.round(offsetY / ITEM_HEIGHT));
    dragging.current = false;
    scroll.current?.scrollTo({ y: next * ITEM_HEIGHT, animated: true });
    if (next !== index) onSelect(next);
  };

  const onScroll = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = nativeEvent.contentOffset.y;
    const near = clamp(Math.round(y / ITEM_HEIGHT));
    if (near !== centered) {
      setCentered(near);
      Haptics.selectionAsync().catch(() => {});
    }
    clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(() => settle(y), SETTLE_MS);
  };

  const pickItem = (next: number) => {
    setCentered(next);
    scroll.current?.scrollTo({ y: next * ITEM_HEIGHT, animated: true });
    if (next !== index) onSelect(next);
  };

  return (
    <View
      style={{ width, height: WHEEL_HEIGHT }}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: items[index] }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={({ nativeEvent }) => pickItem(clamp(index + (nativeEvent.actionName === 'increment' ? 1 : -1)))}
    >
      <ScrollView
        ref={scroll}
        onLayout={() => scroll.current?.scrollTo({ y: index * ITEM_HEIGHT, animated: false })}
        showsVerticalScrollIndicator={false}
        snapToInterval={ITEM_HEIGHT}
        decelerationRate="fast"
        scrollEventThrottle={16}
        onScroll={onScroll}
        onScrollBeginDrag={() => {
          dragging.current = true;
        }}
        contentContainerStyle={{ paddingVertical: ITEM_HEIGHT * Math.floor(VISIBLE_ITEMS / 2) }}
      >
        {items.map((item, itemIndex) => {
          const distance = Math.abs(itemIndex - centered);
          return (
            <Pressable key={item} onPress={() => pickItem(itemIndex)} style={styles.item}>
              <Text
                style={[
                  styles.itemText,
                  small && styles.itemTextSmall,
                  distance === 0 ? styles.itemSelected : { opacity: distance === 1 ? 0.4 : 0.15 },
                ]}
              >
                {item}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  picker: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', height: WHEEL_HEIGHT, alignSelf: 'center' },
  band: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: ITEM_HEIGHT * Math.floor(VISIBLE_ITEMS / 2),
    height: ITEM_HEIGHT,
    borderRadius: radius.md,
    backgroundColor: colors.raised,
    borderWidth: 1,
    borderColor: colors.lineStrong,
  },
  colon: { fontFamily: fonts.display, fontSize: 40, color: colors.text, marginHorizontal: 2, marginTop: -4 },
  item: { height: ITEM_HEIGHT, alignItems: 'center', justifyContent: 'center' },
  itemText: { fontFamily: fonts.display, fontSize: 40, color: colors.text, fontVariant: ['tabular-nums'], letterSpacing: -1 },
  itemTextSmall: { fontFamily: fonts.bodyHeavy, fontSize: 20, letterSpacing: 0 },
  itemSelected: { color: colors.accent },
  fade: { position: 'absolute', left: 0, right: 0, height: ITEM_HEIGHT * 0.6 },
  fadeTop: { top: 0 },
  fadeBottom: { bottom: 0 },
});
