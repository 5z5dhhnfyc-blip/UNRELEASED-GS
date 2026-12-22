import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ImportProgress } from '../../shared/types'
import type { MenuItem } from '../app-context'

export function ContextMenu({ x, y, items, close }: { x: number; y: number; items: MenuItem[]; close(): void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ left: x, top: y })
  useLayoutEffect(() => {
    const box = ref.current!.getBoundingClientRect()
    setPos({
      left: Math.max(8, Math.min(x, innerWidth - box.width - 8)),
      top: Math.max(8, Math.min(y, innerHeight - box.height - 8))
    })
  }, [x, y, items])
  return (
    <div className="backdrop clear" onMouseDown={close} onContextMenu={e => { e.preventDefault(); close() }}>
      <div className="menu" role="menu" ref={ref} style={pos} onMouseDown={e => e.stopPropagation()}>
        {items.map((item, i) => (
          <button key={i} role="menuitem" className={item.danger ? 'danger' : ''}
            onClick={() => { close(); item.run() }}>{item.label}</button>
        ))}
      </div>
    </div>
  )
}

export interface DialogSpec {
  title: string; message?: string; initial?: string; action: string
  onSubmit(value: string): void
}

export function Dialog({ spec, close }: { spec: DialogSpec; close(): void }) {
  const [value, setValue] = useState(spec.initial ?? '')
  const asksName = spec.initial !== undefined
  return (
    <div className="backdrop" onMouseDown={close}>
      <form className="dialog" role="dialog" aria-label={spec.title} onMouseDown={e => e.stopPropagation()}
        onSubmit={e => {
          e.preventDefault()
          if (asksName && !value.trim()) return
          close()
          spec.onSubmit(value)
        }}>
        <h2>{spec.title}</h2>
        {spec.message && <p>{spec.message}</p>}
        {asksName && <input autoFocus aria-label="Name" maxLength={100} value={value}
          onFocus={e => e.target.select()} onChange={e => setValue(e.target.value)} />}
        <div className="row end">
          <button type="button" className="btn" onClick={close}>Cancel</button>
          <button type="submit" className="btn primary" autoFocus={!asksName}>{spec.action}</button>
        </div>
      </form>
    </div>
  )
}

export interface Toast { id: number; text: string; error?: boolean }

export function Toasts({ toasts, dismiss }: { toasts: Toast[]; dismiss(id: number): void }) {
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map(t => (
        <button key={t.id} className={`toast ${t.error ? 'error' : ''}`} onClick={() => dismiss(t.id)}
          title="Dismiss">{t.text}</button>
      ))}
    </div>
  )
}

export function ImportStatus() {
  const [progress, setProgress] = useState<ImportProgress | null>(null)
  useEffect(() => window.gs.onImportProgress(p => setProgress(p.done < p.total ? p : null)), [])
  if (!progress) return null
  return (
    <div className="import-status" role="status">
      <strong>Importing {progress.done + 1} of {progress.total}</strong>
      <span>{progress.name}</span>
      <progress max={progress.total} value={progress.done} />
    </div>
  )
}
