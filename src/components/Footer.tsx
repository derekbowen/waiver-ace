import React from "react";
import { Link } from "react-router-dom";
import logo from "@/assets/logo.png";
import { FileText, Mail, MapPin, ExternalLink, MessageSquare } from "lucide-react";
import { LOWEST_UNIT_PRICE } from "@/lib/credit-packages";
import { FOUNDER_NAME, SUPPORT_SMS_DISPLAY, SUPPORT_SMS_HREF } from "@/lib/support-contact";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { EmailitSignup } from "@/components/EmailitSignup";

const waiverPages = [
  { label: "Pool Rental Waivers", slug: "pool-rental-waivers" },
  { label: "Boat Rental Waivers", slug: "boat-rental-waivers" },
  { label: "Jet Ski Waivers", slug: "jet-ski-rental-waivers" },
  { label: "Kayak Waivers", slug: "kayak-rental-waivers" },
  { label: "Airbnb Host Waivers", slug: "airbnb-host-waivers" },
  { label: "Vacation Rental Waivers", slug: "vacation-rental-waivers" },
  { label: "ATV Rental Waivers", slug: "atv-rental-waivers" },
  { label: "Bounce House Waivers", slug: "bounce-house-rental-waivers" },
  { label: "RV Rental Waivers", slug: "rv-rental-waivers" },
  { label: "Bike Rental Waivers", slug: "bike-rental-waivers" },
];

const moreWaiverPages = [
  { label: "Short-Term Rental Waivers", slug: "short-term-rental-waivers" },
  { label: "Property Manager Waivers", slug: "property-manager-waivers" },
  { label: "Golf Cart Waivers", slug: "golf-cart-rental-waivers" },
  { label: "Party Equipment Waivers", slug: "party-equipment-rental-waivers" },
  { label: "Paddleboard Waivers", slug: "paddleboard-rental-waivers" },
  { label: "Scooter Waivers", slug: "scooter-rental-waivers" },
  { label: "Equipment Rental Waivers", slug: "equipment-rental-waivers" },
  { label: "Event Rental Waivers", slug: "event-rental-waivers" },
  { label: "Hot Tub Waivers", slug: "hot-tub-rental-waivers" },
  { label: "Surfboard Waivers", slug: "surfboard-rental-waivers" },
];


export const Footer = React.forwardRef<HTMLElement>(function Footer(_, ref) {
  return (
    <footer ref={ref} className="border-t bg-card">
      <EmailitSignup />
      {/* Main footer grid */}
      <div className="container py-14">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-5">
          {/* Brand column */}
          <div className="lg:col-span-1">
            <div className="flex items-center gap-2 mb-4">
              <img src={logo} alt="Rental Waivers" className="h-8 w-8" />
              <span className="font-heading text-lg font-bold tracking-tight">Rental Waivers</span>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed mb-4">
              The lowest-cost digital waiver platform on the market. Pay per waiver, as low as {LOWEST_UNIT_PRICE}. No monthly fees, no contracts.
            </p>
            <div className="space-y-2 text-sm text-muted-foreground">
              <a className="flex items-center gap-2 hover:text-foreground transition-colors" href="mailto:hello@rentalwaivers.com">
                <Mail className="h-4 w-4 shrink-0" />
                <span>hello@rentalwaivers.com</span>
              </a>
              <a className="flex items-center gap-2 hover:text-foreground transition-colors" href={SUPPORT_SMS_HREF} data-testid="footer-text-support">
                <MessageSquare className="h-4 w-4 shrink-0" />
                <span>Text support: {SUPPORT_SMS_DISPLAY} (text only)</span>
              </a>
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 shrink-0" /> Riverside, CA
              </div>
              <p>Founded by {FOUNDER_NAME}</p>
            </div>

            {/* Social links */}
            <div className="flex items-center gap-3 mt-4">
              <a href="https://web.facebook.com/rentalwaivers" target="_blank" rel="noopener noreferrer" className="text-muted-foreground hover:text-foreground transition-colors" aria-label="Facebook">
                <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>
              </a>
              <a href="https://www.instagram.com/rentalwaivers/" target="_blank" rel="noopener noreferrer" className="text-muted-foreground hover:text-foreground transition-colors" aria-label="Instagram">
                <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24"><path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z"/></svg>
              </a>
              <a href="https://x.com/rentalwaivers" target="_blank" rel="noopener noreferrer" className="text-muted-foreground hover:text-foreground transition-colors" aria-label="X (Twitter)">
                <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>
              </a>
              <a href="https://www.tiktok.com/@rentalwaivers" target="_blank" rel="noopener noreferrer" className="text-muted-foreground hover:text-foreground transition-colors" aria-label="TikTok">
                <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24"><path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"/></svg>
              </a>
            </div>
          </div>

          {/* Product column */}
          <div>
            <h3 className="font-heading font-semibold text-sm uppercase tracking-wider mb-4 text-foreground">Product</h3>
            <ul className="space-y-2.5 text-sm">
              <li><Link to="/signup" className="text-muted-foreground hover:text-foreground transition-colors">Sign Up Free</Link></li>
              <li><Link to="/login" className="text-muted-foreground hover:text-foreground transition-colors">Sign In</Link></li>
              <li><Link to="/pricing-info" className="text-muted-foreground hover:text-foreground transition-colors">Pricing</Link></li>
              <li><Link to="/docs" className="text-muted-foreground hover:text-foreground transition-colors">API Documentation</Link></li>
              <li><Link to="/my-waivers" className="text-muted-foreground hover:text-foreground transition-colors">Customer Portal</Link></li>
              <li><Link to="/find-my-waiver" className="text-muted-foreground hover:text-foreground transition-colors">Find My Waiver</Link></li>
              <li><Link to="/contract-scanner-info" className="text-muted-foreground hover:text-foreground transition-colors">Contract Scanner</Link></li>
            </ul>
          </div>

          {/* Waiver types column */}
          <div>
            <h3 className="font-heading font-semibold text-sm uppercase tracking-wider mb-4 text-foreground">Waiver Types</h3>
            <ul className="space-y-2.5 text-sm">
              {waiverPages.map((page) =>
              <li key={page.slug}>
                  <Link to={`/waivers/${page.slug}`} className="text-muted-foreground hover:text-foreground transition-colors">
                    {page.label}
                  </Link>
                </li>
              )}
              {moreWaiverPages.map((page) =>
              <li key={page.slug}>
                  <Link to={`/waivers/${page.slug}`} className="text-muted-foreground hover:text-foreground transition-colors">
                    {page.label}
                  </Link>
                </li>
              )}
              <li>
                <Link to="/industries" className="text-primary hover:text-primary/80 transition-colors font-medium">
                  View All Industries →
                </Link>
              </li>
            </ul>
          </div>

          {/* Resources & Learn More column */}
          <div>
            <h3 className="font-heading font-semibold text-sm uppercase tracking-wider mb-4 text-foreground">Resources</h3>
            <ul className="space-y-2.5 text-sm">
              <li><Link to="/free-waiver-generator" className="text-muted-foreground hover:text-foreground transition-colors">Free Waiver Generator</Link></li>
              <li><Link to="/ios-app" className="text-muted-foreground hover:text-foreground transition-colors">iOS &amp; iPad App</Link></li>
              <li><Link to="/ai-agents" className="text-muted-foreground hover:text-foreground transition-colors">AI Agents (MCP)</Link></li>
              <li><Link to="/waiver-software" className="text-muted-foreground hover:text-foreground transition-colors">Waiver Software</Link></li>
              <li><Link to="/rental-waiver-software" className="text-muted-foreground hover:text-foreground transition-colors">Rental Waiver Software</Link></li>
              <li><Link to="/waiver-templates" className="text-muted-foreground hover:text-foreground transition-colors">Waiver Templates</Link></li>
              <li><Link to="/waiver-laws" className="text-muted-foreground hover:text-foreground transition-colors">Waiver Laws by State</Link></li>
              <li><Link to="/industries" className="text-muted-foreground hover:text-foreground transition-colors">Industries</Link></li>
              <li><Link to="/integrations" className="text-muted-foreground hover:text-foreground transition-colors">Integrations (Hostaway, Guesty…)</Link></li>
              <li><Link to="/p/rental-liability-waiver" className="text-muted-foreground hover:text-foreground transition-colors">Free Waiver PDF</Link></li>
              <li><Link to="/docs" className="text-muted-foreground hover:text-foreground transition-colors">API Reference</Link></li>
              <li><Link to="/blog" className="text-muted-foreground hover:text-foreground transition-colors">Blog</Link></li>
              <li><Link to="/updates" className="text-muted-foreground hover:text-foreground transition-colors">Product Updates</Link></li>
            </ul>

            <h3 className="font-heading font-semibold text-sm uppercase tracking-wider mb-4 mt-8 text-foreground">Compare</h3>
            <ul className="space-y-2.5 text-sm">
              <li><Link to="/compare" className="text-muted-foreground hover:text-foreground transition-colors">Compare Waiver Software</Link></li>
              <li><Link to="/alternatives/smartwaiver-alternative" className="text-muted-foreground hover:text-foreground transition-colors">vs Smartwaiver</Link></li>
              <li><Link to="/alternatives/waiverforever-alternative" className="text-muted-foreground hover:text-foreground transition-colors">vs WaiverForever</Link></li>
              <li><Link to="/alternatives/waiverfile-alternative" className="text-muted-foreground hover:text-foreground transition-colors">vs WaiverFile</Link></li>
              <li><Link to="/alternatives/waiversign-alternative" className="text-muted-foreground hover:text-foreground transition-colors">vs WaiverSign</Link></li>
              <li><Link to="/alternatives/jotform-waiver-alternative" className="text-muted-foreground hover:text-foreground transition-colors">vs Jotform</Link></li>
              <li><Link to="/alternatives/docusign-waiver-alternative" className="text-muted-foreground hover:text-foreground transition-colors">vs DocuSign</Link></li>
              <li><Link to="/alternatives/pandadoc-waiver-alternative" className="text-muted-foreground hover:text-foreground transition-colors">vs PandaDoc</Link></li>
              <li><Link to="/alternatives/wherewolf-alternative" className="text-muted-foreground hover:text-foreground transition-colors">vs Wherewolf</Link></li>
            </ul>
          </div>

          {/* Legal & Company column */}
          <div>
            <h3 className="font-heading font-semibold text-sm uppercase tracking-wider mb-4 text-foreground">Company</h3>
            <ul className="space-y-2.5 text-sm">
              <li><Link to="/terms" className="text-muted-foreground hover:text-foreground transition-colors">Terms of Service</Link></li>
              <li><Link to="/privacy" className="text-muted-foreground hover:text-foreground transition-colors">Privacy Policy</Link></li>
              <li><button type="button" onClick={() => import("@/lib/google-ads").then(m => m.openCookieSettings())} className="text-muted-foreground hover:text-foreground transition-colors">Cookie settings</button></li>
              <li>
                <a href="https://10000solutions.com" target="_blank" rel="noopener noreferrer" className="text-muted-foreground hover:text-foreground transition-colors inline-flex items-center gap-1">
                  10,000 Solutions LLC <ExternalLink className="h-3 w-3" />
                </a>
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* Bottom bar */}
      <div className="border-t">
        <div className="container py-6">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="text-xs text-muted-foreground space-y-1">
              <p>&copy; {new Date().getFullYear()} Rental Waivers — a product of <a href="https://10000solutions.com" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-foreground transition-colors">10,000 Solutions LLC</a>. All rights reserved.</p>
              <p>Rental Waivers is a product of 10,000 Solutions LLC, 7785 Halbrook Terrace, Riverside, CA 92509.</p>
            </div>
            <div className="flex items-center gap-4 text-xs text-muted-foreground">
              <LanguageSwitcher variant="outline" />
              <Link to="/terms" className="hover:text-foreground transition-colors">Terms</Link>
              <Link to="/privacy" className="hover:text-foreground transition-colors">Privacy</Link>
              <a href="mailto:hello@rentalwaivers.com" className="hover:text-foreground transition-colors">Contact</a>
            </div>
          </div>
          <p className="mt-4 text-xs text-muted-foreground/60 max-w-3xl leading-relaxed">
            Rental Waivers is a document signing platform, not a law firm, and does not provide legal advice.
            Waiver templates are provided as starting points only and may not be legally enforceable in your jurisdiction.
            Consult a licensed attorney to ensure your documents meet applicable legal requirements.
          </p>
        </div>
      </div>
    </footer>);

});