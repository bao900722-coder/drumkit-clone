import { renderCopy } from './renderCopy';
import type { NativeRouteProps } from './registry';
import { SitePage } from '../site/SiteChrome';
import { Section, Points } from '../Layout';

export default function TermsPage({content,config,route}:NativeRouteProps){
  return <SitePage config={config} route={route}>
    <Section title={content.h1} level={1}  band>
      <p>{renderCopy(content.heroText)}</p>


    </Section>
    {content.sections.map((s,i)=><Section key={s.id} title={s.title} id={s.id} band={i%2===1}>
      <p>{renderCopy(s.body)}</p>
      {(s.items||s.steps)&&<Points ordered={!!s.steps} items={(s.steps??s.items??[]).map(p=>({title:p.title,text:p.body}))}/>}
    </Section>)}
    <Section><p><a href="/">{config.brandName}</a></p>{content.ctas.map(a=><p key={a.href}><a href={a.href}>{a.label}</a></p>)}</Section>
  </SitePage>;
}
