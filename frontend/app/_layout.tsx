import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";
import { useFonts } from "expo-font";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { StatusBar } from "expo-status-bar";

import { useIconFonts } from "@/src/hooks/use-icon-fonts";
import { ToastProvider } from "@/src/components/Toast";

// Keep the native splash visible from cold start until icon fonts register.
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [iconsLoaded, iconsError] = useIconFonts();
  const [fontsLoaded, fontsError] = useFonts({
    "Rajdhani-Regular": require("@/assets/fonts/Rajdhani-Regular.ttf"),
    "Rajdhani-Medium": require("@/assets/fonts/Rajdhani-Medium.ttf"),
    "Rajdhani-SemiBold": require("@/assets/fonts/Rajdhani-SemiBold.ttf"),
    "Rajdhani-Bold": require("@/assets/fonts/Rajdhani-Bold.ttf"),
    "IBMPlexSans-Regular": require("@/assets/fonts/IBMPlexSans-Regular.ttf"),
    "IBMPlexSans-Medium": require("@/assets/fonts/IBMPlexSans-Medium.ttf"),
    "IBMPlexSans-SemiBold": require("@/assets/fonts/IBMPlexSans-SemiBold.ttf"),
    "IBMPlexSans-Bold": require("@/assets/fonts/IBMPlexSans-Bold.ttf"),
  });

  const ready = (iconsLoaded || iconsError) && (fontsLoaded || fontsError);

  useEffect(() => {
    if (ready) {
      SplashScreen.hideAsync();
    }
  }, [ready]);

  if (!ready) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: "#111111" }}>
      <StatusBar style="light" />
      <ToastProvider>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: "#111111" } }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="clip/[id]" options={{ presentation: "card" }} />
        </Stack>
      </ToastProvider>
    </GestureHandlerRootView>
  );
}
