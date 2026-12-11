import { Link } from "react-router-dom";
import { SeoPageLayout, SeoSection, SeoFaq, SeoCta, ComparisonTable } from "@/components/SeoPageLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Download, Shield, Clock, CheckCircle, ArrowRight, FileText, Smartphone } from "lucide-react";
import { InternalLinks } from "@/components/InternalLinks";
import { JsonLd } from "@/components/JsonLd";
import { breadcrumbSchema, faqSchema, howToSchema } from "@/lib/structured-data";
import heroPoster from "@/assets/hero-lifestyle.jpg";

const PDF = "/templates/rental-liability-waiver-template.pdf";

const faqItems = [
  {
    question: "What is a rental waiver?",
    answer:
      "A rental waiver is a signed agreement in which the renter acknowledges the risks of the property or equipment they are renting and releases the owner from liability for injuries covered by the waiver. It is separate from the rental agreement, which covers dates, payment, and conditions of use.",
  },
  {
    question: "Can I use this as a release of liability for a rental property?",
    answer:
      "Yes. The template works as a release of liability waiver for a vacation home, short-term rental, pool, or event space, and equally for rented equipment. Name the property and its specific hazards — pool, hot tub, stairs, dock, fire pit — because specific wording is stronger than generic wording.",
  },
  {
    question: "Is this the same as an apartment liability waiver fee or a renters insurance waiver?",
    answer:
      "No. Some apartment communities charge a monthly liability waiver fee in place of requiring renters insurance; that is a lease program between a landlord and a long-term tenant. The waiver on this page is a release form that guests and customers sign before a short-term rental of property or equipment.",
  },
  {
    question: "Is there a free rental liability waiver template?",
    answer:
      "Yes. You can download our free rental liability waiver template as a PDF on this page — no email required. It includes assumption of risk, release of liability, minors and guardian clauses, damage responsibility, and indemnification.",
  },
  {
    question: "Is a rental liability waiver legally enforceable?",
    answer:
      "In most states a clearly written waiver protects the owner against ordinary negligence claims. It generally will not protect against gross negligence or willful misconduct, and a few states limit waivers further. Have an attorney licensed in your state review your final version.",
  },
  {
    question: "Should renters sign on paper or digitally?",
    answer:
      "Digital signing is stronger evidence. A paper waiver can be lost, smudged, or disputed. A digital waiver records the timestamp, IP address, and device alongside the signature, producing a tamper-proof PDF audit trail.",
  },
  {
    question: "How much does rental waiver software cost?",
    answer:
      "Many waiver platforms charge a monthly subscription whether or not you rent anything that month. RentalWaivers has no monthly fee: you pay per signed waiver, as low as 6.25¢ each, and your first 100 credits are free.",
  },
  {
    question: "What kinds of rental businesses use this waiver?",
    answer:
      "Vacation rentals and short-term rentals, bounce house and party rentals, boat, kayak and jet ski rentals, ATV and powersports rentals, bike and e-bike rentals, and tool or equipment rental yards.",
  },
  {
    question: "Does every renter in the group need to sign?",
    answer:
      "At minimum the person who booked signs and accepts responsibility for the whole party, with minors listed by name. For higher-risk activities, having every adult sign gives the strongest protection — group signing links do this in one send.",
  },
];

export default function RentalLiabilityWaiverPage() {
  const url = "https://www.rentalwaivers.com/p/rental-liability-waiver";

  return (
    <SeoPageLayout
      metaTitle="Rental Liability Waiver & Release Form (Free PDF Template)"
      metaDescription="Free rental liability waiver and release form for rental property or equipment: 9 clauses plus sample wording. Download the PDF or have renters sign by phone."
      canonicalPath="/p/rental-liability-waiver"
    >
      <JsonLd
        data={[
          breadcrumbSchema([
            { name: "Home", url: "https://www.rentalwaivers.com/" },
            { name: "Rental Liability Waiver", url },
          ]),
          faqSchema(faqItems),
          howToSchema({
            name: "How to create a rental liability waiver",
            description: "Create, customize, and collect a rental liability waiver for any rental business.",
            totalTimeISO: "PT10M",
            steps: [
              { name: "Download the free template", text: "Start from the free rental liability waiver PDF template on this page." },
              { name: "Customize it", text: "Name your specific property, equipment, and hazards. Generic language is weaker than specific language." },
              { name: "Have it reviewed", text: "Have an attorney licensed in your state review the final wording." },
              { name: "Collect signatures digitally", text: "Upload it to RentalWaivers and send a signing link, QR code, or kiosk waiver. Renters sign in 60 seconds and you get a tamper-proof PDF." },
            ],
          }),
        ]}
      />

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0">
          <img src={heroPoster} alt="" className="h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-b from-black/75 via-black/55 to-background" />
        </div>
        <div className="relative container max-w-5xl py-20 md:py-28 text-center">
          <span className="inline-block rounded-full border border-white/30 bg-white/10 px-4 py-1.5 text-xs font-semibold uppercase tracking-widest text-white mb-6">
            Free Template + Digital Signing
          </span>
          <h1 className="font-heading text-4xl md:text-6xl font-bold text-white tracking-tight mb-6">
            Rental Liability Waiver
          </h1>
          <p className="text-lg md:text-xl text-white/80 max-w-2xl mx-auto mb-4">
            A rental liability waiver is the signed agreement where your renter accepts the risks of your property or
            equipment and releases you from liability for covered injuries.
          </p>
          <p className="text-base text-white/70 max-w-2xl mx-auto mb-8">
            Use it as a release of liability form for a vacation rental, pool, or event space, or for rented equipment.
            Download the free PDF template below — or skip the paperwork and have renters sign on their phone in 60
            seconds for as low as 6.25¢ a waiver, with no monthly fee.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <Button asChild size="lg" className="text-base">
              <a href={PDF} download>
                <Download className="mr-2 h-4 w-4" /> Download Free PDF Template
              </a>
            </Button>
            <Button
              asChild
              size="lg"
              variant="outline"
              className="text-base bg-white/10 border-white/30 text-white hover:bg-white/20"
            >
              <Link to="/signup">
                Send Waivers Digitally <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
          </div>
          <div className="mt-8 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-white/70">
            <span className="flex items-center gap-1.5"><CheckCircle className="h-4 w-4" /> No email required</span>
            <span className="flex items-center gap-1.5"><Clock className="h-4 w-4" /> Signs in 60 seconds</span>
            <span className="flex items-center gap-1.5"><Shield className="h-4 w-4" /> Tamper-proof audit trail</span>
          </div>
        </div>
      </section>

      <SeoSection title="What a Rental Liability Waiver Includes" muted>
        <div className="space-y-4 text-sm text-muted-foreground max-w-3xl">
          <p>
            Every enforceable rental waiver does four things: it identifies the specific risks, it states that the
            renter accepts them, it releases the owner from liability for covered claims, and it is signed with proof of
            who signed and when. The free template below contains all nine standard clauses:
          </p>
        </div>
        <div className="grid md:grid-cols-3 gap-4 mt-6">
          {[
            { t: "Assumption of risk", d: "The renter acknowledges the specific hazards of your property or equipment." },
            { t: "Release of liability", d: "Releases you from claims arising from ordinary negligence, to the extent state law allows." },
            { t: "Minors & guardians", d: "Names each minor in the party and records the guardian's acceptance of responsibility." },
            { t: "Rules & safety", d: "Occupancy limits, no impairment, supervision around water, fire, and machinery." },
            { t: "Damage responsibility", d: "Financial responsibility for damage beyond normal wear and tear." },
            { t: "Indemnification", d: "The renter covers costs if a claim is brought by them or their party." },
            { t: "Medical authorization", d: "Permission to arrange emergency treatment if someone is hurt." },
            { t: "Governing law", d: "The state whose law applies, plus a severability clause." },
            { t: "Signature & proof", d: "Signature, printed name, date, and contact details — plus timestamp and IP when signed digitally." },
          ].map((c) => (
            <Card key={c.t}>
              <CardContent className="pt-6">
                <FileText className="h-6 w-6 text-primary mb-3" />
                <h3 className="font-semibold mb-1.5">{c.t}</h3>
                <p className="text-sm text-muted-foreground">{c.d}</p>
              </CardContent>
            </Card>
          ))}
        </div>
        <div className="mt-6">
          <Button asChild variant="outline">
            <a href={PDF} download>
              <Download className="mr-2 h-4 w-4" /> Download the free rental liability waiver (PDF)
            </a>
          </Button>
        </div>
      </SeoSection>

      <SeoSection title="Sample Rental Liability Waiver Wording">
        <div className="space-y-4 text-sm text-muted-foreground max-w-3xl">
          <p>
            Below is example wording for the two most important clauses. Replace the bracketed parts with your own
            business, equipment and hazards. Specific wording holds up better than generic wording.
          </p>
          <blockquote className="border-l-4 border-primary pl-4 text-foreground">
            <strong>Assumption of risk.</strong> I understand that using [the rented property or equipment] involves
            risks, including [list specific hazards, such as falls, water, moving parts or weather], and I voluntarily
            accept these risks for myself and every member of my party.
          </blockquote>
          <blockquote className="border-l-4 border-primary pl-4 text-foreground">
            <strong>Release of liability.</strong> To the fullest extent allowed by [state] law, I release [business
            name], its owners and staff from claims for injury, loss or damage arising from ordinary negligence during
            my rental period.
          </blockquote>
          <p>
            This is sample language, not legal advice. Waivers generally do not cover gross negligence, and some states
            limit them further. Have an attorney licensed in your state review your final version, and keep your
            insurance in place: a waiver does not replace it.
          </p>
        </div>
      </SeoSection>

      <SeoSection title="Rental Property or Rental Equipment: Which Waiver Do You Need?" muted>
        <div className="grid md:grid-cols-2 gap-4">
          <Card>
            <CardContent className="pt-6 space-y-2 text-sm text-muted-foreground">
              <h3 className="font-semibold text-foreground">Release of liability for a rental property</h3>
              <p>
                For vacation homes, short-term rentals, pools, and event spaces. The guest who booked signs before
                arrival and accepts the risks of the property itself — pool, hot tub, stairs, dock, fire pit — for
                everyone in their party.
              </p>
              <Link to="/p/vacation-rental-waiver" className="inline-flex items-center font-medium text-primary hover:underline">
                Vacation rental waiver <ArrowRight className="ml-1 h-4 w-4" />
              </Link>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-6 space-y-2 text-sm text-muted-foreground">
              <h3 className="font-semibold text-foreground">Liability waiver for rental equipment</h3>
              <p>
                For bounce houses, boats, bikes, ATVs, and tools. Each renter or driver signs before pickup, accepts
                the risks of using the equipment, and takes responsibility for damage beyond normal wear.
              </p>
              <Link to="/waiver-templates" className="inline-flex items-center font-medium text-primary hover:underline">
                Waiver templates by activity <ArrowRight className="ml-1 h-4 w-4" />
              </Link>
            </CardContent>
          </Card>
        </div>
        <p className="mt-6 text-sm text-muted-foreground max-w-3xl">
          Looking for the monthly liability waiver fee on an apartment lease, or a renters insurance waiver? That is a
          separate landlord program for long-term tenants, not this form. This waiver is for guests and customers of
          short-term rentals.
        </p>
      </SeoSection>

      <SeoSection title="How to Put Your Rental Waiver to Work">
        <ol className="grid sm:grid-cols-2 gap-4">
          {[
            { t: "Download the free template", d: "Start from the rental liability waiver PDF on this page. No email required." },
            { t: "Customize it", d: "Name your property or equipment and its specific hazards, plus your business name and state." },
            { t: "Have it reviewed", d: "Ask an attorney licensed in your state to check the final wording." },
            { t: "Collect signatures before the rental", d: "Create a free account, add your waiver, and send a signing link or post a QR code. Your first 100 credits are free." },
          ].map((step, i) => (
            <li key={step.t} className="flex gap-4 rounded-lg border bg-card p-4">
              <span className="font-heading text-2xl font-bold text-primary">{i + 1}</span>
              <div>
                <h3 className="font-semibold mb-1">{step.t}</h3>
                <p className="text-sm text-muted-foreground">{step.d}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="mt-6 flex flex-col sm:flex-row gap-3">
          <Button asChild>
            <Link to="/signup">
              Start free with 100 credits <ArrowRight className="ml-2 h-4 w-4" />
            </Link>
          </Button>
          <Button asChild variant="outline">
            <a href={PDF} download>
              <Download className="mr-2 h-4 w-4" /> Download the PDF
            </a>
          </Button>
        </div>
      </SeoSection>

      <SeoSection title="Paper PDF vs. Digital Rental Waiver">
        <div className="space-y-4 text-sm text-muted-foreground max-w-3xl mb-6">
          <p>
            A printed waiver is better than nothing, but it only helps if you can produce it years later and prove who
            signed it. Here is how the two compare in practice:
          </p>
        </div>
        <ComparisonTable
          headers={["", "Printed PDF waiver", "Digital rental waiver"]}
          rows={[
            ["Cost", "Free (plus printing)", "As low as 6.25¢ per signed waiver, no monthly fee"],
            ["Signed before arrival", "Rarely — signed at the counter", "Yes — link sent at booking confirmation"],
            ["Proof of who signed", "A signature on paper", "Signature + timestamp + IP + device"],
            ["Storage", "Binder or scanner", "Searchable, stored automatically"],
            ["Group & minors", "Manual, often incomplete", "Group links and named minors built in"],
            ["Lost waivers", "Common", "None — nothing to misplace"],
          ]}
        />
      </SeoSection>

      <SeoSection title="Rental Waivers by Business Type" muted>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {[
            { label: "Vacation & short-term rentals", to: "/p/vacation-rental-waiver" },
            { label: "Bounce house & party rentals", to: "/waivers/bounce-house-rental-waivers" },
            { label: "Rental waiver software", to: "/rental-waiver-software" },
            { label: "Rental agreement templates", to: "/p/rental-agreement" },
            { label: "All waiver templates", to: "/waiver-templates" },
            { label: "Waiver laws by state", to: "/waiver-laws" },
          ].map((l) => (
            <Link
              key={l.to}
              to={l.to}
              className="flex items-center justify-between rounded-lg border bg-card px-4 py-3 text-sm font-medium hover:border-primary transition-colors"
            >
              {l.label}
              <ArrowRight className="h-4 w-4 text-muted-foreground" />
            </Link>
          ))}
        </div>
      </SeoSection>

      <SeoSection title="Collect It Digitally — As low as 6.25¢ per Signed Waiver">
        <div className="bg-muted/50 rounded-lg p-6 space-y-4 text-sm text-muted-foreground">
          <p>
            Upload the template, send a link when a booking is confirmed, or post a QR code at your counter. Renters
            read, add their party and minors, and sign on their phone — no app, no printing.{" "}
            <strong className="text-foreground">Your first 100 credits are free, and there is never a monthly fee.</strong>
          </p>
          <div className="grid grid-cols-3 gap-4 text-center">
            {[
              { value: "As low as 6.25¢", label: "Per signed waiver" },
              { value: "$0", label: "Monthly fee, ever" },
              { value: "100", label: "Free credits to start" },
            ].map((s) => (
              <div key={s.label}>
                <p className="font-heading text-2xl md:text-3xl font-bold text-foreground">{s.value}</p>
                <p className="text-xs text-muted-foreground mt-1">{s.label}</p>
              </div>
            ))}
          </div>
          <p className="flex items-center gap-2 pt-2">
            <Smartphone className="h-4 w-4 text-primary" /> Average signing time: 60 seconds on a phone.
          </p>
        </div>
      </SeoSection>

      <SeoFaq items={faqItems} />

      <SeoCta
        headline="Get your rental liability waiver signed before the next rental"
        subtext="Free PDF template, or digital signing as low as 6.25¢ per waiver with no monthly fee and 100 free credits."
      />

      <InternalLinks currentSlug="rental-liability-waiver" />
    </SeoPageLayout>
  );
}
