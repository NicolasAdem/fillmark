import { Button, Heading, Link, Text } from "@react-email/components";
import type * as React from "react";
import { emailColors, emailStyles } from "./layout";

/** The one button of an email. Dark-mode colours come from the `fm-btn` class. */
export function PrimaryButton({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Button href={href} className="fm-btn" style={emailStyles.button}>
      {children}
    </Button>
  );
}

export function EmailHeading({ children }: { children: React.ReactNode }) {
  return (
    <Heading as="h1" className="fm-ink" style={emailStyles.heading}>
      {children}
    </Heading>
  );
}

export function EmailText({ children }: { children: React.ReactNode }) {
  return (
    <Text className="fm-muted" style={emailStyles.body}>
      {children}
    </Text>
  );
}

export function SmallText({ children }: { children: React.ReactNode }) {
  return (
    <Text className="fm-muted" style={emailStyles.small}>
      {children}
    </Text>
  );
}

/** A 6-digit code in a quiet box. */
export function CodeBox({ code }: { code: string }) {
  return (
    <Text className="fm-soft fm-ink" style={emailStyles.code}>
      {code}
    </Text>
  );
}

/** Someone's words, verbatim. */
export function Quote({ children }: { children: React.ReactNode }) {
  return (
    <Text className="fm-soft fm-ink" style={emailStyles.quote}>
      {children}
    </Text>
  );
}

export function TextLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="fm-link" style={{ color: emailColors.primary }}>
      {children}
    </Link>
  );
}
