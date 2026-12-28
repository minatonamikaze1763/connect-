# NDC Connect frontend

Framework-free HTML, CSS and native ES modules for Cloudflare Pages. This branch is a development milestone. The workspace supports existing-account sign-in, organization switching and business details, read-only service credit balances, and a tenant-scoped contact list.

## Local checks

Use Node 24 for verification and serve the root over HTTP.

```sh
python -m http.server 3100 --bind 127.0.0.1
find app auth components services styles -name '*.js' -print0 | xargs -0 -n 1 node --check
node --test tests/static.test.mjs
```

The static workspace defaults to the canonical NDC API URL in `services/api-client.js`. During browser development use intercepted requests or an explicitly isolated staging origin and corresponding CSP. The Cloudflare Pages `_headers` are applied by Pages. Python's development server does not interpret them.

## Release configuration

The proposed Pages project is `ndcconnect`, custom domain `connect.nextdimensioncustoms.in`, output repository root and no build command. Review automatic Pages Git integration before pushing. Keep commercial launch disabled until the backend and applicable product policies pass staging review. The account recovery and legal pages currently show availability or publication status. See the backend's `ndcconnect/DEVELOPMENT_PROGRESS.md` for outstanding gates.

The optional browser test uses local Chromium and `playwright-core`. With the static HTTP server running, set `CONNECT_PLAYWRIGHT_MODULE` to your installed Playwright module path and run `node tests/browser-smoke.cjs`. Set `CONNECT_AXE_SCRIPT` to your local axe-core browser script for automated WCAG checks. The browser test intercepts calls to the NDC API.
