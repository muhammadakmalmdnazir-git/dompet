import type { FieldValues, Path, UseFormSetError } from 'react-hook-form'
import { ApiError } from './api'

// Show the API's error where it belongs: field errors under their inputs,
// anything else as one message at the top of the form. Returns that top message.
export function applyApiError<T extends FieldValues>(err: unknown, setError: UseFormSetError<T>, fields: Path<T>[]): string | null {
  if (!(err instanceof ApiError)) return 'Something went wrong. Please try again.'

  let unplaced = false
  for (const d of err.details ?? []) {
    if (fields.includes(d.field as Path<T>)) setError(d.field as Path<T>, { message: d.message })
    else unplaced = true
  }
  return err.details && !unplaced ? null : err.message
}
