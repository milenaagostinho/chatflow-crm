CREATE TABLE IF NOT EXISTS contacts (
  id                   BIGSERIAL PRIMARY KEY,
  phone                TEXT        NOT NULL UNIQUE,
  name                 TEXT        NOT NULL,
  status               TEXT        NOT NULL DEFAULT 'novo'
                       CHECK (status IN ('novo', 'em_atendimento', 'fechado')),
  unread_count         INTEGER     NOT NULL DEFAULT 0,
  last_message_at      TIMESTAMPTZ,
  last_message_preview TEXT,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS messages (
  id          BIGSERIAL PRIMARY KEY,
  contact_id  BIGINT      NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  direction   TEXT        NOT NULL CHECK (direction IN ('in', 'out')),
  body        TEXT        NOT NULL,
  external_id TEXT        UNIQUE,
  sent_at     TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_messages_contact_sent
  ON messages (contact_id, sent_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_contacts_last_message
  ON contacts (last_message_at DESC NULLS LAST, id DESC);