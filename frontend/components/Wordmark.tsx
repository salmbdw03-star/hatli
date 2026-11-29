export function Wordmark({ big = false }: { big?: boolean }) {
  return (
    <span className={`wordmark${big ? ' big' : ''}`} aria-label="هاتلي">
      <span className="dot" aria-hidden="true" />
      هاتلي
    </span>
  );
}
