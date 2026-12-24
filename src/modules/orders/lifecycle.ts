const next: Record<string, string> = {
  PENDING: "CONFIRMED",
  CONFIRMED: "PROCESSING",
  PROCESSING: "SHIPPED",
  SHIPPED: "DELIVERED",
};
export function canTransition(from: string, to: string, admin: boolean) {
  if (to === "CANCELLED")
    return (
      from === "PENDING" ||
      from === "CONFIRMED" ||
      (admin && from === "PROCESSING")
    );
  return admin && next[from] === to;
}
