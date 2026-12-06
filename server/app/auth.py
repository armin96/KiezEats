import os
from datetime import datetime, timedelta, timezone
from typing import Any, Dict

import jwt
from fastapi import Depends, HTTPException, Request

JWT_SECRET = os.environ.get("JWT_SECRET", "ubereats-clone-local-secret-2026")
JWT_ALGORITHM = "HS256"


def sign_token(user_id: int, email: str, role: str) -> str:
    payload = {
        "userId": user_id,
        "email": email,
        "role": role,
        "exp": datetime.now(timezone.utc) + timedelta(days=7),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def require_auth(request: Request) -> Dict[str, Any]:
    header = request.headers.get("authorization") or request.headers.get("Authorization")
    if not header or not header.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Authentication required")
    token = header[7:].strip()
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        return payload
    except jwt.PyJWTError as exc:
        raise HTTPException(status_code=401, detail="Invalid or expired token") from exc


def require_merchant(user: Dict[str, Any] = Depends(require_auth)) -> Dict[str, Any]:
    if not user or user.get("role") != "merchant":
        raise HTTPException(status_code=403, detail="Merchant / Admin access required")
    return user
