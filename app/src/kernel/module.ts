// What a page module is. Add a feature = add a folder with one of these, and one line in modules/index.ts.
import type { ComponentType, ReactNode } from 'react';
import type { NavigateFunction } from 'react-router';

export interface NavItem { label: string; to: string; icon: ComponentType<{ className?: string }>; section: 'main' | 'features'; testid?: string }
export interface Command { id: string; label: string; group: string; icon?: ComponentType<{ className?: string }>; keywords?: string; run: (ctx: CommandContext) => void }
export interface CommandContext { navigate: NavigateFunction; toggleTheme: () => void; actAs: (name: string) => void }

export interface AppModule {
  id: string;
  /** Entries in the side menu. */
  nav?: NavItem[];
  /** Pages: a path and its element. */
  routes?: { path: string; element: ReactNode }[];
  /** Refine resources this module reads or writes. */
  resources?: string[];
  /** Commands for the palette. Later the same list becomes the agent's frontend tools (CopilotKit). */
  commands?: Command[];
}
