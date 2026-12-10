import { useState } from "react";
import { Linking, Pressable, ScrollView, Text, View } from "react-native";
import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import { isVideoFile, youtubeId } from "@/lib/data";
import { ACCENT, useTheme } from "@/lib/theme";
import type { VideoRef } from "@/lib/types";
import { Btn } from "./ui";

const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return "link"; } };

function ClipPlayer({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri);
  return <VideoView player={player} style={{ width: "100%", aspectRatio: 16 / 9, borderRadius: 14, backgroundColor: "#000" }} nativeControls />;
}

function Thumb({ v, width }: { v: VideoRef; width: number }) {
  const yt = youtubeId(v.url);
  const style = { width, aspectRatio: 16 / 9, borderRadius: 10, backgroundColor: "#2a2724" } as const;
  if (yt) return <Image source={{ uri: `https://i.ytimg.com/vi/${yt}/mqdefault.jpg` }} style={style} contentFit="cover" />;
  return (
    <View style={[style, { alignItems: "center", justifyContent: "center", paddingHorizontal: 6 }]}>
      <Text numberOfLines={1} style={{ color: "#e9e4db", fontSize: 11, letterSpacing: 0.5 }}>{isVideoFile(v.url) ? "▶ CLIP" : host(v.url)}</Text>
    </View>
  );
}

/** The selected video on top (plays in-app if it's an uploaded clip), the rest as a strip to pick from. */
export function VideoList({ videos }: { videos: VideoRef[] }) {
  const t = useTheme();
  const [i, setI] = useState(0);
  const sel = videos[Math.min(i, videos.length - 1)];
  if (!sel) return null;
  const yt = youtubeId(sel.url);

  return (
    <View style={{ gap: 10 }}>
      {isVideoFile(sel.url) ? <ClipPlayer key={sel.url} uri={sel.url} /> : (
        <View style={{ gap: 8 }}>
          {yt && <Image source={{ uri: `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` }} style={{ width: "100%", aspectRatio: 16 / 9, borderRadius: 14 }} />}
          <Btn primary title={yt ? "Watch on YouTube ↗" : `Watch on ${host(sel.url)} ↗`} onPress={() => Linking.openURL(sel.url)} />
        </View>
      )}
      {!!sel.caption && <Text style={{ color: t.ink, fontSize: 15 }}>{sel.caption}</Text>}

      {videos.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingVertical: 4 }}>
          {videos.map((v, j) => (
            <Pressable key={v.url + j} onPress={() => setI(j)} accessibilityRole="button" accessibilityState={{ selected: j === i }}
              accessibilityLabel={`Video ${j + 1}${v.caption ? `: ${v.caption}` : ""}`} style={{ width: 150, gap: 6 }}>
              <View style={{ borderRadius: 12, borderWidth: 2, borderColor: j === i ? ACCENT : "transparent", padding: 1 }}>
                <Thumb v={v} width={142} />
                <Text style={{ position: "absolute", left: 6, top: 6, backgroundColor: "rgba(29,27,24,.8)", color: "#fff", fontSize: 11, paddingHorizontal: 6, borderRadius: 6, overflow: "hidden" }}>{j + 1}</Text>
              </View>
              <Text numberOfLines={2} style={{ color: j === i ? t.ink : t.mute, fontSize: 13, fontWeight: j === i ? "600" : "400" }}>{v.caption || host(v.url)}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
    </View>
  );
}
