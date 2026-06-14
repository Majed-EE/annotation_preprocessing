# AoE Collection — Product Requirements (PRD)

## Original Problem Statement
"Make the app that is in this paper" — the paper describes **AoE (Always-on Egocentric)**, a smartphone app for scalable egocentric (chest-mounted, first-person) video data collection to train embodied-AI / robotics models. The mobile component selectively auto-records hand–object interaction clips via on-device hand detection, stores them in a local gallery, lets the user trim / review / de-identify clips for privacy, authorize + batch-upload to a research cloud, and shows a contributor dashboard with total collection hours and effective interaction time.

## User Choices
- Scope: core capture + gallery + clip trim/review + upload + stats **+ simulated auto hand-action detection trigger**
- Recording: **simulated** flow (no device camera) — fully demoable in browser/Expo Go
- Auth: **none** (single local contributor)
- Backend: **MongoDB** for clip metadata + stats
- Design: **dark, technical research-lab aesthetic**

## Architecture
- **Frontend**: Expo Router (React Native, SDK 54), bottom tabs (Capture / Gallery / Upload / Stats) + clip review stack route. Fonts: Rajdhani (display) + IBM Plex Sans (text) via expo-font. Reanimated for HUD/scan/trim animations, gesture-handler for trim handles. Toast provider (no Alerts).
- **Backend**: FastAPI + Motor/MongoDB. Routes under `/api`: clips CRUD, `/clips/upload` (batch), `/stats` (aggregation incl. 84-day activity grid + top objects), `/profile`, `/seed`.
- Single contributor id `aoe-contributor-001`.

## User Personas
- **Field Contributor**: wears neck-mounted phone, collects in-the-wild interaction clips, curates & uploads for research reward/rank.

## Core Requirements (static)
- Simulated egocentric viewfinder with hand/object bounding boxes + bystander audio-alert indicator.
- Always-on auto-detect → auto-record; min 3s clip duration (shorter discarded).
- Local gallery with status filters; privacy trim/review editor; consent-gated batch upload; contribution dashboard.

## Implemented (2026-06-14)
- ✅ Backend: clips CRUD, batch upload, stats, profile, seed — 15/15 pytest tests pass.
- ✅ Capture screen: always-on toggle, auto-detect state machine, manual record, timer, save/discard banners, audio-alert HUD.
- ✅ Gallery: filter chips (All/Pending/Reviewed/Uploaded), 2-col gradient thumbnails, status badges, pull-to-refresh, empty state.
- ✅ Clip Review: draggable trim handles, mark-sensitive, de-identify, save edits, mark reviewed, delete, simulated playhead.
- ✅ Upload: multi-select, select-all, size summary, consent notice, sticky upload with progress bar.
- ✅ Dashboard: profile hero, total/effective hours (Rajdhani), contribution breakdown, 12-week activity grid, top objects.
- ✅ Frontend e2e flows verified by testing agent.

## Backlog / Remaining
- **P1**: Migrate deprecated `pointerEvents` prop → `style.pointerEvents` (console warning only).
- **P2**: Real `expo-camera` capture path for native builds (works only on physical device).
- **P2**: Cloud pipeline visualization (annotation/processing status per uploaded clip).
- **P2**: Onboarding flow explaining the neck-mount hardware setup.

## Next Tasks
1. Optional pointerEvents polish.
2. Add per-clip "cloud processing status" after upload (mirrors paper's 6-stage pipeline as a progress tracker).
