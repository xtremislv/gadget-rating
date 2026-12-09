import { useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { SessionProvider, useSession } from "@/lib/session";
import { ACCENT, useTheme } from "@/lib/theme";
import { Btn, Meters } from "@/components/ui";

function Gate() {
  const { session, status, signIn, signedOutReason, retry } = useSession();
  const t = useTheme();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (status === "loading")
    return <View style={{ flex: 1, backgroundColor: t.bg, alignItems: "center", justifyContent: "center" }}><ActivityIndicator color={ACCENT} /></View>;

  if (status === "offline")
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: t.bg, justifyContent: "center", padding: 24 }}>
        <View style={{ backgroundColor: t.card, borderRadius: 20, padding: 24, gap: 14, borderWidth: 1, borderColor: t.line }}>
          <Text style={{ fontSize: 22, fontWeight: "800", color: t.ink }}>Can&apos;t reach the server</Text>
          <Text style={{ color: t.mute, fontSize: 15 }}>You&apos;re still signed in. Check your internet connection and try again.</Text>
          <Btn primary title="Retry" onPress={retry} />
        </View>
      </SafeAreaView>
    );

  if (!session)
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: t.bg, justifyContent: "center", padding: 24 }}>
        <View style={{ backgroundColor: t.card, borderRadius: 20, padding: 24, gap: 18, borderWidth: 1, borderColor: t.line }}>
          <Meters s={{ aesthetics: 8.2, visuals: 9.1, pricing: 6.4, relatability: 7.7, talking_points: 8.4 }} />
          <Text style={{ fontSize: 34, fontWeight: "800", color: t.ink, letterSpacing: -0.5 }}>
            Gadget <Text style={{ color: ACCENT }}>Rating</Text>
          </Text>
          <Text style={{ color: t.mute, fontSize: 16 }}>Add gadgets from any product link, rate them out of 10, and see how everyone else scored them.</Text>
          <Btn primary busy={busy} title="Continue with Google" onPress={async () => {
            setBusy(true); setErr(null);
            setErr(await signIn());
            setBusy(false);
          }} />
          {err && <Text style={{ color: "#e53935" }}>{err}</Text>}
          {!err && signedOutReason && <Text style={{ color: t.mute, fontSize: 13 }}>You were signed out: {signedOutReason}</Text>}
        </View>
      </SafeAreaView>
    );

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: t.bg },
        headerTintColor: t.ink,
        headerTitleStyle: { fontWeight: "700" },
        contentStyle: { backgroundColor: t.bg },
      }}
    >
      <Stack.Screen name="index" options={{ title: "Gadget Rating" }} />
      <Stack.Screen name="g/[id]" options={{ title: "" }} />
      <Stack.Screen name="edit" options={{ title: "Gadget", presentation: "modal" }} />
      <Stack.Screen name="auth-callback" options={{ headerShown: false }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <StatusBar style="auto" />
        <Gate />
      </SessionProvider>
    </SafeAreaProvider>
  );
}
