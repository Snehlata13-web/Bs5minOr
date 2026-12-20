import * as Notifications from 'expo-notifications';
import { AndroidImportance, AndroidNotificationVisibility } from 'expo-notifications';
import { Platform } from 'react-native';

const CHANNEL_ID = 'bs5-alarm';
const ALARM_SOUND = 'ring.wav';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function scheduleDailyAlarm(wakeTime: string, callerLabel: string): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const permission = await Notifications.requestPermissionsAsync();
  if (!permission.granted) return false;

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Bs5MinuteOr alarm',
      importance: AndroidImportance.MAX,
      sound: ALARM_SOUND,
      vibrationPattern: [0, 600, 300, 600, 300, 600],
      lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
      bypassDnd: true,
    });
  }

  await Notifications.cancelAllScheduledNotificationsAsync();
  const [hour, minute] = wakeTime.split(':').map(Number);
  await Notifications.scheduleNotificationAsync({
    content: {
      title: `📞 ${callerLabel} is calling…`,
      body: 'Just 5 more minutes? Tap to answer 👀',
      sound: ALARM_SOUND,
      data: { alarm: true },
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute, channelId: CHANNEL_ID },
  });
  return true;
}

export function onAlarmOpened(openAlarm: () => void): () => void {
  if (Platform.OS === 'web') return () => {};
  Notifications.getLastNotificationResponseAsync().then((response) => {
    if (response?.notification.request.content.data?.alarm) openAlarm();
  });
  const tapped = Notifications.addNotificationResponseReceivedListener(openAlarm);
  const received = Notifications.addNotificationReceivedListener(openAlarm);
  return () => {
    tapped.remove();
    received.remove();
  };
}

export async function cancelAlarm(): Promise<void> {
  if (Platform.OS === 'web') return;
  await Notifications.cancelAllScheduledNotificationsAsync();
}

/** Clears the alarm notification, which also stops its sound on Android, once the call has connected. */
export function dismissAlarmNotification(): void {
  if (Platform.OS === 'web') return;
  Notifications.dismissAllNotificationsAsync().catch(() => {});
}
