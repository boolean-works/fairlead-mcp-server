import { CopyButton } from "./copy-button"

export function CodeBlock({ code, label, copy = true }: { code: string; label?: string; copy?: boolean }) {
  return (
    <div className="code-wrap">
      {label || copy ? (
        <div className="code-head">
          <span className="code-label">{label ?? ""}</span>
          {copy ? <CopyButton text={code} label={label ? `Copy ${label}` : "Copy code"} /> : null}
        </div>
      ) : null}
      <pre className="code" tabIndex={0} aria-label={label ? `${label} code` : "Code"}><code>{code}</code></pre>
    </div>
  )
}
