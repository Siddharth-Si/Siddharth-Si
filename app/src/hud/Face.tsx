/**
 * The face. Rings, arcs, eyes, and a bar mouth.
 *
 * Built from plain Views rather than SVG, and that isn't only a dependency-avoidance
 * decision — a HUD face is rings, arcs and audio bars, not cartoon curves. Bars suit the
 * aesthetic better than a drawn smile would, and they map naturally onto both signals
 * driving them: mic level while listening, word boundaries while speaking.
 *
 * Concentric rings are borderRadius + borderWidth. Arcs are a ring with two transparent
 * borders, rotated. Glow is layered translucent circles — cheap, and works identically on
 * every Android version, unlike shadow blur.
 */

import { Animated, StyleSheet, View } from "react-native";

import type { FaceState } from "@vaelen/agent";

import { theme } from "../theme";
import type { FaceAnimation } from "./useFaceAnimation";

const SIZE = 200;
const MOUTH_BARS = 7;
/** Bars taper towards the edges so the mouth reads as a shape, not a graphic equaliser. */
const BAR_WEIGHTS = [0.35, 0.6, 0.85, 1, 0.85, 0.6, 0.35];

export function Face({
  state,
  animation,
}: {
  state: FaceState;
  animation: FaceAnimation;
}) {
  const { mouth, eyelid, breath, spin, glow } = animation;

  const breathScale = breath.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.035],
  });

  const spinDeg = spin.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });

  const accent = state === "listening" ? theme.listening : theme.accent;

  return (
    <View style={styles.root}>
      {/* Glow, largest and faintest first. */}
      <Animated.View
        style={[
          styles.glowOuter,
          { backgroundColor: accent, opacity: Animated.multiply(glow, 0.07) },
          { transform: [{ scale: breathScale }] },
        ]}
      />
      <Animated.View
        style={[
          styles.glowInner,
          { backgroundColor: accent, opacity: Animated.multiply(glow, 0.12) },
          { transform: [{ scale: breathScale }] },
        ]}
      />

      {/* Outer ring — breathes always. */}
      <Animated.View
        style={[
          styles.ringOuter,
          { borderColor: accent, opacity: glow },
          { transform: [{ scale: breathScale }] },
        ]}
      />

      {/* Thinking arc. Two transparent borders make a ring look like an arc; rotating it
          is a single transform, so it stays on the UI thread. */}
      <Animated.View
        style={[
          styles.arc,
          { borderTopColor: accent, borderRightColor: accent },
          {
            opacity: state === "thinking" ? 1 : 0,
            transform: [{ rotate: spinDeg }],
          },
        ]}
      />

      {/* Inner ring — the face outline proper. */}
      <View style={[styles.ringInner, { borderColor: accent }]} />

      {/* Eyes. scaleY rather than height, so blinking runs on the UI thread. */}
      <View style={styles.eyes}>
        <Eye accent={accent} eyelid={eyelid} narrowed={state === "thinking"} />
        <Eye accent={accent} eyelid={eyelid} narrowed={state === "thinking"} />
      </View>

      {/* Mouth. */}
      <View style={styles.mouth}>
        {Array.from({ length: MOUTH_BARS }, (_, i) => (
          <Bar key={i} accent={accent} mouth={mouth} weight={BAR_WEIGHTS[i] ?? 0.5} />
        ))}
      </View>
    </View>
  );
}

function Eye({
  accent,
  eyelid,
  narrowed,
}: {
  accent: string;
  eyelid: Animated.Value;
  narrowed: boolean;
}) {
  // Thinking narrows the eyes to a slit without stopping blinks entirely.
  const openness = narrowed
    ? eyelid.interpolate({ inputRange: [0, 1], outputRange: [0.05, 0.45] })
    : eyelid;

  return (
    <Animated.View
      style={[
        styles.eye,
        { backgroundColor: accent, transform: [{ scaleY: openness }] },
      ]}
    />
  );
}

function Bar({
  accent,
  mouth,
  weight,
}: {
  accent: string;
  mouth: Animated.Value;
  weight: number;
}) {
  // A floor of 0.12 keeps a closed mouth visible as a thin line rather than vanishing —
  // a face whose mouth disappears entirely looks broken, not quiet.
  const scale = mouth.interpolate({
    inputRange: [0, 1],
    outputRange: [0.12, Math.max(0.2, weight)],
  });

  return (
    <Animated.View
      style={[styles.bar, { backgroundColor: accent, transform: [{ scaleY: scale }] }]}
    />
  );
}

const styles = StyleSheet.create({
  root: { width: SIZE, height: SIZE, alignItems: "center", justifyContent: "center" },

  glowOuter: {
    position: "absolute",
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
  },
  glowInner: {
    position: "absolute",
    width: SIZE * 0.72,
    height: SIZE * 0.72,
    borderRadius: (SIZE * 0.72) / 2,
  },

  ringOuter: {
    position: "absolute",
    width: SIZE * 0.92,
    height: SIZE * 0.92,
    borderRadius: (SIZE * 0.92) / 2,
    borderWidth: 1,
  },
  arc: {
    position: "absolute",
    width: SIZE * 0.99,
    height: SIZE * 0.99,
    borderRadius: (SIZE * 0.99) / 2,
    borderWidth: 2,
    borderBottomColor: "transparent",
    borderLeftColor: "transparent",
  },
  ringInner: {
    position: "absolute",
    width: SIZE * 0.66,
    height: SIZE * 0.66,
    borderRadius: (SIZE * 0.66) / 2,
    borderWidth: 1.5,
    opacity: 0.55,
  },

  eyes: {
    position: "absolute",
    top: SIZE * 0.36,
    flexDirection: "row",
    gap: 26,
  },
  eye: { width: 9, height: 22, borderRadius: 5 },

  mouth: {
    position: "absolute",
    top: SIZE * 0.58,
    flexDirection: "row",
    alignItems: "center",
    height: 34,
    gap: 5,
  },
  // Fixed height, scaled with scaleY — never an animated height, which would drop the
  // whole animation onto the JS thread.
  bar: { width: 5, height: 34, borderRadius: 3 },
});
