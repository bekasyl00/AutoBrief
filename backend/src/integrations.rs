use super::*;
use axum::extract::{FromRequest, Multipart, Request};
use reqwest::multipart::{Form, Part};

const LARGE: Error = Error(413, "FILE_TOO_LARGE", "Максимум 5 МиБ");
const FORMAT: Error = Error(
    415,
    "UNSUPPORTED_MEDIA_TYPE",
    "Поддерживаются PDF, PNG и JPEG",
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
struct Analysis {
    case_id: String,
    summary: String,
    estimate_items: Vec<Item>,
    missing: Vec<String>,
    questions: Vec<String>,
    warnings: Vec<String>,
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
    let payload = json!({
        "caseId": id,
        "description": row.get::<_, String>("description"),
        "language": row.get::<_, String>("language"),
        "vehicle": row.get::<_, Value>("vehicle")
    });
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
}
