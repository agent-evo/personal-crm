#!/usr/bin/env node

/**
 * emailParser.js - Extract sender, subject, date from email text
 * Part of the Personal CRM skill
 * 
 * Usage:
 *   node emailParser.js parse <emailText>
 *   node emailParser.js parse-file <path>
 *   node emailParser.js log <emailText> [--contact-id <id>]
 */

const fs = require('fs');
const path = require('path');

// Import contacts module for logging
const contactsPath = path.join(__dirname, 'contacts.js');
const contacts = require(contactsPath);

const interactionsPath = path.join(__dirname, 'interactions.js');
const interactions = require(interactionsPath);

/**
 * Parse email text and extract metadata
 * Supports various email formats (Gmail, Outlook, raw MIME headers)
 */
function parseEmail(emailText) {
  const result = {
    from: null,
    fromName: null,
    fromEmail: null,
    to: null,
    subject: null,
    date: null,
    body: null,
    rawHeaders: {}
  };

  // Split into lines
  const lines = emailText.split('\n');
  let headerEnd = -1;
  
  // Parse headers
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    
    // Empty line typically marks end of headers
    if (line === '' && headerEnd === -1) {
      headerEnd = i;
      break;
    }
    
    // From: header (various formats)
    if (line.match(/^From:\s*/i)) {
      result.from = line.replace(/^From:\s*/i, '').trim();
      result.rawHeaders.from = result.from;
      
      // Extract email and name
      const emailMatch = result.from.match(/<(.+?)>/);
      const nameMatch = result.from.match(/^["']?([^<"']+?)["']?\s*</);
      
      if (emailMatch) {
        result.fromEmail = emailMatch[1].trim();
      } else {
        // No angle brackets, might be just email
        result.fromEmail = result.from.trim();
      }
      
      if (nameMatch) {
        result.fromName = nameMatch[1].trim();
      } else if (emailMatch) {
        // Name is everything before the <email>
        result.fromName = result.from.replace(/<.+?>/, '').trim();
      }
      
      // Clean up fromName if it's empty or just the email
      if (!result.fromName || result.fromName === result.fromEmail) {
        result.fromName = null;
      }
    }
    
    // To: header
    if (line.match(/^To:\s*/i)) {
      result.to = line.replace(/^To:\s*/i, '').trim();
      result.rawHeaders.to = result.to;
    }
    
    // Subject: header
    if (line.match(/^Subject:\s*/i)) {
      result.subject = line.replace(/^Subject:\s*/i, '').trim();
      result.rawHeaders.subject = result.subject;
    }
    
    // Date: header (various formats)
    if (line.match(/^Date:\s*/i)) {
      const dateStr = line.replace(/^Date:\s*/i, '').trim();
      result.rawHeaders.date = dateStr;
      
      // Try to parse date
      try {
        const parsedDate = new Date(dateStr);
        if (!isNaN(parsedDate.getTime())) {
          result.date = parsedDate.toISOString();
        }
      } catch (err) {
        // Keep as null if parse fails
      }
    }
  }
  
  // Extract body (everything after headers)
  if (headerEnd >= 0) {
    result.body = lines.slice(headerEnd + 1).join('\n').trim();
  } else {
    // No clear header end, treat everything as body
    result.body = emailText.trim();
  }
  
  // Fallback: if no structured headers found, try to extract from body
  if (!result.from || !result.subject) {
    // Look for Gmail-style forwarded format
    const gmailFromMatch = result.body.match(/From:([^\n]+)/);
    const gmailSubjectMatch = result.body.match(/Subject:([^\n]+)/);
    const gmailDateMatch = result.body.match(/Date:([^\n]+)/);
    
    if (!result.from && gmailFromMatch) {
      result.from = gmailFromMatch[1].trim();
      // Re-extract email/name
      const emailMatch = result.from.match(/<(.+?)>/);
      if (emailMatch) {
        result.fromEmail = emailMatch[1].trim();
        result.fromName = result.from.replace(/<.+?>/, '').trim();
      } else {
        result.fromEmail = result.from;
      }
    }
    
    if (!result.subject && gmailSubjectMatch) {
      result.subject = gmailSubjectMatch[1].trim();
    }
    
    if (!result.date && gmailDateMatch) {
      try {
        const parsedDate = new Date(gmailDateMatch[1].trim());
        if (!isNaN(parsedDate.getTime())) {
          result.date = parsedDate.toISOString();
        }
      } catch (err) {}
    }
  }
  
  return result;
}

/**
 * Log parsed email as an interaction with a contact
 */
async function logEmailInteraction(emailText, contactId = null) {
  const parsed = parseEmail(emailText);
  
  if (!parsed.fromEmail) {
    throw new Error('Could not extract sender email from email text');
  }
  
  // Find or create contact
  let contact = null;
  
  if (contactId) {
    contact = await contacts.getContactById(contactId);
    if (!contact) {
      throw new Error(`Contact not found: ${contactId}`);
    }
  } else {
    // Search by email (check handles object)
    const allContacts = await contacts.listContacts();
    const matches = allContacts.filter(c => 
      c.handles && c.handles.email === parsed.fromEmail
    );
    
    if (matches.length > 0) {
      contact = matches[0];
    } else {
      // Create new contact
      const contactData = {
        name: parsed.fromName || parsed.fromEmail,
        handles: { email: parsed.fromEmail },
        tags: ['email'],
        notes: 'Auto-created from email'
      };
      contact = await contacts.createContact(contactData);
    }
  }
  
  // Log interaction
  const interactionData = {
    type: 'email',
    channel: 'email',
    summary: parsed.subject || '(no subject)',
    fullText: parsed.body || '(no body)',
    context: {
      subject: parsed.subject,
      date: parsed.date,
      from: parsed.from,
      to: parsed.to
    }
  };
  
  const interaction = await interactions.logInteraction(contact.id, interactionData);
  
  return {
    contact,
    interaction,
    parsed
  };
}

// ===== CLI =====

async function main() {
  const args = process.argv.slice(2);
  const command = args[0];
  
  if (!command || command === 'help') {
    console.log(`emailParser.js - Extract sender, subject, date from email text

Usage:
  parse <emailText>              Parse email text and output JSON
  parse-file <path>              Parse email from file
  log <emailText>                Parse and log as interaction (auto-create contact)
  log --contact-id <id> <text>   Parse and log to specific contact
  help                           Show this help

Examples:
  # Parse email text
  node emailParser.js parse "From: Alice <alice@example.com>
Subject: Meeting tomorrow
Date: Thu, 6 Feb 2026 10:00:00 GMT

Hi, let's meet tomorrow at 3pm."

  # Parse from file
  node emailParser.js parse-file email.txt

  # Log email as interaction
  node emailParser.js log "From: Bob <bob@example.com>
Subject: Project update
Date: Thu, 6 Feb 2026 15:00:00 GMT

Project is on track."

  # Log to specific contact
  node emailParser.js log --contact-id abc123 "Subject: Follow-up..."
`);
    process.exit(0);
  }
  
  try {
    switch (command) {
      case 'parse': {
        const emailText = args.slice(1).join(' ');
        if (!emailText) {
          console.error('Error: Email text required');
          process.exit(1);
        }
        
        const result = parseEmail(emailText);
        console.log(JSON.stringify(result, null, 2));
        break;
      }
      
      case 'parse-file': {
        const filePath = args[1];
        if (!filePath) {
          console.error('Error: File path required');
          process.exit(1);
        }
        
        if (!fs.existsSync(filePath)) {
          console.error(`Error: File not found: ${filePath}`);
          process.exit(1);
        }
        
        const emailText = fs.readFileSync(filePath, 'utf8');
        const result = parseEmail(emailText);
        console.log(JSON.stringify(result, null, 2));
        break;
      }
      
      case 'log': {
        let contactId = null;
        let emailText = '';
        
        // Check for --contact-id flag
        const contactIdIndex = args.indexOf('--contact-id');
        if (contactIdIndex >= 0 && args[contactIdIndex + 1]) {
          contactId = args[contactIdIndex + 1];
          // Remove --contact-id and value from args
          const textArgs = [...args.slice(1)];
          textArgs.splice(contactIdIndex - 1, 2);
          emailText = textArgs.join(' ');
        } else {
          emailText = args.slice(1).join(' ');
        }
        
        if (!emailText) {
          console.error('Error: Email text required');
          process.exit(1);
        }
        
        const result = await logEmailInteraction(emailText, contactId);
        
        console.log('✅ Email logged successfully');
        console.log(`Contact: ${result.contact.name} (${result.contact.id})`);
        console.log(`Interaction: ${result.interaction.id}`);
        console.log(`Subject: ${result.parsed.subject || '(no subject)'}`);
        console.log(`Date: ${result.parsed.date || '(not parsed)'}`);
        break;
      }
      
      default:
        console.error(`Unknown command: ${command}`);
        console.error('Run with "help" for usage');
        process.exit(1);
    }
  } catch (err) {
    console.error('Error:', err.message);
    process.exit(1);
  }
}

// Export for use as module
module.exports = {
  parseEmail,
  logEmailInteraction
};

// Run CLI if called directly
if (require.main === module) {
  main();
}
