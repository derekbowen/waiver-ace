import { useRef, useState } from "react";
import { Upload, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { logoPath, validateLogo } from "@/lib/logo-upload";
import { toast } from "sonner";

export function LogoUpload({ orgId, onUploaded, onBusyChange }: { orgId: string; onUploaded: (url: string) => void; onBusyChange: (busy: boolean) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function upload(file: File) {
    const invalid = validateLogo(file);
    if (invalid) { setError(invalid); return; }
    setError(""); setBusy(true); onBusyChange(true);
    let path: string | undefined;
    try {
      path = logoPath(orgId, file.type);
      const { error: uploadError } = await supabase.storage.from("org-logos").upload(path, file, { contentType: file.type, upsert: false });
      if (uploadError) throw uploadError;
      const { data: base } = supabase.storage.from("org-logos").getPublicUrl(path);
      const origin = new URL(base.publicUrl).origin;
      const url = `${origin}/functions/v1/business-logo?path=${encodeURIComponent(path)}`;
      const { data, error: saveError } = await supabase.from("organizations").update({ logo_url: url }).eq("id", orgId).select("id").single();
      if (saveError || !data) throw saveError || new Error("Logo could not be saved");
      onUploaded(url); toast.success("Logo uploaded and saved");
    } catch {
      if (path) await supabase.storage.from("org-logos").remove([path]);
      setError("Unable to upload your logo. Check that you are a business administrator and try again.");
    } finally { setBusy(false); onBusyChange(false); }
  }
  return <div className="space-y-2">
    <input ref={input} type="file" aria-label="Upload business logo" accept="image/png,image/jpeg,image/webp" className="hidden" disabled={busy} onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void upload(file); }} />
    <Button type="button" variant="outline" disabled={busy} onClick={() => input.current?.click()} className="gap-2">
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} {busy ? "Uploading..." : "Upload Logo"}
    </Button>
    <p className="text-xs text-muted-foreground">PNG, JPG, or WebP · Up to 5 MB</p>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </div>;
}