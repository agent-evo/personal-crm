#!/usr/bin/env node
/**
 * query.js - Search/query interface for personal CRM
 * Find contacts, view interaction history, filter by tags/dates
 */

const fs = require('fs');
const path = require('path');

const SKILLS_DIR = path.join(__dirname, '..');
const DATA_DIR = path.join(SKILLS_DIR, 'data', 'personal-crm');
const CONTACTS_FILE = path.join(DATA_DIR, 'contacts.json');
const INTERACTIONS_FILE = path.join(DATA_DIR, 'interactions.json');

/** Load contacts */
function loadContacts() {
  if (!fs.existsSync(CONTACTS_FILE)) return { version: '1.0', contacts: [] };
  const raw = fs.readFileSync(CONTACTS_FILE, 'utf8');
  return JSON.parse(raw);
}

/** Load interactions */
function loadInteractions() {
  if (!fs.existsSync(INTERACTIONS_FILE)) return { version: '1.0', interactions: [] };
  const raw = fs.readFileSync(INTERACTIONS_FILE, 'utf8');
  return JSON.parse(raw);
}

/** Search contacts by name, email, tags, notes */
function searchContacts(query) {
  const data = loadContacts();
  const q = query.toLowerCase();
  
  return data.contacts.filter(c => {
    if (c.name.toLowerCase().includes(q)) return true;
    if (c.email && c.email.toLowerCase().includes(q)) return true;
    if (c.phone && c.phone.includes(q)) return true;
    if (c.tags && c.tags.some(tag => tag.toLowerCase().includes(q))) return true;
    if (c.notes && c.notes.toLowerCase().includes(q)) return true;
    return false;
  });
}

/** Get contact by ID */
function getContact(id) {
  const data = loadContacts();
  return data.contacts.find(c => c.id === id);
}

/** Get all interactions for a contact */
function getContactHistory(contactId) {
  const data = loadInteractions();
  return data.interactions
    .filter(i => i.contactId === contactId)
    .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
}

/** Search interactions by content, type, or date range */
function searchInteractions(options = {}) {
  const data = loadInteractions();
  let results = data.interactions;

  if (options.query) {
    const q = options.query.toLowerCase();
    results = results.filter(i => {
      if (i.context && i.context.toLowerCase().includes(q)) return true;
      if (i.notes && i.notes.toLowerCase().includes(q)) return true;
      if (i.actionItems && i.actionItems.some(a => a.description.toLowerCase().includes(q))) return true;
      return false;
    });
  }

  if (options.type) {
    results = results.filter(i => i.type === options.type);
  }

  if (options.contactId) {
    results = results.filter(i => i.contactId === options.contactId);
  }

  if (options.after) {
    const afterDate = new Date(options.after);
    results = results.filter(i => new Date(i.timestamp) >= afterDate);
  }

  if (options.before) {
    const beforeDate = new Date(options.before);
    results = results.filter(i => new Date(i.timestamp) <= beforeDate);
  }

  return results.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
}

/** Filter contacts by tags */
function filterByTags(tags) {
  const data = loadContacts();
  const tagSet = new Set(tags.map(t => t.toLowerCase()));
  
  return data.contacts.filter(c => {
    if (!c.tags) return false;
    return c.tags.some(tag => tagSet.has(tag.toLowerCase()));
  });
}

/** Get contacts with recent activity */
function getRecentActivity(daysBack = 30) {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - daysBack);
  
  const data = loadContacts();
  return data.contacts
    .filter(c => c.lastInteraction && new Date(c.lastInteraction) >= cutoff)
    .sort((a, b) => new Date(b.lastInteraction) - new Date(a.lastInteraction));
}

/** Get contacts with no recent activity */
function getStaleContacts(daysBack = 90) {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - daysBack);
  
  const data = loadContacts();
  return data.contacts
    .filter(c => !c.lastInteraction || new Date(c.lastInteraction) < cutoff)
    .sort((a, b) => {
      if (!a.lastInteraction) return 1;
      if (!b.lastInteraction) return -1;
      return new Date(a.lastInteraction) - new Date(b.lastInteraction);
    });
}

/** Format a contact for display */
function formatContact(contact, includeMetadata = false) {
  const lines = [];
  lines.push(`ID: ${contact.id}`);
  lines.push(`Name: ${contact.name}`);
  if (contact.email) lines.push(`Email: ${contact.email}`);
  if (contact.phone) lines.push(`Phone: ${contact.phone}`);
  if (contact.tags && contact.tags.length) lines.push(`Tags: ${contact.tags.join(', ')}`);
  if (contact.notes) lines.push(`Notes: ${contact.notes}`);
  
  if (includeMetadata) {
    if (contact.lastInteraction) {
      lines.push(`Last interaction: ${new Date(contact.lastInteraction).toLocaleString()}`);
    }
    if (contact.interactionCount) {
      lines.push(`Interaction count: ${contact.interactionCount}`);
    }
    if (contact.relationship) {
      lines.push(`Relationship: ${contact.relationship}`);
    }
    if (contact.frequency) {
      lines.push(`Contact frequency: ${contact.frequency}`);
    }
  }
  
  return lines.join('\n');
}

/** Format an interaction for display */
function formatInteraction(interaction, includeContact = false) {
  const lines = [];
  lines.push(`ID: ${interaction.id}`);
  lines.push(`Type: ${interaction.type}`);
  lines.push(`Date: ${new Date(interaction.timestamp).toLocaleString()}`);
  if (includeContact) lines.push(`Contact ID: ${interaction.contactId}`);
  if (interaction.context) lines.push(`Context: ${interaction.context}`);
  if (interaction.notes) lines.push(`Notes: ${interaction.notes}`);
  
  if (interaction.actionItems && interaction.actionItems.length) {
    lines.push('Action items:');
    interaction.actionItems.forEach(item => {
      const status = item.completed ? '✓' : '○';
      lines.push(`  ${status} ${item.description}${item.dueDate ? ` (due: ${item.dueDate})` : ''}`);
    });
  }
  
  return lines.join('\n');
}

// ─────────────────────────────────────────────────────────────────────────────
// CLI Interface
// ─────────────────────────────────────────────────────────────────────────────

const args = process.argv.slice(2);
const command = args[0];

if (!command) {
  console.log(`Usage: query.js <command> [options]

Commands:
  search <query>                  Search contacts by name, email, tags, notes
  history <contactId>             Show all interactions for a contact
  find-interactions [options]     Search interactions
    --query <text>                  Search by content
    --type <type>                   Filter by type
    --contact <contactId>           Filter by contact
    --after <YYYY-MM-DD>            After date
    --before <YYYY-MM-DD>           Before date
  by-tags <tag1> [tag2...]        Find contacts with specific tags
  recent [days]                   Contacts with activity in last N days (default: 30)
  stale [days]                    Contacts with no activity in last N days (default: 90)
  view <contactId>                Full contact profile with recent interactions
`);
  process.exit(0);
}

try {
  switch (command) {
    case 'search': {
      const query = args[1];
      if (!query) throw new Error('Search query required');
      
      const results = searchContacts(query);
      console.log(`Found ${results.length} contacts matching "${query}":\n`);
      results.forEach(c => {
        console.log(formatContact(c, true));
        console.log('─'.repeat(60));
      });
      break;
    }

    case 'history': {
      const contactId = args[1];
      if (!contactId) throw new Error('Contact ID required');
      
      const contact = getContact(contactId);
      if (!contact) throw new Error(`Contact not found: ${contactId}`);
      
      const interactions = getContactHistory(contactId);
      console.log(`Interaction history for ${contact.name} (${interactions.length} total):\n`);
      interactions.forEach(i => {
        console.log(formatInteraction(i));
        console.log('─'.repeat(60));
      });
      break;
    }

    case 'find-interactions': {
      const options = {};
      for (let i = 1; i < args.length; i++) {
        if (args[i] === '--query') options.query = args[++i];
        if (args[i] === '--type') options.type = args[++i];
        if (args[i] === '--contact') options.contactId = args[++i];
        if (args[i] === '--after') options.after = args[++i];
        if (args[i] === '--before') options.before = args[++i];
      }
      
      const results = searchInteractions(options);
      console.log(`Found ${results.length} interactions:\n`);
      results.forEach(i => {
        console.log(formatInteraction(i, true));
        console.log('─'.repeat(60));
      });
      break;
    }

    case 'by-tags': {
      const tags = args.slice(1);
      if (!tags.length) throw new Error('At least one tag required');
      
      const results = filterByTags(tags);
      console.log(`Found ${results.length} contacts with tags [${tags.join(', ')}]:\n`);
      results.forEach(c => {
        console.log(formatContact(c, true));
        console.log('─'.repeat(60));
      });
      break;
    }

    case 'recent': {
      const days = parseInt(args[1]) || 30;
      const results = getRecentActivity(days);
      console.log(`Contacts with activity in last ${days} days (${results.length} total):\n`);
      results.forEach(c => {
        console.log(formatContact(c, true));
        console.log('─'.repeat(60));
      });
      break;
    }

    case 'stale': {
      const days = parseInt(args[1]) || 90;
      const results = getStaleContacts(days);
      console.log(`Contacts with no activity in last ${days} days (${results.length} total):\n`);
      results.forEach(c => {
        console.log(formatContact(c, true));
        console.log('─'.repeat(60));
      });
      break;
    }

    case 'view': {
      const contactId = args[1];
      if (!contactId) throw new Error('Contact ID required');
      
      const contact = getContact(contactId);
      if (!contact) throw new Error(`Contact not found: ${contactId}`);
      
      const interactions = getContactHistory(contactId).slice(0, 5); // Last 5
      
      console.log('═'.repeat(60));
      console.log(formatContact(contact, true));
      console.log('═'.repeat(60));
      console.log(`\nRecent interactions (${interactions.length} of ${contact.interactionCount || 0}):\n`);
      interactions.forEach(i => {
        console.log(formatInteraction(i));
        console.log('─'.repeat(60));
      });
      break;
    }

    default:
      console.error(`Unknown command: ${command}`);
      process.exit(1);
  }
} catch (err) {
  console.error(`Error: ${err.message}`);
  process.exit(1);
}
