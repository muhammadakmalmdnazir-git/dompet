import { useEffect, useId, useState, type ReactNode } from 'react'

// Filter controls for list pages. Each <label> is linked to its control with htmlFor/id,
// so the accessible name is just the label text.

const controlClass =
    'block h-10 w-full rounded-lg border-0 px-3 text-sm ring-1 ring-slate-300 focus:ring-2 focus:ring-brand-600 focus:outline-none'

function Labelled({ label, children }: { label: string; children: (id: string) => ReactNode }) {
    const id = useId()
    return (
        <div className="space-y-1.5">
            <label htmlFor={id} className="block text-sm font-medium text-slate-700">
                {label}
            </label>
            {children(id)}
        </div>
    )
}

export function FilterSelect({
    label,
    value,
    onChange,
    options,
    allLabel,
}: {
    label: string
    value: string
    onChange: (value: string) => void
    options: { value: string; label: string }[]
    allLabel: string
}) {
    return (
        <Labelled label={label}>
            {(id) => (
                <select id={id} className={controlClass} value={value} onChange={(e) => onChange(e.target.value)}>
                    <option value="">{allLabel}</option>
                    {options.map((o) => (
                        <option key={o.value} value={o.value}>
                            {o.label}
                        </option>
                    ))}
                </select>
            )}
        </Labelled>
    )
}

export function FilterDate({
    label,
    value,
    onChange,
    min,
    max,
}: {
    label: string
    value: string
    onChange: (value: string) => void
    min?: string
    max?: string
}) {
    return (
        <Labelled label={label}>
            {(id) => (
                <input
                    id={id}
                    type="date"
                    className={controlClass}
                    value={value}
                    min={min || undefined}
                    max={max || undefined}
                    onChange={(e) => onChange(e.target.value)}
                />
            )}
        </Labelled>
    )
}

// Text search that waits until you stop typing (300 ms) before updating the filter,
// instead of sending a request on every keystroke ("debouncing").
export function SearchInput({
    label,
    value,
    onChange,
    placeholder,
}: {
    label: string
    value: string
    onChange: (value: string) => void
    placeholder?: string
}) {
    const [text, setText] = useState(value)

    // If the filter changes from outside (e.g. "Clear filters"), show the new value.
    // (Adjusting state during render when a prop changes — the pattern React recommends.)
    const [lastValue, setLastValue] = useState(value)
    if (value !== lastValue) {
        setLastValue(value)
        setText(value)
    }

    useEffect(() => {
        if (text === value) return
        const timer = setTimeout(() => onChange(text.trim()), 300)
        return () => clearTimeout(timer) // typed again within 300 ms -> restart the wait
    }, [text, value, onChange])

    return (
        <Labelled label={label}>
            {(id) => (
                <input
                    id={id}
                    type="search"
                    className={controlClass}
                    value={text}
                    placeholder={placeholder}
                    onChange={(e) => setText(e.target.value)}
                />
            )}
        </Labelled>
    )
}