import { renderCopy } from './renderCopy';
import type { NativeRouteProps } from './registry';
import { SitePage } from '../site/SiteChrome';
import { Section, Points, Closing } from '../Layout';

export default function DrumkitCloneDownloadPage({ content, config, route }: NativeRouteProps) {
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
          {s.items && <Points ordered={!!s.steps} items={s.items.map(p => ({ title: p.title, text: p.body }))} />}
        </Section>
      ))}
      <Section id="related" title="Related pages">
        <p><a href="/drumkit-clone-plugin/">Plugin page</a> — the DAW and sampler setup walkthrough · <a href="/">Drumkit Clone</a> — the free browser tool itself</p>
      </Section>
      {cta ? (
        <Closing
          title="Your kit, downloaded in a minute"
          line="The free browser tool is on the home page — open it, slice, and export your kit as WAV + ZIP."
          action={<a className="ss-primary" href={cta.href}>{cta.label}</a>}
        />
      ) : null}
    </SitePage>
  );
}
