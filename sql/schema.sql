-- Corpus-Baoule / Commandit Database Schema
-- Platform for Baoulé oral language collection
-- Integrated authentication with pattern lock
-- 
-- Run this to update existing database or create fresh:
-- mysql -u huguesm -p huguesm < schema.sql

-- Users table with anonymized authentication
-- Primary key is the hash_id (SHA-256 hash of phone number)
CREATE TABLE IF NOT EXISTS users (
    hash_id VARCHAR(64) NOT NULL PRIMARY KEY COMMENT 'SHA-256 hash of phone number',
    secret_image_id INT NOT NULL COMMENT 'ID of secret recovery image (1-12)',
    pattern_hash VARCHAR(64) NOT NULL COMMENT 'SHA-256 hash of pattern coordinates',
    
    -- Metadata collected via icons (flexible VARCHAR for compatibility)
    location VARCHAR(100) DEFAULT NULL COMMENT 'cote_ivoire, diaspora, or specific location',
    age_range VARCHAR(50) DEFAULT NULL COMMENT 'enfant, adulte, ancien, or specific range',
    job_situation VARCHAR(100) DEFAULT NULL COMMENT 'ecole, champs, commerce, bureau, maison, etc.',
    
    -- Gamification
    gamification_level INT DEFAULT 0 COMMENT 'User progression in the platform',
    
    -- Security and rate limiting
    failed_login_attempts INT DEFAULT 0,
    last_failed_login DATETIME NULL,
    account_locked_until DATETIME NULL,
    failed_recovery_attempts INT DEFAULT 0,
    last_failed_recovery DATETIME NULL,
    recovery_locked_until DATETIME NULL,
    
    -- Timestamps
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    last_login DATETIME NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Add missing columns to existing users table (safe migration)
-- Run these individually if table already exists:
-- ALTER TABLE users ADD COLUMN IF NOT EXISTS pattern_hash VARCHAR(64) NOT NULL DEFAULT '';
-- ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_login_attempts INT DEFAULT 0;
-- ALTER TABLE users ADD COLUMN IF NOT EXISTS last_failed_login DATETIME NULL;
-- ALTER TABLE users ADD COLUMN IF NOT EXISTS account_locked_until DATETIME NULL;
-- ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_recovery_attempts INT DEFAULT 0;
-- ALTER TABLE users ADD COLUMN IF NOT EXISTS last_failed_recovery DATETIME NULL;
-- ALTER TABLE users ADD COLUMN IF NOT EXISTS recovery_locked_until DATETIME NULL;
-- ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login DATETIME NULL;

-- Recordings table (linked to users via author_id -> hash_id)
-- Audio files are stored on primary cloud and a backup
CREATE TABLE IF NOT EXISTS recordings (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_hash_id VARCHAR(64) NOT NULL COMMENT 'References users.hash_id',
    theme VARCHAR(100) NOT NULL COMMENT 'cuisine, histoire, arts, espaces, litterature',
    audio_filename VARCHAR(255) NOT NULL COMMENT 'Standardized filename: {hash}_{theme}_{timestamp}.wav',
    duration_seconds DECIMAL(6,2) DEFAULT NULL COMMENT 'Duration in seconds',
    
    -- Cloud storage paths
    primary_cloud_path VARCHAR(500) DEFAULT NULL COMMENT 'Path on primary',
    backup_cloud_path VARCHAR(500) DEFAULT NULL COMMENT 'Path on backup',
    
    -- Legacy column for backwards compatibility
    file_path VARCHAR(500) DEFAULT NULL COMMENT 'Deprecated - use primary_cloud_path',
    
    -- Moderation
    flagged BOOLEAN DEFAULT FALSE COMMENT 'Flagged by community for review',
    flagged_at DATETIME NULL,
    reviewed BOOLEAN DEFAULT FALSE COMMENT 'Reviewed by admin',
    reviewed_at DATETIME NULL,
    
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    
    INDEX idx_user_hash_id (user_hash_id),
    INDEX idx_theme (theme),
    INDEX idx_flagged (flagged),
    CONSTRAINT fk_recordings_user FOREIGN KEY (user_hash_id) REFERENCES users (hash_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Migration for existing recordings table (run if upgrading):
-- ALTER TABLE recordings ADD COLUMN IF NOT EXISTS audio_filename VARCHAR(255);
-- ALTER TABLE recordings ADD COLUMN IF NOT EXISTS primary_cloud_path VARCHAR(500);
-- ALTER TABLE recordings ADD COLUMN IF NOT EXISTS backup_cloud_path VARCHAR(500);
-- ALTER TABLE recordings ADD COLUMN IF NOT EXISTS flagged BOOLEAN DEFAULT FALSE;
-- ALTER TABLE recordings ADD COLUMN IF NOT EXISTS flagged_at DATETIME NULL;
-- ALTER TABLE recordings ADD COLUMN IF NOT EXISTS reviewed BOOLEAN DEFAULT FALSE;
-- ALTER TABLE recordings ADD COLUMN IF NOT EXISTS reviewed_at DATETIME NULL;
-- ALTER TABLE recordings CHANGE COLUMN author_id user_hash_id VARCHAR(64);
-- ALTER TABLE recordings CHANGE COLUMN thematic_tag theme VARCHAR(100);
-- ALTER TABLE recordings CHANGE COLUMN duration_ms duration_seconds DECIMAL(6,2);

-- Secret images reference table (totems for account recovery)
-- These match the totem images in assets/images/
CREATE TABLE IF NOT EXISTS secret_images (
    id INT PRIMARY KEY,
    image_filename VARCHAR(100) NOT NULL COMMENT 'Filename in assets/images/',
    description_fr VARCHAR(255) COMMENT 'Description in French',
    
    UNIQUE INDEX idx_filename (image_filename)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Insert default secret images (cultural symbols)
-- IDs 1-9 to match the totem images in colleague's frontend
INSERT IGNORE INTO secret_images (id, image_filename, description_fr) VALUES
(1, 'totem1.png', 'Totem 1'),
(2, 'totem2.png', 'Totem 2'),
(3, 'totem3.png', 'Totem 3'),
(4, 'totem4.png', 'Totem 4'),
(5, 'totem5.png', 'Totem 5'),
(6, 'totem6.png', 'Totem 6'),
(7, 'totem7.png', 'Totem 7'),
(8, 'totem8.png', 'Totem 8'),
(9, 'totem9.png', 'Totem 9');

-- Session tokens table for secure authentication
CREATE TABLE IF NOT EXISTS session_tokens (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_hash_id VARCHAR(64) NOT NULL COMMENT 'References users.hash_id',
    token VARCHAR(100) NOT NULL COMMENT 'Secure session token',
    expires_at DATETIME NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    FOREIGN KEY (user_hash_id) REFERENCES users(hash_id) ON DELETE CASCADE,
    INDEX idx_token (token),
    INDEX idx_expires (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Clean up expired tokens (run periodically)
-- DELETE FROM session_tokens WHERE expires_at < NOW();
