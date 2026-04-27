interface Props {
  size?: "sm" | "md";
  iconOnly?: boolean;
}

export function Logo({ size = "md", iconOnly = false }: Props) {
  const dim = size === "sm" ? 20 : 24;
  const textClass =
    size === "sm" ? "text-sm font-semibold tracking-tight" : "font-bold tracking-tight";

  return (
    <div className="flex items-center gap-2.5">
      <svg
        width={dim}
        height={dim}
        viewBox="0 0 20 20"
        fill="none"
        className="shrink-0"
        aria-hidden="true"
      >
        <rect width="20" height="20" rx="5.5" fill="var(--color-primary)" />
        <circle cx="10" cy="5.9" r="2.2" fill="var(--color-primary-foreground)" />
        <line
          x1="7"
          y1="10.6"
          x2="13"
          y2="10.6"
          stroke="var(--color-primary-foreground)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <line
          x1="4.6"
          y1="14.6"
          x2="15.4"
          y2="14.6"
          stroke="var(--color-primary-foreground)"
          strokeWidth="2.2"
          strokeLinecap="round"
          opacity="0.6"
        />
      </svg>
      {!iconOnly && <span className={textClass}>Groundwork</span>}
    </div>
  );
}
