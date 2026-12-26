import { renderCopy } from './renderCopy';
import type { NativeRouteProps } from './registry';
import { SitePage } from '../site/SiteChrome';
import { Section, Points, Faq, Closing } from '../Layout';
import { uiStringsFor } from '../../lib/ui-strings';

export default function DrumkitClonePluginPage({ content, config, route }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const cta = content.ctas[0];
  return (
    <SitePage config={config} route={route}>
      <Section title={content.h1} level={1} band>
        <p>{renderCopy(content.heroText)}</p>
        {cta ? <p><a className="ss-primary" href={cta.href}>{cta.label}</a></p> : null}
      </Section>
      {content.sections.map((s) => (
        <Section key={s.id} id={s.id} title={s.title} band={!!s.steps}>
          <p>{renderCopy(s.body)}</p>
          {(s.items || s.steps) && <Points ordered={!!s.steps} items={(s.steps ?? s.items ?? []).map(p => ({ title: p.title, text: p.body }))} />}
        </Section>
      ))}
      {content.faq?.length ? (
        <Section title={t.questions} band>
          <Faq items={content.faq.map(f => ({ question: f.question, answer: renderCopy(f.answer) }))} />
        </Section>
      ) : null}
      <Section id="related" title="Related pages">
        <p><a href="/">Drumkit Clone</a> — the free browser tool itself, on the home page · <a href="/drumkit-clone-download/">Download</a> — what the kit download actually is (WAV + ZIP, no install) · <a href="/about/">About Drumkit Clone</a> — how the tool works and what it does not do · <a href="/pricing/">Pricing</a> — what stays free and what Studio adds</p>
      </Section>
      {cta ? (
        <Closing
          title="Ready to slice a loop into a kit"
          line="The free browser tool from the walkthrough above runs on the home page — no install, no account."
          action={<a className="ss-primary" href={cta.href}>{cta.label}</a>}
        />
      ) : null}
    </SitePage>
  );
}
