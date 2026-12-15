import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { errorMessage } from "@/api/errors";
import { anonymous } from "@/api/http";
import type { AuthResponse } from "@/api/types";
import { DOMAINS } from "@/app/permissions/permissions";
import { SHOWN_DOMAINS } from "@/app/permissions/shownDomains";
import { useSession } from "@/app/session/useSession";
import { FieldError } from "@/shared/components/Forms/Field";
import Modal from "@/shared/components/Overlays/Modal";
import Icon from "@/shared/icons/Icon";
import type { IconName } from "@/shared/icons/icons";

/*
 * Development and the demo server only: signs in as any account that can sign in, without its password, through the API's
 * development sign-in (which exists only when the API runs in its Development environment or as the demo server, behind
 * its access code). The sign-in page loads this file in the Vite dev server (DevAccountPicker in app/routing/pages.ts)
 * and on the demo server (DemoAccountPicker); anywhere else it is never loaded. Its endpoints are left out of the API's
 * OpenAPI document, so their shapes are written here.
 */

type DevAccount = { kind: "staff" | "client"; id: number; name: string; email: string; detail: string | null };
type DevAccounts = { groups: { label: string; accounts: DevAccount[] }[] };

const keyOf = (account: Pick<DevAccount, "kind" | "id">) => `${account.kind}:${account.id}`;

/** The icon of a role, from the words of its group's label ("Design admins", "Clients (portal)"). */
function iconOf(label: string): IconName {
    const words = label.toLowerCase();
    if (words.includes("super")) return "shield";
    if (words.includes("design")) return "palette";
    if (words.includes("execution")) return "building";
    if (words.includes("social")) return "megaphone";
    if (words.includes("website")) return "home";
    return "user";
}

/** On the demo server it says so, and holds the demo's own buttons (Reset demo) under the picker. */
export default function DevAccountPicker({ demo = false, children }: { demo?: boolean; children?: ReactNode }) {
    const { adopt } = useSession();
    const navigate = useNavigate();
    const accounts = useQuery({
        queryKey: ["dev", "accounts"],
        queryFn: () => anonymous<DevAccounts>("get", "/dev/accounts"),
        retry: false,
        staleTime: Infinity,
    });
    const [open, setOpen] = useState(false);
    const [signingIn, setSigningIn] = useState<string>();
    const [error, setError] = useState<string>();

    // one account for each role: the first of each group, leaving out the roles of a business the demo hides
    const hidden = DOMAINS.filter((d) => !SHOWN_DOMAINS.includes(d));
    const roles = (accounts.data?.groups ?? [])
        .filter((g) => !hidden.some((d) => g.label.toLowerCase().startsWith(d)))
        .flatMap((g) => (g.accounts[0] ? [{ label: g.label, account: g.accounts[0] }] : []));

    async function signIn(account: DevAccount) {
        setSigningIn(keyOf(account));
        setError(undefined);
        try {
            if (account.kind === "client") {
                await anonymous("post", "/dev/portal-sign-in", { accountId: account.id });
                // the portal restores its session from the cookie just set
                window.location.assign("/portal");
                return;
            }
            adopt(await anonymous<AuthResponse>("post", "/dev/sign-in", { userId: account.id }));
            navigate("/", { replace: true });
        } catch (failure) {
            setError(errorMessage(failure));
            setSigningIn(undefined);
        }
    }

    return (
        <div className="stack" style={{ gap: 8, padding: 12, border: "1px dashed var(--line)", borderRadius: 10 }}>
            <div className="label">{demo ? "Sign in as anyone in the demo" : "Development only: sign in as"}</div>
            {accounts.isError ? (
                <p className="hint">{demo ? "The accounts didn't load. Try again in a moment." : "The accounts didn't load. The API has to run in its Development environment."}</p>
            ) : (
                <button type="button" className="btn btn-ghost" disabled={!accounts.data} onClick={() => setOpen(true)}>
                    {accounts.data ? "Sign in as…" : "Loading accounts…"}
                </button>
            )}
            {children}

            {open && (
                <Modal title="Sign in as" sub="One account for each role. Pick one to see the system as they do." size="lg"
                    onClose={signingIn ? undefined : () => setOpen(false)}>
                    <div className="launch-grid">
                        {roles.map(({ label, account }) => (
                            <button key={label} type="button" className="launch-tile" disabled={!!signingIn}
                                onClick={() => void signIn(account)}>
                                <span className="launch-ic"><Icon name={iconOf(label)} /></span>
                                <span className="launch-body">
                                    <span className="launch-name">{label}</span>
                                    <span className="launch-sub">
                                        {signingIn === keyOf(account) ? "Signing in…" : `${account.name} · ${account.detail ?? account.email}`}
                                    </span>
                                </span>
                            </button>
                        ))}
                    </div>
                    <FieldError message={error} />
                </Modal>
            )}
        </div>
    );
}
