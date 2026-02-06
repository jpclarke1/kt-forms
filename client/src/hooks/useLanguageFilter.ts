import { useState, useEffect, useCallback } from "react";

const STORAGE_KEY = "forms_language_filter";

/**
 * Custom hook to persist language filter across page navigation.
 * Stores the selected language in localStorage so it survives both
 * navigation and browser refresh.
 *
 * @returns [languageFilter, setLanguageFilter] - same interface as useState
 *
 * Value is "all" for no filter, or "en"/"es" for specific languages.
 */
export function useLanguageFilter(): [string, (value: string) => void] {
  // Initialize from localStorage, falling back to "all"
  const [languageFilter, setLanguageFilterState] = useState<string>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      // Validate stored value
      if (stored === "all" || stored === "en" || stored === "es") {
        return stored;
      }
      return "all";
    } catch {
      // localStorage might not be available (SSR, private browsing, etc.)
      return "all";
    }
  });

  // Sync to localStorage whenever the value changes
  const setLanguageFilter = useCallback((value: string) => {
    setLanguageFilterState(value);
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
        setLanguageFilterState(e.newValue);
      }
    };

    window.addEventListener("storage", handleStorageChange);
    return () => window.removeEventListener("storage", handleStorageChange);
  }, []);

  return [languageFilter, setLanguageFilter];
}
