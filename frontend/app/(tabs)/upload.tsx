import React, { useCallback, useRef, useState } from "react";
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useFocusEffect } from "expo-router";

import { colors, fonts, hueColor, radius, spacing, type } from "@/src/theme";
import { api, Clip } from "@/src/api";
import { STATUS_META, fmtDuration } from "@/src/format";
import { useToast } from "@/src/components/Toast";

export default function UploadScreen() {
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [clips, setClips] = useState<Clip[]>([]);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [uploading, setUploading] = useState(false);
  const progress = useSharedValue(0);
  const progressTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async () => {
    try {
      const all = await api.listClips("all");
      setClips(all.filter((c) => c.status !== "uploaded"));
    } catch {
      setClips([]);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
      setSelected({});
    }, [load]),
  );

  const toggle = (id: string) => {
    Haptics.selectionAsync().catch(() => {});
    setSelected((s) => ({ ...s, [id]: !s[id] }));
  };

  const selectedIds = clips.filter((c) => selected[c.id]).map((c) => c.id);
  const selectedClips = clips.filter((c) => selected[c.id]);
  const totalSize = selectedClips.reduce((a, c) => a + c.file_size_mb, 0);
  const allSelected = clips.length > 0 && selectedIds.length === clips.length;

  const toggleAll = () => {
    if (allSelected) setSelected({});
    else setSelected(Object.fromEntries(clips.map((c) => [c.id, true])));
  };

  const progressStyle = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));

  const doUpload = async () => {
    if (selectedIds.length === 0 || uploading) return;
    setUploading(true);
    progress.value = 0;
    let p = 0;
    progressTimer.current = setInterval(() => {
      p = Math.min(0.92, p + 0.06 + Math.random() * 0.05);
      progress.value = withTiming(p, { duration: 180 });
    }, 200);

    try {
      await new Promise((r) => setTimeout(r, 1600));
      await api.uploadClips(selectedIds);
      if (progressTimer.current) clearInterval(progressTimer.current);
      progress.value = withTiming(1, { duration: 250 });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      toast.show(`${selectedIds.length} clip(s) uploaded to research cloud`, "success");
      setTimeout(() => {
        setUploading(false);
        setSelected({});
        load();
      }, 400);
    } catch {
      if (progressTimer.current) clearInterval(progressTimer.current);
      setUploading(false);
      toast.show("Upload failed — retry", "error");
    }
  };

  const renderItem = ({ item }: { item: Clip }) => {
    const meta = STATUS_META[item.status];
    const isSel = !!selected[item.id];
    return (
      <Pressable
        testID={`upload-item-${item.id}`}
        onPress={() => toggle(item.id)}
        style={[styles.row, isSel && styles.rowSelected]}
      >
        <View style={[styles.checkbox, isSel && styles.checkboxOn]}>
          {isSel && <Ionicons name="checkmark" size={16} color={colors.onBrandPrimary} />}
        </View>
        <View style={[styles.rowThumb, { backgroundColor: hueColor(item.hue, 50, 22) }]}>
          <Ionicons name="videocam" size={16} color={colors.onSurface} />
        </View>
        <View style={styles.rowInfo}>
          <Text style={styles.rowName} numberOfLines={1}>
            {item.name}
          </Text>
          <View style={styles.rowMetaLine}>
            <Ionicons name="time-outline" size={12} color={colors.onSurfaceTertiary} />
            <Text style={styles.rowMeta}>{fmtDuration(item.duration_sec)}</Text>
            <Text style={styles.rowDot}>·</Text>
            <Text style={styles.rowMeta}>{item.file_size_mb.toFixed(1)} MB</Text>
          </View>
        </View>
        <View style={[styles.statusTag, { backgroundColor: meta.bg }]}>
          <Text style={[styles.statusTagText, { color: meta.color }]}>{meta.label}</Text>
        </View>
      </Pressable>
    );
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]} testID="upload-screen">
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Authorize & Upload</Text>
          <Text style={styles.subtitle}>{clips.length} clips pending transmission</Text>
        </View>
        {clips.length > 0 && (
          <Pressable testID="select-all-button" onPress={toggleAll} style={styles.selectAll}>
            <Text style={styles.selectAllText}>{allSelected ? "Clear" : "Select all"}</Text>
          </Pressable>
        )}
      </View>

      {/* summary */}
      <View style={styles.summary}>
        <View style={styles.summaryItem}>
          <Text style={styles.summaryNum}>{selectedIds.length}</Text>
          <Text style={styles.summaryLabel}>selected</Text>
        </View>
        <View style={styles.summaryDivider} />
        <View style={styles.summaryItem}>
          <Text style={styles.summaryNum}>{totalSize.toFixed(1)}</Text>
          <Text style={styles.summaryLabel}>MB total</Text>
        </View>
        <View style={styles.summaryDivider} />
        <View style={styles.summaryItem}>
          <Text style={styles.summaryNum}>{clips.length}</Text>
          <Text style={styles.summaryLabel}>queued</Text>
        </View>
      </View>

      {clips.length === 0 ? (
        <View style={styles.center}>
          <Ionicons name="cloud-done-outline" size={56} color={colors.surfaceTertiary} />
          <Text style={styles.emptyTitle}>All caught up</Text>
          <Text style={styles.emptyText}>No clips waiting for upload. Capture more data to contribute.</Text>
        </View>
      ) : (
        <FlatList
          data={clips}
          keyExtractor={(c) => c.id}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
        />
      )}

      {/* sticky footer */}
      {clips.length > 0 && (
        <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.md }]}>
          <View style={styles.consent}>
            <Ionicons name="shield-checkmark" size={14} color={colors.onSurfaceTertiary} />
            <Text style={styles.consentText}>
              By uploading you authorize de-identified data transfer to the AoE research cloud.
            </Text>
          </View>

          {uploading && (
            <View style={styles.progressTrack}>
              <Animated.View style={[styles.progressFill, progressStyle]} />
            </View>
          )}

          <Pressable
            testID="upload-selected-button"
            onPress={doUpload}
            disabled={selectedIds.length === 0 || uploading}
            style={[styles.uploadBtn, (selectedIds.length === 0 || uploading) && styles.uploadBtnDisabled]}
          >
            <Ionicons name="cloud-upload" size={18} color={colors.onBrandPrimary} />
            <Text style={styles.uploadBtnText}>
              {uploading ? "Uploading…" : `Upload ${selectedIds.length} clip${selectedIds.length === 1 ? "" : "s"}`}
            </Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  header: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  title: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 28, letterSpacing: 0.5 },
  subtitle: { color: colors.onSurfaceTertiary, fontFamily: fonts.textRegular, fontSize: type.sm, marginTop: 2 },
  selectAll: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.sm, backgroundColor: colors.surfaceSecondary },
  selectAllText: { color: colors.brandPrimary, fontFamily: fonts.textSemiBold, fontSize: type.sm },
  summary: {
    flexDirection: "row",
    backgroundColor: colors.surfaceSecondary,
    marginHorizontal: spacing.lg,
    borderRadius: radius.md,
    paddingVertical: spacing.md,
    marginBottom: spacing.md,
  },
  summaryItem: { flex: 1, alignItems: "center" },
  summaryNum: { color: colors.brandPrimary, fontFamily: fonts.displayBold, fontSize: type.xxl },
  summaryLabel: { color: colors.onSurfaceTertiary, fontFamily: fonts.textRegular, fontSize: 11, textTransform: "uppercase", letterSpacing: 0.5 },
  summaryDivider: { width: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  list: { paddingHorizontal: spacing.lg, paddingBottom: 200 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: "transparent",
  },
  rowSelected: { borderColor: colors.brandPrimary, backgroundColor: colors.surfaceTertiary },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxOn: { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary },
  rowThumb: { width: 40, height: 40, borderRadius: radius.sm, alignItems: "center", justifyContent: "center" },
  rowInfo: { flex: 1 },
  rowName: { color: colors.onSurface, fontFamily: fonts.textSemiBold, fontSize: type.base },
  rowMetaLine: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 },
  rowMeta: { color: colors.onSurfaceTertiary, fontFamily: fonts.textRegular, fontSize: type.sm },
  rowDot: { color: colors.onSurfaceTertiary, fontFamily: fonts.textRegular, fontSize: type.sm },
  statusTag: { paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.sm },
  statusTagText: { fontFamily: fonts.textSemiBold, fontSize: 10, textTransform: "uppercase", letterSpacing: 0.4 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.xl, gap: spacing.sm },
  emptyTitle: { color: colors.onSurface, fontFamily: fonts.displaySemiBold, fontSize: type.xl, marginTop: spacing.sm },
  emptyText: { color: colors.onSurfaceTertiary, fontFamily: fonts.textRegular, fontSize: type.base, textAlign: "center", lineHeight: 20 },
  footer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.surfaceSecondary,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  consent: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm, marginBottom: spacing.md },
  consentText: { flex: 1, color: colors.onSurfaceTertiary, fontFamily: fonts.textRegular, fontSize: 11, lineHeight: 16 },
  progressTrack: { height: 6, backgroundColor: colors.surfaceTertiary, borderRadius: 3, overflow: "hidden", marginBottom: spacing.md },
  progressFill: { height: 6, backgroundColor: colors.brandPrimary, borderRadius: 3 },
  uploadBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    backgroundColor: colors.brandPrimary,
    paddingVertical: spacing.lg,
    borderRadius: radius.md,
  },
  uploadBtnDisabled: { backgroundColor: colors.surfaceTertiary },
  uploadBtnText: { color: colors.onBrandPrimary, fontFamily: fonts.textBold, fontSize: type.lg },
});
