// 这个文件用于处理数据库启动时的补列、默认数据和词典导入。
import fs from 'node:fs'

import Database from 'better-sqlite3'
import { buildPresetTemplateId, isPresetAiProviderType, listAiProviderPresets } from '../modules/ai/provider-presets'

const defaultMathTags = [
  '函数',
  '极限',
  '函数的连续性',
  '导数与微分',
  '微分中值定理',
  '导数的应用',
  '不定积分',
  '定积分',
  '反常积分',
  '定积分的应用',
  '微分方程',
  '多元函数的基本概念',
  '多元函数的微分法',
  '多元函数的极值与最值',
  '二重积分',
]

export function ensureAiTemplateColumns(db: Database.Database) {
  const columns = db.prepare('PRAGMA table_info(ai_templates)').all() as Array<{ name: string }>
  const columnNames = new Set(columns.map((column) => column.name))

  if (!columnNames.has('provider_type')) {
    db.exec("ALTER TABLE ai_templates ADD COLUMN provider_type TEXT NOT NULL DEFAULT 'openai-compatible'")
  }

  if (!columnNames.has('supports_structured_outputs')) {
    db.exec('ALTER TABLE ai_templates ADD COLUMN supports_structured_outputs INTEGER NOT NULL DEFAULT 0')
  }

  if (!columnNames.has('default_model')) {
    db.exec("ALTER TABLE ai_templates ADD COLUMN default_model TEXT NOT NULL DEFAULT ''")
  }

  const modelsJsonRows = db.prepare('SELECT id, models_json FROM ai_templates').all() as Array<{ id: string; models_json: string }>
  const updateModelsJson = db.prepare('UPDATE ai_templates SET models_json = @models_json WHERE id = @id')

  for (const row of modelsJsonRows) {
    let parsed: unknown

    try {
      parsed = JSON.parse(row.models_json)
    } catch {
      continue
    }

    if (!Array.isArray(parsed)) {
      continue
    }

    let changed = false
    const normalized = parsed.map((item) => {
      if (typeof item === 'string') {
        changed = true
        return {
          id: item,
          supportsStructuredOutputs: false,
        }
      }

      if (typeof item !== 'object' || item === null) {
        return item
      }

      const nextItem = item as Record<string, unknown>

      return nextItem
    })

    if (changed) {
      updateModelsJson.run({
        id: row.id,
        models_json: JSON.stringify(normalized),
      })
    }
  }

  db.exec(`
    UPDATE ai_templates
    SET default_model = json_extract(models_json, '$[0]')
    WHERE default_model = ''
      AND json_extract(models_json, '$[0]') IS NOT NULL
  `)

  const insertPresetTemplate = db.prepare(`
    INSERT OR IGNORE INTO ai_templates (
      id,
      provider_type,
      name,
      base_url,
      api_key,
      models_json,
      default_model,
      stream,
      supports_structured_outputs
    )
    VALUES (
      @id,
      @provider_type,
      @name,
      @base_url,
      @api_key,
      @models_json,
      @default_model,
      @stream,
      @supports_structured_outputs
    )
  `)

  for (const preset of listAiProviderPresets()) {
    if (!isPresetAiProviderType(preset.type)) {
      continue
    }

    insertPresetTemplate.run({
      id: buildPresetTemplateId(preset.type),
      provider_type: preset.type,
      name: preset.name,
      base_url: preset.baseUrl,
      api_key: '',
      models_json: '[]',
      default_model: '',
      stream: preset.stream ? 1 : 0,
      supports_structured_outputs: 0,
    })
  }
}

export function ensureAiApiBindingsTable(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ai_api_bindings (
      binding_key TEXT PRIMARY KEY,
      api_key TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT ''
    )
  `)

  const now = new Date().toISOString()
  const insertBinding = db.prepare(`
    INSERT OR IGNORE INTO ai_api_bindings (binding_key, api_key, updated_at)
    VALUES (@binding_key, @api_key, @updated_at)
  `)

  insertBinding.run({
    binding_key: 'tavily',
    api_key: '',
    updated_at: now,
  })

  insertBinding.run({
    binding_key: 'mineru',
    api_key: '',
    updated_at: now,
  })

  insertBinding.run({
    binding_key: 'maimemo',
    api_key: '',
    updated_at: now,
  })

  const tavilyBinding = db
    .prepare('SELECT api_key FROM ai_api_bindings WHERE binding_key = ?')
    .get('tavily') as { api_key: string } | undefined

  if (tavilyBinding?.api_key?.trim()) {
    return
  }

  if (!db.prepare("SELECT 1 FROM pragma_table_info('ai_templates') WHERE name = 'tavily_api_key'").get()) {
    return
  }

  const legacyTemplate = db
    .prepare(`
        SELECT tavily_api_key
        FROM ai_templates
        WHERE tavily_api_key != ''
        ORDER BY name ASC
        LIMIT 1
      `)
    .get() as { tavily_api_key: string } | undefined

  if (!legacyTemplate?.tavily_api_key?.trim()) {
    return
  }

  db.prepare(`
    UPDATE ai_api_bindings
    SET api_key = @api_key,
        updated_at = @updated_at
    WHERE binding_key = @binding_key
  `).run({
    binding_key: 'tavily',
    api_key: legacyTemplate.tavily_api_key.trim(),
    updated_at: now,
  })
}

export function ensureAiMcpServersTable(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ai_mcp_servers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      enabled INTEGER NOT NULL DEFAULT 1,
      allowed_tools_json TEXT NOT NULL DEFAULT '[]',
      discovered_tools_json TEXT NOT NULL DEFAULT '[]',
      raw_config_text TEXT NOT NULL DEFAULT '',
      config_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `)

  const columns = db.prepare('PRAGMA table_info(ai_mcp_servers)').all() as Array<{ name: string }>
  const columnNames = new Set(columns.map((column) => column.name))

  if (!columnNames.has('allowed_tools_json')) {
    db.exec("ALTER TABLE ai_mcp_servers ADD COLUMN allowed_tools_json TEXT NOT NULL DEFAULT '[]'")
  }

  if (!columnNames.has('discovered_tools_json')) {
    db.exec("ALTER TABLE ai_mcp_servers ADD COLUMN discovered_tools_json TEXT NOT NULL DEFAULT '[]'")
  }

  if (!columnNames.has('raw_config_text')) {
    db.exec("ALTER TABLE ai_mcp_servers ADD COLUMN raw_config_text TEXT NOT NULL DEFAULT ''")
  }
}

export function ensureAiFeatureBindingColumns(db: Database.Database) {
  const columns = db.prepare('PRAGMA table_info(ai_feature_bindings)').all() as Array<{ name: string }>
  const columnNames = new Set(columns.map((column) => column.name))

  if (!columnNames.has('temperature')) {
    db.exec('ALTER TABLE ai_feature_bindings ADD COLUMN temperature REAL NOT NULL DEFAULT 0.7')
  }

  if (!columnNames.has('timeout_ms')) {
    db.exec('ALTER TABLE ai_feature_bindings ADD COLUMN timeout_ms INTEGER NOT NULL DEFAULT 30000')
  }
}

export function ensureMathItemColumns(db: Database.Database) {
  const columns = db.prepare('PRAGMA table_info(math_items)').all() as Array<{ name: string }>
  const columnNames = new Set(columns.map((column) => column.name))

  if (!columnNames.has('recorded_at')) {
    db.exec("ALTER TABLE math_items ADD COLUMN recorded_at TEXT NOT NULL DEFAULT ''")
  }

  db.exec(`
    UPDATE math_items
    SET recorded_at = created_at
    WHERE recorded_at = ''
  `)
}

export function ensureCalendarEventColumns(db: Database.Database) {
  const columns = db.prepare('PRAGMA table_info(calendar_events)').all() as Array<{ name: string }>
  const columnNames = new Set(columns.map((column) => column.name))

  if (!columnNames.has('tag')) {
    db.exec("ALTER TABLE calendar_events ADD COLUMN tag TEXT NOT NULL DEFAULT '日程'")
  }
}

export function ensureGraduateDictionary(db: Database.Database, graduateSqlFile: string) {
  const graduateTable = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'graduate'")
    .get() as { name: string } | undefined

  if (graduateTable) {
    return
  }

  if (!fs.existsSync(graduateSqlFile)) {
    throw new Error(`未找到词典 SQL 文件：${graduateSqlFile}`)
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS graduate (
      word TEXT,
      translate TEXT
    );
  `)

  const sql = fs.readFileSync(graduateSqlFile, 'utf-8')
  const statements = sql
    .split(/;\s*\r?\n/)
    .map((item) => item.trim())
    .filter((item) => item.startsWith('INSERT INTO graduate'))

  if (statements.length === 0) {
    throw new Error('词典 SQL 中没有找到可导入的单词数据。')
  }

  const insertMany = db.transaction((items: string[]) => {
    for (const statement of items) {
      db.exec(`${statement};`)
    }
  })

  insertMany(statements)
}

export function ensureEnglishAiDictionaryTable(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS english_ai_dictionary (
      word TEXT PRIMARY KEY,
      translate TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `)
}

export function ensureMathDefaultTags(db: Database.Database) {
  const insertTag = db.prepare(`
      INSERT OR IGNORE INTO math_tags (id, name, sort, created_at)
      VALUES (@id, @name, @sort, @created_at)
    `)
  const now = new Date().toISOString()

  const insertMany = db.transaction(() => {
    defaultMathTags.forEach((name, index) => {
      insertTag.run({
        id: `math-tag-${index + 1}`,
        name,
        sort: index + 1,
        created_at: now,
      })
    })
  })

  insertMany()
}

export function ensureBookshelfBookColumns(db: Database.Database) {
  const columns = db.prepare('PRAGMA table_info(bookshelf_books)').all() as Array<{ name: string }>
  const columnNames = new Set(columns.map((column) => column.name))

  if (!columnNames.has('current_page')) {
    db.exec('ALTER TABLE bookshelf_books ADD COLUMN current_page INTEGER NOT NULL DEFAULT 1')
  }

  if (!columnNames.has('cover_offset')) {
    db.exec('ALTER TABLE bookshelf_books ADD COLUMN cover_offset INTEGER NOT NULL DEFAULT 0')
  }

  if (!columnNames.has('answer_page')) {
    db.exec('ALTER TABLE bookshelf_books ADD COLUMN answer_page INTEGER')
  }

  if (!columnNames.has('prefer_corrected_page_jump')) {
    db.exec('ALTER TABLE bookshelf_books ADD COLUMN prefer_corrected_page_jump INTEGER NOT NULL DEFAULT 0')
  }

  db.exec(`
    UPDATE bookshelf_books
    SET current_page = 1
    WHERE current_page < 1
  `)
}

export function ensureBookshelfBookReadingSessionsTable(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS bookshelf_book_reading_sessions (
      book_id TEXT NOT NULL,
      slot TEXT NOT NULL,
      current_page INTEGER NOT NULL DEFAULT 1,
      cover_offset INTEGER NOT NULL DEFAULT 0,
      prefer_corrected_page_jump INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (book_id, slot),
      FOREIGN KEY (book_id) REFERENCES bookshelf_books(id) ON DELETE CASCADE
    )
  `)

  db.exec(`
    INSERT OR IGNORE INTO bookshelf_book_reading_sessions (
      book_id,
      slot,
      current_page,
      cover_offset,
      prefer_corrected_page_jump,
      created_at,
      updated_at
    )
    SELECT
      id,
      'main',
      current_page,
      cover_offset,
      prefer_corrected_page_jump,
      created_at,
      updated_at
    FROM bookshelf_books
  `)
}

export function ensureBookshelfReaderAssistantSessionsTable(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS bookshelf_reader_assistant_sessions (
      book_id TEXT NOT NULL,
      slot TEXT NOT NULL CHECK (slot IN ('main', 'copy')),
      session_id TEXT NOT NULL DEFAULT '',
      messages_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL,
      PRIMARY KEY (book_id, slot),
      FOREIGN KEY (book_id) REFERENCES bookshelf_books(id) ON DELETE CASCADE
    )
  `)
}

export function ensureBookshelfMineruTables(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS bookshelf_mineru_jobs (
      book_id TEXT PRIMARY KEY,
      state TEXT NOT NULL,
      pages_json_path TEXT NOT NULL DEFAULT '',
      error_message TEXT NOT NULL DEFAULT '',
      total_pages INTEGER NOT NULL DEFAULT 0,
      completed_pages INTEGER NOT NULL DEFAULT 0,
      total_chunks INTEGER NOT NULL DEFAULT 0,
      completed_chunks INTEGER NOT NULL DEFAULT 0,
      started_at TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT '',
      finished_at TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (book_id) REFERENCES bookshelf_books(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS bookshelf_mineru_job_chunks (
      id TEXT PRIMARY KEY,
      book_id TEXT NOT NULL,
      chunk_index INTEGER NOT NULL,
      page_start INTEGER NOT NULL,
      page_end INTEGER NOT NULL,
      state TEXT NOT NULL,
      batch_id TEXT NOT NULL DEFAULT '',
      upload_url TEXT NOT NULL DEFAULT '',
      upload_url_expires_at TEXT NOT NULL DEFAULT '',
      full_zip_url TEXT NOT NULL DEFAULT '',
      error_message TEXT NOT NULL DEFAULT '',
      extracted_pages INTEGER NOT NULL DEFAULT 0,
      total_pages INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (book_id) REFERENCES bookshelf_books(id) ON DELETE CASCADE,
      UNIQUE (book_id, chunk_index)
    );
  `)

  const columns = db.prepare('PRAGMA table_info(bookshelf_mineru_job_chunks)').all() as Array<{ name: string }>
  const columnNames = new Set(columns.map((column) => column.name))

  if (!columnNames.has('upload_url')) {
    db.exec("ALTER TABLE bookshelf_mineru_job_chunks ADD COLUMN upload_url TEXT NOT NULL DEFAULT ''")
  }

  if (!columnNames.has('upload_url_expires_at')) {
    db.exec("ALTER TABLE bookshelf_mineru_job_chunks ADD COLUMN upload_url_expires_at TEXT NOT NULL DEFAULT ''")
  }

  if (!columnNames.has('full_zip_url')) {
    db.exec("ALTER TABLE bookshelf_mineru_job_chunks ADD COLUMN full_zip_url TEXT NOT NULL DEFAULT ''")
  }
}

export function ensureBookshelfNotebookColumns(db: Database.Database) {
  const columns = db.prepare('PRAGMA table_info(bookshelf_notebooks)').all() as Array<{ name: string }>
  const columnNames = new Set(columns.map((column) => column.name))

  if (!columnNames.has('uagent_read_enabled')) {
    db.exec('ALTER TABLE bookshelf_notebooks ADD COLUMN uagent_read_enabled INTEGER NOT NULL DEFAULT 0')
  }
}

export function ensureMathSolverColumns(db: Database.Database) {
  const sessionColumns = db.prepare('PRAGMA table_info(math_solver_sessions)').all() as Array<{ name: string }>
  const sessionColumnNames = new Set(sessionColumns.map((column) => column.name))

  if (!sessionColumnNames.has('supports_vision')) {
    db.exec('ALTER TABLE math_solver_sessions ADD COLUMN supports_vision INTEGER NOT NULL DEFAULT 0')
  }
}

export function ensureUAgentColumns(db: Database.Database) {
  const sessionColumns = db.prepare('PRAGMA table_info(uagent_sessions)').all() as Array<{ name: string }>
  const sessionColumnNames = new Set(sessionColumns.map((column) => column.name))

  if (!sessionColumnNames.has('approval_mode')) {
    db.exec("ALTER TABLE uagent_sessions ADD COLUMN approval_mode TEXT NOT NULL DEFAULT 'review'")
  }

  if (!sessionColumnNames.has('project_id')) {
    db.exec('ALTER TABLE uagent_sessions ADD COLUMN project_id TEXT REFERENCES uagent_projects(id) ON DELETE SET NULL')
  }

  if (!sessionColumnNames.has('todo_json')) {
    db.exec("ALTER TABLE uagent_sessions ADD COLUMN todo_json TEXT NOT NULL DEFAULT '[]'")
  }

  if (!sessionColumnNames.has('template_id')) {
    db.exec("ALTER TABLE uagent_sessions ADD COLUMN template_id TEXT NOT NULL DEFAULT ''")
  }

  if (!sessionColumnNames.has('model')) {
    db.exec("ALTER TABLE uagent_sessions ADD COLUMN model TEXT NOT NULL DEFAULT ''")
  }

  if (!sessionColumnNames.has('last_run_id')) {
    db.exec("ALTER TABLE uagent_sessions ADD COLUMN last_run_id TEXT NOT NULL DEFAULT ''")
  }

  if (!sessionColumnNames.has('last_run_status')) {
    db.exec("ALTER TABLE uagent_sessions ADD COLUMN last_run_status TEXT NOT NULL DEFAULT ''")
  }

  const runColumns = db.prepare('PRAGMA table_info(uagent_runs)').all() as Array<{ name: string }>
  const runColumnNames = new Set(runColumns.map((column) => column.name))

  if (!runColumnNames.has('output_file')) {
    db.exec("ALTER TABLE uagent_runs ADD COLUMN output_file TEXT NOT NULL DEFAULT ''")
  }

  if (!runColumnNames.has('output_offset')) {
    db.exec('ALTER TABLE uagent_runs ADD COLUMN output_offset INTEGER NOT NULL DEFAULT 0')
  }

  if (!runColumnNames.has('step_count')) {
    db.exec('ALTER TABLE uagent_runs ADD COLUMN step_count INTEGER NOT NULL DEFAULT 0')
  }

  const taskColumns = db.prepare('PRAGMA table_info(uagent_schedule_tasks)').all() as Array<{ name: string }>
  const taskColumnNames = new Set(taskColumns.map((column) => column.name))

  if (taskColumns.length === 0) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS uagent_schedule_tasks (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        schedule_type TEXT NOT NULL,
        time_hm TEXT NOT NULL DEFAULT '',
        weekday INTEGER NOT NULL DEFAULT -1,
        prompt TEXT NOT NULL DEFAULT '',
        enabled INTEGER NOT NULL DEFAULT 1,
        last_run_day TEXT NOT NULL DEFAULT '',
        last_session_id TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `)
  }

  if (!taskColumnNames.has('time_hm')) {
    db.exec("ALTER TABLE uagent_schedule_tasks ADD COLUMN time_hm TEXT NOT NULL DEFAULT ''")
  }

  if (!taskColumnNames.has('weekday')) {
    db.exec('ALTER TABLE uagent_schedule_tasks ADD COLUMN weekday INTEGER NOT NULL DEFAULT -1')
  }

  if (!taskColumnNames.has('prompt')) {
    db.exec("ALTER TABLE uagent_schedule_tasks ADD COLUMN prompt TEXT NOT NULL DEFAULT ''")
  }

  if (!taskColumnNames.has('enabled')) {
    db.exec('ALTER TABLE uagent_schedule_tasks ADD COLUMN enabled INTEGER NOT NULL DEFAULT 1')
  }

  if (!taskColumnNames.has('last_run_day')) {
    db.exec("ALTER TABLE uagent_schedule_tasks ADD COLUMN last_run_day TEXT NOT NULL DEFAULT ''")
  }

  if (!taskColumnNames.has('last_session_id')) {
    db.exec("ALTER TABLE uagent_schedule_tasks ADD COLUMN last_session_id TEXT NOT NULL DEFAULT ''")
  }
}
