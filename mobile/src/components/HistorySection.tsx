import { useState } from "react";
import { Alert, Pressable, Text, View } from "react-native";
import { useTheme } from "@/lib/theme";
import { restoreFromHistory, useHistory } from "@/lib/data";
import { actionVerb, describeChanges, timeAgo, type HistoryEntry } from "@/lib/history";
import { Avatar, Btn } from "./ui";

/** "Edit history" on a gadget screen: who changed what, with undo. */
export function HistorySection({ gadgetId, refreshKey, me, onRestored }: { gadgetId: string; refreshKey?: string; me: string; onRestored: () => void }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const { entries, people, loading, reload } = useHistory(gadgetId, refreshKey);
  const who = (id: string | null) => (!id ? "Someone" : id === me ? "You" : people[id]?.name || "Someone");

  function undo(e: HistoryEntry) {
    Alert.alert("Undo this edit?", "The gadget's details go back to how they were before this change.", [
      { text: "Cancel", style: "cancel" },
      { text: "Undo", onPress: async () => {
        const err = await restoreFromHistory(e.id);
        if (err) Alert.alert("Couldn't undo", err);
        else { reload(); onRestored(); }
      } },
    ]);
  }

  return (
    <View style={{ borderWidth: 1, borderColor: t.line, backgroundColor: t.card, borderRadius: 16, padding: 16 }}>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }}
        style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Text style={{ color: t.ink, fontSize: 18, fontWeight: "800" }}>Edit history {open ? "▴" : "▾"}</Text>
        <Text style={{ color: t.mute, fontSize: 12 }}>{loading ? "…" : `${entries.length} change${entries.length === 1 ? "" : "s"}`}</Text>
      </Pressable>
      {open && !loading && !entries.length && <Text style={{ color: t.mute, marginTop: 10 }}>No changes recorded yet.</Text>}
      {open && entries.map((e, i) => (
        <View key={e.id} style={{ flexDirection: "row", gap: 10, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: t.line, marginTop: i ? 0 : 8 }}>
          <Avatar name={people[e.changed_by ?? ""]?.name} url={people[e.changed_by ?? ""]?.avatar_url} />
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={{ color: t.ink }}><Text style={{ fontWeight: "700" }}>{who(e.changed_by)}</Text> {actionVerb[e.action]} <Text style={{ color: t.mute, fontSize: 12 }}>· {timeAgo(e.changed_at)}</Text></Text>
            {describeChanges(e).map((line, j) => <Text key={j} style={{ color: t.mute, fontSize: 13 }}>•  {line}</Text>)}
            {e.action === "update" && <Btn title="Undo this edit" onPress={() => undo(e)} style={{ alignSelf: "flex-start", minHeight: 38, marginTop: 6 }} />}
          </View>
        </View>
      ))}
    </View>
  );
}
