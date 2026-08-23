/**
 * The thin telemetry columns either side of the face.
 *
 * These show what genuinely exists right now — state, mic level, model, requests used.
 * Deliberately not fake content: a HUD full of invented readouts is set dressing, and it
 * would be obvious within one use.
 *
 * On a ~390pt portrait phone these columns are about 70pt each. That's enough for a label
 * and a value, and nowhere near enough for a calendar. Real content goes in the
 * ContextPanel below the face instead.
 */

import { Animated, StyleSheet, Text, View } from "react-native";

import { theme } from "../theme";

export function Rail({
  side,
  children,
}: {
  side: "left" | "right";
  children: React.ReactNode;
}) {
  return (
    <View style={[styles.rail, side === "left" ? styles.left : styles.right]}>
      {children}
    </View>
  );
}

export function Readout({
  label,
  value,
  tint,
}: {
  label: string;
  value: string;
  tint?: string;
}) {
  return (
    <View style={styles.readout}>
      <Text style={styles.label}>{label}</Text>
      <Text style={[styles.value, tint ? { color: tint } : null]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

/**
 * A vertical level meter fed straight from an Animated.Value.
 *
 * Takes the animated value rather than a number on purpose: the mic level updates ten
 * times a second, and routing that through React state would re-render the screen at 10Hz
 * while you're mid-sentence. This way it never touches the render cycle at all.
 */
export function LevelMeter({ level }: { level: Animated.Value }) {
  return (
    <View style={styles.readout}>
      <Text style={styles.label}>LEVEL</Text>
      <View style={styles.meterTrack}>
        <Animated.View
          style={[
            styles.meterFill,
            {
              // scaleY from the bottom, so it fills upward like a meter should.
              transform: [
                { translateY: 0 },
                { scaleY: level.interpolate({ inputRange: [0, 1], outputRange: [0.02, 1] }) },
              ],
            },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  rail: { width: 74, justifyContent: "center", gap: 18 },
  left: { alignItems: "flex-start", paddingLeft: 14 },
  right: { alignItems: "flex-end", paddingRight: 14 },

  readout: { gap: 4 },
  label: {
    color: theme.textDim,
    fontSize: 9,
    letterSpacing: 1.4,
    fontWeight: "600",
  },
  value: { color: theme.text, fontSize: 13, fontVariant: ["tabular-nums"] },

  meterTrack: {
    width: 26,
    height: 54,
    backgroundColor: theme.surfaceAlt,
    borderRadius: 4,
    justifyContent: "flex-end",
    overflow: "hidden",
  },
  meterFill: {
    width: "100%",
    height: 54,
    backgroundColor: theme.listening,
    borderRadius: 4,
    transformOrigin: "bottom",
  },
});
