import { useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Image } from "expo-image";
import { router, Stack } from "expo-router";
import { useSession } from "@/lib/session";
import { draftStore, importFromLink, useCatalogue } from "@/lib/data";
import { ACCENT, useTheme } from "@/lib/theme";
import { CRITERIA, fmt, missingCriteria, type CriterionKey } from "@/lib/types";
import { Avatar, Btn, Meters } from "@/components/ui";

type Sort = "new" | "overall" | CriterionKey | "unrated";
const SORTS: { k: Sort; l: string }[] = [
  { k: "new", l: "Newest" }, { k: "overall", l: "Overall" },
  ...CRITERIA.map((c) => ({ k: c.key as Sort, l: c.label })), { k: "unrated", l: "Not rated by me" },
];

export default function Catalogue() {
  const t = useTheme();
  const { session, profile, signOut } = useSession();
  const { gadgets, scores, mine, loading, error, reload } = useCatalogue(session?.user.id);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>("new");

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    let l = gadgets.filter((g) => !s || [g.name, g.brand, g.category].join(" ").toLowerCase().includes(s));
    if (sort === "unrated") l = l.filter((g) => !mine[g.id]);
    else if (sort !== "new") l = [...l].sort((a, b) => (Number(scores[b.id]?.[sort]) || -1) - (Number(scores[a.id]?.[sort]) || -1));
    return l;
  }, [gadgets, scores, mine, q, sort]);

  async function doImport() {
    const u = url.trim();
    if (!/^https?:\/\//i.test(u)) { setMsg("Paste a full link starting with https://"); return; }
    setBusy(true); setMsg("Reading the product page…");
    const { data, error: e } = await importFromLink(u);
    draftStore.value = data ?? { source_url: u, _note: e };
    setBusy(false); setMsg(""); setUrl("");
    router.push("/edit");
  }

  const header = (
    <View style={{ gap: 12, paddingBottom: 12 }}>
      <TextInput value={url} onChangeText={setUrl} placeholder="Paste a product link" placeholderTextColor={t.mute}
        autoCapitalize="none" keyboardType="url" style={[styles.input, { backgroundColor: t.card, borderColor: t.line, color: t.ink }]}
        onSubmitEditing={doImport} returnKeyType="go" />
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Btn primary busy={busy} title="Import from link" onPress={doImport} style={{ flex: 1 }} />
        <Btn title="Add manually" onPress={() => { draftStore.value = {}; router.push("/edit"); }} />
      </View>
      {!!msg && <Text style={{ color: t.mute }}>{msg}</Text>}
      <TextInput value={q} onChangeText={setQ} placeholder="Search gadgets" placeholderTextColor={t.mute}
        style={[styles.input, { backgroundColor: t.card, borderColor: t.line, color: t.ink }]} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {SORTS.map((s) => (
          <Pressable key={s.k} onPress={() => setSort(s.k)} style={[styles.chip, { borderColor: sort === s.k ? ACCENT : t.line, backgroundColor: sort === s.k ? ACCENT : t.card }]}>
            <Text style={{ color: sort === s.k ? "#fff" : t.ink, fontWeight: "600" }}>{s.l}</Text>
          </Pressable>
        ))}
      </ScrollView>
      {!!error && <Text style={{ color: "#e53935" }}>{error}</Text>}
    </View>
  );

  return (
    <>
      <Stack.Screen options={{
        headerRight: () => (
          <Pressable onPress={signOut} accessibilityLabel="Sign out" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Avatar name={profile?.name} url={profile?.avatar_url} />
            <Text style={{ color: t.mute }}>Sign out</Text>
          </Pressable>
        ),
      }} />
      <FlatList
        data={list}
        keyExtractor={(g) => g.id}
        contentContainerStyle={{ padding: 16, gap: 14 }}
        ListHeaderComponent={header}
        refreshControl={<RefreshControl refreshing={false} onRefresh={reload} tintColor={ACCENT} />}
        ListEmptyComponent={
          <View style={[styles.empty, { borderColor: t.line }]}>
            <Text style={{ color: t.ink, fontWeight: "700", fontSize: 17 }}>
              {loading ? "Loading…" : gadgets.length ? (sort === "unrated" ? "You've rated everything" : "Nothing matches") : "No gadgets yet"}
            </Text>
            {!loading && !gadgets.length && <Text style={{ color: t.mute, marginTop: 6 }}>Paste a product link above to add the first one.</Text>}
          </View>
        }
        renderItem={({ item: g }) => {
          const s = scores[g.id];
          return (
            <Pressable onPress={() => router.push(`/g/${g.id}`)} style={[styles.card, { backgroundColor: t.card, borderColor: t.line }]}>
              <View style={[styles.ph, { backgroundColor: "#fff" }]}>
                {g.images[0] ? <Image source={{ uri: g.images[0] }} style={{ width: "100%", height: "100%" }} contentFit="contain" transition={150} />
                  : <Text style={{ color: t.mute }}>No photo</Text>}
              </View>
              <View style={{ padding: 14, gap: 10 }}>
                <View style={{ flexDirection: "row", gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: t.ink, fontSize: 17, fontWeight: "700" }} numberOfLines={2}>{g.name}</Text>
                    <Text style={{ color: t.mute, fontSize: 13 }}>{[g.brand, g.price].filter(Boolean).join(" · ")}</Text>
                  </View>
                  <View style={{ alignItems: "flex-end" }}>
                    <Text style={{ color: t.ink, fontSize: 26, fontWeight: "800" }}>{fmt(s?.overall)}<Text style={{ fontSize: 13, color: t.mute, fontWeight: "400" }}>/10</Text></Text>
                    <Text style={{ color: t.mute, fontSize: 12 }}>{s?.rating_count ?? 0} rating{s?.rating_count === 1 ? "" : "s"}</Text>
                  </View>
                </View>
                <Meters s={s} />
                {!mine[g.id] ? <Text style={{ color: ACCENT, fontWeight: "600", fontSize: 13 }}>Rate this →</Text>
                  : missingCriteria(mine[g.id]).length ? <Text style={{ color: ACCENT, fontWeight: "600", fontSize: 13 }}>+ Finish your rating: {missingCriteria(mine[g.id]).join(", ")} →</Text>
                  : null}
              </View>
            </Pressable>
          );
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, fontSize: 16 },
  chip: { paddingHorizontal: 14, height: 38, borderRadius: 19, borderWidth: 1, justifyContent: "center" },
  card: { borderWidth: 1, borderRadius: 16, overflow: "hidden" },
  ph: { aspectRatio: 4 / 3, alignItems: "center", justifyContent: "center" },
  empty: { borderWidth: 2, borderStyle: "dashed", borderRadius: 16, padding: 40, alignItems: "center" },
});
