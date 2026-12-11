import { createContext, useContext } from 'react';
import type { Profile } from '../shared/model';
import type { Config, NodeCard, Stats } from './api';
export type AppState = {
  profile: Profile | null;
  catalog: NodeCard[];
  stats: Stats | null;
  config: Config | null;
  loading: boolean;
  error: string;
  refresh: () => void;
  setProfile: (profile: Profile | null) => void;
  requireLearner: () => Promise<Profile | null>;
  theme: 'light' | 'dark' | 'system';
  setTheme: (v: 'light' | 'dark' | 'system') => void;
  toast: (message: string) => void;
};
export const AppContext = createContext<AppState | null>(null);
export const useApp = () => useContext(AppContext)!;
