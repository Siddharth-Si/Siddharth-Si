/**
 * The holographic head.
 *
 * Structure, back to front: digital rain, base rings, silhouette, generated mesh, facial
 * contours, then the animated eyes and mouth.
 *
 * **Why animation sits on `Animated.View` wrappers rather than on SVG props.** React
 * Native's native driver only accepts `transform` and `opacity`, and only on regular RN
 * components — animating an SVG element's own props runs on the JS thread. That thread is
 * exactly the one parsing a token stream while the face is meant to be talking, so a mouth
 * animated that way stutters precisely when it matters.
 *
 * So the head is split: everything static is one `<Svg>`, and each moving part is its own
 * small `<Svg>` inside an absolutely-positioned `Animated.View`. Slightly more markup, and
 * it buys a face that stays at 60fps mid-reply.
 */

import { useMemo } from "react";
import { Animated, StyleSheet, View } from "react-native";
import Svg, { Circle, Ellipse, G, Line, Path } from "react-native-svg";

import { bandPoints, generateMesh, type FaceState } from "@vaelen/agent";

import {
  BASE,
  BASE_RINGS,
  BODY_PATH,
  CONTOUR_PATHS,
  EAR_PATHS,
  EYE,
  HEAD_PATH,
  LOWER_LIP_PATH,
  MOUTH,
  NOSE_PATH,
  RAIN,
  SKULL,
  UPPER_LIP_PATH,
  VIEW,
} from "./geometry";
import type { FaceAnimation } from "./useFaceAnimation";

const SIZE = 210;
const SCALE = SIZE / VIEW.width;

const CYAN = "#7FD6FF";
const CYAN_DIM = "#3E8FB8";
const LISTEN = "#8BF0B0";

export function HoloFace({
  state,
  animation,
}: {
  state: FaceState;
  animation: FaceAnimation;
}) {
  const { mouth, eyelid, breath, spin, glow } = animation;

  // Generated once. The seed keeps the head identical between launches — a mesh that
  // reshuffles on every open reads as a glitch rather than a design.
  const mesh = useMemo(() => generateMesh({ ...SKULL, count: 90, linkDistance: 26 }), []);
  const bands = useMemo(() => bandPoints(mesh.points, 3), [mesh.points]);

  const accent = state === "listening" ? LISTEN : CYAN;

  const breathScale = breath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.022] });
  const spinDeg = spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });

  // The mouth opens by dropping and stretching the lower lip, not by redrawing its path.
  const lipDrop = mouth.interpolate({ inputRange: [0, 1], outputRange: [0, 13] });
  const lipStretch = mouth.interpolate({ inputRange: [0, 1], outputRange: [1, 2.4] });
  const mouthGlow = mouth.interpolate({ inputRange: [0, 1], outputRange: [0.15, 0.85] });

  return (
    <View style={styles.root}>
      {/* Background rain, behind everything. */}
      {RAIN.map((streak, i) => (
        <RainStreak key={i} streak={streak} rain={animation.rain} accent={accent} />
      ))}

      <Animated.View style={[styles.layer, { transform: [{ scale: breathScale }] }]}>
        <Svg width={SIZE} height={SIZE * (VIEW.height / VIEW.width)} viewBox="0 0 200 260">
          {/* Silhouette and body. */}
          <Path d={HEAD_PATH} stroke={accent} strokeWidth={1.1} fill="rgba(20,60,90,0.16)" />
          <Path d={BODY_PATH} stroke={accent} strokeWidth={1} fill="none" opacity={0.75} />
          {EAR_PATHS.map((d, i) => (
            <Path key={i} d={d} stroke={accent} strokeWidth={0.9} fill="none" opacity={0.7} />
          ))}

          {/* Mesh edges — static and faint; the dots do the twinkling. */}
          <G opacity={0.28}>
            {mesh.edges.map((edge, i) => {
              const a = mesh.points[edge.a];
              const b = mesh.points[edge.b];
              if (!a || !b) return null;
              return (
                <Line
                  key={i}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={accent}
                  strokeWidth={0.35}
                />
              );
            })}
          </G>

          {/* Facial contours. */}
          {CONTOUR_PATHS.map((d, i) => (
            <Path key={i} d={d} stroke={accent} strokeWidth={0.9} fill="none" opacity={0.6} />
          ))}
          <Path d={NOSE_PATH} stroke={accent} strokeWidth={0.9} fill="none" opacity={0.65} />
          <Path d={UPPER_LIP_PATH} stroke={accent} strokeWidth={1} fill="none" opacity={0.8} />
        </Svg>
      </Animated.View>

      {/* Mesh dots, in three bands on offset phases. Whole-band opacity rather than
          per-dot: three animations instead of sixty-eight, same impression. */}
      {bands.map((band, index) => (
        <Animated.View
          key={index}
          style={[styles.layer, { opacity: animation.shimmer[index] ?? 0.6 }]}
          pointerEvents="none"
        >
          <Svg width={SIZE} height={SIZE * (VIEW.height / VIEW.width)} viewBox="0 0 200 260">
            {band.map((point, i) => (
              <Circle
                key={i}
                cx={point.x}
                cy={point.y}
                r={0.7 + point.weight * 1.1}
                fill={accent}
                opacity={0.3 + point.weight * 0.6}
              />
            ))}
          </Svg>
        </Animated.View>
      ))}

      {/* Eyes. scaleY blinks them; opacity is the glow. */}
      <Eye x={EYE.leftX} eyelid={eyelid} glow={glow} accent={accent} state={state} />
      <Eye x={EYE.rightX} eyelid={eyelid} glow={glow} accent={accent} state={state} />

      {/* Mouth: the lower lip drops and stretches. */}
      <Animated.View
        style={[
          styles.layer,
          { transform: [{ translateY: lipDrop }, { scaleY: lipStretch }] },
        ]}
        pointerEvents="none"
      >
        <Svg width={SIZE} height={SIZE * (VIEW.height / VIEW.width)} viewBox="0 0 200 260">
          <Path d={LOWER_LIP_PATH} stroke={accent} strokeWidth={1} fill="none" />
        </Svg>
      </Animated.View>

      {/* Glow inside the open mouth — sells the opening more than the lip line alone. */}
      <Animated.View
        style={[
          styles.mouthGlow,
          { backgroundColor: accent, opacity: mouthGlow, transform: [{ scaleY: lipStretch }] },
        ]}
        pointerEvents="none"
      />

      {/* Base rings. */}
      <Animated.View
        style={[styles.layer, { opacity: glow, transform: [{ scale: breathScale }] }]}
        pointerEvents="none"
      >
        <Svg width={SIZE} height={SIZE * (VIEW.height / VIEW.width)} viewBox="0 0 200 260">
          {BASE_RINGS.map((ring, i) => (
            <Ellipse
              key={i}
              cx={BASE.cx}
              cy={BASE.cy}
              rx={ring.rx}
              ry={ring.ry}
              stroke={i === 0 ? CYAN_DIM : accent}
              strokeWidth={i === BASE_RINGS.length - 1 ? 1.4 : 0.8}
              fill="none"
              opacity={0.35 + i * 0.15}
            />
          ))}
        </Svg>
      </Animated.View>

      {/* Thinking arc, sweeping around the head. */}
      <Animated.View
        style={[
          styles.layer,
          { opacity: state === "thinking" ? 1 : 0, transform: [{ rotate: spinDeg }] },
        ]}
        pointerEvents="none"
      >
        <Svg width={SIZE} height={SIZE * (VIEW.height / VIEW.width)} viewBox="0 0 200 260">
          <Path
            d="M100 12 A76 76 0 0 1 176 88"
            stroke={CYAN}
            strokeWidth={1.6}
            fill="none"
            strokeLinecap="round"
          />
        </Svg>
      </Animated.View>
    </View>
  );
}

function Eye({
  x,
  eyelid,
  glow,
  accent,
  state,
}: {
  x: number;
  eyelid: Animated.Value;
  glow: Animated.Value;
  accent: string;
  state: FaceState;
}) {
  const openness =
    state === "thinking"
      ? eyelid.interpolate({ inputRange: [0, 1], outputRange: [0.08, 0.5] })
      : eyelid;

  return (
    <Animated.View
      style={[
        styles.eye,
        {
          left: x * SCALE - EYE.rx * SCALE,
          top: EYE.y * SCALE - EYE.ry * SCALE,
          width: EYE.rx * 2 * SCALE,
          height: EYE.ry * 2 * SCALE,
          backgroundColor: accent,
          shadowColor: accent,
          opacity: glow,
          transform: [{ scaleY: openness }],
        },
      ]}
      pointerEvents="none"
    />
  );
}

function RainStreak({
  streak,
  rain,
  accent,
}: {
  streak: (typeof RAIN)[number];
  rain: Animated.Value;
  accent: string;
}) {
  // Each streak starts at a different point in the same loop, so they don't fall in step.
  const offset = streak.delay / 1400;
  const translateY = rain.interpolate({
    inputRange: [0, 1],
    outputRange: [-streak.length * SCALE, SIZE * 1.3],
  });

  return (
    <Animated.View
      style={[
        styles.rain,
        {
          left: streak.x * SCALE,
          height: streak.length * SCALE,
          backgroundColor: accent,
          opacity: rain.interpolate({
            inputRange: [0, 0.15, 0.85, 1],
            outputRange: [0, 0.22, 0.22, 0],
          }),
          transform: [{ translateY }, { translateY: -offset * SIZE }],
        },
      ]}
      pointerEvents="none"
    />
  );
}

const styles = StyleSheet.create({
  root: {
    width: SIZE,
    height: SIZE * (VIEW.height / VIEW.width),
    alignItems: "center",
    justifyContent: "center",
  },
  layer: { position: "absolute", left: 0, top: 0 },
  eye: {
    position: "absolute",
    borderRadius: 999,
    shadowOpacity: 0.9,
    shadowRadius: 6,
    elevation: 6,
  },
  mouthGlow: {
    position: "absolute",
    // Derived from the same constants the lips are drawn from, so retuning the mouth in
    // geometry.ts moves the glow with it instead of leaving it stranded.
    left: (MOUTH.cx - MOUTH.halfWidth) * SCALE,
    top: (MOUTH.y + 1) * SCALE,
    width: MOUTH.halfWidth * 2 * SCALE,
    height: 3,
    borderRadius: 999,
  },
  rain: { position: "absolute", top: 0, width: 1 },
});
