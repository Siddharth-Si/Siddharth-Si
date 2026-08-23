/**
 * The main screen: a transcript, a hold-to-talk button, and a text box.
 *
 * The text box stays forever. It is how every future change gets debugged without talking
 * to a phone, and it is the graceful fallback whenever the recogniser misbehaves or you're
 * somewhere you can't speak out loud.
 */

import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { theme } from "../theme";
import type { AppSpeaker } from "../speaker";
import { useConversation, type Message } from "../useConversation";
import { useVoice } from "../useVoice";

export function ChatScreen({ apiKey, speaker }: { apiKey: string; speaker: AppSpeaker }) {
  const { messages, thinking, send, reset } = useConversation(apiKey, speaker);
  const voice = useVoice();
  const [typed, setTyped] = useState("");
  const listRef = useRef<FlatList<Message>>(null);

  useEffect(() => {
    if (messages.length > 0) listRef.current?.scrollToEnd({ animated: true });
  }, [messages]);

  const holdStart = async () => {
    // Barge-in. Pressing the mic while it's talking cuts it off — an assistant you can't
    // interrupt feels broken within about two uses.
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
    // Typed input doesn't speak back by default — you're looking at the screen, and
    // having it read aloud in a quiet room is startling rather than helpful.
    await send(text, { spoken: false });
  };

  const listening = voice.status === "listening";

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={styles.header}>
        <Text style={styles.title}>Vaelen</Text>
        <Pressable onPress={reset} hitSlop={12}>
          <Text style={styles.reset}>Clear</Text>
        </Pressable>
      </View>

      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(m) => m.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => <Bubble message={item} thinking={thinking} />}
        ListEmptyComponent={
          <Text style={styles.empty}>
            Hold the button and talk, or type below.
          </Text>
        }
      />

      {voice.error ? <Text style={styles.error}>{voice.error}</Text> : null}

      {listening ? (
        <Text style={styles.partial} numberOfLines={2}>
          {voice.partial || "Listening…"}
        </Text>
      ) : null}

      <Pressable
        style={[styles.mic, listening && styles.micActive]}
        onPressIn={() => void holdStart()}
        onPressOut={() => void holdEnd()}
        disabled={thinking}
      >
        <Text style={[styles.micText, listening && styles.micTextActive]}>
          {listening ? "Listening — release to send" : "Hold to talk"}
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
        {thinking ? <ActivityIndicator color={theme.accent} /> : null}
      </View>
    </KeyboardAvoidingView>
  );
}

function Bubble({ message, thinking }: { message: Message; thinking: boolean }) {
  const mine = message.role === "you";
  const empty = !message.text && !mine;

  return (
    <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs]}>
      {message.heardAsSpeech ? (
        // Showing what it *heard* is the difference between "it gave a mad answer" and
        // "it misheard 'Meera' as 'mirror'". Without this, ears and brain are
        // indistinguishable when something goes wrong.
        <Text style={styles.heard}>heard</Text>
      ) : null}
      <Text style={[styles.bubbleText, message.error && styles.bubbleError]}>
        {empty && thinking ? "…" : message.text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.bg },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingTop: 56,
    paddingBottom: 12,
  },
  title: { color: theme.text, fontSize: 20, fontWeight: "700" },
  reset: { color: theme.textDim, fontSize: 14 },
  list: { paddingHorizontal: 16, paddingBottom: 12, gap: 10 },
  empty: { color: theme.textDim, textAlign: "center", marginTop: 64, fontSize: 15 },
  bubble: { borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10, maxWidth: "88%" },
  bubbleMine: { backgroundColor: theme.accentDim, alignSelf: "flex-end" },
  bubbleTheirs: { backgroundColor: theme.surface, alignSelf: "flex-start" },
  bubbleText: { color: theme.text, fontSize: 16, lineHeight: 23 },
  bubbleError: { color: theme.danger },
  heard: { color: theme.textDim, fontSize: 10, textTransform: "uppercase", marginBottom: 3 },
  error: { color: theme.danger, fontSize: 13, paddingHorizontal: 20, paddingBottom: 8 },
  partial: { color: theme.listening, fontSize: 14, paddingHorizontal: 20, paddingBottom: 8 },
  mic: {
    backgroundColor: theme.surfaceAlt,
    borderColor: theme.border,
    borderWidth: 1,
    marginHorizontal: 16,
    borderRadius: 40,
    paddingVertical: 20,
    alignItems: "center",
  },
  micActive: { backgroundColor: theme.listening, borderColor: theme.listening },
  micText: { color: theme.text, fontSize: 16, fontWeight: "600" },
  micTextActive: { color: theme.bg },
  composer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 28,
  },
  input: {
    flex: 1,
    backgroundColor: theme.surface,
    borderColor: theme.border,
    borderWidth: 1,
    borderRadius: 12,
    color: theme.text,
    fontSize: 15,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
});
