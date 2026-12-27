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

-- ---------- CRM: dados do contato e categorização do lead ----------
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS email       TEXT;
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS company     TEXT;
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS source      TEXT NOT NULL DEFAULT 'whatsapp';
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS owner       TEXT;
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS deal_value  NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (deal_value >= 0);
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS tags        TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS temperature TEXT
  CHECK (temperature IN ('frio', 'morno', 'quente')); -- NULL = ainda sem classificação
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS stage       TEXT NOT NULL DEFAULT 'novo_lead'
  CHECK (stage IN ('novo_lead', 'qualificado', 'proposta', 'negociacao', 'ganho', 'perdido'));
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS stage_changed_at TIMESTAMPTZ NOT NULL DEFAULT now();
-- Nome digitado no CRM: o nome que vem do WhatsApp não passa por cima dele
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS name_locked BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_contacts_stage
  ON contacts (stage, stage_changed_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_contacts_tags ON contacts USING GIN (tags);

-- Histórico do lead: notas do atendente e mudanças de etapa/temperatura
CREATE TABLE IF NOT EXISTS activities (
  id         BIGSERIAL PRIMARY KEY,
  contact_id BIGINT      NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  kind       TEXT        NOT NULL CHECK (kind IN ('nota', 'etapa', 'temperatura')),
  body       TEXT        NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_activities_contact
  ON activities (contact_id, created_at DESC, id DESC);

-- Tarefas e retornos
CREATE TABLE IF NOT EXISTS tasks (
  id         BIGSERIAL PRIMARY KEY,
  contact_id BIGINT      NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  title      TEXT        NOT NULL,
  due_at     TIMESTAMPTZ NOT NULL,
  done_at    TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tasks_contact ON tasks (contact_id);
CREATE INDEX IF NOT EXISTS idx_tasks_abertas ON tasks (due_at, id) WHERE done_at IS NULL;

-- ---------- Áudios, fotos e anexos ----------
-- O arquivo fica no banco: as 2 APIs e o worker enxergam o mesmo lugar, e ele é apagado junto com a mensagem
CREATE TABLE IF NOT EXISTS media (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id           BIGINT UNIQUE REFERENCES messages(id) ON DELETE CASCADE, -- NULL até a mensagem ser salva
  kind                 TEXT        NOT NULL CHECK (kind IN ('audio', 'foto', 'arquivo')),
  mime                 TEXT        NOT NULL,
  name                 TEXT        NOT NULL,
  size                 INTEGER     NOT NULL,
  duration             REAL,       -- segundos, só para áudio
  data                 BYTEA       NOT NULL,
  transcription        TEXT,
  transcription_status TEXT        CHECK (transcription_status IN ('pendente', 'pronta', 'erro')),
  transcription_error  TEXT,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_media_soltas ON media (created_at) WHERE message_id IS NULL;

-- ---------- Respostas rápidas (/obrigado, /medidas...) ----------
-- As frases de exemplo entram só quando a tabela é criada: o que a equipe apagar não volta
DO $$
BEGIN
  IF to_regclass('quick_replies') IS NULL THEN
    CREATE TABLE quick_replies (
      id         BIGSERIAL PRIMARY KEY,
      shortcut   TEXT        NOT NULL UNIQUE,
      body       TEXT        NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    INSERT INTO quick_replies (shortcut, body) VALUES
      ('ola',       'Olá, {nome}! Tudo bem? Como posso ajudar?'),
      ('obrigado',  'Obrigado pelo contato, {nome}! Qualquer dúvida, é só chamar.'),
      ('medidas',   '{nome}, para preparar o seu orçamento, pode me enviar as medidas do ambiente e, se tiver, uma foto ou a planta?'),
      ('orcamento', '{nome}, vou preparar o seu orçamento e envio por aqui assim que ficar pronto.'),
      ('visita',    '{nome}, podemos agendar uma visita para tirar as medidas. Qual dia e horário ficam melhores para você?'),
      ('aguarde',   'Só um momento, {nome}. Vou verificar e já retorno.'),
      ('retorno',   'Oi, {nome}! Passando para saber se ficou alguma dúvida sobre a nossa conversa.');
  END IF;
END $$;
