import { View } from "react-native";
import { colors } from "@/src/theme";

// Root index — the RootNavigator guard in _layout.tsx redirects to
// /(auth)/login or /(tabs) based on auth state.
export default function Index() {
  return <View style={{ flex: 1, backgroundColor: colors.surface }} />;
}
