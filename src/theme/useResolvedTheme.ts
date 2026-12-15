import { useEffect, useState } from "react";
import type { ResolvedTheme, ThemeMode } from "../types";
import { getSystemPrefersDark, resolveThemeMode } from "./applyTheme";

export function useSystemPrefersDark(): boolean {
  const [prefersDark, setPrefersDark] = useState<boolean>(() =>
    getSystemPrefersDark()
  );

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return;
    }
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    setPrefersDark(mq.matches);

    const handleChange = (event: MediaQueryListEvent) => {
      setPrefersDark(event.matches);
    };

    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", handleChange);
      return () => mq.removeEventListener("change", handleChange);
    }
    if (typeof mq.addListener === "function") {
      mq.addListener(handleChange);
      return () => mq.removeListener(handleChange);
    }
  }, []);

  return prefersDark;
}

export function useResolvedTheme(theme: ThemeMode): ResolvedTheme {
  const prefersDark = useSystemPrefersDark();
  return resolveThemeMode(theme, prefersDark);
}
