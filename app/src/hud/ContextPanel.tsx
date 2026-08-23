/**
 * The panel below the face — "whatever it's talking about".
 *
 * Built as a slot system rather than a transcript view, because right now there is nothing
 * structured to show: Vaelen has no tools yet, so it has no calendar, notes or reminders
 * to display. Today the only honest content is the conversation itself.
 *
 * When Tier 2 lands tools, each tool result becomes a card rendered here — a calendar card
 * after a calendar lookup, a note card after a search — and the layout doesn't change. The
 * `Slot` union is the seam that makes that additive: add a variant, add a renderer, and
 * nothing else moves.
 */

import { useEffect, useRef } from "react";
import { FlatList, StyleSheet, Text, View } from "react-native";

import { theme } from "../theme";
import type { Message } from "../useConversation";

/**
 * What the panel can show. Only `transcript` exists today; the rest are the shape Tier 2
 * will fill in.
 */
export type Slot =
  | { kind: "transcript"; messages: Message[] }
  | { kind: "empty"; hint: string };

export function ContextPanel({ slot }: { slot: Slot }) {
  if (slot.kind === "empty") {
    return (
      <View style={styles.panel}>
        <Text style={styles.hint}>{slot.hint}</Text>
      </View>
    );
  }

  return <Transcript messages={slot.messages} />;
}

function Transcript({ messages }: { messages: Message[] }) {
  const listRef = useRef<FlatList<Message>>(null);

  useEffect(() => {
    if (messages.length > 0) listRef.current?.scrollToEnd({ animated: true });
  }, [messages]);

  return (
    <View style={styles.panel}>
      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(m) => m.id}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        renderItem={({ item }) => <Line message={item} />}
      />
    </View>
  );
}

function Line({ message }: { message: Message }) {
  const mine = message.role === "you";
  return (
    <View style={styles.line}>
      <Text style={[styles.who, mine ? styles.whoMine : styles.whoTheirs]}>
        {/* Marking a spoken turn as "heard" is what makes a bad answer diagnosable —
            without it, a misheard word and a bad reply look identical. */}
        {mine ? (message.heardAsSpeech ? "heard" : "you") : "vaelen"}
      </Text>
      <Text
        style={[styles.text, message.error && styles.error]}
        numberOfLines={message.error ? undefined : 4}
      >
        {message.text || "…"}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    flex: 1,
    marginHorizontal: 16,
    backgroundColor: theme.surface,
    borderColor: theme.border,
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
  },
  list: { gap: 12 },
  hint: { color: theme.textDim, fontSize: 14, textAlign: "center", marginTop: 20 },

  line: { gap: 3 },
  who: { fontSize: 9, letterSpacing: 1.3, fontWeight: "700" },
  whoMine: { color: theme.textDim },
  whoTheirs: { color: theme.accent },
  text: { color: theme.text, fontSize: 15, lineHeight: 21 },
  error: { color: theme.danger },
});
