// src/tools/internalTools.ts
// Mock implementations of internal system tools.
//
// DECISION: Mock tools as TypeScript functions (not actual API calls).
//
// Why mock?
//   - Allows us to demonstrate agentic tool orchestration without requiring
//     access to actual ServiceNow, Active Directory, or ticketing systems.
//   - In production, each function body would be replaced with an HTTP call
//     to the real internal API (e.g., ServiceNow REST API, Jira, PagerDuty).
//   - The agent orchestration logic does NOT need to change when real APIs are
//     plugged in — only these function bodies change.
//
// Each tool simulates realistic latency (50–200ms) to mirror real API behavior
// and make the demo observable in the debug trace.

import { logger } from "../utils/logger";
import {
  Ticket,
  GetEmployeeTicketsResult,
  CreateTicketInput,
  CreateTicketResult,
  SoftwareEntitlementResult,
} from "../types";

// Simulated ticket database — keyed by employeeId
const MOCK_TICKETS: Record<string, Ticket[]> = {
  E1001: [
    {
      ticketId: "INC-4021",
      subject: "Outlook not syncing emails",
      status: "Resolved",
      priority: "Medium",
      createdAt: "2026-01-10T09:23:00Z",
    },
    {
      ticketId: "INC-4056",
      subject: "VPN access intermittent",
      status: "Open",
      priority: "High",
      createdAt: "2026-01-18T14:05:00Z",
    },
  ],
  E1002: [
    {
      ticketId: "INC-3991",
      subject: "Password reset failed via SSPR",
      status: "Resolved",
      priority: "High",
      createdAt: "2026-01-05T11:00:00Z",
    },
  ],
  DEFAULT: [],
};

// Simulated software entitlement database
const SOFTWARE_ENTITLEMENTS: Record<string, Record<string, boolean>> = {
  E1001: {
    "Microsoft 365": true,
    Slack: true,
    Zoom: true,
    "Adobe Creative Cloud": false,
    "GitHub Enterprise": true,
    Tableau: false,
    Jira: true,
  },
  E1002: {
    "Microsoft 365": true,
    Slack: true,
    Zoom: true,
    "Adobe Creative Cloud": true,
    "GitHub Enterprise": false,
    Tableau: true,
    Jira: false,
  },
};

// Running counter for new ticket IDs
let ticketCounter = 4102;

/**
 * Retrieves all support tickets for a given employee.
 * 
 * Tool: getEmployeeTickets
 * When the agent calls this: user asks about their open tickets, ticket status,
 * or when the agent needs to check existing tickets before creating a new one
 * (to avoid duplicate ticket creation — good agentic behavior).
 */
export async function getEmployeeTickets(
  employeeId: string
): Promise<GetEmployeeTicketsResult> {
  // Simulate API latency
  await simulateLatency(80, 150);

  logger.info({
    event: "tool_call",
    tool: "getEmployeeTickets",
    input: { employeeId },
  });

  const tickets = MOCK_TICKETS[employeeId] ?? MOCK_TICKETS["DEFAULT"];

  const result: GetEmployeeTicketsResult = {
    tickets,
    employeeId,
  };

  logger.info({
    event: "tool_result",
    tool: "getEmployeeTickets",
    output: { ticketCount: tickets.length, employeeId },
  });

  return result;
}

/**
 * Creates a new support ticket in the IT Service Desk system.
 *
 * Tool: createSupportTicket
 * When the agent calls this: user explicitly requests ticket creation, OR
 * agent determines no existing open ticket covers the user's issue.
 * 
 * The agent should ALWAYS call getEmployeeTickets first to check for duplicates
 * before calling this tool — this is enforced in the system prompt and agent loop.
 */
export async function createSupportTicket(
  input: CreateTicketInput
): Promise<CreateTicketResult> {
  await simulateLatency(100, 200);

  // Validate required fields — tool-level validation before "API call"
  if (!input.subject || input.subject.trim().length < 5) {
    throw new Error(
      "Ticket subject is too short. Please provide a descriptive subject (min 5 characters)."
    );
  }

  if (!input.description || input.description.trim().length < 10) {
    throw new Error(
      "Ticket description is required. Please describe the issue in at least 10 characters."
    );
  }

  const validPriorities = ["Low", "Medium", "High", "Critical"];
  if (!validPriorities.includes(input.priority)) {
    throw new Error(
      `Invalid priority: "${input.priority}". Must be one of: Low, Medium, High, Critical.`
    );
  }

  logger.info({
    event: "tool_call",
    tool: "createSupportTicket",
    input: { employeeId: input.employeeId, subject: input.subject, priority: input.priority },
  });

  const ticketId = `INC-${ticketCounter++}`;

  // Add to in-memory mock DB so subsequent getEmployeeTickets calls reflect the new ticket
  if (!MOCK_TICKETS[input.employeeId]) {
    MOCK_TICKETS[input.employeeId] = [];
  }
  MOCK_TICKETS[input.employeeId].push({
    ticketId,
    subject: input.subject,
    status: "Open",
    priority: input.priority,
    createdAt: new Date().toISOString(),
  });

  // Route to appropriate tier based on priority
  const assignedTo =
    input.priority === "Critical" || input.priority === "High"
      ? "L2 Desktop Support"
      : "L1 Service Desk";

  const result: CreateTicketResult = {
    success: true,
    ticketId,
    message: `Ticket created and assigned to ${assignedTo}. Expected response within ${
      input.priority === "Critical" ? "15 minutes" : input.priority === "High" ? "1 hour" : "4 hours"
    }.`,
    assignedTo,
  };

  logger.info({
    event: "tool_result",
    tool: "createSupportTicket",
    output: result,
  });

  return result;
}

/**
 * Checks whether an employee is entitled to use a specific software.
 *
 * Tool: checkSoftwareEntitlement
 * When the agent calls this: user asks about software access, whether they can
 * install something, or if they need approval for a specific application.
 */
export async function checkSoftwareEntitlement(
  employeeId: string,
  softwareName: string
): Promise<SoftwareEntitlementResult> {
  await simulateLatency(60, 120);

  logger.info({
    event: "tool_call",
    tool: "checkSoftwareEntitlement",
    input: { employeeId, softwareName },
  });

  const employeeEntitlements = SOFTWARE_ENTITLEMENTS[employeeId] ?? {};

  // Case-insensitive lookup
  const normalizedSoftware = softwareName.toLowerCase();
  const matchedKey = Object.keys(employeeEntitlements).find(
    (k) => k.toLowerCase() === normalizedSoftware
  );

  let entitled = false;
  let approvalRequired = false;
  let approvalTier: string | undefined;
  let notes: string | undefined;

  if (matchedKey !== undefined) {
    entitled = employeeEntitlements[matchedKey];
    if (!entitled) {
      // Determine approval tier based on typical software cost
      approvalRequired = true;
      if (["adobe creative cloud", "tableau"].includes(normalizedSoftware)) {
        approvalTier = "$500–$5,000/year: Manager approval required via ServiceNow";
      } else {
        approvalTier = "Standard: IT approval + manager notification";
      }
      notes = `Submit a Software Request in ServiceNow at https://itportal.blackbox.internal/servicenow`;
    }
  } else {
    // Software not in our catalog — still need approval
    approvalRequired = true;
    approvalTier = "Unknown software: IT evaluation required before procurement";
    notes = `Software "${softwareName}" is not in the approved catalog. Submit a request for evaluation.`;
  }

  const result: SoftwareEntitlementResult = {
    employeeId,
    software: softwareName,
    entitled,
    approvalRequired,
    approvalTier,
    notes,
  };

  logger.info({
    event: "tool_result",
    tool: "checkSoftwareEntitlement",
    output: result,
  });

  return result;
}

/** Simulate realistic async tool latency (in milliseconds). */
function simulateLatency(minMs: number, maxMs: number): Promise<void> {
  const delay = Math.floor(Math.random() * (maxMs - minMs + 1)) + minMs;
  return new Promise((resolve) => setTimeout(resolve, delay));
}
