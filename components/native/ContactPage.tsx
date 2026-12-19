import { contactEmail } from "../../lib/contact-email";
import { renderCopy } from './renderCopy';
import type { NativeRouteProps } from './registry';
import { SitePage } from '../site/SiteChrome';
import { Section, Points } from '../Layout';
import ContactForm from './ContactForm';
import { support } from '../../lib/ui-strings';
export default function ContactPage({content,config,route}:NativeRouteProps){
  return <SitePage config={config} route={route}>
    <Section title={content.h1} level={1}  >
      <p>{renderCopy(content.heroText)}</p>
      <p><a href={`mailto:${contactEmail}`}>{contactEmail}</a></p>
      <ContactForm labels={support}/>

    </Section>
    {content.sections.map((s,i)=><Section key={s.id} title={s.title} id={s.id} band={!!s.items}>
      <p>{renderCopy(s.body)}</p>
      {(s.items||s.steps)&&<Points ordered={!!s.steps} items={(s.steps??s.items??[]).map(p=>({title:p.title,text:p.body}))}/>}
    </Section>)}
    <Section><p><a href="/">{config.brandName}</a></p>{content.ctas.map(a=><p key={a.href}><a href={a.href}>{a.label}</a></p>)}</Section>
  </SitePage>;
}
