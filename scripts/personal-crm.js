#!/usr/bin/env node
/**
 * personal-crm.js - Unified CLI entry point for Personal CRM
 * 
 * Routes commands to the appropriate module:
 * - contacts.js: add-contact, update-contact, delete-contact, list-contacts, view-contact
 * - interactions.js: log-interaction, list-interactions, view-interaction
 * - reminders.js: add-reminder, list-reminders, complete-reminder, suggest-followups
 * - query.js: search, history, find-interactions, by-tags, recent, stale
 * - chatLogger.js: log-dm, log-mention, enable-auto-log, disable-auto-log
 * - emailParser.js: parse-email, log-email
 * - calendarParser.js: parse-calendar, log-meeting
 */

const { spawn } = require('child_process');
const path = require('path');

const SCRIPTS_DIR = __dirname;

// Command routing map: command -> [script, args...]
const ROUTES = {
  // Contacts module
  'add-contact': ['contacts.js', 'create'],
  'update-contact': ['contacts.js', 'update'],
  'delete-contact': ['contacts.js', 'delete'],
  'list-contacts': ['contacts.js', 'list'],
  'view-contact': ['contacts.js', 'get'],
  
  // Interactions module
  'log-interaction': ['interactions.js', 'log'],
  'list-interactions': ['interactions.js', 'list'],
  'view-interaction': ['interactions.js', 'get'],
  
  // Reminders module
  'add-reminder': ['reminders.js', 'create'],
  'list-reminders': ['reminders.js', 'list'],
  'complete-reminder': ['reminders.js', 'complete'],
  'suggest-followups': ['reminders.js', 'suggest'],
  
  // Query module
  'search': ['query.js', 'search'],
  'history': ['query.js', 'history'],
  'find-interactions': ['query.js', 'find-interactions'],
  'by-tags': ['query.js', 'by-tags'],
  'recent': ['query.js', 'recent'],
  'stale': ['query.js', 'stale'],
  
  // Chat logger module
  'log-dm': ['chatLogger.js', 'log-dm'],
  'log-mention': ['chatLogger.js', 'log-mention'],
  'enable-auto-log': ['chatLogger.js', 'enable-auto-log'],
  'disable-auto-log': ['chatLogger.js', 'disable-auto-log'],
  
  // Email parser module
  'parse-email': ['emailParser.js', 'parse'],
  'log-email': ['emailParser.js', 'log'],
  
  // Calendar parser module
  'parse-calendar': ['calendarParser.js', 'parse'],
  'log-meeting': ['calendarParser.js', 'log']
};

function showHelp() {
  console.log(`
personal-crm — Track interactions, follow-ups, and relationship context

USAGE:
  personal-crm <command> [options]

CONTACT COMMANDS:
  add-contact <name>                Create new contact
    --email <email>                 Email address
    --phone <phone>                 Phone number
    --tags <tag1,tag2>              Comma-separated tags
    --notes <text>                  Additional notes
    --frequency <days>              Follow-up frequency in days (default: 30)
  
  update-contact <id>               Update contact
    --name <name>                   Update name
    --email <email>                 Update email
    --phone <phone>                 Update phone
    --tags <tag1,tag2>              Update tags
    --notes <text>                  Update notes
    --frequency <days>              Update frequency
  
  delete-contact <id>               Delete contact
  list-contacts                     List all contacts
    --tag <tag>                     Filter by tag
    --needs-followup                Show contacts needing follow-up
  
  view-contact <id>                 View full contact details

INTERACTION COMMANDS:
  log-interaction <contactId>       Log interaction with contact
    --type <type>                   message|call|meeting|email|other
    --content <text>                Interaction content/summary
    --platform <platform>           Platform name (e.g., telegram, zoom)
    --action-items <items>          Comma-separated action items
  
  list-interactions                 List all interactions
    --contact <contactId>           Filter by contact
    --type <type>                   Filter by type
    --since <YYYY-MM-DD>            Show interactions since date
  
  view-interaction <id>             View full interaction details

REMINDER COMMANDS:
  add-reminder <contactId>          Create follow-up reminder
    --reason <text>                 Reason for reminder
    --due <YYYY-MM-DD>              Due date
  
  list-reminders                    List all reminders
    --status <active|completed>     Filter by status
    --overdue                       Show only overdue reminders
    --contact <contactId>           Filter by contact
  
  complete-reminder <id>            Mark reminder as completed
    --notes <text>                  Completion notes
  
  suggest-followups                 Suggest follow-ups based on frequency rules

SEARCH COMMANDS:
  search <query>                    Search contacts by name/email/tags/notes
  history <contactId>               View interaction history for contact
    --limit <n>                     Limit number of results
  
  find-interactions <query>         Search interactions by content
    --type <type>                   Filter by type
    --since <YYYY-MM-DD>            Filter by date
    --before <YYYY-MM-DD>           Filter by date
  
  by-tags <tag1,tag2>               Find contacts by tags
  recent [days]                     Find recently contacted (default: 7 days)
  stale [days]                      Find contacts not contacted in X days (default: 30)

INTEGRATION COMMANDS:
  log-dm <platform> <from> <text>   Log direct message
  log-mention <platform> <from> <text> <channel>  Log mention in channel
  enable-auto-log                   Enable auto-logging for all DMs
  disable-auto-log                  Disable auto-logging
  
  parse-email <file>                Parse email from file
  log-email <file>                  Parse and log email as interaction
  
  parse-calendar <file>             Parse calendar event from .ics file
  log-meeting <file>                Parse and log meeting as interaction

EXAMPLES:
  # Add a new contact
  personal-crm add-contact "Alice Smith" --email alice@example.com --tags work,client

  # Log a conversation
  personal-crm log-interaction abc123 --type message --content "Discussed project timeline" --platform telegram

  # View contacts needing follow-up
  personal-crm list-contacts --needs-followup

  # Get follow-up suggestions
  personal-crm suggest-followups

  # Search for a contact
  personal-crm search "alice"

  # View interaction history
  personal-crm history abc123

  # Log a DM automatically
  personal-crm log-dm telegram @alice "Hey, how's the project going?"

DATA LOCATION:
  ~/.config/personal-crm/          Configuration and data storage
  `);
}

function routeCommand(command, args) {
  const route = ROUTES[command];
  if (!route) {
    console.error(`Unknown command: ${command}`);
    console.error(`Run 'personal-crm' with no arguments to see available commands.`);
    process.exit(1);
  }

  const [scriptName, ...prefixArgs] = route;
  const scriptPath = path.join(SCRIPTS_DIR, scriptName);
  
  // Spawn the target script with the translated command and remaining args
  const child = spawn('node', [scriptPath, ...prefixArgs, ...args], {
    stdio: 'inherit',
    env: process.env
  });

  child.on('exit', (code) => {
    process.exit(code || 0);
  });

  child.on('error', (err) => {
    console.error(`Failed to execute ${scriptName}:`, err.message);
    process.exit(1);
  });
}

// Main execution
const args = process.argv.slice(2);

if (args.length === 0 || args[0] === 'help' || args[0] === '--help' || args[0] === '-h') {
  showHelp();
  process.exit(0);
}

const command = args[0];
const commandArgs = args.slice(1);

routeCommand(command, commandArgs);
