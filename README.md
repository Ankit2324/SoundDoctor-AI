# SoundDoctor AI — experimental acoustic monitoring

A private static browser-based MVP. No cloud audio transfer or account database. All training feature vectors and metadata remain in browser local storage, with separate datasets for each machine type and real/synthetic audio. Raw audio is not persisted.

## Running
Open dist/index.html or serve dist over localhost/HTTPS (microphone capture requires a secure context). Click Run demo to reproduce a synthetic-only workflow. For real audio, use Model training → My recordings → add at least three known normal and three known abnormal clips → Train model. Evaluate using separate machine recordings.

## ML
16 kHz mono resampling; first 15 seconds only; FFT with Hann window; MFCCs, band energies, RMS, crest factor, spectral centroid/rolloff/flatness/flux, zero crossing and envelope variation. Standardized weighted 5-neighbor classifier and heuristic distance rejection. Leave-one-out evaluation available with at least four examples per class, with uncertain classifications counted as incorrect.

Run `node tests/ml.test.cjs` for the synthetic holdout and input validation tests. The synthetic dataset is generated to test the pipeline, not collected from physical machines. Results do not establish external or real-world validity.

## Limitations
No real-world dataset was downloaded or used. No certified diagnosis, fault component detection, user accounts, server storage or cross-device synchronization. The report is downloadable HTML (the browser can print to PDF). No paid APIs or GPU.
