import type { AnchorHTMLAttributes } from 'react';

// Tests render next/link as a plain link, so no router is needed
export default function Link({ href, children, ...rest }: { href: string } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <a href={href} {...rest}>
      {children}
    </a>
  );
}