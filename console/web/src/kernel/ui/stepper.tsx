import { cx } from './cx.ts';

/**
 * The steps of a wizard, in a row: the finished ones are ticked, the current one is marked, the rest wait.
 * It only shows where the person is. The page moves the steps (Goal N, #577: the Today wizard).
 */
export function Stepper(props: { label: string; steps: readonly string[]; current: number }) {
  return (
    <ol aria-label={props.label} data-part="stepper" className="mb-4 flex flex-wrap gap-2">
      {props.steps.map((title, i) => {
        const state = i < props.current ? 'done' : i === props.current ? 'current' : 'later';
        return (
          <li
            key={title}
            data-step={i + 1}
            data-state={state}
            aria-current={state === 'current' ? 'step' : undefined}
            className={cx(
              'flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium',
              state === 'current' && 'bg-primary text-primary-foreground',
              state === 'done' && 'bg-ok-soft text-ok',
              state === 'later' && 'bg-muted text-muted-foreground',
            )}
          >
            <span aria-hidden>{i + 1}</span>
            {title}
          </li>
        );
      })}
    </ol>
  );
}
