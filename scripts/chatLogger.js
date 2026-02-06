#!/usr/bin/env node
/**
 * chatLogger.js - Auto-log DMs/mentions from messaging platforms
 * 
 * Usage:
 *   node chatLogger.js log-message <platform> <senderId> <senderName> <message> [--context "<additional context>"]
 *   node chatLogger.js log-dm <platform> <senderId> <senderName> <message>
 *   node chatLogger.js log-mention <platform> <senderId> <senderName> <message> <channelName>
 *   node chatLogger.js configure-auto-log <enabled|disabled>
 *   node chatLogger.js status
 * 
 * Platforms: telegram, slack, discord, signal, whatsapp, imessage
 * 
 * Called by OpenClaw message handlers to automatically log conversations
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Import existing modules
const contactsPath = path.join(__dirname, 'contacts.js');
const interactionsPath = path.join(__dirname, 'interactions.js');

const contacts = require(contactsPath);
const interactions = require(interactionsPath);

// Data directory
const DATA_DIR = path.join(__dirname, '..', 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'chat-logger-config.json');

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// Default config
const DEFAULT_CONFIG = {
  autoLogEnabled: true,
  platforms: {
    telegram: { enabled: true, logDMs: true, logMentions: true },
    slack: { enabled: true, logDMs: true, logMentions: true },
    discord: { enabled: true, logDMs: true, logMentions: true },
    signal: { enabled: true, logDMs: true, logMentions: false },
    whatsapp: { enabled: true, logDMs: true, logMentions: false },
    imessage: { enabled: true, logDMs: true, logMentions: false }
  },
  minMessageLength: 10, // Don't log very short messages like "ok" or "👍"
  ignorePatterns: ['^/\\w+', '^!\\w+'], // Ignore bot commands
  autoCreateContacts: true
};

// Load config
function loadConfig() {
  if (fs.existsSync(CONFIG_FILE)) {
    const data = fs.readFileSync(CONFIG_FILE, 'utf-8');
    return JSON.parse(data);
  }
  return DEFAULT_CONFIG;
}

// Save config
function saveConfig(config) {
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), 'utf-8');
}

// Check if message should be logged
function shouldLogMessage(platform, message, isDM, isMention) {
  const config = loadConfig();
  
  if (!config.autoLogEnabled) return false;
  
  const platformConfig = config.platforms[platform];
  if (!platformConfig || !platformConfig.enabled) return false;
  
  if (isDM && !platformConfig.logDMs) return false;
  if (isMention && !platformConfig.logMentions) return false;
  
  // Check message length
  if (message.trim().length < config.minMessageLength) return false;
  
  // Check ignore patterns
  for (const pattern of config.ignorePatterns) {
    if (new RegExp(pattern).test(message.trim())) {
      return false;
    }
  }
  
  return true;
}

// Find or create contact by platform handle/ID
async function findOrCreateContact(platform, senderId, senderName) {
  const config = loadConfig();
  
  // Search for existing contact by platform handle
  const allContacts = await contacts.listContacts();
  
  let contact = allContacts.find(c => 
    c.handles && c.handles[platform] === senderId
  );
  
  if (contact) {
    return contact;
  }
  
  // Auto-create if enabled
  if (config.autoCreateContacts) {
    const newContact = {
      name: senderName,
      handles: { [platform]: senderId },
      tags: [platform, 'auto-created'],
      notes: `Auto-created from ${platform} interaction`
    };
    
    const contactId = await contacts.createContact(newContact);
    return await contacts.getContactById(contactId);
  }
  
  return null;
}

// Log a message
async function logMessage(platform, senderId, senderName, message, context = null, isDM = true, isMention = false) {
  // Check if we should log this
  if (!shouldLogMessage(platform, message, isDM, isMention)) {
    console.log('⏭️  Message not logged (filtered by config)');
    return null;
  }
  
  // Find or create contact
  const contact = await findOrCreateContact(platform, senderId, senderName);
  
  if (!contact) {
    console.error('❌ Contact not found and auto-creation is disabled');
    return null;
  }
  
  // Build interaction
  const interactionType = isDM ? 'message' : 'mention';
  const interactionContext = context || `${platform} ${interactionType}`;
  
  const interactionData = {
    type: 'message',
    channel: platform,
    direction: 'inbound',
    summary: message.substring(0, 100) + (message.length > 100 ? '...' : ''),
    fullText: message,
    metadata: {
      platform,
      isDM,
      isMention,
      senderId,
      senderName,
      context: interactionContext
    }
  };
  
  const interactionId = await interactions.logInteraction(contact.id, interactionData);
  
  console.log(`✅ Logged ${interactionType} from ${contact.name} (${platform})`);
  console.log(`   Interaction ID: ${interactionId}`);
  console.log(`   Contact ID: ${contact.id}`);
  
  return { contactId: contact.id, interactionId };
}

// CLI
const args = process.argv.slice(2);
const command = args[0];

if (!command) {
  console.log(`chatLogger.js - Auto-log DMs/mentions from messaging platforms

Usage:
  log-message <platform> <senderId> <senderName> <message> [--context "<context>"]
      Log a message from any platform
      
  log-dm <platform> <senderId> <senderName> <message>
      Log a direct message
      
  log-mention <platform> <senderId> <senderName> <message> <channelName>
      Log a mention in a channel/group
      
  configure-auto-log <enabled|disabled>
      Enable or disable automatic logging
      
  configure-platform <platform> --dm <true|false> --mention <true|false>
      Configure logging for a specific platform
      
  status
      Show current configuration
      
Platforms: telegram, slack, discord, signal, whatsapp, imessage`);
  process.exit(0);
}

(async () => {
  try {
    switch (command) {
      case 'log-message': {
        const [, platform, senderId, senderName, message, ...rest] = args;
        if (!platform || !senderId || !senderName || !message) {
          console.error('Usage: log-message <platform> <senderId> <senderName> <message> [--context "<context>"]');
          process.exit(1);
        }
        
        let context = null;
        const contextIndex = rest.indexOf('--context');
        if (contextIndex !== -1 && rest[contextIndex + 1]) {
          context = rest[contextIndex + 1];
        }
        
        await logMessage(platform, senderId, senderName, message, context, true, false);
        break;
      }
      
      case 'log-dm': {
        const [, platform, senderId, senderName, message] = args;
        if (!platform || !senderId || !senderName || !message) {
          console.error('Usage: log-dm <platform> <senderId> <senderName> <message>');
          process.exit(1);
        }
        await logMessage(platform, senderId, senderName, message, `${platform} DM`, true, false);
        break;
      }
      
      case 'log-mention': {
        const [, platform, senderId, senderName, message, channelName] = args;
        if (!platform || !senderId || !senderName || !message || !channelName) {
          console.error('Usage: log-mention <platform> <senderId> <senderName> <message> <channelName>');
          process.exit(1);
        }
        await logMessage(platform, senderId, senderName, message, `Mentioned in ${channelName}`, false, true);
        break;
      }
      
      case 'configure-auto-log': {
        const [, status] = args;
        if (status !== 'enabled' && status !== 'disabled') {
          console.error('Usage: configure-auto-log <enabled|disabled>');
          process.exit(1);
        }
        
        const config = loadConfig();
        config.autoLogEnabled = (status === 'enabled');
        saveConfig(config);
        
        console.log(`✅ Auto-logging ${config.autoLogEnabled ? 'enabled' : 'disabled'}`);
        break;
      }
      
      case 'configure-platform': {
        const [, platform, ...rest] = args;
        if (!platform) {
          console.error('Usage: configure-platform <platform> --dm <true|false> --mention <true|false>');
          process.exit(1);
        }
        
        const config = loadConfig();
        if (!config.platforms[platform]) {
          console.error(`❌ Unknown platform: ${platform}`);
          process.exit(1);
        }
        
        const dmIndex = rest.indexOf('--dm');
        if (dmIndex !== -1 && rest[dmIndex + 1]) {
          config.platforms[platform].logDMs = (rest[dmIndex + 1] === 'true');
        }
        
        const mentionIndex = rest.indexOf('--mention');
        if (mentionIndex !== -1 && rest[mentionIndex + 1]) {
          config.platforms[platform].logMentions = (rest[mentionIndex + 1] === 'true');
        }
        
        saveConfig(config);
        console.log(`✅ Platform config updated for ${platform}`);
        console.log(`   Log DMs: ${config.platforms[platform].logDMs}`);
        console.log(`   Log Mentions: ${config.platforms[platform].logMentions}`);
        break;
      }
      
      case 'status': {
        const config = loadConfig();
        console.log('─── Chat Logger Configuration ───');
        console.log(`Auto-logging: ${config.autoLogEnabled ? '✅ Enabled' : '❌ Disabled'}`);
        console.log(`Auto-create contacts: ${config.autoCreateContacts ? '✅ Yes' : '❌ No'}`);
        console.log(`Min message length: ${config.minMessageLength} chars`);
        console.log(`\nPlatforms:`);
        
        for (const [platform, settings] of Object.entries(config.platforms)) {
          const status = settings.enabled ? '✅' : '❌';
          const dmStatus = settings.logDMs ? 'DMs✓' : 'DMs✗';
          const mentionStatus = settings.logMentions ? 'Mentions✓' : 'Mentions✗';
          console.log(`  ${status} ${platform.padEnd(10)} ${dmStatus.padEnd(8)} ${mentionStatus}`);
        }
        
        console.log(`\nIgnore patterns: ${config.ignorePatterns.join(', ')}`);
        break;
      }
      
      default:
        console.error(`❌ Unknown command: ${command}`);
        process.exit(1);
    }
  } catch (err) {
    console.error('❌ Error:', err.message);
    process.exit(1);
  }
})();
