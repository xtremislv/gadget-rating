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
import { gadgetVideos, type VideoRef } from "@/lib/types";

const MAX_VIDEO = 50 * 1024 * 1024;
const MAX_VIDEOS = 12;

export default function EditScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const t = useTheme();
  const { session } = useSession();
  const [initial] = useState(() => draftStore.value ?? {});
  const [f, setF] = useState({
    name: initial.name ?? "", brand: initial.brand ?? "", category: initial.category ?? "", price: initial.price ?? "",
    summary: initial.summary ?? "", features: (initial.features ?? []).join("\n"),
    source_url: initial.source_url ?? "",
  });
  const [videos, setVideos] = useState<VideoRef[]>(() => gadgetVideos(initial));
  const [newVid, setNewVid] = useState({ url: "", caption: "" });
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
        else addVideoRef({ url: u, caption: newVid.caption.trim() || null });
      } catch (e) {
        setMsg("Upload failed: " + (e as Error).message);
        return;
      }
    }
    setMsg(kind === "videos" ? "Clip uploaded." : "");
  }

  function addVideoRef(v: VideoRef) {
    if (videos.length >= MAX_VIDEOS) { setMsg(`Up to ${MAX_VIDEOS} videos per gadget.`); return; }
    if (videos.some((x) => x.url === v.url)) { setMsg("That video is already in the list."); return; }
    setVideos((cur) => [...cur, v]);
    setNewVid({ url: "", caption: "" });
  }
  function addVideoLink() {
    const u = newVid.url.trim();
    if (!/^https:\/\//i.test(u)) { setMsg("Paste a full video link starting with https://"); return; }
    addVideoRef({ url: u, caption: newVid.caption.trim() || null });
  }
  const moveVideo = (j: number, d: number) => setVideos((cur) => {
    const n = [...cur]; const k = j + d;
    if (k < 0 || k >= n.length) return cur;
    [n[j], n[k]] = [n[k], n[j]]; return n;
  });

  async function save() {
    if (!f.name.trim()) { setMsg("Give it a name first."); return; }
    // a link typed in but not yet added with "+ Add video" still counts
    const pending = newVid.url.trim();
    const finalVideos = [...videos, ...(/^https:\/\//i.test(pending) && !videos.some((v) => v.url === pending) ? [{ url: pending, caption: newVid.caption.trim() || null }] : [])]
      .slice(0, MAX_VIDEOS).map((v) => ({ url: v.url.trim(), ...(v.caption?.trim() ? { caption: v.caption.trim() } : {}) }));
    setBusy(true);
    const row = {
      name: f.name.trim(), brand: f.brand.trim(), category: f.category.trim(), price: f.price.trim(), summary: f.summary.trim(),
      features: f.features.split("\n").map((s) => s.replace(/^[-•*\s]+/, "").trim()).filter(Boolean).slice(0, 30),
      images, source_url: f.source_url.trim() || null,
      videos: finalVideos, video_url: finalVideos[0]?.url ?? null, video_caption: finalVideos[0]?.caption ?? null,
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

        <Text style={[styles.label, { color: t.ink, marginTop: 6 }]}>Reference videos <Text style={{ color: t.mute, fontWeight: "400" }}>(up to {MAX_VIDEOS} · first is shown first)</Text></Text>
        {videos.map((v, j) => (
          <View key={v.url + j} style={[styles.vrow, { borderColor: t.line, backgroundColor: t.card }]}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Text style={styles.vnum}>{j + 1}</Text>
              <Text numberOfLines={1} style={{ flex: 1, color: t.mute, fontSize: 12 }}>{v.url}</Text>
              <Pressable onPress={() => moveVideo(j, -1)} disabled={j === 0} hitSlop={8} accessibilityLabel={`Move video ${j + 1} up`}><Text style={{ color: j === 0 ? t.line : t.ink, fontSize: 18, paddingHorizontal: 4 }}>↑</Text></Pressable>
              <Pressable onPress={() => moveVideo(j, 1)} disabled={j === videos.length - 1} hitSlop={8} accessibilityLabel={`Move video ${j + 1} down`}><Text style={{ color: j === videos.length - 1 ? t.line : t.ink, fontSize: 18, paddingHorizontal: 4 }}>↓</Text></Pressable>
              <Pressable onPress={() => setVideos(videos.filter((_, k) => k !== j))} hitSlop={8} accessibilityLabel={`Remove video ${j + 1}`}><Text style={{ color: "#e53935", fontSize: 18, paddingHorizontal: 4 }}>×</Text></Pressable>
            </View>
            <TextInput style={[input, { minHeight: 40, paddingVertical: 6 }]} value={v.caption ?? ""} maxLength={200} placeholder="Caption (optional)" placeholderTextColor={t.mute}
              onChangeText={(c) => setVideos(videos.map((x, k) => (k === j ? { ...x, caption: c } : x)))} />
          </View>
        ))}
        {videos.length < MAX_VIDEOS && (
          <>
            <TextInput style={input} value={newVid.url} onChangeText={(u) => setNewVid({ ...newVid, url: u })} placeholder="YouTube / Instagram link" placeholderTextColor={t.mute} autoCapitalize="none" keyboardType="url" onSubmitEditing={addVideoLink} />
            <TextInput style={input} value={newVid.caption} onChangeText={(c) => setNewVid({ ...newVid, caption: c })} placeholder="Caption for this video (optional)" placeholderTextColor={t.mute} maxLength={200} />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Btn title="+ Add video" onPress={addVideoLink} style={{ flex: 1 }} />
              <Btn title="Upload clip" onPress={() => pick("videos")} style={{ flex: 1 }} />
            </View>
          </>
        )}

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
  vrow: { borderWidth: 1, borderRadius: 12, padding: 10, gap: 8 },
  vnum: { width: 22, height: 22, borderRadius: 11, backgroundColor: "#22201d", color: "#fff", textAlign: "center", lineHeight: 22, fontSize: 12, overflow: "hidden" },
  x: { position: "absolute", top: 4, right: 4, width: 26, height: 26, borderRadius: 13, backgroundColor: "rgba(0,0,0,.6)", alignItems: "center", justifyContent: "center" },
});
