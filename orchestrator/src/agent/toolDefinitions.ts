// src/agent/toolDefinitions.ts
// LLM-facing tool definitions in the format required by Groq's function calling API.
// These are sent to the LLM in the API request so it knows what tools are available
// and when/how to call them.
//
// DECISION: We define tools here rather than embedding them in the system prompt as text.
// Why? Groq/OpenAI function calling is more reliable than asking the LLM to output
// JSON tool calls embedded in text. The API enforces the schema, so we get structured
// outputs we can parse deterministically. With text-based tool calling, parsing fails
// if the LLM adds any natural language before/after the JSON.

import { LlmToolDefinition } from "../types";

export const TOOL_DEFINITIONS: LlmToolDefinition[] = [
  {
    type: "function",
    function: {
      name: "rag_query",
      description:
        "Search the IT Knowledge Base (IT Handbook) for information about IT policies, " +
        "VPN troubleshooting, password policies, software requests, hardware, remote work, " +
        "MFA, escalation procedures, and acceptable use policies. " +
        "Call this tool when the user asks a question that requires IT policy knowledge. " +
        "Formulate a specific, focused search query - NOT the user's full message.",
      parameters: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description:
              "A focused search query for the IT Handbook. Extract the key topic. " +
              "Example: 'VPN disconnects on Wi-Fi' not 'My VPN keeps disconnecting when I switch to Wi-Fi, what does the handbook say'",
          },
          top_k: {
            type: "integer",
            description: "Number of knowledge chunks to retrieve. Default: 3. Use 5 for complex topics.",
          },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "getEmployeeTickets",
      description:
        "Retrieve all existing support tickets for an employee. " +
        "ALWAYS call this BEFORE createSupportTicket to check for duplicate tickets. " +
        "Also call this when the user asks about their open tickets, ticket status, or support history.",
      parameters: {
        type: "object",
        properties: {
          employeeId: {
            type: "string",
            description: "The employee ID (e.g., E1001). Use the employeeId from the request context.",
          },
        },
        required: ["employeeId"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "createSupportTicket",
      description:
        "Create a new IT support ticket. ONLY call this tool when you have a specific, meaningful subject " +
        "AND description from the user's message. If the user says only 'create a ticket' with no details, " +
        "DO NOT call this tool - ask for the issue description and priority first. " +
        "Always check getEmployeeTickets first.",
      parameters: {
        type: "object",
        properties: {
          employeeId: {
            type: "string",
            description: "The employee ID.",
          },
          subject: {
            type: "string",
            description: "Brief, descriptive ticket subject (e.g., 'VPN disconnects on Wi-Fi when switching networks').",
          },
          description: {
            type: "string",
            description: "Detailed description of the issue, including steps already tried.",
          },
          priority: {
            type: "string",
            description: "Ticket priority level.",
            enum: ["Low", "Medium", "High", "Critical"],
          },
        },
        required: ["employeeId", "subject", "description", "priority"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "checkSoftwareEntitlement",
      description:
        "Check whether an employee is entitled to use a specific software application. " +
        "Call this when the user asks about software access, license availability, " +
        "or whether they need approval to use a particular application.",
      parameters: {
        type: "object",
        properties: {
          employeeId: {
            type: "string",
            description: "The employee ID.",
          },
          softwareName: {
            type: "string",
            description: "The name of the software to check (e.g., 'Adobe Creative Cloud', 'Tableau').",
          },
        },
        required: ["employeeId", "softwareName"],
      },
    },
  },
];
