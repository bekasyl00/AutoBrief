mod integrations;
use axum::{
    Json, Router,
    extract::{DefaultBodyLimit, FromRequestParts, Path, State, rejection::JsonRejection},
    http::{HeaderValue, Method, StatusCode, header},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use integrations::{
    add_history, analyze, create_invoice, delete_history, get_history, get_review_attachment,
    history_photo, poll, sanitize_history_for_expert, support_chat, upload_review_attachment,
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{env, sync::Arc, time::Duration};
use tokio::net::TcpListener;
use tokio_postgres::{Client, NoTls, Row};
use tower_http::cors::CorsLayer;

struct Server {
    db: Client,
    http: reqwest::Client,
    ai: String,
    payments: String,
    history: String,
    network: String,
    min: u32,
    demo: bool,
}
type App = Arc<Server>;
type Reply = Result<Json<Value>, Error>;
type Input<T> = Result<Json<T>, JsonRejection>;
#[derive(Debug)]
struct Error(u16, &'static str, &'static str);
const BAD: Error = Error(400, "INVALID_REQUEST", "Проверьте данные");
const MISSING: Error = Error(404, "NOT_FOUND", "Ресурс не найден");
const CONFLICT: Error = Error(409, "INVALID_STATE", "Недопустимое состояние");
const FORBIDDEN: Error = Error(403, "FORBIDDEN", "Недостаточно прав");
const EXTERNAL: Error = Error(
    502,
    "UPSTREAM_UNAVAILABLE",
    "Ошибка внешнего сервиса, повторите запрос",
);
impl IntoResponse for Error {
    fn into_response(self) -> Response {
        (
            StatusCode::from_u16(self.0).unwrap(),
            Json(json!({"code":self.1,"message":self.2})),
        )
            .into_response()
    }
}
impl From<tokio_postgres::Error> for Error {
    fn from(error: tokio_postgres::Error) -> Self {
        if error.code() == Some(&tokio_postgres::error::SqlState::UNIQUE_VIOLATION) {
            return EXTERNAL;
        }
        eprintln!("Database error {:?}", error.code());
        Error(500, "DATABASE_ERROR", "Ошибка базы данных")
    }
}

#[derive(Clone, Copy)]
struct User(&'static str);
impl FromRequestParts<App> for User {
    type Rejection = Error;
    async fn from_request_parts(
        parts: &mut axum::http::request::Parts,
        server: &App,
    ) -> Result<Self, Error> {
        if !server.demo {
            return Err(Error(401, "UNAUTHORIZED", "Демо-доступ выключен"));
        }
        match parts
            .headers
            .get("authorization")
            .and_then(|h| h.to_str().ok())
        {
            Some("Bearer demo-owner") => Ok(Self("demo-owner")),
            Some("Bearer demo-owner-2") => Ok(Self("demo-owner-2")),
            Some("Bearer demo-expert") => Ok(Self("demo-expert")),
            _ => Err(Error(401, "UNAUTHORIZED", "Требуется демо-токен")),
        }
    }
}
impl User {
    fn expert(self) -> bool {
        self.0 == "demo-expert"
    }
    fn driver(self) -> Result<(), Error> {
        if self.expert() {
            Err(FORBIDDEN)
        } else {
            Ok(())
        }
    }
    async fn case(self, s: &Server, id: &str) -> Result<Row, Error> {
        s.db.query_opt(
            "SELECT c.*, vh.payload AS history_payload, COALESCE(vh.share_with_expert, false) AS share_with_expert
             FROM cases c
             LEFT JOIN vehicle_histories vh ON vh.case_id = c.id
             WHERE c.id=$1 AND (c.owner_id=$2 OR c.expert_id=$2)",
            &[&id, &self.0],
        )
        .await?
        .ok_or(MISSING)
    }
}

fn view(row: &Row, u: User) -> Value {
    let mut v = json!({
        "caseId": row.get::<_, String>("id"),
        "language": row.get::<_, String>("language"),
        "vehicle": row.get::<_, Value>("vehicle"),
        "state": row.get::<_, String>("state"),
        "approvedSummary": row.get::<_, Option<String>>("approved")
    });
    let history_payload = row
        .try_get::<_, Option<Value>>("history_payload")
        .ok()
        .flatten();
    if !u.expert() {
        v["description"] = json!(row.get::<_, String>("description"));
        v["analysis"] = row.get::<_, Option<Value>>("analysis").unwrap_or_default();
        v["history"] = history_payload.unwrap_or(Value::Null);
    } else {
        let share = row.try_get::<_, bool>("share_with_expert").unwrap_or(false);
        v["sharedHistory"] = if share {
            history_payload
                .map(|h| sanitize_history_for_expert(&h))
                .unwrap_or(Value::Null)
        } else {
            Value::Null
        };
    }
    v
}

fn valid(t: &str) -> bool {
    !t.trim().is_empty() && !t.contains('\0') && t.len() <= 32768
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Vehicle {
    make: String,
    model: String,
    year: u16,
}

#[derive(Deserialize)]
struct NewCase {
    language: String,
    vehicle: Vehicle,
    description: String,
}

async fn create(
    State(s): State<App>,
    u: User,
    input: Input<NewCase>,
) -> Result<(StatusCode, Json<Value>), Error> {
    u.driver()?;
    let Json(c) = input.map_err(json_error)?;
    if !matches!(c.language.as_str(), "ru" | "kk")
        || !valid(&c.description)
        || !valid(&c.vehicle.make)
        || !valid(&c.vehicle.model)
        || !(1886..=2100).contains(&c.vehicle.year)
    {
        return Err(BAD);
    }
    let r = s.db.query_one(
        "INSERT INTO cases(owner_id,language,vehicle,description) VALUES($1,$2,$3,$4) RETURNING *",
        &[&u.0, &c.language, &json!(c.vehicle), &c.description],
    ).await?;
    Ok((StatusCode::CREATED, Json(view(&r, u))))
}

async fn list(State(s): State<App>, u: User) -> Reply {
    let rows = s
        .db
        .query(
            "SELECT c.*, vh.payload AS history_payload, COALESCE(vh.share_with_expert, false) AS share_with_expert
             FROM cases c
             LEFT JOIN vehicle_histories vh ON vh.case_id = c.id
             WHERE c.owner_id=$1 OR c.expert_id=$1
             ORDER BY c.created_at DESC",
            &[&u.0],
        )
        .await?;
    Ok(Json(
        json!({"items":rows.iter().map(|r|view(r,u)).collect::<Vec<_>>()}),
    ))
}

async fn detail(State(s): State<App>, u: User, Path(id): Path<String>) -> Reply {
    Ok(Json(view(&u.case(&s, &id).await?, u)))
}

#[derive(Deserialize)]
struct Approval {
    #[serde(rename = "approvedSummary")]
    text: String,
    #[serde(default, rename = "shareHistory")]
    share_history: bool,
}

async fn submit(
    State(s): State<App>,
    u: User,
    Path(id): Path<String>,
    input: Input<Approval>,
) -> Reply {
    u.driver()?;
    u.case(&s, &id).await?;
    let Json(a) = input.map_err(json_error)?;
    if !valid(&a.text) {
        return Err(BAD);
    }
    let r = s
        .db
        .query_opt(
            "WITH updated_case AS (
                UPDATE cases SET approved=$2, expert_id='demo-expert', state='SUBMITTED'
                WHERE id=$1 AND state='DRAFT'
                RETURNING *
            ),
            updated_hist AS (
                UPDATE vehicle_histories vh
                SET share_with_expert=$3
                FROM updated_case uc
                WHERE vh.case_id = uc.id
                RETURNING vh.case_id, vh.payload, vh.share_with_expert
            )
            SELECT uc.*, uh.payload AS history_payload, COALESCE(uh.share_with_expert, false) AS share_with_expert
            FROM updated_case uc
            LEFT JOIN updated_hist uh ON uh.case_id = uc.id",
            &[&id, &a.text, &a.share_history],
        )
        .await?
        .ok_or(CONFLICT)?;
    Ok(Json(view(&r, u)))
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct Review {
    preview: String,
    body: String,
    price_zat: String,
}

fn json_error(error: JsonRejection) -> Error {
    if error.status() == StatusCode::UNSUPPORTED_MEDIA_TYPE {
        Error(415, "UNSUPPORTED_MEDIA_TYPE", "Требуется application/json")
    } else {
        BAD
    }
}

async fn read_review(State(s): State<App>, u: User, Path(id): Path<String>) -> Reply {
    let row =
        s.db.query_opt(
            "SELECT jsonb_build_object(
                'reviewId', r.id,
                'caseId', c.id,
                'priceZat', r.price_zat::text,
                'preview', r.preview,
                'body', CASE WHEN c.state='UNLOCKED' OR r.expert_id=$2 THEN r.body END,
                'hasAttachment', (r.attachment_data IS NOT NULL),
                'attachmentName', r.attachment_name,
                'attachmentMime', r.attachment_mime
            )
            FROM cases c JOIN reviews r ON r.case_id=c.id
            WHERE c.id=$1 AND (c.owner_id=$2 OR (c.expert_id=$2 AND r.expert_id=$2))",
            &[&id, &u.0],
        )
        .await?
        .ok_or(MISSING)?;
    Ok(Json(row.get(0)))
}

async fn review(
    State(s): State<App>,
    u: User,
    Path(id): Path<String>,
    input: Input<Review>,
) -> Result<(StatusCode, Json<Value>), Error> {
    if !u.expert() {
        return Err(FORBIDDEN);
    }
    u.case(&s, &id).await?;
    let Json(r) = input.map_err(json_error)?;
    if !valid(&r.preview)
        || !valid(&r.body)
        || !matches!(r.price_zat.parse::<u64>(),Ok(n) if n>0&&n.to_string()==r.price_zat)
    {
        return Err(BAD);
    }
    let row =
        s.db.query_opt(
            "WITH submitted AS (
   UPDATE cases SET state='REVIEW_READY'
   WHERE id=$1 AND expert_id=$2 AND state='SUBMITTED' RETURNING id
 )
 INSERT INTO reviews(case_id,expert_id,preview,body,price_zat)
 SELECT id,$2,$3,$4,$5::text::numeric FROM submitted RETURNING id",
            &[&id, &u.0, &r.preview, &r.body, &r.price_zat],
        )
        .await?
        .ok_or(CONFLICT)?;
    let mut result = json!(r);
    result["reviewId"] = json!(row.get::<_, String>(0));
    result["caseId"] = json!(id);
    Ok((StatusCode::CREATED, Json(result)))
}

fn health() -> Router {
    let handler = get(async || Json(json!({"status":"ok"})));
    Router::new()
        .route("/health", handler.clone())
        .route("/api/v1/health", handler)
}

fn app(s: App) -> Router {
    let routes = Router::new()
        .route("/cases", post(create).get(list))
        .route("/cases/{id}", get(detail))
        .route("/cases/{id}/submit", post(submit))
        .route(
            "/cases/{id}/analysis",
            post(analyze).layer(DefaultBodyLimit::max(6 * 1024 * 1024)),
        )
        .route(
            "/cases/{id}/history",
            post(add_history)
                .layer(DefaultBodyLimit::max(6 * 1024 * 1024))
                .get(get_history)
                .delete(delete_history),
        )
        .route("/cases/{id}/history/photos/{photo_id}", get(history_photo))
        .route("/cases/{id}/review", post(review).get(read_review))
        .route(
            "/cases/{id}/review/attachment",
            post(upload_review_attachment)
                .layer(DefaultBodyLimit::max(6 * 1024 * 1024))
                .get(get_review_attachment),
        )
        .route("/cases/{id}/invoice", post(create_invoice).get(poll))
        .route("/support/chat", post(support_chat))
        .with_state(s);
    health().nest("/api/v1", routes).fallback(async || MISSING)
}

fn config(name: &str, default: &str) -> String {
    env::var(name).unwrap_or_else(|_| default.into())
}
#[tokio::main(flavor = "current_thread")]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let origins = config(
        "FRONTEND_ORIGINS",
        "http://localhost:3000,http://localhost:5173,http://127.0.0.1:3000,http://127.0.0.1:5173",
    );
    let mut allowed = Vec::new();
    for origin in origins.split(',').map(str::trim).filter(|o| !o.is_empty()) {
        let url = reqwest::Url::parse(origin)?;
        if !matches!(url.scheme(), "http" | "https") || url.origin().ascii_serialization() != origin
        {
            return Err("Invalid FRONTEND_ORIGINS entry".into());
        }
        allowed.push(HeaderValue::from_str(origin)?);
    }
    let cors = CorsLayer::new()
        .allow_origin(allowed)
        .allow_methods([Method::GET, Method::POST, Method::DELETE])
        .allow_headers([header::AUTHORIZATION, header::CONTENT_TYPE]);
    let demo = config("DEMO_MODE", "false") == "true";
    let network = config("PAYMENT_NETWORK", "mock");
    let min = config("MIN_CONFIRMATIONS", "1").parse()?;
    if !matches!(network.as_str(), "mock" | "testnet") || min == 0 {
        return Err("Invalid payment settings".into());
    }
    let (mut db, connection) = tokio_postgres::connect(&env::var("DATABASE_URL")?, NoTls).await?;
    tokio::spawn(async move {
        if connection.await.is_err() {
            eprintln!("Database disconnected");
            std::process::exit(1)
        }
    });
    let tx = db.transaction().await?;
    tx.batch_execute(
        "SELECT pg_advisory_xact_lock(88317720);
        CREATE TABLE IF NOT EXISTS autobrief_migrations(version integer PRIMARY KEY);",
    )
    .await?;
    for (version, sql) in [
        (1_i32, include_str!("../migrations/001.sql")),
        (2, include_str!("../migrations/002.sql")),
        (3, include_str!("../migrations/003.sql")),
        (4, include_str!("../migrations/004.sql")),
    ] {
        if tx
            .execute(
                "INSERT INTO autobrief_migrations VALUES($1) ON CONFLICT DO NOTHING",
                &[&version],
            )
            .await?
            == 1
        {
            tx.batch_execute(sql).await?;
        }
    }
    tx.commit().await?;
    let s = Arc::new(Server {
        db,
        demo,
        http: reqwest::Client::builder()
            .timeout(Duration::from_secs(
                config("UPSTREAM_TIMEOUT_SECONDS", "15").parse()?,
            ))
            .redirect(reqwest::redirect::Policy::none())
            .build()?,
        ai: config("AI_BASE_URL", "http://127.0.0.1:8001"),
        payments: config("PAYMENTS_BASE_URL", "http://127.0.0.1:8002"),
        history: config("HISTORY_URL", "http://127.0.0.1:8003"),
        network,
        min,
    });
    let listener = TcpListener::bind(config("BIND", "127.0.0.1:8080")).await?;
    println!(
        "AutoBrief demo http://{} ({})",
        listener.local_addr()?,
        s.network
    );
    axum::serve(listener, app(s).layer(cors)).await?;
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    use axum::{
        body::{Body, to_bytes},
        http::Request,
    };
    use tower::ServiceExt;
    #[tokio::test]
    async fn health_is_json() {
        for path in ["/health", "/api/v1/health"] {
            let res = health()
                .oneshot(Request::get(path).body(Body::empty()).unwrap())
                .await
                .unwrap();
            assert_eq!(res.status(), 200);
            assert_eq!(res.headers()["content-type"], "application/json");
            assert_eq!(
                &to_bytes(res.into_body(), 128).await.unwrap()[..],
                br#"{"status":"ok"}"#
            );
        }
    }
}
