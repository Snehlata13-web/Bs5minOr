import AsyncStorage from '@react-native-async-storage/async-storage';
import { Profile } from './api';

const PROFILE_KEY = 'bs5.profile';
const USER_KEY = 'bs5.userId';

export const DEFAULT_PROFILE: Profile = {
  name: '',
  wakeTime: '06:30',
  purpose: '',
  city: '',
  mode: 'both',
  alarmOn: false,
  onboarded: false,
};

export async function loadProfile(): Promise<Profile> {
  const saved = await AsyncStorage.getItem(PROFILE_KEY);
  return saved ? { ...DEFAULT_PROFILE, ...JSON.parse(saved) } : DEFAULT_PROFILE;
}

export const saveProfile = (profile: Profile) => AsyncStorage.setItem(PROFILE_KEY, JSON.stringify(profile));

export async function loadUserId(): Promise<string> {
  const saved = await AsyncStorage.getItem(USER_KEY);
  if (saved) return saved;
  const created = `user-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  await AsyncStorage.setItem(USER_KEY, created);
  return created;
}
