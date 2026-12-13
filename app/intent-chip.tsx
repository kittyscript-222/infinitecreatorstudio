export function IntentChip({ intent }: { intent: string }) {
  const tone =
    intent === "Sell"
      ? "chip-amber"
      : intent === "Brand"
        ? "chip-sage"
        : "chip-accent";
  return <span className={`chip ${tone}`}>{intent}</span>;
}
