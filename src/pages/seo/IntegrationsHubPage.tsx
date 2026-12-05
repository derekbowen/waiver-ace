import { Link } from "react-router-dom";
import { SeoPageLayout, SeoHero, SeoSection, SeoFaq, SeoCta } from "@/components/SeoPageLayout";
import { Card, CardContent } from "@/components/ui/card";
import { ArrowRight } from "lucide-react";
import { HUB, INTEGRATIONS, INTEGRATION_PRICING_SHORT, STATUS_LABEL, type IntegrationStatus } from "@/lib/integration-catalog";
import { JsonLd } from "@/components/JsonLd";
import { hubFaq, hubSchemas } from "@/lib/integration-html";
import { InternalLinks } from "@/components/InternalLinks";

const GROUPS: { status: IntegrationStatus; title: string; blurb: string }[] = [
  { status: "direct", title: "Direct Connections", blurb: "The booking system sends each booking straight to RentalWaivers." },
  { status: "middleware", title: "Through Zapier, Make or Your Own Code", blurb: "No direct connection exists. A workflow or script you run passes bookings on." },
  { status: "unavailable", title: "Not Available Yet", blurb: "No connection today. Each page explains why and what operators do instead." },
];

export default function IntegrationsHubPage() {
  return (
    <SeoPageLayout metaTitle={HUB.title} metaDescription={HUB.description} canonicalPath={HUB.path}>
      <JsonLd data={hubSchemas()} />
      <SeoHero badge="Integrations" h1={HUB.h1} subtitle="What connects, how, and what does not yet" description={HUB.intro} />

      {GROUPS.map((g, n) => (
        <SeoSection key={g.status} title={g.title} muted={n % 2 === 0}>
          <p className="text-sm text-muted-foreground mb-6 max-w-3xl">{g.blurb}</p>
          <div className="grid sm:grid-cols-2 gap-4">
            {INTEGRATIONS.filter((i) => i.status === g.status).map((p) => (
              <Link key={p.slug} to={`/integrations/${p.slug}`} className="group">
                <Card className="h-full transition-colors group-hover:border-primary">
                  <CardContent className="pt-6">
                    <h3 className="font-semibold mb-1">{p.name}</h3>
                    <p className="text-xs text-muted-foreground mb-2">{STATUS_LABEL[p.status]} · {p.method}</p>
                    <p className="text-sm text-muted-foreground mb-3">{p.summary.split(". ")[0]}.</p>
                    <span className="text-sm font-medium text-primary inline-flex items-center gap-1">{p.name} guide <ArrowRight className="h-3.5 w-3.5" /></span>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        </SeoSection>
      ))}

      <SeoFaq items={hubFaq} />
      <SeoCta headline="Set up your first connection" subtext={INTEGRATION_PRICING_SHORT} />
      <InternalLinks currentSlug="integrations" />
    </SeoPageLayout>
  );
}
