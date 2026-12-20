import { router } from 'expo-router';
import { AlarmScreen } from '@/screens/AlarmScreen';
import { useSession } from '@/session';

export default function Alarm() {
  const { userId, profile, setLastReport, refreshHistory } = useSession();
  return (
    <AlarmScreen
      userId={userId}
      profile={profile}
      onDone={(report) => {
        setLastReport(report);
        refreshHistory();
        router.replace('/report');
      }}
      onExit={() => router.replace('/')}
    />
  );
}
