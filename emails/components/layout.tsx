import { Body, Container, Head, Hr, Html, Preview, Section, Text } from "@react-email/components";
import type * as React from "react";

/**
 * Shared email frame. Email clients ignore CSS variables and app tokens, so brand colours
 * are inlined (keep in sync with docs/BRAND.md). Light is the default. Clients that honour
 * `prefers-color-scheme` get the dark palette through the `fm-*` classes, which the style
 * block below overrides with `!important` (inline styles would otherwise win).
 */
export const emailColors = {
  canvas: "#fbfaf7",
  card: "#ffffff",
  ink: "#1d1b26",
  muted: "#5f5c6b",
  line: "#ebe8e1",
  primary: "#4b36c4",
  primaryInk: "#ffffff",
  soft: "#f1eefc",
} as const;

export const emailColorsDark = {
  canvas: "#14121c",
  card: "#1d1a29",
  ink: "#f1eff7",
  muted: "#b4b0c4",
  line: "#2e2a3d",
  primary: "#8b78f0",
  primaryInk: "#14121c",
  soft: "#27223b",
} as const;

const d = emailColorsDark;
const darkCss = `
:root { color-scheme: light dark; supported-color-schemes: light dark; }
@media (prefers-color-scheme: dark) {
  .fm-canvas { background-color: ${d.canvas} !important; }
  .fm-card { background-color: ${d.card} !important; border-color: ${d.line} !important; }
  .fm-ink { color: ${d.ink} !important; }
  .fm-muted { color: ${d.muted} !important; }
  .fm-line { border-color: ${d.line} !important; }
  .fm-btn { background-color: ${d.primary} !important; color: ${d.primaryInk} !important; }
  .fm-soft { background-color: ${d.soft} !important; border-color: ${d.line} !important; }
  .fm-link { color: ${d.primary} !important; }
}
`;

const font =
  "Geist, Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

export function EmailLayout({
  preview,
  footer,
  children,
}: {
  preview: string;
  footer: string;
  children: React.ReactNode;
}) {
  return (
    <Html lang="en">
      <Head>
        <meta name="color-scheme" content="light dark" />
        <meta name="supported-color-schemes" content="light dark" />
        <style>{darkCss}</style>
      </Head>
      <Preview>{preview}</Preview>
      <Body
        className="fm-canvas"
        style={{
          backgroundColor: emailColors.canvas,
          fontFamily: font,
          margin: 0,
          padding: "32px 0",
        }}
      >
        <Container style={{ maxWidth: 520, margin: "0 auto", padding: "0 16px" }}>
          <Text
            className="fm-ink"
            style={{ fontSize: 15, fontWeight: 600, color: emailColors.ink, margin: "0 0 20px" }}
          >
            <span
              className="fm-btn"
              style={{
                display: "inline-block",
                width: 18,
                height: 18,
                borderRadius: 5,
                backgroundColor: emailColors.primary,
                verticalAlign: "-3px",
                marginRight: 8,
              }}
            />
            Fillmark
          </Text>
          <Section
            className="fm-card"
            style={{
              backgroundColor: emailColors.card,
              border: `1px solid ${emailColors.line}`,
              borderRadius: 14,
              padding: "28px 28px 24px",
            }}
          >
            {children}
          </Section>
          <Hr
            className="fm-line"
            style={{ borderColor: emailColors.line, margin: "24px 0 12px" }}
          />
          <Text
            className="fm-muted"
            style={{ fontSize: 12, lineHeight: "18px", color: emailColors.muted, margin: 0 }}
          >
            {footer}
          </Text>
        </Container>
      </Body>
    </Html>
  );
}

export const emailStyles = {
  heading: {
    fontSize: 22,
    lineHeight: "28px",
    fontWeight: 600,
    color: emailColors.ink,
    margin: "0 0 12px",
  },
  body: { fontSize: 15, lineHeight: "24px", color: emailColors.muted, margin: "0 0 20px" },
  small: { fontSize: 13, lineHeight: "20px", color: emailColors.muted, margin: "16px 0 0" },
  button: {
    backgroundColor: emailColors.primary,
    color: emailColors.primaryInk,
    borderRadius: 10,
    fontSize: 15,
    fontWeight: 600,
    padding: "12px 20px",
    textDecoration: "none",
    display: "inline-block",
  },
  code: {
    fontFamily: "'Geist Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
    fontSize: 30,
    letterSpacing: "8px",
    fontWeight: 600,
    color: emailColors.ink,
    backgroundColor: emailColors.soft,
    border: `1px solid ${emailColors.line}`,
    borderRadius: 10,
    padding: "12px 16px",
    margin: "0 0 20px",
    textAlign: "center" as const,
  },
  quote: {
    fontSize: 15,
    lineHeight: "24px",
    color: emailColors.ink,
    backgroundColor: emailColors.soft,
    border: `1px solid ${emailColors.line}`,
    borderRadius: 10,
    padding: "12px 16px",
    margin: "0 0 20px",
    whiteSpace: "pre-wrap" as const,
  },
} as const;
