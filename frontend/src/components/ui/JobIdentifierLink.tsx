import type { AnchorHTMLAttributes, ReactNode } from "react";
import { tokens } from "../../theme/tokens";

type JobIdentifierLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  href: string;
  children: ReactNode;
};

export function JobIdentifierLink({ href, children, ...props }: JobIdentifierLinkProps) {
  return (
    <a
      {...props}
      href={href}
      data-job-identifier="true"
      style={{
        display: "inline-flex",
        minHeight: 40,
        alignItems: "center",
        padding: "0 8px",
        border: `1px solid ${tokens.control.boundary}`,
        borderRadius: 6,
        color: tokens.text.primary,
        background: tokens.surface.subtle,
        fontFamily: "ui-monospace, SFMono-Regular, Consolas, monospace",
        fontSize: 12,
        fontVariantNumeric: tokens.typography.numerals,
        textDecoration: "none",
        textUnderlineOffset: 3,
        ...props.style,
      }}
      onFocus={(event) => {
        event.currentTarget.style.outline = `3px solid ${tokens.focus.onLight}`;
        event.currentTarget.style.outlineOffset = "2px";
        props.onFocus?.(event);
      }}
      onBlur={(event) => {
        event.currentTarget.style.outline = "";
        event.currentTarget.style.outlineOffset = "";
        props.onBlur?.(event);
      }}
      onMouseEnter={(event) => {
        event.currentTarget.style.textDecoration = "underline";
        props.onMouseEnter?.(event);
      }}
      onMouseLeave={(event) => {
        event.currentTarget.style.textDecoration = "none";
        props.onMouseLeave?.(event);
      }}
    >
      {children}
    </a>
  );
}
