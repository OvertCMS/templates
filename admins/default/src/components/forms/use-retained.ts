import { useRef } from "react";

/** The last non-null value, so a dialog keeps its content while it animates closed. */
export function useRetained<T>(value: T | null): T | null {
  const last = useRef<T | null>(value);
  if (value !== null) last.current = value;
  return value ?? last.current;
}
