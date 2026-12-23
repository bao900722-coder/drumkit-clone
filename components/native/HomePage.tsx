import type { ReactNode } from "react";
import type { NativeRouteProps } from "./registry";
import { SitePage } from "../site/SiteChrome";
import { HeroTool, Section, Points, Closing, Faq } from "../Layout";
import PayAction from "./PayAction";
import { uiStringsFor } from "../../lib/ui-strings";
import KitSlicer from "./KitSlicer";

export default function HomePage({ route, config, content }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const blocks: ReactNode[] = [];
  for (const s of content.sections) {
    if (s.items?.length || s.steps?.length) {
      blocks.push(
        <Section key={s.id} id={s.id === "casio-example-walkthrough" ? "how-it-works" : s.id} title={s.title} lead={s.body} band={!!s.steps}>
          <Points ordered={!!s.steps} items={(s.steps ?? s.items ?? []).map(p => ({ title: p.title, text: p.body }))} />
          {s.id === "free-vs-studio" && (
            <div>
              <PayAction href="/api/pay/checkout?plan=studio" label="Unlock Studio — $9 once" />
              <a href="/pricing/">What Studio includes</a>
            </div>
          )}
          {s.id === "formats-and-privacy" && <a href={content.ctas[1].href}>{content.ctas[1].label}</a>}
        </Section>
      );
    } else if (s.items || s.steps) {
      // An empty list is the page's own closer: one line, one action back to the tool.
      blocks.push(
        <Closing id={s.id} title={s.title} line={s.body} action={<a className="ss-primary" href="#kit">{content.ctas[0].label}</a>} />
      );
    } else {
      blocks.push(
        <Section key={s.id + "-questions"} title={t.questions} band>
          <Faq items={content.faq ?? []} />
          <p className="hint">Looking for a drumkit clone plugin to install? Read the honest answer about <a href="/drumkit-clone-plugin/">drumkit clone plugin</a>.</p>
        </Section>
      );
      blocks.push(
        <Closing id={s.id} title={s.title} line={s.body} action={<a className="ss-primary" href="#kit">{content.ctas[0].label}</a>} />
      );
    }
  }
  return (
    <SitePage config={config} route={route}>
      <HeroTool id="kit" title={content.h1} intro={content.heroText}>
        <KitSlicer strings={t} />
      </HeroTool>
      <p className="hint ss-example-credit" data-shipsite-example-credit="">
        {t.exampleCredit}{" "}
        <a href={t.exampleCreditHref} target="_blank" rel="noreferrer">{t.commonsLink}</a>
      </p>
      {blocks}
    </SitePage>
  );
}
