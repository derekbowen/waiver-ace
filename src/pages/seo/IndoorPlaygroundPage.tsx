import { Link } from "react-router-dom";
import { SeoPageLayout, SeoSection, SeoFaq } from "@/components/SeoPageLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ArrowRight, QrCode, Users, BadgeCheck, Coins } from "lucide-react";
import { InternalLinks } from "@/components/InternalLinks";

const steps = [
  { icon: QrCode, title: "1. The parent scans one QR code at your front desk", body: "Maria walks in with Leo (7), Ava (5) and Sam (3). She scans the QR sign at your counter with her own phone. No app download and no account needed." },
  { icon: Users, title: "2. She adds all three children to one waiver", body: "Maria enters her own name as the parent or guardian, then adds each child with a separate first and last name — Leo, Ava and Sam — and signs once with her finger." },
  { icon: BadgeCheck, title: "3. Your employee sees a check-in pass", body: "When Maria finishes, her phone shows a check-in pass with a code like WVR-4821-KT. Your employee scans it at the Check-In screen, or types the code, and sees the signed waiver with all three children listed." },
  { icon: Coins, title: "4. The visit uses one credit", body: "Billing is per completed parent waiver, not per child. Maria's waiver covers three kids and uses 1 credit. Optional extras such as photo capture add credits only if you turn them on." },
];

export default function IndoorPlaygroundPage() {
  return (
    <SeoPageLayout
      metaTitle="Indoor Playground & Soft Play Waiver Software | RentalWaivers"
      metaDescription="Parents scan one QR code, add every child to a single waiver and sign on their phone. One credit per completed parent waiver. Start with 100 free credits."
      canonicalPath="/industries/indoor-playground-waiver-software"
    >
      <section className="container max-w-4xl py-16 text-center">
        <p className="text-sm font-medium text-primary mb-3">Indoor Playgrounds · Soft Play · Kids Zones</p>
        <h1 className="text-3xl md:text-5xl font-bold mb-5">Digital Waivers for Indoor Playgrounds and Soft Play Centers</h1>
        <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
          A parent walks in with three kids. What do they scan, how do they add the children, what does your employee see when they finish, and how many credits does that visit use? Here is the exact front-desk flow.
        </p>
      </section>

      <SeoSection title="Parent check-in, step by step">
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
        <p className="text-xs text-muted-foreground mt-4">Maria, Leo, Ava and Sam are a fictional example family.</p>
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
        <Link to="/login">
          <Button size="lg" className="gap-2">Start with 100 free credits <ArrowRight className="h-4 w-4" /></Button>
        </Link>
        <p className="text-xs text-muted-foreground mt-3">No credit card required · No monthly fee</p>
      </section>
      <InternalLinks />
    </SeoPageLayout>
  );
}
