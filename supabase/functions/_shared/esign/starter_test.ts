import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { STARTER_TEMPLATE_ID, starterFields, starterPdf, starterSummary } from "./starter.ts";
import { createTemplateStore } from "./templates.ts";
import { inspectPdf } from "../../esign/pdf.ts";
import { ESIGN_FIELD_TYPES } from "../../esign/policy.ts";

Deno.test("the ready-made page is one readable letter page whose single signer has a required signature", async () => {
  assertEquals(await inspectPdf(await starterPdf()), [{ width: 612, height: 792, rotation: 0 }]);
  const fields = starterFields();
  assertEquals(fields.some((f) => f.type === "signature" && f.required && f.signer === 1), true);
  for (const f of fields) {
    assertEquals((ESIGN_FIELD_TYPES as readonly string[]).includes(f.type), true);
    assertEquals(f.page === 1 && f.x >= 0 && f.y >= 0 && f.x + f.w <= 1 && f.y + f.h <= 1, true);
  }
  assertEquals(starterSummary().field_count, fields.length);
});

Deno.test("every account lists the ready-made page, gets its own copy, and cannot delete it", async () => {
  const uploads: string[] = [], removed: string[][] = [];
  const bucket = {
    list: async () => ({ data: [], error: null }),
    download: async () => ({ data: null, error: new Error("missing") }),
    upload: async (key: string) => { uploads.push(key); return { error: null }; },
    remove: async (keys: string[]) => { removed.push(keys); return { error: null }; },
  };
  const store = createTemplateStore({ storage: { from: () => bucket } } as any);
  assertEquals((await store.list("org-a")).map((t) => t.id), [STARTER_TEMPLATE_ID]);
  const made = await store.instantiate("org-a", STARTER_TEMPLATE_ID, "req-1");
  assertEquals(uploads, [made!.source.storage_key]);
  assertEquals(made!.source.storage_key.startsWith("org-a/req-1/source-"), true);
  assertEquals(made!.template.fields.length, 4);
  assertEquals(await store.remove("org-a", STARTER_TEMPLATE_ID), false);
  assertEquals(removed, []);
});
