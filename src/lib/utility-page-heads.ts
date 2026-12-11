import { SIGNUP_CREDITS } from "./credit-packages";
import type { SeoHead } from "./seo-head";

/**
 * Public screens that are not content pages (sign-up, sign-in, lookups, embeds). The build writes a
 * first-load file for each with these head tags, so none of them is served with the homepage's
 * title, description and address. Only sign-up is meant to appear in search results.
 */
export const UTILITY_PAGE_HEADS: SeoHead[] = [
  {
    canonicalPath: "/signup",
    title: `Create Your Free RentalWaivers Account | ${SIGNUP_CREDITS} Free Credits`,
    description: `Sign up for RentalWaivers and send your first waiver in minutes. New accounts start with ${SIGNUP_CREDITS} free credits, with no card and no monthly fee.`,
  },
  {
    canonicalPath: "/login",
    title: "Sign In | RentalWaivers",
    description: "Sign in to your RentalWaivers account to send waivers, check guests in and download signed PDFs.",
    noindex: true,
  },
  {
    canonicalPath: "/forgot-password",
    title: "Forgot Your Password? | RentalWaivers",
    description: "Enter your account email and RentalWaivers will send you a link to choose a new password.",
    noindex: true,
  },
  {
    canonicalPath: "/reset-password",
    title: "Choose a New Password | RentalWaivers",
    description: "Set a new password for your RentalWaivers account using the link from your reset email.",
    noindex: true,
  },
  {
    canonicalPath: "/find-my-waiver",
    title: "Find My Waiver | RentalWaivers",
    description: "Look up a waiver you signed with a business that uses RentalWaivers.",
    noindex: true,
  },
  {
    canonicalPath: "/my-waivers",
    title: "My Waivers | RentalWaivers",
    description: "View and download the waivers you have signed through RentalWaivers.",
    noindex: true,
  },
  {
    canonicalPath: "/unsubscribe",
    title: "Email Preferences | RentalWaivers",
    description: "Stop receiving emails from RentalWaivers at this address.",
    noindex: true,
  },
  {
    canonicalPath: "/app",
    title: "RentalWaivers Mobile App",
    description: "Open the RentalWaivers app to send waivers and check guests in from your phone.",
    noindex: true,
  },
  {
    canonicalPath: "/embed/generator",
    title: "Embedded Waiver Generator | RentalWaivers",
    description: "The RentalWaivers waiver generator, as it appears when embedded on another website.",
    noindex: true,
  },
  {
    canonicalPath: "/embed/sign",
    title: "Embedded Waiver Signing | RentalWaivers",
    description: "The RentalWaivers signing form, as it appears when embedded on another website.",
    noindex: true,
  },
];
