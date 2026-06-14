import React, { useCallback, useEffect, useState } from "react";
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useVideoPlayer, VideoView } from "expo-video";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";
import { useLocalSearchParams, useRouter } from "expo-router";

import { colors, fonts, hueColor, radius, spacing, type } from "@/src/theme";
import { fmtClock } from "@/src/format";
import { api, Clip } from "@/src/api";
import { useToast } from "@/src/components/Toast";

const HANDLE_W = 16;

export default function ClipReviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();

  const [clip, setClip] = useState<Clip | null>(null);
  const [trackW, setTrackW] = useState(0);
  const [sensitive, setSensitive] = useState(false);
  const [deid, setDeid] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [saving, setSaving] = useState(false);
  const [trimLabel, setTrimLabel] = useState({ start: 0, end: 0 });
  const [videoSource, setVideoSource] = useState<string | null>(null);

  const player = useVideoPlayer(videoSource, (p) => {
    p.loop = false;
  });

  const left = useSharedValue(0);
  const right = useSharedValue(0);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const c = await api.getClip(id);
      setClip(c);
      setSensitive(c.sensitive_marked);
      setDeid(c.deidentified);
      setTrimLabel({ start: c.trim_start, end: c.trim_end || c.duration_sec });
      if (c.local_uri && Platform.OS !== "web") setVideoSource(c.local_uri);
    } catch {
      toast.show("Unable to load clip", "error");
    }
  }, [id, toast]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (clip && trackW > 0) {
      const dur = clip.duration_sec;
      const usable = trackW - HANDLE_W * 2;
      left.value = (clip.trim_start / dur) * usable;
      right.value = HANDLE_W + ((clip.trim_end || dur) / dur) * usable;
    }
  }, [clip, trackW, left, right]);

  const updateLabel = useCallback(
    (lpx: number, rpx: number) => {
      if (!clip || trackW === 0) return;
      const usable = trackW - HANDLE_W * 2;
      const dur = clip.duration_sec;
      const s = Math.max(0, (lpx / usable) * dur);
      const e = Math.min(dur, ((rpx - HANDLE_W) / usable) * dur);
      setTrimLabel({ start: s, end: e });
    },
    [clip, trackW],
  );

  const leftPan = Gesture.Pan().onChange((e) => {
    const next = Math.min(Math.max(0, left.value + e.changeX), right.value - HANDLE_W - 20);
    left.value = next;
    runOnJS(updateLabel)(next, right.value);
  });
  const rightPan = Gesture.Pan().onChange((e) => {
    const next = Math.max(Math.min(trackW, right.value + e.changeX), left.value + HANDLE_W + 20);
    right.value = next;
    runOnJS(updateLabel)(left.value, next);
  });

  const leftStyle = useAnimatedStyle(() => ({ left: left.value }));
  const rightStyle = useAnimatedStyle(() => ({ left: right.value }));
  const activeStyle = useAnimatedStyle(() => ({
    left: left.value + HANDLE_W,
    width: Math.max(0, right.value - left.value - HANDLE_W),
  }));

  const togglePlay = () => {
    if (!videoSource) {
      toast.show("Video is stored on the device that recorded it", "info");
      return;
    }
    if (playing) {
      player.pause();
      setPlaying(false);
    } else {
      player.currentTime = trimLabel.start;
      player.play();
      setPlaying(true);
    }
  };

  const save = async (markReviewed: boolean) => {
    if (!clip || saving) return;
    setSaving(true);
    try {
      await api.updateClip(clip.id, {
        trim_start: Math.round(trimLabel.start * 10) / 10,
        trim_end: Math.round(trimLabel.end * 10) / 10,
        sensitive_marked: sensitive,
        deidentified: deid,
        ...(markReviewed ? { status: "reviewed" } : {}),
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      toast.show(markReviewed ? "Clip marked reviewed" : "Edits saved", "success");
      router.back();
    } catch {
      toast.show("Failed to save", "error");
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!clip) return;
    try {
      await api.deleteClip(clip.id);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      toast.show("Clip deleted", "info");
      router.back();
    } catch {
      toast.show("Failed to delete", "error");
    }
  };

  if (!clip) {
    return (
      <View style={[styles.root, styles.center]}>
        <Text style={styles.dim}>Loading clip…</Text>
      </View>
    );
  }

  return (
    <View style={styles.root} testID="clip-review-screen">
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable testID="back-button" onPress={() => router.back()} hitSlop={12} style={styles.headerBtn}>
          <Ionicons name="chevron-back" size={24} color={colors.onSurface} />
        </Pressable>
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {clip.name}
          </Text>
          <Text style={styles.headerSub}>{clip.scene}</Text>
        </View>
        <Pressable testID="delete-button" onPress={remove} hitSlop={12} style={styles.headerBtn}>
          <Ionicons name="trash-outline" size={20} color={colors.error} />
        </Pressable>
      </View>

      {/* video / poster area */}
      <View style={styles.video}>
        {clip.thumbnail_b64 ? (
          <Image
            source={{ uri: `data:image/jpeg;base64,${clip.thumbnail_b64}` }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            blurRadius={deid ? 18 : 0}
          />
        ) : (
          <LinearGradient colors={[hueColor(clip.hue, 55, 28), hueColor(clip.hue, 45, 14)]} style={StyleSheet.absoluteFill} />
        )}

        {playing && videoSource && (
          <VideoView
            player={player}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            nativeControls={false}
          />
        )}

        {deid && (
          <View style={styles.deidChip}>
            <Ionicons name="eye-off" size={12} color={colors.onSurface} />
            <Text style={styles.deidChipText}>FACES BLURRED</Text>
          </View>
        )}

        <Pressable testID="play-button" onPress={togglePlay} style={styles.playBtn}>
          <Ionicons name={playing ? "pause" : "play"} size={28} color={colors.onSurface} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.editor} showsVerticalScrollIndicator={false}>
        <View style={styles.trimHeader}>
          <Text style={styles.editorLabel}>Trim window</Text>
          <Text style={styles.trimReadout}>
            {fmtClock(trimLabel.start)} – {fmtClock(trimLabel.end)} ({fmtClock(trimLabel.end - trimLabel.start)})
          </Text>
        </View>
        <View style={styles.timeline} onLayout={(e) => setTrackW(e.nativeEvent.layout.width)}>
          <View style={styles.ticks} pointerEvents="none">
            {Array.from({ length: 24 }).map((_, i) => (
              <View key={i} style={styles.tick} />
            ))}
          </View>
          <Animated.View style={[styles.activeRegion, activeStyle]} />
          <GestureDetector gesture={leftPan}>
            <Animated.View style={[styles.handle, leftStyle]} testID="trim-left-handle">
              <View style={styles.handleGrip} />
            </Animated.View>
          </GestureDetector>
          <GestureDetector gesture={rightPan}>
            <Animated.View style={[styles.handle, rightStyle]} testID="trim-right-handle">
              <View style={styles.handleGrip} />
            </Animated.View>
          </GestureDetector>
        </View>

        <Text style={[styles.editorLabel, { marginTop: spacing.xl }]}>Privacy controls</Text>
        <View style={styles.toggleCard}>
          <ToggleRow
            testID="toggle-sensitive"
            icon="warning-outline"
            color={colors.error}
            label="Mark sensitive"
            desc="Flags personal / private content in this clip"
            value={sensitive}
            onPress={() => {
              setSensitive((v) => !v);
              Haptics.selectionAsync().catch(() => {});
            }}
          />
          <View style={styles.tDivider} />
          <ToggleRow
            testID="toggle-deidentify"
            icon="eye-off-outline"
            color={colors.info}
            label="De-identify"
            desc="Blur faces & text before upload"
            value={deid}
            onPress={() => {
              setDeid((v) => !v);
              Haptics.selectionAsync().catch(() => {});
            }}
          />
        </View>

        <View style={styles.metaCard}>
          <MetaRow icon="time-outline" label="Duration" value={`${clip.duration_sec.toFixed(1)}s`} />
          <MetaRow icon="document-outline" label="File size" value={`${clip.file_size_mb.toFixed(1)} MB`} />
          <MetaRow
            icon={clip.local_uri ? "phone-portrait-outline" : "cloud-outline"}
            label="Source video"
            value={clip.local_uri ? "On this device" : "Metadata only"}
          />
        </View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.md }]}>
        <Pressable testID="save-edits-button" onPress={() => save(false)} style={[styles.footerBtn, styles.secondaryBtn]} disabled={saving}>
          <Ionicons name="save-outline" size={18} color={colors.onSurface} />
          <Text style={styles.secondaryBtnText}>Save edits</Text>
        </Pressable>
        <Pressable testID="mark-reviewed-button" onPress={() => save(true)} style={[styles.footerBtn, styles.primaryBtn]} disabled={saving}>
          <Ionicons name="checkmark-done" size={18} color={colors.onBrandPrimary} />
          <Text style={styles.primaryBtnText}>Mark reviewed</Text>
        </Pressable>
      </View>
    </View>
  );
}

function ToggleRow({
  testID,
  icon,
  color,
  label,
  desc,
  value,
  onPress,
}: {
  testID: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  label: string;
  desc: string;
  value: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable testID={testID} onPress={onPress} style={styles.toggleRow}>
      <View style={[styles.toggleIcon, { backgroundColor: value ? color : colors.surfaceTertiary }]}>
        <Ionicons name={icon} size={16} color={value ? colors.onSurface : colors.onSurfaceTertiary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.toggleTitle}>{label}</Text>
        <Text style={styles.toggleDesc}>{desc}</Text>
      </View>
      <View style={[styles.toggleSwitch, value && { backgroundColor: color, borderColor: color }]}>
        {value && <Ionicons name="checkmark" size={14} color={colors.onSurface} />}
      </View>
    </Pressable>
  );
}

function MetaRow({ icon, label, value }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string }) {
  return (
    <View style={styles.metaRow}>
      <Ionicons name={icon} size={15} color={colors.onSurfaceTertiary} />
      <Text style={styles.metaLabel}>{label}</Text>
      <Text style={styles.metaValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  center: { alignItems: "center", justifyContent: "center" },
  dim: { color: colors.onSurfaceTertiary, fontFamily: fonts.textRegular, fontSize: type.base },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  headerBtn: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  headerCenter: { flex: 1, alignItems: "center" },
  headerTitle: { color: colors.onSurface, fontFamily: fonts.displaySemiBold, fontSize: type.lg, letterSpacing: 0.5 },
  headerSub: { color: colors.onSurfaceTertiary, fontFamily: fonts.textRegular, fontSize: type.sm, textTransform: "capitalize" },
  video: { height: 280, overflow: "hidden", justifyContent: "center", alignItems: "center", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border, backgroundColor: "#000" },
  deidChip: { position: "absolute", top: spacing.md, right: spacing.md, flexDirection: "row", alignItems: "center", gap: spacing.xs, backgroundColor: "rgba(0,0,0,0.6)", paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radius.sm },
  deidChipText: { color: colors.onSurface, fontFamily: fonts.textSemiBold, fontSize: 10, letterSpacing: 0.4 },
  playBtn: { width: 60, height: 60, borderRadius: 30, backgroundColor: "rgba(0,0,0,0.5)", borderWidth: 1.5, borderColor: colors.onSurface, alignItems: "center", justifyContent: "center" },
  editor: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  trimHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: spacing.md },
  editorLabel: { color: colors.onSurfaceSecondary, fontFamily: fonts.textSemiBold, fontSize: type.sm, textTransform: "uppercase", letterSpacing: 0.8 },
  trimReadout: { color: colors.brandPrimary, fontFamily: fonts.displaySemiBold, fontSize: type.base },
  timeline: { height: 64, backgroundColor: colors.surfaceSecondary, borderRadius: radius.md, justifyContent: "center" },
  ticks: { ...StyleSheet.absoluteFillObject, flexDirection: "row", alignItems: "center", justifyContent: "space-around", paddingHorizontal: HANDLE_W },
  tick: { width: 2, height: 20, backgroundColor: colors.surfaceTertiary, borderRadius: 1 },
  activeRegion: { position: "absolute", top: 0, bottom: 0, backgroundColor: "rgba(255,122,0,0.18)", borderTopWidth: 2, borderBottomWidth: 2, borderColor: colors.brandPrimary },
  handle: { position: "absolute", top: 0, bottom: 0, width: HANDLE_W, backgroundColor: colors.brandPrimary, borderRadius: radius.sm, alignItems: "center", justifyContent: "center" },
  handleGrip: { width: 3, height: 22, backgroundColor: colors.onBrandPrimary, borderRadius: 2 },
  toggleCard: { backgroundColor: colors.surfaceSecondary, borderRadius: radius.md, marginTop: spacing.md },
  toggleRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.lg },
  toggleIcon: { width: 36, height: 36, borderRadius: radius.sm, alignItems: "center", justifyContent: "center" },
  toggleTitle: { color: colors.onSurface, fontFamily: fonts.textSemiBold, fontSize: type.base },
  toggleDesc: { color: colors.onSurfaceTertiary, fontFamily: fonts.textRegular, fontSize: type.sm, marginTop: 1 },
  toggleSwitch: { width: 28, height: 28, borderRadius: radius.sm, borderWidth: 1.5, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center" },
  tDivider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: spacing.lg + 36 + spacing.md },
  metaCard: { backgroundColor: colors.surfaceSecondary, borderRadius: radius.md, marginTop: spacing.xl, paddingHorizontal: spacing.lg },
  metaRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  metaLabel: { color: colors.onSurfaceTertiary, fontFamily: fonts.textRegular, fontSize: type.base, flex: 1 },
  metaValue: { color: colors.onSurface, fontFamily: fonts.textSemiBold, fontSize: type.base },
  footer: { flexDirection: "row", gap: spacing.md, paddingHorizontal: spacing.lg, paddingTop: spacing.md, backgroundColor: colors.surfaceSecondary, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  footerBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, paddingVertical: spacing.lg, borderRadius: radius.md },
  secondaryBtn: { backgroundColor: colors.surfaceTertiary },
  secondaryBtnText: { color: colors.onSurface, fontFamily: fonts.textSemiBold, fontSize: type.base },
  primaryBtn: { backgroundColor: colors.brandPrimary },
  primaryBtnText: { color: colors.onBrandPrimary, fontFamily: fonts.textBold, fontSize: type.base },
});
