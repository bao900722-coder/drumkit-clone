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
          {s.id !== "formats-and-privacy" && <Points ordered={!!s.steps} items={(s.steps ?? s.items ?? []).map(p => ({ title: p.title, text: p.body }))} />}
          {s.id === "original-loop-inputs" && (
            <figure className="ss-figure">
              <img src="/images/studio-moment.png" alt="Diagram of a drum loop sliced at its transients: the slices, colour-coded kick, snare and hat, drop onto a four-by-four pad grid" width={800} height={450} loading="lazy" />
              <figcaption>The whole idea in one picture: a loop is sliced at its transients and every one-shot lands on a playable pad — kick, snare and hat colour-coded.</figcaption>
            </figure>
          )}
          {s.id === "casio-example-walkthrough" && (
            <figure className="ss-figure">
              <svg viewBox="0 0 720 128" role="img" aria-label="How the tool works: your drum loop goes in, transient detection cuts one-shot slices, the slices land on pads, and you export the kit as WAV files">
                <g fill="none" stroke="currentColor" strokeWidth="1.5" opacity="0.85">
                  <rect x="6" y="30" width="156" height="68" rx="10" />
                  <rect x="198" y="30" width="156" height="68" rx="10" />
                  <rect x="390" y="30" width="156" height="68" rx="10" />
                  <rect x="582" y="30" width="132" height="68" rx="10" />
                  <path d="M166 64 h26" />
                  <path d="M188 60 l6 4 -6 4" />
                  <path d="M358 64 h26" />
                  <path d="M380 60 l6 4 -6 4" />
                  <path d="M550 64 h26" />
                  <path d="M572 60 l6 4 -6 4" />
                </g>
                <g fill="currentColor" textAnchor="middle" fontFamily="inherit">
                  <text x="84" y="57" fontSize="14">Your drum loop</text>
                  <text x="84" y="79" fontSize="11" opacity="0.7">WAV · MP3 · FLAC · OGG</text>
                  <text x="276" y="57" fontSize="14">Transient slices</text>
                  <text x="276" y="79" fontSize="11" opacity="0.7">one one-shot per hit</text>
                  <text x="468" y="57" fontSize="14">Pads</text>
                  <text x="468" y="79" fontSize="11" opacity="0.7">kick · snare · hats · other</text>
                  <text x="648" y="57" fontSize="14">WAV kit (ZIP)</text>
                  <text x="648" y="79" fontSize="11" opacity="0.7">kick-01.wav …</text>
                </g>
              </svg>
              <figcaption>From loop to kit: the browser runs the beat slicing, the pads let you audition every slice, and the WAV export hands the kit back as files.</figcaption>
            </figure>
          )}
          {s.id === "free-download-explained" && s.table && (
            <div className="ss-scroll">
              <table>
                <thead>
                  <tr>{s.table.columns.map((c) => <th key={c} scope="col">{c}</th>)}</tr>
                </thead>
                <tbody>
                  {s.table.rows.map((r) => (
                    <tr key={r.cells[0]}>
                      <th scope="row">{r.cells[0]}</th>
                      <td>{r.cells[1]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {s.id === "free-vs-studio" && (
            <div>
              <PayAction href="/api/pay/checkout?plan=studio" label="Unlock Studio — $9 once" />
              <a href="/pricing/">What Studio includes</a>
            </div>
          )}
          {s.id === "formats-and-privacy" && (
            <>
              <a href={content.ctas[1].href}>{content.ctas[1].label}</a>
              <div className="ss-scroll">
                <table>
                  <thead>
                    <tr><th scope="col">{s.items?.[0]?.title}</th><th scope="col">{s.items?.[1]?.title}</th></tr>
                  </thead>
                  <tbody>
                    <tr><td>{s.items?.[0]?.body}</td><td>{s.items?.[1]?.body}</td></tr>
                  </tbody>
                </table>
              </div>
            </>
          )}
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
        <p className="hint ss-example-credit" data-shipsite-example-credit="">
          {t.exampleCredit}{" "}
          <a href={t.exampleCreditHref} target="_blank" rel="noreferrer">{t.commonsLink}</a>
        </p>
      </HeroTool>
      {blocks}
    </SitePage>
  );
}
