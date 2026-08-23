/**
 * The HUD. Face in the centre, telemetry rails either side, context panel below.
 *
 * The mic button and the text input are unchanged from the plain-chat version. The text
 * input in particular stays forever: it's how every future change gets debugged without
 * talking to a phone, and it's the fallback when the recogniser misbehaves or you're
 * somewhere you can't speak.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { DEFAULT_CONFIG, type FaceState } from "@vaelen/agent";

import { ContextPanel, type Slot } from "../hud/ContextPanel";
import { HoloFace } from "../hud/HoloFace";
import { LevelMeter, Rail, Readout } from "../hud/Rail";
import { useFaceAnimation } from "../hud/useFaceAnimation";
import type { AppSpeaker } from "../speaker";
import { theme } from "../theme";
import { useConversation } from "../useConversation";
import { useVoice } from "../useVoice";

/** Free-tier daily allowance for the conversation model, for the rail readout. */
const DAILY_REQUEST_BUDGET = 250;

export function ChatScreen({ apiKey, speaker }: { apiKey: string; speaker: AppSpeaker }) {
  const { messages, thinking, speaking, requests, send, reset } = useConversation(
    apiKey,
    speaker,
  );
  const voice = useVoice();
  const [typed, setTyped] = useState("");

  const listening = voice.status === "listening";

  // One state, derived in one place, so the face and the rails can never disagree about
  // what Vaelen is doing. Order matters: listening wins over everything (you're actively
  // holding the button), then thinking, then speaking.
  const state: FaceState = listening
    ? "listening"
    : thinking
      ? "thinking"
      : speaking
        ? "speaking"
        : "idle";

  // Kept out of React state deliberately — the mic level updates ten times a second and
  // routing it through a re-render would repaint the whole screen mid-sentence.
  const levelValue = useRef(new Animated.Value(0)).current;
  useEffect(() => voice.onLevel((level) => levelValue.setValue(level)), [voice, levelValue]);

  const animation = useFaceAnimation({
    state,
    onLevel: voice.onLevel,
    onWord: speaker.onWord,
    onSpeechEnd: speaker.onSpeechEnd,
  });

  const slot: Slot = useMemo(
    () =>
      messages.length > 0
        ? { kind: "transcript", messages }
        : { kind: "empty", hint: "Hold the button and talk, or type below." },
    [messages],
  );

  const holdStart = async () => {
    // Barge-in: pressing the mic while it's talking cuts it off. An assistant you can't
    // interrupt stops feeling responsive within about two uses.
    await speaker.stop();
    await voice.start();
  };

  const holdEnd = async () => {
    const transcript = await voice.stop();
    if (transcript) await send(transcript, { spoken: true });
  };

  const sendTyped = async () => {
    const text = typed.trim();
    if (!text) return;
    setTyped("");
    // Typed input doesn't speak back — you're looking at the screen, and a reply read
    // aloud in a quiet room is startling rather than helpful.
    await send(text, { spoken: false });
  };

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={styles.header}>
        <Text style={styles.title}>VAELEN</Text>
        <Pressable onPress={reset} hitSlop={12}>
          <Text style={styles.clear}>clear</Text>
        </Pressable>
      </View>

      <View style={styles.stage}>
        <Rail side="left">
          <Readout label="STATE" value={STATE_LABEL[state]} tint={STATE_TINT[state]} />
          <Readout label="MODEL" value={shortModel(DEFAULT_CONFIG.conversation.model)} />
        </Rail>

        <View style={styles.faceSlot}>
          <HoloFace state={state} animation={animation} />
        </View>

        <Rail side="right">
          <LevelMeter level={levelValue} />
          <Readout label="REQS" value={`${requests}/${DAILY_REQUEST_BUDGET}`} />
        </Rail>
      </View>

      {/* What it heard, live, while you're holding the button. */}
      <Text style={styles.partial} numberOfLines={2}>
        {listening ? voice.partial || "listening…" : voice.error ? voice.error : " "}
      </Text>

      <ContextPanel slot={slot} />

      <Pressable
        style={[styles.mic, listening && styles.micActive]}
        onPressIn={() => void holdStart()}
        onPressOut={() => void holdEnd()}
        disabled={thinking}
      >
        <Text style={[styles.micText, listening && styles.micTextActive]}>
          {listening ? "release to send" : "hold to talk"}
        </Text>
      </Pressable>

      <View style={styles.composer}>
        <TextInput
          style={styles.input}
          value={typed}
          onChangeText={setTyped}
          placeholder="…or type"
          placeholderTextColor={theme.textDim}
          onSubmitEditing={() => void sendTyped()}
          returnKeyType="send"
          editable={!thinking}
        />
      </View>
    </KeyboardAvoidingView>
  );
}

const STATE_LABEL: Record<FaceState, string> = {
  idle: "ready",
  listening: "hearing",
  thinking: "thinking",
  speaking: "talking",
};

const STATE_TINT: Record<FaceState, string> = {
  idle: theme.textDim,
  listening: theme.listening,
  thinking: theme.accent,
  speaking: theme.accent,
};

/** "gemini-flash-lite-latest" is too long for a 74pt rail. */
function shortModel(model: string): string {
  return model.replace(/^gemini-/, "").replace(/-latest$/, "");
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.bg },

  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingTop: 54,
    paddingBottom: 4,
  },
  title: { color: theme.text, fontSize: 15, fontWeight: "700", letterSpacing: 3 },
  clear: { color: theme.textDim, fontSize: 13 },

  stage: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 8,
  },
  faceSlot: { flex: 1, alignItems: "center" },

  partial: {
    color: theme.listening,
    fontSize: 13,
    textAlign: "center",
    paddingHorizontal: 24,
    height: 34,
  },

  mic: {
    backgroundColor: theme.surfaceAlt,
    borderColor: theme.border,
    borderWidth: 1,
    marginHorizontal: 16,
    marginTop: 14,
    borderRadius: 40,
    paddingVertical: 18,
    alignItems: "center",
  },
  micActive: { backgroundColor: theme.listening, borderColor: theme.listening },
  micText: { color: theme.text, fontSize: 15, fontWeight: "600", letterSpacing: 0.5 },
  micTextActive: { color: theme.bg },

  composer: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 26 },
  input: {
    backgroundColor: theme.surface,
    borderColor: theme.border,
    borderWidth: 1,
    borderRadius: 12,
    color: theme.text,
    fontSize: 15,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
});
