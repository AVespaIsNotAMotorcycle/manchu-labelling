/**
 * The fonts in `client/src/fonts/`, offered in development only. They are all rights reserved, so the
 * build replaces this whole module with an empty list (see vite.config.ts). Nothing else may import from
 * that folder.
 */
export const DEVELOPMENT_FILES: Record<string, string> = import.meta.glob<string>("./fonts/*.ttf", {
  eager: true,
  query: "?url",
  import: "default",
});
