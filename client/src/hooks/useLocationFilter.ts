import { useState, useEffect, useCallback } from "react";

const STORAGE_KEY = "forms_location_filter";

/**
 * Custom hook to persist location filter across page navigation.
 * Stores the selected location in localStorage so it survives both
 * navigation and browser refresh.
 *
 * @returns [locationFilter, setLocationFilter] - same interface as useState
 *
 * Value is "all" for no filter, or a numeric location ID as string.
 */
export function useLocationFilter(): [string, (value: string) => void] {
  // Initialize from localStorage, falling back to "all"
  const [locationFilter, setLocationFilterState] = useState<string>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      return stored || "all";
    } catch {
      // localStorage might not be available (SSR, private browsing, etc.)
      return "all";
    }
  });

  // Sync to localStorage whenever the value changes
  const setLocationFilter = useCallback((value: string) => {
    setLocationFilterState(value);
    try {
      localStorage.setItem(STORAGE_KEY, value);
    } catch {
      // Ignore localStorage errors
    }
  }, []);

  // Listen for storage events from other tabs
  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && e.newValue !== null) {
        setLocationFilterState(e.newValue);
      }
    };

    window.addEventListener("storage", handleStorageChange);
    return () => window.removeEventListener("storage", handleStorageChange);
  }, []);

  return [locationFilter, setLocationFilter];
}

/**
 * Helper to convert string filter to number | undefined for API calls.
 * Use this when the API expects locationId?: number
 */
export function parseLocationId(filter: string): number | undefined {
  return filter !== "all" ? parseInt(filter, 10) : undefined;
}
