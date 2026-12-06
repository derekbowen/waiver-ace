import { Link, useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Footer } from "@/components/Footer";
import { SupportTextLink } from "@/components/SupportTextLink";
import { LOWEST_UNIT_PRICE } from "@/lib/credit-packages";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { FileText, ArrowRight, Shield, ChevronDown, ChevronUp, CheckCircle } from "lucide-react";
import { useState, useEffect, ReactNode } from "react";
import { faqSchema, breadcrumbSchema } from "@/lib/structured-data";
import { useReportSeoHead } from "@/lib/seo-head";

interface SeoPageLayoutProps {
  metaTitle: string;
  metaDescription: string;
  canonicalPath?: string;
  noindex?: boolean;
  children: ReactNode;
}

export function SeoPageLayout({ metaTitle, metaDescription, canonicalPath, noindex, children }: SeoPageLayoutProps) {
  const location = useLocation();
  // Always derive a canonical — default to current pathname if not provided
  const effectiveCanonicalPath = canonicalPath ?? location.pathname;
  useReportSeoHead({ title: metaTitle, description: metaDescription, canonicalPath: effectiveCanonicalPath, noindex });

  useEffect(() => {
    document.title = metaTitle;
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) metaDesc.setAttribute("content", metaDescription);
    else {
      const meta = document.createElement("meta");
      meta.name = "description";
      meta.content = metaDescription;
      document.head.appendChild(meta);
    }

    // Robots meta — noindex,nofollow when requested, else explicit index,follow
    let robotsTag = document.querySelector('meta[name="robots"]') as HTMLMetaElement | null;
    if (!robotsTag) {
      robotsTag = document.createElement("meta");
      robotsTag.name = "robots";
      document.head.appendChild(robotsTag);
    }
    // noindex,follow (never nofollow) so link equity still flows to hubs
    robotsTag.setAttribute("content", noindex ? "noindex,follow" : "index,follow,max-image-preview:large");

    // Update OG tags dynamically
    const setMeta = (property: string, content: string) => {
      let el = document.querySelector(`meta[property="${property}"]`) || document.querySelector(`meta[name="${property}"]`);
      if (el) el.setAttribute("content", content);
    };
    setMeta("og:title", metaTitle);
    setMeta("og:description", metaDescription);
    setMeta("og:url", `https://www.rentalwaivers.com${effectiveCanonicalPath}`);
    setMeta("twitter:title", metaTitle);
    setMeta("twitter:description", metaDescription);
    setMeta("twitter:url", `https://www.rentalwaivers.com${effectiveCanonicalPath}`);

    const baseUrl = `https://www.rentalwaivers.com${effectiveCanonicalPath}`;
    const params = new URLSearchParams(location.search);
    const isTranslated = !!params.get("lang") && params.get("lang") !== "en";

    // Canonical always points at the clean English URL. ?lang= variants are
    // blocked in robots.txt, so they must not be self-canonical or advertised
    // via hreflang — that produced "Alternate page with proper canonical tag"
    // and "Duplicate, Google chose different canonical" exclusions in GSC.
    let canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.appendChild(canonical);
    }
    canonical.setAttribute("href", baseUrl);
    setMeta("og:url", baseUrl);

    // Translated variants are never indexed independently
    if (isTranslated) robotsTag.setAttribute("content", "noindex,follow");

    // Remove any legacy hreflang alternates
    document.querySelectorAll('link[rel="alternate"][hreflang]').forEach((el) => el.remove());
  }, [metaTitle, metaDescription, effectiveCanonicalPath, noindex, location.search]);


  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="sticky top-0 z-50 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="container flex h-14 items-center justify-between">
          <Link to="/" className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary">
              <FileText className="h-4 w-4 text-primary-foreground" />
            </div>
            <span className="font-heading text-lg font-bold">Rental Waivers</span>
          </Link>
          <nav className="hidden xl:flex items-center gap-5 text-sm text-muted-foreground">
            <Link to="/waiver-software" className="hover:text-foreground transition-colors">Waiver Software</Link>
            <Link to="/industries" className="hover:text-foreground transition-colors">Industries</Link>
            <Link to="/waiver-templates" className="hover:text-foreground transition-colors">Templates</Link>
            <Link to="/compare" className="hover:text-foreground transition-colors">Compare</Link>
            <Link to="/waiver-laws" className="hover:text-foreground transition-colors">Waiver Laws</Link>
            <Link to="/pricing-info" className="hover:text-foreground transition-colors">Pricing</Link>
            <Link to="/contract-scanner-info" className="hover:text-foreground transition-colors">Contract Scanner</Link>
          </nav>
          <div className="flex items-center gap-2">
            <SupportTextLink compactBelow="2xl" iconOnlyOnPhones className="text-muted-foreground hover:text-foreground max-sm:px-1" />
            <LanguageSwitcher />
            <Link to="/signup">
              <Button size="sm" aria-label="Get Started Free">
                <span className="sm:hidden">Start Free</span>
                <span className="hidden sm:inline">Get Started Free</span>
              </Button>
            </Link>
          </div>
        </div>
      </header>
      <div className="flex-1">
        {children}
      </div>
      <Footer />
    </div>
  );
}

export function SeoHero({ badge, h1, subtitle, description }: { badge: string; h1: string; subtitle: string; description: string }) {
  return (
    <section className="container py-16 md:py-24 text-center max-w-4xl mx-auto">
      <div className="inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-medium mb-6 bg-primary/5 text-primary border-primary/20">
        <Shield className="h-3 w-3" /> {badge}
      </div>
      <h1 className="font-heading text-3xl md:text-5xl font-bold tracking-tight mb-4">{h1}</h1>
      <p className="text-lg md:text-xl text-muted-foreground mb-4 max-w-2xl mx-auto">{subtitle}</p>
      <p className="text-sm text-muted-foreground mb-8 max-w-2xl mx-auto">{description}</p>
      <div className="flex flex-col sm:flex-row gap-3 justify-center">
        <Link to="/signup">
          <Button size="lg" className="gap-2 w-full sm:w-auto">
            Start Free — No Monthly Fee <ArrowRight className="h-4 w-4" />
          </Button>
        </Link>
      </div>
      <p className="text-xs text-muted-foreground mt-4">No credit card required · Pay per waiver · Starting at {LOWEST_UNIT_PRICE}</p>
    </section>
  );
}

export function SeoSection({ title, children, muted }: { title: string; children: ReactNode; muted?: boolean }) {
  return (
    <section className={`py-16 ${muted ? "border-y bg-muted/30" : ""}`}>
      <div className="container max-w-4xl">
        <h2 className="font-heading text-2xl md:text-3xl font-bold mb-8">{title}</h2>
        {children}
      </div>
    </section>
  );
}

export function SeoFaq({ items }: { items: { question: string; answer: string }[] }) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <section className="border-t bg-muted/30 py-16">
      <div className="container max-w-3xl">
        <h2 className="font-heading text-2xl md:text-3xl font-bold text-center mb-10">Frequently Asked Questions</h2>
        {/* FAQ JSON-LD */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema(items)) }}
        />
        <div className="space-y-3">
          {items.map((item, i) => (
            <Card key={i} className="cursor-pointer" onClick={() => setOpen(open === i ? null : i)}>
              <CardContent className="py-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-medium text-sm">{item.question}</h3>
                  {open === i ? <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />}
                </div>
                {/* Always in the HTML so the answer is readable without JavaScript; hidden until opened. */}
                <p className={open === i ? "text-sm text-muted-foreground mt-3" : "hidden"}>{item.answer}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </section>
  );
}

export function SeoCta({ headline, subtext }: { headline: string; subtext: string }) {
  return (
    <section className="py-16 container max-w-3xl text-center">
      <h2 className="font-heading text-2xl md:text-3xl font-bold mb-3">{headline}</h2>
      <p className="text-muted-foreground mb-6">{subtext}</p>
      <Link to="/signup">
        <Button size="lg" className="gap-2">Get Started Free <ArrowRight className="h-4 w-4" /></Button>
      </Link>
    </section>
  );
}

export function ComparisonTable({ headers, rows }: { headers: string[]; rows: string[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm border rounded-lg overflow-hidden">
        <thead>
          <tr className="bg-muted">
            {headers.map((h, i) => (
              <th key={i} className="text-left py-3 px-4 font-semibold">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-t">
              {row.map((cell, j) => (
                <td key={j} className="py-3 px-4">{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
