import { Link } from "react-router-dom";
import { ArrowRight, Gift } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ENTRY_PACKAGE, SIGNUP_CREDITS } from "@/lib/credit-packages";

/** The free registration offer, shown above every public list of paid packages. */
export function FreeCreditsOffer({ className = "" }: { className?: string }) {
  return (
    <div
      data-testid="free-credits-offer"
      className={`mb-6 flex flex-col items-start gap-4 rounded-xl border-2 border-primary bg-primary/5 p-5 text-left sm:flex-row sm:items-center sm:justify-between ${className}`}
    >
      <div className="flex gap-3">
        <Gift className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
        <div>
          <p className="font-heading text-lg font-bold">Start free: {SIGNUP_CREDITS} waiver credits with every new account</p>
          <p className="mt-1 text-sm text-muted-foreground">
            No credit card required. When you need more, packages start at ${ENTRY_PACKAGE.price} for{" "}
            {ENTRY_PACKAGE.credits.toLocaleString("en-US")} credits ({ENTRY_PACKAGE.perWaiver} each).
          </p>
        </div>
      </div>
      <Button asChild className="w-full shrink-0 gap-2 sm:w-auto">
        <Link to="/signup">
          Start Free <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </Button>
    </div>
  );
}
