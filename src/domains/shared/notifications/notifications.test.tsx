import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe as group, expect, it, vi } from "vitest";
import { permissionsOf } from "@/app/permissions/permissions";
import { notificationHandlers, notifications, note } from "@/test/fixtures/notifications";
import { salaryHandlers } from "@/test/fixtures/salaries";
import { live } from "@/test/liveHub";
import { personas } from "@/test/personas";
import { renderApp } from "@/test/renderApp";
import { describe, type Reader } from "./notificationWords";
import { openable } from "./useNotificationLinks";

const rana = personas.superAdmin;
const admin: Reader = { userId: 2, isAdmin: true, logsWork: false, domain: "design" };
const designer: Reader = { userId: 4, isAdmin: false, logsWork: true, domain: "design" };
const byKind = (kind: string) => notifications.rana.items.find((n) => n.kind === kind)!;
const project = { id: 5, title: "Studio Nour brand space", domain: "design", icon: null, tint: null };
const nadia = { id: 2, name: "Nadia Karam", photoFileId: null };

beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-30T09:00:00Z"));
});
afterEach(() => vi.useRealTimers());

group("A notification's words", () => {
    it("say what happened and link to it, from what the API keeps", () => {
        expect(describe(byKind("labour_week_submitted"), admin)).toMatchObject({ text: "Karim Jaber updated a labour report for Achrafieh Towers lobby", sub: "Week of Sep 21", route: "/execution/projects/7" });
        expect(describe(byKind("hours_short"), admin)).toMatchObject({ text: "7 employees finished August 2026 short of their hours", sub: "Elie 147h · Lina 147h · Maya 147h", route: "/company/salaries?month=2026-08" });
        const missed = { day: "2026-09-29", count: 2, people: [{ id: 4, name: "Sarah Haddad", loggedMinutes: 180, requiredMinutes: 420 }, { id: 6, name: "Elie Khoury", loggedMinutes: 60, requiredMinutes: 420 }] };
        expect(describe(note("hours_missed_list", missed), admin))
            .toMatchObject({ text: "2 employees logged less than their working day on Sep 29", sub: "Sarah 3h of 7h · Elie 1h of 7h", route: "/design/people" });
        expect(describe(byKind("invoice_overdue"), admin)).toMatchObject({ text: "ID-2026-003 is 10 days overdue", sub: "Villa Mounir interiors", route: "/design/projects/2?invoice=3" });
        expect(describe(note("work_digest", { minutes: 150, latestName: "Sarah Haddad", projectTitle: "Villa Mounir interiors" }, { count: 3 }), admin))
            .toMatchObject({ text: "Today's work: 3 entries logged · 2h 30m", sub: "Latest: Sarah Haddad on Villa Mounir interiors", route: "/design/activity" });
    });

    it("tell whoever sees the money when a project nears zero profit, and open a stopped change to decide it", () => {
        const stopped = note("change_blocked", { projectTitle: project.title, kind: "expense" }, { actor: nadia, project, subjectType: "blocked_change", subjectId: 9 });
        expect(describe(stopped, admin)).toMatchObject({
            text: "A change on Studio Nour brand space was stopped at zero profit", sub: "An expense by Nadia Karam · force it or dismiss it", route: "/design/projects/5?blocked=9",
        });
        const site = { ...project, id: 7, title: "Achrafieh Towers lobby", domain: "execution" };
        const agreeing = note("change_blocked", { projectTitle: site.title, kind: "boq_agree" }, { actor: nadia, project: site, subjectType: "blocked_change", subjectId: 9 });
        expect(describe(agreeing, admin)).toMatchObject({ sub: "Agreeing a BOQ or VO by Nadia Karam · force it or dismiss it", route: "/execution/projects/7?blocked=9" });
        // a held pay change, for the super admins: whose pay, the hardest-hit project and how many more, never an amount
        const held = note("pay_change_held", { personName: "Yara Mansour", effectiveFrom: "2026-06-15", projectTitle: project.title, projectCount: 2 },
            { actor: nadia, project, subjectType: "blocked_change", subjectId: 11 });
        expect(describe(held, admin)).toMatchObject({
            text: "Yara Mansour's pay change was held at zero profit",
            sub: "It would take Studio Nour brand space and 1 more to zero profit or below · asked by Nadia Karam · force it or dismiss it",
            route: "/design/projects/5?blocked=11",
        });
        const withdrawing = note("change_blocked", { projectTitle: site.title, kind: "boq_withdraw" }, { actor: nadia, project: site, subjectType: "blocked_change", subjectId: 9 });
        expect(describe(withdrawing, admin).sub).toBe("Withdrawing the agreement of a BOQ or VO by Nadia Karam · force it or dismiss it");
        expect(describe(note("profit_low", { projectTitle: project.title, marginPct: 8 }, { project }), admin))
            .toMatchObject({ text: "Studio Nour brand space is close to zero profit", sub: "8% margin left", route: "/design/projects/5" });
        expect(describe(note("profit_at_zero", { projectTitle: project.title, marginPct: -3 }, { project }), admin).text).toBe("Studio Nour brand space is at zero profit or below");
        // a move left a site's profit off a whole thousand: the suggestion opens the move form with the round-off, and names no amount
        expect(describe(note("pocket_round_off", {}, { project: site, subjectType: "project", subjectId: 7 }), admin)).toMatchObject({
            text: "Achrafieh Towers lobby's profit can be rounded off", sub: "Move what's over its last whole thousand into the pocket money", route: "/execution/projects/7?money=to-pocket&round=1",
        });
    });

    it("speak to the reader: requirements open the project's tab, and those who log work hear about logging", () => {
        const assigned = note("requirement_assigned", { text: "Mood board", deadline: "2026-10-02", projectTitle: project.title }, { actor: nadia, project });
        expect(describe(assigned, designer)).toMatchObject({ text: "Nadia Karam assigned you a requirement on Studio Nour brand space", sub: "Mood board · due Oct 2", route: "/design/projects/5?tab=requirements" });
        expect(describe(assigned, admin).route).toBe("/design/projects/5?tab=requirements");

        const completed = note("project_status_changed", { projectTitle: project.title, change: "complete" }, { actor: nadia, project });
        expect(describe(completed, designer).sub).toBe("It has been removed from your active projects - your logged work is still in My Work");
        expect(describe(completed, admin).sub).toBe("By Nadia Karam");
        expect(describe(completed, { ...designer, logsWork: false }).sub).toBe("By Nadia Karam");
    });

    it("tell people about their own account", () => {
        expect(describe(note("role_changed", { from: "employee", to: "admin", domain: "design", automatic: true }, { actor: nadia }), designer))
            .toMatchObject({ text: "You're now an admin", sub: "After a change to your permissions", route: "/design/profile" });
        expect(describe(note("hours_excused", { month: "2026-09", kind: 1, minutes: null, days: ["2026-09-03", "2026-09-04"], isPaid: false }, { actor: nadia }), designer))
            .toMatchObject({ text: "2 unpaid days off in September 2026", route: "/design/projects" });
        expect(describe(note("hours_excused", { month: "2026-08", kind: 2, minutes: null, days: [], isPaid: true }), designer).text).toBe("August 2026 excused as a whole");
        // employees don't see their pay, so the notice opens nothing
        expect(describe(note("pay_changed", { effectiveFrom: "2026-10-01" }, { actor: nadia }), designer)).toMatchObject({ text: "Your pay changes from Oct 1", route: undefined });
        // a reminder the next morning: logging stays open all month
        expect(describe(note("hours_missed", { day: "2026-09-29", loggedMinutes: 180, requiredMinutes: 420 }), designer))
            .toMatchObject({ text: "You logged 3h of the 7h Sep 29 asked for", sub: "You can still log the rest this month", route: "/design/my-work" });
        // an admin asking them to log their hours opens their Home page
        expect(describe(note("hours_reminder", { senderName: "Nadia Karam", weekStart: "2026-09-28" }), designer))
            .toMatchObject({ text: "Nadia Karam wants you to log your hours for this week now.", sub: "Nothing logged since Sep 28", route: "/design/log-hours" });
        // a general meeting: the employee's Meetings page, an admin's Overview tab, a super admin's company overview tab
        const invited = note("meeting_invited", { authorName: "Nadia Karam", topic: "Studio planning", startsAt: "2026-10-02T08:00:00Z", endsAt: "2026-10-02T09:00:00Z" }, { actor: nadia });
        expect(describe(invited, designer)).toMatchObject({ text: "Nadia Karam invited you to a meeting: Studio planning", route: "/design/meetings" });
        expect(describe(invited, admin).route).toBe("/design/overview?tab=meetings");
        expect(describe(invited, { ...admin, isSuperAdmin: true }).route).toBe("/company/overview?tab=meetings");
        expect(describe(note("meeting_moved", { topic: "Studio planning", startsAt: "2026-10-02T09:00:00Z", endsAt: "2026-10-02T10:00:00Z" }, { actor: nadia }), designer).text)
            .toBe("Nadia Karam moved a meeting: Studio planning");
        expect(describe(note("meeting_cancelled", { topic: "Studio planning", startsAt: "2026-10-02T09:00:00Z", endsAt: "2026-10-02T10:00:00Z" }, { actor: nadia }), designer).text)
            .toBe("Nadia Karam cancelled a meeting: Studio planning");
        // a project meeting's invitees hear of its project, and everyone in a meeting is reminded 10 minutes before it
        const lobby = { id: 7, title: "Achrafieh Towers lobby", domain: "execution", icon: null, tint: null };
        const siteStaff: Reader = { userId: 9, isAdmin: false, logsWork: false, domain: "execution" };
        expect(describe(note("meeting_invited", { authorName: "Nadia Karam", startsAt: "2026-10-02T08:00:00Z", endsAt: "2026-10-02T09:00:00Z" }, { actor: nadia, project }), designer))
            .toMatchObject({ text: "Nadia Karam invited you to a meeting on Studio Nour brand space", route: "/design/meetings" });
        expect(describe(note("meeting_soon", { topic: "Slab inspection", startsAt: "2026-10-02T08:00:00Z", endsAt: "2026-10-02T09:00:00Z" }, { project: lobby }), siteStaff))
            .toMatchObject({ text: "Your meeting on Achrafieh Towers lobby: Slab inspection starts at 11:00 AM", route: "/execution/calendar" });
        expect(describe(note("meeting_soon", { startsAt: "2026-10-02T08:00:00Z", endsAt: "2026-10-02T09:00:00Z" }), designer).text).toBe("Your meeting starts at 11:00 AM");
        expect(describe(note("something_new", {}), designer).text).toBe("Something new");
    });

    it("tell the site's pricing managers a BOQ draft was submitted, and its author that someone changed it", () => {
        const lobby = { id: 7, title: "Achrafieh Towers lobby", domain: "execution", icon: null, tint: null };
        const manager: Reader = { userId: 1, isAdmin: true, logsWork: false, domain: "execution" };
        const submitted = note("boq_submitted", { authorName: "Sarah Haddad", title: "Lobby quantities" }, { project: lobby, subjectType: "boq", subjectId: 51 });
        expect(describe(submitted, manager)).toMatchObject({ text: "Sarah Haddad submitted the draft “Lobby quantities” on Achrafieh Towers lobby", route: "/execution/projects/7?part=boqs&boq=51" });
        // the author's link opens their draft on the BOQs page of their own business
        const edited = note("boq_draft_edited", { editorName: "Rana Test", title: "Lobby quantities", projectId: 7, projectTitle: "Achrafieh Towers lobby" }, { subjectType: "boq", subjectId: 51 });
        expect(describe(edited, designer)).toMatchObject({ text: "Rana Test changed your BOQ draft “Lobby quantities” on Achrafieh Towers lobby", route: "/design/boq-sites/7?boq=51" });
        expect(describe(edited, { ...designer, domain: "execution" })).toMatchObject({ route: "/execution/boq-sites/7?boq=51" });
    });

    it("tell all staff about company holidays, and open them where each reader sees them", () => {
        const sup: Reader = { ...admin, isSuperAdmin: true };
        const added = note("holiday_added", { name: "Christmas", days: ["2026-12-25"], firstDay: "2026-12-25", lastDay: "2026-12-25" }, { actor: nadia, subjectType: "holiday", subjectId: 4 });
        expect(describe(added, designer)).toMatchObject({ text: "Christmas is a company holiday", sub: "Fri, Dec 25 · By Nadia Karam", icon: "sun", route: "/design/calendar?month=2026-12" });
        expect(describe(added, sup).route).toBe("/company/calendar?month=2026-12");
        // an admin has neither a calendar nor the company overview
        expect(describe(added, admin).route).toBeUndefined();
        expect(describe(added, { ...designer, domain: "execution" }).route).toBe("/execution/calendar?month=2026-12");

        const eid = { name: "Eid al-Adha", days: ["2027-05-16", "2027-05-17", "2027-05-18"], firstDay: "2027-05-16", lastDay: "2027-05-18" };
        expect(describe(note("holiday_changed", eid, { actor: nadia }), designer))
            .toMatchObject({ text: "Eid al-Adha changed", sub: "3 days, May 16 to May 18 · By Nadia Karam", route: "/design/calendar?month=2027-05" });
        expect(describe(note("holiday_removed", eid), designer)).toMatchObject({ text: "Eid al-Adha is no longer a company holiday", sub: "3 days, May 16 to May 18" });
        // hours on a holiday wait for approval like hours on a day of time off
        expect(describe(note("time_off_hours", { name: "Sarah Haddad", userId: 4, day: "2026-12-25", holiday: "Christmas" }, { project, subjectType: "blocked_change", subjectId: 12 }), sup).text)
            .toBe("Sarah Haddad logged hours on Christmas, a company holiday, on Studio Nour brand space");
    });

    it("tell super admins, the employee and the department about time off", () => {
        const sup: Reader = { ...admin, isSuperAdmin: true };
        const ask = { name: "Sarah Haddad", firstDay: "2026-10-12", lastDay: "2026-10-16" };
        expect(describe(note("time_off_requested", ask), sup)).toMatchObject({ text: "Sarah Haddad asks for time off from Oct 12 to Oct 16", route: "/company/time-off" });
        expect(describe(note("time_off_undecided", ask), sup)).toMatchObject({ text: "Sarah Haddad's time off from Oct 12 is still undecided", route: "/company/time-off" });
        expect(describe(note("time_off_withdrawn", ask), sup)).toMatchObject({ text: "Sarah Haddad took back their request for time off", route: "/company/time-off" });
        expect(describe(note("time_off_ended", { name: "Sarah Haddad", userId: 4, why: "she moved to Execution" }), sup))
            .toMatchObject({ text: "Sarah Haddad's time off was cut short: she moved to Execution", route: "/company/time-off" });
        // the alerts open the People page on that person, where their sessions can be ended
        expect(describe(note("time_off_online", { name: "Sarah Haddad", userId: 4, lastDay: "2026-10-16" }), sup))
            .toMatchObject({ text: "Sarah Haddad is on time off but is using the app", icon: "alert", route: "/company/overview?tab=people&person=4" });
        // older alerts (about the person) still read as they did
        expect(describe(note("time_off_hours", { name: "Sarah Haddad", userId: 4, lastDay: "2026-10-16" }), sup))
            .toMatchObject({ text: "Sarah Haddad is on time off but tried to log hours", icon: "alert", route: "/company/overview?tab=people&person=4" });
        // hours on a day off wait for approval: they open on the project, to approve or decline
        expect(describe(note("time_off_hours", { name: "Sarah Haddad", userId: 4, day: "2026-10-14" }, { project, subjectType: "blocked_change", subjectId: 12 }), sup))
            .toMatchObject({
                text: "Sarah Haddad logged hours on a day of their time off on Studio Nour brand space",
                sub: "Oct 14: approve them as overtime or as normal hours, or decline them",
                icon: "clock", route: "/design/projects/5?blocked=12",
            });
        const decided = (over: object) => note("time_off_hours_decided", { projectTitle: project.title, day: "2026-10-14", approved: true, asOvertime: false, waiting: false, ...over }, { project });
        expect(describe(decided({ asOvertime: true }), designer)).toMatchObject({
            text: "Your hours on Studio Nour brand space on Oct 14 were approved as overtime", sub: "They're logged now: don't log them again", route: "/design/my-work",
        });
        expect(describe(decided({}), designer).text).toBe("Your hours on Studio Nour brand space on Oct 14 were approved");
        expect(describe(decided({ waiting: true }), designer).sub).toBe("They still wait for another approval before they're logged");
        expect(describe(decided({ approved: false }), designer)).toMatchObject({
            text: "Your hours on Studio Nour brand space on Oct 14 were declined", sub: "They weren't logged: that day is part of your time off", icon: "x",
        });

        expect(describe(note("time_off_approved", { ...ask, isPaid: true }), designer)).toMatchObject({ text: "Your time off from Oct 12 to Oct 16 was approved (paid)", route: "/design/time-off" });
        expect(describe(note("time_off_approved", { ...ask, isPaid: false }), designer).text).toBe("Your time off from Oct 12 to Oct 16 was approved (unpaid)");
        expect(describe(note("time_off_declined", ask), designer)).toMatchObject({ text: "Your time off from Oct 12 to Oct 16 was declined", route: "/design/time-off" });
        expect(describe(note("time_off_rejected", { ...ask, endedOn: "2026-10-14" }), designer)).toMatchObject({ text: "Your time off was taken back from Oct 14", route: "/design/time-off" });
        expect(describe(note("time_off_changed", { ...ask, isPaid: false, previousFirstDay: "2026-10-14", reason: "Off from Monday" }), designer))
            .toMatchObject({ text: "Your time off is now Oct 12 to Oct 16 (unpaid)", sub: "Off from Monday", route: "/design/time-off" });
        expect(describe(note("time_off_expired", ask), designer)).toMatchObject({ text: "Your request for time off from Oct 12 expired undecided", route: "/design/time-off" });

        expect(describe(note("time_off_starts", { name: "Sarah Haddad", userId: 4, lastDay: "2026-10-16" }), admin)).toMatchObject({ text: "Sarah Haddad is off until Oct 16", route: "/design/people/4" });
        expect(describe(note("time_off_back", { name: "Sarah Haddad", userId: 4 }), admin)).toMatchObject({ text: "Sarah Haddad is back at work today", route: "/design/people/4" });
    });

    it("tell who decides about a salary advance, and the person its outcome, without an amount", () => {
        const sup: Reader = { ...admin, isSuperAdmin: true };
        const ask = { name: "Sarah Haddad" };
        const advances = "/company/salaries?view=advances";
        expect(describe(note("salary_advance_requested", ask, { subjectType: "salary_advance", subjectId: 12 }), sup))
            .toMatchObject({ text: "Sarah Haddad asks for a salary advance.", route: `${advances}&advance=12` });
        expect(describe(note("salary_advance_withdrawn", ask, { subjectType: "salary_advance", subjectId: 12 }), sup))
            .toMatchObject({ text: "Sarah Haddad took back their request for a salary advance.", route: `${advances}&advance=12` });
        expect(describe(note("salary_advance_unsettled", ask, { subjectType: "salary_advance", subjectId: 12 }), sup))
            .toMatchObject({ text: "Sarah Haddad left with a salary advance still to pay back.", route: advances });

        expect(describe(note("salary_advance_approved", {}), designer)).toMatchObject({ text: "Your salary advance was approved.", route: "/design/profile" });
        expect(describe(note("salary_advance_declined", {}), designer)).toMatchObject({ text: "Your request for a salary advance was declined.", route: "/design/profile" });
        expect(describe(note("salary_advance_recorded", {}), designer)).toMatchObject({ text: "A salary advance was recorded for you.", route: "/design/profile" });
        // an admin's own page is among their people, a super admin's in the company area
        expect(describe(note("salary_advance_approved", {}), admin).route).toBe("/design/people/2");
        expect(describe(note("salary_advance_approved", {}), sup).route).toBe("/company/profile");
        expect(describe(note("salary_advance_recorded", { amount: 400 }), designer).text).not.toMatch(/\d/);
    });

    it("tell staff what a client wrote in a project's portal, and open its discussion", () => {
        const discussion = "/design/projects/5?tab=portal&part=discussion";
        const payload = { projectTitle: project.title, authorName: "Rania Aoun" };

        expect(describe(note("portal_client_message", payload, { project }), designer))
            .toMatchObject({ text: "Rania Aoun sent a message in Studio Nour brand space's client portal", icon: "chat", route: discussion });
        expect(describe(note("portal_client_message", payload, { project, count: 4 }), designer))
            .toMatchObject({ text: "4 new client messages in Studio Nour brand space", route: discussion });

        expect(describe(note("portal_client_comment", { ...payload, itemTitle: "Mood board" }, { project, subjectType: "item", subjectId: 21 }), designer))
            .toMatchObject({ text: "Rania Aoun commented on Mood board in Studio Nour brand space", icon: "chat", route: `${discussion}&item=21` });
        expect(describe(note("portal_client_comment", { ...payload, itemTitle: "Mood board" }, { project, subjectType: "item", subjectId: 21, count: 3 }), designer).text)
            .toBe("3 new client comments on Mood board in Studio Nour brand space");

        expect(describe(note("portal_mention", payload, { project, subjectType: "comment", subjectId: 21 }), designer))
            .toMatchObject({ text: "Rania Aoun mentioned you in Studio Nour brand space's client portal", icon: "chat", route: `${discussion}&item=21` });
        expect(describe(note("portal_mention", payload, { project, subjectType: "message", subjectId: 77 }), designer).route).toBe(discussion);
    });

    it("tell staff someone commented on a project's file, never what they wrote, and open its comments", () => {
        const payload = { projectTitle: project.title, fileTitle: "Mood board", authorName: "Nadia Karam" };
        const commented = note("project_file_comment", payload, { project, subjectType: "item", subjectId: 21 });

        expect(describe(commented, designer))
            .toMatchObject({ text: "Nadia Karam commented on Mood board in Studio Nour brand space", icon: "chat", route: "/design/projects/5?tab=files&comments=21" });
        expect(describe(commented, admin).route).toBe("/design/projects/5?tab=files&comments=21");
        expect(describe(commented, designer).sub).toBeUndefined();
        expect(describe(note("project_file_comment", payload, { project, subjectType: "item", subjectId: 21, count: 3 }), designer).text)
            .toBe("3 new comments on Mood board in Studio Nour brand space");
    });
});

group("The bell", () => {
    it("shows the newest, and marks them all read", async () => {
        const posted: string[] = [];
        renderApp("/design/overview", rana, ...notificationHandlers(),
            http.post("/api/notifications/read-all", () => { posted.push("all"); return HttpResponse.json({ unread: 0 }); }));
        const bell = await screen.findByRole("button", { name: "Notifications" });
        await waitFor(() => expect(bell.querySelector(".pip")).not.toBeNull());
        await userEvent.click(bell);
        expect(await screen.findByText("Karim Jaber added 1 expense to Mar Mikhael loft renovation")).toBeInTheDocument();
        expect(screen.getByText(/· 30 unread/)).toBeInTheDocument();
        // the panel's two ways on stand out, in the primary colour
        expect(screen.getByRole("button", { name: "Mark all read" })).toHaveClass("btn", "btn-primary", "btn-sm");
        expect(screen.getByRole("button", { name: "See all notifications" })).toHaveClass("btn", "btn-primary", "btn-sm");
        await userEvent.click(screen.getByRole("button", { name: "Mark all read" }));
        await waitFor(() => expect(posted).toEqual(["all"]));
        await waitFor(() => expect(bell.querySelector(".pip")).toBeNull());
    });

    it("marks one read and opens what it is about", async () => {
        const read: string[] = [];
        renderApp("/design/overview", rana, ...notificationHandlers(), ...salaryHandlers,
            http.post("/api/notifications/:id/read", ({ params }) => { read.push(String(params.id)); return HttpResponse.json({ unread: 29 }); }));
        await userEvent.click(await screen.findByRole("button", { name: "Notifications" }));
        await userEvent.click(await screen.findByText("7 employees finished August 2026 short of their hours"));
        await waitFor(() => expect(read).toEqual([String(byKind("hours_short").id)]));
        await waitFor(() => expect(window.location.pathname + window.location.search).toBe("/company/salaries?month=2026-08"));
        expect(await screen.findByText("August 2026")).toBeInTheDocument();
    });

    it("only marks read what the reader may not open", async () => {
        const read: string[] = [];
        renderApp("/design/notifications", personas.designAdmin, ...notificationHandlers({ ...notifications.rana, items: [byKind("hours_short")], totalCount: 1 }),
            http.post("/api/notifications/:id/read", ({ params }) => { read.push(String(params.id)); return HttpResponse.json({ unread: 0 }); }));
        await userEvent.click(await screen.findByText("7 employees finished August 2026 short of their hours"));
        await waitFor(() => expect(read).toHaveLength(1));
        expect(window.location.pathname).toBe("/design/notifications");
    });

    it("lights up when the live connection says the bell changed", async () => {
        let unread = 0;
        renderApp("/design/overview", rana,
            http.get("/api/notifications/unread-count", () => HttpResponse.json({ unread })),
            ...notificationHandlers());
        const bell = await screen.findByRole("button", { name: "Notifications" });
        await waitFor(() => expect(live.connected).toBeGreaterThan(0));
        expect(bell.querySelector(".pip")).toBeNull();
        unread = 3;
        act(() => live.emit("notifications"));
        await waitFor(() => expect(bell.querySelector(".pip")).not.toBeNull());
    });

    it("rings when a notification comes in, not for those already there, and its list has the sound switch", async () => {
        let played = 0;
        vi.stubGlobal("AudioContext", class {
            state = "running";
            currentTime = 0;
            destination = {};
            createOscillator() {
                played++;
                return { type: "", frequency: { setValueAtTime() {} }, connect: (n: unknown) => n, start() {}, stop() {} };
            }
            createGain() {
                return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: (n: unknown) => n };
            }
            resume() {
                return Promise.resolve();
            }
        });
        let unread = 2;
        renderApp("/design/overview", rana,
            http.get("/api/notifications/unread-count", () => HttpResponse.json({ unread })),
            ...notificationHandlers());
        const bell = await screen.findByRole("button", { name: "Notifications" });
        await waitFor(() => expect(bell.querySelector(".pip")).not.toBeNull());
        await waitFor(() => expect(live.connected).toBeGreaterThan(0));
        expect(played).toBe(0);

        // well after the ring of the test before, at the same frozen time
        vi.setSystemTime(new Date("2026-09-30T09:05:00Z"));
        unread = 3;
        act(() => live.emit("notifications"));
        await waitFor(() => expect(played).toBe(2));

        await userEvent.click(bell);
        expect(await screen.findByRole("button", { name: "Turn sounds off" })).toBeInTheDocument();
        vi.unstubAllGlobals();
    });
});

group("The notifications page", () => {
    it("lists everything by day, the unread alone on a tab, and older ones on request", async () => {
        const asked: URLSearchParams[] = [];
        renderApp("/design/notifications", personas.designEmployee,
            http.get("/api/notifications", ({ request }) => { asked.push(new URL(request.url).searchParams); return undefined; }),
            ...notificationHandlers(notifications.sarah));
        expect(await screen.findByText("Weekly summary: you logged 37h 00m last week")).toBeInTheDocument();
        expect(screen.getByText("18 unread of 18")).toBeInTheDocument();
        const panel = screen.getByText("Weekly summary: you logged 37h 00m last week").closest(".panel") as HTMLElement;
        expect(within(panel).getAllByText(/Today|Yesterday|Sep/, { selector: ".feed-day" }).length).toBeGreaterThan(0);
        await userEvent.click(screen.getByRole("tab", { name: "Unread" }));
        await waitFor(() => expect(asked.some((q) => q.get("unreadOnly") === "true")).toBe(true));
        expect(screen.queryByRole("button", { name: "Show older notifications" })).not.toBeInTheDocument();
    });

    it("opens one notification through the page's link, as Proton does, and leaves marking it read to the person", async () => {
        const read: string[] = [];
        renderApp("/design/notifications?open=275", rana, ...notificationHandlers(),
            http.post("/api/notifications/:id/read", ({ params }) => { read.push(String(params.id)); return HttpResponse.json({ unread: 0 }); }));
        await waitFor(() => expect(`${window.location.pathname}${window.location.search}`).toBe("/design/projects/2?invoice=3"));
        expect(read).toEqual([]);
    });

    it("stays on the page when the linked notification isn't the reader's", async () => {
        renderApp("/design/notifications?open=999999", rana, ...notificationHandlers());
        await waitFor(() => expect(window.location.search).toBe(""));
        expect(window.location.pathname).toBe("/design/notifications");
    });

    it("loads older notifications a page at a time", async () => {
        const pages: string[] = [];
        renderApp("/design/notifications", rana,
            http.get("/api/notifications", ({ request }) => { pages.push(new URL(request.url).searchParams.get("page") ?? ""); return undefined; }),
            ...notificationHandlers());
        await userEvent.click(await screen.findByRole("button", { name: "Show older notifications" }));
        await waitFor(() => expect(pages).toContain("2"));
    });
});

group("Social media notifications", () => {
    const post = { subjectType: "social_post", subjectId: 5, actor: nadia };
    const rana2 = { ...admin, isSuperAdmin: true };

    it("say who sent a post for approval, or that a scheduled post changed, and open the post", () => {
        expect(describe(note("social_post_submitted", { caption: "Open day", where: "Instagram post", changed: false, scheduledAt: "2026-12-18T07:00:00Z", day: "2026-12-18", time: "09:00" }, post), rana2))
            .toMatchObject({ text: "Nadia Karam sent a post for approval", sub: "Open day · Asked for Fri, Dec 18 at 9:00 AM", icon: "clock", route: "/social/posts/5" });
        expect(describe(note("social_post_submitted", { caption: "Open day", changed: true, scheduledAt: null, day: null, time: null }, post), rana2))
            .toMatchObject({ text: "Nadia Karam changed a scheduled post; it waits for approval again", sub: "Open day", route: "/social/posts/5" });
    });

    it("say a post was approved, for when or for now, and open it", () => {
        expect(describe(note("social_post_approved", { caption: "Open day", scheduledAt: "2026-12-18T07:00:00Z", day: "2026-12-18", time: "09:00" }, post), designer))
            .toMatchObject({ text: "Nadia Karam approved your post", sub: "Goes out Fri, Dec 18 at 9:00 AM", route: "/social/posts/5" });
        expect(describe(note("social_post_approved", { caption: "Open day", scheduledAt: null, day: null, time: null }, post), designer))
            .toMatchObject({ text: "Nadia Karam approved your post", sub: "It is going out now" });
    });

    it("give the note of a post sent back", () => {
        expect(describe(note("social_post_returned", { caption: "Open day", note: "Shorter, please" }, post), designer))
            .toMatchObject({ text: "Nadia Karam sent your post back", sub: "Shorter, please", icon: "edit", route: "/social/posts/5" });
    });

    it("say where a post is out, and what failed or needs a look", () => {
        expect(describe(note("social_post_published", { caption: "Open day", where: "Instagram post", platforms: ["Facebook", "Instagram"] }, { ...post, actor: null }), designer))
            .toMatchObject({ text: "Your post is out on Facebook and Instagram", route: "/social/posts/5" });
        expect(describe(note("social_post_failed", { caption: "Open day", where: "Facebook post", partly: true, unsure: false }, { ...post, actor: null }), designer))
            .toMatchObject({ text: "A post went out only in part", sub: "Open day · Not out: Facebook post", icon: "alert", route: "/social/posts/5" });
        expect(describe(note("social_post_failed", { caption: "", where: "Instagram post", partly: false, unsure: true }, { ...post, actor: null }), designer))
            .toMatchObject({ text: "A post couldn't be published", sub: "Not out: Instagram post · Someone has to check a place to see whether it went out" });
    });

    it("say a scheduled post came too late, and the connection needs attention, which opens the accounts", () => {
        expect(describe(note("social_post_missed", { caption: "Open day", scheduledAt: "2026-12-18T07:00:00Z", day: "2026-12-18", time: "09:00" }, { ...post, actor: null }), designer))
            .toMatchObject({ text: "A scheduled post came too late to send", sub: "Open day · It was set for Fri, Dec 18 at 9:00 AM", route: "/social/posts/5" });
        expect(describe(note("social_connection_problem", { problems: 2 }), rana2))
            .toMatchObject({ text: "The connection to Facebook and Instagram needs attention", sub: "2 problems", route: "/social/accounts" });
    });

    it("say how many posts Proton scheduled, for which campaign, and that they wait for approval", () => {
        const payload = { count: 3, campaign: "Villa Beirut opening", caption: "The pool at dusk", postIds: [5, 6, 7], scheduledAt: "2026-12-18T07:00:00Z", day: "2026-12-18", time: "09:00" };
        expect(describe(note("social_posts_scheduled_by_proton", payload, { subjectType: "social_campaign", subjectId: 9, actor: nadia }), rana2))
            .toMatchObject({ text: "Nadia Karam scheduled 3 posts through Proton for the campaign Villa Beirut opening: approval needed", sub: "The pool at dusk · The first is set for Fri, Dec 18 at 9:00 AM · Nothing goes out until it's approved: open to approve, or move back to drafts", route: "/social/campaigns/9" });
        expect(describe(note("social_posts_scheduled_by_proton", { ...payload, count: 1, campaign: null, postIds: [5] }, post), rana2))
            .toMatchObject({ text: "Nadia Karam scheduled a post through Proton: approval needed", sub: "The pool at dusk · It's set for Fri, Dec 18 at 9:00 AM · Nothing goes out until it's approved: open to approve, or move back to drafts", route: "/social/posts/5" });
        expect(describe(note("social_posts_scheduled_by_proton", { ...payload, campaign: null }, post), rana2))
            .toMatchObject({ text: "Nadia Karam scheduled 3 posts through Proton: approval needed", route: "/social/posts/5" });
    });

    it("say Proton finished planning the calendar, with what it scheduled, and open the calendar", () => {
        expect(describe(note("social_plan_done", { postsScheduled: 9, campaigns: 3 }), rana2))
            .toMatchObject({ text: "Proton finished planning the calendar", sub: "9 posts for 3 campaigns · Nothing goes out until it's approved", icon: "calendar", route: "/social/calendar" });
        expect(describe(note("social_plan_done", {}), rana2))
            .toMatchObject({ sub: "Nothing goes out until it's approved", route: "/social/calendar" });
    });

    it("say Higgsfield made media, or why it didn't, and open the library", () => {
        expect(describe(note("social_generation_done", { status: "done", kind: "relight", name: "Lobby" }), rana2))
            .toMatchObject({ text: "Media made with AI is in the library", sub: "From Lobby", icon: "checkCircle", route: "/social/library" });
        expect(describe(note("social_generation_done", { status: "refused", kind: "stage", name: "Lobby" }), rana2))
            .toMatchObject({ text: "Higgsfield refused to make media", sub: "From Lobby · Nothing was charged; the library says why", icon: "alert", route: "/social/library" });
        expect(describe(note("social_generation_done", { status: "failed" }), rana2))
            .toMatchObject({ text: "Media couldn't be made", sub: "Nothing was charged; the library says why" });
    });

    it("open the post only for someone who may enter the area", () => {
        expect(openable(permissionsOf(personas.socialAdmin), "/social/posts/5")).toBe(true);
        expect(openable(permissionsOf(personas.socialAdmin), "/social/accounts")).toBe(true);
        expect(openable(permissionsOf(personas.socialAdmin), "/social/campaigns/9")).toBe(true);
        expect(openable(permissionsOf(personas.designAdmin), "/social/campaigns/9")).toBe(false);
        expect(openable(permissionsOf(personas.designAdmin), "/social/posts/5")).toBe(false);
        expect(openable(permissionsOf(personas.superAdmin), "/social/posts/5")).toBe(true);
    });
});

group("Proton's follow-ups", () => {
    it("tell its owner what fell due in their own words, or only that something did when the words hold a figure", () => {
        expect(describe(note("proton_follow_up", { kind: "reminder", text: "Call the bank about the Rawda transfer", again: false }), designer))
            .toMatchObject({ text: "Reminder: Call the bank about the Rawda transfer", sub: undefined, icon: "clock", route: "/design/assistant?view=follow-ups" });
        expect(describe(note("proton_follow_up", { kind: "waiting_on", text: "The signed permit", again: true }), designer))
            .toMatchObject({ text: "Still waiting on: The signed permit", sub: "Still open. Mark it done or drop it when it's settled" });
        expect(describe(note("proton_follow_up", { kind: "promise", text: null, again: false }), designer).text)
            .toBe("Something you asked Proton to keep track of is due");
        expect(openable(permissionsOf(personas.designAdmin), "/design/assistant?view=follow-ups")).toBe(true);
    });

    it("say whether a change scheduled for later was made, and why not when it wasn't", () => {
        expect(describe(note("proton_scheduled_change", { title: "Put Alpha Tower on hold", status: "done", message: "Done." }), admin))
            .toMatchObject({ text: "Done as scheduled: Put Alpha Tower on hold", sub: undefined, icon: "checkCircle", route: "/design/assistant" });
        expect(describe(note("proton_scheduled_change", { title: "Put Alpha Tower on hold", status: "failed", message: "Your access changed since you confirmed it." }), admin))
            .toMatchObject({ text: "Couldn't be done as scheduled: Put Alpha Tower on hold", sub: "Your access changed since you confirmed it.", icon: "alert" });
        expect(describe(note("proton_scheduled_change", { title: "Put Alpha Tower on hold", status: "missed", message: "Its time had passed." }), admin).text)
            .toBe("Not done, its time had long passed: Put Alpha Tower on hold");
        // never called undone when it may have been done
        expect(describe(note("proton_scheduled_change", { title: "Put Alpha Tower on hold", status: "uncertain", message: "It may have been saved." }), admin))
            .toMatchObject({ text: "Please check, this may not have been done as scheduled: Put Alpha Tower on hold", sub: "It may have been saved.", icon: "alert" });
        expect(describe(note("proton_scheduled_change", { title: "Put Alpha Tower on hold", status: "partly", message: "One of two." }), admin).text)
            .toBe("Only partly done as scheduled: Put Alpha Tower on hold");
    });
});

group("Lead Search notifications", () => {
    const run = { subjectType: "lead_search_run", subjectId: 3, actor: null };
    const rana2 = { ...admin, isSuperAdmin: true };
    const ended = (payload: Record<string, unknown>) => describe(note("lead_search_finished", payload, run), rana2);

    it("say what a search found, and open the leads when it found some", () => {
        expect(ended({ kind: "search", status: "completed", stopReason: null, qualified: 3, leadId: null }))
            .toMatchObject({ text: "Lead search done: 3 qualified leads", sub: undefined, route: "/leads/leads" });
        expect(ended({ kind: "search", status: "completed", stopReason: null, qualified: 1, leadId: null }))
            .toMatchObject({ text: "Lead search done: 1 qualified lead", route: "/leads/leads" });
        // a cap kept what it had found
        expect(ended({ kind: "search", status: "completed", stopReason: "month_cap", qualified: 0, leadId: null }))
            .toMatchObject({ text: "Lead search done: no qualified lead", sub: "It stopped at a cost cap, keeping what it had found", route: "/leads/searches" });
    });

    it("say a search was cancelled or didn't finish, and open the searches", () => {
        expect(ended({ kind: "search", status: "cancelled", stopReason: null, qualified: 2, leadId: null }))
            .toMatchObject({ text: "A lead search was cancelled", route: "/leads/searches" });
        expect(ended({ kind: "search", status: "failed", stopReason: "provider_unavailable", qualified: 0, leadId: null }))
            .toMatchObject({ text: "A lead search didn't finish", sub: undefined, route: "/leads/searches" });
    });

    it("open the lead a deeper look was about", () => {
        expect(ended({ kind: "deeper_look", status: "completed", stopReason: null, qualified: 0, leadId: 12 }))
            .toMatchObject({ text: "The deeper look at a lead is done", route: "/leads/leads/12" });
        expect(ended({ kind: "deeper_look", status: "interrupted", stopReason: null, qualified: 0, leadId: 12 }))
            .toMatchObject({ text: "A deeper look at a lead didn't finish", route: "/leads/leads/12" });
    });

    it("say which opportunity's next step is due today, and open it", () => {
        const due = (payload: Record<string, unknown>) =>
            describe(note("opportunity_step_due", payload, { subjectType: "opportunity", subjectId: 7, actor: null }), rana2);
        expect(due({ name: "Clinic renovation, Beirut", organisation: "Cedar Clinics", step: "Send the fee proposal" }))
            .toMatchObject({ text: "Due today: Send the fee proposal", sub: "Clinic renovation, Beirut, Cedar Clinics", icon: "clock", route: "/leads/opportunities/7" });
        expect(due({}).text).toBe("An opportunity's next step is due today");
        expect(openable(permissionsOf(personas.superAdmin), "/leads/opportunities/7")).toBe(true);
        expect(openable(permissionsOf(personas.designAdmin), "/leads/opportunities/7")).toBe(false);
    });

    it("open only for someone who may enter Lead Search and read it", () => {
        expect(openable(permissionsOf(personas.superAdmin), "/leads/leads/12")).toBe(true);
        expect(openable(permissionsOf(personas.superAdmin), "/leads/searches")).toBe(true);
        expect(openable(permissionsOf(personas.designAdmin), "/leads/searches")).toBe(false);
        expect(openable(permissionsOf(personas.socialAdmin), "/leads/leads/12")).toBe(false);
    });
});
