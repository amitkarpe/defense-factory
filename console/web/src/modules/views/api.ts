import type { PageModule } from '../../kernel/module.ts';
import { SavedViewsTools } from './Tools.tsx';

/** Compose at the module registry; this module never imports another module's internals. */
export function withSavedViews(module: PageModule): PageModule {
  return { ...module, pages: module.pages.map((page) => ({ ...page, Tools: SavedViewsTools })) };
}
