-- READ-ONLY preflight for 202611300002_phase6_guest_payment_flow.sql.
-- Run in the target Supabase project's SQL Editor before applying that migration.
-- Every statement below is a SELECT. It reads information_schema, PostgreSQL
-- catalogs, or payment_requests rows. No migration is executed and no object
-- or row is changed.
--
-- Review all result sets. "PRESENT_REVIEW_DEFINITION" means the object exists;
-- compare its actual definition with the expected definition shown.

-- 1. Phase 2 columns used by the Phase 6 migration and RPCs.
WITH expected_columns (
  table_name,
  column_name,
  expected_data_type,
  expected_udt_name,
  expected_nullable
) AS (
  VALUES
    ('payment_requests', 'id', 'uuid', 'uuid', 'NO'),
    ('payment_requests', 'photographer_id', 'uuid', 'uuid', 'NO'),
    ('payment_requests', 'event_id', 'uuid', 'uuid', 'NO'),
    ('payment_requests', 'guest_email', 'text', 'text', 'NO'),
    ('payment_requests', 'guest_session_id', 'uuid', 'uuid', 'YES'),
    ('payment_requests', 'amount_paise', 'integer', 'int4', 'NO'),
    ('payment_requests', 'payment_reference', 'text', 'text', 'NO'),
    ('payment_requests', 'transaction_reference', 'text', 'text', 'NO'),
    ('payment_requests', 'status', 'text', 'text', 'NO'),
    ('payment_requests', 'created_at', 'timestamp with time zone', 'timestamptz', 'NO'),
    ('payment_requests', 'expires_at', 'timestamp with time zone', 'timestamptz', 'NO'),
    ('payment_requests', 'updated_at', 'timestamp with time zone', 'timestamptz', 'NO'),
    ('events', 'id', 'uuid', 'uuid', 'NO'),
    ('events', 'photographer_id', 'uuid', 'uuid', 'NO'),
    ('events', 'slug', 'text', 'text', 'NO'),
    ('events', 'name', 'text', 'text', 'NO'),
    ('events', 'is_active', 'boolean', 'bool', 'NO'),
    ('photographers', 'id', 'uuid', 'uuid', 'NO'),
    ('photographers', 'full_name', 'text', 'text', 'NO'),
    ('photographers', 'upi_id', 'text', 'text', 'YES'),
    ('photos', 'id', 'uuid', 'uuid', 'NO'),
    ('photos', 'photographer_id', 'uuid', 'uuid', 'NO'),
    ('photos', 'event_id', 'uuid', 'uuid', 'NO'),
    ('photos', 'is_visible', 'boolean', 'bool', 'NO'),
    ('photos', 'price_paise', 'integer', 'int4', 'NO'),
    ('payment_request_items', 'payment_request_id', 'uuid', 'uuid', 'NO'),
    ('payment_request_items', 'photographer_id', 'uuid', 'uuid', 'NO'),
    ('payment_request_items', 'event_id', 'uuid', 'uuid', 'NO'),
    ('payment_request_items', 'photo_id', 'uuid', 'uuid', 'NO'),
    ('payment_request_items', 'unit_price_paise', 'integer', 'int4', 'NO')
)
SELECT
  expected.table_name,
  expected.column_name,
  expected.expected_data_type,
  expected.expected_udt_name,
  expected.expected_nullable,
  actual.data_type AS actual_data_type,
  actual.udt_name AS actual_udt_name,
  actual.is_nullable AS actual_nullable,
  CASE
    WHEN relation.table_name IS NULL THEN 'MISSING_TABLE'
    WHEN actual.column_name IS NULL THEN 'MISSING_COLUMN'
    WHEN actual.data_type <> expected.expected_data_type
      OR actual.udt_name <> expected.expected_udt_name
      OR actual.is_nullable <> expected.expected_nullable
      THEN 'MISMATCH'
    ELSE 'MATCH'
  END AS result
FROM expected_columns AS expected
LEFT JOIN information_schema.tables AS relation
  ON relation.table_schema = 'public'
  AND relation.table_name = expected.table_name
  AND relation.table_type = 'BASE TABLE'
LEFT JOIN information_schema.columns AS actual
  ON actual.table_schema = 'public'
  AND actual.table_name = expected.table_name
  AND actual.column_name = expected.column_name
ORDER BY expected.table_name, expected.column_name;

-- 2. Phase 2 primary-key, foreign-key, unique, and check constraints relied on
-- by the payment RPCs. Compare actual_definition with expected_definition.
WITH expected_constraints (
  table_name,
  constraint_name,
  expected_type,
  expected_definition
) AS (
  VALUES
    ('photographers', 'photographers_pkey', 'p', 'PRIMARY KEY (id)'),
    ('photographers', 'photographers_full_name_check', 'c', 'CHECK (length(btrim(full_name)) > 0)'),
    ('photographers', 'photographers_upi_id_format', 'c', 'CHECK (upi_id IS NULL OR upi_id ~* ''^[a-z0-9][a-z0-9._-]{1,253}@[a-z][a-z0-9.-]{1,62}$'')'),
    ('photographers', 'photographers_id_fkey', 'f', 'FOREIGN KEY (id) REFERENCES auth.users (id) ON DELETE CASCADE'),
    ('events', 'events_pkey', 'p', 'PRIMARY KEY (id)'),
    ('events', 'events_slug_key', 'u', 'UNIQUE (slug)'),
    ('events', 'events_name_check', 'c', 'CHECK (length(btrim(name)) BETWEEN 1 AND 120)'),
    ('events', 'events_slug_check', 'c', 'CHECK (slug ~ ''^[a-z0-9]+(-[a-z0-9]+)*$'')'),
    ('events', 'events_id_photographer_id_unique', 'u', 'UNIQUE (id, photographer_id)'),
    ('events', 'events_photographer_id_fkey', 'f', 'FOREIGN KEY (photographer_id) REFERENCES public.photographers (id) ON DELETE CASCADE'),
    ('photos', 'photos_pkey', 'p', 'PRIMARY KEY (id)'),
    ('photos', 'photos_price_paise_check', 'c', 'CHECK (price_paise > 0)'),
    ('photos', 'photos_event_owner_fk', 'f', 'FOREIGN KEY (event_id, photographer_id) REFERENCES public.events (id, photographer_id) ON DELETE CASCADE'),
    ('photos', 'photos_original_path_owner', 'c', 'CHECK (original_path ~ (''^'' || photographer_id::text || ''/'' || event_id::text || ''/[^/]+$''))'),
    ('photos', 'photos_id_owner_event_unique', 'u', 'UNIQUE (id, photographer_id, event_id)'),
    ('payment_requests', 'payment_requests_pkey', 'p', 'PRIMARY KEY (id)'),
    ('payment_requests', 'payment_requests_amount_paise_check', 'c', 'CHECK (amount_paise > 0)'),
    ('payment_requests', 'payment_requests_currency_check', 'c', 'CHECK (currency = ''INR'')'),
    ('payment_requests', 'payment_requests_payment_reference_key', 'u', 'UNIQUE (payment_reference)'),
    ('payment_requests', 'payment_requests_transaction_reference_key', 'u', 'UNIQUE (transaction_reference)'),
    ('payment_requests', 'payment_requests_status_check', 'c', 'CHECK (status IN (''PENDING'', ''PAID'', ''EXPIRED'', ''REJECTED'', ''DUPLICATE'', ''LATE_PAYMENT'', ''NEEDS_REVIEW''))'),
    ('payment_requests', 'payment_requests_event_owner_fk', 'f', 'FOREIGN KEY (event_id, photographer_id) REFERENCES public.events (id, photographer_id) ON DELETE CASCADE'),
    ('payment_requests', 'payment_requests_id_owner_event_unique', 'u', 'UNIQUE (id, photographer_id, event_id)'),
    ('payment_requests', 'payment_requests_exact_expiry', 'c', 'CHECK (expires_at = created_at + interval ''5 minutes'')'),
    ('payment_request_items', 'payment_request_items_pkey', 'p', 'PRIMARY KEY (payment_request_id, photo_id)'),
    ('payment_request_items', 'payment_request_items_unit_price_paise_check', 'c', 'CHECK (unit_price_paise > 0)'),
    ('payment_request_items', 'payment_request_items_request_owner_fk', 'f', 'FOREIGN KEY (payment_request_id, photographer_id, event_id) REFERENCES public.payment_requests (id, photographer_id, event_id) ON DELETE CASCADE'),
    ('payment_request_items', 'payment_request_items_photo_owner_fk', 'f', 'FOREIGN KEY (photo_id, photographer_id, event_id) REFERENCES public.photos (id, photographer_id, event_id) ON DELETE RESTRICT')
)
SELECT
  expected.table_name,
  expected.constraint_name,
  expected.expected_type AS expected_type_code,
  CASE actual.contype
    WHEN 'p' THEN 'PRIMARY KEY'
    WHEN 'f' THEN 'FOREIGN KEY'
    WHEN 'u' THEN 'UNIQUE'
    WHEN 'c' THEN 'CHECK'
    ELSE actual.contype::text
  END AS actual_type,
  expected.expected_definition,
  pg_catalog.pg_get_constraintdef(actual.oid, true) AS actual_definition,
  actual.convalidated AS is_validated,
  CASE
    WHEN relation.oid IS NULL THEN 'MISSING_TABLE'
    WHEN actual.oid IS NULL THEN 'MISSING_CONSTRAINT'
    WHEN actual.contype::text <> expected.expected_type THEN 'TYPE_MISMATCH'
    ELSE 'PRESENT_REVIEW_DEFINITION'
  END AS result
FROM expected_constraints AS expected
LEFT JOIN pg_catalog.pg_class AS relation
  ON relation.relnamespace = 'public'::regnamespace
  AND relation.relname = expected.table_name
  AND relation.relkind IN ('r', 'p')
LEFT JOIN pg_catalog.pg_constraint AS actual
  ON actual.conrelid = relation.oid
  AND actual.conname = expected.constraint_name
ORDER BY expected.table_name, expected.constraint_name;

-- 3. Phase 2 indexes supporting the above constraints and the RPC's event,
-- photo, request, and item lookups. Compare actual_definition with the source.
WITH expected_indexes (table_name, index_name, expected_definition) AS (
  VALUES
    ('photographers', 'photographers_pkey', 'CREATE UNIQUE INDEX photographers_pkey ON public.photographers USING btree (id)'),
    ('photographers', 'photographers_email_lower_uidx', 'CREATE UNIQUE INDEX photographers_email_lower_uidx ON public.photographers USING btree (lower(email))'),
    ('events', 'events_pkey', 'CREATE UNIQUE INDEX events_pkey ON public.events USING btree (id)'),
    ('events', 'events_slug_key', 'CREATE UNIQUE INDEX events_slug_key ON public.events USING btree (slug)'),
    ('events', 'events_id_photographer_id_unique', 'CREATE UNIQUE INDEX events_id_photographer_id_unique ON public.events USING btree (id, photographer_id)'),
    ('events', 'events_photographer_created_idx', 'CREATE INDEX events_photographer_created_idx ON public.events USING btree (photographer_id, created_at DESC)'),
    ('events', 'events_active_slug_idx', 'CREATE INDEX events_active_slug_idx ON public.events USING btree (slug) WHERE is_active'),
    ('photos', 'photos_pkey', 'CREATE UNIQUE INDEX photos_pkey ON public.photos USING btree (id)'),
    ('photos', 'photos_id_owner_event_unique', 'CREATE UNIQUE INDEX photos_id_owner_event_unique ON public.photos USING btree (id, photographer_id, event_id)'),
    ('photos', 'photos_event_created_idx', 'CREATE INDEX photos_event_created_idx ON public.photos USING btree (photographer_id, event_id, created_at DESC)'),
    ('payment_requests', 'payment_requests_pkey', 'CREATE UNIQUE INDEX payment_requests_pkey ON public.payment_requests USING btree (id)'),
    ('payment_requests', 'payment_requests_payment_reference_key', 'CREATE UNIQUE INDEX payment_requests_payment_reference_key ON public.payment_requests USING btree (payment_reference)'),
    ('payment_requests', 'payment_requests_transaction_reference_key', 'CREATE UNIQUE INDEX payment_requests_transaction_reference_key ON public.payment_requests USING btree (transaction_reference)'),
    ('payment_requests', 'payment_requests_id_owner_event_unique', 'CREATE UNIQUE INDEX payment_requests_id_owner_event_unique ON public.payment_requests USING btree (id, photographer_id, event_id)'),
    ('payment_requests', 'payment_requests_photographer_created_idx', 'CREATE INDEX payment_requests_photographer_created_idx ON public.payment_requests USING btree (photographer_id, created_at DESC)'),
    ('payment_requests', 'payment_requests_event_created_idx', 'CREATE INDEX payment_requests_event_created_idx ON public.payment_requests USING btree (event_id, created_at DESC)'),
    ('payment_requests', 'payment_requests_pending_expiry_idx', 'CREATE INDEX payment_requests_pending_expiry_idx ON public.payment_requests USING btree (expires_at) WHERE status = ''PENDING'''),
    ('payment_request_items', 'payment_request_items_pkey', 'CREATE UNIQUE INDEX payment_request_items_pkey ON public.payment_request_items USING btree (payment_request_id, photo_id)'),
    ('payment_request_items', 'payment_request_items_photo_idx', 'CREATE INDEX payment_request_items_photo_idx ON public.payment_request_items USING btree (photo_id)')
)
SELECT
  expected.table_name,
  expected.index_name,
  expected.expected_definition,
  actual.indexdef AS actual_definition,
  CASE
    WHEN relation.table_name IS NULL THEN 'MISSING_TABLE'
    WHEN actual.indexname IS NULL THEN 'MISSING_INDEX'
    ELSE 'PRESENT_REVIEW_DEFINITION'
  END AS result
FROM expected_indexes AS expected
LEFT JOIN information_schema.tables AS relation
  ON relation.table_schema = 'public'
  AND relation.table_name = expected.table_name
  AND relation.table_type = 'BASE TABLE'
LEFT JOIN pg_catalog.pg_indexes AS actual
  ON actual.schemaname = 'public'
  AND actual.tablename = expected.table_name
  AND actual.indexname = expected.index_name
ORDER BY expected.table_name, expected.index_name;

-- 4. Phase 6 columns, constraints, and indexes. MISSING is expected before
-- applying the migration. If present, compare the actual definition carefully:
-- the migration's IF NOT EXISTS/name guards do not repair mismatched objects.
WITH expected_columns (
  table_name,
  column_name,
  expected_data_type,
  expected_udt_name,
  expected_nullable
) AS (
  VALUES
    ('payment_requests', 'idempotency_key', 'uuid', 'uuid', 'YES'),
    ('payment_requests', 'payee_upi_id', 'text', 'text', 'YES'),
    ('payment_requests', 'payee_name', 'text', 'text', 'YES')
)
SELECT
  expected.table_name,
  expected.column_name,
  expected.expected_data_type,
  expected.expected_udt_name,
  expected.expected_nullable,
  actual.data_type AS actual_data_type,
  actual.udt_name AS actual_udt_name,
  actual.is_nullable AS actual_nullable,
  CASE
    WHEN relation.table_name IS NULL THEN 'MISSING_TABLE'
    WHEN actual.column_name IS NULL THEN 'MISSING_COLUMN'
    WHEN actual.data_type <> expected.expected_data_type
      OR actual.udt_name <> expected.expected_udt_name
      OR actual.is_nullable <> expected.expected_nullable
      THEN 'MISMATCH'
    ELSE 'MATCH'
  END AS result
FROM expected_columns AS expected
LEFT JOIN information_schema.tables AS relation
  ON relation.table_schema = 'public'
  AND relation.table_name = expected.table_name
  AND relation.table_type = 'BASE TABLE'
LEFT JOIN information_schema.columns AS actual
  ON actual.table_schema = 'public'
  AND actual.table_name = expected.table_name
  AND actual.column_name = expected.column_name
ORDER BY expected.column_name;

WITH expected_constraints (constraint_name, expected_type, expected_definition) AS (
  VALUES
    (
      'payment_requests_idempotency_snapshot_check',
      'c',
      'CHECK ((idempotency_key IS NULL AND payee_upi_id IS NULL AND payee_name IS NULL) OR (idempotency_key IS NOT NULL AND guest_session_id IS NOT NULL AND payee_upi_id IS NOT NULL AND payee_name IS NOT NULL AND length(btrim(payee_name)) BETWEEN 1 AND 80))'
    ),
    (
      'payment_requests_payee_upi_format',
      'c',
      'CHECK (payee_upi_id IS NULL OR payee_upi_id ~* ''^[a-z0-9][a-z0-9._-]{1,253}@[a-z][a-z0-9.-]{1,62}$'')'
    )
)
SELECT
  expected.constraint_name,
  expected.expected_type AS expected_type_code,
  expected.expected_definition,
  pg_catalog.pg_get_constraintdef(actual.oid, true) AS actual_definition,
  actual.convalidated AS is_validated,
  CASE
    WHEN relation.oid IS NULL THEN 'MISSING_TABLE'
    WHEN actual.oid IS NULL THEN 'MISSING_CONSTRAINT'
    WHEN actual.contype::text <> expected.expected_type THEN 'TYPE_MISMATCH'
    ELSE 'PRESENT_REVIEW_DEFINITION'
  END AS result
FROM expected_constraints AS expected
LEFT JOIN pg_catalog.pg_class AS relation
  ON relation.relnamespace = 'public'::regnamespace
  AND relation.relname = 'payment_requests'
  AND relation.relkind IN ('r', 'p')
LEFT JOIN pg_catalog.pg_constraint AS actual
  ON actual.conrelid = relation.oid
  AND actual.conname = expected.constraint_name
ORDER BY expected.constraint_name;

WITH expected_indexes (index_name, expected_definition) AS (
  VALUES
    (
      'payment_requests_idempotency_key_uidx',
      'CREATE UNIQUE INDEX payment_requests_idempotency_key_uidx ON public.payment_requests USING btree (idempotency_key) WHERE (idempotency_key IS NOT NULL)'
    ),
    (
      'payment_requests_guest_session_pending_idx',
      'CREATE INDEX payment_requests_guest_session_pending_idx ON public.payment_requests USING btree (guest_session_id, event_id, created_at DESC) WHERE (status = ''PENDING''::text)'
    )
)
SELECT
  expected.index_name,
  expected.expected_definition,
  actual.indexdef AS actual_definition,
  CASE
    WHEN relation.table_name IS NULL THEN 'MISSING_TABLE'
    WHEN actual.indexname IS NULL THEN 'MISSING_INDEX'
    ELSE 'PRESENT_REVIEW_DEFINITION'
  END AS result
FROM expected_indexes AS expected
LEFT JOIN information_schema.tables AS relation
  ON relation.table_schema = 'public'
  AND relation.table_name = 'payment_requests'
  AND relation.table_type = 'BASE TABLE'
LEFT JOIN pg_catalog.pg_indexes AS actual
  ON actual.schemaname = 'public'
  AND actual.tablename = 'payment_requests'
  AND actual.indexname = expected.index_name
ORDER BY expected.index_name;

-- 5. RPC signature, owner, security mode, search_path, and effective EXECUTE
-- grants. Existing RPC source is included for comparison with the migration.
WITH expected_functions (
  function_name,
  argument_types,
  expected_result,
  expected_security_definer,
  expected_empty_search_path
) AS (
  VALUES
    (
      'create_guest_payment_request',
      ARRAY['text'::regtype, 'uuid[]'::regtype, 'text'::regtype, 'uuid'::regtype, 'uuid'::regtype, 'jsonb'::regtype]::regtype[],
      'TABLE(request_id uuid, event_slug text, event_name text, photographer_name text, payee_upi_id text, guest_email text, amount_paise integer, payment_reference text, transaction_reference text, status text, created_at timestamptz, expires_at timestamptz, server_now timestamptz)',
      true,
      true
    ),
    (
      'get_guest_payment_request',
      ARRAY['uuid'::regtype, 'uuid'::regtype]::regtype[],
      'TABLE(request_id uuid, event_slug text, event_name text, photographer_name text, payee_upi_id text, guest_email text, amount_paise integer, payment_reference text, transaction_reference text, status text, created_at timestamptz, expires_at timestamptz, server_now timestamptz)',
      true,
      true
    ),
    (
      'set_updated_at',
      '{}'::regtype[],
      'trigger',
      false,
      true
    )
)
SELECT
  expected.function_name,
  expected.argument_types::text AS expected_argument_types,
  pg_catalog.pg_get_function_identity_arguments(actual.oid) AS actual_identity_arguments,
  CASE
    WHEN actual.oid IS NULL THEN 'FUNCTION_NAME_NOT_FOUND'
    WHEN actual.proargtypes::regtype[] = expected.argument_types THEN 'SIGNATURE_MATCH'
    ELSE 'SAME_NAME_DIFFERENT_SIGNATURE'
  END AS signature_result,
  expected.expected_result,
  pg_catalog.pg_get_function_result(actual.oid) AS actual_result,
  expected.expected_security_definer,
  actual.prosecdef AS actual_security_definer,
  expected.expected_empty_search_path,
  COALESCE(
    actual.proconfig @> ARRAY['search_path=""']::text[],
    false
  ) AS actual_empty_search_path,
  actual.proconfig AS actual_function_settings,
  pg_catalog.pg_get_userbyid(actual.proowner) AS function_owner,
  actual.proacl::text AS explicit_acl,
  CASE
    WHEN actual.oid IS NULL THEN NULL
    ELSE COALESCE((
      SELECT bool_or(acl.grantee = 0 AND acl.privilege_type = 'EXECUTE')
      FROM pg_catalog.aclexplode(
        COALESCE(actual.proacl, pg_catalog.acldefault('f', actual.proowner))
      ) AS acl
    ), false)
  END AS public_execute,
  CASE
    WHEN actual.oid IS NULL THEN NULL
    WHEN EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'anon')
      THEN pg_catalog.has_function_privilege('anon', actual.oid, 'EXECUTE')
    ELSE NULL
  END AS anon_effective_execute,
  CASE
    WHEN actual.oid IS NULL THEN NULL
    WHEN EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'authenticated')
      THEN pg_catalog.has_function_privilege('authenticated', actual.oid, 'EXECUTE')
    ELSE NULL
  END AS authenticated_effective_execute,
  CASE
    WHEN actual.oid IS NULL THEN NULL
    WHEN EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role')
      THEN pg_catalog.has_function_privilege('service_role', actual.oid, 'EXECUTE')
    ELSE NULL
  END AS service_role_effective_execute,
  pg_catalog.pg_get_functiondef(actual.oid) AS actual_function_definition
FROM expected_functions AS expected
LEFT JOIN pg_catalog.pg_proc AS actual
  ON actual.pronamespace = 'public'::regnamespace
  AND actual.proname = expected.function_name
ORDER BY expected.function_name, actual.oid;

-- 6. Existing request rows that would violate the Phase 6 snapshot/UPI checks
-- or the new partial unique idempotency index. JSON extraction lets this query
-- run before the Phase 6 columns exist; the column result set above shows
-- whether these counts are meaningful for the target database.
WITH request_rows AS (
  SELECT
    pg_catalog.to_jsonb(request) AS row_data,
    pg_catalog.to_jsonb(request) ->> 'id' AS request_id
  FROM public.payment_requests AS request
),
duplicate_idempotency_keys AS (
  SELECT row_data ->> 'idempotency_key' AS idempotency_key
  FROM request_rows
  WHERE row_data ? 'idempotency_key'
    AND row_data ->> 'idempotency_key' IS NOT NULL
  GROUP BY row_data ->> 'idempotency_key'
  HAVING count(*) > 1
),
violations AS (
  SELECT
    request.request_id,
    'DUPLICATE_IDEMPOTENCY_KEY'::text AS issue
  FROM request_rows AS request
  JOIN duplicate_idempotency_keys AS duplicate
    ON duplicate.idempotency_key = request.row_data ->> 'idempotency_key'

  UNION ALL

  SELECT
    request.request_id,
    'INVALID_IDEMPOTENCY_PAYEE_SNAPSHOT'::text AS issue
  FROM request_rows AS request
  WHERE request.row_data ? 'idempotency_key'
    AND (
      (
        request.row_data ->> 'idempotency_key' IS NULL
        AND (
          request.row_data ->> 'payee_upi_id' IS NOT NULL
          OR request.row_data ->> 'payee_name' IS NOT NULL
        )
      )
      OR (
        request.row_data ->> 'idempotency_key' IS NOT NULL
        AND (
          request.row_data ->> 'guest_session_id' IS NULL
          OR request.row_data ->> 'payee_upi_id' IS NULL
          OR request.row_data ->> 'payee_name' IS NULL
          OR pg_catalog.length(pg_catalog.btrim(request.row_data ->> 'payee_name'))
            NOT BETWEEN 1 AND 80
        )
      )
    )

  UNION ALL

  SELECT
    request.request_id,
    'INVALID_PAYEE_UPI_FORMAT'::text AS issue
  FROM request_rows AS request
  WHERE request.row_data ? 'payee_upi_id'
    AND request.row_data ->> 'payee_upi_id' IS NOT NULL
    AND request.row_data ->> 'payee_upi_id'
      !~* '^[a-z0-9][a-z0-9._-]{1,253}@[a-z][a-z0-9.-]{1,62}$'
),
issue_types (issue) AS (
  VALUES
    ('DUPLICATE_IDEMPOTENCY_KEY'::text),
    ('INVALID_IDEMPOTENCY_PAYEE_SNAPSHOT'::text),
    ('INVALID_PAYEE_UPI_FORMAT'::text)
)
SELECT
  issue_types.issue,
  count(violations.request_id) AS violating_rows,
  COALESCE(
    (array_agg(violations.request_id ORDER BY violations.request_id)
      FILTER (WHERE violations.request_id IS NOT NULL))[1:20],
    ARRAY[]::text[]
  ) AS sample_request_ids
FROM issue_types
LEFT JOIN violations USING (issue)
GROUP BY issue_types.issue
ORDER BY issue_types.issue;

-- Interpretation:
-- * Column result MATCH means type, underlying PostgreSQL type, and nullability
--   match the expected Phase 2/6 definition.
-- * Constraint/index results establish presence and type/name. Compare each
--   actual_definition with its expected definition; do not accept a same-name
--   object whose expression, key columns, predicate, or FK action differs.
-- * RPC rows show every same-name overload. Confirm the expected signature,
--   result shape, SECURITY DEFINER mode, empty search_path, trusted owner, and
--   EXECUTE flags. Compare actual_function_definition with the migration.
--   For the two RPCs, PUBLIC/anon/authenticated should not execute; service_role
--   should execute. Function bodies must be compared before replacing any
--   existing function.
-- * A zero violating_rows count is clean for that category. If any Phase 6
--   column is absent, data checks involving that column are not yet applicable.
