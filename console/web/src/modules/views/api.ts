import { createElement, Fragment } from 'react';
import type { PageModule } from '../../kernel/module.ts';
import { SavedViewsTools } from './Tools.tsx';

/** Compose at the module registry; this module never imports another module's internals. */
export function withSavedViews(module: PageModule): PageModule {
  return {
    ...module,
    pages: module.pages.map((page) => {
      // A page's own tools stay beside the saved views. They were replaced before, so the Audit page's
      // "Import memory" never showed (found by the lab run of #336).
      const own = 'Tools' in page ? page.Tools : undefined;
      return {
        ...page,
        Tools: ({ kit }) =>
          createElement(
            Fragment,
            null,
            createElement(SavedViewsTools, { kit }),
            own ? createElement(own, { kit }) : null,
          ),
      };
    }),
  };
}
