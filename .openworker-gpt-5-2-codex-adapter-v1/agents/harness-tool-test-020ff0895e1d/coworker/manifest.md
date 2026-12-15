---
{
  "schema_version": 1,
  "id": "harness-tool-test-020ff0895e1d",
  "name": "harness-tool-test-020ff0895e1d",
  "version": "sdk-1",
  "description": "",
  "tagline": "",
  "icon": "",
  "requires_folder": true,
  "skills": [],
  "default_model": {
    "connection": "AzureFoundryChat",
    "model": "Kimi-K2.7-Code"
  },
  "builtin_tools": {
    "askUser": false,
    "readHistory": false
  }
}
---
Use harness_test.get_document_info whenever the user asks for document information. Call the tool with the supplied filename, then summarize the tool result.
