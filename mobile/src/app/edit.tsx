import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { supabase } from "@/lib/supabase";
import { useSession } from "@/lib/session";
import { draftStore, uploadMedia } from "@/lib/data";
import { useTheme } from "@/lib/theme";
import { Btn } from "@/components/ui";

const MAX_VIDEO = 50 * 1024 * 1024;

export default function EditScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const t = useTheme();
  const { session } = useSession();
  const [initial] = useState(() => draftStore.value ?? {});
  const [f, setF] = useState({
    name: initial.name ?? "", brand: initial.brand ?? "", category: initial.category ?? "", price: initial.price ?? "",
    summary: initial.summary ?? "", features: (initial.features ?? []).join("\n"),
    source_url: initial.source_url ?? "", video_url: initial.video_url ?? "",
  });
  const [images, setImages] = useState<string[]>(initial.images ?? []);
  const [msg, setMsg] = useState(initial._note ?? (initial.partial ? "The page only gave part of the details. Fill in the rest." : initial.name && !id ? "Imported from the link. Check everything, then save." : ""));
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF((cur) => ({ ...cur, [k]: v }));

  async function pick(kind: "images" | "videos") {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: [kind], allowsMultipleSelection: kind === "images", quality: 0.85, selectionLimit: 8 });
    if (res.canceled) return;
    for (const [i, a] of res.assets.entries()) {
      if (kind === "videos" && (a.fileSize ?? 0) > MAX_VIDEO) { setMsg("That clip is over 50 MB. Upload it to YouTube and paste the link instead."); return; }
      setMsg(kind === "videos" ? "Uploading clip…" : `Uploading photo ${i + 1} of ${res.assets.length}…`);
      try {
        const u = await uploadMedia(session!.user.id, a.uri, a.mimeType);
        if (kind === "images") setImages((cur) => [...cur, u]);
        else setF((cur) => ({ ...cur, video_url: u }));
      } catch (e) {
        setMsg("Upload failed: " + (e as Error).message);
        return;
      }
    }
    setMsg(kind === "videos" ? "Clip uploaded." : "");
  }

  async function save() {
    if (!f.name.trim()) { setMsg("Give it a name first."); return; }
    setBusy(true);
    const row = {
      name: f.name.trim(), brand: f.brand.trim(), category: f.category.trim(), price: f.price.trim(), summary: f.summary.trim(),
      features: f.features.split("\n").map((s) => s.replace(/^[-•*\s]+/, "").trim()).filter(Boolean).slice(0, 30),
      images, source_url: f.source_url.trim() || null, video_url: f.video_url.trim() || null,
    };
    const res = id
      ? await supabase.from("gadgets").update(row).eq("id", id).select("id").single()
      : await supabase.from("gadgets").insert({ ...row, added_by: session!.user.id }).select("id").single();
    setBusy(false);
    if (res.error) { setMsg("Couldn't save: " + res.error.message); return; }
    draftStore.value = null;
    if (id) router.back();
    else router.replace(`/g/${res.data.id}`);
  }

  const input = [styles.input, { backgroundColor: t.card, borderColor: t.line, color: t.ink }];

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Stack.Screen options={{ title: id ? "Edit gadget" : "New gadget" }} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
        {!!msg && <Text style={[styles.msg, { backgroundColor: t.soft, color: t.ink }]}>{msg}</Text>}

        <Text style={[styles.label, { color: t.ink }]}>Name</Text>
        <TextInput style={input} value={f.name} onChangeText={set("name")} maxLength={200} />
        <Text style={[styles.label, { color: t.ink }]}>Brand</Text>
        <TextInput style={input} value={f.brand} onChangeText={set("brand")} />
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.label, { color: t.ink }]}>Category</Text>
            <TextInput style={input} value={f.category} onChangeText={set("category")} placeholder="Phone, earbuds…" placeholderTextColor={t.mute} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.label, { color: t.ink }]}>Price</Text>
            <TextInput style={input} value={f.price} onChangeText={set("price")} placeholder="₹24,999" placeholderTextColor={t.mute} />
          </View>
        </View>
        <Text style={[styles.label, { color: t.ink }]}>Product link</Text>
        <TextInput style={input} value={f.source_url} onChangeText={set("source_url")} autoCapitalize="none" keyboardType="url" />
        <Text style={[styles.label, { color: t.ink }]}>Short summary</Text>
        <TextInput style={[input, { minHeight: 70 }]} value={f.summary} onChangeText={set("summary")} multiline maxLength={600} />
        <Text style={[styles.label, { color: t.ink }]}>Key features <Text style={{ color: t.mute, fontWeight: "400" }}>(one per line)</Text></Text>
        <TextInput style={[input, { minHeight: 140, textAlignVertical: "top" }]} value={f.features} onChangeText={set("features")} multiline />

        <Text style={[styles.label, { color: t.ink, marginTop: 6 }]}>Photos</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {images.map((u, i) => (
            <View key={u + i} style={[styles.thumb, { borderColor: t.line }]}>
              <Image source={{ uri: u }} style={{ width: "100%", height: "100%" }} contentFit="contain" />
              <Pressable onPress={() => setImages(images.filter((_, j) => j !== i))} style={styles.x} accessibilityLabel="Remove photo">
                <Text style={{ color: "#fff", fontWeight: "800" }}>×</Text>
              </Pressable>
            </View>
          ))}
        </View>
        <Btn title="Add photos" onPress={() => pick("images")} />

        <Text style={[styles.label, { color: t.ink, marginTop: 6 }]}>Reference video</Text>
        <TextInput style={input} value={f.video_url} onChangeText={set("video_url")} placeholder="YouTube / Instagram link" placeholderTextColor={t.mute} autoCapitalize="none" keyboardType="url" />
        <Btn title="…or upload a clip (max 50 MB)" onPress={() => pick("videos")} />

        <Btn primary busy={busy} title={id ? "Save changes" : "Add to catalogue"} onPress={save} style={{ marginTop: 12 }} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
  label: { fontWeight: "600", fontSize: 14, marginBottom: -6 },
  msg: { padding: 12, borderRadius: 10, fontSize: 14 },
  thumb: { width: 88, height: 88, borderRadius: 10, overflow: "hidden", borderWidth: 1, backgroundColor: "#fff" },
  x: { position: "absolute", top: 4, right: 4, width: 26, height: 26, borderRadius: 13, backgroundColor: "rgba(0,0,0,.6)", alignItems: "center", justifyContent: "center" },
});
