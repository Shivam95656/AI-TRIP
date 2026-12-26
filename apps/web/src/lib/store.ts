import { create } from "zustand";
import { persist } from "zustand/middleware";
interface UIStore {
  theme: "light" | "dark";
  toggleTheme: () => void;
  recent: string[];
  viewDestination: (id: string) => void;
  interests: string[];
  setInterests: (s: string[]) => void;
}
export const useUI = create<UIStore>()(
  persist(
    (set) => ({
      theme: "light",
      toggleTheme: () =>
        set((s) => ({ theme: s.theme === "light" ? "dark" : "light" })),
      recent: [],
      viewDestination: (id) =>
        set((s) => ({
          recent: [id, ...s.recent.filter((x) => x !== id)].slice(0, 6),
        })),
      interests: [],
      setInterests: (interests) => set({ interests }),
    }),
    {
      name: "tripai-ui",
      partialize: (s) => ({
        theme: s.theme,
        recent: s.recent,
        interests: s.interests,
      }),
    },
  ),
);
