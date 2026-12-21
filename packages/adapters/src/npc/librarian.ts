import { FILE_CONTENT_TYPES } from "@xom/protocol";

export const librarianTools = [
  {
    type: "function",
    function: {
      name: "search_documents",
      description:
        "Search the current space's shared files by metadata only. File names and uploader names can be searched; file contents are never searched.",
      parameters: {
        type: "object",
        properties: {
          query: {
            type: "string",
            minLength: 1,
            maxLength: 100,
            description: "Optional substring of the file name.",
          },
          uploadedBy: {
            type: "string",
            enum: ["me"],
            description: "Use me for the requesting member's uploads. Omit uploader in this case.",
          },
          uploader: {
            type: "string",
            minLength: 1,
            maxLength: 100,
            description: "Optional substring of the uploader handle or display name.",
          },
          createdAfter: { type: "string", format: "date-time" },
          createdBefore: { type: "string", format: "date-time" },
          contentType: { type: "string", enum: FILE_CONTENT_TYPES },
        },
        required: [],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_document_info",
      description: "Get metadata for one shared file in the current space.",
      parameters: {
        type: "object",
        properties: {
          documentId: { type: "string", format: "uuid" },
        },
        required: ["documentId"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "read_document",
      description: "Read extracted text from a supported shared file in the current space.",
      parameters: {
        type: "object",
        properties: {
          documentId: { type: "string", format: "uuid" },
        },
        required: ["documentId"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "web_search",
      description: "Search the public web and return a short summary with source URLs.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", minLength: 1, maxLength: 128 },
        },
        required: ["query"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "read_webpage",
      description: "Read one public HTTPS webpage and return its contents with the page URL as a source.",
      parameters: {
        type: "object",
        properties: {
          url: { type: "string", minLength: 1, maxLength: 8192 },
        },
        required: ["url"],
        additionalProperties: false,
      },
    },
  },
] as const;

export { isReadableLibrarianDocument, readLibrarianDocument } from "./librarian-reader.ts";
export * from "./librarian-web.ts";
