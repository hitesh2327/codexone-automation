"""SQLAlchemy models. Change the schema here, then create an Alembic revision:

    cd api && alembic revision --autogenerate -m "<what changed>"
"""
from __future__ import annotations

from datetime import date, datetime, timezone

from sqlalchemy import JSON, BigInteger, Boolean, Date, DateTime, Float, ForeignKey, Index, Integer, LargeBinary, String, Text, UniqueConstraint, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

# JSONB on Postgres (indexable, compact); plain JSON elsewhere (e.g. SQLite in tests).
JSONType = JSON().with_variant(JSONB(), "postgresql")


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Base(DeclarativeBase):
    pass


class Post(Base):
    """One publishable item (a carousel or a reel) moving through the approval flow.

    Mirrors src.queue_store.Item; status flow is documented there.
    """
    __tablename__ = "posts"

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    kind: Mapped[str] = mapped_column(String(16), index=True)            # carousel | reel
    date: Mapped[date] = mapped_column(Date, index=True)
    topic: Mapped[str] = mapped_column(Text)
    category: Mapped[str] = mapped_column(String(64), index=True)
    source_url: Mapped[str] = mapped_column(Text, default="")
    angle: Mapped[str] = mapped_column(Text, default="")
    post_dir: Mapped[str] = mapped_column(Text)
    caption: Mapped[str] = mapped_column(Text)
    media: Mapped[dict] = mapped_column(JSONType, default=dict)
    status: Mapped[str] = mapped_column(String(16), index=True, default="pending")
    publish_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    voice: Mapped[str] = mapped_column(String(64), default="")
    language: Mapped[str] = mapped_column(String(2), default="en", server_default="en")  # en | hi (Hinglish narration)
    version: Mapped[int] = mapped_column(Integer, default=1)
    feedback: Mapped[str] = mapped_column(Text, default="")
    tg_message_ids: Mapped[list] = mapped_column(JSONType, default=list)
    tg_control_id: Mapped[int | None] = mapped_column(BigInteger)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    ig_media_id: Mapped[str | None] = mapped_column(String(64))
    error: Mapped[str | None] = mapped_column(Text)
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    platforms: Mapped[dict] = mapped_column(JSONType, default=dict)     # {"ig"|"yt": {status, id, url, ...}}
    # A topic's carousel + reel (and their regenerated versions) share one group: "<date>/<slug>".
    group_id: Mapped[str] = mapped_column(String(120), index=True, default="")
    # Where this item should go: reel -> ["ig", "yt"], carousel -> ["ig"]. Null = the kind's default.
    targets: Mapped[list | None] = mapped_column(JSONType)
    yt_title: Mapped[str | None] = mapped_column(Text)          # overrides the title built from the caption
    yt_description: Mapped[str | None] = mapped_column(Text)    # overrides the built description
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True, default=1, server_default="1")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class PostedTopic(Base):
    """Publishing history (was data/posted.json): topic dedupe + per-platform outcome."""
    __tablename__ = "posted_topics"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    item_id: Mapped[str | None] = mapped_column(String(40), unique=True)  # posts.id; null for legacy rows
    title: Mapped[str] = mapped_column(Text)
    url: Mapped[str] = mapped_column(Text, default="")
    category: Mapped[str | None] = mapped_column(String(64), index=True)
    kind: Mapped[str | None] = mapped_column(String(16))
    date: Mapped[date | None] = mapped_column(Date)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    ig_media_id: Mapped[str | None] = mapped_column(String(64))
    platforms: Mapped[dict] = mapped_column(JSONType, default=dict)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Setting(Base):
    """Key -> JSON value. Keys: "brand" (was brand/config.yaml), "tg_offset", ..."""
    __tablename__ = "settings"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    value: Mapped[dict | list | int | str | None] = mapped_column(JSONType)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class User(Base):
    """Dashboard login. Password users have username + password_hash; Google users have email."""
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    username: Mapped[str | None] = mapped_column(String(64), unique=True)
    email: Mapped[str | None] = mapped_column(String(254), unique=True)
    password_hash: Mapped[str | None] = mapped_column(String(100))
    name: Mapped[str] = mapped_column(String(128), default="")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    # Bumped on logout; tokens carry it, so logging out invalidates every issued session.
    token_version: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    # Profile. Server defaults keep older code (which doesn't know these columns) working.
    job_title: Mapped[str] = mapped_column(String(80), default="", server_default="")
    bio: Mapped[str] = mapped_column(String(280), default="", server_default="")
    phone: Mapped[str] = mapped_column(String(32), default="", server_default="")
    timezone: Mapped[str] = mapped_column(String(64), default="Asia/Kolkata", server_default="Asia/Kolkata")
    # Profile picture: a small (<= 400 KB) JPEG/PNG/WebP kept in the row; the browser crops and resizes it first.
    avatar: Mapped[bytes | None] = mapped_column(LargeBinary)
    avatar_mime: Mapped[str | None] = mapped_column(String(32))
    avatar_updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    password_changed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    email_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Created by Google sign-in: access (including a password set later) lasts only while the email is on
    # ALLOWED_GOOGLE_EMAILS (QA-M-06). The seeded password admin is False.
    via_google: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    # Taste, niche, tone, aesthetic & prompt instructions (QA Task 3)
    taste: Mapped[dict | None] = mapped_column(JSONType, default=dict)
    # Cadence: custom posts per day & slot times (QA Task 4)
    cadence: Mapped[dict | None] = mapped_column(JSONType, default=dict)
    # Subscription status & Stripe customer/subscription (src/billing.py; the current subscription sets the plan)
    subscription_tier: Mapped[str] = mapped_column(String(32), default="free", server_default="free")
    subscription_status: Mapped[str] = mapped_column(String(32), default="active", server_default="active")
    stripe_customer_id: Mapped[str | None] = mapped_column(String(100))
    stripe_subscription_id: Mapped[str | None] = mapped_column(String(100), index=True)
    # End of the period paid for (src/billing.py): the renewal date, or when a cancelled plan ends
    subscription_renews_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Razorpay (src/billing.py): the subscription that sets the plan, and a plan change being paid or scheduled
    razorpay_subscription_id: Mapped[str | None] = mapped_column(String(64), index=True)
    razorpay_pending_subscription_id: Mapped[str | None] = mapped_column(String(64), index=True)
    # Billing details for GST: country (ISO 3166 alpha-2), Indian state (GST state code), GSTIN for businesses
    billing_name: Mapped[str] = mapped_column(String(120), default="", server_default="")
    billing_country: Mapped[str | None] = mapped_column(String(2))
    billing_state: Mapped[str | None] = mapped_column(String(2))
    billing_gstin: Mapped[str | None] = mapped_column(String(15))
    # Config completion gate flag (QA Task 2)
    config_completed: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    role: Mapped[str] = mapped_column(String(16), default="client", server_default="client")


class OtpCode(Base):
    """A one-time 6-digit code emailed to a user (password reset, set a first password, verify a new email).

    Only an HMAC of the code is stored. A code works once, for 10 minutes, and dies after 5 wrong tries.
    """
    __tablename__ = "otp_codes"
    __table_args__ = (Index("ix_otp_codes_user_purpose", "user_id", "purpose"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    purpose: Mapped[str] = mapped_column(String(24))          # reset | set_password | verify_email
    email: Mapped[str] = mapped_column(String(254))           # where the code was sent
    code_hash: Mapped[str] = mapped_column(String(64))
    attempts: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ActivityLog(Base):
    """What happened and who did it (dashboard clicks, Telegram decisions, publishing, sign-ins).

    Written through src.activity.record(); shown on the dashboard's Logs page. Pruned after ~90 days.
    """
    __tablename__ = "activity_log"
    __table_args__ = (Index("ix_activity_log_created_at", "created_at"),
                      Index("ix_activity_log_post_id", "post_id"))

    id: Mapped[int] = mapped_column(BigInteger().with_variant(Integer, "sqlite"), primary_key=True, autoincrement=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    level: Mapped[str] = mapped_column(String(8), default="info", server_default="info")     # info | warning | error
    source: Mapped[str] = mapped_column(String(24), default="system", server_default="system")
    event: Mapped[str] = mapped_column(String(48))
    message: Mapped[str] = mapped_column(Text, default="", server_default="")
    post_id: Mapped[str | None] = mapped_column(String(160))
    actor: Mapped[str | None] = mapped_column(String(254))
    detail: Mapped[dict | None] = mapped_column(JSONType)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True, default=1, server_default="1")


class RateLimitEvent(Base):
    """One counted attempt (failed sign-in, code request, code guess) for api.app.ratelimit, shared by every API
    process / Lambda container (QA-M-05). Rows older than a day are pruned as new ones arrive."""
    __tablename__ = "rate_limit_events"
    __table_args__ = (Index("ix_rate_limit_events_key_at", "key", "at"),
                      Index("ix_rate_limit_events_at", "at"))

    id: Mapped[int] = mapped_column(BigInteger().with_variant(Integer, "sqlite"), primary_key=True, autoincrement=True)
    key: Mapped[str] = mapped_column(String(200))
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class GenerationJob(Base):
    """One generation request (dashboard click or scheduled run) and where it is. See src.generation.

    The partial unique index is the lock: at most one non-terminal job per trigger, so a double click or
    a second tab can't start two dashboard runs. Pruned after ~90 days.
    """
    __tablename__ = "generation_jobs"
    __table_args__ = (
        Index("uq_generation_jobs_one_active", "trigger", "user_id", unique=True,
              postgresql_where=text("status IN ('queued', 'running')"),
              sqlite_where=text("status IN ('queued', 'running')")),
        Index("ix_generation_jobs_created_at", "created_at"),
    )

    id: Mapped[str] = mapped_column(String(16), primary_key=True)          # the request id (also in the run name)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)
    trigger: Mapped[str] = mapped_column(String(16))                       # dashboard | scheduled
    requested_by: Mapped[str | None] = mapped_column(String(254))
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True, default=1, server_default="1")
    idempotency_key: Mapped[str | None] = mapped_column(String(64), unique=True)
    # What was asked for
    slot_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    category: Mapped[str | None] = mapped_column(String(64))
    topic: Mapped[str | None] = mapped_column(Text)
    source_url: Mapped[str | None] = mapped_column(Text)
    force: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    allow_duplicate: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    language: Mapped[str] = mapped_column(String(2), default="en", server_default="en")  # reel narration: en | hi
    # Second item of the post: carousel | image_reel (the cheat sheet as a short video with music)
    post_format: Mapped[str] = mapped_column(String(12), default="carousel", server_default="carousel")
    # Progress: queued | running | succeeded | failed | skipped | cancelled
    status: Mapped[str] = mapped_column(String(12), default="queued")
    phase: Mapped[str | None] = mapped_column(String(20))
    failure_reason: Mapped[str | None] = mapped_column(String(24))
    message: Mapped[str | None] = mapped_column(Text)
    dispatched_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    github_run_id: Mapped[int | None] = mapped_column(BigInteger)
    github_run_url: Mapped[str | None] = mapped_column(Text)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # What came out
    topic_title: Mapped[str | None] = mapped_column(Text)
    topic_category: Mapped[str | None] = mapped_column(String(64))
    post_group_id: Mapped[str | None] = mapped_column(String(120))
    post_ids: Mapped[list | None] = mapped_column(JSONType)


# --------------------------------------------------------------------------- #
# Config store (src/config_store.py): settings entered on the dashboard's Config page.
# Secrets are AES-256-GCM ciphertext under a data key that is itself wrapped by CONFIG_MASTER_KEY
# (which never touches the database). A database dump alone reveals no secret.
# --------------------------------------------------------------------------- #
class ConfigKey(Base):
    """The data-encryption key (DEK), wrapped (encrypted) by the master key. One active row."""
    __tablename__ = "config_keys"

    version: Mapped[int] = mapped_column(Integer, primary_key=True)
    wrapped_dek: Mapped[bytes] = mapped_column(LargeBinary)
    nonce: Mapped[bytes] = mapped_column(LargeBinary)
    kek_id: Mapped[str] = mapped_column(String(16))         # which master key wrapped it (HMAC tag, not the key)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    rewrapped_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ConfigValue(Base):
    """One setting. Secrets: ciphertext + nonce (value_plain is null). Non-secrets: value_plain."""
    __tablename__ = "config_values"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    is_secret: Mapped[bool] = mapped_column(Boolean, default=True)
    ciphertext: Mapped[bytes | None] = mapped_column(LargeBinary)
    nonce: Mapped[bytes | None] = mapped_column(LargeBinary)
    value_plain: Mapped[str | None] = mapped_column(Text)
    dek_version: Mapped[int | None] = mapped_column(Integer)
    version: Mapped[int] = mapped_column(Integer, default=1)               # optimistic concurrency
    fingerprint: Mapped[str | None] = mapped_column(String(16))           # HMAC prefix, never the value
    source: Mapped[str] = mapped_column(String(12), default="ui")          # ui | import | refresh | oauth
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)
    updated_by: Mapped[str | None] = mapped_column(String(254))


class ConfigCheck(Base):
    """One verification result for an integration (what the Config page and readiness read)."""
    __tablename__ = "config_checks"
    __table_args__ = (Index("ix_config_checks_integration_ran_at", "integration", "ran_at"),)

    id: Mapped[int] = mapped_column(BigInteger().with_variant(Integer, "sqlite"), primary_key=True, autoincrement=True)
    integration: Mapped[str] = mapped_column(String(24))
    status: Mapped[str] = mapped_column(String(10))                         # valid | warning | invalid | unknown | not_set
    depth: Mapped[str] = mapped_column(String(8), default="live")           # format | live | deep
    error_class: Mapped[str | None] = mapped_column(String(16))
    code: Mapped[str | None] = mapped_column(String(48))
    message: Mapped[str] = mapped_column(Text, default="")
    result: Mapped[dict] = mapped_column(JSONType, default=dict)            # checks + evidence (never a secret)
    values_fp: Mapped[str | None] = mapped_column(String(16))               # which values were checked
    config_version: Mapped[int] = mapped_column(Integer, default=0)
    ran_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    ran_in: Mapped[str] = mapped_column(String(8), default="api")           # api | runner | cli
    duration_ms: Mapped[int] = mapped_column(Integer, default=0)
    actor: Mapped[str | None] = mapped_column(String(254))
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ConfigMeta(Base):
    """Singleton (id=1): the canary that proves the master key matches, and the config version."""
    __tablename__ = "config_meta"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    canary: Mapped[bytes | None] = mapped_column(LargeBinary)
    canary_nonce: Mapped[bytes | None] = mapped_column(LargeBinary)
    config_version: Mapped[int] = mapped_column(Integer, default=0)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class UserConfigValue(Base):
    """Per-user encrypted config values (TG chat ID, IG/YT credentials)."""
    __tablename__ = "user_config_values"
    __table_args__ = (UniqueConstraint("user_id", "key", name="uq_user_config_values_user_key"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    key: Mapped[str] = mapped_column(String(64))
    is_secret: Mapped[bool] = mapped_column(Boolean, default=True)
    ciphertext: Mapped[bytes | None] = mapped_column(LargeBinary)
    nonce: Mapped[bytes | None] = mapped_column(LargeBinary)
    value_plain: Mapped[str | None] = mapped_column(Text)
    dek_version: Mapped[int | None] = mapped_column(Integer)
    fingerprint: Mapped[str | None] = mapped_column(String(16))
    source: Mapped[str] = mapped_column(String(12), default="ui", server_default="ui")
    version: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)
    updated_by: Mapped[str | None] = mapped_column(String(254))


# --------------------------------------------------------------------------- #
# Multi-platform normalized schema (Phase 1 Expand)
# --------------------------------------------------------------------------- #
class SocialAccount(Base):
    """One connected destination profile/page/channel per user (supports multiple accounts per platform)."""
    __tablename__ = "social_accounts"
    __table_args__ = (
        UniqueConstraint("user_id", "platform", "external_account_id", name="uq_social_accounts_user_plat_ext"),
    )

    id: Mapped[int] = mapped_column(BigInteger().with_variant(Integer, "sqlite"), primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    platform: Mapped[str] = mapped_column(String(24))
    external_account_id: Mapped[str] = mapped_column(String(128))
    account_type: Mapped[str] = mapped_column(String(32), default="business", server_default="business")
    handle: Mapped[str] = mapped_column(String(128), default="", server_default="")
    display_name: Mapped[str] = mapped_column(String(160), default="", server_default="")
    avatar_url: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(24), default="active", server_default="active", index=True)
    metadata_json: Mapped[dict] = mapped_column(JSONType, default=dict)
    is_default: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    connected_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)
    last_synced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class OAuthToken(Base):
    """AES-256-GCM encrypted OAuth credentials bound by AAD to social_account_id and dek_version."""
    __tablename__ = "oauth_tokens"

    id: Mapped[int] = mapped_column(BigInteger().with_variant(Integer, "sqlite"), primary_key=True, autoincrement=True)
    social_account_id: Mapped[int] = mapped_column(
        BigInteger().with_variant(Integer, "sqlite"),
        ForeignKey("social_accounts.id", ondelete="CASCADE"),
        unique=True,
    )
    access_token_enc: Mapped[bytes | None] = mapped_column(LargeBinary)
    access_token_nonce: Mapped[bytes | None] = mapped_column(LargeBinary)
    refresh_token_enc: Mapped[bytes | None] = mapped_column(LargeBinary)
    refresh_token_nonce: Mapped[bytes | None] = mapped_column(LargeBinary)
    dek_version: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    token_type: Mapped[str] = mapped_column(String(24), default="Bearer", server_default="Bearer")
    scopes: Mapped[list] = mapped_column(JSONType, default=list)
    access_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    refresh_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_refreshed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    refresh_error_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    last_error: Mapped[str | None] = mapped_column(Text)


class PublishingTarget(Base):
    """Per-destination publish state, copy overrides, and retry tracking for a Post."""
    __tablename__ = "publishing_targets"
    __table_args__ = (
        UniqueConstraint("post_id", "social_account_id", name="uq_publishing_targets_post_acct"),
        Index("ix_publishing_targets_status_sched", "status", "scheduled_at"),
    )

    id: Mapped[int] = mapped_column(BigInteger().with_variant(Integer, "sqlite"), primary_key=True, autoincrement=True)
    post_id: Mapped[str] = mapped_column(String(40), ForeignKey("posts.id", ondelete="CASCADE"), index=True)
    social_account_id: Mapped[int | None] = mapped_column(
        BigInteger().with_variant(Integer, "sqlite"),
        ForeignKey("social_accounts.id", ondelete="SET NULL"),
    )
    platform: Mapped[str] = mapped_column(String(24))
    status: Mapped[str] = mapped_column(String(24), default="queued", server_default="queued", index=True)
    scheduled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    external_post_id: Mapped[str | None] = mapped_column(String(128))
    external_url: Mapped[str | None] = mapped_column(Text)
    title_override: Mapped[str | None] = mapped_column(Text)
    caption_override: Mapped[str | None] = mapped_column(Text)
    platform_options: Mapped[dict] = mapped_column(JSONType, default=dict)
    attempts: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    next_retry_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    error_code: Mapped[str | None] = mapped_column(String(64))
    error_message: Mapped[str | None] = mapped_column(Text)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class MediaAsset(Base):
    """Normalized inventory of rendered media, user uploads, and thumbnails across storage providers."""
    __tablename__ = "media_assets"

    id: Mapped[int] = mapped_column(BigInteger().with_variant(Integer, "sqlite"), primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    post_id: Mapped[str | None] = mapped_column(String(40), ForeignKey("posts.id", ondelete="CASCADE"), index=True)
    role: Mapped[str] = mapped_column(String(24))
    slide_index: Mapped[int | None] = mapped_column(Integer)
    storage_provider: Mapped[str] = mapped_column(String(16), default="cloudinary", server_default="cloudinary")
    storage_key: Mapped[str] = mapped_column(Text)
    public_url: Mapped[str] = mapped_column(Text)
    mime_type: Mapped[str] = mapped_column(String(64), default="application/octet-stream", server_default="application/octet-stream")
    bytes_size: Mapped[int | None] = mapped_column(BigInteger)
    width: Mapped[int | None] = mapped_column(Integer)
    height: Mapped[int | None] = mapped_column(Integer)
    duration_ms: Mapped[int | None] = mapped_column(Integer)
    sha256: Mapped[str | None] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class ContentTemplate(Base):
    """Custom brand kits, multi-aspect rendering profiles, and marketplace templates."""
    __tablename__ = "content_templates"

    id: Mapped[int] = mapped_column(BigInteger().with_variant(Integer, "sqlite"), primary_key=True, autoincrement=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    slug: Mapped[str] = mapped_column(String(64))
    name: Mapped[str] = mapped_column(String(100))
    kind: Mapped[str] = mapped_column(String(24))
    aspect_ratio: Mapped[str] = mapped_column(String(16), default="9:16", server_default="9:16")
    brand_tokens: Mapped[dict] = mapped_column(JSONType, default=dict)
    prompt_system_hint: Mapped[str] = mapped_column(Text, default="", server_default="")
    is_public: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class PlatformAnalytic(Base):
    """Time-series engagement snapshots fetched from platform Insights APIs."""
    __tablename__ = "platform_analytics"

    id: Mapped[int] = mapped_column(BigInteger().with_variant(Integer, "sqlite"), primary_key=True, autoincrement=True)
    publishing_target_id: Mapped[int] = mapped_column(
        BigInteger().with_variant(Integer, "sqlite"),
        ForeignKey("publishing_targets.id", ondelete="CASCADE"),
        index=True,
    )
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    platform: Mapped[str] = mapped_column(String(24))
    captured_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    impressions: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    reach: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    views: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    likes: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    comments: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    shares: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    saves: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    avg_watch_time_ms: Mapped[int | None] = mapped_column(Integer)
    engagement_rate_bps: Mapped[int | None] = mapped_column(Integer)
    raw_metrics: Mapped[dict] = mapped_column(JSONType, default=dict)


class WebhookEvent(Base):
    """Idempotent inbound webhook inbox across billing and social providers."""
    __tablename__ = "webhook_events"
    __table_args__ = (
        UniqueConstraint("provider", "event_id", name="uq_webhook_events_provider_event"),
    )

    id: Mapped[int] = mapped_column(BigInteger().with_variant(Integer, "sqlite"), primary_key=True, autoincrement=True)
    provider: Mapped[str] = mapped_column(String(24))
    event_id: Mapped[str] = mapped_column(String(128))
    event_type: Mapped[str] = mapped_column(String(64), default="", server_default="")
    social_account_id: Mapped[int | None] = mapped_column(
        BigInteger().with_variant(Integer, "sqlite"),
        ForeignKey("social_accounts.id", ondelete="SET NULL"),
    )
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    signature_valid: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    status: Mapped[str] = mapped_column(String(24), default="received", server_default="received", index=True)
    payload: Mapped[dict] = mapped_column(JSONType, default=dict)
    error: Mapped[str | None] = mapped_column(Text)
    received_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    processed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class DataDeletionRequest(Base):
    """Immutable audit trail for Meta & platform data deletion requests (Meta Platform Term 4.a, GDPR Art. 17)."""
    __tablename__ = "data_deletion_requests"

    id: Mapped[int] = mapped_column(BigInteger().with_variant(Integer, "sqlite"), primary_key=True, autoincrement=True)
    confirmation_code: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    platform: Mapped[str] = mapped_column(String(24), default="instagram", server_default="instagram")
    external_user_id: Mapped[str] = mapped_column(String(128), index=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    status: Mapped[str] = mapped_column(String(24), default="completed", server_default="completed", index=True)
    details: Mapped[dict] = mapped_column(JSONType, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), default=utcnow)


class UserVideoEdit(Base):
    """User-uploaded video editing and AI polish job (MNT-1600)."""
    __tablename__ = "user_video_edits"

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(255), default="Untitled video")
    status: Mapped[str] = mapped_column(String(32), default="uploading", index=True)
    raw_filename: Mapped[str] = mapped_column(String(255), default="")
    raw_video_path: Mapped[str] = mapped_column(Text, default="")
    file_size_bytes: Mapped[int] = mapped_column(BigInteger().with_variant(Integer, "sqlite"), default=0)
    duration_sec: Mapped[float] = mapped_column(Float, default=0.0)
    resolution: Mapped[str] = mapped_column(String(32), default="")
    has_audio: Mapped[bool] = mapped_column(Boolean, default=True)
    silences: Mapped[list] = mapped_column(JSONType, default=list)
    transcript: Mapped[list] = mapped_column(JSONType, default=list)
    edit_spec: Mapped[dict] = mapped_column(JSONType, default=dict)
    rendered_video_path: Mapped[str | None] = mapped_column(Text)
    rendered_video_url: Mapped[str | None] = mapped_column(Text)
    watermark: Mapped[bool] = mapped_column(Boolean, default=False)
    post_id: Mapped[str | None] = mapped_column(String(40), index=True)
    error: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

