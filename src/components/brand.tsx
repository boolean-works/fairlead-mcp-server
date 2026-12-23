export function Mark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <circle cx="16" cy="16" r="8.5" fill="none" stroke="var(--amber-9)" strokeWidth="3.2" />
      <path d="M2.5 24.5 29.5 7.5" stroke="var(--gray-12)" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  )
}
