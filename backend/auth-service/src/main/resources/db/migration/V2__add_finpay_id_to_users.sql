ALTER TABLE users ADD COLUMN finpay_id VARCHAR(64);

UPDATE users
SET finpay_id = LOWER(
    COALESCE(
        NULLIF(SUBSTRING(REGEXP_REPLACE(SPLIT_PART(email, '@', 1), '[^a-zA-Z0-9._-]', '', 'g'), 1, 16), ''),
        'user'
    )
    || '_' || SUBSTRING(REPLACE(id::text, '-', ''), 1, 6)
    || '@finpay'
)
WHERE finpay_id IS NULL;

ALTER TABLE users ALTER COLUMN finpay_id SET NOT NULL;

CREATE UNIQUE INDEX uk_users_finpay_id_lower ON users (LOWER(finpay_id));
