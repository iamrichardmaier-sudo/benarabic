import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
import { mcpPlugin } from "@lovable.dev/mcp-js/stacks/supabase/vite";
import { VitePWA } from "vite-plugin-pwa";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [
    react(),
    mcpPlugin(),
    mode === "development" && componentTagger(),
    VitePWA({
      registerType: "autoUpdate",
      // The manifest is public/manifest.webmanifest (name "Wazn", the brand's
      // orange, icons), linked from index.html. A generated one here used to
      // overwrite it at build time, so the installed app was called
      // "Arabic Flashcards" with a white title bar.
      manifest: false,
      workbox: {
        // Precache the app shell so a cold start with no network still boots.
        globPatterns: ["**/*.{js,css,html,ico,png,svg,woff,woff2}"],
        // The static SEO pages (roots, verb forms, guides) exist for crawlers
        // and first-time search visitors, not for the installed app. Precaching
        // them would bloat the install for pages a logged-in user never opens.
        globIgnores: [
          "root/**", "form/**", "roots/**", "forms/**", "guide/**",
          "word/**", "words/**", "dict/**", "404.html",
          "**/sitemap*.xml", "seo-manifest.json", "indexnow-pending.json",
          // The PDF-to-audio tool: a PDF reader, a voice model runtime and an
          // MP3 encoder, together several megabytes. It lives in Settings and
          // most sessions never open it, so it is fetched when it is asked for
          // rather than downloaded by everyone who installs the app.
          "**/assets/pdf-*.js", "**/assets/pdf.worker*", "**/assets/kokoro-*.js",
          "**/assets/lamejs-*.js", "**/assets/ort-*",
        ],
        navigateFallback: "index.html",
        // The bundle ships a ~1MB chunk; the default 2MiB cap would drop it.
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        runtimeCaching: [
          {
            // Card pictures: keep them viewable offline once seen.
            urlPattern: ({ url }) => url.hostname.endsWith("pexels.com"),
            handler: "CacheFirst",
            options: {
              cacheName: "card-images",
              expiration: { maxEntries: 600, maxAgeSeconds: 60 * 60 * 24 * 90 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: ({ url }) =>
              url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com",
            handler: "CacheFirst",
            options: {
              cacheName: "google-fonts",
              expiration: { maxEntries: 80, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // Unlike chapter text, the audio index grows over time as more
            // books get narration -- always check the network first so a
            // browser that cached an earlier (e.g. Gospels-only) version
            // picks up newly-added books instead of being stuck on it for
            // up to a year. Must come before the /bible/ rule below, since
            // workbox uses the first matching route.
            urlPattern: ({ url }) => url.pathname.endsWith("/bible/audio-index.json"),
            handler: "NetworkFirst",
            options: {
              cacheName: "bible-audio-index",
              expiration: { maxEntries: 1, maxAgeSeconds: 60 * 60 * 24 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // The app's dictionary (/dict/, written by scripts/seo): the
            // search index and the entries opened so far work offline, and a
            // rebuilt dictionary is picked up on the next visit.
            urlPattern: ({ url }) => url.pathname.startsWith("/dict/"),
            handler: "StaleWhileRevalidate",
            options: {
              cacheName: "dictionary",
              expiration: { maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 90 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // Book of Mormon chapters, same reasoning as the Bible below: the
            // text never changes, and 239 chapters would bloat the install if
            // they were precached instead.
            urlPattern: ({ url }) => url.pathname.includes("/bom/"),
            handler: "CacheFirst",
            options: {
              cacheName: "bom-text",
              expiration: { maxEntries: 260, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // Bible chapter text never changes — cache each chapter the first
            // time it's read so flipping back to it (or reading offline) is instant.
            urlPattern: ({ url }) => url.pathname.includes("/bible/"),
            handler: "CacheFirst",
            options: {
              cacheName: "bible-text",
              expiration: { maxEntries: 1300, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
        // Supabase reads and writes must never be served from cache — stale
        // decks and silently-swallowed writes are worse than a clean failure
        // that the pending-changes queue already knows how to handle.
        navigateFallbackDenylist: [
          /^\/functions\//, /^\/rest\//, /^\/auth\//,
          // The static reference pages are real files on the server. Without
          // this, an installed app would answer them with its own shell and
          // show "page not found" instead of the dictionary entry.
          /^\/(word|words|root|roots|form|forms|guide|dict)(\/|$)/,
          // The Google TV app download: a file, not a page.
          /^\/(tvapp|downloads)(\/|$)/,
        ],
      },
    }),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
