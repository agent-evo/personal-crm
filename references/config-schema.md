# Personal CRM Configuration Schema

## Overview

The Personal CRM skill is **config-optional** by default. All features work out-of-the-box with sensible defaults. Configuration allows customization of data paths, automation rules, and integration settings.

## Config File Location

- **Default:** `~/.personal-crm/config.json` (or `$PERSONAL_CRM_CONFIG` env var)
- **Workspace override:** `./personal-crm-config.json` in current directory takes precedence
- **Fallback:** Built-in defaults if no config exists

## Schema

```json
{
  "dataDir": "string",
  "autoLog": {
    "enabled": boolean,
    "platforms": string[],
    "excludeUsernames": string[],
    "excludeChannels": string[],
    "minMessageLength": number
  },
  "reminders": {
    "defaultFrequency": string,
    "lookAheadDays": number,
    "notificationChannels": string[]
  },
  "privacy": {
    "encryptAtRest": boolean,
    "redactPatterns": string[]
  },
  "search": {
    "maxResults": number,
    "defaultDays": number
  }
}
```

## Field Reference

### `dataDir`
- **Type:** string (path)
- **Default:** `~/.personal-crm/data`
- **Description:** Root directory for all CRM data (contacts/, interactions/, reminders/)
- **Example:** `"/home/user/my-crm-data"`

### `autoLog`
Configuration for automatic logging of chat interactions.

#### `autoLog.enabled`
- **Type:** boolean
- **Default:** `false`
- **Description:** Master switch for automatic logging. When true, monitors configured platforms for DMs/mentions.

#### `autoLog.platforms`
- **Type:** string array
- **Default:** `["telegram", "slack", "discord"]`
- **Valid values:** `telegram`, `slack`, `discord`, `signal`, `whatsapp`, `imessage`
- **Description:** Platforms to monitor for auto-logging.

#### `autoLog.excludeUsernames`
- **Type:** string array
- **Default:** `[]`
- **Description:** Usernames/handles to exclude from auto-logging (e.g., bots, system accounts).
- **Example:** `["bot123", "notifications"]`

#### `autoLog.excludeChannels`
- **Type:** string array
- **Default:** `[]`
- **Description:** Channel IDs to exclude from auto-logging (e.g., spam groups, work channels).
- **Example:** `["C12345", "-1001234567890"]`

#### `autoLog.minMessageLength`
- **Type:** number
- **Default:** `10`
- **Description:** Minimum message length (characters) to auto-log. Filters out very short messages.

### `reminders`
Configuration for follow-up reminder system.

#### `reminders.defaultFrequency`
- **Type:** string
- **Default:** `"monthly"`
- **Valid values:** `daily`, `weekly`, `biweekly`, `monthly`, `quarterly`, `yearly`, `none`
- **Description:** Default reminder frequency for new contacts.

#### `reminders.lookAheadDays`
- **Type:** number
- **Default:** `7`
- **Description:** Days to look ahead when suggesting follow-ups (0 = today only, 7 = next week).

#### `reminders.notificationChannels`
- **Type:** string array
- **Default:** `[]`
- **Description:** OpenClaw channels to send reminder notifications to.
- **Example:** `["telegram"]`

### `privacy`
Privacy and security settings.

#### `privacy.encryptAtRest`
- **Type:** boolean
- **Default:** `false`
- **Description:** Encrypt all data files at rest (requires encryption key setup). **Not yet implemented.**

#### `privacy.redactPatterns`
- **Type:** string array (regex patterns)
- **Default:** `[]`
- **Description:** Regex patterns to redact from logged content (e.g., credit card numbers, SSNs).
- **Example:** `["\\d{4}-\\d{4}-\\d{4}-\\d{4}", "\\d{3}-\\d{2}-\\d{4}"]`

### `search`
Search and query configuration.

#### `search.maxResults`
- **Type:** number
- **Default:** `50`
- **Description:** Maximum number of results to return from search/query commands.

#### `search.defaultDays`
- **Type:** number
- **Default:** `90`
- **Description:** Default lookback period (days) for date-filtered queries.

## Minimal Example

```json
{
  "dataDir": "~/my-crm",
  "autoLog": {
    "enabled": true,
    "platforms": ["telegram"]
  }
}
```

## Full Example

See `assets/sample-config.json` for a complete configuration example.

## Environment Variables

- **`PERSONAL_CRM_CONFIG`** - Path to config file (overrides default location)
- **`PERSONAL_CRM_DATA_DIR`** - Data directory (overrides config.dataDir)
- **`PERSONAL_CRM_DEBUG`** - Enable debug logging (any value = true)

## Config Precedence

1. Environment variables (highest priority)
2. Workspace config (`./personal-crm-config.json`)
3. User config (`~/.personal-crm/config.json` or `$PERSONAL_CRM_CONFIG`)
4. Built-in defaults (lowest priority)

## Validation

All config values are validated on load. Invalid values will:
- Log a warning
- Fall back to default value
- Continue execution (graceful degradation)

To validate your config without running commands:

```bash
node scripts/personal-crm.js --validate-config
```

*(Note: --validate-config not yet implemented)*

## Future Enhancements

- Encryption key management
- Webhook URLs for integrations
- Custom reminder templates
- AI-powered interaction summarization settings
