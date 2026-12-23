import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

/**
 * Keeps the all-rights-reserved fonts in src/fonts out of every build, including one made on a machine
 * that has them. A check in the code would not be enough, since Vite copies the files either way.
 */
function withoutLocalFonts(): Plugin {
  return {
    name: "without-local-fonts",
    apply: "build",
    enforce: "pre",
    load(id) {
      return id.endsWith("/src/development-fonts.ts") ? "export const DEVELOPMENT_FILES = {};" : null;
    },
    generateBundle(_options, bundle) {
      const fonts = Object.keys(bundle).filter((file) => file.endsWith(".ttf"));
      if (fonts.length > 0) this.error(`These fonts must not be published: ${fonts.join(", ")}`);
    },
  };
}

export default defineConfig({
  plugins: [react(), withoutLocalFonts()],
  server: {
    // The Host header is kept so that the API's same-origin check sees the address the browser used.
    proxy: { "/api": { target: process.env.API_TARGET ?? "http://localhost:3001", changeOrigin: false } },
  },
});
