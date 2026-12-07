-- 001 — Esquema de Consultoría hrs en el Postgres del VPS de Catalizar.
--
-- Reconstruido a partir de la estructura que publica la API de Supabase (columnas, tipos,
-- valores por defecto, NOT NULL, claves) y de los archivos supabase/*.sql. El esquema
-- original se creó en parte a mano en el editor de Supabase, así que lo que no estaba en
-- ninguna de las dos fuentes (qué pasa al borrar en algunas claves foráneas) se decidió
-- acá y está marcado con "decidido".
--
-- Diferencias con Supabase:
-- - Sin RLS ni roles de Supabase: la autorización está en el código del servidor
--   (lib/server/permisos.ts). Solo el servidor tiene DATABASE_URL.
-- - Usuarios propios (usuarios, sesiones, tokens_acceso) en vez de auth.users. Los ids de
--   usuario se conservan al migrar.
-- - El historial de estados de clientes y since_date los mantiene el código
--   (lib/services/clients.service.ts), no un disparador.
-- - Los enums pasan a text con CHECK. recurring_defs.type acepta los 7 tipos que usa la
--   app (en Supabase el enum tenía solo 4 y los otros 3 fallaban al guardar).
-- - Se descarta recur_defs (tabla vieja sin uso, 0 filas).

-- ── Usuarios y acceso ─────────────────────────────────────────

CREATE TABLE usuarios (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email            text NOT NULL UNIQUE CHECK (email = lower(btrim(email)) AND email <> ''),
  hash_contrasena  text,                       -- scrypt; NULL = todavía no eligió contraseña
  activo           boolean NOT NULL DEFAULT true,
  creado_en        timestamptz NOT NULL DEFAULT now(),
  actualizado_en   timestamptz NOT NULL DEFAULT now()
);

-- La cookie lleva un token al azar; acá se guarda solo su sha256.
CREATE TABLE sesiones (
  token_hash   text PRIMARY KEY,
  usuario_id   uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  creada_en    timestamptz NOT NULL DEFAULT now(),
  vence_en     timestamptz NOT NULL,
  ultimo_uso   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sesiones_usuario_idx ON sesiones (usuario_id);

-- Links de invitación y de cambio de contraseña (se copian y se mandan a mano).
CREATE TABLE tokens_acceso (
  token_hash   text PRIMARY KEY,
  usuario_id   uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  tipo         text NOT NULL CHECK (tipo IN ('invitacion', 'reseteo')),
  creado_en    timestamptz NOT NULL DEFAULT now(),
  vence_en     timestamptz NOT NULL,
  usado_en     timestamptz,
  creado_por   uuid REFERENCES usuarios(id) ON DELETE SET NULL
);
CREATE INDEX tokens_acceso_usuario_idx ON tokens_acceso (usuario_id);

CREATE TABLE profiles (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL UNIQUE REFERENCES usuarios(id) ON DELETE CASCADE,
  name        text,
  email       text,
  role        text NOT NULL DEFAULT 'consultant' CHECK (role IN ('consultant', 'member', 'client')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- ── Clientes, horas y tareas ──────────────────────────────────

CREATE TABLE clients (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id          uuid NOT NULL REFERENCES profiles(id),
  name              text NOT NULL,
  rate              numeric,
  color_index       integer NOT NULL DEFAULT 0,
  status            text DEFAULT 'activo',
  notes             text,
  since_date        date,
  next_action_date  date,
  source_type       text,
  contact_name      text,
  contact_position  text,
  contact_email     text,
  contact_phone     text,
  description       text,
  service_category  text,
  website           text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX clients_owner_idx ON clients (owner_id);

-- decidido: CASCADE (cada cliente tiene historial desde su alta; sin cascada no se
-- podría borrar ninguno).
CREATE TABLE client_status_history (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id   uuid REFERENCES clients(id) ON DELETE CASCADE,
  old_status  text,
  new_status  text,
  changed_at  timestamptz DEFAULT now(),
  changed_by  uuid                              -- id de usuario (sin FK, como en Supabase)
);
CREATE INDEX client_status_history_client_idx ON client_status_history (client_id);
CREATE INDEX client_status_history_changed_idx ON client_status_history (changed_at);

-- decidido: CASCADE con el cliente.
CREATE TABLE client_subtopics (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  client_id   uuid NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  owner_id    uuid NOT NULL REFERENCES profiles(id),
  created_at  timestamptz DEFAULT now()        -- en Supabase era timestamp sin zona (UTC)
);
CREATE INDEX client_subtopics_client_idx ON client_subtopics (client_id);

-- Sin uso en la app hoy (0 filas), se conserva porque hour_entries la referencia.
CREATE TABLE client_topics (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id    uuid NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  name         text NOT NULL,
  description  text,
  active       boolean NOT NULL DEFAULT true,
  sort_order   integer NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE recurring_defs (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id    uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  title       text NOT NULL,
  description text,
  type        text NOT NULL CHECK (type IN (
                'monthly-start', 'monthly-end', 'monthly-day', 'weekly',
                'monthly-last-bizday', 'monthly-first-weekday', 'monthly-last-weekday')),
  day         integer,
  weekday     integer,
  start_date  date NOT NULL,
  active      boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tasks (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id       uuid NOT NULL REFERENCES profiles(id),
  title          text NOT NULL,
  description    text,
  date           date NOT NULL,
  original_date  date NOT NULL,
  status         text NOT NULL DEFAULT 'pendiente' CHECK (status IN ('pendiente', 'en ejecución', 'realizada')),
  type           text NOT NULL DEFAULT 'puntual' CHECK (type IN ('puntual', 'recurrente')),
  recur_def_id   uuid REFERENCES recurring_defs(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tasks_owner_date_idx ON tasks (owner_id, date);

-- decidido: client_id sin cascada (la app no deja borrar un cliente con horas);
-- task_id/topic_id/subtopic_id SET NULL (task_name guarda el nombre igual).
CREATE TABLE hour_entries (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id     uuid NOT NULL REFERENCES profiles(id),
  client_id    uuid REFERENCES clients(id),
  task_id      uuid REFERENCES tasks(id) ON DELETE SET NULL,
  task_name    text,
  detail       text,
  hours        numeric NOT NULL,
  date         date NOT NULL,
  topic_id     uuid REFERENCES client_topics(id) ON DELETE SET NULL,
  subtopic_id  uuid REFERENCES client_subtopics(id) ON DELETE SET NULL,
  entry_type   text DEFAULT 'operativo',
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX hour_entries_owner_date_idx ON hour_entries (owner_id, date);
CREATE INDEX hour_entries_client_idx ON hour_entries (client_id);

CREATE TABLE client_interactions (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id          uuid NOT NULL REFERENCES profiles(id),
  client_id         uuid NOT NULL REFERENCES clients(id) ON DELETE CASCADE,  -- decidido
  date              date NOT NULL,
  type              text NOT NULL,
  summary           text,
  client_response   text,
  next_steps        text,
  status            text DEFAULT 'abierto',
  priority          text DEFAULT 'normal',
  next_action_date  date,
  notes             text,
  created_at        timestamptz DEFAULT now(),
  updated_at        timestamptz DEFAULT now()
);
CREATE INDEX client_interactions_client_idx ON client_interactions (client_id);

CREATE TABLE ideas (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id          uuid NOT NULL REFERENCES profiles(id),
  client_id         uuid REFERENCES clients(id) ON DELETE SET NULL,           -- decidido
  subtopic_id       uuid REFERENCES client_subtopics(id) ON DELETE SET NULL,
  item_type         text NOT NULL DEFAULT 'idea',
  title             text NOT NULL,
  description       text,
  category          text,
  impact_estimated  text,
  effort_estimated  text,
  priority          text DEFAULT 'normal',
  status            text DEFAULT 'nueva',
  due_date          date,
  next_step         text,
  notes             text,
  created_at        timestamptz DEFAULT now(),
  updated_at        timestamptz DEFAULT now()
);
CREATE INDEX ideas_owner_idx ON ideas (owner_id);

-- Formulario público /intake.
CREATE TABLE intake_leads (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at           timestamptz NOT NULL DEFAULT now(),
  empresa              text NOT NULL,
  contacto_nombre      text NOT NULL,
  contacto_email       text,
  contacto_posicion    text,
  sitio_web            text,
  direccion            text,
  cantidad_sucursales  text,
  cantidad_personal    text,
  plazo_proyecto       text,
  necesidad            text NOT NULL,
  observaciones        text,
  latitud              double precision,
  longitud             double precision,
  lead_ref             text,
  converted_client_id  uuid REFERENCES clients(id) ON DELETE SET NULL,
  dismissed            boolean NOT NULL DEFAULT false
);

CREATE TABLE push_subscriptions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  endpoint    text NOT NULL UNIQUE,
  p256dh      text NOT NULL,
  auth        text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- ── Módulo ISO 9001 ───────────────────────────────────────────

CREATE TABLE projects (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name                text NOT NULL,
  client_id           uuid REFERENCES clients(id) ON DELETE SET NULL,          -- decidido
  client_user_id      uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  client_email        text,
  status              text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'completed')),
  start_date          date,
  estimated_end_date  date,
  created_at          timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE project_topics (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id     uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  topic_key      text NOT NULL,
  display_name   text NOT NULL,
  order_index    integer NOT NULL DEFAULT 0,
  is_applicable  boolean NOT NULL DEFAULT true,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX project_topics_project_idx ON project_topics (project_id);

CREATE TABLE topic_subtasks (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_topic_id  uuid NOT NULL REFERENCES project_topics(id) ON DELETE CASCADE,
  label             text NOT NULL,
  is_completed      boolean NOT NULL DEFAULT false,
  completed_at      timestamptz,
  order_index       integer NOT NULL DEFAULT 0
);
CREATE INDEX topic_subtasks_topic_idx ON topic_subtasks (project_topic_id);

CREATE TABLE meetings (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id      uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  scheduled_at    timestamptz NOT NULL,
  summary         text,
  next_steps      text,
  topics_covered  text[],
  participants    text[],
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE project_members (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id       uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  member_role      text DEFAULT 'owner' CHECK (member_role IN ('owner', 'coordinator')),
  process_name     text NOT NULL,
  member_name      text NOT NULL,
  member_email     text NOT NULL,
  member_position  text,
  user_id          uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX project_members_project_idx ON project_members (project_id);
CREATE INDEX project_members_email_idx ON project_members (lower(member_email));

CREATE TABLE coordinator_items (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_member_id  uuid NOT NULL REFERENCES project_members(id) ON DELETE CASCADE,
  text               text NOT NULL,
  done               boolean NOT NULL DEFAULT false,
  created_at         timestamptz DEFAULT now()
);

CREATE TABLE member_log_entries (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_member_id  uuid NOT NULL REFERENCES project_members(id) ON DELETE CASCADE,
  category           text NOT NULL CONSTRAINT mle_category_check CHECK (category IN (
                       'indicadores', 'riesgos', 'no_conformidades', 'competencias',
                       'tematica', 'procedimientos', 'registros', 'evaluacion_proveedores')),
  title              text NOT NULL,
  description        text,
  entry_date         date NOT NULL DEFAULT CURRENT_DATE,
  created_at         timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE member_category_levels (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_member_id  uuid NOT NULL REFERENCES project_members(id) ON DELETE CASCADE,
  category           text NOT NULL CONSTRAINT mcl_category_check CHECK (category IN (
                       'indicadores', 'riesgos', 'no_conformidades', 'competencias',
                       'tematica', 'procedimientos', 'registros', 'evaluacion_proveedores')),
  level              integer NOT NULL DEFAULT 0 CONSTRAINT mcl_level_check CHECK (level BETWEEN -1 AND 4),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_member_id, category)
);

-- Temas y subtareas iniciales de un proyecto nuevo (copia de supabase/v10_rls_fix.sql,
-- sin el chequeo de permisos: lo hace el servidor antes de llamarla).
CREATE OR REPLACE FUNCTION seed_project_topics(p_project_id uuid)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  v_topic_id uuid;
BEGIN
  -- 1. Alcance (obligatorio)
  INSERT INTO project_topics (project_id, topic_key, display_name, order_index, is_applicable)
    VALUES (p_project_id, 'alcance', 'Alcance', 1, true) RETURNING id INTO v_topic_id;
  INSERT INTO topic_subtasks (project_topic_id, label, order_index) VALUES
    (v_topic_id, 'Intro', 1), (v_topic_id, 'Borrador 1', 2),
    (v_topic_id, 'Aprobado', 3), (v_topic_id, 'Desplegado', 4);

  -- 2. Contexto
  INSERT INTO project_topics (project_id, topic_key, display_name, order_index, is_applicable)
    VALUES (p_project_id, 'contexto', 'Contexto', 2, true) RETURNING id INTO v_topic_id;
  INSERT INTO topic_subtasks (project_topic_id, label, order_index) VALUES
    (v_topic_id, 'Intro', 1), (v_topic_id, 'Borrador 1', 2), (v_topic_id, 'Aprobado', 3);

  -- 3. Partes interesadas
  INSERT INTO project_topics (project_id, topic_key, display_name, order_index, is_applicable)
    VALUES (p_project_id, 'partes_interesadas', 'Partes interesadas', 3, true) RETURNING id INTO v_topic_id;
  INSERT INTO topic_subtasks (project_topic_id, label, order_index) VALUES
    (v_topic_id, 'Intro', 1), (v_topic_id, 'Borrador 1', 2), (v_topic_id, 'Aprobado', 3);

  -- 4. Procesos
  INSERT INTO project_topics (project_id, topic_key, display_name, order_index, is_applicable)
    VALUES (p_project_id, 'procesos', 'Procesos', 4, true) RETURNING id INTO v_topic_id;
  INSERT INTO topic_subtasks (project_topic_id, label, order_index) VALUES
    (v_topic_id, 'Intro', 1), (v_topic_id, 'Borrador 1', 2), (v_topic_id, 'Aprobado', 3);

  -- 5. Política de calidad
  INSERT INTO project_topics (project_id, topic_key, display_name, order_index, is_applicable)
    VALUES (p_project_id, 'politica_calidad', 'Política de calidad', 5, true) RETURNING id INTO v_topic_id;
  INSERT INTO topic_subtasks (project_topic_id, label, order_index) VALUES
    (v_topic_id, 'Intro', 1), (v_topic_id, 'Borrador 1', 2),
    (v_topic_id, 'Aprobado', 3), (v_topic_id, 'Desplegado', 4);

  -- 6. Indicadores & Objetivos
  INSERT INTO project_topics (project_id, topic_key, display_name, order_index, is_applicable)
    VALUES (p_project_id, 'indicadores_objetivos', 'Indicadores & Objetivos', 6, true) RETURNING id INTO v_topic_id;
  INSERT INTO topic_subtasks (project_topic_id, label, order_index) VALUES
    (v_topic_id, 'Intro', 1), (v_topic_id, 'Borrador 1', 2),
    (v_topic_id, 'Aprobado', 3), (v_topic_id, 'Desplegado', 4);

  -- 7. Información documentada
  INSERT INTO project_topics (project_id, topic_key, display_name, order_index, is_applicable)
    VALUES (p_project_id, 'informacion_documentada', 'Información documentada', 7, true) RETURNING id INTO v_topic_id;
  INSERT INTO topic_subtasks (project_topic_id, label, order_index) VALUES
    (v_topic_id, 'Intro', 1), (v_topic_id, 'Borrador 1', 2),
    (v_topic_id, 'Aprobado', 3), (v_topic_id, 'Desplegado', 4);

  -- 8. Procedimientos estándar
  INSERT INTO project_topics (project_id, topic_key, display_name, order_index, is_applicable)
    VALUES (p_project_id, 'procedimientos_estandar', 'Procedimientos estándar', 8, true) RETURNING id INTO v_topic_id;
  INSERT INTO topic_subtasks (project_topic_id, label, order_index) VALUES
    (v_topic_id, 'Intro', 1), (v_topic_id, 'Borrador 1', 2),
    (v_topic_id, 'Aprobado', 3), (v_topic_id, 'Desplegado', 4);

  -- 9. Competencias
  INSERT INTO project_topics (project_id, topic_key, display_name, order_index, is_applicable)
    VALUES (p_project_id, 'competencias', 'Competencias', 9, true) RETURNING id INTO v_topic_id;
  INSERT INTO topic_subtasks (project_topic_id, label, order_index) VALUES
    (v_topic_id, 'Intro', 1), (v_topic_id, 'Borrador 1', 2), (v_topic_id, 'Aprobado', 3);

  -- 10. Evaluación de proveedores
  INSERT INTO project_topics (project_id, topic_key, display_name, order_index, is_applicable)
    VALUES (p_project_id, 'evaluacion_proveedores', 'Evaluación de proveedores', 10, true) RETURNING id INTO v_topic_id;
  INSERT INTO topic_subtasks (project_topic_id, label, order_index) VALUES
    (v_topic_id, 'Intro', 1), (v_topic_id, 'Borrador 1', 2), (v_topic_id, 'Aprobado', 3);

  -- 11. Gestión de riesgos
  INSERT INTO project_topics (project_id, topic_key, display_name, order_index, is_applicable)
    VALUES (p_project_id, 'gestion_riesgos', 'Gestión de riesgos', 11, true) RETURNING id INTO v_topic_id;
  INSERT INTO topic_subtasks (project_topic_id, label, order_index) VALUES
    (v_topic_id, 'Intro', 1), (v_topic_id, 'Borrador 1', 2),
    (v_topic_id, 'Aprobado', 3), (v_topic_id, 'Desplegado', 4);

  -- 12. Auditorías internas
  INSERT INTO project_topics (project_id, topic_key, display_name, order_index, is_applicable)
    VALUES (p_project_id, 'auditorias_internas', 'Auditorías internas', 12, true) RETURNING id INTO v_topic_id;
  INSERT INTO topic_subtasks (project_topic_id, label, order_index) VALUES
    (v_topic_id, 'Coordinadas', 1), (v_topic_id, 'Ejecutadas', 2),
    (v_topic_id, 'Desvíos analizados', 3), (v_topic_id, 'Desvíos implementados', 4);

  -- 13. No conformidades
  INSERT INTO project_topics (project_id, topic_key, display_name, order_index, is_applicable)
    VALUES (p_project_id, 'no_conformidades', 'No conformidades', 13, true) RETURNING id INTO v_topic_id;
  INSERT INTO topic_subtasks (project_topic_id, label, order_index) VALUES
    (v_topic_id, 'Intro', 1), (v_topic_id, 'Implementado', 2);

  -- 14. Revisión por la dirección
  INSERT INTO project_topics (project_id, topic_key, display_name, order_index, is_applicable)
    VALUES (p_project_id, 'revision_direccion', 'Revisión por la dirección', 14, true) RETURNING id INTO v_topic_id;
  INSERT INTO topic_subtasks (project_topic_id, label, order_index) VALUES
    (v_topic_id, 'Intro', 1), (v_topic_id, 'Implementado', 2);

  -- 15. Selección de certificadora
  INSERT INTO project_topics (project_id, topic_key, display_name, order_index, is_applicable)
    VALUES (p_project_id, 'seleccion_certificadora', 'Selección de certificadora', 15, true) RETURNING id INTO v_topic_id;
  INSERT INTO topic_subtasks (project_topic_id, label, order_index) VALUES
    (v_topic_id, 'Conexión con certificadora', 1),
    (v_topic_id, 'Aprobación de presupuesto', 2);

  -- 16. Coordinación auditoría externa
  INSERT INTO project_topics (project_id, topic_key, display_name, order_index, is_applicable)
    VALUES (p_project_id, 'coordinacion_auditoria_externa', 'Coordinación auditoría externa', 16, true) RETURNING id INTO v_topic_id;
  INSERT INTO topic_subtasks (project_topic_id, label, order_index) VALUES
    (v_topic_id, 'Confirmación de fecha de auditoría externa', 1);

  -- 17. Trazabilidad de mediciones (opcional)
  INSERT INTO project_topics (project_id, topic_key, display_name, order_index, is_applicable)
    VALUES (p_project_id, 'trazabilidad_mediciones', 'Trazabilidad de mediciones', 17, false) RETURNING id INTO v_topic_id;
  INSERT INTO topic_subtasks (project_topic_id, label, order_index) VALUES
    (v_topic_id, 'Intro', 1), (v_topic_id, 'Borrador 1', 2), (v_topic_id, 'Aprobado', 3),
    (v_topic_id, 'Programa de calibración definido', 4),
    (v_topic_id, 'Instrumentos calibrados/verificados', 5);

  -- 18. Diseño y desarrollo (opcional)
  INSERT INTO project_topics (project_id, topic_key, display_name, order_index, is_applicable)
    VALUES (p_project_id, 'diseno_desarrollo', 'Diseño y desarrollo', 18, false) RETURNING id INTO v_topic_id;
  INSERT INTO topic_subtasks (project_topic_id, label, order_index) VALUES
    (v_topic_id, 'Intro', 1), (v_topic_id, 'Proceso definido', 2),
    (v_topic_id, 'Ejemplos y registros realizados', 3);

  -- 19. Matriz legal (opcional)
  INSERT INTO project_topics (project_id, topic_key, display_name, order_index, is_applicable)
    VALUES (p_project_id, 'matriz_legal', 'Matriz legal', 19, false) RETURNING id INTO v_topic_id;
  INSERT INTO topic_subtasks (project_topic_id, label, order_index) VALUES
    (v_topic_id, 'Intro', 1), (v_topic_id, 'Requisitos definidos', 2),
    (v_topic_id, 'Niveles de cumplimiento definidos', 3);

END;
$$;

-- Intentos de login y envíos del formulario público, para limitar abusos (se borran solos
-- a las 24 h: ver lib/server/limites.ts).
CREATE TABLE intentos (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tipo       text NOT NULL CHECK (tipo IN ('login', 'intake')),
  clave      text,              -- email del intento de login
  ip         text,
  creado_en  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX intentos_tipo_fecha_idx ON intentos (tipo, creado_en);
