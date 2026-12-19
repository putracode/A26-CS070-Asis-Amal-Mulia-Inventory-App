import { useId, useLayoutEffect, useRef, useState } from "react";
import { cx } from "../lib/ui-helpers";

export function PageHeader({ pretitle, title, description, children }) {
  return (
    <div className="flex flex-wrap items-end gap-2.5">
      <div className="flex min-w-[14rem] flex-1 flex-col gap-1">
        <p className="eyebrow">{pretitle}</p>
        <h1 className="text-heading font-bold tracking-[-0.014em] text-fg">{title}</h1>
        {description && <p className="max-w-[68ch] text-body text-fg-secondary">{description}</p>}
      </div>
      {children}
    </div>
  );
}

export function Card({ as: Tag = "section", className, children, ...rest }) {
  return (
    <Tag className={cx("card", className)} {...rest}>
      {children}
    </Tag>
  );
}

export function CardHeader({ title, id, children, className }) {
  return (
    <div className={cx("card-header", className)}>
      <h2 id={id} className="card-title">
        {title}
      </h2>
      {children}
    </div>
  );
}

const badgeTones = {
  neutral: "bg-muted text-fg",
  brand: "bg-brand-soft text-brand",
  warning: "bg-warning-bg text-warning",
  danger: "bg-danger-bg text-danger",
};

export function Badge({ tone = "neutral", className, children }) {
  return (
    <span
      className={cx(
        "inline-flex items-center whitespace-nowrap rounded-sm px-2 py-0.5 text-small font-semibold",
        badgeTones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/**
 * Segmented control: a group of toggle buttons where exactly one is pressed.
 * Size "sm" matches the chart card, "md" the toolbars.
 *
 * The pressed look lives on an aria-hidden copy of the options, clipped to the
 * active button. Moving the clip slides the indicator, and background and text
 * change together. With reduced motion the clip jumps instead.
 */
export function Segmented({ label, options, value, onChange, size = "md", className, full }) {
  const groupRef = useRef(null);
  const [clip, setClip] = useState(null);
  // Full-width groups share the row, so their options may shrink on narrow screens.
  const padX = full ? "px-1.5 sm:px-3" : size === "sm" ? "px-2.5" : "px-3";
  const pad = cx(padX, size === "sm" ? "py-1 text-small" : "py-[5px] text-body-sm");
  const items = options.map((opt) => (typeof opt === "string" ? { value: opt, label: opt } : opt));
  const option = cx("inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-sm font-medium", pad, full && "min-w-0 flex-1");

  useLayoutEffect(() => {
    const group = groupRef.current;
    const measure = () => {
      const btn = group.querySelector("[aria-pressed=\"true\"]");
      if (!btn) return setClip(null);
      const right = group.offsetWidth - btn.offsetLeft - btn.offsetWidth;
      const bottom = group.offsetHeight - btn.offsetTop - btn.offsetHeight;
      setClip(`inset(${btn.offsetTop}px ${right}px ${bottom}px ${btn.offsetLeft}px round 4px)`);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(group);
    return () => ro.disconnect();
  }, [value, options.length]);

  return (
    <div
      ref={groupRef}
      role="group"
      aria-label={label}
      className={cx("relative flex rounded-md bg-muted", size === "sm" ? "p-0.5" : "p-[3px]", className)}
    >
      {items.map((o) => {
        const Icon = o.icon;
        return (
          <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)} className={cx(option, "text-fg-secondary")}>
            {Icon && <Icon aria-hidden size={14} />}
            {o.label}
          </button>
        );
      })}
      <div
        aria-hidden
        className={cx(
          "pointer-events-none absolute inset-0 flex motion-safe:transition-[clip-path] motion-safe:duration-200 motion-safe:ease-in-out",
          size === "sm" ? "p-0.5" : "p-[3px]",
          !clip && "invisible",
        )}
        style={clip ? { clipPath: clip } : undefined}
      >
        {items.map((o) => {
          const Icon = o.icon;
          return (
            <span key={o.value} className={cx(option, "bg-surface text-fg shadow-[inset_0_0_0_1px_var(--border)]")}>
              {Icon && <Icon size={14} className="text-brand" />}
              {o.label}
            </span>
          );
        })}
      </div>
    </div>
  );
}

export function LegendItem({ color, label, size = 10 }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-small text-fg-secondary">
      <span aria-hidden className="shrink-0 rounded-xs" style={{ width: size, height: size, background: color }} />
      {label}
    </span>
  );
}

export function Switch({ checked, onChange, label, disabled = false }) {
  const id = useId();
  return (
    <div className="inline-flex items-center gap-2">
      <button
        id={id}
        type="button"
        role="switch"
        aria-label={label}
        aria-checked={checked}
        disabled={disabled}
        onClick={() => !disabled && onChange(!checked)}
        className={cx(
          "relative h-5 w-[34px] shrink-0 rounded-lg p-0.5 transition-colors duration-150 ease-out disabled:cursor-not-allowed disabled:opacity-50",
          checked ? "bg-brand" : "bg-line",
        )}
      >
        <span
          aria-hidden
          className={cx(
            "block size-4 rounded-full bg-surface shadow-sm transition-transform duration-150 ease-out",
            checked && "translate-x-[14px]",
          )}
        />
      </button>
      <label htmlFor={id} className="text-body-sm text-fg-secondary">
        {label}
      </label>
    </div>
  );
}

