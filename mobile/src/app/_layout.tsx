import "@/lib/monitoring"; // first, so crashes during start-up are caught too
import { useEffect, useState } from "react";
import { ActivityIndicator, AppState, Text, View } from "react-native";
import * as Updates from "expo-updates";
import { Sentry } from "@/lib/monitoring";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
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
          <Meters s={{ aesthetics: 8.2, visuals: 9.1, pricing: 6.4, relatability: 7.7, talking_points: 8.4, freshness: 7.9 }} />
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
    <View style={{ flex: 1 }}>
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
    <UpdateBanner />
    </View>
  );
}

/**
 * Over-the-air updates: the app checks for a new version on start and whenever it comes back to
 * the foreground (at most every 30 min), downloads it in the background, then offers a restart.
 */
function UpdateBanner() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { isUpdatePending } = Updates.useUpdates();

  useEffect(() => {
    if (!Updates.isEnabled) return;
    let last = Date.now();
    const sub = AppState.addEventListener("change", async (state) => {
      if (state !== "active" || Date.now() - last < 30 * 60 * 1000) return;
      last = Date.now();
      try {
        const r = await Updates.checkForUpdateAsync();
        if (r.isAvailable) await Updates.fetchUpdateAsync();
      } catch { /* offline or no update: try again later */ }
    });
    return () => sub.remove();
  }, []);

  if (!isUpdatePending) return null;
  return (
    <View style={{ position: "absolute", left: 12, right: 12, bottom: insets.bottom + 12, backgroundColor: t.card, borderColor: t.line, borderWidth: 1, borderRadius: 16, padding: 12, flexDirection: "row", alignItems: "center", gap: 12, elevation: 6, shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 12 }}>
      <Text style={{ flex: 1, color: t.ink, fontWeight: "600" }}>A new version of the app is ready.</Text>
      <Btn primary title="Restart" onPress={() => Updates.reloadAsync()} />
    </View>
  );
}

function RootLayout() {
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <StatusBar style="auto" />
        <Gate />
      </SessionProvider>
    </SafeAreaProvider>
  );
}

export default Sentry.wrap(RootLayout);
