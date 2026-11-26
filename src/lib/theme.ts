export type Appearance = "light" | "dark";
export const APPEARANCE_KEY = "campusfest.appearance.v1";

export function parseAppearance(value: string | null): Appearance {
  return value === "dark" ? "dark" : "light";
}