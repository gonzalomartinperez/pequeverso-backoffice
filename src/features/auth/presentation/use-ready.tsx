"use client";
import { useEffect, useState } from "react";

/**
 * True once the component has hydrated (an effect ran). Rendered as `data-ready`, it is the
 * observable signal tests wait for before clicking or typing: an interaction before hydration
 * would silently do nothing.
 */
export function useReady(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return ready;
}
