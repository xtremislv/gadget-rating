import { useColorScheme } from "react-native";

const light = { bg: "#e9eaec", card: "#ffffff", ink: "#0d0e10", mute: "#5d6168", line: "#d3d5d9", track: "#eceef1", soft: "#fff3ec" };
const dark = { bg: "#141517", card: "#1d1f22", ink: "#eef0f2", mute: "#9aa0a8", line: "#2c2f34", track: "#2a2d31", soft: "#2b1c14" };
export const ACCENT = "#ff4f00";
export const DANGER = "#e53935";

export type Theme = typeof light;
export function useTheme(): Theme {
  return useColorScheme() === "dark" ? dark : light;
}
