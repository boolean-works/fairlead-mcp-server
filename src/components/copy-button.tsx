"use client"
import { Button } from "@radix-ui/themes"
import { useState } from "react"

export function CopyButton({ text, label = "Copy", className }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false)
  return (
    <Button
      type="button" size="2" variant="soft" color="gray" className={className}
      aria-label={done ? "Copied" : `${label}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
          setDone(true)
          setTimeout(() => setDone(false), 1600)
        } catch { /* clipboard blocked: the text is still selectable */ }
      }}
    >
      {done ? "Copied" : "Copy"}
    </Button>
  )
}
