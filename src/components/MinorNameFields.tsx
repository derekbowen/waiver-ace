import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { X } from "lucide-react";
import type { MinorDetails } from "@/lib/minor-details";

type Props = {
  value: MinorDetails;
  index: number;
  error?: string;
  onChange: (field: keyof MinorDetails, value: string) => void;
  onRemove: () => void;
};

export function MinorNameFields({ value, index, error, onChange, onRemove }: Props) {
  const prefix = `minor-${index}`;
  return (
    <div className="space-y-2 border-b pb-3 last:border-b-0">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">Child {index + 1}</span>
        <Button type="button" variant="ghost" size="icon" aria-label={`Remove child ${index + 1}`} title={`Remove child ${index + 1}`} onClick={onRemove}>
          <X className="h-4 w-4" />
        </Button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {(["firstName", "lastName"] as const).map((field) => (
          <div key={field} className="space-y-1 min-w-0">
            <Label htmlFor={`${prefix}-${field}`}>{field === "firstName" ? "First name" : "Last name"} *</Label>
            <Input id={`${prefix}-${field}`} value={value[field]} required maxLength={100} autoComplete="off"
              onChange={(event) => onChange(field, event.target.value)} aria-invalid={!!error}
              aria-describedby={error ? `${prefix}-error` : undefined} />
          </div>
        ))}
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${prefix}-age`}>Age (optional)</Label>
        <Input id={`${prefix}-age`} value={value.age} inputMode="numeric" maxLength={2} className="w-20"
          onChange={(event) => onChange("age", event.target.value.replace(/\D/g, ""))} />
      </div>
      {error && <p id={`${prefix}-error`} className="text-xs text-destructive" role="alert">{error}</p>}
    </div>
  );
}