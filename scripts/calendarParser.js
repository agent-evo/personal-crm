#!/usr/bin/env node
/**
 * calendarParser.js
 * Extract meeting attendees and topics from calendar event text.
 * Supports iCalendar (.ics) format and plain text calendar descriptions.
 */

const fs = require("fs");
const path = require("path");
const contactsLib = require("./contacts");
const interactionsLib = require("./interactions");

/**
 * Parse calendar event text and extract structured data
 * @param {string} calendarText - Raw calendar event text (iCal or plain text)
 * @returns {Object} Parsed event: { title, start, end, attendees: [{name, email}], location, description }
 */
function parseEvent(calendarText) {
  const event = {
    title: null,
    start: null,
    end: null,
    attendees: [],
    location: null,
    description: null
  };

  const lines = calendarText.split("\n");
  
  // iCalendar format parsing
  let currentField = null;
  let currentValue = "";
  
  for (let line of lines) {
    line = line.trim();
    
    // Handle line continuation (starts with space or tab)
    if (line.startsWith(" ") || line.startsWith("\t")) {
      currentValue += line.trim();
      continue;
    }
    
    // Process previous field if we have one
    if (currentField && currentValue) {
      processField(event, currentField, currentValue);
    }
    
    // Parse new field
    const colonIndex = line.indexOf(":");
    if (colonIndex > 0) {
      currentField = line.substring(0, colonIndex);
      currentValue = line.substring(colonIndex + 1).trim();
    } else {
      currentField = null;
      currentValue = "";
    }
  }
  
  // Process last field
  if (currentField && currentValue) {
    processField(event, currentField, currentValue);
  }
  
  // Fallback: Try to extract from plain text format
  if (!event.title && !event.start) {
    extractFromPlainText(calendarText, event);
  }
  
  return event;
}

/**
 * Process an iCalendar field
 */
function processField(event, field, value) {
  // Handle field parameters (e.g., DTSTART;TZID=America/New_York)
  const [fieldName] = field.split(";");
  
  switch (fieldName.toUpperCase()) {
    case "SUMMARY":
      event.title = value;
      break;
    
    case "DTSTART":
      event.start = parseICalDate(value);
      break;
    
    case "DTEND":
      event.end = parseICalDate(value);
      break;
    
    case "ATTENDEE":
      const attendee = parseAttendee(value);
      if (attendee) event.attendees.push(attendee);
      break;
    
    case "LOCATION":
      event.location = value;
      break;
    
    case "DESCRIPTION":
      event.description = value.replace(/\\n/g, "\n").replace(/\\,/g, ",");
      break;
  }
}

/**
 * Parse iCalendar date format (YYYYMMDDTHHMMSSZ or YYYYMMDD)
 */
function parseICalDate(dateStr) {
  // Remove timezone ID if present
  dateStr = dateStr.replace(/TZID=[^:]+:/, "");
  
  // Format: 20260206T153000Z or 20260206
  const match = dateStr.match(/^(\d{4})(\d{2})(\d{2})(T(\d{2})(\d{2})(\d{2})Z?)?$/);
  if (!match) return dateStr; // Return as-is if can't parse
  
  const [, year, month, day, , hour = "00", minute = "00", second = "00"] = match;
  return `${year}-${month}-${day}T${hour}:${minute}:${second}Z`;
}

/**
 * Parse ATTENDEE field (e.g., "CN=John Doe:mailto:john@example.com")
 */
function parseAttendee(value) {
  const attendee = { name: null, email: null };
  
  // Extract CN (Common Name)
  const cnMatch = value.match(/CN=([^:;]+)/);
  if (cnMatch) {
    attendee.name = cnMatch[1].replace(/"/g, "").trim();
  }
  
  // Extract email
  const emailMatch = value.match(/mailto:([^\s;]+)/i);
  if (emailMatch) {
    attendee.email = emailMatch[1].toLowerCase().trim();
  } else if (value.includes("@")) {
    // Fallback: extract any email-like string
    const fallbackMatch = value.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
    if (fallbackMatch) attendee.email = fallbackMatch[1].toLowerCase().trim();
  }
  
  return attendee.email || attendee.name ? attendee : null;
}

/**
 * Extract event info from plain text (fallback for non-iCal formats)
 */
function extractFromPlainText(text, event) {
  const lines = text.split("\n");
  
  for (const line of lines) {
    const lower = line.toLowerCase();
    
    // Title/Subject
    if ((lower.includes("subject:") || lower.includes("title:")) && !event.title) {
      event.title = line.split(/subject:|title:/i)[1]?.trim();
    }
    
    // Date/Time
    if ((lower.includes("when:") || lower.includes("date:") || lower.includes("time:")) && !event.start) {
      const dateStr = line.split(/when:|date:|time:/i)[1]?.trim();
      if (dateStr) event.start = dateStr;
    }
    
    // Location
    if (lower.includes("location:") && !event.location) {
      event.location = line.split(/location:/i)[1]?.trim();
    }
    
    // Attendees
    if (lower.includes("attendees:") || lower.includes("participants:")) {
      const attendeesStr = line.split(/attendees:|participants:/i)[1]?.trim();
      if (attendeesStr) {
        // Split by comma and extract emails/names
        const parts = attendeesStr.split(/[,;]/);
        for (const part of parts) {
          const emailMatch = part.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
          const nameMatch = part.match(/([A-Z][a-z]+ [A-Z][a-z]+)/);
          
          if (emailMatch || nameMatch) {
            event.attendees.push({
              email: emailMatch ? emailMatch[1].toLowerCase() : null,
              name: nameMatch ? nameMatch[1] : null
            });
          }
        }
      }
    }
  }
}

/**
 * Log calendar event as interactions with all attendees
 * @param {Object} event - Parsed event
 * @param {Object} options - { autoCreate: boolean }
 * @returns {Promise<Array>} Array of interaction IDs created
 */
async function logEvent(event, options = {}) {
  const { autoCreate = true } = options;
  const interactionIds = [];
  
  if (!event.attendees || event.attendees.length === 0) {
    console.error("No attendees found in event");
    return interactionIds;
  }
  
  // Build interaction context
  const context = [];
  if (event.location) context.push(`Location: ${event.location}`);
  if (event.start) context.push(`When: ${event.start}`);
  if (event.end) context.push(`End: ${event.end}`);
  if (event.description) {
    const shortDesc = event.description.substring(0, 200);
    context.push(`Notes: ${shortDesc}${event.description.length > 200 ? "..." : ""}`);
  }
  
  const contextStr = context.join("\n");
  
  // Log interaction for each attendee
  for (const attendee of event.attendees) {
    if (!attendee.email && !attendee.name) continue;
    
    // Find or create contact
    let contact = null;
    
    if (attendee.email) {
      const results = await contactsLib.findContacts(attendee.email);
      contact = results[0] || null;
    }
    
    if (!contact && attendee.name) {
      const results = await contactsLib.findContacts(attendee.name);
      contact = results[0] || null;
    }
    
    // Auto-create contact if needed
    if (!contact && autoCreate) {
      contact = await contactsLib.createContact({
        name: attendee.name || attendee.email,
        email: attendee.email || undefined,
        tags: ["calendar-import"]
      });
      console.log(`✅ Auto-created contact: ${contact.name} (${contact.id})`);
    }
    
    if (!contact) {
      console.warn(`⚠️  Skipping attendee (no contact found): ${attendee.name || attendee.email}`);
      continue;
    }
    
    // Log interaction
    const interaction = await interactionsLib.logInteraction(contact.id, {
      type: "meeting",
      summary: event.title || "Calendar meeting",
      context: contextStr,
      timestamp: event.start || undefined
    });
    
    interactionIds.push(interaction.id);
    console.log(`✅ Logged meeting with ${contact.name} (${interaction.id})`);
  }
  
  return interactionIds;
}

// =====================
// CLI
// =====================

function showHelp() {
  console.log(`
Calendar Parser - Extract meeting data and log interactions

USAGE:
  node calendarParser.js <command> [options]

COMMANDS:
  parse <file>              Parse calendar event and display structured data
  parse-text <text>         Parse calendar event from text string
  log <file>                Parse event and log interactions with all attendees
  log-text <text>           Parse text and log interactions
  
OPTIONS:
  --no-auto-create          Don't auto-create contacts for unknown attendees

EXAMPLES:
  # Parse .ics file
  node calendarParser.js parse event.ics
  
  # Parse from text
  node calendarParser.js parse-text "SUMMARY:Team Meeting
DTSTART:20260206T153000Z
ATTENDEE:CN=John Doe:mailto:john@example.com"
  
  # Log event interactions
  node calendarParser.js log meeting.ics
  
  # Parse and log from stdin
  cat event.ics | node calendarParser.js log-text "$(cat)"
`);
}

async function main() {
  const args = process.argv.slice(2);
  
  if (args.length === 0 || args[0] === "--help" || args[0] === "-h") {
    showHelp();
    return;
  }
  
  const command = args[0];
  const options = {
    autoCreate: !args.includes("--no-auto-create")
  };
  
  try {
    switch (command) {
      case "parse": {
        const filePath = args[1];
        if (!filePath) {
          console.error("Error: Missing file path");
          process.exit(1);
        }
        
        const content = fs.readFileSync(filePath, "utf8");
        const event = parseEvent(content);
        console.log(JSON.stringify(event, null, 2));
        break;
      }
      
      case "parse-text": {
        const text = args.slice(1).join(" ");
        if (!text) {
          console.error("Error: Missing calendar text");
          process.exit(1);
        }
        
        const event = parseEvent(text);
        console.log(JSON.stringify(event, null, 2));
        break;
      }
      
      case "log": {
        const filePath = args[1];
        if (!filePath) {
          console.error("Error: Missing file path");
          process.exit(1);
        }
        
        const content = fs.readFileSync(filePath, "utf8");
        const event = parseEvent(content);
        
        console.log(`📅 Event: ${event.title}`);
        console.log(`👥 Attendees: ${event.attendees.length}`);
        console.log("");
        
        const ids = await logEvent(event, options);
        console.log(`\n✅ Logged ${ids.length} interactions`);
        break;
      }
      
      case "log-text": {
        const text = args.slice(1).join(" ");
        if (!text) {
          console.error("Error: Missing calendar text");
          process.exit(1);
        }
        
        const event = parseEvent(text);
        
        console.log(`📅 Event: ${event.title}`);
        console.log(`👥 Attendees: ${event.attendees.length}`);
        console.log("");
        
        const ids = await logEvent(event, options);
        console.log(`\n✅ Logged ${ids.length} interactions`);
        break;
      }
      
      default:
        console.error(`Unknown command: ${command}`);
        showHelp();
        process.exit(1);
    }
  } catch (error) {
    console.error(`Error: ${error.message}`);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = { parseEvent, logEvent };
