import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { CameraView, useCameraPermissions, useMicrophonePermissions } from "expo-camera";
import { Accelerometer } from "expo-sensors";
import * as VideoThumbnails from "expo-video-thumbnails";
import * as ImageManipulator from "expo-image-manipulator";
import * as FileSystem from "expo-file-system/legacy";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  cancelAnimation,
} from "react-native-reanimated";
import { useRouter } from "expo-router";

import { colors, fonts, radius, spacing, type } from "@/src/theme";
import { fmtClock } from "@/src/format";
import { api } from "@/src/api";
import { useToast } from "@/src/components/Toast";

type Mode = "standby" | "detecting" | "recording";
const MIN_DURATION = 3;
const START_THRESH = 0.12;
const STILL_THRESH = 0.045;
const STILL_MS = 3500;

export default function CaptureScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const isWeb = Platform.OS === "web";

  const [camPerm, requestCam] = useCameraPermissions();
  const [micPerm, requestMic] = useMicrophonePermissions();

  const cameraRef = useRef<CameraView>(null);
  const [mode, setMode] = useState<Mode>("detecting");
  const [alwaysOn, setAlwaysOn] = useState(true);
  const [elapsed, setElapsed] = useState(0);
  const [savedCount, setSavedCount] = useState(0);
  const [banner, setBanner] = useState<{ text: string; kind: "saved" | "discarded" } | null>(null);
  const [motionLevel, setMotionLevel] = useState(0);

  const modeRef = useRef<Mode>("detecting");
  const alwaysOnRef = useRef(true);
  const recordingRef = useRef(false);
  const recStart = useRef(0);
  const lastMag = useRef(0);
  const motionStreak = useRef(0);
  const stillStart = useRef(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const bannerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  modeRef.current = mode;
  alwaysOnRef.current = alwaysOn;

  const ready = camPerm?.granted && micPerm?.granted && !isWeb;

  // ---- animations ----
  const scan = useSharedValue(0);
  const recPulse = useSharedValue(1);
  useEffect(() => {
    scan.value = withRepeat(withTiming(1, { duration: 2600, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(scan);
  }, [scan]);
  useEffect(() => {
    if (mode === "recording") {
      recPulse.value = withRepeat(withTiming(0.3, { duration: 600 }), -1, true);
    } else {
      cancelAnimation(recPulse);
      recPulse.value = 1;
    }
  }, [mode, recPulse]);
  const scanStyle = useAnimatedStyle(() => ({ top: `${scan.value * 100}%` }));
  const recDotStyle = useAnimatedStyle(() => ({ opacity: recPulse.value }));

  const showBanner = (text: string, kind: "saved" | "discarded") => {
    setBanner({ text, kind });
    if (bannerTimer.current) clearTimeout(bannerTimer.current);
    bannerTimer.current = setTimeout(() => setBanner(null), 2400);
  };

  const onRecorded = useCallback(
    async (uri: string | undefined, durationSec: number) => {
      if (!uri) return;
      if (durationSec < MIN_DURATION) {
        showBanner("Insufficient duration — clip discarded", "discarded");
        toast.show("Clip discarded (too short)", "info");
        try {
          await FileSystem.deleteAsync(uri, { idempotent: true });
        } catch {
          /* ignore */
        }
        return;
      }
      try {
        // extract a real thumbnail frame from the recorded video
        const { uri: thumbUri } = await VideoThumbnails.getThumbnailAsync(uri, {
          time: Math.min(1000, (durationSec / 2) * 1000),
          quality: 0.6,
        });
        const manipulated = await ImageManipulator.manipulateAsync(
          thumbUri,
          [{ resize: { width: 320 } }],
          { compress: 0.5, base64: true, format: ImageManipulator.SaveFormat.JPEG },
        );
        // persist the video to document storage
        const dir = `${FileSystem.documentDirectory}aoe_clips/`;
        await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
        const dest = `${dir}${Date.now()}.mp4`;
        await FileSystem.moveAsync({ from: uri, to: dest }).catch(() => {});
        const info = await FileSystem.getInfoAsync(dest);
        const sizeMb = info.exists && info.size ? Math.round((info.size / 1048576) * 10) / 10 : undefined;

        await api.createClip({
          duration_sec: Math.round(durationSec * 10) / 10,
          thumbnail_b64: manipulated.base64 || undefined,
          local_uri: dest,
          hue: Math.floor(Math.random() * 360),
          file_size_mb: sizeMb,
        });
        setSavedCount((c) => c + 1);
        showBanner("Clip saved locally", "saved");
        toast.show("Clip saved to local gallery", "success");
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      } catch {
        toast.show("Failed to save clip", "error");
      }
    },
    [toast],
  );

  const startRecording = useCallback(async () => {
    if (!cameraRef.current || recordingRef.current) return;
    recordingRef.current = true;
    stillStart.current = 0;
    motionStreak.current = 0;
    recStart.current = Date.now();
    setElapsed(0);
    setMode("recording");
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    if (timer.current) clearInterval(timer.current);
    timer.current = setInterval(() => setElapsed((Date.now() - recStart.current) / 1000), 100);
    try {
      const video = await cameraRef.current.recordAsync({ maxDuration: 60 });
      const dur = (Date.now() - recStart.current) / 1000;
      await onRecorded(video?.uri, dur);
    } catch {
      toast.show("Recording error", "error");
    } finally {
      recordingRef.current = false;
      if (timer.current) clearInterval(timer.current);
      setElapsed(0);
      setMode(alwaysOnRef.current ? "detecting" : "standby");
    }
  }, [onRecorded, toast]);

  const stopRecording = useCallback(() => {
    if (!recordingRef.current) return;
    cameraRef.current?.stopRecording();
  }, []);

  // ---- accelerometer motion trigger ----
  useEffect(() => {
    if (!ready) return;
    Accelerometer.setUpdateInterval(250);
    const sub = Accelerometer.addListener(({ x, y, z }) => {
      const mag = Math.sqrt(x * x + y * y + z * z);
      const delta = Math.abs(mag - lastMag.current);
      lastMag.current = mag;
      setMotionLevel(Math.min(1, delta / 0.4));

      if (alwaysOnRef.current && !recordingRef.current && modeRef.current === "detecting") {
        if (delta > START_THRESH) {
          motionStreak.current += 1;
          if (motionStreak.current >= 2) startRecording();
        } else {
          motionStreak.current = 0;
        }
      }
      if (recordingRef.current && alwaysOnRef.current) {
        const now = Date.now();
        if (delta < STILL_THRESH) {
          if (!stillStart.current) stillStart.current = now;
          else if (now - stillStart.current > STILL_MS) stopRecording();
        } else {
          stillStart.current = 0;
        }
      }
    });
    return () => sub.remove();
  }, [ready, startRecording, stopRecording]);

  useEffect(() => {
    return () => {
      if (timer.current) clearInterval(timer.current);
      if (bannerTimer.current) clearTimeout(bannerTimer.current);
    };
  }, []);

  const toggleAlwaysOn = (val: boolean) => {
    setAlwaysOn(val);
    Haptics.selectionAsync().catch(() => {});
    if (recordingRef.current) stopRecording();
    setMode(val ? "detecting" : "standby");
  };

  const onManualPress = () => {
    if (recordingRef.current) stopRecording();
    else startRecording();
  };

  const requestPermissions = async () => {
    const c = await requestCam();
    if (c.granted) await requestMic();
  };

  // ---------- Permission / web gates ----------
  if (isWeb) {
    return (
      <GateScreen
        insets={insets}
        icon="phone-portrait-outline"
        title="Open on your phone"
        body="Live egocentric recording uses your device camera & motion sensors. Open AoE Collection in Expo Go on your phone (or a production build) to record. Gallery, Upload and Stats work everywhere."
        cta="Go to Gallery"
        onCta={() => router.push("/(tabs)/gallery")}
      />
    );
  }

  if (!camPerm || !micPerm) {
    return <GateScreen insets={insets} icon="hourglass-outline" title="Preparing camera…" />;
  }

  if (!camPerm.granted || !micPerm.granted) {
    const blocked = (!camPerm.granted && !camPerm.canAskAgain) || (!micPerm.granted && !micPerm.canAskAgain);
    return (
      <GateScreen
        insets={insets}
        icon="videocam-outline"
        title="Enable camera & microphone"
        body="AoE records short egocentric clips of hand–object interactions. We only record while you choose — clips stay on your device until you upload them."
        cta={blocked ? "Open Settings" : "Allow access"}
        onCta={blocked ? () => Linking.openSettings() : requestPermissions}
      />
    );
  }

  const recording = mode === "recording";
  const statusText = recording
    ? "Recording interaction"
    : mode === "detecting"
      ? "Armed — auto-records on activity"
      : "Standby — auto-detect paused";

  return (
    <View style={styles.root} testID="capture-screen">
      <View style={styles.viewfinder}>
        <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing="back" mode="video" />

        {/* grid */}
        <View style={styles.grid} pointerEvents="none">
          {[1, 2].map((i) => (
            <View key={`v${i}`} style={[styles.gridLineV, { left: `${(i * 100) / 3}%` }]} />
          ))}
          {[1, 2].map((i) => (
            <View key={`h${i}`} style={[styles.gridLineH, { top: `${(i * 100) / 3}%` }]} />
          ))}
        </View>

        {(mode === "detecting" || recording) && (
          <Animated.View style={[styles.scanLine, scanStyle]} pointerEvents="none">
            <LinearGradient
              colors={["transparent", recording ? colors.error : colors.brandPrimary, "transparent"]}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
        )}

        <View style={styles.reticle} pointerEvents="none">
          <View style={[styles.corner, styles.cTL]} />
          <View style={[styles.corner, styles.cTR]} />
          <View style={[styles.corner, styles.cBL]} />
          <View style={[styles.corner, styles.cBR]} />
        </View>

        {/* top HUD */}
        <View style={[styles.topHud, { paddingTop: insets.top + spacing.sm }]} pointerEvents="none">
          <View style={styles.hudBadge}>
            <Ionicons name="scan-outline" size={14} color={colors.brandPrimary} />
            <Text style={styles.hudBadgeText}>EGOCENTRIC · POV</Text>
          </View>
          <View style={[styles.hudBadge, styles.alertBadge]} testID="audio-alert-indicator">
            <Ionicons name="volume-high" size={14} color={colors.warning} />
            <Text style={[styles.hudBadgeText, { color: colors.warning }]}>ALERT TONE</Text>
          </View>
        </View>

        {recording && (
          <View style={[styles.recPill, { top: insets.top + spacing.xxxl }]} pointerEvents="none">
            <Animated.View style={[styles.recDot, recDotStyle]} />
            <Text style={styles.recTime} testID="record-timer">
              {fmtClock(elapsed)}
            </Text>
          </View>
        )}

        {banner && (
          <View
            style={[styles.banner, { backgroundColor: banner.kind === "saved" ? "#0b2e12" : "#3a1010" }]}
            pointerEvents="none"
            testID="capture-banner"
          >
            <Ionicons
              name={banner.kind === "saved" ? "checkmark-circle" : "close-circle"}
              size={18}
              color={banner.kind === "saved" ? colors.success : colors.error}
            />
            <Text style={styles.bannerText}>{banner.text}</Text>
          </View>
        )}
      </View>

      {/* control bar */}
      <View style={styles.controls}>
        <View style={styles.statusRow}>
          <View
            style={[
              styles.statusDot,
              { backgroundColor: recording ? colors.error : mode === "detecting" ? colors.brandPrimary : colors.onSurfaceTertiary },
            ]}
          />
          <Text style={styles.statusText} testID="capture-status">
            {statusText}
          </Text>
          <Text style={styles.sessionCount}>{savedCount} saved</Text>
        </View>

        {/* motion meter */}
        <View style={styles.motionRow}>
          <Ionicons name="pulse" size={14} color={colors.onSurfaceTertiary} />
          <View style={styles.motionTrack}>
            <View style={[styles.motionFill, { width: `${Math.round(motionLevel * 100)}%` }]} />
          </View>
          <Text style={styles.motionLabel}>motion</Text>
        </View>

        <View style={styles.actionRow}>
          <View style={styles.toggleWrap}>
            <Text style={styles.toggleLabel}>Always-on</Text>
            <Switch
              testID="always-on-toggle"
              value={alwaysOn}
              onValueChange={toggleAlwaysOn}
              trackColor={{ false: colors.surfaceTertiary, true: colors.brandTertiary }}
              thumbColor={alwaysOn ? colors.brandPrimary : colors.onSurfaceTertiary}
            />
          </View>

          <Pressable
            testID="record-button"
            onPress={onManualPress}
            style={({ pressed }) => [styles.recordBtn, pressed && { transform: [{ scale: 0.94 }] }]}
          >
            <View style={[styles.recordOuter, recording && { borderColor: colors.error }]}>
              <View style={[styles.recordInner, recording ? styles.recordInnerStop : styles.recordInnerIdle]} />
            </View>
          </Pressable>

          <Pressable testID="open-gallery-button" onPress={() => router.push("/(tabs)/gallery")} style={styles.galleryBtn}>
            <Ionicons name="grid" size={20} color={colors.onSurface} />
            <Text style={styles.toggleLabel}>Gallery</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function GateScreen({
  insets,
  icon,
  title,
  body,
  cta,
  onCta,
}: {
  insets: { top: number };
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  body?: string;
  cta?: string;
  onCta?: () => void;
}) {
  return (
    <View style={[styles.gate, { paddingTop: insets.top + spacing.xxxl }]} testID="capture-screen">
      <View style={styles.gateIcon}>
        <Ionicons name={icon} size={40} color={colors.brandPrimary} />
      </View>
      <Text style={styles.gateTitle}>{title}</Text>
      {body ? <Text style={styles.gateBody}>{body}</Text> : null}
      {cta && onCta ? (
        <Pressable testID="gate-cta-button" onPress={onCta} style={styles.gateBtn}>
          <Text style={styles.gateBtnText}>{cta}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  viewfinder: { flex: 1, overflow: "hidden", backgroundColor: "#0a0a0b" },
  grid: { ...StyleSheet.absoluteFillObject },
  gridLineV: { position: "absolute", top: 0, bottom: 0, width: StyleSheet.hairlineWidth, backgroundColor: "rgba(255,255,255,0.08)" },
  gridLineH: { position: "absolute", left: 0, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: "rgba(255,255,255,0.08)" },
  scanLine: { position: "absolute", left: 0, right: 0, height: 60, opacity: 0.45 },
  reticle: { position: "absolute", top: "38%", left: "30%", width: "40%", height: "26%" },
  corner: { position: "absolute", width: 18, height: 18, borderColor: "rgba(245,245,245,0.5)" },
  cTL: { top: 0, left: 0, borderTopWidth: 2, borderLeftWidth: 2 },
  cTR: { top: 0, right: 0, borderTopWidth: 2, borderRightWidth: 2 },
  cBL: { bottom: 0, left: 0, borderBottomWidth: 2, borderLeftWidth: 2 },
  cBR: { bottom: 0, right: 0, borderBottomWidth: 2, borderRightWidth: 2 },
  topHud: { position: "absolute", top: 0, left: 0, right: 0, paddingHorizontal: spacing.lg, flexDirection: "row", justifyContent: "space-between" },
  hudBadge: { flexDirection: "row", alignItems: "center", gap: spacing.xs, backgroundColor: "rgba(0,0,0,0.55)", paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radius.sm },
  alertBadge: { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.warning },
  hudBadgeText: { color: colors.brandPrimary, fontFamily: fonts.textSemiBold, fontSize: 10, letterSpacing: 0.6 },
  recPill: { position: "absolute", alignSelf: "center", flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: "rgba(0,0,0,0.6)", paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: radius.pill },
  recDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.error },
  recTime: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 26, letterSpacing: 1 },
  banner: { position: "absolute", alignSelf: "center", top: "46%", flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderRadius: radius.md },
  bannerText: { color: colors.onSurface, fontFamily: fonts.textMedium, fontSize: type.base },
  controls: { backgroundColor: colors.surfaceSecondary, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.lg },
  statusRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginBottom: spacing.md },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { color: colors.onSurfaceSecondary, fontFamily: fonts.textMedium, fontSize: type.base, flex: 1 },
  sessionCount: { color: colors.brandPrimary, fontFamily: fonts.displaySemiBold, fontSize: type.base },
  motionRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginBottom: spacing.lg },
  motionTrack: { flex: 1, height: 6, backgroundColor: colors.surfaceTertiary, borderRadius: 3, overflow: "hidden" },
  motionFill: { height: 6, backgroundColor: colors.brandPrimary, borderRadius: 3 },
  motionLabel: { color: colors.onSurfaceTertiary, fontFamily: fonts.textRegular, fontSize: type.sm },
  actionRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  toggleWrap: { alignItems: "center", gap: spacing.xs, width: 80 },
  toggleLabel: { color: colors.onSurfaceTertiary, fontFamily: fonts.textMedium, fontSize: type.sm },
  recordBtn: { alignItems: "center", justifyContent: "center" },
  recordOuter: { width: 78, height: 78, borderRadius: 39, borderWidth: 4, borderColor: colors.onSurface, alignItems: "center", justifyContent: "center" },
  recordInner: { backgroundColor: colors.error },
  recordInnerIdle: { width: 58, height: 58, borderRadius: 29 },
  recordInnerStop: { width: 30, height: 30, borderRadius: 6 },
  galleryBtn: { alignItems: "center", gap: spacing.xs, width: 80 },
  gate: { flex: 1, backgroundColor: colors.surface, alignItems: "center", paddingHorizontal: spacing.xl },
  gateIcon: { width: 88, height: 88, borderRadius: radius.lg, backgroundColor: colors.brandTertiary, borderWidth: 1, borderColor: colors.brandPrimary, alignItems: "center", justifyContent: "center", marginBottom: spacing.xl },
  gateTitle: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: type.xl, textAlign: "center", marginBottom: spacing.md },
  gateBody: { color: colors.onSurfaceTertiary, fontFamily: fonts.textRegular, fontSize: type.base, textAlign: "center", lineHeight: 21, marginBottom: spacing.xl },
  gateBtn: { backgroundColor: colors.brandPrimary, paddingHorizontal: spacing.xxl, paddingVertical: spacing.lg, borderRadius: radius.md },
  gateBtnText: { color: colors.onBrandPrimary, fontFamily: fonts.textBold, fontSize: type.lg },
});
