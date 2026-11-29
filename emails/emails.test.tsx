import { describe, expect, it } from "vitest";
import { renderEmail } from "@/lib/email/render";
import { EMAIL_TEMPLATES } from "@/lib/email/registry";
import { createElement, type ComponentType } from "react";

describe.each(EMAIL_TEMPLATES)("email: $name", (entry) => {
  const element = createElement(entry.Component as ComponentType<object>, entry.props as object);

  it("has a short subject", () => {
    expect(entry.subject.length).toBeGreaterThan(0);
    expect(entry.subject.length).toBeLessThanOrEqual(70);
    expect(entry.subject).toMatchSnapshot();
  });

  it("renders a plain-text version", async () => {
    const { text } = await renderEmail(element);
    expect(text).toMatchSnapshot();
  });

  it("is branded, dark-mode aware and has exactly one button", async () => {
    const { html } = await renderEmail(element);
    expect(html).toContain("Fillmark");
    expect(html).toContain('name="color-scheme" content="light dark"');
    expect(html).toContain("prefers-color-scheme: dark");
    // One clear button: a single element styled as one (the calendar link is plain text).
    expect(html.match(/class="fm-btn"[^>]*href=|href=[^>]*class="fm-btn"/g) ?? []).toHaveLength(1);
    expect(html).toMatchSnapshot();
  });
});

describe("email copy", () => {
  const byName = (name: string) => EMAIL_TEMPLATES.find((e) => e.name === name)!;

  it("invites in the brief's words", async () => {
    expect(byName("invite").subject).toBe("Anna added you to Dream Team's 2027 schedule");
    const { text } = await renderEmail(
      createElement(
        byName("invite").Component as ComponentType<object>,
        byName("invite").props as object,
      ),
    );
    expect(text).toContain("It takes about 5 minutes.");
    expect(text).toContain("482913");
  });

  it("puts the comment and the reason in the changes-requested email, verbatim", async () => {
    const e = byName("changes-requested");
    const { html, text } = await renderEmail(
      createElement(e.Component as ComponentType<object>, e.props as object),
    );
    expect(html).toContain(
      "I&#x27;m at a conference 14-18 March and I&#x27;m on call on the 16th.",
    );
    expect(text).toContain("I'm at a conference 14-18 March and I'm on call on the 16th.");
    expect(html).toContain("Date conflict");
    expect(text).toContain("Date conflict");
    expect(e.subject).toBe("Ben asked for changes to Dream Team's 2027");
  });

  it("login code says it expires in 15 minutes", async () => {
    const e = byName("login-code");
    const { text } = await renderEmail(
      createElement(e.Component as ComponentType<object>, e.props as object),
    );
    expect(text).toContain("15 minutes");
    expect(e.subject).toBe("Your Fillmark code: 482913");
  });
});
