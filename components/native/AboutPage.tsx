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
      {(s.items||s.steps)&&<Points ordered={!!s.steps} items={(s.steps??s.items??[]).map(p=>({title:p.title,text:p.body}))}/>}
    </Section>)}

    <p className="hint">Wondering whether Drumkit Clone comes as a plug-in? <a href="/drumkit-clone-plugin/">Read the honest answer</a>.</p>

  </SitePage>;
}
