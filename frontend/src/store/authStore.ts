import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { User, Workspace } from '../types';

interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  user: User | null;
  activeWorkspaceId: string | null;
  workspaces: Workspace[];
  setSession: (payload: {
    accessToken: string;
    refreshToken: string;
    user: User;
    defaultWorkspaceId?: string | null;
  }) => void;
  setTokens: (accessToken: string, refreshToken: string) => void;
  setUser: (user: User) => void;
  setWorkspaces: (workspaces: Workspace[]) => void;
  setActiveWorkspaceId: (id: string) => void;
  clearSession: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      accessToken: null,
      refreshToken: null,
      user: null,
      activeWorkspaceId: null,
      workspaces: [],
      setSession: ({ accessToken, refreshToken, user, defaultWorkspaceId }) =>
        set((state) => ({
          accessToken,
          refreshToken,
          user,
          activeWorkspaceId: defaultWorkspaceId ?? state.activeWorkspaceId,
        })),
      setTokens: (accessToken, refreshToken) => set({ accessToken, refreshToken }),
      setUser: (user) => set({ user }),
      setWorkspaces: (workspaces) =>
        set((state) => {
          const validCurrent = workspaces.some((w) => w.id === state.activeWorkspaceId);
          return {
            workspaces,
            activeWorkspaceId: validCurrent
              ? state.activeWorkspaceId
              : (workspaces[0]?.id ?? null),
          };
        }),
      setActiveWorkspaceId: (id) => set({ activeWorkspaceId: id }),
      clearSession: () =>
        set({
          accessToken: null,
          refreshToken: null,
          user: null,
          activeWorkspaceId: null,
          workspaces: [],
        }),
    }),
    {
      name: 'relayflow-auth',
    },
  ),
);
