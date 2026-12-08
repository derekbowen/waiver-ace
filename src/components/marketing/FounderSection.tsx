import React from 'react';
import { ArrowRightIcon } from 'lucide-react';
import { LinkButton } from '@/components/marketing/ui/Button';
import founderPhoto from '@/assets/derek-bowen-founder.webp.asset.json';
import { SIGNUP_CREDITS } from '@/lib/credit-packages';
import { FOUNDER_NAME, SUPPORT_SMS_DISPLAY, SUPPORT_SMS_HREF } from '@/lib/support-contact';

export function FounderSection() {
  return (
    <section className="border-b border-hairline bg-surface" aria-labelledby="founder-heading">
      <div className="mx-auto max-w-content px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
        <div className="flex flex-col gap-6 rounded-2xl border border-hairline bg-canvas p-6 sm:flex-row sm:items-start sm:gap-8 sm:p-8">
          <img
            src={founderPhoto.url}
            alt={`${FOUNDER_NAME}, founder of Rental Waivers`}
            width={112}
            height={112}
            loading="lazy"
            decoding="async"
            className="h-24 w-24 shrink-0 rounded-full border border-hairline object-cover sm:h-28 sm:w-28"
          />
          <div className="min-w-0">
            <h2 id="founder-heading" className="font-display text-xl font-bold tracking-tight text-ink sm:text-2xl">
              Built by a rental industry operator, for rental industry operators.
            </h2>
            <p className="mt-3 max-w-3xl text-base leading-relaxed text-ink-muted">
              I’m {FOUNDER_NAME}, founder of Rental Waivers. With firsthand experience in the rental and amusement
              industries, I built Rental Waivers to make collecting and managing digital liability waivers simple,
              affordable, and accessible to businesses of every size.
            </p>
            <p className="mt-3 text-base font-medium text-ink">
              Have questions? Text us directly at{' '}
              <a href={SUPPORT_SMS_HREF} className="whitespace-nowrap text-brand underline underline-offset-2">
                {SUPPORT_SMS_DISPLAY}
              </a>
              .
            </p>
            <p className="mt-2 max-w-3xl text-base leading-relaxed text-ink-muted">
              New accounts get personal setup help from Derek — text that number and he’ll help you load your waiver
              and get your first signing link live.
            </p>
            <LinkButton to="/signup" size="lg" className="mt-5 w-full whitespace-normal text-center sm:w-auto">
              Start Free — {SIGNUP_CREDITS} Waiver Credits
              <ArrowRightIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
            </LinkButton>
          </div>
        </div>
      </div>
    </section>);

}
