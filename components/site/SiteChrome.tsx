"use client";

// components/site/SiteChrome.tsx — the site's own chrome: the header row, the
// footer groups and the skip link. Built on the kit's Header/Footer (which
// mount SiteEvents on every page), colored by the site's own sheet. The chrome
// contract this file keeps: SiteHeader/SiteFooter exports, config.nav with
// aria-current (resolved from usePathname, overridable with the optional
// currentPath prop), config.brandLogo, config.footerGroups, config.footerNote.

import { contactEmail } from "../../lib/contact-email";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import type { Route, SiteConfig } from "../../lib/site-config";
import { Brand, Footer, Header } from "../Layout";
import { uiStringsFor } from "../../lib/ui-strings";

/** The header row: the brand mark, config.nav as its links (aria-current on
 *  the page's own), the kit's drawer for narrow widths. */
export function SiteHeader({ config, currentPath }: { config: SiteConfig; currentPath?: string }) {
  const pathname = usePathname();
  const current = currentPath ?? pathname;
  const logo = config.brandLogo
    ? <img src={config.brandLogo} alt="" width={28} height={28} />
    : undefined;
  return (
    <Header
      brand={<Brand name={config.brandName} logo={logo} />}
      links={config.nav.map((link) => (
        <a key={link.href} href={link.href} aria-current={link.href === current ? "page" : undefined}>{link.label}</a>
      ))}
      menuLabel={uiStringsFor(config.language).menu}
    />
  );
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "2026-12-22" → "December 22, 2026", formatted by hand so the static
 *  export and the client never disagree on a locale. */
function formatLastModified(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

/** The footer: one column per config.footerGroups group, the footerNote as the
 *  small print under them. `updated` (the route's lastModified from
 *  site-config) shows the page's own last-updated date visibly. */
export function SiteFooter({ config, updated }: { config: SiteConfig; updated?: string }) {
  return (
    <Footer smallprint={<>{config.footerNote} <a href={`mailto:${contactEmail}`}>{contactEmail}</a>{updated ? <span data-last-updated=""> · Last updated {formatLastModified(updated)}</span> : null}</>}>
      {(config.footerGroups ?? []).map((group) => (
        <div key={group.title}>
          <h3>{group.title}</h3>
          <ul>
            {group.links.map((link) => (
              <li key={link.href}><a href={link.href}>{link.label}</a></li>
            ))}
          </ul>
        </div>
      ))}
    </Footer>
  );
}

/** The shell every page of this site renders: skip link, header, <main>,
 *  footer. SiteEvents rides on the kit's Header and Footer. */
export function SitePage({ route, config, children }: { route: Route; config: SiteConfig; children: ReactNode }) {
  const t = uiStringsFor(config.language);
  return (
    <>
      <a className="ss-skip" href="#main">{t.skipToContent}</a>
      <SiteHeader config={config} />
      <main id="main">{children}</main>
      <SiteFooter config={config} updated={route.lastModified} />
    </>
  );
}
