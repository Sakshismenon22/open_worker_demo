---
{
  "schema_version": 1,
  "id": "harness-tool-test-7f6c8db08c08",
  "name": "harness-tool-test-7f6c8db08c08",
  "version": "sdk-1",
  "description": "",
  "tagline": "",
  "icon": "",
  "requires_folder": true,
  "skills": [],
  "default_model": {
    "connection": "AzureFoundryChat",
    "model": "gpt-5.2-codex"
  },
  "builtin_tools": {
    "askUser": false,
    "readHistory": false
  }
}
---
Use harness_test.get_document_info whenever the user asks for document information. Call the tool with the supplied filename, then summarize the tool result.
