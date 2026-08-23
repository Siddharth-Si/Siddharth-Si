/**
 * First launch: get an API key.
 *
 * The key is typed in here rather than baked into the build, so it lands in the Android
 * Keystore instead of inside the APK. Slightly more friction once; the alternative ships
 * a credential to anyone who unzips the app.
 */

import { useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { theme } from "../theme";

const KEY_URL = "https://aistudio.google.com/apikey";

export function SetupScreen({ onSave }: { onSave: (key: string) => Promise<void> }) {
  const [key, setKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    const trimmed = key.trim();
    if (!trimmed) {
      setError("Paste a key first.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(trimmed);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSaving(false);
    }
  };

  return (
    <View style={styles.root}>
      <Text style={styles.title}>Vaelen</Text>
      <Text style={styles.subtitle}>
        Talking and listening are free and handled by your phone. The thinking needs a key.
      </Text>

      <Pressable onPress={() => void Linking.openURL(KEY_URL)}>
        <Text style={styles.link}>Get a free Gemini key →</Text>
      </Pressable>
      <Text style={styles.hint}>No credit card. Takes about a minute.</Text>

      <TextInput
        style={styles.input}
        value={key}
        onChangeText={setKey}
        placeholder="Paste your API key"
        placeholderTextColor={theme.textDim}
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry
        editable={!saving}
      />

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Pressable
        style={[styles.button, saving && styles.buttonDisabled]}
        onPress={() => void save()}
        disabled={saving}
      >
        {saving ? (
          <ActivityIndicator color={theme.bg} />
        ) : (
          <Text style={styles.buttonText}>Save and start</Text>
        )}
      </Pressable>

      <Text style={styles.footnote}>
        Stored in your phone&apos;s keystore, never in the app itself. Note that on
        Google&apos;s free tier, what you send may be used to improve their products.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.bg, padding: 24, justifyContent: "center" },
  title: { color: theme.text, fontSize: 34, fontWeight: "700", marginBottom: 8 },
  subtitle: { color: theme.textDim, fontSize: 15, lineHeight: 22, marginBottom: 28 },
  link: { color: theme.accent, fontSize: 16, fontWeight: "600" },
  hint: { color: theme.textDim, fontSize: 13, marginTop: 4, marginBottom: 24 },
  input: {
    backgroundColor: theme.surface,
    borderColor: theme.border,
    borderWidth: 1,
    borderRadius: 12,
    color: theme.text,
    fontSize: 15,
    padding: 14,
  },
  error: { color: theme.danger, fontSize: 14, marginTop: 12 },
  button: {
    backgroundColor: theme.accent,
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: "center",
    marginTop: 20,
  },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { color: theme.bg, fontSize: 16, fontWeight: "700" },
  footnote: { color: theme.textDim, fontSize: 12, lineHeight: 18, marginTop: 24 },
});
