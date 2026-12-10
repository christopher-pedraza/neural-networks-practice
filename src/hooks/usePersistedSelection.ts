import { useEffect, useState } from 'react'

/**
 * A filter selection ("which of `available` are shown") persisted in localStorage.
 * It stores what the user switched OFF, so categories/types that appear later
 * (e.g. after generating a new question file) are shown by default.
 * Values matched by `defaultOff` work the other way round: hidden until the user switches
 * them on, which is remembered under `<storageKey>:shown`.
 */
export function usePersistedSelection<T extends string>(
  storageKey: string,
  available: T[],
  defaultOff: (value: T) => boolean = () => false,
) {
  const [selected, setSelected] = useState<Set<T>>(() => {
    const hidden = readList(storageKey)
    const shown = readList(`${storageKey}:shown`)
    return new Set(available.filter((a) => (defaultOff(a) ? shown.includes(a) : !hidden.includes(a))))
  })

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(available.filter((a) => !defaultOff(a) && !selected.has(a))))
      localStorage.setItem(`${storageKey}:shown`, JSON.stringify(available.filter((a) => defaultOff(a) && selected.has(a))))
    } catch {
      /* storage unavailable: the filter still works for this page load */
    }
    // `available` is fixed for the lifetime of the loaded data.
  }, [selected, storageKey])

  return [selected, setSelected] as const
}

function readList(key: string): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as unknown
    if (Array.isArray(saved)) return saved.filter((x): x is string => typeof x === 'string')
  } catch {
    /* ignore corrupt storage */
  }
  return []
}
