import React, { useCallback, useState } from "react";
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";

import { colors, fonts, hueColor, radius, spacing, type } from "@/src/theme";
import { api, Clip } from "@/src/api";
import { STATUS_META, fmtDate, fmtDuration, fmtTime } from "@/src/format";

const FILTERS = [
  { key: "all", label: "All" },
  { key: "local", label: "Local" },
  { key: "reviewed", label: "Reviewed" },
  { key: "uploaded", label: "Uploaded" },
];

const EMPTY_IMG =
  "https://images.unsplash.com/photo-1695668548342-c0c1ad479aee?crop=entropy&cs=srgb&fm=jpg&w=600&q=70";

export default function GalleryScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [clips, setClips] = useState<Clip[]>([]);
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    async (f: string) => {
      try {
        const data = await api.listClips(f);
        setClips(data);
      } catch {
        setClips([]);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [],
  );

  useFocusEffect(
    useCallback(() => {
      load(filter);
    }, [filter, load]),
  );

  const onRefresh = () => {
    setRefreshing(true);
    load(filter);
  };

  const renderCard = ({ item }: { item: Clip }) => {
    const meta = STATUS_META[item.status];
    return (
      <Pressable
        testID={`clip-card-${item.id}`}
        onPress={() => router.push(`/clip/${item.id}`)}
        style={({ pressed }) => [styles.card, pressed && { opacity: 0.8 }]}
      >
        <View style={[styles.thumb, { backgroundColor: hueColor(item.hue) }]}>
          {item.thumbnail_b64 ? (
            <Image
              source={{ uri: `data:image/jpeg;base64,${item.thumbnail_b64}` }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
            />
          ) : (
            <>
              <LinearGradient colors={[hueColor(item.hue, 60, 30), hueColor(item.hue, 45, 14)]} style={StyleSheet.absoluteFill} />
              <View style={styles.thumbGrid} pointerEvents="none">
                <View style={[styles.miniBox, { borderColor: colors.brandPrimary, top: "30%", left: "20%" }]} />
                <View style={[styles.miniBox, { borderColor: colors.warning, top: "45%", left: "50%" }]} />
              </View>
            </>
          )}
          <View style={styles.playWrap}>
            <Ionicons name="play" size={18} color={colors.onSurface} />
          </View>
          {/* status badge */}
          <View style={[styles.statusBadge, { backgroundColor: meta.bg }]}>
            <Ionicons name={meta.icon as keyof typeof Ionicons.glyphMap} size={11} color={meta.color} />
          </View>
          {item.sensitive_marked && (
            <View style={[styles.statusBadge, styles.sensitiveBadge]}>
              <Ionicons name="eye-off" size={11} color={colors.error} />
            </View>
          )}
          {/* bottom scrim */}
          <LinearGradient colors={["transparent", "rgba(0,0,0,0.85)"]} style={styles.scrim}>
            <Text style={styles.duration}>{fmtDuration(item.duration_sec)}</Text>
            <Text style={styles.cardMeta}>
              {fmtDate(item.captured_at)} · {fmtTime(item.captured_at)}
            </Text>
          </LinearGradient>
        </View>
        <View style={styles.tagRow}>
          {item.detected_objects.slice(0, 2).map((o) => (
            <View key={o} style={styles.tag}>
              <Text style={styles.tagText}>{o}</Text>
            </View>
          ))}
        </View>
      </Pressable>
    );
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]} testID="gallery-screen">
      {/* sticky header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Local Gallery</Text>
          <Text style={styles.subtitle}>{clips.length} clips · on-device</Text>
        </View>
        <View style={styles.headerIcon}>
          <Ionicons name="folder-open" size={20} color={colors.brandPrimary} />
        </View>
      </View>

      {/* filter chips */}
      <View style={styles.chipRow}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipContent}
        >
          {FILTERS.map((f) => {
            const active = filter === f.key;
            return (
              <Pressable
                key={f.key}
                testID={`filter-${f.key}`}
                onPress={() => setFilter(f.key)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{f.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {loading ? (
        <View style={styles.center}>
          <Text style={styles.dim}>Loading clips…</Text>
        </View>
      ) : clips.length === 0 ? (
        <ScrollView
          contentContainerStyle={styles.empty}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brandPrimary} />}
        >
          <Image source={{ uri: EMPTY_IMG }} style={styles.emptyImg} contentFit="cover" />
          <Text style={styles.emptyTitle}>No clips captured yet</Text>
          <Text style={styles.emptyText}>Return to Capture mode to collect egocentric interaction data.</Text>
          <Pressable testID="empty-capture-cta" style={styles.cta} onPress={() => router.push("/(tabs)")}>
            <Ionicons name="radio-button-on" size={16} color={colors.onBrandPrimary} />
            <Text style={styles.ctaText}>Go to Capture</Text>
          </Pressable>
        </ScrollView>
      ) : (
        <FlatList
          data={clips}
          keyExtractor={(c) => c.id}
          renderItem={renderCard}
          numColumns={2}
          columnWrapperStyle={styles.column}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brandPrimary} />}
        />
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
  headerIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.brandTertiary,
    alignItems: "center",
    justifyContent: "center",
  },
  chipRow: { height: 56, justifyContent: "center" },
  chipContent: { paddingHorizontal: spacing.lg, gap: spacing.sm, alignItems: "center" },
  chip: {
    height: 36,
    flexShrink: 0,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  chipActive: { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary },
  chipText: { color: colors.onSurfaceSecondary, fontFamily: fonts.textMedium, fontSize: type.base },
  chipTextActive: { color: colors.onBrandPrimary, fontFamily: fonts.textSemiBold },
  list: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.xxxl },
  column: { gap: spacing.md },
  card: { flex: 1, marginBottom: spacing.lg },
  thumb: { aspectRatio: 0.82, borderRadius: radius.md, overflow: "hidden", borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  thumbGrid: { ...StyleSheet.absoluteFillObject },
  miniBox: { position: "absolute", width: 28, height: 22, borderWidth: 1, borderRadius: 2 },
  playWrap: {
    position: "absolute",
    top: "50%",
    left: "50%",
    marginLeft: -16,
    marginTop: -16,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(0,0,0,0.45)",
    alignItems: "center",
    justifyContent: "center",
  },
  statusBadge: {
    position: "absolute",
    top: spacing.sm,
    right: spacing.sm,
    width: 22,
    height: 22,
    borderRadius: radius.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  sensitiveBadge: { top: spacing.sm, right: spacing.sm + 28, backgroundColor: "#3a1010" },
  scrim: { position: "absolute", left: 0, right: 0, bottom: 0, padding: spacing.sm, paddingTop: spacing.xl },
  duration: { color: colors.onSurface, fontFamily: fonts.displaySemiBold, fontSize: type.lg },
  cardMeta: { color: colors.onSurfaceSecondary, fontFamily: fonts.textRegular, fontSize: 10 },
  tagRow: { flexDirection: "row", gap: spacing.xs, marginTop: spacing.sm, flexWrap: "wrap" },
  tag: { backgroundColor: colors.surfaceSecondary, borderRadius: radius.sm, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  tagText: { color: colors.onSurfaceTertiary, fontFamily: fonts.textMedium, fontSize: 10 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  dim: { color: colors.onSurfaceTertiary, fontFamily: fonts.textRegular, fontSize: type.base },
  empty: { alignItems: "center", padding: spacing.xl, paddingTop: spacing.xxxl },
  emptyImg: { width: 180, height: 130, borderRadius: radius.lg, marginBottom: spacing.xl, opacity: 0.7 },
  emptyTitle: { color: colors.onSurface, fontFamily: fonts.displaySemiBold, fontSize: type.xl, marginBottom: spacing.sm },
  emptyText: { color: colors.onSurfaceTertiary, fontFamily: fonts.textRegular, fontSize: type.base, textAlign: "center", lineHeight: 20, marginBottom: spacing.xl },
  cta: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.brandPrimary,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: radius.pill,
  },
  ctaText: { color: colors.onBrandPrimary, fontFamily: fonts.textSemiBold, fontSize: type.base },
});
