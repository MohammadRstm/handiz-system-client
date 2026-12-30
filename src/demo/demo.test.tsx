import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { tokenStore } from "@/api/tokenStore";
import { SessionProvider } from "@/app/session/SessionProvider";
import { server } from "@/test/server";
import ProjectRegionsPanel from "@/domains/website/analytics/ProjectRegionsPanel";
import type { WebsiteAnalytics } from "@/domains/website/analytics/analyticsApi";
import DemoGate from "./DemoGate";
import DemoReset from "./DemoReset";
import Presentation from "./presentation/Presentation";
import SampleData from "./SampleData";
import { useDemo } from "./useDemo";

// The public demo server's parts of the client: off everywhere the API has no /api/demo (the test server's default).

function wrap(children: ReactNode) {
    return render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
            <MemoryRouter initialEntries={["/login"]}>
                <SessionProvider>{children}</SessionProvider>
            </MemoryRouter>
        </QueryClientProvider>,
    );
}

function Probe() {
    return <p>{useDemo() ? "on the demo" : "not the demo"}</p>;
}

const onTheDemo = (access = true) => server.use(http.get("/api/demo", () => HttpResponse.json({ enabled: true, access })));

describe("the demo server's parts", () => {
    beforeEach(() => {
        tokenStore.set(null);
        localStorage.clear();
        sessionStorage.clear();
        server.use(http.post("/api/auth/refresh", () =>
            HttpResponse.json({ type: "authentication", code: "refresh_token_invalid", message: "No session." }, { status: 401 })));
    });

    it("knows it is not the demo when the API has no demo address", async () => {
        wrap(<Probe />);
        expect(await screen.findByText("not the demo")).toBeInTheDocument();
    });

    it("knows it is the demo when the API says so", async () => {
        onTheDemo();
        wrap(<Probe />);
        expect(await screen.findByText("on the demo")).toBeInTheDocument();
    });

    it("says a page's data is made up on the demo, and nowhere else", async () => {
        const off = wrap(<><SampleData /><Probe /></>);
        expect(await screen.findByText("not the demo")).toBeInTheDocument();
        expect(screen.queryByText("Sample data")).not.toBeInTheDocument();
        off.unmount();

        onTheDemo();
        wrap(<SampleData />);
        expect(await screen.findByText("Sample data")).toBeInTheDocument();
    });

    it("plays the lead's own presentation on the demo", async () => {
        onTheDemo();
        server.use(http.get("/api/demo/presentation", () => HttpResponse.json({
            steps: [{ chapter: "Welcome", title: "One system for the whole practice", body: "Everyone signs in to the same system.",
                persona: { kind: "staff", id: 1 }, path: "/company", settle: 0 }],
        })));
        // already signed in as the step's person and paused, so the step only opens its page
        sessionStorage.setItem("demo-presentation", JSON.stringify({ index: 0, playing: false, persona: "staff:1" }));
        wrap(<Presentation />);

        expect(await screen.findByText("One system for the whole practice")).toBeInTheDocument();
        expect(screen.getByText("Welcome · 1 / 1")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Play" })).toBeInTheDocument();
    });

    it("never asks for a presentation off the demo", async () => {
        // an unanswered /api/demo/presentation would fail the test
        sessionStorage.setItem("demo-presentation", JSON.stringify({ index: 0, playing: true, persona: null }));
        wrap(<><Presentation /><Probe /></>);
        expect(await screen.findByText("not the demo")).toBeInTheDocument();
        expect(screen.queryByText(/ · 1 \//)).not.toBeInTheDocument();
    });
});

describe("projects by region", () => {
    const report = (projectRegions?: unknown) => ({ projectRegions }) as unknown as WebsiteAnalytics;

    it("shows each region's favourite project and the views by region", () => {
        render(<ProjectRegionsPanel data={report({
            regions: ["Lebanon", "Gulf"],
            rows: [
                { title: "Villa Kadmous", path: "/projects/villa-kadmous", views: [120, 30], total: 150 },
                { title: "Sky Tower", path: "/projects/sky-tower", views: [40, 90], total: 130 },
            ],
        })} />);

        expect(screen.getByText("Projects by region")).toBeInTheDocument();
        expect(screen.getByRole("columnheader", { name: "Gulf" })).toBeInTheDocument();
        // Lebanon's favourite is Villa Kadmous, the Gulf's is Sky Tower: each once among the leaders, once in the table
        expect(screen.getAllByText("Villa Kadmous")).toHaveLength(2);
        expect(screen.getAllByText("Sky Tower")).toHaveLength(2);
        // each region's favourite takes 75% of its project views
        expect(screen.getAllByText("75.0%")).toHaveLength(2);
    });

    it("isn't shown when the report has no regions (Google's own answers)", () => {
        const { container } = render(<ProjectRegionsPanel data={report()} />);
        expect(container).toBeEmptyDOMElement();
    });
});

describe("the demo's access code", () => {
    beforeEach(() => {
        tokenStore.set(null);
        server.use(
            http.post("/api/auth/refresh", () =>
                HttpResponse.json({ type: "authentication", code: "demo_access_required", message: "Enter the demo's access code first." }, { status: 401 })),
            http.get("/api/company/branding", () => HttpResponse.json({ name: "Studio", hasLogo: false, logoFileId: null, supportWhatsApp: "" })),
        );
    });

    it("stands in for the app until the right code is entered", async () => {
        let access = false;
        server.use(
            http.get("/api/demo", () => HttpResponse.json({ enabled: true, access })),
            http.post("/api/demo/access", async ({ request }) => {
                const { code } = (await request.json()) as { code: string };
                if (code !== "the-right-code") {
                    return HttpResponse.json({ type: "authentication", code: "demo_access_code_wrong", message: "That isn't the access code." }, { status: 401 });
                }
                access = true;
                return HttpResponse.json({ enabled: true, access: true });
            }),
        );
        const user = userEvent.setup();
        wrap(<DemoGate><p>The app</p></DemoGate>);

        expect(await screen.findByRole("heading", { name: "Enter the access code" })).toBeInTheDocument();
        expect(screen.queryByText("The app")).not.toBeInTheDocument();

        // nothing typed: said next to the field
        await user.click(screen.getByRole("button", { name: "Continue" }));
        expect(await screen.findByText("Type the access code.")).toBeInTheDocument();

        await user.type(screen.getByLabelText(/Access code/), "a-wrong-code");
        await user.click(screen.getByRole("button", { name: "Continue" }));
        expect(await screen.findByText("That isn't the access code.")).toBeInTheDocument();

        await user.clear(screen.getByLabelText(/Access code/));
        await user.type(screen.getByLabelText(/Access code/), "the-right-code");
        await user.click(screen.getByRole("button", { name: "Continue" }));
        expect(await screen.findByText("The app")).toBeInTheDocument();
    });

    it("isn't there off the demo", async () => {
        wrap(<><DemoGate><p>The app</p></DemoGate><Probe /></>);
        expect(await screen.findByText("not the demo")).toBeInTheDocument();
        expect(screen.getByText("The app")).toBeInTheDocument();
    });
});

describe("Reset demo", () => {
    it("says how the reset goes and starts afresh when it is done", async () => {
        let polls = 0;
        server.use(
            http.post("/api/demo/reset", () => HttpResponse.json({ state: "queued", at: null })),
            http.get("/api/demo/reset", () => HttpResponse.json(++polls < 2 ? { state: "running", at: "2026-12-11T01:00:02Z" } : { state: "done", at: "2026-12-11T01:00:40Z" })),
        );
        const onDone = vi.fn();
        const user = userEvent.setup();
        wrap(<DemoReset onDone={onDone} />);

        await user.click(screen.getByRole("button", { name: "Reset demo" }));
        expect(await screen.findByRole("button", { name: "Reset asked for…" })).toBeDisabled();
        expect(screen.getByRole("status")).toHaveTextContent("Everyone is signed out when it's done.");
        expect(await screen.findByRole("button", { name: /Resetting the demo…/ })).toBeDisabled();
        await waitFor(() => expect(onDone).toHaveBeenCalled(), { timeout: 6000 });
    }, 10_000);

    it("says when the reset failed", async () => {
        server.use(
            http.post("/api/demo/reset", () => HttpResponse.json({ state: "queued", at: null })),
            http.get("/api/demo/reset", () => HttpResponse.json({ state: "failed", at: "2026-12-11T01:00:40Z" })),
        );
        const user = userEvent.setup();
        wrap(<DemoReset onDone={vi.fn()} />);

        await user.click(screen.getByRole("button", { name: "Reset demo" }));
        expect(await screen.findByText(/The reset failed/, undefined, { timeout: 4000 })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Reset demo" })).toBeEnabled();
    }, 10_000);
});
