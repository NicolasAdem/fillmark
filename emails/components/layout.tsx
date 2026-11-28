import { Body, Container, Head, Hr, Html, Preview, Section, Text } from "@react-email/components";
import type * as React from "react";

/**
 * Shared email frame. Email clients ignore CSS variables and dark-mode tokens, so brand
 * colours are inlined here (keep in sync with docs/BRAND.md).
 */
export const emailColors = {
  canvas: "#fbfaf7",
  card: "#ffffff",
  ink: "#1d1b26",
  muted: "#5f5c6b",
  line: "#ebe8e1",
  primary: "#4b36c4",
  primaryInk: "#ffffff",
} as const;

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
      <Head />
      <Preview>{preview}</Preview>
      <Body
        style={{
          backgroundColor: emailColors.canvas,
          fontFamily: font,
          margin: 0,
          padding: "32px 0",
        }}
      >
        <Container style={{ maxWidth: 520, margin: "0 auto", padding: "0 16px" }}>
          <Text
            style={{ fontSize: 15, fontWeight: 600, color: emailColors.ink, margin: "0 0 20px" }}
          >
            <span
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
            style={{
              backgroundColor: emailColors.card,
              border: `1px solid ${emailColors.line}`,
              borderRadius: 14,
              padding: "28px 28px 24px",
            }}
          >
            {children}
          </Section>
          <Hr style={{ borderColor: emailColors.line, margin: "24px 0 12px" }} />
          <Text style={{ fontSize: 12, lineHeight: "18px", color: emailColors.muted, margin: 0 }}>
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
} as const;
