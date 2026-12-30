// Reveal the destination at its final size so canvas charts and text stay sharp.
// Read both rectangles once, before starting the compositor animation.
export function revealDetail(panel: HTMLElement, source?: DOMRect) {
  const bounds = panel.getBoundingClientRect();
  if (!source || !source.width || !bounds.width || !panel.animate) return;
  const x = source.left + source.width / 2 - bounds.left;
  const y = source.top + source.height / 2 - bounds.top;
  const halfWidth = Math.min(bounds.width, Math.max(120, source.width)) / 2;
  const halfHeight = Math.min(bounds.height, Math.max(72, source.height)) / 2;
  const dx = x - bounds.width / 2;
  const dy = y - bounds.height / 2;
  const insetX = bounds.width / 2 - halfWidth;
  const insetY = bounds.height / 2 - halfHeight;
  panel.animate([
    { clipPath: `inset(${insetY}px ${insetX}px round 12px)`, translate: `${dx}px ${dy}px`, opacity: .35 },
    { clipPath: 'inset(0px 0px round 12px)', translate: '0px 0px', opacity: 1 },
  ], { duration: 240, easing: 'cubic-bezier(.22, 1, .36, 1)' });
}

export function showDetail(dialog: HTMLDialogElement) {
  const trigger = document.activeElement;
  const source = trigger && trigger !== document.body
    ? (trigger.closest('.glass-card') ?? trigger).getBoundingClientRect()
    : undefined;
  dialog.showModal();
  revealDetail(dialog, source);
}
