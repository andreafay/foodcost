import { useEffect, useState } from 'react'
import { num, parseInput } from '../format'

/**
 * Text field for numbers that accepts the Italian comma ("12,50").
 * Calls onChange with NaN while the text is empty or invalid.
 */
export function NumberInput({
  value,
  onChange,
  placeholder,
  className,
  autoFocus,
  ariaLabel
}: {
  value: number
  onChange: (n: number) => void
  placeholder?: string
  className?: string
  autoFocus?: boolean
  ariaLabel?: string
}) {
  const [text, setText] = useState(Number.isFinite(value) ? num(value).replace(/\./g, '') : '')
  useEffect(() => {
    // Follow outside changes without clobbering what the user is typing.
    if (parseInput(text) !== value && !(Number.isNaN(value) && !text))
      setText(Number.isFinite(value) ? num(value).replace(/\./g, '') : '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])
  return (
    <input
      inputMode="decimal"
      className={`num ${className ?? ''} ${text && Number.isNaN(parseInput(text)) ? 'invalid' : ''}`}
      value={text}
      placeholder={placeholder}
      autoFocus={autoFocus}
      aria-label={ariaLabel}
      onChange={(e) => {
        setText(e.target.value)
        onChange(parseInput(e.target.value))
      }}
    />
  )
}
