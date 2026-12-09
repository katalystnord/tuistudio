// Theme state management

import { create } from 'zustand';
import { THEMES, type AnsiColors, type ThemeName } from '../core/theme';

type ColorMode = 'ansi16' | 'ansi256' | 'trueColor';

interface ThemeState {
  // Theme
  darkMode: boolean;
  colorMode: ColorMode;
  currentTheme: ThemeName;

  // ANSI colors
  ansiColors: AnsiColors;

  // Actions
  toggleDarkMode: () => void;
  setColorMode: (mode: ColorMode) => void;
  setTheme: (theme: ThemeName) => void;
  setAnsiColor: (color: keyof AnsiColors, value: string) => void;
  resetColors: () => void;
}

// Terminal color themes: the table lives in core/theme.ts, free of React.
export { THEMES };

export const THEME_NAMES: { value: ThemeName; label: string }[] = [
  { value: 'default', label: 'Default' },
  { value: 'solarized-dark', label: 'Solarized Dark' },
  { value: 'solarized-light', label: 'Solarized Light' },
  { value: 'dracula', label: 'Dracula' },
  { value: 'nord', label: 'Nord' },
  { value: 'monokai', label: 'Monokai' },
  { value: 'gruvbox', label: 'Gruvbox' },
  { value: 'tokyo-night', label: 'Tokyo Night' },
  { value: 'nightfox', label: 'Nightfox' },
  { value: 'sonokai', label: 'Sonokai' },
];

const savedDarkMode =
  typeof window !== 'undefined' ? localStorage.getItem('settings-dark-mode') !== 'false' : true;

export const useThemeStore = create<ThemeState>((set) => ({
  // Initial state
  darkMode: savedDarkMode,
  colorMode: 'ansi16',
  currentTheme: 'dracula',
  ansiColors: { ...THEMES.dracula },

  // Toggle dark mode
  toggleDarkMode: () => {
    set((state) => {
      const newDarkMode = !state.darkMode;
      localStorage.setItem('settings-dark-mode', String(newDarkMode));

      if (newDarkMode) {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }

      return { darkMode: newDarkMode };
    });
  },

  // Set color mode
  setColorMode: (mode) => {
    set({ colorMode: mode });
  },

  // Set theme
  setTheme: (theme) => {
    set({ currentTheme: theme, ansiColors: { ...THEMES[theme] } });
  },

  // Set ANSI color
  setAnsiColor: (color, value) => {
    set((state) => ({
      ansiColors: {
        ...state.ansiColors,
        [color]: value,
      },
    }));
  },

  // Reset colors
  resetColors: () => {
    set((state) => ({ ansiColors: { ...THEMES[state.currentTheme] } }));
  },
}));

// Apply saved dark/light mode on load
if (typeof window !== 'undefined') {
  if (savedDarkMode) {
    document.documentElement.classList.add('dark');
  } else {
    document.documentElement.classList.remove('dark');
  }
}
