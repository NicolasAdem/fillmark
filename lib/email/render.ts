import { render } from "@react-email/components";
import { createElement, type ComponentType, type ReactElement } from "react";

export interface RenderedEmail {
  html: string;
  /** Plain-text alternative, derived from the same template. */
  text: string;
}

export async function renderEmail(element: ReactElement): Promise<RenderedEmail> {
  const [html, text] = await Promise.all([render(element), render(element, { plainText: true })]);
  return { html, text };
}

export function renderTemplate<P extends object>(
  Component: ComponentType<P>,
  props: P,
): Promise<RenderedEmail> {
  return renderEmail(createElement(Component, props));
}
