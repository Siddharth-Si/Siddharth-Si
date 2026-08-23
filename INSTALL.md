# Installing Vaelen

**You do not need a computer.** The app is built in the cloud by GitHub and you download
the finished `.apk` straight onto your phone.

No Play Store, no Apple developer account, no Android Studio, nothing to pay for.

---

## Phone only — the normal way

### 1. Start a build

On your phone, in any browser:

1. Go to **github.com/Siddharth-Si/Siddharth-Si**
2. Tap **Actions** (you may need the ☰ menu — GitHub's mobile site tucks it away)
3. Tap **Build Android APK** in the left-hand list
4. Tap **Run workflow** → pick the branch `claude/jarvis-trending-vcvwa0` → **Run workflow**

A build also starts by itself whenever the code changes, so there may already be one
finished and waiting. Check step 2 before starting a new one.

### 2. Wait

**15–25 minutes** for the first build. GitHub is downloading Gradle and compiling the
native Android project from scratch. Later builds are faster because the dependencies are
cached.

You can close the browser. It keeps building.

### 3. Download it

1. Go back to **github.com/Siddharth-Si/Siddharth-Si**
2. Tap **Releases** (right-hand side, or under the ☰ menu)
3. Open **Vaelen — latest Android build**
4. Tap the `.apk` file

### 4. Install it

Android will warn you about installing from an unknown source. That's expected — it means
"this didn't come from the Play Store", which is true.

- Tap **Settings** on the warning
- Turn on **Allow from this source** (for whichever browser you used)
- Go back and tap **Install**

You only have to allow this once.

### 5. First run

1. Open Vaelen
2. It asks for a Gemini API key. Get one free at
   [aistudio.google.com/apikey](https://aistudio.google.com/apikey) — no credit card,
   about a minute. Copy it, paste it in, tap **Save and start**.
3. **Hold the big button** and say something. Release when you're done.
4. Say yes when Android asks for microphone permission.

It should hear you, think, and speak the answer aloud.

The text box at the bottom always works too — handy when you can't talk out loud, and
useful for telling apart "it misheard me" from "it gave a bad answer".

---

## Getting new versions

Same as above: run the workflow, download the new `.apk`, tap install. It installs over
the old version — no uninstall, and your API key stays put.

---

## When it goes wrong

**The build fails (red ✗ in Actions)**
Tap into the run and open the step that failed. Send me the error and I'll fix it. This is
the most likely thing to go wrong right now, because nobody has ever run this build before.

**"App not installed"**
Usually a leftover copy signed differently. Uninstall Vaelen and install again. If the
phone is very low on storage, clear some space first.

**No "Install" button, just a warning**
The "install from unknown sources" permission is per-app, and it's the *browser* that
needs it, not Vaelen. Settings → Apps → your browser → Install unknown apps → allow.

**It hears me but says nothing back**
No text-to-speech voice installed. Settings → Accessibility → **Text-to-speech output** →
install the Google engine's voice data. Worth doing anyway — the high-quality voices are
free and sound noticeably less robotic than the default.

**It doesn't hear me**
Check the mic permission: Settings → Apps → Vaelen → Permissions → Microphone.
Speech recognition also needs a network connection — it uses Google's free recogniser.

**"That model's busy right now"**
The free tier's popular models get oversubscribed and return 503 for a few minutes. Wait a
moment and try again. Not your fault, not a bug.

**"That's today's free quota used up"**
Exactly that. Free tier, daily limit, resets tomorrow.

---

## What it can and can't do yet

**Can:** hear you, think, talk back, and remember the conversation while the app is open.

**Can't yet:** anything *on* your phone — no reminders, no calendar, no messages, no
opening apps. And it forgets everything when you close it. Those are the next tiers.

Right now it's a voice you can have a conversation with.

---

## If you ever do have a computer

Building locally is faster to iterate on — edit a file, save, and the app reloads on the
phone in about a second, instead of waiting 15 minutes for the cloud.

You'd need Node.js, Android Studio (for the SDK), and USB debugging turned on
(Settings → About phone → tap **Build number** seven times → Developer options → **USB
debugging**). Then:

```bash
git clone https://github.com/Siddharth-Si/Siddharth-Si.git vaelen
cd vaelen && git checkout claude/jarvis-trending-vcvwa0
npm install
npm run android     # builds and installs over USB
npm start           # afterwards: live reload
```

Entirely optional. The cloud build produces the same app.
