import {
  categoryOf,
  CONDITION_ICONS,
  createBlock,
  iconOf,
  insertBlock,
  isWithin,
  moveBlocks,
  PALETTE,
  plugsOf,
  topSelected,
  updateBlock,
  type Block,
  type LoopBlock,
  type Plug,
  type SeqRef,
  type SwitchBlock,
} from '@nxt/blocks';
import { Fragment, useEffect, useRef, useState, type MouseEvent } from 'react';
import {
  buildDragGhost,
  currentDrag,
  endDrag,
  hideNativeDragImage,
  startDrag,
  startDragOverlay,
} from '../editor/drag';
import { useEditor } from '../editor/EditorContext';
import { selectedIds } from '../editor/store';
import { useDebugView } from '../sim/SimulatorContext';
import { useWiring } from '../editor/wiring';
import { iconUrl } from '../lib/icons';
import { blockSummary, conditionText, portsLabel } from '../lib/summary';
import { blockName, t, translateMessage } from '../lib/i18n';

// Layout: every item in a sequence is shifted down so its beam line matches
// the sequence's beam line. These numbers mirror classic.css.
const TILE_BEAM = 25; // border + half of the 48px tile top
const SLOT_HALF = 24; // slots are 48px tall with the beam in the middle
const LOOP_TOP = 7 + 22; // frame border + top padding
const SWITCH_TOP = 3 + 4; // frame border + branch padding

function itemBeam(block: Block): number {
  if (block.kind === 'loop') return LOOP_TOP + sequenceBeam(block.body);
  if (block.kind === 'switch')
    return SWITCH_TOP + sequenceBeam(block.cases?.[0]?.blocks ?? block.whenTrue);
  return TILE_BEAM;
}

/** Distance from the top of a sequence to its beam line. */
export function sequenceBeam(blocks: readonly Block[]): number {
  return Math.max(TILE_BEAM, ...blocks.map(itemBeam));
}

/** A row of blocks on a beam, with drop slots between them. */
export function Sequence({ seqRef, blocks }: { seqRef: SeqRef; blocks: Block[] }) {
  const beam = sequenceBeam(blocks);
  return (
    <div className="sequence">
      {blocks.map((block, i) => (
        <Fragment key={block.id}>
          <Slot seqRef={seqRef} index={i} top={beam - SLOT_HALF} />
          <div style={{ marginTop: beam - itemBeam(block) }}>
            <BlockView block={block} root={seqRef.root} />
          </div>
        </Fragment>
      ))}
      <Slot seqRef={seqRef} index={blocks.length} top={beam - SLOT_HALF} last />
    </div>
  );
}

function Slot({
  seqRef,
  index,
  last,
  top,
}: {
  seqRef: SeqRef;
  index: number;
  last?: boolean;
  top: number;
}) {
  const { state, dispatch } = useEditor();
  const [over, setOver] = useState(false);

  const accepts = () => {
    const drag = currentDrag();
    if (!drag) return false;
    if (drag.type === 'block' && seqRef.parent !== null) {
      const ids = drag.ids ?? [drag.id];
      if (ids.some((id) => isWithin(state.program, seqRef.parent!, id))) return false;
    }
    return true;
  };

  return (
    <div
      className={`slot ${last ? 'last' : ''} ${over ? 'drop-target' : ''}`}
      style={{ marginTop: top }}
      onDragOver={(e) => {
        if (!accepts()) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = currentDrag()?.type === 'block' ? 'move' : 'copy';
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setOver(false);
        const drag = currentDrag();
        endDrag();
        if (!drag) return;
        if (drag.type === 'block') {
          const ids = drag.ids ?? [drag.id];
          dispatch({
            type: 'edit',
            update: (p) => moveBlocks(p, ids, seqRef, index),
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
          update: (p) => insertBlock(p, seqRef, index, block),
          select: block.id,
        });
      }}
    />
  );
}

function useBlockProps(block: Block) {
  const { state, dispatch, issuesByBlock } = useEditor();
  const debug = useDebugView();
  const [suppressTitle, setSuppressTitle] = useState(false);
  const issues = issuesByBlock.get(block.id) ?? [];
  const debugClass = `${debug.active.has(block.id) ? 'sim-active' : ''} ${debug.breakpoints.has(block.id) ? 'has-breakpoint' : ''}`;
  return {
    debugClass,
    selected: state.selected === block.id || state.extra.includes(block.id),
    issues,
    hasError: issues.some((i) => i.severity === 'error'),
    suppressTitle,
    setSuppressTitle,
    handlers: {
      'data-block-id': block.id,
      draggable: true,
      onDragStart: (e: React.DragEvent<HTMLElement>) => {
        e.stopPropagation();
        const selected = selectedIds(state);
        const topIds = selected.includes(block.id)
          ? topSelected(state.program, selected).map((b) => b.id)
          : [block.id];
        const dragIds = topIds.length > 0 ? topIds : [block.id];
        const anchorId = dragIds.includes(block.id) ? block.id : dragIds[0]!;
        const anchorEl =
          anchorId === block.id
            ? e.currentTarget
            : (document.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(anchorId)}"]`) ??
              e.currentTarget);
        const r = anchorEl.getBoundingClientRect();
        const rel: Record<string, { dx: number; dy: number }> = {};
        for (const id of dragIds) {
          const el =
            id === anchorId
              ? anchorEl
              : document.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(id)}"]`);
          if (el) {
            const er = el.getBoundingClientRect();
            rel[id] = {
              dx: Math.round((er.left - r.left) / state.zoom),
              dy: Math.round((er.top - r.top) / state.zoom),
            };
          }
        }
        startDrag(e, {
          type: 'block',
          id: anchorId,
          ids: dragIds,
          rel,
          zoom: state.zoom,
          offsetX: (e.clientX - r.left) / state.zoom,
          offsetY: (e.clientY - r.top) / state.zoom,
        });
        if (e.nativeEvent.isTrusted) {
          const ghost = buildDragGhost(dragIds, state.zoom, e.clientX, e.clientY, anchorEl);
          if (ghost) {
            hideNativeDragImage(e);
            startDragOverlay(ghost, e.clientX, e.clientY);
          }
        }
      },
      onDragEnd: endDrag,
      onClick: (e: MouseEvent) => {
        e.stopPropagation();
        // Ctrl/Cmd/Shift+click adds to (or removes from) the selection.
        dispatch({ type: 'select', id: block.id, toggle: e.ctrlKey || e.metaKey || e.shiftKey });
      },
      onKeyDown: (e: React.KeyboardEvent) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          dispatch({ type: 'select', id: block.id });
        }
      },
      tabIndex: 0,
    },
  };
}

function IssueBadge({
  blockId,
  issues,
  onActiveChange,
}: {
  blockId: string;
  issues: { severity: string; message: string }[];
  onActiveChange?: (active: boolean) => void;
}) {
  const { dispatch } = useEditor();
  const [pinned, setPinned] = useState(false);
  const [hovered, setHovered] = useState(false);
  const wrapRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    onActiveChange?.(issues.length > 0 && (hovered || pinned));
  }, [issues.length, hovered, pinned, onActiveChange]);

  useEffect(() => {
    if (!pinned) return;
    const onPointerDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setPinned(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPinned(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [pinned]);

  if (issues.length === 0) return null;
  const error = issues.some((i) => i.severity === 'error');
  const messages = issues.map((i) => translateMessage(i.message));

  return (
    <span
      ref={wrapRef}
      title=""
      className={`issue-badge-wrap ${pinned ? 'pinned' : ''}`}
      onMouseEnter={() => {
        setHovered(true);
        onActiveChange?.(true);
      }}
      onMouseLeave={() => {
        setHovered(false);
        onActiveChange?.(pinned);
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        className={`issue-badge ${error ? '' : 'warning'}`}
        aria-label={messages.join(' ')}
        aria-expanded={pinned}
        onClick={(e) => {
          e.stopPropagation();
          dispatch({ type: 'select', id: blockId });
          setPinned((v) => !v);
          requestAnimationFrame(() => {
            const line = document.querySelector<HTMLElement>('.help-panel .issue-line');
            if (line) {
              line.scrollIntoView({ block: 'nearest' });
              line.classList.remove('flash');
              void line.offsetWidth;
              line.classList.add('flash');
            }
          });
        }}
      >
        !
      </button>
      <div className={`issue-tooltip ${error ? '' : 'warning'}`} role="tooltip">
        {messages.map((m, i) => (
          <div key={i} className="issue-tooltip-line">
            {m}
          </div>
        ))}
      </div>
    </span>
  );
}

export function BlockView({ block, root }: { block: Block; root: string }) {
  if (block.kind === 'loop') return <LoopView block={block} root={root} />;
  if (block.kind === 'switch') return <SwitchView block={block} root={root} />;
  return <BlockTile block={block} />;
}

/** One plug socket. Press and drag from it to draw a wire. */
function Socket({ block, plug, side }: { block: Block; plug: Plug; side: 'in' | 'out' }) {
  const { state } = useEditor();
  const wiring = useWiring();
  const connected = state.program.wires.some((w) =>
    side === 'in'
      ? w.to.block === block.id && w.to.plug === plug.name
      : w.from.block === block.id && w.from.plug === plug.name,
  );
  return (
    <span
      className={`socket ${side} type-${plug.type} ${connected ? 'connected' : ''}`}
      data-plug={`${block.id}:${plug.name}:${side}`}
      title={
        side === 'in'
          ? t('{label} ({type} input)', {
              label: t(plug.label),
              type: plug.type === 'logic' ? t('yes/no') : t(plug.type),
            })
          : t('{label} ({type} output)', {
              label: t(plug.label),
              type: plug.type === 'logic' ? t('yes/no') : t(plug.type),
            })
      }
      onMouseDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.currentTarget.closest('.floating-block')) return;
        wiring.start({ block: block.id, plug: plug.name, side, type: plug.type }, e);
      }}
      onClick={(e) => e.stopPropagation()}
    />
  );
}

/** A row of the data hub: input socket, label, output socket. */
function HubRow({ block, plug }: { block: Block; plug: Plug }) {
  return (
    <div className="hub-row">
      {plug.input ? (
        <Socket block={block} plug={plug} side="in" />
      ) : (
        <span className="socket-gap" />
      )}
      <span className={`hub-label type-${plug.type}`}>{t(plug.label)}</span>
      {plug.output ? (
        <Socket block={block} plug={plug} side="out" />
      ) : (
        <span className="socket-gap" />
      )}
    </div>
  );
}

function BlockTile({ block }: { block: Block }) {
  const { state, dispatch } = useEditor();
  const { selected, issues, hasError, handlers, debugClass, suppressTitle, setSuppressTitle } =
    useBlockProps(block);
  const myBlock =
    block.kind === 'myBlock' ? state.program.myBlocks.find((m) => m.id === block.ref) : undefined;
  const label = myBlock?.name ?? blockName(block);
  const summary = myBlock ? myBlock.name : blockSummary(block);
  const plugs = plugsOf(block);
  const hasWire = state.program.wires.some(
    (w) => w.from.block === block.id || w.to.block === block.id,
  );
  const hubOpen = plugs.length > 0 && (block.hub === true || hasWire);

  const toggleHub = (e: MouseEvent) => {
    e.stopPropagation();
    if (plugs.length === 0) return;
    if (hubOpen && hasWire) return; // keep wired hubs open, like the classic editor
    dispatch({
      type: 'edit',
      update: (p) => updateBlock(p, block.id, (b) => ({ ...b, hub: !hubOpen })),
    });
  };

  return (
    <div className="block-wrap">
      <div
        {...handlers}
        role="button"
        aria-label={
          summary
            ? t('{label} block: {summary}', { label, summary })
            : t('{label} block', { label })
        }
        aria-pressed={selected}
        title={suppressTitle ? undefined : label}
        className={`block cat-${categoryOf(block)} kind-${block.kind} ${selected ? 'selected' : ''} ${hasError ? 'has-error' : ''} ${debugClass}`}
        onDoubleClick={() => myBlock && dispatch({ type: 'openTab', tab: myBlock.id })}
      >
        <IssueBadge blockId={block.id} issues={issues} onActiveChange={setSuppressTitle} />
        <div className="block-top">
          <div className="block-icon">
            <img src={iconUrl(iconOf(block), 32)} alt="" draggable={false} />
          </div>
          <div className="block-face">
            <span className="ports">{portsLabel(block)}</span>
            <span className={`glyph ${categoryOf(block) === 'flow' ? 'square' : ''}`} />
          </div>
        </div>
        <div className="block-bottom">
          {plugs.length > 0 && (
            <button
              type="button"
              className={`hub-tab ${hubOpen ? 'open' : ''}`}
              aria-label={hubOpen ? t('Fold data hub in') : t('Fold data hub out')}
              aria-expanded={hubOpen}
              title={hubOpen ? t('Fold the data hub in') : t('Fold the data hub out')}
              onClick={toggleHub}
            />
          )}
          <span className="summary">{summary}</span>
        </div>
      </div>
      {hubOpen && (
        <div className="hub" role="group" aria-label={t('{label} data hub', { label: label })}>
          {plugs.map((plug) => (
            <HubRow key={plug.name} block={block} plug={plug} />
          ))}
        </div>
      )}
    </div>
  );
}

function loopCapContent(block: LoopBlock) {
  const c = block.control;
  switch (c.type) {
    case 'forever':
      return (
        <span className="count" title={t('Forever')}>
          ∞
        </span>
      );
    case 'count':
      return (
        <span className="count" title={t('{count} times', { count: c.count })}>
          ×{c.count}
        </span>
      );
    case 'time':
      return (
        <>
          <img src={iconUrl('hourglass')} alt="" />
          <span className="count">{c.seconds}s</span>
        </>
      );
    case 'sensor':
      return (
        <>
          <img src={iconUrl(CONDITION_ICONS[c.condition.source])} alt="" />
          <span className="count" style={{ fontSize: 8 }}>
            {conditionText(c.condition)}
          </span>
        </>
      );
  }
}

function LoopView({ block, root }: { block: LoopBlock; root: string }) {
  const { selected, issues, handlers, debugClass, suppressTitle, setSuppressTitle } =
    useBlockProps(block);
  const plugs = plugsOf(block);
  const beam = sequenceBeam(block.body);
  return (
    <div
      {...handlers}
      role="group"
      aria-label={t('Loop')}
      className={`loop ${selected ? 'selected' : ''} ${debugClass}`}
      title={suppressTitle ? undefined : t('Loop')}
    >
      <IssueBadge blockId={block.id} issues={issues} onActiveChange={setSuppressTitle} />
      <div className="loop-cap" />
      <Sequence seqRef={{ root, parent: block.id, branch: 'body' }} blocks={block.body} />
      <div className="loop-cap end" style={{ paddingTop: beam - 12 }}>
        {loopCapContent(block)}
        {plugs.length > 0 && (
          <div className="hub cap-hub">
            {plugs.map((plug) => (
              <HubRow key={plug.name} block={block} plug={plug} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function SwitchView({ block, root }: { block: SwitchBlock; root: string }) {
  const { selected, issues, handlers, debugClass, suppressTitle, setSuppressTitle } =
    useBlockProps(block);
  const plugs = plugsOf(block);
  // Value switches have one branch per case; others a true and a false branch.
  const branches: {
    branch: SeqRef['branch'];
    blocks: Block[];
    mark: React.ReactNode;
    title: string;
  }[] = block.cases
    ? block.cases.map((c, i) => ({
        branch: `case:${i}` as SeqRef['branch'],
        blocks: c.blocks,
        title:
          (block.defaultCase ?? 0) === i
            ? t('Case {value} (default)', { value: String(c.value) })
            : t('Case {value}', { value: String(c.value) }),
        mark: (
          <span className="case-mark">
            {(block.defaultCase ?? 0) === i ? '★' : ''}
            {String(c.value)}
          </span>
        ),
      }))
    : [
        {
          branch: 'whenTrue',
          blocks: block.whenTrue,
          title: t('When true'),
          mark: <img src={iconUrl('tick')} alt={t('True')} />,
        },
        {
          branch: 'whenFalse',
          blocks: block.whenFalse,
          title: t('When false'),
          mark: <img src={iconUrl('cross')} alt={t('False')} />,
        },
      ];
  const topBeam = sequenceBeam(branches[0]?.blocks ?? []);
  return (
    <div
      {...handlers}
      role="group"
      aria-label={t('Switch on {source}: {condition}', {
        source: t(block.condition.source),
        condition: conditionText(block.condition),
      })}
      className={`switch ${selected ? 'selected' : ''} ${debugClass}`}
      title={suppressTitle ? undefined : t('Switch')}
    >
      <IssueBadge blockId={block.id} issues={issues} onActiveChange={setSuppressTitle} />
      <div className="switch-bar" style={{ paddingTop: 4 + topBeam - 16 }}>
        <div className="switch-cond" title={conditionText(block.condition)}>
          <img src={iconUrl(CONDITION_ICONS[block.condition.source])} alt="" />
        </div>
        <span style={{ fontSize: 9, fontWeight: 'bold' }}>{portsLabel(block)}</span>
        {plugs.map((plug) => (
          <div key={plug.name} className="hub cap-hub">
            <HubRow block={block} plug={plug} />
          </div>
        ))}
      </div>
      <div className="switch-branches">
        {branches.map((b) => (
          <div key={b.branch} className="switch-branch">
            <span
              className="branch-mark"
              title={b.title}
              style={{ marginTop: sequenceBeam(b.blocks) - 8 }}
            >
              {b.mark}
            </span>
            <Sequence seqRef={{ root, parent: block.id, branch: b.branch }} blocks={b.blocks} />
          </div>
        ))}
      </div>
      <div className="switch-bar end" />
    </div>
  );
}
