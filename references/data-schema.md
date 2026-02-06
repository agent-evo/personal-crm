# Personal CRM Data Schema

## Overview

The Personal CRM uses JSON files for storage with a simple, human-readable structure. All data lives in the agent's workspace under `data/personal-crm/`.

## Directory Structure

```
data/personal-crm/
├── contacts.json          # Contact registry
├── interactions/          # Interaction logs by contact
│   ├── {contactId}.json
│   └── ...
├── reminders.json         # Pending and completed reminders
└── metadata.json          # System metadata (version, migration state)
```

## 1. Contact Schema (`contacts.json`)

Root structure: array of contact objects.

```json
{
  "version": "1.0",
  "contacts": [
    {
      "id": "uuid-v4",
      "name": "John Doe",
      "aliases": ["Johnny", "JD"],
      "handles": {
        "telegram": "@johndoe",
        "discord": "johndoe#1234",
        "slack": "U123ABC",
        "email": "john@example.com",
        "twitter": "@johndoe",
        "github": "johndoe"
      },
      "tags": ["friend", "tech", "collaborate"],
      "notes": "Met at conference 2025. Interested in AI/ML. Works at Acme Corp.",
      "priority": "high",
      "preferredContactMethod": "telegram",
      "desiredContactFrequency": "weekly",
      "timezone": "America/New_York",
      "birthday": "1990-05-15",
      "created": "2026-02-06T14:30:00Z",
      "updated": "2026-02-06T14:30:00Z",
      "lastInteraction": "2026-02-05T18:22:00Z",
      "interactionCount": 12,
      "customFields": {
        "company": "Acme Corp",
        "role": "CTO",
        "interests": ["AI", "climbing", "coffee"]
      }
    }
  ]
}
```

### Field Definitions

- **id**: UUIDv4, immutable identifier
- **name**: Primary display name
- **aliases**: Array of alternative names/nicknames
- **handles**: Object mapping platform → username/id
- **tags**: Array of freeform tags for categorization
- **notes**: Freeform text field for context
- **priority**: `low | medium | high` (affects reminder frequency)
- **preferredContactMethod**: Hint for agent when initiating contact
- **desiredContactFrequency**: `daily | weekly | monthly | quarterly | yearly | never` (for reminder suggestions)
- **timezone**: IANA timezone string
- **birthday**: ISO date (optional)
- **created**: ISO timestamp of contact creation
- **updated**: ISO timestamp of last modification
- **lastInteraction**: ISO timestamp of most recent logged interaction
- **interactionCount**: Running total of interactions
- **customFields**: Extensible object for user-defined data

## 2. Interaction Schema (`interactions/{contactId}.json`)

Each contact has a dedicated interaction log file. Structure: array of interaction objects, newest first.

```json
{
  "version": "1.0",
  "contactId": "uuid-v4",
  "interactions": [
    {
      "id": "uuid-v4",
      "timestamp": "2026-02-05T18:22:00Z",
      "type": "message",
      "channel": "telegram",
      "direction": "inbound",
      "summary": "Asked about upcoming project timeline",
      "fullText": "Hey! Just checking in - what's the ETA on the X project?",
      "sentiment": "neutral",
      "context": {
        "messageId": "12345",
        "threadId": "67890",
        "replyTo": null
      },
      "tags": ["work", "project-x"],
      "actionItems": [
        {
          "text": "Send project timeline by Friday",
          "done": false,
          "dueDate": "2026-02-07"
        }
      ],
      "attachments": [
        {
          "type": "image",
          "path": "data/personal-crm/attachments/{uuid}.jpg",
          "description": "Screenshot of timeline"
        }
      ]
    },
    {
      "id": "uuid-v4",
      "timestamp": "2026-02-01T10:15:00Z",
      "type": "meeting",
      "channel": "zoom",
      "direction": "mutual",
      "summary": "Project kickoff - discussed milestones, budget, timeline",
      "fullText": "Meeting notes:\n- Budget: $50k\n- Timeline: Q1 2026\n- Next steps: create technical spec",
      "sentiment": "positive",
      "context": {
        "duration": 3600,
        "attendees": ["uuid-other-contact-1", "uuid-other-contact-2"],
        "calendarEventId": "event-123"
      },
      "tags": ["meeting", "project-x"],
      "actionItems": []
    }
  ]
}
```

### Interaction Field Definitions

- **id**: UUIDv4, unique interaction identifier
- **timestamp**: ISO timestamp when interaction occurred
- **type**: `message | call | meeting | email | in-person | note` (extensible)
- **channel**: Platform/medium (`telegram | slack | discord | email | zoom | phone | in-person | manual`)
- **direction**: `inbound | outbound | mutual`
- **summary**: Brief 1-2 sentence summary
- **fullText**: Full content (message body, meeting notes, etc.)
- **sentiment**: `positive | neutral | negative | mixed` (manual or LLM-inferred)
- **context**: Platform-specific metadata (message IDs, duration, attendees, etc.)
- **tags**: Freeform tags for categorization
- **actionItems**: Array of tasks/follow-ups extracted from interaction
- **attachments**: Files/media related to interaction

## 3. Reminder Schema (`reminders.json`)

Root structure: object with pending and completed arrays.

```json
{
  "version": "1.0",
  "pending": [
    {
      "id": "uuid-v4",
      "contactId": "uuid-v4",
      "type": "follow-up",
      "reason": "No contact in 14 days (desired: weekly)",
      "suggestedDate": "2026-02-07",
      "priority": "medium",
      "message": "Check in with John Doe - last spoke 2 weeks ago about project X",
      "created": "2026-02-06T14:30:00Z",
      "dismissed": false,
      "snoozedUntil": null
    },
    {
      "id": "uuid-v4",
      "contactId": "uuid-v4",
      "type": "birthday",
      "reason": "Birthday in 3 days",
      "suggestedDate": "2026-02-09",
      "priority": "high",
      "message": "John Doe's birthday is Feb 9th",
      "created": "2026-02-06T09:00:00Z"
    },
    {
      "id": "uuid-v4",
      "contactId": "uuid-v4",
      "type": "action-item",
      "reason": "Overdue action item from interaction",
      "suggestedDate": "2026-02-06",
      "priority": "high",
      "message": "Send project timeline to John Doe (due: Feb 7)",
      "created": "2026-02-06T14:30:00Z",
      "linkedInteractionId": "uuid-interaction"
    }
  ],
  "completed": [
    {
      "id": "uuid-v4",
      "contactId": "uuid-v4",
      "type": "follow-up",
      "completedAt": "2026-02-05T18:22:00Z",
      "completedBy": "user-action",
      "linkedInteractionId": "uuid-new-interaction"
    }
  ]
}
```

### Reminder Field Definitions

- **id**: UUIDv4
- **contactId**: Reference to contact
- **type**: `follow-up | birthday | action-item | custom`
- **reason**: Human-readable explanation
- **suggestedDate**: ISO date for when reminder should surface
- **priority**: `low | medium | high`
- **message**: Display text for reminder
- **created**: ISO timestamp of reminder creation
- **dismissed**: Boolean (user explicitly dismissed)
- **snoozedUntil**: ISO timestamp (null if not snoozed)
- **linkedInteractionId**: Reference to related interaction (optional)
- **completedAt**: ISO timestamp when reminder was fulfilled
- **completedBy**: `user-action | auto-detected | dismissed`

## 4. Metadata Schema (`metadata.json`)

System-level tracking.

```json
{
  "version": "1.0",
  "schemaVersion": "1.0",
  "created": "2026-02-06T14:30:00Z",
  "lastBackup": "2026-02-06T14:30:00Z",
  "stats": {
    "totalContacts": 42,
    "totalInteractions": 1337,
    "oldestInteraction": "2024-01-01T00:00:00Z",
    "newestInteraction": "2026-02-06T14:30:00Z"
  }
}
```

## Design Principles

1. **Human-readable JSON**: Use readable field names, pretty-print formatting
2. **Immutable IDs**: UUIDs never change, allow for safe renames/reorganization
3. **ISO timestamps everywhere**: UTC, sortable, unambiguous
4. **Extensible**: `customFields`, open-ended tags, platform-agnostic context objects
5. **Privacy-first**: All data stays local in agent workspace, never transmitted by default
6. **Minimal duplication**: Contacts store aggregate stats; interactions store full history
7. **Graceful degradation**: Missing optional fields don't break functionality

## Migration Strategy

When schema changes:
1. Check `metadata.json` schemaVersion
2. If mismatch, run migration script
3. Create backup before migration
4. Update schemaVersion after successful migration

Future versions may add fields but should never remove required fields without migration path.
