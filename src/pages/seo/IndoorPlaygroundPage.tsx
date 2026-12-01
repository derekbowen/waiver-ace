import { Link } from "react-router-dom";
import { SeoPageLayout, SeoSection, SeoFaq } from "@/components/SeoPageLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ArrowRight, QrCode, Users, BadgeCheck, Coins } from "lucide-react";
import { InternalLinks } from "@/components/InternalLinks";

import { playground, PLAYGROUND_PATH } from "@/lib/indoor-playground-content";

const icons = [QrCode, Users, BadgeCheck, Coins];
const steps = playground.steps.map((s, i) => ({ ...s, icon: icons[i] }));

export default function IndoorPlaygroundPage() {
  return (
    <SeoPageLayout
      metaTitle={playground.metaTitle}
      metaDescription={playground.metaDescription}
      canonicalPath={PLAYGROUND_PATH}
    >
      <section className="container max-w-4xl py-16 text-center">
        <p className="text-sm font-medium text-primary mb-3">{playground.eyebrow}</p>
        <h1 className="text-3xl md:text-5xl font-bold mb-5">{playground.h1}</h1>
        <p className="text-lg font-semibold mb-4">{playground.answer}</p>
        <p className="text-lg text-muted-foreground max-w-2xl mx-auto">{playground.intro}</p>
      </section>

      <SeoSection title={playground.stepsTitle}>
        <div className="grid gap-4">
          {steps.map((s) => (
            <Card key={s.title}>
              <CardContent className="pt-6 flex gap-4 items-start">
                <s.icon className="h-6 w-6 text-primary shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-semibold mb-1">{s.title}</h3>
                  <p className="text-sm text-muted-foreground">{s.body}</p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
        <p className="text-xs text-muted-foreground mt-4">{playground.fictionNote}</p>
      </SeoSection>

      <SeoSection title="What it costs" muted>
        <p className="text-muted-foreground">
          No monthly subscription. Every new account gets 100 free credits, so your first 100 completed parent waivers cost nothing — however many children each one lists. After that, prepaid credit packs go as low as 6.25¢ per signed waiver with the $500 pack. Unsigned waivers use no credits. A printed QR sign is a one-time 5 credits.
        </p>
      </SeoSection>

      <SeoFaq items={[
        { question: "Do parents need a separate waiver for each child?", answer: "No. One parent or guardian adds every child to a single waiver, each with their own first and last name, and signs once." },
        { question: "Am I charged per child?", answer: "No. One credit is used per completed parent waiver, whether it lists one child or several." },
        { question: "What does my front-desk employee use?", answer: "The Check-In screen in your account. Scan the parent's pass with the device camera or type the code to confirm the waiver is signed." },
        { question: "Can parents sign before they arrive?", answer: "Yes. Share the same signing link in your booking or birthday-party confirmation so families arrive already checked in." },
      ]} />

      <section className="container max-w-3xl py-16 text-center">
        <Link to="/signup">
          <Button size="lg" className="gap-2">{playground.cta} <ArrowRight className="h-4 w-4" /></Button>
        </Link>
        <p className="text-xs text-muted-foreground mt-3">No credit card required · No monthly fee</p>
      </section>
      <InternalLinks />
    </SeoPageLayout>
  );
}
