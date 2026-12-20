import { Redirect, router } from 'expo-router';
import { ReportScreen } from '@/screens/ReportScreen';
import { useSession } from '@/session';

export default function ReportRoute() {
  const { lastReport, profile } = useSession();
  if (!lastReport) return <Redirect href="/" />;
  return <ReportScreen report={lastReport} name={profile.name} onHome={() => router.replace('/')} />;
}
