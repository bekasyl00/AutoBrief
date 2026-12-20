use super::*;
use axum::extract::{FromRequest, Multipart, Request};
use reqwest::multipart::{Form, Part};

const LARGE: Error = Error(413, "FILE_TOO_LARGE", "Максимум 5 МиБ");
const FORMAT: Error = Error(
    415,
    "UNSUPPORTED_MEDIA_TYPE",
    "Поддерживаются PDF, PNG и JPEG",
);
const INVALID_VIN: Error = Error(
    400,
    "INVALID_VIN",
    "Некорректный VIN (требуется 17 символов без I, O, Q)",
);
const HISTORY_UNAVAILABLE: Error = Error(
    502,
    "HISTORY_UNAVAILABLE",
    "Сервис истории недоступен, повторите запрос",
);
const HISTORY_RATE_LIMIT: Error = Error(
    429,
    "HISTORY_RATE_LIMIT",
    "Слишком много запросов к истории авто, попробуйте позже",
);
fn file_type(bytes: &[u8]) -> Result<(&'static str, &'static str), Error> {
    if bytes.starts_with(b"%PDF-") {
        Ok(("estimate.pdf", "application/pdf"))
    } else if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        Ok(("estimate.png", "image/png"))
    } else if bytes.starts_with(b"\xff\xd8\xff") {
        Ok(("estimate.jpg", "image/jpeg"))
    } else {
        Err(FORMAT)
    }
}

fn multipart_error(e: axum::extract::multipart::MultipartError) -> Error {
    if e.status() == StatusCode::PAYLOAD_TOO_LARGE {
        LARGE
    } else {
        BAD
    }
}

async fn attachment(req: Request, form: Form) -> Result<Form, Error> {
    if req
        .headers()
        .get("content-length")
        .is_some_and(|v| v == "0")
        || !req.headers().contains_key("content-type")
    {
        return match axum::body::to_bytes(req.into_body(), 0).await {
            Ok(_) => Ok(form),
            Err(_) => Err(FORMAT),
        };
    }
    let mut multipart = Multipart::from_request(req, &())
        .await
        .map_err(|_| FORMAT)?;
    let Some(field) = multipart.next_field().await.map_err(multipart_error)? else {
        return Ok(form);
    };
    if field.name() != Some("file") {
        return Err(BAD);
    }
    let mime = field.content_type().map(str::to_owned);
    let bytes = field.bytes().await.map_err(multipart_error)?;
    if bytes.len() > 5 * 1024 * 1024 {
        return Err(LARGE);
    }
    if multipart
        .next_field()
        .await
        .map_err(multipart_error)?
        .is_some()
    {
        return Err(BAD);
    }
    let (name, kind) = file_type(&bytes)?;
    if mime
        .as_deref()
        .is_some_and(|m| m != kind && m != "application/octet-stream")
    {
        return Err(FORMAT);
    }
    let part = Part::bytes(bytes.to_vec())
        .file_name(name)
        .mime_str(kind)
        .map_err(|_| FORMAT)?;
    Ok(form.part("file", part))
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct Item {
    name: String,
    #[serde(deserialize_with = "Deserialize::deserialize")]
    amount_kzt: Option<u64>,
    source: String,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct HistoryFinding {
    kind: String,
    severity: String,
    estimate_item: Option<String>,
    event_ids: Vec<String>,
    note: String,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct Analysis {
    case_id: String,
    summary: String,
    estimate_items: Vec<Item>,
    missing: Vec<String>,
    questions: Vec<String>,
    warnings: Vec<String>,
    #[serde(default)]
    history_findings: Vec<HistoryFinding>,
}

async fn send<T: serde::de::DeserializeOwned>(
    request: reqwest::RequestBuilder,
) -> Result<T, Error> {
    let res = request.send().await.map_err(|_| EXTERNAL)?;
    if res.status() != 200 {
        eprintln!("UPSTREAM_HTTP_{}", res.status().as_u16());
        return Err(EXTERNAL);
    }
    res.json().await.map_err(|_| EXTERNAL)
}
pub async fn analyze(State(s): State<App>, u: User, Path(id): Path<String>, req: Request) -> Reply {
    u.driver()?;
    let row = u.case(&s, &id).await?;
    if row.get::<_, &str>("state") != "DRAFT" {
        return Err(CONFLICT);
    }
    let mut payload = json!({
        "caseId": id,
        "description": row.get::<_, String>("description"),
        "language": row.get::<_, String>("language"),
        "vehicle": row.get::<_, Value>("vehicle")
    });
    if let Some(hist) = row
        .try_get::<_, Option<Value>>("history_payload")
        .ok()
        .flatten()
        && let Some(events) = hist.get("events").filter(|e| e.is_array())
    {
        payload["history"] = json!({ "events": events });
    }
    let form = attachment(req, Form::new().text("payload", payload.to_string())).await?;
    let a: Analysis = send(
        s.http
            .post(format!("{}/internal/v1/analyze", s.ai))
            .multipart(form),
    )
    .await?;
    if a.case_id != id
        || !valid(&a.summary)
        || a.estimate_items
            .iter()
            .any(|i| !valid(&i.name) || !valid(&i.source))
        || a.history_findings.iter().any(|f| {
            !valid(&f.kind)
                || !valid(&f.severity)
                || !valid(&f.note)
                || f.estimate_item.as_deref().is_some_and(|e| e.contains('\0'))
                || f.event_ids.iter().any(|e| e.contains('\0'))
        })
    {
        return Err(EXTERNAL);
    }
    if a.missing
        .iter()
        .chain(&a.questions)
        .chain(&a.warnings)
        .any(|t| t.contains('\0'))
    {
        return Err(EXTERNAL);
    }
    let value = json!(a);
    if s.db
        .execute(
            "UPDATE cases SET analysis=$2 WHERE id=$1 AND state='DRAFT'",
            &[&id, &value],
        )
        .await?
        == 0
    {
        return Err(CONFLICT);
    }
    Ok(Json(value))
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct Invoice {
    invoice_id: String,
    case_id: String,
    review_id: String,
    network: String,
    recipient_address: String,
    amount_zat: String,
    status: String,
    confirmations: u32,
    created_at: String,
}
pub async fn create_invoice(State(s): State<App>, u: User, Path(id): Path<String>) -> Reply {
    invoice(s, u, id, true).await
}
pub async fn poll(State(s): State<App>, u: User, Path(id): Path<String>) -> Reply {
    invoice(s, u, id, false).await
}

async fn invoice(s: App, u: User, id: String, create: bool) -> Reply {
    u.driver()?;
    let case = u.case(&s, &id).await?;
    if create {
        match case.get::<_, &str>("state") {
            "REVIEW_READY" => {
                // Commit the reservation before contacting Payments. Concurrent POSTs share its id.
                s.db.execute(
                    "INSERT INTO invoices(review_id,network,amount_zat)
                    SELECT id,$2,price_zat FROM reviews WHERE case_id=$1
                    ON CONFLICT (review_id) DO NOTHING",
                    &[&id, &s.network],
                )
                .await?;
            }
            "PAYMENT_PENDING" | "UNLOCKED" => (),
            _ => return Err(CONFLICT),
        }
    }
    let row =
        s.db.query_opt("SELECT * FROM invoice_details WHERE case_id=$1", &[&id])
            .await?
            .ok_or(MISSING)?;
    let old = row.get::<_, Option<Value>>("dto");
    if !create && old.is_none() {
        return Err(MISSING);
    }
    let network = row.get::<_, &str>("network");
    if network != s.network {
        return Err(CONFLICT);
    }
    if let Some(v) = &old
        && (create || v["status"] == "CONFIRMED")
    {
        return Ok(Json(v.clone()));
    }

    let key = row.get::<_, &str>("id");
    let review = row.get::<_, &str>("review_id");
    let amount = row.get::<_, &str>("amount");
    let url = format!("{}/internal/v1/invoices/{key}", s.payments);
    let request = if create {
        s.http.put(url).json(&json!({
            "caseId":id,"reviewId":review,"amountZat":amount,"network":network
        }))
    } else {
        s.http.get(url)
    };
    let v: Invoice = send(request).await?;
    let confirmed = v.status == "CONFIRMED";
    if v.invoice_id != key
        || v.case_id != id
        || v.review_id != review
        || v.network != network
        || v.amount_zat != amount
        || !valid(&v.recipient_address)
        || !utc(&v.created_at)
        || !matches!(
            v.status.as_str(),
            "AWAITING_PAYMENT" | "UNDERPAID" | "CONFIRMING" | "CONFIRMED"
        )
        || (confirmed && v.confirmations < s.min)
        || old.as_ref().is_some_and(|saved| {
            saved["recipientAddress"] != v.recipient_address || saved["createdAt"] != v.created_at
        })
    {
        eprintln!("PAYMENT_DTO_MISMATCH");
        return Err(EXTERNAL);
    }

    // One statement commits both rows. A delayed PUT cannot overwrite a later poll.
    let updated =
        s.db.execute(
            "WITH accepted AS (
            UPDATE invoices SET recipient_address=$2,created_at=$3,status=$4,confirmations=$5
            WHERE id=$1 AND (recipient_address IS NULL OR
              (NOT $6 AND recipient_address=$2 AND created_at=$3 AND status<>'CONFIRMED'))
            RETURNING review_id
        )
        UPDATE cases SET state=CASE WHEN $4='CONFIRMED' THEN 'UNLOCKED' ELSE 'PAYMENT_PENDING' END
        FROM accepted JOIN reviews r ON r.id=accepted.review_id WHERE cases.id=r.case_id",
            &[
                &key,
                &v.recipient_address,
                &v.created_at,
                &v.status,
                &i64::from(v.confirmations),
                &create,
            ],
        )
        .await?;
    if updated == 1 {
        return Ok(Json(json!(v)));
    }
    let saved: Value =
        s.db.query_one("SELECT dto FROM invoice_details WHERE id=$1", &[&key])
            .await?
            .get(0);
    if saved["recipientAddress"] != v.recipient_address || saved["createdAt"] != v.created_at {
        return Err(EXTERNAL);
    }
    Ok(Json(saved))
}

fn utc(input: &str) -> bool {
    use time::{OffsetDateTime, format_description::well_known::Rfc3339};
    OffsetDateTime::parse(input, &Rfc3339).is_ok_and(|d| d.offset().is_utc())
}

fn vin_translit(c: char) -> Option<u32> {
    match c {
        '0'..='9' => Some(c as u32 - '0' as u32),
        'A' | 'J' => Some(1),
        'B' | 'K' | 'S' => Some(2),
        'C' | 'L' | 'T' => Some(3),
        'D' | 'M' | 'U' => Some(4),
        'E' | 'N' | 'V' => Some(5),
        'F' | 'W' => Some(6),
        'G' | 'P' | 'X' => Some(7),
        'H' | 'Y' => Some(8),
        'R' | 'Z' => Some(9),
        _ => None,
    }
}

pub fn validate_vin(raw: &str) -> Option<String> {
    let clean: String = raw
        .chars()
        .filter(|c| !c.is_whitespace() && *c != '-')
        .map(|c| c.to_ascii_uppercase())
        .collect();
    if clean.len() != 17 {
        return None;
    }
    let chars: Vec<char> = clean.chars().collect();
    if chars
        .iter()
        .any(|c| !c.is_ascii_alphanumeric() || matches!(c, 'I' | 'O' | 'Q'))
    {
        return None;
    }
    // North American WMI (1, 4, 5): ISO-3779 check digit at position 9 (index 8)
    if matches!(chars[0], '1' | '4' | '5') {
        const WEIGHTS: [u32; 17] = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];
        let mut sum = 0u32;
        for (i, &c) in chars.iter().enumerate() {
            sum += vin_translit(c)? * WEIGHTS[i];
        }
        let rem = sum % 11;
        let expected = if rem == 10 {
            'X'
        } else {
            char::from_digit(rem, 10)?
        };
        if chars[8] != expected {
            return None;
        }
    }
    Some(clean)
}

fn is_vin_token(s: &str) -> bool {
    s.len() == 17
        && s.bytes().all(|b| {
            b.is_ascii_alphanumeric() && !matches!(b.to_ascii_uppercase(), b'I' | b'O' | b'Q')
        })
        && s.bytes().any(|b| b.is_ascii_alphabetic())
        && s.bytes().any(|b| b.is_ascii_digit())
}

fn is_plate_token(s: &str) -> bool {
    let b = s.as_bytes();
    // KZ format: 123ABC02 (3 digits + 2-3 ASCII letters + 2 digits)
    if (b.len() == 7 || b.len() == 8)
        && b[0..3].iter().all(|c| c.is_ascii_digit())
        && b[3..b.len() - 2].iter().all(|c| c.is_ascii_alphabetic())
        && b[b.len() - 2..].iter().all(|c| c.is_ascii_digit())
    {
        return true;
    }
    // RU/CIS format: A123BC77 or A123BC777 (1 letter + 3 digits + 2 letters + 2-3 digits)
    if (b.len() == 8 || b.len() == 9)
        && b[0].is_ascii_alphabetic()
        && b[1..4].iter().all(|c| c.is_ascii_digit())
        && b[4..6].iter().all(|c| c.is_ascii_alphabetic())
        && b[6..].iter().all(|c| c.is_ascii_digit())
    {
        return true;
    }
    false
}

fn is_email_token(s: &str) -> bool {
    let Some((local, domain)) = s.split_once('@') else {
        return false;
    };
    !local.is_empty()
        && domain.contains('.')
        && !domain.starts_with('.')
        && !domain.ends_with('.')
        && local
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-' | b'+'))
        && domain
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-'))
}

pub fn scrub_pii(input: &str) -> String {
    // 1. Scrub phone-like digit runs (9..=15 digits separated by space/-/()/.)
    let chars: Vec<char> = input.chars().collect();
    let mut pass1 = String::with_capacity(input.len());
    let mut i = 0;
    while i < chars.len() {
        let starts_phone =
            (chars[i] == '+' && i + 1 < chars.len() && chars[i + 1].is_ascii_digit())
                || (chars[i].is_ascii_digit() && (i == 0 || !chars[i - 1].is_alphanumeric()));
        if starts_phone {
            let mut j = i;
            let mut digits = 0usize;
            let mut last_digit_end = i;
            while j < chars.len() {
                let c = chars[j];
                if c.is_ascii_digit() {
                    digits += 1;
                    last_digit_end = j + 1;
                    j += 1;
                } else if matches!(c, ' ' | '-' | '(' | ')' | '+') && j > i {
                    j += 1;
                } else {
                    break;
                }
            }
            if (9..=15).contains(&digits) {
                pass1.push_str("[телефон]");
                i = last_digit_end;
                continue;
            }
        }
        pass1.push(chars[i]);
        i += 1;
    }

    // 2. Token-level scrub for emails, VINs, license plates
    let mut out = String::with_capacity(pass1.len());
    for chunk in pass1.split_inclusive(|c: char| c.is_whitespace()) {
        let ws_start = chunk
            .find(|c: char| c.is_whitespace())
            .unwrap_or(chunk.len());
        let (word, ws) = chunk.split_at(ws_start);
        let trimmed = word.trim_matches(|c: char| {
            matches!(
                c,
                ',' | '.' | ';' | ':' | '(' | ')' | '"' | '\'' | '!' | '?'
            )
        });
        let prefix_len = word.find(trimmed).unwrap_or(0);
        let prefix = &word[..prefix_len];
        let suffix = &word[prefix_len + trimmed.len()..];
        let replaced = if is_email_token(trimmed) {
            "[email]"
        } else if is_vin_token(trimmed) {
            "[VIN]"
        } else if is_plate_token(trimmed) {
            "[госномер]"
        } else {
            trimmed
        };
        out.push_str(prefix);
        out.push_str(replaced);
        out.push_str(suffix);
        out.push_str(ws);
    }
    out
}

pub fn sanitize_history_for_expert(payload: &Value) -> Value {
    let mut out = payload.clone();
    if let Some(obj) = out.as_object_mut() {
        obj.remove("vinMasked");
        obj.remove("vinHash");
        if let Some(events) = obj.get_mut("events").and_then(Value::as_array_mut) {
            for ev in events {
                if let Some(ev_obj) = ev.as_object_mut() {
                    ev_obj.remove("cost");
                    if let Some(desc) = ev_obj.get("description").and_then(Value::as_str) {
                        ev_obj.insert("description".into(), json!(scrub_pii(desc)));
                    }
                    if let Some(photos) = ev_obj.get_mut("photos").and_then(Value::as_array_mut) {
                        for ph in photos {
                            if let Some(ph_obj) = ph.as_object_mut()
                                && let Some(cap) = ph_obj.get("caption").and_then(Value::as_str)
                            {
                                ph_obj.insert("caption".into(), json!(scrub_pii(cap)));
                            }
                        }
                    }
                }
            }
        }
    }
    out
}

#[derive(Deserialize)]
struct HistoryVinInput {
    vin: String,
}

async fn history_upload_attachment(req: Request, form: Form) -> Result<Form, Error> {
    let mut multipart = Multipart::from_request(req, &())
        .await
        .map_err(|_| FORMAT)?;
    let Some(field) = multipart.next_field().await.map_err(multipart_error)? else {
        return Err(BAD);
    };
    if field.name() != Some("file") {
        return Err(BAD);
    }
    let mime = field.content_type().map(str::to_owned);
    let bytes = field.bytes().await.map_err(multipart_error)?;
    if bytes.is_empty() {
        return Err(BAD);
    }
    if bytes.len() > 5 * 1024 * 1024 {
        return Err(LARGE);
    }
    if multipart
        .next_field()
        .await
        .map_err(multipart_error)?
        .is_some()
    {
        return Err(BAD);
    }
    let (name, kind) = file_type(&bytes)?;
    if mime
        .as_deref()
        .is_some_and(|m| m != kind && m != "application/octet-stream")
    {
        return Err(FORMAT);
    }
    let part = Part::bytes(bytes.to_vec())
        .file_name(name)
        .mime_str(kind)
        .map_err(|_| FORMAT)?;
    Ok(form.part("file", part))
}

pub async fn add_history(
    State(s): State<App>,
    u: User,
    Path(id): Path<String>,
    req: Request,
) -> Reply {
    u.driver()?;
    let row = u.case(&s, &id).await?;
    if row.get::<_, &str>("state") != "DRAFT" {
        return Err(CONFLICT);
    }
    let language: String = row.get("language");
    let ct = req
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_ascii_lowercase();

    let upstream_req = if ct.starts_with("application/json") {
        let bytes = axum::body::to_bytes(req.into_body(), 16 * 1024)
            .await
            .map_err(|_| BAD)?;
        let input: HistoryVinInput = serde_json::from_slice(&bytes).map_err(|_| BAD)?;
        let vin = validate_vin(&input.vin).ok_or(INVALID_VIN)?;
        s.http
            .post(format!("{}/internal/v1/history", s.history))
            .json(&json!({
                "caseId": id,
                "vin": vin,
                "language": language
            }))
    } else if ct.starts_with("multipart/form-data") {
        let meta = json!({ "caseId": id, "language": language });
        let form =
            history_upload_attachment(req, Form::new().text("payload", meta.to_string())).await?;
        s.http
            .post(format!("{}/internal/v1/history", s.history))
            .multipart(form)
    } else {
        return Err(FORMAT);
    };

    let res = upstream_req.send().await.map_err(|_| HISTORY_UNAVAILABLE)?;
    let status = res.status().as_u16();
    if status == 429 {
        return Err(HISTORY_RATE_LIMIT);
    }
    if status == 400 {
        return Err(INVALID_VIN);
    }
    if status != 200 {
        eprintln!("HISTORY_UPSTREAM_HTTP_{status}");
        return Err(HISTORY_UNAVAILABLE);
    }
    let mut val: Value = res.json().await.map_err(|_| HISTORY_UNAVAILABLE)?;
    let obj = val.as_object_mut().ok_or(HISTORY_UNAVAILABLE)?;
    let vin_hash = obj
        .remove("vinHash")
        .and_then(|v| v.as_str().map(str::to_owned));
    let case_ok = obj.get("caseId").and_then(Value::as_str) == Some(id.as_str());
    let history_id = obj
        .get("historyId")
        .and_then(Value::as_str)
        .filter(|v| valid(v))
        .map(str::to_owned)
        .ok_or(HISTORY_UNAVAILABLE)?;
    let vin_masked = obj
        .get("vinMasked")
        .and_then(Value::as_str)
        .filter(|v| !v.contains('\0'))
        .map(str::to_owned)
        .ok_or(HISTORY_UNAVAILABLE)?;
    let origin = obj
        .get("origin")
        .and_then(Value::as_str)
        .filter(|o| matches!(*o, "LOOKUP" | "UPLOAD"))
        .map(str::to_owned)
        .ok_or(HISTORY_UNAVAILABLE)?;
    let hist_status = obj
        .get("status")
        .and_then(Value::as_str)
        .filter(|st| matches!(*st, "FOUND" | "PARTIAL" | "NOT_FOUND" | "UNAVAILABLE"))
        .map(str::to_owned)
        .ok_or(HISTORY_UNAVAILABLE)?;
    if !case_ok
        || !obj.get("sources").is_some_and(Value::is_array)
        || !obj.get("events").is_some_and(Value::is_array)
    {
        return Err(HISTORY_UNAVAILABLE);
    }

    let mut photo_ids: Vec<String> = Vec::new();
    if let Some(events) = obj.get("events").and_then(Value::as_array) {
        for ev in events {
            if let Some(photos) = ev.get("photos").and_then(Value::as_array) {
                for ph in photos {
                    if let Some(pid) = ph.get("photoId").and_then(Value::as_str)
                        && !pid.is_empty()
                        && pid.len() <= 128
                        && pid
                            .bytes()
                            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.'))
                        && !pid.contains("..")
                        && !photo_ids.iter().any(|x| x == pid)
                    {
                        photo_ids.push(pid.to_owned());
                    }
                }
            }
        }
    }

    let saved = s
        .db
        .query_opt(
            "WITH case_ok AS (
                SELECT id FROM cases WHERE id=$1 AND state='DRAFT'
            ),
            upsert_hist AS (
                INSERT INTO vehicle_histories(case_id, history_id, vin_hash, vin_masked, origin, status, payload, share_with_expert, created_at)
                SELECT id, $2, $3, $4, $5, $6, $7, false, now() FROM case_ok
                ON CONFLICT (case_id) DO UPDATE SET
                    history_id = EXCLUDED.history_id,
                    vin_hash = EXCLUDED.vin_hash,
                    vin_masked = EXCLUDED.vin_masked,
                    origin = EXCLUDED.origin,
                    status = EXCLUDED.status,
                    payload = EXCLUDED.payload,
                    share_with_expert = false,
                    created_at = now()
                RETURNING case_id
            ),
            del_photos AS (
                DELETE FROM history_photos WHERE case_id IN (SELECT case_id FROM upsert_hist)
            ),
            ins_photos AS (
                INSERT INTO history_photos(case_id, photo_id, storage_key)
                SELECT uh.case_id, p, p
                FROM upsert_hist uh, unnest($8::text[]) AS p
                ON CONFLICT (case_id, photo_id) DO UPDATE SET storage_key = EXCLUDED.storage_key
            )
            SELECT case_id FROM upsert_hist",
            &[
                &id,
                &history_id,
                &vin_hash,
                &vin_masked,
                &origin,
                &hist_status,
                &val,
                &photo_ids,
            ],
        )
        .await?;
    if saved.is_none() {
        return Err(CONFLICT);
    }
    Ok(Json(val))
}

pub async fn get_history(State(s): State<App>, u: User, Path(id): Path<String>) -> Reply {
    u.driver()?;
    let row = u.case(&s, &id).await?;
    let payload = row
        .try_get::<_, Option<Value>>("history_payload")
        .ok()
        .flatten()
        .ok_or(MISSING)?;
    Ok(Json(payload))
}

pub async fn delete_history(
    State(s): State<App>,
    u: User,
    Path(id): Path<String>,
) -> Result<StatusCode, Error> {
    u.driver()?;
    let row = u.case(&s, &id).await?;
    if row.get::<_, &str>("state") != "DRAFT" {
        return Err(CONFLICT);
    }
    s.db.execute("DELETE FROM vehicle_histories WHERE case_id=$1", &[&id])
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn history_photo(
    State(s): State<App>,
    u: User,
    Path((id, photo_id)): Path<(String, String)>,
) -> Result<Response, Error> {
    let row = u.case(&s, &id).await?;
    if u.expert() && !row.try_get::<_, bool>("share_with_expert").unwrap_or(false) {
        return Err(FORBIDDEN);
    }
    let photo_row =
        s.db.query_opt(
            "SELECT storage_key FROM history_photos WHERE case_id=$1 AND photo_id=$2",
            &[&id, &photo_id],
        )
        .await?
        .ok_or(MISSING)?;
    let storage_key: String = photo_row.get("storage_key");
    if storage_key.is_empty()
        || storage_key.contains("..")
        || !storage_key
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.'))
    {
        return Err(MISSING);
    }
    let res = s
        .http
        .get(format!(
            "{}/internal/v1/history/photos/{storage_key}",
            s.history
        ))
        .send()
        .await
        .map_err(|_| HISTORY_UNAVAILABLE)?;
    if res.status() == 404 {
        return Err(MISSING);
    }
    if res.status() != 200 {
        return Err(HISTORY_UNAVAILABLE);
    }
    let ct = res
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .filter(|v| v.starts_with("image/"))
        .unwrap_or("image/svg+xml")
        .to_owned();
    let bytes = res.bytes().await.map_err(|_| HISTORY_UNAVAILABLE)?;
    Ok((
        StatusCode::OK,
        [
            (header::CONTENT_TYPE, ct),
            (header::CACHE_CONTROL, "private, max-age=300".to_owned()),
        ],
        bytes,
    )
        .into_response())
}

pub async fn upload_review_attachment(
    State(s): State<App>,
    u: User,
    Path(id): Path<String>,
    req: Request,
) -> Reply {
    if !u.expert() {
        return Err(FORBIDDEN);
    }
    u.case(&s, &id).await?;
    let mut multipart = Multipart::from_request(req, &())
        .await
        .map_err(|_| FORMAT)?;
    let Some(field) = multipart.next_field().await.map_err(multipart_error)? else {
        return Err(BAD);
    };
    if field.name() != Some("file") {
        return Err(BAD);
    }
    let raw_name = field.file_name().map(str::to_owned);
    let mime = field.content_type().map(str::to_owned);
    let bytes = field.bytes().await.map_err(multipart_error)?;
    if bytes.is_empty() {
        return Err(BAD);
    }
    if bytes.len() > 5 * 1024 * 1024 {
        return Err(LARGE);
    }
    if multipart
        .next_field()
        .await
        .map_err(multipart_error)?
        .is_some()
    {
        return Err(BAD);
    }
    let (fallback_name, kind) = file_type(&bytes)?;
    if mime
        .as_deref()
        .is_some_and(|m| m != kind && m != "application/octet-stream")
    {
        return Err(FORMAT);
    }
    let safe_name: String = raw_name
        .as_deref()
        .map(|n| {
            n.chars()
                .filter(|c| c.is_alphanumeric() || matches!(c, '.' | '-' | '_' | ' '))
                .take(120)
                .collect::<String>()
                .trim()
                .to_owned()
        })
        .filter(|n| !n.is_empty())
        .unwrap_or_else(|| fallback_name.replace("estimate", "expert-photo"));
    let data_vec = bytes.to_vec();
    let size = data_vec.len();
    let updated =
        s.db.execute(
            "UPDATE reviews SET attachment_name=$2, attachment_mime=$3, attachment_data=$4
             WHERE case_id=$1 AND expert_id=$5",
            &[&id, &safe_name, &kind, &data_vec, &u.0],
        )
        .await?;
    if updated == 0 {
        return Err(CONFLICT);
    }
    Ok(Json(json!({
        "name": safe_name,
        "mime": kind,
        "size": size
    })))
}

pub async fn get_review_attachment(
    State(s): State<App>,
    u: User,
    Path(id): Path<String>,
) -> Result<Response, Error> {
    let case_row = u.case(&s, &id).await?;
    if !u.expert() && case_row.get::<_, &str>("state") != "UNLOCKED" {
        return Err(FORBIDDEN);
    }
    let row =
        s.db.query_opt(
            "SELECT attachment_name, attachment_mime, attachment_data
             FROM reviews
             WHERE case_id=$1 AND attachment_data IS NOT NULL",
            &[&id],
        )
        .await?
        .ok_or(MISSING)?;
    let name: String = row.get("attachment_name");
    let mime: String = row.get("attachment_mime");
    let data: Vec<u8> = row.get("attachment_data");
    let ascii_name: String = name
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
        .take(80)
        .collect();
    let disp_name = if ascii_name.is_empty() {
        "attachment".to_owned()
    } else {
        ascii_name
    };
    Ok((
        StatusCode::OK,
        [
            (header::CONTENT_TYPE, mime),
            (header::CACHE_CONTROL, "private, max-age=300".to_owned()),
            (
                header::CONTENT_DISPOSITION,
                format!("inline; filename=\"{disp_name}\""),
            ),
        ],
        data,
    )
        .into_response())
}

#[derive(Deserialize, Serialize)]
struct SupportTurn {
    role: String,
    text: String,
}

#[derive(Deserialize)]
pub struct SupportInput {
    message: String,
    #[serde(default)]
    language: String,
    #[serde(default)]
    role: String,
    #[serde(default)]
    screen: String,
    #[serde(default)]
    history: Vec<SupportTurn>,
}

pub async fn support_chat(State(s): State<App>, input: Input<SupportInput>) -> Reply {
    let Json(req) = input.map_err(json_error)?;
    if !valid(&req.message) || req.message.len() > 2000 {
        return Err(BAD);
    }
    let language = match req.language.as_str() {
        "kk" | "en" | "ru" => req.language,
        _ => "ru".to_owned(),
    };
    let role = if req.role == "expert" {
        "expert"
    } else {
        "owner"
    };
    let trimmed_history: Vec<&SupportTurn> = req.history.iter().rev().take(6).rev().collect();
    let out: Value = send(
        s.http
            .post(format!("{}/internal/v1/support", s.ai))
            .json(&json!({
                "message": req.message.trim(),
                "language": language,
                "role": role,
                "screen": req.screen,
                "history": trimmed_history,
            })),
    )
    .await?;
    Ok(Json(out))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_valid_utc() {
        assert!(utc("2026-12-19T07:00:00.123Z"));
        assert!(utc("2026-12-19T07:00:00+00:00"));
        for invalid in [
            "badZ",
            "2026-02-30T07:00:00Z",
            "2026-12-19T07:00:00+05:00",
            "2026-12-19",
        ] {
            assert!(!utc(invalid))
        }
    }
    #[test]
    fn required_nullable_price() {
        let item = json!({"name":"Ремонт","source":"Смета"});
        assert!(serde_json::from_value::<Item>(item.clone()).is_err());
        let mut priced = item;
        priced["amountKzt"] = Value::Null;
        assert!(serde_json::from_value::<Item>(priced).is_ok());
    }
    #[test]
    fn vin_validation_and_check_digit() {
        assert_eq!(
            validate_vin("kmhxx-000000000101"),
            Some("KMHXX000000000101".into())
        );
        assert_eq!(
            validate_vin("1FA6P8CF9H5000202"),
            Some("1FA6P8CF9H5000202".into())
        );
        // Invalid North American check digit (should be 9, not 5)
        assert_eq!(validate_vin("1FA6P8CF5H5000202"), None);
        // Disallowed letters I, O, Q and wrong length
        assert_eq!(validate_vin("KMHXX00000000010I"), None);
        assert_eq!(validate_vin("KMHXX00000000010O"), None);
        assert_eq!(validate_vin("KMHXX00000000010Q"), None);
        assert_eq!(validate_vin("SHORT123"), None);
    }
    #[test]
    fn expert_history_sanitization_strips_vin_cost_and_pii() {
        let raw = json!({
            "historyId": "h-1",
            "caseId": "c-1",
            "vinMasked": "KMH***********101",
            "vinHash": "deadbeef",
            "origin": "LOOKUP",
            "status": "FOUND",
            "sources": [],
            "events": [{
                "eventId": "ev-1",
                "type": "ACCIDENT",
                "cost": { "amount": "4200000", "currency": "KRW" },
                "description": "ДТП по авто 123ABC02, VIN KMHXX000000000101, тел +7 701 555-44-33, owner@example.kz, пробег 62400 км",
                "photos": [{ "photoId": "p1", "caption": "Фото 123ABC02" }]
            }]
        });
        let safe = sanitize_history_for_expert(&raw);
        assert!(safe.get("vinMasked").is_none());
        assert!(safe.get("vinHash").is_none());
        let ev = &safe["events"][0];
        assert!(ev.get("cost").is_none());
        let desc = ev["description"].as_str().unwrap();
        assert!(!desc.contains("123ABC02"));
        assert!(!desc.contains("KMHXX000000000101"));
        assert!(!desc.contains("555-44-33"));
        assert!(!desc.contains("owner@example.kz"));
        assert!(desc.contains("62400"));
        assert!(
            !ev["photos"][0]["caption"]
                .as_str()
                .unwrap()
                .contains("123ABC02")
        );
    }
}
