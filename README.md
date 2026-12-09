# Gyanova — Smart Study Studio

A fresh Android-ready student study app with a redesigned dashboard and local-first study tools.

## Features in this source
- New Gyanova branding and responsive dark violet/teal interface
- Hindi/Hinglish, English (India), and Assamese voice-language choices
- Ask & Listen: answers from the user's saved notes, plus optional Gemini API mode
- Native Android speech recognition and text-to-speech plugin integration
- Smart Notes: create, search, edit, delete, export and import notes
- Scan & Import: camera/gallery image OCR (English + Hindi), text files and PDF text extraction with OCR fallback
- Exam Practice: user-created flashcards and MCQ questions, with answer checking
- Study Planner: daily goals with completion tracking
- Local IndexedDB notes and localStorage for study cards, quizzes and goals

## Build from an Android phone using GitHub Actions
1. Create a NEW public or private GitHub repository named `Gyanova-Study-App`.
2. Upload the contents of this ZIP into the repository root (not the ZIP file itself). Include the hidden `.github/workflows` folder. If the mobile upload page cannot upload folders, create `.github/workflows/build-android.yml` in GitHub and paste the workflow from this project, then upload the remaining files into the root.
3. Open the repository's **Actions** tab.
4. Choose **Build Gyanova Android APK** and tap **Run workflow**.
5. Wait for the run to finish. Green means the cloud build completed. Open the run and download **Gyanova-Android-APK** under Artifacts.
6. Extract the artifact ZIP on Android, tap the APK, and allow installation from that browser/file manager when Android asks.

## Important limitations
- The default answer mode searches the user's own saved notes; it is not a free unlimited online AI. Gemini mode requires the user's own API key and is subject to Google's model availability, quota and terms.
- OCR and PDF.js are loaded from public CDNs; first use requires internet access.
- Speech recognition and text-to-speech depend on Android permissions, installed speech services, language packs and plugin compatibility.
- The debug APK is for testing/sharing directly. A public Play Store release needs a properly signed release build and Play Console setup.

## Package identity
- Android application ID: `com.gyanova.study`
- App label: `Gyanova`
- This is a new app identity; it installs separately from the old SAKSHAM app.

## Verification status
Static source checks are performed before delivery. A successful GitHub Actions run is required to confirm dependency installation and APK compilation. Microphone, TTS, camera, OCR and PDF must still be tested on a physical Android phone; no source-only check can guarantee real-device behavior.
