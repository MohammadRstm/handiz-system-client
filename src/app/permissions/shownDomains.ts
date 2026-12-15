import type { Domain } from "./permissions";

/**
 * The businesses this demo shows. Execution stays in the API and in this code, but the client offers no way into it
 * (14 Dec 2026): no home screen card, sidebar, search, link or page. The tests show both (src/test/setup.ts), so
 * Execution's own tests keep running.
 */
export const SHOWN_DOMAINS: readonly Domain[] = ["design"];
