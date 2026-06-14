from fastapi import FastAPI, APIRouter, HTTPException
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
import random
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional
from datetime import datetime, timezone, timedelta
from collections import defaultdict
import uuid


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

app = FastAPI(title="AoE Collection API")
api_router = APIRouter(prefix="/api")

CONTRIBUTOR_ID = "aoe-contributor-001"

OBJECT_POOL = [
    "cup", "bottle", "keyboard", "phone", "knife", "pan", "door handle",
    "drawer", "book", "pen", "plate", "kettle", "scissors", "remote",
    "screwdriver", "box", "fabric", "switch", "bag", "spoon",
]
SCENE_POOL = ["kitchen", "office desk", "living room", "workshop", "bathroom", "garage", "bedroom"]


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


# ----------------------------- Models -----------------------------
class Clip(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    duration_sec: float
    captured_at: str
    status: str = "pending"  # pending | reviewed | uploaded
    detected_objects: List[str] = []
    scene: str = "scene"
    confidence: float = 0.0
    hue: int = 24
    file_size_mb: float = 0.0
    trim_start: float = 0.0
    trim_end: float = 0.0
    sensitive_marked: bool = False
    deidentified: bool = False
    contributor_id: str = CONTRIBUTOR_ID


class ClipCreate(BaseModel):
    duration_sec: float
    detected_objects: Optional[List[str]] = None
    scene: Optional[str] = None
    confidence: Optional[float] = None
    hue: Optional[int] = None


class ClipUpdate(BaseModel):
    status: Optional[str] = None
    trim_start: Optional[float] = None
    trim_end: Optional[float] = None
    sensitive_marked: Optional[bool] = None
    deidentified: Optional[bool] = None


class UploadRequest(BaseModel):
    clip_ids: List[str]


# ----------------------------- Helpers -----------------------------
def clip_from_doc(doc) -> Clip:
    doc.pop("_id", None)
    return Clip(**doc)


# ----------------------------- Routes -----------------------------
@api_router.get("/")
async def root():
    return {"message": "AoE Collection API", "status": "online"}


@api_router.post("/clips", response_model=Clip)
async def create_clip(payload: ClipCreate):
    n_obj = random.randint(1, 2)
    objects = payload.detected_objects or random.sample(OBJECT_POOL, n_obj)
    scene = payload.scene or random.choice(SCENE_POOL)
    confidence = payload.confidence if payload.confidence is not None else round(random.uniform(0.82, 0.99), 2)
    hue = payload.hue if payload.hue is not None else random.randint(0, 359)
    ts = now_utc()
    serial = ts.strftime("%y%m%d") + "_" + str(random.randint(1000000, 9999999))
    duration = round(max(0.5, payload.duration_sec), 1)
    clip = Clip(
        name=f"vid_{serial}",
        duration_sec=duration,
        captured_at=ts.isoformat(),
        detected_objects=objects,
        scene=scene,
        confidence=confidence,
        hue=hue,
        file_size_mb=round(duration * random.uniform(2.1, 3.4), 1),
        trim_start=0.0,
        trim_end=duration,
    )
    await db.clips.insert_one(clip.model_dump())
    return clip


@api_router.get("/clips", response_model=List[Clip])
async def list_clips(status: Optional[str] = None):
    query = {"contributor_id": CONTRIBUTOR_ID}
    if status and status != "all":
        query["status"] = status
    docs = await db.clips.find(query).sort("captured_at", -1).to_list(500)
    return [clip_from_doc(d) for d in docs]


@api_router.get("/clips/{clip_id}", response_model=Clip)
async def get_clip(clip_id: str):
    doc = await db.clips.find_one({"id": clip_id})
    if not doc:
        raise HTTPException(status_code=404, detail="Clip not found")
    return clip_from_doc(doc)


@api_router.patch("/clips/{clip_id}", response_model=Clip)
async def update_clip(clip_id: str, payload: ClipUpdate):
    doc = await db.clips.find_one({"id": clip_id})
    if not doc:
        raise HTTPException(status_code=404, detail="Clip not found")
    updates = {k: v for k, v in payload.model_dump().items() if v is not None}
    if updates:
        await db.clips.update_one({"id": clip_id}, {"$set": updates})
        doc = await db.clips.find_one({"id": clip_id})
    return clip_from_doc(doc)


@api_router.delete("/clips/{clip_id}")
async def delete_clip(clip_id: str):
    res = await db.clips.delete_one({"id": clip_id})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Clip not found")
    return {"deleted": True, "id": clip_id}


@api_router.post("/clips/upload")
async def upload_clips(payload: UploadRequest):
    if not payload.clip_ids:
        raise HTTPException(status_code=400, detail="No clips selected")
    res = await db.clips.update_many(
        {"id": {"$in": payload.clip_ids}},
        {"$set": {"status": "uploaded"}},
    )
    return {"uploaded": res.modified_count, "clip_ids": payload.clip_ids}


@api_router.get("/stats")
async def get_stats():
    docs = await db.clips.find({"contributor_id": CONTRIBUTOR_ID}).to_list(2000)
    total_sec = 0.0
    effective_sec = 0.0
    counts = {"pending": 0, "reviewed": 0, "uploaded": 0}
    daily = defaultdict(float)
    objects_count = defaultdict(int)
    for d in docs:
        dur = float(d.get("duration_sec", 0))
        total_sec += dur
        status = d.get("status", "pending")
        counts[status] = counts.get(status, 0) + 1
        if status in ("reviewed", "uploaded"):
            effective_sec += float(d.get("trim_end", dur) - d.get("trim_start", 0)) or dur
        try:
            day = datetime.fromisoformat(d.get("captured_at")).astimezone(timezone.utc).strftime("%Y-%m-%d")
            daily[day] += dur
        except Exception:
            pass
        for o in d.get("detected_objects", []):
            objects_count[o] += 1

    # Build last 12 weeks (84 days) activity grid
    today = now_utc().date()
    activity = []
    for i in range(83, -1, -1):
        day = today - timedelta(days=i)
        key = day.strftime("%Y-%m-%d")
        activity.append({"date": key, "seconds": round(daily.get(key, 0.0), 1)})

    top_objects = sorted(objects_count.items(), key=lambda x: -x[1])[:5]

    return {
        "total_hours": round(total_sec / 3600, 2),
        "effective_hours": round(effective_sec / 3600, 2),
        "total_clips": len(docs),
        "counts": counts,
        "activity": activity,
        "top_objects": [{"name": k, "count": v} for k, v in top_objects],
    }


@api_router.get("/profile")
async def get_profile():
    docs_count = await db.clips.count_documents({"contributor_id": CONTRIBUTOR_ID})
    return {
        "id": CONTRIBUTOR_ID,
        "name": "Field Contributor",
        "handle": "@aoe_collector",
        "device": "iPhone 15 Pro · Neck Mount",
        "rank": "Tier II Collector",
        "clips": docs_count,
    }


@api_router.post("/seed")
async def seed_demo():
    await db.clips.delete_many({"contributor_id": CONTRIBUTOR_ID})
    created = 0
    today = now_utc()
    for day_offset in range(0, 30):
        # skip some days to create a realistic streak pattern
        if random.random() < 0.35:
            continue
        n = random.randint(1, 4)
        for _ in range(n):
            ts = today - timedelta(days=day_offset, minutes=random.randint(0, 800))
            dur = round(random.uniform(4, 45), 1)
            objs = random.sample(OBJECT_POOL, random.randint(1, 2))
            status = random.choices(["pending", "reviewed", "uploaded"], weights=[2, 1, 2])[0]
            serial = ts.strftime("%y%m%d") + "_" + str(random.randint(1000000, 9999999))
            clip = Clip(
                name=f"vid_{serial}",
                duration_sec=dur,
                captured_at=ts.isoformat(),
                status=status,
                detected_objects=objs,
                scene=random.choice(SCENE_POOL),
                confidence=round(random.uniform(0.82, 0.99), 2),
                hue=random.randint(0, 359),
                file_size_mb=round(dur * random.uniform(2.1, 3.4), 1),
                trim_start=0.0,
                trim_end=dur,
            )
            await db.clips.insert_one(clip.model_dump())
            created += 1
    return {"seeded": created}


app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
