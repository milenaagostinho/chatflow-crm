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

-- ---------- Figurinhas e confirmação de leitura ----------
ALTER TABLE messages ADD COLUMN IF NOT EXISTS sticker TEXT;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = current_schema() AND table_name = 'messages' AND column_name = 'read_at') THEN
    ALTER TABLE messages ADD COLUMN read_at TIMESTAMPTZ; -- quando a empresa abriu a mensagem do cliente
    -- Mensagens antigas: a primeira resposta depois delas é a melhor estimativa que existe
    UPDATE messages m SET read_at = (
      SELECT min(r.sent_at) FROM messages r
      WHERE r.contact_id = m.contact_id AND r.direction = 'out' AND r.sent_at >= m.sent_at)
    WHERE m.direction = 'in';
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_messages_nao_lidas
  ON messages (contact_id) WHERE direction = 'in' AND read_at IS NULL;

-- ---------- Análise da IA pronta para cada conversa ----------
-- Refeita a cada mensagem. "pedido" identifica a análise mais recente: as anteriores são descartadas
CREATE TABLE IF NOT EXISTS analyses (
  contact_id BIGINT PRIMARY KEY REFERENCES contacts(id) ON DELETE CASCADE,
  pedido     UUID        NOT NULL,
  status     TEXT        NOT NULL CHECK (status IN ('pendente', 'pronta')),
  resumo     TEXT,
  intencao   TEXT,
  sugestao   TEXT,       -- NULL = o atendente descartou
  fonte      TEXT,
  modelo     TEXT,
  aviso      TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------- Atendentes e login ----------
-- O primeiro a entrar vira admin; os outros são cadastrados por ele
CREATE TABLE IF NOT EXISTS users (
  id            BIGSERIAL PRIMARY KEY,
  username      TEXT        NOT NULL UNIQUE, -- sempre em minúsculas
  name          TEXT        NOT NULL,
  password_hash TEXT,       -- NULL = sem senha, não consegue entrar
  role          TEXT        NOT NULL DEFAULT 'atendente' CHECK (role IN ('admin', 'atendente')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_login_at TIMESTAMPTZ
);

-- Bancos criados quando o login era por código no e-mail: o e-mail vira o usuário
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = current_schema() AND table_name = 'users' AND column_name = 'email') THEN
    ALTER TABLE users RENAME COLUMN email TO username;
    ALTER TABLE users ADD COLUMN password_hash TEXT;
    DELETE FROM sessions;
    DROP TABLE IF EXISTS login_codes;
  END IF;
END $$;

-- Só o hash do código da sessão é guardado: ler o banco não dá acesso ao CRM
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
);

-- Quem atende a conversa. A coluna antiga "owner" (texto livre) não é mais usada
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS assigned_to BIGINT REFERENCES users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_contacts_assigned ON contacts (assigned_to);

-- Sininho: avisos de conversas repassadas
CREATE TABLE IF NOT EXISTS notifications (
  id         BIGSERIAL PRIMARY KEY,
  user_id    BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  contact_id BIGINT      NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  from_name  TEXT        NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at    TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_id, id DESC);

-- Para gastar pouco: a IA recebe o resumo guardado e só as mensagens depois de "resumida_ate".
-- "analisada_ate" é a última mensagem quando a análise foi pedida: se não mudou, não analisa de novo
ALTER TABLE analyses ADD COLUMN IF NOT EXISTS resumida_ate  BIGINT;
ALTER TABLE analyses ADD COLUMN IF NOT EXISTS analisada_ate BIGINT;

-- O cliente pode corrigir a mensagem por alguns minutos (messages.js). NULL = nunca editada
ALTER TABLE messages ADD COLUMN IF NOT EXISTS edited_at     TIMESTAMPTZ;
-- Como a mensagem chegou, antes da primeira edição: o CRM mostra embaixo da editada
ALTER TABLE messages ADD COLUMN IF NOT EXISTS original_body TEXT;

-- Emoji com que o cliente reagiu à mensagem, dele ou da empresa. NULL = sem reação
ALTER TABLE messages ADD COLUMN IF NOT EXISTS reaction TEXT;

-- ---------- Temperatura do lead decidida pela IA (temperatura.js) ----------
-- 'manual' = alguém da equipe escolheu, e a IA não mexe. O que já estava preenchido foi escolha da equipe
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = current_schema() AND table_name = 'contacts' AND column_name = 'temperature_source') THEN
    ALTER TABLE contacts ADD COLUMN temperature_source TEXT NOT NULL DEFAULT 'ia'
      CHECK (temperature_source IN ('ia', 'manual'));
    ALTER TABLE contacts ADD COLUMN temperature_confidence REAL; -- de 0 a 1, só quando foi a IA
    UPDATE contacts SET temperature_source = 'manual' WHERE temperature IS NOT NULL;
  END IF;
END $$;

-- Painel: mensagens por período
CREATE INDEX IF NOT EXISTS idx_messages_sent ON messages (sent_at);
