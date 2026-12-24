export default function LoadingIndicator({ label, floating = false }: { label: string; floating?: boolean }) {
  return <div className={floating ? "loading-indicator loading-floating" : "loading-indicator"} role="status" aria-live="polite">
    <span className="loading-spinner" aria-hidden="true" />
    <span>{label}</span>
  </div>;
}
