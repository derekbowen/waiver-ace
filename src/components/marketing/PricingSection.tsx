import React from 'react';
import { CheckIcon, InfoIcon } from 'lucide-react';
import { CREDIT_PACKAGES } from '@/data-marketing';
import { ENTRY_PACKAGE, SIGNUP_CREDITS, UNLIMITED_YEAR_OFFER } from '@/lib/credit-packages';
import { LinkButton } from '@/components/marketing/ui/Button';

const INCLUDED = [
'Unlimited waiver templates',
'Email, link, QR code, and group signing',
'Completion tracking and reminders',
'Audit trail and downloadable signed records',
'Team access and REST API'];


export function PricingSection() {
  // Smallest package first, straight from the shared billing configuration.
  const packages = [...CREDIT_PACKAGES].sort((a, b) => a.price - b.price);

  return (
    <section id="pricing" className="border-b border-hairline bg-surface" aria-labelledby="pricing-heading">
      <div className="mx-auto max-w-content px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
        <div className="max-w-2xl">
          <h2 id="pricing-heading" className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Pay for signatures, not seats
          </h2>
          <p className="mt-3 text-base leading-relaxed text-ink-muted">
            There is no monthly subscription. Start with {SIGNUP_CREDITS} free credits, then top up only when you need
            more. One credit is used each time a waiver is completed, and credits do not expire.
          </p>
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <div className="rounded-2xl border-2 border-brand bg-brand-soft p-6 shadow-raised" data-testid="free-offer-card">
            <span className="rounded-full bg-brand px-2.5 py-1 text-xs font-semibold text-ink-inverse">
              Start here
            </span>
            <p className="mt-5 font-display text-4xl font-bold text-ink">{SIGNUP_CREDITS} free credits</p>
            <p className="mt-1 text-sm text-ink-muted">
              $0 to start · every new account · no credit card required · credits never expire
            </p>
            <ul className="mt-5 space-y-2.5">
              {INCLUDED.map((item) =>
              <li key={item} className="flex gap-2.5 text-sm text-ink">
                  <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
                  {item}
                </li>
              )}
            </ul>
            <LinkButton to="/signup" size="lg" className="mt-6 w-full">
              Start free
            </LinkButton>
            <p className="mt-3 text-center text-xs text-ink-muted">
              Need more later? Packages start at ${ENTRY_PACKAGE.price} for {ENTRY_PACKAGE.credits.toLocaleString()}{' '}
              credits.
            </p>
          </div>

          <div>
            <h3 className="font-display text-sm font-semibold text-ink">When you need more</h3>
            <ul
              className="mt-3 divide-y divide-hairline overflow-hidden rounded-xl border border-hairline"
              data-testid="paid-packages">
              {packages.map((pkg, i) =>
              <li key={pkg.credits} className="flex flex-wrap items-center justify-between gap-3 bg-surface px-5 py-4">
                  <div>
                    <p className="text-sm font-semibold text-ink">
                      {pkg.credits.toLocaleString()} credits
                      {i === 0 &&
                    <span className="ml-2 rounded-full bg-sunken px-2 py-0.5 text-xs font-medium text-ink-muted">
                          Entry package
                        </span>
                    }
                      {pkg.recommended &&
                    <span className="ml-2 rounded-full bg-sunken px-2 py-0.5 text-xs font-medium text-ink-muted">
                          Most popular
                        </span>
                    }
                    </p>
                    <p className="text-sm text-ink-muted">{pkg.perSignature} per signature · never expires</p>
                  </div>
                  <p className="font-display text-lg font-bold text-ink">${pkg.price}</p>
                </li>
              )}
            </ul>

            <div
              className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand bg-brand-soft px-5 py-4"
              data-testid="unlimited-year-public">
              <div>
                <p className="text-sm font-semibold text-ink">Unlimited year</p>
                <p className="text-sm text-ink-muted">
                  Unlimited signed waivers and E-Signatures for {UNLIMITED_YEAR_OFFER.days} days · one payment, no renewal
                </p>
              </div>
              <p className="font-display text-lg font-bold text-ink">${UNLIMITED_YEAR_OFFER.price.toLocaleString('en-US')}</p>
            </div>

            <div className="mt-5 flex gap-3 rounded-xl border border-hairline bg-canvas p-4">
              <InfoIcon className="mt-0.5 h-4 w-4 shrink-0 text-ink-subtle" aria-hidden="true" />
              <div className="text-sm leading-relaxed text-ink-muted">
                <p className="font-semibold text-ink">What actually uses a credit</p>
                <p className="mt-1">
                  A credit is consumed when a waiver reaches completed status. Drafts, views, reminders, and expired
                  unsigned waivers do not consume standard credits. Group signing uses one credit per completed signer.
                  Branding, photo capture, and safety videos add 1 credit each. Printed QR signs cost 5 credits,
                  manual uploads cost 2, Contract Scanner costs 10, and Listing Analyzer costs 40.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>);

}
