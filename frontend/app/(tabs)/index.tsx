import React, { useCallback, useEffect, useRef, useState } from "react";
import {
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
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
  cancelAnimation,
} from "react-native-reanimated";
import { useRouter } from "expo-router";

import { colors, fonts, radius, spacing, type } from "@/src/theme";
import { fmtClock } from "@/src/format";
import { api } from "@/src/api";
import { useToast } from "@/src/components/Toast";

type Mode = "standby" | "detecting" | "recording";
const MIN_DURATION = 3; // seconds required to keep a clip
const OBJECTS = ["cup", "bottle", "knife", "pan", "book", "phone", "drawer", "kettle", "remote"];
const SCENES = ["kitchen", "office desk", "workshop", "living room"];

type Box = { id: string; label: string; conf: number; top: number; left: number; w: number; h: number; accent: string };

function rand(min: number, max: number) {
  return Math.random() * (max - min) + min;
}

function makeBoxes(): Box[] {
  const obj = OBJECTS[Math.floor(rand(0, OBJECTS.length))];
  return [
    {
      id: "hand-l",
      label: "hand_L",
      conf: rand(0.9, 0.99),
      top: rand(45, 58),
      left: rand(14, 26),
      w: rand(22, 30),
      h: rand(18, 26),
      accent: colors.brandPrimary,
    },
    {
      id: "hand-r",
      label: "hand_R",
      conf: rand(0.88, 0.98),
      top: rand(46, 60),
      left: rand(52, 64),
      w: rand(22, 30),
      h: rand(18, 26),
      accent: colors.brandPrimary,
    },
    {
      id: "obj",
      label: obj,
      conf: rand(0.8, 0.95),
      top: rand(40, 50),
      left: rand(36, 48),
      w: rand(18, 26),
      h: rand(16, 22),
      accent: colors.warning,
    },
  ];
}

export default function CaptureScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();

  const [mode, setMode] = useState<Mode>("standby");
  const [alwaysOn, setAlwaysOn] = useState(true);
  const [elapsed, setElapsed] = useState(0);
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [banner, setBanner] = useState<{ text: string; kind: "saved" | "discarded" } | null>(null);
  const [savedCount, setSavedCount] = useState(0);

  const modeRef = useRef<Mode>("standby");
  const alwaysOnRef = useRef(true);
  const recStart = useRef(0);
  const timeouts = useRef<ReturnType<typeof setTimeout>[]>([]);
  const interval = useRef<ReturnType<typeof setInterval> | null>(null);

  modeRef.current = mode;
  alwaysOnRef.current = alwaysOn;

  // ---- animations ----
  const scan = useSharedValue(0);
  const recPulse = useSharedValue(1);

  useEffect(() => {
    scan.value = withRepeat(withTiming(1, { duration: 2600, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(scan);
  }, [scan]);

  useEffect(() => {
    if (mode === "recording") {
      recPulse.value = withRepeat(withSequence(withTiming(0.3, { duration: 600 }), withTiming(1, { duration: 600 })), -1, true);
    } else {
      cancelAnimation(recPulse);
      recPulse.value = 1;
    }
  }, [mode, recPulse]);

  const scanStyle = useAnimatedStyle(() => ({ top: `${scan.value * 100}%` }));
  const recDotStyle = useAnimatedStyle(() => ({ opacity: recPulse.value }));

  const clearAllTimers = useCallback(() => {
    timeouts.current.forEach(clearTimeout);
    timeouts.current = [];
    if (interval.current) {
      clearInterval(interval.current);
      interval.current = null;
    }
  }, []);

  const pushTimeout = (fn: () => void, ms: number) => {
    const t = setTimeout(fn, ms);
    timeouts.current.push(t);
  };

  const stopRecording = useCallback(
    async (auto: boolean) => {
      if (modeRef.current !== "recording") return;
      clearAllTimers();
      const dur = (Date.now() - recStart.current) / 1000;
      Haptics.notificationAsync(
        dur >= MIN_DURATION
          ? Haptics.NotificationFeedbackType.Success
          : Haptics.NotificationFeedbackType.Warning,
      ).catch(() => {});

      if (dur >= MIN_DURATION) {
        const objs = boxes.filter((b) => b.accent === colors.warning).map((b) => b.label);
        setBanner({ text: "Clip saved locally", kind: "saved" });
        setSavedCount((c) => c + 1);
        try {
          await api.createClip({
            duration_sec: Math.round(dur * 10) / 10,
            detected_objects: objs.length ? objs : undefined,
            scene: SCENES[Math.floor(rand(0, SCENES.length))],
            confidence: Math.round(rand(0.84, 0.98) * 100) / 100,
            hue: Math.floor(rand(0, 359)),
          });
          toast.show("Clip saved to local gallery", "success");
        } catch {
          toast.show("Failed to save clip", "error");
        }
      } else {
        setBanner({ text: "Insufficient duration — clip discarded", kind: "discarded" });
        toast.show("Clip discarded (too short)", "info");
      }

      setElapsed(0);
      setBoxes([]);
      pushTimeout(() => setBanner(null), 2400);
      setMode(alwaysOnRef.current ? "detecting" : "standby");
    },
    [boxes, clearAllTimers, toast],
  );

  const startRecording = useCallback(() => {
    clearAllTimers();
    setBanner(null);
    setBoxes(makeBoxes());
    recStart.current = Date.now();
    setElapsed(0);
    setMode("recording");
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    interval.current = setInterval(() => {
      setElapsed((Date.now() - recStart.current) / 1000);
    }, 100);
    // auto stop in always-on mode after a realistic interaction window
    if (alwaysOnRef.current) {
      pushTimeout(() => stopRecording(true), rand(6500, 16000));
    }
  }, [clearAllTimers, stopRecording]);

  // ---- state machine driven by mode ----
  useEffect(() => {
    if (mode === "standby" && alwaysOn) {
      pushTimeout(() => {
        if (modeRef.current === "standby") setMode("detecting");
      }, rand(1200, 2400));
    }
    if (mode === "detecting") {
      setBoxes([]);
      // scanning then "detected" -> auto record
      pushTimeout(() => {
        if (modeRef.current !== "detecting") return;
        setBoxes(makeBoxes());
        pushTimeout(() => {
          if (modeRef.current === "detecting") startRecording();
        }, 900);
      }, rand(1600, 3200));
    }
    return () => {
      // clear only when leaving via mode change handled in transitions
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, alwaysOn]);

  useEffect(() => () => clearAllTimers(), [clearAllTimers]);

  const toggleAlwaysOn = (val: boolean) => {
    setAlwaysOn(val);
    Haptics.selectionAsync().catch(() => {});
    clearAllTimers();
    if (modeRef.current === "recording") {
      stopRecording(false);
      return;
    }
    setBoxes([]);
    setMode(val ? "detecting" : "standby");
  };

  const onManualPress = () => {
    if (mode === "recording") {
      stopRecording(false);
    } else {
      startRecording();
    }
  };

  const statusText =
    mode === "recording"
      ? "Hand action detected — recording"
      : mode === "detecting"
        ? "Continuous hand-action detecting"
        : "Standby — auto-detect paused";

  const recording = mode === "recording";

  return (
    <View style={styles.root} testID="capture-screen">
      {/* ---- Viewfinder ---- */}
      <View style={styles.viewfinder}>
        <LinearGradient colors={["#1d1d20", "#141416", "#0a0a0b"]} style={StyleSheet.absoluteFill} />
        {/* grid */}
        <View style={styles.grid} pointerEvents="none">
          {[1, 2].map((i) => (
            <View key={`v${i}`} style={[styles.gridLineV, { left: `${(i * 100) / 3}%` }]} />
          ))}
          {[1, 2].map((i) => (
            <View key={`h${i}`} style={[styles.gridLineH, { top: `${(i * 100) / 3}%` }]} />
          ))}
        </View>

        {/* scan line */}
        {(mode === "detecting" || recording) && (
          <Animated.View style={[styles.scanLine, scanStyle]} pointerEvents="none">
            <LinearGradient
              colors={["transparent", recording ? colors.error : colors.brandPrimary, "transparent"]}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
        )}

        {/* center reticle */}
        <View style={styles.reticle} pointerEvents="none">
          <View style={[styles.corner, styles.cTL]} />
          <View style={[styles.corner, styles.cTR]} />
          <View style={[styles.corner, styles.cBL]} />
          <View style={[styles.corner, styles.cBR]} />
        </View>

        {/* detection boxes */}
        {boxes.map((b) => (
          <View
            key={b.id}
            pointerEvents="none"
            style={[
              styles.box,
              {
                top: `${b.top}%`,
                left: `${b.left}%`,
                width: `${b.w}%`,
                height: `${b.h}%`,
                borderColor: b.accent,
              },
            ]}
          >
            <View style={[styles.boxLabel, { backgroundColor: b.accent }]}>
              <Text style={styles.boxLabelText}>
                {b.label} {b.conf.toFixed(2)}
              </Text>
            </View>
          </View>
        ))}

        {/* top HUD */}
        <View style={[styles.topHud, { paddingTop: insets.top + spacing.sm }]} pointerEvents="box-none">
          <View style={styles.hudBadge}>
            <Ionicons name="scan-outline" size={14} color={colors.brandPrimary} />
            <Text style={styles.hudBadgeText}>EGOCENTRIC · POV</Text>
          </View>
          <View style={[styles.hudBadge, styles.alertBadge]} testID="audio-alert-indicator">
            <Ionicons name="volume-high" size={14} color={colors.warning} />
            <Text style={[styles.hudBadgeText, { color: colors.warning }]}>ALERT TONE</Text>
          </View>
        </View>

        {/* recording timer */}
        {recording && (
          <View style={[styles.recPill, { top: insets.top + spacing.xxxl }]} pointerEvents="none">
            <Animated.View style={[styles.recDot, recDotStyle]} />
            <Text style={styles.recTime} testID="record-timer">
              {fmtClock(elapsed)}
            </Text>
          </View>
        )}

        {/* center banner */}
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

      {/* ---- Control bar ---- */}
      <View style={[styles.controls, { paddingBottom: spacing.lg }]}>
        <View style={styles.statusRow}>
          <View
            style={[
              styles.statusDot,
              {
                backgroundColor: recording ? colors.error : mode === "detecting" ? colors.brandPrimary : colors.onSurfaceTertiary,
              },
            ]}
          />
          <Text style={styles.statusText} testID="capture-status">
            {statusText}
          </Text>
          <Text style={styles.sessionCount}>{savedCount} saved</Text>
        </View>

        <View style={styles.actionRow}>
          {/* always-on toggle */}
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

          {/* record button */}
          <Pressable
            testID="record-button"
            onPress={onManualPress}
            style={({ pressed }) => [styles.recordBtn, pressed && { transform: [{ scale: 0.94 }] }]}
          >
            <View style={[styles.recordOuter, recording && { borderColor: colors.error }]}>
              <View style={[styles.recordInner, recording ? styles.recordInnerStop : styles.recordInnerIdle]} />
            </View>
          </Pressable>

          {/* gallery shortcut */}
          <Pressable
            testID="open-gallery-button"
            onPress={() => router.push("/(tabs)/gallery")}
            style={styles.galleryBtn}
          >
            <Ionicons name="grid" size={20} color={colors.onSurface} />
            <Text style={styles.toggleLabel}>Gallery</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  viewfinder: { flex: 1, overflow: "hidden", backgroundColor: "#0a0a0b" },
  grid: { ...StyleSheet.absoluteFillObject },
  gridLineV: { position: "absolute", top: 0, bottom: 0, width: StyleSheet.hairlineWidth, backgroundColor: "rgba(255,255,255,0.05)" },
  gridLineH: { position: "absolute", left: 0, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: "rgba(255,255,255,0.05)" },
  scanLine: { position: "absolute", left: 0, right: 0, height: 60, opacity: 0.5 },
  reticle: {
    position: "absolute",
    top: "38%",
    left: "30%",
    width: "40%",
    height: "26%",
  },
  corner: { position: "absolute", width: 18, height: 18, borderColor: "rgba(245,245,245,0.4)" },
  cTL: { top: 0, left: 0, borderTopWidth: 2, borderLeftWidth: 2 },
  cTR: { top: 0, right: 0, borderTopWidth: 2, borderRightWidth: 2 },
  cBL: { bottom: 0, left: 0, borderBottomWidth: 2, borderLeftWidth: 2 },
  cBR: { bottom: 0, right: 0, borderBottomWidth: 2, borderRightWidth: 2 },
  box: { position: "absolute", borderWidth: 1.5, borderRadius: 2 },
  boxLabel: { position: "absolute", top: -16, left: -1.5, paddingHorizontal: 4, paddingVertical: 1, borderTopLeftRadius: 2, borderTopRightRadius: 2 },
  boxLabelText: { color: colors.onBrandPrimary, fontFamily: fonts.textSemiBold, fontSize: 9, letterSpacing: 0.2 },
  topHud: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: spacing.lg,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  hudBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    backgroundColor: "rgba(0,0,0,0.55)",
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
  },
  alertBadge: { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.warning },
  hudBadgeText: { color: colors.brandPrimary, fontFamily: fonts.textSemiBold, fontSize: 10, letterSpacing: 0.6 },
  recPill: {
    position: "absolute",
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: "rgba(0,0,0,0.6)",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
  },
  recDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.error },
  recTime: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 26, letterSpacing: 1 },
  banner: {
    position: "absolute",
    alignSelf: "center",
    top: "46%",
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
  },
  bannerText: { color: colors.onSurface, fontFamily: fonts.textMedium, fontSize: type.base },
  controls: {
    backgroundColor: colors.surfaceSecondary,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  statusRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginBottom: spacing.lg },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { color: colors.onSurfaceSecondary, fontFamily: fonts.textMedium, fontSize: type.base, flex: 1 },
  sessionCount: { color: colors.brandPrimary, fontFamily: fonts.displaySemiBold, fontSize: type.base },
  actionRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  toggleWrap: { alignItems: "center", gap: spacing.xs, width: 80 },
  toggleLabel: { color: colors.onSurfaceTertiary, fontFamily: fonts.textMedium, fontSize: type.sm },
  recordBtn: { alignItems: "center", justifyContent: "center" },
  recordOuter: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 4,
    borderColor: colors.onSurface,
    alignItems: "center",
    justifyContent: "center",
  },
  recordInner: { backgroundColor: colors.error },
  recordInnerIdle: { width: 58, height: 58, borderRadius: 29 },
  recordInnerStop: { width: 30, height: 30, borderRadius: 6 },
  galleryBtn: { alignItems: "center", gap: spacing.xs, width: 80 },
});
