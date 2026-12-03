export function cx(...parts) {
  return parts.filter(Boolean).join(" ");
}

/** Stock status from a quantity: < 10 menipis, 10–14 pantau, ≥ 15 aman. */
export function stockLevel(qty) {
  if (qty < 10) return "danger";
  if (qty < 15) return "warning";
  return "ok";
}

export const statusLabel = { danger: "Menipis", warning: "Pantau", ok: "Aman" };
export const statusTone = { danger: "danger", warning: "warning", ok: "brand" };

// Shared table cell classes: 12px between columns, 20px at the card edges.
export const th = "eyebrow whitespace-nowrap px-1.5 py-[9px] text-left tracking-[0.045em] first:pl-5 last:pr-5";
export const td = "px-1.5 py-3 first:pl-5 last:pr-5";
