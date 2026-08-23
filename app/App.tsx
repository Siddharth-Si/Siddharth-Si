import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { StatusBar } from "expo-status-bar";

import { loadGeminiKey, loadVoiceId, saveGeminiKey } from "./src/keyStore";
import { createSpeaker } from "./src/speaker";
import { ChatScreen } from "./src/screens/ChatScreen";
import { SetupScreen } from "./src/screens/SetupScreen";
import { theme } from "./src/theme";

export default function App() {
  const [apiKey, setApiKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // One speaker for the app's lifetime — a new one per render would lose track of what
  // is currently queued, and barge-in would stop the wrong utterances.
  const speaker = useMemo(() => createSpeaker(), []);

  useEffect(() => {
    void (async () => {
      try {
        const [key, voiceId] = await Promise.all([loadGeminiKey(), loadVoiceId()]);
        if (voiceId) speaker.setVoice(voiceId);
        setApiKey(key);
      } finally {
        setLoading(false);
      }
    })();
  }, [speaker]);

  const save = useCallback(async (key: string) => {
    await saveGeminiKey(key);
    setApiKey(key);
  }, []);

  if (loading) {
    return (
      <View style={styles.loading}>
        <StatusBar style="light" />
        <ActivityIndicator color={theme.accent} />
      </View>
    );
  }

  return (
    <>
      <StatusBar style="light" />
      {apiKey ? (
        <ChatScreen apiKey={apiKey} speaker={speaker} />
      ) : (
        <SetupScreen onSave={save} />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, backgroundColor: theme.bg, alignItems: "center", justifyContent: "center" },
});
