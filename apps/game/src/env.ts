/**
 * What the build knows about where it runs. Vite fills `import.meta.env`: BASE_URL
 * is the path the game is served under ('/' in development, set with BASE_PATH at
 * build time), DEV is true only in `pnpm dev`. Outside Vite neither exists.
 */
interface BuildEnv {
  readonly BASE_URL?: string;
  readonly DEV?: boolean;
}

declare global {
  interface ImportMeta {
    readonly env?: BuildEnv;
  }
}

/** The served path, ending in '/': prefix every file the game fetches with it. */
export const BASE_URL: string = import.meta.env?.BASE_URL ?? '/';

/**
 * Testing tools (the dev hooks, the time and rain keys, the URL switches): `pnpm dev` only. A
 * published build has none of them, not even with ?debug=1 (.gs42 rules/03-security.md; owner,
 * 21/12). The test runners drive the dev server.
 */
export const DEV_TOOLS: boolean = import.meta.env?.DEV ?? false;

/**
 * The campaign is still being tested (owner, 21/12): the first public alpha ships free play
 * only, with the campaign shown as coming. Open in development only.
 */
export const CAMPAIGN_OPEN: boolean = DEV_TOOLS;

/** Must match the root package.json's "version". */
export const VERSION = '0.1.0-alpha';
