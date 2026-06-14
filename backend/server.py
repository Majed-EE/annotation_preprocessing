from fastapi import FastAPI, APIRouter, HTTPException, Depends, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, EmailStr, Field
from typing import List, Optional
from datetime import datetime, timezone, timedelta
from collections import defaultdict
import uuid
import bcrypt
import jwt

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

JWT_SECRET = os.environ['JWT_SECRET']
JWT_ALG = "HS256"
JWT_EXPIRE_HOURS = 24 * 7  # 1 week

app = FastAPI(title="AoE Collection API")
api_router = APIRouter(prefix="/api")
security = HTTPBearer(auto_error=True)


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


# ----------------------------- Models -----------------------------
class SignupRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6)
    full_name: Optional[str] = None


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class UserPublic(BaseModel):
    id: str
    email: EmailStr
    full_name: Optional[str] = None
    role: str
    created_at: str


class Clip(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    owner_id: str
    name: str
    duration_sec: float
    captured_at: str
    status: str = "local"  # local | reviewed | uploaded
    detected_objects: List[str] = []
    scene: str = "scene"
    thumbnail_b64: Optional[str] = None
    local_uri: Optional[str] = None
    hue: int = 24
    file_size_mb: float = 0.0
    trim_start: float = 0.0
    trim_end: float = 0.0
    sensitive_marked: bool = False
    deidentified: bool = False


class ClipCreate(BaseModel):
    duration_sec: float
    captured_at: Optional[str] = None
    detected_objects: Optional[List[str]] = None
    scene: Optional[str] = None
    thumbnail_b64: Optional[str] = None
    local_uri: Optional[str] = None
    hue: Optional[int] = None
    file_size_mb: Optional[float] = None


class ClipUpdate(BaseModel):
    status: Optional[str] = None
    trim_start: Optional[float] = None
    trim_end: Optional[float] = None
    sensitive_marked: Optional[bool] = None
    deidentified: Optional[bool] = None


class UploadRequest(BaseModel):
    clip_ids: List[str]


# ----------------------------- Auth helpers -----------------------------
def hash_password(pw: str) -> str:
    return bcrypt.hashpw(pw.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(pw: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(pw.encode("utf-8"), hashed.encode("utf-8"))
    except Exception:
        return False


def create_token(user_id: str, role: str) -> str:
    payload = {
        "sub": user_id,
        "role": role,
        "exp": now_utc() + timedelta(hours=JWT_EXPIRE_HOURS),
        "iat": now_utc(),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALG)


async def get_current_user(creds: HTTPAuthorizationCredentials = Depends(security)) -> dict:
    token = creds.credentials
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALG])
        user_id = payload.get("sub")
    except jwt.PyJWTError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token")
    doc = await db.users.find_one({"id": user_id})
    if not doc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")
    return doc


def user_public(doc: dict) -> UserPublic:
    return UserPublic(
        id=doc["id"],
        email=doc["email"],
        full_name=doc.get("full_name"),
        role=doc.get("role", "contributor"),
        created_at=doc.get("created_at", ""),
    )


def clip_from_doc(doc) -> Clip:
    doc.pop("_id", None)
    return Clip(**doc)


# ----------------------------- Routes -----------------------------
@api_router.get("/")
async def root():
    return {"message": "AoE Collection API", "status": "online"}


@api_router.post("/auth/signup", response_model=TokenResponse)
async def signup(payload: SignupRequest):
    email = payload.email.lower()
    existing = await db.users.find_one({"email": email})
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")
    # First user in the org becomes admin, rest contributors
    count = await db.users.count_documents({})
    role = "admin" if count == 0 else "contributor"
    user = {
        "id": str(uuid.uuid4()),
        "email": email,
        "full_name": payload.full_name or email.split("@")[0],
        "role": role,
        "hashed_password": hash_password(payload.password),
        "created_at": now_utc().isoformat(),
    }
    await db.users.insert_one(user)
    return TokenResponse(access_token=create_token(user["id"], role))


@api_router.post("/auth/login", response_model=TokenResponse)
async def login(payload: LoginRequest):
    email = payload.email.lower()
    doc = await db.users.find_one({"email": email})
    if not doc or not verify_password(payload.password, doc["hashed_password"]):
        raise HTTPException(status_code=401, detail="Incorrect email or password")
    return TokenResponse(access_token=create_token(doc["id"], doc.get("role", "contributor")))


@api_router.get("/auth/me", response_model=UserPublic)
async def me(user: dict = Depends(get_current_user)):
    return user_public(user)


@api_router.post("/clips", response_model=Clip)
async def create_clip(payload: ClipCreate, user: dict = Depends(get_current_user)):
    ts = payload.captured_at or now_utc().isoformat()
    try:
        dt = datetime.fromisoformat(ts)
    except Exception:
        dt = now_utc()
    serial = dt.strftime("%y%m%d") + "_" + uuid.uuid4().hex[:7]
    duration = round(max(0.1, payload.duration_sec), 1)
    clip = Clip(
        owner_id=user["id"],
        name=f"vid_{serial}",
        duration_sec=duration,
        captured_at=ts,
        detected_objects=payload.detected_objects or [],
        scene=payload.scene or "field capture",
        thumbnail_b64=payload.thumbnail_b64,
        local_uri=payload.local_uri,
        hue=payload.hue if payload.hue is not None else 24,
        file_size_mb=payload.file_size_mb if payload.file_size_mb is not None else round(duration * 2.6, 1),
        trim_start=0.0,
        trim_end=duration,
    )
    await db.clips.insert_one(clip.model_dump())
    return clip


@api_router.get("/clips", response_model=List[Clip])
async def list_clips(status: Optional[str] = None, user: dict = Depends(get_current_user)):
    query = {"owner_id": user["id"]}
    if status and status != "all":
        query["status"] = status
    docs = await db.clips.find(query, {"local_uri": 0}).sort("captured_at", -1).to_list(500)
    return [clip_from_doc(d) for d in docs]


@api_router.get("/clips/{clip_id}", response_model=Clip)
async def get_clip(clip_id: str, user: dict = Depends(get_current_user)):
    doc = await db.clips.find_one({"id": clip_id, "owner_id": user["id"]})
    if not doc:
        raise HTTPException(status_code=404, detail="Clip not found")
    return clip_from_doc(doc)


@api_router.patch("/clips/{clip_id}", response_model=Clip)
async def update_clip(clip_id: str, payload: ClipUpdate, user: dict = Depends(get_current_user)):
    doc = await db.clips.find_one({"id": clip_id, "owner_id": user["id"]})
    if not doc:
        raise HTTPException(status_code=404, detail="Clip not found")
    updates = {k: v for k, v in payload.model_dump().items() if v is not None}
    if updates:
        await db.clips.update_one({"id": clip_id}, {"$set": updates})
        doc = await db.clips.find_one({"id": clip_id})
    return clip_from_doc(doc)


@api_router.delete("/clips/{clip_id}")
async def delete_clip(clip_id: str, user: dict = Depends(get_current_user)):
    res = await db.clips.delete_one({"id": clip_id, "owner_id": user["id"]})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Clip not found")
    return {"deleted": True, "id": clip_id}


@api_router.post("/clips/upload")
async def upload_clips(payload: UploadRequest, user: dict = Depends(get_current_user)):
    if not payload.clip_ids:
        raise HTTPException(status_code=400, detail="No clips selected")
    res = await db.clips.update_many(
        {"id": {"$in": payload.clip_ids}, "owner_id": user["id"]},
        {"$set": {"status": "uploaded"}},
    )
    return {"uploaded": res.modified_count, "clip_ids": payload.clip_ids}


@api_router.get("/stats")
async def get_stats(user: dict = Depends(get_current_user)):
    docs = await db.clips.find({"owner_id": user["id"]}, {"thumbnail_b64": 0, "local_uri": 0}).to_list(5000)
    total_sec = 0.0
    effective_sec = 0.0
    counts = {"local": 0, "reviewed": 0, "uploaded": 0}
    daily = defaultdict(float)
    objects_count = defaultdict(int)
    for d in docs:
        dur = float(d.get("duration_sec", 0))
        total_sec += dur
        st = d.get("status", "local")
        counts[st] = counts.get(st, 0) + 1
        if st in ("reviewed", "uploaded"):
            window = float(d.get("trim_end", dur)) - float(d.get("trim_start", 0))
            effective_sec += window if window > 0 else dur
        try:
            day = datetime.fromisoformat(d.get("captured_at")).astimezone(timezone.utc).strftime("%Y-%m-%d")
            daily[day] += dur
        except Exception:
            pass
        for o in d.get("detected_objects", []):
            objects_count[o] += 1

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
async def get_profile(user: dict = Depends(get_current_user)):
    clips = await db.clips.count_documents({"owner_id": user["id"]})
    return {
        "id": user["id"],
        "name": user.get("full_name") or user["email"].split("@")[0],
        "email": user["email"],
        "handle": "@" + user["email"].split("@")[0],
        "role": user.get("role", "contributor"),
        "rank": "Admin · Org Owner" if user.get("role") == "admin" else "Field Contributor",
        "clips": clips,
    }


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
