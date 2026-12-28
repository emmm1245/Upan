// 这个文件用于定义数据库基础表结构和元信息表。
import Database from 'better-sqlite3'

export function createCoreTables(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ai_templates (
      id TEXT PRIMARY KEY,
      provider_type TEXT NOT NULL DEFAULT 'openai-compatible',
      name TEXT NOT NULL,
      base_url TEXT NOT NULL,
      api_key TEXT NOT NULL,
      models_json TEXT NOT NULL,
      default_model TEXT NOT NULL DEFAULT '',
      stream INTEGER NOT NULL DEFAULT 1,
      supports_structured_outputs INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS ai_feature_bindings (
      feature_key TEXT PRIMARY KEY,
      template_id TEXT NOT NULL,
      model TEXT NOT NULL,
      temperature REAL NOT NULL DEFAULT 0.7,
      timeout_ms INTEGER NOT NULL DEFAULT 30000,
      FOREIGN KEY (template_id) REFERENCES ai_templates(id)
    );

    CREATE TABLE IF NOT EXISTS ai_api_bindings (
      binding_key TEXT PRIMARY KEY,
      api_key TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT ''
    );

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
    );

    CREATE TABLE IF NOT EXISTS english_words (
      id TEXT PRIMARY KEY,
      word TEXT NOT NULL,
      translate_snapshot TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS english_articles (
      id TEXT PRIMARY KEY,
      topic TEXT NOT NULL,
      english_content TEXT NOT NULL,
      chinese_content TEXT NOT NULL,
      word_count INTEGER NOT NULL DEFAULT 0,
      selected_words_json TEXT NOT NULL,
      selected_dates_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS english_word_reviews (
      word TEXT PRIMARY KEY,
      translate_snapshot TEXT NOT NULL DEFAULT '',
      level INTEGER NOT NULL DEFAULT 0,
      interval_days INTEGER NOT NULL DEFAULT 1,
      next_review_at TEXT NOT NULL,
      last_reviewed_at TEXT NOT NULL DEFAULT '',
      review_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS english_ai_dictionary (
      word TEXT PRIMARY KEY,
      translate TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS math_tags (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      sort INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS math_items (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      content_md TEXT NOT NULL,
      answer_md TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL,
      recorded_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS math_item_tags (
      item_id TEXT NOT NULL,
      tag_id TEXT NOT NULL,
      PRIMARY KEY (item_id, tag_id),
      FOREIGN KEY (item_id) REFERENCES math_items(id) ON DELETE CASCADE,
      FOREIGN KEY (tag_id) REFERENCES math_tags(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS math_review_stats (
      item_id TEXT PRIMARY KEY,
      repetitions INTEGER NOT NULL DEFAULT 0,
      interval_days INTEGER NOT NULL DEFAULT 0,
      ease_factor REAL NOT NULL DEFAULT 2.5,
      next_review_at TEXT,
      last_reviewed_at TEXT,
      last_quality INTEGER,
      FOREIGN KEY (item_id) REFERENCES math_items(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS study_modules (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      kind TEXT NOT NULL DEFAULT 'generic',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS generic_tags (
      id TEXT PRIMARY KEY,
      module_id TEXT NOT NULL,
      name TEXT NOT NULL,
      sort INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      UNIQUE (module_id, name),
      FOREIGN KEY (module_id) REFERENCES study_modules(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS generic_items (
      id TEXT PRIMARY KEY,
      module_id TEXT NOT NULL,
      type TEXT NOT NULL,
      content_md TEXT NOT NULL,
      answer_md TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL,
      recorded_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (module_id) REFERENCES study_modules(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS generic_item_tags (
      item_id TEXT NOT NULL,
      tag_id TEXT NOT NULL,
      PRIMARY KEY (item_id, tag_id),
      FOREIGN KEY (item_id) REFERENCES generic_items(id) ON DELETE CASCADE,
      FOREIGN KEY (tag_id) REFERENCES generic_tags(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_generic_items_module_type_recorded
    ON generic_items(module_id, type, recorded_at DESC, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_generic_tags_module_sort
    ON generic_tags(module_id, sort ASC, created_at ASC);

    CREATE TABLE IF NOT EXISTS bookshelf_books (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      file_name TEXT NOT NULL,
      file_path TEXT NOT NULL,
      thumbnail_path TEXT NOT NULL,
      page_count INTEGER NOT NULL DEFAULT 1,
      current_page INTEGER NOT NULL DEFAULT 1,
      cover_offset INTEGER NOT NULL DEFAULT 0,
      answer_page INTEGER,
      prefer_corrected_page_jump INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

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
    );

    CREATE TABLE IF NOT EXISTS bookshelf_reader_assistant_sessions (
      book_id TEXT NOT NULL,
      slot TEXT NOT NULL CHECK (slot IN ('main', 'copy')),
      session_id TEXT NOT NULL DEFAULT '',
      messages_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL,
      PRIMARY KEY (book_id, slot),
      FOREIGN KEY (book_id) REFERENCES bookshelf_books(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS bookshelf_pdf_text_annotations (
      id TEXT PRIMARY KEY,
      book_id TEXT NOT NULL,
      page_number INTEGER NOT NULL,
      x_ratio REAL NOT NULL CHECK (x_ratio >= 0 AND x_ratio <= 1),
      y_ratio REAL NOT NULL CHECK (y_ratio >= 0 AND y_ratio <= 1),
      content TEXT NOT NULL,
      font_size TEXT NOT NULL CHECK (font_size IN ('small', 'medium', 'large')),
      color TEXT NOT NULL CHECK (color IN ('black', 'red', 'blue')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (book_id) REFERENCES bookshelf_books(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_bookshelf_pdf_text_annotations_book_page
    ON bookshelf_pdf_text_annotations(book_id, page_number, created_at);

    CREATE TABLE IF NOT EXISTS bookshelf_pdf_sticky_notes (
      id TEXT PRIMARY KEY,
      book_id TEXT NOT NULL,
      page_number INTEGER NOT NULL,
      x_ratio REAL NOT NULL CHECK (x_ratio >= 0 AND x_ratio <= 1),
      y_ratio REAL NOT NULL CHECK (y_ratio >= 0 AND y_ratio <= 1),
      color TEXT NOT NULL CHECK (color IN ('red', 'yellow', 'blue', 'green')),
      content TEXT NOT NULL DEFAULT '',
      preview TEXT NOT NULL DEFAULT '便利贴',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (book_id) REFERENCES bookshelf_books(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_bookshelf_pdf_sticky_notes_book_page
    ON bookshelf_pdf_sticky_notes(book_id, page_number, created_at);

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

    CREATE TABLE IF NOT EXISTS bookshelf_notebooks (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      root_path TEXT NOT NULL UNIQUE,
      uagent_read_enabled INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bookshelf_note_nodes (
      id TEXT PRIMARY KEY,
      notebook_id TEXT NOT NULL,
      parent_id TEXT,
      type TEXT NOT NULL,
      name TEXT NOT NULL,
      relative_path TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (notebook_id, relative_path),
      FOREIGN KEY (notebook_id) REFERENCES bookshelf_notebooks(id) ON DELETE CASCADE,
      FOREIGN KEY (parent_id) REFERENCES bookshelf_note_nodes(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS math_solver_sessions (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      feature_key TEXT NOT NULL,
      template_id TEXT NOT NULL,
      model TEXT NOT NULL,
      supports_vision INTEGER NOT NULL DEFAULT 0,
      last_message_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS math_solver_messages (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      role TEXT NOT NULL,
      parts_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'done',
      error_message TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (session_id) REFERENCES math_solver_sessions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS math_solver_attachments (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      message_id TEXT NOT NULL,
      type TEXT NOT NULL,
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_path TEXT NOT NULL,
      file_size INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (session_id) REFERENCES math_solver_sessions(id) ON DELETE CASCADE,
      FOREIGN KEY (message_id) REFERENCES math_solver_messages(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS uagent_projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      instructions TEXT NOT NULL DEFAULT '',
      memory TEXT NOT NULL DEFAULT '',
      mode TEXT NOT NULL DEFAULT 'review',
      external INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS uagent_project_folders (
      project_id TEXT PRIMARY KEY REFERENCES uagent_projects(id) ON DELETE CASCADE,
      root TEXT NOT NULL,
      identity TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS uagent_file_versions (
      id INTEGER PRIMARY KEY,
      scope TEXT NOT NULL,
      path TEXT NOT NULL,
      content BLOB NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_uagent_versions ON uagent_file_versions(scope, path, id);

    CREATE TABLE IF NOT EXISTS uagent_read_grants (
      id TEXT PRIMARY KEY,
      scope TEXT NOT NULL,
      target TEXT NOT NULL,
      directory INTEGER NOT NULL,
      identity TEXT NOT NULL,
      UNIQUE(scope,target)
    );

    CREATE TABLE IF NOT EXISTS uagent_files (
      scope TEXT NOT NULL,
      path TEXT NOT NULL,
      content BLOB NOT NULL,
      media TEXT NOT NULL,
      revision TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (scope, path)
    );

    CREATE TABLE IF NOT EXISTS uagent_sessions (
      id TEXT PRIMARY KEY,
      project_id TEXT REFERENCES uagent_projects(id) ON DELETE SET NULL,
      approval_mode TEXT NOT NULL DEFAULT 'review',
      title TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      feature_key TEXT NOT NULL,
      todo_json TEXT NOT NULL DEFAULT '[]',
      template_id TEXT NOT NULL DEFAULT '',
      model TEXT NOT NULL DEFAULT '',
      last_run_id TEXT NOT NULL DEFAULT '',
      last_run_status TEXT NOT NULL DEFAULT '',
      last_message_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS uagent_runs (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      status TEXT NOT NULL,
      user_prompt TEXT NOT NULL DEFAULT '',
      feature_key TEXT NOT NULL,
      template_id TEXT NOT NULL DEFAULT '',
      model TEXT NOT NULL DEFAULT '',
      output_file TEXT NOT NULL DEFAULT '',
      output_offset INTEGER NOT NULL DEFAULT 0,
      step_count INTEGER NOT NULL DEFAULT 0,
      error_message TEXT NOT NULL DEFAULT '',
      started_at TEXT NOT NULL,
      finished_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (session_id) REFERENCES uagent_sessions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS uagent_run_events (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL,
      session_id TEXT NOT NULL,
      type TEXT NOT NULL,
      seq INTEGER NOT NULL,
      step_number INTEGER,
      payload_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      FOREIGN KEY (run_id) REFERENCES uagent_runs(id) ON DELETE CASCADE,
      FOREIGN KEY (session_id) REFERENCES uagent_sessions(id) ON DELETE CASCADE,
      UNIQUE (run_id, seq)
    );

    CREATE INDEX IF NOT EXISTS idx_uagent_sessions_last_message_at
    ON uagent_sessions(last_message_at DESC, updated_at DESC, id DESC);

    CREATE INDEX IF NOT EXISTS idx_uagent_runs_session_id_started_at
    ON uagent_runs(session_id, started_at DESC, id DESC);

    CREATE INDEX IF NOT EXISTS idx_uagent_run_events_run_id_seq
    ON uagent_run_events(run_id, seq ASC, id ASC);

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
    );

    CREATE INDEX IF NOT EXISTS idx_uagent_schedule_tasks_enabled
    ON uagent_schedule_tasks(enabled, updated_at DESC, id DESC);

    CREATE TABLE IF NOT EXISTS calendar_events (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      tag TEXT NOT NULL DEFAULT '日程',
      date TEXT NOT NULL,
      is_all_day INTEGER NOT NULL DEFAULT 1,
      start_time TEXT NOT NULL DEFAULT '',
      end_time TEXT NOT NULL DEFAULT '',
      repeat_type TEXT NOT NULL DEFAULT 'none',
      repeat_end_type TEXT NOT NULL DEFAULT 'never',
      repeat_end_date TEXT NOT NULL DEFAULT '',
      repeat_count INTEGER NOT NULL DEFAULT 0,
      reminder_enabled INTEGER NOT NULL DEFAULT 1,
      reminder_type TEXT NOT NULL DEFAULT 'at_start',
      reminder_custom_hours INTEGER NOT NULL DEFAULT 0,
      reminder_custom_minutes INTEGER NOT NULL DEFAULT 0,
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS calendar_event_completions (
      event_id TEXT NOT NULL,
      occurrence_date TEXT NOT NULL,
      completed_at TEXT NOT NULL,
      PRIMARY KEY (event_id, occurrence_date),
      FOREIGN KEY (event_id) REFERENCES calendar_events(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS calendar_event_notifications (
      event_id TEXT NOT NULL,
      occurrence_date TEXT NOT NULL,
      reminder_at TEXT NOT NULL,
      notified_at TEXT NOT NULL,
      PRIMARY KEY (event_id, occurrence_date, reminder_at),
      FOREIGN KEY (event_id) REFERENCES calendar_events(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_calendar_events_date
    ON calendar_events(date ASC, updated_at DESC, id ASC);

    CREATE INDEX IF NOT EXISTS idx_calendar_events_keyword
    ON calendar_events(title, note);
  `)
}

export function ensureSchemaMetaTable(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `)
}
