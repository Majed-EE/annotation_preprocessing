import React, { useCallback, useState } from "react";
import {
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
import { useFocusEffect } from "expo-router";

import { colors, fonts, radius, spacing, type } from "@/src/theme";
import { api, Profile, Stats } from "@/src/api";
import { useAuth } from "@/src/auth";

const HERO =
  "https://images.unsplash.com/photo-1558494949-ef010cbdcc31?crop=entropy&cs=srgb&fm=jpg&w=900&q=70";

function activityColor(seconds: number): string {
  if (seconds <= 0) return colors.surfaceTertiary;
  if (seconds < 15) return "#5a3210";
  if (seconds < 45) return "#9c5410";
  if (seconds < 90) return "#d9700e";
  return colors.brandPrimary;
}

export default function DashboardScreen() {
  const insets = useSafeAreaInsets();
  const { logout } = useAuth();
  const [stats, setStats] = useState<Stats | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [s, p] = await Promise.all([api.stats(), api.profile()]);
      setStats(s);
      setProfile(p);
    } catch {
      /* keep prior */
    } finally {
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const onRefresh = () => {
    setRefreshing(true);
    load();
  };

  // build 12 weeks x 7 days columns
  const weeks: { date: string; seconds: number }[][] = [];
  if (stats) {
    for (let w = 0; w < 12; w++) {
      weeks.push(stats.activity.slice(w * 7, w * 7 + 7));
    }
  }

  const initials = (profile?.name ?? "FC")
    .split(" ")
    .map((s) => s[0])
    .slice(0, 2)
    .join("");

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={{ paddingBottom: spacing.xxxl }}
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brandPrimary} />}
      testID="dashboard-screen"
    >
      {/* hero header */}
      <View style={styles.hero}>
        <Image source={{ uri: HERO }} style={StyleSheet.absoluteFill} contentFit="cover" />
        <LinearGradient colors={["rgba(17,17,17,0.4)", "rgba(17,17,17,0.95)", colors.surface]} style={StyleSheet.absoluteFill} />
        <View style={[styles.heroContent, { paddingTop: insets.top + spacing.xl }]}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initials}</Text>
          </View>
          <Text style={styles.name}>{profile?.name ?? "Field Contributor"}</Text>
          <Text style={styles.handle}>{profile?.handle ?? "@aoe_collector"}</Text>
          <View style={styles.rankPill}>
            <Ionicons name="ribbon" size={13} color={colors.brandPrimary} />
            <Text style={styles.rankText}>{profile?.rank ?? "Collector"}</Text>
          </View>
        </View>
      </View>

      {/* primary metrics */}
      <View style={styles.metricsRow}>
        <View style={styles.metricCard} testID="metric-total-hours">
          <Ionicons name="hourglass-outline" size={18} color={colors.onSurfaceTertiary} />
          <Text style={styles.metricNum}>{stats?.total_hours.toFixed(2) ?? "0.00"}</Text>
          <Text style={styles.metricLabel}>Total collection hrs</Text>
        </View>
        <View style={styles.metricCard} testID="metric-effective-hours">
          <Ionicons name="hand-left-outline" size={18} color={colors.onSurfaceTertiary} />
          <Text style={styles.metricNum}>{stats?.effective_hours.toFixed(2) ?? "0.00"}</Text>
          <Text style={styles.metricLabel}>Effective interaction</Text>
        </View>
      </View>

      {/* status breakdown */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Contribution breakdown</Text>
        <View style={styles.breakdown}>
          <BreakItem label="Captured" value={stats?.total_clips ?? 0} color={colors.onSurface} icon="albums-outline" />
          <View style={styles.bDivider} />
          <BreakItem label="Local" value={stats?.counts.local ?? 0} color={colors.warning} icon="phone-portrait-outline" />
          <View style={styles.bDivider} />
          <BreakItem label="Reviewed" value={stats?.counts.reviewed ?? 0} color={colors.info} icon="eye-outline" />
          <View style={styles.bDivider} />
          <BreakItem label="Uploaded" value={stats?.counts.uploaded ?? 0} color={colors.success} icon="cloud-done-outline" />
        </View>
      </View>

      {/* activity grid */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Collection activity · 12 weeks</Text>
        <View style={styles.gridWrap}>
          {weeks.map((week, wi) => (
            <View key={wi} style={styles.gridCol}>
              {week.map((d) => (
                <View key={d.date} style={[styles.gridCell, { backgroundColor: activityColor(d.seconds) }]} />
              ))}
            </View>
          ))}
        </View>
        <View style={styles.legend}>
          <Text style={styles.legendText}>Less</Text>
          {[colors.surfaceTertiary, "#5a3210", "#9c5410", "#d9700e", colors.brandPrimary].map((c, i) => (
            <View key={i} style={[styles.legendCell, { backgroundColor: c }]} />
          ))}
          <Text style={styles.legendText}>More</Text>
        </View>
      </View>

      {/* top objects */}
      {stats && stats.top_objects.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Most interacted objects</Text>
          <View style={styles.objList}>
            {stats.top_objects.map((o, i) => {
              const max = stats.top_objects[0].count || 1;
              return (
                <View key={o.name} style={styles.objRow}>
                  <Text style={styles.objRank}>{i + 1}</Text>
                  <View style={styles.objBarWrap}>
                    <View style={styles.objHeader}>
                      <Text style={styles.objName}>{o.name}</Text>
                      <Text style={styles.objCount}>{o.count}</Text>
                    </View>
                    <View style={styles.objTrack}>
                      <View style={[styles.objFill, { width: `${(o.count / max) * 100}%` }]} />
                    </View>
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      )}

      <View style={styles.section}>
        <Pressable testID="logout-button" onPress={logout} style={styles.signOut}>
          <Ionicons name="log-out-outline" size={18} color={colors.error} />
          <Text style={styles.signOutText}>Sign out</Text>
        </Pressable>
      </View>

      <View style={styles.deviceFooter}>
        <Ionicons name="person-circle-outline" size={14} color={colors.onSurfaceTertiary} />
        <Text style={styles.deviceText}>{profile?.email ?? ""}</Text>
      </View>
    </ScrollView>
  );
}

function BreakItem({
  label,
  value,
  color,
  icon,
}: {
  label: string;
  value: number;
  color: string;
  icon: keyof typeof Ionicons.glyphMap;
}) {
  return (
    <View style={styles.breakItem}>
      <Ionicons name={icon} size={16} color={color} />
      <Text style={[styles.breakNum, { color }]}>{value}</Text>
      <Text style={styles.breakLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  hero: { height: 260, justifyContent: "flex-end" },
  heroContent: { alignItems: "center", paddingBottom: spacing.lg },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.brandTertiary,
    borderWidth: 2,
    borderColor: colors.brandPrimary,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.md,
  },
  avatarText: { color: colors.brandPrimary, fontFamily: fonts.displayBold, fontSize: 28 },
  name: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: type.xxl, letterSpacing: 0.5 },
  handle: { color: colors.onSurfaceTertiary, fontFamily: fonts.textRegular, fontSize: type.base, marginTop: 2 },
  rankPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    backgroundColor: colors.surfaceSecondary,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    marginTop: spacing.sm,
  },
  rankText: { color: colors.onSurfaceSecondary, fontFamily: fonts.textSemiBold, fontSize: type.sm },
  metricsRow: { flexDirection: "row", gap: spacing.md, paddingHorizontal: spacing.lg, marginTop: spacing.lg },
  metricCard: {
    flex: 1,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.md,
    padding: spacing.lg,
    gap: spacing.xs,
  },
  metricNum: { color: colors.brandPrimary, fontFamily: fonts.displayBold, fontSize: 40, letterSpacing: 0.5 },
  metricLabel: { color: colors.onSurfaceTertiary, fontFamily: fonts.textRegular, fontSize: type.sm },
  section: { paddingHorizontal: spacing.lg, marginTop: spacing.xl },
  sectionTitle: {
    color: colors.onSurfaceSecondary,
    fontFamily: fonts.textSemiBold,
    fontSize: type.sm,
    textTransform: "uppercase",
    letterSpacing: 0.8,
    marginBottom: spacing.md,
  },
  breakdown: {
    flexDirection: "row",
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.md,
    paddingVertical: spacing.lg,
  },
  breakItem: { flex: 1, alignItems: "center", gap: spacing.xs },
  breakNum: { fontFamily: fonts.displayBold, fontSize: type.xxl },
  breakLabel: { color: colors.onSurfaceTertiary, fontFamily: fonts.textRegular, fontSize: 10, textTransform: "uppercase", letterSpacing: 0.3 },
  bDivider: { width: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  gridWrap: {
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  gridCol: { gap: 4 },
  gridCell: { width: 14, height: 14, borderRadius: 3 },
  legend: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: spacing.sm, justifyContent: "flex-end" },
  legendText: { color: colors.onSurfaceTertiary, fontFamily: fonts.textRegular, fontSize: 10 },
  legendCell: { width: 12, height: 12, borderRadius: 3 },
  objList: { backgroundColor: colors.surfaceSecondary, borderRadius: radius.md, padding: spacing.lg, gap: spacing.lg },
  objRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  objRank: { color: colors.onSurfaceTertiary, fontFamily: fonts.displaySemiBold, fontSize: type.lg, width: 18 },
  objBarWrap: { flex: 1 },
  objHeader: { flexDirection: "row", justifyContent: "space-between", marginBottom: spacing.xs },
  objName: { color: colors.onSurface, fontFamily: fonts.textMedium, fontSize: type.base, textTransform: "capitalize" },
  objCount: { color: colors.onSurfaceTertiary, fontFamily: fonts.displaySemiBold, fontSize: type.base },
  objTrack: { height: 6, backgroundColor: colors.surfaceTertiary, borderRadius: 3, overflow: "hidden" },
  objFill: { height: 6, backgroundColor: colors.brandPrimary, borderRadius: 3 },
  deviceFooter: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, marginTop: spacing.lg },
  deviceText: { color: colors.onSurfaceTertiary, fontFamily: fonts.textRegular, fontSize: type.sm },
  signOut: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingVertical: spacing.lg,
    borderRadius: radius.md,
  },
  signOutText: { color: colors.error, fontFamily: fonts.textSemiBold, fontSize: type.base },
});
