"""Local fixtures for AutoBrief: AI (:8001), Payments (:8002), and History (:8003).
Synthetic test data only — zero real VINs, zero external scraping, zero raw VIN logging.
"""
import hashlib
import json
import os
import re
import sys
import threading
import time
import uuid
from datetime import datetime, timezone
from email.parser import BytesParser
from email.policy import default
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.request import urlopen

store = Path(os.environ["MOCK_STORE"]) if os.getenv("MOCK_STORE") else None
invoices = json.loads(store.read_text()) if store and store.exists() else {}
history_cache: dict[str, tuple[float, dict]] = {}
HISTORY_TTL_SEC = 30 * 24 * 3600
failed_once = {}
lock = threading.Lock()


PRICE_RE = re.compile(
    r"([^\W\d_][^.!?;\n—–:,«»\"\d]{2,80}?)\s*[—–:-]?\s*(\d{1,3}(?:[ \u00a0]\d{3})+|\d+)\s*(?:₸|тг\.?|тенге|теңге)",
    re.IGNORECASE | re.UNICODE,
)
PHONE_EMAIL_RE = re.compile(r"(?:\+7|(?<![\d.,])8)(?:[\s()-]*\d){10}(?!\d)|\S+@\S+")
VIN_RE = re.compile(r"^[A-HJ-NPR-Z0-9]{17}$")
VIN_TRANSLIT = {
    "A": 1, "B": 2, "C": 3, "D": 4, "E": 5, "F": 6, "G": 7, "H": 8,
    "J": 1, "K": 2, "L": 3, "M": 4, "N": 5, "P": 7, "R": 9,
    "S": 2, "T": 3, "U": 4, "V": 5, "W": 6, "X": 7, "Y": 8, "Z": 9,
}
VIN_WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2]


def now_utc() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def validate_vin(raw: str) -> str | None:
    vin = raw.strip().upper()
    if not VIN_RE.match(vin):
        return None
    # North American VINs (WMI starting with 1, 4, 5) enforce ISO-3779 check digit at pos 9
    if vin[0] in ("1", "4", "5"):
        total = 0
        for idx, ch in enumerate(vin):
            val = int(ch) if ch.isdigit() else VIN_TRANSLIT.get(ch, -1)
            if val < 0:
                return None
            total += val * VIN_WEIGHTS[idx]
        rem = total % 11
        expected = "X" if rem == 10 else str(rem)
        if vin[8] != expected:
            return None
    return vin


def mask_vin(vin: str) -> str:
    return f"{vin[:3]}***********{vin[-3:]}"


def parse_estimate_items(text: str) -> list[dict]:
    items = []
    for match in PRICE_RE.finditer(text):
        name = match.group(1).strip()
        amount = int(re.sub(r"\D", "", match.group(2)))
        if name and amount > 0:
            items.append(dict(name=name, amountKzt=amount, source="Описание водителя"))
    return items


def build_synthetic_history(case_id: str, vin: str, lang: str) -> dict:
    """Deterministic WMI-routed synthetic vehicle history (only synthetic VINs, zero real PII)."""
    kk = lang == "kk"
    vin_hash = hashlib.sha256(vin.encode()).hexdigest()
    checked = now_utc()
    with lock:
        cached = history_cache.get(f"{vin_hash}:{lang}")
        if cached and time.time() - cached[0] < HISTORY_TTL_SEC:
            out = json.loads(json.dumps(cached[1]))
            out["caseId"] = case_id
            out["historyId"] = str(uuid.uuid4())
            return out

    # Explicit test scenarios from vehicle-history-integration.md section 8
    if vin == "JTDXX000000000999":
        result = {
            "historyId": str(uuid.uuid4()),
            "caseId": case_id,
            "vinHash": vin_hash,
            "vinMasked": mask_vin(vin),
            "origin": "LOOKUP",
            "status": "NOT_FOUND",
            "sources": [
                {"provider": "kz-registry", "country": "KZ", "status": "EMPTY", "checkedAt": checked},
                {"provider": "carvertical", "country": "EU", "status": "EMPTY", "checkedAt": checked},
            ],
            "events": [],
        }
    elif vin == "ZFAXX000000000404":
        result = {
            "historyId": str(uuid.uuid4()),
            "caseId": case_id,
            "vinHash": vin_hash,
            "vinMasked": mask_vin(vin),
            "origin": "LOOKUP",
            "status": "PARTIAL",
            "sources": [
                {"provider": "kz-registry", "country": "KZ", "status": "OK", "checkedAt": checked},
                {"provider": "carvertical", "country": "EU", "status": "TIMEOUT", "checkedAt": checked},
            ],
            "events": [
                {
                    "eventId": "ev-part-1",
                    "date": "2023-06-14",
                    "country": "KZ",
                    "type": "REGISTRATION",
                    "severity": "LOW",
                    "zones": [],
                    "parts": [],
                    "mileageKm": 84200,
                    "cost": None,
                    "description": (
                        "Қазақстанда тіркеу және техникалық байқаудан өту (синтетикалық жазба)."
                        if kk else
                        "Первичная регистрация и техосмотр в РК; зарубежный провайдер не ответил (данные неполные)."
                    ),
                    "photos": [],
                    "source": "kz-registry",
                }
            ],
        }
    elif vin.startswith("K"):
        # Korea (Encar + Carhistory + KZ): front-left accident + prior turbo/intercooler replacement
        result = {
            "historyId": str(uuid.uuid4()),
            "caseId": case_id,
            "vinHash": vin_hash,
            "vinMasked": mask_vin(vin),
            "origin": "LOOKUP",
            "status": "FOUND",
            "sources": [
                {"provider": "encar", "country": "KR", "status": "OK", "checkedAt": checked},
                {"provider": "carhistory", "country": "KR", "status": "OK", "checkedAt": checked},
                {"provider": "kz-registry", "country": "KZ", "status": "OK", "checkedAt": checked},
            ],
            "events": [
                {
                    "eventId": "ev-kr-1",
                    "date": "2022-04-18",
                    "country": "KR",
                    "type": "ACCIDENT",
                    "severity": "HIGH",
                    "zones": ["FRONT_LEFT", "ENGINE"],
                    "parts": ["front_bumper", "headlights", "intercooler", "radiator", "turbo"],
                    "mileageKm": 61400,
                    "cost": {"amount": "4850000", "currency": "KRW"},
                    "description": (
                        "Алдыңғы сол жақ соқтығыс (Encar парағы): бампер, сол фара, радиатор және интеркулер ауыстырылды."
                        if kk else
                        "Страховой случай (Корея): удар в переднюю левую часть — замена бампера, фары, радиатора и интеркулера."
                    ),
                    "photos": [
                        {
                            "photoId": "encar-front-left-01",
                            "caption": "Алдыңғы сол жақ қарау (Encar, синтетика)" if kk else "Осмотр передней левой зоны (Encar, синтетика)",
                        },
                        {
                            "photoId": "encar-engine-bay-02",
                            "caption": "Капот асты аймағы (Encar, синтетика)" if kk else "Подкапотное пространство после ремонта (синтетика)",
                        },
                    ],
                    "source": "encar",
                },
                {
                    "eventId": "ev-kr-2",
                    "date": "2024-02-10",
                    "country": "KR",
                    "type": "SERVICE",
                    "severity": "MEDIUM",
                    "zones": ["ENGINE"],
                    "parts": ["turbo", "boost_pipes"],
                    "mileageKm": 98500,
                    "cost": {"amount": "1650000", "currency": "KRW"},
                    "description": (
                        "Турбокомпрессор мен үрлеу түтіктеріне сервис жасалды (Carhistory)."
                        if kk else
                        "Зафиксированы работы по турбокомпрессору и патрубкам наддува (Carhistory, Корея)."
                    ),
                    "photos": [],
                    "source": "carhistory",
                },
                {
                    "eventId": "ev-kr-3",
                    "date": "2024-09-05",
                    "country": "KZ",
                    "type": "IMPORT",
                    "severity": "LOW",
                    "zones": [],
                    "parts": [],
                    "mileageKm": 103200,
                    "cost": None,
                    "description": (
                        "Қазақстанға әкелінді, кедендік рәсімдеу және бастапқы тіркеу."
                        if kk else
                        "Ввоз из Кореи, растаможка и первичная регистрация в РК. Залогов не обнаружено."
                    ),
                    "photos": [],
                    "source": "kz-registry",
                },
            ],
        }
    elif vin[0] in ("1", "4", "5"):
        # USA (Copart + NMVTIS + KZ): Salvage auction + front damage + mileage rollback
        result = {
            "historyId": str(uuid.uuid4()),
            "caseId": case_id,
            "vinHash": vin_hash,
            "vinMasked": mask_vin(vin),
            "origin": "LOOKUP",
            "status": "FOUND",
            "sources": [
                {"provider": "copart", "country": "US", "status": "OK", "checkedAt": checked},
                {"provider": "nmvtis", "country": "US", "status": "OK", "checkedAt": checked},
                {"provider": "kz-registry", "country": "KZ", "status": "OK", "checkedAt": checked},
            ],
            "events": [
                {
                    "eventId": "ev-us-1",
                    "date": "2023-03-22",
                    "country": "US",
                    "type": "TITLE_BRAND",
                    "severity": "HIGH",
                    "zones": ["FRONT", "UNDERBODY"],
                    "parts": ["front_bumper", "hood", "radiator", "ac_condenser", "chassis"],
                    "mileageKm": 118400,
                    "cost": {"amount": "14200", "currency": "USD"},
                    "description": (
                        "АҚШ сақтандыру тоталы (Salvage Title) — алдыңғы бөлік пен астыңғы рама зақымданған."
                        if kk else
                        "Отметка Salvage Title (NMVTIS, США): страховое списание после фронтального удара."
                    ),
                    "photos": [
                        {
                            "photoId": "copart-front-01",
                            "caption": "Аукцион фотосы: алдыңғы бөлік (синтетика)" if kk else "Лот аукциона Copart: фронтальная зона (синтетика)",
                        }
                    ],
                    "source": "nmvtis",
                },
                {
                    "eventId": "ev-us-2",
                    "date": "2023-05-11",
                    "country": "US",
                    "type": "AUCTION",
                    "severity": "HIGH",
                    "zones": ["FRONT", "ENGINE"],
                    "parts": ["radiator", "intercooler", "suspension_fl", "steering_rack"],
                    "mileageKm": 118450,
                    "cost": {"amount": "7900", "currency": "USD"},
                    "description": (
                        "Copart аукционында сатылды (Run & Drive емес): алдыңғы аспа мен салқындату тексерілуі тиіс."
                        if kk else
                        "Продажа на аукционе битых авто Copart (US): заявлены повреждения передней части и подвески."
                    ),
                    "photos": [],
                    "source": "copart",
                },
                {
                    "eventId": "ev-us-3",
                    "date": "2024-11-02",
                    "country": "KZ",
                    "type": "MILEAGE",
                    "severity": "HIGH",
                    "zones": [],
                    "parts": [],
                    "mileageKm": 79500,
                    "cost": None,
                    "description": (
                        "Техбайқау кезінде тіркелген жүріс 79 500 км — АҚШ аукционындағы 118 450 км-ден төмен!"
                        if kk else
                        "При регистрации/техосмотре в РК указан пробег 79 500 км — ниже зафиксированного в США (118 450 км)."
                    ),
                    "photos": [],
                    "source": "kz-registry",
                },
            ],
        }
    else:
        # EU / KZ clean history (e.g. WBAXX000000000303)
        result = {
            "historyId": str(uuid.uuid4()),
            "caseId": case_id,
            "vinHash": vin_hash,
            "vinMasked": mask_vin(vin),
            "origin": "LOOKUP",
            "status": "FOUND",
            "sources": [
                {"provider": "carvertical", "country": "EU", "status": "OK", "checkedAt": checked},
                {"provider": "kz-registry", "country": "KZ", "status": "OK", "checkedAt": checked},
            ],
            "events": [
                {
                    "eventId": "ev-eu-1",
                    "date": "2021-08-19",
                    "country": "EU",
                    "type": "SERVICE",
                    "severity": "LOW",
                    "zones": ["ENGINE"],
                    "parts": ["oil_filter", "cabin_filter", "rotor_fl"],
                    "mileageKm": 46200,
                    "cost": {"amount": "640", "currency": "EUR"},
                    "description": (
                        "ЕО-да жоспарлы ТО: май, сүзгілер және алдыңғы тежегіш қалыптары."
                        if kk else
                        "Плановое ТО (Европа): замена масла, фильтров и передних тормозных колодок. ДТП не зафиксировано."
                    ),
                    "photos": [],
                    "source": "carvertical",
                },
                {
                    "eventId": "ev-eu-2",
                    "date": "2024-03-12",
                    "country": "KZ",
                    "type": "INSPECTION",
                    "severity": "LOW",
                    "zones": [],
                    "parts": [],
                    "mileageKm": 91800,
                    "cost": None,
                    "description": (
                        "ҚР-да техникалық байқаудан сәтті өтті, жол-көлік оқиғасы мен кепіл жоқ."
                        if kk else
                        "Техосмотр и проверка по базе РК: ДТП с пострадавшими и обременений не найдено."
                    ),
                    "photos": [],
                    "source": "kz-registry",
                },
            ],
        }

    with lock:
        history_cache[f"{vin_hash}:{lang}"] = (time.time(), result)
    return result


def build_uploaded_history(case_id: str, lang: str, file_bytes: bytes) -> dict:
    """Parse an uploaded third-party report (PDF/PNG/JPEG) into normalized VehicleHistory."""
    kk = lang == "kk"
    checked = now_utc()
    # Extract any synthetic VIN inside PDF/text bytes if present, otherwise mask cleanly
    text_sample = file_bytes[:65536].decode("latin-1", errors="ignore")
    found_vin = None
    for m in re.finditer(r"(?<![A-Z0-9])[A-HJ-NPR-Z0-9]{17}(?![A-Z0-9])", text_sample.upper()):
        v = validate_vin(m.group(0))
        if v:
            found_vin = v
            break
    vin_masked = mask_vin(found_vin) if found_vin else "REP***********DOC"
    vin_hash = hashlib.sha256((found_vin or f"upload:{case_id}").encode()).hexdigest()
    return {
        "historyId": str(uuid.uuid4()),
        "caseId": case_id,
        "vinHash": vin_hash,
        "vinMasked": vin_masked,
        "origin": "UPLOAD",
        "status": "FOUND",
        "sources": [
            {"provider": "upload", "country": "OTHER", "status": "OK", "checkedAt": checked},
        ],
        "events": [
            {
                "eventId": "ev-up-1",
                "date": "2023-10-08",
                "country": "KR",
                "type": "INSPECTION",
                "severity": "MEDIUM",
                "zones": ["FRONT_LEFT", "ENGINE"],
                "parts": ["front_bumper", "radiator", "turbo"],
                "mileageKm": 89400,
                "cost": None,
                "description": (
                    "Жүктелген есептен табылды: алдыңғы сол жақ қалпына келтірілген, үрлеу жүйесі тексерілген."
                    if kk else
                    "Извлечено из загруженного отчёта: отмечены кузовные работы спереди слева и обслуживание наддува."
                ),
                "photos": [
                    {
                        "photoId": "upload-scan-01",
                        "caption": "Жүктелген есеп схемасы (синтетика)" if kk else "Схема зон из загруженного отчёта (синтетика)",
                    }
                ],
                "source": "upload",
            }
        ],
    }


def compute_history_findings(items: list[dict], description: str, events: list[dict], lang: str) -> list[dict]:
    """Cross-reference estimate items & symptoms against vehicle history events."""
    if not events:
        return []
    kk = lang == "kk"
    findings: list[dict] = []
    haystack = (description + " " + " ".join(i.get("name", "") for i in items)).lower()

    # 1. Mileage rollback detection
    dated_miles = [(e["eventId"], e.get("date") or "", e.get("mileageKm")) for e in events if e.get("mileageKm") is not None]
    for prev, curr in zip(dated_miles, dated_miles[1:]):
        if curr[2] < prev[2]:
            findings.append({
                "kind": "MILEAGE_MISMATCH",
                "severity": "HIGH",
                "estimateItem": None,
                "eventIds": [prev[0], curr[0]],
                "note": (
                    f"Жүріс сәйкессіздігі: бұрын {prev[2]:,} км тіркелген, кейін {curr[2]:,} км — нақты тозуды тексеріңіз.".replace(",", " ")
                    if kk else
                    f"Аномалия пробега: в истории пробег снизился с {prev[2]:,} км до {curr[2]:,} км. Учитывайте возможный скрытый износ агрегатов.".replace(",", " ")
                ),
            })
            break

    # 2. Title brand / salvage / auction hidden damage risk
    severe_title = [e for e in events if e.get("type") in ("TITLE_BRAND", "AUCTION") and e.get("severity") == "HIGH"]
    if severe_title:
        findings.append({
            "kind": "TITLE_RISK",
            "severity": "HIGH",
            "estimateItem": items[0]["name"] if items else None,
            "eventIds": [e["eventId"] for e in severe_title],
            "note": (
                "Автокөлік АҚШ аукционынан/тоталдан өткен — сметадан тыс жасырын зақымдар (лонжерон, салқындату, геометрия) болуы мүмкін."
                if kk else
                "Автомобиль проходил через списание/аукцион битых авто (Salvage). Помимо позиций сметы проверьте геометрию лонжеронов и скрытые крепления."
            ),
        })

    # 3. Repeat repair & prior accident zone match
    PART_KEYWORDS = {
        "turbo": r"турбин|турбокомпрессор|наддув",
        "boost_pipes": r"патруб|наддув|интеркулер",
        "intercooler": r"интеркулер|наддув",
        "radiator": r"радиатор|охлажд|антифриз",
        "front_bumper": r"бампер|передн",
        "headlights": r"фар|оптик",
        "suspension_fl": r"подвеск|стойк|амортизатор|рычаг",
        "steering_rack": r"рейк|рулев",
        "rotor_fl": r"тормоз|диск|колодк",
    }

    for ev in events:
        ev_parts = ev.get("parts") or []
        matched_item = None
        matched_part = None
        for pid in ev_parts:
            pat = PART_KEYWORDS.get(pid)
            if not pat:
                continue
            for it in items:
                if re.search(pat, it.get("name", ""), re.IGNORECASE):
                    matched_item = it["name"]
                    matched_part = pid
                    break
            if matched_item:
                break
            if re.search(pat, haystack, re.IGNORECASE):
                matched_part = pid
                break

        if not matched_part:
            continue

        if ev.get("type") == "SERVICE":
            findings.append({
                "kind": "REPEAT_REPAIR",
                "severity": "WARN",
                "estimateItem": matched_item,
                "eventIds": [ev["eventId"]],
                "note": (
                    f"Қайталанатын жөндеу белгісі: тарих бойынша бұл түйінге {ev.get('date') or ''} жөндеу жасалған. Қайта ауыстыру себебін сұраңыз."
                    if kk else
                    f"Повторный ремонт: по истории ({ev.get('date') or 'ранее'}) этот узел уже обслуживался/менялся. Уточните причину повторной замены и проверьте смежные элементы."
                ),
            })
        elif ev.get("type") in ("ACCIDENT", "INSURANCE_CLAIM", "INSPECTION"):
            findings.append({
                "kind": "PRIOR_DAMAGE_ZONE",
                "severity": "HIGH" if ev.get("severity") == "HIGH" else "WARN",
                "estimateItem": matched_item,
                "eventIds": [ev["eventId"]],
                "note": (
                    f"Бұрынғы ЖКО аймағы ({ev.get('country')}, {ev.get('date') or ''}): смета бұрын соққы алған аймаққа дәл келеді — бұрынғы жөндеу сапасын тексеріңіз."
                    if kk else
                    f"Зона прошлого ДТП ({ev.get('country')}, {ev.get('date') or 'ранее'}): работы по смете пересекаются с зоной прежнего удара — проверьте качество прошлого ремонта и герметичность узлов."
                ),
            })

    return findings


def render_synthetic_photo(photo_id: str) -> bytes:
    """Clean synthetic SVG inspection diagram (zero real photos, zero license plates)."""
    is_us = "copart" in photo_id
    accent = "#ff453a" if is_us else "#f59e0b"
    title = "COPART LOT · FRONT &amp; UNDERBODY (SYNTHETIC)" if is_us else "ENCAR INSPECTION · FRONT-LEFT &amp; ENGINE BAY (SYNTHETIC)"
    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0d131d"/>
      <stop offset="100%" stop-color="#182232"/>
    </linearGradient>
  </defs>
  <rect width="640" height="360" fill="url(#bg)"/>
  <g stroke="#2a394e" stroke-width="1" opacity="0.5">
    <path d="M0 90H640M0 180H640M0 270H640M160 0V360M320 0V360M480 0V360"/>
  </g>
  <g transform="translate(90,95)" fill="none" stroke="#9eb3c8" stroke-width="3">
    <path d="M40 135 L65 85 L145 72 L215 34 L345 34 L410 82 L445 96 L450 135 Z" fill="#1b2636"/>
    <circle cx="122" cy="136" r="32" fill="#0f151f" stroke="#7dd3fc" stroke-width="3"/>
    <circle cx="360" cy="136" r="32" fill="#0f151f" stroke="#7dd3fc" stroke-width="3"/>
    <circle cx="105" cy="96" r="46" fill="{accent}" fill-opacity="0.22" stroke="{accent}" stroke-width="3" stroke-dasharray="6 4"/>
    <circle cx="105" cy="96" r="8" fill="{accent}"/>
  </g>
  <rect x="24" y="20" width="592" height="36" rx="8" fill="#0b1018" stroke="#2c3d55"/>
  <text x="40" y="43" fill="#e2eefb" font-family="ui-monospace,SFMono-Regular,monospace" font-size="13" font-weight="600">{title}</text>
  <text x="40" y="334" fill="#8ea4be" font-family="ui-sans-serif,system-ui,sans-serif" font-size="12">AutoBrief Proxy · Photo ID: {photo_id} · Synthetic Demo Fixture (no plates/PII)</text>
</svg>"""
    return svg.encode("utf-8")


class Stub(BaseHTTPRequestHandler):
    def reply(self, obj, code=200):
        data = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        try:
            self.wfile.write(data)
        except BrokenPipeError:
            pass

    def reply_bytes(self, data: bytes, content_type: str, code=200):
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        try:
            self.wfile.write(data)
        except BrokenPipeError:
            pass

    def do_GET(self):
        if self.path == "/health":
            return self.reply({"status": "ok"})
        data = self.rfile.read(int(self.headers.get("Content-Length", 0)))

        # --- History Service (:8003) ---
        if self.server.role == "history":
            if self.command == "GET" and self.path.startswith("/internal/v1/history/photos/"):
                photo_id = self.path.split("/")[-1]
                if not re.match(r"^[a-zA-Z0-9._-]{3,64}$", photo_id):
                    return self.reply({"code": "NOT_FOUND", "message": "Photo not found"}, 404)
                return self.reply_bytes(render_synthetic_photo(photo_id), "image/svg+xml")

            if self.command == "POST" and self.path == "/internal/v1/history":
                ctype = self.headers.get("Content-Type", "")
                if ctype.startswith("multipart/form-data"):
                    prefix = f"Content-Type: {ctype}\r\n\r\n".encode()
                    parts = BytesParser(policy=default).parsebytes(prefix + data)
                    fields = {
                        p.get_param("name", header="content-disposition"): p.get_payload(decode=True)
                        for p in parts.iter_parts()
                    }
                    meta = json.loads(fields.get("payload", b"{}"))
                    file_bytes = fields.get("file", b"")
                    if not file_bytes:
                        return self.reply({"code": "INVALID_REQUEST", "message": "Empty file"}, 400)
                    return self.reply(
                        build_uploaded_history(meta.get("caseId", ""), meta.get("language", "ru"), file_bytes)
                    )
                body = json.loads(data or b"{}")
                vin = validate_vin(body.get("vin", ""))
                if not vin:
                    return self.reply({"code": "INVALID_VIN", "message": "Некорректный VIN"}, 400)
                return self.reply(build_synthetic_history(body.get("caseId", ""), vin, body.get("language", "ru")))
            return self.reply({}, 404)

        # --- AI Service (:8001) ---
        if self.server.role == "ai" and self.path == "/internal/v1/support":
            body = json.loads(data or b"{}")
            msg = str(body.get("message", "")).strip()
            lang = body.get("language", "ru")
            role = body.get("role", "owner")
            q = msg.lower()
            if lang == "en":
                if any(k in q for k in ("zcash", "zec", "pay", "wallet", "zatoshi", "unlock")):
                    reply = (
                        "AutoBrief uses Zcash payments so your full mechanic report unlocks automatically once the invoice reaches CONFIRMED status. "
                        "Before payment you always see the short preview and fixed price in ZEC. Send the exact amount in one transaction — partial payments stay locked as UNDERPAID."
                    )
                    sugg = ["What does the mechanic see?", "How does VIN history work?", "Can the mechanic attach photos?"]
                elif any(k in q for k in ("privac", "vin", "phone", "secret", "data", "hide")):
                    reply = (
                        "Privacy is enforced on two layers: Privacy Check highlights phones, emails, VINs, and plates on your device before sending, "
                        "and the backend never exposes your original file, raw description, or full VIN to the mechanic. Vehicle History is shared only if you opt in, with VIN and payout sums stripped."
                    )
                    sugg = ["How does Zcash payment work?", "What are History ↔ estimate findings?", "How do I use the 3D view?"]
                elif any(k in q for k in ("history", "encar", "copart", "accident", "mileage", "report")):
                    reply = (
                        "Vehicle History is optional in DRAFT cases: enter a 17-character VIN (or upload an Encar/Carfax/carVertical PDF/photo). "
                        "AutoBrief checks sources, highlights past damage zones in violet on the 3D car, and surfaces findings like Repeat Repair, Prior Accident Zone, Salvage Title, or Mileage Mismatch."
                    )
                    sugg = ["Will the mechanic see my VIN?", "How do I challenge a shop quote?", "How does Zcash unlock work?"]
                elif any(k in q for k in ("photo", "image", "expert", "mechanic", "attach", "diagram")):
                    reply = (
                        "Both sides can attach PNG, JPEG, or PDF files up to 5 MiB. Drivers attach the repair shop estimate for AI analysis (never sent to the mechanic), "
                        "and mechanics can attach inspection photos or OEM diagrams to their conclusion — locked until Zcash payment is confirmed."
                    )
                    sugg = ["How does Zcash payment work?", "What does the mechanic see?", "How do I use the 3D view?"]
                elif any(k in q for k in ("3d", "model", "explode", "hybrid", "ev", "electric", "part")):
                    reply = (
                        "The 3D studio renders 99 collision-free assemblies across 3 body styles (Sedan, Crossover, Minivan) and 3 powertrains (ICE, Hybrid, EV). "
                        "Type any symptom and the AI 3D Locator automatically explodes the car and focuses the camera on the matching or nearest assembly."
                    )
                    sugg = ["How do I check an estimate?", "How does VIN history work?", "How does Zcash payment work?"]
                else:
                    reply = (
                        "AutoBrief gives you an independent second opinion before you pay for a car repair: "
                        "1) describe the issue or attach the estimate, 2) review AI red flags & optional VIN history, "
                        "3) approve the sanitized text for a mechanic, and 4) unlock the full report + photos via Zcash."
                    )
                    sugg = ["How does privacy work?", "How does Zcash payment work?", "How does VIN history work?"]
            elif lang == "kk":
                if any(k in q for k in ("zcash", "zec", "төлем", "әмиян", "ашыл", "затоши")):
                    reply = (
                        "AutoBrief-те толық қорытынды Zcash төлемі CONFIRMED мәртебесіне жеткенде автоматты түрде ашылады. "
                        "Төлемге дейін сіз қысқа превью мен ZEC-тегі нақты бағаны көресіз. Соманы бір аударыммен дәл жіберіңіз."
                    )
                    sugg = ["Механик не көреді?", "VIN тарихы қалай жұмыс істейді?", "Механик фото жібере ала ма?"]
                elif any(k in q for k in ("құпия", "жеке", "vin", "телефон", "нөмір")):
                    reply = (
                        "Құпиялылық екі деңгейде қорғалған: құрылғыда Privacy Check телефон, email, VIN және мемнөмірді тауып жасырады, "
                        "ал сервер механикке бастапқы файл мен толық VIN-ді ешқашан бермейді. Көлік тарихы тек сіздің рұқсатыңызбен және VIN-сіз беріледі."
                    )
                    sugg = ["Zcash төлемі қалай өтеді?", "3D-модель қалай көмектеседі?", "Сметада нені сұрау керек?"]
                elif any(k in q for k in ("тарих", "encar", "copart", "жүріс", "жжо", "жкол", "апат")):
                    reply = (
                        "Көлік тарихы қалауыңызша қосылады: 17 таңбалы VIN енгізіңіз немесе дайын есепті (PDF/фото) жүктеңіз. "
                        "ИИ бұрынғы соққы аймақтарын 3D-модельде күлгін түспен көрсетеді және қайта жөндеу не жүріс сәйкессіздігін анықтайды."
                    )
                    sugg = ["Механик VIN көре ме?", "Zcash төлемі қалай өтеді?", "Механик фото тіркей ала ма?"]
                elif any(k in q for k in ("фото", "сурет", "механик", "сарапшы", "тірке")):
                    reply = (
                        "Жүргізуші де, механик те 5 МиБ дейін PNG, JPEG немесе PDF тіркей алады. "
                        "Механиктің фотосы не сызбасы төлем расталғанға дейін (UNLOCKED) жабық тұрады, кейін есеп ішінде толық ашылады."
                    )
                    sugg = ["Zcash төлемі қалай өтеді?", "Механик не көреді?", "3D-модель қалай жұмыс істейді?"]
                else:
                    reply = (
                        "AutoBrief жөндеуге төлемес бұрын тәуелсіз екінші пікір алуға көмектеседі: "
                        "1) сметаны не мәселені сипаттаңыз, 2) ИИ ескертулері мен VIN тарихын тексеріңіз, "
                        "3) тазартылған мәтінді механикке жіберіңіз, 4) Zcash арқылы толық қорытынды мен фотоны ашыңыз."
                    )
                    sugg = ["Механик не көреді?", "Zcash төлемі қалай өтеді?", "VIN тарихы қалай жұмыс істейді?"]
            else:
                if any(k in q for k in ("zcash", "zec", "оплат", "кошел", "затош", "открыт", "счёт", "счет")):
                    reply = (
                        "Оплата в AutoBrief проходит через Zcash: до оплаты вы всегда видите краткое превью и точную сумму в ZEC. "
                        "Как только транзакция получает подтверждение (CONFIRMED), сервер автоматически открывает полный текст заключения и фото от механика. "
                        "Важно отправить точную сумму одним переводом — недоплата (UNDERPAID) не открывает доступ."
                    )
                    sugg = ["Что именно увидит механик?", "Как работает история по VIN?", "Может ли механик прикрепить фото?"]
                elif any(k in q for k in ("приват", "контакт", "телефон", "скр", "данн", "безопас")):
                    reply = (
                        "Приватность защищена на двух уровнях: Privacy Check прямо в браузере находит телефоны, email, VIN и госномера и предлагает скрыть их, "
                        "а Rust-сервер физически не отдаёт механику исходный файл сметы, черновик и полный VIN. "
                        "Историю авто механик увидит только если вы поставите галочку — и уже очищенной от VIN, номеров и сумм выплат."
                    )
                    sugg = ["Как работает оплата Zcash?", "Что такое находки История ↔ смета?", "Как устроена 3D-разборка?"]
                elif any(k in q for k in ("истор", "vin", "вин", "encar", "copart", "дтп", "пробег", "скрут")):
                    reply = (
                        "Блок «История автомобиля» добровольный и работает в черновике (DRAFT): введите 17-значный VIN или загрузите готовый отчёт (PDF/PNG/JPEG). "
                        "AutoBrief покажет события по странам, подсветит прошлые зоны удара фиолетовым на 3D-модели и выделит риски: «Повторный ремонт», «Зона прошлого ДТП», «Salvage/тотал» и «Расхождение пробега»."
                    )
                    sugg = ["Увидит ли механик мой VIN?", "Что спросить у СТО по смете?", "Как работает оплата Zcash?"]
                elif any(k in q for k in ("фото", "картин", "схем", "прикреп", "механик", "эксперт", "файл")):
                    reply = (
                        "И водитель, и эксперт могут прикреплять PNG, JPEG или PDF до 5 МиБ. "
                        "Файл водителя используется только для AI-разбора и не передаётся механику. "
                        "Фото или схему от механика (например, узел на схеме или пример детали) водитель увидит в отчёте сразу после подтверждения оплаты (UNLOCKED)."
                    )
                    sugg = ["Как работает оплата Zcash?", "Что именно увидит механик?", "Как работает история по VIN?"]
                elif any(k in q for k in ("3d", "3д", "модел", "разбор", "гибрид", "электр", "мотор", "детал")):
                    reply = (
                        "В 3D-студии 99 деталей без пересечений для 3 кузовов (седан, кроссовер, минивэн) и 3 типов привода (ДВС, гибрид, электро). "
                        "Опишите симптом — AI 3D-локатор сам разберёт автомобиль и подсветит нужный или ближайший узел. А клик по любой детали сразу добавляет её в заявку."
                    )
                    sugg = ["Как проверить смету СТО?", "Как работает история по VIN?", "Что именно увидит механик?"]
                elif any(k in q for k in ("сто", "смет", "турбин", "развод", "дорого", "спрос", "накрут")):
                    reply = (
                        "Перед согласием на дорогой ремонт запросите у СТО 3 вещи: 1) распечатку кодов ошибок с пробегом, "
                        "2) замеры под нагрузкой (например, фактическое и заданное давление наддува), 3) артикулы и состояние деталей (оригинал/аналог) в смете. "
                        "AutoBrief автоматически подсвечивает спорные строки и готовит эти вопросы в один клик."
                    )
                    sugg = ["Как работает история по VIN?", "Что именно увидит механик?", "Как работает оплата Zcash?"]
                else:
                    if role == "expert":
                        reply = (
                            "В кабинете эксперта вы видите только утверждённый водителем текст (и очищенную историю авто, если водитель дал согласие). "
                            "Напишите краткое превью (видно до оплаты), полное заключение с нумерованными шагами, при желании прикрепите фото/схему и укажите цену в ZEC."
                        )
                        sugg = ["Может ли механик прикрепить фото?", "Что именно видит водитель до оплаты?", "Как работает оплата Zcash?"]
                    else:
                        reply = (
                            "Я ИИ-помощник AutoBrief. Помогу разобраться со сметой СТО, проверкой истории авто по VIN, 3D-разборкой узлов, приватностью данных и оплатой в Zcash. "
                            "Напишите свой вопрос или выберите подсказку ниже — отвечаю по существу и без лишних терминов."
                        )
                        sugg = ["Что именно увидит механик?", "Как работает история по VIN?", "Как работает оплата Zcash?"]
            return self.reply({"reply": reply, "suggestions": sugg})

        if self.server.role == "ai" and self.path == "/internal/v1/analyze":
            prefix = f"Content-Type: {self.headers['Content-Type']}\r\n\r\n".encode()
            parts = BytesParser(policy=default).parsebytes(prefix + data)
            fields = {
                p.get_param("name", header="content-disposition"): p.get_payload(decode=True)
                for p in parts.iter_parts()
            }
            case = json.loads(fields["payload"])
            if case["description"] == "timeout":
                time.sleep(2)
            if case["description"] == "delayed":
                time.sleep(.55)
            if case["description"] == "invalid":
                return self.reply({"summary": "missing fields"})
            text = " ".join(case["description"].split())
            summary = " ".join(PHONE_EMAIL_RE.sub("", text).split()).strip() or "Периодически пропадает тяга."
            items = parse_estimate_items(summary)
            if not items and fields.get("file") and not fields["file"].endswith(b"broken"):
                items.append(dict(name="Замена турбокомпрессора", amountKzt=650000, source="Документ, стр. 1"))
            kk = case.get("language") == "kk"
            has_turbo = bool(re.search(r"турбин|турбокомпрессор", summary, re.IGNORECASE)) or bool(items)
            missing = (
                (["Қате кодтары", "Үрлеу қысымы"] if kk else ["Коды ошибок", "Результаты проверки давления наддува"])
                if has_turbo
                else (["Диагностика нәтижелері"] if kk else ["Результаты диагностики"])
            )
            questions = (
                (["Қандай қате кодтары тіркелді?"] if kk else ["Какие коды ошибок зафиксированы?"])
                if has_turbo
                else (["Қандай тексерулер жүргізілді?"] if kk else ["Какие проверки уже выполнены?"])
            )
            hist_events = (case.get("history") or {}).get("events") or []
            history_findings = compute_history_findings(items, summary, hist_events, case.get("language", "ru"))
            return self.reply(
                dict(
                    caseId=case["caseId"],
                    summary=summary,
                    estimateItems=items,
                    missing=missing,
                    questions=questions,
                    warnings=["DOCUMENT_UNREADABLE"] if fields.get("file", b"").endswith(b"broken") else [],
                    historyFindings=history_findings,
                )
            )

        # --- Payments Service (:8002) ---
        if self.server.role != "payments" or not self.path.startswith("/internal/v1/invoices/"):
            return self.reply({}, 404)
        key = self.path.split("/")[4]
        params = json.loads(data or b"{}")
        with lock:
            if self.command == "PUT":
                if params["network"] != "mock":
                    return self.reply({}, 409)
                current = invoices.setdefault(
                    key,
                    dict(
                        **params,
                        invoiceId=key,
                        recipientAddress="mock-recipient-" + key,
                        status="AWAITING_PAYMENT",
                        confirmations=0,
                        createdAt=now_utc(),
                    ),
                )
                if os.getenv("TEST_PAYMENT_RETRY") and params["amountZat"] == "999":
                    review = params["reviewId"]
                    if review not in failed_once:
                        failed_once[review] = key
                        time.sleep(1.4)
                        return self.reply(current)
                    if key != failed_once[review]:
                        return self.reply({}, 409)
                if any(current[k] != v for k, v in params.items()):
                    return self.reply({}, 409)
            if key not in invoices:
                return self.reply({}, 404)
            inv = invoices[key]
            if self.path.endswith("/test-dto") and os.getenv("TEST_PAYMENT_RETRY"):
                inv.update(params)
                return self.reply(inv)
            if self.command == "POST" and self.path.endswith("/simulate"):
                count = params["confirmations"]
                status = (
                    "UNDERPAID"
                    if int(params["receivedZat"]) < int(inv["amountZat"])
                    else "CONFIRMING"
                    if count < int(os.getenv("MIN_CONFIRMATIONS", "1"))
                    else "CONFIRMED"
                )
                inv.update(status=status, confirmations=count)
            if store and self.command in ("PUT", "POST"):
                temp = store.with_suffix(".tmp")
                temp.write_text(json.dumps(invoices))
                temp.replace(store)
            self.reply(inv)

    do_POST = do_PUT = do_GET


if __name__ == "__main__":
    if len(sys.argv) == 5 and sys.argv[1] == "simulate":
        _, _, key, amount, count = sys.argv
        data = json.dumps(dict(receivedZat=amount, confirmations=int(count))).encode()
        with urlopen(f"http://127.0.0.1:8002/internal/v1/invoices/{key}/simulate", data) as reply:
            print(reply.read().decode())
        sys.exit(0)
    bind = os.getenv("MOCK_BIND", "127.0.0.1")
    for service, default_port in (("ai", "8001"), ("payments", "8002"), ("history", "8003")):
        if os.getenv("MOCK_SERVICE", service) != service:
            continue
        port = int(os.getenv(service.upper() + "_PORT", default_port))
        server = ThreadingHTTPServer((bind, port), Stub)
        server.role = service
        threading.Thread(target=server.serve_forever, daemon=True).start()
    threading.Event().wait()
