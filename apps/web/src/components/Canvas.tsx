import {
  addFloatingBlock,
  addLane,
  connect,
  createBlock,
  findBlock,
  findPlug,
  floatBlocks,
  floatingOf,
  floatingRoot,
  getSequence,
  laneRoot,
  PALETTE,
  removeLane,
  type Block,
  type DataType,
  type SeqRef,
} from '@nxt/blocks';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { currentDrag, endDrag, type DragPayload } from '../editor/drag';
import { useEditor } from '../editor/EditorContext';
import { parsePlug, WiringContext, type WireEnd } from '../editor/wiring';
import { iconUrl } from '../lib/icons';
import { BlockView, Sequence, sequenceBeam } from './SequenceView';
import { Comments, useMarquee, WorkMap } from './CanvasExtras';
import { WireLayer } from './WireLayer';
import { t, translateMessage } from '../lib/i18n';

const NODE_HALF = 11;

/** Program tabs and the grid canvas holding the sequence beams. */
export function Canvas({
  overlay,
  onRenameProgram,
}: {
  overlay: ReactNode;
  onRenameProgram(): void;
}) {
  const { state, dispatch } = useEditor();
  const root = state.activeTab;
  const content = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const marquee = useMarquee(content, state.zoom);
  const classic = state.view.classicWires;
  const [pending, setPending] = useState<(WireEnd & { x: number; y: number }) | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const zoomRef = useRef(state.zoom);
  useEffect(() => {
    zoomRef.current = state.zoom;
  }, [state.zoom]);
  const zoomAnchorRef = useRef<{ ux: number; uy: number; cx: number; cy: number } | null>(null);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let accum = 0;
    const onWheel = (e: WheelEvent) => {
      if (e.deltaY === 0) return;
      const target = e.target as HTMLElement | null;
      const ta = target?.closest('textarea');
      if (ta && ta.scrollHeight > ta.clientHeight) return;
      e.preventDefault();
      accum += e.deltaY;
      if (Math.abs(accum) < 40 && Math.abs(e.deltaY) < 40) return;
      const dir = accum < 0 ? 1 : -1;
      accum = 0;
      const oldZoom = zoomRef.current;
      const nextZoom = Math.min(1.5, Math.max(0.5, Math.round((oldZoom + dir * 0.1) * 10) / 10));
      if (nextZoom === oldZoom) return;
      zoomRef.current = nextZoom;
      const r = el.getBoundingClientRect();
      const cx = e.clientX - r.left;
      const cy = e.clientY - r.top;
      zoomAnchorRef.current = {
        ux: (el.scrollLeft + cx) / oldZoom,
        uy: (el.scrollTop + cy) / oldZoom,
        cx,
        cy,
      };
      dispatch({ type: 'zoom', zoom: nextZoom });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [dispatch]);

  useLayoutEffect(() => {
    const anchor = zoomAnchorRef.current;
    const el = scroller.current;
    if (!anchor || !el) return;
    zoomAnchorRef.current = null;
    el.scrollLeft = Math.max(0, anchor.ux * state.zoom - anchor.cx);
    el.scrollTop = Math.max(0, anchor.uy * state.zoom - anchor.cy);
  }, [state.zoom]);
  // Dragging a beam's start node downwards creates a parallel beam below it.
  const [beamDrag, setBeamDrag] = useState<{
    lane: number;
    x: number;
    y: number;
    toY: number;
  } | null>(null);
  const beamDragging = beamDrag !== null;
  const beamDragRef = useRef(beamDrag);
  useEffect(() => {
    beamDragRef.current = beamDrag;
  }, [beamDrag]);
  useEffect(() => {
    if (!beamDragging) return;
    const move = (e: PointerEvent) => {
      const r = content.current!.getBoundingClientRect();
      setBeamDrag((d) => (d ? { ...d, toY: (e.clientY - r.top) / state.zoom } : d));
    };
    const up = () => {
      const d = beamDragRef.current;
      setBeamDrag(null);
      if (d && d.toY - d.y > 30) dispatch({ type: 'edit', update: (p) => addLane(p, d.lane) });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, [beamDragging, state.zoom, dispatch]);

  const pendingRef = useRef(pending);
  useEffect(() => {
    pendingRef.current = pending;
  }, [pending]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(id);
  }, [toast]);

  // Track the mouse while a wire is being drawn; finish on release.
  const pendingKey = pending ? `${pending.block}:${pending.plug}:${pending.side}` : null;
  useEffect(() => {
    if (!pendingKey) return;
    const toContent = (e: MouseEvent) => {
      const r = content.current!.getBoundingClientRect();
      return { x: (e.clientX - r.left) / state.zoom, y: (e.clientY - r.top) / state.zoom };
    };
    const move = (e: MouseEvent) => setPending((p) => (p ? { ...p, ...toContent(e) } : p));
    const up = (e: MouseEvent) => {
      const target = parsePlug(
        (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)
          ?.closest('[data-plug]')
          ?.getAttribute('data-plug'),
      );
      const p = pendingRef.current;
      setPending(null);
      // The release also fires a click on whatever is underneath; swallow it.
      const swallow = (ev: Event) => ev.stopPropagation();
      window.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
      if (p && target && !(target.block === p.block && target.plug === p.plug)) {
        try {
          const next = connect(state.program, p, target);
          dispatch({ type: 'edit', update: () => next });
        } catch (error) {
          setToast(translateMessage(error instanceof Error ? error.message : String(error)));
        }
      }
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    return () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
    };
  }, [pendingKey, state.zoom, state.program, dispatch]);

  const wiring = useMemo(
    () => ({
      start: (end: WireEnd, e: React.MouseEvent) => {
        const r = content.current!.getBoundingClientRect();
        setPending({
          ...end,
          x: (e.clientX - r.left) / state.zoom,
          y: (e.clientY - r.top) / state.zoom,
        });
      },
    }),
    [state.zoom],
  );

  const wireTypes = useMemo(() => {
    const map = new Map<string, DataType>();
    for (const w of state.program.wires) {
      const block = findBlock(state.program, w.from.block)?.block;
      const plug = block && findPlug(block, w.from.plug);
      if (plug) map.set(w.id, plug.type);
    }
    return map;
  }, [state.program]);

  const tabName = (tab: string) =>
    tab === 'main'
      ? `${state.program.name}${state.dirty ? '*' : ''}`
      : (state.program.myBlocks.find((m) => m.id === tab)?.name ?? t('My Block'));

  const lanes: SeqRef[] =
    root === 'main'
      ? [0, ...state.program.parallel.map((_, i) => i + 1)].map((n) => ({
          root: laneRoot(n),
          parent: null,
          branch: 'body' as const,
        }))
      : [{ root, parent: null, branch: 'body' }];

  const dropCoords = (e: React.DragEvent, drag: DragPayload) => {
    const r = content.current!.getBoundingClientRect();
    return {
      x: Math.max(0, Math.round((e.clientX - r.left) / state.zoom - (drag.offsetX ?? 42))),
      y: Math.max(0, Math.round((e.clientY - r.top) / state.zoom - (drag.offsetY ?? 33))),
    };
  };

  const floatingBlocks = floatingOf(state.program).filter((f) => f.tab === root);

  return (
    <div className="canvas-frame">
      {/* The program's own tab is in the program tabs above; this row is for My Blocks. */}
      {state.tabs.length > 1 && (
        <div className="tabs" role="tablist">
          {state.tabs.map((tab) => (
            <div
              key={tab}
              role="tab"
              aria-selected={tab === root}
              tabIndex={0}
              className={`tab ${tab === root ? 'active' : ''}`}
              onClick={() => dispatch({ type: 'openTab', tab })}
              onKeyDown={(e) => e.key === 'Enter' && dispatch({ type: 'openTab', tab })}
              onDoubleClick={() => tab === 'main' && onRenameProgram()}
              title={tab === 'main' ? t('Double-click to rename') : t('My Block')}
            >
              <img src={iconUrl(tab === 'main' ? 'brick' : 'bricks')} alt="" />
              <span>{tabName(tab)}</span>
              {tab !== 'main' && (
                <button
                  type="button"
                  className="close"
                  aria-label={t('Close {v1}', { v1: tabName(tab) })}
                  onClick={(e) => {
                    e.stopPropagation();
                    dispatch({ type: 'closeTab', tab });
                  }}
                >
                  ×
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      <div
        ref={scroller}
        className="canvas"
        tabIndex={0}
        onClick={() => {
          dispatch({ type: 'select', id: null });
          scroller.current?.focus({ preventScroll: true });
        }}
        onPointerDown={marquee.onPointerDown}
        onDragOver={(e) => {
          const drag = currentDrag();
          if (!drag) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = drag.type === 'block' ? 'move' : 'copy';
        }}
        onDrop={(e) => {
          const drag = currentDrag();
          if (!drag) return;
          e.preventDefault();
          e.stopPropagation();
          endDrag();
          const { x, y } = dropCoords(e, drag);
          if (drag.type === 'block') {
            const ids = drag.ids ?? [drag.id];
            const rel = drag.rel ?? {};
            const minDx = Math.min(0, ...ids.map((id) => rel[id]?.dx ?? 0));
            const minDy = Math.min(0, ...ids.map((id) => rel[id]?.dy ?? 0));
            const baseX = Math.max(-minDx, x);
            const baseY = Math.max(-minDy, y);
            const items = ids.map((id, i) => {
              const offset = rel[id] ?? { dx: i * 96, dy: 0 };
              return { id, x: baseX + offset.dx, y: baseY + offset.dy };
            });
            dispatch({
              type: 'edit',
              update: (p) => floatBlocks(p, items, root),
              selectMany: ids,
            });
            return;
          }
          const block =
            drag.type === 'palette'
              ? PALETTE[drag.key]?.create()
              : ({ ...createBlock('myBlock'), ref: drag.ref } as Block);
          if (!block) return;
          dispatch({
            type: 'edit',
            update: (p) => addFloatingBlock(p, root, x, y, block),
            select: block.id,
          });
        }}
      >
        <WiringContext.Provider value={wiring}>
          <div
            ref={content}
            className={`canvas-content ${pending ? 'wiring' : ''} ${classic ? 'classic-wires' : ''}`}
            style={{ transform: `scale(${state.zoom})` }}
          >
            {(classic ? (['visual', 'hit'] as const) : (['all'] as const)).map((part) => (
              <WireLayer
                key={part}
                part={part}
                classic={classic}
                program={state.program}
                content={content}
                zoom={state.zoom}
                selectedWire={state.selectedWire}
                pending={pending}
                types={wireTypes}
                onSelectWire={(id) => dispatch({ type: 'selectWire', id })}
              />
            ))}
            <Comments zoom={state.zoom} />
            {marquee.box && (
              <div
                className="marquee"
                style={{
                  left: marquee.box.x,
                  top: marquee.box.y,
                  width: marquee.box.w,
                  height: marquee.box.h,
                }}
              />
            )}
            {floatingBlocks.map((f) => (
              <div key={f.block.id} className="floating-block" style={{ left: f.x, top: f.y }}>
                <BlockView block={f.block} root={floatingRoot(f.block.id)} />
              </div>
            ))}
            {beamDrag && beamDrag.toY > beamDrag.y && (
              <div
                className={`beam-ghost ${beamDrag.toY - beamDrag.y > 30 ? 'ok' : ''}`}
                style={{ left: beamDrag.x - 4, top: beamDrag.y, height: beamDrag.toY - beamDrag.y }}
              />
            )}
            <div className="lanes">
              {lanes.map((ref, i) => {
                const blocks = getSequence(state.program, ref);
                const beam = sequenceBeam(blocks);
                return (
                  <div key={ref.root} className="lane">
                    <div className="lane-start" style={{ marginTop: beam - NODE_HALF }}>
                      <span
                        data-lane-node=""
                        className={`node ${i === 0 ? 'main' : ''}`}
                        title={
                          i === 0
                            ? t('Program start. Drag downwards to add a parallel beam.')
                            : t('Parallel beam start. Drag downwards to add a parallel beam.')
                        }
                        onPointerDown={(e) => {
                          if (root !== 'main') return;
                          e.preventDefault();
                          e.stopPropagation();
                          const r = content.current!.getBoundingClientRect();
                          const n = e.currentTarget.getBoundingClientRect();
                          const x = (n.left + n.width / 2 - r.left) / state.zoom;
                          const y = (n.top + n.height / 2 - r.top) / state.zoom;
                          setBeamDrag({ lane: i, x, y, toY: y });
                        }}
                      />
                      {i > 0 && blocks.length === 0 && (
                        <button
                          type="button"
                          className="lane-remove"
                          aria-label={t('Remove this parallel beam')}
                          title={t('Remove this parallel beam')}
                          onClick={(e) => {
                            e.stopPropagation();
                            dispatch({ type: 'edit', update: (p) => removeLane(p, i) });
                          }}
                        >
                          ×
                        </button>
                      )}
                    </div>
                    <Sequence seqRef={ref} blocks={blocks} />
                  </div>
                );
              })}
              {root === 'main' && (
                <button
                  type="button"
                  className="lane-add"
                  title={t(
                    'Add a parallel beam: its blocks run at the same time as the main beam. You can also drag a start node downwards.',
                  )}
                  onClick={(e) => {
                    e.stopPropagation();
                    dispatch({ type: 'edit', update: addLane });
                  }}
                >
                  <span className="node">+</span> {t('Add parallel beam')}
                </button>
              )}
            </div>
          </div>
        </WiringContext.Provider>
        {toast && (
          <div className="canvas-toast" role="status">
            <img src={iconUrl('error')} alt="" />
            {toast}
          </div>
        )}
      </div>
      {state.view.workMap && (
        <WorkMap scroller={scroller} content={content} version={state.program} />
      )}
      {overlay}
    </div>
  );
}
