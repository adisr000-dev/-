#!/usr/bin/env python3
"""Upload finished Shorts to YouTube, optionally scheduled one per day.

One-time setup (see README):
  1. Google Cloud project -> enable "YouTube Data API v3"
  2. OAuth client (Desktop app) -> download as  client_secret.json  next to this file
  3. pip install google-api-python-client google-auth-oauthlib

Usage:
  python3 upload.py output/what-if-moon-disappeared.mp4           # upload now (public)
  python3 upload.py output/*.mp4 --schedule 2026-12-01 --time 17:00 --tz +02:00
        -> uploads all as private and schedules them one per day starting that date
Already-uploaded files are recorded in uploaded.json and skipped.
"""
import argparse
import json
from datetime import datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SCOPES = ["https://www.googleapis.com/auth/youtube.upload"]
LOG = ROOT / "uploaded.json"


def service():
    from google.auth.transport.requests import Request
    from google.oauth2.credentials import Credentials
    from google_auth_oauthlib.flow import InstalledAppFlow
    from googleapiclient.discovery import build

    tok = ROOT / "token.json"
    creds = Credentials.from_authorized_user_file(tok, SCOPES) if tok.exists() else None
    if not creds or not creds.valid:
        if creds and creds.expired and creds.refresh_token:
            creds.refresh(Request())
        else:
            flow = InstalledAppFlow.from_client_secrets_file(ROOT / "client_secret.json", SCOPES)
            creds = flow.run_local_server(port=0)
        tok.write_text(creds.to_json())
    return build("youtube", "v3", credentials=creds)


def upload(yt, video, publish_at=None):
    from googleapiclient.http import MediaFileUpload

    meta = json.loads(video.with_suffix(".json").read_text(encoding="utf-8"))
    status = {"privacyStatus": "private" if publish_at else "public",
              "selfDeclaredMadeForKids": False,
              "containsSyntheticMedia": True}  # honest AI disclosure
    if publish_at:
        status["publishAt"] = publish_at
    body = {"snippet": {"title": meta["title"][:100], "description": meta["description"],
                        "tags": meta.get("tags", []), "categoryId": "28"},  # Science & Technology
            "status": status}
    req = yt.videos().insert(part="snippet,status", body=body,
                             media_body=MediaFileUpload(str(video), chunksize=-1, resumable=True))
    resp = None
    while resp is None:
        _, resp = req.next_chunk()
    return resp["id"]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("videos", nargs="+", type=Path)
    ap.add_argument("--schedule", help="first publish date YYYY-MM-DD (one video per day)")
    ap.add_argument("--time", default="17:00", help="publish time HH:MM")
    ap.add_argument("--tz", default="+02:00", help="UTC offset, e.g. +02:00 for Israel winter")
    a = ap.parse_args()

    done = json.loads(LOG.read_text()) if LOG.exists() else {}
    yt = service()
    day = datetime.fromisoformat(a.schedule) if a.schedule else None
    for v in a.videos:
        if v.name in done:
            print(f"skip {v.name} (already uploaded)")
            continue
        when = f"{day:%Y-%m-%d}T{a.time}:00{a.tz}" if day else None
        vid = upload(yt, v, when)
        done[v.name] = {"id": vid, "publishAt": when}
        LOG.write_text(json.dumps(done, indent=2))
        print(f"uploaded {v.name} -> https://youtube.com/shorts/{vid}" + (f"  (goes live {when})" if when else ""))
        if day:
            day += timedelta(days=1)


if __name__ == "__main__":
    main()
