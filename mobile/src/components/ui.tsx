import { ActivityIndicator, Pressable, StyleSheet, Text, View, type PressableProps, type ViewStyle } from "react-native";
import { Image } from "expo-image";
import { ACCENT, useTheme } from "@/lib/theme";
import { CRITERIA, fmt, type Scores } from "@/lib/types";

export function Meters({ s }: { s?: Partial<Scores> | null }) {
  const t = useTheme();
  return (
    <View style={{ gap: 6 }}>
      {CRITERIA.map(({ key, label }) => {
        const v = Number(s?.[key]) || 0;
        return (
          <View key={key} style={styles.meterRow}>
            <Text style={[styles.meterLabel, { color: t.ink }]}>{label}</Text>
            <View style={[styles.track, { backgroundColor: t.track }]}>
              <View style={[styles.fill, { width: `${v * 10}%` }]} />
            </View>
            <Text style={[styles.meterVal, { color: t.ink }]}>{fmt(s?.[key])}</Text>
          </View>
        );
      })}
    </View>
  );
}

export function Btn({ title, primary, danger, busy, style, ...rest }: PressableProps & { title: string; primary?: boolean; danger?: boolean; busy?: boolean; style?: ViewStyle }) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      {...rest}
      style={({ pressed }) => [
        styles.btn,
        { backgroundColor: primary ? ACCENT : t.card, borderColor: primary ? ACCENT : t.line, opacity: pressed || rest.disabled ? 0.7 : 1 },
        style,
      ]}
    >
      {busy ? <ActivityIndicator color={primary ? "#fff" : ACCENT} /> :
        <Text style={{ color: primary ? "#fff" : danger ? "#e53935" : t.ink, fontWeight: "600", fontSize: 15 }}>{title}</Text>}
    </Pressable>
  );
}

export function Avatar({ name, url, size = 28 }: { name?: string | null; url?: string | null; size?: number }) {
  const t = useTheme();
  if (url && url.startsWith("https://")) return <Image source={{ uri: url }} style={{ width: size, height: size, borderRadius: size / 2 }} />;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: t.track, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: t.ink, fontWeight: "700", fontSize: size * 0.42 }}>{(name || "?").slice(0, 1).toUpperCase()}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  meterRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  meterLabel: { width: 86, fontSize: 13 },
  track: { flex: 1, height: 7, borderRadius: 9, overflow: "hidden" },
  fill: { height: "100%", backgroundColor: ACCENT, borderRadius: 9 },
  meterVal: { width: 30, textAlign: "right", fontSize: 13, fontVariant: ["tabular-nums"] },
  btn: { minHeight: 46, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, alignItems: "center", justifyContent: "center" },
});
