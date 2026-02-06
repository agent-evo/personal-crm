#!/usr/bin/env node
/**
 * contacts.js - Core data layer for Personal CRM contacts
 * Provides CRUD operations with JSON file storage
 */

const fs = require('fs').promises;
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = path.join(process.cwd(), 'data', 'personal-crm');
const CONTACTS_FILE = path.join(DATA_DIR, 'contacts.json');

/**
 * Generate a UUIDv4
 */
function generateId() {
  return crypto.randomUUID();
}

/**
 * Ensure data directory and files exist
 */
async function ensureDataDir() {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    
    // Check if contacts.json exists
    try {
      await fs.access(CONTACTS_FILE);
    } catch {
      // Create initial contacts.json
      const initialData = {
        version: '1.0',
        contacts: []
      };
      await fs.writeFile(CONTACTS_FILE, JSON.stringify(initialData, null, 2), 'utf8');
    }
  } catch (err) {
    throw new Error(`Failed to initialize data directory: ${err.message}`);
  }
}

/**
 * Load contacts from disk
 */
async function loadContacts() {
  await ensureDataDir();
  try {
    const data = await fs.readFile(CONTACTS_FILE, 'utf8');
    return JSON.parse(data);
  } catch (err) {
    throw new Error(`Failed to load contacts: ${err.message}`);
  }
}

/**
 * Save contacts to disk
 */
async function saveContacts(data) {
  await ensureDataDir();
  try {
    await fs.writeFile(CONTACTS_FILE, JSON.stringify(data, null, 2), 'utf8');
  } catch (err) {
    throw new Error(`Failed to save contacts: ${err.message}`);
  }
}

/**
 * Create a new contact
 * @param {Object} contactData - Contact fields (name required)
 * @returns {Object} - Created contact with generated ID and timestamps
 */
async function createContact(contactData) {
  if (!contactData.name) {
    throw new Error('Contact name is required');
  }

  const data = await loadContacts();
  const now = new Date().toISOString();

  const contact = {
    id: generateId(),
    name: contactData.name,
    aliases: contactData.aliases || [],
    handles: contactData.handles || {},
    tags: contactData.tags || [],
    notes: contactData.notes || '',
    priority: contactData.priority || 'medium',
    preferredContactMethod: contactData.preferredContactMethod || null,
    desiredContactFrequency: contactData.desiredContactFrequency || null,
    timezone: contactData.timezone || null,
    birthday: contactData.birthday || null,
    created: now,
    updated: now,
    lastInteraction: null,
    interactionCount: 0,
    customFields: contactData.customFields || {}
  };

  data.contacts.push(contact);
  await saveContacts(data);

  return contact;
}

/**
 * Get contact by ID
 * @param {string} id - Contact UUID
 * @returns {Object|null} - Contact object or null if not found
 */
async function getContactById(id) {
  const data = await loadContacts();
  return data.contacts.find(c => c.id === id) || null;
}

/**
 * Find contacts by query (name, alias, or handle)
 * @param {string} query - Search term
 * @returns {Array} - Matching contacts
 */
async function findContacts(query) {
  const data = await loadContacts();
  const lowerQuery = query.toLowerCase();

  return data.contacts.filter(contact => {
    // Search name
    if (contact.name.toLowerCase().includes(lowerQuery)) return true;

    // Search aliases
    if (contact.aliases.some(alias => alias.toLowerCase().includes(lowerQuery))) return true;

    // Search handles
    const handleValues = Object.values(contact.handles).map(h => h.toLowerCase());
    if (handleValues.some(handle => handle.includes(lowerQuery))) return true;

    // Search tags
    if (contact.tags.some(tag => tag.toLowerCase().includes(lowerQuery))) return true;

    return false;
  });
}

/**
 * Update a contact
 * @param {string} id - Contact UUID
 * @param {Object} updates - Fields to update
 * @returns {Object|null} - Updated contact or null if not found
 */
async function updateContact(id, updates) {
  const data = await loadContacts();
  const index = data.contacts.findIndex(c => c.id === id);

  if (index === -1) return null;

  // Don't allow ID changes
  delete updates.id;
  delete updates.created;

  // Update timestamp
  updates.updated = new Date().toISOString();

  // Merge updates
  data.contacts[index] = {
    ...data.contacts[index],
    ...updates
  };

  await saveContacts(data);
  return data.contacts[index];
}

/**
 * Delete a contact
 * @param {string} id - Contact UUID
 * @returns {boolean} - True if deleted, false if not found
 */
async function deleteContact(id) {
  const data = await loadContacts();
  const initialLength = data.contacts.length;

  data.contacts = data.contacts.filter(c => c.id !== id);

  if (data.contacts.length === initialLength) return false;

  await saveContacts(data);
  return true;
}

/**
 * List all contacts with optional filtering
 * @param {Object} filters - Optional filters (tags, priority)
 * @returns {Array} - Filtered contacts
 */
async function listContacts(filters = {}) {
  const data = await loadContacts();
  let contacts = data.contacts;

  // Filter by tags
  if (filters.tags && filters.tags.length > 0) {
    contacts = contacts.filter(contact =>
      filters.tags.some(tag => contact.tags.includes(tag))
    );
  }

  // Filter by priority
  if (filters.priority) {
    contacts = contacts.filter(contact => contact.priority === filters.priority);
  }

  // Sort by last interaction (most recent first), then by name
  contacts.sort((a, b) => {
    if (a.lastInteraction && b.lastInteraction) {
      return new Date(b.lastInteraction) - new Date(a.lastInteraction);
    }
    if (a.lastInteraction) return -1;
    if (b.lastInteraction) return 1;
    return a.name.localeCompare(b.name);
  });

  return contacts;
}

/**
 * Update interaction metadata for a contact
 * @param {string} id - Contact UUID
 * @param {string} timestamp - ISO timestamp of interaction
 * @returns {Object|null} - Updated contact or null if not found
 */
async function recordInteraction(id, timestamp = new Date().toISOString()) {
  const data = await loadContacts();
  const index = data.contacts.findIndex(c => c.id === id);

  if (index === -1) return null;

  data.contacts[index].lastInteraction = timestamp;
  data.contacts[index].interactionCount += 1;
  data.contacts[index].updated = new Date().toISOString();

  await saveContacts(data);
  return data.contacts[index];
}

/**
 * Get contacts needing follow-up based on desired frequency
 * @returns {Array} - Contacts that need follow-up
 */
async function getContactsNeedingFollowUp() {
  const data = await loadContacts();
  const now = new Date();
  const needFollowUp = [];

  const frequencyMs = {
    daily: 24 * 60 * 60 * 1000,
    weekly: 7 * 24 * 60 * 60 * 1000,
    monthly: 30 * 24 * 60 * 60 * 1000,
    quarterly: 90 * 24 * 60 * 60 * 1000,
    yearly: 365 * 24 * 60 * 60 * 1000
  };

  for (const contact of data.contacts) {
    if (!contact.desiredContactFrequency || contact.desiredContactFrequency === 'never') {
      continue;
    }

    if (!contact.lastInteraction) {
      // Never contacted - suggest follow-up
      needFollowUp.push({
        contact,
        reason: 'No interaction recorded',
        daysSince: null
      });
      continue;
    }

    const lastContact = new Date(contact.lastInteraction);
    const msSince = now - lastContact;
    const daysSince = Math.floor(msSince / (24 * 60 * 60 * 1000));
    const threshold = frequencyMs[contact.desiredContactFrequency];

    if (msSince > threshold) {
      needFollowUp.push({
        contact,
        reason: `Last contact ${daysSince} days ago (desired: ${contact.desiredContactFrequency})`,
        daysSince
      });
    }
  }

  // Sort by priority and days since last contact
  needFollowUp.sort((a, b) => {
    const priorityOrder = { high: 0, medium: 1, low: 2 };
    const priorityDiff = priorityOrder[a.contact.priority] - priorityOrder[b.contact.priority];
    if (priorityDiff !== 0) return priorityDiff;

    if (a.daysSince === null) return -1;
    if (b.daysSince === null) return 1;
    return b.daysSince - a.daysSince;
  });

  return needFollowUp;
}

// CLI interface
if (require.main === module) {
  const [,, command, ...args] = process.argv;

  (async () => {
    try {
      switch (command) {
        case 'create': {
          const name = args[0];
          if (!name) {
            console.error('Usage: contacts.js create <name> [--tag tag1,tag2] [--priority low|medium|high]');
            process.exit(1);
          }

          const contactData = { name };
          
          // Parse optional flags
          for (let i = 1; i < args.length; i += 2) {
            const flag = args[i];
            const value = args[i + 1];
            
            if (flag === '--tag' || flag === '--tags') {
              contactData.tags = value.split(',');
            } else if (flag === '--priority') {
              contactData.priority = value;
            } else if (flag === '--notes') {
              contactData.notes = value;
            } else if (flag === '--frequency') {
              contactData.desiredContactFrequency = value;
            }
          }

          const contact = await createContact(contactData);
          console.log('Created contact:');
          console.log(JSON.stringify(contact, null, 2));
          break;
        }

        case 'get': {
          const id = args[0];
          if (!id) {
            console.error('Usage: contacts.js get <id>');
            process.exit(1);
          }

          const contact = await getContactById(id);
          if (contact) {
            console.log(JSON.stringify(contact, null, 2));
          } else {
            console.log('Contact not found');
            process.exit(1);
          }
          break;
        }

        case 'find': {
          const query = args[0];
          if (!query) {
            console.error('Usage: contacts.js find <query>');
            process.exit(1);
          }

          const contacts = await findContacts(query);
          console.log(`Found ${contacts.length} contact(s):`);
          contacts.forEach(c => {
            console.log(`\n${c.name} (${c.id})`);
            console.log(`  Tags: ${c.tags.join(', ') || 'none'}`);
            console.log(`  Last interaction: ${c.lastInteraction || 'never'}`);
          });
          break;
        }

        case 'list': {
          const contacts = await listContacts();
          console.log(`Total contacts: ${contacts.length}\n`);
          contacts.forEach(c => {
            console.log(`${c.name} (${c.priority})`);
            console.log(`  ID: ${c.id}`);
            console.log(`  Tags: ${c.tags.join(', ') || 'none'}`);
            console.log(`  Last interaction: ${c.lastInteraction || 'never'}`);
            console.log(`  Interactions: ${c.interactionCount}`);
            console.log('');
          });
          break;
        }

        case 'update': {
          const id = args[0];
          if (!id || args.length < 3) {
            console.error('Usage: contacts.js update <id> --field value');
            process.exit(1);
          }

          const updates = {};
          for (let i = 1; i < args.length; i += 2) {
            const flag = args[i];
            const value = args[i + 1];
            
            if (flag === '--name') updates.name = value;
            else if (flag === '--notes') updates.notes = value;
            else if (flag === '--priority') updates.priority = value;
            else if (flag === '--tags') updates.tags = value.split(',');
            else if (flag === '--frequency') updates.desiredContactFrequency = value;
          }

          const contact = await updateContact(id, updates);
          if (contact) {
            console.log('Updated contact:');
            console.log(JSON.stringify(contact, null, 2));
          } else {
            console.log('Contact not found');
            process.exit(1);
          }
          break;
        }

        case 'delete': {
          const id = args[0];
          if (!id) {
            console.error('Usage: contacts.js delete <id>');
            process.exit(1);
          }

          const deleted = await deleteContact(id);
          if (deleted) {
            console.log('Contact deleted');
          } else {
            console.log('Contact not found');
            process.exit(1);
          }
          break;
        }

        case 'record-interaction': {
          const id = args[0];
          if (!id) {
            console.error('Usage: contacts.js record-interaction <id> [timestamp]');
            process.exit(1);
          }

          const timestamp = args[1] || new Date().toISOString();
          const contact = await recordInteraction(id, timestamp);
          if (contact) {
            console.log('Interaction recorded:');
            console.log(`${contact.name}: ${contact.interactionCount} interactions, last: ${contact.lastInteraction}`);
          } else {
            console.log('Contact not found');
            process.exit(1);
          }
          break;
        }

        case 'follow-ups': {
          const needFollowUp = await getContactsNeedingFollowUp();
          console.log(`${needFollowUp.length} contact(s) need follow-up:\n`);
          needFollowUp.forEach(({ contact, reason, daysSince }) => {
            console.log(`${contact.name} (${contact.priority})`);
            console.log(`  Reason: ${reason}`);
            console.log(`  Preferred method: ${contact.preferredContactMethod || 'not set'}`);
            console.log('');
          });
          break;
        }

        default:
          console.log('Personal CRM - Contacts Manager');
          console.log('');
          console.log('Commands:');
          console.log('  create <name> [--tag t1,t2] [--priority low|medium|high] [--notes "..."] [--frequency daily|weekly|monthly]');
          console.log('  get <id>');
          console.log('  find <query>');
          console.log('  list');
          console.log('  update <id> --field value');
          console.log('  delete <id>');
          console.log('  record-interaction <id> [timestamp]');
          console.log('  follow-ups');
          process.exit(command ? 1 : 0);
      }
    } catch (err) {
      console.error('Error:', err.message);
      process.exit(1);
    }
  })();
}

module.exports = {
  createContact,
  getContactById,
  findContacts,
  updateContact,
  deleteContact,
  listContacts,
  recordInteraction,
  getContactsNeedingFollowUp,
  generateId,
  ensureDataDir
};
