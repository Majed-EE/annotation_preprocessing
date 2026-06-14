import React, { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";

import { colors, fonts, radius, spacing, type } from "@/src/theme";
import { useAuth } from "@/src/auth";
import { useToast } from "@/src/components/Toast";

export default function SignupScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { signup } = useAuth();
  const toast = useToast();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async () => {
    if (!email.trim() || password.length < 6) {
      toast.show("Email + 6-char password required", "error");
      return;
    }
    setSubmitting(true);
    try {
      await signup(email.trim(), password, name.trim() || undefined);
      toast.show("Account created", "success");
    } catch (e: any) {
      toast.show(e.message || "Sign up failed", "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.xxxl }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.logo}>
          <Ionicons name="scan" size={30} color={colors.brandPrimary} />
        </View>
        <Text style={styles.brand}>AoE COLLECTION</Text>
        <Text style={styles.tagline}>Create your contributor account</Text>

        <Text style={styles.title}>Sign up</Text>

        <View style={styles.field}>
          <Ionicons name="person-outline" size={18} color={colors.onSurfaceTertiary} />
          <TextInput
            testID="signup-name-input"
            style={styles.input}
            placeholder="Full name (optional)"
            placeholderTextColor={colors.onSurfaceTertiary}
            value={name}
            onChangeText={setName}
          />
        </View>

        <View style={styles.field}>
          <Ionicons name="mail-outline" size={18} color={colors.onSurfaceTertiary} />
          <TextInput
            testID="signup-email-input"
            style={styles.input}
            placeholder="Email"
            placeholderTextColor={colors.onSurfaceTertiary}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            value={email}
            onChangeText={setEmail}
          />
        </View>

        <View style={styles.field}>
          <Ionicons name="lock-closed-outline" size={18} color={colors.onSurfaceTertiary} />
          <TextInput
            testID="signup-password-input"
            style={styles.input}
            placeholder="Password (min 6 chars)"
            placeholderTextColor={colors.onSurfaceTertiary}
            secureTextEntry={!show}
            value={password}
            onChangeText={setPassword}
          />
          <Pressable onPress={() => setShow((s) => !s)} hitSlop={10}>
            <Ionicons name={show ? "eye-off-outline" : "eye-outline"} size={18} color={colors.onSurfaceTertiary} />
          </Pressable>
        </View>

        <Pressable
          testID="signup-submit-button"
          onPress={onSubmit}
          disabled={submitting}
          style={[styles.btn, submitting && { opacity: 0.6 }]}
        >
          <Text style={styles.btnText}>{submitting ? "Creating…" : "Create account"}</Text>
        </Pressable>

        <View style={styles.switchRow}>
          <Text style={styles.switchText}>Already have an account?</Text>
          <Pressable testID="go-login-button" onPress={() => router.replace("/(auth)/login")} hitSlop={8}>
            <Text style={styles.switchLink}>Sign in</Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  content: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xxxl, alignItems: "stretch" },
  logo: {
    width: 64,
    height: 64,
    borderRadius: radius.lg,
    backgroundColor: colors.brandTertiary,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    marginBottom: spacing.lg,
  },
  brand: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 28, letterSpacing: 2, textAlign: "center" },
  tagline: { color: colors.onSurfaceTertiary, fontFamily: fonts.textRegular, fontSize: type.sm, textAlign: "center", marginTop: spacing.xs, marginBottom: spacing.xxxl },
  title: { color: colors.onSurface, fontFamily: fonts.displaySemiBold, fontSize: type.xl, marginBottom: spacing.lg },
  field: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
    height: 54,
    marginBottom: spacing.md,
  },
  input: { flex: 1, color: colors.onSurface, fontFamily: fonts.textRegular, fontSize: type.lg, height: "100%" },
  btn: {
    backgroundColor: colors.brandPrimary,
    borderRadius: radius.md,
    height: 54,
    alignItems: "center",
    justifyContent: "center",
    marginTop: spacing.md,
  },
  btnText: { color: colors.onBrandPrimary, fontFamily: fonts.textBold, fontSize: type.lg },
  switchRow: { flexDirection: "row", justifyContent: "center", gap: spacing.xs, marginTop: spacing.xl },
  switchText: { color: colors.onSurfaceTertiary, fontFamily: fonts.textRegular, fontSize: type.base },
  switchLink: { color: colors.brandPrimary, fontFamily: fonts.textSemiBold, fontSize: type.base },
});
