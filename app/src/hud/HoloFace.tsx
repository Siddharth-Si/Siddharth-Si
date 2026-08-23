/**
 * The holographic head.
 *
 * Every coordinate comes from `geometry.ts`, and `scripts/preview-face.ts` renders that
 * same geometry to a PNG through headless Chromium — so this is drawn from something that
 * has actually been looked at, rather than guessed at and shipped. The first version was
 * guessed at, and it was a cracked windscreen with sunglasses on.
 *
 * **Why animation lives on `Animated.View` wrappers rather than SVG props.** React Native's
 * native driver only accepts `transform` and `opacity`, and only on ordinary RN components.
 * Animating an SVG element's own props runs on the JS thread — the very thread parsing a
 * token stream while the face is meant to be talking. So the static drawing is one `<Svg>`
 * and each moving part is a small `<Svg>` inside an absolutely positioned `Animated.View`.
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
  DOME,
  EAR_PATHS,
  EYE,
  HEAD_PATH,
  LOWER_LIP_PATH,
  MOUTH,
  NOSE_PATH,
  RAIN,
  UPPER_LIP_PATH,
  VIEW,
} from "./geometry";
import type { FaceAnimation } from "./useFaceAnimation";

const SIZE = 208;
const HEIGHT = SIZE * (VIEW.height / VIEW.width);
const SCALE = SIZE / VIEW.width;

const CYAN = "#7FD6FF";
const LISTEN = "#8BF0B0";
const EYE_CORE = "#DFF4FF";
const VOID = "#050A12";

/** A full-bleed SVG layer in the face's own coordinate space. */
function Layer({ children }: { children: React.ReactNode }) {
  return (
    <Svg width={SIZE} height={HEIGHT} viewBox={`0 0 ${VIEW.width} ${VIEW.height}`}>
      {children}
    </Svg>
  );
}

/**
 * Fakes a bloom by stacking one stroke three times — wide and faint underneath, thin and
 * bright on top. SVG filters are unreliable on Android's renderer; this costs nothing and
 * is the difference between a glowing hologram and flat line art.
 */
function Glow({
  d,
  colour,
  width = 1.1,
  opacity = 1,
}: {
  d: string;
  colour: string;
  width?: number;
  opacity?: number;
}) {
  return (
    <G>
      <Path d={d} stroke={colour} strokeWidth={width * 5} fill="none" opacity={0.06 * opacity} strokeLinecap="round" />
      <Path d={d} stroke={colour} strokeWidth={width * 2.4} fill="none" opacity={0.16 * opacity} strokeLinecap="round" />
      <Path d={d} stroke={colour} strokeWidth={width} fill="none" opacity={0.95 * opacity} strokeLinecap="round" />
    </G>
  );
}

export function HoloFace({
  state,
  animation,
}: {
  state: FaceState;
  animation: FaceAnimation;
}) {
  const { mouth, eyelid, breath, spin, glow } = animation;

  // Generated once, seeded, so the head is identical on every launch — a mesh that
  // reshuffles when you reopen the app reads as a rendering glitch.
  const mesh = useMemo(() => generateMesh(DOME), []);
  const bands = useMemo(() => bandPoints(mesh.points, 3), [mesh.points]);

  const accent = state === "listening" ? LISTEN : CYAN;

  const breathScale = breath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.018] });
  const spinDeg = spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });

  // The mouth opens by dropping the lower lip and growing a dark interior — never by
  // redrawing a path, which would drop the whole animation onto the JS thread.
  const lipDrop = mouth.interpolate({ inputRange: [0, 1], outputRange: [0, 9] });
  const mouthGape = mouth.interpolate({ inputRange: [0, 1], outputRange: [1, 9] });

  return (
    <View style={styles.root}>
      {RAIN.map((streak, i) => (
        <RainStreak key={i} streak={streak} rain={animation.rain} accent={accent} />
      ))}

      <Animated.View style={[styles.layer, { transform: [{ scale: breathScale }] }]}>
        <Layer>
          {/* Base rings — the platform the head floats above. */}
          {BASE_RINGS.map((ring, i) => (
            <Ellipse
              key={i}
              cx={BASE.cx}
              cy={BASE.cy}
              rx={ring.rx}
              ry={ring.ry}
              stroke={accent}
              strokeWidth={i === BASE_RINGS.length - 1 ? 1.6 : 1}
              fill="none"
              opacity={0.35 + i * 0.16}
            />
          ))}

          <Glow d={BODY_PATH} colour={accent} width={0.9} opacity={0.7} />

          <Path d={HEAD_PATH} fill="rgba(30,90,130,0.12)" />
          <Glow d={HEAD_PATH} colour={accent} width={1.2} />

          {/* Mesh edges. Static and faint — the dots do the twinkling. */}
          <G>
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
                  strokeWidth={0.3}
                  opacity={((a.weight + b.weight) / 2) * 0.34 + 0.06}
                />
              );
            })}
          </G>

          {EAR_PATHS.map((d, i) => (
            <Glow key={i} d={d} colour={accent} width={0.85} opacity={0.75} />
          ))}
          {CONTOUR_PATHS.map((d, i) => (
            <Glow key={i} d={d} colour={accent} width={0.8} opacity={0.6} />
          ))}
          <Glow d={NOSE_PATH} colour={accent} width={0.8} opacity={0.65} />
          <Glow d={UPPER_LIP_PATH} colour={accent} width={0.9} opacity={0.85} />
        </Layer>
      </Animated.View>

      {/* Mesh dots, three bands on offset phases — three animations rather than ninety. */}
      {bands.map((band, index) => (
        <Animated.View
          key={index}
          style={[styles.layer, { opacity: animation.shimmer[index] ?? 0.6 }]}
          pointerEvents="none"
        >
          <Layer>
            {band.map((point, i) => (
              <Circle
                key={i}
                cx={point.x}
                cy={point.y}
                r={0.35 + point.weight * 0.75}
                fill={accent}
                opacity={0.25 + point.weight * 0.5}
              />
            ))}
          </Layer>
        </Animated.View>
      ))}

      {/* The dark interior. Without it a dropped lower lip is just a downturned mouth —
          in other words, a frown rather than speech. */}
      <Animated.View
        style={[
          styles.mouthVoid,
          { transform: [{ scaleY: mouthGape }] },
        ]}
        pointerEvents="none"
      />

      {/* Lower lip drops as the mouth opens. */}
      <Animated.View
        style={[styles.layer, { transform: [{ translateY: lipDrop }] }]}
        pointerEvents="none"
      >
        <Layer>
          <Glow d={LOWER_LIP_PATH} colour={accent} width={0.9} opacity={0.85} />
        </Layer>
      </Animated.View>

      <Eye x={EYE.leftX} eyelid={eyelid} glow={glow} accent={accent} state={state} />
      <Eye x={EYE.rightX} eyelid={eyelid} glow={glow} accent={accent} state={state} />

      {/* Thinking arc, sweeping around the skull. */}
      <Animated.View
        style={[
          styles.layer,
          { opacity: state === "thinking" ? 1 : 0, transform: [{ rotate: spinDeg }] },
        ]}
        pointerEvents="none"
      >
        <Layer>
          <Path
            d="M100 8 A84 84 0 0 1 184 92"
            stroke={CYAN}
            strokeWidth={1.6}
            fill="none"
            strokeLinecap="round"
          />
        </Layer>
      </Animated.View>
    </View>
  );
}

/** Three stacked ellipses: a bright core with two haloes. Flat bars read as sunglasses. */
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
      ? eyelid.interpolate({ inputRange: [0, 1], outputRange: [0.1, 0.5] })
      : eyelid;

  return (
    <Animated.View
      style={[styles.layer, { opacity: glow, transform: [{ scaleY: openness }] }]}
      pointerEvents="none"
    >
      <Layer>
        <Ellipse cx={x} cy={EYE.y} rx={EYE.rx * 2.6} ry={EYE.ry * 2.6} fill={accent} opacity={0.1} />
        <Ellipse cx={x} cy={EYE.y} rx={EYE.rx * 1.5} ry={EYE.ry * 1.5} fill={accent} opacity={0.22} />
        <Ellipse cx={x} cy={EYE.y} rx={EYE.rx} ry={EYE.ry} fill={EYE_CORE} opacity={0.95} />
      </Layer>
    </Animated.View>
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
  // Each streak enters the loop at a different phase, so they don't fall in lockstep.
  const offset = streak.delay / 1400;
  const translateY = rain.interpolate({
    inputRange: [0, 1],
    outputRange: [-streak.length * SCALE, HEIGHT],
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
            outputRange: [0, 0.16, 0.16, 0],
          }),
          transform: [{ translateY }, { translateY: -offset * HEIGHT }],
        },
      ]}
      pointerEvents="none"
    />
  );
}

const styles = StyleSheet.create({
  root: { width: SIZE, height: HEIGHT, alignItems: "center", justifyContent: "center" },
  layer: { position: "absolute", left: 0, top: 0 },

  mouthVoid: {
    position: "absolute",
    left: (MOUTH.cx - 10) * SCALE,
    top: MOUTH.y * SCALE,
    width: 20 * SCALE,
    // Fixed height scaled with scaleY, never an animated height — that would move the
    // whole animation onto the JS thread.
    height: 1.2 * SCALE,
    borderRadius: 999,
    backgroundColor: VOID,
  },

  rain: { position: "absolute", top: 0, width: 1 },
});
