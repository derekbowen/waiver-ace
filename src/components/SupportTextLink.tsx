import { MessageSquare } from "lucide-react";
import { twMerge } from "tailwind-merge";
import { SUPPORT_SMS_DISPLAY, SUPPORT_SMS_HREF } from "@/lib/support-contact";

/**
 * Header link to the text-only support line. The number is always in the
 * accessible name; narrow layouts show a shorter visible label.
 */
export function SupportTextLink({ className, compactBelow = "sm", iconOnlyOnPhones = false }: { className?: string; compactBelow?: "sm" | "xl" | "2xl"; iconOnlyOnPhones?: boolean }) {
  const full = { sm: "hidden sm:inline", xl: "hidden xl:inline", "2xl": "hidden 2xl:inline" }[compactBelow];
  const short = `${{ sm: "sm:hidden", xl: "xl:hidden", "2xl": "2xl:hidden" }[compactBelow]}${iconOnlyOnPhones ? " max-sm:sr-only" : ""}`;
  return (
    <a
      href={SUPPORT_SMS_HREF}
      aria-label={`Text support at ${SUPPORT_SMS_DISPLAY} (text messages only)`}
      title="Text messages only"
      data-testid="header-text-support"
      className={twMerge("inline-flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-sm font-medium", className)}
    >
      <MessageSquare className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className={short}>Text us</span>
      <span className={full}>Text {SUPPORT_SMS_DISPLAY}</span>
    </a>
  );
}
