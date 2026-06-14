# AoE Collection — Product Requirements (PRD)

## Original Problem Statement
"Make the app that is in this paper" → then "make it a real working deployable end-to-end app, not just simulation. I want to sell it." The paper describes **AoE (Always-on Egocentric)**: a smartphone app for scalable egocentric (chest/neck-mounted, first-person) video data collection to train embodied-AI / robotics models. Mobile scope: selectively record hand–object interaction clips, local gallery, trim/review/de-identify for privacy, authorize + batch-upload, contributor dashboard (total collection hours, effective interaction time).

## Final User Choices (real-app rebuild)
- (B) Private single-org tool (your team collects data, deploy privately)
- (a) Email + password **JWT auth** (first signup = admin, rest = contributor)
- (b) **Real on-device camera recording**; recorded video stays local, only base64 **thumbnail + metadata** uploaded to MongoDB (cheap storage, no external keys)
- (a) **Motion-triggered (accelerometer) + manual** recording — works in Expo Go
- (c) No payments

## Architecture
- **Frontend**: Expo Router (SDK 54). Auth gating in `app/_layout.tsx` (RootNavigator + AuthProvider). Routes: `(auth)/login`, `(auth)/signup`, `(tabs)` [Capture/Gallery/Upload/Stats], `clip/[id]`. Fonts Rajdhani + IBM Plex Sans. expo-camera (record), expo-sensors (motion), expo-video-thumbnails + expo-image-manipulator (thumbnail→base64), expo-file-system/legacy (persist video), expo-video (playback). Token stored via `@/src/utils/storage` secure store.
- **Backend**: FastAPI + Motor/MongoDB. JWT = PyJWT + bcrypt; `JWT_SECRET` in backend/.env. Users collection; clips scoped by `owner_id`. Endpoints: `/api/auth/{signup,login,me}`, `/api/clips` CRUD, `/api/clips/upload`, `/api/stats`, `/api/profile`. Stats/list use field projections (exclude heavy base64) for production performance.

## User Personas
- **Org Admin** (first signup): owns the deployment, collects + reviews data.
- **Field Contributor**: records clips on their phone, reviews/uploads.

## Implemented (2026-06-14)
- ✅ JWT email/password auth + per-user data isolation (verified: User B cannot access User A's clips).
- ✅ Real camera recording (motion-trigger + manual), MIN 3s rule, thumbnail extraction → base64, video persisted to device, clip metadata to Mongo.
- ✅ Gallery (real thumbnails, status filters), Clip review (trim handles, sensitive/de-identify, on-device video playback), Upload (multi-select + consent + progress), Dashboard (hours, activity grid, breakdown, logout).
- ✅ Web gracefully shows "Open on your phone" gate for the camera-only Capture screen.
- ✅ Tests: 21/21 backend pytest, 14/14 web frontend flows pass. Deployment check addressed (DB projections; credentials already gitignored).

## Backlog / Remaining
- **P1**: Migrate deprecated `pointerEvents` prop → `style.pointerEvents` (console warning only).
- **P2**: True on-device ML hand detection (vision-camera + MediaPipe frame processor) — requires custom native build.
- **P2**: Upload full video files to cloud object storage (optional paid tier) + admin web console to browse the dataset / export.
- **P2**: Role-based admin view (see all contributors' clips, approve/reject).

## Next Tasks
1. Deploy via Publish (platform injects Expo tunnel automatically).
2. Optional: admin dashboard to review the whole team's dataset + CSV/zip export.
