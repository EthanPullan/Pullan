# Landline phone → Home Assistant voice assistant: build log

Companion to `reports/Landline phone HA voice assistant.md` (the research report). This file records what was actually built, the settings that mattered, what we measured, and what is still open. Last updated 2026-11-29.

## 1. What exists now

```
Touch-tone phone ──RJ11── Grandstream HT801 V2 (10.10.10.4)
                              │  SIP/RTP, Opus only, off-hook auto-dial
                              ▼
               Home Assistant OS on N100 (10.10.10.20:5060)
                 VoIP integration → device "Landline Phone" (area: Living Room)
                 Assist pipeline "Phone" (fully local):
                   STT  Whisper app running Parakeet (sherpa backend)
                   NLU  Home Assistant built-in conversation agent
                   TTS  Piper, en_US-lessac-medium
```

- Lift the handset and talk. No dial tone by design (off-hook auto-dial goes straight to HA).
- The phone is still on the desk, plugged straight into the HT801. Backfeeding the house wiring from the basement (disconnect the telco at the NID, verify 0 V, plug the HT801 into a jack) has **not** been done yet. See the research report for that procedure.
- Other hardware: home server (Ryzen 5 3600, 64 GB, Intel Arc A310 4 GB) is unused for voice so far.

## 2. HT801 V2 settings that mattered

| Setting (FXS Port tabs) | Value | Why |
|---|---|---|
| General → Account Active | **Yes** | Default was inactive; nothing was sent to HA until this was on. Biggest single blocker. |
| Codec → Vocoder choice 1–8 | **Opus** in every slot | HA only accepts Opus. |
| Codec → OPUS payload type | 123 | Matches HA. |
| Call Settings → Offhook Auto-Dial | `*4710*10*10*20*5060` | `*47` = direct IP call, then HA IP with `*` for dots, then port. |
| Call Features → Direct IP Calling | Enabled, code 47 | Required for the `*47` string. |
| SIP → Outgoing call without registration | Yes | No SIP server is used. |
| SIP → Use Random SIP Port | **No** (local SIP port 5060) | HA identifies the phone by IP *and* port. Random port = a new HA device after each change. |

HA side: VoIP integration on SIP port 5060 (SIP user left blank). The phone's device has **Allow calls = on**, **Assistant = Phone**, **Finished speaking detection = Aggressive**.

## 3. Troubleshooting lessons

- **Silence in both directions** turned out to be a dead handset/coiled cord on the used phone. HA's logs showed it was receiving silent audio. Swapping the phone fixed it. The coiled cord carries both earpiece and mic, so one bad wire kills both.
- **No HA device appearing** = the call never left the HT801 (account inactive). HA creates the VoIP device on the first INVITE, even when calls are not yet allowed.
- **Best diagnostic tools**
  - VoIP debug logging (Settings → integration → enable debug) shows `Received invite`, codec, and RTP setup.
  - The Assist pipeline debug (`assist_pipeline/pipeline_debug/list|get`) shows per-turn transcript, VAD start/end, intent result and TTS text. It keeps only the last 10 runs per pipeline.
- **Testing with "process" executes for real.** Sending a sentence through the pipeline turned the sub-basement lights off once. Query sentences are safe; command sentences act.
- Hang up only after the reply finishes (known VoIP "dead air until restart" bug, #175718).

## 4. Measurements on this hardware (N100, phone line)

| | Result |
|---|---|
| Whisper `base-int8` transcription after speech ends | ~1.0–2.0 s (avg ~1.2 s), all commands transcribed correctly |
| Parakeet (sherpa) transcription | ~0.9–1.6 s (avg ~1.2 s) with Relaxed VAD, ~0.85 s with Aggressive; all correct |
| Parakeet quirks | Writes "TV" as "T V" and "RGB" as "R G B". Fixed with aliases. Correctly ignores short noises. |
| Aggressive vs Relaxed finished-speaking | ~0.4 s quicker; no commands cut off in testing |
| Whisper app RAM with Parakeet | ~970 MB |
| Frigate load on N100 | ~17–21 % CPU, ~5 GB RAM; plenty of headroom left |

Conclusion: on the N100, Parakeet and Whisper are about equally fast and accurate. The published 0.26 s Parakeet figure was from a desktop CPU. **Kept Parakeet.** To revert: Whisper app option `stt_library: auto` and restart the app.

## 5. Making the built-in assistant less "dumb"

Speech recognition was never the main problem. Nearly every failure was naming, areas or exposure.

**Areas and floors**
- Area aliases: Main Bedroom (Bedroom / Master / Main bedroom), Bathroom (Upstairs), Downstairs Bathroom, Living Room (Livingroom / Lounge), Den (Office), Yard (Backyard).
- New **Dining Room** area holding the dining dimmer, so "kitchen" and "dining" lights are separate.
- Floor aliases: Lower levels = **Downstairs** / Lower level; Upstairs = Up stairs / Second floor; Main floor = Main level / Ground floor. "Turn off the lights downstairs" works.
- Areas assigned: thermostat → Living Room, phone → Living Room, BedroomThermo → Main Bedroom, sub-basement bulbs and group → Basement.

**Entities and aliases**
- Kitchen Switch shown as a light (`light.kitchen_switch`, switch_as_x). The original `switch.kitchen_switch` still works for automations.
- Bedroom ZEN32 entities renamed from `garage_lights_*` to `bedroom_switch_*` (18 active entities). The LED automation and the Overview dashboard were updated; the light wrapper followed automatically. ~37 disabled config entities still carry the old prefix (cosmetic).
- TV device renamed to "TV" (aliases TV / T V / Television). Entity IDs unchanged.
- Aliases on Hektar (Hector/Hektor/…), CubeBulb, patio lights, banister lights, kitchen lights, dining room light, garage lock ("garage door").

**Exposure cleanup (89 → ~64 entities)**
- "Expose new entities" turned **off** for Assist. New devices must be exposed by hand.
- Unexposed duplicates and noise: Reolink and Frigate motion duplicates (UniFi Protect ones kept), second-thermostat ("Climate Advisor") sensors, weather extras, PM2.5, fridge/freezer humidity, ghost exposures of deleted entities, Zigbee permit-join, Fire tablet switches, SwitchBot (it drives the tree), Porch Light and Shopping list (by choice).
- Groups instead of members: `light.sub_basement` (3 bulbs; Leviton dimmer unexposed), Outdoor Christmas Lights as one, Indoor Christmas Lights group plus its members, Doors and windows group.
- **Garage lock is exposed with unlock allowed** (owner's choice). Note: HA's VoIP endpoint has no authentication, so anything on the LAN that can place a SIP call to HA:5060 could ask it to unlock. Never forward 5060 to the internet.

**Custom sentences (automations, no LLM)**

| Automation | Handles |
|---|---|
| Voice – thermostat setpoint | "What's the thermostat set to?" (built-in only reports the mode) |
| Voice – outside temperature | "What's the temperature outside?" from the weather station |
| Voice – weather forecast | Today/tomorrow forecast from the home weather entity, with "minus" for negatives and precipitation chance ≥ 30 % |
| Voice – anything open | "Is anything open?" by listing open members of the Doors and windows group |
| Voice – temperature by place | Downstairs / upstairs / main floor, fridge, kitchen freezer, basement freezer |

**Scenes (no automation)**: Christmas tree white / colour / pulsing / fade. Each turns on `light.christmas_tree` with an effect, which runs the existing Apply Mode script, so state stays in sync. Say "Activate Christmas tree white". The owner rejected a separate tree automation to avoid state drift.

**Rounding**: BedroomThermo set to `temperature_precision: 1` in Zigbee2MQTT. HA's display precision does not affect Assist answers.

**Key lesson**: when the built-in agent doesn't recognise a place ("downstairs", "fridge"), it **falls back to the phone's own area** and answers confidently with the wrong sensor. Test new question types and add an alias or sentence when that happens.

## 6. Decisions made

- Fully local pipeline; Home Assistant Cloud pipelines left untouched as the preferred (non-phone) assistant.
- **No local LLM for now.** The Arc A310 (4 GB, Intel) only fits ~4B models with uncertain Intel support. The Ryzen CPU alone would be 10–15 s per answer, and VoIP doesn't stream TTS. Revisit if an 8–12 GB NVIDIA card is added (research says Gemma 4 12B / Qwen3.5-9B become reliable there).
- Prefer aliases, areas, groups and scenes over new automations. Add a sentence automation only when the built-in agent can't answer at all.

## 7. Open items and things to watch

- [ ] Backfeed the house wiring from the basement (Phase 2 in the research report).
- [ ] Confirm the Leviton dimmer comes on with sub-basement motion. HA lists only 3 bulbs in the Z2M group; if it doesn't, add it to the group in Zigbee2MQTT.
- [ ] Try the tree scenes from the phone (not test-fired, to avoid pressing the SwitchBot).
- [ ] Listen for how Piper says "Tv" in replies.
- [ ] "Front Doorbell Motion" (Frigate) is still exposed. Unexpose it if it is the same camera as "Front Door Camera".
- [ ] Dog Cam has no area; several door/window sensors have no area and no unique ID, so they can't be assigned.
- [ ] `climate.bedroomthermo` only exists while the W100's thermostat mode is on; its exposure entry is a harmless ghost otherwise.
- [ ] Watch for VoIP dead-air (#175718); restart HA if calls connect silently.
- [ ] Possible later: multiple phones (one HT801 per independent line/pair), LLM fallback with a GPU upgrade, "am I home" (needs the person entity exposed).

## 8. Design smells noticed (not changed)

- Two outdoor temperature sources disagree (weather station vs a template outdoor-temperature sensor).
- Device names and entity IDs drift apart in places (e.g. `light.bedroom_lamp` is the living room lamp, `light.0x0022…` is the Leviton dimmer, the Christmas Tree Plug is `light.den_officeplugzb`). Renaming them needs the same consumer search done for the bedroom switch.
- Duplicate camera integrations (Reolink + UniFi Protect + Frigate) produce three motion sensors per camera.
