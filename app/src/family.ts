type MemberKey = 'mummy' | 'papa' | 'dost' | 'saheli';
export type WakeMode = 'mummy' | 'papa' | 'both' | 'dost' | 'saheli' | 'friends';

type Member = {
  key: MemberKey;
  label: string;
  emoji: string;
  color: string;
  vibe: string;
  deviceVoice: { pitch: number; rate: number };
};

const FAMILY: Record<MemberKey, Member> = {
  mummy: {
    key: 'mummy',
    label: 'Mummy',
    emoji: '👩‍🍳',
    color: '#FF7AB6',
    vibe: 'Starts sweet. Snooze too much and the belan comes out.',
    deviceVoice: { pitch: 1.1, rate: 1.0 },
  },
  papa: {
    key: 'papa',
    label: 'Papa',
    emoji: '👨‍💼',
    color: '#6FD3FF',
    vibe: 'Few words. Then the WiFi goes off.',
    deviceVoice: { pitch: 0.6, rate: 0.9 },
  },
  dost: {
    key: 'dost',
    label: 'Dost',
    emoji: '🧢',
    color: '#8CE99A',
    vibe: 'Your best friend. Jokes, roasts, and your sleeping photo in the group chat.',
    deviceVoice: { pitch: 0.85, rate: 1.05 },
  },
  saheli: {
    key: 'saheli',
    label: 'Saheli',
    emoji: '💁‍♀️',
    color: '#FFD166',
    vibe: 'Your best friend. Witty, dramatic, and she will leave without you.',
    deviceVoice: { pitch: 1.2, rate: 1.05 },
  },
};

export const WAKE_MODES: { key: WakeMode; label: string; members: MemberKey[]; description: string }[] = [
  { key: 'both', label: 'Mummy + Papa', members: ['mummy', 'papa'], description: 'Mummy starts. Keep snoozing and she calls Papa.' },
  { key: 'mummy', label: 'Mummy', members: ['mummy'], description: FAMILY.mummy.vibe },
  { key: 'papa', label: 'Papa', members: ['papa'], description: FAMILY.papa.vibe },
  { key: 'friends', label: 'Dost + Saheli', members: ['dost', 'saheli'], description: 'Dost starts the masti. Keep snoozing and he calls Saheli for backup.' },
  { key: 'dost', label: 'Dost', members: ['dost'], description: FAMILY.dost.vibe },
  { key: 'saheli', label: 'Saheli', members: ['saheli'], description: FAMILY.saheli.vibe },
];

export const wakeMode = (key: WakeMode | undefined) => WAKE_MODES.find((mode) => mode.key === key) ?? WAKE_MODES[0];

export const member = (key?: string): Member => FAMILY[key as MemberKey] ?? FAMILY.mummy;

export const tint = (hex: string, alpha: number) =>
  `${hex}${Math.round(alpha * 255)
    .toString(16)
    .padStart(2, '0')}`;
