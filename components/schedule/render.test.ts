import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import { formats } from "@/lib/i18n/config";
import messages from "@/messages/en.json";
import { FairnessReceipt } from "./fairness-receipt";
import { StatusBanner } from "./status-banner";
import type { VersionInfo, ViewPerson } from "./types";

// Server-render the copy-heavy components with the real messages: what people read.

const people: ViewPerson[] = [
  { id: "a", name: "Anna", color: "indigo", initials: "A" },
  { id: "b", name: "Ben", color: "teal", initials: "B" },
  { id: "c", name: "Chloe", color: "rose", initials: "C" },
];

// The provider's props type insists on `children`, which the lint rule forbids passing as a prop.
const Provider = NextIntlClientProvider as React.ComponentType<Record<string, unknown>>;
const html = (node: React.ReactElement) =>
  renderToStaticMarkup(createElement(Provider, { locale: "en", messages, formats }, node));

const version = (over: Partial<VersionInfo> = {}): VersionInfo => ({
  id: "s1",
  version: 2,
  status: "draft",
  solveStatus: "optimal",
  reviewable: true,
  createdAt: "2027-01-02T10:00:00Z",
  ...over,
});

describe("StatusBanner", () => {
  const base = { teamId: "t", people, reviews: [] };

  it("shows a draft with who has answered", () => {
    const out = html(
      createElement(StatusBanner, {
        ...base,
        version: version(),
        reviews: [
          { memberId: "a", decision: "approve" },
          { memberId: "b", decision: "changes" },
        ],
      }),
    );
    expect(out).toContain('data-kind="draft"');
    expect(out).toContain("Version 2 is waiting for approvals");
    expect(out).toContain("1 of 3 approved so far.");
    expect(out).toContain("Anna approved");
    expect(out).toContain("Ben asked for changes");
    expect(out).toContain("Chloe hasn&#x27;t answered yet");
    expect(out).toContain('href="/t/t/review"');
  });

  it("shows the export menu only once approved", () => {
    const exportSlot = createElement("button", null, "EXPORT-HERE");
    const draft = html(createElement(StatusBanner, { ...base, version: version(), exportSlot }));
    const approved = html(
      createElement(StatusBanner, {
        ...base,
        version: version({ status: "approved" }),
        exportSlot,
      }),
    );
    expect(draft).not.toContain("EXPORT-HERE");
    expect(approved).toContain('data-kind="approved"');
    expect(approved).toContain("EXPORT-HERE");
  });

  it("says a relaxed version can't be approved, whatever its status", () => {
    const out = html(
      createElement(StatusBanner, {
        ...base,
        version: version({ reviewable: false, solveStatus: "relaxed" }),
      }),
    );
    expect(out).toContain('data-kind="unreviewable"');
    expect(out).toContain("couldn&#x27;t satisfy every rule");
    expect(out).not.toContain("/review");
  });

  it("names who asked for changes and points older versions back to the latest", () => {
    const out = html(
      createElement(StatusBanner, {
        ...base,
        version: version({ status: "rejected" }),
        isOlder: true,
        reviews: [{ memberId: "b", decision: "changes" }],
      }),
    );
    expect(out).toContain("Asked by Ben.");
    expect(out).toContain("older version");
    expect(out).toContain('href="/t/t/schedule"');
  });
});

describe("FairnessReceipt", () => {
  const assignments = { "2027-03-01": ["a"], "2027-03-02": ["b"], "2027-03-03": ["a"] };
  const fairness = [
    { ruleId: "f3", label: "Public holidays", target: 4, actual: { a: 4, b: 4, c: 4 }, ok: true },
    {
      ruleId: "f2",
      label: "Weekend days",
      target: 34.67,
      actual: { a: 33, b: 35, c: 36 },
      ok: false,
      note: "Anna is away on 3 weekends.",
    },
  ];

  it("lists each rule with its target, everyone's count and the solver's note when uneven", () => {
    const out = html(
      createElement(FairnessReceipt, {
        fairness,
        people,
        assignments,
        prefs: { a: { "2027-03-01": "PW" }, b: { "2027-03-01": "PN", "2027-03-02": "PW" } },
        version: 2,
      }),
    );
    expect(out).toContain("Public holidays");
    expect(out).toContain("target 4 each");
    expect(out).toContain("target 34.7 each");
    expect(out).toContain('data-ok="true"');
    expect(out).toContain('data-ok="false"');
    expect(out).toContain("Anna is away on 3 weekends.");
    // Prefer: a honored, b honored (2/2). Prefer-not: b is off on the 1st, so honored (1/1).
    expect(out).toContain("We honored 100% of Prefer and 100% of Prefer-not marks");
    expect(out).toContain("Built by a constraint solver. Same inputs, same schedule. No AI.");
  });

  it("copes with no fairness rules and no preferences", () => {
    const out = html(
      createElement(FairnessReceipt, { fairness: [], people, assignments: {}, prefs: {} }),
    );
    expect(out).toContain("No fairness rules are switched on");
    expect(out).toContain("nothing to honor");
  });
});
