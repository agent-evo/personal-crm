#!/usr/bin/env node
/**
 * interactions.js - Interaction tracker for Personal CRM
 * Logs conversations, meetings, calls with context and timestamps
 */

const fs = require('fs').promises;
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = path.join(process.cwd(), 'data', 'personal-crm');
const INTERACTIONS_DIR = path.join(DATA_DIR, 'interactions');
const CONTACTS_FILE = path.join(DATA_DIR, 'contacts.json');

/**
 * Generate a UUIDv4
 */
function generateId() {
  return crypto.randomUUID();
}

/**
 * Ensure data directories exist
 */
async function ensureDataDir() {
  try {
    await fs.mkdir(INTERACTIONS_DIR, { recursive: true });
  } catch (err) {
    throw new Error(`Failed to initialize interactions directory: ${err.message}`);
  }
}

/**
 * Get interaction file path for a contact
 */
function getInteractionFilePath(contactId) {
  return path.join(INTERACTIONS_DIR, `${contactId}.json`);
}

/**
 * Load interactions for a contact
 */
async function loadInteractions(contactId) {
  await ensureDataDir();
  const filePath = getInteractionFilePath(contactId);
  
  try {
    await fs.access(filePath);
    const data = await fs.readFile(filePath, 'utf8');
    return JSON.parse(data);
  } catch {
    // File doesn't exist yet - create initial structure
    return {
      version: '1.0',
      contactId: contactId,
      interactions: []
    };
  }
}

/**
 * Save interactions for a contact
 */
async function saveInteractions(contactId, data) {
  await ensureDataDir();
  const filePath = getInteractionFilePath(contactId);
  
  try {
    await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf8');
  } catch (err) {
    throw new Error(`Failed to save interactions: ${err.message}`);
  }
}

/**
 * Update contact metadata after logging interaction
 */
async function updateContactMetadata(contactId, timestamp) {
  try {
    const data = await fs.readFile(CONTACTS_FILE, 'utf8');
    const contactsData = JSON.parse(data);
    
    const contact = contactsData.contacts.find(c => c.id === contactId);
    if (!contact) {
      throw new Error(`Contact not found: ${contactId}`);
    }
    
    contact.lastInteraction = timestamp;
    contact.interactionCount = (contact.interactionCount || 0) + 1;
    contact.updated = new Date().toISOString();
    
    await fs.writeFile(CONTACTS_FILE, JSON.stringify(contactsData, null, 2), 'utf8');
  } catch (err) {
    throw new Error(`Failed to update contact metadata: ${err.message}`);
  }
}

/**
 * Log a new interaction
 * @param {string} contactId - Contact UUID
 * @param {Object} interactionData - Interaction details
 * @returns {Object} - Created interaction with generated ID
 */
async function logInteraction(contactId, interactionData) {
  if (!contactId) {
    throw new Error('contactId is required');
  }
  
  if (!interactionData.type) {
    throw new Error('Interaction type is required');
  }
  
  const data = await loadInteractions(contactId);
  const now = new Date().toISOString();
  
  const interaction = {
    id: generateId(),
    timestamp: interactionData.timestamp || now,
    type: interactionData.type, // message | call | meeting | email | in-person | note
    channel: interactionData.channel || 'manual',
    direction: interactionData.direction || 'mutual',
    summary: interactionData.summary || '',
    fullText: interactionData.fullText || '',
    sentiment: interactionData.sentiment || 'neutral',
    context: interactionData.context || {},
    tags: interactionData.tags || [],
    actionItems: interactionData.actionItems || [],
    attachments: interactionData.attachments || []
  };
  
  // Add to beginning of array (newest first)
  data.interactions.unshift(interaction);
  
  await saveInteractions(contactId, data);
  await updateContactMetadata(contactId, interaction.timestamp);
  
  return interaction;
}

/**
 * Get interaction by ID
 */
async function getInteraction(contactId, interactionId) {
  const data = await loadInteractions(contactId);
  return data.interactions.find(i => i.id === interactionId);
}

/**
 * Get all interactions for a contact
 * @param {string} contactId - Contact UUID
 * @param {Object} options - Filter options
 * @returns {Array} - Array of interactions
 */
async function listInteractions(contactId, options = {}) {
  const data = await loadInteractions(contactId);
  let interactions = data.interactions;
  
  // Filter by type
  if (options.type) {
    interactions = interactions.filter(i => i.type === options.type);
  }
  
  // Filter by channel
  if (options.channel) {
    interactions = interactions.filter(i => i.channel === options.channel);
  }
  
  // Filter by date range
  if (options.since) {
    const sinceDate = new Date(options.since);
    interactions = interactions.filter(i => new Date(i.timestamp) >= sinceDate);
  }
  
  if (options.until) {
    const untilDate = new Date(options.until);
    interactions = interactions.filter(i => new Date(i.timestamp) <= untilDate);
  }
  
  // Filter by tags
  if (options.tags && options.tags.length > 0) {
    interactions = interactions.filter(i => 
      options.tags.some(tag => i.tags.includes(tag))
    );
  }
  
  // Limit results
  if (options.limit) {
    interactions = interactions.slice(0, options.limit);
  }
  
  return interactions;
}

/**
 * Update an existing interaction
 */
async function updateInteraction(contactId, interactionId, updates) {
  const data = await loadInteractions(contactId);
  const interaction = data.interactions.find(i => i.id === interactionId);
  
  if (!interaction) {
    throw new Error(`Interaction not found: ${interactionId}`);
  }
  
  // Update allowed fields
  const allowedFields = ['summary', 'fullText', 'sentiment', 'tags', 'actionItems', 'attachments', 'context'];
  for (const field of allowedFields) {
    if (updates[field] !== undefined) {
      interaction[field] = updates[field];
    }
  }
  
  await saveInteractions(contactId, data);
  return interaction;
}

/**
 * Delete an interaction
 */
async function deleteInteraction(contactId, interactionId) {
  const data = await loadInteractions(contactId);
  const index = data.interactions.findIndex(i => i.id === interactionId);
  
  if (index === -1) {
    throw new Error(`Interaction not found: ${interactionId}`);
  }
  
  data.interactions.splice(index, 1);
  await saveInteractions(contactId, data);
  
  // Update contact metadata (decrement count, potentially update lastInteraction)
  try {
    const contactsData = JSON.parse(await fs.readFile(CONTACTS_FILE, 'utf8'));
    const contact = contactsData.contacts.find(c => c.id === contactId);
    
    if (contact) {
      contact.interactionCount = Math.max(0, (contact.interactionCount || 0) - 1);
      
      // Update lastInteraction to most recent remaining interaction
      if (data.interactions.length > 0) {
        contact.lastInteraction = data.interactions[0].timestamp;
      } else {
        contact.lastInteraction = null;
      }
      
      contact.updated = new Date().toISOString();
      await fs.writeFile(CONTACTS_FILE, JSON.stringify(contactsData, null, 2), 'utf8');
    }
  } catch (err) {
    console.warn(`Warning: Could not update contact metadata: ${err.message}`);
  }
  
  return true;
}

/**
 * Get interactions with pending action items
 */
async function getPendingActionItems(contactId) {
  const data = await loadInteractions(contactId);
  const results = [];
  
  for (const interaction of data.interactions) {
    const pendingItems = (interaction.actionItems || []).filter(item => !item.done);
    if (pendingItems.length > 0) {
      results.push({
        interactionId: interaction.id,
        timestamp: interaction.timestamp,
        summary: interaction.summary,
        actionItems: pendingItems
      });
    }
  }
  
  return results;
}

/**
 * Mark action item as done
 */
async function completeActionItem(contactId, interactionId, actionItemText) {
  const data = await loadInteractions(contactId);
  const interaction = data.interactions.find(i => i.id === interactionId);
  
  if (!interaction) {
    throw new Error(`Interaction not found: ${interactionId}`);
  }
  
  const actionItem = interaction.actionItems.find(item => item.text === actionItemText);
  if (!actionItem) {
    throw new Error(`Action item not found: ${actionItemText}`);
  }
  
  actionItem.done = true;
  actionItem.completedAt = new Date().toISOString();
  
  await saveInteractions(contactId, data);
  return actionItem;
}

// ============================================================================
// CLI Interface
// ============================================================================

async function cli() {
  const args = process.argv.slice(2);
  const command = args[0];
  
  try {
    switch (command) {
      case 'log': {
        // log <contactId> <type> [--summary "..."] [--text "..."] [--channel X] [--direction X] [--tags "tag1,tag2"]
        const contactId = args[1];
        const type = args[2];
        
        if (!contactId || !type) {
          console.error('Usage: interactions.js log <contactId> <type> [options]');
          console.error('Types: message, call, meeting, email, in-person, note');
          console.error('Options:');
          console.error('  --summary "text"');
          console.error('  --text "full text"');
          console.error('  --channel <channel>');
          console.error('  --direction <inbound|outbound|mutual>');
          console.error('  --tags "tag1,tag2"');
          console.error('  --sentiment <positive|neutral|negative|mixed>');
          process.exit(1);
        }
        
        const interactionData = { type };
        
        // Parse optional arguments
        for (let i = 3; i < args.length; i++) {
          if (args[i] === '--summary' && args[i + 1]) {
            interactionData.summary = args[i + 1];
            i++;
          } else if (args[i] === '--text' && args[i + 1]) {
            interactionData.fullText = args[i + 1];
            i++;
          } else if (args[i] === '--channel' && args[i + 1]) {
            interactionData.channel = args[i + 1];
            i++;
          } else if (args[i] === '--direction' && args[i + 1]) {
            interactionData.direction = args[i + 1];
            i++;
          } else if (args[i] === '--tags' && args[i + 1]) {
            interactionData.tags = args[i + 1].split(',').map(t => t.trim());
            i++;
          } else if (args[i] === '--sentiment' && args[i + 1]) {
            interactionData.sentiment = args[i + 1];
            i++;
          }
        }
        
        const interaction = await logInteraction(contactId, interactionData);
        console.log('✅ Interaction logged');
        console.log(JSON.stringify(interaction, null, 2));
        break;
      }
      
      case 'list': {
        // list <contactId> [--type X] [--channel X] [--since YYYY-MM-DD] [--limit N] [--tags "tag1,tag2"]
        const contactId = args[1];
        
        if (!contactId) {
          console.error('Usage: interactions.js list <contactId> [options]');
          process.exit(1);
        }
        
        const options = {};
        for (let i = 2; i < args.length; i++) {
          if (args[i] === '--type' && args[i + 1]) {
            options.type = args[i + 1];
            i++;
          } else if (args[i] === '--channel' && args[i + 1]) {
            options.channel = args[i + 1];
            i++;
          } else if (args[i] === '--since' && args[i + 1]) {
            options.since = args[i + 1];
            i++;
          } else if (args[i] === '--until' && args[i + 1]) {
            options.until = args[i + 1];
            i++;
          } else if (args[i] === '--limit' && args[i + 1]) {
            options.limit = parseInt(args[i + 1]);
            i++;
          } else if (args[i] === '--tags' && args[i + 1]) {
            options.tags = args[i + 1].split(',').map(t => t.trim());
            i++;
          }
        }
        
        const interactions = await listInteractions(contactId, options);
        console.log(`Found ${interactions.length} interaction(s):`);
        for (const interaction of interactions) {
          console.log(`\n[${interaction.timestamp}] ${interaction.type} via ${interaction.channel}`);
          console.log(`  ${interaction.summary || '(no summary)'}`);
          if (interaction.tags.length > 0) {
            console.log(`  Tags: ${interaction.tags.join(', ')}`);
          }
        }
        break;
      }
      
      case 'get': {
        // get <contactId> <interactionId>
        const contactId = args[1];
        const interactionId = args[2];
        
        if (!contactId || !interactionId) {
          console.error('Usage: interactions.js get <contactId> <interactionId>');
          process.exit(1);
        }
        
        const interaction = await getInteraction(contactId, interactionId);
        if (!interaction) {
          console.error('Interaction not found');
          process.exit(1);
        }
        
        console.log(JSON.stringify(interaction, null, 2));
        break;
      }
      
      case 'update': {
        // update <contactId> <interactionId> --summary "..." [--text "..."] [--tags "..."]
        const contactId = args[1];
        const interactionId = args[2];
        
        if (!contactId || !interactionId) {
          console.error('Usage: interactions.js update <contactId> <interactionId> [options]');
          process.exit(1);
        }
        
        const updates = {};
        for (let i = 3; i < args.length; i++) {
          if (args[i] === '--summary' && args[i + 1]) {
            updates.summary = args[i + 1];
            i++;
          } else if (args[i] === '--text' && args[i + 1]) {
            updates.fullText = args[i + 1];
            i++;
          } else if (args[i] === '--tags' && args[i + 1]) {
            updates.tags = args[i + 1].split(',').map(t => t.trim());
            i++;
          } else if (args[i] === '--sentiment' && args[i + 1]) {
            updates.sentiment = args[i + 1];
            i++;
          }
        }
        
        const interaction = await updateInteraction(contactId, interactionId, updates);
        console.log('✅ Interaction updated');
        console.log(JSON.stringify(interaction, null, 2));
        break;
      }
      
      case 'delete': {
        // delete <contactId> <interactionId>
        const contactId = args[1];
        const interactionId = args[2];
        
        if (!contactId || !interactionId) {
          console.error('Usage: interactions.js delete <contactId> <interactionId>');
          process.exit(1);
        }
        
        await deleteInteraction(contactId, interactionId);
        console.log('✅ Interaction deleted');
        break;
      }
      
      case 'action-items': {
        // action-items <contactId>
        const contactId = args[1];
        
        if (!contactId) {
          console.error('Usage: interactions.js action-items <contactId>');
          process.exit(1);
        }
        
        const results = await getPendingActionItems(contactId);
        if (results.length === 0) {
          console.log('No pending action items');
        } else {
          console.log(`Found ${results.length} interaction(s) with pending action items:\n`);
          for (const result of results) {
            console.log(`[${result.timestamp}] ${result.summary}`);
            for (const item of result.actionItems) {
              const dueStr = item.dueDate ? ` (due: ${item.dueDate})` : '';
              console.log(`  ☐ ${item.text}${dueStr}`);
            }
            console.log('');
          }
        }
        break;
      }
      
      case 'complete-action': {
        // complete-action <contactId> <interactionId> "<action item text>"
        const contactId = args[1];
        const interactionId = args[2];
        const actionItemText = args[3];
        
        if (!contactId || !interactionId || !actionItemText) {
          console.error('Usage: interactions.js complete-action <contactId> <interactionId> "<action item text>"');
          process.exit(1);
        }
        
        const actionItem = await completeActionItem(contactId, interactionId, actionItemText);
        console.log('✅ Action item completed');
        console.log(JSON.stringify(actionItem, null, 2));
        break;
      }
      
      default:
        console.log('Personal CRM - Interactions');
        console.log('');
        console.log('Commands:');
        console.log('  log <contactId> <type> [options]         Log new interaction');
        console.log('  list <contactId> [options]               List interactions');
        console.log('  get <contactId> <interactionId>          Get interaction details');
        console.log('  update <contactId> <interactionId> [opts] Update interaction');
        console.log('  delete <contactId> <interactionId>       Delete interaction');
        console.log('  action-items <contactId>                 List pending action items');
        console.log('  complete-action <contactId> <interactionId> "text"  Mark action item done');
        console.log('');
        console.log('Interaction types: message, call, meeting, email, in-person, note');
        console.log('');
        console.log('Examples:');
        console.log('  interactions.js log abc-123 message --summary "Discussed project X" --channel telegram');
        console.log('  interactions.js list abc-123 --type meeting --since 2026-01-01');
        console.log('  interactions.js action-items abc-123');
        process.exit(command ? 1 : 0);
    }
  } catch (err) {
    console.error('Error:', err.message);
    process.exit(1);
  }
}

// Export functions for use as module
module.exports = {
  logInteraction,
  getInteraction,
  listInteractions,
  updateInteraction,
  deleteInteraction,
  getPendingActionItems,
  completeActionItem
};

// Run CLI if called directly
if (require.main === module) {
  cli();
}
