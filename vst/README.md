# EchoForge Delay (VST3, Windows x64)

A feature-packed stereo delay built with JUCE 8.

## Features
- Free time (1 ms – 4 s) **or** tempo sync to host BPM (1/32 … 1/1, straight / triplet / dotted), independent L and R
- Ping-pong mode and adjustable cross-feedback
- Feedback up to 100 % + **Freeze** (infinite hold, input muted)
- Low-cut and high-cut filters inside the feedback loop
- Tape-style drive / saturation in the loop
- Wow + flutter modulation (rate + depth)
- Diffusion (allpass smear) for washy, reverb-like repeats
- Ducking (repeats get out of the way of the dry signal)
- Stereo width, equal-power dry/wet mix, output gain
- Smoothed time changes (tape-style pitch glide, no clicks)

## Build without installing anything (GitHub Actions)
1. Create a new GitHub repository and upload the *contents* of this folder (so `CMakeLists.txt` is at the repo root and `.github/workflows/build.yml` is included).
2. Open the **Actions** tab, run **Build EchoForge VST3 (Windows)** (it also runs on every push).
3. When it finishes, download the artifact `EchoForge-Delay-VST3-win64`. Inside is `EchoForge Delay.vst3`.

## Build locally
Requirements: Visual Studio 2022 (Desktop development with C++), CMake 3.22+, Git.

```
cmake -B build -G "Visual Studio 17 2022" -A x64
cmake --build build --config Release
```
Output: `build\EchoForge_artefacts\Release\VST3\EchoForge Delay.vst3`

## Install in SONAR
1. Copy `EchoForge Delay.vst3` (a folder bundle) to `C:\Program Files\Common Files\VST3\`
2. In SONAR: **Edit > Preferences > Audio > Plug-ins > VST Settings**, make sure that path is in the scan paths, then click **Scan**.
3. Insert it as an audio FX on a track or bus.
