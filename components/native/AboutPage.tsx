import { renderCopy } from './renderCopy';
import type { NativeRouteProps } from './registry';
import { SitePage } from '../site/SiteChrome';
import { Section, Points } from '../Layout';

export default function AboutPage({content,config,route}:NativeRouteProps){
  return <SitePage config={config} route={route}>
    <Section title={content.h1} level={1}  band>
      <p>{renderCopy(content.heroText)}</p>

      {content.ctas.map(a=><p key={a.href}><a className="ss-primary" href={a.href}>{a.label}</a></p>)}
    </Section>
    {content.sections.map((s,i)=><Section key={s.id} title={s.title} id={s.id} band={!!s.steps}>
      <p>{renderCopy(s.body)}</p>
      {s.id === "what-it-is" && (
        <figure className="ss-figure">
          <img src="/images/studio-moment.png" alt="Diagram of a drum loop sliced at its transients: the slices, colour-coded kick, snare and hat, drop onto a four-by-four pad grid" width={800} height={450} loading="lazy" />
          <figcaption>The whole idea in one picture: a loop is sliced at its transients and every one-shot lands on a playable pad — kick, snare and hat colour-coded.</figcaption>
        </figure>
      )}
      {(s.items||s.steps)&&<Points ordered={!!s.steps} items={(s.steps??s.items??[]).map(p=>({title:p.title,text:p.body}))}/>}
    </Section>)}

    <p className="hint">Wondering whether Drumkit Clone comes as a plug-in? <a href="/drumkit-clone-plugin/">Read the honest answer</a>.</p>

  </SitePage>;
}
