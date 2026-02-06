#!/usr/bin/env node
/**
 * reminders.js - Reminder system for Personal CRM
 * Suggests follow-ups based on last contact + frequency rules
 */

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '../data/personal-crm');
const CONTACTS_FILE = path.join(DATA_DIR, 'contacts.json');
const INTERACTIONS_DIR = path.join(DATA_DIR, 'interactions');
const REMINDERS_FILE = path.join(DATA_DIR, 'reminders.json');

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// Load data
function loadContacts() {
  if (!fs.existsSync(CONTACTS_FILE)) return [];
  const data = JSON.parse(fs.readFileSync(CONTACTS_FILE, 'utf-8'));
  return data.contacts || [];
}

function loadInteractions() {
  if (!fs.existsSync(INTERACTIONS_DIR)) return [];
  const allInteractions = [];
  const files = fs.readdirSync(INTERACTIONS_DIR).filter(f => f.endsWith('.json'));
  for (const file of files) {
    const data = JSON.parse(fs.readFileSync(path.join(INTERACTIONS_DIR, file), 'utf-8'));
    const contactId = data.contactId;
    const interactions = data.interactions || [];
    // Add contactId to each interaction for context
    interactions.forEach(i => i.contactId = contactId);
    allInteractions.push(...interactions);
  }
  return allInteractions;
}

function loadReminders() {
  if (!fs.existsSync(REMINDERS_FILE)) return [];
  return JSON.parse(fs.readFileSync(REMINDERS_FILE, 'utf-8'));
}

function saveReminders(reminders) {
  fs.writeFileSync(REMINDERS_FILE, JSON.stringify(reminders, null, 2));
}

// Generate reminders based on contact frequency preferences and last interaction
function generateReminders() {
  const contacts = loadContacts();
  const interactions = loadInteractions();
  const now = Date.now();
  const suggestions = [];

  for (const contact of contacts) {
    // Skip if no frequency preference or archived
    if (!contact.metadata?.followUpFrequencyDays || contact.archived) continue;

    const frequencyMs = contact.metadata.followUpFrequencyDays * 24 * 60 * 60 * 1000;
    const lastContactMs = contact.metadata?.lastContact || contact.created;
    const timeSinceContact = now - lastContactMs;
    
    if (timeSinceContact >= frequencyMs) {
      // Get recent interactions for context
      const recentInteractions = interactions
        .filter(i => i.contactId === contact.id)
        .sort((a, b) => b.timestamp - a.timestamp)
        .slice(0, 3);

      const daysSince = Math.floor(timeSinceContact / (24 * 60 * 60 * 1000));
      
      suggestions.push({
        contactId: contact.id,
        contactName: contact.name,
        reason: `${daysSince} days since last contact (frequency: ${contact.metadata.followUpFrequencyDays} days)`,
        daysSinceContact: daysSince,
        lastContactDate: new Date(lastContactMs).toISOString(),
        suggestedContext: recentInteractions.length > 0 
          ? `Last interaction: ${recentInteractions[0].type} - ${recentInteractions[0].summary || 'No summary'}`
          : 'No previous interactions logged',
        priority: timeSinceContact > frequencyMs * 2 ? 'high' : 'normal'
      });
    }
  }

  return suggestions.sort((a, b) => b.daysSinceContact - a.daysSinceContact);
}

// Create manual reminder
function createReminder(contactId, message, dueDate) {
  const contacts = loadContacts();
  const contact = contacts.find(c => c.id === contactId);
  if (!contact) {
    console.error(`Contact not found: ${contactId}`);
    process.exit(1);
  }

  const reminders = loadReminders();
  const reminder = {
    id: `rem_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
    contactId,
    contactName: contact.name,
    message,
    dueDate: new Date(dueDate).toISOString(),
    created: Date.now(),
    completed: false
  };

  reminders.push(reminder);
  saveReminders(reminders);
  
  console.log('✅ Reminder created:');
  console.log(JSON.stringify(reminder, null, 2));
}

// List reminders
function listReminders(options = {}) {
  const reminders = loadReminders();
  const now = Date.now();
  
  let filtered = reminders;
  
  // Filter by status
  if (options.active) {
    filtered = filtered.filter(r => !r.completed);
  } else if (options.completed) {
    filtered = filtered.filter(r => r.completed);
  }
  
  // Filter by overdue
  if (options.overdue) {
    filtered = filtered.filter(r => !r.completed && new Date(r.dueDate).getTime() < now);
  }
  
  // Filter by contact
  if (options.contactId) {
    filtered = filtered.filter(r => r.contactId === options.contactId);
  }
  
  // Sort by due date
  filtered.sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));
  
  if (filtered.length === 0) {
    console.log('No reminders found.');
    return;
  }
  
  console.log(`\n📅 Reminders (${filtered.length}):\n`);
  for (const reminder of filtered) {
    const dueDate = new Date(reminder.dueDate);
    const isPast = dueDate.getTime() < now;
    const status = reminder.completed ? '✅' : (isPast ? '🔴' : '⏰');
    const dateStr = dueDate.toLocaleDateString();
    
    console.log(`${status} [${reminder.id}] ${reminder.contactName}`);
    console.log(`   Due: ${dateStr}${isPast && !reminder.completed ? ' (OVERDUE)' : ''}`);
    console.log(`   ${reminder.message}`);
    console.log('');
  }
}

// Complete reminder
function completeReminder(reminderId) {
  const reminders = loadReminders();
  const reminder = reminders.find(r => r.id === reminderId);
  
  if (!reminder) {
    console.error(`Reminder not found: ${reminderId}`);
    process.exit(1);
  }
  
  if (reminder.completed) {
    console.log('⚠️  Reminder already completed.');
    return;
  }
  
  reminder.completed = true;
  reminder.completedAt = Date.now();
  
  saveReminders(reminders);
  console.log(`✅ Reminder completed: ${reminder.message}`);
}

// Delete reminder
function deleteReminder(reminderId) {
  const reminders = loadReminders();
  const index = reminders.findIndex(r => r.id === reminderId);
  
  if (index === -1) {
    console.error(`Reminder not found: ${reminderId}`);
    process.exit(1);
  }
  
  const deleted = reminders.splice(index, 1)[0];
  saveReminders(reminders);
  
  console.log(`🗑️  Reminder deleted: ${deleted.message}`);
}

// Show suggested follow-ups
function showSuggestions(options = {}) {
  const suggestions = generateReminders();
  
  let filtered = suggestions;
  
  // Filter by priority
  if (options.priority) {
    filtered = filtered.filter(s => s.priority === options.priority);
  }
  
  // Limit results
  if (options.limit) {
    filtered = filtered.slice(0, parseInt(options.limit));
  }
  
  if (filtered.length === 0) {
    console.log('✨ No follow-ups needed! All contacts up to date.');
    return;
  }
  
  console.log(`\n💡 Suggested Follow-ups (${filtered.length}):\n`);
  for (const suggestion of filtered) {
    const priorityBadge = suggestion.priority === 'high' ? '🔴 HIGH' : '⚪ Normal';
    console.log(`${priorityBadge} ${suggestion.contactName} [${suggestion.contactId}]`);
    console.log(`   ${suggestion.reason}`);
    console.log(`   Last contact: ${suggestion.lastContactDate.split('T')[0]}`);
    console.log(`   Context: ${suggestion.suggestedContext}`);
    console.log('');
  }
}

// CLI
const args = process.argv.slice(2);
const command = args[0];

switch (command) {
  case 'create':
    // Usage: reminders.js create <contactId> <message> <dueDate>
    if (args.length < 4) {
      console.error('Usage: reminders.js create <contactId> <message> <dueDate>');
      console.error('Example: reminders.js create cont_123 "Check in about project" "2026-02-15"');
      process.exit(1);
    }
    createReminder(args[1], args[2], args[3]);
    break;

  case 'list':
    // Usage: reminders.js list [--active|--completed|--overdue] [--contact <id>]
    listReminders({
      active: args.includes('--active'),
      completed: args.includes('--completed'),
      overdue: args.includes('--overdue'),
      contactId: args.includes('--contact') ? args[args.indexOf('--contact') + 1] : null
    });
    break;

  case 'complete':
    // Usage: reminders.js complete <reminderId>
    if (args.length < 2) {
      console.error('Usage: reminders.js complete <reminderId>');
      process.exit(1);
    }
    completeReminder(args[1]);
    break;

  case 'delete':
    // Usage: reminders.js delete <reminderId>
    if (args.length < 2) {
      console.error('Usage: reminders.js delete <reminderId>');
      process.exit(1);
    }
    deleteReminder(args[1]);
    break;

  case 'suggest':
    // Usage: reminders.js suggest [--priority high|normal] [--limit N]
    showSuggestions({
      priority: args.includes('--priority') ? args[args.indexOf('--priority') + 1] : null,
      limit: args.includes('--limit') ? args[args.indexOf('--limit') + 1] : null
    });
    break;

  case 'help':
  default:
    console.log(`
Personal CRM - Reminder System

COMMANDS:
  create <contactId> <message> <dueDate>     Create manual reminder
  list [--active|--completed|--overdue]      List reminders (filter by status)
       [--contact <id>]                      Filter by contact
  complete <reminderId>                      Mark reminder as complete
  delete <reminderId>                        Delete reminder
  suggest [--priority high|normal]           Show suggested follow-ups
          [--limit N]                        Limit number of suggestions

EXAMPLES:
  reminders.js create cont_123 "Check in about project" "2026-02-15"
  reminders.js list --active
  reminders.js list --overdue
  reminders.js complete rem_123
  reminders.js suggest --priority high
  reminders.js suggest --limit 5
`);
    break;
}
