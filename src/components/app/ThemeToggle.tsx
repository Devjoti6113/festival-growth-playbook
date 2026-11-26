import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { APPEARANCE_KEY, parseAppearance, type Appearance } from "@/lib/theme";

export function ThemeToggle() {
  const [appearance, setAppearance] = useState<Appearance>("light");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try { setAppearance(parseAppearance(localStorage.getItem(APPEARANCE_KEY))); }
    catch { /* Appearance remains usable when storage is unavailable. */ }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    document.documentElement.classList.toggle("dark", appearance === "dark");
    try { localStorage.setItem(APPEARANCE_KEY, appearance); }
    catch { /* The selected appearance still applies to the current visit. */ }
  }, [appearance, ready]);

  const label = appearance === "light" ? "Switch to dark mode" : "Switch to light mode";
  return <Button size="icon" variant="ghost" aria-label={label} title={label} aria-pressed={appearance === "dark"}
    onClick={() => setAppearance((current) => current === "light" ? "dark" : "light")}>
    {appearance === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
  </Button>;
}