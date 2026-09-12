import vinext from 'vinext';
import { defineConfig } from 'vite';

export default defineConfig(async () => {
  process.env.WRANGLER_WRITE_LOGS ??= 'false';
  process.env.WRANGLER_LOG_PATH ??= '.wrangler/logs';
  process.env.MINIFLARE_REGISTRY_PATH ??= '.wrangler/registry';

  const { cloudflare } = await import('@cloudflare/vite-plugin');

  return {
    // Vite optimises lucide-react inconsistently between the rsc and client
    // graphs, which ends up loading React's context twice. Excluding it keeps
    // one copy and silences "multiple renderers rendering the same context".
    //
    // The cost of that exclude is that dev serves lucide's barrel unbundled,
    // which is one HTTP request per icon in the library rather than per icon
    // used. That is several thousand requests: the browser hits
    // ERR_INSUFFICIENT_RESOURCES, the first render of a page took 38 seconds,
    // and the tab stops painting. Production was never affected, because the
    // build bundles, but the demo runs on the dev server.
    //
    // So the exclude stays, and the icons are imported from their own files in
    // lib/icons.ts instead of through the barrel. Roughly twenty requests.
    optimizeDeps: { exclude: ['lucide-react'] },
    plugins: [
      vinext(),
      cloudflare({
        viteEnvironment: { name: 'rsc', childEnvironments: ['ssr'] },
        config: {
          main: 'vinext/server/fetch-handler',
          compatibility_flags: ['nodejs_compat'],
          /**
           * A BINDING, so server code can read its own static files.
           *
           * A Worker cannot fetch its own origin: the request would be routed
           * straight back into the same Worker. The wall preview in
           * lib/composite.ts needs the room photograph and the artwork as
           * bytes, and fetching them by URL worked perfectly in dev and
           * produced an empty frame on a blank field in production, with no
           * error anywhere, because the fetches simply returned nothing.
           *
           * `env.ASSETS.fetch()` reads them from the asset store directly and
           * never leaves the isolate.
           */
          assets: { binding: 'ASSETS' },
        },
      }),
    ],
  };
});
