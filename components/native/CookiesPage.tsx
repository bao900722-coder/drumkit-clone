import { renderCopy } from './renderCopy';
import type { NativeRouteProps } from './registry';
import { SitePage } from '../site/SiteChrome';
import { Section, Points } from '../Layout';

export default function CookiesPage({content,config,route}:NativeRouteProps){
  return <SitePage config={config} route={route}>
    <Section title={content.h1} level={1}  >
      <p>{renderCopy(content.heroText)}</p>


    </Section>
    <Section band>{content.sections.map(s=><article id={s.id} key={s.id}><h2>{s.title}</h2><p>{renderCopy(s.body)}</p></article>)}</Section>
    <Section><p><a href="/">{config.brandName}</a></p>{content.ctas.map(a=><p key={a.href}><a href={a.href}>{a.label}</a></p>)}</Section>
  </SitePage>;
}
