import type pg from 'pg';

/**
 * Ensures schema tables exist in PostgreSQL for both local dev and integration tests.
 */
export async function ensureSchema(pool: pg.Pool): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS workflows (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      category TEXT DEFAULT '通用',
      status TEXT NOT NULL DEFAULT 'draft',
      draft_dsl JSONB NOT NULL,
      published_version_id TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS workflow_versions (
      id TEXT PRIMARY KEY,
      workflow_id TEXT NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
      version_number INTEGER NOT NULL,
      dsl_json JSONB NOT NULL,
      published_by TEXT DEFAULT 'system',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS workflow_runs (
      id TEXT PRIMARY KEY,
      workflow_id TEXT NOT NULL REFERENCES workflows(id),
      workflow_version_id TEXT NOT NULL,
      dbos_workflow_id TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      trigger_source TEXT NOT NULL DEFAULT 'studio',
      input_json JSONB NOT NULL,
      output_json JSONB,
      latest_seq INTEGER NOT NULL DEFAULT 0,
      error TEXT,
      started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      finished_at TIMESTAMPTZ
    );

    CREATE TABLE IF NOT EXISTS node_executions (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL REFERENCES workflow_runs(id) ON DELETE CASCADE,
      node_id TEXT NOT NULL,
      attempt INTEGER NOT NULL,
      status TEXT NOT NULL,
      session_code TEXT,
      input_json JSONB,
      output_json JSONB,
      error TEXT,
      started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      finished_at TIMESTAMPTZ
    );
    CREATE UNIQUE INDEX IF NOT EXISTS node_exec_run_node_attempt_idx
      ON node_executions(run_id, node_id, attempt);

    CREATE TABLE IF NOT EXISTS node_attempts (
      id TEXT PRIMARY KEY,
      node_execution_id TEXT NOT NULL REFERENCES node_executions(id) ON DELETE CASCADE,
      tech_attempt INTEGER NOT NULL,
      status TEXT NOT NULL,
      idempotency_key TEXT NOT NULL,
      error TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS execution_events (
      event_id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL REFERENCES workflow_runs(id) ON DELETE CASCADE,
      seq INTEGER NOT NULL,
      timestamp TEXT NOT NULL,
      node_id TEXT,
      attempt INTEGER,
      branch_key TEXT,
      type TEXT NOT NULL,
      payload JSONB NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS exec_events_run_seq_idx
      ON execution_events(run_id, seq);

    CREATE TABLE IF NOT EXISTS execution_snapshots (
      run_id TEXT PRIMARY KEY REFERENCES workflow_runs(id) ON DELETE CASCADE,
      snapshot_seq INTEGER NOT NULL DEFAULT 0,
      snapshot_json JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS session_bindings (
      id TEXT PRIMARY KEY,
      scope_key TEXT NOT NULL,
      agent_id TEXT NOT NULL,
      session_code TEXT NOT NULL,
      locked_by_run_id TEXT,
      lock_expires_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS session_scope_agent_idx
      ON session_bindings(scope_key, agent_id);

    CREATE TABLE IF NOT EXISTS sdk_session_items (
      id TEXT PRIMARY KEY,
      session_code TEXT NOT NULL,
      seq INTEGER NOT NULL,
      item_json JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS sdk_session_items_code_seq_idx
      ON sdk_session_items(session_code, seq);

    CREATE TABLE IF NOT EXISTS sandbox_session_states (
      session_code TEXT PRIMARY KEY,
      agent_id TEXT NOT NULL,
      backend_id TEXT NOT NULL,
      serialized_state_json JSONB NOT NULL,
      snapshot_id TEXT,
      run_state_json JSONB,
      status TEXT NOT NULL DEFAULT 'active',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS artifacts (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL REFERENCES workflow_runs(id) ON DELETE CASCADE,
      node_id TEXT NOT NULL,
      attempt INTEGER NOT NULL,
      name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes BIGINT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      content_text TEXT NOT NULL,
      sha256 TEXT,
      storage_path TEXT,
      source_agent_id TEXT,
      parent_artifact_ids_json JSONB,
      allowed_agent_ids_json JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE artifacts ADD COLUMN IF NOT EXISTS sha256 TEXT;
    ALTER TABLE artifacts ADD COLUMN IF NOT EXISTS storage_path TEXT;
    ALTER TABLE artifacts ADD COLUMN IF NOT EXISTS source_agent_id TEXT;
    ALTER TABLE artifacts ADD COLUMN IF NOT EXISTS parent_artifact_ids_json JSONB;
    ALTER TABLE artifacts ADD COLUMN IF NOT EXISTS allowed_agent_ids_json JSONB;

    CREATE TABLE IF NOT EXISTS human_tasks (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL REFERENCES workflow_runs(id) ON DELETE CASCADE,
      node_id TEXT NOT NULL,
      node_label TEXT NOT NULL,
      attempt INTEGER NOT NULL,
      resume_topic TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      prompt TEXT NOT NULL,
      form_schema JSONB NOT NULL,
      context_json JSONB NOT NULL,
      response_json JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      resolved_at TIMESTAMPTZ
    );

    CREATE TABLE IF NOT EXISTS agent_registry (
      agent_id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      source TEXT NOT NULL,
      provider TEXT,
      model_id TEXT,
      system_prompt TEXT,
      sandbox_config_json JSONB,
      skills_json JSONB,
      status TEXT DEFAULT 'published',
      version INTEGER DEFAULT 1,
      capabilities JSONB NOT NULL,
      endpoint_url TEXT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE agent_registry ADD COLUMN IF NOT EXISTS provider TEXT;
    ALTER TABLE agent_registry ADD COLUMN IF NOT EXISTS model_id TEXT;
    ALTER TABLE agent_registry ADD COLUMN IF NOT EXISTS system_prompt TEXT;
    ALTER TABLE agent_registry ADD COLUMN IF NOT EXISTS sandbox_config_json JSONB;
    ALTER TABLE agent_registry ADD COLUMN IF NOT EXISTS skills_json JSONB;
    ALTER TABLE agent_registry ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'published';
    ALTER TABLE agent_registry ADD COLUMN IF NOT EXISTS version INTEGER DEFAULT 1;

    CREATE TABLE IF NOT EXISTS conversation_wakeups (
      wakeup_key TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL,
      run_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'processing',
      message_id TEXT,
      attempts INTEGER NOT NULL DEFAULT 1,
      last_error TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    -- 历史沙箱模型表（仅作为前向迁移来源保留，业务读写统一走 model_providers/model_definitions）
    CREATE TABLE IF NOT EXISTS sandbox_models (
      id TEXT PRIMARY KEY,
      data_json JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS sandbox_skills (
      id TEXT PRIMARY KEY,
      data_json JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS sandbox_playground_sessions (
      id TEXT PRIMARY KEY,
      agent_id TEXT NOT NULL,
      data_json JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS sandbox_connectors (
      id TEXT PRIMARY KEY,
      data_json JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    ALTER TABLE workflow_runs ADD COLUMN IF NOT EXISTS application_id TEXT;
    ALTER TABLE workflow_runs ADD COLUMN IF NOT EXISTS conversation_id TEXT;
    ALTER TABLE workflow_runs ADD COLUMN IF NOT EXISTS triggered_by_message_id TEXT;
    ALTER TABLE workflow_runs ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

    CREATE TABLE IF NOT EXISTS applications (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      icon TEXT,
      workflow_id TEXT NOT NULL REFERENCES workflows(id),
      published_version_id TEXT,
      main_agent_id TEXT,
      main_agent_prompt TEXT,
      status TEXT NOT NULL DEFAULT 'published',
      owner_id TEXT NOT NULL DEFAULT 'system',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE applications ADD COLUMN IF NOT EXISTS main_agent_id TEXT;
    ALTER TABLE applications ADD COLUMN IF NOT EXISTS main_agent_prompt TEXT;
    ALTER TABLE applications ADD COLUMN IF NOT EXISTS config_json JSONB;

    CREATE TABLE IF NOT EXISTS application_capabilities (
      id TEXT PRIMARY KEY,
      application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
      capability_type TEXT NOT NULL DEFAULT 'workflow',
      target_id TEXT NOT NULL,
      tool_alias TEXT,
      tool_description TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS app_cap_unique_idx
      ON application_capabilities(application_id, capability_type, target_id);

    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      pinned BOOLEAN NOT NULL DEFAULT FALSE,
      main_agent_session_code TEXT,
      created_by TEXT NOT NULL DEFAULT 'system',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE conversations ADD COLUMN IF NOT EXISTS main_agent_session_code TEXT;
    ALTER TABLE conversations ADD COLUMN IF NOT EXISTS pinned BOOLEAN NOT NULL DEFAULT FALSE;

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      run_id TEXT,
      metadata JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      display_name TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL DEFAULT 'end_user',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS attachments (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      message_id TEXT,
      name TEXT NOT NULL,
      mime_type TEXT NOT NULL DEFAULT 'text/plain',
      size_bytes INTEGER NOT NULL DEFAULT 0,
      content_text TEXT NOT NULL DEFAULT '',
      content_base64 TEXT,
      uploaded_by TEXT NOT NULL DEFAULT 'system',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE attachments ADD COLUMN IF NOT EXISTS content_base64 TEXT;
    ALTER TABLE attachments ADD COLUMN IF NOT EXISTS parse_status TEXT NOT NULL DEFAULT 'pending';
    ALTER TABLE attachments ADD COLUMN IF NOT EXISTS parsed_cache_json JSONB;

    CREATE TABLE IF NOT EXISTS model_providers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      protocol TEXT NOT NULL DEFAULT 'openai-compatible',
      base_url TEXT NOT NULL,
      logo TEXT NOT NULL DEFAULT '',
      api_key_env_ref TEXT NOT NULL DEFAULT '',
      api_key_encrypted TEXT,
      enabled BOOLEAN NOT NULL DEFAULT TRUE,
      status TEXT NOT NULL DEFAULT 'untested',
      last_tested_at TIMESTAMPTZ,
      last_error TEXT,
      asset_kind TEXT NOT NULL DEFAULT 'user',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE model_providers ADD COLUMN IF NOT EXISTS asset_kind TEXT NOT NULL DEFAULT 'user';
    ALTER TABLE model_providers ADD COLUMN IF NOT EXISTS logo TEXT NOT NULL DEFAULT '';

    CREATE TABLE IF NOT EXISTS model_definitions (
      id TEXT PRIMARY KEY,
      provider_id TEXT NOT NULL REFERENCES model_providers(id) ON DELETE CASCADE,
      model_id TEXT NOT NULL,
      name TEXT NOT NULL,
      brand TEXT NOT NULL DEFAULT 'custom',
      context_window INTEGER NOT NULL DEFAULT 65536,
      capabilities_json JSONB NOT NULL,
      default_params_json JSONB,
      enabled BOOLEAN NOT NULL DEFAULT TRUE,
      is_default BOOLEAN NOT NULL DEFAULT FALSE,
      source TEXT NOT NULL DEFAULT 'sandbox',
      discovered BOOLEAN NOT NULL DEFAULT FALSE,
      asset_kind TEXT NOT NULL DEFAULT 'user',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE model_definitions ADD COLUMN IF NOT EXISTS asset_kind TEXT NOT NULL DEFAULT 'user';

    CREATE TABLE IF NOT EXISTS model_provider_audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL DEFAULT 'system',
      actor_role TEXT NOT NULL DEFAULT 'system',
      action TEXT NOT NULL,
      provider_id TEXT,
      base_url_host TEXT,
      detail_json JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS model_provider_audit_logs_created_idx
      ON model_provider_audit_logs(created_at DESC);

    -- 前向迁移：将历史 sandbox_models 配置合并到统一的 model_providers/model_definitions，
    -- 保留原模型 ID 以兼容 Agent 的 modelConfigId 引用；幂等且不覆盖已存在的统一注册表记录。
    DO $$
    DECLARE
      rec RECORD;
      prov_id TEXT;
      prov_name TEXT;
      target_provider TEXT;
    BEGIN
      IF to_regclass('sandbox_models') IS NULL THEN
        RETURN;
      END IF;
      FOR rec IN SELECT id, data_json FROM sandbox_models LOOP
        IF rec.data_json IS NULL OR rec.data_json->>'baseUrl' IS NULL THEN
          CONTINUE;
        END IF;
        -- 优先复用已存在的同协议同端点供应商，避免历史迁移产生重复供应商
        SELECT id INTO prov_id
        FROM model_providers
        WHERE base_url = rec.data_json->>'baseUrl'
          AND protocol = CASE WHEN rec.data_json->>'provider' = 'deepseek' THEN 'deepseek' ELSE 'openai-compatible' END
        ORDER BY (id LIKE 'prov_legacy_%') ASC, created_at ASC
        LIMIT 1;
        IF prov_id IS NULL THEN
          prov_id := 'prov_legacy_' || substr(md5(coalesce(rec.data_json->>'provider', 'openai-compatible') || '|' || (rec.data_json->>'baseUrl')), 1, 10);
          prov_name := CASE
            WHEN rec.data_json->>'provider' = 'deepseek' THEN 'DeepSeek'
            ELSE 'OpenAI Compatible'
          END;
          INSERT INTO model_providers (
            id, name, protocol, base_url, api_key_env_ref, enabled, status, asset_kind, created_at, updated_at
          )
          VALUES (
            prov_id,
            prov_name,
            CASE WHEN rec.data_json->>'provider' = 'deepseek' THEN 'deepseek' ELSE 'openai-compatible' END,
            rec.data_json->>'baseUrl',
            coalesce(rec.data_json->>'apiKeyEnvRef', ''),
            TRUE,
            'untested',
            CASE WHEN rec.data_json->>'assetKind' = 'system' THEN 'system' ELSE 'user' END,
            NOW(),
            NOW()
          )
          ON CONFLICT (id) DO NOTHING;
        END IF;

        INSERT INTO model_definitions (
          id, provider_id, model_id, name, brand, context_window, capabilities_json,
          default_params_json, enabled, is_default, source, discovered, asset_kind, created_at, updated_at
        )
        VALUES (
          rec.id,
          prov_id,
          coalesce(rec.data_json->>'model', rec.id),
          coalesce(rec.data_json->>'name', rec.id),
          CASE WHEN rec.data_json->>'provider' = 'deepseek' THEN 'deepseek' ELSE 'custom' END,
          65536,
          jsonb_build_object(
            'vision', FALSE,
            'tools', TRUE,
            'reasoning', (coalesce(rec.data_json->>'model', '') ~* '(reasoner|r1|o1|o3|o4|thinking)'),
            'structuredOutput', TRUE
          ),
          jsonb_strip_nulls(jsonb_build_object(
            'temperature', rec.data_json->'temperature',
            'maxTokens', rec.data_json->'maxTokens'
          )),
          TRUE,
          coalesce((rec.data_json->>'isDefault')::boolean, FALSE),
          'sandbox',
          FALSE,
          CASE WHEN rec.data_json->>'assetKind' = 'system' THEN 'system' ELSE 'user' END,
          NOW(),
          NOW()
        )
        ON CONFLICT (id) DO NOTHING;
      END LOOP;

      -- 合并历史上已产生的重复 legacy 供应商：模型迁移到同协议同端点的现有供应商后清理空壳
      FOR rec IN SELECT id, base_url, protocol FROM model_providers WHERE id LIKE 'prov_legacy_%' LOOP
        SELECT id INTO target_provider
        FROM model_providers
        WHERE id <> rec.id AND base_url = rec.base_url AND protocol = rec.protocol
        ORDER BY (id LIKE 'prov_legacy_%') ASC, created_at ASC
        LIMIT 1;
        IF target_provider IS NOT NULL THEN
          UPDATE model_definitions SET provider_id = target_provider WHERE provider_id = rec.id;
          DELETE FROM model_providers WHERE id = rec.id;
        END IF;
      END LOOP;

      -- 承载系统内置模型的供应商必须归属系统资产，确保 bootstrap:native 幂等安装与系统资产保护一致
      UPDATE model_providers p
      SET asset_kind = 'system', updated_at = NOW()
      WHERE p.asset_kind <> 'system'
        AND EXISTS (
          SELECT 1 FROM model_definitions m
          WHERE m.provider_id = p.id AND m.asset_kind = 'system'
        );
    END $$;

    -- 为历史供应商补充品牌 Logo 默认值（已有自定义 Logo 不覆盖）
    UPDATE model_providers
    SET logo = CASE
      WHEN protocol = 'deepseek' OR lower(name) LIKE '%deepseek%' THEN '/logos/providers/deepseek.svg'
      WHEN protocol = 'openai' OR lower(name) LIKE '%openai%' THEN '/logos/providers/openai.svg'
      WHEN protocol = 'anthropic' OR lower(name) LIKE '%anthropic%' OR lower(name) LIKE '%claude%' THEN '/logos/providers/anthropic.svg'
      WHEN protocol = 'google' OR lower(name) LIKE '%google%' OR lower(name) LIKE '%gemini%' THEN '/logos/providers/google.svg'
      WHEN lower(name) LIKE '%qwen%' OR lower(name) LIKE '%dashscope%' OR lower(name) LIKE '%通义%' THEN '/logos/providers/qwen.svg'
      ELSE logo
    END
    WHERE logo IS NULL OR logo = '';

    CREATE TABLE IF NOT EXISTS avatar_assets (
      id TEXT PRIMARY KEY,
      mime_type TEXT NOT NULL,
      data_base64 TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    -- Performance indexes aligned with query predicates & sort orders
    CREATE INDEX IF NOT EXISTS workflows_status_updated_idx
      ON workflows(status, updated_at DESC);
    CREATE INDEX IF NOT EXISTS wf_versions_wf_ver_idx
      ON workflow_versions(workflow_id, version_number DESC);
    CREATE INDEX IF NOT EXISTS wf_runs_started_at_idx
      ON workflow_runs(started_at DESC);
    CREATE INDEX IF NOT EXISTS wf_runs_wf_started_idx
      ON workflow_runs(workflow_id, started_at DESC);
    CREATE INDEX IF NOT EXISTS wf_runs_source_status_started_idx
      ON workflow_runs(trigger_source, status, started_at DESC);
    CREATE INDEX IF NOT EXISTS wf_runs_conversation_started_idx
      ON workflow_runs(conversation_id, started_at DESC);
    CREATE INDEX IF NOT EXISTS node_attempts_exec_idx
      ON node_attempts(node_execution_id);
    CREATE INDEX IF NOT EXISTS artifacts_run_created_idx
      ON artifacts(run_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS human_tasks_status_created_idx
      ON human_tasks(status, created_at DESC);
    CREATE INDEX IF NOT EXISTS human_tasks_run_created_idx
      ON human_tasks(run_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS applications_status_updated_idx
      ON applications(status, updated_at DESC);
    CREATE INDEX IF NOT EXISTS applications_workflow_idx
      ON applications(workflow_id);
    CREATE INDEX IF NOT EXISTS conversations_app_updated_idx
      ON conversations(application_id, updated_at DESC);
    CREATE INDEX IF NOT EXISTS messages_conv_created_idx
      ON messages(conversation_id, created_at ASC);
    CREATE INDEX IF NOT EXISTS attachments_conv_created_idx
      ON attachments(conversation_id, created_at DESC);

    -- 前向迁移：早期版本使用无时区 TIMESTAMP，且同一列混有两种写入来源：
    -- DEFAULT NOW() 写入数据库会话时区墙钟；Drizzle 的 new Date() 序列化为带 Z 的 UTC 字符串后，
    -- 被无时区列截断为 UTC 墙钟。必须按列/行还原真实写入来源，不能统一按会话时区解释。
    -- 迁移幂等；执行后再读写都按真实时刻往返，不再依赖会话时区。
    DO $$
    DECLARE
      col RECORD;
      pair RECORD;
      tz TEXT := current_setting('TimeZone');
    BEGIN
      -- 1) execution_snapshots.updated_at 混有插入默认值与后续 new Date() 更新：
      --    优先用所属 run 最新事件（ISO UTC 文本）还原真实时刻；无事件时按插入默认的会话墙钟回退。
      IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'execution_snapshots'
          AND column_name = 'updated_at'
          AND data_type = 'timestamp without time zone'
      ) THEN
        UPDATE execution_snapshots es
        SET updated_at = COALESCE(
          (
            SELECT (e.timestamp)::timestamptz AT TIME ZONE 'UTC'
            FROM execution_events e
            WHERE e.run_id = es.run_id
            ORDER BY e.seq DESC
            LIMIT 1
          ),
          (es.updated_at AT TIME ZONE tz) AT TIME ZONE 'UTC'
        );
      END IF;

      -- 2) 成对 updated_at 必须先于 created_at 转换：仍等于 created_at 说明插入后从未被 Drizzle 更新，
      --    保持会话墙钟；否则说明被 new Date() 更新过，按 UTC 墙钟解释。
      FOR pair IN
        SELECT * FROM (VALUES
          ('workflows', 'updated_at'),
          ('applications', 'updated_at'),
          ('conversations', 'updated_at'),
          ('users', 'updated_at')
        ) AS p(tbl, col)
      LOOP
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = current_schema()
            AND table_name = pair.tbl
            AND column_name = pair.col
            AND data_type = 'timestamp without time zone'
        ) THEN
          EXECUTE format(
            'ALTER TABLE %I ALTER COLUMN %I TYPE TIMESTAMPTZ USING CASE WHEN %I = created_at THEN %I AT TIME ZONE %L ELSE %I AT TIME ZONE ''UTC'' END',
            pair.tbl,
            pair.col,
            pair.col,
            pair.col,
            tz,
            pair.col
          );
        END IF;
      END LOOP;

      -- 3) 其余旧列按唯一写入来源转换：显式 new Date() 写入的列按 UTC，DEFAULT NOW() 写入的列按会话时区。
      FOR col IN
        SELECT table_name, column_name
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND data_type = 'timestamp without time zone'
          AND table_name IN (
            'workflows', 'workflow_versions', 'workflow_runs', 'node_executions',
            'node_attempts', 'execution_snapshots', 'session_bindings', 'artifacts',
            'human_tasks', 'agent_registry', 'applications', 'conversations',
            'messages', 'users', 'attachments'
          )
      LOOP
        IF (col.table_name = 'workflow_runs' AND col.column_name = 'finished_at')
          OR (col.table_name = 'node_executions' AND col.column_name = 'finished_at')
          OR (col.table_name = 'human_tasks' AND col.column_name = 'resolved_at')
          OR (col.table_name = 'session_bindings' AND col.column_name = 'lock_expires_at')
          OR (col.table_name = 'agent_registry' AND col.column_name = 'updated_at')
          OR (col.table_name = 'execution_snapshots' AND col.column_name = 'updated_at')
        THEN
          EXECUTE format(
            'ALTER TABLE %I ALTER COLUMN %I TYPE TIMESTAMPTZ USING %I AT TIME ZONE ''UTC''',
            col.table_name,
            col.column_name,
            col.column_name
          );
        ELSE
          EXECUTE format(
            'ALTER TABLE %I ALTER COLUMN %I TYPE TIMESTAMPTZ USING %I AT TIME ZONE %L',
            col.table_name,
            col.column_name,
            col.column_name,
            tz
          );
        END IF;
      END LOOP;
    END $$;
  `);
}
