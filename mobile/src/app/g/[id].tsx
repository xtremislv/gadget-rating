import { useEffect, useMemo, useState } from "react";
import { Alert, Dimensions, FlatList, Linking, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Image } from "expo-image";
import Slider from "@react-native-community/slider";
import { useVideoPlayer, VideoView } from "expo-video";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { supabase } from "@/lib/supabase";
import { useSession } from "@/lib/session";
import { draftStore, isVideoFile, useGadget, youtubeId } from "@/lib/data";
import { useTheme } from "@/lib/theme";
import { CRITERIA, fmt, ratingAvg, type CriterionKey } from "@/lib/types";
import { Avatar, Btn, Meters } from "@/components/ui";
import { HistorySection } from "@/components/HistorySection";

type Vals = Record<CriterionKey, number>;
const W = Dimensions.get("window").width;

function ClipPlayer({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri);
  return <VideoView player={player} style={{ width: "100%", aspectRatio: 16 / 9, borderRadius: 14, backgroundColor: "#000" }} nativeControls />;
}

export default function GadgetScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTheme();
  const { session, profile } = useSession();
  const me = session!.user.id;
  const { gadget: g, ratings, people, state, reload } = useGadget(id);
  const mineRow = ratings.find((r) => r.user_id === me);
  const [vals, setVals] = useState<Vals>({ aesthetics: 5, visuals: 5, pricing: 5, relatability: 5, talking_points: 5 });
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (mineRow) {
      setVals({ aesthetics: +mineRow.aesthetics, visuals: +mineRow.visuals, pricing: +mineRow.pricing, relatability: +mineRow.relatability, talking_points: mineRow.talking_points == null ? 5 : +mineRow.talking_points });
      setNote(mineRow.note ?? "");
    }
  }, [mineRow?.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps

  const avg = useMemo(() => {
    if (!ratings.length) return null;
    // Per-criterion averages skip people who haven't scored that criterion (older ratings may lack Talking Points).
    const a = Object.fromEntries(CRITERIA.map(({ key }) => {
      const v = ratings.map((r) => r[key]).filter((x) => x != null).map(Number);
      return [key, v.length ? v.reduce((s, x) => s + x, 0) / v.length : null];
    })) as Record<CriterionKey, number | null>;
    const per = ratings.map((r) => ratingAvg(r)).filter((x): x is number => x != null);
    return { ...a, overall: per.length ? per.reduce((s, x) => s + x, 0) / per.length : null };
  }, [ratings]);

  if (state === "loading") return <Text style={{ color: t.mute, padding: 20 }}>Loading…</Text>;
  if (!g) return <Text style={{ color: t.ink, padding: 20 }}>This gadget isn&apos;t in the catalogue any more.</Text>;

  const tpMissing = !!mineRow && mineRow.talking_points == null;
  const name = (uid: string) => (uid === me ? "You" : people[uid]?.name || "Someone");
  const canDelete = g.added_by === me || profile?.is_admin;
  const yt = g.video_url ? youtubeId(g.video_url) : null;

  async function save() {
    setSaving(true);
    const { error } = await supabase.from("ratings").upsert({ gadget_id: id, user_id: me, ...vals, note: note.trim() || null });
    setSaving(false);
    setMsg(error ? "Couldn't save: " + error.message : "Saved. Everyone can see it now.");
    if (!error) reload();
  }
  function confirmDelete() {
    Alert.alert("Delete gadget?", "This removes it and everyone's ratings.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: async () => {
        const { error } = await supabase.from("gadgets").delete().eq("id", id);
        if (error) setMsg(error.message); else router.back();
      } },
    ]);
  }

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: g.brand || "Gadget" }} />
      {g.images.length ? (
        <FlatList horizontal pagingEnabled data={g.images} keyExtractor={(u, i) => u + i} showsHorizontalScrollIndicator={false}
          renderItem={({ item }) => <Image source={{ uri: item }} style={{ width: W, height: W * 0.85, backgroundColor: "#fff" }} contentFit="contain" />} />
      ) : null}
      {g.images.length > 1 && <Text style={{ color: t.mute, textAlign: "center", marginTop: 6, fontSize: 12 }}>Swipe for {g.images.length} photos</Text>}

      <View style={{ padding: 16, gap: 16 }}>
        <View>
          <Text style={{ color: t.ink, fontSize: 24, fontWeight: "800" }}>{g.name}</Text>
          <Text style={{ color: t.mute }}>{[g.brand, g.category, g.price].filter(Boolean).join(" · ")}</Text>
        </View>
        <Text style={{ color: t.ink, fontSize: 42, fontWeight: "800" }}>
          {fmt(avg?.overall)}<Text style={{ fontSize: 14, color: t.mute, fontWeight: "400" }}>/10 overall · {ratings.length} rating{ratings.length === 1 ? "" : "s"}</Text>
        </Text>
        <Meters s={avg} />
        {!!g.summary && <Text style={{ color: t.ink, fontSize: 15 }}>{g.summary}</Text>}
        <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap" }}>
          {g.source_url?.startsWith("https://") && <Btn title="Product page ↗" onPress={() => Linking.openURL(g.source_url!)} />}
          <Btn title="Edit" onPress={() => { draftStore.value = g; router.push({ pathname: "/edit", params: { id: g.id } }); }} />
          {canDelete && <Btn danger title="Delete" onPress={confirmDelete} />}
        </View>

        <View style={[styles.panel, { backgroundColor: t.card, borderColor: t.line }]}>
          <Text style={[styles.h, { color: t.ink }]}>{mineRow ? "Your rating" : "Rate this gadget"}  <Text style={{ fontSize: 14, color: t.mute, fontWeight: "600" }}>You: {fmt(ratingAvg(vals))}/10</Text></Text>
          {tpMissing && (
            <Text style={{ backgroundColor: t.soft, color: t.ink, padding: 10, borderRadius: 10, marginBottom: 8, fontSize: 13 }}>
              New criterion: <Text style={{ fontWeight: "700" }}>Talking Points</Text>. You rated this before it existed. Set it below and tap Update my rating.
            </Text>
          )}
          {CRITERIA.map(({ key, label, hint, color }) => (
            <View key={key} style={{ marginBottom: 6 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
                <Text style={{ color: t.ink, fontWeight: "600", fontSize: 15 }}>{label} <Text style={{ color: t.mute, fontWeight: "400", fontSize: 12 }}>{hint}</Text></Text>
                <Text style={{ color, fontWeight: "800", fontSize: 18 }}>{fmt(vals[key])}</Text>
              </View>
              <Slider minimumValue={0} maximumValue={10} step={0.5} value={vals[key]}
                onValueChange={(v) => setVals((cur) => ({ ...cur, [key]: v }))}
                minimumTrackTintColor={color} thumbTintColor={color} maximumTrackTintColor={t.line}
                accessibilityLabel={`${label} rating`} style={{ height: 40 }} />
            </View>
          ))}
          <TextInput value={note} onChangeText={setNote} maxLength={500} placeholder="Note (optional)" placeholderTextColor={t.mute}
            style={[styles.input, { borderColor: t.line, color: t.ink, backgroundColor: t.bg }]} />
          <View style={{ flexDirection: "row", gap: 10, marginTop: 12 }}>
            <Btn primary busy={saving} title={mineRow ? "Update my rating" : "Save my rating"} onPress={save} style={{ flex: 1 }} />
            {mineRow && <Btn title="Remove" onPress={async () => { await supabase.from("ratings").delete().eq("gadget_id", id).eq("user_id", me); setMsg("Removed."); reload(); }} />}
          </View>
          {!!msg && <Text style={{ color: t.mute, marginTop: 8 }}>{msg}</Text>}
        </View>

        <Text style={[styles.h, { color: t.ink }]}>Everyone&apos;s ratings</Text>
        {ratings.length === 0 && <Text style={{ color: t.mute }}>Nobody has rated this yet. Be the first.</Text>}
        {ratings.map((r) => (
          <View key={r.user_id} style={[styles.panel, { backgroundColor: t.card, borderColor: t.line, gap: 8 }]}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Avatar name={people[r.user_id]?.name} url={people[r.user_id]?.avatar_url} />
              <Text style={{ color: t.ink, fontWeight: "700", flex: 1 }}>{name(r.user_id)}</Text>
              <Text style={{ color: t.ink, fontWeight: "800", fontSize: 18 }}>{fmt(ratingAvg(r))}</Text>
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
              {CRITERIA.map((c) => <Text key={c.key} style={{ color: t.mute, fontSize: 13 }}>{c.label} <Text style={{ color: t.ink, fontWeight: "700" }}>{fmt(r[c.key])}</Text></Text>)}
            </View>
            {!!r.note && <Text style={{ color: t.mute, fontSize: 13 }}>{r.note}</Text>}
          </View>
        ))}

        {g.features.length > 0 && (
          <View style={{ gap: 6 }}>
            <Text style={[styles.h, { color: t.ink }]}>Key features</Text>
            {g.features.map((f, i) => <Text key={i} style={{ color: t.ink, fontSize: 15 }}>•  {f}</Text>)}
          </View>
        )}

        <View style={{ gap: 8 }}>
          <Text style={[styles.h, { color: t.ink }]}>Reference video</Text>
          {g.video_url && isVideoFile(g.video_url) ? <ClipPlayer uri={g.video_url} />
            : g.video_url?.startsWith("https://") ? (
              <View style={{ gap: 8 }}>
                {yt && <Image source={{ uri: `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` }} style={{ width: "100%", aspectRatio: 16 / 9, borderRadius: 14 }} />}
                <Btn primary title={yt ? "Watch on YouTube ↗" : "Watch reference video ↗"} onPress={() => Linking.openURL(g.video_url!)} />
              </View>
            ) : <Text style={{ color: t.mute }}>No video yet. Tap Edit to add one.</Text>}
        </View>

        <HistorySection gadgetId={g.id} refreshKey={g.updated_at} me={me} onRestored={reload} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  panel: { borderWidth: 1, borderRadius: 16, padding: 16 },
  h: { fontSize: 18, fontWeight: "800", marginBottom: 6 },
  input: { minHeight: 46, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 16, marginTop: 6 },
});
