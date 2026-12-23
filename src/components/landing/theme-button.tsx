"use client";

import { MoonStar, Sun } from "lucide-react";
import { setTheme } from "../ui/theme";
import { IconButton } from "../ui/primitives";

export function ThemeButton() {
  const toggle = () => setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
  return <><IconButton label="Use dark theme" icon={MoonStar} onClick={toggle} className="[[data-theme=dark]_&]:hidden" /><IconButton label="Use light theme" icon={Sun} onClick={toggle} className="[[data-theme=light]_&]:hidden" /></>;
}
