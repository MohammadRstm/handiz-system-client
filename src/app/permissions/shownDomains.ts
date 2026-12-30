import { P, type PermissionCode } from "./codes";
import type { Domain } from "./permissions";

/**
 * The businesses this demo shows. Execution stays in the API and in this code, but the client offers no way into it
 * (14 Dec 2026): no home screen card, sidebar, search, link or page. The tests show both (src/test/setup.ts), so
 * Execution's own tests keep running.
 */
export const SHOWN_DOMAINS: readonly Domain[] = ["design"];

/**
 * Permissions this demo treats as nobody's, so what they open isn't shown, and doesn't name when it lists permissions.
 * The BOA (27 Dec 2026): no tab on Design projects and no way to its rows. It stays in the API and in this code, and its
 * own tests keep running, as Execution's do.
 */
export const HIDDEN_PERMISSIONS: readonly PermissionCode[] = [P.BOA_MANAGE];

/** The permissions of a list that this demo shows. */
export const shownPermissions = <T extends { code: string }>(list: T[]): T[] =>
    list.filter((p) => !(HIDDEN_PERMISSIONS as readonly string[]).includes(p.code));
