import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { fetchHistory, Profile, Report } from './api';
import { DEFAULT_PROFILE, loadProfile, loadUserId, saveProfile } from './storage';

type Session = {
  ready: boolean;
  userId: string;
  profile: Profile;
  updateProfile: (profile: Profile) => void;
  mornings: Report[];
  refreshHistory: () => void;
  lastReport: Report | null;
  setLastReport: (report: Report) => void;
};

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [userId, setUserId] = useState('');
  const [profile, setProfile] = useState<Profile>(DEFAULT_PROFILE);
  const [mornings, setMornings] = useState<Report[]>([]);
  const [lastReport, setLastReport] = useState<Report | null>(null);

  const loadHistory = useCallback((id: string) => {
    fetchHistory(id).then((result) => setMornings(result.mornings)).catch(() => {});
  }, []);

  useEffect(() => {
    Promise.all([loadProfile(), loadUserId()]).then(([savedProfile, id]) => {
      setProfile(savedProfile);
      setUserId(id);
      setReady(true);
      loadHistory(id);
    });
  }, [loadHistory]);

  const updateProfile = useCallback((next: Profile) => {
    setProfile(next);
    saveProfile(next);
  }, []);

  const refreshHistory = useCallback(() => loadHistory(userId), [loadHistory, userId]);

  return (
    <SessionContext.Provider
      value={{ ready, userId, profile, updateProfile, mornings, refreshHistory, lastReport, setLastReport }}
    >
      {children}
    </SessionContext.Provider>
  );
}

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession must be used inside SessionProvider');
  return session;
}
