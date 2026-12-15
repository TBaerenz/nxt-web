import {
  defaultCondition,
  findBlock,
  iconOf,
  plugsOf,
  updateBlock,
  type Block,
  type Condition,
  type ConditionSource,
  type Duration,
  type MotorPort,
  type Program,
  type SensorPort,
} from '@nxt/blocks';
import { useEditor } from '../editor/EditorContext';
import { iconUrl } from '../lib/icons';
import { DataFields } from './DataFields';
import { FileChoice } from './FileChoice';
import { PicturePreview } from './PicturePreview';
import { DirectionButtons, Field, NumberInput, Radios, Select, Slider } from './fields';
import { WiredContext } from './wired';
import { blockName, mark, t } from '../lib/i18n';

const SENSOR_PORTS = [
  [1, '1'],
  [2, '2'],
  [3, '3'],
  [4, '4'],
] as const satisfies readonly (readonly [SensorPort, string])[];
const MOTOR_PORTS = [
  ['A', 'A'],
  ['B', 'B'],
  ['C', 'C'],
] as const satisfies readonly (readonly [MotorPort, string])[];

/** Settings for the selected block, shown along the bottom like the classic editor. */
export function ConfigPanel({ onEditVariables }: { onEditVariables(): void }) {
  const { state, dispatch } = useEditor();
  const found = state.selected ? findBlock(state.program, state.selected) : null;

  if (!found) {
    return (
      <section className="config-panel" aria-label={t('Configuration')}>
        <div className="config-empty">{t('Select a block to change its settings.')}</div>
      </section>
    );
  }

  const block = found.block;
  const update = (patch: Partial<Block>, key = Object.keys(patch).join(',')) =>
    dispatch({
      type: 'edit',
      update: (p) => updateBlock(p, block.id, (b) => ({ ...b, ...patch }) as Block),
      coalesce: `${block.id}:${key}`,
    });

  return (
    <section className="config-panel" aria-label={t('{v1} settings', { v1: blockName(block) })}>
      <div className="config-side">
        <img src={iconUrl(iconOf(block), 32)} alt="" />
        {block.kind === 'myBlock'
          ? (state.program.myBlocks.find((m) => m.id === block.ref)?.name ?? t('My Block'))
          : blockName(block)}
      </div>
      <div className="config-body">
        <WiredContext.Provider value={wiredLabels(state.program, block)}>
          <BlockFields
            block={block}
            update={update}
            program={state.program}
            onEditVariables={onEditVariables}
          />
        </WiredContext.Provider>
      </div>
    </section>
  );
}

/** Labels of the block's input plugs that have a wire going in. */
function wiredLabels(program: Program, block: Block): ReadonlySet<string> {
  const into = new Set(program.wires.filter((w) => w.to.block === block.id).map((w) => w.to.plug));
  return new Set(
    plugsOf(block)
      .filter((p) => into.has(p.name))
      .map((p) => p.label),
  );
}

interface FieldsProps {
  block: Block;
  update(patch: Partial<Block>, key?: string): void;
  program: Program;
  onEditVariables(): void;
}

function DurationField({ value, onChange }: { value: Duration; onChange(d: Duration): void }) {
  return (
    <Field label={mark('Duration')} icon="hourglass">
      {value.unit !== 'unlimited' && (
        <NumberInput
          label={mark('Duration amount')}
          value={value.value}
          min={0}
          step={value.unit === 'degrees' ? 1 : 0.1}
          onChange={(n) => onChange({ unit: value.unit, value: n })}
        />
      )}
      <Select
        label={mark('Duration unit')}
        value={value.unit}
        options={[
          ['unlimited', t('Unlimited')],
          ['degrees', t('Degrees')],
          ['rotations', t('Rotations')],
          ['seconds', t('Seconds')],
        ]}
        onChange={(unit) =>
          onChange(
            unit === 'unlimited'
              ? { unit }
              : {
                  unit,
                  value: value.unit === 'unlimited' ? (unit === 'degrees' ? 360 : 1) : value.value,
                },
          )
        }
      />
    </Field>
  );
}

function NextAction({
  value,
  onChange,
  id,
}: {
  value: 'brake' | 'coast';
  onChange(v: 'brake' | 'coast'): void;
  id: string;
}) {
  return (
    <Field label={mark('Next action')}>
      <Radios
        name={`next-${id}`}
        value={value}
        options={[
          ['brake', t('Brake')],
          ['coast', t('Coast')],
        ]}
        onChange={onChange}
      />
    </Field>
  );
}

function BlockFields({ block, update, program, onEditVariables }: FieldsProps) {
  const variableOptions = program.variables.map((v) => [v.name, v.name] as const);
  switch (block.kind) {
    case 'move':
      return (
        <>
          <Field label={mark('Port')} icon="cog">
            {(['A', 'B', 'C'] as const).map((p) => (
              <label key={p} className="check">
                <input
                  type="checkbox"
                  checked={block.ports.includes(p)}
                  onChange={(e) =>
                    update({
                      ports: e.target.checked
                        ? [...block.ports, p].sort()
                        : block.ports.filter((x) => x !== p),
                    })
                  }
                />
                {p}
              </label>
            ))}
          </Field>
          <Field label={mark('Direction')}>
            <DirectionButtons
              value={block.direction}
              onChange={(direction) => update({ direction })}
            />
          </Field>
          <Field label={mark('Steering')}>
            <span>{block.ports[0] ?? ''}</span>
            <Slider
              label={mark('Steering')}
              min={-100}
              max={100}
              value={block.steering}
              onChange={(steering) => update({ steering })}
              end={<span>{block.ports[1] ?? ''}</span>}
            />
          </Field>
          <Field label={mark('Power')}>
            <Slider
              label={mark('Power')}
              min={0}
              max={100}
              value={block.power}
              onChange={(power) => update({ power })}
            />
          </Field>
          <DurationField value={block.duration} onChange={(duration) => update({ duration })} />
          <NextAction
            id={block.id}
            value={block.nextAction}
            onChange={(nextAction) => update({ nextAction })}
          />
        </>
      );
    case 'motor':
      return (
        <>
          <Field label={mark('Port')} icon="cog">
            <Radios
              name={`port-${block.id}`}
              value={block.port}
              options={MOTOR_PORTS}
              onChange={(port) => update({ port })}
            />
          </Field>
          <Field label={mark('Direction')}>
            <DirectionButtons
              value={block.direction}
              onChange={(direction) => update({ direction })}
            />
          </Field>
          <Field label={mark('Power')}>
            <Slider
              label={mark('Power')}
              min={0}
              max={100}
              value={block.power}
              onChange={(power) => update({ power })}
            />
          </Field>
          <Field label={mark('Control')}>
            <label className="check">
              <input
                type="checkbox"
                checked={block.regulated}
                onChange={(e) => update({ regulated: e.target.checked })}
              />
              {t('Motor power (keep speed under load)')}
            </label>
          </Field>
          <DurationField value={block.duration} onChange={(duration) => update({ duration })} />
          <Field label={mark('Wait')}>
            <label className="check">
              <input
                type="checkbox"
                checked={block.wait}
                onChange={(e) => update({ wait: e.target.checked })}
              />
              {t('Wait for completion')}
            </label>
          </Field>
          <NextAction
            id={block.id}
            value={block.nextAction}
            onChange={(nextAction) => update({ nextAction })}
          />
        </>
      );
    case 'sound':
      return (
        <>
          <Field label={mark('Action')} icon="sound">
            <Radios
              name={`sound-${block.id}`}
              value={block.action}
              options={[
                ['tone', t('Tone')],
                ['file', t('Sound file')],
                ['stop', t('Stop')],
              ]}
              onChange={(action) => update({ action })}
            />
          </Field>
          {block.action === 'tone' && (
            <Field label={mark('Tone')}>
              <NumberInput
                label={mark('Frequency')}
                value={block.frequency}
                min={200}
                max={14000}
                onChange={(frequency) => update({ frequency })}
              />
              {t('Hz')}
              <Select
                label={mark('Note')}
                value={String(block.frequency)}
                options={NOTES}
                onChange={(f) => update({ frequency: Number(f) })}
              />
            </Field>
          )}
          {block.action === 'file' && (
            <Field label={mark('File')}>
              <FileChoice
                label={mark('Sound file')}
                extension="rso"
                value={block.file.replace(/\.rso$/i, '')}
                onChange={(file) => update({ file })}
              />
            </Field>
          )}
          {block.action !== 'stop' && (
            <>
              {block.action === 'tone' && (
                <Field label={mark('Duration')}>
                  <NumberInput
                    label={mark('Seconds')}
                    value={block.seconds}
                    min={0}
                    step={0.1}
                    onChange={(seconds) => update({ seconds })}
                  />
                  {t('seconds')}
                </Field>
              )}
              <Field label={mark('Volume')} icon="sound">
                <Slider
                  label={mark('Volume')}
                  min={0}
                  max={100}
                  value={block.volume}
                  onChange={(volume) => update({ volume })}
                />
              </Field>
              <Field label={mark('Wait')}>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={block.wait}
                    onChange={(e) => update({ wait: e.target.checked })}
                  />
                  {t('Wait for completion')}
                </label>
                {block.action === 'file' && (
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={block.repeat}
                      onChange={(e) => update({ repeat: e.target.checked })}
                    />
                    {t('Repeat')}
                  </label>
                )}
              </Field>
            </>
          )}
        </>
      );
    case 'display':
      return (
        <>
          <Field label={mark('Action')} icon="monitor">
            <Select
              label={mark('Display action')}
              value={block.action}
              options={[
                ['text', t('Text')],
                ['variable', t('Number variable')],
                ['image', t('Image')],
                ['drawing', t('Drawing')],
                ['reset', t('Clear screen')],
              ]}
              onChange={(action) =>
                // Pictures are placed by pixel, like in NXT-G; start at the bottom-left.
                update(action === 'image' && block.y === undefined ? { action, y: 0 } : { action })
              }
            />
          </Field>
          {block.action === 'drawing' && (
            <>
              <Field label={mark('Shape')}>
                <Radios
                  name={`ds-${block.id}`}
                  value={block.shape ?? 'line'}
                  options={[
                    ['point', t('Point')],
                    ['line', t('Line')],
                    ['circle', t('Circle')],
                  ]}
                  onChange={(shape) => update({ shape })}
                />
              </Field>
              <Field label={mark('From')}>
                X
                <NumberInput
                  label="X"
                  value={block.x}
                  min={0}
                  max={99}
                  onChange={(x) => update({ x })}
                />
                Y
                <NumberInput
                  label="Y"
                  value={block.y ?? 0}
                  min={0}
                  max={63}
                  onChange={(y) => update({ y })}
                />
              </Field>
              {(block.shape ?? 'line') === 'line' && (
                <Field label={mark('To')}>
                  X
                  <NumberInput
                    label={mark('End X')}
                    value={block.endX ?? 0}
                    min={0}
                    max={99}
                    onChange={(endX) => update({ endX })}
                  />
                  Y
                  <NumberInput
                    label={mark('End Y')}
                    value={block.endY ?? 0}
                    min={0}
                    max={63}
                    onChange={(endY) => update({ endY })}
                  />
                </Field>
              )}
              {block.shape === 'circle' && (
                <Field label={mark('Radius')}>
                  <NumberInput
                    label={mark('Radius')}
                    value={block.radius ?? 5}
                    min={0}
                    max={63}
                    onChange={(radius) => update({ radius })}
                  />
                </Field>
              )}
            </>
          )}
          {block.action === 'image' && (
            <Field label={mark('File')} icon="monitor_window">
              <FileChoice
                label={mark('Picture file')}
                extension="ric"
                value={(block.image ?? 'Smile 01').replace(/\.ric$/i, '')}
                onChange={(image) => update({ image })}
              />
            </Field>
          )}
          {block.action === 'text' && (
            <Field label={mark('Text')} icon="text">
              <input
                className="text-input"
                aria-label={t('Text')}
                value={block.text}
                onChange={(e) => update({ text: e.target.value })}
              />
            </Field>
          )}
          {block.action === 'variable' && (
            <Field label={mark('Variable')} icon="tag_red">
              <Select
                label={mark('Variable')}
                value={block.variable}
                options={variableOptions}
                onChange={(variable) => update({ variable })}
              />
            </Field>
          )}
          {block.action !== 'reset' && block.action !== 'drawing' && (
            <>
              <Field label={mark('Position')}>
                X
                <NumberInput
                  label={mark('X position')}
                  value={block.x}
                  min={0}
                  max={99}
                  onChange={(x) => update({ x })}
                />
                {block.action === 'image' ? (
                  <>
                    Y
                    <NumberInput
                      label={mark('Y position (from the bottom)')}
                      value={block.y ?? (8 - block.line) * 8}
                      min={0}
                      max={63}
                      onChange={(y) => update({ y })}
                    />
                  </>
                ) : (
                  <>
                    {t('Line')}
                    <Select
                      label={mark('Line')}
                      value={block.line}
                      options={[1, 2, 3, 4, 5, 6, 7, 8].map((n) => [n, String(n)] as const)}
                      onChange={(line) => update({ line })}
                    />
                  </>
                )}
              </Field>
              <Field label={mark('Display')}>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={block.clear}
                    onChange={(e) => update({ clear: e.target.checked })}
                  />
                  {t('Clear first')}
                </label>
              </Field>
            </>
          )}
          {block.action === 'image' && (
            <PicturePreview
              name={block.image ?? 'Smile 01'}
              x={block.x}
              y={block.y ?? (8 - block.line) * 8}
            />
          )}
        </>
      );
    case 'wait':
      return (
        <>
          <Field label={mark('Control')} icon="hourglass">
            <Select
              label={mark('Wait for')}
              value={block.control.type === 'time' ? 'time' : block.control.condition.source}
              options={[['time', t('Time')], ...CONDITION_OPTIONS]}
              onChange={(v) =>
                update({
                  control:
                    v === 'time'
                      ? { type: 'time', seconds: 1 }
                      : { type: 'sensor', condition: defaultCondition(v as ConditionSource) },
                })
              }
            />
          </Field>
          {block.control.type === 'time' ? (
            <Field label={mark('Until')}>
              <NumberInput
                label={mark('Seconds')}
                value={block.control.seconds}
                min={0}
                step={0.1}
                onChange={(seconds) => update({ control: { type: 'time', seconds } })}
              />
              {t('seconds')}
            </Field>
          ) : (
            <ConditionFields
              id={block.id}
              condition={block.control.condition}
              variables={variableOptions}
              onChange={(condition) => update({ control: { type: 'sensor', condition } })}
            />
          )}
        </>
      );
    case 'loop': {
      const control = block.control;
      return (
        <>
          <Field label={mark('Control')} icon="arrow_refresh">
            <Select
              label={mark('Loop control')}
              value={control.type === 'sensor' ? control.condition.source : control.type}
              options={[
                ['forever', t('Forever')],
                ['count', t('Count')],
                ['time', t('Time')],
                ...CONDITION_OPTIONS,
                ['logic', t('Logic (wired value)')],
              ]}
              onChange={(v) =>
                update({
                  control:
                    v === 'forever'
                      ? { type: 'forever' }
                      : v === 'count'
                        ? { type: 'count', count: 2 }
                        : v === 'time'
                          ? { type: 'time', seconds: 5 }
                          : { type: 'sensor', condition: defaultCondition(v as ConditionSource) },
                })
              }
            />
          </Field>
          {control.type === 'count' && (
            <Field label={mark('Count')}>
              <NumberInput
                label={mark('Count')}
                value={control.count}
                min={0}
                onChange={(count) => update({ control: { type: 'count', count } })}
              />
              {t('times')}
            </Field>
          )}
          {control.type === 'time' && (
            <Field label={mark('Until')}>
              <NumberInput
                label={mark('Seconds')}
                value={control.seconds}
                min={0}
                step={0.1}
                onChange={(seconds) => update({ control: { type: 'time', seconds } })}
              />
              {t('seconds')}
            </Field>
          )}
          {control.type === 'sensor' && (
            <ConditionFields
              id={block.id}
              condition={control.condition}
              variables={variableOptions}
              onChange={(condition) => update({ control: { type: 'sensor', condition } })}
            />
          )}
          {control.type !== 'forever' && (
            <p className="sim-muted" style={{ margin: 0 }}>
              {t('Checked after each pass.')}
            </p>
          )}
          <Field label={mark('Counter')}>
            <label className="check">
              <input
                type="checkbox"
                checked={block.showCounter ?? false}
                onChange={(e) => update({ showCounter: e.target.checked })}
              />
              {t('Show counter plug')}
            </label>
          </Field>
        </>
      );
    }
    case 'switch':
      return (
        <>
          <Field label={mark('Control')} icon="arrow_switch">
            <Select
              label={mark('Switch on')}
              value={block.condition.source}
              options={[
                ...CONDITION_OPTIONS,
                ['logic', t('Logic (wired value)')],
                ['value', t('Value (wired number or text)')],
              ]}
              onChange={(v) =>
                update(
                  v === 'value'
                    ? ({
                        condition: defaultCondition(v),
                        cases: [
                          { value: 0, blocks: [] },
                          { value: 1, blocks: [] },
                        ],
                        defaultCase: 0,
                      } as Partial<Block>)
                    : ({ condition: defaultCondition(v), cases: undefined } as Partial<Block>),
                )
              }
            />
          </Field>
          {block.condition.source === 'value' ? (
            <CaseFields block={block} update={update} />
          ) : (
            <>
              <ConditionFields
                id={block.id}
                condition={block.condition}
                variables={variableOptions}
                onChange={(condition) => update({ condition, cases: undefined } as Partial<Block>)}
              />
              <p style={{ margin: 0, color: 'var(--text-muted)' }}>
                {t('Top branch runs when true, bottom when false.')}
              </p>
            </>
          )}
        </>
      );
    case 'resetRotation':
      return (
        <Field label={mark('Port')} icon="cog">
          <Radios
            name={`port-${block.id}`}
            value={block.port}
            options={MOTOR_PORTS}
            onChange={(port) => update({ port })}
          />
        </Field>
      );
    case 'variable':
      return (
        <>
          <Field label={mark('Variable')} icon="tag_red">
            <Select
              label={mark('Variable')}
              value={block.name}
              options={variableOptions}
              onChange={(name) => update({ name })}
            />
            <button type="button" className="btn" onClick={onEditVariables}>
              {t('Edit variables…')}
            </button>
          </Field>
          <Field label={mark('Action')}>
            <Radios
              name={`var-${block.id}`}
              value={block.action}
              options={[
                ['read', t('Read')],
                ['set', t('Set to')],
                ['change', t('Change by')],
              ]}
              onChange={(action) => update({ action })}
            />
          </Field>
          <Field label={mark('Value')}>
            <NumberInput
              label={mark('Value')}
              value={block.value}
              step={1}
              onChange={(value) => update({ value })}
            />
          </Field>
        </>
      );
    case 'myBlock':
      return <p>{t('Double-click the block to open and edit it.')}</p>;
    case 'myBlockParam':
      return (
        <>
          <Field label={mark('Name')} icon="tag_red">
            <input
              className="text-input"
              aria-label={t('Parameter name')}
              value={block.name}
              maxLength={24}
              onChange={(e) => update({ name: e.target.value })}
            />
          </Field>
          <Field label={mark('Direction')}>
            <Radios
              name={`param-${block.id}`}
              value={block.direction}
              options={[
                ['in', t('Input (the caller wires a value in)')],
                ['out', t('Output (hands a value back)')],
              ]}
              onChange={(direction) => update({ direction })}
            />
          </Field>
          <Field label={mark('Type')}>
            <Select
              label={mark('Parameter type')}
              value={block.valueType}
              options={[
                ['number', t('Number')],
                ['logic', t('Logic')],
                ['text', t('Text')],
              ]}
              onChange={(valueType) => update({ valueType })}
            />
          </Field>
        </>
      );
    case 'stop':
      return <p>{t('Ends the program when reached.')}</p>;
    case 'resetTimer':
      return (
        <Field label={mark('Timer')} icon="stopwatch_finish">
          <Radios
            name={`rt-${block.id}`}
            value={String(block.timer ?? 1)}
            options={[
              ['1', '1'],
              ['2', '2'],
              ['3', '3'],
            ]}
            onChange={(t) => update({ timer: Number(t) as 1 | 2 | 3 })}
          />
        </Field>
      );
    case 'file':
      return (
        <>
          <Field label={mark('Action')} icon="page_white_text">
            <Radios
              name={`fa-${block.id}`}
              value={block.action}
              options={[
                ['read', t('Read')],
                ['write', t('Write')],
                ['close', t('Close')],
                ['delete', t('Delete')],
              ]}
              onChange={(action) => update({ action })}
            />
          </Field>
          <Field label={mark('Name')}>
            <input
              className="text-input"
              aria-label={t('File name')}
              value={block.file}
              maxLength={15}
              onChange={(e) => update({ file: e.target.value })}
            />
          </Field>
          {(block.action === 'read' || block.action === 'write') && (
            <Field label={mark('Type')}>
              <Radios
                name={`ft-${block.id}`}
                value={block.type}
                options={[
                  ['text', t('Text')],
                  ['number', t('Number')],
                ]}
                onChange={(type) => update({ type })}
              />
            </Field>
          )}
          {block.action === 'write' && (
            <Field label={mark('Value')}>
              {block.type === 'text' ? (
                <input
                  className="text-input"
                  aria-label={t('Text to write')}
                  value={block.text}
                  onChange={(e) => update({ text: e.target.value })}
                />
              ) : (
                <NumberInput
                  label={mark('Number to write')}
                  value={block.number}
                  onChange={(number) => update({ number })}
                />
              )}
            </Field>
          )}
        </>
      );
    case 'sendMessage':
    case 'receiveMessage':
      return (
        <>
          {block.kind === 'sendMessage' && (
            <Field label={mark('Connection')} icon="bluetooth">
              <Radios
                name={`mc-${block.id}`}
                value={String(block.connection)}
                options={[
                  ['0', t('0 (master)')],
                  ['1', '1'],
                  ['2', '2'],
                  ['3', '3'],
                ]}
                onChange={(c) => update({ connection: Number(c) as 0 | 1 | 2 | 3 })}
              />
            </Field>
          )}
          <Field
            label={mark('Mailbox')}
            icon={block.kind === 'sendMessage' ? 'email_go' : 'email_open'}
          >
            <Select
              label={mark('Mailbox')}
              value={block.mailbox}
              options={[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => [n, String(n)] as const)}
              onChange={(mailbox) => update({ mailbox })}
            />
          </Field>
          <Field label={mark('Type')}>
            <Radios
              name={`mt-${block.id}`}
              value={block.type}
              options={[
                ['text', t('Text')],
                ['number', t('Number')],
                ['logic', t('Logic')],
              ]}
              onChange={(type) => update({ type })}
            />
          </Field>
          {block.kind === 'sendMessage' && (
            <Field label={mark('Message')}>
              {block.type === 'number' && (
                <NumberInput
                  label={mark('Message')}
                  value={block.number}
                  onChange={(number) => update({ number })}
                />
              )}
              {block.type === 'logic' && (
                <Radios
                  name={`ml-${block.id}`}
                  value={block.logic ? 'true' : 'false'}
                  options={[
                    ['true', t('True')],
                    ['false', t('False')],
                  ]}
                  onChange={(v) => update({ logic: v === 'true' })}
                />
              )}
              {block.type === 'text' && (
                <input
                  className="text-input"
                  aria-label={t('Message')}
                  value={block.text}
                  maxLength={58}
                  onChange={(e) => update({ text: e.target.value })}
                />
              )}
            </Field>
          )}
        </>
      );
    case 'constant':
      return (
        <>
          <Field label={mark('Type')} icon="anchor">
            <Radios
              name={`ct-${block.id}`}
              value={block.valueType}
              options={[
                ['number', t('Number')],
                ['logic', t('Logic')],
                ['text', t('Text')],
              ]}
              onChange={(valueType) => update({ valueType })}
            />
          </Field>
          <Field label={mark('Value')}>
            {block.valueType === 'number' && (
              <NumberInput
                label={mark('Value')}
                value={block.number}
                onChange={(number) => update({ number })}
              />
            )}
            {block.valueType === 'logic' && (
              <Radios
                name={`cv-${block.id}`}
                value={block.logic ? 'true' : 'false'}
                options={[
                  ['true', t('True')],
                  ['false', t('False')],
                ]}
                onChange={(v) => update({ logic: v === 'true' })}
              />
            )}
            {block.valueType === 'text' && (
              <input
                className="text-input"
                aria-label={t('Value')}
                value={block.text}
                onChange={(e) => update({ text: e.target.value })}
              />
            )}
          </Field>
        </>
      );
    case 'colorLamp':
      return (
        <>
          <Field label={mark('Port')} icon="connect">
            <Radios
              name={`lp-${block.id}`}
              value={String(block.port)}
              options={SENSOR_PORTS.map(([n, t]) => [String(n), t] as const)}
              onChange={(p) => update({ port: Number(p) as SensorPort })}
            />
          </Field>
          <Field label={mark('Action')} icon="color_adjustment">
            <Radios
              name={`lo-${block.id}`}
              value={block.on ? 'on' : 'off'}
              options={[
                ['on', t('On')],
                ['off', t('Off')],
              ]}
              onChange={(v) => update({ on: v === 'on' })}
            />
          </Field>
          <Field label={mark('Color')}>
            <Radios
              name={`lc-${block.id}`}
              value={block.color}
              options={[
                ['red', t('Red')],
                ['green', t('Green')],
                ['blue', t('Blue')],
              ]}
              onChange={(color) => update({ color })}
            />
          </Field>
        </>
      );
    case 'sensor':
      return (
        <>
          <Field label={mark('Sensor')} icon="hand_point">
            <Select
              label={mark('Sensor')}
              value={block.condition.source}
              options={SENSOR_BLOCK_OPTIONS}
              onChange={(source) =>
                update({ condition: defaultCondition(source) } as Partial<Block>)
              }
            />
          </Field>
          <ConditionFields
            id={block.id}
            condition={block.condition}
            variables={variableOptions}
            onChange={(condition) => update({ condition } as Partial<Block>)}
          />
        </>
      );
    default:
      return <DataFields block={block} update={update} />;
  }
}

const SENSOR_BLOCK_OPTIONS = [
  ['touch', mark('Touch sensor')],
  ['light', mark('Light sensor')],
  ['sound', mark('Sound sensor')],
  ['ultrasonic', mark('Ultrasonic sensor')],
  ['color', mark('Color sensor')],
  ['rotation', mark('Rotation sensor')],
  ['timer', mark('Timer')],
  ['button', mark('NXT buttons')],
] as const;

const CONDITION_OPTIONS = [
  ['touch', mark('Touch sensor')],
  ['light', mark('Light sensor')],
  ['sound', mark('Sound sensor')],
  ['ultrasonic', mark('Ultrasonic sensor')],
  ['color', mark('Color sensor')],
  ['rotation', mark('Rotation sensor')],
  ['timer', mark('Timer')],
  ['button', mark('NXT buttons')],
  ['variable', mark('Variable')],
] as const satisfies readonly (readonly [ConditionSource, string])[];

const COLOR_OPTIONS = [
  ['black', mark('Black')],
  ['blue', mark('Blue')],
  ['green', mark('Green')],
  ['yellow', mark('Yellow')],
  ['red', mark('Red')],
  ['white', mark('White')],
] as const;

/** Case values and default case of a value switch. */
function CaseFields({
  block,
  update,
}: {
  block: Extract<Block, { kind: 'switch' }>;
  update(patch: Partial<Block>): void;
}) {
  const cases = block.cases ?? [];
  const text = block.condition.source === 'value' && block.condition.valueType === 'text';
  const setCases = (next: typeof cases, defaultCase = block.defaultCase ?? 0) =>
    update({ cases: next, defaultCase: Math.min(defaultCase, next.length - 1) } as Partial<Block>);
  return (
    <>
      <Field label={mark('Type')}>
        <Radios
          name={`vt-${block.id}`}
          value={text ? 'text' : 'number'}
          options={[
            ['number', t('Number')],
            ['text', t('Text')],
          ]}
          onChange={(valueType) =>
            update({ condition: { source: 'value', valueType } } as Partial<Block>)
          }
        />
      </Field>
      <Field label={mark('Cases')} icon="chart_bullseye">
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
          {cases.map((c, i) => (
            <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
              <input
                type="radio"
                name={`def-${block.id}`}
                title={t('Default case')}
                aria-label={t('Make case {v1} the default', { v1: i + 1 })}
                checked={(block.defaultCase ?? 0) === i}
                onChange={() => setCases(cases, i)}
              />
              {text ? (
                <input
                  className="num-input"
                  aria-label={t('Case {v1} value', { v1: i + 1 })}
                  value={String(c.value)}
                  onChange={(e) =>
                    setCases(cases.map((x, k) => (k === i ? { ...x, value: e.target.value } : x)))
                  }
                />
              ) : (
                <NumberInput
                  value={typeof c.value === 'number' ? c.value : Number(c.value) || 0}
                  label={t('Case {v1} value', { v1: i + 1 })}
                  onChange={(n) =>
                    setCases(cases.map((x, k) => (k === i ? { ...x, value: n } : x)))
                  }
                />
              )}
            </span>
          ))}
          <button
            type="button"
            className="btn"
            style={{ minWidth: 0 }}
            onClick={() => setCases([...cases, { value: text ? '' : cases.length, blocks: [] }])}
          >
            {t('+ Case')}
          </button>
          <button
            type="button"
            className="btn"
            style={{ minWidth: 0 }}
            disabled={cases.length <= 2}
            onClick={() => setCases(cases.slice(0, -1))}
          >
            {t('− Case')}
          </button>
        </div>
      </Field>
      <p style={{ margin: 0, color: 'var(--text-muted)' }}>
        {t('Wire a value into the switch plug. The marked case runs when no value matches.')}
      </p>
    </>
  );
}

const NOTES = [
  ['262', 'C4'],
  ['294', 'D4'],
  ['330', 'E4'],
  ['349', 'F4'],
  ['392', 'G4'],
  ['440', 'A4'],
  ['494', 'B4'],
  ['523', 'C5'],
  ['587', 'D5'],
  ['659', 'E5'],
  ['698', 'F5'],
  ['784', 'G5'],
  ['880', 'A5'],
] as const;

const COMPARE = [
  ['<', '<'],
  ['>', '>'],
] as const;

function ConditionFields({
  id,
  condition: c,
  variables,
  onChange,
}: {
  id: string;
  condition: Condition;
  variables: readonly (readonly [string, string])[];
  onChange(c: Condition): void;
}) {
  const port =
    'port' in c && typeof c.port === 'number' ? (
      <Field label={mark('Port')} icon="connect">
        <Radios
          name={`sport-${id}`}
          value={String(c.port)}
          options={SENSOR_PORTS.map(([n, t]) => [String(n), t] as const)}
          onChange={(p) => onChange({ ...c, port: Number(p) as SensorPort } as Condition)}
        />
      </Field>
    ) : null;

  switch (c.source) {
    case 'logic':
      return <p style={{ margin: 0 }}>{t('Wire a yes/no value into the block’s plug.')}</p>;
    case 'touch':
      return (
        <>
          {port}
          <Field label={mark('Action')} icon="hand_point">
            <Radios
              name={`touch-${id}`}
              value={c.action}
              options={[
                ['pressed', t('Pressed')],
                ['released', t('Released')],
                ['bumped', t('Bumped')],
              ]}
              onChange={(action) => onChange({ ...c, action })}
            />
          </Field>
        </>
      );
    case 'light':
    case 'sound':
      return (
        <>
          {port}
          <Field label={mark('Until')} icon={c.source === 'light' ? 'lightbulb' : 'microphone'}>
            <Select
              label={mark('Compare')}
              value={c.compare}
              options={COMPARE}
              onChange={(compare) => onChange({ ...c, compare })}
            />
            <Slider
              label={mark('Level')}
              min={0}
              max={100}
              value={c.value}
              onChange={(value) => onChange({ ...c, value })}
            />
          </Field>
          <Field label={c.source === 'light' ? 'Function' : 'Mode'}>
            {c.source === 'light' ? (
              <label className="check">
                <input
                  type="checkbox"
                  checked={c.floodlight}
                  onChange={(e) => onChange({ ...c, floodlight: e.target.checked })}
                />
                {t('Generate light')}
              </label>
            ) : (
              <label className="check">
                <input
                  type="checkbox"
                  checked={c.dba}
                  onChange={(e) => onChange({ ...c, dba: e.target.checked })}
                />
                {t('dBA (human hearing)')}
              </label>
            )}
          </Field>
        </>
      );
    case 'ultrasonic':
      return (
        <>
          {port}
          <Field label={mark('Until')} icon="eye">
            <Select
              label={mark('Compare')}
              value={c.compare}
              options={COMPARE}
              onChange={(compare) => onChange({ ...c, compare })}
            />
            <NumberInput
              label={mark('Distance')}
              value={c.value}
              min={0}
              max={255}
              onChange={(value) => onChange({ ...c, value })}
            />
            <Select
              label={mark('Unit')}
              value={c.unit}
              options={[
                ['cm', 'cm'],
                ['in', 'inches'],
              ]}
              onChange={(unit) => onChange({ ...c, unit })}
            />
          </Field>
        </>
      );
    case 'rotation':
      return (
        <>
          <Field label={mark('Port')} icon="cog">
            <Radios
              name={`rport-${id}`}
              value={c.port}
              options={MOTOR_PORTS}
              onChange={(p) => onChange({ ...c, port: p })}
            />
          </Field>
          <Field label={mark('Until')} icon="arrow_rotate_clockwise">
            <Select
              label={mark('Compare')}
              value={c.compare}
              options={COMPARE}
              onChange={(compare) => onChange({ ...c, compare })}
            />
            <NumberInput
              label={mark('Amount')}
              value={c.value}
              step={c.unit === 'degrees' ? 1 : 0.1}
              onChange={(value) => onChange({ ...c, value })}
            />
            <Select
              label={mark('Unit')}
              value={c.unit}
              options={[
                ['degrees', t('Degrees')],
                ['rotations', t('Rotations')],
              ]}
              onChange={(unit) => onChange({ ...c, unit })}
            />
          </Field>
        </>
      );
    case 'timer':
      return (
        <>
          <Field label={mark('Timer')} icon="stopwatch_start">
            <Radios
              name={`tm-${id}`}
              value={String(c.timer ?? 1)}
              options={[
                ['1', '1'],
                ['2', '2'],
                ['3', '3'],
              ]}
              onChange={(t) => onChange({ ...c, timer: Number(t) as 1 | 2 | 3 })}
            />
          </Field>
          <Field label={mark('Until')}>
            <Select
              label={mark('Compare')}
              value={c.compare}
              options={COMPARE}
              onChange={(compare) => onChange({ ...c, compare })}
            />
            <NumberInput
              label={mark('Seconds')}
              value={c.seconds}
              min={0}
              step={0.1}
              onChange={(seconds) => onChange({ ...c, seconds })}
            />
            {t('seconds')}
          </Field>
        </>
      );
    case 'button':
      return (
        <>
          <Field label={mark('Button')} icon="joystick">
            <Select
              label={mark('Button')}
              value={c.button}
              options={[
                ['enter', t('Enter (orange)')],
                ['left', t('Left')],
                ['right', t('Right')],
              ]}
              onChange={(button) => onChange({ ...c, button })}
            />
          </Field>
          <Field label={mark('Action')}>
            <Radios
              name={`btn-${id}`}
              value={c.action}
              options={[
                ['pressed', t('Pressed')],
                ['released', t('Released')],
                ['bumped', t('Bumped')],
              ]}
              onChange={(action) => onChange({ ...c, action })}
            />
          </Field>
        </>
      );
    case 'value':
      return null;
    case 'color':
      return (
        <>
          {port}
          <Field label={mark('Mode')} icon="color_wheel">
            <Radios
              name={`cm-${id}`}
              value={c.mode}
              options={[
                ['range', t('Color')],
                ['light', t('Light level')],
              ]}
              onChange={(mode) => onChange({ ...c, mode })}
            />
          </Field>
          {c.mode === 'range' ? (
            <Field label={mark('Until')}>
              <Select
                label={mark('Inside or outside')}
                value={c.inside ? 'inside' : 'outside'}
                options={[
                  ['inside', t('Inside range')],
                  ['outside', t('Outside range')],
                ]}
                onChange={(v) => onChange({ ...c, inside: v === 'inside' })}
              />
              <Select
                label={mark('From color')}
                value={c.from}
                options={COLOR_OPTIONS}
                onChange={(from) => onChange({ ...c, from })}
              />
              {t('to')}
              <Select
                label={mark('To color')}
                value={c.to}
                options={COLOR_OPTIONS}
                onChange={(to) => onChange({ ...c, to })}
              />
            </Field>
          ) : (
            <>
              <Field label={mark('Until')}>
                <Select
                  label={mark('Compare')}
                  value={c.compare}
                  options={COMPARE}
                  onChange={(compare) => onChange({ ...c, compare })}
                />
                <Slider
                  label={mark('Level')}
                  min={0}
                  max={100}
                  value={c.value}
                  onChange={(value) => onChange({ ...c, value })}
                />
              </Field>
              <Field label={mark('Lamp')}>
                <Select
                  label={mark('Lamp color')}
                  value={c.lamp}
                  options={[
                    ['red', t('Red')],
                    ['green', t('Green')],
                    ['blue', t('Blue')],
                    ['none', t('None')],
                  ]}
                  onChange={(lamp) => onChange({ ...c, lamp })}
                />
              </Field>
            </>
          )}
        </>
      );
    case 'variable':
      return (
        <Field label={mark('Until')} icon="tag_red">
          <Select
            label={mark('Variable')}
            value={c.name}
            options={variables}
            onChange={(name) => onChange({ ...c, name })}
          />
          <Select
            label={mark('Compare')}
            value={c.compare}
            options={[...COMPARE, ['=', '=']]}
            onChange={(compare) => onChange({ ...c, compare })}
          />
          <NumberInput
            label={mark('Value')}
            value={c.value}
            onChange={(value) => onChange({ ...c, value })}
          />
        </Field>
      );
  }
}
