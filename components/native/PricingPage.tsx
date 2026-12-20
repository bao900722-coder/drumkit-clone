import { renderCopy } from './renderCopy';
import type { NativeRouteProps } from './registry';
import { SitePage } from '../site/SiteChrome';
import { Section, Plans, PlanCard, Faq, type FaqEntry } from '../Layout';
import PayAction from './PayAction';
import type { PageContent } from '@/lib/content';

// The pricing page's own copy, beside the shared PageContent contract.
type Plan = {
  name: string; price: string; period: string; tagline: string;
  featured?: boolean; features: string[]; cta: { label: string; href: string };
};
type PricingContent = Omit<PageContent, "faq"> & {
  plans?: { free?: Plan; studio?: Plan };
  compare?: { what: string; free: string; studio: string }[];
  faq?: { q: string; a: string }[];
};

export default function PricingPage({ content, config, route }: NativeRouteProps) {
  const c = content as PricingContent;
  const free = c.plans?.free;
  const studio = c.plans?.studio;
  const faq: FaqEntry[] = (c.faq ?? []).map((f) => ({ question: f.q, answer: f.a }));
  return (
    <SitePage config={config} route={route}>
      <Section title={content.h1} level={1} band>
        <p>{renderCopy(content.heroText)}</p>
        <Plans>
          {free && (
            <PlanCard
              name={free.name}
              price={free.price}
              period={free.period}
              terms={free.tagline}
              features={free.features}
              action={<a className="ss-primary" href={free.cta.href}>{free.cta.label}</a>}
            />
          )}
          {studio && (
            <PlanCard
              name={studio.name}
              price={studio.price}
              period={studio.period}
              terms={studio.tagline}
              featured
              features={studio.features}
              action={<PayAction href={studio.cta.href} label={studio.cta.label} />}
            />
          )}
        </Plans>
      </Section>
      {c.compare && c.compare.length > 0 && (
        <Section title="Free and Studio side by side" id="pricing-compare">
          <div className="ss-scroll">
            <table>
              <thead>
                <tr><th scope="col">What</th><th scope="col">Free</th><th scope="col">Studio</th></tr>
              </thead>
              <tbody>
                {c.compare.map((row) => (
                  <tr key={row.what}>
                    <th scope="row">{row.what}</th>
                    <td>{row.free}</td>
                    <td>{row.studio}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}
      {faq.length > 0 && (
        <Section title="Pricing questions" id="pricing-faq">
          <Faq items={faq} />
        </Section>
      )}
    </SitePage>
  );
}
