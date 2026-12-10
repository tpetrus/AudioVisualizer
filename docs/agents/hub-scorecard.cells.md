# Scorecard

Targets version 14, revision 2fc788f, created 2026-12-10T21:24:06.824Z.

Pre-hub is the same metric with the gate fed the pre-hub input; where it is blank the rhythm DSP is unchanged since the commit before the hub merge, so the pre-hub value equals the value shown.

Applicable cells 1765: 1177 passing, 448 failing, 140 unavailable. Blocking failures: 185.

## ac9

| Metric | Track | Class | Value | Floor | Stretch | Pre-hub | Status |
|---|---|---|---|---|---|---|---|
| ac9.dottedChangeCounted | scenario:dotted-100-150 | synthetic | 1 | 1 | - | - | pass |
| ac9.dottedPassageQuiet | scenario:dotted-passage | synthetic | 0 | 0 | - | - | pass |

## bass

The legacy bass pipelines against the .bass.json labels; genre:<genre>:<split> rows are the mean of that split.

| Metric | Track | Pipeline | Class | Value | Floor | Status |
|---|---|---|---|---|---|---|
| bass.bassLeakPerBeat | bass-dnb-heldout-loud.wav | bass:hubBassline | synthetic | 0.108 | 0.100 | fail |
| bass.bassLeakPerBeat | bass-dnb-heldout-loud.wav | bass:legacyNormalized.bassline | synthetic | 0.036 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-dnb-heldout-loud.wav | bass:tracker.bassline | synthetic | 0.045 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-dnb-heldout-short.wav | bass:hubBassline | synthetic | 0.082 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-dnb-heldout-short.wav | bass:legacyNormalized.bassline | synthetic | 0.055 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-dnb-heldout-short.wav | bass:tracker.bassline | synthetic | 0.041 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-dnb-heldout.wav | bass:hubBassline | synthetic | 0.099 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-dnb-heldout.wav | bass:legacyNormalized.bassline | synthetic | 0.045 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-dnb-heldout.wav | bass:tracker.bassline | synthetic | 0.054 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-dnb-tuning-loud.wav | bass:hubBassline | synthetic | 0.066 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-dnb-tuning-loud.wav | bass:legacyNormalized.bassline | synthetic | 0.025 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-dnb-tuning-loud.wav | bass:tracker.bassline | synthetic | 0.033 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-dnb-tuning.wav | bass:hubBassline | synthetic | 0.115 | 0.100 | fail |
| bass.bassLeakPerBeat | bass-dnb-tuning.wav | bass:legacyNormalized.bassline | synthetic | 0.025 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-dnb-tuning.wav | bass:tracker.bassline | synthetic | 0.033 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-dubstep-heldout-loud.wav | bass:hubBassline | synthetic | 0.073 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-dubstep-heldout-loud.wav | bass:legacyNormalized.bassline | synthetic | 0.049 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-dubstep-heldout-loud.wav | bass:tracker.bassline | synthetic | 0.097 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-dubstep-heldout-short.wav | bass:hubBassline | synthetic | 0.131 | 0.100 | fail |
| bass.bassLeakPerBeat | bass-dubstep-heldout-short.wav | bass:legacyNormalized.bassline | synthetic | 0.105 | 0.100 | fail |
| bass.bassLeakPerBeat | bass-dubstep-heldout-short.wav | bass:tracker.bassline | synthetic | 0.105 | 0.100 | fail |
| bass.bassLeakPerBeat | bass-dubstep-heldout.wav | bass:hubBassline | synthetic | 0.085 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-dubstep-heldout.wav | bass:legacyNormalized.bassline | synthetic | 0.073 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-dubstep-heldout.wav | bass:tracker.bassline | synthetic | 0.097 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-dubstep-tuning-loud.wav | bass:hubBassline | synthetic | 0.135 | 0.100 | fail |
| bass.bassLeakPerBeat | bass-dubstep-tuning-loud.wav | bass:legacyNormalized.bassline | synthetic | 0.013 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-dubstep-tuning-loud.wav | bass:tracker.bassline | synthetic | 0.067 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-dubstep-tuning.wav | bass:hubBassline | synthetic | 0.148 | 0.100 | fail |
| bass.bassLeakPerBeat | bass-dubstep-tuning.wav | bass:legacyNormalized.bassline | synthetic | 0.067 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-dubstep-tuning.wav | bass:tracker.bassline | synthetic | 0.081 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-house-heldout-loud.wav | bass:hubBassline | synthetic | 0.146 | 0.100 | fail |
| bass.bassLeakPerBeat | bass-house-heldout-loud.wav | bass:legacyNormalized.bassline | synthetic | 0.027 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-house-heldout-loud.wav | bass:tracker.bassline | synthetic | 0.055 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-house-heldout-short.wav | bass:hubBassline | synthetic | 0.155 | 0.100 | fail |
| bass.bassLeakPerBeat | bass-house-heldout-short.wav | bass:legacyNormalized.bassline | synthetic | 0.058 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-house-heldout-short.wav | bass:tracker.bassline | synthetic | 0.077 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-house-heldout.wav | bass:hubBassline | synthetic | 0.183 | 0.100 | fail |
| bass.bassLeakPerBeat | bass-house-heldout.wav | bass:legacyNormalized.bassline | synthetic | 0.027 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-house-heldout.wav | bass:tracker.bassline | synthetic | 0.055 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-house-tuning-loud.wav | bass:hubBassline | synthetic | 0.101 | 0.100 | fail |
| bass.bassLeakPerBeat | bass-house-tuning-loud.wav | bass:legacyNormalized.bassline | synthetic | 0.020 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-house-tuning-loud.wav | bass:tracker.bassline | synthetic | 0.081 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-house-tuning.wav | bass:hubBassline | synthetic | 0.121 | 0.100 | fail |
| bass.bassLeakPerBeat | bass-house-tuning.wav | bass:legacyNormalized.bassline | synthetic | 0.030 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-house-tuning.wav | bass:tracker.bassline | synthetic | 0.051 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-trap-heldout-loud.wav | bass:hubBassline | synthetic | 0.082 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-trap-heldout-loud.wav | bass:legacyNormalized.bassline | synthetic | 0.062 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-trap-heldout-loud.wav | bass:tracker.bassline | synthetic | 0.124 | 0.100 | fail |
| bass.bassLeakPerBeat | bass-trap-heldout-short.wav | bass:hubBassline | synthetic | 0.193 | 0.100 | fail |
| bass.bassLeakPerBeat | bass-trap-heldout-short.wav | bass:legacyNormalized.bassline | synthetic | 0.096 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-trap-heldout-short.wav | bass:tracker.bassline | synthetic | 0.096 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-trap-heldout.wav | bass:hubBassline | synthetic | 0.226 | 0.100 | fail |
| bass.bassLeakPerBeat | bass-trap-heldout.wav | bass:legacyNormalized.bassline | synthetic | 0.062 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-trap-heldout.wav | bass:tracker.bassline | synthetic | 0.082 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-trap-tuning-loud.wav | bass:hubBassline | synthetic | 0.092 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-trap-tuning-loud.wav | bass:legacyNormalized.bassline | synthetic | 0.046 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-trap-tuning-loud.wav | bass:tracker.bassline | synthetic | 0.092 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-trap-tuning.wav | bass:hubBassline | synthetic | 0.138 | 0.100 | fail |
| bass.bassLeakPerBeat | bass-trap-tuning.wav | bass:legacyNormalized.bassline | synthetic | 0.061 | 0.100 | pass |
| bass.bassLeakPerBeat | bass-trap-tuning.wav | bass:tracker.bassline | synthetic | 0.092 | 0.100 | pass |
| bass.bassLeakPerBeat | fredagain1.wav | bass:hubBassline | tapped | 0.371 | 0.100 | fail (report-only) |
| bass.bassLeakPerBeat | fredagain1.wav | bass:legacyNormalized.bassline | tapped | 0.029 | 0.100 | pass (report-only) |
| bass.bassLeakPerBeat | fredagain1.wav | bass:tracker.bassline | tapped | 0.029 | 0.100 | pass (report-only) |
| bass.bassLeakPerBeat | fredagain2.wav | bass:hubBassline | tapped | 0.168 | 0.100 | fail (report-only) |
| bass.bassLeakPerBeat | fredagain2.wav | bass:legacyNormalized.bassline | tapped | 0.012 | 0.100 | pass (report-only) |
| bass.bassLeakPerBeat | fredagain2.wav | bass:tracker.bassline | tapped | 0.025 | 0.100 | pass (report-only) |
| bass.bassLeakPerBeat | genre:drum-and-bass:heldout | bass:hubBassline | synthetic | 0.097 | 0.100 | pass (report-only) |
| bass.bassLeakPerBeat | genre:drum-and-bass:heldout | bass:legacyNormalized.bassline | synthetic | 0.045 | 0.100 | pass (report-only) |
| bass.bassLeakPerBeat | genre:drum-and-bass:heldout | bass:tracker.bassline | synthetic | 0.047 | 0.100 | pass (report-only) |
| bass.bassLeakPerBeat | genre:drum-and-bass:real | bass:hubBassline | tapped | - | 0.100 | unavailable (report-only) |
| bass.bassLeakPerBeat | genre:drum-and-bass:real | bass:legacyNormalized.bassline | tapped | - | 0.100 | unavailable (report-only) |
| bass.bassLeakPerBeat | genre:drum-and-bass:real | bass:tracker.bassline | tapped | - | 0.100 | unavailable (report-only) |
| bass.bassLeakPerBeat | genre:drum-and-bass:tuning | bass:hubBassline | synthetic | 0.090 | 0.100 | pass (report-only) |
| bass.bassLeakPerBeat | genre:drum-and-bass:tuning | bass:legacyNormalized.bassline | synthetic | 0.025 | 0.100 | pass (report-only) |
| bass.bassLeakPerBeat | genre:drum-and-bass:tuning | bass:tracker.bassline | synthetic | 0.033 | 0.100 | pass (report-only) |
| bass.bassLeakPerBeat | genre:dubstep-bass:heldout | bass:hubBassline | synthetic | 0.096 | 0.100 | pass (report-only) |
| bass.bassLeakPerBeat | genre:dubstep-bass:heldout | bass:legacyNormalized.bassline | synthetic | 0.076 | 0.100 | pass (report-only) |
| bass.bassLeakPerBeat | genre:dubstep-bass:heldout | bass:tracker.bassline | synthetic | 0.100 | 0.100 | pass (report-only) |
| bass.bassLeakPerBeat | genre:dubstep-bass:real | bass:hubBassline | tapped | - | 0.100 | unavailable (report-only) |
| bass.bassLeakPerBeat | genre:dubstep-bass:real | bass:legacyNormalized.bassline | tapped | - | 0.100 | unavailable (report-only) |
| bass.bassLeakPerBeat | genre:dubstep-bass:real | bass:tracker.bassline | tapped | - | 0.100 | unavailable (report-only) |
| bass.bassLeakPerBeat | genre:dubstep-bass:tuning | bass:hubBassline | synthetic | 0.142 | 0.100 | fail (report-only) |
| bass.bassLeakPerBeat | genre:dubstep-bass:tuning | bass:legacyNormalized.bassline | synthetic | 0.040 | 0.100 | pass (report-only) |
| bass.bassLeakPerBeat | genre:dubstep-bass:tuning | bass:tracker.bassline | synthetic | 0.074 | 0.100 | pass (report-only) |
| bass.bassLeakPerBeat | genre:hiphop-trap:heldout | bass:hubBassline | synthetic | 0.167 | 0.100 | fail (report-only) |
| bass.bassLeakPerBeat | genre:hiphop-trap:heldout | bass:legacyNormalized.bassline | synthetic | 0.073 | 0.100 | pass (report-only) |
| bass.bassLeakPerBeat | genre:hiphop-trap:heldout | bass:tracker.bassline | synthetic | 0.101 | 0.100 | fail (report-only) |
| bass.bassLeakPerBeat | genre:hiphop-trap:real | bass:hubBassline | tapped | - | 0.100 | unavailable (report-only) |
| bass.bassLeakPerBeat | genre:hiphop-trap:real | bass:legacyNormalized.bassline | tapped | - | 0.100 | unavailable (report-only) |
| bass.bassLeakPerBeat | genre:hiphop-trap:real | bass:tracker.bassline | tapped | - | 0.100 | unavailable (report-only) |
| bass.bassLeakPerBeat | genre:hiphop-trap:tuning | bass:hubBassline | synthetic | 0.115 | 0.100 | fail (report-only) |
| bass.bassLeakPerBeat | genre:hiphop-trap:tuning | bass:legacyNormalized.bassline | synthetic | 0.054 | 0.100 | pass (report-only) |
| bass.bassLeakPerBeat | genre:hiphop-trap:tuning | bass:tracker.bassline | synthetic | 0.092 | 0.100 | pass (report-only) |
| bass.bassLeakPerBeat | genre:house-techno:heldout | bass:hubBassline | synthetic | 0.161 | 0.100 | fail (report-only) |
| bass.bassLeakPerBeat | genre:house-techno:heldout | bass:legacyNormalized.bassline | synthetic | 0.038 | 0.100 | pass (report-only) |
| bass.bassLeakPerBeat | genre:house-techno:heldout | bass:tracker.bassline | synthetic | 0.062 | 0.100 | pass (report-only) |
| bass.bassLeakPerBeat | genre:house-techno:real | bass:hubBassline | tapped | 0.270 | 0.100 | fail (report-only) |
| bass.bassLeakPerBeat | genre:house-techno:real | bass:legacyNormalized.bassline | tapped | 0.021 | 0.100 | pass (report-only) |
| bass.bassLeakPerBeat | genre:house-techno:real | bass:tracker.bassline | tapped | 0.027 | 0.100 | pass (report-only) |
| bass.bassLeakPerBeat | genre:house-techno:tuning | bass:hubBassline | synthetic | 0.111 | 0.100 | fail (report-only) |
| bass.bassLeakPerBeat | genre:house-techno:tuning | bass:legacyNormalized.bassline | synthetic | 0.025 | 0.100 | pass (report-only) |
| bass.bassLeakPerBeat | genre:house-techno:tuning | bass:tracker.bassline | synthetic | 0.066 | 0.100 | pass (report-only) |
| bass.envCorr | bass-dnb-heldout-loud.wav | bass:hubBassline | synthetic | -0.153 | 0.800 | fail (report-only) |
| bass.envCorr | bass-dnb-heldout-loud.wav | bass:legacyNormalized.bassline | synthetic | 0.089 | 0.800 | fail (report-only) |
| bass.envCorr | bass-dnb-heldout-loud.wav | bass:tracker.bassline | synthetic | 0.780 | 0.800 | fail (report-only) |
| bass.envCorr | bass-dnb-heldout-short.wav | bass:hubBassline | synthetic | -0.033 | 0.800 | fail (report-only) |
| bass.envCorr | bass-dnb-heldout-short.wav | bass:legacyNormalized.bassline | synthetic | 0.309 | 0.800 | fail (report-only) |
| bass.envCorr | bass-dnb-heldout-short.wav | bass:tracker.bassline | synthetic | 0.816 | 0.800 | pass (report-only) |
| bass.envCorr | bass-dnb-heldout.wav | bass:hubBassline | synthetic | -0.167 | 0.800 | fail (report-only) |
| bass.envCorr | bass-dnb-heldout.wav | bass:legacyNormalized.bassline | synthetic | 0.101 | 0.800 | fail (report-only) |
| bass.envCorr | bass-dnb-heldout.wav | bass:tracker.bassline | synthetic | 0.798 | 0.800 | fail (report-only) |
| bass.envCorr | bass-dnb-tuning-loud.wav | bass:hubBassline | synthetic | -0.148 | 0.800 | fail (report-only) |
| bass.envCorr | bass-dnb-tuning-loud.wav | bass:legacyNormalized.bassline | synthetic | 0.151 | 0.800 | fail (report-only) |
| bass.envCorr | bass-dnb-tuning-loud.wav | bass:tracker.bassline | synthetic | 0.761 | 0.800 | fail (report-only) |
| bass.envCorr | bass-dnb-tuning.wav | bass:hubBassline | synthetic | -0.149 | 0.800 | fail (report-only) |
| bass.envCorr | bass-dnb-tuning.wav | bass:legacyNormalized.bassline | synthetic | 0.166 | 0.800 | fail (report-only) |
| bass.envCorr | bass-dnb-tuning.wav | bass:tracker.bassline | synthetic | 0.758 | 0.800 | fail (report-only) |
| bass.envCorr | bass-dubstep-heldout-loud.wav | bass:hubBassline | synthetic | -0.137 | 0.800 | fail (report-only) |
| bass.envCorr | bass-dubstep-heldout-loud.wav | bass:legacyNormalized.bassline | synthetic | 0.339 | 0.800 | fail (report-only) |
| bass.envCorr | bass-dubstep-heldout-loud.wav | bass:tracker.bassline | synthetic | 0.816 | 0.800 | pass (report-only) |
| bass.envCorr | bass-dubstep-heldout-short.wav | bass:hubBassline | synthetic | -0.066 | 0.800 | fail (report-only) |
| bass.envCorr | bass-dubstep-heldout-short.wav | bass:legacyNormalized.bassline | synthetic | 0.438 | 0.800 | fail (report-only) |
| bass.envCorr | bass-dubstep-heldout-short.wav | bass:tracker.bassline | synthetic | 0.809 | 0.800 | pass (report-only) |
| bass.envCorr | bass-dubstep-heldout.wav | bass:hubBassline | synthetic | -0.152 | 0.800 | fail (report-only) |
| bass.envCorr | bass-dubstep-heldout.wav | bass:legacyNormalized.bassline | synthetic | 0.297 | 0.800 | fail (report-only) |
| bass.envCorr | bass-dubstep-heldout.wav | bass:tracker.bassline | synthetic | 0.829 | 0.800 | pass (report-only) |
| bass.envCorr | bass-dubstep-tuning-loud.wav | bass:hubBassline | synthetic | -0.174 | 0.800 | fail (report-only) |
| bass.envCorr | bass-dubstep-tuning-loud.wav | bass:legacyNormalized.bassline | synthetic | 0.339 | 0.800 | fail (report-only) |
| bass.envCorr | bass-dubstep-tuning-loud.wav | bass:tracker.bassline | synthetic | 0.812 | 0.800 | pass (report-only) |
| bass.envCorr | bass-dubstep-tuning.wav | bass:hubBassline | synthetic | -0.173 | 0.800 | fail (report-only) |
| bass.envCorr | bass-dubstep-tuning.wav | bass:legacyNormalized.bassline | synthetic | 0.321 | 0.800 | fail (report-only) |
| bass.envCorr | bass-dubstep-tuning.wav | bass:tracker.bassline | synthetic | 0.821 | 0.800 | pass (report-only) |
| bass.envCorr | bass-house-heldout-loud.wav | bass:hubBassline | synthetic | -0.103 | 0.800 | fail (report-only) |
| bass.envCorr | bass-house-heldout-loud.wav | bass:legacyNormalized.bassline | synthetic | 0.147 | 0.800 | fail (report-only) |
| bass.envCorr | bass-house-heldout-loud.wav | bass:tracker.bassline | synthetic | 0.613 | 0.800 | fail (report-only) |
| bass.envCorr | bass-house-heldout-short.wav | bass:hubBassline | synthetic | -0.093 | 0.800 | fail (report-only) |
| bass.envCorr | bass-house-heldout-short.wav | bass:legacyNormalized.bassline | synthetic | 0.246 | 0.800 | fail (report-only) |
| bass.envCorr | bass-house-heldout-short.wav | bass:tracker.bassline | synthetic | 0.623 | 0.800 | fail (report-only) |
| bass.envCorr | bass-house-heldout.wav | bass:hubBassline | synthetic | -0.117 | 0.800 | fail (report-only) |
| bass.envCorr | bass-house-heldout.wav | bass:legacyNormalized.bassline | synthetic | 0.131 | 0.800 | fail (report-only) |
| bass.envCorr | bass-house-heldout.wav | bass:tracker.bassline | synthetic | 0.627 | 0.800 | fail (report-only) |
| bass.envCorr | bass-house-tuning-loud.wav | bass:hubBassline | synthetic | -0.117 | 0.800 | fail (report-only) |
| bass.envCorr | bass-house-tuning-loud.wav | bass:legacyNormalized.bassline | synthetic | 0.215 | 0.800 | fail (report-only) |
| bass.envCorr | bass-house-tuning-loud.wav | bass:tracker.bassline | synthetic | 0.583 | 0.800 | fail (report-only) |
| bass.envCorr | bass-house-tuning.wav | bass:hubBassline | synthetic | -0.117 | 0.800 | fail (report-only) |
| bass.envCorr | bass-house-tuning.wav | bass:legacyNormalized.bassline | synthetic | 0.198 | 0.800 | fail (report-only) |
| bass.envCorr | bass-house-tuning.wav | bass:tracker.bassline | synthetic | 0.593 | 0.800 | fail (report-only) |
| bass.envCorr | bass-trap-heldout-loud.wav | bass:hubBassline | synthetic | -0.131 | 0.800 | fail (report-only) |
| bass.envCorr | bass-trap-heldout-loud.wav | bass:legacyNormalized.bassline | synthetic | 0.278 | 0.800 | fail (report-only) |
| bass.envCorr | bass-trap-heldout-loud.wav | bass:tracker.bassline | synthetic | 0.714 | 0.800 | fail (report-only) |
| bass.envCorr | bass-trap-heldout-short.wav | bass:hubBassline | synthetic | -0.097 | 0.800 | fail (report-only) |
| bass.envCorr | bass-trap-heldout-short.wav | bass:legacyNormalized.bassline | synthetic | 0.516 | 0.800 | fail (report-only) |
| bass.envCorr | bass-trap-heldout-short.wav | bass:tracker.bassline | synthetic | 0.774 | 0.800 | fail (report-only) |
| bass.envCorr | bass-trap-heldout.wav | bass:hubBassline | synthetic | -0.160 | 0.800 | fail (report-only) |
| bass.envCorr | bass-trap-heldout.wav | bass:legacyNormalized.bassline | synthetic | 0.275 | 0.800 | fail (report-only) |
| bass.envCorr | bass-trap-heldout.wav | bass:tracker.bassline | synthetic | 0.844 | 0.800 | pass (report-only) |
| bass.envCorr | bass-trap-tuning-loud.wav | bass:hubBassline | synthetic | -0.241 | 0.800 | fail (report-only) |
| bass.envCorr | bass-trap-tuning-loud.wav | bass:legacyNormalized.bassline | synthetic | 0.282 | 0.800 | fail (report-only) |
| bass.envCorr | bass-trap-tuning-loud.wav | bass:tracker.bassline | synthetic | 0.764 | 0.800 | fail (report-only) |
| bass.envCorr | bass-trap-tuning.wav | bass:hubBassline | synthetic | -0.256 | 0.800 | fail (report-only) |
| bass.envCorr | bass-trap-tuning.wav | bass:legacyNormalized.bassline | synthetic | 0.268 | 0.800 | fail (report-only) |
| bass.envCorr | bass-trap-tuning.wav | bass:tracker.bassline | synthetic | 0.802 | 0.800 | pass (report-only) |
| bass.envCorr | fredagain1.wav | bass:hubBassline | tapped | - | 0.800 | n/a |
| bass.envCorr | fredagain1.wav | bass:legacyNormalized.bassline | tapped | - | 0.800 | n/a |
| bass.envCorr | fredagain1.wav | bass:tracker.bassline | tapped | - | 0.800 | n/a |
| bass.envCorr | fredagain2.wav | bass:hubBassline | tapped | - | 0.800 | n/a |
| bass.envCorr | fredagain2.wav | bass:legacyNormalized.bassline | tapped | - | 0.800 | n/a |
| bass.envCorr | fredagain2.wav | bass:tracker.bassline | tapped | - | 0.800 | n/a |
| bass.envCorr | genre:drum-and-bass:heldout | bass:hubBassline | synthetic | -0.117 | 0.800 | fail (report-only) |
| bass.envCorr | genre:drum-and-bass:heldout | bass:legacyNormalized.bassline | synthetic | 0.166 | 0.800 | fail (report-only) |
| bass.envCorr | genre:drum-and-bass:heldout | bass:tracker.bassline | synthetic | 0.798 | 0.800 | fail (report-only) |
| bass.envCorr | genre:drum-and-bass:real | bass:hubBassline | tapped | - | 0.800 | unavailable (report-only) |
| bass.envCorr | genre:drum-and-bass:real | bass:legacyNormalized.bassline | tapped | - | 0.800 | unavailable (report-only) |
| bass.envCorr | genre:drum-and-bass:real | bass:tracker.bassline | tapped | - | 0.800 | unavailable (report-only) |
| bass.envCorr | genre:drum-and-bass:tuning | bass:hubBassline | synthetic | -0.149 | 0.800 | fail (report-only) |
| bass.envCorr | genre:drum-and-bass:tuning | bass:legacyNormalized.bassline | synthetic | 0.158 | 0.800 | fail (report-only) |
| bass.envCorr | genre:drum-and-bass:tuning | bass:tracker.bassline | synthetic | 0.760 | 0.800 | fail (report-only) |
| bass.envCorr | genre:dubstep-bass:heldout | bass:hubBassline | synthetic | -0.118 | 0.800 | fail (report-only) |
| bass.envCorr | genre:dubstep-bass:heldout | bass:legacyNormalized.bassline | synthetic | 0.358 | 0.800 | fail (report-only) |
| bass.envCorr | genre:dubstep-bass:heldout | bass:tracker.bassline | synthetic | 0.818 | 0.800 | pass (report-only) |
| bass.envCorr | genre:dubstep-bass:real | bass:hubBassline | tapped | - | 0.800 | unavailable (report-only) |
| bass.envCorr | genre:dubstep-bass:real | bass:legacyNormalized.bassline | tapped | - | 0.800 | unavailable (report-only) |
| bass.envCorr | genre:dubstep-bass:real | bass:tracker.bassline | tapped | - | 0.800 | unavailable (report-only) |
| bass.envCorr | genre:dubstep-bass:tuning | bass:hubBassline | synthetic | -0.173 | 0.800 | fail (report-only) |
| bass.envCorr | genre:dubstep-bass:tuning | bass:legacyNormalized.bassline | synthetic | 0.330 | 0.800 | fail (report-only) |
| bass.envCorr | genre:dubstep-bass:tuning | bass:tracker.bassline | synthetic | 0.816 | 0.800 | pass (report-only) |
| bass.envCorr | genre:hiphop-trap:heldout | bass:hubBassline | synthetic | -0.129 | 0.800 | fail (report-only) |
| bass.envCorr | genre:hiphop-trap:heldout | bass:legacyNormalized.bassline | synthetic | 0.356 | 0.800 | fail (report-only) |
| bass.envCorr | genre:hiphop-trap:heldout | bass:tracker.bassline | synthetic | 0.778 | 0.800 | fail (report-only) |
| bass.envCorr | genre:hiphop-trap:real | bass:hubBassline | tapped | - | 0.800 | unavailable (report-only) |
| bass.envCorr | genre:hiphop-trap:real | bass:legacyNormalized.bassline | tapped | - | 0.800 | unavailable (report-only) |
| bass.envCorr | genre:hiphop-trap:real | bass:tracker.bassline | tapped | - | 0.800 | unavailable (report-only) |
| bass.envCorr | genre:hiphop-trap:tuning | bass:hubBassline | synthetic | -0.249 | 0.800 | fail (report-only) |
| bass.envCorr | genre:hiphop-trap:tuning | bass:legacyNormalized.bassline | synthetic | 0.275 | 0.800 | fail (report-only) |
| bass.envCorr | genre:hiphop-trap:tuning | bass:tracker.bassline | synthetic | 0.783 | 0.800 | fail (report-only) |
| bass.envCorr | genre:house-techno:heldout | bass:hubBassline | synthetic | -0.104 | 0.800 | fail (report-only) |
| bass.envCorr | genre:house-techno:heldout | bass:legacyNormalized.bassline | synthetic | 0.175 | 0.800 | fail (report-only) |
| bass.envCorr | genre:house-techno:heldout | bass:tracker.bassline | synthetic | 0.621 | 0.800 | fail (report-only) |
| bass.envCorr | genre:house-techno:real | bass:hubBassline | tapped | - | 0.800 | n/a |
| bass.envCorr | genre:house-techno:real | bass:legacyNormalized.bassline | tapped | - | 0.800 | n/a |
| bass.envCorr | genre:house-techno:real | bass:tracker.bassline | tapped | - | 0.800 | n/a |
| bass.envCorr | genre:house-techno:tuning | bass:hubBassline | synthetic | -0.117 | 0.800 | fail (report-only) |
| bass.envCorr | genre:house-techno:tuning | bass:legacyNormalized.bassline | synthetic | 0.207 | 0.800 | fail (report-only) |
| bass.envCorr | genre:house-techno:tuning | bass:tracker.bassline | synthetic | 0.588 | 0.800 | fail (report-only) |
| bass.kickF | bass-dnb-heldout-loud.wav | bass:bassBump | synthetic | 0.176 | 0.900 | fail |
| bass.kickF | bass-dnb-heldout-loud.wav | bass:gateInput | synthetic | 0.796 | 0.900 | fail |
| bass.kickF | bass-dnb-heldout-loud.wav | bass:hubKick | synthetic | 0.207 | 0.900 | fail |
| bass.kickF | bass-dnb-heldout-loud.wav | bass:legacyNormalized.bump | synthetic | 0.178 | 0.900 | fail |
| bass.kickF | bass-dnb-heldout-loud.wav | bass:legacyNormalized.kick | synthetic | 0.274 | 0.900 | fail |
| bass.kickF | bass-dnb-heldout-loud.wav | bass:tracker.kick | synthetic | 0.586 | 0.900 | fail |
| bass.kickF | bass-dnb-heldout-short.wav | bass:bassBump | synthetic | 0.235 | 0.900 | fail |
| bass.kickF | bass-dnb-heldout-short.wav | bass:gateInput | synthetic | 0.727 | 0.900 | fail |
| bass.kickF | bass-dnb-heldout-short.wav | bass:hubKick | synthetic | 0.065 | 0.900 | fail |
| bass.kickF | bass-dnb-heldout-short.wav | bass:legacyNormalized.bump | synthetic | 0.333 | 0.900 | fail |
| bass.kickF | bass-dnb-heldout-short.wav | bass:legacyNormalized.kick | synthetic | 0.195 | 0.900 | fail |
| bass.kickF | bass-dnb-heldout-short.wav | bass:tracker.kick | synthetic | 0.554 | 0.900 | fail |
| bass.kickF | bass-dnb-heldout.wav | bass:bassBump | synthetic | 0.175 | 0.900 | fail |
| bass.kickF | bass-dnb-heldout.wav | bass:gateInput | synthetic | 0.778 | 0.900 | fail |
| bass.kickF | bass-dnb-heldout.wav | bass:hubKick | synthetic | 0.067 | 0.900 | fail |
| bass.kickF | bass-dnb-heldout.wav | bass:legacyNormalized.bump | synthetic | 0.182 | 0.900 | fail |
| bass.kickF | bass-dnb-heldout.wav | bass:legacyNormalized.kick | synthetic | 0.104 | 0.900 | fail |
| bass.kickF | bass-dnb-heldout.wav | bass:tracker.kick | synthetic | 0.579 | 0.900 | fail |
| bass.kickF | bass-dnb-tuning-loud.wav | bass:bassBump | synthetic | 0.210 | 0.900 | fail |
| bass.kickF | bass-dnb-tuning-loud.wav | bass:gateInput | synthetic | 0.735 | 0.900 | fail |
| bass.kickF | bass-dnb-tuning-loud.wav | bass:hubKick | synthetic | 0.592 | 0.900 | fail |
| bass.kickF | bass-dnb-tuning-loud.wav | bass:legacyNormalized.bump | synthetic | 0.159 | 0.900 | fail |
| bass.kickF | bass-dnb-tuning-loud.wav | bass:legacyNormalized.kick | synthetic | 0.838 | 0.900 | fail |
| bass.kickF | bass-dnb-tuning-loud.wav | bass:tracker.kick | synthetic | 0.704 | 0.900 | fail |
| bass.kickF | bass-dnb-tuning.wav | bass:bassBump | synthetic | 0.225 | 0.900 | fail |
| bass.kickF | bass-dnb-tuning.wav | bass:gateInput | synthetic | 0.745 | 0.900 | fail |
| bass.kickF | bass-dnb-tuning.wav | bass:hubKick | synthetic | 0.612 | 0.900 | fail |
| bass.kickF | bass-dnb-tuning.wav | bass:legacyNormalized.bump | synthetic | 0.188 | 0.900 | fail |
| bass.kickF | bass-dnb-tuning.wav | bass:legacyNormalized.kick | synthetic | 0.872 | 0.900 | fail |
| bass.kickF | bass-dnb-tuning.wav | bass:tracker.kick | synthetic | 0.700 | 0.900 | fail |
| bass.kickF | bass-dubstep-heldout-loud.wav | bass:bassBump | synthetic | 0.282 | 0.900 | fail |
| bass.kickF | bass-dubstep-heldout-loud.wav | bass:gateInput | synthetic | 0.308 | 0.900 | fail |
| bass.kickF | bass-dubstep-heldout-loud.wav | bass:hubKick | synthetic | 0.184 | 0.900 | fail |
| bass.kickF | bass-dubstep-heldout-loud.wav | bass:legacyNormalized.bump | synthetic | 0.263 | 0.900 | fail |
| bass.kickF | bass-dubstep-heldout-loud.wav | bass:legacyNormalized.kick | synthetic | 0.380 | 0.900 | fail |
| bass.kickF | bass-dubstep-heldout-loud.wav | bass:tracker.kick | synthetic | 0.553 | 0.900 | fail |
| bass.kickF | bass-dubstep-heldout-short.wav | bass:bassBump | synthetic | 0.258 | 0.900 | fail |
| bass.kickF | bass-dubstep-heldout-short.wav | bass:gateInput | synthetic | 0.267 | 0.900 | fail |
| bass.kickF | bass-dubstep-heldout-short.wav | bass:hubKick | synthetic | 0.100 | 0.900 | fail |
| bass.kickF | bass-dubstep-heldout-short.wav | bass:legacyNormalized.bump | synthetic | 0.323 | 0.900 | fail |
| bass.kickF | bass-dubstep-heldout-short.wav | bass:legacyNormalized.kick | synthetic | 0.256 | 0.900 | fail |
| bass.kickF | bass-dubstep-heldout-short.wav | bass:tracker.kick | synthetic | 0.525 | 0.900 | fail |
| bass.kickF | bass-dubstep-heldout.wav | bass:bassBump | synthetic | 0.306 | 0.900 | fail |
| bass.kickF | bass-dubstep-heldout.wav | bass:gateInput | synthetic | 0.348 | 0.900 | fail |
| bass.kickF | bass-dubstep-heldout.wav | bass:hubKick | synthetic | 0.134 | 0.900 | fail |
| bass.kickF | bass-dubstep-heldout.wav | bass:legacyNormalized.bump | synthetic | 0.371 | 0.900 | fail |
| bass.kickF | bass-dubstep-heldout.wav | bass:legacyNormalized.kick | synthetic | 0.304 | 0.900 | fail |
| bass.kickF | bass-dubstep-heldout.wav | bass:tracker.kick | synthetic | 0.544 | 0.900 | fail |
| bass.kickF | bass-dubstep-tuning-loud.wav | bass:bassBump | synthetic | 0.410 | 0.900 | fail |
| bass.kickF | bass-dubstep-tuning-loud.wav | bass:gateInput | synthetic | 0.286 | 0.900 | fail |
| bass.kickF | bass-dubstep-tuning-loud.wav | bass:hubKick | synthetic | 0.500 | 0.900 | fail |
| bass.kickF | bass-dubstep-tuning-loud.wav | bass:legacyNormalized.bump | synthetic | 0.341 | 0.900 | fail |
| bass.kickF | bass-dubstep-tuning-loud.wav | bass:legacyNormalized.kick | synthetic | 0.660 | 0.900 | fail |
| bass.kickF | bass-dubstep-tuning-loud.wav | bass:tracker.kick | synthetic | 0.510 | 0.900 | fail |
| bass.kickF | bass-dubstep-tuning.wav | bass:bassBump | synthetic | 0.452 | 0.900 | fail |
| bass.kickF | bass-dubstep-tuning.wav | bass:gateInput | synthetic | 0.308 | 0.900 | fail |
| bass.kickF | bass-dubstep-tuning.wav | bass:hubKick | synthetic | 0.544 | 0.900 | fail |
| bass.kickF | bass-dubstep-tuning.wav | bass:legacyNormalized.bump | synthetic | 0.425 | 0.900 | fail |
| bass.kickF | bass-dubstep-tuning.wav | bass:legacyNormalized.kick | synthetic | 0.667 | 0.900 | fail |
| bass.kickF | bass-dubstep-tuning.wav | bass:tracker.kick | synthetic | 0.514 | 0.900 | fail |
| bass.kickF | bass-house-heldout-loud.wav | bass:bassBump | synthetic | 0.231 | 0.900 | fail |
| bass.kickF | bass-house-heldout-loud.wav | bass:gateInput | synthetic | 0.667 | 0.900 | fail |
| bass.kickF | bass-house-heldout-loud.wav | bass:hubKick | synthetic | 0.115 | 0.900 | fail |
| bass.kickF | bass-house-heldout-loud.wav | bass:legacyNormalized.bump | synthetic | 0.181 | 0.900 | fail |
| bass.kickF | bass-house-heldout-loud.wav | bass:legacyNormalized.kick | synthetic | 0.159 | 0.900 | fail |
| bass.kickF | bass-house-heldout-loud.wav | bass:tracker.kick | synthetic | 0.763 | 0.900 | fail |
| bass.kickF | bass-house-heldout-short.wav | bass:bassBump | synthetic | 0.188 | 0.900 | fail |
| bass.kickF | bass-house-heldout-short.wav | bass:gateInput | synthetic | 0.659 | 0.900 | fail |
| bass.kickF | bass-house-heldout-short.wav | bass:hubKick | synthetic | 0.073 | 0.900 | fail |
| bass.kickF | bass-house-heldout-short.wav | bass:legacyNormalized.bump | synthetic | 0.167 | 0.900 | fail |
| bass.kickF | bass-house-heldout-short.wav | bass:legacyNormalized.kick | synthetic | 0.075 | 0.900 | fail |
| bass.kickF | bass-house-heldout-short.wav | bass:tracker.kick | synthetic | 0.714 | 0.900 | fail |
| bass.kickF | bass-house-heldout.wav | bass:bassBump | synthetic | 0.238 | 0.900 | fail |
| bass.kickF | bass-house-heldout.wav | bass:gateInput | synthetic | 0.752 | 0.900 | fail |
| bass.kickF | bass-house-heldout.wav | bass:hubKick | synthetic | 0.072 | 0.900 | fail |
| bass.kickF | bass-house-heldout.wav | bass:legacyNormalized.bump | synthetic | 0.199 | 0.900 | fail |
| bass.kickF | bass-house-heldout.wav | bass:legacyNormalized.kick | synthetic | 0.109 | 0.900 | fail |
| bass.kickF | bass-house-heldout.wav | bass:tracker.kick | synthetic | 0.763 | 0.900 | fail |
| bass.kickF | bass-house-tuning-loud.wav | bass:bassBump | synthetic | 0.287 | 0.900 | fail |
| bass.kickF | bass-house-tuning-loud.wav | bass:gateInput | synthetic | 0.626 | 0.900 | fail |
| bass.kickF | bass-house-tuning-loud.wav | bass:hubKick | synthetic | 0.745 | 0.900 | fail |
| bass.kickF | bass-house-tuning-loud.wav | bass:legacyNormalized.bump | synthetic | 0.185 | 0.900 | fail |
| bass.kickF | bass-house-tuning-loud.wav | bass:legacyNormalized.kick | synthetic | 0.767 | 0.900 | fail |
| bass.kickF | bass-house-tuning-loud.wav | bass:tracker.kick | synthetic | 0.741 | 0.900 | fail |
| bass.kickF | bass-house-tuning.wav | bass:bassBump | synthetic | 0.326 | 0.900 | fail |
| bass.kickF | bass-house-tuning.wav | bass:gateInput | synthetic | 0.618 | 0.900 | fail |
| bass.kickF | bass-house-tuning.wav | bass:hubKick | synthetic | 0.752 | 0.900 | fail |
| bass.kickF | bass-house-tuning.wav | bass:legacyNormalized.bump | synthetic | 0.229 | 0.900 | fail |
| bass.kickF | bass-house-tuning.wav | bass:legacyNormalized.kick | synthetic | 0.808 | 0.900 | fail |
| bass.kickF | bass-house-tuning.wav | bass:tracker.kick | synthetic | 0.738 | 0.900 | fail |
| bass.kickF | bass-trap-heldout-loud.wav | bass:bassBump | synthetic | 0.480 | 0.900 | fail |
| bass.kickF | bass-trap-heldout-loud.wav | bass:gateInput | synthetic | 0.696 | 0.900 | fail |
| bass.kickF | bass-trap-heldout-loud.wav | bass:hubKick | synthetic | 0.271 | 0.900 | fail |
| bass.kickF | bass-trap-heldout-loud.wav | bass:legacyNormalized.bump | synthetic | 0.466 | 0.900 | fail |
| bass.kickF | bass-trap-heldout-loud.wav | bass:legacyNormalized.kick | synthetic | 0.379 | 0.900 | fail |
| bass.kickF | bass-trap-heldout-loud.wav | bass:tracker.kick | synthetic | 0.506 | 0.900 | fail |
| bass.kickF | bass-trap-heldout-short.wav | bass:bassBump | synthetic | 0.375 | 0.900 | fail |
| bass.kickF | bass-trap-heldout-short.wav | bass:gateInput | synthetic | 0.733 | 0.900 | fail |
| bass.kickF | bass-trap-heldout-short.wav | bass:hubKick | synthetic | 0.197 | 0.900 | fail |
| bass.kickF | bass-trap-heldout-short.wav | bass:legacyNormalized.bump | synthetic | 0.333 | 0.900 | fail |
| bass.kickF | bass-trap-heldout-short.wav | bass:legacyNormalized.kick | synthetic | 0.400 | 0.900 | fail |
| bass.kickF | bass-trap-heldout-short.wav | bass:tracker.kick | synthetic | 0.379 | 0.900 | fail |
| bass.kickF | bass-trap-heldout.wav | bass:bassBump | synthetic | 0.475 | 0.900 | fail |
| bass.kickF | bass-trap-heldout.wav | bass:gateInput | synthetic | 0.743 | 0.900 | fail |
| bass.kickF | bass-trap-heldout.wav | bass:hubKick | synthetic | 0.262 | 0.900 | fail |
| bass.kickF | bass-trap-heldout.wav | bass:legacyNormalized.bump | synthetic | 0.400 | 0.900 | fail |
| bass.kickF | bass-trap-heldout.wav | bass:legacyNormalized.kick | synthetic | 0.357 | 0.900 | fail |
| bass.kickF | bass-trap-heldout.wav | bass:tracker.kick | synthetic | 0.525 | 0.900 | fail |
| bass.kickF | bass-trap-tuning-loud.wav | bass:bassBump | synthetic | 0.313 | 0.900 | fail |
| bass.kickF | bass-trap-tuning-loud.wav | bass:gateInput | synthetic | 0.790 | 0.900 | fail |
| bass.kickF | bass-trap-tuning-loud.wav | bass:hubKick | synthetic | 0.714 | 0.900 | fail |
| bass.kickF | bass-trap-tuning-loud.wav | bass:legacyNormalized.bump | synthetic | 0.283 | 0.900 | fail |
| bass.kickF | bass-trap-tuning-loud.wav | bass:legacyNormalized.kick | synthetic | 0.808 | 0.900 | fail |
| bass.kickF | bass-trap-tuning-loud.wav | bass:tracker.kick | synthetic | 0.743 | 0.900 | fail |
| bass.kickF | bass-trap-tuning.wav | bass:bassBump | synthetic | 0.354 | 0.900 | fail |
| bass.kickF | bass-trap-tuning.wav | bass:gateInput | synthetic | 0.770 | 0.900 | fail |
| bass.kickF | bass-trap-tuning.wav | bass:hubKick | synthetic | 0.775 | 0.900 | fail |
| bass.kickF | bass-trap-tuning.wav | bass:legacyNormalized.bump | synthetic | 0.306 | 0.900 | fail |
| bass.kickF | bass-trap-tuning.wav | bass:legacyNormalized.kick | synthetic | 0.816 | 0.900 | fail |
| bass.kickF | bass-trap-tuning.wav | bass:tracker.kick | synthetic | 0.750 | 0.900 | fail |
| bass.kickF | fredagain1.wav | bass:bassBump | tapped | 0.338 | 0.900 | fail (report-only) |
| bass.kickF | fredagain1.wav | bass:gateInput | tapped | 0.249 | 0.900 | fail (report-only) |
| bass.kickF | fredagain1.wav | bass:hubKick | tapped | 0.406 | 0.900 | fail (report-only) |
| bass.kickF | fredagain1.wav | bass:legacyNormalized.bump | tapped | 0.337 | 0.900 | fail (report-only) |
| bass.kickF | fredagain1.wav | bass:legacyNormalized.kick | tapped | 0.427 | 0.900 | fail (report-only) |
| bass.kickF | fredagain1.wav | bass:tracker.kick | tapped | 0.787 | 0.900 | fail (report-only) |
| bass.kickF | fredagain2.wav | bass:bassBump | tapped | 0.653 | 0.900 | fail (report-only) |
| bass.kickF | fredagain2.wav | bass:gateInput | tapped | 0.528 | 0.900 | fail (report-only) |
| bass.kickF | fredagain2.wav | bass:hubKick | tapped | 0.364 | 0.900 | fail (report-only) |
| bass.kickF | fredagain2.wav | bass:legacyNormalized.bump | tapped | 0.645 | 0.900 | fail (report-only) |
| bass.kickF | fredagain2.wav | bass:legacyNormalized.kick | tapped | 0.667 | 0.900 | fail (report-only) |
| bass.kickF | fredagain2.wav | bass:tracker.kick | tapped | 0.677 | 0.900 | fail (report-only) |
| bass.kickF | genre:drum-and-bass:heldout | bass:bassBump | synthetic | 0.195 | 0.900 | fail (report-only) |
| bass.kickF | genre:drum-and-bass:heldout | bass:gateInput | synthetic | 0.767 | 0.900 | fail (report-only) |
| bass.kickF | genre:drum-and-bass:heldout | bass:hubKick | synthetic | 0.113 | 0.900 | fail (report-only) |
| bass.kickF | genre:drum-and-bass:heldout | bass:legacyNormalized.bump | synthetic | 0.231 | 0.900 | fail (report-only) |
| bass.kickF | genre:drum-and-bass:heldout | bass:legacyNormalized.kick | synthetic | 0.191 | 0.900 | fail (report-only) |
| bass.kickF | genre:drum-and-bass:heldout | bass:tracker.kick | synthetic | 0.573 | 0.900 | fail (report-only) |
| bass.kickF | genre:drum-and-bass:real | bass:bassBump | tapped | - | 0.900 | unavailable (report-only) |
| bass.kickF | genre:drum-and-bass:real | bass:gateInput | tapped | - | 0.900 | unavailable (report-only) |
| bass.kickF | genre:drum-and-bass:real | bass:hubKick | tapped | - | 0.900 | unavailable (report-only) |
| bass.kickF | genre:drum-and-bass:real | bass:legacyNormalized.bump | tapped | - | 0.900 | unavailable (report-only) |
| bass.kickF | genre:drum-and-bass:real | bass:legacyNormalized.kick | tapped | - | 0.900 | unavailable (report-only) |
| bass.kickF | genre:drum-and-bass:real | bass:tracker.kick | tapped | - | 0.900 | unavailable (report-only) |
| bass.kickF | genre:drum-and-bass:tuning | bass:bassBump | synthetic | 0.218 | 0.900 | fail (report-only) |
| bass.kickF | genre:drum-and-bass:tuning | bass:gateInput | synthetic | 0.740 | 0.900 | fail (report-only) |
| bass.kickF | genre:drum-and-bass:tuning | bass:hubKick | synthetic | 0.602 | 0.900 | fail (report-only) |
| bass.kickF | genre:drum-and-bass:tuning | bass:legacyNormalized.bump | synthetic | 0.174 | 0.900 | fail (report-only) |
| bass.kickF | genre:drum-and-bass:tuning | bass:legacyNormalized.kick | synthetic | 0.855 | 0.900 | fail (report-only) |
| bass.kickF | genre:drum-and-bass:tuning | bass:tracker.kick | synthetic | 0.702 | 0.900 | fail (report-only) |
| bass.kickF | genre:dubstep-bass:heldout | bass:bassBump | synthetic | 0.282 | 0.900 | fail (report-only) |
| bass.kickF | genre:dubstep-bass:heldout | bass:gateInput | synthetic | 0.307 | 0.900 | fail (report-only) |
| bass.kickF | genre:dubstep-bass:heldout | bass:hubKick | synthetic | 0.139 | 0.900 | fail (report-only) |
| bass.kickF | genre:dubstep-bass:heldout | bass:legacyNormalized.bump | synthetic | 0.319 | 0.900 | fail (report-only) |
| bass.kickF | genre:dubstep-bass:heldout | bass:legacyNormalized.kick | synthetic | 0.313 | 0.900 | fail (report-only) |
| bass.kickF | genre:dubstep-bass:heldout | bass:tracker.kick | synthetic | 0.540 | 0.900 | fail (report-only) |
| bass.kickF | genre:dubstep-bass:real | bass:bassBump | tapped | - | 0.900 | unavailable (report-only) |
| bass.kickF | genre:dubstep-bass:real | bass:gateInput | tapped | - | 0.900 | unavailable (report-only) |
| bass.kickF | genre:dubstep-bass:real | bass:hubKick | tapped | - | 0.900 | unavailable (report-only) |
| bass.kickF | genre:dubstep-bass:real | bass:legacyNormalized.bump | tapped | - | 0.900 | unavailable (report-only) |
| bass.kickF | genre:dubstep-bass:real | bass:legacyNormalized.kick | tapped | - | 0.900 | unavailable (report-only) |
| bass.kickF | genre:dubstep-bass:real | bass:tracker.kick | tapped | - | 0.900 | unavailable (report-only) |
| bass.kickF | genre:dubstep-bass:tuning | bass:bassBump | synthetic | 0.431 | 0.900 | fail (report-only) |
| bass.kickF | genre:dubstep-bass:tuning | bass:gateInput | synthetic | 0.297 | 0.900 | fail (report-only) |
| bass.kickF | genre:dubstep-bass:tuning | bass:hubKick | synthetic | 0.522 | 0.900 | fail (report-only) |
| bass.kickF | genre:dubstep-bass:tuning | bass:legacyNormalized.bump | synthetic | 0.383 | 0.900 | fail (report-only) |
| bass.kickF | genre:dubstep-bass:tuning | bass:legacyNormalized.kick | synthetic | 0.663 | 0.900 | fail (report-only) |
| bass.kickF | genre:dubstep-bass:tuning | bass:tracker.kick | synthetic | 0.512 | 0.900 | fail (report-only) |
| bass.kickF | genre:hiphop-trap:heldout | bass:bassBump | synthetic | 0.443 | 0.900 | fail (report-only) |
| bass.kickF | genre:hiphop-trap:heldout | bass:gateInput | synthetic | 0.724 | 0.900 | fail (report-only) |
| bass.kickF | genre:hiphop-trap:heldout | bass:hubKick | synthetic | 0.244 | 0.900 | fail (report-only) |
| bass.kickF | genre:hiphop-trap:heldout | bass:legacyNormalized.bump | synthetic | 0.400 | 0.900 | fail (report-only) |
| bass.kickF | genre:hiphop-trap:heldout | bass:legacyNormalized.kick | synthetic | 0.379 | 0.900 | fail (report-only) |
| bass.kickF | genre:hiphop-trap:heldout | bass:tracker.kick | synthetic | 0.470 | 0.900 | fail (report-only) |
| bass.kickF | genre:hiphop-trap:real | bass:bassBump | tapped | - | 0.900 | unavailable (report-only) |
| bass.kickF | genre:hiphop-trap:real | bass:gateInput | tapped | - | 0.900 | unavailable (report-only) |
| bass.kickF | genre:hiphop-trap:real | bass:hubKick | tapped | - | 0.900 | unavailable (report-only) |
| bass.kickF | genre:hiphop-trap:real | bass:legacyNormalized.bump | tapped | - | 0.900 | unavailable (report-only) |
| bass.kickF | genre:hiphop-trap:real | bass:legacyNormalized.kick | tapped | - | 0.900 | unavailable (report-only) |
| bass.kickF | genre:hiphop-trap:real | bass:tracker.kick | tapped | - | 0.900 | unavailable (report-only) |
| bass.kickF | genre:hiphop-trap:tuning | bass:bassBump | synthetic | 0.334 | 0.900 | fail (report-only) |
| bass.kickF | genre:hiphop-trap:tuning | bass:gateInput | synthetic | 0.780 | 0.900 | fail (report-only) |
| bass.kickF | genre:hiphop-trap:tuning | bass:hubKick | synthetic | 0.745 | 0.900 | fail (report-only) |
| bass.kickF | genre:hiphop-trap:tuning | bass:legacyNormalized.bump | synthetic | 0.295 | 0.900 | fail (report-only) |
| bass.kickF | genre:hiphop-trap:tuning | bass:legacyNormalized.kick | synthetic | 0.812 | 0.900 | fail (report-only) |
| bass.kickF | genre:hiphop-trap:tuning | bass:tracker.kick | synthetic | 0.746 | 0.900 | fail (report-only) |
| bass.kickF | genre:house-techno:heldout | bass:bassBump | synthetic | 0.219 | 0.900 | fail (report-only) |
| bass.kickF | genre:house-techno:heldout | bass:gateInput | synthetic | 0.693 | 0.900 | fail (report-only) |
| bass.kickF | genre:house-techno:heldout | bass:hubKick | synthetic | 0.087 | 0.900 | fail (report-only) |
| bass.kickF | genre:house-techno:heldout | bass:legacyNormalized.bump | synthetic | 0.182 | 0.900 | fail (report-only) |
| bass.kickF | genre:house-techno:heldout | bass:legacyNormalized.kick | synthetic | 0.114 | 0.900 | fail (report-only) |
| bass.kickF | genre:house-techno:heldout | bass:tracker.kick | synthetic | 0.747 | 0.900 | fail (report-only) |
| bass.kickF | genre:house-techno:real | bass:bassBump | tapped | 0.495 | 0.900 | fail (report-only) |
| bass.kickF | genre:house-techno:real | bass:gateInput | tapped | 0.388 | 0.900 | fail (report-only) |
| bass.kickF | genre:house-techno:real | bass:hubKick | tapped | 0.385 | 0.900 | fail (report-only) |
| bass.kickF | genre:house-techno:real | bass:legacyNormalized.bump | tapped | 0.491 | 0.900 | fail (report-only) |
| bass.kickF | genre:house-techno:real | bass:legacyNormalized.kick | tapped | 0.547 | 0.900 | fail (report-only) |
| bass.kickF | genre:house-techno:real | bass:tracker.kick | tapped | 0.732 | 0.900 | fail (report-only) |
| bass.kickF | genre:house-techno:tuning | bass:bassBump | synthetic | 0.307 | 0.900 | fail (report-only) |
| bass.kickF | genre:house-techno:tuning | bass:gateInput | synthetic | 0.622 | 0.900 | fail (report-only) |
| bass.kickF | genre:house-techno:tuning | bass:hubKick | synthetic | 0.748 | 0.900 | fail (report-only) |
| bass.kickF | genre:house-techno:tuning | bass:legacyNormalized.bump | synthetic | 0.207 | 0.900 | fail (report-only) |
| bass.kickF | genre:house-techno:tuning | bass:legacyNormalized.kick | synthetic | 0.787 | 0.900 | fail (report-only) |
| bass.kickF | genre:house-techno:tuning | bass:tracker.kick | synthetic | 0.739 | 0.900 | fail (report-only) |
| bass.kickLeakPerBeat | bass-dnb-heldout-loud.wav | bass:bassBump | synthetic | 0.104 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-dnb-heldout-loud.wav | bass:gateInput | synthetic | 0.118 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-dnb-heldout-loud.wav | bass:hubKick | synthetic | 0.770 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-dnb-heldout-loud.wav | bass:legacyNormalized.bump | synthetic | 0.044 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dnb-heldout-loud.wav | bass:legacyNormalized.kick | synthetic | 0.044 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dnb-heldout-loud.wav | bass:tracker.kick | synthetic | 0.000 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dnb-heldout-short.wav | bass:bassBump | synthetic | 0.116 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-dnb-heldout-short.wav | bass:gateInput | synthetic | 0.058 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dnb-heldout-short.wav | bass:hubKick | synthetic | 0.912 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-dnb-heldout-short.wav | bass:legacyNormalized.bump | synthetic | 0.039 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dnb-heldout-short.wav | bass:legacyNormalized.kick | synthetic | 0.000 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dnb-heldout-short.wav | bass:tracker.kick | synthetic | 0.019 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dnb-heldout.wav | bass:bassBump | synthetic | 0.133 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-dnb-heldout.wav | bass:gateInput | synthetic | 0.118 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-dnb-heldout.wav | bass:hubKick | synthetic | 0.844 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-dnb-heldout.wav | bass:legacyNormalized.bump | synthetic | 0.030 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dnb-heldout.wav | bass:legacyNormalized.kick | synthetic | 0.000 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dnb-heldout.wav | bass:tracker.kick | synthetic | 0.000 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dnb-tuning-loud.wav | bass:bassBump | synthetic | 0.078 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dnb-tuning-loud.wav | bass:gateInput | synthetic | 0.117 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-dnb-tuning-loud.wav | bass:hubKick | synthetic | 0.964 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-dnb-tuning-loud.wav | bass:legacyNormalized.bump | synthetic | 0.013 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dnb-tuning-loud.wav | bass:legacyNormalized.kick | synthetic | 0.039 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dnb-tuning-loud.wav | bass:tracker.kick | synthetic | 0.026 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dnb-tuning.wav | bass:bassBump | synthetic | 0.091 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dnb-tuning.wav | bass:gateInput | synthetic | 0.104 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-dnb-tuning.wav | bass:hubKick | synthetic | 1.003 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-dnb-tuning.wav | bass:legacyNormalized.bump | synthetic | 0.026 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dnb-tuning.wav | bass:legacyNormalized.kick | synthetic | 0.026 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dnb-tuning.wav | bass:tracker.kick | synthetic | 0.026 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dubstep-heldout-loud.wav | bass:bassBump | synthetic | 0.093 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dubstep-heldout-loud.wav | bass:gateInput | synthetic | 0.078 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dubstep-heldout-loud.wav | bass:hubKick | synthetic | 1.198 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-dubstep-heldout-loud.wav | bass:legacyNormalized.bump | synthetic | 0.047 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dubstep-heldout-loud.wav | bass:legacyNormalized.kick | synthetic | 0.016 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dubstep-heldout-loud.wav | bass:tracker.kick | synthetic | 0.000 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dubstep-heldout-short.wav | bass:bassBump | synthetic | 0.062 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dubstep-heldout-short.wav | bass:gateInput | synthetic | 0.031 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dubstep-heldout-short.wav | bass:hubKick | synthetic | 1.456 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-dubstep-heldout-short.wav | bass:legacyNormalized.bump | synthetic | 0.031 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dubstep-heldout-short.wav | bass:legacyNormalized.kick | synthetic | 0.000 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dubstep-heldout-short.wav | bass:tracker.kick | synthetic | 0.000 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dubstep-heldout.wav | bass:bassBump | synthetic | 0.078 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dubstep-heldout.wav | bass:gateInput | synthetic | 0.047 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dubstep-heldout.wav | bass:hubKick | synthetic | 1.151 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-dubstep-heldout.wav | bass:legacyNormalized.bump | synthetic | 0.047 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dubstep-heldout.wav | bass:legacyNormalized.kick | synthetic | 0.000 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dubstep-heldout.wav | bass:tracker.kick | synthetic | 0.016 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dubstep-tuning-loud.wav | bass:bassBump | synthetic | 0.070 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dubstep-tuning-loud.wav | bass:gateInput | synthetic | 0.018 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dubstep-tuning-loud.wav | bass:hubKick | synthetic | 0.544 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-dubstep-tuning-loud.wav | bass:legacyNormalized.bump | synthetic | 0.053 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dubstep-tuning-loud.wav | bass:legacyNormalized.kick | synthetic | 0.000 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dubstep-tuning-loud.wav | bass:tracker.kick | synthetic | 0.000 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dubstep-tuning.wav | bass:bassBump | synthetic | 0.088 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dubstep-tuning.wav | bass:gateInput | synthetic | 0.035 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dubstep-tuning.wav | bass:hubKick | synthetic | 0.526 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-dubstep-tuning.wav | bass:legacyNormalized.bump | synthetic | 0.018 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dubstep-tuning.wav | bass:legacyNormalized.kick | synthetic | 0.000 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-dubstep-tuning.wav | bass:tracker.kick | synthetic | 0.000 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-house-heldout-loud.wav | bass:bassBump | synthetic | 0.125 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-house-heldout-loud.wav | bass:gateInput | synthetic | 0.078 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-house-heldout-loud.wav | bass:hubKick | synthetic | 1.403 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-house-heldout-loud.wav | bass:legacyNormalized.bump | synthetic | 0.047 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-house-heldout-loud.wav | bass:legacyNormalized.kick | synthetic | 0.109 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-house-heldout-loud.wav | bass:tracker.kick | synthetic | 0.000 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-house-heldout-short.wav | bass:bassBump | synthetic | 0.124 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-house-heldout-short.wav | bass:gateInput | synthetic | 0.093 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-house-heldout-short.wav | bass:hubKick | synthetic | 1.679 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-house-heldout-short.wav | bass:legacyNormalized.bump | synthetic | 0.031 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-house-heldout-short.wav | bass:legacyNormalized.kick | synthetic | 0.000 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-house-heldout-short.wav | bass:tracker.kick | synthetic | 0.000 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-house-heldout.wav | bass:bassBump | synthetic | 0.140 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-house-heldout.wav | bass:gateInput | synthetic | 0.062 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-house-heldout.wav | bass:hubKick | synthetic | 1.450 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-house-heldout.wav | bass:legacyNormalized.bump | synthetic | 0.047 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-house-heldout.wav | bass:legacyNormalized.kick | synthetic | 0.031 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-house-heldout.wav | bass:tracker.kick | synthetic | 0.000 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-house-tuning-loud.wav | bass:bassBump | synthetic | 0.088 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-house-tuning-loud.wav | bass:gateInput | synthetic | 0.035 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-house-tuning-loud.wav | bass:hubKick | synthetic | 0.229 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-house-tuning-loud.wav | bass:legacyNormalized.bump | synthetic | 0.053 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-house-tuning-loud.wav | bass:legacyNormalized.kick | synthetic | 0.018 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-house-tuning-loud.wav | bass:tracker.kick | synthetic | 0.035 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-house-tuning.wav | bass:bassBump | synthetic | 0.088 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-house-tuning.wav | bass:gateInput | synthetic | 0.035 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-house-tuning.wav | bass:hubKick | synthetic | 0.229 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-house-tuning.wav | bass:legacyNormalized.bump | synthetic | 0.018 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-house-tuning.wav | bass:legacyNormalized.kick | synthetic | 0.018 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-house-tuning.wav | bass:tracker.kick | synthetic | 0.035 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-trap-heldout-loud.wav | bass:bassBump | synthetic | 0.212 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-trap-heldout-loud.wav | bass:gateInput | synthetic | 0.061 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-trap-heldout-loud.wav | bass:hubKick | synthetic | 0.999 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-trap-heldout-loud.wav | bass:legacyNormalized.bump | synthetic | 0.151 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-trap-heldout-loud.wav | bass:legacyNormalized.kick | synthetic | 0.061 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-trap-heldout-loud.wav | bass:tracker.kick | synthetic | 0.000 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-trap-heldout-short.wav | bass:bassBump | synthetic | 0.176 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-trap-heldout-short.wav | bass:gateInput | synthetic | 0.059 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-trap-heldout-short.wav | bass:hubKick | synthetic | 1.586 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-trap-heldout-short.wav | bass:legacyNormalized.bump | synthetic | 0.059 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-trap-heldout-short.wav | bass:legacyNormalized.kick | synthetic | 0.000 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-trap-heldout-short.wav | bass:tracker.kick | synthetic | 0.000 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-trap-heldout.wav | bass:bassBump | synthetic | 0.212 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-trap-heldout.wav | bass:gateInput | synthetic | 0.061 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-trap-heldout.wav | bass:hubKick | synthetic | 1.060 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-trap-heldout.wav | bass:legacyNormalized.bump | synthetic | 0.182 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-trap-heldout.wav | bass:legacyNormalized.kick | synthetic | 0.000 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-trap-heldout.wav | bass:tracker.kick | synthetic | 0.000 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-trap-tuning-loud.wav | bass:bassBump | synthetic | 0.114 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-trap-tuning-loud.wav | bass:gateInput | synthetic | 0.038 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-trap-tuning-loud.wav | bass:hubKick | synthetic | 0.419 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-trap-tuning-loud.wav | bass:legacyNormalized.bump | synthetic | 0.019 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-trap-tuning-loud.wav | bass:legacyNormalized.kick | synthetic | 0.057 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-trap-tuning-loud.wav | bass:tracker.kick | synthetic | 0.000 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-trap-tuning.wav | bass:bassBump | synthetic | 0.114 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-trap-tuning.wav | bass:gateInput | synthetic | 0.038 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-trap-tuning.wav | bass:hubKick | synthetic | 0.381 | 0.100 | fail |
| bass.kickLeakPerBeat | bass-trap-tuning.wav | bass:legacyNormalized.bump | synthetic | 0.038 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-trap-tuning.wav | bass:legacyNormalized.kick | synthetic | 0.057 | 0.100 | pass |
| bass.kickLeakPerBeat | bass-trap-tuning.wav | bass:tracker.kick | synthetic | 0.000 | 0.100 | pass |
| bass.kickLeakPerBeat | fredagain1.wav | bass:bassBump | tapped | 0.029 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | fredagain1.wav | bass:gateInput | tapped | 0.057 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | fredagain1.wav | bass:hubKick | tapped | 0.913 | 0.100 | fail (report-only) |
| bass.kickLeakPerBeat | fredagain1.wav | bass:legacyNormalized.bump | tapped | 0.029 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | fredagain1.wav | bass:legacyNormalized.kick | tapped | 0.029 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | fredagain1.wav | bass:tracker.kick | tapped | 0.029 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | fredagain2.wav | bass:bassBump | tapped | 0.044 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | fredagain2.wav | bass:gateInput | tapped | 0.175 | 0.100 | fail (report-only) |
| bass.kickLeakPerBeat | fredagain2.wav | bass:hubKick | tapped | 0.524 | 0.100 | fail (report-only) |
| bass.kickLeakPerBeat | fredagain2.wav | bass:legacyNormalized.bump | tapped | 0.031 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | fredagain2.wav | bass:legacyNormalized.kick | tapped | 0.062 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | fredagain2.wav | bass:tracker.kick | tapped | 0.075 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:drum-and-bass:heldout | bass:bassBump | synthetic | 0.118 | 0.100 | fail (report-only) |
| bass.kickLeakPerBeat | genre:drum-and-bass:heldout | bass:gateInput | synthetic | 0.098 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:drum-and-bass:heldout | bass:hubKick | synthetic | 0.842 | 0.100 | fail (report-only) |
| bass.kickLeakPerBeat | genre:drum-and-bass:heldout | bass:legacyNormalized.bump | synthetic | 0.038 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:drum-and-bass:heldout | bass:legacyNormalized.kick | synthetic | 0.015 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:drum-and-bass:heldout | bass:tracker.kick | synthetic | 0.006 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:drum-and-bass:real | bass:bassBump | tapped | - | 0.100 | unavailable (report-only) |
| bass.kickLeakPerBeat | genre:drum-and-bass:real | bass:gateInput | tapped | - | 0.100 | unavailable (report-only) |
| bass.kickLeakPerBeat | genre:drum-and-bass:real | bass:hubKick | tapped | - | 0.100 | unavailable (report-only) |
| bass.kickLeakPerBeat | genre:drum-and-bass:real | bass:legacyNormalized.bump | tapped | - | 0.100 | unavailable (report-only) |
| bass.kickLeakPerBeat | genre:drum-and-bass:real | bass:legacyNormalized.kick | tapped | - | 0.100 | unavailable (report-only) |
| bass.kickLeakPerBeat | genre:drum-and-bass:real | bass:tracker.kick | tapped | - | 0.100 | unavailable (report-only) |
| bass.kickLeakPerBeat | genre:drum-and-bass:tuning | bass:bassBump | synthetic | 0.085 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:drum-and-bass:tuning | bass:gateInput | synthetic | 0.111 | 0.100 | fail (report-only) |
| bass.kickLeakPerBeat | genre:drum-and-bass:tuning | bass:hubKick | synthetic | 0.983 | 0.100 | fail (report-only) |
| bass.kickLeakPerBeat | genre:drum-and-bass:tuning | bass:legacyNormalized.bump | synthetic | 0.020 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:drum-and-bass:tuning | bass:legacyNormalized.kick | synthetic | 0.033 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:drum-and-bass:tuning | bass:tracker.kick | synthetic | 0.026 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:dubstep-bass:heldout | bass:bassBump | synthetic | 0.078 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:dubstep-bass:heldout | bass:gateInput | synthetic | 0.052 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:dubstep-bass:heldout | bass:hubKick | synthetic | 1.268 | 0.100 | fail (report-only) |
| bass.kickLeakPerBeat | genre:dubstep-bass:heldout | bass:legacyNormalized.bump | synthetic | 0.041 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:dubstep-bass:heldout | bass:legacyNormalized.kick | synthetic | 0.005 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:dubstep-bass:heldout | bass:tracker.kick | synthetic | 0.005 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:dubstep-bass:real | bass:bassBump | tapped | - | 0.100 | unavailable (report-only) |
| bass.kickLeakPerBeat | genre:dubstep-bass:real | bass:gateInput | tapped | - | 0.100 | unavailable (report-only) |
| bass.kickLeakPerBeat | genre:dubstep-bass:real | bass:hubKick | tapped | - | 0.100 | unavailable (report-only) |
| bass.kickLeakPerBeat | genre:dubstep-bass:real | bass:legacyNormalized.bump | tapped | - | 0.100 | unavailable (report-only) |
| bass.kickLeakPerBeat | genre:dubstep-bass:real | bass:legacyNormalized.kick | tapped | - | 0.100 | unavailable (report-only) |
| bass.kickLeakPerBeat | genre:dubstep-bass:real | bass:tracker.kick | tapped | - | 0.100 | unavailable (report-only) |
| bass.kickLeakPerBeat | genre:dubstep-bass:tuning | bass:bassBump | synthetic | 0.079 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:dubstep-bass:tuning | bass:gateInput | synthetic | 0.026 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:dubstep-bass:tuning | bass:hubKick | synthetic | 0.535 | 0.100 | fail (report-only) |
| bass.kickLeakPerBeat | genre:dubstep-bass:tuning | bass:legacyNormalized.bump | synthetic | 0.035 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:dubstep-bass:tuning | bass:legacyNormalized.kick | synthetic | 0.000 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:dubstep-bass:tuning | bass:tracker.kick | synthetic | 0.000 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:hiphop-trap:heldout | bass:bassBump | synthetic | 0.200 | 0.100 | fail (report-only) |
| bass.kickLeakPerBeat | genre:hiphop-trap:heldout | bass:gateInput | synthetic | 0.060 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:hiphop-trap:heldout | bass:hubKick | synthetic | 1.215 | 0.100 | fail (report-only) |
| bass.kickLeakPerBeat | genre:hiphop-trap:heldout | bass:legacyNormalized.bump | synthetic | 0.131 | 0.100 | fail (report-only) |
| bass.kickLeakPerBeat | genre:hiphop-trap:heldout | bass:legacyNormalized.kick | synthetic | 0.020 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:hiphop-trap:heldout | bass:tracker.kick | synthetic | 0.000 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:hiphop-trap:real | bass:bassBump | tapped | - | 0.100 | unavailable (report-only) |
| bass.kickLeakPerBeat | genre:hiphop-trap:real | bass:gateInput | tapped | - | 0.100 | unavailable (report-only) |
| bass.kickLeakPerBeat | genre:hiphop-trap:real | bass:hubKick | tapped | - | 0.100 | unavailable (report-only) |
| bass.kickLeakPerBeat | genre:hiphop-trap:real | bass:legacyNormalized.bump | tapped | - | 0.100 | unavailable (report-only) |
| bass.kickLeakPerBeat | genre:hiphop-trap:real | bass:legacyNormalized.kick | tapped | - | 0.100 | unavailable (report-only) |
| bass.kickLeakPerBeat | genre:hiphop-trap:real | bass:tracker.kick | tapped | - | 0.100 | unavailable (report-only) |
| bass.kickLeakPerBeat | genre:hiphop-trap:tuning | bass:bassBump | synthetic | 0.114 | 0.100 | fail (report-only) |
| bass.kickLeakPerBeat | genre:hiphop-trap:tuning | bass:gateInput | synthetic | 0.038 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:hiphop-trap:tuning | bass:hubKick | synthetic | 0.400 | 0.100 | fail (report-only) |
| bass.kickLeakPerBeat | genre:hiphop-trap:tuning | bass:legacyNormalized.bump | synthetic | 0.029 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:hiphop-trap:tuning | bass:legacyNormalized.kick | synthetic | 0.057 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:hiphop-trap:tuning | bass:tracker.kick | synthetic | 0.000 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:house-techno:heldout | bass:bassBump | synthetic | 0.130 | 0.100 | fail (report-only) |
| bass.kickLeakPerBeat | genre:house-techno:heldout | bass:gateInput | synthetic | 0.078 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:house-techno:heldout | bass:hubKick | synthetic | 1.511 | 0.100 | fail (report-only) |
| bass.kickLeakPerBeat | genre:house-techno:heldout | bass:legacyNormalized.bump | synthetic | 0.042 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:house-techno:heldout | bass:legacyNormalized.kick | synthetic | 0.047 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:house-techno:heldout | bass:tracker.kick | synthetic | 0.000 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:house-techno:real | bass:bassBump | tapped | 0.036 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:house-techno:real | bass:gateInput | tapped | 0.116 | 0.100 | fail (report-only) |
| bass.kickLeakPerBeat | genre:house-techno:real | bass:hubKick | tapped | 0.719 | 0.100 | fail (report-only) |
| bass.kickLeakPerBeat | genre:house-techno:real | bass:legacyNormalized.bump | tapped | 0.030 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:house-techno:real | bass:legacyNormalized.kick | tapped | 0.045 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:house-techno:real | bass:tracker.kick | tapped | 0.052 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:house-techno:tuning | bass:bassBump | synthetic | 0.088 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:house-techno:tuning | bass:gateInput | synthetic | 0.035 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:house-techno:tuning | bass:hubKick | synthetic | 0.229 | 0.100 | fail (report-only) |
| bass.kickLeakPerBeat | genre:house-techno:tuning | bass:legacyNormalized.bump | synthetic | 0.035 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:house-techno:tuning | bass:legacyNormalized.kick | synthetic | 0.018 | 0.100 | pass (report-only) |
| bass.kickLeakPerBeat | genre:house-techno:tuning | bass:tracker.kick | synthetic | 0.035 | 0.100 | pass (report-only) |
| bass.lagMedianMs | bass-dnb-heldout-loud.wav | bass:bassBump | synthetic | 31.6 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-heldout-loud.wav | bass:gateInput | synthetic | 25.2 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-heldout-loud.wav | bass:hubBassline | synthetic | - | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-heldout-loud.wav | bass:hubKick | synthetic | 34.5 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-heldout-loud.wav | bass:legacyNormalized.bassline | synthetic | 23.6 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-heldout-loud.wav | bass:legacyNormalized.bump | synthetic | 42.2 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-heldout-loud.wav | bass:legacyNormalized.kick | synthetic | 33.7 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-heldout-loud.wav | bass:tracker.bassline | synthetic | 12.6 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-heldout-loud.wav | bass:tracker.kick | synthetic | 30.0 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-heldout-short.wav | bass:bassBump | synthetic | 38.8 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-heldout-short.wav | bass:gateInput | synthetic | 22.3 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-heldout-short.wav | bass:hubBassline | synthetic | - | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-heldout-short.wav | bass:hubKick | synthetic | 27.9 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-heldout-short.wav | bass:legacyNormalized.bassline | synthetic | - | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-heldout-short.wav | bass:legacyNormalized.bump | synthetic | 35.7 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-heldout-short.wav | bass:legacyNormalized.kick | synthetic | 25.8 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-heldout-short.wav | bass:tracker.bassline | synthetic | 13.5 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-heldout-short.wav | bass:tracker.kick | synthetic | 30.2 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-heldout.wav | bass:bassBump | synthetic | 31.6 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-heldout.wav | bass:gateInput | synthetic | 24.4 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-heldout.wav | bass:hubBassline | synthetic | - | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-heldout.wav | bass:hubKick | synthetic | 34.7 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-heldout.wav | bass:legacyNormalized.bassline | synthetic | 23.6 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-heldout.wav | bass:legacyNormalized.bump | synthetic | 39.5 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-heldout.wav | bass:legacyNormalized.kick | synthetic | 34.7 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-heldout.wav | bass:tracker.bassline | synthetic | 15.8 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-heldout.wav | bass:tracker.kick | synthetic | 30.2 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-tuning-loud.wav | bass:bassBump | synthetic | 25.3 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-tuning-loud.wav | bass:gateInput | synthetic | 23.0 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-tuning-loud.wav | bass:hubBassline | synthetic | - | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-tuning-loud.wav | bass:hubKick | synthetic | 36.2 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-tuning-loud.wav | bass:legacyNormalized.bassline | synthetic | 12.9 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-tuning-loud.wav | bass:legacyNormalized.bump | synthetic | 42.0 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-tuning-loud.wav | bass:legacyNormalized.kick | synthetic | 35.6 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-tuning-loud.wav | bass:tracker.bassline | synthetic | 28.3 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-tuning-loud.wav | bass:tracker.kick | synthetic | 35.7 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-tuning.wav | bass:bassBump | synthetic | 27.0 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-tuning.wav | bass:gateInput | synthetic | 21.8 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-tuning.wav | bass:hubBassline | synthetic | - | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-tuning.wav | bass:hubKick | synthetic | 35.9 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-tuning.wav | bass:legacyNormalized.bassline | synthetic | 17.5 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-tuning.wav | bass:legacyNormalized.bump | synthetic | 44.8 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-tuning.wav | bass:legacyNormalized.kick | synthetic | 35.6 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-tuning.wav | bass:tracker.bassline | synthetic | 30.7 | - | pass (report-only) |
| bass.lagMedianMs | bass-dnb-tuning.wav | bass:tracker.kick | synthetic | 36.0 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-heldout-loud.wav | bass:bassBump | synthetic | 33.3 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-heldout-loud.wav | bass:gateInput | synthetic | 20.5 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-heldout-loud.wav | bass:hubBassline | synthetic | - | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-heldout-loud.wav | bass:hubKick | synthetic | 42.6 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-heldout-loud.wav | bass:legacyNormalized.bassline | synthetic | - | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-heldout-loud.wav | bass:legacyNormalized.bump | synthetic | 36.4 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-heldout-loud.wav | bass:legacyNormalized.kick | synthetic | 42.5 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-heldout-loud.wav | bass:tracker.bassline | synthetic | - | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-heldout-loud.wav | bass:tracker.kick | synthetic | 29.5 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-heldout-short.wav | bass:bassBump | synthetic | 35.7 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-heldout-short.wav | bass:gateInput | synthetic | 19.0 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-heldout-short.wav | bass:hubBassline | synthetic | 16.2 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-heldout-short.wav | bass:hubKick | synthetic | 32.9 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-heldout-short.wav | bass:legacyNormalized.bassline | synthetic | - | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-heldout-short.wav | bass:legacyNormalized.bump | synthetic | 38.0 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-heldout-short.wav | bass:legacyNormalized.kick | synthetic | 32.9 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-heldout-short.wav | bass:tracker.bassline | synthetic | -43.1 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-heldout-short.wav | bass:tracker.kick | synthetic | 28.1 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-heldout.wav | bass:bassBump | synthetic | 33.3 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-heldout.wav | bass:gateInput | synthetic | 20.5 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-heldout.wav | bass:hubBassline | synthetic | - | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-heldout.wav | bass:hubKick | synthetic | 37.3 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-heldout.wav | bass:legacyNormalized.bassline | synthetic | 11.5 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-heldout.wav | bass:legacyNormalized.bump | synthetic | 34.3 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-heldout.wav | bass:legacyNormalized.kick | synthetic | 42.6 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-heldout.wav | bass:tracker.bassline | synthetic | - | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-heldout.wav | bass:tracker.kick | synthetic | 29.5 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-tuning-loud.wav | bass:bassBump | synthetic | 26.2 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-tuning-loud.wav | bass:gateInput | synthetic | 21.4 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-tuning-loud.wav | bass:hubBassline | synthetic | 14.3 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-tuning-loud.wav | bass:hubKick | synthetic | 38.1 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-tuning-loud.wav | bass:legacyNormalized.bassline | synthetic | 14.3 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-tuning-loud.wav | bass:legacyNormalized.bump | synthetic | 35.7 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-tuning-loud.wav | bass:legacyNormalized.kick | synthetic | 38.1 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-tuning-loud.wav | bass:tracker.bassline | synthetic | 2.9 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-tuning-loud.wav | bass:tracker.kick | synthetic | 35.0 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-tuning.wav | bass:bassBump | synthetic | 26.2 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-tuning.wav | bass:gateInput | synthetic | 21.4 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-tuning.wav | bass:hubBassline | synthetic | 14.3 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-tuning.wav | bass:hubKick | synthetic | 38.1 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-tuning.wav | bass:legacyNormalized.bassline | synthetic | 17.9 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-tuning.wav | bass:legacyNormalized.bump | synthetic | 35.7 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-tuning.wav | bass:legacyNormalized.kick | synthetic | 36.9 | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-tuning.wav | bass:tracker.bassline | synthetic | - | - | pass (report-only) |
| bass.lagMedianMs | bass-dubstep-tuning.wav | bass:tracker.kick | synthetic | 35.0 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-heldout-loud.wav | bass:bassBump | synthetic | 42.7 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-heldout-loud.wav | bass:gateInput | synthetic | 27.4 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-heldout-loud.wav | bass:hubBassline | synthetic | - | - | pass (report-only) |
| bass.lagMedianMs | bass-house-heldout-loud.wav | bass:hubKick | synthetic | 32.3 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-heldout-loud.wav | bass:legacyNormalized.bassline | synthetic | 16.1 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-heldout-loud.wav | bass:legacyNormalized.bump | synthetic | 43.5 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-heldout-loud.wav | bass:legacyNormalized.kick | synthetic | 32.3 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-heldout-loud.wav | bass:tracker.bassline | synthetic | 15.8 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-heldout-loud.wav | bass:tracker.kick | synthetic | 30.2 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-heldout-short.wav | bass:bassBump | synthetic | 32.5 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-heldout-short.wav | bass:gateInput | synthetic | 27.2 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-heldout-short.wav | bass:hubBassline | synthetic | - | - | pass (report-only) |
| bass.lagMedianMs | bass-house-heldout-short.wav | bass:hubKick | synthetic | 32.3 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-heldout-short.wav | bass:legacyNormalized.bassline | synthetic | 29.0 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-heldout-short.wav | bass:legacyNormalized.bump | synthetic | 32.3 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-heldout-short.wav | bass:legacyNormalized.kick | synthetic | 36.8 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-heldout-short.wav | bass:tracker.bassline | synthetic | 17.7 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-heldout-short.wav | bass:tracker.kick | synthetic | 30.3 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-heldout.wav | bass:bassBump | synthetic | 42.7 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-heldout.wav | bass:gateInput | synthetic | 26.1 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-heldout.wav | bass:hubBassline | synthetic | - | - | pass (report-only) |
| bass.lagMedianMs | bass-house-heldout.wav | bass:hubKick | synthetic | 34.4 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-heldout.wav | bass:legacyNormalized.bassline | synthetic | - | - | pass (report-only) |
| bass.lagMedianMs | bass-house-heldout.wav | bass:legacyNormalized.bump | synthetic | 43.0 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-heldout.wav | bass:legacyNormalized.kick | synthetic | 36.6 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-heldout.wav | bass:tracker.bassline | synthetic | 12.6 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-heldout.wav | bass:tracker.kick | synthetic | 30.2 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-tuning-loud.wav | bass:bassBump | synthetic | 32.1 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-tuning-loud.wav | bass:gateInput | synthetic | 23.8 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-tuning-loud.wav | bass:hubBassline | synthetic | - | - | pass (report-only) |
| bass.lagMedianMs | bass-house-tuning-loud.wav | bass:hubKick | synthetic | 38.1 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-tuning-loud.wav | bass:legacyNormalized.bassline | synthetic | 26.2 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-tuning-loud.wav | bass:legacyNormalized.bump | synthetic | 39.3 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-tuning-loud.wav | bass:legacyNormalized.kick | synthetic | 38.1 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-tuning-loud.wav | bass:tracker.bassline | synthetic | 20.0 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-tuning-loud.wav | bass:tracker.kick | synthetic | 34.8 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-tuning.wav | bass:bassBump | synthetic | 33.3 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-tuning.wav | bass:gateInput | synthetic | 21.4 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-tuning.wav | bass:hubBassline | synthetic | - | - | pass (report-only) |
| bass.lagMedianMs | bass-house-tuning.wav | bass:hubKick | synthetic | 35.7 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-tuning.wav | bass:legacyNormalized.bassline | synthetic | 26.2 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-tuning.wav | bass:legacyNormalized.bump | synthetic | 45.2 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-tuning.wav | bass:legacyNormalized.kick | synthetic | 35.7 | - | pass (report-only) |
| bass.lagMedianMs | bass-house-tuning.wav | bass:tracker.bassline | synthetic | - | - | pass (report-only) |
| bass.lagMedianMs | bass-house-tuning.wav | bass:tracker.kick | synthetic | 34.3 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-heldout-loud.wav | bass:bassBump | synthetic | 36.9 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-heldout-loud.wav | bass:gateInput | synthetic | 23.8 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-heldout-loud.wav | bass:hubBassline | synthetic | 19.0 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-heldout-loud.wav | bass:hubKick | synthetic | 40.5 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-heldout-loud.wav | bass:legacyNormalized.bassline | synthetic | - | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-heldout-loud.wav | bass:legacyNormalized.bump | synthetic | 40.5 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-heldout-loud.wav | bass:legacyNormalized.kick | synthetic | 38.1 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-heldout-loud.wav | bass:tracker.bassline | synthetic | -12.9 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-heldout-loud.wav | bass:tracker.kick | synthetic | 30.7 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-heldout-short.wav | bass:bassBump | synthetic | 33.3 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-heldout-short.wav | bass:gateInput | synthetic | 21.4 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-heldout-short.wav | bass:hubBassline | synthetic | 9.5 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-heldout-short.wav | bass:hubKick | synthetic | 38.1 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-heldout-short.wav | bass:legacyNormalized.bassline | synthetic | - | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-heldout-short.wav | bass:legacyNormalized.bump | synthetic | 38.1 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-heldout-short.wav | bass:legacyNormalized.kick | synthetic | 38.1 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-heldout-short.wav | bass:tracker.bassline | synthetic | - | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-heldout-short.wav | bass:tracker.kick | synthetic | 30.0 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-heldout.wav | bass:bassBump | synthetic | 33.3 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-heldout.wav | bass:gateInput | synthetic | 22.6 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-heldout.wav | bass:hubBassline | synthetic | 19.0 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-heldout.wav | bass:hubKick | synthetic | 36.9 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-heldout.wav | bass:legacyNormalized.bassline | synthetic | - | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-heldout.wav | bass:legacyNormalized.bump | synthetic | 38.1 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-heldout.wav | bass:legacyNormalized.kick | synthetic | 36.9 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-heldout.wav | bass:tracker.bassline | synthetic | -12.9 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-heldout.wav | bass:tracker.kick | synthetic | 31.4 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-tuning-loud.wav | bass:bassBump | synthetic | 40.5 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-tuning-loud.wav | bass:gateInput | synthetic | 23.8 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-tuning-loud.wav | bass:hubBassline | synthetic | 9.5 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-tuning-loud.wav | bass:hubKick | synthetic | 35.7 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-tuning-loud.wav | bass:legacyNormalized.bassline | synthetic | 14.3 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-tuning-loud.wav | bass:legacyNormalized.bump | synthetic | 40.5 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-tuning-loud.wav | bass:legacyNormalized.kick | synthetic | 35.7 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-tuning-loud.wav | bass:tracker.bassline | synthetic | -12.9 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-tuning-loud.wav | bass:tracker.kick | synthetic | 36.4 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-tuning.wav | bass:bassBump | synthetic | 40.5 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-tuning.wav | bass:gateInput | synthetic | 22.6 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-tuning.wav | bass:hubBassline | synthetic | 11.9 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-tuning.wav | bass:hubKick | synthetic | 35.7 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-tuning.wav | bass:legacyNormalized.bassline | synthetic | 38.1 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-tuning.wav | bass:legacyNormalized.bump | synthetic | 40.5 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-tuning.wav | bass:legacyNormalized.kick | synthetic | 35.7 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-tuning.wav | bass:tracker.bassline | synthetic | -11.4 | - | pass (report-only) |
| bass.lagMedianMs | bass-trap-tuning.wav | bass:tracker.kick | synthetic | 35.7 | - | pass (report-only) |
| bass.lagMedianMs | fredagain1.wav | bass:bassBump | tapped | 20.0 | - | pass (report-only) |
| bass.lagMedianMs | fredagain1.wav | bass:gateInput | tapped | -10.0 | - | pass (report-only) |
| bass.lagMedianMs | fredagain1.wav | bass:hubBassline | tapped | - | - | pass (report-only) |
| bass.lagMedianMs | fredagain1.wav | bass:hubKick | tapped | 1.3 | - | pass (report-only) |
| bass.lagMedianMs | fredagain1.wav | bass:legacyNormalized.bassline | tapped | - | - | pass (report-only) |
| bass.lagMedianMs | fredagain1.wav | bass:legacyNormalized.bump | tapped | 24.7 | - | pass (report-only) |
| bass.lagMedianMs | fredagain1.wav | bass:legacyNormalized.kick | tapped | 1.3 | - | pass (report-only) |
| bass.lagMedianMs | fredagain1.wav | bass:tracker.bassline | tapped | - | - | pass (report-only) |
| bass.lagMedianMs | fredagain1.wav | bass:tracker.kick | tapped | 16.0 | - | pass (report-only) |
| bass.lagMedianMs | fredagain2.wav | bass:bassBump | tapped | 22.0 | - | pass (report-only) |
| bass.lagMedianMs | fredagain2.wav | bass:gateInput | tapped | 13.3 | - | pass (report-only) |
| bass.lagMedianMs | fredagain2.wav | bass:hubBassline | tapped | - | - | pass (report-only) |
| bass.lagMedianMs | fredagain2.wav | bass:hubKick | tapped | 9.3 | - | pass (report-only) |
| bass.lagMedianMs | fredagain2.wav | bass:legacyNormalized.bassline | tapped | - | - | pass (report-only) |
| bass.lagMedianMs | fredagain2.wav | bass:legacyNormalized.bump | tapped | 31.7 | - | pass (report-only) |
| bass.lagMedianMs | fredagain2.wav | bass:legacyNormalized.kick | tapped | 18.0 | - | pass (report-only) |
| bass.lagMedianMs | fredagain2.wav | bass:tracker.bassline | tapped | - | - | pass (report-only) |
| bass.lagMedianMs | fredagain2.wav | bass:tracker.kick | tapped | 22.0 | - | pass (report-only) |
| bass.lagMedianMs | genre:drum-and-bass:heldout | bass:bassBump | synthetic | 34.0 | - | pass (report-only) |
| bass.lagMedianMs | genre:drum-and-bass:heldout | bass:gateInput | synthetic | 24.0 | - | pass (report-only) |
| bass.lagMedianMs | genre:drum-and-bass:heldout | bass:hubBassline | synthetic | - | - | pass (report-only) |
| bass.lagMedianMs | genre:drum-and-bass:heldout | bass:hubKick | synthetic | 32.4 | - | pass (report-only) |
| bass.lagMedianMs | genre:drum-and-bass:heldout | bass:legacyNormalized.bassline | synthetic | 23.6 | - | pass (report-only) |
| bass.lagMedianMs | genre:drum-and-bass:heldout | bass:legacyNormalized.bump | synthetic | 39.1 | - | pass (report-only) |
| bass.lagMedianMs | genre:drum-and-bass:heldout | bass:legacyNormalized.kick | synthetic | 31.4 | - | pass (report-only) |
| bass.lagMedianMs | genre:drum-and-bass:heldout | bass:tracker.bassline | synthetic | 14.0 | - | pass (report-only) |
| bass.lagMedianMs | genre:drum-and-bass:heldout | bass:tracker.kick | synthetic | 30.2 | - | pass (report-only) |
| bass.lagMedianMs | genre:drum-and-bass:real | bass:bassBump | tapped | - | - | unavailable (report-only) |
| bass.lagMedianMs | genre:drum-and-bass:real | bass:gateInput | tapped | - | - | unavailable (report-only) |
| bass.lagMedianMs | genre:drum-and-bass:real | bass:hubBassline | tapped | - | - | unavailable (report-only) |
| bass.lagMedianMs | genre:drum-and-bass:real | bass:hubKick | tapped | - | - | unavailable (report-only) |
| bass.lagMedianMs | genre:drum-and-bass:real | bass:legacyNormalized.bassline | tapped | - | - | unavailable (report-only) |
| bass.lagMedianMs | genre:drum-and-bass:real | bass:legacyNormalized.bump | tapped | - | - | unavailable (report-only) |
| bass.lagMedianMs | genre:drum-and-bass:real | bass:legacyNormalized.kick | tapped | - | - | unavailable (report-only) |
| bass.lagMedianMs | genre:drum-and-bass:real | bass:tracker.bassline | tapped | - | - | unavailable (report-only) |
| bass.lagMedianMs | genre:drum-and-bass:real | bass:tracker.kick | tapped | - | - | unavailable (report-only) |
| bass.lagMedianMs | genre:drum-and-bass:tuning | bass:bassBump | synthetic | 26.1 | - | pass (report-only) |
| bass.lagMedianMs | genre:drum-and-bass:tuning | bass:gateInput | synthetic | 22.4 | - | pass (report-only) |
| bass.lagMedianMs | genre:drum-and-bass:tuning | bass:hubBassline | synthetic | - | - | pass (report-only) |
| bass.lagMedianMs | genre:drum-and-bass:tuning | bass:hubKick | synthetic | 36.1 | - | pass (report-only) |
| bass.lagMedianMs | genre:drum-and-bass:tuning | bass:legacyNormalized.bassline | synthetic | 15.2 | - | pass (report-only) |
| bass.lagMedianMs | genre:drum-and-bass:tuning | bass:legacyNormalized.bump | synthetic | 43.4 | - | pass (report-only) |
| bass.lagMedianMs | genre:drum-and-bass:tuning | bass:legacyNormalized.kick | synthetic | 35.6 | - | pass (report-only) |
| bass.lagMedianMs | genre:drum-and-bass:tuning | bass:tracker.bassline | synthetic | 29.5 | - | pass (report-only) |
| bass.lagMedianMs | genre:drum-and-bass:tuning | bass:tracker.kick | synthetic | 35.9 | - | pass (report-only) |
| bass.lagMedianMs | genre:dubstep-bass:heldout | bass:bassBump | synthetic | 34.1 | - | pass (report-only) |
| bass.lagMedianMs | genre:dubstep-bass:heldout | bass:gateInput | synthetic | 20.0 | - | pass (report-only) |
| bass.lagMedianMs | genre:dubstep-bass:heldout | bass:hubBassline | synthetic | 16.2 | - | pass (report-only) |
| bass.lagMedianMs | genre:dubstep-bass:heldout | bass:hubKick | synthetic | 37.6 | - | pass (report-only) |
| bass.lagMedianMs | genre:dubstep-bass:heldout | bass:legacyNormalized.bassline | synthetic | 11.5 | - | pass (report-only) |
| bass.lagMedianMs | genre:dubstep-bass:heldout | bass:legacyNormalized.bump | synthetic | 36.2 | - | pass (report-only) |
| bass.lagMedianMs | genre:dubstep-bass:heldout | bass:legacyNormalized.kick | synthetic | 39.3 | - | pass (report-only) |
| bass.lagMedianMs | genre:dubstep-bass:heldout | bass:tracker.bassline | synthetic | -43.1 | - | pass (report-only) |
| bass.lagMedianMs | genre:dubstep-bass:heldout | bass:tracker.kick | synthetic | 29.0 | - | pass (report-only) |
| bass.lagMedianMs | genre:dubstep-bass:real | bass:bassBump | tapped | - | - | unavailable (report-only) |
| bass.lagMedianMs | genre:dubstep-bass:real | bass:gateInput | tapped | - | - | unavailable (report-only) |
| bass.lagMedianMs | genre:dubstep-bass:real | bass:hubBassline | tapped | - | - | unavailable (report-only) |
| bass.lagMedianMs | genre:dubstep-bass:real | bass:hubKick | tapped | - | - | unavailable (report-only) |
| bass.lagMedianMs | genre:dubstep-bass:real | bass:legacyNormalized.bassline | tapped | - | - | unavailable (report-only) |
| bass.lagMedianMs | genre:dubstep-bass:real | bass:legacyNormalized.bump | tapped | - | - | unavailable (report-only) |
| bass.lagMedianMs | genre:dubstep-bass:real | bass:legacyNormalized.kick | tapped | - | - | unavailable (report-only) |
| bass.lagMedianMs | genre:dubstep-bass:real | bass:tracker.bassline | tapped | - | - | unavailable (report-only) |
| bass.lagMedianMs | genre:dubstep-bass:real | bass:tracker.kick | tapped | - | - | unavailable (report-only) |
| bass.lagMedianMs | genre:dubstep-bass:tuning | bass:bassBump | synthetic | 26.2 | - | pass (report-only) |
| bass.lagMedianMs | genre:dubstep-bass:tuning | bass:gateInput | synthetic | 21.4 | - | pass (report-only) |
| bass.lagMedianMs | genre:dubstep-bass:tuning | bass:hubBassline | synthetic | 14.3 | - | pass (report-only) |
| bass.lagMedianMs | genre:dubstep-bass:tuning | bass:hubKick | synthetic | 38.1 | - | pass (report-only) |
| bass.lagMedianMs | genre:dubstep-bass:tuning | bass:legacyNormalized.bassline | synthetic | 16.1 | - | pass (report-only) |
| bass.lagMedianMs | genre:dubstep-bass:tuning | bass:legacyNormalized.bump | synthetic | 35.7 | - | pass (report-only) |
| bass.lagMedianMs | genre:dubstep-bass:tuning | bass:legacyNormalized.kick | synthetic | 37.5 | - | pass (report-only) |
| bass.lagMedianMs | genre:dubstep-bass:tuning | bass:tracker.bassline | synthetic | 2.9 | - | pass (report-only) |
| bass.lagMedianMs | genre:dubstep-bass:tuning | bass:tracker.kick | synthetic | 35.0 | - | pass (report-only) |
| bass.lagMedianMs | genre:hiphop-trap:heldout | bass:bassBump | synthetic | 34.5 | - | pass (report-only) |
| bass.lagMedianMs | genre:hiphop-trap:heldout | bass:gateInput | synthetic | 22.6 | - | pass (report-only) |
| bass.lagMedianMs | genre:hiphop-trap:heldout | bass:hubBassline | synthetic | 15.9 | - | pass (report-only) |
| bass.lagMedianMs | genre:hiphop-trap:heldout | bass:hubKick | synthetic | 38.5 | - | pass (report-only) |
| bass.lagMedianMs | genre:hiphop-trap:heldout | bass:legacyNormalized.bassline | synthetic | - | - | pass (report-only) |
| bass.lagMedianMs | genre:hiphop-trap:heldout | bass:legacyNormalized.bump | synthetic | 38.9 | - | pass (report-only) |
| bass.lagMedianMs | genre:hiphop-trap:heldout | bass:legacyNormalized.kick | synthetic | 37.7 | - | pass (report-only) |
| bass.lagMedianMs | genre:hiphop-trap:heldout | bass:tracker.bassline | synthetic | -12.9 | - | pass (report-only) |
| bass.lagMedianMs | genre:hiphop-trap:heldout | bass:tracker.kick | synthetic | 30.7 | - | pass (report-only) |
| bass.lagMedianMs | genre:hiphop-trap:real | bass:bassBump | tapped | - | - | unavailable (report-only) |
| bass.lagMedianMs | genre:hiphop-trap:real | bass:gateInput | tapped | - | - | unavailable (report-only) |
| bass.lagMedianMs | genre:hiphop-trap:real | bass:hubBassline | tapped | - | - | unavailable (report-only) |
| bass.lagMedianMs | genre:hiphop-trap:real | bass:hubKick | tapped | - | - | unavailable (report-only) |
| bass.lagMedianMs | genre:hiphop-trap:real | bass:legacyNormalized.bassline | tapped | - | - | unavailable (report-only) |
| bass.lagMedianMs | genre:hiphop-trap:real | bass:legacyNormalized.bump | tapped | - | - | unavailable (report-only) |
| bass.lagMedianMs | genre:hiphop-trap:real | bass:legacyNormalized.kick | tapped | - | - | unavailable (report-only) |
| bass.lagMedianMs | genre:hiphop-trap:real | bass:tracker.bassline | tapped | - | - | unavailable (report-only) |
| bass.lagMedianMs | genre:hiphop-trap:real | bass:tracker.kick | tapped | - | - | unavailable (report-only) |
| bass.lagMedianMs | genre:hiphop-trap:tuning | bass:bassBump | synthetic | 40.5 | - | pass (report-only) |
| bass.lagMedianMs | genre:hiphop-trap:tuning | bass:gateInput | synthetic | 23.2 | - | pass (report-only) |
| bass.lagMedianMs | genre:hiphop-trap:tuning | bass:hubBassline | synthetic | 10.7 | - | pass (report-only) |
| bass.lagMedianMs | genre:hiphop-trap:tuning | bass:hubKick | synthetic | 35.7 | - | pass (report-only) |
| bass.lagMedianMs | genre:hiphop-trap:tuning | bass:legacyNormalized.bassline | synthetic | 26.2 | - | pass (report-only) |
| bass.lagMedianMs | genre:hiphop-trap:tuning | bass:legacyNormalized.bump | synthetic | 40.5 | - | pass (report-only) |
| bass.lagMedianMs | genre:hiphop-trap:tuning | bass:legacyNormalized.kick | synthetic | 35.7 | - | pass (report-only) |
| bass.lagMedianMs | genre:hiphop-trap:tuning | bass:tracker.bassline | synthetic | -12.1 | - | pass (report-only) |
| bass.lagMedianMs | genre:hiphop-trap:tuning | bass:tracker.kick | synthetic | 36.1 | - | pass (report-only) |
| bass.lagMedianMs | genre:house-techno:heldout | bass:bassBump | synthetic | 39.3 | - | pass (report-only) |
| bass.lagMedianMs | genre:house-techno:heldout | bass:gateInput | synthetic | 26.9 | - | pass (report-only) |
| bass.lagMedianMs | genre:house-techno:heldout | bass:hubBassline | synthetic | - | - | pass (report-only) |
| bass.lagMedianMs | genre:house-techno:heldout | bass:hubKick | synthetic | 33.0 | - | pass (report-only) |
| bass.lagMedianMs | genre:house-techno:heldout | bass:legacyNormalized.bassline | synthetic | 22.6 | - | pass (report-only) |
| bass.lagMedianMs | genre:house-techno:heldout | bass:legacyNormalized.bump | synthetic | 39.6 | - | pass (report-only) |
| bass.lagMedianMs | genre:house-techno:heldout | bass:legacyNormalized.kick | synthetic | 35.2 | - | pass (report-only) |
| bass.lagMedianMs | genre:house-techno:heldout | bass:tracker.bassline | synthetic | 15.4 | - | pass (report-only) |
| bass.lagMedianMs | genre:house-techno:heldout | bass:tracker.kick | synthetic | 30.2 | - | pass (report-only) |
| bass.lagMedianMs | genre:house-techno:real | bass:bassBump | tapped | 21.0 | - | pass (report-only) |
| bass.lagMedianMs | genre:house-techno:real | bass:gateInput | tapped | 1.7 | - | pass (report-only) |
| bass.lagMedianMs | genre:house-techno:real | bass:hubBassline | tapped | - | - | pass (report-only) |
| bass.lagMedianMs | genre:house-techno:real | bass:hubKick | tapped | 5.3 | - | pass (report-only) |
| bass.lagMedianMs | genre:house-techno:real | bass:legacyNormalized.bassline | tapped | - | - | pass (report-only) |
| bass.lagMedianMs | genre:house-techno:real | bass:legacyNormalized.bump | tapped | 28.2 | - | pass (report-only) |
| bass.lagMedianMs | genre:house-techno:real | bass:legacyNormalized.kick | tapped | 9.7 | - | pass (report-only) |
| bass.lagMedianMs | genre:house-techno:real | bass:tracker.bassline | tapped | - | - | pass (report-only) |
| bass.lagMedianMs | genre:house-techno:real | bass:tracker.kick | tapped | 19.0 | - | pass (report-only) |
| bass.lagMedianMs | genre:house-techno:tuning | bass:bassBump | synthetic | 32.7 | - | pass (report-only) |
| bass.lagMedianMs | genre:house-techno:tuning | bass:gateInput | synthetic | 22.6 | - | pass (report-only) |
| bass.lagMedianMs | genre:house-techno:tuning | bass:hubBassline | synthetic | - | - | pass (report-only) |
| bass.lagMedianMs | genre:house-techno:tuning | bass:hubKick | synthetic | 36.9 | - | pass (report-only) |
| bass.lagMedianMs | genre:house-techno:tuning | bass:legacyNormalized.bassline | synthetic | 26.2 | - | pass (report-only) |
| bass.lagMedianMs | genre:house-techno:tuning | bass:legacyNormalized.bump | synthetic | 42.3 | - | pass (report-only) |
| bass.lagMedianMs | genre:house-techno:tuning | bass:legacyNormalized.kick | synthetic | 36.9 | - | pass (report-only) |
| bass.lagMedianMs | genre:house-techno:tuning | bass:tracker.bassline | synthetic | 20.0 | - | pass (report-only) |
| bass.lagMedianMs | genre:house-techno:tuning | bass:tracker.kick | synthetic | 34.5 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-heldout-loud.wav | bass:bassBump | synthetic | 50.0 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-heldout-loud.wav | bass:gateInput | synthetic | 33.7 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-heldout-loud.wav | bass:hubBassline | synthetic | - | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-heldout-loud.wav | bass:hubKick | synthetic | 48.4 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-heldout-loud.wav | bass:legacyNormalized.bassline | synthetic | 23.6 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-heldout-loud.wav | bass:legacyNormalized.bump | synthetic | 50.0 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-heldout-loud.wav | bass:legacyNormalized.kick | synthetic | 45.0 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-heldout-loud.wav | bass:tracker.bassline | synthetic | 33.3 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-heldout-loud.wav | bass:tracker.kick | synthetic | 36.5 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-heldout-short.wav | bass:bassBump | synthetic | 49.2 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-heldout-short.wav | bass:gateInput | synthetic | 31.0 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-heldout-short.wav | bass:hubBassline | synthetic | - | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-heldout-short.wav | bass:hubKick | synthetic | 39.5 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-heldout-short.wav | bass:legacyNormalized.bassline | synthetic | - | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-heldout-short.wav | bass:legacyNormalized.bump | synthetic | 49.2 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-heldout-short.wav | bass:legacyNormalized.kick | synthetic | 27.9 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-heldout-short.wav | bass:tracker.bassline | synthetic | 34.7 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-heldout-short.wav | bass:tracker.kick | synthetic | 36.3 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-heldout.wav | bass:bassBump | synthetic | 50.0 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-heldout.wav | bass:gateInput | synthetic | 32.9 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-heldout.wav | bass:hubBassline | synthetic | - | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-heldout.wav | bass:hubKick | synthetic | 45.0 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-heldout.wav | bass:legacyNormalized.bassline | synthetic | 23.6 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-heldout.wav | bass:legacyNormalized.bump | synthetic | 50.0 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-heldout.wav | bass:legacyNormalized.kick | synthetic | 45.0 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-heldout.wav | bass:tracker.bassline | synthetic | 34.2 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-heldout.wav | bass:tracker.kick | synthetic | 36.5 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-tuning-loud.wav | bass:bassBump | synthetic | 48.9 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-tuning-loud.wav | bass:gateInput | synthetic | 31.6 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-tuning-loud.wav | bass:hubBassline | synthetic | - | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-tuning-loud.wav | bass:hubKick | synthetic | 47.1 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-tuning-loud.wav | bass:legacyNormalized.bassline | synthetic | 14.9 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-tuning-loud.wav | bass:legacyNormalized.bump | synthetic | 50.0 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-tuning-loud.wav | bass:legacyNormalized.kick | synthetic | 46.6 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-tuning-loud.wav | bass:tracker.bassline | synthetic | 39.3 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-tuning-loud.wav | bass:tracker.kick | synthetic | 40.3 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-tuning.wav | bass:bassBump | synthetic | 48.9 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-tuning.wav | bass:gateInput | synthetic | 31.0 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-tuning.wav | bass:hubBassline | synthetic | - | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-tuning.wav | bass:hubKick | synthetic | 46.6 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-tuning.wav | bass:legacyNormalized.bassline | synthetic | 24.1 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-tuning.wav | bass:legacyNormalized.bump | synthetic | 50.0 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-tuning.wav | bass:legacyNormalized.kick | synthetic | 46.6 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-tuning.wav | bass:tracker.bassline | synthetic | 37.9 | - | pass (report-only) |
| bass.lagP95Ms | bass-dnb-tuning.wav | bass:tracker.kick | synthetic | 40.3 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-heldout-loud.wav | bass:bassBump | synthetic | 46.0 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-heldout-loud.wav | bass:gateInput | synthetic | 31.2 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-heldout-loud.wav | bass:hubBassline | synthetic | - | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-heldout-loud.wav | bass:hubKick | synthetic | 49.8 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-heldout-loud.wav | bass:legacyNormalized.bassline | synthetic | - | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-heldout-loud.wav | bass:legacyNormalized.bump | synthetic | 47.9 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-heldout-loud.wav | bass:legacyNormalized.kick | synthetic | 49.5 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-heldout-loud.wav | bass:tracker.bassline | synthetic | - | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-heldout-loud.wav | bass:tracker.kick | synthetic | 34.6 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-heldout-short.wav | bass:bassBump | synthetic | 42.7 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-heldout-short.wav | bass:gateInput | synthetic | 26.5 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-heldout-short.wav | bass:hubBassline | synthetic | 16.2 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-heldout-short.wav | bass:hubKick | synthetic | 42.7 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-heldout-short.wav | bass:legacyNormalized.bassline | synthetic | - | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-heldout-short.wav | bass:legacyNormalized.bump | synthetic | 43.2 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-heldout-short.wav | bass:legacyNormalized.kick | synthetic | 42.7 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-heldout-short.wav | bass:tracker.bassline | synthetic | -43.1 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-heldout-short.wav | bass:tracker.kick | synthetic | 36.2 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-heldout.wav | bass:bassBump | synthetic | 41.1 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-heldout.wav | bass:gateInput | synthetic | 38.3 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-heldout.wav | bass:hubBassline | synthetic | - | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-heldout.wav | bass:hubKick | synthetic | 49.5 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-heldout.wav | bass:legacyNormalized.bassline | synthetic | 11.5 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-heldout.wav | bass:legacyNormalized.bump | synthetic | 43.2 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-heldout.wav | bass:legacyNormalized.kick | synthetic | 49.5 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-heldout.wav | bass:tracker.bassline | synthetic | - | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-heldout.wav | bass:tracker.kick | synthetic | 34.6 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-tuning-loud.wav | bass:bassBump | synthetic | 47.6 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-tuning-loud.wav | bass:gateInput | synthetic | 26.2 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-tuning-loud.wav | bass:hubBassline | synthetic | 14.3 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-tuning-loud.wav | bass:hubKick | synthetic | 47.6 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-tuning-loud.wav | bass:legacyNormalized.bassline | synthetic | 21.4 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-tuning-loud.wav | bass:legacyNormalized.bump | synthetic | 47.6 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-tuning-loud.wav | bass:legacyNormalized.kick | synthetic | 47.6 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-tuning-loud.wav | bass:tracker.bassline | synthetic | 2.9 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-tuning-loud.wav | bass:tracker.kick | synthetic | 40.0 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-tuning.wav | bass:bassBump | synthetic | 47.6 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-tuning.wav | bass:gateInput | synthetic | 35.7 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-tuning.wav | bass:hubBassline | synthetic | 14.3 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-tuning.wav | bass:hubKick | synthetic | 47.6 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-tuning.wav | bass:legacyNormalized.bassline | synthetic | 21.4 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-tuning.wav | bass:legacyNormalized.bump | synthetic | 47.6 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-tuning.wav | bass:legacyNormalized.kick | synthetic | 47.6 | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-tuning.wav | bass:tracker.bassline | synthetic | - | - | pass (report-only) |
| bass.lagP95Ms | bass-dubstep-tuning.wav | bass:tracker.kick | synthetic | 40.0 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-heldout-loud.wav | bass:bassBump | synthetic | 47.3 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-heldout-loud.wav | bass:gateInput | synthetic | 36.6 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-heldout-loud.wav | bass:hubBassline | synthetic | - | - | pass (report-only) |
| bass.lagP95Ms | bass-house-heldout-loud.wav | bass:hubKick | synthetic | 50.0 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-heldout-loud.wav | bass:legacyNormalized.bassline | synthetic | 16.1 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-heldout-loud.wav | bass:legacyNormalized.bump | synthetic | 48.4 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-heldout-loud.wav | bass:legacyNormalized.kick | synthetic | 50.0 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-heldout-loud.wav | bass:tracker.bassline | synthetic | 22.6 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-heldout-loud.wav | bass:tracker.kick | synthetic | 35.8 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-heldout-short.wav | bass:bassBump | synthetic | 45.2 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-heldout-short.wav | bass:gateInput | synthetic | 33.3 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-heldout-short.wav | bass:hubBassline | synthetic | - | - | pass (report-only) |
| bass.lagP95Ms | bass-house-heldout-short.wav | bass:hubKick | synthetic | 41.4 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-heldout-short.wav | bass:legacyNormalized.bassline | synthetic | 35.5 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-heldout-short.wav | bass:legacyNormalized.bump | synthetic | 48.4 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-heldout-short.wav | bass:legacyNormalized.kick | synthetic | 41.4 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-heldout-short.wav | bass:tracker.bassline | synthetic | 17.7 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-heldout-short.wav | bass:tracker.kick | synthetic | 36.1 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-heldout.wav | bass:bassBump | synthetic | 47.3 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-heldout.wav | bass:gateInput | synthetic | 33.3 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-heldout.wav | bass:hubBassline | synthetic | - | - | pass (report-only) |
| bass.lagP95Ms | bass-house-heldout.wav | bass:hubKick | synthetic | 50.0 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-heldout.wav | bass:legacyNormalized.bassline | synthetic | - | - | pass (report-only) |
| bass.lagP95Ms | bass-house-heldout.wav | bass:legacyNormalized.bump | synthetic | 48.4 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-heldout.wav | bass:legacyNormalized.kick | synthetic | 50.0 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-heldout.wav | bass:tracker.bassline | synthetic | 12.6 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-heldout.wav | bass:tracker.kick | synthetic | 35.8 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-tuning-loud.wav | bass:bassBump | synthetic | 47.6 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-tuning-loud.wav | bass:gateInput | synthetic | 33.3 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-tuning-loud.wav | bass:hubBassline | synthetic | - | - | pass (report-only) |
| bass.lagP95Ms | bass-house-tuning-loud.wav | bass:hubKick | synthetic | 47.6 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-tuning-loud.wav | bass:legacyNormalized.bassline | synthetic | 42.9 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-tuning-loud.wav | bass:legacyNormalized.bump | synthetic | 50.0 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-tuning-loud.wav | bass:legacyNormalized.kick | synthetic | 47.6 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-tuning-loud.wav | bass:tracker.bassline | synthetic | 20.0 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-tuning-loud.wav | bass:tracker.kick | synthetic | 40.0 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-tuning.wav | bass:bassBump | synthetic | 50.0 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-tuning.wav | bass:gateInput | synthetic | 31.0 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-tuning.wav | bass:hubBassline | synthetic | - | - | pass (report-only) |
| bass.lagP95Ms | bass-house-tuning.wav | bass:hubKick | synthetic | 47.6 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-tuning.wav | bass:legacyNormalized.bassline | synthetic | 26.2 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-tuning.wav | bass:legacyNormalized.bump | synthetic | 50.0 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-tuning.wav | bass:legacyNormalized.kick | synthetic | 47.6 | - | pass (report-only) |
| bass.lagP95Ms | bass-house-tuning.wav | bass:tracker.bassline | synthetic | - | - | pass (report-only) |
| bass.lagP95Ms | bass-house-tuning.wav | bass:tracker.kick | synthetic | 40.0 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-heldout-loud.wav | bass:bassBump | synthetic | 50.0 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-heldout-loud.wav | bass:gateInput | synthetic | 33.3 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-heldout-loud.wav | bass:hubBassline | synthetic | 40.5 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-heldout-loud.wav | bass:hubKick | synthetic | 50.0 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-heldout-loud.wav | bass:legacyNormalized.bassline | synthetic | - | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-heldout-loud.wav | bass:legacyNormalized.bump | synthetic | 50.0 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-heldout-loud.wav | bass:legacyNormalized.kick | synthetic | 50.0 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-heldout-loud.wav | bass:tracker.bassline | synthetic | -12.9 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-heldout-loud.wav | bass:tracker.kick | synthetic | 34.3 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-heldout-short.wav | bass:bassBump | synthetic | 38.1 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-heldout-short.wav | bass:gateInput | synthetic | 28.6 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-heldout-short.wav | bass:hubBassline | synthetic | 9.5 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-heldout-short.wav | bass:hubKick | synthetic | 50.0 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-heldout-short.wav | bass:legacyNormalized.bassline | synthetic | - | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-heldout-short.wav | bass:legacyNormalized.bump | synthetic | 50.0 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-heldout-short.wav | bass:legacyNormalized.kick | synthetic | 38.1 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-heldout-short.wav | bass:tracker.bassline | synthetic | - | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-heldout-short.wav | bass:tracker.kick | synthetic | 32.9 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-heldout.wav | bass:bassBump | synthetic | 50.0 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-heldout.wav | bass:gateInput | synthetic | 33.3 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-heldout.wav | bass:hubBassline | synthetic | 40.5 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-heldout.wav | bass:hubKick | synthetic | 50.0 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-heldout.wav | bass:legacyNormalized.bassline | synthetic | - | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-heldout.wav | bass:legacyNormalized.bump | synthetic | 50.0 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-heldout.wav | bass:legacyNormalized.kick | synthetic | 47.6 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-heldout.wav | bass:tracker.bassline | synthetic | -12.9 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-heldout.wav | bass:tracker.kick | synthetic | 34.3 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-tuning-loud.wav | bass:bassBump | synthetic | 47.6 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-tuning-loud.wav | bass:gateInput | synthetic | 38.1 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-tuning-loud.wav | bass:hubBassline | synthetic | 26.2 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-tuning-loud.wav | bass:hubKick | synthetic | 47.6 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-tuning-loud.wav | bass:legacyNormalized.bassline | synthetic | 38.1 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-tuning-loud.wav | bass:legacyNormalized.bump | synthetic | 50.0 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-tuning-loud.wav | bass:legacyNormalized.kick | synthetic | 47.6 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-tuning-loud.wav | bass:tracker.bassline | synthetic | -11.4 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-tuning-loud.wav | bass:tracker.kick | synthetic | 42.9 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-tuning.wav | bass:bassBump | synthetic | 50.0 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-tuning.wav | bass:gateInput | synthetic | 38.1 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-tuning.wav | bass:hubBassline | synthetic | 26.2 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-tuning.wav | bass:hubKick | synthetic | 47.6 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-tuning.wav | bass:legacyNormalized.bassline | synthetic | 38.1 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-tuning.wav | bass:legacyNormalized.bump | synthetic | 50.0 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-tuning.wav | bass:legacyNormalized.kick | synthetic | 47.6 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-tuning.wav | bass:tracker.bassline | synthetic | -8.6 | - | pass (report-only) |
| bass.lagP95Ms | bass-trap-tuning.wav | bass:tracker.kick | synthetic | 42.9 | - | pass (report-only) |
| bass.lagP95Ms | fredagain1.wav | bass:bassBump | tapped | 62.7 | - | pass (report-only) |
| bass.lagP95Ms | fredagain1.wav | bass:gateInput | tapped | 11.3 | - | pass (report-only) |
| bass.lagP95Ms | fredagain1.wav | bass:hubBassline | tapped | - | - | pass (report-only) |
| bass.lagP95Ms | fredagain1.wav | bass:hubKick | tapped | 60.0 | - | pass (report-only) |
| bass.lagP95Ms | fredagain1.wav | bass:legacyNormalized.bassline | tapped | - | - | pass (report-only) |
| bass.lagP95Ms | fredagain1.wav | bass:legacyNormalized.bump | tapped | 62.7 | - | pass (report-only) |
| bass.lagP95Ms | fredagain1.wav | bass:legacyNormalized.kick | tapped | 60.0 | - | pass (report-only) |
| bass.lagP95Ms | fredagain1.wav | bass:tracker.bassline | tapped | - | - | pass (report-only) |
| bass.lagP95Ms | fredagain1.wav | bass:tracker.kick | tapped | 50.0 | - | pass (report-only) |
| bass.lagP95Ms | fredagain2.wav | bass:bassBump | tapped | 51.3 | - | pass (report-only) |
| bass.lagP95Ms | fredagain2.wav | bass:gateInput | tapped | 56.0 | - | pass (report-only) |
| bass.lagP95Ms | fredagain2.wav | bass:hubBassline | tapped | - | - | pass (report-only) |
| bass.lagP95Ms | fredagain2.wav | bass:hubKick | tapped | 55.3 | - | pass (report-only) |
| bass.lagP95Ms | fredagain2.wav | bass:legacyNormalized.bassline | tapped | - | - | pass (report-only) |
| bass.lagP95Ms | fredagain2.wav | bass:legacyNormalized.bump | tapped | 56.0 | - | pass (report-only) |
| bass.lagP95Ms | fredagain2.wav | bass:legacyNormalized.kick | tapped | 55.3 | - | pass (report-only) |
| bass.lagP95Ms | fredagain2.wav | bass:tracker.bassline | tapped | - | - | pass (report-only) |
| bass.lagP95Ms | fredagain2.wav | bass:tracker.kick | tapped | 56.0 | - | pass (report-only) |
| bass.lagP95Ms | genre:drum-and-bass:heldout | bass:bassBump | synthetic | 49.7 | - | pass (report-only) |
| bass.lagP95Ms | genre:drum-and-bass:heldout | bass:gateInput | synthetic | 32.6 | - | pass (report-only) |
| bass.lagP95Ms | genre:drum-and-bass:heldout | bass:hubBassline | synthetic | - | - | pass (report-only) |
| bass.lagP95Ms | genre:drum-and-bass:heldout | bass:hubKick | synthetic | 44.3 | - | pass (report-only) |
| bass.lagP95Ms | genre:drum-and-bass:heldout | bass:legacyNormalized.bassline | synthetic | 23.6 | - | pass (report-only) |
| bass.lagP95Ms | genre:drum-and-bass:heldout | bass:legacyNormalized.bump | synthetic | 49.7 | - | pass (report-only) |
| bass.lagP95Ms | genre:drum-and-bass:heldout | bass:legacyNormalized.kick | synthetic | 39.3 | - | pass (report-only) |
| bass.lagP95Ms | genre:drum-and-bass:heldout | bass:tracker.bassline | synthetic | 34.0 | - | pass (report-only) |
| bass.lagP95Ms | genre:drum-and-bass:heldout | bass:tracker.kick | synthetic | 36.4 | - | pass (report-only) |
| bass.lagP95Ms | genre:drum-and-bass:real | bass:bassBump | tapped | - | - | unavailable (report-only) |
| bass.lagP95Ms | genre:drum-and-bass:real | bass:gateInput | tapped | - | - | unavailable (report-only) |
| bass.lagP95Ms | genre:drum-and-bass:real | bass:hubBassline | tapped | - | - | unavailable (report-only) |
| bass.lagP95Ms | genre:drum-and-bass:real | bass:hubKick | tapped | - | - | unavailable (report-only) |
| bass.lagP95Ms | genre:drum-and-bass:real | bass:legacyNormalized.bassline | tapped | - | - | unavailable (report-only) |
| bass.lagP95Ms | genre:drum-and-bass:real | bass:legacyNormalized.bump | tapped | - | - | unavailable (report-only) |
| bass.lagP95Ms | genre:drum-and-bass:real | bass:legacyNormalized.kick | tapped | - | - | unavailable (report-only) |
| bass.lagP95Ms | genre:drum-and-bass:real | bass:tracker.bassline | tapped | - | - | unavailable (report-only) |
| bass.lagP95Ms | genre:drum-and-bass:real | bass:tracker.kick | tapped | - | - | unavailable (report-only) |
| bass.lagP95Ms | genre:drum-and-bass:tuning | bass:bassBump | synthetic | 48.9 | - | pass (report-only) |
| bass.lagP95Ms | genre:drum-and-bass:tuning | bass:gateInput | synthetic | 31.3 | - | pass (report-only) |
| bass.lagP95Ms | genre:drum-and-bass:tuning | bass:hubBassline | synthetic | - | - | pass (report-only) |
| bass.lagP95Ms | genre:drum-and-bass:tuning | bass:hubKick | synthetic | 46.8 | - | pass (report-only) |
| bass.lagP95Ms | genre:drum-and-bass:tuning | bass:legacyNormalized.bassline | synthetic | 19.5 | - | pass (report-only) |
| bass.lagP95Ms | genre:drum-and-bass:tuning | bass:legacyNormalized.bump | synthetic | 50.0 | - | pass (report-only) |
| bass.lagP95Ms | genre:drum-and-bass:tuning | bass:legacyNormalized.kick | synthetic | 46.6 | - | pass (report-only) |
| bass.lagP95Ms | genre:drum-and-bass:tuning | bass:tracker.bassline | synthetic | 38.6 | - | pass (report-only) |
| bass.lagP95Ms | genre:drum-and-bass:tuning | bass:tracker.kick | synthetic | 40.3 | - | pass (report-only) |
| bass.lagP95Ms | genre:dubstep-bass:heldout | bass:bassBump | synthetic | 43.3 | - | pass (report-only) |
| bass.lagP95Ms | genre:dubstep-bass:heldout | bass:gateInput | synthetic | 32.0 | - | pass (report-only) |
| bass.lagP95Ms | genre:dubstep-bass:heldout | bass:hubBassline | synthetic | 16.2 | - | pass (report-only) |
| bass.lagP95Ms | genre:dubstep-bass:heldout | bass:hubKick | synthetic | 47.3 | - | pass (report-only) |
| bass.lagP95Ms | genre:dubstep-bass:heldout | bass:legacyNormalized.bassline | synthetic | 11.5 | - | pass (report-only) |
| bass.lagP95Ms | genre:dubstep-bass:heldout | bass:legacyNormalized.bump | synthetic | 44.8 | - | pass (report-only) |
| bass.lagP95Ms | genre:dubstep-bass:heldout | bass:legacyNormalized.kick | synthetic | 47.3 | - | pass (report-only) |
| bass.lagP95Ms | genre:dubstep-bass:heldout | bass:tracker.bassline | synthetic | -43.1 | - | pass (report-only) |
| bass.lagP95Ms | genre:dubstep-bass:heldout | bass:tracker.kick | synthetic | 35.2 | - | pass (report-only) |
| bass.lagP95Ms | genre:dubstep-bass:real | bass:bassBump | tapped | - | - | unavailable (report-only) |
| bass.lagP95Ms | genre:dubstep-bass:real | bass:gateInput | tapped | - | - | unavailable (report-only) |
| bass.lagP95Ms | genre:dubstep-bass:real | bass:hubBassline | tapped | - | - | unavailable (report-only) |
| bass.lagP95Ms | genre:dubstep-bass:real | bass:hubKick | tapped | - | - | unavailable (report-only) |
| bass.lagP95Ms | genre:dubstep-bass:real | bass:legacyNormalized.bassline | tapped | - | - | unavailable (report-only) |
| bass.lagP95Ms | genre:dubstep-bass:real | bass:legacyNormalized.bump | tapped | - | - | unavailable (report-only) |
| bass.lagP95Ms | genre:dubstep-bass:real | bass:legacyNormalized.kick | tapped | - | - | unavailable (report-only) |
| bass.lagP95Ms | genre:dubstep-bass:real | bass:tracker.bassline | tapped | - | - | unavailable (report-only) |
| bass.lagP95Ms | genre:dubstep-bass:real | bass:tracker.kick | tapped | - | - | unavailable (report-only) |
| bass.lagP95Ms | genre:dubstep-bass:tuning | bass:bassBump | synthetic | 47.6 | - | pass (report-only) |
| bass.lagP95Ms | genre:dubstep-bass:tuning | bass:gateInput | synthetic | 31.0 | - | pass (report-only) |
| bass.lagP95Ms | genre:dubstep-bass:tuning | bass:hubBassline | synthetic | 14.3 | - | pass (report-only) |
| bass.lagP95Ms | genre:dubstep-bass:tuning | bass:hubKick | synthetic | 47.6 | - | pass (report-only) |
| bass.lagP95Ms | genre:dubstep-bass:tuning | bass:legacyNormalized.bassline | synthetic | 21.4 | - | pass (report-only) |
| bass.lagP95Ms | genre:dubstep-bass:tuning | bass:legacyNormalized.bump | synthetic | 47.6 | - | pass (report-only) |
| bass.lagP95Ms | genre:dubstep-bass:tuning | bass:legacyNormalized.kick | synthetic | 47.6 | - | pass (report-only) |
| bass.lagP95Ms | genre:dubstep-bass:tuning | bass:tracker.bassline | synthetic | 2.9 | - | pass (report-only) |
| bass.lagP95Ms | genre:dubstep-bass:tuning | bass:tracker.kick | synthetic | 40.0 | - | pass (report-only) |
| bass.lagP95Ms | genre:hiphop-trap:heldout | bass:bassBump | synthetic | 46.0 | - | pass (report-only) |
| bass.lagP95Ms | genre:hiphop-trap:heldout | bass:gateInput | synthetic | 31.7 | - | pass (report-only) |
| bass.lagP95Ms | genre:hiphop-trap:heldout | bass:hubBassline | synthetic | 30.2 | - | pass (report-only) |
| bass.lagP95Ms | genre:hiphop-trap:heldout | bass:hubKick | synthetic | 50.0 | - | pass (report-only) |
| bass.lagP95Ms | genre:hiphop-trap:heldout | bass:legacyNormalized.bassline | synthetic | - | - | pass (report-only) |
| bass.lagP95Ms | genre:hiphop-trap:heldout | bass:legacyNormalized.bump | synthetic | 50.0 | - | pass (report-only) |
| bass.lagP95Ms | genre:hiphop-trap:heldout | bass:legacyNormalized.kick | synthetic | 45.2 | - | pass (report-only) |
| bass.lagP95Ms | genre:hiphop-trap:heldout | bass:tracker.bassline | synthetic | -12.9 | - | pass (report-only) |
| bass.lagP95Ms | genre:hiphop-trap:heldout | bass:tracker.kick | synthetic | 33.8 | - | pass (report-only) |
| bass.lagP95Ms | genre:hiphop-trap:real | bass:bassBump | tapped | - | - | unavailable (report-only) |
| bass.lagP95Ms | genre:hiphop-trap:real | bass:gateInput | tapped | - | - | unavailable (report-only) |
| bass.lagP95Ms | genre:hiphop-trap:real | bass:hubBassline | tapped | - | - | unavailable (report-only) |
| bass.lagP95Ms | genre:hiphop-trap:real | bass:hubKick | tapped | - | - | unavailable (report-only) |
| bass.lagP95Ms | genre:hiphop-trap:real | bass:legacyNormalized.bassline | tapped | - | - | unavailable (report-only) |
| bass.lagP95Ms | genre:hiphop-trap:real | bass:legacyNormalized.bump | tapped | - | - | unavailable (report-only) |
| bass.lagP95Ms | genre:hiphop-trap:real | bass:legacyNormalized.kick | tapped | - | - | unavailable (report-only) |
| bass.lagP95Ms | genre:hiphop-trap:real | bass:tracker.bassline | tapped | - | - | unavailable (report-only) |
| bass.lagP95Ms | genre:hiphop-trap:real | bass:tracker.kick | tapped | - | - | unavailable (report-only) |
| bass.lagP95Ms | genre:hiphop-trap:tuning | bass:bassBump | synthetic | 48.8 | - | pass (report-only) |
| bass.lagP95Ms | genre:hiphop-trap:tuning | bass:gateInput | synthetic | 38.1 | - | pass (report-only) |
| bass.lagP95Ms | genre:hiphop-trap:tuning | bass:hubBassline | synthetic | 26.2 | - | pass (report-only) |
| bass.lagP95Ms | genre:hiphop-trap:tuning | bass:hubKick | synthetic | 47.6 | - | pass (report-only) |
| bass.lagP95Ms | genre:hiphop-trap:tuning | bass:legacyNormalized.bassline | synthetic | 38.1 | - | pass (report-only) |
| bass.lagP95Ms | genre:hiphop-trap:tuning | bass:legacyNormalized.bump | synthetic | 50.0 | - | pass (report-only) |
| bass.lagP95Ms | genre:hiphop-trap:tuning | bass:legacyNormalized.kick | synthetic | 47.6 | - | pass (report-only) |
| bass.lagP95Ms | genre:hiphop-trap:tuning | bass:tracker.bassline | synthetic | -10.0 | - | pass (report-only) |
| bass.lagP95Ms | genre:hiphop-trap:tuning | bass:tracker.kick | synthetic | 42.9 | - | pass (report-only) |
| bass.lagP95Ms | genre:house-techno:heldout | bass:bassBump | synthetic | 46.6 | - | pass (report-only) |
| bass.lagP95Ms | genre:house-techno:heldout | bass:gateInput | synthetic | 34.4 | - | pass (report-only) |
| bass.lagP95Ms | genre:house-techno:heldout | bass:hubBassline | synthetic | - | - | pass (report-only) |
| bass.lagP95Ms | genre:house-techno:heldout | bass:hubKick | synthetic | 47.1 | - | pass (report-only) |
| bass.lagP95Ms | genre:house-techno:heldout | bass:legacyNormalized.bassline | synthetic | 25.8 | - | pass (report-only) |
| bass.lagP95Ms | genre:house-techno:heldout | bass:legacyNormalized.bump | synthetic | 48.4 | - | pass (report-only) |
| bass.lagP95Ms | genre:house-techno:heldout | bass:legacyNormalized.kick | synthetic | 47.1 | - | pass (report-only) |
| bass.lagP95Ms | genre:house-techno:heldout | bass:tracker.bassline | synthetic | 17.6 | - | pass (report-only) |
| bass.lagP95Ms | genre:house-techno:heldout | bass:tracker.kick | synthetic | 35.9 | - | pass (report-only) |
| bass.lagP95Ms | genre:house-techno:real | bass:bassBump | tapped | 57.0 | - | pass (report-only) |
| bass.lagP95Ms | genre:house-techno:real | bass:gateInput | tapped | 33.7 | - | pass (report-only) |
| bass.lagP95Ms | genre:house-techno:real | bass:hubBassline | tapped | - | - | pass (report-only) |
| bass.lagP95Ms | genre:house-techno:real | bass:hubKick | tapped | 57.7 | - | pass (report-only) |
| bass.lagP95Ms | genre:house-techno:real | bass:legacyNormalized.bassline | tapped | - | - | pass (report-only) |
| bass.lagP95Ms | genre:house-techno:real | bass:legacyNormalized.bump | tapped | 59.3 | - | pass (report-only) |
| bass.lagP95Ms | genre:house-techno:real | bass:legacyNormalized.kick | tapped | 57.7 | - | pass (report-only) |
| bass.lagP95Ms | genre:house-techno:real | bass:tracker.bassline | tapped | - | - | pass (report-only) |
| bass.lagP95Ms | genre:house-techno:real | bass:tracker.kick | tapped | 53.0 | - | pass (report-only) |
| bass.lagP95Ms | genre:house-techno:tuning | bass:bassBump | synthetic | 48.8 | - | pass (report-only) |
| bass.lagP95Ms | genre:house-techno:tuning | bass:gateInput | synthetic | 32.1 | - | pass (report-only) |
| bass.lagP95Ms | genre:house-techno:tuning | bass:hubBassline | synthetic | - | - | pass (report-only) |
| bass.lagP95Ms | genre:house-techno:tuning | bass:hubKick | synthetic | 47.6 | - | pass (report-only) |
| bass.lagP95Ms | genre:house-techno:tuning | bass:legacyNormalized.bassline | synthetic | 34.5 | - | pass (report-only) |
| bass.lagP95Ms | genre:house-techno:tuning | bass:legacyNormalized.bump | synthetic | 50.0 | - | pass (report-only) |
| bass.lagP95Ms | genre:house-techno:tuning | bass:legacyNormalized.kick | synthetic | 47.6 | - | pass (report-only) |
| bass.lagP95Ms | genre:house-techno:tuning | bass:tracker.bassline | synthetic | 20.0 | - | pass (report-only) |
| bass.lagP95Ms | genre:house-techno:tuning | bass:tracker.kick | synthetic | 40.0 | - | pass (report-only) |
| bass.noteF | bass-dnb-heldout-loud.wav | bass:hubBassline | synthetic | 0.000 | 0.850 | fail (report-only) |
| bass.noteF | bass-dnb-heldout-loud.wav | bass:legacyNormalized.bassline | synthetic | 0.027 | 0.850 | fail (report-only) |
| bass.noteF | bass-dnb-heldout-loud.wav | bass:tracker.bassline | synthetic | 0.607 | 0.850 | fail (report-only) |
| bass.noteF | bass-dnb-heldout-short.wav | bass:hubBassline | synthetic | 0.000 | 0.850 | fail (report-only) |
| bass.noteF | bass-dnb-heldout-short.wav | bass:legacyNormalized.bassline | synthetic | 0.000 | 0.850 | fail (report-only) |
| bass.noteF | bass-dnb-heldout-short.wav | bass:tracker.bassline | synthetic | 0.737 | 0.850 | fail (report-only) |
| bass.noteF | bass-dnb-heldout.wav | bass:hubBassline | synthetic | 0.000 | 0.850 | fail (report-only) |
| bass.noteF | bass-dnb-heldout.wav | bass:legacyNormalized.bassline | synthetic | 0.027 | 0.850 | fail (report-only) |
| bass.noteF | bass-dnb-heldout.wav | bass:tracker.bassline | synthetic | 0.579 | 0.850 | fail (report-only) |
| bass.noteF | bass-dnb-tuning-loud.wav | bass:hubBassline | synthetic | 0.000 | 0.850 | fail (report-only) |
| bass.noteF | bass-dnb-tuning-loud.wav | bass:legacyNormalized.bassline | synthetic | 0.058 | 0.850 | fail (report-only) |
| bass.noteF | bass-dnb-tuning-loud.wav | bass:tracker.bassline | synthetic | 0.480 | 0.850 | fail (report-only) |
| bass.noteF | bass-dnb-tuning.wav | bass:hubBassline | synthetic | 0.000 | 0.850 | fail (report-only) |
| bass.noteF | bass-dnb-tuning.wav | bass:legacyNormalized.bassline | synthetic | 0.057 | 0.850 | fail (report-only) |
| bass.noteF | bass-dnb-tuning.wav | bass:tracker.bassline | synthetic | 0.464 | 0.850 | fail (report-only) |
| bass.noteF | bass-dubstep-heldout-loud.wav | bass:hubBassline | synthetic | 0.000 | 0.850 | fail (report-only) |
| bass.noteF | bass-dubstep-heldout-loud.wav | bass:legacyNormalized.bassline | synthetic | 0.000 | 0.850 | fail (report-only) |
| bass.noteF | bass-dubstep-heldout-loud.wav | bass:tracker.bassline | synthetic | 0.000 | 0.850 | fail (report-only) |
| bass.noteF | bass-dubstep-heldout-short.wav | bass:hubBassline | synthetic | 0.051 | 0.850 | fail (report-only) |
| bass.noteF | bass-dubstep-heldout-short.wav | bass:legacyNormalized.bassline | synthetic | 0.000 | 0.850 | fail (report-only) |
| bass.noteF | bass-dubstep-heldout-short.wav | bass:tracker.bassline | synthetic | 0.051 | 0.850 | fail (report-only) |
| bass.noteF | bass-dubstep-heldout.wav | bass:hubBassline | synthetic | 0.000 | 0.850 | fail (report-only) |
| bass.noteF | bass-dubstep-heldout.wav | bass:legacyNormalized.bassline | synthetic | 0.027 | 0.850 | fail (report-only) |
| bass.noteF | bass-dubstep-heldout.wav | bass:tracker.bassline | synthetic | 0.000 | 0.850 | fail (report-only) |
| bass.noteF | bass-dubstep-tuning-loud.wav | bass:hubBassline | synthetic | 0.025 | 0.850 | fail (report-only) |
| bass.noteF | bass-dubstep-tuning-loud.wav | bass:legacyNormalized.bassline | synthetic | 0.087 | 0.850 | fail (report-only) |
| bass.noteF | bass-dubstep-tuning-loud.wav | bass:tracker.bassline | synthetic | 0.027 | 0.850 | fail (report-only) |
| bass.noteF | bass-dubstep-tuning.wav | bass:hubBassline | synthetic | 0.024 | 0.850 | fail (report-only) |
| bass.noteF | bass-dubstep-tuning.wav | bass:legacyNormalized.bassline | synthetic | 0.056 | 0.850 | fail (report-only) |
| bass.noteF | bass-dubstep-tuning.wav | bass:tracker.bassline | synthetic | 0.000 | 0.850 | fail (report-only) |
| bass.noteF | bass-house-heldout-loud.wav | bass:hubBassline | synthetic | 0.000 | 0.850 | fail (report-only) |
| bass.noteF | bass-house-heldout-loud.wav | bass:legacyNormalized.bassline | synthetic | 0.031 | 0.850 | fail (report-only) |
| bass.noteF | bass-house-heldout-loud.wav | bass:tracker.bassline | synthetic | 0.056 | 0.850 | fail (report-only) |
| bass.noteF | bass-house-heldout-short.wav | bass:hubBassline | synthetic | 0.000 | 0.850 | fail (report-only) |
| bass.noteF | bass-house-heldout-short.wav | bass:legacyNormalized.bassline | synthetic | 0.133 | 0.850 | fail (report-only) |
| bass.noteF | bass-house-heldout-short.wav | bass:tracker.bassline | synthetic | 0.063 | 0.850 | fail (report-only) |
| bass.noteF | bass-house-heldout.wav | bass:hubBassline | synthetic | 0.000 | 0.850 | fail (report-only) |
| bass.noteF | bass-house-heldout.wav | bass:legacyNormalized.bassline | synthetic | 0.000 | 0.850 | fail (report-only) |
| bass.noteF | bass-house-heldout.wav | bass:tracker.bassline | synthetic | 0.029 | 0.850 | fail (report-only) |
| bass.noteF | bass-house-tuning-loud.wav | bass:hubBassline | synthetic | 0.000 | 0.850 | fail (report-only) |
| bass.noteF | bass-house-tuning-loud.wav | bass:legacyNormalized.bassline | synthetic | 0.078 | 0.850 | fail (report-only) |
| bass.noteF | bass-house-tuning-loud.wav | bass:tracker.bassline | synthetic | 0.022 | 0.850 | fail (report-only) |
| bass.noteF | bass-house-tuning.wav | bass:hubBassline | synthetic | 0.000 | 0.850 | fail (report-only) |
| bass.noteF | bass-house-tuning.wav | bass:legacyNormalized.bassline | synthetic | 0.052 | 0.850 | fail (report-only) |
| bass.noteF | bass-house-tuning.wav | bass:tracker.bassline | synthetic | 0.000 | 0.850 | fail (report-only) |
| bass.noteF | bass-trap-heldout-loud.wav | bass:hubBassline | synthetic | 0.286 | 0.850 | fail (report-only) |
| bass.noteF | bass-trap-heldout-loud.wav | bass:legacyNormalized.bassline | synthetic | 0.000 | 0.850 | fail (report-only) |
| bass.noteF | bass-trap-heldout-loud.wav | bass:tracker.bassline | synthetic | 0.032 | 0.850 | fail (report-only) |
| bass.noteF | bass-trap-heldout-short.wav | bass:hubBassline | synthetic | 0.074 | 0.850 | fail (report-only) |
| bass.noteF | bass-trap-heldout-short.wav | bass:legacyNormalized.bassline | synthetic | 0.000 | 0.850 | fail (report-only) |
| bass.noteF | bass-trap-heldout-short.wav | bass:tracker.bassline | synthetic | 0.000 | 0.850 | fail (report-only) |
| bass.noteF | bass-trap-heldout.wav | bass:hubBassline | synthetic | 0.384 | 0.850 | fail (report-only) |
| bass.noteF | bass-trap-heldout.wav | bass:legacyNormalized.bassline | synthetic | 0.000 | 0.850 | fail (report-only) |
| bass.noteF | bass-trap-heldout.wav | bass:tracker.bassline | synthetic | 0.033 | 0.850 | fail (report-only) |
| bass.noteF | bass-trap-tuning-loud.wav | bass:hubBassline | synthetic | 0.184 | 0.850 | fail (report-only) |
| bass.noteF | bass-trap-tuning-loud.wav | bass:legacyNormalized.bassline | synthetic | 0.087 | 0.850 | fail (report-only) |
| bass.noteF | bass-trap-tuning-loud.wav | bass:tracker.bassline | synthetic | 0.039 | 0.850 | fail (report-only) |
| bass.noteF | bass-trap-tuning.wav | bass:hubBassline | synthetic | 0.121 | 0.850 | fail (report-only) |
| bass.noteF | bass-trap-tuning.wav | bass:legacyNormalized.bassline | synthetic | 0.022 | 0.850 | fail (report-only) |
| bass.noteF | bass-trap-tuning.wav | bass:tracker.bassline | synthetic | 0.042 | 0.850 | fail (report-only) |
| bass.noteF | fredagain1.wav | bass:hubBassline | tapped | - | 0.850 | n/a |
| bass.noteF | fredagain1.wav | bass:legacyNormalized.bassline | tapped | - | 0.850 | n/a |
| bass.noteF | fredagain1.wav | bass:tracker.bassline | tapped | - | 0.850 | n/a |
| bass.noteF | fredagain2.wav | bass:hubBassline | tapped | - | 0.850 | n/a |
| bass.noteF | fredagain2.wav | bass:legacyNormalized.bassline | tapped | - | 0.850 | n/a |
| bass.noteF | fredagain2.wav | bass:tracker.bassline | tapped | - | 0.850 | n/a |
| bass.noteF | genre:drum-and-bass:heldout | bass:hubBassline | synthetic | 0.000 | 0.850 | fail (report-only) |
| bass.noteF | genre:drum-and-bass:heldout | bass:legacyNormalized.bassline | synthetic | 0.018 | 0.850 | fail (report-only) |
| bass.noteF | genre:drum-and-bass:heldout | bass:tracker.bassline | synthetic | 0.641 | 0.850 | fail (report-only) |
| bass.noteF | genre:drum-and-bass:real | bass:hubBassline | tapped | - | 0.850 | unavailable (report-only) |
| bass.noteF | genre:drum-and-bass:real | bass:legacyNormalized.bassline | tapped | - | 0.850 | unavailable (report-only) |
| bass.noteF | genre:drum-and-bass:real | bass:tracker.bassline | tapped | - | 0.850 | unavailable (report-only) |
| bass.noteF | genre:drum-and-bass:tuning | bass:hubBassline | synthetic | 0.000 | 0.850 | fail (report-only) |
| bass.noteF | genre:drum-and-bass:tuning | bass:legacyNormalized.bassline | synthetic | 0.058 | 0.850 | fail (report-only) |
| bass.noteF | genre:drum-and-bass:tuning | bass:tracker.bassline | synthetic | 0.472 | 0.850 | fail (report-only) |
| bass.noteF | genre:dubstep-bass:heldout | bass:hubBassline | synthetic | 0.017 | 0.850 | fail (report-only) |
| bass.noteF | genre:dubstep-bass:heldout | bass:legacyNormalized.bassline | synthetic | 0.009 | 0.850 | fail (report-only) |
| bass.noteF | genre:dubstep-bass:heldout | bass:tracker.bassline | synthetic | 0.017 | 0.850 | fail (report-only) |
| bass.noteF | genre:dubstep-bass:real | bass:hubBassline | tapped | - | 0.850 | unavailable (report-only) |
| bass.noteF | genre:dubstep-bass:real | bass:legacyNormalized.bassline | tapped | - | 0.850 | unavailable (report-only) |
| bass.noteF | genre:dubstep-bass:real | bass:tracker.bassline | tapped | - | 0.850 | unavailable (report-only) |
| bass.noteF | genre:dubstep-bass:tuning | bass:hubBassline | synthetic | 0.025 | 0.850 | fail (report-only) |
| bass.noteF | genre:dubstep-bass:tuning | bass:legacyNormalized.bassline | synthetic | 0.071 | 0.850 | fail (report-only) |
| bass.noteF | genre:dubstep-bass:tuning | bass:tracker.bassline | synthetic | 0.013 | 0.850 | fail (report-only) |
| bass.noteF | genre:hiphop-trap:heldout | bass:hubBassline | synthetic | 0.248 | 0.850 | fail (report-only) |
| bass.noteF | genre:hiphop-trap:heldout | bass:legacyNormalized.bassline | synthetic | 0.000 | 0.850 | fail (report-only) |
| bass.noteF | genre:hiphop-trap:heldout | bass:tracker.bassline | synthetic | 0.022 | 0.850 | fail (report-only) |
| bass.noteF | genre:hiphop-trap:real | bass:hubBassline | tapped | - | 0.850 | unavailable (report-only) |
| bass.noteF | genre:hiphop-trap:real | bass:legacyNormalized.bassline | tapped | - | 0.850 | unavailable (report-only) |
| bass.noteF | genre:hiphop-trap:real | bass:tracker.bassline | tapped | - | 0.850 | unavailable (report-only) |
| bass.noteF | genre:hiphop-trap:tuning | bass:hubBassline | synthetic | 0.152 | 0.850 | fail (report-only) |
| bass.noteF | genre:hiphop-trap:tuning | bass:legacyNormalized.bassline | synthetic | 0.055 | 0.850 | fail (report-only) |
| bass.noteF | genre:hiphop-trap:tuning | bass:tracker.bassline | synthetic | 0.040 | 0.850 | fail (report-only) |
| bass.noteF | genre:house-techno:heldout | bass:hubBassline | synthetic | 0.000 | 0.850 | fail (report-only) |
| bass.noteF | genre:house-techno:heldout | bass:legacyNormalized.bassline | synthetic | 0.055 | 0.850 | fail (report-only) |
| bass.noteF | genre:house-techno:heldout | bass:tracker.bassline | synthetic | 0.049 | 0.850 | fail (report-only) |
| bass.noteF | genre:house-techno:real | bass:hubBassline | tapped | - | 0.850 | n/a |
| bass.noteF | genre:house-techno:real | bass:legacyNormalized.bassline | tapped | - | 0.850 | n/a |
| bass.noteF | genre:house-techno:real | bass:tracker.bassline | tapped | - | 0.850 | n/a |
| bass.noteF | genre:house-techno:tuning | bass:hubBassline | synthetic | 0.000 | 0.850 | fail (report-only) |
| bass.noteF | genre:house-techno:tuning | bass:legacyNormalized.bassline | synthetic | 0.065 | 0.850 | fail (report-only) |
| bass.noteF | genre:house-techno:tuning | bass:tracker.bassline | synthetic | 0.011 | 0.850 | fail (report-only) |

## beat

| Metric | Track | Class | Value | Floor | Stretch | Pre-hub | Status |
|---|---|---|---|---|---|---|---|
| beat.errorMedianMs | 6-8-time.wav | tapped | - | 40.0 | - | - | fail |
| beat.errorMedianMs | bassline-kick-120.wav | synthetic | 1.6 | 20.0 | - | - | pass |
| beat.errorMedianMs | beatless.wav | beatless | - | 40.0 | - | - | n/a |
| beat.errorMedianMs | click-120.wav | synthetic | 1.6 | 20.0 | - | - | pass |
| beat.errorMedianMs | click-140.wav | synthetic | 0.8 | 20.0 | - | - | pass |
| beat.errorMedianMs | click-174.wav | synthetic | 1.7 | 20.0 | - | - | pass |
| beat.errorMedianMs | click-90.wav | synthetic | 2.3 | 20.0 | - | - | pass |
| beat.errorMedianMs | drifting-tempo.wav | drifting | 38.0 | 40.0 | - | - | pass |
| beat.errorMedianMs | drums-100.wav | synthetic | 1.6 | 20.0 | - | - | pass |
| beat.errorMedianMs | drums-128.wav | synthetic | 2.3 | 20.0 | - | - | pass |
| beat.errorMedianMs | drums-150.wav | synthetic | 1.6 | 20.0 | - | - | pass |
| beat.errorMedianMs | half-time-shuffle.wav | tapped | 22.6 | 40.0 | - | - | pass |
| beat.errorMedianMs | high-bpm-dnb.wav | tapped | 19.3 | 40.0 | - | - | pass |
| beat.errorMedianMs | imyourgirl.wav | tapped | 23.8 | 40.0 | - | - | pass |
| beat.errorMedianMs | lonley.wav | tapped | 25.9 | 40.0 | - | - | pass |
| beat.errorMedianMs | low-bpm-rnb.wav | tapped | 24.2 | 40.0 | - | - | pass |
| beat.errorMedianMs | no-kick-124.wav | synthetic | 1.3 | 20.0 | - | - | pass |
| beat.errorMedianMs | pad-lead-groove-110.wav | synthetic | 1.6 | 20.0 | - | - | pass |
| beat.errorMedianMs | summer2000.wav | tapped | 153.4 | 40.0 | - | - | fail |
| beat.errorMedianMs | syncopation-no-kick.wav | tapped | 29.9 | 40.0 | - | - | pass |
| beat.errorMedianMs | syncopationbass.wav | tapped | 35.5 | 40.0 | - | - | pass |
| beat.errorMedianMs | syncopationbass2.wav | tapped | 18.7 | 40.0 | - | - | pass |
| beat.errorMedianMs | trap-2to1-double-90.wav | synthetic | 2.3 | 20.0 | - | - | pass |
| beat.errorMedianMs | trap-2to1-half-140.wav | synthetic | 3.6 | 20.0 | - | - | pass |
| beat.errorMedianMs | trap-4to3-120.wav | synthetic | 1.6 | 20.0 | - | - | pass |

## cubes

| Metric | Track | Class | Value | Floor | Stretch | Pre-hub | Status |
|---|---|---|---|---|---|---|---|
| cubes.hit.share50ms | 6-8-time.wav | tapped | - | - | 0.900 | - | n/a |
| cubes.hit.share50ms | bassline-kick-120.wav | synthetic | 0.780 | - | 0.900 | 0.780 | pass |
| cubes.hit.share50ms | beatless.wav | beatless | - | - | 0.900 | - | n/a |
| cubes.hit.share50ms | click-120.wav | synthetic | - | - | 0.900 | - | n/a |
| cubes.hit.share50ms | click-140.wav | synthetic | - | - | 0.900 | - | n/a |
| cubes.hit.share50ms | click-174.wav | synthetic | - | - | 0.900 | - | n/a |
| cubes.hit.share50ms | click-90.wav | synthetic | - | - | 0.900 | - | n/a |
| cubes.hit.share50ms | drifting-tempo.wav | drifting | 0.125 | - | 0.900 | 0.125 | pass |
| cubes.hit.share50ms | drums-100.wav | synthetic | 0.265 | - | 0.900 | 0.265 | pass |
| cubes.hit.share50ms | drums-128.wav | synthetic | 0.270 | - | 0.900 | 0.270 | pass |
| cubes.hit.share50ms | drums-150.wav | synthetic | 0.479 | - | 0.900 | 0.479 | pass |
| cubes.hit.share50ms | half-time-shuffle.wav | tapped | 0.378 | - | 0.900 | 0.378 | pass |
| cubes.hit.share50ms | high-bpm-dnb.wav | tapped | 0.000 | - | 0.900 | 0.000 | pass |
| cubes.hit.share50ms | imyourgirl.wav | tapped | 0.553 | - | 0.900 | 0.553 | pass |
| cubes.hit.share50ms | lonley.wav | tapped | 0.138 | - | 0.900 | 0.138 | pass |
| cubes.hit.share50ms | low-bpm-rnb.wav | tapped | 0.171 | - | 0.900 | 0.171 | pass |
| cubes.hit.share50ms | no-kick-124.wav | synthetic | - | - | 0.900 | - | n/a |
| cubes.hit.share50ms | pad-lead-groove-110.wav | synthetic | - | - | 0.900 | - | n/a |
| cubes.hit.share50ms | summer2000.wav | tapped | 0.034 | - | 0.900 | 0.034 | pass |
| cubes.hit.share50ms | syncopation-no-kick.wav | tapped | - | - | 0.900 | - | n/a |
| cubes.hit.share50ms | syncopationbass.wav | tapped | 0.179 | - | 0.900 | 0.179 | pass |
| cubes.hit.share50ms | syncopationbass2.wav | tapped | 0.629 | - | 0.900 | 0.629 | pass |
| cubes.hit.share50ms | trap-2to1-double-90.wav | synthetic | 1.000 | - | 0.900 | 1.000 | pass |
| cubes.hit.share50ms | trap-2to1-half-140.wav | synthetic | 0.507 | - | 0.900 | 0.507 | pass |
| cubes.hit.share50ms | trap-4to3-120.wav | synthetic | 0.492 | - | 0.900 | 0.492 | pass |
| cubes.reaction.latencyMs | 6-8-time.wav | tapped | - | - | 46.7 | - | n/a |
| cubes.reaction.latencyMs | bassline-kick-120.wav | synthetic | 33.3 | - | 46.7 | 33.3 | pass |
| cubes.reaction.latencyMs | beatless.wav | beatless | - | - | 46.7 | - | n/a |
| cubes.reaction.latencyMs | click-120.wav | synthetic | - | - | 46.7 | - | n/a |
| cubes.reaction.latencyMs | click-140.wav | synthetic | - | - | 46.7 | - | n/a |
| cubes.reaction.latencyMs | click-174.wav | synthetic | - | - | 46.7 | - | n/a |
| cubes.reaction.latencyMs | click-90.wav | synthetic | - | - | 46.7 | - | n/a |
| cubes.reaction.latencyMs | drifting-tempo.wav | drifting | 224.0 | - | 46.7 | 224.0 | pass |
| cubes.reaction.latencyMs | drums-100.wav | synthetic | 16.7 | - | 46.7 | 16.7 | pass |
| cubes.reaction.latencyMs | drums-128.wav | synthetic | 29.2 | - | 46.7 | 29.2 | pass |
| cubes.reaction.latencyMs | drums-150.wav | synthetic | 33.3 | - | 46.7 | 33.3 | pass |
| cubes.reaction.latencyMs | half-time-shuffle.wav | tapped | 40.7 | - | 46.7 | 40.7 | pass |
| cubes.reaction.latencyMs | high-bpm-dnb.wav | tapped | 104.7 | - | 46.7 | 104.7 | pass |
| cubes.reaction.latencyMs | imyourgirl.wav | tapped | 46.7 | - | 46.7 | 46.7 | pass |
| cubes.reaction.latencyMs | lonley.wav | tapped | 50.0 | - | 46.7 | 50.0 | pass |
| cubes.reaction.latencyMs | low-bpm-rnb.wav | tapped | 16.7 | - | 46.7 | 16.7 | pass |
| cubes.reaction.latencyMs | no-kick-124.wav | synthetic | - | - | 46.7 | - | n/a |
| cubes.reaction.latencyMs | pad-lead-groove-110.wav | synthetic | - | - | 46.7 | - | n/a |
| cubes.reaction.latencyMs | summer2000.wav | tapped | 163.3 | - | 46.7 | 163.3 | pass |
| cubes.reaction.latencyMs | syncopation-no-kick.wav | tapped | - | - | 46.7 | - | n/a |
| cubes.reaction.latencyMs | syncopationbass.wav | tapped | 74.7 | - | 46.7 | 74.7 | pass |
| cubes.reaction.latencyMs | syncopationbass2.wav | tapped | 46.0 | - | 46.7 | 46.0 | pass |
| cubes.reaction.latencyMs | trap-2to1-double-90.wav | synthetic | 33.3 | - | 46.7 | 33.3 | pass |
| cubes.reaction.latencyMs | trap-2to1-half-140.wav | synthetic | 14.3 | - | 46.7 | 14.3 | pass |
| cubes.reaction.latencyMs | trap-4to3-120.wav | synthetic | 33.3 | - | 46.7 | 33.3 | pass |

## gate

| Metric | Track | Class | Value | Floor | Stretch | Pre-hub | Status |
|---|---|---|---|---|---|---|---|
| gate.closedOnNoKick | 6-8-time.wav | tapped | 0 | - | - | - | pass (report-only) |
| gate.closedOnNoKick | bassline-kick-120.wav | synthetic | - | - | - | - | n/a |
| gate.closedOnNoKick | beatless.wav | beatless | - | - | - | - | n/a |
| gate.closedOnNoKick | click-120.wav | synthetic | 0 | - | - | - | pass (report-only) |
| gate.closedOnNoKick | click-140.wav | synthetic | 0 | - | - | - | pass (report-only) |
| gate.closedOnNoKick | click-174.wav | synthetic | 0 | - | - | - | pass (report-only) |
| gate.closedOnNoKick | click-90.wav | synthetic | 0 | - | - | - | pass (report-only) |
| gate.closedOnNoKick | drifting-tempo.wav | drifting | - | - | - | - | n/a |
| gate.closedOnNoKick | drums-100.wav | synthetic | - | - | - | - | n/a |
| gate.closedOnNoKick | drums-128.wav | synthetic | - | - | - | - | n/a |
| gate.closedOnNoKick | drums-150.wav | synthetic | - | - | - | - | n/a |
| gate.closedOnNoKick | half-time-shuffle.wav | tapped | - | - | - | - | n/a |
| gate.closedOnNoKick | high-bpm-dnb.wav | tapped | - | - | - | - | n/a |
| gate.closedOnNoKick | imyourgirl.wav | tapped | - | - | - | - | n/a |
| gate.closedOnNoKick | lonley.wav | tapped | - | - | - | - | n/a |
| gate.closedOnNoKick | low-bpm-rnb.wav | tapped | - | - | - | - | n/a |
| gate.closedOnNoKick | no-kick-124.wav | synthetic | 1 | - | - | - | pass (report-only) |
| gate.closedOnNoKick | pad-lead-groove-110.wav | synthetic | 1 | - | - | - | pass (report-only) |
| gate.closedOnNoKick | summer2000.wav | tapped | - | - | - | - | n/a |
| gate.closedOnNoKick | syncopation-no-kick.wav | tapped | 1 | - | - | - | pass (report-only) |
| gate.closedOnNoKick | syncopationbass.wav | tapped | - | - | - | - | n/a |
| gate.closedOnNoKick | syncopationbass2.wav | tapped | - | - | - | - | n/a |
| gate.closedOnNoKick | trap-2to1-double-90.wav | synthetic | - | - | - | - | n/a |
| gate.closedOnNoKick | trap-2to1-half-140.wav | synthetic | - | - | - | - | n/a |
| gate.closedOnNoKick | trap-4to3-120.wav | synthetic | - | - | - | - | n/a |
| gate.firstOpenSeconds | 6-8-time.wav | tapped | - | - | - | - | n/a |
| gate.firstOpenSeconds | bassline-kick-120.wav | synthetic | 6.97 | - | - | 6.97 | pass (report-only) |
| gate.firstOpenSeconds | beatless.wav | beatless | - | - | - | - | n/a |
| gate.firstOpenSeconds | click-120.wav | synthetic | - | - | - | - | n/a |
| gate.firstOpenSeconds | click-140.wav | synthetic | - | - | - | - | n/a |
| gate.firstOpenSeconds | click-174.wav | synthetic | - | - | - | - | n/a |
| gate.firstOpenSeconds | click-90.wav | synthetic | - | - | - | - | n/a |
| gate.firstOpenSeconds | drifting-tempo.wav | drifting | 6.57 | - | - | 6.57 | pass (report-only) |
| gate.firstOpenSeconds | drums-100.wav | synthetic | 6.52 | - | - | 6.52 | pass (report-only) |
| gate.firstOpenSeconds | drums-128.wav | synthetic | 5.95 | - | - | 5.95 | pass (report-only) |
| gate.firstOpenSeconds | drums-150.wav | synthetic | 6.13 | - | - | 6.13 | pass (report-only) |
| gate.firstOpenSeconds | half-time-shuffle.wav | tapped | 18.58 | - | - | 18.58 | pass (report-only) |
| gate.firstOpenSeconds | high-bpm-dnb.wav | tapped | 9.88 | - | - | 9.88 | pass (report-only) |
| gate.firstOpenSeconds | imyourgirl.wav | tapped | 3.28 | - | - | 3.28 | pass (report-only) |
| gate.firstOpenSeconds | lonley.wav | tapped | 13.50 | - | - | 13.50 | pass (report-only) |
| gate.firstOpenSeconds | low-bpm-rnb.wav | tapped | 18.05 | - | - | 18.05 | pass (report-only) |
| gate.firstOpenSeconds | no-kick-124.wav | synthetic | - | - | - | - | n/a |
| gate.firstOpenSeconds | pad-lead-groove-110.wav | synthetic | - | - | - | - | n/a |
| gate.firstOpenSeconds | summer2000.wav | tapped | 14.23 | - | - | 14.23 | pass (report-only) |
| gate.firstOpenSeconds | syncopation-no-kick.wav | tapped | - | - | - | - | n/a |
| gate.firstOpenSeconds | syncopationbass.wav | tapped | 4.87 | - | - | 4.87 | pass (report-only) |
| gate.firstOpenSeconds | syncopationbass2.wav | tapped | 4.93 | - | - | 4.93 | pass (report-only) |
| gate.firstOpenSeconds | trap-2to1-double-90.wav | synthetic | 6.20 | - | - | 6.20 | pass (report-only) |
| gate.firstOpenSeconds | trap-2to1-half-140.wav | synthetic | 3.95 | - | - | 3.95 | pass (report-only) |
| gate.firstOpenSeconds | trap-4to3-120.wav | synthetic | 8.90 | - | - | 8.90 | pass (report-only) |
| gate.secondsAfterLock | 6-8-time.wav | tapped | - | 4.00 | 2.00 | - | n/a |
| gate.secondsAfterLock | bassline-kick-120.wav | synthetic | 3.83 | 4.00 | 2.00 | 3.83 | pass |
| gate.secondsAfterLock | beatless.wav | beatless | - | 4.00 | 2.00 | - | n/a |
| gate.secondsAfterLock | click-120.wav | synthetic | - | 4.00 | 2.00 | - | n/a |
| gate.secondsAfterLock | click-140.wav | synthetic | - | 4.00 | 2.00 | - | n/a |
| gate.secondsAfterLock | click-174.wav | synthetic | - | 4.00 | 2.00 | - | n/a |
| gate.secondsAfterLock | click-90.wav | synthetic | - | 4.00 | 2.00 | - | n/a |
| gate.secondsAfterLock | drifting-tempo.wav | drifting | 3.40 | 4.00 | 2.00 | 3.40 | pass |
| gate.secondsAfterLock | drums-100.wav | synthetic | 3.38 | 4.00 | 2.00 | 3.38 | pass |
| gate.secondsAfterLock | drums-128.wav | synthetic | 2.82 | 4.00 | 2.00 | 2.82 | pass |
| gate.secondsAfterLock | drums-150.wav | synthetic | 3.00 | 4.00 | 2.00 | 3.00 | pass |
| gate.secondsAfterLock | half-time-shuffle.wav | tapped | 7.18 | 4.00 | 2.00 | 7.18 | fail |
| gate.secondsAfterLock | high-bpm-dnb.wav | tapped | 1.72 | 4.00 | 2.00 | 1.72 | pass |
| gate.secondsAfterLock | imyourgirl.wav | tapped | 0.15 | 4.00 | 2.00 | 0.15 | pass |
| gate.secondsAfterLock | lonley.wav | tapped | 5.37 | 4.00 | 2.00 | 5.37 | fail |
| gate.secondsAfterLock | low-bpm-rnb.wav | tapped | 14.92 | 4.00 | 2.00 | 14.92 | fail |
| gate.secondsAfterLock | no-kick-124.wav | synthetic | - | 4.00 | 2.00 | - | n/a |
| gate.secondsAfterLock | pad-lead-groove-110.wav | synthetic | - | 4.00 | 2.00 | - | n/a |
| gate.secondsAfterLock | summer2000.wav | tapped | 6.10 | 4.00 | 2.00 | 6.10 | fail |
| gate.secondsAfterLock | syncopation-no-kick.wav | tapped | - | 4.00 | 2.00 | - | n/a |
| gate.secondsAfterLock | syncopationbass.wav | tapped | 1.73 | 4.00 | 2.00 | 1.73 | pass |
| gate.secondsAfterLock | syncopationbass2.wav | tapped | 1.80 | 4.00 | 2.00 | 1.80 | pass |
| gate.secondsAfterLock | trap-2to1-double-90.wav | synthetic | 3.07 | 4.00 | 2.00 | 3.07 | pass |
| gate.secondsAfterLock | trap-2to1-half-140.wav | synthetic | 0.77 | 4.00 | 2.00 | 0.77 | pass |
| gate.secondsAfterLock | trap-4to3-120.wav | synthetic | 0.77 | 4.00 | 2.00 | 0.77 | pass |

## live

Median over the runs; spread is max minus min; advisory (decision D13).

| Metric | Track | Visualizer | Class | Median | Spread | Runs | Floor | Stretch | Pre-hub | Status |
|---|---|---|---|---|---|---|---|---|---|---|
| live.clip.maxDeviationBeats | 6-8-time.wav | dancing-character | tapped | - | 0.000 | 0 | 0.200 | - | - | unavailable (advisory) |
| live.clip.maxDeviationBeats | bassline-kick-120.wav | dancing-character | synthetic | - | 0.000 | 0 | 0.200 | - | - | n/a |
| live.clip.maxDeviationBeats | beatless.wav | dancing-character | beatless | - | 0.000 | 0 | 0.200 | - | - | n/a |
| live.clip.maxDeviationBeats | click-120.wav | dancing-character | synthetic | - | 0.000 | 0 | 0.200 | - | - | n/a |
| live.clip.maxDeviationBeats | click-140.wav | dancing-character | synthetic | - | 0.000 | 0 | 0.200 | - | - | n/a |
| live.clip.maxDeviationBeats | click-174.wav | dancing-character | synthetic | - | 0.000 | 0 | 0.200 | - | - | n/a |
| live.clip.maxDeviationBeats | click-90.wav | dancing-character | synthetic | - | 0.000 | 0 | 0.200 | - | - | n/a |
| live.clip.maxDeviationBeats | drifting-tempo.wav | dancing-character | drifting | 0.030 | 0.035 | 4 | 0.200 | - | - | pass (advisory) |
| live.clip.maxDeviationBeats | drums-100.wav | dancing-character | synthetic | - | 0.000 | 0 | 0.200 | - | - | n/a |
| live.clip.maxDeviationBeats | drums-128.wav | dancing-character | synthetic | - | 0.000 | 0 | 0.200 | - | - | n/a |
| live.clip.maxDeviationBeats | drums-150.wav | dancing-character | synthetic | - | 0.000 | 0 | 0.200 | - | - | n/a |
| live.clip.maxDeviationBeats | half-time-shuffle.wav | dancing-character | tapped | 0.026 | 0.031 | 4 | 0.200 | - | - | pass (advisory) |
| live.clip.maxDeviationBeats | high-bpm-dnb.wav | dancing-character | tapped | 0.034 | 0.024 | 4 | 0.200 | - | - | pass (advisory) |
| live.clip.maxDeviationBeats | imyourgirl.wav | dancing-character | tapped | 0.029 | 0.019 | 4 | 0.200 | - | - | pass (advisory) |
| live.clip.maxDeviationBeats | lonley.wav | dancing-character | tapped | 0.026 | 0.034 | 4 | 0.200 | - | - | pass (advisory) |
| live.clip.maxDeviationBeats | low-bpm-rnb.wav | dancing-character | tapped | - | 0.000 | 0 | 0.200 | - | - | unavailable (advisory) |
| live.clip.maxDeviationBeats | no-kick-124.wav | dancing-character | synthetic | - | 0.000 | 0 | 0.200 | - | - | n/a |
| live.clip.maxDeviationBeats | pad-lead-groove-110.wav | dancing-character | synthetic | - | 0.000 | 0 | 0.200 | - | - | n/a |
| live.clip.maxDeviationBeats | summer2000.wav | dancing-character | tapped | - | 0.000 | 0 | 0.200 | - | - | unavailable (advisory) |
| live.clip.maxDeviationBeats | syncopation-no-kick.wav | dancing-character | tapped | 0.133 | 0.051 | 4 | 0.200 | - | - | pass (advisory) |
| live.clip.maxDeviationBeats | syncopationbass.wav | dancing-character | tapped | - | 0.000 | 0 | 0.200 | - | - | unavailable (advisory) |
| live.clip.maxDeviationBeats | syncopationbass2.wav | dancing-character | tapped | 0.021 | 0.389 | 4 | 0.200 | - | - | pass (advisory) |
| live.clip.maxDeviationBeats | trap-2to1-double-90.wav | dancing-character | synthetic | - | 0.000 | 0 | 0.200 | - | - | n/a |
| live.clip.maxDeviationBeats | trap-2to1-half-140.wav | dancing-character | synthetic | - | 0.000 | 0 | 0.200 | - | - | n/a |
| live.clip.maxDeviationBeats | trap-4to3-120.wav | dancing-character | synthetic | - | 0.000 | 0 | 0.200 | - | - | n/a |
| live.falseFire.share | 6-8-time.wav | bass-ink | tapped | - | 0.000 | 0 | - | 0.100 | - | n/a |
| live.falseFire.share | 6-8-time.wav | cubes | tapped | - | 0.000 | 0 | - | 0.100 | - | n/a |
| live.falseFire.share | 6-8-time.wav | dancing-character | tapped | - | 0.000 | 0 | - | 0.100 | - | n/a |
| live.falseFire.share | bassline-kick-120.wav | bass-ink | synthetic | - | 0.000 | 0 | - | 0.100 | - | unavailable (advisory) |
| live.falseFire.share | bassline-kick-120.wav | cubes | synthetic | - | 0.000 | 0 | - | 0.100 | - | unavailable (advisory) |
| live.falseFire.share | bassline-kick-120.wav | dancing-character | synthetic | - | 0.000 | 0 | - | 0.100 | - | unavailable (advisory) |
| live.falseFire.share | beatless.wav | bass-ink | beatless | - | 0.000 | 0 | - | 0.100 | - | n/a |
| live.falseFire.share | beatless.wav | cubes | beatless | - | 0.000 | 0 | - | 0.100 | - | n/a |
| live.falseFire.share | beatless.wav | dancing-character | beatless | - | 0.000 | 0 | - | 0.100 | - | n/a |
| live.falseFire.share | click-120.wav | bass-ink | synthetic | - | 0.000 | 0 | - | 0.100 | - | n/a |
| live.falseFire.share | click-120.wav | cubes | synthetic | - | 0.000 | 0 | - | 0.100 | - | n/a |
| live.falseFire.share | click-120.wav | dancing-character | synthetic | - | 0.000 | 0 | - | 0.100 | - | n/a |
| live.falseFire.share | click-120.wav | trio-color-wave | synthetic | - | 0.000 | 0 | - | 0.100 | - | n/a |
| live.falseFire.share | click-140.wav | bass-ink | synthetic | - | 0.000 | 0 | - | 0.100 | - | n/a |
| live.falseFire.share | click-140.wav | cubes | synthetic | - | 0.000 | 0 | - | 0.100 | - | n/a |
| live.falseFire.share | click-140.wav | dancing-character | synthetic | - | 0.000 | 0 | - | 0.100 | - | n/a |
| live.falseFire.share | click-174.wav | bass-ink | synthetic | - | 0.000 | 0 | - | 0.100 | - | n/a |
| live.falseFire.share | click-174.wav | cubes | synthetic | - | 0.000 | 0 | - | 0.100 | - | n/a |
| live.falseFire.share | click-174.wav | dancing-character | synthetic | - | 0.000 | 0 | - | 0.100 | - | n/a |
| live.falseFire.share | click-90.wav | bass-ink | synthetic | - | 0.000 | 0 | - | 0.100 | - | n/a |
| live.falseFire.share | click-90.wav | cubes | synthetic | - | 0.000 | 0 | - | 0.100 | - | n/a |
| live.falseFire.share | click-90.wav | dancing-character | synthetic | - | 0.000 | 0 | - | 0.100 | - | n/a |
| live.falseFire.share | drifting-tempo.wav | bass-ink | drifting | 0.430 | 0.143 | 4 | - | 0.100 | - | pass (advisory) |
| live.falseFire.share | drifting-tempo.wav | cubes | drifting | 0.855 | 0.083 | 4 | - | 0.100 | 0.882 | pass (advisory) |
| live.falseFire.share | drifting-tempo.wav | dancing-character | drifting | 0.595 | 0.288 | 4 | - | 0.100 | 0.529 | pass (advisory) |
| live.falseFire.share | drifting-tempo.wav | trio-color-wave | drifting | 0.656 | 0.052 | 4 | - | 0.100 | 0.667 | pass (advisory) |
| live.falseFire.share | drums-100.wav | bass-ink | synthetic | 0.000 | 0.000 | 4 | - | 0.100 | - | pass (advisory) |
| live.falseFire.share | drums-100.wav | cubes | synthetic | 0.745 | 0.016 | 4 | - | 0.100 | 0.750 | pass (advisory) |
| live.falseFire.share | drums-100.wav | dancing-character | synthetic | 0.000 | 0.000 | 4 | - | 0.100 | 1.000 | pass (advisory) |
| live.falseFire.share | drums-100.wav | trio-color-wave | synthetic | 0.735 | 0.000 | 4 | - | 0.100 | 0.735 | pass (advisory) |
| live.falseFire.share | drums-128.wav | bass-ink | synthetic | 0.000 | 0.000 | 4 | - | 0.100 | - | pass (advisory) |
| live.falseFire.share | drums-128.wav | cubes | synthetic | 0.644 | 0.036 | 4 | - | 0.100 | 0.652 | pass (advisory) |
| live.falseFire.share | drums-128.wav | dancing-character | synthetic | 0.020 | 0.020 | 4 | - | 0.100 | 0.042 | pass (advisory) |
| live.falseFire.share | drums-128.wav | trio-color-wave | synthetic | 0.638 | 0.028 | 4 | - | 0.100 | 0.653 | pass (advisory) |
| live.falseFire.share | drums-150.wav | bass-ink | synthetic | - | 0.000 | 0 | - | 0.100 | - | unavailable (advisory) |
| live.falseFire.share | drums-150.wav | cubes | synthetic | 0.361 | 0.037 | 4 | - | 0.100 | 0.383 | pass (advisory) |
| live.falseFire.share | drums-150.wav | dancing-character | synthetic | 0.017 | 0.036 | 4 | - | 0.100 | 0.000 | pass (advisory) |
| live.falseFire.share | drums-150.wav | trio-color-wave | synthetic | 0.486 | 0.014 | 4 | - | 0.100 | 0.493 | pass (advisory) |
| live.falseFire.share | half-time-shuffle.wav | bass-ink | tapped | 0.750 | 0.038 | 4 | - | 0.100 | - | pass (advisory) |
| live.falseFire.share | half-time-shuffle.wav | cubes | tapped | 0.785 | 0.025 | 4 | - | 0.100 | 0.773 | pass (advisory) |
| live.falseFire.share | half-time-shuffle.wav | dancing-character | tapped | 0.796 | 0.042 | 4 | - | 0.100 | 0.792 | pass (advisory) |
| live.falseFire.share | half-time-shuffle.wav | trio-color-wave | tapped | 0.738 | 0.045 | 4 | - | 0.100 | 0.722 | pass (advisory) |
| live.falseFire.share | high-bpm-dnb.wav | bass-ink | tapped | 0.957 | 0.085 | 2 | - | 0.100 | - | unavailable (advisory) |
| live.falseFire.share | high-bpm-dnb.wav | cubes | tapped | 0.892 | 0.087 | 4 | - | 0.100 | 0.935 | pass (advisory) |
| live.falseFire.share | high-bpm-dnb.wav | dancing-character | tapped | 0.911 | 0.024 | 4 | - | 0.100 | - | pass (advisory) |
| live.falseFire.share | high-bpm-dnb.wav | trio-color-wave | tapped | 0.830 | 0.095 | 4 | - | 0.100 | 0.850 | pass (advisory) |
| live.falseFire.share | imyourgirl.wav | bass-ink | tapped | 0.457 | 0.123 | 4 | - | 0.100 | - | pass (advisory) |
| live.falseFire.share | imyourgirl.wav | cubes | tapped | 0.484 | 0.074 | 4 | - | 0.100 | 0.478 | pass (advisory) |
| live.falseFire.share | imyourgirl.wav | dancing-character | tapped | 0.458 | 0.143 | 4 | - | 0.100 | 0.455 | pass (advisory) |
| live.falseFire.share | imyourgirl.wav | trio-color-wave | tapped | 0.233 | 0.061 | 4 | - | 0.100 | 0.258 | pass (advisory) |
| live.falseFire.share | lonley.wav | bass-ink | tapped | 0.229 | 0.152 | 4 | - | 0.100 | - | pass (advisory) |
| live.falseFire.share | lonley.wav | cubes | tapped | 0.755 | 0.036 | 4 | - | 0.100 | 0.817 | pass (advisory) |
| live.falseFire.share | lonley.wav | dancing-character | tapped | 0.214 | 0.254 | 4 | - | 0.100 | 0.474 | pass (advisory) |
| live.falseFire.share | lonley.wav | trio-color-wave | tapped | 0.667 | 0.011 | 4 | - | 0.100 | 0.641 | pass (advisory) |
| live.falseFire.share | low-bpm-rnb.wav | bass-ink | tapped | 0.154 | 0.308 | 2 | - | 0.100 | - | unavailable (advisory) |
| live.falseFire.share | low-bpm-rnb.wav | cubes | tapped | 0.899 | 0.022 | 4 | - | 0.100 | 0.897 | pass (advisory) |
| live.falseFire.share | low-bpm-rnb.wav | dancing-character | tapped | 0.377 | 0.542 | 4 | - | 0.100 | 1.000 | pass (advisory) |
| live.falseFire.share | low-bpm-rnb.wav | trio-color-wave | tapped | 0.882 | 0.014 | 4 | - | 0.100 | 0.852 | pass (advisory) |
| live.falseFire.share | no-kick-124.wav | bass-ink | synthetic | - | 0.000 | 0 | - | 0.100 | - | n/a |
| live.falseFire.share | no-kick-124.wav | cubes | synthetic | - | 0.000 | 0 | - | 0.100 | - | n/a |
| live.falseFire.share | no-kick-124.wav | dancing-character | synthetic | - | 0.000 | 0 | - | 0.100 | - | n/a |
| live.falseFire.share | pad-lead-groove-110.wav | bass-ink | synthetic | - | 0.000 | 0 | - | 0.100 | - | n/a |
| live.falseFire.share | pad-lead-groove-110.wav | cubes | synthetic | - | 0.000 | 0 | - | 0.100 | - | n/a |
| live.falseFire.share | pad-lead-groove-110.wav | dancing-character | synthetic | - | 0.000 | 0 | - | 0.100 | - | n/a |
| live.falseFire.share | summer2000.wav | bass-ink | tapped | 0.981 | 0.050 | 4 | - | 0.100 | - | pass (advisory) |
| live.falseFire.share | summer2000.wav | cubes | tapped | 0.667 | 0.098 | 4 | - | 0.100 | 0.957 | pass (advisory) |
| live.falseFire.share | summer2000.wav | dancing-character | tapped | 1.000 | 0.032 | 4 | - | 0.100 | 0.964 | pass (advisory) |
| live.falseFire.share | summer2000.wav | trio-color-wave | tapped | 0.765 | 0.063 | 4 | - | 0.100 | 0.815 | pass (advisory) |
| live.falseFire.share | syncopation-no-kick.wav | bass-ink | tapped | - | 0.000 | 0 | - | 0.100 | - | n/a |
| live.falseFire.share | syncopation-no-kick.wav | cubes | tapped | - | 0.000 | 0 | - | 0.100 | - | n/a |
| live.falseFire.share | syncopation-no-kick.wav | dancing-character | tapped | - | 0.000 | 0 | - | 0.100 | - | n/a |
| live.falseFire.share | syncopationbass.wav | bass-ink | tapped | 0.569 | 0.184 | 4 | - | 0.100 | - | pass (advisory) |
| live.falseFire.share | syncopationbass.wav | cubes | tapped | 0.791 | 0.049 | 4 | - | 0.100 | 0.804 | pass (advisory) |
| live.falseFire.share | syncopationbass.wav | dancing-character | tapped | 0.829 | 0.024 | 4 | - | 0.100 | 0.895 | pass (advisory) |
| live.falseFire.share | syncopationbass.wav | trio-color-wave | tapped | 0.815 | 0.031 | 4 | - | 0.100 | 0.783 | pass (advisory) |
| live.falseFire.share | syncopationbass2.wav | bass-ink | tapped | 0.411 | 0.129 | 4 | - | 0.100 | - | pass (advisory) |
| live.falseFire.share | syncopationbass2.wav | cubes | tapped | 0.373 | 0.071 | 4 | - | 0.100 | 0.403 | pass (advisory) |
| live.falseFire.share | syncopationbass2.wav | dancing-character | tapped | 0.396 | 0.074 | 4 | - | 0.100 | 0.438 | pass (advisory) |
| live.falseFire.share | syncopationbass2.wav | trio-color-wave | tapped | 0.945 | 0.040 | 4 | - | 0.100 | 0.935 | pass (advisory) |
| live.falseFire.share | trap-2to1-double-90.wav | bass-ink | synthetic | 0.000 | 0.000 | 4 | - | 0.100 | - | pass (advisory) |
| live.falseFire.share | trap-2to1-double-90.wav | cubes | synthetic | 0.497 | 0.018 | 4 | - | 0.100 | 0.506 | pass (advisory) |
| live.falseFire.share | trap-2to1-double-90.wav | dancing-character | synthetic | 0.014 | 0.029 | 4 | - | 0.100 | 0.017 | pass (advisory) |
| live.falseFire.share | trap-2to1-double-90.wav | trio-color-wave | synthetic | 0.494 | 0.000 | 4 | - | 0.100 | 0.494 | pass (advisory) |
| live.falseFire.share | trap-2to1-half-140.wav | bass-ink | synthetic | 0.000 | 0.000 | 4 | - | 0.100 | - | pass (advisory) |
| live.falseFire.share | trap-2to1-half-140.wav | cubes | synthetic | 0.000 | 0.000 | 4 | - | 0.100 | 0.000 | pass (advisory) |
| live.falseFire.share | trap-2to1-half-140.wav | dancing-character | synthetic | 0.017 | 0.018 | 4 | - | 0.100 | 0.000 | pass (advisory) |
| live.falseFire.share | trap-2to1-half-140.wav | trio-color-wave | synthetic | 0.000 | 0.000 | 4 | - | 0.100 | 0.000 | pass (advisory) |
| live.falseFire.share | trap-4to3-120.wav | bass-ink | synthetic | 0.000 | 0.000 | 4 | - | 0.100 | - | pass (advisory) |
| live.falseFire.share | trap-4to3-120.wav | cubes | synthetic | 0.659 | 0.017 | 4 | - | 0.100 | 0.667 | pass (advisory) |
| live.falseFire.share | trap-4to3-120.wav | dancing-character | synthetic | 0.000 | 0.024 | 4 | - | 0.100 | 0.029 | pass (advisory) |
| live.falseFire.share | trap-4to3-120.wav | trio-color-wave | synthetic | 0.603 | 0.000 | 4 | - | 0.100 | 0.603 | pass (advisory) |
| live.gate.secondsAfterLock | 6-8-time.wav | dancing-character | tapped | - | 0.00 | 0 | 4.00 | 2.00 | - | n/a |
| live.gate.secondsAfterLock | bassline-kick-120.wav | dancing-character | synthetic | - | 0.00 | 0 | 4.00 | 2.00 | - | unavailable (advisory) |
| live.gate.secondsAfterLock | beatless.wav | dancing-character | beatless | - | 0.00 | 0 | 4.00 | 2.00 | - | n/a |
| live.gate.secondsAfterLock | click-120.wav | dancing-character | synthetic | - | 0.00 | 0 | 4.00 | 2.00 | - | n/a |
| live.gate.secondsAfterLock | click-140.wav | dancing-character | synthetic | - | 0.00 | 0 | 4.00 | 2.00 | - | n/a |
| live.gate.secondsAfterLock | click-174.wav | dancing-character | synthetic | - | 0.00 | 0 | 4.00 | 2.00 | - | n/a |
| live.gate.secondsAfterLock | click-90.wav | dancing-character | synthetic | - | 0.00 | 0 | 4.00 | 2.00 | - | n/a |
| live.gate.secondsAfterLock | drifting-tempo.wav | dancing-character | drifting | 2.51 | 0.87 | 4 | 4.00 | 2.00 | 4.60 | pass (advisory) |
| live.gate.secondsAfterLock | drums-100.wav | dancing-character | synthetic | 2.89 | 1.33 | 4 | 4.00 | 2.00 | 4.86 | pass (advisory) |
| live.gate.secondsAfterLock | drums-128.wav | dancing-character | synthetic | 2.75 | 0.03 | 4 | 4.00 | 2.00 | 3.89 | pass (advisory) |
| live.gate.secondsAfterLock | drums-150.wav | dancing-character | synthetic | 3.57 | 0.64 | 4 | 4.00 | 2.00 | 4.52 | pass (advisory) |
| live.gate.secondsAfterLock | half-time-shuffle.wav | dancing-character | tapped | 10.37 | 0.01 | 4 | 4.00 | 2.00 | 10.74 | fail (advisory) |
| live.gate.secondsAfterLock | high-bpm-dnb.wav | dancing-character | tapped | 1.68 | 0.00 | 4 | 4.00 | 2.00 | - | pass (advisory) |
| live.gate.secondsAfterLock | imyourgirl.wav | dancing-character | tapped | 2.16 | 0.90 | 4 | 4.00 | 2.00 | 4.54 | pass (advisory) |
| live.gate.secondsAfterLock | lonley.wav | dancing-character | tapped | 5.30 | 0.02 | 4 | 4.00 | 2.00 | 5.62 | fail (advisory) |
| live.gate.secondsAfterLock | low-bpm-rnb.wav | dancing-character | tapped | 12.37 | 8.54 | 4 | 4.00 | 2.00 | 20.21 | fail (advisory) |
| live.gate.secondsAfterLock | no-kick-124.wav | dancing-character | synthetic | - | 0.00 | 0 | 4.00 | 2.00 | - | n/a |
| live.gate.secondsAfterLock | pad-lead-groove-110.wav | dancing-character | synthetic | - | 0.00 | 0 | 4.00 | 2.00 | - | n/a |
| live.gate.secondsAfterLock | summer2000.wav | dancing-character | tapped | 7.16 | 2.62 | 4 | 4.00 | 2.00 | 7.67 | fail (advisory) |
| live.gate.secondsAfterLock | syncopation-no-kick.wav | dancing-character | tapped | - | 0.00 | 0 | 4.00 | 2.00 | - | n/a |
| live.gate.secondsAfterLock | syncopationbass.wav | dancing-character | tapped | 1.56 | 0.01 | 4 | 4.00 | 2.00 | 15.03 | pass (advisory) |
| live.gate.secondsAfterLock | syncopationbass2.wav | dancing-character | tapped | 3.58 | 1.89 | 4 | 4.00 | 2.00 | 4.06 | pass (advisory) |
| live.gate.secondsAfterLock | trap-2to1-double-90.wav | dancing-character | synthetic | 2.87 | 0.67 | 4 | 4.00 | 2.00 | 5.85 | pass (advisory) |
| live.gate.secondsAfterLock | trap-2to1-half-140.wav | dancing-character | synthetic | 1.59 | 2.62 | 4 | 4.00 | 2.00 | 5.03 | pass (advisory) |
| live.gate.secondsAfterLock | trap-4to3-120.wav | dancing-character | synthetic | 0.69 | 0.27 | 4 | 4.00 | 2.00 | 4.32 | pass (advisory) |
| live.hit.share50ms | 6-8-time.wav | bass-ink | tapped | - | 0.000 | 0 | - | 0.900 | - | n/a |
| live.hit.share50ms | 6-8-time.wav | cubes | tapped | - | 0.000 | 0 | - | 0.900 | - | n/a |
| live.hit.share50ms | 6-8-time.wav | dancing-character | tapped | - | 0.000 | 0 | - | 0.900 | - | n/a |
| live.hit.share50ms | bassline-kick-120.wav | bass-ink | synthetic | - | 0.000 | 0 | - | 0.900 | - | unavailable (advisory) |
| live.hit.share50ms | bassline-kick-120.wav | cubes | synthetic | - | 0.000 | 0 | - | 0.900 | - | unavailable (advisory) |
| live.hit.share50ms | bassline-kick-120.wav | dancing-character | synthetic | - | 0.000 | 0 | - | 0.900 | - | unavailable (advisory) |
| live.hit.share50ms | beatless.wav | bass-ink | beatless | - | 0.000 | 0 | - | 0.900 | - | n/a |
| live.hit.share50ms | beatless.wav | cubes | beatless | - | 0.000 | 0 | - | 0.900 | - | n/a |
| live.hit.share50ms | beatless.wav | dancing-character | beatless | - | 0.000 | 0 | - | 0.900 | - | n/a |
| live.hit.share50ms | click-120.wav | bass-ink | synthetic | - | 0.000 | 0 | - | 0.900 | - | n/a |
| live.hit.share50ms | click-120.wav | cubes | synthetic | - | 0.000 | 0 | - | 0.900 | - | n/a |
| live.hit.share50ms | click-120.wav | dancing-character | synthetic | - | 0.000 | 0 | - | 0.900 | - | n/a |
| live.hit.share50ms | click-120.wav | trio-color-wave | synthetic | - | 0.000 | 0 | - | 0.900 | - | n/a |
| live.hit.share50ms | click-140.wav | bass-ink | synthetic | - | 0.000 | 0 | - | 0.900 | - | n/a |
| live.hit.share50ms | click-140.wav | cubes | synthetic | - | 0.000 | 0 | - | 0.900 | - | n/a |
| live.hit.share50ms | click-140.wav | dancing-character | synthetic | - | 0.000 | 0 | - | 0.900 | - | n/a |
| live.hit.share50ms | click-174.wav | bass-ink | synthetic | - | 0.000 | 0 | - | 0.900 | - | n/a |
| live.hit.share50ms | click-174.wav | cubes | synthetic | - | 0.000 | 0 | - | 0.900 | - | n/a |
| live.hit.share50ms | click-174.wav | dancing-character | synthetic | - | 0.000 | 0 | - | 0.900 | - | n/a |
| live.hit.share50ms | click-90.wav | bass-ink | synthetic | - | 0.000 | 0 | - | 0.900 | - | n/a |
| live.hit.share50ms | click-90.wav | cubes | synthetic | - | 0.000 | 0 | - | 0.900 | - | n/a |
| live.hit.share50ms | click-90.wav | dancing-character | synthetic | - | 0.000 | 0 | - | 0.900 | - | n/a |
| live.hit.share50ms | drifting-tempo.wav | bass-ink | drifting | 0.429 | 0.196 | 4 | - | 0.900 | - | pass (advisory) |
| live.hit.share50ms | drifting-tempo.wav | cubes | drifting | 0.098 | 0.054 | 4 | - | 0.900 | 0.080 | pass (advisory) |
| live.hit.share50ms | drifting-tempo.wav | dancing-character | drifting | 0.268 | 0.286 | 4 | - | 0.900 | 0.286 | pass (advisory) |
| live.hit.share50ms | drifting-tempo.wav | trio-color-wave | drifting | 0.366 | 0.107 | 4 | - | 0.900 | 0.366 | pass (advisory) |
| live.hit.share50ms | drums-100.wav | bass-ink | synthetic | 0.796 | 0.000 | 4 | - | 0.900 | - | pass (advisory) |
| live.hit.share50ms | drums-100.wav | cubes | synthetic | 0.255 | 0.010 | 4 | - | 0.900 | 0.255 | pass (advisory) |
| live.hit.share50ms | drums-100.wav | dancing-character | synthetic | 0.809 | 0.054 | 4 | - | 0.900 | 0.000 | pass (advisory) |
| live.hit.share50ms | drums-100.wav | trio-color-wave | synthetic | 0.265 | 0.000 | 4 | - | 0.900 | 0.265 | pass (advisory) |
| live.hit.share50ms | drums-128.wav | bass-ink | synthetic | 0.810 | 0.032 | 4 | - | 0.900 | - | pass (advisory) |
| live.hit.share50ms | drums-128.wav | cubes | synthetic | 0.262 | 0.008 | 4 | - | 0.900 | 0.270 | pass (advisory) |
| live.hit.share50ms | drums-128.wav | dancing-character | synthetic | 0.817 | 0.023 | 4 | - | 0.900 | 0.760 | pass (advisory) |
| live.hit.share50ms | drums-128.wav | trio-color-wave | synthetic | 0.270 | 0.000 | 4 | - | 0.900 | 0.270 | pass (advisory) |
| live.hit.share50ms | drums-150.wav | bass-ink | synthetic | - | 0.000 | 0 | - | 0.900 | - | unavailable (advisory) |
| live.hit.share50ms | drums-150.wav | cubes | synthetic | 0.465 | 0.028 | 4 | - | 0.900 | 0.472 | pass (advisory) |
| live.hit.share50ms | drums-150.wav | dancing-character | synthetic | 0.786 | 0.033 | 4 | - | 0.900 | 0.757 | pass (advisory) |
| live.hit.share50ms | drums-150.wav | trio-color-wave | synthetic | 0.260 | 0.000 | 4 | - | 0.900 | 0.260 | pass (advisory) |
| live.hit.share50ms | half-time-shuffle.wav | bass-ink | tapped | 0.176 | 0.027 | 4 | - | 0.900 | - | pass (advisory) |
| live.hit.share50ms | half-time-shuffle.wav | cubes | tapped | 0.338 | 0.054 | 4 | - | 0.900 | 0.365 | fail (advisory) |
| live.hit.share50ms | half-time-shuffle.wav | dancing-character | tapped | 0.135 | 0.027 | 4 | - | 0.900 | 0.135 | pass (advisory) |
| live.hit.share50ms | half-time-shuffle.wav | trio-color-wave | tapped | 0.405 | 0.081 | 4 | - | 0.900 | 0.405 | pass (advisory) |
| live.hit.share50ms | high-bpm-dnb.wav | bass-ink | tapped | 0.024 | 0.047 | 2 | - | 0.900 | - | unavailable (advisory) |
| live.hit.share50ms | high-bpm-dnb.wav | cubes | tapped | 0.024 | 0.012 | 4 | - | 0.900 | 0.012 | pass (advisory) |
| live.hit.share50ms | high-bpm-dnb.wav | dancing-character | tapped | 0.048 | 0.012 | 4 | - | 0.900 | - | pass (advisory) |
| live.hit.share50ms | high-bpm-dnb.wav | trio-color-wave | tapped | 0.041 | 0.024 | 4 | - | 0.900 | 0.035 | pass (advisory) |
| live.hit.share50ms | imyourgirl.wav | bass-ink | tapped | 0.493 | 0.118 | 4 | - | 0.900 | - | pass (advisory) |
| live.hit.share50ms | imyourgirl.wav | cubes | tapped | 0.632 | 0.066 | 4 | - | 0.900 | 0.618 | pass (advisory) |
| live.hit.share50ms | imyourgirl.wav | dancing-character | tapped | 0.467 | 0.118 | 4 | - | 0.900 | 0.428 | pass (advisory) |
| live.hit.share50ms | imyourgirl.wav | trio-color-wave | tapped | 0.809 | 0.079 | 4 | - | 0.900 | 0.809 | pass (advisory) |
| live.hit.share50ms | lonley.wav | bass-ink | tapped | 0.492 | 0.108 | 4 | - | 0.900 | - | pass (advisory) |
| live.hit.share50ms | lonley.wav | cubes | tapped | 0.169 | 0.031 | 4 | - | 0.900 | 0.114 | pass (advisory) |
| live.hit.share50ms | lonley.wav | dancing-character | tapped | 0.485 | 0.169 | 4 | - | 0.900 | 0.293 | pass (advisory) |
| live.hit.share50ms | lonley.wav | trio-color-wave | tapped | 0.154 | 0.000 | 4 | - | 0.900 | 0.171 | fail (advisory) |
| live.hit.share50ms | low-bpm-rnb.wav | bass-ink | tapped | 0.129 | 0.257 | 2 | - | 0.900 | - | unavailable (advisory) |
| live.hit.share50ms | low-bpm-rnb.wav | cubes | tapped | 0.157 | 0.029 | 4 | - | 0.900 | 0.157 | pass (advisory) |
| live.hit.share50ms | low-bpm-rnb.wav | dancing-character | tapped | 0.157 | 0.209 | 4 | - | 0.900 | 0.000 | pass (advisory) |
| live.hit.share50ms | low-bpm-rnb.wav | trio-color-wave | tapped | 0.157 | 0.029 | 4 | - | 0.900 | 0.200 | fail (advisory) |
| live.hit.share50ms | no-kick-124.wav | bass-ink | synthetic | - | 0.000 | 0 | - | 0.900 | - | n/a |
| live.hit.share50ms | no-kick-124.wav | cubes | synthetic | - | 0.000 | 0 | - | 0.900 | - | n/a |
| live.hit.share50ms | no-kick-124.wav | dancing-character | synthetic | - | 0.000 | 0 | - | 0.900 | - | n/a |
| live.hit.share50ms | pad-lead-groove-110.wav | bass-ink | synthetic | - | 0.000 | 0 | - | 0.900 | - | n/a |
| live.hit.share50ms | pad-lead-groove-110.wav | cubes | synthetic | - | 0.000 | 0 | - | 0.900 | - | n/a |
| live.hit.share50ms | pad-lead-groove-110.wav | dancing-character | synthetic | - | 0.000 | 0 | - | 0.900 | - | n/a |
| live.hit.share50ms | summer2000.wav | bass-ink | tapped | 0.009 | 0.017 | 4 | - | 0.900 | - | pass (advisory) |
| live.hit.share50ms | summer2000.wav | cubes | tapped | 0.269 | 0.056 | 4 | - | 0.900 | 0.034 | pass (advisory) |
| live.hit.share50ms | summer2000.wav | dancing-character | tapped | 0.000 | 0.017 | 4 | - | 0.900 | 0.017 | fail (advisory) |
| live.hit.share50ms | summer2000.wav | trio-color-wave | tapped | 0.148 | 0.037 | 4 | - | 0.900 | 0.119 | pass (advisory) |
| live.hit.share50ms | syncopation-no-kick.wav | bass-ink | tapped | - | 0.000 | 0 | - | 0.900 | - | n/a |
| live.hit.share50ms | syncopation-no-kick.wav | cubes | tapped | - | 0.000 | 0 | - | 0.900 | - | n/a |
| live.hit.share50ms | syncopation-no-kick.wav | dancing-character | tapped | - | 0.000 | 0 | - | 0.900 | - | n/a |
| live.hit.share50ms | syncopationbass.wav | bass-ink | tapped | 0.152 | 0.089 | 4 | - | 0.900 | - | pass (advisory) |
| live.hit.share50ms | syncopationbass.wav | cubes | tapped | 0.161 | 0.036 | 4 | - | 0.900 | 0.161 | pass (advisory) |
| live.hit.share50ms | syncopationbass.wav | dancing-character | tapped | 0.125 | 0.018 | 4 | - | 0.900 | 0.036 | pass (advisory) |
| live.hit.share50ms | syncopationbass.wav | trio-color-wave | tapped | 0.089 | 0.018 | 4 | - | 0.900 | 0.107 | fail (advisory) |
| live.hit.share50ms | syncopationbass2.wav | bass-ink | tapped | 0.492 | 0.129 | 4 | - | 0.900 | - | pass (advisory) |
| live.hit.share50ms | syncopationbass2.wav | cubes | tapped | 0.648 | 0.055 | 4 | - | 0.900 | 0.629 | pass (advisory) |
| live.hit.share50ms | syncopationbass2.wav | dancing-character | tapped | 0.484 | 0.074 | 4 | - | 0.900 | 0.431 | pass (advisory) |
| live.hit.share50ms | syncopationbass2.wav | trio-color-wave | tapped | 0.032 | 0.032 | 4 | - | 0.900 | 0.032 | pass (advisory) |
| live.hit.share50ms | trap-2to1-double-90.wav | bass-ink | synthetic | 0.795 | 0.045 | 4 | - | 0.900 | - | pass (advisory) |
| live.hit.share50ms | trap-2to1-double-90.wav | cubes | synthetic | 1.000 | 0.000 | 4 | - | 0.900 | 1.000 | pass (advisory) |
| live.hit.share50ms | trap-2to1-double-90.wav | dancing-character | synthetic | 0.798 | 0.037 | 4 | - | 0.900 | 0.702 | pass (advisory) |
| live.hit.share50ms | trap-2to1-double-90.wav | trio-color-wave | synthetic | 1.000 | 0.000 | 4 | - | 0.900 | 1.000 | pass (advisory) |
| live.hit.share50ms | trap-2to1-half-140.wav | bass-ink | synthetic | 0.884 | 0.000 | 4 | - | 0.900 | - | pass (advisory) |
| live.hit.share50ms | trap-2to1-half-140.wav | cubes | synthetic | 0.507 | 0.000 | 4 | - | 0.900 | 0.507 | pass (advisory) |
| live.hit.share50ms | trap-2to1-half-140.wav | dancing-character | synthetic | 0.845 | 0.061 | 4 | - | 0.900 | 0.742 | pass (advisory) |
| live.hit.share50ms | trap-2to1-half-140.wav | trio-color-wave | synthetic | 0.507 | 0.000 | 4 | - | 0.900 | 0.507 | pass (advisory) |
| live.hit.share50ms | trap-4to3-120.wav | bass-ink | synthetic | 0.712 | 0.017 | 4 | - | 0.900 | - | pass (advisory) |
| live.hit.share50ms | trap-4to3-120.wav | cubes | synthetic | 0.491 | 0.000 | 4 | - | 0.900 | 0.491 | pass (advisory) |
| live.hit.share50ms | trap-4to3-120.wav | dancing-character | synthetic | 0.717 | 0.054 | 4 | - | 0.900 | 0.569 | pass (advisory) |
| live.hit.share50ms | trap-4to3-120.wav | trio-color-wave | synthetic | 0.492 | 0.000 | 4 | - | 0.900 | 0.492 | pass (advisory) |
| live.lock.spreadSeconds | 6-8-time.wav | dancing-character | tapped | 0.02 | 0.16 | 4 | 2.00 | - | 0.05 | pass (advisory) |
| live.lock.spreadSeconds | bassline-kick-120.wav | dancing-character | synthetic | - | 0.00 | 0 | 2.00 | - | - | n/a |
| live.lock.spreadSeconds | beatless.wav | dancing-character | beatless | - | 0.00 | 0 | 2.00 | - | - | n/a |
| live.lock.spreadSeconds | click-120.wav | dancing-character | synthetic | - | 0.00 | 0 | 2.00 | - | - | n/a |
| live.lock.spreadSeconds | click-140.wav | dancing-character | synthetic | - | 0.00 | 0 | 2.00 | - | - | n/a |
| live.lock.spreadSeconds | click-174.wav | dancing-character | synthetic | - | 0.00 | 0 | 2.00 | - | - | n/a |
| live.lock.spreadSeconds | click-90.wav | dancing-character | synthetic | - | 0.00 | 0 | 2.00 | - | - | n/a |
| live.lock.spreadSeconds | drifting-tempo.wav | dancing-character | drifting | 0.02 | 5.11 | 4 | 2.00 | - | 0.01 | pass (advisory) |
| live.lock.spreadSeconds | drums-100.wav | dancing-character | synthetic | - | 0.00 | 0 | 2.00 | - | - | n/a |
| live.lock.spreadSeconds | drums-128.wav | dancing-character | synthetic | - | 0.00 | 0 | 2.00 | - | - | n/a |
| live.lock.spreadSeconds | drums-150.wav | dancing-character | synthetic | - | 0.00 | 0 | 2.00 | - | - | n/a |
| live.lock.spreadSeconds | half-time-shuffle.wav | dancing-character | tapped | 0.01 | 0.02 | 4 | 2.00 | - | 0.00 | pass (advisory) |
| live.lock.spreadSeconds | high-bpm-dnb.wav | dancing-character | tapped | 0.00 | 0.01 | 4 | 2.00 | - | - | pass (advisory) |
| live.lock.spreadSeconds | imyourgirl.wav | dancing-character | tapped | 0.13 | 0.15 | 4 | 2.00 | - | 0.01 | pass (advisory) |
| live.lock.spreadSeconds | lonley.wav | dancing-character | tapped | 0.00 | 0.01 | 4 | 2.00 | - | 0.02 | pass (advisory) |
| live.lock.spreadSeconds | low-bpm-rnb.wav | dancing-character | tapped | 4.91 | 5.02 | 4 | 2.00 | - | 0.04 | fail (advisory) |
| live.lock.spreadSeconds | no-kick-124.wav | dancing-character | synthetic | - | 0.00 | 0 | 2.00 | - | - | n/a |
| live.lock.spreadSeconds | pad-lead-groove-110.wav | dancing-character | synthetic | - | 0.00 | 0 | 2.00 | - | - | n/a |
| live.lock.spreadSeconds | summer2000.wav | dancing-character | tapped | 0.00 | 0.03 | 4 | 2.00 | - | 0.02 | pass (advisory) |
| live.lock.spreadSeconds | syncopation-no-kick.wav | dancing-character | tapped | 0.01 | 0.02 | 4 | 2.00 | - | 0.06 | pass (advisory) |
| live.lock.spreadSeconds | syncopationbass.wav | dancing-character | tapped | 0.01 | 0.01 | 4 | 2.00 | - | 0.02 | pass (advisory) |
| live.lock.spreadSeconds | syncopationbass2.wav | dancing-character | tapped | 0.01 | 0.02 | 4 | 2.00 | - | 0.00 | pass (advisory) |
| live.lock.spreadSeconds | trap-2to1-double-90.wav | dancing-character | synthetic | - | 0.00 | 0 | 2.00 | - | - | n/a |
| live.lock.spreadSeconds | trap-2to1-half-140.wav | dancing-character | synthetic | - | 0.00 | 0 | 2.00 | - | - | n/a |
| live.lock.spreadSeconds | trap-4to3-120.wav | dancing-character | synthetic | - | 0.00 | 0 | 2.00 | - | - | n/a |
| live.reaction.latencyMs | 6-8-time.wav | bass-ink | tapped | - | 0.0 | 0 | - | 46.7 | - | n/a |
| live.reaction.latencyMs | 6-8-time.wav | cubes | tapped | - | 0.0 | 0 | - | 46.7 | - | n/a |
| live.reaction.latencyMs | 6-8-time.wav | dancing-character | tapped | - | 0.0 | 0 | - | 46.7 | - | n/a |
| live.reaction.latencyMs | bassline-kick-120.wav | bass-ink | synthetic | - | 0.0 | 0 | - | 46.7 | - | unavailable (advisory) |
| live.reaction.latencyMs | bassline-kick-120.wav | cubes | synthetic | - | 0.0 | 0 | - | 46.7 | - | unavailable (advisory) |
| live.reaction.latencyMs | bassline-kick-120.wav | dancing-character | synthetic | - | 0.0 | 0 | - | 46.7 | - | unavailable (advisory) |
| live.reaction.latencyMs | beatless.wav | bass-ink | beatless | - | 0.0 | 0 | - | 46.7 | - | n/a |
| live.reaction.latencyMs | beatless.wav | cubes | beatless | - | 0.0 | 0 | - | 46.7 | - | n/a |
| live.reaction.latencyMs | beatless.wav | dancing-character | beatless | - | 0.0 | 0 | - | 46.7 | - | n/a |
| live.reaction.latencyMs | click-120.wav | bass-ink | synthetic | - | 0.0 | 0 | - | 46.7 | - | n/a |
| live.reaction.latencyMs | click-120.wav | cubes | synthetic | - | 0.0 | 0 | - | 46.7 | - | n/a |
| live.reaction.latencyMs | click-120.wav | dancing-character | synthetic | - | 0.0 | 0 | - | 46.7 | - | n/a |
| live.reaction.latencyMs | click-120.wav | trio-color-wave | synthetic | - | 0.0 | 0 | - | 46.7 | - | n/a |
| live.reaction.latencyMs | click-140.wav | bass-ink | synthetic | - | 0.0 | 0 | - | 46.7 | - | n/a |
| live.reaction.latencyMs | click-140.wav | cubes | synthetic | - | 0.0 | 0 | - | 46.7 | - | n/a |
| live.reaction.latencyMs | click-140.wav | dancing-character | synthetic | - | 0.0 | 0 | - | 46.7 | - | n/a |
| live.reaction.latencyMs | click-174.wav | bass-ink | synthetic | - | 0.0 | 0 | - | 46.7 | - | n/a |
| live.reaction.latencyMs | click-174.wav | cubes | synthetic | - | 0.0 | 0 | - | 46.7 | - | n/a |
| live.reaction.latencyMs | click-174.wav | dancing-character | synthetic | - | 0.0 | 0 | - | 46.7 | - | n/a |
| live.reaction.latencyMs | click-90.wav | bass-ink | synthetic | - | 0.0 | 0 | - | 46.7 | - | n/a |
| live.reaction.latencyMs | click-90.wav | cubes | synthetic | - | 0.0 | 0 | - | 46.7 | - | n/a |
| live.reaction.latencyMs | click-90.wav | dancing-character | synthetic | - | 0.0 | 0 | - | 46.7 | - | n/a |
| live.reaction.latencyMs | drifting-tempo.wav | bass-ink | drifting | 9.3 | 0.5 | 4 | - | 46.7 | - | pass (advisory) |
| live.reaction.latencyMs | drifting-tempo.wav | cubes | drifting | 220.3 | 7.3 | 4 | - | 46.7 | 223.4 | pass (advisory) |
| live.reaction.latencyMs | drifting-tempo.wav | dancing-character | drifting | 9.7 | 7.7 | 4 | - | 46.7 | 15.2 | pass (advisory) |
| live.reaction.latencyMs | drifting-tempo.wav | trio-color-wave | drifting | 83.3 | 11.0 | 4 | - | 46.7 | 87.3 | pass (advisory) |
| live.reaction.latencyMs | drums-100.wav | bass-ink | synthetic | 31.0 | 0.0 | 4 | - | 46.7 | - | pass (advisory) |
| live.reaction.latencyMs | drums-100.wav | cubes | synthetic | 20.0 | 0.0 | 4 | - | 46.7 | 22.7 | pass (advisory) |
| live.reaction.latencyMs | drums-100.wav | dancing-character | synthetic | 28.2 | 11.0 | 4 | - | 46.7 | - | pass (advisory) |
| live.reaction.latencyMs | drums-100.wav | trio-color-wave | synthetic | 9.3 | 10.7 | 4 | - | 46.7 | 10.7 | pass (advisory) |
| live.reaction.latencyMs | drums-128.wav | bass-ink | synthetic | 34.8 | 5.0 | 4 | - | 46.7 | - | pass (advisory) |
| live.reaction.latencyMs | drums-128.wav | cubes | synthetic | 28.5 | 4.0 | 4 | - | 46.7 | 29.3 | pass (advisory) |
| live.reaction.latencyMs | drums-128.wav | dancing-character | synthetic | 35.2 | 3.3 | 4 | - | 46.7 | 34.5 | pass (advisory) |
| live.reaction.latencyMs | drums-128.wav | trio-color-wave | synthetic | 15.0 | 3.3 | 4 | - | 46.7 | 14.5 | pass (advisory) |
| live.reaction.latencyMs | drums-150.wav | bass-ink | synthetic | - | 0.0 | 0 | - | 46.7 | - | unavailable (advisory) |
| live.reaction.latencyMs | drums-150.wav | cubes | synthetic | 28.0 | 2.7 | 4 | - | 46.7 | 30.8 | pass (advisory) |
| live.reaction.latencyMs | drums-150.wav | dancing-character | synthetic | 31.0 | 11.0 | 4 | - | 46.7 | 31.0 | pass (advisory) |
| live.reaction.latencyMs | drums-150.wav | trio-color-wave | synthetic | 10.7 | 10.7 | 4 | - | 46.7 | 9.3 | pass (advisory) |
| live.reaction.latencyMs | half-time-shuffle.wav | bass-ink | tapped | 50.8 | 10.8 | 4 | - | 46.7 | - | pass (advisory) |
| live.reaction.latencyMs | half-time-shuffle.wav | cubes | tapped | 47.3 | 6.7 | 4 | - | 46.7 | 49.4 | pass (advisory) |
| live.reaction.latencyMs | half-time-shuffle.wav | dancing-character | tapped | 70.6 | 6.8 | 4 | - | 46.7 | 75.7 | pass (advisory) |
| live.reaction.latencyMs | half-time-shuffle.wav | trio-color-wave | tapped | 38.7 | 2.7 | 4 | - | 46.7 | 42.7 | pass (advisory) |
| live.reaction.latencyMs | high-bpm-dnb.wav | bass-ink | tapped | 103.0 | 10.7 | 2 | - | 46.7 | - | unavailable (advisory) |
| live.reaction.latencyMs | high-bpm-dnb.wav | cubes | tapped | 97.2 | 16.0 | 4 | - | 46.7 | 100.7 | pass (advisory) |
| live.reaction.latencyMs | high-bpm-dnb.wav | dancing-character | tapped | 110.0 | 10.5 | 4 | - | 46.7 | - | pass (advisory) |
| live.reaction.latencyMs | high-bpm-dnb.wav | trio-color-wave | tapped | 68.3 | 6.5 | 4 | - | 46.7 | 66.5 | pass (advisory) |
| live.reaction.latencyMs | imyourgirl.wav | bass-ink | tapped | 49.5 | 0.7 | 4 | - | 46.7 | - | pass (advisory) |
| live.reaction.latencyMs | imyourgirl.wav | cubes | tapped | 49.0 | 2.7 | 4 | - | 46.7 | 49.0 | pass (advisory) |
| live.reaction.latencyMs | imyourgirl.wav | dancing-character | tapped | 49.7 | 2.7 | 4 | - | 46.7 | 49.6 | pass (advisory) |
| live.reaction.latencyMs | imyourgirl.wav | trio-color-wave | tapped | 27.3 | 8.0 | 4 | - | 46.7 | 25.5 | pass (advisory) |
| live.reaction.latencyMs | lonley.wav | bass-ink | tapped | 38.8 | 3.0 | 4 | - | 46.7 | - | pass (advisory) |
| live.reaction.latencyMs | lonley.wav | cubes | tapped | 55.0 | 10.5 | 4 | - | 46.7 | 70.9 | pass (advisory) |
| live.reaction.latencyMs | lonley.wav | dancing-character | tapped | 38.8 | 11.0 | 4 | - | 46.7 | 53.3 | pass (advisory) |
| live.reaction.latencyMs | lonley.wav | trio-color-wave | tapped | 30.8 | 9.5 | 4 | - | 46.7 | 38.8 | pass (advisory) |
| live.reaction.latencyMs | low-bpm-rnb.wav | bass-ink | tapped | 49.7 | 0.0 | 1 | - | 46.7 | - | unavailable (advisory) |
| live.reaction.latencyMs | low-bpm-rnb.wav | cubes | tapped | 28.0 | 13.7 | 4 | - | 46.7 | 33.3 | pass (advisory) |
| live.reaction.latencyMs | low-bpm-rnb.wav | dancing-character | tapped | 38.3 | 5.7 | 4 | - | 46.7 | - | pass (advisory) |
| live.reaction.latencyMs | low-bpm-rnb.wav | trio-color-wave | tapped | 65.1 | 10.1 | 4 | - | 46.7 | 69.2 | pass (advisory) |
| live.reaction.latencyMs | no-kick-124.wav | bass-ink | synthetic | - | 0.0 | 0 | - | 46.7 | - | n/a |
| live.reaction.latencyMs | no-kick-124.wav | cubes | synthetic | - | 0.0 | 0 | - | 46.7 | - | n/a |
| live.reaction.latencyMs | no-kick-124.wav | dancing-character | synthetic | - | 0.0 | 0 | - | 46.7 | - | n/a |
| live.reaction.latencyMs | pad-lead-groove-110.wav | bass-ink | synthetic | - | 0.0 | 0 | - | 46.7 | - | n/a |
| live.reaction.latencyMs | pad-lead-groove-110.wav | cubes | synthetic | - | 0.0 | 0 | - | 46.7 | - | n/a |
| live.reaction.latencyMs | pad-lead-groove-110.wav | dancing-character | synthetic | - | 0.0 | 0 | - | 46.7 | - | n/a |
| live.reaction.latencyMs | summer2000.wav | bass-ink | tapped | 229.5 | 10.7 | 4 | - | 46.7 | - | pass (advisory) |
| live.reaction.latencyMs | summer2000.wav | cubes | tapped | 47.4 | 10.7 | 4 | - | 46.7 | 144.2 | pass (advisory) |
| live.reaction.latencyMs | summer2000.wav | dancing-character | tapped | 169.5 | 62.0 | 4 | - | 46.7 | 104.0 | fail (advisory) |
| live.reaction.latencyMs | summer2000.wav | trio-color-wave | tapped | 41.4 | 16.0 | 4 | - | 46.7 | 90.5 | pass (advisory) |
| live.reaction.latencyMs | syncopation-no-kick.wav | bass-ink | tapped | - | 0.0 | 0 | - | 46.7 | - | n/a |
| live.reaction.latencyMs | syncopation-no-kick.wav | cubes | tapped | - | 0.0 | 0 | - | 46.7 | - | n/a |
| live.reaction.latencyMs | syncopation-no-kick.wav | dancing-character | tapped | - | 0.0 | 0 | - | 46.7 | - | n/a |
| live.reaction.latencyMs | syncopationbass.wav | bass-ink | tapped | 69.2 | 27.7 | 4 | - | 46.7 | - | pass (advisory) |
| live.reaction.latencyMs | syncopationbass.wav | cubes | tapped | 77.8 | 10.7 | 4 | - | 46.7 | 69.7 | pass (advisory) |
| live.reaction.latencyMs | syncopationbass.wav | dancing-character | tapped | 87.0 | 10.5 | 4 | - | 46.7 | 89.9 | pass (advisory) |
| live.reaction.latencyMs | syncopationbass.wav | trio-color-wave | tapped | 64.0 | 8.0 | 4 | - | 46.7 | 68.0 | pass (advisory) |
| live.reaction.latencyMs | syncopationbass2.wav | bass-ink | tapped | 49.3 | 10.7 | 4 | - | 46.7 | - | pass (advisory) |
| live.reaction.latencyMs | syncopationbass2.wav | cubes | tapped | 44.9 | 10.1 | 4 | - | 46.7 | 45.0 | pass (advisory) |
| live.reaction.latencyMs | syncopationbass2.wav | dancing-character | tapped | 49.3 | 0.4 | 4 | - | 46.7 | 49.2 | pass (advisory) |
| live.reaction.latencyMs | syncopationbass2.wav | trio-color-wave | tapped | 68.3 | 1.2 | 4 | - | 46.7 | 68.2 | pass (advisory) |
| live.reaction.latencyMs | trap-2to1-double-90.wav | bass-ink | synthetic | 33.3 | 0.0 | 4 | - | 46.7 | - | pass (advisory) |
| live.reaction.latencyMs | trap-2to1-double-90.wav | cubes | synthetic | 31.0 | 5.3 | 4 | - | 46.7 | 31.0 | pass (advisory) |
| live.reaction.latencyMs | trap-2to1-double-90.wav | dancing-character | synthetic | 33.3 | 2.3 | 4 | - | 46.7 | 33.3 | pass (advisory) |
| live.reaction.latencyMs | trap-2to1-double-90.wav | trio-color-wave | synthetic | 35.7 | 3.0 | 4 | - | 46.7 | 35.8 | pass (advisory) |
| live.reaction.latencyMs | trap-2to1-half-140.wav | bass-ink | synthetic | 25.7 | 0.7 | 4 | - | 46.7 | - | pass (advisory) |
| live.reaction.latencyMs | trap-2to1-half-140.wav | cubes | synthetic | 14.5 | 2.6 | 4 | - | 46.7 | 14.6 | pass (advisory) |
| live.reaction.latencyMs | trap-2to1-half-140.wav | dancing-character | synthetic | 25.6 | 0.6 | 4 | - | 46.7 | 24.6 | pass (advisory) |
| live.reaction.latencyMs | trap-2to1-half-140.wav | trio-color-wave | synthetic | 14.5 | 0.9 | 4 | - | 46.7 | 14.3 | pass (advisory) |
| live.reaction.latencyMs | trap-4to3-120.wav | bass-ink | synthetic | 31.0 | 3.0 | 4 | - | 46.7 | - | pass (advisory) |
| live.reaction.latencyMs | trap-4to3-120.wav | cubes | synthetic | 28.0 | 3.0 | 4 | - | 46.7 | 29.9 | pass (advisory) |
| live.reaction.latencyMs | trap-4to3-120.wav | dancing-character | synthetic | 29.0 | 4.0 | 4 | - | 46.7 | 35.5 | pass (advisory) |
| live.reaction.latencyMs | trap-4to3-120.wav | trio-color-wave | synthetic | 29.0 | 8.5 | 4 | - | 46.7 | 29.0 | pass (advisory) |

## onset

| Metric | Track | Class | Value | Floor | Stretch | Pre-hub | Status |
|---|---|---|---|---|---|---|---|
| onset.f50.bass | 6-8-time.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.bass | bassline-kick-120.wav | synthetic | 0.768 | 0.900 | - | - | fail |
| onset.f50.bass | beatless.wav | beatless | - | 0.900 | - | - | n/a |
| onset.f50.bass | click-120.wav | synthetic | - | 0.900 | - | - | n/a |
| onset.f50.bass | click-140.wav | synthetic | - | 0.900 | - | - | n/a |
| onset.f50.bass | click-174.wav | synthetic | - | 0.900 | - | - | n/a |
| onset.f50.bass | click-90.wav | synthetic | - | 0.900 | - | - | n/a |
| onset.f50.bass | drifting-tempo.wav | drifting | - | 0.900 | - | - | n/a |
| onset.f50.bass | drums-100.wav | synthetic | 1.000 | 0.900 | - | - | pass |
| onset.f50.bass | drums-128.wav | synthetic | 1.000 | 0.900 | - | - | pass |
| onset.f50.bass | drums-150.wav | synthetic | 1.000 | 0.900 | - | - | pass |
| onset.f50.bass | half-time-shuffle.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.bass | high-bpm-dnb.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.bass | imyourgirl.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.bass | lonley.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.bass | low-bpm-rnb.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.bass | no-kick-124.wav | synthetic | 1.000 | 0.900 | - | - | pass |
| onset.f50.bass | pad-lead-groove-110.wav | synthetic | - | 0.900 | - | - | n/a |
| onset.f50.bass | summer2000.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.bass | syncopation-no-kick.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.bass | syncopationbass.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.bass | syncopationbass2.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.bass | trap-2to1-double-90.wav | synthetic | - | 0.900 | - | - | n/a |
| onset.f50.bass | trap-2to1-half-140.wav | synthetic | - | 0.900 | - | - | n/a |
| onset.f50.bass | trap-4to3-120.wav | synthetic | - | 0.900 | - | - | n/a |
| onset.f50.highs | 6-8-time.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.highs | bassline-kick-120.wav | synthetic | - | 0.900 | - | - | n/a |
| onset.f50.highs | beatless.wav | beatless | - | 0.900 | - | - | n/a |
| onset.f50.highs | click-120.wav | synthetic | - | 0.900 | - | - | n/a |
| onset.f50.highs | click-140.wav | synthetic | - | 0.900 | - | - | n/a |
| onset.f50.highs | click-174.wav | synthetic | - | 0.900 | - | - | n/a |
| onset.f50.highs | click-90.wav | synthetic | - | 0.900 | - | - | n/a |
| onset.f50.highs | drifting-tempo.wav | drifting | - | 0.900 | - | - | n/a |
| onset.f50.highs | drums-100.wav | synthetic | 1.000 | 0.900 | - | - | pass |
| onset.f50.highs | drums-128.wav | synthetic | 1.000 | 0.900 | - | - | pass |
| onset.f50.highs | drums-150.wav | synthetic | 1.000 | 0.900 | - | - | pass |
| onset.f50.highs | half-time-shuffle.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.highs | high-bpm-dnb.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.highs | imyourgirl.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.highs | lonley.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.highs | low-bpm-rnb.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.highs | no-kick-124.wav | synthetic | 1.000 | 0.900 | - | - | pass |
| onset.f50.highs | pad-lead-groove-110.wav | synthetic | 1.000 | 0.900 | - | - | pass |
| onset.f50.highs | summer2000.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.highs | syncopation-no-kick.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.highs | syncopationbass.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.highs | syncopationbass2.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.highs | trap-2to1-double-90.wav | synthetic | - | 0.900 | - | - | n/a |
| onset.f50.highs | trap-2to1-half-140.wav | synthetic | 1.000 | 0.900 | - | - | pass |
| onset.f50.highs | trap-4to3-120.wav | synthetic | - | 0.900 | - | - | n/a |
| onset.f50.kick | 6-8-time.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.kick | bassline-kick-120.wav | synthetic | 0.808 | 0.900 | - | - | fail |
| onset.f50.kick | beatless.wav | beatless | - | 0.900 | - | - | n/a |
| onset.f50.kick | click-120.wav | synthetic | - | 0.900 | - | - | n/a |
| onset.f50.kick | click-140.wav | synthetic | - | 0.900 | - | - | n/a |
| onset.f50.kick | click-174.wav | synthetic | - | 0.900 | - | - | n/a |
| onset.f50.kick | click-90.wav | synthetic | - | 0.900 | - | - | n/a |
| onset.f50.kick | drifting-tempo.wav | drifting | - | 0.900 | - | - | n/a |
| onset.f50.kick | drums-100.wav | synthetic | 1.000 | 0.900 | - | - | pass |
| onset.f50.kick | drums-128.wav | synthetic | 1.000 | 0.900 | - | - | pass |
| onset.f50.kick | drums-150.wav | synthetic | 1.000 | 0.900 | - | - | pass |
| onset.f50.kick | half-time-shuffle.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.kick | high-bpm-dnb.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.kick | imyourgirl.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.kick | lonley.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.kick | low-bpm-rnb.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.kick | no-kick-124.wav | synthetic | - | 0.900 | - | - | n/a |
| onset.f50.kick | pad-lead-groove-110.wav | synthetic | 1.000 | 0.900 | - | - | pass |
| onset.f50.kick | summer2000.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.kick | syncopation-no-kick.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.kick | syncopationbass.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.kick | syncopationbass2.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.kick | trap-2to1-double-90.wav | synthetic | 1.000 | 0.900 | - | - | pass |
| onset.f50.kick | trap-2to1-half-140.wav | synthetic | 1.000 | 0.900 | - | - | pass |
| onset.f50.kick | trap-4to3-120.wav | synthetic | 1.000 | 0.900 | - | - | pass |
| onset.f50.snare | 6-8-time.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.snare | bassline-kick-120.wav | synthetic | - | 0.900 | - | - | n/a |
| onset.f50.snare | beatless.wav | beatless | - | 0.900 | - | - | n/a |
| onset.f50.snare | click-120.wav | synthetic | 1.000 | 0.900 | - | - | pass |
| onset.f50.snare | click-140.wav | synthetic | 1.000 | 0.900 | - | - | pass |
| onset.f50.snare | click-174.wav | synthetic | 1.000 | 0.900 | - | - | pass |
| onset.f50.snare | click-90.wav | synthetic | 1.000 | 0.900 | - | - | pass |
| onset.f50.snare | drifting-tempo.wav | drifting | - | 0.900 | - | - | n/a |
| onset.f50.snare | drums-100.wav | synthetic | 1.000 | 0.900 | - | - | pass |
| onset.f50.snare | drums-128.wav | synthetic | 1.000 | 0.900 | - | - | pass |
| onset.f50.snare | drums-150.wav | synthetic | 1.000 | 0.900 | - | - | pass |
| onset.f50.snare | half-time-shuffle.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.snare | high-bpm-dnb.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.snare | imyourgirl.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.snare | lonley.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.snare | low-bpm-rnb.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.snare | no-kick-124.wav | synthetic | 1.000 | 0.900 | - | - | pass |
| onset.f50.snare | pad-lead-groove-110.wav | synthetic | 1.000 | 0.900 | - | - | pass |
| onset.f50.snare | summer2000.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.snare | syncopation-no-kick.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.snare | syncopationbass.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.snare | syncopationbass2.wav | tapped | - | 0.900 | - | - | n/a |
| onset.f50.snare | trap-2to1-double-90.wav | synthetic | 1.000 | 0.900 | - | - | pass |
| onset.f50.snare | trap-2to1-half-140.wav | synthetic | - | 0.900 | - | - | n/a |
| onset.f50.snare | trap-4to3-120.wav | synthetic | 1.000 | 0.900 | - | - | pass |

## setDirector

| Metric | Track | Class | Value | Floor | Stretch | Pre-hub | Status |
|---|---|---|---|---|---|---|---|
| setDirector.transitionSeconds.01 | 6-8-time.wav | tapped | 17.533 | - | - | - | pass (report-only) |
| setDirector.transitionSeconds.01 | fredagain1.wav | tapped | 13.400 | - | - | - | pass (report-only) |
| setDirector.transitionSeconds.01 | fredagain2.wav | tapped | 11.533 | - | - | - | pass (report-only) |
| setDirector.transitionSeconds.01 | lonley.wav | tapped | 10.783 | - | - | - | pass (report-only) |
| setDirector.transitionSeconds.01 | summer2000.wav | tapped | 23.567 | - | - | - | pass (report-only) |
| setDirector.transitionSeconds.01 | syncopationbass.wav | tapped | 21.733 | - | - | - | pass (report-only) |
| setDirector.transitionSeconds.02 | fredagain1.wav | tapped | 57.300 | - | - | - | pass (report-only) |
| setDirector.transitionSeconds.02 | fredagain2.wav | tapped | 41.317 | - | - | - | pass (report-only) |
| setDirector.transitionSeconds.02 | syncopationbass.wav | tapped | 31.200 | - | - | - | pass (report-only) |
| setDirector.transitionSeconds.03 | fredagain1.wav | tapped | 86.200 | - | - | - | pass (report-only) |
| setDirector.transitionSeconds.03 | fredagain2.wav | tapped | 65.900 | - | - | - | pass (report-only) |
| setDirector.transitionSeconds.04 | fredagain2.wav | tapped | 73.533 | - | - | - | pass (report-only) |
| setDirector.transitionSeconds.05 | fredagain2.wav | tapped | 81.283 | - | - | - | pass (report-only) |
| setDirector.transitionSeconds.06 | fredagain2.wav | tapped | 85.600 | - | - | - | pass (report-only) |
| setDirector.transitions | 6-8-time.wav | tapped | 1.000 | - | - | - | pass (report-only) |
| setDirector.transitions | beatless.wav | beatless | 0.000 | - | - | - | pass (report-only) |
| setDirector.transitions | drifting-tempo.wav | drifting | 0.000 | - | - | - | pass (report-only) |
| setDirector.transitions | fredagain1.wav | tapped | 3.000 | - | - | - | pass (report-only) |
| setDirector.transitions | fredagain2.wav | tapped | 6.000 | - | - | - | pass (report-only) |
| setDirector.transitions | half-time-shuffle.wav | tapped | 0.000 | - | - | - | pass (report-only) |
| setDirector.transitions | high-bpm-dnb.wav | tapped | 0.000 | - | - | - | pass (report-only) |
| setDirector.transitions | imyourgirl.wav | tapped | 0.000 | - | - | - | pass (report-only) |
| setDirector.transitions | lonley.wav | tapped | 1.000 | - | - | - | pass (report-only) |
| setDirector.transitions | low-bpm-rnb.wav | tapped | 0.000 | - | - | - | pass (report-only) |
| setDirector.transitions | summer2000.wav | tapped | 1.000 | - | - | - | pass (report-only) |
| setDirector.transitions | syncopation-no-kick.wav | tapped | 0.000 | - | - | - | pass (report-only) |
| setDirector.transitions | syncopationbass.wav | tapped | 2.000 | - | - | - | pass (report-only) |
| setDirector.transitions | syncopationbass2.wav | tapped | 0.000 | - | - | - | pass (report-only) |

## tempo

| Metric | Track | Class | Value | Floor | Stretch | Pre-hub | Status |
|---|---|---|---|---|---|---|---|
| tempo.beatlessNeverLocks | 6-8-time.wav | tapped | - | 0 | - | - | n/a |
| tempo.beatlessNeverLocks | bassline-kick-120.wav | synthetic | - | 0 | - | - | n/a |
| tempo.beatlessNeverLocks | beatless.wav | beatless | 1 | 0 | - | - | fail |
| tempo.beatlessNeverLocks | click-120.wav | synthetic | - | 0 | - | - | n/a |
| tempo.beatlessNeverLocks | click-140.wav | synthetic | - | 0 | - | - | n/a |
| tempo.beatlessNeverLocks | click-174.wav | synthetic | - | 0 | - | - | n/a |
| tempo.beatlessNeverLocks | click-90.wav | synthetic | - | 0 | - | - | n/a |
| tempo.beatlessNeverLocks | drifting-tempo.wav | drifting | - | 0 | - | - | n/a |
| tempo.beatlessNeverLocks | drums-100.wav | synthetic | - | 0 | - | - | n/a |
| tempo.beatlessNeverLocks | drums-128.wav | synthetic | - | 0 | - | - | n/a |
| tempo.beatlessNeverLocks | drums-150.wav | synthetic | - | 0 | - | - | n/a |
| tempo.beatlessNeverLocks | half-time-shuffle.wav | tapped | - | 0 | - | - | n/a |
| tempo.beatlessNeverLocks | high-bpm-dnb.wav | tapped | - | 0 | - | - | n/a |
| tempo.beatlessNeverLocks | imyourgirl.wav | tapped | - | 0 | - | - | n/a |
| tempo.beatlessNeverLocks | lonley.wav | tapped | - | 0 | - | - | n/a |
| tempo.beatlessNeverLocks | low-bpm-rnb.wav | tapped | - | 0 | - | - | n/a |
| tempo.beatlessNeverLocks | no-kick-124.wav | synthetic | - | 0 | - | - | n/a |
| tempo.beatlessNeverLocks | pad-lead-groove-110.wav | synthetic | - | 0 | - | - | n/a |
| tempo.beatlessNeverLocks | summer2000.wav | tapped | - | 0 | - | - | n/a |
| tempo.beatlessNeverLocks | syncopation-no-kick.wav | tapped | - | 0 | - | - | n/a |
| tempo.beatlessNeverLocks | syncopationbass.wav | tapped | - | 0 | - | - | n/a |
| tempo.beatlessNeverLocks | syncopationbass2.wav | tapped | - | 0 | - | - | n/a |
| tempo.beatlessNeverLocks | trap-2to1-double-90.wav | synthetic | - | 0 | - | - | n/a |
| tempo.beatlessNeverLocks | trap-2to1-half-140.wav | synthetic | - | 0 | - | - | n/a |
| tempo.beatlessNeverLocks | trap-4to3-120.wav | synthetic | - | 0 | - | - | n/a |
| tempo.falseSongChanges | 6-8-time.wav | tapped | 1 | 0 | - | - | fail |
| tempo.falseSongChanges | bassline-kick-120.wav | synthetic | 0 | 0 | - | - | pass |
| tempo.falseSongChanges | beatless.wav | beatless | 0 | 0 | - | - | pass |
| tempo.falseSongChanges | click-120.wav | synthetic | 0 | 0 | - | - | pass |
| tempo.falseSongChanges | click-140.wav | synthetic | 0 | 0 | - | - | pass |
| tempo.falseSongChanges | click-174.wav | synthetic | 0 | 0 | - | - | pass |
| tempo.falseSongChanges | click-90.wav | synthetic | 0 | 0 | - | - | pass |
| tempo.falseSongChanges | drifting-tempo.wav | drifting | 0 | 0 | - | - | pass |
| tempo.falseSongChanges | drums-100.wav | synthetic | 0 | 0 | - | - | pass |
| tempo.falseSongChanges | drums-128.wav | synthetic | 0 | 0 | - | - | pass |
| tempo.falseSongChanges | drums-150.wav | synthetic | 0 | 0 | - | - | pass |
| tempo.falseSongChanges | half-time-shuffle.wav | tapped | 0 | 0 | - | - | pass |
| tempo.falseSongChanges | high-bpm-dnb.wav | tapped | 0 | 0 | - | - | pass |
| tempo.falseSongChanges | imyourgirl.wav | tapped | 0 | 0 | - | - | pass |
| tempo.falseSongChanges | lonley.wav | tapped | 0 | 0 | - | - | pass |
| tempo.falseSongChanges | low-bpm-rnb.wav | tapped | 0 | 0 | - | - | pass |
| tempo.falseSongChanges | no-kick-124.wav | synthetic | 0 | 0 | - | - | pass |
| tempo.falseSongChanges | pad-lead-groove-110.wav | synthetic | 0 | 0 | - | - | pass |
| tempo.falseSongChanges | summer2000.wav | tapped | 0 | 0 | - | - | pass |
| tempo.falseSongChanges | syncopation-no-kick.wav | tapped | 0 | 0 | - | - | pass |
| tempo.falseSongChanges | syncopationbass.wav | tapped | 0 | 0 | - | - | pass |
| tempo.falseSongChanges | syncopationbass2.wav | tapped | 0 | 0 | - | - | pass |
| tempo.falseSongChanges | trap-2to1-double-90.wav | synthetic | 0 | 0 | - | - | pass |
| tempo.falseSongChanges | trap-2to1-half-140.wav | synthetic | 0 | 0 | - | - | pass |
| tempo.falseSongChanges | trap-4to3-120.wav | synthetic | 0 | 0 | - | - | pass |
| tempo.lockSeconds | 6-8-time.wav | tapped | - | - | - | - | pass (report-only) |
| tempo.lockSeconds | bassline-kick-120.wav | synthetic | 3.02 | - | - | - | pass (report-only) |
| tempo.lockSeconds | beatless.wav | beatless | - | - | - | - | n/a |
| tempo.lockSeconds | click-120.wav | synthetic | 3.02 | - | - | - | pass (report-only) |
| tempo.lockSeconds | click-140.wav | synthetic | 3.02 | - | - | - | pass (report-only) |
| tempo.lockSeconds | click-174.wav | synthetic | 3.02 | - | - | - | pass (report-only) |
| tempo.lockSeconds | click-90.wav | synthetic | 3.02 | - | - | - | pass (report-only) |
| tempo.lockSeconds | drifting-tempo.wav | drifting | 3.02 | - | - | - | pass (report-only) |
| tempo.lockSeconds | drums-100.wav | synthetic | 3.02 | - | - | - | pass (report-only) |
| tempo.lockSeconds | drums-128.wav | synthetic | 3.02 | - | - | - | pass (report-only) |
| tempo.lockSeconds | drums-150.wav | synthetic | 3.02 | - | - | - | pass (report-only) |
| tempo.lockSeconds | half-time-shuffle.wav | tapped | 20.02 | - | - | - | pass (report-only) |
| tempo.lockSeconds | high-bpm-dnb.wav | tapped | 8.02 | - | - | - | pass (report-only) |
| tempo.lockSeconds | imyourgirl.wav | tapped | 3.02 | - | - | - | pass (report-only) |
| tempo.lockSeconds | lonley.wav | tapped | 8.02 | - | - | - | pass (report-only) |
| tempo.lockSeconds | low-bpm-rnb.wav | tapped | 3.02 | - | - | - | pass (report-only) |
| tempo.lockSeconds | no-kick-124.wav | synthetic | 3.02 | - | - | - | pass (report-only) |
| tempo.lockSeconds | pad-lead-groove-110.wav | synthetic | 3.02 | - | - | - | pass (report-only) |
| tempo.lockSeconds | summer2000.wav | tapped | 8.02 | - | - | - | pass (report-only) |
| tempo.lockSeconds | syncopation-no-kick.wav | tapped | 8.02 | - | - | - | pass (report-only) |
| tempo.lockSeconds | syncopationbass.wav | tapped | 3.02 | - | - | - | pass (report-only) |
| tempo.lockSeconds | syncopationbass2.wav | tapped | 3.02 | - | - | - | pass (report-only) |
| tempo.lockSeconds | trap-2to1-double-90.wav | synthetic | 3.02 | - | - | - | pass (report-only) |
| tempo.lockSeconds | trap-2to1-half-140.wav | synthetic | 3.02 | - | - | - | pass (report-only) |
| tempo.lockSeconds | trap-4to3-120.wav | synthetic | 8.02 | - | - | - | pass (report-only) |
| tempo.maxErrorAfterLock | 6-8-time.wav | tapped | - | 0.020 | - | - | fail |
| tempo.maxErrorAfterLock | bassline-kick-120.wav | synthetic | 0.000 | 0.020 | - | - | pass |
| tempo.maxErrorAfterLock | beatless.wav | beatless | - | 0.020 | - | - | n/a |
| tempo.maxErrorAfterLock | click-120.wav | synthetic | 0.000 | 0.020 | - | - | pass |
| tempo.maxErrorAfterLock | click-140.wav | synthetic | 0.003 | 0.020 | - | - | pass |
| tempo.maxErrorAfterLock | click-174.wav | synthetic | 0.001 | 0.020 | - | - | pass |
| tempo.maxErrorAfterLock | click-90.wav | synthetic | 0.002 | 0.020 | - | - | pass |
| tempo.maxErrorAfterLock | drifting-tempo.wav | drifting | 0.017 | 0.020 | - | - | pass |
| tempo.maxErrorAfterLock | drums-100.wav | synthetic | 0.000 | 0.020 | - | - | pass |
| tempo.maxErrorAfterLock | drums-128.wav | synthetic | 0.003 | 0.020 | - | - | pass |
| tempo.maxErrorAfterLock | drums-150.wav | synthetic | 0.000 | 0.020 | - | - | pass |
| tempo.maxErrorAfterLock | half-time-shuffle.wav | tapped | 0.019 | 0.020 | - | - | pass |
| tempo.maxErrorAfterLock | high-bpm-dnb.wav | tapped | 0.000 | 0.020 | - | - | pass |
| tempo.maxErrorAfterLock | imyourgirl.wav | tapped | 0.001 | 0.020 | - | - | pass |
| tempo.maxErrorAfterLock | lonley.wav | tapped | 0.003 | 0.020 | - | - | pass |
| tempo.maxErrorAfterLock | low-bpm-rnb.wav | tapped | 0.001 | 0.020 | - | - | pass |
| tempo.maxErrorAfterLock | no-kick-124.wav | synthetic | 0.002 | 0.020 | - | - | pass |
| tempo.maxErrorAfterLock | pad-lead-groove-110.wav | synthetic | 0.001 | 0.020 | - | - | pass |
| tempo.maxErrorAfterLock | summer2000.wav | tapped | 0.001 | 0.020 | - | - | pass |
| tempo.maxErrorAfterLock | syncopation-no-kick.wav | tapped | 0.001 | 0.020 | - | - | pass |
| tempo.maxErrorAfterLock | syncopationbass.wav | tapped | 0.003 | 0.020 | - | - | pass |
| tempo.maxErrorAfterLock | syncopationbass2.wav | tapped | 0.003 | 0.020 | - | - | pass |
| tempo.maxErrorAfterLock | trap-2to1-double-90.wav | synthetic | 0.002 | 0.020 | - | - | pass |
| tempo.maxErrorAfterLock | trap-2to1-half-140.wav | synthetic | 0.003 | 0.020 | - | - | pass |
| tempo.maxErrorAfterLock | trap-4to3-120.wav | synthetic | 0.000 | 0.020 | - | - | pass |
