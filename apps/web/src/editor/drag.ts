// What is being dragged. Kept in module state because dataTransfer contents
// cannot be read during dragover.
export type DragPayload =
  | { type: 'palette'; key: string; offsetX?: number; offsetY?: number }
  | { type: 'myBlock'; ref: string; offsetX?: number; offsetY?: number }
  | {
      type: 'block';
      id: string;
      ids?: string[];
      rel?: Record<string, { dx: number; dy: number }>;
      zoom?: number;
      offsetX?: number;
      offsetY?: number;
    };

export interface DragGhost {
  element: HTMLElement;
  offsetX: number;
  offsetY: number;
}

const GHOST_PAD = 16;

let current: DragPayload | null = null;
let stopOverlay: (() => void) | null = null;

// Preloaded 1x1 transparent GIF to suppress the browser's semi-transparent,
// edge-faded native drag bitmap while our full-opacity DOM overlay tracks the cursor.
const blankDragImage = (() => {
  if (typeof Image === 'undefined') return null;
  const img = new Image(1, 1);
  img.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  return img;
})();

export function startDrag(event: React.DragEvent, payload: DragPayload): void {
  current = payload;
  event.dataTransfer.effectAllowed = payload.type === 'block' ? 'move' : 'copy';
  event.dataTransfer.setData('text/plain', JSON.stringify(payload));
}

export function currentDrag(): DragPayload | null {
  return current;
}

export function endDrag(): void {
  current = null;
  stopOverlay?.();
  stopOverlay = null;
  if (typeof document !== 'undefined') {
    document.querySelectorAll('.drag-ghost').forEach((el) => el.remove());
  }
}

export function hideNativeDragImage(event: React.DragEvent): void {
  if (blankDragImage) {
    event.dataTransfer.setDragImage?.(blankDragImage, 0, 0);
  }
}

export function startDragOverlay(ghost: DragGhost, clientX: number, clientY: number): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  stopOverlay?.();

  const el = ghost.element;
  const moveTo = (x: number, y: number) => {
    el.style.transform = `translate3d(${Math.round(x - ghost.offsetX)}px, ${Math.round(y - ghost.offsetY)}px, 0)`;
  };
  moveTo(clientX, clientY);
  document.body.appendChild(el);

  const onMove = (ev: DragEvent) => {
    if (ev.clientX === 0 && ev.clientY === 0) return;
    moveTo(ev.clientX, ev.clientY);
  };
  const onDone = () => {
    stopOverlay?.();
    stopOverlay = null;
  };

  window.addEventListener('dragover', onMove, true);
  window.addEventListener('drag', onMove, true);
  window.addEventListener('dragend', onDone, true);
  window.addEventListener('drop', onDone, true);

  stopOverlay = () => {
    window.removeEventListener('dragover', onMove, true);
    window.removeEventListener('drag', onMove, true);
    window.removeEventListener('dragend', onDone, true);
    window.removeEventListener('drop', onDone, true);
    el.remove();
  };
}

/**
 * Builds a full-opacity composite drag preview containing clones of all blocks
 * in `ids` at their exact relative positions and current canvas zoom.
 */
export function buildDragGhost(
  ids: readonly string[],
  zoom: number,
  clientX: number,
  clientY: number,
  fallbackEl?: HTMLElement,
): DragGhost | null {
  if (typeof document === 'undefined' || ids.length === 0) return null;
  const escape =
    typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
      ? CSS.escape
      : (v: string) => v.replace(/["\\]/g, '\\$&');

  const items: { el: HTMLElement; rect: DOMRect }[] = [];
  for (const id of ids) {
    const el = document.querySelector<HTMLElement>(`[data-block-id="${escape(id)}"]`);
    if (el) {
      items.push({
        el,
        rect: el.getBoundingClientRect(),
      });
    }
  }
  if (items.length === 0) return null;

  const minLeft = Math.min(...items.map((it) => it.rect.left));
  const minTop = Math.min(...items.map((it) => it.rect.top));
  const maxRight = Math.max(...items.map((it) => it.rect.right));
  const maxBottom = Math.max(...items.map((it) => it.rect.bottom));
  const scale = zoom > 0 ? zoom : 1;

  const ghost = document.createElement('div');
  ghost.className = 'drag-ghost';
  ghost.style.width = `${Math.ceil(maxRight - minLeft) + GHOST_PAD * 2}px`;
  ghost.style.height = `${Math.ceil(maxBottom - minTop) + GHOST_PAD * 2}px`;

  const layer = document.createElement('div');
  layer.style.position = 'relative';
  layer.style.width = `${Math.ceil((maxRight - minLeft + GHOST_PAD * 2) / scale)}px`;
  layer.style.height = `${Math.ceil((maxBottom - minTop + GHOST_PAD * 2) / scale)}px`;
  if (scale !== 1) {
    layer.style.transform = `scale(${scale})`;
    layer.style.transformOrigin = '0 0';
  }

  for (const { el, rect } of items) {
    const clone = el.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('.issue-tooltip').forEach((n) => n.remove());
    clone.style.position = 'absolute';
    clone.style.left = `${(rect.left - minLeft + GHOST_PAD) / scale}px`;
    clone.style.top = `${(rect.top - minTop + GHOST_PAD) / scale}px`;
    clone.style.margin = '0';
    if (el.offsetWidth > 0) clone.style.width = `${el.offsetWidth}px`;
    if (el.offsetHeight > 0) clone.style.height = `${el.offsetHeight}px`;
    layer.appendChild(clone);
  }
  ghost.appendChild(layer);

  const anchorRect = fallbackEl?.getBoundingClientRect() ?? items[0]!.rect;
  const hasPointer = clientX !== 0 || clientY !== 0;
  const offsetX = Math.round(
    (hasPointer ? clientX - minLeft : anchorRect.left - minLeft + anchorRect.width / 2) + GHOST_PAD,
  );
  const offsetY = Math.round(
    (hasPointer ? clientY - minTop : anchorRect.top - minTop + anchorRect.height / 2) + GHOST_PAD,
  );

  return { element: ghost, offsetX, offsetY };
}
