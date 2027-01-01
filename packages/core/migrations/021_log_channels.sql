-- The interaction logger had its own settings. Its two useful channels become log categories.
INSERT OR IGNORE INTO log_channel_settings (category, channel_id, is_enabled)
SELECT 'interactions',
       COALESCE(NULLIF(json_extract(value_text, '$.logType.command.channelId'), ''), 'none'),
       COALESCE(json_extract(value_text, '$.enabled') AND json_extract(value_text, '$.logType.command.enabled')
                AND json_extract(value_text, '$.logType.command.channelId') <> '', 0)
FROM system_settings WHERE key = 'interaction_logger.settings' AND json_valid(value_text);

INSERT OR IGNORE INTO log_channel_settings (category, channel_id, is_enabled)
SELECT 'infractions',
       COALESCE(NULLIF(json_extract(value_text, '$.logType.infraction.channelId'), ''), 'none'),
       COALESCE(json_extract(value_text, '$.enabled') AND json_extract(value_text, '$.logType.infraction.enabled')
                AND json_extract(value_text, '$.logType.infraction.channelId') <> '', 0)
FROM system_settings WHERE key = 'interaction_logger.settings' AND json_valid(value_text);

INSERT OR IGNORE INTO log_channel_settings (category, channel_id, is_enabled)
VALUES ('interactions', 'none', 0), ('infractions', 'none', 0);

DELETE FROM system_settings WHERE key = 'interaction_logger.settings' OR key LIKE 'emoji.registry.%';
