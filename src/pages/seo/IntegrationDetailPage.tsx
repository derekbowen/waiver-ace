import { useParams, Navigate, Link } from "react-router-dom";
import { SeoPageLayout, SeoHero, SeoSection, SeoFaq, SeoCta } from "@/components/SeoPageLayout";
import { Card, CardContent } from "@/components/ui/card";
import { AlertTriangle, ArrowRight, CheckCircle, MinusCircle } from "lucide-react";
import {
  getIntegration, integrationDescription, integrationH1, integrationTitle, INTEGRATION_PRICING_SHORT, INTEGRATIONS, STATUS_LABEL,
} from "@/lib/integration-catalog";
import { allIndustryPages } from "@/lib/industry-pages";
import { stateWaiverLawPages } from "@/lib/state-waiver-laws";
import { JsonLd } from "@/components/JsonLd";
import { integrationSchemas } from "@/lib/integration-html";
import { InternalLinks } from "@/components/InternalLinks";
import { SUPPORT_SMS_DISPLAY, SUPPORT_SMS_HREF } from "@/lib/support-contact";

const List = ({ items, icon }: { items: string[]; icon: "yes" | "no" | "warn" }) => (
  <ul className="space-y-3 max-w-3xl">
    {items.map((t) => (
      <li key={t} className="flex gap-3 text-sm">
        {icon === "yes" ? <CheckCircle className="h-4 w-4 shrink-0 text-primary mt-0.5" /> : icon === "no" ? <MinusCircle className="h-4 w-4 shrink-0 text-muted-foreground mt-0.5" /> : <AlertTriangle className="h-4 w-4 shrink-0 text-yellow-600 mt-0.5" />}
        <span className="text-muted-foreground">{t}</span>
      </li>
    ))}
  </ul>
);

export default function IntegrationDetailPage() {
  const { platformSlug = "" } = useParams<{ platformSlug: string }>();
  const p = getIntegration(platformSlug);
  if (!p) return <Navigate to="/integrations" replace />;
  const related = INTEGRATIONS.filter((i) => i.slug !== p.slug && i.status === p.status).slice(0, 4);

  return (
    <SeoPageLayout metaTitle={integrationTitle(p)} metaDescription={integrationDescription(p)} canonicalPath={`/integrations/${p.slug}`}>
      <JsonLd data={integrationSchemas(p)} />

      <nav aria-label="Breadcrumb" className="container max-w-4xl pt-6 text-xs text-muted-foreground">
        <Link to="/" className="hover:text-foreground">Home</Link> / <Link to="/integrations" className="hover:text-foreground">Integrations</Link> / <span aria-current="page">{p.name}</span>
      </nav>

      <SeoHero badge={STATUS_LABEL[p.status]} h1={integrationH1(p)} subtitle={`For ${p.audience}`} description={p.summary} />

      <SeoSection title="How It Connects" muted>
        <dl className="grid sm:grid-cols-[10rem_1fr] gap-x-6 gap-y-3 text-sm max-w-3xl">
          <dt className="font-semibold">Status</dt><dd className="text-muted-foreground">{STATUS_LABEL[p.status]}</dd>
          <dt className="font-semibold">Method</dt><dd className="text-muted-foreground">{p.method}</dd>
          <dt className="font-semibold">Sign-in check</dt><dd className="text-muted-foreground">{p.authentication}</dd>
          {p.blocker && <><dt className="font-semibold">Why not direct</dt><dd className="text-muted-foreground">{p.blocker}</dd></>}
        </dl>
      </SeoSection>

      <SeoSection title="What You Need"><List items={p.requirements} icon="yes" /></SeoSection>

      <SeoSection title={p.status === "unavailable" ? "What Works Today" : "Setup Steps"} muted>
        <ol className="space-y-4 max-w-3xl">
          {p.setupSteps.map((s, n) => (
            <li key={s} className="flex gap-4">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground text-sm font-bold">{n + 1}</span>
              <span className="text-sm text-muted-foreground self-center">{s}</span>
            </li>
          ))}
        </ol>
        <div className="mt-8">
          {p.status === "unavailable" ? (
            <a href={SUPPORT_SMS_HREF} className="text-sm font-medium text-primary inline-flex items-center gap-1">
              Ask for a {p.name} connection: text {SUPPORT_SMS_DISPLAY} (text only) <ArrowRight className="h-3.5 w-3.5" />
            </a>
          ) : (
            <Link to={`/settings/integrations?platform=${p.platformKey}`} className="text-sm font-medium text-primary inline-flex items-center gap-1">
              Already have an account? Open {p.platformKey === "custom" ? "the Custom" : `the ${p.name}`} connection <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>
      </SeoSection>

      <SeoSection title="Details Filled In on the Waiver">
        <div className="flex flex-wrap gap-2">
          {p.fields.map((f) => <span key={f} className="rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">{f}</span>)}
        </div>
      </SeoSection>

      <SeoSection title="What Sends a Waiver Request, and What Does Not" muted>
        <div className="grid md:grid-cols-2 gap-6">
          <Card><CardContent className="pt-6"><h3 className="font-semibold mb-3 text-sm">Sends a request</h3><List items={p.triggers} icon="yes" /></CardContent></Card>
          {p.ignored.length > 0 && <Card><CardContent className="pt-6"><h3 className="font-semibold mb-3 text-sm">Ignored</h3><List items={p.ignored} icon="no" /></CardContent></Card>}
        </div>
      </SeoSection>

      <SeoSection title="Limits to Know Before You Rely on It"><List items={p.limitations} icon="warn" /></SeoSection>

      <SeoSection title="Troubleshooting" muted>
        <div className="space-y-4 max-w-3xl">
          {p.troubleshooting.map((t) => (
            <div key={t.problem}><h3 className="font-semibold text-sm mb-1">{t.problem}</h3><p className="text-sm text-muted-foreground">{t.fix}</p></div>
          ))}
        </div>
      </SeoSection>

      <SeoFaq items={p.faqs} />

      {p.docs.length > 0 && (
        <SeoSection title="Provider Documentation Used">
          <ul className="space-y-2 text-sm">
            {p.docs.map((d) => <li key={d.url}><a href={d.url} rel="noopener noreferrer nofollow" target="_blank" className="text-primary underline">{d.label}</a></li>)}
          </ul>
        </SeoSection>
      )}

      {p.matrix && (
        <SeoSection title={`${p.name} Guides by Business Type and State`} muted>
          <div className="flex flex-wrap gap-2 mb-6">
            {allIndustryPages.map((i) => <Link key={i.slug} to={`/integrations/${p.slug}/${i.slug}`} className="rounded-full border px-3 py-1.5 text-xs hover:border-primary transition-colors">{i.name}</Link>)}
          </div>
          <div className="flex flex-wrap gap-2">
            {stateWaiverLawPages.map((s) => <Link key={s.slug} to={`/integrations/${p.slug}/state/${s.slug}`} className="rounded-full border px-3 py-1.5 text-xs hover:border-primary transition-colors">{s.state}</Link>)}
          </div>
        </SeoSection>
      )}

      <SeoCta headline={p.status === "unavailable" ? "Start collecting waivers with a link or QR code" : `Set up ${p.name} waivers`} subtext={INTEGRATION_PRICING_SHORT} />

      <div className="container max-w-4xl pb-8 flex flex-wrap gap-x-6 gap-y-2 text-sm">
        <Link to="/integrations" className="text-primary inline-flex items-center gap-1">All integrations <ArrowRight className="h-3.5 w-3.5" /></Link>
        {related.map((r) => <Link key={r.slug} to={`/integrations/${r.slug}`} className="text-primary">{r.name}</Link>)}
      </div>

      <InternalLinks currentSlug={`integrations-${p.slug}`} />
    </SeoPageLayout>
  );
}
