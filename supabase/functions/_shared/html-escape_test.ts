import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { escapeHtml, maskEmail } from "./html-escape.ts";

Deno.test("markup in a business or guest name becomes plain text", () => {
  assertEquals(escapeHtml('<a href="https://evil.example">Acme</a>'), "&lt;a href=&quot;https://evil.example&quot;&gt;Acme&lt;/a&gt;");
  assertEquals(escapeHtml("Tom & Jerry's"), "Tom &amp; Jerry&#39;s");
});
Deno.test("text escaped once is not escaped twice", () => {
  assertEquals(escapeHtml(escapeHtml("<b>A & B</b>")), escapeHtml("<b>A & B</b>"));
});
Deno.test("log lines never carry a full email address", () => {
  assertEquals(maskEmail("guest.person@example.com"), "g***@example.com");
  assertEquals(maskEmail("not-an-email"), "[redacted]");
  assertEquals(maskEmail(""), "");
});
