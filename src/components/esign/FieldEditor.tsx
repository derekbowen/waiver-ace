import { useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, CalendarDays, CheckSquare, Maximize2, Minimize2, PenLine, Trash2, Type, User, CaseUpper } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import type { PDFDocumentProxy } from "@/lib/esign-pdf";
import {
  ESIGN_MAX_FIELDS, FIELD_KINDS, createField, fieldLabel, moveBox, resizeBox,
  type EsignBox, type EsignField, type EsignFieldType, type EsignPage, type EsignRecipient,
} from "@/lib/esign";
import { PdfPageView } from "./PdfPageView";

const ICONS: Record<EsignFieldType, typeof PenLine> = {
  signature: PenLine, initials: CaseUpper, date_signed: CalendarDays, full_name: User, text: Type, checkbox: CheckSquare,
};
/** One colour per recipient, from the design tokens, so it is always clear whose field is whose. */
export const RECIPIENT_COLORS = ["var(--primary)", "var(--terracotta)", "var(--success)"];
const STEP = 0.005;

interface Props {
  doc: PDFDocumentProxy;
  pages: EsignPage[];
  recipients: EsignRecipient[];
  fields: EsignField[];
  onChange: (fields: EsignField[]) => void;
}

export function FieldEditor({ doc, pages, recipients, fields, onChange }: Props) {
  const [recipientId, setRecipientId] = useState(recipients[0]?.id ?? "");
  const [placing, setPlacing] = useState<EsignFieldType | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [centrePage, setCentrePage] = useState(1);
  const drag = useRef<{ id: string; mode: "move" | "resize"; startX: number; startY: number; box: EsignBox; rect: DOMRect } | null>(null);

  const activeRecipient = recipients.find((r) => r.id === recipientId) ?? recipients[0];
  const selected = fields.find((f) => f.id === selectedId) ?? null;
  const colorOf = (id: string) => RECIPIENT_COLORS[Math.max(0, recipients.findIndex((r) => r.id === id)) % RECIPIENT_COLORS.length];
  const nameOf = (id: string) => recipients.find((r) => r.id === id)?.name.trim() || "Recipient";
  const full = fields.length >= ESIGN_MAX_FIELDS;

  const patch = (id: string, change: Partial<EsignField>) => onChange(fields.map((f) => (f.id === id ? { ...f, ...change } : f)));
  const remove = (id: string) => { onChange(fields.filter((f) => f.id !== id)); setSelectedId(null); };
  const place = (pageNumber: number, at: { x: number; y: number }) => {
    if (!placing || !activeRecipient || full) return;
    const field = createField(placing, activeRecipient.id, pageNumber, pages[pageNumber - 1], at);
    onChange([...fields, field]);
    setSelectedId(field.id);
    setPlacing(null);
  };

  const startDrag = (e: ReactPointerEvent, field: EsignField, mode: "move" | "resize") => {
    const pageEl = (e.currentTarget as HTMLElement).closest("[data-testid^='pdf-page-']") as HTMLElement | null;
    if (!pageEl) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setSelectedId(field.id);
    drag.current = { id: field.id, mode, startX: e.clientX, startY: e.clientY, box: { x: field.x, y: field.y, w: field.w, h: field.h }, rect: pageEl.getBoundingClientRect() };
  };
  const onDrag = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    // Pixels become fractions of the page here, so what is stored never depends on zoom or screen size.
    const dx = (e.clientX - d.startX) / d.rect.width;
    const dy = (e.clientY - d.startY) / d.rect.height;
    patch(d.id, d.mode === "move" ? moveBox(d.box, dx, dy) : resizeBox(d.box, dx, dy));
  };
  const endDrag = () => { drag.current = null; };

  const onKey = (e: ReactKeyboardEvent, field: EsignField) => {
    const delta: Record<string, [number, number]> = { ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP] };
    if (delta[e.key]) {
      e.preventDefault();
      const [dx, dy] = delta[e.key];
      patch(field.id, e.shiftKey ? resizeBox(field, dx, dy) : moveBox(field, dx, dy));
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      remove(field.id);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
      <aside className="space-y-4 lg:sticky lg:top-4 lg:self-start">
        <div className="rounded-lg border bg-card p-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">1. Who is this field for?</p>
          <div className="flex flex-wrap gap-2 lg:flex-col" role="radiogroup" aria-label="Recipient for new fields">
            {recipients.map((r) => (
              <button
                key={r.id} type="button" role="radio" aria-checked={r.id === activeRecipient?.id}
                onClick={() => setRecipientId(r.id)}
                className={cn("flex min-h-11 items-center gap-2 rounded-md border px-3 py-2 text-left text-sm font-medium", r.id === activeRecipient?.id ? "border-foreground bg-accent" : "border-border")}
              >
                <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: `hsl(${colorOf(r.id)})` }} aria-hidden />
                <span className="truncate">{r.name.trim() || "Recipient"}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-lg border bg-card p-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">2. Pick a field, then tap the page</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-2">
            {FIELD_KINDS.map((kind) => {
              const Icon = ICONS[kind.type];
              return (
                <Button key={kind.type} type="button" variant={placing === kind.type ? "default" : "outline"} size="sm" disabled={full}
                  aria-pressed={placing === kind.type} className="min-h-11 justify-start gap-2"
                  onClick={() => { setSelectedId(null); setPlacing(placing === kind.type ? null : kind.type); }}>
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{kind.label}</span>
                </Button>
              );
            })}
          </div>
          {placing && (
            <div className="mt-3 space-y-2 rounded-md bg-muted p-2 text-sm" role="status">
              <p>Tap where the <strong>{fieldLabel(placing).toLowerCase()}</strong> should go.</p>
              <div className="flex items-center gap-2">
                <Label htmlFor="esign-centre-page" className="shrink-0 text-xs">Or page</Label>
                <Input id="esign-centre-page" type="number" min={1} max={pages.length} value={centrePage} className="h-9 w-16"
                  onChange={(e) => setCentrePage(Math.min(pages.length, Math.max(1, Number(e.target.value) || 1)))} />
                <Button type="button" size="sm" variant="secondary" onClick={() => place(centrePage, { x: 0.5, y: 0.5 })}>Add in the middle</Button>
              </div>
            </div>
          )}
          {full && <p className="mt-2 text-xs text-muted-foreground">This document has the maximum of {ESIGN_MAX_FIELDS} fields.</p>}
        </div>

        {selected && (
          <div className="fixed inset-x-0 bottom-16 z-40 max-h-[45vh] overflow-y-auto rounded-t-lg border bg-card p-3 pr-16 shadow-lg lg:static lg:max-h-none lg:rounded-lg lg:pr-3 lg:shadow-none" data-testid="field-inspector">
            <p className="mb-3 text-sm font-semibold">{fieldLabel(selected.type)} · page {selected.page}</p>
            <div className="space-y-3">
              <div className="space-y-1">
                <Label className="text-xs">Assigned to</Label>
                <Select value={selected.recipient_id} onValueChange={(value) => patch(selected.id, { recipient_id: value })}>
                  <SelectTrigger aria-label="Assigned to"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {recipients.map((r) => <SelectItem key={r.id} value={r.id}>{r.name.trim() || "Recipient"}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              {selected.type !== "date_signed" && (
                <div className="flex items-center justify-between">
                  <Label htmlFor="esign-required" className="text-sm">Required</Label>
                  <Switch id="esign-required" checked={selected.required} onCheckedChange={(required) => patch(selected.id, { required })} />
                </div>
              )}
              {(selected.type === "text" || selected.type === "checkbox") && (
                <div className="space-y-1">
                  <Label htmlFor="esign-label" className="text-xs">What should they enter? (optional)</Label>
                  <Input id="esign-label" value={selected.label} maxLength={80} placeholder={selected.type === "text" ? "e.g. Phone number" : "e.g. I agree to the terms"}
                    onChange={(e) => patch(selected.id, { label: e.target.value })} />
                </div>
              )}
              <div>
                <p className="mb-1 text-xs text-muted-foreground">Move or resize without dragging</p>
                <div className="flex flex-wrap gap-1">
                  {([["Move left", ArrowLeft, () => moveBox(selected, -STEP, 0)], ["Move up", ArrowUp, () => moveBox(selected, 0, -STEP)],
                    ["Move down", ArrowDown, () => moveBox(selected, 0, STEP)], ["Move right", ArrowRight, () => moveBox(selected, STEP, 0)],
                    ["Make bigger", Maximize2, () => resizeBox(selected, STEP * 2, STEP)], ["Make smaller", Minimize2, () => resizeBox(selected, -STEP * 2, -STEP)],
                  ] as [string, typeof ArrowLeft, () => EsignBox][]).map(([label, Icon, next]) => (
                    <Button key={label} type="button" variant="outline" size="icon" className="h-10 w-10" aria-label={label} title={label} onClick={() => patch(selected.id, next())}>
                      <Icon className="h-4 w-4" />
                    </Button>
                  ))}
                </div>
              </div>
              <Button type="button" variant="outline" size="sm" className="w-full gap-2 text-destructive" onClick={() => remove(selected.id)}>
                <Trash2 className="h-4 w-4" /> Delete field
              </Button>
            </div>
          </div>
        )}
      </aside>

      <div className="space-y-4">
        {pages.map((page, index) => {
          const pageNumber = index + 1;
          return (
            <div key={pageNumber}>
              <p className="mb-1 text-xs text-muted-foreground">Page {pageNumber} of {pages.length}</p>
              <PdfPageView doc={doc} pageNumber={pageNumber} page={page} className={placing ? "cursor-crosshair ring-2 ring-primary/40" : ""}
                onPoint={placing ? (at) => place(pageNumber, at) : () => setSelectedId(null)}>
                {fields.filter((f) => f.page === pageNumber).map((field) => {
                  const color = colorOf(field.recipient_id);
                  const isSelected = field.id === selectedId;
                  return (
                    <div
                      key={field.id} role="button" tabIndex={0} data-testid="esign-field" data-field-type={field.type}
                      aria-label={`${fieldLabel(field.type)} for ${nameOf(field.recipient_id)}, page ${pageNumber}${field.required ? ", required" : ", optional"}`}
                      aria-pressed={isSelected}
                      className={cn("absolute flex touch-none select-none items-center overflow-hidden rounded-sm border-2 text-[10px] font-semibold leading-none outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-xs",
                        isSelected ? "z-20 cursor-move shadow-md" : "z-10 cursor-pointer")}
                      style={{ left: `${field.x * 100}%`, top: `${field.y * 100}%`, width: `${field.w * 100}%`, height: `${field.h * 100}%`,
                        borderColor: `hsl(${color})`, background: `hsl(${color} / ${isSelected ? 0.28 : 0.16})`, color: `hsl(var(--ink))`, borderStyle: field.required ? "solid" : "dashed" }}
                      onClick={(e) => { e.stopPropagation(); setSelectedId(field.id); }}
                      onPointerDown={(e) => startDrag(e, field, "move")} onPointerMove={onDrag} onPointerUp={endDrag} onPointerCancel={endDrag}
                      onFocus={() => setSelectedId(field.id)} onKeyDown={(e) => onKey(e, field)}
                    >
                      {field.type !== "checkbox" && <span className="truncate px-1">{field.label || fieldLabel(field.type)}</span>}
                      {isSelected && (
                        <span aria-hidden data-testid="esign-resize" className="absolute bottom-0 right-0 h-3 w-3 cursor-nwse-resize touch-none rounded-tl-sm sm:h-4 sm:w-4"
                          style={{ background: `hsl(${color})` }}
                          onPointerDown={(e) => startDrag(e, field, "resize")} onPointerMove={onDrag} onPointerUp={endDrag} onPointerCancel={endDrag} />
                      )}
                    </div>
                  );
                })}
              </PdfPageView>
            </div>
          );
        })}
      </div>
    </div>
  );
}
